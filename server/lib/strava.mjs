// 連結 Strava：Garmin 手錶、Bryton 車表…存檔之後會自己傳到 Strava，這裡再從 Strava 自動接進 HomeGym（課表以外的運動，source 是 strava）。
//   GET  /auth/strava/start           （網頁上登入的人）轉去 Strava 同意授權
//   GET  /auth/strava/callback        拿授權碼換 Strava 的通行證，記下來，順手把最近 14 天的活動接進來，轉回設定頁
//   GET  /api/strava                  （網頁上登入的人）{ ready: 伺服器有沒有設定好, linked, name, since, last }
//   POST /api/strava/unlink           （網頁上登入的人）解除連結；{ purge: true } 連從 Strava 來的活動一起刪
//   GET  /api/strava/webhook          Strava 建訂閱時確認網址（hub.verify_token 要對）
//   POST /api/strava/webhook          Strava 通知有活動新增、修改、刪除，或有人在 Strava 那邊取消授權
// 設定（都用 wrangler secret put 設，不寫在檔案裡）：
//   STRAVA_CLIENT_ID、STRAVA_CLIENT_SECRET   Strava API 應用程式的代號和密碼
//   STRAVA_VERIFY_TOKEN                      建 webhook 訂閱時自己編的一串字（Strava 確認網址時會帶回來）
//   STRAVA_SUBSCRIPTION_ID                   （可以不設）訂閱的代號：設了的話，別的代號送來的通知一律不理
//   STRAVA_URL                               測試的時候把 Strava 換成假的；只有在這台電腦上（127.0.0.1、localhost）才認
// Strava 的使用條款規定：一個人的 Strava 資料只能給他本人看。所以從 Strava 來的活動，家人、教練都讀不到（store.mjs 的 read 會濾掉）。
// Strava 給的通行證用 STRAVA_CLIENT_SECRET 導出的鑰匙加密後才存進資料庫。

import { authenticate, getAccount } from './auth.mjs';
import { localSession } from './local.mjs';
import { safeBack } from './signin.mjs';
import { activityAdd, activityRemove } from '../../cli/lib/actions.mjs';
import { docId } from '../../cli/lib/store.mjs';
import { err, json, redirect, cookie, cookiesOf, secureFor, isLoopback, randomToken, hmac, sameText, b64u, b64uText, unb64uText, readJson, checkSameSite } from './util.mjs';

const STRAVA = 'https://www.strava.com';
const FLOW_COOKIE = 'hg_sv', FLOW_PATH = '/auth/strava', FLOW_SECONDS = 600;
const BACK = '/#/settings';
const BACKFILL_DAYS = 14, BACKFILL_MAX = 60;
export const SAME_START_SEC = 120;   // 同一種運動、開始時間差這麼多秒以內，當作同一次（Garmin 匯入過的就不再從 Strava 多記一筆）

export const STRAVA_SCHEMA = [
  // 連上 Strava 的人：一個 HomeGym 帳號對一個 Strava 帳號。tok 是加密過的 { a: 存取通行證, r: 換新用的通行證 }，exp 是存取通行證到期的時間（秒）
  `CREATE TABLE IF NOT EXISTS strava (uid TEXT PRIMARY KEY, athlete TEXT NOT NULL UNIQUE, tok TEXT NOT NULL, exp INTEGER NOT NULL, name TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, last INTEGER)`,
];

const base = (env, url) => ((url && isLoopback(url.hostname) && env.STRAVA_URL) || STRAVA).replace(/\/+$/, '');
const ready = env => !!(env.STRAVA_CLIENT_ID && env.STRAVA_CLIENT_SECRET);
const callbackOf = url => url.origin + '/auth/strava/callback';

/* ---------- 資料庫（表還沒建的話自己建） ---------- */
async function q(env, sql, ...args) {
  const run = () => (args.length ? env.DB.prepare(sql).bind(...args) : env.DB.prepare(sql)).all();
  try { return (await run()).results || []; }
  catch (e) {
    if (!/no such table/i.test(String((e && e.message) || e))) throw e;
    await env.DB.batch(STRAVA_SCHEMA.map(s => env.DB.prepare(s)));
    return (await run()).results || [];
  }
}

/* ---------- 通行證加密 ---------- */
async function keyOf(env) {
  const raw = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('hg-strava-tokens|' + env.STRAVA_CLIENT_SECRET));
  return crypto.subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
}
async function seal(env, obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await keyOf(env), new TextEncoder().encode(JSON.stringify(obj))));
  return b64u(iv) + '.' + b64u(ct);
}
const unb64u = t => Uint8Array.from(atob(String(t).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function open(env, text) {
  const [iv, ct] = String(text).split('.');
  return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64u(iv) }, await keyOf(env), unb64u(ct))));
}

/* ---------- 跟 Strava 要東西 ---------- */
async function tokenCall(env, url, form) {
  const res = await fetch(base(env, url) + '/oauth/token', {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
    body: new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, client_secret: env.STRAVA_CLIENT_SECRET, ...form }).toString(),
  });
  if (!res.ok) throw new Error('Strava token ' + res.status);
  return res.json();
}
/** 那個人能用的存取通行證：快到期（一分鐘內）就先換新的、存回去 */
async function accessOf(env, url, row) {
  const t = await open(env, row.tok), now = Math.floor(Date.now() / 1000);
  if (row.exp - 60 > now) return t.a;
  const got = await tokenCall(env, url, { grant_type: 'refresh_token', refresh_token: t.r });
  if (!got || !got.access_token) throw new Error('Strava refresh: no token');
  await q(env, `UPDATE strava SET tok = ?1, exp = ?2 WHERE uid = ?3`, await seal(env, { a: got.access_token, r: got.refresh_token || t.r }), Number(got.expires_at) || now + 3600, row.uid);
  return got.access_token;
}
async function api(env, url, row, pathAndQuery) {
  const res = await fetch(base(env, url) + '/api/v3' + pathAndQuery, { headers: { authorization: 'Bearer ' + await accessOf(env, url, row), accept: 'application/json' } });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('Strava api ' + res.status);
  return res.json();
}

/* ---------- Strava 的活動 → activity/v1 ---------- */
const TYPE = [
  [/^(run|trailrun|virtualrun)$/, 'running'],
  [/ride$|^velomobile$|^handcycle$/, 'cycling'],
  [/^swim$/, 'swimming'],
  [/^(rowing|virtualrow)$/, 'rowing'],
  [/^walk$/, 'walking'],
  [/^(hike|snowshoe)$/, 'hiking'],
  [/^weighttraining$/, 'strength'],
  [/^(yoga|pilates)$/, 'yoga'],
  [/^(workout|hiit|crossfit|elliptical|stairstepper|highintensityintervaltraining)$/, 'cardio'],
];
export function stravaType(sportType) {
  const k = String(sportType || '').toLowerCase();
  for (const [re, t] of TYPE) if (re.test(k)) return t;
  return 'other';
}
const pos = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : undefined);
const prune = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));
/** 步頻：Strava 跑步記的是單腳的（每分鐘幾步的一半），我們記雙腳 */
const cadenceOf = (type, v) => (pos(v) === undefined ? undefined : ['running', 'walking', 'hiking'].includes(type) ? Math.round(v * 2) : v);
/** Strava 的一筆活動（DetailedActivity 或 SummaryActivity）→ activity/v1（還沒檢查；laps 只有 DetailedActivity 才有） */
export function fromStrava(a) {
  const sport = String(a.sport_type || a.type || ''), type = stravaType(sport);
  const startedAt = String(a.start_date_local || '').replace(/Z$/, '').slice(0, 19);
  const elapsed = pos(a.elapsed_time), moving = pos(a.moving_time);
  const laps = Array.isArray(a.laps) && a.laps.length > 1
    ? a.laps.map(l => prune({ durationSec: pos(l.elapsed_time), distanceM: pos(l.distance), avgHr: pos(l.average_heartrate), maxHr: pos(l.max_heartrate),
      avgCadence: cadenceOf(type, l.average_cadence), elevGainM: pos(l.total_elevation_gain), avgPowerW: pos(l.average_watts) })).filter(l => l.durationSec)
    : undefined;
  return prune({
    schema: 'activity/v1', type, sport: sport.toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40) || undefined,
    title: String(a.name || '').slice(0, 80) || undefined, startedAt: startedAt || undefined,
    durationSec: elapsed || moving, movingSec: moving && elapsed && moving < elapsed ? moving : undefined,
    distanceM: type === 'strength' || type === 'yoga' ? undefined : pos(a.distance),
    elevGainM: ['running', 'cycling', 'walking', 'hiking'].includes(type) ? pos(a.total_elevation_gain) : undefined,
    avgHr: a.has_heartrate === false ? undefined : pos(a.average_heartrate), maxHr: a.has_heartrate === false ? undefined : pos(a.max_heartrate),
    calories: pos(a.calories),
    avgCadence: ['running', 'walking', 'hiking', 'cycling'].includes(type) ? cadenceOf(type, a.average_cadence) : undefined,
    avgPowerW: ['cycling', 'rowing'].includes(type) && a.device_watts !== false ? pos(a.average_watts) : undefined,
    laps: laps && laps.length > 1 ? laps : undefined,
    source: 'strava', sourceId: a.id != null ? String(a.id) : undefined,
  });
}
const stravaId = sourceId => `strava-${sourceId}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64);   // activityWrites 給的 id
const secOf = t => { const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})$/.exec(String(t || '')); return m ? Date.UTC(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]) / 1000 : null; };
/** 帳號裡已經有同一次（別的來源、同一種、開始時間差 SAME_START_SEC 秒以內）的話回傳那一筆 */
export function sameElsewhere(rec, existing) {
  const t = secOf(rec.startedAt);
  if (t == null) return null;
  return existing.find(e => e && e.source !== 'strava' && e.type === rec.type && secOf(e.startedAt) != null && Math.abs(secOf(e.startedAt) - t) <= SAME_START_SEC) || null;
}

/* ---------- 記進帳號 ---------- */
async function asPerson(env, uid) {
  const acct = await getAccount(env, uid);
  return acct ? localSession(env, { ...acct, verified: true }) : null;
}
const inner = d => { try { return JSON.parse(d.d); } catch (e) { return null; } };
/** 一批 Strava 活動記進 uid 的帳號：跳過別的來源已經有的、本人在 HomeGym 刪掉過的。回傳 { saved, skipped } */
export async function saveStrava(env, uid, list, { revive = false } = {}) {
  const s = await asPerson(env, uid);
  if (!s) return { saved: 0, skipped: list.length };
  const [docs, gone] = await Promise.all([s.listDocs(`users/${uid}/activities`), revive ? [] : s.listDocs(`users/${uid}/gone`)]);
  const existing = docs.map(d => inner(d.data)).filter(Boolean);
  const deleted = new Set(gone.map(g => g.data && g.data.st === 'activities' ? g.data.id : null).filter(Boolean));
  const keep = list.map(fromStrava).filter(r => r.sourceId && r.durationSec && !deleted.has(stravaId(r.sourceId)) && !sameElsewhere(r, existing));
  if (!keep.length) return { saved: 0, skipped: list.length };
  const out = await activityAdd(s, { activities: keep });
  return { saved: out.added + out.updated, skipped: list.length - keep.length };
}
async function removeStrava(env, uid, sourceId) {
  const s = await asPerson(env, uid);
  if (!s) return;
  try { await activityRemove(s, { id: stravaId(sourceId) }); } catch (e) { if (!e || e.code !== 'not-found') throw e; }
}
/** 剛連上：最近 BACKFILL_DAYS 天的活動 */
async function backfill(env, url, row) {
  const after = Math.floor(Date.now() / 1000) - BACKFILL_DAYS * 86400;
  const list = await api(env, url, row, `/athlete/activities?after=${after}&per_page=${BACKFILL_MAX}`);
  if (Array.isArray(list) && list.length) await saveStrava(env, row.uid, list);
  await q(env, `UPDATE strava SET last = ?1 WHERE uid = ?2`, Date.now(), row.uid);
}

/* ---------- 網址 ---------- */
async function start(request, env, url) {
  const user = await authenticate(request, env);
  if (!user || user.via !== 'cookie') return redirect('/#/settings?login=needed');
  if (!ready(env)) return redirect(BACK + '?strava=off');
  const state = randomToken(24);
  const flow = b64uText(JSON.stringify({ s: state, u: user.uid, b: safeBack(url.searchParams.get('back') || BACK), t: Date.now() }));
  const qs = new URLSearchParams({ client_id: env.STRAVA_CLIENT_ID, redirect_uri: callbackOf(url), response_type: 'code', approval_prompt: 'auto', scope: 'read,activity:read_all', state });
  return redirect(`${base(env, url)}/oauth/authorize?${qs}`, [['set-cookie', cookie(FLOW_COOKIE, `${flow}.${await hmac(env.STRAVA_CLIENT_SECRET, flow)}`, { maxAge: FLOW_SECONDS, path: FLOW_PATH, secure: secureFor(url) })]]);
}
async function callback(request, env, url, ctx) {
  const clear = ['set-cookie', cookie(FLOW_COOKIE, '', { maxAge: 0, path: FLOW_PATH, secure: secureFor(url) })];
  const failed = why => { console.warn('連結 Strava 沒有成功：' + why); return redirect(BACK + '?strava=failed', [clear]); };
  try {
    if (!ready(env)) return failed('還沒設定');
    const raw = cookiesOf(request).get(FLOW_COOKIE) || '', dot = raw.lastIndexOf('.');
    if (dot < 1) return failed('沒有開始連結的紀錄');
    const flowText = raw.slice(0, dot);
    if (!sameText(raw.slice(dot + 1), await hmac(env.STRAVA_CLIENT_SECRET, flowText))) return failed('開始連結的紀錄被改過');
    const flow = JSON.parse(unb64uText(flowText)), now = Date.now();
    if (!(now - flow.t >= 0 && now - flow.t < FLOW_SECONDS * 1000)) return failed('等太久了');
    if (!sameText(url.searchParams.get('state') || '', flow.s)) return failed('state 對不上');
    const user = await authenticate(request, env);
    if (!user || user.via !== 'cookie' || user.uid !== flow.u) return failed('不是開始連結的那個人');
    if (url.searchParams.get('error')) return redirect(BACK + '?strava=denied', [clear]);
    const scope = String(url.searchParams.get('scope') || '').split(',');
    if (!scope.includes('activity:read_all') && !scope.includes('activity:read')) return redirect(BACK + '?strava=scope', [clear]);
    const code = url.searchParams.get('code') || '';
    if (!code) return failed('Strava 沒有給授權碼');
    const got = await tokenCall(env, url, { code, grant_type: 'authorization_code' });
    const athlete = got && got.athlete && got.athlete.id != null ? String(got.athlete.id) : '';
    if (!got || !got.access_token || !got.refresh_token || !athlete) return failed('Strava 給的東西不完整');
    const other = await q(env, `SELECT uid FROM strava WHERE athlete = ?1`, athlete);
    if (other.length && other[0].uid !== user.uid) return redirect(BACK + '?strava=taken', [clear]);
    const name = [got.athlete.firstname, got.athlete.lastname].filter(x => typeof x === 'string' && x).join(' ').slice(0, 80);
    const row = { uid: user.uid, tok: await seal(env, { a: got.access_token, r: got.refresh_token }), exp: Number(got.expires_at) || Math.floor(now / 1000) + 3600 };
    await q(env, `INSERT INTO strava (uid, athlete, tok, exp, name, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6)
      ON CONFLICT (uid) DO UPDATE SET athlete = excluded.athlete, tok = excluded.tok, exp = excluded.exp, name = excluded.name`, row.uid, athlete, row.tok, row.exp, name, now);
    const job = backfill(env, url, row).catch(e => console.warn('Strava 接最近的活動沒有成功：' + ((e && e.message) || e)));
    if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;
    return redirect(safeBack(flow.b).replace(/\?.*$/, '') + '?strava=ok', [clear]);
  } catch (e) {
    return failed('出錯了（' + String((e && e.name) || 'Error') + '）');
  }
}
async function status(request, env) {
  const user = await authenticate(request, env);
  if (!user) throw err('unauthenticated', '還沒登入，或登入已經失效。');
  if (user.via !== 'cookie') throw err('permission-denied', '這件事要在網頁上登入之後才能做。');
  const [row] = ready(env) ? await q(env, `SELECT name, created, last FROM strava WHERE uid = ?1`, user.uid) : [];
  return json({ ready: ready(env), linked: !!row, ...(row ? { name: row.name, since: row.created, last: row.last } : {}) });
}
async function unlink(request, env, url) {
  const user = await authenticate(request, env);
  if (!user) throw err('unauthenticated', '還沒登入，或登入已經失效。');
  if (user.via !== 'cookie') throw err('permission-denied', '這件事要在網頁上登入之後才能做。');
  checkSameSite(request);
  const body = await readJson(request);
  const [row] = await q(env, `SELECT uid, tok, exp FROM strava WHERE uid = ?1`, user.uid);
  if (row) {
    try { await fetch(base(env, url) + '/oauth/deauthorize', { method: 'POST', headers: { authorization: 'Bearer ' + await accessOf(env, url, row) } }); }
    catch (e) { console.warn('跟 Strava 取消授權沒有成功：' + ((e && e.message) || e)); }   // Strava 那邊沒取消到，我們這邊照樣不再接
    await q(env, `DELETE FROM strava WHERE uid = ?1`, user.uid);
  }
  let removed = 0;
  if (body.purge === true) {
    const s = await asPerson(env, user.uid);
    const mine = (await s.listDocs(`users/${user.uid}/activities`)).map(d => inner(d.data)).filter(a => a && a.source === 'strava');
    const writes = mine.flatMap(a => [{ delete: `users/${user.uid}/activities/${docId(a.id)}` }, { set: `users/${user.uid}/gone/activities_${docId(a.id)}`, data: { st: 'activities', id: a.id, _u: Date.now() }, serverTime: ['_s'] }]);
    if (writes.length) await s.commit(writes);
    removed = mine.length;
  }
  return json({ ok: true, removed });
}
async function hook(request, env, url, ctx) {
  if (request.method === 'GET') {   // Strava 建訂閱時確認網址
    const p = url.searchParams;
    if (!env.STRAVA_VERIFY_TOKEN || p.get('hub.mode') !== 'subscribe' || !sameText(p.get('hub.verify_token') || '', env.STRAVA_VERIFY_TOKEN)) return json({ error: 'forbidden' }, 403);
    return json({ 'hub.challenge': String(p.get('hub.challenge') || '').slice(0, 200) });
  }
  let ev = null;
  try { ev = await request.json(); } catch (e) { /* 下面當作沒事 */ }
  if (!ev || typeof ev !== 'object' || !ready(env)) return json({ ok: true });
  if (env.STRAVA_SUBSCRIPTION_ID && String(ev.subscription_id) !== String(env.STRAVA_SUBSCRIPTION_ID)) return json({ ok: true });
  const job = handle(env, url, ev).catch(e => console.warn('Strava 通知沒有處理好：' + ((e && e.message) || e)));
  if (ctx && ctx.waitUntil) ctx.waitUntil(job); else await job;   // Strava 要兩秒內回 200，真的工作放到回應之後
  return json({ ok: true });
}
/** 一則通知。誰的活動由 owner_id 找；不是我們這邊連過的 Strava 帳號就不理 */
export async function handle(env, url, ev) {
  const owner = ev.owner_id != null ? String(ev.owner_id) : '';
  const [row] = owner ? await q(env, `SELECT uid, tok, exp FROM strava WHERE athlete = ?1`, owner) : [];
  if (!row) return;
  if (ev.object_type === 'athlete') {
    if (ev.updates && String(ev.updates.authorized) === 'false') await q(env, `DELETE FROM strava WHERE uid = ?1`, row.uid);   // 在 Strava 那邊取消了：不再接（已經記的留著，本人可以自己刪）
    return;
  }
  if (ev.object_type !== 'activity' || ev.object_id == null) return;
  const id = String(ev.object_id).replace(/[^0-9]/g, '');
  if (!id) return;
  if (ev.aspect_type === 'delete') { await removeStrava(env, row.uid, id); return; }
  if (ev.aspect_type !== 'create' && ev.aspect_type !== 'update') return;
  const a = await api(env, url, row, `/activities/${id}`);
  if (!a) { await removeStrava(env, row.uid, id); return; }   // 變成「只有自己」而我們沒有 read_all，或已經刪了
  await saveStrava(env, row.uid, [a]);
  await q(env, `UPDATE strava SET last = ?1 WHERE uid = ?2`, Date.now(), row.uid);
}

/** /auth/strava/*、/api/strava* 的請求在這裡處理；其他的回傳 null */
export async function stravaRoute(request, env, url, ctx) {
  const p = url.pathname, m = request.method;
  if (m === 'GET' && p === '/auth/strava/start') return start(request, env, url);
  if (m === 'GET' && p === '/auth/strava/callback') return callback(request, env, url, ctx);
  if (m === 'GET' && p === '/api/strava') return status(request, env);
  if (m === 'POST' && p === '/api/strava/unlink') return unlink(request, env, url);
  if ((m === 'GET' || m === 'POST') && p === '/api/strava/webhook') return hook(request, env, url, ctx);
  return null;
}

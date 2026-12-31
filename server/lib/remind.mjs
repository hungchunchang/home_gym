// 定時提醒：課表排的那天、每日簡單操、每日超慢跑。網頁關著的時候沒辦法自己定時，所以時間到了由這裡推給手機和電腦。
//
//   GET  /api/remind               { key, items }：推送用的公鑰、這個人的提醒
//   POST /api/remind               { tz, items: { plan: { on, time, days, ref }, daily: …, jog: … } }：存提醒（沒給的那一種不動）
//   POST /api/remind/device        { sub, lang }：這台裝置要收（sub 是瀏覽器給的 PushSubscription）
//   POST /api/remind/device/stop   { endpoint }：這台裝置不收了
//   POST /api/remind/test          { endpoint }：馬上推一則給這台裝置
//   都只能在網頁上（cookie）用。
//
// Cloudflare 每分鐘叫一次 worker.mjs 的 scheduled → runReminders：找 next_at 到了的，先把 next_at 換成下一次（同一則不會送兩次），
// 當天已經做了、或那天沒有排課的不送。免費方案一次排程只有 10 毫秒的計算、50 次對外連線，所以一次最多送 SENDS 則，剩下的下一分鐘再送。

import { ACTIVITY_TABLE } from '../../cli/lib/activity-format.mjs';
import { all, first, batch } from './db.mjs';
import { endpointOk, newVapid, push, unb64u } from './push.mjs';
import { err, isMap, json, readJson, sha256hex } from './util.mjs';

export const KINDS = ['plan', 'daily', 'jog'];
export const SENDS = 10, DEVICES = 10, LATE = 2 * 3600000;
const LANGS = ['zh', 'en', 'ja'], DAY = 86400000;

/* ---------- 時間 ---------- */
const fmts = new Map();
/** 某個時間在某個時區是哪一天、幾點：{ date: 'YYYY-MM-DD', min: 從零點起幾分 }。沒有這個時區會丟錯 */
export function localOf(ms, tz) {
  if (!fmts.has(tz)) fmts.set(tz, new Intl.DateTimeFormat('en-CA', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }));
  const p = Object.fromEntries(fmts.get(tz).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, min: +p.hour * 60 + +p.minute };
}
/** 某個時區的某一天幾點是什麼時間（毫秒）。日光節約時間跳過去的那一小時，算成跳過之後的 */
export function atLocal(date, min, tz) {
  const want = Date.parse(date + 'T00:00:00Z') + min * 60000;
  let t = want;
  for (let i = 0; i < 2; i++) { const l = localOf(t, tz); t += want - (Date.parse(l.date + 'T00:00:00Z') + l.min * 60000); }
  return t;
}
/** after 之後的下一次（毫秒）；days 是 '12345' 這樣（週一是 1） */
export function nextAt(time, days, tz, after) {
  const min = +time.slice(0, 2) * 60 + +time.slice(3), d0 = Date.parse(localOf(after, tz).date + 'T00:00:00Z');
  for (let i = 0; i <= 8; i++) {
    const d = new Date(d0 + i * DAY);
    if (!days.includes(String(d.getUTCDay() || 7))) continue;
    const t = atLocal(d.toISOString().slice(0, 10), min, tz);
    if (t > after) return t;
  }
  return null;
}
const tzOk = tz => { if (typeof tz !== 'string' || tz.length > 60) return false; try { localOf(0, tz); return true; } catch (e) { return false; } };

/* ---------- 送來的內容 ---------- */
function itemOf(kind, x) {
  const bad = () => err('invalid-argument', '提醒的內容不對。');
  if (!isMap(x) || typeof x.on !== 'boolean' || typeof x.time !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(x.time)) throw bad();
  const days = x.days === undefined ? '1234567' : x.days, ref = x.ref === undefined ? '' : x.ref;
  if (typeof days !== 'string' || !/^1?2?3?4?5?6?7?$/.test(days) || typeof ref !== 'string' || !/^[A-Za-z0-9_.-]{0,100}$/.test(ref)) throw bad();
  return { on: x.on && days !== '' && (kind !== 'daily' || ref !== ''), time: x.time, days, ref };
}
function deviceOf(sub, env) {
  const k = isMap(sub) && isMap(sub.keys) ? sub.keys : {};
  const bytes = t => { try { return typeof t === 'string' && t.length < 200 ? unb64u(t) : []; } catch (e) { return []; } };
  const p = bytes(k.p256dh);
  if (!isMap(sub) || !endpointOk(sub.endpoint, env.PUSH_TEST_HOST) || p.length !== 65 || p[0] !== 4 || bytes(k.auth).length !== 16) throw err('invalid-argument', '這個瀏覽器給的推送網址不能用。');
  return { endpoint: sub.endpoint, p256dh: k.p256dh, auth: k.auth };
}

async function vapidOf(db) {
  const row = await first(db, `SELECT v FROM push_keys WHERE k = 'vapid'`);
  // 第一次：產生一把。兩個請求同時來的話，後到的拿到先到的那一把
  return JSON.parse((row || await first(db, `INSERT INTO push_keys (k, v) VALUES ('vapid', ?1) ON CONFLICT (k) DO UPDATE SET v = push_keys.v RETURNING v`, JSON.stringify(await newVapid()))).v);
}
async function itemsOf(db, uid) {
  const rows = await all(db, 'SELECT kind, time, days, ref, next_at FROM reminders WHERE uid = ?1', uid);
  return Object.fromEntries(rows.map(r => [r.kind, { on: r.next_at != null, time: r.time, days: r.days, ref: r.ref }]));
}

export async function remindRoute(request, env, user, url) {
  if (user.via !== 'cookie') throw err('permission-denied', '這件事要在網頁上登入之後才能做。');
  const db = env.DB, path = url.pathname, now = Date.now();
  if (request.method === 'GET' && path === '/api/remind') return json({ key: (await vapidOf(db)).pub, items: await itemsOf(db, user.uid) });
  if (request.method !== 'POST') return null;
  if (path === '/api/remind') {
    const body = await readJson(request);
    if (!tzOk(body.tz) || !isMap(body.items) || !Object.keys(body.items).every(k => KINDS.includes(k))) throw err('invalid-argument', '提醒的內容不對。');
    const list = Object.entries(body.items).map(([k, x]) => { const i = itemOf(k, x);
      return [`INSERT INTO reminders (uid, kind, time, days, tz, ref, next_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)
        ON CONFLICT (uid, kind) DO UPDATE SET time = excluded.time, days = excluded.days, tz = excluded.tz, ref = excluded.ref, next_at = excluded.next_at`,
      user.uid, k, i.time, i.days, body.tz, i.ref, i.on ? nextAt(i.time, i.days, body.tz, now) : null]; });
    if (list.length) await batch(db, list);
    return json({ ok: true, items: await itemsOf(db, user.uid) });
  }
  if (path === '/api/remind/device') {
    const body = await readJson(request), d = deviceOf(body.sub, env), lang = LANGS.includes(body.lang) ? body.lang : 'zh';
    await batch(db, [
      // 同一台裝置換了帳號登入：跟著現在登入的人
      [`INSERT INTO push_devices (h, uid, endpoint, p256dh, auth, lang, origin, seen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
        ON CONFLICT (h) DO UPDATE SET uid = excluded.uid, p256dh = excluded.p256dh, auth = excluded.auth, lang = excluded.lang, origin = excluded.origin, seen = excluded.seen`,
      await sha256hex(d.endpoint), user.uid, d.endpoint, d.p256dh, d.auth, lang, url.origin, now],
      ['DELETE FROM push_devices WHERE uid = ?1 AND h NOT IN (SELECT h FROM push_devices WHERE uid = ?1 ORDER BY seen DESC LIMIT ?2)', user.uid, DEVICES],
    ]);
    return json({ ok: true });
  }
  if (path === '/api/remind/device/stop' || path === '/api/remind/test') {
    const { endpoint } = await readJson(request), h = await sha256hex(String(endpoint));
    if (path !== '/api/remind/test') { await all(db, 'DELETE FROM push_devices WHERE h = ?1 AND uid = ?2', h, user.uid); return json({ ok: true }); }
    const dev = await first(db, 'SELECT * FROM push_devices WHERE h = ?1 AND uid = ?2', h, user.uid);
    if (!dev) throw err('not-found', '這台裝置還沒有開通知。');
    const r = await send(db, await vapidOf(db), dev, 'test', message('test', dev));
    return json({ ok: r === 'ok', gone: r === 'gone' });
  }
  return null;
}

/* ---------- 通知的字和按下去要到哪裡 ---------- */
const PLAIN = new Set(['', '訓練', 'Workout', 'トレーニング']);   // 只有一次、又沒取名字的那種課表：寫課表的名字（跟網頁的 seName 一樣）
const TEXT = {
  zh: { plan: t => `今天排了：${t}`, moves: n => `${n} 個動作`, daily: '每日簡單操', jog: '每日超慢跑', yet: '今天還沒做', test: '收得到通知了' },
  en: { plan: t => `Today: ${t}`, moves: n => `${n} ${n === 1 ? 'exercise' : 'exercises'}`, daily: 'Daily easy moves', jog: 'Daily slow jog', yet: 'Not done yet today', test: 'Notifications are working' },
  ja: { plan: t => `今日のメニュー：${t}`, moves: n => `${n} 種目`, daily: '毎日のかんたん体操', jog: '毎日のスロージョギング', yet: '今日はまだです', test: '通知が届きました' },
};
function message(kind, dev, info = {}) {
  const T = TEXT[dev.lang] || TEXT.zh;
  const title = kind === 'plan' ? T.plan(info.title) : kind === 'test' ? 'HomeGym' : T[kind];
  const body = kind === 'test' ? T.test : kind === 'plan' ? (info.n ? T.moves(info.n) : '') : T.yet;
  const go = kind === 'daily' ? '#/plan/' + encodeURIComponent(info.ref) : kind === 'jog' ? '#/game/go/jog' : kind === 'test' ? '#/settings' : '#/';
  // web_push: 8030 是 iPhone 認得的寫法（Declarative Web Push）：網頁的 sw.js 沒有醒來也會顯示
  return { web_push: 8030, notification: { title, body, lang: { zh: 'zh-Hant', en: 'en', ja: 'ja' }[dev.lang] || 'zh-Hant', tag: 'hg-' + kind, navigate: dev.origin + '/' + go } };
}
async function send(db, vapid, dev, kind, msg, cache) {
  const r = await push(vapid, dev, msg, { topic: 'hg-' + kind, cache });
  if (r === 'gone') await all(db, 'DELETE FROM push_devices WHERE h = ?1', dev.h);
  return r;
}

/* ---------- 今天要不要提醒 ---------- */
const parse = t => { try { const o = JSON.parse(t); return isMap(o) ? o : null; } catch (e) { return null; } };
const docD = async (db, path) => { const r = await first(db, `SELECT json_extract(data, '$.d') AS d FROM docs WHERE path = ?1`, path); return r ? parse(r.d) : null; };
const docId = id => encodeURIComponent(id).replace(/\./g, '%2E');   // 文件的代號（跟網頁存的一樣）
/** 那一天的紀錄（logs 或 activities）。當天做的一定是當天零點以後才傳上來的，用時間先篩（有索引） */
async function dayOf(db, uid, store, date, since) {
  const rows = await all(db, `SELECT json_extract(data, '$.d') AS d FROM docs WHERE parent = ?1 AND s >= ?2 AND json_extract(json_extract(data, '$.d'), '$.date') = ?3 LIMIT 30`, `users/${uid}/${store}`, since, date);
  return rows.map(r => parse(r.d)).filter(Boolean);
}
const worked = l => Array.isArray(l.items) && l.items.some(i => i && ((Array.isArray(i.sets) && i.sets.length) || i.actId));
/** 要提醒就回傳通知要用的內容，不用提醒是 null */
export async function dueInfo(db, r) {
  const { date } = localOf(r.next_at, r.tz), since = atLocal(date, 0, r.tz);
  if (r.kind === 'jog') return (await dayOf(db, r.uid, 'activities', date, since)).some(a => isMap(a.game) && a.game.id === 'jog') ? null : {};
  let planId = r.ref, sessionId = null;
  if (r.kind === 'plan') {
    const sched = await docD(db, `users/${r.uid}/kv/schedule`), e = sched && isMap(sched[date]) ? sched[date] : null;
    if (!e || typeof e.planId !== 'string') return null;
    planId = e.planId; sessionId = e.sessionId;
  }
  const plan = await docD(db, `users/${r.uid}/plans/${docId(planId)}`), ses = plan && Array.isArray(plan.sessions) ? plan.sessions : [];
  const se = sessionId === null ? ses[0] : ses.find(x => x && x.id === sessionId);
  if (!se) return null;
  if (Array.isArray(se.steps)) {   // 耐力課：那天有同一種運動就算做完（跟網頁的 enduAct 一樣）
    const kindOf = t => (Object.hasOwn(ACTIVITY_TABLE.types, String(t)) ? t : 'other');
    if ((await dayOf(db, r.uid, 'activities', date, since)).some(a => kindOf(a.type) === kindOf(se.sport))) return null;
  } else if ((await dayOf(db, r.uid, 'logs', date, since)).some(l => l.planId === planId && (sessionId === null || l.sessionId === sessionId) && worked(l))) return null;
  const title = String((ses.length === 1 && PLAIN.has(String(se.title || '').trim()) ? plan.title : se.title) || plan.title || '').slice(0, 80);
  return { title, n: Array.isArray(se.items) ? se.items.length : 0, ref: planId };
}

/** 排程每分鐘叫一次。回傳 { due, sent } */
export async function runReminders(env, now = Date.now()) {
  const db = env.DB, cache = new Map(); let due = 0, sent = 0, vapid = null;
  const rows = await all(db, 'SELECT * FROM reminders WHERE next_at <= ?1 ORDER BY next_at LIMIT ?2', now, SENDS);
  for (const r of rows) {
    const devs = await all(db, 'SELECT * FROM push_devices WHERE uid = ?1 LIMIT ?2', r.uid, DEVICES);
    if (sent && sent + devs.length > SENDS) break;   // 送不完的下一分鐘再送
    // 先換成下一次再送：兩次排程疊在一起的時候，只有一邊換得到
    const mine = await first(db, 'UPDATE reminders SET next_at = ?1 WHERE uid = ?2 AND kind = ?3 AND next_at = ?4 RETURNING uid', nextAt(r.time, r.days, r.tz, now), r.uid, r.kind, r.next_at);
    if (!mine) continue;
    due++;
    if (now - r.next_at > LATE) continue;   // 晚太多了（例如網站停過）：不補送
    try {
      const info = devs.length ? await dueInfo(db, r) : null;
      if (!info) continue;
      vapid = vapid || await vapidOf(db);
      for (const d of devs) { sent++; await send(db, vapid, d, r.kind, message(r.kind, d, info), cache); }
    } catch (e) { console.error('提醒沒有送成', r.kind, e); }   // 一個人的出錯不能擋住後面的人
  }
  return { due, sent };
}

/* 定時提醒（server/lib/remind.mjs、push.mjs）的檢查：伺服器用 server/dev.mjs 的 serve() 在同一個行程裡跑起來，推送服務換成這裡開的假的，
   收到的內容用裝置的私鑰解開來看。排程直接叫 runReminders，時間自己給。
   用法：node test/server/remind.mjs     環境變數：PORT_BASE（預設 9300；用到 PORT_BASE+1、+2）。帳號和資料都是假的，只連 127.0.0.1。有一項不對就以非 0 結束。 */
import http from 'node:http';
import fs from 'node:fs';
import { serve } from '../../server/dev.mjs';
import { encrypt, endpointOk, unb64u } from '../../server/lib/push.mjs';
import { atLocal, localOf, nextAt, runReminders, SENDS } from '../../server/lib/remind.mjs';
import { REMIND_SCHEMA } from '../../server/lib/remind-schema.mjs';
import { b64u } from '../../server/lib/util.mjs';

const PB = +(process.env.PORT_BASE || 9300), MAIN = `http://127.0.0.1:${PB + 1}`, HOST = `127.0.0.1:${PB + 2}`, TZ = 'Asia/Taipei';
let pass = 0, fail = 0;
const check = (name, cond, detail) => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 900)); } };
const S = crypto.subtle, EC = { name: 'ECDH', namedCurve: 'P-256' }, enc = t => new TextEncoder().encode(t);
const iso = ms => new Date(ms).toISOString();

/* 假的推送服務：收到的都記下來；網址裡有 gone 的回 410 */
const got = [];
const fake = http.createServer((req, res) => { const c = []; req.on('data', d => c.push(d)); req.on('end', () => { got.push({ url: req.url, h: req.headers, body: new Uint8Array(Buffer.concat(c)) }); res.writeHead(req.url.includes('gone') ? 410 : 201).end(); }); });
await new Promise(r => fake.listen(PB + 2, '127.0.0.1', r));
/* 一台裝置：自己的鑰匙，和解開收到的內容 */
async function device(name) {
  const pair = await S.generateKey(EC, true, ['deriveBits']), pub = new Uint8Array(await S.exportKey('raw', pair.publicKey)), auth = crypto.getRandomValues(new Uint8Array(16));
  const hk = async (salt, key, info, n) => new Uint8Array(await S.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await S.importKey('raw', key, 'HKDF', false, ['deriveBits']), n * 8));
  return { sub: { endpoint: `http://${HOST}/${name}`, keys: { p256dh: b64u(pub), auth: b64u(auth) } },
    async open(b) {
      const salt = b.slice(0, 16), as = b.slice(21, 21 + b[20]), shared = new Uint8Array(await S.deriveBits({ name: 'ECDH', public: await S.importKey('raw', as, EC, false, []) }, pair.privateKey, 256));
      const ikm = await hk(auth, shared, Buffer.concat([enc('WebPush: info\0'), pub, as]), 32), key = await S.importKey('raw', await hk(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
      const out = new Uint8Array(await S.decrypt({ name: 'AES-GCM', iv: await hk(salt, ikm, enc('Content-Encoding: nonce\0'), 12) }, key, b.slice(21 + b[20])));
      return JSON.parse(new TextDecoder().decode(out.slice(0, -1)));
    } };
}

const app = serve({ port: PB + 1, migrations: false, env: { DEV_LOGIN: '1', PUSH_TEST_HOST: HOST } });
await new Promise(r => app.server.on('listening', r));
const env = { DB: app.db };
async function req(method, path, { cookie, bearer, body, origin } = {}) {
  const h = {}; if (cookie) h.cookie = cookie; if (bearer) h.authorization = 'Bearer ' + bearer; if (origin) h.origin = origin;
  if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(MAIN + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) });
  const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch (e) { /* */ }
  return { status: r.status, j, cookies: r.headers.getSetCookie() };
}
const login = async sub => (await req('POST', '/api/dev/login', { body: { sub, email: sub + '@example.com', name: sub } })).cookies.find(c => c.startsWith('hg_s=')).split(';')[0];
const post = (cookie, path, body) => req('POST', path, { cookie, origin: MAIN, body });
const put = async (cookie, uid, store, id, d) => { const r = await post(cookie, '/api/commit', { writes: [{ set: `users/${uid}/${store}/${id}`, data: { id, d: JSON.stringify(d), _u: Date.now(), _s: { $serverTime: true } } }] }); if (r.status !== 200) throw new Error(JSON.stringify(r.j)); };
const next = (uid, kind) => { const r = app.db.raw.prepare('SELECT next_at FROM reminders WHERE uid = ? AND kind = ?').get(uid, kind); return r && r.next_at; };
const force = (uid, kind, at) => app.db.raw.prepare('UPDATE reminders SET next_at = ? WHERE uid = ? AND kind = ?').run(at, uid, kind);
/* 讓那一種提醒的時間剛好到了，跑一次排程，回傳推出去的 */
const fire = async (uid, kind, now = Date.now()) => { got.length = 0; force(uid, kind, now - 1000); const r = await runReminders(env, now); return { ...r, got: got.slice() }; };

try {
  // ---------- 只看函式 ----------
  const jwk = { kty: 'EC', crv: 'P-256', d: 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw' }, pubText = 'BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', pt = unb64u(pubText);
  Object.assign(jwk, { x: b64u(pt.slice(1, 33)), y: b64u(pt.slice(33)) });
  const pair = { privateKey: await S.importKey('jwk', jwk, EC, false, ['deriveBits']), publicKey: await S.importKey('raw', pt, EC, true, []) };
  const out = b64u(await encrypt('When I grow up, I want to be a watermelon', 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', 'BTBZMqHH6r4Tts7J_aSIgg', { salt: unb64u('DGv6ra1nlYgDCS1FRnbzlw'), pair }));
  check('U1 encryption gives exactly the example in RFC 8291', out === 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN', out);
  check('U2 only the known push services are accepted', endpointOk('https://fcm.googleapis.com/fcm/send/x') && endpointOk('https://web.push.apple.com/x') && endpointOk('https://updates.push.services.mozilla.com/wpush/v2/x') && endpointOk('https://wns2-sg2p.notify.windows.com/w/?token=x')
    && !endpointOk('https://example.com/x') && !endpointOk('http://fcm.googleapis.com/x') && !endpointOk('https://evilpush.apple.com/x') && !endpointOk('https://fcm.googleapis.com.example.com/x') && !endpointOk('https://fcm.googleapis.com:8443/x') && !endpointOk(`http://${HOST}/x`) && !endpointOk('x'));
  const T = t => Date.parse(t);
  check('U3 next time: later today, tomorrow, and the next chosen weekday (Taipei)', nextAt('18:30', '1234567', TZ, T('2026-12-31T06:00:00Z')) === T('2026-12-31T10:30:00Z') && nextAt('08:00', '1234567', TZ, T('2026-12-31T06:00:00Z')) === T('2027-01-01T00:00:00Z')
    && nextAt('20:30', '1', TZ, T('2026-12-31T06:00:00Z')) === T('2027-01-04T12:30:00Z') && nextAt('08:00', '5', TZ, T('2027-01-01T00:00:00Z')) === T('2027-01-08T00:00:00Z') && nextAt('08:00', '', TZ, 0) === null);
  check('U4 the clock change in other time zones is followed', nextAt('08:00', '1234567', 'America/New_York', T('2026-03-07T20:00:00Z')) === T('2026-03-08T12:00:00Z') && nextAt('08:00', '1234567', 'America/New_York', T('2026-03-06T20:00:00Z')) === T('2026-03-07T13:00:00Z')
    && nextAt('02:30', '1234567', 'America/New_York', T('2026-03-08T05:30:00Z')) > T('2026-03-08T05:30:00Z') && localOf(atLocal('2026-11-01', 480, 'America/New_York'), 'America/New_York').min === 480);
  check('U5 the migration file is the same as the schema', fs.readFileSync(new URL('../../server/migrations/0003_remind.sql', import.meta.url), 'utf8').split('\n').filter(l => l && !l.startsWith('--')).join('\n') === REMIND_SCHEMA.map(s => s + ';').join('\n'));

  // ---------- 存提醒和裝置 ----------
  const A = await login('uA'), B = await login('uB'), d1 = await device('a1'), d2 = await device('b1');
  let r = await req('GET', '/api/remind');
  check('S1 without signing in there is nothing to see', r.status === 401);
  r = await req('GET', '/api/remind', { cookie: A }); const r2 = await req('GET', '/api/remind', { cookie: B });
  check('S2 an empty database makes its own tables and one key that stays the same', r.status === 200 && unb64u(r.j.key).length === 65 && r.j.key === r2.j.key && Object.keys(r.j.items).length === 0, r.j);
  const items = { plan: { on: true, time: '18:30' }, daily: { on: true, time: '08:00', days: '12345', ref: 'pd' }, jog: { on: false, time: '20:30', days: '1234567' } };
  r = await post(A, '/api/remind', { tz: TZ, items });
  check('S3 reminders are saved; the ones turned on have a next time, the ones turned off do not', r.status === 200 && r.j.items.plan.on && r.j.items.daily.days === '12345' && r.j.items.jog.on === false && r.j.items.jog.time === '20:30' && next('uA', 'plan') > Date.now() && next('uA', 'jog') === null, r.j);
  const bad = await Promise.all([{ tz: 'Nope/Nope', items }, { tz: TZ, items: { x: items.plan } }, { tz: TZ, items: { plan: { on: true, time: '24:00' } } }, { tz: TZ, items: { plan: { on: true, time: '08:00', days: '88' } } }, { tz: TZ, items: { daily: { on: true, time: '08:00', ref: '../x' } } }, { tz: TZ }].map(b => post(A, '/api/remind', b)));
  check('S4 a time, day, kind or time zone that does not exist is refused', bad.every(x => x.status === 400), bad.map(x => x.status));
  r = await post(A, '/api/remind/device', { sub: { ...d1.sub, endpoint: 'https://example.com/x' }, lang: 'zh' });
  const rk = await post(A, '/api/remind/device', { sub: { ...d1.sub, keys: { p256dh: 'AAAA', auth: d1.sub.keys.auth } }, lang: 'zh' });
  check('S5 a push address of some other site, or a broken key, is refused', r.status === 400 && rk.status === 400);
  r = await post(A, '/api/remind/test', { endpoint: d1.sub.endpoint });
  check('S6 a test needs this device to be turned on first', r.status === 404);
  await post(A, '/api/remind/device', { sub: d1.sub, lang: 'zh' }); await post(B, '/api/remind/device', { sub: d2.sub, lang: 'ja' });
  r = await post(A, '/api/remind/test', { endpoint: d1.sub.endpoint });
  let m = await d1.open(got[0].body);
  check('S7 the test reaches the device and can be opened with its key', r.j.ok === true && got.length === 1 && m.web_push === 8030 && m.notification.title === 'HomeGym' && m.notification.navigate === MAIN + '/#/settings', m);
  const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(got[0].h.authorization), [h64, p64, s64] = jwt.split('.'), claim = JSON.parse(Buffer.from(p64, 'base64url'));
  const vk = await S.importKey('raw', unb64u(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  check('S8 it is signed with the same key the page was given, for that push service, for at most a day', k === r2.j.key && await S.verify({ name: 'ECDSA', hash: 'SHA-256' }, vk, unb64u(s64), enc(h64 + '.' + p64)) && claim.aud === `http://${HOST}` && claim.exp > Date.now() / 1000 && claim.exp <= Date.now() / 1000 + 86400 && got[0].h['content-encoding'] === 'aes128gcm' && +got[0].h.ttl > 0, claim);
  r = await post(B, '/api/remind/test', { endpoint: d1.sub.endpoint });
  check('S9 someone else cannot send to or remove my device', r.status === 404 && (await post(B, '/api/remind/device/stop', { endpoint: d1.sub.endpoint })).status === 200 && (await post(A, '/api/remind/test', { endpoint: d1.sub.endpoint })).status === 200);

  // ---------- 時間到了 ----------
  const today = localOf(Date.now(), TZ).date;
  const plan = (id, title, se) => ({ id, title, sessions: [{ id: 's1', title: '訓練', items: [{ exerciseId: 'x' }, { exerciseId: 'y' }], ...se }] });
  await put(A, 'uA', 'plans', 'p1', plan('p1', '下肢日')); await put(A, 'uA', 'plans', 'pd', plan('pd', '每日簡單操')); await put(A, 'uA', 'plans', 'pr', plan('pr', '輕鬆跑', { items: [], sport: 'running', steps: [{}] }));
  let f = await fire('uA', 'plan');
  check('R1 a day with nothing planned: no notification, and the next time is moved on', f.due === 1 && f.sent === 0 && next('uA', 'plan') > Date.now(), f);
  await put(A, 'uA', 'kv', 'schedule', { [today]: { planId: 'p1', sessionId: 's1' } });
  f = await fire('uA', 'plan'); m = f.got[0] && await d1.open(f.got[0].body);
  check('R2 a planned day: the plan\'s name and how many exercises; only my own device gets it', f.sent === 1 && f.got.length === 1 && f.got[0].url === '/a1' && m.notification.title === '今天排了：下肢日' && m.notification.body === '2 個動作' && m.notification.navigate === MAIN + '/#/', { f: f.sent, m });
  await put(A, 'uA', 'plans', 'p1', { ...plan('p1', '第 50 週'), sessions: [{ id: 's1', title: '推日', items: [{}] }] }); f = await fire('uA', 'plan'); m = await d1.open(f.got[0].body);
  check('R2b a session that has its own name is called by that name', m.notification.title === '今天排了：推日', m); await put(A, 'uA', 'plans', 'p1', plan('p1', '下肢日'));
  got.length = 0; const again = await runReminders(env);
  check('R3 the next minute does not send it again', again.due === 0 && got.length === 0, again);
  force('uA', 'plan', Date.now() - 1000); got.length = 0; const both = await Promise.all([runReminders(env), runReminders(env)]);
  check('R4 two runs at the same moment send it once', got.length === 1 && both[0].due + both[1].due === 1, both);
  const log = (id, planId, sets) => ({ id, planId, sessionId: 's1', date: today, status: 'active', items: [{ exerciseId: 'x', sets }] });
  await put(A, 'uA', 'logs', 'l0', log('l0', 'p1', [])); f = await fire('uA', 'plan');
  check('R5 opened but nothing done yet: still reminded', f.sent === 1);
  await put(A, 'uA', 'logs', 'l1', log('l1', 'p1', [{ reps: 8 }])); f = await fire('uA', 'plan');
  check('R6 already training or done today: not reminded', f.due === 1 && f.sent === 0, f);
  f = await fire('uA', 'daily'); m = f.got[0] && await d1.open(f.got[0].body);
  check('R7 the daily moves are separate from the plan, and open their own page', f.sent === 1 && m.notification.title === '每日簡單操' && m.notification.navigate === MAIN + '/#/plan/pd', m);
  await put(A, 'uA', 'logs', 'l2', log('l2', 'pd', [{ reps: 8 }]));
  check('R8 daily moves done today: not reminded', (await fire('uA', 'daily')).sent === 0);
  await put(A, 'uA', 'kv', 'schedule', { [today]: { planId: 'pr', sessionId: 's1' } });
  const r9 = (await fire('uA', 'plan')).sent; await put(A, 'uA', 'activities', 'a1', { id: 'a1', date: today, type: 'running' });
  check('R9 a planned run counts as done once there is a run that day', r9 === 1 && (await fire('uA', 'plan')).sent === 0);
  await post(B, '/api/remind', { tz: TZ, items: { jog: { on: true, time: '20:30' } } });
  f = await fire('uB', 'jog'); m = f.got[0] && await d2.open(f.got[0].body);
  check('R10 slow jog, in the language of that device', f.sent === 1 && f.got[0].url === '/b1' && m.notification.title === '毎日のスロージョギング' && m.notification.navigate === MAIN + '/#/game/go/jog', m);
  await put(B, 'uB', 'activities', 'j1', { id: 'j1', date: today, type: 'running', game: { id: 'jog', score: 900 } });
  check('R11 jogged in the game today: not reminded', (await fire('uB', 'jog')).sent === 0);
  force('uB', 'jog', Date.now() - 3 * 3600000); const late = await runReminders(env);
  check('R12 more than two hours late (the site was down): skipped, not sent late', late.due === 1 && late.sent === 0 && next('uB', 'jog') > Date.now(), late);
  const g = await device('gone1'); await post(A, '/api/remind/device', { sub: g.sub, lang: 'en' }); await put(A, 'uA', 'kv', 'schedule', { [today]: { planId: 'pd', sessionId: 's1' } });
  app.db.raw.prepare(`DELETE FROM docs WHERE path LIKE 'users/uA/logs/%'`).run();
  f = await fire('uA', 'plan'); const left = app.db.raw.prepare(`SELECT count(*) AS n FROM push_devices WHERE uid = 'uA'`).get().n;
  check('R13 a device that no longer accepts notifications is removed; the other one still gets it', f.got.length === 2 && left === 1, { n: f.got.length, left });
  await put(A, 'uA', 'plans', 'pd', { id: 'pd' });
  check('R14 a broken or deleted plan is skipped without stopping anything', (await fire('uA', 'daily')).sent === 0);

  // 很多人同一分鐘：一次最多送 SENDS 則，剩下的下一次送完
  const N = SENDS + 3, ins = app.db.raw.prepare('INSERT INTO push_devices (h, uid, endpoint, p256dh, auth, lang, origin, seen) VALUES (?, ?, ?, ?, ?, ?, ?, 1)'), at = Date.now() - 1000;
  for (let i = 0; i < N; i++) { ins.run('h' + i, 'm' + i, `http://${HOST}/m${i}`, d1.sub.keys.p256dh, d1.sub.keys.auth, 'zh', MAIN); app.db.raw.prepare(`INSERT INTO reminders (uid, kind, time, days, tz, next_at) VALUES (?, 'jog', '20:30', '1234567', ?, ?)`).run('m' + i, TZ, at); }
  got.length = 0; const n1 = (await runReminders(env)).sent, n2 = (await runReminders(env)).sent;
  check('R15 many people in the same minute: sent in batches, everyone exactly once', n1 === SENDS && n2 === 3 && new Set(got.map(x => x.url)).size === N && got.length === N, { n1, n2 });

  // 同一台裝置換人登入、關掉
  await post(B, '/api/remind/device', { sub: d1.sub, lang: 'zh' });
  check('S10 the same device signed in as someone else follows the new person', app.db.raw.prepare('SELECT uid FROM push_devices WHERE endpoint = ?').get(d1.sub.endpoint).uid === 'uB');
  await post(B, '/api/remind/device/stop', { endpoint: d1.sub.endpoint });
  check('S11 turning a device off removes it', !app.db.raw.prepare('SELECT 1 FROM push_devices WHERE endpoint = ?').get(d1.sub.endpoint));
  r = await req('POST', '/api/remind', { cookie: A, origin: 'https://evil.example', body: { tz: TZ, items } });
  const tok = (await post(A, '/api/tokens', { label: 'x' })).j.token, t = await req('GET', '/api/remind', { bearer: tok });
  check('S12 other sites and access tokens cannot use it', r.status === 403 && t.status === 403, [r.status, t.status]);
} catch (e) { fail++; console.log('FAIL', e.stack || e); }
console.log(`\n${pass} passed, ${fail} failed`);
fake.close(); fake.closeAllConnections(); await app.close();
process.exit(fail ? 1 : 0);

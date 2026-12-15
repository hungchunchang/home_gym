/* 連結 Strava（server/lib/strava.mjs）的檢查：伺服器用 server/dev.mjs 的 serve() 在同一個行程裡跑起來，Strava 換成假的（也在這個行程裡）。
   用法：node test/server/strava.mjs     環境變數：PORT_BASE（預設 9300）；用到 PORT_BASE+1（HomeGym）、+2（假的 Strava）。
   沒有任何東西連到外面；帳號和資料都是假的。有一項不對就以非 0 結束。 */
import http from 'node:http';
import { serve } from '../../server/dev.mjs';
import { fromStrava, stravaType, sameElsewhere } from '../../server/lib/strava.mjs';

const PB = +(process.env.PORT_BASE || 9300);
const MAIN = `http://127.0.0.1:${PB + 1}`, FAKE = `http://127.0.0.1:${PB + 2}`;
let pass = 0, fail = 0;
const check = (name, cond, detail) => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 900)); } };

/* ---------- 假的 Strava ---------- */
const S = { activities: new Map(), tokens: new Map(), calls: [], deauth: 0, codeAthlete: { c1: 501, c2: 501, c3: 502 } };
const now = () => Math.floor(Date.now() / 1000);
const act = (id, o = {}) => ({ id, name: '河濱慢跑', sport_type: 'Run', type: 'Run', start_date_local: '2026-12-01T06:30:00Z', elapsed_time: 1900, moving_time: 1800, distance: 5012.3,
  total_elevation_gain: 12, has_heartrate: true, average_heartrate: 148.2, max_heartrate: 171, average_cadence: 84.5, calories: 380, ...o });
const fake = http.createServer(async (req, res) => {
  const u = new URL(req.url, FAKE); let body = ''; for await (const c of req) body += c;
  S.calls.push(req.method + ' ' + u.pathname);
  const send = (st, o) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/oauth/token') {
    const f = new URLSearchParams(body);
    if (f.get('client_secret') !== 'sv-secret') return send(401, {});
    if (f.get('grant_type') === 'authorization_code') {
      const ath = S.codeAthlete[f.get('code')]; if (!ath) return send(400, {});
      const a = 'acc-' + f.get('code'); S.tokens.set(a, ath);
      return send(200, { access_token: a, refresh_token: 'ref-' + f.get('code'), expires_at: S.expireNow ? now() - 10 : now() + 3600, athlete: { id: ath, firstname: '小', lastname: '安' } });
    }
    if (f.get('grant_type') === 'refresh_token') { const a = 'acc2-' + f.get('refresh_token'); S.tokens.set(a, 501); S.refreshed = (S.refreshed || 0) + 1; return send(200, { access_token: a, refresh_token: f.get('refresh_token'), expires_at: now() + 3600 }); }
    return send(400, {});
  }
  if (u.pathname === '/oauth/deauthorize') { S.deauth++; return send(200, {}); }
  const who = S.tokens.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
  if (!who) return send(401, {});
  if (u.pathname === '/api/v3/athlete/activities') return send(200, [...S.activities.values()].filter(a => a.owner === who));
  const m = /^\/api\/v3\/activities\/(\d+)$/.exec(u.pathname);
  if (m) { const a = S.activities.get(+m[1]); return a && a.owner === who ? send(200, a) : send(404, {}); }
  send(404, {});
});
await new Promise(r => fake.listen(PB + 2, '127.0.0.1', r));

const app = serve({ port: PB + 1, env: { DEV_LOGIN: '1', STRAVA_CLIENT_ID: '123', STRAVA_CLIENT_SECRET: 'sv-secret', STRAVA_VERIFY_TOKEN: 'verify-me', STRAVA_URL: FAKE, TIMEZONE: 'Asia/Taipei' } });
await new Promise(r => app.server.on('listening', r));

async function req(method, path, { cookie, body, origin } = {}) {
  const h = {}; if (cookie) h.cookie = cookie; if (origin) h.origin = origin;
  if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(MAIN + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* */ }
  return { status: r.status, j, loc: r.headers.get('location'), cookies: r.headers.getSetCookie() };
}
async function login(sub) { const r = await req('POST', '/api/dev/login', { body: { sub, email: sub + '@example.com', name: sub } }); return r.cookies.find(c => c.startsWith('hg_s=')).split(';')[0]; }
const read = async (cookie, ops) => (await req('POST', '/api/read', { cookie, body: { ops } }));
const acts = async (cookie, uid) => { const r = await read(cookie, [{ list: `users/${uid}/activities` }]); return r.status === 200 ? r.j.results[0].map(e => JSON.parse(e.data.d)) : { error: r.status }; };
/** 從開始連結走到回來：回傳 callback 的回應 */
async function link(cookie, code, o = {}) {
  const s = await req('GET', '/auth/strava/start', { cookie });
  const flow = (s.cookies.find(c => c.startsWith('hg_sv=')) || '').split(';')[0];
  const state = s.loc ? new URL(s.loc).searchParams.get('state') : '';
  const qs = new URLSearchParams({ state: o.state || state, ...(o.error ? { error: o.error } : { code, scope: o.scope || 'read,activity:read_all' }) });
  return { start: s, cb: await req('GET', '/auth/strava/callback?' + qs, { cookie: [o.cookie || cookie, flow].filter(Boolean).join('; ') }) };
}
const hook = ev => req('POST', '/api/strava/webhook', { body: { subscription_id: 1, event_time: now(), updates: {}, ...ev } });
const putDoc = (p, o) => {   // 直接寫進資料庫（家人的關係）
  const db = app.db.raw, v = db.prepare("UPDATE meta SET v = v + 1 WHERE k = 'clock' RETURNING v").get().v;
  db.prepare('INSERT INTO docs (path, parent, id, data, v) VALUES (?, ?, ?, ?, ?)').run(p, p.slice(0, p.lastIndexOf('/')), p.slice(p.lastIndexOf('/') + 1), JSON.stringify(o), v);
};

try {
  /* ---------- A. 轉換 ---------- */
  const r1 = fromStrava(act(9, { laps: [{ elapsed_time: 950, distance: 2500, average_heartrate: 145, average_cadence: 84 }, { elapsed_time: 950, distance: 2512, average_heartrate: 151 }] }));
  check('A1 a run becomes activity/v1: local start time without Z, durations, distance, heart rate, calories, source and id',
    r1.type === 'running' && r1.startedAt === '2026-12-01T06:30:00' && r1.durationSec === 1900 && r1.movingSec === 1800 && r1.distanceM === 5012.3 && r1.avgHr === 148.2 && r1.calories === 380 && r1.source === 'strava' && r1.sourceId === '9', r1);
  check('A2 running cadence is doubled to steps per minute (Strava counts one foot), laps carried over', r1.avgCadence === 169 && r1.laps.length === 2 && r1.laps[0].avgCadence === 168, r1);
  check('A3 sport types map to our kinds', stravaType('GravelRide') === 'cycling' && stravaType('VirtualRide') === 'cycling' && stravaType('TrailRun') === 'running' && stravaType('Swim') === 'swimming'
    && stravaType('WeightTraining') === 'strength' && stravaType('Hike') === 'hiking' && stravaType('Kitesurf') === 'other');
  const ride = fromStrava(act(10, { sport_type: 'Ride', average_cadence: 88, average_watts: 190, device_watts: true }));
  check('A4 a ride keeps cadence as is and its power', ride.type === 'cycling' && ride.avgCadence === 88 && ride.avgPowerW === 190, ride);
  check('A5 the same start (within 2 minutes) of the same kind from another source counts as the same activity',
    !!sameElsewhere(r1, [{ source: 'garmin', type: 'running', startedAt: '2026-12-01T06:31:30' }]) && !sameElsewhere(r1, [{ source: 'garmin', type: 'running', startedAt: '2026-12-01T06:33:00' }])
    && !sameElsewhere(r1, [{ source: 'garmin', type: 'cycling', startedAt: '2026-12-01T06:30:00' }]));

  /* ---------- B. 連結 ---------- */
  const A = await login('uA'), B = await login('uB');
  let r = await req('GET', '/api/strava', { cookie: A });
  check('B1 status before linking: ready, not linked', r.status === 200 && r.j.ready === true && r.j.linked === false, r);
  r = await req('GET', '/api/strava');
  check('B2 status needs a signed-in person', r.status === 401, r.status);
  r = await req('GET', '/auth/strava/start');
  check('B3 starting without signing in sends back to settings', r.status === 302 && /login=needed/.test(r.loc), r.loc);
  S.activities.set(1, { ...act(1, { start_date_local: '2026-12-10T06:30:00Z' }), owner: 501 });
  S.activities.set(2, { ...act(2, { sport_type: 'Ride', name: '早上騎車', start_date_local: '2026-12-11T07:00:00Z', elapsed_time: 3600, moving_time: 3500, distance: 30000 }), owner: 501 });
  let { start: st, cb } = await link(A, 'c1');
  const au = new URL(st.loc);
  check('B4 start goes to Strava with our client id, callback, read_all scope and a state', au.origin === FAKE && au.pathname === '/oauth/authorize' && au.searchParams.get('client_id') === '123'
    && au.searchParams.get('redirect_uri') === MAIN + '/auth/strava/callback' && au.searchParams.get('scope') === 'read,activity:read_all' && (au.searchParams.get('state') || '').length > 20, st.loc);
  check('B5 callback links and returns to settings', cb.status === 302 && cb.loc === '/#/settings?strava=ok', cb);
  r = await req('GET', '/api/strava', { cookie: A });
  check('B6 status after linking: linked, with the Strava name', r.j.linked === true && r.j.name === '小 安' && r.j.last > 0, r.j);
  let mine = await acts(A, 'uA');
  check('B7 the recent activities came in right after linking', Array.isArray(mine) && mine.length === 2 && mine.every(a => a.source === 'strava') && mine.some(a => a.type === 'cycling'), mine);
  const row = app.db.raw.prepare('SELECT tok FROM strava WHERE uid = ?').get('uA');
  check('B8 the Strava tokens are stored encrypted', row && !row.tok.includes('acc-c1') && !row.tok.includes('ref-c1'), row);
  ({ cb } = await link(B, 'c2'));
  check('B9 the same Strava account cannot be linked to a second person', cb.loc === '/#/settings?strava=taken', cb.loc);
  ({ cb } = await link(B, 'c3', { state: 'wrong-state-wrong-state-xx' }));
  check('B10 a wrong state is refused', cb.loc === '/#/settings?strava=failed', cb.loc);
  ({ cb } = await link(B, 'c3', { cookie: A }));
  check('B11 finishing as another person than the one who started is refused', cb.loc === '/#/settings?strava=failed', cb.loc);
  ({ cb } = await link(B, 'c3', { scope: 'read' }));
  check('B12 without permission to read activities nothing is linked', cb.loc === '/#/settings?strava=scope' && (await req('GET', '/api/strava', { cookie: B })).j.linked === false, cb.loc);
  ({ cb } = await link(B, 'c3', { error: 'access_denied' }));
  check('B13 pressing cancel on Strava comes back as denied', cb.loc === '/#/settings?strava=denied', cb.loc);

  /* ---------- C. Webhook ---------- */
  r = await req('GET', '/api/strava/webhook?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=abc123');
  check('C1 subscription check answers the challenge with the right verify token', r.status === 200 && r.j['hub.challenge'] === 'abc123', r);
  r = await req('GET', '/api/strava/webhook?hub.mode=subscribe&hub.verify_token=nope&hub.challenge=abc123');
  check('C2 a wrong verify token is refused', r.status === 403, r.status);
  S.activities.set(3, { ...act(3, { start_date_local: '2026-12-12T06:00:00Z', name: '間歇' }), owner: 501 });
  r = await hook({ object_type: 'activity', object_id: 3, aspect_type: 'create', owner_id: 501 });
  mine = await acts(A, 'uA');
  check('C3 a new activity on Strava is recorded', r.status === 200 && mine.length === 3 && mine.some(a => a.title === '間歇'), mine.length);
  S.activities.get(3).name = '間歇 400×10';
  await hook({ object_type: 'activity', object_id: 3, aspect_type: 'update', owner_id: 501, updates: { title: '間歇 400×10' } });
  mine = await acts(A, 'uA');
  check('C4 a change on Strava updates the same record', mine.length === 3 && mine.some(a => a.title === '間歇 400×10'), mine.map(a => a.title));
  await hook({ object_type: 'activity', object_id: 3, aspect_type: 'delete', owner_id: 501 });
  mine = await acts(A, 'uA');
  check('C5 deleting on Strava deletes it here', mine.length === 2 && !mine.some(a => a.sourceId === '3'), mine.length);
  r = await hook({ object_type: 'activity', object_id: 99, aspect_type: 'create', owner_id: 777 });
  check('C6 an event for a Strava account nobody linked is ignored', r.status === 200 && (await acts(A, 'uA')).length === 2);
  // Garmin 匯入過的同一次
  r = await req('POST', '/api/commit', { cookie: A, body: { writes: [{ set: 'users/uA/activities/garmin-1', data: { id: 'garmin-1', d: JSON.stringify({ id: 'garmin-1', date: '2026-12-13', startedAt: '2026-12-13T06:00:00', type: 'running', title: '晨跑', durationSec: 1800, source: 'garmin', sourceId: '1' }), _u: 1, _s: { $serverTime: true } } }] } });
  check('C7a a Garmin run of the same morning is saved first', r.status === 200, r.j);
  S.activities.set(4, { ...act(4, { start_date_local: '2026-12-13T06:01:00Z' }), owner: 501 });
  await hook({ object_type: 'activity', object_id: 4, aspect_type: 'create', owner_id: 501 });
  mine = await acts(A, 'uA');
  check('C7 the same run already imported from Garmin is not recorded twice', mine.length === 3 && !mine.some(a => a.sourceId === '4'), mine.map(a => a.id));
  // 本人在 HomeGym 刪掉的，Strava 那邊改標題也不會回來
  const delId = mine.find(a => a.source === 'strava' && a.sourceId === '1').id;
  await req('POST', '/api/commit', { cookie: A, body: { writes: [{ delete: `users/uA/activities/${delId}` }, { set: `users/uA/gone/activities_${delId}`, data: { st: 'activities', id: delId, _u: 1, _s: { $serverTime: true } } }] } });
  await hook({ object_type: 'activity', object_id: 1, aspect_type: 'update', owner_id: 501, updates: { title: 'x' } });
  check('C8 an activity deleted in HomeGym does not come back on a later Strava update', !(await acts(A, 'uA')).some(a => a.source === 'strava' && a.sourceId === '1'));
  // 通行證到期：先換新的再要
  app.db.raw.prepare('UPDATE strava SET exp = ? WHERE uid = ?').run(now() - 5, 'uA');
  S.activities.set(5, { ...act(5, { start_date_local: '2026-12-14T06:00:00Z', name: '恢復跑' }), owner: 501 });
  await hook({ object_type: 'activity', object_id: 5, aspect_type: 'create', owner_id: 501 });
  check('C9 an expired token is refreshed before asking Strava', S.refreshed === 1 && (await acts(A, 'uA')).some(a => a.title === '恢復跑'), S.refreshed);

  /* ---------- D. 只有本人看得到 ---------- */
  putDoc('users/uA/fam/uB', { inv: 'x', _s: Date.now() }); putDoc('users/uB/fam/uA', { inv: 'x', _s: Date.now() });
  const seen = await acts(B, 'uA');
  check('D1 family sees the person\'s other activities but none from Strava', Array.isArray(seen) && seen.length === 1 && seen[0].source === 'garmin', seen);
  const sid = (await acts(A, 'uA')).find(a => a.source === 'strava').id;
  r = await read(B, [{ get: `users/uA/activities/${sid}` }]);
  check('D2 reading one Strava activity of someone else gives nothing', r.status === 200 && r.j.results[0] === null, r.j);
  r = await read(A, [{ get: `users/uA/activities/${sid}` }]);
  check('D3 the person still reads their own', r.status === 200 && r.j.results[0] !== null);

  /* ---------- E. 解除連結 ---------- */
  r = await req('POST', '/api/strava/unlink', { cookie: A, body: {}, origin: 'https://evil.example' });
  check('E1 unlinking from another site is refused', r.status === 403, r.status);
  r = await req('POST', '/api/strava/unlink', { cookie: A, body: {} });
  const left = await acts(A, 'uA');
  check('E2 unlinking tells Strava, stops linking, keeps the records unless asked', r.status === 200 && r.j.removed === 0 && S.deauth === 1 && (await req('GET', '/api/strava', { cookie: A })).j.linked === false && left.some(a => a.source === 'strava'), r.j);
  await link(A, 'c1');
  r = await req('POST', '/api/strava/unlink', { cookie: A, body: { purge: true } });
  const after = await acts(A, 'uA');
  check('E3 unlinking with purge deletes the activities from Strava and leaves the others', r.j.removed >= 1 && after.length === 1 && after[0].source === 'garmin', after);
  await link(A, 'c1');
  await hook({ object_type: 'athlete', object_id: 501, aspect_type: 'update', owner_id: 501, updates: { authorized: 'false' } });
  check('E4 revoking on Strava unlinks here', (await req('GET', '/api/strava', { cookie: A })).j.linked === false);
} catch (e) {
  fail++; console.log('FAIL crashed', e && e.stack);
} finally {
  await app.close(); fake.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

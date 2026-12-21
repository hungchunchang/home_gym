/* 每天的步數（server/lib/steps.mjs）的檢查：伺服器用 server/dev.mjs 的 serve() 在同一個行程裡跑起來，捷徑換成直接用 fetch 送。
   用法：node test/server/steps.mjs     環境變數：PORT_BASE（預設 9300；用到 PORT_BASE+1）。帳號和資料都是假的，只連 127.0.0.1。有一項不對就以非 0 結束。 */
import { serve } from '../../server/dev.mjs';
import { dayOf, stepsOf, parseDays, mergeDays, STEPS_LABEL, STEPS_DAYS } from '../../server/lib/steps.mjs';

const PB = +(process.env.PORT_BASE || 9300), MAIN = `http://127.0.0.1:${PB + 1}`;
let pass = 0, fail = 0;
const check = (name, cond, detail) => { if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 900)); } };
const throws = f => { try { f(); return false; } catch (e) { return e && e.code === 'invalid-argument'; } };

const app = serve({ port: PB + 1, env: { DEV_LOGIN: '1' } });
await new Promise(r => app.server.on('listening', r));
async function req(method, path, { cookie, bearer, body, origin } = {}) {
  const h = {}; if (cookie) h.cookie = cookie; if (bearer) h.authorization = 'Bearer ' + bearer; if (origin) h.origin = origin;
  if (body !== undefined) h['content-type'] = 'application/json';
  const r = await fetch(MAIN + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body), redirect: 'manual' });
  const text = await r.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* */ }
  return { status: r.status, j, cookies: r.headers.getSetCookie() };
}
async function login(sub) { const r = await req('POST', '/api/dev/login', { body: { sub, email: sub + '@example.com', name: sub } }); return r.cookies.find(c => c.startsWith('hg_s=')).split(';')[0]; }
const stepsDoc = async (cookie, uid) => { const r = await req('POST', '/api/read', { cookie, body: { ops: [{ get: `users/${uid}/kv/steps` }] } }); return r.status !== 200 ? { error: r.status } : r.j.results[0] ? JSON.parse(r.j.results[0].data.d) : null; };
const ymd = ms => new Date(ms).toISOString().slice(0, 10), today = ymd(Date.now()), yest = ymd(Date.now() - 86400000);

try {
  // ---------- 只看函式 ----------
  check('U1 dates in the usual shortcut shapes are read', dayOf('2026-12-20') === '2026-12-20' && dayOf('2026/1/5') === '2026-01-05' && dayOf('2026-12-20T00:00:00+08:00') === '2026-12-20');
  check('U2 dates that do not exist are refused', dayOf('2026-02-30') === null && dayOf('12/20/2026') === null && dayOf('') === null && dayOf(null) === null);
  check('U3 step counts as numbers or text are read', stepsOf(8432) === 8432 && stepsOf('8,432') === 8432 && stepsOf('8432.6') === 8433 && stepsOf(0) === 0);
  check('U4 bad step counts are refused', stepsOf(-1) === null && stepsOf('abc') === null && stepsOf('') === null && stepsOf(null) === null && stepsOf(1e7) === null);
  const p = parseDays({ days: [{ date: today, steps: 100 }, { date: today, steps: 300 }, { date: yest, steps: '2,000' }] });
  check('U5 the same day sent twice keeps the larger count', p[today] === 300 && p[yest] === 2000 && Object.keys(p).length === 2, p);
  check('U6 one day can be sent on its own', parseDays({ date: today, steps: 5 })[today] === 5);
  check('U7 days far in the past or future are left out', Object.keys(parseDays({ days: [{ date: '2001-01-01', steps: 5 }, { date: ymd(Date.now() + 10 * 86400000), steps: 5 }] })).length === 0);
  check('U8 a body without days, a bad date or bad steps is refused', throws(() => parseDays({})) && throws(() => parseDays({ days: [{ date: 'x', steps: 1 }] })) && throws(() => parseDays({ days: [{ date: today, steps: -3 }] })));
  const many = Object.fromEntries(Array.from({ length: STEPS_DAYS + 5 }, (_, i) => [ymd(Date.UTC(2020, 0, 1) + i * 86400000), i]));
  const m = mergeDays(many, {});
  check('U9 only the newest days are kept', Object.keys(m).length === STEPS_DAYS && !('2020-01-01' in m), Object.keys(m).length);

  // ---------- 透過伺服器 ----------
  const A = await login('uA'), B = await login('uB');
  let r = await req('POST', '/api/steps', { body: { date: today, steps: 1 } });
  check('S1 without signing in nothing is saved', r.status === 401, r);
  r = await req('POST', '/api/tokens', { cookie: A, origin: MAIN, body: { label: STEPS_LABEL } });
  const tok = r.j && r.j.token;
  check('S2 a token for the shortcut is made on the web page', r.status === 200 && typeof tok === 'string', r.j);
  r = await req('POST', '/api/steps', { bearer: tok, body: { days: [{ date: yest, steps: 7000 }, { date: today, steps: '1,200' }] } });
  let d = await stepsDoc(A, 'uA');
  check('S3 the shortcut sends days with the token and they are saved', r.status === 200 && r.j.saved === 2 && d && d.v === 1 && d.days[yest] === 7000 && d.days[today] === 1200 && d.at > 0, { r: r.j, d });
  r = await req('POST', '/api/steps', { bearer: tok, body: { days: [{ date: today, steps: 8432 }] } });
  d = await stepsDoc(A, 'uA');
  check('S4 a later send replaces that day and keeps the others', d.days[today] === 8432 && d.days[yest] === 7000, d);
  r = await req('POST', '/api/steps', { bearer: tok, body: { days: [{ date: 'nope', steps: 1 }] } });
  check('S5 a bad day is refused and nothing changes', r.status === 400 && (await stepsDoc(A, 'uA')).days[today] === 8432, r);
  check('S6 someone who is not family or coach cannot read the steps', (await stepsDoc(B, 'uA')).error === 403);
  r = await req('POST', '/api/steps/stop', { bearer: tok, body: {} });
  check('S7 the token itself cannot stop the shortcut', r.status === 403, r);
  r = await req('POST', '/api/steps/stop', { cookie: A, origin: MAIN, body: {} });
  const left = (await req('GET', '/api/tokens', { cookie: A })).j.tokens;
  check('S8 stopping removes the shortcut token and keeps the steps', r.status === 200 && !left.some(t => t.label === STEPS_LABEL) && (await stepsDoc(A, 'uA')).days[today] === 8432, left);
  r = await req('POST', '/api/steps', { bearer: tok, body: { date: today, steps: 1 } });
  check('S9 after stopping the old token no longer works', r.status === 401, r);
  r = await req('POST', '/api/steps/stop', { cookie: A, origin: MAIN, body: { purge: true } });
  d = await stepsDoc(A, 'uA');
  check('S10 stopping with purge empties the steps', r.status === 200 && d && Object.keys(d.days).length === 0, d);
  r = await req('POST', '/api/steps/stop', { cookie: A, origin: 'https://evil.example', body: {} });
  check('S11 another site cannot stop it through the browser', r.status === 403, r);
} catch (e) {
  fail++; console.log('FAIL crashed', e && e.stack);
} finally {
  await app.close();
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

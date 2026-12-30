// 每天的步數（iPhone 捷徑送來的，server/lib/steps.mjs）：設定頁「手錶與其他 App」有一列「iPhone 健康 App」和「設定」；
// 「設定」打開的視窗一打開就換一組通行碼、「複製」給設定碼（網址#通行碼）；捷徑用它送步數之後，同步下來首頁那一天多一列「步數」、設定那列寫什麼時候收到幾步、按鈕換成「停止」；
// 通行碼不列在「連接的 AI」裡；「停止」可以勾「也刪掉已經收到的 N 天步數」，之後那組通行碼不能用、這台裝置上的步數也清掉。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔）；帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的。
//   node test/web/cf_steps.js      CF_PORT=後端的埠（預設 9805）
const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 9805);
const ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = ymd(new Date()), yday = ymd(new Date(Date.now() - 86400000));

const HELP = () => {
  window.__card = () => document.querySelector('#strava-card');
  window.__row = () => { const c = __card(); if (!c) return null; const l = [...c.querySelectorAll('.set-line')].pop();
    return { h2: c.querySelector('h2').textContent, label: l.querySelector('.label').textContent, hint: (l.querySelector('.muted.small') || {}).textContent || '', btn: [...l.querySelectorAll('button')].map(b => b.textContent) }; };
  window.__ai = () => [...document.querySelectorAll('#ai-card b')].map(b => b.textContent);
  window.__home = () => { const r = document.querySelector('#main .hx-steps'); return r ? { name: r.querySelector('.hx-name b').textContent, n: r.querySelector('.hx-rx').textContent } : null; };
};

(async () => {
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const A = await open(be.url + '/#/settings', 'stepsA', { plans: 0 });
  await A.ev(HELP0); await A.ev(HELP);

  let r = await A.ev(async () => { await __t.go('#/settings'); await __t.quiet(); return __row(); });
  check('T1 signed out: no row for steps', r === null, r);

  await A.ev(() => __signIn('st1', 'st@example.com', '小安'));
  r = await A.ev(async () => { await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet(); await __t.sleep(400); await __t.quiet(); return __row(); });
  check('T2 signed in: 「手錶與其他 App」 has a row for steps from the iPhone Health app with 「設定」', r && r.h2 === '手錶與其他 App' && r.label === '步數' && r.hint === '從 iPhone 健康 App 進來（含小米手環）' && JSON.stringify(r.btn) === '["設定"]', r);

  r = await A.ev(async () => {
    window.__copied = null; copyText = async t => { window.__copied = t; return true; };
    [...__card().querySelectorAll('button')].find(b => b.textContent === '設定').click(); await __t.frames(2);
    const m = document.querySelector('.modal'), cp = [...m.querySelectorAll('button')].find(b => b.textContent === '複製');
    for (let i = 0; i < 200 && cp.disabled; i++) await __t.sleep(25);
    cp.click(); for (let i = 0; i < 100 && !window.__copied; i++) await __t.sleep(25);
    return { title: m.querySelector('h2,.modal-title') && m.querySelector('h2,.modal-title').textContent, code: window.__copied, shown: m.querySelector('.mono').textContent };
  });
  const code = r.code || '', tok = code.split('#').pop();
  check('T3 the setup window makes a code: this site\'s /api/steps, then # and a new token', r.title === '從 iPhone 接步數' && code.startsWith(be.url + '/api/steps#') && tok.length > 20 && r.shown.endsWith(tok.slice(-4)), r);

  // 捷徑送步數（這裡直接用 fetch 送）
  const res = await fetch(code.split('#')[0], { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ days: [{ date: yday, steps: 6100 }, { date: today, steps: 8432 }] }) });
  check('T4 the shortcut sends two days with the code', res.status === 200 && (await res.json()).saved === 2);

  r = await A.ev(async () => { document.querySelectorAll('.modal .btn').forEach(b => { if (b.textContent === '好了') b.click(); }); await cloudSync(); await __settle();
    await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet(); await __t.sleep(300); await __t.quiet(); return { row: __row(), ai: __ai(), steps: S.steps.days }; });
  check('T5 after syncing, the row says when and how many steps came in, with 「停止」', r.row && /^今天 \d\d:\d\d 收到・8,432 步$/.test(r.row.hint) && JSON.stringify(r.row.btn) === '["停止"]' && r.steps[today] === 8432 && r.steps[yday] === 6100, r);
  check('T6 the shortcut token is not listed under 「連接的 AI」', !r.ai.includes('HomeGym 步數捷徑') && r.ai.includes('指令列工具'), r.ai);

  await A.ev(async () => { const P = { schema: 'workout-plan/v1', title: '腿', notes: '', exercises: [{ id: 'sq', name: '深蹲', bodyParts: ['腿'] }], sessions: [{ title: 'A', items: [{ exerciseId: 'sq', sets: 3, reps: 10 }] }] };
    await commitPlanImport(validatePlan(P)); });   // 首頁要有課表才畫一週
  r = await A.ev(async () => { homeSel.date = ymd(); await __t.go('#/'); await __t.quiet(); const t = __home();
    homeSel.date = ymd(addDays(new Date(), -1)); route(); await __t.quiet(); const y = __home();
    homeSel.date = ymd(addDays(new Date(), -2)); route(); await __t.quiet(); const n = __home(); return { t, y, n }; });
  check('T7 the home page shows the steps of the chosen day, and nothing on a day without steps',
    r.t && r.t.name === '步數' && r.t.n === '8,432 步' && r.y && r.y.n === '6,100 步' && r.n === null, r);

  r = await A.ev(async () => { await __t.go('#/settings'); await __t.quiet();
    [...__card().querySelectorAll('button')].find(b => b.textContent === '停止').click(); await __t.frames(2);
    const m = document.querySelector('.modal'), lbl = m.querySelector('label.check span').textContent;
    m.querySelector('label.check input').click(); [...m.querySelectorAll('button')].find(b => b.textContent === '停止').click();
    for (let i = 0; i < 200 && !(window.__toasts || []).includes('已停止'); i++) await __t.sleep(25);
    await cloudSync(); await __settle(); await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet(); await __t.sleep(300); await __t.quiet();
    return { lbl, row: __row(), steps: S.steps.days };
  });
  check('T8 「停止」 can also delete the received days; then the row is back to 「設定」 and no steps are left here', r.lbl === '也刪掉已經收到的 2 天步數' && r.row && JSON.stringify(r.row.btn) === '["設定"]' && Object.keys(r.steps).length === 0, r);
  const again = await fetch(code.split('#')[0], { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + tok }, body: JSON.stringify({ date: today, steps: 1 }) });
  check('T9 after stopping the old code no longer works', again.status === 401, again.status);

  check('T10 no page errors', !A.errs.length, A.errs);
  await A.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

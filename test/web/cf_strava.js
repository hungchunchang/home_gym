// 設定頁「手錶與其他 App」的連結 Strava（D53）：按「連結 Strava」整頁到 Strava（這裡是假的）同意、回到設定頁說一聲、卡片換成「Strava・名字」和「解除連結」；
// 剛連上就接最近的活動（同步之後紀錄裡有，source 是 strava）；解除連結的視窗可以勾「也刪掉從 Strava 來的 N 筆活動」，刪了之後這台裝置也沒有了。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔），Strava 是這支測試自己開的假伺服器；帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的。
//   node test/web/cf_strava.js      CF_PORT=後端的埠（預設 9795；假的 Strava 用 CF_PORT+5）  SHOTS=截圖放哪裡（有給才截：1728、1280、390 × 中英日）
const path = require('path'), fs = require('fs'), http = require('http');
const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_strava');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 9795), FAKE = `http://127.0.0.1:${PORT + 5}`;
const SHOTS = process.env.SHOTS || '';
const sleep = ms => new Promise(r => setTimeout(r, ms));

/* 假的 Strava：同意頁直接帶授權碼轉回去；一位運動員、一筆昨天的跑步 */
const yday = (() => { const d = new Date(Date.now() - 86400000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; })();
const fake = http.createServer(async (req, res) => {
  const u = new URL(req.url, FAKE); let body = ''; for await (const c of req) body += c;
  const send = (st, o) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
  if (u.pathname === '/oauth/authorize') {
    const back = new URL(u.searchParams.get('redirect_uri'));
    back.search = new URLSearchParams({ state: u.searchParams.get('state'), code: 'c1', scope: 'read,activity:read_all' }).toString();
    res.writeHead(302, { location: back.toString() }); return res.end();
  }
  if (u.pathname === '/oauth/token') return send(200, { access_token: 'acc', refresh_token: 'ref', expires_at: Math.floor(Date.now() / 1000) + 3600, athlete: { id: 77, firstname: '小', lastname: '安' } });
  if (u.pathname === '/oauth/deauthorize') return send(200, {});
  if (u.pathname === '/api/v3/athlete/activities') return send(200, [{ id: 901, name: '河濱慢跑', sport_type: 'Run', start_date_local: `${yday}T06:30:00Z`, elapsed_time: 1900, moving_time: 1800, distance: 5012, average_heartrate: 148, max_heartrate: 170 }]);
  send(404, {});
});

const HELP = () => {
  window.__card = () => document.querySelector('#strava-card');
  window.__view = () => { const c = __card(); if (!c) return null; const prev = c.previousElementSibling;
    return { h2: c.querySelector('h2').textContent, label: c.querySelector('.label').textContent, hint: (c.querySelector('.muted.small') || {}).textContent || '',
      btn: [...c.querySelector('.set-line').querySelectorAll('button')].map(b => b.textContent), prev: prev && prev.id }; };   // 只看第一列（Strava）；下面那列是步數
  window.__strava = () => [...S.activities.values()].filter(a => a.source === 'strava').map(a => ({ title: a.title, type: a.type, date: a.date }));
};

(async () => {
  await new Promise(r => fake.listen(PORT + 5, '127.0.0.1', r));
  const be = await backend(PORT, { site: DEPLOY_DIR, env: { STRAVA_CLIENT_ID: '123', STRAVA_CLIENT_SECRET: 'sv-secret', STRAVA_VERIFY_TOKEN: 'v', STRAVA_URL: FAKE } });
  const A = await open(be.url + '/#/settings', 'stravaA', { plans: 0 });
  const help = async () => { await A.ev(HELP0); await A.ev(HELP); };
  await help();

  // ---------- 沒登入：沒有這一格 ----------
  let r = await A.ev(async () => { await __t.go('#/settings'); await __t.quiet(); return __view(); });
  check('V1 signed out: no Strava card', r === null, r);

  // ---------- 登入：還沒連結 ----------
  await A.ev(() => __signIn('sv1', 'sv@example.com', '小安'));
  r = await A.ev(async () => { await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet(); await __t.sleep(400); await __t.quiet(); return __view(); });
  check('V2 signed in: 「手錶與其他 App」 right after 「連接的 AI」, one row for runs, rides and swims saying they come in from Strava, that a Garmin or Bryton watch goes to Strava first and that family and coaches do not see them, and 「連結 Strava」',
    r && r.h2 === '手錶與其他 App' && r.prev === 'ai-card' && r.label === '跑步、單車、游泳' && r.hint === '從 Strava 進來（Garmin、Bryton 先連到 Strava）\n家人和教練看不到' && JSON.stringify(r.btn) === '["連結 Strava"]', r);
  if (SHOTS) for (const w of [1728, 1280, 390]) { await A.size(w, w < 500 ? 844 : 900); await A.ev(() => { __card().scrollIntoView({ block: 'center' }); }); await A.ev(() => __t.frames(2)); await A.shot(path.join(SHOTS, `strava-off-zh-${w}.png`)); }
  await A.size(1728, 1000);

  // ---------- 按「連結 Strava」：到 Strava 同意、回來 ----------
  await A.ev(() => { [...__card().querySelectorAll('button')].find(b => b.textContent === '連結 Strava').click(); });
  for (let i = 0; i < 200; i++) { await sleep(50); const href = await A.ev(() => location.href).catch(() => ''); if (/#\/settings$/.test(href) && !/strava=/.test(href)) break; }
  await sleep(300); await A.inject(); await help();
  r = await A.ev(async () => { for (let i = 0; i < 200 && !(cloud.state === 'in' && cloud.loaded); i++) await __t.sleep(50); await __t.quiet(); await __t.sleep(400); await __t.quiet();
    return { hash: location.hash, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent), view: __view() }; });
  check('V3 back from Strava: on the settings page with a clean address, 「已連結 Strava」 said, the card shows the Strava name, when the latest one came in, and 「解除連結」',
    r.hash === '#/settings' && r.toasts.includes('已連結 Strava') && r.view && r.view.label === '跑步、單車、游泳' && /^Strava・小 安\n.*接到最新一筆\n家人和教練看不到$/.test(r.view.hint) && JSON.stringify(r.view.btn) === '["解除連結"]', r);
  r = await A.ev(async () => { await cloudSync(); await __settle(); return __strava(); });
  check('V4 the recent run from Strava is in the records after syncing', r.length === 1 && r[0].title === '河濱慢跑' && r[0].type === 'running' && r[0].date === new Date(Date.now() - 86400000).toLocaleDateString('sv'), r);
  if (SHOTS) for (const [lang, ws] of [['zh', [1728, 1280, 390]], ['en', [1280, 390]], ['ja', [1280, 390]]]) {
    await A.ev(l => { setLang(l); }, lang).catch(() => {}); await sleep(1500); await A.inject(); await help(); await A.ev(async () => { await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet(); await __t.sleep(300); await __t.quiet(); });
    for (const w of ws) { await A.size(w, w < 500 ? 844 : 900); await A.ev(() => { __card().scrollIntoView({ block: 'center' }); }); await A.ev(() => __t.frames(2)); await A.shot(path.join(SHOTS, `strava-on-${lang}-${w}.png`));
      await A.ev(() => { [...__card().querySelectorAll('button')][0].click(); }); await A.ev(() => __t.frames(3)); await A.shot(path.join(SHOTS, `strava-unlink-${lang}-${w}.png`));
      await A.ev(async () => { document.querySelector('.modal .btn-line').click(); await __t.frames(3); }); }
    await A.ev(() => { setLang('zh'); }).catch(() => {}); await sleep(1500); await A.inject(); await help(); await A.ev(async () => { await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet(); });
  }
  await A.size(1728, 1000);

  // ---------- 解除連結：勾「也刪掉」 ----------
  r = await A.ev(async () => { [...__card().querySelectorAll('button')].find(b => b.textContent === '解除連結').click(); await __t.frames(3);
    const m = document.querySelector('.modal'); return { title: m.querySelector('h2, .modal-title').textContent, msg: m.querySelector('.modal-msg').textContent, check: m.querySelector('label.check').textContent,
      btns: [...m.querySelectorAll('.modal-actions button, .modal-foot button')].map(b => b.textContent) }; });
  check('V5 「解除連結」 asks first, offering to also delete the activities from Strava (with how many)',
    /解除 Strava 連結/.test(r.title) && r.msg === '之後 Strava 的新活動不會再自動接進來。' && r.check === '也刪掉從 Strava 來的 1 筆活動', r);
  r = await A.ev(async () => { const m = document.querySelector('.modal'); m.querySelector('label.check input').click(); [...m.querySelectorAll('button')].find(b => b.textContent === '解除連結').click();
    for (let i = 0; i < 200 && !(window.__toasts || []).includes('已解除連結'); i++) await __t.sleep(25); await __t.quiet(); await cloudSync(); await __settle(); return { view: __view(), left: __strava() }; });
  check('V6 after unlinking with delete: the card offers 「連結 Strava」 again and the activities from Strava are gone from this device too',
    r.view && JSON.stringify(r.view.btn) === '["連結 Strava"]' && r.left.length === 0, r);

  // ---------- 回來的網址帶著失敗：說一聲，網址清乾淨 ----------
  await A.ev(() => { history.replaceState(null, '', '/#/settings?strava=taken'); location.reload(); });
  await sleep(1500); await A.inject(); await help();
  r = await A.ev(async () => { for (let i = 0; i < 200 && !document.querySelector('.toast'); i++) await __t.sleep(25); return { hash: location.hash, toasts: [...document.querySelectorAll('.toast')].map(t => t.textContent) }; });
  check('V7 coming back with an error says why and cleans the address', r.hash === '#/settings' && r.toasts.includes('這個 Strava 帳號已經連在別的 HomeGym 帳號'), r);

  check('V8 no script errors', A.errs.length === 0, A.errs.slice(0, 3));
  await A.close(); await be.close(); fake.close();
  console.log(`${pass}/${pass + fail}`);
  fs.writeFileSync(path.join(OUT, 'result.txt'), `${pass}/${pass + fail}\n`);
  process.exit(fail ? 1 : 0);
})().catch(async e => { console.error('CRASH', e); process.exit(2); });

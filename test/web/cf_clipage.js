// 網頁上「指令列工具登入」那一頁（#/cli），和設定裡「連接的 AI」那一格（Claude、ChatGPT、Gemini 三列，再來是指令列工具）：接本機的新後端（server/dev.mjs，埠 8814）。
// 用一個假的接收端扮演指令列工具。K0–K6 是 run_clipage.js 原本的那七項（交出去的東西從 Firebase 的憑證換成個人通行碼），K7 之後是新的。
const path = require('path'), http = require('http'); const { open } = require('./lib/cdp.js'); const { backend, front, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_clipage');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 8814), DEPLOY = DEPLOY_DIR;
/* 換了視窗大小之後：等網頁真的是那個寬度，而且版面連續兩個畫面都沒變（resize 之後的 fitPanels、重畫都做完了），最多等 2 秒 */
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, (document.querySelector('#main') || document.body).getBoundingClientRect().height].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);
/* 記下設定頁「第一次畫出來」的樣子（還在連線的時候），用來確認連上之後版面沒有跳 */
const PRE = `(() => { if (location.protocol !== 'http:' || !/^\\/(index\\.html)?$/.test(location.pathname)) return; window.__first = {};
  new MutationObserver(() => { const f = window.__first; const h2 = [...document.querySelectorAll('#main .card h2')].find(x => x.textContent === '影片資料夾'); if (h2 && f.folderTop === undefined) { f.folderTop = h2.getBoundingClientRect().top; f.state = typeof cloud !== 'undefined' ? cloud.state : null; const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '連接的 AI'); f.rows = c ? [...c.querySelectorAll('.set-line')].map(l => l.textContent) : []; f.dis = c ? [...c.querySelectorAll('.set-b button, .set-b input')].every(b => b.disabled) : null; } }).observe(document, { childList: true, subtree: true }); })();`;
const HELP = () => {
  /* 換到某一頁：等 hashchange 把畫面換掉（不是固定等幾百毫秒），再等兩個畫面讓版面算好；網址沒變的話不會換，也就不用等 */
  window.__to = async hash => { const old = document.querySelector('#main > *'), was = location.hash; location.hash = hash; if (location.hash !== was) await __t.until(() => document.querySelector('#main > *') !== old); await __t.frames(2); };
  /* 等捲動停下來 */
  window.__still = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  /* 移除：等確認的視窗出來，按「移除」之後等提示（移除完會重畫） */
  window.__remove = async btn => { btn.click(); await __t.until(() => __t.modal()); const n = window.__toasts.length; await __t.click('移除', __t.modal()); await __t.until(() => window.__toasts.length > n && !__t.modal(), 10000); };
  window.__cli = async q => { await __to('#/settings'); await __to('#/cli' + q); return { h: [...document.querySelectorAll('#main h1, #main h2')].map(x => x.textContent).join('|'), text: document.querySelector('#main').textContent, btns: [...document.querySelectorAll('#main button')].map(b => b.textContent).join('|'), tabOn: [...document.querySelectorAll('#tabs .tab.active')].map(a => a.textContent).join() }; };
  /* 設定頁「連接的 AI」那一格：每一列的字、每一列有哪些按鈕 */
  /* 設定頁一畫出來就會去讀連上的東西（cloudLinksBusy），讀好了有不一樣就重畫 */
  window.__acct = async () => { await __to('#/stats'); await __to('#/settings'); await __t.sec('ai'); await __t.until(() => typeof cloudLinksBusy === 'undefined' || !cloudLinksBusy, 3000); await __t.frames(2);
    const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '連接的 AI'), h2 = [...document.querySelectorAll('#main .card h2')].find(x => x.textContent === '影片資料夾');
    return { rows: c ? [...c.querySelectorAll('.set-line')].map(l => l.textContent) : null, btns: c ? [...c.querySelectorAll('.set-line')].map(l => [...l.querySelectorAll('button')].map(b => b.textContent).join('|')) : null, top: h2.getBoundingClientRect().top + scrollY, overflow: __t.overflow(), p: c ? c.querySelectorAll('p:not(.set-ttl)').length : 0 }; };
};
(async () => {
  const be = await backend(PORT);
  // 假的接收端：/cb 給一頁會把 # 後面的東西送回 /done 的網頁
  const got = [];
  const rx = http.createServer((req, res) => {
    if (req.method === 'GET' && req.url.startsWith('/cb')) { res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><meta charset=utf-8><title>rx</title><script>fetch("/done",{method:"POST",body:location.hash.slice(1)}).then(()=>{document.title="sent"})</script>'); return; }
    if (req.method === 'POST' && req.url === '/done') { let b = ''; req.on('data', c => b += c); req.on('end', () => { got.push({ body: b, url: req.url }); res.end('ok'); }); return; }
    res.writeHead(404); res.end();   // 瀏覽器自己來要的網站圖示之類
  });
  await new Promise(r => rx.listen(0, '127.0.0.1', r));
  const RXPORT = rx.address().port, STATE = 'ab'.repeat(16), Q = `?port=${RXPORT}&state=${STATE}`;
  const srv = await front(DEPLOY, be.url);
  const A = await open(srv.url + '/', 'cfcliA', { pre: PRE, plans: 0 });
  const help = async p => { await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };
  await help(A);
  const waitGot = async n => { for (let i = 0; i < 400 && got.length < n; i++) await new Promise(r => setTimeout(r, 20)); };
  const whoIs = async token => { const r = await fetch(be.url + '/api/me', { headers: { authorization: 'Bearer ' + token } }); return (await r.json()).user; };

  let v = await A.ev(q => __cli(q), Q);
  check('K0 not signed in: the page asks to sign in first and hands nothing over', v.h === '指令列工具登入|還沒登入' && v.btns === '用 Google 帳號登入' && got.length === 0 && await be.count('tokens') === 0, v);
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  const uid = await A.ev(() => cloud.user.uid);
  v = await A.ev(q => __cli(q), Q);
  check('K1 signed in: asks whether to let the command-line tool on this computer use this account, naming the account, with "no" and "allow"; no tab is highlighted', v.h === '指令列工具登入|讓這台電腦上的指令列工具用這個帳號？' && /小安/.test(v.text) && /an@example\.com/.test(v.text) && v.btns === '不要|允許' && v.tabOn === '', v);
  await A.shot(path.join(OUT, 'cf-cli-allow-1728.png'));
  await A.size(390, 844); await steady(A, 390); const o = await A.ev(() => __t.overflow()); await A.shot(path.join(OUT, 'cf-cli-allow-390.png')); await A.size(1728, 1000); await steady(A, 1728);
  check('K2 no sideways scrolling at 390px', o === 0, o);
  const bad = [];
  for (const q of ['', '?port=80&state=' + STATE, `?port=${RXPORT}&state=xyz`, `?port=70000&state=${STATE}`, `?port=12a&state=${STATE}`]) bad.push((await A.ev(q => __cli(q), q)).h);
  check('K3 a link with a missing or impossible port or code is refused, and merely opening the page creates nothing', bad.every(h => h === '指令列工具登入|這個連結不完整') && got.length === 0 && await be.count('tokens') === 0, bad);
  await A.ev(async q => { await __cli(q); __t.find('允許').click(); }, Q);
  await waitGot(1);
  const p = new URLSearchParams((got[0] || {}).body || ''), token = p.get('token') || '';
  const who = token ? await whoIs(token) : null;
  const own = token ? await (await fetch(be.url + '/api/read', { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify({ ops: [{ get: 'users/' + uid }] }) })).json() : null;
  check('K4 "allow" sends the browser to the tool on this computer (127.0.0.1) with the code, who it is, and a personal token made for it that really works for that account (and nothing else: no browser sign-in is handed over)',
    got.length === 1 && p.get('state') === STATE && p.get('uid') === uid && p.get('email') === 'an@example.com' && p.get('name') === '小安' && !p.get('error') && !p.get('rt') && /^hgp_/.test(token) && who && who.uid === uid
    && own && own.results && own.results[0] && own.results[0].data.name === '小安' && [...p.keys()].sort().join() === 'email,name,state,token,uid' && await be.count('tokens') === 1, { keys: [...p.keys()], who, own: own && (own.results ? own.results.length : own) });
  await A.reload(); await help(A);
  await A.ev(async q => { await __cli(q); __t.find('不要').click(); }, Q);
  await waitGot(2);
  const d = new URLSearchParams((got[1] || {}).body || '');
  check('K5 "no" tells the tool it was refused, hands over nothing and creates no token', got.length === 2 && d.get('state') === STATE && d.get('error') === 'denied' && !d.get('token') && !d.get('rt') && await be.count('tokens') === 1, [...d.entries()]);

  // ---------- 設定裡「連到這個帳號的東西」 ----------
  await A.reload('#/settings'); let first = await A.ev(() => ({ ...window.__first })); await help(A);
  let acct = await A.ev(() => __acct());
  const today = await A.ev(() => { const d = new Date(); return `${d.getMonth() + 1} 月 ${d.getDate()} 日`; });
  check('K7 settings → "連接的 AI" lists the tool under the three AI apps (each with "連接"): its name, the day it was connected and a "remove" button; nothing else was added (no explanatory text)',
    acct.rows.length === 4 && eq(acct.rows.slice(0, 3), ['Claude連接', 'ChatGPT連接', 'Gemini連接']) && acct.rows[3] === `指令列工具${today}連接移除` && acct.btns[3] === '移除' && acct.p === 0, acct);
  check('K7b reopening on "settings": the row is already there on the first paint (still connecting, not clickable), so the cards below do not move once connected', first.state === 'loading' && first.rows.length === 4 && /指令列工具/.test(first.rows[3]) && first.dis === true && first.folderTop === acct.top, { first, top: acct.top });
  // 再連一次（第二台電腦）：兩列
  await A.ev(async q => { await __cli(q); __t.find('允許').click(); }, Q);
  await waitGot(3);
  const token2 = new URLSearchParams((got[2] || {}).body || '').get('token') || '';
  await A.reload(); await help(A);
  acct = await A.ev(() => __acct());
  check('K8 allowing a second time gives a second, different token and a second row', /^hgp_/.test(token2) && token2 !== token && acct.rows.length === 5 && acct.rows.slice(3).every(r => /^指令列工具/.test(r)) && await be.count('tokens') === 2, acct.rows);
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, hh); await steady(A, w); const a = await A.ev(async () => { const x = await __acct(); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '連接的 AI'); c.scrollIntoView({ block: 'center' }); await __still(); const line = c.querySelectorAll('.set-line')[3], b = line.querySelector('button').getBoundingClientRect(), cr = c.querySelector('.set-b').getBoundingClientRect(); return { overflow: x.overflow, inside: b.right <= cr.right + 0.5 && b.left >= cr.left, rows: x.rows.length }; });
    await A.shot(path.join(OUT, `cf-settings-links-${w}.png`));
    check(`K9 the rows fit at ${w}px: no sideways scrolling, the "remove" button stays inside the card`, a.overflow <= 0 && a.inside && a.rows === 5, a);
  }
  await A.size(1728, 1000); await steady(A, 1728);
  // 移除：先問；取消不動；確定之後那一列不見、那一組通行碼不能用了，另一組照常
  let rm = await A.ev(async () => { await __acct(); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '連接的 AI'); c.querySelectorAll('.set-line')[4].querySelector('button').click(); await __t.until(() => __t.modal());
    const m = __t.modal(), out = { title: m.querySelector('h2').textContent, msg: m.querySelector('.modal-body').textContent, btns: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent).join('|') }; await __t.click('取消', m); await __t.until(() => !__t.modal()); await __t.frames(2); out.rowsAfterCancel = c.querySelectorAll('.set-line').length; return out; });
  check('K10 "remove" asks first (existing confirm dialog); cancelling changes nothing', rm.title === '移除「指令列工具」？' && rm.btns === '取消|移除' && rm.rowsAfterCancel === 5 && await be.count('tokens') === 2, rm);
  const list0 = (await (await fetch(be.url + '/api/tokens', { headers: { cookie: 'x=1' } })).json());   // 沒登入的人看不到
  rm = await A.ev(async () => { const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '連接的 AI'); await __remove(c.querySelectorAll('.set-line')[4].querySelector('button')); const x = await __acct(); return { toast: __t.lastToast(), rows: x.rows, kv: ((await DB.get('kv', 'cloudLinks')) || {}).tokens.length }; });
  const alive = [await whoIs(token), await whoIs(token2)];
  check('K11 confirming removes that row and really revokes that token (the other one keeps working); the remembered copy on the device is updated too', rm.toast === '已移除' && rm.rows.length === 4 && rm.kv === 1 && await be.count('tokens') === 1 && alive.filter(Boolean).length === 1 && !!list0.error, { rm, alive: alive.map(x => !!x), list0 });
  rm = await A.ev(async () => { const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '連接的 AI'); await __remove(c.querySelectorAll('.set-line')[3].querySelector('button')); const x = await __acct(); return { rows: x.rows }; });
  check('K12 with nothing connected the card is back to the three apps and the tool\'s "看做法"', rm.rows.length === 4 && rm.rows[3] === '指令列工具看做法' && await be.count('tokens') === 0 && !(await whoIs(token)) && !(await whoIs(token2)), rm);

  await A.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); await __signIn('z9', 'stranger@example.com', '路人'); });
  v = await A.ev(q => __cli(q), Q);
  const n6 = got.length, t6 = await be.count('tokens'), uidZ = await A.ev(() => cloud.user.uid);
  await A.ev(() => __t.find('允許').click()); await waitGot(n6 + 1);
  const pz = got.length > n6 ? new URLSearchParams(got[n6].body) : new URLSearchParams();
  check('K6 an account that is not on the family list (only Google sign-in decides who gets in) is asked the same way and hands over a token for itself', v.h === '指令列工具登入|讓這台電腦上的指令列工具用這個帳號？' && /stranger@example\.com/.test(v.text) && v.btns === '不要|允許'
    && pz.get('uid') === uidZ && pz.get('email') === 'stranger@example.com' && /^hgp_/.test(pz.get('token') || '') && await be.count('tokens') === t6 + 1, { v: { h: v.h, btns: v.btns }, keys: [...pz.keys()] });
  const errs = A.errs.filter(e => !/permission-denied|403|404|Failed to load resource/.test(e));
  check('KZ no unexpected page errors', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await A.close(); await srv.close(); rx.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

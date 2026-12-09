// 網頁上「連接 AI 應用程式」那一頁（#/connect），和設定裡 AI 應用程式的那幾列：接本機的新後端（server/dev.mjs，埠 8815）。
// 連接器那幾個網址（/api/connect/allow、/api/connect/deny、/api/grants）後端還沒有，在放網頁的小伺服器這一層攔下來扮演；
// 另外用一個假的接收端扮演「AI 應用程式那邊等著收結果的網址」。N0–N8 對應 run_connectpage.js 原本的九項，N9 之後是新的。
const path = require('path'), http = require('http'); const { open } = require('./lib/cdp.js'); const { backend, front, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_connectpage');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 8815), DEPLOY = DEPLOY_DIR;
/* 換了視窗大小之後：等網頁真的是那個寬度，而且版面連續兩個畫面都沒變（resize 之後的 fitPanels、重畫都做完了），最多等 2 秒 */
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, (document.querySelector('#main') || document.body).getBoundingClientRect().height].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);
const HELP = () => {
  /* 換到某一頁：等 hashchange 把畫面換掉（不是固定等幾百毫秒），再等兩個畫面讓版面算好；網址沒變的話不會換，也就不用等 */
  window.__to = async hash => { const old = document.querySelector('#main > *'), was = location.hash; location.hash = hash; if (location.hash !== was) await __t.until(() => document.querySelector('#main > *') !== old); await __t.frames(2); };
  /* 等捲動停下來 */
  window.__still = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  /* 移除：等確認的視窗出來，按「移除」之後等提示（移除完會重畫） */
  window.__remove = async btn => { btn.click(); await __t.until(() => __t.modal()); const m = __t.modal(), title = m.querySelector('h2').textContent, n = window.__toasts.length; await __t.click('移除', m); await __t.until(() => window.__toasts.length > n && !__t.modal(), 10000); return title; };
  window.__cn = async q => { await __to('#/settings'); await __to('#/connect' + q); return { h: [...document.querySelectorAll('#main h1, #main h2')].map(x => x.textContent).join('|'), text: document.querySelector('#main').textContent, btns: [...document.querySelectorAll('#main button')].map(b => b.textContent + (b.disabled ? '(x)' : '')).join('|') }; };
  /* 設定頁一畫出來就會去讀連上的東西（cloudLinksBusy），讀好了有不一樣就重畫 */
  window.__acct = async () => { await __to('#/stats'); await __to('#/settings'); await __t.until(() => typeof cloudLinksBusy === 'undefined' || !cloudLinksBusy, 3000); await __t.frames(2);
    const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號');
    return { rows: c ? [...c.querySelectorAll('.set-line')].map(l => l.textContent) : null, overflow: __t.overflow(), p: c ? c.querySelectorAll('p').length : 0 }; };
};
/* 整頁換到別的地方再回來之後（換帳號經過 Google），cdp.js 裝的小工具不在了：等新的那一頁開好，裝回去用得到的幾個 */
const INJ = () => { window.__toasts = []; const t0 = window.toast; window.toast = (...a) => { window.__toasts.push(String(a[0])); return t0(...a); }; const sl = ms => new Promise(r => setTimeout(r, ms));
  window.__t = { sleep: sl, find: (text, root) => [...(root || document).querySelectorAll('button, a')].filter(b => b.offsetParent !== null || b.getClientRects().length).find(b => b.textContent.trim() === text),
    click: async (text, root) => { const b = window.__t.find(text, root); if (!b) throw new Error('找不到按鈕：' + text); b.click(); await sl(300); },
    modal: () => { const all = document.querySelectorAll('#modal-root .modal'); return all[all.length - 1] || null; }, go: async hash => { location.hash = hash; await sl(350); },
    overflow: () => document.documentElement.scrollWidth - document.documentElement.clientWidth, lastToast: () => window.__toasts[window.__toasts.length - 1] || '' }; };
const b64u = s => Buffer.from(s).toString('base64url');
(async () => {
  // 假的 Google：授權那一頁直接答應，換身分的時候給 G.who 那個人（「換帳號」整趟走一次用）
  const G = { who: { sub: 'g-bo', email: 'bo@example.com', name: '阿博' }, auths: [] };
  const google = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'GET' && u.pathname === '/auth') {
      const q = u.searchParams; G.auths.push(Object.fromEntries(q));
      const to = new URL(q.get('redirect_uri')); to.searchParams.set('state', q.get('state')); to.searchParams.set('code', b64u(JSON.stringify({ nonce: q.get('nonce'), who: G.who })));
      res.writeHead(302, { location: to.href }); res.end(); return;
    }
    if (req.method === 'POST' && u.pathname === '/token') {
      let b = ''; req.on('data', c => b += c); req.on('end', () => {
        const p = new URLSearchParams(b), { nonce, who } = JSON.parse(Buffer.from(p.get('code'), 'base64url').toString('utf8'));
        const claims = { iss: 'https://accounts.google.com', aud: p.get('client_id'), exp: Math.floor(Date.now() / 1000) + 600, nonce, email_verified: true, sub: who.sub, email: who.email, name: who.name };
        res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id_token: `${b64u('{"alg":"none"}')}.${b64u(JSON.stringify(claims))}.x`, access_token: 'x', token_type: 'Bearer', expires_in: 600 }));
      }); return;
    }
    res.writeHead(404); res.end();
  });
  await new Promise(r => google.listen(0, '127.0.0.1', r));
  const GURL = `http://127.0.0.1:${google.address().port}`;
  const be = await backend(PORT, { env: { GOOGLE_CLIENT_ID: 'test-client.apps.example', GOOGLE_CLIENT_SECRET: 'test-secret', GOOGLE_AUTH_URL: GURL + '/auth', GOOGLE_TOKEN_URL: GURL + '/token' } });
  // AI 應用程式那邊收結果的地方
  const got = [];
  const rx = http.createServer((req, res) => {
    if (req.url.startsWith('/back')) { got.push({ method: req.method, url: req.url }); res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); res.end('<!doctype html><meta charset=utf-8><title>x</title>ok'); return; }
    res.writeHead(404); res.end();
  });
  await new Promise(r => rx.listen(0, '127.0.0.1', r));
  const RX = `http://127.0.0.1:${rx.address().port}`, REQ = 'hgq_' + 'Ab1_-'.repeat(20), OLD = 'hgq_' + 'Zz9_-'.repeat(20);
  // 扮演連接器：要登入（看後端認不認這個瀏覽器）；OLD 那一張當成過期的
  const net = { down: false }, grants = [{ id: 'g1', app: 'Claude', host: 'claude.ai', created: Date.now() - 86400000 * 3, lastUsed: null }, { id: 'g2', app: '', host: 'gemini.google.com', created: Date.now(), lastUsed: null }];
  const calls = [];
  const hook = async (req, body) => {
    const p = req.url.split('?')[0];
    if (!/^\/api\/(connect\/|grants)/.test(p)) return null;
    if (net.down) return 'drop';
    const me = await (await fetch(be.url + '/api/me', { headers: { cookie: req.headers.cookie || '' } })).json();
    if (!me.user) return { status: 401, body: { error: { code: 'unauthenticated', message: '還沒登入' } } };
    calls.push({ method: req.method, path: p, body, ctype: req.headers['content-type'] || '', origin: req.headers.origin || '', uid: me.user.uid, query: req.url.split('?')[1] || '' });
    if (req.method === 'POST' && (p === '/api/connect/allow' || p === '/api/connect/deny')) {
      let j = null; try { j = JSON.parse(body); } catch (e) {}
      if (!j || j.req !== REQ) return { status: 400, body: { error: { code: 'invalid-argument', message: '這張連接單不能用了' } } };
      return { body: { redirect: p.endsWith('allow') ? `${RX}/back?code=c0de&state=st8` : `${RX}/back?error=access_denied&state=st8` } };
    }
    if (req.method === 'GET' && p === '/api/grants') return { body: { grants } };
    if (req.method === 'DELETE' && p.startsWith('/api/grants/')) { const i = grants.findIndex(g => g.id === decodeURIComponent(p.slice(12))); if (i < 0) return { status: 404, body: { error: { code: 'not-found', message: '沒有這一筆' } } }; grants.splice(i, 1); return { body: { ok: true } }; }
    return { status: 404, body: { error: { code: 'not-found', message: '沒有這個網址' } } };
  };
  const srv = await front(DEPLOY, be.url, hook), site = srv.url;
  const Q = (o = {}) => '?' + new URLSearchParams({ req: REQ, app: 'Claude', host: 'claude.ai', ...o }).toString();
  const waitGot = async n => { for (let i = 0; i < 400 && got.length < n; i++) await new Promise(r => setTimeout(r, 20)); };
  const PRE = `(() => { if (location.protocol !== 'http:' || location.pathname.startsWith('/back')) return; })();`;
  const A = await open(srv.url + '/', 'cfcnA', { pre: PRE, plans: 0 });
  const help = async p => { await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };
  await help(A);

  let v = await A.ev(q => __cn(q), Q());
  check('N0 not signed in: asks to sign in first, sends nothing', v.h === '連接 AI 應用程式|還沒登入' && v.btns === '用 Google 帳號登入' && got.length === 0 && calls.length === 0, v);
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  const uid = await A.ev(() => cloud.user.uid);
  v = await A.ev(q => __cn(q), Q());
  check('N1 signed in: asks whether to let the named app use this account, showing where it comes from and which account (with "switch account"), with "no" and "allow"', v.h === '連接 AI 應用程式|讓「Claude」用這個帳號？' && /claude\.ai/.test(v.text) && /小安/.test(v.text) && /an@example\.com/.test(v.text) && v.btns === '換帳號|不要|允許' && calls.filter(c => c.path.startsWith('/api/connect')).length === 0, v);
  await A.shot(path.join(OUT, 'cf-connect-allow-1728.png'));
  await A.size(390, 844); await steady(A, 390); const o = await A.ev(() => __t.overflow()); await A.shot(path.join(OUT, 'cf-connect-allow-390.png')); await A.size(1728, 1000); await steady(A, 1728);
  check('N2 no sideways scrolling at 390px', o === 0, o);
  const bad = [];
  for (const q of ['', Q({ req: 'nope' }), Q({ req: REQ.replace('hgq_', 'hga_') }), Q({ host: '' }), Q({ host: 'a b<c>' })]) bad.push((await A.ev(q => __cn(q), q)).h);
  check('N3 a link with a broken request or no proper address of the app is refused without asking the server anything', bad.every(h => h === '連接 AI 應用程式|這個連結不完整') && got.length === 0 && calls.filter(c => c.path.startsWith('/api/connect')).length === 0, bad);
  v = await A.ev(q => __cn(q), Q({ app: '' }));
  check('N4 an app that gives no name is shown by its address', v.h === '連接 AI 應用程式|讓「claude.ai」用這個帳號？', v.h);
  // 連不上的時候：說一聲、按鈕回來，可以再按（不當成連結壞掉）
  net.down = true;
  v = await A.ev(async q => { await __cn(q); __t.find('允許').click(); await __t.until(() => __t.lastToast() === '沒有成功，請再試一次', 10000); await __t.frames(2); return { toast: __t.lastToast(), h: [...document.querySelectorAll('#main h1, #main h2')].map(x => x.textContent).join('|'), btns: [...document.querySelectorAll('#main button')].map(b => b.textContent + (b.disabled ? '(x)' : '')).join('|'), hash: location.hash.slice(0, 10) }; }, Q());
  net.down = false;
  check('N4b when the answer cannot be delivered the page says so and the buttons come back (nothing was sent to the app)', v.toast === '沒有成功，請再試一次' && v.h === '連接 AI 應用程式|讓「Claude」用這個帳號？' && v.btns === '換帳號|不要|允許' && got.length === 0, v);
  // 多帶一個 to=別的網址：不理它，答案只送給這個網站自己
  await A.ev(async q => { await __cn(q); __t.find('允許').click(); }, Q({ to: 'https://evil.example' }));
  await waitGot(1);
  const c1 = calls.filter(c => c.path.startsWith('/api/connect'))[0] || {}, g = got[0] || {};
  let sent = null; try { sent = JSON.parse(c1.body); } catch (e) {}
  check('N5 "allow" tells this site\'s own connector (same origin, JSON, only the request id: no credential leaves the page, nothing sensitive in the address) and then goes where the connector says',
    c1.method === 'POST' && c1.path === '/api/connect/allow' && /^application\/json/.test(c1.ctype) && c1.origin === site && c1.uid === uid && c1.query === '' && sent && Object.keys(sent).join() === 'req' && sent.req === REQ
    && got.length === 1 && g.method === 'GET' && g.url === '/back?code=c0de&state=st8', { c1, g });
  await A.reload(); await help(A);
  await A.ev(async q => { await __cn(q); __t.find('不要').click(); }, Q());
  await waitGot(2);
  const c2 = calls.filter(c => c.path.startsWith('/api/connect'))[1] || {}, d = got[1] || {};
  check('N6 "no" tells the connector it was refused and goes where the connector says (the app hears "denied")', c2.method === 'POST' && c2.path === '/api/connect/deny' && JSON.parse(c2.body || '{}').req === REQ && got.length === 2 && d.url === '/back?error=access_denied&state=st8', { c2, d });
  await A.reload(); await help(A);
  // 雲端不認這一張（過期、用過了）：顯示「這個連結不完整」，不會被帶去任何地方；同一張再打開也一樣，不再問第二次
  v = await A.ev(async q => { const a = await __cn(q); __t.find('允許').click(); await __t.until(() => [...document.querySelectorAll('#main h2')].some(x => x.textContent === '這個連結不完整'), 10000); await __t.frames(2); const b = { h: [...document.querySelectorAll('#main h1, #main h2')].map(x => x.textContent).join('|'), btns: [...document.querySelectorAll('#main button')].length, onPage: /^#\/connect/.test(location.hash) }; const again = await __cn(q); return { a: a.h, b, again: again.h }; }, Q({ req: OLD }));
  const refused = calls.filter(c => c.path.startsWith('/api/connect')).length;
  check('N7 a request the server refuses (expired, already used) ends in "this link is incomplete" and nothing is sent to the app; reopening the same link does not ask the server again', v.a === '連接 AI 應用程式|讓「Claude」用這個帳號？' && v.b.h === '連接 AI 應用程式|這個連結不完整' && v.b.btns === 0 && v.b.onPage && v.again === '連接 AI 應用程式|這個連結不完整' && got.length === 2 && refused === 3, { v, refused });

  // ---------- 換帳號；應用程式指定要連的帳號（hint） ----------
  const look = async () => A.ev(() => { const r = s => { const e = document.querySelector(s); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width)]; };
    const sw = __t.find('換帳號'), sb = sw && sw.getBoundingClientRect(), nm = document.querySelector('#main .cn-who .cn-name'), wb = nm && nm.getBoundingClientRect(), ml = document.querySelector('#main .cn-who .cn-mail'), mb = ml && ml.getBoundingClientRect();
    return { h: [...document.querySelectorAll('#main h1, #main h2')].map(x => x.textContent).join('|'), btns: [...document.querySelectorAll('#main .cli-card > .row button')].map(b => b.textContent).join('|'), want: (document.querySelector('#main .cn-want') || {}).textContent || null,
      h2: r('#main .cli-card h2'), who: r('#main .cn-who'), sw: sb ? [Math.round(sb.left), Math.round(sb.top), Math.round(sb.height)] : null, sameLine: !!(sb && wb && sb.top < wb.bottom && sb.bottom > wb.top && sb.left >= wb.right - 1), mailLines: mb ? Math.round(mb.height / parseFloat(getComputedStyle(ml).lineHeight)) : 0, overflow: __t.overflow(),
      inCard: !!(sb && sb.right <= document.querySelector('#main .cli-card').getBoundingClientRect().right + 0.5) }; });
  const views = {};
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, hh);
    await A.ev(q => __cn(q), Q()); const n0 = await look(); await A.shot(path.join(OUT, `cf-connect-switch-${w}.png`));
    await A.ev(q => __cn(q), Q({ hint: 'Bo@Example.com' })); const n1 = await look(); await A.shot(path.join(OUT, `cf-connect-other-account-${w}.png`));
    await A.ev(q => __cn(q), Q({ hint: 'AN@example.com' })); const n2 = await look();
    await A.ev(q => __cn(q), Q({ hint: 'user1' })); const n3 = await look();
    views[w] = { n0, n1, n2, n3 };
  }
  await A.size(1728, 1000);
  check('N13 the connect page shows a "switch account" button on the same line as the signed-in name, inside the card, with the email on one unbroken line, at 1728/1280/390, with no sideways scrolling',
    Object.values(views).every(({ n0 }) => n0.sw && n0.sameLine && n0.inCard && n0.mailLines === 1 && n0.overflow === 0 && n0.btns === '不要|允許'), Object.fromEntries(Object.entries(views).map(([w, v]) => [w, { sw: v.n0.sw, sameLine: v.n0.sameLine, inCard: v.n0.inCard, mail: v.n0.mailLines, o: v.n0.overflow }])));
  check('N14 when the app asked for another account (hint), "allow" is gone and the page names the account it wants; "no" and "switch account" stay; the title, the account line and the switch button stay exactly where they were',
    Object.values(views).every(({ n0, n1 }) => n1.btns === '不要' && n1.want === '這個應用程式要連的是 bo@example.com' && n1.sw && n1.overflow === 0 && JSON.stringify([n1.h2, n1.who, n1.sw]) === JSON.stringify([n0.h2, n0.who, n0.sw])),
    Object.fromEntries(Object.entries(views).map(([w, v]) => [w, { btns: v.n1.btns, want: v.n1.want, before: [v.n0.h2, v.n0.who, v.n0.sw], after: [v.n1.h2, v.n1.who, v.n1.sw] }])));
  check('N15 a hint that matches the signed-in account (any letter case), or that is not an email, changes nothing', Object.values(views).every(({ n2, n3 }) => n2.btns === '不要|允許' && !n2.want && n3.btns === '不要|允許' && !n3.want), Object.values(views).map(v => [v.n2.btns, v.n3.btns]));
  // 整趟走一次：簽著 an，應用程式要 bo → 換帳號 → Google 選 bo → 回到同一張連接單，現在是 bo，可以允許
  await A.ev(() => cloudSetEmails([...new Set([...(cloud.fam && cloud.fam.emails || []), 'bo@example.com'])]));   // bo 也放進家人名單（有沒有這道關卡都一樣測得到）
  const HQ = Q({ hint: 'bo@example.com' }), gBefore = G.auths.length;
  await A.ev(q => __cn(q), HQ);
  const before = srv.seen.length;
  await A.ev(() => { __t.find('換帳號').click(); });
  let back = null;
  for (let i = 0; i < 150 && !back; i++) { await new Promise(r => setTimeout(r, 100)); back = await A.ev(() => !window.__t && typeof S !== 'undefined' && typeof cloud !== 'undefined' && cloud.state === 'in' && !!document.querySelector('#main > *')).catch(() => false); }
  await A.ev(INJ); await help(A);
  const sw = await A.ev(() => ({ hash: location.hash, email: cloud.user && cloud.user.email, h: [...document.querySelectorAll('#main h1, #main h2')].map(x => x.textContent).join('|'), btns: [...document.querySelectorAll('#main .cli-card > .row button')].map(b => b.textContent).join('|'), kept: sessionStorage.getItem('hgBack') }));
  const trip = srv.seen.slice(before).map(x => `${x.method} ${x.url.split('?')[0]}`), au = G.auths[gBefore] || {};
  check('N16 "switch account" signs this site out, goes to Google with the account chooser, and comes back to the very same connect link signed in as the chosen account, ready to allow',
    !!back && trip.indexOf('POST /auth/logout') >= 0 && trip.indexOf('GET /auth/google/start') > trip.indexOf('POST /auth/logout') && trip.includes('GET /auth/google/callback') && au.prompt === 'select_account' && G.auths.length === gBefore + 1
    && sw.hash === '#/connect' + HQ && sw.email === 'bo@example.com' && sw.h === '連接 AI 應用程式|讓「Claude」用這個帳號？' && sw.btns === '不要|允許' && sw.kept === null, { trip, prompt: au.prompt, sw: { ...sw, hash: sw.hash.slice(0, 60) } });
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));   // 回到 an，下面設定那一段照原本的測

  // ---------- 設定裡 AI 應用程式的那幾列 ----------
  await A.ev(() => cloudApi('POST', '/api/tokens', { label: '指令列工具' }));
  let acct = await A.ev(() => { cloud.linksAt = 0; return __acct(); });   // 這一組是測試直接跟雲端要的（不是從 #/cli 那一頁），所以叫設定頁重讀一次
  check('N9 settings → account lists the connected apps after the tool: the app\'s name with where it comes from and the day, or just its address when it gave no name; each with "remove"; no explanatory text',
    acct.rows.length === 6 && /^指令列工具\d+\/\d+\/\d+ 連接移除$/.test(acct.rows[3]) && /^Claudeclaude\.ai・\d+\/\d+\/\d+ 連接移除$/.test(acct.rows[4]) && /^gemini\.google\.com\d+\/\d+\/\d+ 連接移除$/.test(acct.rows[5]) && acct.p === 0, acct);
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, hh); await steady(A, w); const a = await A.ev(async () => { const x = await __acct(); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); c.scrollIntoView({ block: 'center' }); await __still(); const cr = c.getBoundingClientRect(); return { overflow: x.overflow, inside: [...c.querySelectorAll('.set-line button')].every(b => { const r = b.getBoundingClientRect(); return r.right <= cr.right + 0.5 && r.left >= cr.left; }), rows: x.rows.length }; });
    await A.shot(path.join(OUT, `cf-settings-apps-${w}.png`));
    check(`N10 the rows fit at ${w}px`, a.overflow <= 0 && a.inside && a.rows === 6, a);
  }
  await A.size(1728, 1000); await steady(A, 1728);
  let rm = await A.ev(async () => { await __acct(); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); const title = await __remove(c.querySelectorAll('.set-line')[4].querySelector('button')); const x = await __acct(); return { title, toast: __t.lastToast(), rows: x.rows }; });
  const del = calls.filter(c => c.method === 'DELETE')[0] || {};
  check('N11 removing an app asks first, then asks the connector to revoke it and the row disappears (the others stay)', rm.title === '移除「Claude」？' && rm.toast === '已移除' && del.path === '/api/grants/g1' && grants.length === 1 && rm.rows.length === 5 && /^gemini\.google\.com/.test(rm.rows[4]), { rm, del });
  // 讀不到的時候（連不上）：照上次的樣子列，不會整排不見
  net.down = true;
  acct = await A.ev(async () => { cloud.linksAt = 0; return __acct(); });
  net.down = false;
  check('N12 when the list of apps cannot be read the rows stay as they were (nothing disappears and comes back)', acct.rows.length === 5 && /^gemini\.google\.com/.test(acct.rows[4]), acct.rows);

  await A.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); });
  const out = await A.ev(async () => ({ kv: (await DB.get('kv', 'cloudLinks')) || null, links: cloud.links }));
  await A.ev(() => __signIn('z9', 'stranger@example.com', '路人'));
  v = await A.ev(q => __cn(q), Q());
  const zUid = await A.ev(() => cloud.user.uid), zN = got.length;
  await A.ev(() => { [...document.querySelectorAll('#main button')].find(b => b.textContent === '允許').click(); });
  await waitGot(zN + 1);
  const zAllow = calls.filter(c => c.path === '/api/connect/allow').pop();
  check('N8 an account that is not on the family list (only Google sign-in decides who gets in) gets the usual question with its own account, and "allow" connects that account (and signing out forgot the previous account\'s list)', v.h === '連接 AI 應用程式|讓「Claude」用這個帳號？' && /stranger@example\.com/.test(v.text) && v.btns === '不要|允許'
    && got.length === zN + 1 && /code=c0de/.test(got[zN].url) && zAllow && zAllow.uid === zUid && out.kv === null && out.links === null, { h: v.h, btns: v.btns, out, got: got.slice(zN), zAllow });
  const errs = A.errs.filter(e => !/permission-denied|invalid-argument|unavailable|403|404|400|Failed to load resource|ERR_EMPTY_RESPONSE/.test(e));
  check('NZ no unexpected page errors', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await A.close(); await srv.close(); rx.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

// 打開網頁、登入、沒連上的時候（搬到 Cloudflare 之後新加的檢查）：接本機的新後端（server/dev.mjs，埠 8816、8817）。
// Google 用一個假的扮演（只聽 127.0.0.1；後端在本機測試的時候可以把 Google 的網址換掉）。帳號和資料都是假的。
const path = require('path'), http = require('http'); const { open, sleep } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js'); const { backend, front, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_boot');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 8816), DEPLOY = DEPLOY_DIR;
/* 每次載入網頁都記：帳號按鈕那一條什麼時候出現過、第一個畫面的樣子；有沒有開過新視窗；跳過幾次提示 */
const PRE = `(() => { if (location.protocol !== 'http:' || !/^\\/(index\\.html)?$/.test(location.pathname)) return;
  const f = window.__first = { bar: [], after: [], opens: 0 }; const o0 = window.open; window.open = (...a) => { f.opens++; return o0.apply(window, a); };
  new MutationObserver(() => { const st = typeof cloud !== 'undefined' ? cloud.state : null, bar = document.querySelector('#acct-d'), m1 = document.querySelector('#main > *');
    if (bar) { const shown = !bar.hidden; if (!f.bar.length || f.bar[f.bar.length - 1] !== shown) f.bar.push(shown); }
    if (m1 && f.state !== undefined && bar && !bar.hidden !== f.barNow) { f.barNow = !bar.hidden; f.after.push(f.barNow); }
    if (m1 && f.state === undefined) { f.state = st; f.barAtPaint = f.barNow = bar ? !bar.hidden : null; f.chip = (document.querySelector('#acct-d') || {}).textContent; f.chipDis = (document.querySelector('#acct-d') || {}).disabled; f.mainTop = m1.getBoundingClientRect().top; f.tabs = [...document.querySelectorAll('#tabs .tab')].filter(a => !a.hidden).map(a => a.textContent).join('|'); f.cards = document.querySelectorAll('.fam-card').length; f.h = [...document.querySelectorAll('#main h1, #main .empty h2, #main [role=status]')].map(x => x.textContent).join('|'); const r = document.querySelector('.room'); f.roomTop = r ? Math.round(r.getBoundingClientRect().top) : null; }
  }).observe(document, { childList: true, subtree: true }); })();`;
const HELP = () => {
  window.__now = () => ({ ok: CLOUD_OK, state: cloud.state, uid: cloud.user && cloud.user.uid, member: cloud.member, down: cloud.down, bar: !document.querySelector('#acct-d').hidden, chip: document.querySelector('#acct-d').textContent, chipDis: document.querySelector('#acct-d').disabled,
    tabs: [...document.querySelectorAll('#tabs .tab')].filter(a => !a.hidden).map(a => a.textContent).join('|'), hash: location.hash, h: [...document.querySelectorAll('#main h1, #main .empty h2, #main [role=status]')].map(x => x.textContent).join('|'),
    btns: [...document.querySelectorAll('#main .empty button')].map(b => b.textContent.trim()).join('|'), cards: document.querySelectorAll('.fam-card').length, mainTop: document.querySelector('#main > *').getBoundingClientRect().top + scrollY, roomTop: document.querySelector('.room') ? Math.round(document.querySelector('.room').getBoundingClientRect().top + scrollY) : null, toasts: window.__toasts.slice() });
  window.__card = async () => { await __t.go('#/stats', 200); await __t.go('#/settings', 400); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); return c ? c.textContent : null; };
};
/* 整頁換到別的地方再回來之後，cdp.js 裝的那組小工具（__t）不在了：裝回去（還在就不動） */
const inj = async p => { if (!(await p.ev(() => !!window.__t))) await p.inject(); };
/* 登入是整頁換過去再回來：等新的那一頁開好（舊的那一頁有 __t，新的沒有，所以不會把還沒換走的舊頁當成到了），再等網頁靜下來 */
const landed = async p => { for (let i = 0; i < 500; i++) { if (await p.ev(() => !window.__t && location.pathname === '/' && typeof S !== 'undefined' && !!document.querySelector('#main > *') && !!document.querySelector('#menu-btn svg')).catch(() => false)) break; await sleep(30); } await p.ev(() => window.__idle ? window.__idle(300) : null).catch(() => sleep(300)); await p.inject(); };
const b64u = s => Buffer.from(s).toString('base64url');
(async () => {
  // ---------- 假的 Google：授權那一頁直接答應（或拒絕），換身分的時候給那個人 ----------
  const G = { who: { sub: 'g-an', email: 'an@example.com', name: '小安' }, fail: false, auths: [] };
  const google = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'GET' && u.pathname === '/auth') {
      const q = u.searchParams; G.auths.push(Object.fromEntries(q));
      const to = new URL(q.get('redirect_uri')); to.searchParams.set('state', q.get('state'));
      if (G.fail) to.searchParams.set('error', 'access_denied'); else to.searchParams.set('code', b64u(JSON.stringify({ nonce: q.get('nonce'), who: G.who })));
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
  const help = async p => { await inj(p); await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };
  const first = p => p.ev(() => ({ ...window.__first }));

  // ---------- T1 只放檔案的網站（沒有 /api）：跟直接打開檔案一樣 ----------
  const plain = await serve(DEPLOY);
  const S = await open(plain.url + '/', 'cfbootS', { pre: PRE, plans: 0 });
  await help(S); await S.ev(async () => { await __t.go('#/stats', 400); });
  let f = await first(S), n = await S.ev(() => __now());
  let more = await S.ev(async () => { const card = await __card(); await __t.go('#/rooms', 500); return { card, hash: location.hash, host: await DB.get('kv', 'cloudHost'), dirty: cloud.dirty.size }; });
  check('T1 on a plain file host (no /api, answers 404) the page behaves like the local file: no account button at any moment, no classroom / family tabs, no account card in settings, the classroom address goes home',
    n.ok === false && n.state === 'off' && f.bar.every(x => x === false) && f.barAtPaint === false && f.after.length === 0 && !/社群|家人|教室/.test(n.tabs) && more.card === null && more.hash === '#/' && more.host === 'off', { f, n, more });
  await S.reload('#/stats'); await help(S); f = await first(S); n = await S.ev(() => __now());
  check('T1b the next time it is opened there, likewise (and nothing waits for the network before the first paint)', n.state === 'off' && f.bar.every(x => x === false) && f.state === 'off', { f, st: n.state });
  await S.close(); plain.close();
  // 有的網站找不到的路徑一律回首頁（200、HTML）
  const spa = await front(DEPLOY, null, async req => ({ status: 200, headers: { 'content-type': 'text/html; charset=utf-8' }, body: '<!doctype html><title>x</title>' }));
  const S2 = await open(spa.url + '/', 'cfbootS2', { pre: PRE, plans: 0 });
  await help(S2); f = await first(S2); n = await S2.ev(() => __now());
  check('T2 a host that answers every unknown path with a web page (200, not JSON) is treated the same way', n.ok === false && n.state === 'off' && f.bar.every(x => x === false) && !/社群/.test(n.tabs), { f, n });
  await S2.close(); await spa.close();

  // ---------- T3 後端自己放網頁（正式的樣子）：第一次來就有帳號按鈕 ----------
  const be2 = await backend(PORT + 1, { site: DEPLOY });
  const D = await open(be2.url + '/', 'cfbootD', { pre: PRE, plans: 0 });
  await help(D); f = await first(D); n = await D.ev(() => __now());
  more = await D.ev(async () => ({ host: await DB.get('kv', 'cloudHost'), card: await __card() }));
  check('T3 served by the backend itself, first visit: the "sign in" button is there with the very first paint (it never appears late or flickers), the community tab is there, settings has the account card with a sign-in button',
    n.ok && n.state === 'out' && f.barAtPaint === true && f.after.length === 0 && f.chip === '登入' && /社群/.test(f.tabs) && n.chip === '登入' && !n.chipDis && f.mainTop === n.mainTop && more.host === 'on' && /還沒登入/.test(more.card) && /用 Google 帳號登入/.test(more.card), { f, n, more });
  await D.close(); await be2.close();

  // ---------- T4 登入是整頁換過去、再回到原來那一頁 ----------
  const net = { drop: false, gone: false };
  const srv = await front(DEPLOY, be.url, async req => net.drop ? 'drop' : net.gone ? { status: 404, headers: { 'content-type': 'text/html; charset=utf-8' }, body: 'not found' } : null);
  const A = await open(srv.url + '/', 'cfbootA', { pre: PRE, plans: 0 });
  await help(A); await A.ev(async () => { await __t.go('#/rooms', 400); });
  n = await A.ev(() => __now());
  await A.ev(() => { __t.find('用 Google 帳號登入').click(); });
  await landed(A); await help(A);
  f = await first(A); n = await A.ev(() => __now());
  const start = srv.seen.find(x => x.url.startsWith('/auth/google/start')) || {}, au = G.auths[0] || {};
  check('T4 "sign in" on the classroom page leaves for the sign-in address carrying where to come back to (path and what follows the #), opens no window, and comes back to the same page signed in',
    start.url === '/auth/google/start?back=' + encodeURIComponent('/#/rooms') && au.prompt === 'select_account' && au.redirect_uri === srv.url + '/auth/google/callback' && f.opens === 0
    && n.hash === '#/rooms' && n.state === 'in' && n.uid === 'g-an' && n.member && n.chip === '小安' && n.h.startsWith('社群') && !/login=/.test(n.hash), { start: start.url, au: { p: au.prompt, r: au.redirect_uri }, n });
  // 帳號按鈕（右上角）也是同一條路
  await A.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); await __t.go('#/stats', 300); });
  n = await A.ev(() => __now());
  const dlg = await A.ev(() => { document.querySelector('#acct-d').click(); const m = document.querySelector('.modal.sign-dlg'); const d = m && { title: m.querySelector('.modal-head h2').textContent, btns: [...m.querySelectorAll('.sign-acts .btn')].map(b => b.textContent).join('|'), note: !!m.querySelector('.sign-p .sign-note') }; if (m) [...m.querySelectorAll('.sign-acts .btn')][0].click(); return d; });
  await landed(A); await help(A); const n2 = await A.ev(() => __now());
  check('T4b signing out turns the button back to "sign in"; pressing it from another page (records) opens the sign-in window (sign in with Google, the line under it), and signing in there comes back to that page signed in', n.state === 'out' && n.chip === '登入' && !!dlg && dlg.title === '登入 HomeGym家裡健身' && /^用 Google 帳號登入/.test(dlg.btns) && dlg.note && n2.state === 'in' && n2.hash === '#/stats' && srv.seen.filter(x => x.url === '/auth/google/start?back=' + encodeURIComponent('/#/stats')).length === 1, { n, n2, dlg });

  // ---------- T5 # 後面很長（AI 應用程式要連接的那一頁）：登入完一樣回到那一頁 ----------
  const REQ = 'hgq_' + 'Ab1_-'.repeat(300), LONG = '#/connect?' + new URLSearchParams({ req: REQ, app: 'Claude', host: 'claude.ai' }).toString();
  await A.ev(async h => { await cloud.fb.signOut(cloud.auth); await __settle(); await __t.go(h, 400); }, LONG);
  n = await A.ev(() => __now());
  await A.ev(() => { __t.find('用 Google 帳號登入').click(); });
  await landed(A); await help(A); const n3 = await A.ev(() => ({ ...__now(), h2: [...document.querySelectorAll('#main h2')].map(x => x.textContent).join('|'), btns2: [...document.querySelectorAll('#main button')].map(b => b.textContent).join('|'), kept: sessionStorage.getItem('hgBack') }));
  const lastStart = srv.seen.filter(x => x.url.startsWith('/auth/google/start')).pop() || {};
  check('T5 signing in from a link whose part after the # is too long for the server to carry (connecting an AI app, 1.5 KB) still comes back to that same link, ready to answer',
    n.h === '連接 AI 應用程式|還沒登入' && lastStart.url === '/auth/google/start?back=' + encodeURIComponent('/') && n3.state === 'in' && n3.hash === LONG && n3.h2 === '讓「Claude」用這個帳號？' && n3.btns2 === '換帳號|不要|允許' && n3.kept === null, { start: (lastStart.url || '').slice(0, 80), n3: { ...n3, hash: n3.hash.slice(0, 40) + '…' + n3.hash.length } });

  // ---------- T6 登入沒有成功 ----------
  await A.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); await __t.go('#/rooms', 400); });
  G.fail = true;
  await A.ev(() => { __t.find('用 Google 帳號登入').click(); });
  await landed(A);
  let bad = await A.ev(async () => { await __t.until(() => document.querySelector('#toast-root .toast') && !location.search, 1000, 15); await __t.idle(300); return { href: location.pathname + location.search + location.hash, toasts: [...document.querySelectorAll('#toast-root .toast')].map(t => t.textContent + '/' + t.className), h1: (document.querySelector('#main h1') || {}).textContent, state: cloud.state, tab: (document.querySelector('#tabs .tab.on') || {}).textContent }; });
  G.fail = false;
  check('T6 when signing in fails the page comes back on "settings", says "sign-in did not succeed" once (error toast) and the address is cleaned', bad.href === '/#/settings' && bad.toasts.length === 1 && /^登入沒有成功\/toast err/.test(bad.toasts[0]) && bad.h1 === '設定與備份' && bad.tab === '設定' && bad.state === 'out', bad);
  await A.reload('#/settings'); await help(A);
  bad = await A.ev(() => ({ toasts: window.__toasts.slice(), n: document.querySelectorAll('#toast-root .toast').length, state: cloud.state }));
  check('T6b reloading does not say it again; still signed out', bad.n === 0 && bad.state === 'out', bad);
  // 另一種寫法：login=failed 放在 ? 後面
  const B2 = await open(srv.url + '/?login=failed#/stats', 'cfbootB2', { pre: PRE, plans: 0 });
  bad = await B2.ev(() => ({ href: location.pathname + location.search + location.hash, toasts: [...document.querySelectorAll('#toast-root .toast')].map(t => t.textContent) }));
  check('T6c the same mark written before the # is handled the same way', bad.href === '/#/stats' && bad.toasts.join() === '登入沒有成功', bad);
  await B2.close();

  // ---------- T7 開網頁的時候連不上、上次有登入：畫面照上次的樣子留著 ----------
  await A.ev(async () => { await __t.sec('acct'); __t.find('用 Google 帳號登入').click(); }); await landed(A); await help(A);
  // 準備一個看得到別人的教室：另一個人直接叫雲端（不經過網頁）
  await A.ev(async () => { await roomCreate('家人', true); await cloudPeople(); await roomUpdate(cloud.rooms[0], { invited: ['bao@example.com'] }); await cloudPeople(); });
  const rid = await A.ev(() => cloud.rooms[0].id), bao = await be.as('b1', 'bao@example.com', '阿寶');
  const j1 = await bao.commit([{ update: 'rooms/' + rid, data: { members: { $arrayUnion: ['b1'] }, invited: { $arrayRemove: ['bao@example.com'] }, _s: { $serverTime: true } } }, { set: 'users/b1', data: { name: '阿寶', email: 'bao@example.com', photo: null, days: [], _s: { $serverTime: true } }, merge: true }]);
  await A.ev(async () => { cloud.peopleAt = 0; await cloudPeople(); await __t.go('#/rooms', 600); await __settle(); });
  await A.reload('#/rooms/' + rid); await help(A);   // 教室頁是一個教室一張卡片：點進去那個教室才有每個人的卡片
  const online = await A.ev(() => __now());
  net.drop = true;
  // 這裡是在看「連不上的時候，過一陣子畫面也不變」：真的要等這 2.5 秒
  await A.reload('#/rooms/' + rid); await A.ev(HELP0); await A.ev(HELP); await sleep(2500);
  f = await first(A); let off = await A.ev(() => ({ ...__now(), dis: [...document.querySelectorAll('#main button:not(.fam-main), #main input')].every(b => b.disabled) }));
  await A.shot(path.join(OUT, 'cf-offline-rooms-1728.png'));
  const offSet = await A.ev(async id => { const card = await __card(); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); const out = { card, dis: [...c.querySelectorAll('.set-b button, .set-b input')].every(b => b.disabled) }; await __t.go('#/rooms/' + id, 400); return out; }, rid);
  check('T7 offline when the page opens, having been signed in before: the page stays as it was last time (my name on the button, the classroom and its cards), nothing can be pressed, nothing turns into an error or moves',
    j1.status === 200 && online.cards === 2 && online.state === 'in' && f.state === 'loading' && f.chip === '小安' && f.cards === 2 && off.state === 'loading' && off.down === true && off.chip === '小安' && off.chipDis === true && off.cards === 2 && off.dis
    && off.h === online.h && off.tabs === online.tabs && off.roomTop === online.roomTop && off.mainTop === online.mainTop && /an@example\.com/.test(offSet.card) && /連線中…/.test(offSet.card) && offSet.dis, { j1: j1.status, online, f, off, offSet });
  net.drop = false;
  await A.ev(async () => { window.dispatchEvent(new Event('online')); await __settle(); });
  const back = await A.ev(() => __now());
  check('T7b when the network is back the page connects by itself, in place', back.state === 'in' && back.down === false && back.chip === '小安' && !back.chipDis && back.cards === 2 && back.roomTop === online.roomTop && back.mainTop === online.mainTop, back);

  // ---------- T8 開網頁的時候連不上、沒有人登入過 ----------
  net.drop = true;
  const N = await open(srv.url + '/', 'cfbootN', { pre: PRE, plans: 0 });
  await N.ev(HELP0); await N.ev(HELP); await N.ev(async () => { await __t.go('#/rooms', 400); await __t.until(() => cloud.state === 'fail' && /連不上雲端/.test(document.querySelector('#main').textContent), 3000, 25); await __t.idle(300); });
  f = await first(N); off = await N.ev(async () => { const a = __now(); document.querySelector('#acct-d').click(); await __t.until(() => __t.lastToast(), 1000, 15); a.toast = __t.lastToast(); a.card = await __card(); return a; });
  check('T8 offline on a device where nobody has signed in: the button says "sign in" (pressing it says the cloud cannot be reached), the classroom page and settings say so with "try again"',
    off.state === 'fail' && off.chip === '登入' && off.h === '社群|連不上雲端' && off.btns === '再試一次' && off.toast === '連不上雲端' && /連不上雲端/.test(off.card) && /再試一次/.test(off.card) && f.barAtPaint === true && f.after.length === 0, { f, off });
  net.drop = false;
  off = await N.ev(async () => { await __t.go('#/rooms', 300); const t0 = Date.now(), tries = cloud.tries; await __t.until(() => cloud.state !== 'fail', 12000, 25); await __t.until(() => /還沒登入/.test(document.querySelector('#main').textContent), 1000, 15); await __t.idle(500); return { ...__now(), waited: Date.now() - t0, tries }; });
  check('T8b it tries again by itself a few seconds later (no reload, no event from the browser) and turns into the ordinary signed-out page', off.state === 'out' && off.h === '社群|還沒登入' && off.btns === '用 Google 帳號登入' && off.tries === 1 && off.waited < 9000, off);
  await N.close();

  // ---------- T11 一次寫超過 40 筆：分成幾次送，每一次都成功 ----------
  const before = srv.seen.length;
  const big = await A.ev(async () => { const { doc, writeBatch, serverTimestamp, getDocs, collection } = cloud.fb, me = cloud.user.uid, ids = Array.from({ length: 45 }, (_, i) => 'zz_test_' + i);
    let b = writeBatch(cloud.db); for (const id of ids) b.set(doc(cloud.db, 'users', me, 'logs', id), { id, d: '{}', _u: 1, _s: serverTimestamp() }); await b.commit();
    const snap = await getDocs(collection(cloud.db, 'users', me, 'logs')), mine = snap.docs.filter(d => d.id.startsWith('zz_test_')), s0 = mine[0].data()._s;
    b = writeBatch(cloud.db); for (const id of ids) b.delete(doc(cloud.db, 'users', me, 'logs', id)); await b.commit();
    const left = (await getDocs(collection(cloud.db, 'users', me, 'logs'))).docs.filter(d => d.id.startsWith('zz_test_')).length;
    return { n: mine.length, size: snap.size, empty: snap.empty, stamp: s0 instanceof cloud.fb.Timestamp && s0.seconds > 1700000000 && s0.nanoseconds >= 0 && s0.nanoseconds < 1e9 && Math.abs(s0.toMillis() - Date.now()) < 600000, left }; });
  const sizes = srv.seen.slice(before).filter(x => x.url === '/api/commit').map(x => JSON.parse(x.body).writes.length);
  check('T11 a batch of 45 writes goes out as 40 + 5 and all of it lands (same for 45 deletes); the server\'s write time comes back as a time object the sync code can compare', big.n === 45 && big.left === 0 && !big.empty && big.size >= 45 && big.stamp && sizes.join() === '40,5,40,5', { big, sizes });

  // ---------- T9 登入在別的地方被結束（過期、在別的分頁登出）----------
  const ck = ((await A.send('Network.getCookies', { urls: [srv.url + '/'] })).result.cookies || []).find(c => c.name === 'hg_s');
  const lo = await fetch(be.url + '/auth/logout', { method: 'POST', headers: { cookie: 'hg_s=' + ck.value, 'content-type': 'application/json' }, body: '{}' });
  const gone = await A.ev(async () => { const before = cloud.state; await cloudSync(); await __t.until(() => cloud.state !== 'in', 8000, 25); await __t.until(() => /還沒登入/.test(document.querySelector('#main').textContent), 1000, 15); await __t.idle(600); return { before, ...__now() }; });
  check('T9 when the sign-in has been ended elsewhere, the next sync notices and the page turns into the signed-out page by itself (no endless "sync failed")', ck && ck.httpOnly === true && lo.status === 200 && gone.before === 'in' && gone.state === 'out' && gone.chip === '登入' && gone.h === '教室|還沒登入', { lo: lo.status, httpOnly: ck && ck.httpOnly, gone });

  // ---------- T10 這個網址後面的雲端不見了／又有了（網站換地方放）----------
  net.gone = true;
  await A.reload('#/rooms'); await help(A); f = await first(A); n = await A.ev(async () => ({ ...__now(), host: await DB.get('kv', 'cloudHost') }));
  check('T10 a site that used to have the cloud and no longer does: the account button and the classroom tab go away and the page carries on with this device\'s data', n.ok === false && n.state === 'off' && !n.bar && !/社群/.test(n.tabs) && n.hash === '#/' && n.host === 'off', { f, n });
  net.gone = false;
  await A.reload('#/'); await help(A); f = await first(A); n = await A.ev(async () => ({ ...__now(), host: await DB.get('kv', 'cloudHost') }));
  check('T10b and when it is there again the button and the tab come back', f.barAtPaint === false && n.ok === true && n.state === 'out' && n.bar && /社群/.test(n.tabs) && n.host === 'on', { f, n });

  const errs = A.errs.filter(e => !/unavailable|unauthenticated|401|404|Failed to load resource|ERR_EMPTY_RESPONSE/.test(e));
  check('TZ no unexpected page errors', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await A.close(); await srv.close(); google.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

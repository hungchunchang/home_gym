// 說明頁（#/about，提案 B 改）和還沒登入時的第一個畫面（首頁＝介紹頁，它自己的檢查在 cf_landing.js）：名稱、可以收起來的風險提醒、運動前自我檢查、九個功能分頁（手機上是下拉選單）、示範影片；第一個畫面、AI 課表的風險提醒、網頁名稱。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔），Google 用一個假的扮演（只聽 127.0.0.1）。帳號和資料都是假的；瀏覽器是靜音的。
const path = require('path'), http = require('http'); const { open, sleep } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js'); const { backend, front, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_about');   // 跑全部的時候 run.mjs 給好網頁和截圖的位置；單獨跑就自己整理一份
const PORT = +(process.env.CF_PORT || 9658), SITE = SITE_DIR, DEPLOY = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const NAME = 'HomeGym家裡健身';
const RISKS = ['生成式 AI 提供的課表可能有錯，也可能不適合你的年齡、病史和身體狀況。', '開始新的訓練之前，請先請教醫師、物理治療師或合格的教練；有慢性病、最近受過傷或開過刀的人，一定要先問。',
  '訓練中如果胸悶、胸痛、頭暈、喘不過氣或關節劇痛，請立刻停下來並就醫。', '這個網頁只是安排和記錄訓練的工具，不提供醫療或訓練上的專業建議；照課表訓練的風險由使用者自己承擔。'];
const LINE = 'AI 產生的課表可能有風險，開始前請先請教專業人員。風險提醒', NOTE = '登入即表示你已閱讀風險提醒、隱私權政策和服務條款。';
/* 每次載入網頁都記：#main 裡依序出現過哪些畫面（說明／訓練計劃／…）、說明頁最下面那排按鈕依序是什麼、第一個畫面是什麼時候畫的、「現在是誰登入」是什麼時候回來的 */
const PRE = `(() => { if (!/^(http|file):$/.test(location.protocol)) return;
  const f = window.__first = { views: [], acts: [], t0: performance.now(), tFirst: null, meAt: undefined };
  const f0 = window.fetch; window.fetch = (...a) => { const p = f0.apply(window, a); if (String(a[0]).includes('/api/me') && f.meAt === undefined) { f.meAt = null; p.then(() => { f.meAt = performance.now() - f.t0; }, () => { f.meAt = -1; }); } return p; };
  const kind = el => el.classList.contains('about') ? 'about' : el.classList.contains('land') ? 'landing' : el.classList.contains('home') ? 'home' : (el.className || el.tagName);
  new MutationObserver(() => { const m = document.querySelector('#main > *'); if (!m) return; const k = kind(m);
    if (f.views[f.views.length - 1] !== k) { f.views.push(k); if (f.tFirst == null) { f.tFirst = performance.now() - f.t0; f.meAtPaint = f.meAt; f.tabs = [...document.querySelectorAll('#tabs .tab')].filter(a => !a.hidden).map(a => a.textContent).join('|'); f.on = (document.querySelector('#tabs .tab.on') || {}).textContent; } }
    const ac = [...document.querySelectorAll('.ab-acts .btn, .lcta-acts .btn, .sign-dlg .sign-acts .btn')].map(b => b.textContent).join('|'); if (ac && f.acts[f.acts.length - 1] !== ac) f.acts.push(ac);
  }).observe(document, { childList: true, subtree: true }); })();`;
const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  window.__ab = () => { const m = q('#main > *'); return {
    view: m ? (m.classList.contains('about') ? 'about' : m.classList.contains('land') ? 'landing' : m.classList.contains('home') ? 'home' : m.className) : null, hash: location.hash, on: (q('#tabs .tab.on') || {}).textContent, title: document.title, brand: q('.brand').textContent, brandHref: q('.brand').getAttribute('href'),
    h1: (q('#main h1') || {}).textContent, lead: (q('.about .ab-hero p') || {}).textContent, h2: all('#main h2').map(x => x.textContent).join('|'),
    feats: all('.btabs [role=tab]').map(b => b.textContent).join('|'), feat: typeof aboutTab === 'string' ? aboutTab : null,
    direct: q('.ab-connect') ? q('.ab-connect h2').textContent : null, addr: (q('.ab-addr code') || {}).textContent, ways: all('.ab-seg [role=tab], .ab-way').length,
    risk: q('#main .wb') ? { h: q('#main .wb h2').textContent, icon: !!q('#main .wb h2 svg'), li: all('#main .wb-more li').map(x => x.textContent), short: q('#main .wb-short').textContent, open: q('#main .wb').classList.contains('open'), bg: getComputedStyle(q('#main .wb')).backgroundColor, border: getComputedStyle(q('#main .wb')).borderTopWidth } : null,
    acts: all('.ab-acts .btn, .lcta-acts .btn, .sign-dlg .sign-acts .btn').map(b => b.textContent + (b.tagName === 'A' ? '→' + b.getAttribute('href') : '')).join('|'), foot: all('#ab-f-data .flinks a[target]').map(a => [a.textContent, a.getAttribute('href'), a.target, a.rel].join(',')).join('|'), heroNote: __note(q('.ab-hero')),
    state: cloud.state, ok: CLOUD_OK, uid: cloud.user && cloud.user.uid, chip: (q('#acct-d') || {}).textContent, tabs: all('#tabs .tab').filter(a => !a.hidden).map(a => a.textContent).join('|'), skip: cloud.skip, intro: homeIntro }; };
  /* 版面：有沒有橫向捲動、名稱那一格、第一個分頁標籤、主要內容的位置；分頁標籤排了幾排；帳號按鈕的字有沒有被截掉；手機上面那一條（☰、這一頁的名稱、帳號）是不是一排 */
  window.__lay = () => { const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }, br = q('#drawer .brand'), sp = [...br.children].map(x => x.getBoundingClientRect()), vis = all('#tabs .tab').filter(a => !a.hidden);
    const chip = [...document.querySelectorAll('.acct')].find(b => b.getClientRects().length), cs = chip && chip.querySelector('.nm'), side = q('#drawer').getBoundingClientRect(), desk = innerWidth >= 900, cw = document.documentElement.clientWidth;
    const mid = e => { const b = e.getBoundingClientRect(); return (b.top + b.bottom) / 2; }, menu = q('#menu-btn'), title = q('#tb-title');
    return { w: innerWidth, desk, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, brand: r(br), brandFit: br.scrollWidth <= br.clientWidth + 1, oneLine: sp.length === 2 && Math.abs(sp[0].top - sp[1].top) < 2, brandIn: br.getBoundingClientRect().right <= side.right - 1,
      tab1: r(vis[0]), main: r(q('#main')), rows: new Set(vis.map(a => Math.round(a.getBoundingClientRect().top))).size, tabsFit: vis.every(a => a.scrollWidth <= a.clientWidth + 1 && a.getBoundingClientRect().right <= side.right + .5),
      chipFit: cs ? cs.scrollWidth <= cs.clientWidth + 1 : null, chipIn: chip ? chip.getBoundingClientRect().right <= innerWidth : null,
      barH: desk ? null : Math.round(q('.tb-in').getBoundingClientRect().height), menu: desk ? null : r(menu), title: desk ? null : r(title), titleMid: desk ? null : Math.round((title.getBoundingClientRect().left + title.getBoundingClientRect().right) / 2 - cw / 2),
      oneRow: desk ? null : Math.abs(mid(menu) - mid(title)) < 1 && (!chip || Math.abs(mid(chip) - mid(menu)) < 1), shut: getComputedStyle(q('#drawer')).visibility === 'hidden' }; };
  /* 「讓 AI 直接連進來」：四個選項、現在看的是哪一種、那一格的高度和它下面的東西的位置 */
  window.__ways = () => { const c = q('.ab-connect'); if (!c) return null; const tabs = all('.ab-seg [role=tab]'), vis = e => getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0, r1 = n => Math.round(n * 10) / 10;
    const shown = all('.ab-way').filter(vis), p = shown[0], ways = q('.ab-ways').getBoundingClientRect(), say = c.querySelector('.fextra').getBoundingClientRect(), note = p && p.querySelector(':scope > p');
    return { h2: c.querySelector('h2').textContent, role: q('.ab-seg').getAttribute('role'), tabs: tabs.map(b => b.textContent).join('|'), sel: tabs.filter(b => b.getAttribute('aria-selected') === 'true').map(b => b.textContent).join('|'), on: tabs.filter(b => b.classList.contains('on')).map(b => b.textContent).join('|'),
      tabstops: tabs.filter(b => b.tabIndex === 0).map(b => b.textContent).join('|'), focus: document.activeElement && document.activeElement.getAttribute('role') === 'tab' ? document.activeElement.textContent : null,
      shown: shown.length, panel: p && p.id, labelled: p && (document.getElementById(p.getAttribute('aria-labelledby')) || {}).textContent, hidden: all('.ab-way').filter(x => x.getAttribute('aria-hidden') === 'true' && !vis(x)).length,
      steps: p ? [...p.querySelectorAll('ol > li')].map(li => li.textContent) : [], nums: p ? p.querySelectorAll('ol.fsteps > li > .fn[aria-hidden="true"]').length : 0, note: note ? note.textContent : null, links: p ? [...p.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href'), a.target, a.rel].join(',')) : [],
      cmds: p ? [...p.querySelectorAll('.ab-cmds li')].map(li => li.querySelector('strong').textContent + ': ' + [...li.querySelectorAll('code')].map(x => x.textContent).join(' ⏎ ')) : [],
      waysH: r1(ways.height), each: all('.ab-way').map(x => r1(x.getBoundingClientRect().height)), fits: all('.ab-way').every(x => x.scrollHeight <= Math.ceil(x.getBoundingClientRect().height)), below: r1(ways.bottom + scrollY), sayTop: r1(say.top + scrollY), cardH: r1(c.getBoundingClientRect().height), docH: document.documentElement.scrollHeight, y: scrollY,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: [...c.querySelectorAll('*')].filter(e => vis(e) && (e.getBoundingClientRect().right > innerWidth + .5 || e.getBoundingClientRect().left < -.5)).length,
      cut: tabs.filter(b => b.scrollWidth > b.clientWidth + 1).length, segRows: new Set(tabs.map(b => Math.round(b.getBoundingClientRect().top))).size,
      extraH: [...c.querySelectorAll('.fextra h3')].map(x => x.textContent).join('|'), gem: [...c.querySelectorAll('.fextra > div:first-child li')].map(x => x.textContent), say: [...c.querySelectorAll('.fextra > div:last-child li')].map(x => x.textContent),
      docs: [...c.querySelectorAll('.flinks a')].map(a => [a.textContent, a.getAttribute('href'), a.target, a.rel].join(',')).join('|') }; };
  window.__way = async i => { all('.ab-seg [role=tab]')[i].click(); await new Promise(r => setTimeout(r, 120)); };
  /* 功能分頁：選一個（寬螢幕按分頁；手機上按那一列，在原地打開）；現在看的是哪一個、版面在哪裡 */
  window.__feat = async k => { const t = q('#ab-t-' + k); const f = q('#ab-b-' + k); if (t && t.getClientRects().length) t.click(); else if (f.getAttribute('aria-expanded') !== 'true') f.click(); await new Promise(r => setTimeout(r, 150)); };
  window.__pan = () => { const r = e => { if (!e || !e.getClientRects().length) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; };
    const vis = e => getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0, tabs = all('.btabs [role=tab]'), cells = all('.bpanels > .fsec'), shown = cells.filter(vis), p = shown[0];
    return { feat: aboutTab, sel: tabs.filter(b => b.getAttribute('aria-selected') === 'true').map(b => b.textContent).join('|'), tabstops: tabs.filter(b => b.tabIndex === 0).map(b => b.textContent).join('|'), focus: document.activeElement && document.activeElement.getAttribute('role') === 'tab' ? document.activeElement.textContent : null,
      shown: shown.map(x => x.id).join('|'), hidden: cells.filter(x => x.getAttribute('aria-hidden') === 'true' && !vis(x)).length, labelled: p ? (document.getElementById(p.getAttribute('aria-labelledby')) || {}).textContent : null, h: p ? p.querySelector('.fh').textContent : null,
      row: r(q('.btabs')), rows: new Set(tabs.filter(b => b.getClientRects().length).map(b => Math.round(b.getBoundingClientRect().top))).size, cut: tabs.filter(b => b.getClientRects().length && b.scrollWidth > b.clientWidth + 1).length,
      folds: all('.ab-fb').filter(vis).map(b => { const x = r(b); return { t: b.textContent, open: b.getAttribute('aria-expanded') === 'true', x: x[0], y: x[1], w: x[2], h: x[3], cut: b.scrollWidth > b.clientWidth + 1 }; }), box: p ? r(p) : null,
      panels: r(q('.bpanels')), cells: [...new Set(cells.map(x => String(r(x))))].length, top: r(q('#topbar')), hero: r(q('.ab-hero')), band: r(q('#main .wb')), docH: document.documentElement.scrollHeight, y: Math.round(scrollY),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: p ? [...p.querySelectorAll('*')].filter(e => vis(e) && (e.getBoundingClientRect().right > innerWidth + .5 || e.getBoundingClientRect().left < -.5)).length : -1 }; };
  /* 捲到分頁那一排（手機上是第一列）在畫面最上面（讓開黏在上面的導航列） */
  window.__toRow = async () => { const t = [...document.querySelectorAll('.btabs, .ab-fb')].find(e => e.getClientRects().length), tb = q('#topbar'), off = getComputedStyle(tb).position === 'sticky' ? tb.getBoundingClientRect().height : 0; window.scrollTo(0, Math.round(t.getBoundingClientRect().top + scrollY - off - 16)); await new Promise(r => setTimeout(r, 150)); };
  /* 風險提醒那一格：打開了沒有、按鈕上的字和位置、一句話和自我檢查的結果看不看得到 */
  window.__wb = () => { const b = q('#main .wb'), tog = b.querySelector('.wb-tog'), tr = tog.getBoundingClientRect(), shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
    return { open: b.classList.contains('open'), tog: tog.textContent, exp: tog.getAttribute('aria-expanded'), ctl: tog.getAttribute('aria-controls'), arrow: !!tog.querySelector('svg'), togR: Math.round(tr.right), togT: Math.round(tr.top - b.getBoundingClientRect().top), short: shown(b.querySelector('.wb-short')), stat: shown(b.querySelector('.wb-stat')) ? b.querySelector('.wb-stat').textContent : null,
      more: shown(b.querySelector('.wb-more')), li: [...b.querySelectorAll('.wb-more li')].filter(shown).length, check: shown(b.querySelector('.wb-check')) ? { h: b.querySelector('.wb-check h3').textContent, res: b.querySelector('.wb-check .res').textContent, cls: b.querySelector('.wb-check .res').className, again: shown(b.querySelector('.wb-check .res + p')) ? b.querySelector('.wb-check .res + p').textContent : null, btn: b.querySelector('.wb-check .btn').textContent, ref: [...b.querySelectorAll('.wb-check .ref a')].map(a => [a.textContent, a.getAttribute('href'), a.target].join(',')).join('|') } : null,
      kept: localStorage.getItem('exercise-notes-about-warn'), bandH: Math.round(b.getBoundingClientRect().height) }; };
  /* 自我檢查的視窗：題目、按了哪一個、最上面的提醒、「好了」能不能按、題目的位置 */
  window.__pq = () => { const m = [...document.querySelectorAll('#modal-root .modal')].pop(); if (!m || !m.querySelector('.pq')) return null; const w = m.querySelector('.pq-warn');
    return { title: m.querySelector('.modal-head h2').textContent, label: m.getAttribute('aria-label'), tag: (m.querySelector('.pq-tag') || {}).textContent, qs: [...m.querySelectorAll('.pq-q')].map(x => x.textContent), groups: [...m.querySelectorAll('.pq-row .seg')].map(g => g.getAttribute('role') + ':' + (document.getElementById(g.getAttribute('aria-labelledby')) || {}).textContent).length,
      pressed: [...m.querySelectorAll('.pq-row')].map(r => [...r.querySelectorAll('button')].map(b => b.getAttribute('aria-pressed') === 'true' ? b.textContent : '').join('') || '-').join(''), warn: getComputedStyle(w).visibility === 'visible' ? w.textContent : null, warnH: Math.round(w.getBoundingClientRect().height),
      rowTops: [...m.querySelectorAll('.pq-row')].map(r => Math.round(r.getBoundingClientRect().top)), done: (() => { const b = [...m.querySelectorAll('.modal-foot button')].find(x => x.textContent === '好了'); return b ? !b.disabled : null; })(), miss: m.querySelectorAll('.pq-row.miss').length, foot: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent).join('|'), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; };
  window.__ans = async (i, yes) => { const m = [...document.querySelectorAll('#modal-root .modal')].pop(); m.querySelectorAll('.pq-row')[i].querySelectorAll('button')[yes ? 0 : 1].click(); await new Promise(r => setTimeout(r, 60)); };
  /* 等捲動停下來（不是固定等幾百毫秒） */
  window.__still = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  /* 按了「複製」：等字真的交給剪貼簿、提示也出來了 */
  window.__copy = async click => { const c = window.__clip.length, t = window.__toasts.length; await click(); await __t.until(() => window.__clip.length > c && window.__toasts.length > t); };
  /* 提示收掉，截圖才乾淨：直接拿掉，不用等它自己 3.6 秒後才消失（記下來的提示文字 __toasts 不動） */
  window.__noToast = () => document.querySelectorAll('#toast-root > *').forEach(t => t.remove());
  window.__inView = sel => { const e = q(sel); if (!e) return false; const b = e.getBoundingClientRect(); return b.width > 0 && b.top >= 0 && b.bottom <= innerHeight && b.left >= 0 && b.right <= innerWidth; };
  window.__note = root => { const n = (root || document).querySelector('.sign-note'); return n ? { text: n.textContent, links: [...n.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href'), a.target, a.rel].join(',')).join('|'), small: parseFloat(getComputedStyle(n).fontSize) < parseFloat(getComputedStyle(document.body).fontSize) } : null; };
  window.__line = root => { const n = (root || document).querySelector('.risk-line'); return n ? { text: n.textContent, href: n.querySelector('a').getAttribute('href'), shown: n.getClientRects().length > 0 } : null; };
  if (!navigator.clipboard) Object.defineProperty(navigator, 'clipboard', { value: {}, configurable: true });
  window.__clip = []; navigator.clipboard.writeText = async t => { window.__clip.push(String(t)); };   // 複製出去的字記下來（不碰真的剪貼簿）
};
/* 整頁換到別的地方再回來之後，cdp.js 裝的那組小工具（__t）不在了：等網頁開好，裝回去 */
const INJ = () => { if (window.__t) return; window.__toasts = []; const t0 = window.toast; window.toast = (...a) => { window.__toasts.push(String(a[0])); return t0(...a); }; const sl = ms => new Promise(r => setTimeout(r, ms));
  window.__t = { sleep: sl, until: async (fn, ms = 4000, step = 40) => { const t0 = Date.now(); let v; for (;;) { try { v = await fn(); } catch (e) { v = undefined; } if (v || Date.now() - t0 >= ms) return v; await sl(step); } },
    frames: (n = 2) => new Promise(r => { const go = k => k ? requestAnimationFrame(() => go(k - 1)) : r(); go(n); }), find: (text, root) => [...(root || document).querySelectorAll('button, a')].filter(b => b.offsetParent !== null || b.getClientRects().length).find(b => b.textContent.trim() === text), click: async (text, root) => { const b = window.__t.find(text, root); if (!b) throw new Error('找不到按鈕：' + text); b.click(); await sl(300); },
    modal: () => { const all = document.querySelectorAll('#modal-root .modal'); return all[all.length - 1] || null; }, go: async hash => { location.hash = hash; await sl(350); }, overflow: () => document.documentElement.scrollWidth - document.documentElement.clientWidth, lastToast: () => window.__toasts[window.__toasts.length - 1] || '' }; };
/* 按了登入之後：等舊的那一頁離開（按之前在舊的那一頁記了 __stay），新的那一頁回到 / 而且開好了 */
const landed = async p => { for (let i = 0; i < 300; i++) { if (await p.ev(() => !window.__stay && location.pathname === '/' && typeof S !== 'undefined' && !!document.querySelector('#main > *') && !!document.querySelector('#menu-btn svg')).catch(() => false)) break; await sleep(50); } };
/* 換了視窗大小之後：等網頁真的是那個寬度，而且版面連續兩個畫面都沒變（resize 之後的 fitPanels、重畫都做完了），最多等 2 秒 */
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, (document.querySelector('#main') || document.body).getBoundingClientRect().height].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);
const b64u = s => Buffer.from(s).toString('base64url');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
(async () => {
  // ---------- 假的 Google：授權那一頁直接答應，換身分的時候給那個人 ----------
  const G = { who: { sub: 'g-an', email: 'an@example.com', name: '小安' }, auths: [] };
  const google = http.createServer((req, res) => {
    const u = new URL(req.url, 'http://x');
    if (req.method === 'GET' && u.pathname === '/auth') { const q = u.searchParams; G.auths.push(Object.fromEntries(q)); const to = new URL(q.get('redirect_uri')); to.searchParams.set('state', q.get('state')); to.searchParams.set('code', b64u(JSON.stringify({ nonce: q.get('nonce'), who: G.who }))); res.writeHead(302, { location: to.href }); res.end(); return; }
    if (req.method === 'POST' && u.pathname === '/token') { let b = ''; req.on('data', c => b += c); req.on('end', () => { const p = new URLSearchParams(b), { nonce, who } = JSON.parse(Buffer.from(p.get('code'), 'base64url').toString('utf8'));
      const claims = { iss: 'https://accounts.google.com', aud: p.get('client_id'), exp: Math.floor(Date.now() / 1000) + 600, nonce, email_verified: true, sub: who.sub, email: who.email, name: who.name };
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ id_token: `${b64u('{"alg":"none"}')}.${b64u(JSON.stringify(claims))}.x`, access_token: 'x', token_type: 'Bearer', expires_in: 600 })); }); return; }
    res.writeHead(404); res.end();
  });
  await new Promise(r => google.listen(0, '127.0.0.1', r));
  const GURL = `http://127.0.0.1:${google.address().port}`;
  const be = await backend(PORT, { site: DEPLOY, env: { GOOGLE_CLIENT_ID: 'test-client.apps.example', GOOGLE_CLIENT_SECRET: 'test-secret', GOOGLE_AUTH_URL: GURL + '/auth', GOOGLE_TOKEN_URL: GURL + '/token' } });
  const help = async p => { await p.ev(INJ); await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };
  const first = p => p.ev(() => ({ ...window.__first }));
  const ab = p => p.ev(() => __ab());
  const TWO = '用 Google 帳號登入|先不登入，直接用', LTWO = '用 Google 帳號登入|先試試看', ONE = '重新看新手教學', FOOT = '隱私權政策,/privacy?lang=zh,_blank,noopener|服務條款,/terms?lang=zh,_blank,noopener';
  // 照左側欄的順序（D42 A）
  const NINE = '照課表訓練|排課表|動作影片|紀錄|其他運動|家人與教室|匯入紀錄|連接 AI|指令列|資料與隱私', SIXF = '照課表訓練|排課表|動作影片|紀錄|其他運動|匯入紀錄|資料與隱私';
  const FEATS = [['train', '照課表訓練', '照課表訓練'], ['plans', '排課表', '排課表'], ['library', '動作影片', '動作影片'], ['records', '紀錄', '紀錄'], ['activities', '其他運動', '跑步、單車、游泳'],
    ['rooms', '家人與教室', '家人與教室'], ['import', '匯入紀錄', '匯入以前的紀錄'], ['connect', '連接 AI', '連接 AI 應用程式'], ['cli', '指令列', '指令列工具'], ['data', '資料與隱私', '資料與隱私']];
  const SHORT = 'AI 排的課表可能有錯，也可能不適合你；運動中不舒服，馬上停下來。';
  const PQ = ['醫生說過你有心臟方面的問題或高血壓嗎？', '休息、做家事或運動時，胸口會痛嗎？', '過去一年，曾經因為頭暈而跌倒或昏倒嗎？', '有醫生診斷過的其他慢性病嗎？', '目前有在吃治療慢性病的藥嗎？', '骨頭、關節或肌肉有問題，活動會讓它更糟嗎？', '醫生說過你只能在醫療人員看著的時候運動嗎？'];
  const REF = 'PAR-Q+ 運動前自我檢查問卷（官方表格）,https://eparmedx.com/,_blank|美國運動醫學會運動前健康篩檢（2015）,https://doi.org/10.1249/MSS.0000000000000664,_blank';

  // =====================================================================
  // A　後端自己放網頁（正式的樣子），第一次來、沒有登入
  // =====================================================================
  const A = await open(be.url + '/', 'aboutA', { pre: PRE, plans: 0 });
  await help(A);
  let f = await first(A), a = await ab(A), r;
  check('A1 first visit, nobody signed in: the very first thing painted at / is the home page for visitors (landing) and it never changes afterwards (no flash of the training page); the address stays the home address and the account button says "sign in"',
    eq(f.views, ['landing']) && a.view === 'landing' && f.acts.length === 1 && f.acts[0] === LTWO && /^(#\/?)?$/.test(a.hash) && a.state === 'out' && a.ok && a.chip === '登入' && a.intro === true && a.skip === false && f.meAtPaint > 0, { f, a });
  await A.ev(async () => { await __t.go('#/about'); await __t.until(() => document.querySelector('.sign-dlg')); }); a = await ab(A);   // 以下是說明頁
  let sg = await A.ev(() => { const m = document.querySelector('.sign-dlg'); return { n: document.querySelectorAll('#modal-root .modal').length, title: m.querySelector('.modal-head h2').textContent, label: m.getAttribute('aria-label'), btns: [...m.querySelectorAll('.sign-acts .btn')].map(b => b.textContent).join('|'),
    widths: [...new Set([...m.querySelectorAll('.sign-acts .btn')].map(b => Math.round(b.getBoundingClientRect().width)))].length, note: __note(m), hero: [...document.querySelectorAll('.ab-hero .btn, .ab-hero .sign-note')].length }; });
  check('A6a signed out, the first time "說明" opens on this visit a sign-in window pops up over it: "sign in with Google" and "use it without signing in" (same width, one above the other) and the small line (risk notice, privacy policy, terms); the page itself has no sign-in buttons (the one at the top right is enough)',
    sg.n === 1 && sg.title === '登入 ' + NAME && sg.label === sg.title && sg.btns === TWO && sg.widths === 1 && sg.note && sg.note.text === NOTE && sg.note.links === '風險提醒,#/about,,|' + FOOT && sg.hero === 0, sg);
  await A.shot(path.join(OUT, 'about-sign-1728.png'));
  await A.ev(async () => { document.querySelector('.sign-dlg .modal-x').click(); await __t.sleep(100); await __t.go('#/stats'); await __t.go('#/about'); await __t.sleep(150); }); a = await ab(A);
  check('A6b closed with ✕, it does not pop up again on this visit (coming back to "說明" shows the page alone)', !(await A.ev(() => !!__t.modal())) && a.acts === '', a.acts);
  check('A2 the page title and the brand in the nav are the new name (the brand leads to the landing page); "說明" shows the name as its heading and one sentence saying what it is', a.title === NAME && a.brand === NAME && a.brandHref === '#/welcome' && a.h1 === NAME && /居家運動的筆記本/.test(a.lead) && a.lead.length < 40, { t: a.title, b: a.brand, h1: a.h1, lead: a.lead });
  let pn = await A.ev(() => __pan());
  check('A3 ten feature tabs in the order of the left nav as one tab list, the first one chosen and the only tab stop; one panel is shown (its heading named by the tab), the other nine are hidden (also from screen readers) and all ten sit in the same cell',
    a.feats === NINE && pn.feat === 'train' && pn.sel === '照課表訓練' && pn.tabstops === '照課表訓練' && pn.shown === 'ab-f-train' && pn.hidden === 9 && pn.labelled === '照課表訓練' && pn.h === '照課表訓練' && pn.cells === 1 && await A.ev(() => document.querySelector('.btabs').getAttribute('role')) === 'tablist', { feats: a.feats, pn });
  check('A4 the "連接 AI" panel shows this site\'s connector address (origin + /mcp)', a.direct === '連接 AI 應用程式' && a.addr === be.url + '/mcp', { d: a.direct, addr: a.addr });
  let wb = await A.ev(() => __wb());
  check('A5a on this page the risk notice starts folded into one line (heading, short sentence, self-check result, "展開") so the feature box gets the room', !wb.open && wb.exp === 'false' && wb.tog === '展開' && wb.short && wb.stat === '自我檢查：還沒做' && !wb.more && wb.kept === null, wb);
  await A.ev(async () => { document.querySelector('#main .wb-tog').click(); await __t.sleep(150); }); wb = await A.ev(() => __wb());
  check('A5 the risk notice is one block in warning colours with a border, an icon and a heading (not colour alone); "展開" opens it with the four sentences on the left and, on the right, the pre-exercise self-check (not done yet on this device, a button to start it, the two references in a new tab)',
    a.risk && a.risk.h === '風險提醒' && a.risk.icon && eq(a.risk.li, RISKS) && a.risk.bg === 'rgb(255, 241, 227)' && a.risk.border === '2px' && a.risk.short === SHORT && wb.open && wb.exp === 'true' && wb.tog === '收起' && wb.arrow && wb.ctl === 'ab-wb-more' && wb.more && wb.li === 4 && !wb.short && wb.stat === null &&
    wb.check && wb.check.h === '運動前自我檢查' && wb.check.res === '還沒做過' && wb.check.again === null && wb.check.btn === '開始檢查' && wb.check.ref === REF, { risk: a.risk, wb });
  const inn = await A.ev(() => [...document.querySelectorAll('#ab-f-data .flinks a:not([target])')].map(x => x.textContent + '→' + x.getAttribute('href')).join('|'));
  check('A6 the "資料與隱私" panel links the privacy policy and the terms (new tab, noopener), and before them "資料與備份" of the settings', a.foot === FOOT && inn === '資料與備份→#/settings', { foot: a.foot, inn });
  check('A7 the nav has one more item "說明", last before settings, highlighted here; on the landing page (first screen) no item is highlighted', a.tabs === '訓練計劃|課表|動作影片|紀錄|遊戲|商店|社群|說明|設定' && f.tabs === a.tabs && a.on === '說明' && f.on === undefined, { tabs: a.tabs, on: a.on, f });
  // 版面：三種寬度
  let lay = await A.ev(() => ({ ...__lay(), name: __inView('#main h1'), lead: __inView('.about .ab-hero p'),  risk: __inView('#main .wb'), tabs9: __inView('.btabs'), order: [...document.querySelectorAll('.about > *')].map(e => ['ab-hero', 'wb', 'btabs', 'bpanels'].find(c => e.classList.contains(c)) || e.className).join('|') }));
  check('A8 1728×1000: no sideways scrolling; the brand is on one line inside the left nav, beside ☰; the name, the sentence, the open risk notice and the row of feature tabs are all on the first screen without scrolling',
    lay.over === 0 && lay.brandFit && lay.oneLine && lay.brandIn && lay.name && lay.lead && lay.risk && lay.tabs9 && lay.chipFit && lay.rows === 9 && lay.order === 'ab-hero|wb|btabs|bpanels', lay);
  await A.shot(path.join(OUT, 'about-out-1728.png'));
  await A.size(1280, 800); lay = await A.ev(() => __lay());
  check('A9 1280: no sideways scrolling; the brand is on one line inside the left nav', lay.over === 0 && lay.brandFit && lay.oneLine && lay.brandIn && lay.chipFit, lay);
  await A.shot(path.join(OUT, 'about-out-1280.png'));
  await A.size(390, 844); lay = await A.ev(() => __lay());
  check('A10 390: no sideways scrolling; the top bar is one row 52px high: ☰ at the left, the page name in the middle, the sign-in button whole at the right; the brand and the tabs are in the menu, which is shut, with nothing cut',
    lay.over === 0 && lay.barH === 52 && lay.oneRow && lay.menu[0] <= 8 && Math.abs(lay.titleMid) <= 1 && lay.chipFit && lay.chipIn && lay.shut && lay.brandFit && lay.oneLine && lay.tabsFit && lay.rows === 9, lay);
  await A.shot(path.join(OUT, 'about-out-390.png'));
  await A.ev(async () => { window.scrollTo(0, 99999); await __t.sleep(200); }); await A.shot(path.join(OUT, 'about-out-390-bottom.png'));
  // 字放到最大（設定裡的「特大」）
  const big = []; await A.ev(() => { S.settings.fontScale = 'xl'; applySettings(); window.scrollTo(0, 0); });
  for (const [w, hh] of [[390, 844], [1280, 800], [1728, 1000]]) { await A.size(w, hh); big.push({ ...(await A.ev(() => __lay())), pan: await A.ev(() => ({ over: __pan().over, cut: __pan().cut })) }); }
  await A.ev(() => { S.settings.fontScale = 'l'; applySettings(); });
  check('A10b with the largest text size the brand still fits at the three widths (one line beside ☰ in the left nav, one line in the phone menu), the phone bar is still one row (18px text: 59px), nothing scrolls sideways and no tab or feature tab label is cut',
    big.every(l => l.over === 0 && l.brandFit && l.oneLine && l.chipIn && l.chipFit && l.tabsFit && l.pan.over === 0 && l.pan.cut === 0) && big[0].barH === 59 && big[0].oneRow && big[1].brandIn && big[2].brandIn && big[1].brand[0] + big[1].brand[2] <= big[1].main[0] && big[2].brand[0] + big[2].brand[2] <= big[2].main[0], big);
  await A.size(1728, 1000); await A.ev(() => window.scrollTo(0, 0));

  // ---------- 風險提醒：收起來、再打開；這台裝置記得 ----------
  const w0 = await A.ev(() => __wb()), row0 = await A.ev(() => __pan().row);
  await A.ev(async () => { document.querySelector('#main .wb-tog').click(); await __t.sleep(150); });
  const w1 = await A.ev(() => __wb()), row1 = await A.ev(() => __pan().row);
  check('W1 "收起" folds the notice into one line: the risk heading, the short sentence and the self-check result, with "展開" in the very same place as "收起" was (the button says which way it goes, aria-expanded follows); the tab row only moves up by what was folded away',
    !w1.open && w1.tog === '展開' && w1.exp === 'false' && w1.arrow && w1.short && w1.stat === '自我檢查：還沒做' && !w1.more && w1.togR === w0.togR && w1.togT === w0.togT && w0.kept === 'open' && w1.kept === 'closed' && row1[1] === row0[1] - (w0.bandH - w1.bandH) && row1[0] === row0[0], { w0, w1, row0, row1 });
  await A.shot(path.join(OUT, 'about-closed-out-1728.png'));
  await A.reload('#/about'); await help(A); const w2 = await A.ev(() => __wb()); f = await first(A);
  check('W2 the device remembers it: opening "說明" again the notice is folded from the first paint', !w2.open && w2.tog === '展開' && w2.short && eq(f.views, ['about']), { w2, f });
  r = await A.ev(async () => { const m0 = document.querySelector('.sign-dlg'); if (m0) m0.querySelector('.modal-x').click(); document.querySelector('#acct-d').click(); await __t.sleep(100); document.querySelector('.sign-dlg .sign-note a[href="#/about"]').click(); await __t.sleep(150);
    const ms = [...document.querySelectorAll('#modal-root .modal')], out = { n: ms.length, risk: [...ms.pop().querySelectorAll('.ab-risk li')].map(x => x.textContent), hash: location.hash, wb: __wb().open }; while (__t.modal()) { __t.modal().querySelector('.modal-x').click(); await __t.sleep(60); } return out; });
  check('W2b "登入" at the top right opens the same sign-in window; the "風險提醒" link in its small line shows the risk notice on top of it (no page change)', r.n === 2 && eq(r.risk, RISKS) && r.hash === '#/about' && !r.wb, r);
  for (const [w, hh] of [[1280, 800], [390, 844]]) { await A.size(w, hh); const x = await A.ev(() => __wb()); check(`W3 ${w}: folded, the line still holds the heading, the short sentence, the result and "展開"; nothing scrolls sideways`, !x.open && x.short && x.stat === '自我檢查：還沒做' && x.tog === '展開' && await A.ev(() => __t.overflow()) === 0, x); await A.shot(path.join(OUT, `about-closed-out-${w}.png`)); }
  await A.size(1728, 1000);
  await A.ev(async () => { document.querySelector('#main .wb-tog').click(); await __t.sleep(150); }); const w4 = await A.ev(() => __wb());
  await A.reload('#/about'); await help(A); const w5 = await A.ev(() => __wb()); await A.ev(async () => { await __t.until(() => document.querySelector('.sign-dlg')); __t.modal().querySelector('.modal-x').click(); });
  check('W4 "展開" opens it again with the four sentences and the self-check; the device remembers that too, so the next visit shows it open', w4.open && w4.tog === '收起' && w4.more && w4.li === 4 && w4.kept === 'open' && w5.open, { w4, w5 });

  // ---------- 運動前自我檢查：七題，「是」只提醒、不擋；答案只在這台裝置 ----------
  await A.ev(async () => { await __t.click('開始檢查', document.querySelector('.wb-check')); await __t.sleep(150); });
  let pq = await A.ev(() => __pq());
  check('S1 "開始檢查" opens the self-check dialog: "開始前，先看看身體狀況" with the small "可略過" tag, the seven yes/no questions in order (each pair a group named by its question), nothing answered, no warning shown (its place is kept), "好了" can be pressed from the start (it is not grey) and no question is marked yet, "略過" beside it',
    pq && pq.title === '開始前，先看看身體狀況可略過' && pq.label === '開始前，先看看身體狀況' && pq.tag === '可略過' && eq(pq.qs, PQ) && pq.groups === 7 && pq.pressed === '-------' && pq.warn === null && pq.warnH > 20 && pq.done === true && pq.miss === 0 && pq.foot === '略過|好了' && pq.over === 0, pq);
  await A.shot(path.join(OUT, 'about-check-1728.png'));
  const tops0 = pq.rowTops; await A.ev(() => __ans(0, true)); pq = await A.ev(() => __pq());
  check('S2 answering "是" to the first question shows at the top "有一題答「是」：開始運動前，先問過醫師。" — the questions do not move down (that place was already kept)', pq.warn === '有一題答「是」：開始運動前，先問過醫師。' && pq.pressed === '是------' && eq(pq.rowTops, tops0) && pq.miss === 0, { pq, tops0 });
  // 還沒答完就按「好了」：不存、不關，沒答的六題框起來，跳到第一題沒答的（原本「好了」是灰的，新手測試裡有人按了三次沒反應就放棄）
  const early = await A.ev(async () => { const go = __t.modal().querySelector('.pq-done'), w0 = go.getBoundingClientRect().width; await __t.click('好了', __t.modal()); await __t.sleep(150); const m = __t.modal(), rows = [...m.querySelectorAll('.pq-row')], a = document.activeElement, r = a && a.closest('.pq-row'), box = rows[1].getBoundingClientRect(), mb = m.getBoundingClientRect();
    return { open: !!m.querySelector('.pq'), btn: go.textContent, dw: Math.round(go.getBoundingClientRect().width - w0), miss: rows.map(x => x.classList.contains('miss') ? 'x' : '-').join(''), focus: r ? rows.indexOf(r) + ':' + a.textContent : null, seen: box.top >= mb.top && box.bottom <= mb.bottom, outline: getComputedStyle(rows[1].querySelector('.seg')).outlineStyle, clean: getComputedStyle(rows[0].querySelector('.seg')).outlineStyle, kv: (await DB.get('kv', 'selfCheck').catch(() => 'err')) || null }; });
  check('S2b pressing "好了" before every question is answered saves nothing and keeps the dialog open: the six unanswered questions are outlined, the first of them gets the focus, in view, and the button says how many are left without changing its width', early.open && early.btn === '還有 6 題' && early.dw === 0 && early.miss === '-xxxxxx' && early.focus === '1:是' && early.seen && early.outline === 'solid' && early.clean === 'none' && early.kv === null, early);
  await A.ev(async () => { await __ans(2, true); for (const i of [1, 3, 4, 5, 6]) await __ans(i, false); }); pq = await A.ev(() => __pq());
  check('S3 two "是" say so ("有兩題…"); with all seven answered nothing is outlined any more and "好了" goes through — a "是" never blocks', pq.warn === '有兩題答「是」：開始運動前，先問過醫師。' && pq.pressed === '是否是否否否否' && pq.done === true && pq.miss === 0, pq);
  await A.shot(path.join(OUT, 'about-check-yes-1728.png'));
  await A.ev(async () => { await __t.click('好了', __t.modal()); await __t.sleep(200); });
  const today = await A.ev(() => { const d = new Date(); return `${d.getMonth() + 1} 月 ${d.getDate()} 日：`; });
  let sc = await A.ev(async () => ({ wb: __wb(), modal: !!__t.modal(), ls: Object.keys(localStorage).filter(k => k.startsWith('exercise-notes-self-check')), kv: await DB.get('kv', 'selfCheck').catch(() => 'err'), inSettings: JSON.stringify(S.settings).includes('ans'), inBackup: JSON.stringify(backupData()).includes('"ans"'), ymd: ymd() }));
  check('S4 "好了" closes it and the right-hand box says the result with the date ("先問過醫師，再開始"), "身體狀況變了，再做一次。" and "再做一次"; only the result and the date are kept ({ at, kind }, never which question was answered "yes"), with this copy of the data (signed out: this browser only), not in localStorage, not in the settings and not in a backup',
    !sc.modal && sc.wb.check.res === today + '先問過醫師，再開始' && /\bsee\b/.test(sc.wb.check.cls) && sc.wb.check.again === '身體狀況變了，再做一次。' && sc.wb.check.btn === '再做一次' && sc.kv && eq(sc.kv, { at: sc.ymd, kind: 'see' }) && eq(sc.ls, []) && !sc.inSettings && !sc.inBackup, sc);
  await A.shot(path.join(OUT, 'about-check-result-1728.png'));
  await A.ev(async () => { await __t.click('再做一次', document.querySelector('.wb-check')); await __t.sleep(150); }); pq = await A.ev(() => __pq());
  await A.ev(async () => { await __ans(0, false); await __t.click('略過', __t.modal()); await __t.sleep(150); }); sc = await A.ev(() => ({ wb: __wb(), modal: !!__t.modal() }));
  check('S5 "再做一次" starts from blank (nothing pressed, no warning, nothing outlined); "略過" leaves the earlier result as it was', pq.pressed === '-------' && pq.warn === null && pq.miss === 0 && !sc.modal && sc.wb.check.res === today + '先問過醫師，再開始', { pq, wb: sc.wb.check });
  await A.ev(async () => { await __t.click('再做一次', document.querySelector('.wb-check')); for (let i = 0; i < 7; i++) await __ans(i, false); await __t.click('好了', __t.modal()); await __t.sleep(150); document.querySelector('#main .wb-tog').click(); await __t.sleep(150); });
  sc = await A.ev(() => __wb());
  check('S6 all "否" → "可以開始，從輕的開始"; folded, the line shows "自我檢查：可以開始"', sc.stat === '自我檢查：可以開始' && !sc.open, sc);
  await A.ev(async () => { document.querySelector('#main .wb-tog').click(); await __t.sleep(150); }); sc = await A.ev(() => __wb());
  check('S6b …and open, the box says it with the date', sc.check.res === today + '可以開始，從輕的開始' && /\bok\b/.test(sc.check.cls) && sc.check.btn === '再做一次', sc.check);
  await A.ev(() => window.scrollTo(0, 0)); await A.shot(path.join(OUT, 'about-open-ok-1728.png'));
  const mb = await A.ev(async () => { const two = [...document.querySelectorAll('#main .wb-more .wb-check')], b = two[1], a = two[0].getBoundingClientRect(), r = b && b.getBoundingClientRect(); if (!b) return { n: two.length };
    const o = { n: two.length, txt: [...b.children].map(x => x.textContent).join('|'), below: r.top >= a.bottom && Math.abs(r.left - a.left) < 1 && Math.abs(r.width - a.width) < 1 }; b.querySelector('.btn').click(); await __t.sleep(200); o.title = __t.modal() && __t.modal().querySelector('.modal-head h2').textContent; __t.modal().querySelector('.modal-x').click(); await __t.sleep(100); return o; });
  check('S7 under the self-check, the same width, is the body check: what it is, whether it was done, and a button that opens it (testers looking for it came here first)', mb.n === 2 && mb.txt === '身體檢定|五個動作，大約 5 分鐘|還沒做|開始' && mb.below && mb.title === '身體檢定', mb);

  // ---------- 功能分頁：換哪一個，分頁那一排、下面那一格和整頁的長度都不動 ----------
  const stable = [];
  for (const [w, hh] of [[1728, 1000], [1280, 800]]) {
    await A.size(w, hh); await A.ev(async () => { await __feat('train'); await __toRow(); }); const row = [];
    for (const [k, t, hd] of FEATS) { const x = await A.ev(async k => { await __feat(k); return __pan(); }, k); row.push({ k, t, hd, x }); await A.shot(path.join(OUT, `about-tab-${k}-${w}.png`)); }
    const g = row[0].x; stable.push({ w, ok: row.every(({ k, t, hd, x }) => x.feat === k && x.shown === 'ab-f-' + k && x.hidden === 9 && x.h === hd && x.sel === t && x.tabstops === t && x.labelled === t && !x.folds.length),
      same: row.every(({ x }) => eq(x.row, g.row) && eq(x.panels, g.panels) && eq(x.top, g.top) && eq(x.hero, g.hero) && x.docH === g.docH && x.y === g.y && x.cells === 1),
      over: row.map(r => r.x.over), out: row.map(r => r.x.out), cut: g.cut, rows: g.rows, tabs: !!g.row, bad: row.filter(({ k, t, hd, x }) => !(x.feat === k && x.shown === 'ab-f-' + k)).map(r => r.k) });
  }
  check('T1 1728: the ten tabs on one row; choosing each one shows just its panel (heading named by the tab, it alone is the tab stop) and the tab row, the panel area and the length of the page stay exactly where they were, the page does not scroll by itself; nothing scrolls sideways or sticks out',
    stable[0].ok && stable[0].same && stable[0].rows === 1 && stable[0].cut === 0 && stable[0].tabs && stable[0].over.every(x => x === 0) && stable[0].out.every(x => x === 0), stable[0]);
  check('T2 1280: the same, the tabs in two rows (five and five), nothing cut', stable[1].ok && stable[1].same && stable[1].rows === 2 && stable[1].cut === 0 && stable[1].over.every(x => x === 0) && stable[1].out.every(x => x === 0), stable[1]);
  // 手機：每個功能一列，按了在原地打開
  await A.size(390, 844); await A.ev(async () => { await __t.go('#/stats'); await __t.go('#/about'); await __t.sleep(100); });
  r = await A.ev(() => __pan());
  check('T3 390: instead of the tab row there are ten rows in the order of the left nav, one right under the other, the same width, at least 44px high and nothing cut; coming from the menu they are all folded and no panel shows',
    r.row === null && r.folds.map(f => f.t).join('|') === NINE && r.folds.every((f, i, z) => !f.open && !f.cut && f.h >= 44 && f.w === z[0].w && f.x === z[0].x && (!i || Math.abs(f.y - z[i - 1].y - z[i - 1].h) <= 1)) && r.shown === '' && r.over === 0, r);
  await A.shot(path.join(OUT, 'about-list-390.png'));
  const opened = []; for (const [k, t, hd] of FEATS) { opened.push({ t, hd, k, x: await A.ev(async k => { document.querySelector('#ab-b-' + k).click(); await __t.sleep(200); const p = __pan(), b = document.querySelector('#ab-b-' + k).getBoundingClientRect(), tb = document.querySelector('#topbar').getBoundingClientRect(); return { ...p, seen: b.top >= tb.bottom - 1 && b.bottom <= innerHeight, focusable: document.querySelector('#ab-b-' + k).tabIndex }; }, k) }); await A.shot(path.join(OUT, `about-tab-${k}-390.png`)); }
  check('T4 390: pressing a row opens that feature right under it (one open at a time, the row says so to screen readers) and the row stays in view; nothing scrolls sideways or sticks out',
    opened.every(({ k, t, hd, x }) => { const f = x.folds.find(z => z.t === t); return x.feat === k && x.shown === 'ab-f-' + k && x.h === hd && x.folds.filter(z => z.open).map(z => z.t).join() === t && Math.abs(x.box[1] - f.y - f.h) <= 1 && x.seen && x.over === 0 && x.out === 0; }), opened.map(({ t, x }) => [t, x.shown, x.seen, x.over, x.out, x.box, x.folds.filter(z => z.open).map(z => [z.t, z.y, z.h])]));
  const kd = async (k, vk, text) => { for (const type of ['keyDown', 'keyUp']) await A.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(text && type === 'keyDown' ? { text } : {}) }); await sleep(150); };
  r = await A.ev(async () => { document.querySelector('#ab-b-data').click(); await __t.sleep(150); const p = __pan(); document.querySelector('#ab-b-library').focus(); return { shown: p.shown, open: p.folds.filter(z => z.open).length }; });
  await kd('Enter', 13, '\r'); const en = await A.ev(() => ({ p: __pan().folds.filter(z => z.open).map(z => z.t).join(), focus: document.activeElement.id }));
  check('T5 pressing the open row folds it again (nothing left open); with a keyboard Enter opens the row that has the focus, and the focus stays on it', r.shown === '' && r.open === 0 && en.p === '動作影片' && en.focus === 'ab-b-library', { r, en });
  r = await A.ev(async () => { await __t.go('#/stats'); await __t.go('#/about'); await __t.sleep(100); const a = __pan().folds.filter(z => z.open).length; document.querySelector('#ab-b-plans').click(); await __t.sleep(100); route(); await __t.sleep(100); return { a, b: __pan().folds.filter(z => z.open).map(z => z.t).join() }; });
  check('T6 coming back from another page the rows are folded again; the page drawn anew while you are on it keeps the one you opened', r.a === 0 && r.b === '排課表', r);
  await A.size(1728, 1000); await A.ev(async () => { await __feat('train'); window.scrollTo(0, 0); document.querySelector('#ab-t-train').focus(); });
  const tk = []; for (const [k, vk] of [['ArrowRight', 39], ['ArrowRight', 39], ['End', 35], ['ArrowRight', 39], ['ArrowLeft', 37], ['Home', 36]]) { await kd(k, vk); tk.push(await A.ev(() => { const p = __pan(); return [p.sel, p.focus, p.tabstops, p.shown].join(','); })); }
  const wantK = [['排課表', 'plans'], ['動作影片', 'library'], ['資料與隱私', 'data'], ['照課表訓練', 'train'], ['資料與隱私', 'data'], ['照課表訓練', 'train']].map(([n, k]) => [n, n, n, 'ab-f-' + k].join(','));
  check('T7 arrow keys (real key presses) move between the feature tabs (wrapping round; Home and End jump to the ends): the tab, the focus and the panel move together', eq(tk, wantK), tk);
  r = await A.ev(async () => { await __feat('records'); await __t.go('#/plans'); await __t.go('#/about'); const k = aboutTab, p = __pan(); await __feat('train'); return [k, p.shown, p.sel].join(','); });
  check('T8 the chosen feature is kept while the site stays open: leave the page and come back, it is still that one', r === 'records,ab-f-records,紀錄', r);

  r = await A.ev(async () => { await __feat('rooms'); const p = document.querySelector('#ab-f-rooms'), d = ICONS.family; const out = { line: p.querySelector('.fline').textContent, fam: p.querySelector('.ffam') && p.querySelector('.ffam').textContent, steps: [...p.querySelectorAll('ol.fsteps > li')].map(li => li.textContent.replace(/^\d+/, '')), icons: [...p.querySelectorAll('svg path'), ...document.querySelectorAll('#ab-t-rooms svg path, #ab-b-rooms > svg path')].every(x => x.getAttribute('d') === d),
    famLink: [...document.querySelectorAll('#main .about a[href="#/family"]')].length, list: /家人名單|名單/.test(document.querySelector('#main .about').textContent) }; await __feat('train'); document.querySelector('.wb-check button').click(); await __t.sleep(150); out.pq = /家人|名單/.test(__t.modal().textContent); while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.sleep(100); return out; });
  check('R1 "家人與教室": how a classroom works today (open one, invite by email and share the invitation, the other person signs in and joins, the coach decides who sees whom) and one line for family ("家人之間互相看得到彼此的進度。") without saying how to add family; the people icon as in the mockup; nothing on the page or in the self-check points to the family page or a family list',
    eq(r.steps, ['在「社群」的「教室」按「＋ 開一個教室」，寫名稱和對方的 email，再按「分享邀請」用 LINE 或電子郵件傳給對方', '對方用自己的 Google 帳號登入，在「社群」按「加入」', '教練看得到每個人的進度，可以指派課表；同學之間看不看得到，教練在「設定」選「大家互相看得到進度」或「只有教練看得到進度」']) && r.line === '開一個教室，邀請一起運動的人。' && r.fam === '家人之間互相看得到彼此的進度。' && r.icons && r.famLink === 0 && !r.list && !r.pq, r);
  // ---------- 示範影片：五段先只放第一個畫面，按了才載入；靜音、在頁面裡播 ----------
  const VIDS = { train: 'train', plans: 'import', import: 'activities', records: 'records', connect: 'connect' };
  r = await A.ev(() => [...document.querySelectorAll('.bpanels > .fsec')].map(p => { const v = p.querySelector('.fmedia video'), s = v && v.querySelector('source'), pl = p.querySelector('.fplay');
    return { k: p.dataset.feat, v: v ? { poster: v.getAttribute('poster'), pre: v.getAttribute('preload'), muted: v.muted && v.hasAttribute('muted'), inline: v.hasAttribute('playsinline'), auto: v.autoplay || v.hasAttribute('autoplay'), controls: v.controls, src: s && s.getAttribute('src'), type: s && s.type, label: v.getAttribute('aria-label'), net: v.networkState, play: pl && pl.getAttribute('aria-label') } : null, icon: !!p.querySelector('.fmedia.noclip svg') }; }));
  check('V1 five panels carry a demo clip (train, plans, import, records, connect): only its first picture is shown at first (poster, preload none, nothing loaded yet), muted, played inside the page, never on its own, no controls until pressed, with a named play button; the other five (exercises, other sports, family and classes, command line, data and privacy) show a line icon instead',
    r.length === 10 && r.every(x => VIDS[x.k] ? x.v && x.v.poster === `示範/${VIDS[x.k]}.jpg` && x.v.src === `示範/${VIDS[x.k]}.mp4` && x.v.type === 'video/mp4' && x.v.pre === 'none' && x.v.muted && x.v.inline && !x.v.auto && !x.v.controls && x.v.net !== 2 && /^示範影片：/.test(x.v.label) && /^播放示範影片：/.test(x.v.play) && !x.icon : !x.v && x.icon), r);
  r = await A.ev(async () => { const out = []; for (const k of ['train', 'import', 'activities', 'records', 'connect']) for (const ext of ['jpg', 'mp4']) { const x = await fetch(`示範/${k}.${ext}`); const b = await x.arrayBuffer(); out.push([k + '.' + ext, x.status, (x.headers.get('content-type') || '').split(';')[0], b.byteLength > 10000].join(',')); } return out; });
  check('V2 the ten files are on the site (posters as JPEG, clips as MP4)', r.every(x => /,200,(image\/jpeg|video\/mp4),true$/.test(x) && (x.includes('.jpg,200,image/jpeg') || x.includes('.mp4,200,video/mp4'))), r);
  r = await A.ev(async () => { await __feat('train'); const p = document.querySelector('#ab-f-train'), v = p.querySelector('video'), b = p.querySelector('.fplay'); b.click(); await __t.sleep(400);
    const on = { hid: b.hidden, controls: v.controls, muted: v.muted, src: decodeURI(v.currentSrc || '') }; await __feat('records'); await __t.sleep(100); const off = { paused: v.paused }; await __feat('train'); return { on, off }; });
  check('V3 pressing play loads that clip and plays it in the page (controls appear, still muted, the round button goes away); choosing another tab pauses it', r.on.hid && r.on.controls && r.on.muted && /示範\/train\.mp4$/.test(r.on.src) && r.off.paused, r);

  // 兩顆按鈕做的是真的事（在「排課表」那一格）
  r = await A.ev(async () => { await __feat('plans'); await __t.click('複製提示詞', document.querySelector('#ab-f-plans')); await __t.sleep(300); return { clip: window.__clip.slice(), same: window.__clip[0] === buildPrompt(), toast: __t.lastToast(), modals: document.querySelectorAll('#modal-root .modal').length, btns: [...document.querySelectorAll('#ab-f-plans .flinks button')].map(b => b.textContent).join('|') }; });
  check('A11 the "排課表" panel has "copy the prompt" and "import a plan"; copying hands the clipboard the same text the prompt dialog builds and says so with the usual toast (no dialog opens)',
    r.btns === '複製提示詞|貼上課表' && r.clip.length === 1 && r.same && r.clip[0].includes(`會直接匯入「${NAME}」網頁`) && !r.clip[0].includes('運動筆記') && r.toast === '整份提示詞已經複製了，可以貼給 AI' && r.modals === 0, { n: r.clip.length, same: r.same, toast: r.toast, btns: r.btns, head: (r.clip[0] || '').slice(0, 200) });
  check('A12 the prompt now asks for exactly one sentence after the code block reminding that the plan is AI-made, may be wrong or unsuitable, and to ask a doctor, physiotherapist or qualified coach first; nothing else besides',
    /放在 ```json 程式碼區塊裡；程式碼區塊後面只加一句話，提醒我這份課表是 AI 產生的，可能有錯、也可能不適合我，開始之前要先請教醫師、物理治療師或合格的教練。除此之外不要有其他文字。/.test(r.clip[0] || ''), (r.clip[0] || '').slice(0, 220));
  r = await A.ev(async () => { await __feat('connect'); await __t.click('複製網址', document.querySelector('#ab-f-connect')); await __t.sleep(200); return { clip: window.__clip.slice(-1)[0], toast: __t.lastToast() }; });
  check('A13 "copy the address" copies the connector address', r.clip === be.url + '/mcp' && r.toast === '網址已經複製了', r);
  await A.ev(() => __noToast());   // 提示收掉，截圖才乾淨

  // ---------- 連接 AI：四種做法 ----------
  const ADDR = be.url + '/mcp', WAYS = ['gemini', 'claude', 'chatgpt', 'cli'];
  const STEPS = {
    gemini: [['打開 gemini.google.com/customize/connectors，按「+ Custom」', '貼上上面的網址，按「Next」', '登入後按「允許」，再按「Connect」'], ['gemini.google.com/customize/connectors,https://gemini.google.com/customize/connectors,_blank,noopener']],
    claude: [['打開 claude.ai，進「Customize」→「Connectors」，按「+ Add」→「Add custom connector」', '貼上上面的網址，按「Continue」；Sign-in method 選「OAuth」，按「Add」', '登入後按「允許」；聊天時在輸入框左下的「+」→「Connectors」把它打開'], ['claude.ai,https://claude.ai,_blank,noopener']],
    chatgpt: [['打開 chatgpt.com/plugins（Business、Enterprise、Edu 方案），按「+」→「Add custom MCP server」', '取一個名稱，Server URL 貼上上面的網址，驗證選「OAuth」', '勾「I understand and want to continue」，按「Create as a plugin」，登入後按「允許」'], ['chatgpt.com/plugins,https://chatgpt.com/plugins,_blank,noopener']],
  };
  let wy = await A.ev(async () => { await __feat('connect'); return __ways(); });
  check('A24 "連接 AI": four choices Gemini | Claude | ChatGPT | 指令列 as a tab list, Gemini selected first; one panel is shown (the other three are hidden, also from screen readers) with Gemini\'s three numbered steps and the link to its connectors page (new tab, noopener)',
    wy.h2 === '連接 AI 應用程式' && wy.role === 'tablist' && wy.tabs === 'Gemini|Claude|ChatGPT|指令列' && wy.sel === 'Gemini' && wy.on === 'Gemini' && wy.tabstops === 'Gemini' && wy.shown === 1 && wy.hidden === 3 && wy.panel === 'ab-way-gemini' && wy.labelled === 'Gemini' && eq(wy.steps, STEPS.gemini[0]) && wy.nums === 3 && wy.note === null && eq(wy.links, STEPS.gemini[1]), wy);
  const seen = {};
  for (const [i, k] of WAYS.entries()) seen[k] = await A.ev(async i => { await __way(i); return __ways(); }, i);
  check('A25 Claude and ChatGPT: their own three steps (button names in English as the apps show them); 指令列: the commands for Codex, Claude Code and Gemini CLI, each built from this site\'s connector address',
    ['claude', 'chatgpt'].every(k => seen[k].panel === 'ab-way-' + k && seen[k].shown === 1 && seen[k].hidden === 3 && eq(seen[k].steps, STEPS[k][0]) && eq(seen[k].links, STEPS[k][1])) && seen.claude.sel === 'Claude' && seen.chatgpt.sel === 'ChatGPT' && seen.cli.sel === '指令列' && seen.cli.panel === 'ab-way-cli' && seen.cli.steps.length === 0 &&
    eq(seen.cli.cmds, [`Codex: codex mcp add home-gym --url ${ADDR} ⏎ codex mcp login home-gym`, `Claude Code: claude mcp add --transport http home-gym ${ADDR}`, `Gemini CLI: gemini mcp add --transport http home-gym ${ADDR}`]), { claude: seen.claude.steps, chatgpt: seen.chatgpt.steps, cli: seen.cli.cmds });
  // 三種寬度：換哪一種，那一格都一樣高，下面的東西不動；沒有橫向捲動
  const fixed = [];
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, hh); await steady(A, w); const row = [];
    if (w === 390) await A.ev(async () => { const b = document.querySelector('#ab-b-connect'); if (b.getAttribute('aria-expanded') !== 'true') b.click(); await __still(); });   // 手機：先打開「連接 AI」那一列
    for (const [i, k] of WAYS.entries()) { row.push(await A.ev(async i => { await __way(i); const c = document.querySelector('.ab-connect'); window.scrollTo(0, c.getBoundingClientRect().top + scrollY - (innerWidth < 900 ? document.querySelector('#topbar').getBoundingClientRect().height + 8 : 16)); await __still(); return __ways(); }, i)); await A.shot(path.join(OUT, `about-connect-${k}-${w}.png`)); }
    const g = row[0]; fixed.push({ w, same: row.every(x => x.waysH === g.waysH && x.below === g.below && x.sayTop === g.sayTop && x.cardH === g.cardH && x.docH === g.docH && x.y === g.y), tallest: row.every(x => x.fits && x.each.every(e => e === x.waysH)), over: row.map(x => x.over), out: row.map(x => x.out), cut: row.map(x => x.cut), segRows: g.segRows, waysH: g.waysH, sayTop: g.sayTop, docH: g.docH });
  }
  check('A26 at 1728, 1280 and 390, switching between the four choices: the panel keeps one height (that of the tallest choice, nothing in any of them is cut), what is below it and the length of the page stay exactly where they were, the page does not scroll by itself, nothing scrolls sideways or sticks out, the four labels are whole (one row on the wide screens, two rows of two on the phone)',
    fixed.every(f => f.same && f.tallest && f.over.every(x => x === 0) && f.out.every(x => x === 0) && f.cut.every(x => x === 0)) && fixed[0].segRows === 1 && fixed[1].segRows === 1 && fixed[2].segRows === 2, fixed);
  // 網址很長的時候（正式的網址比測試的長）：指令那一格不會變高，頁面也不會被撐寬
  r = await A.ev(async () => { await __way(3); const b = __ways(), codes = [...document.querySelectorAll('.ab-cmd-lines code')], old = codes.map(c => c.textContent); codes.forEach(c => { c.textContent = c.textContent.replace(/https?:\/\/[^/]+/, 'https://home-gym.a-rather-long-subdomain-name.example.com'); }); await __t.frames(2);
    const a2 = __ways(), scroll = codes.filter(c => c.scrollWidth > c.clientWidth + 1).length, lines = codes.every(c => c.getBoundingClientRect().height < 40); codes.forEach((c, i) => { c.textContent = old[i]; }); await __way(0); return { b: [b.waysH, b.docH, b.over], a2: [a2.waysH, a2.docH, a2.over, a2.out], scroll, lines }; });
  check('A26b 390, with an address as long as a real one: each command stays on one line inside its own box (the box scrolls, the page does not), so the panel is no taller and nothing is pushed', r.a2[0] === r.b[0] && r.a2[1] === r.b[1] && r.a2[2] === 0 && r.a2[3] === 0 && r.scroll >= 3 && r.lines, r);
  await A.size(1728, 1000); await steady(A, 1728);
  // 方向鍵（真的按鍵）：左右上下換選項，到底會繞回來；Home、End 到頭尾。只有選到的那一個在 Tab 的順序裡
  const key = async (k, vk) => { await kd(k, vk); return A.ev(() => { const x = __ways(); return [x.sel, x.focus, x.tabstops, x.shown, x.panel, x.y].join(','); }); };
  await A.ev(async () => { await __way(0); document.querySelector('.ab-seg [role=tab]').focus(); }); const y0 = await A.ev(() => scrollY), keys = [];
  for (const [k, vk] of [['ArrowRight', 39], ['ArrowRight', 39], ['End', 35], ['ArrowRight', 39], ['ArrowLeft', 37], ['Home', 36], ['ArrowDown', 40], ['ArrowUp', 38]]) keys.push(await key(k, vk));
  const want = [['Claude', 'claude'], ['ChatGPT', 'chatgpt'], ['指令列', 'cli'], ['Gemini', 'gemini'], ['指令列', 'cli'], ['Gemini', 'gemini'], ['Claude', 'claude'], ['Gemini', 'gemini']].map(([n, id]) => [n, n, n, 1, 'ab-way-' + id, y0].join(','));
  check('A27 arrow keys move between the choices (right/down next, left/up previous, wrapping round; Home and End jump to the ends): the choice, the keyboard focus and the panel move together, only the chosen one is a tab stop, the page does not scroll, and the feature tabs above are not affected', eq(keys, want) && await A.ev(() => aboutTab) === 'connect', { keys, y0 });
  // 指令的「複製」
  r = await A.ev(async () => { await __way(3); const b = [...document.querySelectorAll('.ab-cmds li button')]; const n0 = window.__clip.length; await __copy(() => b[0].click()); const one = window.__clip.slice(n0); await __copy(() => b[2].click());
    const out = { labels: b.map(x => x.textContent + '/' + x.getAttribute('aria-label')).join('|'), one, two: window.__clip.slice(-1)[0], toast: __t.lastToast() }; await __way(0); return out; });
  check('A28 each command has its own "copy" button (named for screen readers): Codex copies its two lines, Gemini CLI its one, with the usual toast',
    r.labels === '複製/複製 Codex 的指令|複製/複製 Claude Code 的指令|複製/複製 Gemini CLI 的指令' && eq(r.one, [`codex mcp add home-gym --url ${ADDR}\ncodex mcp login home-gym`]) && r.two === `gemini mcp add --transport http home-gym ${ADDR}` && r.toast === '指令已經複製了', r);
  wy = await A.ev(() => __ways());
  check('A29 under it, across the panel: "Gemini 要這樣用" (three notes) and "連上之後可以這樣說" (three example sentences); a link to the connector documentation (/docs, new tab)',
    wy.extraH === 'Gemini 要這樣用|連上之後可以這樣說' && eq(wy.gem, ['每一則要它讀寫資料的訊息，開頭先打「@HomeGym家裡健身」', '每個功能第一次用會問一次，按「允許」', '它說做不到、或回答怪怪的，再說一次就好']) &&
    eq(wy.say, ['「幫我排下週的課表」', '「上週二和週五的訓練我都做了，幫我記起來」', '「看一下我今天的訓練，幫我寫心得」']) && wy.docs === '連接器說明文件,/docs?lang=zh,_blank,noopener', { h: wy.extraH, gem: wy.gem, say: wy.say, docs: wy.docs });
  r = await A.ev(async () => { await __way(2); await __t.go('#/plans'); await __t.go('#/about'); const back = [aboutTab, __ways().sel, __ways().panel].join(','); await __way(0); window.scrollTo(0, 0); return back; });
  check('A30 the choice is kept while the site stays open: leave the page and come back, the same feature and the same AI are still chosen', r === 'connect,ChatGPT,ab-way-chatgpt', r);
  await A.ev(() => __noToast());   // 提示收掉，截圖才乾淨（以前等滿 3.6 秒）
  r = await A.ev(async () => { await __feat('plans'); await __t.click('貼上課表', document.querySelector('#ab-f-plans')); const m = __t.modal(); const ta = m.querySelector('textarea'); ta.value = '打到一半的內容';
    const out = { title: m.querySelector('h2, .modal-title, header').textContent.trim(), ta: !!ta, line: __line(m), n: document.querySelectorAll('#modal-root .modal').length }; return out; });
  check('A14 "import a plan" opens the existing import dialog; under the text box is the one-line warning with a link to #/about', /貼上課表/.test(r.title) && r.ta && r.n === 1 && r.line && r.line.text === LINE && r.line.href === '#/about' && r.line.shown, r);
  await A.shot(path.join(OUT, 'about-dialog-1728.png'));
  r = await A.ev(async () => { __t.modal().querySelector('.risk-line a').click(); await __t.until(() => document.querySelectorAll('#modal-root .modal').length === 2); await __t.frames(2); const ms = [...document.querySelectorAll('#modal-root .modal')], top = ms[ms.length - 1];
    return { n: ms.length, hash: location.hash, li: [...top.querySelectorAll('.ab-risk li')].map(x => x.textContent), btn: [...top.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean).join('|'), kept: ms[0].querySelector('textarea').value }; });
  check('A15 pressing that link inside the dialog shows the risk notice on top of it — the dialog and what was typed in it stay', r.n === 2 && r.hash === '#/about' && eq(r.li, RISKS) && /知道了/.test(r.btn) && r.kept === '打到一半的內容', r);
  await A.shot(path.join(OUT, 'about-risk-modal-1728.png'));
  // AI 的回覆前後各有一句話（提示詞現在要 AI 在最後加一句提醒），貼進去照樣匯得進來
  r = await A.ev(async () => { await __t.click('知道了'); const m = __t.modal(), ta = m.querySelector('textarea'), plan = samplePlan(); plan.title = '貼回來的課表';
    ta.value = '好的，這是幫你排的課表：\n\n```json\n' + JSON.stringify(plan, null, 2) + '\n```\n\n提醒：這份課表是 AI 產生的，可能有錯、也可能不適合你，開始之前請先請教醫師、物理治療師或合格的教練。';
    ta.dispatchEvent(new Event('input', { bubbles: true })); await __t.until(() => m.querySelector('.msg-ok, .msg-err'), 2000); const ok = (m.querySelector('.msg-ok') || {}).textContent || '', err = (m.querySelector('.msg-err') || {}).textContent || ''; const n0 = S.plans.size;
    const old = document.querySelector('#main > *'); await __t.click('匯入', m); await __t.until(() => /^#\/plan\//.test(location.hash) && !document.querySelector('#modal-root .modal') && document.querySelector('#main > *') !== old); await __t.frames(2);   // 匯入之後換到新的課表
    return { left: document.querySelectorAll('#modal-root .modal').length, ok, err, added: S.plans.size - n0, title: [...S.plans.values()].map(p => p.title).join('|'), hash: location.hash, h1: (document.querySelector('#main h1') || {}).textContent }; });
  check('A16 a reply with a sentence before the code block and the reminder sentence after it passes the check and is imported (lands on the new plan)', /讀到了「貼回來的課表」/.test(r.ok) && !r.err && r.added === 1 && r.title === '貼回來的課表' && /^#\/plan\//.test(r.hash) && r.left === 0, r);
  r = await A.ev(() => { const plan = samplePlan(), j = JSON.stringify(plan, null, 2), tail = '\n\n提醒：這份課表是 AI 產生的，可能有錯或不適合你，開始之前請先請教醫師、物理治療師或合格的教練。', same = t => JSON.stringify(extractJson(t)) === JSON.stringify(plan);
    let none = null; try { extractJson('這是一份課表，但是我忘了附上內容。'); } catch (e) { none = e.message; }
    return { fenceTail: same('```json\n' + j + '\n```' + tail), leadFenceTail: same('以下是課表。\n```json\n' + j + '\n```' + tail), plainFence: same('以下是課表。\n```\n' + j + '\n```' + tail), noFence: same('以下是課表：\n' + j + tail), bare: same(j), none }; });
  check('A17 the page\'s extractJson reads the plan out of: code block + trailing sentence; leading sentence + code block + trailing sentence; an unlabelled code block; no code block at all with sentences around it; and still refuses text with no JSON',
    r.fenceTail && r.leadFenceTail && r.plainFence && r.noFence && r.bare && /找不到 JSON/.test(r.none || ''), r);

  // 回到首頁：沒登入、也還沒按過「先試試看」→ 還是介紹頁；按了之後就是訓練計劃，重開也是
  r = await A.ev(async () => { await __t.go('#/'); const a1 = __ab(); await __t.click('先試試看'); await __t.until(() => __ab().view === 'home'); await __t.until(() => __t.find('之後再說')); const tw = tour && tour.step; __t.find('之後再說').click(); await __t.frames(2); return { a1: { view: a1.view, acts: a1.acts }, a2: __ab(), kv: await DB.get('kv', 'aboutSkip'), y: scrollY, tw, after: !!tour }; });
  check('A18 back at the home address the landing page is there again (still signed out); its "先試試看" switches to the training page on the spot, the device remembers it, and the tutorial starts with its welcome ("之後再說" closes it)',
    r.a1.view === 'landing' && r.a1.acts === LTWO && r.tw === 'welcome' && !r.after && r.a2.view === 'home' && r.a2.hash === '#/' && r.a2.on === '訓練計劃' && r.kv === true && r.a2.skip === true && r.a2.state === 'out', r);
  await A.reload(''); await help(A); f = await first(A); a = await ab(A);
  check('A19 opening the site again on that device goes straight to the training page — the intro is not painted at any moment, and the first paint does not wait for the server', eq(f.views, ['home']) && a.view === 'home' && a.state === 'out' && eq(f.acts, []), { f, a: { view: a.view, state: a.state } });
  r = await A.ev(async () => { await __t.click('說明'); await __t.sleep(100); const a1 = __ab(), m1 = !!__t.modal(); document.querySelector('#acct-d').click(); await __t.sleep(100); const a2 = __ab(); __t.modal().querySelector('.modal-x').click(); await __t.sleep(60); return { a1, m1, a2 }; });
  check('A20 "說明" in the nav opens the intro any time (highlighted, same content); on a device that already chose "先不登入" no window pops up, and "登入" at the top right offers just "sign in with Google"',
    r.a1.view === 'about' && r.a1.hash === '#/about' && r.a1.on === '說明' && r.a1.acts === '' && !r.m1 && r.a1.addr === be.url + '/mcp' && r.a1.foot === FOOT && r.a2.acts === '用 Google 帳號登入', { a1: { v: r.a1.view, h: r.a1.hash, on: r.a1.on, acts: r.a1.acts }, m1: r.m1, a2: r.a2.acts });

  // 別的地方的那一行
  r = await A.ev(async () => { await __t.go('#/settings'); await __t.sec('acct'); const card = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2') && c.querySelector('h2').textContent === '帳號'); const row = card.querySelector('.sign-note').closest('.set-line');
    card.scrollIntoView({ block: 'center' }); await __still(); return { note: __note(card), btn: !!__t.find('用 Google 帳號登入', row), status: row.querySelector('[role=status]').textContent, over: __t.overflow() }; });
  check('A21 settings, account card (signed out): beside the sign-in button, one small line "by signing in you have read the risk notice, the privacy policy and the terms" with the three links (#/about; /privacy and /terms in a new tab)',
    r.note && r.note.text === NOTE && r.note.links === '風險提醒,#/about,,|' + FOOT && r.note.small && r.btn && r.status === '還沒登入' && r.over === 0, r);
  await A.shot(path.join(OUT, 'about-settings-1728.png'));
  await A.size(390, 844); await steady(A, 390); r = await A.ev(async () => { const n = document.querySelector('.sign-note'); n.scrollIntoView({ block: 'center' }); await __still(); return { over: __t.overflow(), inside: n.getBoundingClientRect().right <= innerWidth && n.getBoundingClientRect().left >= 0 }; });
  check('A21b the same card at 390: the line wraps inside the card, no sideways scrolling', r.over === 0 && r.inside, r);
  await A.shot(path.join(OUT, 'about-settings-390.png')); await A.size(1728, 1000); await steady(A, 1728);
  r = await A.ev(async () => { const out = {}; for (const [k, hsh] of [['rooms', '#/rooms'], ['connect', '#/connect?' + new URLSearchParams({ req: 'hgq_' + 'Ab1_-'.repeat(8), app: 'Claude', host: 'claude.ai' })], ['cli', '#/cli?port=51234&state=' + 'ab'.repeat(16)]]) { await __t.go(hsh); const box = document.querySelector('#main .empty'); out[k] = box ? { h: box.querySelector('h2').textContent, btn: !!__t.find('用 Google 帳號登入', box), note: __note(box), order: box.querySelector('.sign-note').compareDocumentPosition(box.querySelector('button')) & Node.DOCUMENT_POSITION_PRECEDING ? 'below' : 'above' } : null; } return out; });
  check('A22 every screen that asks to sign in first (classrooms, connecting an AI app, the command-line tool) has the same line under its button',
    ['rooms', 'connect', 'cli'].every(k => r[k] && r[k].h === '還沒登入' && r[k].btn && r[k].note && r[k].note.text === NOTE && r[k].note.links === '風險提醒,#/about,,|' + FOOT && r[k].order === 'below'), r);
  await A.ev(() => __t.go('#/rooms')); await A.shot(path.join(OUT, 'about-gate-1728.png'));
  r = await A.ev(async () => { await __t.go('#/plans'); await __t.click('＋ 新增課表'); await __t.click('貼上我的課表'); const imp = __line(__t.modal()), t1 = __t.modal().textContent.includes('貼上課表');
    while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2);
    await __t.click('＋ 新增課表'); await __t.click('自己電腦上的 AI'); const m = __t.modal(), ai = __line(m), t2 = m.textContent.includes('請 AI 排課表'), go = !!__t.find('開始排課表', m); return { imp, t1, ai, t2, go }; });
  check('A23 the two dialogs where an AI plan comes in — "import a plan" (paste) and "ask the local AI" — each carry the one-line warning linking to #/about', r.t1 && r.imp && r.imp.text === LINE && r.imp.href === '#/about' && r.t2 && r.ai && r.ai.text === LINE && r.ai.href === '#/about' && r.ai.shown && r.go, r);
  await A.ev(async () => { __t.modal().querySelector('.risk-line').scrollIntoView({ block: 'center' }); await __still(); }); await A.shot(path.join(OUT, 'about-ai-dialog-1728.png'));
  await A.ev(async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2); });

  // =====================================================================
  // B　另一台裝置：從第一個畫面的說明按登入 → 回來是平常的訓練計劃
  // =====================================================================
  const B = await open(be.url + '/', 'aboutB', { pre: PRE, plans: 0 });
  await help(B); a = await ab(B);
  const auths0 = G.auths.length;
  await B.ev(() => { window.__stay = 1; __t.find('用 Google 帳號登入', document.querySelector('.lcta')).click(); });
  await landed(B); await help(B); f = await first(B); const b1 = await ab(B);   // 等同步做完才看第一次畫了什麼：之後有沒有又換掉也看得到
  check('B1 "sign in with Google" at the bottom of the landing page goes to Google and comes back to / signed in: what is painted is the training page and only that — the landing page does not appear and vanish',
    a.view === 'landing' && G.auths.length === auths0 + 1 && eq(f.views, ['home']) && eq(f.acts, []) && f.meAtPaint > 0 && b1.view === 'home' && /^(#\/?)?$/.test(b1.hash) && b1.state === 'in' && b1.uid === 'g-an' && b1.chip === '小安' && b1.intro === false, { before: a.view, f, b1: { view: b1.view, hash: b1.hash, state: b1.state, chip: b1.chip } });
  await B.reload(''); f = await first(B); await help(B); a = await ab(B);
  check('B2 a signed-in person opening the site: the training page from the first paint, no intro at any moment, and the first paint does not wait for the server', eq(f.views, ['home']) && eq(f.acts, []) && a.view === 'home' && a.state === 'in', { f, a: { view: a.view, state: a.state } });
  r = await B.ev(async () => { await __t.click('說明'); const a1 = __ab(), note = !!document.querySelector('#main .sign-note'), hero = document.querySelectorAll('.ab-hero > *').length; await __feat('connect'); const w = __ways(); await __feat('train'); await __t.click('看今天的訓練', document.querySelector('#ab-f-train')); return { a1, note, hero, w, a2: __ab() }; });
  check('B3 signed in, "說明" shows the same page without the sign-in buttons and their line (only "重新看新手教學" beside the name); the nine features, the connector address and the two links are still there, and "看今天的訓練" in the first panel goes home',
    r.a1.view === 'about' && r.a1.on === '說明' && r.a1.acts === ONE && !r.note && r.hero === 2 && r.a1.foot === FOOT && r.a1.addr === be.url + '/mcp' && eq(r.a1.risk.li, RISKS) && r.a1.tabs === '訓練計劃|課表|動作影片|紀錄|遊戲|商店|社群|說明|設定' && r.a1.feats === NINE && r.a2.view === 'home' && r.a2.hash === '#/' &&
    r.a1.direct === '連接 AI 應用程式' && r.w.tabs === 'Gemini|Claude|ChatGPT|指令列' && r.w.sel === 'Gemini' && r.w.shown === 1 && r.w.say.length === 3, { a1: { acts: r.a1.acts, foot: r.a1.foot, tabs: r.a1.tabs, feats: r.a1.feats, direct: r.a1.direct }, hero: r.hero, w: { tabs: r.w.tabs, sel: r.w.sel }, a2: r.a2.view });
  r = await B.ev(async () => { await __t.go('#/about'); const calls = [], real = window.startTour; window.startTour = (...a) => calls.push(a.join(',') || 'all'); route(); await __t.sleep(150); const b = __t.find('重新看新手教學'), h1 = document.querySelector('#main h1').getBoundingClientRect(), br = b && b.getBoundingClientRect();
    b && b.click(); await __feat('import'); const lk = __t.find('在新手教學裡做一次'); lk && lk.click(); const out = { btn: !!b, icon: !!(b && b.querySelector('svg')), side: !!br && br.left > h1.right && br.top < h1.bottom + 60, link: !!lk, calls: calls.slice() };
    window.startTour = real; route(); await __t.sleep(150); await __feat('train'); return out; });
  check('B3b the page has "重新看新手教學" (with its icon) beside the name and "在新手教學裡做一次" in the import panel, and they start the tour (the whole tour / its import step)',
    r.btn && r.icon && r.side && r.link && eq(r.calls, ['all', 'import']), r);
  // ---------- 「?」（D42 A）：每一頁右上角、新增／匯入課表的視窗標題旁邊；按了到說明頁的那個功能 ----------
  await B.size(1728, 1000);
  const QH = () => { const vis = e => !!e && e.getClientRects().length > 0, r = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }, d = document.querySelector('#qhelp-d'), m = document.querySelector('#qhelp-m'), lang = [...document.querySelectorAll('#lang-d, #lang-m')].find(vis), acct = [...document.querySelectorAll('.acct')].find(vis);
    const on = [d, m].find(vis); return { d: vis(d), m: vis(m), feat: on ? on.dataset.feat : null, text: on ? on.textContent : null, label: on ? on.getAttribute('aria-label') : null, at: on ? r(on) : null, lang: lang ? r(lang) : null, acct: acct ? r(acct) : null }; };
  const QGO = async () => { const on = [...document.querySelectorAll('#qhelp-d, #qhelp-m, .modal .qhelp')].filter(e => e.getClientRects().length).pop(); on.click(); await __t.until(() => location.hash === '#/about' && document.querySelector('#main .about')); await __t.sleep(150);
    const hit = document.querySelector('#main .ab-hit'), p = __pan(); return { hash: location.hash, feat: aboutTab, shown: p.shown, modals: document.querySelectorAll('#modal-root .modal').length, hit: hit ? hit.querySelector('strong').textContent : null }; };
  r = await B.ev(async QH => { const qh = eval(QH); const out = {}; for (const [k, hsh] of [['stats', '#/stats'], ['plans', '#/plans'], ['library', '#/library'], ['home', '#/'], ['settings', '#/settings'], ['rooms', '#/rooms'], ['about', '#/about']]) { await __t.go(hsh); await __t.sleep(60); out[k] = qh(); } return out; }, '(' + QH + ')');
  check('Q1 1728: every page but "說明" has a round "?" (named "說明") at the top right, just left of the language button and as tall as it, pointing at its own feature (records → 紀錄, plans → 排課表, exercises → 動作影片, training → 照課表訓練, settings → 資料與隱私, classes → 家人與教室); none on "說明" itself',
    ['stats', 'plans', 'library', 'home', 'settings', 'rooms'].every(k => r[k].d && !r[k].m && r[k].text === '?' && r[k].label === '說明' && r[k].at[0] + r[k].at[2] < r[k].lang[0] && r[k].at[0] + r[k].at[2] > r[k].lang[0] - 20 && Math.abs(r[k].at[3] - r[k].lang[3]) <= 1 && Math.abs((r[k].at[1] + r[k].at[3] / 2) - (r[k].lang[1] + r[k].lang[3] / 2)) <= 1)
    && r.stats.feat === 'records' && r.plans.feat === 'plans' && r.library.feat === 'library' && r.home.feat === 'train' && r.settings.feat === 'data' && r.rooms.feat === 'rooms' && !r.about.d && !r.about.m, r);
  await B.ev(() => __t.go('#/stats')); await B.shot(path.join(OUT, 'qhelp-records-1728.png'));
  r = await B.ev(eval('(async () => (' + QGO + ')())'));
  check('Q2 pressing it on "紀錄" opens "說明" on the "紀錄" feature', r.hash === '#/about' && r.feat === 'records' && r.shown === 'ab-f-records' && !r.hit, r);
  r = await B.ev(async () => { await __t.go('#/plans'); openAddPlan(); await __t.sleep(150); const m = __t.modal(), q = m.querySelector('.modal-head .qhelp'), h2 = m.querySelector('.modal-head h2'), a = q.getBoundingClientRect(), b = h2.getBoundingClientRect(); return { title: h2.textContent, q: !!q, beside: a.left > b.right && a.left - b.right < 16 && Math.abs((a.top + a.bottom) / 2 - (b.top + b.bottom) / 2) <= 2, x: m.querySelector('.modal-x').getBoundingClientRect().left > a.right + 40 }; });
  await B.shot(path.join(OUT, 'qhelp-addplan-1728.png'));
  let r2 = await B.ev(eval('(async () => (' + QGO + ')())'));
  check('Q3 "新增課表" has "?" right beside its title (the title itself unchanged, ✕ stays at the far right); it closes the window and opens "說明" on "排課表"', r.q && r.title === '新增課表' && r.beside && r.x && r2.feat === 'plans' && r2.shown === 'ab-f-plans' && r2.modals === 0 && !r2.hit, { r, r2 });
  r = await B.ev(async () => { await __t.go('#/plans'); openImportDialog(); await __t.sleep(150); return { title: __t.modal().querySelector('.modal-head h2').textContent, q: !!__t.modal().querySelector('.modal-head .qhelp') }; });
  await B.shot(path.join(OUT, 'qhelp-import-1728.png'));
  r2 = await B.ev(eval('(async () => (' + QGO + ')())'));
  check('Q4 "貼上課表" has "?" beside its title too; it opens "排課表" with the "貼上我的課表" row lit up', r.q && r.title === '貼上課表' && r2.feat === 'plans' && r2.modals === 0 && r2.hit === '貼上我的課表', { r, r2 });
  await B.shot(path.join(OUT, 'qhelp-arrive-1728.png'));
  await B.size(390, 844);
  r = await B.ev(async QH => { const qh = eval(QH); await __t.go('#/library'); await __t.sleep(100); return qh(); }, '(' + QH + ')');
  check('Q5 390: "?" sits in the top bar just left of the account button (the desktop one is not shown); it points at "動作影片"', r.m && !r.d && r.feat === 'library' && r.at[0] + r.at[2] <= r.acct[0] && r.at[0] + r.at[2] > r.acct[0] - 16 && Math.abs((r.at[1] + r.at[3] / 2) - (r.acct[1] + r.acct[3] / 2)) <= 1, r);
  await B.shot(path.join(OUT, 'qhelp-library-390.png'));
  r = await B.ev(eval('(async () => (' + QGO + ')())'));
  const q6 = await B.ev(() => { const b = document.querySelector('#ab-b-library').getBoundingClientRect(); return { open: __pan().folds.filter(z => z.open).map(z => z.t).join(), top: Math.round(b.top - document.querySelector('#topbar').getBoundingClientRect().bottom), end: scrollY + innerHeight >= document.documentElement.scrollHeight - 1 }; });
  check('Q6 …and opens "說明" with "動作影片" already open, its row right under the top bar (or as high as the page can go)', r.feat === 'library' && r.shown === 'ab-f-library' && q6.open === '動作影片' && q6.top >= 0 && (q6.top <= 24 || q6.end), { r, q6 });
  await B.shot(path.join(OUT, 'about-library-390.png'));
  // 白色那一格一直到畫面下緣，整頁不捲，只有那一格裡面捲（手機不這樣：格子裡再捲一層，看不出下面還有）
  const fill = [];
  for (const [w, hh] of [[1728, 1000], [1280, 800]]) {
    await B.size(w, hh);
    fill.push(await B.ev(async w => { localStorage.setItem('exercise-notes-about-warn', 'closed'); await __t.go('#/stats'); await __t.go('#/about'); await __feat('connect'); await __t.sleep(100); const p = document.querySelector('#ab-f-connect'), b = p.getBoundingClientRect(), y0 = scrollY; p.scrollTop = 300; await __t.sleep(60);
      return { w, docH: document.documentElement.scrollHeight, vh: innerHeight, bottom: Math.round(b.bottom), scrolls: p.scrollHeight > p.clientHeight, inner: p.scrollTop, y: scrollY - y0, over: __t.overflow() }; }, w));
    await B.ev(() => { document.querySelector('#ab-f-connect').scrollTop = 0; }); await B.shot(path.join(OUT, `about-fill-${w}.png`));
  }
  await B.size(390, 844);
  r = await B.ev(async () => { await __t.go('#/stats'); await __t.go('#/about'); await __t.sleep(100); const a = { docH: document.documentElement.scrollHeight, vh: innerHeight }; await __feat('connect'); const p = document.querySelector('#ab-f-connect'); return { a, inner: p.scrollHeight - p.clientHeight, docH: document.documentElement.scrollHeight, over: __t.overflow() }; });
  check('Q8 390 (risk notice folded): all ten rows fit on one screen; an open feature is as long as it needs to be and the page scrolls, nothing scrolls inside it', r.a.docH <= r.a.vh && r.inner <= 1 && r.docH > r.a.vh && r.over === 0, r);
  check('Q7 at 1728 and 1280 (risk notice folded) the page itself does not scroll: the feature box reaches down to just above the bottom of the window and a long feature ("連接 AI") scrolls inside the box',
    fill.every(x => x.docH <= x.vh && x.bottom <= x.vh && x.bottom >= x.vh - 40 && x.scrolls && x.inner > 0 && x.y === 0 && x.over === 0), fill);
  await B.size(1728, 1000); await B.ev(async () => { localStorage.setItem('exercise-notes-about-warn', 'open'); await __feat('train'); await __t.go('#/'); });
  await B.ev(() => __t.go('#/about'));
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await B.size(w, hh); await B.ev(async () => { await __feat('train'); window.scrollTo(0, 0); localStorage.setItem('exercise-notes-about-warn', 'open'); route(); await __t.sleep(200); }); await B.shot(path.join(OUT, `about-in-open-${w}.png`));
    await B.ev(async () => { document.querySelector('#main .wb-tog').click(); await __t.sleep(150); }); await B.shot(path.join(OUT, `about-in-closed-${w}.png`));
    await B.ev(async () => { document.querySelector('#main .wb-tog').click(); await __t.sleep(100); await __t.click('開始檢查', document.querySelector('.wb-check')); await __ans(0, true); await __t.sleep(100); }); await B.shot(path.join(OUT, `about-in-check-${w}.png`));
    await B.ev(async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.sleep(100); });
  }
  await B.size(1728, 1000); await B.ev(() => window.scrollTo(0, 0));
  await B.size(390, 844); lay = await B.ev(() => __lay());
  check('B4 390, the person who manages the family list (sees every tab, nine of them): the bar is still one row (☰, page name, the round initial), the nine tabs are in the menu with nothing cut, no sideways scrolling', lay.rows === 9 && lay.tabsFit && lay.over === 0 && lay.chipFit && lay.chipIn && lay.barH === 52 && lay.oneRow && lay.shut && Math.abs(lay.titleMid) <= 1, lay);
  await B.shot(path.join(OUT, 'about-in-390.png')); await B.size(1728, 1000); await steady(B, 1728);
  await B.reload('#/about'); f = await first(B); await help(B);
  check('B5 a signed-in person reloading on "說明": the two signed-out buttons never show, not even for a moment (only "重新看新手教學")', eq(f.views, ['about']) && eq(f.acts, [ONE]), f);
  // 登出：在說明頁上，按鈕換成兩顆；在訓練計劃上，畫面不動，之後再回首頁才是說明
  r = await B.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); const a1 = __ab(); await __signIn('g-an', 'an@example.com', '小安'); const a2 = __ab(); await __t.go('#/'); const a3 = __ab(); await cloud.fb.signOut(cloud.auth); await __settle(); const a4 = __ab(); await __t.go('#/plans'); await __t.go('#/'); const a5 = __ab();
    await __signIn('g-an', 'an@example.com', '小安'); const a6 = __ab(); return { a1: a1.acts, a2: a2.acts, a3: a3.view, a4: [a4.view, a4.state, a4.chip], a5: [a5.view, a5.acts], a6: [a6.view, a6.state, a6.intro] }; });
  check('B6 signing out while reading "說明" brings the two signed-out buttons beside the name (and they go again on signing in); signing out on the training page leaves that page alone — the landing page only comes when the home address is opened again; signing in while it is up replaces it with the training page',
    r.a1 === TWO && r.a2 === ONE && r.a3 === 'home' && eq(r.a4, ['home', 'out', '登入']) && eq(r.a5, ['landing', LTWO]) && eq(r.a6, ['home', 'in', false]), r);
  // 自我檢查每個帳號分開記：同一個瀏覽器換帳號，不會沿用前一個帳號的結果；沒登入的是另外一份
  r = await B.ev(async () => {
    const KEYS = () => Object.keys(localStorage).filter(k => k.startsWith('exercise-notes-self-check')).sort();
    const res = async () => { await __t.go('#/about'); localStorage.setItem('exercise-notes-about-warn', 'open'); route(); await __t.quiet(); const x = __wb(); return x.check ? x.check.res + '|' + x.check.btn : null; };
    KEYS().forEach(k => localStorage.removeItem(k));
    const me = cloudMe(), a0 = await res();
    await __t.click('開始檢查', document.querySelector('.wb-check')); for (let i = 0; i < 7; i++) await __ans(i, false); await __t.click('好了', __t.modal()); await __t.quiet();
    const a1 = await res(), k1 = KEYS(), kv1 = await DB.get('kv', 'selfCheck'); await __settle();
    await cloud.fb.signOut(cloud.auth); await __settle(); const a2 = await res();
    await __signIn('g-bo', 'bo@example.com', '小博'); const other = cloudMe(), a3 = await res();
    await cloud.fb.signOut(cloud.auth); await __settle(); await __signIn('g-an', 'an@example.com', '小安'); const a4 = await res();
    const d = new Date(); return { today: `${d.getMonth() + 1} 月 ${d.getDate()} 日：`, me, other, k1, kv1, a: [a0, a1, a2, a3, a4], k: KEYS() }; });
  const own = { me: await be.admin(`users/${r.me}/own/selfCheck`), other: await be.admin(`users/${r.other}/own/selfCheck`) };
  check('B6b the self-check is kept for each account on its own: done while signed in, it is saved with that account (its copy on this device and the cloud — the cloud copy is only the result and the date, no answers — nothing in localStorage) and shows for that account only — signed out, or signed in as someone else in the same browser, it is "not done yet"; coming back to the first account it is still there',
    r.me && r.other && r.me !== r.other && eq(r.k1, []) && eq(r.k, []) && r.kv1 && eq(r.kv1, { at: r.kv1.at, kind: 'ok' }) && own.me.length === 1 && eq(JSON.parse(own.me[0].data.d), { at: r.kv1.at, kind: 'ok' }) && !/ans|true|false/.test(own.me[0].data.d) && own.other.length === 0 &&
    eq(r.a, ['還沒做過|開始檢查', r.today + '可以開始，從輕的開始|再做一次', '還沒做過|開始檢查', '還沒做過|開始檢查', r.today + '可以開始，從輕的開始|再做一次']), { r, own });
  // 以前存在 localStorage 的（有每一題的答案）：開網頁的時候只把結果和日期搬進這個帳號的那一份（跟著同步），那一格刪掉
  await B.ev(async me => { await __settle(); localStorage.setItem('exercise-notes-self-check:' + me, JSON.stringify({ at: '2026-12-01', ans: [false, true, false, false, false, false, false] })); await rawDel('kv', 'selfCheck'); }, r.me);
  await B.reload('#/about'); await help(B);
  const mig = await B.ev(async () => { await __settle(); return { kv: await DB.get('kv', 'selfCheck'), ls: Object.keys(localStorage).filter(k => k.startsWith('exercise-notes-self-check')), me: cloudMe(), res: __wb().check.res }; });
  const migCloud = await be.admin(`users/${r.me}/own/selfCheck`);
  check('B6c a self-check saved by the older version (in localStorage, with every answer) is moved once into the account: only the result and the date, the old entry is removed, and the cloud copy has no answers',
    mig.me === r.me && eq(mig.kv, { at: '2026-12-01', kind: 'see' }) && eq(mig.ls, []) && /12 月 1 日：先問過醫師，再開始/.test(mig.res) && migCloud.length === 1 && eq(JSON.parse(migCloud[0].data.d), { at: '2026-12-01', kind: 'see' }), { mig, cloud: migCloud.map(x => x.data.d) });
  // 從導航列的「說明」登入：回到「說明」，一畫出來就是登入後的樣子
  await B.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); await DB.del('kv', 'cloudSeen').catch(() => {}); await __t.go('#/about'); });
  await B.ev(() => { window.__stay = 1; __t.find('用 Google 帳號登入', document.querySelector('.ab-acts')).click(); });
  await landed(B); await help(B); f = await first(B); a = await ab(B);
  check('B7 signing in from "說明" (opened from the nav) comes back to "說明", painted from the start as signed in (the sign-in buttons never show)', eq(f.views, ['about']) && eq(f.acts, [ONE]) && a.hash === '#/about' && a.state === 'in' && a.acts === ONE, { f, a: { hash: a.hash, state: a.state, acts: a.acts } });

  // =====================================================================
  // C　「現在是誰登入」回得慢的時候：該等的才等
  // =====================================================================
  const net = { slow: 0, drop: false };
  const hook = async req => { if (net.drop) return 'drop'; if (net.slow && req.url.startsWith('/api/me')) await sleep(net.slow); return null; };
  const srvC = await front(DEPLOY, be.url, hook);
  const C = await open(srvC.url + '/', 'aboutC', { pre: PRE, plans: 0 });
  await help(C); f = await first(C);
  const c0 = eq(f.views, ['landing']);
  net.slow = 1200; await C.reload(''); await help(C); f = await first(C); a = await ab(C);
  check('C1 signed out, never pressed "先試試看", slow answer (1.2 s): the page waits for the answer and then paints the landing page once — nothing is painted first and replaced',
    c0 && eq(f.views, ['landing']) && eq(f.acts, [LTWO]) && f.meAtPaint >= 1100 && f.tFirst >= f.meAtPaint && a.state === 'out', f);
  await C.ev(async () => { await __t.click('先試試看'); await __t.until(async () => (await DB.get('kv', 'aboutSkip')) === true); await __t.until(() => __t.find('之後再說')); const tw = tour && tour.step; __t.find('之後再說').click(); await __t.frames(2); });   // 存好了才重開
  await C.reload(''); f = await first(C); await help(C);
  check('C2 the same device after "use it without signing in": the training page is painted without waiting for the slow answer', eq(f.views, ['home']) && f.meAtPaint == null && f.tFirst < 1100, f);
  await C.reload('#/about'); f = await first(C); await help(C);
  check('C2b …and "說明" opened directly waits for the answer, so it is right from the first paint: no buttons beside the name and, since this device chose "先試試看", no sign-in window', eq(f.views, ['about']) && eq(f.acts, []) && f.meAtPaint >= 1100, f);
  await C.ev(async () => { await __signIn('g-bao', 'bao@example.com', '阿寶'); });
  await C.reload(''); f = await first(C); await help(C); a = await ab(C);
  check('C3 a device that was signed in last time: the training page at once, without waiting for the slow answer (and no intro)', eq(f.views, ['home']) && f.meAtPaint == null && f.tFirst < 1100 && a.state === 'in' && a.uid === 'g-bao', { f, st: a.state });
  net.slow = 0;
  // 連不上（沒登入、沒按過「先不登入」的裝置）
  const srvD = await front(DEPLOY, be.url, hook);
  const D = await open(srvD.url + '/', 'aboutD', { pre: PRE, plans: 0 });
  await help(D); net.drop = true; await D.reload(''); f = await first(D); await D.ev(INJ); await D.ev(HELP0); await D.ev(HELP); await D.ev(async () => { await __t.until(() => cloud.state !== 'loading', 5000); await __t.frames(2); });   // 等連不上的答案
  a = await ab(D); const d1 = await D.ev(async () => { await __t.go('#/about'); return __ab(); });
  net.drop = false; await D.ev(async () => { cloudAgain(); await __t.until(() => cloud.state === 'out' && document.querySelector('.ab-acts') && __t.find('用 Google 帳號登入', document.querySelector('.ab-acts')), 5000); await __t.frames(2); }); const d2 = await ab(D), fD = await first(D);
  check('C4 the same kind of device with the server unreachable: the training page (the device can still be used), "說明" offers no sign-in button; when the server answers again the sign-in buttons appear there',
    eq(f.views, ['home']) && a.view === 'home' && a.state === 'fail' && d1.view === 'about' && d1.acts === ONE && d2.state === 'out' && d2.acts === TWO, { f, a: [a.view, a.state], d1: d1.acts, d2: [d2.state, d2.acts], fD: fD.views });
  await C.close(); await D.close(); await srvC.close(); await srvD.close();

  // =====================================================================
  // E　只放檔案的網站、直接打開檔案：照舊是訓練計劃；「說明」看得到
  // =====================================================================
  const plain = await serve(DEPLOY);
  const E = await open(plain.url + '/', 'aboutE', { pre: PRE, plans: 0 });
  await E.ev(INJ); await E.ev(HELP); await E.ev(() => __t.until(() => !CLOUD_OK && cloud.state === 'off', 5000)); f = await first(E); a = await ab(E);   // 等網站回答「這裡沒有雲端」
  r = await E.ev(async () => { await __t.click('說明'); const a1 = __ab(); await __t.go('#/settings'); const acct = [...document.querySelectorAll('#main .card h2')].some(x => x.textContent === '帳號'); return { a1, acct, note: !!document.querySelector('.sign-note') }; });
  check('E1 on a plain file host (no backend): the training page as before; "說明" is in the nav and shows the risk notice and the seven features that work there (no family and classes, no AI connector, no command line), without the connector address, without the two links, with no button beside the name',
    eq(f.views, ['home']) && a.view === 'home' && a.ok === false && a.tabs === '訓練計劃|課表|動作影片|紀錄|遊戲|商店|說明|設定' && r.a1.view === 'about' && r.a1.feats === SIXF && r.a1.direct === null && r.a1.ways === 0 && r.a1.addr === undefined && r.a1.foot === '' && r.a1.acts === ONE && eq(r.a1.risk.li, RISKS) && !r.acct && !r.note, { f, tabs: a.tabs, a1: { feats: r.a1.feats, d: r.a1.direct, foot: r.a1.foot, acts: r.a1.acts }, acct: r.acct });
  // 名稱變長、多一個分頁之後，其他東西的位置沒有被擠動：跟同一頁換回舊的短名稱（運動筆記）、拿掉「說明」分頁的樣子比
  const before = async () => { const br = document.querySelector('#drawer .brand'), ab = document.querySelector('#tabs [data-tab="about"]'), html = br.innerHTML, hid = ab.hidden; br.textContent = '運動筆記'; ab.hidden = true; await __t.frames(2); const o = __lay(); br.innerHTML = html; ab.hidden = hid; await __t.frames(2); return o; };
  const moved = [];
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) { await E.size(w, hh); await steady(E, w); await E.ev(() => __t.go('#/')); const n = await E.ev(() => __lay()), o = await E.ev(before);
    /* 名字只在側欄（手機是在選單裡）：換成舊的短名字，第一個分頁、內容、手機上面那一條（☰、這一頁的名稱）都不能動（只放檔案的網站沒有帳號按鈕） */
    moved.push({ w, same: eq(n.tab1, o.tab1) && eq(n.main, o.main) && n.brand[0] === o.brand[0] && n.brand[1] === o.brand[1] && (w !== 390 || (eq(n.menu, o.menu) && eq(n.title, o.title) && n.barH === o.barH)),
      row: w !== 390 || (n.oneRow && n.barH === 52 && n.shut), over: n.over, fit: n.brandFit && n.tabsFit && (w === 390 || n.brandIn), n: { brand: n.brand, tab1: n.tab1, main: n.main, menu: n.menu, title: n.title, barH: n.barH }, o: { brand: o.brand, tab1: o.tab1, main: o.main, menu: o.menu, title: o.title, barH: o.barH } }); }
  check('E2 compared with the same page carrying the old short name and no 說明 tab, at 1728, 1280 and 390: the first tab, the content area and (on the phone) ☰ and the page name in the bar are exactly where they were (the longer name pushed nothing), and nothing scrolls sideways',
    moved.every(m => m.same && m.row && m.over === 0 && m.fit), moved);
  const e3 = [];
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) { await E.size(w, hh); await E.ev(() => __t.go('#/about')); e3.push({ w, over: (await E.ev(() => __lay())).over, pan: await E.ev(() => { const p = __pan(); return { rows: p.rows, cut: p.cut, out: p.out, tabs: !!p.row, folds: p.folds.length, foldCut: p.folds.some(f => f.cut), open: p.folds.filter(f => f.open).length }; }) }); await E.shot(path.join(OUT, `about-plain-${w}.png`)); }
  check('E3 "說明" on a plain host: the seven tabs on one row at 1728, two rows (four and three) at 1280, a list of seven shut rows on the phone; nothing cut, nothing scrolls sideways', e3.every(x => x.over === 0 && x.pan.cut === 0) && e3[0].pan.out === 0 && e3[1].pan.out === 0 && e3[0].pan.rows === 1 && e3[1].pan.rows === 2 && !e3[2].pan.tabs && e3[2].pan.folds === 7 && !e3[2].pan.foldCut && e3[2].pan.open === 0, e3);
  await E.close(); plain.close();
  const F = await open(path.join(SITE, '運動筆記.html'), 'aboutF', { pre: PRE });
  await F.ev(HELP); f = await first(F); a = await ab(F);
  r = await F.ev(async () => { await __t.click('說明'); const a1 = __ab(); await __feat('plans'); await __t.click('貼上課表', document.querySelector('#ab-f-plans')); const line = __line(__t.modal()); while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.sleep(200);
    await __t.click('複製提示詞', document.querySelector('#ab-f-plans')); await __t.sleep(300);
    const posters = await Promise.all([...document.querySelectorAll('.fmedia video')].map(v => new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(0); i.src = v.poster; })));
    return { a1, line, clip: window.__clip.length === 1 && window.__clip[0] === buildPrompt(), toast: __t.lastToast(), posters }; });
  const fo = []; for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) { await F.size(w, hh); fo.push(await F.ev(() => __t.overflow())); }
  check('E4 the file opened directly (file://): the training page as before, title and brand are the new name; "說明" works there too — the seven features, both buttons in "排課表" do their job, the clip posters load from the 示範 folder beside the file, no connector address, no links, no sideways scrolling at the three widths',
    eq(f.views, ['home']) && a.view === 'home' && a.title === NAME && a.brand === NAME && a.ok === false && r.a1.view === 'about' && r.a1.feats === SIXF && r.a1.direct === null && r.a1.ways === 0 && r.a1.addr === undefined && r.a1.foot === '' && r.a1.acts === ONE && r.line && r.line.text === LINE && r.clip && r.toast === '整份提示詞已經複製了，可以貼給 AI' && r.posters.length === 4 && r.posters.every(x => x === 1280) && fo.every(x => x === 0), { f, a: { v: a.view, t: a.title, ok: a.ok }, a1: { feats: r.a1.feats, d: r.a1.direct, acts: r.a1.acts }, line: r.line, clip: r.clip, posters: r.posters, fo });
  await F.close();

  const errs = [...A.errs, ...B.errs].filter(e => !/404|403|401|Failed to load resource|permission-denied|unauthenticated/.test(e));
  check('Z no script errors in the two main sessions', errs.length === 0, errs);
  await A.close(); await B.close(); await be.close(); google.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

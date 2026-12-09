// 說明頁（#/about）、第一個畫面、AI 課表的風險提醒、網頁名稱。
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
  const kind = el => el.classList.contains('about') ? 'about' : el.classList.contains('home') ? 'home' : (el.className || el.tagName);
  new MutationObserver(() => { const m = document.querySelector('#main > *'); if (!m) return; const k = kind(m);
    if (f.views[f.views.length - 1] !== k) { f.views.push(k); if (f.tFirst == null) { f.tFirst = performance.now() - f.t0; f.meAtPaint = f.meAt; f.tabs = [...document.querySelectorAll('#tabs .tab')].filter(a => !a.hidden).map(a => a.textContent).join('|'); f.on = (document.querySelector('#tabs .tab.on') || {}).textContent; } }
    const ac = [...document.querySelectorAll('.ab-acts .btn')].map(b => b.textContent).join('|'); if (ac && f.acts[f.acts.length - 1] !== ac) f.acts.push(ac);
  }).observe(document, { childList: true, subtree: true }); })();`;
const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  window.__ab = () => { const m = q('#main > *'); return {
    view: m ? (m.classList.contains('about') ? 'about' : m.classList.contains('home') ? 'home' : m.className) : null, hash: location.hash, on: (q('#tabs .tab.on') || {}).textContent, title: document.title, brand: q('.brand').textContent, brandHref: q('.brand').getAttribute('href'),
    h1: (q('#main h1') || {}).textContent, lead: (q('.about .page-head p') || {}).textContent, h2: all('#main h2').map(x => x.textContent).join('|'),
    steps: all('.ab-step').map(s => s.querySelector('.ab-num').textContent + s.querySelector('strong').textContent + ':' + [...s.querySelectorAll('button')].map(b => b.textContent).join(',')).join('|'), step2: (all('.ab-step p')[1] || {}).textContent,
    direct: q('.ab-connect') ? q('.ab-connect h2').textContent : null, addr: (q('.ab-addr code') || {}).textContent, ways: all('.ab-seg [role=tab], .ab-way, .ab-say').length,
    risk: q('#main .ab-risk') ? { h: q('#main .ab-risk h2').textContent, icon: !!q('#main .ab-risk h2 svg'), li: all('#main .ab-risk li').map(x => x.textContent), bg: getComputedStyle(q('#main .ab-risk')).backgroundColor, border: getComputedStyle(q('#main .ab-risk')).borderTopWidth } : null,
    acts: all('.ab-acts .btn').map(b => b.textContent + (b.tagName === 'A' ? '→' + b.getAttribute('href') : '')).join('|'), foot: all('.ab-foot a').map(a => [a.textContent, a.getAttribute('href'), a.target, a.rel].join(',')).join('|'), footNote: (q('.ab-foot span') || {}).textContent || null,
    state: cloud.state, ok: CLOUD_OK, uid: cloud.user && cloud.user.uid, chip: (q('#acct-d') || {}).textContent, tabs: all('#tabs .tab').filter(a => !a.hidden).map(a => a.textContent).join('|'), skip: cloud.skip, intro: homeIntro }; };
  /* 版面：有沒有橫向捲動、名稱那一格、上一頁、第一個分頁標籤、主要內容的位置；分頁標籤排了幾排；帳號按鈕的字有沒有被截掉 */
  window.__lay = () => { const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }, br = q('.brand'), sp = [...br.children].map(x => x.getBoundingClientRect()), vis = all('#tabs .tab').filter(a => !a.hidden);
    const chip = [...document.querySelectorAll('.acct')].find(b => b.getClientRects().length), cs = chip && chip.querySelector('span');
    return { w: innerWidth, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, brand: r(br), brandFit: br.scrollWidth <= br.clientWidth + 1, oneLine: sp.length === 2 && Math.abs(sp[0].top - sp[1].top) < 2, stacked: sp.length === 2 && sp[1].top >= sp[0].bottom - 1,
      back: r(q('#back-btn')), tab1: r(vis[0]), main: r(q('#main')), tbH: Math.round(q('#topbar').getBoundingClientRect().height), rows: new Set(vis.map(a => Math.round(a.getBoundingClientRect().top))).size, tabsFit: vis.every(a => a.scrollWidth <= a.clientWidth + 1 && a.getBoundingClientRect().right <= innerWidth),
      brandClear: br.getBoundingClientRect().right <= q('#back-btn').getBoundingClientRect().left + .5 || br.getBoundingClientRect().bottom <= q('#back-btn').getBoundingClientRect().top + .5, chipFit: cs ? cs.scrollWidth <= cs.clientWidth + 1 : null, chipIn: chip ? chip.getBoundingClientRect().right <= innerWidth : null }; };
  /* 「讓 AI 直接連進來」：四個選項、現在看的是哪一種、那一格的高度和它下面的東西的位置 */
  window.__ways = () => { const c = q('.ab-connect'); if (!c) return null; const tabs = all('.ab-seg [role=tab]'), vis = e => getComputedStyle(e).visibility !== 'hidden' && e.getClientRects().length > 0, r1 = n => Math.round(n * 10) / 10;
    const shown = all('.ab-way').filter(vis), p = shown[0], ways = q('.ab-ways').getBoundingClientRect(), say = q('.ab-say').getBoundingClientRect(), note = p && p.querySelector(':scope > p');
    return { h2: c.querySelector('h2').textContent, role: q('.ab-seg').getAttribute('role'), tabs: tabs.map(b => b.textContent).join('|'), sel: tabs.filter(b => b.getAttribute('aria-selected') === 'true').map(b => b.textContent).join('|'), on: tabs.filter(b => b.classList.contains('on')).map(b => b.textContent).join('|'),
      tabstops: tabs.filter(b => b.tabIndex === 0).map(b => b.textContent).join('|'), focus: document.activeElement && document.activeElement.getAttribute('role') === 'tab' ? document.activeElement.textContent : null,
      shown: shown.length, panel: p && p.id, labelled: p && (document.getElementById(p.getAttribute('aria-labelledby')) || {}).textContent, hidden: all('.ab-way').filter(x => x.getAttribute('aria-hidden') === 'true' && !vis(x)).length,
      steps: p ? [...p.querySelectorAll('ol > li')].map(li => li.textContent) : [], note: note ? note.textContent : null, links: p ? [...p.querySelectorAll('a')].map(a => [a.textContent, a.getAttribute('href'), a.target, a.rel].join(',')) : [],
      cmds: p ? [...p.querySelectorAll('.ab-cmds li')].map(li => li.querySelector('strong').textContent + ': ' + [...li.querySelectorAll('code')].map(x => x.textContent).join(' ⏎ ')) : [],
      waysH: r1(ways.height), each: all('.ab-way').map(x => r1(x.getBoundingClientRect().height)), fits: all('.ab-way').every(x => x.scrollHeight <= Math.ceil(x.getBoundingClientRect().height)), below: r1(ways.bottom + scrollY), sayTop: r1(say.top + scrollY), cardH: r1(c.getBoundingClientRect().height), docH: document.documentElement.scrollHeight, y: scrollY,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth, out: [...c.querySelectorAll('*')].filter(e => vis(e) && (e.getBoundingClientRect().right > innerWidth + .5 || e.getBoundingClientRect().left < -.5)).length,
      cut: tabs.filter(b => b.scrollWidth > b.clientWidth + 1).length, segRows: new Set(tabs.map(b => Math.round(b.getBoundingClientRect().top))).size,
      sayH: (q('.ab-say strong') || {}).textContent, say: all('.ab-say li').map(x => x.textContent), manage: all('.ab-say a').map(a => a.textContent + '→' + a.getAttribute('href')).join('|') }; };
  window.__way = async i => { all('.ab-seg [role=tab]')[i].click(); await __t.frames(2); };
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
const landed = async p => { for (let i = 0; i < 300; i++) { if (await p.ev(() => !window.__stay && location.pathname === '/' && typeof S !== 'undefined' && !!document.querySelector('#main > *') && !!document.querySelector('#back-btn svg')).catch(() => false)) break; await sleep(50); } };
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
  const TWO = '用 Google 帳號登入|先不登入，直接用', ONE = '看今天的訓練→#/', FOOT = '隱私權政策,/privacy,_blank,noopener|服務條款,/terms,_blank,noopener';

  // =====================================================================
  // A　後端自己放網頁（正式的樣子），第一次來、沒有登入
  // =====================================================================
  const A = await open(be.url + '/', 'aboutA', { pre: PRE, plans: 0 });
  await help(A);
  let f = await first(A), a = await ab(A);
  check('A1 first visit, nobody signed in: the very first thing painted at / is the intro page and it never changes afterwards (no flash of the training page); the address stays the home address and the account button says "sign in"',
    eq(f.views, ['about']) && a.view === 'about' && /^(#\/?)?$/.test(a.hash) && a.state === 'out' && a.ok && a.chip === '登入' && a.intro === true && a.skip === false && f.meAtPaint > 0, { f, a });
  check('A2 the page title and the brand in the nav are the new name; the intro shows the name as its heading and one sentence saying what it is', a.title === NAME && a.brand === NAME && a.brandHref === '#/' && a.h1 === NAME && /居家運動的筆記本/.test(a.lead) && a.lead.length < 40, { t: a.title, b: a.brand, h1: a.h1, lead: a.lead });
  check('A3 "plan with AI": three numbered steps, the first and third carry the real buttons, the second names ChatGPT, Claude and Gemini',
    a.steps === '1複製提示詞:複製提示詞|2貼給 AI:|3把結果貼回來:貼上 AI 的回覆' && /ChatGPT、Claude、Gemini/.test(a.step2) && /^用 AI 排課表/.test(a.h2), { steps: a.steps, step2: a.step2, h2: a.h2 });
  check('A4 "let the AI connect directly" shows this site\'s connector address (origin + /mcp)', a.direct === '讓 AI 直接連進來' && a.addr === be.url + '/mcp', { d: a.direct, addr: a.addr });
  check('A5 the risk notice is its own block: warning colours with a border, an icon and a heading (not colour alone), and the four sentences',
    a.risk && a.risk.h === '風險提醒' && a.risk.icon && eq(a.risk.li, RISKS) && a.risk.bg === 'rgb(255, 241, 227)' && a.risk.border === '2px', a.risk);
  check('A6 at the bottom: "sign in with Google" and "use it without signing in"; the footer row has the purpose of signing in and the links to the privacy policy and the terms (new tab, noopener)',
    a.acts === TWO && a.foot === FOOT && /同步自己的紀錄/.test(a.footNote), { acts: a.acts, foot: a.foot, note: a.footNote });
  check('A7 the nav has one more item "說明", last before settings; on this first screen the highlighted item is still the home one', a.tabs === '訓練計劃|課表|動作影片|紀錄|教室|說明|設定' && f.tabs === a.tabs && a.on === '訓練計劃' && f.on === '訓練計劃', { tabs: a.tabs, on: a.on, f });
  // 版面：三種寬度
  let lay = await A.ev(() => ({ ...__lay(), name: __inView('#main h1'), lead: __inView('.about .page-head p'), priv: __inView('.ab-foot a[href="/privacy"]'), btn: __inView('.ab-acts .btn'), risk: __inView('#main .ab-risk'), steps: __inView('.ab-steps'), order: [...document.querySelectorAll('.about > *')].map(e => e.className.split(' ').pop()).join('|') }));
  check('A8 1728×1000: no sideways scrolling; the brand is on one line inside the left nav; the name, the sentence, the three steps, the risk notice, the sign-in button and the privacy link are all on the first screen without scrolling (the longer connector section comes after them)',
    lay.over === 0 && lay.brandFit && lay.oneLine && lay.brand[0] + lay.brand[2] <= 256 && lay.name && lay.lead && lay.steps && lay.risk && lay.priv && lay.btn && lay.chipFit && lay.rows === 7 && lay.order === 'page-head|card|ab-risk|ab-acts|ab-foot|ab-connect', lay);
  await A.shot(path.join(OUT, 'about-1728.png'));
  await A.size(1280, 800); await steady(A, 1280); lay = await A.ev(() => __lay());
  check('A9 1280: no sideways scrolling; the brand is on one line inside the left nav', lay.over === 0 && lay.brandFit && lay.oneLine && lay.brand[0] + lay.brand[2] <= 256 && lay.chipFit, lay);
  await A.shot(path.join(OUT, 'about-1280.png'));
  await A.size(390, 844); await steady(A, 390); lay = await A.ev(() => __lay());
  check('A10 390: no sideways scrolling; the brand (two short lines) sits in the top row left of the back button, the sign-in button is whole, and the tabs take two rows with nothing cut',
    lay.over === 0 && lay.brandFit && lay.stacked && lay.brandClear && lay.brand[1] >= lay.back[1] && lay.brand[1] + lay.brand[3] <= lay.back[1] + lay.back[3] && lay.chipFit && lay.chipIn && lay.rows === 2 && lay.tabsFit, lay);
  await A.shot(path.join(OUT, 'about-390.png'));
  await A.ev(async () => { document.querySelector('#main .ab-risk').scrollIntoView({ block: 'start' }); await __still(); }); await A.shot(path.join(OUT, 'about-390-risk.png'));
  await A.ev(async () => { window.scrollTo(0, 99999); await __still(); }); await A.shot(path.join(OUT, 'about-390-bottom.png'));
  // 字放到最大（設定裡的「特大」）
  const big = []; await A.ev(() => { S.settings.fontScale = 'xl'; applySettings(); window.scrollTo(0, 0); });
  for (const [w, hh] of [[390, 844], [1280, 800], [1728, 1000]]) { await A.size(w, hh); await steady(A, w); big.push(await A.ev(() => __lay())); }
  await A.ev(() => { S.settings.fontScale = 'l'; applySettings(); });
  check('A10b with the largest text size the brand still fits at the three widths (one line in the left nav, two short lines on the phone, never under the back button), nothing scrolls sideways (on the phone at this size the sign-in label was already cut before this change — same width as before)',
    big.every(l => l.over === 0 && l.brandFit && l.brandClear && l.chipIn && l.tabsFit) && big[1].chipFit && big[2].chipFit && big[0].stacked && big[1].oneLine && big[2].oneLine && big[1].brand[0] + big[1].brand[2] <= big[1].main[0] && big[2].brand[0] + big[2].brand[2] <= big[2].main[0], big);
  await A.size(1728, 1000); await steady(A, 1728); await A.ev(() => window.scrollTo(0, 0));

  // 兩顆步驟的按鈕做的是真的事
  let r = await A.ev(async () => { await __copy(() => __t.click('複製提示詞', document.querySelector('.ab-step'))); return { clip: window.__clip.slice(), same: window.__clip[0] === buildPrompt(), toast: __t.lastToast(), modals: document.querySelectorAll('#modal-root .modal').length }; });
  check('A11 "copy the prompt" hands the clipboard the same text the prompt dialog builds and says so with the usual toast (no dialog opens)',
    r.clip.length === 1 && r.same && r.clip[0].includes(`會直接匯入「${NAME}」網頁`) && !r.clip[0].includes('運動筆記') && r.toast === '整份提示詞已經複製了，可以貼給 AI' && r.modals === 0, { n: r.clip.length, same: r.same, toast: r.toast, head: (r.clip[0] || '').slice(0, 200) });
  check('A12 the prompt now asks for exactly one sentence after the code block reminding that the plan is AI-made, may be wrong or unsuitable, and to ask a doctor, physiotherapist or qualified coach first; nothing else besides',
    /放在 ```json 程式碼區塊裡；程式碼區塊後面只加一句話，提醒我這份課表是 AI 產生的，可能有錯、也可能不適合我，開始之前要先請教醫師、物理治療師或合格的教練。除此之外不要有其他文字。/.test(r.clip[0] || ''), (r.clip[0] || '').slice(0, 220));
  r = await A.ev(async () => { await __copy(() => __t.click('複製網址')); return { clip: window.__clip.slice(-1)[0], toast: __t.lastToast() }; });
  check('A13 "copy the address" copies the connector address', r.clip === be.url + '/mcp' && r.toast === '網址已經複製了', r);
  await A.ev(() => __noToast());   // 提示收掉，截圖才乾淨

  // ---------- 讓 AI 直接連進來：四種做法 ----------
  const ADDR = be.url + '/mcp', WAYS = ['gemini', 'claude', 'chatgpt', 'cli'];
  const STEPS = {
    gemini: [['打開 gemini.google.com/customize/connectors', '按「+ Custom」', '貼上上面的網址（Additional settings 不用填）', '按「Next」，登入後按「允許」，再按「Connect」'], '沒有看到「+ Custom」，表示這個帳號還沒開放。', ['gemini.google.com/customize/connectors,https://gemini.google.com/customize/connectors,_blank,noopener']],
    claude: [['打開 claude.ai，進「Customize」→「Connectors」', '按「+ Add」→「Add custom connector」', '貼上上面的網址，按「Continue」', 'Sign-in method 選「OAuth」，按「Add」，登入後按「允許」'], '免費方案只能加一個。聊天時按輸入框左下的「+」→「Connectors」把它打開。', ['claude.ai,https://claude.ai,_blank,noopener']],
    chatgpt: [['打開 chatgpt.com/plugins', '按「+」→「Add custom MCP server」', '取一個名稱，Server URL 貼上上面的網址，驗證選「OAuth」', '勾「I understand and want to continue」，按「Create as a plugin」，登入後按「允許」'], '目前只有 Business、Enterprise、Edu 方案的網頁版可以加。聊天時打「@」選它。', ['chatgpt.com/plugins,https://chatgpt.com/plugins,_blank,noopener']],
  };
  let wy = await A.ev(() => __ways());
  check('A24 "let the AI connect directly": four choices Gemini | Claude | ChatGPT | 指令列 as a tab list, Gemini selected first; one panel is shown (the other three are hidden, also from screen readers) with Gemini\'s four numbered steps, the link to its connectors page (new tab, noopener) and the small line',
    wy.h2 === '讓 AI 直接連進來' && wy.role === 'tablist' && wy.tabs === 'Gemini|Claude|ChatGPT|指令列' && wy.sel === 'Gemini' && wy.on === 'Gemini' && wy.tabstops === 'Gemini' && wy.shown === 1 && wy.hidden === 3 && wy.panel === 'ab-way-gemini' && wy.labelled === 'Gemini' && eq(wy.steps, STEPS.gemini[0]) && wy.note === STEPS.gemini[1] && eq(wy.links, STEPS.gemini[2]), wy);
  const seen = {};
  for (const [i, k] of WAYS.entries()) seen[k] = await A.ev(async i => { await __way(i); return __ways(); }, i);
  check('A25 Claude and ChatGPT: their own four steps (button names in English as the apps show them) and small line; 指令列: the commands for Codex, Claude Code and Gemini CLI, each built from this site\'s connector address',
    ['claude', 'chatgpt'].every(k => seen[k].panel === 'ab-way-' + k && seen[k].shown === 1 && seen[k].hidden === 3 && eq(seen[k].steps, STEPS[k][0]) && seen[k].note === STEPS[k][1] && eq(seen[k].links, STEPS[k][2])) && seen.claude.sel === 'Claude' && seen.chatgpt.sel === 'ChatGPT' && seen.cli.sel === '指令列' && seen.cli.panel === 'ab-way-cli' && seen.cli.steps.length === 0 &&
    eq(seen.cli.cmds, [`Codex: codex mcp add home-gym --url ${ADDR} ⏎ codex mcp login home-gym`, `Claude Code: claude mcp add --transport http home-gym ${ADDR}`, `Gemini CLI: gemini mcp add --transport http home-gym ${ADDR}`]), { claude: seen.claude.steps, chatgpt: seen.chatgpt.steps, cli: seen.cli.cmds, notes: [seen.claude.note, seen.chatgpt.note] });
  // 三種寬度：換哪一種，那一格都一樣高，下面的東西不動；沒有橫向捲動
  const fixed = [];
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, hh); await steady(A, w); const row = [];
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
  const key = async (k, vk) => { for (const type of ['keyDown', 'keyUp']) await A.send('Input.dispatchKeyEvent', { type, key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }); return A.ev(async () => { await __still(); const x = __ways(); return [x.sel, x.focus, x.tabstops, x.shown, x.panel, x.y].join(','); }); };
  await A.ev(async () => { await __way(0); document.querySelector('.ab-seg [role=tab]').focus(); }); const y0 = await A.ev(() => scrollY), keys = [];
  for (const [k, vk] of [['ArrowRight', 39], ['ArrowRight', 39], ['End', 35], ['ArrowRight', 39], ['ArrowLeft', 37], ['Home', 36], ['ArrowDown', 40], ['ArrowUp', 38]]) keys.push(await key(k, vk));
  const want = [['Claude', 'claude'], ['ChatGPT', 'chatgpt'], ['指令列', 'cli'], ['Gemini', 'gemini'], ['指令列', 'cli'], ['Gemini', 'gemini'], ['Claude', 'claude'], ['Gemini', 'gemini']].map(([n, id]) => [n, n, n, 1, 'ab-way-' + id, y0].join(','));
  check('A27 arrow keys move between the choices (right/down next, left/up previous, wrapping round; Home and End jump to the ends): the choice, the keyboard focus and the panel move together, only the chosen one is a tab stop, and the page does not scroll', eq(keys, want), { keys, y0 });
  // 指令的「複製」
  r = await A.ev(async () => { await __way(3); const b = [...document.querySelectorAll('.ab-cmds li button')]; const n0 = window.__clip.length; await __copy(() => b[0].click()); const one = window.__clip.slice(n0); await __copy(() => b[2].click());
    const out = { labels: b.map(x => x.textContent + '/' + x.getAttribute('aria-label')).join('|'), one, two: window.__clip.slice(-1)[0], toast: __t.lastToast() }; await __way(0); return out; });
  check('A28 each command has its own "copy" button (named for screen readers): Codex copies its two lines, Gemini CLI its one, with the usual toast',
    r.labels === '複製/複製 Codex 的指令|複製/複製 Claude Code 的指令|複製/複製 Gemini CLI 的指令' && eq(r.one, [`codex mcp add home-gym --url ${ADDR}\ncodex mcp login home-gym`]) && r.two === `gemini mcp add --transport http home-gym ${ADDR}` && r.toast === '指令已經複製了', r);
  wy = await A.ev(() => __ways());
  check('A29 beside the panel: "what you can say once connected" with the four example sentences (the last one also mentions a Strava or Garmin screenshot) and a link to settings for removing a connected app',
    wy.sayH === '連上之後可以這樣說' && eq(wy.say, ['「幫我排下週的課表」', '「上週二和週五的訓練我都做了，幫我記起來」', '「看一下我今天的訓練，幫我寫心得」', '「我今天跑了 5 公里 30 分鐘，幫我記下來」（也可以直接貼 Strava 或 Garmin 的截圖）']) && wy.manage === '連上的應用程式在設定裡可以移除→#/settings', { h: wy.sayH, say: wy.say, manage: wy.manage });
  r = await A.ev(async () => { await __way(2); await __t.go('#/plans'); await __t.go('#/'); const back = __ways().sel + ',' + __ways().panel; await __way(0); window.scrollTo(0, 0); return back; });
  check('A30 the choice is kept while the site stays open: leave the page and come back, it is still the one that was chosen', r === 'ChatGPT,ab-way-chatgpt', r);
  await A.ev(() => __noToast());   // 提示收掉，截圖才乾淨
  r = await A.ev(async () => { await __t.click('貼上 AI 的回覆'); const m = __t.modal(); const ta = m.querySelector('textarea'); ta.value = '打到一半的內容';
    const out = { title: m.querySelector('h2, .modal-title, header').textContent.trim(), ta: !!ta, line: __line(m), n: document.querySelectorAll('#modal-root .modal').length }; return out; });
  check('A14 "paste the AI\'s reply" opens the existing import dialog; under the text box is the one-line warning with a link to #/about', /匯入課表/.test(r.title) && r.ta && r.n === 1 && r.line && r.line.text === LINE && r.line.href === '#/about' && r.line.shown, r);
  await A.shot(path.join(OUT, 'about-dialog-1728.png'));
  r = await A.ev(async () => { __t.modal().querySelector('.risk-line a').click(); await __t.until(() => document.querySelectorAll('#modal-root .modal').length === 2); await __t.frames(2); const ms = [...document.querySelectorAll('#modal-root .modal')], top = ms[ms.length - 1];
    return { n: ms.length, hash: location.hash, li: [...top.querySelectorAll('.ab-risk li')].map(x => x.textContent), btn: [...top.querySelectorAll('button')].map(b => b.textContent.trim()).filter(Boolean).join('|'), kept: ms[0].querySelector('textarea').value }; });
  check('A15 pressing that link inside the dialog shows the risk notice on top of it — the dialog and what was typed in it stay', r.n === 2 && /^(#\/?)?$/.test(r.hash) && eq(r.li, RISKS) && /知道了/.test(r.btn) && r.kept === '打到一半的內容', r);
  await A.shot(path.join(OUT, 'about-risk-modal-1728.png'));
  // AI 的回覆前後各有一句話（提示詞現在要 AI 在最後加一句提醒），貼進去照樣匯得進來
  r = await A.ev(async () => { await __t.click('知道了'); const m = __t.modal(), ta = m.querySelector('textarea'), plan = samplePlan(); plan.title = '貼回來的課表';
    ta.value = '好的，這是幫你排的課表：\n\n```json\n' + JSON.stringify(plan, null, 2) + '\n```\n\n提醒：這份課表是 AI 產生的，可能有錯、也可能不適合你，開始之前請先請教醫師、物理治療師或合格的教練。';
    await __t.click('檢查格式', m); const ok = (m.querySelector('.msg-ok') || {}).textContent || '', err = (m.querySelector('.msg-err') || {}).textContent || ''; const n0 = S.plans.size;
    const old = document.querySelector('#main > *'); await __t.click('匯入', m); await __t.until(() => /^#\/plan\//.test(location.hash) && !document.querySelector('#modal-root .modal') && document.querySelector('#main > *') !== old); await __t.frames(2);   // 匯入之後換到新的課表
    return { left: document.querySelectorAll('#modal-root .modal').length, ok, err, added: S.plans.size - n0, title: [...S.plans.values()].map(p => p.title).join('|'), hash: location.hash, h1: (document.querySelector('#main h1') || {}).textContent }; });
  check('A16 a reply with a sentence before the code block and the reminder sentence after it passes the check and is imported (lands on the new plan)', /格式正確/.test(r.ok) && !r.err && r.added === 1 && r.title === '貼回來的課表' && /^#\/plan\//.test(r.hash) && r.left === 0, r);
  r = await A.ev(() => { const plan = samplePlan(), j = JSON.stringify(plan, null, 2), tail = '\n\n提醒：這份課表是 AI 產生的，可能有錯或不適合你，開始之前請先請教醫師、物理治療師或合格的教練。', same = t => JSON.stringify(extractJson(t)) === JSON.stringify(plan);
    let none = null; try { extractJson('這是一份課表，但是我忘了附上內容。'); } catch (e) { none = e.message; }
    return { fenceTail: same('```json\n' + j + '\n```' + tail), leadFenceTail: same('以下是課表。\n```json\n' + j + '\n```' + tail), plainFence: same('以下是課表。\n```\n' + j + '\n```' + tail), noFence: same('以下是課表：\n' + j + tail), bare: same(j), none }; });
  check('A17 the page\'s extractJson reads the plan out of: code block + trailing sentence; leading sentence + code block + trailing sentence; an unlabelled code block; no code block at all with sentences around it; and still refuses text with no JSON',
    r.fenceTail && r.leadFenceTail && r.plainFence && r.noFence && r.bare && /找不到 JSON/.test(r.none || ''), r);

  // 回到首頁：沒登入、也還沒按過「先不登入」→ 還是說明；按了之後就是訓練計劃，重開也是
  r = await A.ev(async () => { await __t.go('#/'); const a1 = __ab(); await __t.click('先不登入，直接用'); await __t.until(() => __ab().view === 'home'); await __t.frames(2); return { a1: { view: a1.view, acts: a1.acts }, a2: __ab(), kv: await DB.get('kv', 'aboutSkip'), y: scrollY }; });
  check('A18 back at the home address the intro is there again (still signed out); "use it without signing in" switches to the training page on the spot and the device remembers it',
    r.a1.view === 'about' && r.a1.acts === TWO && r.a2.view === 'home' && r.a2.hash === '#/' && r.a2.on === '訓練計劃' && r.kv === true && r.a2.skip === true && r.a2.state === 'out', r);
  await A.reload(''); await help(A); f = await first(A); a = await ab(A);
  check('A19 opening the site again on that device goes straight to the training page — the intro is not painted at any moment, and the first paint does not wait for the server', eq(f.views, ['home']) && a.view === 'home' && a.state === 'out' && eq(f.acts, []), { f, a: { view: a.view, state: a.state } });
  r = await A.ev(async () => { await __t.click('說明'); const a1 = __ab(); await __t.click('先不登入，直接用'); await __t.until(() => __ab().view === 'home' && location.hash === '#/'); await __t.frames(2); return { a1, a2: __ab() }; });
  check('A20 "說明" in the nav opens the intro any time (highlighted, same content and buttons while signed out); its "use it without signing in" goes to the training page',
    r.a1.view === 'about' && r.a1.hash === '#/about' && r.a1.on === '說明' && r.a1.acts === TWO && r.a1.addr === be.url + '/mcp' && r.a1.foot === FOOT && r.a2.view === 'home' && r.a2.hash === '#/', { a1: { v: r.a1.view, h: r.a1.hash, on: r.a1.on, acts: r.a1.acts }, a2: { v: r.a2.view, h: r.a2.hash } });

  // 別的地方的那一行
  r = await A.ev(async () => { await __t.go('#/settings'); const card = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2') && c.querySelector('h2').textContent === '帳號'); const row = card.querySelector('.sign-note').closest('.set-line');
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
  r = await A.ev(async () => { await __t.go('#/plans'); await __t.click('＋ 新增課表'); await __t.click('＋ 匯入課表'); const imp = __line(__t.modal()), t1 = __t.modal().textContent.includes('匯入課表');
    while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2);
    await __t.click('＋ 新增課表'); await __t.click('請 AI 排課表'); const m = __t.modal(), ai = __line(m), t2 = m.textContent.includes('請 AI 排課表'), go = !!__t.find('開始排課表', m); return { imp, t1, ai, t2, go }; });
  check('A23 the two dialogs where an AI plan comes in — "import a plan" (paste) and "ask the local AI" — each carry the one-line warning linking to #/about', r.t1 && r.imp && r.imp.text === LINE && r.imp.href === '#/about' && r.t2 && r.ai && r.ai.text === LINE && r.ai.href === '#/about' && r.ai.shown && r.go, r);
  await A.ev(async () => { __t.modal().querySelector('.risk-line').scrollIntoView({ block: 'center' }); await __still(); }); await A.shot(path.join(OUT, 'about-ai-dialog-1728.png'));
  await A.ev(async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2); });

  // =====================================================================
  // B　另一台裝置：從第一個畫面的說明按登入 → 回來是平常的訓練計劃
  // =====================================================================
  const B = await open(be.url + '/', 'aboutB', { pre: PRE, plans: 0 });
  await help(B); a = await ab(B);
  const auths0 = G.auths.length;
  await B.ev(() => { window.__stay = 1; __t.find('用 Google 帳號登入', document.querySelector('.ab-acts')).click(); });
  await landed(B); await help(B); f = await first(B); const b1 = await ab(B);   // 等同步做完才看第一次畫了什麼：之後有沒有又換掉也看得到
  check('B1 "sign in with Google" on the first-screen intro goes to Google and comes back to / signed in: what is painted is the training page and only that — the intro does not appear and vanish',
    a.view === 'about' && G.auths.length === auths0 + 1 && eq(f.views, ['home']) && eq(f.acts, []) && f.meAtPaint > 0 && b1.view === 'home' && /^(#\/?)?$/.test(b1.hash) && b1.state === 'in' && b1.uid === 'g-an' && b1.chip === '小安' && b1.intro === false, { before: a.view, f, b1: { view: b1.view, hash: b1.hash, state: b1.state, chip: b1.chip } });
  await B.reload(''); f = await first(B); await help(B); a = await ab(B);
  check('B2 a signed-in person opening the site: the training page from the first paint, no intro at any moment, and the first paint does not wait for the server', eq(f.views, ['home']) && eq(f.acts, []) && a.view === 'home' && a.state === 'in', { f, a: { view: a.view, state: a.state } });
  r = await B.ev(async () => { await __t.click('說明'); const a1 = __ab(), note = !!document.querySelector('#main .sign-note'), w = __ways(); await __t.click('看今天的訓練'); return { a1, note, w, a2: __ab() }; });
  check('B3 signed in, "說明" shows the same page with one button "see today\'s training" (no sign-in button, no purpose line; the connector address and the two links are still there), and the button goes home',
    r.a1.view === 'about' && r.a1.on === '說明' && r.a1.acts === ONE && r.a1.footNote === null && r.a1.foot === FOOT && r.a1.addr === be.url + '/mcp' && eq(r.a1.risk.li, RISKS) && r.a1.tabs === '訓練計劃|課表|動作影片|紀錄|家人|教室|說明|設定' && r.a2.view === 'home' && r.a2.hash === '#/' &&
    r.a1.direct === '讓 AI 直接連進來' && r.w.tabs === 'Gemini|Claude|ChatGPT|指令列' && r.w.sel === 'Gemini' && r.w.shown === 1 && r.w.say.length === 4 && r.a1.steps === '1複製提示詞:複製提示詞|2貼給 AI:|3把結果貼回來:貼上 AI 的回覆', { a1: { acts: r.a1.acts, foot: r.a1.foot, tabs: r.a1.tabs, note: r.a1.footNote, direct: r.a1.direct }, w: { tabs: r.w.tabs, sel: r.w.sel }, a2: r.a2.view });
  await B.ev(() => __t.go('#/about')); await B.shot(path.join(OUT, 'about-in-1728.png'));
  await B.ev(async () => { const c = document.querySelector('.ab-connect'); window.scrollTo(0, c.getBoundingClientRect().top + scrollY - 16); await __still(); }); await B.shot(path.join(OUT, 'about-connect-in-1728.png')); await B.ev(() => window.scrollTo(0, 0));
  await B.size(390, 844); await steady(B, 390); lay = await B.ev(() => __lay());
  check('B4 390, the person who manages the family list (sees every tab, eight of them): still two rows of tabs, nothing cut, the name button whole, no sideways scrolling', lay.rows === 2 && lay.tabsFit && lay.over === 0 && lay.chipFit && lay.chipIn && lay.stacked && lay.brandClear, lay);
  await B.shot(path.join(OUT, 'about-in-390.png')); await B.size(1728, 1000); await steady(B, 1728);
  await B.reload('#/about'); f = await first(B); await help(B);
  check('B5 a signed-in person reloading on "說明": the single button from the first paint (the two signed-out buttons never show)', eq(f.views, ['about']) && eq(f.acts, ['看今天的訓練']), f);
  // 登出：在說明頁上，按鈕換成兩顆；在訓練計劃上，畫面不動，之後再回首頁才是說明
  r = await B.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); const a1 = __ab(); await __signIn('g-an', 'an@example.com', '小安'); const a2 = __ab(); await __t.go('#/'); const a3 = __ab(); await cloud.fb.signOut(cloud.auth); await __settle(); const a4 = __ab(); await __t.go('#/plans'); await __t.go('#/'); const a5 = __ab();
    await __signIn('g-an', 'an@example.com', '小安'); const a6 = __ab(); return { a1: a1.acts, a2: a2.acts, a3: a3.view, a4: [a4.view, a4.state, a4.chip], a5: [a5.view, a5.acts], a6: [a6.view, a6.state, a6.intro] }; });
  check('B6 signing out while reading "說明" turns its button into the two signed-out ones (and back on signing in); signing out on the training page leaves that page alone — the intro only comes when the home address is opened again; signing in while the intro is up replaces it with the training page',
    r.a1 === TWO && r.a2 === ONE && r.a3 === 'home' && eq(r.a4, ['home', 'out', '登入']) && eq(r.a5, ['about', TWO]) && eq(r.a6, ['home', 'in', false]), r);
  // 從導航列的「說明」登入：回到「說明」，一畫出來就是登入後的樣子
  await B.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); await DB.del('kv', 'cloudSeen').catch(() => {}); await __t.go('#/about'); });
  await B.ev(() => { window.__stay = 1; __t.find('用 Google 帳號登入', document.querySelector('.ab-acts')).click(); });
  await landed(B); await help(B); f = await first(B); a = await ab(B);
  check('B7 signing in from "說明" (opened from the nav) comes back to "說明", painted from the start with the signed-in button', eq(f.views, ['about']) && eq(f.acts, ['看今天的訓練']) && a.hash === '#/about' && a.state === 'in' && a.acts === ONE, { f, a: { hash: a.hash, state: a.state, acts: a.acts } });

  // =====================================================================
  // C　「現在是誰登入」回得慢的時候：該等的才等
  // =====================================================================
  const net = { slow: 0, drop: false };
  const hook = async req => { if (net.drop) return 'drop'; if (net.slow && req.url.startsWith('/api/me')) await sleep(net.slow); return null; };
  const srvC = await front(DEPLOY, be.url, hook);
  const C = await open(srvC.url + '/', 'aboutC', { pre: PRE, plans: 0 });
  await help(C); f = await first(C);
  const c0 = eq(f.views, ['about']);
  net.slow = 1200; await C.reload(''); await help(C); f = await first(C); a = await ab(C);
  check('C1 signed out, never pressed "use it without signing in", slow answer (1.2 s): the page waits for the answer and then paints the intro once — nothing is painted first and replaced',
    c0 && eq(f.views, ['about']) && eq(f.acts, [TWO]) && f.meAtPaint >= 1100 && f.tFirst >= f.meAtPaint && a.state === 'out', f);
  await C.ev(async () => { await __t.click('先不登入，直接用'); await __t.until(async () => (await DB.get('kv', 'aboutSkip')) === true); });   // 存好了才重開
  await C.reload(''); f = await first(C); await help(C);
  check('C2 the same device after "use it without signing in": the training page is painted without waiting for the slow answer', eq(f.views, ['home']) && f.meAtPaint == null && f.tFirst < 1100, f);
  await C.reload('#/about'); f = await first(C); await help(C);
  check('C2b …and "說明" opened directly waits for the answer, so its buttons are right from the first paint', eq(f.views, ['about']) && eq(f.acts, [TWO]) && f.meAtPaint >= 1100, f);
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
  check('E1 on a plain file host (no backend): the training page as before; "說明" is in the nav and shows the steps and the risk notice, without the connector address, without the two links, with one button "see today\'s training"',
    eq(f.views, ['home']) && a.view === 'home' && a.ok === false && a.tabs === '訓練計劃|課表|動作影片|紀錄|說明|設定' && r.a1.view === 'about' && r.a1.direct === null && r.a1.ways === 0 && r.a1.addr === undefined && r.a1.foot === '' && r.a1.acts === ONE && eq(r.a1.risk.li, RISKS) && r.a1.steps === '1複製提示詞:複製提示詞|2貼給 AI:|3把結果貼回來:貼上 AI 的回覆' && !r.acct && !r.note, { f, tabs: a.tabs, a1: { d: r.a1.direct, foot: r.a1.foot, acts: r.a1.acts }, acct: r.acct });
  // 名稱變長、多一個分頁之後，其他東西的位置沒有被擠動：跟同一頁換回舊的短名稱（運動筆記）、拿掉「說明」分頁的樣子比
  const before = async () => { const br = document.querySelector('.brand'), ab = document.querySelector('#tabs [data-tab="about"]'), html = br.innerHTML, hid = ab.hidden; br.textContent = '運動筆記'; ab.hidden = true; await __t.frames(2); const o = __lay(); br.innerHTML = html; ab.hidden = hid; await __t.frames(2); return o; };
  const moved = [];
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) { await E.size(w, hh); await steady(E, w); await E.ev(() => __t.go('#/')); const n = await E.ev(() => __lay()), o = await E.ev(before);
    /* 手機上舊名字是一行、新名字是兩行，寬度跟著字型走：上一頁按鈕可以跟著名字左右挪，但高度、上下位置、分頁和內容都不能動，而且名字和上一頁都還在同一排、都在畫面裡（只放檔案的網站沒有帳號按鈕） */
    moved.push({ w, same: (w === 390 ? n.back[1] === o.back[1] && n.back[3] === o.back[3] && n.back[2] === o.back[2] : eq(n.back, o.back)) && n.tab1[0] === o.tab1[0] && n.tab1[1] === o.tab1[1] && n.tab1[3] === o.tab1[3] && (w === 390 || n.tab1[2] === o.tab1[2]) && eq(n.main, o.main) && n.tbH === o.tbH && n.brand[0] === o.brand[0] && (w === 390 || eq(n.brand, o.brand)),
      row: w !== 390 || (n.brandClear && n.stacked && n.chipFit !== false && n.chipIn !== false && n.back[0] + n.back[2] <= n.w && n.brand[1] >= n.back[1] && n.brand[1] + n.brand[3] <= n.back[1] + n.back[3]), over: n.over, fit: n.brandFit && n.tabsFit, rows: [o.rows, n.rows], n: { brand: n.brand, back: n.back, tab1: n.tab1, main: n.main, tbH: n.tbH }, o: { brand: o.brand, back: o.back, tab1: o.tab1, main: o.main, tbH: o.tbH } }); }
  check('E2 compared with the same page carrying the old short name and no 說明 tab, at 1728, 1280 and 390: the back button, the first tab, the content area and the height of the bar are exactly where they were (the longer name pushed nothing; on the phone the back button may only slide sideways with the name, staying in the top row inside the screen), and nothing scrolls sideways',
    moved.every(m => m.same && m.row && m.over === 0 && m.fit) && moved[2].rows[0] === 2 && moved[2].rows[1] === 2, moved);
  await E.size(390, 844); await steady(E, 390); await E.ev(() => __t.go('#/about')); lay = await E.ev(() => __lay());
  check('E3 "說明" on a plain host at 390: no sideways scrolling', lay.over === 0, lay);
  await E.close(); plain.close();
  const F = await open(path.join(SITE, '運動筆記.html'), 'aboutF', { pre: PRE });
  await F.ev(HELP); f = await first(F); a = await ab(F);
  r = await F.ev(async () => { await __t.click('說明'); const a1 = __ab(), over = []; await __t.click('貼上 AI 的回覆'); const line = __line(__t.modal()); while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2);
    await __copy(() => __t.click('複製提示詞', document.querySelector('.ab-step'))); return { a1, line, clip: window.__clip.length === 1 && window.__clip[0] === buildPrompt(), toast: __t.lastToast() }; });
  const fo = []; for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) { await F.size(w, hh); await steady(F, w); fo.push(await F.ev(() => __t.overflow())); }
  check('E4 the file opened directly (file://): the training page as before, title and brand are the new name; "說明" works there too — both step buttons do their job, no connector address, no links, no sideways scrolling at the three widths',
    eq(f.views, ['home']) && a.view === 'home' && a.title === NAME && a.brand === NAME && a.ok === false && r.a1.view === 'about' && r.a1.direct === null && r.a1.ways === 0 && r.a1.addr === undefined && r.a1.foot === '' && r.a1.acts === ONE && r.line && r.line.text === LINE && r.clip && r.toast === '整份提示詞已經複製了，可以貼給 AI' && fo.every(x => x === 0), { f, a: { v: a.view, t: a.title, ok: a.ok }, a1: { d: r.a1.direct, acts: r.a1.acts }, line: r.line, clip: r.clip, fo });
  await F.close();

  const errs = [...A.errs, ...B.errs].filter(e => !/404|403|401|Failed to load resource|permission-denied|unauthenticated/.test(e));
  check('Z no script errors in the two main sessions', errs.length === 0, errs);
  await A.close(); await B.close(); await be.close(); google.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

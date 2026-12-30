// 首頁（介紹頁，#/welcome；還沒登入的人打開網站先看到的也是它）：上面只有名稱和登入，沒有導航、沒有上一頁、寬螢幕也不是左側欄；
// 名稱、一句話、風險提醒、六個功能（圖和字左右交錯；手機上圖在上、字在下，不包卡片、用細線分段），最下面「想開始用了嗎？」和兩顆按鈕，再下面是頁尾。
// 已經在用的人（登入了，或這台裝置按過「先試試看」）：最上面多一格回訓練計劃的路；練到一半的話，那一格是「有一次訓練還沒做完」。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔）。帳號和資料都是假的；瀏覽器是靜音的。
const path = require('path'), fs = require('fs'); const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_landing');
const PORT = +(process.env.CF_PORT || 9676);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NAME = 'HomeGym家裡健身';
const FEATS = [['plans', '用 AI 排課表', 'import'], ['train', '照課表訓練', 'train'], ['records', '看成果', 'records'], ['rooms', '家人與教室', null], ['connect', '連接 AI 應用程式', 'connect'], ['import', '匯入以前的紀錄', null]];
/* 每次載入網頁都記：#main 裡依序出現過哪些畫面 */
const PRE = `(() => { if (!/^(http|file):$/.test(location.protocol)) return;
  const f = window.__first = { views: [] }, kind = el => el.classList.contains('land') ? 'landing' : el.classList.contains('about') ? 'about' : el.classList.contains('home') ? 'home' : (el.className || el.tagName);
  new MutationObserver(() => { const m = document.querySelector('#main > *'); if (!m) return; const k = kind(m); if (f.views[f.views.length - 1] !== k) f.views.push(k); }).observe(document, { childList: true, subtree: true }); })();`;
const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)], shown = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
  const r = e => { if (!shown(e)) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; };
  window.__to = async hash => { const old = q('#main > *'), was = location.hash; location.hash = hash; if (location.hash !== was) await __t.until(() => q('#main > *') !== old); await __t.frames(2); };
  window.__still = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  /* 介紹頁上有什麼、在哪裡 */
  window.__land = () => {
    const m = q('#main > *'), secs = all('.lsec'), tb = q('#topbar'), slot = q('#acct-slot');
    return {
      view: m && m.classList.contains('land') ? 'landing' : m && m.classList.contains('about') ? 'about' : m && m.classList.contains('home') ? 'home' : m && m.className, hash: location.hash, body: document.body.classList.contains('landing'),
      brand: q('.brand').textContent, brandHref: q('.brand').getAttribute('href'), brandCur: q('.brand').getAttribute('aria-current'),
      bar: [...tb.querySelectorAll('a, button')].filter(shown).map(e => e.textContent.trim()), tabsOn: all('#tabs .tab.on').length, tabs: shown(q('#tabs')), back: all('.back-link').some(shown), side: shown(q('#acctbar')),
      top: r(tb), pos: getComputedStyle(tb).position, brandR: r(q('.brand')), chip: shown(slot) ? { r: r(slot.querySelector('.acct')), text: slot.querySelector('.acct').textContent.trim(), icon: shown(slot.querySelector('.acct .ic')) } : null,
      h1: (q('.land h1') || {}).textContent, line: (q('.land .lline') || {}).textContent,
      order: m ? [...m.children].map(e => ['lhero', 'wb', 'lsecs', 'lgo', 'banner', 'lcta', 'lfoot'].find(c => e.classList.contains(c)) || e.className).join('|') : '',
      wb: q('.land .wb') ? { open: q('.land .wb').classList.contains('open'), li: all('.land .wb-more li').length, h3: (q('.land .wb-check h3') || {}).textContent, what: shown(q('.land .wb-check h3 + p')) ? q('.land .wb-check h3 + p').textContent : null,
        res: shown(q('.land .wb-check .res')) ? q('.land .wb-check .res').textContent : null, btn: (q('.land .wb-check .btn') || {}).textContent, stat: q('.land .wb-stat').textContent, border: getComputedStyle(q('.land .wb')).borderTopWidth, r: r(q('.land .wb')) } : null,
      secs: secs.map(s => { const v = s.querySelector('video'), src = v && v.querySelector('source'), pl = s.querySelector('.fplay'), t = s.querySelector('.ltext'), md = s.querySelector('.lmedia'), num = s.querySelector('.lnum'), cs = getComputedStyle(s);
        return { k: s.dataset.feat, n: num.textContent, h: s.querySelector('h2').textContent, p: s.querySelector('.ltext > p').textContent, flip: s.classList.contains('flip'), labelled: (document.getElementById(s.getAttribute('aria-labelledby')) || {}).textContent,
          link: [...s.querySelectorAll('.flinks a')].map(a => a.textContent + '→' + a.getAttribute('href')).join('|'),
          v: v ? { poster: v.getAttribute('poster'), src: src && src.getAttribute('src'), pre: v.getAttribute('preload'), muted: v.muted && v.hasAttribute('muted'), inline: v.hasAttribute('playsinline'), auto: v.autoplay, controls: v.controls, play: pl && pl.getAttribute('aria-label') } : null,
          icon: !!s.querySelector('.lmedia.noclip svg'), text: r(t), media: r(md), num: r(num), bg: cs.backgroundColor, bTop: cs.borderTopWidth, bLeft: cs.borderLeftWidth }; }),
      go: all('.land > .lgo, .land > .banner').map(e => [(e.querySelector('h2, strong') || {}).textContent, ...[...e.querySelectorAll('.btn')].map(b => b.textContent + (b.tagName === 'A' ? '→' + b.getAttribute('href') : ''))].join('|')).join(' / '),
      cta: q('.lcta:not(.lgo)') ? { h2: q('.lcta:not(.lgo) h2').textContent, p: (q('.lcta:not(.lgo) p') || {}).textContent, btns: all('.lcta-acts .btn').map(b => b.textContent + (b.tagName === 'A' ? '→' + b.getAttribute('href') : '')).join('|'), btnR: all('.lcta-acts .btn').map(r),
        note: q('.lcta .sign-note') ? q('.lcta .sign-note').textContent : null, links: all('.lcta .sign-note a').map(a => [a.textContent, a.getAttribute('href'), a.target].join(',')).join('|'), r: r(q('.lcta:not(.lgo)')) } : null,
      foot: all('.lfoot a').map(a => [a.textContent, a.getAttribute('href'), a.target].join(',')).join('|'),
      w: innerWidth, over: document.documentElement.scrollWidth - document.documentElement.clientWidth, docH: document.documentElement.scrollHeight, main: r(q('#main')),
      out: all('#main *').filter(e => shown(e) && (e.getBoundingClientRect().right > innerWidth + .5 || e.getBoundingClientRect().left < -.5)).length,
      state: typeof cloud !== 'undefined' ? cloud.state : null, ok: typeof CLOUD_OK !== 'undefined' ? CLOUD_OK : null, skip: cloud.skip, about: typeof aboutTab === 'string' ? aboutTab : null,
    };
  };
};
/* 整頁的截圖（不只看得到的那一段） */
const full = async (p, file) => { const H = await p.ev(() => document.documentElement.scrollHeight), W = await p.ev(() => innerWidth);
  const r = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: W, height: H, scale: 1 } }); fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); };
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, (document.querySelector('#main') || document.body).getBoundingClientRect().height].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);
(async () => {
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const help = async p => { await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };

  // =====================================================================
  // 一、還沒登入、第一次來：打開網站就是介紹頁
  // =====================================================================
  const L = await open(be.url + '/', 'landing', { pre: PRE, plans: 0 });
  await help(L);
  let f = await L.ev(() => ({ ...window.__first })), a = await L.ev(() => __land()), r;
  check('L1 first visit, nobody signed in: the landing page is painted at / and nothing else before or after it', eq(f.views, ['landing']) && a.view === 'landing' && a.body && a.state === 'out' && a.ok, { f, view: a.view, state: a.state });
  check('L2 the bar at the top holds only the name and "登入" (with its icon): no tabs, no back button, no sidebar, no second account button; the name is marked as the current page and leads to #/welcome',
    eq(a.bar, [NAME, '登入']) && !a.tabs && !a.back && !a.side && a.tabsOn === 0 && a.chip && a.chip.text === '登入' && a.chip.icon && a.brand === NAME && a.brandHref === '#/welcome' && a.brandCur === 'page', a);
  check('L3 from the top: the name as the heading and one sentence, the risk notice (folded, four sentences inside), the six features, "想開始用了嗎？", the footer',
    a.h1 === NAME && a.line === '幫自己、家人或學生排課表，照著做，每次做了什麼都記下來。' && a.order === 'lhero|wb|lsecs|lcta|lfoot' && a.go === '' && !a.wb.open && a.wb.li === 4 && a.wb.h3 === '開始之前，先做自我檢查' &&
    a.wb.btn === '做自我檢查', { order: a.order, wb: a.wb });
  check('L4 the six features in order, numbered 1–6, each a section named by its heading with one sentence and "在說明裡看" (to #/about), every other one flipped',
    eq(a.secs.map(s => [s.k, s.n, s.h, s.labelled === s.h, s.flip, s.link]), FEATS.map(([k, h], i) => [k, String(i + 1), h, true, i % 2 === 1, '在說明裡看→#/about'])) && a.secs.every(s => s.p.length > 10), a.secs.map(s => [s.k, s.n, s.h, s.flip, s.link]));
  check('L5 four features show a demo clip (only its first picture until play is pressed: poster, preload none, muted, inside the page, no controls yet, a named play button); "家人與教室" and "匯入以前的紀錄" show an icon',
    a.secs.every((s, i) => FEATS[i][2] ? s.v && s.v.poster === `示範/${FEATS[i][2]}.jpg` && s.v.src === `示範/${FEATS[i][2]}.mp4` && s.v.pre === 'none' && s.v.muted && s.v.inline && !s.v.auto && !s.v.controls && s.v.play === '播放示範影片：' + s.h && !s.icon : !s.v && s.icon), a.secs.map(s => [s.k, s.v, s.icon]));
  check('L6 at the bottom: "想開始用了嗎？", one short paragraph, "用 Google 帳號登入" and "先試試看", the line "登入即表示你已閱讀…" with its three links; the footer links 說明, the privacy policy and the terms',
    a.cta && a.cta.h2 === '想開始用了嗎？' && /^登入之後，課表和紀錄存在你的帳號裡/.test(a.cta.p) && a.cta.btns === '用 Google 帳號登入|先試試看' && a.cta.note === '登入即表示你已閱讀風險提醒、隱私權政策和服務條款。' &&
    a.cta.links === '風險提醒,#/about,|隱私權政策,/privacy?lang=zh,_blank|服務條款,/terms?lang=zh,_blank' && a.foot === '說明,#/about,|隱私權政策,/privacy?lang=zh,_blank|服務條款,/terms?lang=zh,_blank', { cta: a.cta, foot: a.foot });

  // ---------- 三種寬度 ----------
  const lay = {};
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) { await L.size(w, hh); await steady(L, w); await L.ev(() => window.scrollTo(0, 0)); lay[w] = await L.ev(() => __land()); await full(L, path.join(OUT, `landing-${w}.png`)); }
  const side = x => x.secs.every(s => Math.abs(s.text[1] + s.text[3] / 2 - (s.media[1] + s.media[3] / 2)) < 40 && (s.flip ? s.text[0] > s.media[0] + s.media[2] : s.text[0] + s.text[2] < s.media[0]));
  const bar = x => x.pos === 'sticky' && x.top[0] === 0 && x.top[2] === x.w && x.top[3] < 80 && Math.abs(x.brandR[1] + x.brandR[3] / 2 - (x.chip.r[1] + x.chip.r[3] / 2)) < 3 && x.chip.r[0] + x.chip.r[2] <= x.w && x.brandR[3] < 30;
  check('L7 1728: one bar across the top (not a sidebar), the name and "登入" on one line at its two ends; the content is one centred column (at most 1200 px); each feature is a card with its text beside its picture, the side swapping every other one; no sideways scrolling',
    bar(lay[1728]) && lay[1728].main[2] <= 1200 && Math.abs(lay[1728].main[0] * 2 + lay[1728].main[2] - 1728) <= 2 && side(lay[1728]) && lay[1728].secs.every(s => s.bg !== 'rgba(0, 0, 0, 0)' && s.bLeft === '1px') && lay[1728].over === 0 && lay[1728].out === 0, lay[1728]);
  check('L8 1280: the same, text and picture side by side; no sideways scrolling', bar(lay[1280]) && side(lay[1280]) && lay[1280].over === 0 && lay[1280].out === 0, lay[1280]);
  const p = lay[390];
  check('L9 390: the bar is one row (the name on one line, "登入" at the right end); no sideways scrolling, nothing sticks out', bar(p) && p.over === 0 && p.out === 0, { top: p.top, brand: p.brandR, chip: p.chip, over: p.over, out: p.out });
  check('L10 390: the features are not wrapped in cards — the picture on top, the text under it, thin lines between them; small number circles; the warning has a thin border',
    p.secs.every(s => s.media[1] + s.media[3] <= s.text[1] + 1 && s.bg === 'rgba(0, 0, 0, 0)' && s.bLeft === '0px' && s.bTop === '1px' && s.num[2] <= 34 && s.media[2] >= 340) && p.wb.border === '1px', p.secs.map(s => ({ k: s.k, media: s.media, text: s.text, bg: s.bg, bTop: s.bTop, bLeft: s.bLeft, num: s.num })));
  check('L11 390: the two buttons at the bottom are stacked, each the full width of the box', p.cta.btnR.length === 2 && p.cta.btnR[0][2] === p.cta.btnR[1][2] && p.cta.btnR[1][1] > p.cta.btnR[0][1] + p.cta.btnR[0][3] - 1 && p.cta.btnR[0][2] >= p.cta.r[2] - 40, p.cta);
  await L.size(1728, 1000); await steady(L, 1728);

  // ---------- 風險提醒：條款那一行的連結就地打開它；自我檢查在這裡做，說明頁看到的是同一份 ----------
  r = await L.ev(async () => { const closed = __land().wb.open; document.querySelector('.lcta .sign-note a[href="#/about"]').click(); await __t.frames(2); await __still();
    const b = document.querySelector('.land .wb').getBoundingClientRect(); return { closed, open: __land().wb.open, hash: location.hash, focus: document.activeElement && document.activeElement.className, inView: b.top >= 0 && b.top < innerHeight }; });
  check('L12 the "風險提醒" link in the line at the bottom opens the notice right there (no page change) and puts the focus on its button', r.closed === false && r.open && (r.hash === '' || r.hash === '#/') && r.focus === 'wb-tog' && r.inView, r);
  r = await L.ev(async () => { await __t.click('做自我檢查', document.querySelector('.land .wb-check')); const m = __t.modal(); const title = m && m.querySelector('.modal-head h2').textContent;
    for (const row of m.querySelectorAll('.pq-row')) row.querySelectorAll('button')[1].click(); await __t.click('好了', m); await __t.frames(2); const x = __land().wb;
    await __to('#/about'); const ab = document.querySelector('.about .wb-check .res').textContent; await __to('#/'); return { title, x, ab }; });
  const today = await L.ev(() => { const d = new Date(); return `${d.getMonth() + 1} 月 ${d.getDate()} 日：`; });
  check('L13 "做自我檢查" opens the same self-check as "說明"; after answering, the box shows the result with the date and "再做一次" (the description is gone), and "說明" shows the same result',
    r.title === '開始前，先看看身體狀況可略過' && r.x.res === today + '可以開始，從輕的開始' && r.x.what === null && r.x.btn === '再做一次' && r.ab === today + '可以開始，從輕的開始', r);

  // ---------- 示範影片：按了才載入，靜音在頁面裡播；離開這一頁就停 ----------
  r = await L.ev(async () => { const s = document.querySelector('.lsec[data-feat="train"]'), v = s.querySelector('video'), b = s.querySelector('.fplay'); b.click(); await __t.until(() => v.currentSrc, 2000);
    const on = { hid: b.hidden, controls: v.controls, muted: v.muted, src: decodeURI(v.currentSrc || '') }; let paused = null; const p0 = v.pause.bind(v); v.pause = () => { paused = true; p0(); }; await __to('#/plans'); return { on, paused }; });
  check('L14 pressing play loads that clip and plays it in the page (controls appear, muted, the round button goes away); leaving the page pauses it', r.on.hid && r.on.controls && r.on.muted && /示範\/train\.mp4$/.test(r.on.src) && r.paused === true, r);

  // ---------- 「在說明裡看」：到說明頁的那個功能；導航列回來了 ----------
  r = await L.ev(async () => { await __to('#/'); const a = [...document.querySelectorAll('.lsec[data-feat="records"] .flinks a')][0]; a.click(); await __t.until(() => document.querySelector('#main .about')); await __t.frames(2);
    const x = __land(); return { hash: x.hash, view: x.view, body: x.body, tabs: x.tabs, about: x.about, panel: (document.querySelector('.bpanels > .fsec.on h2') || {}).textContent, brandCur: x.brandCur }; });
  check('L15 "在說明裡看" under "看成果" opens "說明" on its "紀錄" panel; there the usual nav is back and the name is no longer marked as the current page', r.hash === '#/about' && r.view === 'about' && !r.body && r.tabs && r.about === 'records' && r.panel === '紀錄' && r.brandCur === null, r);
  // 按左上角的名稱：回到介紹頁；瀏覽器的上一頁回到剛才那一頁
  r = await L.ev(async () => { [...document.querySelectorAll('.brand')].find(b => b.getClientRects().length).click(); await __t.until(() => document.querySelector('#main .land')); await __t.frames(2); const x = __land(); history.back(); await __t.until(() => location.hash === '#/about' && document.querySelector('#main .about')); await __t.frames(2);
    return { x: { hash: x.hash, view: x.view, body: x.body, bar: x.bar, cta: x.cta && x.cta.btns }, back: location.hash }; });
  check('L16 pressing the name at the top left from any page opens the landing page (#/welcome) with no nav; the browser\'s back goes back to where you were', r.x.hash === '#/welcome' && r.x.view === 'landing' && r.x.body && eq(r.x.bar, [NAME, '登入']) && r.x.cta === '用 Google 帳號登入|先試試看' && r.back === '#/about', r);

  // ---------- 先試試看：首頁換成訓練計劃，這台裝置記住；名稱還是到介紹頁 ----------
  r = await L.ev(async () => { await __to('#/'); await __t.click('先試試看'); await __t.until(() => document.querySelector('#main .home')); await __t.until(() => __t.find('之後再說')); const tw = tour && tour.step; __t.find('之後再說').click(); await __t.frames(2); const a1 = __land(); await __to('#/welcome'); const a2 = __land(); await __to('#/'); const a3 = __land();
    return { tw, a1: [a1.view, a1.hash, a1.body, a1.tabs, a1.skip], kv: await DB.get('kv', 'aboutSkip'), a2: [a2.view, a2.body, a2.cta && a2.cta.btns, a2.go], a3: [a3.view, a3.body] }; });
  check('L17 "先試試看" goes to the training page with the nav (the device remembers it) and starts the tutorial (its welcome); the name still opens the landing page (still offering to sign in at the bottom, now with the way back to the training page right under the heading), and the home address stays the training page',
    r.tw === 'welcome' && eq(r.a1, ['home', '#/', false, true, true]) && r.kv === true && eq(r.a2, ['landing', true, '用 Google 帳號登入|先試試看', '今天要練什麼？|看訓練計劃→#/']) && eq(r.a3, ['home', false]), r);
  await L.reload(''); await help(L); f = await L.ev(() => ({ ...window.__first }));
  check('L18 opening the site again on that device: the training page, the landing page is never painted', eq(f.views, ['home']), f);

  // =====================================================================
  // 二、登入之後：名稱還是到介紹頁；沒有登入的按鈕，最上面（名稱下面）是回到訓練計劃，練到一半的話直接接著練
  // =====================================================================
  await L.ev(() => __signIn('g-lin', 'lin@example.com', '小林'));
  r = await L.ev(async () => { await __to('#/welcome'); await __t.quiet(); const x = __land(); return { view: x.view, body: x.body, bar: x.bar, chip: x.chip && x.chip.text, go: x.go, cta: x.cta, order: x.order, state: x.state, tabs: x.tabs, back: x.back }; });
  check('L19 signed in, the name opens the same landing page: still no nav, the account button shows the name; right under the heading "今天要練什麼？" with one button to the training page, and no sign-in box at the bottom',
    r.view === 'landing' && r.body && r.state === 'in' && eq(r.bar, [NAME, '小林']) && !r.tabs && !r.back && r.go === '今天要練什麼？|看訓練計劃→#/' && r.cta === null && r.order === 'lhero|lgo|wb|lsecs|lfoot', r);
  for (const w of [1728, 390]) { await L.size(w, w > 600 ? 1000 : 844); await steady(L, w); await L.ev(() => window.scrollTo(0, 0)); await full(L, path.join(OUT, `landing-in-${w}.png`)); }
  await L.size(1728, 1000);
  r = await L.ev(async () => { await __t.click('看訓練計劃'); await __t.until(() => document.querySelector('#main .home')); await __t.frames(2); const x = __land(); return [x.view, x.hash, x.body, x.tabs]; });
  check('L20 "看訓練計劃" goes to the training page with the nav back', eq(r, ['home', '#/', false, true]), r);
  /* 練到一半按了名稱：最上面是還沒做完的那一次（跟訓練計劃上的同一條），可以接著練，也可以直接收掉。以前這裡沒有路回去 */
  r = await L.ev(async () => { const plan = await commitPlanImport(validatePlan(textPlan('居家下肢\n深蹲 3x8\n伏地挺身 3x8').raw)); startSession(plan, plan.sessions[0]); await __t.until(() => /^#\/train\//.test(location.hash) && document.querySelector('#main .big-btn')); const id = location.hash.slice(8);
    await __to('#/'); const home = document.querySelector('.home > .banner'); const h0 = home && home.textContent; await __to('#/welcome'); const a = __land(), b = document.querySelector('.land > .banner'), same = b && b.textContent === h0;
    window.scrollTo(0, 900); await __t.frames(2); const y0 = scrollY; [...document.querySelectorAll('.brand')].find(e => e.getClientRects().length).click(); await __t.frames(2); const y1 = scrollY;
    await __t.click('繼續訓練'); await __t.until(() => document.querySelector('#main .big-btn')); const on = location.hash;
    await __to('#/welcome'); await __t.click('不做了，直接結束'); await __t.until(() => document.querySelector('.land > .lgo')); const z = __land(); return { id, go: a.go, order: a.order, same, y: [y0 > 100, y1], on, left: [...S.logs.values()].filter(l => l.status === 'active').length, hash: z.hash, after: z.go }; });
  check('L20b with a workout left half-way, the same notice as on the training page is right under the heading: "繼續訓練" goes straight back to it; "不做了，直接結束" ends it (nothing done: the empty record goes away): the notice says so in the same place, with "復原", and the way to the training page comes under it',
    r.go === '有一次訓練還沒做完|不做了，直接結束|繼續訓練→#/train/' + r.id && r.order === 'lhero|banner|wb|lsecs|lfoot' && r.same && r.on === '#/train/' + r.id && r.left === 0 && r.hash === '#/welcome' && r.after === '已取消這次訓練|復原 / 今天要練什麼？|看訓練計劃→#/', r);
  check('L20c pressing the name while already on the landing page goes back to its top', eq(r.y, [true, 0]), r.y);
  r = await L.ev(async () => { const plan = [...S.plans.values()].pop(); startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .big-btn')); const id = location.hash.slice(8); await __to('#/welcome'); document.querySelectorAll('#toast-root > *').forEach(t => t.remove());
    await __t.click('不做了，直接結束'); await __t.until(() => document.querySelector('.land > .lgo')); const g = document.querySelector('.land > .ban-gone'), text = g && g.textContent; g.querySelector('.btn').click(); await __t.until(() => document.querySelector('.land > .banner:not(.ban-gone)')); const back = [location.hash, S.logs.has(id) && S.logs.get(id).status, __land().go];
    document.querySelector('.land > .banner .btn-line').click(); await __t.until(() => document.querySelector('.land > .lgo')); return { id, text, back, left: S.logs.has(id) }; });
  check('L20d ended by mistake: the notice itself turns into "已取消這次訓練｜復原", and "復原" brings the workout and its notice back on the same page', r.text === '已取消這次訓練復原' && eq(r.back, ['#/welcome', 'active', '有一次訓練還沒做完|不做了，直接結束|繼續訓練→#/train/' + r.id]) && r.left === false, r);
  r = await L.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); await __to('#/welcome'); await __t.quiet(); const x = __land(); return { state: x.state, cta: x.cta && x.cta.btns, chip: x.chip && x.chip.text }; });
  check('L21 signing out while on it brings the sign-in buttons back at the bottom', r.state === 'out' && r.cta === '用 Google 帳號登入|先試試看' && r.chip === '登入', r);

  // =====================================================================
  // 三、直接打開檔案（沒有雲端）：名稱一樣到介紹頁，只列這裡用得到的四個功能，沒有登入、沒有隱私權政策和服務條款的連結
  // =====================================================================
  const F = await open(path.join(SITE_DIR, '運動筆記.html'), 'landingF', { pre: PRE });
  await F.ev(HELP); f = await F.ev(() => ({ ...window.__first }));
  r = await F.ev(async () => { const home = __land().view; await __to('#/welcome'); return { home, ...__land() }; });
  const posters = await F.ev(() => Promise.all([...document.querySelectorAll('.lmedia video')].map(v => new Promise(res => { const i = new Image(); i.onload = () => res(i.naturalWidth); i.onerror = () => res(0); i.src = v.poster; }))));
  check('L22 the file opened directly: the home page is the training page as before; the name opens the landing page with the four features that work there (no family and classes, no AI connector), the posters load from the 示範 folder, no sign-in, the footer only links 說明',
    eq(f.views, ['home']) && r.home === 'home' && r.view === 'landing' && r.ok === false && eq(r.secs.map(s => s.k), ['plans', 'train', 'records', 'import']) && eq(r.secs.map(s => s.n), ['1', '2', '3', '4']) && posters.length === 3 && posters.every(x => x > 0) &&
    eq(r.bar, [NAME]) && r.go === '今天要練什麼？|看訓練計劃→#/' && r.cta === null && r.foot === '說明,#/about,', { f, home: r.home, view: r.view, secs: r.secs.map(s => s.k), posters, bar: r.bar, go: r.go, cta: r.cta, foot: r.foot });
  const fo = []; for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) { await F.size(w, hh); await steady(F, w); fo.push(await F.ev(() => [__land().over, __land().out])); }
  check('L23 …no sideways scrolling at the three widths', fo.every(x => x[0] === 0 && x[1] === 0), fo);
  await F.close();
  /* 平板和小筆電的寬度：風險提醒那句話以前被擠成一個字一行（說明頁 900 寬的日文高 1,990 點） */
  const nar = await Promise.all(['zh', 'en', 'ja'].map(async lang => { const G = await open(path.join(SITE_DIR, '運動筆記.html') + '?lang=' + lang, 'landingG' + lang), out = [];
    for (const hash of ['#/welcome', '#/about']) { await G.ev(async h => { location.hash = h; await new Promise(r => setTimeout(r, 300)); }, hash);
      for (const w of [701, 768, 900, 1000, 1024, 1280]) { await G.size(w, 900); await steady(G, w); out.push([hash, w, ...(await G.ev(() => { const b = document.querySelector('.wb').getBoundingClientRect(), s = document.querySelector('.wb-short').getBoundingClientRect(), t = [...document.querySelectorAll('.btabs .rtab')].filter(e => { const g = document.createRange(); g.selectNodeContents(e); const x = g.getBoundingClientRect(), y = e.getBoundingClientRect(); return x.left < y.left - .5 || x.right > y.right + .5; }).length;
        return [Math.round(b.height), Math.round(s.width), t, document.documentElement.scrollWidth - innerWidth]; }))]); } }
    await G.close(); return { lang, bad: out.filter(x => x[2] > 230 || x[3] < 260 || x[4] || x[5] > 0), out }; }));
  check('L24 zh, en, ja between 701 and 1280 wide (landing page and "說明"): the sentence of the risk notice keeps at least 260px, the notice stays under 230px high, no tab label sticks out of its button', nar.every(x => !x.bad.length), nar.map(x => [x.lang, x.bad]));

  const errs = L.errs.filter(e => !/404|403|401|Failed to load resource|permission-denied|unauthenticated/.test(e));
  check('Z no script errors', errs.length === 0, errs);
  await L.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

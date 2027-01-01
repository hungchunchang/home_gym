// 導航列：電腦是左側欄（最上面 ☰ 和名稱，「說明」「設定」固定在最下面；按 ☰ 收成一排圖示、記在這台裝置上）；手機是上面一條（☰、這一頁的名稱、帳號），選單從左邊滑出來。
// 「‹ 上一頁」只在點進去的頁面出現；字的大小（手機 15／16／18、電腦 17／19／22）；捲軸的位置一直留著。還有網站圖示、新增課表（放在網站上的那一份最上面是「請 AI 排課表」，其他方式在下面）、設定「連接的 AI」到說明頁的「看做法」、「匯入課表」這個名字。
// 位置都在這一頁自己量：同一種寬高、字級、分頁組合下，換頁、登入前後、開關視窗，導航列和內容那一欄都要在第一次量到的地方。
// 兩種開法都看：直接開檔案（沒有雲端）、放在網站上（接本機的後端：專案的 server/dev.mjs；資料庫是這一次新開的暫存檔）。
// 帳號和資料都是假的；只連 127.0.0.1；瀏覽器是無頭、靜音的，朗讀也擋掉。
//   node test/web/cf_nav.js      CF_PORT=後端的埠（預設 9740）  SITE_DIR、DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它們）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const { open, sleep } = require('./lib/cdp.js'); const { backend, front, HELP, ROOT } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_nav');
const ICONS = path.join(ROOT, 'icons');
const PORT = +(process.env.CF_PORT || 9740);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b, d = 0.6) => Math.abs(a - b) <= d;
const PRE = `(() => { try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices() { return []; }, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false } }); } catch (e) {} })();
  /* 第一個畫面（內容第一次畫出來）的時候：側欄是不是已經收起來、有多寬 */
  (() => { const mo = new MutationObserver(() => { const m = document.querySelector('#main > *'); if (!m || window.__firstPaint) return; const t = document.querySelector('#topbar');
    window.__firstPaint = { rail: document.body.classList.contains('rail'), side: Math.round(t.getBoundingClientRect().width), main: Math.round(document.querySelector('#main').getBoundingClientRect().left) }; mo.disconnect(); }); mo.observe(document, { childList: true, subtree: true }); })();`;

/* 網頁裡用的小工具 */
const NAVHELP = () => {
  const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width || b.height ? [b.left, b.top, b.width, b.height].map(v => Math.round(v * 10) / 10) : null; };
  /* 導航列、內容那一欄、帳號那一顆，現在各在哪裡 */
  window.__nav = () => {
    const tb = document.querySelector('#topbar'), dr = document.querySelector('#drawer'), nav = document.querySelector('#tabs'), tabs = [...nav.querySelectorAll('.tab')], cw = document.documentElement.clientWidth;
    const vis = s => { const e = document.querySelector(s); return e && !e.hidden && e.getClientRects().length ? r(e) : null; }, title = document.querySelector('#tb-title').getBoundingClientRect();
    return {
      brand: r(document.querySelector('#drawer .brand')), head: r(document.querySelector('.dr-head')), side: r(document.querySelector('#side-btn')), tabs: Object.fromEntries(tabs.map(t => [t.dataset.tab, r(t)])),
      shown: tabs.filter(t => t.getClientRects().length).map(t => t.textContent.trim()), dom: tabs.map(t => t.dataset.tab).join(','),
      main: r(document.querySelector('#main')), strip: r(document.querySelector('#acctbar')), acct: vis('#acct-d'), acctM: vis('#acct-m'), topbar: r(tb), bar: r(document.querySelector('.tb-in')), menu: r(document.querySelector('#menu-btn')),
      title: [title.left, title.top, title.width, title.height].map(v => Math.round(v * 10) / 10), titleMid: Math.round(((title.left + title.right) / 2 - cw / 2) * 10) / 10, titleText: document.querySelector('#tb-title').textContent,
      backM: vis('#back-m'), backD: vis('#back-d'), back: [...document.querySelectorAll('.back-link')].filter(b => !b.hidden && b.getClientRects().length).map(b => b.textContent.trim()).join(''),
      sh: tb.scrollHeight, ch: tb.clientHeight, sw: tb.scrollWidth, cw: tb.clientWidth, navSh: nav.scrollHeight, navCh: nav.clientHeight, oy: getComputedStyle(tb).overflowY, navOy: getComputedStyle(nav).overflowY,
      pos: getComputedStyle(tb).position, padB: parseFloat(getComputedStyle(dr).paddingBottom), gap: parseFloat(getComputedStyle(nav).rowGap) || 0,
      docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth, vh: innerHeight, vw: innerWidth, fs: getComputedStyle(document.documentElement).fontSize,
      on: tabs.filter(t => t.classList.contains('on')).map(t => t.dataset.tab).join(','), cur: tabs.filter(t => t.hasAttribute('aria-current')).map(t => t.dataset.tab + '=' + t.getAttribute('aria-current')).join(','),
      tabCss: tabs.filter(t => t.getClientRects().length).map(t => { const c = getComputedStyle(t); return [t.dataset.tab, c.fontSize, c.fontWeight, c.color, c.backgroundColor, c.borderRadius, c.padding, !!t.querySelector('svg')].join('|'); }),
      rail: document.body.classList.contains('rail'), open: document.body.classList.contains('menu-open'), shut: getComputedStyle(dr).visibility === 'hidden', expanded: document.querySelector('#menu-btn').getAttribute('aria-expanded'),
      hash: location.hash, intro: !!document.querySelector('#main .about, #main .land'), landing: document.body.classList.contains('landing'), mode: typeof aboutMode === 'function' ? aboutMode() : null, cloud: typeof CLOUD_OK !== 'undefined' ? CLOUD_OK : null, state: cloud.state, owner: !!cloud.owner,
    };
  };
  window.__font = k => { S.settings.fontScale = k; applySettings(); };
  window.__focusBrand = () => { document.querySelector('#drawer .brand').focus(); return document.activeElement === document.querySelector('#drawer .brand'); };
  window.__focus = s => { document.querySelector(s).focus(); return document.activeElement === document.querySelector(s); };
  window.__active = () => { const a = document.activeElement; return a && a !== document.body ? { text: a.textContent.trim().slice(0, 30), id: a.id || null, tab: a.dataset ? a.dataset.tab || null : null, inBar: !!a.closest('#topbar'), inDrawer: !!a.closest('#drawer'), top: Math.round(a.getBoundingClientRect().top), left: Math.round(a.getBoundingClientRect().left) } : null; };
  /* 選單打開之後：抽屜在哪裡、灰色的那一層、後面的內容能不能按 */
  window.__drawer = () => { const d = document.querySelector('#drawer').getBoundingClientRect(), sc = document.querySelector('#scrim').getBoundingClientRect(), tabs = [...document.querySelectorAll('#tabs .tab')].filter(t => t.getClientRects().length), sep = document.querySelector('.tabs-sep').getBoundingClientRect();
    const x = document.querySelector('#drawer-x').getBoundingClientRect(), br = document.querySelector('#drawer .brand').getBoundingClientRect();
    return { left: Math.round(d.left), w: Math.round(d.width), top: Math.round(d.top), h: Math.round(d.height), scrim: [Math.round(sc.left), Math.round(sc.top), Math.round(sc.width), Math.round(sc.height)], scrimOn: getComputedStyle(document.querySelector('#scrim')).visibility === 'visible',
      vis: getComputedStyle(document.querySelector('#drawer')).visibility, inert: document.querySelector('#main').inert && document.querySelector('.tb-in').inert, names: tabs.map(t => t.textContent.trim()),
      col: tabs.every((t, i) => i === 0 || t.getBoundingClientRect().top >= tabs[i - 1].getBoundingClientRect().bottom - .5) && new Set(tabs.map(t => Math.round(t.getBoundingClientRect().left))).size === 1,
      sepAbove: (() => { const ab = tabs.find(t => t.dataset.tab === 'about'), up = tabs.filter(t => !['about', 'settings'].includes(t.dataset.tab)).pop(); return sep.top >= up.getBoundingClientRect().bottom && sep.bottom <= ab.getBoundingClientRect().top + .5 && sep.width > 200 && getComputedStyle(document.querySelector('.tabs-sep')).borderTopWidth === '1px'; })(),
      bottom: Math.round(tabs[tabs.length - 1].getBoundingClientRect().bottom), head: { brandLeft: Math.round(br.left - d.left), xRight: Math.round(d.right - x.right), sameRow: Math.abs((br.top + br.bottom) / 2 - (x.top + x.bottom) / 2) < 1 },
      y: Math.round(scrollY), overflow: getComputedStyle(document.body).overflow, expanded: document.querySelector('#menu-btn').getAttribute('aria-expanded') };
  };
  /* 側欄收起來的時候：滑鼠停在某一個圖示上，旁邊出現的名稱 */
  window.__tip = async k => { const a = document.querySelector(`#tabs [data-tab="${k}"]`); a.dispatchEvent(new PointerEvent('pointerenter')); await __t.frames(1); const t = document.querySelector('.rail-tip'), ar = a.getBoundingClientRect(), tr = t && !t.hidden ? t.getBoundingClientRect() : null;
    const o = tr ? { text: t.textContent, right: tr.left >= ar.right, mid: Math.abs((tr.top + tr.bottom) / 2 - (ar.top + ar.bottom) / 2) < 1 } : null; a.dispatchEvent(new PointerEvent('pointerleave')); await __t.frames(1); return { tip: o, gone: !t || t.hidden }; };
  /* 網站圖示：三個連結都要是寫在檔案裡的圖（不用另外帶圖檔）、解得開；畫成 64×64 看幾個點的顏色，和綠色、白色各佔多少 */
  window.__icons = async () => {
    const out = [];
    for (const l of document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')) {
      const img = new Image(); const ok = await new Promise(res => { img.onload = () => res(true); img.onerror = () => res(false); img.src = l.href; });
      let px = null;
      if (ok) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64); const at = (x, y) => [...g.getImageData(x, y, 1, 1).data];
        const all = g.getImageData(0, 0, 64, 64).data; let blue = 0, white = 0, opaque = 0;
        for (let i = 0; i < all.length; i += 4) { if (all[i + 3] === 255) opaque++; if (Math.abs(all[i] - 31) <= 3 && Math.abs(all[i + 1] - 79) <= 3 && Math.abs(all[i + 2] - 191) <= 3 && all[i + 3] === 255) blue++; if (all[i] >= 250 && all[i + 1] >= 250 && all[i + 2] >= 250 && all[i + 3] === 255) white++; }
        px = { corner: at(1, 1), tile: at(32, 5), house: at(32, 20), bar: at(32, 40), blue: blue / 4096, white: white / 4096, opaque: opaque === 4096 }; }
      out.push({ rel: l.rel, type: l.type, sizes: l.getAttribute('sizes'), inline: l.href.startsWith('data:'), href: l.href, ok, w: img.naturalWidth, h: img.naturalHeight, px });
    }
    return out;
  };
  /* 「新增課表」那個視窗：每一排的字、按鈕，和它們在視窗裡的位置 */
  window.__ways = () => {
    const m = __t.modal(); if (!m) return null; const mr = m.getBoundingClientRect(), body = m.querySelector('.modal-body');
    const rel = (el, box) => { const a = box.getBoundingClientRect(), b = el.getBoundingClientRect(); return [b.left - a.left, b.top - a.top, b.width, b.height].map(v => Math.round(v * 10) / 10); };
    const rows = [...m.querySelectorAll('.way-row')].filter(w => !w.hidden).map(w => ({ title: w.querySelector('strong').textContent, btns: [...w.querySelectorAll('button')].map(b => b.textContent), cls: [...w.querySelectorAll('button')].map(b => b.className).join(','),
      seen: w.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 0.5 && w.getBoundingClientRect().top >= body.getBoundingClientRect().top - 0.5, at: rel(w, m), bt: [...w.querySelectorAll('button')].map(b => rel(b, w)), kids: w.children.length, text: w.textContent, right: Math.round((w.getBoundingClientRect().right - w.querySelector('button:last-of-type').getBoundingClientRect().right) * 10) / 10 }));
    return { title: m.querySelector('h2').textContent, top3: [...m.querySelectorAll('.add-way')].map(b => b.textContent), rows, box: [mr.left, mr.top, mr.width, mr.height].map(v => Math.round(v * 10) / 10), mid: Math.round((mr.top + mr.height / 2) * 10) / 10, vw: innerWidth, vh: innerHeight,
      maxH: Math.round((innerHeight - 2 * parseFloat(getComputedStyle(document.documentElement).fontSize)) * 10) / 10, footSeen: m.querySelector('.modal-foot').getBoundingClientRect().bottom <= innerHeight, fits: mr.left >= 0 && mr.right <= innerWidth + 0.5 && mr.top >= 0 && mr.bottom <= innerHeight + 0.5, inner: body.scrollHeight - body.clientHeight, innerX: body.scrollWidth - body.clientWidth,
      foot: [...m.querySelectorAll('.modal-foot > *')].map(b => b.textContent), over: __t.overflow(), bodyText: body.textContent, notes: (m.querySelector('.aip-other') || body).querySelectorAll('p, small, .muted, .small').length,
      aip: (a => a ? { head: a.querySelector('.aip-h h2').textContent, btns: [...a.querySelectorAll('.aip-apps button, :scope > .btn')].map(b => b.textContent), seen: a.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 0.5 && a.getBoundingClientRect().top >= body.getBoundingClientRect().top - 0.5, at: rel(a, m) } : null)(m.querySelector('.aip')) };
  };
  window.__openAdd = async hash => { if (hash) await __t.go(hash, 450); const b = [...document.querySelectorAll('#main button')].find(x => x.textContent.trim() === '＋ 新增課表' && x.getClientRects().length); if (!b) throw new Error('找不到「＋ 新增課表」'); b.click(); await __t.until(() => __t.modal() && __t.modal().querySelector('.way-row'), 1000, 15); await __t.idle(300); const lk = __t.find('連接 AI', __t.modal()); if (lk && lk.getClientRects().length) { lk.click(); await __t.idle(200); } return __ways(); };
  window.__closeModal = async () => { const m = __t.modal(); if (m) { await __t.click('關閉', m); } };
  /* 設定「連接的 AI」裡指令列工具的「看做法」：記下換頁後第一個畫面的捲動位置，和穩定之後的 */
  window.__howBtn = () => { const c = [...document.querySelectorAll('#main .card')].find(c => (c.querySelector('h2') || {}).textContent === '連接的 AI'); return c ? __t.find('看做法', c) : null; };
  window.__jump = async () => {
    const b = __howBtn(); if (!b) throw new Error('找不到「看做法」');
    const ys = [], from = location.hash, y0 = Math.round(scrollY);
    window.addEventListener('hashchange', () => requestAnimationFrame(() => ys.push(Math.round(scrollY))), { once: true });
    // 換頁後第一個畫面記過了，再等捲動和畫面都停下來（最多 0.8 秒），記穩定之後的位置
    b.click(); await __t.until(() => ys.length, 800, 15); await __t.idle(800, 100); ys.push(Math.round(scrollY));
    return { from, y0, ys, ...__where() };
  };
  window.__where = () => {
    const c = document.querySelector('#main .ab-connect'), row = document.querySelector('#ab-b-connect'), fold = !!row && row.offsetParent !== null, hd = c && (fold ? row : c.querySelector('h2')), tb = document.querySelector('#topbar'), sticky = getComputedStyle(tb).position === 'sticky';
    const hr = hd && hd.getBoundingClientRect(), cr = c && c.getBoundingClientRect();
    return { hash: location.hash, modal: !!__t.modal(), has: !!c, head: c ? c.querySelector('h2').textContent : null, focus: !!hd && document.activeElement === hd, tabindex: fold ? '-1' : hd ? hd.getAttribute('tabindex') : null, fold,
      hTop: hr ? Math.round(hr.top) : null, hBottom: hr ? Math.round(hr.bottom) : null, cTop: fold ? Math.round(hr.top) + 16 : cr ? Math.round(cr.top) : null, bar: sticky ? Math.round(tb.getBoundingClientRect().bottom) : 0, sticky,
      vh: innerHeight, y: Math.round(scrollY), maxY: Math.round(document.documentElement.scrollHeight - innerHeight), on: [...document.querySelectorAll('#tabs .tab.on')].map(t => t.dataset.tab).join(','),
      over: __t.overflow(), ring: hd ? getComputedStyle(hd).outlineStyle : null, feat: typeof aboutTab === 'string' ? aboutTab : null, vis: c ? getComputedStyle(c).visibility : null, back: [...document.querySelectorAll('.back-link')].filter(b => !b.hidden).length };
  };
};
/* 側欄收起來記在 localStorage：不用 P.reload（先到 about:blank 再回來），用瀏覽器自己的「重新載入」，跟人按的一樣 */
const softReload = async (P, hash) => {
  await P.ev(h => { history.replaceState(null, '', h); }, hash); await P.send('Page.reload', {}); await sleep(150);
  for (let i = 0; i < 200; i++) { if (await P.ev(() => typeof S !== 'undefined' && !!S.plans && !!document.querySelector('#main > *') && !!document.querySelector('#menu-btn svg')).catch(() => false)) break; await sleep(25); }
  await P.inject();
};
const key = async (P, k, vk) => { const base = { key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }; await P.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await P.ev(() => __t.idle(120)); };
const bottom = t => t[1] + t[3];
const topKeys = m => Object.keys(m.tabs).filter(k => m.tabs[k] && k !== 'about' && k !== 'settings');

/* 同一種寬高、字級、分頁組合（和側欄有沒有收起來），第一次量到的位置；之後再量（換了頁、登入了、關了視窗）要一模一樣 */
const seen = new Map();
const stable = n => {
  const k = [n.vw, n.vh, n.fs, n.rail, n.shown.join(' ')].join('|');
  /* 手機：看得到的那一條（☰、帳號的右邊和高度）和內容；關著的選單裡面（登入之後多了一張誰登入著的卡片）不算。電腦：整個側欄、內容上面那一條和內容 */
  const v = JSON.stringify(n.bar ? { bar: n.bar, menu: n.menu, acctM: n.acctM && Math.round(n.acctM[1] + n.acctM[3] / 2), main: n.main && n.main.slice(0, 3), pos: n.pos }
    : { brand: n.brand, head: n.head, tabs: n.tabs, topbar: n.topbar, strip: n.strip, acct: n.acct, main: n.main && n.main.slice(0, 3), sh: n.sh, ch: n.ch, sw: n.sw, pos: n.pos });
  if (!seen.has(k)) { seen.set(k, v); return { ok: true, first: true }; }
  return { ok: seen.get(k) === v, first: false, was: seen.get(k) };
};
/* 每一個分頁長得一樣（字的大小、粗細、顏色、底色、圓角、留白），只有現在這一頁的那一個顏色不同 */
const looks = n => { const rows = n.tabCss.map(c => c.split('|')), cur = n.on.split(','), rest = rows.filter(r => !cur.includes(r[0])), all = rows.map(r => [r[1], r[5], r[6], r[7]].join('|'));
  return rest.every(r => r.slice(1).join('|') === rest[0].slice(1).join('|')) && new Set(all).size === 1; };
/* 電腦版、放得下：最上面一排是 ☰ 和名稱；每個分頁一樣寬一樣高、在同一欄；上面那幾個照順序排、間隔一樣；「說明」「設定」貼在最下面；左側欄沒有捲軸；
   內容那一欄、內容上面那一條（上一頁、帳號）都在側欄的右邊；沒有上一頁；手機上面那一條不出現 */
const pinned = (name, n) => {
  const top = topKeys(n), lastTop = top[top.length - 1], T = n.tabs, col = [...top, 'about', 'settings'].map(k => T[k]);
  const column = col.every(t => t && t[0] === col[0][0] && t[2] === col[0][2] && t[3] === col[0][3]);
  const stacked = top.every((k, i) => i === 0 || near(T[k][1], bottom(T[top[i - 1]]) + n.gap)) && T[top[0]][1] >= bottom(n.head) - 0.6;
  const atBottom = near(bottom(T.settings), n.vh - n.padB) && near(bottom(T.about) + n.gap, T.settings[1]) && T.about[1] >= bottom(T[lastTop]) + n.gap - 0.6;
  const noBar = n.sh <= n.ch && n.sw <= n.cw && n.navSh <= n.navCh && n.docOver === 0;
  const headRow = n.rail ? !!n.side && !n.brand : !!n.side && !!n.brand && near(n.side[1] + n.side[3] / 2, n.brand[1] + n.brand[3] / 2, 1) && n.brand[0] >= n.side[0] + n.side[2] - 0.6 && n.brand[0] + n.brand[2] <= n.topbar[0] + n.topbar[2] - 1;
  const right = n.topbar[0] + n.topbar[2];
  const side = n.pos === 'fixed' && n.main[0] >= right - 0.6 && near(n.strip[0], right, 0.6) && !n.bar && !n.back && looks(n), st = stable(n);
  check(name + ': ☰ and the name on the top row; every tab the same size in one column, the upper ones in order at an even gap, "說明" and "設定" sit at the very bottom, no scrollbar in the sidebar, the content column and the strip above it to its right; ' + (st.first ? 'first measurement at this size' : 'sidebar, content column and account chip exactly where they were at this size before'),
    column && stacked && atBottom && noBar && headRow && side && st.ok, { column, stacked, atBottom, noBar, headRow, side, stable: st.ok, shown: n.shown, fs: n.fs, vh: n.vh, padB: n.padB, tabs: n.tabs, head: n.head, brand: n.brand, sideBtn: n.side, sh: n.sh, ch: n.ch, main: n.main, strip: n.strip, back: n.back, was: st.was });
  return { free: Math.round(T.about[1] - bottom(T[lastTop]) - n.gap), shown: n.shown.join(' ') };
};
/* 手機和窄螢幕：上面一條是一排（☰ 在左、這一頁的名稱在正中間、帳號在右），高 3.25 個字；分頁都在關著的選單裡、一個接一個往下排；不會橫向溢出；跟這個大小第一次量到的一樣 */
const barOk = n => { const fs = parseFloat(n.fs), mid = b => b[1] + b[3] / 2;
  return n.pos === 'sticky' && near(n.bar[3], Math.round(3.25 * fs * 10) / 10, 1) && n.menu[0] <= 8 && near(mid(n.menu), mid(n.bar), 1) && near(mid(n.title), mid(n.bar), 1) && Math.abs(n.titleMid) <= 1
    && (!n.acctM || (near(mid(n.acctM), mid(n.bar), 1) && n.acctM[0] + n.acctM[2] <= n.vw && n.acctM[0] >= n.title[0] + n.title[2])) && n.shut && !n.open && n.expanded === 'false' && n.strip === null; };
const same = (name, n, extra = true) => {
  const t = n.shown.length ? Object.values(n.tabs).filter(Boolean) : [];
  const order = t.every((b, i) => i === 0 || b[1] >= t[i - 1][1] + t[i - 1][3] - 0.6);
  const st = stable(n), bar = barOk(n);
  check(name + (st.first ? '' : ' (and exactly where it was at this size before)'), order && bar && n.docOver <= 0 && looks(n) && st.ok && extra, { order, bar, docOver: n.docOver, looks: looks(n), stable: st.ok, shown: n.shown, pos: n.pos, fs: n.fs, barRect: n.bar, menu: n.menu, title: n.title, titleMid: n.titleMid, acctM: n.acctM, shut: n.shut, main: n.main, was: st.was });
};
/* 側欄的寬高、位置都量完之後，換頁前後：側欄收起來的時候，每一個分頁是一顆圖示（名字只給讀螢幕的人），在同一條中線上 */
const railOk = n => { const T = Object.values(n.tabs).filter(Boolean), fs = parseFloat(n.fs);
  return n.rail && near(n.topbar[2], Math.round(4.6 * fs * 10) / 10, 1) && T.every(t => near(t[2], Math.round(3.2 * fs * 10) / 10, 1) && near(t[0] + t[2] / 2, n.topbar[0] + n.topbar[2] / 2 - 0.5, 1.5)) && !n.brand && near(n.side[0] + n.side[2] / 2, n.topbar[0] + n.topbar[2] / 2 - 0.5, 1.5) && n.main[0] >= n.topbar[0] + n.topbar[2] - 0.6 && near(n.strip[0], n.topbar[0] + n.topbar[2], 0.6); };
const SIX = ['訓練計劃', '課表', '動作影片', '紀錄', '遊戲', '商店', '說明', '設定'], EIGHT = ['訓練計劃', '課表', '動作影片', '紀錄', '遊戲', '商店', '社群', '說明', '設定']   // 12-31 多了「商店」（名稱照舊，數目是八個、九個）;
const WAY3 = ['請自己電腦上的 AI 排=自己電腦上的 AI'], WAY_B = '先試一個動作=呼吸 1 分鐘';
const WAY3C = WAY3, TOP3 = ['貼上我的課表', '請 AI 排', '自己加動作'];   // 最上面三個一樣大的按鈕
const ways = d => d ? d.rows.map(w => w.title + '=' + w.btns.join('|')) : null;
/* 視窗裡一排一排由上往下、不重疊，每一排一樣寬、靠同一邊；視窗在畫面裡、左右置中 */
const dialogOk = d => d.fits && d.innerX <= 0 && near(d.box[0] + d.box[2] / 2, d.vw / 2, 1) && d.rows.every((w, i) => w.at[0] === d.rows[0].at[0] && w.at[2] === d.rows[0].at[2] && (i === 0 || w.at[1] >= d.rows[i - 1].at[1] + d.rows[i - 1].at[3] - 0.6));

(async () => {
  const PF = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'plan-format.mjs')).href);
  // ================= 一、直接開檔案（沒有雲端） =================
  const NF = await open(path.join(SITE_DIR, '運動筆記.html'), 'navNF', { pre: PRE });
  await NF.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await NF.ev(NAVHELP);
  let n = await NF.ev(() => __nav());
  check('F0 opened as a plain file: no cloud, six tabs, "說明" is one of them, title unchanged', n.cloud === false && eq(n.shown, SIX) && n.dom === 'home,plans,library,stats,game,shop,social,about,settings' && await NF.ev(() => document.title) === 'HomeGym家裡健身', { shown: n.shown, dom: n.dom });
  let info = pinned('F1 file, 1728×1000', n);
  check('F1b at 1728×1000 there is real empty space between "紀錄" and "說明" (the two are pushed down, not just reordered)', info.free > 200, info);
  await NF.size(1280, 800); n = await NF.ev(() => __nav()); pinned('F2 file, 1280×800', n);
  await NF.size(390, 844); n = await NF.ev(() => __nav());
  same('F3 file, 390×844: one row at the top (☰, the page name, nothing else here: no account on a plain file), 52px instead of the old 185px; the tabs wait in the closed menu, "說明" and "設定" last', n, n.bar[3] === 52 && n.titleText === '訓練計劃' && eq(n.shown.slice(-2), ['說明', '設定']) && !n.acctM && n.back === '');
  const pull = await NF.ev(() => ({ html: getComputedStyle(document.documentElement).overscrollBehaviorY, body: getComputedStyle(document.body).overscrollBehaviorY, pos: getComputedStyle(document.querySelector('#topbar')).position }));
  check('F3a 390: pulling down at the top of the page does not drag the bar down with it (no overscroll on the page itself: it has to be on html, not body)', eq(pull, { html: 'none', body: 'auto', pos: 'sticky' }), pull);
  // 手機上畫面固定大小：viewport 鎖住、觸控的裝置只能捲不能縮放、iPhone 的兩指手勢擋掉；沒有觸控的電腦不受影響
  const zoom = () => NF.ev(() => { const e = new Event('gesturestart', { bubbles: true, cancelable: true }); document.querySelector('#main').dispatchEvent(e);
    return { ta: getComputedStyle(document.documentElement).touchAction, blocked: e.defaultPrevented, vp: document.querySelector('meta[name=viewport]').content }; });
  const zPc = await zoom();
  await NF.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); await NF.send('Emulation.setEmulatedMedia', { features: [{ name: 'pointer', value: 'coarse' }] });
  const zPh = await zoom();
  await NF.send('Emulation.setTouchEmulationEnabled', { enabled: false }); await NF.send('Emulation.setEmulatedMedia', { features: [] });
  check('F3z on a phone the page keeps its size: viewport locked at 1, touch only scrolls (no pinch, no double-tap zoom), the iPhone pinch gesture is stopped; a computer without touch is left alone',
    /maximum-scale=1\b/.test(zPh.vp) && /user-scalable=no/.test(zPh.vp) && zPh.ta === 'pan-x pan-y' && zPh.blocked && zPc.ta === 'auto' && !zPc.blocked, { zPc, zPh });
  await NF.size(899, 800); n = await NF.ev(() => __nav());
  same('F3b file, 899 wide (just under the sidebar width): still the bar at the top', n, n.fs === '19px');
  await NF.size(900, 800); n = await NF.ev(() => __nav()); pinned('F3c file, 900×800 (narrowest sidebar)', n);
  // 字的大小：手機 15／16／18（預設 16），電腦 17／19／22
  const fsz = [];
  for (const [w, hh] of [[390, 844], [1728, 1000]]) { await NF.size(w, hh); for (const k of ['m', 'l', 'xl']) fsz.push(await NF.ev(k => { __font(k); return getComputedStyle(document.documentElement).fontSize; }, k)); }
  await NF.ev(() => __font('l'));
  const defFs = await NF.ev(() => DEFAULT_SETTINGS.fontScale);
  check('F3d text size: phone 15 / 16 / 18 px (standard / large / largest), desktop unchanged 17 / 19 / 22; the default is "large" (16 on the phone, 19 on the desktop)', eq(fsz, ['15px', '16px', '18px', '17px', '19px', '22px']) && defFs === 'l', { fsz, defFs });
  // 字放到最大
  await NF.ev(() => __font('xl'));
  await NF.size(1728, 1000); n = await NF.ev(() => __nav()); pinned('F4 file, largest text, 1728×1000', n);
  check('F4a the text really is at its largest (22px)', n.fs === '22px', n.fs);
  await NF.size(1280, 800); n = await NF.ev(() => __nav()); pinned('F4b file, largest text, 1280×800', n);
  await NF.size(390, 844); n = await NF.ev(() => __nav());
  same('F4c file, largest text, 390×844: the bar is still one row (59px at 18px text)', n, n.fs === '18px' && n.bar[3] === 58.5);
  await NF.ev(() => __font('l'));
  // 視窗不夠高：整欄一起捲
  await NF.size(1280, 420); n = await NF.ev(() => __nav());
  check('F5 file, 1280×420 (sidebar taller than the window): nothing is pushed anywhere, the whole sidebar scrolls, the tab list has no scrollbar of its own', n.pos === 'fixed' && n.sh > n.ch && n.oy === 'auto' && n.navSh <= n.navCh && n.navOy === 'visible' && n.docOver === 0, { sh: n.sh, ch: n.ch, oy: n.oy, navSh: n.navSh, navCh: n.navCh });
  let sc = await NF.ev(() => { const tb = document.querySelector('#topbar'); tb.scrollTop = 9999; const s = [...document.querySelectorAll('#tabs .tab')].pop().getBoundingClientRect(); const o = { top: tb.scrollTop, max: tb.scrollHeight - tb.clientHeight, bottom: Math.round(s.bottom), vh: innerHeight }; tb.scrollTop = 0; return o; });
  check('F5b scrolled to the end, "設定" is fully visible', sc.top === sc.max && sc.top > 0 && sc.bottom <= sc.vh, sc);
  await NF.size(1728, 1000);
  // 鍵盤
  const tabOrder = async (P, max = 14, from = null) => { if (from) await P.ev(s => __focus(s), from); else await P.ev(() => __focusBrand()); const seq = []; for (let i = 0; i < max; i++) { await key(P, 'Tab', 9); const a = await P.ev(() => __active()); if (!a || !a.inBar) break; seq.push(a); } return seq; };
  let seq = await tabOrder(NF);
  check('F6 keyboard at 1728: Tab goes through the tabs in the order they are on screen (top to bottom), ending with "說明" then "設定"', eq(seq.map(a => a.text), SIX) && seq.every((a, i) => i === 0 || a.top > seq[i - 1].top), seq.map(a => a.text + '@' + a.top));
  await NF.size(390, 844);
  seq = await tabOrder(NF, 4, '#menu-btn');
  check('F6b keyboard at 390, menu shut: from ☰ the Tab key goes to the language (globe) button and "?" in the top bar, then straight on to the page (nothing hidden in the shut menu can be reached)', eq(seq.map(a => a.id), ['lang-m', 'qhelp-m']) && (await NF.ev(() => __active())) !== null && !(await NF.ev(() => __active())).inDrawer, seq);
  await NF.ev(() => __focus('#menu-btn')); await key(NF, 'Enter', 13); await NF.ev(() => __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'visible', 1000, 15));
  const kOpen = await NF.ev(() => ({ act: __active(), exp: document.querySelector('#menu-btn').getAttribute('aria-expanded') }));
  seq = []; for (let i = 0; i < 10; i++) { await key(NF, 'Tab', 9); const a = await NF.ev(() => __active()); if (!a || !a.inDrawer) break; seq.push(a); }
  await key(NF, 'Escape', 27); await NF.ev(() => __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'hidden', 1000, 15));
  const kShut = await NF.ev(() => ({ act: __active(), exp: document.querySelector('#menu-btn').getAttribute('aria-expanded'), open: document.body.classList.contains('menu-open') }));
  check('F6c keyboard at 390: Enter on ☰ opens the menu with the focus on the page you are on; Tab runs down the tabs in order and stays in the menu; Esc shuts it and puts the focus back on ☰',
    kOpen.exp === 'true' && kOpen.act && kOpen.act.tab === 'home' && kOpen.act.inDrawer && seq.length === 10 && eq(seq.slice(0, 7).map(a => a.text), SIX.slice(1)) && seq.slice(0, 7).every((a, i) => i === 0 || a.top > seq[i - 1].top) && kShut.exp === 'false' && !kShut.open && kShut.act && kShut.act.id === 'menu-btn', { kOpen, seq: seq.map(a => a.text + '@' + a.top), kShut });
  // 設定頁：收起一格，那一行留在原地（整頁變短也不會跳），捲回去以後不留空白
  const setHold = await NF.ev(async () => {
    const top = b => Math.round(b.getBoundingClientRect().top), q = k => document.querySelector(`#main [data-set="${k}"] .set-h`), doc = () => document.documentElement.scrollHeight, out = { rows: [] };
    await __t.go('#/stats'); await __t.go('#/settings'); await __t.idle(300); out.doc0 = doc();
    for (const k of [...document.querySelectorAll('#main [data-set]')].map(e => e.dataset.set)) {
      await __t.sec(k); await __t.idle(700);
      const a = top(q(k)); q(k).click(); const b = top(q(k)); await __t.idle(300); const c = top(q(k)); refresh(); await __t.idle(200);
      out.rows.push([k, a, b, c, top(q(k)), q(k).getAttribute('aria-expanded')]);
    }
    await __t.sec('backup'); await __t.idle(700); window.scrollTo(0, top(q('backup')) + scrollY - 60); await __t.idle(200);
    const a = top(q('backup')); q('backup').click(); await __t.idle(300); out.high = [a, top(q('backup')), Math.round(scrollY)];
    window.scrollTo(0, 0); await __t.idle(300); out.doc1 = doc(); return out;
  });
  check('F7 390: closing a section on the settings page leaves its row exactly where it was on the screen, also when the page gets too short to stay scrolled there and when the page is drawn again; scrolling back up leaves no empty space at the bottom',
    setHold.rows.length > 8 && setHold.rows.every(([, a, b, c, d, x]) => [b, c, d].every(v => Math.abs(v - a) <= 1) && x === 'false') && Math.abs(setHold.high[1] - setHold.high[0]) <= 1 && setHold.high[2] > 0 && setHold.doc1 === setHold.doc0, { high: setHold.high, doc: [setHold.doc0, setHold.doc1], bad: setHold.rows.filter(r => r.slice(2, 5).some(v => Math.abs(v - r[1]) > 1) || r[5] !== "false"), n: setHold.rows.length });
  const abHold = await NF.ev(async () => {
    const q = id => document.getElementById(id), top = b => Math.round(b.getBoundingClientRect().top), doc = () => document.documentElement.scrollHeight, rows = [];
    await __t.go('#/stats'); await __t.go('#/about'); await __t.idle(300); const doc0 = doc();
    for (const id of [...document.querySelectorAll('.ab-fb')].map(b => b.id)) {
      q(id).click(); await __t.idle(500); window.scrollBy(0, top(q(id)) - 70); await __t.idle(100);
      const a = top(q(id)); q(id).click(); const b = top(q(id)); await __t.idle(200); refresh(); await __t.idle(200); rows.push([id, a, b, top(q(id)), Math.round(scrollY)]);
    }
    window.scrollTo(0, 0); await __t.idle(300); return { rows, doc: [doc0, doc()] };
  });
  check('F7c 390: the same on "說明": closing a feature leaves its row where it was, and no empty space stays once you scroll back up',
    abHold.rows.length > 5 && abHold.rows.every(([, a, b, c]) => Math.abs(a - b) <= 1 && Math.abs(a - c) <= 1) && abHold.rows.some(r => r[4] > 0) && abHold.doc[0] === abHold.doc[1], abHold);
  // 手機的選單：從左邊滑出來、灰色的那一層、按旁邊或選了一頁就收回去
  // 剛打開那一格，裡面的東西晚一點才排好的話，瀏覽器會自己把捲動位置挪 1px（GitHub 的機器上發生過：300 變 301）。所以捲完等版面不動了才量，之後都跟這個量到的位置比
  const before = await NF.ev(async () => { await __t.go('#/'); await __t.sec('needs'); window.scrollTo(0, 300); await __t.idle(250); return { ...__nav(), y: Math.round(scrollY) }; });
  await NF.ev(async () => { document.querySelector('#menu-btn').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'visible' && document.querySelector('#drawer').getBoundingClientRect().left === 0, 1000, 15); await __t.idle(100); });
  let dw = await NF.ev(() => __drawer()), mid = await NF.ev(() => __nav());
  await NF.shot(path.join(OUT, 'menu-390.png'));
  check('M1 390: ☰ opens the menu from the left: full height, most of the width, over a grey layer that covers the page; the brand and ✕ on its top row; the six tabs one under the other, "說明" and "設定" at the bottom under a line; the page behind can not be used',
    dw.left === 0 && dw.top === 0 && dw.h === 844 && dw.w >= 280 && dw.w <= 332 && eq(dw.scrim, [0, 0, 390, 844]) && dw.scrimOn && dw.vis === 'visible' && dw.inert && eq(dw.names, SIX) && dw.col && dw.sepAbove && dw.bottom <= 844 && dw.bottom >= 800 && dw.head.sameRow && dw.head.brandLeft <= 24 && dw.head.xRight <= 16 && dw.expanded === 'true', dw);
  check('M1b opening the menu moves nothing on the page: the bar, the content and the scroll position stay where they were', dw.y === before.y && Math.abs(before.y - 300) <= 1 && eq(mid.bar, before.bar) && eq(mid.main, before.main) && eq(mid.menu, before.menu) && eq(mid.title, before.title), { y: [before.y, dw.y], bar: [before.bar, mid.bar], main: [before.main, mid.main] });
  let shutA = await NF.ev(async () => { document.querySelector('#scrim').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'hidden', 1000, 15); return { ...__nav(), y: Math.round(scrollY), hash: location.hash }; });
  let shutB = await NF.ev(async () => { document.querySelector('#menu-btn').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'visible', 1000, 15); document.querySelector('#tabs [data-tab="stats"]').click(); await __t.until(() => location.hash === '#/stats' && getComputedStyle(document.querySelector('#drawer')).visibility === 'hidden', 1500, 15); await __t.idle(200); return { ...__nav(), hash: location.hash }; });
  let shutC = await NF.ev(async () => { document.querySelector('#menu-btn').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'visible', 1000, 15); document.querySelector('#tabs [data-tab="stats"]').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'hidden', 1000, 15); return { ...__nav(), hash: location.hash }; });
  let shutD = await NF.ev(async () => { document.querySelector('#menu-btn').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'visible', 1000, 15); document.querySelector('#drawer-x').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'hidden', 1000, 15); return __nav(); });
  check('M2 the menu shuts when you tap the grey layer (staying on the page, same scroll), when you choose a page (it goes there, the page name in the bar changes, no back link), when you choose the page you are already on, and with ✕',
    shutA.shut && !shutA.open && shutA.hash === '#/settings' && shutA.y === before.y && shutA.expanded === 'false' && shutB.shut && shutB.hash === '#/stats' && shutB.titleText === '紀錄' && shutB.back === '' && shutB.on === 'stats' && shutC.shut && shutC.hash === '#/stats' && shutD.shut && !shutD.open,
    { a: [shutA.shut, shutA.hash, shutA.y], b: [shutB.shut, shutB.hash, shutB.titleText, shutB.back], c: [shutC.shut, shutC.hash], d: shutD.shut });
  await NF.size(1728, 1000);
  // 電腦：☰ 把側欄收成一排圖示，記在這台裝置上
  const wide = await NF.ev(async () => { await __t.go('#/plans'); return __nav(); });
  await NF.ev(async () => { document.querySelector('#side-btn').click(); await __t.frames(2); });
  n = await NF.ev(() => __nav());
  const railA = { ok: railOk(n), label: await NF.ev(() => [document.querySelector('#side-btn').getAttribute('aria-label'), document.querySelector('#side-btn').getAttribute('aria-expanded')]), names: n.shown, tip: await NF.ev(() => __tip('library')), over: n.docOver };
  await NF.ev(() => document.querySelector('#tabs [data-tab="library"]').dispatchEvent(new PointerEvent('pointerenter'))); await NF.shot(path.join(OUT, 'rail-1728.png')); await NF.ev(() => document.querySelector('#tabs [data-tab="library"]').dispatchEvent(new PointerEvent('pointerleave')));
  check('R1 1728: ☰ at the top of the sidebar folds it into a rail of icons (4.6 rem, 87px at this size), each tab one centred icon, the name only for screen readers; the content and the strip above it follow; hovering an icon shows its name beside it; the button now says "展開側欄"',
    railA.ok && wide.topbar[2] > 250 && n.topbar[2] === 87.4 && eq(railA.label, ['展開側欄', 'false']) && eq(railA.names, SIX) && railA.tip.tip && railA.tip.tip.text === '動作影片' && railA.tip.tip.right && railA.tip.tip.mid && railA.tip.gone && railA.over === 0, { railA, side: n.topbar, tabs: n.tabs });
  pinned('R1b rail, 1728×1000', n);
  await NF.size(1280, 800); n = await NF.ev(() => __nav()); check('R1c rail at 1280×800 too', railOk(n) && n.docOver === 0, { side: n.topbar, main: n.main }); pinned('R1d rail, 1280×800', n);
  await NF.size(390, 844); n = await NF.ev(() => __nav()); same('R1e with the sidebar folded, the phone bar is unchanged (the fold is a desktop thing)', n, n.bar[3] === 52 && !n.side);
  await NF.size(1728, 1000);
  await NF.ev(async () => { document.querySelector('#side-btn').click(); await __t.frames(2); });
  n = await NF.ev(() => __nav());
  check('R3 ☰ again unfolds it, exactly as wide as before, and the button says "收起側欄"', !n.rail && eq(n.topbar, wide.topbar) && eq(n.tabs, wide.tabs) && eq(n.main, wide.main) && (await NF.ev(() => document.querySelector('#side-btn').getAttribute('aria-label'))) === '收起側欄', { side: n.topbar, was: wide.topbar });
  /* 記不記得住：用 http 開的網站試（大家用的就是這一種）。直接開檔案的話，電腦很忙的時候剛開的 Chrome 重新載入會讀到空的 localStorage，不是網頁的問題：
     12-29 同時開 7 個 Chrome 量過，檔案 42 次有 13 次忘記，http 42 次都記得 */
  const srvR = await front(DEPLOY_DIR), NR = await open(srvR.url + '/', 'navNR', { pre: PRE, plans: 0 });
  await NR.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await NR.ev(NAVHELP); await NR.ev(() => __t.go('#/plans'));
  const foldNR = () => NR.ev(async () => { document.querySelector('#side-btn').click(); await __t.frames(2); });
  await foldNR(); await softReload(NR, '#/plans'); await NR.ev(NAVHELP);
  let fp = await NR.ev(() => window.__firstPaint); n = await NR.ev(() => __nav());
  check('R2 remembered on this device: opened again, the sidebar is already folded on the very first paint (no wide-then-narrow jump)', fp && fp.rail && fp.side === 87 && n.rail && railOk(n), { fp, rail: n.rail });
  await foldNR(); await softReload(NR, '#/plans'); await NR.ev(NAVHELP); fp = await NR.ev(() => window.__firstPaint);
  check('R3b and that too is remembered', fp && !fp.rail && fp.side > 250, fp);
  await NR.close(); await srvR.close();
  // 上一頁：只在點進去的頁面
  const bk0 = await NF.ev(async () => { await __t.go('#/'); await __t.go('#/plans'); return __nav(); });
  const pid = await NF.ev(() => [...S.plans.values()][0].id);
  const bk1 = await NF.ev(async id => { document.querySelector(`#main a[href="#/plan/${id}"]`).click(); await __t.until(() => location.hash === '#/plan/' + id, 2000, 15); await __t.idle(300); return __nav(); }, pid);
  await NF.shot(path.join(OUT, 'back-1728.png'));
  const bk2 = await NF.ev(async () => { document.querySelector('#tabs [data-tab="stats"]').click(); await __t.until(() => location.hash === '#/stats', 1500, 15); await __t.idle(300); return __nav(); });
  check('B1 1728: no back link on the menu pages; a plan opened from 課表 shows "‹ 課表" at the left of the strip above the content, which pushes nothing (the content starts at the same height); choosing a page from the menu shows none again',
    bk0.back === '' && !bk0.backD && bk1.back === '課表' && !!bk1.backD && bk1.backD[0] <= bk1.strip[0] + 50 && bk1.backD[1] >= bk1.strip[1] && bk1.backD[1] + bk1.backD[3] <= bk1.strip[1] + bk1.strip[3] && eq(bk1.main.slice(0, 3), bk0.main.slice(0, 3)) && eq(bk1.strip, bk0.strip) && eq(bk1.tabs, bk0.tabs) && bk2.back === '' && eq(bk2.main.slice(0, 3), bk0.main.slice(0, 3)),
    { bk0: [bk0.back, bk0.main, bk0.strip], bk1: [bk1.back, bk1.backD, bk1.main, bk1.strip], bk2: bk2.back });
  // 捲軸的位置一直留著：短的頁面和長的頁面，內容一樣寬
  const gut = await NF.ev(async () => { const w = () => [Math.round(document.querySelector('#main').getBoundingClientRect().width), document.documentElement.clientWidth, document.documentElement.scrollHeight > innerHeight]; await __t.go('#/settings'); const m = document.querySelector('#main'); m.style.minHeight = '200vh'; await __t.frames(2); const long = w(); m.style.minHeight = ''; m.style.display = 'none'; await __t.frames(2); const short = w(); m.style.display = ''; await __t.frames(2); return { css: [...document.styleSheets].filter(ss => !(ss.ownerNode && ss.ownerNode.dataset && ss.ownerNode.dataset.test)).flatMap(ss => { try { return [...ss.cssRules]; } catch (e) { return []; } }).filter(r => r.selectorText === 'html' && r.style && r.style.scrollbarGutter).map(r => r.style.scrollbarGutter).pop() || null, long, short }; });
  check('G1 the scrollbar\'s place is always kept (the page\'s own style sheet says html { scrollbar-gutter: stable }): the page is exactly as wide whether it scrolls or not, so nothing moves sideways between a long page and a short one', gut.css === 'stable' && gut.long[2] && !gut.short[2] && gut.long[1] === gut.short[1], gut);
  // 現在在哪一頁
  const act = []; for (const hsh of ['#/about', '#/settings', '#/plans']) { const a = await NF.ev(async x => { await __t.go(x); return __nav(); }, hsh); act.push([hsh, a.on, a.cur]); }
  check('F7 the tab of the page you are on is marked (class and aria-current="page"), also for the two at the bottom', eq(act, [['#/about', 'about', 'about=page'], ['#/settings', 'settings', 'settings=page'], ['#/plans', 'plans', 'plans=page']]), act);
  n = await NF.ev(async () => { await __t.go('#/about'); return __nav(); }); pinned('F7b file, on the "說明" page, 1728×1000', n);
  // 圖示：網頁裡的三個，跟 icons/ 裡的檔案一個位元組都不差
  const ico = fs.readFileSync(path.join(ICONS, 'favicon.ico')); const ents = [];
  const pngSize = b => b.slice(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ? [b.readUInt32BE(16), b.readUInt32BE(20), b[25]] : null;
  for (let i = 0; i < ico.readUInt16LE(4); i++) { const o = 6 + 16 * i, len = ico.readUInt32LE(o + 8), off = ico.readUInt32LE(o + 12); ents.push({ w: ico[o], h: ico[o + 1], bpp: ico.readUInt16LE(o + 6), data: ico.slice(off, off + len), end: off + len }); }
  const ico32 = (ents.find(e => e.w === 32) || {}).data;
  const iconFiles = { png: ico32, svg: fs.readFileSync(path.join(ICONS, 'icon.svg'), 'utf8').trim(), touch: fs.readFileSync(path.join(ICONS, 'apple-touch-icon.png')) };
  const dataOf = href => Buffer.from(href.slice(href.indexOf(',') + 1), 'base64');
  const blue = p => p && near(p[0], 31, 3) && near(p[1], 79, 3) && near(p[2], 191, 3) && p[3] === 255, white = p => p && p[0] >= 250 && p[1] >= 250 && p[2] >= 250 && p[3] === 255;
  const iconCheck = async (P, name) => {
    const ic = await P.ev(() => __icons()); const [png, svg, touch] = ic;
    check(name + ' three icon links, all written inside the file and all decode: PNG 32×32, SVG, and a 180×180 one for the phone home screen',
      ic.length === 3 && ic.every(i => i.inline && i.ok) && png.rel === 'icon' && png.type === 'image/png' && png.sizes === '32x32' && png.w === 32 && png.h === 32 && svg.rel === 'icon' && svg.type === 'image/svg+xml' && svg.w > 0 && touch.rel === 'apple-touch-icon' && touch.w === 180 && touch.h === 180,
      ic.map(i => ({ rel: i.rel, type: i.type, sizes: i.sizes, inline: i.inline, ok: i.ok, w: i.w, h: i.h })));
    check(name + ' the drawing: a rounded blue tile with a white house and a blue dumbbell; the tab icons have transparent corners, the home-screen one is opaque on the page colour with the same blue and white in it',
      [png, svg].every(i => i.px && i.px.corner[3] === 0 && blue(i.px.tile) && white(i.px.house) && blue(i.px.bar)) && touch.px && touch.px.opaque && eq(touch.px.corner, [243, 245, 249, 255]) && white(touch.px.house) && touch.px.blue > 0.1 && touch.px.white > 0.05, ic.map(i => i.px));
    check(name + ' the three are byte for byte the repository files: the 32×32 picture inside icons/favicon.ico, icons/icon.svg and icons/apple-touch-icon.png',
      !!iconFiles.png && dataOf(png.href).equals(iconFiles.png) && dataOf(svg.href).toString('utf8') === iconFiles.svg && dataOf(touch.href).equals(iconFiles.touch), { png: dataOf(png.href).length, svg: dataOf(svg.href).length, touch: dataOf(touch.href).length });
  };
  await iconCheck(NF, 'F8 file:');
  // 圖示檔
  check('F9 icon files: favicon.ico holds 16, 32 and 48 (each a PNG of that size), icon-192.png and icon-512.png are that size with a transparent background (RGBA), apple-touch-icon.png is 180 and opaque (RGB)',
    ico.readUInt16LE(0) === 0 && ico.readUInt16LE(2) === 1 && eq(ents.map(e => [e.w, e.h, ...(pngSize(e.data) || [null, null]).slice(0, 2)]), [[16, 16, 16, 16], [32, 32, 32, 32], [48, 48, 48, 48]]) && ents[2].end === ico.length
    && eq(pngSize(fs.readFileSync(path.join(ICONS, 'icon-192.png'))), [192, 192, 6]) && eq(pngSize(fs.readFileSync(path.join(ICONS, 'icon-512.png'))), [512, 512, 6]) && eq(pngSize(iconFiles.touch), [180, 180, 2]), { ents: ents.map(e => [e.w, e.h, pngSize(e.data)]) });
  // 新增課表（沒有雲端：沒有連接器，所以沒有那一排）
  let dn = await NF.ev(() => __openAdd('#/plans'));
  check('F10 file: "新增課表" has the three big ways on top, then the other ways ("從紀錄存成課表" first, since there are past workouts); no connector row (a plain file has no connector to point to), no sample row; no notes in the dialog',
    eq(ways(dn), ['從紀錄存成課表=選紀錄', WAY_B, ...WAY3]) && eq(dn.top3, TOP3) && dn.title === '新增課表' && dn.notes === 0 && eq(dn.foot, ['關閉']), ways(dn));   // 這裡有做過的紀錄：多「照做過的一天」
  check('F10b file: the dialog is centred and inside the window; its rows run top to bottom without overlapping, all the same width, and at this width the last button of every row on the same right edge', dialogOk(dn) && dn.rows.every(w => w.right === dn.rows[0].right), { box: dn.box, vw: dn.vw, rows: dn.rows.map(w => [w.at, w.right]) });
  let imp = await NF.ev(async () => { await __t.click('貼上我的課表', __t.modal()); const md = __t.modal(); const o = { title: md ? md.querySelector('h2').textContent : null, count: document.querySelectorAll('#modal-root .modal').length }; if (md) md.querySelector('.modal-x').click(); await __t.until(() => !__t.modal(), 1000, 15); await __t.idle(200); return o; });
  check('F10c "貼上我的課表" opens "貼上課表"', imp.title === '貼上課表' && imp.count === 1, imp);
  const src = fs.readFileSync(path.join(DEPLOY_DIR, 'index.html'), 'utf8'), head = await NF.ev(() => PROMPT_HEAD);
  check('F11 the old name is nowhere in the page any more; the text given to the AI (PROMPT_HEAD) is the same as the copy in cli/lib/plan-format.mjs', !/匯入別的 AI 寫好的課表/.test(src) && head === PF.PROMPT_HEAD, { old: /匯入別的 AI 寫好的課表/.test(src), sameAsCli: head === PF.PROMPT_HEAD });
  check('F12 the file page raised no errors', NF.errs.length === 0, NF.errs);
  await NF.close();

  // ================= 二、放在網站上 =================
  const be = await backend(PORT);
  const srvN = await front(DEPLOY_DIR, be.url);
  const N = await open(srvN.url + '/', 'navN', { pre: PRE, plans: 0 });
  await N.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await N.ev(HELP); await N.ev(NAVHELP); await N.ev(() => __settle());

  // ---------- 還沒登入，第一次打開（首頁是介紹頁：上面只有名稱和登入）；換到別的畫面，導航列才出來 ----------
  n = await N.ev(() => __nav());
  check('H1 not signed in, first visit: the page opens on the landing page — no tabs, no back button, no sidebar (the bar is a plain row across the top), only the name and the account button in that row',
    n.cloud === true && n.state === 'out' && n.intro && n.landing && n.mode === 'out' && n.shown.length === 0 && n.back === '' && n.acct === null && !!n.acctM && n.pos === 'sticky' && n.topbar[0] === 0 && n.topbar[2] === n.vw, { shown: n.shown, state: n.state, landing: n.landing, back: n.back, acct: n.acct, acctM: n.acctM, pos: n.pos, topbar: n.topbar });
  n = await N.ev(async () => { await __t.go('#/plans'); return __nav(); });
  check('H1a …any other page has the usual nav again, all eight tabs shown (家人 and 教室 are there, each with its sign-in button)', !n.landing && eq(n.shown, EIGHT), { shown: n.shown, landing: n.landing });
  pinned('H1b not signed in, 1728×1000', n); await N.shot(path.join(OUT, 'nav-out-1728.png'));
  await N.size(1280, 800); n = await N.ev(() => __nav()); pinned('H1c not signed in, 1280×800', n);
  await N.size(390, 844); n = await N.ev(() => __nav());
  same('H1d not signed in, 390×844: one row at the top (☰, the page name, the blue "登入" whole at the right), the tabs in the closed menu', n, n.bar[3] === 52 && eq(n.shown.slice(-2), ['說明', '設定']) && !!n.acctM && (await N.ev(() => document.querySelector('#acct-m').textContent)) === '登入'); await N.shot(path.join(OUT, 'nav-out-390.png'));
  await N.size(1728, 1000);
  await iconCheck(N, 'H2 on the site:');
  let ab = await N.ev(async () => { await __t.click('說明', document.querySelector('#tabs')); return { ...__nav(), has: !!document.querySelector('#main .ab-connect'), login: !!__t.find('用 Google 帳號登入') }; });
  check('H3 not signed in: "說明" is an ordinary tab: pressing it goes to #/about, marks it as the current page, and the page has the "連接 AI" block', ab.hash === '#/about' && ab.on === 'about' && ab.cur === 'about=page' && ab.has && ab.login, { hash: ab.hash, on: ab.on, cur: ab.cur, has: ab.has });

  // ---------- 先不登入，直接用：新增課表最上面的「請 AI 排課表」只有「先登入」 ----------
  await N.ev(async () => { await __t.go('#/'); await __t.click('先試試看'); await __t.idle(400); await __t.until(() => __t.find('之後再說')); const tw = tour && tour.step; __t.find('之後再說').click(); await __t.frames(2); });
  n = await N.ev(() => __nav());
  check('H4 after "先試試看" on the landing page: the home page is the training plan again; tabs unchanged', !n.intro && eq(n.shown, EIGHT), { intro: n.intro, shown: n.shown });
  pinned('H4b not signed in (using it without an account), 1728×1000', n);
  dn = await N.ev(() => __openAdd('#/plans'));
  check('H5 not signed in: the dialog starts with "請 AI 排課表", which holds only "先登入"; under it the other ways — "先試一個動作" first, then the three (the local AI one is "本機 AI"); the name "MCP" is not shown; no notes among the ways',
    !!dn.aip && dn.aip.head === '請 AI 排課表' && eq(dn.aip.btns, ['先登入']) && eq(ways(dn), [WAY_B, ...WAY3C]) && eq(dn.top3, TOP3) && !/MCP|mcp/.test(dn.bodyText) && dn.notes === 0 && dialogOk(dn), { aip: dn.aip, ways: ways(dn) });
  await N.ev(() => __closeModal());
  const landed = (x) => x.hash === '#/about' && !x.modal && x.has && x.head === '連接 AI 應用程式' && x.feat === 'connect' && x.vis === 'visible' && x.focus && x.tabindex === '-1' && x.on === 'about' && x.over === 0 && (x.fold || x.ring === 'none')   // 手機：焦點在那一列的按鈕上，有框是對的
    && x.hTop >= x.bar && x.hBottom <= x.vh && (near(x.cTop, x.bar + 16, 1.5) || x.y === x.maxY) && x.ys.length === 2 && x.ys[0] === x.ys[1] && (x.ys[1] > 0 || x.maxY === 0) && x.back === 0;
  let j;

  // ---------- 登入（八個分頁都在，跟還沒登入一樣） ----------
  await N.ev(() => __signIn('n1', 'nav1@example.com', '小安'));
  n = await N.ev(async () => { await __t.go('#/'); await __t.idle(500); return __nav(); });
  check('S1 signed in: the same eight tabs, and the account chip is showing', n.state === 'in' && eq(n.shown, EIGHT) && !!n.acct, { shown: n.shown, state: n.state, acct: n.acct });
  info = pinned('S2 signed in, 1728×1000', n); await N.shot(path.join(OUT, 'nav-1728.png'));
  await N.size(1280, 800); n = await N.ev(() => __nav()); pinned('S3 signed in, 1280×800', n); await N.shot(path.join(OUT, 'nav-1280.png'));
  await N.size(390, 844); n = await N.ev(() => __nav());
  same('S4 signed in, 390×844: one row at the top (☰, the page name, the round initial of the account), the tabs in the closed menu', n, n.bar[3] === 52 && eq(n.shown.slice(-2), ['說明', '設定']) && !!n.acctM && near(n.acctM[2], n.acctM[3], 0.6));
  await N.ev(async () => { document.querySelector('#menu-btn').click(); await __t.until(() => getComputedStyle(document.querySelector('#drawer')).visibility === 'visible' && document.querySelector('#drawer').getBoundingClientRect().left === 0, 1000, 15); await __t.idle(100); });
  dw = await N.ev(() => ({ ...__drawer(), who: (() => { const w = document.querySelector('#dr-who'), r = w.getBoundingClientRect(), b = document.querySelector('.dr-head').getBoundingClientRect(), t = document.querySelector('#tabs').getBoundingClientRect(); return { shown: !w.hidden, text: w.textContent, ini: getComputedStyle(w.querySelector('.avatar'), '::before').content, between: r.top >= b.bottom - .5 && r.bottom <= t.top + .5 }; })() }));
  await N.shot(path.join(OUT, 'menu-in-390.png'));
  const whoClick = await N.ev(async () => { document.querySelector('#dr-who').click(); await __t.until(() => __t.modal(), 1000, 15); const o = { modal: __t.modal() && __t.modal().querySelector('h2').textContent, shut: !document.body.classList.contains('menu-open') && document.querySelector('#menu-btn').getAttribute('aria-expanded') === 'false' }; await __t.click('關閉', __t.modal()).catch(() => {}); while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.idle(200); return o; });
  check('S4b signed in, the phone menu has who is signed in at the top (the initial in a circle, the name), between the brand row and the eight tabs; tapping it shuts the menu and opens the account dialog', dw.who.shown && dw.who.text === '小安已登入' && dw.who.ini === '"安"' && dw.who.between && eq(dw.names, EIGHT) && dw.col && dw.sepAbove && whoClick.modal === '帳號' && whoClick.shut, { who: dw.who, names: dw.names, whoClick }); await N.shot(path.join(OUT, 'nav-390.png'));
  await N.ev(() => __font('xl'));
  await N.size(1728, 1000); n = await N.ev(() => __nav()); pinned('S5 signed in, largest text, 1728×1000', n);
  await N.size(1280, 800); n = await N.ev(() => __nav());
  pinned('S5b signed in, largest text, 1280×800 (with the old "上一頁" gone from the sidebar, all eight tabs now fit without scrolling)', n);
  await N.ev(() => __font('l')); await N.size(1728, 1000);
  seq = await tabOrder(N);
  check('S6 keyboard, signed in at 1728: Tab runs top to bottom through all eight tabs, "說明" and "設定" last (no "上一頁" in the sidebar any more)', eq(seq.map(a => a.text), EIGHT) && seq.every((a, i) => i === 0 || a.top > seq[i - 1].top), seq.map(a => a.text + '@' + a.top));
  for (const hsh of ['#/settings', '#/about', '#/stats']) { n = await N.ev(async x => { await __t.go(x); await __t.idle(300); return __nav(); }, hsh); pinned('S7 signed in, on ' + hsh + ', 1728×1000', n); }

  // ---------- 新增課表（登入）：三種寬度；設定「連接的 AI」的「看做法」到說明頁 ----------
  for (const [w, h] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await N.size(w, h);
    dn = await N.ev(() => __openAdd('#/plans'));
    check(`A1 ${w}: "請 AI 排課表" on top (the three AI apps to pick from), then "先試一個動作" and the three ways, in that order; no connector row among them any more`, !!dn.aip && dn.aip.head === '請 AI 排課表' && eq(dn.aip.btns, ['Claude', 'ChatGPT', 'Gemini']) && eq(ways(dn), [WAY_B, ...WAY3C]) && eq(dn.top3, TOP3) && dn.notes === 0 && dn.title === '新增課表', { aip: dn.aip, ways: ways(dn) });
    check(`A2 ${w}: the ways are laid out alike, one under the other, every row the same width (buttons on one right edge; the import row may wrap its two on a phone); the AI block above them`, dialogOk(dn) && dn.rows.slice(0, 3).every(w2 => w2.right === dn.rows[0].right) && dn.aip.at[1] + dn.aip.at[3] <= dn.rows[0].at[1], { rows: dn.rows.map(r => [r.title, r.at, r.right]), aip: dn.aip.at });
    const capped = dn.inner > 0;   // 視窗最高到「畫面高度減掉上下各 1rem」，超過就在裡面捲
    check(`A3 ${w}: the dialog is centred and inside the window; ${capped ? `it is as tall as a dialog may be (${dn.maxH}px) and scrolls inside: the AI block and "關閉" are visible without scrolling` : 'it fits the window with nothing to scroll inside'}`,
      near(dn.mid, dn.vh / 2, 1) && dn.fits && dn.innerX <= 0 && dn.over === 0 && dn.footSeen && dn.aip.seen && (capped ? near(dn.box[3], dn.maxH, 0.6) : dn.rows.every(r => r.seen)), { box: dn.box, maxH: dn.maxH, mid: dn.mid, vh: dn.vh, inner: dn.inner, fits: dn.fits, aip: dn.aip.seen });
    if (w !== 1280) await N.shot(path.join(OUT, `addplan-ai-${w}.png`));
    await N.ev(() => __closeModal());
    await N.ev(async () => { await __t.go('#/stats'); await __t.go('#/settings', 450); await __t.sec('ai'); await __t.until(() => __howBtn(), 3000); __howBtn().scrollIntoView({ block: 'center' }); await __t.idle(300, 100); });
    if (w === 1280) {   // 用鍵盤選
      const f = await N.ev(() => { const b = __howBtn(); b.focus(); window.__ys = []; window.addEventListener('hashchange', () => requestAnimationFrame(() => window.__ys.push(Math.round(scrollY))), { once: true }); return document.activeElement === b; });
      await key(N, 'Enter', 13); await N.ev(async () => { await __t.until(() => window.__ys.length, 800, 15); await __t.idle(800, 100); });
      j = await N.ev(() => ({ from: '#/settings', ys: [...window.__ys, Math.round(scrollY)], ...__where() }));
      check(`A4 ${w}: settings → "連接的 AI" → the command-line tool's "看做法", chosen with the keyboard (Enter): lands on the "連接 AI 應用程式" block of "說明"`, f && landed(j), j);
    } else {
      j = await N.ev(() => __jump());
      check(`A4 ${w}: settings → "連接的 AI" → the command-line tool's "看做法" lands on the "連接 AI 應用程式" block (its tab chosen) of "說明", heading focused and in view${w < 900 ? ' below the bar that stays at the top' : ''}, in place from the first frame`, landed(j) && (w >= 900 ? !j.sticky : j.sticky && j.bar > 0), j);
      await N.shot(path.join(OUT, `addplan-ai-jump-${w}.png`));
    }
    const stay = await N.ev(() => __nav());   // 捲到下面的時候，導航列有沒有還在原位
    n = await N.ev(async () => { await __t.go('#/settings'); await __t.go('#/about'); return __nav(); });
    if (w >= 900) { pinned(`A5 ${w}: on "說明" (top of the page)`, n); check(`A5b ${w}: while scrolled down to the block, the sidebar and its tabs are where they always are`, eq(stay.tabs, n.tabs) && eq(stay.topbar, n.topbar) && eq(stay.brand, n.brand), { stay: stay.tabs, top: n.tabs }); }
    else { same(`A5 ${w}: on "說明" (top of the page), the row at the top`, n); check(`A5b ${w}: while scrolled down to the block, the bar stays at the top with its tabs in the same places`, eq(stay.tabs, n.tabs) && eq(stay.topbar, n.topbar), { stay: stay.tabs, top: n.tabs }); }
  }
  await N.size(1728, 1000);
  // 從課表過去「說明」、再回來：說明是選單上的頁面，沒有「‹ 上一頁」；瀏覽器的上一頁照樣回得去
  await N.size(390, 844);
  const aiHold = await N.ev(async () => {
    await __t.go('#/'); await __t.go('#/settings', 450); await __t.sec('ai'); await __t.until(() => __howBtn(), 3000); await __t.idle(700);
    const top = () => Math.round(document.querySelector('#main [data-set="ai"] .set-h').getBoundingClientRect().top);
    window.scrollBy(0, top() - 70); await __t.idle(200); const a = top(); document.querySelector('#main [data-set="ai"] .set-h').click(); await __t.idle(400); return [a, top(), Math.round(scrollY)];
  });
  await N.shot(path.join(OUT, 'set-shut-390.png'));
  check('F7b 390, signed in: shutting "連接的 AI" after scrolling down to it leaves that row where it was', Math.abs(aiHold[0] - aiHold[1]) <= 1 && aiHold[2] > 0, aiHold);
  await N.size(1728, 1000);
  let bk = await N.ev(async () => { await __t.go('#/'); await __t.go('#/settings', 450); await __t.sec('ai'); await __t.until(() => __howBtn(), 3000); const a = await __jump(); history.back(); await __t.until(() => location.hash === '#/settings', 1000, 15); await __t.idle(300); return { there: a.hash, link: a.back, back: location.hash, modal: !!__t.modal(), now: [...document.querySelectorAll('.back-link')].filter(b => !b.hidden).length }; });
  check('A7 "說明" is a menu page, so landing there shows no back link; the browser\'s back right after landing returns to settings, with no dialog left open', bk.there === '#/about' && bk.link === 0 && bk.back === '#/settings' && !bk.modal && bk.now === 0, bk);
  // 從某一天過來選課表的那個視窗（沒有範例那一排）
  const day = await N.ev(() => { const d = new Date(); d.setDate(d.getDate() + 3); return ymd(d); });
  dn = await N.ev(x => __openAdd('#/plans/for/' + x), day);
  check('A8 picking a plan for a date: the title names the day; "請 AI 排課表" on top, then "先試一個動作" (for that date) and the three ways', !!dn.aip && eq(ways(dn), [WAY_B, ...WAY3C]) && eq(dn.top3, TOP3) && /^新增課表，排在 /.test(dn.title) && dn.notes === 0 && dn.fits, { n: ways(dn), title: dn.title });
  await N.ev(() => __closeModal());
  // 已經在說明頁的時候（視窗不會在那一頁開，但函式自己要撐得住）
  let direct = await N.ev(async () => { await __t.go('#/about'); window.scrollTo(0, 0); goAboutConnect(); await __t.idle(300, 100); return { ys: [1, 1], ...__where() }; });
  check('A10 called while already on "說明": scrolls and focuses just the same, without adding a history step', direct.has && direct.focus && direct.hTop >= 0 && direct.hBottom <= direct.vh && direct.hash === '#/about', direct);
  // 電腦：內容上面那一條（?、語言、帳號）固定在最上面，不跟著頁面捲走；設定頁右邊那一格黏在它下面，不會被蓋住
  await N.size(1280, 800);
  const pin = await N.ev(async () => { await __t.go('#/library'); await __t.quiet(); window.scrollTo(0, 0); await __t.frames(2);
    const b = document.querySelector('#acctbar'), r0 = b.getBoundingClientRect(), line0 = document.body.classList.contains('scrolled');
    window.scrollTo(0, 900); await __t.sleep(120); const r1 = b.getBoundingClientRect(), y = window.scrollY, line1 = document.body.classList.contains('scrolled');
    const hit = document.elementFromPoint(r1.right - 60, r1.top + r1.height / 2), onTop = !!(hit && hit.closest('#acctbar'));
    await __t.go('#/settings'); await __t.quiet(); window.scrollTo(0, 9999); await __t.sleep(120);
    const sb = document.querySelector('.setl.two .set-b'), bb = b.getBoundingClientRect();
    return { top0: r0.top, top1: r1.top, y, line0, line1, onTop, setY: window.scrollY, setTop: sb ? Math.round(sb.getBoundingClientRect().top) : null, barBottom: Math.round(bb.bottom), barTop: bb.top }; });
  check('P1 computer: the strip with "?", the language and the account stays at the top when the page scrolls (a line under it only once scrolled), and on "設定" the open section sticks below it, not under it',
    pin.top0 === 0 && pin.top1 === 0 && pin.y > 500 && !pin.line0 && pin.line1 && pin.onTop && pin.barTop === 0 && (pin.setY < 2 || (pin.setTop !== null && pin.setTop >= pin.barBottom)), pin);
  check('Z1 no errors on the site page', N.errs.length === 0, N.errs);
  await N.close(); await srvN.close(); await be.close();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

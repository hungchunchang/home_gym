// 導航列（「說明」「設定」固定在左側欄的最下面）、網站圖示、新增課表的「讓 AI 直接連進來」、「匯入課表」這個名字。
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
const PRE = `(() => { try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices() { return []; }, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false } }); } catch (e) {} })();`;

/* 網頁裡用的小工具 */
const NAVHELP = () => {
  const r = el => { if (!el) return null; const b = el.getBoundingClientRect(); return b.width || b.height ? [b.left, b.top, b.width, b.height].map(v => Math.round(v * 10) / 10) : null; };
  /* 導航列、內容那一欄、帳號那一顆，現在各在哪裡 */
  window.__nav = () => {
    const tb = document.querySelector('#topbar'), inn = tb.querySelector('.tb-in'), nav = document.querySelector('#tabs'), tabs = [...nav.querySelectorAll('.tab')];
    return {
      brand: r(document.querySelector('.brand')), back: r(document.querySelector('#back-btn')), tabs: Object.fromEntries(tabs.map(t => [t.dataset.tab, r(t)])),
      shown: tabs.filter(t => t.getClientRects().length).map(t => t.textContent.trim()), dom: tabs.map(t => t.dataset.tab).join(','),
      main: r(document.querySelector('#main')), acct: r(document.querySelector('#acctbar')), acctM: r(document.querySelector('#acct-slot')), topbar: r(tb),
      sh: tb.scrollHeight, ch: tb.clientHeight, sw: tb.scrollWidth, cw: tb.clientWidth, navSh: nav.scrollHeight, navCh: nav.clientHeight, oy: getComputedStyle(tb).overflowY, navOy: getComputedStyle(nav).overflowY,
      pos: getComputedStyle(tb).position, padB: parseFloat(getComputedStyle(inn).paddingBottom), gap: parseFloat(getComputedStyle(nav).rowGap) || 0,
      docOver: document.documentElement.scrollWidth - document.documentElement.clientWidth, vh: innerHeight, vw: innerWidth, fs: getComputedStyle(document.documentElement).fontSize,
      on: tabs.filter(t => t.classList.contains('on')).map(t => t.dataset.tab).join(','), cur: tabs.filter(t => t.hasAttribute('aria-current')).map(t => t.dataset.tab + '=' + t.getAttribute('aria-current')).join(','),
      tabCss: tabs.filter(t => t.getClientRects().length).map(t => { const c = getComputedStyle(t); return [t.dataset.tab, c.fontSize, c.fontWeight, c.color, c.backgroundColor, c.borderRadius, c.padding, !!t.querySelector('svg')].join('|'); }),
      hash: location.hash, intro: !!document.querySelector('#main .about, #main .land'), landing: document.body.classList.contains('landing'), mode: typeof aboutMode === 'function' ? aboutMode() : null, cloud: typeof CLOUD_OK !== 'undefined' ? CLOUD_OK : null, state: cloud.state, owner: !!cloud.owner,
    };
  };
  window.__font = k => { S.settings.fontScale = k; applySettings(); };
  window.__focusBrand = () => { document.querySelector('.brand').focus(); return document.activeElement === document.querySelector('.brand'); };
  window.__active = () => { const a = document.activeElement; return a && a !== document.body ? { text: a.textContent.trim().slice(0, 30), tab: a.dataset ? a.dataset.tab || null : null, inBar: !!a.closest('#topbar'), top: Math.round(a.getBoundingClientRect().top), left: Math.round(a.getBoundingClientRect().left) } : null; };
  /* 網站圖示：三個連結都要是寫在檔案裡的圖（不用另外帶圖檔）、解得開；畫成 64×64 看幾個點的顏色，和綠色、白色各佔多少 */
  window.__icons = async () => {
    const out = [];
    for (const l of document.querySelectorAll('link[rel~="icon"], link[rel="apple-touch-icon"]')) {
      const img = new Image(); const ok = await new Promise(res => { img.onload = () => res(true); img.onerror = () => res(false); img.src = l.href; });
      let px = null;
      if (ok) { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); g.drawImage(img, 0, 0, 64, 64); const at = (x, y) => [...g.getImageData(x, y, 1, 1).data];
        const all = g.getImageData(0, 0, 64, 64).data; let green = 0, white = 0, opaque = 0;
        for (let i = 0; i < all.length; i += 4) { if (all[i + 3] === 255) opaque++; if (Math.abs(all[i] - 15) <= 3 && Math.abs(all[i + 1] - 107) <= 3 && Math.abs(all[i + 2] - 88) <= 3 && all[i + 3] === 255) green++; if (all[i] >= 250 && all[i + 1] >= 250 && all[i + 2] >= 250 && all[i + 3] === 255) white++; }
        px = { corner: at(1, 1), tile: at(32, 5), house: at(32, 20), bar: at(32, 40), green: green / 4096, white: white / 4096, opaque: opaque === 4096 }; }
      out.push({ rel: l.rel, type: l.type, sizes: l.getAttribute('sizes'), inline: l.href.startsWith('data:'), href: l.href, ok, w: img.naturalWidth, h: img.naturalHeight, px });
    }
    return out;
  };
  /* 「新增課表」那個視窗：每一排的字、按鈕，和它們在視窗裡的位置 */
  window.__ways = () => {
    const m = __t.modal(); if (!m) return null; const mr = m.getBoundingClientRect(), body = m.querySelector('.modal-body');
    const rel = (el, box) => { const a = box.getBoundingClientRect(), b = el.getBoundingClientRect(); return [b.left - a.left, b.top - a.top, b.width, b.height].map(v => Math.round(v * 10) / 10); };
    const rows = [...m.querySelectorAll('.way-row')].map(w => ({ title: w.querySelector('strong').textContent, btns: [...w.querySelectorAll('button')].map(b => b.textContent), cls: [...w.querySelectorAll('button')].map(b => b.className).join(','),
      seen: w.getBoundingClientRect().bottom <= body.getBoundingClientRect().bottom + 0.5 && w.getBoundingClientRect().top >= body.getBoundingClientRect().top - 0.5, at: rel(w, m), bt: [...w.querySelectorAll('button')].map(b => rel(b, w)), kids: w.children.length, text: w.textContent, right: Math.round((w.getBoundingClientRect().right - w.querySelector('button:last-of-type').getBoundingClientRect().right) * 10) / 10 }));
    return { title: m.querySelector('h2').textContent, rows, box: [mr.left, mr.top, mr.width, mr.height].map(v => Math.round(v * 10) / 10), mid: Math.round((mr.top + mr.height / 2) * 10) / 10, vw: innerWidth, vh: innerHeight,
      maxH: Math.round((innerHeight - 2 * parseFloat(getComputedStyle(document.documentElement).fontSize)) * 10) / 10, footSeen: m.querySelector('.modal-foot').getBoundingClientRect().bottom <= innerHeight, fits: mr.left >= 0 && mr.right <= innerWidth + 0.5 && mr.top >= 0 && mr.bottom <= innerHeight + 0.5, inner: body.scrollHeight - body.clientHeight, innerX: body.scrollWidth - body.clientWidth,
      foot: [...m.querySelectorAll('.modal-foot > *')].map(b => b.textContent), over: __t.overflow(), bodyText: body.textContent, notes: body.querySelectorAll('p, small, .muted, .small').length };
  };
  window.__openAdd = async hash => { if (hash) await __t.go(hash, 450); const b = [...document.querySelectorAll('#main button')].find(x => x.textContent.trim() === '＋ 新增課表' && x.getClientRects().length); if (!b) throw new Error('找不到「＋ 新增課表」'); b.click(); await __t.until(() => __t.modal() && __t.modal().querySelector('.way-row'), 1000, 15); await __t.idle(300); return __ways(); };
  window.__closeModal = async () => { const m = __t.modal(); if (m) { await __t.click('關閉', m); } };
  /* 按「看說明」，記下換頁後第一個畫面的捲動位置，和穩定之後的 */
  window.__jump = async () => {
    const b = __t.find('看說明', __t.modal()); if (!b) throw new Error('找不到「看說明」');
    const ys = [], from = location.hash, y0 = Math.round(scrollY);
    window.addEventListener('hashchange', () => requestAnimationFrame(() => ys.push(Math.round(scrollY))), { once: true });
    // 換頁後第一個畫面記過了，再等捲動和畫面都停下來（最多 0.8 秒），記穩定之後的位置
    b.click(); await __t.until(() => ys.length, 800, 15); await __t.idle(800, 100); ys.push(Math.round(scrollY));
    return { from, y0, ys, ...__where() };
  };
  window.__where = () => {
    const c = document.querySelector('#main .ab-connect'), hd = c && c.querySelector('h2'), tb = document.querySelector('#topbar'), sticky = getComputedStyle(tb).position === 'sticky';
    const hr = hd && hd.getBoundingClientRect(), cr = c && c.getBoundingClientRect();
    return { hash: location.hash, modal: !!__t.modal(), has: !!c, head: hd ? hd.textContent : null, focus: !!hd && document.activeElement === hd, tabindex: hd ? hd.getAttribute('tabindex') : null,
      hTop: hr ? Math.round(hr.top) : null, hBottom: hr ? Math.round(hr.bottom) : null, cTop: cr ? Math.round(cr.top) : null, bar: sticky ? Math.round(tb.getBoundingClientRect().bottom) : 0, sticky,
      vh: innerHeight, y: Math.round(scrollY), maxY: Math.round(document.documentElement.scrollHeight - innerHeight), on: [...document.querySelectorAll('#tabs .tab.on')].map(t => t.dataset.tab).join(','),
      over: __t.overflow(), ring: hd ? getComputedStyle(hd).outlineStyle : null, feat: typeof aboutTab === 'string' ? aboutTab : null, vis: c ? getComputedStyle(c).visibility : null, backOff: document.querySelector('#back-btn').disabled };
  };
};
const key = async (P, k, vk) => { const base = { key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }; await P.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await P.ev(() => __t.idle(120)); };
const bottom = t => t[1] + t[3];
const topKeys = m => Object.keys(m.tabs).filter(k => m.tabs[k] && k !== 'about' && k !== 'settings');

/* 同一種寬高、字級、分頁組合，第一次量到的位置；之後再量（換了頁、登入了、關了視窗）要一模一樣 */
const seen = new Map();
const stable = n => {
  const k = [n.vw, n.vh, n.fs, n.shown.join(' ')].join('|');
  const v = JSON.stringify({ brand: n.brand, back: n.back, tabs: n.tabs, topbar: n.topbar, acct: n.acct, acctM: n.acctM, main: n.main && n.main.slice(0, 3), sh: n.sh, ch: n.ch, sw: n.sw, pos: n.pos });
  if (!seen.has(k)) { seen.set(k, v); return { ok: true, first: true }; }
  return { ok: seen.get(k) === v, first: false, was: seen.get(k) };
};
/* 每一個分頁長得一樣（字的大小、粗細、顏色、底色、圓角、留白），只有現在這一頁的那一個顏色不同 */
const looks = n => { const rows = n.tabCss.map(c => c.split('|')), cur = n.on.split(','), rest = rows.filter(r => !cur.includes(r[0])), all = rows.map(r => [r[1], r[5], r[6], r[7]].join('|'));
  return rest.every(r => r.slice(1).join('|') === rest[0].slice(1).join('|')) && new Set(all).size === 1; };
/* 電腦版、放得下：每個分頁一樣寬一樣高、在同一欄；上面那幾個照順序排、間隔一樣；「說明」「設定」貼在最下面；左側欄沒有捲軸；內容那一欄在側欄的右邊 */
const pinned = (name, n) => {
  const top = topKeys(n), lastTop = top[top.length - 1], T = n.tabs, col = [...top, 'about', 'settings'].map(k => T[k]);
  const column = col.every(t => t && t[0] === col[0][0] && t[2] === col[0][2] && t[3] === col[0][3]);
  const stacked = top.every((k, i) => i === 0 || near(T[k][1], bottom(T[top[i - 1]]) + n.gap)) && T[top[0]][1] >= bottom(n.back || n.brand) - 0.6;
  const atBottom = near(bottom(T.settings), n.vh - n.padB) && near(bottom(T.about) + n.gap, T.settings[1]) && T.about[1] >= bottom(T[lastTop]) + n.gap - 0.6;
  const noBar = n.sh <= n.ch && n.sw <= n.cw && n.navSh <= n.navCh && n.docOver === 0;
  const side = n.pos === 'fixed' && n.main[0] >= n.topbar[0] + n.topbar[2] - 0.6 && looks(n), st = stable(n);
  check(name + ': every tab the same size in one column, the upper ones in order at an even gap, "說明" and "設定" sit at the very bottom, no scrollbar in the sidebar, the content column to its right; ' + (st.first ? 'first measurement at this size' : 'sidebar, content column and account chip exactly where they were at this size before'),
    column && stacked && atBottom && noBar && side && st.ok, { column, stacked, atBottom, noBar, side, stable: st.ok, shown: n.shown, fs: n.fs, vh: n.vh, padB: n.padB, tabs: n.tabs, sh: n.sh, ch: n.ch, main: n.main, acct: n.acct, was: st.was });
  return { free: Math.round(T.about[1] - bottom(T[lastTop]) - n.gap), shown: n.shown.join(' ') };
};
/* 手機那一排；或電腦版放不下、整欄一起捲的時候：分頁照順序排（一排一排、由左到右）、不會重疊、整頁不會橫向溢出、跟這個大小第一次量到的一樣 */
const same = (name, n, extra = true) => {
  const t = n.shown.length ? Object.values(n.tabs).filter(Boolean) : [];
  const order = t.every((b, i) => i === 0 || b[1] > t[i - 1][1] + 0.5 || (near(b[1], t[i - 1][1]) && b[0] >= t[i - 1][0] + t[i - 1][2] - 0.6));
  const st = stable(n);
  check(name + (st.first ? '' : ' (and exactly where it was at this size before)'), order && n.docOver <= 0 && looks(n) && st.ok && extra, { order, docOver: n.docOver, looks: looks(n), stable: st.ok, shown: n.shown, pos: n.pos, tabs: n.tabs, sh: n.sh, ch: n.ch, main: n.main, topbar: n.topbar, was: st.was });
};
const SIX = ['訓練計劃', '課表', '動作影片', '紀錄', '說明', '設定'], EIGHT = ['訓練計劃', '課表', '動作影片', '紀錄', '家人', '教室', '說明', '設定'];
const WAY3 = ['自己排=＋ 手動新增', '請自己電腦上的 AI 排=請 AI 排課表', '匯入課表=給 AI 的提示詞|＋ 匯入課表'], WAY_AI = '讓 AI 直接連進來=看說明', WAY_B = '先試一個動作=呼吸 1 分鐘';
const ways = d => d ? d.rows.map(w => w.title + '=' + w.btns.join('|')) : null;
/* 視窗裡一排一排由上往下、不重疊，每一排一樣寬、靠同一邊；視窗在畫面裡、左右置中 */
const dialogOk = d => d.fits && d.innerX <= 0 && near(d.box[0] + d.box[2] / 2, d.vw / 2, 1) && d.rows.every((w, i) => w.at[0] === d.rows[0].at[0] && w.at[2] === d.rows[0].at[2] && (i === 0 || w.at[1] >= d.rows[i - 1].at[1] + d.rows[i - 1].at[3] - 0.6));

(async () => {
  const PF = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'plan-format.mjs')).href);
  // ================= 一、直接開檔案（沒有雲端） =================
  const NF = await open(path.join(SITE_DIR, '運動筆記.html'), 'navNF', { pre: PRE });
  await NF.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await NF.ev(NAVHELP);
  let n = await NF.ev(() => __nav());
  check('F0 opened as a plain file: no cloud, six tabs, "說明" is one of them, title unchanged', n.cloud === false && eq(n.shown, SIX) && n.dom === 'home,plans,library,stats,family,rooms,about,settings' && await NF.ev(() => document.title) === 'HomeGym家裡健身', { shown: n.shown, dom: n.dom });
  let info = pinned('F1 file, 1728×1000', n);
  check('F1b at 1728×1000 there is real empty space between "紀錄" and "說明" (the two are pushed down, not just reordered)', info.free > 200, info);
  await NF.size(1280, 800); n = await NF.ev(() => __nav()); pinned('F2 file, 1280×800', n);
  await NF.size(390, 844); n = await NF.ev(() => __nav());
  same('F3 file, 390×844: one row at the top, tabs in order; "說明" and "設定" are its last two', n, n.pos === 'sticky' && eq(n.shown.slice(-2), ['說明', '設定']));
  await NF.size(899, 800); n = await NF.ev(() => __nav());
  same('F3b file, 899 wide (just under the sidebar width): still the row at the top', n, n.pos === 'sticky');
  await NF.size(900, 800); n = await NF.ev(() => __nav()); pinned('F3c file, 900×800 (narrowest sidebar)', n);
  // 字放到最大
  await NF.ev(() => __font('xl'));
  await NF.size(1728, 1000); n = await NF.ev(() => __nav()); pinned('F4 file, largest text, 1728×1000', n);
  check('F4a the text really is at its largest (22px)', n.fs === '22px', n.fs);
  await NF.size(1280, 800); n = await NF.ev(() => __nav()); pinned('F4b file, largest text, 1280×800', n);
  await NF.ev(() => __font('l'));
  // 視窗不夠高：整欄一起捲
  await NF.size(1280, 420); n = await NF.ev(() => __nav());
  same('F5 file, 1280×420 (sidebar taller than the window): nothing is pushed anywhere, the whole sidebar scrolls, the tab list has no scrollbar of its own', n, n.sh > n.ch && n.oy === 'auto' && n.navSh <= n.navCh && n.navOy === 'visible');
  let sc = await NF.ev(() => { const tb = document.querySelector('#topbar'); tb.scrollTop = 9999; const s = [...document.querySelectorAll('#tabs .tab')].pop().getBoundingClientRect(); const o = { top: tb.scrollTop, max: tb.scrollHeight - tb.clientHeight, bottom: Math.round(s.bottom), vh: innerHeight }; tb.scrollTop = 0; return o; });
  check('F5b scrolled to the end, "設定" is fully visible', sc.top === sc.max && sc.top > 0 && sc.bottom <= sc.vh, sc);
  await NF.size(1728, 1000);
  // 鍵盤
  const tabOrder = async (P, max = 14) => { await P.ev(() => __focusBrand()); const seq = []; for (let i = 0; i < max; i++) { await key(P, 'Tab', 9); const a = await P.ev(() => __active()); if (!a || !a.inBar) break; seq.push(a); } return seq; };
  let seq = await tabOrder(NF);
  check('F6 keyboard at 1728: Tab goes through the tabs in the order they are on screen (top to bottom), ending with "說明" then "設定"', eq(seq.map(a => a.text), SIX) && seq.every((a, i) => i === 0 || a.top > seq[i - 1].top), seq.map(a => a.text + '@' + a.top));
  await NF.size(390, 844); seq = await tabOrder(NF);
  check('F6b keyboard at 390: same order, left to right and row by row', eq(seq.map(a => a.text), SIX) && seq.every((a, i) => i === 0 || a.top > seq[i - 1].top || (a.top === seq[i - 1].top && a.left > seq[i - 1].left)), seq.map(a => a.text + '@' + a.left + ',' + a.top));
  await NF.size(1728, 1000);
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
  const green = p => p && near(p[0], 15, 3) && near(p[1], 107, 3) && near(p[2], 88, 3) && p[3] === 255, white = p => p && p[0] >= 250 && p[1] >= 250 && p[2] >= 250 && p[3] === 255;
  const iconCheck = async (P, name) => {
    const ic = await P.ev(() => __icons()); const [png, svg, touch] = ic;
    check(name + ' three icon links, all written inside the file and all decode: PNG 32×32, SVG, and a 180×180 one for the phone home screen',
      ic.length === 3 && ic.every(i => i.inline && i.ok) && png.rel === 'icon' && png.type === 'image/png' && png.sizes === '32x32' && png.w === 32 && png.h === 32 && svg.rel === 'icon' && svg.type === 'image/svg+xml' && svg.w > 0 && touch.rel === 'apple-touch-icon' && touch.w === 180 && touch.h === 180,
      ic.map(i => ({ rel: i.rel, type: i.type, sizes: i.sizes, inline: i.inline, ok: i.ok, w: i.w, h: i.h })));
    check(name + ' the drawing: a rounded green tile with a white house and a green dumbbell; the tab icons have transparent corners, the home-screen one is opaque on the page colour with the same green and white in it',
      [png, svg].every(i => i.px && i.px.corner[3] === 0 && green(i.px.tile) && white(i.px.house) && green(i.px.bar)) && touch.px && touch.px.opaque && eq(touch.px.corner, [243, 244, 239, 255]) && white(touch.px.house) && touch.px.green > 0.1 && touch.px.white > 0.05, ic.map(i => i.px));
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
  check('F10 file: "新增課表" starts with "先試一個動作" (呼吸 1 分鐘), then the three ways; the last is called "匯入課表"; no connector row (a plain file has no connector to point to), no sample row; no notes in the dialog',
    eq(ways(dn), [WAY_B, ...WAY3]) && dn.title === '新增課表' && dn.notes === 0 && eq(dn.foot, ['關閉']), ways(dn));
  check('F10b file: the dialog is centred and inside the window; its rows run top to bottom without overlapping, all the same width, and at this width the last button of every row on the same right edge', dialogOk(dn) && dn.rows.every(w => w.right === dn.rows[0].right), { box: dn.box, vw: dn.vw, rows: dn.rows.map(w => [w.at, w.right]) });
  let imp = await NF.ev(async () => { await __t.click('＋ 匯入課表', __t.modal()); const md = __t.modal(); const o = { title: md ? md.querySelector('h2').textContent : null, count: document.querySelectorAll('#modal-root .modal').length }; if (md) md.querySelector('.modal-x').click(); await __t.until(() => !__t.modal(), 1000, 15); await __t.idle(200); return o; });
  check('F10c "＋ 匯入課表" opens the dialog with the same name, "匯入課表"', imp.title === '匯入課表' && imp.count === 1, imp);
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
    n.cloud === true && n.state === 'out' && n.intro && n.landing && n.mode === 'out' && n.shown.length === 0 && n.back === null && n.acct === null && !!n.acctM && n.pos === 'sticky' && n.topbar[0] === 0 && n.topbar[2] === n.vw, { shown: n.shown, state: n.state, landing: n.landing, back: n.back, acct: n.acct, acctM: n.acctM, pos: n.pos, topbar: n.topbar });
  n = await N.ev(async () => { await __t.go('#/plans'); return __nav(); });
  check('H1a …any other page has the usual nav again, all eight tabs shown (家人 and 教室 are there, each with its sign-in button)', !n.landing && eq(n.shown, EIGHT), { shown: n.shown, landing: n.landing });
  pinned('H1b not signed in, 1728×1000', n); await N.shot(path.join(OUT, 'nav-out-1728.png'));
  await N.size(1280, 800); n = await N.ev(() => __nav()); pinned('H1c not signed in, 1280×800', n);
  await N.size(390, 844); n = await N.ev(() => __nav());
  same('H1d not signed in, 390×844: one row at the top, tabs in order', n, n.pos === 'sticky' && eq(n.shown.slice(-2), ['說明', '設定'])); await N.shot(path.join(OUT, 'nav-out-390.png'));
  await N.size(1728, 1000);
  await iconCheck(N, 'H2 on the site:');
  let ab = await N.ev(async () => { await __t.click('說明', document.querySelector('#tabs')); return { ...__nav(), has: !!document.querySelector('#main .ab-connect'), login: !!__t.find('用 Google 帳號登入') }; });
  check('H3 not signed in: "說明" is an ordinary tab: pressing it goes to #/about, marks it as the current page, and the page has the "連接 AI" block', ab.hash === '#/about' && ab.on === 'about' && ab.cur === 'about=page' && ab.has && ab.login, { hash: ab.hash, on: ab.on, cur: ab.cur, has: ab.has });

  // ---------- 先不登入，直接用：新增課表 → 讓 AI 直接連進來〔看說明〕 ----------
  await N.ev(async () => { await __t.go('#/'); await __t.click('先試試看'); await __t.idle(400); await __t.until(() => __t.find('之後再說')); const tw = tour && tour.step; __t.find('之後再說').click(); await __t.frames(2); });
  n = await N.ev(() => __nav());
  check('H4 after "先試試看" on the landing page: the home page is the training plan again; tabs unchanged', !n.intro && eq(n.shown, EIGHT), { intro: n.intro, shown: n.shown });
  pinned('H4b not signed in (using it without an account), 1728×1000', n);
  dn = await N.ev(() => __openAdd('#/plans'));
  check('H5 not signed in: the dialog has another way, "讓 AI 直接連進來" (the same words as the heading it leads to) with one button "看說明", after the three (and "先試一個動作" first); the name "MCP" is not shown; still no notes',
    eq(ways(dn), [WAY_B, ...WAY3, WAY_AI]) && dn.rows[4].cls === 'btn btn-line' && dn.rows[4].kids === 2 && !/MCP|mcp/.test(dn.bodyText) && dn.notes === 0, ways(dn));
  let j = await N.ev(() => __jump());
  const landed = (x) => x.hash === '#/about' && !x.modal && x.has && x.head === '連接 AI 應用程式' && x.feat === 'connect' && x.vis === 'visible' && x.focus && x.tabindex === '-1' && x.on === 'about' && x.over === 0 && x.ring === 'none'
    && x.hTop >= x.bar && x.hBottom <= x.vh && (near(x.cTop, x.bar + 16, 1.5) || x.y === x.maxY) && x.ys.length === 2 && x.ys[0] === x.ys[1] && x.ys[1] > 0 && x.backOff === false;
  check('H6 not signed in, 1728: choosing it closes the dialog and lands on "說明" with its "連接 AI" tab chosen, at the "連接 AI 應用程式" block: heading in view and focused, already there in the first frame after the page change (no jump), no sideways overflow', landed(j), j);

  // ---------- 登入（八個分頁都在，跟還沒登入一樣） ----------
  await N.ev(() => __signIn('n1', 'nav1@example.com', '小安'));
  n = await N.ev(async () => { await __t.go('#/'); await __t.idle(500); return __nav(); });
  check('S1 signed in: the same eight tabs, and the account chip is showing', n.state === 'in' && eq(n.shown, EIGHT) && !!n.acct, { shown: n.shown, state: n.state, acct: n.acct });
  info = pinned('S2 signed in, 1728×1000', n); await N.shot(path.join(OUT, 'nav-1728.png'));
  await N.size(1280, 800); n = await N.ev(() => __nav()); pinned('S3 signed in, 1280×800', n); await N.shot(path.join(OUT, 'nav-1280.png'));
  await N.size(390, 844); n = await N.ev(() => __nav());
  same('S4 signed in, 390×844: one row at the top (with the account chip), tabs in order', n, n.pos === 'sticky' && eq(n.shown.slice(-2), ['說明', '設定']) && !!n.acctM); await N.shot(path.join(OUT, 'nav-390.png'));
  await N.ev(() => __font('xl'));
  await N.size(1728, 1000); n = await N.ev(() => __nav()); pinned('S5 signed in, largest text, 1728×1000', n);
  await N.size(1280, 800); n = await N.ev(() => __nav());
  same('S5b signed in, largest text, 1280×800: eight tabs do not fit: the whole sidebar scrolls, and the tab list has no scrollbar of its own', n, n.sh > n.ch && n.fs === '22px' && n.navSh <= n.navCh && n.navOy === 'visible');
  await N.ev(() => __font('l')); await N.size(1728, 1000);
  seq = await tabOrder(N);
  check('S6 keyboard, signed in at 1728: Tab runs top to bottom ("上一頁" first, then all eight tabs), "說明" and "設定" last', eq(seq.map(a => a.text).filter(t => t !== '上一頁'), EIGHT) && seq.findIndex(a => a.text === '上一頁') <= 0 && seq.every((a, i) => i === 0 || a.top > seq[i - 1].top), seq.map(a => a.text + '@' + a.top));
  for (const hsh of ['#/settings', '#/about', '#/stats']) { n = await N.ev(async x => { await __t.go(x); await __t.idle(300); return __nav(); }, hsh); pinned('S7 signed in, on ' + hsh + ', 1728×1000', n); }

  // ---------- 新增課表（登入）：三種寬度 ----------
  for (const [w, h] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await N.size(w, h);
    dn = await N.ev(() => __openAdd('#/plans'));
    check(`A1 ${w}: "先試一個動作", then the four ways, in that order, the connector one in the same style (one outlined button, nothing else in the row)`, eq(ways(dn), [WAY_B, ...WAY3, WAY_AI]) && dn.rows[4].cls === 'btn btn-line' && dn.rows[4].kids === 2 && dn.rows[4].text === '讓 AI 直接連進來看說明' && dn.notes === 0 && dn.title === '新增課表', ways(dn));
    const rowH = dn.rows[4].at[3];
    check(`A2 ${w}: the connector row is laid out like the first one ("先試一個動作", plus the 1px line every later row has above it): title and button on one line, button the same height and on the same edge; every row the same width, one under the other`,
      near(rowH, dn.rows[0].at[3] + 1, 0.2) && near(dn.rows[4].bt[0][1], dn.rows[0].bt[0][1] + 1, 0.2) && dn.rows[4].bt[0][3] === dn.rows[0].bt[0][3] && dn.rows[4].right === dn.rows[0].right && dn.rows[4].at[0] === dn.rows[0].at[0] && dn.rows[4].at[2] === dn.rows[0].at[2] && dialogOk(dn),
      { rows: dn.rows.map(r => [r.title, r.at, r.bt, r.right]) });
    const capped = dn.inner > 0;   // 視窗最高到「畫面高度減掉上下各 1rem」，超過就在裡面捲
    check(`A3 ${w}: the dialog is centred and inside the window; ${capped ? `it is as tall as a dialog may be (${dn.maxH}px) and its list scrolls inside: the four ways and "關閉" are all visible without scrolling` : 'it fits the window with nothing to scroll inside'}`,
      near(dn.mid, dn.vh / 2, 1) && dn.fits && dn.innerX <= 0 && dn.over === 0 && dn.footSeen && dn.rows.slice(0, 4).every(r => r.seen)
      && (capped ? near(dn.box[3], dn.maxH, 0.6) && w < 900 : dn.rows.every(r => r.seen)), { box: dn.box, maxH: dn.maxH, mid: dn.mid, vh: dn.vh, inner: dn.inner, fits: dn.fits, seen: dn.rows.map(r => r.seen) });
    if (w !== 1280) await N.shot(path.join(OUT, `addplan-ai-${w}.png`));
    if (w === 1280) {   // 用鍵盤選
      const f = await N.ev(() => { const b = __t.find('看說明', __t.modal()); b.focus(); window.__ys = []; window.addEventListener('hashchange', () => requestAnimationFrame(() => window.__ys.push(Math.round(scrollY))), { once: true }); return document.activeElement === b; });
      await key(N, 'Enter', 13); await N.ev(async () => { await __t.until(() => window.__ys.length, 800, 15); await __t.idle(800, 100); });
      j = await N.ev(() => ({ from: '#/plans', ys: [...window.__ys, Math.round(scrollY)], ...__where() }));
      check(`A4 ${w}: chosen with the keyboard (Enter on the button): same landing`, f && landed(j), j);
    } else {
      j = await N.ev(() => __jump());
      check(`A4 ${w}: choosing it closes the dialog and lands on the "連接 AI 應用程式" block (its tab chosen) of "說明", heading focused and in view${w < 900 ? ' below the bar that stays at the top' : ''}, in place from the first frame`, landed(j) && (w >= 900 ? !j.sticky : j.sticky && j.bar > 0), j);
      await N.shot(path.join(OUT, `addplan-ai-jump-${w}.png`));
    }
    const stay = await N.ev(() => __nav());   // 捲到下面的時候，導航列有沒有還在原位
    n = await N.ev(async () => { await __t.go('#/settings'); await __t.go('#/about'); return __nav(); });
    if (w >= 900) { pinned(`A5 ${w}: on "說明" (top of the page)`, n); check(`A5b ${w}: while scrolled down to the block, the sidebar and its tabs are where they always are`, eq(stay.tabs, n.tabs) && eq(stay.topbar, n.topbar) && eq(stay.brand, n.brand), { stay: stay.tabs, top: n.tabs }); }
    else { same(`A5 ${w}: on "說明" (top of the page), the row at the top`, n); check(`A5b ${w}: while scrolled down to the block, the bar stays at the top with its tabs in the same places`, eq(stay.tabs, n.tabs) && eq(stay.topbar, n.topbar), { stay: stay.tabs, top: n.tabs }); }
  }
  await N.size(1728, 1000);
  // 上一頁：從課表過去、再回來
  let bk = await N.ev(async () => { await __t.go('#/'); await __t.go('#/plans'); await __openAdd(); const a = await __jump(); await __t.click('上一頁'); await __t.until(() => location.hash === '#/plans', 1000, 15); await __t.idle(300); return { there: a.hash, back: location.hash, modal: !!__t.modal() }; });
  check('A7 "上一頁" right after landing returns to the 課表 page, with no dialog left open', bk.there === '#/about' && bk.back === '#/plans' && !bk.modal, bk);
  // 從某一天過來選課表的那個視窗（沒有範例那一排）
  const day = await N.ev(() => { const d = new Date(); d.setDate(d.getDate() + 3); return ymd(d); });
  dn = await N.ev(x => __openAdd('#/plans/for/' + x), day);
  check('A8 picking a plan for a date: "先試一個動作" (for that date), the three ways and the connector one, which is the last row there', eq(ways(dn), [WAY_B, ...WAY3, WAY_AI]) && /^新增課表，排在 /.test(dn.title) && dn.notes === 0 && dn.fits, { n: ways(dn), title: dn.title });
  j = await N.ev(() => __jump());
  check('A9 from there too: lands on the block in "說明"', landed(j), j);
  // 已經在說明頁的時候（視窗不會在那一頁開，但函式自己要撐得住）
  let direct = await N.ev(async () => { await __t.go('#/about'); window.scrollTo(0, 0); goAboutConnect(); await __t.idle(300, 100); return { ys: [1, 1], ...__where() }; });
  check('A10 called while already on "說明": scrolls and focuses just the same, without adding a history step', direct.has && direct.focus && direct.hTop >= 0 && direct.hBottom <= direct.vh && direct.hash === '#/about', direct);
  check('Z1 no errors on the site page', N.errs.length === 0, N.errs);
  await N.close(); await srvN.close(); await be.close();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

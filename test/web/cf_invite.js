// 「分享邀請」（教室）和「分享邀請連結」（家人）：按鈕在不在、能不能按、視窗裡的字、LINE 和電子郵件的網址、複製、鍵盤、三種寬度。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔）。帳號和資料都是假的；瀏覽器是靜音的。
// 不會真的開 LINE、不會真的開郵件程式、也不會動到這台電腦的剪貼簿：三樣都在網頁載入前換成假的。
const path = require('path');
const { open, sleep } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_invite');   // 跑全部的時候 run.mjs 給好網頁和截圖的位置；單獨跑就自己整理一份
const PORT = +(process.env.CF_PORT || 9656), DEPLOY = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NAME = 'HomeGym家裡健身';
const PRE = `(() => { if (location.protocol !== 'http:') return;
  /* 不出聲 */
  try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices() { return []; }, addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false } }); } catch (e) {}
  /* 假的剪貼簿（真的那個是整台電腦共用的，不能碰）。__clipMode：'ok' 收下、'reject' 不讓寫、'none' 這個瀏覽器沒有這個功能 */
  window.__clip = []; window.__exec = []; window.__clipMode = 'ok'; window.__execMode = 'true';
  const fake = { writeText: async t => { if (window.__clipMode === 'reject') throw new DOMException('不讓寫', 'NotAllowedError'); window.__clip.push(String(t)); }, readText: async () => '' };
  Object.defineProperty(Navigator.prototype, 'clipboard', { configurable: true, get() { return window.__clipMode === 'none' ? undefined : fake; } });
  Document.prototype.execCommand = function (c) { window.__exec.push(String(c)); if (window.__execMode === 'throw') throw new Error('不支援'); return window.__execMode === 'true'; };
  /* LINE 和電子郵件：連結照按，但是不讓它真的開（記下要開的網址就好） */
  window.__opened = [];
  window.open = (...a) => { window.__opened.push('open:' + a[0]); return null; };
  document.addEventListener('click', e => { const a = e.target && e.target.closest && e.target.closest('a[href]'); if (a && /^(https:\\/\\/line\\.me|mailto:)/.test(a.getAttribute('href'))) { e.preventDefault(); window.__opened.push(a.getAttribute('href')); } }, true);
})();`;
const HELP = () => {
  /* 換到某一頁：等那一頁真的畫出來（#main 裡換成新的東西）；本來就在那一頁的話不用等 */
  window.__nav = async hash => { const m = document.querySelector('#main'), old = m.firstElementChild; if (location.hash === hash) return; location.hash = hash; await __t.until(() => m.firstElementChild && m.firstElementChild !== old); await __t.frames(2); };
  window.__modal = async old => { await __t.until(() => __t.modal() && __t.modal() !== old); return __t.modal(); };   // 等（另一個）視窗打開
  /* 分享的視窗：打開之後網頁過 40 毫秒才把游標放進去；關掉之後下一輪才把游標放回按鈕上。等到那一步做完 */
  window.__dlgOpen = async () => { await __t.until(() => { const m = __t.modal(); return m && m.contains(document.activeElement); }); await __t.frames(); };
  window.__dlgClosed = async () => { await __t.until(() => !__t.modal()); await __t.sleep(0); await __t.frames(); };
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('測試登入沒有成功：' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };
  /* 到某一頁、重讀一次（教室和人） */
  window.__goto = async hash => { await __nav('#/settings'); const live = cloud.state === 'in' && cloud.member; cloud.peopleAt = 0; await __nav(hash); if (live && /^#\/(rooms|family)$/.test(hash)) await __t.until(() => cloud.peopleAt !== 0); await __t.quiet(); };   // 教室和家人那兩頁會重讀；讀完、畫好就往下
  /* 教室頁是一個教室一張卡片，點進去才是那個教室：__room 是「現在就在那個教室裡」的話回傳那一頁；__in 不在的話點卡片進去 */
  window.__room = name => { const m = document.querySelector('#main'), h1 = m.querySelector('h1'); return /^#\/rooms\//.test(location.hash) && h1 && h1.textContent === name ? m : null; };
  window.__open = async name => { await __nav('#/rooms'); await __t.quiet(); const c = [...document.querySelectorAll('.room-card')].find(x => x.querySelector('h2').textContent === name); await __nav(c.getAttribute('href')); await __t.quiet(); return document.querySelector('#main'); };
  window.__in = async name => __room(name) || await __open(name);
  /* 一個一個教室點進去看，再回到教室頁 */
  window.__each = async () => { const out = [];
    for (const href of [...document.querySelectorAll('.room-card')].map(c => c.getAttribute('href'))) { await __nav(href); await __t.quiet(); const r = document.querySelector('#main');
      out.push({ name: r.querySelector('h1').textContent, mine: /我是教練/.test(r.querySelector('.room-badges').textContent), n: r.querySelectorAll('[data-share]').length, inRow: r.querySelectorAll('.room-inv > .row > [data-share]').length, inv: !!r.querySelector('.room-inv') }); }
    if (out.length) await __nav('#/rooms');
    return out; };
  window.__invite = async (name, email) => { const r = await __in(name), i = r.querySelector('.room-inv input'); i.value = email; await __t.click('邀請', r); await __t.quiet(); };
  window.__newRoom = async name => { await __nav('#/rooms'); await __t.quiet(); await __t.click('＋ 開一個教室'); const md = __t.modal(); md.querySelector('input.input').value = name; await __t.click('建立', md); await __t.until(() => !!__room(name)); await __t.quiet(); };   // 開好就進到那個教室
  /* 一排裡面每個東西相對於那一排的位置（那一排自己會因為上面多了東西而往下移，所以比的是排裡面的相對位置） */
  const rel = (row, el) => { const a = row.getBoundingClientRect(), b = el.getBoundingClientRect(); return [Math.round(b.left - a.left), Math.round(b.top - a.top), Math.round(b.width), Math.round(b.height)]; };
  const rowOf = row => row ? { w: Math.round(row.getBoundingClientRect().width), h: Math.round(row.getBoundingClientRect().height), text: row.textContent,
    items: [...row.children].map(c => ({ what: c.tagName === 'BUTTON' ? c.textContent : c.querySelector('input') ? 'input' : c.tagName, at: rel(row, c), off: c.tagName === 'BUTTON' ? c.disabled : undefined, cls: c.tagName === 'BUTTON' ? c.className : undefined, share: c.dataset.share })) } : null;
  window.__roomRow = name => { const r = __room(name); return r ? rowOf(r.querySelector('.room-inv > .row')) : null; };
  window.__famRow = () => { const i = document.querySelector('#main .room-inv input[type=email]'); return i ? rowOf(i.closest('.row')) : null; };
  window.__shares = () => [...document.querySelectorAll('[data-share]')].map(b => b.dataset.share + (b.disabled ? '(x)' : ''));
  /* 現在開著的那個視窗 */
  window.__dlg = () => { const m = __t.modal(); if (!m) return null; const box = m.querySelector('.share-text'), body = m.querySelector('.modal-body'), foot = [...m.querySelectorAll('.modal-foot > *')];
    const mr = m.getBoundingClientRect(), inside = el => { const r = el.getBoundingClientRect(); return r.left >= mr.left - 0.5 && r.right <= mr.right + 0.5; };
    return { title: m.querySelector('h2').textContent, label: m.getAttribute('aria-label'), text: box ? box.textContent : null, readOnly: box ? (box.getAttribute('role') === 'textbox' && box.getAttribute('aria-readonly') === 'true' && !box.isContentEditable && box.tagName === 'DIV') : null, boxLabel: box ? box.getAttribute('aria-label') : null,
      bodyKids: body.children.length, bodyText: body.textContent, tab: box ? box.tabIndex : null, scrollX: box ? box.scrollWidth - box.clientWidth : null, scrollY: box ? box.scrollHeight - box.clientHeight : null,
      foot: foot.map(b => ({ tag: b.tagName, text: b.textContent, cls: b.className, href: b.getAttribute('href'), target: b.getAttribute('target'), rel: b.getAttribute('rel') })),
      focus: document.activeElement ? (document.activeElement.textContent || document.activeElement.tagName) : null, x: !!m.querySelector('.modal-x'),
      fits: mr.left >= 0 && mr.right <= innerWidth + 0.5 && mr.top >= 0 && mr.bottom <= innerHeight + 0.5, inside: [...foot, box].every(inside), sel: String(getSelection()), widths: foot.map(b => Math.round(b.getBoundingClientRect().width)), tops: foot.map(b => Math.round(b.getBoundingClientRect().top)), active: document.activeElement === box ? 'box' : document.activeElement ? document.activeElement.textContent : null }; };
  window.__focusShare = key => { const b = [...document.querySelectorAll('#main [data-share]')].find(x => x.dataset.share === key); b.focus(); return document.activeElement === b; };
  window.__active = () => { const a = document.activeElement; return a ? { tag: a.tagName, text: a.textContent, share: a.dataset ? a.dataset.share || null : null, connected: a.isConnected } : null; };
};
const key = async (P, k, vk, text) => { const base = { key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk };
  await P.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(text ? { text } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base });
  await P.ev(async () => { await __t.sleep(50); await __t.frames(); }); };   // 網頁開視窗之後過 40 毫秒才放游標（它自己的計時器），所以等 50 毫秒；之後的都在下一輪就做完
const mail = href => { const u = new URL(href); return { to: u.pathname, subject: u.searchParams.get('subject'), body: u.searchParams.get('body'), keys: [...u.searchParams.keys()].join(',') }; };
const lineText = href => { const m = /^https:\/\/line\.me\/R\/share\?text=([^&#]*)$/.exec(href || ''); return m ? decodeURIComponent(m[1]) : null; };
const EMAILS = /an@example\.com|bao@example\.com|qi@example\.com|@/;

(async () => {
  const be = await backend(PORT);
  const srvA = await front(DEPLOY, be.url), srvB = await front(DEPLOY, be.url), srvC = await front(DEPLOY, be.url);
  const A = await open(srvA.url + '/', 'invA', { pre: PRE, plans: 0 });   // 小安：教練
  const B = await open(srvB.url + '/', 'invB', { pre: PRE, plans: 0 });   // 阿寶：學生
  const C = await open(srvC.url + '/', 'invC', { pre: PRE, plans: 0 });   // 小琪：另一個教練
  for (const p of [A, B, C]) { await p.send('Emulation.setFocusEmulationEnabled', { enabled: true }); await p.ev(HELP); await p.ev(() => __settle()); }
  const SITE_A = srvA.url + '/';
  const famText = url => `我在「${NAME}」邀請你當家人，我們可以互相看到運動的進度。\n打開這個連結，用你的 Google 帳號登入，就可以接受邀請（7 天內有效，只能用一次）：\n${url}`;
  const links = async () => (await be.admin('faminv')).filter(x => x.data.from === 'a1' && typeof x.data.exp === 'number').map(x => x.id);
  const roomText = (name, site) => `我在「${NAME}」開了教室「${name}」，邀請你一起運動。\n用我邀請的那個 Google 帳號登入，就會看到邀請：\n${site}`;

  // ---------- V0 還沒登入 ----------
  let a = await A.ev(async () => { await __goto('#/rooms'); const r = __shares(); await __goto('#/family'); return { rooms: r, fam: __shares(), hash: location.hash }; });
  check('V0 not signed in: no "share the invitation" button anywhere', eq(a.rooms, []) && eq(a.fam, []), a);

  // ---------- V1 家人：分享邀請連結 ----------
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  let f0 = await A.ev(async () => { await __goto('#/family'); const hid = document.querySelector('#main .room-inv .inv-row').hidden, head = [...document.querySelectorAll('#main .soc-head .btn')].map(b => b.textContent + ':' + Math.round(b.getBoundingClientRect().width));
    await __t.click('＋ 邀請家人'); await __t.frames(); return { hid, head, focus: document.activeElement === document.querySelector('#main .room-inv input[type=email]'), row: __famRow(), shares: __shares() }; });
  check('V1a family part of the community page: the email box is hidden until "＋ 邀請家人" (beside the heading, as wide as "＋ 開一個教室") is pressed, then it opens with the cursor in it; "share an invite link" sits in the row after "invite" and can be pressed straight away (a link needs nobody invited first); nothing else is written in that row',
    f0.hid && f0.focus && f0.head.length === 2 && f0.head[0].startsWith('＋ 邀請家人:') && f0.head[0].split(':')[1] === f0.head[1].split(':')[1] && f0.row && eq(f0.row.items.map(i => i.what), ['input', '邀請', '分享邀請連結']) && f0.row.items[2].off === false && f0.row.items[2].cls === 'btn btn-line' && f0.row.items[2].share === 'fam-link' && f0.row.items[1].off === false && eq(f0.shares, ['fam-link']) && f0.row.text === '邀請分享邀請連結', f0);
  let f1 = await A.ev(async () => { const i = document.querySelector('#main input[type=email]'); i.value = 'bao@example.com'; await __t.click('邀請'); await __t.until(() => document.querySelectorAll('#main .room-chip').length === 1, 10000); await __t.quiet(); return { row: __famRow(), shares: __shares(), chips: document.querySelectorAll('#main .room-chip').length }; });
  check('V1b after inviting someone by email (shown above the row as not accepted yet): nothing in that row moved or changed size',
    f1.chips === 1 && f1.row.items[2].off === false && eq(f1.shares, ['fam-link']) && eq(f1.row.items.map(i => i.at), f0.row.items.map(i => i.at)) && f1.row.w === f0.row.w && f1.row.h === f0.row.h, { before: f0.row, after: f1.row });
  let d = await A.ev(async () => { await __t.click('分享邀請連結'); await __dlgOpen(); return __dlg(); });
  const L1 = await links(), URL1 = SITE_A + '#/family/join/' + L1[0];
  const fm = d && d.foot[2] ? mail(d.foot[2].href) : {};
  check('V1c the dialog: titled for the family invite link, the invitation text with a new single-use link in a read-only box, three actions, nothing else written in it; focus is on the first action',
    L1.length === 1 && d && d.title === '分享家人的邀請連結' && d.label === d.title && d.text === famText(URL1) && d.readOnly === true && d.boxLabel === '邀請訊息' && d.tab === 0 && d.bodyKids === 1 && d.bodyText === d.text && d.x
    && eq(d.foot.map(b => [b.tag, b.text]), [['BUTTON', '複製訊息'], ['A', '用 LINE 傳'], ['A', '寄電子郵件']]) && d.foot[0].cls === 'btn btn-primary btn-lg' && d.foot[1].cls === 'btn btn-line btn-lg' && d.foot[2].cls === 'btn btn-line btn-lg' && d.focus === '複製訊息' && d.scrollX === 0, { d, L1 });
  check('V1d LINE link carries exactly the text (new tab, noopener) and no address of anyone; the mail link has nobody filled in (whoever gets the link can use it), a subject and the same text; the text itself names nobody',
    d && lineText(d.foot[1].href) === d.text && d.foot[1].target === '_blank' && d.foot[1].rel === 'noopener' && !EMAILS.test(decodeURIComponent(d.foot[1].href)) && !EMAILS.test(d.text)
    && fm.to === '' && fm.subject === `邀請你當家人｜${NAME}` && fm.body === d.text && fm.keys === 'subject,body' && d.foot[2].target === null, { line: d && d.foot[1], mail: d && d.foot[2] });

  // ---------- V2 複製 ----------
  let c = await A.ev(async () => { const out = {}; const md = __t.modal(), n0 = __toasts.length;
    await __t.click('複製訊息', md); out.ok = { clip: __clip.slice(), exec: __exec.slice(), toast: __toasts.slice(n0), open: !!__t.modal() };
    __clipMode = 'reject'; __clip.length = 0; const n1 = __toasts.length; await __t.click('複製訊息', md); out.reject = { clip: __clip.slice(), exec: __exec.slice(), toast: __toasts.slice(n1), d: __dlg() };
    __clipMode = 'none'; __execMode = 'false'; __exec.length = 0; getSelection().removeAllRanges(); md.querySelector('.modal-foot .btn').focus(); const n2 = __toasts.length; await __t.click('複製訊息', md); out.none = { exec: __exec.slice(), toast: __toasts.slice(n2), d: __dlg() };
    __execMode = 'throw'; __exec.length = 0; getSelection().removeAllRanges(); const n3 = __toasts.length; await __t.click('複製訊息', md); out.thrown = { exec: __exec.slice(), toast: __toasts.slice(n3), d: __dlg(), open: !!__t.modal() };
    __clipMode = 'ok'; __execMode = 'true'; __clip.length = 0; __exec.length = 0; return out; });
  check('V2a "copy the message" puts exactly the text on the clipboard and says "copied"; the dialog stays open', eq(c.ok.clip, [d.text]) && eq(c.ok.exec, []) && eq(c.ok.toast, ['已複製']) && c.ok.open, c.ok);
  check('V2b clipboard refused: the whole text is selected in the box and the older copy command is used instead, then "copied"', eq(c.reject.clip, []) && eq(c.reject.exec, ['copy']) && eq(c.reject.toast, ['已複製']) && c.reject.d.active === 'box' && c.reject.d.sel === d.text, c.reject);
  check('V2c no clipboard at all and the older command fails (or throws): no "copied", nothing breaks, and the text is left selected for the person to copy', eq(c.none.exec, ['copy']) && eq(c.none.toast, []) && c.none.d.active === 'box' && c.none.d.sel === d.text
    && eq(c.thrown.exec, ['copy']) && eq(c.thrown.toast, []) && c.thrown.d.sel === d.text && c.thrown.open, { none: c.none, thrown: c.thrown });

  // ---------- V3 LINE、電子郵件：按了只是照那個網址開，網頁自己不寄、不送任何東西 ----------
  const before = srvA.seen.length;
  let o = await A.ev(async () => { const md = __t.modal(); __opened.length = 0; md.querySelectorAll('.modal-foot a')[0].click(); await __t.frames(); md.querySelectorAll('.modal-foot a')[1].click(); await __t.quiet(); return { opened: __opened.slice(), open: !!__t.modal(), hash: location.hash }; });
  check('V3 pressing "LINE" and "email" follows those two links and nothing else: the page itself sends nothing to the server, and the dialog stays',
    o.opened.length === 2 && lineText(o.opened[0]) === d.text && /^mailto:\?subject=/.test(o.opened[1]) && o.open && o.hash === '#/family' && srvA.seen.slice(before).filter(x => x.method !== 'GET' && !/\/api\/read/.test(x.url)).length === 0, { o, calls: srvA.seen.slice(before).map(x => x.method + ' ' + x.url) });

  // ---------- V4 鍵盤 ----------
  await key(A, 'Escape', 27);
  let k = await A.ev(() => ({ open: !!__t.modal(), active: __active() }));
  check('V4a Escape closes the dialog and focus goes back to "share an invite link"', !k.open && k.active && k.active.share === 'fam-link' && k.active.text === '分享邀請連結', k);
  await key(A, 'Enter', 13, '\r');
  k = await A.ev(async () => { await __dlgOpen(); return { d: __dlg() }; });
  const d4 = k.d || {}, L2 = await links();
  check('V4b Enter on the focused button opens it again with a new link (each link works once), focus on "copy the message"', k.d && k.d.title === '分享家人的邀請連結' && k.d.focus === '複製訊息' && L2.length === 2 && k.d.text === famText(SITE_A + '#/family/join/' + L2.find(x => x !== L1[0])) && k.d.text !== d.text, { k, L2 });
  await key(A, 'Enter', 13, '\r');
  k = await A.ev(async () => { await __t.until(() => __clip.length > 0); await __t.frames(); return { clip: __clip.slice(), toast: __t.lastToast(), open: !!__t.modal() }; });
  const kc = k;
  await key(A, 'Tab', 9); const t1 = await A.ev(() => __active());
  await key(A, 'Tab', 9); const t2 = await A.ev(() => __active());
  await key(A, 'Escape', 27); k = await A.ev(() => ({ open: !!__t.modal(), active: __active() }));
  check('V4c Enter there copies; Tab goes on to LINE, then email; Escape closes and focus is back on the button', eq(kc.clip, [d4.text]) && kc.toast === '已複製' && kc.open && t1.text === '用 LINE 傳' && t2.text === '寄電子郵件' && !k.open && k.active.share === 'fam-link', { kc, t1, t2, k });
  k = await A.ev(async () => { await __t.click('分享邀請連結'); const m = await __modal(); m.querySelector('.modal-x').click(); await __dlgClosed(); return { open: !!__t.modal(), active: __active() }; });
  check('V4d the close button (✕) does the same', !k.open && k.active.share === 'fam-link', k);

  // ---------- V5 教室 ----------
  let r0 = await A.ev(async () => { await __goto('#/rooms'); await __newRoom('週六班'); return { row: __roomRow('週六班'), shares: __shares(), name: document.querySelector('#main h1').textContent }; });
  const idOf = name => A.ev(n => { const r = cloud.rooms.find(x => x.name === n); return r ? r.id : null; }, name);
  const RID = await idOf('週六班');
  check('V5a my own classroom with nobody invited: the button is in the invite row after "invite" and cannot be pressed; nothing else is written in that row',
    r0.row && eq(r0.row.items.map(i => i.what), ['input', '邀請', '分享邀請']) && r0.row.items[2].off === true && r0.row.items[2].cls === 'btn btn-line' && r0.row.items[2].share === 'room-' + RID && r0.row.text === '邀請分享邀請' && r0.shares.includes(`room-${RID}(x)`), r0);
  let r1 = await A.ev(async () => { await __invite('週六班', 'bao@example.com'); const one = __roomRow('週六班'); await __invite('週六班', 'qi@example.com'); const md = __t.modal(); const asked = md ? md.querySelector('h2').textContent : null; await __t.quiet();
    return { one, row: __roomRow('週六班'), chips: [...__room('週六班').querySelectorAll('.room-chip')].map(c => c.querySelector('span').textContent), asked }; });
  check('V5b after inviting (any account is invited straight away, no question): the button can be pressed; every control in that row is where it was and the size it was (the row itself only moved down under the names)',
    r1.one.items[2].off === false && r1.row.items[2].off === false && eq(r1.one.items.map(i => i.at), r0.row.items.map(i => i.at)) && eq(r1.row.items.map(i => i.at), r0.row.items.map(i => i.at)) && r1.row.w === r0.row.w && r1.row.h === r0.row.h && r1.chips.length === 2 && r1.asked === null, { before: r0.row, one: r1.one, after: r1.row, chips: r1.chips });
  d = await A.ev(async () => { await __t.click('分享邀請', await __in('週六班')); await __dlgOpen(); return __dlg(); });
  const rm = d && d.foot[2] ? mail(d.foot[2].href) : {};
  check('V5c the classroom dialog: titled with the classroom, the classroom wording with its name and the site address; LINE carries exactly that text; mail goes to the two who have not joined; no address in the text or the LINE link',
    d && d.title === '分享「週六班」的邀請' && d.text === roomText('週六班', SITE_A) && d.readOnly && d.bodyKids === 1 && eq(d.foot.map(b => b.text), ['複製訊息', '用 LINE 傳', '寄電子郵件']) && d.focus === '複製訊息'
    && lineText(d.foot[1].href) === d.text && !EMAILS.test(decodeURIComponent(d.foot[1].href)) && !EMAILS.test(d.text) && rm.to === 'bao@example.com,qi@example.com' && rm.subject === `邀請你加入「週六班」｜${NAME}` && rm.body === d.text, d);
  /* 開著的時候畫面重畫了（同步、別人加入都會重畫）：關掉之後游標還是回到「現在畫面上的」那一顆 */
  k = await A.ev(async () => { const old = __room('週六班').querySelector('[data-share]'); refresh(); await __dlgClosed(); return { open: !!__t.modal(), active: __active(), fresh: document.activeElement !== old && !old.isConnected }; });
  check('V5d the page redrew while the dialog was open (a redraw closes any dialog): focus lands on the button that is on screen now, not on the one that was thrown away', !k.open && k.active && k.active.share === 'room-' + RID && k.active.connected && k.fresh, k);
  /* 名稱裡有符號的教室：兩個網址解開來還是原本的字 */
  const ODD = 'A&B 100%「測」#?+=';
  d = await A.ev(async odd => { await __newRoom(odd); await __invite(odd, 'bao@example.com'); await __t.click('分享邀請', await __in(odd)); await __dlgOpen(); const x = __dlg(); __t.modal().querySelector('.modal-x').click(); await __dlgClosed(); return x; }, ODD);
  const om = d && d.foot[2] ? mail(d.foot[2].href) : {};
  check('V5e a classroom name full of symbols comes through both links unchanged', d && d.title === `分享「${ODD}」的邀請` && d.text === roomText(ODD, SITE_A) && lineText(d.foot[1].href) === d.text && om.body === d.text && om.subject === `邀請你加入「${ODD}」｜${NAME}` && om.to === 'bao@example.com' && om.keys === 'subject,body', { d, om });
  let all = await A.ev(async () => { await __nav('#/rooms'); await __t.quiet(); return __each(); });
  check('V5f every classroom I coach has exactly one such button, in its invite row', all.length === 2 && all.every(r => r.mine && r.n === 1 && r.inRow === 1), all);

  // ---------- V6 三種寬度 ----------
  const lay = async (P, w, hh, name, openIt) => {
    await P.size(w, hh);
    const closed = await P.ev(async () => { await __t.frames(); return { over: __t.overflow(), rows: [...document.querySelectorAll('.room-inv > .row, #main .card .row')].filter(r => r.querySelector('[data-share]')).map(r => { const rr = r.getBoundingClientRect(); return [...r.children].every(c => { const b = c.getBoundingClientRect(); return b.left >= rr.left - 0.5 && b.right <= rr.right + 0.5 && b.width > 40; }) && rr.right <= innerWidth; }) }; });
    await P.shot(path.join(OUT, `invite-${name}-${w}.png`));
    const dl = await P.ev(async fn => { await new Function('return (' + fn + ')()')(); await __dlgOpen(); const x = __dlg(); return { ...x, over: __t.overflow() }; }, String(openIt));
    await P.shot(path.join(OUT, `invite-${name}-dialog-${w}.png`));
    await P.ev(async () => { __t.modal().querySelector('.modal-x').click(); await __dlgClosed(); });
    return { closed, dl };
  };
  const openRoom = async () => __t.click('分享邀請', await __in('週六班'));
  const L = {};
  await A.ev(() => __open('週六班'));
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 800]]) L[w] = await lay(A, w, hh, 'rooms', openRoom);
  check('V6a classroom page at 1728, 1280 and 390 wide: no sideways scrolling, every control of the invite rows inside its row; the dialog fits the screen with its box and three actions inside it, and the text needs no scrolling',
    [1728, 1280, 390].every(w => L[w].closed.over === 0 && L[w].closed.rows.length === 1 && L[w].closed.rows.every(Boolean) && L[w].dl.over === 0 && L[w].dl.fits && L[w].dl.inside && L[w].dl.scrollX === 0 && L[w].dl.scrollY <= 0), L);
  await A.ev(() => __goto('#/family'));
  const LF = {};
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 800]]) LF[w] = await lay(A, w, hh, 'family', async () => { await __t.click('分享邀請連結'); await __dlgOpen(); });
  check('V6c on a phone the three actions are one per line and equally wide; on wider screens they share one line',
    new Set(L[390].dl.widths).size === 1 && new Set(L[390].dl.tops).size === 3 && new Set(L[1280].dl.tops).size === 1 && new Set(L[1728].dl.tops).size === 1, { 390: [L[390].dl.widths, L[390].dl.tops], 1280: L[1280].dl.tops });
  check('V6b family page at the same three widths: the same', [1728, 1280, 390].every(w => LF[w].closed.over === 0 && LF[w].closed.rows.length === 1 && LF[w].closed.rows.every(Boolean) && LF[w].dl.over === 0 && LF[w].dl.fits && LF[w].dl.inside && LF[w].dl.scrollX === 0 && LF[w].dl.scrollY <= 0), LF);
  await A.size(1728, 1000);

  // ---------- V7 學生、別人的教室 ----------
  await B.ev(() => __signIn('b1', 'bao@example.com', '阿寶'));
  let b = await B.ev(async () => { await __goto('#/rooms'); const invited = { shares: __shares(), invs: document.querySelectorAll('.room-invs .set-line').length };
    const line = [...document.querySelectorAll('.room-invs .set-line')].find(l => /週六班/.test(l.textContent)); await __t.click('加入', line); await __t.quiet(); await __goto('#/rooms');
    const joined = { shares: __shares(), cards: (await __each()).map(r => r.name + ':' + r.inv) };
    await __nav('#/family'); await __t.quiet(); return { invited, joined, famHash: location.hash, famShares: __shares() }; });
  check('V7a a student never sees the classroom button: not on an invitation, not on a classroom they joined; the community page has only the family link button',
    eq(b.invited.shares, ['fam-link']) && b.invited.invs >= 1 && eq(b.joined.shares, ['fam-link']) && b.joined.cards.some(x => x === '週六班:false') && b.famHash === '#/family' && eq(b.famShares, ['fam-link']), b);
  /* 阿寶加入了：週六班的信只剩小琪 */
  let af = await A.ev(async () => { await __goto('#/rooms'); await __t.click('分享邀請', await __in('週六班')); await __dlgOpen(); const room = __dlg(); __t.modal().querySelector('.modal-x').click(); await __dlgClosed(); const chips = [...__room('週六班').querySelectorAll('.room-chip')].length;
    return { room: room.foot[2].href, chips }; });
  check('V7b once someone has joined a classroom of mine, its mail goes only to those still missing', mail(af.room).to === 'qi@example.com' && af.chips === 1, af);
  await C.ev(() => __signIn('q1', 'qi@example.com', '小琪'));
  let cc = await C.ev(async () => { await __goto('#/rooms'); const line = [...document.querySelectorAll('.room-invs .set-line')].find(l => /週六班/.test(l.textContent)); await __t.click('不要', line); await __t.quiet();
    await __newRoom('小琪班'); await __invite('小琪班', 'an@example.com');
    return { shares: __shares(), mine: (await __nav('#/rooms'), await __t.quiet(), await __each()).map(r => r.name + ':' + r.n), id: (cloud.rooms.find(r => r.name === '小琪班') || {}).id }; });
  check('V7c another coach has the button on their own classroom only', eq(cc.shares, ['room-' + cc.id]) && cc.mine.includes('小琪班:1'), cc);
  let a2 = await A.ev(async () => { await __goto('#/rooms'); const line = [...document.querySelectorAll('.room-invs .set-line')].find(l => /小琪班/.test(l.textContent)); const pend = __shares().length; await __t.click('加入', line); await __t.quiet(); await __goto('#/rooms');
    return { pend, cards: await __each(), row: (await __open('週六班'), __roomRow('週六班')) }; });
  const theirs = a2.cards.find(r => r.name === '小琪班');
  check('V7d a classroom I joined but do not coach has no such button, while my own still do; with the last invitation declined, mine cannot be pressed again and its row is exactly as it was at the start',
    theirs && !theirs.mine && theirs.n === 0 && a2.cards.filter(r => r.mine).every(r => r.n === 1) && a2.row.items[2].off === true && eq(a2.row.items.map(i => i.at), r0.row.items.map(i => i.at)) && a2.row.h === r0.row.h, a2);

  // ---------- V8 整個過程 ----------
  const errs = [...A.errs, ...B.errs, ...C.errs].filter(e => !/permission-denied|404|403|Failed to load resource/.test(e));
  const opened = [await A.ev(() => __opened.slice()), await B.ev(() => __opened.slice()), await C.ev(() => __opened.slice())];
  check('V8 nothing was really opened (LINE, mail) or written to the real clipboard during the whole run, and the pages reported no errors', opened[0].every(u => /^(https:\/\/line\.me\/R\/share\?text=|mailto:)/.test(u)) && opened[1].length === 0 && opened[2].length === 0 && errs.length === 0, { errs, n: opened.map(x => x.length) });

  for (const p of [A, B, C]) await p.close();
  for (const s of [srvA, srvB, srvC]) await s.close();
  await be.close();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });

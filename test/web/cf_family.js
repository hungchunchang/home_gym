// 家人：兩個人之間的關係（邀請、接受之後互相看得到；任何一邊移除就都看不到；不會傳下去）。
// 接本機的後端（server/dev.mjs，資料庫是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的；不用瀏覽器自己的對話框（確認用網頁自己的視窗）。
//   F0–F5  用 email 邀請 → 對方接受（畫面不動）→ 兩邊都看得到 → 家人頁的樣子
//   F6     邀請連結：不用 email、用一次、過期就不能用；不會傳下去
//   F7     家人不能互相指派課表（卡片上沒有那顆按鈕，雲端也擋）
//   F8     紀錄頁「看誰的紀錄」：我／家人／每個教室，是家人又在教室裡的只出現一次（放在家人）
//   F9     三種寬度：不超出畫面；截圖
//   F10    移除：兩邊馬上看不到
//   F11    舊的「家人」教室搬成家人：每個人寫自己這一邊、搬好之後教室收掉、紀錄都在、再跑一次不會多東西
const path = require('path'); const fs = require('fs');
const { open } = require('./lib/cdp.js'); const { backend, front, HELP } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_family');
const PORT = +(process.env.CF_PORT || 9672);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const zh = a => a.slice().sort((x, y) => x.localeCompare(y, 'zh-Hant'));   // 家人照名字排（跟教室的卡片一樣）
const T = { $serverTime: true };
/* 整頁截圖（手機寬度的時候畫面一次放不下） */
const fullShot = async (P, f) => { const [w, h] = await P.ev(() => [innerWidth, document.documentElement.scrollHeight]);
  const r = await P.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: h, scale: 1 } }); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); };

/* 網頁裡用的小工具：到家人頁（先把家人和教室重讀一次），回傳畫面上的樣子 */
const FAM = () => {
  window.__who = async name => { const s = document.querySelector('.rtop .rwho-s'), o = [...s.options].find(x => x.textContent === name); if (!o) throw new Error('選單裡沒有：' + name); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); await __t.quiet(); };
  window.__bell = async () => { const b = [...document.querySelectorAll('.bell-b')].find(x => x.offsetParent); if (b && b.getAttribute('aria-expanded') !== 'true') { b.click(); await __t.frames(); } return !!b; };   // 打開右上角的通知
  window.__fam = async () => {
    if (cloud.state === 'in') await cloudPeople(); location.hash = '#/settings'; await __t.quiet(); location.hash = '#/social'; await __t.quiet();
    const tab = document.querySelector('#tabs [data-tab="social"]'), row = document.querySelector('.room-inv .row');
    return { tab: !tab.hidden, n: tab.dataset.n || null, h1: document.querySelector('#main h1').textContent, status: [...document.querySelectorAll('#main [role=status], #main .empty h2')].filter(x => !x.closest('.soc-rooms')).map(x => x.textContent).join('|'),   // 社群頁下面教室那一段的不算
      invites: [...document.querySelectorAll('.room-invs .set-line')].filter(l => !/教室/.test(l.querySelector('.soc-tag').textContent)).map(l => ({ name: l.querySelector('.label').textContent, email: (l.querySelector('.muted') || {}).textContent || '', btns: [...l.querySelectorAll('button')].map(b => b.textContent).join('|') })),
      cards: [...document.querySelectorAll('.fam-card')].map(c => c.querySelector('.fam-top strong').textContent + [...c.querySelectorAll(':scope > .soc-act button')].filter(b => b.textContent !== '看紀錄').map(b => '+' + b.textContent).join('')),   // 每張都有的「看紀錄」另外查（F5b）
      see: [...document.querySelectorAll('.fam-card')].every(c => (c.querySelector(':scope > .soc-act button') || {}).textContent === '看紀錄'),
      chips: [...document.querySelectorAll('.room-chip')].map(c => c.querySelector('span').textContent + '|' + c.querySelector('button').getAttribute('aria-label')),
      row: row ? [...row.querySelectorAll('button')].map(b => b.textContent).join('|') : null, ph: (document.querySelector('.room-inv input') || {}).placeholder || null,
      share: !!document.querySelector('.soc-share'), order: [...document.querySelectorAll('#main .soc-sec')].map(x => x.classList.contains('soc-rooms') ? 'rooms' : 'fam').join(),
      rooms: [...document.querySelectorAll('#tabs [data-tab="social"]')].map(t => t.dataset.n || '').join() };
  };
  window.__see = async uid => { const r = await __denied((fb, db) => fb.getDoc(fb.doc(db, 'users', uid))), l = await __denied((fb, db) => fb.getDocs(fb.collection(db, 'users', uid, 'logs'))); return r + '/' + l; };
  window.__famOpen = async () => { if (document.querySelector('.room-inv .inv-row').hidden) { await __t.click('＋ 邀請家人'); await __t.frames(); } };
  window.__email = async e => { await __famOpen(); const i = document.querySelector('.room-inv input'); i.value = e; await __t.click('邀請'); await __t.quiet(); return __t.lastToast(); };
  /* 版面量一量：超出畫面多少、每一塊有沒有超出 #main、卡片是不是一樣寬 */
  window.__lay = (sel = '#main') => {
    const main = document.querySelector('#main').getBoundingClientRect(), out = el => { const r = el.getBoundingClientRect(); return r.left < main.left - 1 || r.right > main.right + 1; };
    const root = document.querySelector(sel) || document.querySelector('#main');
    const els = [...root.querySelectorAll('.card, .fam-card, .room-inv, .room-inv .row > *, .chip, .rwho-g, .rwho-b, .rwho-l, .fam-card button, .set-line button')].filter(el => el.getClientRects().length);
    const cards = [...document.querySelectorAll('.fam-card')].map(c => Math.round(c.getBoundingClientRect().width));
    return { over: __t.overflow(), outside: els.filter(out).map(e => e.className + ':' + e.textContent.slice(0, 20)), cards, sameW: cards.every(w => w === cards[0]),
      clipped: [...root.querySelectorAll('button')].filter(b => b.offsetParent && b.scrollWidth > b.clientWidth + 1).map(b => b.textContent) };
  };
};

(async () => {
  const be = await backend(PORT), admin = be.admin, ids = async p => (await admin(p)).map(d => d.id);
  const srvA = await front(SITE_DIR, be.url), srvB = await front(DEPLOY_DIR, be.url), srvC = await front(DEPLOY_DIR, be.url), srvE = await front(DEPLOY_DIR, be.url);
  const A = await open(srvA.url + '/' + encodeURIComponent('運動筆記.html'), 'famA');   // 小安：裝置上有課表和紀錄
  const B = await open(srvB.url + '/', 'famB', { plans: 0 });                         // 媽媽
  const C = await open(srvC.url + '/', 'famC', { plans: 0 });                         // 爸爸（用邀請連結）
  const E = await open(srvE.url + '/', 'famE', { plans: 0 });                         // 舊的「家人」教室那幾個人輪流用這一台
  for (const p of [A, B, C, E]) { await p.ev(HELP); await p.ev(FAM); await p.ev(() => __settle()); }
  await A.ev(async () => { const plan = [...S.plans.values()][0]; await addPastLog(plan, plan.sessions[0], ymd(addDays(new Date(), -1))); });

  // ---------- F0 還沒登入 ----------
  let a = await A.ev(() => __fam());
  check('F0 not signed in: the "family" tab is there (like "classroom") and the page offers sign-in', a.tab && a.h1 === '社群' && a.status === '還沒登入', a);

  // ---------- F1 登入、還沒有家人 ----------
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  a = await A.ev(() => __fam());
  check('F1 signed in with no family: "no family yet" (no "family can see" card yet; family comes before classrooms when I coach none), then the email box with "invite" and "share an invite link"; no cards, no invitations; no family list was created',
    a.tab && a.status === '還沒有家人' && !a.share && a.order === 'fam,rooms' && a.cards.length === 0 && a.invites.length === 0 && a.row === '邀請|分享邀請連結' && a.ph === 'Google 帳號的 email' && (await admin('family/main')).length === 0, a);
  for (const [w, h] of [[1728, 1000], [390, 844]]) { await A.size(w, h); await A.ev(() => __fam()); const l = await A.ev(() => __lay()); check(`F1b empty page at ${w}: nothing sticks out`, l.over === 0 && !l.outside.length && !l.clipped.length, l); await A.shot(path.join(OUT, `family-empty-${w}.png`)); }
  await A.size(1728, 1000);

  // ---------- F2 用 email 邀請 ----------
  let t = await A.ev(async () => ({ bad: await __email('abc'), self: await __email('an@example.com'), ok: await __email('mom@example.com'), again: await __email('mom@example.com') }));
  a = await A.ev(() => __fam());
  let inv = (await admin('faminv')).map(d => d.data);
  check('F2 inviting by email: a bad address and my own are refused; the invitation is sent and shows as "not accepted yet" with a ✕ to take it back; the same address twice is refused',
    t.bad === '請輸入完整的 email' && t.self === '這是你自己的帳號' && t.ok === '已邀請 mom@example.com' && t.again === '已經邀請過了' && eq(a.chips, ['mom@example.com・還沒接受|收回給 mom@example.com 的邀請'])
    && inv.length === 1 && inv[0].to === 'mom@example.com' && inv[0].from === 'a1' && inv[0].fromName === '小安' && inv[0].fromEmail === 'an@example.com' && !('exp' in inv[0]), { t, a, inv });
  t = await A.ev(async () => { await __email('ken@example.com'); const before = document.querySelectorAll('.room-chip').length; [...document.querySelectorAll('.room-chip')].find(c => /ken@/.test(c.textContent)).querySelector('button').click(); await __t.quiet(); return { before, after: [...document.querySelectorAll('.room-chip')].map(c => c.querySelector('span').textContent), toast: __t.lastToast() }; });
  check('F2b ✕ takes an invitation back', t.before === 2 && eq(t.after, ['mom@example.com・還沒接受']) && (await admin('faminv')).length === 1, t);
  t = await A.ev(async () => { window.__toasts = []; await __famOpen(); const i = document.querySelector('.room-inv input'), btn = [...document.querySelectorAll('.room-inv .row button')].find(b => b.textContent === '邀請');
    i.value = 'twice@example.com'; btn.click(); const off = btn.disabled && i.disabled; btn.click(); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await __t.quiet();
    return { off, toasts: window.__toasts.slice(), chips: [...document.querySelectorAll('.room-chip')].map(c => c.querySelector('span').textContent) }; });
  const twice = (await admin('faminv')).filter(d => d.data.to === 'twice@example.com');
  check('F2c tapping "invite" twice (and Enter) sends one invitation: the button and box are off while it is sent', t.off && twice.length === 1 && eq(t.toasts, ['已邀請 twice@example.com']) && t.chips.includes('twice@example.com・還沒接受'), { t, n: twice.length });
  t = await A.ev(async () => { window.__toasts = []; const r = await roomDo(() => famInvite('twice@example.com')); await __t.quiet(); return { r, toasts: window.__toasts.slice() }; });
  check('F2d a second invitation that gets past the page (another tab, an old list) is refused by the cloud and says "already invited"', t.r === false && t.toasts.includes('已經邀請過了') && (await admin('faminv')).filter(d => d.data.to === 'twice@example.com').length === 1, t);
  await A.ev(async () => { const c = [...document.querySelectorAll('.room-chip')].find(c => /twice@/.test(c.textContent)); c.querySelector('button').click(); await __t.quiet(); });

  // ---------- F3 媽媽登入：最上面看到邀請；還沒接受什麼都看不到 ----------
  await B.ev(() => __signIn('b1', 'mom@example.com', '媽媽'));
  let b = await B.ev(() => __fam());
  let den = await B.ev(() => __see('a1'));
  check('F3 the invited person sees the invitation at the top of their family page (name and email, accept / no), the tab shows 1; before accepting they cannot see the inviter',
    b.n === '1' && eq(b.invites, [{ name: '小安', email: 'an@example.com', btns: '接受|不要' }]) && b.status === '還沒有家人' && den === 'permission-denied/permission-denied', { b, den });
  await B.shot(path.join(OUT, 'family-invited-1728.png'));
  /* 首頁那一列（跟教室的邀請同一種）：誰、email、不要｜接受 */
  const homeInv = p => p.ev(async () => { location.hash = '#/settings'; await __t.quiet(); location.hash = '#/'; await __t.quiet(); await __bell(); return [...document.querySelectorAll('.bell-list:not([hidden]) .news-row')].map(l => ({ text: l.querySelector('.news-t b').textContent, small: (l.querySelector('.news-t small') || {}).textContent || '', btns: [...l.querySelectorAll('button')].map(b => b.textContent).join('|'), over: __t.overflow() })); });
  t = await homeInv(B);
  check('F3b the bell at the top right shows it too, and the home page itself has no card for it: who (and their email), no / accept', eq(t, [{ text: '小安邀請你當家人', small: 'an@example.com', btns: '不要|接受', over: 0 }]) && await B.ev(() => !document.querySelector('#main .news-row')), t);
  await B.ev(() => __fam());

  // ---------- F4 接受：畫面不動（不會先變成「連線中…」、標題和邀請列的位置和寬度都不變）；兩邊互相看得到 ----------
  t = await B.ev(async () => {
    const st = [], mo = new MutationObserver(() => { for (const s of document.querySelectorAll('#main [role=status]')) st.push(s.textContent); }); mo.observe(document.querySelector('#main'), { childList: true, subtree: true, characterData: true });
    const pos = () => { const r = document.querySelector('.room-inv .row').getBoundingClientRect(), hh = document.querySelector('#main h1').getBoundingClientRect(); return { h1: Math.round(hh.top), rowL: Math.round(r.left), rowW: Math.round(r.width), y: scrollY }; };
    const btn = __t.find('接受'), box = () => { const r = btn.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height), btn.textContent]; };
    const before = pos(), b0 = box(); btn.click(); await __t.sleep(30); const b1 = btn.isConnected ? box() : 'done'; await __t.quiet(); mo.disconnect();
    return { before, after: pos(), btn: b1 === 'done' || eq(b0, b1), b0, b1, st: [...new Set(st)], toast: __t.lastToast(), first: (document.querySelector('.fam-card .fam-top strong') || {}).textContent };
    function eq(x, y) { return JSON.stringify(x) === JSON.stringify(y); }
  });
  b = await B.ev(() => __fam());
  check('F4 accepting: nothing on the page moves or flashes "connecting" (the button stays put while it works; the title and the invite row stay where they are), the invitation goes, my own card comes first',
    eq(t.before, t.after) && t.btn && !t.st.some(x => /連線中/.test(x)) && t.toast === '已和小安成為家人' && t.first === '媽媽（我）' && b.invites.length === 0 && !b.n && eq(b.cards, ['媽媽（我）', '小安+一起練+移除']), { t, b });
  const pairs = async () => (await Promise.all(['a1', 'b1', 'c1', 'd1'].map(async u => [u, await ids(`users/${u}/fam`)]))).filter(x => x[1].length).map(x => x[0] + ':' + x[1].join(','));
  check('F4b in the cloud: both sides written, the invitation used up', eq(await pairs(), ['a1:b1', 'b1:a1']) && (await admin('faminv')).length === 0, await pairs());
  den = await B.ev(() => __see('a1'));
  a = await A.ev(() => __fam());
  const denA = await A.ev(() => __see('b1'));
  check('F5 both see each other\'s records at once; the inviter\'s page shows the family card with "assign a plan" and "remove" and no pending chip',
    den === 'allowed/allowed' && denA === 'allowed/allowed' && eq(a.cards, ['小安（我）', '媽媽+一起練+移除']) && a.chips.length === 0, { den, denA, a });
  t = await A.ev(async () => { const card = [...document.querySelectorAll('.fam-card')].find(c => /媽媽/.test(c.textContent)); await __t.click('看紀錄', card); await __t.until(() => location.hash === '#/stats'); await __t.quiet();
    const out = { hash: location.hash, who: statsState.who, on: [...document.querySelectorAll('.rtop .rwho-s option:checked')].map(b => b.textContent) }; await __who('我'); location.hash = '#/social'; await __t.quiet(); return out; });
  check('F5b every family card (mine too) has a "see records" button; on someone else\'s card it opens the records page on that person', a.see && t.hash === '#/stats' && t.who === 'b1' && eq(t.on, ['媽媽']), t);

  // ---------- F6 邀請連結 ----------
  t = await A.ev(async () => { await __t.click('分享邀請連結'); await __t.quiet(); const m = __t.modal(); const out = { title: m && m.querySelector('h2').textContent, text: m && m.querySelector('.share-text').textContent, btns: m && [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent).join('|'), mail: m && m.querySelector('a[href^="mailto:"]').getAttribute('href') }; m.querySelector('.modal-x').click(); await __t.quiet(); return out; });
  const links = (await admin('faminv')).filter(d => typeof d.data.exp === 'number');
  const lid = links[0] && links[0].id, url = t.text && (t.text.match(/https?:\S+/) || [])[0];
  check('F6a "share an invite link" makes a single-use link valid 7 days and opens the share dialog with the link in the message (no email anywhere)',
    links.length === 1 && lid.length >= 20 && Math.abs(links[0].data.exp - Date.now() - 7 * 86400000) < 120000 && !('to' in links[0].data) && t.title === '分享家人的邀請連結' && url === srvA.url + '/#/family/join/' + lid
    && /7 天內有效，只能用一次/.test(t.text) && t.btns === '複製訊息|用 LINE 傳|寄電子郵件' && /^mailto:\?subject=/.test(t.mail) && !/@/.test(t.text.replace(url, '')), { t, links: links.map(d => d.data) });
  await C.reload('#/family/join/' + lid); await C.ev(HELP); await C.ev(FAM);
  let c = await C.ev(() => ({ h1: document.querySelector('#main h1').textContent, status: [...document.querySelectorAll('#main .empty h2')].map(x => x.textContent).join() }));
  await C.ev(() => __signIn('c1', 'dad@example.com', '爸爸'));
  for (let i = 0; i < 30 && !(await C.ev(() => document.querySelectorAll('.room-invs .set-line').length)); i++) await new Promise(r => setTimeout(r, 200));
  let c2 = await C.ev(() => ({ hash: location.hash, invites: [...document.querySelectorAll('.room-invs .set-line')].map(l => l.querySelector('.label').textContent + '|' + (l.querySelector('.muted') || {}).textContent) }));
  await C.shot(path.join(OUT, 'family-link-1728.png'));
  t = await C.ev(async () => { await __t.click('接受'); await __t.quiet(); return { hash: location.hash, toast: __t.lastToast(), cards: [...document.querySelectorAll('.fam-card .fam-top strong')].map(s => s.textContent) }; });
  check('F6b opening the link: not signed in it asks to sign in; after signing in the invitation is at the top of the family page; accepting makes them family and lands on the family page',
    c.h1 === '社群' && c.status === '還沒登入' && eq(c2.invites, ['小安|an@example.com']) && t.hash === '#/social' && t.toast === '已和小安成為家人' && eq(t.cards, ['爸爸（我）', '小安']) && (await admin('faminv/' + lid)).length === 0, { c, c2, t });
  check('F6c not passed on: 媽媽 and 爸爸 are both family of 小安 but cannot see each other', (await B.ev(() => __see('c1'))) === 'permission-denied/permission-denied' && (await C.ev(() => __see('b1'))) === 'permission-denied/permission-denied');
  await B.ev(() => __signIn('d1', 'qi@example.com', '小琪'));   // 小琪（別台裝置）拿到同一個連結
  const openLink = id => B.ev(async x => { window.__toasts = []; location.hash = '#/family/join/' + x; await __t.quiet(); return { hash: location.hash, toasts: window.__toasts.slice(), cards: document.querySelectorAll('.fam-card').length }; }, id);
  t = await openLink(lid);
  const exp = await be.as('a1', 'an@example.com', '小安'), oldLink = 'L' + 'x'.repeat(23);
  await exp.commit([{ set: 'faminv/' + oldLink, data: { from: 'a1', fromName: '小安', fromEmail: 'an@example.com', exp: Date.now() + 1500, _s: T } }]); await new Promise(r => setTimeout(r, 2000));
  const t2 = await openLink(oldLink);
  check('F6d a used link and an expired one: says so, goes to the family page, nothing is added', t.hash === '#/social' && t.toasts.includes('這個邀請連結已經用過或過期了') && t2.hash === '#/social' && t2.toasts.includes('這個邀請連結已經用過或過期了') && t2.cards === 0 && eq(await ids('users/d1/fam'), []), { t, t2 });
  await B.ev(() => __signIn('b1', 'mom@example.com', '媽媽'));

  // ---------- F7 家人不能互相指派課表（只有教練可以，在「教室」那一頁）----------
  t = await A.ev(async () => { await __fam(); const card = [...document.querySelectorAll('.fam-card')].find(c => /媽媽/.test(c.textContent));
    return { btns: [...card.querySelectorAll(':scope > .soc-act button')].map(b => b.textContent), any: [...document.querySelectorAll('#main button')].some(b => b.textContent === '指派課表') }; });
  check('F7a a family card has no "assign a plan" button (only "see records" and remove), and the family page has none anywhere', eq(t.btns, ['看紀錄', '一起練', '移除']) && !t.any, t);
  // ---------- F7p 朋友看得到人物、肌力、寵物；一起練的夥伴和連續天數 ----------
  await A.ev(async () => { S.pets = petsOf({ v: 1, list: [{ id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: ymd() }], with: 'p1', egg: null }); S.shop = shopOf({ v: 1, earned: 100, last: null, own: ['shirt-blue'], use: { shirt: 'shirt-blue' } }); shopApply(); cloud.profiled = false; await cloudProfile(); });
  t = await B.ev(async () => { await __fam(); const card = [...document.querySelectorAll('.fam-card')].find(c => /小安/.test(c.querySelector('.fam-top').textContent)), mine = [...document.querySelectorAll('.fam-card')].find(c => /媽媽/.test(c.querySelector('.fam-top').textContent));
    return { lv: [...card.querySelectorAll('.fam-lv .badge')].map(x => x.textContent), fig: card.querySelector('.fam-fig > svg').innerHTML.includes('#2f62cf'), pet: !!card.querySelector('.fam-fig .pet-pic'), mine: !!mine.querySelector('.fam-show'), bad: showOf({ show: { who: 'x', m: { leg: 9 }, lv: { leg: 99 }, use: ['nope', 'shirt-blue'], pet: { kind: 'dragon', coat: 'x', name: 'y' } } }) }; });
  check('F7p a family member sees my character (in the top I bought), my four strength levels and the pet with me; my own card shows mine too; odd data from someone else is cleaned up',
    eq(t.lv.slice(0, 4).map(x => x.replace(/ \d$/, '')), ['腿', '胸肌', '背', '手臂']) && t.lv[4] === '小咪' && t.fig && t.pet && t.mine && t.bad.who === 'f' && t.bad.m.leg === 1 && t.bad.lv.leg === 5 && t.bad.pet === null && t.bad.look.shirt === '#2f62cf', t);
  t = await A.ev(async () => { await __fam(); const card = () => [...document.querySelectorAll('.fam-card')].find(c => /媽媽/.test(c.querySelector('.fam-top').textContent)); [...card().querySelectorAll('.soc-act button')].find(b => b.textContent === '一起練').click(); await __t.quiet(); await __fam();
    return { st: card().querySelector('.fam-streak').textContent, btns: [...card().querySelectorAll(':scope > .soc-act button')].map(b => b.textContent), set: S.settings.buddy, chip: !!buddyNow() }; });
  check('F7q "一起練" picks a partner: until they pick me back the card says "等媽媽也選你" and nothing shows on the home page', t.st === '等媽媽也選你' && eq(t.btns, ['看紀錄', '不一起練了', '移除']) && t.set === 'b1' && !t.chip, t);
  await B.ev(async () => { await __fam(); const card = [...document.querySelectorAll('.fam-card')].find(c => /小安/.test(c.querySelector('.fam-top').textContent)); [...card.querySelectorAll('.soc-act button')].find(b => b.textContent === '一起練').click(); await __t.quiet(); });
  t = await A.ev(async () => { await __fam(); const card = [...document.querySelectorAll('.fam-card')].find(c => /媽媽/.test(c.querySelector('.fam-top').textContent)), st = card.querySelector('.fam-streak').textContent; location.hash = '#/'; await __t.quiet();
    const d = n => ymd(addDays(new Date(), -n)), P = (sched, days) => ({ sched: sched.map(d), days: days.map(d) });
    return { st, chips: [...document.querySelectorAll('.home-chips .coin-chip')].map(x => x.getAttribute('href')), bud: document.querySelectorAll('.home-head .hroom .room-buddy, .home-none .hroom .room-buddy').length,
      s: [buddyStreak(P([0, 2, 4], [0, 2, 4]), P([1, 3], [1, 3])), buddyStreak(P([0, 2, 4], [2, 4]), P([1, 3], [1, 3])), buddyStreak(P([0, 2, 4], [0, 4]), P([1, 3], [1, 3])), buddyStreak(P([1, 5], [1, 5]), P([1, 5], [1])), buddyStreak(P([], [0]), P([], []))] }; });
  check('F7r once both picked each other: the card shows "一起連續 n 天", the home room has the partner standing in it and a streak number; the streak counts the days either had training planned and everyone who had did it, rest days do not break it, today not done yet does not break it, a missed planned day resets it',
    /^一起連續 \d+ 天$/.test(t.st) && t.chips.includes('#/social') && t.bud === 1 && eq(t.s, [5, 4, 2, 1, 0]), t);
  await A.ev(async () => { S.settings.buddy = null; await saveSettings(); cloud.profiled = false; await cloudProfile(); }); await B.ev(async () => { S.settings.buddy = null; await saveSettings(); cloud.profiled = false; await cloudProfile(); });
  t = await A.ev(async () => { window.__toasts = []; openRoomAssign({ id: '_fam', name: '家人' }, [{ uid: 'b1', name: '媽媽' }], ['b1']); await __t.quiet(); return { modal: !!__t.modal(), toast: __t.lastToast() }; });
  check('F7b even if the assign window is asked for with family, it does not open and says only a coach can assign', !t.modal && t.toast === '只有教練可以指派課表', t);
  t = await A.ev(async () => __denied((fb, db) => fb.setDoc(fb.doc(fb.collection(db, 'users', 'b1', 'inbox')), { from: 'a1', fromName: '小安', room: '_fam', d: '{}', _u: 1, _s: fb.serverTimestamp() })));
  const tBack = await B.ev(async () => __denied((fb, db) => fb.setDoc(fb.doc(fb.collection(db, 'users', 'a1', 'inbox')), { from: 'b1', fromName: '媽媽', room: '_fam', d: '{}', _u: 1, _s: fb.serverTimestamp() })));
  check('F7c and the cloud refuses it when written directly, both ways; nothing arrives', t === 'permission-denied' && tBack === 'permission-denied' && (await admin('users/b1/inbox')).length === 0 && (await admin('users/a1/inbox')).length === 0, { t, tBack });
  t = await C.ev(async () => __denied((fb, db) => fb.setDoc(fb.doc(fb.collection(db, 'users', 'b1', 'inbox')), { from: 'c1', fromName: '爸爸', room: '_fam', d: '{}', _u: 1, _s: fb.serverTimestamp() })));
  check('F7d someone who is not family (family of my family) cannot put a plan in either', t === 'permission-denied', t);

  // ---------- F8 紀錄頁「看誰的紀錄」：分組、不重複 ----------
  const asA = await be.as('a1', 'an@example.com', '小安'), asB = await be.as('b1', 'mom@example.com', '媽媽'), asD = await be.as('d1', 'qi@example.com', '小琪');
  await asA.commit([{ set: 'rooms/r1', data: { name: '週六班', coach: 'a1', coachName: '小安', open: true, invited: ['qi@example.com', 'mom@example.com'], members: [], _s: T } }]);
  for (const [x, e] of [[asD, 'qi@example.com'], [asB, 'mom@example.com']]) await x.commit([{ update: 'rooms/r1', data: { members: { $arrayUnion: [e === 'qi@example.com' ? 'd1' : 'b1'] }, invited: { $arrayRemove: [e] }, _s: T } }]);
  await asD.commit([{ set: 'users/d1', data: { name: '小琪', email: 'qi@example.com', photo: '', days: [], _s: T } }]);
  t = await A.ev(async () => { await cloudPeople(); location.hash = '#/settings'; await __t.quiet(); location.hash = '#/stats'; await __t.quiet();
    const g = () => [...document.querySelector('.rtop .rwho-s').children].map(x => (x.label && x.tagName === 'OPTGROUP' ? x.label : '') + ':' + (x.tagName === 'OPTGROUP' ? [...x.children] : [x]).map(b => b.textContent + (b.selected ? '*' : '')).join(','));
    const before = g(); await __who('媽媽'); return { before, after: g(), who: statsState.who }; });
  check('F8a the records page groups who I can look at: me | family | each classroom; someone who is both family and in the classroom shows once, under family; picking one shows their records',
    eq(t.before, [':我*', '家人:' + zh(['媽媽', '爸爸']).join(','), '週六班:小琪']) && eq(t.after, [':我', '家人:' + zh(['媽媽', '爸爸']).join(',').replace('媽媽', '媽媽*'), '週六班:小琪']) && t.who === 'b1', t);
  await A.ev(async () => { await __who('我'); });
  for (const [w, h] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, h); await A.ev(async () => { location.hash = '#/settings'; await __t.quiet(); location.hash = '#/stats'; await __t.quiet(); document.querySelectorAll('#toast-root > *').forEach(t => t.remove()); });   // 前面「已指派」的提示拿掉，截圖才乾淨
    const l = await A.ev(() => ({ ...__lay('.rtop'), rows: [...document.querySelectorAll('.rtop > *, .rtop .rdrop select')].filter(g => g.getClientRects().length).map(g => Math.round(g.getBoundingClientRect().top)) }));
    check(`F8b records switcher at ${w}: one menu on the same line as the time, what to look at, 最佳 and 匯出紀錄; nothing sticks out`, l.over === 0 && !l.outside.length && !l.clipped.length && new Set(l.rows).size === 1, l);
    if (w !== 1280) await A.shot(path.join(OUT, `records-who-${w}.png`));
  }
  await A.size(1728, 1000);

  // ---------- F9 家人頁：收到一個邀請、兩位家人、送出一個還沒接受；三種寬度 ----------
  await asD.commit([{ set: 'faminv/qinv1', data: { from: 'd1', fromName: '小琪', fromEmail: 'qi@example.com', to: 'an@example.com', _s: T } }]);
  await A.ev(async () => { await __fam(); await __email('ken@example.com'); });
  for (const [w, h] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, h); a = await A.ev(() => __fam()); const l = await A.ev(() => __lay());
    check(`F9 family page at ${w} with an invitation, two family members and a pending invitation: all there, nothing sticks out or is cut off, the cards are the same width`,
      eq(a.invites, [{ name: '小琪', email: 'qi@example.com', btns: '接受|不要' }]) && eq(a.cards, ['小安（我）', ...zh(['媽媽', '爸爸']).map(x => x + '+一起練+移除')]) && eq(a.chips.map(x => x.split('|')[0]), ['ken@example.com・還沒接受'])
      && a.n === '1' && l.over === 0 && !l.outside.length && !l.clipped.length && l.sameW, { a, l });
    if (w === 1728) await A.shot(path.join(OUT, `family-${w}.png`)); else if (w === 390) await fullShot(A, path.join(OUT, `family-${w}.png`));
  }
  await A.size(1728, 1000);
  t = await A.ev(async () => { const l = [...document.querySelectorAll('.room-invs .set-line')].find(x => /小琪/.test(x.textContent)); await __t.click('不要', l); await __t.quiet(); return { n: document.querySelector('#tabs [data-tab="social"]').dataset.n || null, inv: document.querySelectorAll('.room-invs').length }; });
  check('F9b "no" turns an invitation down: it goes away and the tab count with it', !t.n && t.inv === 0 && (await admin('faminv/qinv1')).length === 0, t);
  await A.size(390, 844); await homeInv(A);
  await asD.commit([{ set: 'faminv/qinv2', data: { from: 'd1', fromName: '小琪', fromEmail: 'qi@example.com', to: 'an@example.com', _s: T } }]);
  t = await A.ev(async () => { const n0 = [...document.querySelectorAll('.bell-b')].filter(b => b.offsetParent).length; cloud.peopleAt = 0; await cloudSync(); await __t.until(() => [...document.querySelectorAll('.bell-b')].some(b => b.offsetParent), 3000); await __t.quiet(); await __bell(); const row = document.querySelector('.bell-list:not([hidden]) .news-row'), w = [...row.querySelectorAll('button')].map(b => Math.round(b.getBoundingClientRect().width));
    const o = { n0, text: row.querySelector('b').textContent, w, over: __t.overflow() }; return o; });
  await A.shot(path.join(OUT, 'home-family-390.png'));
  const t9 = await A.ev(async () => { await __t.click('不要', document.querySelector('.bell-list:not([hidden]) .news-row')); await __t.quiet(); return { hash: location.hash, left: [...document.querySelectorAll('.bell-b')].filter(b => b.offsetParent).length }; });
  check('F9c 390: an invitation that comes in while the home page is open brings up the bell by itself; "no" there turns it down, stays on the home page and the bell goes away', t.n0 === 0 && t.text === '小琪邀請你當家人' && t.w[0] === t.w[1] && t.over === 0 && /^(#\/)?$/.test(t9.hash) && t9.left === 0 && (await admin('faminv/qinv2')).length === 0, { t, t9 });
  await A.size(1728, 1000);
  await A.ev(() => __fam());

  // ---------- F9b 家人看得到哪些：紀錄固定看得到；筆記、活動自己可以關（寫進自己的簡介，雲端照這個擋）；體重、影片家人本來就看不到 ----------
  t = await B.ev(async () => { await __fam(); const card = document.querySelector('.soc-share'), rows = [...card.querySelectorAll('label')].map(l => l.textContent + ':' + (l.querySelector('input').checked ? 1 : 0) + (l.querySelector('input').disabled ? 'x' : ''));
    [...card.querySelectorAll('label')].find(l => l.textContent === '筆記').querySelector('input').click(); await __t.until(() => (cloud.people.find(p => p.uid === cloud.user.uid).famHide || []).includes('notes')); await __t.quiet(); return { rows, set: S.settings.famHide, toast: __t.lastToast() }; });
  const hid = (await admin('users/b1'))[0].data.famHide;
  const seen = await A.ev(async () => { cloud.cache.clear(); const r = await __denied((fb, db) => fb.getDocs(fb.collection(db, 'users', 'b1', 'notes'))); const p = await cloudPerson('b1'); return r + '/' + p.notes.size; });
  check('F9b "family can see": records always (fixed), notes and activities on by default, weight and video off (fixed); turning notes off is saved to my profile ("已儲存" says so) and family then reads no notes (without an error)',
    eq(t.rows, ['人物、肌力、寵物:1x', '訓練紀錄:1x', '美幣和買的東西:0', '筆記:1', '跑步、騎車等活動:1', '體重、體脂:0x', '影片:0x']) && eq(t.set, ['notes']) && t.toast === '已儲存' && eq(hid, ['notes']) && seen === 'allowed/0', { t, hid, seen });
  const inSet = await B.ev(async () => { location.hash = '#/settings'; await __t.quiet(); const c = document.querySelector('#main .soc-share.in-set'); const out = c ? [c.closest('.set-sec').dataset.set, ...[...c.querySelectorAll('label')].map(l => l.textContent + ':' + (l.querySelector('input').checked ? 1 : 0))] : null; location.hash = '#/social'; await __t.quiet(); return out; });
  check('F9c the same "family can see" is also in settings, under "who can see my records and videos", showing the same choice', eq(inSet, ['who', '人物、肌力、寵物:1', '訓練紀錄:1', '美幣和買的東西:0', '筆記:0', '跑步、騎車等活動:1', '體重、體脂:0', '影片:0']), inSet);
  await B.ev(async () => { [...document.querySelectorAll('.soc-share label')].find(l => l.textContent === '筆記').querySelector('input').click(); await __t.until(() => !(cloud.people.find(p => p.uid === cloud.user.uid).famHide || []).includes('notes')); await __t.quiet(); });

  // ---------- F9d 美幣和買的東西：預設朋友看不到，自己開了才看得到 ----------
  const sc0 = await A.ev(async () => { cloud.cache.clear(); await __fam(); const card = [...document.querySelectorAll('.fam-card')].find(c => /媽媽/.test(c.querySelector('.fam-top').textContent)); return !!card.querySelector('.fam-coin'); });
  await B.ev(async () => { S.shop = shopOf({ v: 1, earned: 100, last: null, own: ['shirt-blue'], use: { shirt: 'shirt-blue' } }); await __fam(); [...document.querySelectorAll('.soc-share label')].find(l => l.textContent === '美幣和買的東西').querySelector('input').click(); await __t.until(() => { const m = cloud.people.find(p => p.uid === cloud.user.uid); return m && m.show && typeof m.show.coin === 'number'; }); await __t.quiet(); });
  const sc1 = await A.ev(async () => { cloud.cache.clear(); await __fam(); const card = [...document.querySelectorAll('.fam-card')].find(c => /媽媽/.test(c.querySelector('.fam-top').textContent)); const x = card.querySelector('.fam-coin'); return x ? x.textContent : null; });
  const sc2 = await B.ev(async () => { [...document.querySelectorAll('.soc-share label')].find(l => l.textContent === '美幣和買的東西').querySelector('input').click(); await __t.until(() => { const m = cloud.people.find(p => p.uid === cloud.user.uid); return m && m.show && m.show.coin === undefined; }); await __t.quiet(); return { set: S.settings.shareCoin, bad: showOf({ show: { coin: 1e9, own: -3 } }) }; });
  check('F9d coins and bought things are hidden from family by default; once I turn it on my card shows them to family ("40 美幣・買了 1 樣"), and turning it off takes them out of my profile again; odd numbers from someone else are clamped',
    sc0 === false && sc1 === "40 美幣・買了 1 樣" && sc2.set === false && sc2.bad.coin === 9999999 && sc2.bad.own === 0, { sc0, sc1, sc2 });

  // ---------- F10 移除：網頁自己的確認視窗；兩邊馬上看不到 ----------
  t = await A.ev(async () => { const card = [...document.querySelectorAll('.fam-card')].find(c => /爸爸/.test(c.textContent)); await __t.click('移除', card); await __t.quiet(); const m = __t.modal();
    const out = { title: m.querySelector('h2').textContent, btns: [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent).join('|') }; await __t.click('移除', m); await __t.quiet(); out.toast = __t.lastToast();
    out.cards = [...document.querySelectorAll('.fam-card .fam-top strong')].map(s => s.textContent); return out; });
  const denC = await C.ev(() => __see('a1')), denA2 = await A.ev(() => __see('c1'));
  check('F10 "remove" asks in the page\'s own dialog, then both sides go at once: neither can see the other any more', t.title === '把爸爸從家人移除？' && /移除/.test(t.btns) && t.toast === '已把爸爸從家人移除' && eq(t.cards, ['小安（我）', '媽媽'])
    && denC === 'permission-denied/permission-denied' && denA2 === 'permission-denied/permission-denied' && eq(await ids('users/a1/fam'), ['b1']) && eq(await ids('users/c1/fam'), []), { t, denC, denA2 });
  c = await C.ev(() => __fam());
  check('F10b the removed person\'s page shows no family', c.status === '還沒有家人' && c.cards.length === 0, c);

  // ---------- F11 舊的「家人」教室搬成家人 ----------
  const P = { e1: ['e1', 'hung@example.com', '阿宏'], e2: ['e2', 'mei@example.com', '阿美'], e3: ['e3', 'jie@example.com', '阿傑'], e4: ['e4', 'lin@example.com', '阿琳'] };
  const as = {}; for (const [k, v] of Object.entries(P)) as[k] = await be.as(...v);
  // 舊版本留下來的：家人名單和打開「互相看進度」的「家人」教室（現在的網頁不會建名單，規則也不讓人新開「family」教室，所以直接放進資料庫）
  await be.put('family/main', { owner: 'e1', emails: Object.values(P).map(x => x[1]) });
  await be.put('rooms/family', { name: '家人', coach: 'e1', coachName: '阿宏', open: true, invited: ['mei@example.com', 'jie@example.com', 'lin@example.com'], members: [] });
  for (const k of ['e2', 'e3']) await as[k].commit([{ update: 'rooms/family', data: { members: { $arrayUnion: [k] }, invited: { $arrayRemove: [P[k][1]] }, _s: T } }]);
  const at = '2026-11-28T09:00:00.000Z', LOG = { id: 'old1', planId: 'p0', sessionId: 's0', planTitle: '舊課表', sessionTitle: 'A', date: '2026-11-28', startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true,
    items: [{ exerciseId: 'x0', name: '原地踏步', bodyParts: [], planned: { sets: 1, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 30, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false,
      sets: [{ startedAt: at, endedAt: at, elapsedSec: 0, reps: 10, durationSec: null, weightKg: null }], note: '', videoIds: [] }] };
  for (const k of ['e1', 'e2', 'e3']) await as[k].commit([{ set: `users/${k}`, data: { name: P[k][2], email: P[k][1], photo: '', days: [], _s: T } }, { set: `users/${k}/logs/old1`, data: { id: 'old1', d: JSON.stringify(LOG), _u: 1, _s: T } }]);
  const as2 = async k => { await E.ev((s, e, n) => __signIn(s, e, n), ...P[k]); return E.ev(() => __fam()); };
  let e = await as2('e2');
  const roomsTab = await E.ev(async () => { location.hash = '#/social'; await __t.quiet(); return [...document.querySelectorAll('.room-card h2')].map(h => h.textContent); });
  check('F11a someone in the old family classroom signs in: they write their own side toward everyone in it; on the page those people are family, and the old classroom is not listed as a classroom',
    eq(await ids('users/e2/fam'), ['e1', 'e3']) && eq((await admin('users/e2/fam/e1'))[0].data.room, 'family') && eq(e.cards, ['阿美（我）', ...zh(['阿宏', '阿傑']).map(x => x + '+一起練+移除')]) && eq(roomsTab, []) && (await admin('rooms/family')).length === 1, { e, roomsTab });
  e = await as2('e3');
  check('F11b the second one writes theirs; with the coach\'s side still missing they stay in the classroom (so nobody loses sight of anyone)', eq(await ids('users/e3/fam'), ['e1', 'e2']) && eq((await admin('rooms/family'))[0].data.members, ['e2', 'e3']), (await admin('rooms/family'))[0].data);
  e = await as2('e1');
  let room = (await admin('rooms/family'))[0];
  check('F11c the coach signs in: writes their sides, turns the one never-joined invitation into a family invitation, and keeps the classroom while members are still in it',
    eq(await ids('users/e1/fam'), ['e2', 'e3']) && room && eq(room.data.invited, []) && eq(room.data.members, ['e2', 'e3']) && (await admin('faminv')).some(d => d.data.from === 'e1' && d.data.to === 'lin@example.com'), room && room.data);
  for (const k of ['e2', 'e3']) await as2(k);
  room = (await admin('rooms/family'))[0];
  check('F11d each member, once every pair of theirs has both sides, leaves the classroom', room && eq(room.data.members, []), room && room.data);
  e = await as2('e1');
  const seeAll = await E.ev(async () => [await __see('e2'), await __see('e3')]);
  check('F11e the coach then deletes the old classroom; everyone is family with everyone, and everybody\'s records are all still there',
    (await admin('rooms/family')).length === 0 && eq(await ids('users/e1/fam'), ['e2', 'e3']) && eq(await ids('users/e2/fam'), ['e1', 'e3']) && eq(await ids('users/e3/fam'), ['e1', 'e2'])
    && seeAll.every(x => x === 'allowed/allowed') && (await Promise.all(['e1', 'e2', 'e3'].map(k => ids(`users/${k}/logs`)))).every(x => eq(x, ['old1'])) && eq(e.cards, ['阿宏（我）', ...zh(['阿傑', '阿美']).map(x => x + '+一起練+移除')]), { seeAll, e });
  const vs = async () => (await Promise.all(['e1', 'e2', 'e3'].map(k => admin(`users/${k}/fam`)))).flat().map(d => d.path + '@' + d.v).sort();
  const v0 = await vs(); for (const k of ['e2', 'e3', 'e1']) await as2(k); const v1 = await vs();
  check('F11f running it again changes nothing (the same documents, untouched)', eq(v0, v1) && v0.length === 6, { v0, v1 });
  e = await as2('e4');
  check('F11g the person who was invited to the old classroom but never joined finds a family invitation from the coach', eq(e.invites, [{ name: '阿宏', email: 'hung@example.com', btns: '接受|不要' }]) && e.n === '1', e);
  t = await homeInv(E);
  const t11 = await E.ev(async () => { await __t.click('接受', document.querySelector('.bell-list:not([hidden]) .news-row')); await __t.quiet(); return { hash: location.hash, toast: __t.lastToast(), cards: [...document.querySelectorAll('.fam-card .fam-top strong')].map(s => s.textContent) }; });
  check('F11h accepting under the bell makes them family and goes to the family page', t.length === 1 && t[0].text === '阿宏邀請你當家人' && t11.hash === '#/social' && t11.toast === '已和阿宏成為家人' && eq(t11.cards, ['阿琳（我）', '阿宏']) && eq(await ids('users/e4/fam'), ['e1']) && (await admin('faminv')).every(d => d.data.to !== 'lin@example.com'), { t, t11 });
  check('F12 no errors on any page', [A, B, C, E].every(p => !p.errs.length), [A, B, C, E].map(p => p.errs));

  for (const p of [A, B, C, E]) await p.close();
  for (const s of [srvA, srvB, srvC, srvE]) await s.close();
  await be.close();
  console.log(`${pass}/${pass + fail}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

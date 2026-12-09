// 教室：接本機的後端（server/dev.mjs，資料庫是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的。
const path = require('path');
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_rooms');   // 跑全部的時候 run.mjs 給好網頁和截圖的位置；單獨跑就自己整理一份
const PORT = +(process.env.CF_PORT || 9652), SITE = SITE_DIR, DEPLOY = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PRE = `(() => { if (location.protocol !== 'http:') return;
  window.__first = {};
  new MutationObserver(() => { const f = window.__first, st = typeof cloud !== 'undefined' ? cloud.state : null;
    const h1 = document.querySelector('#main h1'); if (h1 && h1.textContent === '教室' && f.rooms === undefined) { f.rooms = document.querySelectorAll('.room').length; f.cards = document.querySelectorAll('.fam-card').length; f.state = st; const r = document.querySelector('.room'); f.top = r ? Math.round(r.getBoundingClientRect().top) : null; f.tabs = [...document.querySelectorAll('#tabs .tab')].filter(a => !a.hidden).map(a => a.textContent).join('|'); }
  }).observe(document, { childList: true, subtree: true }); })();`;
let admin = null;   // 直接看資料庫裡的文件（開了後端才有）
const plain = d => { const { _s, ...x } = d.data; return x; };
const HELP = () => {
  /* 換到某一頁：等那一頁真的畫出來（#main 裡換成新的東西）；本來就在那一頁的話不用等 */
  window.__nav = async hash => { const m = document.querySelector('#main'), old = m.firstElementChild; if (location.hash === hash) return; location.hash = hash; await __t.until(() => m.firstElementChild && m.firstElementChild !== old); await __t.frames(2); };
  window.__modal = async old => { await __t.until(() => __t.modal() && __t.modal() !== old); return __t.modal(); };   // 等（另一個）視窗打開
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('測試登入沒有成功：' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };   // 後端的測試登入；登入完照開網頁時的做法重新問一次「我是誰」
  window.__denied = async fn => { try { await fn(cloud.fb, cloud.db); return 'allowed'; } catch (e) { return e.code || String(e); } };
  /* 到教室那一頁、重讀一次，回傳畫面上的樣子 */
  window.__rooms = async () => { await __nav('#/settings'); const live = cloud.state === 'in' && cloud.member; cloud.peopleAt = 0; await __nav('#/rooms'); if (live) await __t.until(() => cloud.peopleAt !== 0); await __t.quiet();   // 重讀教室和人：讀完、畫好就往下
    const tab = document.querySelector('#tabs [data-tab="rooms"]'), fam = document.querySelector('#tabs [data-tab="family"]');
    return { tab: !tab.hidden, n: tab.dataset.n || null, famTab: !fam.hidden, h1: document.querySelector('#main h1').textContent, status: [...document.querySelectorAll('#main [role=status], #main .empty h2')].map(x => x.textContent).join('|'),
      headBtn: [...document.querySelectorAll('#main .page-head button')].map(b => b.textContent + (b.disabled ? '(x)' : '')).join('|'),
      invites: [...document.querySelectorAll('.room-invs .set-line')].map(l => l.textContent),
      rooms: [...document.querySelectorAll('.room')].map(r => ({ name: r.querySelector('h2').textContent, badges: [...r.querySelectorAll('.room-head .badge')].map(b => b.textContent).join('|'), btns: [...r.querySelectorAll('.room-head button')].map(b => b.textContent).join('|'),
        cards: [...r.querySelectorAll('.fam-card')].map(c => c.querySelector('.fam-top strong').textContent + (c.querySelector(':scope > .btn') ? '+' + c.querySelector(':scope > .btn').textContent : '')), note: [...r.querySelectorAll(':scope > p')].map(p => p.textContent).join('|'),
        chips: [...r.querySelectorAll('.room-chip')].map(c => c.querySelector('span').textContent), inv: !!r.querySelector('.room-inv input') })) }; };
  window.__room = name => [...document.querySelectorAll('.room')].find(r => r.querySelector('h2').textContent === name);
  window.__invite = async (name, email) => { const r = __room(name), i = r.querySelector('.room-inv input'); i.value = email; await __t.click('邀請', r); await __t.quiet(); };
};
(async () => {
  const be = await backend(PORT); admin = be.admin;
  const srvA = await front(SITE, be.url), srvB = await front(DEPLOY, be.url), srvC = await front(DEPLOY, be.url);
  const A = await open(srvA.url + '/' + encodeURIComponent('運動筆記.html'), 'roomA', { pre: PRE });   // 小安：管理名單的人，也是教練；裝置上有課表和紀錄
  const B = await open(srvB.url + '/', 'roomB', { pre: PRE, plans: 0 });                              // 阿寶：學生
  const C = await open(srvC.url + '/', 'roomC', { pre: PRE, plans: 0 });                              // 小琪：學生
  for (const p of [A, B, C]) { await p.ev(HELP); await p.ev(() => __settle()); }
  // 小安的裝置上先有一筆做過的訓練（假課表本身不帶紀錄），登入之後跟著同步上去
  await A.ev(async () => { const plan = [...S.plans.values()][0]; await addPastLog(plan, plan.sessions[0], ymd(addDays(new Date(), -2))); });
  const wait = ms => new Promise(r => setTimeout(r, ms));

  // ---------- R0 還沒登入 ----------
  let a = await A.ev(() => __rooms());
  check('R0 not signed in: the "classroom" tab is there with a sign-in button; the "family" tab (the sign-in list) is hidden', a.tab && !a.famTab && a.h1 === '教室' && a.status === '還沒登入' && a.headBtn === '', a);

  // ---------- R1 管理名單的人登入、把另外兩個人加進名單 ----------
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  const uidA = await A.ev(() => cloud.user.uid);
  a = await A.ev(() => __rooms());
  check('R1a signed in with no classroom yet: says so, offers "open a classroom"; the owner also gets the "family" tab; no classroom was created on its own', a.status === '還沒有教室' && a.headBtn === '＋ 開一個教室' && a.famTab && a.rooms.length === 0 && (await admin('rooms')).length === 0, a);
  let fam = await A.ev(async () => { await __t.go('#/family'); const out = { h: [...document.querySelectorAll('#main h1, #main h2')].map(x => x.textContent).join('|'), cards: document.querySelectorAll('.fam-card').length }; const i = document.querySelector('#main input[type=email]'); i.value = 'bao@example.com'; await __t.click('加入'); await __t.quiet(); out.list = [...document.querySelectorAll('#main .set-line')].map(l => l.textContent); return out; });
  check('R1b the family page is now just the sign-in list (no cards) and the owner can add an account to it', fam.h === '家人|家人名單' && fam.cards === 0 && fam.list.length === 2 && /bao@example\.com/.test(fam.list[1]), fam);

  // ---------- R2 開教室、邀請 ----------
  let m = await A.ev(async () => { await __t.go('#/rooms'); await __t.click('＋ 開一個教室'); const md = __t.modal(); const out = { title: md.querySelector('h2').textContent, text: md.querySelector('.modal-body').textContent, btns: [...md.querySelectorAll('.modal-foot button')].map(b => b.textContent).join('|'), open: md.querySelector('input[type=checkbox]').checked };
    await __t.click('建立', md); out.toast = __t.lastToast(); out.still = !!__t.modal(); md.querySelector('input.input').value = '週六班'; await __t.click('建立', md); await __t.quiet(); out.closed = !__t.modal(); out.toast2 = __t.lastToast(); return out; });
  check('R2a "open a classroom" asks for a name and whether students can see each other (off by default); an empty name is refused', m.title === '開一個教室' && /名稱/.test(m.text) && /學生可以互相看進度/.test(m.text) && m.btns === '取消|建立' && m.open === false && m.toast === '請輸入教室名稱' && m.still && m.closed && m.toast2 === '已開了「週六班」', m);
  a = await A.ev(() => __rooms());
  let docs = (await admin('rooms')).map(plain);
  check('R2b the classroom shows up with me as coach, "no students yet", an invite box and settings; in the cloud it has no members', a.rooms.length === 1 && a.rooms[0].name === '週六班' && a.rooms[0].badges === '我是教練|只有教練看得到進度' && a.rooms[0].btns === '設定' && a.rooms[0].note === '還沒有學生' && a.rooms[0].inv && docs.length === 1 && docs[0].coach === uidA && docs[0].coachName === '小安' && docs[0].open === false && docs[0].members.length === 0 && docs[0].invited.length === 0, { a, docs });
  let inv = await A.ev(async () => { const out = {}; await __invite('週六班', 'abc'); out.bad = __t.lastToast(); await __invite('週六班', 'an@example.com'); out.self = __t.lastToast(); await __invite('週六班', 'bao@example.com'); out.ok = __t.lastToast(); return out; });
  a = await A.ev(() => __rooms());
  check('R2c inviting: a bad email and my own are refused; a listed account is invited and shown as "not joined yet"', inv.bad === '請輸入完整的 email' && inv.self === '這是你自己的帳號' && inv.ok === '已邀請 bao@example.com' && a.rooms[0].chips.join() === 'bao@example.com・還沒加入', { inv, chips: a.rooms[0].chips });
  inv = await A.ev(async () => { await __invite('週六班', 'chi@example.com'); const asked = !!__t.modal(); await __t.quiet(); return { asked, emails: cloud.fam.emails.slice(), toast: __t.lastToast() }; });
  docs = (await admin('rooms')).map(plain);
  check('R2d inviting an account that is not on the family list just invites it (signing in with Google is enough): no question, and the family list stays as it was', !inv.asked && !inv.emails.includes('chi@example.com') && inv.toast === '已邀請 chi@example.com' && docs[0].invited.join() === 'bao@example.com,chi@example.com', { inv, docs });
  await A.shot(path.join(OUT, 'rooms-coach-empty-1728.png'));

  // ---------- R3 學生登入：看到邀請、加入 ----------
  await B.ev(() => __signIn('b1', 'bao@example.com', '阿寶'));
  const uidB = await B.ev(() => cloud.user.uid);
  let b = await B.ev(() => __rooms());
  let den = await B.ev(u => __denied((fb, db) => fb.getDoc(fb.doc(db, 'users', u))), uidA);
  check('R3a an invited student sees the invitation (tab shows 1) with join / decline, has no "family" tab, and cannot read the coach\'s data yet', b.n === '1' && !b.famTab && b.invites.length === 1 && /週六班/.test(b.invites[0]) && /教練：小安/.test(b.invites[0]) && /加入/.test(b.invites[0]) && /不要/.test(b.invites[0]) && b.rooms.length === 0 && den === 'permission-denied', { b, den });
  await B.shot(path.join(OUT, 'rooms-invite-1728.png'));
  await B.ev(async () => { await __t.click('加入'); await __t.quiet(); });
  b = await B.ev(() => __rooms());
  docs = (await admin('rooms')).map(plain);
  check('R3b after "join" the invitation is gone, the classroom is listed with the coach\'s name and "only the coach sees progress", no cards; the cloud has me as a member and no longer invited', b.n === null && b.invites.length === 0 && b.rooms.length === 1 && b.rooms[0].badges === '教練：小安|只有教練看得到進度' && b.rooms[0].btns === '退出' && b.rooms[0].cards.length === 0 && !b.rooms[0].inv && docs[0].members.join() === uidB && docs[0].invited.join() === 'chi@example.com', { b, docs });
  await C.ev(() => __signIn('c1', 'chi@example.com', '小琪'));
  const uidC = await C.ev(() => cloud.user.uid);
  await C.ev(async () => { await __rooms(); await __t.click('加入'); await __t.quiet(); });
  a = await A.ev(() => __rooms());
  const sees = (await admin(`users/${uidA}/sees`)).map(d => d.id).sort();
  check('R3c the coach now sees a card for each student with "assign a plan" on it, and an "assign" button for the whole class', a.rooms[0].cards.join() === '小琪+指派課表,阿寶+指派課表' && a.rooms[0].btns === '指派課表|設定' && a.rooms[0].chips.length === 0 && JSON.stringify(sees) === JSON.stringify([uidB, uidC].sort()), { a: a.rooms[0], sees });
  await A.shot(path.join(OUT, 'rooms-coach-1728.png'));
  let asg = await A.ev(async () => { const ticks = () => { const md = __t.modal(); return md ? { title: md.querySelector('h2').textContent, who: [...md.querySelectorAll('.asg-who .check')].map(l => l.textContent + (l.querySelector('input').checked ? '✓' : '')).join() } : null; };
    [...document.querySelectorAll('.fam-card')].find(c => /阿寶/.test(c.textContent)).querySelector(':scope > .btn').click(); await __modal(); const one = ticks(); await __t.click('取消', __t.modal());
    await __t.click('指派課表', __room('週六班').querySelector('.room-head')); const all = ticks(); await __t.click('取消', __t.modal()); return { one, all }; });
  check('R3d "assign a plan" on a card opens the assign window with that student ticked; the one in the heading starts with everyone ticked', asg.one && asg.one.title === '指派課表' && asg.one.who === '小琪,阿寶✓' && asg.all.who === '小琪✓,阿寶✓', asg);
  asg = await A.ev(async () => { [...document.querySelectorAll('.fam-card')].find(c => /阿寶/.test(c.textContent)).querySelector(':scope > .btn').click(); const md = await __modal(); const title = md.querySelector('select').selectedOptions[0].textContent; await __t.click('指派', md); await __t.until(() => !__t.modal(), 10000); await __t.quiet(); return { title, toast: __t.lastToast(), open: !!__t.modal() }; });
  const inboxBefore = (await admin(`users/${uidB}/inbox`)).length;
  let got = await B.ev(async t => { await cloudSync(); await __settle(); const p = [...S.plans.values()].find(x => x.title === t); await __t.go('#/plans'); return { has: !!p, from: p && p.from && p.from.name, ex: p ? new Set(p.sessions.flatMap(se => se.items.map(i => i.exerciseId))).size : 0, exHave: p ? p.sessions.flatMap(se => se.items).every(i => S.exercises.has(i.exerciseId)) : false, badge: [...document.querySelectorAll('.plan-row .badge')].map(x => x.textContent).join(), toast: __t.lastToast() }; }, asg.title);
  check('R3e the coach assigns a plan: it reaches the student\'s device on the next sync with its exercises, marked as assigned by the coach, and the waiting copy in the cloud is cleared', asg.toast === '已指派給 1 個人' && !asg.open && inboxBefore === 1 && got.has && got.from === '小安' && got.ex > 0 && got.exHave && got.badge === '小安指派' && (await admin(`users/${uidB}/inbox`)).length === 0, { asg, inboxBefore, got });

  // ---------- R4 關著的教室：學生之間看不到；教練看得到學生的紀錄 ----------
  den = await B.ev((u, c) => Promise.all([__denied((fb, db) => fb.getDoc(fb.doc(db, 'users', c))), __denied((fb, db) => fb.getDoc(fb.doc(db, 'users', u))), __denied(async (fb, db) => { await fb.setDoc(fb.doc(db, 'users', cloud.user.uid, 'sees', c), { room: cloud.rooms[0].id }); return fb.getDoc(fb.doc(db, 'users', c)); })]), uidA, uidC);
  check('R4a in a closed classroom a student cannot read a classmate or the coach, even after pointing at the classroom', den.every(x => x === 'permission-denied'), den);
  let peek = await A.ev(async u => { await __rooms(); [...document.querySelectorAll('.fam-card')].find(c => /阿寶/.test(c.textContent)).querySelector('.fam-main').click(); await __t.until(() => location.hash === '#/stats'); await __t.quiet(); return { hash: location.hash, who: statsState.who === u, tabs: [...document.querySelectorAll('.rwho-b')].map(x => x.textContent).join('|') }; }, uidB);
  check('R4b the coach clicks a student\'s card and lands on that student\'s records; the "whose records" row lists me and my students', peek.hash === '#/stats' && peek.who && peek.tabs === '我|小琪|阿寶', peek);

  // ---------- R5 打開「學生可以互相看進度」 ----------
  m = await A.ev(async () => { await __rooms(); await __t.click('設定', __room('週六班')); const md = __t.modal(); const out = { title: md.querySelector('h2').textContent, students: [...md.querySelectorAll('.set-line')].map(l => l.textContent), btns: [...md.querySelectorAll('.modal-foot button')].map(x => x.textContent).join('|') }; md.querySelector('input[type=checkbox]').click(); await __t.click('儲存', md); await __t.quiet(); out.closed = !__t.modal(); return out; });
  a = await A.ev(() => __rooms()); b = await B.ev(() => __rooms());
  check('R5a the settings window lists the students and has delete / cancel / save; turning the switch on shows everyone to everyone (me first)', m.title === '教室設定' && m.students.length === 2 && m.btns === '刪除教室|取消|儲存' && m.closed && a.rooms[0].badges === '我是教練|大家互相看得到進度' && a.rooms[0].cards.join() === '小安（我）,小琪+指派課表,阿寶+指派課表' && b.rooms[0].badges === '教練：小安|大家互相看得到進度' && b.rooms[0].cards.join() === '阿寶（我）,小安,小琪', { m, a: a.rooms[0], b: b.rooms[0] });
  await B.shot(path.join(OUT, 'rooms-student-open-1728.png'));
  peek = await B.ev(async u => { [...document.querySelectorAll('.fam-card')].find(c => /小安/.test(c.textContent)).querySelector('.fam-main').click(); await __t.until(() => location.hash === '#/stats'); await __t.quiet(); return { hash: location.hash, who: statsState.who === u, ro: DS !== S, logs: DS.logs.size }; }, uidA);
  check('R5b a student can now open the coach\'s records (read-only)', peek.hash === '#/stats' && peek.who && peek.ro && peek.logs > 0, peek);

  // ---------- R6 第一個畫面不跳 ----------
  await B.reload('#/rooms'); await B.ev(HELP); await B.ev(() => __settle());
  let first = await B.ev(() => { const f = window.__first; return { state: f.state, rooms: f.rooms, cards: f.cards, top0: f.top, tabs0: f.tabs, now: document.querySelectorAll('.fam-card').length, top: Math.round(document.querySelector('.room').getBoundingClientRect().top), tabs: [...document.querySelectorAll('#tabs .tab')].filter(x => !x.hidden).map(x => x.textContent).join('|') }; });
  check('R6 reloading on the classroom page: the very first paint already has the classroom and its cards in place (while still connecting), and nothing moves afterwards', first.state === 'loading' && first.rooms === 1 && first.cards === 3 && first.now === 3 && first.top0 === first.top && first.tabs0 === first.tabs && /教室/.test(first.tabs) && !/家人/.test(first.tabs), first);

  // ---------- R7 窄螢幕 ----------
  for (const w of [1280, 390]) { await A.size(w, w === 390 ? 844 : 900); await A.ev(() => __rooms()); const o = await A.ev(() => __t.overflow()); await A.shot(path.join(OUT, `rooms-coach-${w}.png`)); check(`R7 no sideways scrolling at ${w}px`, o === 0, o); }
  await A.size(1728, 1000);

  // ---------- R8 移出學生、退出、不要、刪除 ----------
  m = await A.ev(async () => { await __rooms(); await __t.click('設定', __room('週六班')); const md = __t.modal(); [...md.querySelectorAll('.set-line')].find(l => /小琪/.test(l.textContent)).querySelector('button').click(); const c = await __modal(md); const out = { title: c.querySelector('h2').textContent }; await __t.click('移出', c); await __t.quiet(); out.closed = !__t.modal(); return out; });
  a = await A.ev(() => __rooms()); let c = await C.ev(() => __rooms());
  den = await C.ev(u => __denied((fb, db) => fb.getDoc(fb.doc(db, 'users', u))), uidA);
  let sees2 = (await admin(`users/${uidA}/sees`)).map(d => d.id);
  check('R8a the coach removes a student (asked first): the student no longer has the classroom or any access, and the coach no longer lists or points at them', m.title === '把小琪移出「週六班」？' && m.closed && a.rooms[0].cards.join() === '小安（我）,阿寶+指派課表' && c.rooms.length === 0 && c.status === '還沒有教室' && den === 'permission-denied' && sees2.join() === uidB, { m, a: a.rooms[0], c, den, sees2 });
  m = await B.ev(async () => { await __rooms(); await __t.click('退出', __room('週六班')); const md = await __modal(); const out = { title: md.querySelector('h2').textContent }; await __t.click('退出', md); await __t.quiet(); return out; });
  b = await B.ev(() => __rooms()); a = await A.ev(() => __rooms());
  check('R8b a student leaves (asked first): gone on both sides', m.title === '退出「週六班」？' && b.rooms.length === 0 && a.rooms[0].cards.length === 1 && a.rooms[0].cards[0] === '小安（我）', { m, b, a: a.rooms[0] });
  await A.ev(async () => { await __invite('週六班', 'bao@example.com'); });
  b = await B.ev(() => __rooms());
  await B.ev(async () => { await __t.click('不要'); await __t.quiet(); });
  const b2 = await B.ev(() => __rooms()); docs = (await admin('rooms')).map(plain);
  check('R8c declining an invitation removes it', b.invites.length === 1 && b2.invites.length === 0 && b2.n === null && docs[0].invited.length === 0, { b2, docs });
  // 學生自己也可以開教室，也可以邀請任何 Google 帳號（家人名單不再擋人）
  m = await B.ev(async () => { await __t.click('＋ 開一個教室'); const md = __t.modal(); md.querySelector('input.input').value = '阿寶的班'; md.querySelector('input[type=checkbox]').click(); await __t.click('建立', md); await __t.quiet(); await __rooms(); await __invite('阿寶的班', 'nobody@example.com'); const t1 = __t.lastToast(); await __invite('阿寶的班', 'an@example.com'); return { t1, t2: __t.lastToast() }; });
  a = await A.ev(() => __rooms());
  check('R8d anyone can open a classroom of their own (one person can coach several and be a student elsewhere) and invite any Google account, on the family list or not', m.t1 === '已邀請 nobody@example.com' && m.t2 === '已邀請 an@example.com' && a.invites.length === 1 && /阿寶的班/.test(a.invites[0]) && a.n === '1', { m, a });
  await A.ev(async () => { await __t.click('加入'); await __t.quiet(); await __t.click('＋ 開一個教室'); const md = await __modal(); md.querySelector('input.input').value = '平日班'; await __t.click('建立', md); await __t.quiet(); });
  a = await A.ev(() => __rooms());
  check('R8e my classrooms are listed with the ones I coach first', a.rooms.map(r => r.name + ':' + r.badges.split('|')[0]).join() === '平日班:我是教練,週六班:我是教練,阿寶的班:教練：阿寶' && a.rooms[2].cards.join() === '小安（我）,阿寶', a.rooms);
  m = await A.ev(async () => { await __t.click('設定', __room('平日班')); await __t.click('刪除教室', __t.modal()); const c = __t.modal(); const out = { title: c.querySelector('h2').textContent }; await __t.click('刪除', c); await __t.quiet(); out.closed = !__t.modal(); return out; });
  docs = (await admin('rooms')).map(plain);
  check('R8f deleting a classroom asks first and removes it', m.title === '刪除「平日班」？' && m.closed && docs.length === 2 && !docs.some(d => d.name === '平日班'), { m, n: docs.length });

  // ---------- R9 從舊的版本換過來：原本互相看得到的家人接成「家人」教室 ----------
  for (const p of [A, B]) await p.ev(async () => { await cloudPeople(); for (const r of cloud.rooms.filter(r => r.coach === cloud.user.uid)) await roomDelete(r); });
  if ((await admin('rooms')).length !== 0) throw new Error('教室沒有刪乾淨');
  // 從舊版本換過來的時候名單上本來就有小琪；現在邀請不會順便把人加進名單，所以照樣從家人頁把她加進去
  await A.ev(async () => { await __t.go('#/family'); const i = document.querySelector('#main input[type=email]'); i.value = 'chi@example.com'; await __t.click('加入'); await __t.quiet(); });
  const old = async (p) => { await p.ev(async () => { const s = { ...cloud.seen }; delete s.rooms; delete s.invites; delete s.owner; await rawPut('kv', s, 'cloudSeen'); await rawDel('kv', 'roomsAuto'); window.__keep = true; }); await p.reload(); await p.ev(HELP); await p.ev(() => __settle()); };
  await old(A); for (let i = 0; i < 100 && (await admin('rooms')).length === 0; i++) await wait(50); await old(B);   // 等管理名單的那台把「家人」教室開好，另一台再換過來
  a = await A.ev(() => __rooms()); b = await B.ev(() => __rooms()); c = await C.ev(() => __rooms());
  docs = (await admin('rooms')).map(plain);
  check('R9a coming from the version without classrooms: the owner\'s device opens a "family" classroom (everyone sees each other) and invites the whole list; someone who was already in is joined without having to press anything and sees the others again', docs.length === 1 && docs[0].name === '家人' && docs[0].open === true && docs[0].coach === uidA && docs[0].members.join() === uidB && docs[0].invited.join() === 'chi@example.com' && a.rooms.length === 1 && a.rooms[0].cards.join() === '小安（我）,阿寶+指派課表' && b.rooms.length === 1 && b.rooms[0].cards.join() === '阿寶（我）,小安' && b.invites.length === 0, { docs, a: a.rooms, b: b.rooms });
  check('R9b someone who was not using it before gets an ordinary invitation instead', c.invites.length === 1 && /家人/.test(c.invites[0]) && c.rooms.length === 0, c);
  await A.reload(); await A.ev(HELP); await A.ev(() => __settle());
  await A.ev(async () => { await __rooms(); await __t.click('設定', __room('家人')); await __t.click('刪除教室', __t.modal()); await __t.click('刪除', __t.modal()); await __t.quiet(); });
  await A.reload(); await A.ev(HELP); await A.ev(() => __settle());
  check('R9c this happens once: after the owner deletes that classroom it is not created again', (await admin('rooms')).length === 0);

  // ---------- R10 直接把人從家人名單拿掉（不經過家人頁的「移除」）：名單不再擋人，教室照舊 ----------
  await A.ev(async () => { await __t.go('#/rooms'); await __t.click('＋ 開一個教室'); const md = __t.modal(); md.querySelector('input.input').value = '週六班'; md.querySelector('input[type=checkbox]').click(); await __t.click('建立', md); await __t.quiet(); await __rooms(); await __invite('週六班', 'bao@example.com'); });
  await B.ev(async () => { await __rooms(); await __t.click('加入'); await __t.quiet(); });
  await A.ev(async () => { await cloudSetEmails(cloud.fam.emails.filter(e => e !== 'bao@example.com')); });
  den = await B.ev(u => Promise.all([__denied((fb, db) => fb.getDoc(fb.doc(db, 'users', u))), __denied((fb, db) => fb.getDocs(fb.query(fb.collection(db, 'rooms'), fb.where('members', 'array-contains', cloud.user.uid))))]), uidA);
  check('R10 taken off the family list directly: nothing changes, they are still in the classroom and still see what it allows', den.every(x => x === 'allowed'), den);

  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [A, B, C]) await p.close();
  for (const s of [srvA, srvB, srvC]) await s.close();
  await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

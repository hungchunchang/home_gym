// 登入、同步、家人：接本機的後端（server/dev.mjs，資料庫是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的。
const path = require('path');
const { open, sleep } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_cloud');   // 跑全部的時候 run.mjs 給好網頁和截圖的位置；單獨跑就自己整理一份
const PORT = +(process.env.CF_PORT || 9650), SITE = SITE_DIR, DEPLOY = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PRE = `(() => { if (location.protocol !== 'http:') return;
  /* 記下每個畫面「第一次畫出來」的樣子，用來確認連線的那一兩秒版面沒有跳 */
  window.__first = {};
  new MutationObserver(() => { const f = window.__first, st = typeof cloud !== 'undefined' ? cloud.state : null;
    const tabs = document.querySelector('.rtabs'); if (tabs && f.tabsTop === undefined) { f.tabsTop = tabs.getBoundingClientRect().top; f.who = !!document.querySelector('.rwho-s'); f.state = st; }
    const h2 = [...document.querySelectorAll('#main .card h2')].find(x => x.textContent === '影片資料夾'); if (h2 && f.folderTop === undefined) { f.folderTop = h2.getBoundingClientRect().top; f.state2 = st; const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); f.acct = c ? c.textContent : null; f.dis = c ? [...c.querySelectorAll('.set-b button, .set-b input')].every(b => b.disabled) : null; }
    const h1 = document.querySelector('#main h1'); if (h1 && location.hash.startsWith('#/rooms/') && document.querySelector('#main .room') && f.fam === undefined) { f.fam = document.querySelectorAll('.fam-card').length; f.state3 = st; }
    if (document.querySelector('#main > *') && f.data === undefined && typeof S !== 'undefined' && typeof dbAcct !== 'undefined') f.data = { logs: S.logs.size, plans: S.plans.size, db: dbAcct.name, state: st };   // 第一個畫面畫的是哪一份資料
    const chip = document.querySelector('#acct-d'), m1 = document.querySelector('#main > *'); if (chip && m1 && !document.querySelector('#acct-d').hidden && f.chip === undefined) { f.chip = chip.textContent; f.chipDis = chip.disabled; f.mainTop = m1.getBoundingClientRect().top; f.chipState = st; }
  }).observe(document, { childList: true, subtree: true }); })();`;
let admin = null;   // 直接看資料庫裡的文件（開了後端才有）
const HELP = () => {
  /* 換到某一頁：等那一頁真的畫出來（#main 裡換成新的東西）；本來就在那一頁的話不用等 */
  window.__nav = async hash => { const m = document.querySelector('#main'), old = m.firstElementChild; if (location.hash === hash) return; location.hash = hash; await __t.until(() => m.firstElementChild && m.firstElementChild !== old); await __t.frames(2); };
  window.__modal = async old => { await __t.until(() => __t.modal() && __t.modal() !== old); return __t.modal(); };   // 等（另一個）視窗打開
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };   // 正在跑的那一次可能已經拿過了：等它做完再真的跑一次（lib/env.js 同一個）
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);   // 模擬器偶爾會卡住一次寫入：等網頁自己重試成功
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('測試登入沒有成功：' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };   // 後端的測試登入；登入完照開網頁時的做法重新問一次「我是誰」
  window.__cloud = () => ({ state: cloud.state, member: cloud.member, owner: cloud.owner, sync: cloud.sync, uid: cloud.user && cloud.user.uid, name: cloud.name, people: cloud.people.map(p => [p.name, (p.days || []).length]), dirty: cloud.dirty.size, err: cloud.err && (cloud.err.code || cloud.err.message), emails: cloud.fam && cloud.fam.emails, ds: DS === S });
  window.__denied = async fn => { try { await fn(cloud.fb, cloud.db); return 'allowed'; } catch (e) { return e.code || String(e); } };
  /* 「教室」那一頁的卡片（家人名單已經沒有了：list 一定是空的） */
  window.__who = async name => { const s = document.querySelector('.rtop .rwho-s'), o = [...s.options].find(x => x.textContent === name); if (!o) throw new Error('選單裡沒有：' + name); s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); await __t.quiet(); };
  window.__fam = async () => { await __nav('#/settings'); let list = [], lh = [];
    const live = cloud.state === 'in' && cloud.member; if (live) cloud.peopleAt = 0;
    await __nav('#/rooms'); if (live) await __t.until(() => cloud.peopleAt !== 0); await __t.quiet();   // 重讀教室和人：等讀完、畫好
    const h = [...document.querySelectorAll('#main h1, #main .empty h2, #main [role=status]')].map(x => x.textContent).concat(lh), card = document.querySelector('.room-card');
    if (card) { await __nav(card.getAttribute('href')); await __t.quiet(); }   // 教室頁是一個教室一張卡片：每個人的卡片在點進去的那一頁
    return { h, cards: [...document.querySelectorAll('.fam-card')].map(c => ({ name: c.querySelector('.fam-top strong').textContent, n: c.querySelector('.fam-n').textContent, on: c.querySelectorAll('.fam-day.on').length, foot: c.querySelector('.fam-foot').textContent, last: (c.querySelector('.fam-last') || {}).textContent || '' })), btns: [...document.querySelectorAll('#main .empty button')].map(b => b.textContent.trim()), list, tab: !document.querySelector('#tabs [data-tab="social"]').hidden }; };
};
(async () => {
  const be = await backend(PORT); admin = be.admin;
  const srvA = await front(SITE, be.url), srvB = await front(DEPLOY, be.url), srvA2 = await front(DEPLOY, be.url);
  const page = encodeURIComponent('運動筆記.html');
  const A = await open(srvA.url + '/' + page, 'cloudA', { pre: PRE });                      // 小安：第一台裝置，裡面本來就有課表和紀錄
  const B = await open(srvB.url + '/', 'cloudB', { pre: PRE, plans: 0 });            // 阿寶：另一個人
  const A2 = await open(srvA2.url + '/', 'cloudA2', { pre: PRE, plans: 0 });         // 小安的第二台裝置，一開始是空的
  for (const p of [A, B, A2]) { await p.ev(HELP); await p.ev(() => __settle()); }
  const TODAY = await A.ev(() => ymd());

  // ---------- C0 還沒登入 ----------
  let st = await A.ev(() => __fam()), cl = await A.ev(() => __cloud());
  let set = await A.ev(async () => { await __nav('#/settings'); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); await __nav('#/stats'); return { card: c ? c.textContent : null, who: !!document.querySelector('.rwho-s') }; });
  check('C0 not signed in: the "family" tab is there with a sign-in button, settings have an account card, the records page is unchanged, and nothing has been sent to the cloud', cl.state === 'out' && st.tab && st.h.join('|') === '社群|還沒登入' && st.btns.includes('用 Google 帳號登入') && /還沒登入/.test(set.card) && !set.who && (await admin('users')).length === 0, { st, cl, set });
  await A.ev(() => __fam()); await A.shot(path.join(OUT, 'cloud-family-out-1728.png'));
  const chipOut = await A.ev(() => { const d = document.querySelector('#acct-d'), m = document.querySelector('#acct-m'), r = d.getBoundingClientRect(), main = document.querySelector('#main'), first = main.firstElementChild.getBoundingClientRect(), mr = main.getBoundingClientRect();
    return { text: d.textContent, out: d.classList.contains('out'), dis: d.disabled, mobileShown: m.getClientRects().length > 0, right: Math.round(mr.right - parseFloat(getComputedStyle(main).paddingRight) - r.right), above: r.bottom <= first.top, top: Math.round(r.top) }; });
  check('C0b not signed in: a clear "sign in" button sits at the top right of the content (above the page, not overlapping it); the narrow-screen copy is hidden on a wide screen', chipOut.text === '登入' && chipOut.out && !chipOut.dis && !chipOut.mobileShown && chipOut.right === 0 && chipOut.above && chipOut.top < 40, chipOut);

  // ---------- C1 第一個人登入：上傳自己的資料（不再建家人名單） ----------
  await A.ev(async t => { const plan = [...S.plans.values()].find(x => x.title === '測試課表：本週三個新動作'); await addPastLog(plan, plan.sessions[0], t); }, TODAY);
  const local = await A.ev(() => ({ logs: S.logs.size, plans: S.plans.size, ex: S.exercises.size, sched: S.schedule.size, days: new Set([...S.logs.values()].filter(logHasWork).map(l => l.date)).size }));
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  cl = await A.ev(() => __cloud());
  const uidA = cl.uid;
  let up = { logs: (await admin(`users/${uidA}/logs`)).length, plans: (await admin(`users/${uidA}/plans`)).length, ex: (await admin(`users/${uidA}/exercises`)).length, kv: (await admin(`users/${uidA}/kv`)).length, fam: await admin('family/main') };
  check('C1a signing in: the account is in and syncing; no family list is made any more', cl.state === 'in' && cl.member && !cl.owner && cl.sync && cl.emails === null && up.fam.length === 0 && !cl.err, cl);
  check('C1b what was already on this device is uploaded: every record, plan and exercise, and the scheduled days', up.logs === local.logs && up.plans === local.plans && up.ex === local.ex && up.kv === (local.sched ? 1 : 0) && cl.dirty === 0, { up: { ...up, fam: undefined }, local });
  st = await A.ev(() => __fam());
  const wkDays = await A.ev(() => { const mon = mondayOf(new Date()); const w = new Set(Array.from({ length: 7 }, (_, i) => ymd(addDays(mon, i)))); return new Set([...S.logs.values()].filter(logHasWork).map(l => l.date).filter(d => w.has(d))).size; });
  check('C1c the classroom page says there is no classroom yet, with no cards and no list of any kind', st.cards.length === 0 && st.h.includes('還沒有學生') && st.list.length === 0 && !st.h.some(x => /名單/.test(x)), st);
  set = await A.ev(async () => { await __nav('#/settings'); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); return { text: c.textContent, name: c.querySelector('input').value, sync: c.querySelector('#cloud-sync').textContent, btns: [...c.querySelectorAll('.set-b button')].map(b => b.textContent) }; });
  check('C1d settings show the account, the name others see, when the records were last synced, and a sign-out button', /an@example\.com/.test(set.text) && set.name === '小安' && /^\d{4}\/\d+\/\d+ /.test(set.sync) && set.btns.join('|') === '登出', set);
  await A.shot(path.join(OUT, 'cloud-settings-in-1728.png'));
  const chipIn = await A.ev(async () => { const d = document.querySelector('#acct-d'); const a = { text: d.textContent, out: d.classList.contains('out') }; d.click(); const m = await __modal(); a.modal = m ? m.textContent : null; a.btns = m ? [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent) : []; m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); return a; });
  check('C1e after signing in the top-right button shows my name; clicking it shows which account this is, with "community", "settings" and "sign out"', chipIn.text === '小安' && !chipIn.out && /小安/.test(chipIn.modal) && /an@example\.com/.test(chipIn.modal) && chipIn.btns.join('|') === '社群|設定|登出', chipIn);

  // ---------- C2 不在家人名單裡的人：家人名單不再擋人（能不能登入只看 Google 登入），他是一般的使用者 ----------
  await B.ev(async t => { const plan = await commitPlanImport(validatePlan(samplePlan())); await assignComingWeek(plan); await __t.frames(); await addPastLog(plan, plan.sessions[0], t); await addPastLog(plan, plan.sessions[0], ymd(addDays(new Date(), -1))); }, TODAY);
  await B.ev(() => __signIn('b1', 'bao@example.com', '阿寶'));
  cl = await B.ev(() => __cloud()); st = await B.ev(() => __fam());
  const uidB = cl.uid;
  let deny = await B.ev(uid => __denied((fb, db) => fb.getDocs(fb.collection(db, 'users', uid, 'logs'))), uidA);
  let deny3 = await B.ev(() => __denied((fb, db) => fb.setDoc(fb.doc(db, 'users', cloud.user.uid), { name: '阿寶', email: 'bao@example.com' })));
  check('C2 someone who is not on the family list is an ordinary user: no "not on the list" screen, their own records are uploaded and they write their own profile; the rules still refuse reading someone else\'s records',
    cl.state === 'in' && cl.member && cl.sync && st.h[0] === '社群' && !st.h.some(x => /名單/.test(x)) && !st.btns.includes('登出') && (await admin(`users/${uidB}/logs`)).length === 2 && deny === 'permission-denied' && deny3 === 'allowed', { cl, st, deny, deny3 });
  await B.shot(path.join(OUT, 'cloud-family-notmember-1728.png'));

  // ---------- C3 再登入一次；開一個大家互相看得到的教室 ----------
  await B.ev(async () => { await cloudAuth(cloud.user); await __settle(); });
  cl = await B.ev(() => __cloud());
  const localB = await B.ev(() => ({ logs: S.logs.size, ex: S.exercises.size }));
  check('C3b signing in again changes nothing for them (their records were already uploaded)', cl.member && !cl.owner && cl.sync && (await admin(`users/${uidB}/logs`)).length === localB.logs && localB.logs === 2 && cl.people.length === 1, { cl, localB });
  // 開一個大家互相看得到的教室，把第二個人邀進來
  await A.ev(async () => { await roomCreate('家人', true); await cloudPeople(); await roomUpdate(cloud.rooms[0], { invited: ['bao@example.com'] }); await cloudPeople(); });
  await B.ev(async () => { await cloudPeople(); await roomJoin(cloud.invites[0]); await cloudPeople(); });
  await A.ev(async () => { cloud.peopleAt = 0; await cloudPeople(); });
  st = await A.ev(() => __fam());
  check('C3c the family page now has two cards; the other person\'s card shows their week from their own records (2 days; what they did last, dated today)', st.cards.length === 2 && st.cards[0].name === '小安（我）' && st.cards[0].n === `這週 ${wkDays} 天` && st.cards[0].on === wkDays && st.cards[1].name === '阿寶' && /^這週 [12] 天$/.test(st.cards[1].n) && st.cards[1].last.startsWith(await A.ev(() => fmtDate(ymd()))) && !st.cards[1].foot.includes('上次運動') && st.cards[1].foot.includes('這個月') && st.list.length === 0, st);
  await A.shot(path.join(OUT, 'cloud-family-1728.png'));
  const deny2 = await B.ev(uid => __denied((fb, db) => fb.setDoc(fb.doc(db, 'users', uid, 'logs', 'hack'), { id: 'hack', d: '{}', _u: 1 })), uidA);
  const ok1 = await B.ev(uid => __denied((fb, db) => fb.getDocs(fb.collection(db, 'users', uid, 'logs'))), uidA);
  check('C3d rules: a classmate can read the others but cannot write into someone else\'s records', deny2 === 'permission-denied' && ok1 === 'allowed', { deny2, ok1 });

  // ---------- C4 點卡片：用紀錄頁看那個人 ----------
  await A.ev(async () => { await __fam(); document.querySelectorAll('.fam-card')[1].querySelector('.fam-main').click(); await __t.until(() => location.hash === '#/stats'); await __t.quiet(); });
  let pk = await A.ev(async () => { const tabs = [...document.querySelectorAll('.rtop .rwho-s option')].map(b => b.textContent + (b.selected ? '*' : '')); [...document.querySelectorAll('.rtop .rspan .rtab')].find(x => x.textContent.trim() === '月').click(); await __t.frames();
    const h1 = document.querySelector('.rbig h1').textContent, exp = document.querySelector('.rtop .rexp-b'); const links = document.querySelectorAll('#main a[href^="#/exercise/"]').length, edit = !!__t.find(/^修改.+的紀錄$/), rows = document.querySelectorAll('.rplist > *').length;
    [...document.querySelectorAll('.rtop .rspan .rtab')].find(x => x.textContent.trim() === '日').click(); await __t.frames();
    const balls = document.querySelectorAll('.rdone button.rdone-it').length, sec = [...document.querySelectorAll('.rpanel .rsec > h3')].map(x => x.textContent), vid = !!document.querySelector('.rpanel video, .rpanel .vp-stage');
    return { hash: location.hash, tabs, h1, exp: exp.textContent + '/' + getComputedStyle(exp).visibility + '/' + exp.disabled, links, edit, rows, balls, sec, vid, who: statsState.who, ds: DS === S, n: DS.logs.size, overflow: __t.overflow() }; });
  check('C4a clicking a card opens the records page on that person: the "whose records" menu on top has theirs selected, and the numbers are theirs (2 days this month; on the 1st, yesterday was last month: 1)', pk.hash === '#/stats' && pk.tabs.join('|') === '我|阿寶*' && pk.who === uidB && !pk.ds && pk.n === 2 && pk.h1 === `這個月運動了 ${TODAY.endsWith('-01') ? 1 : 2} 天` && pk.balls > 0, pk);
  check('C4b looking at someone else is read-only: no edit links, no links into my own exercise pages, the export button is hidden (its place is kept), the note section is just "notes" with no video', pk.links === 0 && !pk.edit && pk.rows > 0 && pk.exp === '匯出紀錄/hidden/true' && pk.sec.includes('筆記') && !pk.sec.includes('自己的筆記') && !pk.vid && pk.overflow <= 0, pk);
  await A.shot(path.join(OUT, 'cloud-peek-daily-1728.png'));
  await A.ev(async () => { [...document.querySelectorAll('.rtop .runit button')].find(x => x.textContent.trim() === '肌群').click(); [...document.querySelectorAll('.rtop .rspan .rtab')].find(x => x.textContent.trim() === '週').click(); await __t.frames(); }); await A.shot(path.join(OUT, 'cloud-peek-muscle-1728.png'));
  pk = await A.ev(async () => { await __who('我'); const a = { who: statsState.who, n: DS.logs.size, mine: S.logs.size, tabs: [...document.querySelectorAll('.rtop .rwho-s option')].map(b => b.textContent + (b.selected ? '*' : '')), exp: getComputedStyle(document.querySelector('.rtop .rexp-b')).visibility }; await __who('阿寶'); await __nav('#/'); return { ...a, dsAfterLeaving: DS === S, home: !!document.querySelector('.home') }; });
  check('C4c "me" switches back to my own records; leaving the records page while looking at someone else puts my own data back everywhere', pk.who === null && pk.n === pk.mine && pk.tabs.join('|') === '我*|阿寶' && pk.exp === 'visible' && pk.dsAfterLeaving && pk.home, pk);

  // ---------- C5 同一個人的第二台裝置 ----------
  await A2.ev(() => __signIn('a1', 'an@example.com', '小安'));
  let d2 = await A2.ev(() => ({ ...__cloud(), logs: S.logs.size, plans: S.plans.size, ex: S.exercises.size, sched: S.schedule.size }));
  const nowA = await A.ev(() => ({ logs: S.logs.size, plans: S.plans.size, ex: S.exercises.size, sched: S.schedule.size }));
  check('C5a signing in on an empty second device brings everything down (records, plans, exercises, scheduled days) without creating duplicates in the cloud', d2.sync && d2.logs === nowA.logs && d2.plans === nowA.plans && d2.ex === nowA.ex && d2.sched === nowA.sched && (await admin(`users/${uidA}/logs`)).length === nowA.logs, { d2, nowA });
  const newLog = await A2.ev(async () => { const plan = [...S.plans.values()].find(x => x.title === '測試課表：本週三個新動作'); const log = await addPastLog(plan, plan.sessions[1], ymd(addDays(new Date(), -3))); await __settle(); return log.id; });
  await A.ev(async () => { await __nav('#/stats'); await __sync(); });
  let s1 = await A.ev(id => ({ has: S.logs.has(id), n: S.logs.size, inDb: DB.has('logs', id) }), newLog);
  s1.inDb = await A.ev(id => DB.has('logs', id), newLog);
  check('C5b a record added on the second device appears on the first after its next sync (in memory and in its own storage)', s1.has && s1.inDb && s1.n === nowA.logs + 1, s1);
  await A.ev(async id => { const l = S.logs.get(id); S.logs.delete(id); await DB.del('logs', id); await __settle(); }, newLog);
  await A2.ev(async () => { await __sync(); });
  let s2 = await A2.ev(id => DB.has('logs', id).then(inDb => ({ has: S.logs.has(id), inDb, n: S.logs.size })), newLog);
  check('C5c deleting it on the first device removes it from the second, and from the cloud', !s2.has && !s2.inDb && s2.n === nowA.logs && (await admin(`users/${uidA}/logs`)).length === nowA.logs && (await admin(`users/${uidA}/gone`)).length === 1, s2);
  const anyLog = await A.ev(() => [...S.logs.keys()][0]);
  await A.ev(async id => { const l = S.logs.get(id); l.items[0].note = '第一台寫的'; await persist('logs', l); }, anyLog);
  await sleep(300);   // 真的要隔一點時間：兩台改的時間要有先後，才看得出「留後來的那一份」
  await A2.ev(async id => { const l = S.logs.get(id); l.items[0].note = '第二台後來寫的'; await persist('logs', l); }, anyLog);
  await A.ev(() => __settle()); await A2.ev(() => __settle()); await A.ev(async () => { await __sync(); }); await A2.ev(async () => { await __sync(); });
  const n1 = await A.ev(id => S.logs.get(id).items[0].note, anyLog), n2 = await A2.ev(id => S.logs.get(id).items[0].note, anyLog);
  check('C5d both devices changed the same record: both end up with the later change', n1 === '第二台後來寫的' && n2 === '第二台後來寫的', { n1, n2 });
  const sch = await A2.ev(async () => { const d = ymd(addDays(new Date(), 9)); const plan = [...S.plans.values()][0]; S.schedule.set(d, { planId: plan.id, sessionId: plan.sessions[0].id }); await saveSchedule(); await __settle(); return d; });
  await A.ev(async () => { await __sync(); });
  check('C5e a day scheduled on one device shows up on the other', await A.ev(d => S.schedule.has(d), sch));

  // ---------- C6 改名字 ----------
  await B.ev(async () => { await __nav('#/settings'); const c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); const i = c.querySelector('input'); i.value = '爸爸'; i.dispatchEvent(new Event('change')); await __t.quiet(); });
  await A.ev(async () => { cloud.peopleAt = 0; await cloudPeople(); });
  st = await A.ev(() => __fam());
  check('C6 the name others see can be changed in settings', st.cards[1] && st.cards[1].name === '爸爸', st.cards);

  // ---------- C7 同一台裝置換另一個帳號登入：每個帳號一份，用之前先對過是誰的 ----------
  const TITLE = '測試課表：本週三個新動作', DB0 = await A2.ev(() => APP.dbName);
  const aIds = (await admin(`users/${uidA}/logs`)).map(x => x.data.id), beforeB = (await admin(`users/${uidB}/logs`)).length;
  const noteOf = async (uid, id) => { const x = (await admin(`users/${uid}/logs`)).find(r => r.data.id === id); return x ? JSON.parse(x.data.d).items[0].note : null; };
  /* 每次畫面換了就記一筆：右上角是誰、畫面上有沒有小安的課表 */
  await A2.ev(async t => { await __nav('#/plans'); window.__paints = []; const m = document.querySelector('#main');
    new MutationObserver(() => __paints.push({ chip: document.querySelector('#acct-d').textContent, a: m.textContent.includes(t) })).observe(m, { childList: true, subtree: true, characterData: true }); }, TITLE);
  const seenA = await A2.ev(t => document.querySelector('#main').textContent.includes(t), TITLE);
  /* 小安改了一筆、還沒傳上去就登出 */
  await A2.ev(async id => { const l = S.logs.get(id); l.items[0].note = '登出前改的'; await persist('logs', l); clearTimeout(cloud.pushT);
    document.querySelector('#acct-d').click(); await __t.click('登出', await __modal()); await __settle(); }, anyLog);
  const chipA2 = await A2.ev(() => document.querySelector('#acct-d').textContent + '/' + document.querySelector('#acct-d').classList.contains('out'));
  check('C7a signing out from the top-right button turns it backA into "sign in"', chipA2 === '登入/true', chipA2);
  const out = await A2.ev(async t => ({ ...__cloud(), logs: S.logs.size, plans: S.plans.size, seen: cloud.seen, ptr: localStorage.getItem('exercise-notes-account'), db: dbAcct.name, a: document.querySelector('#main').textContent.includes(t) }), TITLE);
  const pendA = { server: await noteOf(uidA, anyLog), kept: await A2.ev(async (db0, id) => { const d = await openDB(db0); try { const x = await idbOn(d, 'kv', 'readonly', o => o.get('cloudDirty')); return !!(x && x['logs/' + id]); } finally { d.close(); } }, DB0, anyLog) };
  const intro = await A2.ev(async () => { await __nav('#/stats'); await __nav('#/'); return aboutShown != null; });
  check('C7 signing out shows nothing of that account: no records, no plans, a signed-out copy of its own; going home again shows the intro any visitor sees. The change made just before signing out stays waiting in that account\'s own copy (not uploaded, not lost)',
    seenA && out.state === 'out' && out.seen === null && out.logs === 0 && out.plans === 0 && !out.a && out.ptr === '' && out.db === DB0 + ':out' && intro && pendA.server !== '登出前改的' && pendA.kept, { seenA, out: { ...out, people: undefined }, pendA, intro });
  /* 阿寶在同一台裝置登入：只看到自己的（從雲端下來），自己新加的傳到自己那裡；小安的一筆也沒有過去 */
  await A2.ev(() => __nav('#/plans'));
  await A2.ev(() => __signIn('b1', 'bao@example.com', '阿寶'));
  const other = await A2.ev(async t => { const c = __cloud(); await __nav('#/plans'); return { ...c, ids: [...S.logs.values()].map(l => l.id).sort(), titles: [...S.plans.values()].map(p => p.title), db: dbAcct.name, ptr: localStorage.getItem('exercise-notes-account'), a: document.querySelector('#main').textContent.includes(t) }; }, TITLE);
  const bSrv = (await admin(`users/${uidB}/logs`)).map(x => x.data.id).sort();
  for (const [w, hh] of [[1728, 1000], [390, 844]]) { await A2.size(w, hh); for (const [hs, nm] of [['#/', 'home'], ['#/stats', 'records']]) { await A2.ev(x => __nav(x), hs); await A2.ev(() => __t.quiet()); await A2.shot(path.join(OUT, `cloud-other-${nm}-${w}.png`)); } }
  await A2.size(1728, 1000);
  const bNew = await A2.ev(async () => { const plan = [...S.plans.values()][0]; const log = await addPastLog(plan, plan.sessions[0], ymd(addDays(new Date(), -5))); await __settle(); return log.id; });
  const bAfter = (await admin(`users/${uidB}/logs`)).map(x => x.data.id), aAfter = (await admin(`users/${uidA}/logs`)).map(x => x.data.id);
  check('C7b another account signing in on the same device gets its own copy: only its own records (downloaded from the cloud), none of the first account\'s; a record it adds goes to its own account only',
    other.uid === uidB && other.sync && other.db === DB0 + ':' + uidB && other.ptr === uidB && other.ids.length === beforeB && JSON.stringify(other.ids) === JSON.stringify(bSrv) && !other.ids.some(id => aIds.includes(id)) && !other.titles.includes(TITLE) && !other.a &&
    bAfter.length === beforeB + 1 && bAfter.includes(bNew) && !bAfter.some(id => aIds.includes(id)) && !aAfter.includes(bNew), { other: { db: other.db, n: other.ids.length, titles: other.titles, a: other.a }, bSrv: bSrv.length, bAfter: bAfter.length });
  /* 小安再登入：自己的紀錄馬上就在（這台裝置上本來就有），登出前改的那一筆這時候傳上去 */
  await A2.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); await __nav('#/plans'); });
  await A2.ev(() => __signIn('a1', 'an@example.com', '小安'));
  const backA = await A2.ev(async t => ({ ...__cloud(), logs: S.logs.size, db: dbAcct.name, a: document.querySelector('#main').textContent.includes(t), paints: __paints.slice() }), TITLE);
  const firstA = backA.paints.findIndex((x, i) => i > 0 && x.chip === '小安' && backA.paints[i - 1].chip !== '小安');
  const wrong = backA.paints.filter(x => x.chip !== '小安' && x.a);
  check('C7c the first account signing in again: its records are there at once from its own copy on this device, and the change made before signing out is uploaded now',
    backA.uid === uidA && backA.db === DB0 && backA.logs === nowA.logs && backA.a && firstA > 0 && backA.paints[firstA].a && backA.dirty === 0 && await noteOf(uidA, anyLog) === '登出前改的', { backA: { db: backA.db, logs: backA.logs, a: backA.a, dirty: backA.dirty }, firstA });
  check('C7d while switching accounts the page never showed one account\'s plans under another account\'s name (or under "sign in")', backA.paints.length > 3 && wrong.length === 0, { n: backA.paints.length, wrong: wrong.slice(0, 3) });
  /* 打開網頁：上次登入的是小安，第一個畫面就是小安那一份（還在連線）；登出之後再打開，第一個畫面沒有任何帳號的資料 */
  await A2.reload('#/plans'); let f2 = await A2.ev(() => ({ ...window.__first.data })); await A2.ev(HELP); await A2.ev(() => __settle());
  await A2.ev(async () => { await cloud.fb.signOut(cloud.auth); await __settle(); });
  await A2.reload('#/plans'); let f3 = await A2.ev(() => ({ ...window.__first.data })); await A2.ev(HELP); await A2.ev(() => __settle());
  await A2.shot(path.join(OUT, 'cloud-out-after-1728.png'));
  await A2.size(390, 844); await A2.ev(() => __t.quiet()); await A2.shot(path.join(OUT, 'cloud-out-after-390.png')); await A2.ev(async () => { await __nav('#/stats'); await __nav('#/'); await __t.quiet(); }); await A2.shot(path.join(OUT, 'cloud-out-home-390.png')); await A2.size(1728, 1000);
  check('C7e opening the page: the first paint is the last signed-in account\'s own copy (while still connecting); after signing out, the first paint has no account\'s records or plans',
    f2.db === DB0 && f2.logs === nowA.logs && f2.state === 'loading' && f3.db === DB0 + ':out' && f3.logs === 0 && f3.plans === 0, { f2, f3 });

  // ---------- C8 教練把人移出教室 ----------
  await A.ev(async () => { await __fam(); await __t.click('設定', document.querySelector('#main .room-acts')); const md = __t.modal(); [...md.querySelectorAll('.set-line')].find(l => /爸爸/.test(l.textContent)).querySelector('button').click(); await __modal(md); await __t.click('移出', __t.modal()); await __t.quiet(); });
  st = await A.ev(() => __fam());
  await B.ev(async () => { await cloudAuth(cloud.user); await __settle(); });
  const stB = await B.ev(() => __fam());
  deny = await B.ev(uid => __denied((fb, db) => fb.getDocs(fb.collection(db, 'users', uid, 'logs'))), uidA);
  check('C8 the coach takes someone out of the classroom: they disappear from it and no longer see the coach\'s records; they can still sign in and use their own account', st.cards.length === 1 && stB.h[0] === '社群' && !stB.h.some(x => /名單/.test(x)) && deny === 'permission-denied', { st, stB, deny });

  // ---------- C9 手機寬度 ----------
  await A.ev(async () => { await roomUpdate(cloud.rooms[0], { invited: ['bao@example.com'] }); await cloudPeople(); });
  await B.ev(async () => { await cloudAuth(cloud.user); await __settle(); await roomJoin(cloud.invites[0]); await cloudPeople(); });
  await A.size(390, 844); st = await A.ev(async () => { await __fam(); return { overflow: __t.overflow(), cards: document.querySelectorAll('.fam-card').length }; });
  await A.shot(path.join(OUT, 'cloud-family-390.png'));
  check('C9 phone width: the family page does not overflow sideways', st.overflow <= 0 && st.cards === 2, st);
  const chipM = await A.ev(() => { const d = document.querySelector('#acctbar'), m = document.querySelector('#acct-m'), r = m.getBoundingClientRect(), bar = document.querySelector('.tb-in').getBoundingClientRect(), menu = document.querySelector('#menu-btn').getBoundingClientRect(), ini = m.querySelector('.ini'), title = document.querySelector('#tb-title').getBoundingClientRect();
    return { desktopShown: getComputedStyle(d).display !== 'none', text: m.textContent, label: m.getAttribute('aria-label'), ini: ini ? getComputedStyle(ini, '::before').content : null, round: Math.abs(ini.getBoundingClientRect().width - ini.getBoundingClientRect().height) < 0.6 && getComputedStyle(ini).borderRadius === '999px',
      nameHidden: getComputedStyle(m.querySelector('.nm')).display === 'none', sameRow: Math.abs((r.top + r.bottom) / 2 - (menu.top + menu.bottom) / 2) < 1, inBar: r.top >= bar.top && r.bottom <= bar.bottom, right: Math.round(innerWidth - r.right), clear: r.left >= title.right, barH: Math.round(bar.height) }; });
  await A.ev(() => scrollTo(0, 0)); await A.shot(path.join(OUT, 'cloud-chip-390.png'));
  check('C9b phone width: the account is a round initial ("安" for 小安) at the right end of the one-row bar, level with ☰; its accessible name is still the full name', !chipM.desktopShown && chipM.text === '小安' && chipM.label === '帳號：小安' && chipM.ini === '"安"' && chipM.round && chipM.nameHidden && chipM.sameRow && chipM.inBar && chipM.right >= 0 && chipM.right <= 12 && chipM.clear && chipM.barH === 52, chipM);
  const foot = await A.ev(async () => { document.querySelector('#acct-m').click(); const m = await __modal(), bs = [...m.querySelectorAll('.modal-foot button')], wait = () => new Promise(r => setTimeout(r, 150));
    const see = () => ({ t: bs.map(b => b.textContent).join('|'), rows: new Set(bs.map(b => Math.round(b.getBoundingClientRect().top))).size, w: bs.map(b => Math.round(b.getBoundingClientRect().width)) });
    await wait(); const one = see(); bs[0].textContent = 'コミュニティ'; await wait(); const two = see(); m.querySelector('.modal-x').click(); return { one, two }; });
  check('C9c phone width: the three buttons of the account window share one row, all the same width; a label that would touch its frame (Japanese) moves them to two columns', foot.one.t === '社群|設定|登出' && foot.one.rows === 1 && Math.max(...foot.one.w) - Math.min(...foot.one.w) <= 1 && foot.two.rows === 2 && foot.two.w[0] === foot.two.w[1], foot);

  // ---------- C10 連線的那一兩秒：照上次的樣子畫，版面不跳 ----------
  await A.size(1728, 1000);
  await A.reload('#/stats'); let first = await A.ev(() => ({ ...window.__first })); await A.ev(HELP); await A.ev(() => __settle());
  let now = await A.ev(() => ({ top: document.querySelector('.rtabs').getBoundingClientRect().top, names: [...document.querySelectorAll('.rtop .rwho-s option')].map(b => b.textContent + (b.selected ? '*' : '')).join('|'), state: cloud.state }));
  check('C10a reopening the page on "records": the row of names is already there on the first paint (still connecting) and nothing moves once connected', first.state === 'loading' && first.who === true && first.tabsTop === now.top && now.names === '我*|爸爸' && now.state === 'in', { first, now });
  const chipNow = await A.ev(() => ({ text: document.querySelector('#acct-d').textContent, dis: document.querySelector('#acct-d').disabled, mainTop: document.querySelector('#main > *').getBoundingClientRect().top + scrollY }));
  check('C10d the top-right button already shows my name on the first paint (not clickable until connected) and the page below it does not move', first.chipState === 'loading' && first.chip === '小安' && first.chipDis === true && chipNow.text === '小安' && !chipNow.dis && first.mainTop === chipNow.mainTop, { first: { chip: first.chip, dis: first.chipDis, top: first.mainTop, st: first.chipState }, chipNow });
  await A.reload('#/settings'); first = await A.ev(() => ({ ...window.__first })); await A.ev(HELP); await A.ev(() => __settle());
  now = await A.ev(async () => { await __nav('#/stats'); await __nav('#/settings'); const h2 = [...document.querySelectorAll('#main .card h2')].find(x => x.textContent === '影片資料夾'), c = [...document.querySelectorAll('#main .card')].find(c => c.querySelector('h2').textContent === '帳號'); return { top: h2.getBoundingClientRect().top, y: scrollY, dis: [...c.querySelectorAll('button, input')].some(b => b.disabled), sync: c.querySelector('#cloud-sync').textContent, err: cloud.err && (cloud.err.code + ' ' + cloud.err.message + ' ' + String(cloud.err.stack).slice(0, 500)), dirty: [...cloud.dirty].slice(0, 5) }; });
  check('C10b reopening on "settings": the account card is drawn at its final size while connecting (controls disabled, "connecting"), so the cards below do not move', first.state2 === 'loading' && /an@example\.com/.test(first.acct) && /連線中…/.test(first.acct) && first.dis === true && first.folderTop === now.top + now.y && !now.dis && /^\d{4}\//.test(now.sync), { first, now });
  await A.reload('#/rooms/' + await A.ev(() => cloud.rooms[0].id)); first = await A.ev(() => ({ ...window.__first })); await A.ev(HELP); await A.ev(() => __settle());
  check('C10c reopening inside the classroom: the cards are there on the first paint', first.state3 === 'loading' && first.fam === 2, first);
  await B.reload('#/settings'); first = await B.ev(() => ({ ...window.__first })); await B.ev(HELP); await B.ev(() => __settle());

  // ---------- C11 重畫的時機 ----------
  const paint = await A.ev(async () => { await __fam(); const a = cloudCanPaint(); const i = document.querySelector('#main input[type=email]'); i.focus(); const b = cloudCanPaint(); i.blur(); const plan = [...S.plans.values()][0]; await __nav('#/plan/' + plan.id + '/edit'); const c = cloudCanPaint(); await __nav('#/'); return { a, b, c }; });
  check('C11 a sync never redraws the page while someone is typing or editing a plan', paint.a === true && paint.b === false && paint.c === false, paint);

  // ---------- C12 1280 寬 ----------
  await A.size(1280, 800);
  const w1280 = await A.ev(async () => { await __fam(); const a = __t.overflow(); document.querySelectorAll('.fam-card')[1].querySelector('.fam-main').click(); await __t.until(() => location.hash === '#/stats'); await __t.quiet(); const b = __t.overflow(), on = [...document.querySelectorAll('.rtop .rwho-s option:checked')].map(b => b.textContent)[0]; await __who('我'); return { a, b, on }; });
  await A.ev(async () => { await __who('爸爸'); }); await A.shot(path.join(OUT, 'cloud-peek-1280.png')); await A.ev(async () => { await __who('我'); });
  check('C12 at 1280 wide neither the family page nor someone else\'s records overflow sideways', w1280.a <= 0 && w1280.b <= 0 && w1280.on === '爸爸', w1280);

  // ---------- C13 清除全部資料：雲端的不動；再登入就回來 ----------
  await B.ev(async () => { await cloudAuth(cloud.user); await __settle(); });
  const bBefore = await B.ev(() => ({ ...__cloud(), logs: S.logs.size, plans: S.plans.size }));
  await B.ev(async () => { await __nav('#/settings'); await __t.sec('wipe'); await __t.click('清除全部資料…'); await __modal(); });
  const warn = await B.ev(() => __t.modal().textContent);
  await B.ev(async () => { const m = __t.modal(); const i = m.querySelector('input'); i.value = '全部刪除'; const n0 = __toasts.length; await __t.click('永久刪除', m); await __t.until(() => __toasts.slice(n0).includes('已清除全部資料'), 15000); });   // 清完會說一聲（網頁不會重新載入）
  await B.ev(HELP); await B.ev(() => __settle());
  const cleared = await B.ev(async () => ({ ...__cloud(), logs: S.logs.size, plans: S.plans.size, bound: (await DB.get('kv', 'cloudUser')) || null, dirty: (await DB.get('kv', 'cloudDirty')) || null }));
  const cloudB = { logs: (await admin(`users/${uidB}/logs`)).length, plans: (await admin(`users/${uidB}/plans`)).length, gone: (await admin(`users/${uidB}/gone`)).length };
  check('C13a "clear everything" while signed in: the dialog says only this account\'s data on this device goes, the cloud copy stays and the device is signed out; the device is emptied and signed out, the cloud copy is untouched', bBefore.sync && bBefore.logs === beforeB + 1 && /只刪這個帳號在這台裝置上的資料。雲端上的紀錄和影片不會刪除；這台裝置會登出。/.test(warn) && cleared.state === 'out' && cleared.logs === 0 && cleared.plans === 0 && cleared.bound === null && cloudB.logs === bBefore.logs && cloudB.plans === bBefore.plans && cloudB.gone === 0, { bBefore, warn: warn.slice(0, 200), cleared, cloudB });
  await B.ev(() => __signIn('b1', 'bao@example.com', '阿寶'));
  const back = await B.ev(() => ({ ...__cloud(), logs: S.logs.size, plans: S.plans.size, ex: S.exercises.size }));
  check('C13b signing in again brings the records back from the cloud', back.sync && back.logs === bBefore.logs && back.plans === bBefore.plans && back.ex > 0 && back.name === '爸爸', back);

  // ---------- C14 沒有多餘的讀寫和重畫 ----------
  await A.size(1728, 1000);
  const upd0 = (await admin(`users/${uidA}`))[0].v;
  await A.reload('#/stats'); await A.ev(HELP); await A.ev(() => __settle());
  const upd1 = (await admin(`users/${uidA}`))[0].v;
  const quiet = await A.ev(async id => { document.querySelector('#main').firstElementChild.__mark = 1; const l = S.logs.get(id); l.items[0].note = '只改筆記'; await persist('logs', l); await __settle(); await __sync(); await __sync();
    return { kept: document.querySelector('#main').firstElementChild.__mark === 1, err: cloud.err && cloud.err.message, dirty: cloud.dirty.size }; }, anyLog);
  const noteUp = JSON.parse((await admin(`users/${uidA}/logs`)).find(d => d.data.id === anyLog).data.d).items[0].note;
  check('C14 reopening the page writes nothing to the cloud when nothing changed; my own change is uploaded, and getting it back on the next sync does not redraw the page', upd0 === upd1 && quiet.kept && !quiet.err && quiet.dirty === 0 && noteUp === '只改筆記', { upd0, upd1, quiet, noteUp });

  // ---------- C15 沒連上：自己重試 ----------
  const retry = await A.ev(async () => { await __nav('#/settings'); const real = cloud.fb; cloud.fb = { ...real, getDocs: () => Promise.reject(new Error('測試：連不上')) };
    await cloudSync(); const bad = { err: !!cloud.err, text: document.querySelector('#cloud-sync').textContent, timer: cloud.tries };
    cloud.fb = real; await __t.until(() => !cloud.err && !cloud.busy && cloud.tries === 0, 20000); await __t.frames();   // 網頁自己 5 秒後再試：等它試成功
    return { bad, err: cloud.err && cloud.err.message, text: document.querySelector('#cloud-sync').textContent, tries: cloud.tries }; });
  check('C15 when the cloud cannot be reached, settings say the sync failed and the page tries again by itself a few seconds later', retry.bad.err && retry.bad.text === '沒有同步成功' && retry.bad.timer === 1 && !retry.err && /^\d{4}\//.test(retry.text) && retry.tries === 0, retry);

  const errs = [...A.errs, ...B.errs, ...A2.errs].filter(e => !/測試：連不上/.test(e)).filter(e => !/permission-denied|404|403|Failed to load resource/.test(e));
  check('CZ no unexpected page errors', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [A, B, A2]) await p.close();
  await srvA.close(); await srvB.close(); await srvA2.close(); await be.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

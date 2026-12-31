// 教練指派課表：接本機的後端（server/dev.mjs，資料庫是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的。
const path = require('path');
const { open, sleep } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_assign');   // 跑全部的時候 run.mjs 給好網頁和截圖的位置；單獨跑就自己整理一份
const PORT = +(process.env.CF_PORT || 9654), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PRE = `(() => { if (location.protocol !== 'http:') return; })();`;
let admin = null;   // 直接看資料庫裡的文件（開了後端才有）
const HELP = () => {
  window.__modal = async old => { await __t.until(() => __t.modal() && __t.modal() !== old); await __t.frames(); return __t.modal(); };   // 等（另一個）視窗打開、畫好
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };   // 正在跑的那一次可能已經拿過了：等它做完再真的跑一次（lib/env.js 同一個）
  /* 網頁自己也會同步（改過東西的兩秒後、每五分鐘），順便就把教練指派的收走了。教練指派之前先 __hold(true)，
     要看信箱裡有什麼、要自己叫它收（數得到收了幾份）都做完，再 __hold(false) 放開，那時候會真的同步一次 */
  const sync0 = cloudSync; window.cloudSync = () => (window.__held ? Promise.resolve() : sync0());
  window.__hold = async on => { window.__held = on; while (cloud.busy) await cloud.busy; if (!on) await window.__sync(); };
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('測試登入沒有成功：' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };   // 後端的測試登入；登入完照開網頁時的做法重新問一次「我是誰」
  window.__denied = async fn => { try { await fn(); return 'allowed'; } catch (e) { return e.code || String(e); } };
  window.__warns = []; const w0 = console.warn; console.warn = (...a) => { window.__warns.push(a.map(String).join(' ')); return w0.apply(console, a); };
  window.__import = async raw => { const v = validatePlan(raw); if (v.errors.length) throw new Error(v.errors.join('；')); return (await commitPlanImport(v)).id; };
  window.__plans = () => [...S.plans.values()].map(p => ({ id: p.id, title: p.title, from: p.from || null, sess: p.sessions.map(se => [se.id, se.title, se.day, se.items.map(i => [i.exerciseId, i.sets, i.reps])]) }));
  window.__sched = () => Object.fromEntries([...S.schedule].map(([d, e]) => [d, [(S.plans.get(e.planId) || {}).title, e.sessionId]]));
};
// 從今天起（含今天之後 from 天）第一個星期幾（0 = 星期日）
const nextDow = (dow, from = 1) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + from); while (d.getDay() !== dow) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
(async () => {
  const be = await backend(PORT); admin = be.admin;
  const srv = [await front(SITE, be.url), await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'asC', { pre: PRE, plans: 0 });      // 王教練
  const St = await open(srv[1].url + '/', 'asS', { pre: PRE, plans: 0 });     // 學生阿寶
  const St2 = await open(srv[2].url + '/', 'asS2', { pre: PRE, plans: 0 });   // 阿寶的第二台裝置
  for (const p of [C, St, St2]) { await p.ev(HELP); await p.ev(() => __settle()); }
  const SAT = nextDow(6), WED = nextDow(3), TODAY = await C.ev(() => ymd()), YEST = await C.ev(() => ymd(addDays(new Date(), -1)));
  const WEEK = await C.ev(() => ymd(mondayOf(new Date())));

  // ---------- 準備：教練、學生、教室、教練的兩份課表 ----------
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練'));
  await St.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  const uidC = await C.ev(() => cloud.user.uid), uidS = await St.ev(() => cloud.user.uid);
  const ROOM = { id: 'r1', name: '週六班', coach: uidC, coachName: '王教練', open: false, invited: [], members: [uidS] };
  // 照真正的流程：教練開教室、邀請，學生自己加入（規則不讓教練直接把人放進去）
  await C.ev(async r => { const { doc, setDoc } = cloud.fb; const { id, ...data } = r; await setDoc(doc(cloud.db, 'rooms', id), { ...data, invited: ['bao@example.com'], members: [] }); }, ROOM);
  await St.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('bao@example.com') }); });
  const P1 = { schema: 'workout-plan/v1', title: '週六班：下肢和上肢', weekOf: WEEK, notes: '慢慢做',
    exercises: [{ id: 'as-chair-squat', name: '椅子深蹲（教練版）', bodyParts: ['大腿前側', '臀部'], description: '坐到椅子再站起來', cues: ['膝蓋對腳尖', '站起來吐氣'] }, { id: 'as-band-row', name: '彈力帶划船（教練版）', bodyParts: ['上背'], cues: ['肩膀放鬆'] }],
    sessions: [{ title: 'A 下肢', day: 'sat', items: [{ exerciseId: 'as-chair-squat', sets: 3, reps: 10, restSec: 60 }] }, { title: 'B 上肢', day: 'wed', items: [{ exerciseId: 'as-band-row', sets: 2, reps: 12, restSec: 45 }] }] };
  const P2 = { schema: 'workout-plan/v1', title: '每天伸展', weekOf: WEEK, exercises: [{ id: 'as-calf-stretch', name: '小腿伸展（教練版）', bodyParts: ['小腿'] }], sessions: [{ title: '伸展', items: [{ exerciseId: 'as-calf-stretch', sets: 2, durationSec: 30, restSec: 15 }] }] };
  const idP1 = await C.ev(raw => __import(raw), P1); await sleep(30);   // 真的要隔一點時間：課表照匯入的時間排，兩份不能同一毫秒
  const idP2 = await C.ev(raw => __import(raw), P2);
  await C.ev(() => __settle());
  const pre = await St.ev(() => ({ member: cloud.member, sync: cloud.sync, plans: S.plans.size, active: S.settings.activePlanId, sched: S.schedule.size }));
  check('S0 setup: the student is on the list and syncing, with no plans yet', pre.member && pre.sync && pre.plans === 0, pre);

  // ---------- A1 指派的視窗 ----------
  await C.ev(async (r, u) => { await __t.go('#/plans'); openRoomAssign(r, [{ uid: u, name: '阿寶' }, { uid: 'ghost', name: '阿明' }], [u]); await __modal(); }, ROOM, uidS);
  let m = await C.ev(() => { const el = __t.modal(), sel = el.querySelector('select'); return { title: el.querySelector('h2').textContent, opts: [...sel.options].map(o => o.textContent), labels: [...el.querySelectorAll('.field > label, .label')].filter(x => x.offsetParent !== null).map(x => x.textContent),
    who: [...el.querySelectorAll('.asg-who label')].map(l => [l.textContent, l.querySelector('input').checked]), seg: !!el.querySelector('.seg') && el.querySelector('.seg').offsetParent !== null, date: el.querySelector('input[type=date]').value, list: el.querySelector('.modal-body .stack .stack').textContent, foot: [...el.querySelectorAll('.modal-foot button')].map(b => b.textContent), text: el.querySelector('.modal-body').textContent }; });
  check('A1 the "assign a plan" window: my plans newest first, the students with the chosen one ticked, an empty date, nothing scheduled yet, and 取消 / 指派', m.title === '指派課表' && m.opts.join('|') === '每天伸展|週六班：下肢和上肢' && JSON.stringify(m.who) === '[["阿寶",true],["阿明",false]]' && !m.seg && m.date === '' && m.list === '要排的日子還沒有。' && m.foot.join('|') === '取消|指派' && m.labels.join('|') === '課表|給誰|哪一天|要排的日子', m);
  // 換成有兩次訓練的那一份：多一列「哪一次訓練」；選星期六自動換到星期六那一次；排進去之後換到還沒排的那一次、日期清掉
  m = await C.ev(async (id, sat, wed) => { const el = __t.modal(), sel = el.querySelector('select'), date = el.querySelector('input[type=date]'); sel.value = 'm:' + id; sel.dispatchEvent(new Event('change')); await __t.frames();
    const seg0 = [...el.querySelectorAll('.seg button')].map(b => [b.textContent, b.classList.contains('on')]);
    const on = () => [...el.querySelectorAll('.seg button')].map(b => b.classList.contains('on')).join();
    const pick = async v => { date.value = v; date.dispatchEvent(new Event('change')); await __t.frames(); };
    await pick(wed); const auto1 = on(); await pick(sat); const auto2 = on();                       // 還沒手動選過：照星期幾自動換
    [...el.querySelectorAll('.seg button')][1].click(); await __t.frames(); await pick(wed); await pick(sat); const manual = on();   // 手動選過之後，換日期不再自動換
    [...el.querySelectorAll('.seg button')][0].click(); await __t.frames();
    await __t.click('排進去', el);
    return { seg0, auto1, auto2, manual, rows: [...el.querySelectorAll('.assign-row')].map(r => r.querySelector('.grow').textContent), segAfter: [...el.querySelectorAll('.seg button')].map(b => b.classList.contains('on')), date: date.value, labels: [...el.querySelectorAll('.field > label, .label')].filter(x => x.offsetParent !== null).map(x => x.textContent) }; }, idP1, SAT, WED);
  const satLabel = await C.ev(d => fmtDate(d), SAT), wedLabel = await C.ev(d => fmtDate(d), WED);
  check('A2 a plan with two sessions shows "which session"; a chosen date goes into the list with its session, then the next unscheduled session is selected and the date is cleared', JSON.stringify(m.seg0) === '[["A 下肢",true],["B 上肢",false]]' && m.auto1 === 'false,true' && m.auto2 === 'true,false' && m.manual === 'false,true' && m.rows.length === 1 && m.rows[0] === `${satLabel}　A 下肢` && m.segAfter.join() === 'false,true' && m.date === '' && m.labels.join('|') === '課表|給誰|哪一天|哪一次訓練|要排的日子', m);
  await C.shot(path.join(OUT, 'roomassign-1728.png'));
  await C.size(390, 844); await C.ev(() => __t.frames());
  const narrow = await C.ev(() => { const el = __t.modal(), b = el.querySelector('.modal-body'); return { page: __t.overflow(), body: b.scrollWidth - b.clientWidth, modal: el.scrollWidth - el.clientWidth, right: Math.round(el.getBoundingClientRect().right), row: Math.round(el.querySelector('.asg-date').getBoundingClientRect().height) }; });
  await C.shot(path.join(OUT, 'roomassign-390.png'));
  check('A3 at 390 px wide the window does not overflow sideways and the date stays on one row with its button', narrow.page === 0 && narrow.body === 0 && narrow.modal === 0 && narrow.right <= 390 && narrow.row < 70, narrow);
  await C.size(1728, 1000);
  // 沒有勾人：不能指派
  let r = await C.ev(async () => { const el = __t.modal(), ck = el.querySelector('.asg-who input'); ck.click(); await __t.click('指派', el); const a = { open: !!__t.modal(), toast: __t.lastToast() }; ck.click(); return a; });
  check('A4 with nobody ticked it does not assign and says so', r.open && r.toast === '請選要給誰', r);
  // 星期三選了但沒按「排進去」，直接按指派：一起算進去
  await St.ev(() => __hold(true));
  r = await C.ev(async wed => { const el = __t.modal(), date = el.querySelector('input[type=date]'); date.value = wed; date.dispatchEvent(new Event('change')); await __t.frames(); await __t.click('指派', el); await __t.until(() => !__t.modal(), 10000); await __t.frames(); return { open: !!__t.modal(), toast: __t.lastToast() }; }, WED);
  let inbox = await admin(`users/${uidS}/inbox`);
  const f = inbox[0] ? inbox[0].data : {}, body = f.d ? JSON.parse(f.d) : {};
  check('A5 pressing 指派 closes the window, says how many people, and puts one item in the student\'s inbox: who sent it, which room, the plan and both dates with their sessions (a date picked but not yet added counts too)', !r.open && /^已指派給 阿寶，排在 \d+\/\d+、\d+\/\d+$/.test(r.toast) && inbox.length === 1 && Object.keys(f).sort().join() === '_s,_u,d,from,fromName,room' && f.from === uidC && f.fromName === '王教練' && f.room === 'r1' && body.plan.title === P1.title && body.plan.sessions.length === 2 && body.plan.exercises.length === 2 && JSON.stringify(body.days) === JSON.stringify([[SAT, 0], [WED, 1]].sort((a, b) => a[0].localeCompare(b[0]))), { r, n: inbox.length, keys: Object.keys(f), days: body.days });

  // ---------- B 學生收到 ----------
  r = await St.ev(async () => { await __t.go('#/plans'); const before = S.settings.activePlanId; const n = await cloudInbox(); await __t.quiet();
    return { n, plans: __plans(), sched: __sched(), toast: __t.lastToast(), ex: ['as-chair-squat', 'as-band-row'].map(id => { const e = S.exercises.get(id); return e ? [e.name, e.cues, e.description] : null; }), active: [before, S.settings.activePlanId], hash: location.hash,
      badge: [...document.querySelectorAll('.plan-row .badge')].map(b => [b.textContent, b.className]) }; });
  inbox = await admin(`users/${uidS}/inbox`);
  const got = r.plans[0] || {};
  check('B1 the student\'s page takes the plan in: its sessions and exercises (with the coach\'s cues), marked as assigned by the coach, the inbox item removed, and a message saying who assigned what', r.n === 1 && r.plans.length === 1 && got.title === P1.title && got.from && got.from.name === '王教練' && got.from.uid === uidC && got.from.room === 'r1' && got.sess.length === 2 && got.sess[0][3][0].join() === 'as-chair-squat,3,10' && r.ex[0] && r.ex[0][0] === '椅子深蹲（教練版）' && r.ex[0][1].length === 2 && r.ex[1] && inbox.length === 0 && r.toast === `王教練指派了課表「${P1.title}」`, r);
  check('B2 both dates are on the student\'s schedule with the right session each', JSON.stringify(r.sched[SAT]) === JSON.stringify([P1.title, got.sess[0][0]]) && JSON.stringify(r.sched[WED]) === JSON.stringify([P1.title, got.sess[1][0]]) && Object.keys(r.sched).length === 2, r.sched);
  check('B3 the plans page was redrawn in place and shows the "assigned by" mark; the person stays on the page they were on', r.hash === '#/plans' && r.badge.some(b => b[0] === '王教練指派' && /badge blue/.test(b[1])), { hash: r.hash, badge: r.badge });
  const head = await St.ev(async id => { await __t.go('#/plan/' + id); return [...document.querySelectorAll('.page-head .badge')].map(b => b.textContent); }, got.id);
  check('B4 the plan\'s own page shows the same mark under its title', head.join('|') === '王教練指派', head);
  await St.ev(() => __hold(false));
  const cloudPlans = await admin(`users/${uidS}/plans`);
  check('B5 the received plan is saved to the student\'s own cloud records like any other plan', cloudPlans.length === 1 && JSON.parse(cloudPlans[0].data.d).from.name === '王教練', cloudPlans.length);

  // ---------- C 再收一次、同時叫兩次 ----------
  await St.ev(() => __hold(true));
  await C.ev(async (r, u, id) => { await cloudAssign(r, [u], S.plans.get(id), []); }, ROOM, uidS, idP2);
  r = await St.ev(async () => { const t0 = __toasts.length; const [a, b] = await Promise.all([cloudInbox(), cloudInbox()]); const c = await cloudInbox(); await __t.quiet(); return { a, b, c, plans: __plans().map(p => p.title).sort(), toasts: __toasts.slice(t0), sched: Object.keys(__sched()).length }; });
  check('C1 calling the inbox twice at once takes the plan in once (one new plan, one message); calling it again finds nothing; a plan sent without dates schedules nothing', r.a === 1 && r.b === 1 && r.c === 0 && r.plans.length === 2 && r.toasts.length === 1 && r.toasts[0] === `王教練指派了課表「${P2.title}」` && r.sched === 2, r);

  // ---------- D 教練改了課表再指派：換掉原本那一份 ----------
  await C.ev(async (r, u, id) => { const p = S.plans.get(id); p.sessions[0].items[0].sets = 4; p.sessions[0].items[0].reps = 8; p.notes = '這週多一組'; await persist('plans', p); const e = S.exercises.get('as-chair-squat'); e.cues = ['膝蓋對腳尖', '站起來吐氣', '手可以扶桌子']; await persist('exercises', e); await cloudAssign(r, [u], p, []); }, ROOM, uidS, idP1);
  r = await St.ev(async () => { const n = await cloudInbox(); await __t.quiet(); return { n, plans: __plans(), sched: __sched(), cues: S.exercises.get('as-chair-squat').cues.length }; });
  const again = r.plans.find(p => p.title === P1.title) || {};
  check('D1 assigning the edited plan again replaces the student\'s copy (same plan, new numbers; the cues the student already has are not replaced by the coach\'s) instead of adding a second one, and the days already scheduled stay', r.n === 1 && r.plans.length === 2 && again.id === got.id && again.sess[0][3][0].join() === 'as-chair-squat,4,8' && r.cues === 2 && JSON.stringify(r.sched[SAT]) === JSON.stringify([P1.title, again.sess[0][0]]) && !!r.sched[WED], r);

  // ---------- E 格式不對的、過去的日子、已經做完的日子 ----------
  await C.ev(async (r, u) => { const { collection, doc, setDoc, serverTimestamp } = cloud.fb; const put = d => setDoc(doc(collection(cloud.db, 'users', u, 'inbox')), { from: cloud.user.uid, fromName: '王教練', room: r.id, d, _u: Date.now(), _s: serverTimestamp() });
    await put('這不是 JSON'); await put(JSON.stringify({ plan: { schema: 'workout-plan/v1', title: '壞掉的', weekOf: '2026-12-07', sessions: [] }, days: [] })); await put(JSON.stringify({ nothing: true })); }, ROOM, uidS);
  r = await St.ev(async () => { const w0 = __warns.length, t0 = __toasts.length; const n = await cloudInbox(); return { n, plans: S.plans.size, warns: __warns.length - w0, toasts: __toasts.length - t0 }; });
  inbox = await admin(`users/${uidS}/inbox`);
  check('E1 items that are not a valid plan are thrown away (noted in the console) so they do not come back every time; nothing is added and nothing is announced', r.n === 0 && r.plans === 2 && r.warns === 3 && r.toasts === 0 && inbox.length === 0, { r, left: inbox.length });
  await St.ev(async (today, id) => { const p = S.plans.get(id); await addPastLog(p, p.sessions[0], today); }, TODAY, got.id);
  await C.ev(async (r, u, id, days) => { await cloudAssign(r, [u], S.plans.get(id), days); }, ROOM, uidS, idP2, [[YEST, 0], [TODAY, 0], [SAT, 0], ['2026-13-45', 0], [WED, 7]]);
  r = await St.ev(async () => { const n = await cloudInbox(); return { n, sched: __sched() }; });
  check('E2 dates: a day in the past and a day already trained are left alone, a date or session that does not exist is ignored, and the coach\'s date replaces what was scheduled that day', r.n === 1 && !r.sched[YEST] && !r.sched[TODAY] && r.sched[SAT][0] === P2.title && r.sched[WED][0] === P1.title && Object.keys(r.sched).length === 2, r);
  const act = await St.ev(() => S.settings.activePlanId);
  check('E3 after all of this the plan the person had as "current" is still the same one', act === r0Active(pre, got), { act, first: got.id });

  // ---------- D2 「幫某一天選課表」：有學生的教練分成「排給自己」「排給學生」 ----------
  await St.ev(() => __hold(false));
  const schedC = await C.ev(async () => { await cloudPeople(); await __settle(); return __sched(); });   // 教室是直接寫進雲端的，重讀一次名單
  r = await C.ev(async on => { await __t.go('#/plans/for/' + on); const row = [...document.querySelectorAll('#main .plan-row')].find(x => /週六班/.test(x.textContent));
    const btns = [...row.querySelectorAll('.btn')].map(b => b.textContent), link = row.querySelector('a[href^="#/plan/"]'); await __t.click('排給學生', row); const el = await __modal();
    const on2 = [...el.querySelectorAll('.seg button')].find(b => b.classList.contains('on'));
    return { btns, link: !!link, title: el.querySelector('h2').textContent, plan: el.querySelector('select').selectedOptions[0].textContent, date: el.querySelector('input[type=date]').value, sess: on2 && on2.textContent, who: [...el.querySelectorAll('.asg-who label')].map(l => l.textContent) }; }, WED);
  check('D2 choosing a plan for a day as a coach: each plan has 排給自己 and 排給學生 (its title opens it); 排給學生 opens the assign window with that plan, that day and the session of that weekday already filled in',
    r.btns.join('|') === '排給自己|排給學生' && r.link && r.title === '指派課表' && r.plan === P1.title && r.date === WED && r.sess === 'B 上肢' && r.who.length === 1, r);
  await St.ev(() => __hold(true));
  r = await C.ev(async () => { const el = __t.modal(); const ck = el.querySelector('.asg-who input'); if (!ck.checked) ck.click(); await __t.click('指派', el); await __t.until(() => !__t.modal(), 10000); await __t.frames(); return { toast: __t.lastToast(), sched: __sched() }; });
  inbox = await admin(`users/${uidS}/inbox`);
  const dayBody = inbox[0] ? JSON.parse(inbox[0].data.d) : {};
  check('D3 pressing 指派 sends that one day to the student and leaves the coach\'s own days alone', inbox.length === 1 && JSON.stringify(dayBody.days) === JSON.stringify([[WED, 1]]) && /^已指派給 .+，排在 \d+\/\d+$/.test(r.toast) && JSON.stringify(r.sched) === JSON.stringify(schedC), { days: dayBody.days, r });
  await St.ev(async () => { await cloudInbox(); await __t.quiet(); });
  r = await C.ev(async (on, id) => { const see = () => ({ day: [...document.querySelectorAll('#main .plan-row')][0] && [...[...document.querySelectorAll('#main .plan-row')][0].querySelectorAll('.btn')].map(b => b.textContent).join('|'), one: [...document.querySelectorAll('#main .btn')].some(b => b.textContent === '指派給學生') });
    const out = [], rooms = cloud.rooms;
    for (const [k, hash] of [['day', '#/plans/for/' + on], ['one', '#/plan/' + id]]) { cloud.rooms = []; await __t.go('#/plans'); await __t.go(hash); const before = see()[k]; cloud.rooms = rooms; cloudPaint(); await __t.quiet(); out.push([before, see()[k]]);
      const kid = document.querySelector('#main').firstElementChild; cloudPaint(); await __t.quiet(); out.push(kid === document.querySelector('#main').firstElementChild); }
    return out; }, WED, idP1);
  check('D4 opening one of these pages before the class list has arrived shows the page without the coach buttons; once the list is there the page is redrawn (once) and has them', JSON.stringify(r) === JSON.stringify([['排到這一天|查看', '排給自己|排給學生'], true, [false, true], true]), r);

  // ---------- F 訓練進行中、編輯課表時先不收 ----------
  await C.ev(async (r, u, id) => { await cloudAssign(r, [u], S.plans.get(id), []); }, ROOM, uidS, idP2);
  r = await St.ev(async id => { await __t.go(`#/plan/${id}/edit`); const a = await cloudInbox(); await __t.go('#/plans'); document.body.classList.add('in-train'); const b = await cloudInbox(); document.body.classList.remove('in-train'); const c = await cloudInbox(); return { a, b, c }; }, got.id);
  check('F1 while editing a plan or in the middle of a training nothing is taken in; it arrives afterwards', r.a === 0 && r.b === 0 && r.c === 1, r);
  // 有視窗開著：收進來但不重畫
  await C.ev(async (r, u, id) => { const p = S.plans.get(id); p.notes = '再改一次'; await persist('plans', p); await cloudAssign(r, [u], p, []); }, ROOM, uidS, idP2);
  r = await St.ev(async () => { await __t.go('#/plans'); const mm = openModal({ title: '測試', body: h('p', null, '開著') }); const row = document.querySelector('.plan-row'); row.dataset.keep = '1'; const n = await cloudInbox(); await __t.quiet(); const kept = !!document.querySelector('.plan-row[data-keep]'); mm.close(); return { n, kept }; });
  check('F2 with a window open the plan is still taken in but the page behind is not redrawn', r.n === 1 && r.kept, r);

  // ---------- G 規則：不是教練、不是這個教室的學生 ----------
  const d1 = await St.ev((r, u) => __denied(() => cloudAssign(r, [u], [...S.plans.values()][0], [])), ROOM, uidC);
  const d2 = await C.ev((r, id) => __denied(() => cloudAssign(r, ['somebody-else'], S.plans.get(id), [])), ROOM, idP2);
  const d3 = await C.ev(u => __denied(async () => { const { collection, getDocs } = cloud.fb; await getDocs(collection(cloud.db, 'users', u, 'inbox')); }), uidS);
  check('G1 with strict rules: a student cannot assign to the coach, the coach cannot assign to someone who has not joined the room, and the coach cannot list a student\'s whole inbox', d1 === 'permission-denied' && d2 === 'permission-denied' && d3 === 'permission-denied', { d1, d2, d3 });
  r = await C.ev(async (rm, id) => { openRoomAssign(rm, [{ uid: 'somebody-else', name: '外人' }], ['somebody-else']); const el = await __modal(); await __t.click('指派', el); await __t.until(() => __t.modal() !== el); await __t.click('照樣指派', __t.modal()); await __t.until(() => /沒有指派成功/.test(__t.lastToast()), 6000); await __t.frames(); const a = { open: !!__t.modal(), toast: __t.lastToast(), dis: __t.find('指派', el).disabled }; __t.modal().querySelector('.modal-x').click(); return a; }, ROOM, idP2);
  check('G2 when the cloud refuses, the window stays open with an error and the button works again', r.open && /^沒有指派成功/.test(r.toast) && !r.dis, r);
  r = await C.ev(async rm => { const t0 = __toasts.length; openRoomAssign(rm, [], []); await __t.until(() => __toasts.length > t0); await __t.frames(); return { open: !!__t.modal(), toast: __toasts.slice(t0) }; }, ROOM);
  check('G3 a room with no students yet: no window, just a message', !r.open && r.toast.join() === '這個教室還沒有學生', r);

  // ---------- H 同一個帳號的兩台裝置同時收到：只會是同一份 ----------
  await St.ev(() => __hold(false));
  await St2.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  const P3 = { ...P2, title: '第三份：平衡', exercises: [{ id: 'as-one-leg', name: '單腳站（教練版）', bodyParts: ['平衡'] }], sessions: [{ title: '平衡', day: 'sat', items: [{ exerciseId: 'as-one-leg', sets: 3, durationSec: 20, restSec: 20 }] }] };
  const idP3 = await C.ev(raw => __import(raw), P3);
  const two0 = await St2.ev(() => ({ sync: cloud.sync, plans: S.plans.size }));
  for (const p of [St, St2]) await p.ev(() => __hold(true));
  await C.ev(async (r, u, id, sat) => { await cloudAssign(r, [u], S.plans.get(id), [[sat, 0]]); }, ROOM, uidS, idP3, SAT);
  const [h1, h2] = await Promise.all([St.ev(() => cloudInbox()), St2.ev(() => cloudInbox())]);
  for (const p of [St, St2]) await p.ev(() => __hold(false));
  for (const p of [St, St2]) await p.ev(async () => { await __sync(); });
  const a = await St.ev(t => ({ ids: __plans().filter(p => p.title === t).map(p => p.id), n: S.plans.size, sched: __sched() }), P3.title), b = await St2.ev(t => ({ ids: __plans().filter(p => p.title === t).map(p => p.id), n: S.plans.size, sched: __sched() }), P3.title);
  const inCloud = (await admin(`users/${uidS}/plans`)).filter(d => JSON.parse(d.data.d).title === P3.title);
  check('H1 two devices of the same account taking the same item in at the same moment end up with one and the same plan (not two copies), on both devices and in the cloud', two0.sync && h1 + h2 >= 1 && a.ids.length === 1 && b.ids.length === 1 && a.ids[0] === b.ids[0] && /^plan_as_/.test(a.ids[0]) && inCloud.length === 1 && a.n === b.n && a.sched[SAT][0] === P3.title && b.sched[SAT][0] === P3.title, { h1, h2, a, b, inCloud: inCloud.length, two0 });

  const errs = [...C.errs, ...St.errs, ...St2.errs].filter(e => !/permission|沒有指派成功|403|Failed to load resource/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, St, St2]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });
// 「目前的課表」：一開始沒有的話，第一份收進來的會變成目前的，之後不該再被換掉
function r0Active(pre, first) { return pre.active || first.id; }

// 教練再派一次學生做過的課表、看學生今天排了什麼（D55）：接本機的後端（暫存的資料庫），帳號和資料都是假的；瀏覽器是靜音的。
// 阿寶自己有一份課表，昨天做了第 2 次、今天排了第 1 次。王教練在教室頁看到阿寶「今天：第 1 次」；
// 在紀錄頁阿寶昨天那一天按「再派一次」，視窗預選阿寶的那一份和第 2 次、只給阿寶；排到下週三、指派。
// 阿寶同步之後課表還是一份，下週三排上第 2 次。今天的拿掉以後，教練看到「今天沒有排課表」「下次 …」。
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_reassign');
const PORT = +(process.env.CF_PORT || 9701), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const HELP = () => {
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };   // 正在跑的那一次可能已經拿過了：等它做完再真的跑一次（lib/env.js 同一個）
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('login ' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };
  window.__toasts = window.__toasts || []; const t0 = window.toast; window.toast = (msg, ...a) => { window.__toasts.push(String(msg)); return t0(msg, ...a); };
  window.__day = async (who, date) => {
    Object.assign(statsState, { who, tab: 'today', unit: 'ex', last: 'today', sub: date, day: date, pick: 0, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false });
    if (location.hash !== '#/stats') await __t.go('#/stats'); else refresh();
    await __t.frames(3); await __t.quiet();
  };
  window.__cards = () => [...document.querySelectorAll('#main div.fam-card')].map(c => [c.querySelector('.fam-top strong').textContent, c.querySelector('.fam-plan') ? [...c.querySelector('.fam-plan').children].map(x => x.textContent) : null]);
};
const nextDow = (dow, from = 1) => { const d = new Date(); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() + from); while (d.getDay() !== dow) d.setDate(d.getDate() + 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
(async () => {
  const be = await backend(PORT);
  const srv = [await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'raC', { plans: 0, w: 1280, h: 900 });   // 王教練
  const S = await open(srv[1].url + '/', 'raS', { plans: 0, w: 1280, h: 900 });   // 阿寶
  for (const p of [C, S]) { await p.ev(HELP); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練'));
  await S.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  const uidS = await S.ev(() => cloud.user.uid);
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '王教練', open: false, invited: ['bao@example.com'], members: [] }); });
  await S.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('bao@example.com') }); });
  const WED = nextDow(3, 2), YEST = await C.ev(() => ymd(addDays(new Date(), -1))), TODAY = await C.ev(() => ymd());
  // 教練自己的一份課表（視窗裡「我的課表」）
  await C.ev(async () => {
    const at = nowISO(), e = { id: 'ra-c-sq', name: '椅子深蹲', bodyParts: ['大腿前側'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at }; S.exercises.set(e.id, e); await persist('exercises', e);
    const plan = { id: 'ra-cplan', title: '教練的課', weekOf: ymd(mondayOf(new Date())), importedAt: at, sessions: [{ id: 'c1', title: '陪練', day: null, items: [{ exerciseId: 'ra-c-sq', sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' }] }] };
    S.plans.set(plan.id, plan); await persist('plans', plan); await __sync();
  });
  // 阿寶自己的課表：昨天做了第 2 次，今天排了第 1 次
  await S.ev(async (YEST, TODAY) => {
    const at = nowISO(), mk = (id, name) => ({ id, name, bodyParts: ['大腿前側'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at });
    for (const e of [mk('ra-sq', '負重椅上坐站'), mk('ra-row', '坐姿划船')]) { S.exercises.set(e.id, e); await persist('exercises', e); }
    const it = exerciseId => ({ exerciseId, sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: 5, restSec: 60, note: '' });
    const plan = { id: 'ra-plan', title: '高齡居家負重', weekOf: ymd(mondayOf(new Date())), importedAt: at, sessions: [{ id: 's1', title: '第 1 次：下肢', day: null, items: [it('ra-sq')] }, { id: 's2', title: '第 2 次：上肢', day: null, items: [it('ra-row')] }] };
    S.plans.set(plan.id, plan); await persist('plans', plan);
    await addPastLog(plan, plan.sessions[1], YEST);
    await assignTraining(TODAY, plan, plan.sessions[0]);
    await __sync();
  }, YEST, TODAY);
  for (const p of [C, S]) await p.ev(async () => { await cloudPeople(); await __settle(); });

  // ---------- R1 教室頁：阿寶今天排了什麼 ----------
  let r = await C.ev(async () => { await __t.go('#/rooms/r1'); await __t.until(() => document.querySelector('#main .fam-plan'), 15000); await __t.frames(2); return __cards(); });
  check('R1 the room page shows 阿寶\'s plan for today on his card', JSON.stringify(r) === JSON.stringify([['阿寶', ['今天：第 1 次：下肢', '高齡居家負重']]]), r);
  await C.shot(`${OUT}/room-today.png`);

  // ---------- R2 紀錄頁昨天：「再派一次」在最前面，跟「幫阿寶記訓練」一樣寬 ----------
  r = await C.ev(async (u, d) => { await openPerson(u); await __day(u, d); const row = document.querySelector('#main .cl-row'); const bs = row ? [...row.querySelectorAll('button')] : [];
    return { btns: bs.map(b => [b.textContent, b.classList.contains('btn-primary')]), w: bs.map(b => Math.round(b.getBoundingClientRect().width)) }; }, uidS, YEST);
  check('R2 on 阿寶\'s day: 再派一次 first (primary), then 幫阿寶記訓練, same width', r.btns.length >= 2 && r.btns[0][0] === '再派一次' && r.btns[0][1] && r.btns[1][0] === '幫阿寶記訓練' && !r.btns[1][1] && r.w[0] === r.w[1], r);
  r = await C.ev(async () => { await __t.click('再派一次'); await __t.until(() => __t.modal() && __t.modal().querySelector('select'), 15000); await __t.frames(2); const m = __t.modal(), sel = m.querySelector('select');
    return { title: m.querySelector('h2').textContent, groups: [...sel.querySelectorAll('optgroup')].map(g => [g.label, [...g.children].map(o => o.textContent)]), val: sel.value, picked: sel.selectedOptions[0].textContent,
      who: [...m.querySelectorAll('.asg-who label')].map(l => [l.textContent, l.querySelector('input').checked, l.querySelector('input').disabled]), seg: [...m.querySelectorAll('.seg button')].map(b => [b.textContent, b.classList.contains('on')]) }; });
  const yLabel = await C.ev(d => fmtDate(d), YEST);
  check('R3 the window: 阿寶\'s plans then mine, his plan and session 2 picked, only 阿寶 (ticked, fixed)', r.title === '指派課表' && JSON.stringify(r.groups) === JSON.stringify([['阿寶的課表', [`高齡居家負重（${yLabel} 做過）`]], ['我的課表', ['教練的課']]])
    && r.val === 'o:ra-plan' && JSON.stringify(r.who) === '[["阿寶",true,true]]' && JSON.stringify(r.seg) === '[["第 1 次：下肢",false],["第 2 次：上肢",true]]', r);
  r = await C.ev(async () => { await __t.click('指派', __t.modal()); await __t.frames(2); return { toast: __toasts[__toasts.length - 1], open: !!__t.modal() }; });
  check('R4 no day picked: asks for a date and stays open', r.toast === '請選一個日期' && r.open, r);
  await C.shot(`${OUT}/assign.png`);
  r = await C.ev(async wed => { const m = __t.modal(), date = m.querySelector('input[type=date]'); date.value = wed; date.dispatchEvent(new Event('change')); await __t.click('排進去', m); await __t.frames(2);
    await __t.click('指派', m); await __t.until(() => !__t.modal(), 15000); await __t.quiet(); return __toasts[__toasts.length - 1]; }, WED);
  check('R5 assigned to 阿寶', /^已指派給 阿寶，排在 \d+\/\d+$/.test(r), r);
  r = await S.ev(async wed => { const n0 = S.plans.size; let got = await cloudInbox(); await __settle(); if (!got && S.schedule.has(wed)) got = 1; /* 自己同步的時候可能已經先收了 */ return { got, n0, n: S.plans.size, sched: Object.fromEntries([...S.schedule].map(([d, e]) => [d, e.planId + '/' + e.sessionId])), toast: __toasts[__toasts.length - 1], from: S.plans.get('ra-plan').from || null }; }, WED);
  check('R6 阿寶 gets it: still one plan, next Wednesday now has session 2, today unchanged', r.got === 1 && r.n0 === 1 && r.n === 1 && r.sched[WED] === 'ra-plan/s2' && r.sched[TODAY] === 'ra-plan/s1' && r.toast === '王教練指派了課表「高齡居家負重」' && !r.from, r);

  // ---------- R7 今天的拿掉：教練看到「今天沒有排課表」「下次 …」 ----------
  await S.ev(async t => { S.schedule.delete(t); await saveSchedule(); await __sync(); }, TODAY);
  const wedLabel = await C.ev(d => fmtDate(d), WED);
  r = await C.ev(async () => { cloud.planPeek.clear(); await __t.go('#/rooms/r1'); await __t.until(() => document.querySelector('#main .fam-plan'), 15000); await __t.frames(2); return __cards(); });
  check('R7 nothing today: dashed 今天沒有排課表 with the next day', JSON.stringify(r) === JSON.stringify([['阿寶', ['今天沒有排課表', '下次 ' + wedLabel]]]) && await C.ev(() => document.querySelector('#main .fam-plan').classList.contains('none')), r);
  await C.shot(`${OUT}/room-none.png`);

  // ---------- R8 教室卡片的「指派課表」：預設還是我的課表，也列得出阿寶的 ----------
  r = await C.ev(async () => { const c = document.querySelector('#main div.fam-card'); await __t.click('指派課表', c); await __t.until(() => __t.modal() && __t.modal().querySelector('select'), 15000); await __t.frames(2); const m = __t.modal(), sel = m.querySelector('select');
    const out = { val: sel.value, groups: [...sel.querySelectorAll('optgroup')].map(g => g.label), who: [...m.querySelectorAll('.asg-who label')].map(l => [l.textContent, l.querySelector('input').checked, l.querySelector('input').disabled]) };
    sel.value = 'o:ra-plan'; sel.dispatchEvent(new Event('change')); await __t.frames(2); out.who2 = [...m.querySelectorAll('.asg-who label')].map(l => [l.textContent, l.querySelector('input').disabled]); m.querySelector('.modal-x, [aria-label="關閉"]') ? m.querySelector('.modal-x, [aria-label="關閉"]').click() : modalStack[modalStack.length - 1].close(); await __t.frames(2); return out; });
  check('R8 the card\'s 指派課表: my plan first, 阿寶\'s listed too; picking his locks it to him', r.val === 'm:ra-cplan' && r.groups.join('|') === '阿寶的課表|我的課表' && JSON.stringify(r.who) === '[["阿寶",true,false]]' && JSON.stringify(r.who2) === '[["阿寶",true]]', r);

  // ---------- R9 教練自己排的課表（只有一次、預設叫「訓練」）：學生首頁的大字是課表的名稱，旁邊寫是誰指派的 ----------
  await C.ev(async u => {
    const plan = { id: 'ra-own', title: '阿寶今天在家練', weekOf: ymd(mondayOf(new Date())), importedAt: nowISO(), sessions: [{ id: 's1', title: '訓練', day: '', items: [{ exerciseId: 'ra-c-sq', sets: 2, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' }] }] };
    S.plans.set(plan.id, plan); await persist('plans', plan); await cloudPeople(); await cloudAssign(cloud.rooms.find(x => x.coach === cloud.user.uid), [u], plan, [[ymd(), 0]]); await __settle();
  }, uidS);
  const home = () => S.ev(async () => { await __t.go('#/plans'); await __t.go('#/'); await __t.until(() => document.querySelector('#main .home-title')); await __t.frames(2);
    return { h1: document.querySelector('.home h1').textContent, meta: [...document.querySelector('.home-meta').childNodes].map(x => x.textContent) }; });
  await S.ev(async t => { await cloudInbox(); await __settle(); await __t.until(() => trainingOn(t), 8000); }, TODAY);
  r = await home();
  check('R9 a plan the coach put together by hand: the student\'s home shows the plan\'s name (not just 訓練) and who gave it', r.h1 === '阿寶今天在家練' && /^1 個動作，大約 \d+ 分鐘$/.test(r.meta[0]) && r.meta[1] === '王教練指派', r);
  await S.shot(`${OUT}/home-given.png`);
  r = await C.ev(async () => { cloud.planPeek.clear(); await __t.go('#/plans'); await __t.go('#/rooms/r1'); await __t.until(() => document.querySelector('#main .fam-plan b'), 15000); await __t.frames(2); return __cards(); });
  check('R10 the coach\'s card says that name once', JSON.stringify(r) === JSON.stringify([['阿寶', ['今天：阿寶今天在家練']]]), r);
  await S.ev(async t => { const p = trainingOn(t).plan; p.title = weekTitle(p.weekOf); await persist('plans', p); }, TODAY);
  r = await home();
  check('R11 the plan still has its ready-made name too: the heading stays 訓練', r.h1 === '訓練' && /這一週的課表・1 個動作，大約 \d+ 分鐘$/.test(r.meta[0]) && r.meta[1] === '王教練指派', r);

  const errs = [...C.errs, ...S.errs].filter(e => !/permission|Failed to load resource|404/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, S]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

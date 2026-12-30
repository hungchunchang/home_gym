// 教練的課表給了誰、排在哪幾天、學生那邊是不是舊的（第二十批）：接本機的後端（暫存的資料庫），帳號和資料都是假的；瀏覽器是靜音的。
// 新手測試第四十一輪：教練在課表多加一個動作，8 位有 6 位沒有再給學生，以為學生自己會看到；
// 3 位從自己的日曆做學生的新課表，結果排進自己的日曆，之後改的都是自己的。
// 王教練做一份兩次訓練的課表給陳美 → 陳美自己改一天 → 教練改數字、改名稱、刪掉一次，按「換成新的」，陳美的日子都還在；
// 教練從自己的日曆幫陳美新增課表：不會排進自己的日曆，編輯完直接指派。
const { open } = require('./lib/cdp.js'); const { backend, front, HELP } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_given');
const PORT = +(process.env.CF_PORT || 9731), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const MORE = () => {
  window.__toasts = []; const t0 = window.toast; window.toast = (msg, ...a) => { window.__toasts.push(String(msg)); return t0(msg, ...a); };
  const tx = el => el ? el.innerText.replace(/\s*\n\s*/g, ' ').trim() : null;
  // 課表那一頁：「學生」那一塊每一列的字、每一次訓練下面寫的、最上面那一顆
  window.__plan = () => { const c = document.querySelector('#main .gv-card'); return { card: c && !c.hidden ? [...c.querySelectorAll('.assign-row')].map(tx) : null, days: [...document.querySelectorAll('#main .day-row .plan-days')].map(tx), top: tx(document.querySelector('#main [data-asg]')) }; };
  window.__ed = () => { const l = [...document.querySelectorAll('#main .plan-days')].find(x => !x.closest('.sess-row')); return { line: l && !l.hidden ? tx(l) : null, when: [...document.querySelectorAll('#main .sess-when')].map(tx), done: [...document.querySelectorAll('#main a.btn-primary')].map(tx) }; };
  // 問「要不要換成新的」的視窗：標題、哪裡不一樣、日子（或好幾位）、按鈕；編輯頁最下面那一條
  window.__ask = () => { const m = __t.modal(), b = m && m.querySelector('.modal-body'); return m && { h2: tx(m.querySelector('h2')), diff: [...m.querySelectorAll('.gv-diff > div')].map(tx), body: tx(b), foot: [...m.querySelectorAll('.modal-foot button')].map(tx) }; };
  window.__bar = () => { const b = document.querySelector('#main .gv-bar'), r = b && b.getBoundingClientRect(), t = [...document.querySelectorAll('#toast-root .toast')].pop(); return !b || b.hidden ? null : { t: tx(b), seen: r.top >= 0 && r.bottom <= innerHeight + 1, clear: !t || t.getBoundingClientRect().bottom <= r.top + 1 }; };
  window.__see = async h => { if (location.hash === h) refresh(); else await __t.go(h); await __t.until(() => !givenBusy, 8000); await __t.frames(3); };   // 打開一頁，等學生的課表讀好
  window.__box = async (label, v) => { const b = [...document.querySelectorAll('#main input')].find(x => x.getAttribute('aria-label') === label); if (!b) throw new Error('沒有這一格：' + label); b.focus(); b.value = v; b.dispatchEvent(new Event('input', { bubbles: true })); b.dispatchEvent(new Event('change', { bubbles: true })); await __t.quiet(); };
  window.__stu = () => ({ plans: [...S.plans.values()].map(p => ({ id: p.id, title: p.title, from: p.from, sess: p.sessions.map(se => [se.title, se.items.map(i => [exName(i.exerciseId), i.sets, i.reps, i.weightKg])]) })), days: Object.fromEntries([...S.schedule].sort((x, y) => x[0].localeCompare(y[0])).map(([d, e]) => [d, (trainingOn(d) || { sess: { title: null } }).sess.title])) });
};
(async () => {
  const be = await backend(PORT), srv = [await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'gvC', { plans: 0, w: 1280, h: 900 }), St = await open(srv[1].url + '/', 'gvS', { plans: 0, w: 390, h: 800 });
  for (const p of [C, St]) { await p.ev(HELP); await p.ev(MORE); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練')); await St.ev(() => __signIn('s1', 'mei@example.com', '陳美'));
  const uidS = await St.ev(() => cloud.user.uid);
  const D = await C.ev(() => Object.fromEntries([0, 1, 2, 3, 4, 5, 6, 8].map(n => ['d' + n, ymd(addDays(new Date(), n))]))), L = await C.ev(o => Object.fromEntries(Object.entries(o).map(([k, d]) => [k, fmtDate(d)])), D);
  const take = () => St.ev(async () => { await __sync(); await cloudInbox(); await __sync(); return __stu(); });   // 陳美打開網站：收下教練給的
  const fresh = () => C.ev(async () => { for (const x of cloud.planPeek ? cloud.planPeek.values() : []) x.at = 0; await givenLoad(); });   // 教練那邊重讀學生的課表（平常一分鐘讀一次）

  // ---------- 準備：教練的課表（兩次訓練），還沒有學生 ----------
  const pid = await C.ev(async () => { const ex = [['a', '徒手深蹲'], ['b', '啞鈴肩推'], ['c', '棒式']].map(([id, name]) => ({ id, name }));
    const v = validatePlan(matchImportDefs({ schema: 'workout-plan/v1', title: '居家訓練', weekOf: ymd(mondayOf(new Date())), exercises: ex, sessions: [{ title: '第 1 次訓練', items: [{ exerciseId: 'a', sets: 3, reps: 10 }, { exerciseId: 'b', sets: 2, reps: 8 }] }, { title: '第 2 次訓練', items: [{ exerciseId: 'c', sets: 3, durationSec: 30 }] }] })); const p = await commitPlanImport(v); await __settle(); return p.id; });
  let r = await C.ev(async id => { const p = S.plans.get(id); await __see('#/plan/' + id); const a = __plan(); const m = openAddPlan({ date: null }); await __t.frames(); const who = !!m.el.querySelector('.who-f'); m.close(); return { n: p.sessions.length, a, who }; }, pid);
  check('G0 someone who coaches nobody sees none of this: no 學生 block on the plan page, no "for whom" in the add-plan window', r.n === 2 && r.a.card === null && r.a.top === null && !r.who && r.a.days.every(x => /還沒排日子/.test(x)), r);
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: cloudMyName(), open: false, invited: ['mei@example.com'], members: [] }); });
  await St.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('mei@example.com') }); });
  for (const p of [C, St]) await p.ev(async () => { await cloudPeople(); await __settle(); });

  // ---------- G1 指派之後，課表寫出給了誰、排在哪幾天 ----------
  r = await C.ev(async id => { await __see('#/plan/' + id); return __plan(); }, pid);
  check('G1a with a student in the room but the plan not given yet: still no 學生 block; the button says 指派給學生', r.card === null && r.top === '指派給學生', r);
  r = await C.ev(async (id, d1, d3) => { await __t.click('指派給學生', document.querySelector('#main')); await __t.until(() => __t.modal()); const m = __t.modal(), date = m.querySelector('input[type=date]'), set = async v => { date.value = v; date.dispatchEvent(new Event('change')); await __t.click('排進去', m); };
    const ck = m.querySelector('.asg-who input'); if (!ck.checked) { ck.checked = true; ck.dispatchEvent(new Event('change')); } await set(d1); await set(d3); const list = [...m.querySelectorAll('.stack .assign-row')].map(x => x.innerText.replace(/\s+/g, ' '));
    await __t.click('指派', m.querySelector('.modal-foot')); await __t.until(() => !__t.modal(), 8000); await __t.until(() => !givenBusy, 8000); await __t.frames(3); return { list, ...__plan() }; }, pid, D.d1, D.d3);
  check('G1b right after giving it the page says who has it and on which days, marked 已送出 until the student opens the site; the workouts no longer say they are on no day', eq(r.card, [`陳美 ${L.d1}、${L.d3} 已送出`]) && r.days.length === 2 && !r.days.some(x => /還沒排日子/.test(x)) && r.days[0].includes('陳美') && r.days[0].includes(L.d1) && r.days[1].includes(L.d3), r);
  const s1 = await take(); const copy = s1.plans[0];
  check('G1c the student gets it with the days, and the copy remembers which plan of the coach it is and what it said', s1.plans.length === 1 && copy.from.src === pid && /\S/.test(copy.from.sig) && copy.from.sig === await C.ev(id => planMark(S.plans.get(id)), pid) && eq(s1.days, { [D.d1]: '第 1 次訓練', [D.d3]: '第 2 次訓練' }), s1);
  await fresh(); r = await C.ev(async id => { await __see('#/plan/' + id); const p = __plan(); await __see('#/plans'); return { ...p, list: document.querySelector('#main .plan-days').innerText.replace(/\s*\n\s*/g, ' ') }; }, pid);
  check('G1d once the student has it there is no mark at all, and the list of plans says the same', eq(r.card, [`陳美 ${L.d1}、${L.d3}`]) && r.list.includes(`陳美 ${L.d1}、${L.d3}`) && !/還沒排日子/.test(r.list), r);
  await C.shot(`${OUT}/plan.png`);

  // ---------- G2 學生自己改一天：教練看得到；教練改數字：還是舊的 ----------
  await St.ev(async (d1, d2) => { const e = S.schedule.get(d1); S.schedule.delete(d1); S.schedule.set(d2, e); await saveSchedule(); await __sync(); }, D.d1, D.d2);
  await fresh(); r = await C.ev(async id => { await __see('#/plan/' + id + '/edit'); return __ed(); }, pid);
  check('G2a the editor says under the title who has the plan and on which days, also after the student moved a day; nothing is out of date yet', r.line === `陳美 ${L.d2}、${L.d3}` && r.when[0].includes(L.d2) && !/還沒排日子/.test(r.when.join()) && eq(r.done, ['改好了', '改好了']), r);
  r = await C.ev(async () => { await __t.click('改好了', document.querySelector('#main')); return { h: location.hash, m: !!__t.modal() }; });
  check('G2b nothing changed: 改好了 just leaves, no question', r.h === '#/plan/' + pid && !r.m, r);
  r = await C.ev(async id => { await __see('#/plan/' + id + '/edit'); const bar0 = __bar(); await __box('「啞鈴肩推」的重量', '3'); const a = __ed(), bars = [__bar()]; scrollTo(0, 0); await __t.frames(2); bars.push(__bar()); scrollTo(0, 9999); await __t.frames(2); bars.push(__bar());
    await __t.click('換成新的', document.querySelector('#main .gv-bar')); await __t.until(() => __t.modal()); const viaBar = __ask(); await __t.click('先不要', __t.modal()); await __t.until(() => !__t.modal()); const still = location.hash;
    await __t.click('改好了', document.querySelector('#main .pe-end')); await __t.until(() => __t.modal()); const m = __t.modal(), ask = __ask();
    const b = { h2: m.querySelector('h2').textContent, body: m.querySelector('.modal-body').innerText.replace(/\s*\n\s*/g, ' '), foot: [...m.querySelectorAll('.modal-foot button')].map(x => x.textContent), h: location.hash }; await __t.click('先不要', m); await __t.until(() => !/edit/.test(location.hash)); await __t.frames(3);
    return { a, bar0, bars, viaBar, still, ask, b, c: { h: location.hash, ...__plan() }, go: [...document.querySelectorAll('#main .gv-card button')].map(x => x.textContent), kg: S.plans.get(id).sessions[0].items[1].weightKg }; }, pid);
  check('G2c a weight typed for the dumbbell exercise: the line says the student still has the old version, and 改好了 asks whether to give the new one', r.kg === 3 && r.a.line === `陳美 ${L.d2}、${L.d3} 還是舊的` && r.b.h2 === '陳美那邊還是舊的' && r.b.body.includes('居家訓練') && r.b.body.includes(L.d2) && eq(r.b.foot, ['先不要', '換成新的']), r);
  check('G2c2 the question says what is different from what the student has', eq(r.ask.diff, ['啞鈴肩推 2 組 × 8 下 → 2 組 × 8 下・3 公斤']), r.ask);
  check('G2c3 a bar at the bottom of the editor says so wherever the page is scrolled, above it the small message; its button asks the same question and 先不要 stays on the page', r.bar0 === null && r.bars.every(x => x && x.t === '陳美那邊還是舊的 換成新的' && x.seen && x.clear) && eq(r.viaBar, r.ask) && r.still === `#/plan/${pid}/edit`, r);
  check('G2d 先不要: nothing is sent, and the plan page keeps the mark with a button to do it later', r.c.h === '#/plan/' + pid && eq(r.c.card, [`陳美 ${L.d2}、${L.d3} 還是舊的 換成新的`]) && eq(r.go, ['換成新的']) && (await take()).plans[0].sess[0][1][1][3] == null, r);
  await C.shot(`${OUT}/old.png`);

  // ---------- G3 換成新的：同一份、日子照舊 ----------
  r = await C.ev(async () => { await __t.click('換成新的', document.querySelector('#main .gv-card')); await __t.until(() => __t.modal()); const ask = __ask(); await __t.click('換成新的', __t.modal().querySelector('.modal-foot')); await __t.until(() => /換成新的了/.test(__toasts.at(-1) || ''), 8000); await __t.until(() => !givenBusy, 8000); await __t.frames(3); return { ask, say: __toasts.at(-1), ...__plan() }; });
  let s2 = await take();
  check('G3a 換成新的 replaces the student\'s copy: the new weight, the same plan, every day where the student left it', eq(r.ask.diff, ['啞鈴肩推 2 組 × 8 下 → 2 組 × 8 下・3 公斤']) && r.say === '陳美的「居家訓練」換成新的了' && eq(r.card, [`陳美 ${L.d2}、${L.d3} 已送出`]) && s2.plans.length === 1 && s2.plans[0].id === copy.id && s2.plans[0].sess[0][1][1][3] === 3 && eq(s2.days, { [D.d2]: '第 1 次訓練', [D.d3]: '第 2 次訓練' }), { r, s2 });
  await fresh(); r = await C.ev(async id => { await __see('#/plan/' + id + '/edit'); const a = __ed(); const t = document.querySelector('#main input[aria-label="課表名稱"]'); t.value = '居家訓練（新）'; t.dispatchEvent(new Event('change', { bubbles: true })); await __t.quiet();
    await __t.click('改好了', document.querySelector('#main')); await __t.until(() => __t.modal()); const ask = __ask(); await __t.click('換成新的', __t.modal()); await __t.until(() => !/edit/.test(location.hash), 8000); await __t.until(() => !givenBusy, 8000); await __t.frames(3); return { a, ask, say: __toasts.at(-1), ...__plan() }; }, pid);
  s2 = await take();
  check('G3b the plan renamed by the coach is still the same plan: the student\'s copy gets the new name instead of a second plan turning up, days kept', r.a.line === `陳美 ${L.d2}、${L.d3}` && eq(r.ask.diff, []) && r.ask.body.includes('居家訓練（新）') && r.card[0].endsWith('已送出') && s2.plans.length === 1 && s2.plans[0].id === copy.id && s2.plans[0].title === '居家訓練（新）' && eq(s2.days, { [D.d2]: '第 1 次訓練', [D.d3]: '第 2 次訓練' }), { r, s2 });
  r = await C.ev(async id => { const p = S.plans.get(id); p.sessions.splice(0, 1); p.sessions.push({ id: uid('s'), title: '第 3 次訓練', day: '', items: p.sessions[0].items.map(i => ({ ...i })) }); await persist('plans', p); await __see('#/plan/' + id); const a = __plan(); await __t.click('換成新的', document.querySelector('#main .gv-card')); await __t.until(() => __t.modal()); a.ask = __ask(); __toasts.push(''); await __t.click('換成新的', __t.modal().querySelector('.modal-foot')); await __t.until(() => /換成新的了/.test(__toasts.at(-1)), 8000); await __t.quiet(); return a; }, pid);
  s2 = await take();
  check('G3c the first workout taken out and another added: the student\'s days stay with the workout they were for, and the day of the workout that is gone is free', eq(r.ask.diff, ['第 1 次訓練 拿掉了', '第 3 次訓練 新加的']) && r.card[0].includes('還是舊的') && r.days[0].includes(L.d3) && !r.days[0].includes(L.d2) && eq(s2.plans[0].sess.map(x => x[0]), ['第 2 次訓練', '第 3 次訓練']) && eq(s2.days, { [D.d2]: null, [D.d3]: '第 2 次訓練' }), { r, s2 });
  r = await St.ev(async id => { const p = S.plans.get(id); p.sessions[0].items[0].sets = 1; await persist('plans', p); await __sync(); return true; }, copy.id);
  await fresh(); r = await C.ev(async id => { await __see('#/plan/' + id); return __plan(); }, pid);
  check('G3d a student changing their own copy does not make it "old"', !/還是舊的/.test(r.card[0]), r);

  // ---------- G4 從自己的日曆幫學生新增課表 ----------
  r = await C.ev(async d => { await __t.go('#/'); pickDate = d; const m = openAddPlan(); await __t.frames(); const f = m.el.querySelector('.who-f'), a = { first: !!f && !f.previousElementSibling, bs: [...f.querySelectorAll('button')].map(b => b.textContent), h2: m.el.querySelector('h2').textContent, breath: /呼吸/.test(m.el.innerText) };
    await __t.click('陳美', f); const b = { h2: m.el.querySelector('h2').textContent, breath: /呼吸/.test(m.el.innerText) }; await __t.click('自己加動作', m.el); await __t.until(() => __t.modal() && __t.modal() !== m.el); return { a, b, next: __t.modal().querySelector('h2').textContent }; }, D.d5);
  check('G4a a coach adding a plan from a day of the calendar is asked first for whom; choosing the student changes the title', r.a.first && eq(r.a.bs, ['我自己', '陳美']) && r.a.h2 === `新增課表，排在 ${L.d5}` && r.a.breath && r.b.h2 === `幫陳美新增課表，排在 ${L.d5}` && !r.b.breath && /陳美/.test(r.next), r);
  r = await C.ev(async d => { const m = __t.modal(); [...m.querySelectorAll('.modal-foot button')].at(-1).click(); await __t.until(() => /\/edit$/.test(location.hash), 8000); await __t.frames(3); const a = { mine: S.schedule.has(d), ...__ed() };
    const id = location.hash.split('/')[2]; return { a, id }; }, D.d5);
  const nid = r.id;
  check('G4b it is not put on the coach\'s own calendar, and the editor\'s button says it will be given to the student', !r.a.mine && r.a.done.every(x => x === '改好了，指派給陳美'), r);
  r = await C.ev(async id => { const p = S.plans.get(id), ex = [...S.exercises.values()].find(e => e.name === '啞鈴肩推'); p.title = '肩膀'; p.sessions[0].items.push({ exerciseId: ex.id, sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: 3, restSec: 60, note: '' }); await persist('plans', p); refresh(); await __t.frames(3);
    await __t.click('改好了，指派給陳美', document.querySelector('#main')); await __t.until(() => __t.modal(), 8000); const m = __t.modal(); const a = { h: location.hash, sel: m.querySelector('select').selectedOptions[0].textContent, who: [...m.querySelectorAll('.asg-who label')].map(l => [l.textContent, l.querySelector('input').checked]), date: m.querySelector('input[type=date]').value };
    m.querySelector('.x-btn, .modal-head button:last-child').click(); await __t.until(() => !__t.modal()); await __t.frames(3); const top = __plan().top; await __t.click('指派給陳美', document.querySelector('#main')); await __t.until(() => __t.modal()); await __t.click('指派', __t.modal().querySelector('.modal-foot')); await __t.until(() => !__t.modal(), 8000); await __t.until(() => !givenBusy, 8000); await __t.frames(3); return { a, top, after: __plan(), mine: [...S.schedule.keys()] }; }, nid);
  s2 = await take();
  check('G4c 改好了 opens the assign window with this plan, the student ticked and the day filled in; closed without giving it, the plan page still offers it by name', r.a.h === '#/plan/' + nid && r.a.sel === '肩膀' && eq(r.a.who, [['陳美', true]]) && r.a.date === D.d5 && r.top === '指派給陳美', r);
  check('G4d given: the student has it on that day, the coach\'s calendar stays empty, and the button is back to 指派給學生', r.after.top === '指派給學生' && eq(r.after.card, [`陳美 ${L.d5} 已送出`]) && r.mine.length === 0 && s2.days[D.d5] === s2.plans.find(p => p.title === '肩膀').sess[0][0], { r, s2 });

  // ---------- G5 調整的視窗：關掉的時候改過的先問 ----------
  r = await C.ev(async id => { await __see('#/plan/' + id + '/edit'); const box = [...document.querySelectorAll('#main input')].filter(x => /的重量$/.test(x.getAttribute('aria-label') || '')).map(x => x.value), it = () => S.plans.get(id).sessions[0].items[0];
    const opn = async () => { await __t.click('調整', document.querySelector('#main')); await __t.until(() => __t.modal()); return __t.modal(); }, x = async m => { m.querySelector('.modal-head button:last-child').click(); await __t.frames(3); }, note = (m, v) => { const t = m.querySelector('textarea, input[type=text]'); t.value = v; t.dispatchEvent(new Event('input', { bubbles: true })); };
    let m = await opn(); await x(m); const quiet = !__t.modal(); m = await opn(); note(m, '手肘不要鎖死'); await x(m); await __t.until(() => __t.modal() && __t.modal() !== m); const q = { h2: __t.modal().querySelector('h2').textContent, foot: [...__t.modal().querySelectorAll('.modal-foot button')].map(b => b.textContent) };
    await __t.click('不要存', __t.modal()); await __t.quiet(); const n1 = it().note || ''; m = await opn(); note(m, '手肘不要鎖死'); await x(m); await __t.until(() => __t.modal() && __t.modal() !== m); await __t.click('儲存', __t.modal()); await __t.quiet(); return { box, quiet, q, n1, n2: it().note, open: !!__t.modal() }; }, nid);
  check('G5 the 調整 window closed with ✕ asks only when something was changed, and both answers do what they say', eq(r.box, ['3']) && r.quiet && r.q.h2 === '剛剛改的要存嗎？' && eq(r.q.foot, ['不要存', '儲存']) && r.n1 === '' && r.n2 === '手肘不要鎖死' && !r.open, r);
  r = await C.ev(async id => { const p = S.plans.get(id), nm = n => { const e = [...S.exercises.values()].find(x => x.name === n); return { exerciseId: e.id, sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' }; }; p.sessions[0].items = [nm('啞鈴肩推'), nm('徒手深蹲')]; await persist('plans', p); refresh(); await __t.frames(3);
    const lab = () => [...document.querySelectorAll('#main input')].map(x => x.getAttribute('aria-label')).filter(x => /的重量$/.test(x || '')), a = lab(); await __box('「啞鈴肩推」的重量', '4'); const kg = p.sessions[0].items[0].weightKg; await __box('「啞鈴肩推」的重量', '0'); return { a, kg, zero: p.sessions[0].items[0].weightKg }; }, nid);
  check('G6 an exercise done with a weight has an empty box for it from the start, a bodyweight one has none; 0 means no weight', eq(r.a, ['「啞鈴肩推」的重量']) && r.kg === 4 && !r.zero, r);

  // ---------- G7 只排在一天、她已經有的課表、選了哪一天 ----------
  await take(); await fresh(); r = await C.ev(async id => { await __see('#/plan/' + id + '/edit'); const a = __ed().line; await __box('「啞鈴肩推」的重量', '5'); await __t.click('換成新的', document.querySelector('#main .gv-bar')); await __t.until(() => __t.modal()); const ask = __ask(); await __t.click('先不要', __t.modal()); return { a, ask }; }, nid);
  check('G7a a plan the student has on one day only: the editor and the question say 只有 that day', r.a.includes(`陳美 只有 ${L.d5}`) && r.ask.body.endsWith(`只有 ${L.d5}`), r);
  r = await C.ev(async () => { await __t.go('#/plans'); const m = openAddPlan({ date: null }); await __t.frames(); const box = () => [...m.el.querySelectorAll('a.news-row')].map(x => [x.innerText.replace(/\s*\n\s*/g, ' ').trim(), x.getAttribute('href'), x.offsetParent !== null]); const a = box(); await __t.click('陳美', m.el.querySelector('.who-f')); await __t.frames(2); const b = box(); await __t.click('我自己', m.el.querySelector('.who-f')); await __t.frames(2); const c = box().filter(x => x[2]); m.close(); return { a, b, c }; });
  check('G7b adding a plan for a student first lists the plans the student already has, each leading to its editor; nothing is listed for the coach', r.a.length === 0 && r.b.length === 2 && r.b.every(x => x[2]) && r.b[0][0].startsWith('肩膀') && r.b[0][0].includes(L.d5) && r.b[0][1] === `#/plan/${nid}/edit` && r.b[1][1] === `#/plan/${pid}/edit` && r.c.length === 0, r);
  r = await C.ev(async (id, d) => { const at = async () => { await __t.click('排到日期', document.querySelector('#main .day-act')); await __t.until(() => __t.modal()); const v = __t.modal().querySelector('input[type=date]').value; __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); return v; };
    await __see('#/plans/for/' + d); await __see('#/plan/' + id); const a = await at(); await __t.click('指派給學生', document.querySelector('#main')); await __t.until(() => __t.modal()); const b = __t.modal().querySelector('input[type=date]').value; __t.modal().querySelector('.modal-x').click(); await __see('#/plan/' + id + '/edit'); await __see('#/plan/' + id); const c = await at(); await __see('#/plans'); await __see('#/plan/' + id); return { a, b, c, d: await at() }; }, pid, D.d8);
  check('G7c a plan opened while choosing one for a day: 排到日期 and 指派給學生 start on that day, also after a look at the editor; opened from the list they do not', r.a === D.d8 && r.b === D.d8 && r.c === D.d8 && r.d !== D.d8, r);
  r = await C.ev(async id => { const N = (value, min, max) => { const e = { value, min: min || '', max: max || '' }; return [nearYear(e), e.value]; }; const u = [N('2026-01-06', '2026-12-30'), N('2026-12-28', '2026-12-30'), N('2027-12-30', '', '2027-01-03'), N('2027-02-03', '', '2027-01-03'), N('2027-01-06', '2026-12-30'), N('', '2026-12-30'), N('2023-02-28', '2023-12-30')];
    await __see('#/plan/' + id); await __t.click('排到日期', document.querySelector('#main .day-act')); await __t.until(() => __t.modal()); const i = __t.modal().querySelector('input[type=date]'); i.focus(); i.value = ymd(addDays(new Date(), -330)); const old = i.value; i.dispatchEvent(new Event('change')); const typing = i.value; i.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); await __t.frames(2); const left = i.value; __t.modal().querySelector('.modal-x').click(); return { u, typing: typing === old, next: +left.slice(0, 4) - +old.slice(0, 4), same: left.slice(4) === old.slice(4) }; }, pid);
  check('G7d around New Year a day typed without changing the year goes to the year it fits, once the box is left; a day that just passed stays as typed', eq(r.u, [['2027-01-06', '2027-01-06'], ['2026-12-28', '2026-12-28'], ['2026-12-30', '2026-12-30'], ['2027-02-03', '2027-02-03'], ['2027-01-06', '2027-01-06'], ['', ''], ['2024-02-28', '2024-02-28']]) && r.typing && r.next === 1 && r.same, r);

  // ---------- G8 兩位學生 ----------
  r = await C.ev(async id => { const snapOf = uid => { const x = givenTo(S.plans.get(id)).find(y => y.uid === uid); return x; }, me = givenTo(S.plans.get(id))[0]; const plan = S.plans.get(id), now = planSnap(plan.sessions, exName), was = JSON.parse(JSON.stringify(now)); was[0][1][0][1] = 9;
    const two = [{ ...me, old: true, snap: was }, { ...me, uid: 'x9', name: '林大明', old: true, snap: was, days: [] }]; askGiveNew(plan, two); await __t.frames(2); const a = __ask(); __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal());
    askGiveNew(plan, [two[0], { ...two[1], snap: now }]); await __t.frames(2); const b = __ask(); const cks = [...__t.modal().querySelectorAll('input[type=checkbox]')]; for (const c of cks) { c.checked = false; c.dispatchEvent(new Event('change')); } const off = [...__t.modal().querySelectorAll('.modal-foot button')].at(-1).disabled; __t.modal().querySelector('.modal-x').click(); return { a, b, off }; }, pid);
  check('G8 several students: one line each with a tick, name and days; what is different is listed only when they all have the same version; nobody ticked, nothing to press', r.a.h2 === '學生那邊還是舊的' && r.a.diff.length === 1 && /9 組/.test(r.a.diff[0]) && r.a.body.includes(`陳美　${L.d2}、${L.d3}`) && /林大明　還沒排日子/.test(r.a.body) && !/object/.test(r.a.body) && r.b.diff.length === 0 && r.off, r);

  const errs = [...C.errs, ...St.errs].filter(e => !/Failed to load resource/i.test(e));
  check('Z no unexpected errors in either page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await C.close(); await St.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

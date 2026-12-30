// 從錄影再數一次：數動作的程式第一次要先下載、啟動，第一組都做完了還沒好的話，那一組沒有次數，直接開始的還不知道是哪個動作。
// 休息的時候把剛剛錄的放快一點看一遍，數到了就自動填上（自己填過、選過的不動）。程式什麼時候好、錄影裡在做什麼都用假的，相機是 Chrome 假的那一組。
//   node test/web/rec_count.js      SITE_DIR（沒給就自己準備一份）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js'); const { FREE } = require('./lib/free.js');
const { SITE_DIR } = prepare(); const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const J = JSON.stringify;

(async () => {
  const p = await open(FILE, 'rec_count', { media: true }); const { ev } = p;
  await p.size(390, 664); await ev(FREE);
  const NM = await ev(() => ({ squat: guessName('squat'), pushup: guessName('pushup') }));

  // ---------- 1. 第一組做完了，程式才好 ----------
  let r = await ev(async () => { __hold(); startFree(); await __set(); await __looking(); window.__v0 = document.querySelector('#main .rs-clip video'); return { ...__now(), was: __log().items[0].sets[0].reps }; });
  check('L1 the counting model was still loading during the first set: the rest card asks "做了幾下？" and says "正在從錄影數"; the name question is there too; nothing scrolls on a small phone (390×664)',
    r.card.lab === '做了幾下？' && r.card.look && !r.card.ok && r.card.v === '' && r.who === '剛剛做的是哪個動作？' && !r.ask && !r.was && r.tall === 0 && r.over === 0, r);
  r = await ev(async () => { __go(); await __done(); await __t.until(() => __it().videoIds.length, 4000); await __t.frames(2); return { ...__now(), same: __v0 && __v0.isConnected && !__v0.paused, again: document.querySelector('#main .fr-two .bb-sub').textContent, btn: document.querySelector('#main .fr-two > .big-btn').getAttribute('aria-label') }; });
  check('L2 once it is ready the recording is counted: 3 reps, "鏡頭數到這一組做了 已儲存", the exercise is named and its recording is saved on it; the replay goes on playing (only the texts change)',
    r.card.lab === '鏡頭數到這一組做了' && !r.card.look && r.card.ok && r.card.v === '3' && J(r.items) === J([[NM.squat, 0, [3], 1]]) && r.nm === NM.squat && !r.who && r.same && r.again === NM.squat && r.btn === '再一組' + NM.squat, r);

  // ---------- 2. 自己填的、自己選的不動 ----------
  r = await ev(async () => { __hold(); await __next(); await __set(); await __looking(); const i = document.querySelector('#main .rest-card .st-in'); i.value = '7'; i.dispatchEvent(new Event('change')); const typed = __card(); __go(); await __t.until(() => !__it().unnamed, 15000); await __t.frames(2); return { typed, ...__now() }; });
  check('L3 reps typed in the meantime stay (7, not 3), and "正在從錄影數" goes away at once; the name is still filled in', r.typed.lab === '剛剛這一組做了' && !r.typed.look && r.card.v === '7' && J(r.items[1]) === J([NM.squat, 0, [7], r.items[1][3]]), r);
  r = await ev(async nm => { __hold(); await __next(); await __set(); await __looking(); document.querySelector('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); await __pick(nm); const mid = __now(); __go(); await __done(); await __t.sleep(300); return { mid, ...__now() }; }, NM.pushup);
  check('L4 the person says it was a push-up: only push-ups are looked for, the squats in the recording are not taken for it; the question "做了幾下？" stays',
    r.mid.nm === NM.pushup && r.mid.card.look && r.nm === NM.pushup && !r.card.look && r.card.lab === '做了幾下？' && r.card.v === '', r);
  r = await ev(async () => { const row = [...S.exercises.values()].find(e => !e.follow && !exKind(e)) || await adoptCatalog([...CAT.byId.values()].find(c => !exKind(c))); __hold(); await __next(); await __set(1200); await __looking(); document.querySelector('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); await __pick(row.name); await __t.sleep(300); return { want: row.name, ...__now() }; });
  check('L5 an exercise the camera cannot count: nothing left to look for, "正在從錄影數" goes away right after choosing', r.nm === r.want && !r.card.look && r.card.lab === '做了幾下？', r);

  // ---------- 3. 還在看就換下一個動作：不跳視窗，下一次休息再接著看 ----------
  r = await ev(async () => {
    __hold(); await __next(); await __set(); await __looking(); const at = __log().cursor; await __next(); const a = { modal: !!__t.modal(), cursor: __log().cursor - at };
    __go(); __seen.live = __seen.clip = 0; await __t.until(() => __seen.live > 5, 8000); for (let i = 0; i < 3; i++) for (const d of [80, 170]) { __live = ['pushup', d]; await __t.sleep(420); } __live = null; a.during = { live: __seen.live > 5, clip: __seen.clip };
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => !__log().items[at].unnamed, 15000); await __t.frames(3); const n = __now(); return { ...a, was: n.items[at], toast: __t.lastToast(), card: n.card, tall: n.tall };
  });
  check('L6 "換下一個動作" while the recording is still being counted asks nothing; during the next set the camera has the model to itself, at the next rest the look goes on: that exercise gets its name and 3 reps, and a message says which one it was',
    !r.modal && r.cursor === 1 && r.during.live && r.during.clip === 0 && J(r.was) === J([NM.squat, 0, [3], r.was[3]]) && r.toast === `第 5 個動作記成「${NM.squat}」` && !r.card.look && r.tall === 0, r);

  // ---------- 4. 還在看就結束 ----------
  r = await ev(async () => { __hold(); await __next(); if (__t.modal()) await __pick(guessName('pushup')); await __set(); await __looking(); await __end(); const a = { row: __fin().pop(), modal: !!__t.modal(), h1: document.querySelector('#main h1').textContent }; __go(); await __done(); await __t.until(() => /看影片/.test(__fin().pop()[3]), 5000); return { ...a, end: __fin().pop(), vids: document.querySelector('.fin-tiles').textContent }; });
  check('L7 ending the workout while it is still being counted: no window; the finish page lists "第 7 個動作" with "正在從錄影認動作", then fills in the name, "1 組：3 下" and "看影片" by itself',
    !r.modal && r.h1 === '訓練完成，辛苦了！' && r.row[0] === '第 7 個動作' && r.row[2] === '正在從錄影認動作' && r.end[0] === NM.squat && r.end[1] === '1 組：3 下' && r.end[2] === null && /看影片/.test(r.end[3]), r);

  // ---------- 5. 看不出來、載入不了 ----------
  r = await ev(async () => { const nv = S.videos.size; __clip = null; __hold(); startFree(); await __set(1200); await __looking(); await __next(); await __t.until(() => __it().phase === 'set', 3000); __go(); __live = ['pushup', 170]; await __t.sleep(600); for (let i = 0; i < 3; i++) for (const d of [80, 170]) { __live = ['pushup', d]; await __t.sleep(420); } __live = null; document.querySelector('#main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .fr-ask'), 9000); await __t.frames(2); const ask = __now(); document.querySelector('#main .fr-ask .btn').click(); await __t.until(() => __t.modal(), 3000); await __t.sleep(400); const m = __t.modal(), v = m.querySelector('.rn-done video'), w = { t: m.querySelector('h2').textContent, v: !!v && v.readyState > 1, ask: m.querySelector('.rn-done b').textContent };
    m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal(), 3000); await __end(); await __t.until(() => document.querySelector('.fin-row'), 4000); const f = __fin(); return { ask, w, f, nv }; });
  check('L8 nobody to be seen in the recording and already on the next exercise: the rest screen asks "上一個動作是哪個？"; its window starts with that recording; still unanswered at the end the finish page asks "是哪個動作？" and "做了幾下？" on that row, with its recording there to look at',
    r.ask.ask === '上一個動作是哪個？' && r.ask.tall === 0 && r.w.t === '上一個動作是哪個' && r.w.v && r.w.ask === '做了幾下？' && J(r.f[0]) === J(['第 1 個動作', '1 組', null, '看影片', ['是哪個動作？', '做了幾下？|']]) && J(r.f[1][4]) === '[]', r);
  r = await ev(async nm => { document.querySelector('.fin-who').click(); await __t.until(() => __t.modal(), 3000); const t = __t.modal().querySelector('h2').textContent; await __pick(nm); const toast = __t.lastToast(); await __t.until(() => /看影片/.test(__fin()[0][3]), 5000); const it = __log().items[0]; return { t, toast, row: __fin()[0], vid: it.videoIds.map(id => S.videos.get(id).exerciseId === it.exerciseId) }; }, NM.squat);
  check('L9 choosing there ("第 1 個動作是哪個") names it and saves its recording on that exercise', r.t === '第 1 個動作是哪個' && r.toast === `第 1 個動作記成「${NM.squat}」` && r.row[0] === NM.squat && /看影片/.test(r.row[3]) && J(r.vid) === '[true]', r);
  r = await ev(async () => { __hold(); startFree(); await __set(900); await __looking(); __no(); await __done(); await __t.sleep(200); const n = __now(); await __next(); await __t.until(() => __t.modal(), 3000); const t = __t.modal() && __t.modal().querySelector('h2').textContent; __t.modal().querySelector('.modal-x').click(); await __t.until(() => __it().phase === 'set', 4000); await __t.click('按錯了，取消這一組').catch(() => {}); return { n, t }; });
  check('L10 the model cannot be loaded at all: "正在從錄影數" goes away, both questions stay, and "換下一個動作" asks as before', !r.n.card.look && r.n.card.lab === '做了幾下？' && r.n.who === '剛剛做的是哪個動作？' && r.t === '剛剛做的是哪個動作', r);
  await ev(async () => { const l = __log(); if (l.status === 'active') { await __end(); if (__t.modal()) __t.modal().querySelector('.modal-x').click(); await __t.until(() => l.status === 'done', 4000); } });

  // ---------- 6. 結束了就離開：在背景看完 ----------
  r = await ev(async () => { __clip = { kind: 'squat', n: 3, per: 900 }; __hold(); startFree(); await __set(); await __looking(); const l = __log(); await __end(); await __t.click('完成，回到訓練計劃'); await __t.until(() => document.querySelector('#main .day-strip, #main .week, #main h1') && location.hash !== '#/train', 3000); __go(); await __t.until(() => !l.items[0].unnamed, 15000); await __t.until(() => (S.videos.get(l.items[0].videoIds[0]) || {}).exerciseId === l.items[0].exerciseId, 4000); await __t.frames(2); const v = S.videos.get(l.items[0].videoIds[0]); return { hash: location.hash, it: [l.items[0].name, l.items[0].sets[0].reps, !!v && v.exerciseId === l.items[0].exerciseId], toast: __t.lastToast() }; });
  check('L11 finished and gone to another page before it was counted: it goes on in the background, the record gets the name, the reps and the recording, and a message says so', r.it[0] === NM.squat && r.it[1] === 3 && r.it[2] && r.toast === `第 1 個動作記成「${NM.squat}」`, r);

  // ---------- 7. 照課表 ----------
  r = await ev(async () => {
    const P = { schema: 'workout-plan/v1', title: '從錄影數', notes: '', exercises: [{ id: 'lk_sq', name: '徒手深蹲', bodyParts: ['腿'], cues: [] }], weekOf: ymd(mondayOf(new Date())), sessions: [{ title: '一', day: dayKeyOf(ymd()), items: [{ exerciseId: 'lk_sq', sets: 3, reps: 10, restSec: 60 }] }] };
    const plan = await commitPlanImport(validatePlan(P)); __hold(); startSession(plan, plan.sessions[0]); const b = await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000); await __t.sleep(600); b.click(); await __set(); await __looking(); const a = __now(); __go(); await __done(); await __t.frames(2); return { a, ...__now() };
  });
  check('L12 a planned workout: until it is counted the card has the planned 10 with "正在從錄影數"; then the counted 3, "鏡頭數到這一組做了"; still no scrolling', r.a.card.lab === '剛剛這一組做了' && r.a.card.look && r.a.card.v === '10' && r.card.v === '3' && r.card.lab === '鏡頭數到這一組做了' && r.card.ok && r.a.tall === 0 && r.tall === 0 && J(r.items[0][2]) === '[3]', r);
  r = await ev(async () => { __hold(); document.querySelector('#main .big-btn').click(); await __set(); await __looking(); document.querySelector('#main .tr-back1').click(); await __t.until(() => __it().phase === 'set', 3000); const seen = __seen.clip; __go(); __live = ['squat', 170]; await __t.sleep(900); await __set(300); await __t.sleep(1500); return { sets: __it().sets.map(s => s.reps), seen: __seen.clip - seen, ...__now() }; });
  check('L13 "回到上一步" while it is being counted: that set is taken back, its recording is not counted into anything', r.sets.length === 2 && r.sets[0] === 3 && !r.card.look, r);

  check('Z no errors on the page', !p.errs.length, p.errs.slice(0, 3));
  await p.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

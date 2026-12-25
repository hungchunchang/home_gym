// 新手測試找到的地方（12-23）：貼一行一個動作的課表就讀得進來、空白課表真的是空白、挑動作先列最像的、換動作、
// 手機的大按鈕一直在畫面最下面、訓練畫面看得到「結束訓練」、提早結束寫「今天做了 N 組」、完成頁改得到、改了寫「已儲存」。
// 只開本機的網頁（沒有登入、沒有後端）；課表是編的；瀏覽器是靜音的無頭 Chrome。
//   node test/web/naive.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('naive');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !ok ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const LINE_PLAN = '陳美 週二週五 居家\n1. 椅子坐站 3組x10下 休60秒\n2. 扶牆伏地挺身 3組x8下\n3. 彈力帶划船 3組x12下\n4. 橋式 3組x10下 停2秒\n5. 單腳站 左右各30秒 2組\n記得多喝水';

(async () => {
  const P = await open(path.join(SITE_DIR, '運動筆記.html'), 'naive', { plans: 0 });
  /* ---------- T 一行一個動作的課表 ---------- */
  const read = t => P.ev(t => { try { const { raw, rest } = textPlan(t), nm = id => (raw.exercises.find(e => e.id === id) || {}).name; return { title: raw.title, rest, err: validatePlan(raw).errors, s: raw.sessions.map(s => [s.day || '', s.items.map(i => [nm(i.exerciseId), i.sets, i.reps || null, i.durationSec || null, !!i.perSide, i.weightKg || 0, i.restSec])]) }; } catch (e) { return { bad: e.message }; } }, t);
  let r = await read(LINE_PLAN);
  const five = [['椅子坐站', 3, 10, null, false, 0, 60], ['扶牆伏地挺身', 3, 8, null, false, 0, 60], ['彈力帶划船', 3, 12, null, false, 0, 60], ['橋式', 3, 10, null, false, 0, 60], ['單腳站', 2, null, 30, true, 0, 60]];
  check('T1 one exercise per line: title, both days, sets, reps, seconds, each side, rest; the line that is not an exercise is kept apart', r.title === '陳美 居家' && eq(r.err, []) && eq(r.rest, ['記得多喝水']) && eq(r.s, [['tue', five], ['fri', five]]), r);
  r = await read('每週三次\n①深蹲 ３組Ｘ１０下\n②硬舉 40kg 5下x3');
  check('T2 circled numbers and full-width digits; "5下x3" is three sets of five; kilograms', eq(r.s && r.s[0][1].map(x => x.slice(0, 6)), [['深蹲', 3, 10, null, false, 0], ['硬舉', 3, 5, null, false, 40]]), r);
  r = await read('月・木\nスクワット 3セット×10回 休憩90秒');
  check('T3 Japanese: 月・木 are the days, セット, 回, 休憩', eq(r.s, ['mon', 'thu'].map(d => [d, [['スクワット', 3, 10, null, false, 0, 90]]])), r);
  r = await read('今天天氣很好\n我們去散步吧');
  check('T4 text with no exercise in it is refused with an example of what to write', /一行寫一個動作/.test(r.bad || ''), r);

  r = await P.ev(t => textPlan(t).raw.sessions.map(s => s.title), LINE_PLAN);
  check('T5 a day of the week is not used as the name of a workout (it read "today: Tuesday" on a Wednesday)', eq(r, ['第 1 次訓練', '第 2 次訓練']), r);

  /* ---------- I 貼上課表的視窗：貼了就讀，不用按檢查 ---------- */
  r = await P.ev(async t => { await __t.go('#/plans'); openAddPlan({ date: null }); await __t.frames(2); const top = [...document.querySelectorAll('.add-way')].map(b => b.textContent); document.querySelector('.add-way').click(); await __t.frames(2);
    const m = __t.modal(), ta = m.querySelector('textarea'); ta.value = t; ta.dispatchEvent(new Event('input', { bubbles: true })); await __t.until(() => m.querySelector('.msg-ok'), 2000); await __t.frames(2);
    const ok = m.querySelector('.msg-ok').textContent, rest = (m.querySelector('.imp-rest') || {}).textContent || ''; const n0 = S.plans.size; await __t.click('匯入', m); await __t.until(() => /^#\/plan\//.test(location.hash) && !__t.modal(), 3000); const p = [...S.plans.values()].pop();
    return { top, ok, rest, n: S.plans.size - n0, id: p.id, items: p.sessions.map(s => s.items.length) }; }, LINE_PLAN);
  check('I1 新增課表 starts with three ways; pasting reads it at once, shows what is not an exercise, and 匯入 makes the plan', eq(r.top, ['貼上我的課表', '請 AI 排', '自己加動作']) && /讀到了「陳美 居家」/.test(r.ok) && /記得多喝水/.test(r.rest) && r.n === 1 && eq(r.items, [5, 5]), r);
  const id = r.id;

  /* ---------- E 編輯：換動作 ---------- */
  r = await P.ev(async id => { await __t.go(`#/plan/${id}/edit`); const b = [...document.querySelectorAll('#main button')].find(x => x.textContent.trim() === '換動作'); b.click(); await __t.until(() => __t.modal()); await __t.frames(2); const m = __t.modal(), s = m.querySelector('input'); s.value = '伏地挺身'; s.dispatchEvent(new Event('input', { bubbles: true })); await __t.idle(300);
    const title = m.querySelector('h2').textContent, text = m.querySelector('.modal-body').textContent; m.querySelector('.modal-x').click(); return { title, hit: text.includes('伏地挺身') }; }, id);
  check('E1 every exercise in the editor has 換動作; it opens the picker', /換成哪個動作/.test(r.title) && r.hit, r);

  r = await P.ev(async id => { await __t.go('#/plan/' + id); const names = () => S.plans.get(id).sessions.map(s => exName(s.items[1].exerciseId) + s.items[1].sets + 'x' + s.items[1].reps), was = names();
    [...document.querySelectorAll('#main .item-row')][1].querySelector('button').click(); await __t.until(() => __t.modal()); await __t.click('換動作', __t.modal()); await __t.until(() => __t.modal() && /換成哪個動作/.test(__t.modal().textContent)); const t = __t.modal().querySelector('h2').textContent; __t.modal().querySelector('.modal-x').click();
    const p = S.plans.get(id), ex = [...S.exercises.values()].find(e => !p.sessions[0].items.some(i => i.exerciseId === e.id)); return { was, t, ex: !!ex, left: !!__t.modal() }; }, id);
  check('E2 調整 on the plan page can also swap the exercise', /把「扶牆伏地挺身」換成哪個動作/.test(r.t) && !r.left, r);
  r = await P.ev(async () => { await __t.go('#/'); await __t.frames(2); const b = [...document.querySelectorAll('.home-foot button')].find(x => x.textContent === '新增課表'); if (!b) return { none: document.querySelector('.home').textContent.slice(0, 200) }; b.click(); await __t.until(() => __t.modal()); const n = __t.modal().querySelectorAll('.add-way').length; __t.modal().querySelector('.modal-x').click(); return { n }; });
  check('E3 with a plan already there, 新增課表 is still on the home page', r.n === 3, r);

  /* ---------- V 直的影片整個看得到 ---------- */
  r = await P.ev(async () => {
    const c = document.createElement('canvas'); c.width = 90; c.height = 160; const v = document.createElement('video'); v.muted = true; v.srcObject = c.captureStream(5); const g = c.getContext('2d'); g.fillRect(0, 0, 90, 160);
    v.className = 'vp-video'; const m = openModal({ title: 'x', wide: true, body: vpFit(v) }); v.play().catch(() => {}); const iv = setInterval(() => g.fillRect(0, 0, 90, 160), 50); await __t.until(() => v.videoWidth > 0, 4000); await __t.frames(3);
    const s = m.body ? m.body.querySelector('.vp-stage').getBoundingClientRect() : document.querySelector('.vp-stage.fit').getBoundingClientRect(), b = v.getBoundingClientRect(); clearInterval(iv); v.srcObject = null; document.querySelector('#modal-root .modal-x').click();
    return { ratio: s.width / s.height, over: b.height - s.height, h: s.height, vh: innerHeight }; });
  check('V1 a portrait video opens in a portrait frame, all of it inside', Math.abs(r.ratio - 90 / 160) < 0.02 && r.over <= 1 && r.h < r.vh, r);

  /* ---------- D 訓練畫面（手機） ---------- */
  await P.size(390, 844);
  const bar = () => P.ev(() => { const b = document.querySelector('.tr .big-btn').getBoundingClientRect(), e = [...document.querySelectorAll('.tr-end')].find(x => x.getClientRects().length); window.scrollTo(0, 9999); const c = document.querySelector('.tr .big-btn').getBoundingClientRect(); window.scrollTo(0, 0); return { bottom: innerHeight - b.bottom, still: Math.abs(c.top - b.top) < 1, w: b.width, end: e && e.textContent, over: document.documentElement.scrollWidth - innerWidth }; });
  await P.ev(async id => { startSession(S.plans.get(id), S.plans.get(id).sessions[0]); await __t.until(() => document.querySelector('.tr .big-btn')); await __t.idle(200); }, id);
  const okBar = b => b.bottom >= 0 && b.bottom < 40 && b.still && b.end === '結束訓練' && b.over <= 0;
  r = [await bar()]; await P.ev(async () => { document.querySelector('.tr .big-btn').click(); await __t.idle(200); }); r.push(await bar());
  await P.ev(async () => { document.querySelector('.tr .big-btn').click(); await __t.idle(200); }); r.push(await bar());
  check('D1 390: the main button stays at the bottom of the screen before, during and after a set (scrolling does not move it), and 結束訓練 is always there', r.every(okBar), r);
  await P.shot(path.join(OUT, 'rest-390.png'));
  r = await P.ev(async () => { document.querySelector('.tr-end').click(); await __t.until(() => __t.modal()); const t = __t.modal().textContent; await __t.click('結束訓練', __t.modal()); await __t.until(() => document.querySelector('.fin-h')); await __t.frames(2); return { t, h1: document.querySelector('#main h1').textContent }; });
  check('D2 結束訓練 asks once (four exercises left) and lands on the finish page, which says what was done, not that it is complete', /還有 4 個動作沒做/.test(r.t) && r.h1 === '今天做了 1 組，辛苦了！', r);
  r = await P.ev(async () => { await __t.click('修改', document.querySelector('.fin-h')); const m = __t.modal(); m.querySelector('.st-btn').click(); await __t.frames(2); const mark = m.querySelector('.saved-mark').textContent; await __t.click('好了', m); await __t.frames(2); const l = S.logs.get(location.hash.split('/')[2]); return { mark, reps: l.items[0].sets[0].reps, page: document.querySelector('.fin-row').textContent, bad: location.hash }; });
  check('D3 修改 on the finish page changes the set, says 已儲存, and the page shows the new number', r.mark === '已儲存' && r.reps === 9 && /9 下/.test(r.page), r);
  r = await P.ev(async () => { await __t.go('#/stats'); await __t.idle(300); const h = document.querySelector('#main .rbig, #main h1').textContent, t = document.querySelector('#main').textContent; const b = [...document.querySelectorAll('.rpanel .rlink')].find(x => x.textContent.trim() === '修改'); b.click(); await __t.until(() => document.querySelector('.rdetail .set-row'), 2000); await __t.idle(600); const y = document.querySelector('.rdetail').getBoundingClientRect().top; return { h, sum: /今天做了 1 組/.test(t), y, vh: innerHeight }; });
  check('D4 the records page says 今天做了 1 組; 修改 beside the numbers opens the editor and brings it into view', r.sum && r.y >= -5 && r.y < r.vh, r);

  /* ---------- H 首頁那一條：直接結束也到完成頁 ---------- */
  r = await P.ev(async id => { const s = S.plans.get(id).sessions[1]; startSession(S.plans.get(id), s); await __t.until(() => document.querySelector('.tr .big-btn')); document.querySelector('.tr .big-btn').click(); await __t.idle(200); document.querySelector('.tr .big-btn').click(); await __t.idle(200); await __t.go('#/'); const b = document.querySelector('.banner').textContent; await __t.click('不做了，直接結束'); await __t.until(() => document.querySelector('.fin-h')); return { b, h1: document.querySelector('#main h1').textContent }; }, id);
  check('H1 the unfinished workout on the home page counts the exercise already started (1 / 5), and ending it there shows the finish page', /做了 1 \/ 5 個動作/.test(r.b) && /今天做了 1 組/.test(r.h1), r);
  /* ---------- F 沒有課表、直接開始練完：完成頁和首頁都可以存成課表 ---------- */
  r = await P.ev(async () => { await deletePlans([...S.plans.keys()]); const ex = [...S.exercises.values()][0], at = nowISO();
    const log = { id: uid('log'), planId: null, sessionId: null, free: true, planTitle: '', sessionTitle: '直接開始', date: ymd(), startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, items: [{ exerciseId: ex.id, name: ex.name, bodyParts: [], planned: null, phase: 'wrap', done: true, startedAt: at, endedAt: at, sets: [{ startedAt: at, endedAt: at, elapsedSec: 9, reps: 8, durationSec: null, weightKg: 0 }], note: '', videoIds: [] }] };
    for (const l of [...S.logs.keys()]) S.logs.delete(l); S.logs.set(log.id, log); await persist('logs', log); await __t.go('#/train/' + log.id); await __t.until(() => document.querySelector('.fin-h')); const fin = document.querySelector('.fin-h').textContent;
    await __t.go('#/'); await __t.frames(2); const b = document.querySelector('.home .banner'); return { fin, home: b && b.textContent }; });
  check('F1 a workout done without a plan can be saved as a plan from the finish page and from the home page', /存成課表/.test(r.fin) && /今天做了 1 組/.test(r.home || '') && /存成課表/.test(r.home || ''), r);
  await P.shot(path.join(OUT, 'home-free-390.png'));
  check('Z1 no errors on the page', P.errs.length === 0, P.errs);
  await P.close();
  console.log(`\n${pass} 項通過，${fail} 項沒過`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

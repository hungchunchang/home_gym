// 新手測試找到的地方（12-23）：貼一行一個動作的課表就讀得進來、空白課表真的是空白、挑動作先列最像的、換動作、
// 手機的大按鈕一直在畫面最下面、訓練畫面看得到「暫停或結束」、提早結束寫「今天做了 N 組」、完成頁改得到、改了寫「已儲存」。
// 第二輪（12-28）：換動作先列相近的、新的空白課表直接開挑動作的清單、首頁的「直接開始」是按鈕、一個動作做完那一頁有「結束訓練」。
// 第九批（12-29）：首頁那一排七天，每一格的日期都是一行。
// 重測之後（12-28）：換動作一樣像的先列簡單的、編輯課表動作排最前面、完成頁的四個數字一排、「錄心得」。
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

  /* 標題寫「第 1 次訓練」（網頁自己取的名稱就是這樣）：以前「1 次」被當成做 1 下，多出一個叫「第」的動作 */
  const heads = t => P.ev(t => { const p = textPlan(t).raw, nm = id => p.exercises.find(e => e.id === id).name; return [p.title, p.sessions.map(s => [s.title, s.day || '', s.items.map(i => [nm(i.exerciseId), i.sets, i.reps || i.durationSec])])]; }, t);
  r = [await heads('阿公的課表\n第 1 次（週二）：下肢\n1. 椅子坐站 3組x10下\n第 2 次（週五）：上肢\n1. 扶牆伏地挺身 3組x8下'), await heads('第 1 次訓練\n深蹲 3組x10下\n第 2 次訓練\n棒式 30秒 2組'), await heads('Home plan\nDay 1: Legs\n- Squat 3x10\nWorkout B\n- Push-up 3x8'), await heads('家トレ\n1回目\nスクワット 3セット×10回\n2日目：上半身\n腕立て伏せ 3セット×8回')];
  check('T6 headings that hold a number ("第 1 次", "1回目", "Day 1", "Workout B") start a workout and are not read as an exercise done once', eq(r[0], ['阿公的課表', [['第 1 次：下肢', 'tue', [['椅子坐站', 3, 10]]], ['第 2 次：上肢', 'fri', [['扶牆伏地挺身', 3, 8]]]]]) && eq(r[1][1], [['第 1 次訓練', '', [['深蹲', 3, 10]]], ['第 2 次訓練', '', [['棒式', 2, 30]]]])
    && eq(r[2], ['Home plan', [['Day 1: Legs', '', [['Squat', 3, 10]]], ['Workout B', '', [['Push-up', 3, 8]]]]]) && eq(r[3][1].map(x => x[0]), ['1回目', '2日目：上半身']), r);
  r = [await heads('居家\n第一次 深蹲 3組x10下\n第二次：棒式 30秒 2組'), await heads('居家\n第一天：上肢（約 30 分鐘）\nA. 伏地挺身 3x8\nB. 划船 3x10')];
  check('T7 a heading and an exercise on one line give both; how long the workout takes is not an exercise; "A." in front of an exercise is not part of its name', eq(r[0][1], [['第一次', '', [['深蹲', 3, 10]]], ['第二次', '', [['棒式', 2, 30]]]]) && eq(r[1][1], [['第一天：上肢（約 30 分鐘）', '', [['伏地挺身', 3, 8], ['划船', 3, 10]]]]), r);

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
  const bar = () => P.ev(() => { const b = document.querySelector('.tr .big-btn').getBoundingClientRect(), e = [...document.querySelectorAll('.tr-stop')].find(x => x.getClientRects().length); window.scrollTo(0, 9999); const c = document.querySelector('.tr .big-btn').getBoundingClientRect(); window.scrollTo(0, 0); return { bottom: innerHeight - b.bottom, still: Math.abs(c.top - b.top) < 1, w: b.width, end: e && e.textContent, over: document.documentElement.scrollWidth - innerWidth }; });
  await P.ev(async id => { startSession(S.plans.get(id), S.plans.get(id).sessions[0]); await __t.until(() => document.querySelector('.tr .big-btn'));
    await __t.until(() => !document.querySelector('.tr.cam'), 8000); await __t.idle(200); }, id);   // 這個瀏覽器沒有鏡頭：等它試完、換回沒有鏡頭的排法再量（機器慢的時候會晚一點）
  const okBar = b => b.bottom >= 0 && b.bottom < 40 && b.still && b.end === '暫停或結束' && b.over <= 0;
  r = [await bar()]; await P.ev(async () => { document.querySelector('.tr .big-btn').click(); await __t.idle(200); }); r.push(await bar());
  await P.ev(async () => { document.querySelector('.tr .big-btn').click(); await __t.idle(200); }); r.push(await bar());
  check('D1 390: the main button stays at the bottom of the screen before, during and after a set (scrolling does not move it), and 暫停或結束 is always there', r.every(okBar), r);
  await P.shot(path.join(OUT, 'rest-390.png'));
  r = await P.ev(async () => { document.querySelector('.tr-stop').click(); await __t.until(() => __t.modal()); const t = __t.modal().textContent; await __t.click('結束這次訓練', __t.modal()); await __t.until(() => document.querySelector('.fin-h')); await __t.frames(2); return { t, h1: document.querySelector('#main h1').textContent }; });
  const fin = await P.ev(() => { const ts = [...document.querySelectorAll('.fin-tiles .home-tile')], b = [...document.querySelectorAll('.nt-refl2 .btn')]; return { tiles: ts.map(t => [t.querySelector('b').textContent, t.querySelector('span').textContent]), rows: new Set(ts.map(t => Math.round(t.getBoundingClientRect().top))).size, cut: ts.some(t => t.scrollWidth > t.clientWidth + 1),
    list: Math.round(document.querySelector('.fin-row').getBoundingClientRect().bottom), H: innerHeight, refl: b.map(x => x.textContent), w: b.map(x => Math.round(x.getBoundingClientRect().width)), over: document.documentElement.scrollWidth - innerWidth }; });
  check('D2b 390: on the finish page the four numbers are one row of small boxes, so 今天做了什麼 is on the first screen; the reflection buttons say 錄心得 and 只錄聲音, the same width', eq(fin.tiles.slice(1), [['1/ 5', '完成的動作'], ['1', '總組數'], ['0', '影片和筆記']]) && fin.tiles[0][1] === '訓練時間' && fin.rows === 1 && !fin.cut && fin.list < fin.H && eq(fin.refl, ['錄心得', '只錄聲音']) && fin.w[0] === fin.w[1] && fin.over <= 0, fin);
  await P.shot(path.join(OUT, 'finish-390.png'));
  check('D2 暫停或結束 asks once (four exercises left), and 結束這次訓練 there lands on the finish page, which says what was done, not that it is complete', /還有 4 個動作沒做/.test(r.t) && r.h1 === '今天做了 1 組，辛苦了！', r);
  r = await P.ev(async () => { await __t.click('修改', document.querySelector('.fin-h')); const m = __t.modal(); const i0 = m.querySelector('.st-in'); i0.value = '9'; i0.dispatchEvent(new Event('change')); await __t.frames(2); const mark = m.querySelector('.saved-mark').textContent; await __t.click('好了', m); await __t.frames(2); const l = S.logs.get(location.hash.split('/')[2]); return { mark, reps: l.items[0].sets[0].reps, page: document.querySelector('.fin-row').textContent, bad: location.hash }; });
  check('D3 修改 on the finish page changes the set, says 已儲存, and the page shows the new number', r.mark === '已儲存' && r.reps === 9 && /9 下/.test(r.page), r);
  r = await P.ev(async () => { await __t.go('#/stats'); await __t.idle(300); const h = document.querySelector('#main .rbig, #main h1').textContent, t = document.querySelector('#main').textContent; const b = [...document.querySelectorAll('.rpanel .rlink')].find(x => x.textContent.trim() === '修改'); b.click(); await __t.until(() => document.querySelector('.rdetail .set-row'), 2000); await __t.idle(600); const y = document.querySelector('.rdetail .log-item').getBoundingClientRect().top; return { h, sum: /今天做了 1 組/.test(t), y, vh: innerHeight }; });   // 捲到那個動作那一格
  check('D4 the records page says 今天做了 1 組; 修改 beside the numbers opens the editor and brings it into view', r.sum && r.y >= -5 && r.y < r.vh, r);

  /* ---------- H 首頁那一條：直接結束也到完成頁 ---------- */
  r = await P.ev(async id => { const s = S.plans.get(id).sessions[1]; startSession(S.plans.get(id), s); await __t.until(() => document.querySelector('.tr .big-btn')); document.querySelector('.tr .big-btn').click(); await __t.idle(200); document.querySelector('.tr .big-btn').click(); await __t.idle(200); await __t.go('#/'); const b = document.querySelector('.banner').textContent; await __t.click('不做了，直接結束'); await __t.until(() => document.querySelector('.fin-h')); return { b, h1: document.querySelector('#main h1').textContent }; }, id);
  check('H1 the unfinished workout on the home page counts the exercise already started (1 / 5), and ending it there shows the finish page', /做了 1 \/ 5 個動作/.test(r.b) && /今天做了 1 組/.test(r.h1), r);
  /* ---------- R 第二輪新手測試（12-28，29 位模擬新手：中英日、長輩／成人／教練）卡住的地方 ---------- */
  // 換動作：相近的排最前面（原本「我的動作」照筆畫排，10 位有 4 位換成了排第一個的「呼吸」）
  r = await P.ev(async id => { await commitPlanImport(validatePlan(breathPlan(ymd()))); await __t.go(`#/plan/${id}/edit`);   // 新手教學會加的「呼吸 1 分鐘」：我的動作裡多一個「呼吸」
     const b = [...document.querySelectorAll('#main button')].filter(x => x.textContent.trim() === '換動作')[1]; b.click(); await __t.until(() => __t.modal()); await __t.frames(2);
    const m = __t.modal(), names = [...m.querySelectorAll('.pick-it b')].map(x => x.textContent), title = m.querySelector('h2').textContent; m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal());
    const inPlan = S.plans.get(id).sessions[0].items.map(i => exName(i.exerciseId)); return { title, first: names.slice(0, 10), n: names.length, breath: names.indexOf('呼吸'), mine: [...S.exercises.values()].map(e => e.name), inPlan, lastMine: names.filter(n => inPlan.includes(n)) }; }, id);
  check('R1 換動作 lists the similar exercises first: for 扶牆伏地挺身 the first ten are all push-ups; 呼吸 and the ones already in the plan are not among them', /把「扶牆伏地挺身」換成哪個動作/.test(r.title) && r.first.length === 10 && r.first.every(n => /伏地挺身/.test(n)) && !r.first.some(n => r.inPlan.includes(n)) && (r.breath < 0 || r.breath >= 10), r);

  // 一樣像的，簡單的在前（動作庫寫的難度；腳墊高、單手、跳的再往後）
  r = await P.ev(async () => { const plan = await commitPlanImport(validatePlan(matchImportDefs(textPlan('換換看\n1. 伏地挺身 3組x8下').raw)), {}); await __t.go(`#/plan/${plan.id}/edit`); [...document.querySelectorAll('#main button')].find(x => x.textContent.trim() === '換動作').click(); await __t.until(() => __t.modal()); await __t.frames(2);
    const m = __t.modal(), rows = [...m.querySelectorAll('.pick-it')].map(b => [b.querySelector('b').textContent, b.querySelector('span').textContent]); m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); await deletePlans([plan.id]);
    const lib = rows.filter(x => /^動作庫/.test(x[1])).map(x => x[0]); return { lib: lib.slice(0, 12), at: ['上斜伏地挺身', '下斜伏地挺身', '時鐘伏地挺身', '倒立伏地挺身'].map(n => lib.indexOf(n)) }; });
  check('R1b among equally similar ones the easier come first: for 伏地挺身 the library list starts with 跪姿伏地挺身 and 上斜伏地挺身; 下斜, then 時鐘, then 倒立 come later', eq(r.lib.slice(0, 2), ['跪姿伏地挺身', '上斜伏地挺身']) && r.at[0] < r.at[1] && r.at[1] < r.at[2] && (r.at[3] === -1 || r.at[2] < r.at[3]) && r.lib.slice(0, 8).every(n => !/倒立|單手|腳墊高|下斜/.test(n)), r);

  // 編輯課表：動作排最前面（原本要捲兩三下才看得到）；在下面的訓練日改東西，手指按的地方不會跑掉
  r = await P.ev(async id => { await __t.go(`#/plan/${id}/edit`); await __t.frames(3); window.scrollTo(0, 0); const main = document.querySelector('#main'), sw = [...main.querySelectorAll('button')].find(b => b.textContent.trim() === '換動作').getBoundingClientRect();
    const heads = [...main.querySelectorAll('h2')].map(h => h.textContent), name = main.querySelector('.page-head p').textContent, y = Math.round(sw.bottom), H = innerHeight;
    const link = [...main.querySelectorAll('label.check')].find(l => /每次訓練都做一樣的動作/.test(l.textContent)), out = { heads, name, y, H, link: !!link, jump: [] };
    const box = () => [...main.querySelectorAll('label.check input')].find(i => /每次訓練都做一樣的動作/.test(i.closest('label').textContent));
    box().scrollIntoView({ block: 'center' }); await __t.frames(3);
    for (let k = 0; k < 2; k++) { const a = box().getBoundingClientRect().top, n = main.querySelectorAll('[data-g]').length; box().click(); await __t.idle(300); await __t.frames(4); out.jump.push([n, main.querySelectorAll('[data-g]').length, Math.round(box().getBoundingClientRect().top - a)]); }
    const t = main.querySelector('input[aria-label="課表名稱"]'); t.value = '陳美 在家練'; t.dispatchEvent(new Event('change', { bubbles: true })); await __t.idle(200); out.renamed = main.querySelector('.page-head p').textContent; t.value = '陳美 居家'; t.dispatchEvent(new Event('change', { bubbles: true })); await __t.idle(200); return out; }, id);
  check('R1c 390: the editor starts with the exercises (the first 換動作 is on the first screen), then 訓練日, then 基本資料; the plan\'s name is under the title and follows a rename', r.name === '陳美 居家' && r.renamed === '陳美 在家練' && r.y < r.H && eq(r.heads.map(h => h.replace(/（.*/, '')), ['課表建議', '動作', '訓練日', '基本資料']), r);
  check('R1d ticking 每次訓練都做一樣的動作 off and on makes two exercise cards and one again above it, and the box stays under the finger', eq(r.jump.map(x => x.slice(0, 2)), [[1, 2], [2, 1]]) && r.jump.every(x => Math.abs(x[2]) <= 2), r.jump);

  // 新的空白課表：建好就開挑動作的清單；還沒有動作的時候課表頁給「去加動作」，不是按了沒反應的「開始訓練」
  r = await P.ev(async () => { await __t.go('#/plans'); openAddPlan({ date: null }); await __t.until(() => __t.modal()); const m1 = __t.modal(); m1.querySelectorAll('.add-way')[2].click(); await __t.until(() => __t.modal() && __t.modal() !== m1); await __t.click('建立，開始排動作', __t.modal());
    await __t.until(() => /^#\/plan\/.+\/edit$/.test(location.hash) && __t.modal() && /加入動作/.test(__t.modal().textContent), 4000); const pid = location.hash.split('/')[2], pick = __t.modal().querySelector('h2').textContent, n = document.querySelectorAll('#modal-root .modal').length;
    __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); await __t.go('#/plan/' + pid); await __t.frames(2);
    const main = document.querySelector('#main'), a = main.querySelector('a.btn-primary'), out = { pick, n, items: S.plans.get(pid).sessions[0].items.length, a: a && [a.textContent, a.getAttribute('href') === `#/plan/${pid}/edit`], start: [...main.querySelectorAll('button')].some(b => b.textContent.trim() === '開始訓練') };
    await __t.go(`#/plan/${pid}/edit`); await __t.idle(300); out.again = !!__t.modal(); await deletePlans([pid]); await __t.go('#/plans'); return out; });
  check('R2 a new blank plan opens the exercise list at once (only that once); while it has no exercises the plan page offers 去加動作, not a 開始訓練 that starts nothing', r.pick === '加入動作' && r.n === 1 && r.items === 0 && eq(r.a, ['去加動作', true]) && !r.start && !r.again, r);

  // 「哪一週的課表」：選了哪一天就留在那一天，旁邊寫那一週是幾號到幾號（本來自己跳回週一，16 位教練有 9 位選了今天，格子還是週一）
  r = await P.ev(async () => { const wed = ymd(addDays(mondayOf(new Date()), 9)), mon = ymd(addDays(mondayOf(new Date()), 7)), out = { wed, mon };
    const say = m => `${parseYmd(m).getMonth() + 1}/${parseYmd(m).getDate()} – ${addDays(parseYmd(m), 6).getMonth() + 1}/${addDays(parseYmd(m), 6).getDate()}`, put = async (el, v) => { el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await __t.idle(200); };
    const f = root => ({ el: root.querySelector('input[aria-label="哪一週的課表"]'), span: root.querySelector('.wk-span') });
    openNewPlan(); await __t.until(() => __t.modal()); const m = __t.modal(), w = f(m); out.first = [w.el.value === ymd(), w.span.textContent === say(ymd(mondayOf(new Date())))];
    await put(w.el, wed); out.picked = [w.el.value, w.span.textContent === say(mon), m.querySelector('input[aria-label="課表名稱"]').value === weekTitle(mon)];
    await __t.click('建立，開始排動作', m); await __t.until(() => /^#\/plan\/.+\/edit$/.test(location.hash) && __t.modal(), 4000); const pid = location.hash.split('/')[2]; __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal());
    out.plan = S.plans.get(pid).weekOf; const e = f(document.querySelector('#main')); out.edit = [e.el.value, e.span.textContent === say(mon)];
    await put(e.el, ymd()); out.moved = [e.el.value === ymd(), S.plans.get(pid).weekOf === ymd(mondayOf(new Date())), e.span.textContent === say(ymd(mondayOf(new Date())))]; out.over = document.documentElement.scrollWidth - innerWidth;
    await deletePlans([pid]); await __t.go('#/plans'); return out; });
  check('R2b the week field keeps the day that was picked and shows that week beside it; the plan is saved under its Monday, in the new-plan window and on the edit page', r.first.every(Boolean) && eq(r.picked, [r.wed, true, true]) && r.plan === r.mon && eq(r.edit, [r.mon, true]) && r.moved.every(Boolean) && r.over <= 0, r);

  // 今天有排課表：首頁的「直接開始」是按鈕，不是最下面的小字（12 位只有 2 位找到）
  const rid = await P.ev(async () => { const plan = await commitPlanImport(validatePlan(matchImportDefs(textPlan('週末快練\n1. 深蹲 2組x10下\n2. 伏地挺身 2組x8下\n3. 棒式 30秒 2組').raw)), {}); await assignTraining(ymd(), plan, plan.sessions[0]); return plan.id; });
  const homeBtns = () => P.ev(async () => { await __t.go('#/plans'); await __t.go('#/'); await __t.frames(3); const row = document.querySelector('.home-head .aip-start');
    return { bs: [...row.querySelectorAll('.btn')].map(b => { const x = b.getBoundingClientRect(); return [b.textContent.trim(), Math.round(x.width), Math.round(x.top)]; }), link: [...document.querySelectorAll('#main .date-link')].map(b => b.textContent).filter(t => /直接開始/.test(t)).length, over: document.documentElement.scrollWidth - innerWidth }; });
  r = await homeBtns();
  check('R3 390: with a workout planned today, 直接開始 is a button on the home page (under 開始訓練, beside 新增紀錄 and as wide), and the small link at the bottom is gone', eq(r.bs.map(b => b[0]), ['開始訓練', '直接開始', '新增紀錄']) && r.bs[1][1] === r.bs[2][1] && r.bs[1][2] === r.bs[2][2] && r.bs[0][2] < r.bs[1][2] && r.bs[0][1] > r.bs[1][1] * 1.9 && !r.link && r.over <= 0, r);
  await P.shot(path.join(OUT, 'home-planned-390.png'));
  await P.size(1280, 800); r = await homeBtns(); await P.size(390, 844);
  check('R4 1280: the three buttons are in one row, all the same width', eq(r.bs.map(b => b[0]), ['開始訓練', '直接開始', '新增紀錄']) && r.bs.every(b => b[1] === r.bs[0][1] && b[2] === r.bs[0][2]) && !r.link && r.over <= 0, r);

  // 一個動作做完（後面還有動作）：「下一個動作」旁邊有一樣大的「結束訓練」（12 位有 6 位看到「做完了」就停在這一頁）
  const wrapRow = () => P.ev(() => { const row = document.querySelector('.tr .wr-two'); return { h1: (document.querySelector('.rs-done-h') || {}).textContent, over: document.documentElement.scrollWidth - innerWidth,
    bs: row ? [...row.querySelectorAll('.big-btn')].map(b => { const x = b.getBoundingClientRect(); return [b.textContent, Math.round(x.width), Math.round(x.left), Math.round(x.top), Math.round(innerHeight - x.bottom)]; }) : [] }; });
  await P.ev(async id => { const p = S.plans.get(id); startSession(p, p.sessions[0]); await __t.until(() => document.querySelector('.tr .big-btn')); await __t.idle(200);
    for (let i = 0; i < 6 && !document.querySelector('.rs-done-h'); i++) { document.querySelector('.tr .big-btn').click(); await __t.idle(250); } }, rid);
  r = await wrapRow();
  check('R5 390: after the last set of an exercise (做完了), 結束訓練 sits beside 下一個動作 at the bottom of the screen, the same size', r.h1 === '做完了' && r.bs.length === 2 && /^下一個動作/.test(r.bs[0][0]) && r.bs[1][0] === '結束訓練' && r.bs[0][1] === r.bs[1][1] && r.bs[0][3] === r.bs[1][3] && r.bs[1][2] < r.bs[0][2] && r.bs[1][4] >= 0 && r.bs[1][4] < 40 && r.over <= 0, r);
  await P.shot(path.join(OUT, 'exercise-done-390.png'));
  await P.size(1280, 800); r = await wrapRow(); await P.size(390, 844);
  check('R6 1280: the two are one above the other, the same width, 下一個動作 first', r.bs.length === 2 && r.bs[0][1] === r.bs[1][1] && r.bs[0][2] === r.bs[1][2] && r.bs[0][3] < r.bs[1][3] && r.over <= 0, r);
  r = await P.ev(async () => { document.querySelector('.tr .wr-two [data-end]').click(); await __t.until(() => __t.modal()); const ask = __t.modal().textContent; await __t.click('結束訓練', __t.modal()); await __t.until(() => document.querySelector('.fin-h')); await __t.frames(2);
    const l = S.logs.get(location.hash.split('/')[2]); return { ask, fin: document.querySelector('#main h1').textContent, status: l && l.status, sets: l && l.items.map(i => i.sets.length) }; });
  check('R7 that 結束訓練 asks once (two exercises left) and ends the workout: the record is done, with the two sets', /還有 2 個動作沒做/.test(r.ask) && r.status === 'done' && eq(r.sets, [2, 0, 0]) && /今天做了 2 組/.test(r.fin), r);
  r = await homeBtns();
  check('R8 390: after that the home page says 再做一次, with 直接開始 under it, the same width', eq(r.bs.map(b => b[0]), ['再做一次', '直接開始']) && r.bs[0][1] === r.bs[1][1] && r.bs[0][2] < r.bs[1][2] && r.over <= 0, r);

  /* ---------- F 沒有課表、直接開始練完：完成頁和首頁都可以存成課表 ---------- */
  r = await P.ev(async () => { await deletePlans([...S.plans.keys()]); const ex = [...S.exercises.values()][0], at = nowISO();
    const log = { id: uid('log'), planId: null, sessionId: null, free: true, planTitle: '', sessionTitle: '直接開始', date: ymd(), startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, items: [{ exerciseId: ex.id, name: ex.name, bodyParts: [], planned: null, phase: 'wrap', done: true, startedAt: at, endedAt: at, sets: [{ startedAt: at, endedAt: at, elapsedSec: 9, reps: 8, durationSec: null, weightKg: 0 }], note: '', videoIds: [] }] };
    for (const l of [...S.logs.keys()]) S.logs.delete(l); S.logs.set(log.id, log); await persist('logs', log); await __t.go('#/train/' + log.id); await __t.until(() => document.querySelector('.fin-h')); const fin = document.querySelector('.fin-h').textContent;
    await __t.go('#/'); await __t.frames(2); const b = document.querySelector('.home .banner'); return { fin, home: b && b.textContent }; });
  check('F1 a workout done without a plan can be saved as a plan from the finish page and from the home page', /存成課表/.test(r.fin) && /今天做了 1 組/.test(r.home || '') && /存成課表/.test(r.home || ''), r);
  await P.shot(path.join(OUT, 'home-free-390.png'));
  /* ---------- W 首頁那一排七天：每一格的日期都是一行（1280 寬時「今天・12/29」以前會變兩行，整排變高） ---------- */
  const weeks = await Promise.all(['zh', 'en', 'ja'].map(async lang => {
    const G = await open(path.join(SITE_DIR, '運動筆記.html') + '?lang=' + lang, 'naivewk' + lang, { plans: 0 }); const out = [];
    await G.ev(async () => { await commitPlanImport(validatePlan(textPlan('腿和核心\n週二\n1. 徒手深蹲 3組x10下').raw)); const p = [...S.plans.values()][0]; await assignTraining(ymd(), p, p.sessions[0]); await __t.go('#/'); });
    for (const w of [900, 1024, 1180, 1280, 1366, 1728]) { await G.size(w, 900); out.push(await G.ev(async w => { await __t.frames(2); const bs = [...document.querySelectorAll('.wk-btn')], ds = bs.map(b => b.querySelector('.d')), line = d => parseFloat(getComputedStyle(d).fontSize) * 1.9;
      return { w, n: bs.length, tall: ds.filter(d => d.getBoundingClientRect().height > line(d)).map(d => d.textContent), cut: ds.filter(d => { const r = document.createRange(); r.selectNodeContents(d); return r.getBoundingClientRect().right > d.parentElement.getBoundingClientRect().right - 2; }).map(d => d.textContent), small: ds.some(d => parseFloat(getComputedStyle(d).fontSize) < 12.5) }; }, w)); }
    const errs = G.errs.slice(); await G.close(); return { lang, out, errs };
  }));
  check('W1 the seven days on the home page: the date is one line in every box, not cut and not tiny, in the three languages from 900 to 1728 wide', weeks.every(x => x.errs.length === 0 && x.out.every(o => o.n === 7 && !o.tall.length && !o.cut.length && !o.small)), weeks);

  check('Z1 no errors on the page', P.errs.length === 0, P.errs);
  await P.close();
  console.log(`\n${pass} 項通過，${fail} 項沒過`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

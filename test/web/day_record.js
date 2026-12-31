// 新手測試（12-28，第七輪）找到的：
// A 今天的課表要改到明天：日期旁邊「改到別天」，選一天就換過去；那一天已經排了別的，兩天對調。編輯課表選的是「平常星期幾」，旁邊看得到真的排在哪幾天。
// C 做過的那一天：每個動作寫實際做的（不是課表排的），點了到那一天的紀錄、直接看那個動作；「修改昨天的紀錄」在日期旁邊（還沒做的那一天是「改到別天」）；沒有照片的放姿勢圖，不寫「還沒錄」。
// D 改紀錄：「已儲存」留著，最下面「改好了」回到剛剛那一天；右邊那一塊的「修改」捲到那個動作。
// E 紀錄頁：依日期／依重量、看每一次的紀錄，畫面停在原來的地方；長條上的黑框捲動就收起來。
// G 日子的頓號不會在一行的開頭；H 紀錄表的日期點了到那一天。
// J 編輯課表：幾組、幾下（幾秒、幾公斤）直接在那一列打；選了平常星期幾、還沒排的，按鈕寫排到哪一天（第三十九輪新手測試）。
// 只開本機的網頁（沒有登入、沒有後端、沒有鏡頭）；課表和紀錄是編的；瀏覽器是靜音的無頭 Chrome。
//   node test/web/day_record.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('day_record');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !ok ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* 一份一次訓練的課表、一份兩次的；昨天做過一份（數字和課表不一樣、最後一個沒做），前天排了沒做，四天前同一天做了兩次 */
const SETUP = async () => {
  const txt = e => e ? e.textContent.trim() : null, d = n => ymd(addDays(new Date(), n));
  const one = await commitPlanImport(validatePlan(textPlan('週末快練\n深蹲 3x10\n伏地挺身 3x8\n奶奶抬腿 2x10').raw)), two = await commitPlanImport(validatePlan(textPlan('早晚練\n弓箭步 2x10\n深蹲 2x5').raw));
  S.logs.clear(); S.schedule.clear();
  const mk = (id, plan, day, hour, sets) => { const se = plan.sessions[0], at = `${day}T0${hour}:00:00.000Z`; const l = { id, date: day, startedAt: at, endedAt: `${day}T0${hour}:20:00.000Z`, planId: plan.id, sessionId: se.id, planTitle: plan.title, sessionTitle: se.title, status: 'done', note: '',
    items: se.items.map((it, i) => ({ exerciseId: it.exerciseId, name: exName(it.exerciseId), planned: { sets: it.sets, reps: it.reps, durationSec: null, weightKg: 0 }, sets: sets[i].map(x => ({ reps: x[0], weightKg: x[1], durationSec: null, startedAt: at, endedAt: at })), note: '', videoIds: [], done: !!sets[i].length, skipped: !sets[i].length })) }; S.logs.set(id, l); };
  mk('Ly', one, d(-1), 2, [[[12, 10], [12, 10], [10, 10]], [[8, 0], [8, 0], [8, 0]], []]);
  mk('La', one, d(-4), 1, [[[10, 8], [10, 8], [10, 8]], [[8, 0]], [[10, 0]]]); mk('Lb', two, d(-4), 3, [[[10, 0], [10, 0]], [[5, 20], [5, 20]]]);
  for (let i = 5; i < 20; i++) mk('L' + i, one, d(-i), 2, [[[10, 5 + i % 3], [9, 5]], [[8, 0]], [[10, 0]]]);
  for (const l of S.logs.values()) await persist('logs', l);
  const put = (n, p) => S.schedule.set(d(n), { planId: p.id, sessionId: p.sessions[0].id }); put(-1, one); put(-2, one); put(0, one); put(3, two); await saveSchedule();
  window.__D = d; window.__one = one; window.__two = two;
  window.__home = async n => { homeSel.date = d(n); if (location.hash === '#/') route(); else await __t.go('#/'); await __t.until(() => document.querySelector('#main .home-title')); await __t.frames(2);
    const hb = [...document.querySelectorAll('.home-head .btn')];
    return { eyebrow: txt(document.querySelector('.home-eyebrow')), move: txt(document.querySelector('.home-when')), h1: txt(document.querySelector('.home h1')), btns: hb.map(txt), w: hb.map(b => Math.round(b.getBoundingClientRect().width)), foot: [...document.querySelectorAll('.home-foot > *')].map(txt),
      tiles: [...document.querySelectorAll('.home-tile')].map(txt), cards: [...document.querySelectorAll('.hx-row')].map(r => [txt(r.querySelector('.hx-name b')), txt(r.querySelector('.hx-rx')), r.querySelector('.hx-thumb').className.replace('hx-thumb', '').trim(), txt(r.querySelector('.hx-thumb'))]) }; };
  window.__sched = () => [...S.schedule].map(([k, v]) => [Math.round((parseYmd(k) - parseYmd(d(0))) / 864e5), v.planId === one.id ? 'one' : 'two']).sort((a, b) => a[0] - b[0]).map(x => x.join(':')).join(' ');
  window.__move = async (n, to) => { await __home(n); document.querySelector('.home-when').click(); await __t.until(() => __t.modal()); const m = __t.modal(), i = m.querySelector('input[type=date]'), out = { title: txt(m.querySelector('h2')), def: Math.round((parseYmd(i.value) - parseYmd(d(0))) / 864e5), btns: [...m.querySelectorAll('.modal-foot button')].map(txt) };
    if (to != null) { i.value = d(to); i.dispatchEvent(new Event('change', { bubbles: true })); } out.note = txt(m.querySelector('.stack > .small')); [...m.querySelectorAll('.modal-foot button')].pop().click(); await __t.until(() => !__t.modal()); await __t.frames(2);
    return { ...out, sched: __sched(), at: Math.round((parseYmd(homeSel.date) - parseYmd(d(0))) / 864e5), h1: txt(document.querySelector('.home h1')) }; };
  window.__rec = () => ({ hash: location.hash, day: statsState.day, h2: txt(document.querySelector('.rpanel h2')), link: (document.querySelector('.rpanel h2 a') || {}).hash, sets: [...document.querySelectorAll('.rpanel .rset b')].map(txt), open: document.querySelectorAll('.rsess-open').length });
};
(async () => {
  const P = await open(path.join(SITE_DIR, '運動筆記.html'), 'day_record', { plans: 0, w: 390, h: 844 }); await P.ev(SETUP);

  /* ---------- A 改到別天 ---------- */
  let r = { today: await P.ev(() => __home(0)), missed: await P.ev(() => __home(-2)), done: await P.ev(() => __home(-1)), rest: await P.ev(() => __home(1)), next: await P.ev(() => __home(3)) };
  check('A1 改到別天 sits by the date on every planned day that is not done yet, and only there', r.today.move === '改到別天' && r.missed.move === '改到別天' && r.next.move === '改到別天' && /^修改(今天|昨天|前天|\s*\d+\/\d+\s*)的紀錄$/.test(r.done.move) && r.rest.move === null && /^今天・.+改到別天$/.test(r.today.eyebrow), r);
  r = await P.ev(async () => { const plan = __one; startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('.tr')); await __t.frames(2); const x = await __home(0); for (const l of [...S.logs.values()]) if (l.status !== 'done') { S.logs.delete(l.id); await DB.del('logs', l.id); } return x; });
  check('A2 not while that workout is under way', r.btns[0] === '繼續訓練' && r.move === null, r);
  r = await P.ev(() => __move(0));
  check('A3 the next free day is already chosen; one press moves it, today is free and the new day is shown', r.title === '改到別天｜週末快練' && r.def === 1 && eq(r.btns, ['取消', '改到這一天']) && r.note === '' && r.sched === '-2:one -1:one 1:one 3:two' && r.at === 1 && r.h1 === '週末快練', r);
  r = await P.ev(() => __move(1, 3));
  check('A4 a day that already has a workout: it says where that one goes, and the two days swap', /那一天的「早晚練」會換到/.test(r.note) && r.sched === '-2:one -1:one 1:two 3:one' && r.at === 3, r);
  r = await P.ev(() => __move(-2, 1));
  check('A5 a missed day in the past: the workout moves to a day from today on, and takes the place of what was there', /排進去會換掉/.test(r.note) && r.sched === '-1:one 1:one 3:one' && r.at === 1, r);
  r = await P.ev(async () => { await __home(3); document.querySelector('.home-when').click(); await __t.until(() => __t.modal()); const m = __t.modal(), i = m.querySelector('input[type=date]'); i.value = __D(-3); __toasts.length = 0; [...m.querySelectorAll('.modal-foot button')].pop().click(); await __t.frames(3); const o = { min: i.min === __D(0), open: !!__t.modal(), say: __toasts.join(), sched: __sched() }; m.querySelector('.modal-foot button').click(); await __t.until(() => !__t.modal()); return o; });
  check('A6 it can not be moved into the past', r.min && r.open && /已經過去的日子不能排/.test(r.say) && r.sched === '-1:one 1:one 3:one', r);

  r = await P.ev(async () => { const o = await __move(3, 1); S.schedule.set(__D(3), { ...S.schedule.get(__D(1)) }); await saveSchedule(); return o; });
  check('A7 onto a day that already has this very workout: it says so, and the day it came from is free (they do not just change places)', /已經排了這一次訓練/.test(r.note) && r.sched === '-1:one 1:one' && r.at === 1, r);

  /* ---------- B 編輯課表的訓練日 ---------- */
  r = await P.ev(async () => {
    await __t.go('#/plan/' + __one.id + '/edit'); await __t.until(() => document.querySelector('.sess-row')); const row = () => document.querySelector('.sess-row'), day = row().querySelector('select'), T = e => e.textContent.replace(/\s+/g, ' ').trim();
    const o = { labels: [...row().querySelectorAll('label')].map(T), none: T(day.options[0]), when: T(row().querySelector('.sess-when')) }; __toasts.length = 0; day.value = 'tue'; day.dispatchEvent(new Event('change', { bubbles: true })); await __t.frames(3); o.say = __toasts.join(); o.sched = __sched();
    row().querySelector('.sess-when .btn').click(); await __t.until(() => __t.modal()); const m = __t.modal(); o.title = T(m.querySelector('h2')); const i = m.querySelector('input[type=date]'); i.value = __D(5); i.dispatchEvent(new Event('change', { bubbles: true })); [...m.querySelectorAll('.modal-foot button')].pop().click(); await __t.frames(4);
    for (let k = 0; k < 3 && __t.modal(); k++) { (__t.modal().querySelector('.modal-x') || __t.modal().querySelector('button')).click(); await __t.sleep(200); } o.after = T(document.querySelector('.sess-when')); o.last = fmtDate(__D(5)); o.sched2 = __sched(); return o; });
  check('B1 the weekday is called 平常星期幾 and says so when it is saved; the calendar does not move, and the days it is really on are written below', r.labels[1] === '平常星期幾' && r.none === '不固定' && /^排到日期 ?排在 /.test(r.when) && /平常(週|星期)二練/.test(r.say) && r.sched === '-1:one 1:one 3:one', r);
  check('B2 排到日期 is right there, for this workout; the line below shows the new day', /^排到日期｜/.test(r.title) && r.after.includes(r.last) && /5:one/.test(r.sched2), r);

  r = await P.ev(async () => { const main = document.querySelector('#main'), all = [...main.querySelectorAll('a.btn')].filter(a => a.textContent.trim() === '改好了'), end = main.querySelector('.pe-end a'), add = [...main.querySelectorAll('button')].filter(b => /加入動作/.test(b.textContent)).pop();
    const o = { n: all.length, last: all[all.length - 1] === end, below: end.getBoundingClientRect().top > add.getBoundingClientRect().bottom }; end.click(); await __t.until(() => location.hash === '#/plan/' + __one.id); o.hash = location.hash; o.want = '#/plan/' + __one.id; return o; });
  check('B3 改好了 is on top and once more at the very bottom, under 加入動作; it goes back to the plan', r.n === 2 && r.last && r.below && r.hash === r.want, r);

  /* ---------- C 做過的那一天 ---------- */
  r = await P.ev(() => __home(-1));
  check('C1 a done day: 修改昨天的紀錄 by the date, where 改到別天 is before it is done, and not a second time at the bottom', eq(r.btns, ['再做一次']) && /（.）修改昨天的紀錄$/.test(r.eyebrow) && !r.foot.some(x => /^修改/.test(x)) && r.foot.includes('編輯課表'), r);
  check('C2 the cards say what was really done, with the weight; the one left out says 沒有做', eq(r.cards.map(c => c[1]), ['3 組：12、12、10 下・10 公斤', '3 組，每組 8 下', '沒有做']), r.cards);
  check('C3 no card says 還沒錄: the posture drawing where there is no photo, a plain icon where there is no standard either', r.cards.every(c => c[3] === '') && r.cards[0][2] === 'pose' && r.cards[2][2] === 'none', r.cards);
  check('C4 the total is only what was lifted when the plan has no weight', r.tiles.some(t => /^340 ?總量 公斤$/.test(t)), r.tiles);
  await P.shot(path.join(OUT, 'done-390.png'));
  r = await P.ev(async () => { const o = {}; document.querySelectorAll('.hx-row')[1].click(); await __t.until(() => document.querySelector('.rpanel h2')); await __t.sleep(700); o.a = __rec(); const e = document.querySelector('.rsets + .rlink').getBoundingClientRect(); o.see = e.top > 0 && e.bottom <= innerHeight;
    await __home(-1); document.querySelectorAll('.hx-row')[2].click(); await __t.until(() => /^#\/exercise\//.test(location.hash)); o.b = location.hash; return o; });
  check('C5 a tap on a card opens the record of that day on that exercise, 修改 in view; its name leads to the exercise', r.a.hash === '#/stats' && r.a.h2 === '伏地挺身' && eq(r.a.sets, ['8 下', '8 下', '8 下']) && /^#\/exercise\//.test(r.a.link) && r.see, r);
  check('C6 the one that was not done still opens the exercise', /^#\/exercise\//.test(r.b), r.b);
  r = await P.ev(async () => { S.schedule.set(__D(-4), { planId: __two.id, sessionId: __two.sessions[0].id }); const h = await __home(-4); [...document.querySelectorAll('.hx-row')].find(x => x.textContent.includes('深蹲')).click(); await __t.until(() => document.querySelector('.rpanel h2')); await __t.frames(3); const o = { h, r: __rec() }; S.schedule.delete(__D(-4)); return o; });
  check('C7 two workouts on one day: the right one is opened, on that exercise', r.r.open === 1 && r.r.h2 === '深蹲' && eq(r.r.sets, ['5 下', '5 下']), r);
  r = await P.ev(async () => { const tops = () => ['.home-eyebrow', '.home h1', '.home-head .btn', '.home-tiles', '.hx-row'].map(q => Math.round(document.querySelector(q).getBoundingClientRect().top + scrollY)); S.schedule.set(__D(0), { planId: __one.id, sessionId: __one.sessions[0].id }); const a = await __home(0), o = { before: a.eyebrow, t0: tops() };
    const l = { ...S.logs.get('Ly'), id: 'Lt', date: __D(0), startedAt: __D(0) + 'T00:10:00.000Z', endedAt: __D(0) + 'T00:20:00.000Z' }; S.logs.set('Lt', l); const b = await __home(0); o.after = b.eyebrow; o.btns = b.btns; o.t1 = tops(); S.logs.delete('Lt'); S.schedule.delete(__D(0)); return o; });
  check('C8 today, done: 改到別天 turns into 修改今天的紀錄 in the same place, with the same two buttons as ever', /改到別天$/.test(r.before) && /修改今天的紀錄$/.test(r.after) && eq(r.btns, ['再做一次', '直接開始']) && eq(r.t0.slice(0, 2), r.t1.slice(0, 2)), r);

  /* ---------- D 改紀錄 ---------- */
  r = await P.ev(async () => { await __home(-1); document.querySelector('.home-when').click(); await __t.until(() => document.querySelector('.rdetail .st-in')); await __t.sleep(700); const it = document.querySelector('.log-item'), y = () => [...document.querySelectorAll('.log-item')].map(e => Math.round(e.getBoundingClientRect().height)).join(), a = y();
    const i0 = it.querySelector('.st-in'); i0.value = '13'; i0.dispatchEvent(new Event('change')); await __t.sleep(3200); const m = it.querySelector('.saved-mark'), done = [...document.querySelectorAll('.logcard .btn-primary')].map(b => b.textContent); const o = { mark: m.textContent, same: a === y(), done }; document.querySelector('.logcard .btn-primary').click(); await __t.until(() => document.querySelector('.hx-row')); await __t.frames(2);
    return { ...o, hash: location.hash, back: homeSel.date === __D(-1), rx: document.querySelector('.hx-rx').textContent, state: statsState.back }; });
  check('D1 after a change 已儲存 stays, and nothing moves', r.mark === '已儲存' && r.same, r);
  check('D2 改好了 goes back to that day, which shows the new number', eq(r.done, ['改好了']) && r.hash === '#/' && r.back && /13、12、10 下/.test(r.rx) && !r.state, r);
  r = await P.ev(async () => { document.querySelectorAll('.hx-row')[1].click(); await __t.until(() => document.querySelector('.rsets + .rlink')); await __t.sleep(500); document.querySelector('.rsets + .rlink').click(); await __t.sleep(1300); const it = document.querySelectorAll('.log-item')[1], e = it.getBoundingClientRect(), o = { top: Math.round(e.top), h: innerHeight, clear: it.contains(document.elementFromPoint(e.left + 20, e.top + 20)) }; const b = it.querySelector('.st-in'); b.value = '19'; b.dispatchEvent(new Event('change')); await __t.sleep(100); o.name = it.querySelector('.lc-nm').textContent; document.querySelector('.logcard .btn-primary').click(); await __t.until(() => !document.querySelector('.rdetail'), 3000); await __t.sleep(500);
    const s = document.querySelector('.rsets'), z = s.getBoundingClientRect(); return { ...o, hash: location.hash, gone: !document.querySelector('.rdetail'), h2: document.querySelector('.rpanel h2').textContent, set: s.querySelector('b').textContent, see: z.top > 0 && z.bottom <= innerHeight }; });
  check('D3 修改 beside an exercise scrolls to that exercise; 改好了 closes the editor and goes back to where 修改 was pressed: the same exercise, its sets on the screen with the new number', r.top >= 0 && r.top < r.h / 3 && r.clear && r.hash === '#/stats' && r.gone && r.h2.startsWith(r.name) && r.set === '19 下' && r.see, r);

  /* ---------- E 紀錄頁停在原來的地方 ---------- */
  r = await P.ev(async () => { const ex = __one.sessions[0].items[0].exerciseId; Object.assign(statsState, { tab: 'all', unit: 'ex', exId: ex, detail: false, by: 'date', list: false, day: null }); route(); await __t.until(() => document.querySelector('.rpanel .seg')); await __t.frames(3); const T = (sel, t) => [...document.querySelectorAll(sel)].find(b => b.textContent.trim() === t), o = {};
    T('#main button', '依重量').scrollIntoView({ block: 'center' }); await __t.frames(2); o.y0 = Math.round(scrollY); const col = () => document.querySelector('.rpanel svg g[tabindex], .rpanel [role=img][tabindex], .rpanel .bar, .rpanel svg g');
    T('#main button', '依重量').click(); await __t.sleep(250); o.y1 = Math.round(scrollY); showTip(tipNode('9'), 100, 100); T('#main button', '依日期').click(); await __t.sleep(100); o.tip1 = tipEl.hidden;
    T('#main button', '看每一次的紀錄').scrollIntoView({ block: 'center' }); await __t.frames(2); o.y2 = Math.round(scrollY); T('#main button', '看每一次的紀錄').click(); await __t.sleep(250); o.y3 = Math.round(scrollY); o.rows = document.querySelectorAll('.rpanel table tbody tr, #main table tbody tr').length;
    showTip(tipNode('9'), 100, 100); await __t.frames(1); o.tip2 = tipEl.hidden; scrollBy(0, 30); await __t.sleep(150); o.tip3 = tipEl.hidden; return o; });
  check('E1 依重量 and 看每一次的紀錄 leave the page where it was', r.y0 > 0 && Math.abs(r.y1 - r.y0) <= 2 && r.y2 > 0 && Math.abs(r.y3 - r.y2) <= 2 && r.rows >= 15, r);
  check('E2 the black label on a chart goes away when the chart is drawn again and when the page scrolls', r.tip1 && !r.tip2 && r.tip3, r);

  /* ---------- H 日期點了到那一天 ---------- */
  r = await P.ev(async () => { const o = {}, day = document.querySelector('#main table tbody .date-link'); o.t = day.textContent; day.click(); await __t.until(() => document.querySelector('.rpanel .rset')); await __t.frames(2); o.a = __rec();
    const ex = __one.sessions[0].items[1].exerciseId; await __t.go('#/exercise/' + ex); await __t.until(() => document.querySelector('.ex-tabs')); [...document.querySelectorAll('#main .rtab')].pop().click(); await __t.until(() => document.querySelector('#main table .date-link')); document.querySelectorAll('#main table .date-link')[1].click(); await __t.until(() => document.querySelector('.rpanel h2') && location.hash === '#/stats'); await __t.frames(3); o.b = __rec(); o.d1 = __D(-1); o.d4 = __D(-4); return o; });
  check('H1 the dates in 看每一次的紀錄 and in the exercise’s own table open that day, on that exercise', r.a.day === r.d1 && r.a.h2 === '深蹲' && r.b.day === r.d4 && r.b.h2 === '伏地挺身' && r.b.open === 1, r);

  /* ---------- G 日子怎麼排 ---------- */
  r = await P.ev(async () => { for (let i = 6; i < 14; i++) S.schedule.set(__D(i), { planId: __one.id, sessionId: __one.sessions[0].id }); await __t.go('#/plan/' + __one.id); await __t.until(() => document.querySelector('.plan-days')); await __t.frames(2);
    const lines = document.querySelectorAll('.plan-days').length, bad = []; for (const s of document.querySelectorAll('.plan-days .nowrap')) if (s.getClientRects().length !== 1 || !/^\d/.test(s.textContent)) bad.push(s.textContent); return { lines, head: document.querySelectorAll('.page-head .plan-days').length, bad, n: document.querySelectorAll('.plan-days .nowrap').length, wide: document.documentElement.scrollWidth <= innerWidth }; });
  check('G1 the comma stays with the day before it, on the same line; a plan with one workout lists its days once', r.head === 0 && r.lines >= 1 && r.n >= 4 && !r.bad.length && r.wide, r);


  /* ---------- I 球下面那一行：做了幾下，不用點進去 ---------- */
  r = await P.ev(async () => {
    const it = (sets, planned) => ({ planned, sets: sets.map(x => Array.isArray(x) ? { durationSec: x[0], reps: null } : { reps: x, durationSec: null }) }), p = { sets: 3, reps: 10, durationSec: null }, t = { sets: 3, reps: null, durationSec: 30 };
    const say = x => ballText(x).replace(/\u00a0/g, ' '), o = { a: [[12, 11, 9], [10, 10, 10], [15], [12, 10, 8, 10, 12], [12, 0, 9]].map(a => say(it(a, p))), b: [[[30], [30]], [[40], [30]], [[20], [30], [40], [50]]].map(a => say(it(a, t))), c: say(it([10, [30]], null)) };
    Object.assign(statsState, { tab: 'today', unit: 'ex', day: __D(-1), who: null, pick: 0, detail: false, showEdit: false, list: false, dopen: null, dsel: null }); if (location.hash === '#/stats') refresh(); else await __t.go('#/stats'); await __t.until(() => document.querySelector('.rdone-it')); await __t.frames(2);
    o.page = [...document.querySelectorAll('#main .rdone-it')].map(b => [b.querySelector('b').textContent, b.querySelector(':scope > span').textContent.replace(/\u00a0/g, ' ')]);
    o.over = [...document.querySelectorAll('#main .rdone-it > span')].some(e => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline'); return o; });
  check('I1 the line under each ball says how many: each set when there are up to three, "3 組 × 10 下" when all are the same, a range for four or more; only the number of sets when one was not counted or reps and seconds are mixed',
    eq(r.a, ['12、11、9 下', '3 組 × 10 下', '15 下', '5 組 × 8–12 下', '3 組']) && eq(r.b, ['2 組 × 30 秒', '40、30 秒', '4 組 × 20–50 秒']) && r.c === '2 組' && eq(r.page, [['深蹲', '13、12、10 下'], ['伏地挺身', '19、8、8 下']]) && !r.over, r);
  /* ---------- J 編輯課表：一列裡直接打數字；選了平常星期幾、還沒排到日期 ---------- */
  r = await P.ev(async () => {
    const T = e => e.textContent.replace(/\s+/g, ' ').trim(), p = await commitPlanImport(validatePlan(textPlan('隨手練\n深蹲 3x10\n棒式 30秒 2組\n啞鈴肩推 3x8').raw)), se = p.sessions[0]; se.day = ''; se.items[2].weightKg = 7.5; await persist('plans', p); window.__p3 = p;
    await __t.go('#/plan/' + p.id + '/edit'); await __t.until(() => document.querySelector('.rx-ed'));
    const W = () => T(document.querySelector('.sess-when')), day = document.querySelector('.sess-row select'), k = dayKeyOf(__D(2)), o = { none: W() }; __toasts.length = 0;
    day.value = k; day.dispatchEvent(new Event('change', { bubbles: true })); await __t.frames(3); const free = nextFreeDay({ day: k }); o.want = fmtDate(free); o.on = dayKeyOf(free) === k && !trainingOn(free); o.picked = W(); o.say = __toasts.join(); o.sched = [...S.schedule.values()].some(x => x.planId === p.id);
    document.querySelector('.sess-when .btn').click(); await __t.until(() => __t.modal()); const m = __t.modal(); o.pre = m.querySelector('input[type=date]').value === free; [...m.querySelectorAll('.modal-foot button')].pop().click(); await __t.until(() => /已排到/.test(__toasts.join())); m.querySelector('.modal-foot button').click(); await __t.until(() => !__t.modal()); await __t.frames(2); o.after = W(); return o; });
  check('J1 a usual weekday picked while the workout is on no day yet: the button names the next free such day and the toast says it is not on a day yet; nothing is scheduled until that button is pressed', r.none === '排到日期還沒排日子' && r.on && r.picked === `排到 ${r.want}還沒排日子` && /日子還沒排$/.test(r.say) && !r.sched && r.pre && r.after.startsWith('排到日期排在 ' + r.want), r);
  await P.ev(() => { const o = document.querySelectorAll('#toasts > *'); o.forEach(x => x.remove()); });
  r = await P.ev(async () => {
    const T = e => e.textContent.replace(/\s+/g, ' ').trim(), row = k => document.querySelectorAll('#main .item-row')[k], ins = k => [...row(k).querySelectorAll('.rx-ed .st-in')], it = k => __p3.sessions[0].items[k], vals = k => ins(k).map(x => x.value), mins = () => T(document.querySelector('#main [data-g] .muted.small'));
    const type = async (el, v) => { el.focus(); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); await __t.frames(2); };
    const o = { v: [0, 1, 2].map(vals), rx: [0, 1, 2].map(k => T(row(k).querySelector('.rx-ed'))), lab: ins(0).map(x => x.getAttribute('aria-label')), m0: mins() }, first = ins(0)[0]; __toasts.length = 0;
    await type(ins(0)[0], '8'); await type(ins(0)[1], '15'); o.kept = first.isConnected; o.set = [it(0).sets, it(0).reps]; o.db = (await DB.get('plans', __p3.id)).sessions[0].items[0]; o.m1 = mins(); o.say = [...__toasts];
    await type(ins(0)[0], ''); o.empty = [vals(0)[0], it(0).sets]; await type(ins(0)[1], '999'); o.big = [vals(0)[1], it(0).reps]; await type(ins(0)[1], '0'); o.zero = [vals(0)[1], it(0).reps]; await type(ins(0)[1], '12');
    await type(ins(1)[1], '1'); o.sec = [vals(1), it(1).durationSec, it(1).reps]; await type(ins(1)[1], ''); await type(ins(1)[2], ''); o.secEmpty = [vals(1), it(1).durationSec]; await type(ins(2)[2], '10'); o.kg = it(2).weightKg;
    row(0).querySelector('[data-adj]').click(); await __t.until(() => __t.modal()); o.adj = [...__t.modal().querySelectorAll('.st-in')].slice(0, 2).map(x => x.value); __t.modal().querySelector('.modal-foot button').click(); await __t.until(() => !__t.modal()); return o; });
  check('J2 the sets, reps, seconds and weight in a row of the plan are boxes: a weight box only where there is a weight', eq(r.v, [['3', '10'], ['2', '0', '30'], ['3', '8', '7.5']]) && eq(r.rx, ['組×下', '組×分秒', '組×下公斤']) && eq(r.lab, ['「深蹲」的組數', '「深蹲」的下數']), r);
  check('J3 typing saves at once, keeps the list as it is (the next box stays where it was), and the minutes at the top follow', r.kept && eq(r.set, [8, 15]) && r.db.sets === 8 && r.db.reps === 15 && r.m0 !== r.m1 && eq(r.say, ['已儲存', '已儲存']), r);
  check('J4 a box left empty goes back to what it was; too much or 0 becomes the nearest allowed; minutes and seconds add up; 調整 opens with the new numbers', eq(r.empty, ['8', 8]) && eq(r.big, ['500', 500]) && eq(r.zero, ['1', 1]) && eq(r.sec, [['2', '1', '30'], 90, null]) && eq(r.secEmpty, [['2', '0', '30'], 30]) && r.kg === 10 && eq(r.adj, ['8', '12']), r);
  r = await P.ev(async () => { document.querySelector('[data-add-sess]').click(); await __t.until(() => document.querySelectorAll('.sess-row').length === 2); await __t.frames(2); const i = document.querySelectorAll('#main .rx-ed')[1].querySelector('.st-in'); i.value = '4'; i.dispatchEvent(new Event('change', { bubbles: true })); await __t.frames(2); return __p3.sessions.map(se => se.items[1].sets); });
  check('J5 with two workouts that are the same, a number typed goes to both', eq(r, [4, 4]), r);
  r = [];
  for (const w of [360, 390]) { await P.size(w, 780); r.push(await P.ev(async () => { await __t.frames(3); const lines = (q, el) => new Set([...el.querySelectorAll(q)].map(e => { const b = e.getBoundingClientRect(); return Math.round((b.top + b.bottom) / 2); })).size; return { over: document.documentElement.scrollWidth - innerWidth, rows: [...document.querySelectorAll('#main .item-row')].map(x => [lines('.st-in', x), lines('.item-ctl > *', x)]) }; })); }
  check('J6 on a phone the boxes of a row are on one line, and 拿掉 on the same line as the other buttons (360 and 390 wide)', r.every(x => x.over <= 0 && x.rows.length === 3 && x.rows.every(y => eq(y, [1, 1]))), r);
  await P.ev(() => scrollTo(0, 0)); await P.shot(path.join(OUT, 'plan-edit-390.png'));
  check('Z no errors', !P.errs.length, P.errs);
  console.log(`day_record：${pass} 過、${fail} 沒過`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

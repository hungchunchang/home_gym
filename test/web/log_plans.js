// 紀錄和課表是兩種東西：從紀錄存成課表（勾好幾次訓練，一次訓練存成一份）。匯入的紀錄（沒有課表的）也可以挑。
//   node test/web/log_plans.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('log_plans'), FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* 五筆沒有課表的紀錄：前天、同一天兩次、上個月、2023 年匯入的（名稱裡有日期）；每一組的下數不一樣 */
const SEED = async names => {
  const ex = [...S.plans.values()].flatMap(p => p.sessions.flatMap(s => (s.items || []).map(i => i.exerciseId))).filter((x, i, a) => a.indexOf(x) === i);
  S.logs.clear(); S.plans.clear(); S.schedule.clear(); S.activities.clear();
  const ago = n => ymd(addDays(new Date(), -n)), days = [ago(2), ago(4), ago(4), ago(40), '2023-03-03'];
  for (let i = 0; i < days.length; i++) {
    const at = h => new Date(parseYmd(days[i]).getTime() + (12 + i * h) * 36e5).toISOString();
    const l = { id: 'log_t' + i, planId: null, sessionId: null, planTitle: '', sessionTitle: names[i], date: days[i], startedAt: at(1), endedAt: at(1), status: 'done', note: '', cursor: 0, backfilled: true,
      items: ex.slice(i, i + 2 + i % 3).map(id => ({ exerciseId: id, name: exName(id), bodyParts: [], planned: null, phase: 'wrap', startedAt: at(1), endedAt: at(1), done: true, skipped: false, note: '', videoIds: [], sets: [10, 10, 6].map((r, k) => ({ startedAt: at(1), endedAt: at(1), elapsedSec: 0, reps: r, durationSec: null, weightKg: 20 + 10 * (k === 2) })) })) };
    S.logs.set(l.id, l); await persist('logs', l);
  }
  window.__x = e => (e ? e.textContent.trim() : null);
  window.__pick = () => { const m = __t.modal(); return { title: __x(m.querySelector('h2')), months: [...m.querySelectorAll('.lp-m > span')].map(__x), rows: [...m.querySelectorAll('.lp-r')].map(r => [__x(r.querySelector('strong')), r.querySelector('input').checked, r.querySelector('input').disabled]), ok: __x(m.querySelector('.modal-foot button')), off: m.querySelector('.modal-foot button').disabled, over: m.scrollWidth > m.clientWidth + 1 }; };
};
const NAMES = { zh: ['下肢', '上肢', '上肢', '全身', '2023-03-03 訓練紀錄'], en: ['Lower body', 'Upper body', 'Upper body', 'Full body', '2023-03-03 workout'], ja: ['下半身', '上半身', '上半身', '全身', '2023-03-03 トレーニング'] };
(async () => {
  const p = await open(FILE, 'log_plans', { w: 1280, h: 900 }), { ev } = p;
  await ev(SEED, NAMES.zh);
  let r = await ev(async () => { await __t.go('#/plans'); openAddPlan(); await __t.frames(2); const row = [...__t.modal().querySelectorAll('.way-row')].find(x => __x(x.querySelector('strong')) === '從紀錄存成課表'); row.querySelector('button').click(); await __t.until(() => __t.modal() && __t.modal().querySelector('.lp')); await __t.frames(2); return __pick(); });
  check('L1 新增課表 has 從紀錄存成課表: every workout is its own row, two on one day are two rows, grouped by month with the year; nothing ticked, the button is off', r.title === '從紀錄存成課表' && r.rows.length === 5 && r.months.length === new Set(r.months).size && r.months.includes('2023 年 3 月') && r.rows.every(x => !x[1] && !x[2]) && r.off && r.ok === '存成課表', r);
  r = await ev(async () => { const m = __t.modal(), i = [...m.querySelectorAll('.lp-r input')], out = []; i[0].click(); out.push(__pick().ok); i[1].click(); i[2].click(); out.push(__pick().ok); const all = m.querySelector('.lp-all input'); out.push(all.indeterminate); all.click(); out.push(__pick().ok); all.click(); out.push(__pick().off); i[0].click(); i[1].click(); i[2].click(); i[4].click(); return out; });
  check('L2 the button says how many plans it makes; 全選 ticks all and unticks all', eq(r, ['存成 1 份課表', '存成 3 份課表', true, '存成 5 份課表', true]), r);
  await p.shot(path.join(OUT, 'pick-zh-1280.png'));
  r = await ev(async () => { const logs0 = JSON.stringify([...S.logs.values()]); __t.modal().querySelector('.modal-foot button').click(); await __t.until(() => !__t.modal() && document.querySelectorAll('#main .plan-row').length === 4); await __t.frames(2);
    const ps = [...S.plans.values()]; return { hash: location.hash, titles: [...document.querySelectorAll('#main .plan-row a[style*="font-weight"]')].map(__x), sess: ps.map(x => x.sessions.length), rx: ps[0].sessions[0].items[0], from: ps.map(x => x.madeFrom).sort(), same: logs0 === JSON.stringify([...S.logs.values()]), never: document.querySelector('#main').textContent.includes('還沒做過'), sched: S.schedule.size, md: [2, 4].map(n => fmtMDs(addDays(new Date(), -n))) }; });
  check('L3 four ticked workouts become four plans, one session each; two with the same name on one day both stay; a name that already holds its date gets no second one; newest on top', r.hash === '#/plans' && eq(r.sess, [1, 1, 1, 1]) && r.titles.length === 4 && r.titles[0].startsWith('下肢（') && r.titles.some(t => /^上肢（[^）]*做的）$/.test(t)) && r.titles.some(t => /^上肢（.*做的）（2）$/.test(t)) && r.titles[3] === '2023-03-03 訓練紀錄', r);
  check('L4 the plan takes what was done (three sets, the usual repetitions, the heaviest weight); the records are untouched, nothing is scheduled, and the list does not call them never done', r.rx.sets === 3 && r.rx.reps === 10 && r.rx.weightKg === 30 && r.same && r.sched === 0 && !r.never && eq(r.from, ['log_t0', 'log_t1', 'log_t2', 'log_t4']), r);
  r = await ev(async () => { openLogPlans(); await __t.frames(2); const a = __pick(); __t.modal().querySelector('.lp-all input').click(); const ok = __pick().ok; __t.modal().querySelector('.modal-foot button').click(); await __t.until(() => /^#\/plan\//.test(location.hash)); await __t.frames(2); return { a, ok, n: S.plans.size, h1: __x(document.querySelector('#main h1')) }; });
  check('L5 opened again, workouts already saved are ticked and cannot be ticked again; 全選 takes only the one left, and one plan opens on its own page', r.a.rows.filter(x => x[2]).length === 4 && r.ok === '存成 1 份課表' && r.n === 5 && r.h1.startsWith('全身（'), r);
  r = await ev(async () => { await deletePlans([...S.plans.keys()]); const d = ymd(addDays(new Date(), -4)); openSaveDayPlan(d); await __t.frames(2); const a = __pick(); __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); openSaveDayPlan(ymd(addDays(new Date(), -2))); await __t.frames(2); const one = !!__t.modal().querySelector('.day-items'); __t.modal().querySelector('.modal-x').click(); return { a, one }; });
  check('L6 存成課表 on a day with two workouts opens the same list with those two ticked (deleted plans can be saved again); a day with one keeps the simple dialog', r.a.rows.filter(x => x[1]).length === 2 && r.a.rows.every(x => !x[2]) && r.a.ok === '存成 2 份課表' && r.one, r);
  await p.close();
  await Promise.all([['zh', 390], ['zh', 1728], ['en', 1280], ['en', 390], ['ja', 1280], ['ja', 390]].map(async ([lang, w]) => {
    const q = await open(FILE + (lang === 'zh' ? '' : '?lang=' + lang), 'log_plans' + lang + w, { w, h: w < 500 ? 844 : 900 });
    await q.ev(SEED, NAMES[lang]);
    const x = await q.ev(async () => { await __t.go('#/plans'); openLogPlans(); await __t.frames(2); const i = __t.modal().querySelectorAll('.lp-r input'); i[0].click(); i[1].click(); await __t.frames(2); return __pick(); });
    await q.shot(path.join(OUT, `pick-${lang}-${w}.png`));
    const y = await q.ev(async () => { __t.modal().querySelector('.modal-foot button').click(); await __t.until(() => !__t.modal()); openLogPlans(); await __t.frames(2); return __pick(); });
    await q.shot(path.join(OUT, `saved-${lang}-${w}.png`));
    check(`L7 ${lang} ${w}: the list fits, and is all in that language`, !x.over && !y.over && (lang !== 'en' || !/[\u4e00-\u9fff]/.test([x.title, x.ok, ...x.months].join(''))), [x, y]);
    await q.close();
  }));
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// 新增紀錄：已經做完的訓練直接記成一筆。訓練計劃那一天的「新增紀錄」（那天排的課表先選好）、課表每一次訓練的「新增為訓練紀錄」打開同一個視窗；
// 可以改組數、下數、公斤，拿掉沒做的，加課表以外的動作，也可以選「不照課表」。還沒到的日子沒有這顆。
//   node test/web/past_log.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('past_log');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const HELP = () => {
  const txt = e => e.textContent.trim();
  window.__home = async d => { homeSel.date = d; if (location.hash === '#/' || !location.hash) route(); else await __t.go('#/'); await __t.until(() => document.querySelector('#main .home-head')); await __t.frames(2);
    const bs = [...document.querySelectorAll('#main .home-head .btn')];
    return { h1: txt(document.querySelector('#main .home h1')), btns: bs.map(txt), w: bs.map(b => Math.round(b.getBoundingClientRect().width)), foot: document.querySelector('.home-foot').hidden ? [] : [...document.querySelectorAll('.home-foot > *')].map(txt) }; };
  window.__form = () => { const m = __t.modal(); return m && { title: txt(m.querySelector('h2')), ok: __ok(), date: m.querySelector('input[type=date]').value, sel: m.querySelector('select') ? txt(m.querySelector('select').selectedOptions[0]) : null, seg: [...m.querySelectorAll('.seg .on')].map(txt).join(),
    names: [...m.querySelectorAll('.cl-nm span')].map(txt), nums: [...m.querySelectorAll('.cl-it')].map(x => [...x.querySelectorAll('input[type=number]')].map(i => i.value)) }; };
  window.__open = async label => { await __t.click(label); await __t.until(() => __t.modal() && __t.modal().querySelector('.cl-list')); await __t.frames(2); return __form(); };
  window.__ok = () => [...__t.modal().querySelectorAll('.modal-foot button')].pop().textContent.trim();
  window.__save = async () => { await __t.click(__ok(), __t.modal()); await __t.frames(3); };
};
(async () => {
  const p = await open(path.join(SITE_DIR, '運動筆記.html'), 'past_log', { w: 1280, h: 900 }), { ev } = p;
  await ev(HELP);
  const D = await ev(async () => {
    const plan = [...S.plans.values()].find(x => x.sessions.length > 1 && x.sessions.every(se => se.items.length > 2 && !se.steps)), d = n => ymd(addDays(new Date(), n));
    S.logs.clear(); S.activities.clear(); S.schedule.clear(); S.schedule.set(d(-1), { planId: plan.id, sessionId: plan.sessions[1].id });
    S.schedule.set(d(2), { planId: plan.id, sessionId: plan.sessions[0].id });
    return { today: d(0), y: d(-1), rest: d(-3), next: d(2), nextRest: d(3), id: plan.id, title: plan.title, s0: plan.sessions[0].title, s1: plan.sessions[1].title, items: plan.sessions[1].items.map(i => ({ name: exName(i.exerciseId), sets: i.sets, n: i.durationSec != null ? i.durationSec : i.reps })) };
  });

  // ---------- 1 哪幾天有 ----------
  let r = { plan: await ev(d => __home(d), D.y), rest: await ev(d => __home(d), D.rest), today: await ev(d => __home(d), D.today), next: await ev(d => __home(d), D.next), nextRest: await ev(d => __home(d), D.nextRest) };
  check('P1 新增紀錄 is a button on a past planned day, a past rest day and today, all buttons in a row the same width; never on a day still to come',
    r.plan.btns.join('|') === '開始訓練|新增紀錄' && r.rest.btns.join('|') === '新增紀錄' && r.today.btns.join('|') === '直接開始|選這一天的課表|新增紀錄' && [r.plan, r.today].every(x => Math.max(...x.w) - Math.min(...x.w) <= 1)
    && ![...r.next.btns, ...r.next.foot, ...r.nextRest.btns, ...r.nextRest.foot].includes('新增紀錄'), r);

  // ---------- 2 排了課表的那一天 ----------
  r = await ev(async d => { await __home(d); return __open('新增紀錄'); }, D.y);
  check('P2 from a planned day: that date, that plan and that session are already chosen, every exercise with the planned numbers', r.title === '新增紀錄' && r.date === D.y && r.sel === D.title && r.seg === D.s1 && r.names.join() === D.items.map(i => i.name).join() && r.nums.every((x, i) => +x[0] === D.items[i].sets && +x[1] === D.items[i].n), r);
  check('P2b the button says how many exercises will be recorded: all of them to start with', r.ok === `記下 ${D.items.length} 個動作`, r.ok);
  await p.shot(path.join(OUT, 'form-1280.png'));
  r = await ev(async () => {
    const m = __t.modal(), its = [...m.querySelectorAll('.cl-it')], n = its[0].querySelectorAll('input[type=number]'); n[0].value = '4'; n[1].value = '7'; n[2].value = '6.5';
    its[1].querySelector('input[type=checkbox]').click(); const oks = [__ok()];
    await __t.click('＋ 加入動作', m); await __t.until(() => __t.modal() !== m); const inPlan = new Set([...S.plans.values()].flatMap(x => x.sessions.flatMap(se => se.items.map(i => exName(i.exerciseId)))));
    const pick = [...__t.modal().querySelectorAll('.pick-it')].find(b => !inPlan.has(b.querySelector('b').textContent)), name = pick.querySelector('b').textContent; pick.click(); await __t.click('都選好了（1 個）', __t.modal()); await __t.until(() => __t.modal() === m && m.querySelectorAll('.cl-it').length > its.length);
    m.querySelector('textarea').value = '公園做的'; const f = __form(); oks.push(f.ok); await __save(); const l = [...S.logs.values()][0];
    return { name, oks, last: f.names[f.names.length - 1], n: S.logs.size, open: !!__t.modal(), l, noPlan: noPlan(l), tick: !!document.querySelector('.wk-btn.on svg'), title: document.querySelector('.home h1').textContent, head: (await __home(l.date)) };
  });
  const L = r.l || { items: [] };
  check('P2c the number follows: one less when an exercise is unticked, one more when one is added', r.oks.join() === `記下 ${D.items.length - 1} 個動作,記下 ${D.items.length} 個動作`, r.oks);
  check('P3 changed numbers are saved: 4 sets of 7 with 6.5 kg, a done record on that date with the note', r.n === 1 && !r.open && L.date === D.y && L.status === 'done' && L.backfilled && L.planId === D.id && L.note === '公園做的' && L.items[0].sets.length === 4 && L.items[0].sets.every(s => (s.reps === 7 || s.durationSec === 7) && s.weightKg === 6.5), L);
  check('P4 the unticked exercise is kept as not done, the added one comes last; the plan itself is not changed', L.items[1].sets.length === 0 && L.items[1].skipped && !L.items[1].done && r.last === r.name && L.items[L.items.length - 1].name === r.name && L.items.length === D.items.length + 1 && !r.noPlan, { L, name: r.name });
  check('P5 back on that day it is ticked as done, and 新增紀錄 moves to the links below', r.tick && r.title === D.s1 && r.head.btns.join() === '再做一次' && r.head.foot.includes('新增紀錄'), r.head);

  /* 新手測試第四十六輪：昨天沒有排課表，打開來課表的動作都勾好了，8 位有 2 位沒拿掉，多記了沒做的 */
  r = await ev(async D => { await __home(D.rest); const a = await __open('新增紀錄'), m = __t.modal(), sel = m.querySelector('select'); sel.value = D.id; sel.dispatchEvent(new Event('change')); await __t.frames(2); const b = __form(); m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); return { a, b }; }, D);
  check('P2d a day without a planned session starts empty ("不照課表"); a plan can still be chosen there', r.a.date === D.rest && r.a.sel === '不照課表' && !r.a.names.length && r.a.ok === '記下來' && r.b.sel === D.title && r.b.names.length > 1, r);

  // ---------- 3 檢查 ----------
  r = await ev(async D => {
    const out = {}; await __home(D.y); __toasts.length = 0; await __open('新增紀錄'); const m = __t.modal(), sel = m.querySelector('select');
    sel.value = D.id; sel.dispatchEvent(new Event('change')); [...m.querySelectorAll('.seg button')].find(b => b.textContent === D.s1).click(); m.querySelector('input[type=date]').value = D.y; await __save(); out.dup = __toasts.splice(0).join();
    m.querySelector('input[type=date]').value = D.next; await __save(); out.future = __toasts.splice(0).join();
    m.querySelector('input[type=date]').value = D.rest; m.querySelectorAll('.cl-it input[type=number]')[0].value = ''; await __save(); out.blank = __toasts.splice(0).join();
    sel.value = ''; sel.dispatchEvent(new Event('change')); await __save(); out.none = __toasts.splice(0).join(); out.names = __form().names.length; out.ok = __ok(); out.open = __t.modal() === m; out.n = S.logs.size; return out;
  }, D);
  check('P6 nothing is saved for the same session twice on a day, a day still to come, an empty number, or no exercise at all', /已經有這次訓練的紀錄了/.test(r.dup) && /還沒到/.test(r.future) && /組數、下數要填/.test(r.blank) && /請先加入動作/.test(r.none) && r.ok === '記下來' && r.names === 0 && r.open && r.n === 1, r);

  r = await ev(async D => { const had = () => { const e = __t.modal().querySelector('.cl-had'); return e.hidden ? null : e.textContent.trim(); }, i = __t.modal().querySelector('input[type=date]'), at = async d => { i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); await __t.frames(2); return had(); };
    const l = [...S.logs.values()][0], o = { y: await at(D.y), want: l.items.filter(x => x.sets.length).map(x => `${exName(x.exerciseId)} ${x.sets.length} 組`), rest: await at(D.rest) }; return o; }, D);
  check('P6b the window says what is already recorded on the chosen day (each exercise and its sets), and nothing on a day without a record', r.y === '這一天已經記了：' + r.want.join('、') && r.rest === null, r);

  // ---------- 4 不照課表 ----------
  r = await ev(async D => {
    const m = __t.modal(); await __t.click('＋ 加入動作', m); await __t.until(() => __t.modal() !== m); __t.modal().querySelector('.pick-it').click(); await __t.click('都選好了（1 個）', __t.modal()); await __t.until(() => __t.modal() === m && m.querySelector('.cl-it')); await __save();
    const l = [...S.logs.values()].find(x => x.date === D.rest); const day = homeSel.date; await __t.go('#/train/' + l.id); await __t.frames(3);
    return { l, day, err: !document.querySelector('#main .page-head') };
  }, D);
  check('P7 "不照課表": a record without a plan (planned is null), the page moves to that day, and the record opens', r.l && r.l.planId === null && r.l.items.length === 1 && r.l.items[0].planned === null && r.l.items[0].sets.length >= 1 && r.day === D.rest && !r.err, r);

  // ---------- 5 從課表；手機 ----------
  r = await ev(async D => { await __t.go('#/plan/' + D.id); const bs = [...document.querySelector('#main .day-row').querySelectorAll('.day-act .btn')]; const row = bs.map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().top)]); return { row, f: await __open('新增為訓練紀錄') }; }, D);
  check('P8 a plan\'s session: 排到日期｜新增為訓練紀錄｜開始訓練 in one row, the same width; the window opens with that plan and session, not after today', r.row.map(x => x[0]).join('|') === '排到日期|新增為訓練紀錄|開始訓練' && r.row.every(x => Math.abs(x[1] - r.row[0][1]) <= 1 && x[2] === r.row[0][2]) && r.f.sel === D.title && r.f.seg === D.s0 && r.f.date <= D.today, r);
  await p.size(390, 844);
  r = await ev(async () => { await __t.frames(3); const b = __t.modal().querySelector('.modal-body'); const o = [b.scrollWidth - b.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]; await __t.click('取消', __t.modal()); await __t.frames(2); return { o, n: S.logs.size }; });
  check('P9 nothing sticks out sideways on a phone; 取消 saves nothing', r.o.every(x => x <= 0) && r.n === 2, r);

  // ---------- 6 還沒有課表 ----------
  r = await ev(async () => { S.plans.clear(); S.schedule.clear(); await __t.go('#/'); await __t.frames(2); const f = await __open('新增紀錄'); const field = [...__t.modal().querySelectorAll('.field')].filter(x => !x.hidden).map(x => x.querySelector('label').textContent); return { f, field }; });
  check('P10 with no plan at all the start page has 新增紀錄 too: only date, exercises and note', r.f.sel === null && r.f.names.length === 0 && r.field.join() === '哪一天,備註', r);
  check('Z no page errors', !p.errs.length, p.errs);
  await p.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

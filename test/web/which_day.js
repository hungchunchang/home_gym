// 哪一天、上次做幾下。新手測試第三十三輪：把昨天多按的一組拿掉，8 位有 4 位改到或看到別天（打開修改以後日期捲到畫面外，剩下的只寫「這一天」；從選單進來還停在上次看的前天）；
// 照課表練到一半去查前天深蹲做幾下，8 位都離開訓練、來回 12 到 29 步，2 位沒找到。
//   node test/web/which_day.js      SITE_DIR（沒給就自己準備一份）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js'); const { FREE } = require('./lib/free.js');
const { SITE_DIR } = prepare(); const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const J = JSON.stringify;

(async () => {
  const p = await open(FILE, 'which_day', { media: true, plans: 0 }); const { ev } = p;
  await p.size(390, 664); await ev(FREE);
  await ev(async () => {
    const q = s => document.querySelector(s), all = (s, e = document) => [...e.querySelectorAll(s)];
    window.__day = n => ymd(addDays(new Date(), n));
    const at = (n, h, m) => { const d = addDays(new Date(), n); d.setHours(h, m, 0, 0); return d.toISOString(); };
    const exs = [['wd_0', '測試深蹲'], ['wd_1', '測試彎舉'], ['wd_2', '測試棒式'], ['wd_3', '測試划船'], ['wd_4', '測試弓箭步'], ['wd_5', '測試肩推'], ['wd_6', '測試提踵'], ['wd_7', '測試橋式']];
    window.__pl = await commitPlanImport(validatePlan({ schema: 'workout-plan/v1', title: '在家練', notes: '', exercises: exs.map(([id, name]) => ({ id, name, bodyParts: ['腿'], cues: [] })), weekOf: ymd(mondayOf(new Date())), sessions: [{ title: '全身', day: dayKeyOf(ymd()), items: [{ exerciseId: 'wd_0', sets: 2, reps: 10, restSec: 60 }, { exerciseId: 'wd_1', sets: 2, reps: 10, restSec: 60, weightKg: 5 }, { exerciseId: 'wd_7', sets: 1, reps: 12, restSec: 60 }] }] }));
    for (const d of [...S.schedule.keys()]) S.schedule.delete(d); await saveSchedule();
    /* 一筆做完的紀錄：sets 是 [[動作代號, 每組幾下, 公斤], …] */
    window.__mk = async (id, n, hh, sets, more = {}) => { const items = sets.map(([k, r, kg = 0], j) => ({ exerciseId: exs[k][0], name: exs[k][1], bodyParts: ['腿'], planned: null, phase: 'wrap', done: true, startedAt: at(n, hh, j), endedAt: at(n, hh, j + 1), sets: r.map((x, i) => ({ startedAt: at(n, hh, j), endedAt: at(n, hh, j + 1), elapsedSec: 30, reps: x, durationSec: null, weightKg: kg })), note: '', videoIds: [] }));
      const l = { id, planId: null, sessionId: null, free: true, planTitle: '', sessionTitle: '直接開始', date: __day(n), startedAt: at(n, hh, 0), endedAt: at(n, hh, 20), status: 'done', note: '', cursor: 0, items, ...more }; await persist('logs', l); S.logs.set(id, l); return l; };
    window.__home = async n => { homeSel.date = __day(n); if (location.hash && location.hash !== '#/') location.hash = '#/'; else refresh(); await __t.until(() => q('.home-eyebrow'), 4000); await __t.sleep(150); window.scrollTo(0, 0);
      return { eye: q('.home-eyebrow').firstChild.textContent, h1: q('.home h1').textContent }; };
    window.__see = async (n, o = {}) => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', ty: null, sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, showEdit: false, list: false, jump: false, pick: 0, day: n ? __day(n) : null, who: null, dopen: null, dsel: null, wopen: null, ...o }); if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh(); await __t.until(() => q('.rbig h1'), 4000); await __t.sleep(200); };
    window.__in = e => { const b = e.getBoundingClientRect(); return b.top >= 0 && b.bottom <= innerHeight; };
    await __mk('w-1', -1, 12, [[0, [12, 12, 11]]]); await __mk('w-2', -2, 12, [[0, [15, 15, 15]], [1, [10, 10, 8], 5]]); await __mk('w-9', -9, 18, [0, 1, 2, 3, 4, 5, 6].map(k => [k, [10, 10]]));
    window.__short = d => `${parseYmd(d).getMonth() + 1}/${parseYmd(d).getDate()}`;
  });

  // ---------- 1. 訓練計劃：哪一天、那一天每個動作做了幾下 ----------
  let r = await ev(async () => { const o = {}; for (const n of [1, 0, -1, -2, -3, -9]) o[n] = await __home(n); return o; });
  const pre = n => (r[n].eye.match(/^(.*?・)?\d+ 月/) || [])[1] || '';
  check('W1 the training plan says 明天・／今天・／昨天・／前天・ before those dates and nothing before the others; the big title of a day with exercise uses the same word',
    pre(1) === '明天・' && pre(0) === '今天・' && pre(-1) === '昨天・' && pre(-2) === '前天・' && pre(-3) === '' && pre(-9) === '' && r[-1].h1 === '昨天有運動' && r[-2].h1 === '前天有運動' && r[-3].h1 === '休息日' && r[-9].h1 === '這一天有運動', r);
  const rows = () => ev(() => { const e = document.querySelector('.hx-extra'), d = e.querySelector('.hx-did'), b = e.getBoundingClientRect(); return { t: [...d.querySelectorAll('b')].map(x => [x.textContent, x.nextElementSibling.textContent]), more: (d.querySelector('i') || {}).textContent || null, one: [...d.querySelectorAll('b')].every(x => { const A = x.getBoundingClientRect(), N = x.nextElementSibling.getBoundingClientRect(), same = Math.abs(A.top - N.top) < 8; return N.height < parseFloat(getComputedStyle(d).lineHeight) * 1.5 && (same || innerWidth < 640 && N.top > A.bottom - 3 && Math.abs(N.left - A.left) < 2); }) && (innerWidth < 640 || new Set([...d.querySelectorAll('b')].map(x => Math.round(x.nextElementSibling.getBoundingClientRect().left))).size === 1), over: [e, ...e.querySelectorAll('*')].some(x => x.getBoundingClientRect().right > b.right + 1), h: Math.round(b.height), page: document.documentElement.scrollWidth - innerWidth }; });
  for (const [w, h] of [[390, 664], [360, 640], [1280, 800]]) { await p.size(w, h);
    await ev(() => __home(-2)); const a = await rows(); await ev(() => __home(-9)); const b = await rows();
    check(`W2 ${w}: the row of a past workout lists each exercise with its sets, one line each, inside the card; more than six: the first five and how many more`,
      J(a.t) === J([['測試深蹲', '3 組：15、15、15 下'], ['測試彎舉', '3 組：10、10、8 下・5 公斤']]) && a.more === null && a.one && !a.over && a.page <= 0 && b.t.length === 5 && b.more === '還有 2 個動作' && !b.over, { a, b }); }
  await p.size(390, 664);
  r = await ev(async () => { await __home(-2); document.querySelector('.hx-extra').click(); await __t.until(() => document.querySelector('.rbig h1'), 4000); await __t.sleep(400); return { tab: statsState.tab, day: statsState.day === __day(-2), y: scrollY, h1: document.querySelector('.rbig h1').textContent, p: document.querySelector('.rpanel-top .muted').textContent, links: [...document.querySelectorAll('.rmain > .rlinks > *')].map(x => x.textContent) }; });
  check('W3 pressing that row opens that very day (not its week), at the top; the title, the line of the exercise and the edit link all say which day', r.tab === 'today' && r.day && r.y === 0 && r.h1 === '前天有運動' && r.p === '前天・3 組' && r.links.includes('修改前天的紀錄'), r);
  r = await ev(async () => { await __see(-9); return { h1: document.querySelector('.rbig h1').textContent, p: document.querySelector('.rpanel-top .muted').textContent, l: document.querySelector('.rmain > .rlinks > *').textContent, d: __short(__day(-9)), f: fmtDate(__day(-9)) }; });
  check('W4 an older day says its date in the same places', r.h1 === '這一天有運動' && r.p === `${r.f}・2 組` && r.l === `修改 ${r.d} 的紀錄`, r);
  /* 同一天兩次訓練加一次散步：按哪一列就開哪一個 */
  r = await ev(async () => { await __mk('w-3a', -3, 8, [[0, [9, 9]]]); await __mk('w-3b', -3, 19, [[1, [7, 7], 5]]); const a = { id: 'act-w', date: __day(-3), startedAt: __day(-3) + 'T21:00:00', type: 'walking', title: '晚上散步', durationSec: 1800, distanceM: 2000, source: 'manual', addedAt: nowISO() }; S.activities.set(a.id, a); const o = [];
    for (const k of [0, 1, 2]) { await __home(-3); document.querySelectorAll('.hx-extra')[k].click(); await __t.until(() => document.querySelector('.rpanel h2'), 4000); await __t.sleep(200); o.push([statsState.tab, document.querySelector('.rdone-it.sel').textContent, document.querySelector('.rpanel').getAttribute('aria-label')]); }
    S.logs.delete('w-3b'); await DB.del('logs', 'w-3b'); await __home(-3); document.querySelectorAll('.hx-extra')[1].click(); await __t.until(() => document.querySelector('.rpanel h2'), 4000); await __t.sleep(200); o.push([document.querySelector('.rpanel h2').textContent]); S.activities.delete('act-w'); S.logs.delete('w-3a'); await DB.del('logs', 'w-3a'); return o; });
  check('W5 two workouts and a walk on one day: each row opens its own (also the walk, and also when there is only one workout)', r.slice(0, 3).every(x => x[0] === 'today') && /^1直接開始08:00/.test(r[0][1]) && /^1直接開始19:00/.test(r[1][1]) && /晚上散步/.test(r[2][1]) && r[2][2] === '晚上散步的紀錄' && r[3][0] === '晚上散步', r);

  // ---------- 2. 改紀錄的那一張卡片 ----------
  r = await ev(async () => { await __see(-1); await __t.click('修改昨天的紀錄'); await __t.until(() => document.querySelector('.rdetail .logcard-body'), 3000); await __t.sleep(1000); const c = document.querySelector('.rdetail .logcard'), hd = c.querySelector('.logcard-head');
    return { tag: hd.tagName, t: hd.querySelector('.logcard-date').textContent, tog: !!hd.querySelector('.lc-tog'), in: __in(hd), sets: __in(c.querySelectorAll('.set-row')[2]), n: document.querySelectorAll('.rdetail .logcard').length, h: document.querySelector('.rbig').getBoundingClientRect().bottom < 0 }; });
  check('W6 390×664, the only record of a day: the form opens with its first line in view, saying 昨天; the page title has scrolled away; there is nothing to fold (nobody can close it by pressing its head) and all its sets are in view', r.tag === 'DIV' && /^昨天・12:00 – 12:20$/.test(r.t) && !r.tog && r.in && r.sets && r.n === 1 && r.h, r);
  r = await ev(async () => { const l = await __mk('w-0', 0, 0, [[1, [5], 5]]), m = await __mk('w-0b', 0, 1, [[0, [6, 6, 6]]]); await __see(0); await __t.click('修改今天的紀錄'); await __t.until(() => document.querySelectorAll('.rdetail .logcard').length === 2, 3000); await __t.sleep(700);
    const cs = () => [...document.querySelectorAll('.rdetail .logcard')], o = { heads: cs().map(c => [c.querySelector('.logcard-head').tagName, c.querySelector('.logcard-date').textContent.slice(0, 3)]), open: cs().map(c => !!c.querySelector('.logcard-body')) };
    cs()[1].scrollIntoView({ block: 'end' }); await __t.sleep(200); if (!cs()[1].querySelector('.logcard-body')) cs()[1].querySelector('.logcard-head').click(); await __t.sleep(1000); o.after = [__in(cs()[1].querySelector('.logcard-head')), __in(cs()[1].querySelectorAll('.set-row')[2])]; return o; });
  check('W7 several records on a day: every head says the day, open or not; pressing one lower on the screen brings it up so its sets are in view', J(r.heads) === J([['BUTTON', '今天・'], ['BUTTON', '今天・']]) && J(r.after) === '[true,true]', r);
  /* 課表那一筆的「修改紀錄」：同一天還有別的紀錄，打開的是課表那一筆 */
  r = await ev(async () => { const l = S.logs.get('w-0b'); Object.assign(l, { planId: __pl.id, sessionId: __pl.sessions[0].id, free: false, sessionTitle: '全身', planTitle: '在家練' }); S.schedule.set(__day(0), { planId: __pl.id, sessionId: __pl.sessions[0].id }); await __home(0); await __t.click('修改紀錄'); await __t.until(() => document.querySelector('.rdetail .logcard'), 3000); await __t.sleep(1000);
    const o = [...document.querySelectorAll('.rdetail .logcard')].map(c => [c.dataset.log, !!c.querySelector('.logcard-body')]), top = Math.round(document.querySelector('.rdetail .logcard[data-log="w-0b"]').getBoundingClientRect().top); for (const id of ['w-0', 'w-0b']) { S.logs.delete(id); await DB.del('logs', id); } return { o, top }; });
  check('W8 修改紀錄 beside a planned day that has another record too: only the planned one is open, and it is at the top', r.o.length === 2 && r.o.filter(x => x[1]).map(x => x[0]).join() === 'w-0b' && r.top >= 0 && r.top < 200, r);

  // ---------- 3. 從選單進來從今天看起；上一頁留著；過了半夜 ----------
  r = await ev(async () => { const nav = k => document.querySelector(`#tabs [data-tab="${k}"]`).click(), day = () => document.querySelector('.rday-date').value, sel = () => document.querySelector('.wk-btn.on').dataset.date, o = {};
    await __home(-2); await __see(-2, { tab: 'today' }); nav('plans'); await __t.sleep(300); nav('stats'); await __t.sleep(400); o.stats = day() === __day(0); nav('home'); await __t.sleep(400); o.home = sel() === __day(0);
    document.querySelector(`.wk-btn[data-date="${__day(-1)}"]`) ? document.querySelector(`.wk-btn[data-date="${__day(-1)}"]`).click() : (homeSel.date = __day(-1), refresh()); await __t.sleep(200); o.other = sel() === __day(-1); nav('plans'); await __t.sleep(300); history.back(); await __t.sleep(500); o.back = sel() === __day(-1);
    nav('home'); await __t.sleep(300); o.same = sel() === __day(0); await __see(-2); nav('stats'); await __t.sleep(300); o.same2 = day() === __day(0);
    await __see(0, { tab: 'week', sub: __day(-2), week: addDays(mondayOf(new Date()), -14) }); nav('stats'); await __t.sleep(300); o.week = [statsState.tab, statsState.week, statsState.sub]; return o; });
  check('W9 進「訓練計劃」「紀錄」 from the menu starts at today, also when already on that page (the view, 日 or 週, stays); the browser\'s back keeps the day that was open', r.stats && r.home && r.other && r.back && r.same && r.same2 && J(r.week) === J(['week', null, null]), r);
  r = await ev(async () => { const o = {}, sel = () => document.querySelector('.wk-btn.on').dataset.date, turn = () => document.dispatchEvent(new Event('visibilitychange'));
    await __home(-1); drawnOn = __day(-1); turn(); await __t.sleep(200); o.moved = sel() === __day(0); o.on = drawnOn === ymd(); await __home(-1); drawnOn = __day(-2); turn(); await __t.sleep(200); o.kept = sel() === __day(-1);
    await __see(-1); await __t.click('修改昨天的紀錄'); await __t.until(() => document.querySelector('.rdetail input'), 3000); drawnOn = __day(-1); const i = document.querySelector('.rdetail input'); turn(); await __t.sleep(200); o.edit = i.isConnected; drawnOn = ymd(); return o; });
  check('W10 the page was left open past midnight: coming back redraws it, and a page that was on "today" moves to the new today; another chosen day stays; an open edit form is left alone', r.moved && r.on && r.kept && r.edit, r);

  // ---------- 4. 訓練的時候：上次每組做幾下 ----------
  const tr = () => ev(() => { const e = document.querySelector('#main .tr-last'), b = e && e.getBoundingClientRect(), big = [...document.querySelectorAll('#main .big-btn')].pop().getBoundingClientRect(); return { t: e ? e.textContent : null, in: !!e && b.top >= 0 && b.bottom <= innerHeight, page: document.documentElement.scrollHeight - innerHeight, wide: document.documentElement.scrollWidth - innerWidth, big: big.bottom <= innerHeight }; });
  const fits = x => x.t === '上次（昨天）3 組：12、12、11 下' && x.in && x.page <= 0 && x.wide <= 0 && x.big;
  for (const [w, h] of [[390, 664], [360, 640], [1280, 800]]) { await p.size(w, h);
    await ev(async () => { for (const l of [...S.logs.values()]) if (l.status === 'active') { S.logs.delete(l.id); await DB.del('logs', l.id); } homeSel.date = __day(-2); statsState.day = __day(-2); __clip = null; __live = null; __hold(); await startSession(__pl, __pl.sessions[0]); await __t.until(() => document.querySelector('#main .big-btn'), 6000); await __t.sleep(500); });
    const a = await tr(); await ev(async () => { __go(); document.querySelector('#main .big-btn').click(); await __t.sleep(900); }); const b = await tr(); await ev(async () => { [...document.querySelectorAll('#main .big-btn')].pop().click(); await __t.sleep(900); }); const c = await tr(), ph = await ev(() => __it().phase);
    check(`W11 ${w}×${h}: the numbers of last time are on the screen before a set, during it and while resting, and nothing has to be scrolled`, fits(a) && fits(b) && fits(c) && ph === 'rest', { a, b, c, ph }); }
  await p.size(390, 664);
  r = await ev(async () => { const g = [homeSel.date, statsState.day], l = [...S.logs.values()].find(x => x.status === 'active'), o = { g }; const go = async k => { l.cursor = k; Object.assign(l.items[k], { phase: 'ready' }); refresh(); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.sleep(300); return [(document.querySelector('#main .tr-last') || {}).textContent || null, (document.querySelector('#main .tr-hist') || {}).textContent || null]; }; o.kg = await go(1); o.none = await go(2);
    await __t.click('暫停或結束'); await __t.sleep(200); await __t.click('先離開，等一下繼續', __t.modal()); await __t.until(() => document.querySelector('.wk-btn.on'), 3000); o.sel = document.querySelector('.wk-btn.on').dataset.date === __day(0); return o; });
  check('W12 with a weight: last time with the weight (the day before yesterday), and the estimated best below; an exercise never done before: nothing; starting to train puts both pages back on today, so leaving shows today with 繼續訓練', J(r.g) === '[null,null]' && r.kg[0] === '上次（前天）3 組：10、10、8 下・5 公斤' && /^估計最大 7 公斤$/.test(r.kg[1]) && J(r.none) === '[null,null]' && r.sel, r);
  /* 直接開始：選了名稱以後，休息和再做一組也有 */
  r = await ev(async () => { for (const l of [...S.logs.values()]) if (l.status === 'active') { S.logs.delete(l.id); await DB.del('logs', l.id); } __clip = null; __live = null; __hold(); __go(); startFree(); await __t.until(() => __it() && __it().phase === 'set', 8000); await __t.sleep(600); const o = { a: !!document.querySelector('#main .tr-last') }; [...document.querySelectorAll('#main .big-btn')].pop().click(); await __t.until(() => __it().phase === 'rest', 4000); await __t.sleep(500); o.b = !!document.querySelector('#main .tr-last');
    const l = [...S.logs.values()].find(x => x.status === 'active'), it = l.items[0]; Object.assign(it, { exerciseId: 'wd_0', name: '測試深蹲' }); delete it.unnamed; refresh(); await __t.sleep(500); o.c = (document.querySelector('#main .tr-last') || {}).textContent; o.page = document.documentElement.scrollHeight - innerHeight; return o; });
  check('W13 直接開始: nothing while the exercise has no name; once it has one, the resting screen says what was done last time, still without scrolling', !r.a && !r.b && r.c === '上次（昨天）3 組：12、12、11 下' && r.page <= 0, r);
  check('no errors on the page', p.errs.length === 0, p.errs.slice(0, 3));
  await p.close();
  console.log(`\n${pass}/${pass + fail} checks passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

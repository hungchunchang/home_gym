// 同一天兩次以上的訓練疊起來（D22 A）、沒排課表但那天有運動的首頁（D28 A）。
// 紀錄頁「日 × 動作」：一次訓練一疊球（數字是幾個動作），點了在原地攤開、外面框起來、有「收起」，一次只打開一疊；右邊收起時是那一次的清單、攤開時是選到的動作；
//   補記的那一次寫「補記」；只有一次訓練的日子照原本一顆一顆的球。週、月點某一天之後右邊的清單：一次一列，點了在下面打開那一次的動作。
// 首頁：沒排課表、但那天有運動 → 週列寫「✓ 有運動」、大標題「這一天有運動／今天有運動」、下一行一共多久、一次運動一列（點了到紀錄頁那一天）；
//   那天也排了課表的話，另外做的運動接在課表清單最後。位置跟休息日、訓練日一樣，不會跳。
// 只開本機的網頁（沒有登入、沒有後端）；資料都是編的（範例課表＋編的紀錄、編的手錶活動）。瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。
// 網頁裡的時鐘撥到 2026-12-09（星期三）晚上九點、之後照常走。
//   node test/web/cf_stack.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { front, HELP } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_stack');
const FREEZE = (() => { const OFF = new Date(2026, 11, 9, 21, 0, 0).getTime() - Date.now();
  return `const R = Date, OFF = ${OFF}; class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + OFF); } static now() { return R.now() + OFF; } } window.Date = D;`; })();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false } }); } catch (e) {}`;
const PRE = `(() => { ${NO_VOICE} ${FREEZE} })();`;
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', n = 0;
  for (let i = 0; i < 120 && n < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight].join(); n = innerWidth === w && k === last ? n + 1 : 0; last = k; } }, w);

const TOOLS = () => {
  const txt = e => e ? e.textContent.trim() : null;
  window.__txt = txt;
  window.__calm = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  window.__stats = async (patch = {}) => {
    Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, jump: false, pick: 0, day: null, who: null, dsel: null, dopen: null, wopen: null, ...patch });
    const old = document.querySelector('#main > *');
    if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh();
    await __t.until(() => document.querySelector('#main > *') !== old);
    window.scrollTo(0, 0); await __calm();
  };
  window.__home = async date => {
    homeSel.date = date; const old = document.querySelector('#main > *');
    if (location.hash !== '#/') location.hash = '#/'; else refresh();
    await __t.until(() => document.querySelector('#main > *') !== old && document.querySelector('.home h1'));
    window.scrollTo(0, 0); await __calm();
  };
  const box = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; };
  window.__box = box;
  /* 紀錄頁「日」：球那一排、右邊那一欄 */
  window.__day = () => {
    const row = document.querySelector('.rmain .rdone');
    const kids = row ? [...row.children].map(k => k.classList.contains('rsess-open')
      ? { kind: 'open', title: txt(k.querySelector('.rsess-head b')), meta: txt(k.querySelector('.rsess-head > span')), close: txt(k.querySelector('.rsess-close')),
          balls: [...k.querySelectorAll('.rsess-balls > .rdone-it')].map(b => ({ name: txt(b.querySelector('b')), line: txt(b.querySelector(':scope > span')), sel: b.classList.contains('sel'), pressed: b.getAttribute('aria-pressed') })) }
      : k.classList.contains('rstack') ? { kind: 'stack', n: txt(k.querySelector('.rpile-c.c1 em')), name: txt(k.querySelector('b')), line: txt(k.querySelector(':scope > span')), sel: k.classList.contains('sel'), exp: k.getAttribute('aria-expanded'), box: box(k) }
      : { kind: k.classList.contains('ract-it') ? 'act' : 'ball', name: txt(k.querySelector('b')), line: txt(k.querySelector(':scope > span')), sel: k.classList.contains('sel') }) : [];
    const p = document.querySelector('.rsplit > .rpanel');
    return { kids, opens: document.querySelectorAll('.rmain .rsess-open').length, panel: p ? { h2: txt(p.querySelector('.rpanel-top h2')), sub: [...p.querySelectorAll('.rpanel-top > p.muted')].map(txt), rows: [...p.querySelectorAll('.rplist > .rpitem')].map(r => txt(r.querySelector('b'))), sets: p.querySelectorAll('.rset').length, label: p.getAttribute('aria-label') } : null,
      sub: txt(document.querySelector('.rbig-sub')), h1: txt(document.querySelector('.rbig h1')) };
  };
  window.__clickStack = async name => { const b = [...document.querySelectorAll('.rmain .rstack')].find(x => txt(x.querySelector('b')) === name); if (!b) throw new Error('沒有這一疊：' + name); b.click(); await __calm(); };
  window.__clickBall = async name => { const b = [...document.querySelectorAll('.rmain .rdone-it:not(.rstack)')].find(x => txt(x.querySelector('b')) === name); if (!b) throw new Error('沒有這一顆：' + name); b.click(); await __calm(); };
  /* 週、月右邊那一天的清單 */
  window.__wlist = () => [...document.querySelectorAll('.rsplit > .rpanel .rplist > *')].map(r => r.classList.contains('rsess-sub')
    ? { kind: 'sub', rows: [...r.querySelectorAll('.rpitem')].map(x => txt(x.querySelector('b'))) }
    : { kind: r.classList.contains('rsess-r') ? 'sess' : r.dataset.act ? 'act' : 'item', name: txt(r.querySelector('b')), line: txt(r.querySelector(':scope > div > span')), n: txt(r.querySelector('.rpile-s > i:last-child')), exp: r.getAttribute('aria-expanded') });
  /* 首頁 */
  window.__homeView = () => ({
    days: [...document.querySelectorAll('.wk-btn')].map(b => ({ date: b.dataset.date, t: txt(b.querySelector('.t')), tick: !!b.querySelector('.t svg'), rest: b.classList.contains('rest'), on: b.classList.contains('on') })),
    eye: txt(document.querySelector('.home-eyebrow')), h1: txt(document.querySelector('.home h1')), meta: (document.querySelector('.home-meta') || {}).textContent || null,
    btn: txt([...document.querySelectorAll('.home .btn-start')].pop() || null), btns: [...document.querySelectorAll('.home .btn-start')].map(txt), footHidden: document.querySelector('.home-foot').hidden,
    rows: [...document.querySelectorAll('.home .hx-row')].map(r => ({ extra: r.classList.contains('hx-extra'), ic: r.querySelector('.hx-thumb.hx-ic') ? (r.querySelector('.hx-thumb.act') ? 'act' : 'strength') : null, name: txt(r.querySelector('.hx-name b')), sub: txt(r.querySelector('.hx-name span')), rx: txt(r.querySelector('.hx-rx')), hr: txt(r.querySelector('.hx-hr')), end: txt(r.querySelector('.hx-vid')) })),
    geom: { nav: box(document.querySelector('.wk-nav')), strip: box(document.querySelector('.wk')), eye: box(document.querySelector('.home-eyebrow')), h1: box(document.querySelector('.home h1')), meta: box(document.querySelector('.home-meta')), head: box(document.querySelector('.home-head')) },
  });
};

/* 編的資料：範例課表（排在今天）、今天兩次訓練＋散步、星期一一次手錶的重訓＋慢跑（沒有課表）、上星期六一次補記＋一次手錶的重訓 */
const SEED = async () => {
  const plan = await commitPlanImport(validatePlan(samplePlan()));
  S.schedule.clear(); const today = ymd(), add = n => ymd(addDays(parseYmd(today), n));
  const s0 = plan.sessions[0], s1 = plan.sessions[1] || plan.sessions[0];
  S.schedule.set(today, { planId: plan.id, sessionId: s0.id }); await saveSchedule();
  const iso = (date, hm) => new Date(`${date}T${hm}:00`).toISOString();
  const itemOf = (exId, n, at, planned) => { const ex = S.exercises.get(exId), timed = !!(planned && planned.durationSec != null);
    return { exerciseId: exId, name: ex.name, bodyParts: ex.bodyParts.slice(), planned, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false,
      sets: Array.from({ length: n }, (_, k) => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: timed ? null : 8 + k, durationSec: timed ? planned.durationSec : null, weightKg: k ? 2 : 0 })), note: '', videoIds: [] }; };
  const mk = (id, sess, date, from, to) => ({ id, planId: plan.id, sessionId: sess.id, planTitle: plan.title, sessionTitle: sess.title, date, startedAt: iso(date, from), endedAt: iso(date, to), status: 'done', note: '', cursor: 0, backfilled: false,
    items: sess.items.map(it => itemOf(it.exerciseId, it.sets, iso(date, from), { sets: it.sets, reps: it.reps, durationSec: it.durationSec, perSide: !!it.perSide, weightKg: it.weightKg, restSec: it.restSec, note: '' })) });
  const garmin = (id, date, from, to, title, exIds, n) => ({ id, planId: null, sessionId: null, planTitle: title, sessionTitle: 'Garmin', date, startedAt: iso(date, from), endedAt: iso(date, to), status: 'done', note: '', cursor: 0, backfilled: false,
    source: 'garmin', sourceId: 'x-' + id, activityId: 'act-' + id, items: exIds.map(e => itemOf(e, n, iso(date, from), null)) });
  const exIds = plan.sessions.flatMap(x => x.items.map(i => i.exerciseId)).filter((v, i, a) => a.indexOf(v) === i);
  const A = mk('st-a', s0, today, '09:30', '10:18'), B = mk('st-b', s1, today, '19:05', '19:42');
  B.items = B.items.slice(0, 3);   // 自主訓練只做了三個動作
  const G = garmin('st-g', add(-2), '08:00', '08:40', '早上重訓', exIds.slice(0, 5), 2);
  const G2 = garmin('st-g2', add(-4), '16:00', '16:30', '下午重訓', exIds.slice(0, 3), 2);
  const logs = [A, B, G, G2];
  const acts = [
    { schema: 'activity/v1', id: 'act-st-g', type: 'strength', date: G.date, startedAt: `${G.date}T08:00:00`, title: '早上重訓', durationSec: 2400, avgHr: 112, source: 'garmin', logId: G.id },
    { schema: 'activity/v1', id: 'act-st-g2', type: 'strength', date: G2.date, startedAt: `${G2.date}T16:00:00`, title: '下午重訓', durationSec: 1800, avgHr: 104, source: 'garmin', logId: G2.id },
    { schema: 'activity/v1', id: 'act-run', type: 'running', date: G.date, startedAt: `${G.date}T17:30:00`, title: '傍晚慢跑', durationSec: 1800, distanceM: 4000, avgHr: 135 },
    { schema: 'activity/v1', id: 'act-walk', type: 'walking', date: today, startedAt: `${today}T15:00:00`, title: '散步', durationSec: 1500, distanceM: 2400, avgHr: 98 },
  ];
  for (const l of logs) { S.logs.set(l.id, l); await DB.put('logs', l); }
  for (const a of acts) { S.activities.set(a.id, a); await DB.put('activities', a); }
  await addPastLog(plan, s0, add(-4));   // 上星期六：補記的那一次（沒有實際時間）
  return { plan: plan.title, s0: s0.title, s1: s1.title, n0: new Set(A.items.map(i => i.exerciseId)).size, sets0: A.items.reduce((n, i) => n + i.sets.length, 0), names0: A.items.map(i => i.name), names1: B.items.map(i => i.name),
    nB: B.items.length, setsB: B.items.reduce((n, i) => n + i.sets.length, 0), today, mon: add(-2), tue: add(-1), sat: add(-4), gNames: G.items.map(i => i.name), nS0: s0.items.length };
};

(async () => {
  const srv = await front(DEPLOY_DIR, null);
  const P = await open(srv.url + '/', 'stack', { pre: PRE, plans: 0 });
  await P.ev(HELP); await P.ev(TOOLS);
  const D = await P.ev(SEED);
  const md = s => `${+s.slice(5, 7)}/${+s.slice(8, 10)}`;

  /* ---------- S1 今天兩次訓練：兩疊＋散步 ---------- */
  await P.ev(() => __stats({}));
  let v = await P.ev(() => __day());
  check('S1 a day with two sessions shows one stack per session (number = exercises, name, time・N 個動作), then the walk; the first stack is selected and nothing is open',
    same(v.kids.map(k => k.kind), ['stack', 'stack', 'act']) && v.kids[0].n === String(D.n0) && v.kids[0].name === D.s0 && v.kids[0].line === `09:30・${D.n0} 個動作` && v.kids[0].sel && v.kids[0].exp === 'false'
    && v.kids[1].name === D.s1 && v.kids[1].line === `19:05・${D.nB} 個動作` && !v.kids[1].sel && v.kids[2].name === '散步' && v.opens === 0, v.kids);
  check('S1b with a stack selected the panel is that session: its name, 09:30 – 10:18・N 個動作・K 組, the plan name, then one row per exercise',
    v.panel.h2 === D.s0 && v.panel.sub[0] === `09:30 – 10:18・${D.n0} 個動作・${D.sets0} 組` && v.panel.sub[1] === D.plan && same(v.panel.rows, D.names0), v.panel);

  /* ---------- S1c 練完那一頁按「看紀錄」：選好剛剛做完的那一次，不是今天最早的那一次；之前停在看年也會回到這一天 ---------- */
  const fin = await P.ev(async () => {
    await __stats({ tab: 'year' }); location.hash = '#/train/st-b'; await __t.until(() => document.querySelector('#main .fin-did'), 4000);
    const rows = [...document.querySelectorAll('#main .fin-did .fin-row')].map(r => [__txt(r.querySelector('strong')), __txt(r.querySelector('.fin-sets'))]);
    await __t.click('看紀錄', document.querySelector('#main')); await __t.until(() => location.hash === '#/stats' && document.querySelector('.rmain .rdone')); await __calm(); return { rows, v: __day() };
  });
  check('S1c "看紀錄" on the finish page of the second session opens that day with the second session selected and its exercises listed (even when the records page was left on 年)',
    same(fin.rows.map(r => r[0]), D.names1) && fin.rows.every(r => /組/.test(r[1])) && same(fin.v.kids.map(k => k.kind), ['stack', 'stack', 'act']) && !fin.v.kids[0].sel && fin.v.kids[1].sel && fin.v.panel.h2 === D.s1 && same(fin.v.panel.rows, D.names1), fin);
  await P.ev(() => __stats({}));

  /* ---------- S2 點第二疊：在原地攤開 ---------- */
  const before = v.kids[0].box;
  await P.ev(n => __clickStack(n), D.s1);
  v = await P.ev(() => __day());
  check('S2 tapping the second stack opens it in place: a framed box with the name, 19:05 – 19:42・N 個動作・K 組 and 收起, its balls inside with the first one selected; the first stack stays where it was',
    same(v.kids.map(k => k.kind), ['stack', 'open', 'act']) && v.opens === 1 && v.kids[1].title === D.s1 && v.kids[1].meta === `19:05 – 19:42・${D.nB} 個動作・${D.setsB} 組` && v.kids[1].close === '收起'
    && same(v.kids[1].balls.map(b => b.name), D.names1) && v.kids[1].balls[0].sel && v.kids[1].balls[0].pressed === 'true' && v.kids[1].balls.filter(b => b.sel).length === 1 && same(v.kids[0].box, before), v.kids);
  check('S2b with a ball of the open stack selected the panel is that exercise (sets, like before)', v.panel.h2 === D.names1[0] && v.panel.sets > 0 && v.panel.label === `${D.names1[0]}做了什麼`, v.panel);
  await P.ev(n => __clickBall(n), D.names1[1]);
  v = await P.ev(() => __day());
  check('S2c another ball in the open stack: it is selected and the panel follows', v.kids[1].balls[1].sel && !v.kids[1].balls[0].sel && v.panel.h2 === D.names1[1], v.panel);

  /* ---------- S3 一次只打開一疊 ---------- */
  await P.ev(n => __clickStack(n), D.s0);
  v = await P.ev(() => __day());
  check('S3 opening the first stack closes the second (only one open at a time)', same(v.kids.map(k => k.kind), ['open', 'stack', 'act']) && v.opens === 1 && v.kids[0].title === D.s0 && v.kids[0].balls.length === D.names0.length && v.kids[1].name === D.s1, v.kids.map(k => k.kind));

  /* ---------- S4 收起 ---------- */
  await P.ev(async () => { await __t.click('收起'); await __calm(); });
  v = await P.ev(() => __day());
  check('S4 收起 folds it back into its stack, the stack is selected and the panel is the session list again', same(v.kids.map(k => k.kind), ['stack', 'stack', 'act']) && v.kids[0].sel && v.opens === 0 && v.panel.h2 === D.s0 && v.panel.rows.length === D.names0.length, v);

  /* ---------- S5 從右邊的清單點一個動作 ---------- */
  await P.ev(async n => { const b = [...document.querySelectorAll('.rsplit > .rpanel .rplist > .rpitem')].find(r => __txt(r.querySelector('b')) === n); b.click(); await __calm(); }, D.names0[2]);
  v = await P.ev(() => __day());
  check('S5 tapping an exercise in the session list opens that stack with that ball selected', v.kids[0].kind === 'open' && v.kids[0].balls[2].sel && v.panel.h2 === D.names0[2], v.panel);

  /* ---------- S6 散步 ---------- */
  await P.ev(() => __clickBall('散步'));
  v = await P.ev(() => __day());
  check('S6 the walk is still a blue ball of its own; tapping it shows the walk (the open stack stays open, nothing in it selected)', v.kids[2].kind === 'act' && v.kids[2].sel && v.panel.h2 === '散步' && v.kids[0].kind === 'open' && v.kids[0].balls.every(b => !b.sel), v);

  /* ---------- S7 只有一次訓練的日子 ---------- */
  await P.ev(async d => { await __stats({ day: d }); }, D.mon);
  v = await P.ev(() => __day());
  check('S7 a day with one session (a watch strength workout) keeps the plain balls, no stacks', v.kids.filter(k => k.kind === 'stack' || k.kind === 'open').length === 0 && same(v.kids.filter(k => k.kind === 'ball').map(k => k.name), D.gNames) && v.kids.filter(k => k.kind === 'act').length === 1, v.kids.map(k => k.kind + ':' + k.name));

  /* ---------- S8 補記 ---------- */
  await P.ev(async d => { await __stats({ day: d }); }, D.sat);
  v = await P.ev(() => __day());
  const bf = v.kids.find(k => k.kind === 'stack' && k.name === D.s0);
  check('S8 a back-filled session has no real time: its stack says 補記・N 個動作 and the panel 補記・N 個動作・K 組',
    v.kids.filter(k => k.kind === 'stack').length === 2 && bf && bf.line === `補記・${D.nS0} 個動作` && v.panel.h2 === D.s0 && /^補記・\d+ 個動作・\d+ 組$/.test(v.panel.sub[0]), v);
  const g2 = v.kids.find(k => k.kind === 'stack' && k.name !== D.s0);
  check('S8b a watch workout with no plan is named 名稱（Garmin） and keeps its time', g2 && g2.name === '下午重訓（Garmin）' && g2.line === '16:00・3 個動作', g2);

  /* ---------- S10 從「最佳」到每日看這一天 ---------- */
  const s10 = await P.ev(async n => { await __stats({ tab: 'best' }); const r = [...document.querySelectorAll('.rbest-row')].find(x => __txt(x.querySelector('b')) === n); if (!r) return null;
    r.click(); await __calm(); await __t.click('到每日看這一天', document.querySelector('.rsplit > .rpanel')); await __calm(); return __day(); }, D.names1[1]);
  check('S10 「到每日看這一天」 from a best of the second session opens that stack with that exercise selected',
    !!s10 && same(s10.kids.map(k => k.kind), ['stack', 'open', 'act']) && s10.kids[1].title === D.s1 && s10.kids[1].balls[1].sel && s10.panel.h2 === D.names1[1], s10 && { kids: s10.kids.map(k => k.kind), panel: s10.panel });

  /* ---------- S9 週：右邊那一天的清單 ---------- */
  await P.ev(async d => { await __stats({ tab: 'week', sub: d }); }, D.today);
  let w = await P.ev(() => __wlist());
  check('S9 in 週 the day\'s list has one row per session (small stack with the number, name, time・N 個動作・K 組, closed), then the walk',
    same(w.map(r => r.kind), ['sess', 'sess', 'act']) && w[0].name === D.s0 && w[0].n === String(D.n0) && w[0].line === `09:30 – 10:18・${D.n0} 個動作・${D.sets0} 組` && w[0].exp === 'false' && w[1].name === D.s1, w);
  await P.ev(async () => { document.querySelector('.rsplit > .rpanel .rsess-r').click(); await __calm(); });
  w = await P.ev(() => __wlist());
  check('S9b tapping a session row opens its exercises below it', same(w.map(r => r.kind), ['sess', 'sub', 'sess', 'act']) && w[0].exp === 'true' && same(w[1].rows, D.names0), w);
  await P.ev(async () => { document.querySelectorAll('.rsplit > .rpanel .rsess-r')[1].click(); await __calm(); });
  w = await P.ev(() => __wlist());
  check('S9c opening the other session closes the first', same(w.map(r => r.kind), ['sess', 'sess', 'sub', 'act']) && w[0].exp === 'false' && w[1].exp === 'true' && same(w[2].rows, D.names1), w);
  await P.ev(async () => { document.querySelectorAll('.rsplit > .rpanel .rsess-r')[1].click(); await __calm(); });
  w = await P.ev(() => __wlist());
  check('S9d tapping it again closes it', same(w.map(r => r.kind), ['sess', 'sess', 'act']) && w.every(r => r.exp !== 'true'), w);
  await P.ev(async d => { await __stats({ tab: 'week', sub: d }); }, D.mon);
  w = await P.ev(() => __wlist());
  check('S9e a day with one session keeps one row per exercise', w.filter(r => r.kind === 'sess').length === 0 && same(w.filter(r => r.kind === 'item').map(r => r.name), D.gNames), w);

  /* ---------- H1 首頁的週列 ---------- */
  await P.ev(d => __home(d), D.tue);
  const rest = await P.ev(() => __homeView());
  check('H1 the day strip: the Monday with only watch exercise says ✓ 有運動 (not the grey rest style); Tuesday is still 休息',
    (d => d && d.t === '有運動' && d.tick && !d.rest)(rest.days.find(d => d.date === D.mon)) && (d => d && d.t === '休息' && d.rest)(rest.days.find(d => d.date === D.tue)) && rest.h1 === '休息日', rest.days);

  /* ---------- H2 有運動、沒有課表的那一天 ---------- */
  await P.ev(d => __home(d), D.mon);
  let hm = await P.ev(() => __homeView());
  check('H2 that day: 這一天有運動, 一共 1 小時 10 分, one row per exercise (watch strength: 名稱（Garmin）, 5 個動作・10 組, 40 分鐘, 平均心率 112, 看紀錄; run: 4 公里・30 分鐘, 平均心率 135), no plan links',
    /^(昨天|前天|這一天)有運動$/.test(hm.h1) && hm.meta === '一共 1 小時 10 分' && hm.btn === '新增紀錄' && hm.footHidden
    && same(hm.rows, [{ extra: true, ic: 'strength', name: '早上重訓（Garmin）', sub: '5 個動作・10 組', rx: '40 分鐘', hr: '平均心率 112', end: '看紀錄' }, { extra: true, ic: 'act', name: '傍晚慢跑', sub: '跑步', rx: '4 公里・30 分鐘', hr: '平均心率 135', end: '看紀錄' }]), hm);
  const at = g => Object.fromEntries(Object.entries(g).map(([k, b]) => [k, k === 'nav' || k === 'strip' || k === 'head' ? b : k === 'meta' ? [b[0], b[1]] : [b[0], b[1], b[3]]]));   // 字的寬度（和說明那一行的高度）跟著內容；左上角和整塊的大小不變
  check('H3 the week row, the strip, the date, the big title and the line under it are exactly where they are on a rest day', same(at(hm.geom), at(rest.geom)), { rest: rest.geom, moved: hm.geom });
  await P.ev(async () => { document.querySelector('.home .hx-extra').click(); await __t.until(() => document.querySelector('.rtop')); await __calm(); });
  const to = await P.ev(() => ({ hash: location.hash, tab: statsState.tab, day: statsState.day }));
  check('H4 tapping a row opens the records page on that day', to.hash === '#/stats' && to.tab === 'today' && to.day === D.mon, to);

  /* ---------- H5 排了課表的今天：另外做的運動接在最後 ---------- */
  await P.ev(d => __home(d), D.today);
  hm = await P.ev(() => __homeView());
  const plain = hm.rows.filter(r => !r.extra);
  check('H5 the planned day keeps its plan list, and the other exercise of the day follows at the end (the walk at 15:00, then the second session at 19:05)',
    hm.h1 === D.s0 && plain.length === D.nS0 && same(hm.rows.slice(-2).map(r => [r.extra, r.ic, r.name, r.sub, r.rx, r.hr, r.end]), [[true, 'act', '散步', '走路', '2.4 公里・25 分鐘', '平均心率 98', '看紀錄'], [true, 'strength', D.s1, `${D.nB} 個動作・${D.setsB} 組`, '37 分鐘', '', '看紀錄']])
    && hm.rows.findIndex(r => r.extra) === plain.length, hm.rows.slice(-3));
  const trainGeom = hm.geom;
  check('H5b nothing above the list moves between the training day and the day with exercise', same(at(trainGeom), at(rest.geom)), { trainGeom, rest: rest.geom });

  /* ---------- H6 今天有運動、沒有課表（今天、往後的日子照樣有「選這一天的課表」） ---------- */
  const t6 = await P.ev(async d => { const keep = [...S.logs.values()].filter(l => l.date === d), sch = S.schedule.get(d);
    for (const l of keep) S.logs.delete(l.id); S.schedule.delete(d);
    await __home(d); const out = __homeView();
    for (const l of keep) S.logs.set(l.id, l); S.schedule.set(d, sch); return out; }, D.today);
  check('H6 today with only a walk: 今天有運動, 一共 25 分鐘, the walk row, and 選這一天的課表 stays where it is on a rest day', t6.h1 === '今天有運動' && t6.meta === '一共 25 分鐘' && t6.btn === '新增紀錄' && t6.btns[1] === '選這一天的課表' && t6.btns[0] === '直接開始' && t6.rows.length === 1 && t6.rows[0].name === '散步'
    && (d => d.t === '有運動' && d.tick && !d.rest)(t6.days.find(d => d.date === D.today)), t6);

  /* ---------- W 三種寬度 ---------- */
  const SHOTS = [];
  const shot = async (name, w) => { const sz = await P.ev(() => [document.documentElement.clientWidth, Math.max(document.documentElement.scrollHeight, innerHeight)]);
    const r = await P.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: sz[0], height: Math.min(sz[1], w === 390 ? 2600 : 1400), scale: 1 } });
    const f = path.join(OUT, `${name}-${w}.png`); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); SHOTS.push(f); };
  const over = {};
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await P.size(w, hh); await steady(P, w); over[w] = {};
    await P.ev(() => __stats({})); over[w].closed = await P.ev(() => __t.overflow()); await shot('stack-closed', w);
    await P.ev(n => __clickStack(n), D.s0); over[w].open = await P.ev(() => __t.overflow()); await P.ev(() => window.scrollTo(0, 0)); await shot('stack-open', w);
    await P.ev(async d => { await __stats({ tab: 'week', sub: d }); document.querySelector('.rsplit > .rpanel .rsess-r').click(); await __calm(); window.scrollTo(0, 0); }, D.today); over[w].week = await P.ev(() => __t.overflow()); await shot('stack-week', w);
    await P.ev(d => __home(d), D.mon); over[w].home = await P.ev(() => __t.overflow()); await shot('home-moved', w);
    await P.ev(d => __home(d), D.today); over[w].plan = await P.ev(() => __t.overflow()); await shot('home-plan', w);
  }
  await P.size(1728, 1000); await steady(P, 1728);
  check('W1 no sideways scrolling at 1728, 1280 and 390 (stacks closed and open, the week list, the home page with exercise and with a plan)', Object.values(over).every(o => Object.values(o).every(x => x <= 0)), over);
  const errs = P.errs;
  check('W2 no errors on the page during all of this', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await P.close(); await srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

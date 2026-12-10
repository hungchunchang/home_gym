// 耐力課（M8，D 選 B）：跑步、騎車這類的一次訓練用步驟寫（熱身 → 重複 5 次［快跑／恢復］→ 緩和），不列動作。
// 訓練計劃那一天：上面一張強度圖（寬是時間、高是強度），下面一步一列、重複的框在一起；「記成做完了」記一筆那種運動的活動，
// 那一天有同一種運動的活動就自動打勾、最上面一條連到那一筆；課表頁、編輯課表只看步驟（沒有「開始訓練」「補記做過的日子」）。
// 匯出 JSON 再匯入一樣。三種寬度、英文、日文不會擠出去。沒有跳出瀏覽器的對話框，網頁沒有錯誤。
// 只開本機的網頁（沒有登入、沒有後端）；課表、活動都是編的。瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。
//   node test/web/cf_endurance.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js');
const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {} } }); } catch (e) {}`;
const NO_DIALOG = `window.__dlg = []; for (const k of ['alert', 'confirm', 'prompt']) window[k] = (...a) => { window.__dlg.push(k + ':' + String(a[0])); return k === 'confirm' ? true : null; };`;
const PRE = `(() => { ${NO_VOICE} ${NO_DIALOG} })();`;

const SEED = async () => {
  const raw = { schema: 'workout-plan/v1', title: '跑步週', weekOf: ymd(mondayOf(new Date())), notes: '每週多跑 5 分鐘', sessions: [{ title: '跑步間歇', sport: 'running', steps: [
    { type: 'warmup', durationSec: 900, note: '輕鬆跑', target: { type: 'heartRate', min: 120, max: 140 } },
    { repeat: 5, steps: [{ type: 'interval', durationSec: 300, note: '快跑', target: { type: 'speed', value: 12.9 }, inclinePct: 2 }, { type: 'recovery', durationSec: 120, note: '走路' }] },
    { type: 'cooldown', durationSec: 600, note: '走路' }] }] };
  const v = validatePlan(raw); if (v.errors.length) throw new Error(v.errors.join('；'));
  const plan = await commitPlanImport(v), today = ymd();
  await assignTraining(today, plan, plan.sessions[0]);
  return { id: plan.id, today };
};
const HOME = () => {
  const q = s => [...document.querySelectorAll('#main ' + s)], txt = e => e ? e.textContent.trim() : null;
  return { h1: txt(document.querySelector('#main .home-title h1')), meta: txt(document.querySelector('#main .home-meta')), start: q('.home-head .btn-start').map(txt),
    bars: q('.en-graph > i').length, hard: q('.en-graph > i.hard').length, rows: q('.en-row').map(r => [txt(r.querySelector('.en-k')), txt(r.querySelector('.en-n > b')), txt(r.querySelector('.en-n > span')), txt(r.querySelector('.en-d'))]),
    rep: q('.en-rep > h3').map(txt), inRep: q('.en-rep .en-row').length, on: q('.en-row .en-ok.on').length, done: txt(document.querySelector('#main .en-done')), strip: !!document.querySelector('.wk-btn.on .t svg'),
    graphFirst: (() => { const l = document.querySelector('#main .en-list'); return l ? [...l.children].filter(c => !c.classList.contains('en-done'))[0].className : null; })() };
};

(async () => {
  const srv = await front(DEPLOY_DIR, null);
  const P = await open(srv.url + '/', 'endurance', { pre: PRE, plans: 0 });
  const D = await P.ev(SEED);
  await P.ev(async () => { location.hash = '#/'; route(); await __t.idle(400); });
  const h0 = await P.ev(HOME);
  check('E1 on its day the run shows its name, sport, number of steps and minutes, one "記成做完了" button, the intensity graph first (12 bars, the 5 intervals tallest) and then one row per step: kind, what to do, the target, how long; the repeated two are framed under "重複 5 次"; nothing is ticked yet',
    h0.h1 === '跑步間歇' && h0.meta === '跑步週・跑步・12 個步驟，大約 60 分鐘' && same(h0.start, ['記成做完了']) && h0.graphFirst === 'en-graph' && h0.bars === 12 && h0.hard === 5
    && same(h0.rows, [['熱身', '輕鬆跑', '心率 120–140', '15 分鐘'], ['間歇', '快跑', '12.9 km/h・坡度 2%', '5 分鐘'], ['恢復', '走路', null, '2 分鐘'], ['緩和', '走路', null, '10 分鐘']])
    && same(h0.rep, ['重複 5 次']) && h0.inRep === 2 && h0.on === 0 && h0.done === null && !h0.strip, h0);
  await P.ev(async () => { document.querySelector('#main .home-head .btn-start').click(); await __t.idle(400); });
  const h1 = await P.ev(HOME), acts = await P.ev(d => [...S.activities.values()].filter(a => a.date === d).map(a => [a.type, a.title, a.durationSec, a.source]), D.today);
  check('E2 "記成做完了" records one running activity on that day (named after the session, with its planned minutes): the session is then checked off by itself (every step ticked, the day in the week strip ticked) and the top bar links to that activity; the button is gone',
    same(acts, [['running', '跑步間歇', 3600, 'plan']]) && h1.on === 4 && /^做完了/.test(h1.done || '') && h1.strip && same(h1.start, []), [acts, h1]);
  /* 手錶匯入的另一筆跑步：先記的那一筆算這一次，第二筆接在下面 */
  await P.ev(async () => { await DB.clear('activities').catch(() => {}); S.activities.clear(); const d = ymd(), a = { id: 'act_w', date: d, startedAt: d + 'T07:10:00', type: 'running', title: '跑步機', distanceM: 7600, durationSec: 2970, avgHr: 152, source: 'garmin', sourceId: '1' };
    S.activities.set(a.id, a); route(); await __t.idle(300); });
  const h2 = await P.ev(HOME);
  check('E3 a run from the watch on that day ticks it off the same way, and the bar says what was done (distance, time, average heart rate)', h2.on === 4 && h2.done === '做完了跑步機・7.6 公里・50 分鐘・平均心率 152', h2);
  await P.ev(async id => { location.hash = '#/plan/' + id; await __t.idle(400); }, D.id);
  const pl = await P.ev(() => ({ btns: [...document.querySelectorAll('#main .day-row .btn')].map(b => b.textContent.trim()), rows: document.querySelectorAll('#main .en-row').length, oks: document.querySelectorAll('#main .en-ok').length, graph: !!document.querySelector('#main .en-graph') }));
  await P.ev(async id => { location.hash = `#/plan/${id}/edit`; await __t.idle(400); }, D.id);
  const ed = await P.ev(() => ({ h2: [...document.querySelectorAll('#main [data-g] h2')].map(x => x.textContent.trim()), rows: document.querySelectorAll('#main [data-g] .en-row').length, add: !!document.querySelector('#main [data-g] .btn-add, #main [data-g] .add-ex') }));
  check('E4 the plan page shows the graph and the steps without ticks, and only "排到日期" (no "開始訓練" or "補記做過的日子"); the editor shows the steps as they are',
    same(pl.btns, ['排到日期']) && pl.rows === 4 && pl.oks === 0 && pl.graph && same(ed.h2, ['「跑步間歇」的步驟']) && ed.rows === 4, [pl, ed]);
  const rt = await P.ev(id => { const p = S.plans.get(id), j = planToJson(p), v = validatePlan(j); return { errs: v.errors, same: JSON.stringify(v.plan.sessions[0].steps) === JSON.stringify(p.sessions[0].steps), sport: v.plan.sessions[0].sport }; }, D.id);
  check('E5 the plan exported as JSON imports back the same (sport and every step)', rt.errs.length === 0 && rt.same && rt.sport === 'running', rt);
  const over = {};
  for (const lang of ['zh', 'en', 'ja']) {
    if (lang !== 'zh') { await P.ev(l => localStorage.setItem('homegym-lang', l), lang); await P.reload(); }
    for (const [w, hh] of [[1728, 1000], [1280, 900], [390, 844]]) {
      await P.size(w, hh);
      await P.ev(async () => { location.hash = '#/'; route(); await __t.idle(300); });
      over[lang + w] = await P.ev(() => __t.overflow() + [...document.querySelectorAll('#main .en-row, #main .en-done')].filter(e => e.scrollWidth > e.clientWidth + 1).length);
    }
  }
  check('E6 nothing sticks out sideways at 1728, 1280 and 390, in Chinese, English and Japanese', Object.values(over).every(v => v <= 0), over);
  const dlg = await P.ev(() => window.__dlg);
  check('E7 no browser dialog and no errors on the page', dlg.length === 0 && P.errs.length === 0, [dlg, P.errs]);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await P.close(); await srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

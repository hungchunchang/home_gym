// 時間的寫法（使用者說的：「時間如果超過一分鐘就顯示分鐘，或是可以在設定中改」）。
// 一組做多久、撐多久、組間休息：預設是「超過一分鐘寫分鐘」（45 秒、1 分 30 秒、2 分鐘），設定裡「時間」選「都寫秒」就照舊寫 90 秒。
// 看課表、編輯課表的調整視窗（分、秒兩格，按到一分鐘寬度不變）、訓練畫面的目標、文字說明、組間休息時改剛剛那一組、紀錄頁那一天、個人最佳、
// 動作頁的紀錄；換成「都寫秒」之後全部換回秒、重新載入還在、而且是跟著帳號走的那幾項設定之一；給 AI 的提示詞一律是秒。
// 只開本機的網頁（沒有登入、沒有後端）；課表、紀錄都是編的。瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。
//   node test/web/time_fmt.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('time_fmt');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false } }); } catch (e) {}`;
const NO_DIALOG = `window.__dlg = []; for (const k of ['alert', 'confirm', 'prompt']) window[k] = (...a) => { window.__dlg.push(k + ':' + String(a[0])); return k === 'confirm' ? true : null; };`;
const PRE = `(() => { ${NO_VOICE} ${NO_DIALOG} })();`;
const DAY = '2026-12-08';

const TOOLS = () => {
  const txt = e => e ? e.textContent.replace(/\s+/g, ' ').trim() : null;
  window.__txt = txt;
  window.__calm = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  window.__closeModals = async () => { for (let i = 0; i < 5 && __t.modal(); i++) { __t.modal().querySelector('.modal-x').click(); await __t.idle(200); } };
  /* 一個時間的加減：分、秒兩格的話是 ['1', '分', '30', '秒']，只有一格是 ['90', '秒'] */
  window.__step = st => [...st.querySelectorAll('input, .st-unit')].map(e => e.tagName === 'INPUT' ? e.value : txt(e));
  window.__plan = async id => { await __t.go('#/plan/' + id); await __t.until(() => document.querySelector('#main .rx')); await __calm(); return [...document.querySelectorAll('#main .rx')].map(txt); };
  window.__adj = async (id, n = 0) => { await __t.go(`#/plan/${id}/edit`); await __t.until(() => document.querySelector('#main [data-adj]')); document.querySelectorAll('#main [data-adj]')[n].click(); await __t.until(() => __t.modal()); await __t.idle(200);
    const m = __t.modal(); return { labels: [...m.querySelectorAll('.set-line > .label')].map(txt), steps: [...m.querySelectorAll('.stepper')].map(st => ({ clock: st.classList.contains('clock'), v: __step(st), w: Math.round(st.getBoundingClientRect().width) })) }; };
  window.__setTime = v => { S.settings.timeUnit = v; saveSettings(); };
  window.__stats = async (patch = {}) => {
    Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, jump: false, pick: 0, day: null, ...patch });
    const old = document.querySelector('#main > *');
    if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh();
    await __t.until(() => document.querySelector('#main > *') !== old);
    await __calm();
  };
  window.__panel = () => { const p = document.querySelector('.rsplit > .rpanel'); return p ? { h2: txt(p.querySelector('h2')), best: txt(p.querySelector('.rbest-line')), sets: [...p.querySelectorAll('.rset')].map(r => [...r.children].map(c => txt(c)).join('|')) } : null; };
  window.__ball = async name => { const b = [...document.querySelectorAll('.rdone-it')].find(x => txt(x.querySelector('b')) === name); if (!b) throw new Error('沒有這顆球：' + name); b.click(); await __calm(); return __panel(); };
};
const SEED = async day => {
  const p = await commitPlanImport(validatePlan({ schema: 'workout-plan/v1', title: '計時的課表', weekOf: '2026-12-07', notes: '',
    exercises: [{ id: 'tf-plank', name: '棒式', bodyParts: ['核心'], description: '手肘撐地，身體打直' }, { id: 'tf-stand', name: '扶椅單腳站', bodyParts: ['平衡'], description: '扶著椅背單腳站' },
      { id: 'tf-wall', name: '靠牆蹲', bodyParts: ['大腿前側'], description: '背靠牆往下坐' }],
    sessions: [{ title: '計時', day: 'mon', items: [
      { exerciseId: 'tf-plank', sets: 2, durationSec: 90, restSec: 90 },
      { exerciseId: 'tf-stand', sets: 2, durationSec: 45, perSide: true, restSec: 30 },
      { exerciseId: 'tf-wall', sets: 1, durationSec: 120, restSec: 60 }] }] }));
  const plan = S.plans.get(p.id), se = plan.sessions[0], at = day + 'T04:00:00.000Z';
  const item = (pi, secs) => { const x = se.items[pi], ex = S.exercises.get(x.exerciseId);
    return { exerciseId: x.exerciseId, name: ex.name, bodyParts: ex.bodyParts.slice(), planned: { sets: x.sets, reps: null, durationSec: x.durationSec, perSide: !!x.perSide, weightKg: 0, restSec: x.restSec, note: '' },
      phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: secs.map(s => ({ startedAt: at, endedAt: at, elapsedSec: s, reps: null, durationSec: s, weightKg: 0 })), note: '', videoIds: [] }; };
  const log = { id: 'tf-log', planId: plan.id, sessionId: se.id, planTitle: plan.title, sessionTitle: se.title, date: day, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true,
    items: [item(0, [90, 75]), item(1, [45, 45]), item(2, [120])] };
  S.logs.set(log.id, log); await DB.put('logs', log);
  return { plan: p.id, ex: se.items.map(i => i.exerciseId) };
};

(async () => {
  const srv = await front(DEPLOY_DIR, null);
  const P = await open(srv.url + '/', 'timefmt', { pre: PRE, plans: 0 });
  await P.ev(TOOLS);
  const D = await P.ev(SEED, DAY);

  /* ---------- 預設：超過一分鐘寫分鐘 ---------- */
  const def = await P.ev(() => S.settings.timeUnit);
  let rx = await P.ev(id => __plan(id), D.plan);
  check('T1 by default a plan reads in minutes once a time reaches a minute: 2 組 × 1 分 30 秒, 每邊 45 秒 stays seconds, 2 分鐘 for whole minutes; the rest the same (1 分 30 秒, 30 秒, 1 分鐘)',
    def === 'min' && same(rx, ['2 組 × 1 分 30 秒・組間休息 1 分 30 秒', '2 組 × 每邊 45 秒・組間休息 30 秒', '1 組 × 2 分鐘・組間休息 1 分鐘']), { def, rx });

  let adj = await P.ev(id => __adj(id, 0), D.plan);
  check('T2 the adjust dialog: 每組時間 and 組間休息 are two boxes each, 分 and 秒 (1 分 30 秒)',
    adj.labels.includes('每組時間') && adj.labels.includes('組間休息') && same(adj.steps.filter(s => s.clock).map(s => s.v), [['1', '分', '30', '秒'], ['1', '分', '30', '秒']]), adj);
  const walk = await P.ev(async () => {
    const m = __t.modal(), st = [...m.querySelectorAll('.stepper.clock')][0], btn = l => st.querySelector(`button[aria-label="每組時間 ${l}"]`), out = [];
    const w = () => Math.round(st.getBoundingClientRect().width), left = () => Math.round(m.querySelector('.stepper.clock .st-btn:last-child').getBoundingClientRect().left);
    const w0 = w(), l0 = left();
    for (let k = 0; k < 7; k++) { btn('減少').click(); await __t.frames(1); out.push(__step(st).join('')); }
    const w1 = w(), l1 = left();
    btn('增加').click(); await __t.frames(1); out.push(__step(st).join(''));
    const sIn = st.querySelectorAll('input')[1]; sIn.value = '95'; sIn.dispatchEvent(new Event('change', { bubbles: true })); await __t.frames(1); out.push(__step(st).join(''));
    const mIn = st.querySelectorAll('input')[0]; mIn.value = '0'; mIn.dispatchEvent(new Event('change', { bubbles: true })); await __t.frames(1); out.push(__step(st).join(''));
    return { out, w0, w1, l0, l1 };
  });
  check('T3 the boxes step 5 seconds at a time and carry across the minute (1 分 0 秒 → 0 分 55 秒); typing 95 in 秒 (with 1 分) becomes 2 分 35 秒, then 0 in 分 makes it 0 分 35 秒; nothing gets wider or moves when it drops under a minute',
    same(walk.out, ['1分25秒', '1分20秒', '1分15秒', '1分10秒', '1分5秒', '1分0秒', '0分55秒', '1分0秒', '2分35秒', '0分35秒']) && walk.w0 === walk.w1 && walk.l0 === walk.l1, walk);
  await P.ev(() => __closeModals());   // 不存：課表照舊是 90 秒

  /* ---------- 訓練畫面 ---------- */
  const tr = await P.ev(async id => {
    const plan = S.plans.get(id); startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000); await __t.frames(2);
    const t = document.querySelector('#main .tr-target'), out = { target: __txt(t), big: [...t.querySelectorAll('b')].map(__txt), small: [...t.querySelectorAll('span')].map(__txt) };
    await __t.click('看文字說明'); await __t.idle(200); out.help = __txt(__t.modal().querySelector('.modal-body')); await __closeModals();
    return out;
  }, D.plan);
  check('T4 training: the target is a big 1 and 30 with small 分 and 秒; the text help says 2 組 × 1 分 30 秒，組間休息 1 分 30 秒',
    same(tr.big, ['1', '30']) && same(tr.small, ['分', '秒']) && /2 組 × 1 分 30 秒，組間休息 1 分 30 秒/.test(tr.help), tr);
  await P.shot(path.join(OUT, 'train-min-1728.png'));
  const rest = await P.ev(async () => {
    const log = [...S.logs.values()].find(l => l.status === 'active'), it = log.items[log.cursor || 0];
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.frames(2);
    it.setStartedAt = Date.now() - 95000;   // 撐了 95 秒（記成課表上的 90 秒）
    await __t.until(() => { const b = document.querySelector('#main .tr-panel .big-btn'); return b && /做完|停/.test(b.textContent); }, 3000);
    document.querySelector('#main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .rest-num'), 3000); await __t.frames(2);
    const st = document.querySelector('#main .rs-pin .stepper.clock') || document.querySelector('#main .stepper.clock');
    return { num: __txt(document.querySelector('#main .rest-num')), step: st ? __step(st) : null, sets: it.sets.map(x => x.durationSec) };
  });
  check('T5 resting after a 90-second set: the countdown reads 1:30 and the last set can be fixed in 分 and 秒 (1 分 30 秒)', /^1:(30|29)$/.test(rest.num) && same(rest.step, ['1', '分', '30', '秒']) && same(rest.sets, [90]), rest);
  await P.shot(path.join(OUT, 'rest-min-1728.png'));

  /* ---------- 紀錄頁 ---------- */
  const rec = await P.ev(async d => { await __stats({ tab: 'today', day: d }); return { plank: await __ball('棒式'), wall: await __ball('靠牆蹲'), stand: await __ball('扶椅單腳站') }; }, DAY);
  check('T6 records, that day: each set in minutes (1 分 30 秒, 1 分 15 秒; 2 分鐘), under a minute stays 45 秒; the personal best line too',
    same(rec.plank.sets, ['第 1 組|1 分 30 秒|', '第 2 組|1 分 15 秒|']) && same(rec.wall.sets, ['第 1 組|2 分鐘|']) && same(rec.stand.sets, ['第 1 組|45 秒|', '第 2 組|45 秒|'])
    && /1 分 30 秒/.test(rec.plank.best || '') && /2 分鐘/.test(rec.wall.best || ''), rec);
  const ex = await P.ev(async id => { await __t.go('#/exercise/' + id); await __t.until(() => document.querySelector('#main .tbl')); await __calm();
    return [...document.querySelectorAll('#main .tbl tbody tr')].map(r => [...r.children].map(__txt)); }, D.ex[0]);
  check('T7 the exercise page history: 實際完成 2 組：1 分 30 秒、1 分 15 秒 and the total 2 分 45 秒', ex.some(r => r.includes('2 組：1 分 30 秒、1 分 15 秒') && r.includes('2 分 45 秒')), ex);
  const ai = await P.ev(id => { const plan = S.plans.get(id); return rxText(plan.sessions[0].items[0]) + '|' + setsText(S.logs.get('tf-log').items[0]); }, D.plan);
  check('T8 what goes to AI (rxText, setsText without a formatter) stays in seconds', ai === '2 組 × 90 秒|2 組：90、75 秒', ai);

  /* ---------- 設定：都寫秒 ---------- */
  const setRow = await P.ev(async () => { await __t.go('#/settings'); await __t.until(() => document.querySelector('#main .set-line')); await __calm();
    const row = [...document.querySelectorAll('#main .set-line')].find(r => __txt(r.querySelector('.label')) === '時間');
    if (!row) return null; const out = { opts: [...row.querySelectorAll('.seg button')].map(__txt), on: __txt(row.querySelector('.seg button.on')), hint: !!row.querySelector('.muted') };
    [...row.querySelectorAll('.seg button')].find(b => __txt(b) === '都寫秒').click(); await __t.idle(300);
    out.after = __txt(row.querySelector('.seg button.on')); out.saved = S.settings.timeUnit; out.sync = syncSettings(S.settings).timeUnit; return out; });
  check('T9 settings has a 時間 row (超過一分鐘寫分鐘 | 都寫秒, no sentence under it); picking 都寫秒 saves it and it is one of the settings that follow the account',
    setRow && same(setRow.opts, ['超過一分鐘寫分鐘', '都寫秒']) && setRow.on === '超過一分鐘寫分鐘' && !setRow.hint && setRow.after === '都寫秒' && setRow.saved === 'sec' && setRow.sync === 'sec', setRow);
  await P.reload();
  await P.ev(TOOLS);
  const kept = await P.ev(() => S.settings.timeUnit);
  rx = await P.ev(id => __plan(id), D.plan);
  adj = await P.ev(id => __adj(id, 0), D.plan); await P.ev(() => __closeModals());
  const secRec = await P.ev(async d => { await __stats({ tab: 'today', day: d }); return { plank: await __ball('棒式'), wall: await __ball('靠牆蹲') }; }, DAY);
  check('T10 after reloading it is still 都寫秒, and everything is back to seconds: 2 組 × 90 秒・組間休息 90 秒, one box 秒 in the dialog, records 90 秒 / 120 秒',
    kept === 'sec' && same(rx, ['2 組 × 90 秒・組間休息 90 秒', '2 組 × 每邊 45 秒・組間休息 30 秒', '1 組 × 120 秒・組間休息 60 秒'])
    && adj.labels.includes('每組秒數') && adj.steps.every(s => !s.clock) && same(secRec.plank.sets, ['第 1 組|90 秒|', '第 2 組|75 秒|']) && same(secRec.wall.sets, ['第 1 組|120 秒|']), { kept, rx, adj, secRec });
  const trSec = await P.ev(async () => { const log = [...S.logs.values()].find(l => l.status === 'active'); await __t.go('#/train/' + log.id); await __t.until(() => document.querySelector('#main .tr-panel')); await __t.frames(2);
    const t = document.querySelector('#main .tr-target'); return t ? __txt(t) : __txt(document.querySelector('#main .rest-num')); });
  check('T11 training in 都寫秒: the countdown or target still reads (rest stays m:ss, a target would be 90 秒)', !!trSec, trSec);

  /* ---------- 三種寬度 ---------- */
  await P.ev(() => __setTime('min'));
  const over = {};
  const shot = async (name, w) => { await P.ev(() => { document.querySelector('#toast-root').replaceChildren(); }); await P.shot(path.join(OUT, `${name}-${w}.png`)); };
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await P.size(w, hh); over[w] = {};
    await P.ev(id => __plan(id), D.plan); over[w].plan = await P.ev(() => __t.overflow()); await shot('plan', w);
    await P.ev(id => __adj(id, 0), D.plan); over[w].adj = await P.ev(() => { const m = __t.modal(); return __t.overflow() + Math.max(0, m.scrollWidth - m.clientWidth); }); await shot('adjust', w); await P.ev(() => __closeModals());
    await P.ev(async () => { const log = [...S.logs.values()].find(l => l.status === 'active'); await __t.go('#/train/' + log.id); await __t.until(() => document.querySelector('#main .tr-panel, #main .rest-num')); await __t.frames(2); });
    over[w].train = await P.ev(() => __t.overflow()); await shot('train', w);
    await P.ev(d => __stats({ tab: 'today', day: d }), DAY); await P.ev(() => __ball('棒式')); over[w].rec = await P.ev(() => __t.overflow()); await shot('records', w);
    await P.ev(async () => { await __t.go('#/settings'); await __t.until(() => document.querySelector('#main .set-line')); await __calm(); }); over[w].set = await P.ev(() => __t.overflow()); await shot('settings', w);
  }
  await P.size(1728, 1000);
  check('W1 nothing sticks out sideways at 1728, 1280 and 390 (plan, adjust dialog, training, records, settings)', Object.values(over).every(o => Object.values(o).every(v => v <= 0)), over);
  const dlg = await P.ev(() => window.__dlg);
  check('W2 no browser dialog (alert, confirm, prompt) at any point', dlg.length === 0, dlg);
  check('W3 no errors on the page during all of this', P.errs.length === 0, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await P.close(); await srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

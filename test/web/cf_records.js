// 紀錄頁改版（提案 A）：上面一排是 時間［日｜週｜月｜年｜全部］× 看什麼［動作｜肌群｜運動類型］，再來是「最佳」和「匯出紀錄」；手機上時間和看什麼是兩個下拉選單。
// 檢查：十種組合各畫對的東西、換「看什麼」時間不變、換時間回到現在、肌群任何一段時間的組數（另外算一次對答案）、
// 年（十二個小月曆、右邊那個月）、圖的格子固定（兩側按鈕不跳）、最佳的開關、以前的狀態值、看家人（唯讀）、三種寬度、
// 手機的下拉選單、運動類型（每一類幾天、幾組，另外算一次對答案）。
// 只開本機的網頁（沒有登入、沒有後端）；資料都是編的。瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。
// 網頁裡的時鐘撥到 2026-12-09（星期三）的中午、之後照常走：編的資料從那一年 3 月開始，年的那一頁才有東西看，哪一天跑結果都一樣。
//   node test/web/cf_records.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { front, HELP } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_records');
const DEPLOY = DEPLOY_DIR;
const FREEZE = (() => { const OFF = new Date(2026, 11, 9, 12, 0, 0).getTime() - Date.now();
  return `const R = Date, OFF = ${OFF}; class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + OFF); } static now() { return R.now() + OFF; } } window.Date = D;`; })();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false } }); window.SpeechSynthesisUtterance = function () {}; } catch (e) {}`;
const PRE = `(() => { ${NO_VOICE} ${FREEZE} })();`;
/* 換了視窗大小之後：等網頁真的是那個寬度，而且版面連續兩個畫面都沒變（resize 之後的 fitPanels、重畫都做完了），最多等 2 秒 */
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, (document.querySelector('#main') || document.body).getBoundingClientRect().height].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);

const TOOLS = () => {
  const txt = e => e ? e.textContent.trim() : null;
  /* 等網頁畫好（不是固定等幾百毫秒）：紀錄頁點下去是當場重畫，再等兩個畫面讓版面算好；窄螢幕選了東西會平順地捲到右邊那一欄，等捲動停下來 */
  window.__calm = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  window.__stats = async (patch = {}) => {
    Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', ty: null, sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, jump: false, pick: 0, day: null, who: null, ...patch });
    const old = document.querySelector('#main > *');
    if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh();
    await __t.until(() => document.querySelector('#main > *') !== old);   // 換網址的話，等 hashchange 把畫面換掉
    window.scrollTo(0, 0); await __calm();
  };
  window.__seed = async ({ exercises = [], logs = [], activities = [] }) => {
    for (const e of exercises) { S.exercises.set(e.id, e); await DB.put('exercises', e); }
    for (const l of logs) { S.logs.set(l.id, l); await DB.put('logs', l); }
    for (const a of activities) { S.activities.set(a.id, a); await DB.put('activities', a); }
  };
  window.__span = async label => { const b = [...document.querySelectorAll('.rtop .rspan .rtab')].find(x => txt(x) === label); if (!b) throw new Error('沒有這個時間：' + label); b.click(); await __calm(); };
  window.__unit = async label => { const b = [...document.querySelectorAll('.rtop .runit button')].find(x => txt(x) === label); if (!b) throw new Error('沒有這個看法：' + label); b.click(); await __calm(); };
  window.__bestBtn = async () => { document.querySelector('.rtop .rbest-b').click(); await __calm(); };
  window.__top = () => {
    const tabs = [...document.querySelectorAll('.rtop .rspan .rtab')], segs = [...document.querySelectorAll('.rtop .runit button')], best = document.querySelector('.rtop .rbest-b'), kids = [...document.querySelectorAll('.rtop > :not(.rend), .rtop > .rend > *')];   // 「最佳」和「匯出紀錄」包在 .rend 裡（兩顆一樣寬）
    const exp = kids[kids.length - 1], drop = document.querySelector('.rtop .rdrop'), sels = [...drop.querySelectorAll('select')];
    const r = e => e.getBoundingClientRect(), vis = e => !!e && e.getClientRects().length > 0, V = a => a.filter(vis);
    return { tabs: tabs.map(txt), on: tabs.filter(b => b.classList.contains('on')).map(txt), sel: tabs.filter(b => b.getAttribute('aria-selected') === 'true').map(txt), role: document.querySelector('.rtop .rspan').getAttribute('role'),
      segs: segs.map(txt), segOn: segs.filter(b => b.classList.contains('on')).map(txt), segPressed: segs.filter(b => b.getAttribute('aria-pressed') === 'true').map(txt),
      best: txt(best), bestOn: best.classList.contains('on'), bestPressed: best.getAttribute('aria-pressed'), exp: txt(exp), expVis: getComputedStyle(exp).visibility, order: kids.map(k => k.className.split(' ').filter(c => ['rspan', 'runit', 'rdrop', 'rbest-b'].includes(c))[0] || txt(k)),
      rows: [...new Set(V([document.querySelector('.rtop .rspan'), document.querySelector('.rtop .runit'), ...sels, best, exp]).map(e => Math.round(r(e).top)))].length, tabRows: [...new Set(V(tabs).map(e => Math.round(r(e).top)))].length,
      sameH: new Set(V([document.querySelector('.rtop .rspan'), document.querySelector('.rtop .runit'), best, exp]).map(e => Math.round(r(e).height))).size === 1,
      clipped: V([...tabs, ...segs, ...sels, best, exp]).filter(b => b.scrollWidth > b.clientWidth + 1).length, minW: Math.round(Math.min(...V(tabs).map(b => r(b).width))),
      drop: { vis: vis(drop), tabsVis: V(tabs).length, segVis: vis(document.querySelector('.rtop .runit')), labels: [...drop.querySelectorAll('label > span')].map(txt), aria: sels.map(x => x.getAttribute('aria-label')),
        opts: sels.map(x => [...x.options].map(o => o.textContent)), val: sels.map(x => x.options[x.selectedIndex].textContent), off: drop.classList.contains('off'), font: sels.map(x => parseFloat(getComputedStyle(x).fontSize)),
        sameTop: new Set(V(sels).map(e => Math.round(r(e).top))).size <= 1, w: V(sels).map(e => Math.round(r(e).width)) },
      endEdge: Math.abs(r(exp).right - r(document.querySelector('.rtop')).right) < 2,
      eqW: [V(segs), [best, exp]].map(g => g.length ? Math.round(Math.max(...g.map(b => r(b).width)) - Math.min(...g.map(b => r(b).width))) : 0) };
  };
  /* 手機的下拉選單：選一個（跟人一樣，換了值、發出 change） */
  window.__drop = async (i, label) => { const sel = document.querySelectorAll('.rtop .rdrop select')[i], o = [...sel.options].find(x => x.textContent === label); if (!o) throw new Error('選單裡沒有：' + label); sel.value = o.value; sel.dispatchEvent(new Event('change', { bubbles: true })); await __calm(); };
  /* 運動類型：左邊每一類一列（名稱、天數、下面那一行），右邊那一欄 */
  window.__types = () => ({ rows: [...document.querySelectorAll('.rmain .rtypes .mrow')].map(r => ({ name: txt(r.querySelector('b')), days: txt(r.querySelector('.mrow-h > span')), line: txt(r.querySelector('.rty-line')), sel: r.classList.contains('sel') })),
    none: txt(document.querySelector('.rmain .rtypes-none')), panel: (p => p ? { h2: txt(p.querySelector('h2')), sub: txt(p.querySelector('.rpanel-top p')), label: p.getAttribute('aria-label'), items: [...p.querySelectorAll('.rpitem')].map(i => [txt(i.querySelector('b')), txt(i.querySelector('.rpnum'))]) } : null)(document.querySelector('.rsplit > .rpanel')) });
  window.__pickType = async name => { const b = [...document.querySelectorAll('.rmain .rtypes .mrow')].find(r => txt(r.querySelector('b')) === name); if (!b) throw new Error('沒有這一類：' + name); b.click(); await __calm(); };
  window.__view = () => {
    const m = document.querySelector('.rmain'), p = document.querySelector('.rsplit > .rpanel');
    const kind = m ? (m.querySelector('.rtypes') ? 'types' : m.querySelector('.rdone, .rday-box') && !m.querySelector('.bm') ? 'day' : m.querySelector('.rweek') ? 'week' : m.querySelector('.rcal') ? 'month' : m.querySelector('.ryear') ? 'year' : m.querySelector('.bub') ? 'bubbles' : m.querySelector('.bm') ? 'body' : m.querySelector('.rbest') ? 'best' : '?') : (document.querySelector('.rbody .rbig') ? 'title' : null);
    return { kind, eye: txt(document.querySelector('.rmain .rbig-eye')), title: txt(document.querySelector('.rbig h1')), sub: txt(document.querySelector('.rbig-sub')), date: (document.querySelector('.rday-date') || {}).value || null,
      nav: [...document.querySelectorAll('.rmain button.rnav-b')].map(b => txt(b) + (b.disabled ? '(off)' : '')), panel: p ? { eye: txt(p.querySelector('.rpanel-top .rbig-eye')), h2: txt(p.querySelector('.rpanel-top h2')), sub: txt(p.querySelector('.rpanel-top p.muted')), label: p.getAttribute('aria-label') } : null,
      state: { tab: statsState.tab, unit: statsState.unit, last: statsState.last } };
  };
  window.__mus = () => ({ rows: Object.fromEntries([...document.querySelectorAll('.mrow')].map(r => [txt(r.querySelector('b .mn-a') || r.querySelector('b')), txt(r.querySelector('.mrow-h > span'))])),
    order: [...document.querySelectorAll('.mrow:not(.off) b')].map(b => txt(b.querySelector('.mn-a') || b)), ex: Object.fromEntries([...document.querySelectorAll('.mrow:not(.off)')].map(r => [txt(r.querySelector('b .mn-a') || r.querySelector('b')), txt(r.querySelector('.mrow-ex'))])),
    other: [...document.querySelectorAll('.mother .mrow-h')].map(txt), on: [...new Set([...document.querySelectorAll('.rmain .bm-g.on')].map(g => MUSCLE_ZH[g.dataset.key]))].sort(),
    level: Object.fromEntries([...new Set([...document.querySelectorAll('.rmain .bm-g.on')].map(g => g.dataset.key))].map(k => [MUSCLE_ZH[k], (document.querySelector(`.rmain .bm-g[data-key="${k}"]`).style.fill.match(/seq-(\d)/) || [])[1]])),
    max: txt(document.querySelector('.bm-legend .bm-max')), maxVis: (e => e ? getComputedStyle(e).visibility : null)(document.querySelector('.bm-legend .bm-max')), help: [...document.querySelectorAll('.rmain .help-pop span')].map(txt) });
  window.__year = () => ({ months: [...document.querySelectorAll('.ryear > .ry-m')].map(m => ({ m: txt(m.querySelector('.ry-h b')), n: txt(m.querySelector('.ry-h > span')), btn: m.tagName === 'BUTTON', sel: m.classList.contains('sel'), pressed: m.getAttribute('aria-pressed'),
      did: m.querySelectorAll('.ry-cal > i.did').length, cells: m.querySelectorAll('.ry-cal > i:not(.pad)').length, future: m.querySelectorAll('.ry-cal > i.future').length, label: m.getAttribute('aria-label') })),
    legend: txt(document.querySelector('.ry-legend')), list: [...document.querySelectorAll('.rsplit > .rpanel .rplist > *')].map(r => ({ tag: r.tagName, name: txt(r.querySelector('b')), line: txt(r.querySelector(':scope > div > span')), num: txt(r.querySelector('.rpnum')), act: r.dataset.act || null, href: r.getAttribute('href') })),
    links: [...document.querySelectorAll('.rsplit > .rpanel .rlinks > *')].map(txt) });
  /* 畫面上每一塊在哪裡（整頁的座標） */
  window.__geom = sel => JSON.stringify([...document.querySelectorAll(sel)].map(e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; }));
  window.__panelInfo = () => { const pn = document.querySelector('.rsplit > .rpanel'), first = document.querySelector('.rmain > :first-child').getBoundingClientRect(), a = pn.getBoundingClientRect(), sc = pn.querySelector('.rpanel-scroll');
    return { top: Math.round(a.top - first.top), bottom: Math.round(innerHeight - (document.querySelector('.rbody > .me-best') ? 16 + a.height : a.bottom)),   /* 「最佳」上面有「我的力量」：捲下來黏在最上面（top 1rem）的時候到不到底 */ oy: getComputedStyle(sc).overflowY, fixed: pn.style.height, cols: getComputedStyle(document.querySelector('.rsplit')).gridTemplateColumns.split(' ').length }; };
};

(async () => {
  const srvL = await front(DEPLOY, null), srvE = await front(DEPLOY, null);
  const L = await open(srvL.url + '/', 'rec17L', { pre: PRE, plans: 0 });
  const E = await open(srvE.url + '/', 'rec17E', { pre: PRE, plans: 0 });
  for (const p of [L, E]) { await p.ev(HELP); await p.ev(TOOLS); }
  const TODAY = await L.ev(() => ymd()), YEAR = +TODAY.slice(0, 4);
  const pad = n => String(n).padStart(2, '0');
  const ymdOf = x => `${x.getFullYear()}-${pad(x.getMonth() + 1)}-${pad(x.getDate())}`;
  const dOf = s => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); };
  const add = (s, n) => { const x = dOf(s); x.setDate(x.getDate() + n); return ymdOf(x); };
  const monOf = s => { const x = dOf(s); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return ymdOf(x); };
  const md = s => { const x = dOf(s); return `${x.getMonth() + 1}/${x.getDate()}`; };
  const CUR = monOf(TODAY), W3 = add(CUR, -21), W4 = add(CUR, -28);   // 往前第三週：什麼都沒有；往前第四週：只有其他運動
  const inWeek = (d, w) => d >= w && d <= add(w, 6);

  /* ---------- 編的資料 ---------- */
  const ex = (id, name, bodyParts, equipment) => ({ id, name, bodyParts, description: '', cues: [], equipment: equipment || '', primaryVideoId: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
  const EXS = [ex('rx-squat', '椅子深蹲', ['大腿前側', '臀部'], '啞鈴'), ex('rx-row', '坐姿划船', ['上背', '手臂'], '彈力帶'), ex('rx-push', '推牆伏地挺身', ['胸部', '肩膀', '手臂']), ex('rx-plank', '棒式', ['核心']), ex('rx-calf', '扶椅提踵', ['小腿']), ex('rx-march', '原地踏步', ['心肺'])];
  EXS[0].catalogId = 'Dumbbell_Squat_To_A_Bench'; EXS[5].catalogId = 'Elliptical_Trainer';   // 運動類型：深蹲是動作庫的「肌力」、原地踏步是「有氧」，其他沒對到動作庫（「其他訓練」）
  const exName = Object.fromEntries(EXS.map(e => [e.id, e.name])), exParts = Object.fromEntries(EXS.map(e => [e.id, e.bodyParts]));
  const rep = (reps, w) => ({ reps, durationSec: null, weightKg: w || 0 }), hold = sec => ({ reps: null, durationSec: sec, weightKg: 0 });
  const item = (id, sets) => { const at = '2026-01-01T04:00:00.000Z', f = sets[0];
    return { exerciseId: id, name: exName[id], bodyParts: exParts[id].slice(), planned: { sets: sets.length, reps: f.durationSec != null ? null : f.reps, durationSec: f.durationSec, perSide: false, weightKg: f.weightKg, restSec: 60, note: '' },
      phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: sets.map(x => ({ startedAt: at, endedAt: at, elapsedSec: 0, ...x })), note: '', videoIds: [] }; };
  const log = (id, date, items) => { const at = date + 'T04:00:00.000Z'; return { id, planId: 'rx-plan', sessionId: 'rx-s1', planTitle: '編的課表', sessionTitle: '陪練', date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items }; };
  const act = (id, date, type, title, sec, extra) => ({ schema: 'activity/v1', id, type, date, startedAt: `${date}T07:00:00`, ...(title ? { title } : {}), durationSec: sec, ...(extra || {}) });
  const LOGS = [], ACTS = [];
  for (let d = `${YEAR}-03-02`; d <= TODAY; d = add(d, 1)) {
    const wd = dOf(d).getDay();
    if (![1, 3, 6].includes(wd) || inWeek(d, W3) || inWeek(d, W4)) continue;
    const its = [item('rx-squat', [rep(10, 4), rep(10, 4), rep(10, 4)]), item('rx-row', [rep(12), rep(12)]), item('rx-plank', [hold(30), hold(30)])];
    if (wd === 3) its.push(item('rx-push', [rep(8), rep(8)]));
    if (wd === 6) its.push(item('rx-calf', [rep(15), rep(15)]));
    if (wd === 1) its.push(item('rx-march', [rep(30)]));
    LOGS.push(log('rx-l' + d, d, its));
  }
  for (let d = `${YEAR}-03-02`; d <= TODAY; d = add(d, 1)) {
    const x = dOf(d), mo = x.getMonth() + 1;
    if (inWeek(d, W3)) continue;
    if (x.getDay() === 0 && mo % 2 === 0) ACTS.push(act('rx-w' + d, d, 'walking', '晚飯後散步', 2400, { distanceM: 2400 }));
    if (x.getDate() === 15 && mo >= 5 && mo <= 11) ACTS.push(act('rx-r' + d, d, 'running', '', 1920, { distanceM: 5000 }));
  }
  ACTS.push(act('rx-w4', add(W4, 1), 'walking', '', 1800, { distanceM: 2000 }));
  if (add(TODAY, -1) >= `${YEAR}-01-01` && !inWeek(add(TODAY, -1), W3)) ACTS.push(act('rx-c1', add(TODAY, -1), 'cycling', '', 2700, { distanceM: 13000 }));
  ACTS.push(act('rx-ly', `${YEAR - 1}-11-05`, 'walking', '晚飯後散步', 2400, { distanceM: 3000 }));

  /* 另外算一次：一段時間裡每個部位做了幾組；每個月運動了幾天 */
  const MAP = { '大腿前側': '大腿前側', '臀部': '臀部', '上背': '上背', '手臂': '手臂', '胸部': '胸部', '肩膀': '肩膀', '核心': '核心', '小腿': '小腿' };
  const musOf = (from, to) => { const t = {}, o = {}; let n = 0;
    for (const l of LOGS) if (l.date >= from && l.date <= to) { n++; for (const it of l.items) for (const z of new Set(it.bodyParts.map(b => MAP[b]).filter(Boolean))) t[z] = (t[z] || 0) + it.sets.length; for (const it of l.items) for (const b of it.bodyParts) if (!MAP[b]) o[b] = (o[b] || 0) + it.sets.length; }
    return { t, o, n, max: Math.max(0, ...Object.values(t)) }; };
  const musOk = (m, e) => { const hit = Object.entries(m.rows).filter(([, v]) => v !== '沒練到');
    return Object.keys(m.rows).length === 14 && hit.length === Object.keys(e.t).length && hit.every(([k, v]) => `${e.t[k]} 組` === v) && same(m.on, Object.keys(e.t).sort()) && same(m.other, Object.entries(e.o).map(([k, v]) => `${k}${v} 組`))
      && m.order.map(k => e.t[k]).every((v, i, a) => !i || a[i - 1] >= v) && Object.entries(m.level).every(([k, lv]) => +lv === Math.max(1, Math.ceil(e.t[k] / e.max * 5))) && (e.max ? m.max === `最多 ${e.max} 組` && m.maxVis === 'visible' : m.maxVis === 'hidden'); };
  const dayKeys = new Set([...LOGS.map(l => l.date), ...ACTS.map(a => a.date)]);
  const monthDays = (y, mi) => [...dayKeys].filter(k => k.startsWith(`${y}-${pad(mi + 1)}-`)).length;

  /* ---------- R0 沒有紀錄：跟原本一樣只有一句；只有沒做完的訓練也一樣能切換 ---------- */
  const e0 = await E.ev(async () => { await __stats({}); return { empty: (document.querySelector('#main .empty h2') || {}).textContent || null, top: !!document.querySelector('.rtop') }; });
  check('R0 a device with no records keeps the page\'s own empty state (no top row)', e0.empty === '還沒有訓練紀錄' && !e0.top, e0);

  await L.ev(async d => { await __seed(d); }, { exercises: EXS, logs: LOGS, activities: ACTS });
  await L.ev(() => __stats({}));

  /* ---------- R1 上面一排 ---------- */
  let top = await L.ev(() => __top());
  check('R1 the top row is 日｜週｜月｜年｜全部 (a tab list), then 動作｜肌群｜運動類型｜身體, then 最佳, then 匯出紀錄 at the right end; all on one row at 1728, same height, nothing clipped; 動作｜肌群｜運動類型 one width, 最佳 and 匯出紀錄 one width; the phone dropdowns are not shown',
    same(top.tabs, ['日', '週', '月', '年', '全部']) && top.role === 'tablist' && same(top.segs, ['動作', '肌群', '運動類型', '身體']) && top.best === '最佳' && top.exp === '匯出紀錄' && same(top.order, ['rspan', 'runit', 'rdrop', 'rbest-b', '匯出紀錄']) && top.rows === 1 && top.sameH && top.clipped === 0 && top.eqW.every(x => x <= 1)
    && !top.drop.vis && top.drop.tabsVis === 5 && top.drop.segVis, top);
  let v = await L.ev(() => __view());
  check('R2 it opens on 日 × 動作 (today, the balls); 最佳 is not pressed', same(top.on, ['日']) && same(top.sel, ['日']) && same(top.segOn, ['動作']) && same(top.segPressed, ['動作']) && !top.bestOn && top.bestPressed === 'false' && v.kind === 'day' && v.date === TODAY && v.title === '今天做完了', { top, v });
  await L.shot(path.join(OUT, 'rec17-day-ex-1728.png'));

  /* ---------- R3 十種組合 ---------- */
  const combos = {};
  for (const u of ['動作', '肌群']) for (const s of ['日', '週', '月', '年', '全部']) {
    combos[s + u] = await L.ev(async (s, u) => { await __stats({}); await __unit(u); await __span(s); const t = __top(); return { ...__view(), on: t.on, segOn: t.segOn, over: __t.overflow() }; }, s, u);
    await L.shot(path.join(OUT, `rec17-${{ 日: 'day', 週: 'week', 月: 'month', 年: 'year', 全部: 'all' }[s]}-${u === '動作' ? 'ex' : 'part'}-1728.png`));
  }
  const want = { 日動作: 'day', 週動作: 'week', 月動作: 'month', 年動作: 'year', 全部動作: 'bubbles', 日肌群: 'body', 週肌群: 'body', 月肌群: 'body', 年肌群: 'body', 全部肌群: 'body' };
  check('R3 every time × what pair draws its own picture: 日/週/月/年/全部 × 動作 = balls, week circles, calendar, twelve months, bubbles; × 肌群 = the body figures; the chosen pair is lit',
    Object.entries(want).every(([k, kind]) => combos[k].kind === kind && same(combos[k].on, [k.slice(0, k.length - 2)]) && same(combos[k].segOn, [k.slice(-2)]) && combos[k].over <= 0), Object.fromEntries(Object.entries(combos).map(([k, c]) => [k, [c.kind, c.on, c.segOn, c.over]])));
  const y = YEAR, mNow = +TODAY.slice(5, 7);
  check('R3b headings: each 肌群 span says which span (今天／這週／這個月／今年／一共) and which part of the calendar it is',
    combos['日肌群'].title.startsWith('今天練到 ') && combos['日肌群'].date === TODAY && combos['週肌群'].title.startsWith('這週練到 ') && combos['週肌群'].eye === `${md(CUR)} – ${md(add(CUR, 6))}` && combos['月肌群'].title.startsWith('這個月練到 ') && combos['月肌群'].eye === `${y} 年 ${mNow} 月`
    && combos['年肌群'].title.startsWith('今年練到 ') && combos['年肌群'].eye === `${y} 年` && combos['全部肌群'].title.startsWith('一共練到 ') && combos['全部肌群'].eye === `${y} 年 3 月起`
    && same(combos['週肌群'].nav, ['上一週', '下一週(off)']) && same(combos['月肌群'].nav, [`${mNow === 1 ? 12 : mNow - 1} 月`, `${mNow === 12 ? 1 : mNow + 1} 月(off)`]) && same(combos['年肌群'].nav, [String(y - 1), `${y + 1}(off)`]) && same(combos['日肌群'].nav, []) && same(combos['全部肌群'].nav, []),
    Object.fromEntries(Object.entries(combos).filter(([k]) => k.endsWith('肌群')).map(([k, c]) => [k, [c.eye, c.title, c.nav]])));

  /* ---------- R4 肌群：每一段時間的組數都對 ---------- */
  const spans = { 日: [TODAY, TODAY], 週: [CUR, add(CUR, 6)], 月: [`${y}-${pad(mNow)}-01`, `${y}-${pad(mNow)}-31`], 年: [`${y}-01-01`, `${y}-12-31`], 全部: ['0000-00-00', '9999-99-99'] };
  const musRes = {};
  for (const s of Object.keys(spans)) musRes[s] = await L.ev(async s => { await __stats({ unit: 'part' }); await __span(s); return { ...__mus(), ...__view() }; }, s);
  const musBad = Object.keys(spans).filter(s => { const e = musOf(...spans[s]); return !musOk(musRes[s], e) || musRes[s].title !== `${{ 日: '今天', 週: '這週', 月: '這個月', 年: '今年', 全部: '一共' }[s]}練到 ${Object.keys(e.t).length} 個部位` || musRes[s].sub !== `還有 ${14 - Object.keys(e.t).length} 個部位沒練到`; });
  check('R4 肌群 for a day, a week, a month, a year and everything: every part\'s sets match an independent count from the records, most first; colours are five steps of that span\'s own maximum, and the legend says the maximum',
    musBad.length === 0, { musBad, got: Object.fromEntries(musBad.map(s => [s, [musRes[s].title, musRes[s].rows, musRes[s].level, musRes[s].max]])), want: Object.fromEntries(musBad.map(s => [s, musOf(...spans[s])])) });
  check('R4b the year\'s figure is scaled to the year (its biggest part is the darkest step, and the number in the legend is in the hundreds), not to a week', musRes['年'].level['大腿前側'] === '5' && +musRes['年'].max.match(/\d+/)[0] === musOf(...spans['年']).max && musOf(...spans['年']).max > 100, musRes['年'].level);
  check('R4c the "?" says how the shading works and that other activities (running, cycling) are not counted; no sentence on the page itself', musRes['週'].help.some(t => /做最多的那個部位比/.test(t)) && musRes['週'].help.some(t => /跑步、單車/.test(t)), musRes['週'].help);

  /* ---------- R5 換「看什麼」：時間和那一段不變；換時間：回到現在 ---------- */
  const keep = await L.ev(async () => { const out = {};
    await __stats({}); await __span('週'); await __t.click('上一週'); await __t.click('上一週'); out.wEx = __view(); await __unit('肌群'); out.wPart = __view(); await __unit('動作'); out.wBack = __view();
    await __span('月'); await __t.click(document.querySelector('.rmain .rnav-b').textContent.trim()); out.mEx = __view(); await __unit('肌群'); out.mPart = __view();
    await __span('年'); out.yPart0 = __view(); await __t.click(document.querySelector('.rmain .rnav-b').textContent.trim()); out.yPart = __view(); await __unit('動作'); out.yEx = __view();
    await __span('日'); await __t.click('前一天'); await __t.click('前一天'); out.dEx = __view(); await __unit('肌群'); out.dPart = __view(); await __t.click('前一天'); out.dPart2 = __view(); await __unit('動作'); out.dEx2 = __view();
    await __span('週'); out.wReset = __view(); return out; });
  check('R5 switching 動作 ↔ 肌群 keeps the same week, month, year or day (the heading above the picture stays the same)',
    keep.wEx.eye === `${md(add(CUR, -14))} – ${md(add(CUR, -8))}` && keep.wPart.eye === keep.wEx.eye && keep.wBack.eye === keep.wEx.eye && keep.mPart.eye === keep.mEx.eye && keep.mEx.eye !== `${y} 年 ${mNow} 月`
    && keep.yPart0.eye === `${y} 年` && keep.yPart.eye === `${y - 1} 年` && keep.yEx.eye === `${y - 1} 年` && keep.dEx.date === add(TODAY, -2) && keep.dPart.date === add(TODAY, -2) && keep.dPart2.date === add(TODAY, -3) && keep.dEx2.date === add(TODAY, -3), keep);
  check('R5b picking a time tab starts at the present again (this week)', keep.wReset.eye === `${md(CUR)} – ${md(add(CUR, 6))}` && keep.wReset.kind === 'week', keep.wReset);

  /* ---------- R6 肌群：沒有訓練的那一段 ---------- */
  const empt = await L.ev(async (w3, w4) => { const out = {}; await __stats({ unit: 'part', tab: 'week', week: parseYmd(w3) }); out.w3 = { ...__view(), ...__mus(), g: __geom('.rmain .rnav-b, .rmain .bm, .rmain .bm-legend, .rsplit > .rpanel, .rmain .bm-none') };
    await __stats({ unit: 'part', tab: 'week', week: parseYmd(w4) }); out.w4 = { ...__view(), ...__mus(), g: __geom('.rmain .rnav-b, .rmain .bm, .rmain .bm-legend, .rsplit > .rpanel, .rmain .bm-none') };
    await __stats({ unit: 'part', tab: 'week' }); out.cur = { g: __geom('.rmain .rnav-b, .rmain .bm, .rmain .bm-legend, .rsplit > .rpanel, .rmain .bm-none') }; return out; }, W3, W4);
  check('R6 a week with nothing says 「這一週沒有運動」; a week with only a walk says 「這一週沒有做訓練」; both grey, the legend keeps its place (the maximum is kept but invisible), nothing moves compared with a trained week',
    empt.w3.title === '這一週沒有運動' && empt.w4.title === '這一週沒有做訓練' && empt.w3.on.length === 0 && empt.w4.on.length === 0 && Object.values(empt.w3.rows).every(x => x === '沒練到') && empt.w3.maxVis === 'hidden' && empt.w3.g === empt.cur.g && empt.w4.g === empt.cur.g,
    { w3: [empt.w3.title, empt.w3.maxVis], w4: empt.w4.title, g: [empt.w3.g, empt.cur.g] });

  /* ---------- R7 年 × 動作 ---------- */
  await L.ev(() => __stats({ tab: 'year' }));
  let yr = await L.ev(() => ({ ...__view(), ...__year() }));
  const wantMonths = Array.from({ length: 12 }, (_, mi) => monthDays(y, mi)), nYear = wantMonths.reduce((a, b) => a + b, 0);
  const most = wantMonths.reduce((b, n, i) => (n > wantMonths[b] ? i : b), 0), lastM = wantMonths.map((n, i) => (n ? i : -1)).filter(i => i >= 0).pop();
  const nDaysIn = mi => new Date(y, mi + 1, 0).getDate();
  check('R7 year: twelve little month calendars, one cell a day, green on the days with exercise (training or another activity), each with its count; months without exercise are not buttons; the days still to come are outlined',
    yr.months.length === 12 && yr.months.every((m, i) => m.m === `${i + 1} 月` && m.did === wantMonths[i] && m.cells === nDaysIn(i) && m.n === (wantMonths[i] ? `${wantMonths[i]} 天` : '—') && m.btn === !!wantMonths[i])
    && yr.months[mNow - 1].future === nDaysIn(mNow - 1) - +TODAY.slice(8) && yr.legend === '有運動沒有', yr.months.map(m => [m.m, m.n, m.did, m.btn, m.future]));
  check('R7b the heading: 「今年運動了 N 天」 and the busiest month (no 「幾月開始」: the records start last year)', yr.eye === `${y} 年` && yr.title === `今年運動了 ${nYear} 天` && yr.sub === `最多的是 ${most + 1} 月，${wantMonths[most]} 天。` && same(yr.nav, [String(y - 1), `${y + 1}(off)`]), [yr.eye, yr.title, yr.sub, yr.nav]);
  const mLogs = LOGS.filter(l => l.date.startsWith(`${y}-${pad(lastM + 1)}-`)), mActs = ACTS.filter(a => a.date.startsWith(`${y}-${pad(lastM + 1)}-`));
  const exRows = {}; for (const l of mLogs) for (const it of l.items) { const r = exRows[it.name] || (exRows[it.name] = { sets: 0, days: new Set() }); r.sets += it.sets.length; r.days.add(l.date); }
  const wantRows = Object.entries(exRows).sort((a, b) => b[1].sets - a[1].sets || a[0].localeCompare(b[0], 'zh-Hant')).map(([n, r]) => [n, `${r.days.size} 次`, `${r.sets} 組`]);
  const actKinds = {}; for (const a of mActs) { const r = actKinds[a.type] || (actKinds[a.type] = { n: 0, m: 0 }); r.n++; r.m += a.distanceM || 0; }
  const LABEL = { walking: '走路', running: '跑步', cycling: '單車' }, km = m => m >= 1000 ? `${Math.round(m / 10) / 100} 公里` : `${m} 公尺`;
  const wantActs = Object.entries(actKinds).sort((a, b) => b[1].n - a[1].n || LABEL[a[0]].localeCompare(LABEL[b[0]], 'zh-Hant')).map(([t, r]) => [LABEL[t], `${r.n} 次`, km(r.m), t]);
  check('R7c on entering, the latest month with exercise is selected and the panel shows it: days, a one-line summary (training sessions; each other activity with its count and distance), one row per exercise (times, sets, most first, links to the exercise) and one per kind of activity (blue)',
    yr.months.filter(m => m.sel).length === 1 && yr.months[lastM].sel && yr.months[lastM].pressed === 'true' && yr.panel.eye === `${y} 年 ${lastM + 1} 月` && yr.panel.h2 === `運動了 ${wantMonths[lastM]} 天`
    && yr.panel.sub === [`訓練 ${mLogs.length} 次`, ...wantActs.map(a => `${a[0]} ${a[1]}、${a[2]}`)].join('；')
    && same(yr.list.filter(r => !r.act).map(r => [r.name, r.line, r.num]), wantRows) && yr.list.filter(r => !r.act).every(r => r.tag === 'A' && /^#\/exercise\/rx-/.test(r.href))
    && same(yr.list.filter(r => r.act).map(r => [r.name, r.line, r.num, r.act]), wantActs) && same(yr.links, ['到月看這個月']) && yr.panel.label === `${y} 年 ${lastM + 1} 月做了什麼`, { panel: yr.panel, list: yr.list, wantRows, wantActs });
  await L.shot(path.join(OUT, 'rec17-year-ex-1728.png'));
  const g0 = await L.ev(() => __geom('.rtop, .rbig, .rmain .rnav-b, .ryear, .ry-m, .ry-legend, .rsplit > .rpanel'));
  const pickM = wantMonths.findIndex(n => n > 0);
  yr = await L.ev(async i => { document.querySelectorAll('.ryear > .ry-m')[i].click(); await __calm(); return { ...__view(), ...__year(), g: __geom('.rtop, .rbig, .rmain .rnav-b, .ryear, .ry-m, .ry-legend, .rsplit > .rpanel') }; }, pickM);
  check('R7d picking another month changes only the panel (everything on the left and the panel box stay put)', yr.months[pickM].sel && yr.panel.eye === `${y} 年 ${pickM + 1} 月` && yr.panel.h2 === `運動了 ${wantMonths[pickM]} 天` && yr.g === g0, { eye: yr.panel.eye, same: yr.g === g0 });
  const toMonth = await L.ev(async () => { await __t.click('到月看這個月', document.querySelector('.rsplit > .rpanel')); await __calm(); const t = __top(); return { ...__view(), on: t.on, segOn: t.segOn }; });
  check('R7e 「到月看這個月」 opens 月 × 動作 on that month', toMonth.kind === 'month' && same(toMonth.on, ['月']) && same(toMonth.segOn, ['動作']) && toMonth.eye === `${y} 年 ${pickM + 1} 月`, toMonth);
  const prevY = await L.ev(async () => { await __stats({ tab: 'year' }); await __t.click(String(new Date().getFullYear() - 1)); return { ...__view(), ...__year() }; });
  check('R7f the year before: only the one walk last November (where the records start)', prevY.title === `${y - 1} 年運動了 1 天` && prevY.sub === '11 月開始；最多的是 11 月，1 天。' && prevY.months[10].sel && prevY.panel.h2 === '運動了 1 天' && prevY.panel.sub === '走路 1 次、3 公里' && same(prevY.nav, [String(y - 2), String(y)]), [prevY.title, prevY.sub, prevY.panel, prevY.nav]);
  const prevY2 = await L.ev(async () => { await __t.click(String(new Date().getFullYear() - 2)); return { ...__view(), ...__year() }; });
  check('R7g a year without anything says so (and how the year before it went); no panel, no month to press', prevY2.title === `${y - 2} 年沒有運動` && prevY2.sub === `前一年（${y - 3} 年）沒有運動。` && prevY2.panel === null && prevY2.months.every(m => !m.btn), [prevY2.title, prevY2.sub]);

  /* ---------- R8 圖的格子固定：換時間、換看什麼，兩側的按鈕都在同一個地方 ---------- */
  const slot = {};
  for (const [w, hh] of [[1728, 1000], [1280, 800]]) {
    await L.size(w, hh); await steady(L, w);
    slot[w] = await L.ev(async () => { const out = {};
      for (const u of ['動作', '肌群']) for (const s of ['週', '月', '年']) { await __stats({}); await __unit(u); await __span(s); out[s + u] = { nav: __geom('.rmain .rnav-b'), big: JSON.stringify(JSON.parse(__geom('.rmain .rbig')).map(r => [r[0], r[1], r[3]])), slot: __geom('.rmain .rnav'), over: __t.overflow() }; }
      await __stats({ unit: 'part', tab: 'year' }); const fy = __geom('.rmain .bm, .rmain .bm-legend'); await __span('全部'); out.fig = [fy, __geom('.rmain .bm, .rmain .bm-legend')];
      return out; });
  }
  await L.size(1728, 1000); await steady(L, 1728);
  const slotOk = w => { const v = Object.entries(slot[w]).filter(([k]) => k !== 'fig').map(x => x[1]); if (slot[w].fig[0] !== slot[w].fig[1]) return false; return v.every(x => x.nav === v[0].nav && x.big === v[0].big && x.slot === v[0].slot && x.over <= 0); };
  check('R8 at 1728 and 1280 the picture sits in a box of one fixed height: for 週, 月 and 年, with 動作 or 肌群, the title, the box and the two side buttons are in exactly the same place; the figure stays put going from 年 to 全部', slotOk(1728) && slotOk(1280), slot);

  /* ---------- R9 最佳 ---------- */
  const bst = await L.ev(async () => { const out = {}; await __stats({ unit: 'part', tab: 'month' }); out.g0 = __geom('.rtop, .rtop > *'); await __bestBtn(); out.b = { ...__top(), ...__view() }; out.g1 = __geom('.rtop, .rtop > *');
    await __bestBtn(); out.back = { ...__top(), ...__view() }; await __bestBtn(); await __unit('動作'); out.toEx = { ...__top(), ...__view() }; await __bestBtn(); await __span('年'); out.toYear = { ...__top(), ...__view() }; return out; });
  check('R9 最佳 is a toggle beside 動作｜肌群: pressed, the bests show and no time tab or 動作/肌群 is lit; pressing it again goes back to the same span and the same 動作/肌群; the top row does not move',
    bst.b.kind === 'best' && bst.b.bestOn && bst.b.bestPressed === 'true' && bst.b.on.length === 0 && bst.b.sel.length === 0 && bst.b.segOn.length === 0 && bst.g0 === bst.g1
    && bst.back.kind === 'body' && same(bst.back.on, ['月']) && same(bst.back.segOn, ['肌群']) && !bst.back.bestOn && bst.toEx.kind === 'month' && same(bst.toEx.segOn, ['動作']) && !bst.toEx.bestOn && bst.toYear.kind === 'year' && !bst.toYear.bestOn,
    { b: [bst.b.kind, bst.b.on, bst.b.segOn, bst.b.bestPressed], back: [bst.back.kind, bst.back.on, bst.back.segOn], toEx: [bst.toEx.kind, bst.toEx.segOn], toYear: bst.toYear.kind, still: bst.g0 === bst.g1 });
  const bday = await L.ev(async () => { await __stats({ unit: 'part', tab: 'week' }); await __bestBtn(); const r = document.querySelector('.rbest-row'); r.click(); await __calm(); await __t.click('到每日看這一天', document.querySelector('.rsplit > .rpanel')); await __calm(); const t = __top(); return { ...__view(), on: t.on, segOn: t.segOn, bestOn: t.bestOn }; });
  check('R9b 「到每日看這一天」 from a best opens 日 × 動作 on that day (even when 肌群 was showing before 最佳 was pressed)', bday.kind === 'day' && same(bday.on, ['日']) && same(bday.segOn, ['動作']) && !bday.bestOn && /^\d{4}-\d{2}-\d{2}$/.test(bday.date), bday);

  /* ---------- R10 以前的狀態值、從首頁點日期 ---------- */
  const legacy = await L.ev(async () => { const out = {}; await __stats({ tab: 'muscle', unit: undefined }); out.mus = { ...__view(), ...__top() }; await __stats({ tab: 'exercise', unit: 'part' }); out.ex = { ...__view(), ...__top() };
    await __stats({ tab: 'nonsense', last: 'nonsense' }); out.bad = { ...__view(), ...__top() };
    await __stats({ unit: 'part', tab: 'year' }); await __t.go('#/'); await __t.until(() => !document.querySelector('.rtop')); goRecord(ymd()); await __t.until(() => document.querySelector('.rtop')); await __calm(); out.home = { ...__view(), ...__top(), sub: statsState.sub }; return out; });
  check('R10 the old tab names still land on their place in the new grid (各個動作 → 全部 × 動作, 肌群 → 週 × 肌群); an unknown one falls back to 日; a day clicked on the home page opens 日 × 動作 on that day even if 肌群 was showing',
    legacy.mus.kind === 'body' && same(legacy.mus.on, ['週']) && same(legacy.mus.segOn, ['肌群']) && legacy.ex.kind === 'bubbles' && same(legacy.ex.on, ['全部']) && same(legacy.ex.segOn, ['動作']) && legacy.bad.kind === 'day' && same(legacy.bad.on, ['日'])
    && legacy.home.kind === 'day' && same(legacy.home.on, ['日']) && same(legacy.home.segOn, ['動作']) && legacy.home.date === TODAY, Object.fromEntries(Object.entries(legacy).map(([k, x]) => [k, [x.kind, x.on, x.segOn]])));

  /* ---------- R11 看家人的時候（唯讀） ---------- */
  const ro = await L.ev(async () => { cloud.cache.set('rx-peek', { uid: 'rx-peek', at: Date.now(), logs: new Map(S.logs), exercises: new Map(S.exercises), activities: new Map(S.activities) });
    const out = {}; await __stats({ who: 'rx-peek', tab: 'year' }); out.y = { ds: DS !== S, ...__year(), top: __top() }; await __unit('肌群'); out.m = { ds: DS !== S, kind: __view().kind, rows: Object.keys(__mus().rows).length };
    await __bestBtn(); out.b = __view().kind; await __stats({}); cloud.cache.delete('rx-peek'); out.after = DS === S; return out; });
  check('R11 looking at a family member: the year and its month panel are theirs and read-only (exercise rows are not links), 肌群 and 最佳 work, 匯出紀錄 is hidden in place',
    ro.y.ds && ro.y.list.length > 0 && ro.y.list.every(r => r.tag === 'DIV' && !r.href) && ro.y.top.expVis === 'hidden' && ro.y.top.rows === 1 && ro.m.ds && ro.m.kind === 'body' && ro.m.rows === 14 && ro.b === 'best' && ro.after, ro);

  /* ---------- R15 運動類型 ---------- */
  /* 另外算一次：一段時間裡每一類運動做了幾天、幾組（訓練）、幾次（其他運動） */
  const TYPE_OF = { 'rx-squat': '肌力', 'rx-march': '有氧' }, ACT_TYPE = { walking: '走路', running: '跑步', cycling: '單車' };
  const typesOf = (from, to) => { const g = {}, G = n => g[n] = g[n] || { days: new Set(), sets: 0, acts: 0 };
    for (const l of LOGS) if (l.date >= from && l.date <= to) for (const it of l.items) { const x = G(TYPE_OF[it.exerciseId] || '其他訓練'); x.days.add(l.date); x.sets += it.sets.length; }
    for (const a of ACTS) if (a.date >= from && a.date <= to) { const x = G(ACT_TYPE[a.type]); x.days.add(a.date); x.acts++; }
    return g; };
  const typesOk = (t, e) => t.rows.length === Object.keys(e).length && t.rows.every(r => e[r.name] && r.days === `${e[r.name].days.size} 天` && (e[r.name].sets ? r.line.startsWith(`${e[r.name].sets} 組`) : r.line.startsWith(`${e[r.name].acts} 次`)))
    && t.rows.map(r => e[r.name].days.size).every((v, i, a) => !i || a[i - 1] >= v);
  const ty = await L.ev(async () => { const out = {};
    await __stats({}); await __unit('運動類型'); out.day = { ...__view(), ...__types() };
    await __span('週'); out.week = { ...__view(), ...__types() }; await __pickType('有氧'); out.pick = { ...__view(), ...__types() }; await __t.click('上一週'); out.prevWeek = { ...__view(), ...__types() };
    await __span('月'); out.month = { ...__view(), ...__types() }; await __span('年'); out.year = { ...__view(), ...__types() }; await __span('全部'); out.all = { ...__view(), ...__types() };
    await __stats({ unit: 'type', tab: 'week', week: (() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7 - 21); d.setHours(0, 0, 0, 0); return d; })() }); out.empty = { ...__view(), ...__types() };
    await __stats({}); await __unit('運動類型'); await __span('月'); await __unit('肌群'); out.toPart = __view(); await __unit('運動類型'); out.back = __view(); return out; });
  const lastDay = `${YEAR}-12-31`;
  check('R15 運動類型 is the third choice of 看什麼: for a day, a week, a month, a year and everything, each type (training by the exercise library category, unmatched ones as 其他訓練, other activities by their kind) shows its days and sets (or times) matching an independent count, most days first',
    ['day', 'week', 'month', 'year', 'all'].every(k => ty[k].kind === 'types' && ty[k].state.unit === 'type')
    && typesOk(ty.day, typesOf(TODAY, TODAY)) && typesOk(ty.week, typesOf(CUR, add(CUR, 6))) && typesOk(ty.month, typesOf(TODAY.slice(0, 8) + '01', TODAY.slice(0, 8) + '31'))
    && typesOk(ty.year, typesOf(`${YEAR}-01-01`, lastDay)) && typesOk(ty.all, typesOf('0000-01-01', lastDay)) && typesOk(ty.prevWeek, typesOf(add(CUR, -7), add(CUR, -1))),
    Object.fromEntries(['day', 'week', 'month', 'year', 'all'].map(k => [k, ty[k].rows])));
  check('R15b headings and panel: 「這週做了 N 類運動」; the first type is selected and the panel lists what was done in it; picking another type changes the panel; 上一週 works; a week with nothing says so with no panel',
    ty.week.title === `這週做了 ${ty.week.rows.length} 類運動` && ty.year.title === `今年做了 ${ty.year.rows.length} 類運動` && ty.all.title.startsWith('一共做了 ') && ty.all.eye === `${YEAR - 1} 年 11 月起`
    && ty.week.rows[0].sel && ty.week.panel.h2 === ty.week.rows[0].name && ty.pick.panel.h2 === '有氧' && ty.pick.rows.find(r => r.name === '有氧').sel && same(ty.pick.panel.items, [['原地踏步', '1 組']])
    && ty.prevWeek.eye === `${md(add(CUR, -7))} – ${md(add(CUR, -1))}` && ty.empty.title === '這一週沒有運動' && ty.empty.none && !ty.empty.panel,
    { week: [ty.week.title, ty.week.panel], pick: ty.pick.panel, all: [ty.all.eye, ty.all.title], empty: ty.empty });
  check('R15c switching 運動類型 ↔ 肌群 keeps the same span (this month)', ty.toPart.kind === 'body' && ty.toPart.title.startsWith('這個月') && ty.back.kind === 'types' && ty.back.title.startsWith('這個月'), { toPart: ty.toPart.title, back: ty.back.title });
  await L.shot(path.join(OUT, 'rec17-month-type-1728.png'));

  /* ---------- R12 三種寬度 ---------- */
  const W = {};
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await L.size(w, hh); await steady(L, w);
    W[w] = await L.ev(async () => { const out = { views: {} };
      for (const u of ['動作', '肌群', '運動類型']) for (const s of ['日', '週', '月', '年', '全部']) { await __stats({}); await __unit(u); await __span(s); const p = document.querySelector('.rsplit > .rpanel'); out.views[s + u] = { over: __t.overflow(), panel: p ? __panelInfo() : null, down: document.documentElement.scrollHeight - innerHeight, yearHead: [...document.querySelectorAll('.ry-h')].filter(e => e.getBoundingClientRect().height > 60 || [...e.children].some(c => c.getClientRects().length > 1)).length }; }
      await __stats({ tab: 'best' }); out.views['最佳'] = { over: __t.overflow(), panel: __panelInfo() }; out.top = __top(); return out; });
    const shots = w === 1728 ? [] : [['year', '年', '動作'], ['month', '月', '肌群'], ['day', '日', '肌群'], ['week', '週', '動作'], ['month', '月', '運動類型']];
    for (const [k, s, u] of shots) {
      await L.ev(async (s, u) => { await __stats({}); await __unit(u); await __span(s); }, s, u);
      const sz = await L.ev(() => [document.documentElement.clientWidth, Math.max(document.documentElement.scrollHeight, innerHeight)]);
      const r = await L.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: sz[0], height: w === 390 ? Math.min(sz[1], 2600) : Math.min(sz[1], 1400), scale: 1 } });
      fs.writeFileSync(path.join(OUT, `rec17-${k}-${{ 動作: 'ex', 肌群: 'part', 運動類型: 'type' }[u]}-${w}.png`), Buffer.from(r.result.data, 'base64'));
    }
  }
  await L.size(1728, 1000); await steady(L, 1728);
  const wideOk = w => Object.values(W[w].views).every(x => x.over <= 0 && (!x.panel || (x.panel.top === 0 && x.panel.bottom >= 0 && x.panel.oy === 'auto' && x.panel.fixed !== '' && x.panel.cols === 2)));
  check('R12 no sideways overflow on any of the sixteen views at 1728, 1280 and 390', [1728, 1280, 390].every(w => Object.values(W[w].views).every(x => x.over <= 0)), Object.fromEntries([1728, 1280, 390].map(w => [w, Object.fromEntries(Object.entries(W[w].views).map(([k, x]) => [k, x.over]))])));
  check('R12b at 1728 and 1280: two columns, the panel level with the top of the left column, fixed to the window and scrolling inside', wideOk(1728) && wideOk(1280), Object.fromEntries([1728, 1280].map(w => [w, W[w].views])));
  check('R12c at 1280 tabs, not dropdowns: the time tabs, 動作｜肌群｜運動類型 and 最佳｜匯出紀錄 (small icons here) all on one line, up to the right edge; at 390 the tabs and 動作｜肌群｜運動類型 are replaced by two dropdowns (時間, 看什麼) side by side, and 最佳 and 匯出紀錄 as two small icons of one width on the same line, nothing clipped',
    W[1280].top.rows === 1 && W[1280].top.tabRows === 1 && W[1280].top.endEdge && W[1280].top.clipped === 0 && !W[1280].top.drop.vis && W[390].top.drop.vis && W[390].top.drop.tabsVis === 0 && !W[390].top.drop.segVis && W[390].top.drop.sameTop && W[390].top.drop.w.length === 2 && W[390].top.drop.w[0] >= 44 && W[390].top.drop.w[1] >= 130
    && W[390].top.rows === 1 && W[390].top.clipped === 0 && W[390].top.eqW.every(x => x <= 1) && W[1280].top.eqW.every(x => x <= 1), { 1280: W[1280].top, 390: W[390].top });
  check('R12e at 1728×1000 none of the views makes the page itself scroll (except 全部 × 動作: the bubble chart was already 55 px too tall on the page before this change); the month headings of the year never break inside a word', Object.entries(W[1728].views).every(([k, x]) => k === '全部動作' || !(x.down > 0)) && [1728, 1280, 390].every(w => Object.values(W[w].views).every(x => !x.yearHead)), Object.fromEntries([1728, 1280, 390].map(w => [w, Object.fromEntries(Object.entries(W[w].views).map(([k, x]) => [k, [x.down, x.yearHead]]))])));
  check('R12d at 390 the panel goes below at its natural height', Object.values(W[390].views).every(x => !x.panel || (x.panel.cols === 1 && x.panel.fixed === '')), W[390].views);

  /* ---------- R14 手機：時間和看什麼是兩個下拉選單 ---------- */
  await L.size(390, 844); await steady(L, 390);
  const dd = await L.ev(async () => { const out = {};
    await __stats({}); out.t0 = __top(); out.v0 = __view();
    await __drop(0, '週'); out.w = { ...__view(), t: __top() }; await __drop(1, '肌群'); out.wp = { ...__view(), t: __top() }; await __drop(1, '運動類型'); out.wt = { ...__view(), t: __top() };
    await __bestBtn(); out.b = { ...__view(), t: __top() }; await __drop(0, '年'); out.y = { ...__view(), t: __top() };
    await __span('月'); out.tabSync = __top().drop.val; return out; });
  await L.ev(async () => { await __stats({}); await __drop(0, '月'); await __drop(1, '運動類型'); });
  await L.shot(path.join(OUT, 'rec17-dropdowns-390.png'));
  await L.size(1728, 1000); await steady(L, 1728);
  check('R14 at 390 時間 and 看什麼 are dropdowns (labelled, 日 週 月 年 全部 and 動作 肌群 運動類型 身體, text big enough not to zoom on a phone); picking from them draws the same views as the tabs and keeps the other choice; while 最佳 shows they are dimmed, and picking a time leaves 最佳',
    same(dd.t0.drop.labels, ['時間', '看什麼']) && same(dd.t0.drop.aria, ['時間', '看什麼']) && same(dd.t0.drop.opts, [['日', '週', '月', '年', '全部'], ['動作', '肌群', '運動類型', '身體']]) && same(dd.t0.drop.val, ['日', '動作']) && dd.t0.drop.font.every(f => f >= 16) && dd.v0.kind === 'day'
    && dd.w.kind === 'week' && same(dd.w.t.drop.val, ['週', '動作']) && dd.wp.kind === 'body' && dd.wp.title.startsWith('這週') && same(dd.wp.t.drop.val, ['週', '肌群']) && dd.wt.kind === 'types' && dd.wt.title.startsWith('這週') && same(dd.wt.t.drop.val, ['週', '運動類型'])
    && dd.b.kind === 'best' && dd.b.t.drop.off && dd.y.kind === 'types' && dd.y.state.tab === 'year' && !dd.y.t.drop.off && !dd.y.t.bestOn && same(dd.tabSync, ['月', '運動類型']),
    dd);

  const errs = { L: L.errs, E: E.errs };
  check('R13 no errors on the pages during all of this', Object.values(errs).every(e => e.length === 0), errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [L, E]) await p.close();
  for (const s of [srvL, srvE]) await s.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

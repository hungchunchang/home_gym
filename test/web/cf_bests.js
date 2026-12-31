// 紀錄頁的「最佳」（個人最佳）：第六個標籤、左邊兩種段落、點一列右邊換、每日那一頁的星、看別人的（唯讀）、沒有紀錄的時候、點來點去畫面不動、三種寬度。
// 後端是專案的 server/dev.mjs（資料庫是這一次新開的暫存檔）；帳號、訓練紀錄和運動紀錄都是編的，只連 127.0.0.1。日期都是從今天往前數的。
// 瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。網頁裡算出來的個人最佳，拿專案的 cli/lib/bests.mjs 在這裡算一次對答案。
//   node test/web/cf_bests.js      CF_PORT=後端的埠（預設 9720）  DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const { open } = require('./lib/cdp.js'); const { backend, front, HELP, ROOT } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_bests');
const PORT = +(process.env.CF_PORT || 9720), DEPLOY = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false } }); window.SpeechSynthesisUtterance = function () {}; } catch (e) {}`;
const PRE = `(() => { ${NO_VOICE} })();`;
/* 換了視窗大小之後：等網頁真的是那個寬度，而且版面連續兩個畫面都沒變（resize 之後的 fitPanels、重畫都做完了），最多等 2 秒 */
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, (document.querySelector('#main') || document.body).getBoundingClientRect().height].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);

/* 網頁裡用的小工具 */
const TOOLS = () => {
  const txt = e => e ? e.textContent.trim() : null;
  /* 等網頁畫好（不是固定等幾百毫秒）：紀錄頁點下去是當場重畫，再等兩個畫面讓版面算好；有捲動的話，等它停下來 */
  window.__calm = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  window.__stats = async (patch = {}) => {
    Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, jump: false, pick: 0, day: null, ...patch });
    const old = document.querySelector('#main > *');
    if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh();
    await __t.until(() => document.querySelector('#main > *') !== old);   // 換網址的話，等 hashchange 把畫面換掉
    await __calm();
  };
  /* 刪除：按「刪除」等確認的視窗出來，按確認之後等「紀錄已刪除」的提示（刪完當場重畫） */
  window.__del = async (root, btn = '刪除') => { await __t.click(btn, root); await __t.until(() => __t.modal()); const n = window.__toasts.length; await __t.click('刪除', __t.modal()); await __t.until(() => window.__toasts.length > n && !__t.modal()); await __calm(); };
  /* 從別的頁面到教室：教室那一頁一畫出來就會去讀一次教室和人（peopleAt 歸零就是叫它重讀），等讀好、重畫完 */
  window.__rooms = async () => { const old = document.querySelector('#main > *'); if (location.hash !== '#/settings') { location.hash = '#/settings'; await __t.until(() => document.querySelector('#main > *') !== old); }
    cloud.peopleAt = 0; const t0 = Date.now(); location.hash = '#/rooms'; await __t.until(() => cloud.peopleAt >= t0); await __t.until(() => !cloud.busy && cloud.loaded && document.querySelector('#main .room, #main .room-invs'), 10000); await __calm(); };
  /* 把編好的資料放進這台裝置（跟網頁自己存的寫法一樣：記憶體裡一份、資料庫裡一份） */
  window.__seed = async ({ exercises = [], logs = [], activities = [] }) => {
    for (const e of exercises) { S.exercises.set(e.id, e); await DB.put('exercises', e); }
    for (const l of logs) { S.logs.set(l.id, l); await DB.put('logs', l); }
    for (const a of activities) { S.activities.set(a.id, a); await DB.put('activities', a); }
  };
  window.__panel = () => {
    const p = document.querySelector('.rsplit > .rpanel'); if (!p) return null;
    return { eye: txt(p.querySelector('.rbig-eye')), h2: txt(p.querySelector('h2')), sub: txt(p.querySelector('.rpanel-top p.muted')), best: txt(p.querySelector('.rbest-line')), label: p.getAttribute('aria-label'),
      rows: [...p.querySelectorAll('.ract-row')].map(r => [txt(r.querySelector('span')), txt(r.querySelector('b'))]), note: txt(p.querySelector('.note-box')), secs: [...p.querySelectorAll('.rsec > h3')].map(txt),
      sets: [...p.querySelectorAll('.rset')].map(r => ({ t: [...r.children].map(c => c.textContent.trim()).join('|'), star: !!r.querySelector('.rbest-mark svg'), best: r.classList.contains('best') })),
      links: [...p.querySelectorAll('.rlinks > *')].map(txt), hrefs: [...p.querySelectorAll('a[href]')].map(a => a.getAttribute('href')), btns: [...p.querySelectorAll('button')].map(txt),
      scrolls: (() => { const s = p.querySelector('.rpanel-scroll'); return s ? getComputedStyle(s).overflowY : null; })(), h: Math.round(p.getBoundingClientRect().height) };
  };
  window.__best = () => ({ tabs: [...document.querySelectorAll('.rtab')].map(txt).join('|'), on: document.querySelector('.rtop .rbest-b.on') ? '最佳' : txt(document.querySelector('.rtab.on')), title: txt(document.querySelector('.rbig h1')), sub: txt(document.querySelector('.rbig-sub')),
    groups: [...document.querySelectorAll('.rbest-g:not([data-group="custom"])')].map(g => ({ key: g.dataset.group, name: txt(g.querySelector('.rbest-h h2')), help: !!g.querySelector('.rbest-h .help-b'), dot: getComputedStyle(g.querySelector('.rbest-h > i')).backgroundColor, icon: !!g.querySelector('.rbest-h > i svg path'),
      rows: [...g.querySelectorAll('.rbest-row')].map(r => ({ k: r.dataset.best, tag: r.tagName, label: txt(r.querySelector('b')), text: txt(r.querySelector('.rbest-v')), date: txt(r.querySelector('.rbest-d')), sel: r.classList.contains('sel'), pressed: r.getAttribute('aria-pressed') })) })),
    custom: (g => g ? { first: g === document.querySelector('.rbest-g'), add: txt(g.querySelector('.rbest-add')), rows: [...g.querySelectorAll('.rbest-row')].map(r => ({ k: r.dataset.best, label: txt(r.querySelector('b').firstChild), sub: txt(r.querySelector('.rbest-sub')), text: txt(r.querySelector('.rbest-v')), date: txt(r.querySelector('.rbest-d')) })) } : null)(document.querySelector('.rbest-g[data-group="custom"]')),
    panel: window.__panel(), empty: txt(document.querySelector('#main .empty h2')), ps: document.querySelectorAll('.rbest p').length });
  window.__row = async k => { const r = document.querySelector(`.rbest-row[data-best="${k}"]`); if (!r) throw new Error('沒有這一列：' + k); r.click(); await __calm(); };
  /* 畫面上每一塊在哪裡（整頁的座標）：點來點去之後要一模一樣 */
  window.__geom = () => { const y0 = scrollY; const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + y0), Math.round(b.width), Math.round(b.height)]; };
    return JSON.stringify({ tabs: r(document.querySelector('.rtabs')), exp: r(document.querySelector('.rtop .rexp-b')), big: r(document.querySelector('.rbig')), list: r(document.querySelector('.rbest')), groups: [...document.querySelectorAll('.rbest-g')].map(r), rows: [...document.querySelectorAll('.rbest-row')].map(r), panel: r(document.querySelector('.rsplit > .rpanel')), doc: document.documentElement.scrollHeight }); };
  window.__day = () => ({ title: txt(document.querySelector('.rbig h1')), date: (document.querySelector('.rday-date') || {}).value,
    balls: [...document.querySelectorAll('.rdone-it')].map(b => { const d = b.querySelector('.rdot'), bb = b.getBoundingClientRect(), db = d.getBoundingClientRect(), st = b.querySelector('.rbest-star'), sb = st ? st.getBoundingClientRect() : null;
      return { name: txt(b.querySelector('b')), act: b.dataset.act || null, sel: b.classList.contains('sel'), star: !!st, on: b.classList.contains('rbest-on'), label: b.getAttribute('aria-label'), x: Math.round(bb.left), y: Math.round(bb.top + scrollY), w: Math.round(bb.width), h: Math.round(bb.height), dx: Math.round(db.left - bb.left), dy: Math.round(db.top - bb.top), dw: Math.round(db.width), dh: Math.round(db.height),
        sw: sb ? Math.round(sb.width) : 0, sColor: st ? getComputedStyle(st).color : null, line1: txt(b.querySelector('span')), sIn: sb ? sb.left >= bb.left - 1 && sb.right <= bb.right + 1 : null, starPos: st ? getComputedStyle(st).position : null }; }),
    panel: window.__panel() });
  window.__tabsRow = () => { const t = [...document.querySelectorAll('.rtop .rtab')].map(e => e.getBoundingClientRect()), e = document.querySelector('.rtop .rexp-b').getBoundingClientRect();
    return { n: t.length, rows: [...new Set(t.map(b => Math.round(b.top)))].length, perRow: t.filter(b => Math.round(b.top) === Math.round(t[0].top)).length, minW: Math.round(Math.min(...t.map(b => b.width))), expSameRow: Math.abs(e.top - t[0].top) <= 4,   /* 分段選擇有 3px 的底：裡面的格子比旁邊的按鈕低 3px */ expRight: e.left >= t[t.length - 1].right - 1, expEdge: Math.abs(e.right - document.querySelector('.rtop').getBoundingClientRect().right) < 2,
      clipped: [...document.querySelectorAll('.rtop .rtab')].filter(b => b.scrollWidth > b.clientWidth + 1).length }; };
};

(async () => {
  const html = fs.readFileSync(path.join(DEPLOY, 'index.html'), 'utf8');   // 放上網站的那一份網頁
  const BM = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'bests.mjs')).href);

  // ---------- B0 抄進網頁的那一段跟專案的檔案一樣 ----------
  const modSrc = fs.readFileSync(path.join(ROOT, 'cli', 'lib', 'bests.mjs'), 'utf8'), afSrc = fs.readFileSync(path.join(ROOT, 'cli', 'lib', 'activity-format.mjs'), 'utf8');
  const want = modSrc.split('\n').filter(l => !l.startsWith('import ')).join('\n').replace(/^export /gm, '').replace(/\n+$/, '');
  const two = afSrc.split('\n').filter(l => /^export const (ACTIVITY_TYPES|TYPE_NAMES) = /.test(l)).map(l => l.replace(/^export /, ''));
  check('B0 the copy of bests.mjs inside the page is the module text itself (minus the import line and "export"); the two helper lines come from activity-format.mjs unchanged',
    modSrc.split('\n').filter(l => l.startsWith('import ')).length === 1 && html.includes(want) && two.length === 2 && html.includes('const BESTS = (() => {\n' + two.join('\n') + '\n' + want + '\nreturn {') && !/\bexport\b/.test(want),
    { inPage: html.includes(want), two });

  const be = await backend(PORT), admin = be.admin;
  const srvL = await front(DEPLOY, null), srvE = await front(DEPLOY, null), srvA = await front(DEPLOY, be.url), srvB = await front(DEPLOY, be.url);
  const L = await open(srvL.url + '/', 'bestL', { pre: PRE, plans: 0 });   // 只在這台裝置上用的那一頁（沒有登入）
  const E = await open(srvE.url + '/', 'bestE', { pre: PRE, plans: 0 });   // 另一台，拿來看「沒有紀錄」的樣子
  const A = await open(srvA.url + '/', 'bestA', { pre: PRE, plans: 0 });   // 小安：教練
  const B = await open(srvB.url + '/', 'bestB', { pre: PRE, plans: 0 });   // 阿寶：學生
  for (const p of [L, E, A, B]) { await p.ev(HELP); await p.ev(TOOLS); await p.ev(() => __settle()); }
  const TODAY = await L.ev(() => ymd()), YEAR = +TODAY.slice(0, 4);
  const add = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const WD = ['日', '一', '二', '三', '四', '五', '六'];
  const dtxt = d => { const [y, m, dd] = d.split('-').map(Number); return y === YEAR ? `${m}/${dd}（${WD[new Date(y, m - 1, dd).getDay()]}）` : `${y}/${m}/${dd}`; };
  /* 這個月裡往前數的日子，不夠就用上個月的（都還在今年就好；跨年的那一筆另外放） */
  const D = n => add(TODAY, -n);

  /* ---------- 編的資料 ---------- */
  const ex = (id, name, bodyParts, equipment) => ({ id, name, bodyParts, description: '', cues: [], equipment: equipment || '', primaryVideoId: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
  const EXS = [ex('bx-squat', '椅子深蹲', ['大腿前側', '臀部'], '啞鈴'), ex('bx-march', '原地踏步', ['心肺']), ex('bx-plank', '棒式', ['核心']), ex('bx-row', '坐姿划船', ['背部'], '彈力帶'), ex('bx-press', '肩推', ['肩膀'], '啞鈴')];
  const exName = Object.fromEntries(EXS.map(e => [e.id, e.name])), exParts = Object.fromEntries(EXS.map(e => [e.id, e.bodyParts]));
  const rep = (reps, w) => ({ reps, durationSec: null, weightKg: w || 0 }), hold = (sec, w) => ({ reps: null, durationSec: sec, weightKg: w || 0 });
  const item = (id, sets, extra) => { const at = '2026-01-01T04:00:00.000Z', f = sets[0] || rep(8);
    return { exerciseId: id, name: exName[id], bodyParts: exParts[id].slice(), planned: { sets: Math.max(1, sets.length), reps: f.durationSec != null ? null : f.reps, durationSec: f.durationSec, perSide: false, weightKg: f.weightKg, restSec: 60, note: '' },
      phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: sets.map(x => ({ startedAt: at, endedAt: at, elapsedSec: 0, ...x })), note: '', videoIds: [], ...(extra || {}) }; };
  const log = (id, date, title, items, extra) => { const at = new Date(new Date(date + 'T04:00:00Z').getTime()).toISOString();
    return { id, planId: 'bx-plan', sessionId: 'bx-s1', planTitle: '編的課表', sessionTitle: title, date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items, ...(extra || {}) }; };
  const act = (id, date, hhmm, type, title, sec, extra) => ({ schema: 'activity/v1', id, type, date, startedAt: `${date}T${hhmm}:00`, ...(title ? { title } : {}), durationSec: sec, ...(extra || {}) });
  const LOGS = [
    log('bx-l1', D(20), '陪練', [item('bx-squat', [rep(8, 5), rep(10, 5)]), item('bx-march', [rep(20), rep(24)]), item('bx-press', [rep(8, 9)], { skipped: true })]),   // 肩推那一項是跳過的：不算（算進去的話會是 9 公斤）
    log('bx-l2', D(13), '自主訓練', [item('bx-plank', [hold(30), hold(45)]), item('bx-row', [rep(10, 4)])]),
    log('bx-l3', D(6), '陪練', [item('bx-squat', [rep(6, 7.5), rep(8, 7.5), rep(12, 5)], { note: '最後一組膝蓋有點痠' }), item('bx-march', [rep(22)]), item('bx-plank', [hold(40)]), item('bx-row', [rep(10, 4)]), item('bx-press', [rep(8, 3), rep(6, 4)])]),   // 坐姿划船跟上一次一樣好：算比較早的那一次；肩推只有這一次
    log('bx-l4', D(2), '陪練', [item('bx-squat', [rep(5, 20)])], { status: 'active', endedAt: null, backfilled: false }),   // 還沒做完的不算
  ];
  const LASTYEAR = `${YEAR - 1}-11-05`;
  const ACTS = [
    act('bx-r1', D(15), '06:30', 'running', '晨跑', 1800, { distanceM: 5010, avgHr: 140 }),
    act('bx-r2', D(8), '06:40', 'running', '河濱跑', 1790, { distanceM: 5200, avgHr: 146, note: '後半段有加速', source: 'garmin', sourceId: 'bx2' }),
    act('bx-r3', D(3), '07:00', 'running', '長跑', 4000, { distanceM: 10300, avgHr: 150, elevGainM: 60 }),
    act('bx-c1', D(10), '15:00', 'cycling', '河濱騎車', 3600, { distanceM: 25300, elevGainM: 120 }),
    act('bx-c2', D(4), '15:30', 'cycling', '', 2400, { distanceM: 18000, elevGainM: 300 }),
    act('bx-s1', D(9), '19:00', 'swimming', '', 1200, { distanceM: 800, poolLengthM: 25 }),
    act('bx-y1', D(5), '20:00', 'yoga', '', 3000, {}),
    act('bx-w1', LASTYEAR, '18:00', 'walking', '晚飯後散步', 2400, { distanceM: 3000 }),
  ];
  const expect = BM.bestsOf({ logs: LOGS, activities: ACTS, exercises: EXS });
  const wantGroups = [...expect.activities.map(g => ({ key: g.type, name: g.name, rows: g.rows.map(r => [`a:${g.type}:${r.key}`, r.label, r.text, dtxt(r.date)]) })),
    { key: 'strength-sets', name: '訓練動作', rows: expect.strength.slice().sort((p, q) => q.date.localeCompare(p.date) || p.name.localeCompare(q.name, 'zh-Hant')).map(s => [`s:${s.exerciseId}`, s.name, s.text, dtxt(s.date)]) }];
  const nAll = wantGroups.reduce((n, g) => n + g.rows.length, 0);

  // ---------- B1 沒有紀錄的時候 ----------
  let e0 = await E.ev(async () => { await __stats({ tab: 'best' }); return { empty: (document.querySelector('#main .empty h2') || {}).textContent || null, tabs: document.querySelectorAll('.rtab').length }; });
  await E.ev(async (logs, exs) => { await __seed({ exercises: exs, logs }); }, [LOGS[3]], EXS);
  let e1 = await E.ev(async () => { await __stats({ tab: 'best' }); const b = __best(); return { ...b, body: [...document.querySelector('.rbody').children].map(c => c.className), text: document.querySelector('.rbody').textContent.trim() }; });
  check('B1 a device with no records keeps the page\'s own empty state; with only an unfinished workout the tab says there are no bests yet, in one short line under 我的力量 and nothing else',
    e0.empty === '還沒有訓練紀錄' && e0.tabs === 0 && e1.on === '最佳' && e1.title === '還沒有個人最佳' && e1.groups.length === 0 && e1.panel === null && same(e1.body, ['me-best sec', 'rbig']) && e1.text.endsWith('還沒有個人最佳')   /* 上面多了「我的力量」那一段 */, { e0, e1: { title: e1.title, body: e1.body, text: e1.text, groups: e1.groups.length } });

  // ---------- B2 第六個標籤，排在肌群後面 ----------
  await L.ev(async (d) => { await __seed(d); }, { exercises: EXS, logs: LOGS, activities: ACTS });
  await L.ev(() => __stats({}));
  let row = await L.ev(() => __tabsRow()), tabs = await L.ev(() => __best().tabs);
  check('B2 five time tabs, then 動作｜肌群 and 最佳, all in one row at 1728 with 匯出紀錄 at the right end of the same row', tabs === '日|週|月|年|全部' && row.n === 5 && row.rows === 1 && row.expSameRow && row.expRight && row.clipped === 0, { tabs, row });
  const gTop = await L.ev(async () => { const a = __geom(); document.querySelector('.rtop .rbest-b').click(); await __calm(); const b = __geom(); return [JSON.parse(a).tabs, JSON.parse(b).tabs, JSON.parse(a).exp, JSON.parse(b).exp]; });
  check('B2b switching to 最佳 leaves the tab row and 匯出紀錄 exactly where they were', same(gTop[0], gTop[1]) && same(gTop[2], gTop[3]), gTop);

  // ---------- B3 左邊：一種運動一段，再來是訓練動作；內容跟 bests.mjs 算的一樣 ----------
  let b = await L.ev(() => __best());
  const gotGroups = b.groups.map(g => ({ key: g.key, name: g.name, rows: g.rows.map(r => [r.k, r.label, r.text, r.date]) }));
  check('B3 one section per kind of activity that has records (in the usual order), then 訓練動作; every row is label, value, date exactly as bests.mjs works them out', same(gotGroups, wantGroups) && b.on === '最佳', { got: gotGroups, want: wantGroups });
  const flat = Object.fromEntries(b.groups.flatMap(g => g.rows.map(r => [r.k, r])));
  check('B3b spot checks by hand: heaviest set wins, a tie stays with the earlier day, skipped and unfinished work do not count, "5 公里最快" is estimated from the 5.2 km run, last year\'s record shows its year',
    flat['s:bx-squat'].text === '7.5 公斤 × 8 下' && flat['s:bx-squat'].date === dtxt(D(6)) && flat['s:bx-march'].text === '24 下' && flat['s:bx-march'].date === dtxt(D(20)) && flat['s:bx-plank'].text === '45 秒' && flat['s:bx-row'].date === dtxt(D(13)) && flat['s:bx-press'].text === '4 公斤 × 6 下' && !Object.values(flat).some(r => /20 公斤|9 公斤/.test(r.text))
    && flat['a:running:fastest5k'].text === '28:41' && flat['a:running:fastest5k'].date === dtxt(D(8)) && flat['a:running:longestDistance'].text === '10.3 公里' && flat['a:running:fastest10k'].text === '1:04:43' && flat['a:cycling:fastestSpeed'].text === '27 公里／小時' && flat['a:yoga:longestTime'].text === '50:00'
    && flat['a:walking:longestDistance'].date === `${YEAR - 1}/11/5`, flat);
  const strengthOrder = b.groups.find(g => g.key === 'strength-sets').rows.map(r => expect.strength.find(x => `s:${x.exerciseId}` === r.k).date);
  check('B3c training exercises are ordered by the day the best was set, newest first', strengthOrder.length === 5 && strengthOrder.every((d, i) => i === 0 || strengthOrder[i - 1] >= d) && strengthOrder[0] === D(6) && strengthOrder[4] === D(20), strengthOrder);
  check('B3d the heading says how many bests there are and which was set last; rows are real buttons; section dots are teal for activities and blue for exercises, each with a line icon',
    b.title === `${nAll} 項個人最佳` && b.sub === `最近一次是 ${dtxt(D(3))}：跑步 最長距離。` && b.groups.every(g => g.icon && g.rows.every(r => r.tag === 'BUTTON'))
    && b.groups.filter(g => g.key !== 'strength-sets').every(g => g.dot === 'rgb(11, 122, 107)') && b.groups.find(g => g.key === 'strength-sets').dot === 'rgb(31, 79, 191)', { title: b.title, sub: b.sub, dots: b.groups.map(g => g.dot) });

  // ---------- B4 一進來選的是第一列，右邊不會是空的 ----------
  const first = wantGroups[0].rows[0];
  check('B4 on entering, the first row is selected and the panel shows the activity behind it: what it is, the value, the day, and the same rows the activity panel shows',
    b.groups[0].rows[0].sel && b.groups[0].rows[0].pressed === 'true' && b.groups.flatMap(g => g.rows).filter(r => r.sel).length === 1 && b.panel.eye === '跑步・最長距離' && b.panel.h2 === '10.3 公里' && b.panel.sub === `${dtxt(D(3))}・長跑・07:00`
    && same(b.panel.rows, [['時間', '1 小時 6 分 40 秒'], ['距離', '10.3 公里'], ['配速', '6:28／公里'], ['平均心率', '150 下／分'], ['爬升', '60 公尺']]) && same(b.panel.links, ['到每日看這一天']) && !b.panel.btns.includes('刪除') && b.panel.label === '跑步 最長距離的個人最佳' && first[0] === 'a:running:longestDistance', b.panel);
  await L.shot(path.join(OUT, 'bests-1728.png'));

  // ---------- B5 點一列：只有右邊換 ----------
  const g0 = await L.ev(() => __geom());
  await L.ev(() => __row('a:running:fastest5k'));
  let p5 = await L.ev(() => __best());
  check('B5 picking "5 公里最快" marks that row only and shows the run it was estimated from, with its note and where it came from', p5.groups.flatMap(g => g.rows).filter(r => r.sel).map(r => r.k).join() === 'a:running:fastest5k' && p5.panel.eye === '跑步・5 公里最快' && p5.panel.h2 === '28:41' && p5.panel.sub === `${dtxt(D(8))}・河濱跑・06:40`
    && same(p5.panel.rows.slice(0, 3), [['時間', '29 分 50 秒'], ['距離', '5.2 公里'], ['配速', '5:44／公里']]) && p5.panel.note === '後半段有加速' && same(p5.panel.rows[p5.panel.rows.length - 1], ['來源', 'Garmin']) && same(p5.panel.links, ['到每日看這一天']), p5.panel);
  await L.ev(() => __row('s:bx-squat'));
  let p6 = await L.ev(() => __best());
  check('B5b picking an exercise shows its name, the best set, that day\'s sets with a star on the one that set the best, the note, and links to the day and to the exercise',
    p6.panel.eye === '椅子深蹲' && p6.panel.h2 === '7.5 公斤 × 8 下' && p6.panel.sub === `${dtxt(D(6))}・陪練` && same(p6.panel.secs, ['這一次的每一組', '筆記']) && same(p6.panel.sets.map(s => s.t), ['第 1 組|6 下|7.5 公斤', '第 2 組|8 下|7.5 公斤', '第 3 組|12 下|5 公斤'])
    && same(p6.panel.sets.map(s => s.star), [false, true, false]) && p6.panel.note === '最後一組膝蓋有點痠' && same(p6.panel.links, ['到每日看這一天', '看這個動作的所有筆記']) && same(p6.panel.hrefs, ['#/exercise/bx-squat']) && p6.panel.label === '椅子深蹲的個人最佳', p6.panel);
  const rowH = await L.ev(async () => { document.querySelector('.rbest-row.sel').scrollIntoView({ block: 'center' }); await __calm(); const r = [...document.querySelectorAll('.rsplit > .rpanel .rset')].map(e => Math.round(e.getBoundingClientRect().height)); return r; });
  await L.shot(path.join(OUT, 'bests-strength-1728.png'));
  await L.ev(() => window.scrollTo(0, 0));
  check('B5b2 the star sits on the same line as its set: every set row has the same height', new Set(rowH).size === 1 && rowH.length === 3, rowH);
  await L.ev(() => __row('s:bx-plank'));
  let p7 = await L.ev(() => __panel());
  check('B5c a timed exercise shows seconds, and the star is on the longest hold', p7.h2 === '45 秒' && same(p7.sets.map(s => [s.t, s.star]), [['第 1 組|30 秒|', false], ['第 2 組|45 秒|', true]]) && same(p7.secs, ['這一次的每一組']), p7);
  const g1 = await L.ev(async () => { const out = []; for (const k of ['a:cycling:mostClimb', 's:bx-march', 'a:walking:longestTime', 'a:running:longestDistance']) { await __row(k); out.push(__geom()); } return out; });
  check('B5d switching rows moves nothing: tabs, heading, every section and row, the panel\'s place and size and the page height are identical after each pick', g1.every(g => g === g0), { g0, diff: g1.map(g => g === g0) });
  const fixed = await L.ev(async () => { const p = document.querySelector('.rsplit > .rpanel'); document.querySelector('.rsplit').scrollIntoView({ block: 'start' }); await __t.frames(2);   /* 上面多了「我的力量」那一段：先捲到個人最佳再量 */ const r = p.getBoundingClientRect(); scrollTo(0, 0); return { sticky: getComputedStyle(p).position, bottomGap: Math.round(innerHeight - r.bottom), scroll: getComputedStyle(p.querySelector('.rpanel-scroll')).overflowY, cols: getComputedStyle(document.querySelector('.rsplit')).gridTemplateColumns.split(' ').length }; });
  check('B5e two columns; the panel is fixed to the bottom of the window and scrolls inside', fixed.cols === 2 && fixed.sticky === 'sticky' && fixed.scroll === 'auto' && fixed.bottomGap >= 15 && fixed.bottomGap <= 100, fixed);

  // ---------- B6 「?」：怎麼估的收在這裡，畫面上沒有說明句 ----------
  const help = await L.ev(async () => { const out = { ps: document.querySelectorAll('.rbest p').length, which: [...document.querySelectorAll('.rbest-g')].filter(g => g.querySelector('.help-b')).map(g => g.dataset.group) };
    const run = document.querySelector('.rbest-g[data-group=running]'), pop = run.querySelector('.help-pop'); out.hidden = getComputedStyle(pop).display; run.querySelector('.help-b').click(); await __t.frames(1); out.shown = getComputedStyle(pop).display; out.text = pop.textContent; out.label = run.querySelector('.help-b').getAttribute('aria-label');
    const r = pop.getBoundingClientRect(); out.inView = r.left >= 0 && r.right <= innerWidth; run.querySelector('.help-b').click(); await __t.frames(1); out.again = getComputedStyle(pop).display;
    out.st = document.querySelector('.rbest-g[data-group=strength-sets] .help-pop').textContent; return out; });
  check('B6 the estimate caveat sits behind a "?" beside the heading (running, cycling, swimming, exercises), not as a sentence on the page', help.ps === 0 && same(help.which, ['running', 'cycling', 'swimming', 'strength-sets']) && help.hidden === 'none' && help.shown === 'flex' && help.again === 'none' && /估/.test(help.text) && /8%/.test(help.text) && help.inView && /單獨一組/.test(help.st) && help.label === '跑步的最佳怎麼算', help);

  // ---------- B7 到每日看這一天；每日那一頁的星 ----------
  await L.ev(() => __row('s:bx-squat'));
  let day = await L.ev(async () => { await __t.click('到每日看這一天', document.querySelector('.rsplit > .rpanel')); await __calm(); return { on: document.querySelector('.rtab.on').textContent, ...__day() }; });
  const balls = day.balls, star = balls.filter(x => x.star);
  check('B7 "到每日看這一天" opens that day with that exercise selected; its panel names the best it holds', day.on === '日' && day.date === D(6) && balls.find(x => x.sel).name === '椅子深蹲' && day.panel.h2 === '椅子深蹲' && day.panel.best === '個人最佳：7.5 公斤 × 8 下', { date: day.date, sel: balls.find(x => x.sel), best: day.panel.best });
  check('B7b only the ball that holds a best has a star (the tie with the earlier day and the lower sets have none)', same(balls.map(x => [x.name, x.star]), [['椅子深蹲', true], ['原地踏步', false], ['棒式', false], ['坐姿划船', false], ['肩推', true]]) && star[0].label === '椅子深蹲，3 組，個人最佳' && balls[1].label === null, balls.map(x => [x.name, x.star, x.label]));
  check('B7c the star sits on the ball without changing it: every ball has the same size, the same dot at the same offset, at equal steps on the same grid', new Set(balls.map(x => [x.w, x.h, x.dw, x.dh, x.dx, x.dy].join())).size === 1 && balls[0].dw === 76 && new Set(balls.slice(1).map((x, i) => (x.y === balls[i].y ? x.x - balls[i].x : 'wrap')).filter(v => v !== 'wrap')).size === 1 && balls.filter(x => x.y !== balls[0].y).every(x => balls.some(q => q.y === balls[0].y && q.x === x.x)) && star[0].starPos === 'absolute' && star[0].sIn && star[0].sw >= 24 && star[0].sw <= 32 && star.every(x => x.sColor === 'rgb(51, 36, 28)') && same(balls.map(x => x.line1.replace(/\u00a0/g, ' ')), ['6、8、12 下', '22 下', '40 秒', '10 下', '8、6 下']), balls);
  await L.shot(path.join(OUT, 'bests-star-1728.png'));
  const noStar = await L.ev(async () => { document.querySelectorAll('.rdone-it')[1].click(); await __calm(); const a = __panel(); document.querySelectorAll('.rdone-it')[0].click(); await __calm(); return { other: a.best, back: __panel().best }; });
  check('B7d a ball without a best has no such line in its panel', noStar.other === null && noStar.back === '個人最佳：7.5 公斤 × 8 下', noStar);
  await L.ev(async () => { await __stats({ tab: 'best' }); await __row('a:running:fastest10k'); await __t.click('到每日看這一天', document.querySelector('.rsplit > .rpanel')); await __calm(); });
  day = await L.ev(() => __day());
  check('B7e an activity that holds bests: its ball has the star, is the one selected, and its panel lists every best it holds', day.date === D(3) && day.balls.length === 1 && day.balls[0].star && day.balls[0].sel && day.balls[0].act === 'running' && day.balls[0].label === '跑步：長跑，10.3 公里，個人最佳' && day.panel.best === '個人最佳：最長距離、最久、10 公里最快' && day.balls[0].dw === 76, { ball: day.balls[0], best: day.panel.best });
  const wk = await L.ev(async d => { await __stats({ tab: 'week', week: mondayOf(parseYmd(d)), sub: d }); document.querySelector('.rpanel button.rpitem[data-act]').click(); await __calm(); return __panel(); }, D(3));
  check('B7f the same line shows when that activity is opened from the week', wk.h2 === '長跑' && wk.best === '個人最佳：最長距離、最久、10 公里最快' && wk.btns.includes('刪除'), wk);
  const twoDay = await L.ev(async d => { await __stats({ tab: 'best' }); await __row('a:cycling:longestDistance'); await __t.click('到每日看這一天', document.querySelector('.rsplit > .rpanel')); await __calm(); return __day(); }, null);
  check('B7g on the day of the 25 km ride that ball is selected and starred', twoDay.date === D(10) && twoDay.balls.find(x => x.sel).act === 'cycling' && twoDay.balls.find(x => x.sel).star && twoDay.panel.best === '個人最佳：最長距離、最久', { date: twoDay.date, balls: twoDay.balls.map(x => [x.name, x.sel, x.star]), best: twoDay.panel.best });

  // ---------- B8 只算一次；資料很多的時候點一列還是快 ----------
  const once = await L.ev(async () => {
    window.__n = 0; const orig = BESTS.bestsOf; BESTS.bestsOf = (...a) => { window.__n++; return orig(...a); };
    await __t.go('#/settings'); await __stats({ tab: 'best' }); const out = { mount: window.__n };
    for (const k of ['s:bx-row', 'a:running:fastest5k', 's:bx-squat']) await __row(k); out.rows = window.__n;
    for (const b of [...document.querySelectorAll('.rtop .rspan .rtab'), ...[...document.querySelectorAll('.rtop .runit button')].filter(x => x.textContent !== '身體'), document.querySelector('.rtop .rbest-b')]) { b.click(); await __calm(); } out.tabs = window.__n;
    document.querySelectorAll('.rtab')[0].click(); await __calm(); for (let i = 0; i < 8; i++) { await __t.click('前一天'); } out.days = window.__n;
    return out; });
  check('B8 the bests are worked out once when the page opens; picking rows, switching every time tab, 動作/肌群 and 最佳, and paging through days reuse them', once.mount === 1 && once.rows === 1 && once.tabs === 1 && once.days === 1, once);
  const big = await L.ev(async (d0) => {
    const base = [...S.logs.values()].find(l => l.id === 'bx-l3'), keep = new Map(S.logs);
    for (let i = 0; i < 4000; i++) { const dt = new Date(2015, 0, 1 + i); const date = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`; S.logs.set('big' + i, { ...base, id: 'big' + i, date, startedAt: date + 'T04:00:00.000Z', endedAt: date + 'T04:00:00.000Z' }); }
    window.__n = 0; await __t.go('#/settings'); const t0 = performance.now(); await __stats({ tab: 'best' }); const out = { logs: S.logs.size, mount: window.__n };
    const r = document.querySelector('.rbest-row[data-best="s:bx-plank"]'); const t1 = performance.now(); r.click(); out.click = Math.round(performance.now() - t1); out.after = window.__n; out.h2 = document.querySelector('.rsplit > .rpanel h2').textContent;
    const t2 = performance.now(); BESTS.bestsOf({ logs: [...S.logs.values()], activities: [...S.activities.values()], exercises: S.exercises }); out.one = Math.round(performance.now() - t2);
    S.logs.clear(); for (const [k, v] of keep) S.logs.set(k, v); await __stats({ tab: 'best' }); out.back = S.logs.size; return out; }, D(6));
  check('B8b with 4,000 more records in memory the page still works them out once per visit, and picking a row does not recompute (and takes a few milliseconds)', big.logs >= 4004 && big.mount === 1 && big.after === 1 && big.click < 60 && big.back === 4, big);

  // ---------- B9 在這一頁改了紀錄：重算 ----------
  const del = await L.ev(async d => { await __stats({ tab: 'today', day: d }); const before = __day().balls.map(x => x.star); window.__n = 0;
    await __del(document.querySelector('.rsplit > .rpanel'));
    const n = window.__n; await __stats({ tab: 'best' }); const b = __best(); return { before, n, run: b.groups.find(g => g.key === 'running').rows.map(r => [r.label, r.text, r.date]), acts: S.activities.size, title: b.title }; }, D(3));
  const afterDel = BM.bestsOf({ logs: LOGS, activities: ACTS.filter(a => a.id !== 'bx-r3'), exercises: EXS });
  check('B9 deleting the activity that held three bests recomputes them: the long-distance best falls back to the 5.2 km run and the 10 km row is gone', same(del.before, [true]) && del.acts === ACTS.length - 1 && same(del.run, afterDel.activities.find(g => g.type === 'running').rows.map(r => [r.label, r.text, dtxt(r.date)])) && !del.run.some(r => r[0] === '10 公里最快') && del.run[0][1] === '5.2 公里', del);
  const setEdit = await L.ev(async d => { await __stats({ tab: 'today', day: d }); const s0 = __day(); await __t.click(/^修改.+的紀錄$/); await __t.until(() => document.querySelector('.rdetail .log-item')); await __calm(); window.__n = 0;
    const kg = document.querySelector('.rdetail .log-item input[aria-label="第 1 組重量"]'); kg.value = '8'; kg.dispatchEvent(new Event('change')); await __calm();   // 椅子深蹲第 1 組：5 公斤 → 8 公斤
    const s1 = __day(), open = !!document.querySelector('.rdetail .logcard-body'), n = window.__n; await __stats({ tab: 'best' }); const b = __best(); const f = Object.fromEntries(b.groups.flatMap(g => g.rows.map(r => [r.k, [r.text, r.date]])));
    return { s0: s0.balls.map(x => [x.name, x.star, x.x, x.y, x.w, x.h]), s1: s1.balls.map(x => [x.name, x.star, x.x, x.y, x.w, x.h]), best0: s0.panel.best, best1: s1.panel.best, open, n, squat: f['s:bx-squat'], w: S.logs.get('bx-l1').items[0].sets[0].weightKg }; }, D(20));
  check('B9b changing the weight of a set in the record recomputes on the spot: the ball gets its star where it stands, the panel gains the line, and the list follows',
    setEdit.w === 8 && setEdit.open && setEdit.n >= 1 && same(setEdit.s0.map(x => [x[0], x[1]]), [['椅子深蹲', false], ['原地踏步', true], ['肩推', false]]) && same(setEdit.s1.map(x => [x[0], x[1]]), [['椅子深蹲', true], ['原地踏步', true], ['肩推', false]]) && same(setEdit.s0.map(x => x.slice(2)), setEdit.s1.map(x => x.slice(2)))
    && setEdit.best0 === null && setEdit.best1 === '個人最佳：8 公斤 × 8 下' && same(setEdit.squat, ['8 公斤 × 8 下', dtxt(D(20))]), setEdit);
  const edit = await L.ev(async d => { await __stats({ tab: 'today', day: d }); await __t.click(/^修改.+的紀錄$/); await __t.until(() => document.querySelector('.rdetail .log-item')); await __calm(); window.__n = 0;
    await __del(undefined, '刪除這筆紀錄'); const n = window.__n;
    await __stats({ tab: 'best' }); const b = __best(); const f = Object.fromEntries(b.groups.flatMap(g => g.rows.map(r => [r.k, [r.text, r.date]]))); return { n, logs: S.logs.size, press: f['s:bx-press'] || null, row: f['s:bx-row'], plank: f['s:bx-plank'], count: Object.keys(f).filter(k => k.startsWith('s:')).length }; }, D(6));
  check('B9c deleting a training record recomputes too: the exercise that only had that day is gone from the list, the others keep their earlier bests', edit.logs === 3 && edit.press === null && edit.count === 4 && same(edit.row, ['4 公斤 × 10 下', dtxt(D(13))]) && same(edit.plank, ['45 秒', dtxt(D(13))]), edit);

  // ---------- B10 三種寬度 ----------
  await L.ev(async (d) => { await __seed(d); }, { logs: LOGS, activities: ACTS });   // 放回原本那一組編的資料（改過的那一組、刪掉的那兩筆）
  const widths = {};
  for (const [w, hh] of [[1728, 1000], [1280, 900], [390, 844]]) {
    await L.size(w, hh); await steady(L, w);
    widths[w] = await L.ev(async () => { await __stats({ tab: 'best' }); const out = { over: __t.overflow(), row: __tabsRow(), b: __best() };
      out.cols = getComputedStyle(document.querySelector('.rsplit')).gridTemplateColumns.split(' ').length;
      out.clip = [...document.querySelectorAll('.rbest-row, .rbest-row > *, .rbest-h')].filter(e => e.scrollWidth > e.clientWidth + 1).length;
      const p = document.querySelector('.rsplit > .rpanel').getBoundingClientRect(), l = document.querySelector('.rbest').getBoundingClientRect(); out.panelBelow = p.top >= l.bottom - 1; out.panelRight = p.left >= l.right - 1;
      const rows = [...document.querySelectorAll('.rbest-row')]; out.minH = Math.round(Math.min(...rows.map(r => r.getBoundingClientRect().height)));
      const g0 = __geom(); await __row('s:bx-squat'); const y1 = scrollY; await __row('a:running:longestDistance'); window.scrollTo(0, 0); await __calm(); out.still = __geom() === g0;
      await __stats({ tab: 'today', day: [...S.logs.values()].find(l => l.id === 'bx-l3').date }); out.dayOver = __t.overflow(); out.star = __day().balls.filter(x => x.star).map(x => [x.name, x.dw, x.sIn]); out.dayRow = __tabsRow();
      await __stats({ tab: 'best' }); return out; });
    await L.ev(async () => { window.scrollTo(0, 0); await __calm(); });
    if (w !== 1728) { const s = await L.ev(() => [document.documentElement.clientWidth, Math.max(document.documentElement.scrollHeight, innerHeight)]);
      const r = await L.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: s[0], height: w === 390 ? s[1] : Math.min(s[1], 1400), scale: 1 } }); fs.writeFileSync(path.join(OUT, `bests-${w}.png`), Buffer.from(r.result.data, 'base64')); }
  }
  await L.size(1728, 1000); await steady(L, 1728);
  const W = widths;
  check('B10 no sideways overflow at 1728, 1280 and 390, on 最佳 and on the daily page with a star', [1728, 1280, 390].every(w => W[w].over <= 0 && W[w].dayOver <= 0 && W[w].clip === 0), Object.fromEntries(Object.entries(W).map(([w, v]) => [w, [v.over, v.dayOver, v.clip]])));
  check('B10b at 1280 the five time tabs still share one row (on both pages), 匯出紀錄 at the right edge (beside them, or on the next line when 動作｜肌群｜運動類型 take the room); at 390 the five fill one row', W[1280].row.rows === 1 && W[1280].row.expEdge && W[1280].row.clipped === 0 && W[1280].dayRow.rows === 1 && W[1728].row.rows === 1 && W[390].row.rows === 1 && W[390].row.perRow === 5 && W[390].row.clipped === 0, { 1728: W[1728].row, 1280: W[1280].row, 390: W[390].row });
  check('B10c two columns with the panel on the right at 1728 and 1280; at 390 one column with the panel under the list; rows stay tall enough to tap', W[1728].cols === 2 && W[1728].panelRight && W[1280].cols === 2 && W[1280].panelRight && W[390].cols === 1 && W[390].panelBelow && [1728, 1280, 390].every(w => W[w].minH >= 44), Object.fromEntries(Object.entries(W).map(([w, v]) => [w, [v.cols, v.panelRight, v.panelBelow, v.minH]])));
  check('B10d at every width picking rows leaves the layout as it was, and the star stays inside its ball', [1728, 1280, 390].every(w => W[w].still && W[w].star.length === 2 && W[w].star.every(x => x[2] && x[1] === (w === 390 ? W[390].star[0][1] : 76))), Object.fromEntries(Object.entries(W).map(([w, v]) => [w, [v.still, v.star]])));
  const kept = await L.ev(async () => { await __stats({ tab: 'best' }); window.scrollTo(0, 0); const rows = [...document.querySelectorAll('.rbest-row')], last = rows[rows.length - 1]; last.scrollIntoView({ block: 'center' }); await __calm(); const y0 = scrollY, t0 = Math.round(last.getBoundingClientRect().top); last.click(); await __calm();
    return { y0, y1: scrollY, t1: Math.round(last.getBoundingClientRect().top), t0, sel: last.classList.contains('sel') }; });
  check('B10e picking a row far down the list does not scroll the page or move the row under the pointer (wide screen)', kept.sel && kept.y1 === kept.y0 && kept.t1 === kept.t0, kept);

  // ---------- B11 看別人的（教練看學生）：看得到、只能看 ----------
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  await A.ev(async () => { await __t.go('#/rooms'); await __t.until(() => __t.find('＋ 開一個教室')); await __t.click('＋ 開一個教室'); const md = __t.modal(); md.querySelector('input.input').value = '週六班'; await __t.click('建立', md);
    await __t.until(() => __t.lastToast() === '已開了「週六班」' && (document.querySelector('#main h1') || {}).textContent === '週六班' && document.querySelector('#main .room-inv input'), 10000);   // 開好就進到那個教室
    const r = document.querySelector('#main'); r.querySelector('.room-inv input').value = 'bao@example.com'; await __t.click('邀請', r);
    await __t.until(() => __t.lastToast() === '已邀請 bao@example.com', 10000); });
  await B.ev(() => __signIn('b1', 'bao@example.com', '阿寶'));
  await B.ev(async () => { await __rooms(); await __t.until(() => __t.find('加入', document.querySelector('.room-invs') || undefined), 10000); await __t.click('加入', document.querySelector('.room-invs'));
    await __t.until(() => __t.lastToast() === '已加入「週六班」', 10000); });
  await B.ev(async (d) => { await __seed(d); await __sync(); }, { exercises: EXS.slice(0, 3), logs: LOGS.slice(0, 3).map(l => ({ ...l, items: l.items.filter(i => ['bx-squat', 'bx-march', 'bx-plank'].includes(i.exerciseId)) })), activities: [ACTS[0], ACTS[3]] });
  const bUid = (await (await be.as('b1', 'bao@example.com', '阿寶')).call('GET', '/api/me')).json.user.uid;
  const stored = { logs: (await admin(`users/${bUid}/logs`)).length, acts: (await admin(`users/${bUid}/activities`)).length };
  const peek = await A.ev(async uid => { cloud.cache.clear(); await __rooms(); await __t.until(() => cloud.people.some(p => p.uid === uid), 10000);
    await openPerson(uid); await __t.until(() => document.querySelector('.rtop'), 10000); await __stats({ tab: 'best', who: uid }); const out = { who: [...document.querySelectorAll('.rtop .rwho-s option:checked')].map(b => b.textContent).join(), ds: DS !== S, mine: S.logs.size + S.activities.size, b: __best(), exp: getComputedStyle(document.querySelector('.rtop .rexp-b')).visibility };
    await __row('s:bx-squat'); out.squat = __panel(); await __t.click('到每日看這一天', document.querySelector('.rsplit > .rpanel')); await __calm(); out.day = __day(); out.dayLinks = [...document.querySelectorAll('.rmain > .rlinks > *')].map(x => x.textContent);
    await __stats({ tab: 'best', who: uid }); await __row('a:cycling:longestDistance'); out.ride = __panel(); return out; }, bUid);
  const pk = Object.fromEntries(peek.b.groups.flatMap(g => g.rows.map(r => [r.k, r.text])));
  check('B11 the coach looking at the student sees the student\'s bests (the coach has no records of their own)', stored.logs === 3 && stored.acts === 2 && peek.who === '阿寶' && peek.ds && peek.mine === 0 && peek.b.on === '最佳' && same(peek.b.groups.map(g => g.key), ['running', 'cycling', 'strength-sets']) && pk['s:bx-squat'] === '7.5 公斤 × 8 下' && pk['a:cycling:longestDistance'] === '25.3 公里' && peek.b.title === `${Object.keys(pk).length} 項個人最佳`, { stored, who: peek.who, groups: peek.b.groups.map(g => g.key), pk, title: peek.b.title });
  check('B11b …read-only: no link into the coach\'s own exercise pages, no delete, and 匯出紀錄 hidden in place', same(peek.squat.links, ['到每日看這一天']) && same(peek.squat.hrefs, []) && same(peek.ride.links, ['到每日看這一天']) && !peek.ride.btns.includes('刪除') && peek.exp === 'hidden' && peek.squat.sets.filter(s => s.star).length === 1, { squat: peek.squat.links, hrefs: peek.squat.hrefs, ride: peek.ride.btns, exp: peek.exp });
  check('B11c from there the student\'s day opens with the starred ball selected and its line in the panel; nothing to edit', peek.day.date === D(6) && peek.day.balls.find(x => x.sel).name === '椅子深蹲' && peek.day.balls.find(x => x.sel).star && peek.day.panel.best === '個人最佳：7.5 公斤 × 8 下' && !peek.dayLinks.some(x => /^修改/.test(x)), { day: peek.day.balls.map(x => [x.name, x.sel, x.star]), best: peek.day.panel.best, links: peek.dayLinks });
  const back = await A.ev(async () => { await openPerson(cloud.user.uid); await __stats({ tab: 'best' }); return { ds: DS === S, empty: (document.querySelector('#main .empty h2') || {}).textContent || null }; });
  check('B11d back on the coach\'s own records the page is theirs again (empty)', back.ds && back.empty === '還沒有訓練紀錄', back);

  // ---------- B13 同義詞表同一列的動作一起比 ----------
  const SQ = [ex('bx-sq1', '深蹲', ['大腿前側']), ex('bx-sq2', '背蹲舉', ['大腿前側'])];
  const SQL = [log('bx-q1', D(9), '腿', [{ ...item('bx-squat', [rep(5, 60)]), exerciseId: 'bx-sq1', name: '深蹲' }]), log('bx-q2', D(7), '腿', [{ ...item('bx-squat', [rep(3, 75)]), exerciseId: 'bx-sq2', name: '背蹲舉' }]), log('bx-q3', D(5), '腿', [{ ...item('bx-squat', [rep(6, 70)]), exerciseId: 'bx-sq1', name: '深蹲' }])];
  await E.ev(async (d) => { await __seed(d); }, { exercises: SQ, logs: SQL });
  const mg = await E.ev(async () => { await __stats({ tab: 'best' }); const b = __best(), rows = b.groups.find(g => g.key === 'strength-sets').rows; await __row(rows.find(r => r.label === '深蹲').k);
    return { rows: rows.map(r => [r.label, r.text]), chips: [...document.querySelectorAll('.rsplit > .rpanel .rbest-names .chip')].map(c => c.textContent), panel: __panel() }; });
  check('B13 深蹲 and 背蹲舉 sit in one row of the synonym table, so 背蹲舉 is counted under 深蹲 by itself: one best (75 kg × 3 from 背蹲舉) under 深蹲, no list of names (it is one exercise), and the set with the star',
    same(mg.rows.filter(r => /蹲/.test(r[0])), [['深蹲', '75 公斤 × 3 下']]) && same(mg.chips, []) && mg.panel.sets.some(x => x.star && x.t.includes('3 下')), mg);

  // ---------- B14 自訂的最佳：新增（5 下最重、一次總量）、算出來跟 bests.mjs 一樣、存在 kv 的 bests、刪掉 ----------
  const cu = await E.ev(async () => {
    await __stats({ tab: 'best' });
    const g0 = __best().custom, add = async (ex, m, n) => {
      document.querySelector('.rbest-g[data-group="custom"] .rbest-add').click(); await __t.until(() => __t.modal());
      const md = __t.modal(), sel = md.querySelector('select'); sel.value = [...sel.options].find(o => o.textContent === ex).value; sel.dispatchEvent(new Event('change'));
      [...md.querySelectorAll('.cb-seg button')].find(b => b.textContent === m).click();
      const inp = md.querySelector('.cb-num input'), boxHidden = inp.closest('.field').hidden; if (n != null) inp.value = n;
      const btns = [...md.querySelectorAll('.modal-foot .btn')].map(b => Math.round(b.getBoundingClientRect().width));
      md.querySelector('.modal-foot .btn-primary').click(); await __t.until(() => !__t.modal()); await __calm(); return { boxHidden, btns };
    };
    const bad = await (async () => { document.querySelector('.rbest-g[data-group="custom"] .rbest-add').click(); await __t.until(() => __t.modal()); const md = __t.modal(); md.querySelector('.cb-num input').value = '0'; const n = window.__toasts.length;
      md.querySelector('.modal-foot .btn-primary').click(); await __t.frames(2); const r = { still: !!__t.modal(), toast: window.__toasts.length > n }; __t.modal().querySelector('.modal-foot .btn-line').click(); await __t.until(() => !__t.modal()); return r; })();
    const a1 = await add('深蹲', '幾下最重', '5'), a2 = await add('深蹲', '一次總量', null);
    const b = __best(), cg = b.custom, kv = await DB.get('kv', 'bests');
    const subs = [...document.querySelectorAll('.rbest-g[data-group="custom"] .rbest-sub')].map(x => x.textContent);
    await __row(cg.rows[0].k); const p1 = __panel();
    await __t.click('刪除這一項', document.querySelector('.rsplit > .rpanel')); await __calm();
    const after = __best().custom.rows.length, kv2 = await DB.get('kv', 'bests');
    return { g0, bad, a1, a2, rows: cg.rows.map(r => [r.label, r.text]), subs, kv, p1, after, kv2 };
  });
  const wantC = BM.bestsOf({ logs: SQL, exercises: SQ, groupOf: id => ({ 'bx-sq1': 'k', 'bx-sq2': 'k' })[id] || null, custom: cu.kv }).custom;
  check('B14 the custom group sits first with an Add button; a bad number is refused with a message; 深蹲 heaviest for 5 reps and volume are added (the number field hides for volume), worked out like bests.mjs, kept in kv bests; the panel shows the set with the star; deleting one removes it from the list and from kv; the two dialog buttons are the same width',
    cu.g0.first && cu.g0.add === '新增' && cu.g0.rows.length === 0 && cu.bad.still && cu.bad.toast && !cu.a1.boxHidden && cu.a2.boxHidden && cu.a1.btns[0] === cu.a1.btns[1]
    && same(cu.rows, [['深蹲', '70 公斤 × 6 下'], ['深蹲', '420 公斤']]) && same(cu.subs, ['5 下最重', '一次總量最多']) && same(cu.kv.items.map(x => [x.m, x.ex, x.n]), [['weightFor', 'bx-sq1', 5], ['volume', 'bx-sq1', undefined]])
    && wantC[0].text === '70 公斤 × 6 下' && wantC[1].value === 420 && cu.p1.sets.some(x => x.star && x.t.includes('6 下')) && cu.after === 1 && cu.kv2.items.length === 1 && cu.kv2.items[0].m === 'volume', cu);

  // ---------- 收尾 ----------
  const errs = { L: L.errs, E: E.errs, A: A.errs, B: B.errs };
  check('B12 no errors on any of the pages during all of this', Object.values(errs).every(e => e.length === 0), errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [L, E, A, B]) await p.close();
  for (const s of [srvL, srvE, srvA, srvB]) await s.close();
  await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

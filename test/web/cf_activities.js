// 其他運動（跑步、單車、游泳、划船、走路…）在網頁上：同步、每日／這一週／這個月、右邊那一欄、刪除、看別人的、備份、舊資料庫升級、三種寬度。
// 後端是專案的 server/dev.mjs（資料庫是這一次新開的暫存檔）；帳號和運動紀錄都是編的，只連 127.0.0.1。
// 課表是 test/web/fixtures/課表 的假課表；以前做過的四次訓練（DONE_INBOX）假課表裡沒有的話，用這裡編的（從今天往前數的日子）。
// 瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。紀錄是照 cli/lib/activity-format.mjs 檢查、整理之後，用跟指令列工具一樣的寫法寫進後端的。
//   node test/web/cf_activities.js      CF_PORT=後端的埠（預設 9710）  SITE_DIR、DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它們）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs'), vm = require('vm'), { pathToFileURL } = require('url');
const { open, sleep } = require('./lib/cdp.js'); const { backend, front, HELP, ROOT } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_activities');
const PORT = +(process.env.CF_PORT || 9710), SITE = SITE_DIR, DEPLOY = DEPLOY_DIR;
/* 以前做過、沒有在網頁上記的四次訓練（都是陪練）：假課表裡有 DONE_INBOX 就用它的，沒有的話從今天往前數 24、17、12、3 天 */
const FIX = (() => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(SITE, '課表', '自動匯入.js'), 'utf8'), { window: w }); return w; })();
const PLANS = FIX.PLAN_INBOX.slice().sort((a, b) => a.weekOf.localeCompare(b.weekOf));
const ymdN = n => { const x = new Date(); x.setDate(x.getDate() - n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const DONE = [[0, 24], [1, 17], [1, 12], [2, 3]].map(([i, n]) => ({ title: PLANS[i].title, weekOf: PLANS[i].weekOf, session: '陪練', date: ymdN(n) }));
const DONE_JS = FIX.DONE_INBOX ? '' : `window.DONE_INBOX = ${JSON.stringify(DONE)};`;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
/* 整頁的截圖（不只看得到的那一塊） */
const full = async (p, file) => { const s = await p.ev(async () => { window.scrollTo(0, 0); await __calm(); return [document.documentElement.clientWidth, Math.max(document.documentElement.scrollHeight, innerHeight)]; });
  const r = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: s[0], height: s[1], scale: 1 } }); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); };
/* 把其他運動的那幾顆球捲到看得到的地方再截圖 */
const shotActs = async (p, file) => { await p.ev(async () => { const b = document.querySelector('.ract-it.sel') || document.querySelector('.ract-it'); if (b) b.scrollIntoView({ block: 'center' }); await __calm(); }); await p.shot(file); };
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false } }); window.SpeechSynthesisUtterance = function () {}; } catch (e) {}`;
/* 換了視窗大小之後：等網頁真的是那個寬度，而且版面連續兩個畫面都沒變（resize 之後的 fitPanels、重畫都做完了），最多等 2 秒 */
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, (document.querySelector('#main') || document.body).getBoundingClientRect().height].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);
const PRE = `(() => { ${NO_VOICE} })();`, PRE_A = `(() => { ${NO_VOICE} ${DONE_JS} })();`;
/* 只在自己裝置上用的那一頁：用瀏覽器的沙箱資料夾（OPFS）頂替「選擇資料夾」選到的資料夾 */
const PRE_L = `(() => { ${NO_VOICE} ${DONE_JS} if (location.protocol === 'http:') window.showDirectoryPicker = async () => (await navigator.storage.getDirectory()).getDirectoryHandle('ACT', { create: true }); })();`;

/* 網頁裡用的小工具 */
const TOOLS = () => {
  const txt = e => e ? e.textContent.trim() : null;
  /* 到紀錄頁的某一個畫面。week、month 給那一週、那個月裡的任何一天 */
  window.__stats = async (patch = {}) => {
    const p = { tab: 'today', unit: 'ex', last: 'today', sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, jump: false, pick: 0, day: null, ...patch };
    if (typeof p.week === 'string') p.week = mondayOf(parseYmd(p.week));
    if (typeof p.month === 'string') { const d = parseYmd(p.month); p.month = new Date(d.getFullYear(), d.getMonth(), 1); }
    Object.assign(statsState, p);
    const old = document.querySelector('#main > *');
    if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh();
    await __t.until(() => document.querySelector('#main > *') !== old);   // 換網址的話，等 hashchange 把畫面換掉
    await __calm();
  };
  /* 等網頁畫好（不是固定等幾百毫秒）：紀錄頁點下去是當場重畫，再等兩個畫面讓版面算好；窄螢幕選了東西會平順地捲到右邊那一欄，等捲動停下來 */
  window.__calm = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  /* 刪除：按「刪除」等確認的視窗出來，按確認之後等「紀錄已刪除」的提示（刪完當場重畫） */
  window.__del = async root => { await __t.click('刪除', root); await __t.until(() => __t.modal()); const n = window.__toasts.length; await __t.click('刪除', __t.modal()); await __t.until(() => window.__toasts.length > n && !__t.modal()); await __calm(); };
  /* 從別的頁面到教室：教室那一頁一畫出來就會去讀一次教室和人（peopleAt 歸零就是叫它重讀），等讀好、重畫完 */
  window.__rooms = async () => { const old = document.querySelector('#main > *'); if (location.hash !== '#/settings') { location.hash = '#/settings'; await __t.until(() => document.querySelector('#main > *') !== old); }
    cloud.peopleAt = 0; const t0 = Date.now(); location.hash = '#/rooms'; await __t.until(() => cloud.peopleAt >= t0); await __t.until(() => !cloud.busy && cloud.loaded && document.querySelector('#main .room, #main .room-invs'), 10000); await __calm(); };
  window.__panel = () => {
    const p = document.querySelector('.rsplit > .rpanel'); if (!p) return null;
    return { h2: txt(p.querySelector('h2')), sub: txt(p.querySelector('.rpanel-top p')), eye: txt(p.querySelector('.rbig-eye')), back: txt(p.querySelector('.ract-back')),
      rows: [...p.querySelectorAll('.ract-row')].map(r => [txt(r.querySelector('span')), txt(r.querySelector('b'))]), note: txt(p.querySelector('.note-box')),
      btns: [...p.querySelectorAll('button, a.btn')].map(txt), secs: [...p.querySelectorAll('.rsec > h3')].map(txt),
      items: [...p.querySelectorAll('.rpitem')].map(i => ({ tag: i.tagName, act: i.dataset.act || null, name: txt(i.querySelector('b')), line: txt(i.querySelector('div > span')), dot: (i.querySelector('.rpdot') || {}).className, d: i.querySelector('.rpdot svg path') ? i.querySelector('.rpdot svg path').getAttribute('d') : null })),
      label: p.getAttribute('aria-label') };
  };
  window.__day = () => ({ title: txt(document.querySelector('.rbig h1')), sub: (document.querySelector('.rbig-sub') || { textContent: '' }).textContent,
    balls: [...document.querySelectorAll('.rdone-it')].map(b => ({ act: b.dataset.act || null, mine: b.classList.contains('ract-it'), name: txt(b.querySelector('b')), line: txt(b.querySelector('span')), d: b.querySelector('svg path').getAttribute('d'), sel: b.classList.contains('sel'),
      dot: b.querySelector('.rdot').className, w: Math.round(b.getBoundingClientRect().width), dw: Math.round(b.querySelector('.rdot').getBoundingClientRect().width), bg: getComputedStyle(b.querySelector('.rdot')).backgroundColor, label: b.getAttribute('aria-label') })),
    links: [...document.querySelectorAll('.rmain > .rlinks > *')].map(txt), panel: window.__panel(), empty: txt(document.querySelector('#main .empty h2')), tabs: [...document.querySelectorAll('.rtab')].map(txt).join('|') });
  /* 畫面上每一塊在哪裡（整頁的座標）：選來選去之後要一模一樣 */
  window.__geom = (noPanelH) => { window.scrollTo({ top: 0, behavior: 'instant' }); const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; };
    const pr = r(document.querySelector('.rsplit > .rpanel')); if (pr && noPanelH) pr[3] = 0;
    return JSON.stringify({ tabs: r(document.querySelector('.rtabs')), box: r(document.querySelector('.rday-box')), big: r(document.querySelector('.rbig')), balls: [...document.querySelectorAll('.rdone-it')].map(r), nav: r(document.querySelector('.rnav')), links: r(document.querySelector('.rmain > .rlinks')), panel: pr }); };
  window.__ball = async i => { document.querySelectorAll('.rdone-it')[i].click(); await __calm(); };
  window.__week = () => ({ title: txt(document.querySelector('.rbig h1')), sub: (document.querySelector('.rbig-sub') || { textContent: '' }).textContent, eye: txt(document.querySelector('.rbig-eye')),
    dots: [...document.querySelectorAll('.rweek-d')].map(x => { const d = x.querySelector('.rwdot'); return { did: d.classList.contains('did'), sel: d.classList.contains('sel'), btn: d.tagName === 'BUTTON' }; }),
    links: [...document.querySelectorAll('.rmain > .rlinks > *')].map(txt), panel: window.__panel() });
  window.__month = () => ({ title: txt(document.querySelector('.rbig h1')), sub: (document.querySelector('.rbig-sub') || { textContent: '' }).textContent,
    days: Object.fromEntries([...document.querySelectorAll('.rcal-d')].map(x => [txt(x), { btn: x.tagName === 'BUTTON', sel: x.classList.contains('sel') }])), panel: window.__panel() });
  /* 有運動的日子（做了課表的，或有其他運動的），照這台裝置上的資料算 */
  window.__days = () => [...new Set([...[...S.logs.values()].filter(logHasWork).map(l => l.date), ...[...S.activities.values()].map(a => a.date)])].sort();
  window.__sync = async () => { await cloudSync(); await window.__settle(); };
  window.__local = async () => ({ mem: [...S.activities.keys()].sort(), db: (await DB.all('activities')).map(a => a.id).sort(), ver: _db.version, stores: [..._db.objectStoreNames].sort().join(',') });
};

(async () => {
  const AF = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'activity-format.mjs')).href);
  const { docId } = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'store.mjs')).href);
  const be = await backend(PORT), admin = be.admin;
  const srvA = await front(SITE, be.url), srvB = await front(DEPLOY, be.url), srvA2 = await front(DEPLOY, be.url), srvL = await front(SITE, null);
  const A = await open(srvA.url + '/' + encodeURIComponent('運動筆記.html'), 'actA', { pre: PRE_A });   // 小安：這台裝置本來就有課表和訓練紀錄
  const B = await open(srvB.url + '/', 'actB', { pre: PRE, plans: 0 });                              // 阿寶：學生，只有其他運動
  const A2 = await open(srvA2.url + '/', 'actA2', { pre: PRE, plans: 0 });                           // 小安的另一台裝置，一開始是空的
  for (const p of [A, B, A2]) { await p.ev(HELP); await p.ev(TOOLS); await p.ev(() => __settle()); }
  const TODAY = await A.ev(() => ymd());
  const add = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const dayNo = d => String(+d.slice(8)), wdIdx = d => { const [y, m, dd] = d.split('-').map(Number); return (new Date(y, m - 1, dd).getDay() + 6) % 7; };

  /* 用某個人的身分直接寫進後端，寫法跟指令列工具一樣（activityAdd／activityRemove 做的那幾步） */
  const person = async (sub, email, name) => { const api = await be.as(sub, email, name); const me = await api.call('GET', '/api/me'); return { api, uid: me.json.user.uid }; };
  const seed = async (who, list) => {
    const v = AF.validateActivities(list, { today: TODAY }); if (v.errors.length) throw new Error('編的紀錄沒有過檢查：\n' + v.errors.join('\n'));
    const existing = (await admin(`users/${who.uid}/activities`)).map(d => JSON.parse(d.data.d));
    const w = AF.activityWrites(v.activities, existing, new Date());
    const r = await who.api.commit(w.records.flatMap(a => [{ set: `users/${who.uid}/activities/${docId(a.id)}`, data: { id: a.id, d: JSON.stringify(a), _u: Date.now(), _s: { $serverTime: true } } }, { delete: `users/${who.uid}/gone/activities_${docId(a.id)}` }]));
    if (r.status !== 200) throw new Error('寫不進後端：' + r.status + ' ' + JSON.stringify(r.json));
    return w.records;
  };
  const removeElsewhere = async (who, id) => { const r = await who.api.commit([{ delete: `users/${who.uid}/activities/${docId(id)}` }, { set: `users/${who.uid}/gone/activities_${docId(id)}`, data: { st: 'activities', id, _u: Date.now(), _s: { $serverTime: true } } }]); if (r.status !== 200) throw new Error('刪不掉：' + r.status + ' ' + JSON.stringify(r.json)); };
  const act = (date, hhmm, type, title, sec, extra) => ({ type, date, startedAt: `${date}T${hhmm}:00`, ...(title ? { title } : {}), durationSec: sec, ...(extra || {}) });
  /* 每一種運動一筆：[種類, 名稱, 幾秒, 其他數字, 球下面那一行, 算出來的那一列] */
  const TYPES = [
    ['running', '晨跑', 2110, { distanceM: 5010, elevGainM: 42, elevLossM: 40, avgCadence: 168, steps: 5900, avgHr: 142, maxHr: 165, calories: 320, aerobicTE: 3.2, trainingLoad: 85, rpe: 6, note: '後半段比較喘', source: 'garmin', sourceId: '9000001' }, '5.01 公里', ['配速', '7:01／公里']],
    ['cycling', '河濱騎車', 3600, { distanceM: 25300, elevGainM: 120, avgCadence: 82, avgPowerW: 145, avgHr: 128, calories: 610, source: 'strava', sourceId: 's77' }, '25.3 公里', ['時速', '25.3 公里／小時']],
    ['swimming', '', 1200, { distanceM: 800, poolLengthM: 25, lengths: 32, strokes: 540, avgStrokeRate: 27, avgSwolf: 38, calories: 260 }, '800 公尺', ['配速', '2:30／100 公尺']],
    ['rowing', '划船機', 1500, { distanceM: 6000, strokes: 600, avgStrokeRate: 24, avgPowerW: 150 }, '6 公里', ['配速', '2:05／500 公尺']],
    ['walking', '晚飯後散步', 1800, { distanceM: 2400, steps: 3300 }, '2.4 公里', ['配速', '12:30／公里']],
    ['hiking', '象山', 9000, { distanceM: 7500, elevGainM: 520, elevLossM: 515 }, '7.5 公里', ['配速', '20:00／公里']],
    ['strength', '健身房', 2700, { calories: 210 }, '45 分鐘', null],
    ['cardio', '飛輪課', 1500, { avgHr: 150 }, '25 分鐘', null],
    ['yoga', '', 3000, { feel: 4 }, '50 分鐘', null],
    ['other', '羽球', 4200, {}, '1 小時 10 分', null],
  ];

  // ---------- T0 還沒登入：多了一個放其他運動的地方，是空的 ----------
  let loc = await A.ev(() => __local());
  let line = await A.ev(async () => { await __t.go('#/settings'); return [...document.querySelectorAll('#main p')].map(p => p.textContent).find(t => t.startsWith('目前有：')); });
  check('T0 a device that already had plans and records opens with an empty "activities" store next to them; settings count it', loc.ver === 2 && /(^|,)activities(,|$)/.test(loc.stores) && loc.mem.length === 0 && loc.db.length === 0 && /訓練紀錄 \d+ 筆、其他運動 0 筆、影片/.test(line), { loc, line });
  const logDates = await A.ev(() => [...new Set([...S.logs.values()].filter(logHasWork).map(l => l.date))].sort());
  const past = logDates.filter(d => d < TODAY), D_BOTH = past[past.length - 1], D_LOG = past[past.length - 2];
  const isFree = d => !logDates.includes(d);
  let D_ACT = null, D_NONE = null, D_TYPES = null;
  for (let i = 1; i < 40 && !D_ACT; i++) if (isFree(add(TODAY, -i)) && isFree(add(TODAY, -i - 1))) { D_ACT = add(TODAY, -i); D_NONE = add(TODAY, -i - 1); }   // 連著的兩天都沒有訓練紀錄：後面那天放一筆運動，前面那天什麼都沒有
  for (let i = 1; i < 60 && !D_TYPES; i++) { const d = add(TODAY, -i); if (isFree(d) && d !== D_ACT && d !== D_NONE) D_TYPES = d; }
  if (!D_BOTH || !D_LOG || !D_NONE || logDates.includes(TODAY)) throw new Error('這台裝置上的訓練紀錄跟預期的不一樣：' + JSON.stringify({ logDates, TODAY }));
  const before = await A.ev(async d => { await __stats({ day: d }); return __day(); }, D_BOTH);

  // ---------- T1 登入之後，別的地方記的運動在下一次同步進來 ----------
  await A.ev(() => __signIn('a1', 'an@example.com', '小安'));
  const an = await person('a1', 'an@example.com', '小安');
  const mine = [
    act(D_BOTH, '06:30', ...TYPES[0].slice(0, 4)), act(D_BOTH, '12:00', ...TYPES[2].slice(0, 4)), act(D_BOTH, '17:00', ...TYPES[1].slice(0, 4)),
    act(D_ACT, '19:30', ...TYPES[4].slice(0, 4)),
    ...TYPES.map((t, i) => act(D_TYPES, `${String(6 + i).padStart(2, '0')}:15`, t[0], t[1], t[2], { ...t[3], ...(t[3].sourceId ? { sourceId: t[3].sourceId + 'b' } : {}) })),
  ];
  const recs = await seed(an, mine);
  const idOf = (date, type) => recs.find(r => r.date === date && r.type === type).id;
  let srv = await admin(`users/${an.uid}/activities`);
  check('T1a the fabricated records pass the shared format check and are stored one document each, like the command-line tool writes them', recs.length === 14 && srv.length === 14 && srv.every(d => d.data.id === JSON.parse(d.data.d).id && typeof d.data._u === 'number') && idOf(D_BOTH, 'running') === 'garmin-9000001', { n: srv.length, ids: recs.map(r => r.id) });
  await A.ev(() => __sync());
  loc = await A.ev(() => __local());
  check('T1b recorded elsewhere while the page is open: all of them arrive at the next sync and are kept on this device', loc.mem.length === 14 && same(loc.mem, loc.db) && same(loc.mem, recs.map(r => r.id).sort()) && await A.ev(() => cloud.dirty.size) === 0, loc);
  const prof = (await admin(`users/${an.uid}`))[0].data.days || [];
  check('T1c my summary for the classroom cards now lists the days with only other exercise too', prof.includes(D_ACT) && prof.includes(D_TYPES) && prof.includes(D_BOTH) && prof.includes(D_LOG) && !prof.includes(D_NONE), prof);
  await A2.ev(() => __signIn('a1', 'an@example.com', '小安'));
  let loc2 = await A2.ev(() => __local());
  check('T1d signing in on an empty second device brings every record down with the plans and training records', loc2.mem.length === 14 && same(loc2.mem, loc2.db) && await A2.ev(() => S.plans.size) === await A.ev(() => S.plans.size) && await A2.ev(() => S.logs.size) === await A.ev(() => S.logs.size), loc2);

  // ---------- T2 每日：兩種都有的那一天 ----------
  await A.size(1728, 1000);
  let day = await A.ev(async d => { await __stats({ day: d }); return __day(); }, D_BOTH);
  const nEx = before.balls.length, exBalls = day.balls.slice(0, nEx), acBalls = day.balls.slice(nEx);
  check('T2a a day with both: the exercise balls are exactly as before, then one ball per activity in the order they were done', nEx > 0 && same(exBalls.map(b => [b.name, b.line, b.d, b.dot]), before.balls.map(b => [b.name, b.line, b.d, b.dot])) && exBalls.every(b => !b.mine && !b.act) && acBalls.map(b => b.act).join() === 'running,swimming,cycling' && acBalls.every(b => b.mine), day.balls);
  check('T2b activity balls: same size and grid as the exercise balls, a different colour, the title (or the type\'s name) and the distance underneath', acBalls.every(b => b.w === exBalls[0].w && b.dw === exBalls[0].dw && b.bg !== exBalls[0].bg && b.dot === 'rdot ract') && same(acBalls.map(b => [b.name, b.line]), [['晨跑', '5.01 公里'], ['游泳', '800 公尺'], ['河濱騎車', '25.3 公里']]) && acBalls[1].label === '游泳：游泳，800 公尺', acBalls);
  check('T2c the headline says the day had exercise and the line under it adds the activities after the exercises', day.title === '這一天有運動' && day.title === before.title && day.sub === before.sub + '；跑步 5.01 公里、游泳 800 公尺、單車 25.3 公里', { title: day.title, sub: day.sub, was: before.sub });
  const g0 = await A.ev(() => __geom());
  await full(A, path.join(OUT, 'act-day-1728.png'));
  await A.ev(i => __ball(i), nEx);
  let pn = await A.ev(() => __panel()), g1 = await A.ev(() => __geom());
  const RUN_ROWS = [['時間', '35 分 10 秒'], ['距離', '5.01 公里'], ['配速', '7:01／公里'], ['平均心率', '142 下／分'], ['最大心率', '165 下／分'], ['卡路里', '320 大卡'], ['爬升', '42 公尺'], ['下降', '40 公尺'], ['步頻', '168 步／分'], ['步數', '5900 步'], ['有氧訓練效果', '3.2／5'], ['訓練負荷', '85'], ['自覺強度', '6／10'], ['來源', 'Garmin']];
  check('T2d choosing the run fills the right panel: title, type and start time, then every figure the record has in order, the note, where it came from and a delete button', pn.h2 === '晨跑' && pn.sub === '跑步・06:30' && same(pn.rows, RUN_ROWS) && pn.note === '後半段比較喘' && same(pn.secs, ['筆記']) && same(pn.btns, ['刪除']) && pn.label === '晨跑的紀錄', pn);
  check('T2e nothing moves when an activity is chosen: tabs, date row, headline, every ball and the panel (same fixed height) stay where they were', g0 === g1 && JSON.parse(g1).panel[3] > 300, { g0, g1 });
  await shotActs(A, path.join(OUT, 'act-detail-run-1728.png'));
  await A.ev(i => __ball(i), nEx + 1);
  pn = await A.ev(() => __panel());
  check('T2f the swim: pace per 100 m, pool length, lengths, strokes, stroke rate and SWOLF', pn.h2 === '游泳' && pn.sub === '游泳・12:00' && same(pn.rows, [['時間', '20 分鐘'], ['距離', '800 公尺'], ['配速', '2:30／100 公尺'], ['卡路里', '260 大卡'], ['泳池長度', '25 公尺'], ['趟數', '32 趟'], ['划數', '540 下'], ['划頻', '27 下／分'], ['SWOLF', '38'], ['來源', '手動輸入']]) && pn.note === null && await A.ev(() => __geom()) === g0, pn);
  await shotActs(A, path.join(OUT, 'act-detail-swim-1728.png'));
  await A.ev(i => __ball(i), nEx + 2);
  pn = await A.ev(() => __panel());
  check('T2g the ride: speed in km/h, climb, cadence in rpm and power', pn.h2 === '河濱騎車' && pn.sub === '單車・17:00' && same(pn.rows, [['時間', '1 小時'], ['距離', '25.3 公里'], ['時速', '25.3 公里／小時'], ['平均心率', '128 下／分'], ['卡路里', '610 大卡'], ['爬升', '120 公尺'], ['踏頻', '82 轉／分'], ['功率', '145 瓦'], ['來源', 'Strava']]) && await A.ev(() => __geom()) === g0, pn);
  await shotActs(A, path.join(OUT, 'act-detail-ride-1728.png'));
  await A.ev(() => __ball(0));
  pn = await A.ev(() => __panel());
  check('T2h going back to an exercise ball shows that exercise as before, still without anything moving', pn.h2 === before.panel.h2 && same(pn.secs, before.panel.secs) && pn.rows.length === 0 && await A.ev(() => __geom()) === g0, { pn, was: before.panel });

  // ---------- T3 每日：只有其他運動、只有課表、都沒有、今天 ----------
  day = await A.ev(async d => { await __stats({ day: d }); return __day(); }, D_ACT);
  check('T3a a day with only an activity: "had exercise", the line is just the activity, one ball, its details on the right, and no "last time / next time" links', day.title === '這一天有運動' && day.sub === '走路 2.4 公里' && day.balls.length === 1 && day.balls[0].act === 'walking' && day.balls[0].sel && day.panel.h2 === '晚飯後散步' && same(day.panel.rows.slice(0, 4), [['時間', '30 分鐘'], ['距離', '2.4 公里'], ['配速', '12:30／公里'], ['步數', '3300 步']]) && !day.links.some(t => /上一次運動|下一次運動/.test(t)), day);
  day = await A.ev(async d => { await __stats({ day: d }); return __day(); }, D_LOG);
  check('T3b a day with only a workout is unchanged: exercise balls only, the usual line', day.title === '這一天有運動' && day.balls.length > 0 && day.balls.every(b => !b.mine) && /^做了 \d+ 個動作、\d+ 組/.test(day.sub) && !/；(跑步|走路)/.test(day.sub) && day.panel.rows.length === 0, day);
  day = await A.ev(async d => { await __stats({ day: d }); return __day(); }, D_NONE);
  check('T3c a day with neither: "no exercise", no balls, no panel, and links to the nearest days with exercise (which now include activity days)', day.title === '這一天沒有運動' && day.balls.length === 0 && day.panel === null && day.links.some(t => t.startsWith('上一次運動：')) && day.links.some(t => t.startsWith('下一次運動：' + `${+D_ACT.slice(5, 7)}/${+D_ACT.slice(8)}（`)), { day, D_ACT, D_NONE, D_TYPES, logDates });
  day = await A.ev(async () => { await __stats({}); return __day(); });
  check('T3d today with nothing yet still says so', day.title === '今天還沒運動' && day.balls.length === 0 && day.panel === null, day);
  await seed(an, [act(TODAY, '07:00', 'yoga', '早上的瑜伽', 1500, { rpe: 3 })]);
  await A.ev(() => __sync());
  day = await A.ev(async () => { await __stats({}); return __day(); });
  check('T3e an activity recorded today turns the headline into "exercised today"', day.title === '今天有運動' && day.sub === '瑜伽 25 分鐘' && day.balls.length === 1 && day.balls[0].act === 'yoga' && same(day.panel.rows, [['時間', '25 分鐘'], ['自覺強度', '3／10'], ['來源', '手動輸入']]) && day.panel.sub === '瑜伽・07:00', day);

  // ---------- T4 每一種運動：自己的圖示、算對的那個數字 ----------
  day = await A.ev(async d => { await __stats({ day: d }); return __day(); }, D_TYPES);
  const icons = await A.ev(() => Object.fromEntries(Object.keys(ACTIVITY_TABLE.types).map(k => [k, ICONS['act-' + k]])));
  check('T4a ten types, ten different icons (and none is the tick the exercises use)', day.balls.length === 10 && same(day.balls.map(b => b.act), TYPES.map(t => t[0])) && day.balls.every(b => b.d === icons[b.act]) && new Set(day.balls.map(b => b.d)).size === 10 && !day.balls.some(b => b.d === before.balls[0].d), day.balls.map(b => [b.act, (b.d || '').slice(0, 20)]));
  const names = await A.ev(() => Object.fromEntries(Object.entries(ACTIVITY_TABLE.types).map(([k, v]) => [k, v.label])));
  check('T4g a day with more than three activities keeps the line under the headline short: the first two and how many in all', day.title === '這一天有運動' && day.sub === '跑步 5.01 公里、單車 25.3 公里等 10 項運動', day.sub);
  check('T4b the page\'s copy of the table is the shared one: same types, labels, fields, units and derived figures', same(await A.ev(() => ACTIVITY_TABLE), JSON.parse(JSON.stringify(AF.ACTIVITY_TABLE))) && same(names, AF.TYPE_NAMES));
  check('T4c each ball is labelled with the title, or the type\'s name when there is none, and shows the distance, or the time when there is no distance', same(day.balls.map(b => [b.name, b.line]), TYPES.map(t => [t[1] || AF.TYPE_NAMES[t[0]], t[4]])), day.balls.map(b => [b.name, b.line]));
  /* 抄過來的那幾段是不是跟 cli/lib/activity-format.mjs 一個字都不差（只差 export）：以後專案的「抄過來的每一段都跟網頁一樣」那個檢查要涵蓋它的話，可以直接比 */
  const modSrc = fs.readFileSync(path.join(ROOT, 'cli', 'lib', 'activity-format.mjs'), 'utf8'), pageSrc = fs.readFileSync(path.join(SITE, '運動筆記.html'), 'utf8');
  const cutOut = (src, at, until) => { const i = src.indexOf('\n' + at); if (i < 0) return null; const j = src.indexOf(until + '\n', i); return j < 0 ? null : src.slice(i + 1, j + until.length); };
  const blocks = [['const num = ', '\nexport const ACTIVITY_TABLE = {', 'const num = '], ['export const ACTIVITY_TABLE = {', '\n};', 'const ACTIVITY_TABLE = {'], ['const round = ', ';', 'const round = '], ['export function derivedOf(', '\n}', 'function derivedOf('], ['export function durationText(', '\n}', 'function durationText('], ['export function distanceText(', '\n}', 'function distanceText(']]
    .map(([at, until, pageAt]) => { const m = cutOut(modSrc, at, until), want = m == null ? null : m.replace(/^export /, '').replace(/\nexport const ACTIVITY_TABLE = \{$/, ''), once = pageSrc.split('\n' + pageAt).length === 2; return { at: pageAt, once, same: want != null && pageSrc.includes('\n' + want + '\n') }; });
  check('T4h the copied table and functions are character-for-character the shared module\'s (apart from "export"), each starting on its own line exactly once in the page', blocks.every(b => b.once && b.same), blocks);
  const gT = await A.ev(() => __geom());
  const got = [];
  for (let i = 0; i < 10; i++) { await A.ev(n => __ball(n), i); const p = await A.ev(() => __panel()); got.push({ type: TYPES[i][0], sub: p.sub, rows: p.rows, still: await A.ev(() => __geom()) === gT }); }
  const typeRecs = TYPES.map(t => recs.find(r => r.date === D_TYPES && r.type === t[0]));
  const wantDerived = typeRecs.map(r => AF.derivedText(r));
  check('T4d the derived figure of every type matches the shared code: pace per km (run, walk, hike), km/h (ride), per 100 m (swim), per 500 m (row), none for the rest', got.every((g, i) => { const d = TYPES[i][5], row = g.rows.find(r => r[0] === '配速' || r[0] === '時速'); return d ? row && same(row, d) && `${row[0]} ${row[1]}` === wantDerived[i] : !row && wantDerived[i] === ''; }), { got: got.map(g => g.rows.find(r => r[0] === '配速' || r[0] === '時速') || null), wantDerived });
  check('T4e every type opens in the same panel with its type and time, starts with how long it took, and nothing moves', got.every((g, i) => g.still && g.sub === `${AF.TYPE_NAMES[g.type]}・${String(6 + i).padStart(2, '0')}:15` && g.rows[0][0] === '時間'), got.map(g => [g.sub, g.still, g.rows[0]]));
  check('T4f rows only show what that type keeps: the rower has strokes and power, the hike its climb and descent, yoga how it felt', same(got[3].rows.slice(3), [['功率', '150 瓦'], ['划數', '600 下'], ['划頻', '24 下／分'], ['來源', '手動輸入']]) && same(got[5].rows.slice(3, 5), [['爬升', '520 公尺'], ['下降', '515 公尺']]) && same(got[8].rows, [['時間', '50 分鐘'], ['感覺', '4／5'], ['來源', '手動輸入']]), [got[3].rows, got[5].rows, got[8].rows]);

  // ---------- T5 這一週 ----------
  const days = await A.ev(() => __days());
  const weekOf = d => add(d, -wdIdx(d)), inWeek = d => days.filter(x => x >= weekOf(d) && x <= add(weekOf(d), 6)).length;
  let wkOk = true; const wkSeen = [];
  for (const [d, want] of [[D_BOTH, true], [D_ACT, true], [D_TYPES, true], [D_LOG, true], [D_NONE, false], [TODAY, true]]) {
    const w = await A.ev(async x => { await __stats({ tab: 'week', week: x }); return __week(); }, d);
    const dot = w.dots[wdIdx(d)], n = inWeek(d), okTitle = n ? new RegExp(`運動了 ${n} 天$`).test(w.title) : /沒有運動|還沒運動/.test(w.title);
    wkSeen.push([d, dot, w.title]); if (dot.did !== want || dot.btn !== want || !okTitle || w.dots.filter(x => x.did).length !== n) wkOk = false;
  }
  check('T5a this week: a day with an activity, a workout or both is a filled ball and counts in the headline; a day with neither is not', wkOk, wkSeen);
  let wk = await A.ev(async x => { await __stats({ tab: 'week', week: x, sub: x }); return __week(); }, D_ACT);
  const eye = d => `${+d.slice(5, 7)} 月 ${+d.slice(8)} 日`;
  check('T5b choosing an activity-only day in the week: the right panel says the day had exercise and lists the activity (with its own icon) as something to open', wk.panel.eye.startsWith(eye(D_ACT)) && wk.panel.h2 === '這一天有運動' && wk.panel.sub === '走路 2.4 公里' && same(wk.panel.items.map(i => [i.tag, i.act, i.name, i.line, i.dot]), [['BUTTON', 'walking', '晚飯後散步', '2.4 公里', 'rpdot ract']]) && wk.panel.items[0].d === icons.walking && wk.panel.btns.includes('到每日看這一天') && !wk.panel.btns.includes('修改這一天的紀錄'), wk.panel);
  const allAct = days.filter(x => x >= weekOf(D_ACT) && x <= add(weekOf(D_ACT), 6)).every(x => !logDates.includes(x));
  check('T5c the "sets per exercise this week" link is only offered when the week has a workout', wk.links.some(t => /每個動作做了幾組/.test(t)) === !allAct, { links: wk.links, allAct });
  const gw0 = await A.ev(() => __geom());
  await A.ev(async () => { window.__aside = document.querySelector('.rsplit > .rpanel'); document.querySelector('.rpanel button.rpitem').click(); await __calm(); });
  pn = await A.ev(() => __panel());
  check('T5d opening it shows the same details in the same panel (the panel itself is not replaced and nothing moves), with a button back to the day', pn.h2 === '晚飯後散步' && pn.sub === '走路・19:30' && same(pn.rows.slice(0, 3), [['時間', '30 分鐘'], ['距離', '2.4 公里'], ['配速', '12:30／公里']]) && pn.back.startsWith(eye(D_ACT)) && same(pn.btns, [pn.back, '刪除']) && await A.ev(() => window.__aside === document.querySelector('.rsplit > .rpanel')) && await A.ev(() => __geom()) === gw0, pn);
  await A.ev(async () => { document.querySelector('.ract-back').click(); await __calm(); });
  pn = await A.ev(() => __panel());
  check('T5e the back button returns to that day\'s list, again without anything moving', pn.h2 === '這一天有運動' && pn.items.length === 1 && pn.back === null && await A.ev(() => __geom()) === gw0, pn);
  wk = await A.ev(async x => { await __stats({ tab: 'week', week: x, sub: x }); return __week(); }, D_BOTH);
  const exItems = wk.panel.items.filter(i => !i.act), acItems = wk.panel.items.filter(i => i.act);
  check('T5f a day with both: the panel keeps its exercise count, adds the activities to the line, and lists them after the exercises', /^做了 \d+ 個動作$/.test(wk.panel.h2) && /；跑步 5\.01 公里、游泳 800 公尺、單車 25\.3 公里$/.test(wk.panel.sub) && exItems.length > 0 && acItems.map(i => i.act).join() === 'running,swimming,cycling' && same(wk.panel.items.slice(exItems.length), acItems) && wk.panel.btns.includes('修改這一天的紀錄'), wk.panel);
  await A.ev(async () => { const sc = document.querySelector('.rpanel-scroll'); sc.scrollTop = 1e6; await __t.frames(2); });
  await A.shot(path.join(OUT, 'act-week-both-1728.png'));
  await A.ev(async x => { await __stats({ tab: 'week', week: x, sub: x }); }, D_ACT);
  await A.shot(path.join(OUT, 'act-week-1728.png'));

  // ---------- T6 這個月 ----------
  let moOk = true; const moSeen = [];
  for (const [d, want] of [[D_BOTH, true], [D_ACT, true], [D_TYPES, true], [D_LOG, true], [D_NONE, false], [TODAY, true]]) {
    const m = await A.ev(async x => { await __stats({ tab: 'month', month: x }); return __month(); }, d);
    const n = days.filter(x => x.slice(0, 7) === d.slice(0, 7)).length, cell = m.days[dayNo(d)];
    moSeen.push([d, cell, m.title]); if (!cell || cell.btn !== want || !new RegExp(`運動了 ${n} 天$`).test(m.title) || Object.values(m.days).filter(x => x.btn).length !== n) moOk = false;
  }
  check('T6a this month: the same days are coloured and counted', moOk, moSeen);
  let mo = await A.ev(async x => { await __stats({ tab: 'month', month: x, sub: x }); const g = __geom(); document.querySelector('.rpanel button.rpitem').click(); await __calm(); return { m: __month(), still: __geom() === g }; }, D_ACT);
  check('T6b choosing the activity-only day in the month and opening its activity works the same way', mo.m.days[dayNo(D_ACT)].sel && mo.m.panel.h2 === '晚飯後散步' && mo.m.panel.back.startsWith(eye(D_ACT)) && mo.still, mo);
  await A.ev(async x => { await __stats({ tab: 'month', month: x, sub: x }); }, D_ACT);
  await A.shot(path.join(OUT, 'act-month-1728.png'));
  const other = await A.ev(async () => { const out = {}; for (const k of ['exercise', 'muscle']) { await __stats({ tab: k }); out[k] = document.querySelector('.rbody').textContent.length - document.querySelector('.rbig h1').textContent.length; } return out; });
  const otherWas = await A2.ev(async () => { for (const id of [...S.activities.keys()]) S.activities.delete(id); const out = {}; for (const k of ['exercise', 'muscle']) { await __stats({ tab: k }); out[k] = document.querySelector('.rbody').textContent.length - document.querySelector('.rbig h1').textContent.length; } await loadAll(); return out; });
  check('T6c "each exercise" and "muscles" are the same with and without activities (apart from the 肌群 title, which says 「沒有做訓練」 instead of 「沒有運動」 when there was a walk or a run)', same(other, otherWas) && other.exercise > 50 && other.muscle > 50, { other, otherWas });

  // ---------- T7 三種寬度 ----------
  const wide = {};
  for (const [w, hh] of [[1728, 1000], [1280, 900], [390, 844]]) {
    await A.size(w, hh); await steady(A, w);
    const o = {};
    o.day = await A.ev(async (d, n) => { await __stats({ day: d }); const g = __geom(true); await __ball(n); const g2 = __geom(true); return { over: __t.overflow(), still: g === g2, panelH: Math.round(document.querySelector('.rsplit > .rpanel').getBoundingClientRect().height), ballW: Math.round(document.querySelector('.ract-it').getBoundingClientRect().width), rowOk: [...document.querySelectorAll('.ract-row')].every(r => r.scrollWidth <= r.clientWidth + 1) }; }, D_BOTH, nEx);
    if (w !== 1728) { await A.ev(async (d, n) => { await __stats({ day: d, pick: n }); }, D_BOTH, nEx); await full(A, path.join(OUT, `act-day-${w}.png`)); }
    else { await A.ev(async d => { await __stats({ day: d, pick: 3 }); }, D_TYPES); await shotActs(A, path.join(OUT, 'act-types-1728.png')); }
    o.types = await A.ev(async d => { await __stats({ day: d }); await __ball(5); return { over: __t.overflow(), n: document.querySelectorAll('.ract-it').length }; }, D_TYPES);
    o.week = await A.ev(async d => { await __stats({ tab: 'week', week: d, sub: d }); const a = __t.overflow(); document.querySelector('.rpanel button.rpitem').click(); await __calm(); return { over: Math.max(a, __t.overflow()) }; }, D_BOTH);
    o.month = await A.ev(async d => { await __stats({ tab: 'month', month: d, sub: d }); const a = __t.overflow(); document.querySelector('.rpanel button.rpitem').click(); await __calm(); return { over: Math.max(a, __t.overflow()) }; }, D_BOTH);
    wide[w] = o;
  }
  check('T7a 1728, 1280 and 390 wide: no sideways overflow in daily (both kinds, and all ten types), this week and this month, with an activity open', Object.values(wide).every(o => o.day.over <= 0 && o.types.over <= 0 && o.types.n === 10 && o.week.over <= 0 && o.month.over <= 0 && o.day.rowOk), wide);
  check('T7b at every width, choosing an activity leaves everything else in place; on the two wide layouts the panel keeps its fixed height', Object.values(wide).every(o => o.day.still) && wide[1728].day.panelH > 300 && wide[1280].day.panelH > 300, wide);
  await A.size(1728, 1000); await steady(A, 1728);

  // ---------- T8 刪除 ----------
  const swimId = idOf(D_BOTH, 'swimming'), rideId = idOf(D_BOTH, 'cycling');
  let del = await A.ev(async (d, n) => { await __stats({ day: d }); await __ball(n); const g = __geom(); await __t.click('刪除', document.querySelector('.rsplit > .rpanel')); const m = __t.modal(), out = { title: m.querySelector('h2').textContent, msg: m.querySelector('.modal-msg').textContent, btns: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent).join('|') };
    await __t.click('取消', m); await __t.until(() => !__t.modal()); await __calm(); out.kept = S.activities.size; out.still = __geom() === g; return out; }, D_BOTH, nEx + 1);
  check('T8a "delete" asks first with the page\'s own dialog, naming the day and the activity; cancelling keeps it', del.title === '刪除這筆運動紀錄？' && /「游泳」的紀錄會永久刪除/.test(del.msg) && del.btns === '取消|刪除' && del.kept === 15 && del.still, del);
  del = await A.ev(async id => { const g = __geom(); await __del(document.querySelector('.rsplit > .rpanel')); const out = { has: S.activities.has(id), db: await DB.has('activities', id), toast: __t.lastToast(), day: __day(), still: __geom() === g.replace(/,\[[^\]]*\]\],"nav"/, '],"nav"') }; await __settle(); return out; }, swimId);
  srv = await admin(`users/${an.uid}/activities`);
  let gone = await admin(`users/${an.uid}/gone/activities_${docId(swimId)}`);
  check('T8b confirming removes it from this device at once: the ball is gone, the others stay, the line under the headline no longer mentions it', !del.has && !del.db && del.toast === '紀錄已刪除' && del.day.balls.filter(b => b.mine).map(b => b.act).join() === 'running,cycling' && /；跑步 5\.01 公里、單車 25\.3 公里$/.test(del.day.sub), del);
  check('T8c …and from the cloud: the document is deleted and a "gone" mark is left for the other devices', srv.length === 14 && !srv.some(d => d.data.id === swimId) && gone.length === 1 && gone[0].data.st === 'activities' && gone[0].data.id === swimId && typeof gone[0].data._u === 'number', { n: srv.length, gone });
  await A2.ev(() => __sync());
  loc2 = await A2.ev(() => __local());
  check('T8d the second device drops it at its next sync', loc2.mem.length === 14 && !loc2.mem.includes(swimId) && same(loc2.mem, loc2.db), loc2);
  await removeElsewhere(an, rideId);
  await A.ev(() => __sync());
  day = await A.ev(() => __day()); loc = await A.ev(() => __local());
  check('T8e deleted elsewhere (the command-line tool\'s way): gone here after the next sync, and the page shows the day without it', !loc.mem.includes(rideId) && same(loc.mem, loc.db) && loc.mem.length === 13 && day.balls.filter(b => b.mine).map(b => b.act).join() === 'running' && await A.ev(() => cloud.dirty.size) === 0 && (await admin(`users/${an.uid}/activities`)).length === 13, { loc, balls: day.balls.map(b => b.act) });
  /* 另一台裝置從備份把剛刪掉的那一筆放回來：傳上去、刪除的記號拿掉，這一台下次同步又有了 */
  const swimRec = recs.find(r => r.id === swimId);
  const up = await A2.ev(async rec => { const r = await applyBackup({ schema: APP.backupSchema, activities: [rec] }); await __settle(); return { r: r.activities, has: S.activities.has(rec.id), dirty: cloud.dirty.size }; }, swimRec);
  srv = await admin(`users/${an.uid}/activities`); gone = await admin(`users/${an.uid}/gone/activities_${docId(swimId)}`);
  await A.ev(() => __sync());
  check('T8g a record put back on one device (restored from a backup) is uploaded, its "gone" mark is cleared, and the other device gets it again', up.r === 1 && up.has && up.dirty === 0 && srv.length === 14 && same(JSON.parse(srv.find(d => d.data.id === swimId).data.d), swimRec) && gone.length === 0 && await A.ev(id => S.activities.has(id), swimId), { up, n: srv.length, gone });
  del = await A.ev(async (d, id) => { await __stats({ tab: 'week', week: d, sub: d }); document.querySelector('.rpanel button.rpitem').click(); await __calm(); await __del(document.querySelector('.rsplit > .rpanel')); const w = __week(); await __settle(); return { has: S.activities.has(id), w }; }, D_ACT, idOf(D_ACT, 'walking'));
  check('T8f deleting the only activity of a day from the week view: that day is no longer a day with exercise', !del.has && del.w.dots[wdIdx(D_ACT)].did === false && (await admin(`users/${an.uid}/gone`)).filter(g => g.data.st === 'activities').length === 2 && !((await admin(`users/${an.uid}`))[0].data.days || []).includes(D_ACT), del.w);

  // ---------- T9 看別人的（教練看學生）：看得到、不能刪 ----------
  await A.ev(async () => { await __t.go('#/family'); await __t.until(() => document.querySelector('#main input[type=email]')); const i = document.querySelector('#main input[type=email]'); i.value = 'bao@example.com'; await __t.click('加入');
    await __t.until(() => cloud.fam.emails.includes('bao@example.com') && document.querySelector('#main').textContent.includes('bao@example.com'), 10000);   // 存到雲端、重畫出來
    await __t.go('#/rooms'); await __t.until(() => __t.find('＋ 開一個教室')); await __t.click('＋ 開一個教室'); const md = __t.modal(); md.querySelector('input.input').value = '週六班'; await __t.click('建立', md);
    await __t.until(() => __t.lastToast() === '已開了「週六班」' && [...document.querySelectorAll('.room h2')].some(x => x.textContent === '週六班'), 10000);
    const r = [...document.querySelectorAll('.room')].find(x => x.querySelector('h2').textContent === '週六班'); r.querySelector('.room-inv input').value = 'bao@example.com'; await __t.click('邀請', r);
    await __t.until(() => __t.lastToast() === '已邀請 bao@example.com', 10000); });
  await B.ev(() => __signIn('b1', 'bao@example.com', '阿寶'));
  await B.ev(async () => { await __rooms(); await __t.until(() => __t.find('加入', document.querySelector('.room-invs') || undefined), 10000); await __t.click('加入', document.querySelector('.room-invs'));
    await __t.until(() => __t.lastToast() === '已加入「週六班」', 10000); });
  const bao = await person('b1', 'bao@example.com', '阿寶');
  let empty = await B.ev(async () => { await __stats({}); return __day(); });
  const bRecs = await seed(bao, [act(TODAY, '08:00', 'cardio', '有氧舞蹈', 2400, { avgHr: 131, calories: 280 }), act(add(TODAY, -1), '18:10', 'walking', '', 2700, { distanceM: 3100 })]);
  await B.ev(() => __sync());
  day = await B.ev(async () => { await __stats({}); return __day(); });
  check('T9a someone with no training records at all: the records page was the empty state, and with activities it is the dashboard', empty.empty === '還沒有訓練紀錄' && day.empty === null && day.tabs === '日|週|月|年|全部' && day.title === '今天有運動' && day.sub === '有氧 40 分鐘' && day.balls.length === 1 && same(day.panel.btns, ['刪除']), { empty: empty.empty, day });
  const bTabs = await B.ev(async () => { const out = {}; for (const k of ['week', 'month', 'exercise', 'muscle']) { await __stats({ tab: k }); out[k] = !!document.querySelector('.rbody').firstElementChild; } return out; });
  check('T9b every tab still draws for that person (week, month, each exercise, muscles)', Object.values(bTabs).every(Boolean) && B.errs.length === 0, { bTabs, errs: B.errs });
  const bProf = (await admin(`users/${bao.uid}`))[0].data.days || [];
  check('T9c their summary lists the activity days, so the classroom card shows them', same(bProf, [add(TODAY, -1), TODAY]), bProf);
  let peek = await A.ev(async uid => { cloud.cache.clear(); await __rooms(); await __t.until(() => cloud.people.some(p => p.uid === uid), 10000);
    await openPerson(uid); await __t.until(() => document.querySelector('.rtop'), 10000); await __stats({ who: uid }); const d = __day(); const out = { who: [...document.querySelectorAll('.rwho-b.on')].map(b => b.textContent).join(), ds: DS !== S, day: d, toast: __t.lastToast(), people: cloud.people.map(p => p.name), card: [...document.querySelectorAll('.fam-card')].length };
    await __stats({ tab: 'week', who: uid }); const w = __week(); document.querySelector('.rpanel button.rpitem').click(); await __calm(); out.week = w; out.opened = __panel(); return out; }, bao.uid);
  check('T9d the coach looking at the student sees the activities in daily and in the week, with their details', peek.who === '阿寶' && peek.ds && peek.day.title === '今天有運動' && peek.day.balls.length === 1 && peek.day.balls[0].act === 'cardio' && same(peek.day.panel.rows, [['時間', '40 分鐘'], ['平均心率', '131 下／分'], ['卡路里', '280 大卡'], ['來源', '手動輸入']]) && peek.week.dots.filter(d => d.did).length >= 1 && peek.opened.rows.length >= 2, peek);
  check('T9e …read-only: no delete button anywhere', !!peek.day.panel && !peek.day.panel.btns.includes('刪除') && !peek.opened.btns.includes('刪除') && peek.opened.btns.length === 1 && (await admin(`users/${bao.uid}/activities`)).length === bRecs.length, { day: peek.day.panel && peek.day.panel.btns, opened: peek.opened.btns });
  await A.ev(async () => { await openPerson(cloud.user.uid); await __calm(); });

  // ---------- T10 舊資料庫升級、備份、資料夾、清除（只在這台裝置上的那一頁，沒有雲端）----------
  const L = await open(srvL.url + '/' + encodeURIComponent('運動筆記.html'), 'actL', { pre: PRE_L });
  await L.ev(TOOLS);
  /* 改版之前的資料庫（版本 1，沒有 activities）：把這台裝置的資料庫照原樣搬回版本 1 的格式，再放一段影片和它的檔案。
     在同一個網站的另一頁（找不到的那一頁）做，網頁本身先離開，資料庫才不會開著 */
  const DBN = await L.ev(() => APP.dbName);
  await L.send('Page.navigate', { url: srvL.url + '/no-such-page' });
  for (let i = 0; i < 100 && !await L.ev(() => location.pathname === '/no-such-page' && document.readyState === 'complete').catch(() => false); i++) await sleep(50);   // 等那一頁開好（網頁本身已經離開、資料庫關了）
  const old = await L.ev(async name => {
    const req = r => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const done = t => new Promise((res, rej) => { t.oncomplete = res; t.onerror = () => rej(t.error); t.onabort = () => rej(t.error); });
    const cur = await req(indexedDB.open(name)), was = cur.version, keep = {};
    for (const st of [...cur.objectStoreNames]) { if (st === 'activities') continue; const o = cur.transaction(st).objectStore(st); keep[st] = { keys: await req(o.getAllKeys()), vals: await req(o.getAll()) }; }
    cur.close(); await req(indexedDB.deleteDatabase(name));
    const op = indexedDB.open(name, 1);
    op.onupgradeneeded = () => { const d = op.result; for (const n of ['exercises', 'plans', 'logs', 'videos']) d.createObjectStore(n, { keyPath: 'id' }); for (const n of ['blobs', 'kv']) d.createObjectStore(n); };
    const v1 = await req(op);
    const t = v1.transaction([...v1.objectStoreNames], 'readwrite');
    for (const [st, { keys, vals }] of Object.entries(keep)) { const o = t.objectStore(st); vals.forEach((v, i) => o.keyPath ? o.put(v) : o.put(v, keys[i])); }
    const ex = keep.exercises.vals[0];
    t.objectStore('videos').put({ id: 'vid_keep1', exerciseId: ex.id, recordedAt: new Date().toISOString(), source: 'upload', mime: 'video/webm', size: 2048, durationSec: 3, logId: null, label: '', thumb: null });
    t.objectStore('blobs').put(new Blob(['v'.repeat(2048)], { type: 'video/webm' }), 'vid_keep1');
    await done(t);
    const out = { was, ver: v1.version, stores: [...v1.objectStoreNames].sort().join(','), plans: keep.plans.keys.map(String).sort(), logs: keep.logs.keys.map(String).sort(), ex: keep.exercises.vals.length,
      sched: JSON.stringify(Object.entries((keep.kv.vals[keep.kv.keys.indexOf('schedule')]) || {})) };
    v1.close(); return out; }, DBN);
  await L.reload(); await L.ev(TOOLS);
  const neu = await L.ev(async () => ({ ver: _db.version, stores: [..._db.objectStoreNames].sort().join(','), plans: [...S.plans.keys()].sort(), logs: [...S.logs.keys()].sort(), ex: S.exercises.size, sched: JSON.stringify([...S.schedule]), vids: [...S.videos.keys()], blob: (await DB.get('blobs', 'vid_keep1') || {}).size, acts: S.activities.size, cloud: CLOUD_OK }));
  check('T10a a database in the format from before activities (version 1, no activities store) is upgraded in place: plans, training records, exercises, scheduled days and the video with its file are all still there', old.was === 2 && old.ver === 1 && !/activities/.test(old.stores) && old.stores === 'blobs,exercises,kv,logs,plans,videos' && neu.ver === 2 && /(^|,)activities(,|$)/.test(neu.stores) && same(neu.plans, old.plans) && old.plans.length === 3 && same(neu.logs, old.logs) && old.logs.length >= 4 && neu.ex === old.ex && neu.sched === old.sched && same(neu.vids, ['vid_keep1']) && neu.blob === 2048 && neu.acts === 0 && neu.cloud === false && L.errs.length === 0, { old, neu, errs: L.errs });
  const three = AF.activityWrites(AF.validateActivities([act(add(TODAY, -1), '06:30', ...TYPES[0].slice(0, 4)), act(add(TODAY, -2), '12:00', ...TYPES[2].slice(0, 4)), act(add(TODAY, -3), '17:00', ...TYPES[1].slice(0, 4))], { today: TODAY }).activities, [], new Date()).records;
  let bk = await L.ev(async list => { for (const a of list) { await DB.put('activities', a); S.activities.set(a.id, a); }
    const got = []; window.downloadBlob = (b, name) => { got.push([b, name]); }; await exportBackup(null); window.__zip = got[0][0];
    const zip = await readZip(new File([window.__zip], 'b.zip')), data = JSON.parse(await (await zip.get('data.json', 'application/json')).text());
    const snap = JSON.stringify([...S.activities.values()].sort((a, b) => a.id.localeCompare(b.id))), counts = [S.plans.size, S.logs.size, S.exercises.size, S.videos.size];
    for (const id of [...S.activities.keys()]) await rawDel('activities', id); S.activities.clear();
    const r = await importBackup(new File([window.__zip], 'b.zip'), null);
    return { files: got.length, inZip: (data.activities || []).map(a => a.id).sort(), r, back: JSON.stringify([...S.activities.values()].sort((a, b) => a.id.localeCompare(b.id))) === snap, db: (await DB.all('activities')).length, counts, after: [S.plans.size, S.logs.size, S.exercises.size, S.videos.size] }; }, three);
  check('T10b backup round trip: the zip\'s data file carries the activities, and restoring it after they were lost brings back exactly the same records', bk.files === 1 && same(bk.inZip, three.map(a => a.id).sort()) && bk.r.activities === 3 && bk.back && bk.db === 3 && same(bk.counts, bk.after), bk);
  bk = await L.ev(async () => { const zip = await readZip(new File([window.__zip], 'b.zip')), data = JSON.parse(await (await zip.get('data.json', 'application/json')).text()); delete data.activities;
    const oldZip = await makeZip([{ name: 'data.json', blob: jsonBlob(data) }], () => {}); let err = null, r = null; try { r = await importBackup(new File([oldZip], 'old.zip'), null); } catch (e) { err = String(e && e.message || e); }
    await __t.go('#/settings'); const line = [...document.querySelectorAll('#main p')].map(p => p.textContent).find(t => t.startsWith('目前有：'));
    return { err, r, acts: S.activities.size, db: (await DB.all('activities')).length, plans: S.plans.size, logs: S.logs.size, line }; });
  check('T10c a backup made before activities existed still restores, and leaves the activities on this device alone; settings count them', bk.err === null && bk.r.activities === 0 && bk.r.plans === 3 && bk.acts === 3 && bk.db === 3 && /訓練紀錄 \d+ 筆、其他運動 3 筆、影片 1 段/.test(bk.line), bk);
  const fold = await L.ev(async () => { await __t.go('#/settings'); await __t.click('選擇資料夾'); await __t.until(() => __toasts.includes('影片改存在資料夾了'), 10000); await vdirSave();
    let data = null; try { const root = await (await navigator.storage.getDirectory()).getDirectoryHandle('ACT'); data = JSON.parse(await (await (await root.getFileHandle(FS_DATA)).getFile()).text()); } catch (e) { data = { err: String(e) }; }
    return { state: vdir.state, acts: (data.activities || []).map(a => a.id).sort(), logs: (data.logs || []).length, err: data.err || null }; });
  check('T10d with a video folder chosen, the copy of the records kept in the folder includes the activities', fold.state === 'ok' && same(fold.acts, three.map(a => a.id).sort()) && fold.logs >= 4, fold);
  const clr = await L.ev(async () => { await __t.go('#/settings'); await __t.click('清除全部資料…'); await __t.until(() => __t.modal()); const m = __t.modal(), msg = m.querySelector('.modal-msg').textContent; m.querySelector('input').value = '全部刪除'; await __t.click('永久刪除', m); await __t.until(() => __toasts.includes('已清除全部資料'), 10000);
    return { msg, acts: S.activities.size, db: (await DB.all('activities')).length, logs: (await DB.all('logs')).length, toast: __toasts.includes('已清除全部資料') }; });
  check('T10e "clear all data" says how many activities will go and clears them with everything else', /3 筆其他運動、/.test(clr.msg) && clr.acts === 0 && clr.db === 0 && clr.toast, clr);

  // ---------- 收尾 ----------
  const errs = { A: A.errs, A2: A2.errs, B: B.errs, L: L.errs };
  check('T11 no errors on any of the pages during all of this', Object.values(errs).every(e => e.length === 0), errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [A, B, A2, L]) await p.close();
  for (const s of [srvA, srvB, srvA2, srvL]) await s.close();
  await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

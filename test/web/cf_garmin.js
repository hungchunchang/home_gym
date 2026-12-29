// Garmin 手錶匯入的重訓（沒有課表的訓練紀錄）在網頁上：每一頁都畫得出來（沒有 undefined、NaN、「計畫 …」）、手錶那一筆活動不重複算（心率、熱量寫在紀錄那裡）、
// 未辨識的動作改名稱（挑一個動作、勾選一起改、打一個新名稱新增）、改了會存、會同步、個人最佳和每個動作的紀錄（改名之前不算）、修改組數（幾下的、幾秒的、加一組、刪一組）、
// 紀錄刪掉之後那一筆活動照原本的樣子出現、三種寬度。
// 後端是專案的 server/dev.mjs（資料庫是這一次新開的暫存檔）；帳號、活動和 Garmin 每一組的資料都是編的，只連 127.0.0.1。日期都是從今天往前數的。
// 訓練紀錄是拿專案的 cli/lib/garmin-sets.mjs 從編的 exerciseSets 換出來的（跟指令列工具匯入的一樣）；個人最佳拿 cli/lib/bests.mjs 在這裡算一次對答案。
// 瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。
//   node test/web/cf_garmin.js      CF_PORT=後端的埠（預設 9560）  DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）  OUT_DIR=截圖放哪裡
const path = require('path'), { pathToFileURL } = require('url');
const { open, sleep } = require('./lib/cdp.js'); const { backend, front, HELP, ROOT } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_garmin');
const PORT = +(process.env.CF_PORT || 9560), DEPLOY = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false } }); window.SpeechSynthesisUtterance = function () {}; } catch (e) {}`;
const PRE = `(() => { ${NO_VOICE} })();`;

/* 網頁裡用的小工具 */
const TOOLS = () => {
  const sl = ms => new Promise(r => setTimeout(r, ms));
  const txt = e => e ? e.textContent.trim() : null;
  window.__stats = async (patch = {}) => {
    Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, jump: false, by: 'date', pick: 0, day: null, who: null, ...patch });
    if (location.hash !== '#/stats') { location.hash = '#/stats'; await sl(450); } else { refresh(); await sl(350); }
    window.scrollTo(0, 0); await sl(60);
  };
  window.__seed = async ({ exercises = [], logs = [], activities = [] }) => {
    for (const e of exercises) { S.exercises.set(e.id, e); await DB.put('exercises', e); }
    for (const l of logs) { S.logs.set(l.id, l); await DB.put('logs', l); }
    for (const a of activities) { S.activities.set(a.id, a); await DB.put('activities', a); }
  };
  /* 畫面上（和打開的視窗裡）有沒有 undefined、NaN 這種字 */
  window.__bad = () => {
    const out = [], re = /undefined|NaN|\[object Object\]/;
    for (const r of [document.querySelector('#main'), document.querySelector('#modal-root')].filter(Boolean)) {
      const t = r.innerText;
      for (const m of t.matchAll(/undefined|NaN|\[object Object\]/g)) out.push(t.slice(Math.max(0, m.index - 30), m.index + 20));
      for (const e of r.querySelectorAll('*')) for (const a of ['aria-label', 'title', 'href', 'placeholder']) { const v = e.getAttribute(a); if (v && re.test(v)) out.push(`${a}=${v}`); }
      for (const e of r.querySelectorAll('input, textarea, select')) if (re.test(e.value)) out.push('value=' + e.value);
    }
    return out;
  };
  window.__panel = () => {
    const p = document.querySelector('.rsplit > .rpanel'); if (!p) return null;
    return { h2: txt(p.querySelector('.rpanel-top h2')), sub: txt(p.querySelector('.rpanel-top p.muted')), best: txt(p.querySelector('.rbest-line')), label: p.getAttribute('aria-label'),
      sets: [...p.querySelectorAll('.rset')].map(r => [...r.children].map(c => c.textContent.trim()).join('|')), btns: [...p.querySelectorAll('button')].map(txt), links: [...p.querySelectorAll('a[href]')].map(a => a.getAttribute('href')),
      rn: !!p.querySelector('.rpanel-top .rn-b'), list: [...p.querySelectorAll('.rplist > *')].map(r => ({ tag: r.tagName, name: txt(r.querySelector('b')), line: txt(r.querySelector(':scope > div > span')), act: r.dataset.act || null, href: r.getAttribute('href'), say: r.getAttribute('aria-label') })),
      h: txt(p.querySelector('.stack > h2')), lead: txt(p.querySelector('.stack > p.muted')), logact: [...p.querySelectorAll('.rlogact')].map(txt), text: p.innerText };
  };
  window.__day = () => ({ title: txt(document.querySelector('.rbig h1')), sub: txt(document.querySelector('.rbig-sub')), date: (document.querySelector('.rday-date') || {}).value,
    balls: [...document.querySelectorAll('.rmain .rdone-it')].map(b => ({ name: txt(b.querySelector('b')), line: txt(b.querySelector('span')), act: b.dataset.act || null, sel: b.classList.contains('sel'), star: !!b.querySelector('.rbest-star') })),
    logact: [...document.querySelectorAll('.rmain .rlogact')].map(txt), rest: txt(document.querySelector('.rmain p.rrest:not(.rlogact)')), panel: window.__panel() });
  window.__ball = async n => { document.querySelectorAll('.rmain .rdone-it')[n].click(); await sl(250); };
  window.__card = title => [...document.querySelectorAll('.rdetail .logcard, .stack .logcard')].find(c => txt(c.querySelector('.logcard-head strong')) === title) || null;
  window.__item = (card, name) => [...card.querySelectorAll('.log-item')].find(x => txt(x.querySelector(':scope > .row > .lc-nm')) === name) || null;
  window.__cardInfo = title => { const c = window.__card(title); if (!c) return null;
    return { head: txt(c.querySelector('.logcard-head strong')), act: txt(c.querySelector('.logcard-head .rlogact')), line: txt(c.querySelector('.logcard-head .muted.small')), text: c.innerText,
      items: [...c.querySelectorAll('.log-item')].map(x => ({ name: txt(x.querySelector(':scope > .row > .lc-nm')), link: !!x.querySelector(':scope > .row a'), swap: x.querySelector(':scope > .row > .lc-nm').tagName === 'BUTTON', rn: txt(x.querySelector('.rn-b:not(.lc-nm)')), plan: [...x.querySelectorAll(':scope > .row > .muted')].map(txt),
        sets: [...x.querySelectorAll('.set-row')].map(r => [...r.querySelectorAll('.stepper')].map(s => [...s.querySelectorAll('input, .st-unit')].map(e => e.tagName === 'INPUT' ? e.value || e.placeholder : txt(e)).join(' ')).join(' / ')), add: !!x.querySelector('button[aria-label$="加一組"]') })),
      cont: [...c.querySelectorAll('a')].some(a => txt(a) === '繼續這次訓練') }; };
  window.__press = async (card, name, label) => { const it = window.__item(card, name), b = it && it.querySelector(`button[aria-label="${label}"]`); if (!b) throw new Error('找不到按鈕：' + name + ' ' + label); b.click(); await sl(350); };
  window.__put = async (card, name, label, v) => { const it = window.__item(card, name), i = it && it.querySelector(`input[aria-label="${label}"]`); if (!i) throw new Error('找不到格子：' + name + ' ' + label); i.value = String(v); i.dispatchEvent(new Event('change')); await sl(350); };   // 打數字進去
  window.__modalInfo = () => { const m = __t.modal(); if (!m) return null; const r = m.getBoundingClientRect(), g = m.querySelector('.pick-grid');
    return { title: txt(m.querySelector('.modal-head h2')), also: [...m.querySelectorAll('.rn-also label')].map(l => ({ t: txt(l), on: l.querySelector('input').checked })), search: !!m.querySelector('input[type=search]'),
      picks: [...m.querySelectorAll('.pick-grid .pick-it')].map(b => txt(b.querySelector(':scope > b')) + '|' + txt(b.querySelector(':scope > span'))), empty: txt(m.querySelector('.pick-grid > p')), foot: [...m.querySelectorAll('.modal-foot button')].map(txt),
      h: Math.round(r.height), w: Math.round(r.width), left: Math.round(r.left), right: Math.round(r.right), top: Math.round(r.top), bottom: Math.round(r.bottom), vh: innerHeight, gridH: g ? Math.round(g.getBoundingClientRect().height) : null, n: document.querySelectorAll('#modal-root .modal').length,
      list: (() => { if (!g) return null; const gr = g.getBoundingClientRect(), its = [...g.querySelectorAll('.pick-it')].map(b => b.getBoundingClientRect());
        return { vis: its.filter(b => b.top >= gr.top - 1 && b.bottom <= gr.bottom + 1 && b.top >= 0 && b.bottom <= innerHeight).length, cols: new Set(its.slice(0, 8).map(b => Math.round(b.left))).size,
          minH: its.length ? Math.round(Math.min(...its.map(b => b.height))) : null, wide: its.length ? Math.round(Math.min(...its.map(b => b.width))) : null, gridW: Math.round(gr.width) }; })() }; };
  window.__type = async q => { const i = __t.modal().querySelector('input[type=search]'); i.value = q; i.dispatchEvent(new Event('input', { bubbles: true })); await sl(150); };
  window.__pick = async name => { const b = [...__t.modal().querySelectorAll('.pick-grid .pick-it')].find(x => txt(x.querySelector('b')) === name); if (!b) throw new Error('沒有這個動作：' + name); b.click(); await sl(600); };
  window.__best = () => ({ rows: [...document.querySelectorAll('.rbest-row')].map(r => ({ k: r.dataset.best, label: txt(r.querySelector('b')), text: txt(r.querySelector('.rbest-v')), date: txt(r.querySelector('.rbest-d')) })), panel: window.__panel() });
  window.__row = async k => { const r = document.querySelector(`.rbest-row[data-best="${k}"]`); if (!r) throw new Error('沒有這一列：' + k); r.click(); await sl(250); };
  window.__sync = async () => { await cloudSync(); await window.__settle(); };
  /* 截圖前把那一塊捲到上面（窄螢幕上面有一條固定的導航列，不要被它蓋住） */
  window.__show = el => { const top = el.getBoundingClientRect().top + scrollY, bar = innerWidth < 700 ? 200 : 16; window.scrollTo(0, Math.max(0, top - bar)); };
  window.__mem = id => JSON.parse(JSON.stringify(S.logs.get(id) || null));
  window.__db = async (st, id) => JSON.parse(JSON.stringify((await DB.get(st, id)) || null));
};

(async () => {
  const GS = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'garmin-sets.mjs')).href);
  const BM = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'bests.mjs')).href);
  const { docId } = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'store.mjs')).href);
  const be = await backend(PORT), admin = be.admin;
  const srvA = await front(DEPLOY, be.url);
  const A = await open(srvA.url + '/', 'garminA', { pre: PRE, plans: 0 });
  await A.ev(HELP); await A.ev(TOOLS); await A.ev(() => __settle());
  const TODAY = await A.ev(() => ymd());
  const add = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const D0 = add(TODAY, -10), D1 = add(TODAY, -3), D2 = add(TODAY, -6);

  /* ---------- 編的資料 ---------- */
  const ex = (id, name, bodyParts, equipment) => ({ id, name, bodyParts, description: '', cues: [], equipment: equipment || '', primaryVideoId: null, createdAt: '2026-01-01T00:00:00.000Z', updatedAt: '2026-01-01T00:00:00.000Z' });
  const MINE = [ex('gx-squat', '椅子深蹲', ['大腿前側', '臀部'], '啞鈴'), ex('gx-row', '坐姿划船', ['背部'], '彈力帶')];
  const act = (id, date, hhmm, type, title, sec, extra) => ({ schema: 'activity/v1', id, type, date, startedAt: `${date}T${hhmm}:00`, title, durationSec: sec, ...extra, addedAt: '2026-01-01T00:00:00.000Z' });
  const A1 = act('garmin-91000001', D1, '09:00', 'strength', '早上重訓', 2400, { avgHr: 112, maxHr: 141, calories: 236, source: 'garmin', sourceId: '91000001', logId: 'log-garmin-91000001' });
  const A2 = act('garmin-91000002', D1, '17:30', 'running', '傍晚慢跑', 1800, { distanceM: 4000, avgHr: 135, maxHr: 158, calories: 280, source: 'garmin', sourceId: '91000002' });
  const A3 = act('garmin-91000003', D2, '12:10', 'strength', '午間重訓', 1500, { avgHr: 105, maxHr: 128, calories: 150, source: 'garmin', sourceId: '91000003', logId: 'log-garmin-91000003' });
  /* Garmin 的 exerciseSets：[ACTIVE／REST, 秒, 幾下, 公克, 分類, 名稱]，時間是格林威治時間、一組接一組 */
  const gsets = (date, hh, rows) => { let t = Date.parse(`${date}T${hh}:00:00Z`), i = 0;
    return rows.map(([type, dur, reps, g, cat, name]) => { const s = { messageIndex: i++, setType: type, startTime: new Date(t).toISOString().slice(0, 21), duration: dur, repetitionCount: reps || 0, weight: g || 0,
      exercises: type === 'ACTIVE' ? [{ category: cat, name: name || cat, probability: cat === 'UNKNOWN' ? 0 : 92.5 }] : [] }; t += dur * 1000; return s; }); };
  const R = ['REST', 50], ACT = (dur, reps, g, cat, name) => ['ACTIVE', dur, reps, g, cat, name];
  const sets1 = gsets(D1, '01', [ACT(40, 12, 8000, 'SQUAT', 'GOBLET_SQUAT'), R, ACT(38, 10, 8000, 'SQUAT', 'GOBLET_SQUAT'), R,
    ACT(35, 12, 20000, 'UNKNOWN'), R, ACT(35, 12, 20000, 'UNKNOWN'), R, ACT(33, 10, 20000, 'UNKNOWN'), R,   // 沒認出來的第一段：20 公斤
    ACT(30, 0, 0, 'PLANK'), R, ACT(40, 0, 0, 'PLANK'), R,                                                    // 計時的
    ACT(25, 10, 0, 'PUSH_UP'), R, ACT(28, 12, 0, 'PUSH_UP'), R, ACT(45, 0, 0, 'PUSH_UP'), R,                 // 幾下的和幾秒的混在一起
    ACT(30, 15, 0, 'UNKNOWN'), R, ACT(30, 15, 0, 'UNKNOWN')]);                                               // 沒認出來的第二段
  const sets3 = gsets(D2, '04', [ACT(30, 10, 6000, 'ROW', 'DUMBBELL_ROW'), R, ACT(30, 10, 6000, 'ROW', 'DUMBBELL_ROW'), R, ACT(25, 8, 0, 'UNKNOWN'), R, ACT(25, 8, 0, 'UNKNOWN')]);
  const NOW = new Date('2026-01-01T00:00:00Z');
  const g1 = GS.garminLog(A1, { activityId: 91000001, exerciseSets: sets1 }, MINE, { now: NOW });
  const g3 = GS.garminLog(A3, { activityId: 91000003, exerciseSets: sets3 }, [...MINE, ...g1.newExercises], { now: NOW });
  const L1 = g1.log, L3 = g3.log, EXS = [...MINE, ...g1.newExercises, ...g3.newExercises];
  /* 有課表的一筆（補記的）：椅子深蹲 5 公斤 × 8、10 下 */
  const at0 = new Date(`${D0}T04:00:00Z`).toISOString();
  const L0 = { id: 'gx-l0', planId: 'gx-plan', sessionId: 'gx-s1', planTitle: '編的課表', sessionTitle: '陪練', date: D0, startedAt: at0, endedAt: at0, status: 'done', note: '', cursor: 0, backfilled: true,
    items: [{ exerciseId: 'gx-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], planned: { sets: 2, reps: 10, durationSec: null, perSide: false, weightKg: 5, restSec: 60, note: '' },
      phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at0, endedAt: at0, done: true, skipped: false, sets: [8, 10].map(n => ({ startedAt: at0, endedAt: at0, elapsedSec: 0, reps: n, durationSec: null, weightKg: 5 })), note: '', videoIds: [] }] };
  const names1 = L1.items.map(i => i.name), un1 = L1.items.filter(i => i.unnamed);
  const mixed = L1.items.find(i => i.exerciseId === 'garmin-push-up'), plank = L1.items.find(i => i.exerciseId === 'garmin-plank');
  check('G0 the fabricated Garmin data goes through garmin-sets.mjs like an import: plan-less logs (sessionTitle Garmin) with named items, a timed item, a mixed item and two unknown runs; the activities point at their logs',
    L1.id === A1.logId && L3.id === A3.logId && L1.planId === null && L1.sessionTitle === 'Garmin' && L1.planTitle === '早上重訓' && L1.activityId === A1.id && L1.items.every(i => i.planned === null) &&
    same(names1, ['高腳杯深蹲', '未辨識的動作 1', '平板支撐', '伏地挺身', '未辨識的動作 2']) && same(un1.map(i => i.unnamed), [1, 2]) && un1.every(i => i.exerciseId === 'garmin-unknown' && i.garmin === 'UNKNOWN') &&
    plank.sets.every(x => x.reps == null && x.durationSec > 0) && same(mixed.sets.map(x => [x.reps, x.durationSec]), [[10, null], [12, null], [null, 45]]) && !EXS.some(e => e.id === 'garmin-unknown') && L3.items.filter(i => i.unnamed).length === 1,
    { names1, ids: EXS.map(e => e.id) });

  await A.ev(d => __seed(d), { exercises: EXS, logs: [L0, L1, L3], activities: [A1, A2, A3] });
  await A.ev(() => __signIn('g1', 'gu@example.com', '小谷'));
  const uid = await A.ev(() => cloud.user && cloud.user.uid);
  const cloudLog = async id => { const d = await admin(`users/${uid}/logs/${docId(id)}`); return d.length ? JSON.parse(d[0].data.d) : null; };
  const cloudEx = async id => { const d = await admin(`users/${uid}/exercises/${docId(id)}`); return d.length ? JSON.parse(d[0].data.d) : null; };
  let c1 = await cloudLog(L1.id);
  check('G1 signing in uploads the Garmin logs (unknown runs and all) and the activities with their logId, like any other record', !!c1 && same(c1.items.map(i => i.name), names1) && c1.items.filter(i => i.unnamed).length === 2 && (await admin(`users/${uid}/activities`)).length === 3 && await A.ev(() => cloud.dirty.size) === 0,
    { c1: c1 && c1.items.map(i => i.name) });

  /* ---------- 每日：球、心率那一行、右邊 ---------- */
  let day = await A.ev(async d => { await __stats({ day: d }); return __day(); }, D1);
  const ballNames = day.balls.map(b => b.name);
  check('G2a daily view of the Garmin day: one ball per item (unknown runs included) and the run as its own blue ball; the strength activity linked to the log has no ball of its own',
    same(ballNames, [...names1, '傍晚慢跑']) && same(day.balls.map(b => b.act), [null, null, null, null, null, 'running']) && !day.balls.some(b => b.act === 'strength'), day.balls);
  check('G2b the summary line counts 5 exercises and only the run as "other exercise"; the watch\'s duration, heart rate and calories are on one line next to the log',
    /^做了 5 個動作、12 組/.test(day.sub) && !/重訓/.test(day.sub) && /跑步/.test(day.sub) && day.logact.length === 1 && /^早上重訓：40 分鐘・平均心率 112・最大心率 141・236 大卡/.test(day.logact[0]), { sub: day.sub, logact: day.logact });
  const panels = [];
  for (let n = 0; n < 5; n++) panels.push(await A.ev(async n => { await __ball(n); return { p: __panel(), bad: __bad() }; }, n));
  check('G2c each item\'s panel: sets read "N 下" or "N 秒" per set (the timed item all seconds, the mixed item both), no "undefined"/"NaN" anywhere',
    panels.every(x => !x.bad.length) && same(panels[2].p.sets, ['第 1 組|30 秒|', '第 2 組|40 秒|']) && same(panels[3].p.sets, ['第 1 組|10 下|', '第 2 組|12 下|', '第 3 組|45 秒|']) && same(panels[1].p.sets, ['第 1 組|12 下|20 公斤', '第 2 組|12 下|20 公斤', '第 3 組|10 下|20 公斤']),
    panels.map(x => [x.p.h2, x.p.sets, x.bad]));
  check('G2d unknown runs: the panel title is "未辨識的動作 N" with a "改名稱" button and no link to an exercise page; named items link to their exercise as usual',
    panels[1].p.h2 === '未辨識的動作 1' && panels[1].p.rn && panels[4].p.h2 === '未辨識的動作 2' && panels[4].p.rn && !panels[1].p.links.some(h => /exercise/.test(h)) && !panels[0].p.rn && panels[0].p.links.includes('#/exercise/garmin-goblet-squat'),
    panels.map(x => [x.p.h2, x.p.rn, x.p.links]));
  const days = await A.ev(async d => { const out = []; await __stats({ day: d });
    await __t.click('前一天'); out.push({ d: __day().date, bad: __bad() }); await __t.click('後一天'); out.push({ d: __day().date, n: __day().balls.length, bad: __bad() });
    await __t.click('後一天'); out.push({ d: __day().date, bad: __bad() }); return out; }, D1);
  let day2 = await A.ev(async d => { await __stats({ day: d }); return { day: __day(), bad: __bad() }; }, D2);
  check('G2e changing the date back and forth renders cleanly; the other Garmin day shows its own heart-rate line and no strength ball',
    same(days.map(x => x.d), [add(D1, -1), D1, add(D1, 1)]) && days.every(x => !x.bad.length) && days[1].n === 6 && !day2.bad.length && same(day2.day.balls.map(b => b.act), [null, null]) && /^午間重訓：25 分鐘・平均心率 105・最大心率 128・150 大卡/.test(day2.day.logact[0] || ''),
    { days, day2 });

  /* ---------- 週、月、年、肌群、各個動作 ---------- */
  const wk = await A.ev(async d => { await __stats({ tab: 'week', last: 'week', week: mondayOf(toDate(d)), sub: d }); return { p: __panel(), bad: __bad() }; }, D1);
  check('G3a week view, that day\'s panel: 5 exercises, the run listed once, no strength activity row; the unknown runs are for renaming, the others open that day\'s record of the exercise; the heart-rate line is there',
    wk.p.h === '做了 5 個動作' && !wk.bad.length && same(wk.p.list.map(r => r.name), [...names1, '傍晚慢跑']) && same(wk.p.list.map(r => r.act), [null, null, null, null, null, 'running']) && [1, 4].every(i => wk.p.list[i].tag === 'BUTTON' && /改成哪個動作$/.test(wk.p.list[i].say)) && [0, 2, 3].every(i => wk.p.list[i].tag === 'BUTTON' && /，看這一天的紀錄$/.test(wk.p.list[i].say)) &&
    wk.p.list[3].line === '3 組：10、12 下、45 秒' && wk.p.list[2].line === '2 組：30、40 秒' && wk.p.logact.length === 1 && /平均心率 112/.test(wk.p.logact[0]) && !/重訓/.test(wk.p.lead), wk);
  const ym = D1.slice(0, 7), mon = await A.ev(async (d, ym) => { const [y, m] = ym.split('-').map(Number), out = {};
    await __stats({ tab: 'month', last: 'month', month: new Date(y, m - 1, 1), sub: d }); out.month = { p: __panel(), bad: __bad() };
    await __stats({ tab: 'year', last: 'year', year: y, ym }); out.year = { p: __panel(), bad: __bad() };
    await __stats({ tab: 'week', last: 'week', week: mondayOf(toDate(d)), sub: d, list: true }); out.wlist = { rows: [...document.querySelectorAll('.rlist .rrow b')].map(b => b.textContent.trim()), bad: __bad() };
    return out; }, D1, ym);
  check('G3b month and year views: no "undefined"/"NaN"; the year\'s month panel lists exercises without the unknown runs and no strength activity row; the week\'s per-exercise list skips them too',
    !mon.month.bad.length && !mon.year.bad.length && !mon.wlist.bad.length && mon.year.p.list.length > 0 && !mon.year.p.list.some(r => /未辨識/.test(r.name) || r.act === 'strength') && mon.year.p.list.some(r => r.act === 'running') &&
    !mon.wlist.rows.some(n => /未辨識/.test(n)) && mon.wlist.rows.includes('伏地挺身'), mon);
  const mus = await A.ev(async d => { const out = []; for (const [tab, extra] of [['today', { day: d }], ['week', { week: mondayOf(toDate(d)) }], ['month', {}], ['year', {}], ['all', {}]]) {
    await __stats({ tab, last: tab, unit: 'part', ...extra }); out.push({ tab, bad: __bad(), ex: [...document.querySelectorAll('.mrow-ex')].map(e => e.textContent).join('|'), on: document.querySelectorAll('.rmain .bm-g.on').length }); } return out; }, D1);
  check('G3c muscle view (day, week, month, year, all): renders without "undefined"/"NaN", the Garmin items\' body parts are lit, unknown runs are not listed',
    mus.every(x => !x.bad.length && !/未辨識/.test(x.ex)) && mus[0].on > 0 && /伏地挺身/.test(mus[0].ex), mus);
  const exv = await A.ev(async () => { const out = {}; await __stats({ tab: 'all', last: 'all', unit: 'ex' });
    out.opts = [...document.querySelectorAll('#rpick option')].map(o => o.textContent);
    for (const id of ['garmin-plank', 'garmin-push-up']) { await __stats({ tab: 'all', last: 'all', unit: 'ex', exId: id, detail: true }); out[id] = { p: __panel(), bad: __bad(), rows: [...document.querySelectorAll('.rsplit > .rpanel tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim()) }; }
    return out; });
  check('G3d each-exercise tab: unknown runs are not an exercise; the timed item counts seconds, the mixed item reads "3 組：10、12 下、45 秒", nothing reads "undefined"/"NaN"',
    !exv.opts.some(o => /未辨識/.test(o)) && exv.opts.includes('平板支撐') && !exv['garmin-plank'].bad.length && !exv['garmin-push-up'].bad.length && /一共 1 分 10 秒/.test(exv['garmin-plank'].p.sub) &&
    exv['garmin-push-up'].rows.some(r => r.includes('3 組：10、12 下、45 秒')) && exv['garmin-plank'].rows.some(r => r.includes('2 組：30、40 秒')), exv);

  /* ---------- 動作頁、動作庫、給 AI 的文字、匯出、備份 ---------- */
  const pages = await A.ev(async () => { const out = {};
    await __t.go('#/exercise/garmin-push-up'); out.push = { bad: __bad(), rows: [...document.querySelectorAll('#main tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())) };
    await __t.go('#/exercise/garmin-unknown'); out.unk = { bad: __bad(), rows: document.querySelectorAll('#main tbody tr').length };
    await __t.go('#/library'); out.lib = { bad: __bad(), text: document.querySelector('#main').innerText };
    await __t.go('#/'); out.home = { bad: __bad(), cont: [...document.querySelectorAll('#main a, #main button')].some(b => /繼續/.test(b.textContent)) };
    await __t.go('#/train/log-garmin-91000001'); out.train = { bad: __bad(), h1: (document.querySelector('#main h1') || {}).textContent, title: (document.querySelector('#main .page-head p:last-child') || {}).textContent, inTrain: document.body.classList.contains('in-train') };
    return out; });
  check('G4a exercise page of a Garmin exercise: history row reads "早上重訓（Garmin）" and the mixed sets; the unknown placeholder has no history; library, home and the train route render cleanly',
    !pages.push.bad.length && pages.push.rows.some(r => r.includes('早上重訓（Garmin）') && r.some(c => c.includes('3 組：10、12 下、45 秒'))) && pages.unk.rows === 0 && !pages.unk.bad.length && !pages.lib.bad.length && !pages.home.bad.length && !pages.home.cont &&
    !pages.train.bad.length && pages.train.h1 === '訓練完成，辛苦了！' && pages.train.title === '早上重訓（Garmin）' && !pages.train.inTrain, pages);
  const txts = await A.ev(async () => {
    const prompt = buildPrompt({ withLogs: true }), ai = aiMessages({ request: '', ref: null, withLogs: true, exList: [...S.exercises.values()] })[1].content;
    const orig = window.downloadBlob; let blob = null; window.downloadBlob = b => { blob = b; }; try { exportLogs(); } finally { window.downloadBlob = orig; }
    const exp = JSON.parse(await blob.text()), bk = JSON.parse(JSON.stringify(backupData())), before = JSON.stringify(S.logs.get('log-garmin-91000001'));
    const res = await applyBackup(bk, { dir: null });
    return { prompt, ai, exp: exp.logs.filter(l => l.sessionTitle === 'Garmin'), expText: JSON.stringify(exp), res, same: JSON.stringify(S.logs.get('log-garmin-91000001')) === before, dbSame: JSON.stringify(await DB.get('logs', 'log-garmin-91000001')) === before };
  });
  const gRows = txts.prompt.split('\n').filter(l => /garmin-|未辨識/.test(l) && /^\s+- /.test(l));
  check('G4b prompt text: Garmin rows read "- id 名稱：實際 …" with no "計畫" (rep sets first, then seconds); the plan-based row keeps "計畫 …；"; nothing reads "undefined"/"NaN"',
    gRows.length === 7 && gRows.every(l => !/計畫/.test(l) && /：實際 /.test(l)) && gRows.includes('  - garmin-push-up 伏地挺身：實際 3 組：10、12 下、45 秒') && gRows.includes('  - garmin-plank 平板支撐：實際 2 組：30、40 秒') &&
    gRows.includes('  - garmin-unknown 未辨識的動作 1：實際 3 組：12、12、10 下・20 公斤') && /- gx-squat 椅子深蹲：計畫 2 組 × 10 下・5 公斤；實際 2 組：8、10 下・5 公斤/.test(txts.prompt) && !/undefined|NaN/.test(txts.prompt), gRows);
  check('G4c the AI message names the Garmin log naturally ("早上重訓（Garmin）") with the same rows; exported records keep planned: null; a backup round-trip keeps the log unchanged',
    txts.ai.includes(`- ${D1} 早上重訓（Garmin）`) && txts.ai.includes('  - garmin-push-up 伏地挺身：實際 3 組：10、12 下、45 秒') && !/undefined|NaN/.test(txts.ai) &&
    txts.exp.length === 2 && txts.exp.every(l => l.items.every(i => i.planned === null)) && !/NaN/.test(txts.expText) && txts.res.logs === 3 && txts.same && txts.dbSame, { ai: txts.ai.split('\n').filter(l => /Garmin|garmin/.test(l)), res: txts.res, same: txts.same, dbSame: txts.dbSame });

  /* ---------- 最佳（改名稱之前） ---------- */
  const bx = (logs, acts) => BM.bestsOf({ logs, activities: acts, exercises: EXS });
  const want0 = bx([L0, L1, L3], [A1, A2, A3]);
  const best0 = await A.ev(async () => { await __stats({ tab: 'best' }); return { ...__best(), bad: __bad() }; });
  const sq0 = best0.rows.find(r => r.k === 's:gx-squat'), st0 = best0.rows.find(r => r.k === 'a:strength:longestTime');
  check('G5a bests before renaming: unknown runs are skipped (their 20 kg sets do not count for anything); the strength activity\'s own best is still there; matches bests.mjs',
    !best0.bad.length && !best0.rows.some(r => /未辨識/.test(r.label) || r.k === 's:garmin-unknown') && sq0 && sq0.text === want0.strength.find(s => s.exerciseId === 'gx-squat').text && sq0.text === '5 公斤 × 10 下' &&
    st0 && st0.text === want0.activities.find(g => g.type === 'strength').rows[0].text && best0.rows.filter(r => r.k.startsWith('s:')).length === want0.strength.length && !want0.strength.some(s => s.exerciseId === 'garmin-unknown'),
    { rows: best0.rows, want: want0.strength.map(s => [s.exerciseId, s.text]) });
  const jump = await A.ev(async () => { await __row('a:strength:longestTime'); await __t.click('到每日看這一天'); await __t.sleep(200); return { ...__day(), tab: statsState.tab }; });
  check('G5b "到每日看這一天" from the strength activity\'s best lands on that day with the log\'s first item selected (the activity has no ball of its own)',
    jump.tab === 'today' && jump.date === D1 && jump.balls[0].sel && jump.panel.h2 === '高腳杯深蹲', { date: jump.date, sel: jump.balls.map(b => b.sel), h2: jump.panel && jump.panel.h2 });

  /* ---------- 三種寬度：每日（選著未辨識的動作）、改名稱的視窗、修改這一天 ---------- */
  const W = [[1728, 1000], [1280, 900], [390, 844]], wide = [];
  for (const [w, hh] of W) {
    await A.size(w, hh);
    const r = await A.ev(async d => { await __stats({ day: d, pick: 1 }); const o = { over: __t.overflow(), bad: __bad(), h2: __panel().h2 };
      __show(document.querySelector('.rsplit > .rpanel')); return o; }, D1);
    await sleep(200); await A.shot(path.join(OUT, `day-${w}.png`));
    const m = await A.ev(async () => { window.scrollTo(0, 0); document.querySelector('.rsplit > .rpanel .rn-b').click(); await __t.sleep(350); const a = __modalInfo(); await __type('深蹲'); const b = __modalInfo(); await __type('找不到的名稱zz'); const c = __modalInfo(); await __type('');
      return { a, b, c, over: __t.overflow(), bad: __bad(), vw: innerWidth }; });
    await sleep(150); await A.shot(path.join(OUT, `rename-${w}.png`));
    await A.ev(async () => { await __t.click('取消', __t.modal()); });
    const p = await A.ev(async () => { openExercisePicker(() => {}); await __t.sleep(350); const a = __modalInfo(); await __type('深蹲'); const b = __modalInfo(); await __type('找不到的名稱zz'); const c = __modalInfo(); await __type('');
      return { a, b, c, over: __t.overflow(), vw: innerWidth }; });
    await sleep(150); await A.shot(path.join(OUT, `picker-${w}.png`));
    await A.ev(async () => { await __t.click('取消', __t.modal()); });
    const e = await A.ev(async d => { await __stats({ day: d, detail: true }); __show(__card('早上重訓（Garmin）')); await __t.sleep(100); return { over: __t.overflow(), bad: __bad() }; }, D1);
    await sleep(150); await A.shot(path.join(OUT, `edit-${w}.png`));
    wide.push({ w, r, m, p, e });
  }
  await A.size(1728, 1000);
  check('G6a at 1728, 1280 and 390 wide: the daily view, the rename dialog and the edit view fit the width and read no "undefined"/"NaN"',
    wide.every(x => x.r.over <= 0 && x.m.over <= 0 && x.e.over <= 0 && !x.r.bad.length && !x.m.bad.length && !x.e.bad.length && x.r.h2 === '未辨識的動作 1' && x.m.a.left >= 0 && x.m.a.right <= x.m.vw), wide.map(x => ({ w: x.w, r: x.r, mo: x.m.over, mb: x.m.bad, e: x.e, l: x.m.a.left, rt: x.m.a.right })));
  const m0 = wide[0].m;
  check('G6b the rename dialog: title names the item; the other unknown run is a checkbox, unchecked; my exercises and the catalog are listed (not the placeholder itself); footer is 新增動作 and 取消',
    m0.a.title === '未辨識的動作 1｜改成哪個動作' && same(m0.a.also, [{ t: '未辨識的動作 2　2 組：15、15 下', on: false }]) && m0.a.search && m0.a.picks.includes('椅子深蹲|我的動作') && m0.a.picks.includes('伏地挺身|我的動作') &&
    !m0.a.picks.some(p => p.startsWith('未辨識的動作|')) && m0.a.picks.some(p => /\|動作庫・/.test(p)) && same(m0.a.foot, ['新增動作', '取消']) && m0.a.n === 1, m0.a);
  check('G6c typing filters the list (searchable like the other pickers) and the dialog does not change size while typing; with no match the only row is "用這個名稱" (the typed name)',
    m0.b.picks.includes('椅子深蹲|我的動作') && m0.b.picks.every(p => /深蹲|squat/i.test(p)) && same(m0.c.picks, ['找不到的名稱zz|用這個名稱']) && !m0.c.empty && wide.every(x => x.m.a.h === x.m.b.h && x.m.b.h === x.m.c.h && x.m.a.gridH === x.m.c.gridH),
    wide.map(x => [x.w, x.m.a.h, x.m.b.h, x.m.c.h, x.m.a.gridH, x.m.c.gridH, x.m.b.picks.length]));

  const lst = x => x.a.list, ph = wide.find(x => x.w === 390), desk = wide.filter(x => x.w !== 390);
  check('G6d on a phone (390) both exercise lists (改名稱, 加入動作) are one exercise per row, each row at least 44px tall and as wide as the list, with at least 6 rows in view without scrolling; the dialog stays on screen and does not change size while typing; wider screens keep the cards',
    [ph.m, ph.p].every(x => lst(x).cols === 1 && lst(x).minH >= 44 && lst(x).wide >= lst(x).gridW - 8 && lst(x).vis >= 6 && x.a.left >= 0 && x.a.right <= x.vw && x.a.h === x.b.h && x.b.h === x.c.h && x.a.gridH === x.c.gridH && x.over <= 0) &&
    desk.every(x => [x.m, x.p].every(y => lst(y).cols > 1 && y.a.h === y.b.h && y.b.h === y.c.h)),
    wide.map(x => ({ w: x.w, rename: [lst(x.m), x.m.a.h, x.m.b.h, x.m.c.h, x.m.a.top, x.m.a.bottom], picker: [lst(x.p), x.p.a.h, x.p.b.h, x.p.c.h, x.p.a.top, x.p.a.bottom] })));

  /* ---------- 修改這一天：沒有課表的那一筆 ---------- */
  let card = await A.ev(async d => { await __stats({ day: d, detail: true }); return __cardInfo('早上重訓（Garmin）'); }, D1);
  check('G7a edit view of the Garmin log: title "早上重訓（Garmin）", the watch line in the header, no "計畫 …" and no "繼續這次訓練"; unknown runs have "改名稱", on the others the name itself is the button that changes the exercise (no link away from the page); each set edits seconds or reps on its own, no weight is shown as —',
    card && card.head === '早上重訓（Garmin）' && /^40 分鐘・平均心率 112・最大心率 141・236 大卡$/.test(card.act || '') && !/計畫|undefined|NaN/.test(card.text) && !card.cont &&
    same(card.items.map(i => i.rn), [null, '改名稱', null, null, '改名稱']) && same(card.items.map(i => i.swap), [true, false, true, true, false]) && !card.items.some(i => i.link) && card.items.every(i => !i.plan.length && i.add) &&
    same(card.items[3].sets, ['10 下 / — 公斤', '12 下 / — 公斤', '0 分 45 秒 / — 公斤']) && same(card.items[2].sets, ['0 分 30 秒 / — 公斤', '0 分 40 秒 / — 公斤']), card);
  const L1id = L1.id;
  const ed = await A.ev(async id => { const c = __card('早上重訓（Garmin）');
    await __put(c, '伏地挺身', '第 1 組下數', 11); await __put(c, '伏地挺身', '第 3 組時間（秒）', 50);
    await __press(c, '伏地挺身', '伏地挺身 加一組'); await __press(c, '伏地挺身', '刪除第 2 組');
    await __put(c, '平板支撐', '第 2 組時間（秒）', 35);
    await __t.sleep(300);
    const pick = l => l.items.filter(i => ['garmin-push-up', 'garmin-plank'].includes(i.exerciseId)).map(i => i.sets.map(x => [x.reps, x.durationSec, x.weightKg]));
    return { mem: pick(__mem(id)), db: pick(await __db('logs', id)), text: setsText(S.logs.get(id).items[3]), ui: __cardInfo('早上重訓（Garmin）').items[3].sets, bad: __bad(), sub: __day().sub }; }, L1id);
  check('G7b editing sets in the plan-less log: 11 reps, 50 s on the timed set, "加一組" copies the last (timed) set, deleting a set works; kept per set as reps or seconds in memory and in the local DB',
    same(ed.mem, [[[null, 30, 0], [null, 35, 0]], [[11, null, 0], [null, 50, 0], [null, 50, 0]]]) && same(ed.db, ed.mem) && ed.text === '3 組：11 下、50、50 秒' && same(ed.ui, ['11 下 / — 公斤', '0 分 50 秒 / — 公斤', '0 分 50 秒 / — 公斤']) && !ed.bad.length,
    ed);
  await A.ev(() => __sync());
  c1 = await cloudLog(L1id);
  check('G7c those edits sync like any other edit', !!c1 && same(c1.items[3].sets.map(x => [x.reps, x.durationSec]), [[11, null], [null, 50], [null, 50]]) && same(c1.items[2].sets.map(x => x.durationSec), [30, 35]) && await A.ev(() => cloud.dirty.size) === 0,
    c1 && c1.items.map(i => i.sets.map(x => [x.reps, x.durationSec])));

  /* ---------- 改名稱：從每日右邊，挑「椅子深蹲」，勾選另一段一起改 ---------- */
  const rn = await A.ev(async d => { await __stats({ day: d, pick: 1 }); document.querySelector('.rsplit > .rpanel .rn-b').click(); await __t.sleep(350);
    await __type('深蹲'); __t.modal().querySelector('.rn-also input').click(); await __pick('椅子深蹲');
    return { toast: __t.lastToast(), modals: document.querySelectorAll('#modal-root .modal').length, day: __day(), bad: __bad() }; }, D1);
  const after = await A.ev(async id => ({ mem: __mem(id), db: await __db('logs', id) }), L1id);
  const its = after.mem.items;
  check('G8a picking "椅子深蹲" with the other unknown run checked renames both: exerciseId, name and body parts from the exercise, "unnamed" removed, the Garmin key kept; the toast says so and the dialog closes',
    rn.toast === '已改成「椅子深蹲」' && rn.modals === 0 && [its[1], its[4]].every(i => i.exerciseId === 'gx-squat' && i.name === '椅子深蹲' && same(i.bodyParts, ['大腿前側', '臀部']) && !('unnamed' in i) && i.garmin === 'UNKNOWN') &&
    its[0].exerciseId === 'garmin-goblet-squat' && same(after.db, after.mem), { toast: rn.toast, its: its.map(i => [i.exerciseId, i.name, i.unnamed, i.garmin]) });
  check('G8b the page redraws in place: the balls read 椅子深蹲, the selected item\'s panel is now 椅子深蹲 with no rename button, the count stays 4 distinct exercises',
    same(rn.day.balls.map(b => b.name), ['高腳杯深蹲', '椅子深蹲', '平板支撐', '伏地挺身', '椅子深蹲', '傍晚慢跑']) && rn.day.panel.h2 === '椅子深蹲' && !rn.day.panel.rn && /^做了 4 個動作/.test(rn.day.sub) && !rn.bad.length, rn.day);
  await A.ev(() => __sync());
  c1 = await cloudLog(L1id);
  check('G8c the rename syncs like any other edit', !!c1 && c1.items.filter(i => i.unnamed).length === 0 && c1.items.filter(i => i.exerciseId === 'gx-squat').length === 2 && await A.ev(() => cloud.dirty.size) === 0, c1 && c1.items.map(i => [i.exerciseId, i.unnamed]));
  const L1now = after.mem;
  const want1 = bx([L0, L1now, L3], [A1, A2, A3]);
  const best1 = await A.ev(async () => { await __stats({ tab: 'best' }); await __row('s:gx-squat'); return { ...__best(), bad: __bad() }; });
  const sq1 = best1.rows.find(r => r.k === 's:gx-squat');
  check('G8d once renamed they count: 椅子深蹲\'s best is now the Garmin set (20 公斤 × 12 下), matching bests.mjs; its panel names the log "早上重訓（Garmin）"; the strength activity\'s best is unchanged',
    sq1 && sq1.text === '20 公斤 × 12 下' && sq1.text === want1.strength.find(s => s.exerciseId === 'gx-squat').text && /早上重訓（Garmin）/.test(best1.panel.text) && same(best1.panel.sets.slice(0, 1), ['第 1 組|12 下|20 公斤']) &&
    same(best1.rows.find(r => r.k === 'a:strength:longestTime'), st0) && !best1.bad.length, { sq1, panel: best1.panel && best1.panel.text });
  const hist = await A.ev(async () => { await __t.go('#/exercise/gx-squat'); return { rows: [...document.querySelectorAll('#main tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())), bad: __bad() }; });
  check('G8e the exercise\'s own history now includes the Garmin day', hist.rows.length === 2 && hist.rows.some(r => r.includes('早上重訓（Garmin）')) && !hist.bad.length, hist);
  /* 兩段（中間隔著平板支撐、伏地挺身）都改成椅子深蹲：那一天算做了一次，兩段的組都算；那一天還是分開的兩顆球（G8b） */
  const two = await A.ev(async id => {
    const its = __mem(id).items.filter(i => i.exerciseId === 'gx-squat'), want = setsText({ ...its[0], sets: its.flatMap(i => i.sets) });
    await __t.go('#/exercise/gx-squat');
    const tb = [...document.querySelectorAll('#main .ex-tabs .rtab')].find(b => b.firstChild.textContent === '紀錄'), head = tb ? `${tb.firstChild.textContent} ${tb.querySelector('small').textContent}` : '';
    const row = [...document.querySelectorAll('#main tbody tr')].map(r => [...r.children].map(c => c.textContent.trim())).find(r => r.includes('早上重訓（Garmin）'));
    await __stats({ tab: 'all', last: 'all', unit: 'ex', exId: 'gx-squat', detail: true });
    const p = __panel(), rows = [...document.querySelectorAll('.rsplit > .rpanel tbody tr')].map(r => r.innerText.replace(/\s+/g, ' ').trim());
    const tot = exerciseTotals().find(r => r.id === 'gx-squat');
    return { parts: its.length, n: its.reduce((k, i) => k + i.sets.length, 0), want, head, row, h2: document.querySelector('.rsplit > .rpanel h2').textContent, rows, sub: p.sub, tot: tot && { n: tot.n, count: tot.count }, bad: __bad() };
  }, L1id);
  check('G8f both renamed segments count: the exercise page\'s 紀錄 tab says "2 次" and its Garmin row lists every set of both segments; the each-exercise panel says "做過 2 次" with the same row and the newest-time line counts both; totals count the Garmin day once',
    two.parts === 2 && two.n === 5 && /^5 組：/.test(two.want) && two.head === '紀錄 2 次' && two.row && two.row[2] === two.want
    && two.h2 === '做過 2 次' && two.rows.some(r => r.includes(two.want)) && /5 組/.test(two.sub) && two.tot && two.tot.n === 2 && !two.bad.length, two);
  const wide2 = [];
  for (const [w, hh] of [[1728, 1000], [1280, 860], [390, 844]]) {
    await A.size(w, hh);
    const d = await A.ev(async x => { await __stats({ day: x, pick: 1 }); const o = { over: __t.overflow(), bad: __bad(), balls: __day().balls.map(b => b.name) }; __show(document.querySelector('.rsplit > .rpanel')); return o; }, D1);
    await sleep(200); await A.shot(path.join(OUT, `renamed-day-${w}.png`));
    const h = await A.ev(async () => { exTabNext = 'rec'; await __t.go('#/exercise/gx-squat'); const t = document.querySelector('#main #exp-rec .tbl'); if (t) t.scrollIntoView(); return { over: __t.overflow(), bad: __bad() }; });
    await sleep(200); await A.shot(path.join(OUT, `renamed-history-${w}.png`));
    wide2.push({ w, d, h });
  }
  await A.size(1728, 1000);
  check('G8g at 1728, 1280 and 390 wide, after the rename: the day still shows the two 椅子深蹲 segments as two balls in their order, and the exercise page with the combined row fits the width with no "undefined"/"NaN"',
    wide2.every(x => !x.d.over && !x.d.bad.length && x.d.balls.filter(n => n === '椅子深蹲').length === 2 && x.d.balls.indexOf('椅子深蹲') < x.d.balls.indexOf('平板支撐') && x.d.balls.lastIndexOf('椅子深蹲') > x.d.balls.indexOf('伏地挺身') && !x.h.over && !x.h.bad.length), wide2);

  /* ---------- 改名稱：從修改這一天，打一個新名稱（新增動作） ---------- */
  const nw = await A.ev(async d => { await __stats({ day: d, detail: true }); const c = __card('午間重訓（Garmin）');
    __item(c, '未辨識的動作 1').querySelector('.rn-b').click(); await __t.sleep(350);
    const a = __modalInfo(); await __type('彈力帶外旋'); const b = __modalInfo(); await __t.click('新增動作', __t.modal()); await __t.sleep(300);
    const m = __t.modal(), inp = m.querySelectorAll('input.input'), pre = inp[0].value; inp[1].value = '肩膀'; const title = m.querySelector('.modal-head h2').textContent;
    await __t.click('儲存', m); await __t.sleep(700);
    const ex = [...S.exercises.values()].find(e => e.name === '彈力帶外旋');
    return { a, b, pre, title, modals: document.querySelectorAll('#modal-root .modal').length, toasts: __toasts.slice(-2), ex: ex ? JSON.parse(JSON.stringify(ex)) : null, card: __cardInfo('午間重訓（Garmin）'), bad: __bad() }; }, D2);
  const l3 = await A.ev(async id => ({ mem: __mem(id), db: await __db('logs', id) }), L3.id), it3 = l3.mem.items[1];
  check('G9a only unknown run in its log: no "一起改" list; nothing matches the typed name, so the only row is "用這個名稱"; "新增動作" still opens the normal new-exercise dialog with that name filled in',
    nw.a.title === '未辨識的動作 1｜改成哪個動作' && nw.a.also.length === 0 && same(nw.b.picks, ['彈力帶外旋|用這個名稱']) && nw.title === '新增動作' && nw.pre === '彈力帶外旋', { a: nw.a.also, b: nw.b.picks, title: nw.title, pre: nw.pre });
  check('G9b saving creates the exercise (as the page normally does) and renames the item to it, body parts included; both dialogs close and in the redrawn card the name itself is the button instead of "改名稱"',
    nw.ex && /^custom-/.test(nw.ex.id) && same(nw.ex.bodyParts, ['肩膀']) && nw.modals === 0 && same(nw.toasts, ['已儲存', '已改成「彈力帶外旋」']) && it3.exerciseId === nw.ex.id && it3.name === '彈力帶外旋' && same(it3.bodyParts, ['肩膀']) && !('unnamed' in it3) && it3.garmin === 'UNKNOWN' &&
    same(l3.db, l3.mem) && nw.card.items[1].name === '彈力帶外旋' && !nw.card.items[1].rn && nw.card.items[1].swap && !nw.bad.length, { ex: nw.ex, it3, toasts: nw.toasts, card: nw.card && nw.card.items });
  await A.ev(() => __sync());
  const c3 = await cloudLog(L3.id), cx = nw.ex ? await cloudEx(nw.ex.id) : null;
  check('G9c the new exercise and the renamed log both sync', !!c3 && c3.items[1].exerciseId === (nw.ex && nw.ex.id) && !!cx && cx.name === '彈力帶外旋' && await A.ev(() => cloud.dirty.size) === 0, { c3: c3 && c3.items.map(i => i.exerciseId), cx });

  /* ---------- 紀錄刪掉：那一筆活動照原本的樣子出現 ---------- */
  const del = await A.ev(async (d, id) => { await __stats({ day: d, detail: true }); const c = __card('午間重訓（Garmin）');
    await __t.click('刪除這筆紀錄', c); const ask = __t.modal(); if (!ask) throw new Error('沒有問要不要刪'); await __t.click('刪除', ask); await __t.sleep(600);
    return { day: __day(), has: S.logs.has(id), act: S.activities.has('garmin-91000003'), bad: __bad() }; }, D2, L3.id);
  check('G10a deleting the Garmin log brings its activity back as its own blue ball (and into the summary); the activity itself is untouched',
    !del.has && del.act && same(del.day.balls.map(b => b.act), ['strength']) && del.day.balls[0].name === '午間重訓' && del.day.logact.length === 0 && /重訓/.test(del.day.sub) && !del.bad.length, del.day);
  const best2 = await A.ev(async () => { await __stats({ tab: 'best' }); return __best(); });
  check('G10b the activity\'s own best stays the same after the log is gone', same(best2.rows.find(r => r.k === 'a:strength:longestTime'), st0), best2.rows.filter(r => r.k.startsWith('a:strength')));
  await A.ev(() => __sync());
  check('G10c the deletion syncs', (await cloudLog(L3.id)) === null && !!(await admin(`users/${uid}/activities/${docId(A3.id)}`)).length, null);

  check('G11 no page errors', A.errs.length === 0, A.errs);
  await A.close(); await srvA.close(); await be.close();
  console.log(`\n${pass} 項過、${fail} 項沒過`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.log('CRASH ' + (e && e.stack || e)); process.exit(1); });

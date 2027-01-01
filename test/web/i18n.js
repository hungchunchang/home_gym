// 多國語言：中文的人看到的跟以前一模一樣；英文、日文每個字都有翻譯（表在 i18n/en.json、ja.json），英文畫面上除了自己的資料沒有中文。
// 語言：網址 ?lang= 最優先，再來是設定（記在這台裝置，登入時跟著帳號），最後看瀏覽器（不是中文、日文就英文）。換語言整頁重新載入。
// 設定頁最上面「語言與單位」：語言（繁體中文／English／日本語，手機上直排）、重量單位（公斤／磅，距離跟著換公里／英里）；
// 存的一律是公斤、公里，只有顯示和輸入換算；給 AI、指令列的文字一律是公斤。電腦右上角有語言鈕，手機在 ☰ 選單裡。
// 從 cli 抄過來的那幾段（課表檢查、活動表、個人最佳）寫出來的中文在畫面上換掉；動作庫的名稱和做法跟著語言；日文的訓練畫面在手機上不會超出去。
// 開本機的網頁 + 本機的後端（只為了有帳號那一條；不登入）。瀏覽器是靜音的無頭 Chrome（--lang=zh-TW），語音朗讀整個擋掉。
//   node test/web/i18n.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open, sleep } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const fs = require('fs');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('i18n');
const PORT = +(process.env.CF_PORT || 9790);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false, paused: false } }); } catch (e) {}`;
const NO_DIALOG = `window.__dlg = []; for (const k of ['alert', 'confirm', 'prompt']) window[k] = (...a) => { window.__dlg.push(k + ':' + String(a[0])); return k === 'confirm' ? true : null; };`;
const PRE = `(() => { ${NO_VOICE} ${NO_DIALOG} })();`;
const DAY = '2026-12-08';

const TOOLS = () => {
  const txt = e => e ? e.textContent.replace(/\s+/g, ' ').trim() : null;
  window.__txt = txt;
  window.__calm = async () => { await __t.frames(2); let y = NaN; await __t.until(async () => { if (scrollY === y) return true; y = scrollY; await __t.frames(1); return false; }, 2000, 0); };
  window.__settings = async () => { await __t.go('#/settings'); await __t.until(() => document.querySelector('#lang-card .seg')); await __t.sec('lang'); await __calm(); };
  window.__card = () => { const c = document.querySelector('#lang-card'); const segs = [...c.querySelectorAll('.seg')];
    return { first: document.querySelector('#main .card') === c, h2: [...document.querySelectorAll('#main .card h2')].slice(0, 2).map(txt), labels: [...c.querySelectorAll('.set-line .label')].map(txt),
      segs: segs.map(s => [...s.children].map(b => txt(b) + (b.classList.contains('on') ? '*' : ''))), langs: [...segs[0].children].map(b => b.lang) }; };
  /* 換語言會整頁重新載入：先回來，再按 */
  window.__pickLang = label => { const b = [...document.querySelectorAll('#lang-card .seg')[0].children].find(x => txt(x) === label); setTimeout(() => b.click(), 30); return !!b; };
  window.__pick = async (seg, label) => { const b = [...document.querySelectorAll('#lang-card .seg')[seg].children].find(x => txt(x) === label); b.click(); await __t.idle(150); };
  window.__plan = async id => { await __t.go('#/plan/' + id); await __t.until(() => document.querySelector('#main .rx')); await __calm(); return [...document.querySelectorAll('#main .rx')].map(txt); };
  window.__adjW = async id => { await __t.go(`#/plan/${id}/edit`); await __t.until(() => document.querySelector('#main [data-adj]')); document.querySelector('#main [data-adj]').click(); await __t.until(() => __t.modal()); await __t.idle(150);
    const st = [...__t.modal().querySelectorAll('.set-line')].find(l => txt(l.querySelector('.label')) === $t('重量')).querySelector('.stepper');
    return { v: st.querySelector('input').value, unit: txt(st.querySelector('.st-unit')), plus: () => st.querySelectorAll('.st-btn')[1].click() }; };
  window.__stats = async day => {
    Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, jump: false, pick: 0, day });
    const old = document.querySelector('#main > *');
    if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh();
    await __t.until(() => document.querySelector('#main > *') !== old); await __calm();
    const b = [...document.querySelectorAll('.rdone-it')].find(x => txt(x.querySelector('b')) === '啞鈴彎舉'); b.click(); await __calm();
    return [...document.querySelectorAll('.rsplit > .rpanel .rset')].map(r => txt(r));
  };
  /* 主要幾頁：字有沒有空掉、有沒有沒填的 {名稱}、undefined、NaN */
  /* 看得到的字裡還有中文的（自己的資料不算：課表、動作的名稱這些是自己打的；語言選項本來就用各自的語言寫） */
  window.__USER = ['負重的課表', '啞鈴彎舉', '手臂', '手肘貼著身體'];
  window.__han = (root = document.querySelector('#main')) => { const out = [];
    const walk = n => { for (const c of n.childNodes) { if (c.nodeType === 3) { const p = c.parentElement, t = c.textContent.trim();
      if (t && p.offsetParent !== null && !p.closest('[lang]:not(html)') && /[\u3400-\u9fff]/.test(__USER.reduce((x, u) => x.split(u).join(''), t))) out.push(t.slice(0, 50)); }
      else if (c.nodeType === 1 && !['SCRIPT', 'STYLE'].includes(c.tagName)) walk(c); } };
    walk(root); return [...new Set(out)].slice(0, 8); };
  window.__screens = async () => {
    const out = {};
    for (const r of ['#/', '#/plans', '#/library', '#/stats', '#/settings', '#/about']) {
      await __t.go(r); await __t.until(() => document.querySelector('#main > *')); await __calm();
      const t = txt(document.querySelector('#main'));
      out[r] = { len: t.length, holes: (t.match(/\{[\w$]+\}/g) || []).slice(0, 3), bad: (t.match(/undefined|NaN|\[object/g) || []).slice(0, 3), han: __han() };
    }
    out.tabs = [...document.querySelectorAll('#tabs .tab:not([hidden]) .lbl')].map(txt);
    out.tabsHan = __han(document.querySelector('#tabs'));
    return out;
  };
};
const SEED = async day => {
  const p = await commitPlanImport(validatePlan({ schema: 'workout-plan/v1', title: '負重的課表', weekOf: '2026-12-07', notes: '',
    exercises: [{ id: 'i18n-curl', name: '啞鈴彎舉', bodyParts: ['手臂'], description: '手肘貼著身體' }],
    sessions: [{ title: '手臂', day: 'tue', items: [{ exerciseId: 'i18n-curl', sets: 2, reps: 10, weightKg: 10, restSec: 60 }] }] }));
  const plan = S.plans.get(p.id), se = plan.sessions[0], at = day + 'T04:00:00.000Z', x = se.items[0];
  const log = { id: 'i18n-log', planId: plan.id, sessionId: se.id, planTitle: plan.title, sessionTitle: se.title, date: day, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true,
    items: [{ exerciseId: x.exerciseId, name: '啞鈴彎舉', bodyParts: ['手臂'], planned: { sets: 2, reps: 10, durationSec: null, perSide: false, weightKg: 10, restSec: 60, note: '' },
      phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, note: '',
      sets: [10, 12.5].map(w => ({ startedAt: at, endedAt: at, elapsedSec: 30, reps: 10, durationSec: null, weightKg: w })) }] };
  S.logs.set(log.id, log); await DB.put('logs', log);
  return p.id;
};
/* 網頁自己重新載入（換語言）之後：等新的網頁好了，把小工具裝回去 */
const settle = async (P, lang) => {
  for (let i = 0; i < 300; i++) {
    const ok = await P.ev(l => document.documentElement.lang === l && typeof S !== 'undefined' && !!S.settings && !!document.querySelector('#main > *') && !!document.querySelector('#lang-d'), lang).catch(() => false);
    if (ok) break; await sleep(50);
  }
  await P.inject(); await P.ev(TOOLS);
};
const DATES = () => { const d = new Date(2026, 11, 8);
  return [fmtMD(d), fmtMDs(d), fmtYMD(d), fmtYMDs(d), fmtYM(d), fmtMon(11), wdOf(d), wdWeek(d), wdLong(d), dayName('mon')]; };
const STATE = () => ({ LANG, html: document.documentElement.lang, saved: localStorage.getItem('homegym-lang'), set: S.settings.lang, font: getComputedStyle(document.body).fontFamily.split(',')[0].replace(/"/g, '').trim() });

(async () => {
  const be = await backend(PORT);
  const srv = await front(DEPLOY_DIR, be.url);
  const P = await open(srv.url + '/', 'i18n', { pre: PRE, plans: 0 });
  await P.ev(TOOLS);
  const plan = await P.ev(SEED, DAY);

  /* ---------- 中文：跟以前一樣 ---------- */
  let st = await P.ev(STATE);
  check('Z1 a Chinese browser gets Chinese: <html lang="zh-Hant">, the same font as before, nothing saved yet', st.LANG === 'zh' && st.html === 'zh-Hant' && st.font === 'PingFang TC' && st.saved === null && st.set === null, st);
  let dates = await P.ev(DATES);
  check('Z2 dates in Chinese are written exactly as before (12 月 8 日, 12/8, 2026 年 12 月 8 日, 2026/12/8, 2026 年 12 月, 12 月, 二, 週二, 星期二, 週一)',
    same(dates, ['12 月 8 日', '12/8', '2026 年 12 月 8 日', '2026/12/8', '2026 年 12 月', '12 月', '二', '週二', '星期二', '週一']), dates);
  const tz = await P.ev(() => [$t('取消'), $t('第 {0} 組', { 0: 2 }), $t('{name} 已連上', {}), $c('沒有肌力動作')]);
  check('Z3 in Chinese $t gives the Chinese text back, fills {名稱}, and leaves a name it was not given as it is; $c leaves the copied Chinese alone', same(tz, ['取消', '第 2 組', '{name} 已連上', '沒有肌力動作']), tz);
  const want = [...JSON.parse(fs.readFileSync(path.join(__dirname, '../../i18n/zh.json'), 'utf8')), ...JSON.parse(fs.readFileSync(path.join(__dirname, '../../i18n/data.json'), 'utf8'))];
  const tabs = await P.ev(() => ({ en: I18N.en, ja: I18N.ja }));
  const missing = L => [...new Set(want)].filter(k => typeof tabs[L][k] !== 'string' || (tabs[L][k] === '' && k.trim() !== '' && !['家裡健身', '個', '則', '都', ' 日'].includes(k)));
  check('T1 every text on the page (and every text the copied cli blocks write) has an English and a Japanese translation', !missing('en').length && !missing('ja').length && Object.keys(tabs.en).length === new Set(want).size && Object.keys(tabs.ja).length === new Set(want).size,
    { en: missing('en').slice(0, 5), ja: missing('ja').slice(0, 5), n: [new Set(want).size, Object.keys(tabs.en).length, Object.keys(tabs.ja).length] });

  /* ---------- 設定：語言與單位 ---------- */
  await P.ev(() => __settings());
  let card = await P.ev(() => __card());
  check('S1 settings start with 「語言與單位」, then 「顯示與提示」: 語言 繁體中文 / English / 日本語 (each written in its own language), 重量單位 公斤 / 磅 and 肌肉名稱 俗名在前 / 正確名稱在前, set to 繁體中文, 公斤 and 俗名在前',
    card.first && same(card.h2, ['語言與單位', '顯示與提示']) && same(card.labels, ['語言', '重量單位', '肌肉名稱']) && same(card.segs, [['繁體中文*', 'English', '日本語'], ['公斤*', '磅'], ['俗名在前*', '正確名稱在前']]) && same(card.langs, ['zh-Hant', 'en', 'ja']), card);
  const sync = await P.ev(() => [SYNC_SETTINGS.includes('lang'), SYNC_SETTINGS.includes('wUnit'), DEFAULT_SETTINGS.lang, DEFAULT_SETTINGS.wUnit]);
  check('S2 language and weight unit follow the account (in the synced settings); by default no language is chosen (the browser decides) and the unit is 公斤', same(sync, [true, true, null, 'kg']), sync);

  /* ---------- 公斤／磅 ---------- */
  let rx = await P.ev(id => __plan(id), plan);
  let rec = await P.ev(d => __stats(d), DAY);
  const kgText = await P.ev(() => [fmtW(10), distShow(5000), distShow(800), derivedText(PACE_KM, 300) === durationText(300) + '／公里', derivedText(ACTIVITY_TABLE.types.cycling.derived, 20)]);
  check('K1 in 公斤 (the default) everything reads as before: the plan says 10 公斤, the record 10 公斤 then 12.5 公斤, 5 公里, 800 公尺, pace per 公里, 20 公里／小時',
    rx.some(t => t.includes('・10 公斤')) && !rx.join().includes('磅') && rec.join(' ').includes('10 公斤') && rec.join(' ').includes('12.5 公斤')
    && same(kgText, ['10 公斤', '5 公里', '800 公尺', true, '20 公里／小時']), { rx, rec, kgText });
  await P.ev(() => __settings()); await P.ev(() => __pick(1, '磅'));
  const saved = await P.ev(async () => (await DB.get('kv', 'settings')).wUnit);
  rx = await P.ev(id => __plan(id), plan);
  rec = await P.ev(d => __stats(d), DAY);
  const lbText = await P.ev(() => [fmtW(10), distShow(5000), distShow(800), derivedText(PACE_KM, 300) === durationText(483) + '／英里', derivedText(ACTIVITY_TABLE.types.cycling.derived, 20)]);
  const ai = await P.ev(id => { const p = S.plans.get(id); return [rxText(p.sessions[0].items[0]), p.sessions[0].items[0].weightKg]; }, plan);
  check('K2 choose 磅: saved, the plan says 22 磅, the record 22 磅 then 27.6 磅, distances in 英里 (3.11 英里; short ones stay 公尺), pace per 英里, 12.4 英里／小時',
    saved === 'lb' && rx.some(t => t.includes('・22 磅')) && !rx.join().includes('公斤') && rec.join(' ').includes('22 磅') && rec.join(' ').includes('27.6 磅') && !rec.join(' ').includes('公斤')
    && same(lbText, ['22 磅', '3.11 英里', '800 公尺', true, '12.4 英里／小時']), { saved, rx, rec, lbText });
  check('K3 what goes to the AI and the command line is still kilograms (10 公斤), and the plan still stores weightKg 10', ai[0].includes('10 公斤') && ai[1] === 10, ai);
  const adj = await P.ev(async id => { const a = await __adjW(id); const before = { v: a.v, unit: a.unit }; a.plus(); await __t.idle(100);
    const st = [...__t.modal().querySelectorAll('.set-line')].find(l => __txt(l.querySelector('.label')) === '重量').querySelector('.stepper');
    return { before, after: st.querySelector('input').value }; }, plan);
  check('K4 the plan editor asks for the weight in 磅 (22, and + adds 1 磅 → 23)', same(adj, { before: { v: '22', unit: '磅' }, after: '23' }), adj);
  await P.ev(() => __t.modal() && __t.modal().querySelector('.modal-x').click());
  const round = await P.ev(() => [0.5, 2.5, 10, 12.5, 100].map(kg => Math.abs(wToKg(wFromKg(kg)) - kg) < 0.05).every(Boolean) && wToKg(23) > 10.4 && wToKg(23) < 10.45);
  check('K5 磅 typed in is stored as kilograms (23 磅 → 10.43 公斤) and kilograms shown in 磅 come back the same (within 0.05 公斤)', round === true, round);
  await P.ev(() => __settings()); await P.ev(() => __pick(1, '公斤'));
  rx = await P.ev(id => __plan(id), plan);
  check('K6 back to 公斤: the plan reads in 公斤 again', rx.some(t => / 公斤/.test(t)) && !rx.join().includes('磅'), rx);

  /* ---------- 換語言 ---------- */
  await P.ev(() => localStorage.setItem('homegym-lang', 'ja')); await P.reload(); await settle(P, 'ja');
  st = await P.ev(STATE); dates = await P.ev(DATES);
  check('L1 a language saved on this device wins over the browser: 日本語, <html lang="ja">, a Japanese font, dates and weekdays from the browser (12月8日, 火, 火曜日)',
    st.LANG === 'ja' && st.html === 'ja' && st.font === 'Hiragino Sans' && dates[0] === '12月8日' && dates[6] === '火' && dates[8] === '火曜日', { st, dates });
  let scr = await P.ev(() => __screens());
  const okScreens = s => Object.entries(s).filter(([k]) => k[0] === '#').every(([, v]) => v.len > 0 && !v.holes.length && !v.bad.length) && s.tabs.length >= 6 && s.tabs.every(Boolean);
  check('L2 in Japanese every screen is filled: no blank screen or menu item, no unfilled {名稱}, no undefined / NaN; the menu is in Japanese (トレーニング, メニュー表…)', okScreens(scr) && scr.tabs[0] === 'トレーニング' && scr.tabs[1] === 'メニュー表', scr);
  await P.ev(() => __settings()); await P.ev(() => __pickLang('English')); await settle(P, 'en');
  st = await P.ev(STATE); dates = await P.ev(DATES);
  check('L3 choosing English in settings reloads in English and saves it on the device and in the settings (which follow the account): Dec 8, Tue',
    st.LANG === 'en' && st.html === 'en' && st.saved === 'en' && st.set === 'en' && dates[0] === 'Dec 8' && dates[6] === 'Tue' && !/[?&]lang=/.test(await P.ev(() => location.search)), { st, dates });
  scr = await P.ev(() => __screens());
  check('L4 in English every screen is filled, the menu is English, and no Chinese is left on the main screens (training, plans, exercises, records, settings, help) apart from my own data',
    okScreens(scr) && scr.tabs[0] === 'Training' && !scr.tabsHan.length && Object.entries(scr).filter(([k]) => k[0] === '#').every(([, v]) => !v.han.length), scr);
  const tr = await P.ev(() => { const r = [$t('取消'), $t('第 {0} 組', { 0: 2 }), $t('{n} 組', { n: 1 }), $t('{n} 組', { n: 3 })]; const keep = I18N.en['取消']; delete I18N.en['取消']; r.push($t('取消')); I18N.en['取消'] = keep; return r; });
  check('L5 the translation is used and {名稱} is filled (Cancel, Set 2), one of something is singular in English (1 set, 3 sets); a text missing from the table shows the Chinese instead of a blank', same(tr, ['Cancel', 'Set 2', '1 set', '3 sets', '取消']), tr);

  /* ---------- 英文：抄過來的那幾段、單位、動作庫、給 AI 的話 ---------- */
  const plan2 = await P.ev(() => { const v = validatePlan({ schema: 'workout-plan/v1', title: 'x', weekOf: '2026-12-07', notes: '', exercises: [{ id: 'i18n-st', name: 'Stretch', bodyParts: ['腳踝'], description: '' }],
    sessions: [{ title: 'a', day: 'mon', items: [{ exerciseId: 'i18n-st', sets: 1, durationSec: 30, restSec: 30 }] }] });
    const g = planGaps(v.plan, id => S.exercises.get(id) || [...v.defs.values()].find(d => v.idMap.get(d.id) === id)); const a = { id: 'a1', type: 'running', date: '2026-12-08', durationSec: 1800, distanceM: 5000, elevGainM: 30, avgHr: 140 };
    return { gaps: g.flatMap(x => [$c(x.label), $c(x.text), $c(x.fix)]).filter(Boolean), rows: actRows(a).map(r => r.join(' ')), part: $c('腳踝'), act: actLabel(a) }; });
  check('E1 what the copied cli blocks write is shown in English: the plan check (No strength exercises…), the activity rows (Distance 5 km…), body parts (Ankles)',
    plan2.gaps.length > 0 && plan2.gaps.concat(plan2.rows, [plan2.part, plan2.act]).every(t => !/[\u3400-\u9fff]/.test(t)) && plan2.part === 'Ankles' && plan2.rows.some(r => r.includes('5 km')), plan2);
  const bests = await P.ev(async () => { await __t.go('#/stats'); await __t.until(() => document.querySelector('.rtop .rbest-b')); document.querySelector('.rtop .rbest-b').click(); await __t.idle(300); await __calm();
    return { h1: __txt(document.querySelector('.rbig h1')), han: __han() }; });
  check('E2 personal bests are in English (apart from the exercise name)', /personal best/.test(bests.h1) && !bests.han.length, bests);
  rec = await P.ev(d => __stats(d), DAY);
  check('E3 the record of a day is in English: Set 1 … reps · kg', rec.length === 2 && rec.every(t => /reps/.test(t) && /kg/.test(t) && !/[\u3400-\u9fff]/.test(t)), rec);
  await P.ev(() => __settings()); await P.ev(() => __pick(1, 'lb'));
  const enLb = await P.ev(async id => { const a = await __adjW(id); const before = { v: a.v, unit: a.unit }; a.plus(); await __t.idle(100);
    const st = [...__t.modal().querySelectorAll('.set-line')].find(l => __txt(l.querySelector('.label')) === $t('重量')).querySelector('.stepper');
    const after = st.querySelector('input').value; __t.modal().querySelector('.modal-x').click(); await __t.idle(150);
    return { before, after, kg: S.plans.get(id).sessions[0].items[0].weightKg, dist: [distShow(5000), distShow(800), elevShow(100)] }; }, plan);
  check('E4 in English with lb: the plan editor asks for 22 lb and + gives 23 lb (stored as kilograms); distances read 3.11 mi, short ones 800 m, climbs 328 ft (there is no place on the web page to type a distance: activities come from the command line or the AI)',
    same(enLb.before, { v: '22', unit: 'lb' }) && enLb.after === '23' && same(enLb.dist, ['3.11 mi', '800 m', '328 ft']), enLb);
  await P.ev(() => __settings()); await P.ev(() => __pick(1, 'kg'));
  const pr = await P.ev(() => { const t = buildPrompt(); return { end: t.endsWith(REPLY_IN.en), zh: /課表/.test(t) }; });
  check('E5 the text for the AI stays Chinese and ends with one line asking for the reply (and the plan text) in English', pr.end && pr.zh, pr);
  const cat = await P.ev(async () => { const c = CAT.items.find(x => x.ja && Array.isArray(x.jaSteps) && x.steps.length); await __t.go('#/catalog/' + c.id); await __t.until(() => document.querySelector('#main h1')); await __calm();
    const ol = document.querySelector('#main details ol'); return { name: catName(c) === c.en, h1: __txt(document.querySelector('#main h1')) === c.en, step: __txt(ol.querySelector('li')) === c.steps[0], lang: ol.lang, han: __han(),
      lib: await (async () => { await __t.go('#/library'); await __t.until(() => document.querySelector('#main select')); return [...document.querySelectorAll('#main select option')].map(o => o.textContent).filter(t => /[\u3400-\u9fff]/.test(t)); })() }; });
  check('E6 the exercise library in English: English name and steps, and the body part / equipment filters have no Chinese', cat.name && cat.h1 && cat.step && cat.lang === 'en' && !cat.han.length && !cat.lib.length, cat);
  for (const [w, hh] of [[1728, 1000], [390, 844]]) {
    await P.size(w, hh); await sleep(150);
    for (const [name, r] of [['home', '#/'], ['plan', '#/plan/' + plan], ['library', '#/library'], ['settings', '#/settings']]) {
      await P.ev(async r => { await __t.go(r); await __t.until(() => document.querySelector('#main > *')); await __calm(); document.querySelector('#toast-root').replaceChildren(); }, r);
      await P.shot(path.join(OUT, `en-${name}-${w}.png`));
    }
    await P.ev(d => __stats(d), DAY); await P.shot(path.join(OUT, `en-records-${w}.png`));
  }
  await P.size(1728, 1000); await sleep(150);
  await P.ev(async () => { S.settings.lang = 'ja'; await saveSettings(); setTimeout(applySettings, 30); }); await settle(P, 'ja');
  st = await P.ev(STATE);
  check('L6 when the settings brought by the account say another language (日本語), the page switches to it and remembers it on this device', st.LANG === 'ja' && st.saved === 'ja' && st.set === 'ja', st);
  await P.ev(() => __settings()); await P.ev(() => __pickLang('繁體中文')); await settle(P, 'zh-Hant');
  st = await P.ev(STATE); dates = await P.ev(DATES);
  check('L7 back to 繁體中文: Chinese again, dates as before', st.LANG === 'zh' && st.saved === 'zh' && st.set === 'zh' && dates[0] === '12 月 8 日' && dates[7] === '週二', { st, dates });

  /* ---------- 網址 ?lang= 最優先 ---------- */
  const E = await open(srv.url + '/?lang=en', 'i18n-url', { pre: PRE, plans: 0 });
  await E.ev(TOOLS);
  await E.ev(() => localStorage.setItem('homegym-lang', 'ja')); await E.reload(); await settle(E, 'en');
  await E.ev(async () => { S.settings.lang = 'ja'; await saveSettings(); setTimeout(applySettings, 30); }); await sleep(400); await settle(E, 'en');
  st = await E.ev(STATE);
  check('U1 ?lang=en wins over the device and the settings (both 日本語) and the page does not keep reloading', st.LANG === 'en' && st.html === 'en' && st.font !== 'PingFang TC', st);
  await E.close();

  /* ---------- 日文：動作庫、手機上的訓練畫面 ---------- */
  const J = await open(srv.url + '/?lang=ja', 'i18n-ja', { pre: PRE, plans: 0 });
  await J.ev(TOOLS);
  const jplan = await J.ev(SEED, DAY);
  const jcat = await J.ev(async () => { const c = CAT.items.find(x => x.ja && Array.isArray(x.jaSteps) && x.steps.length); await __t.go('#/catalog/' + c.id); await __t.until(() => document.querySelector('#main h1')); await __calm();
    const ol = document.querySelector('#main details ol');
    return { h1: __txt(document.querySelector('#main h1')) === c.ja, sub: __txt(document.querySelector('#main .page-head .muted')) === c.en, step: __txt(ol.querySelector('li')) === c.jaSteps[0], lang: ol.lang, n: ol.children.length === c.steps.length, zh: Array.isArray(c.zhSteps) && c.zhSteps.length === c.steps.length }; });
  check('J1 the exercise library in Japanese: the Japanese name with the English one under it, and the Japanese steps (same number as the English ones)', jcat.h1 && jcat.sub && jcat.step && jcat.lang === 'ja' && jcat.n && jcat.zh, jcat);
  const jtr = {};
  for (const [w, hh] of [[390, 844], [1280, 800], [1728, 1000]]) {
    await J.size(w, hh); await sleep(150);
    jtr[w] = await J.ev(async id => { if (!document.querySelector('.tr-set')) { const p = S.plans.get(id); startSession(p, p.sessions[0]); } await __t.until(() => document.querySelector('.tr-set')); await __calm();
      const set = document.querySelector('.tr-set'), btn = document.querySelector('.tr-panel .big-btn'), r = set.getBoundingClientRect(), panel = document.querySelector('.tr-panel').getBoundingClientRect();
      return { over: __t.overflow(), set: __txt(set), fits: set.scrollWidth <= set.clientWidth + 1 && r.right <= panel.right + 1, btn: btn.scrollWidth <= btn.clientWidth + 1, big: getComputedStyle(set.querySelector('.n')).fontSize > getComputedStyle(set.querySelector('.w')).fontSize }; }, jplan);
    await J.shot(path.join(OUT, `ja-train-${w}.png`));
  }
  check('J2 the Japanese training screen says 「セット 1」 with only the number large, and nothing sticks out at 390, 1280 and 1728', Object.values(jtr).every(x => x.over <= 0 && x.fits && x.btn && x.set === 'セット 1'), jtr);
  await J.ev(async () => { const l = [...S.logs.values()].find(x => x.status !== 'done'); if (l) { S.logs.delete(l.id); await DB.del('logs', l.id); } location.hash = '#/'; await __t.idle(300); });
  for (const [w, hh] of [[1728, 1000], [390, 844]]) {
    await J.size(w, hh); await sleep(150);
    for (const [name, r] of [['home', '#/'], ['plan', '#/plan/' + jplan], ['library', '#/library'], ['settings', '#/settings']]) {
      await J.ev(async r => { await __t.go(r); await __t.until(() => document.querySelector('#main > *')); await __calm(); document.querySelector('#toast-root').replaceChildren(); }, r);
      await J.shot(path.join(OUT, `ja-${name}-${w}.png`));
    }
    await J.ev(d => __stats(d), DAY); await J.shot(path.join(OUT, `ja-records-${w}.png`));
  }
  const jover = await J.ev(async () => { const o = {}; for (const r of ['#/', '#/plans', '#/library', '#/stats', '#/settings', '#/about']) { await __t.go(r); await __t.until(() => document.querySelector('#main > *')); await __calm(); o[r] = __t.overflow(); } return o; });
  check('J3 Japanese screens do not stick out sideways on a phone', Object.values(jover).every(v => v <= 0), jover);
  if (J.errs.length) check('J4 no errors on the Japanese page', false, J.errs);
  await J.close();

  /* ---------- 版面：電腦右上角的語言鈕、手機 ☰ 裡的語言、設定直排 ---------- */
  const over = {};
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await P.size(w, hh); await sleep(150);
    await P.ev(() => __settings());
    over[w] = await P.ev(() => __t.overflow());
    await P.ev(() => document.querySelector('#toast-root').replaceChildren());
    await P.shot(path.join(OUT, `settings-${w}.png`));
  }
  await P.size(1728, 1000); await sleep(150);
  const desk = await P.ev(async () => { const b = document.querySelector('#lang-d'), a = document.querySelector('#acct-d'); const rb = b.getBoundingClientRect(), ra = a.getBoundingClientRect();
    b.click(); await __t.idle(100); const items = [...document.querySelectorAll('.lang-mm .mm-it')].map(__txt); const r = { vis: rb.width > 0, left: rb.right <= ra.left + 1, top: Math.abs(rb.top - ra.top) < 2, items, label: __txt(b) };
    return r; });
  await P.shot(path.join(OUT, 'lang-menu-1728.png'));
  await P.ev(() => document.querySelector('#lang-d').click());
  check('D1 on a computer the language button sits top right, left of 登入, showing 繁體中文; it opens a menu 繁體中文 / English / 日本語', desk.vis && desk.left && desk.top && desk.label === '繁體中文' && same(desk.items, ['繁體中文', 'English', '日本語']), desk);
  await P.size(390, 844); await sleep(150);
  await P.ev(() => __settings());
  const phone = await P.ev(async () => { const bs = [...document.querySelectorAll('#lang-card .seg-lang button')].map(b => b.getBoundingClientRect());
    const vertical = bs.every((r, i) => !i || (Math.abs(r.left - bs[0].left) < 1 && r.top > bs[i - 1].top));
    const hidden = document.querySelector('#lang-d').getBoundingClientRect().width === 0;
    const m = document.querySelector('#lang-m'), a = document.querySelector('#acct-m'), bar = document.querySelector('#topbar .tb-in');
    const rm = m.getBoundingClientRect(), ra = a.getBoundingClientRect(), rbar = bar.getBoundingClientRect();
    const inBar = rm.width > 0 && rm.right <= ra.left + 1 && rm.top >= rbar.top && rm.bottom <= rbar.bottom + 1 && Math.abs((rm.top + rm.bottom) / 2 - (ra.top + ra.bottom) / 2) < 2 && ra.right <= innerWidth + 1;
    m.click(); await __t.idle(100);
    const items = [...document.querySelectorAll('.lang-mb .mm-it')].map(__txt);
    const lr = document.querySelector('.lang-mb .mm-list').getBoundingClientRect(), menuIn = lr.left >= 0 && lr.right <= innerWidth + 1;
    m.click(); await __t.idle(100);
    document.querySelector('#menu-btn').click(); await __t.idle(300);
    const noDrawer = !document.querySelector('#drawer .seg, #drawer .lang-mb, #drawer .lang-mm');
    return { vertical, hidden, inBar, items, menuIn, noDrawer, over: __t.overflow() }; });
  await P.shot(path.join(OUT, 'drawer-390.png'));
  await P.ev(async () => { document.querySelector('#drawer-x').click(); await __t.idle(300); });
  await P.ev(async () => { document.querySelector('#lang-m').click(); await __t.idle(100); });
  await P.shot(path.join(OUT, 'lang-menu-390.png'));
  await P.ev(async () => { document.querySelector('#lang-m').click(); await __t.idle(100); });
  check('D2 on a phone the language choices in settings are a vertical list, the desktop language button is hidden, the top bar has a globe button just left of the account button that opens ✓ 繁體中文 / English / 日本語, and the ☰ menu has no language choices',
    phone.vertical && phone.hidden && phone.inBar && phone.menuIn && phone.noDrawer && same(phone.items, ['✓ 繁體中文', 'English', '日本語']) && phone.over <= 0, phone);
  check('W1 the settings page does not stick out sideways at 1728, 1280 and 390', Object.values(over).every(v => v <= 0), over);
  /* 中文的主要畫面（截圖給人看：跟以前一樣） */
  for (const [w, hh] of [[1728, 1000], [390, 844]]) {
    await P.size(w, hh); await sleep(150);
    for (const [name, r] of [['home', '#/'], ['plan', '#/plan/' + plan], ['library', '#/library']]) {
      await P.ev(async r => { await __t.go(r); await __t.until(() => document.querySelector('#main > *')); await __calm(); document.querySelector('#toast-root').replaceChildren(); }, r);
      await P.shot(path.join(OUT, `zh-${name}-${w}.png`));
    }
    await P.ev(d => __stats(d), DAY); await P.shot(path.join(OUT, `zh-records-${w}.png`));
  }
  const dlg = await P.ev(() => window.__dlg);
  check('W2 no browser dialog (alert, confirm, prompt) at any point', dlg.length === 0, dlg);
  check('W3 no errors on the page during all of this', P.errs.length === 0, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await P.close(); await srv.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

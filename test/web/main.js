// 主要的一組：首頁的一週、從日期選課表、新增課表、課表頁（排到日期、批次刪除、做過的日子）、自己的示意照片、備份、開始訓練、三種寬度、哨子聲、
// 紀錄頁（每日、這一週、這個月、肌群、換日期）、上一頁。
// 直接用瀏覽器打開 SITE_DIR 裡的 運動筆記.html（沒有雲端）。課表是 test/web/fixtures/課表 的假課表；以前做過的四次訓練（DONE_INBOX）假課表裡沒有的話，用這裡編的。
// 網頁裡的時鐘撥到最新那份課表那一週的星期二中午（時間照常往前走），所以哪一天跑結果都一樣。瀏覽器是靜音的無頭 Chrome，資料只在暫時的瀏覽器設定檔裡。
//   node test/web/main.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs'), vm = require('vm');
// 示意照片：本機有 圖示/<動作>/ 的照片資料夾時從那裡載入；沒有（例如 GitHub 上，照片不進 git）時網頁改從網路載入
const PHOTO = fs.readdirSync(path.join(__dirname, '..', '..', '圖示'), { withFileTypes: true }).some(d => d.isDirectory()) ? '圖示/' : 'https://raw.';
const { open, sleep } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('main');
const FILE = path.join(SITE_DIR, '運動筆記.html');
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const addN = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
/* 假課表：三份，照週次排，最新那一份是「這一週」的；每一份都是週六「陪練」、週三「自主訓練」 */
const FIX = (() => { const w = {}; vm.runInNewContext(fs.readFileSync(path.join(SITE_DIR, '課表', '自動匯入.js'), 'utf8'), { window: w }); return w; })();
const PLANS = FIX.PLAN_INBOX.slice().sort((a, b) => a.weekOf.localeCompare(b.weekOf));
if (PLANS.length !== 3 || !PLANS.every(p => p.sessions.length === 2 && p.sessions[0].title === '陪練' && p.sessions[0].day === 'sat' && p.sessions[1].title === '自主訓練' && p.sessions[1].day === 'wed') || new Date(PLANS[2].weekOf + 'T12:00:00').getDay() !== 1)
  throw new Error('假課表跟這個測試想的不一樣（三份、每份週六陪練＋週三自主訓練、weekOf 是星期一）：' + JSON.stringify(PLANS.map(p => [p.title, p.weekOf, p.sessions.map(s => s.title + '/' + s.day)])));
const [T1, T2, T3] = PLANS.map(p => p.title), NEWEST = PLANS[2].weekOf, FROZEN = addN(NEWEST, 1);
/* 以前做過、沒有在網頁上記的訓練：第一份做過一次、第二份兩次、最新那一份上週日一次（都是陪練） */
const DONE = FIX.DONE_INBOX || [[0, -22], [1, -15], [1, -10], [2, -1]].map(([i, n]) => ({ title: PLANS[i].title, weekOf: PLANS[i].weekOf, session: '陪練', date: addN(NEWEST, n) }));
const WDZ = '日一二三四五六', lab = d => { const [y, m, dd] = d.split('-').map(Number); return `${m}/${dd}（${WDZ[new Date(y, m - 1, dd).getDay()]}）`; };
const doneOf = t => DONE.filter(r => r.title === t).map(r => r.date).sort().reverse();
const D2_OLD = doneOf(T2)[doneOf(T2).length - 1];
const MD2_OLD = D2_OLD.slice(5).split('-').map(Number);
/* 網頁裡的時鐘：撥到 FROZEN 的中午，之後照常走 */
const FREEZE = (() => { const [y, m, d] = FROZEN.split('-').map(Number), OFF = new Date(y, m - 1, d, 12, 0, 0).getTime() - Date.now();
  return `(() => { const R = Date, OFF = ${OFF}; class D extends R { constructor(...a) { if (a.length) super(...a); else super(R.now() + OFF); } static now() { return R.now() + OFF; } } window.Date = D; })();`; })();
const PRE = FREEZE + (FIX.DONE_INBOX ? '' : `window.DONE_INBOX = ${JSON.stringify(DONE)};`);
if (doneOf(T2).length !== 2 || doneOf(T1).length !== 1) throw new Error('做過的訓練跟這個測試想的不一樣：' + JSON.stringify(DONE));
(async () => {
  const p = await open(FILE, 'main', { pre: PRE });
  const { ev } = p;
  await ev(t => { window.__T = t; }, { T1, T2, T3 });   // 課表名稱：網頁裡的檢查也用得到
  const TODAY = await ev(() => ymd());
  const add = (d, n) => { const [y, m, dd] = d.split('-').map(Number); const x = new Date(y, m - 1, dd + n); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
  const wd = d => { const [y, m, dd] = d.split('-').map(Number); return (new Date(y, m - 1, dd).getDay() + 6) % 7; };   // 0=週一
  const nextDow = (from, k) => add(from, (k - wd(from) + 7) % 7);
  const WED = nextDow(TODAY, 2), SAT = nextDow(TODAY, 5);

  // ---------- A. 第一次打開：原本那份課表接上日期 ----------
  let st = await ev(() => ({ plans: S.plans.size, logs: S.logs.size, sched: Object.fromEntries([...S.schedule].map(([d, e]) => [d, S.plans.get(e.planId).title + '/' + S.plans.get(e.planId).sessions.find(x => x.id === e.sessionId).title])), v: S.settings.schedV }));
  check('A1 three plans and four back-filled records are loaded', st.plans === 3 && st.logs === 4, st);
  check('A2 first run puts the newest plan\'s coming Wednesday session on its date (Saturday session done 2 days ago is not repeated)', st.v === 1 && Object.keys(st.sched).length === 1 && st.sched[WED] === T3 + '/自主訓練', st.sched);
  let home = await ev(() => ({ nav: [...document.querySelectorAll('.wk-nav > *')].map(x => x.textContent.trim()), days: [...document.querySelectorAll('.wk-btn')].map(b => b.textContent.trim()), on: document.querySelector('.wk-btn.on').dataset.date, h1: document.querySelector('.home h1').textContent, btn: [...document.querySelectorAll('.home .btn-start')].map(b => b.textContent).join('|'), footHidden: document.querySelector('.home-foot').hidden }));
  check('A3 today is selected and shows a rest day with three buttons: just start (D54), choose a plan and add a finished workout', home.on === TODAY && home.h1 === '休息日' && home.btn === '直接開始|選這一天的課表|新增紀錄' && !home.footHidden && home.days.length === 7, home);
  const rectsRest = await ev(() => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }; return { nav: r('.wk-nav'), strip: r('.wk'), head: r('.home-head'), start: (b => [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)])(document.querySelector('.home .btn-start').getBoundingClientRect()) }; });
  await ev(async d => { document.querySelector(`.wk-btn[data-date="${d}"]`).click(); await __t.idle(250); }, WED);
  home = await ev(() => ({ h1: document.querySelector('.home h1').textContent, meta: document.querySelector('.home-meta').textContent, btn: document.querySelector('.home .btn-start').textContent, foot: [...document.querySelectorAll('.home-foot > *')].map(x => x.textContent), rows: document.querySelectorAll('.hx-row').length, eyebrow: document.querySelector('.home-eyebrow').textContent }));
  check('A4 the Wednesday shows the scheduled session, its plan name, the start button and five footer links', home.h1 === '自主訓練' && home.meta.includes(T3) && home.btn === '開始訓練' && home.rows === 12 && home.foot.filter(x => x !== '不照課表，直接開始').join('|') === '查看整份課表|編輯課表|換一份課表|這一天不練了|新增課表', home);
  const rectsTrain = await ev(() => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }; return { nav: r('.wk-nav'), strip: r('.wk'), head: r('.home-head'), start: (b => [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)])(document.querySelector('.home .btn-start').getBoundingClientRect()) }; });
  check('A5 nothing above the list moves between a rest day and a training day (week row, day strip, first button top/left edge)', JSON.stringify(rectsRest.nav) === JSON.stringify(rectsTrain.nav) && JSON.stringify(rectsRest.strip) === JSON.stringify(rectsTrain.strip) && JSON.stringify(rectsRest.head) === JSON.stringify(rectsTrain.head) && rectsRest.start[1] === rectsTrain.start[1] && rectsRest.start[3] === rectsTrain.start[3] && rectsRest.start[0] === rectsTrain.start[0], { rectsRest, rectsTrain });
  await p.shot(path.join(OUT, 'home-train-1728.png'));
  await ev(async () => { await __t.click('上一週'); });
  home = await ev(() => ({ range: document.querySelector('.wk-range').textContent, days: [...document.querySelectorAll('.wk-btn')].map(b => [b.dataset.date, b.textContent.trim(), !!b.querySelector('svg')]), on: document.querySelector('.wk-btn.on').dataset.date, back: !!__t.find('回到這一週') }));
  const lastSun = add(TODAY, -wd(TODAY) - 1);
  check('A6 previous week: the day a session was actually done shows it with a tick, and there is a way back', home.back && home.on === add(WED, -7) && home.days.find(d => d[0] === lastSun)[2] === true && home.days.find(d => d[0] === lastSun)[1].includes('陪練'), home);
  const navPrev = await ev(() => { const b = document.querySelector('.wk-nav').getBoundingClientRect(), s = document.querySelector('.wk').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height), Math.round(s.top), Math.round(s.height)]; });
  check('A7 changing week does not move the week row or the strip', navPrev[0] === rectsRest.nav[1] && navPrev[1] === rectsRest.nav[3] && navPrev[2] === rectsRest.strip[1] && navPrev[3] === rectsRest.strip[3], navPrev);
  await ev(async () => { await __t.click('回到這一週'); });
  check('A8 back to this week selects today', await ev(() => document.querySelector('.wk-btn.on').dataset.date) === TODAY);

  // ---------- B. 從日期選課表 ----------
  await ev(async () => { await __t.click('選這一天的課表'); });
  let pg = await ev(() => ({ hash: decodeURIComponent(location.hash), h1: document.querySelector('#main h1').textContent, h2: [...document.querySelectorAll('#main h2')].map(x => x.textContent), rows: [...document.querySelectorAll('.plan-row')].map(r => [...r.querySelectorAll('button.btn, a.btn')].map(b => b.textContent).join('|')), cks: document.querySelectorAll('.plan-ck').length, ways: [...document.querySelectorAll('#main .way-row .btn')].map(b => b.textContent), addBtn: [...document.querySelectorAll('#main .page-head > .btn')].map(b => b.textContent), tab: document.querySelector('#tabs .tab.on').dataset.tab }));
  check('B1 the button jumps to the plans page in "choose for this day" mode: one add button beside the title (no option rows on the page), and every existing plan can be picked', pg.hash === '#/plans/for/' + TODAY && /^幫 \d+\/\d+（.）選課表$/.test(pg.h1) && pg.tab === 'plans' && pg.rows.length === 3 && pg.rows.every(r => r === '排到這一天|查看') && pg.cks === 0 && pg.ways.length === 0 && pg.addBtn.join() === '＋ 新增課表', pg);
  await ev(async () => { await __t.click('＋ 新增課表'); });
  pg = await ev(() => { const m = __t.modal(); return { title: m.querySelector('h2').textContent, rows: [...m.querySelectorAll('.way-row')].map(r => r.querySelector('strong').textContent + '=' + [...r.querySelectorAll('.btn')].map(b => b.textContent).join('|')), notes: m.querySelectorAll('.muted').length }; });
  check('B1b in pick mode the add dialog names the day and holds the other ways, "照做過的一天" first (there are past workouts; no explanatory text)', /^新增課表，排在 \d+\/\d+（.）$/.test(pg.title) && pg.rows.join(';') === '照做過的一天=選一天;先試一個動作=呼吸 1 分鐘;請自己電腦上的 AI 排=自己電腦上的 AI' && pg.notes === 0, pg);
  await ev(async () => { await __t.click('關閉', __t.modal()); });
  await p.shot(path.join(OUT, 'plans-pick-1728.png'));
  const needAsk = wd(TODAY) !== 2 && wd(TODAY) !== 5;
  await ev(async () => { const row = [...document.querySelectorAll('.plan-row')].find(r => r.textContent.includes(__T.T1)); await __t.click('排到這一天', row); });
  if (needAsk) {
    const mt = await ev(() => { const m = __t.modal(); return m ? [m.querySelector('h2').textContent, [...m.querySelectorAll('.modal-body .btn')].map(b => b.textContent)] : null; });
    check('B2 when the weekday matches no session, it asks which session this day is', mt && mt[0].includes('是哪一次訓練') && mt[1].join('|') === '陪練|自主訓練', mt);
    await ev(async () => { await __t.click('陪練', __t.modal()); await __t.idle(300); });
  }
  home = await ev(() => ({ hash: location.hash, on: document.querySelector('.wk-btn.on').dataset.date, h1: document.querySelector('.home h1').textContent, meta: document.querySelector('.home-meta').textContent, toast: __t.lastToast(), sched: S.schedule.get(ymd()) && S.plans.get(S.schedule.get(ymd()).planId).title }));
  check('B3 after picking, it returns to today with that plan scheduled', (home.hash === '#/' || home.hash === '') && home.on === TODAY && home.h1 === '陪練' && home.meta.includes(T1) && home.sched === T1 && home.toast.includes('排好了'), home);
  await ev(async () => { await __t.click('換一份課表'); });
  pg = await ev(() => ({ p: document.querySelectorAll('#main .page-head p').length, badge: [...document.querySelectorAll('.plan-row')].filter(r => r.textContent.includes('這一天現在排的')).map(r => r.querySelector('a').textContent) }));
  check('B4 "change plan" marks which plan the day has now (as a badge on its row, no sentence under the title)', pg.p === 0 && pg.badge.join() === T1, pg);
  await ev(async () => { const row = [...document.querySelectorAll('.plan-row')].find(r => r.textContent.includes(__T.T2)); await __t.click('排到這一天', row); const m = __t.modal(); if (m) await __t.click('自主訓練', m); await __t.idle(300); });
  home = await ev(() => ({ h1: document.querySelector('.home h1').textContent, meta: document.querySelector('.home-meta').textContent, n: S.schedule.size }));
  check('B5 picking another plan replaces the day\'s training (still one per day)', home.meta.includes(T2) && home.n === 2 && (needAsk ? home.h1 === '自主訓練' : true), home);
  await ev(async () => { await __t.click('這一天不練了'); });
  home = await ev(() => ({ h1: document.querySelector('.home h1').textContent, n: S.schedule.size, saved: null }));
  home.saved = await ev(async () => Object.keys(await DB.get('kv', 'schedule')).length);
  check('B6 "not training this day" turns it back into a rest day, and it is saved', home.h1 === '休息日' && home.n === 1 && home.saved === 1, home);

  // ---------- C. 從日期過來，直接建立一份 ----------
  await ev(async d => { await __t.go('#/plans/for/' + d); await __t.click('＋ 新增課表'); await __t.click('自己加動作', __t.modal()); }, SAT);
  let mt = await ev(() => document.querySelectorAll('#modal-root .modal').length + '|' + __t.modal().textContent);
  check('C1 choosing "manual" closes the chooser and opens the new-plan dialog, whose title says it will be put on that day', mt.startsWith('1|手動新增課表，排在') && !mt.includes('建立後就用這份課表') && !mt.includes('選那一週裡的任何一天'), mt.slice(0, 200));
  await ev(async () => { await __t.click('建立，開始排動作', __t.modal()); await __t.idle(400); });
  st = await ev(async d => { const e = S.schedule.get(d), pl = e && S.plans.get(e.planId), m = __t.modal(), out = { hash: location.hash, title: pl && pl.title, sess: pl && pl.sessions.find(x => x.id === e.sessionId).title, plans: S.plans.size, toast: __t.lastToast(), picker: m && m.querySelector('h2').textContent };
    if (m) { m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal(), 2000); } out.left = !!__t.modal(); return out; }, SAT);
  check('C2 the new plan is created, blank (it no longer copies another plan by itself), scheduled on that Saturday, and opens for editing with the exercise list already open (a blank plan has nothing else to do first)', /^#\/plan\/.+\/edit$/.test(st.hash) && st.sess === '訓練' && st.plans === 4 && st.toast.includes('排在') && st.picker === '加入動作' && !st.left, st);
  const NEWID = await ev(() => location.hash.split('/')[2]);

  // ---------- C'. 從日期過來，用匯入的 ----------
  const SUN = add(SAT, 1);
  await ev(async d => { await __t.go('#/plans/for/' + d); await __t.click('＋ 新增課表'); await __t.click('貼上我的課表', __t.modal()); const m = __t.modal(); await __t.click('填入範例課表', m); await __t.idle(200); await __t.click('匯入', m); await __t.idle(500); }, SUN);
  st = await ev(d => { const e = S.schedule.get(d), pl = e && S.plans.get(e.planId); return { hash: location.hash, on: (document.querySelector('.wk-btn.on') || {}).dataset && document.querySelector('.wk-btn.on').dataset.date, title: pl && pl.title, plans: S.plans.size }; }, SUN);
  check('C3 importing a plan from the day\'s page schedules it on that day and returns to the training plan', (st.hash === '#/' || st.hash === '') && st.on === SUN && !!st.title && st.plans === 5, st);
  const SAMPLE = st.title;

  // ---------- C''. AI 草稿：看過才排 ----------
  const MON2 = add(SUN, 1);
  await ev(async d => { const pl = await createPlan({ title: 'AI 測試草稿', weekOf: ymd(mondayOf(new Date())), sessions: sessionShells([]), aiDraft: true, aiModel: 'test' }); pl.pendingDate = d; await persist('plans', pl); await __t.go('#/plan/' + pl.id); }, MON2);
  mt = await ev(() => ({ btns: [...document.querySelectorAll('.banner .btn')].map(b => b.textContent), sched: S.schedule.size }));
  check('C4 an AI draft made for a day is not scheduled until it has been looked at', mt.btns.some(t => t.startsWith('我看過了，排到')) && !(await ev(d => S.schedule.has(d), MON2)), mt);
  await ev(async () => { const b = [...document.querySelectorAll('.banner .btn')].find(x => x.textContent.startsWith('我看過了')); b.click(); await __t.idle(400); });
  st = await ev(d => { const e = S.schedule.get(d), pl = e && S.plans.get(e.planId); return { title: pl && pl.title, draft: pl && pl.aiDraft, pend: pl && pl.pendingDate, on: document.querySelector('.wk-btn.on').dataset.date }; }, MON2);
  check('C5 confirming the draft schedules it on that day', st.title === 'AI 測試草稿' && !st.draft && !st.pend && st.on === MON2, st);

  // ---------- D. 直接把課表指派到日期 ----------
  await ev(async () => { await __t.go('#/plans'); });
  pg = await ev(() => ({ h2: [...document.querySelectorAll('#main h2')].map(x => x.textContent), rows: [...document.querySelectorAll('.plan-row')].map(r => [r.querySelector('a').textContent, [...r.querySelectorAll('button.btn, a.btn')].map(b => b.textContent).join('|'), r.querySelector('.plan-days').textContent]), cks: document.querySelectorAll('.plan-ck').length, del: !!__t.find('刪除勾選的課表'), all: !!document.querySelector('.plan-all'), edit: (document.querySelector('.plan-edit') || {}).textContent, text: document.querySelector('#main').textContent }));
  check('D1 plans page: every plan has "assign to date", its coming dates and the days it was done; no "current plan" wording; no checkboxes or delete button until "edit" is pressed', pg.rows.length === 6 && pg.rows.every(r => r[1] === '排到日期|編輯|查看') && pg.cks === 0 && pg.del === false && pg.all === false && pg.edit === '編輯' && !/目前使用中|設為目前課表/.test(pg.text), { rows: pg.rows, cks: pg.cks, del: pg.del, edit: pg.edit });
  const ed = await ev(async () => { const top = r => Math.round(r.getBoundingClientRect().top); const rows0 = [...document.querySelectorAll('.plan-row')].map(top), h0 = top(document.querySelector('#main h2')); document.querySelector('.plan-edit').click(); await __t.idle(300);
    const a = { cks: document.querySelectorAll('.plan-ck').length, del: __t.find('刪除勾選的課表').disabled, all: !!document.querySelector('.plan-all'), btn: document.querySelector('.plan-edit').textContent, moved: JSON.stringify([...document.querySelectorAll('.plan-row')].map(top)) !== JSON.stringify(rows0) || top(document.querySelector('#main h2')) !== h0 };
    document.querySelector('.plan-ck').click(); await __t.idle(100); document.querySelector('.plan-edit').click(); await __t.idle(300);
    const b = { cks: document.querySelectorAll('.plan-ck').length, btn: document.querySelector('.plan-edit').textContent, sel: planSel.size };
    document.querySelector('.plan-edit').click(); await __t.idle(200); await __t.go('#/'); await __t.go('#/plans'); const c = { cks: document.querySelectorAll('.plan-ck').length, edit: planEdit };
    return { a, b, c }; });
  check('D1b pressing "edit" shows a checkbox on every plan plus "select all", "delete" and "done" (rows do not move up or down); "done" hides them and clears the ticks; leaving the page also ends editing', ed.a.cks === 6 && ed.a.del === true && ed.a.all && ed.a.btn === '完成' && !ed.a.moved && ed.b.cks === 0 && ed.b.btn === '編輯' && ed.b.sel === 0 && ed.c.cks === 0 && ed.c.edit === false, ed);
  const rowOf = t => pg.rows.find(r => r[0] === t);
  const [cal1, cal2] = await ev(async () => { const cal = async t => { const b = [...document.querySelectorAll('.plan-row')].find(r => r.querySelector('a').textContent === t).querySelector('.cal-b'); if (!b) return null; b.click(); await __t.idle(150); const m = __t.modal(), o = { h: m.querySelector('h2').textContent, days: [...m.querySelectorAll('button.rcal-d')].map(x => +x.textContent) }; m.querySelector('.modal-x').click(); await __t.idle(100); return o; }; return [await cal(__T.T1), await cal(__T.T2)]; });
  check('D2 a plan lists where it is scheduled; the days it was done are behind a calendar button beside its name (two for the plan done twice), not listed', !pg.rows.some(r => /做過/.test(r[2])) && rowOf(T2)[2].includes('還沒排日子') && /排在 /.test(rowOf(T3)[2]) && cal2 && cal2.h === '做過 2 天' && cal2.days.includes(Number(doneOf(T2)[0].slice(8))) && cal1.h === '做過 1 天', { rows: pg.rows.map(r => r[2]), cal1, cal2 });
  await p.shot(path.join(OUT, 'plans-1728.png'));
  await ev(async () => { const row = [...document.querySelectorAll('.plan-row')].find(r => r.textContent.includes(__T.T2)); await __t.click('排到日期', row); });
  mt = await ev(() => { const m = __t.modal(); return { title: m.querySelector('h2').textContent, date: m.querySelector('input[type=date]').value, min: m.querySelector('input[type=date]').min, seg: [...m.querySelectorAll('.seg button')].map(b => [b.textContent, b.classList.contains('on')]), body: m.querySelector('.modal-body').textContent }; });
  const SAT2 = add(SAT, 7);   // 這個週六已經排了 C 的新課表，所以預設跳到下一個週六
  check('D3 assign dialog: defaults to the first session and its next free usual weekday', mt.title.startsWith('排到日期') && mt.min === TODAY && mt.date === SAT2 && mt.seg.find(x => x[1])[0] === '陪練' && mt.body.includes('還沒有。'), mt);
  await p.shot(path.join(OUT, 'assign-1728.png'));
  await ev(async () => { await __t.click('排進去', __t.modal()); await __t.until(() => __t.modal().querySelectorAll('.assign-row').length === 1); });   // 存好才會列出來：等畫面更新，不要讀太快
  mt = await ev(() => { const m = __t.modal(); return { date: m.querySelector('input[type=date]').value, seg: [...m.querySelectorAll('.seg button')].find(b => b.classList.contains('on')).textContent, rows: [...m.querySelectorAll('.assign-row')].map(r => r.textContent) }; });
  const WED2 = nextDow(add(SAT2, 1), 2);
  check('D4 after assigning, it lists the day and moves on to the other session on its usual weekday after that', mt.rows.length === 1 && mt.rows[0].includes('陪練') && mt.seg === '自主訓練' && mt.date === WED2, mt);
  await ev(async d => { const m = __t.modal(), i = m.querySelector('input[type=date]'); i.value = d; i.dispatchEvent(new Event('change')); await __t.idle(200); }, SAT);
  mt = await ev(() => { const m = __t.modal(); return { note: m.querySelector('.modal-body .muted.small').textContent, seg: [...m.querySelectorAll('.seg button')].find(b => b.classList.contains('on')).textContent }; });
  check('D5 choosing a day that already has another plan warns that it will be replaced, and the session follows the weekday', mt.note.includes('排進去會換掉') && mt.seg === '陪練', mt);
  await ev(async d => { const m = __t.modal(), i = m.querySelector('input[type=date]'); i.value = d; i.dispatchEvent(new Event('change')); await __t.idle(200); await __t.click('排進去', m); await __t.until(() => __t.modal().querySelectorAll('.assign-row').length === 2); }, WED2);
  mt = await ev(() => [...__t.modal().querySelectorAll('.assign-row')].map(r => r.textContent));
  check('D6 second session assigned; both days listed', mt.length === 2 && mt[1].includes('自主訓練'), mt);
  await ev(async () => { await __t.click('拿掉', __t.modal().querySelectorAll('.assign-row')[1]); await __t.until(() => __t.modal().querySelectorAll('.assign-row').length === 1); });
  mt = await ev(d => ({ rows: __t.modal().querySelectorAll('.assign-row').length, has: S.schedule.has(d) }), WED2);
  check('D7 a scheduled day can be removed from the dialog', mt.rows === 1 && mt.has === false, mt);
  await ev(async () => { await __t.click('關閉', __t.modal()); await __t.idle(300); });
  pg = await ev(() => { const row = [...document.querySelectorAll('.plan-row')].find(r => r.textContent.includes(__T.T2)); return row.querySelector('.plan-days').textContent; });
  check('D8 the plans page now shows the day it is scheduled on', pg.includes('排在 ') && !pg.includes('還沒排日子'), pg);
  await ev(async () => { const row = [...document.querySelectorAll('.plan-row')].find(r => r.textContent.includes(__T.T2)); row.querySelector('.plan-days span .date-link').click(); await __t.idle(400); });
  home = await ev(() => ({ hash: location.hash, on: document.querySelector('.wk-btn.on').dataset.date, h1: document.querySelector('.home h1').textContent, meta: document.querySelector('.home-meta').textContent }));
  check('D9 clicking a scheduled date opens the training plan on that day', home.on === SAT2 && home.h1 === '陪練' && home.meta.includes(T2), home);

  // ---------- E. 做過的日子連到紀錄 ----------
  await ev(async l => { await __t.go('#/plans'); const row = [...document.querySelectorAll('.plan-row')].find(r => r.textContent.includes(__T.T2)); row.querySelector('.cal-b').click(); await __t.idle(150); const m = __t.modal(), at = () => m.querySelector('.dcal-top b').textContent; while (at() !== `${l[0]} 年 ${l[1]} 月`) m.querySelector('.dcal-top button').click(); [...m.querySelectorAll('button.rcal-d')].find(x => +x.textContent === l[2]).click(); await __t.idle(500); }, D2_OLD.split('-').map(Number));
  st = await ev(() => ({ hash: location.hash, tab: statsState.tab, day: statsState.day, panel: (document.querySelector('.rpanel') || document.querySelector('#main')).textContent.slice(0, 160), on: (document.querySelector('.rtab.on') || {}).textContent }));
  check('E1 clicking a done date in that calendar opens the records page on that day', st.hash === '#/stats' && st.tab === 'today' && st.day === D2_OLD && (st.panel.includes(`${MD2_OLD[0]}/${MD2_OLD[1]}`) || st.panel.includes(`${MD2_OLD[0]} 月 ${MD2_OLD[1]}`)), st);
  await p.shot(path.join(OUT, 'stats-day-1728.png'));
  await ev(async () => { const pl = [...S.plans.values()].find(x => x.title === __T.T2); await __t.go('#/plan/' + pl.id); });
  pg = await ev(() => ({ head: document.querySelector('.page-head .plan-days').textContent, rows: [...document.querySelectorAll('.day-row')].map(r => [r.querySelector('strong').textContent, r.querySelector('.plan-days').textContent, [...r.querySelectorAll('button.btn')].map(b => b.textContent).join('|'), !!r.querySelector('.cal-b')]), top: !!document.querySelector('.page-head .cal-b'), btns: [...document.querySelectorAll('.page-head .btn')].map(b => b.textContent.trim()) }));
  check('E2 a plan\'s own page: scheduled days under the title and per session, a calendar button wherever there are done days, with "assign to date" on each session', pg.top && !/做過/.test(pg.head) && pg.rows.length === 2 && pg.rows[0][3] && !pg.rows[1][3] && pg.rows.every(r => r[2] === '排到日期|新增為訓練紀錄|開始訓練') && !pg.btns.includes('設為目前課表'), pg);
  await p.shot(path.join(OUT, 'plan-1728.png'));

  // ---------- F. 批次刪除 ----------
  await ev(async () => { await __t.go('#/plans'); document.querySelector('.plan-edit').click(); await __t.idle(300); });
  await ev(async (a, b) => { for (const r of document.querySelectorAll('.plan-row')) { const t = r.querySelector('a').textContent; if (t === a || t === b) r.querySelector('.plan-ck').click(); } await __t.idle(150); }, SAMPLE, 'AI 測試草稿');
  pg = await ev(() => ({ del: __t.find('刪除勾選的課表').disabled, all: [document.querySelector('.plan-all input').checked, document.querySelector('.plan-all input').indeterminate] }));
  check('F1 ticking plans enables the delete button; "select all" shows a partial state', pg.del === false && pg.all[0] === false && pg.all[1] === true, pg);
  const posBefore = await ev(() => { const b = __t.find('刪除勾選的課表').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; });
  await ev(async () => { await __t.click('刪除勾選的課表'); });
  mt = await ev(() => { const m = __t.modal(); return { title: m.querySelector('h2').textContent, body: m.querySelector('.modal-body').textContent, ok: [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent) }; });
  check('F2 it asks first, naming the plans and saying scheduled days go too while records stay', mt.title === '刪除這 2 份課表？' && mt.body.includes(SAMPLE) && mt.body.includes('AI 測試草稿') && mt.body.includes('排好的日子會一起拿掉') && mt.body.includes('紀錄和影片筆記都會保留') && mt.ok.includes('刪除 2 份'), mt);
  await ev(async () => { await __t.click('取消', __t.modal()); });
  check('F3 cancelling deletes nothing', (await ev(() => S.plans.size)) === 6);
  await ev(async () => { await __t.click('刪除勾選的課表'); await __t.click('刪除 2 份', __t.modal()); await __t.idle(500); });
  st = await ev((a, b) => ({ plans: S.plans.size, sched: [...S.schedule.keys()].sort(), a: S.schedule.has(a), b: S.schedule.has(b), logs: S.logs.size, rows: document.querySelectorAll('.plan-row').length, del: __t.find('刪除勾選的課表').disabled, toast: __t.lastToast() }), SUN, MON2);
  st.db = await ev(async () => ({ plans: (await DB.all('plans')).length, sched: Object.keys(await DB.get('kv', 'schedule')).length }));
  check('F4 both plans are gone (also from storage), their scheduled days are removed, records are untouched', st.plans === 4 && st.rows === 4 && !st.a && !st.b && st.logs === 4 && st.db.plans === 4 && st.db.sched === st.sched.length && st.del === true && st.toast.includes('已刪除 2 份'), st);
  const posAfter = await ev(() => { const b = __t.find('刪除勾選的課表').getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top)]; });
  check('F5 the delete button stays in the same place', posBefore.join() === posAfter.join(), { posBefore, posAfter });
  await ev(async () => { document.querySelector('.plan-all input').click(); await __t.idle(150); });
  pg = await ev(() => ({ n: [...document.querySelectorAll('.plan-ck')].filter(c => c.checked).length, del: __t.find('刪除勾選的課表').disabled }));
  check('F6 "select all" ticks every plan', pg.n === 4 && pg.del === false, pg);
  await ev(async () => { document.querySelector('.plan-all input').click(); await __t.idle(150); });
  check('F7 and unticks them again', (await ev(() => [...document.querySelectorAll('.plan-ck')].filter(c => c.checked).length)) === 0);
  await ev(async id => { const pl = S.plans.get(id); await __t.go('#/plan/' + id); await __t.click('刪除課表'); await __t.click('刪除', __t.modal()); await __t.idle(400); }, NEWID);
  st = await ev(d => ({ plans: S.plans.size, has: S.schedule.has(d), hash: location.hash }), SAT);
  check('F8 deleting a single plan from its page also removes its scheduled day', st.plans === 3 && !st.has && st.hash === '#/plans', st);

  // ---------- G. 自己上傳示意照片 ----------
  const EX = await ev(() => { const pl = [...S.plans.values()].find(x => x.title === __T.T3); const withCat = pl.sessions[0].items.map(i => S.exercises.get(i.exerciseId)).find(e => catOf(e)); const noCat = pl.sessions[0].items.map(i => S.exercises.get(i.exerciseId)).find(e => !catOf(e)); return { a: withCat.id, an: withCat.name, b: noCat && noCat.id }; });
  await ev(async id => {
    /* 動作頁「示範」：下面一排小圖裡的照片、框裡的照片；「改示範」視窗上面三種來源 */
    window.__demo = () => ({ imgs: [...document.querySelectorAll('#main .exd-tb img')].map(i => i.getAttribute('src')), frame: (document.querySelector('#main #exp-demo .exf-photo img') || { getAttribute: () => null }).getAttribute('src'), empty: !!document.querySelector('#main #exp-demo .exf-empty') });
    window.__tiles = () => { const m = [...document.querySelectorAll('#modal-root .modal')].find(x => x.querySelector('.dm-src')); return m ? [...m.querySelectorAll('.dm-opt')].map(b => b.textContent.trim() + (b.getAttribute('aria-pressed') === 'true' ? '✓' : '')) : null; };
    window.__tile = async name => { const b = [...document.querySelectorAll('#modal-root .dm-opt')].find(x => x.textContent.trim() === name); b.click(); await __t.idle(200); };
    window.__demoEdit = async x => { exTabOf.clear(); await __t.go('#/exercise/' + x); await __t.until(() => document.querySelector('#main .ex-tabs')); await __t.click(document.querySelector('#main #exp-demo .exf-empty') ? '加示範' : '改示範'); };
    await __t.go('#/exercise/' + id); }, EX.a);
  pg = await ev(async id => { const a = __demo(); await __demoEdit(id); return { ...a, tiles: __tiles() }; }, EX.a);
  check('G1 示範 shows the library photos; 改示範 offers "自己的照片" next to the library photos', eq(pg.tiles.slice(1), ['動作庫的照片✓', '自己的照片']) && pg.imgs.length === 2 && pg.imgs.every(s => s.startsWith(PHOTO)) && (pg.frame || '').startsWith(PHOTO), pg);
  await ev(async () => {
    window.__mk = async (w, hh, type, name) => { const c = document.createElement('canvas'); c.width = w; c.height = hh; const g = c.getContext('2d'); g.fillStyle = '#c33'; g.fillRect(0, 0, w / 2, hh); g.fillStyle = '#36c'; g.fillRect(w / 2, hh / 3, w / 2, hh / 3); const b = await new Promise(r => c.toBlob(r, type, 0.9)); return new File([b], name, { type }); };
    window.__put = async (file) => { const inp = __t.modal().querySelector('input[type=file]'); const dt = new DataTransfer(); dt.items.add(file); inp.files = dt.files; inp.dispatchEvent(new Event('change')); await __t.idle(1000); await __t.until(() => !__t.modal().querySelector('.ph-add') || !/處理中/.test(__t.modal().textContent), 6000, 25); await __t.idle(150); };
    await __tile('自己的照片');
  });
  mt = await ev(() => { const m = __t.modal(); return { title: m.querySelector('h2').textContent, add: [...m.querySelectorAll('.ph-add')].map(b => [b.textContent, b.disabled]), foot: [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent) }; });
  check('G2 the dialog has two photo slots (the second waits for the first) and Save / Cancel', mt.title.startsWith('自己的示意照片') && mt.add.length === 2 && mt.add[0][1] === false && mt.add[1][1] === true && mt.foot.join('|') === '取消|存起來', mt);
  await ev(async () => { __t.modal().querySelectorAll('.ph-add')[0].click(); await __put(await __mk(3000, 2000, 'image/png', 'a.png')); });
  await ev(async () => { __t.modal().querySelectorAll('.ph-add')[0].click(); await __put(await __mk(1200, 2400, 'image/jpeg', 'b.jpg')); });
  mt = await ev(async () => { const m = __t.modal(); const imgs = [...m.querySelectorAll('.ph-slot > img')]; const dims = []; for (const im of imgs) { await im.decode().catch(() => {}); dims.push([im.naturalWidth, im.naturalHeight, im.src.slice(0, 22)]); } return { dims, btns: [...m.querySelectorAll('.ph-slot .btn')].map(b => b.textContent) }; });
  check('G3 two photos chosen: each is shrunk to at most 1280 on the long side and turned into JPEG', mt.dims.length === 2 && mt.dims[0][0] === 1280 && mt.dims[0][1] === 853 && mt.dims[1][0] === 640 && mt.dims[1][1] === 1280 && mt.dims.every(d => d[2] === 'data:image/jpeg;base64'), mt);
  await p.shot(path.join(OUT, 'photo-dialog-1728.png'));
  check('G4 nothing is saved until "Save" is pressed', (await ev(id => !S.exercises.get(id).photos, EX.a)) === true);
  await ev(async () => { await __t.click('存起來', __t.modal()); await __t.idle(400); });
  st = await ev(async id => { const ex = S.exercises.get(id), db = await DB.get('exercises', id), tiles = __tiles(); await __t.click('取消', __t.modal()); await __t.idle(200);
    return { mem: (ex.photos || []).length, db: (db.photos || []).length, bytes: (db.photos || []).reduce((a, x) => a + x.length, 0), page: __demo().imgs.map(s => s.slice(0, 15)), frame: (__demo().frame || '').slice(0, 15), tiles, toast: __t.lastToast(), cat: ex.catalogId, linked: !!catOf(ex) }; }, EX.a);
  check('G5 saved on the exercise (memory and storage); 自己的照片 is ticked and the page now shows the two own photos', st.mem === 2 && st.db === 2 && st.page.length === 2 && st.page.every(s => s === 'data:image/jpeg') && st.frame === 'data:image/jpeg' && st.tiles[2] === '自己的照片✓' && st.linked, { ...st, bytes: st.bytes });
  await p.shot(path.join(OUT, 'exercise-own-1728.png'));
  await ev(async () => { await __t.go('#/library'); });
  pg = await ev(name => { const card = [...document.querySelectorAll('.ex-card')].find(c => c.querySelector('h3').textContent === name); const im = card && card.querySelector('.thumb img'); return im ? im.getAttribute('src').slice(0, 15) : null; }, EX.an);
  const hasVid = await ev(id => videosOf(id).length, EX.a);
  check('G6 the library card uses the own photo', hasVid ? true : pg === 'data:image/jpeg', pg);
  await ev(async d => { homeSel.date = d; await __t.go('#/'); }, WED);
  pg = await ev(id => { const row = [...document.querySelectorAll('.hx-row')].find(r => r.getAttribute('href') === '#/exercise/' + id); const im = row && row.querySelector('.hx-thumb img'); return im ? im.getAttribute('src').slice(0, 15) : null; }, EX.a);
  check('G7 the training-plan list uses the own photo', pg === 'data:image/jpeg', pg);
  await ev(async id => { await __demoEdit(id); await __tile('自己的照片'); await __t.click('拿掉', __t.modal().querySelectorAll('.ph-slot')[1]); await __t.click('存起來', __t.modal()); await __t.idle(300); }, EX.a);
  pg = await ev(id => ({ n: S.exercises.get(id).photos.length, d: __demo() }), EX.a);
  check('G8 removing one leaves a single photo filling the frame (no row of small pictures)', pg.n === 1 && (pg.d.frame || '').startsWith('data:image/jpeg') && pg.d.imgs.length === 0, pg);
  await ev(async () => { await __tile('自己的照片'); __t.modal().querySelector('.ph-slot .btn').click(); await __put(new File(['not an image'], 'x.jpg', { type: 'image/jpeg' })); });
  mt = await ev(() => ({ toast: __t.lastToast(), imgs: __t.modal().querySelectorAll('.ph-slot > img').length, save: __t.find('存起來', __t.modal()).disabled }));
  check('G9 a file that is not a real photo is refused with a message and the old photo stays', mt.toast.includes('讀不出來') && mt.imgs === 1 && mt.save === false, mt);
  await ev(async () => { await __t.click('拿掉', __t.modal()); await __t.click('存起來', __t.modal()); await __t.idle(300); });
  pg = await ev(async id => { const o = { has: 'photos' in S.exercises.get(id), tiles: __tiles() }; await __t.click('取消', __t.modal()); await __t.idle(200); o.imgs = __demo().imgs.map(s => s.slice(0, 3)); return o; }, EX.a);
  check('G10 removing all own photos goes back to the library photos', !pg.has && pg.imgs.length === 2 && pg.imgs.every(s => s === PHOTO.slice(0, 3)) && pg.tiles[2] === '自己的照片', pg);
  if (EX.b) {
    await ev(async id => { await __t.go('#/exercise/' + id); }, EX.b);
    pg = await ev(async id => { const d = __demo(); await __demoEdit(id); return { d, tiles: __tiles() }; }, EX.b);
    check('G11 an exercise with no library photo: an empty frame with 加示範, whose window offers 動作庫的照片 and 自己的照片 (neither ticked)', pg.d.empty && eq(pg.tiles.slice(1), ['動作庫的照片', '自己的照片']), pg);
    await ev(async () => { await __tile('動作庫的照片'); });
    mt = await ev(() => ({ t: __t.modal().querySelector('h2').textContent, foot: [...__t.modal().querySelectorAll('.modal-foot .btn')].map(b => b.textContent) }));
    check('G12 動作庫的照片 opens the library picker (just to pick; 取消 goes back)', eq(mt.foot, ['取消']), mt);
    await ev(async () => { await __t.click('取消', __t.modal()); await __tile('自己的照片'); __t.modal().querySelectorAll('.ph-add')[0].click(); await __put(await __mk(800, 600, 'image/jpeg', 'c.jpg')); await __t.click('存起來', __t.modal()); await __t.idle(300); });
    pg = await ev(async id => { const o = { tiles: __tiles(), foot: [...__t.modal().querySelectorAll('.modal-foot .btn')].map(b => b.textContent) }; await __t.click('存好了', __t.modal()); await __t.idle(300); return { ...o, n: (S.exercises.get(id).photos || []).length, d: __demo(), yt: S.exercises.get(id).yt || null }; }, EX.b);
    check('G13 uploaded from 改示範 and shown in the frame; with no YouTube address the window can just be closed with 存好了', pg.n === 1 && (pg.d.frame || '').startsWith('data:image/jpeg') && eq(pg.tiles, ['YouTube 影片', '動作庫的照片', '自己的照片✓']) && pg.foot.includes('存好了') && pg.yt === null, pg);
  }

  // ---------- H. 備份帶著排好的日子和自己的照片 ----------
  st = await ev(async (id) => {
    const before = { sched: Object.fromEntries(S.schedule), photos: (S.exercises.get(id).photos || []).length };
    const data = { schema: APP.backupSchema, exportedAt: nowISO(), exercises: [...S.exercises.values()], plans: [...S.plans.values()], logs: [...S.logs.values()], videos: [], settings: S.settings, schedule: Object.fromEntries(S.schedule), part: 1, parts: 1 };
    const zip = await makeZip([{ name: 'data.json', blob: jsonBlob(data) }]);
    S.schedule.clear(); await saveSchedule(); const ex = S.exercises.get(id); delete ex.photos; await DB.put('exercises', ex);
    const wiped = { sched: S.schedule.size, photos: (S.exercises.get(id).photos || []).length };
    await importBackup(new File([zip], 'b.zip', { type: 'application/zip' }));
    return { before, wiped, after: { sched: Object.fromEntries(S.schedule), photos: (S.exercises.get(id).photos || []).length, db: Object.keys(await DB.get('kv', 'schedule')).length } };
  }, EX.b || EX.a);
  check('H1 a backup restores the scheduled days and the own photos', st.wiped.sched === 0 && st.wiped.photos === 0 && JSON.stringify(st.after.sched) === JSON.stringify(st.before.sched) && st.after.photos === st.before.photos && st.after.db === Object.keys(st.before.sched).length && Object.keys(st.before.sched).length >= 2, { before: Object.keys(st.before.sched), photos: st.before.photos });
  const hasExport = await ev(() => /schedule: Object\.fromEntries\(S\.schedule\)/.test(backupData.toString()) && /backupData\(\)/.test(exportBackup.toString()));
  check('H2 the real export writes the scheduled days into the backup', hasExport);

  // ---------- I. 開始訓練還是好的 ----------
  await ev(async d => { homeSel.date = d; await __t.go('#/plans'); await __t.go('#/'); await __t.click('開始訓練'); await __t.idle(500); }, WED);
  st = await ev(() => ({ hash: location.hash, intrain: document.body.classList.contains('in-train'), log: [...S.logs.values()].filter(l => l.status === 'active').map(l => [l.sessionTitle, l.date, l.items.length]) }));
  check('I1 starting the scheduled session opens the training screen', /^#\/train\//.test(st.hash) && st.log.length === 1 && st.log[0][0] === '自主訓練' && st.log[0][2] === 12, st);
  await ev(async () => { await __t.go('#/'); });
  st = await ev(() => ({ on: document.querySelector('.wk-btn.on').dataset.date, btns: [...document.querySelectorAll('.banner button, .banner a')].map(x => x.textContent.trim()) }));
  check('I2 back on the plan: today is shown (not the day the session was planned for), with the unfinished-session notice and "continue" on top', st.on === TODAY && st.btns.includes('繼續訓練'), st);
  await ev(async () => { await __t.click('不做了，直接結束'); await __t.idle(400); });
  check('I3 ending it without doing anything removes the empty record', (await ev(() => S.logs.size)) === 4 && !(await ev(() => !!document.querySelector('.banner:not(.ban-gone)'))));

  // ---------- J. 寬度：1728／1280／390 都不會橫向溢出 ----------
  await ev(async d => { await assignTraining(d, [...S.plans.values()].find(x => x.title === __T.T3), [...S.plans.values()].find(x => x.title === __T.T3).sessions[0]); }, SAT);
  for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await p.size(w, hh);
    const res = {};
    for (const [name, hash, pre] of [['home', '#/', TODAY], ['home-train', '#/', WED], ['plans', '#/plans'], ['pick', '#/plans/for/' + TODAY], ['plan', '#/plan/' + (await ev(() => [...S.plans.values()].find(x => x.title === __T.T3).id))]]) {
      await ev(async (hash, pre) => { if (pre) homeSel.date = pre; await __t.go('#/settings'); await __t.go(hash); }, hash, pre || null);
      res[name] = await ev(() => __t.overflow());
      if (w === 390 && (name === 'plans' || name === 'pick' || name === 'plan')) await ev(async () => { (document.querySelector('.sec') || document.querySelector('.plan-row') || document.querySelector('.day-row')).scrollIntoView(); await __t.idle(200); });
      if (w !== 1728 || name === 'home') await p.shot(path.join(OUT, `${name}-${w}.png`));
    }
    const wk = await ev(async d => { homeSel.date = d; await __t.go('#/plans'); await __t.go('#/'); const bs = [...document.querySelectorAll('.wk-btn')]; return { rows: new Set(bs.map(b => Math.round(b.getBoundingClientRect().top))).size, clipped: bs.filter(b => { const d0 = b.querySelector('.d'); return d0.scrollWidth > d0.clientWidth + 1; }).length, nav: [...document.querySelectorAll('.wk-nav > *')].map(x => Math.round(x.getBoundingClientRect().top)) }; }, TODAY);
    check(`J ${w}px: no sideways overflow on the training plan, plans, pick mode and a plan page; day labels are not cut off`, Object.values(res).every(v => v <= 0) && wk.clipped === 0, { res, wk });
    if (w === 390) {
      /* 手機的七天：一排七個小格子（星期、日期，有排訓練的日子下面一個點），不寫「休息」或課表名稱；選到的那一天是深色、點是白的 */
      const cells = await ev(async d => { homeSel.date = d; await __t.go('#/plans'); await __t.go('#/'); const bs = [...document.querySelectorAll('.wk-btn')], vis = e => e && getComputedStyle(e).display !== 'none' && e.getClientRects().length > 0;
        return { n: bs.length, rows: new Set(bs.map(b => Math.round(b.getBoundingClientRect().top))).size, w: new Set(bs.map(b => Math.round(b.getBoundingClientRect().width))).size,
          txt: bs.map(b => [b.querySelector('.w'), b.querySelector('.n')].filter(vis).map(x => x.textContent).join(' ')), dots: bs.map(b => vis(b.querySelector('.dot')) && getComputedStyle(b.querySelector('.dot')).backgroundColor !== 'rgba(0, 0, 0, 0)'),
          words: bs.filter(b => vis(b.querySelector('.d')) || vis(b.querySelector('.t'))).length, dates: bs.map(b => b.dataset.date), onDot: getComputedStyle(document.querySelector('.wk-btn.on .dot')).backgroundColor, over: __t.overflow(),
          range: getComputedStyle(document.querySelector('.wk-range .sh')).display !== 'none' ? document.querySelector('.wk-range .sh').textContent : null, navBtns: [...document.querySelectorAll('.wk-pin .wk-nav > .btn')].map(b => { const r = b.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height), b.textContent.trim()]; }) }; }, WED);
      const dExp = cells.dates.map(x => x === TODAY ? '今天 ' + +x.slice(8) : '一二三四五六日'[cells.dates.indexOf(x)] + ' ' + +x.slice(8));
      const hasTrain = await ev(ds => ds.map(x => !!dayInfo(x)), cells.dates);
      check('J2 390: the week is one row of seven equal small cells, each showing only the weekday (or 今天) and the date number, with a dot under the days that have training (white on the chosen day); no "休息" or session names; the week buttons are round arrows and the range is short (12/7 – 12/13)',
        cells.n === 7 && cells.rows === 1 && cells.w === 1 && JSON.stringify(cells.txt) === JSON.stringify(dExp) && JSON.stringify(cells.dots) === JSON.stringify(hasTrain) && hasTrain.some(Boolean) && hasTrain.some(x => !x) && cells.words === 0 && cells.onDot === 'rgb(255, 255, 255)' && cells.over <= 0
        && /^\d{1,2}\/\d{1,2} – \d{1,2}\/\d{1,2}$/.test(cells.range) && cells.navBtns.length === 2 && cells.navBtns.every(b => b[0] === b[1] && b[0] <= 44) && cells.navBtns[0][2] === '上一週' && cells.navBtns[1][2] === '下一週', { cells, dExp, hasTrain });
      /* 捲動的時候只有課表在動：換週的那一排和七天黏在上面那一條的下面 */
      const pin = await ev(async () => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.height)]; }, bar = document.querySelector('#topbar').getBoundingClientRect();
        window.scrollTo(0, 0); await __t.frames(2); const a = { nav: r('.wk-nav'), strip: r('.wk'), head: r('.home-head'), bar: Math.round(bar.bottom) };
        window.scrollTo(0, 500); await __t.frames(2); const b = { y: Math.round(scrollY), nav: r('.wk-nav'), strip: r('.wk'), head: r('.home-head'), bar: Math.round(document.querySelector('#topbar').getBoundingClientRect().bottom), pin: r('.wk-pin') };
        const hit = document.elementFromPoint(innerWidth / 2, b.strip[0] + b.strip[1] / 2), onTop = !!(hit && hit.closest('.wk'));
        window.scrollTo(0, 0); await __t.frames(2); return { a, b, onTop }; });
      await ev(async () => { window.scrollTo(0, 500); await __t.frames(2); }); await p.shot(path.join(OUT, 'home-scrolled-390.png')); await ev(async () => { window.scrollTo(0, 0); await __t.frames(2); });
      check('J3 390: scrolling the training plan moves only the plan: the week row and the seven days stay put right under the top bar (and stay on top of the list), the title bar stays at the top',
        pin.b.y === 500 && pin.a.bar === 52 && pin.b.bar === 52 && pin.b.pin[0] === 52 && pin.b.nav[0] === pin.a.nav[0] && pin.b.strip[0] === pin.a.strip[0] && pin.b.head[0] === pin.a.head[0] - 500 && pin.onTop, pin);
    } else {
      /* 電腦：七天跟以前一樣（星期・日期、下面寫課表名稱或休息），沒有點；換週那一排不黏在上面 */
      const dk = await ev(async d => { homeSel.date = d; await __t.go('#/plans'); await __t.go('#/'); const bs = [...document.querySelectorAll('.wk-btn')], vis = e => e && getComputedStyle(e).display !== 'none'; window.scrollTo(0, 400); await __t.frames(2); const pos = getComputedStyle(document.querySelector('.wk-pin')).position, top = Math.round(document.querySelector('.wk-nav').getBoundingClientRect().top); window.scrollTo(0, 0); await __t.frames(2);
        return { d: bs.every(b => vis(b.querySelector('.d')) && vis(b.querySelector('.t'))), small: bs.some(b => vis(b.querySelector('.w')) || vis(b.querySelector('.n')) || vis(b.querySelector('.dot'))), rest: bs.some(b => b.querySelector('.t').textContent === '休息'), long: getComputedStyle(document.querySelector('.wk-range .lg')).display !== 'none', pos, top }; }, WED);
      check(`J2 ${w}px: the days look as before (weekday・date with the session name or 休息 under it, no dots) and the week row is not pinned`, dk.d && !dk.small && dk.rest && dk.long && dk.pos === 'static' && dk.top < 0, dk);
    }
  }
  // ---------- K. 哨子聲（瀏覽器是靜音的，只檢查解得出來、放得出去） ----------
  st = await ev(async () => { S.settings.sound = true; whistle(); const buf = await _whistle; whistle(true); await __t.idle(200); return { dur: Math.round(buf.duration * 100) / 100, ch: buf.numberOfChannels, peak: Math.round(Math.max(...buf.getChannelData(0).slice(0, 30000).map(Math.abs)) * 100) / 100, calls: [viewTrain.toString().includes('whistle(true)'), !/chime\(/.test(viewTrain.toString())], test: viewSettings.toString().includes('whistle()') }; });
  check('K1 the built-in whistle decodes (about 1.5 s, mono, loud enough) and the training screen uses it instead of the chime (beeps only count down the last 5 seconds of a rest)', st.dur >= 1.45 && st.dur <= 1.6 && st.ch === 1 && st.peak > 0.6 && st.calls[0] && st.calls[1] && st.test, st);
  // ---------- L. 課表頁：新增課表是標題右邊的一顆按鈕，三種方式在彈出的視窗裡 ----------
  await p.size(1728, 1000);
  await ev(async () => { await __t.go('#/settings'); await __t.go('#/plans'); });
  st = await ev(() => { const hd = document.querySelector('#main .page-head'), h1 = hd.querySelector('h1').getBoundingClientRect(), b = hd.querySelector(':scope > .btn'), r = b.getBoundingClientRect(), hr = hd.getBoundingClientRect();
    return { h1: hd.querySelector('h1').textContent, btn: b.textContent, dy: Math.round(Math.abs((h1.top + h1.bottom) / 2 - (r.top + r.bottom) / 2)), right: Math.round(hr.right - r.right), leftOf: r.left > h1.right, p: hd.querySelectorAll('p').length, ways: document.querySelectorAll('#main .way-row').length, h2: [...document.querySelectorAll('#main h2')].map(x => x.textContent) }; });
  check('L1 plans page: "add plan" is one button on the same line as the title, at the right (just left of the little room); no description under the title and no option rows on the page', st.h1 === '課表' && st.btn === '＋ 新增課表' && st.dy <= 2 && st.right > 100 && st.right < 170 && st.leftOf && st.p === 0 && st.ways === 0 && st.h2.length === 1 && st.h2[0].startsWith('所有課表'), st);
  await p.shot(path.join(OUT, 'plans-1728.png'));
  await ev(async () => { await __t.click('＋ 新增課表'); });
  st = await ev(() => { const m = __t.modal(); return { title: m.querySelector('h2').textContent, rows: [...m.querySelectorAll('.way-row')].map(r => r.querySelector('strong').textContent + '=' + [...r.querySelectorAll('.btn')].map(b => b.textContent).join('|')) }; });
  check('L2 the button opens a dialog with the other ways under the three big buttons, "從紀錄存成課表" first; no sample-plan row', st.title === '新增課表' && st.rows.join(';') === '從紀錄存成課表=選紀錄;先試一個動作=呼吸 1 分鐘;請自己電腦上的 AI 排=自己電腦上的 AI', st);
  await p.shot(path.join(OUT, 'plans-add-1728.png'));
  await ev(async () => { await __t.click('關閉', __t.modal()); });
  const opened = [];
  for (const btn of ['自己加動作', '自己電腦上的 AI', '請 AI 排', '貼上我的課表']) {
    opened.push(await ev(async b => { await __t.click('＋ 新增課表'); await __t.click(b, __t.modal()); const all = document.querySelectorAll('#modal-root .modal'); const t = all.length + ':' + all[all.length - 1].querySelector('h2').textContent; all[all.length - 1].querySelector('.modal-x').click(); await __t.idle(200); return t + ':' + document.querySelectorAll('#modal-root .modal').length; }, btn));
  }
  check('L3 each choice closes the chooser and opens its own dialog (one dialog at a time)', opened.join('|') === '1:手動新增課表:0|1:請 AI 排課表:0|1:請 AI 排：1 複製提示詞:0|1:貼上課表:0', opened);

  // ---------- M. 不必要的說明拿掉了 ----------
  const GONE = ['新增課表有三種方式', '每改一樣就會自動存起來', '開始做、休息結束、時間到的時候吹哨子', '自己的動作和影片筆記，加上', '選那一週裡的任何一天', '從空白開始，或複製一份', '還原時會把備份檔的內容加回來', '會顯示在訓練計劃的動作清單上面', '打勾的時候，下面改動作', '把表格填一填', '退後一點，讓全身都在畫面裡', '準備好就按開始', '示意照片來自公開的動作資料庫'];
  const PID = await ev(() => [...S.plans.values()].find(x => x.title === __T.T3).id);
  st = { src: await ev(g => { const t = [...document.querySelectorAll('script:not([type="application/json"])')].map(x => x.textContent).join('\n'); return g.filter(x => t.includes(x)); }, GONE), pages: {} };
  for (const hash of ['#/', '#/plans', '#/library', '#/settings', '#/plan/' + PID, '#/plan/' + PID + '/edit']) {
    st.pages[hash] = await ev(async hash => { await __t.go(hash); const hd = document.querySelector('#main .page-head'); return hd ? [...hd.querySelectorAll('p.muted')].map(x => x.textContent) : []; }, hash);
  }
  check('M1 the removed explanations are gone from the page code, and no page has a description paragraph under its title', st.src.length === 0 && Object.values(st.pages).every(a => a.length === 0), st);
  // 「排課表之前要知道的事」那一區每一行下面是日期（還沒存過是空的）、身體狀況那一行是「運動前自我檢查」（M14 樣品），不是說明句子
  // 「動作評分」每一項標準下面是它的出處（連到那一篇的連結；沒有文獻的寫「依動作定義」），也不是說明句子
  st = await ev(async () => { await __t.go('#/settings'); const cite = x => !!x.closest('#form-card') && (x.textContent === '依動作定義' || (x.querySelectorAll('a').length > 0 && [...x.querySelectorAll('a')].every(a => /^https:\/\//.test(a.getAttribute('href'))) && x.textContent === [...x.querySelectorAll('.src-s > span')].map(e => e.textContent).join('')));
    return { hints: [...document.querySelectorAll('.set-line .muted.small')].filter(x => !x.closest('#needs-card') && !cite(x)).map(x => x.textContent), cites: [...document.querySelectorAll('#form-card .set-line .muted.small')].filter(cite).length,
    needs: [...document.querySelectorAll('#needs-card .set-line .muted.small')].map(x => x.textContent).filter(t => !/^(\u00a0|\d+ 月 \d+ 日( 超過 3 個月)?|運動前自我檢查)$/.test(t)), lines: document.querySelectorAll('.set-line').length }; });
  check('M2 settings: the rows keep their labels and controls, without a sentence under each (the planning-needs rows only show their date; the form-score rows only the paper each standard comes from)', st.hints.length === 0 && st.needs.length === 0 && st.cites >= 1 && st.lines >= 5, st);

  // ---------- N. 紀錄頁：今天（左邊球、右邊細節）、右邊固定高度、肌群 ----------
  await ev(async () => { window.__go17 = t => { const M = { '每日': ['日', '動作'], '這一週': ['週', '動作'], '這個月': ['月', '動作'], '各個動作': ['全部', '動作'], '肌群': ['週', '肌群'] }; if (t === '最佳') { const b = document.querySelector('.rtop .rbest-b'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); return; } const [s, u] = M[t]; [...document.querySelectorAll('.rtop .runit button')].find(x => x.textContent.trim() === u).click(); [...document.querySelectorAll('.rtop .rspan .rtab')].find(x => x.textContent.trim() === s).click(); }; await __t.go('#/stats'); __go17('每日'); await __t.idle(400); });
  st = await ev(() => ({ h1: document.querySelector('.rbig h1').textContent, panel: document.querySelectorAll('.rsplit > .rpanel').length, balls: document.querySelectorAll('.rdone-it').length }));
  check('N0 a day without any training: says so, with no balls and no side panel', st.h1 === '今天還沒運動' && st.panel === 0 && st.balls === 0, st);
  const info = await ev(async () => {
    const plan = [...S.plans.values()].find(x => x.title === __T.T3);
    const log = await addPastLog(plan, plan.sessions[0], ymd());
    log.items.forEach((it, i) => { if (i >= 5) { it.sets = []; it.done = false; } });
    log.items[0].note = '測試筆記：轉小圈一點';
    await persist('logs', log);
    return { names: log.items.map(i => i.name), sets: log.items.map(i => i.sets.length), ids: log.items.map(i => i.exerciseId) };
  });
  const vid = await ev(async id => {   // 一段真的（很短、沒有聲音的）影片，當作那個動作的影片筆記
    const c = document.createElement('canvas'); c.width = 160; c.height = 90; const g = c.getContext('2d'); let n = 0;
    const t = setInterval(() => { g.fillStyle = n++ % 2 ? '#135' : '#531'; g.fillRect(0, 0, 160, 90); }, 40);
    const rec = new MediaRecorder(c.captureStream(15)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; }); rec.start(); await __t.sleep(800); /* 錄 0.8 秒的影片：真的要等這麼久 */ rec.stop(); await done; clearInterval(t);
    const blob = new Blob(parts, { type: rec.mimeType || 'video/webm' });
    await addVideo(S.exercises.get(id), blob, { source: 'upload', durationSec: 1 });
    return { size: blob.size, n: videosOf(id).length };
  }, info.ids[2]);
  const rectsOf = sel => ev(sel => JSON.stringify([...document.querySelectorAll(sel)].map(x => { const r = x.getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })), sel);
  const tab = t => ev(async t => { window.__go17 = t => { const M = { '每日': ['日', '動作'], '這一週': ['週', '動作'], '這個月': ['月', '動作'], '各個動作': ['全部', '動作'], '肌群': ['週', '肌群'] }; if (t === '最佳') { const b = document.querySelector('.rtop .rbest-b'); if (b.getAttribute('aria-pressed') !== 'true') b.click(); return; } const [s, u] = M[t]; [...document.querySelectorAll('.rtop .runit button')].find(x => x.textContent.trim() === u).click(); [...document.querySelectorAll('.rtop .rspan .rtab')].find(x => x.textContent.trim() === s).click(); }; await __t.go('#/settings'); await __t.go('#/stats'); __go17(t); await __t.idle(500); window.scrollTo(0, 0); await __t.idle(100); }, t);
  const panelInfo = () => ev(() => { const pn = document.querySelector('.rsplit > .rpanel'), big = document.querySelector('.rmain > :first-child').getBoundingClientRect(), a = pn.getBoundingClientRect(), sc = pn.querySelector('.rpanel-scroll');
    return { top: Math.round(a.top - big.top), bottom: Math.round(innerHeight - a.bottom), h: Math.round(a.height), oy: getComputedStyle(sc).overflowY, scrollH: sc.scrollHeight, clientH: sc.clientHeight, pageScroll: document.documentElement.scrollHeight - innerHeight, fixed: pn.style.height, inLeft: !!document.querySelector('.rmain .rbig') }; });
  await tab('每日');
  st = await ev(() => { const pn = document.querySelector('.rsplit > .rpanel');
    return { tabs: [...document.querySelectorAll('.rtab')].map(x => x.textContent.trim()), balls: [...document.querySelectorAll('.rdone button.rdone-it')].map(b => b.querySelector('b').textContent), sel: [...document.querySelectorAll('.rdone-it.sel b')].map(b => b.textContent), rest: (document.querySelector('.rrest') || {}).textContent, h2: pn.querySelector('h2').textContent,
      secs: [...pn.querySelectorAll('.rsec > h3')].map(x => x.textContent), note: (pn.querySelector('.nt-rp .nt-rpi p') || {}).textContent, sets: pn.querySelectorAll('.rset').length, tick: getComputedStyle(document.querySelector('.rdone-it .rdot')).color }; });
  let pi = await panelInfo();
  check('N1 today: only the done exercises are balls on the left (first one selected), the not-done ones are one line of names; the right side shows that exercise: sets, own notes (there is one, so it comes before the demo), demo, muscles', st.tabs.join('|') === '日|週|月|年|全部' && st.balls.join('|') === info.names.slice(0, 5).join('|') && st.sel.join() === info.names[0] && st.rest === '沒有做：' + info.names.slice(5).join('、') && st.h2 === info.names[0] && st.secs.join('|') === '做了幾下|自己的筆記|示範|訓練到的肌群' && st.note === '測試筆記：轉小圈一點' && st.sets === info.sets[0] && st.tick === 'rgb(36, 48, 94)', st);
  check('N2 the side panel starts level with the title, ends inside the window, and its content scrolls inside it (the page itself does not scroll)', pi.top === 0 && pi.bottom >= 0 && pi.oy === 'auto' && pi.scrollH > pi.clientH && pi.pageScroll <= 0 && pi.inLeft, pi);
  await p.shot(path.join(OUT, 'rec-today-1728.png'));
  const leftBefore = await rectsOf('.rbig, .rdone-it, .rrest, .rlinks, .rsplit > .rpanel');
  await ev(async () => { document.querySelectorAll('.rdone button.rdone-it')[2].click();
    // 等右邊換成那個動作、兩張示範照片載好（以前固定等 1.2 秒）
    await __t.until(() => { const pn = document.querySelector('.rsplit > .rpanel'), im = pn ? [...pn.querySelectorAll('.rsec .illus2 img')] : []; return im.length === 2 && im.every(i => i.complete && i.naturalWidth > 0); }, 15000, 25); await __t.idle(300); });
  st = await ev(() => { const pn = document.querySelector('.rsplit > .rpanel'), v = pn.querySelector('video');
    return { h2: pn.querySelector('h2').textContent, sel: [...document.querySelectorAll('.rdone-it.sel b')].map(b => b.textContent), sets: [...pn.querySelectorAll('.rset')].map(r => r.textContent), imgs: [...pn.querySelectorAll('.rsec .illus2 img')].map(i => i.complete && i.naturalWidth > 0), video: !!v, notes: [...pn.querySelectorAll('.rsec p.muted')].map(x => x.textContent),
      chips: [...pn.querySelectorAll('.rmus .chip')].map(c => (c.querySelector('.mn-a') || c).textContent), on: [...new Set([...pn.querySelectorAll('.rmus .bm-g.on')].map(g => g.dataset.key))].sort(), links: [...pn.querySelectorAll('.rsec a.rlink')].map(a => a.textContent), scrollTop: pn.querySelector('.rpanel-scroll').scrollTop }; });
  check('N3 picking another ball changes only the right side: its sets one by one, two demo photos, its notes from that day (a video uploaded outside training is not one of them; a link to all its notes), and the muscles it trains (chips + small figure)', st.h2 === info.names[2] && st.sel.join() === info.names[2] && st.sets.length === info.sets[2] && /^第 1 組\d+ 下/.test(st.sets[0]) && st.imgs.length === 2 && st.imgs.every(Boolean) && !st.video && st.notes.includes('還沒有筆記') && st.chips.join('|') === '大腿前側|臀部' && st.on.join() === 'glute,quad' && st.links.join() === '看這個動作的所有筆記', st);
  check('N4 nothing on the left (title, balls, links) and the panel box itself moves when another ball is picked', (await rectsOf('.rbig, .rdone-it, .rrest, .rlinks, .rsplit > .rpanel')) === leftBefore);
  await ev(async () => { document.querySelector('.rsplit > .rpanel .rpanel-scroll').scrollTop = 9999; await __t.idle(300); });
  await p.shot(path.join(OUT, 'rec-today-ball3-bottom-1728.png'));
  await ev(async () => { await __t.go('#/'); });
  check('N5 leaving the records page removes the video player', (await ev(() => document.querySelectorAll('video').length)) === 0);

  await tab('這個月');
  pi = await panelInfo();
  const days = await ev(() => [...document.querySelectorAll('button.rcal-d')].map(b => b.textContent));
  const monthBefore = await rectsOf('.rbig, .rcal, .rnav-b, .rsplit > .rpanel');
  st = { first: await ev(() => document.querySelector('.rpanel .rbig-eye').textContent) };
  if (days.length > 1) { await ev(async () => { document.querySelector('button.rcal-d:not(.sel)').click(); await __t.idle(400); }); st.second = await ev(() => document.querySelector('.rpanel .rbig-eye').textContent); }
  st.same = (await rectsOf('.rbig, .rcal, .rnav-b, .rsplit > .rpanel')) === monthBefore; st.pi = pi; st.days = days;
  st.scrolls = await ev(() => { const sc = document.querySelector('.rpanel .rpanel-scroll'); sc.scrollTop = 60; return [sc.scrollTop, sc.scrollHeight > sc.clientHeight, document.querySelector('.rpanel .rpanel-top h2').getBoundingClientRect().top > 0]; });
  check('N6 month: the day panel is level with the title, keeps the same box when another day is picked, and a long day scrolls inside it', pi.top === 0 && pi.bottom >= 0 && pi.oy === 'auto' && pi.pageScroll <= 0 && st.same && (days.length < 2 || st.first !== st.second) && st.scrolls[1] && st.scrolls[0] === 60, st);
  await tab('這一週'); pi = await panelInfo();
  check('N7 week: the day panel is level with the title and fits the window', pi.top === 0 && pi.bottom >= 0 && pi.pageScroll <= 0, pi);
  await tab('各個動作'); pi = await panelInfo();
  check('N8 each exercise: the panel is level with the title', pi.top === 0 && pi.bottom >= 0, pi);

  await tab('肌群');
  const readMus = () => ev(() => ({ eye: document.querySelector('.rbig-eye').textContent, title: document.querySelector('.rbig h1').textContent, sub: document.querySelector('.rbig-sub').textContent,
    rows: [...document.querySelectorAll('.mrow')].map(r => [(r.querySelector('b .mn-a') || r.querySelector('b')).textContent, r.querySelector('.mrow-h > span').textContent, (r.querySelector('.mrow-ex') || {}).textContent || '']),
    on: [...new Set([...document.querySelectorAll('.rmain .bm-g.on')].map(g => MUSCLE_ZH[g.dataset.key]))].sort(), figs: [...document.querySelectorAll('.rmain .bm-fig figcaption')].map(x => x.textContent), other: [...document.querySelectorAll('.mother .mrow-h')].map(r => r.textContent),
    fills: [...new Set([...document.querySelectorAll('.rmain .bm-g.on')].map(g => g.style.fill))].length, legend: document.querySelectorAll('.bm-ramp i').length }));
  const expectMus = monOff => ev(off => {   // 另外算一次：這一週每個部位做了幾組
    const MAP = { '頸部': '頸部', '肩膀': '肩膀', '肩膀後側': '肩膀', '胸部': '胸部', '手臂': '手臂', '前臂': '前臂', '握力': '前臂', '手腕': '前臂', '核心': '核心', '上背': '上背', '下背': '下背', '髖部': '髖部', '臀部': '臀部', '臀部外側': '臀部', '大腿前側': '大腿前側', '大腿後側': '大腿後側', '小腿': '小腿', '腳踝': '小腿' };
    const m0 = addDays(mondayOf(new Date()), off), mon = ymd(m0), sun = ymd(addDays(m0, 6)), t = {}, o = {};
    for (const l of S.logs.values()) if (l.date >= mon && l.date <= sun) for (const it of l.items) {
      if (!it.sets.length) continue; const bp = S.exercises.get(it.exerciseId).bodyParts;
      for (const z of new Set(bp.map(b => MAP[b]).filter(Boolean))) t[z] = (t[z] || 0) + it.sets.length;
      for (const b of bp) if (!MAP[b]) o[b] = (o[b] || 0) + it.sets.length;
    }
    return { t, o };
  }, monOff);
  const musOk = (m, e) => { const hit = m.rows.filter(r => r[1] !== '沒練到'); return m.rows.length === 14 && hit.length === Object.keys(e.t).length && hit.every(r => e.t[r[0]] + ' 組' === r[1] && r[2].length > 0) && m.on.join() === Object.keys(e.t).sort().join() && m.other.length === Object.keys(e.o).length && Object.entries(e.o).every(([k, v]) => m.other.includes(`${k}${v} 組`)) && hit.map(r => parseInt(r[1], 10)).every((v, i, a) => !i || a[i - 1] >= v); };
  let mus = await readMus(), exp = await expectMus(0);
  check('N9 muscle view: front and back figures; every body part has a row; the sets per part match an independent count from this week\'s records, most-trained first; coloured parts are exactly the trained ones', mus.figs.join('|') === '正面|背面' && musOk(mus, exp) && mus.title === `這週練到 ${Object.keys(exp.t).length} 個部位` && mus.sub === `還有 ${14 - Object.keys(exp.t).length} 個部位沒練到` && mus.legend === 5 && mus.fills >= 2, { mus, exp });
  pi = await panelInfo();
  check('N10 muscle view: the list panel is level with the title and scrolls inside', pi.top === 0 && pi.bottom >= 0 && pi.oy === 'auto' && pi.pageScroll <= 0, pi);
  await p.shot(path.join(OUT, 'rec-muscle-1728.png'));
  const musRects = await rectsOf('.bm, .bm-fig, .rnav-b, .bm-legend, .rsplit > .rpanel');
  st = await ev(async () => { document.querySelector('.rmain .bm-g[data-key="glute"]').dispatchEvent(new MouseEvent('click', { bubbles: true })); await __t.idle(200); const a = { row: [...document.querySelectorAll('.mrow.sel b')].map(b => (b.querySelector('.mn-a') || b).textContent), fig: [...new Set([...document.querySelectorAll('.bm-g.sel')].map(g => g.dataset.key))] };
    [...document.querySelectorAll('.mrow')].find(r => r.querySelector('b .mn-a').textContent === '大腿前側').click(); await __t.idle(200); a.row2 = [...document.querySelectorAll('.mrow.sel b')].map(b => (b.querySelector('.mn-a') || b).textContent); a.fig2 = [...new Set([...document.querySelectorAll('.bm-g.sel')].map(g => g.dataset.key))]; return a; });
  check('N11 clicking a part of the figure marks its row, and clicking a row marks the part on the figure', st.row.join() === '臀部' && st.fig.join() === 'glute' && st.row2.join() === '大腿前側' && st.fig2.join() === 'quad', st);
  await ev(async () => { await __t.click('上一週'); await __t.idle(300); });
  mus = await readMus(); exp = await expectMus(-7);
  check('N12 previous week: counts match that week\'s records, and the figure, the week buttons and the panel stay exactly where they were', musOk(mus, exp) && mus.title === `這一週練到 ${Object.keys(exp.t).length} 個部位` && (await rectsOf('.bm, .bm-fig, .rnav-b, .bm-legend, .rsplit > .rpanel')) === musRects, { mus, exp });
  await ev(async () => { await __t.click('上一週'); await __t.click('上一週'); await __t.click('上一週'); await __t.click('上一週'); await __t.click('上一週'); await __t.idle(300); });
  mus = await readMus();
  check('N13 a week with no training: all parts grey, every row says not trained, nothing moves', mus.on.length === 0 && mus.rows.every(r => r[1] === '沒練到') && /沒有運動/.test(mus.title) && (await rectsOf('.bm, .bm-fig, .rnav-b, .bm-legend, .rsplit > .rpanel')) === musRects, mus);
  st = await ev(() => Object.fromEntries(['握力', '臀部外側', '心肺', '肩頸', '背部', '腹部', '大腿內側', '上臂後側', '腳踝', '肩膀後側', '胸椎', '平衡', '全身', '前臂', '手臂'].map(t => [t, muscleKeys(t).join('+')])));
  check('N14 body-part wording maps to the right part of the figure', JSON.stringify(st) === JSON.stringify({ '握力': 'forearm', '臀部外側': 'glute', '心肺': '', '肩頸': 'neck+shoulder', '背部': 'upperback', '腹部': 'core', '大腿內側': 'adductor', '上臂後側': 'arm', '腳踝': 'calf', '肩膀後側': 'shoulder', '胸椎': 'upperback', '平衡': '', '全身': '', '前臂': 'forearm', '手臂': 'arm' }), st);
  for (const [w, hh] of [[1280, 800], [390, 844]]) {
    await p.size(w, hh);
    const res = {};
    for (const t of ['每日', '這一週', '這個月', '各個動作', '肌群', '最佳']) {
      await tab(t); const i = await panelInfo(); res[t] = [await ev(() => __t.overflow()), i.top, i.fixed, i.oy, await ev(() => new Set([...document.querySelectorAll('.rtab')].map(b => Math.round(b.getBoundingClientRect().top))).size)];
      await p.shot(path.join(OUT, `rec-${t}-${w}.png`));
    }
    const ok = Object.values(res).every(r => r[0] <= 0 && (w >= 1180 ? r[1] === 0 && r[2] !== '' && r[3] === 'auto' && r[4] === 1 : r[2] === '' && r[3] !== 'auto'));
    check(`N15 ${w}px: no sideways overflow on the five record views; ${w >= 1180 ? 'tabs stay on one row and the panel is level with the title with its own scrolling' : 'the panel goes below at its natural height (no inner scrolling)'}`, ok, res);
  }
  await p.size(1728, 1000);
  // ---------- O. 每日：換日期 ----------
  await tab('每日');
  const dayState = () => ev(() => { const nav = document.querySelector('.rday-nav'), bs = [...nav.querySelectorAll(':scope > .btn')];
    return { date: nav.querySelector('.rday-date').value, max: nav.querySelector('.rday-date').max, btns: bs.map(b => b.textContent.trim() + (b.disabled ? '(off)' : '')), mid: nav.querySelector('.wk-range').textContent, h1: document.querySelector('.rbig h1').textContent, h1Top: Math.round(document.querySelector('.rbig h1').getBoundingClientRect().top), subH: Math.round(document.querySelector('.rbig-sub').getBoundingClientRect().height),
      balls: document.querySelectorAll('.rdone button.rdone-it').length, panel: document.querySelectorAll('.rsplit > .rpanel').length, links: [...document.querySelectorAll('.rmain > .rlinks > *')].map(x => x.textContent), day: statsState.day }; });
  const navRects = () => rectsOf('.rday-nav, .rday-nav > .btn, .rday-date');
  let dy = await dayState(); const navA = await navRects();
  check('O1 daily view starts on today: a date row on top (previous day / date / next day), next day is off because it is the future', dy.date === TODAY && dy.max === TODAY && dy.btns.join('|') === '前一天|後一天(off)' && dy.mid.endsWith('今天') && dy.balls === 5 && dy.panel === 1, dy);
  const topA = dy.h1Top, subA = dy.subH;
  await ev(async () => { await __t.click('前一天'); await __t.idle(300); });
  dy = await dayState();
  const yest = add(TODAY, -1), prevWork = await ev(d => [...new Set([...S.logs.values()].filter(logHasWork).map(l => l.date))].filter(k => k < d).sort().pop(), yest);
  check('O2 previous day: shows that day (no training → says so, no balls, no panel, links to the trainings before and after); the date row, the title line and the line under it stay where they were', dy.date === yest && /^(昨天|前天|這一天)沒有運動$/.test(dy.h1) && dy.balls === 0 && dy.panel === 0 && dy.btns.join('|') === '前一天|後一天' && dy.mid.endsWith('回到今天') && dy.links.some(t => t.startsWith('上一次運動：')) && dy.links.some(t => t.startsWith('下一次運動：')) && (await navRects()) === navA && dy.h1Top === topA && dy.subH === subA, dy);
  await p.shot(path.join(OUT, 'rec-daily-empty-1728.png'));
  await ev(async () => { [...document.querySelectorAll('.rmain > .rlinks > *')].find(x => x.textContent.startsWith('上一次運動：')).click(); await __t.idle(400); });
  dy = await dayState();
  const prevN = await ev(d => [...S.logs.values()].filter(l => l.date === d).flatMap(l => l.items).filter(i => i.sets.length).length, prevWork);
  check('O3 "previous training" jumps to that day: its balls and its side panel appear, the date row has not moved', dy.date === prevWork && dy.balls === prevN && prevN > 0 && dy.panel === 1 && /^(昨天|前天|這一天)有運動$/.test(dy.h1) && (await navRects()) === navA && dy.h1Top === topA, { dy, prevWork, prevN });
  await p.shot(path.join(OUT, 'rec-daily-past-1728.png'));
  await ev(async d => { const i = document.querySelector('.rday-date'); i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); await __t.idle(400); }, D2_OLD);
  dy = await dayState();
  check('O4 picking a date in the date box shows that day', dy.date === D2_OLD && dy.day === D2_OLD && dy.balls > 0, dy);
  await ev(async d => { const i = document.querySelector('.rday-date'); i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); await __t.idle(400); }, add(TODAY, 3));
  dy = await dayState();
  check('O5 a future date is not accepted (falls back to today)', dy.date === TODAY && dy.day === null, dy);
  await ev(async () => { await __t.click('前一天'); await __t.click('前一天'); await __t.click('回到今天'); await __t.idle(300); });
  dy = await dayState();
  check('O6 "back to today" returns to today', dy.date === TODAY && dy.balls === 5, dy);

  // ---------- P. 動作連到詳細資訊、上一頁 ----------
  await tab('這個月');
  st = await ev(() => { const pn = document.querySelector('.rsplit > .rpanel'); const rows = [...pn.querySelectorAll('.rplist > *')];
    return { n: rows.length, links: rows.filter(r => r.tagName === 'A').length, btns: rows.map((r, i) => (r.tagName === 'BUTTON' ? i : null)).filter(i => i !== null).join(), says: rows[0].getAttribute('aria-label'), href: (rows.find(r => r.tagName === 'A') || rows[0]).getAttribute('href'), id: [...S.logs.values()].find(l => l.date === statsState.sub || l.date === ymd()).items[0].exerciseId, arrows: pn.querySelectorAll('.rplist .rpitem > svg').length, eye: pn.querySelector('.rbig-eye').textContent, more: [...pn.querySelectorAll('.rlinks > *')].map(x => x.textContent) }; });
  check('P1 in the day panel the done exercises (the first five) open that day\'s record, and the not-done ones are links to that exercise', st.n === 12 && st.links === 7 && st.btns === '0,1,2,3,4' && st.arrows === 12 && st.says.startsWith(info.names[0] + '，') && st.says.endsWith('，看這一天的紀錄') && /^#\/exercise\/.+/.test(st.href) && /^到每日看這一天\|修改(今天|昨天|前天| \d+\/\d+ )的紀錄$/.test(st.more.join('|')), st);
  const eyeBefore = st.eye;
  await ev(async () => { document.querySelector('.rsplit > .rpanel .rplist').scrollIntoView(); const sc = document.querySelector('.rpanel-scroll'); sc.scrollTop = 0; document.querySelectorAll('.rplist a.rpitem')[2].click(); await __t.idle(500); });
  st = await ev(() => { const b = document.querySelector('#back-d'), cs = getComputedStyle(b), r = b.getBoundingClientRect(), bar = document.querySelector('#acctbar').getBoundingClientRect();
    return { hash: location.hash, h1: document.querySelector('#main h1').textContent, shown: !b.hidden && r.width > 0, label: b.textContent.trim(), aria: b.getAttribute('aria-label'), svg: !!b.querySelector('svg'), tab: (document.querySelector('#tabs .tab.on') || {}).textContent,
      border: cs.borderTopWidth, bg: cs.backgroundColor, small: parseFloat(cs.fontSize) < parseFloat(getComputedStyle(document.body).fontSize), oneLine: r.height <= parseFloat(cs.lineHeight || 0) * 1.5 || r.height <= 2.8 * parseFloat(getComputedStyle(document.documentElement).fontSize), inBar: r.top >= bar.top && r.bottom <= bar.bottom, left: Math.round(r.left - bar.left), mainTop: Math.round(document.querySelector('#main').getBoundingClientRect().top), phone: !document.querySelector('#back-m').hidden && document.querySelector('#back-m').getClientRects().length > 0 }; });
  check('P2 clicking a not-done row opens that exercise\'s page, and "‹ 紀錄" (the page it came from) shows at the top left of the content: one line of small link text, no box, no border', st.hash === '#/exercise/' + info.ids[7] && st.h1 === info.names[7] && st.shown && st.label === '紀錄' && st.aria === '回到紀錄' && st.svg && st.border === '0px' && st.bg === 'rgba(0, 0, 0, 0)' && st.small && st.oneLine && st.inBar && st.left <= 50 && !st.phone && st.tab === '動作影片', st);
  const mainNoBack = await ev(async () => { await __t.go('#/library'); const o = { top: Math.round(document.querySelector('#main').getBoundingClientRect().top), back: !document.querySelector('#back-d').hidden }; history.back(); await __t.until(() => /^#\/exercise\//.test(location.hash), 2000, 15); await __t.idle(300); return o; });
  check('P2b the back link takes no room of its own: the content starts at the same height on a menu page without it', !mainNoBack.back && mainNoBack.top === st.mainTop, { mainNoBack, withBack: st.mainTop });
  await p.shot(path.join(OUT, 'exercise-back-1728.png'));
  await ev(async () => { history.back(); await __t.until(() => location.hash === '#/stats', 2000, 15); await __t.idle(600); });
  st = await ev(() => ({ hash: location.hash, tab: statsState.tab, on: document.querySelector('.rtab.on').textContent.trim(), eye: (document.querySelector('.rsplit > .rpanel .rbig-eye') || {}).textContent }));
  check('P3 "back" returns to the records page exactly as it was (same view, same day in the panel)', st.hash === '#/stats' && st.tab === 'month' && st.on === '月' && st.eye === eyeBefore, st);
  await ev(async () => { document.querySelectorAll('.rsplit > .rpanel .rplist button.rpitem')[2].click(); await __t.idle(500); });
  st = await ev(() => ({ hash: location.hash, tab: statsState.tab, on: document.querySelector('.rtab.on').textContent.trim(), h2: document.querySelector('.rsplit > .rpanel h2').textContent, sel: [...document.querySelectorAll('.rdone-it.sel b')].map(b => b.textContent).join(), sets: document.querySelectorAll('.rsplit > .rpanel .rset').length }));
  check('P3b clicking a done row shows that exercise on that day (its ball selected, its sets on the right)', st.hash === '#/stats' && st.tab === 'today' && st.on === '日' && st.h2 === info.names[2] && st.sel === info.names[2] && st.sets === info.sets[2], st);
  await tab('這個月');
  await ev(async () => { await __t.click('到每日看這一天'); await __t.idle(400); });
  dy = await dayState();
  check('P4 "see this day in the daily view" opens the daily view on that day', (await ev(() => statsState.tab)) === 'today' && eyeBefore.includes(`${+FROZEN.slice(5, 7)} 月`) && dy.balls > 0 && dy.panel === 1, dy);
  await ev(async () => { await __t.go('#/library'); await __t.idle(300); window.scrollTo(0, 640); await __t.idle(150); });
  const yLib = await ev(() => window.scrollY);
  await ev(async () => { const a = [...document.querySelectorAll('#main a[href^="#/exercise/"], #main a[href^="#/catalog/"]')].find(x => x.getBoundingClientRect().top > 0); a.click(); await __t.idle(500); });
  const yAfter = await ev(() => [location.hash.slice(0, 5), window.scrollY]);
  const backLib = await ev(() => document.querySelector('#back-d').textContent.trim());
  await ev(async () => { document.querySelector('#back-d').click(); await __t.idle(700); });
  st = await ev(() => ({ hash: location.hash, y: window.scrollY, backLib: document.querySelector('#back-d').hidden }));
  check('P5 from 動作影片 the link reads "‹ 動作影片"; pressing it puts the page back at the place it was scrolled to (a new page starts at the top), and on 動作影片 (a menu page) there is no back link', backLib === '動作影片' && yLib > 300 && yAfter[1] === 0 && st.hash === '#/library' && Math.abs(st.y - yLib) <= 2 && st.backLib, { backLib, yLib, yAfter, st });
  {
    const q = await open(FILE, 'fresh', { pre: PRE });
    const vis = () => [...document.querySelectorAll('.back-link')].filter(x => !x.hidden && x.getClientRects().length).map(x => x.id + '=' + x.textContent.trim()).join('|');
    const a = await q.ev(v => [eval(v)(), navIdx, document.querySelectorAll('.back-link svg').length], vis.toString());
    await q.ev(async () => { await __t.go('#/plans'); });
    const b = await q.ev(v => [eval(v)(), navIdx, location.hash], vis.toString());
    const pid = await q.ev(() => [...S.plans.values()][0].id);
    await q.ev(async id => { document.querySelector(`#main a[href="#/plan/${id}"]`).click(); await __t.until(() => location.hash === '#/plan/' + id, 2000, 15); await __t.idle(300); }, pid);
    const b2 = await q.ev(v => [eval(v)(), navIdx, location.hash, document.querySelector('#back-d').getAttribute('aria-label')], vis.toString());
    await q.ev(async () => { document.querySelector('#back-d').click(); await __t.until(() => location.hash === '#/plans', 2000, 15); await __t.idle(300); });
    const c = await q.ev(v => [eval(v)(), navIdx, location.hash, !!document.querySelector('#main h1') && document.querySelector('#main h1').textContent], vis.toString());
    await q.ev(async () => { await __t.go('#/stats'); await __t.go('#/settings'); });
    const d = await q.ev(v => [eval(v)(), navIdx, location.hash], vis.toString());
    await q.ev(async () => { history.back(); await __t.until(() => location.hash === '#/stats', 2000, 15); await __t.idle(300); });
    const d2 = await q.ev(v => [eval(v)(), navIdx, location.hash], vis.toString());
    await q.reload('#/plan/' + pid); await q.ev(() => __t.until(() => document.querySelector('#main h1'), 4000, 15));
    const e = await q.ev(v => [eval(v)(), navIdx, location.hash, document.querySelector('#tb-title').textContent], vis.toString());
    await q.ev(async () => { await __t.go('#/'); });
    const banner = await q.ev(async () => { await __t.go('#/'); return document.querySelector('.home').textContent.includes('存在瀏覽器的儲存區，不在這個資料夾裡') && !document.querySelector('.home').textContent.includes('只存在這個瀏覽器裡'); });
    /* 手機：「‹ 課表」在 ☰ 右邊；出現、不出現，☰ 和這一頁的名稱都不動 */
    await q.size(390, 844);
    const bar = () => { const r = s => { const b = document.querySelector(s).getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; }, t = document.querySelector('#tb-title').getBoundingClientRect();
      return { menu: r('#menu-btn'), mid: Math.round((t.left + t.right) / 2), tleft: Math.round(t.left), ttop: Math.round(t.top), title: document.querySelector('#tb-title').textContent, bar: r('.tb-in'), main: Math.round(document.querySelector('#main').getBoundingClientRect().top), back: document.querySelector('#back-m').hidden ? null : r('#back-m'), label: document.querySelector('#back-m').textContent.trim(), over: __t.overflow(), desk: getComputedStyle(document.querySelector('#acctbar')).display }; };
    const ph0 = await q.ev(async (v) => { await __t.go('#/plans'); return eval(v)(); }, bar.toString());
    const ph1 = await q.ev(async (v, id) => { document.querySelector(`#main a[href="#/plan/${id}"]`).click(); await __t.until(() => location.hash === '#/plan/' + id, 2000, 15); await __t.idle(300); return eval(v)(); }, bar.toString(), pid);
    await q.shot(path.join(OUT, 'm-topbar-390.png'));
    check('P6 freshly opened: no back link at all on the menu pages (訓練計劃, 課表, 紀錄, 設定); a plan opened from 課表 shows "‹ 課表", which goes back and disappears again; the browser\'s own back still works between menu pages; a plan page opened directly (nothing to go back to) has none',
      a[0] === '' && a[1] === 0 && a[2] === 2 && b[0] === '' && b[1] === 1 && b2[0] === 'back-d=課表' && b2[1] === 2 && b2[3] === '回到課表' && c[0] === '' && c[1] === 1 && c[2] === '#/plans' && c[3] === '課表' && d[0] === '' && d[2] === '#/settings' && d2[0] === '' && d2[2] === '#/stats' && e[0] === '' && e[1] === 0 && e[3] === '課表內容' && q.errs.length === 0, { a, b, b2, c, d, d2, e, errs: q.errs });
    check('P6b 390: the bar is one row of 52px; "‹ 課表" appears right of ☰ in that row; ☰, the page name (centred) and the content below do not move when it appears; nothing scrolls sideways; the desktop strip is not shown',
      ph0.back === null && ph1.back && ph1.label === '課表' && ph1.title === '課表內容' && ph0.title === '課表' && JSON.stringify(ph0.menu) === JSON.stringify(ph1.menu) && ph0.mid === ph1.mid && ph0.ttop === ph1.ttop && ph0.bar[3] === 52 && JSON.stringify(ph0.bar) === JSON.stringify(ph1.bar) && ph0.main === ph1.main
      && ph1.back[0] >= ph1.menu[0] + ph1.menu[2] - 1 && ph1.back[1] >= ph1.bar[1] && ph1.back[1] + ph1.back[3] <= ph1.bar[1] + ph1.bar[3] && ph1.back[0] + ph1.back[2] <= ph1.tleft && ph0.over <= 0 && ph1.over <= 0 && ph1.desk === 'none', { ph0, ph1 });
    check('R1 the backup reminder says where the data is (browser storage, not this folder)', banner === true);
    await q.close();
  }
  check('Z no page errors during the whole run', p.errs.length === 0, p.errs);
  await p.close();
  console.log(`\n${pass}/${pass + fail} checks passed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

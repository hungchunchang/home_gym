// 編輯課表最上面的「課表建議（N）」（M15、D33 A）：一份課表還缺什麼，一項一列（項目／缺什麼／去改的連結）。
// 邊改邊更新（整週的提醒邊打字就算、存了動作也算）、只提醒不擋存檔、什麼都不缺就整塊不見；連結跳到要改的那一格（調整、加入動作直接打開那個視窗）；
// ? 打開「排課表的參考」（說明頁那兩段：一份課表該寫清楚什麼、長輩的課表）；匯入課表檢查之後也列同一份（沒有連結）；沒有跳出瀏覽器的對話框；三種寬度都不會橫向溢出。
// 只開本機的網頁（沒有登入、沒有後端）；課表、動作都是編的。瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。
//   node test/web/cf_gaps.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）  OUT_DIR=截圖放哪裡
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_gaps');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {}, speaking: false, pending: false } }); } catch (e) {}`;
// 瀏覽器自己的對話框（alert、confirm、prompt）一個都不該出現：記下來
const NO_DIALOG = `window.__dlg = []; for (const k of ['alert', 'confirm', 'prompt']) window[k] = (...a) => { window.__dlg.push(k + ':' + String(a[0])); return k === 'confirm' ? true : null; };`;
const PRE = `(() => { ${NO_VOICE} ${NO_DIALOG} })();`;

const TOOLS = () => {
  const txt = e => e ? e.textContent.trim() : null;
  window.__gaps = () => {
    const box = document.querySelector('#main .gaps');
    return { shown: !!box && !box.hidden && box.getClientRects().length > 0, afterHead: !!box && !!box.previousElementSibling && box.previousElementSibling.classList.contains('page-head'),
      h2: box ? txt(box.querySelector('.gaps-h h2')) : null, q: !!(box && box.querySelector('.gaps-q')),
      rows: box ? [...box.querySelectorAll('.gaps-l li')].map(li => [li.dataset.gap, txt(li.querySelector('b')), txt(li.querySelector('span')), txt(li.querySelector('.gaps-go'))]) : [],
      top: box ? Math.round(box.getBoundingClientRect().top + scrollY) : null };
  };
  window.__go = async key => { const b = document.querySelector(`#main .gaps li[data-gap="${key}"] .gaps-go`); if (!b) throw new Error('沒有這一列的連結：' + key); b.click(); await __t.idle(400); await __t.frames(2); };
  window.__focus = () => { const a = document.activeElement; return a ? { tag: a.tagName, label: a.getAttribute('aria-label'), day: a.dataset ? a.dataset.day : undefined, inCard: a.closest('[data-g]') ? a.closest('[data-g]').dataset.g : null, text: txt(a) } : null; };
  window.__modal = () => { const m = __t.modal(); return m ? txt(m.querySelector('.modal-head h2')) : null; };
  window.__closeModals = async () => { for (let i = 0; i < 5 && __t.modal(); i++) { __t.modal().querySelector('.modal-x').click(); await __t.idle(200); } };
  window.__edit = async id => { await __t.go(`#/plan/${id}/edit`); await __t.until(() => document.querySelector('#main .page-head h1')); window.scrollTo(0, 0); await __t.frames(2); };
};
const SEED = async () => {
  const thin = title => ({ schema: 'workout-plan/v1', title, weekOf: '2026-12-07', notes: '', exercises: [
    { id: 'sit-stand', name: '椅子坐站', bodyParts: ['大腿前側', '臀部'], description: '坐下再站起來' },
    { id: 'heel-raise', name: '扶椅踮腳尖', bodyParts: ['小腿'], description: '扶著椅背踮腳' },
    { id: 'knee-ext', name: '坐姿抬腿', bodyParts: ['大腿前側'], description: '坐著把小腿抬直' }],
    sessions: [{ title: '陪練', day: 'sat', items: [
      { exerciseId: 'sit-stand', sets: 3, reps: 10, weightKg: 0, restSec: 60 },
      { exerciseId: 'heel-raise', sets: 3, reps: 20, restSec: 45 },
      { exerciseId: 'knee-ext', sets: 2, reps: 10, perSide: true, weightKg: 0, restSec: 45 }] }] });
  const a = await commitPlanImport(validatePlan(thin('王媽媽的課表（第 3 週）')));
  const b = await commitPlanImport(validatePlan(thin('截圖用的課表（第 3 週）')));
  const c = await commitPlanImport(validatePlan({ schema: 'workout-plan/v1', title: '很長的一次', weekOf: '2026-12-07', notes: '',
    exercises: [{ id: 'one-leg', name: '扶椅單腳站', bodyParts: ['平衡', '臀部'], description: '扶著椅背單腳站' }, { id: 'step', name: '原地踏步', bodyParts: ['心肺'], description: '站著踏步' }],
    sessions: [{ title: '長的那次', day: 'mon', items: [{ exerciseId: 'one-leg', sets: 2, durationSec: 20, perSide: true, restSec: 30 }, { exerciseId: 'step', sets: 3, durationSec: 1200, restSec: 60 }] }] }));
  return { a: a.id, b: b.id, c: c.id, thin: thin('貼進來的課表') };
};

(async () => {
  const srv = await front(DEPLOY_DIR, null);
  const P = await open(srv.url + '/', 'gaps', { pre: PRE, plans: 0 });
  await P.ev(TOOLS);
  const D = await P.ev(SEED);

  /* ---------- G1 樣品那份課表：五項，最上面 ---------- */
  await P.ev(id => __edit(id), D.a);
  let g = await P.ev(() => __gaps());
  check('G1 the plan editor opens with 課表建議（5） right under the page title (before the exercises), one row per item: 項目, 缺什麼, a link to fix it; and a ? button',
    g.shown && g.afterHead && g.h2 === '課表建議（5）' && g.q && same(g.rows, [
      ['what', '做什麼', '沒有平衡動作', '加平衡動作'],
      ['dose', '每次多久', '扶椅踮腳尖一組 20 下，超過 15 下', '調整'],
      ['freq', '多久練一次', '一週只排了 1 天肌力（建議 2–3 天）', '再排一天'],
      ['load', '多費力', '3 個動作都沒寫用多重，或做完該有多累', '調整'],
      ['prog', '怎麼往上加', '沒寫什麼時候加、一次加多少', '寫在整週的提醒']]), g);
  const top0 = g.top;

  /* ---------- G2 ? 打開一份課表該寫清楚什麼 ---------- */
  let r = await P.ev(async () => { document.querySelector('#main .gaps-q').click(); await __t.idle(300); const m = __t.modal(); const out = { title: __modal(), text: m ? m.querySelector('.modal-body').textContent : '' }; await __closeModals(); return out; });
  check('G2 the ? button opens the app\'s own dialog 排課表的參考: the same guide as the 說明 page (一份課表該寫清楚什麼, 長輩的課表)', r.title === '排課表的參考' && /一份課表該寫清楚什麼/.test(r.text) && /做什麼/.test(r.text) && /怎麼往上加/.test(r.text) && /長輩的課表/.test(r.text), r);

  /* ---------- G3 寫在整週的提醒：游標跳過去，邊打字就更新（還沒離開那一格），離開之後才存 ---------- */
  await P.ev(() => __go('prog'));
  let f = await P.ev(() => __focus());
  check('G3 寫在整週的提醒 puts the cursor in the plan\'s notes, and opens nothing', f && f.tag === 'TEXTAREA' && f.label === '整週的提醒' && (await P.ev(() => __modal())) === null, f);
  await P.send('Input.insertText', { text: '每個動作都能輕鬆做完的話，下一週每組多做 2 下。' });
  await P.ev(() => __t.frames(2));
  g = await P.ev(() => __gaps()); f = await P.ev(() => __focus());
  const saved0 = await P.ev(id => S.plans.get(id).notes, D.a);
  check('G4 typing the progression into the notes removes 怎麼往上加 at once (still typing, cursor still there), the section stays in the same place, nothing is saved before leaving the box',
    g.h2 === '課表建議（4）' && !g.rows.some(x => x[0] === 'prog') && f.label === '整週的提醒' && g.top === top0 && saved0 === '', { g, f, saved0 });
  r = await P.ev(async id => { document.activeElement.blur(); await __t.idle(400); return { notes: S.plans.get(id).notes, toast: __t.lastToast() }; }, D.a);
  check('G5 leaving the notes saves them as usual (only a reminder: saving is never held back while items are still missing)', r.notes === '每個動作都能輕鬆做完的話，下一週每組多做 2 下。' && r.toast === '已儲存', r);

  /* ---------- G6 調整：直接打開那個動作的調整；改了存了就更新 ---------- */
  await P.ev(() => __go('dose'));
  r = await P.ev(() => __modal());
  check('G6 調整 on 每次多久 opens 調整｜扶椅踮腳尖 (the exercise named in the row)', r === '調整｜扶椅踮腳尖', r);
  r = await P.ev(async () => { const m = __t.modal(), inp = m.querySelector('input[aria-label="下"]'); inp.value = '12'; inp.dispatchEvent(new Event('change', { bubbles: true })); await __t.click('儲存', m); await __t.idle(300); return __gaps(); });
  check('G7 changing it to 12 and saving removes 每次多久', r.h2 === '課表建議（3）' && !r.rows.some(x => x[0] === 'dose'), r);
  await P.ev(() => __go('load'));
  r = await P.ev(async () => { const t = __modal(), m = __t.modal(); m.querySelector('textarea').value = '做完還能再做兩三下'; await __t.click('儲存', m); await __t.idle(300); return { t, g: __gaps() }; });
  check('G8 調整 on 多費力 opens the first exercise without a weight or an effort note; writing how tiring it should feel counts it',
    r.t === '調整｜椅子坐站' && same(r.g.rows.find(x => x[0] === 'load'), ['load', '多費力', '2 個動作都沒寫用多重，或做完該有多累', '調整']), r);

  /* ---------- G9 加平衡動作：打開「加入動作」，加進去就不缺了 ---------- */
  await P.ev(() => __go('what'));
  r = await P.ev(() => __modal());
  check('G9 加平衡動作 opens the exercise picker of this plan (加入動作)', r === '加入動作', r);
  r = await P.ev(async () => { const m = __t.modal(); [...m.querySelectorAll('.pick-it')].find(b => b.querySelector('b').textContent === '扶椅單腳站').click(); await __t.idle(300);
    const t = __t.modal().querySelector('.modal-foot .btn-primary').textContent; await __t.click('都選好了（1 個）', __t.modal()); await __t.idle(400); return { t, open: !!__t.modal(), g: __gaps() }; });
  check('G10 adding a balance exercise removes 做什麼', r.t === '都選好了（1 個）' && !r.open && r.g.h2 === '課表建議（2）' && !r.g.rows.some(x => x[0] === 'what'), r);

  /* ---------- G11 再排一天：只有一次訓練時直接多加一次，游標到新的那一次的星期幾 ---------- */
  await P.ev(() => __go('freq'));
  r = await P.ev(id => ({ f: __focus(), n: S.plans.get(id).sessions.length, g: __gaps(), modal: __modal() }), D.a);
  check('G11 再排一天 with only one session adds a second one (same exercises) and puts the cursor on its weekday; the row now says it has no day yet',
    r.n === 2 && r.f.tag === 'SELECT' && r.f.day === '1' && r.modal === null && same(r.g.rows.find(x => x[0] === 'freq'), ['freq', '多久練一次', '「第 2 次訓練」還沒排星期幾', '排星期幾']), r);
  r = await P.ev(async () => { const s = document.activeElement; s.value = 'wed'; s.dispatchEvent(new Event('change', { bubbles: true })); await __t.idle(400); return __gaps(); });
  check('G12 picking Wednesday removes 多久練一次', r.h2 === '課表建議（1）' && same(r.rows.map(x => x[0]), ['load']), r);
  r = await P.ev(async () => { for (let k = 0; k < 2; k++) { await __go('load'); const m = __t.modal(); if (!m) break; m.querySelector('textarea').value = '做完有點累、還能再做兩下'; await __t.click('儲存', m); await __t.idle(300); } return __gaps(); });
  const done = await P.ev(() => ({ g: __gaps(), first: document.querySelector('#main .page-head').nextElementSibling.className }));
  check('G13 with nothing missing the whole section is gone (the page starts with the exercises)', !r.shown && r.rows.length === 0 && /\bgaps\b/.test(done.first) && !done.g.shown, { r, done });

  /* ---------- G14 總共多少：一次超過 60 分鐘，連結跳到那一次訓練 ---------- */
  await P.ev(id => __edit(id), D.c);
  g = await P.ev(() => __gaps());
  const tot = g.rows.find(x => x[0] === 'total') || [];
  await P.ev(() => __go('total')); f = await P.ev(() => __focus());
  check('G14 a session over 60 minutes is listed under 總共多少, and its link goes to that session\'s exercises; a plan with no strength exercise says so under 做什麼',
    /^「長的那次」大約 \d+ 分鐘，超過 60 分鐘$/.test(tot[2] || '') && tot[3] === '調整' && f.tag === 'H2' && f.inCard === '0' && same(g.rows.map(x => x[0]), ['what', 'total', 'prog']) && g.rows[0][2] === '沒有肌力動作', { g, f });

  /* ---------- G15 匯入課表：檢查之後列同一份（沒有連結）；範例課表什麼都不缺 ---------- */
  r = await P.ev(async raw => {
    await __t.go('#/plans'); openImportDialog(); await __t.idle(300);
    const m = __t.modal(), ta = m.querySelector('textarea'); ta.value = JSON.stringify(raw); ta.dispatchEvent(new Event('input', { bubbles: true })); await __t.until(() => m.querySelector('.msg-ok, .msg-err'), 2000); await __t.idle(300);
    const box = m.querySelector('.gaps'), rows = box ? [...box.querySelectorAll('.gaps-l li')].map(li => [li.dataset.gap, li.querySelector('b').textContent, li.querySelector('span').textContent]) : [];
    const out = { title: __modal(), shown: !!box && !box.hidden, h2: box ? box.querySelector('h2').textContent : null, rows, links: box ? box.querySelectorAll('.gaps-go').length : -1 };
    await __t.click('填入範例課表', m); await __t.idle(300);
    const box2 = m.querySelector('.gaps'); out.sample = { shown: !!box2 && !box2.hidden && box2.getClientRects().length > 0, ok: !!m.querySelector('.msg-ok') };
    return out;
  }, D.thin);
  check('G15 importing a plan shows the same list after the check (no links, since it is not saved yet); the built-in sample plan has nothing missing',
    r.title === '貼上課表' && r.shown && r.h2 === '課表建議（5）' && r.links === 0 && same(r.rows.map(x => x[0]), ['what', 'dose', 'freq', 'load', 'prog']) && r.rows[1][2] === '扶椅踮腳尖一組 20 下，超過 15 下' && r.sample.ok && !r.sample.shown, r);
  await P.ev(() => __closeModals());

  /* ---------- W 三種寬度（截圖）---------- */
  const shot = async (name, w, h, full) => {
    await P.ev(() => { document.querySelector('#toast-root').replaceChildren(); });   // 前面留下來的「已儲存」不要擋到畫面
    const sz = await P.ev(() => [document.documentElement.clientWidth, Math.max(document.documentElement.scrollHeight, innerHeight)]);
    const r = await P.send('Page.captureScreenshot', full ? { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: sz[0], height: Math.min(sz[1], w === 390 ? 2400 : 1500), scale: 1 } } : { format: 'png' });
    fs.writeFileSync(path.join(OUT, `${name}-${w}.png`), Buffer.from(r.result.data, 'base64')); };
  const over = {};
  for (const [w, h] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await P.size(w, h); over[w] = {};
    await P.ev(id => __edit(id), D.b);
    if (w === 390) {   // 手機：先收成一行，第一個動作的按鈕第一個畫面就看得到；按標題打開、再按收起來
      const st = () => P.ev(() => { const b = document.querySelector('#main .gaps-t'), l = document.querySelector('#main .gaps-l'), sw = document.querySelector('#main .item-ctl').getBoundingClientRect(); return { open: b.getAttribute('aria-expanded'), list: l.getClientRects().length > 0, h: Math.round(document.querySelector('#main .gaps').getBoundingClientRect().height), sw: Math.round(sw.bottom), vh: innerHeight }; });
      const s0 = await st(); await shot('edit-gaps-shut', w, h, true); await P.ev(async () => { document.querySelector('#main .gaps-t').click(); await __t.frames(2); }); const s1 = await st();
      await P.ev(async () => { document.querySelector('#main .gaps-t').click(); await __t.frames(2); }); const s2 = await st(); await P.ev(async () => { document.querySelector('#main .gaps-t').click(); await __t.frames(2); });
      check('W0 390: 課表建議（5） is one line at first, so the first exercise and its buttons are on the first screen; its title opens the list and shuts it again', s0.open === 'false' && !s0.list && s0.h < 70 && s0.sw < s0.vh && s1.open === 'true' && s1.list && s2.open === 'false' && !s2.list, { s0, s1, s2 });
    }
    over[w].gaps = await P.ev(() => __t.overflow()); over[w].rows = await P.ev(() => __gaps().rows.length); await shot('edit-gaps', w, h, true);
    await P.ev(async () => { window.scrollTo(0, 0); document.querySelector('#main .gaps-q').click(); await __t.idle(300); }); over[w].guide = await P.ev(() => { const m = __t.modal(); return __t.overflow() + Math.max(0, m.scrollWidth - m.clientWidth); }); await shot('guide', w, h, false); await P.ev(() => __closeModals());
    await P.ev(id => __edit(id), D.a); over[w].done = await P.ev(() => __t.overflow()); await shot('edit-done', w, h, true);
    await P.ev(async raw => { await __t.go('#/plans'); openImportDialog(); await __t.idle(300); const m = __t.modal(); m.querySelector('textarea').value = JSON.stringify(raw); m.querySelector('textarea').dispatchEvent(new Event('input', { bubbles: true })); await __t.until(() => m.querySelector('.msg-ok, .msg-err'), 2000); await __t.idle(300); m.querySelector('.gaps').scrollIntoView({ block: 'center' }); await __t.frames(2); }, D.thin);
    over[w].imp = await P.ev(() => { const m = __t.modal(); return __t.overflow() + Math.max(0, m.scrollWidth - m.clientWidth); }); await shot('import-gaps', w, h, false);
    await P.ev(() => __closeModals());
  }
  await P.size(1728, 1000);
  check('W1 nothing sticks out sideways at 1728, 1280 and 390 (the editor with the list, without it, the ? dialog and the import check)', Object.values(over).every(o => o.gaps <= 0 && o.done <= 0 && o.imp <= 0 && o.guide <= 0 && o.rows === 5), over);
  const dlg = await P.ev(() => window.__dlg);
  check('W2 no browser dialog (alert, confirm, prompt) at any point', dlg.length === 0, dlg);
  check('W3 no errors on the page during all of this', P.errs.length === 0, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await P.close(); await srv.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

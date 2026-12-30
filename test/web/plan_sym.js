// 排課表那一圈的畫面要整齊、對稱（中文、英文、日文；1728、1280、390 三種寬度）：
// 「新增課表」的每一種樣子（沒登入、選 AI、照三步連、連上了、等課表、排好了）、「其他方式」、從那裡打開的視窗（手動新增、本機 AI、給 AI 的提示詞、匯入課表）、
// 排到日期、設定的「連接的 AI」、課表頁（清單、幫某一天選課表、看課表、編輯課表）。
// 同一組的按鈕一樣寬、左右兩邊對齊；並排的按鈕一樣寬；字不會擠成好幾行、不會只剩一個字掉到下一行；沒有東西超出畫面。
// 連接器是真的走一遍（本機的後端、假帳號），「打開 Claude」不會真的開分頁，剪貼簿只記下內容；瀏覽器是靜音的。
//   node test/web/plan_sym.js      CF_PORT=後端的埠  SHOTS=截圖另外放一份到哪裡（有給才放）  LANGS=zh,en,ja（只跑其中幾種）
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('plan_sym');
const { client } = require('../server/connect.js');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 9797), SHOTS = process.env.SHOTS || null;
const LANGS = (process.env.LANGS || 'zh,en,ja').split(',');
const WIDTHS = [[1728, 1000], [1280, 800], [390, 844]];
const pad = n => String(n).padStart(2, '0'), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ahead = wd => { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() !== wd) d.setDate(d.getDate() + 1); return d; };
const WED = ahead(3), SAT = ahead(6), TOMORROW = (() => { const d = new Date(); d.setDate(d.getDate() + 1); return ymd(d); })();
const PLAN = {
  title: '腿力與平衡（測試）', notes: '每週每組加 1 下，加到 12 下再加重量',
  exercises: [{ id: 'sym-chair-squat', name: '椅子深蹲（測試）', bodyParts: ['大腿前側'] }, { id: 'sym-wall-push', name: '扶牆伏地挺身（測試）', bodyParts: ['胸部'] }],
  sessions: [{ title: '腿和手', day: 'wed', items: [{ exerciseId: 'sym-chair-squat', sets: 2, reps: 10, weightKg: 2 }, { exerciseId: 'sym-wall-push', sets: 2, reps: 8 }] },
    { title: '再一次', day: 'sat', items: [{ exerciseId: 'sym-chair-squat', sets: 2, reps: 10, weightKg: 2 }] }],
};
const SCHED = [{ date: ymd(WED), session: 1 }, { date: ymd(SAT), session: 2 }];
const PRE = `(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.__copied = []; try { if (!navigator.clipboard) Object.defineProperty(navigator, 'clipboard', { value: {}, configurable: true }); navigator.clipboard.writeText = async t => { window.__copied.push(String(t)); }; } catch (e) {}
  for (const k of ['alert', 'confirm', 'prompt']) window[k] = () => null; })();`;

/* 量版面：一組按鈕（寬、左右邊）、字有幾行、超出 */
const HELP = () => {
  const R = el => el.getBoundingClientRect();
  const vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  /* 一段字排成幾行：用 Range 一個字一個字量，每一行的上緣（差 3px 內算同一行）；按鈕裡的字也算 */
  const lineTops = el => { const t = document.createTreeWalker(el, NodeFilter.SHOW_TEXT); const tops = []; let n;
    while ((n = t.nextNode())) { for (let i = 0; i < n.length; i++) { if (/\s/.test(n.data[i])) continue; const r = document.createRange(); r.setStart(n, i); r.setEnd(n, i + 1); const b = r.getBoundingClientRect(); if (b.width) tops.push(b.top); } }
    const lines = []; for (const y of tops.sort((a, b) => a - b)) { const l = lines.find(x => Math.abs(x.y - y) <= 3); if (l) l.n++; else lines.push({ y, n: 1 }); }
    return lines; };
  window.__lines = el => Math.max(1, lineTops(el).length);
  /* 只剩一個字掉到最後一行 */
  window.__orphan = el => { const ls = lineTops(el); return ls.length > 1 && ls[ls.length - 1].n === 1; };
  window.__modalBox = () => { const m = __t.modal(); if (!m) return null; const r = R(m), b = m.querySelector('.modal-body');
    return { fits: r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5, innerX: b ? b.scrollWidth - b.clientWidth : 0, box: [r.left, r.top, r.width, r.height].map(Math.round) }; };
  window.__closeAll = async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2); };
  window.__aip = () => { const m = __t.modal(); return m && m.querySelector('.aip'); };
  window.__add = async () => { await __closeAll(); openAddPlan({ date: null }); await __t.until(() => __t.modal()); await __t.idle(250); const lk = __t.find('連接 AI', __t.modal()); if (lk && lk.getClientRects().length) { lk.click(); await __t.idle(200); } await __t.frames(2); };
  /* 這個畫面上所有看得到的按鈕、連結按鈕：字掉到只剩一個字、或擠成三行以上的 */
  window.__ragged = root => { const out = []; for (const b of root.querySelectorAll('.btn, .aip-app, button.date-link')) { if (!vis(b)) continue; const n = __lines(b); if (n >= 3 || (n >= 2 && __orphan(b))) out.push(b.textContent.trim() + ':' + n); } return out; };
  /* 一行標籤（way-row strong、set-line .label…）擠成三行以上、或只剩一個字 */
  window.__labels = (root, sel) => [...root.querySelectorAll(sel)].filter(vis).map(e => ({ t: e.textContent.trim(), n: __lines(e), o: __orphan(e) })).filter(x => x.n >= 3 || (x.n >= 2 && x.o));
  /* 按鈕裡的字超出按鈕（被切掉） */
  window.__clip = root => [...root.querySelectorAll('.btn, .aip-app, .seg button')].filter(vis).filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.trim());
  /* 一組按鈕一樣寬、一樣高（差 1.5px 以內） */
  window.__same = (els, row) => { els = els.filter(vis); const r = els.map(R), w = r.map(x => x.width), hh = r.map(x => x.height), t = r.map(x => x.top);
    return { n: els.length, ok: els.length < 2 || (Math.max(...w) - Math.min(...w) <= 1.5 && Math.max(...hh) - Math.min(...hh) <= 1.5 && (!row || Math.max(...t) - Math.min(...t) <= 2)), w: w.map(Math.round), t: t.map(Math.round), txt: els.map(e => e.textContent.trim()) }; };
  /* 右邊一欄：一樣寬，右邊也對齊 */
  window.__col = els => { els = els.filter(vis); const s = __same(els), rt = els.map(e => R(e).right); return { ...s, ok: s.ok && (rt.length < 2 || Math.max(...rt) - Math.min(...rt) <= 1.5) }; };
  /* 手機：按鈕一列一列排滿外框的內寬（左右都貼齊），同一列的一樣寬 */
  window.__fill = (box, els) => { els = els.filter(vis); if (!els.length) return { ok: true, n: 0 };
    const b = R(box), s = getComputedStyle(box), L = b.left + parseFloat(s.paddingLeft) + parseFloat(s.borderLeftWidth), Rt = b.right - parseFloat(s.paddingRight) - parseFloat(s.borderRightWidth);
    const rows = []; for (const e of els) { const r = R(e); let row = rows.find(x => Math.abs(x.top - r.top) <= 2); if (!row) rows.push(row = { top: r.top, rs: [] }); row.rs.push(r); }
    const bad = rows.filter(row => { row.rs.sort((a, c) => a.left - c.left); const w = row.rs.map(x => x.width); return Math.abs(row.rs[0].left - L) > 1.5 || Math.abs(row.rs[row.rs.length - 1].right - Rt) > 1.5 || Math.max(...w) - Math.min(...w) > 1.5; });
    return { ok: !bad.length, n: els.length, rows: rows.map(row => row.rs.map(x => [Math.round(x.left), Math.round(x.width)])), box: [Math.round(L), Math.round(Rt)], txt: els.map(e => e.textContent.trim()) }; };
  /* 每一組按鈕（視窗底下、其他方式的每一列、選項、等課表的兩顆、課表清單每一列、每一次訓練、每一個動作、標題旁邊、加入動作）：
     電腦上一樣寬；手機上排滿外框、一樣寬。連結樣子的（btn-ghost）不算。用畫面上的位置找，不靠 class，舊的版面也量得出來 */
  /* 電腦上：排成一排、一樣寬（一排放不下改成格子的，就要排滿外框）；其他方式那一欄是上下疊的，不用同一排 */
  window.__eqAll = root => { const ph = innerWidth <= 700, groups = [], bad = [];
    const btns = (el, deep) => [...el.querySelectorAll(deep ? '.btn' : ':scope > .btn, :scope > button')].filter(e => vis(e) && !e.classList.contains('btn-ghost'));
    const add = (name, box, els, phone = ph) => { if (box && vis(box) && els.length) groups.push({ name, box, els, phone }); };
    for (const f of root.querySelectorAll('.modal-foot')) add('foot', f, btns(f));
    for (const r of root.querySelectorAll('.way-row')) { const b = r.querySelector('.btn'); if (b) add('way', b.parentElement, btns(b.parentElement), innerWidth <= 600); }
    for (const sg of root.querySelectorAll('.seg')) add('seg', sg, btns(sg));
    const w = root.querySelector('.aip-wait .btn-line'); if (w) add('wait', w.parentElement, btns(w.parentElement));
    for (const r of root.querySelectorAll('.plan-row, .item-row')) if (!r.lastElementChild.classList.contains('item-ctl')) add(r.className, r.lastElementChild, btns(r.lastElementChild));   // 編輯課表每個動作那一排是上移、下移的小圖示，不算
    for (const r of root.querySelectorAll('.day-row')) { const b = r.querySelector('.btn:not(.btn-ghost)'); if (b) add('day-row', b.parentElement, btns(b.parentElement)); }
    for (const hd of root.querySelectorAll('.page-head')) add(hd.classList.contains('ph-room') ? 'page-room' : hd.classList.contains('ph-line') ? 'page-line' : 'page-head', hd, btns(hd, true));   // ph-room：標題右邊有小房間，按鈕在標題旁邊或下面、不疊到標題（使用者 12-30 看過示意圖）   // ph-line：手機上標題和按鈕同一排，按鈕靠右
    const pa = root.querySelector('[data-add]'); if (pa) add('add', pa.parentElement, btns(pa.parentElement));
    const line = g => { const b = R(g.box), t = R(g.box.firstElementChild), rs = g.els.map(R), last = rs[rs.length - 1];   // 右邊貼齊、和標題上下對齊、沒有疊到標題
      return { ok: Math.abs(last.right - b.right) <= 1.5 && rs.every(r => Math.abs((r.top + r.bottom) / 2 - (t.top + t.bottom) / 2) <= 2 && r.left >= t.right - .5), n: rs.length, rows: [rs.map(x => [Math.round(x.left), Math.round(x.width)])], txt: g.els.map(e => e.textContent.trim()) }; };
    const room = g => { const b = R(g.box), t = R(g.box.querySelector('h1')), rs = g.els.map(R); return { ok: rs.every(r => r.left >= b.left && r.right <= b.right + .5 && (r.top >= t.bottom - .5 || r.left >= t.right - .5)), n: rs.length, rows: [rs.map(x => [Math.round(x.left), Math.round(x.width)])], txt: g.els.map(e => e.textContent.trim()) }; };
    for (const g of groups) { const r = g.name === 'page-room' ? room(g) : g.phone && g.name === 'page-line' ? line(g) : g.phone || /grid/.test(getComputedStyle(g.box).display) && g.name !== 'seg' ? __fill(g.box, g.els) : __same(g.els, g.name !== 'way'); if (!r.ok) bad.push({ g: g.name, ...r }); }
    return bad; };
};
const steady = (p) => p.ev(async () => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const m = document.querySelector('#modal-root .modal:last-child'); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, m ? m.getBoundingClientRect().height : 0].join(); same = k === last ? same + 1 : 0; last = k; } });

(async () => {
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const C = client({ url: be.url });
  for (const L of LANGS) {
    const A = await open(be.url + '/?lang=' + L + '#/plans', 'symA' + L, { pre: PRE, plans: 0 });
    const help = async () => { await A.ev(HELP0); await A.ev(HELP); await A.ev(() => __settle()); };
    await help();
    const M = {};   // 每個畫面、每種寬度量到的東西
    const shots = async (name, measure, prep) => {
      M[name] = {};
      for (const [w, hh] of WIDTHS) {
        await A.size(w, hh); await steady(A); if (prep) await A.ev(prep); await A.ev(() => __t.frames(2));
        M[name][w] = await A.ev(measure);
        const f = `${L}-${name}-${w}.png`; await A.shot(path.join(OUT, f)); if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.copyFileSync(path.join(OUT, f), path.join(SHOTS, f)); }
      }
      await A.size(1728, 1000); await steady(A);
      verdict(name, M[name]);
      return M[name];
    };
    /* 每個畫面量三件事：有沒有東西超出、每一組按鈕是不是一樣寬又對齊、字有沒有擠成好幾行或被切掉 */
    const addM = () => { const m = __t.modal(); if (!m) return null; const ph = innerWidth <= 600;
      return { ...__modalBox(), over: __t.overflow(), eq: __eqAll(m),
        col: ph ? { ok: true } : __col([...m.querySelectorAll('.ways .btn')]),   // 電腦上「其他方式」的按鈕是右邊一欄
        apps: __same([...m.querySelectorAll('.aip-app')]),
        ragged: __ragged(m), clip: __clip(m), labels: __labels(m, '.way-row strong, .aip-h h2, .aip-steps b, .aip-wait h3, .aip-reads dt, .aip-reads-s b, .aip-miss b') }; };
    const dlgM = () => { const m = __t.modal(); if (!m) return null;
      return { ...__modalBox(), over: __t.overflow(), eq: __eqAll(m), col: { ok: true }, ragged: __ragged(m), clip: __clip(m), labels: __labels(m, '.modal-head h2, th, .field > label, .way-row strong') }; };
    const pageM = () => { const r = document.querySelector('#main');
      return { over: __t.overflow(), eq: __eqAll(r),
        col: { ok: true },
        ragged: __ragged(r), clip: __clip(r), labels: __labels(r, 'h1, h2, .plan-row strong, .label') }; };
    /* 一個畫面三種寬度一起看 */
    const verdict = (name, m) => {
      const bad = k => Object.entries(m).filter(([, x]) => x && !k(x)).map(([w, x]) => w);
      const fitsBad = bad(x => x.over <= 0 && (x.fits === undefined || (x.fits && x.innerX <= 0)));
      check(`${L} ${name}: nothing sticks out of the screen or the dialog (1728, 1280, 390)`, !fitsBad.length, fitsBad.map(w => ({ w, over: m[w].over, fits: m[w].fits, innerX: m[w].innerX })));
      const eqBad = bad(x => !x.eq.length && x.col.ok && (!x.apps || x.apps.ok));
      check(`${L} ${name}: buttons in one group are the same width and line up on both edges`, !eqBad.length, eqBad.map(w => ({ w, eq: m[w].eq, col: m[w].col.ok ? undefined : m[w].col, apps: m[w].apps && !m[w].apps.ok ? m[w].apps : undefined })));
      const txtBad = bad(x => !x.ragged.length && !x.clip.length && !x.labels.length);
      check(`${L} ${name}: no button or label squeezed into three lines, left with one character on a line, or cut off`, !txtBad.length, txtBad.map(w => ({ w, ragged: m[w].ragged, clip: m[w].clip, labels: m[w].labels })));
    };

    // ---------- 沒登入 ----------
    await A.ev(() => __add());
    await shots('add-signed-out', addM);
    // ---------- 登入，選 AI ----------
    await A.ev(async (L) => { await __closeAll(); await __signIn('g-sym-' + L, 'sym-' + L + '@example.com', '小安'); await __t.idle(300);
      S.needs.items.who = { t: '78 歲，女性', at: ymd() }; S.needs.items.goal = { t: '走路更穩', at: ymd() }; S.selfCheck = { at: ymd(), kind: 'ok' }; }, L);
    await A.ev(() => __add());
    await shots('add-pick', addM);
    await shots('add-ways', addM, () => { const b = __t.modal().querySelector('.modal-body'); b.scrollTop = b.scrollHeight; });   // 捲到「其他方式」
    await A.ev(() => { __t.modal().querySelector('.modal-body').scrollTop = 0; });
    await A.ev(async () => { __aip().querySelector('.aip-app').click(); await __t.idle(250); });
    await shots('add-steps', addM);
    const acct = await C.account('g-sym-' + L, 'sym-' + L + '@example.com', '小安');
    const claude = await C.connect(acct);
    await A.ev(async () => { await __t.until(() => __aip() && __aip().querySelector('.aip-stat.on'), 12000, 100); await __t.idle(250); });
    await shots('add-ready', addM);
    await A.ev(async () => { __aip().querySelector('.aip-go').click(); await __t.until(() => __aip().querySelector('.aip-wait')); await __t.idle(200); });
    await shots('add-waiting', addM);
    const add = await C.run(claude.access, 'add_plan', { plan: PLAN, schedule: SCHED });
    await A.ev(async () => { await __t.until(() => __t.modal() && __t.modal().querySelector('.aip-arrive'), 15000, 100); await __t.idle(300); });
    await shots('add-arrived', addM);
    // 排到日期（排好了 › 改日期）
    await A.ev(async () => { __t.modal().querySelector('.modal-foot .btn').click(); await __t.until(() => document.querySelectorAll('#modal-root .modal').length === 2); await __t.idle(250); });
    await shots('assign', dlgM);
    // ---------- 其他方式打開的視窗 ----------
    const way = async (sel, k, name) => { await A.ev(async (sel, k) => { await __add(); [...document.querySelectorAll(sel)].filter(b => b.getClientRects().length).at(k).click(); await __t.until(() => __t.modal() && !__t.modal().querySelector('.aip')); await __t.idle(300); }, sel, k); await shots(name, dlgM); };
    await way('.add-way', 2, 'new-plan');
    await way('.way-row button', -1, 'local-ai');
    await way('.add-way', 1, 'prompt');
    await way('.add-way', 0, 'import');
    await A.ev(async () => { __t.modal().querySelectorAll('.modal-foot .btn')[1].click(); await __t.until(() => __t.modal().querySelector('.msg-ok')); await __t.idle(250); });
    await shots('import-checked', dlgM);
    await A.ev(() => __closeAll());
    // ---------- 設定：連接的 AI ----------
    await A.ev(async () => { await __t.go('#/settings', 450); await __t.sec('ai'); await __t.idle(300); });
    await shots('settings-ai', () => { const c = document.querySelector('#ai-card');
      return { over: __t.overflow(), eq: [], col: __col([...c.querySelectorAll('.set-line > .btn')]), ragged: __ragged(c), clip: __clip(c), labels: __labels(c, '.label, .set-line .muted') }; },
      () => { const c = document.querySelector('#ai-card'); window.scrollTo(0, Math.max(0, c.getBoundingClientRect().top + scrollY - 90)); });
    // ---------- 課表頁 ----------
    const pid = await A.ev(() => [...S.plans.values()][0].id);
    await A.ev(async () => { await __t.go('#/plans', 450); });
    await shots('plans', pageM, () => window.scrollTo(0, 0));
    await A.ev(async d => { await __t.go('#/plans/for/' + d, 450); }, TOMORROW);
    await shots('plans-for', pageM, () => window.scrollTo(0, 0));
    await A.ev(async id => { await __t.go('#/plan/' + id, 450); }, pid);
    await shots('plan', pageM, () => window.scrollTo(0, 0));
    await A.ev(async id => { await __t.go('#/plan/' + id + '/edit', 450); }, pid);
    await shots('plan-edit', pageM, () => window.scrollTo(0, 0));
    fs.writeFileSync(path.join(OUT, `measure-${L}.json`), JSON.stringify(M, null, 1));
    check(`${L} X1 no page errors`, A.errs.length === 0, A.errs.slice(0, 3));
    await A.close();
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

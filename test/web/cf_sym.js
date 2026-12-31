// 左右對稱（D-sym）：同一組的按鈕一樣寬、兩邊對齊；字不會被切掉。中文、英文、日文，1728 和 390 寬各看一次：
// 設定（選項同一欄、分段按鈕每格一樣寬、備份和政策的按鈕一樣寬）、紀錄最上面（動作｜肌群、最佳｜匯出紀錄）和前一天／後一天、
// 家人的邀請、動作影片的篩選（手機）、自我檢查（是／否、「可略過」）、改示範、寫筆記、連接 AI 的同意頁、MCP 說明頁的「讀取／寫入」標籤。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔），帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的。
//   node test/web/cf_sym.js      CF_PORT=後端的埠（預設 9830）
const { open } = require('./lib/cdp.js'); const { backend, front, HELP } = require('./lib/env.js');
const { prepare } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 9830);

const TOOLS = () => {
  try { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); } catch (e) {}
  const R = e => e.getBoundingClientRect(), vis = e => !!e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden';
  const spread = els => { const w = els.map(e => R(e).width); return Math.round((Math.max(...w) - Math.min(...w)) * 10) / 10; };
  const clipped = els => els.filter(b => b.scrollWidth > b.clientWidth + 1).length;
  window.__calm = async () => { await __t.frames(2); await __t.idle(200); };
  window.__closeAll = async () => { for (let i = 0; i < 5; i++) { const m = __t.modal(); if (!m) break; m.querySelector('.modal-x').click(); await __t.idle(150); } };
  window.__go = async h => { await __closeAll(); if (location.hash === h) { location.hash = '#/settings'; await __t.idle(100); } location.hash = h; await __t.until(() => document.querySelector('#main > *') && location.hash === h); await __calm(); };
  window.__sym = async () => {
    const out = { over: [] }, over = at => { const o = document.documentElement.scrollWidth - document.documentElement.clientWidth; if (o > 0) out.over.push(at + ':' + o); };
    /* 設定 */
    await __go('#/settings');
    const ctl = []; out.segs = []; out.segClip = 0; out.btnGroups = [];   // 一格一格打開來量（收起來的看不到）
    for (const b of [...document.querySelectorAll('#main .set-h')]) {
      if (b.getAttribute('aria-expanded') !== 'true') b.click(); await __calm(); const sec = b.closest('.set-sec'), body = sec.querySelector('.set-b');
      if (!body.classList.contains('ai-set')) {
        ctl.push(...[...body.querySelectorAll(':scope > .cfg-row.wide')].map(r => { const c = r.lastElementChild, a = R(c), b = R(r); return { l: Math.round(a.left), r: Math.round(a.right), rl: Math.round(b.left), rr: Math.round(b.right) }; }));
        out.segs.push(...[...body.querySelectorAll('.seg')].filter(vis).map(s => spread([...s.children])).filter(x => x > 1)); out.segClip += clipped([...body.querySelectorAll('.seg > button')]);
      }
      out.btnGroups.push(...[...body.querySelectorAll('.set-btns')].map(g => spread([...g.children].filter(vis)))); over('settings-' + sec.dataset.set);
    }
    out.ctlN = ctl.length;
    out.ctlLeft = new Set(ctl.map(c => c.l)).size; out.ctlRight = new Set(ctl.map(c => c.r)).size;
    out.ctlFill = ctl.every(c => Math.abs(c.l - c.rl) <= 1 && Math.abs(c.r - c.rr) <= 1);
    out.ctlRightEdge = ctl.every(c => Math.abs(c.r - c.rr) <= 1);
    /* 紀錄：每日 */
    Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', sub: null, day: null, week: null, month: null, detail: false, list: false });
    await __go('#/stats');
    const top = document.querySelector('.rtop'), segs = [...top.querySelectorAll('.runit > button')], ends = [...top.querySelectorAll('.rend > .btn')];
    out.unitSpread = spread(segs); out.endSpread = spread(ends); out.topClip = clipped([...segs, ...ends]);
    out.endKids = ends.map(b => b.className.includes('rbest-b') ? 'best' : b.className.includes('rexp-b') ? 'exp' : '?');
    const dn = [...document.querySelectorAll('.rday-nav > .btn')]; out.dayNav = spread(dn); out.dayClip = clipped(dn);
    over('records-day');
    /* 紀錄：週（上一週、下一週） */
    Object.assign(statsState, { tab: 'week', last: 'week', week: null });
    await __go('#/settings'); await __go('#/stats');
    const nb = [...document.querySelectorAll('.rnav > .rnav-b')].filter(vis); out.weekNav = nb.length === 2 ? spread(nb) : 'n=' + nb.length; out.weekClip = clipped(nb);
    over('records-week');
    /* 家人：邀請 */
    await __go('#/family');
    const row = document.querySelector('#main .room-inv > .inv-row');
    if (row) { const inp = R(row.querySelector('input')), bs = [...row.querySelectorAll(':scope > .btn')], b0 = R(bs[0]), b1 = R(bs[bs.length - 1]);
      out.inv = { n: bs.length, spread: spread(bs), left: Math.round(b0.left - inp.left), right: Math.round(inp.right - b1.right), sameRow: Math.abs(b0.top - b1.top) < 2, clip: clipped(bs) }; }
    over('family');
    /* 動作影片：篩選 */
    await __go('#/library');
    const lt = document.querySelector('#main .lib-tools'), search = lt.querySelector('input'), sels = [...lt.querySelectorAll('select')];
    const cells = [search, ...sels];
    out.lib = { n: cells.length, spread: spread(cells), sameRow: Math.abs(R(cells[0]).top - R(cells[1]).top) < 2 && Math.abs(R(cells[2]).top - R(cells[3]).top) < 2 && R(cells[2]).top > R(cells[0]).bottom,
      left: Math.round(R(cells[2]).left - R(cells[0]).left), right: Math.round(R(cells[1]).right - R(cells[3]).right) };
    /* 自我檢查 */
    openSelfCheck(() => {}); await __t.until(() => __t.modal()); await __calm();
    const m = __t.modal(), h2 = m.querySelector('.modal-head h2'), tag = h2.querySelector('.pq-tag'), first = document.createRange();
    first.setStart(h2.firstChild, 0); first.setEnd(h2.firstChild, 1); const f = first.getBoundingClientRect(), t = R(tag);
    out.pqTag = t.top < f.bottom && t.bottom > f.top ? 'same-line' : Math.abs(t.left - R(h2).left) <= 1 ? 'own-line-flush' : 'indented';
    out.pqSegs = [...m.querySelectorAll('.pq-row .seg')].map(s => spread([...s.children])).filter(x => x > 1);
    await __closeAll();
    /* 改示範、寫筆記 */
    const ex = [...S.exercises.values()].find(e => !e.follow && (catOf(e) || (e.photos && e.photos.length)));
    await __go('#/exercise/' + ex.id);
    const demoBtn = [...document.querySelectorAll('#main .ex-under > .btn')].find(b => b.textContent === $t('改示範'));
    demoBtn.click(); await __t.until(() => __t.modal()); await __calm();
    const foot = __t.modal().querySelector('.modal-foot'), fb = [...foot.children].filter(e => e.matches('.btn') && vis(e)), ghost = foot.querySelector('.btn-ghost');
    const last2 = fb.slice(-2);
    out.demoFoot = { spread: spread(last2), sameRow: Math.abs(R(last2[0]).top - R(last2[1]).top) < 2, ghostAbove: ghost ? R(ghost).bottom <= R(last2[0]).top + 1 : null, clip: clipped(fb) };
    await __closeAll();
    const notesTab = document.querySelectorAll('#main .ex-tabs .rtab')[1]; notesTab.click(); await __calm();
    document.querySelector('#main .exn-add button[data-k="text"]').click(); await __calm();
    const acts = [...document.querySelectorAll('#main .ex-acts.eq2 > .btn')];
    out.noteActs = { n: acts.length, spread: spread(acts), clip: clipped([...acts, ...document.querySelectorAll('#main .exn-add .btn'), ...document.querySelectorAll('#main .ex-tabs .rtab')]) };
    over('exercise');
    /* 連接 AI 的同意頁 */
    await __go('#/connect?' + new URLSearchParams({ req: 'hgq_' + 'a'.repeat(30), app: 'Claude', host: 'claude.ai' }));
    await __t.until(() => document.querySelector('#main .cn-acts'), 8000);
    const cn = [...document.querySelectorAll('#main .cn-acts > .btn')]; out.connect = { n: cn.length, spread: spread(cn), sameRow: cn.length === 2 && Math.abs(R(cn[0]).top - R(cn[1]).top) < 2 };
    over('connect');
    await __go('#/');
    return out;
  };
};

/* MCP 說明頁：「讀取／寫入」標籤一行放得下；手機上「名稱｜內容」的表格是上下放，不會把名稱擠成直的 */
const DOCS = () => {
  const rw = [...document.querySelectorAll('.rw')].map(e => { const lh = parseFloat(getComputedStyle(e).lineHeight) || parseFloat(getComputedStyle(e).fontSize) * 1.7; return e.getBoundingClientRect().height <= lh * 1.3; });
  const kv = [...document.querySelectorAll('table.kv tr')].map(r => { const [a, b] = r.querySelectorAll('td'); return { a: a.getBoundingClientRect(), b: b.getBoundingClientRect() }; });
  return { rw: rw.length, rwOne: rw.every(Boolean), kvStacked: kv.length ? kv.every(x => x.b.top >= x.a.bottom - 1) : null, kvSide: kv.length ? kv.every(x => Math.abs(x.b.top - x.a.top) < 2) : null };
};

(async () => {
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const srv = await front(SITE_DIR, be.url);
  const P = await open(srv.url + '/' + encodeURIComponent('運動筆記.html'), 'sym', { media: true });
  await P.ev(HELP); await P.ev(TOOLS);
  await P.ev(() => __signIn('s1', 'an@example.com', '小安'));
  await P.ev(async () => { const p = [...S.plans.values()][0]; await addPastLog(p, p.sessions[0], ymd(addDays(new Date(), -1))); });
  const settle = async lang => { for (let i = 0; i < 200; i++) { if (await P.ev(l => typeof S !== 'undefined' && !!S.settings && !!document.querySelector('#main > *') && document.documentElement.lang.startsWith(l), lang).catch(() => false)) return; await new Promise(r => setTimeout(r, 50)); } };
  const R = {};
  for (const lang of ['zh', 'en', 'ja']) {
    await P.ev(l => localStorage.setItem('homegym-lang', l), lang); await P.reload(); await settle(lang); await P.ev(TOOLS);
    for (const w of [1728, 390]) { await P.size(w, w > 900 ? 1000 : 844); R[lang + w] = await P.ev(() => __sym()); }
  }
  const all = f => Object.entries(R).every(([k, v]) => f(v, +k.slice(2), k.slice(0, 2)));
  const bad = f => Object.fromEntries(Object.entries(R).filter(([k, v]) => !f(v, +k.slice(2), k.slice(0, 2))));
  const T = (name, f, pick) => check(name, all(f), Object.fromEntries(Object.entries(bad(f)).map(([k, v]) => [k, pick(v)])));

  T('Y1 settings: every choice and text box sits in one column (same left and right edge) on a wide screen; on a phone each one fills its row under the name',
    (v, w) => v.ctlN >= 12 && (w > 900 ? v.ctlLeft === 1 && v.ctlRight === 1 && v.ctlRightEdge : v.ctlFill), v => [v.ctlN, v.ctlLeft, v.ctlRight, v.ctlFill]);
  T('Y2 settings: every segmented control has equal segments and no clipped text; the backup buttons and the policy/terms buttons are each one width',
    v => v.segs.length === 0 && v.segClip === 0 && v.btnGroups.length === 2 && v.btnGroups.every(x => x <= 1), v => [v.segs, v.segClip, v.btnGroups]);
  T('Y3 records: 動作｜肌群 are one width, 最佳 and 匯出紀錄 are one width (in that order), nothing clipped',
    v => v.unitSpread <= 1 && v.endSpread <= 1 && v.topClip === 0 && v.endKids.join() === 'best,exp', v => [v.unitSpread, v.endSpread, v.topClip, v.endKids]);
  T('Y4 records: 前一天／後一天 and 上一週／下一週 are one width, nothing clipped', v => v.dayNav <= 1 && v.dayClip === 0 && v.weekNav <= 1 && v.weekClip === 0, v => [v.dayNav, v.dayClip, v.weekNav, v.weekClip]);
  T('Y5 family: 邀請 and 分享邀請連結 side by side, one width, their outer edges on the edges of the email box; nothing clipped',
    v => v.inv && v.inv.n === 2 && v.inv.spread <= 1 && v.inv.sameRow && Math.abs(v.inv.left) <= 1 && Math.abs(v.inv.right) <= 1 && v.inv.clip === 0, v => v.inv);
  T('Y6 exercise library on a phone: search｜全部 and 全部部位｜全部器材 in two rows of two, one width, edges lined up', (v, w) => w > 900 || (v.lib.n === 4 && v.lib.spread <= 1 && v.lib.sameRow && Math.abs(v.lib.left) <= 1 && Math.abs(v.lib.right) <= 1), v => v.lib);
  T('Y7 self-check: 是／否 equal; 「可略過」 stays on the title line or starts a new line flush left (never indented)', v => v.pqSegs.length === 0 && v.pqTag !== 'indented', v => [v.pqSegs, v.pqTag]);
  T('Y8 改示範: 取消 and 存好了 one width, side by side; on a phone 拿掉示範 has its own line above them; nothing clipped',
    (v, w) => v.demoFoot.spread <= 1 && v.demoFoot.sameRow && v.demoFoot.clip === 0 && (w > 900 || v.demoFoot.ghostAbove !== false), v => v.demoFoot);
  T('Y9 notes: 取消 and 存好了 one width; the three add buttons and the three tabs never clip their text', v => v.noteActs.n === 2 && v.noteActs.spread <= 1 && v.noteActs.clip === 0, v => v.noteActs);
  T('Y10 consent page: 不要 and 允許 side by side, one width', v => v.connect.n === 2 && v.connect.spread <= 1 && v.connect.sameRow, v => v.connect);
  T('Y11 no page scrolls sideways', v => v.over.length === 0, v => v.over);

  const D = {};
  for (const [file, w] of [['docs.ja.html', 1728], ['docs.ja.html', 390], ['docs.html', 390]]) { await P.size(w, 900); await P.send('Page.navigate', { url: be.url + '/' + file }); await new Promise(r => setTimeout(r, 800)); D[file + w] = await P.ev(DOCS); }
  check('Y12 MCP docs: every 讀取／寫入 tag is one line (Japanese, wide screen); on a phone the name｜value table puts the value under the name',
    D['docs.ja.html1728'].rw > 10 && D['docs.ja.html1728'].rwOne && D['docs.ja.html1728'].kvSide && D['docs.ja.html390'].kvStacked && D['docs.html390'].kvStacked && D['docs.ja.html390'].rwOne, D);

  const errs = P.errs.filter(e => !/404|403|401|Failed to load resource|permission-denied|unauthenticated/.test(e));
  check('Y13 no errors', errs.length === 0, errs);
  await P.close(); await srv.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

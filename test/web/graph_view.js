// 動作與影片 →「卡片｜關係圖」（01-01）：篩選那一列最右邊可以切到關係圖。預設是卡片（原本的樣子不變），選哪一種只記在這台裝置。
// 關係圖：上面是七個部位的網（圓圈是選部位的按鈕），下面是選到的部位由簡單到難的階梯；手機是七列，一次展開一個部位。
// 點一個動作：旁邊（手機是下面升上來的一張）列出它練到哪裡、比它簡單和比它難的動作、難在哪裡、出處（只有 https 的連結，開新分頁）。
// 做過幾次、「看動作」用 App 自己的；對不到 App 動作的沒有「看動作」。搜尋和器材照樣能用；Esc 關掉面板；資料壞了說一句話、可以回卡片。
// 名字：中文介面用 App 的名稱；英文介面用關係圖資料自己的英文名（短）；日文介面用 App 的日文名，App 沒有的動作用翻譯表裡的日文名。
// 同一個動作在牌子、手機的列、面板標題、梯子、小牌都是同一個名字（名稱最後面的括號說明拿掉，拿掉會撞名的不拿）。牌子的字級固定，太長的後面是「…」。
// 沒有動作的階是窄的；面板裡七個部位圈一樣大（放不下的語言用短寫，完整名稱在 title）；梯子的名字中文一行，英文、日文最多兩行。
// 紀錄同步回來（App 整頁重畫的那個時機）面板開著也會重畫；同步的訊息跟著 App 更新同步狀態的時機換，不自己定時去看。
// 只開本機的網頁（沒有登入、沒有後端）；瀏覽器是靜音的無頭 Chrome；紀錄是編的。
//   node test/web/graph_view.js      DEPLOY_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js'); const { prepare, outDir } = require('./lib/site.js');
const { DEPLOY_DIR } = prepare(); const OUT = outDir('graph_view');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !ok ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const key = async (P, k, vk) => { const base = { key: k, code: k, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk }; await P.send('Input.dispatchKeyEvent', { type: 'keyDown', ...base, ...(k === 'Enter' ? { text: '\r' } : {}) }); await P.send('Input.dispatchKeyEvent', { type: 'keyUp', ...base }); await P.ev(() => __g.settle()); };
/* 編的紀錄：哪個動作做過幾次（沒有真人的資料） */
const DONE = { 'sit-to-stand': 22, 'bodyweight-squat': 41, 'goblet-squat': 30, 'split-squat': 5, 'calf-raise': 11, bridge: 18, 'bird-dog': 9, march: 30, 'wall-push-up': 6, 'knee-push-up': 12, 'push-up': 29, 'seated-dumbbell-press': 14, 'seated-row': 29, 'dumbbell-row': 7 };
const TOOLS = () => {
  const vis = e => !!e && e.getClientRects().length > 0;
  const q = (s, root) => [...(root || document).querySelectorAll(s)];
  const settle = async (ms = 500) => { await __t.idle(ms); await __t.frames(2); };
  window.__g = {
    vis, q, settle,
    lib: async () => { if (location.hash === '#/library') await __t.go('#/settings'); await __t.go('#/library'); await settle(); },
    view: async v => { document.querySelector(`.lib-tools .mg-seg [data-v="${v}"]`).click(); await settle(); },
    mob: () => !!document.querySelector('.mg-body.mg-mob'),
    part: async code => { const b = document.querySelector(__g.mob() ? `.mg-tile[data-part="${code}"]` : `.mg-hub[data-part="${code}"]`); if (b.getAttribute(__g.mob() ? 'aria-expanded' : 'aria-pressed') !== 'true') { b.click(); await settle(); } },
    plate: id => document.querySelector(__g.mob() ? `.mg-mlad .mg-mc[data-id="${id}"]` : `.mg-chart .mg-cd[data-id="${id}"]`),
    move: async id => { await __g.part(mgData.M[id].home.code); const c = __g.plate(id); if (c.getAttribute('aria-pressed') !== 'true') { c.click(); await settle(700); } },
    panel: () => q('.mg-panel, .mg-sheet').find(p => !p.hidden && vis(p)) || null,
    at: () => (__g.mob() ? (document.querySelector('.mg-tile[aria-expanded="true"]') || { dataset: {} }).dataset.part || null : (document.querySelector('.mg-band') || { dataset: {} }).dataset.part || null),
    type: async (text, eqv) => { const i = document.querySelector('.lib-tools input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true }));
      if (eqv !== undefined) { const s = q('.lib-tools select').find(vis); s.value = eqv; s.dispatchEvent(new Event('change', { bubbles: true })); } await settle(); },
    /* 畫面放不放得下：會不會橫向捲、有沒有小於 12px 的字、牌子上的名字有沒有斷行或被切掉；fs：牌子（手機是列）名字的字級有幾種 */
    layout: () => { const small = [], w = document.createTreeWalker(document.querySelector('#main'), NodeFilter.SHOW_TEXT);
      for (let n; (n = w.nextNode());) { const e = n.parentElement; if (!n.textContent.trim() || !e.closest('.mg, .lib-tools') || /^(title|style|script|option)$/i.test(e.tagName) || !vis(e) || e.closest('[hidden]')) continue;
        const f = parseFloat(getComputedStyle(e).fontSize) * (e.ownerSVGElement && e.getScreenCTM() ? e.getScreenCTM().a : 1); if (f < 11.99) small.push(n.textContent.trim().slice(0, 14) + ' ' + Math.round(f * 10) / 10); }
      /* 牌子的字級固定：名字比牌子長的後面是「…」，完整的名字在 title（dots 數這種牌子，電腦的牌子、小牌、手機的列都一樣）；除此之外名字不可以斷行、不可以被切掉 */
      const cut = c => { const n = c.querySelector('.mg-nm'); return n.scrollWidth > n.clientWidth + 1; };
      const dots = c => cut(c) && getComputedStyle(c.querySelector('.mg-nm')).textOverflow === 'ellipsis' && !!c.title && c.title.endsWith(mgData.M[c.dataset.id || c.dataset.move].nm);
      const bad = c => { const n = c.querySelector('.mg-nm'); return (cut(c) && !dots(c)) || n.getClientRects().length > 1 || n.getBoundingClientRect().height > parseFloat(getComputedStyle(n).fontSize) * 1.7; };
      const ps = q('.mg-chart .mg-cd, .mg-extra .mg-cd, .mg-chart .mg-dk, .mg-mbody .mg-mc').filter(vis);
      return { over: __t.overflow(), small: [...new Set(small)].slice(0, 6), wrap: ps.filter(bad).map(c => c.textContent).slice(0, 6), dots: ps.filter(dots).length, n: ps.length, fs: [...new Set(q('.mg-chart .mg-cd .mg-nm, .mg-mbody .mg-mc .mg-nm').filter(vis).map(n => getComputedStyle(n).fontSize))] }; },
    /* 搜尋框的提示字：寫什麼、放不放得下 */
    ph: () => { const i = document.querySelector('.lib-tools input'), cs = getComputedStyle(i), t = document.createElement('span'); t.style.cssText = 'position:absolute;visibility:hidden;white-space:nowrap'; t.style.font = `${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`; t.textContent = i.placeholder; document.body.append(t);
      const w = t.getBoundingClientRect().width, b = i.getBoundingClientRect().width - parseFloat(cs.borderLeftWidth) - parseFloat(cs.borderRightWidth) - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight); t.remove(); return [i.placeholder, w > 0 && w <= b]; },
    /* 階梯那一塊現在整個看得到的牌子有幾階 */
    levels: () => { const sc = document.querySelector('.mg-bscroll'); if (!sc) return 0; const b = sc.getBoundingClientRect(); return new Set(q('.mg-chart .mg-cd').filter(c => { const r = c.getBoundingClientRect(); return r.left >= b.left - 1 && r.right <= b.right + 1; }).map(c => mgData.M[c.dataset.id].level)).size; },
    /* 每個部位都看一次 */
    every: async () => { const out = [], fs = new Set(); let dots = 0; for (const r of mgData.BANDS) { await __g.part(r.code); const l = __g.layout(); dots += l.dots; l.fs.forEach(x => fs.add(x)); if (l.over > 0 || l.small.length || l.wrap.length || !l.n) out.push([r.code, l]); } out.dots = dots; out.fs = [...fs]; return out; },
    /* 面板裡的七個部位圈：寫什麼字、是不是一樣大的圓、排成一排、彼此不貼住、都在面板裡、字沒有壓到圈（room：字離粗的那一圈還有幾 px）、完整名稱在 title 和 aria-label */
    fan: () => { const p = __g.panel(), fan = p.querySelector('.mg-fan'), bs = q('.mg-fh', p), rs = bs.map(b => b.getBoundingClientRect()), pr = p.getBoundingClientRect(), r1 = x => Math.round(x * 10) / 10, ring = parseFloat(getComputedStyle(fan).getPropertyValue('--mg-fr')) || 5;
      const tw = b => { const r = document.createRange(); r.selectNodeContents(b); return r.getBoundingClientRect().width; };
      return { n: bs.length, text: bs.map(b => b.textContent), size: [...new Set(rs.flatMap(r => [r1(r.width), r1(r.height)]))], row: new Set(rs.map(r => Math.round(r.top))).size === 1, gap: Math.min(...rs.slice(1).map((r, i) => r1(r.left - rs[i].right))),
        in: rs.every(r => r.left >= pr.left - 1 && r.right <= pr.right + 1), round: bs.every(b => getComputedStyle(b).borderTopLeftRadius === '50%'), room: r1(Math.min(...bs.map((b, i) => rs[i].width - tw(b) - 2 * ring))),
        full: bs.every((b, i) => b.title === mgData.BANDS[i].name && b.getAttribute('aria-label') === mgData.BANDS[i].name), cls: fan.className }; },
    /* 同一個動作到處都是同一個名字：牌子、手機的列、小牌、別的部位那兩組、面板標題、梯子（自己那一列和每一列） */
    names: () => { const p = __g.panel(), bad = [], see = (e, id, where) => { const n = (e && e.querySelector('.mg-nm')) || e; if (!n || !mgData.M[id] || n.textContent !== mgData.M[id].nm) bad.push([where, id, n ? n.textContent : null]); };
      q('.mg-chart .mg-cd, .mg-mbody .mg-mc').forEach(c => see(c, c.dataset.id, 'plate')); q('.mg-extra .mg-cd').forEach(c => see(c, c.dataset.id, 'extra')); q('.mg-chart .mg-dk').forEach(c => see(c, c.dataset.id || c.dataset.move, 'dock'));
      if (p) { see(p.querySelector('h3'), mgAt.move, 'head'); if (p.querySelector('.mg-ldr')) see(p.querySelector('.mg-lself'), mgAt.move, 'self'); q('.mg-lc', p).forEach(c => see(c, c.dataset.move, 'ladder')); }
      return { bad: bad.slice(0, 6), n: q('.mg-chart .mg-cd, .mg-mbody .mg-mc, .mg-extra .mg-cd, .mg-chart .mg-dk').length + (p ? 1 + q('.mg-lc', p).length : 0) }; },
    /* 每一個動作的梯子都開一次：名字最多幾行、有沒有被「…」切掉（切掉的完整名字要在 title）、「難在哪裡」最多幾行、梯子或面板會不會橫向捲 */
    ladders: async () => { const out = { n: 0, lines: 0, why: 0, cut: [], over: [], name: [] };
      const ln = n => { const cs = getComputedStyle(n); return Math.round(n.getBoundingClientRect().height / (parseFloat(cs.lineHeight) || parseFloat(cs.fontSize) * 1.45)); };
      for (const r of mgData.BANDS) { await __g.part(r.code);
        for (const m of r.moves) { const c = __g.plate(m.id); if (!c) { out.over.push('no plate ' + m.id); continue; } if (c.getAttribute('aria-pressed') !== 'true') c.click(); await __t.frames(1);
          const p = __g.panel(), l = p && p.querySelector('.mg-ldr'); if (mgAt.move !== m.id || !p) { out.over.push('not open ' + m.id); continue; } if (!l) continue; out.n++;
          for (const e of q('.mg-lc', l)) { const n = e.querySelector('.mg-nm'); out.lines = Math.max(out.lines, ln(n)); if (n.textContent !== mgData.M[e.dataset.move].nm) out.name.push(e.dataset.move);
            if (n.scrollWidth > n.clientWidth + 1 || n.scrollHeight > n.clientHeight + 2) { out.cut.push(e.dataset.move); if (e.title !== mgData.M[e.dataset.move].nm) out.over.push('no title ' + e.dataset.move); } }
          out.why = Math.max(out.why, ...q('.mg-why', l).map(ln));
          if (l.scrollWidth > l.clientWidth + 1 || p.scrollWidth > p.clientWidth + 1 || __t.overflow() > 0) out.over.push(m.id); } }
      const x = __g.panel() && __g.panel().querySelector('[data-close]'); if (x) { x.click(); await settle(); } out.cut = [...new Set(out.cut)].length; out.over = out.over.slice(0, 6); out.name = out.name.slice(0, 6); return out; },
    /* 階梯上面那一排數字：每一階的數字在哪裡（no＝這一階沒有牌子）、底色到哪裡、最右邊的牌子到哪裡、要不要橫向捲 */
    axis: () => { const el = document.querySelector('.mg-bscroll'), sc = el.getBoundingClientRect(), mid = t => { const b = t.getBoundingClientRect(); return Math.round(b.left + b.width / 2 - sc.left); };
      const tx = q('.mg-axis text').map(t => [+t.textContent, t.classList.contains('no'), mid(t)]), lv = new Set(q('.mg-chart .mg-cd').map(c => mgData.M[c.dataset.id].level + 1)), pl = q('.mg-chart .mg-cd').map(c => c.getBoundingClientRect());
      return { W: Math.round(sc.width), x: tx.map(t => t[2]), no: tx.filter(t => t[1]).map(t => t[0]), mark: tx.length === 7 && tx.every(t => t[1] === !lv.has(t[0])), rib: Math.round(document.querySelector('.mg-rib').getBoundingClientRect().right - sc.left), plR: Math.round(Math.max(...pl.map(r => r.right)) - sc.left), scroll: el.scrollWidth > el.clientWidth + 1 }; },
    /* 圖例：每一行有幾項（整排一行、每項一行、或兩行對齊都可以；不可以有一項自己掉到下一行） */
    legend: () => { const rows = new Map(); q('.mg-lg > *').filter(vis).forEach(c => rows.set(c.offsetTop, (rows.get(c.offsetTop) || 0) + 1)); return [...rows.values()]; },
    /* 放幾筆編的紀錄：每個動作加進「我的動作」（名字跟從動作庫加進來的一樣），每筆紀錄一天 */
    seed: async done => { const at = '2026-11-01T04:00:00.000Z', exs = [], miss = [];
      for (const [id, n] of Object.entries(done)) { const m = STD.graph.moves.find(x => x.id === id); let name = '', more = {};
        const c = m && ((m.key && COMMON.find(x => x.key === m.key)) || (m.lib || []).map(x => CAT.byId.get(x)).find(Boolean));
        if (c) { name = catName(c); if (c.id && CAT.byId.get(c.id)) more = { catalogId: c.id }; } else if (m && m.key) name = EXN.rowByKey(m.key).zh[0]; else { miss.push(id); continue; }
        exs.push({ n, e: { id: 'fx-' + id, name, bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at, ...more } }); }
      for (const { e } of exs) { S.exercises.set(e.id, e); await DB.put('exercises', e); }
      for (let i = 0; i < Math.max(...exs.map(x => x.n)); i++) { const date = new Date(Date.UTC(2026, 10, 30 - i)).toISOString().slice(0, 10), t = date + 'T04:00:00.000Z';
        const items = exs.filter(x => x.n > i).map(({ e }) => ({ exerciseId: e.id, name: e.name, bodyParts: [], planned: { sets: 1, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' },
          phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: t, endedAt: t, done: true, skipped: false, sets: [{ startedAt: t, endedAt: t, elapsedSec: 0, reps: 10, durationSec: null, weightKg: 0 }], note: '', videoIds: [] }));
        const l = { id: 'fx-log-' + i, planId: 'fx-plan', sessionId: 'fx-s1', planTitle: '編的課表', sessionTitle: '編的', date, startedAt: t, endedAt: t, status: 'done', note: '', cursor: 0, backfilled: true, items };
        S.logs.set(l.id, l); await DB.put('logs', l); }
      return miss; },
  };
};
async function logic(url) {
  const P = await open(url + '/?lang=zh', 'graph_view', { plans: 0, w: 1280, h: 900 }); await P.ev(TOOLS);
  let r = await P.ev(async () => {
    await __g.lib(); const { q, vis } = __g;
    const cards = () => JSON.stringify(q('#main .ex-grid .ex-card').slice(0, 40).map(a => [a.querySelector('h3').textContent, a.getAttribute('href'), a.querySelector('.muted').textContent]));
    const sels = () => q('.lib-tools select').filter(vis).map(x => x.getAttribute('aria-label'));
    const seg = () => q('.lib-tools .mg-seg button').map(b => [b.tagName, b.textContent.trim(), b.getAttribute('aria-pressed')]);
    const out = { seg: seg(), last: document.querySelector('.lib-tools').lastElementChild.classList.contains('mg-seg'), built: !!mgData, stored: localStorage.getItem('homegym-lib-view'), nCards: q('#main .ex-grid .ex-card').length, sels: sels(), mg: vis(document.querySelector('#main .mg')) };
    window.__was = { cards: cards(), sels: sels(), tabs: q('.lib-tools select')[0].options[0].textContent, cardsOf: cards, selsOf: sels };
    await __g.view('graph');
    out.g = { seg: seg(), built: !!mgData, stored: localStorage.getItem('homegym-lib-view'), hubs: q('.mg-hub').filter(vis).map(b => [b.tagName, b.dataset.part, b.getAttribute('aria-label')]), want: mgData.BANDS.map(x => ['BUTTON', x.code, x.name + ' ' + x.moves.length]),
      total: mgData.moves.length, at: __g.at(), plates: q('.mg-chart .mg-cd').filter(vis).length, n0: mgData.BANDS[0].moves.length, grid: vis(document.querySelector('#main .ex-grid')), sels: sels(), title: document.querySelector('.mg-pt').textContent,
      names: mgData.BANDS.map(x => x.name), steps: q('.mg-band .mg-e').length };
    return out; });
  check('G1 the filter row ends with 卡片｜關係圖, two real buttons; cards are the default, nothing is stored, and the graph code has not run', eq(r.seg, [['BUTTON', '卡片', 'true'], ['BUTTON', '關係圖', 'false']]) && r.last && !r.built && r.stored === null && r.nCards > 0 && r.sels.length === 3 && !r.mg, r);
  check('G2 switching shows the seven regions as buttons (name and how many moves, 192 in all) and the ladder of one region; the choice is kept on this device; the 部位 and 全部/做過 dropdowns are gone, 器材 stays',
    eq(r.g.seg.map(x => x[2]), ['false', 'true']) && r.g.built && r.g.stored === 'graph' && eq(r.g.hubs, r.g.want) && eq(r.g.names, ['胸', '肩膀', '手臂', '背', '核心', '髖部', '腿']) && r.g.total === 192 && r.g.at === 'chest' && r.g.plates === r.g.n0 && r.g.plates === 23 && r.g.title === '胸23' && r.g.steps > 10 && !r.g.grid && eq(r.g.sels, ['全部器材']), r.g);
  r = await P.ev(async () => { const { q, vis } = __g, out = [];
    for (const code of ['leg', 'back']) { await __g.part(code); const R = mgData.RBY[code]; out.push([__g.at(), q('.mg-chart .mg-cd').filter(vis).map(c => c.dataset.id).sort().join() === R.moves.map(m => m.id).sort().join(), q('.mg-hub[aria-pressed="true"]').map(b => b.dataset.part).join(), document.querySelector('.mg-pt').textContent, R.moves.length]); }
    return out; });
  check('G3 picking another region (腿, then 背) changes the ladder to that region\'s moves', eq(r, [['leg', true, 'leg', '腿44', 44], ['back', true, 'back', '背23', 23]]), r);
  r = await P.ev(async () => { const { q, vis } = __g, D = mgData, m = D.M['push-up'];
    await __g.move('push-up'); const p = __g.panel(), txt = s => q(s, p).map(x => x.textContent.trim());
    const rows = q('.mg-ldr .mg-lst', p).map(x => [x.querySelector('.mg-lc').dataset.move, x.querySelector('.mg-lc').tagName, x.querySelector('.mg-why').textContent, q('.mg-refs a', x).length]);
    const want = D.PREV[m.id].map(s => [s.easy, 'BUTTON', D.WHY[s.why], s.refs.length]).concat(D.NEXT[m.id].map(s => [s.hard, 'BUTTON', D.WHY[s.why], s.refs.length]));
    const links = q('.mg-refs a', p).map(a => [a.getAttribute('href').slice(0, 8), a.target, a.rel, a.textContent]), sel = __g.plate('push-up');
    return { desk: p && p.classList.contains('mg-panel'), title: p.querySelector('h3').textContent, full: m.full, meta: txt('.mg-dt-meta > *'), fan: q('.mg-fh', p).map(b => [b.tagName, b.dataset.part, b.className.replace('mg-fh ', '')]),
      fanWant: D.BANDS.map(x => ['BUTTON', x.code, m.mainR.includes(x) ? 'main' : m.assistR.includes(x) ? 'ass' : 'no']), lines: q('.mg-fl path', p).length, mus: txt('.mg-mu'), musWant: [...m.main, ...m.assist].map(u => D.MUS[u].name), heads: txt('.mg-lh'), keys: txt('.mg-lk'),
      rows: rows.slice().sort().join('|'), want: want.slice().sort().join('|'), nRows: rows.length, why: rows.every(x => x[2]), links, text: p.innerText, pressed: sel.getAttribute('aria-pressed'), cls: sel.className, dim: q('.mg-chart .mg-cd.dim').length, near: q('.mg-chart .mg-cd.near').length }; });
  check('G4 clicking a move (伏地挺身) opens the panel beside the ladder: its name, level and equipment, the seven regions with the ones it trains marked and a line to each, its muscles, and the easier and harder moves with what is harder',
    r.desk && r.title === '伏地挺身' && r.title === r.full && eq(r.meta, ['第 3 階', '徒手・撐']) && eq(r.fan, r.fanWant) && r.fan.filter(x => x[2] === 'main').length === 3 && r.lines === r.fan.filter(x => x[2] !== 'no').length && eq(r.mus, r.musWant) && r.mus.length === 6 &&
    eq(r.heads, ['難在哪裡', '出處']) && eq(r.keys, ['比較簡單', '比較難']) && r.rows === r.want && r.nRows >= 6 && r.why && r.pressed === 'true' && /\bsel\b/.test(r.cls) && r.dim > 0 && r.near > 0, r);
  check('G5 the sources are links to https pages that open in a new tab, named by first author and year; no 教練經驗 / 研究 wording anywhere in the panel',
    r.links.length >= 8 && r.links.every(a => a[0] === 'https://' && a[1] === '_blank' && /noopener/.test(a[2]) && /^\S.* \d{4}$/.test(a[3])) && !/教練經驗|研究|推測|未讀/.test(r.text), r.links);
  r = await P.ev(async () => { const { q, vis } = __g, p = __g.panel(), go = p.querySelector('.mg-go'), blue = getComputedStyle(go).backgroundColor;
    const others = q('#main .mg *, #main .lib-tools *').filter(e => vis(e) && e !== go && !go.contains(e) && [getComputedStyle(e).backgroundColor, getComputedStyle(e).color, getComputedStyle(e).borderTopColor].includes(blue)).map(e => e.className);
    const lined = q('#main .mg button, #main .mg a.btn, .lib-tools .mg-seg button').filter(e => vis(e) && parseFloat(getComputedStyle(e).borderTopWidth) > 0 && getComputedStyle(e).backgroundColor === 'rgba(0, 0, 0, 0)').map(e => e.className);
    const out = { text: go.textContent.trim(), href: go.getAttribute('href'), tag: go.tagName, blue, others, lined, prim: q('#main .mg .btn-primary').length };
    go.click(); await __g.settle(); out.hash = location.hash; out.h1 = (document.querySelector('#main h1') || {}).textContent; out.mg = !!document.querySelector('#main .mg');
    history.back(); await __t.until(() => location.hash === '#/library' && __g.panel()); await __g.settle(); const p2 = __g.panel();
    out.back = [location.hash, p2 && p2.querySelector('h3').textContent, __g.at()];
    const un = mgData.moves.filter(m => !m.href); out.un = un.length; const u = un.find(m => m.id === 'push-up-plus') || un[0];
    await __g.move(u.id); const p3 = __g.panel(); out.uGo = !!p3.querySelector('.mg-go'), out.uTitle = [p3.querySelector('h3').textContent, u.zh], out.uPlate = __g.plate(u.id).textContent; out.matched = mgData.moves.filter(m => m.href).length;
    return out; });
  check('G6 看動作 is the only blue button (no outlined buttons); it opens the page the card opens, and Back returns to the same move', r.text === '看動作' && r.tag === 'A' && r.href === '#/catalog/Pushups' && r.prim === 1 && !r.others.length && !r.lined.length && r.hash === '#/catalog/Pushups' && r.h1 === '伏地挺身' && !r.mg && eq(r.back, ['#/library', '伏地挺身', 'chest']), r);
  check('G7 a move the app does not have (32 of 192) shows the name from the data and has no 看動作', r.un === 32 && r.matched === 160 && !r.uGo && r.uTitle[0] === r.uTitle[1] && r.uPlate === r.uTitle[1], r);
  /* Esc、鍵盤 */
  r = await P.ev(async () => { await __g.move('push-up'); return { open: !!__g.panel(), stack: modalStack.length, lock: getComputedStyle(document.body).overflowY }; });
  await key(P, 'Escape', 27);
  const e1 = await P.ev(async () => { const out = { open: !!__g.panel(), stack: modalStack.length, sel: __g.q('.mg-cd[aria-pressed="true"]').length, at: __g.at() };
    await __g.move('push-up'); confirmDialog({ title: '測試', message: '測試' }); await __g.settle(); out.two = modalStack.length; return out; });
  await key(P, 'Escape', 27);
  const e2 = await P.ev(() => ({ modal: !!__t.modal(), panel: !!__g.panel(), stack: modalStack.length, lock: getComputedStyle(document.body).overflowY }));
  await key(P, 'Escape', 27);
  const e3 = await P.ev(async () => { const out = { panel: !!__g.panel(), stack: modalStack.length }; document.querySelector('.lib-tools .mg-seg [data-v="graph"]').focus(); return out; });
  check('G8 Esc closes the panel through the same stack the dialogs use (the region stays); with a dialog on top, Esc closes the dialog first and the page still scrolls, the next Esc closes the panel',
    r.open && r.stack === 1 && r.lock !== 'hidden' && !e1.open && e1.stack === 0 && e1.sel === 0 && e1.at === 'chest' && e1.two === 2 && !e2.modal && e2.panel && e2.stack === 1 && e2.lock !== 'hidden' && !e3.panel && e3.stack === 0, { r, e1, e2, e3 });
  await key(P, 'Tab', 9);
  const t1 = await P.ev(() => { const a = document.activeElement; return [a.tagName, a.className.split(' ')[0], a.dataset.part]; });
  await key(P, 'Tab', 9); await key(P, 'Tab', 9);
  const t2 = await P.ev(() => { const a = document.activeElement; return [a.tagName, a.className.split(' ')[0], a.dataset.part]; });
  await key(P, 'Enter', 13);
  const t3 = await P.ev(() => ({ at: __g.at(), focus: (document.activeElement.dataset || {}).part, all: __g.q('#main .mg *').filter(e => __g.vis(e) && getComputedStyle(e).cursor === 'pointer' && !e.closest('button, a')).map(e => e.className).slice(0, 5) }));
  check('G9 Tab goes from 關係圖 to the region buttons in order, Enter picks the region and the focus stays on it; everything clickable is a real button or link', eq(t1, ['BUTTON', 'mg-hub', 'chest']) && eq(t2, ['BUTTON', 'mg-hub', 'arm']) && t3.at === 'arm' && t3.focus === 'arm' && !t3.all.length, { t1, t2, t3 });
  /* 回到卡片：跟原本一樣 */
  r = await P.ev(async () => { await __g.move('push-up'); await __g.view('card'); const { q, vis } = __g;
    const out = { cards: __was.cardsOf() === __was.cards, sels: eq2(__was.selsOf(), __was.sels), tabs: q('.lib-tools select')[0].options[0].textContent === __was.tabs, stored: localStorage.getItem('homegym-lib-view'), mg: vis(document.querySelector('#main .mg')), kids: document.querySelector('#main .mg').childElementCount, stack: modalStack.length, pad: document.querySelector('#main .mg').style.paddingBottom };
    function eq2(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
    await __g.lib(); out.again = [vis(document.querySelector('#main .ex-grid')), vis(document.querySelector('#main .mg')), __was.cardsOf() === __was.cards];
    await __g.view('graph'); out.fresh = [__g.at(), !!__g.panel()]; await __g.view('card');
    return out; });
  check('G10 back to 卡片: the same cards and the same three dropdowns as before, the graph is gone (and its panel no longer answers Esc), and the page opens as cards next time; switching to the graph again shows the same region with no move picked', r.cards && r.sels && r.tabs && r.stored === 'card' && !r.mg && r.kids === 0 && r.stack === 0 && eq(r.again, [true, false, true]) && eq(r.fresh, ['chest', false]), r);
  /* 編的紀錄：做過的是黃的，次數跟卡片一樣 */
  const miss = await P.ev(done => __g.seed(done), DONE); await P.reload('#/library'); await P.ev(TOOLS);
  r = await P.ev(async (done, miss) => { const { q, vis } = __g; await __g.settle();
    const card = q('#main .ex-grid .ex-card').find(a => a.getAttribute('href') === '#/exercise/fx-push-up'), out = { miss, card: card && card.querySelector('.muted').textContent };
    await __g.view('graph'); const D = mgData, lit = () => q('.mg-chart .mg-cd.lit').map(c => c.dataset.id).sort().join();
    out.done = D.moves.filter(m => m.done).map(m => [m.id, m.done]).sort().join('|'); out.at0 = __g.at(); out.leg = [lit(), D.RBY.leg.moves.filter(m => done[m.id]).map(m => m.id).sort().join()];
    out.glow = q('.mg-nets [data-id], .mg-nets circle').length;
    await __g.part('chest'); out.chest = [lit(), D.RBY.chest.moves.filter(m => done[m.id]).map(m => m.id).sort().join()];
    const R = D.RBY.chest, inR = s => D.M[s.easy].home === R && D.M[s.hard].home === R && D.M[s.hard].level > D.M[s.easy].level;
    out.edges = [q('.mg-band .mg-e').length, D.steps.filter(inR).length, q('.mg-band .mg-e.lit').length, D.steps.filter(s => inR(s) && D.M[s.easy].done).length];
    const thick = e => parseFloat(getComputedStyle(e.querySelector('.c')).strokeWidth), col = e => getComputedStyle(e.querySelector('.c')).stroke;
    out.w = [thick(document.querySelector('.mg-band .mg-e.lit')), thick(document.querySelector('.mg-band .mg-e:not(.lit)')), col(document.querySelector('.mg-band .mg-e.lit')) !== col(document.querySelector('.mg-band .mg-e:not(.lit)'))];
    out.bg = [getComputedStyle(__g.plate('push-up')).backgroundColor, getComputedStyle(__g.plate('bench-press')).backgroundColor];
    await __g.move('push-up'); let p = __g.panel(); out.tag = q('.mg-tag', p).map(x => x.textContent); out.go = p.querySelector('.mg-go').getAttribute('href'); out.litRows = q('.mg-ldr .mg-lc.lit', p).map(x => x.dataset.move).sort().join();
    await __g.move('bench-press'); p = __g.panel(); out.none = [q('.mg-tag', p).length, /做過|0 次/.test(p.innerText), p.querySelector('h3').textContent];
    p.querySelector('.mg-go').click(); await __g.settle(); out.hash = location.hash; history.back(); await __t.until(() => location.hash === '#/library' && __g.panel()); await __g.settle();
    return out; }, DONE, miss);
  const want = Object.entries(DONE).map(x => [x[0], x[1]]).sort().join('|');
  check('G11 with made-up records, after reopening the page: every recorded move has the right count and no other move has any; the region with the most done moves (腿) opens first; done moves are yellow and the arrows leaving them are thick and yellow',
    !r.miss.length && r.done === want && r.at0 === 'leg' && r.leg[0] === r.leg[1] && r.leg[0].split(',').length === 5 && r.chest[0] === r.chest[1] && r.chest[0] === 'knee-push-up,push-up,wall-push-up' && r.edges[0] === r.edges[1] && r.edges[2] === r.edges[3] && r.edges[2] >= 5 && r.w[0] > r.w[1] && r.w[2] && r.bg[0] !== r.bg[1], r);
  check('G12 the panel says 做過 29 次, the same as the card; a move never done says nothing about it (never 0 次); 看動作 now opens my own exercise', eq(r.tag, ['做過 29 次']) && /^做過 29 次/.test(r.card || '') && r.go === '#/exercise/fx-push-up' && r.litRows === 'knee-push-up' && eq(r.none.slice(0, 2), [0, false]) && r.none[2] === '臥推' && r.hash === '#/catalog/Barbell_Bench_Press_-_Medium_Grip', r);
  /* 搜尋、器材 */
  r = await P.ev(async () => { const { q, vis } = __g, D = mgData, out = {}; document.querySelector('.mg-panel [data-close]').click(); await __g.settle();
    const on = () => q('.mg-chart .mg-cd:not(.off)').map(c => c.dataset.id).sort().join(), hits = (t, R) => R.moves.filter(m => finder(t)(m.names) < Infinity).map(m => m.id).sort().join();
    await __g.part('leg'); await __g.type('伏地挺身'); out.a = [__g.at(), on(), hits('伏地挺身', D.RBY.chest), document.querySelector('.mg-pt span').textContent, q('.mg-hub').map(b => b.querySelector('span').textContent).join()];
    await __g.type('push up'); out.b = [__g.at(), on().split(',').includes('push-up'), on() === hits('push up', D.RBY.chest)];
    await __g.type('腿推'); out.c = [__g.at(), on()];
    await __g.type('沒有這種動作啦'); out.d = [q('.mg-chart .mg-cd:not(.off)').length, q('.mg-hub').map(b => b.querySelector('span').textContent).join()];
    await __g.type('', '啞鈴'); await __g.part('chest'); out.e = [q('.lib-tools select').find(vis).value, on(), D.RBY.chest.moves.filter(m => m.gear === '啞鈴').map(m => m.id).sort().join(), document.querySelector('.mg-pt span').textContent];
    out.opts = q('option', q('.lib-tools select').find(vis)).map(o => o.value); out.eqs = D.eqs;
    await __g.type('飛鳥'); out.f = [on(), hits('飛鳥', D.RBY.chest).split(',').filter(id => D.M[id].gear === '啞鈴').join()];
    await __g.type('伏地挺身', ''); return out; });
  await P.ev(() => document.querySelector('.lib-tools input').focus()); await key(P, 'Enter', 13);
  const s2 = await P.ev(async () => { const p = __g.panel(), out = { title: p && p.querySelector('h3').textContent, at: __g.at() }; await __g.type('', ''); out.clear = [__g.q('.mg-chart .mg-cd.off').length, !!__g.panel()]; document.querySelector('.mg-panel [data-close]').click(); await __g.settle(); return out; });
  check('G13 search works in the graph, by any of a move\'s names (伏地挺身, push up): the region with matches opens, the others are faded and the counts follow; no match fades everything',
    r.a[0] === 'chest' && r.a[1] === r.a[2] && r.a[1].split(',').length >= 5 && r.a[1].split(',').includes('knee-push-up') && !r.a[1].split(',').includes('bench-press') && +r.a[3] === r.a[1].split(',').length && r.a[4].split(',')[6] === '0' &&
    r.b[0] === 'chest' && r.b[1] && r.b[2] && r.c[0] === 'leg' && r.c[1] === 'leg-press' && r.d[0] === 0 && r.d[1] === '0,0,0,0,0,0,0', r);
  check('G14 the 器材 dropdown works in the graph (啞鈴: only dumbbell moves stay), alone and together with the search; its choices are the kinds the graph has', r.e[0] === '啞鈴' && r.e[1] === r.e[2] && r.e[1].split(',').length >= 3 && +r.e[3] === r.e[1].split(',').length && eq(r.opts, ['', ...r.eqs]) && r.opts.includes('徒手') && r.f[0] === r.f[1] && r.f[0].length > 0, r);
  check('G15 Enter in the search box picks the best match and opens its panel; clearing the search keeps it open and fades nothing', s2.title === '伏地挺身' && s2.at === 'chest' && eq(s2.clear, [0, true]), s2);
  /* 別的部位也練到這裡的動作、同步的訊息 */
  r = await P.ev(async () => { const { q, vis } = __g, D = mgData, out = {}; await __g.part('chest');
    const ks = q('.mg-extra .mg-xk'); out.ks = ks.map(k => [k.tagName, k.getAttribute('aria-expanded'), k.querySelector('b').textContent]); out.shut = q('.mg-extra .mg-xg').map(vis);
    out.want = [D.moves.filter(m => m.home !== D.RBY.chest && m.mainR.includes(D.RBY.chest)).length, D.moves.filter(m => m.home !== D.RBY.chest && m.assistR.includes(D.RBY.chest)).length];
    ks[0].click(); await __g.settle(); out.open = [q('.mg-extra .mg-xk')[0].getAttribute('aria-expanded'), q('.mg-extra .mg-xg')[0].querySelectorAll('.mg-cd').length];
    q('.mg-extra .mg-xg .mg-cd')[0].click(); await __g.settle(700); const id = q('.mg-extra .mg-xg .mg-cd[aria-pressed="true"]').map(c => c.dataset.id)[0] || q('.mg-chart .mg-cd[aria-pressed="true"]').map(c => c.dataset.id)[0];
    out.jump = [__g.at(), !!__g.panel(), id && D.M[id].home.code]; document.querySelector('.mg-panel [data-close]').click(); await __g.settle();
    const was = { ...cloud }, note = () => { const n = document.querySelector('.mg-note'); return [vis(n), n.querySelector('span') ? n.querySelector('span').textContent : '', q('button', n).map(b => b.textContent).join()]; };
    /* 登入狀態、同步狀態變了，App 會叫 cloudChip、cloudSyncText：那一行字當下就換（不用等、不用重開這一頁） */
    out.n0 = note(); cloud.state = 'loading'; cloudChip(); out.n1 = note(); await __g.lib(); out.n1b = note(); Object.assign(cloud, was); cloudChip(); out.n2 = note();
    Object.assign(cloud, { state: 'in', sync: true, err: 'x', lastSync: '2026-11-30T00:00:00.000Z' }); cloudSyncText(); out.n3 = note(); Object.assign(cloud, was); cloudSyncText(); out.n4 = note()[0];
    await __t.sleep(900); out.n5 = note()[0]; out.hook = typeof mgSyncPaint.live;
    return out; });
  check('G16 under the ladder, two lists of moves from other regions that train this one (主要練到, 也會用到) start closed and open on a click; a move there opens its panel',
    eq(r.ks, [['BUTTON', 'false', String(r.want[0])], ['BUTTON', 'false', String(r.want[1])]]) && eq(r.shut, [false, false]) && eq(r.open, ['true', r.want[0]]) && r.want[0] > 0 && r.jump[1] && r.jump[0] === r.jump[2], r);
  check('G17 while the records are still coming in the page says so, and the line goes away when they are in; when syncing failed it says the counts may be old and offers to try again',
    eq(r.n0, [false, '', '']) && eq(r.n1, [true, '紀錄同步中…', '']) && eq(r.n1b, r.n1) && !r.n2[0] && eq(r.n3, [true, '紀錄沒有同步成功，做過幾次可能不是最新的。', '再試一次']) && !r.n4 && !r.n5 && r.hook === 'function', r);
  /* 面板開著的時候紀錄同步回來：App 照它重畫的時機（cloudCanPaint → refresh）重畫，面板還在、次數和黃色是新的 */
  r = await P.ev(async () => { const { q } = __g, out = {}; await __g.move('bench-press'); let p = __g.panel();
    out.before = [p.querySelector('h3').textContent, q('.mg-tag', p).length, /\blit\b/.test(__g.plate('bench-press').className), modalStack.length, p.querySelector('.mg-go').getAttribute('href')];
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const at = '2026-12-01T04:00:00.000Z', e = { id: 'fx-bench', name: '臥推', catalogId: 'Barbell_Bench_Press_-_Medium_Grip', bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at };
    const it = { exerciseId: e.id, name: e.name, bodyParts: [], planned: { sets: 1, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: [{ startedAt: at, endedAt: at, elapsedSec: 0, reps: 10, durationSec: null, weightKg: 40 }], note: '', videoIds: [] };
    S.exercises.set(e.id, e); S.logs.set('fx-log-bench', { id: 'fx-log-bench', planId: 'fx-plan', sessionId: 'fx-s1', planTitle: '編的課表', sessionTitle: '編的', date: '2026-12-01', startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items: [it] });
    out.can = cloudCanPaint(); if (out.can) refresh(); await __g.settle(700); const p2 = __g.panel();
    out.after = [p2 && p2 !== p, p2 && p2.querySelector('h3').textContent, p2 && q('.mg-tag', p2).map(x => x.textContent).join(), /\blit\b/.test(__g.plate('bench-press').className), modalStack.length, p2 && p2.querySelector('.mg-go').getAttribute('href'), __g.at()];
    confirmDialog({ title: '測試', message: '測試' }); await __g.settle(); out.modal = cloudCanPaint(); modalStack[modalStack.length - 1].close(); await __g.settle(); out.again = [cloudCanPaint(), !!__g.panel()];
    /* 換新版（整頁重新載入）不一樣：面板開著的時候不換，選到的動作才不會不見 */
    const ver = () => { siteVer.next = 'abcdefabcdef'; const v = verFree(); siteVer.next = ''; return v; }; out.ver = [ver()];
    document.querySelector('.mg-panel [data-close]').click(); await __g.settle(); out.ver.push(ver()); return out; });
  check('G18 when records come in from the cloud while the panel is open, the page repaints at the app\'s own moment (the panel does not block it, a real dialog still does): the panel stays on the same move and now says 做過 1 次, the plate turns yellow; a reload for a new version still waits until the panel is closed',
    eq(r.before, ['臥推', 0, false, 1, '#/catalog/Barbell_Bench_Press_-_Medium_Grip']) && r.can && eq(r.after, [true, '臥推', '做過 1 次', true, 1, '#/exercise/fx-bench', 'chest']) && r.modal === false && eq(r.again, [true, true]) && eq(r.ver, [false, true]), r);
  /* 三種寬度 */
  const bad = [], seen = {};
  for (const [w, h] of [[390, 844], [1280, 900], [1728, 1000]]) { await P.size(w, h);
    const v = await P.ev(async () => { const { q } = __g; await __g.lib(); const out = { mob: __g.mob(), every: await __g.every(), ph: __g.ph() }; out.dots = out.every.dots; out.fs = out.every.fs;
      /* 沒有牌子的階：胸（5–7 階空的）、髖部（第 5、7 階空的）、腿（七階都有） */
      if (!out.mob) { out.axis = {}; for (const c of ['chest', 'hip', 'leg']) { await __g.part(c); out.axis[c] = __g.axis(); } }
      await __g.move('push-up'); out.move = __g.layout(); out.fan = __g.fan(); out.names = [__g.names()]; out.lg = __g.legend();
      const p = __g.panel(), pr = p.getBoundingClientRect(); out.in = pr.left >= -1 && pr.right <= innerWidth + 1 && (!__g.mob() || pr.bottom <= innerHeight + 1) && pr.top < innerHeight - 200;
      /* 梯子裡「腳墊高伏地挺身」（七個字）那一列：一行、沒有被切；每一列的名字一樣高 */
      const long = mgData.moves.find(m => m.nm === '腳墊高伏地挺身'), lc = long && q('.mg-lc', p).find(c => c.dataset.move === long.id), n = lc && lc.querySelector('.mg-nm');
      out.row = n ? [n.textContent, n.getBoundingClientRect().height <= parseFloat(getComputedStyle(n).fontSize) * 1.7, n.scrollWidth <= n.clientWidth + 1, new Set(q('.mg-lc', p).map(c => Math.round(c.getBoundingClientRect().height))).size] : null;
      await __g.move('squat'); out.squat = __g.layout(); out.names.push(__g.names());
      (p.querySelector('[data-close]') || document.querySelector('.mg-sheet [data-close]')).click(); await __g.settle();
      out.lad = await __g.ladders();
      /* 取名字的規則：名稱最後面的括號說明拿掉；拿掉以後跟別的動作撞名的不拿；每個動作的名字都不一樣 */
      const ms = mgData.moves, strip = t => t.replace(/\s*[（(][^（）()]*[）)]$/, ''), sh = ms.filter(m => m.nm !== m.full), kept = ms.filter(m => m.nm === m.full && strip(m.full) !== m.full);
      out.rule = { uniq: new Set(ms.map(m => m.nm)).size === ms.length, short: sh.map(m => m.full + '→' + m.nm), ok: sh.every(m => m.nm === strip(m.full)), kept: kept.map(m => m.full), keptOk: kept.every(m => ms.some(o => o !== m && strip(o.full) === strip(m.full))) };
      return out; });
    const ok = l => l.over <= 0 && !l.small.length && !l.wrap.length && l.n > 0;
    if (v.every.length || v.dots || !ok(v.move) || !ok(v.squat) || v.move.dots || v.squat.dots || !v.in || v.mob !== (w < 700) || !eq(v.ph, ['搜尋動作名稱…', true])) bad.push([w, v]);
    seen[w] = { lad: v.lad, row: v.row, names: v.names, rule: v.rule, axis: v.axis, fan: v.fan, lg: v.lg, fs: v.fs };
    await P.ev(() => __g.move('push-up')); await P.shot(path.join(OUT, `move-zh-${w}.png`)); await P.ev(async () => { __g.panel().querySelector('[data-close]').click(); await __g.settle(); });
  }
  check('W zh: at 390, 1280 and 1728, every region and an open panel fit: no sideways scrolling, no text under 12px, no name on a plate wrapped, cut off or shortened with …; the search hint is whole; 390 is the seven-row layout', !bad.length, bad);
  const W3 = [390, 1280, 1728], each = f => W3.every(w => f(seen[w], w));
  check('G19 zh: a name in the ladder is always one line and never cut (腳墊高伏地挺身, seven characters, included), every row\'s name is the same height, 難在哪裡 is at most two lines, and nothing scrolls sideways: every move\'s ladder, at 390, 1280 and 1728',
    each(x => x.lad.n >= 150 && x.lad.lines === 1 && !x.lad.cut && !x.lad.over.length && x.lad.why <= 2 && eq(x.row, ['腳墊高伏地挺身', true, true, 1])), W3.map(w => [w, seen[w].lad, seen[w].row]));
  check('G20 zh: a move has one name everywhere (plate or phone row, small plates, the lists from other regions, the panel heading, every ladder row): the app\'s name without the note in brackets at the end (窄握伏地挺身, not 窄握伏地挺身（三頭肌）), kept when dropping it would clash; no two moves share a name',
    each(x => x.names.every(k => !k.bad.length && k.n > 20) && !x.lad.name.length && x.rule.uniq && x.rule.ok && x.rule.keptOk && x.rule.short.includes('窄握伏地挺身（三頭肌）→窄握伏地挺身')), W3.map(w => [w, seen[w].names, seen[w].lad.name, seen[w].rule]));
  const ax = w => seen[w].axis, gapOk = (a, ks) => ks.every(k => a.x[k] - a.x[k - 1] <= 30);
  check('G21 zh: a level with no moves is narrow (only its number): 胸 has four levels that fill the width and 5–7 sit together at the right end, the band\'s colour stops after the last level with plates; 髖部 (5 and 7 empty) the same; 腿 has all seven; nothing needs sideways scrolling at 1280 or 1728',
    [1280, 1728].every(w => { const { chest: c, hip: h, leg: l } = ax(w);
      return c.mark && eq(c.no, [5, 6, 7]) && gapOk(c, [5, 6]) && c.x[4] - c.x[3] <= 130 && c.x[6] >= c.W - 45 && c.x[1] - c.x[0] >= c.W * .2 && c.rib >= c.plR && c.rib <= c.x[4] - 8 && !c.scroll
        && h.mark && eq(h.no, [5, 7]) && h.x[5] - h.x[3] < h.x[3] - h.x[2] + 40 && h.rib >= h.plR && h.rib <= h.x[6] - 8 && !h.scroll && l.mark && !l.no.length && !l.scroll; }), [ax(1280), ax(1728)]);
  const okFan = f => f.n === 7 && f.size.length === 1 && f.row && f.gap >= 2 && f.in && f.round && f.room >= 0 && f.full && f.cls === 'mg-fan';
  check('G22 zh: the seven regions in the panel are seven circles of one size, in one line, not touching, with the full names (胸 … 腿) inside the ring; the legend never leaves one item alone on a line; every plate\'s name is the same font size (phone rows too)',
    each(x => okFan(x.fan) && eq(x.fan.text, ['胸', '肩膀', '手臂', '背', '核心', '髖部', '腿']) && new Set(x.lg).size <= 1 && x.fs.length === 1), W3.map(w => [w, seen[w].fan, seen[w].lg, seen[w].fs]));
  check('Z zh: no errors on the page', !P.errs.length, P.errs);
  await P.close();
}
/* 手機：七列、下面升上來的那一張 */
async function phone(url) {
  const P = await open(url + '/?lang=zh', 'graph_view-phone', { plans: 0, w: 390, h: 844 }); await P.ev(TOOLS);
  let r = await P.ev(async () => { const { q, vis } = __g; await __g.lib();
    /* 還沒切到關係圖之前動一下資料：一條出處的網址改成不是 https 的 */
    const st = STD.graph.steps.find(s => s.easy === 'knee-push-up' && s.hard === 'push-up'); window.__bad = st.refs[0]; STD.graph.studies[st.refs[0]] = [STD.graph.studies[st.refs[0]][0], 'http://example.com/x'];
    const box = e => { const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; };
    const out = { card: { seg: box(document.querySelector('.mg-seg')), segTop: document.querySelector('.mg-seg').getBoundingClientRect().top < document.querySelector('.lib-tools input').getBoundingClientRect().top, over: __t.overflow(), grid: q('.lib-tools input, .lib-tools select').filter(vis).map(e => box(e).join('x')) } };
    await __g.view('graph');
    out.mob = __g.mob(); out.tiles = q('.mg-tile').map(t => [t.tagName, t.dataset.part, t.getAttribute('aria-expanded'), t.querySelector('.tn').textContent, t.querySelector('.tc').textContent]); out.at = __g.at();
    out.rows = q('.mg-mreg').filter(s => q('.mg-mc', s).some(vis)).map(s => s.dataset.part); const ids = new Set(q('.mg-mlad .mg-mc').filter(vis).map(c => c.dataset.id)); out.plates = ids.size; out.all = mgData.BANDS[0].moves.every(m => ids.has(m.id)); out.n0 = mgData.BANDS[0].moves.length;
    out.tools = { row: Math.abs(document.querySelector('.lib-tools input').getBoundingClientRect().top - document.querySelector('.mg-seg').getBoundingClientRect().top) < 2, sels: q('.lib-tools select').filter(vis).length };
    await __g.part('leg'); out.leg = [__g.at(), q('.mg-tile[aria-expanded="true"]').length, Math.round(document.querySelector('.mg-tile[data-part="leg"]').getBoundingClientRect().top - document.querySelector('#topbar').getBoundingClientRect().bottom)];
    document.querySelector('.mg-tile[data-part="leg"]').click(); await __g.settle(); out.shut = [__g.at(), q('.mg-mc').filter(vis).length];
    return out; });
  check('P1 on a phone the card row keeps its two-by-two boxes with 卡片｜關係圖 on its own line above; in the graph the search and the switch share a line and 器材 has the next',
    r.card.segTop && r.card.over <= 0 && r.card.grid.length === 4 && new Set(r.card.grid).size === 1 && r.tools.row && r.tools.sels === 1, r);
  check('P2 the graph on a phone is seven rows (real buttons, name and count), the first one open with all its moves; tapping another row opens it instead and brings it under the top bar; tapping it again closes it',
    r.mob && eq(r.tiles.map(t => t.slice(0, 2).join()), ['BUTTON,chest', 'BUTTON,shoulder', 'BUTTON,arm', 'BUTTON,back', 'BUTTON,core', 'BUTTON,hip', 'BUTTON,leg']) && eq(r.tiles.map(t => t[2]), ['true', 'false', 'false', 'false', 'false', 'false', 'false']) && eq(r.tiles.map(t => t[3] + t[4]), ['胸23', '肩膀22', '手臂16', '背23', '核心34', '髖部30', '腿44']) &&
    r.at === 'chest' && eq(r.rows, ['chest']) && r.all && r.n0 === 23 && r.plates >= r.n0 && eq(r.leg.slice(0, 2), ['leg', 1]) && Math.abs(r.leg[2]) <= 2 && eq(r.shut, [null, 0]), r);
  r = await P.ev(async () => { const { q, vis } = __g, out = {}; await __g.move('push-up'); const sh = __g.panel(), b = sh.getBoundingClientRect(), sel = q('.mg-mc.sel').find(vis).getBoundingClientRect();
    out.sheet = [sh.classList.contains('mg-sheet'), Math.round(b.height / innerHeight * 100), Math.round(b.bottom) === innerHeight, Math.round(b.left), Math.round(b.right) === innerWidth, sel.bottom <= b.top && sel.top >= document.querySelector('#topbar').getBoundingClientRect().bottom];
    out.title = sh.querySelector('h3').textContent; out.fan = [q('.mg-fh', sh).length, document.querySelector('.mg-fan').className]; out.fanGeo = __g.fan(); out.mus = q('.mg-mu', sh).length; out.go = sh.querySelector('.mg-go').getAttribute('href'); out.over = __t.overflow(); out.stack = modalStack.length;
    const st = mgData.steps.find(s => s.easy === 'knee-push-up' && s.hard === 'push-up'), row = q('.mg-lst', sh).find(x => x.querySelector('.mg-lc').dataset.move === 'knee-push-up');
    out.refs = [STD.graph.steps.find(s => s.easy === 'knee-push-up' && s.hard === 'push-up').refs.length, st.refs.length, q('.mg-refs a', row).length, q('.mg-refs a', sh).filter(a => !/^https:\/\//.test(a.getAttribute('href'))).length];
    const grab = sh.querySelector('.mg-grab'); out.grab = [grab.tagName, grab.getAttribute('aria-expanded'), !!grab.getAttribute('aria-label')]; grab.click(); await __g.settle(700);
    const f = sh.getBoundingClientRect(); out.full = [sh.classList.contains('full'), grab.getAttribute('aria-expanded'), Math.round(f.height / innerHeight * 100), q('.mg-lst .mg-lc', sh).filter(vis).length > 3, f.top >= 0];
    /* 手指按得到：畫面上每一顆至少 44px */
    const small = q('#main .mg button, #main .mg a, .lib-tools .mg-seg button').filter(vis).map(e => { const x = e.getBoundingClientRect(); return [e.className.split(' ').slice(0, 2).join('.'), Math.round(x.width), Math.round(x.height)]; }).filter(x => x[1] < 44 || x[2] < 44);
    out.small = [...new Set(small.map(x => x.join(' ')))]; out.lay = __g.layout();
    grab.click(); await __g.settle(700); out.peek = [sh.classList.contains('full'), Math.round(sh.getBoundingClientRect().height / innerHeight * 100)];
    q('.mg-lst .mg-lc', sh).find(x => x.dataset.move === 'knee-push-up').click(); await __g.settle(700); out.next = [__g.panel().querySelector('h3').textContent, q('.mg-mc.sel').filter(vis).map(c => c.dataset.id).join()];
    q('.mg-fh', __g.panel()).find(x => x.dataset.part === 'arm').click(); await __g.settle(700); out.fanGo = [__g.at(), !!__g.panel()];
    return out; });
  check('P3 tapping a move raises a sheet from the bottom, about a third of the screen, full width, and the move stays in view above it; it has the name, 看動作, the seven regions in one line and the muscles',
    r.sheet[0] && r.sheet[1] >= 25 && r.sheet[1] <= 46 && r.sheet[2] && r.sheet[3] === 0 && r.sheet[4] && r.sheet[5] && r.title === '伏地挺身' && eq(r.fan, [7, 'mg-fan']) && r.fanGeo.size.length === 1 && r.fanGeo.size[0] >= 44 && r.fanGeo.row && r.fanGeo.gap >= 2 && r.fanGeo.in && r.fanGeo.room >= 0 && r.fanGeo.full && r.mus === 6 && r.go === '#/catalog/Pushups' && r.over <= 0 && r.stack === 1, r);
  check('P4 the handle opens the sheet all the way (the whole ladder shows) and closes it back; every button and link on the screen is at least 44px; nothing is under 12px or cut off',
    eq(r.grab, ['BUTTON', 'false', true]) && r.full[0] && r.full[1] === 'true' && r.full[2] > 60 && r.full[3] && r.full[4] && !r.small.length && r.lay.over <= 0 && !r.lay.small.length && !r.lay.wrap.length && eq(r.peek[0], false) && r.peek[1] <= 46, r);
  check('P5 a source whose address is not https is left out (the other one stays); a move in the sheet\'s ladder opens that move, a region in it opens that region', eq(r.refs, [2, 1, 1, 0]) && eq(r.next, ['跪姿伏地挺身', 'knee-push-up']) && eq(r.fanGo, ['arm', false]), r);
  r = await P.ev(async () => { await __g.move('push-up'); return { open: !!__g.panel(), pad: parseFloat(document.querySelector('#main .mg').style.paddingBottom) > 100 }; });
  await key(P, 'Escape', 27);
  const e = await P.ev(() => ({ open: !!__g.panel(), stack: modalStack.length, at: __g.at(), pad: document.querySelector('#main .mg').style.paddingBottom }));
  check('P6 Esc closes the sheet too, and the room left under the page for it goes away', r.open && r.pad && !e.open && e.stack === 0 && e.at === 'chest' && e.pad === '', { r, e });
  /* 手機：整個拉開的那一張開著的時候紀錄同步回來，重畫完還是同一個動作、還是整個拉開的 */
  r = await P.ev(async () => { const { q } = __g, out = {}; await __g.move('bench-press'); let sh = __g.panel(); sh.querySelector('.mg-grab').click(); await __g.settle(700);
    out.before = [sh.querySelector('h3').textContent, sh.classList.contains('full'), q('.mg-tag', sh).length];
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const at = '2026-12-01T04:00:00.000Z', e = { id: 'fx-bench', name: '臥推', catalogId: 'Barbell_Bench_Press_-_Medium_Grip', bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at };
    const it = { exerciseId: e.id, name: e.name, bodyParts: [], planned: { sets: 1, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: [{ startedAt: at, endedAt: at, elapsedSec: 0, reps: 10, durationSec: null, weightKg: 40 }], note: '', videoIds: [] };
    S.exercises.set(e.id, e); S.logs.set('fx-log-bench', { id: 'fx-log-bench', planId: 'fx-plan', sessionId: 'fx-s1', planTitle: '編的課表', sessionTitle: '編的', date: '2026-12-01', startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items: [it] });
    out.can = cloudCanPaint(); if (out.can) refresh(); await __g.settle(700); const s2 = __g.panel();
    out.after = [!!s2 && s2 !== sh, s2 && s2.querySelector('h3').textContent, s2 && s2.classList.contains('full'), s2 && s2.querySelector('.mg-grab').getAttribute('aria-expanded'), s2 && q('.mg-tag', s2).map(x => x.textContent).join(), modalStack.length, __t.overflow() <= 0];
    s2.querySelector('[data-close]').click(); await __g.settle(); S.logs.delete('fx-log-bench'); S.exercises.delete('fx-bench'); return out; });
  check('P7 on a phone, when records come in while the sheet is pulled all the way open, the page repaints and the sheet is still there, on the same move, still fully open, with the new 做過 1 次',
    eq(r.before, ['臥推', true, 0]) && r.can && eq(r.after, [true, '臥推', true, 'true', '做過 1 次', 1, true]), r);
  /* 清單上的名字跟面板的名字是同一個（窄握伏地挺身，不是「窄握伏地挺身（三頭肌）」）；列的字級只有一種，太長的用「…」不換行 */
  r = await P.ev(async () => { const { q, vis } = __g, m = mgData.moves.find(x => x.full === '窄握伏地挺身（三頭肌）'); await __g.move(m.id); const sh = __g.panel(), row = q('.mg-mc.sel').find(vis);
    const out = { id: m.id, row: row.querySelector('.mg-nm').textContent, head: sh.querySelector('h3').textContent, self: sh.querySelector('.mg-lself .mg-nm').textContent, names: __g.names(), list: q('.mg-mbody .mg-mc').filter(vis).filter(c => /（三頭肌）/.test(c.textContent)).length,
      fs: [...new Set(q('.mg-mbody .mg-mc .mg-nm').filter(vis).map(n => getComputedStyle(n).fontSize))], lines: Math.max(...q('.mg-mbody .mg-mc .mg-nm').filter(vis).map(n => n.getClientRects().length)), old: q('.mg-mc.sm, .mg-mc.two').length };
    sh.querySelector('[data-close]').click(); await __g.settle(); return out; });
  check('P8 on a phone the list and the sheet call a move by the same name (窄握伏地挺身 in the row, the heading and the ladder; the note in brackets is gone); every row\'s name is one size and one line',
    r.row === '窄握伏地挺身' && r.head === r.row && r.self === r.row && !r.names.bad.length && !r.list && r.fs.length === 1 && parseFloat(r.fs[0]) >= 14 && r.lines === 1 && !r.old, r);
  /* 資料壞了 */
  r = await P.ev(async () => { const { q, vis } = __g, out = {}; await __g.view('card'); const keep = STD.graph.moves; STD.graph.moves = keep.slice(0, 5); mgData = null;
    await __g.view('graph'); const f = document.querySelector('#main .mg .mg-fail');
    out.fail = [!!f, f && f.querySelector('p').textContent, f && q('button', f).map(b => b.textContent).join(), f && f.getAttribute('role'), q('.mg-body').length, __t.overflow() <= 0, vis(document.querySelector('.mg-seg'))];
    q('button', f)[0].click(); await __g.settle(); out.back = [vis(document.querySelector('#main .ex-grid')), q('#main .ex-grid .ex-card').length > 0, localStorage.getItem('homegym-lib-view'), document.querySelector('.mg-seg [aria-pressed="true"]').dataset.v, vis(document.querySelector('#main .mg'))];
    delete STD.graph; await __g.view('graph'); out.gone = !!document.querySelector('#main .mg .mg-fail'); await __g.view('card');
    STD.graph = { regions: [], muscles: [], moves: keep, steps: [], studies: {} }; STD.graph.moves = keep; await __g.view('graph'); out.gone2 = !!document.querySelector('#main .mg .mg-fail'); await __g.view('card'); out.cards = q('#main .ex-grid .ex-card').length > 0;
    return out; });
  check('X when the graph\'s data cannot be read (cut short, or missing) the page says so in one sentence and offers 回到卡片, which brings the cards back; nothing is blank or broken',
    eq(r.fail, [true, '關係圖的資料讀不出來，這次先用卡片看。', '回到卡片', 'alert', 0, true, true]) && eq(r.back, [true, true, 'card', 'card', false]) && r.gone && r.gone2 && r.cards, r);
  check('Z phone: no errors on the page', !P.errs.length, P.errs);
  await P.close();
}
/* 英文、日文：不壞 */
async function lang(url, lg) {
  const P = await open(url + '/?lang=' + lg, 'graph_view-' + lg, { plans: 0, w: 1280, h: 900 }); await P.ev(TOOLS); const bad = [], bad2 = []; let first = null;
  for (const [w, h] of [[1280, 900], [390, 844]]) { await P.size(w, h);
    const v = await P.ev(async () => { const { q, vis } = __g; await __g.lib(); const out = { card: __t.overflow() }; if (document.querySelector('.mg-seg [aria-pressed="true"]').dataset.v !== 'graph') await __g.view('graph');
      const zh = t => /[\u4e00-\u9fff]/.test(t), kana = t => /[\u3040-\u30ff]/.test(t);
      out.seg = q('.lib-tools .mg-seg button').map(b => b.textContent.trim()); out.group = document.querySelector('.mg-seg').getAttribute('aria-label'); out.regs = mgData.BANDS.map(r => r.name); out.ph = __g.ph(); out.every = await __g.every(); out.dots = out.every.dots; out.fs = out.every.fs;
      /* 牌子最寬 168px（電腦）；被「…」縮短的那一個，點開來面板的標題是完整的名字 */
      await __g.part('chest'); out.cap = Math.max(...q('.mg-chart .mg-cd').filter(vis).map(c => c.getBoundingClientRect().width));
      const long = q('.mg-chart .mg-cd').filter(vis).find(c => { const n = c.querySelector('.mg-nm'); return n.scrollWidth > n.clientWidth + 1; });
      if (long) { const m = mgData.M[long.dataset.id]; await __g.move(m.id); const h = __g.panel().querySelector('h3'); out.long = [h.textContent === m.nm, h.scrollWidth <= h.clientWidth + 1, long.title.endsWith(m.nm)]; __g.panel().querySelector('[data-close]').click(); await __g.settle(); }
      await __g.move('push-up'); const p = __g.panel(); out.move = __g.layout(); out.levels = __g.levels(); out.title = p.querySelector('h3').textContent; out.go = p.querySelector('.mg-go').textContent.trim(); out.heads = q('.mg-lh, .mg-lk, .mg-mrow .k', p).map(x => x.textContent.trim());
      out.meta = q('.mg-dt-meta > *', p).map(x => x.textContent); out.why = [...new Set(q('.mg-why', p).map(x => x.textContent))]; out.fan = __g.fan(); out.lg = __g.legend(); out.nm = __g.names(); out.mus = q('.mg-mu', p).map(x => x.textContent);
      const pr = p.getBoundingClientRect(); out.in = pr.left >= -1 && pr.right <= innerWidth + 1; out.fanIn = q('.mg-fh', p).every(b => { const x = b.getBoundingClientRect(); return x.left >= pr.left - 1 && x.right <= pr.right + 1; });
      /* 介面的字（不算動作的名字，那是資料和動作庫來的） */
      const ui = [out.seg, out.group, out.regs, out.go, out.heads, out.meta, out.why, q('.mg-lg span, .mg-axl, .mg-axr, .mg-xk, .mg-mxh', document).filter(vis).map(x => x.textContent), Object.values(mgData.WHY), Object.values(mgData.GEAR), Object.values(mgData.POSE), q('.lib-tools select').find(vis).options[0].textContent].flat();
      out.zh = ui.filter(t => (LANG === 'en' ? zh(t) : false)); out.kana = ui.some(kana); out.same = ui.filter(t => /^(卡片|關係圖|主要練到|也會用到|做過|下一階|簡單|難|比較簡單|比較難|難在哪裡|出處|看動作|重量變大|更不穩|力臂變長)$/.test(t));
      out.un = (() => { const u = mgData.moves.find(m => !m.href && m.en && m.en !== m.zh); return [u.full, u.en, $c(u.zh), u.zh]; })();
      /* 名字：英文一律是關係圖資料自己的英文名；日文是 App 的日文名（最後面的括號說明拿掉），App 沒有的動作用翻譯表裡的日文名 */
      const c = CAT.byId.get('Pushups'), ms = mgData.moves; out.matched = [mgData.M['push-up'].nm, LANG === 'en' ? mgData.M['push-up'].en : c.ja, c.en, c.ja, mgData.M['push-up'].full];
      out.spec = [mgData.MUS['pec-mid'].name, mgData.MUS['glute-max'].name, mgData.MUS.calf.name, mgData.MUS.neck.name, mgData.M['push-up-plus'].nm, mgData.M['plank-limb-lift'].nm, mgData.M['knee-plank'].nm, mgData.M['high-knees'].nm, new Set(ms.map(m => m.nm)).size === ms.length];
      out.names = [ms.length, ms.filter(m => m.full === m.en).length, ms.filter(m => kana(m.full)).length, ms.filter(m => m.full !== m.en && m.full === m.zh).length];
      /* 肌肉：英文全部用資料的英文；日文 29 個都是日文（App 原本有日文叫法的照 App 的，其他的在翻譯表裡） */
      const src = Object.fromEntries(STD.graph.muscles.map(u => [u.id, u])), mu = Object.values(mgData.MUS);
      out.musAll = [mu.length, mu.filter(u => u.name === src[u.id].en).length, mu.filter(u => u.name !== src[u.id].en && u.name !== src[u.id].zh && (zh(u.name) || kana(u.name))).length, mu.filter(u => u.name === src[u.id].zh && src[u.id].zh !== $c(src[u.id].zh)).length, mgData.MUS.triceps && mgData.MUS.triceps.name];
      (p.querySelector('[data-close]')).click(); await __g.settle();
      /* 每一個動作的梯子：名字最多兩行，被切掉的完整名字在 title */
      out.lad = await __g.ladders();
      /* 卡片那一邊搜尋框的提示字照舊 */
      await __g.view('card'); out.phCard = document.querySelector('.lib-tools input').placeholder; await __g.view('graph'); return out; });
    const ok = l => l.over <= 0 && !l.small.length && !l.wrap.length && l.n > 0;
    const PH = { en: ['Search exercise names…', 'Search'], ja: ['動作の名前で検索…', '検索'] }[lg];
    if (v.card > 0 || v.every.length || !ok(v.move) || !v.in || !v.fanIn || !v.ph[1] || v.ph[0] !== PH[w < 700 ? 1 : 0] || v.phCard !== PH[0]
      || (w >= 700 && (v.levels < 2 || v.cap > 169 || !v.dots || !v.long || !v.long.every(Boolean))))
      bad.push([w, { card: v.card, every: v.every, move: v.move, in: v.in, fanIn: v.fanIn, ph: v.ph, phCard: v.phCard, levels: v.levels, cap: v.cap, dots: v.dots, long: v.long }]);
    /* 七個部位圈、圖例、牌子的字級、梯子、同一個名字 */
    const FAN = { en: ['Chest', 'Shld', 'Arms', 'Back', 'Core', 'Hips', 'Legs'], ja: ['胸', '肩', '腕', '背中', '体幹', 'お尻', '脚'] }[lg], f = v.fan;
    if (!(f.n === 7 && f.size.length === 1 && f.row && f.gap >= 2 && f.in && f.round && f.room >= 0 && f.full && f.cls === 'mg-fan' && eq(f.text, FAN)) || new Set(v.lg).size > 1 || v.fs.length !== 1
      || v.nm.bad.length || v.lad.n < 150 || v.lad.lines > 2 || v.lad.why > 2 || v.lad.over.length || v.lad.name.length || v.lad.cut > (lg === 'en' ? 12 : 40))
      bad2.push([w, { fan: f, lg: v.lg, fs: v.fs, nm: v.nm, lad: v.lad }]);
    if (!first) first = v;
    await P.ev(() => __g.move('push-up')); await P.shot(path.join(OUT, `move-${lg}-${w}.png`)); await P.ev(async () => { __g.panel().querySelector('[data-close]').click(); await __g.settle(); });
  }
  const T = { en: { seg: ['Cards', 'Map'], regs: ['Chest', 'Shoulders', 'Arms', 'Back', 'Core', 'Hips', 'Legs'], go: 'View exercise', lv: 'Level 3' }, ja: { seg: ['カード', '関係図'], regs: ['胸', '肩', '腕', '背中', '体幹', '股関節', '脚'], go: '動作を見る', lv: 'レベル 3' } }[lg];
  check(`L ${lg}: the switch, the regions, the panel's labels and the reasons are in ${lg} (nothing left in Chinese); a move the app does not have is named in ${lg} too (${lg === 'en' ? 'the English name from the data' : 'the Japanese name from the translations'})`,
    eq(first.seg, T.seg) && eq(first.regs, T.regs) && first.go === T.go && first.meta[0] === T.lv && !first.zh.length && !first.same.length && (lg !== 'ja' || first.kana) && (lg === 'en' ? first.un[0] === first.un[1] : first.un[0] === first.un[2] && first.un[2] !== first.un[3] && first.un[0] !== first.un[1])
    && first.title === first.matched[0] && first.why.length >= 2 && first.mus.length === 6, { ...first, lad: undefined });
  const [n, same, jp, left] = first.names, [mn, men, mjp, mleft, tri] = first.musAll;
  if (lg === 'en') check('N en: every plate and the panel use the map\'s own short English name (Push-up, not the library\'s long one); every muscle is in English',
    first.matched[0] === 'Push-up' && first.matched[1] === 'Push-up' && first.matched[2] !== 'Push-up' && same === n && n > 100 && men === mn && mn === 29 && tri === 'Triceps brachii', [first.matched, first.names, first.musAll]);
  else check('N ja: every move is named in Japanese: the app\'s Japanese name without the note in brackets (プッシュアップ), or the one from the translations for the moves the app does not have (プッシュアッププラス); a name keeps its brackets when dropping them would clash (プランク（手足上げ）); all 29 muscles are in Japanese, the app\'s own words where it has them (大臀筋)',
    first.matched[4] === first.matched[3] && first.matched[0] === 'プッシュアップ' && !same && jp === n && n === 192 && !left && tri === '上腕三頭筋' && mjp === mn && mn === 29 && !men && !mleft && first.mus.includes('上腕三頭筋')
    && eq(first.spec, ['大胸筋（中部・下部）', '大臀筋', '腓腹筋、ヒラメ筋', '頸部の筋群', 'プッシュアッププラス', 'プランク（手足上げ）', '膝つきプランク', 'もも上げ', true]), [first.matched, first.names, first.musAll, first.mus, first.spec]);
  check(`W ${lg}: at 1280 and 390 the cards row, every region and an open panel fit: no sideways scrolling, no text under 12px, no name wrapped; a plate is at most 168px wide, a longer name ends in … and is whole in its title and in the panel's heading; with the panel open at 1280 two levels still show; the search hint is short on the phone and never cut; the seven regions in the panel stay in one line inside it`, !bad.length, bad);
  check(`F ${lg}: at 1280 and 390 the seven regions in the panel are seven circles of one size in one line, not touching, with short labels that fit inside the ring (${lg === 'en' ? 'Chest Shld Arms …' : '胸 肩 腕 背中 体幹 お尻 脚'}) and the full names in title and aria-label; the legend never leaves one item alone on a line; every plate's name is one font size; a move has one name everywhere; a ladder name is at most two lines (cut ones are whole in the title) and no ladder scrolls sideways`, !bad2.length, bad2);
  check(`Z ${lg}: no errors on the page`, !P.errs.length, P.errs);
  await P.close();
}
serve(DEPLOY_DIR).then(({ url }) => Promise.all([logic(url), phone(url), lang(url, 'en'), lang(url, 'ja')])).then(() => { console.log(`\n${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0); }).catch(e => { console.error(e); process.exit(1); });

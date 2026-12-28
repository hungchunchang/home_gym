// 動作頁的「標準」分頁和「我的身材」：58 類動作都有姿勢圖（每一段分開、關節有圓點）、標準、出處；沒有標準的動作還是三個分頁；身材存在跟著帳號走的設定裡。
//   node test/web/std.js      OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js'); const { serve } = require('./lib/serve.js');
const { SITE_DIR } = prepare(); const OUT = outDir('std');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  const srv = await serve(SITE_DIR), url = srv.url + '/' + encodeURIComponent('運動筆記.html');
  const P = await open(url, 'std', { plans: 0 });
  const seed = p => p.ev(async () => {
    window.__go = async (id, tab) => { exTabOf.set(id, tab || 'std'); location.hash = '#/exercise/' + id; route(true); await __t.idle(150); };
    window.__btn = async text => { [...document.querySelectorAll('.modal .btn, #exp-std .btn')].find(b => b.textContent.trim() === text).click(); await __t.frames(3); };
    window.__std = () => ({ rows: [...document.querySelectorAll('#exp-std .sd-row')].map(r => [...r.children].map(c => c.textContent)), on: [...document.querySelectorAll('#exp-std .sd-seg .btn')].map(b => b.getAttribute('aria-pressed')),
      marks: [...document.querySelectorAll('#exp-std .ps-t')].map(t => t.textContent), links: [...document.querySelectorAll('#exp-std .sd-src a')].map(a => a.href), tips: document.querySelectorAll('#exp-std .ex-how li').length });
    const add = async (id, name) => { const e = { id, name, bodyParts: [], cues: [], createdAt: Date.now() }; S.exercises.set(id, e); await DB.put('exercises', e); };
    for (const m of STD.MOVES) await add('s-' + m.id, EXN.rowByKey(m.keys[0]).zh[0]);
    await add('s-none', '自己取的動作');
    return STD.MOVES.map(m => m.id);
  });
  const ids = await seed(P);

  const all = await P.ev(async ids => { const out = {}; for (const id of ids) { await __go('s-' + id); const svg = document.querySelector('#exp-std svg'); out[id] = { ...__std(), shapes: svg ? svg.querySelectorAll('line, circle').length : 0, bad: /NaN|undefined|Infinity/.test(document.querySelector('#exp-std').innerHTML), checks: STD.MOVES.find(m => m.id === id).checks.length }; } return out; }, ids);
  check('A1 58 類動作都有「標準」分頁：姿勢圖、每一項標準；有教學重點的都有出處的連結', ids.length === 58 && ids.every(i => all[i].shapes > 5 && !all[i].bad && all[i].rows.length === all[i].checks && all[i].rows.length + all[i].tips > 0 && (all[i].links.length > 0 || !all[i].tips) && all[i].links.every(l => l.startsWith('https://'))), Object.fromEntries(ids.filter(i => !(all[i].shapes > 5 && !all[i].bad && all[i].rows.length === all[i].checks)).map(i => [i, all[i]])));
  const fig = await P.ev(ids => { const same = (a, b) => ['x1', 'y1', 'x2', 'y2'].every(k => a.getAttribute(k) === b.getAttribute(k)), out = {};
    for (const id of ids) { const v = poseSvg(STD.MOVES.find(m => m.id === id), STD.GENERAL), parts = [...v.querySelectorAll('line.ps-b, line.ps-b2, line.ps-arm')];
      out[id] = [parts.length, parts.filter(l => l.previousElementSibling && l.previousElementSibling.matches('.ps-h') && same(l, l.previousElementSibling)).length, v.querySelectorAll('.ps-j, .ps-j2').length]; }
    return out; }, ids);
  check('A4 姿勢圖：身體每一段底下都先畫一圈底色（跟別段接著、疊著都分得開），每張圖至少三個關節圓點', ids.every(i => fig[i][0] > 3 && fig[i][0] === fig[i][1] && fig[i][2] >= 3), Object.fromEntries(ids.filter(i => !(fig[i][0] > 3 && fig[i][0] === fig[i][1] && fig[i][2] >= 3)).map(i => [i, fig[i]])));
  const more = await P.ev(async () => { const out = {}; for (const id of ['single-leg-stand', 'close-grip-bench', 'lat-pulldown', 'floor-press']) { await __go('s-' + id); out[id] = __std().rows; } S.settings.build = '46,41,47,40,33'; await __go('s-close-grip-bench'); await __btn('我的身材'); out.mine = __std().rows; stdMe.clear(); S.settings.build = ''; return out; });
  check('A3 新的單位和握距：單腳站寫秒、窄握臥推和滑輪下拉照肩寬算、沒有研究的地板臥推只寫動作的定義', eq(more, { 'single-leg-stand': [['站多久', '≥ 10 秒', '參考']], 'close-grip-bench': [['握距是肩寬的', '0.95–1 倍', '參考']], 'lat-pulldown': [['握距是肩寬的', '1–2 倍', '參考']], 'floor-press': [['最低點・上臂碰到地板', '有做到', '參考']], mine: [['握距', '38–40 公分', '參考']] }), more);
  const none = await P.ev(async () => { await __go('s-none'); return [...document.querySelectorAll('.ex-tabs .rtab')].map(b => b.firstChild.textContent); });
  check('A2 沒有標準的動作還是「示範｜我的筆記｜紀錄」', eq(none, ['示範', '我的筆記', '紀錄']), none);

  const gen = await P.ev(async () => { await __go('s-squat'); return __std(); });
  check('B1 深蹲一般身材：膝蓋 ≤ 90° 打分數、上身前傾約 38° 是估計，圖上也是 38°', eq(gen.rows, [['蹲到底・膝蓋', '≤ 90°', '打分數'], ['蹲到底・上身前傾', '≈ 38°', '估計']]) && gen.marks.includes('38°') && eq(gen.on, ['true', 'false', null]), gen);
  const first = await P.ev(async () => { await __btn('我的身材'); const t = document.querySelector('.modal h2').textContent, n = document.querySelectorAll('.modal .stepper').length, pins = document.querySelectorAll('.modal .bd-fig .ps-j').length; const i = document.querySelectorAll('.modal .st-in'); [46, 41, 47, 40, 33].forEach((v, k) => { i[k].value = v; i[k].dispatchEvent(new Event('change')); }); await __btn('儲存'); return { t, n, pins, build: S.settings.build, ...__std() }; });
  check('B2 還沒填過：按「我的身材」先跳出五個數字和一個小人（肩、肘、髖、膝、踝各兩個圓點）；存好了就照自己的身材重畫，上身比較前傾', first.t === '我的身材' && first.n === 5 && first.pins === 10 && first.build === '46,41,47,40,33' && first.rows[1][1] === '≈ 56°' && first.marks.includes('56°') && first.on[1] === 'true', first);
  const bench = await P.ev(async () => { await __go('s-bench-press'); const a = __std().rows; await __btn('我的身材'); return [a, __std().rows, !!document.querySelector('.modal')]; });
  check('B3 臥推：一般身材寫肩寬的 1–1.5 倍，我的身材寫 40–60 公分；填過了就不再問', eq(bench, [[['握距是肩寬的', '1–1.5 倍', '參考']], [['握距', '40–60 公分', '參考']], false]), bench);
  const cancel = await P.ev(async () => { await __btn('改身材'); document.querySelectorAll('.modal .st-btn')[1].click(); await __btn('取消'); return S.settings.build; });
  check('B4 改身材按取消不會存', cancel === '46,41,47,40,33', cancel);
  const stiff = await P.ev(async () => { S.settings.build = '60,30,35,40,5'; await __go('s-squat'); await __btn('我的身材'); const a = __std(); S.settings.build = '亂寫'; const b = myBuild(); S.settings.build = '46,41,47,40,33'; return [a.rows[1][1], /NaN/.test(document.querySelector('#exp-std').innerHTML), b]; });
  check('B5 算不出來的身材寫「—」、存壞的資料當成沒填', eq(stiff, ['—', false, null]), stiff);
  const sync = await P.ev(() => [SYNC_SETTINGS.includes('build'), syncSettings({ build: '1', needs: 2 })]);
  check('B6 身材跟著帳號走', eq(sync, [true, { build: '1' }]), sync);
  await P.ev(() => { saveSettings(); });

  const over = {};
  for (const lang of ['zh', 'en', 'ja']) {
    const Q = lang === 'zh' ? P : await open(url + '?lang=' + lang, 'std-' + lang, { plans: 0 });
    if (lang !== 'zh') await seed(Q);
    for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
      await Q.size(w, hh);
      over[lang + w] = await Q.ev(async () => { S.settings.build = '46,41,47,40,33'; const bad = []; for (const m of STD.MOVES) { stdMe.add('s-' + m.id); await __go('s-' + m.id); if (__t.overflow() > 0) bad.push(m.id);
        for (const e of document.querySelectorAll('.ex-tabs .rtab, .sd-seg .btn, .sd-row > *')) if (e.scrollWidth > e.clientWidth + 1) bad.push(m.id + ' ' + e.textContent);
        if (LANG === 'en' && /[\u3400-\u9fff]/.test(document.querySelector('#exp-std').textContent)) bad.push(m.id + ' 有中文'); } await __go('s-squat'); return bad; });
      await Q.shot(path.join(OUT, `squat-${lang}-${w}.png`));
    }
    if (Q.errs.length) check('網頁沒有錯誤 ' + lang, false, Q.errs);
  }
  check('C1 中英日文、三種寬度都不會多出來，英文沒有剩下中文', Object.values(over).every(v => !v.length), over);
  console.log(`\n${pass} 過，${fail} 沒過`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// 動作頁的「標準」分頁和「我的身材」：58 類動作都有姿勢圖（每一段分開、關節有圓點）、標準、出處；沒有標準的動作還是三個分頁；身材存在跟著帳號走的設定裡。
// 出處：每一項標準、每一條教學重點後面是它的那幾篇（短的，作者 年），最下面是完整的（作者、年、篇名、連結；有 DOI 的連到 doi.org）；「我的身材」的估計也有。
// 「我的身材」可以只填身高（四個長度照比例估、標「估計」），也可以用鏡頭量（相機和身體的點都是假的：畫布當相機、__poseStub 給一個正面站著的人）。
//   node test/web/std.js      OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js'); const { serve } = require('./lib/serve.js');
const { SITE_DIR } = prepare(); const OUT = outDir('std');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
// 截圖上那幾個位置（CSS px）的顏色：畫布上有畫不代表看得到（前鏡頭的影片曾經整個蓋在畫布上面），跟 game.js 的一樣
const pixels = async (p, pts) => {
  const r = await p.send('Page.captureScreenshot', { format: 'png' });
  return p.ev(async (b64, pts) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const k = im.width / innerWidth;
    return pts.map(([x, y]) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3));
  }, r.result.data, pts);
};
const white = px => px.length > 0 && px.every(c => c.every(v => v >= 235));

(async () => {
  const srv = await serve(SITE_DIR), url = srv.url + '/' + encodeURIComponent('運動筆記.html');
  const P = await open(url, 'std', { plans: 0 });
  const seed = p => p.ev(async () => {
    window.__go = async (id, tab) => { exTabOf.set(id, tab || 'std'); location.hash = '#/exercise/' + id; route(true); await __t.idle(150); };
    window.__btn = async text => { [...document.querySelectorAll('.modal .btn, #exp-std .btn')].find(b => b.textContent.trim() === text).click(); await __t.frames(3); };
    window.__std = () => ({ rows: [...document.querySelectorAll('#exp-std .sd-row')].map(r => [...r.children].map(c => c.textContent)), on: [...document.querySelectorAll('#exp-std .sd-seg .btn')].map(b => b.getAttribute('aria-pressed')),
      marks: [...document.querySelectorAll('#exp-std .ps-t')].map(t => t.textContent), links: [...document.querySelectorAll('#exp-std .src-l a')].map(a => a.href), tips: document.querySelectorAll('#exp-std .ex-how ul:not(.src-l) > li').length });
    /* 現在這一頁的出處，照 standards/ 的資料一項一項對：每一項標準、每一條教學重點是哪幾篇，最下面完整的那一份 */
    window.__cite = id => { const bad = [], same = (a, b) => JSON.stringify(a) === JSON.stringify(b), urls = l => (l || []).map(s => STD.SOURCES[s].url), hrefs = e => [...e.querySelectorAll('a')].map(a => a.getAttribute('href'));
      const m = STD.MOVES.find(m => m.id === id), pane = document.querySelector('#exp-std'), items = [...pane.querySelectorAll('.sd-item')], tips = [...pane.querySelectorAll('.ex-how ul:not(.src-l) > li')], lis = [...pane.querySelectorAll('.src-l li')];
      m.checks.forEach((c, i) => { const by = items[i] && items[i].querySelector('.sd-by'); if (!by) bad.push(`${id} ${c.id} 沒有出處那一行`); else if (c.src ? !same(hrefs(by), urls(c.src)) : by.textContent !== '依動作定義') bad.push(`${id} ${c.id}`); });
      if (tips.length !== m.teach.length) bad.push(`${id} 教學重點的數目`); tips.forEach((li, i) => { if (!same(hrefs(li), urls(m.tsrc[i]))) bad.push(`${id} 教學重點 ${i + 1}`); });
      if (!same(lis.map(li => li.dataset.src), m.src)) bad.push(`${id} 最下面的出處`);
      for (const li of lis) { const x = STD.SOURCES[li.dataset.src], a = li.querySelector('a'); if (!x || a.getAttribute('href') !== x.url || a.target !== '_blank' || !/noopener/.test(a.rel) || !li.textContent.startsWith(`${x.a} (${x.y}). ${x.ti}`)) bad.push(`${id} ${li.dataset.src}`); }
      if ([...pane.querySelectorAll('a')].some(a => !/^https:\/\//.test(a.getAttribute('href')))) bad.push(`${id} 連結不是 https`);
      return { bad, withSrc: m.checks.filter(c => c.src).length, byDef: m.checks.filter(c => !c.src).length, teach: tips.length }; };
    /* 「我的身材」那個視窗：填一列、讀每一列（還標著「估計」的後面加 *） */
    window.__put = (k, v) => { const i = document.querySelector(`.modal [data-k=${k}] .st-in`); i.value = v; i.dispatchEvent(new Event('change')); };
    window.__rows = () => Object.fromEntries([...document.querySelectorAll('.modal .bd-l > div')].map(r => [r.dataset.k, r.querySelector('.st-in').value + (r.querySelector('.chip') && !r.querySelector('.chip').hidden ? '*' : '')]));
    window.__nums = () => [...document.querySelectorAll('.ms-nums > div')].map(d => d.dataset.k + ' ' + d.querySelector('b').firstChild.textContent);
    const add = async (id, name) => { const e = { id, name, bodyParts: [], cues: [], createdAt: Date.now() }; S.exercises.set(id, e); await DB.put('exercises', e); };
    for (const m of STD.MOVES) await add('s-' + m.id, EXN.rowByKey(m.keys[0]).zh[0]);
    await add('s-none', '自己取的動作');
    return STD.MOVES.map(m => m.id);
  });
  const ids = await seed(P);

  const all = await P.ev(async ids => { const out = {}; for (const id of ids) { await __go('s-' + id); const svg = document.querySelector('#exp-std svg'); out[id] = { ...__std(), cite: __cite(id), shapes: svg ? svg.querySelectorAll('line, circle').length : 0, bad: /NaN|undefined|Infinity/.test(document.querySelector('#exp-std').innerHTML), checks: STD.MOVES.find(m => m.id === id).checks.length }; } return out; }, ids);
  check('A1 58 類動作都有「標準」分頁：姿勢圖、每一項標準；有教學重點的都有出處的連結', ids.length === 58 && ids.every(i => all[i].shapes > 5 && !all[i].bad && all[i].rows.length === all[i].checks && all[i].rows.length + all[i].tips > 0 && (all[i].links.length > 0 || !all[i].tips) && all[i].links.every(l => l.startsWith('https://'))), Object.fromEntries(ids.filter(i => !(all[i].shapes > 5 && !all[i].bad && all[i].rows.length === all[i].checks)).map(i => [i, all[i]])));
  const order = await P.ev(async () => { await __go('s-squat'); const how = document.querySelector('#exp-std .ex-how'), ul = how.querySelector('ul'), row = how.querySelector('.sd-row'); return { h: [...how.querySelectorAll('h2, h3')].map(x => x.textContent), first: !!(ul.compareDocumentPosition(row) & 4) }; });
  check('A5 先是教學重點（怎麼做），下面才是標準（幾度、幾秒）', order.h[0] === '教學重點' && order.h[1] === '標準' && order.first, order);
  const cite = { bad: ids.flatMap(i => all[i].cite.bad), withSrc: ids.reduce((n, i) => n + all[i].cite.withSrc, 0), byDef: ids.reduce((n, i) => n + all[i].cite.byDef, 0), teach: ids.reduce((n, i) => n + all[i].cite.teach, 0) };
  check('A6 每一項標準下面都有出處：有文獻的是那幾篇的連結，沒有文獻的寫「依動作定義」；每一條教學重點後面也是；最下面列完整的（作者、年、篇名、連結，開新分頁）', cite.bad.length === 0 && cite.withSrc > 50 && cite.byDef > 0 && cite.teach > 50, cite);
  const doi = await P.ev(() => { const out = { n: 0, doi: 0, badText: [], other: {}, tags: {} };
    for (const [id, x] of Object.entries(STD.SOURCES)) { const li = srcList([id]).firstChild, a = li.querySelector('a'), d = /^https:\/\/doi\.org\/(10\..+)$/.exec(x.url); out.n++;
      if (d) { out.doi++; if (a.textContent !== 'doi:' + d[1]) out.badText.push(id); } else out.other[id] = a.textContent;
      const tags = [...li.querySelectorAll('.src-tag')].map(t => t.textContent), pub = li.querySelector('.src-pub a'); if (tags.length || pub) out.tags[id] = [...tags, ...(pub ? [pub.textContent, pub.getAttribute('href')] : [])]; }
    out.short = [...srcShort(['straub2024', 'fuglsang2017']).children].map(s => s.textContent);
    return out; });
  const noDoi = Object.values(doi.other);
  check('A7 有 DOI 的連到 doi.org、連結上的字就是 doi:…；沒有 DOI 的期刊論文連到 PubMed Central，其他的（研討會論文、碩士論文、手冊）有標是哪一種', doi.doi > 70 && doi.doi + noDoi.length === doi.n && doi.badText.length === 0
    && Object.entries(doi.other).every(([id, t]) => /^PubMed Central PMC\d+$/.test(t) || (doi.tags[id] && ['研討會論文', '碩士論文', '手冊'].includes(doi.tags[id][0]))) && noDoi.filter(t => /^PubMed Central/.test(t)).length === 8, doi);
  check('A8 沒讀全文的標「只讀摘要」「只讀到別人的整理」（短的出處也標）；讀的是預印本、研討會論文而後來有期刊版的，期刊版的 DOI 也列出來', eq(doi.tags.escamilla2000, ['只讀摘要']) && eq(doi.tags.winter2009, ['書', '只讀到別人的整理'])
    && eq(doi.tags.larsen2024, ['預印本', 'doi:10.1080/02640414.2024.2444713', 'https://doi.org/10.1080/02640414.2024.2444713']) && eq(doi.tags.ebben2011, ['研討會論文', 'doi:10.1519/JSC.0b013e31820c8587', 'https://doi.org/10.1519/JSC.0b013e31820c8587'])
    && eq(doi.short, ['Straub & Powers 2024', 'Fuglsang et al. 2017只讀到別人的整理']), { tags: doi.tags, short: doi.short });
  const fig = await P.ev(ids => { const same = (a, b) => ['x1', 'y1', 'x2', 'y2'].every(k => a.getAttribute(k) === b.getAttribute(k)), out = {};
    for (const id of ids) { const v = poseSvg(STD.MOVES.find(m => m.id === id), STD.GENERAL), parts = [...v.querySelectorAll('line.ps-b, line.ps-b2, line.ps-arm')];
      out[id] = [parts.length, parts.filter(l => l.previousElementSibling && l.previousElementSibling.matches('.ps-h') && same(l, l.previousElementSibling)).length, v.querySelectorAll('.ps-j, .ps-j2').length]; }
    return out; }, ids);
  check('A4 姿勢圖：身體每一段底下都先畫一圈底色（跟別段接著、疊著都分得開），每張圖至少三個關節圓點', ids.every(i => fig[i][0] > 3 && fig[i][0] === fig[i][1] && fig[i][2] >= 3), Object.fromEntries(ids.filter(i => !(fig[i][0] > 3 && fig[i][0] === fig[i][1] && fig[i][2] >= 3)).map(i => [i, fig[i]])));
  const more = await P.ev(async () => { const out = {}; for (const id of ['single-leg-stand', 'close-grip-bench', 'lat-pulldown', 'floor-press']) { await __go('s-' + id); out[id] = __std().rows; } S.settings.build = '46,41,47,40,33'; await __go('s-close-grip-bench'); await __btn('我的身材'); out.mine = __std().rows; stdMe.clear(); S.settings.build = ''; return out; });
  check('A3 新的單位和握距：單腳站寫秒、窄握臥推和滑輪下拉照肩寬算、沒有研究的地板臥推只寫動作的定義', eq(more, { 'single-leg-stand': [['站多久', '10 秒以上', '參考']], 'close-grip-bench': [['握距是肩寬的', '0.95–1 倍', '參考']], 'lat-pulldown': [['握距是肩寬的', '1–2 倍', '參考']], 'floor-press': [['最低點・上臂碰到地板', '有做到', '參考']], mine: [['握距', '38–40 公分', '參考']] }), more);
  const none = await P.ev(async () => { await __go('s-none'); return [...document.querySelectorAll('.ex-tabs .rtab')].map(b => b.firstChild.textContent); });
  check('A2 沒有標準的動作還是「示範｜我的筆記｜紀錄」', eq(none, ['示範', '我的筆記', '紀錄']), none);

  const gen = await P.ev(async () => { await __go('s-squat'); return __std(); });
  check('B1 深蹲一般身材：膝蓋 90° 以下打分數、上身前傾約 38° 是估計，圖上也是 38°', eq(gen.rows, [['蹲到底・膝蓋', '90°以下', '打分數'], ['蹲到底・上身前傾', '約 38°', '估計']]) && gen.marks.includes('38°') && eq(gen.on, ['true', 'false', null]), gen);
  const first = await P.ev(async () => { await __btn('我的身材'); const by = [...document.querySelectorAll('.modal .bd-by a')].map(a => [a.textContent, a.getAttribute('href')]), t = document.querySelector('.modal h2').textContent, n = document.querySelectorAll('.modal .stepper').length, pins = document.querySelectorAll('.modal .bd-fig .ps-j').length, was = __rows(); for (const [k, v] of [['thigh', 46], ['shank', 41], ['trunk', 47], ['shoulders', 40], ['ankle', 33]]) __put(k, v); const now = __rows(); await __btn('儲存'); return { t, n, pins, was, now, by, build: S.settings.build, ...__std() }; });
  check('B2 還沒填過：按「我的身材」先跳出身高、五個數字和一個小人（肩、肘、髖、膝、踝各兩個圓點），四個長度先照 170 公分估、標「估計」；自己填過就不標；存好了照自己的身材重畫，上身比較前傾', first.t === '我的身材' && first.n === 6 && first.pins === 10 && eq(first.was, { height: '170', thigh: '42*', shank: '42*', trunk: '49*', shoulders: '39*', ankle: '35' }) && eq(first.now, { height: '170', thigh: '46', shank: '41', trunk: '47', shoulders: '40', ankle: '33' }) && first.build === '46,41,47,40,33,170,0' && first.rows[1][1] === '約 56°' && first.marks.includes('56°') && first.on[1] === 'true', first);
  check('B2b 「我的身材」下面寫估計是照哪兩篇算的（各段占身高的比例、肩寬），連到 doi.org', eq(first.by, [['Winter 2009', 'https://doi.org/10.1002/9780470549148'], ['Heinz et al. 2003', 'https://doi.org/10.1080/10691898.2003.11910711']]), first.by);
  const bench = await P.ev(async () => { await __go('s-bench-press'); const a = __std().rows; await __btn('我的身材'); return [a, __std().rows, !!document.querySelector('.modal')]; });
  check('B3 臥推：一般身材寫肩寬的 1–1.5 倍，我的身材寫 40–60 公分；填過了就不再問', eq(bench, [[['握距是肩寬的', '1–1.5 倍', '參考']], [['握距', '40–60 公分', '參考']], false]), bench);
  const cancel = await P.ev(async () => { await __btn('改身材'); document.querySelectorAll('.modal .st-btn')[1].click(); await __btn('取消'); return S.settings.build; });
  check('B4 改身材按取消不會存', cancel === '46,41,47,40,33,170,0', cancel);
  const stiff = await P.ev(async () => { S.settings.build = '60,30,35,40,5'; await __go('s-squat'); await __btn('我的身材'); const a = __std(); S.settings.build = '亂寫'; const b = myBuild(); S.settings.build = '46,41,47,40,33'; return [a.rows[1][1], /NaN/.test(document.querySelector('#exp-std').innerHTML), b]; });
  check('B5 算不出來的身材寫「—」、存壞的資料當成沒填', eq(stiff, ['—', false, null]), stiff);
  const sync = await P.ev(() => [SYNC_SETTINGS.includes('build'), syncSettings({ build: '1', needs: 2 })]);
  check('B6 身材跟著帳號走', eq(sync, [true, { build: '1' }]), sync);
  const tall = await P.ev(async () => { S.settings.build = ''; stdMe.clear(); await __go('s-squat'); await __btn('我的身材'); __put('height', 164); const rows = __rows(); await __btn('儲存'); const sq = __std(); await __go('s-bench-press'); await __btn('我的身材'); return { rows, build: S.settings.build, lean: sq.rows[1][1], mark: sq.marks.includes('38°'), grip: __std().rows[0][1] }; });
  check('B7 只填身高：四個長度照比例估、都標「估計」；深蹲前傾跟一般身材一樣 38°，握距照估的肩寬算', eq(tall, { rows: { height: '164', thigh: '40*', shank: '40*', trunk: '47*', shoulders: '37*', ankle: '35' }, build: '40,40,47,37,35,164,15', lean: '約 38°', mark: true, grip: '37–56 公分' }), tall);
  const same = await P.ev(() => { const out = []; for (let hgt = 120; hgt <= 220; hgt++) { S.settings.build = [...BUILD_FIELDS.slice(0, 4).map(([k]) => buildGuess(hgt)[k]), 35, hgt, 15].join(','); const r = STD.squatLean(STD.fullBody(calcBuild(myBuild())), 35, STD.SQUAT_LOAD), g = STD.squatLean(STD.GENERAL, STD.GENERAL.ankle, STD.SQUAT_LOAD); if (!r || Math.abs(r.trunk - g.trunk) > 1e-6) out.push(hgt); } S.settings.build = '40,40,47,37,35,164,15'; return out; });
  check('B7b 只填身高的人，不管多高，深蹲前傾都跟一般身材一模一樣（算的時候不用四捨五入過的整數）', same.length === 0, same);
  const mix = await P.ev(async () => { await __btn('改身材'); const a = __rows(); __put('thigh', 43); const b = __rows(); __put('height', 166); const c = __rows(); __put('thigh', 41); const d = __rows(); __put('thigh', 43); await __btn('儲存'); return { a, b, c, d, build: S.settings.build }; });
  check('B8 改身材：自己改過的那一項不再標「估計」，身高再改也不跟著動；改回跟估的一樣又算估計', eq(mix, { a: { height: '164', thigh: '40*', shank: '40*', trunk: '47*', shoulders: '37*', ankle: '35' }, b: { height: '164', thigh: '43', shank: '40*', trunk: '47*', shoulders: '37*', ankle: '35' },
    c: { height: '166', thigh: '43', shank: '41*', trunk: '48*', shoulders: '38*', ankle: '35' }, d: { height: '166', thigh: '41*', shank: '41*', trunk: '48*', shoulders: '38*', ankle: '35' }, build: '43,41,48,38,35,166,14' }), mix);
  const old = await P.ev(async () => { S.settings.build = '46,41,47,40,33'; await __btn('改身材'); const r = __rows(); await __btn('取消'); return r; });
  check('B9 以前存的五個數字：都當成自己量的，身高從三段的長度推回去', eq(old, { height: '172', thigh: '46', shank: '41', trunk: '47', shoulders: '40', ankle: '33' }), old);

  /* 用鏡頭量：畫布當相機，身體的點是一個正面站著的人（164 公分、大腿 43、小腿 39、上身 47、肩寬 36），頭頂在畫面 0.11、腳底在 0.84 */
  const cam = await P.ev(async () => {
    const front = (b, ar = 16 / 9, top = 0.11, floor = 0.84) => {
      const H = b.height, span = floor - top, lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: top, visibility: 0.99 }));
      const put = (i, x, y) => { lm[i] = { x: 0.5 + (x / H) * span / ar, y: floor - (y / H) * span, visibility: 0.99 }; };
      const ank = 0.039 * H, kn = ank + b.shank, hip = kn + b.thigh, sh = hip + b.trunk, s2 = b.shoulders / 2, eye = 0.936 * H;
      put(11, s2, sh); put(12, -s2, sh); put(23, 8.5, hip); put(24, -8.5, hip); put(25, 9.5, kn); put(26, -9.5, kn); put(27, 10.5, ank); put(28, -10.5, ank); put(29, 10.5, 0); put(30, -10.5, 0); put(2, 3.2, eye); put(5, -3.2, eye);
      return lm;
    };
    window.__pose = null; window.__poseStub = { detect: () => window.__pose };
    navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'a' }];
    window.__asked = []; window.__lean = deg => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 90 - deg, gamma: 0 }));   // 手機往後仰幾度
    DeviceOrientationEvent.requestPermission = () => { __asked.push('傾斜'); return new Promise(r => setTimeout(() => { __asked.push('答了'); r('granted'); }, 80)); };
    navigator.mediaDevices.getUserMedia = async () => { __asked.push('鏡頭'); const c = document.createElement('canvas'); c.width = 1280; c.height = 720; const g = c.getContext('2d'), draw = () => { g.fillStyle = '#4b5852'; g.fillRect(0, 0, 1280, 720); }; draw(); const iv = setInterval(draw, 60), st = c.captureStream(15); st.getTracks()[0].addEventListener('ended', () => clearInterval(iv)); return st; };
    S.settings.build = ''; stdMe.clear(); await __go('s-squat'); await __btn('我的身材'); __put('height', 164);
    document.querySelector('.modal .bd-cam').click();
    await __t.until(() => { const v = document.querySelector('.ms video'); return v && v.videoWidth && document.querySelector('.ms .gm-chip').textContent === '整個人站進框裡'; }, 6000);
    const wait = document.querySelector('.ms .gm-chip').textContent;
    __lean(12); window.__pose = front({ height: 164, thigh: 43, shank: 39, trunk: 47, shoulders: 36 });
    await __t.until(() => document.querySelector('.ms .gm-chip').textContent === '手機立直', 3000); await __t.sleep(400);
    const tilt = [document.querySelector('.ms .gm-chip').textContent, !!document.querySelector('.ms.shot')];
    /* 肩、髖四個點在螢幕上的位置：影片是 object-fit: cover，前鏡頭左右相反 */
    const el = document.querySelector('.ms'), v = el.querySelector('video'), W = el.clientWidth, H = el.clientHeight, sc = Math.max(W / v.videoWidth, H / v.videoHeight), ox = (W - v.videoWidth * sc) / 2, oy = (H - v.videoHeight * sc) / 2;
    return { wait, tilt, asked: __asked, mirror: !el.classList.contains('back'), pts: [11, 12, 23, 24].map(i => { const q = window.__pose[i], x = ox + q.x * v.videoWidth * sc; return [el.classList.contains('back') ? x : W - x, oy + q.y * v.videoHeight * sc]; }) };
  });
  const seen = await pixels(P, cam.pts);
  check('B10 用鏡頭量：先問傾斜感應、回答了才開鏡頭；還沒看到人寫「整個人站進框裡」；手機歪著不拍、寫「手機立直」；骨架畫在（左右相反的）鏡頭畫面上面，肩和髖的白點真的看得到', eq(cam.asked, ['傾斜', '答了', '鏡頭']) && cam.wait === '整個人站進框裡' && eq(cam.tilt, ['手機立直', false]) && cam.mirror && white(seen), { cam, seen });
  const snap = await P.ev(async () => {
    __lean(2);
    await __t.until(() => document.querySelector('.ms .gm-big').textContent === '3', 3000);
    const ok = [document.querySelector('.ms .gm-chip').textContent, document.querySelector('.ms .gm-big').textContent];
    await __t.until(() => document.querySelector('.ms.shot'), 8000); await __t.frames(3);
    const c = document.querySelector('.ms-hit[data-i="4"]').getBoundingClientRect();
    return { ok, nums: __nums(), at: [c.x + c.width / 2, c.y + c.height / 2], foot: [...document.querySelectorAll('.ms .gm-foot:not([hidden]) .big-btn')].map(b => b.textContent.trim()) };
  });
  check('B10b 立直站好就倒數 3 秒自動拍，照片上面四個數字就是那個人的長度，下面是「重拍｜套用」', eq({ ...snap, at: 0 }, { ok: ['看到了', '3'], nums: ['thigh 43', 'shank 39', 'trunk 47', 'shoulders 36'], at: 0, foot: ['重拍', '套用'] }), snap);
  await P.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: snap.at[0], y: snap.at[1], button: 'left', clickCount: 1 });
  await P.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: snap.at[0], y: snap.at[1] + 24, button: 'left' });
  await P.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: snap.at[0], y: snap.at[1] + 24, button: 'left', clickCount: 1 });
  const drag = await P.ev(async () => {
    const n = Object.fromEntries(__nums().map(x => x.split(' ')).map(([k, v]) => [k, +v]));
    [...document.querySelectorAll('.ms .gm-foot:not([hidden]) .big-btn')].pop().click(); await __t.frames(3);
    const rows = __rows(), gone = !document.querySelector('.ms'); await __btn('儲存');
    return { n, rows, gone, build: S.settings.build, on: __std().on[1] };
  });
  check('B11 照片上的點可以拖：一邊膝蓋往下拖，大腿變長、小腿變短、上身和肩寬不變；按「套用」填回「我的身材」、不再標「估計」，存起來', drag.n.thigh > 43 && drag.n.shank < 39 && Math.abs(drag.n.thigh + drag.n.shank - 82) <= 1 && drag.n.trunk === 47 && drag.n.shoulders === 36 && drag.gone
    && eq(drag.rows, { height: '164', thigh: String(drag.n.thigh), shank: String(drag.n.shank), trunk: '47', shoulders: '36', ankle: '35' }) && drag.build === [drag.n.thigh, drag.n.shank, 47, 36, 35, 164, 0].join(',') && drag.on === 'true', drag);
  const deny = await P.ev(async () => {
    const real = navigator.mediaDevices.getUserMedia, zoom = []; let st = null;
    DeviceOrientationEvent.requestPermission = () => Promise.reject(new DOMException('no', 'NotAllowedError'));
    navigator.mediaDevices.getUserMedia = async () => {   // 假裝這顆鏡頭可以變焦（0.5–4，現在 1）
      st = await real(); const t = st.getVideoTracks()[0], gs = t.getSettings.bind(t);
      t.getCapabilities = () => ({ zoom: { min: 0.5, max: 4 } }); t.getSettings = () => ({ ...gs(), zoom: 1 }); t.applyConstraints = async c => { zoom.push(c.advanced[0].zoom); };
      return st;
    };
    await __btn('改身材'); const was = JSON.stringify(__rows());
    document.querySelector('.modal .bd-cam').click(); await __t.frames(2); __lean(40);
    await __t.until(() => document.querySelector('.ms .gm-chip').textContent === '看到了', 5000);
    const chip = document.querySelector('.ms .gm-chip').textContent;
    document.querySelector('.ms .gm-foot:not([hidden]) .big-btn').click(); await __t.frames(2);
    const off = st.getTracks().every(t => t.readyState === 'ended'), same = JSON.stringify(__rows()) === was;
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException('no', 'NotAllowedError'); };
    document.querySelector('.modal .bd-cam').click();
    await __t.until(() => { const e = document.querySelector('.ms .gm-err'); return e && !e.hidden; }, 3000);
    const err = [document.querySelector('.ms .gm-err h2').textContent, ...[...document.querySelectorAll('.ms .gm-err .btn')].map(b => b.textContent)];
    document.activeElement.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await __t.frames(2);
    const back = [!!document.querySelector('.ms'), !!document.querySelector('.modal .bd')]; await __btn('取消');
    return { chip, off, same, err, back, zoom };
  });
  check('B12 不給傾斜感應也能量（不會卡在「手機立直」）；鏡頭可以拉遠就拉到最遠；按取消就關掉鏡頭、數字不變；不給鏡頭寫「相機沒有打開」，按 Esc 回到「我的身材」', eq(deny, { chip: '看到了', off: true, same: true, err: ['相機沒有打開', '再試一次', '取消'], back: [false, true], zoom: [0.5] }), deny);
  await P.ev(() => { saveSettings(); });

  const over = {}, foot = {};
  for (const lang of ['zh', 'en', 'ja']) {
    const Q = lang === 'zh' ? P : await open(url + '?lang=' + lang, 'std-' + lang, { plans: 0 });
    if (lang !== 'zh') await seed(Q);
    for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
      await Q.size(w, hh);
      over[lang + w] = await Q.ev(async () => { S.settings.build = '46,41,47,40,33'; const bad = []; for (const m of STD.MOVES) { stdMe.add('s-' + m.id); await __go('s-' + m.id); if (__t.overflow() > 0) bad.push(m.id);
        for (const e of document.querySelectorAll('.ex-tabs .rtab, .sd-seg .btn, .sd-row > *, .sd-by, .src-l li')) if (e.scrollWidth > e.clientWidth + 1) bad.push(m.id + ' ' + e.textContent);
        for (const a of document.querySelectorAll('#exp-std .ex-how a')) { const r = a.getBoundingClientRect(), c = document.querySelector('#exp-std .ex-how').getBoundingClientRect(); if (r.right > c.right + 1 || r.left < c.left - 1) bad.push(m.id + ' 連結超出卡片 ' + a.textContent); }
        if (LANG === 'en' && /[\u3400-\u9fff]/.test(document.querySelector('#exp-std').textContent)) bad.push(m.id + ' 有中文'); } await __go('s-squat'); return bad; });
      await Q.shot(path.join(OUT, `squat-${lang}-${w}.png`));
    }
    /* 用鏡頭量（390 寬，有兩個鏡頭、下面兩顆按鈕的時候） */
    foot[lang] = await Q.ev(async () => {
      window.__poseStub = { detect: () => null }; delete DeviceOrientationEvent.requestPermission;
      navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'a' }, { kind: 'videoinput', deviceId: 'b' }];
      navigator.mediaDevices.getUserMedia = async () => { const c = document.createElement('canvas'); c.width = 720; c.height = 1280; c.getContext('2d').fillRect(0, 0, 720, 1280); return c.captureStream(5); };
      [...document.querySelectorAll('.sd-seg .btn')].pop().click(); await __t.frames(2); document.querySelector('.modal .bd-cam').click();
      const btns = () => [...document.querySelectorAll('.ms .gm-foot:not([hidden]) .big-btn')].filter(b => !b.hidden);
      await __t.until(() => btns().length === 2, 5000); await __t.frames(2);
      const r = btns().map(b => [Math.round(b.getBoundingClientRect().width), b.scrollWidth <= b.clientWidth + 1]);
      btns()[0].click(); await __t.frames(2); document.querySelector('.modal-foot .btn').click(); await __t.frames(2);
      return r;
    });
    if (Q.errs.length) check('網頁沒有錯誤 ' + lang, false, Q.errs);
  }
  check('C1 中英日文、三種寬度都不會多出來，英文沒有剩下中文', Object.values(over).every(v => !v.length), over);
  check('C2 用鏡頭量在 390 寬：中英日文下面兩顆按鈕都一樣寬、字不會超出去', Object.values(foot).every(([a, b]) => a && b && a[0] === b[0] && a[1] && b[1]), foot);
  console.log(`\n${pass} 過，${fail} 沒過`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// 找動作（12-28，新手測試：想換成跪姿伏地挺身，打「跪姿」什麼都沒有）：
// 同義詞表裡的每一種叫法（掌上壓、平板支撐、面拉、OHP…）都找得到，第一個就是那個動作；大小寫、空白、標點不管，好幾個詞分開打也可以。
// 動作庫裡名稱寫得很細的十個（中握槓鈴臥推、橋式抬臀…）用大家說的名稱（臥推、橋式），同一個動作不列兩次；靠別的叫法找到的，把打的那個叫法接在名稱後面（打「臀橋」：橋式（臀橋））。
// 照片動作庫沒有的常見動作（跪姿伏地挺身、開合跳、鳥狗式…）也在加動作、換動作、改名稱、動作頁的清單裡，圖用「標準」的姿勢圖；加進來就是普通的動作，照名稱有「標準」。
// 沒有照片也沒有影片的動作：課表、清單、訓練畫面放姿勢圖，動作頁先開「標準」。相機打不開的時候，提示、兩個開關、圖互相不蓋到。
// 加進課表、新增紀錄可以一次勾好幾個（M1–M3、Q5）；換動作還是一次一個。
// 只開本機的網頁（沒有登入、沒有後端、沒有鏡頭）；課表是編的；瀏覽器是靜音的無頭 Chrome。
//   node test/web/find_move.js      DEPLOY_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js'); const { prepare, outDir } = require('./lib/site.js');
const { DEPLOY_DIR } = prepare(); const OUT = outDir('find_move');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !ok ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b), bare = n => n.replace(/（.*）$/, '');   // bare：拿掉名稱後面括號裡打的叫法
const PLAN = { zh: '家裡練\n伏地挺身 3x8\n鳥狗式 2x10\n奶奶抬腿 2x10', en: 'Home day\nPush up 3x8\nBird dog 2x10\nGrandma kick 2x10', ja: '家トレ\nプッシュアップ 3x8\nバードドッグ 2x10\nおばあちゃんキック 2x10' };
/* 網頁裡用的：打開的那份清單（名稱、下面那一行、是不是姿勢圖）、打字、一份三個動作的課表 */
const TOOLS = () => {
  window.__rows = () => [...__t.modal().querySelectorAll('.pick-it')].map(b => [b.querySelector('b').textContent, b.querySelector(':scope > span').textContent, !!b.querySelector('.thumb.pose svg'), !!b.querySelector('.thumb img')]);
  window.__as = (box, one, name) => [...box.querySelectorAll(one)].slice(0, 3).map(b => b.querySelector(name).textContent);
  window.__type = async q => { const s = __t.modal().querySelector('input[type=search]'); s.value = q; s.dispatchEvent(new Event('input', { bubbles: true })); await __t.frames(2); return __rows(); };
  window.__plan = async t => { const p = await commitPlanImport(validatePlan(textPlan(t).raw)); return p.id; };
  window.__stop = async () => { for (const l of [...S.logs.values()]) if (l.status !== 'done') { S.logs.delete(l.id); await DB.del('logs', l.id); } await __t.go('#/'); };
  /* 訓練畫面沒開相機的那個框：圖（姿勢圖看線條，照片看照片本身）、提示、兩個開關，有沒有互相蓋到、跑到框外 */
  window.__frame = () => {
    const q = s => document.querySelector('.tr ' + s), box = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom]; }, hit = (a, b) => a[0] < b[2] - 1 && b[0] < a[2] - 1 && a[1] < b[3] - 1 && b[1] < a[3] - 1;
    const all = bs => [0, 1, 2, 3].map(i => Math[i < 2 ? 'min' : 'max'](...bs.map(b => b[i])));
    const img = e => { const [l, t, r, b] = box(e), k = Math.min((r - l) / e.naturalWidth, (b - t) / e.naturalHeight), w = e.naturalWidth * k, h = e.naturalHeight * k; return [(l + r - w) / 2, (t + b - h) / 2, (l + r + w) / 2, (t + b + h) / 2]; };
    const svg = q('.rd-demo .pm svg'), imgs = [...document.querySelectorAll('.tr .rd-demo .pm-ill img')].filter(e => e.naturalWidth), off = q('.rs-pip.off'), st = box(q('.vp-stage'));
    const no = q('.rs-nocam'), m = { no: no && no.getClientRects().length ? no : null, sw: q('.sw-row'), dark: off && off.getClientRects().length ? off : null }, p = { pic: svg ? all([...svg.querySelectorAll('path, circle, ellipse')].map(box)) : imgs.length ? all(imgs.map(img)) : null };
    for (const k in m) if (m[k]) p[k] = box(m[k]);
    const ks = Object.keys(p).filter(k => p[k]), bad = ks.flatMap((a, i) => ks.slice(i + 1).filter(b => hit(p[a], p[b])).map(b => a + '+' + b)).concat(ks.filter(k => p[k][0] < st[0] - 1 || p[k][1] < st[1] - 1 || p[k][2] > st[2] + 1 || p[k][3] > st[3] + 1).map(k => k + ' out'));
    return { pic: !!p.pic, two: !!m.sw, high: p.pic ? Math.round(p.pic[3] - p.pic[1]) : 0, bad };
  };
};

async function chinese(url) {
  const P = await open(url + '/?lang=zh', 'find', { plans: 0 }); await P.ev(TOOLS);

  /* ---------- F 找得到 ---------- */
  let r = await P.ev(() => { const lib = catFree(), none = [], off = []; let n = 0;
    EXN.thesaurusRows().forEach((row, i) => { for (const w of [...row.zh, ...row.en, ...row.ja]) { n++; const f = found(lib, w, catNames); if (!f.length) none.push(w); else if (synAt(catNames(f[0])) !== i) off.push([w, f[0].zh]); } });
    return { n, none, off }; });
  check('F1 every name in the synonym table finds something, and the first one is that exercise', r.n >= 399 && eq(r.none, []) && eq(r.off, []), r);
  r = await P.ev(() => Object.fromEntries(['跪姿', '掌上壓', '平板支撐', '面拉', 'PUSH-UP', 'push up', 'pushups', '啞鈴 臥推', '臥推　啞鈴', 'ＯＨＰ', '找不到的名稱zz', '  '].map(q => [q, found(catFree(), q, catNames).map(c => c.zh)])));
  check('F2 capitals, spaces, hyphens and full-width letters do not matter; words can come in any order; nonsense finds nothing, an empty box lists everything',
    r['跪姿'][0] === '跪姿伏地挺身' && r['掌上壓'][0] === '伏地挺身' && r['掌上壓'].includes('上斜伏地挺身') && r['平板支撐'][0] === '棒式' && r['面拉'][0] === '臉拉' && ['PUSH-UP', 'push up', 'pushups'].every(q => r[q][0] === '伏地挺身')
      && r['啞鈴 臥推'].includes('上斜啞鈴臥推') && r['臥推　啞鈴'].includes('上斜啞鈴臥推') && r['ＯＨＰ'][0] === '肩推' && !r['找不到的名稱zz'].length && r['  '].length > 850, Object.entries(r).map(([k, v]) => [k, v.length, v.slice(0, 3)]));
  r = await P.ev(() => { const top = (q, k) => found(CAT.items.concat(COMMON), q, catNames).slice(0, 3).map(c => c[k]); return { ja: top('腕立て', 'ja'), jaAll: top('腕立て伏せ', 'ja'), en: top('push', 'en'), sq: top('squat', 'en'), zh: top('伏地', 'zh') }; });
  check('F2b a name in brackets counts as a name of its own (打「腕立て」: プッシュアップ（腕立て伏せ） before 壁腕立て伏せ), a remark in brackets does not push a variant up (Front Squat (Clean Grip), 伏地挺身（窄握與寬握）)',
    r.ja[0] === 'プッシュアップ（腕立て伏せ）' && r.jaAll[0] === 'プッシュアップ（腕立て伏せ）' && ![...r.en, ...r.sq, ...r.zh].some(n => /[（(]/.test(n)), r);
  r = await P.ev(() => ({ n: COMMON.length, bad: COMMON.filter(c => !c.pose || !c.key || [c.zh, c.en, c.ja].some(x => EXN.keyOf({ name: x }) !== c.key) || [...c.pm, ...c.sm].some(m => !CAT.muscle[m]) || !CAT.equipment[c.eq] || !CAT.level[c.lv] || !CAT.category[c.cat] || CAT.byId.has(c.id) || CAT.items.some(x => x.zh === c.zh || x.en === c.en)).map(c => c.zh),
    left: EXN.thesaurusRows().filter((row, i) => ![...COMMON, ...CAT.items].some(c => synAt(catNames(c)) === i)).map(row => row.zh[0]), ids: new Set(COMMON.map(c => c.id)).size }));
  check('F3 the common moves without a library photo: each has a drawing, a key in all three languages, known labels, its own id, and is not in the library; no row of the table is left without a move', r.n === 61 && r.ids === 61 && eq(r.bad, []) && eq(r.left, []), r);
  r = await P.ev(() => { const TEN = { 前蹲舉: ['槓鈴前蹲舉', 'Front Barbell Squat'], 臥推: ['中握槓鈴臥推', 'Barbell Bench Press - Medium Grip'], 肩推: ['站姿軍式肩推', 'Standing Military Press'], 滑輪下拉: ['寬握背闊肌下拉', 'Wide-Grip Lat Pulldown'], 俯身划船: ['俯身槓鈴划船', 'Bent Over Barbell Row'],
      橋式: ['橋式抬臀', 'Butt Lift (Bridge)'], 直腿硬舉: ['槓鈴直腿硬舉', 'Stiff-Legged Barbell Deadlift'], 窄臥推: ['窄握槓鈴臥推', 'Close-Grip Barbell Bench Press'], 三頭肌伸展: ['站姿啞鈴三頭肌伸展', 'Standing Dumbbell Triceps Extension'], 壺鈴抓舉: ['單手壺鈴抓舉', 'One-Arm Kettlebell Snatch'] };
    const bad = [], lib = catFree(); for (const n in TEN) { const mine = lib.filter(c => c.zh === n); if (mine.length !== 1 || mine[0].pose || !CAT.byId.has(mine[0].id) || lib.some(c => TEN[n].includes(c.zh) || TEN[n].includes(c.en))) bad.push([n, mine.length]); for (const w of [n, ...TEN[n]]) if ((found(lib, w, catNames)[0] || {}).zh !== n) bad.push([w, (found(lib, w, catNames)[0] || {}).zh]); }
    const seen = {}; for (const c of lib) for (const k of ['zh', 'en', 'ja']) (seen[k + ' ' + EXN.normName(c[k])] ||= []).push(c.id);
    return { bad, same: Object.entries(seen).filter(([, v]) => v.length > 1) }; });
  check('F4 the ten library moves with long names go by the common name, once each, with their photos; the long name still finds them; no two entries share a name in any language', eq(r.bad, []) && eq(r.same, []), r);

  /* ---------- W 換動作 ---------- */
  const id = await P.ev(t => __plan(t), PLAN.zh);
  r = await P.ev(async id => { await __t.go(`#/plan/${id}/edit`); [...document.querySelectorAll('#main button')].find(x => x.textContent.trim() === '換動作').click(); await __t.until(() => __t.modal()); await __t.frames(2);
    const first = __rows().slice(0, 4), typed = await __type('跪姿'); __t.modal().querySelector('.pick-it').click(); await __t.until(() => !__t.modal()); await __t.idle(200);
    const ex = [...S.exercises.values()].find(e => e.name === '跪姿伏地挺身');
    openExercisePicker(() => {}, {}); await __t.until(() => __t.modal()); const again = (await __type('跪姿伏地挺身')).filter(x => x[0] === '跪姿伏地挺身'); __t.modal().querySelector('.modal-x').click();
    return { first, typed: typed.slice(0, 3), page: document.querySelector('#main').textContent.includes('跪姿伏地挺身'), ex: ex && [ex.id, ex.bodyParts, ex.equipment, ex.catalogId, !!stdOf(ex)], again }; }, id);
  check('W1 swapping 伏地挺身: the wall and the knee versions come first, each with a drawing', eq(r.first.slice(0, 2), [['扶牆伏地挺身', '動作庫・Wall Push-Up', true, false], ['跪姿伏地挺身', '動作庫・Knee Push-Up', true, false]]), r.first);
  check('W2 typing 跪姿 finds 跪姿伏地挺身 first; picking it puts it in the plan as an ordinary exercise with its body part and 標準; it is then listed once, as mine', r.typed[0][0] === '跪姿伏地挺身' && r.page && eq(r.ex, ['knee-push-up', ['胸部'], '', '', true]) && eq(r.again, [['跪姿伏地挺身', '我的動作', true, false]]), r);
  r = await P.ev(async () => { const out = {}; const like = async n => { const e = { id: 'x-' + n, name: n, bodyParts: [], equipment: '', description: '', cues: [], primaryVideoId: null, createdAt: nowISO() }; S.exercises.set(e.id, e); openExercisePicker(() => {}, { inPlan: new Set([e.id]), like: e.id }); await __t.until(() => __t.modal()); await __t.frames(2); const a = __rows().slice(0, 5).map(x => x[0]); __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); S.exercises.delete(e.id); return a; };
    for (const n of ['平板支撐', '掌上壓']) out[n] = await like(n); return out; });
  check('W3 a plan that uses another name (平板支撐, 掌上壓) still gets the similar moves first', r['平板支撐'].some(n => /棒式/.test(n)) && r['掌上壓'].filter(n => /伏地挺身/.test(n)).length >= 4, r);

  /* ---------- L 加動作、改名稱、動作頁、挑照片 ---------- */
  r = await P.ev(async () => { const mine = [...S.exercises.values()].filter(e => !e.follow).length; openExercisePicker(() => {}, {}); await __t.until(() => __t.modal()); await __t.frames(2); const rows = __rows(); __t.modal().querySelector('.modal-x').click(); return { mine, rows: rows.slice(0, mine + 12).map(x => x[0] + (x[1].startsWith('我的動作') ? '＊' : '')) }; });
  check('L1 adding without typing: mine first, then the common moves (squat, front squat, …), not 四分之三仰臥起坐', r.rows.slice(0, r.mine).every(n => n.endsWith('＊')) && r.rows[r.mine] === '槓鈴深蹲' && r.rows.includes('坐到站') && !r.rows.includes('四分之三仰臥起坐'), r);
  r = await P.ev(async () => { await __t.go('#/library'); await __t.until(() => document.querySelector('.lib-tools')); const s = document.querySelector('.lib-tools input'), names = () => [...document.querySelectorAll('.ex-card h3')].map(x => x.textContent), type = async q => { s.value = q; s.dispatchEvent(new Event('input', { bubbles: true })); await __t.frames(2); return names(); };
    const out = { mine: [...S.exercises.values()].filter(e => !e.follow).length, all: names(), plank: await type('平板支撐'), push: await type('掌上壓'), jack: await type('開合跳') }; out.pose = !!document.querySelector('.ex-card .thumb.pose svg'); out.href = document.querySelector('.ex-card').getAttribute('href'); await type(''); return out; });
  check('L2 the exercise page finds other names too, mine first; common moves come before the rest', r.plank[0] === '棒式（平板支撐）' && eq(r.push.slice(0, 2).map(bare).sort(), ['伏地挺身', '跪姿伏地挺身'].sort()) && r.jack[0] === '開合跳' && r.pose && r.href === '#/catalog/jumping-jack' && r.all[r.mine] === '槓鈴深蹲', r);
  r = await P.ev(async () => { await __t.go('#/catalog/jumping-jack'); const m = document.querySelector('#main'), out = { h1: m.querySelector('h1').textContent, svg: !!m.querySelector('.exf-pose svg'), img: m.querySelectorAll('img').length, code: /動作庫代號/.test(m.textContent), teach: /教學重點/.test(m.textContent) };
    await __t.click('加進我的動作', m); await __t.until(() => /^#\/exercise\//.test(location.hash) && document.querySelector('#main .ex-tabs')); await __t.idle(200); out.hash = location.hash; out.on = document.querySelector('#main .rtab.on').textContent; out.draw = !!document.querySelector('#exp-std svg'); await __t.go('#/catalog/jumping-jack'); out.back = document.querySelector('#main .note-box a').getAttribute('href'); return out; });
  check('L3 its page in the library shows the drawing and what to watch, no photos and no library code; adding it opens 標準 (there is no 示範 yet); the library page then links to it', r.h1 === '開合跳' && r.svg && !r.img && !r.code && r.teach && r.hash === '#/exercise/jumping-jack' && r.on === '標準' && r.draw && r.back === '#/exercise/jumping-jack', r);
  // 沒有照片的動作：畫出來的示意圖（開始、做到底）放在照片的位置；撐著不動的只有一張
  r = await P.ev(async () => { await __t.go('#/catalog/jumping-jack'); const cat = document.querySelectorAll('#main .still2 .exf-pose svg').length; exTabOf.clear(); await __t.go('#/exercise/jumping-jack'); await __t.until(() => document.querySelector('#ext-demo')); document.querySelector('#ext-demo').click(); await __t.frames(2);
    const tb = () => [...document.querySelectorAll('#exp-demo .exd-tb.still')], big = () => document.querySelector('#exp-demo .exf-still svg').innerHTML, a = big(), on0 = tb().map(b => b.getAttribute('aria-pressed')), hgt = Math.round(tb()[0].getBoundingClientRect().height); tb()[1].click(); await __t.frames(2);
    const out = { cat, n: tb().length, on0, on1: tb().map(b => b.getAttribute('aria-pressed')), changed: big() !== a, hgt, empty: !!document.querySelector('#exp-demo .exf-empty'), hold: poseStills(STD.LADDER.moves['wall-sit'] ? { id: 'wall-sit' } : { id: 'plank' }, null).length, over: document.documentElement.scrollWidth - innerWidth }; exTabOf.clear(); return out; });
  check('L3b a move with no photo shows two drawn pictures (start, end) where the photos go: side by side in the library, a frame with two thumbnails on its own page; a held move has one', r.cat === 2 && r.n === 2 && eq(r.on0, ['true', 'false']) && eq(r.on1, ['false', 'true']) && r.changed && r.hgt >= 44 && !r.empty && r.hold === 1 && r.over <= 0, r);
  r = await P.ev(async () => { const ex = [...S.exercises.values()].find(e => e.name === '奶奶抬腿'); openCatalogPicker(ex, () => {}); await __t.until(() => __t.modal()); const a = await __type('平板支撐'), b = await __type('跪姿伏地挺身'); __t.modal().querySelector('.modal-x').click(); return { a: a.map(x => x[0]), b, demo: (exTabOf.clear(), await __t.go('#/exercise/' + ex.id), document.querySelector('#main .rtab.on').textContent) }; });
  check('L4 choosing a photo: other names work, and only moves that have photos are listed; an exercise with neither photo nor standard still opens 示範', r.a[0] === '棒式（平板支撐）' && !r.b.length && r.demo === '示範', r);

  r = await P.ev(() => ({ chair: found(catFree(), 'chair squat', catNames).slice(0, 2).map(c => c.zh), press: found(catFree(), '坐姿啞鈴肩推', catNames).slice(0, 2).map(c => c.zh) }));
  check('L5 "chair squat" is 坐到站 first (the library\'s Chair Squat is a machine); of two moves in one row, the one with exactly that name is first', eq(r, { chair: ['坐到站', '椅式深蹲'], press: ['坐姿啞鈴肩推', '啞鈴肩推'] }), r);

  /* ---------- A 打的叫法接在名稱後面 ---------- */
  r = await P.ev(async () => { const out = {}, shut = async () => { __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); }, ask = async qs => { await __t.until(() => __t.modal()); for (const q of qs) { await __type(q); (out[q] ||= []).push(__as(__t.modal(), '.pick-it', 'b')); } await shut(); };
    openExercisePicker(() => {}, {}); await ask(['臀橋', '橋式', 'hip bridge', 'OHP', '掌上壓']);
    openCatalogPicker([...S.exercises.values()][0], () => {}); await ask(['臀橋']);
    await __t.go('#/library'); await __t.until(() => document.querySelector('.lib-tools')); const s = document.querySelector('.lib-tools input'); for (const q of ['臀橋', '掌上壓', '橋式', '']) { s.value = q; s.dispatchEvent(new Event('input', { bubbles: true })); await __t.frames(2); (out[q] ||= []).push(__as(document, '.ex-card', 'h3')); }
    return out; });
  check('A1 adding: typing 臀橋 (or hip bridge) shows 橋式 first with the typed name right after it, in the name itself; nothing extra when the name on screen already has the word', eq(r['臀橋'][0].slice(0, 2), ['橋式（臀橋）', '槓鈴橋式']) && eq(r['hip bridge'][0].slice(0, 2), ['橋式（hip bridge）', '抗力球橋式']) && r['橋式'][0].every(x => !/（/.test(x)) && r.OHP[0][0] === '肩推（ohp）', r);
  check('A2 the same on my own exercises, when choosing a photo, and on the exercise page', r['掌上壓'][0][0] === '伏地挺身（掌上壓）' && r['臀橋'][1][0] === '橋式（臀橋）' && r['臀橋'][2][0] === '橋式（臀橋）' && r['掌上壓'][1][0] === '伏地挺身（掌上壓）' && r['橋式'][1].every(x => !/（/.test(x)) && r[''][0].every(x => !/（/.test(x)), r);

  /* ---------- M 一次加好幾個動作（課表編輯的「加入動作」；新增紀錄用的是同一份清單） ---------- */
  const mid = await P.ev(async () => { const p = await commitPlanImport(validatePlan(textPlan('一次加\n扶牆伏地挺身 3x8').raw)); await __t.go(`#/plan/${p.id}/edit`); document.querySelector('[data-add]').click(); await __t.until(() => __t.modal()); await __t.frames(2);
    window.__many = () => { const m = __t.modal(), b = [...m.querySelectorAll('.pick-it')], ok = m.querySelector('.modal-foot .btn-primary'), w = [...m.querySelectorAll('.modal-foot .btn')].map(x => Math.round(x.getBoundingClientRect().width));
      return { title: m.querySelector('h2').textContent, names: b.slice(0, 6).map(x => x.querySelector('b').textContent), on: b.filter(x => x.getAttribute('aria-checked') === 'true').map(x => x.querySelector('b').textContent), box: b.every(x => x.getAttribute('role') === 'checkbox'), ok: [ok.textContent, !ok.disabled], w, q: m.querySelector('input[type=search]').value }; };
    window.__pickRow = async n => { [...__t.modal().querySelectorAll('.pick-it')].find(b => b.querySelector('b').textContent === n).click(); await __t.frames(2); };
    return p.id; });
  r = await P.ev(async () => { const a = __many(), [x, y] = a.names.slice(-2); await __pickRow(x); await __pickRow(y); const b = __many(); await __pickRow(x); const c = __many(); await __pickRow(y); return { a, b, c, d: __many(), x, y }; });
  check('M1 "＋ 加入動作" opens one list to tick several exercises: nothing ticked, the button is off; ticking rows of the list keeps the window and the order, the button counts them; ticking again takes one off',
    r.a.title === '加入動作' && r.a.box && !r.a.on.length && eq(r.a.ok, ['都選好了', false]) && r.a.w[0] === r.a.w[1] && eq(r.b.on, [r.x, r.y]) && eq(r.b.names, r.a.names) && eq(r.b.ok, ['都選好了（2 個）', true]) && eq(r.c.on, [r.y]) && eq(r.c.ok, ['都選好了（1 個）', true]) && eq(r.d.ok, ['都選好了', false]), r);
  r = await P.ev(async () => { const n = S.exercises.size; await __type('徒手深蹲'); await __pickRow('徒手深蹲'); const a = __many(); await __type('棒式'); await __pickRow('棒式'); const b = __many(); await __type('壺鈴抓舉'); await __pickRow('壺鈴抓舉'); await __pickRow('壺鈴抓舉');
    await __type('阿嬤的毛巾操'); await __t.click('新增自己的動作', __t.modal()); await __t.until(() => document.querySelectorAll('#modal-root .modal').length === 2); const nm = [...__t.modal().querySelectorAll('input')].find(i => i.value === '阿嬤的毛巾操'); await __t.click('儲存', __t.modal()); await __t.until(() => document.querySelectorAll('#modal-root .modal').length === 1); await __t.frames(2);
    return { a, b, c: __many(), filled: !!nm, early: S.exercises.size - n }; });
  check('M2 ticking something found by typing clears the box for the next name and puts the ticked ones on top, in the order they were ticked; "新增自己的動作" takes the typed name and comes back with the new one ticked; library exercises are not added to mine yet',
    r.a.q === '' && r.a.names[0] === '徒手深蹲' && eq(r.b.names.slice(0, 2), ['徒手深蹲', '棒式']) && r.filled && eq(r.c.names.slice(0, 3), ['徒手深蹲', '棒式', '阿嬤的毛巾操']) && eq(r.c.on, ['徒手深蹲', '棒式', '阿嬤的毛巾操']) && eq(r.c.ok, ['都選好了（3 個）', true]) && r.early === 1, r);
  r = await P.ev(async id => { await __t.click('都選好了（3 個）', __t.modal()); await __t.until(() => !__t.modal()); await __t.idle(200); const it = S.plans.get(id).sessions[0].items;
    const o = { items: it.map(i => [exName(i.exerciseId), i.sets, i.reps, i.durationSec]), rows: document.querySelectorAll('#main .item-row').length, toast: __t.lastToast(), no: [...S.exercises.values()].some(e => e.name === '壺鈴抓舉') }; await deletePlans([id]); await __t.go('#/plans'); return o; }, mid);
  check('M3 the button adds them all, after what is there, with the usual 2 sets of 10 (seconds for a hold); the one ticked and taken off again is not added to mine', eq(r.items, [['扶牆伏地挺身', 3, 8, null], ['徒手深蹲', 2, 10, null], ['棒式', 2, null, 30], ['阿嬤的毛巾操', 2, 10, null]]) && r.rows === 4 && r.toast === '已把 3 個動作加進課表' && !r.no, r);

  /* ---------- P 課表、訓練畫面 ---------- */
  r = await P.ev(async id => { await __t.go('#/plan/' + id); return [...document.querySelectorAll('#main .item-row')].map(x => [!!x.querySelector('.thumb.pose svg'), !!x.querySelector('.thumb img'), x.querySelector('.thumb').textContent]); }, id);
  check('P1 in the plan, a move without a photo shows its drawing; one the app does not know still says 還沒有影片', eq(r, [[true, false, ''], [true, false, ''], [false, false, '還沒有影片']]), r);
  for (const [w, h] of [[390, 844], [1280, 800]]) {
    await P.size(w, h);
    r = await P.ev(async id => { startSession(S.plans.get(id), S.plans.get(id).sessions[0]); await __t.until(() => document.querySelector('.tr .rs-nocam'), 9000); await __t.idle(300);
      return { ...__frame(), scroll: document.documentElement.scrollHeight - innerHeight }; }, id);
    check(`P2 ${w}: no camera: the frame shows the moving figure; the crossed-out camera in the corner and the two switches do not cover it or each other; no scrolling`, r.pic && r.two && !r.bad.length && r.scroll <= 0, r);
    await P.shot(path.join(OUT, `nocam-${w}.png`));
    await P.ev(() => __stop());
  }
  check('Z1 no errors on the page', !P.errs.length, P.errs);
  await P.close();
}

/* 三種寬度、三種語言：換動作的視窗、動作頁、動作庫裡的一個動作，不會往旁邊擠出去，名稱是那個語言的 */
async function wide(url, lang) {
  const P = await open(url + '/?lang=' + lang, 'find-' + lang, { plans: 0 }); await P.ev(TOOLS);
  const id = await P.ev(t => __plan(t), PLAN[lang]), bad = [], cover = []; let names = null;
  for (const [w, h] of [[390, 844], [1280, 800], [1728, 1000]]) {
    await P.size(w, h);
    const r = await P.ev(async id => { const out = {}, over = e => e.scrollWidth - e.clientWidth; const like = S.plans.get(id).sessions[0].items[0].exerciseId;
      openExercisePicker(() => {}, { inPlan: new Set([like]), like }); await __t.until(() => __t.modal()); await __t.frames(2); const m = __t.modal(); out.modal = over(m); out.cut = [...m.querySelectorAll('.pick-it')].slice(0, 12).filter(b => b.getBoundingClientRect().right > m.getBoundingClientRect().right + 1).length; out.rows = __rows().slice(0, 2).map(x => x[0]); m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal());
      for (const p of ['#/library', '#/catalog/knee-push-up', '#/plan/' + id]) { await __t.go(p); await __t.frames(2); out[p.slice(0, 9)] = over(document.documentElement); }
      return out; }, id);
    const frames = await P.ev(async id => { const p = S.plans.get(id), out = []; for (const it of p.sessions[0].items.slice(0, 2)) { startSession(p, { ...p.sessions[0], items: [it] }); await __t.until(() => document.querySelector('.tr .rs-nocam'), 9000); await __t.idle(200); out.push(__frame()); await __stop(); } return out; }, id);
    if (frames.some(f => !f.pic || f.bad.length || f.high < (w < 700 ? 35 : 90)) || frames[0].two === frames[1].two) cover.push([w, frames]);
    names = r.rows; const { rows, ...n } = r; if (Object.values(n).some(v => v > 1)) bad.push([w, n]);
  }
  check(`Q1 ${lang}: nothing sticks out at 390, 1280 and 1728`, !bad.length, bad);
  check(`Q4 ${lang}: no camera, at all three widths, with the two switches (push-up; the photo in Chinese) and without them (bird dog): the crossed-out camera in the corner and the switches never cover the picture`, !cover.length, cover);
  check(`Q2 ${lang}: the two easier push-ups lead the list under their ${lang} names`, eq(names, { zh: ['扶牆伏地挺身', '跪姿伏地挺身'], en: ['Wall Push-Up', 'Knee Push-Up'], ja: ['壁腕立て伏せ', '膝つき腕立て伏せ'] }[lang]), names);
  const foot = [];
  for (const [w, h] of [[390, 664], [390, 844], [1280, 800]]) { await P.size(w, h);
    const r = await P.ev(async () => { openExercisePicker(() => {}, { many: true }); await __t.until(() => __t.modal()); await __t.frames(2); const m = __t.modal(); for (const b of [...m.querySelectorAll('.pick-it')].slice(0, 2)) b.click(); await __t.frames(2);
      const bs = [...m.querySelectorAll('.modal-foot .btn')], R = bs.map(b => b.getBoundingClientRect()), body = m.querySelector('.modal-body'), ck = m.querySelector('.pick-it .pick-ck').getBoundingClientRect(), it = m.querySelector('.pick-it').getBoundingClientRect();
      const o = { cut: bs.some(b => b.scrollWidth > b.clientWidth + 1), same: Math.abs(R[0].width - R[1].width) <= 1 && Math.abs(R[0].top - R[1].top) <= 1, scroll: body.scrollHeight - body.clientHeight, ck: ck.right <= it.right && ck.left > it.left && ck.width > 20, over: m.scrollWidth - m.clientWidth }; m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); return o; });
    if (r.cut || !r.same || r.scroll > 1 || !r.ck || r.over > 1) foot.push([w, h, r]); }
  check(`Q5 ${lang}: ticking several exercises: the two buttons have the same width and nothing cut off, the tick is inside its row, only the list scrolls (390×664, 390×844, 1280×800)`, !foot.length, foot);
  const std = await P.ev(async () => { const bad = [], all = catFree().filter(c => synAt(catNames(c)) >= 0); for (const c of all) { const e = await adoptCatalog(c); if (!poseOf(e) || !poseOf(e).keys.includes(SYN_ROWS[synAt(catNames(c))].key)) bad.push(e.name); S.exercises.delete(e.id); await DB.del('exercises', e.id); } return { n: all.length, bad }; });
  check(`Q3 ${lang}: every common move added from the lists has its 標準, also when the library uses another name (Pushups, 坐姿滑輪划船)`, std.n >= 60 && !std.bad.length, std);
  check(`Z1 ${lang}: no errors on the page`, !P.errs.length, P.errs);
  await P.close();
}
serve(DEPLOY_DIR).then(({ url }) => Promise.all([chinese(url), ...['zh', 'en', 'ja'].map(l => wide(url, l))])).then(() => { console.log(`\n${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0); }).catch(e => { console.error('ERR', e); process.exit(2); });

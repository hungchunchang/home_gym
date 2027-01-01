// 換個難度（12-31）：動作頁「示範」「標準」下面、動作庫的動作下面，列出簡單一點、難一點可以換成哪個動作、差在哪、出處（沒有研究的寫「教練經驗」）。
// 點了到那個動作：我的動作裡有的直接到那一頁，沒有的到動作庫那一頁。使用者自己取的名稱也認得，個人最佳不會因此算在一起。
// 只有圖的五個動作（跪姿、前後腳站的帕洛夫推，站姿划船、單腳蹲）：示範放圖，加進來就有做法。
// 只開本機的網頁（沒有登入、沒有後端）；瀏覽器是靜音的無頭 Chrome。
//   node test/web/ladder.js      DEPLOY_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js'); const { prepare, outDir } = require('./lib/site.js');
const { DEPLOY_DIR } = prepare(); const OUT = outDir('ladder');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !ok ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const TOOLS = () => {
  window.__ld = () => { const c = document.querySelector('.ld'); return !c || !c.getClientRects().length ? null : Object.fromEntries([...c.querySelectorAll('[data-k]')].map(k => [k.dataset.k, [...k.querySelectorAll('.ld-r')].map(r => [r.dataset.move, r.querySelector('.ld-n').textContent, r.querySelector('.chip').textContent, r.querySelector('.ld-m').lastElementChild.textContent, r.querySelector('.ld-n').getAttribute('href')])])); };
  window.__mk = async (id, name, more = {}) => { const e = { id, name, bodyParts: [], description: '', cues: [], catalogId: '', createdAt: nowISO(), ...more }; S.exercises.set(id, e); await persist('exercises', e); return e; };
};
async function logic(url) {
  const P = await open(url + '/?lang=zh', 'ladder', { plans: 0 }); await P.ev(TOOLS);
  let r = await P.ev(async () => {
    await __mk('pu', '伏地挺身'); await __mk('kp', '膝蓋著地伏地挺身'); await __t.go('#/exercise/pu');
    const demo = __ld(), a = document.querySelector('.ld .src-s a'), out = { demo, link: [a.href, a.target] };
    const at = (x, y) => document.elementFromPoint(x, y), R = document.querySelector('.ld-r'); R.scrollIntoView({ block: 'center' }); const b = R.getBoundingClientRect(), s = R.querySelector('.src-s a').getBoundingClientRect();
    out.hit = [at(b.left + 10, b.top + 20).className, at(b.right - 8, b.top + b.height / 2).className, at(s.left + 5, s.top + s.height / 2).tagName + at(s.left + 5, s.top + s.height / 2).className];
    for (const k of ['std', 'notes', 'rec']) { document.querySelector('#ext-' + k).click(); await __t.frames(2); out[k] = !!__ld(); }
    document.querySelector('#ext-demo').click(); [...document.querySelectorAll('.ld-n')].find(x => x.textContent === '上斜伏地挺身').click(); await __t.until(() => location.hash === '#/catalog/Incline_Push-Up' && __ld() && __ld().hard[0][0] === 'push-up'); out.cat = __ld();
    return out; });
  check('L1 push-up: the easier and harder moves, why, and the source; a move I already have keeps my name and goes to its page, the others go to the library', eq(r.demo, {
    easy: [['incline-push-up', '上斜伏地挺身', '重量較輕', 'Ebben 2011', '#/catalog/Incline_Push-Up'], ['knee-push-up', '膝蓋著地伏地挺身', '重量較輕', 'Ebben 2011San Juan 2015', '#/exercise/kp']],
    hard: [['feet-up-push-up', '腳墊高伏地挺身', '重量較重', 'Ebben 2011', '#/catalog/Push-Ups_With_Feet_Elevated']] }), r.demo);
  check('L2 the whole row opens the move, only the source opens the paper in a new tab', eq(r.hit, ['ld-n', 'ld-n', 'A']) && /^https:/.test(r.link[0]) && r.link[1] === '_blank', r);
  check('L3 the card is under 示範 and 標準, not under 我的筆記 and 紀錄; a library move has it too; a step inferred from a study shows only the source, with no reading-status tag', r.std && !r.notes && !r.rec && r.cat.hard[0][0] === 'push-up' && r.cat.easy[0][3] === 'Ebben 2011', r);
  r = await P.ev(async () => {
    const who = {}, names = ['單膝跪姿帕洛夫轉體', '站姿啞鈴肩推', '屈體划船', '深蹲 max', '單腳蹲', '帕洛夫推', '相撲硬舉', '臥推'];
    for (const n of names) who[n] = (ladderOf({ id: 'x', name: n }) || {}).id || null;
    who.own = (ladderOf({ id: 'x', name: '站姿啞鈴肩推', key: 'ex_d269b5ca26' }) || {}).id; who.photo = (ladderOf({ id: 'x', name: '我的墊高推', catalogId: 'Push-Ups_With_Feet_Elevated' }) || {}).id;
    who.follow = ladderOf({ id: 'x', name: '深蹲', follow: true });
    return { who, apart: EXN.keyOf({ name: '單膝跪姿帕洛夫轉體' }), dead: [...LADDER.values()].filter(m => !m.cat).map(m => m.id), why: STD.LADDER.steps.filter(s => !LAD_WHY[s.why]).length }; });
  check('L4 my own names, my own key, "max" at the end and a library photo all find the move; other moves have no card; best records are not merged by it', eq(r.who, { 單膝跪姿帕洛夫轉體: 'pallof-half', 站姿啞鈴肩推: 'standing-dumbbell-press', 屈體划船: 'bent-over-row', '深蹲 max': 'squat', 單腳蹲: 'single-leg-squat', 帕洛夫推: 'pallof', 相撲硬舉: null, 臥推: null, own: 'standing-dumbbell-press', photo: 'feet-up-push-up', follow: null }) && r.apart === null && !r.dead.length && !r.why, r);
  r = await P.ev(async () => {
    await __t.go('#/catalog/half-kneeling-pallof-press'); const cat = __ld(), pic = !!document.querySelector('.exf-pose svg'); [...document.querySelectorAll('#main .btn')].find(b => b.textContent === $t('加進我的動作')).click();
    await __t.until(() => /^#\/exercise\//.test(location.hash) && document.querySelector('.ex-how')); await __t.frames(2);
    return { cat, pic, tabs: [...document.querySelectorAll('.ex-tabs .rtab')].length, on: document.querySelector('.rtab.on').id, pose: !!document.querySelector('#exp-demo .exf-pose svg'), cues: document.querySelectorAll('.ex-how ol li').length, add: !!document.querySelector('.ex-under .btn') }; });
  check('L5 half-kneeling Pallof press: standing and tall-kneeling are the easier ones, by coach experience; added, it shows its drawing and how to do it, and has no 標準', r.cat.easy.map(x => x[0]).sort().join() === 'pallof,pallof-tall' && r.cat.easy.every(x => x[3] === '教練經驗') && !r.cat.hard && r.pic && r.tabs === 3 && r.on === 'ext-demo' && r.pose && r.cues === 3 && r.add, r);
  check('L6 no errors on the page', !P.errs.length, P.errs);
  await P.close();
}
async function wide(url, lang) {
  const P = await open(url + '/?lang=' + lang, 'ladder-' + lang, { plans: 0 }); await P.ev(TOOLS); const bad = [];
  for (const [w, h] of [[390, 844], [1280, 800], [1728, 1000]]) { await P.size(w, h);
    const r = await P.ev(async () => { const out = [];
      for (const m of LADDER.values()) { if (STD.LADDER.moves[m.id].alone) continue; await __t.go('#/catalog/' + m.cat.id); const c = document.querySelector('.ld'); if (!c) { out.push([m.id, 'no card']); continue; }
        const B = c.getBoundingClientRect(), cut = [...c.querySelectorAll('.ld-r, .ld-n, .ld-m > *, .ld-r > svg, .ld-r .thumb > svg')   /* 只量最外面那個 svg：裡面那層量到的是畫的東西（牆畫到圖外面、被框切掉的部分也算進去），不是看得到的範圍 */].filter(e => { const b = e.getBoundingClientRect(); return b.right > B.right + 1 || b.left < B.left - 1; }).length, cols = c.querySelectorAll('[data-k]').length;
        if (cut || document.documentElement.scrollWidth > innerWidth || (LANG !== 'zh' && /[\u4e00-\u9fff]/.test(LANG === 'en' ? c.textContent : ''))) out.push([m.id, cut, cols]); }
      return out; });
    if (r.length) bad.push([w, r]);
    for (const id of ['half-kneeling-pallof-press', 'Split_Squats']) { await P.ev(i => __t.go('#/catalog/' + i), id); await P.shot(path.join(OUT, `${id}-${lang}-${w}.png`)); }
  }
  check(`W ${lang}: all ${lang} cards fit at 390, 1280 and 1728`, !bad.length, bad);
  check(`Z ${lang}: no errors on the page`, !P.errs.length, P.errs);
  await P.close();
}
serve(DEPLOY_DIR).then(({ url }) => Promise.all([logic(url), ...['zh', 'en', 'ja'].map(l => wide(url, l))])).then(() => { console.log(`\n${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0); }).catch(e => { console.error(e); process.exit(1); });

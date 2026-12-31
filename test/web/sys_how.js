// 系統講解：動作頁「怎麼做」放系統的做法（每個人都一樣），自己或教練寫的收在「我的補充」。
// 對得到動作庫的用動作庫的；動作庫沒有的用補寫的（講解/extra.json）；都沒有的照舊顯示自己寫的。
// 自己那一份裡某一次的成績不顯示；教練指派的課表不換掉學生已經有的說明。三種寬度、中英日。
//   node test/web/sys_how.js      OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('sys_how');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PAGE = path.join(SITE_DIR, '運動筆記.html');
const card = async (p, ex) => p.ev(async ex => {
  S.exercises.set(ex.id, { bodyParts: [], equipment: '', description: '', cues: [], videos: [], ...ex });
  await __t.go('#/'); await __t.go('#/exercise/' + ex.id); await __t.frames(3);
  const tab = document.querySelector('#ext-demo'); if (tab) tab.click();   // 有動作標準、沒有示範的動作會先開在「標準」
  document.querySelectorAll('.toast').forEach(t => t.remove()); await __t.frames(2);
  const c = document.querySelector('.ex-how'), own = c.querySelector('.ex-own');
  return { heads: [...c.querySelectorAll('h2')].map(x => x.textContent), sys: [...c.querySelectorAll('.ex-sys li')].map(x => x.textContent), lang: (c.querySelector('.ex-sys') || { lang: '' }).lang,
    own: own ? own.textContent : null, text: c.textContent, wide: document.documentElement.scrollWidth > innerWidth + 1 };
}, ex);
(async () => {
  const errs = [];
  for (const [w, hgt] of [[1728, 1000], [1280, 800], [390, 844]]) {
    const p = await open(PAGE, 'sh' + w, { w, h: hgt });
    const a = await card(p, { id: 'sumo-x', name: '相撲硬舉', description: '採用寬站距相撲站姿。此筆紀錄為 easy max 190 kg。', cues: ['膝蓋順著腳尖方向打開'], equipment: '8 公斤重物' });
    if (w === 1728) {
      check('H1 a name the catalog has: the system steps are shown', a.sys.length === 4 && a.sys[0].includes('槓鈴'), a.sys);
      check('H2 own text sits under 我的補充, without the result of one workout', eq(a.heads, ['怎麼做', '我的補充']) && a.own.includes('採用寬站距相撲站姿') && a.own.includes('膝蓋順著腳尖') && !a.text.includes('190'), a);
      check('H3 own equipment is kept', a.text.includes('8 公斤重物'));
      const b = await card(p, { id: 'sts-x', name: '負重椅上坐站' });
      check('H4 a name only the written explanations have: its three steps', b.sys.length === 3 && b.sys[0].includes('椅子') && b.lang === '', b.sys);
      const c = await card(p, { id: 'inc-x', name: '上斜啞鈴胸推' });
      check('H5 a written entry that points at the catalog uses the catalog steps', c.sys.length >= 2 && c.sys.join('').includes('啞鈴'), c.sys);
      const d = await card(p, { id: 'mix-x', name: '臥推、抓舉硬舉與抓舉RDL', description: '依序進行臥推、抓舉式硬舉。' });
      check('H6 a name nothing matches: own text under 怎麼做 as before', d.sys.length === 0 && eq(d.heads, ['怎麼做']) && d.text.includes('依序進行臥推'), d);
      const k = await p.ev(async () => {
        S.exercises.set('keep-x', { id: 'keep-x', name: '側蹲', bodyParts: [], description: '我的寫法', cues: [], equipment: '', videos: [] });
        const plan = { schema: 'workout-plan/v1', title: '測試', exercises: [{ id: 'keep-x', name: '側蹲', description: '教練的寫法', cues: ['教練的要點'], equipment: '椅子' }], sessions: [{ title: 'A', items: [{ exerciseId: 'keep-x', sets: 1, reps: 5 }] }] };
        const v = validatePlan(plan); await commitPlanImport(v, { overwriteDefs: true, keepHow: true });
        const e = S.exercises.get('keep-x'); return { errors: v.errors, d: e.description, c: e.cues, q: e.equipment };
      });
      check('H7 an assigned plan keeps the description the student has and fills what is empty', eq(k.errors, []) && k.d === '我的寫法' && eq(k.c, ['教練的要點']) && k.q === '椅子', k);
      await card(p, { id: 'sumo-x', name: '相撲硬舉', description: '採用寬站距相撲站姿。', cues: ['膝蓋順著腳尖方向打開'] });
      const L = await p.ev(async () => {
        await __t.go('#/library'); await __t.frames(3);
        const sel = document.querySelector('#main .lib-tools select'), opts = [...sel.options].map(o => o.textContent.replace(/ \d+$/, ''));
        sel.value = 'own'; sel.dispatchEvent(new Event('change')); await __t.frames(3);
        const cards = [...document.querySelectorAll('#main .ex-card')].map(c => [c.querySelector('h3').textContent, [...c.querySelectorAll('.chip.gray')].map(x => x.textContent).join()]);
        return { opts, tabs: document.querySelectorAll('#main .rtabs').length, cards, n: +sel.selectedOptions[0].textContent.match(/\d+$/)[0] };
      });
      check('H7b the list: 全部／做過／沒做過／有影片筆記／自訂 is a dropdown next to the other two; 自訂 lists my exercises without a system explanation, each marked 自訂',
        eq(L.opts, ['全部', '做過', '沒做過', '有影片筆記', '自訂']) && L.tabs === 0 && L.n === L.cards.length && L.cards.some(c => c[0] === '臥推、抓舉硬舉與抓舉RDL') && L.cards.every(c => c[1] === '自訂') && !L.cards.some(c => c[0] === '相撲硬舉' || c[0] === '負重椅上坐站'), L);
    }
    check(`H8 ${w}: nothing sticks out sideways`, !a.wide);
    await p.ev(async () => { window.scrollTo(0, 0); await __t.frames(2); });
    await p.shot(path.join(OUT, `how-zh-${w}.png`));
    errs.push(...p.errs); await p.close();
  }
  for (const lang of ['en', 'ja']) for (const w of [1280, 390]) {
    const p = await open(PAGE + '?lang=' + lang, 'sh' + lang + w, { w, h: w < 500 ? 844 : 800 });
    const b = await card(p, { id: 'sts-x', name: '負重椅上坐站' });
    if (w === 1280) check(`H9 ${lang}: written steps in that language`, b.sys.length === 3 && (lang === 'en' ? /^Sit on the front half/.test(b.sys[0]) : b.sys[0].includes('椅子に浅く')), b.sys);
    const a = await card(p, { id: 'sumo-x', name: lang === 'en' ? 'Sumo Deadlift' : 'スモウデッドリフト', cues: ['x'] });
    if (w === 1280) check(`H10 ${lang}: catalog steps by the name in that language`, a.sys.length === 4 && a.heads.length === 2, a.heads);
    check(`H11 ${lang} ${w}: nothing sticks out sideways`, !a.wide && !b.wide);
    await p.shot(path.join(OUT, `how-${lang}-${w}.png`));
    errs.push(...p.errs); await p.close();
  }
  check('H12 no errors in the page', errs.length === 0, errs);
  console.log(`\n${pass} passed, ${fail} failed   截圖：${OUT}`);
  process.exit(fail ? 1 : 0);
  function eq(a, b) { return JSON.stringify(a) === JSON.stringify(b); }
})().catch(e => { console.error(e); process.exit(1); });

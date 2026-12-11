// 從 Iron Log 學的幾件事（D43）：
//   S 當天摘要：訓練計劃那一天標題旁邊練到的部位、下面三格（幾個動作、做完幾組／共幾組、總量／課表總量）；紀錄頁那一天多「・總量」
// 直接用瀏覽器打開 SITE_DIR 裡的 運動筆記.html（沒有雲端）；靜音的無頭 Chrome，資料只在暫時的瀏覽器設定檔裡。
//   node test/web/ironlog.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('ironlog');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

/* 假資料：推日（臥推 4×6@60、肩推 3×8@35、側平舉 3×15@6、三頭 3×12@20），兩天前做過一次，今天排推日 */
const SEED = async lang => {
  const N = { zh: ['推日', '槓鈴臥推', '站姿肩推', '側平舉', '三頭下壓', '胸部', '肩膀', '手臂'], en: ['Push day', 'Barbell bench press', 'Standing overhead press', 'Lateral raise', 'Triceps pushdown', 'Chest', 'Shoulders', 'Arms'], ja: ['プッシュの日', 'バーベルベンチプレス', 'スタンディングショルダープレス', 'サイドレイズ', 'トライセプスプッシュダウン', '胸', '肩', '腕'] }[lang];
  const plan = { schema: APP.schema, title: N[0], weekOf: ymd(mondayOf(new Date())), exercises: [{ id: 'bench', name: N[1], bodyParts: [N[5]] }, { id: 'ohp', name: N[2], bodyParts: [N[6]] }, { id: 'lat', name: N[3], bodyParts: [N[6]] }, { id: 'tri', name: N[4], bodyParts: [N[7]] }],
    sessions: [{ id: 's1', title: N[0], day: 'thu', items: [{ exerciseId: 'bench', sets: 4, reps: 6, weightKg: 60, restSec: 150 }, { exerciseId: 'ohp', sets: 3, reps: 8, weightKg: 35, restSec: 120 }, { exerciseId: 'lat', sets: 3, reps: 15, weightKg: 6, restSec: 60 }, { exerciseId: 'tri', sets: 3, reps: 12, weightKg: 20, restSec: 60 }] }] };
  await commitPlanImport(validatePlan(plan));
  const pl = [...S.plans.values()].find(x => x.title === N[0]); window.__pl = pl;
  await addPastLog(pl, pl.sessions[0], ymd(addDays(new Date(), -2)));
  await assignTraining(ymd(), pl, pl.sessions[0]);
  document.querySelectorAll('.toast').forEach(t => t.remove());
  await __t.go('#/settings'); await __t.go('#/'); await __t.idle(300);
};
const txt = () => { window.__x = e => e ? e.textContent.replace(/\s+/g, ' ').trim() : null; window.__n = e => e ? e.textContent.replace(/\s+/g, '') : null; };   // __n：數字那一格（大字和小字中間沒有空白）

(async () => {
  for (const [lang, w] of [['zh', 1280], ['zh', 390], ['en', 1280], ['ja', 390]]) {
    const p = await open(FILE + (lang === 'zh' ? '' : '?lang=' + lang), 'il' + lang + w, { w, h: w < 500 ? 844 : 900 });
    await p.ev(txt); await p.ev(SEED, lang);
    const tag = `${lang} ${w}`;
    /* S1 還沒開始：三格、部位標籤 */
    const s0 = await p.ev(() => ({ tiles: [...document.querySelectorAll('.home-tile')].map(e => [__n(e.querySelector('b')), __x(e.querySelector('span'))]), chips: [...document.querySelectorAll('.home-meta .home-mus .chip')].map(__x),
      over: document.documentElement.scrollWidth > innerWidth, same: (() => { const r = [...document.querySelectorAll('.home-tile')].map(e => Math.round(e.getBoundingClientRect().width)); return r.every(x => Math.abs(x - r[0]) <= 1); })() }));
    const U = { zh: ['個動作', '組做完', '總量', '公斤', ['胸部', '肩膀', '手臂']], en: ['exercises', 'sets done', 'volume', 'kg', ['Chest', 'Shoulders', 'Arms']], ja: ['種目', 'セット完了', '総重量', 'kg', ['胸', '肩', '腕']] }[lang];
    check(`S1 ${tag} 三格：4 個動作、0 / 13 組、0 / 3,270 總量`, eq(s0.tiles, [['4', U[0]], ['0/13', U[1]], [`0/3,270${U[3]}`, U[2]]]), s0.tiles);
    check(`S2 ${tag} 標題旁邊練到的部位（不重複）`, eq(s0.chips, U[4]), s0.chips);
    check(`S3 ${tag} 三格一樣寬、不超出畫面`, s0.same && !s0.over, s0);
    /* S4 做完兩組：1 組臥推 60×6 → 做完 1 組、360 */
    const s1 = await p.ev(async () => { await startSession(__pl, __pl.sessions[0]); await __t.idle(300); document.querySelector('.big-btn').click(); await __t.idle(200); document.querySelector('.big-btn').click(); await __t.idle(200);
      await __t.go('#/'); await __t.idle(300); return [...document.querySelectorAll('.home-tile b')].map(__n); });
    check(`S4 ${tag} 做了一組：1 / 13、360 / 3,270`, eq(s1.slice(1), ['1/13', `360/3,270${U[3]}`]), s1);
    await p.shot(path.join(OUT, `sum-${lang}-${w}.png`));
    /* S5 紀錄頁那一天：副標多「總量 3,270」 */
    const sub = await p.ev(async () => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', day: ymd(addDays(new Date(), -2)), pick: 0 }); await __t.go('#/stats'); await __t.idle(400); return __x(document.querySelector('.rbig-sub')); });
    check(`S5 ${tag} 紀錄頁那一天有總量`, sub && sub.includes('3,270') && sub.includes(U[2]), sub);
    await p.close();
  }
  /* S6 磅：總量照磅算 */
  {
    const p = await open(FILE, 'illb', { w: 1280, h: 900 });
    await p.ev(txt); await p.ev(SEED, 'zh');
    const t = await p.ev(async () => { S.settings.wUnit = 'lb'; await saveSettings(); await __t.go('#/settings'); await __t.go('#/'); await __t.idle(300); return __n([...document.querySelectorAll('.home-tile b')][2]); });
    check('S6 設成磅：總量換成磅', /^0\/7,209磅$/.test(t || ''), t);
    await p.close();
  }
  console.log(`\n${pass} 項通過，${fail} 項沒過`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

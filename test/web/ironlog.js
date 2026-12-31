// 從 Iron Log 學的幾件事（D43）：
//   R 開始一個動作前：上次和估計最大（Epley）、排法（照課表｜反向金字塔｜增肌＋力竭）、熱身組（另外記，不算組數和總量）
//   T 存成課表（紀錄頁那一天，用那天實際的重量）、新增課表裡的「照做過的一天」（排到選的那一天）
//   B 身體紀錄：紀錄頁「看什麼」多「身體」，記一筆（日期、體重、體脂）、趨勢圖、清單（點了改、✕ 刪掉），磅照磅記
//   H 動作說明分段：發力方向、目標肌群（第一個綠色）、動作要點（編號）、常見錯誤、呼吸；沒有的不顯示；「改」裡可以寫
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
    check(`S1 ${tag} 三格：4 個動作、0 / 13 組、0 / 3,270 總量`, eq(s0.tiles, [['4', U[0]], ['0/13', U[1]], ['0/3,270', `${U[2]} ${U[3]}`]]), s0.tiles);
    check(`S2 ${tag} 標題旁邊練到的部位（不重複）`, eq(s0.chips, U[4]), s0.chips);
    check(`S3 ${tag} 三格一樣寬、不超出畫面`, s0.same && !s0.over, s0);
    /* S4 做完兩組：1 組臥推 60×6 → 做完 1 組、360 */
    const s1 = await p.ev(async () => { await startSession(__pl, __pl.sessions[0]); await __t.idle(300); document.querySelector('.big-btn').click(); await __t.idle(200); document.querySelector('.big-btn').click(); await __t.idle(200);
      await __t.go('#/'); await __t.idle(300); return [...document.querySelectorAll('.home-tile b')].map(__n); });
    check(`S4 ${tag} 做了一組：1 / 13、360 / 3,270`, eq(s1.slice(1), ['1/13', `360/3,270`]), s1);
    await p.shot(path.join(OUT, `sum-${lang}-${w}.png`));
    /* S5 紀錄頁那一天：副標多「總量 3,270」 */
    const sub = await p.ev(async () => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', day: ymd(addDays(new Date(), -2)), pick: 0 }); await __t.go('#/stats'); await __t.idle(400); return __x(document.querySelector('.rbig-sub')); });
    check(`S5 ${tag} 紀錄頁那一天有總量`, sub && sub.includes('3,270') && sub.includes(U[2]), sub);
    await p.close();
  }
  /* R：排法和熱身組 */
  {
    const p = await open(FILE, 'ilrm', { w: 1280, h: 900 });
    await p.ev(txt); await p.ev(SEED, 'zh');
    const st = () => p.ev(() => ({ set: __x(document.querySelector('.tr-set')), tg: [...document.querySelectorAll('.tr-target')].map(__n), sets: [...document.querySelectorAll('.tr-sets span')].map(x => x.textContent + (x.classList.contains('cur') ? '*' : '')),
      hist: __x(document.querySelector('.tr-hist')), last: __x(document.querySelector('.tr-last')), big: __x(document.querySelector('.big-btn')), on: [...document.querySelectorAll('.tr-plan .seg button')].map(b => b.getAttribute('aria-pressed')), phase: (() => { const l = [...S.logs.values()].find(x => x.status === 'active'); return l ? l.items[l.cursor].phase : null; })() }));
    await p.ev(async () => { await startSession(__pl, __pl.sessions[0]); await __t.idle(300); });
    let a = await st();
    check('R1 上次做的每一組，和照最好的一組估計的最大重量：60 × 6 → 72', a.hist === '估計最大 72 公斤' && /^上次（.+）\d+ 組：.+公斤$/.test(a.last), [a.last, a.hist]);
    check('R2 照課表：四組 60×6，第一組框起來', eq(a.sets, ['60×6*', '60×6', '60×6', '60×6']) && eq(a.on, ['true', 'false', 'false']), a);
    await p.ev(async () => { document.querySelectorAll('.tr-plan .seg button')[1].click(); await __t.idle(200); }); a = await st();
    check('R3 反向金字塔：每組少 8%、多 2 下', eq(a.sets, ['60×6*', '55×8', '50×10', '45×12']), a.sets);
    await p.ev(async () => { document.querySelectorAll('.tr-plan .seg button')[2].click(); await __t.idle(200); }); a = await st();
    check('R4 增肌＋力竭：估計最大的 7 成、10 下，最後一組到力竭', eq(a.sets, ['50×10*', '50×10', '50×10', '50×10+']) && eq(a.tg, ['10下', '重量50公斤']), a);
    await p.ev(async () => { document.querySelectorAll('.tr-plan .seg button')[1].click(); await __t.idle(200); document.querySelector('.tr-row2 .btn').click(); await __t.idle(200); }); a = await st();
    check('R5 熱身組：30×8、42.5×5、50×3，標「熱身 1」', a.set === '熱身 1' && eq(a.sets.slice(0, 4), ['30×8*', '42.5×5', '50×3', '60×6']) && a.big === '開始熱身 1' && eq(a.tg, ['8下', '重量30公斤']), a);
    for (let k = 0; k < 3; k++) await p.ev(async () => { document.querySelector('.big-btn').click(); await __t.idle(150); document.querySelector('.big-btn').click(); await __t.idle(150); });
    a = await st();
    check('R6 三組熱身做完：不休息，接著第 1 組 60×6', a.set === '第 1 組' && a.phase === 'ready' && eq(a.tg, ['6下', '重量60公斤']) && a.sets[3] === '60×6*', a);
    await p.ev(async () => { document.querySelector('.big-btn').click(); await __t.idle(150); document.querySelector('.big-btn').click(); await __t.idle(200); });
    const lg = await p.ev(() => { const l = [...S.logs.values()].find(x => x.status === 'active'), it = l.items[0]; return { sets: it.sets.map(x => [x.weightKg, x.reps]), warm: (it.warmSets || []).map(x => [x.weightKg, x.reps]), scheme: it.scheme }; });
    check('R7 熱身另外記在 warmSets，第 1 組照排法記 60×6', eq(lg.sets, [[60, 6]]) && eq(lg.warm, [[30, 8], [42.5, 5], [50, 3]]) && lg.scheme === 'rpt', lg);
    await p.ev(async () => { document.querySelector('.big-btn').click(); await __t.idle(200); }); a = await st();
    check('R8 第 2 組照反向金字塔：55 公斤 × 8 下', a.set === '第 2 組' && eq(a.tg, ['8下', '重量55公斤']), a);
    const t = await p.ev(async () => { await __t.go('#/'); await __t.idle(300); return [...document.querySelectorAll('.home-tile b')].map(__n); });
    check('R9 熱身組不算組數、總量', eq(t.slice(1), ['1/13', '360/3,270']), t);
    await p.close();
  }
  /* T：存成課表、照做過的一天 */
  {
    const p = await open(FILE, 'iltpl', { w: 1280, h: 900 });
    await p.ev(txt); await p.ev(SEED, 'zh');
    const d2 = await p.ev(() => { const l = [...S.logs.values()].find(x => x.date === ymd(addDays(new Date(), -2))); l.items[2].sets.forEach(x => { x.weightKg = 7; }); l.items[0].sets[3].reps = 5; return persist('logs', l).then(() => l.date); });
    const m = await p.ev(async d => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', day: d, pick: 0 }); await __t.go('#/stats'); await __t.idle(400);
      const b = [...document.querySelectorAll('.rlinks .rlink')].find(x => __x(x) === '存成課表'); if (!b) return null; b.click(); await __t.idle(200);
      return { title: __x(__t.modal().querySelector('h2, .modal-title')), name: __t.modal().querySelector('input').value, items: [...__t.modal().querySelectorAll('.day-items span')].map(__x), btns: [...__t.modal().querySelectorAll('.modal-foot button, footer button')].map(__x) }; }, d2);
    const md = await p.ev(d => { const x = parseYmd(d); return x.getFullYear() === new Date().getFullYear() ? fmtMDs(x) : fmtYMDs(x); }, d2);   // 前天是去年的話（一月一、二日），名稱裡的日期會帶年份
    check('T1 紀錄頁那一天有「存成課表」，名稱是「推日（日期 做的）」', m && m.name === `推日（${md} 做的）`, m);
    check('T2 列出那天實際做的：重量用那天的、下數用最多的', m && eq(m.items, ['槓鈴臥推 4×6・60 公斤', '站姿肩推 3×8・35 公斤', '側平舉 3×15・7 公斤', '三頭下壓 3×12・20 公斤']), m && m.items);
    const sv = await p.ev(async () => { __t.modal().querySelector('input').value = '我的推日'; [...__t.modal().querySelectorAll('button')].find(b => __x(b) === '存起來').click(); await __t.idle(300);
      const pl = [...S.plans.values()].find(x => x.title === '我的推日'); return pl ? { n: S.plans.size, items: pl.sessions[0].items.map(i => [i.exerciseId, i.sets, i.reps, i.weightKg]), open: !!__t.modal() } : null; });
    check('T3 存起來：多一份課表，動作、組數、下數、重量照那天', sv && !sv.open && eq(sv.items, [['bench', 4, 6, 60], ['ohp', 3, 8, 35], ['lat', 3, 15, 7], ['tri', 3, 12, 20]]), sv);
    const fd = await p.ev(async () => { const on = ymd(addDays(new Date(), 1)); homeSel.date = on; await __t.go('#/plans'); await __t.go('#/'); await __t.idle(300);
      openAddPlan({ date: on }); await __t.idle(200); const row = [...__t.modal().querySelectorAll('.way-row')].find(r => __x(r.querySelector('strong')) === '照做過的一天'); if (!row) return null;
      row.querySelector('button').click(); await __t.idle(300);
      const rows = [...__t.modal().querySelectorAll('.way-row')].map(r => [__x(r.querySelector('strong')), __x(r.querySelector('.muted')), __x(r.querySelector('button'))]);
      __t.modal().querySelector('.way-row button').click(); await __t.idle(400);
      const sc = S.schedule.get(on), pl = sc && S.plans.get(sc.planId); return { rows, plan: pl && pl.title, home: __x(document.querySelector('.home-title h1')), open: !!__t.modal() }; });
    check('T4 新增課表裡「照做過的一天」：最近做過的那天在最上面，寫幾個動作、幾組、總量', fd && fd.rows[0][0].includes('推日') && fd.rows[0][1] === '4 個動作、13 組・總量 3,255 公斤' && fd.rows[0][2] === '排到這一天', fd && fd.rows[0]);
    check('T5 按「排到這一天」：存成課表、排在選的那一天、回到訓練計劃', fd && fd.plan === `推日（${md} 做的）` && fd.home === '推日' && !fd.open, fd);
    await p.close();
  }
  /* B：身體紀錄 */
  {
    const p = await open(FILE, 'ilbody', { w: 1280, h: 900 });
    await p.ev(txt); await p.ev(SEED, 'zh');
    const view = () => p.ev(() => ({ segs: [...document.querySelectorAll('.runit button')].map(__x), h: __x(document.querySelector('.rbig h1')), sub: __x(document.querySelector('.rbig-sub')), rows: [...document.querySelectorAll('.body-row .body-pick')].map(r => [...r.children].map(__x)),
      lines: document.querySelectorAll('.body-svg polyline').length, over: document.documentElement.scrollWidth > innerWidth, store: S.body.items }));
    let b = await p.ev(async () => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', day: null }); await __t.go('#/stats'); await __t.idle(300); [...document.querySelectorAll('.runit button')].find(x => __x(x) === '身體').click(); await __t.idle(300); return null; });
    b = await view();
    check('B1 紀錄頁「看什麼」多「身體」；還沒有紀錄', b.segs.includes('身體') && b.h === '還沒有身體紀錄' && !b.rows.length, b);
    const put = (d, k, f) => p.ev(async (d, k, f) => { const q = s => document.querySelector(s), form = q('.body-in'); const [di, ki, fi] = q('.body-in').querySelectorAll('input'); di.value = d; ki.value = k; fi.value = f; [...q('.body-in').querySelectorAll('button')].find(x => __x(x) === '記下來').click(); if (k || f) await __t.until(() => !form.isConnected, 8000); await __t.idle(250); }, d, k, f);
    const D = await p.ev(() => [ymd(addDays(new Date(), -6)), ymd(addDays(new Date(), -3)), ymd()]);
    await put(D[0], '72.4', '24.1'); await put(D[1], '71.6', ''); await put(D[2], '70.9', '23.5');
    b = await view();
    check('B2 記三筆：標題是最新的體重，副標有體脂和這段時間的變化，清單新的在上面，圖有兩條線', b.h === '70.9 公斤' && /體脂 23\.5 %/.test(b.sub) && /這段時間 −1\.5 公斤/.test(b.sub) && b.rows.length === 3 && b.rows[0][1] === '70.9 公斤' && b.rows[1][2] === '—' && b.lines === 2 && !b.over, b);
    await put(D[1], '71.5', '23.9'); b = await view();
    check('B3 同一天再記一次就換掉那一天的', b.rows.length === 3 && eq(b.rows[1].slice(1), ['71.5 公斤', '23.9 %']), b.rows);
    await put(D[2], '', ''); b = await view();
    check('B4 兩個都沒填：不存', b.store.length === 3, b.store);
    await p.ev(async () => { const form = document.querySelector('.body-in'); document.querySelectorAll('.body-del')[2].click(); await __t.idle(200); [...__t.modal().querySelectorAll('button')].find(x => __x(x) === '刪掉').click(); await __t.until(() => !form.isConnected, 8000); await __t.idle(300); }); b = await view();
    check('B5 ✕ 問過再刪掉那一筆', b.rows.length === 2 && b.store.every(x => x.at !== D[0]), b.rows);
    const kv = await p.ev(async () => { await new Promise(r => setTimeout(r, 300)); return DB.get('kv', 'body'); });
    check('B6 存在這台裝置（kv 的 body），一天一筆、公斤', kv && kv.v === 1 && kv.items.length === 2 && kv.items[1].kg === 70.9 && kv.items[1].fat === 23.5, kv);
    const lb = await p.ev(async () => { S.settings.wUnit = 'lb'; await saveSettings(); await __t.go('#/settings'); await __t.go('#/stats'); await __t.idle(300); return null; });
    await put(D[0], '160', ''); b = await view();
    check('B7 設成磅：照磅輸入、照磅顯示，存的是公斤', b.rows[2][1] === '160 磅' && Math.abs(b.store[0].kg - 72.57) < 0.01, { rows: b.rows, s: b.store[0] });
    await p.close();
  }
  /* H：動作說明分段 */
  for (const [lang, w] of [['zh', 1280], ['en', 390], ['ja', 1280]]) {
    const p = await open(FILE + (lang === 'zh' ? '' : '?lang=' + lang), 'ilhow' + lang, { w, h: w < 500 ? 844 : 900 });
    await p.ev(txt); await p.ev(SEED, lang);
    const how = () => p.ev(async () => { location.hash = '#/exercise/bench'; await __t.idle(400); const c = document.querySelector('.ex-how');
      return { h3: [...c.querySelectorAll('h3')].map(__x), force: __x(c.querySelector('.ex-force')), chips: [...c.querySelectorAll('.ex-mus .chip')].map(x => [__x(x), x.classList.contains('gray')]), ol: [...c.querySelectorAll('ol:not(.ex-sys) li')].map(__x), sys: c.querySelectorAll('.ex-sys li').length, own: [...c.querySelectorAll('.ex-own h2')].map(__x).length, mist: [...c.querySelectorAll('ul.ex-mist li')].map(__x), over: document.documentElement.scrollWidth > innerWidth }; });
    const T = { zh: [['目標肌群', '器材'], ['目標肌群', '器材', '動作要點', '常見錯誤', '呼吸'], '發力方向'], en: [['Target muscles', 'Equipment'], ['Target muscles', 'Equipment', 'Key points', 'Common mistakes', 'Breathing'], 'Direction of force'], ja: [['鍛える筋肉', '器具'], ['鍛える筋肉', '器具', '動作のポイント', 'よくある間違い', '呼吸'], '力の向き'] }[lang];
    let a = await p.ev(async () => { const e = S.exercises.get('bench'); e.description = 'x'; e.bodyParts = [e.bodyParts[0], 'tri']; await persist('exercises', e); });
    a = await how();
    check(`H1 ${lang} 臥推對得到動作庫：上面是系統的做法，自己寫的在「我的補充」；沒有的段落不顯示；第一個部位綠色、其他灰色`, eq(a.h3, T[0]) && a.sys > 2 && a.own === 1 && !a.force && a.chips.length === 2 && !a.chips[0][1] && a.chips[1][1], a);
    await p.ev(async () => { const e = S.exercises.get('bench'); Object.assign(e, { force: '水平推', cues: ['肩胛骨往後收', '槓落在胸口'], mistakes: ['屁股離開椅子'], breathing: '放下吸氣、推起吐氣' }); await persist('exercises', e); await __t.go('#/'); });
    a = await how();
    check(`H2 ${lang} 每一段都有：發力方向在「我的補充」最上面、要點有編號、常見錯誤、呼吸；不超出畫面`, eq(a.h3, T[1]) && a.force === T[2] + '水平推' && eq(a.ol, ['肩胛骨往後收', '槓落在胸口']) && eq(a.mist, ['屁股離開椅子']) && !a.over, a);
    await p.shot(path.join(OUT, `how-${lang}-${w}.png`));
    if (lang === 'zh') {
      const e = await p.ev(async () => { [...document.querySelectorAll('.ex-how button')].find(b => __x(b) === '改').click(); await __t.idle(200); const m = __t.modal();
        const f = l => [...m.querySelectorAll('.field')].find(x => __x(x.querySelector('label')) === l).querySelector('input, textarea');
        const was = [f('發力方向').value, f('常見錯誤').value, f('呼吸').value]; f('發力方向').value = ''; f('常見錯誤').value = '屁股離開椅子\n手肘打開 90 度'; f('呼吸').value = '';
        [...m.querySelectorAll('button')].find(b => __x(b) === '儲存').click(); await __t.idle(300); const x = S.exercises.get('bench'); return { was, force: 'force' in x, mistakes: x.mistakes, breathing: 'breathing' in x }; });
      check('H3 「改」裡有發力方向、常見錯誤（一行一點）、呼吸；清空的那一欄就拿掉', eq(e.was, ['水平推', '屁股離開椅子', '放下吸氣、推起吐氣']) && !e.force && eq(e.mistakes, ['屁股離開椅子', '手肘打開 90 度']) && !e.breathing, e);
    }
    await p.close();
  }
  /* S6 磅：總量照磅算 */
  {
    const p = await open(FILE, 'illb', { w: 1280, h: 900 });
    await p.ev(txt); await p.ev(SEED, 'zh');
    const t = await p.ev(async () => { S.settings.wUnit = 'lb'; await saveSettings(); await __t.go('#/settings'); await __t.go('#/'); await __t.idle(300); return __n([...document.querySelectorAll('.home-tile b')][2]); });
    check('S6 設成磅：總量換成磅', /^0\/7,209$/.test(t || ''), t);
    await p.close();
  }
  console.log(`\n${pass} 項通過，${fail} 項沒過`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

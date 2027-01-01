// 肌肉的俗名和正確名稱一起放：動作頁的標籤和「訓練部位」、紀錄頁「肌群」的清單；設定「肌肉名稱」可以把兩個對調。
// 檢查：兩個名字都在、前面的是粗的、標籤沒有變高、沒有正確名稱的（頸部、自己寫的字）只寫一個、英文裡兩個名字一樣的只寫一個、
// 對調之後每個地方都換、重新開還記得、三種語言 390 寬不會往旁邊多出來。
// 用本機 http 伺服器開 SITE_DIR；瀏覽器是靜音的無頭 Chrome，資料只在暫時的瀏覽器設定檔裡。
//   node test/web/mus_names.js
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js'); const { serve } = require('./lib/serve.js');
const { SITE_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
(async () => {
  const srv = await serve(SITE_DIR); const page = srv.url + '/' + encodeURIComponent('運動筆記.html');
  const HELP = () => {
    const pair = el => el ? [...el.children].map(c => c.textContent) : null;
    window.__mn = {
      move: async id => { await __t.go('#/', 300); await __t.go('#/catalog/' + id, 800); await __t.idle(400);
        const chips = [...document.querySelectorAll('#main .page-head .chip')], p = chips.find(c => c.classList.contains('pair')), g = chips.find(c => c.classList.contains('gray'));
        const a = p && p.querySelector('.mn-a'), b = p && p.querySelector('.mn-b');
        return { chips: chips.filter(c => !c.classList.contains('gray')).map(c => pair(c.querySelector('.mn')) || c.textContent), hp: p ? Math.round(p.getBoundingClientRect().height) : 0, hg: g ? Math.round(g.getBoundingClientRect().height) : 0,
          wa: a ? +getComputedStyle(a).fontWeight : 0, wb: b ? +getComputedStyle(b).fontWeight : 0, fb: b ? parseFloat(getComputedStyle(b).fontSize) : 0,
          parts: [...document.querySelectorAll('.mparts > div')].map(d => d.classList.contains('also') ? '/' + d.textContent : pair(d.querySelector('.mn')) || d.textContent), main: [...document.querySelectorAll('.mparts > .main')].length, ov: __t.overflow() }; },
      stats: async () => { await __t.go('#/', 300); await __t.go('#/stats', 800); await __t.idle(400);
        for (const b of [...document.querySelectorAll('.rspan button, .runit button')]) if (/^(全部|All|すべて|肌群|Muscles|筋肉)/.test(b.textContent.trim())) { b.click(); await __t.idle(400); }
        for (const s of document.querySelectorAll('.rtop select')) { const o = [...s.options].find(o => /^(全部|All|すべて|肌群|Muscle|筋)/.test(o.textContent)); if (o && s.offsetParent) { s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); await __t.idle(400); } }
        const rows = [...document.querySelectorAll('.mrows .mrow')];
        return { n: rows.length, names: Object.fromEntries(rows.map(r => { const b = r.querySelector('.mrow-h > b'); return [b.children.length ? b.children[0].textContent : b.textContent, b.children.length ? b.children[1].textContent : null]; })),
          oneLine: rows.filter(r => r.classList.contains('off')).every(r => r.getBoundingClientRect().height < 60), aria: (document.querySelector('.bm-g[data-key="quad"]') || { getAttribute: () => '' }).getAttribute('aria-label'), ov: __t.overflow() }; },
    };
  };
  const L = await open(page, 'mus-names', { w: 1280, h: 900, plans: 1 }); await L.ev(HELP);

  let m = await L.ev(() => __mn.move('Leg_Press'));
  check('N1 the part chip on an exercise page shows both names, everyday name first and bold, the anatomical name after it and lighter, not smaller than 13px, and the chip is as tall as the equipment chip next to it',
    same(m.chips, [['大腿前側', '股四頭肌']]) && m.wa >= 700 && m.wb < m.wa && m.fb >= 13 && m.hp === m.hg && m.ov <= 0, m);
  check('N2 the 訓練部位 card lists one part per line with both names: the main part first, then 也會用到 and the helpers',
    same(m.parts, [['大腿前側', '股四頭肌'], '/也會用到', ['小腿', '腓腸肌、比目魚肌'], ['臀部', '臀大肌'], ['大腿後側', '膕旁肌群']]) && m.main === 1, m.parts);

  let s = await L.ev(() => __mn.stats());
  check('N3 每個部位做了幾組 has all 14 parts; each has its anatomical name beside it except 頸部 and 前臂; a part that was not trained still takes one line; the figure\'s label reads both names',
    s.n === 14 && s.names['大腿前側'] === '股四頭肌' && s.names['臀部'] === '臀大肌、臀中肌' && s.names['上背'] === '背闊肌、斜方肌、菱形肌' && s.names['頸部'] === null && s.names['前臂'] === null && Object.values(s.names).filter(Boolean).length === 12 && s.oneLine && /^大腿前側（股四頭肌），/.test(s.aria) && s.ov <= 0, s);

  const own = await L.ev(() => { const el = chipsOf(['大腿前側', '心肺', '股四頭肌']); return [...el.children].map(c => [c.classList.contains('pair'), c.textContent]); });
  check('N4 words the person typed that have no anatomical name (心肺), or that already are one, stay as they are', same(own, [[true, '大腿前側股四頭肌'], [false, '心肺'], [false, '股四頭肌']]), own);

  /* 設定：對調 */
  const set = await L.ev(async () => { await __t.sec('lang'); const seg = [...document.querySelectorAll('#lang-card .seg')].pop(), bs = [...seg.children];
    const r = { labels: bs.map(b => b.textContent), w: bs.map(b => Math.round(b.getBoundingClientRect().width)), on: bs.findIndex(b => b.getAttribute('aria-pressed') === 'true' || b.classList.contains('on') || b.getAttribute('aria-checked') === 'true') };
    bs[1].click(); await __t.idle(300); return { ...r, saved: S.settings.musName }; });
  check('N5 settings has 肌肉名稱 with two choices of one width, 俗名在前 chosen at first; choosing the other is saved', same(set.labels, ['俗名在前', '正確名稱在前']) && Math.abs(set.w[0] - set.w[1]) <= 1 && set.on === 0 && set.saved === 'sci', set);
  m = await L.ev(() => __mn.move('Leg_Press')); s = await L.ev(() => __mn.stats());
  check('N6 after that the anatomical name is first and bold everywhere, and the everyday name is still there',
    same(m.chips, [['股四頭肌', '大腿前側']]) && m.wa >= 700 && same(m.parts[0], ['股四頭肌', '大腿前側']) && s.names['股四頭肌'] === '大腿前側' && s.names['頸部'] === null && /^股四頭肌（大腿前側），/.test(s.aria), { m, s: s.names });
  await L.reload(); await L.ev(HELP);
  check('N7 the choice is still there after the page is opened again', await L.ev(() => S.settings.musName) === 'sci');
  await L.ev(() => { S.settings.musName = 'pop'; saveSettings(); });
  await L.size(390, 844); m = await L.ev(() => __mn.move('Bent_Over_Two-Dumbbell_Row')); s = await L.ev(() => __mn.stats());
  check('N8 at 390 wide nothing sticks out sideways (zh)', m.ov <= 0 && s.ov <= 0 && same(m.chips, [['上背', '菱形肌、斜方肌']]), { m: m.ov, s: s.ov, c: m.chips });
  check('N0 no errors (zh)', L.errs.length === 0, L.errs); await L.close();

  for (const lang of ['en', 'ja']) {
    const P = await open(page + '?lang=' + lang, 'mus-names-' + lang, { w: 390, h: 844, plans: 1 }); await P.ev(HELP);
    const a = await P.ev(() => __mn.move('Bent_Over_Two-Dumbbell_Row')), b = await P.ev(() => __mn.stats());
    const want = lang === 'en' ? [['Upper back', 'Rhomboids, trapezius']] : [['背中の上部', '菱形筋、僧帽筋']];
    check(`N9 ${lang}: both names are translated and nothing sticks out sideways at 390 wide`, same(a.chips, want) && a.ov <= 0 && b.ov <= 0 && b.n === 14, { c: a.chips, ov: [a.ov, b.ov], parts: a.parts });
    if (lang === 'en') check('N10 en: when the everyday name is already part of the anatomical one (Biceps, Biceps brachii) only one is written', a.parts.includes('Biceps brachii'), a.parts);
    check(`N0 no errors (${lang})`, P.errs.length === 0, P.errs); await P.close();
  }
  await srv.close(); console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

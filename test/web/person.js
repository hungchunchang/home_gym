#!/usr/bin/env node
// 家的燈光、人物和「我的力量」：首頁和休息畫面是一個房間、示範動作是選的那個人物、照紀錄算五級、做完一次變壯的卡片、月曆的房子補滿六排、圓體字型真的有載入。
// 只開本機的網頁（沒有登入、沒有後端）；紀錄都是編的。瀏覽器是靜音的無頭 Chrome。
//   node test/web/person.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js'); const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };

const SEED = async () => {
  const day = n => ymd(addDays(new Date(), n)), one = (id, n, xs) => ({ schema: 'workout-log/v1', id, date: day(n), status: 'done', free: true, planTitle: '', sessionTitle: '', startedAt: day(n) + 'T10:00:00.000Z', endedAt: day(n) + 'T10:30:00.000Z',
    items: xs.map(([name, reps, weightKg]) => { const ex = 'p-' + name; if (!S.exercises.has(ex)) S.exercises.set(ex, { id: ex, name, bodyParts: [], cues: [], createdAt: 1 }); return { exerciseId: ex, name, bodyParts: [], planned: { sets: 1, reps, weightKg }, done: true, videoIds: [], sets: [{ reps, weightKg, elapsedSec: 40, durationSec: null, startedAt: day(n) + 'T10:00:00.000Z', endedAt: day(n) + 'T10:01:00.000Z' }] }; }) });
  window.__log = (id, n, xs) => { const l = one(id, n, xs); S.logs.set(id, l); strNow = null; return l; };
  window.__txt = e => e ? e.textContent.replace(/\s+/g, ' ').trim() : null;
  window.__me = () => ({ chips: Object.fromEntries([...document.querySelectorAll('.me-chip')].map(b => [b.className.match(/me-(leg|chest|back|arm)/)[1], b.querySelector('b').textContent])), top: __txt(document.querySelector('.me-top h2')), val: __txt(document.querySelector('.me-val b')), ticks: [...document.querySelectorAll('.me-ticks span')].map(__txt), next: __txt(document.querySelector('.me-next')), form: !!document.querySelector('.me-side > .me-form'), who: __txt(document.querySelector('.me-who')), bad: /NaN|undefined|Infinity/.test(document.querySelector('.me').innerHTML) });
};

(async () => {
  const web = await front(DEPLOY_DIR), P = await open(web.url + '/', 'person', { w: 390, h: 844, plans: 0 }), ev = P.ev;
  await ev(SEED);
  const home = await ev(async () => { await __t.go('#/', 400); const a = document.querySelector('#main .hroom'); return { href: a && a.getAttribute('href'), figs: a ? a.querySelectorAll('svg path').length : 0, wide: document.documentElement.scrollWidth <= innerWidth }; });
  check('A1 首頁有客廳和人物，點了到「我的力量」，沒有橫向捲動', home.href === '#/me' && home.figs > 12 && home.wide, home);
  const font = await ev(async () => { await document.fonts.load('40px Huninn', '訓練1'); return [...document.fonts].filter(f => /Huninn/.test(f.family) && f.status === 'loaded').length; });
  check('A2 圓體字型檔讀得到', font > 0, font);

  const empty = await ev(async () => { await __t.go('#/me', 400); return __me(); });
  check('B1 還沒有紀錄：四個部位都第 1 級，先問人物、出生年、體重', Object.values(empty.chips).join('') === '1111' && empty.form && !empty.who && !empty.bad, empty);
  const own = await ev(async () => { __log('a', -40, [['槓鈴臥推', 5, 30], ['坐姿划船', 10, 20]]); await __t.go('#/', 200); await __t.go('#/me', 400); document.querySelector('.me-chest').click(); return __me(); });
  check('B2 沒填年齡體重：跟自己第一次比，第一次是第 1 級，尺上寫 2、3 級的重量', own.chips.chest === '1' && own.top === '槓鈴臥推' && own.val === '35 公斤' && own.ticks.join() === '49,70', own);
  const norm = await ev(async () => {
    const put = async (label, v) => { const i = document.querySelector(`.me-side .me-form [aria-label^="${label}"]`); i.value = v; i.dispatchEvent(new Event('change')); await __t.sleep(150); };
    [...document.querySelectorAll('.me-side .seg button')].find(b => b.textContent.includes('女生')).click(); await __t.sleep(100);
    await put('出生年', new Date().getFullYear() - 35); await put('體重', '60'); document.querySelector('.me-chest').click(); return { ...__me(), birth: S.settings.birth, kg: kgAt(ymd()) };
  });
  check('B3 填了出生年和體重：跟同年齡的女生比，60 公斤 35 歲的臥推 2–5 級是 34、42、58、81 公斤，現在第 2 級；問的那一塊收起來', norm.kg === 60 && norm.chips.chest === '2' && norm.ticks.join() === '34,42,58,81' && !norm.form && norm.who === '35 歲60 公斤' && /第 3 級|又壯一點/.test(norm.next), norm);
  const man = await ev(async () => { const p = document.querySelector('.me-fig').innerHTML; document.querySelector('.me-who').click(); await __t.sleep(200); [...document.querySelectorAll('.modal .seg button')].find(b => b.textContent.includes('男生')).click(); await __t.sleep(100); const m = __me(); modalStack.at(-1).close(); return { ...m, sex: S.settings.person, other: p !== document.querySelector('.me-fig').innerHTML }; });
  check('B4 換成男生：人物換人，一樣的重量變第 1 級', man.sex === 'm' && man.other && man.chips.chest === '1' && man.ticks[0] === '56', man);
  const bad = await ev(async () => { document.querySelector('.me-who').click(); await __t.sleep(200); const i = document.querySelector('.modal [aria-label^="出生年"]'); i.value = '3020'; i.dispatchEvent(new Event('change')); const r = [S.settings.birth, i.value]; modalStack.at(-1).close(); return r; });
  check('B5 出生年打錯不會存', bad[0] === new Date().getFullYear() - 35 && bad[1] === String(bad[0]), bad);
  const demo = await ev(() => { const m = STD.MOVES.find(x => x.id === 'squat'), a = poseSvg(m, STD.GENERAL).innerHTML; S.settings.person = 'f'; return a !== poseSvg(m, STD.GENERAL).innerHTML; });
  check('B6 示範動作也是選的那個人物', demo);

  const grew = await ev(async () => { const l = __log('b', 0, [['槓鈴臥推', 5, 45]]); await __t.go('#/train/b', 600); const c = document.querySelector('.me-grew'), up = __txt(c), shown = c && !c.hidden; __log('c', 0, [['槓鈴臥推', 5, 10]]); await __t.go('#/train/c', 600); const d = document.querySelector('.me-grew'); return { up, shown, none: !d || d.hidden, lv: myStr().chest.level }; });
  check('C1 破了自己的最佳：完成頁寫哪裡變壯、升到第幾級；做得比較輕就沒有這張卡片，也不會縮回去', grew.shown && grew.up.includes('變壯了') && grew.up.includes('升到第 3 級') && grew.none && grew.lv === 3, grew);

  const cal = await ev(async () => { Object.assign(statsState, { tab: 'month', unit: 'ex', month: null }); await __t.go('#/', 200); await __t.go('#/stats', 600); const c = document.querySelector('.rcal'); return [Math.round(c.querySelectorAll('.rcal-wd').length + [...c.children].filter(x => !x.classList.contains('rcal-wd')).reduce((n, x) => n + (x.classList.contains('rcal-door') ? 7 : 1), 0)), c.querySelectorAll('button.rcal-d').length > 0]; });
  check('D1 月曆的房子一定是六排（7 個星期＋42 格，整排空的是門），有運動的那天可以點', cal[0] === 49 && cal[1], cal);
  const sizes = [];
  for (const [w, h] of [[320, 640], [390, 844], [844, 390], [820, 1180], [1280, 800]]) {
    await P.size(w, h);
    for (const go of ['#/', '#/me']) sizes.push(await ev(async (go, w) => { await __t.go('#/stats', 200); await __t.go(go, 350); return [w, go, document.documentElement.scrollWidth - innerWidth]; }, go, w));
  }
  check('D2 320 到 1280 寬、手機橫放：首頁和「我的力量」都不會橫向捲動', sizes.every(x => x[2] <= 0), sizes);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await P.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

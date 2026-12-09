// 放上網路之後的樣子：只有 git 裡的那幾個檔案（沒有課表、沒有照片資料夾），用本機 http 伺服器開
const path = require('path'); const { open, sleep } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('run_web');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  // SITE_URL：已經開著的網站（Firebase 的本機 Hosting 模擬器）；沒給就用自己的小伺服器開 deploy/
  const srv = process.env.SITE_URL ? { url: process.env.SITE_URL.replace(/\/$/, ''), close() {} } : await serve(DEPLOY_DIR);
  const CLOUD = !!process.env.EXPECT_CLOUD;
  const miss = await fetch(srv.url + '/' + encodeURIComponent('課表') + '/' + encodeURIComponent('自動匯入.js'));
  check('W1 a path that does not exist answers 404 with the "not found" page (so the missing plans file is not mistaken for a script)', miss.status === 404 && (await miss.text()).includes('找不到這一頁'), miss.status);
  const p = await open(srv.url + '/#/stats', 'web', { plans: 0 });
  const { ev } = p;
  let st = await ev(() => ({ path: decodeURIComponent(location.pathname), hash: location.hash, h1: (document.querySelector('#main h1') || {}).textContent, tab: (document.querySelector('#tabs .tab.on') || {}).textContent, plans: S.plans.size, cat: CAT.ok, catLocal, secure: isSecureContext, picker: FS_OK }));
  check('W2 the site root is the page itself and what follows the # works (here: the records page)', st.path === '/' && st.hash === '#/stats' && st.tab === '紀錄', st);
  const lib = await fetch(srv.url + '/' + encodeURIComponent('圖示') + '/' + encodeURIComponent('動作庫.js')), cfg = await fetch(srv.url + '/' + encodeURIComponent('雲端設定.js'));
  const cl = await ev(async () => { await __t.until(() => cloud.state !== 'loading', 8000, 25); return { ok: CLOUD_OK, state: cloud.state, tab: !document.querySelector('#tabs [data-tab="family"]').hidden }; });
  check(CLOUD ? 'W2b files with Chinese names are served as scripts; the settings file is there, so sign-in is switched on and the "family" tab shows (not signed in yet)' : 'W2b files with Chinese names are served; with no settings file there is no sign-in and no "family" tab',
    lib.status === 200 && /javascript/.test(lib.headers.get('content-type')) && (CLOUD ? cfg.status === 200 && /javascript/.test(cfg.headers.get('content-type')) && cl.ok && cl.tab && cl.state === 'out' : cfg.status === 404 && !cl.ok && !cl.tab && cl.state === 'off'), { lib: [lib.status, lib.headers.get('content-type'), lib.headers.get('cache-control')], cfg: [cfg.status, cfg.headers.get('content-type')], cl });
  check('W3 with no plans folder and no photo folders the page still starts: no plans yet, the built-in exercise library is there, photos switch to the network', st.plans === 0 && st.cat === true && st.catLocal === false, st);
  await ev(async () => { await __t.go('#/'); }); await p.shot(path.join(OUT, 'web-home-empty-1728.png'));
  st = await ev(async () => { await __t.go('#/plans'); await __t.click('＋ 新增課表'); await __t.click('呼吸 1 分鐘', __t.modal()); await __t.until(() => S.plans.size === 1 && S.exercises.size > 0 && location.hash === '#/', 3000, 15);
    const o = { plans: S.plans.size, ex: S.exercises.size, today: (trainingOn(ymd()) || { plan: {} }).plan.title }; await commitPlanImport(validatePlan(samplePlan())); return o; });   // 範例課表（動作有照片）：下面看照片用
  check('W4 adding a plan works on the web address ("呼吸 1 分鐘" from the dialog, put on today)', st.plans === 1 && st.ex > 0 && st.today === '呼吸 1 分鐘', st);
  st = await ev(async () => { const plan = [...S.plans.values()][0]; await addPastLog(plan, plan.sessions[0], ymd()); await __t.go('#/settings'); await __t.go('#/'); const p = [...document.querySelectorAll('.home p.muted.small')].map(x => x.textContent); await __t.go('#/library'); await __t.until(() => document.querySelector('#main img[src^="http"]'), 2000, 15); const img = document.querySelector('#main img[src^="http"]'); return { p, img: img ? new URL(img.src).host : null }; });
  check('W5 on a web address the reminder does not talk about "this folder", and exercise photos point to the network', st.p.length === 1 && /存在瀏覽器的儲存區，還沒有備份過/.test(st.p[0]) && !/資料夾/.test(st.p[0]), st);
  await p.shot(path.join(OUT, 'web-library-1728.png'));
  st = await ev(async () => { const a = document.querySelector('#main a[href^="#/exercise/"], #main a[href^="#/catalog/"]'); a.click(); await __t.until(() => /^#\/(exercise|catalog)\//.test(location.hash), 2000, 15); await __t.idle(300); const b = document.querySelector('#back-d'); const shown = !b.hidden, label = b.textContent.trim(); b.click(); await __t.until(() => location.hash === '#/library', 2000, 15); await __t.idle(300); return { shown, label, hash: location.hash, after: document.querySelector('#back-d').hidden }; });
  check('W6 the back link works on the web address ("‹ 動作影片" on an exercise opened from 動作影片, gone again back on 動作影片)', st.shown && st.label === '動作影片' && st.hash === '#/library' && st.after, st);
  const errs = p.errs.filter(e => !/404|Failed to load resource/.test(e));
  check('WZ no page errors (the missing plans file only shows as a 404 in the network log)', errs.length === 0, p.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  await p.close(); srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

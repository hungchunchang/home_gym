// 加到主畫面（PWA）：放上網路的那一份（./部署.sh --no-deploy 整理出來的）用本機 http 伺服器開。
// manifest 跟著語言、service worker 裝得起來；伺服器關掉（等於沒有網路）之後，網頁還是打得開。直接開檔案的那一種沒有 manifest。
const path = require('path'); const { open, sleep } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR, DEPLOY_DIR } = prepare(); const OUT = outDir('cf_pwa');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
(async () => {
  const srv = await serve(DEPLOY_DIR);
  const mf = {};
  for (const n of ['manifest.webmanifest', 'manifest.en.webmanifest', 'manifest.ja.webmanifest']) { const r = await fetch(srv.url + '/' + n); mf[n] = r.ok ? await r.json() : null; }
  const icons = await Promise.all(['/icon-192.png', '/icon-512.png', '/icon.svg', '/sw.js'].map(u => fetch(srv.url + u).then(r => r.status)));
  check('P1 three manifests (one per language), same start page, opens on its own like an app, icons that exist',
    mf['manifest.webmanifest'].name === 'HomeGym家裡健身' && mf['manifest.en.webmanifest'].name === 'HomeGym' && mf['manifest.ja.webmanifest'].name === 'HomeGym おうちで運動'
    && Object.values(mf).every(m => m.short_name === 'HomeGym' && m.start_url === '/' && m.scope === '/' && m.display === 'standalone' && m.icons.length === 3) && icons.every(s => s === 200), { mf, icons });

  const p = await open(srv.url + '/#/', 'pwa', { plans: 0 });
  const { ev } = p;
  let st = await ev(async () => { const reg = await navigator.serviceWorker.ready; await __t.until(() => navigator.serviceWorker.controller || null, 4000);
    return { href: (document.querySelector('link[rel=manifest]') || {}).href, theme: (document.querySelector('meta[name=theme-color]') || {}).content, scope: reg.scope, ctl: !!navigator.serviceWorker.controller }; });
  check('P2 on the web address the page links the Chinese manifest, and the service worker is installed for the whole site', /\/manifest\.webmanifest$/.test(st.href) && st.theme === '#0f6b58' && st.scope === srv.url + '/' && st.ctl, st);
  st = await ev(async () => { const c = await caches.open('home-gym-page-v1'); return (await c.keys()).map(r => decodeURIComponent(new URL(r.url).pathname)).sort(); });
  check('P3 the page and the exercise library are kept for when there is no network', st.includes('/') && st.includes('/圖示/動作庫.js'), st);
  const api = await ev(async () => { const c = await caches.open('home-gym-page-v1'); await fetch('/api/nothing').catch(() => {}); return (await c.keys()).some(r => new URL(r.url).pathname.startsWith('/api/')); });
  check('P4 data requests are not kept', api === false);

  const before = await ev(() => document.querySelector('#main').innerText.slice(0, 200));
  await srv.close();
  await p.reload('#/');
  st = await ev(() => ({ main: !!document.querySelector('#main > *'), text: document.querySelector('#main').innerText.slice(0, 200), lib: typeof CAT !== 'undefined' && CAT.ok }));
  check('P5 with the server gone (like no network) the page still opens from what was kept, exercise library included', st.main && st.text === before && st.lib === true, { st, before });
  await p.shot(path.join(OUT, 'offline-1728.png'));
  await p.close();

  const srv2 = await serve(DEPLOY_DIR);
  const q = await open(srv2.url + '/?lang=en#/', 'pwa-en', { plans: 0 });
  st = await q.ev(() => (document.querySelector('link[rel=manifest]') || {}).href);
  check('P6 in English the page links the English manifest', /\/manifest\.en\.webmanifest$/.test(st), st);
  await q.close(); await srv2.close();

  const f = await open(path.join(SITE_DIR, '運動筆記.html'), 'pwa-file', { plans: 0 });
  st = await f.ev(() => ({ link: !!document.querySelector('link[rel=manifest]'), sw: !!(navigator.serviceWorker && navigator.serviceWorker.controller) }));
  check('P7 the page opened straight from the file has no manifest and no service worker', !st.link && !st.sw, st);
  const errs = f.errs.slice(); await f.close();
  check('PZ no page errors', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

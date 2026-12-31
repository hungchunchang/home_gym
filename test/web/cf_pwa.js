// 加到主畫面（PWA）：放上網路的那一份（./部署.sh --no-deploy 整理出來的）用本機 http 伺服器開。
// manifest 跟著語言、service worker 裝得起來；伺服器關掉（等於沒有網路）之後，網頁還是打得開。直接開檔案的那一種沒有 manifest。
// 網站換了新的一版：一直開著的網頁離開一陣子再回來、或按選單換頁的時候，自己換成新的；做到一半的時候不動。
const fs = require('fs'); const path = require('path'); const { open, sleep } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js');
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
  check('P2 on the web address the page links the Chinese manifest, and the service worker is installed for the whole site', /\/manifest\.webmanifest$/.test(st.href) && st.theme === '#1f4fbf' && st.scope === srv.url + '/' && st.ctl, st);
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

  // ---------- V 網頁一直開著，網站換了新的一版 ----------
  const live = path.join(OUT, 'live'); fs.rmSync(live, { recursive: true, force: true }); fs.cpSync(DEPLOY_DIR, live, { recursive: true });
  const tag = v => '<meta name="build" content="' + v + '">', page0 = fs.readFileSync(path.join(live, 'index.html'), 'utf8'), v0 = fs.readFileSync(path.join(live, 'version.txt'), 'utf8').trim();
  const put = (v, both = true) => { if (both) fs.writeFileSync(path.join(live, 'index.html'), page0.replace(tag(v0), tag(v))); fs.writeFileSync(path.join(live, 'version.txt'), v + '\n'); };   // 放上新的一版（both = false：網頁還沒跟上）
  const src = fs.readFileSync(path.join(SITE_DIR, '運動筆記.html'), 'utf8');
  check('V1 every build has an id made from its content: the same one in the page and in /version.txt, none in the file you open directly', /^[0-9a-f]{12}$/.test(v0) && page0.includes(tag(v0)) && src.includes(tag('')), v0);
  const srv3 = await serve(live), w = await open(srv3.url + '/#/library', 'pwa-new', { plans: 1 });
  const mark = () => w.ev(() => { window.__same = 1; });
  // 離開幾分鐘再回來：時間和看不看得到都用假的
  const away = min => w.ev(min => { const now = window.__now || (window.__now = Date.now); let vis = 'hidden'; Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => vis });
    Date.now = () => now() + (window.__skip || 0); document.dispatchEvent(new Event('visibilitychange')); window.__skip = (window.__skip || 0) + min * 60000; vis = 'visible'; document.dispatchEvent(new Event('visibilitychange')); }, min).catch(() => {});
  const look = async want => { for (let i = 0; i < (want === false ? 12 : 100); i++) { await sleep(100); if (want !== false && await w.ev(() => !window.__same && document.readyState === 'complete' && !!document.querySelector('#main > *')).catch(() => false)) break; }   // false：看它一秒多，確定沒有動
    await w.inject(); return w.ev(() => ({ same: !!window.__same, ver: SITE_VER, hash: location.hash, next: siteVer.next })); };
  await mark(); await away(10); st = await look(false);
  check('V2 nothing new on the site: coming back after a while leaves the page alone', st.same && st.ver === v0 && st.next === '', st);
  put('aaaaaaaaaaa1'); await away(2); st = await look(false);
  check('V3 a new version is up, but only gone for two minutes: the page stays as it is', st.same && st.next === 'aaaaaaaaaaa1', st);
  await w.ev(async () => { const x = document.querySelector('#main input'); x.value = '深蹲'; x.dispatchEvent(new Event('input', { bubbles: true })); await __t.quiet(); }); await away(10); const typed = await look(false);
  await w.ev(async () => { const x = document.querySelector('#main input'); x.value = ''; x.dispatchEvent(new Event('input', { bubbles: true })); await __t.quiet(); window.__m = openModal({ title: '測試', body: h('p', null, '開著') }); }); await away(10); const modal = await look(false);
  await w.ev(() => { window.__m.close(); undoToast('刪掉了', () => {}); }); await away(10); const undo = await look(false);
  await w.ev(() => { for (const t of document.querySelectorAll('.toast-undo')) t.remove(); S.logs.set('x', { id: 'x', status: 'active', items: [] }); }); await away(10); const training = await look(false);
  check('V4 it also stays while something is typed, a window is open, an undo is on offer, or a training is not finished', typed.same && modal.same && undo.same && training.same, { typed, modal, undo, training });
  await w.ev(() => { S.logs.delete('x'); }); await away(10); st = await look(true);
  check('V5 back after ten minutes with nothing in the way: the page opens again as the new version, on the same page', !st.same && st.ver === 'aaaaaaaaaaa1' && st.hash === '#/library', st);
  await mark(); put('aaaaaaaaaaa2', false); await away(10); st = await look(true); const once = st;
  await mark(); await away(10); st = await look(false);
  check('V6 the site is still handing out the old page: it tries once and then leaves it, no endless reloading', !once.same && once.ver === 'aaaaaaaaaaa1' && st.same && st.next === 'aaaaaaaaaaa2', { once, st });
  put('aaaaaaaaaaa3'); await w.ev(() => { siteVer.next = ''; siteVer.asked = 0; return verAsk(); });
  const seen = await w.ev(() => ({ same: !!window.__same, next: siteVer.next })); await w.ev(() => { for (let i = 0; i < 40; i++) DB.put('kv', new Array(100000).fill(i), 'v7-' + i); document.querySelector('#tabs a.tab[data-tab="stats"]').click(); }).catch(() => {}); st = await look(true);   // 換頁的時候還有東西正在存
  check('V7 a page that is in use all the time changes over when the person goes to another page from the menu', seen.same && seen.next === 'aaaaaaaaaaa3' && !st.same && st.ver === 'aaaaaaaaaaa3' && st.hash === '#/stats', { seen, st });
  const kept = await w.ev(async () => { let n = 0; for (let i = 0; i < 40; i++) { const v = await DB.get('kv', 'v7-' + i); if (v && v.length === 100000 && v[0] === i) n++; } return n; });
  check('V9 what was still being saved at that moment is all there afterwards', kept === 40, kept);
  await mark(); await w.ev(() => { document.querySelector('#tabs a.tab[data-tab="library"]').click(); }); st = await look(false);
  check('V8 already on the newest version: the menu just goes to the page', st.same && st.hash === '#/library', st);
  errs.push(...w.errs); await w.close(); await srv3.close();
  check('PZ no page errors', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

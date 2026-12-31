// 加到主畫面（PWA）用的 service worker：沒有網路時，網頁本身還是打得開。
// 只存網頁和它的幾個檔案（先上網拿最新的，拿不到才用存著的那一份）；資料本來就存在這台裝置的瀏覽器裡，登入後有網路再同步。
// 登入、資料、連接器、影片、示範影片都不經過這裡，照平常直接上網。
const CACHE = 'home-gym-page-v1';
const SHELL = ['/', '/index.html', '/圖示/動作庫.js', '/manifest.webmanifest', '/manifest.en.webmanifest', '/manifest.ja.webmanifest',
  '/icon.svg', '/icon-192.png', '/icon-512.png', '/apple-touch-icon.png', '/favicon.ico'];
const SKIP = /^\/(api|auth|mcp|authorize|token|register|\.well-known|示範)(\/|$)/;

/* 第一次裝好就先存一份網頁和動作庫：第一次打開之後就算沒網路也打得開 */
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  await Promise.all(['/', '/圖示/動作庫.js'].map(p => cache.add(encodeURI(p)).catch(() => { /* 拿不到就等下次 */ })));
})()); });
self.addEventListener('activate', e => e.waitUntil((async () => {
  for (const k of await caches.keys()) if (k !== CACHE) await caches.delete(k);
  await self.clients.claim();
})()));

self.addEventListener('fetch', e => {
  const req = e.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.origin !== self.location.origin) return;
  let p; try { p = decodeURIComponent(url.pathname); } catch (err) { return; }
  if (SKIP.test(p)) return;
  if (p.startsWith('/字型/')) {   // 字型檔不會變：存過就用存的（css 照樣先上網拿最新的）
    e.respondWith((async () => {
      const cache = await caches.open(CACHE), hit = await cache.match(req), css = p.endsWith('.css');
      if (hit && !css) return hit;
      try { const r = await fetch(req); if (r.ok) cache.put(req, r.clone()).catch(() => {}); return r; } catch (err) { if (hit) return hit; throw err; }
    })());
    return;
  }
  const nav = req.mode === 'navigate';
  if (!nav && !SHELL.includes(p)) return;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    try {
      const r = await fetch(req);
      if (r.ok && !url.search) cache.put(req, r.clone()).catch(() => {});
      return r;
    } catch (err) {
      const hit = await cache.match(req, { ignoreSearch: true });
      if (hit) return hit;
      if (nav && (p === '/' || p === '/index.html')) { const home = await cache.match('/'); if (home) return home; }
      throw err;
    }
  })());
});

/* 定時提醒（server/lib/remind.mjs 推過來的）：顯示出來；按了就回到這個網站的那一頁（已經開著的話用那一個，沒有就打開） */
self.addEventListener('push', e => {
  let n = {}; try { n = e.data.json().notification || {}; } catch (err) { /* 看不懂的內容：還是要顯示一則，不然瀏覽器會取消這台裝置的通知 */ }
  e.waitUntil(self.registration.showNotification(n.title || 'HomeGym', { body: n.body || '', lang: n.lang || '', tag: n.tag || 'hg', icon: '/icon-192.png', data: { url: n.navigate || '/' } }));
});
self.addEventListener('notificationclick', e => {
  e.notification.close();
  let url = new URL('/', self.location.origin);
  try { const u = new URL(e.notification.data.url, url); if (u.origin === url.origin) url = u; } catch (err) { /* 沒有網址就到首頁 */ }
  e.waitUntil((async () => {
    const open = (await self.clients.matchAll({ type: 'window' })).find(c => new URL(c.url).pathname === '/');
    if (!open) return self.clients.openWindow(url.href);
    open.postMessage({ go: url.hash || '#/' });
    return open.focus();
  })());
});

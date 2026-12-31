// 測試用的本機靜態伺服器：只聽 127.0.0.1；找不到的路徑回 404（資料夾裡有 404.html 就回那一頁）
const http = require('http'); const fs = require('fs'); const path = require('path');
const MIME = { '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.md': 'text/markdown; charset=utf-8' };
function serve(root) {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch (e) { p = '/'; }
      if (p.endsWith('/')) p += 'index.html';
      const f = path.join(root, path.normalize(p).replace(/^(\.\.[\/\\])+/, ''));
      fs.readFile(f, (err, buf) => {
        if (!err) { rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); rsp.end(buf); return; }
        fs.readFile(path.join(root, '404.html'), (e2, b2) => { rsp.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); rsp.end(e2 ? 'not found' : b2); });
      });
    });
    srv.listen(0, '127.0.0.1', () => res({ url: 'http://127.0.0.1:' + srv.address().port, close: () => new Promise(r => { srv.closeAllConnections && srv.closeAllConnections(); srv.close(() => r()); setTimeout(r, 3000); }) }));
  });
}
module.exports = { serve };

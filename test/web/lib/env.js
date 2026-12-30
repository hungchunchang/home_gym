// 測試用的環境：
//   backend(port)      開本機的後端（server/dev.mjs，DEV_LOGIN=1，資料庫是每次新開的暫存檔，影片放在暫存資料夾），回傳 { url, admin, put, as, r2, close }
//   front(dir, api)    放網頁的小伺服器：/api、/auth 轉給後端，其餘從資料夾讀（一個資料夾就是一台「裝置」開的那個網站）；
//                      hook(req, body) 可以先攔下來自己回（回傳 { status, headers, body }、'drop' 當成斷線，或 null 不管）
// 帳號和資料都是假的；只連 127.0.0.1。暫存檔放在系統的暫存資料夾（TMP）。
const { spawn } = require('child_process'); const http = require('http'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const TMP = process.env.HOME_GYM_TEST_TMP || path.join(os.tmpdir(), 'home-gym-web');
fs.mkdirSync(TMP, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MIME = { '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.md': 'text/markdown; charset=utf-8' };

async function backend(port, { site, env } = {}) {
  const dev = path.join(ROOT, 'server', 'dev.mjs');
  if (!fs.existsSync(dev)) throw new Error('還沒有 server/dev.mjs');
  const db = path.join(TMP, `cfdb-${port}-${process.pid}-${Date.now()}.sqlite`), r2dir = path.join(TMP, `cfr2-${port}-${process.pid}-${Date.now()}`);
  const empty = path.join(TMP, 'cf-empty-site'); fs.mkdirSync(empty, { recursive: true });
  const log = [];
  const proc = spawn(process.execPath, [dev, '--port', String(port), '--site', site || empty, '--db', db, '--r2', r2dir], { cwd: ROOT, env: { ...process.env, DEV_LOGIN: '1', NODE_NO_WARNINGS: '1', ...(env || {}) }, stdio: ['ignore', 'pipe', 'pipe'] });
  proc.stdout.on('data', d => log.push(String(d))); proc.stderr.on('data', d => log.push(String(d)));
  let dead = false; const exited = new Promise(r => proc.once('exit', () => { dead = true; r(); }));
  process.on('exit', () => { try { proc.kill(); } catch (e) {} });
  const url = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) {
    if (dead || i > 1200) throw new Error('後端沒有開起來：\n' + log.join(''));
    try { const r = await fetch(url + '/api/me'); if (r.ok) break; } catch (e) { /* 還沒好 */ }
    await sleep(25);
  }
  /* 直接看資料庫裡的文件（跟模擬器的管理介面一樣的用途）：給集合的路徑回那個集合裡的全部，給文件的路徑回那一份（沒有就是空的） */
  const admin = async p => {
    const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(db, { readOnly: true });
    try {
      const doc = p.split('/').length % 2 === 0;
      const rows = doc ? d.prepare('SELECT path, id, data, v FROM docs WHERE path = ?').all(p) : d.prepare('SELECT path, id, data, v FROM docs WHERE parent = ? ORDER BY id').all(p);
      return rows.map(r => ({ id: r.id, path: r.path, data: JSON.parse(r.data), v: r.v }));
    } finally { d.close(); }
  };
  /* 直接放一份文件進資料庫（不經過規則）：只拿來放「舊版本留下來的」資料（例如現在的規則已經不讓人新開的「family」教室） */
  const put = async (p, data) => {
    const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(db);
    try { d.exec('PRAGMA busy_timeout = 5000'); const v = d.prepare("UPDATE meta SET v = v + 1 WHERE k = 'clock' RETURNING v").get().v, i = p.lastIndexOf('/');
      d.prepare('INSERT INTO docs (path, parent, id, data, v) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET data = excluded.data, v = excluded.v').run(p, p.slice(0, i), p.slice(i + 1), JSON.stringify(data), v); }
    finally { d.close(); }
  };
  const count = async table => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(db, { readOnly: true }); try { return d.prepare(`SELECT count(*) AS n FROM ${table}`).get().n; } finally { d.close(); } };
  /* 用某個假帳號的身分直接叫後端（不經過網頁） */
  const as = async (sub, email, name) => {
    const r = await fetch(url + '/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) });
    if (!r.ok) throw new Error('dev login ' + r.status + ' ' + await r.text());
    const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).filter(Boolean).map(c => c.split(';')[0]).join('; ');
    const call = async (method, p, body) => { const x = await fetch(url + p, { method, headers: { cookie, ...(method === 'GET' ? {} : { 'content-type': 'application/json' }) }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }); let j = null; try { j = await x.json(); } catch (e) {} return { status: x.status, json: j }; };
    return { cookie, call, read: ops => call('POST', '/api/read', { ops }), commit: writes => call('POST', '/api/commit', { writes }) };
  };
  /* 雲端上的影片（R2 的替身，一段一個檔案）：keys() 全部的鑰匙（u/{uid}/{影片代號}），size(鑰匙) 那一段多大（沒有是 null） */
  const r2 = { dir: r2dir, keys: () => (fs.existsSync(r2dir) ? fs.readdirSync(r2dir).filter(f => !f.endsWith('.json')).map(decodeURIComponent).sort() : []),
    size: k => { try { return fs.statSync(path.join(r2dir, encodeURIComponent(k))).size; } catch (e) { return null; } } };
  // 等後端真的結束（資料庫檔案關好了，最多 2 秒）再刪暫存的資料庫
  const close = async () => { try { proc.kill(); } catch (e) {} await Promise.race([exited, sleep(2000)]); for (const f of [db, db + '-wal', db + '-shm', db + '-journal']) { try { fs.rmSync(f, { force: true }); } catch (e) {} } try { fs.rmSync(r2dir, { recursive: true, force: true }); } catch (e) {} };
  return { url, db, admin, put, count, as, r2, close, log };
}

function front(dir, api, hook) {
  return new Promise(res => {
    const seen = [];   // 經過這裡的 /api、/auth 呼叫：{ method, url, body }
    const srv = http.createServer((req, rsp) => {
      const chunks = []; req.on('data', c => chunks.push(c)); req.on('end', async () => {
        const body = Buffer.concat(chunks);
        let p; try { p = decodeURIComponent(req.url.split('?')[0]); } catch (e) { p = '/'; }
        if (/^\/(api|auth)\//.test(p)) {
          const entry = { method: req.method, url: req.url, body: body.toString('utf8'), ctype: req.headers['content-type'] || '' }; seen.push(entry);
          let h = null; try { h = hook ? await hook(req, body.toString('utf8'), out) : null; } catch (e) { h = { status: 500, body: String(e) }; }
          if (h === 'drop') { req.socket.destroy(); return; }
          if (h) { rsp.writeHead(h.status || 200, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...(h.headers || {}) }); rsp.end(typeof h.body === 'string' ? h.body : JSON.stringify(h.body === undefined ? {} : h.body)); return; }
          if (!api) { rsp.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); rsp.end('not found'); return; }
          const u = new URL(api);
          const r = http.request({ host: u.hostname, port: u.port, method: req.method, path: req.url, headers: req.headers }, x => { entry.status = x.statusCode; entry.d1 = +x.headers['x-d1-statements'] || 0; rsp.writeHead(x.statusCode, x.headers); x.pipe(rsp); });
          r.on('error', () => { try { rsp.writeHead(502); rsp.end(); } catch (e) {} });
          r.end(body); return;
        }
        if (p.endsWith('/')) p += 'index.html';
        const f = path.join(dir, path.normalize(p).replace(/^(\.\.[\/\\])+/, ''));
        fs.readFile(f, (err, buf) => {
          if (!err) { rsp.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-store' }); rsp.end(buf); return; }
          fs.readFile(path.join(dir, '404.html'), (e2, b2) => { rsp.writeHead(404, { 'Content-Type': 'text/html; charset=utf-8' }); rsp.end(e2 ? 'not found' : b2); });
        });
      });
    });
    const out = { seen, close: () => new Promise(r => { srv.closeAllConnections && srv.closeAllConnections(); srv.close(() => r()); setTimeout(r, 3000); }) };
    srv.listen(0, '127.0.0.1', () => { out.url = 'http://127.0.0.1:' + srv.address().port; out.port = srv.address().port; res(out); });
  });
}

/* 每個測試檔都要的：網頁裡等同步做完、用假帳號登入（後端的測試登入，登入完照開網頁時的做法重新問一次「我是誰」） */
const HELP = () => {
  // 等同步做完：先等網頁靜下來（最多 0.7 秒），再看雲端：還在載入、還在忙、還有沒送出去的，就每 25 毫秒看一次（跟以前一樣最多 30 秒、70 秒），
  // 最後再等網頁把同步回來的東西畫好、靜下來（最多 0.9 秒）。以前是固定等 0.7 秒和 0.9 秒。
  window.__settle = async () => { const idle = (ms, q) => __t.idle ? __t.idle(ms, q) : __t.sleep(ms);
    await idle(700, 100); for (let i = 0; i < 1200; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(25); }
    for (let i = 0; i < 2800 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(25);
    await idle(900, 100); };
  // 再同步一次。有一次正在跑的話 cloudSync() 只會回那一次，而它可能已經拿過了（拿不到剛剛在別的地方記的）：先等它做完，再真的跑一次
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };
  window.__signIn = async (sub, email, name) => {
    const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) });
    if (!r.ok) throw new Error('測試登入沒有成功：' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };
  window.__denied = async fn => { try { await fn(cloud.fb, cloud.db); return 'allowed'; } catch (e) { return e.code || String(e); } };
};
module.exports = { backend, front, HELP, sleep, ROOT, TMP };

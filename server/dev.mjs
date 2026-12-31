#!/usr/bin/env node
// 在這台電腦上把整個伺服器跑起來（測試和開發用）。只要 Node 22 以上，不用裝任何東西：
//   node server/dev.mjs --port 8800 --site _site [--db 檔案] [--r2 資料夾] [--no-migrations]
// 跑的就是 server/worker.mjs 那一支；Cloudflare 給的三樣東西在這裡用 Node 內建的代替：
//   資料庫（D1）  → Node 內建的 SQLite（node:sqlite），包成 D1 的樣子（prepare().bind().first()/all()/run()、batch()）
//   靜態檔案      → --site 那個資料夾（/ 給 index.html）
//   影片（R2）    → --r2 那個資料夾（每一段一個檔案，旁邊一個 .json 記型別）；不給就放在記憶體裡
// 只聽 127.0.0.1。設定從環境變數拿：GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET、TIMEZONE、DEV_LOGIN（=1 開測試用的登入）、
// GOOGLE_AUTH_URL、GOOGLE_TOKEN_URL（測試的時候把 Google 換成假的）、STRAVA_CLIENT_ID、STRAVA_CLIENT_SECRET、STRAVA_VERIFY_TOKEN、STRAVA_SUBSCRIPTION_ID、STRAVA_URL（連結 Strava；STRAVA_URL 換成假的 Strava）。
// --db 不給的話資料放在記憶體裡，關掉就沒了。每個回應會多一個 x-d1-statements：這個請求用了幾次資料庫查詢。

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { AsyncLocalStorage } from 'node:async_hooks';
import { DatabaseSync } from 'node:sqlite';
import worker from './worker.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const counter = new AsyncLocalStorage();   // 這個請求用了幾次查詢

/** 把 Node 內建的 SQLite 包成 D1 的樣子（只包伺服器用到的那幾個）。file 是檔案路徑或 ':memory:' */
export function openDb(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout = 5000');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL');
  const pause = () => new Promise(r => setImmediate(r));   // 真的 D1 每一次查詢都要等網路；這裡也讓出去一下，同時進來的請求才會真的交錯
  // D1 的參數寫成 ?1、?2（同一個可以用好幾次）；Node 內建的 SQLite 要用名字給（{ '?1': 值 }）才對得上
  const params = (sql, args) => (/\?\d/.test(sql) ? [Object.fromEntries(args.map((v, i) => ['?' + (i + 1), v]))] : args);
  const exec = (sql, args) => { const box = counter.getStore(); if (box) box.n++; return { results: db.prepare(sql).all(...params(sql, args)), success: true, meta: {} }; };
  class Statement {
    constructor(sql, args = []) { this.sql = sql; this.args = args; }
    bind(...args) { return new Statement(this.sql, args); }
    async all() { await pause(); return exec(this.sql, this.args); }
    async run() { return this.all(); }
    async first(column) { const row = (await this.all()).results[0]; return row === undefined ? null : column ? row[column] : row; }
  }
  return {
    prepare: sql => new Statement(sql),
    /** 幾句一起做：有一句失敗就全部不算 */
    async batch(list) {
      await pause();
      db.exec('BEGIN IMMEDIATE');
      try { const out = list.map(s => exec(s.sql, s.args)); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
    async exec(sql) { db.exec(sql); return { count: 0, duration: 0 }; },
    close() { db.close(); },
    raw: db,
  };
}
/** 把 migrations 資料夾裡還沒跑過的 .sql 照檔名順序跑一遍（跑過的記在 d1_migrations，跟 wrangler 一樣） */
export function migrate(d1, dir = path.join(HERE, 'migrations')) {
  const db = d1.raw;
  db.exec('CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)');
  const done = new Set(db.prepare('SELECT name FROM d1_migrations').all().map(r => r.name));
  for (const name of fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort()) {
    if (done.has(name)) continue;
    db.exec('BEGIN');
    try { db.exec(fs.readFileSync(path.join(dir, name), 'utf8')); db.prepare('INSERT INTO d1_migrations (name) VALUES (?)').run(name); db.exec('COMMIT'); }
    catch (e) { db.exec('ROLLBACK'); throw e; }
  }
}

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.webmanifest': 'application/manifest+json; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.ico': 'image/x-icon', '.mp4': 'video/mp4',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.pdf': 'application/pdf',
};
/** 靜態檔案（env.ASSETS 的替身）：root 資料夾裡的檔案，/ 給 index.html；檔名可以是中文 */
export function openAssets(root) {
  const base = root ? path.resolve(root) : null;
  const text = (status, body) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  return {
    async fetch(request) {
      if (request.method !== 'GET' && request.method !== 'HEAD') return text(405, 'Method Not Allowed');
      let name;
      try { name = decodeURIComponent(new URL(request.url).pathname); } catch (e) { return text(400, 'Bad Request'); }
      if (!base || name.includes('\0')) return text(404, 'Not Found');
      let file = path.join(base, name);
      if (file !== base && !file.startsWith(base + path.sep)) return text(404, 'Not Found');   // 不能跑到資料夾外面
      try {
        if (fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
        const body = fs.readFileSync(file);
        return new Response(request.method === 'HEAD' ? null : body, { status: 200, headers: { 'content-type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream', 'content-length': String(body.length), 'cache-control': 'no-cache' } });
      } catch (e) { return text(404, 'Not Found'); }
    },
  };
}

/** R2（env.VIDEOS）的替身：只做伺服器用到的 put、get（可以要一段）、head、delete、list（prefix、cursor、limit）。dir 不給就放在記憶體裡 */
export function openBucket(dir) {
  const mem = new Map();
  if (dir) fs.mkdirSync(dir, { recursive: true });
  const fileOf = key => path.join(dir, encodeURIComponent(key));
  const load = key => {
    if (!dir) return mem.get(key) || null;
    try { return { body: fs.readFileSync(fileOf(key)), ...JSON.parse(fs.readFileSync(fileOf(key) + '.json', 'utf8')) }; } catch (e) { return null; }
  };
  const meta = (key, o) => ({ key, size: o.body.length, httpEtag: `"${o.etag}"`, etag: o.etag, httpMetadata: { contentType: o.type }, customMetadata: o.custom || {}, uploaded: new Date(o.at) });
  const keys = () => (dir ? fs.readdirSync(dir).filter(f => !f.endsWith('.json')).map(decodeURIComponent) : [...mem.keys()]).sort();
  return {
    async put(key, value, opts = {}) {
      const body = value == null ? Buffer.alloc(0) : value instanceof ReadableStream ? Buffer.from(await new Response(value).arrayBuffer()) : Buffer.from(value instanceof ArrayBuffer ? new Uint8Array(value) : value);
      const o = { body, type: (opts.httpMetadata && opts.httpMetadata.contentType) || 'application/octet-stream', etag: String(Date.now()) + body.length, at: Date.now(), custom: opts.customMetadata || {} };
      if (dir) { fs.writeFileSync(fileOf(key), body); fs.writeFileSync(fileOf(key) + '.json', JSON.stringify({ type: o.type, etag: o.etag, at: o.at, custom: o.custom })); } else mem.set(key, o);
      return meta(key, o);
    },
    async head(key) { const o = load(key); return o ? meta(key, o) : null; },
    async get(key, opts = {}) {
      const o = load(key); if (!o) return null;
      const r = opts.range, part = r ? o.body.subarray(r.offset, r.offset + r.length) : o.body;
      return { ...meta(key, o), range: r || undefined, body: new Response(part).body, arrayBuffer: async () => part.buffer.slice(part.byteOffset, part.byteOffset + part.length) };
    },
    async delete(key) { for (const k of [].concat(key)) { if (dir) { fs.rmSync(fileOf(k), { force: true }); fs.rmSync(fileOf(k) + '.json', { force: true }); } else mem.delete(k); } },
    async list({ prefix = '', cursor, limit = 1000, delimiter, include = [] } = {}) {   // include 沒寫的那幾種資料不給，跟真的 R2 一樣
      const all = keys().filter(k => k.startsWith(prefix) && !(delimiter && k.slice(prefix.length).includes(delimiter))), from = cursor ? Number(cursor) : 0, page = all.slice(from, from + limit);
      const objects = page.map(k => { const o = meta(k, load(k)); for (const x of ['httpMetadata', 'customMetadata']) if (!include.includes(x)) delete o[x]; return o; });
      return { objects, truncated: from + limit < all.length, cursor: from + limit < all.length ? String(from + limit) : undefined, delimitedPrefixes: [] };
    },
  };
}

/** 開始聽。回傳 { server, db, url, close() } */
export function serve({ port, site, db: file = ':memory:', r2, migrations = true, env: extra = {} } = {}) {
  const db = openDb(file);
  if (migrations) migrate(db);
  const e = process.env;
  const env = { DB: db, ASSETS: openAssets(site), VIDEOS: openBucket(r2), GOOGLE_CLIENT_ID: e.GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET: e.GOOGLE_CLIENT_SECRET, TIMEZONE: e.TIMEZONE || 'Asia/Taipei',
    DEV_LOGIN: e.DEV_LOGIN, GOOGLE_AUTH_URL: e.GOOGLE_AUTH_URL, GOOGLE_TOKEN_URL: e.GOOGLE_TOKEN_URL, VIDEO_MAX: e.VIDEO_MAX, VIDEO_CAP: e.VIDEO_CAP,
    STRAVA_CLIENT_ID: e.STRAVA_CLIENT_ID, STRAVA_CLIENT_SECRET: e.STRAVA_CLIENT_SECRET, STRAVA_VERIFY_TOKEN: e.STRAVA_VERIFY_TOKEN, STRAVA_SUBSCRIPTION_ID: e.STRAVA_SUBSCRIPTION_ID, STRAVA_URL: e.STRAVA_URL, PUSH_TEST_HOST: e.PUSH_TEST_HOST, ...extra };
  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '';
      if (!/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(host)) { res.writeHead(421, { 'content-type': 'text/plain' }).end('這個伺服器只給這台電腦自己用'); return; }
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 100 * 1024 * 1024) { res.writeHead(413).end(); return; } chunks.push(c); }   // 跟 Workers 一樣：一個請求最多 100 MB（影片）
      const headers = new Headers();
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1]);
      const init = { method: req.method, headers };
      if (req.method !== 'GET' && req.method !== 'HEAD') init.body = Buffer.concat(chunks);
      const box = { n: 0 }, later = [];
      const ctx = { waitUntil: p => { later.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
      const out = await counter.run(box, async () => { const r = await worker.fetch(new Request(`http://${host}${req.url}`, init), env, ctx); await Promise.all(later); return r; });
      const body = Buffer.from(await out.arrayBuffer());
      const head = {};
      out.headers.forEach((v, k) => { if (k !== 'set-cookie') head[k] = v; });
      const cookies = out.headers.getSetCookie();
      if (cookies.length) head['set-cookie'] = cookies;
      head['x-d1-statements'] = String(box.n);
      res.writeHead(out.status, head);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('本機伺服器出錯了');
    }
  });
  server.listen(port, '127.0.0.1');
  return { server, db, url: `http://127.0.0.1:${port}`, close: () => new Promise(r => { server.close(() => { db.close(); r(); }); server.closeAllConnections(); }) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const args = process.argv.slice(2), opt = name => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : undefined; };
  const port = Number(opt('port') || 8800), site = opt('site'), file = opt('db') || ':memory:', r2 = opt('r2');
  if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('用法：node server/dev.mjs --port 8800 --site _site [--db 檔案] [--r2 資料夾] [--no-migrations]'); process.exit(2); }
  if (site && !fs.existsSync(site)) { console.error(`找不到資料夾：${site}`); process.exit(2); }
  const s = serve({ port, site, db: file, r2, migrations: !args.includes('--no-migrations') });
  s.server.on('listening', () => console.log(`HomeGym家裡健身（本機）：${s.url}/　資料：${file === ':memory:' ? '記憶體（關掉就沒了）' : file}${site ? '' : '　（沒有給 --site，只有 /api 和 /auth）'}`));
  s.server.on('error', err => { console.error(err.code === 'EADDRINUSE' ? `${port} 這個埠有別的程式在用。` : err); process.exit(1); });
  for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => s.close().then(() => process.exit(0)));
}

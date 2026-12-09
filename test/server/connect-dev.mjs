// 測試用：在這台電腦上把「連接器 + 伺服器」跑起來。
// server/dev.mjs 目前跑的是還沒接上連接器的 server/worker.mjs，所以這裡自己接：connectRoute(...) || worker.fetch(...)。
// （等 worker.mjs 接上連接器之後，這裡先問 connectRoute 也沒有壞處。）
// 資料庫和靜態檔案用的是 server/dev.mjs 的同一套（openDb、migrate、openAssets）；另外自己數每個請求用了幾次查詢。
import http from 'node:http';
import path from 'node:path';
import { AsyncLocalStorage } from 'node:async_hooks';
import { pathToFileURL, fileURLToPath } from 'node:url';

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const imp = p => import(pathToFileURL(path.join(REPO, p)).href);
const dev = await imp('server/dev.mjs'), { default: worker } = await imp('server/worker.mjs'), connectLib = await imp('server/lib/connect.mjs');
export const { createConnect, connectRoute, CONNECT_SCHEMA, patternOk, redirectUrl, PROTOCOLS, REDIRECTS, VERSION, aiName } = connectLib;
export const lib = await imp('server/lib/index.mjs');

const counter = new AsyncLocalStorage();
/** 把資料庫包一層：數查詢的次數，也可以讓它故意出錯。
 * 兩種數法都記：n 是「句數」（batch 裡每一句都算）；q 是「趟數」（一次 batch 算一趟——Cloudflare 免費方案「一個請求最多 50 次查詢」是照這個算的） */
export function counted(inner) {
  const bump = n => { const box = counter.getStore(); if (box) { box.n += n; box.q += 1; } };
  class Statement {
    constructor(st) { this.st = st; }
    bind(...args) { return new Statement(this.st.bind(...args)); }
    async all() { bump(1); return this.st.all(); }
    async run() { bump(1); return this.st.run(); }
    async first(col) { bump(1); return this.st.first(col); }
  }
  const db = {
    fail: null,   // 設成字串的話，下一次查詢丟這個錯
    prepare(sql) { if (db.fail) { const m = db.fail; db.fail = null; throw new Error(m); } return new Statement(inner.prepare(sql)); },
    async batch(list) { if (db.fail) { const m = db.fail; db.fail = null; throw new Error(m); } bump(list.length); return inner.batch(list.map(s => s.st)); },
    exec: sql => inner.exec(sql),
    close: () => inner.close(),
    raw: inner.raw,
  };
  return db;
}

/**
 * 開始聽。connect 不給的話用真的（connectRoute）；給的話是 createConnect(...) 的結果（測試時換掉動作和時鐘）。
 * migrations：true 的話先把 server/migrations 跑過；false 就讓程式自己在第一次用到的時候建表。
 * 回傳 { url, db, env, close(), last }（last.n、last.q 是最後一個請求用了幾句、幾趟查詢；每個回應的 x-d1-statements、x-d1-queries 也有）
 */
export function serve({ port, site, file = ':memory:', migrations = true, env: extra = {}, connect } = {}) {
  const inner = dev.openDb(file);
  if (migrations) dev.migrate(inner);
  const db = counted(inner);
  const env = { DB: db, ASSETS: dev.openAssets(site), TIMEZONE: 'Asia/Taipei', DEV_LOGIN: '1', ...extra };
  const state = { last: { n: 0, q: 0 }, env };
  const entry = async (request, e, ctx) => (await (connect ? connect.route(request, e, ctx) : connectRoute(request, e, ctx))) || worker.fetch(request, e, ctx);
  const server = http.createServer(async (req, res) => {
    try {
      const host = req.headers.host || '';
      const chunks = []; for await (const c of req) chunks.push(c);
      const headers = new Headers();
      for (let i = 0; i < req.rawHeaders.length; i += 2) headers.append(req.rawHeaders[i], req.rawHeaders[i + 1]);
      const init = { method: req.method, headers };
      if (req.method !== 'GET' && req.method !== 'HEAD') init.body = Buffer.concat(chunks);
      const box = { n: 0, q: 0 }, later = [];
      const ctx = { waitUntil: p => { later.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
      const out = await counter.run(box, async () => { const r = await entry(new Request(`http://${host}${req.url}`, init), state.env, ctx); await Promise.all(later); return r; });
      state.last = box;
      const body = Buffer.from(await out.arrayBuffer());
      const head = {};
      out.headers.forEach((v, k) => { if (k !== 'set-cookie') head[k] = v; });
      const cookies = out.headers.getSetCookie();
      if (cookies.length) head['set-cookie'] = cookies;
      head['x-d1-statements'] = String(box.n);
      head['x-d1-queries'] = String(box.q);
      res.writeHead(out.status, head);
      res.end(req.method === 'HEAD' ? undefined : body);
    } catch (err) {
      console.error(err);
      if (!res.headersSent) res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('本機伺服器出錯了');
    }
  });
  const ready = new Promise((ok, no) => { server.once('error', no); server.listen(port, '127.0.0.1', ok); });
  return Object.assign(state, { ready, server, db, url: `http://127.0.0.1:${port}`, close: () => new Promise(r => { server.close(() => { try { db.close(); } catch (e) { /* 已經關了 */ } r(); }); server.closeAllConnections(); }) });
}

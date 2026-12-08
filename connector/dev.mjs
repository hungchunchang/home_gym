#!/usr/bin/env node
// 在自己的電腦上跑 connector（測試用）：node connector/dev.mjs --port 8787
// 設定從環境變數讀：SITE、SECRET，以及選填的 FB_CONFIG、TIMEZONE、REDIRECTS、EMU_AUTH、EMU_FS。只聽 127.0.0.1。
import http from 'node:http';

const args = process.argv.slice(2), at = args.indexOf('--port');
const port = Number(at >= 0 ? args[at + 1] : process.env.PORT || 8787);
if (!Number.isInteger(port) || port < 1 || port > 65535) { console.error('--port 後面要接 1 到 65535 的數字'); process.exit(1); }

let worker;
try { worker = (await import('./worker.mjs')).default; }
catch (e) { console.error('connector 起不來：' + (e && e.message || e)); process.exit(1); }

const server = http.createServer(async (req, res) => {
  try {
    const chunks = []; for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks), headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) { if (Array.isArray(v)) v.forEach(x => headers.append(k, x)); else if (v != null) headers.set(k, v); }
    const request = new Request(`http://${req.headers.host || '127.0.0.1:' + port}${req.url}`, { method: req.method, headers, body: body.length && req.method !== 'GET' && req.method !== 'HEAD' ? body : undefined });
    const out = await worker.fetch(request, process.env);
    const h = {}; out.headers.forEach((v, k) => { h[k] = v; });
    res.writeHead(out.status, h); res.end(Buffer.from(await out.arrayBuffer()));
  } catch (e) { res.writeHead(500, { 'content-type': 'application/json' }); res.end('{"error":"server_error"}'); }
});
server.on('error', e => { console.error('connector 起不來：' + e.message); process.exit(1); });
server.listen(port, '127.0.0.1', () => {
  console.log(`運動筆記 connector（本機）：http://127.0.0.1:${port}/mcp`);
  if (!process.env.SITE || String(process.env.SECRET || '').length < 32) console.log('還沒設定 SITE 和 SECRET（至少 32 個字），現在所有請求都會被擋下來。');
});

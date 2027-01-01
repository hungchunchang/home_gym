/* server/（放在 Cloudflare 上的那一支）的檢查：把它用 server/dev.mjs 在這台電腦上跑起來，從外面打 HTTP 看每一件事對不對。
   用法：node test/server/server.js     環境變數：PORT_BASE（預設 9300）
   用到的埠：PORT_BASE+1（主要的）、+2（沒開測試登入、沒跑 migrations）、+3、+4（同一行程裡開的；+4 是影片）、+9（假的 Google）。資料庫放在系統暫存資料夾。
   Google 是假的，所以這裡沒有任何東西連到外面。有一項不對就以非 0 結束。 */
const fs = require('fs'), path = require('path'), http = require('http'), crypto = require('crypto'), os = require('os');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');
const { DatabaseSync } = require('node:sqlite');

const ROOT = path.resolve(__dirname, '..', '..');
const PB = +(process.env.PORT_BASE || 9300);
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-server-'));
const MAIN = 'http://127.0.0.1:' + (PB + 1), BARE = 'http://127.0.0.1:' + (PB + 2), GOOGLE = 'http://127.0.0.1:' + (PB + 9);
const DBFILE = path.join(TMP, 'server.db'), SITE = path.join(TMP, 'site');
const CLIENT_ID = 'test-client', CLIENT_SECRET = 'test-secret';
const FAILED = '/#/settings?login=failed';
const STAMP = { $serverTime: true };

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 900)); }
}
const b64u = buf => Buffer.from(buf).toString('base64url');
const sha256 = text => crypto.createHash('sha256').update(text).digest();
const sleep = ms => new Promise(r => setTimeout(r, ms));
const children = [];
const cleanups = [];

/* ---------- 工具 ---------- */
function start(port, args, env) {
  const child = spawn(process.execPath, ['server/dev.mjs', '--port', String(port), ...args], { cwd: ROOT, env: { PATH: process.env.PATH, NODE_NO_WARNINGS: '1', ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
  children.push(child);
  let out = '';
  child.stdout.on('data', d => { out += d; });
  child.stderr.on('data', d => { out += d; });
  return new Promise((ok, bad) => {
    const t = setInterval(() => { if (out.includes('（本機）：http')) { clearInterval(t); ok({ child, out: () => out }); } }, 20);
    child.on('exit', code => { clearInterval(t); bad(new Error(`dev server on ${port} exited (${code}): ${out}`)); });
    setTimeout(() => { clearInterval(t); bad(new Error(`dev server on ${port} did not start: ${out}`)); }, 8000);
  });
}
/** 送一個請求。回傳 { status, j, text, cookies, loc, n（用了幾次資料庫查詢）, attempts, headers } */
async function req(base, method, url, { cookie, bearer, origin, body, type, headers = {} } = {}) {
  const h = { ...headers };
  if (cookie) h.cookie = cookie;
  if (bearer) h.authorization = 'Bearer ' + bearer;
  if (origin) h.origin = origin;
  let payload;
  if (body !== undefined) { payload = typeof body === 'string' ? body : JSON.stringify(body); h['content-type'] = type || 'application/json'; }
  else if (type) h['content-type'] = type;
  const r = await fetch(base + url, { method, headers: h, body: payload, redirect: 'manual' });
  const text = await r.text();
  let j = null; try { j = JSON.parse(text); } catch (e) { /* 不是 JSON */ }
  return { status: r.status, j, text, cookies: r.headers.getSetCookie(), loc: r.headers.get('location'), n: Number(r.headers.get('x-d1-statements')), attempts: Number(r.headers.get('x-hg-attempts')), headers: r.headers,
    code: j && j.error ? j.error.code : null, index: j && j.error ? j.error.index : undefined };
}
const post = (base, url, o) => req(base, 'POST', url, o);
const read = (cookie, ops, o) => post(MAIN, '/api/read', { cookie, body: { ops }, ...o });
const commit = (cookie, writes, o) => post(MAIN, '/api/commit', { cookie, body: { writes }, ...o });
const one = async (cookie, op) => { const r = await read(cookie, [op]); return r.status === 200 ? r.j.results[0] : { error: r.code }; };
const getData = async (cookie, p) => { const d = await one(cookie, { get: p }); return d && d.data; };
const pick = (cookies, name) => { const c = (cookies || []).find(x => x.startsWith(name + '=')); return c || null; };
const pair = c => (c ? c.split(';')[0] : null);
async function login(sub, email, name = sub, verified = true, base = MAIN) {
  const r = await post(base, '/api/dev/login', { body: { sub, email, name, verified } });
  if (r.status !== 200) throw new Error('dev login failed: ' + r.status + ' ' + r.text);
  return pair(pick(r.cookies, 'hg_s'));
}
/** 直接看資料庫（另一個連線；伺服器那個行程照常跑） */
function sql() { const db = new DatabaseSync(DBFILE); db.exec('PRAGMA busy_timeout = 5000'); return db; }
function withSql(fn) { const db = sql(); try { return fn(db); } finally { db.close(); } }

/* ---------- 假的 Google：只有「拿授權碼換身分」那一個網址；「登入畫面」由這個測試自己扮演瀏覽器 ---------- */
const google = { codes: new Map(), seen: [] };
const jwt = claims => `${b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64u(JSON.stringify(claims))}.${b64u('not-a-real-signature')}`;
function startGoogle() {
  const server = http.createServer(async (rq, rs) => {
    const chunks = []; for await (const c of rq) chunks.push(c);
    const u = new URL(rq.url, GOOGLE), send = (status, o) => { rs.writeHead(status, { 'content-type': 'application/json' }); rs.end(JSON.stringify(o)); };
    if (u.pathname !== '/token' || rq.method !== 'POST') return send(404, { error: 'not_found' });
    const f = new URLSearchParams(Buffer.concat(chunks).toString());
    google.seen.push({ type: rq.headers['content-type'], form: Object.fromEntries(f) });
    const c = google.codes.get(f.get('code'));
    if (!c) return send(400, { error: 'invalid_grant' });
    if (c.http) return send(c.http, { error: 'server_error' });
    const pkce = b64u(sha256(f.get('code_verifier') || '')) === c.challenge;
    if (f.get('client_id') !== CLIENT_ID || f.get('client_secret') !== CLIENT_SECRET || f.get('grant_type') !== 'authorization_code' || f.get('redirect_uri') !== c.redirect || !pkce)
      return send(400, { error: 'invalid_grant', error_description: pkce ? 'bad client' : 'bad code_verifier' });
    const now = Math.floor(Date.now() / 1000);
    send(200, { access_token: 'at-' + f.get('code'), token_type: 'Bearer', expires_in: 3599, scope: 'openid email profile',
      id_token: jwt({ iss: 'https://accounts.google.com', aud: CLIENT_ID, azp: CLIENT_ID, sub: '109876543210', email: 'Coach@Example.com', email_verified: true, name: '王教練', picture: 'https://lh3.example/photo.jpg', iat: now, exp: now + 3600, nonce: c.nonce, ...c.claims }) });
  });
  return new Promise(ok => server.listen(PB + 9, '127.0.0.1', () => ok(server)));
}
let codeSeq = 0;
/** 按「用 Google 登入」：回傳瀏覽器這時候手上有的東西 */
async function begin(back, base = MAIN) {
  const r = await req(base, 'GET', '/auth/google/start' + (back === undefined ? '' : '?back=' + encodeURIComponent(back)));
  const to = r.loc ? new URL(r.loc) : null, q = to ? to.searchParams : new URLSearchParams();
  return { r, to, q, state: q.get('state'), challenge: q.get('code_challenge'), nonce: q.get('nonce'), redirect: q.get('redirect_uri'), flowCookie: pick(r.cookies, 'hg_o'), flow: pair(pick(r.cookies, 'hg_o')) };
}
/** Google 那邊按了同意，轉回來。opts：claims（身分裡要改的地方）、http（換身分的時候 Google 回這個狀態碼）、state、cookie（瀏覽器帶回來的）、query */
async function finish(b, { claims, http: status, state, cookie, noCode, query = '' } = {}, base = MAIN) {
  const code = 'code' + (++codeSeq);
  google.codes.set(code, { challenge: b.challenge, nonce: b.nonce, redirect: b.redirect, claims, http: status });
  const q = new URLSearchParams({ state: state === undefined ? b.state : state }); if (!noCode) q.set('code', code);
  return req(base, 'GET', `/auth/google/callback?${q}${query}`, { cookie: cookie === undefined ? b.flow : cookie || undefined });
}
const isFailed = r => r.status === 302 && r.loc === FAILED && !pick(r.cookies, 'hg_s');
/** 自己做一個「開始登入的紀錄」（知道用戶端密碼才簽得出來） */
function forgeFlow(o) {
  const text = b64u(JSON.stringify(o));
  return `hg_o=${text}.${b64u(crypto.createHmac('sha256', CLIENT_SECRET).update(text).digest())}`;
}

(async () => {
  fs.mkdirSync(TMP, { recursive: true });
  for (const f of [DBFILE, DBFILE + '-wal', DBFILE + '-shm']) fs.rmSync(f, { force: true });
  fs.rmSync(SITE, { recursive: true, force: true });
  fs.mkdirSync(path.join(SITE, '圖示'), { recursive: true });
  fs.writeFileSync(path.join(SITE, 'index.html'), '<!doctype html><title>運動筆記</title><p>首頁</p>');
  fs.writeFileSync(path.join(SITE, '運動筆記.html'), '<!doctype html><title>運動筆記</title><p>中文檔名</p>');
  fs.writeFileSync(path.join(SITE, '圖示', '動作庫.js'), 'window.LIB = "動作庫";');
  fs.writeFileSync(path.join(TMP, 'secret-outside-site.txt'), 'outside');

  /* ==================== 0. 檔案本身 ==================== */
  const libDir = path.join(ROOT, 'server', 'lib');
  const sources = [path.join(ROOT, 'server', 'worker.mjs'), ...fs.readdirSync(libDir).filter(f => f.endsWith('.mjs')).map(f => path.join(libDir, f))];
  const nodeOnly = /\bnode:|\brequire\s*\(|\bprocess\.|\bBuffer\b|__dirname|__filename|\bsetImmediate\b|\bglobal\./;
  const bad = sources.filter(f => nodeOnly.test(fs.readFileSync(f, 'utf8')));
  check('Z1 nothing in server/lib or worker.mjs uses a Node-only API', sources.length >= 10 && bad.length === 0, bad.map(f => path.basename(f)));
  const imports = sources.flatMap(f => [...fs.readFileSync(f, 'utf8').matchAll(/(?:from|import)\s+['"]([^'"]+)['"]/g)].map(m => m[1]));
  check('Z2 and they import nothing but each other and the shared cli/lib actions (no packages)', imports.length > 5 && imports.every(s => /^(\.\/|\.\.\/\.\.\/cli\/lib\/)[\w./-]+\.mjs$/.test(s)), imports.filter(s => !/^(\.\/|\.\.\/\.\.\/cli\/lib\/)[\w./-]+\.mjs$/.test(s)));
  const lib = await import(pathToFileURL(path.join(libDir, 'index.mjs')).href);
  const dev = await import(pathToFileURL(path.join(ROOT, 'server', 'dev.mjs')).href);
  const worker = (await import(pathToFileURL(path.join(ROOT, 'server', 'worker.mjs')).href)).default;
  const migration = fs.readFileSync(path.join(ROOT, 'server', 'migrations', '0001_init.sql'), 'utf8').split('\n').filter(l => l && !l.startsWith('--')).join('\n');
  check('Z3 the migration file is the same schema the Worker creates by itself', migration === lib.SCHEMA.map(s => s + ';').join('\n'));
  const toml = fs.readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8');
  const tomlOk = /^name = "home-gym"$/m.test(toml) && /^main = "server\/worker\.mjs"$/m.test(toml) && /^compatibility_date = "\d{4}-\d{2}-\d{2}"$/m.test(toml)
    && /\[assets\]\ndirectory = "_site"\nbinding = "ASSETS"\nnot_found_handling = "404-page"\nrun_worker_first = \[(.*)\]/.test(toml)
    && ['/api/*', '/auth/*', '/mcp', '/mcp/*', '/authorize', '/token', '/register', '/.well-known/*'].every(p => toml.includes(`"${p}"`))
    && /\[\[d1_databases\]\]\nbinding = "DB"\n/.test(toml) && /^migrations_dir = "server\/migrations"$/m.test(toml);
  check('Z4 wrangler.toml: name, entry, assets (Worker first only for the dynamic paths), D1 binding with its migrations folder', tomlOk);
  const tracked = [path.join(ROOT, 'wrangler.toml'), path.join(ROOT, 'server', 'dev.mjs'), path.join(ROOT, 'server', 'migrations', '0001_init.sql'), ...sources];
  // Muse 驗證網站的代碼（wrangler.toml 的 MUSE_CHALLENGE）是公開的：網址上本來就看得到，不算外洩，檢查前先拿掉那一行
  const leaks = tracked.filter(f => /database_id|account_id|[0-9a-f]{32}|[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-|apps\.googleusercontent|GOCSPX|AIza|@gmail\.com|[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev|home-gym-\d|firebaseapp|web\.app/i.test(fs.readFileSync(f, 'utf8').replace(/^MUSE_CHALLENGE = "[0-9a-f, ]*"$/m, '')));
  check('Z5 no account id, database id, client id, secret or project name in any of the files', leaks.length === 0, leaks.map(f => path.basename(f)));

  /* ==================== 開伺服器 ==================== */
  const googleServer = await startGoogle(); cleanups.push(() => new Promise(r => googleServer.close(r)));
  const main = await start(PB + 1, ['--site', SITE, '--db', DBFILE], { DEV_LOGIN: '1', GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET, GOOGLE_AUTH_URL: GOOGLE + '/auth', GOOGLE_TOKEN_URL: GOOGLE + '/token', TIMEZONE: 'Asia/Taipei' });
  check('S0 node server/dev.mjs --port N --site DIR --db FILE starts and says where it is', new RegExp('http://127\\.0\\.0\\.1:' + (PB + 1) + '/').test(main.out()), main.out());
  await start(PB + 2, ['--no-migrations'], {});   // 沒有測試登入、沒有設 Google、資料表還沒建

  /* ==================== 1. 靜態檔案 ==================== */
  let r = await req(MAIN, 'GET', '/');
  check('F1 / serves index.html as HTML', r.status === 200 && r.text.includes('首頁') && /^text\/html; charset=utf-8$/i.test(r.headers.get('content-type')), [r.status, r.headers.get('content-type')]);
  r = await req(MAIN, 'GET', '/' + encodeURIComponent('運動筆記.html'));
  check('F2 a file with a Chinese name', r.status === 200 && r.text.includes('中文檔名') && /text\/html/.test(r.headers.get('content-type')), r.status);
  r = await req(MAIN, 'GET', `/${encodeURIComponent('圖示')}/${encodeURIComponent('動作庫.js')}`);
  check('F3 a Chinese-named script in a Chinese-named folder, served as JavaScript in UTF-8', r.status === 200 && r.text === 'window.LIB = "動作庫";' && /^text\/javascript; charset=utf-8$/i.test(r.headers.get('content-type')), [r.status, r.headers.get('content-type')]);
  r = await req(MAIN, 'GET', '/nope.html');
  check('F4 a missing file is 404', r.status === 404, r.status);
  const rawGet = (p, host) => new Promise(ok => { const q = http.request({ host: '127.0.0.1', port: PB + 1, path: p, method: 'GET', headers: host ? { host } : {} }, rs => { let t = ''; rs.on('data', d => { t += d; }); rs.on('end', () => ok({ status: rs.statusCode, text: t })); }); q.end(); });
  const escapes = await Promise.all(['/../secret-outside-site.txt', '/..%2Fsecret-outside-site.txt', '/%2e%2e/secret-outside-site.txt', '/圖示/../../secret-outside-site.txt'.replace(/[^/.a-z-]/g, encodeURIComponent)].map(p => rawGet(p)));
  check('F5 nothing outside the site folder can be fetched', escapes.every(x => x.status === 404 && !x.text.includes('outside')), escapes.map(x => x.status));
  r = await rawGet('/%E0%A4%A');
  check('F6 a badly encoded path is refused, not a crash', r.status === 400, r.status);
  r = await req(MAIN, 'HEAD', '/');
  check('F7 HEAD works and has no body', r.status === 200 && r.text === '', [r.status, r.text.length]);
  r = await post(MAIN, '/index.html', { body: {} });
  check('F8 posting to a static file is refused', r.status === 405, r.status);
  r = await rawGet('/', 'evil.example');
  check('F9 the dev server answers only for this computer (another Host name is refused)', r.status === 421, r.status);
  r = await req(MAIN, 'GET', '/api/nope');
  check('F10 an unknown /api path is a JSON 404, not a file', r.status === 404 && r.code === 'not-found', [r.status, r.text]);

  /* ==================== 2. 我是誰、測試登入 ==================== */
  r = await req(MAIN, 'GET', '/api/me');
  check('M1 /api/me when not signed in: 200 { user: null }, never cached', r.status === 200 && r.j.user === null && r.headers.get('cache-control') === 'no-store', [r.status, r.text, r.headers.get('cache-control')]);
  r = await post(BARE, '/api/dev/login', { body: { sub: 'x', email: 'x@example.com', name: 'x' } });
  check('M2 the test login does not exist unless DEV_LOGIN=1', r.status === 404, r.status);
  r = await req(BARE, 'GET', '/api/me');
  check('M3 a server started with no settings at all still answers /api/me', r.status === 200 && r.j.user === null, [r.status, r.text]);
  r = await post(MAIN, '/api/dev/login', { body: { sub: 'uO', email: 'o@example.com', name: '阿宏' } });
  const oCookie = pick(r.cookies, 'hg_s'), O = pair(oCookie);
  check('M4 the test login sets the session cookie: HttpOnly, SameSite=Lax, Path=/, 180 days; no Secure on http://127.0.0.1',
    r.status === 200 && !!oCookie && /; HttpOnly/.test(oCookie) && /; SameSite=Lax/.test(oCookie) && /; Path=\/(;|$)/.test(oCookie) && /; Max-Age=15552000/.test(oCookie) && !/Secure/i.test(oCookie), oCookie);
  r = await req(MAIN, 'GET', '/api/me', { cookie: O });
  check('M5 /api/me with the cookie: uid, email, name, photo and nothing else', r.status === 200 && JSON.stringify(r.j) === JSON.stringify({ user: { uid: 'uO', email: 'o@example.com', name: '阿宏', photo: '' } }), r.text);
  r = await req(MAIN, 'GET', '/api/me', { cookie: 'hg_s=not-a-real-session' });
  check('M6 a made-up cookie is nobody', r.status === 200 && r.j.user === null, r.text);
  r = await post(MAIN, '/api/read', { body: { ops: [{ get: 'family/main' }] } });
  check('M7 reading without signing in: 401 unauthenticated', r.status === 401 && r.code === 'unauthenticated', [r.status, r.text]);
  r = await post(MAIN, '/api/commit', { body: { writes: [] } });
  check('M8 writing without signing in: 401 unauthenticated', r.status === 401 && r.code === 'unauthenticated', [r.status, r.text]);
  check('M9 the database keeps a hash of the session, not the cookie value',
    withSql(db => { const rows = db.prepare('SELECT h FROM sessions').all().map(x => x.h); const v = O.split('=')[1]; return rows.length >= 1 && !rows.includes(v) && rows.includes(sha256(v).toString('hex')); }));

  /* ==================== 3. 用 Google 登入 ==================== */
  let b = await begin('/#/train');
  const flowC = b.flowCookie || '';
  check('G1 start: 302 to Google\'s sign-in with the code flow, openid email profile, select_account, state, nonce and a PKCE S256 challenge',
    b.r.status === 302 && b.r.loc.startsWith(GOOGLE + '/auth?') && b.q.get('client_id') === CLIENT_ID && b.q.get('response_type') === 'code' && b.q.get('scope') === 'openid email profile'
    && b.q.get('prompt') === 'select_account' && b.q.get('code_challenge_method') === 'S256' && (b.state || '').length >= 20 && (b.challenge || '').length === 43 && (b.nonce || '').length >= 16
    && b.redirect === MAIN + '/auth/google/callback', b.r.loc);
  check('G2 start: what must be remembered is in a short-lived HttpOnly cookie, sent only to /auth/google',
    /; HttpOnly/.test(flowC) && /; SameSite=Lax/.test(flowC) && /; Max-Age=600/.test(flowC) && /; Path=\/auth\/google(;|$)/.test(flowC), flowC);
  check('G3 start: the client secret and the PKCE verifier are not in the redirect', !b.r.loc.includes(CLIENT_SECRET) && !b.r.loc.includes('code_verifier'));
  google.seen.length = 0;
  r = await finish(b);
  const gCookie = pick(r.cookies, 'hg_s'), G = pair(gCookie);
  check('G4 callback: signed in, sent back to where the person was', r.status === 302 && r.loc === '/#/train' && !!gCookie, [r.status, r.loc, r.cookies]);
  check('G5 callback: session cookie flags, and the sign-in cookie is cleared',
    !!gCookie && /; HttpOnly/.test(gCookie) && /; SameSite=Lax/.test(gCookie) && /; Path=\/(;|$)/.test(gCookie) && /; Max-Age=15552000/.test(gCookie) && /^hg_o=;.*Max-Age=0/.test(pick(r.cookies, 'hg_o') || ''), r.cookies);
  const seen = google.seen[0] || { form: {} };
  check('G6 the code was exchanged at the token endpoint with the secret, the same redirect address and the PKCE verifier',
    google.seen.length === 1 && /^application\/x-www-form-urlencoded/.test(seen.type) && seen.form.grant_type === 'authorization_code' && seen.form.client_secret === CLIENT_SECRET
    && seen.form.redirect_uri === MAIN + '/auth/google/callback' && b64u(sha256(seen.form.code_verifier || '')) === b.challenge, seen);
  r = await req(MAIN, 'GET', '/api/me', { cookie: G });
  check('G7 the account is the Google one: uid is the Google sub, with email, name and photo',
    JSON.stringify(r.j) === JSON.stringify({ user: { uid: '109876543210', email: 'Coach@Example.com', name: '王教練', photo: 'https://lh3.example/photo.jpg' } }), r.text);
  b = await begin('/#/train'); r = await finish(b, { state: 'wrong-state' });
  check('G9 a wrong state is refused', isFailed(r), [r.status, r.loc]);
  b = await begin(); r = await finish(b, { cookie: null });
  check('G10 without the cookie from the start it is refused', isFailed(r), [r.status, r.loc]);
  b = await begin(); const other = await begin(); r = await finish(b, { cookie: other.flow });
  check('G11 the cookie from a different sign-in attempt is refused', isFailed(r), [r.status, r.loc]);
  b = await begin(); const parts = b.flow.slice('hg_o='.length).split('.');
  const tampered = JSON.parse(Buffer.from(parts[0], 'base64url').toString()); tampered.b = '/#/elsewhere';
  r = await finish(b, { cookie: `hg_o=${b64u(JSON.stringify(tampered))}.${parts[1]}` });
  check('G12 a cookie that was altered is refused', isFailed(r), [r.status, r.loc]);
  b = await begin();
  r = await finish(b, { cookie: forgeFlow({ s: b.state, v: 'x'.repeat(43), n: b.nonce, b: '/', t: Date.now() }) });
  check('G13 a wrong PKCE verifier is refused (Google will not exchange the code)', isFailed(r) && google.seen[google.seen.length - 1].form.code_verifier === 'x'.repeat(43), [r.status, r.loc]);
  r = await finish(b, { cookie: forgeFlow({ s: b.state, v: 'x', n: b.nonce, b: '/', t: Date.now() - 11 * 60000 }) });
  check('G14 a sign-in started more than ten minutes ago is refused', isFailed(r), [r.status, r.loc]);
  for (const [name, claims] of [['G15 an account whose email is not verified is refused', { email_verified: false }], ['G16 an identity issued for another app (aud) is refused', { aud: 'someone-else' }],
    ['G17 an identity from another issuer (iss) is refused', { iss: 'https://evil.example' }], ['G18 an identity that has expired is refused', { exp: Math.floor(Date.now() / 1000) - 5 }],
    ['G19 an identity with a different nonce is refused', { nonce: 'another-nonce' }], ['G20 an identity without a usable account id is refused', { sub: 'a/b' }], ['G21 an identity without an email is refused', { email: undefined }]]) {
    b = await begin(); r = await finish(b, { claims });
    check(name, isFailed(r), [r.status, r.loc, r.cookies]);
  }
  b = await begin(); r = await finish(b, { http: 500 });
  check('G22 Google answering with an error is a failed sign-in, not a crash', isFailed(r), [r.status, r.loc]);
  b = await begin(); r = await finish(b, { noCode: true, query: '&error=access_denied' });
  check('G23 the person pressing "cancel" at Google is a failed sign-in', isFailed(r), [r.status, r.loc]);
  const backs = [];
  for (const back of [undefined, '//evil.example/x', 'https://evil.example/', '/\\evil.example', 'javascript:alert(1)', '/ok?x=1#/records']) { b = await begin(back); r = await finish(b); backs.push(r.loc); }
  check('G24 "back" only ever leads to a path on this site', JSON.stringify(backs) === JSON.stringify(['/', '/', '/', '/', '/', '/ok?x=1#/records']), backs);
  r = await req(BARE, 'GET', '/auth/google/start');
  check('G25 with Google not configured, pressing sign-in is a failed sign-in, not a crash', r.status === 302 && r.loc === FAILED, [r.status, r.loc]);

  // 不是在這台電腦上的網址（正式的網站）：直接叫 Worker，不經過 HTTP
  const memDb = dev.openDb(); dev.migrate(memDb); cleanups.push(async () => memDb.close());
  const prodEnv = { DB: memDb, ASSETS: { fetch: async () => new Response('a static file', { status: 200 }) }, GOOGLE_CLIENT_ID: CLIENT_ID, GOOGLE_CLIENT_SECRET: CLIENT_SECRET, DEV_LOGIN: '1', GOOGLE_AUTH_URL: GOOGLE + '/auth', GOOGLE_TOKEN_URL: GOOGLE + '/token' };
  const prod = (url, init) => worker.fetch(new Request('https://gym.example' + url, init), prodEnv, { waitUntil() {} });
  let p = await prod('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub: 'x', email: 'x@example.com' }) });
  check('P1 on a real host the test login does not exist even if DEV_LOGIN=1 was left on', p.status === 404, p.status);
  p = await prod('/auth/google/start?back=%2F%23%2Ftrain');
  const pTo = new URL(p.headers.get('location')), pFlow = p.headers.getSetCookie().find(c => c.startsWith('hg_o=')) || '';
  check('P2 on a real host sign-in goes to the real Google, whatever the test overrides say', pTo.origin + pTo.pathname === 'https://accounts.google.com/o/oauth2/v2/auth' && pTo.searchParams.get('redirect_uri') === 'https://gym.example/auth/google/callback', p.headers.get('location'));
  check('P3 on a real host the sign-in cookie is Secure', /; Secure/.test(pFlow) && /; HttpOnly/.test(pFlow), pFlow);
  const realFetch = globalThis.fetch; let asked = null;
  globalThis.fetch = async (url, init) => {   // 把「跟 Google 換身分」接起來，看它是不是真的去問 Google 的網址
    asked = String(url); const f = new URLSearchParams(init.body), now = Math.floor(Date.now() / 1000);
    return new Response(JSON.stringify({ id_token: jwt({ iss: 'accounts.google.com', aud: CLIENT_ID, sub: '555', email: 'p@example.com', email_verified: 'true', name: 'P', exp: now + 600, nonce: pTo.searchParams.get('nonce'), v: f.get('code_verifier') }) }), { status: 200, headers: { 'content-type': 'application/json' } });
  };
  try { p = await prod(`/auth/google/callback?code=abc&state=${pTo.searchParams.get('state')}`, { headers: { cookie: pFlow.split(';')[0] } }); } finally { globalThis.fetch = realFetch; }
  const pSession = p.headers.getSetCookie().find(c => c.startsWith('hg_s=')) || '';
  check('P4 on a real host the code is exchanged at the real Google token endpoint', asked === 'https://oauth2.googleapis.com/token', asked);
  check('P5 on a real host the session cookie is Secure, HttpOnly, SameSite=Lax', p.status === 302 && p.headers.get('location') === '/#/train' && /; Secure/.test(pSession) && /; HttpOnly/.test(pSession) && /; SameSite=Lax/.test(pSession), [p.status, pSession]);
  p = await prod('/some/page.html'); const pText = await p.text();
  check('P6 everything that is not /api or /auth goes to the static files', p.status === 200 && pText === 'a static file', pText);
  p = await prod('/auth/logout', { method: 'POST', headers: { cookie: pSession.split(';')[0], 'content-type': 'application/json', origin: 'https://gym.example' }, body: '{}' });
  check('P7 on a real host, signing out clears the cookie (Secure too)', p.status === 200 && /^hg_s=;.*Secure.*Max-Age=0|^hg_s=;.*Max-Age=0.*Secure/.test(p.headers.getSetCookie()[0] || ''), p.headers.getSetCookie());

  /* ==================== 4. 別的網站借不到登入狀態、登出 ==================== */
  await commit(O, [{ set: 'family/main', data: { owner: 'uO', emails: ['o@example.com', 'c@example.com', 'coach@example.com', 's1@example.com', ...Array.from({ length: 20 }, (_, i) => `j${i}@example.com`)] } }]);
  r = await commit(O, [{ set: 'users/uO/kv/csrf', data: { id: 'csrf', d: '1', _u: 1 } }], { origin: 'http://evil.example' });
  check('X1 a cookie request from another site\'s page (Origin) is refused', r.status === 403 && r.code === 'permission-denied', [r.status, r.text]);
  r = await commit(O, [{ set: 'users/uO/kv/csrf', data: { id: 'csrf', d: '1', _u: 1 } }], { origin: 'http://localhost:' + (PB + 1) });
  check('X2 even one that differs only in the host name', r.status === 403, r.status);
  r = await post(MAIN, '/api/commit', { cookie: O, body: JSON.stringify({ writes: [{ set: 'users/uO/kv/csrf', data: { id: 'csrf', d: '1', _u: 1 } }] }), type: 'text/plain' });
  check('X3 a cookie request that is not JSON (what a plain form can send) is refused', r.status === 400 && r.code === 'invalid-argument', [r.status, r.text]);
  r = await post(MAIN, '/api/commit', { cookie: O, body: 'writes=1', type: 'application/x-www-form-urlencoded' });
  check('X4 a form post is refused', r.status === 400, r.status);
  check('X5 and none of those wrote anything', (await getData(O, 'users/uO/kv/csrf')) === null);
  r = await commit(O, [{ set: 'users/uO/kv/csrf', data: { id: 'csrf', d: '1', _u: 1 } }], { origin: MAIN });
  check('X6 the same request from the site\'s own page goes through', r.status === 200 && r.j.ok === true, [r.status, r.text]);
  r = await read(O, [{ get: 'users/uO/kv/csrf' }], { origin: 'http://evil.example' });
  check('X7 reading with a foreign Origin is refused too', r.status === 403, r.status);
  const tmp = await login('uTmp', 'tmp@example.com');
  r = await post(MAIN, '/auth/logout', { cookie: tmp, body: {}, origin: 'http://evil.example' });
  check('X8 another site cannot sign someone out', r.status === 403 && (await req(MAIN, 'GET', '/api/me', { cookie: tmp })).j.user !== null, r.status);
  r = await post(MAIN, '/auth/logout', { cookie: tmp, body: {} });
  const cleared = pick(r.cookies, 'hg_s') || '';
  check('X9 signing out: { ok: true } and the cookie is cleared', r.status === 200 && r.j.ok === true && /^hg_s=;/.test(cleared) && /Max-Age=0/.test(cleared), [r.status, r.cookies]);
  check('X10 after signing out the old cookie is nobody, and reads are 401', (await req(MAIN, 'GET', '/api/me', { cookie: tmp })).j.user === null && (await read(tmp, [{ get: 'family/main' }])).status === 401);
  r = await post(MAIN, '/auth/logout', { body: {} });
  check('X11 signing out when not signed in is still { ok: true }', r.status === 200 && r.j.ok === true, r.status);
  const exp = await login('uExp', 'exp@example.com');
  withSql(db => db.prepare('UPDATE sessions SET exp = 1000 WHERE h = ?').run(sha256(exp.split('=')[1]).toString('hex')));
  check('X12 a session past its 180 days is nobody', (await req(MAIN, 'GET', '/api/me', { cookie: exp })).j.user === null);

  /* ==================== 5. 個人通行碼 ==================== */
  r = await post(MAIN, '/api/tokens', { cookie: O, body: { label: '我的筆電' } });
  const tok = r.j && r.j.token, tokId = r.j && r.j.id;
  check('T1 create: { id, token }, the token starts with hgp_', r.status === 200 && /^hgp_[A-Za-z0-9_-]{40,}$/.test(tok || '') && !!tokId, r.text);
  check('T2 the database keeps a hash, not the token', withSql(db => { const rows = db.prepare('SELECT h FROM tokens').all().map(x => x.h); return rows.length === 1 && rows[0] === sha256(tok).toString('hex') && !JSON.stringify(db.prepare('SELECT * FROM tokens').all()).includes(tok); }));
  r = await req(MAIN, 'GET', '/api/tokens', { cookie: O });
  check('T3 list: label and dates, no secret', r.status === 200 && r.j.tokens.length === 1 && r.j.tokens[0].id === tokId && r.j.tokens[0].label === '我的筆電' && r.j.tokens[0].created > 0 && !r.text.includes(tok.slice(5)) && !('h' in r.j.tokens[0]), r.text);
  r = await req(MAIN, 'GET', '/api/me', { bearer: tok });
  check('T4 the token signs in as that person (Authorization: Bearer)', r.status === 200 && r.j.user && r.j.user.uid === 'uO', r.text);
  r = await post(MAIN, '/api/read', { bearer: tok, body: { ops: [{ get: 'family/main' }] }, origin: 'http://anywhere.example' });
  check('T5 and reads with it (no cookie, so the Origin does not matter)', r.status === 200 && r.j.results[0].data.owner === 'uO', [r.status, r.text.slice(0, 200)]);
  r = await post(MAIN, '/api/commit', { bearer: tok, body: { writes: [{ set: 'users/uO/kv/bytoken', data: { id: 'bytoken', d: '1', _u: 1, _s: STAMP } }] } });
  check('T6 and writes with it', r.status === 200 && r.j.ok === true, r.text);
  r = await req(MAIN, 'GET', '/api/tokens', { cookie: O });
  check('T7 the list now shows when it was last used', r.j.tokens[0].used > 0, r.text);
  r = await post(MAIN, '/api/tokens', { bearer: tok, body: { label: 'more' } });
  check('T8 a token cannot make more tokens', r.status === 403, r.status);
  r = await req(MAIN, 'GET', '/api/tokens', { bearer: tok });
  check('T9 nor list them', r.status === 403, r.status);
  r = await req(MAIN, 'GET', '/api/me', { bearer: 'hgp_' + 'x'.repeat(43), cookie: O });
  check('T10 a wrong token is nobody, even with a good cookie alongside', r.j.user === null, r.text);
  r = await post(MAIN, '/api/read', { bearer: 'hgp_' + 'x'.repeat(43), body: { ops: [] } });
  check('T11 and reading with it is 401', r.status === 401 && r.code === 'unauthenticated', r.status);
  const C = await login('uC', 'c@example.com', '王教練');
  r = await req(MAIN, 'DELETE', '/api/tokens/' + tokId, { cookie: C, type: 'application/json' });
  check('T12 someone else cannot delete it', r.status === 404 && (await req(MAIN, 'GET', '/api/me', { bearer: tok })).j.user !== null, r.status);
  r = await req(MAIN, 'DELETE', '/api/tokens/' + tokId, { cookie: O, type: 'application/json', origin: 'http://evil.example' });
  check('T13 nor another site through the owner\'s browser', r.status === 403, r.status);
  r = await req(MAIN, 'DELETE', '/api/tokens/' + tokId, { cookie: O, type: 'application/json' });
  check('T14 the owner deletes it', r.status === 200 && r.j.ok === true, r.text);
  check('T15 a deleted token is nobody: /api/me null, reads 401', (await req(MAIN, 'GET', '/api/me', { bearer: tok })).j.user === null && (await post(MAIN, '/api/read', { bearer: tok, body: { ops: [] } })).status === 401);
  r = await req(MAIN, 'DELETE', '/api/tokens/' + tokId, { cookie: O, type: 'application/json' });
  check('T16 deleting it again is 404', r.status === 404 && r.code === 'not-found', r.status);
  const t2 = (await post(MAIN, '/api/tokens', { cookie: O, body: { label: 'cli' } })).j, t3 = (await post(MAIN, '/api/tokens', { cookie: O, body: {} })).j;
  r = await req(MAIN, 'DELETE', '/api/tokens/' + t3.id, { bearer: t2.token });
  check('T17 a token cannot delete another token', r.status === 403, r.status);
  r = await req(MAIN, 'DELETE', '/api/tokens/self', { bearer: t2.token });
  check('T18 but can delete itself (what the command-line tool does on logout)', r.status === 200 && (await req(MAIN, 'GET', '/api/me', { bearer: t2.token })).j.user === null && (await req(MAIN, 'GET', '/api/me', { bearer: t3.token })).j.user !== null, r.status);
  const made = []; for (let i = 0; i < 25; i++) made.push((await post(MAIN, '/api/tokens', { cookie: O, body: { label: 't' + i } })).status);
  check('T19 at most 20 tokens per person', made.filter(s => s === 200).length === 19 && made.slice(19).every(s => s === 400), made);

  /* ==================== 6. 讀和寫 ==================== */
  r = await commit(O, [{ set: 'users/uO', data: { name: '阿宏', email: 'o@example.com', days: ['2026-12-06'], _s: STAMP } }]);
  const t0 = r.j && r.j.time;
  check('W1 set: { ok: true, ids: [null], time }', r.status === 200 && r.j.ok === true && JSON.stringify(r.j.ids) === '[null]' && Number.isInteger(t0) && Math.abs(t0 - Date.now()) < 3600000 * 2, r.text);
  let d = await one(O, { get: 'users/uO' });
  check('W2 read: { id, path, data }; the server time is a plain whole number equal to the commit\'s time', d && d.id === 'uO' && d.path === 'users/uO' && d.data.name === '阿宏' && d.data._s === t0 && Number.isInteger(d.data._s), d);
  await commit(O, [{ set: 'users/uO', data: { photo: 'p', _s: STAMP }, merge: true }]);
  d = await getData(O, 'users/uO');
  check('W3 set with merge keeps the other fields', d.name === '阿宏' && d.photo === 'p' && d.days.length === 1 && d._s > t0, d);
  await commit(O, [{ set: 'users/uO', data: { name: '阿宏', email: 'o@example.com', days: [] } }]);
  d = await getData(O, 'users/uO');
  check('W4 set without merge replaces the whole document', JSON.stringify(Object.keys(d).sort()) === '["days","email","name"]', d);
  await commit(O, [{ update: 'users/uO', data: { days: ['2026-12-07'], _s: STAMP } }]);
  d = await getData(O, 'users/uO');
  check('W5 update changes only the given fields', d.name === '阿宏' && d.days[0] === '2026-12-07' && d._s > 0, d);
  r = await commit(O, [{ update: 'users/uO/plans/none', data: { d: '{}' } }]);
  check('W6 update on a document that does not exist: 404 not-found, with the index', r.status === 404 && r.code === 'not-found' && r.index === 0, r.text);
  await commit(O, [{ set: 'users/uO/kv/tags', data: { id: 'tags', list: ['a', 'b'], _u: 1 } }]);
  await commit(O, [{ update: 'users/uO/kv/tags', data: { list: { $arrayUnion: ['b', 'c', 'c', { x: 1 }] }, more: { $arrayUnion: ['z'] } } }]);
  d = await getData(O, 'users/uO/kv/tags');
  check('W7 $arrayUnion adds what is missing, once (and makes the list if there is none)', JSON.stringify(d.list) === '["a","b","c",{"x":1}]' && JSON.stringify(d.more) === '["z"]', d);
  await commit(O, [{ update: 'users/uO/kv/tags', data: { list: { $arrayRemove: ['a', { x: 1 }, 'nope'] }, more: { $arrayRemove: ['z'] }, none: { $arrayRemove: ['q'] } } }]);
  d = await getData(O, 'users/uO/kv/tags');
  check('W8 $arrayRemove takes out every match', JSON.stringify(d.list) === '["b","c"]' && JSON.stringify(d.more) === '[]' && JSON.stringify(d.none) === '[]', d);
  r = await commit(O, [{ add: 'users/uO/logs', data: { id: 'auto', d: '{}', _u: 1, _s: STAMP } }, { set: 'users/uO/logs/fixed', data: { id: 'fixed', d: '{}', _u: 1, _s: STAMP } }]);
  const newId = r.j.ids && r.j.ids[0];
  check('W9 add: the server makes the id and returns it', r.status === 200 && /^[A-Za-z0-9]{20}$/.test(newId || '') && r.j.ids[1] === null && (await getData(O, 'users/uO/logs/' + newId)).id === 'auto', r.text);
  r = await commit(O, [{ delete: 'users/uO/logs/' + newId }, { delete: 'users/uO/logs/never-existed' }]);
  check('W10 delete (deleting what is not there is fine too)', r.status === 200 && (await one(O, { get: 'users/uO/logs/' + newId })) === null, r.text);
  r = await commit(O, [{ set: 'users/uO/logs/a1', data: { id: 'a1', d: '{}', _u: 1 } }, { set: 'users/uO/logs/a2', data: { id: 'a2', d: '{}', _u: 1 } }, { set: 'users/uC/logs/hack', data: { id: 'hack', d: '{}', _u: 1 } }, { delete: 'users/uO/logs/fixed' }]);
  check('W11 one refused write refuses the whole request and says which one', r.status === 403 && r.code === 'permission-denied' && r.index === 2, r.text);
  d = (await one(O, { list: 'users/uO/logs' })).map(x => x.id);
  check('W12 and nothing from that request was written or deleted', JSON.stringify(d) === '["fixed"]', d);
  r = await commit(O, [{ set: 'users/uO/logs/b1', data: { id: 'b1', d: '{}', _u: 1 } }, { update: 'users/uO/logs/missing', data: { d: 'x' } }]);
  check('W13 the same when one of them is "not found"', r.status === 404 && r.index === 1 && (await one(O, { get: 'users/uO/logs/b1' })) === null, r.text);
  r = await commit(O, [{ set: 'users/uO/logs/s1', data: { id: 's1', d: '{}', _u: 1 } }, { update: 'users/uO/logs/s1', data: { d: '{"v":2}', _s: STAMP } }, { delete: 'users/uO/logs/fixed' }, { set: 'users/uO/logs/fixed', data: { id: 'fixed', d: 'again', _u: 2, _s: STAMP } }]);
  d = await one(O, { list: 'users/uO/logs' });
  check('W14 several writes to the same document in one request apply in order', r.status === 200 && d.length === 2 && d[0].data.d === 'again' && d[1].data.d === '{"v":2}' && d[0].data._s === r.j.time && d[1].data._s === r.j.time, d);
  const badWrites = [[{}], [{ set: 'users/uO/logs/x' }], [{ set: 'users/uO/logs/x', data: [] }], [{ set: 'users/uO/logs', data: {} }], [{ add: 'users/uO/logs/x', data: {} }], [{ set: 'users/uO/logs/x', data: {}, update: 'users/uO/logs/x' }],
    [{ set: 'users//logs/x', data: {} }], [{ set: 'users/uO/logs/..', data: {} }], [{ set: 'users/uO/logs/x', data: { __proto__x: 1, ['__proto__']: 1 } }], [{ update: 'users/uO/logs/s1', data: {}, merge: true }],
    [{ set: 'users/uO/logs/x', data: { t: { $serverTime: 'yes' } } }], [{ set: 'users/uO/logs/x', data: { t: { $arrayUnion: 'a' } } }], [{ delete: 5 }], 'nope'];
  const badOut = []; for (const w of badWrites) { r = await commit(O, w); badOut.push(r.status + ':' + r.code); }
  check('W15 malformed writes are 400 invalid-argument', badOut.every(x => x === '400:invalid-argument'), badOut);
  r = await commit(O, [{ set: 'users/uO/logs/lit', data: { id: 'lit', d: '{}', _u: 1, _s: 12345 } }]);
  check('W16 _s cannot be filled in by the sender', r.status === 400 && r.code === 'invalid-argument' && (await one(O, { get: 'users/uO/logs/lit' })) === null, r.text);
  const before = await getData(O, 'users/uO/logs/fixed');
  r = await commit(O, [{ set: 'users/uO/logs/fixed', data: { nophoto: true }, merge: true }]);
  d = await getData(O, 'users/uO/logs/fixed');
  check('W17 but a merge that leaves _s alone keeps the old one', r.status === 200 && d._s === before._s && d.nophoto === true, d);
  r = await commit(O, [{ set: 'users/uO/logs/nested', data: { id: 'nested', d: '{}', _u: 1, deep: { $serverTime: true, x: 1 }, deeper: { a: { $serverTime: true } } } }]);
  d = await getData(O, 'users/uO/logs/nested');
  check('W18 the markers only count on top-level fields; deeper down they are ordinary data', r.status === 200 && d.deep.$serverTime === true && d.deeper.a.$serverTime === true, d);
  r = await commit(O, []);
  check('W19 an empty commit is fine', r.status === 200 && r.j.ok === true && r.j.ids.length === 0 && r.j.time > 0, r.text);

  // 寫進去的跟讀出來的一模一樣
  const tricky = { id: 'tricky', s: '中文 "引號" \\反斜線\\ \n\t換行', e: '😀👨‍👩‍👧 é ñ', z: 'a\u0000b', lone: 'x\ud83dy', big: 9007199254740991, neg: -1.5e-7, f: 0.1, zero: 0, t: true, n: null, empty: '', arr: [1, 'a', { k: [] }, [null]],
    obj: { 'a.b': 1, 'c/d': { e: '$T$fake' }, '': 2 }, mark: '"$T$guess"', json: JSON.stringify({ a: '"', b: ['\\'] }), _u: 1765000000000 };
  const oddId = encodeURIComponent('課表 一.1').replace(/\./g, '%2E');
  r = await commit(O, [{ set: 'users/uO/plans/' + oddId, data: tricky }, { set: 'users/uO/plans/週一 早上', data: { id: 'x', d: '{}', _u: 1 } }]);
  d = await one(O, { list: 'users/uO/plans' });
  check('W20 every kind of value comes back exactly as it was written', r.status === 200 && JSON.stringify(d.find(x => x.id === oddId).data) === JSON.stringify(tricky), d);
  check('W21 document names with %-escapes, spaces and Chinese keep working', d.length === 2 && d.some(x => x.id === '週一 早上' && x.path === 'users/uO/plans/週一 早上') && (await getData(O, 'users/uO/plans/' + oddId)).id === 'tricky', d.map(x => x.id));
  await commit(O, [{ delete: 'users/uO/plans/' + oddId }, { delete: 'users/uO/plans/週一 早上' }]);

  // 伺服器時間：一次比一次大
  const times = [];
  for (let i = 0; i < 5; i++) times.push((await commit(O, [{ set: 'users/uO/logs/m' + i, data: { id: 'm' + i, d: '{}', _u: 1, _s: STAMP } }])).j.time);
  check('W22 the server time of each commit is larger than the one before', times.every((t, i) => Number.isInteger(t) && (i === 0 || t > times[i - 1])), times);
  r = await Promise.all(Array.from({ length: 30 }, (_, i) => commit(O, [{ set: 'users/uO/logs/c' + i, data: { id: 'c' + i, d: '{}', _u: 1, _s: STAMP } }])));
  const ctimes = r.map(x => x.j && x.j.time);
  check('W23 30 commits at the same moment all get different times', r.every(x => x.status === 200) && new Set(ctimes).size === 30 && Math.min(...ctimes) > times[4], ctimes);
  d = await one(O, { list: 'users/uO/logs', where: [['_s', '>', times[4]]] });
  check('W24 and each document carries exactly its own commit\'s time', d.length === 30 && d.every(x => ctimes[Number(x.id.slice(1))] === x.data._s), d.length);
  const future = Date.now() + 3600000;
  withSql(db => db.prepare("UPDATE meta SET v = ? WHERE k = 'clock'").run(future));
  r = await commit(O, [{ set: 'users/uO/logs/future', data: { id: 'future', d: '{}', _u: 1, _s: STAMP } }]);
  check('W25 even if this machine\'s clock is behind the last commit, the time still goes up (never back)', r.j.time === future + 1 && (await getData(O, 'users/uO/logs/future'))._s === future + 1, [r.j.time, future]);
  check('W26 the stored time is a whole number, not text or a fraction', withSql(db => { const row = db.prepare("SELECT data, typeof(s) AS t, s, v FROM docs WHERE path = 'users/uO/logs/future'").get(); return row.t === 'integer' && row.s === future + 1 && row.v === future + 1 && row.data.includes(`"_s":${future + 1}}`); }));

  // where
  const cursor = (await commit(O, [{ set: 'users/uO/exercises/e1', data: { id: 'e1', d: '{}', _u: 5, tag: 'x', parts: ['腿', '臀'], _s: STAMP } }, { set: 'users/uO/exercises/e2', data: { id: 'e2', d: '{}', _u: 10, tag: 'y', parts: ['腿'], _s: STAMP } }])).j.time;
  await commit(O, [{ set: 'users/uO/exercises/e3', data: { id: 'e3', d: '{}', _u: 20, tag: 'x', parts: [], _s: STAMP } }]);
  const idsOf = async w => { const x = await one(O, { list: 'users/uO/exercises', where: w }); return Array.isArray(x) ? x.map(y => y.id).join() : x; };
  check('Q1 list without a condition: everything, in name order', (await one(O, { list: 'users/uO/exercises' })).map(x => x.id).join() === 'e1,e2,e3');
  check('Q2 where ==', await idsOf([['tag', '==', 'x']]) === 'e1,e3');
  check('Q3 where >', await idsOf([['_u', '>', 5]]) === 'e2,e3' && await idsOf([['_u', '>', 20]]) === '');
  check('Q4 where array-contains', await idsOf([['parts', 'array-contains', '腿']]) === 'e1,e2' && await idsOf([['parts', 'array-contains', '臀']]) === 'e1');
  check('Q5 where _s > cursor: only what was written after the cursor (how sync asks)', await idsOf([['_s', '>', cursor]]) === 'e3' && await idsOf([['_s', '>', cursor - 1]]) === 'e1,e2,e3');
  const c2 = (await commit(O, [{ update: 'users/uO/exercises/e1', data: { tag: 'z', _s: STAMP } }])).j.time;
  check('Q6 a document changed later shows up again past the old cursor', await idsOf([['_s', '>', cursor]]) === 'e1,e3' && await idsOf([['_s', '>', c2]]) === '');
  check('Q7 several conditions together', await idsOf([['_s', '>', cursor], ['tag', '==', 'x']]) === 'e3' && await idsOf([['tag', '==', 'x'], ['_u', '>', 100]]) === '');
  check('Q8 == does not confuse types (1 is not "1", true is not 1)', await idsOf([['_u', '==', '5']]) === '' && await idsOf([['_u', '==', 5]]) === 'e1' && await idsOf([['_u', '==', true]]) === '');
  const badOps = [[{ list: 'users/uO/exercises', where: [['tag', '<', 'x']] }], [{ list: 'users/uO/exercises', where: [['tag', '==']] }], [{ list: 'users/uO/exercises', where: 'tag' }], [{ list: 'users/uO/exercises/e1' }], [{ get: 'users/uO/exercises' }],
    [{ get: 'a', list: 'b' }], [{}], [{ list: 'users/uO/exercises', where: [['_u', '>', null]] }], 'nope'];
  const badOpsOut = []; for (const o of badOps) { r = await read(O, o); badOpsOut.push(r.status + ':' + r.code); }
  check('Q9 malformed reads are 400 invalid-argument', badOpsOut.every(x => x === '400:invalid-argument'), badOpsOut);
  r = await read(O, [{ get: 'users/uO' }, { list: 'users/uO/exercises' }, { get: 'users/uC' }, { get: 'family/main' }]);
  check('Q10 one refused read refuses the whole request, says which one, and returns no data', r.status === 403 && r.code === 'permission-denied' && r.index === 2 && !r.text.includes('阿宏'), r.text);
  r = await read(O, [{ get: 'users/uO' }, { get: 'users/uO/plans/none' }, { list: 'users/uO/gone' }, { list: 'users/uO/exercises', where: [['_s', '>', cursor]] }, { get: 'family/main' }]);
  check('Q11 results line up with the ops: document, null, [], [..], document', r.status === 200 && r.j.results.length === 5 && r.j.results[0].id === 'uO' && r.j.results[1] === null && JSON.stringify(r.j.results[2]) === '[]' && r.j.results[3].length === 2 && r.j.results[4].path === 'family/main', r.text.slice(0, 300));
  r = await read(O, []);
  check('Q12 an empty read is fine', r.status === 200 && JSON.stringify(r.j) === '{"results":[]}', r.text);

  // 上限
  r = await commit(O, Array.from({ length: 61 }, (_, i) => ({ set: 'users/uO/logs/over' + i, data: { id: 'o', d: '{}', _u: 1 } })));
  check('L1 more than 60 writes in one request: 400', r.status === 400 && r.code === 'invalid-argument', r.text);
  r = await read(O, Array.from({ length: 61 }, () => ({ get: 'users/uO' })));
  check('L2 more than 60 reads in one request: 400', r.status === 400 && r.code === 'invalid-argument', r.text);
  r = await commit(O, [{ set: 'users/uO/logs/huge', data: { id: 'huge', d: 'x'.repeat(1100000), _u: 1 } }]);
  check('L3 a request over 1 MiB: 400', r.status === 400 && r.code === 'invalid-argument', r.text.slice(0, 200));
  const big = '課'.repeat(300000);
  r = await commit(O, [{ set: 'users/uO/logs/big', data: { id: 'big', d: big, _u: 1, _s: STAMP } }]);
  check('L4 a 900 KB document (300,000 Chinese characters) is stored and read back whole', r.status === 200 && (await getData(O, 'users/uO/logs/big')).d === big, r.text.slice(0, 200));
  await commit(O, [{ delete: 'users/uO/logs/big' }]);

  /* ==================== 7. 兩邊同時改：20 個人同時加入同一個教室 ==================== */
  const students = Array.from({ length: 20 }, (_, i) => ({ uid: 'uJ' + i, email: `j${i}@example.com` }));
  for (const s of students) s.cookie = await login(s.uid, s.email.toUpperCase().replace('EXAMPLE.COM', 'example.com'), s.uid);
  r = await commit(C, [{ set: 'rooms/race', data: { name: '搶著加入', coach: 'uC', coachName: '王教練', open: true, invited: students.map(s => s.email), members: [], _s: STAMP } }]);
  check('R0 (the coach opens a classroom and invites 20 people)', r.status === 200, r.text);
  const join = s => commit(s.cookie, [{ update: 'rooms/race', data: { members: { $arrayUnion: [s.uid] }, invited: { $arrayRemove: [s.email] }, _s: STAMP } }]);
  const joined = await Promise.all(students.map(async s => { let last, tries = 0; do { last = await join(s); tries++; } while (last.status === 409 && tries < 20); return { uid: s.uid, status: last.status, code: last.code, tries, attempts: last.attempts, n: last.n }; }));
  d = await getData(C, 'rooms/race');
  check('R1 all 20 joins succeed (a join that lost the race is redone, on the server or by the sender after a 409)', joined.every(x => x.status === 200), joined.filter(x => x.status !== 200));
  check('R2 nobody is lost: all 20 are members, each exactly once, and no invitation is left', d.members.length === 20 && new Set(d.members).size === 20 && students.every(s => d.members.includes(s.uid)) && d.invited.length === 0, d);
  const redone = joined.filter(x => x.attempts > 1 || x.tries > 1).length;
  check('R3 the "someone changed it meanwhile" guard really fired (some joins had to be redone)', redone >= 1, joined.map(x => x.attempts + '/' + x.tries).join(' '));
  check('R4 even the join that had to be redone the most stayed within the query budget (50 per request on the free plan)', Math.max(...joined.map(x => x.n)) <= 45, Math.max(...joined.map(x => x.n)));
  console.log(`INFO 20 concurrent joins: ${redone} had to be redone; most attempts inside one request ${Math.max(...joined.map(x => x.attempts))}; requests sent again after a 409: ${joined.reduce((a, x) => a + x.tries - 1, 0)}; most database queries in one request ${Math.max(...joined.map(x => x.n))}`);
  r = await Promise.all(Array.from({ length: 12 }, async (_, i) => { let last, tries = 0; do { last = await commit(O, [{ update: 'users/uO/kv/tags', data: { list: { $arrayUnion: ['t' + i] } } }]); tries++; } while (last.status === 409 && tries < 20); return last; }));
  d = await getData(O, 'users/uO/kv/tags');
  check('R5 12 concurrent $arrayUnion on one document: every element is there', r.every(x => x.status === 200) && Array.from({ length: 12 }, (_, i) => 't' + i).every(t => d.list.includes(t)), d.list);

  /* ==================== 8. 每個請求用幾次資料庫查詢（免費方案一個請求最多 50 次） ==================== */
  const counts = {};
  r = await req(MAIN, 'GET', '/api/me', { cookie: O }); counts.me = r.n;
  r = await commit(O, Array.from({ length: 40 }, (_, i) => ({ set: 'users/uO/logs/n' + i, data: { id: 'n' + i, d: '{"sets":[]}', _u: 1, _s: STAMP } }))); counts.commit40 = r.n;
  const okCommit = r.status === 200;
  r = await read(O, [{ get: 'users/uO' }, { list: 'users/uO/logs', where: [['_s', '>', 0]] }, { list: 'rooms', where: [['coach', '==', 'uO']] }]); counts.read3 = r.n;
  const okRead = r.status === 200 && r.j.results[1].length >= 40;
  const S1 = await login('uS1', 's1@example.com', '學生一');
  await commit(C, [{ set: 'rooms/count', data: { name: '數查詢', coach: 'uC', coachName: '王教練', open: false, invited: ['s1@example.com'], members: [], _s: STAMP } }]);
  r = await commit(S1, [{ update: 'rooms/count', data: { members: { $arrayUnion: ['uS1'] }, invited: { $arrayRemove: ['s1@example.com'] }, _s: STAMP } }]); counts.join = r.n;
  const okJoin = r.status === 200;
  r = await commit(C, [{ add: 'users/uS1/inbox', data: { from: 'uC', fromName: '王教練', room: 'count', d: '{"schema":"workout-plan/v1"}', _u: Date.now(), _s: STAMP } }]); counts.assign = r.n;
  const okAssign = r.status === 200;
  await commit(C, [{ set: 'users/uC/sees/uS1', data: { room: 'count' } }]);
  await commit(S1, [{ set: 'users/uS1', data: { name: '學生一', email: 's1@example.com', days: [], _s: STAMP } }, ...Array.from({ length: 30 }, (_, i) => ({ set: 'users/uS1/plans/p' + i, data: { id: 'p' + i, d: '{}', _u: 1, _s: STAMP } }))]);
  r = await read(C, [{ get: 'users/uS1' }, { list: 'users/uS1/plans' }, { list: 'users/uS1/logs', where: [['_s', '>', 0]] }, { list: 'users/uS1/inbox', where: [['from', '==', 'uC']] }, { list: 'rooms', where: [['coach', '==', 'uC']] }]); counts.coachReads = r.n;
  const okCoach = r.status === 200 && r.j.results[1].length === 30 && r.j.results[3].length === 1;
  console.log('INFO database queries per request →', JSON.stringify(counts));
  check('N1 the requests themselves worked (40 writes, 3 reads, a join, an assignment, a coach reading a student)', okCommit && okRead && okJoin && okAssign && okCoach, { okCommit, okRead, okJoin, okAssign, okCoach });
  check('N2 /api/me, a 40-write commit, a 3-op read, a room join and an inbox assignment each use no more than 30 queries', Object.values(counts).every(n => n >= 1 && n <= 30), counts);
  check('N3 in fact a handful each, whatever the number of documents (me 1; commits 5; reads at most 5)', counts.me === 1 && counts.commit40 <= 5 && counts.join <= 5 && counts.assign <= 5 && counts.read3 <= 5 && counts.coachReads <= 5, counts);

  /* ==================== 9. 資料表還沒建的資料庫 ==================== */
  const lazy = dev.serve({ port: PB + 3, migrations: false, env: { DEV_LOGIN: '1' } });
  await new Promise(ok => lazy.server.on('listening', ok));
  cleanups.push(() => lazy.close());
  const LZ = 'http://127.0.0.1:' + (PB + 3);
  const lz = await login('uL', 'l@example.com', 'L', true, LZ);
  await post(LZ, '/api/commit', { cookie: lz, body: { writes: [{ set: 'family/main', data: { owner: 'uL', emails: ['l@example.com'] } }] } });
  r = await post(LZ, '/api/commit', { cookie: lz, body: { writes: [{ set: 'users/uL', data: { name: 'L', _s: STAMP } }] } });
  const r2 = await post(LZ, '/api/read', { cookie: lz, body: { ops: [{ get: 'users/uL' }] } });
  check('D1 on a brand-new database the Worker creates its tables on first use, and everything works', r.status === 200 && r2.status === 200 && r2.j.results[0].data.name === 'L', [r.text, r2.text]);
  let migrateOk = true; try { dev.migrate(lazy.db); dev.migrate(lazy.db); } catch (e) { migrateOk = String(e); }
  check('D2 running the migration afterwards (or twice) does no harm', migrateOk === true && (await post(LZ, '/api/read', { cookie: lz, body: { ops: [{ get: 'users/uL' }] } })).j.results[0].data.name === 'L', migrateOk);

  /* ==================== 9b. 影片（R2）：只有本人在網頁上拿得到；家人、教練、別人、通行碼都當作沒有 ==================== */
  // 另外開一個（同一個行程裡）：上限調小（一段最大 4096 位元組、一個帳號 10000），影片放在暫存資料夾（R2 的替身）
  const R2DIR = path.join(TMP, 'r2');
  const vs = dev.serve({ port: PB + 4, db: path.join(TMP, 'videos.db'), r2: R2DIR, env: { DEV_LOGIN: '1', VIDEO_MAX: '4096', VIDEO_CAP: '10000' } });
  await new Promise(ok => vs.server.on('listening', ok));
  cleanups.push(() => vs.close());
  const VS = 'http://127.0.0.1:' + (PB + 4);
  const vO = await login('vO', 'vo@example.com', 'O', true, VS), vF = await login('vF', 'vf@example.com', 'F', true, VS), vC = await login('vC', 'vc@example.com', 'C', true, VS), vX = await login('vX', 'vx@example.com', 'X', true, VS);
  // O 和 F 是家人（兩邊都在）；C 是 O 的教練（O 在 C 的教室裡，C 有「透過這個教室看 O」的字條）
  const vPut = (p, o) => { const raw = vs.db.raw, v = raw.prepare("UPDATE meta SET v = v + 1 WHERE k = 'clock' RETURNING v").get().v;
    raw.prepare('INSERT INTO docs (path, parent, id, data, v) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET data = excluded.data, v = excluded.v').run(p, p.slice(0, p.lastIndexOf('/')), p.slice(p.lastIndexOf('/') + 1), JSON.stringify(o), v); };
  vPut('users/vO/fam/vF', { inv: 'e1' }); vPut('users/vF/fam/vO', { inv: 'e1' });
  vPut('rooms/vr', { name: '週六班', coach: 'vC', coachName: 'C', open: false, invited: [], members: ['vO'] }); vPut('users/vC/sees/vO', { room: 'vr' });
  const vRead = (c, op, o = {}) => post(VS, '/api/read', { cookie: c, body: { ops: [op] }, ...o });
  r = await post(VS, '/api/commit', { cookie: vO, body: { writes: [{ set: 'users/vO', data: { name: 'O', days: [] } }, { set: 'users/vO/logs/l1', data: { id: 'l1', d: '{}', _u: 1 } },
    { set: 'users/vO/videos/v1', data: { id: 'v1', d: JSON.stringify({ id: 'v1', exerciseId: 'e1', cloud: true }), _u: 1, _s: STAMP } },
    { set: 'users/vO/own/selfCheck', data: { id: 'selfCheck', d: '{"at":"2026-12-09","kind":"ok"}', _u: 1, _s: STAMP } }, { set: 'users/vO/own/settings', data: { id: 'settings', d: '{}', _u: 1, _s: STAMP } },
    { set: 'users/vO/owngone/videos_v0', data: { st: 'videos', id: 'v0', _u: 1, _s: STAMP } }] } });
  const ownMeta = await Promise.all([{ get: 'users/vO/videos/v1' }, { list: 'users/vO/videos' }, { list: 'users/vO/own' }, { list: 'users/vO/owngone' }, { get: 'users/vO/own/none' }].map(op => vRead(vO, op)));
  check('V0 the owner writes, reads and lists the video details, the self-check, the settings and the deleted-video list (a missing one is just "none")', r.status === 200 && ownMeta.every(x => x.status === 200)
    && ownMeta[0].j.results[0].data.id === 'v1' && ownMeta[1].j.results[0].length === 1 && ownMeta[2].j.results[0].length === 2 && ownMeta[3].j.results[0].length === 1 && ownMeta[4].j.results[0] === null, [r.text, ownMeta.map(x => x.text.slice(0, 120))]);
  const vid = Buffer.alloc(3000); for (let i = 0; i < vid.length; i++) vid[i] = i % 251;
  vid.set([0x1a, 0x45, 0xdf, 0xa3], 0);   // 開頭是 WebM 的開頭：伺服器現在會看檔案是不是放得出來的影片（videogone.mjs）
  const vreq = (c, m, id, o = {}) => fetch(VS + '/api/videos/' + id, { method: m, headers: { ...(c ? { cookie: c } : {}), ...(o.headers || {}) }, body: o.body }).then(async x => ({ status: x.status, h: x.headers, b: Buffer.from(await x.arrayBuffer()) }));
  const VT = { 'content-type': 'video/webm;codecs=vp9' };
  let v = await vreq(vO, 'PUT', 'v1', { body: vid, headers: VT });
  const files = () => (fs.existsSync(R2DIR) ? fs.readdirSync(R2DIR).filter(f => !f.endsWith('.json')).map(decodeURIComponent).sort() : []);
  check('V1 the owner puts a video: it is stored under that account (u/{uid}/{id})', v.status === 200 && JSON.parse(v.b).size === 3000 && JSON.stringify(files()) === '["u/vO/v1"]', [v.status, String(v.b), files()]);
  v = await vreq(vO, 'GET', 'v1');
  check('V2 …and gets it back whole, with its type, "accept-ranges: bytes" and "private, no-store"', v.status === 200 && v.b.equals(vid) && v.h.get('content-type') === 'video/webm;codecs=vp9' && v.h.get('accept-ranges') === 'bytes' && v.h.get('cache-control') === 'private, no-store' && v.h.get('content-length') === '3000', [v.status, v.b.length, [...v.h]]);
  const rg = await Promise.all(['bytes=100-199', 'bytes=2990-', 'bytes=-10', 'bytes=2995-9999', 'bytes=5000-', 'bytes=9-3', 'items=0-1'].map(x => vreq(vO, 'GET', 'v1', { headers: { range: x } })));
  check('V3 Range (what <video> asks for): a-b, a-, -n and an end past the size give 206 with the right bytes and content-range; a start past the end, backwards or another unit give 416',
    rg[0].status === 206 && rg[0].b.equals(vid.subarray(100, 200)) && rg[0].h.get('content-range') === 'bytes 100-199/3000' && rg[0].h.get('content-length') === '100'
    && rg[1].status === 206 && rg[1].b.equals(vid.subarray(2990)) && rg[1].h.get('content-range') === 'bytes 2990-2999/3000'
    && rg[2].status === 206 && rg[2].b.equals(vid.subarray(2990)) && rg[2].h.get('content-range') === 'bytes 2990-2999/3000'
    && rg[3].status === 206 && rg[3].b.equals(vid.subarray(2995)) && rg[3].h.get('content-range') === 'bytes 2995-2999/3000'
    && rg.slice(4).every(x => x.status === 416 && x.h.get('content-range') === 'bytes */3000'), rg.map(x => [x.status, x.h.get('content-range'), x.b.length]));
  v = await vreq(vO, 'HEAD', 'v1');
  check('V4 HEAD gives the size only', v.status === 200 && v.h.get('content-length') === '3000' && v.b.length === 0, [v.status, [...v.h]]);
  // 家人、教練看得到 O 的紀錄，但影片和只有本人看得到的那幾樣都拿不到
  const peek = async c => ({ logs: (await vRead(c, { list: 'users/vO/logs' })).status, file: (await vreq(c, 'GET', 'v1')).status, head: (await vreq(c, 'HEAD', 'v1')).status,
    meta: await Promise.all([{ get: 'users/vO/videos/v1' }, { list: 'users/vO/videos' }, { get: 'users/vO/own/selfCheck' }, { list: 'users/vO/own' }, { list: 'users/vO/owngone' }, { get: 'users/vO/own/none' }].map(op => vRead(c, op).then(x => x.code || x.status))) });
  const pf = await peek(vF), pc = await peek(vC), px = await peek(vX);
  const shut = p => p.file === 404 && p.head === 404 && p.meta.every(x => x === 'permission-denied');
  check('V5 family (who can read the owner\'s records) gets "no such video" and is refused the video details, the self-check, the settings and the deleted-video list', pf.logs === 200 && shut(pf), pf);
  check('V6 the coach (who can read the student\'s records through the classroom) gets the video details (not the self-check, the settings or the deleted-video list), but /api/videos/ is only their own folder',
    pc.logs === 200 && pc.file === 404 && pc.head === 404 && JSON.stringify(pc.meta) === '[200,200,"permission-denied","permission-denied","permission-denied","permission-denied"]', pc);
  check('V7 someone else gets the same as family', px.logs === 403 && shut(px), px);
  // 學生自己錄的影片給教練看（/api/sv/{學生}/{id}）：只有學生本人和那個教室的教練拿得到；只能拿，不能放、不能刪
  const svreq = (c, m, p, o = {}) => fetch(VS + '/api/sv/' + p, { method: m, headers: { ...(c ? { cookie: c } : {}), ...(o.headers || {}) }, body: o.body }).then(async x => ({ status: x.status, b: Buffer.from(await x.arrayBuffer()) }));
  const svGet = await Promise.all([vC, vO, vF, vX].map(c => svreq(c, 'GET', 'vO/v1'))), svRange = await svreq(vC, 'GET', 'vO/v1', { headers: { range: 'bytes=0-9' } });
  const svNo = [await svreq(vC, 'GET', 'vO/v404'), await svreq(vC, 'PUT', 'vO/v1', { body: Buffer.alloc(10), headers: VT }), await svreq(vC, 'DELETE', 'vO/v1'), await svreq(null, 'GET', 'vO/v1', { headers: { authorization: 'Bearer ' + (await post(VS, '/api/tokens', { cookie: vC, body: { label: 'cli' } })).j.token } })];
  check('SV1 the coach gets the student\'s own video (whole and by range) through /api/sv/; the student too; family and someone else get "no such video"',
    svGet[0].status === 200 && svGet[0].b.equals(vid) && svGet[1].status === 200 && svGet[2].status === 404 && svGet[3].status === 404 && svRange.status === 206 && svRange.b.equals(vid.subarray(0, 10)), [svGet.map(x => x.status), svRange.status]);
  await post(VS, '/api/commit', { cookie: vO, body: { writes: [{ set: 'users/vO/videos/voi2', data: { id: 'voi2', d: JSON.stringify({ id: 'voi2', mime: 'audio/webm', cloud: true }), _u: 1, _s: STAMP } }] } });
  await vreq(vO, 'PUT', 'voi2', { body: Buffer.alloc(40, 1), headers: { 'content-type': 'audio/webm' } });
  svNo.push(await svreq(vC, 'GET', 'vO/voi2')); await vreq(vO, 'DELETE', 'voi2');
  check('SV2 no video document is "no such video"; the coach cannot put or delete it (the file stays; a video that plays is the owner\'s to delete: 403); a personal access code gets nothing; a voice note is not given to the coach',
    svNo.map(x => x.status).join() === '404,404,403,404,404' && (await vreq(vO, 'GET', 'v1')).b.equals(vid), svNo.map(x => x.status));
  /* 放不出來的錄影（只剩後面一小段，videogone.mjs）：看得到的人（本人、那個教室的教練）可以刪；伺服器自己看檔案，放得出來的不給刪 */
  const tail = Buffer.alloc(200); for (let i = 0; i < tail.length; i++) tail[i] = (i * 7 + 3) % 251;   // 完全不像影片
  const mdat = Buffer.from(tail); mdat.set([0, 0, 0x20, 0, 0x6d, 0x64, 0x61, 0x74], 0);                  // 開頭像很舊的 .mov（mdat）
  const VM = { 'content-type': 'video/mp4' }, cutDoc = (id, d) => ({ set: 'users/vO/videos/' + id, data: { id, d: JSON.stringify({ id, mime: 'video/mp4', cloud: true, ...d }), _u: 1, _s: STAMP } });
  for (const [id, body] of [['vcut1', tail], ['vcut2', mdat], ['vcut3', mdat], ['vcut4', mdat], ['vcut5', mdat], ['vcut7', tail]]) await vreq(vO, 'PUT', id, { body, headers: VM });
  await vreq(vO, 'PUT', 'vcut6', { body: mdat, headers: { ...VM, 'x-video-about': encodeURIComponent(JSON.stringify({ exerciseId: 'e9', logId: 'l9', source: 'camera' })) } });   // 文件不見了：看跟檔案放在一起的說明
  await post(VS, '/api/commit', { cookie: vO, body: { writes: [cutDoc('vcut1', { source: 'camera', durationSec: 60 }), cutDoc('vcut2', { source: 'camera', durationSec: 60 }), cutDoc('vcut3', { source: 'upload', durationSec: 60 }),
    cutDoc('vcut4', { durationSec: 60 }), cutDoc('vcut5', { durationSec: 0.3 }), cutDoc('vcut7', { source: 'camera' })] } });
  const cutNo = [await svreq(vF, 'DELETE', 'vO/vcut1'), await svreq(vX, 'DELETE', 'vO/vcut1'), await svreq(null, 'DELETE', 'vO/vcut1'),
    await svreq(null, 'DELETE', 'vO/vcut1', { headers: { authorization: 'Bearer ' + (await post(VS, '/api/tokens', { cookie: vC, body: { label: 'cli' } })).j.token } }), await svreq(vC, 'DELETE', 'vO/vcut1', { headers: { origin: 'http://evil.example' } }),
    await svreq(vC, 'DELETE', 'vO/vcut3'), await svreq(vC, 'DELETE', 'vO/vcut5'), await svreq(vC, 'DELETE', 'vO/v404')];
  check('SV2b a recording of which only the end is left: family, someone else, nobody, a personal access code and another site cannot delete it; a video that may well play (uploaded in an old format, or too short to tell) is not the coach\'s to delete; nothing is gone',
    cutNo.map(x => x.status).join() === '404,404,401,404,403,403,403,404' && ['vcut1', 'vcut2', 'vcut3', 'vcut4', 'vcut5', 'vcut6', 'vcut7'].every(id => files().includes('u/vO/' + id)), [cutNo.map(x => x.status), files()]);
  const cutYes = [await svreq(vC, 'DELETE', 'vO/vcut1'), await svreq(vC, 'DELETE', 'vO/vcut2'), await svreq(vC, 'DELETE', 'vO/vcut4'), await svreq(vC, 'DELETE', 'vO/vcut6'), await svreq(vO, 'DELETE', 'vO/vcut7'), await svreq(vC, 'DELETE', 'vO/vcut1')];
  const cutL = JSON.parse((await svreq(vC, 'GET', 'vO')).b), cutDocs = (await vRead(vO, { list: 'users/vO/videos' })).j.results[0].map(x => x.id).sort().join(), cutGone = (await vRead(vO, { list: 'users/vO/owngone' })).j.results[0];
  check('SV2c …the coach (and the owner) deletes the ones the server itself finds unplayable — not a video at all, recorded by the app but starting like an old format, far too small for its length, or without a document: the file and the document go, a "deleted" mark is left for the owner\'s devices, and the list tells the coach they are gone',
    cutYes.map(x => x.status).join() === '200,200,200,200,200,404' && JSON.parse(cutYes[0].b).by === 'coach' && JSON.parse(cutYes[4].b).by === 'self' && files().filter(f => /vcut/.test(f)).join() === 'u/vO/vcut3,u/vO/vcut5' && cutDocs === 'v1,vcut3,vcut5,voi2'
    && ['vcut1', 'vcut2', 'vcut4', 'vcut6', 'vcut7'].every(id => cutGone.some(g => g.id === 'videos_' + id && g.data.st === 'videos' && g.data.id === id && g.data._s > 0) && cutL.gone.includes(id))
    && cutL.videos.map(x => x.id).sort().join() === 'v1,vcut3,vcut5' && cutL.lost.length === 0 && !cutL.gone.includes('vcut3'), [cutYes.map(x => x.status), files(), cutDocs, cutGone.map(g => g.id), cutL.gone, cutL.videos.map(x => x.id), cutL.lost]);
  await vreq(vO, 'DELETE', 'vcut3'); await vreq(vO, 'DELETE', 'vcut5'); await post(VS, '/api/commit', { cookie: vO, body: { writes: [{ delete: 'users/vO/videos/vcut3' }, { delete: 'users/vO/videos/vcut5' }] } });
  /* 以 R2 上實際有的檔案為準的清單 */
  await vreq(vO, 'PUT', 'vid_nodoc', { body: Buffer.alloc(30, 2), headers: { ...VT, 'x-video-about': encodeURIComponent(JSON.stringify({ exerciseId: 'e9', logId: 'l9', junk: 'x' })) } }); await vreq(vO, 'PUT', 'voi_nodoc', { body: Buffer.alloc(30, 2), headers: VT });
  await post(VS, '/api/commit', { cookie: vO, body: { writes: [{ set: 'users/vO/videos/vlost', data: { id: 'vlost', d: JSON.stringify({ id: 'vlost', mime: 'video/mp4', cloud: true, thumb: 'data:x' }), _u: 1, _s: STAMP } }] } });
  const svL = await Promise.all([vC, vO, vF, vX].map(c => svreq(c, 'GET', 'vO'))), L = JSON.parse(svL[0].b), svND = await Promise.all([vC, vF].map(c => svreq(c, 'GET', 'vO/vid_nodoc'))), svVoi = await svreq(vC, 'GET', 'vO/voi_nodoc');
  check('SV4 the list is what is really in the bucket: a file without a document is listed (with what it was stored with) and can be got, a document without a file is under lost, no pictures, no voice notes; family and others get nothing',
    svL[0].status === 200 && svL[1].status === 200 && svL[2].status === 404 && svL[3].status === 404 && L.videos.map(x => x.id).sort().join() === 'v1,vid_nodoc' && JSON.stringify(L.videos.find(x => x.id === 'vid_nodoc').about) === '{"exerciseId":"e9","logId":"l9"}'
    && L.videos.find(x => x.id === 'v1').d.id === 'v1' && L.lost.length === 1 && L.lost[0].id === 'vlost' && !('thumb' in L.lost[0].d) && svND[0].status === 200 && svND[1].status === 404 && svVoi.status === 404, [svL.map(x => x.status), String(svL[0].b), svND.map(x => x.status), svVoi.status]);
  /* 當日影片「第一個完整動作在哪幾秒」：第一個人算完記在雲端，拿得到那段影片的人都讀得到、記得進去 */
  const cut = (c, m, p, body, o = {}) => fetch(VS + '/api/vcut/' + p, { method: m, headers: { ...(c ? { cookie: c } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...(o.headers || {}) }, body: body ? JSON.stringify(body) : undefined }).then(async x => ({ status: x.status, j: await x.json().catch(() => null) }));
  const C1 = { kind: 'squat', v: 1, how: 'rep', start: 1.234, len: 2.8, junk: 'x' };
  const vcA = [await cut(vC, 'GET', 'sv/vO/vid_nodoc'), await cut(vC, 'PUT', 'sv/vO/vid_nodoc', C1), await cut(vO, 'GET', 'videos/vid_nodoc'), await cut(vO, 'PUT', 'videos/vid_nodoc', { kind: 'generic', v: 1, how: 'none' }), await cut(vC, 'GET', 'sv/vO/vid_nodoc')];
  check('SV5 where the first whole rep is: the coach works it out once and stores it, the student reads it (and the other way round); only the known fields are kept, one entry per kind of exercise',
    JSON.stringify(vcA.map(x => x.status)) === '[200,200,200,200,200]' && JSON.stringify(vcA[0].j.cut) === '{}' && JSON.stringify(vcA[2].j.cut) === '{"squat":{"v":1,"how":"rep","start":1.23,"len":2.8}}'
    && JSON.stringify(vcA[4].j.cut) === '{"squat":{"v":1,"how":"rep","start":1.23,"len":2.8},"generic":{"v":1,"how":"none"}}', vcA);
  const vcNo = [await cut(vF, 'GET', 'sv/vO/vid_nodoc'), await cut(vX, 'GET', 'sv/vO/vid_nodoc'), await cut(vF, 'PUT', 'sv/vO/vid_nodoc', C1), await cut(vX, 'PUT', 'videos/vid_nodoc', C1), await cut(vC, 'PUT', 'sv/vO/v404', C1), await cut(vC, 'GET', 'sv/vO/voi_nodoc'),
    await cut(null, 'GET', 'videos/vid_nodoc', null, { headers: { authorization: 'Bearer ' + (await post(VS, '/api/tokens', { cookie: vO, body: { label: 'cli' } })).j.token } }), await cut(null, 'GET', 'videos/vid_nodoc'), await cut(vO, 'PUT', 'videos/vid_nodoc', C1, { headers: { origin: 'http://evil.example' } }),
    await cut(vO, 'PUT', 'videos/vid_nodoc', { ...C1, kind: 'a/b' }), await cut(vO, 'PUT', 'videos/vid_nodoc', { ...C1, start: -1 }), await cut(vO, 'PUT', 'videos/vid_nodoc', { ...C1, how: 'x' }), await cut(vO, 'PUT', 'videos/vid_nodoc', { ...C1, junk: 'x'.repeat(3000) }), await cut(vO, 'DELETE', 'videos/vid_nodoc')];
  const vcL = JSON.parse((await svreq(vC, 'GET', 'vO')).b).videos.map(x => x.id).sort().join(), vcF = files().filter(f => f.startsWith('cut/')).join();
  await vreq(vO, 'DELETE', 'vid_nodoc');
  check('SV6 …family, someone else, personal access codes, another site, a video that is not there and voice notes get nothing; bad values are refused; it is not listed as a video and goes when the video is deleted',
    JSON.stringify(vcNo.map(x => x.status)) === '[404,404,404,404,404,404,404,401,403,400,400,400,400,404]' && vcL === 'v1,vid_nodoc' && vcF === 'cut/u/vO/vid_nodoc' && !files().some(f => f.startsWith('cut/')), [vcNo.map(x => x.status), vcL, vcF, files()]);
  await vreq(vO, 'DELETE', 'voi_nodoc'); await post(VS, '/api/commit', { cookie: vO, body: { writes: [{ delete: 'users/vO/videos/vlost' }] } });
  vPut('rooms/vr', { name: '週六班', coach: 'vC', coachName: 'C', open: false, invited: [], members: [] });
  const svOut = [(await svreq(vC, 'GET', 'vO/v1')).status, await vRead(vC, { list: 'users/vO/videos' }).then(x => x.code || x.status)];
  vPut('rooms/vr', { name: '週六班', coach: 'vC', coachName: 'C', open: false, invited: [], members: ['vO'] });
  check('SV3 once the student leaves the classroom the coach gets neither the video nor its details', svOut[0] === 404 && svOut[1] === 'permission-denied', svOut);
  const evil = await Promise.all([vF, vC, vX].map(c => post(VS, '/api/commit', { cookie: c, body: { writes: [{ set: 'users/vO/videos/v9', data: { id: 'v9', d: '{}', _u: 1 } }] } }).then(x => x.code)));
  v = await vreq(vX, 'PUT', 'v1', { body: Buffer.alloc(50), headers: VT }); const xDel = await vreq(vX, 'DELETE', 'v1'), oStill = await vreq(vO, 'GET', 'v1');
  check('V8 nobody else can write the owner\'s video details; someone else putting or deleting "the same" video only touches their own folder, the owner\'s video is untouched',
    evil.every(x => x === 'permission-denied') && v.status === 200 && xDel.status === 200 && oStill.status === 200 && oStill.b.equals(vid) && JSON.stringify(files()) === '["u/vO/v1"]', { evil, files: files(), o: oStill.status });
  const tokO = (await post(VS, '/api/tokens', { cookie: vO, body: { label: 'cli' } })).j.token, tokX = (await post(VS, '/api/tokens', { cookie: vX, body: { label: 'cli' } })).j.token;
  const tk = await Promise.all([vreq(null, 'GET', 'v1', { headers: { authorization: 'Bearer ' + tokO } }), vreq(null, 'GET', 'v1', { headers: { authorization: 'Bearer ' + tokX } }), vreq(null, 'PUT', 'v5', { body: vid, headers: { ...VT, authorization: 'Bearer ' + tokO } }), vreq(null, 'DELETE', 'v1', { headers: { authorization: 'Bearer ' + tokO } })]);
  const tkMeta = await Promise.all([vRead(null, { list: 'users/vO/videos' }, { bearer: tokX }), vRead(null, { get: 'users/vO/own/selfCheck' }, { bearer: tokX })]);
  check('V9 personal access codes (command-line tool, AI apps) get "no such video" for every video call, even the owner\'s own code; someone else\'s code is refused the details',
    tk.every(x => x.status === 404) && (await vreq(vO, 'GET', 'v1')).status === 200 && tkMeta.every(x => x.code === 'permission-denied'), [tk.map(x => x.status), tkMeta.map(x => x.code)]);
  const vbad = await Promise.all([vreq(vO, 'PUT', 'v2', { body: Buffer.alloc(4097), headers: VT }), vreq(vO, 'PUT', 'v2', { body: 'x', headers: { 'content-type': 'text/plain' } }),
    vreq(vO, 'DELETE', 'v1', { headers: { origin: 'http://evil.example' } }), vreq(vO, 'PUT', 'v2', { body: vid, headers: { ...VT, origin: 'http://evil.example' } }), vreq(null, 'GET', 'v1'), vreq(vO, 'GET', 'a%2Fb'), vreq(vO, 'PUT', 'v2', { body: Buffer.alloc(0), headers: VT })]);
  check('V10 refused: bigger than the per-video limit (413), not a video type (a form could send that), from another site, not signed in, a bad id, an empty video — and nothing was stored',
    JSON.stringify(vbad.map(x => x.status)) === '[413,400,403,403,401,400,400]' && JSON.parse(vbad[0].b).error.code === 'too-large' && JSON.stringify(files()) === '["u/vO/v1"]', [vbad.map(x => x.status), files()]);
  const vcap = [await vreq(vO, 'PUT', 'v2', { body: Buffer.alloc(4000), headers: VT })]; vcap.push(await vreq(vO, 'PUT', 'v3', { body: Buffer.alloc(4000), headers: VT }), await vreq(vO, 'PUT', 'v2', { body: Buffer.alloc(4096), headers: VT }), await vreq(vX, 'PUT', 'v3', { body: Buffer.alloc(4000), headers: VT }));
  check('V11 per-account cap (10000 here): 3000 + 4000 fits, another 4000 is refused with 507 "resource-exhausted"; replacing a video counts only the new size; someone else\'s space is separate',
    JSON.stringify(vcap.map(x => x.status)) === '[200,507,200,200]' && JSON.parse(vcap[1].b).error.code === 'resource-exhausted' && !files().includes('u/vO/v3'), [vcap.map(x => x.status), files()]);
  const d1 = await vreq(vO, 'DELETE', 'v1'), d2 = await vreq(vO, 'GET', 'v1'), d3 = await vreq(vO, 'DELETE', 'v1'), after = await vreq(vO, 'PUT', 'v3', { body: Buffer.alloc(4000), headers: VT });
  check('V12 delete: gone from the bucket, getting it is 404, deleting again is fine; the space it used is free again', d1.status === 200 && d2.status === 404 && d3.status === 200 && after.status === 200 && !files().includes('u/vO/v1') && files().includes('u/vO/v3'), [d1.status, d2.status, d3.status, after.status, files()]);
  // 聲音筆記（D39）放在同一個地方：audio/… 收，拿回來是 audio/…；別人一樣拿不到
  const au = Buffer.alloc(500, 7), aPut = await vreq(vO, 'PUT', 'voi1', { body: au, headers: { 'content-type': 'audio/webm;codecs=opus' } }), aGet = await vreq(vO, 'GET', 'voi1'), aF = await vreq(vF, 'GET', 'voi1'), aDel = await vreq(vO, 'DELETE', 'voi1');
  check('V12b a voice note (audio/…) is stored the same way: the owner puts and gets it back with its audio type, family gets "no such video"; deleting it frees it',
    aPut.status === 200 && aGet.status === 200 && aGet.b.equals(au) && aGet.h.get('content-type') === 'audio/webm;codecs=opus' && aF.status === 404 && aDel.status === 200 && !files().includes('u/vO/voi1'), [aPut.status, aGet.status, aGet.h.get('content-type'), aF.status, aDel.status, files()]);
  // 教練傳給學生的影片（D47）：文件 users/{學生}/coachv/{id}，檔案在教練的資料夾 u/{教練}/cv/{學生}/{id}；只有學生本人和傳的教練拿得到
  const cvreq = (c, m, p, o = {}) => fetch(VS + '/api/coachv/' + p, { method: m, headers: { ...(c ? { cookie: c } : {}), ...(o.headers || {}) }, body: o.body }).then(async x => ({ status: x.status, b: Buffer.from(await x.arrayBuffer()) }));
  const cvDoc = (o = {}) => ({ from: 'vC', fromName: 'C', room: 'vr', d: JSON.stringify({ exerciseId: 'e1', date: '2026-12-06', set: 2 }), _u: 1, _s: STAMP, ...o });
  const cvSet = (c, id, data) => post(VS, '/api/commit', { cookie: c, body: { writes: [{ set: 'users/vO/coachv/' + id, data }] } }).then(x => x.code || x.status);
  const cvW = [await cvSet(vC, 'cv1', cvDoc()), await cvSet(vF, 'cv2', cvDoc({ from: 'vF' })), await cvSet(vX, 'cv2', cvDoc({ from: 'vX' })), await cvSet(vO, 'cv2', cvDoc({ from: 'vO' })), await cvSet(vC, 'cv2', cvDoc({ room: 'nope' })), await cvSet(vC, 'cv2', cvDoc({ extra: 1 })), await cvSet(vC, 'cv2', cvDoc({ d: 'x'.repeat(150001) }))];
  check('CV1 only the coach of a classroom the student is in can send a video to the student (family, someone else, the student themself, another room, extra fields and over 150,000 characters are refused)',
    JSON.stringify(cvW) === '[200,"permission-denied","permission-denied","permission-denied","permission-denied","permission-denied","permission-denied"]', cvW);
  const cv = Buffer.alloc(600, 3), cvPut = [await cvreq(vC, 'PUT', 'vO/cv1', { body: cv, headers: VT }), await cvreq(vC, 'PUT', 'vO/cv9', { body: cv, headers: VT }), await cvreq(vO, 'PUT', 'vO/cv1', { body: Buffer.alloc(10), headers: VT })];
  check('CV2 the coach puts the file once the document is there: it sits in the coach\'s folder (u/{coach}/cv/{student}/{id}, the coach\'s space); without a document, or by the student, "no such video"',
    JSON.stringify(cvPut.map(x => x.status)) === '[200,404,404]' && files().includes('u/vC/cv/vO/cv1') && !files().some(f => f.startsWith('u/vO/cv')), [cvPut.map(x => x.status), files()]);
  const cvGet = await Promise.all([vO, vC, vF, vX].map(c => cvreq(c, 'GET', 'vO/cv1'))), cvTok = await cvreq(null, 'GET', 'vO/cv1', { headers: { authorization: 'Bearer ' + tokO } });
  const cvMeta = await Promise.all([vO, vC, vF, vX].map(c => vRead(c, { get: 'users/vO/coachv/cv1' }).then(x => x.code || x.status)));
  const cvList = [await vRead(vO, { list: 'users/vO/coachv' }).then(x => x.status === 200 ? x.j.results[0].length : x.code), await vRead(vC, { list: 'users/vO/coachv', where: [['from', '==', 'vC']] }).then(x => x.status === 200 ? x.j.results[0].length : x.code), await vRead(vC, { list: 'users/vO/coachv' }).then(x => x.code || x.status), await vRead(vF, { list: 'users/vO/coachv', where: [['from', '==', 'vF']] }).then(x => x.status === 200 ? x.j.results[0].length : x.code)];
  check('CV3 the student and the coach get the video and its details; family, someone else and personal access codes do not',
    cvGet[0].status === 200 && cvGet[0].b.equals(cv) && cvGet[1].status === 200 && cvGet[2].status === 404 && cvGet[3].status === 404 && cvTok.status === 404
    && JSON.stringify(cvMeta) === '[200,200,"permission-denied","permission-denied"]' && JSON.stringify(cvList) === '[1,1,"permission-denied",0]', { get: cvGet.map(x => x.status), tok: cvTok.status, cvMeta, cvList });
  const cvCut = [await cut(vO, 'PUT', 'coachv/vO/cv1', C1), await cut(vC, 'GET', 'coachv/vO/cv1'), await cut(vF, 'GET', 'coachv/vO/cv1'), await cut(vX, 'PUT', 'coachv/vO/cv1', C1), await cut(vC, 'GET', 'coachv/vO/cv9')];
  check('CV3b where the first whole rep is, for a video the coach sent: the student stores it, the coach reads it; family and someone else get nothing',
    JSON.stringify(cvCut.map(x => x.status)) === '[200,200,404,404,404]' && cvCut[1].j.cut.squat.start === 1.23 && files().includes('cut/u/vC/cv/vO/cv1'), [cvCut.map(x => x.status), files()]);
  const cvKeep = [await cvreq(vO, 'DELETE', 'vO/cv1'), await cvreq(vO, 'GET', 'vO/cv1'), await post(VS, '/api/commit', { cookie: vO, body: { writes: [{ delete: 'users/vO/coachv/cv1' }] } }).then(x => x.code || x.status),
    await post(VS, '/api/commit', { cookie: vC, body: { writes: [{ set: 'users/vO/coachv/cv1', data: cvDoc({ fromName: 'D' }) }] } }).then(x => x.code || x.status)];
  check('CV4 the student cannot delete it (the file or the document) and nobody can change it', cvKeep[0].status === 200 && cvKeep[1].status === 200 && cvKeep[2] === 'permission-denied' && cvKeep[3] === 'permission-denied' && files().includes('u/vC/cv/vO/cv1'), [cvKeep[0].status, cvKeep[1].status, cvKeep[2], cvKeep[3]]);
  const cvDel = [await cvreq(vC, 'DELETE', 'vO/cv1'), await post(VS, '/api/commit', { cookie: vC, body: { writes: [{ delete: 'users/vO/coachv/cv1' }] } }).then(x => x.code || x.status), await cvreq(vO, 'GET', 'vO/cv1')];
  check('CV5 the coach deletes the file and the document; then it is gone for the student too', cvDel[0].status === 200 && cvDel[1] === 200 && cvDel[2].status === 404 && !files().includes('u/vC/cv/vO/cv1') && !files().some(f => f.startsWith('cut/')), [cvDel[0].status, cvDel[1], cvDel[2].status]);
  // 教練寫在學生紀錄上的筆記（D50）：users/{學生}/cnotes/{id}；只有學生本人和寫的教練看得到，只有寫的教練改得了、刪得掉
  const cnD = (o = {}) => JSON.stringify({ exerciseId: 'e1', date: '2026-12-06', at: '2026-12-06T10:00:00.000Z', text: '膝蓋不要內夾', set: 2, logId: 'l1', ...o });
  const cnDoc = (o = {}) => ({ from: 'vC', fromName: 'C', room: 'vr', d: cnD(), _u: 1, _s: STAMP, ...o });
  const cnSet = (c, id, data) => post(VS, '/api/commit', { cookie: c, body: { writes: [{ set: 'users/vO/cnotes/' + id, data }] } }).then(x => x.code || x.status);
  const cnW = [await cnSet(vC, 'n1', cnDoc()), await cnSet(vF, 'n2', cnDoc({ from: 'vF' })), await cnSet(vX, 'n2', cnDoc({ from: 'vX' })), await cnSet(vO, 'n2', cnDoc({ from: 'vO' })), await cnSet(vC, 'n2', cnDoc({ room: 'nope' })),
    await cnSet(vC, 'n2', cnDoc({ extra: 1 })), await cnSet(vC, 'n2', cnDoc({ d: cnD({ text: '' }) })), await cnSet(vC, 'n2', cnDoc({ d: cnD({ text: 'x'.repeat(2001) }) })), await cnSet(vC, 'n2', cnDoc({ d: cnD({ set: 0 }) })), await cnSet(vC, 'n2', cnDoc({ d: cnD({ by: 'ai' }) })), await cnSet(vC, 'n2', cnDoc({ d: 'x' }))];
  check('CN1 only the coach of a classroom the student is in can write a note on the student\'s record (family, someone else, the student, another room, extra fields, empty, over 2000 characters, a bad set number or unknown fields are refused)',
    JSON.stringify(cnW) === JSON.stringify([200, ...Array(10).fill('permission-denied')]), cnW);
  const cnMeta = await Promise.all([vO, vC, vF, vX].map(c => vRead(c, { get: 'users/vO/cnotes/n1' }).then(x => x.code || x.status)));
  const cnList = [await vRead(vO, { list: 'users/vO/cnotes' }).then(x => x.status === 200 ? x.j.results[0].length : x.code), await vRead(vC, { list: 'users/vO/cnotes', where: [['from', '==', 'vC']] }).then(x => x.status === 200 ? x.j.results[0].length : x.code),
    await vRead(vC, { list: 'users/vO/cnotes' }).then(x => x.code || x.status), await vRead(vF, { list: 'users/vO/cnotes', where: [['from', '==', 'vF']] }).then(x => x.status === 200 ? x.j.results[0].length : x.code)];
  check('CN2 the student and the coach who wrote it read it; family and someone else do not', JSON.stringify(cnMeta) === '[200,200,"permission-denied","permission-denied"]' && JSON.stringify(cnList) === '[1,1,"permission-denied",0]', { cnMeta, cnList });
  const cnEd = [await cnSet(vC, 'n1', cnDoc({ d: cnD({ text: '膝蓋對準腳尖', editedAt: '2026-12-06T11:00:00.000Z' }) })), await cnSet(vC, 'n1', cnDoc({ room: 'vr2' })), await cnSet(vO, 'n1', cnDoc({ from: 'vO' })),
    await post(VS, '/api/commit', { cookie: vO, body: { writes: [{ delete: 'users/vO/cnotes/n1' }] } }).then(x => x.code || x.status), await post(VS, '/api/commit', { cookie: vF, body: { writes: [{ delete: 'users/vO/cnotes/n1' }] } }).then(x => x.code || x.status)];
  check('CN3 the coach edits the text; the room cannot change; the student and family cannot change or delete it', JSON.stringify(cnEd) === '[200,"permission-denied","permission-denied","permission-denied","permission-denied"]', cnEd);
  const cnDel = [await post(VS, '/api/commit', { cookie: vC, body: { writes: [{ delete: 'users/vO/cnotes/n1' }] } }).then(x => x.code || x.status), await vRead(vO, { get: 'users/vO/cnotes/n1' }).then(x => x.status === 200 ? x.j.results[0] : x.code)];
  check('CN4 the coach deletes it; then it is gone for the student too', cnDel[0] === 200 && cnDel[1] === null, cnDel);
  // 動態貼文的加油和留言：users/{主人}/feed/{id}；看得到主人紀錄的人讀寫，寫的人和主人刪得掉，誰都不能改
  const fdOn = 'logs/l1', fdC = u => 'c_' + u + '_logs%2Fl1', fdDoc = (from, o = {}) => ({ kind: 'cheer', from, fromName: from, on: fdOn, at: '2026-12-06T10:00:00.000Z', _s: STAMP, ...o }), fdSay = (from, o = {}) => fdDoc(from, { kind: 'say', text: '好厲害', ...o });
  const fdSend = (c, w) => post(VS, '/api/commit', { cookie: c, body: { writes: [w] } }).then(x => x.code || x.status), fdSet = (c, id, data) => fdSend(c, { set: 'users/vO/feed/' + id, data }), NOPE = 'permission-denied';
  const fdW = [await fdSet(vF, fdC('vF'), fdDoc('vF')), await fdSet(vC, 's1', fdSay('vC')), await fdSet(vO, 's2', fdSay('vO')), await fdSet(vF, 's3', fdSay('vF'))];
  check('FD1 family, the coach and the owner can cheer and comment on the owner\'s post', JSON.stringify(fdW) === '[200,200,200,200]', fdW);
  const fdNo = [await fdSet(vX, fdC('vX'), fdDoc('vX')), await fdSet(vX, 's9', fdSay('vX')), await fdSet(vF, 's9', fdSay('vC')), await fdSet(vF, 'c_vF_x', fdDoc('vF')), await fdSet(vF, 's9', fdDoc('vF')), await fdSet(vF, 's9', fdSay('vF', { text: ' ' })), await fdSet(vF, 's9', fdSay('vF', { text: 'x'.repeat(501) })),
    await fdSet(vF, 's9', fdSay('vF', { on: 'videos/v1' })), await fdSet(vF, 's9', fdSay('vF', { extra: 1 })), await fdSet(vF, 's9', fdSay('vF', { at: 'now' })), await fdSet(vF, 's3', fdSay('vF', { text: '改掉' })), await fdSet(vF, fdC('vF'), fdDoc('vF'))];
  check('FD2 a stranger, writing as someone else, a second cheer, an empty or too long comment, another kind of post, extra fields and edits are refused', JSON.stringify(fdNo) === JSON.stringify(Array(12).fill(NOPE)), fdNo);
  const fdL = await Promise.all([vO, vC, vF, vX].map(c => vRead(c, { list: 'users/vO/feed' }).then(x => x.status === 200 ? x.j.results[0].length : x.code)));
  check('FD3 everyone who sees the owner\'s records reads them all; a stranger reads none', JSON.stringify(fdL) === JSON.stringify([4, 4, 4, NOPE]), fdL);
  const fdDel = [await fdSend(vC, { delete: 'users/vO/feed/s3' }), await fdSend(vX, { delete: 'users/vO/feed/s3' }), await fdSend(vF, { delete: 'users/vO/feed/' + fdC('vF') }), await fdSend(vO, { delete: 'users/vO/feed/s1' }), await fdSend(vF, { delete: 'users/vO/feed/s3' })];
  check('FD4 only the writer and the owner of the post can delete one', JSON.stringify(fdDel) === JSON.stringify([NOPE, NOPE, 200, 200, 200]), fdDel);
  const vmod = await import(pathToFileURL(path.join(ROOT, 'server', 'lib', 'videos.mjs')).href);
  check('V13 the real limits: 95 MB per video, 20 GB per account; wrangler.toml binds the bucket as VIDEOS', vmod.VIDEO_MAX === 95 * 1024 * 1024 && vmod.VIDEO_CAP === 20 * 1024 ** 3
    && /\[\[r2_buckets\]\]\nbinding = "VIDEOS"\nbucket_name = "home-gym-videos"\n/.test(fs.readFileSync(path.join(ROOT, 'wrangler.toml'), 'utf8')), [vmod.VIDEO_MAX, vmod.VIDEO_CAP]);
  const rulesMod = await import(pathToFileURL(path.join(libDir, 'rules.mjs')).href);
  const pageSync = /const SYNC_SETTINGS = (\[[^\]]*\]);/.exec(fs.readFileSync(path.join(ROOT, '運動筆記.html'), 'utf8'));
  check('V15 the settings the page syncs and the settings the server accepts are the same list, with nothing from the AI needs form (needs), the local AI, the camera or the last backup time',
    !!pageSync && JSON.stringify(JSON.parse(pageSync[1].replace(/'/g, '"'))) === JSON.stringify(rulesMod.SYNC_SETTINGS) && !['needs', 'ai', 'cameraId', 'lastBackupAt', 'schedV'].some(k => rulesMod.SYNC_SETTINGS.includes(k)), [pageSync && pageSync[1], rulesMod.SYNC_SETTINGS]);
  r = await req(MAIN, 'GET', '/api/videos/v1', { cookie: await login('uV', 'v@example.com') });
  check('V14 a server without a bucket still answers "no such video" (the in-memory stand-in)', r.status === 404 && r.code === 'not-found', r.text);

  /* ==================== 10. 在伺服器裡面當作某個人（連接器要用的）：cli/lib/actions.mjs 原封不動拿來跑 ==================== */
  const actions = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'actions.mjs')).href);
  const env = { DB: memDb, TIMEZONE: 'Asia/Taipei' };
  await lib.openSession(env, { uid: 'uA', email: 'A@Example.com', name: '阿明', verified: true }, true);
  await lib.openSession(env, { uid: 'uB', email: 'b@example.com', name: '小美', verified: true }, true);
  await lib.openSession(env, { uid: 'uN', email: 'n@example.com', name: '沒驗證', verified: false }, true);
  const A = await lib.getAccount(env, 'uA'), B = await lib.getAccount(env, 'uB'), N = await lib.getAccount(env, 'uN');
  const sa = lib.localSession(env, A, { site: 'https://gym.example/' }), sb = lib.localSession(env, B), sn = lib.localSession(env, N);
  const taipei = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  check('C1 the in-process session looks like the command-line tool\'s: uid, lower-cased email, name, site, today() in the configured time zone',
    sa.uid === 'uA' && sa.email === 'a@example.com' && sa.name === '阿明' && sa.site === 'https://gym.example' && sa.today() === taipei
    && ['getDoc', 'listDocs', 'query', 'commit'].every(k => typeof sa[k] === 'function'), [sa.email, sa.site, sa.today()]);
  await sa.commit([{ set: 'family/main', data: { owner: 'uA', emails: ['a@example.com', 'b@example.com', 'n@example.com'] } }]);
  const w1 = await sa.commit([{ set: 'users/uA', data: { name: '阿明', email: 'a@example.com', days: [taipei] }, serverTime: ['_s'] }, { set: 'rooms/rm1', data: { name: '週六班', coach: 'uA', coachName: '阿明', open: false, invited: ['b@example.com'], members: [] }, serverTime: ['_s'] }]);
  await sb.commit([{ set: 'users/uB', data: { name: '小美', email: 'b@example.com', days: [] }, serverTime: ['_s'] }]);
  await sb.commit([{ update: 'rooms/rm1', data: {}, arrayUnion: { members: ['uB'] }, arrayRemove: { invited: ['b@example.com'] }, serverTime: ['_s'] }]);
  const rm = await sa.getDoc('rooms/rm1');
  check('C2 commit takes the tool\'s shape of writes (serverTime, arrayUnion, arrayRemove) and returns { written }', w1.written === 2 && JSON.stringify(rm.members) === '["uB"]' && rm.invited.length === 0 && Number.isInteger(rm._s), rm);
  const q1 = await sa.query('rooms', 'coach', '==', 'uA'), l1 = await sb.listDocs('users/uB/sees');
  check('C3 getDoc → data or null; listDocs and query → [{ id, data }]', (await sa.getDoc('rooms/none')) === null && q1.length === 1 && q1[0].id === 'rm1' && q1[0].data.name === '週六班' && Array.isArray(l1) && l1.length === 0, q1);
  const monday = (() => { const [y, m, dd] = taipei.split('-').map(Number), x = new Date(y, m - 1, dd); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })();
  const PLAN = { schema: 'workout-plan/v1', title: '第一週', weekOf: monday, notes: '慢慢來',
    exercises: [{ id: 'calf-raise', name: '踮腳尖', bodyParts: ['小腿'], description: '扶著椅背', cues: ['慢慢放下'] }, { id: 'sit-stand', name: '椅子深蹲', description: '坐到椅子再站起來' }],
    sessions: [{ title: 'A 下肢', day: 'sat', items: [{ exerciseId: 'sit-stand', sets: 3, reps: 10 }, { exerciseId: 'calf-raise', sets: 2, durationSec: 30, perSide: true, restSec: 45, note: '扶好' }] }] };
  let added = null, addErr = null;
  try { added = await actions.planAdd(sa, { plan: PLAN }); } catch (e) { addErr = `${e.code}: ${e.message}`; }
  check('C4 planAdd from cli/lib/actions.mjs runs unchanged inside the server', !!added && added.ok === true && added.plan && added.exercises.added.length === 2, addErr || added);
  const stored = memDb.raw.prepare("SELECT path, typeof(s) AS t FROM docs WHERE parent IN ('users/uA/plans', 'users/uA/exercises')").all();
  check('C5 and what it wrote is in the database, stamped with the server time', stored.length === 3 && stored.every(x => x.t === 'integer'), stored);
  let plans = null; try { plans = await actions.plansList(sa); } catch (e) { plans = `${e.code}: ${e.message}`; }
  check('C6 plansList reads it back', JSON.stringify(plans).includes('第一週'), plans);
  let ppl = null; try { ppl = await actions.people(sa); } catch (e) { ppl = `${e.code}: ${e.message}`; }
  check('C7 people: the coach\'s classroom with its student, and the people the coach can see',
    !!ppl && ppl.rooms && ppl.rooms.length === 1 && ppl.rooms[0].role === '教練' && JSON.stringify(ppl.rooms[0].students) === '["小美"]' && ppl.people.length === 2 && ppl.people[0].me === true && ppl.people[1].name === '小美', ppl);
  let pplB = null; try { pplB = await actions.people(sb); } catch (e) { pplB = `${e.code}: ${e.message}`; }
  check('C8 the student sees the classroom as a student, and (the switch being off) cannot see the coach', !!pplB && pplB.rooms && pplB.rooms[0].role === '學生' && pplB.people.length === 1, pplB);
  const codeOf = async fn => { try { await fn(); return 'ok'; } catch (e) { return e.code; } };
  check('C9 the access rules apply in-process too, with the tool\'s error codes (permission-denied, not-found, invalid)',
    await codeOf(() => sb.commit([{ set: 'users/uA/logs/x', data: { id: 'x', d: '{}', _u: 1 } }])) === 'permission-denied'
    && await codeOf(() => sb.listDocs('users/uA/plans')) === 'permission-denied'
    && await codeOf(() => sa.commit([{ update: 'users/uA/logs/none', data: { d: 'x' } }])) === 'not-found'
    && await codeOf(() => sa.query('rooms', 'coach', '<', 'uA')) === 'invalid'
    && await codeOf(() => sa.listDocs('users/uB/plans')) === 'ok');
  check('C10 an account whose email is not verified gets nothing, in-process as well', await codeOf(() => sn.getDoc('family/main')) === 'permission-denied' && await codeOf(() => sn.commit([{ set: 'users/uN', data: { name: 'n' } }])) === 'permission-denied');
  const big70 = await sa.commit(Array.from({ length: 70 }, (_, i) => ({ set: `users/uA/logs/l${i}`, data: { id: 'l' + i, d: '{}', _u: 1 }, serverTime: ['_s'] })));
  check('C11 more writes than fit in one request are sent in several', big70.written === 70 && (await sa.listDocs('users/uA/logs')).length === 70);
  // 把「讀完之後、寫進去之前，剛好有人改了」這件事做出來：寫進去的那一刻之前先動一下資料庫
  const hook = { fn: null, calls: 0 };
  const racyDb = { prepare: q => memDb.prepare(q), batch: async list => { if (hook.fn) { hook.calls++; hook.fn(); } return memDb.batch(list); } };
  const racy = { ...env, DB: racyDb }, whoA = { uid: 'uA', email: 'a@example.com', verified: true };
  await sa.commit([{ set: 'users/uA/kv/race', data: { id: 'race', d: 'before', _u: 1 }, serverTime: ['_s'] }]);
  hook.fn = () => memDb.raw.prepare("UPDATE docs SET v = v + 1 WHERE path = 'users/uA/kv/race'").run();   // 每一次都有人搶先改
  let aborted = null; try { await lib.commit(racy, whoA, [{ update: 'users/uA/kv/race', data: { d: 'after', _s: STAMP } }]); } catch (e) { aborted = { code: e.code, status: e.status }; }
  check('R6 a write that keeps losing the race gives up after 6 tries with 409 aborted, and writes nothing', aborted && aborted.code === 'aborted' && aborted.status === 409 && hook.calls === 6 && (await sa.getDoc('users/uA/kv/race')).d === 'before', [aborted, hook.calls]);
  hook.calls = 0;
  /* 教練 A 要放一份課表給教室 rr 的學生 B；寫進去之前，B 剛好退出了教室（家人名單不再擋人，所以拿「教室」來試） */
  { const v = memDb.raw.prepare("UPDATE meta SET v = v + 1 WHERE k = 'clock' RETURNING v").get().v;
    memDb.raw.prepare('INSERT INTO docs (path, parent, id, data, v) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET data = excluded.data, v = excluded.v')
      .run('rooms/rr', 'rooms', 'rr', JSON.stringify({ name: '搶先班', coach: 'uA', coachName: 'A', open: false, invited: [], members: ['uB'] }), v); }
  hook.fn = () => { hook.fn = null; memDb.raw.prepare("UPDATE docs SET data = ?, v = v + 1 WHERE path = 'rooms/rr'").run(JSON.stringify({ name: '搶先班', coach: 'uA', coachName: 'A', open: false, invited: [], members: [] })); };
  let late = null; try { await lib.commit(racy, whoA, [{ set: 'users/uB/inbox/race', data: { from: 'uA', fromName: 'A', room: 'rr', d: '{}', _u: 1, _s: STAMP } }]); } catch (e) { late = e.code; }
  check('R7 the rules are checked against what is true at the moment of writing: the student left the classroom in between, so the coach\'s plan is refused', late === 'permission-denied' && hook.calls === 1 && !memDb.raw.prepare("SELECT 1 FROM docs WHERE path = 'users/uB/inbox/race'").get(), [late, hook.calls]);
  memDb.raw.prepare("UPDATE docs SET data = ?, v = v + 1 WHERE path = 'family/main'").run(JSON.stringify({ owner: 'uA', emails: ['a@example.com', 'b@example.com', 'n@example.com'] }));
  const viaToken = await lib.createToken(env, A, 'x');
  const who = await lib.authenticate(new Request('https://gym.example/api/me', { headers: { authorization: 'Bearer ' + viaToken.token } }), env);
  lib.bearerResolvers.push(async (t, e) => (t === 'connector-token-1' ? lib.getAccount(e, 'uB') : null));
  const who2 = await lib.authenticate(new Request('https://gym.example/mcp', { headers: { authorization: 'Bearer connector-token-1' } }), env);
  const who3 = await lib.authenticate(new Request('https://gym.example/mcp', { headers: { authorization: 'Bearer connector-token-2' } }), env);
  lib.bearerResolvers.length = 0;
  check('C12 authenticate(request, env) → { uid, email, name, photo, via }; other kinds of bearer tokens can be plugged in (for the connector)',
    who && who.uid === 'uA' && who.via === 'token' && who.email === 'A@Example.com' && who.verified === true && who2 && who2.uid === 'uB' && who3 === null, [who, who2, who3]);

  console.log(`${pass}/${pass + fail}`);
})().catch(e => { console.error('CRASH', e); fail++; }).finally(async () => {
  for (const c of cleanups.reverse()) await c().catch(() => {});
  for (const c of children) c.kill('SIGTERM');
  await sleep(150);
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
});

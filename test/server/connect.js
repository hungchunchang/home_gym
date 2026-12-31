// 連接器（server/lib/connect.mjs：OAuth + 已經連上的清單 + /mcp），搬進同一支 Worker、改用資料庫之後的版本。
// 用法：node test/server/connect.js [--unit-only|--e2e-only]     環境變數：PORT_BASE（預設 9360）
// 三台本機伺服器（都只聽 127.0.0.1，資料庫都是新的）：
//   U  +1  假的動作 + 可以撥的時鐘（登記、登入、換通行證、MCP 的規矩、每個工具把參數交給哪個動作）
//   V  +2  另一個資料庫（別的資料庫簽的東西，這裡不認）；也不先跑 migrations，讓程式自己建表
//   E  +3  真的動作（cli/lib/actions.mjs）接真的資料和存取規則，整條路走一遍；最後量每個工具用了幾次資料庫查詢
// 帳號都是假的（測試專用的登入）。不開瀏覽器、不出聲、不連外面。
const path = require('path'), fs = require('fs'), os = require('os'), crypto = require('crypto'), { pathToFileURL } = require('url');
const REPO = path.resolve(__dirname, '..', '..');
const PB = +(process.env.PORT_BASE || 9360);
const WORK = path.join(os.tmpdir(), `hg-connect-${process.pid}-${Date.now()}`);
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 1500) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const b64u = b => Buffer.from(b).toString('base64url');
const pkce = () => { const verifier = b64u(crypto.randomBytes(40)); return { verifier, challenge: b64u(crypto.createHash('sha256').update(verifier).digest()) }; };
const sha = t => crypto.createHash('sha256').update(t).digest('hex');
const CLAUDE = 'https://claude.ai/api/mcp/auth_callback';
const form = o => new URLSearchParams(Object.entries(o).filter(([, v]) => v != null));
const pad = n => String(n).padStart(2, '0'), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = n => { const [y, m, dd] = todayIn('Asia/Taipei').split('-').map(Number), d = new Date(y, m - 1, dd + n); return ymd(d); };   // 從台北的今天算（連接器照台北的日子判斷「還沒到」）；用機器的日子算的話，台北已經過午夜、機器還沒過的那幾個小時會差一天
const todayIn = tz => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

/** initialize 回的自我介紹：名字、標題、版本，加上 2025-11-25 版的 websiteUrl 和 icons（都用這一台自己的網址，沒有寫死的主機） */
const ICON_FILES = [['icon.svg', 'image/svg+xml', ['any']], ['icon-192.png', 'image/png', ['192x192']], ['icon-512.png', 'image/png', ['512x512']]];
const infoOk = (info, origin, version) => !!info && info.name === 'home-gym' && info.title === 'HomeGym家裡健身' && info.version === version && info.websiteUrl === origin + '/'
  && Array.isArray(info.icons) && info.icons.length === ICON_FILES.length
  && ICON_FILES.every(([f, type, sizes], i) => info.icons[i].src === `${origin}/${f}` && info.icons[i].mimeType === type && eq(info.icons[i].sizes, sizes))
  && !JSON.stringify(info).replaceAll(origin, '').includes('http');
/** 自我介紹裡的每一個圖示網址：要真的拿得到，型態對，內容和 repo 的 icons/ 一模一樣 */
async function iconsServed(info, iconDir) {
  const out = [];
  for (const ic of info.icons || []) {
    const r = await fetch(ic.src), body = Buffer.from(await r.arrayBuffer()), file = path.join(iconDir, path.basename(new URL(ic.src).pathname));
    out.push({ src: new URL(ic.src).pathname, status: r.status, type: r.headers.get('content-type'), same: fs.existsSync(file) && body.equals(fs.readFileSync(file)) && body.length > 100, want: ic.mimeType });
  }
  return out;
}
const seen = [];   // 每個回應都記下來，最後檢查沒有把不該出現的東西漏出去
/** 對某一台伺服器講 HTTP。body 是物件就送 JSON，是 URLSearchParams 就送表單 */
function client(S) {
  async function call(method, p, { headers, body, cookie, origin } = {}) {
    const h = new Headers(headers || {});
    if (!h.has('accept-language')) h.set('accept-language', 'zh-TW,zh;q=0.9');   // 測試裡的人用中文的瀏覽器（D23：伺服器畫的頁面跟著瀏覽器的語言；要測別的語言就自己帶）
    let b = body;
    if (b instanceof URLSearchParams) { b = b.toString(); h.set('content-type', 'application/x-www-form-urlencoded'); }
    else if (b && typeof b === 'object') { b = JSON.stringify(b); if (!h.has('content-type')) h.set('content-type', 'application/json'); }
    if (cookie) h.set('cookie', cookie);
    if (origin !== undefined && origin !== null) h.set('origin', origin);
    const res = await fetch(S.url + p, { method, headers: h, body: method === 'GET' || method === 'HEAD' ? undefined : b, redirect: 'manual' });
    const text = await res.text(); let j = null; try { j = JSON.parse(text); } catch (e) { /* 不是 JSON */ }
    const out = { status: res.status, h: res.headers, text, j, loc: res.headers.get('location'), n: Number(res.headers.get('x-d1-statements')), q: Number(res.headers.get('x-d1-queries')) };
    seen.push(`${method} ${p} → ${res.status} ${out.loc || ''} ${res.headers.get('www-authenticate') || ''} ${text}`);
    return out;
  }
  const O = S.url;
  /** 測試專用的登入：拿到網頁那種登入（cookie） */
  async function account(sub, email, name, extra) {
    const r = await call('POST', '/api/dev/login', { body: { sub, email, name, ...(extra || {}) }, origin: O });
    const cookie = r.h.getSetCookie().map(c => c.split(';')[0]).join('; ');
    if (r.status !== 200 || !cookie) throw new Error(`account ${sub}: ${r.status} ${r.text}`);
    return { uid: sub, email, name, cookie };
  }
  const register = (uris, extra) => call('POST', '/register', { body: { client_name: 'Claude', redirect_uris: uris, ...(extra || {}) } });
  const authUrl = (cid, pk, o = {}) => '/authorize?' + form({ response_type: 'code', client_id: cid, redirect_uri: o.redirect === undefined ? CLAUDE : o.redirect, code_challenge: pk.challenge, code_challenge_method: 'S256', state: 'st-123', ...o.params }).toString();
  const reqOf = loc => new URLSearchParams(String(loc).split('#/connect?')[1] || '');
  /** 網頁按「允許」或「不要」時做的事 */
  const allow = (req, who, o = {}) => call('POST', '/api/connect/allow', { body: { req, ...(o.more || {}) }, cookie: who && who.cookie, origin: o.origin === undefined ? O : o.origin, headers: o.headers });
  const deny = (req, who, o = {}) => call('POST', '/api/connect/deny', { body: { req }, cookie: who && who.cookie, origin: o.origin === undefined ? O : o.origin, headers: o.headers });
  const codeOf = r => (r.j && r.j.redirect ? new URL(r.j.redirect).searchParams.get('code') : null);
  /** 從登記走到按「允許」拿到授權碼（還沒換通行證） */
  async function toCode(who, o = {}) {
    const redirect = o.redirect || CLAUDE, pk = pkce();
    const reg = await register([redirect], o.name ? { client_name: o.name } : null);
    const a = await call('GET', authUrl(reg.j.client_id, pk, { redirect, params: o.params }));
    const req = reqOf(a.loc).get('req');
    const al = await allow(req, who);
    return { cid: reg.j.client_id, pk, a, req, al, code: codeOf(al), redirect };
  }
  const exchange = (x, o = {}) => call('POST', '/token', { body: form({ grant_type: 'authorization_code', code: x.code, code_verifier: x.pk.verifier, client_id: x.cid, redirect_uri: x.redirect, ...o }) });
  /** 從登記走到拿到通行證 */
  async function connect(who, o = {}) {
    const x = await toCode(who, o), tok = await exchange(x);
    return { ...x, tok, access: tok.j && tok.j.access_token, refresh: tok.j && tok.j.refresh_token };
  }
  const refresh = (x, o = {}) => call('POST', '/token', { body: form({ grant_type: 'refresh_token', refresh_token: x.refresh, client_id: x.cid, ...o }) });
  const rpc = (access, msg, o = {}) => call('POST', '/mcp', { headers: { ...(access ? { authorization: 'Bearer ' + access } : {}), accept: 'application/json, text/event-stream', 'content-type': 'application/json', ...(o.headers || {}) }, body: typeof msg === 'string' ? msg : JSON.stringify(msg) });
  const tool = (access, name, args, o) => rpc(access, { jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } }, o);
  /** 工具的結果：{ err, text, data } */
  const run = async (access, name, args) => { const x = await tool(access, name, args), r = x.j && x.j.result, text = r && r.content && r.content[0] ? r.content[0].text : ''; let data = null; try { data = JSON.parse(text); } catch (e) { const cut = text.indexOf('\n\n{'); if (cut >= 0) try { data = JSON.parse(text.slice(cut + 2)); } catch (e2) { /* 說明文字 */ } } return { status: x.status, n: x.n, q: x.q, err: !r || r.isError === true, text, data }; };
  const grants = who => call('GET', '/api/grants', { cookie: who.cookie });
  const ungrant = (who, id, o = {}) => call('DELETE', '/api/grants/' + encodeURIComponent(id), { cookie: who.cookie, origin: o.origin === undefined ? O : o.origin, headers: { 'content-type': 'application/json', ...(o.headers || {}) } });
  const commitAs = async (who, writes) => { const r = await call('POST', '/api/commit', { body: { writes }, cookie: who.cookie, origin: O }); if (r.status !== 200) throw new Error(`seed ${r.status} ${r.text} ← ${JSON.stringify(writes).slice(0, 300)}`); return r; };
  const readAs = async (who, op) => { const r = await call('POST', '/api/read', { body: { ops: [op] }, cookie: who.cookie, origin: O }); if (r.status !== 200) throw new Error(`read ${JSON.stringify(op)}: ${r.status} ${r.text}`); return r.j.results[0]; };
  return { O, call, account, register, authUrl, reqOf, allow, deny, codeOf, toCode, exchange, connect, refresh, rpc, tool, run, grants, ungrant, commitAs, readAs };
}
const wa = x => x.h.get('www-authenticate') || '';
const backErr = x => { const u = x.loc ? new URL(x.loc) : null; return u ? [u.origin + u.pathname, u.searchParams.get('error'), u.searchParams.get('state'), u.searchParams.get('iss')] : [x.status]; };
const tableRows = (S, sql, ...args) => S.db.raw.prepare(sql).all(...args);

async function unit(D) {
  /* ---------- 假的動作、可以撥的時鐘 ---------- */
  let clock = null;
  const calls = []; let actionError = null, actionResult = null;
  const actions = {};
  for (const name of ['people', 'exercises', 'plansList', 'planShow', 'logs', 'summary', 'guide', 'planAdd', 'planAssign', 'logAdd', 'recordsAdd', 'recordsChange', 'day', 'logNote', 'activities', 'activityAdd', 'bests', 'insights', 'athleteSet', 'exerciseAlias', 'needsSave', 'notesList', 'noteAdd', 'exerciseDemo', 'exerciseGuide']) {
    actions[name] = async (session, opts) => {
      calls.push({ name, session, opts, today: session.today() });
      if (actionError) { const e = actionError; actionError = null; throw e; }
      if (actionResult) { const r = actionResult; actionResult = null; return r; }
      return name === 'guide' ? { text: '## 欄位規則\n- title：課表名稱' } : name === 'people' ? { rooms: [], people: [] } : { ok: true, from: name };
    };
  }
  const U = D.serve({ port: PB + 1, connect: D.createConnect({ actions, now: () => (clock == null ? Date.now() : clock) }) });
  const V = D.serve({ port: PB + 2, migrations: false });
  await U.ready; await V.ready;
  const u = client(U), v = client(V), O = u.O;
  const { call, register, authUrl, reqOf, allow, deny, codeOf, toCode, exchange, connect, refresh, rpc, tool } = u;
  const ANN = await u.account('sub-an', 'an@example.com', '小安'), BAO = await u.account('sub-bao', 'bao@example.com', '阿寶');

  /* ---------- 說明文件、不是這裡的網址 ---------- */
  let r = await call('GET', '/.well-known/oauth-protected-resource'), r2 = await call('GET', '/.well-known/oauth-protected-resource/mcp');
  check('M1 the resource document names the MCP address and this server as its sign-in server, at both paths clients try', r.status === 200 && r.j.resource === O + '/mcp' && eq(r.j.authorization_servers, [O]) && eq(r.j.bearer_methods_supported, ['header']) && eq(r.j.scopes_supported, ['home-gym']) && r2.text === r.text && /max-age=3600/.test(r.h.get('cache-control')), r.j);
  const metas = [];
  for (const p of ['/.well-known/oauth-authorization-server', '/.well-known/openid-configuration', '/.well-known/oauth-authorization-server/mcp', '/.well-known/openid-configuration/mcp', '/mcp/.well-known/openid-configuration']) metas.push(await call('GET', p));
  const m = metas[0].j || {};
  check('M2 the sign-in server document is served at every path clients try, with the endpoints, code flow, PKCE S256, public clients, registration and the iss flag; it does not claim client-id documents',
    metas.every(x => x.status === 200 && x.text === metas[0].text) && m.issuer === O && m.authorization_endpoint === O + '/authorize' && m.token_endpoint === O + '/token' && m.registration_endpoint === O + '/register'
    && eq(m.response_types_supported, ['code']) && eq(m.grant_types_supported, ['authorization_code', 'refresh_token']) && eq(m.code_challenge_methods_supported, ['S256']) && eq(m.token_endpoint_auth_methods_supported, ['none'])
    && m.authorization_response_iss_parameter_supported === true && !('client_id_metadata_document_supported' in m), m);
  const req0 = p => new Request(O + p), env0 = U.env;
  const nulls = [];
  for (const p of ['/', '/index.html', '/api/me', '/api/read', '/api/tokens', '/auth/google/start', '/callback', '/nope', '/api/connect', '/api/connect/other', '/api/grants/x/y']) nulls.push(await D.connectRoute(p === '/api/connect/other' ? new Request(O + p, { method: 'POST' }) : req0(p), env0, {}));
  const meStill = await call('GET', '/api/me', { cookie: ANN.cookie }), getAllow = await call('GET', '/api/connect/allow', { cookie: ANN.cookie }), oldCb = await call('POST', '/callback', { body: form({ req: 'x' }) });
  check('M3 everything that is not the connector\'s is left to the rest of the server (the page, /api/me, sign-in, the old /callback): the connector answers nothing there, and opening an "allow" address by hand does nothing',
    nulls.every(x => x === null) && meStill.status === 200 && meStill.j.user.uid === 'sub-an' && getAllow.status === 404 && oldCb.status !== 200 && !oldCb.loc, [nulls.map(x => x === null), meStill.status, getAllow.status, oldCb.status]);
  r = await call('OPTIONS', '/mcp', { headers: { 'access-control-request-method': 'POST' }, origin: 'https://inspector.example' });
  const r3 = await call('GET', '/token'), gr0 = await u.grants(ANN), pre = await call('OPTIONS', '/api/grants', { origin: 'https://inspector.example' });
  check('M4 a wrong method says which is allowed, a preflight is answered, and every OAuth/MCP answer carries the cross-origin headers; the page\'s own endpoints (which use the cookie) never do',
    r.status === 204 && r3.status === 405 && /POST/.test(r3.h.get('allow'))
    && [r, r3, metas[0]].every(x => x.h.get('access-control-allow-origin') === '*' && /mcp-protocol-version/.test(x.h.get('access-control-allow-headers')) && /www-authenticate/.test(x.h.get('access-control-expose-headers')))
    && gr0.status === 200 && !gr0.h.get('access-control-allow-origin') && !pre.h.get('access-control-allow-origin'), [r.status, r3.status, gr0.status, pre.status]);
  const hd = await call('HEAD', '/.well-known/oauth-authorization-server'), hd2 = await call('GET', '/.well-known/oauth-protected-resource/');
  check('M5 a HEAD request for a document, or its address with a trailing slash, is answered too', hd.status === 200 && hd2.status === 200, [hd.status, hd2.status]);

  /* ---------- 登記 ---------- */
  const okUris = [CLAUDE, 'https://claude.com/api/mcp/auth_callback', 'https://chatgpt.com/connector_platform_oauth_redirect', 'https://chatgpt.com/connector/oauth/abc123', 'https://oauth-redirect.googleusercontent.com/r/some-app', 'https://oauth-redirect-sandbox.googleusercontent.com/a/x', 'http://127.0.0.1:53211/callback', 'http://localhost:7777/cb', 'http://[::1]:9000/cb', 'https://agent.meta.ai/api/hatch/oauth/callback'];
  const before = tableRows(U, `SELECT count(*) AS n FROM sqlite_master WHERE name IN ('connect_codes','grants','grant_access')`)[0].n;
  const regs = []; for (const x of okUris) regs.push(await register([x]));
  r = regs[0];
  check('R1 the AI apps\' own addresses and tools on this computer can register; the answer is a public client with the code flow',
    regs.every(x => x.status === 201 && /^hgc_[A-Za-z0-9_-]+$/.test(x.j.client_id)) && r.j.client_name === 'Claude' && eq(r.j.redirect_uris, [CLAUDE]) && r.j.token_endpoint_auth_method === 'none' && eq(r.j.grant_types, ['authorization_code', 'refresh_token']) && eq(r.j.response_types, ['code'])
    && Math.abs(r.j.client_id_issued_at - Date.now() / 1000) < 60 && r.h.get('cache-control') === 'no-store', regs.map(x => x.status));
  const rowsNow = () => ['connect_codes', 'grants', 'grant_access'].map(t => tableRows(U, `SELECT count(*) AS n FROM ${t}`)[0].n);
  check('R1b registering stores nothing (anyone can do it): after nine registrations the only row is the signing key, and a registration costs no database query once the key is in memory',
    before === 3 && eq(rowsNow(), [0, 0, 0]) && tableRows(U, `SELECT count(*) AS n FROM connect_keys`)[0].n === 1 && regs[1].n === 0 && regs[8].n === 0, [before, rowsNow(), regs.map(x => x.n)]);
  const badUris = ['https://evil.example/cb', 'https://agent.meta.ai/other/callback', 'https://muse.ai/api/hatch/oauth/callback', 'https://claude.ai.evil.example/cb', 'https://evil.example/https://claude.ai/', 'http://claude.ai/cb', 'http://192.168.1.5:8000/cb', 'https://claude.ai/cb#frag', 'https://user:pw@claude.ai/cb', 'https://chatgpt.com.evil.example/x', 'javascript:alert(1)', 'not a url', 'http://127.0.0.1.evil.example/cb', 'https://oauth-redirect.googleusercontent.com.evil.example/r/x'];
  const refused = []; for (const x of badUris) refused.push(await register([x]));
  const mixed = await register([CLAUDE, 'https://evil.example/cb']), none = await register([]), notJson = await call('POST', '/register', { body: 'hello', headers: { 'content-type': 'application/json' } });
  check('R2 any other address is refused: other sites, look-alike hosts, plain http, fragments, user:password, one bad address among good ones, an empty list, a body that is not JSON',
    refused.every(x => x.status === 400 && x.j.error === 'invalid_redirect_uri') && mixed.status === 400 && none.status === 400 && notJson.status === 400 && notJson.j.error === 'invalid_client_metadata', refused.map(x => x.status));
  U.env.REDIRECTS = 'https://app.example, https://*.tools.example/cb/*';
  const x1 = await register(['https://app.example/any/path']), x2 = await register(['https://a.tools.example/cb/1']), x3 = await register(['https://evil.example/?x=.tools.example/cb/1']), x4 = await register(['https://a.tools.example/other']), x6 = await register(['https://evil.example/a.tools.example/cb/1']);
  delete U.env.REDIRECTS;
  const x5 = await register(['https://app.example/any/path']);
  check('R3 extra addresses can be allowed by setting; a wildcard in the host never reaches into another site', x1.status === 201 && x2.status === 201 && x3.status === 400 && x4.status === 400 && x5.status === 400 && x6.status === 400, [x1.status, x2.status, x3.status, x4.status, x5.status, x6.status]);
  check('R4 the pattern check itself: host wildcard stops at / ? # @, a bare host means any path', D.patternOk('https://*.e.com', new URL('https://a.e.com/x')) && !D.patternOk('https://*.e.com', new URL('https://evil.com/.e.com')) && !D.patternOk('https://*.e.com', new URL('https://evil.com@x.e.com.z/')) && D.patternOk('http://127.0.0.1:*', new URL('http://127.0.0.1:5000/cb')) && !D.patternOk('http://127.0.0.1:*', new URL('http://127.0.0.1.evil.example:5000/cb')) && D.patternOk('https://claude.ai', new URL('https://claude.ai/a/b?c=1')) && !D.patternOk('https://claude.ai', new URL('https://claude.ai.x/')) && D.redirectUrl('https://claude.ai/cb#x') === null);
  const noName = await call('POST', '/register', { body: { redirect_uris: [CLAUDE] } }), longName = await call('POST', '/register', { body: { client_name: 'N'.repeat(300) + '\n<b>', redirect_uris: [CLAUDE] } });
  check('R5 a client without a name is shown by its host; an over-long name is cut to 60 characters', noName.j.client_name === 'claude.ai' && longName.j.client_name.length === 60, [noName.j.client_name, longName.j.client_name.length]);

  /* ---------- /authorize ---------- */
  const cid = regs[0].j.client_id, pk = pkce();
  let a = await call('GET', authUrl(cid, pk));
  let q = reqOf(a.loc);
  check('A1 a good request sends the person to this same site\'s connect page with a signed request, the app\'s name and where the answer will go',
    a.status === 302 && a.loc.startsWith(O + '/#/connect?') && /^hgq_[A-Za-z0-9_-]{20,6000}$/.test(q.get('req')) && q.get('app') === 'Claude' && q.get('host') === 'claude.ai' && !q.has('to') && a.h.get('cache-control') === 'no-store', a.loc);
  const REQ = q.get('req');
  r = await call('GET', authUrl('hgc_' + 'A'.repeat(80), pk)); r2 = await call('GET', authUrl(cid.slice(0, -3) + 'abc', pk));
  const noCid = await call('GET', '/authorize?response_type=code');
  check('A2 an app this server did not register gets an error page in Chinese, and nobody is redirected anywhere', [r, r2, noCid].every(x => x.status === 400 && !x.loc && /text\/html/.test(x.h.get('content-type')) && /不認得這個應用程式/.test(x.text) && /lang="zh-Hant"/.test(x.text)), [r.status, r2.status, noCid.status]);
  r = await call('GET', authUrl(cid, pk, { redirect: 'https://claude.ai/other' })); r2 = await call('GET', authUrl(cid, pk, { redirect: 'https://evil.example/cb' }));
  check('A3 a return address that is not the registered one gets the error page, not a redirect', [r, r2].every(x => x.status === 400 && !x.loc && /回傳的位址對不上/.test(x.text)), [r.status, r2.status]);
  r = await call('GET', authUrl(cid, { challenge: '' })); r2 = await call('GET', authUrl(cid, pk, { params: { code_challenge_method: 'plain' } }));
  const noMethod = await call('GET', authUrl(cid, pk, { params: { code_challenge_method: null } }));
  check('A4 no PKCE, or PKCE that is not S256: the app is told with an error, its state and this server\'s name', [r, r2, noMethod].every(x => x.status === 302 && eq(backErr(x), [CLAUDE, 'invalid_request', 'st-123', O])), [backErr(r), backErr(r2), backErr(noMethod)]);
  r = await call('GET', authUrl(cid, pk, { params: { response_type: 'token' } }));
  check('A5 only the code flow is offered', eq(backErr(r), [CLAUDE, 'unsupported_response_type', 'st-123', O]), backErr(r));
  r = await call('GET', authUrl(cid, pk, { params: { resource: O + '/mcp' } })); r2 = await call('GET', authUrl(cid, pk, { params: { resource: O } }));
  const badRes = await call('GET', authUrl(cid, pk, { params: { resource: 'https://other.example/mcp' } }));
  check('A6 the resource parameter is accepted when it names this server and refused otherwise', /#\/connect\?/.test(r.loc) && /#\/connect\?/.test(r2.loc) && eq(backErr(badRes), [CLAUDE, 'invalid_target', 'st-123', O]), [r.status, r2.status, backErr(badRes)]);
  const loopCid = regs[6].j.client_id;
  r = await call('GET', authUrl(loopCid, pk, { redirect: 'http://127.0.0.1:60001/callback' })); r2 = await call('GET', authUrl(loopCid, pk, { redirect: 'http://127.0.0.1:60001/other' }));
  const loopHost = await call('GET', authUrl(loopCid, pk, { redirect: 'http://localhost:53211/callback' }));
  check('A7 a tool on this computer may come back on a different port than it registered, but not a different path or host', /#\/connect\?/.test(r.loc) && reqOf(r.loc).get('host') === '127.0.0.1:60001' && r2.status === 400 && loopHost.status === 400, [r.status, r2.status, loopHost.status]);
  const two = await register([CLAUDE, 'https://claude.com/api/mcp/auth_callback']);
  r = await call('GET', authUrl(cid, pk, { redirect: null })); r2 = await call('GET', authUrl(two.j.client_id, pk, { redirect: null }));
  check('A8 the return address may be left out only when the app registered exactly one', /#\/connect\?/.test(r.loc) && r2.status === 400, [r.status, r2.status]);
  r = await call('POST', '/authorize', { body: form({ response_type: 'code', client_id: cid, redirect_uri: CLAUDE, code_challenge: pk.challenge, code_challenge_method: 'S256' }) });
  const noStateReq = reqOf(r.loc).get('req');
  const longState = await call('GET', authUrl(cid, pk, { params: { state: 's'.repeat(2001) } })), wideState = await call('GET', authUrl(cid, pk, { params: { state: '長'.repeat(1500) } }));
  check('A9 the same request sent as a form post works; an over-long state (by count, or by size once encoded) is refused so the request always fits what the page accepts', r.status === 302 && /^hgq_/.test(noStateReq) && new URL(longState.loc).searchParams.get('error') === 'invalid_request' && new URL(wideState.loc).searchParams.get('error') === 'invalid_request', [r.status, longState.loc && longState.loc.slice(0, 80)]);

  /* ---------- 網頁按「允許」／「不要」 ---------- */
  let al = await allow(REQ, ANN);
  let back = al.j && al.j.redirect ? new URL(al.j.redirect) : null;
  const CODE1 = back && back.searchParams.get('code');
  check('C1 "allow" from the signed-in page: the answer is where to send the browser — the app\'s return address with a code, the app\'s state and this server\'s name; the code is random and only its hash is stored',
    al.status === 200 && back && back.origin + back.pathname === CLAUDE && /^hga_[A-Za-z0-9_-]{43}$/.test(CODE1) && back.searchParams.get('state') === 'st-123' && back.searchParams.get('iss') === O && al.h.get('cache-control') === 'no-store'
    && eq(tableRows(U, `SELECT h, uid, app, host FROM connect_codes`), [{ h: sha(CODE1), uid: 'sub-an', app: 'Claude', host: 'claude.ai' }]), [al.status, al.text.slice(0, 200)]);
  const PAT = (await call('POST', '/api/tokens', { body: { label: 'cli' }, cookie: ANN.cookie, origin: O })).j.token;
  const A0 = await connect(ANN);
  const noCookie = await allow(REQ, null), withPat = await allow(REQ, null, { headers: { authorization: 'Bearer ' + PAT } }), withPass = await allow(REQ, null, { headers: { authorization: 'Bearer ' + A0.access } }),
    patAndCookie = await allow(REQ, ANN, { headers: { authorization: 'Bearer ' + PAT } }), cross = await allow(REQ, ANN, { origin: 'https://evil.example' }),
    notJsonA = await call('POST', '/api/connect/allow', { body: form({ req: REQ }), cookie: ANN.cookie, origin: O }), plain = await call('POST', '/api/connect/allow', { body: JSON.stringify({ req: REQ }), headers: { 'content-type': 'text/plain' }, cookie: ANN.cookie }),
    denyPat = await deny(REQ, null, { headers: { authorization: 'Bearer ' + PAT } }), denyCross = await deny(REQ, ANN, { origin: 'https://evil.example' }), denyNone = await deny(REQ, null);
  check('C2 only the signed-in page itself can answer: no cookie is 401; a personal token or a connector pass (alone, or sent along with the cookie) does not count; another site\'s origin is 403; a form or plain-text post is 400 — for "allow" and for "no" alike, and none of them yields a code',
    noCookie.status === 401 && withPat.status === 403 && withPass.status === 401 && patAndCookie.status === 403 && cross.status === 403 && notJsonA.status === 400 && plain.status === 400 && denyPat.status === 403 && denyCross.status === 403 && denyNone.status === 401
    && [noCookie, withPat, withPass, patAndCookie, cross, notJsonA, plain, denyPat, denyCross, denyNone].every(x => !(x.j && x.j.redirect) && x.j && x.j.error && typeof x.j.error.code === 'string'),
    [noCookie.status, withPat.status, withPass.status, patAndCookie.status, cross.status, notJsonA.status, plain.status, denyPat.status, denyCross.status, denyNone.status]);
  const flip = REQ.slice(0, 40) + (REQ[40] === 'A' ? 'B' : 'A') + REQ.slice(41), tail = REQ.slice(0, -1) + (REQ.slice(-1) === 'A' ? 'B' : 'A');
  const kinds = [flip, tail, cid, 'hgq_' + cid.slice(4), CODE1, '', 'hgq_' + 'A'.repeat(100), 'hgq_', REQ + 'A', 12345, null, { a: 1 }];
  const bads = []; for (const k of kinds) bads.push(await allow(k, ANN));
  const badsNo = []; for (const k of [flip, cid, '']) badsNo.push(await deny(k, ANN));
  const heldBefore = tableRows(U, `SELECT count(*) AS n FROM connect_codes WHERE h = ?`, sha(CODE1))[0].n;
  clock = Date.now() + 9 * 60 * 1000; const inTime = await allow(REQ, ANN);
  const heldAfter = tableRows(U, `SELECT count(*) AS n FROM connect_codes WHERE h = ?`, sha(CODE1))[0].n, oldCode = await exchange({ code: CODE1, pk, cid, redirect: CLAUDE });
  clock = Date.now() + 10 * 60 * 1000 + 5000; const late = await allow(REQ, ANN), lateNo = await deny(REQ, ANN); clock = null;
  check('C3 a request that was altered (one character anywhere), is another kind of thing (a client id, a code), is empty or not text, or is older than ten minutes is refused with 400 and no code (the late one says so) — for "allow" and for "no"; issuing a new code sweeps the ones that ran out',
    bads.every(x => x.status === 400 && x.j.error.code === 'invalid-argument' && !x.j.redirect) && badsNo.every(x => x.status === 400) && inTime.status === 200 && late.status === 400 && /等太久/.test(late.j.error.message) && lateNo.status === 400 && /不完整/.test(bads[0].j.error.message) && heldBefore === 1 && heldAfter === 0 && oldCode.status === 400,
    [bads.map(x => x.status), inTime.status, late.status, late.j && late.j.error]);
  const dn = await deny(REQ, ANN); back = dn.j && dn.j.redirect ? new URL(dn.j.redirect) : null;
  check('C4 "no" from the page: the app is told access was denied, with its state and this server\'s name, and gets no code', dn.status === 200 && back && back.origin + back.pathname === CLAUDE && back.searchParams.get('error') === 'access_denied' && back.searchParams.get('state') === 'st-123' && back.searchParams.get('iss') === O && !back.searchParams.has('code'), dn.text);
  al = await allow(noStateReq, ANN); const dn2 = await deny(noStateReq, ANN);
  check('C5 no state in, no state out', al.status === 200 && !new URL(al.j.redirect).searchParams.has('state') && !new URL(dn2.j.redirect).searchParams.has('state') && /^hga_/.test(codeOf(al)), [al.text, dn2.text]);
  const out1 = await call('POST', '/auth/logout', { body: {}, cookie: BAO.cookie, origin: O }), afterOut = await allow(REQ, BAO);
  const BAO2 = await u.account('sub-bao', 'bao@example.com', '阿寶');
  check('C6 after signing out of the page, that browser can no longer allow anything', out1.status === 200 && afterOut.status === 401, [out1.status, afterOut.status]);
  const asBao = await allow(REQ, BAO2, { more: { uid: 'sub-an', email: 'an@example.com', name: '小安' } });
  const tb = await exchange({ code: codeOf(asBao), pk, cid, redirect: CLAUDE });
  calls.length = 0; await tool(tb.j.access_token, 'list_plans', {});
  check('C7 the pass belongs to whoever was signed in on the page when "allow" was pressed, whatever else the post claims', tb.status === 200 && calls.length === 1 && calls[0].session.uid === 'sub-bao' && calls[0].session.email === 'bao@example.com', [tb.status, calls[0] && calls[0].session.uid]);
  check('C7b the session handed to the actions names the AI app the pass belongs to (registered as "Claude", sending people back to claude.ai): plans it saves are marked with it', calls[0] && calls[0].session.app === 'Claude', calls[0] && calls[0].session.app);
  /* 哪一個 AI：伺服器的 aiName 和網頁的 aiKindOf 認的一樣（網頁的那一段從 運動筆記.html 拿出來跑） */
  const html = fs.readFileSync(path.join(REPO, '運動筆記.html'), 'utf8'), src = (html.match(/\nfunction aiKindOf\(g\) \{[\s\S]*?\n\}\n/) || [''])[0];
  let kindOf = null; try { kindOf = new Function('str', src + '; return aiKindOf;')(v => (v == null ? '' : String(v).trim())); } catch (e) { /* 找不到那一段 */ }
  const AI_CASES = [['Claude', 'claude.ai', 'Claude'], ['', 'claude.com', 'Claude'], ['claude-code', '127.0.0.1', 'Claude'], ['ChatGPT', 'chatgpt.com', 'ChatGPT'], ['', 'chatgpt.com', 'ChatGPT'], ['OpenAI Connector', 'example.org', 'ChatGPT'],
    ['', 'oauth-redirect.googleusercontent.com', 'Gemini'], ['Google', 'oauth-redirect-sandbox.googleusercontent.com', 'Gemini'], ['Gemini CLI', '127.0.0.1', 'Gemini'], ['Muse', 'agent.meta.ai', 'Muse'], ['', 'agent.meta.ai', 'agent.meta.ai'],
    ['', 'evilclaude.ai', 'evilclaude.ai'], ['notclaude', 'x.example', 'notclaude'], ['', '', '']];
  const aiGot = AI_CASES.map(([app, host]) => [D.aiName(app, host), kindOf ? kindOf({ app, host }) : 'none']);
  check('C7c which AI app a connection is: the three known ones by the address they send people back to, or by the name they registered; anything else keeps its own name (a look-alike address is not taken for Claude); the page tells them apart the same way',
    AI_CASES.every(([, , want], i) => aiGot[i][0] === want) && AI_CASES.every(([, , want], i) => aiGot[i][1] === ({ Claude: 'claude', ChatGPT: 'chatgpt', Gemini: 'gemini' }[want] || null)), aiGot);

  /* ---------- /token ---------- */
  const CODE = codeOf(await allow(REQ, ANN));
  let t = await call('POST', '/token', { body: form({ grant_type: 'authorization_code', code: CODE, code_verifier: pk.verifier, client_id: cid, redirect_uri: CLAUDE }) });
  const ACCESS = t.j && t.j.access_token, REFRESH = t.j && t.j.refresh_token;
  check('T1 the code plus the PKCE verifier buys a one-hour pass and a long-term one; the answer must not be cached; only hashes are stored',
    t.status === 200 && /^hgt_[A-Za-z0-9_-]{43}$/.test(ACCESS) && /^hgr_[A-Za-z0-9_-]{43}$/.test(REFRESH) && t.j.token_type === 'Bearer' && t.j.expires_in === 3600 && t.j.scope === 'home-gym' && t.h.get('cache-control') === 'no-store' && t.h.get('pragma') === 'no-cache'
    && tableRows(U, `SELECT count(*) AS n FROM grants WHERE rh = ?`, sha(REFRESH))[0].n === 1 && tableRows(U, `SELECT count(*) AS n FROM grant_access WHERE h = ?`, sha(ACCESS))[0].n === 1, t.j);
  const again = await call('POST', '/token', { body: form({ grant_type: 'authorization_code', code: CODE, code_verifier: pk.verifier, client_id: cid, redirect_uri: CLAUDE }) });
  check('T1b a code works exactly once: the same code with the same proof a second time is refused, and the first pass keeps working', again.status === 400 && again.j.error === 'invalid_grant' && !again.j.access_token && (await rpc(ACCESS, { jsonrpc: '2.0', id: 1, method: 'ping' })).status === 200, again.j);
  const wrongs = [];
  for (const o of [{ code_verifier: pkce().verifier }, { code_verifier: null }, { code_verifier: 'short' }, { redirect_uri: 'https://claude.ai/other' }, { client_id: regs[1].j.client_id }]) {
    const x = await toCode(ANN), bad = await exchange(x, o), retry = await exchange(x);
    wrongs.push([bad.status, bad.j && bad.j.error, retry.status, !!(bad.j && bad.j.access_token)]);
  }
  check('T2 the code is refused with a wrong, missing or malformed verifier, another return address, or another app\'s client id — and that failed try uses the code up (the right proof afterwards no longer works)', wrongs.every(w => eq(w, [400, 'invalid_grant', 400, false])), wrongs);
  let xx = await toCode(ANN); clock = Date.now() + 110 * 1000; const soon = await exchange(xx);
  xx = await toCode(ANN); clock += 121 * 1000; const lateCode = await exchange(xx); clock = null;
  check('T3 the code stops working after two minutes', soon.status === 200 && lateCode.status === 400 && /expired/.test(lateCode.j.error_description), [soon.status, lateCode.j]);
  xx = await toCode(ANN);
  const basic = await call('POST', '/token', { headers: { authorization: 'Basic ' + Buffer.from(encodeURIComponent(xx.cid) + ':').toString('base64') }, body: form({ grant_type: 'authorization_code', code: xx.code, code_verifier: xx.pk.verifier }) });
  xx = await toCode(ANN);
  const asJson = await call('POST', '/token', { body: { grant_type: 'authorization_code', code: xx.code, code_verifier: xx.pk.verifier, client_id: xx.cid } });
  xx = await toCode(ANN, { redirect: 'http://127.0.0.1:53211/callback' });
  const loopTok = await exchange(xx, { redirect_uri: 'http://127.0.0.1:61000/callback' });
  check('T4 the app may name itself in a Basic header, send JSON instead of a form, leave the return address out, or (a tool on this computer) come back on another port', basic.status === 200 && asJson.status === 200 && loopTok.status === 200, [basic.status, asJson.status, loopTok.status, loopTok.j]);
  xx = await toCode(ANN); const resBad = await exchange(xx, { resource: 'https://other.example/mcp' }), resOk = await exchange(xx, { resource: O + '/mcp' });
  check('T5 at the token step too, the resource has to be this server (a wrong one is refused before the code is touched)', resBad.status === 400 && resBad.j.error === 'invalid_target' && resOk.status === 200, [resBad.j, resOk.status]);
  const rf = await call('POST', '/token', { body: form({ grant_type: 'refresh_token', refresh_token: REFRESH, client_id: cid }) });
  const rf2 = await call('POST', '/token', { body: form({ grant_type: 'refresh_token', refresh_token: REFRESH }) });
  const pings = []; for (const p of [ACCESS, rf.j.access_token, rf2.j.access_token]) pings.push((await rpc(p, { jsonrpc: '2.0', id: 1, method: 'ping' })).status);
  check('T6 the long-term pass buys a new one-hour pass, and comes back unchanged (it is not swapped for a new one), as many times as needed; earlier one-hour passes keep working until they run out',
    rf.status === 200 && rf.j.refresh_token === REFRESH && rf2.status === 200 && rf2.j.refresh_token === REFRESH && /^hgt_/.test(rf.j.access_token) && new Set([ACCESS, rf.j.access_token, rf2.j.access_token]).size === 3 && rf.j.expires_in === 3600 && eq(pings, [200, 200, 200])
    && tableRows(U, `SELECT count(*) AS n FROM grants WHERE rh = ?`, sha(REFRESH))[0].n === 1, [rf.status, rf.j, pings]);
  const asRefresh = [];
  for (const [what, id] of [[ACCESS, cid], [CODE, cid], [PAT, cid], [REFRESH, regs[1].j.client_id], ['hgr_' + 'A'.repeat(43), cid], ['', cid], [REFRESH.slice(0, -1) + (REFRESH.slice(-1) === 'A' ? 'B' : 'A'), cid]]) asRefresh.push((await call('POST', '/token', { body: form({ grant_type: 'refresh_token', refresh_token: what, client_id: id }) })).j.error);
  const xc = await toCode(ANN);
  const asCode = []; for (const what of [ACCESS, REFRESH, xc.req, PAT]) asCode.push((await exchange({ ...xc, code: what })).j.error);
  const opens = []; for (const what of [REFRESH, xc.code, PAT, cid, xc.req, ANN.cookie.split('=')[1]]) opens.push((await rpc(what, { jsonrpc: '2.0', id: 1, method: 'tools/list' })).status);
  const cookieOnly = await call('POST', '/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, cookie: ANN.cookie });
  check('T7 one kind of pass is never accepted as another: a one-hour pass, a code or a personal token is not a long-term pass; a long-term pass is tied to its app; nothing but a one-hour pass opens the tools (not the long-term pass, a code, a personal token, a client id, a request, or the page\'s cookie)',
    asRefresh.every(e => e === 'invalid_grant') && asCode.every(e => e === 'invalid_grant') && opens.every(s => s === 401) && cookieOnly.status === 401, [asRefresh, asCode, opens, cookieOnly.status]);
  r = await call('POST', '/token', { body: form({ grant_type: 'client_credentials', client_id: cid }) }); r2 = await call('POST', '/token', { body: form({ grant_type: 'password', username: 'a', password: 'b' }) });
  check('T8 other grant types are refused', r.status === 400 && r.j.error === 'unsupported_grant_type' && r2.j.error === 'unsupported_grant_type', [r.j, r2.j]);
  clock = Date.now() + 59 * 60 * 1000; const at59 = (await rpc(ACCESS, { jsonrpc: '2.0', id: 1, method: 'ping' })).status;
  clock = Date.now() + 61 * 60 * 1000; const at61 = await rpc(ACCESS, { jsonrpc: '2.0', id: 1, method: 'ping' }); const rfLate = await call('POST', '/token', { body: form({ grant_type: 'refresh_token', refresh_token: REFRESH, client_id: cid }) });
  const fresh = (await rpc(rfLate.j.access_token, { jsonrpc: '2.0', id: 1, method: 'ping' })).status;
  const leftover = tableRows(U, `SELECT count(*) AS n FROM grant_access WHERE exp < ?`, clock)[0].n; clock = null;
  A0.access = (await refresh(A0)).j.access_token;   // 剛剛把時鐘撥過一小時，之前發的短期通行證都過期被清掉了：換一張新的接著用
  check('T9 a one-hour pass stops after one hour (401 that tells the app to renew); the long-term pass then buys a new one, and issuing it sweeps the expired ones out of the database', at59 === 200 && at61.status === 401 && /error="invalid_token"/.test(wa(at61)) && rfLate.status === 200 && fresh === 200 && leftover === 0, [at59, at61.status, rfLate.status, fresh, leftover]);

  /* ---------- 別的資料庫簽的東西 ---------- */
  const VAN = await v.account('sub-an', 'an@example.com', '小安');
  const vx = await v.toCode(VAN), vt = await v.exchange(vx);
  const xAuth = await call('GET', authUrl(vx.cid, pk)), xAllow = await allow(vx.req, ANN), xDeny = await deny(vx.req, ANN), xCode = await exchange({ ...vx }), xRef = await call('POST', '/token', { body: form({ grant_type: 'refresh_token', refresh_token: vt.j.refresh_token }) }), xMcp = await rpc(vt.j.access_token, { jsonrpc: '2.0', id: 1, method: 'ping' });
  const vAuth = await v.call('GET', v.authUrl(cid, pk)), vAllow = await v.allow(REQ, VAN);
  const kU = tableRows(U, `SELECT v FROM connect_keys`)[0].v, kV = tableRows(V, `SELECT v FROM connect_keys`)[0].v;
  check('T10 each database has its own signing key: an app registered at, or a request signed by, another database is not recognised here (and the other way round), and passes issued there open nothing here',
    vt.status === 200 && xAuth.status === 400 && /不認得/.test(xAuth.text) && xAllow.status === 400 && xDeny.status === 400 && xCode.status === 400 && xRef.status === 400 && xMcp.status === 401 && vAuth.status === 400 && vAllow.status === 400
    && kU !== kV && kU.length >= 43 && kV.length >= 43, [vt.status, xAuth.status, xAllow.status, xDeny.status, xCode.status, xRef.status, xMcp.status, vAuth.status, vAllow.status]);
  check('T11 on a database where nothing was set up beforehand, the connector creates its own tables the first time it needs them', tableRows(V, `SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('connect_keys','connect_codes','grants','grant_access')`)[0].n === 4 && tableRows(V, `SELECT count(*) AS n FROM sqlite_master WHERE name = 'd1_migrations'`)[0].n === 0);
  const sqlFile = fs.readFileSync(path.join(REPO, 'server/migrations/0002_connect.sql'), 'utf8').split('\n').filter(l => l.trim() && !l.startsWith('--')).map(l => l.replace(/;\s*$/, ''));
  check('T12 the migration file says exactly what the code creates', eq(sqlFile, D.CONNECT_SCHEMA), sqlFile.length);

  /* ---------- 已經連上的清單、移除 ---------- */
  const G1 = await connect(ANN, { name: 'Gemini', redirect: 'https://oauth-redirect.googleusercontent.com/r/some-app' }), GB = await connect(BAO2, { name: 'ChatGPT', redirect: 'https://chatgpt.com/connector_platform_oauth_redirect' });
  let gl = await u.grants(ANN), glB = await u.grants(BAO2);
  const g1 = gl.j.grants.find(g => g.app === 'Gemini'), gb = glB.j.grants.find(g => g.app === 'ChatGPT');
  check('G1 the page can list what is connected to the signed-in account: each with an id, the app\'s name, where it sends answers, when it was connected and when it was last used — and only one\'s own',
    gl.status === 200 && g1 && g1.host === 'oauth-redirect.googleusercontent.com' && typeof g1.id === 'string' && Math.abs(g1.created - Date.now()) < 3700000 && g1.lastUsed === null && gl.j.grants.every(g => eq(Object.keys(g).sort(), ['app', 'created', 'host', 'id', 'lastUsed']))
    && !gl.j.grants.some(g => g.app === 'ChatGPT') && gb && glB.j.grants.every(g => g.app !== 'Gemini') && !JSON.stringify(gl.j).includes('hgr_') && !/[0-9a-f]{64}/.test(gl.text), [gl.j.grants.length, glB.j.grants.length]);
  const glPat = await call('GET', '/api/grants', { headers: { authorization: 'Bearer ' + PAT } }), glPass = await call('GET', '/api/grants', { headers: { authorization: 'Bearer ' + G1.access } }), glNone = await call('GET', '/api/grants');
  const delOther = await u.ungrant(BAO2, g1.id), delCross = await u.ungrant(ANN, g1.id, { origin: 'https://evil.example' }), delPat = await call('DELETE', '/api/grants/' + g1.id, { headers: { authorization: 'Bearer ' + PAT, 'content-type': 'application/json' } }), delNone = await call('DELETE', '/api/grants/' + g1.id, { headers: { 'content-type': 'application/json' } }), delMissing = await u.ungrant(ANN, 'nope'), delForm = await call('DELETE', '/api/grants/' + g1.id, { cookie: ANN.cookie, origin: O });
  const still = (await rpc(G1.access, { jsonrpc: '2.0', id: 1, method: 'ping' })).status;
  check('G2 the list and the remove button are for the signed-in page only (a personal token or a pass gets nothing); someone else\'s connection, an unknown id, another site\'s origin or a request that is not JSON removes nothing',
    glPat.status === 403 && glPass.status === 401 && glNone.status === 401 && delOther.status === 404 && delCross.status === 403 && delPat.status === 403 && delNone.status === 401 && delMissing.status === 404 && delForm.status === 400 && still === 200,
    [glPat.status, glPass.status, glNone.status, delOther.status, delCross.status, delPat.status, delNone.status, delMissing.status, delForm.status, still]);
  const G1b = await refresh(G1);
  const del = await u.ungrant(ANN, g1.id);
  const deadA = await rpc(G1.access, { jsonrpc: '2.0', id: 1, method: 'ping' }), deadA2 = await rpc(G1b.j.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' }), deadR = await refresh(G1), deadTool = await tool(G1.access, 'list_plans', {});
  gl = await u.grants(ANN); const otherOk = (await rpc(A0.access, { jsonrpc: '2.0', id: 1, method: 'ping' })).status, baoOk = (await rpc(GB.access, { jsonrpc: '2.0', id: 1, method: 'ping' })).status;
  check('G3 removing a connection kills it at once: every one-hour pass it ever got and its long-term pass stop working on the very next request, its rows are gone, and other connections (one\'s own and other people\'s) are untouched',
    G1b.status === 200 && del.status === 200 && del.j.ok === true && deadA.status === 401 && deadA2.status === 401 && deadTool.status === 401 && deadR.status === 400 && deadR.j.error === 'invalid_grant' && !gl.j.grants.some(g => g.id === g1.id) && otherOk === 200 && baoOk === 200
    && tableRows(U, `SELECT count(*) AS n FROM grant_access WHERE grant_id = ?`, g1.id)[0].n === 0 && (await u.ungrant(ANN, g1.id)).status === 404, [del.status, deadA.status, deadA2.status, deadR.j, otherOk, baoOk]);
  const T0 = await connect(BAO2, { name: 'Touch' }); const tg = () => tableRows(U, `SELECT used FROM grants WHERE rh = ?`, sha(T0.refresh))[0].used;
  const base = Date.now(); clock = base;
  const u0 = tg(); const p1 = await rpc(T0.access, { jsonrpc: '2.0', id: 1, method: 'ping' }); const u1 = tg();
  clock = base + 9 * 60 * 1000; const p2 = await rpc(T0.access, { jsonrpc: '2.0', id: 1, method: 'ping' }); const u2 = tg();
  clock = base + 11 * 60 * 1000; const p3 = await rpc(T0.access, { jsonrpc: '2.0', id: 1, method: 'ping' }); const u3 = tg(); clock = null;
  const tl = (await u.grants(BAO2)).j.grants.find(g => g.app === 'Touch');
  check('G4 "last used" is written at most once every ten minutes (so busy apps do not eat the daily write allowance): checking a pass costs one query, plus one more only when the time is recorded',
    u0 === null && u1 === base && u2 === base && u3 === base + 11 * 60 * 1000 && eq([p1.n, p2.n, p3.n], [2, 1, 2]) && tl.lastUsed === u3, [u0, u1, u2, u3, p1.n, p2.n, p3.n]);
  const CAP = await u.account('sub-cap', 'cap@example.com', '很多');
  const first = await connect(CAP, { name: 'app-0' }); clock = Date.now() + 1000;
  const second = await connect(CAP, { name: 'app-1' });
  for (let i = 2; i < 30; i++) { clock += 1000; await connect(CAP, { name: 'app-' + i }); }
  clock += 1000; await rpc(first.access, { jsonrpc: '2.0', id: 1, method: 'ping' });   // 最早的那個剛剛用過
  clock += 1000; const n30 = (await u.grants(CAP)).j.grants.length; const extra = await connect(CAP, { name: 'app-30' });
  const capList = (await u.grants(CAP)).j.grants.map(g => g.app);
  const firstOk = (await rpc(first.access, { jsonrpc: '2.0', id: 1, method: 'ping' })).status, secondDead = (await rpc(second.access, { jsonrpc: '2.0', id: 1, method: 'ping' })).status, secondRef = (await refresh(second)).status, extraOk = (await rpc(extra.access, { jsonrpc: '2.0', id: 1, method: 'ping' })).status;
  clock = null;
  check('G5 one account holds at most 30 connections: the 31st pushes out the one unused for longest (not the newest, and not an old one that was just used), and the pushed-out one stops working',
    n30 === 30 && capList.length === 30 && capList.includes('app-30') && capList.includes('app-0') && !capList.includes('app-1') && firstOk === 200 && secondDead === 401 && secondRef === 400 && extraOk === 200, [n30, capList.length, firstOk, secondDead, secondRef, extraOk]);

  /* ---------- /mcp：規矩 ---------- */
  const A = A0.access;
  const init = v0 => ({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: v0, capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  const noPass = await rpc(null, init('2025-06-18')), badPass = await rpc('hgt_' + 'A'.repeat(43), { jsonrpc: '2.0', id: 2, method: 'tools/list' }), junk = await rpc('not-a-pass', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'list_plans' } });
  check('P1 without a pass or with a bad one: 401 and a pointer to the resource document, for every method including initialize and the tool list',
    [noPass, badPass, junk].every(x => x.status === 401 && wa(x).includes(`resource_metadata="${O}/.well-known/oauth-protected-resource"`) && x.h.get('access-control-expose-headers').includes('www-authenticate')) && !/error=/.test(wa(noPass)) && /error="invalid_token"/.test(wa(badPass)), [noPass.status, wa(noPass), wa(badPass)]);
  r = await rpc(A, init('2025-06-18')); r2 = await rpc(A, init('1999-01-01'));
  const res = r.j.result;
  check('P2 initialize: a version this server knows is echoed, any other is answered with the newest it knows; it says it has tools, who it is, how to use it, and that an AI-written plan needs a professional to look at it',
    r.status === 200 && res.protocolVersion === '2025-06-18' && r2.j.result.protocolVersion === D.PROTOCOLS[0] && eq(res.capabilities, { tools: {} }) && res.serverInfo.name === 'home-gym' && res.serverInfo.title === 'HomeGym家裡健身' && /get_guide/.test(res.instructions) && /add_plan/.test(res.instructions) && /get_day/.test(res.instructions) && /add_workout_note/.test(res.instructions) && /get_activities/.test(res.instructions) && /add_activities/.test(res.instructions) && /get_bests/.test(res.instructions) && /screenshot/.test(res.instructions) && /doctor, physical therapist or qualified coach/.test(res.instructions) && !/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(res.instructions) && /application\/json/.test(r.h.get('content-type')), res);
  check('P2c initialize also gives a version, websiteUrl and three icons (svg, 192 and 512 png) for apps to show, all on the address the request came to (no fixed host); the newest protocol version gets the same',
    infoOk(res.serverInfo, O, D.VERSION) && infoOk(r2.j.result.serverInfo, O, D.VERSION), res.serverInfo);
  check('P2b the instructions say that add_plan needs no call before it and matches exercises by name, that get_guide is optional, what to find out before designing a plan (asking for what is missing instead of making it up, and not at all when notes are only being saved), to check whether a doctor or physiotherapist should clear exercise first, and where other names for an exercise are recorded; they stay short',
    ['To save a plan, call add_plan: no other call is needed before it', 'names are matched to the exercises the person already has', 'do not call list_exercises or list_plans just to add a plan', 'get_guide is optional', 'Before you design or change a plan, make sure you know',
      'ask the person for whatever is missing in one message instead of making it up', 'skip the questions when they only want their own notes saved as written', 'mean a doctor or physiotherapist should clear exercise first, and say so plainly when they do', 'set_exercise_names',
      'stop training and seek medical care if they feel chest pain, dizziness, breathlessness or sharp joint pain', 'Do not give medical advice.'].every(t => res.instructions.includes(t)) && !/call get_guide first/i.test(res.instructions) && res.instructions.length < 2400, res.instructions.length);
  r = await rpc(A, { jsonrpc: '2.0', id: 3, method: 'ping' }, { headers: { 'mcp-protocol-version': '2024-01-01' } }); r2 = await rpc(A, { jsonrpc: '2.0', id: 3, method: 'ping' }, { headers: { 'mcp-protocol-version': '2025-11-25' } });
  check('P3 a protocol-version header this server does not support is a 400; a supported one is fine; ping answers with nothing', r.status === 400 && r2.status === 200 && eq(r2.j.result, {}) && r2.j.id === 3, [r.status, r2.j]);
  const note = await rpc(A, { jsonrpc: '2.0', method: 'notifications/initialized' }), reply = await rpc(A, { jsonrpc: '2.0', id: 9, result: {} }), batchMsg = await rpc(A, [{ jsonrpc: '2.0', id: 1, method: 'ping' }]), broken = await rpc(A, '{nope'), nullId = await rpc(A, { jsonrpc: '2.0', id: null, method: 'ping' }), noVer = await rpc(A, { id: 1, method: 'ping' }), empty = await rpc(A, { jsonrpc: '2.0', id: 4 });
  check('P4 a notification or a reply from the client is accepted with an empty 202; a batch, broken JSON, a null id, a missing version tag or an empty message is a 400', note.status === 202 && note.text === '' && reply.status === 202 && batchMsg.status === 400 && broken.status === 400 && broken.j.error.code === -32700 && nullId.status === 400 && noVer.status === 400 && empty.status === 400, [note.status, reply.status, batchMsg.status, broken.status, nullId.status, noVer.status, empty.status]);
  r = await rpc(A, { jsonrpc: '2.0', id: 5, method: 'resources/list' }); const get = await call('GET', '/mcp', { headers: { authorization: 'Bearer ' + A } }), dele = await call('DELETE', '/mcp', { headers: { authorization: 'Bearer ' + A } });
  check('P5 a method this server does not have is "method not found"; GET and DELETE on the tool address are 405 with POST allowed', r.status === 200 && r.j.error.code === -32601 && get.status === 405 && /POST/.test(get.h.get('allow')) && dele.status === 405, [r.j, get.status, dele.status]);
  r = await rpc(A, { jsonrpc: '2.0', id: 5, method: 'tools/list' });
  const tools = r.j.result.tools, byName = Object.fromEntries(tools.map(x => [x.name, x]));
  const READS = ['get_guide', 'list_people', 'list_exercises', 'find_exercises', 'list_plans', 'get_plan', 'get_logs', 'get_summary', 'get_day', 'get_activities', 'get_bests', 'get_notes', 'get_insights'], WRITES = ['add_plan', 'assign_plan', 'add_past_workouts', 'add_workout_records', 'change_workout_records', 'add_workout_note', 'add_exercise_note', 'add_activities', 'set_athlete_profile', 'set_exercise_names', 'save_plan_needs', 'set_exercise_guide', 'set_exercise_demo'];
  check('P6 twenty-six tools: thirteen that only read and thirteen that write', eq(tools.map(x => x.name), [...READS, ...WRITES]), tools.map(x => x.name));
  check('P7 every tool has a title, a description written as plain instructions (no shouting), an object schema with typed fields, hints saying whether it reads or writes, and the sign-in marker; nothing internal leaks into the list',
    tools.every(x => x.title && x.description.length > 40 && !/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(x.description) && x.inputSchema.type === 'object' && typeof x.inputSchema.properties === 'object' && eq(x.securitySchemes, [{ type: 'oauth2', scopes: [] }]) && !('run' in x) && !('say' in x) && !('fails' in x)
      && Object.values(x.inputSchema.properties).every(p => typeof p.type === 'string' && p.description))
    && READS.every(n => byName[n].annotations.readOnlyHint === true && byName[n].annotations.destructiveHint === false) && WRITES.every(n => byName[n].annotations.readOnlyHint === false && byName[n].annotations.destructiveHint === (n === 'change_workout_records') && byName[n].annotations.openWorldHint === false),
    tools.filter(x => !x.title || /\b(MUST|CRITICAL)\b/.test(x.description)).map(x => x.name));
  const ps = byName.add_plan.inputSchema, plan = ps.properties.plan, item = plan.properties.sessions.items.properties.items.items;
  check('P8 add_plan spells out the plan format with the same limits the web app checks: title and sessions required, weekday as a fixed list, sets 1–20, reps 1–500, seconds 1–3600, weight 0–500, rest 0–900, ids in lowercase',
    eq(ps.required, ['plan']) && eq(plan.required, ['title', 'sessions']) && plan.properties.sessions.minItems === 1 && eq(plan.properties.sessions.items.properties.day.enum, ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])
    && eq(item.required, ['exerciseId', 'sets']) && item.properties.sets.type === 'integer' && item.properties.sets.maximum === 20 && item.properties.reps.maximum === 500 && item.properties.durationSec.maximum === 3600 && item.properties.weightKg.type === 'number' && item.properties.weightKg.maximum === 500 && item.properties.restSec.maximum === 900 && item.properties.perSide.type === 'boolean'
    && plan.properties.exercises.items.properties.id.pattern === '^[a-z0-9][a-z0-9_-]*$' && eq(plan.properties.exercises.items.required, ['id'])
    && ps.properties.schedule.items.properties.session.type === 'integer' && eq(ps.properties.done.items.required, ['date']) && ps.properties.dry_run.type === 'boolean' && /user's language/.test(plan.description), ps.required);
  const aa = byName.add_activities.inputSchema, ai = aa.properties.activities.items, ga = byName.get_activities.inputSchema;
  const TYPES10 = ['running', 'cycling', 'swimming', 'rowing', 'walking', 'hiking', 'strength', 'cardio', 'yoga', 'other'];
  check('P8b add_activities: a list of activities where only the kind and the duration are required, every field typed and described with its unit, each kind\'s own figures marked with the kinds they belong to; raw Garmin objects go in a list of their own; the description covers what the person says, unit conversion and screenshots; get_activities filters by the same ten kinds',
    aa.required === undefined && aa.properties.activities.type === 'array' && eq(ai.required, ['type', 'durationSec']) && eq(ai.properties.type.enum, TYPES10) && eq(ga.properties.type.enum, TYPES10)
    && Object.values(ai.properties).every(p => typeof p.type === 'string' && p.description && !/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(p.description))
    && /metres \(5 km = 5000\)/.test(ai.properties.distanceM.description) && /seconds \(30 minutes = 1800\)/.test(ai.properties.durationSec.description) && /beats per minute/.test(ai.properties.avgHr.description) && /kilocalories/.test(ai.properties.calories.description)
    && /Only for swimming\.$/.test(ai.properties.poolLengthM.description) && /Only for cycling, rowing\.$/.test(ai.properties.avgPowerW.description) && /Only for running, cycling, walking, hiking\.$/.test(ai.properties.avgCadence.description) && !/Only for/.test(ai.properties.avgHr.description)
    && /Today when left out/.test(ai.properties.date.description) && ['paceSecPerKm', 'speedKmh', 'id', 'addedAt'].every(k => !(k in ai.properties))
    && aa.properties.garmin.type === 'array' && aa.properties.garmin.items.type === 'object' && aa.properties.dry_run.type === 'boolean'
    && ['only type and durationSec are needed', 'kilometres to metres', 'minutes to seconds', 'screenshot', 'Strava', 'warnings', 'replaces the earlier record', 'at most 100'].every(t => byName.add_activities.description.includes(t))
    && ['exerciseSets', 'workout record without a plan', '未辨識的動作', 'keeps the names and notes'].every(t => aa.properties.garmin.description.includes(t)),
    [ai.required, Object.keys(ai.properties).length]);
  check('P9 no schema uses unions or nested alternatives', !/"(oneOf|anyOf|allOf)"|"type":\[/.test(JSON.stringify(tools)));
  const gbT = byName.get_bests;
  check('P8c get_bests reads only, takes who and one kind (the same list of kinds as get_activities), and says in its description that a best over a set distance is estimated from whole activities of about that distance',
    gbT.annotations.readOnlyHint === true && eq(Object.keys(gbT.inputSchema.properties), ['who', 'type']) && eq(gbT.inputSchema.properties.type.enum, byName.get_activities.inputSchema.properties.type.enum) && !gbT.inputSchema.required
    && /personal bests/.test(gbT.description) && /estimated from whole activities of about that distance/.test(gbT.description) && /without splits/.test(gbT.description) && /best single set/.test(gbT.description) && /strength/.test(gbT.inputSchema.properties.type.description)
    && tools.findIndex(x => x.name === 'get_bests') === tools.findIndex(x => x.name === 'get_activities') + 1, gbT);
  const sen = byName.set_exercise_names, addD = byName.add_plan.description, guideD = byName.get_guide.description;
  check('P8d add_plan says it can be the first and only call, that exercises are matched by name, what to find out (and to check whether a professional should clear exercise) before designing a plan, and that its answer begins with a line saying whether the plan was saved; get_guide and list_exercises say they are not needed first; set_exercise_names changes only the signed-in person\'s own library (it takes no "who")',
    ['It can be the first and only call: no other tool has to be called before it', 'names are matched to the exercises already in the person\'s library', 'ask the person for whatever is missing instead of making it up', 'say plainly that a doctor or physiotherapist should clear exercise first (get_guide lists what to check)', 'The answer begins with one line saying whether the plan was saved'].every(t => addD.includes(t))
    && ['Optional', 'add_plan works without it', 'It is not needed just to save a plan'].every(t => guideD.includes(t)) && /not needed before add_plan/.test(byName.list_exercises.description)
    && !tools.some(x => /Call this before add_plan|see get_guide or list_exercises|call get_guide first/i.test(JSON.stringify(x)))
    && eq(Object.keys(sen.inputSchema.properties), ['exercise', 'add', 'remove', 'same_as', 'not_same']) && eq(sen.inputSchema.required, ['exercise']) && sen.inputSchema.properties.add.type === 'array' && sen.inputSchema.properties.add.maxItems === 20 && sen.inputSchema.properties.not_same.type === 'boolean'
    && /own exercise library/.test(sen.description) && /Nothing in the plans or records is rewritten/.test(sen.description) && /ask instead of guessing/.test(sen.description) && tools[tools.length - 4].name === 'set_exercise_names', [addD, guideD]);
  const sed = byName.set_exercise_demo;
  check('P8e set_exercise_demo: the exercise, a YouTube address (with from and to for a segment) or clear; it says to use only an address the person gave and that the app plays it only when pressed',
    eq(Object.keys(sed.inputSchema.properties), ['exercise', 'url', 'from', 'to', 'clear']) && eq(sed.inputSchema.required, ['exercise']) && sed.inputSchema.properties.clear.type === 'boolean' && sed.inputSchema.properties.from.type === 'integer'
    && /never make one up/.test(sed.description) && /once the person presses play/.test(sed.description) && sed.annotations.readOnlyHint === false && tools[tools.length - 1].name === 'set_exercise_demo', sed);
  const oldTools = fs.readFileSync(path.join(__dirname, 'fixtures', 'connector-tools-aa2eb56.mjs'), 'utf8')   /* 搬進這支 Worker 之前那一版（commit aa2eb56 的 connector/lib/tools.mjs）原封不動的副本 */, newTools = fs.readFileSync(path.join(REPO, 'server/lib/tools.mjs'), 'utf8');
  const blocks = src => src.slice(src.indexOf('export const TOOLS = ['), src.indexOf('/** tools/list')).split(/\n(?=  \{\n    name: ')/).slice(1).map(b => b.replace(/\n\];\s*$/, ''));
  const oldB = blocks(oldTools), newB1 = blocks(newTools), head = src => src.split('\n').slice(2).join('\n').split('export const TOOLS = [')[0];
  /* add_plan、assign_plan 的說明後面多接了一段「AI 排的課表要提醒本人」（AI_PLAN_NOTE）：先拿掉再逐字比，另外確認只有這兩個有接 */
  const NOTED = ". ' + AI_PLAN_NOTE,\n", noted = newB1.filter(b => b.includes(NOTED)).map(b => (b.match(/name: '([a-z_]+)'/) || [])[1]), newB = newB1.map(b => b.replace(NOTED, ".',\n"));
  /* get_guide、list_exercises、add_plan 三個的說明改寫過（存課表不用先叫別的、動作照名稱對、設計之前先問），add_plan 另外多了 say、fails 兩行（結果的第一行白話）：
     把說明那一行和那兩行拿掉之後，剩下的要跟以前一字不差。上面那一段（schema、小工具）也是：課表 schema 裡四個欄位的說明改寫了，其餘一字不差 */
  const REWORDED = ['get_guide', 'list_exercises', 'add_plan'], nameOf = b => (b.match(/name: '([a-z_]+)'/) || [])[1], bare = b => b.replace(/\n    description: [^\n]*\n/, '\n').replace(/\n    say: [^\n]*\n    fails: [^\n]*\n/, '\n');
  /* 家人（兩個人之間的關係）加進來之後：list_people 的標題和說明，assign_plan 的標題、說明、room（可以不寫：不寫就是給家人）和 to 的說明、必填只剩 to、少了 to 的那句錯誤訊息改寫了。
     把這幾行拿掉之後，剩下的也要跟以前一字不差 */
  const FAMILY = ['list_people', 'assign_plan'], famBare = b => b.split('\n').filter(l => !/^    (title|description): |^      (room|to): \{|^    \}, \[|^      if \(!list\.length\) throw bad\(/.test(l)).join('\n');
  /* 教練幫學生記訓練（D48）：add_past_workouts 的說明、inputSchema（多了 room、to）和最後交給 logAdd 的那一行改了；其餘每一行都還在 */
  const COACHED = ['add_past_workouts'], coachKeep = b => b.split('\n').filter(l => !/^    (description|inputSchema): |^      return a\.logAdd\(/.test(l));
  const sameTool = b => (COACHED.includes(nameOf(b)) ? !newB.includes(b) && newB.some(n => nameOf(n) === nameOf(b) && coachKeep(b).every(l => n.split('\n').includes(l)))
    : REWORDED.includes(nameOf(b)) ? !newB.includes(b) && newB.some(n => nameOf(n) === nameOf(b) && bare(n) === bare(b))
    : FAMILY.includes(nameOf(b)) ? !newB.includes(b) && newB.some(n => nameOf(n) === nameOf(b) && famBare(n) === famBare(b)) : newB.includes(b));
  const noDesc = src => src.replace(/description: '(?:[^'\\\n]|\\.)*'/g, "description: ''"), newLines = new Set(head(newTools).split('\n'));
  const rewordedLines = head(oldTools).trimEnd().split('\n').filter(l => !newLines.has(l)).map(l => (l.trim().match(/^([A-Za-z]+):|^const ([A-Z_]+) =/) || []).slice(1).find(Boolean));
  check('P9b the ten tools the separate connector had are still defined word for word — apart from the reminder about AI-written plans appended to add_plan and assign_plan, the reworded descriptions of get_guide, list_exercises and add_plan (with the two lines that give add_plan its plain first line), and the family wording of list_people and assign_plan (assign_plan\'s room may be left out to send to family), and add_past_workouts taking a classroom and students for a coach — and so is everything that was above them (schemas, helpers), apart from six reworded descriptions in the plan schema (an exercise\'s description and cues say only how to do it, not the results of one workout) and the description of who; the fifteen new tools and the activity schema are additions',
    oldB.length === 10 && newB.length === 26 && oldB.every(sameTool) && eq(noted, ['add_plan', 'assign_plan']) && newB1.filter(b => b.includes('AI_PLAN_NOTE')).length === 2 && /\nconst AI_PLAN_NOTE = '[^'\n]+';\n+export const TOOLS = \[/.test(newTools)
    && noDesc(head(newTools)).includes(noDesc(head(oldTools)).trimEnd()) && eq(rewordedLines, ['WHO', 'description', 'id', 'name', 'description', 'cues', 'exerciseId']) && head(oldTools).length > 4000
    && /^import \{ [A-Za-z_, ]+ \} from '\.\.\/\.\.\/cli\/lib\/activity-format\.mjs';$/.test(newTools.split('\n')[2]), [oldB.length, newB.length, noted, oldB.filter(b => !sameTool(b)).map(b => b.slice(0, 40)), rewordedLines]);

  /* 每個工具的參數有沒有對到動作 */
  const P = { title: '第 1 週', sessions: [{ title: 'A', items: [{ exerciseId: 'chair-sit-to-stand', sets: 3, reps: 10 }] }] };
  const table = [
    ['get_guide', { who: '阿寶', days: 21 }, 'guide', { who: '阿寶', days: 21 }],
    ['get_guide', {}, 'guide', {}],
    ['list_people', {}, 'people', undefined],
    ['list_exercises', { who: 'bao@example.com' }, 'exercises', { who: 'bao@example.com' }],
    ['list_plans', {}, 'plansList', {}],
    ['get_plan', { plan: '第 1 週', as_v1: true }, 'planShow', { plan: '第 1 週', v1: true }],
    ['get_plan', { plan: 'plan_abc', who: '阿寶' }, 'planShow', { plan: 'plan_abc', who: '阿寶', v1: false }],
    ['get_logs', { who: '阿寶', since: '2026-11-01', until: '2026-11-30' }, 'logs', { who: '阿寶', since: '2026-11-01', until: '2026-11-30', all: false }],
    ['get_logs', { days: 7 }, 'logs', { days: 7, all: false }],
    ['get_logs', { all: true }, 'logs', { all: true }],
    ['get_summary', { weeks: 8 }, 'summary', { weeks: 8 }],
    ['add_plan', { plan: P, schedule: [{ date: '2026-12-12', session: 1 }], done: [{ date: '2026-12-05' }, { date: '2026-12-03', session_title: 'A' }], dry_run: false }, 'planAdd', { plan: { schema: 'workout-plan/v1', ...P }, dates: [{ date: '2026-12-12', session: 1 }], done: [{ date: '2026-12-05' }, { date: '2026-12-03', session: 'A' }], dryRun: false }],
    ['add_plan', { plan: { schema: 'workout-plan/v1', ...P }, dry_run: true }, 'planAdd', { plan: { schema: 'workout-plan/v1', ...P }, dryRun: true }],
    ['add_plan', { plan: JSON.stringify(P), schedule: ['2026-12-12'] }, 'planAdd', { plan: JSON.stringify(P), dates: [{ date: '2026-12-12' }], dryRun: false }],
    ['assign_plan', { plan: P, room: '家人', to: ['阿寶', '小美'], schedule: [{ date: '2026-12-12', session: '2' }] }, 'planAssign', { plan: { schema: 'workout-plan/v1', ...P }, room: '家人', to: ['阿寶', '小美'], dates: [{ date: '2026-12-12', session: 2 }] }],
    ['assign_plan', { plan_name: '第 1 週', room: '家人', to: ['all'] }, 'planAssign', { plan: '第 1 週', room: '家人', to: 'all' }],
    ['assign_plan', { plan_name: '第 1 週', room: '家人', to: '阿寶, 小美' }, 'planAssign', { plan: '第 1 週', room: '家人', to: ['阿寶', '小美'] }],
    ['add_past_workouts', { plan: '第 1 週', done: [{ date: '2026-12-01', session: 1 }] }, 'logAdd', { plan: '第 1 週', dates: [{ date: '2026-12-01', session: 1 }] }],
    ['change_workout_records', { changes: [{ record: 'log_1', exercises: [{ exercise: '深蹲', to: [{ sets: [{ reps: 10 }] }] }] }], dry_run: 'true' }, 'recordsChange', { changes: [{ record: 'log_1', exercises: [{ exercise: '深蹲', to: [{ sets: [{ reps: 10 }] }] }] }], dryRun: true }],
    ['add_workout_records', { records: [{ date: '2026-12-01', items: [{ exercise: '深蹲', sets: [{ reps: 10 }] }] }], dry_run: 'true' }, 'recordsAdd', { records: [{ date: '2026-12-01', items: [{ exercise: '深蹲', sets: [{ reps: 10 }] }] }], dryRun: true }],
    ['get_day', {}, 'day', {}],
    ['get_day', { date: '2026-12-01', who: '阿寶' }, 'day', { date: '2026-12-01', who: '阿寶' }],
    ['add_workout_note', { note: '今天精神不錯' }, 'logNote', { note: '今天精神不錯', replace: false }],
    ['add_workout_note', { date: '2026-12-01', note: '腿很痠', exercise_notes: [{ exercise: 'chair-sit-to-stand', note: '最後一組很吃力' }], replace: true, session_title: '第一次' }, 'logNote', { date: '2026-12-01', note: '腿很痠', items: [{ exercise: 'chair-sit-to-stand', note: '最後一組很吃力' }], replace: true, log: '第一次' }],
    ['add_workout_note', { exercise_notes: [{ exercise: '椅子坐站', note: '膝蓋有點緊' }], replace: 'true' }, 'logNote', { items: [{ exercise: '椅子坐站', note: '膝蓋有點緊' }], replace: true }],
    ['get_notes', {}, 'notesList', {}],
    ['get_notes', { who: '阿寶', exercise: '椅子坐站', since: '2026-11-01', until: '2026-11-30', limit: 5 }, 'notesList', { who: '阿寶', exercise: '椅子坐站', since: '2026-11-01', until: '2026-11-30', limit: 5 }],
    ['add_exercise_note', { exercise: '椅子坐站', text: '膝蓋對準腳尖比較穩' }, 'noteAdd', { exercise: '椅子坐站', text: '膝蓋對準腳尖比較穩' }],
    ['add_exercise_note', { exercise: 'chair-sit-to-stand', text: '右膝有點緊', date: '2026-12-01' }, 'noteAdd', { exercise: 'chair-sit-to-stand', text: '右膝有點緊', date: '2026-12-01' }],
    ['get_activities', {}, 'activities', { all: false }],
    ['get_activities', { who: '阿寶', since: '2026-11-01', until: '2026-11-30', type: 'running' }, 'activities', { who: '阿寶', since: '2026-11-01', until: '2026-11-30', all: false, type: 'running' }],
    ['get_activities', { days: 7, all: 'true' }, 'activities', { days: 7, all: true }],
    ['get_activities', { laps: true }, 'activities', { all: false, laps: true }],
    ['get_insights', {}, 'insights', {}],
    ['get_insights', { who: '阿寶', weeks: 26 }, 'insights', { who: '阿寶', weeks: 26 }],
    ['set_athlete_profile', { hrMax: 194, lthr: 173, clear: ['refHr'] }, 'athleteSet', { hrMax: 194, lthr: 173, refHr: null }],
    ['get_bests', {}, 'bests', {}],
    ['get_bests', { who: '阿寶', type: 'running' }, 'bests', { who: '阿寶', type: 'running' }],
    ['get_bests', { type: 'strength' }, 'bests', { type: 'strength' }],
    ['add_activities', { activities: [{ type: 'running', durationSec: 1800, distanceM: 5000 }] }, 'activityAdd', { activities: [{ type: 'running', durationSec: 1800, distanceM: 5000 }], dryRun: false }],
    ['add_activities', { garmin: [{ activityId: 1, activityType: { typeKey: 'running' }, startTimeLocal: '2026-12-01 06:00:00', duration: 600, anything: { else: [1, 2] } }], dry_run: true }, 'activityAdd', { activities: [{ activityId: 1, activityType: { typeKey: 'running' }, startTimeLocal: '2026-12-01 06:00:00', duration: 600, anything: { else: [1, 2] } }], dryRun: true }],
    ['add_activities', { activities: [{ type: 'walking', durationSec: 900 }], garmin: [{ activityId: 2 }] }, 'activityAdd', { activities: [{ type: 'walking', durationSec: 900 }, { activityId: 2 }], dryRun: false }],
    ['set_exercise_names', { exercise: '深蹲', add: ['背蹲舉', 'Back Squat'] }, 'exerciseAlias', { exercise: '深蹲', add: ['背蹲舉', 'Back Squat'], notSame: false }],
    ['set_exercise_names', { exercise: 'back-squat', add: '後蹲舉', remove: ['舊名'], same_as: '深蹲' }, 'exerciseAlias', { exercise: 'back-squat', add: ['後蹲舉'], remove: ['舊名'], sameAs: '深蹲', notSame: false }],
    ['set_exercise_names', { exercise: 'back-squat', not_same: true }, 'exerciseAlias', { exercise: 'back-squat', notSame: true }],
    ['set_exercise_names', { exercise: 'back-squat', not_same: 'true' }, 'exerciseAlias', { exercise: 'back-squat', notSame: true }],
    ['set_exercise_demo', { exercise: '椅子坐站', url: 'https://youtu.be/AbCdEfGhIjK', from: 12, to: 47 }, 'exerciseDemo', { exercise: '椅子坐站', url: 'https://youtu.be/AbCdEfGhIjK', from: 12, to: 47, clear: false }],
    ['set_exercise_demo', { exercise: '椅子坐站', clear: 'true' }, 'exerciseDemo', { exercise: '椅子坐站', clear: true }],
    ['set_exercise_guide', { exercise: '深蹲', force: '往下坐再站起來', cues: ['膝蓋對準腳尖'], mistakes: ['膝蓋往內夾'], breathing: '下去吸氣、上來吐氣' }, 'exerciseGuide', { exercise: '深蹲', force: '往下坐再站起來', cues: ['膝蓋對準腳尖'], mistakes: ['膝蓋往內夾'], breathing: '下去吸氣、上來吐氣', clear: [] }],
    ['set_exercise_guide', { exercise: '深蹲', clear: 'breathing' }, 'exerciseGuide', { exercise: '深蹲', clear: ['breathing'] }],
    ['set_exercise_guide', { exercise: '深蹲', description: '往下坐再站起來。', equipment: '槓鈴' }, 'exerciseGuide', { exercise: '深蹲', description: '往下坐再站起來。', equipment: '槓鈴', clear: [] }],
    ['save_plan_needs', { who: '78 歲，女性', gear: '椅子', health: '不該收' }, 'needsSave', { set: { who: '78 歲，女性', gear: '椅子' }, clear: [] }],
    ['save_plan_needs', { clear: ['all'] }, 'needsSave', { set: {}, clear: ['all'] }],
    ['save_plan_needs', { goal: '', clear: 'gear' }, 'needsSave', { set: { goal: '' }, clear: ['gear'] }],
  ];
  const wrong = [];
  for (const [name, args, action, want] of table) {
    calls.length = 0;
    const x = await tool(A, name, args), c = calls[0];
    const norm = o => (o === undefined ? undefined : JSON.parse(JSON.stringify(o)));
    if (!(x.status === 200 && x.j.result && !x.j.result.isError && calls.length === 1 && c.name === action && c.session.uid === 'sub-an' && eq(norm(c.opts), norm(want)))) wrong.push({ name, args, got: c && [c.name, c.opts], st: x.status, res: x.j });
  }
  check(`P10 each tool hands its arguments to the right action (${table.length} cases: who, date ranges, sessions by number or by title, a plan as an object or as JSON text, "all" students, other names for an exercise)`, wrong.length === 0, wrong);
  calls.length = 0;
  r = await tool(A, 'list_plans', {});
  const s = (calls[0] || {}).session || {};
  check('P11 the action runs as the person the pass was issued to — their id, email and name, this site\'s address — through the in-process session that has the same shape the command-line tool uses',
    calls.length === 1 && s.uid === 'sub-an' && s.email === 'an@example.com' && s.name === '小安' && s.site === O && ['today', 'getDoc', 'listDocs', 'query', 'commit'].every(k => typeof s[k] === 'function'), { uid: s.uid, site: s.site, keys: Object.keys(s) });
  const days = [];
  for (const tz of [undefined, 'Pacific/Kiritimati', 'Pacific/Niue', 'Not/AZone']) { if (tz) U.env.TIMEZONE = tz; calls.length = 0; await tool(A, 'list_plans', {}); days.push(calls[0].today); }
  U.env.TIMEZONE = 'Asia/Taipei';
  check('P12 "today" is the day where the person lives (Taipei unless set otherwise; an unknown zone falls back to Taipei), not the server\'s clock', eq(days, [todayIn('Asia/Taipei'), todayIn('Pacific/Kiritimati'), todayIn('Pacific/Niue'), todayIn('Asia/Taipei')]) && days[1] !== days[2], days);
  r = await tool(A, 'list_plans', {}); actionResult = { rooms: [{ name: '家人' }], people: [{ name: '阿寶' }] }; r2 = await tool(A, 'list_people', {}); const gd = await tool(A, 'get_guide', {});
  const c0 = r.j.result.content[0], c2 = r2.j.result.content[0], cg = gd.j.result.content[0];
  check('P13 results come back as JSON text (no structured block); the guide comes back as readable text that says to call add_plan instead of answering with a code block',
    c0.type === 'text' && eq(JSON.parse(c0.text), { ok: true, from: 'plansList' }) && !('structuredContent' in r.j.result) && eq(JSON.parse(c2.text).rooms, [{ name: '家人' }]) && cg.type === 'text' && /call add_plan/.test(cg.text) && cg.text.includes('## 欄位規則\n- title') && r.j.id === 7 && r.h.get('cache-control') === 'no-store', [c0, cg.text.slice(0, 120)]);
  /* 排課表之前先問、開始之前先看適不適合；存了沒有要說清楚 */
  const INTAKE8 = ['運動的人（例如：78 歲，女性）', '身體狀況、要注意的地方', '目標', '一週練幾次、哪幾天', '每次多久', '手邊的器材', '要避開的動作', '這次想調整的地方'];
  const gT = cg.text, gAt = INTAKE8.map((l, i) => gT.indexOf(`\n${i + 1}. ${l}\n`)), gSafe = gT.indexOf('\n## Is it safe to start\n'), gSave = gT.indexOf('\n## Saving the plan\n'), gBody = gT.indexOf('## 欄位規則\n- title');
  const gAsk = gT.slice(0, gSafe), gScreen = gT.slice(gSafe, gSave);
  check('P13b the guide opens with what to find out before designing a plan — the eight things the page\'s own form asks, in the same words and order — then the readiness check, then how to save, then the format. It says to ask only for what is missing, in one message and in the person\'s language, without making anything up, and to skip all of it when the person only wants their own notes saved. The readiness check is in the model\'s own words, sends the person to a doctor or physiotherapist when the answers call for it, allows a cautious draft marked as waiting for that review, and does not copy the questionnaire; nothing is shouted',
    gT.startsWith('## Before you design or change a plan\n') && gAt.every((x, i) => x > 0 && (i === 0 || x > gAt[i - 1])) && gSafe > gAt[7] && gSave > gSafe && gBody > gSave
    && ['in one message and in their language', 'Do not ask again for what they have already told you', 'do not make any of it up', 'save it without these questions and without the check below'].every(t => gAsk.includes(t))
    && ['in your own words', 'a heart condition or high blood pressure', 'chest pain at rest or during activity', 'get dizzy, faint or lose their balance', 'a bone, joint or soft-tissue problem that activity could make worse', 'take medicine for a long-term condition', 'an operation, a fall or a hospital stay recently', 'told by a doctor to exercise only under supervision',
      'Ask only about what they have not told you', 'in the same message as the other missing items', 'Do not diagnose.', 'does not exercise regularly and has a known heart, metabolic (such as diabetes) or kidney disease, or reports any of those symptoms', 'say plainly that a doctor or physiotherapist should clear exercise first',
      'clearly marked as waiting for that review', 'do not present it as safe', 'With none of these, go ahead.', 'ACSM 2015 preparticipation screening', 'do not reproduce or reword it', 'eparmedx.com'].every(t => gScreen.includes(t))
    && !/\?/.test(gScreen) && gScreen.split('\n').filter(l => l.trim()).length <= 4 && !/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(gT) && !gT.includes('What this person has already said'), gT.slice(0, 400));
  actionResult = { text: 'BODY', known: { who: '78 歲，女性', gear: '椅子、彈力帶', goal: '' } }; const gk = (await tool(A, 'get_guide', {})).j.result.content[0].text;
  check('P13c with nothing kept, the guide has no "what this person has already said" section; when the action hands some over as plain text, the section appears with the page\'s labels and the guide asks only for the rest',
    gk.includes('\n## What this person has already said\n\n- 運動的人（例如：78 歲，女性）：78 歲，女性\n- 手邊的器材：椅子、彈力帶\n\nUse these as they are and ask only for the rest') && !gk.includes('- 目標：') && gk.indexOf('## What this person') < gk.indexOf('## Saving the plan') && gk.endsWith('\n\nBODY'), gk.slice(-500));
  /* 帳號裡存的（每一項有日期）和自我檢查的結果：舊的要再確認，「這次想調整的」換一次課表就要再問；不通過要先請醫師看過、課表保守；身體狀況從不出現文字 */
  const guideOf = async res => { actionResult = { text: 'BODY', ...res }; return (await tool(A, 'get_guide', {})).j.result.content[0].text; };
  const KN = { who: { t: '78 歲，女性', at: '2026-08-01' }, goal: { t: '不容易跌倒', at: '2026-12-09' }, change: { t: '深蹲加重', at: '2026-12-01' }, health: { t: '高血壓', at: '2026-12-09' } };
  const gSee = await guideOf({ known: KN, selfCheck: { kind: 'see', at: '2026-12-01' }, today: '2026-12-09' }), gOk = await guideOf({ known: {}, selfCheck: { kind: 'ok', at: '2026-11-30' }, today: '2026-12-09' }),
    gOld = await guideOf({ known: {}, selfCheck: { kind: 'ok', at: '2025-11-01' }, today: '2026-12-09' }), gNone = await guideOf({ known: {}, selfCheck: null, today: '2026-12-09' }), gOther = await guideOf({ other: true });
  const secOf = (t, h) => { const i = t.indexOf(`\n## ${h}\n`); return i < 0 ? '' : t.slice(i + 1, (t.indexOf('\n## ', i + 1) + 1 || t.length + 1) - 1); };
  check('P13e what is kept comes back with the day each item was said: over three months old is to be checked, "what to change" from an earlier day is asked again; health shows only the self-check result and its day, never text (a health item handed over is ignored)',
    secOf(gSee, 'What this person has already said') === '## What this person has already said\n\n- 運動的人（例如：78 歲，女性）：78 歲，女性（2026-08-01；over three months ago, check it is still right）\n- 身體狀況、要注意的地方：運動前自我檢查 2026-12-01 不通過\n- 目標：不容易跌倒（2026-12-09）\n- 這次想調整的地方：深蹲加重（2026-12-01；about one plan, ask what to change this time）\n\nUse these as they are and ask only for the rest; check with the person when something may have changed.\n'
    && !gSee.includes('高血壓') && gSee.indexOf('## What this person') < gSee.indexOf('## Their own pre-exercise self-check') && gSee.indexOf('## Their own pre-exercise self-check') < gSee.indexOf('## Saving the plan') && gSee.endsWith('\n\nBODY'), gSee.slice(0, 2600));
  const scSee = secOf(gSee, 'Their own pre-exercise self-check'), scOk = secOf(gOk, 'Their own pre-exercise self-check'), scOld = secOf(gOld, 'Their own pre-exercise self-check'), scNone = secOf(gNone, 'Their own pre-exercise self-check');
  check('P13f the self-check: not passed → remind first that a doctor or physiotherapist should clear exercise, keep any plan cautious and marked as waiting; passed → no need to go through the check again, still ask what to watch for; over a year old → do it again; not done → point to it in the app; each says only the result is kept and not to record illnesses or medicines',
    ['Done in the app on 2026-12-01 and not passed', 'a doctor or physiotherapist should clear exercise first', 'Before anything else, remind the person of that plainly', 'keep it cautious', 'mark it as waiting for that review'].every(t => scSee.includes(t))
    && ['Done in the app on 2026-11-30 and passed', 'need not go through the check above again', 'Still ask what to watch for'].every(t => scOk.includes(t)) && !scOk.includes('over a year') && scOld.includes('over a year ago: suggest doing it again')
    && scNone.includes('Not done yet') && scNone.includes('做自我檢查') && !secOf(gNone, 'What this person has already said') && secOf(gOk, 'What this person has already said').includes('\n- 身體狀況、要注意的地方：運動前自我檢查 2026-11-30 通過\n')
    && [scSee, scOk, scOld, scNone].every(t => t.includes('The account keeps only this result and its date, not the answers; do not record illnesses or medicines anywhere.')) && !/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(gSee + gNone), [scSee, scOk, scOld, scNone]);
  check('P13g planning for someone else: the guide says that person\'s answers and self-check are theirs alone, to ask instead and not to keep them with save_plan_needs, and shows no self-check; for oneself it says to keep the answers',
    secOf(gOther, 'Planning for someone else').includes('only they can read them') && secOf(gOther, 'Planning for someone else').includes('do not save it with save_plan_needs') && !gOther.includes('## Their own pre-exercise self-check') && !gOther.includes('keep what they said with save_plan_needs')
    && gNone.includes('When they answer, keep what they said with save_plan_needs (everything but their health), so they are not asked again next time.') && !gNone.includes('## Planning for someone else'), gOther.slice(0, 1600));
  const spn = byName.save_plan_needs;
  check('P13h save_plan_needs writes, takes the seven items (no health) and clear, says not to write illnesses or medicines and that only the person can read them; it comes right before set_exercise_guide and set_exercise_demo, the last two tools',
    eq(Object.keys(spn.inputSchema.properties), ['who', 'goal', 'freq', 'mins', 'gear', 'avoid', 'change', 'clear']) && !spn.inputSchema.required && eq(spn.inputSchema.properties.clear.items.enum, ['who', 'goal', 'freq', 'mins', 'gear', 'avoid', 'change', 'all'])
    && ['who', 'goal', 'freq', 'mins', 'gear', 'avoid', 'change'].every(k => spn.inputSchema.properties[k].type === 'string' && spn.inputSchema.properties[k].maxLength === 300)
    && spn.annotations.readOnlyHint === false && spn.annotations.destructiveHint === false && ['Their health is not kept here', 'Do not write illnesses, diagnoses or medicines into any field', 'Only the person can read these, not family or coaches'].every(t => spn.description.includes(t))
    && tools[tools.length - 3].name === 'save_plan_needs', spn);
  actionResult = { saved: true, needs: { who: { t: 'x', at: '2026-12-09' }, goal: { t: 'y', at: '2026-12-09' } }, removed: ['gear'] }; const sp1 = (await tool(A, 'save_plan_needs', { who: 'x', goal: 'y', clear: ['gear'] })).j.result.content[0].text;
  actionResult = { saved: true, needs: {}, removed: ['who', 'goal'] }; const sp2 = (await tool(A, 'save_plan_needs', { clear: ['all'] })).j.result.content[0].text;
  calls.length = 0; const sp3 = await tool(A, 'save_plan_needs', { health: '高血壓' }), sp4 = await tool(A, 'save_plan_needs', {});
  check('P13i save_plan_needs answers with one plain line (what is kept, what was removed), and with nothing to keep or clear (a health field alone counts as nothing) it is an error and the action is not called',
    sp1.startsWith('Saved in the person\'s own account (only they can read it): 運動的人、目標. Removed: 手邊的器材.\n\n{') && sp2.startsWith('Saved: nothing is kept in the person\'s account any more (removed: 運動的人、目標).\n\n{')
    && [sp3, sp4].every(x => x.j.result.isError === true && /^Nothing was saved\. Give at least one of who, goal, freq, mins, gear, avoid, change, or clear\./.test(x.j.result.content[0].text)) && calls.length === 0, [sp1, sp2, sp3.j.result, sp4.j.result]);
  actionResult = { ok: true, saved: true, plan: { id: 'plan_1', title: '第 1 週', weekOf: '2026-12-07', sessions: ['A'] }, replaced: false, exercises: { added: [], updated: [] }, scheduled: [['2026-12-12', 'A']], skipped: [], recorded: [['2026-12-05', 'A']], skippedDone: [], warnings: [], matched: [], created: [], similar: [] };
  const sv = await tool(A, 'add_plan', { plan: P, schedule: ['2026-12-12'] }), svT = sv.j.result.content[0].text;
  actionResult = { ok: true, saved: false, dryRun: true, warnings: [], plan: { title: '第 1 週', weekOf: '2026-12-07', sessions: [{ title: 'A', items: 1 }] }, matched: [], created: [], similar: [] };
  const dr = await tool(A, 'add_plan', { plan: P, dry_run: true }), drT = dr.j.result.content[0].text;
  actionResult = { ok: true, changed: true, exercise: { id: 'squat', name: '深蹲', aliases: ['背蹲舉'] }, added: ['背蹲舉'] };
  const nm = await tool(A, 'set_exercise_names', { exercise: '深蹲', add: ['背蹲舉'] }), nmT = nm.j.result.content[0].text;
  check('P13d add_plan answers with one plain line first — saved (which plan, its sessions, the days on the calendar, the days recorded as done) or, for dry_run, that nothing was saved — then an empty line and the result as JSON; set_exercise_names does the same; every other tool still answers with JSON alone',
    !sv.j.result.isError && svT.startsWith('Saved: the plan "第 1 週" (week of 2026-12-07) is now in the person\'s account. Sessions (1): A. On the calendar: 2026-12-12 A. Recorded as done: 2026-12-05 A.\n\n{') && JSON.parse(svT.slice(svT.indexOf('\n\n') + 2)).saved === true
    && !dr.j.result.isError && drT.startsWith('Nothing was saved: this was only a check (dry_run), and the plan "第 1 週" (week of 2026-12-07) has no mistakes. Call add_plan again without dry_run to save it.\n\n{') && JSON.parse(drT.slice(drT.indexOf('\n\n') + 2)).dryRun === true
    && nmT.startsWith('Saved: "深蹲" also goes by 背蹲舉.\n\n{') && c0.text.startsWith('{'), [svT, drT, nmT]);
  actionError = Object.assign(new Error('課表有問題，沒有存。'), { code: 'invalid', details: ['title：必填，請寫課表名稱', 'sessions[0].items[0].sets：必須是 1 到 20 的整數'] });
  r = await tool(A, 'add_plan', { plan: P }); actionError = Object.assign(new Error('沒有權限讀這個人的資料。'), { code: 'permission-denied' }); r2 = await tool(A, 'get_logs', { who: 'x' });
  actionError = new TypeError('boom'); const bug = await tool(A, 'list_plans', {});
  check('P14 when an action refuses, the tool answers with an error result carrying the message and each detail, so the model can fix it — add_plan\'s begins by saying that nothing was saved; a crash is reported without detail from inside',
    r.status === 200 && r.j.result.isError === true && r.j.result.content[0].text === 'Nothing was saved. 課表有問題，沒有存。\n- title：必填，請寫課表名稱\n- sessions[0].items[0].sets：必須是 1 到 20 的整數' && r2.j.result.isError === true && r2.j.result.content[0].text === '沒有權限讀這個人的資料。' && bug.j.result.isError === true && /^Internal error: boom/.test(bug.j.result.content[0].text), [r.j.result, bug.j.result]);
  const exp = [];
  for (const code of ['not-signed-in', 'token-expired', 'unauthenticated']) { actionError = Object.assign(new Error('x'), { code }); exp.push(await tool(A, 'list_plans', {})); }
  check('P15 when the data layer says the sign-in behind the pass has run out, the answer is a 401 so the app renews its pass', exp.every(x => x.status === 401 && /error="invalid_token"/.test(wa(x))), exp.map(x => x.status));
  calls.length = 0;
  const miss = [await tool(A, 'add_plan', {}), await tool(A, 'assign_plan', { room: '家人', to: ['阿寶'] }), await tool(A, 'assign_plan', { plan_name: 'x', room: '家人', to: [] }), await tool(A, 'add_past_workouts', { plan: 'x', done: [] }), await tool(A, 'add_plan', { plan: P, done: [{ session: 1 }] }), await tool(A, 'add_plan', { plan: P, schedule: 'tomorrow' }), await tool(A, 'set_exercise_names', { exercise: '深蹲' }), await tool(A, 'set_exercise_names', { add: ['背蹲舉'] }), await tool(A, 'set_exercise_names', { exercise: '深蹲', add: [1] }), await tool(A, 'set_exercise_demo', { exercise: '深蹲' }), await tool(A, 'set_exercise_demo', { url: 'https://youtu.be/AbCdEfGhIjK' })];
  const missA = [await tool(A, 'add_activities', {}), await tool(A, 'add_activities', { activities: [] }), await tool(A, 'add_activities', { activities: 'run 5k' }), await tool(A, 'add_activities', { activities: Array.from({ length: 101 }, () => ({ type: 'walking', durationSec: 60 })) })];
  check('P10b add_activities with nothing in it, with something that is not a list, or with more than 100 at once is answered as a tool error without calling the action', missA.every(x => x.status === 200 && x.j.result.isError === true) && /at most 100/i.test(missA[3].j.result.content[0].text), missA.map(x => x.j.result && x.j.result.content[0].text));
  r = await tool(A, 'delete_everything', {}); r2 = await rpc(A, { jsonrpc: '2.0', id: 8, method: 'tools/call' });
  check('P16 a call that leaves out what the tool needs is answered with an error result and nothing is run; a tool that does not exist is an invalid-params error', miss.every(x => x.status === 200 && x.j.result.isError === true) && calls.length === 0 && r.j.error.code === -32602 && r2.j.error.code === -32602, [miss.map(x => x.j.result && x.j.result.isError), calls.length]);
  calls.length = 0; await tool(GB.access, 'list_plans', {}); await tool(A, 'list_plans', {}); await tool(GB.access, 'list_plans', {});
  check('P17 two people connected at once stay separate', eq(calls.map(c => c.session.uid), ['sub-bao', 'sub-an', 'sub-bao']) && calls[0].session.email === 'bao@example.com', calls.map(c => c.session.uid));
  const big = await call('POST', '/mcp', { headers: { authorization: 'Bearer ' + A, 'content-type': 'application/json' }, body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'add_plan', arguments: { plan: 'x'.repeat(1600000) } } }) });
  check('P18 a message over the size limit is refused before anything runs', big.status === 413, big.status);

  /* ---------- 不外流、出錯的時候 ---------- */
  const secrets = [ANN.cookie.split('=')[1], BAO.cookie.split('=')[1], BAO2.cookie.split('=')[1], PAT, kU, kV];
  const stored = ['connect_codes', 'grants', 'grant_access', 'sessions', 'tokens'].map(t0 => JSON.stringify(tableRows(U, `SELECT * FROM ${t0}`))).join('\n');
  const issued = [ACCESS, REFRESH, A0.access, A0.refresh, GB.access, GB.refresh, CODE, xc.code].filter(Boolean);
  const leak = seen.filter(x => secrets.some(v0 => v0 && x.includes(v0))).filter(x => !/POST \/api\/tokens /.test(x));
  check(`Z1 across ${seen.length} answers (bodies, redirects, challenges) nobody's page cookie, personal token or the signing key ever appears; and the database holds none of the codes or passes that were issued, only their hashes`,
    leak.length === 0 && issued.length === 8 && issued.every(v0 => !stored.includes(v0)) && stored.includes(sha(A0.refresh)) && stored.includes(sha(GB.access)), leak.slice(0, 2));
  const logged = []; const origErr = console.error; console.error = (...a0) => logged.push(a0.map(String).join(' '));
  let boom, boom2, boom3;
  try {
    U.db.fail = 'D1_ERROR: disk I/O error near hgt_SECRETSECRETSECRETSECRETSECRETSECRETSECRET1234567';
    boom = await rpc(A, { jsonrpc: '2.0', id: 1, method: 'ping' });
    U.db.fail = 'D1_ERROR: broken hgr_SECRETSECRETSECRETSECRETSECRETSECRETSECRET7654321';
    boom2 = await call('POST', '/token', { body: form({ grant_type: 'refresh_token', refresh_token: REFRESH }) });
    U.db.fail = 'D1_ERROR: broken again SECRETSECRETSECRETSECRETSECRETSECRETSECRET0000';
    boom3 = await u.grants(ANN);
  } finally { console.error = origErr; U.db.fail = null; }
  check('Z2 an unexpected failure inside is answered without detail (OAuth/MCP answers still with the cross-origin headers; the page\'s endpoints in the page\'s error format), and nothing that looks like a pass is written to the log',
    boom.status === 500 && eq(boom.j, { error: 'server_error' }) && boom.h.get('access-control-allow-origin') === '*' && boom2.status === 500 && eq(boom2.j, { error: 'server_error' }) && boom3.status === 500 && boom3.j.error.code === 'internal' && !/SECRET|D1_ERROR/.test(boom3.text)
    && logged.length === 3 && logged.every(l => !/SECRETSECRET/.test(l)) && (await rpc(A, { jsonrpc: '2.0', id: 1, method: 'ping' })).status === 200, [boom.status, boom.j, boom2.status, boom3.status, boom3.j, logged]);

  /* ---------- 檔案本身 ---------- */
  const MINE = ['server/lib/connect.mjs', 'server/lib/connect-schema.mjs', 'server/lib/tools.mjs'];
  const NODE_ONLY = /\bfrom\s+['"]node:|\brequire\s*\(|\bprocess\.|\bBuffer\b|\b__dirname\b|\b__filename\b|\b(?:from|import)\s*\(?\s*['"](fs|path|http|https|crypto|os|url|child_process|util|stream|events)['"]/;
  const strip = src => src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
  check('Z3 the connector\'s own code uses nothing that only exists in Node (so it runs on Workers)', MINE.every(f => !NODE_ONLY.test(strip(fs.readFileSync(path.join(REPO, f), 'utf8')))), MINE.filter(f => NODE_ONLY.test(strip(fs.readFileSync(path.join(REPO, f), 'utf8')))));
  const graph = new Set();
  (function walk(file) {
    if (graph.has(file)) return; graph.add(file);
    for (const m0 of fs.readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\s[^'"]*?from\s+['"](\.[^'"]+)['"]/gm)) walk(path.resolve(path.dirname(file), m0[1]));
  })(path.join(REPO, 'server/lib/connect.mjs'));
  const rel = [...graph].map(f => path.relative(REPO, f)), shared = rel.filter(f => f.startsWith('cli/')), dirty = [...graph].filter(f => NODE_ONLY.test(strip(fs.readFileSync(f, 'utf8'))));
  check(`Z4 everything the connector pulls in (${graph.size} files, ${shared.length} shared with the command-line tool) is free of Node-only APIs`, graph.size >= 10 && shared.includes('cli/lib/actions.mjs') && shared.includes('cli/lib/plan-format.mjs') && dirty.length === 0, dirty.map(f => path.relative(REPO, f)));
  const texts = [...MINE, 'server/migrations/0002_connect.sql'].map(f => fs.readFileSync(path.join(REPO, f), 'utf8')).join('\n');
  check('Z5 no file of the connector contains a project or account id, a site address, an email address or a key; the separate connector folder is gone and nothing in the server or the command-line tool still imports from it',
    !/workers\.dev|web\.app|firebaseapp|AIza[0-9A-Za-z_-]{10}|[0-9a-f]{32}|@gmail|SECRET\b/.test(texts) && !fs.existsSync(path.join(REPO, 'connector'))
    && !['server', 'cli'].some(d => fs.readdirSync(path.join(REPO, d), { recursive: true }).filter(f => /\.mjs$/.test(f)).some(f => /from\s+['"][^'"]*connector\//.test(fs.readFileSync(path.join(REPO, d, f), 'utf8')))), fs.existsSync(path.join(REPO, 'connector')));

  /* ---------- 應用程式指定要連的帳號（login_hint） ---------- */
  const hint = async v => { const r = await call('GET', authUrl(cid, pk, { params: v == null ? {} : { login_hint: v } })); return { r, q: reqOf(r.loc) }; };
  const hA = await hint(' An@Example.com '), hB = await hint('bao@example.com'), hBad = await hint('user1'), hLong = await hint('a'.repeat(195) + '@b.com'), hNone = await hint(null);
  check('H1 login_hint: an email is carried (trimmed, lower-case) inside the signed request and shown to the page as "hint"; a hint that is not an email, or is too long, is ignored like no hint',
    [hA, hB, hBad, hLong, hNone].every(x => x.r.status === 302 && /^hgq_/.test(x.q.get('req') || '')) && hA.q.get('hint') === 'an@example.com' && hB.q.get('hint') === 'bao@example.com' && !hBad.q.has('hint') && !hLong.q.has('hint') && !hNone.q.has('hint')
    && hA.q.get('req') !== hNone.q.get('req'), [hA.r.loc, hBad.r.loc].map(l => String(l).replace(/req=[^&]+/, 'req=…')));
  const okA = await allow(hA.q.get('req'), ANN), noB = await allow(hB.q.get('req'), ANN), denyB = await deny(hB.q.get('req'), ANN), okB = await allow(hB.q.get('req'), BAO2), okBad = await allow(hBad.q.get('req'), ANN);
  check('H2 "allow" works only for the account the app asked for (whatever the page shows): the signed-in matching account gets a code; another account is refused 403 with no address to go to; "no" still works for anyone; an ignored hint does not restrict',
    okA.status === 200 && !!codeOf(okA) && noB.status === 403 && !(noB.j && noB.j.redirect) && /bao@example\.com/.test(noB.text) && denyB.status === 200 && /error=access_denied/.test(denyB.j.redirect)
    && okB.status === 200 && !!codeOf(okB) && okBad.status === 200 && !!codeOf(okBad), [okA.status, noB.status, noB.text.slice(0, 120), denyB.status, okB.status, okBad.status]);
  const tB = await exchange({ code: codeOf(okB), pk, cid, redirect: CLAUDE });
  calls.length = 0; await tool(tB.j.access_token, 'list_plans', {});
  check('H3 the pass from a hinted request belongs to that account', tB.status === 200 && calls.length === 1 && calls[0].session.uid === 'sub-bao', [tB.status, calls[0] && calls[0].session.uid]);

  await U.close(); await V.close();
}

async function e2e(D) {
  fs.rmSync(WORK, { recursive: true, force: true }); fs.mkdirSync(path.join(WORK, 'site'), { recursive: true });
  fs.writeFileSync(path.join(WORK, 'site', 'index.html'), '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>運動筆記（測試）</title></html>\n');
  for (const f of fs.readdirSync(path.join(REPO, 'icons'))) fs.copyFileSync(path.join(REPO, 'icons', f), path.join(WORK, 'site', f));   // 部署時 icons/ 放在網站最上層，這裡也一樣
  const E = D.serve({ port: PB + 3, site: path.join(WORK, 'site'), file: path.join(WORK, 'e.db') });
  await E.ready;
  const e = client(E), O = e.O, { call, connect, rpc, run } = e;
  const an = await e.account('sub-an', 'an@example.com', '小安'), bao = await e.account('sub-bao', 'bao@example.com', '阿寶'), ting = await e.account('sub-ting', 'ting@example.com', '小婷'),
    qi = await e.account('sub-qi', 'qi@example.com', '小琪'), mei = await e.account('sub-mei', 'mei@example.com', '小美'), out = await e.account('sub-out', 'out@example.com', '路人');
  const students = [bao, ting, qi, mei];
  await e.commitAs(an, [{ set: 'family/main', data: { owner: an.uid, emails: [an, ...students].map(x => x.email) } }]);
  await e.commitAs(an, [{ set: 'rooms/r1', data: { name: '週六班', coach: an.uid, coachName: '小安', open: false, invited: students.map(x => x.email), members: [], _s: { $serverTime: true } } }]);
  for (const x of students) await e.commitAs(x, [{ update: 'rooms/r1', data: { members: { $arrayUnion: [x.uid] }, invited: { $arrayRemove: [x.email] }, _s: { $serverTime: true } } }]);
  for (const x of [an, ...students]) await e.commitAs(x, [{ set: `users/${x.uid}`, data: { name: x.name, email: x.email, photo: '', days: [], _s: { $serverTime: true } } }]);
  const rec = d => JSON.parse(d.data.d);
  const list = async (who, p) => (await e.readAs(who, { list: p }));

  const page = await call('GET', '/'), noPass = await rpc(null, { jsonrpc: '2.0', id: 1, method: 'tools/list' }), d1 = await call('GET', '/.well-known/oauth-protected-resource'), d2 = await call('GET', '/.well-known/oauth-authorization-server');
  check('E0 one address serves it all: the page itself, the two discovery documents, and the tool endpoint, which without a pass answers 401 and points to where to sign in',
    page.status === 200 && /運動筆記（測試）/.test(page.text) && noPass.status === 401 && wa(noPass).includes(O + '/.well-known/oauth-protected-resource') && d1.j.resource === O + '/mcp' && d2.j.issuer === O, [page.status, noPass.status]);
  const refusedReg = await e.register(['https://evil.example/cb']);
  const A = await connect(an);
  const loc = A.a.loc, wrongProof = await e.exchange({ ...(await e.toCode(an)), pk: pkce() });
  check('E1 a person goes through the whole flow over real HTTP: register, be sent to the page\'s connect screen, allow, exchange the code with the right proof (a wrong one is refused; an address outside the allowed list cannot register)',
    refusedReg.status === 400 && loc.startsWith(O + '/#/connect?req=hgq_') && A.al.status === 200 && A.tok.status === 200 && /^hgt_/.test(A.access) && /^hgr_/.test(A.refresh) && wrongProof.status === 400, [A.al.status, A.tok.status, wrongProof.status]);
  const ini = await rpc(A.access, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), ready = await rpc(A.access, { jsonrpc: '2.0', method: 'notifications/initialized' }), tl = await rpc(A.access, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
  check('E2 signed in, it speaks MCP: it introduces itself, accepts the "ready" notice, and lists its twenty-six tools, each marked read-only or not', ini.j.result.serverInfo.name === 'home-gym' && ready.status === 202 && tl.j.result.tools.length === 26 && tl.j.result.tools.every(x => typeof x.annotations.readOnlyHint === 'boolean'), [ini.status, ready.status]);
  const eIcons = await iconsServed(ini.j.result.serverInfo, path.join(REPO, 'icons'));
  check('E2b on this server the introduction points at its own address, and each icon it names is really there: 200, the right type, the same bytes as the repo\'s icons/ (the site\'s favicon set)',
    infoOk(ini.j.result.serverInfo, O, D.VERSION) && eIcons.length === 3 && eIcons.every(x => x.status === 200 && (x.type || '').split(';')[0] === x.want && x.same), eIcons);

  /* ---------- D23 多國語言：伺服器自己畫的頁面、API 的錯誤、連接器給 AI 的結果 ---------- */
  {
    const bad = '/authorize?' + form({ response_type: 'code', client_id: 'hgc_' + 'A'.repeat(80), redirect_uri: CLAUDE, code_challenge: pkce().challenge, code_challenge_method: 'S256' }).toString();
    const pg = (h, o = {}) => call('GET', bad + (o.q || ''), { headers: h, cookie: o.cookie });
    const langOf = x => (x.text.match(/<html lang="([^"]+)"/) || [])[1];
    const en = await pg({ 'accept-language': 'en-US,en;q=0.9' }), ja = await pg({ 'accept-language': 'ja-JP,ja;q=0.9,en;q=0.5' }), fr = await pg({ 'accept-language': 'fr-FR,de;q=0.8' }), star = await pg({ 'accept-language': '*' });
    const qja = await pg({ 'accept-language': 'zh-TW' }, { q: '&lang=ja' }), ckEn = await pg({ 'accept-language': 'ja' }, { cookie: 'hg_lang=en' }), zhQ = await pg({ 'accept-language': 'zh-TW,en;q=0.5' });
    check('L1 the error page /authorize draws follows the browser: English for an English browser, Japanese for a Japanese one, English when it names neither Chinese nor Japanese or names nothing; ?lang= and the page\'s language cookie come first',
      [en, ja, fr, star, qja, ckEn, zhQ].every(x => x.status === 400 && !x.loc) && langOf(en) === 'en' && en.text.includes('This app is not recognised') && en.text.includes('<title>HomeGym</title>') && !/[\u3400-\u9fff]/.test(en.text)
      && langOf(ja) === 'ja' && ja.text.includes('このアプリは登録されていません') && ja.text.includes('HomeGym おうちで運動') && langOf(fr) === 'en' && langOf(star) === 'en' && langOf(qja) === 'ja' && langOf(ckEn) === 'en' && langOf(zhQ) === 'zh-Hant' && zhQ.text.includes('不認得這個應用程式'),
      [en, ja, fr, star, qja, ckEn, zhQ].map(langOf));
    const setLang = (who, lang) => e.commitAs(who, [{ set: `users/${who.uid}/own/settings`, data: { id: 'settings', d: JSON.stringify(lang === undefined ? { fontScale: 'l' } : { fontScale: 'l', lang }), _u: Date.now(), _s: { $serverTime: true } } }]);
    const lu = await e.account('sub-lang', 'lang@example.com', '小語');   // 只給這一段用的帳號（別的檢查要「路人」的帳號是空的）
    await setLang(lu, 'ja');
    const acct = await pg({ 'accept-language': 'en-US' }, { cookie: lu.cookie }), acctQ = await pg({ 'accept-language': 'en-US' }, { cookie: lu.cookie, q: '&lang=en' });
    check('L2 signed in on the page, the language chosen in the account\'s settings comes before the browser\'s (still after ?lang=)', langOf(acct) === 'ja' && langOf(acctQ) === 'en', [langOf(acct), langOf(acctQ)]);
    const api = h => call('POST', '/api/connect/allow', { body: { req: 'hgq_broken' }, cookie: an.cookie, origin: O, headers: h });
    const aEn = await api({ 'accept-language': 'en-US' }), aJa = await api({ 'accept-language': 'ja' }), aStar = await api({ 'accept-language': '*' }), aCk = await call('POST', '/api/connect/allow', { body: { req: 'hgq_broken' }, cookie: an.cookie + '; hg_lang=ja', origin: O, headers: { 'accept-language': 'en' } });
    const nf = await call('GET', '/api/nothing-here', { headers: { 'accept-language': 'ja' } });
    check('L3 API errors keep their code and come back in the browser\'s language (or the page\'s cookie); with no language named they stay in Chinese as before',
      [aEn, aJa, aStar, aCk].every(x => x.status === 400 && x.j.error.code === 'invalid-argument') && aEn.j.error.message === 'This link is incomplete. Please go back to the AI app and connect again.'
      && aJa.j.error.message.startsWith('このリンクは不完全です') && aStar.j.error.message === '這個連結不完整。請回到 AI 應用程式，重新連接一次。' && aCk.j.error.message.startsWith('このリンクは不完全です') && nf.status === 404 && nf.j.error.message === 'このアドレスはありません。',
      [aEn.j, aJa.j, aStar.j, aCk.j, nf.j]);
    /* 連接器：照帳號設定的語言（網頁「設定」選的，跟著帳號同步的 lang） */
    const L = await connect(lu), past = day(-3), soon = day(3);
    const lplan = { title: '語言測試課表', exercises: [{ id: 'lang-sit', name: '椅子坐站（語言）', new: true, bodyParts: ['平衡'] }], sessions: [{ title: '第一次', items: [{ exerciseId: 'lang-sit', sets: 2, reps: 10 }] }] };
    const round = async lang => {
      await setLang(lu, lang);
      const badPlan = await run(L.access, 'add_plan', { plan: { title: '', sessions: [] } }), guide = await run(L.access, 'get_guide', {});
      const saved = await run(L.access, 'add_plan', { plan: lplan, schedule: [{ date: past, session: 1 }, { date: soon, session: 1 }] }), nope = await run(L.access, 'get_plan', { plan: '沒有這份課表' });
      return { badPlan, guide, saved, nope };
    };
    const rEn = await round('en'), rJa = await round('ja'), rZh = await round(undefined);
    const HAN = /[\u3400-\u9fff]/;
    check('L4 the account chose English: tool errors and their details, the reasons a day was not scheduled, and the guide\'s eight questions come back in English, with a note on the person\'s language; names and titles the person wrote stay as they are',
      rEn.badPlan.err && rEn.badPlan.text.startsWith('Nothing was saved. The plan has ') && rEn.badPlan.text.includes('\n- title: required; write the title of the plan') && !HAN.test(rEn.badPlan.text)
      && rEn.nope.err && rEn.nope.text.startsWith('Could not find the plan "沒有這份課表". Plans there are: ')
      && rEn.saved.text.split('\n')[0].includes(`Not put on the calendar: ${past} a day already past`) && JSON.stringify(rEn.saved.data.skipped) === JSON.stringify([[past, 'a day already past']]) && rEn.saved.data.plan.title === '語言測試課表'
      && rEn.guide.text.includes('\n1. Who will train (for example: 78 years old, female)\n') && rEn.guide.text.includes("\n## The person's language\n\nThey chose English for the app.") && rEn.guide.text.startsWith('## Before you design or change a plan\n'),
      [rEn.badPlan.text.slice(0, 300), rEn.nope.text.slice(0, 120), rEn.saved.text.slice(0, 300), rEn.guide.text.slice(0, 600)]);
    check('L5 the account chose Japanese: the same in Japanese (です・ます)',
      rJa.badPlan.err && rJa.badPlan.text.startsWith('Nothing was saved. メニューに直すところが') && rJa.badPlan.text.includes('\n- title：必須です。メニューの名前を書いてください') && rJa.saved.text.split('\n')[0].includes(`${past} すでに過ぎた日です`)
      && rJa.guide.text.includes('\n1. 運動する人（例：78歳、女性）\n') && rJa.guide.text.includes('They chose Japanese for the app.') && rJa.nope.text.includes('メニュー「沒有這份課表」が見つかりません'),
      [rJa.badPlan.text.slice(0, 300), rJa.saved.text.slice(0, 300), rJa.guide.text.slice(0, 600)]);
    check('L6 no language chosen in the account: exactly as before (Chinese messages, the page\'s Chinese labels, no language note)',
      rZh.badPlan.text.startsWith('Nothing was saved. 課表有 ') && rZh.badPlan.text.includes('\n- title：必填，請寫課表名稱') && rZh.saved.text.split('\n')[0].includes(`${past} 已經過去的日子`)
      && rZh.guide.text.includes('\n1. 運動的人（例如：78 歲，女性）\n') && !rZh.guide.text.includes("## The person's language"), [rZh.badPlan.text.slice(0, 200), rZh.guide.text.slice(0, 300)]);
  }

  const plan = { title: 'Connector 測試課表', exercises: [{ id: 'conn-chair-squat', name: '椅子深蹲（測試）', new: true, bodyParts: ['大腿前側'], cues: ['膝蓋對腳尖'] }, { id: 'conn-wall-push', name: '扶牆伏地挺身（測試）', new: true, bodyParts: ['胸部'] }],
    sessions: [{ title: '第一次', items: [{ exerciseId: 'conn-chair-squat', sets: 3, reps: 10, weightKg: 2 }, { exerciseId: 'conn-wall-push', sets: 2, reps: 8 }] }, { title: '第二次', items: [{ exerciseId: 'conn-chair-squat', sets: 2, durationSec: 30 }] }] };
  const guide = await run(A.access, 'get_guide', {});
  check('E3 get_guide returns the real format text and says to call add_plan', !guide.err && /workout-plan\/v1/.test(guide.text) && /call add_plan/.test(guide.text), guide.text && guide.text.slice(0, 200));
  const gI = guide.text.indexOf('\n## Is it safe to start\n'), gS = guide.text.indexOf('\n## Saving the plan\n');
  check('E3b before the format, the real guide says what to find out first — the eight things the page\'s form asks — and how to check whether the person should see a doctor or physiotherapist before starting; the format and the person\'s own library and records follow',
    guide.text.startsWith('## Before you design or change a plan\n') && ['1. 運動的人（例如：78 歲，女性）', '2. 身體狀況、要注意的地方', '3. 目標', '4. 一週練幾次、哪幾天', '5. 每次多久', '6. 手邊的器材', '7. 要避開的動作', '8. 這次想調整的地方'].every(t => guide.text.slice(0, gI).includes('\n' + t + '\n'))
    && gI > 0 && gS > gI && guide.text.indexOf('workout-plan/v1') > gS && ['in your own words', 'say plainly that a doctor or physiotherapist should clear exercise first', 'do not present it as safe', 'eparmedx.com'].every(t => guide.text.slice(gI, gS).includes(t))
    && !/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(guide.text.slice(0, gS)) && !guide.text.includes('What this person has already said'), guide.text.slice(0, 300));
  const badPlan = await run(A.access, 'add_plan', { plan: { title: '', sessions: [{ items: [{ exerciseId: 'nope', sets: 99 }] }] } });
  check('E4 a plan with mistakes is refused with the web app\'s own messages, after a first line saying nothing was saved, and nothing is written', badPlan.err && badPlan.text.startsWith('Nothing was saved. ') && /title/.test(badPlan.text) && /找不到動作|nope/.test(badPlan.text) && (await list(an, `users/${an.uid}/plans`)).length === 0, badPlan.text);
  const dry = await run(A.access, 'add_plan', { plan, dry_run: true });
  check('E5 dry_run checks a good plan without writing it, and says in its first line that nothing was saved', !dry.err && dry.text.startsWith('Nothing was saved: this was only a check (dry_run), and the plan "Connector 測試課表"') && dry.data.dryRun === true && eq(dry.data.created.map(x => x.id), ['conn-chair-squat', 'conn-wall-push']) && (await list(an, `users/${an.uid}/plans`)).length === 0 && (await list(an, `users/${an.uid}/exercises`)).length === 0, dry.text);
  const add = await run(A.access, 'add_plan', { plan, schedule: [{ date: day(3), session: 2 }], done: [{ date: day(-2), session: 1 }, { date: day(-5), session_title: '第二次' }] });
  const plans = (await list(an, `users/${an.uid}/plans`)).map(rec), exs = (await list(an, `users/${an.uid}/exercises`)).map(rec), logs = (await list(an, `users/${an.uid}/logs`)).map(rec), kv = await list(an, `users/${an.uid}/kv`);
  const schedDoc = kv.find(x => x.id === 'schedule'), sched = schedDoc ? JSON.parse(schedDoc.data.d) : {};
  const lg = logs.find(l => l.date === day(-2)) || {};
  check('E6 add_plan writes the plan and its new exercises, puts the coming day on the calendar, and records the two past days as finished workouts with the plan\'s sets, and its answer opens with a line saying it was saved; every record carries the server\'s time so the page picks it up on its next sync',
    !add.err && add.text.startsWith('Saved: the plan "Connector 測試課表" (week of ') && add.text.split('\n')[0].includes('Sessions (2): 第一次; 第二次. On the calendar: ' + day(3) + ' 第二次. Recorded as done: ') && add.data.saved === true && eq(add.data.matched, []) && plans.length === 1 && plans[0].title === plan.title && plans[0].sessions.length === 2 && exs.length === 2 && exs.some(x => x.id === 'conn-chair-squat' && eq(x.cues, ['膝蓋對腳尖']))
    && sched[day(3)] && sched[day(3)].planId === plans[0].id && logs.length === 2 && lg.status === 'done' && lg.sessionTitle === '第一次' && lg.items.length === 2 && lg.items[0].sets.length === 3 && lg.items[0].sets[0].reps === 10 && lg.items[0].sets[0].weightKg === 2
    && logs.some(l => l.date === day(-5) && l.sessionTitle === '第二次' && l.items[0].sets[0].durationSec === 30) && (await list(an, `users/${an.uid}/plans`)).every(d => typeof d.data._s === 'number' && Math.abs(d.data._s - Date.now()) < 600000) && typeof schedDoc.data._s === 'number',
    { add: add.text, plans: plans.length, exs: exs.length, logs: logs.map(l => [l.date, l.sessionTitle]), sched: Object.keys(sched) });
  check('E6b the saved plan records which AI app saved it (the page shows "Claude 排的")', plans[0].by === 'Claude', plans[0].by);
  const GEM = await connect(an, { redirect: 'https://oauth-redirect.googleusercontent.com/r/home-gym', name: 'Google' });
  const gemAdd = await run(GEM.access, 'add_plan', { plan: { ...plan, title: 'Gemini 測試課表' } }), gPlans = (await list(an, `users/${an.uid}/plans`)).map(rec);
  const cAgain = await run(A.access, 'add_plan', { plan: { ...plan, title: 'Gemini 測試課表' } }), cPlans = (await list(an, `users/${an.uid}/plans`)).map(rec);
  check('E6c a connection from Gemini (it sends people back to a googleusercontent.com address) marks its plans "Gemini"; when another app saves the same plan again, the mark follows the latest one',
    !gemAdd.err && !cAgain.err && (gPlans.find(p => p.title === 'Gemini 測試課表') || {}).by === 'Gemini' && cPlans.filter(p => p.title === 'Gemini 測試課表').length === 1 && cPlans.find(p => p.title === 'Gemini 測試課表').by === 'Claude', [gemAdd.text.slice(0, 120), gPlans.map(p => [p.title, p.by]), cPlans.map(p => [p.title, p.by])]);
  const glist = (await e.grants(an)).j.grants;
  check('E6d the list of connections tells the two apps apart: Claude and Gemini each with when it connected and when it was last used', glist.some(g => g.host === 'claude.ai' && g.lastUsed) && glist.some(g => g.host === 'oauth-redirect.googleusercontent.com' && g.lastUsed), glist.map(g => [g.app, g.host, !!g.lastUsed]));
  await e.ungrant(an, (glist.find(g => g.host === 'oauth-redirect.googleusercontent.com') || {}).id);   // 後面的檢查（E15）假設只連了一個
  const lp = await run(A.access, 'list_plans', {}), gl = await run(A.access, 'get_logs', { days: 14 }), gp = await run(A.access, 'get_plan', { plan: 'Connector 測試', as_v1: true }), le = await run(A.access, 'list_exercises', {}), gs = await run(A.access, 'get_summary', {});
  check('E7 reading it back: the plan list, the plan in importable form, the records of the last two weeks, the exercises and the summary', !lp.err && JSON.stringify(lp.data).includes(plan.title) && !gl.err && JSON.stringify(gl.data).includes(day(-2)) && JSON.stringify(gl.data).includes('椅子深蹲（測試）') && !gp.err && JSON.stringify(gp.data).includes('workout-plan/v1') && !le.err && JSON.stringify(le.data).includes('conn-wall-push') && !gs.err, [lp.text && lp.text.slice(0, 150), gl.err, gp.err, le.err, gs.err]);
  const past = await run(A.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-9), session: 1 }] }), n1 = (await list(an, `users/${an.uid}/logs`)).length;
  const twice = await run(A.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-9), session: 1 }] }), n2 = (await list(an, `users/${an.uid}/logs`)).length;
  check('E8 add_past_workouts records another finished day for a plan that is already there, and does not record the same day twice', !past.err && n1 === 3 && n2 === 3 && (await list(an, `users/${an.uid}/logs`)).map(rec).some(l => l.date === day(-9) && l.status === 'done'), [past.text, twice.text, n1, n2]);
  /* 以前的訓練直接存成紀錄：不多一份課表，每一組各自的數字；另一個帳號做，免得後面的筆數要跟著改 */
  const IM = await connect(mei), cnt = async st => (await list(mei, `users/${mei.uid}/${st}`)).map(rec), imp = (records, more = {}) => run(IM.access, 'add_workout_records', { records, ...more });
  const two = [{ date: '2023-03-03', title: '下肢', note: '很累', items: [{ exercise: '匯入測試蹲', new: true, bodyParts: ['大腿前側'], sets: [{ reps: 10, weightKg: 40, count: 2 }, { reps: 6, weightKg: 50 }] }, { exercise: '匯入測試撐', new: true, note: '手肘痠', sets: [{ durationSec: 30 }] }] },
    { date: '2023-03-06', items: [{ exercise: '匯入測試蹲', sets: [{ reps: 8, weightKg: 45 }] }] }];
  const plans0 = (await cnt('plans')).length, logs0 = (await cnt('logs')).length;
  const iDry = await imp(two, { dry_run: true }), dryLogs = (await cnt('logs')).length, i1 = await imp(two), im = (await cnt('logs')).filter(l => /^2023-03/.test(l.date)).sort((a, b) => a.date.localeCompare(b.date)), imEx = (await cnt('exercises')).filter(x => /^匯入測試/.test(x.name));
  const i2 = await imp(two), logs2 = (await cnt('logs')).length;
  check('E8f add_workout_records puts past workouts straight into the records: one record a workout, each set with its own numbers, no plan and nothing marked as planned; new exercises join the library once; a dry run writes nothing; the same workouts again are left out',
    iDry.data.dryRun === true && dryLogs === logs0 && !i1.err && i1.text.startsWith("Saved: 2 workouts in the person's records (2023-03-03 下肢, 2023-03-06 訓練). No plan was made.") && (await cnt('plans')).length === plans0
    && im.length === 2 && im.every(l => l.planId === null && l.sessionId === null && l.planTitle === '' && l.status === 'done' && l.backfilled && l.items.every(i => i.planned === null)) && im[0].note === '很累'
    && eq(im[0].items[0].sets.map(x => [x.reps, x.weightKg]), [[10, 40], [10, 40], [6, 50]]) && im[0].items[1].sets[0].durationSec === 30 && im[0].items[1].sets[0].reps === null && im[0].items[1].note === '手肘痠'
    && imEx.length === 2 && im[1].items[0].exerciseId === im[0].items[0].exerciseId && !i2.err && i2.text.startsWith('Nothing was saved. Left out: 2023-03-03') && logs2 === logs0 + 2, [iDry.text, i1.text, i2.text, im, imEx.map(x => x.name)]);
  const iBad = await imp([{ date: '2023-02-30', items: [{ exercise: '匯入測試蹲', sets: [{ reps: 10, durationSec: 5 }] }] }, { date: day(2), items: [] }, { date: '2023-03-09', items: [{ exercise: '', sets: [{ reps: 1 }] }, { exercise: '匯入測試蹲', sets: [{ reps: 0 }, { reps: 5, weightKg: 900 }] }] }]);
  const iMany = await imp(Array.from({ length: 61 }, () => two[0])), iAsk = await imp([{ date: '2023-03-10', items: [{ exercise: '單手匯入測試蹲', sets: [{ reps: 5 }] }] }]);
  check('E8g add_workout_records refuses a batch with mistakes and lists each one, more than sixty at once, and a name that may be an exercise already there (with its key); nothing is written',
    iBad.err && iBad.text.startsWith('Nothing was saved. ') && ['records[0].date', 'records[0].items[0].sets[0]', 'records[1].date', 'records[1].items', 'records[2].items[0].exercise', 'records[2].items[1].sets[0].reps', 'records[2].items[1].sets[1].weightKg'].every(t => iBad.text.includes(t))
    && iMany.err && /60/.test(iMany.text) && iAsk.err && iAsk.text.includes('匯入測試蹲') && /key: ex_/.test(iAsk.text) && (await cnt('logs')).length === logs0 + 2, [iBad.text, iMany.text, iAsk.text]);
  /* 改已經存好的紀錄：只改組數、拆成好幾個動作；沒提到的不動 */
  const fix = (changes, more = {}) => run(IM.access, 'change_workout_records', { changes, ...more }), getLog = async id => (await cnt('logs')).find(l => l.id === id), sq = im[0].items[0].exerciseId;
  await run(IM.access, 'add_workout_note', { date: '2023-03-06', exercise_notes: [{ exercise: sq, note: '原文 45*8, 50*5' }] });
  const fxC0 = await getLog(im[0].id), fxD0 = await getLog(im[1].id);
  const chg = [{ record: im[0].id, exercises: [{ exercise: '匯入測試蹲', to: [{ sets: [{ reps: 10, weightKg: 40 }, { reps: 8, weightKg: 45 }] }] }] },
    { record: im[1].id, exercises: [{ exercise: sq, to: [{ exercise: '匯入測試推', new: true, note: '拆出來的', sets: [{ durationSec: 60, count: 2 }] }, { exercise: '匯入測試蹲', sets: [{ reps: 8, weightKg: 45 }, { reps: 5, weightKg: 50 }] }] }] }];
  const fDry = await fix(chg, { dry_run: true }), cDry = await getLog(im[0].id), fxF1 = await fix(chg), fxC1 = await getLog(im[0].id), fxD1 = await getLog(im[1].id), fxF2 = await fix([chg[0]]);
  check('E8h change_workout_records replaces the sets of one exercise, or splits it into several; the other exercises, the day, the workout\'s note and the exercise\'s own note stay; a dry run writes nothing; the same again changes nothing; no record is added',
    fDry.data.dryRun === true && eq(cDry, fxC0) && !fxF1.err && fxF1.text.startsWith('Saved: changed 2 records (2023-03-03 下肢, 2023-03-06 訓練).') && eq(fxC1.items[0].sets.map(x => [x.reps, x.weightKg]), [[10, 40], [8, 45]])
    && eq({ ...fxC1, items: fxC1.items.slice(1) }, { ...fxC0, items: fxC0.items.slice(1) }) && fxD1.items.length === 2 && fxD1.items[0].name === '匯入測試推' && fxD1.items[0].note === '拆出來的' && eq(fxD1.items[0].sets.map(x => [x.reps, x.durationSec]), [[null, 60], [null, 60]])
    && fxD1.items[1].exerciseId === sq && fxD1.items[1].note === '原文 45*8, 50*5' && eq(fxD1.items[1].sets.map(x => [x.reps, x.weightKg]), [[8, 45], [5, 50]]) && fxD1.date === fxD0.date && fxF1.data.created.length === 1
    && !fxF2.err && fxF2.text.startsWith('Nothing was changed.') && (await cnt('logs')).length === logs0 + 2, [fDry.text, fxF1.text, fxF2.text, fxC1, fxD1]);
  const fBad = await fix([{ record: 'log_none', exercises: [] }, { record: im[0].id, exercises: [{ exercise: '沒有這個', to: [{ sets: [{ reps: 1 }] }] }, { exercise: sq, to: [{ sets: [{ reps: 0 }] }] }, { exercise: '匯入測試撐', to: [] }] }, { record: im[0].id, exercises: [{ exercise: sq, to: [{ sets: [{ reps: 1 }] }] }] }]);
  const fOther = await run(A.access, 'change_workout_records', { changes: chg }), fMany = await fix(Array.from({ length: 61 }, () => chg[0])), fAsk = await fix([{ record: im[0].id, exercises: [{ exercise: sq, to: [{ exercise: '單手匯入測試蹲', sets: [{ reps: 5 }] }] }] }]);
  check('E8i change_workout_records refuses the whole batch and lists each mistake; another person\'s record is not found; more than sixty at once and a doubtful name are refused; nothing is written',
    fBad.err && fBad.text.startsWith('Nothing was saved. ') && ['changes[0].record', 'changes[1].exercises[0].exercise', 'changes[1].exercises[1].to[0].sets[0].reps', 'changes[1].exercises[2].to', 'changes[2].record'].every(t => fBad.text.includes(t))
    && fOther.err && fMany.err && /60/.test(fMany.text) && fAsk.err && /key: ex_/.test(fAsk.text) && eq(await getLog(im[0].id), fxC1), [fBad.text, fOther.text, fMany.text, fAsk.text]);
  /* 某一天、寫筆記 */
  const logDoc = async d => (await list(an, `users/${an.uid}/logs`)).find(x => rec(x).date === d);
  const gd0 = await run(A.access, 'get_day', {}), gd3 = await run(A.access, 'get_day', { date: day(3) }), gd2 = await run(A.access, 'get_day', { date: day(-2) }), gdBad = await run(A.access, 'get_day', { date: '12/01' });
  check('E8b get_day: today by default (in the site\'s time zone); a coming day shows the session on the calendar with its exercises by name; a past day shows the finished record; a date in another form is refused',
    !gd0.err && gd0.data.date === todayIn('Asia/Taipei') && gd0.data.today === gd0.data.date && /^週[日一二三四五六]$/.test(gd0.data.weekday) && gd0.data.planned === null && eq(gd0.data.logs, [])
    && !gd3.err && gd3.data.planned && gd3.data.planned.planTitle === plan.title && gd3.data.planned.sessionTitle === '第二次' && gd3.data.planned.items.length >= 1 && typeof gd3.data.planned.items[0].name === 'string' && eq(gd3.data.logs, [])
    && !gd2.err && gd2.data.logs.length === 1 && gd2.data.logs[0].status === 'done' && gd2.data.logs[0].sessionTitle === '第一次' && gd2.data.logs[0].items[0].sets.length === 3 && gdBad.err,
    [gd0.text, gd3.text.slice(0, 300), gd2.text.slice(0, 200), gdBad.text]);
  const before = await logDoc(day(-2)), ex0 = rec(before).items[0];
  const n1w = await run(A.access, 'add_workout_note', { date: day(-2), note: '今天精神不錯', exercise_notes: [{ exercise: ex0.exerciseId, note: '膝蓋有點緊' }] });
  const after1 = await logDoc(day(-2)), r1 = rec(after1);
  const n2w = await run(A.access, 'add_workout_note', { date: day(-2), note: '今天精神不錯' }), after2 = await logDoc(day(-2));
  const n3w = await run(A.access, 'add_workout_note', { date: day(-2), note: '下次想加一組', exercise_notes: [{ exercise: ex0.name, note: '下次先不加重量' }] }), r3 = rec(await logDoc(day(-2)));
  const n4w = await run(A.access, 'add_workout_note', { date: day(-2), note: '整體還不錯', replace: true }), r4 = rec(await logDoc(day(-2)));
  check('E8c add_workout_note writes the note for the whole workout and for one exercise onto that day\'s finished record (nothing else in the record changes, and it carries a later server time so the page picks it up); the same text again changes nothing; new text is added on a new line; replace swaps it',
    !n1w.err && n1w.data.ok && n1w.data.changed === true && r1.note === '今天精神不錯' && r1.items[0].note === '膝蓋有點緊' && eq({ ...r1, note: '', items: r1.items.map(i => ({ ...i, note: '' })) }, { ...rec(before), note: '', items: rec(before).items.map(i => ({ ...i, note: '' })) })
    && after1.data._s > before.data._s && after1.data._u >= before.data._u
    && !n2w.err && n2w.data.changed === false && after2.data._s === after1.data._s
    && !n3w.err && r3.note === '今天精神不錯\n下次想加一組' && r3.items[0].note === '膝蓋有點緊\n下次先不加重量'
    && !n4w.err && r4.note === '整體還不錯' && r4.items[0].note === '膝蓋有點緊\n下次先不加重量' && (await list(an, `users/${an.uid}/logs`)).length === 3,
    [n1w.text, n2w.text, n3w.text, n4w.text]);
  const nNone = await run(A.access, 'add_workout_note', { date: day(-1), note: '沒有紀錄的那一天' }), nEx = await run(A.access, 'add_workout_note', { date: day(-2), exercise_notes: [{ exercise: '沒有這個動作', note: 'x' }] }),
    nEmpty = await run(A.access, 'add_workout_note', { date: day(-2) }), nLong = await run(A.access, 'add_workout_note', { date: day(-2), note: '長'.repeat(2001) }), nWho = await run(A.access, 'add_workout_note', { date: day(-2), note: 'x', session_title: '沒有這一次' });
  check('E8d add_workout_note refuses, writing nothing: a day with no finished record (and says to record it first with add_past_workouts), an exercise that is not in that workout (and lists the ones that are), no text at all, a note that is too long, a session title that day does not have',
    nNone.err && /add_past_workouts/.test(nNone.text) && nEx.err && nEx.text.includes(ex0.name) && nEmpty.err && nLong.err && nWho.err && nWho.text.includes('第一次') && rec(await logDoc(day(-2))).note === '整體還不錯' && (await list(an, `users/${an.uid}/logs`)).length === 3,
    [nNone.text, nEx.text, nEmpty.text, nLong.text, nWho.text]);
  /* 文字筆記：記一則在動作上（另外寫的，網頁上標「AI 幫忙記的」）、讀回來（訓練時寫的也在裡面）；只新增，不改不刪 */
  const an1 = await run(A.access, 'add_exercise_note', { exercise: ex0.name, text: '膝蓋對準腳尖比較穩', date: day(-1) });
  const noteDocs = await list(an, `users/${an.uid}/notes`), nd = noteDocs[0] ? rec(noteDocs[0]) : {};
  const gn = await run(A.access, 'get_notes', { exercise: ex0.exerciseId }), gnDay = await run(A.access, 'get_day', { date: day(-1) });
  const anFuture = await run(A.access, 'add_exercise_note', { exercise: ex0.name, text: '以後的', date: day(2) }), anNo = await run(A.access, 'add_exercise_note', { exercise: '沒有這個動作', text: 'x' }),
    anLong = await run(A.access, 'add_exercise_note', { exercise: ex0.name, text: '長'.repeat(2001) }), anEmpty = await run(A.access, 'add_exercise_note', { exercise: ex0.name, text: '   ' });
  check('E8e add_exercise_note saves one text note on an exercise for a day (by AI, with the server\'s time); get_notes reads it back newest first together with the note written in the workout; get_day lists it on its day; a day to come, an exercise not in the library, a note too long or empty are refused and nothing more is written',
    !an1.err && an1.data.ok && an1.data.note.exercise === ex0.name && noteDocs.length === 1 && nd.text === '膝蓋對準腳尖比較穩' && nd.by === 'ai' && nd.date === day(-1) && nd.exerciseId === ex0.exerciseId && typeof noteDocs[0].data._s === 'number'
    && !gn.err && gn.data.total === 2 && gn.data.notes[0].text === '膝蓋對準腳尖比較穩' && gn.data.notes[0].written === 'by AI' && gn.data.notes[1].text === '膝蓋有點緊\n下次先不加重量' && gn.data.notes[1].written === 'during a workout'
    && !gnDay.err && eq(gnDay.data.notes, [{ exerciseId: ex0.exerciseId, exercise: ex0.name, text: '膝蓋對準腳尖比較穩' }])
    && anFuture.err && anNo.err && anLong.err && anEmpty.err && (await list(an, `users/${an.uid}/notes`)).length === 1,
    [an1.text, gn.text && gn.text.slice(0, 400), gnDay.text && gnDay.text.slice(-300), anFuture.text, anNo.text, anLong.text, anEmpty.text]);
  const ppl = await run(A.access, 'list_people', {});
  const asg = await run(A.access, 'assign_plan', { plan_name: plan.title, room: '週六班', to: ['阿寶'], schedule: [{ date: day(4), session: 1 }] });
  const inbox = await list(bao, `users/${bao.uid}/inbox`); const box = inbox[0] ? JSON.parse(inbox[0].data.d) : {};
  check('E9 a coach sees their classroom and assigns the plan to a joined student: it lands in the student\'s inbox with the day, signed by the coach, stamped with the server\'s time', !ppl.err && JSON.stringify(ppl.data).includes('週六班') && JSON.stringify(ppl.data).includes('阿寶') && !asg.err && inbox.length === 1 && inbox[0].data.from === an.uid && inbox[0].data.room === 'r1' && typeof inbox[0].data._s === 'number' && box.plan && box.plan.title === plan.title && eq(box.days, [[day(4), 0]]), [ppl.err, asg.text, inbox.length]);
  const asgAll = await run(A.access, 'assign_plan', { plan, room: '週六班', to: ['all'] });
  const boxes = []; for (const x of students) boxes.push((await list(x, `users/${x.uid}/inbox`)).length);
  const srcPlan = (await list(an, `users/${an.uid}/plans`)).map(rec).find(p => p.title === plan.title), sentD = (await list(bao, `users/${bao.uid}/inbox`)).map(x => JSON.parse(x.data.d)), full = sentD.filter(x => !x.src);
  check('E9b a plan the coach has saved is sent with which plan it is and a mark of what it says (so the web app can tell later that the student still has the old version); a plan given in full has neither', !!srcPlan && box.src === srcPlan.id && /^[0-9a-z]{8,}$/.test(box.sig || '') && sentD.length === 2 && full.length === 1 && !('sig' in full[0]), [srcPlan && srcPlan.id, box.src, box.sig, sentD.map(x => Object.keys(x))]);
  const bl = await run(A.access, 'get_logs', { who: '阿寶' }), nobody = await run(A.access, 'get_logs', { who: '不存在的人' }), noRoom = await run(A.access, 'assign_plan', { plan_name: plan.title, room: '週六班', to: ['路人'] });
  check('E10 a coach can assign to the whole class with a plan given in full, and read a student\'s records by name; an unknown person or someone who is not in the classroom is an error result', !asgAll.err && eq(boxes, [2, 1, 1, 1]) && !bl.err && nobody.err && noRoom.err, [asgAll.text, boxes, nobody.text, noRoom.text]);
  const B = await connect(bao);
  const bPlans = await run(B.access, 'list_plans', {}), bAnn = await run(B.access, 'get_logs', { who: '小安' }), bAsg = await run(B.access, 'assign_plan', { plan, room: '週六班', to: ['all'] });
  check('E11 the student has their own (empty) account, cannot read the coach in a classroom that is not open, and cannot assign', B.tok.status === 200 && !bPlans.err && !JSON.stringify(bPlans.data).includes(plan.title) && bAnn.err && bAsg.err, [bPlans.text && bPlans.text.slice(0, 120), bAnn.text, bAsg.text]);
  /* 教練幫學生記訓練（D48）：用教練的課表直接寫進阿寶的紀錄和動作庫，標 coach；list_people 列出可以指派、可以記的學生 */
  const myS = ppl.data && ppl.data.myStudents;
  const cl1 = await run(A.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-3), session: 1 }], room: '週六班', to: ['阿寶'] });
  const clLogs = (await list(bao, `users/${bao.uid}/logs`)).map(rec), clEx = (await list(bao, `users/${bao.uid}/exercises`)).map(rec), cLog = clLogs.find(l => l.coach);
  const cl2 = await run(A.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-3), session: 1 }], room: '週六班', to: ['阿寶'] }), nAfter = (await list(bao, `users/${bao.uid}/logs`)).length;
  const clGet = await run(B.access, 'get_logs', { days: 14 }), clHalf = await run(A.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-3), session: 1 }], room: '週六班' }),
    clStranger = await run(A.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-3), session: 1 }], room: '週六班', to: ['路人'] }), clStudent = await run(B.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-3), session: 1 }], room: '週六班', to: ['all'] });
  check('E11-0 list_people lists the students a coach can assign to and record for; add_past_workouts with room and to records the coach\'s plan straight into the student\'s records (marked with the coach, its exercises added to the student\'s library), once per day; the student reads it; half the arguments, someone not in the classroom, or a student trying it are error results',
    Array.isArray(myS) && myS.some(x => x.room === '週六班' && x.students.includes('阿寶')) && !cl1.err && cLog && cLog.date === day(-3) && cLog.status === 'done' && cLog.coach.uid === an.uid && cLog.coach.room === 'r1' && cLog.items.length > 0
    && cLog.items.every(it => clEx.some(e => e.id === it.exerciseId)) && clEx.every(e => e.coach && e.coach.uid === an.uid) && !cl2.err && nAfter === clLogs.length && JSON.stringify(cl2.data).includes('已經幫他記過')
    && !clGet.err && JSON.stringify(clGet.data).includes(day(-3)) && clHalf.err && clStranger.err && clStudent.err,
    [JSON.stringify(myS), cl1.text, cl2.text, clLogs.length, nAfter, clHalf.text, clStranger.text, clStudent.text]);
  /* 教練寫在學生紀錄上的筆記（D50）：add_exercise_note 帶 who（和第幾組），寫進學生的 cnotes、標教練的名字；get_notes 每一則都有 author；學生自己讀得到，別的學生寫不了 */
  await e.commitAs(bao, [{ set: `users/${bao.uid}/exercises/bx1`, data: { id: 'bx1', d: JSON.stringify({ id: 'bx1', name: '靠牆深蹲', bodyParts: ['腿'] }), _u: 1 } },
    { set: `users/${bao.uid}/notes/bn1`, data: { id: 'bn1', d: JSON.stringify({ id: 'bn1', exerciseId: 'bx1', date: day(-1), at: new Date(Date.now() - 86400000).toISOString(), text: '大腿很酸' }), _u: 1 } }]);
  const cn1 = await run(A.access, 'add_exercise_note', { who: '阿寶', exercise: '靠牆深蹲', text: '第二組膝蓋往內夾，下次放慢', date: day(-1), set: 2 });
  const cnDocs = await list(bao, `users/${bao.uid}/cnotes`), cnd = cnDocs[0] ? JSON.parse(cnDocs[0].data.d) : {};
  const cnA = await run(A.access, 'get_notes', { who: '阿寶' }), cnB = await run(B.access, 'get_notes', {});
  const cnSelfSet = await run(B.access, 'add_exercise_note', { exercise: '靠牆深蹲', text: 'x', set: 1 }), cnNo = await run(B.access, 'add_exercise_note', { who: '小安', exercise: '靠牆深蹲', text: 'x' }), cnNoEx = await run(A.access, 'add_exercise_note', { who: '阿寶', exercise: '沒有這個動作', text: 'x' });
  const authors = r => (r.data && r.data.notes || []).map(n => [n.author, n.written, n.set || null]);
  check('E11b a coach writes a note on a student\'s record (who, set): it goes to the student\'s coach notes signed with the coach\'s name; get_notes gives every note its author, for the coach and for the student; a set without who, a student writing on the coach, and an exercise not in the student\'s library are refused',
    !cn1.err && cn1.data.note.author === '小安' && cn1.data.note.set === 2 && cnDocs.length === 1 && cnDocs[0].data.from === an.uid && cnDocs[0].data.fromName === '小安' && cnDocs[0].data.room === 'r1' && cnd.exerciseId === 'bx1' && cnd.set === 2 && typeof cnDocs[0].data._s === 'number'
    && !cnA.err && eq(authors(cnA), [['小安', 'by the coach', 2], ['阿寶', 'in the app', null]]) && cnA.data.notes[0].mine === true
    && !cnB.err && eq(authors(cnB), [['小安', 'by the coach', 2], ['阿寶', 'in the app', null]])
    && cnSelfSet.err && cnNo.err && cnNoEx.err && (await list(bao, `users/${bao.uid}/cnotes`)).length === 1,
    [cn1.text, cnA.text && cnA.text.slice(0, 400), cnB.text && cnB.text.slice(0, 400), cnSelfSet.text, cnNo.text, cnNoEx.text]);
  /* 排課表之前要知道的事：阿寶自己說的存在阿寶的帳號裡（own/needs），自我檢查的結果是網頁存的（own/selfCheck）；教練（看得到阿寶的紀錄）也看不到這些 */
  const tdy = todayIn('Asia/Taipei'), needsPath = `users/${bao.uid}/own/needs`, rawRead = (who, op) => call('POST', '/api/read', { body: { ops: [op] }, cookie: who.cookie, origin: O });
  const nG0 = await run(B.access, 'get_guide', {});
  const nS1 = await run(B.access, 'save_plan_needs', { who: '78 歲，女性', goal: '腿有力一點', gear: '椅子、彈力帶', avoid: '不要跳' }), nD1 = await e.readAs(bao, { get: needsPath });
  check('E11-1 a person\'s first guide asks for everything, says to keep the answers with save_plan_needs and that the self-check is not done; save_plan_needs keeps the four answers in their own account, each with today\'s date (the site\'s day), stored like other records',
    !nG0.err && !nG0.text.includes('What this person has already said') && nG0.text.includes('keep what they said with save_plan_needs') && nG0.text.includes('## Their own pre-exercise self-check\n\nNot done yet.')
    && !nS1.err && nS1.text.startsWith('Saved in the person\'s own account (only they can read it): 運動的人、目標、手邊的器材、要避開的動作.') && !!nD1 && eq(Object.keys(nD1.data).sort(), ['_s', '_u', 'd', 'id']) && nD1.data.id === 'needs'
    && eq(JSON.parse(nD1.data.d), { v: 1, items: { who: { t: '78 歲，女性', at: tdy }, goal: { t: '腿有力一點', at: tdy }, gear: { t: '椅子、彈力帶', at: tdy }, avoid: { t: '不要跳', at: tdy } } }), [nG0.text.slice(0, 200), nS1.text, nD1 && nD1.data]);
  await e.commitAs(bao, [{ set: `users/${bao.uid}/own/selfCheck`, data: { id: 'selfCheck', d: JSON.stringify({ at: day(-3), kind: 'see' }), _u: Date.now(), _s: { $serverTime: true } } }]);
  const nG1 = await run(B.access, 'get_guide', {});
  check('E11-2 the next guide starts from what was kept (with its day) and from the self-check the page saved: not passed, so a doctor or physiotherapist first and a cautious plan',
    !nG1.err && ['- 運動的人（例如：78 歲，女性）：78 歲，女性（' + tdy + '）', `- 身體狀況、要注意的地方：運動前自我檢查 ${day(-3)} 不通過`, '- 目標：腿有力一點（' + tdy + '）', '- 手邊的器材：椅子、彈力帶（' + tdy + '）', '- 要避開的動作：不要跳（' + tdy + '）',
      `Done in the app on ${day(-3)} and not passed`, 'Before anything else, remind the person of that plainly'].every(t => nG1.text.includes(t)) && !nG1.text.includes('Not done yet'), nG1.text.slice(0, 3000));
  const peek = [await rawRead(an, { get: needsPath }), await rawRead(an, { get: `users/${bao.uid}/own/selfCheck` }), await rawRead(an, { list: `users/${bao.uid}/own` })], aboutBao = await run(A.access, 'get_guide', { who: '阿寶' }), baoLogs = await run(A.access, 'get_logs', { who: '阿寶' });
  check('E11-3 the coach, who can read the student\'s records, cannot read these (403), and the coach\'s guide about the student shows none of it: it says to ask, and not to keep it with save_plan_needs',
    peek.every(x => x.status === 403) && !baoLogs.err && !aboutBao.err && aboutBao.text.includes('## Planning for someone else') && !/腿有力一點|不要跳|不通過|pre-exercise self-check/.test(aboutBao.text), [peek.map(x => x.status), aboutBao.text.slice(0, 200)]);
  const nS2 = await run(B.access, 'save_plan_needs', { goal: '不容易跌倒', clear: ['avoid'] }), nD2 = JSON.parse((await e.readAs(bao, { get: needsPath })).data.d);
  const nBad = [await run(B.access, 'save_plan_needs', { health: '高血壓' }), await run(B.access, 'save_plan_needs', { clear: ['health'] }), await run(B.access, 'save_plan_needs', { goal: '字'.repeat(301) })], nD3 = JSON.parse((await e.readAs(bao, { get: needsPath })).data.d);
  check('E11-4 one answer changes and one is removed, the rest stay as they were; a health field, an unknown item or an answer over 300 characters is refused and changes nothing',
    !nS2.err && /Removed: 要避開的動作\./.test(nS2.text) && eq(Object.keys(nD2.items), ['who', 'goal', 'gear']) && nD2.items.goal.t === '不容易跌倒' && nD2.items.who.t === '78 歲，女性' && nBad.every(x => x.err && x.text.startsWith('Nothing was saved.')) && eq(nD3, nD2),
    [nS2.text, nD2, nBad.map(x => x.text)]);
  const nS3 = await run(B.access, 'save_plan_needs', { clear: ['all'] }), nD4 = await e.readAs(bao, { get: needsPath }), nG2 = await run(B.access, 'get_guide', {});
  check('E11-5 removing everything deletes the document; the guide then has only the self-check result',
    !nS3.err && nS3.text.startsWith('Saved: nothing is kept in the person\'s account any more (removed: 運動的人、目標、手邊的器材).') && nD4 === null
    && nG2.text.includes(`- 身體狀況、要注意的地方：運動前自我檢查 ${day(-3)} 不通過`) && !nG2.text.includes('- 運動的人（例如'), [nS3.text, nD4]);

  /* 課表以外的運動 */
  const today0 = todayIn('Asia/Taipei'), acts = async u => list(u, `users/${u.uid}/activities`);
  const told = await run(A.access, 'add_activities', { activities: [{ type: 'running', durationSec: 1800, distanceM: 5000, avgHr: 142, note: '河濱慢跑' }] });
  const a1 = await acts(an), t1 = a1[0] ? rec(a1[0]) : {};
  const toldAgain = await run(A.access, 'add_activities', { activities: [{ type: 'running', durationSec: 1800, distanceM: 5000, avgHr: 142, note: '河濱慢跑' }] }), a1b = await acts(an);
  check('E11b add_activities turns "ran 5 km in 30 minutes" into a record for today (the site\'s day), stored like every other record ({ id, d, _u, _s }) with only the fields that were given; saying the same thing again changes nothing',
    !told.err && told.data.ok && told.data.added === 1 && told.data.updated === 0 && eq(told.data.warnings, []) && a1.length === 1 && eq(Object.keys(a1[0].data).sort(), ['_s', '_u', 'd', 'id']) && a1[0].data.id === t1.id && /^act_[a-z0-9]+$/.test(t1.id) && typeof a1[0].data._s === 'number'
    && eq({ ...t1, id: 0, addedAt: 0 }, { id: 0, date: today0, type: 'running', title: '跑步', durationSec: 1800, distanceM: 5000, avgHr: 142, note: '河濱慢跑', source: 'manual', addedAt: 0 }) && !isNaN(Date.parse(t1.addedAt))
    && !toldAgain.err && toldAgain.data.added === 0 && toldAgain.data.unchanged === 1 && a1b.length === 1 && a1b[0].data._s === a1[0].data._s, [told.text, toldAgain.text, a1.map(x => x.data.d)]);
  const gSwim = { activityId: 91000000002, activityName: '泳池', startTimeLocal: day(-3) + ' 19:00:00', activityType: { typeKey: 'lap_swimming' }, distance: 1000, duration: 1500.4, poolLength: 2500, unitOfPoolLength: { factor: 100 }, activeLengths: 40, strokes: 812, averageSwolf: 38, averageHR: 128, steps: 0 };
  const mixed = await run(A.access, 'add_activities', { garmin: [gSwim], activities: [{ type: 'cycling', date: day(-1), durationSec: 3600, distanceM: 25000, steps: 100, source: 'strava', sourceId: '777' }] });
  const a2 = (await acts(an)).map(rec), sw = a2.find(x => x.type === 'swimming') || {}, cy = a2.find(x => x.type === 'cycling') || {};
  const renamed = await run(A.access, 'add_activities', { garmin: [{ ...gSwim, activityName: '晚上的泳池' }] }), a3 = (await acts(an)).map(rec);
  check('E11c a Garmin activity passed through as it is and one read off another app\'s screenshot go in together: each kind keeps its own figures (pool length in metres, lengths, strokes; no steps for a ride, which is reported as a warning), ids come from the source so sending the Garmin one again replaces it',
    !mixed.err && mixed.data.added === 2 && mixed.data.warnings.length === 1 && /steps/.test(mixed.data.warnings[0]) && a2.length === 3
    && eq({ ...sw, addedAt: 0 }, { id: 'garmin-91000000002', date: day(-3), startedAt: day(-3) + 'T19:00:00', type: 'swimming', sport: 'lap_swimming', title: '泳池', durationSec: 1500, distanceM: 1000, poolLengthM: 25, lengths: 40, strokes: 812, avgSwolf: 38, avgHr: 128, source: 'garmin', sourceId: '91000000002', addedAt: 0 })
    && eq({ ...cy, addedAt: 0 }, { id: 'strava-777', date: day(-1), type: 'cycling', title: '單車', durationSec: 3600, distanceM: 25000, source: 'strava', sourceId: '777', addedAt: 0 })
    && !renamed.err && renamed.data.added === 0 && renamed.data.updated === 1 && a3.length === 3 && a3.find(x => x.id === 'garmin-91000000002').title === '晚上的泳池' && a3.find(x => x.id === 'garmin-91000000002').addedAt === sw.addedAt,
    [mixed.text, renamed.text, a2]);
  const ga = await run(A.access, 'get_activities', {}), gaSwim = await run(A.access, 'get_activities', { type: 'swimming' }), gaOld = await run(A.access, 'get_activities', { until: day(-40) }), gaBadType = await run(A.access, 'get_activities', { type: 'flying' });
  const gdA = await run(A.access, 'get_day', {}), gsA = await run(A.access, 'get_summary', { weeks: 2 });
  check('E11d reading them back: oldest first with the weekday and the pace or speed worked out (never stored); one kind only; nothing in an older range; they also show in get_day for that day and in get_summary as a section of their own, leaving the workout figures as they were',
    !ga.err && ga.data.count === 3 && eq(ga.data.activities.map(x => x.type), ['swimming', 'cycling', 'running']) && ga.data.activities[0].paceSecPer100m === 150 && ga.data.activities[1].speedKmh === 25 && ga.data.activities[2].paceSecPerKm === 360 && /^週/.test(ga.data.activities[0].weekday)
    && a3.every(x => !('paceSecPerKm' in x) && !('speedKmh' in x) && !('paceSecPer100m' in x) && !('weekday' in x))
    && !gaSwim.err && gaSwim.data.count === 1 && !gaOld.err && gaOld.data.count === 0 && gaBadType.err
    && !gdA.err && gdA.data.activities.length === 1 && gdA.data.activities[0].type === 'running' && Array.isArray(gdA.data.logs)
    && !gsA.err && gsA.data.activities.count === 3 && gsA.data.activities.byType.running.distanceM === 5000 && gsA.data.activities.weeks.length === 2 && typeof gsA.data.daysTrained === 'number' && Array.isArray(gsA.data.exercises),
    [ga.text.slice(0, 300), gaBadType.text, gdA.text.slice(0, 200), gsA.text.slice(0, 200)]);
  const badAct = await run(A.access, 'add_activities', { activities: [{ type: 'walking', durationSec: 600 }, { type: 'running' }] }), future = await run(A.access, 'add_activities', { activities: [{ type: 'walking', date: day(1), durationSec: 600 }] }),
    dryAct = await run(A.access, 'add_activities', { activities: [{ type: 'walking', date: day(-6), durationSec: 600 }], dry_run: true });
  check('E11e when one item is wrong nothing is saved and the answer says which item and what; a day that has not come is refused; dry_run checks without saving',
    badAct.err && /第 2 筆/.test(badAct.text) && /durationSec/.test(badAct.text) && future.err && /還沒到/.test(future.text) && !dryAct.err && dryAct.data.dryRun === true && dryAct.data.added === 1 && (await acts(an)).length === 3, [badAct.text, future.text, dryAct.text]);
  const bAct = await run(B.access, 'add_activities', { activities: [{ type: 'walking', durationSec: 1500, distanceM: 2000 }] }), bSee = await run(B.access, 'get_activities', { who: '小安' }), cSee = await run(A.access, 'get_activities', { who: '阿寶' });
  const forged = await e.call('POST', '/api/commit', { body: { writes: [{ set: `users/${bao.uid}/activities/x1`, data: { id: 'x1', d: '{}', _u: 1 } }] }, cookie: an.cookie, origin: O });
  check('E11f a student records their own; the coach reads it by name; the student cannot read the coach\'s in a classroom that is not open; nobody writes into another person\'s activities',
    !bAct.err && bAct.data.added === 1 && (await acts(bao)).length === 1 && !cSee.err && cSee.data.count === 1 && cSee.data.activities[0].paceSecPerKm === 750 && bSee.err && forged.status === 403 && (await acts(bao)).length === 1 && (await acts(an)).length === 3,
    [bAct.text, cSee.text.slice(0, 200), bSee.text, forged.status]);
  const BM = await import(pathToFileURL(path.join(REPO, 'cli/lib/bests.mjs')).href);
  const logsOf = async u => (await list(u, `users/${u.uid}/logs`)).map(rec), anLogsB = await logsOf(an), baoLogsB = await logsOf(bao), exsOf = async u => (await list(u, `users/${u.uid}/exercises`)).map(rec), GR = (await import(pathToFileURL(path.join(REPO, 'cli/lib/exercise-names.mjs')).href)).bestGroupOf, wantSt = BM.bestsOf({ logs: anLogsB, groupOf: GR(await exsOf(an)) }).strength, wantBao = BM.bestsOf({ logs: baoLogsB, activities: (await acts(bao)).map(rec), groupOf: GR(await exsOf(bao)) });
  const nDocs = async u => (await Promise.all(['logs', 'activities', 'plans', 'kv', 'gone'].map(st => list(u, `users/${u.uid}/${st}`)))).map(x => x.length), docsB0 = [await nDocs(an), await nDocs(bao)];
  const gb = await run(A.access, 'get_bests', {}), gbSwim = await run(A.access, 'get_bests', { type: 'swimming' }), gbSt = await run(A.access, 'get_bests', { type: 'strength' }), gbBad = await run(A.access, 'get_bests', { type: 'flying' });
  const gbRow = (d, type, key) => ((((d || {}).activities || []).find(g => g.type === type) || { rows: [] }).rows.find(x => x.key === key) || null);
  check('E11g get_bests: per kind of activity the longest, the longest in time and the fastest, each with the date and the id of the activity that holds it (a 5 km run gives the 5 km best; no row where there is no figure); per exercise the best single set, pointing at a finished record; one kind only; an unknown kind is refused',
    !gb.err && gb.data.who.me === true && eq(gb.data.activities.map(g => [g.type, g.name, g.rows.map(x => x.key)]), [['running', '跑步', ['longestDistance', 'longestTime', 'fastest5k']], ['cycling', '單車', ['longestDistance', 'longestTime', 'fastestSpeed']], ['swimming', '游泳', ['longestDistance', 'longestTime', 'fastest100m']]])
    && eq(gbRow(gb.data, 'running', 'fastest5k'), { key: 'fastest5k', label: '5 公里最快', text: '30:00', value: 1800, date: t1.date, id: t1.id })
    && eq(gbRow(gb.data, 'running', 'longestDistance'), { key: 'longestDistance', label: '最長距離', text: '5 公里', value: 5000, date: t1.date, id: t1.id })
    && eq(gbRow(gb.data, 'cycling', 'fastestSpeed'), { key: 'fastestSpeed', label: '最快時速', text: '25 公里／小時', value: 25, date: day(-1), id: 'strava-777' })
    && eq(gbRow(gb.data, 'cycling', 'longestTime'), { key: 'longestTime', label: '最久', text: '1:00:00', value: 3600, date: day(-1), id: 'strava-777' })
    && eq(gbRow(gb.data, 'swimming', 'fastest100m'), { key: 'fastest100m', label: '每 100 公尺最快', text: '2:30', value: 150, date: day(-3), id: 'garmin-91000000002' })
    && wantSt.length >= 1 && eq(gb.data.strength, wantSt) && wantSt.every(x => anLogsB.some(l => l.id === x.logId && l.status === 'done' && l.date === x.date && l.items.some(it => it.exerciseId === x.exerciseId && !it.skipped)) && /(下|秒)$/.test(x.text))
    && !gbSwim.err && eq(gbSwim.data.activities.map(g => g.type), ['swimming']) && eq(gbSwim.data.strength, [])
    && !gbSt.err && eq(gbSt.data.activities, []) && eq(gbSt.data.strength, wantSt) && gbBad.err,
    [gb.text.slice(0, 600), gbSwim.text.slice(0, 120), gbSt.text.slice(0, 200), gbBad.text]);
  const cBest = await run(A.access, 'get_bests', { who: '阿寶' }), bOwn = await run(B.access, 'get_bests', {}), bBest = await run(B.access, 'get_bests', { who: '小安' }), docsB1 = [await nDocs(an), await nDocs(bao)];
  check('E11h the coach reads a student\'s bests by name (the same answer the student gets); the student cannot read the coach\'s in a classroom that is not open; reading bests writes nothing; a call costs what a summary costs — the activities, the records, the exercise library for the names that count as one exercise, and for one\'s own the custom bests (statements: ' + gb.n + ' for my own, ' + gbSwim.n + ' for one kind, ' + cBest.n + ' for a student)',
    !cBest.err && cBest.data.who.name === '阿寶' && !cBest.data.who.me && eq(cBest.data.activities, wantBao.activities) && eq(cBest.data.strength, wantBao.strength)
    && eq(gbRow(cBest.data, 'walking', 'longestDistance'), { key: 'longestDistance', label: '最長距離', text: '2 公里', value: 2000, date: gbRow(cBest.data, 'walking', 'longestTime').date, id: gbRow(cBest.data, 'walking', 'longestTime').id }) && gbRow(cBest.data, 'walking', 'longestTime').text === '25:00'
    && !bOwn.err && bOwn.data.who.me === true && eq([bOwn.data.activities, bOwn.data.strength], [cBest.data.activities, cBest.data.strength]) && bBest.err && eq(docsB0, docsB1)
    && gb.n <= 7 && gbSwim.n <= 4 && cBest.n <= 29 && gb.q <= 7 && cBest.q <= 29,
    [cBest.text.slice(0, 300), bBest.text, docsB0, docsB1, [gb.n, gb.q], [gbSwim.n, gbSwim.q], [cBest.n, cBest.q]]);
  /* Garmin 的重訓帶著每一組（exerciseSets）：連接器原樣收下，跟指令列工具一樣多記一筆沒有課表的訓練紀錄（資料是編的） */
  const gDay = day(-2), gT = (h, m) => `${gDay}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.0`;
  const gSets = [
    { setType: 'ACTIVE', startTime: gT(1, 0), duration: 30, repetitionCount: 12, weight: 10000, messageIndex: 0, exercises: [{ category: 'ROW', name: 'DUMBBELL_ROW', probability: 100 }] },
    { setType: 'REST', startTime: gT(1, 1), duration: 60, repetitionCount: null, weight: null, messageIndex: 1, exercises: [] },
    { setType: 'ACTIVE', startTime: gT(1, 2), duration: 30, repetitionCount: 10, weight: 12200, messageIndex: 2, exercises: [{ category: 'ROW', name: 'DUMBBELL_ROW', probability: 100 }] },
    { setType: 'ACTIVE', startTime: gT(1, 4), duration: 40, repetitionCount: 0, weight: null, messageIndex: 3, exercises: [{ category: 'UNKNOWN', name: 'UNKNOWN', probability: 70 }] },
  ];
  const gStr = { activityId: 95000000001, activityName: '啞鈴', startTimeLocal: gDay + ' 09:00:00', activityType: { typeKey: 'strength_training' }, duration: 300, averageHR: 101, calories: 40, exerciseSets: { activityId: 95000000001, exerciseSets: gSets } };
  const baoDocs0 = await nDocs(bao), gDry = await run(B.access, 'add_activities', { garmin: [gStr], dry_run: true }), baoDocs1 = await nDocs(bao);
  const gAdd = await run(B.access, 'add_activities', { garmin: [gStr] }), gAgain = await run(B.access, 'add_activities', { garmin: [gStr] });
  const bLogs = await logsOf(bao), gLogB = bLogs.find(l => l.id === 'log-garmin-95000000001') || { items: [] }, gActB = (await acts(bao)).map(rec).find(a => a.id === 'garmin-95000000001') || {};
  const gLogs = await run(B.access, 'get_logs', { since: gDay, until: gDay }), gDayR = await run(B.access, 'get_day', { date: gDay });
  const gOut = gLogs.data && gLogs.data.logs.find(l => l.id === 'log-garmin-95000000001');
  check('E11i a Garmin strength activity passed through with its exerciseSets also becomes a workout record without a plan, linked to the activity both ways (dry_run writes nothing; sending it again changes nothing); get_logs and get_day read it back with the unrecognised run marked',
    !gDry.err && gDry.data.dryRun === true && gDry.data.sets.items === 2 && eq(baoDocs0, baoDocs1)
    && !gAdd.err && gAdd.data.added === 1 && gAdd.data.logs.written === 1 && eq(gAdd.data.exercises.created.map(x => x.id), ['garmin-dumbbell-row'])
    && !gAgain.err && gAgain.data.unchanged === 1 && gAgain.data.logs.written === 0 && gAgain.data.logs.unchanged === 1 && bLogs.filter(l => l.sourceId === '95000000001').length === 1
    && gActB.logId === 'log-garmin-95000000001' && gLogB.planId === null && gLogB.activityId === 'garmin-95000000001' && gLogB.sessionTitle === 'Garmin'
    && eq(gLogB.items.map(i => [i.name, i.sets.map(x => [x.reps, x.durationSec, x.weightKg])]), [['啞鈴划船', [[12, null, 10], [10, null, 12]]], ['未辨識的動作 1', [[null, 40, 0]]]])
    && !gLogs.err && gOut && gOut.planId === null && gOut.items[1].unnamed === true && gOut.items[0].planned === null
    && !gDayR.err && gDayR.data.logs.some(l => l.id === 'log-garmin-95000000001') && gDayR.data.activities.some(a => a.logId === 'log-garmin-95000000001'),
    [gDry.text.slice(0, 300), gAdd.text.slice(0, 300), gAgain.text.slice(0, 200), gLogB.items.map(i => i.name)]);
  /* 隔天又一次：划船、深蹲、一段沒認出來的；本人在網頁上把沒認出來的那段也改成啞鈴划船（兩段中間隔著深蹲）。資料是編的 */
  const gDay2 = day(-1), gT2 = (h, m) => `${gDay2}T${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:00.0`;
  const gSA = (i, m, reps, g, category, name) => ({ setType: 'ACTIVE', startTime: gT2(1, m), duration: 30, repetitionCount: reps, weight: g, messageIndex: i, exercises: [{ category, name, probability: 100 }] });
  const gStr2 = { activityId: 95000000002, activityName: '啞鈴二', startTimeLocal: gDay2 + ' 09:00:00', activityType: { typeKey: 'strength_training' }, duration: 600, exerciseSets: [gSA(0, 0, 12, 10000, 'ROW', 'DUMBBELL_ROW'), gSA(1, 2, 10, 20000, 'SQUAT', null), gSA(2, 4, 10, 12000, 'UNKNOWN', 'UNKNOWN')] };
  const gAdd2 = await run(B.access, 'add_activities', { garmin: [gStr2] });
  const lg2 = (await logsOf(bao)).find(l => l.id === 'log-garmin-95000000002');
  if (lg2) { Object.assign(lg2.items[2], { exerciseId: 'garmin-dumbbell-row', name: '啞鈴划船', bodyParts: ['上背', '手臂'] }); delete lg2.items[2].unnamed;
    await e.commitAs(bao, [{ set: `users/${bao.uid}/logs/${lg2.id}`, data: { id: lg2.id, d: JSON.stringify(lg2), _u: Date.now(), _s: { $serverTime: true } } }]); }
  const gSum2 = await run(B.access, 'get_summary', { weeks: 2 }), gLogs2 = await run(B.access, 'get_logs', { since: gDay2, until: gDay2 }), gBest2 = await run(B.access, 'get_bests', { type: 'strength' });
  const row2 = gSum2.data && gSum2.data.exercises.find(x => x.exerciseId === 'garmin-dumbbell-row'), out2 = gLogs2.data && gLogs2.data.logs.find(l => l.id === 'log-garmin-95000000002');
  check('E11j two segments of one workout renamed to the same exercise (squats in between) both count for an AI too: get_summary counts the day once with both segments\' sets, get_logs keeps two items in their order, get_bests sees the heavier second segment',
    !gAdd2.err && gAdd2.data.logs.written === 1 && row2 && row2.times === 2 && row2.lastDate === gDay2 && row2.last === '2 組：12、10 下・10 / 12 公斤'
    && out2 && out2.items.length === 3 && out2.items[0].exerciseId === 'garmin-dumbbell-row' && out2.items[2].exerciseId === 'garmin-dumbbell-row' && out2.items[1].exerciseId !== 'garmin-dumbbell-row'
    && !gBest2.err && gBest2.data.strength.some(x => x.exerciseId === 'garmin-dumbbell-row' && x.value === 12),
    [gAdd2.text.slice(0, 200), row2, out2 && out2.items.map(i => i.exerciseId), gBest2.data && gBest2.data.strength.filter(x => x.exerciseId === 'garmin-dumbbell-row')]);
  /* 在網頁上刪掉那一筆活動之後，AI 特地再送一次：就是還要，回來了，「刪掉了」的記號也拿掉 */
  await e.commitAs(bao, [{ delete: `users/${bao.uid}/activities/garmin-95000000002` }, { set: `users/${bao.uid}/gone/activities_garmin-95000000002`, data: { st: 'activities', id: 'garmin-95000000002', _u: Date.now(), _s: { $serverTime: true } } }]);
  const goneB = (await list(bao, `users/${bao.uid}/gone`)).some(d => d.data && d.data.id === 'garmin-95000000002');
  const backG = await run(B.access, 'add_activities', { garmin: [{ ...gStr2, exerciseSets: undefined }] });
  const goneA = (await list(bao, `users/${bao.uid}/gone`)).some(d => d.data && d.data.id === 'garmin-95000000002'), backAct = (await acts(bao)).map(rec).find(a => a.id === 'garmin-95000000002');
  check('E11k an activity deleted in the app comes back when add_activities is called with it on purpose, and its "deleted" mark is removed',
    goneB && !backG.err && backG.data.added === 1 && backAct && backAct.title === '啞鈴二' && !goneA, [goneB, backG.text.slice(0, 200), goneA]);
  /* ---------- 第一句話就存課表（動作只寫名稱）、動作的其他名稱、兩個動作是同一個 ---------- */
  // 小婷：帳號是空的，連上之後什麼都沒問（沒有 initialize、沒有 get_guide、沒有 list_exercises），第一個呼叫就是 add_plan
  const EN = await import(pathToFileURL(path.join(REPO, 'cli/lib/exercise-names.mjs')).href);
  const T = await connect(ting), recsOf = async (u, st) => (await list(u, `users/${u.uid}/${st}`)).map(rec), rawOf = async (u, st) => (await list(u, `users/${u.uid}/${st}`)).map(d => [d.id, d.data.d, d.data._s]).sort();
  const idSit = EN.idFromName('坐到站', new Set()), idPlank = EN.idFromName('棒式', new Set()), idFlat = EN.idFromName('平板支撐', new Set());
  const first = await run(T.access, 'add_plan', { plan: { title: '第一句話就存的課表', exercises: [{ name: '坐到站', bodyParts: ['大腿前側'], cues: ['膝蓋對腳尖'] }, { name: 'Wall Push-up', bodyParts: ['胸部'] }],
    sessions: [{ title: '甲', items: [{ exerciseId: '坐到站', sets: 3, reps: 10 }, { exerciseId: 'Wall Push-up', sets: 2, reps: 8 }, { exerciseId: '棒式', sets: 2, durationSec: 20 }] }] }, schedule: [{ date: day(3), session: 1 }], done: [{ date: day(-2), session: 1 }] });
  const tEx1 = await recsOf(ting, 'exercises'), tPlans1 = await recsOf(ting, 'plans'), tLogs1 = await recsOf(ting, 'logs'), fd = first.data || {};
  check('E18 add_plan as the first and only call of a new connection, with the exercises given by name only: the plan is saved with its exercises, the day on the calendar and the day already done, and the answer opens with one plain line saying so (the JSON follows after an empty line); a name used in a session but defined nowhere becomes an exercise of its own, with a warning (statements: ' + first.n + ')',
    !first.err && new RegExp('^Saved: the plan "第一句話就存的課表" \\(week of \\d{4}-\\d\\d-\\d\\d\\) is now in the person\'s account\\. Sessions \\(1\\): 甲\\. On the calendar: ' + day(3) + ' 甲\\. Recorded as done: ' + day(-2) + ' 甲\\. It still leaves out \\(only a reminder; it was saved anyway\\): 做什麼: 沒有平衡動作; 多久練一次: 「甲」還沒排星期幾; 多費力: 3 個動作都沒寫用多重，或做完該有多累; 怎麼往上加: 沒寫什麼時候加、一次加多少\\. The app shows the person the same list\\. [^\\n]+\\n\\n\\{').test(first.text)
    && eq((fd.gaps || []).map(g => g.key), ['what', 'freq', 'load', 'prog'])
    && fd.ok === true && fd.saved === true && eq(fd.matched, []) && eq(fd.created, [{ id: idSit, name: '坐到站', key: EN.rowOfName('坐到站').key }, { id: 'wall-push-up', name: 'Wall Push-up', key: EN.rowOfName('wall push up').key }, { id: idPlank, name: '棒式', key: EN.rowOfName('plank').key }]) && eq(fd.similar, []) && fd.warnings.some(w => w.startsWith('「棒式」只有名稱'))
    && /^ex-[a-z0-9]{7}$/.test(idSit) && idSit !== idPlank && eq(tEx1.map(x => x.id).sort(), [idSit, idPlank, 'wall-push-up'].sort()) && eq(tEx1.find(x => x.id === idSit).cues, ['膝蓋對腳尖'])
    && tPlans1.length === 1 && eq(tPlans1[0].sessions[0].items.map(i => i.exerciseId), [idSit, 'wall-push-up', idPlank]) && tLogs1.length === 1 && tLogs1[0].date === day(-2) && tLogs1[0].status === 'done' && first.n < 50 && first.q <= 40,
    [first.text, tEx1.map(x => [x.id, x.name]), first.n, first.q]);
  const held = await run(T.access, 'add_plan', { plan: { title: '先問的', exercises: [{ name: '平板支撐', bodyParts: ['核心'] }], sessions: [{ title: '乙', items: [{ exerciseId: '平板支撐', sets: 3, durationSec: 40 }] }] } });
  const tExH = await recsOf(ting, 'exercises');
  check('E19a a new name that may be an exercise the person already has (棒式 and 平板支撐 are one row of the shared table) is not added on a guess: nothing is saved, and the answer (in Chinese: this account chose no language) lists the candidates with their keys and says to resend with the key, or with new',
    held.err && held.text.startsWith('Nothing was saved. ') && held.text.includes('「平板支撐」對不到動作庫裡的動作，可能是：「棒式」(id: ' + idPlank + ', key: ' + EN.rowOfName('plank').key + ')')
    && held.text.includes('就在 exercises 的定義寫上它的 key') && held.text.includes('"new": true') && tExH.length === 3 && !(await recsOf(ting, 'plans')).some(p => p.title === '先問的'), [held.text, tExH.length]);
  const second = await run(T.access, 'add_plan', { plan: { title: '第二份：名稱寫法不一樣', exercises: [{ id: 'sit-stand', name: '坐到站' }, { id: 'wp', name: 'wall push up' }, { name: '平板支撐', bodyParts: ['核心'], new: true }],
    sessions: [{ title: '乙', items: [{ exerciseId: 'sit-stand', sets: 2, reps: 8 }, { exerciseId: 'wp', sets: 2, reps: 6 }, { exerciseId: '平板支撐', sets: 3, durationSec: 40 }] }] }, done: [{ date: day(-1), session: 1 }] });
  const tEx2 = await recsOf(ting, 'exercises'), tPlan2 = (await recsOf(ting, 'plans')).find(p => p.title === '第二份：名稱寫法不一樣') || { sessions: [{ items: [] }] }, sd = second.data || {};
  check('E19 a second plan that names the same exercises differently (other ids, other spelling) reuses the ones already there instead of adding them twice, and says which were matched and which were created; a new name that is a common synonym of an existing exercise, confirmed as a different one (new), is created as written and only pointed out, in the first line too, for the person to decide (statements: ' + second.n + ')',
    !second.err && eq(sd.matched, [{ given: '坐到站', id: idSit, name: '坐到站', by: 'name' }, { given: 'wall push up', id: 'wall-push-up', name: 'Wall Push-up', by: 'name' }]) && eq(sd.created, [{ id: idFlat, name: '平板支撐', key: EN.ownKey('平板支撐') }]) && eq(sd.similar, [{ given: '平板支撐', id: idPlank, name: '棒式' }])
    && second.text.split('\n')[0].includes('Possibly the same exercise as one the person already has: 平板支撐 and 棒式. Ask the person; when they say it is the same, call set_exercise_names with same_as. It still leaves out (only a reminder; it was saved anyway): ')
    && tEx2.length === 4 && eq(tPlan2.sessions[0].items.map(i => i.exerciseId), [idSit, 'wall-push-up', idFlat]) && second.n < 50, [second.text, tEx2.map(x => [x.id, x.name]), second.n]);
  /* 耐力課（M8）：跑步用步驟寫，存得進去、讀得回來；補記做完的跑步不寫訓練紀錄（記成活動才算） */
  const RUN = { title: '跑步間歇', day: 'tue', sport: 'running', steps: [{ type: 'warmup', durationSec: 900 }, { repeat: 5, steps: [{ type: 'interval', durationSec: 300, target: { type: 'speed', value: 12.9 }, inclinePct: 2 }, { type: 'recovery', durationSec: 120 }] }, { type: 'cooldown', durationSec: 600 }] };
  const endu = await run(T.access, 'add_plan', { plan: { title: '耐力週', notes: '每週多跑 5 分鐘', sessions: [RUN] }, schedule: [{ date: day(1), session: 1 }], done: [{ date: day(-1), session: 1 }] });
  const eShow = await run(T.access, 'get_plan', { plan: '耐力週' }), eDay = await run(T.access, 'get_day', { date: day(1) }), eV1 = await run(T.access, 'get_plan', { plan: '耐力週', as_v1: true });
  const eSe = ((eShow.data || {}).sessions || [])[0] || {}, eLogs = (await recsOf(ting, 'logs')).filter(l => l.planTitle === '耐力週');
  check('E19e an endurance session (a run described in steps: warm-up, 5 × [5 min at 12.9 km/h on a 2% incline, 2 min recovery], cool-down) is saved with add_plan and read back by get_plan, get_day and as_v1; marking it done for a past day writes no workout record and says to record it as an activity instead',
    !endu.err && eq(endu.data.scheduled, [[day(1), '跑步間歇']]) && endu.data.recorded.length === 0 && endu.data.skippedDone.length === 1 && /耐力課/.test(endu.data.skippedDone[0][1]) && eLogs.length === 0
    && eSe.sport === 'running' && eSe.steps.length === 3 && eSe.steps[1].repeat === 5 && eq(eSe.steps[1].steps[0].target, { type: 'speed', min: 12.9, max: 12.9 }) && eq(eSe.items, [])
    && eDay.data && eDay.data.planned && eDay.data.planned.sport === 'running' && eDay.data.planned.steps.length === 3
    && eV1.data && eq(eV1.data.sessions[0].steps[1], { repeat: 5, steps: [{ type: 'interval', durationSec: 300, target: { type: 'speed', min: 12.9, max: 12.9 }, inclinePct: 2 }, { type: 'recovery', durationSec: 120 }] }),
    [endu.text, eShow.text.slice(0, 600), eDay.text.slice(0, 400), eLogs.length]);
  /* 這份課表還缺什麼（M15）：跟網頁編輯課表最上面那一塊同一份檢查；寫清楚的課表就不提；只是檢查（dry_run）也說；get_guide 先講會檢查什麼 */
  const fullPlan = { title: '寫清楚的課表', notes: '每個動作都能輕鬆做完，下一週多做 2 下。', exercises: [{ name: '坐到站', bodyParts: ['大腿前側'] }, { name: '扶椅單腳站', bodyParts: ['平衡'], new: true }],
    sessions: [{ title: '丙', day: 'mon', items: [{ exerciseId: '坐到站', sets: 2, reps: 10, note: '做完還能再做兩三下' }, { exerciseId: '扶椅單腳站', sets: 2, durationSec: 20, perSide: true }] },
      { title: '丁', day: 'thu', items: [{ exerciseId: '坐到站', sets: 2, reps: 10, weightKg: 1 }] }] };
  const gFull = await run(T.access, 'add_plan', { plan: fullPlan, dry_run: true }), gThin = await run(T.access, 'add_plan', { plan: { ...fullPlan, notes: '' }, dry_run: true }), gGuide = await run(T.access, 'get_guide', {});
  check('E19c add_plan checks what the plan still leaves out the way the app does (only a reminder): nothing to say for a plan that spells everything out, the missing items in the first line otherwise, also for dry_run; get_guide says beforehand what is checked',
    !gFull.err && eq(gFull.data.gaps, []) && !gFull.text.includes('It still leaves out')
    && !gThin.err && eq(gThin.data.gaps, [{ key: 'prog', label: '怎麼往上加', text: '沒寫什麼時候加、一次加多少' }]) && gThin.text.split('\n')[0].endsWith('Call add_plan again without dry_run to save it. It still leaves out (only a reminder; it can still be saved): 怎麼往上加: 沒寫什麼時候加、一次加多少. The app shows the person the same list. Go over these with the person, then call add_plan again with the same title and week to replace it.')
    && ['add_plan also checks the plan the way the app does and lists what it still leaves out', 'at least one strength and one balance exercise', 'at most 15 repetitions and at most 3 sets', 'strength on 2 to 3 different days a week', 'when and by how much to progress'].every(t => gGuide.text.includes(t)),
    [gFull.text.slice(0, 300), gThin.text.slice(0, 600)]);
  const stRows = d => (((d || {}).strength) || []).map(x => [x.exerciseId, x.name, x.date]).sort((x, y) => x[0].localeCompare(y[0])), keepT0 = [await rawOf(ting, 'logs'), await rawOf(ting, 'plans')];
  const tb0 = await run(T.access, 'get_bests', { type: 'strength' });
  const same = await run(T.access, 'set_exercise_names', { exercise: '平板支撐', same_as: '棒式' }), sameAgain = await run(T.access, 'set_exercise_names', { exercise: idFlat, same_as: idPlank });
  const flatDoc = (await recsOf(ting, 'exercises')).find(x => x.id === idFlat) || {};
  const tb1 = await run(T.access, 'get_bests', { type: 'strength' }), tl1 = await run(T.access, 'list_exercises', {}), tg1 = await run(T.access, 'get_logs', { days: 7 }), ts1 = await run(T.access, 'get_summary', {}), td1 = await run(T.access, 'get_day', { date: day(-1) }), tgd = await run(T.access, 'get_guide', {});
  const plankRow = (((tl1.data || {}).exercises) || []).find(x => x.id === idPlank) || {}, flatLog = ((((tg1.data || {}).logs) || []).find(l => l.date === day(-1)) || { items: [] }).items.find(i => i.loggedAs) || {}, sumPlank = (((ts1.data || {}).exercises) || []).filter(x => [idPlank, idFlat].includes(x.exerciseId));
  const keepT1 = [await rawOf(ting, 'logs'), await rawOf(ting, 'plans')];
  const note = await run(T.access, 'add_workout_note', { date: day(-1), exercise_notes: [{ exercise: '棒式', note: '撐得住' }] }), noted = ((await recsOf(ting, 'logs')).find(l => l.date === day(-1)) || { items: [] }).items.find(i => i.exerciseId === idFlat) || {};
  const rev = await run(T.access, 'set_exercise_names', { exercise: '棒式', same_as: '平板支撐' });
  const undo = await run(T.access, 'set_exercise_names', { exercise: '平板支撐', not_same: true }), tb2 = await run(T.access, 'get_bests', { type: 'strength' }), tl2 = await run(T.access, 'list_exercises', {});
  check('E20 set_exercise_names with same_as: the person says two entries of their library are one exercise. One record is marked and no plan or workout record is rewritten; from then on bests, records, the day, the summary, the library and the guide count them as the one it points to (the name it was logged under is kept as loggedAs), and a note can name the exercise either way; the reverse is refused; not_same puts it all back (statements: ' + same.n + ' to set, ' + tb1.n + ' for bests, ' + tl1.n + ' for the library)',
    eq(stRows(tb0.data).filter(x => [idPlank, idFlat].includes(x[0])), [[idPlank, '棒式', day(-2)], [idFlat, '平板支撐', day(-1)]].sort((x, y) => x[0].localeCompare(y[0])))
    && !same.err && same.text.startsWith('Saved: "平板支撐" counts as the same exercise as "棒式".\n\n{') && eq(same.data, { ok: true, changed: true, exercise: { id: idFlat, name: '平板支撐', sameAs: { id: idPlank, name: '棒式' } } }) && flatDoc.sameAs === idPlank
    && !sameAgain.err && sameAgain.data.changed === false && sameAgain.text.startsWith('Nothing changed: ')
    && eq(stRows(tb1.data).filter(x => [idPlank, idFlat].includes(x[0])), [[idPlank, '棒式', day(-1)]]) && tb1.data.strength.find(x => x.exerciseId === idPlank).value === 40
    && !tl1.err && tl1.data.count === 3 && eq(plankRow.same, [{ id: idFlat, name: '平板支撐' }]) && !tl1.data.exercises.some(x => x.id === idFlat)
    && flatLog.exerciseId === idPlank && flatLog.name === '棒式' && flatLog.loggedAs === '平板支撐' && sumPlank.length === 1 && sumPlank[0].exerciseId === idPlank && sumPlank[0].times === 2
    && !td1.err && td1.data.logs[0].items.some(i => i.exerciseId === idPlank && i.loggedAs === '平板支撐')
    && !tgd.err && tgd.text.includes('\n## 同一個動作的其他名稱\n') && tgd.text.includes(`\n- ${idPlank}｜棒式：平板支撐`) && eq(keepT0, keepT1)
    && !note.err && note.data.changed === true && noted.note === '撐得住' && noted.name === '平板支撐'
    && rev.err && /not_same/.test(rev.text)
    && !undo.err && undo.data.changed === true && undo.text.startsWith('Saved: "平板支撐" has no other names and counts on its own.') && eq(undo.data.similar, [{ id: idPlank, name: '棒式' }]) && eq(stRows(tb2.data), stRows(tb0.data)) && tl2.data.count === 4
    && same.n < 50 && tb1.n < 50 && tl1.n < 50,
    [stRows(tb0.data), same.text, stRows(tb1.data), plankRow, flatLog, sumPlank, tgd.text.slice(-300), note.text, rev.text, undo.text, [same.n, tb1.n, tl1.n]]);
  const tExB = await rawOf(ting, 'exercises');
  const al = await run(T.access, 'set_exercise_names', { exercise: '坐到站', add: ['椅子坐站', 'Sit to Stand'] }), sitDoc = (await recsOf(ting, 'exercises')).find(x => x.id === idSit) || {}, tExA = await rawOf(ting, 'exercises');
  const byAlias = await run(T.access, 'add_plan', { plan: { title: '用另一個名稱', exercises: [{ name: 'sit-to-stand' }], sessions: [{ title: '丙', items: [{ exerciseId: 'sit-to-stand', sets: 2, reps: 8 }, { exerciseId: '椅子坐站', sets: 1, reps: 5 }] }] }, dry_run: true });
  const taken = await run(T.access, 'set_exercise_names', { exercise: '坐到站', add: ['棒式'] }), unknown = await run(T.access, 'set_exercise_names', { exercise: '沒有這個動作', add: ['x'] }), nothing = await run(T.access, 'set_exercise_names', { exercise: '坐到站' });
  const coach = await run(A.access, 'set_exercise_names', { exercise: '坐到站', add: ['教練加的'] }), tExEnd = await rawOf(ting, 'exercises'), setTool = tl.j.result.tools.find(x => x.name === 'set_exercise_names') || { inputSchema: { properties: {} } };
  check('E21 set_exercise_names with add: the person records other names for one of their exercises — only that record changes, stamped with the server\'s time — and a later plan using one of them is matched to it (a dry run says so and says nothing was saved); a name that belongs to another exercise is refused with how to mark the two as the same, as are an unknown exercise and a call with nothing to do; the tool has no "who", so a coach changes only their own library (statements: ' + al.n + ')',
    !al.err && al.text.startsWith('Saved: "坐到站" also goes by 椅子坐站, Sit to Stand.\n\n{') && eq(al.data.exercise, { id: idSit, name: '坐到站', aliases: ['椅子坐站', 'Sit to Stand'] }) && eq(sitDoc.aliases, ['椅子坐站', 'Sit to Stand']) && eq(sitDoc.cues, ['膝蓋對腳尖'])
    && tExA.filter((x, i) => x[1] !== tExB[i][1]).length === 1 && tExA.find(x => x[0] === idSit)[2] > 0
    && !byAlias.err && byAlias.text.startsWith('Nothing was saved: this was only a check (dry_run), and the plan "用另一個名稱"') && eq(byAlias.data.matched, [{ given: 'sit-to-stand', id: idSit, name: '坐到站', by: 'alias' }, { given: '椅子坐站', id: idSit, name: '坐到站', by: 'alias' }]) && eq(byAlias.data.created, [])
    && taken.err && /same_as/.test(taken.text) && unknown.err && /找不到/.test(unknown.text) && nothing.err
    && coach.err && eq(tExEnd, tExA) && !('who' in setTool.inputSchema.properties) && setTool.annotations.readOnlyHint === false && al.n < 50,
    [al.text, byAlias.text, taken.text, unknown.text, nothing.text, coach.text, al.n]);
  const Z = await connect(out);
  const zPlans = Z.access ? await run(Z.access, 'list_plans', {}) : null, zAdd = Z.access ? await run(Z.access, 'add_plan', { plan }) : null, zPpl = Z.access ? await run(Z.access, 'list_people', {}) : null;
  const zOwn = await e.call('POST', '/api/read', { body: { ops: [{ list: `users/${out.uid}/plans` }] }, cookie: out.cookie, origin: O }), zOther = await e.call('POST', '/api/read', { body: { ops: [{ list: `users/${an.uid}/plans` }] }, cookie: out.cookie, origin: O });
  const zWho = Z.access ? await run(Z.access, 'list_plans', { who: '小安' }) : null;
  check('E12 someone who is not on the family list (only Google sign-in decides who gets in) connects like anyone else and uses their own account: an empty list of plans, add_plan saves into their own account, list_people shows only them; someone else\'s plans stay closed to them (the tool and the raw read both refuse)',
    Z.tok.status === 200 && !zPlans.err && zPlans.data.count === 0 && !zAdd.err && /now in the person's account/.test(zAdd.text) && !zPpl.err
    && zOwn.status === 200 && zOwn.j.results[0].length === 1 && zOther.status === 403 && zWho && zWho.err,
    [Z.tok.status, zPlans && zPlans.text.slice(0, 200), zAdd && zAdd.text.slice(0, 200), zPpl && zPpl.text.slice(0, 300), zOwn.status, zOther.status, zWho && zWho.text.slice(0, 200)]);
  /* 家人：路人邀請小安（email），小安接受（用掉邀請、兩邊一起寫）。之後透過連接器，家人跟教室裡看得到的人一樣：列得出來、讀得到；但不能指派課表（只有教練可以） */
  await e.commitAs(out, [{ set: `users/${out.uid}`, data: { name: out.name, email: out.email, photo: '', days: [], _s: { $serverTime: true } } }, { set: 'faminv/zf1', data: { from: out.uid, fromName: '路人', fromEmail: out.email, to: an.email, _s: { $serverTime: true } } }]);
  await e.commitAs(an, [{ delete: 'faminv/zf1' }, { set: `users/${an.uid}/fam/${out.uid}`, data: { inv: 'zf1', _s: { $serverTime: true } } }, { set: `users/${out.uid}/fam/${an.uid}`, data: { inv: 'zf1', _s: { $serverTime: true } } }]);
  const fPpl = await run(Z.access, 'list_people', {}), fWho = await run(Z.access, 'list_plans', { who: '小安' }), fAsg = await run(Z.access, 'assign_plan', { plan_name: plan.title, to: ['小安'] });
  const fBox = (await list(an, `users/${an.uid}/inbox`)).filter(d => d.data.from === out.uid), fStranger = await run(Z.access, 'assign_plan', { plan_name: plan.title, to: ['阿寶'] }), fCoachRoom = await run(Z.access, 'assign_plan', { plan_name: plan.title, room: '週六班', to: ['阿寶'] });
  await e.commitAs(an, [{ delete: `users/${an.uid}/fam/${out.uid}` }, { delete: `users/${out.uid}/fam/${an.uid}` }, ...fBox.map(d => ({ delete: d.path }))]);
  const fGone = await run(Z.access, 'list_plans', { who: '小安' }), fPpl2 = await run(Z.access, 'list_people', {});
  check('E12b family through the connector, like people seen through a classroom: list_people lists the family member (as family), who reads their plans; assign_plan to family (no room) is refused, since only a coach can assign, and nothing arrives; a classroom one does not coach is refused too; once removed, reading stops at once',
    !fPpl.err && eq(fPpl.data.family, ['小安']) && fPpl.data.people.some(p => p.name === '小安' && p.family === true) && !fWho.err && fWho.data.count > 0
    && fAsg.err && /room|家人不能指派課表|Family members cannot assign/.test(fAsg.text) && fBox.length === 0 && fStranger.err && fCoachRoom.err
    && fGone.err && !fPpl2.err && eq(fPpl2.data.family, []),
    [fPpl.text.slice(0, 300), fWho.text.slice(0, 120), fAsg.text.slice(0, 200), fBox.length, fStranger.text.slice(0, 160), fCoachRoom.text.slice(0, 160), fGone.text.slice(0, 120)]);
  const rf = await e.refresh(A);
  const again = rf.j && rf.j.access_token ? await run(rf.j.access_token, 'list_plans', {}) : null;
  check('E13 the long-term pass renews, comes back unchanged, and the new pass works', rf.status === 200 && rf.j.refresh_token === A.refresh && again && !again.err && JSON.stringify(again.data).includes(plan.title), [rf.status, rf.j && rf.j.error]);
  const tam = await rpc(A.access.slice(0, -2) + (A.access.slice(-2) === 'AA' ? 'BB' : 'AA'), { jsonrpc: '2.0', id: 1, method: 'tools/list' }), longAsShort = await rpc(A.refresh, { jsonrpc: '2.0', id: 1, method: 'tools/list' });
  check('E14 a tampered pass, or the long-term one used in place of the short one, is refused with 401', tam.status === 401 && longAsShort.status === 401, [tam.status, longAsShort.status]);
  const gl0 = (await e.grants(an)).j.grants, gid = gl0[0] && gl0[0].id;
  const delOk = await e.ungrant(an, gid), afterDel = await run(A.access, 'list_plans', {}), afterDel2 = await run(rf.j.access_token, 'add_plan', { plan: { ...plan, title: '不該存進去' } }), afterRef = await e.refresh(A);
  const plansAfter = (await list(an, `users/${an.uid}/plans`)).map(rec).map(p => p.title);
  check('E15 the person removes the connection in the page\'s settings: the app\'s passes stop at once (reads and writes alike), nothing more is written, and it cannot renew', gl0.length === 1 && gl0[0].app === 'Claude' && gl0[0].lastUsed > 0 && delOk.status === 200 && afterDel.status === 401 && afterDel2.status === 401 && afterRef.status === 400 && !plansAfter.includes('不該存進去') && (await e.grants(an)).j.grants.length === 0, [gl0.length, delOk.status, afterDel.status, afterDel2.status, afterRef.status]);
  const dn = await e.deny((await e.toCode(an)).req, an), dnU = dn.j && new URL(dn.j.redirect);
  check('E16 pressing "no": the app is told access was denied and gets no code', dn.status === 200 && dnU.searchParams.get('error') === 'access_denied' && !dnU.searchParams.has('code'), dn.text);
  const raws = [an, bao, out].map(x => x.cookie.split('=')[1]), leak = seen.filter(x => raws.some(v0 => x.includes(v0)));
  check(`E17 across the real answers so far nobody's page cookie appears`, leak.length === 0, leak.slice(0, 2));

  /* ---------- 每個工具用了幾次資料庫查詢（免費方案一個請求最多 50 次） ---------- */
  // 像真的在用的帳號：管理名單的人、一個四個學生的教室的教練、30 份課表、60 筆紀錄（都用 add_plan 自己寫進去）
  const C = await connect(an), SB = await connect(bao);
  const seedN = [];
  for (let i = 0; i < 29; i++) {
    const p = { title: `第 ${i + 1} 週課表`, weekOf: undefined, exercises: i < 3 ? [{ id: `seed-ex-${i}`, name: `測試動作 ${i}`, bodyParts: ['核心'] }] : [], sessions: [{ title: '甲', items: [{ exerciseId: i < 3 ? `seed-ex-${i}` : 'conn-chair-squat', sets: 3, reps: 10 }, { exerciseId: 'conn-wall-push', sets: 2, reps: 8 }] }, { title: '乙', items: [{ exerciseId: 'conn-chair-squat', sets: 2, durationSec: 30 }] }] };
    const x = await run(C.access, 'add_plan', { plan: p, done: [{ date: day(-12 - 2 * i), session: 1 }, { date: day(-13 - 2 * i), session: 2 }] });
    if (x.err) throw new Error('seed add_plan: ' + x.text);
    seedN.push(x.n);
  }
  await run(SB.access, 'add_plan', { plan: { ...plan, title: '阿寶的課表' }, done: [{ date: day(-1), session: 1 }] });
  const nPlans = (await list(an, `users/${an.uid}/plans`)).length, nLogs = (await list(an, `users/${an.uid}/logs`)).length, room = (await e.readAs(an, { get: 'rooms/r1' })).data;
  const newPlan = { title: '量查詢次數用的課表', exercises: [{ id: 'count-a', name: '量測動作甲', bodyParts: ['核心'] }, { id: 'count-b', name: '量測動作乙', bodyParts: ['胸部'] }], sessions: [{ title: '甲', items: [{ exerciseId: 'count-a', sets: 3, reps: 10 }, { exerciseId: 'count-b', sets: 2, reps: 8 }] }, { title: '乙', items: [{ exerciseId: 'conn-chair-squat', sets: 2, durationSec: 30 }] }] };
  const byName = { title: '量查詢次數：動作只寫名稱', exercises: [{ name: '量測動作甲' }, { id: 'any-id', name: '椅子深蹲（測試）' }, { name: '全新的動作', bodyParts: ['核心'] }], sessions: [{ title: '甲', items: [{ exerciseId: '量測動作甲', sets: 3, reps: 10 }, { exerciseId: 'any-id', sets: 2, reps: 8 }, { exerciseId: '全新的動作', sets: 2, reps: 8 }, { exerciseId: '量測動作乙', sets: 1, reps: 5 }] }] };
  const cases = [
    ['initialize', null, null], ['tools/list', null, null],
    ['get_guide', {}], ['get_guide', { who: '阿寶', days: 30 }], ['list_people', {}], ['list_exercises', {}], ['list_exercises', { who: '阿寶' }], ['list_plans', {}], ['list_plans', { who: '阿寶' }],
    ['get_plan', { plan: '第 7 週課表' }], ['get_plan', { plan: '第 7 週課表', as_v1: true }], ['get_plan', { plan: '阿寶的課表', who: '阿寶' }], ['get_logs', {}], ['get_logs', { all: true }], ['get_logs', { who: '阿寶', days: 60 }], ['get_summary', {}], ['get_summary', { who: '阿寶', weeks: 12 }], ['get_day', {}], ['get_day', { date: day(-3) }], ['get_day', { who: '阿寶', date: day(-1) }],
    ['get_activities', {}], ['get_activities', { who: '阿寶', all: true }], ['get_bests', {}], ['get_bests', { who: '阿寶' }], ['get_bests', { type: 'running' }],
    ['add_plan', { plan: newPlan, dry_run: true }], ['add_plan', { plan: newPlan, schedule: [{ date: day(2), session: 1 }, { date: day(5), session: 2 }], done: [{ date: day(-3), session: 1 }, { date: day(-4), session: 2 }] }],
    ['add_plan', { plan: { ...newPlan, notes: '改過一次' } }], ['add_past_workouts', { plan: '第 3 週課表', done: [{ date: day(-80), session: 1 }, { date: day(-81), session: 2 }, { date: day(-82), session: 1 }] }],
    ['add_workout_records', { records: Array.from({ length: 60 }, (_, i) => ({ date: day(-100 - i), title: '第 ' + i + ' 次', items: [{ exercise: '量測動作甲', sets: [{ reps: 10, weightKg: 20 + i }, { reps: 8, weightKg: 20 + i }] }, { exercise: '匯入量測 ' + (i % 10), new: true, sets: [{ durationSec: 30 }] }] })) }],
    ['add_workout_note', { date: day(-3), note: '今天精神不錯', exercise_notes: [{ exercise: newPlan.sessions[0].items[0].exerciseId, note: '最後一組很吃力' }] }],
    ['add_activities', { activities: [{ type: 'running', durationSec: 1800, distanceM: 5000 }] }],
    ['add_activities', { garmin: Array.from({ length: 100 }, (_, i) => ({ activityId: 92000000000 + i, activityName: '第 ' + i + ' 次', startTimeLocal: day(-1 - (i % 60)) + ' 06:00:00', activityType: { typeKey: i % 2 ? 'running' : 'cycling' }, distance: 5000 + i, duration: 1800 + i, averageHR: 140 })) }],
    ['assign_plan', { plan_name: '第 5 週課表', room: '週六班', to: ['阿寶'], schedule: [{ date: day(6), session: 1 }] }], ['assign_plan', { plan: newPlan, room: '週六班', to: ['all'], schedule: [{ date: day(7), session: 1 }, { date: day(9), session: 2 }] }],
    ['add_plan', { plan: byName, schedule: [{ date: day(10), session: 1 }], done: [{ date: day(-6), session: 1 }] }], ['assign_plan', { plan: { ...byName, title: '只寫名稱、派給全班' }, room: '週六班', to: ['all'], schedule: [{ date: day(11), session: 1 }] }],
    ['set_exercise_names', { exercise: '量測動作甲', add: ['量測甲', 'Count A'] }], ['set_exercise_names', { exercise: 'count-b', same_as: '量測甲' }], ['get_bests', {}], ['get_summary', {}], ['list_exercises', {}], ['get_guide', {}], ['get_day', { date: day(-3) }], ['set_exercise_names', { exercise: 'count-b', not_same: true }],
  ];
  const rows = [];
  const short = args => JSON.stringify(args).replace(/"plan":\{.*?\}\]\}\]\}/, '"plan":{…}').slice(0, 74);
  for (const [name, args] of cases) {
    if (args === null) { const x = await rpc(C.access, name === 'initialize' ? { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } } : { jsonrpc: '2.0', id: 1, method: name }); rows.push([name, '', x.n, x.q, x.status === 200 ? 'ok' : 'HTTP ' + x.status]); continue; }
    const x = await run(C.access, name, args);
    rows.push([name, short(args), x.n, x.q, x.err ? 'ERROR ' + x.text.slice(0, 80) : 'ok']);
  }
  // 最貴的情況：剛連上（還要記一次「上次使用」），第一句話就是把一份新課表派給全班，
  // 而且這個帳號還沒有「我透過哪個教室看他」的字條（教室的人有變動之後的第一次就是這樣）——字條會順手寫進去
  const sees = await list(an, `users/${an.uid}/sees`);
  await e.commitAs(an, sees.map(d => ({ delete: d.path })));
  const C2 = await connect(an), coldPlan = { ...newPlan, title: '剛連上就派的課表' };
  const cold = await run(C2.access, 'assign_plan', { plan: coldPlan, room: '週六班', to: ['all'], schedule: [{ date: day(8), session: 1 }] });
  const seesBack = (await list(an, `users/${an.uid}/sees`)).length;
  rows.push(['assign_plan', '（剛連上的第一句、字條還沒寫）' + short({ plan: coldPlan, to: ['all'] }).slice(0, 40), cold.n, cold.q, cold.err ? 'ERROR ' + cold.text.slice(0, 80) : 'ok']);
  const flow = await connect(mei);   // 登記、/authorize、允許、/token 各用幾次
  const reg2 = await e.register([CLAUDE]), ref2 = await e.refresh(flow), gr2 = await e.grants(mei);
  const others = [['POST /register', reg2], ['GET /authorize', flow.a], ['POST /api/connect/allow', flow.al], ['POST /token (code)', flow.tok], ['POST /token (refresh)', ref2], ['GET /api/grants', gr2]].map(([name, x]) => [name, x.n, x.q]);
  console.log(`\n資料庫查詢次數（帳號：管理名單的人＋教室「${room.name}」的教練，${room.members.length} 個學生，${nPlans} 份課表，${nLogs} 筆紀錄；每一列都含驗證通行證的 1 次）`);
  console.log('  句數＝batch 裡每一句都算；趟數＝一次 batch 算一趟（Cloudflare 免費方案「一個請求最多 50 次查詢」照趟數算）');
  console.log('  句數 趟數');
  for (const [name, args, n, q, st] of rows) console.log(`  ${String(n).padStart(4)} ${String(q).padStart(4)}  ${name.padEnd(18)} ${args.padEnd(76)} ${st}`);
  for (const [name, n, q] of others) console.log(`  ${String(n).padStart(4)} ${String(q).padStart(4)}  ${name}`);
  console.log(`  （鋪資料時 add_plan 連續 29 次：句數最少 ${Math.min(...seedN)}、最多 ${Math.max(...seedN)}）\n`);
  const worst = Math.max(...rows.map(r => r[2]), ...others.map(o => o[1]), ...seedN), worstQ = Math.max(...rows.map(r => r[3]), ...others.map(o => o[2]));
  const sound = nPlans >= 30 && nLogs >= 60 && room.members.length === 4 && sees.length === 4 && seesBack === 4 && rows.every(r => r[4] === 'ok' && r[2] >= 1);
  check(`S1 with a realistic account (owner and coach of a classroom of 4, ${nPlans} plans, ${nLogs} records) every tool call stays under 50 database statements even when each statement of a batch is counted separately: worst is ${worst}`,
    sound && worst < 50, rows.filter(r => r[4] !== 'ok' || r[2] >= 50).map(r => [r[0], r[1], r[2], r[4]]));
  check(`S1b the same calls counted the way the platform counts them (a batch is one query; the free plan allows 50 per request): worst is ${worstQ}, and none of the measured calls failed`,
    sound && worstQ <= 40, rows.filter(r => r[4] !== 'ok' || r[3] > 40).map(r => [r[0], r[1], r[3], r[4]]));
  check('S2 the sign-in steps are cheap: registering and /authorize cost no query once the signing key is in memory, "allow" three, exchanging a code five, renewing three, the list of connections two (one of each is the sign-in check of the page itself)', eq(others.map(o => o[1]), [0, 0, 3, 5, 3, 2]), others);
  await E.close();
}

module.exports = { client, pkce, day, eq, form, CLAUDE, wa, infoOk, iconsServed };   // test/server/workerd.js 也用這些
if (require.main === module) (async () => {
  const D = await import(pathToFileURL(path.join(__dirname, 'connect-dev.mjs')).href);
  try {
    if (!process.argv.includes('--e2e-only')) await unit(D);
    if (!process.argv.includes('--unit-only')) await e2e(D);
  } catch (err) { fail++; console.log('FAIL the run stopped: ' + (err && err.stack || err)); }
  console.log(`\n${pass} passed, ${fail} failed`);
  fs.rmSync(WORK, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})();

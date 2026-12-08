// 運動筆記的遠端 connector：讓 AI 應用程式（Claude、ChatGPT、Gemini…）用「本人的帳號」讀寫運動筆記。
// 一支程式同時是 OAuth 的授權伺服器和 MCP 伺服器，只用各平台都有的 fetch／WebCrypto，自己不存任何資料：
//   1. AI 應用程式來登記（/register）、帶使用者到 /authorize
//   2. 這裡把使用者送到運動筆記網頁的「#/connect」，本人在那裡按「允許」
//   3. 網頁把本人的登入憑證送回 /callback；這裡確認憑證是真的，換成一張兩分鐘內有效的授權碼交給 AI 應用程式
//   4. AI 應用程式拿授權碼到 /token 換通行證，之後帶著通行證呼叫 /mcp 上的工具
// 憑證和通行證都用 SECRET 加密後交給 AI 應用程式保管（見 seal.mjs）；雲端的存取規則照舊把關。
import { seal, unseal, sha256u, jwtClaims } from './seal.mjs';
import { toolList, callTool } from './tools.mjs';

export const VERSION = '0.1.0';
export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26'];
const SCOPE = 'home-gym';
/* 可以把人送回去的地方：各家 AI 應用程式自己的網域，和這台電腦上的工具（127.0.0.1）。要加別的用 REDIRECTS */
export const REDIRECTS = [
  'https://claude.ai', 'https://claude.com', 'https://chatgpt.com',
  'https://oauth-redirect.googleusercontent.com', 'https://oauth-redirect-sandbox.googleusercontent.com', 'https://oauth-redirect-test.googleusercontent.com',
  'http://127.0.0.1', 'http://127.0.0.1:*', 'http://localhost', 'http://localhost:*', 'http://[::1]', 'http://[::1]:*',
];
const INSTRUCTIONS = 'Home Gym (運動筆記) keeps a person\'s workout plans and workout records. To turn free-form workout notes into a structured plan, call get_guide first so that exercises already in the library keep their ids, then call add_plan. In add_plan, put days already completed in done and days still to come in schedule. Write titles, exercise names and notes in the user\'s language.';

const LOOP = /^(127\.0\.0\.1|localhost|\[::1\])$/;
const enc = encodeURIComponent;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max = 60) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
const NO_STORE = { 'cache-control': 'no-store', pragma: 'no-cache' };
const json = (status, body, headers) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', ...(headers || {}) } });
const oauthErr = (status, error, description) => json(status, { error, ...(description ? { error_description: description } : {}) }, NO_STORE);
const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });
const page = (status, title, text, more = '') => new Response(
  `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>運動筆記 connector</title>`
  + `<style>body{margin:0;font:1.15rem/1.7 system-ui,-apple-system,"PingFang TC","Noto Sans TC",sans-serif;background:#f2f2ee;color:#1d2420}main{max-width:34rem;margin:18vh auto 0;padding:1.6rem 1.8rem;background:#fff;border-radius:1rem;border:1px solid #dcdcd4}h1{font-size:1.4rem;margin:0 0 .6rem}p{margin:.4rem 0}code{display:block;margin-top:.8rem;padding:.7rem .9rem;background:#f2f2ee;border-radius:.6rem;word-break:break-all;font-size:1rem}</style></head>`
  + `<body><main><h1>${esc(title)}</h1>${text ? `<p>${esc(text)}</p>` : ''}${more}</main></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } });

/* ---------- 可以送回去的位址 ---------- */
export function redirectUrl(text) {
  const t = String(text == null ? '' : text);
  if (!t || t.length > 400 || t.includes('#')) return null;
  try { const u = new URL(t); return u.username || u.password ? null : u; } catch (e) { return null; }
}
/** pattern 沒有路徑＝這個網域底下都可以；* 在網域那一段不會跨過 / ? # @ */
export function patternOk(pattern, u) {
  const m = /^([a-z][a-z0-9+.-]*:\/\/)([^/]*)(\/.*)?$/i.exec(String(pattern).trim());
  if (!m) return false;
  const q = s => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&');
  const host = q(m[2]).replace(/\*/g, '[^/?#@]*'), path = m[3] == null ? '(/.*)?' : q(m[3]).replace(/\*/g, '.*');
  return new RegExp('^' + q(m[1]) + host + path + '$', 'i').test(u.protocol + '//' + u.host + u.pathname);
}
const redirectAllowed = (ctx, text) => { const u = redirectUrl(text); return !!u && [...REDIRECTS, ...ctx.extra].some(p => patternOk(p, u)); };
/** 登記的位址和這次給的是不是同一個。這台電腦上的工具每次開的埠不一樣，所以 127.0.0.1 不比埠 */
function sameRedirect(registered, given) {
  if (registered === given) return true;
  const a = redirectUrl(registered), b = redirectUrl(given);
  return !!a && !!b && LOOP.test(a.hostname) && a.protocol === b.protocol && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}
function redirectTo(to, params, status = 302) {
  const u = new URL(to);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  return new Response(null, { status, headers: { location: u.href, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
}

/** 這個時區的今天（YYYY-MM-DD）。雲端主機的時鐘是 UTC，課表的「今天」要照使用者所在的地方算 */
export function todayIn(tz, ms) {
  const fmt = zone => Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(ms)).map(x => [x.type, x.value]));
  let p; try { p = fmt(tz); } catch (e) { p = fmt('Asia/Taipei'); }
  return `${p.year}-${p.month}-${p.day}`;
}

async function formOf(request) { return new URLSearchParams((await request.text()).slice(0, 200000)); }
async function bodyOf(request) {
  const text = (await request.text()).slice(0, 200000);
  if (/json/i.test(request.headers.get('content-type') || '')) {
    let o = null; try { o = JSON.parse(text); } catch (e) { /* 當成沒有內容 */ }
    return { get: k => (o && o[k] != null ? String(o[k]) : null) };
  }
  return new URLSearchParams(text);
}

/**
 * actions：cli/lib/actions.mjs（讀寫運動筆記的動作）
 * makeSession / exchangeRefresh / parseConfigJs：cli/lib/firestore.mjs
 * fetch、now：測試時可以換掉
 */
export function createApp({ actions, makeSession, exchangeRefresh, parseConfigJs, fetch: fetchFn, now = () => Date.now() }) {
  const configs = new Map();   // 網站 → 它的 Firebase 設定（只在記憶體裡）

  function context(request, env) {
    const url = new URL(request.url);
    let site = null, local = false;
    try { const s = new URL(String(env.SITE || '')); local = LOOP.test(s.hostname); if (s.protocol === 'https:' || (local && s.protocol === 'http:')) site = s.origin; } catch (e) { /* 沒設定 */ }
    const secret = String(env.SECRET || '');
    return {
      url, origin: url.origin, site, secret, env, ok: !!site && secret.length >= 32,
      emuAuth: local && env.EMU_AUTH ? String(env.EMU_AUTH) : undefined, emuFs: local && env.EMU_FS ? String(env.EMU_FS) : undefined,
      tz: String(env.TIMEZONE || 'Asia/Taipei'), extra: String(env.REDIRECTS || '').split(',').map(s => s.trim()).filter(Boolean),
    };
  }
  /* 網站的 Firebase 設定：FB_CONFIG 有給就用，不然讀網站上的「雲端設定.js」 */
  function configOf(ctx) {
    if (ctx.env.FB_CONFIG) {
      let c = ctx.env.FB_CONFIG;
      if (typeof c === 'string') { try { c = JSON.parse(c); } catch (e) { c = null; } }
      if (!c || !c.apiKey || !c.projectId) throw Object.assign(new Error('FB_CONFIG 的內容不對'), { code: 'config' });
      return Promise.resolve({ apiKey: String(c.apiKey), projectId: String(c.projectId) });
    }
    if (!configs.has(ctx.site)) {
      const p = (async () => {
        const res = await (fetchFn || fetch)(`${ctx.site}/${enc('雲端設定.js')}`, { headers: { accept: '*/*' } });
        if (!res.ok) throw Object.assign(new Error(`讀不到網站的設定（HTTP ${res.status}）`), { code: 'config' });
        const c = parseConfigJs(await res.text());
        if (!c || !c.apiKey || !c.projectId) throw Object.assign(new Error('網站的設定裡沒有 apiKey／projectId'), { code: 'config' });
        return { apiKey: String(c.apiKey), projectId: String(c.projectId) };
      })();
      configs.set(ctx.site, p);
      p.catch(() => configs.delete(ctx.site));   // 這次沒讀到，下次再試
    }
    return configs.get(ctx.site);
  }
  /* 用本人的 Firebase 憑證換一張短期的通行證（順便證明憑證是真的） */
  const refresh = async (ctx, rt) => exchangeRefresh({ site: ctx.site, config: await configOf(ctx), refreshToken: rt, emuAuth: ctx.emuAuth });
  const resourceOk = (ctx, v) => { const r = String(v || '').replace(/\/+$/, ''); return r === ctx.origin || r === ctx.origin + '/mcp'; };

  /* ---------- 給 AI 應用程式看的說明文件 ---------- */
  const resourceMeta = ctx => json(200, { resource: ctx.origin + '/mcp', authorization_servers: [ctx.origin], bearer_methods_supported: ['header'], scopes_supported: [SCOPE], resource_name: '運動筆記' }, { 'cache-control': 'public, max-age=3600' });
  const serverMeta = ctx => json(200, {
    issuer: ctx.origin, authorization_endpoint: ctx.origin + '/authorize', token_endpoint: ctx.origin + '/token', registration_endpoint: ctx.origin + '/register',
    response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE],
    authorization_response_iss_parameter_supported: true,
  }, { 'cache-control': 'public, max-age=3600' });

  /* ---------- /register：AI 應用程式來登記自己（不存檔：登記的內容封進 client_id 交還給它） ---------- */
  async function register(ctx, request) {
    let body = null; try { body = JSON.parse((await request.text()).slice(0, 50000)); } catch (e) { /* 下面一起擋 */ }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return oauthErr(400, 'invalid_client_metadata', 'The body must be a JSON object.');
    const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
    if (!uris.length || uris.length > 10) return oauthErr(400, 'invalid_redirect_uri', 'redirect_uris is required (1 to 10 entries).');
    const refused = uris.find(u => !redirectAllowed(ctx, u));
    if (refused != null) return oauthErr(400, 'invalid_redirect_uri', `This redirect URI is not on the connector's allow-list: ${clean(refused, 200)}`);
    const name = clean(body.client_name) || new URL(uris[0]).host;
    const client_id = await seal(ctx.secret, 'client', { r: uris, n: name });
    return json(201, {
      client_id, client_id_issued_at: Math.floor(now() / 1000), client_name: name, redirect_uris: uris,
      token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE,
    }, NO_STORE);
  }

  /* ---------- /authorize：檢查請求，把人送到運動筆記網頁去按「允許」 ---------- */
  async function authorize(ctx, request) {
    const q = request.method === 'POST' ? await formOf(request) : ctx.url.searchParams;
    const cid = q.get('client_id') || '', c = await unseal(ctx.secret, 'client', cid, now());
    if (c.error || !Array.isArray(c.data.r)) return page(400, '不認得這個應用程式', '請回到 AI 應用程式，把這個 connector 移除之後重新加入一次。');
    const client = c.data;
    const ru = q.get('redirect_uri') || (client.r.length === 1 ? client.r[0] : '');
    if (!ru || !client.r.some(r => sameRedirect(r, ru)) || !redirectAllowed(ctx, ru)) return page(400, '回傳的位址對不上', '這個連結不是從登記過的應用程式來的，所以沒有繼續。');
    const state = q.get('state');
    const back = (error, description) => redirectTo(ru, { error, error_description: description, state, iss: ctx.origin });
    if (q.get('response_type') !== 'code') return back('unsupported_response_type', 'Only response_type=code is supported.');
    const cc = q.get('code_challenge') || '';
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(cc) || q.get('code_challenge_method') !== 'S256') return back('invalid_request', 'PKCE is required: send code_challenge with code_challenge_method=S256.');
    if (q.get('resource') != null && !resourceOk(ctx, q.get('resource'))) return back('invalid_target', 'The resource parameter does not name this server.');
    if (state != null && state.length > 2000) return back('invalid_request', 'state is too long.');
    const req = await seal(ctx.secret, 'request', { ch: await sha256u(cid), ru, st: state == null ? undefined : state, cc }, 600, now());
    const to = `${ctx.site}/#/connect?to=${enc(ctx.origin)}&req=${enc(req)}&app=${enc(clean(client.n))}&host=${enc(new URL(ru).host)}`;
    return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  }

  /* ---------- /callback：運動筆記網頁把結果送回來（允許＝POST 帶憑證；不要＝GET 帶 error） ---------- */
  const reqGone = why => why === 'expired'
    ? page(400, '這次連接等太久了', '請回到 AI 應用程式，重新連接一次（十分鐘內要按完「允許」）。')
    : page(400, '這個連結不完整', '請回到 AI 應用程式，重新連接一次。');
  async function callback(ctx, request) {
    const post = request.method === 'POST';
    if (post && (request.headers.get('origin') || '') !== ctx.site) return page(403, '來源不對', '只有從運動筆記的網頁按「允許」才算數。');
    const f = post ? await formOf(request) : ctx.url.searchParams;
    const r = await unseal(ctx.secret, 'request', f.get('req') || '', now());
    if (r.error) return reqGone(r.error);
    const { ch, ru, st, cc } = r.data;
    if (f.get('error')) return redirectTo(ru, { error: 'access_denied', error_description: 'The person declined.', state: st, iss: ctx.origin });
    if (!post) return reqGone('invalid');
    const rt = f.get('rt') || '', uid = f.get('uid') || '';
    if (!rt || !uid) return reqGone('invalid');
    let t;
    try { t = await refresh(ctx, rt); }
    catch (e) { return page(e && e.code === 'not-signed-in' ? 400 : 502, '沒辦法確認登入', '請回到運動筆記重新登入，再從 AI 應用程式連接一次。'); }
    if (!t || !t.idToken || t.uid !== uid) return page(400, '登入資料對不上', '請回到 AI 應用程式，重新連接一次。');
    const claims = jwtClaims(t.idToken);
    const code = await seal(ctx.secret, 'code', { rt: t.refreshToken || rt, uid, email: clean(claims.email || f.get('email'), 200), name: clean(claims.name || f.get('name')), ch, ru, cc }, 120, now());
    return redirectTo(ru, { code, state: st, iss: ctx.origin }, 303);
  }

  /* ---------- /token：授權碼換通行證、通行證過期時換新的 ---------- */
  async function token(ctx, request) {
    const f = await bodyOf(request);
    let cid = f.get('client_id');
    const basic = /^Basic\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
    if (!cid && basic) { try { cid = decodeURIComponent(atob(basic[1]).split(':')[0]); } catch (e) { /* 當成沒給 */ } }
    const ch = cid ? await sha256u(cid) : null;
    if (f.get('resource') != null && !resourceOk(ctx, f.get('resource'))) return oauthErr(400, 'invalid_target', 'The resource parameter does not name this server.');
    const grant = f.get('grant_type');
    if (grant === 'authorization_code') {
      const c = await unseal(ctx.secret, 'code', f.get('code') || '', now());
      if (c.error) return oauthErr(400, 'invalid_grant', c.error === 'expired' ? 'The authorization code has expired.' : 'The authorization code is not valid.');
      const d = c.data;
      if (ch && ch !== d.ch) return oauthErr(400, 'invalid_grant', 'The code was issued to another client.');
      const ru = f.get('redirect_uri');
      if (ru && !sameRedirect(d.ru, ru)) return oauthErr(400, 'invalid_grant', 'redirect_uri does not match the authorization request.');
      const ver = f.get('code_verifier') || '';
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(ver) || await sha256u(ver) !== d.cc) return oauthErr(400, 'invalid_grant', 'PKCE verification failed.');
      return issue(ctx, d, null);
    }
    if (grant === 'refresh_token') {
      const given = f.get('refresh_token') || '', r = await unseal(ctx.secret, 'refresh', given, now());
      if (r.error) return oauthErr(400, 'invalid_grant', 'The refresh token is not valid.');
      if (ch && ch !== r.data.ch) return oauthErr(400, 'invalid_grant', 'The refresh token was issued to another client.');
      return issue(ctx, r.data, given);
    }
    return oauthErr(400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }
  async function issue(ctx, d, given) {
    let t;
    try { t = await refresh(ctx, d.rt); }
    catch (e) {
      if (e && e.code === 'not-signed-in') return oauthErr(400, 'invalid_grant', 'The sign-in is no longer valid. Connect again.');
      return oauthErr(503, 'temporarily_unavailable', 'Could not reach the sign-in service. Try again.');
    }
    if (!t || !t.idToken || (t.uid && t.uid !== d.uid)) return oauthErr(400, 'invalid_grant', 'The sign-in is no longer valid. Connect again.');
    const claims = jwtClaims(t.idToken), nowS = Math.floor(now() / 1000);
    const expS = t.expiresIn ? nowS + Number(t.expiresIn) : t.exp ? Math.floor(Number(t.exp) / 1000) : Number(claims.exp) || nowS + 3600;
    const ttl = Math.max(60, Math.min(expS - 60 - nowS, 3600));
    const who = { uid: d.uid, email: clean(claims.email || d.email, 200), name: clean(claims.name || d.name) };
    const access = await seal(ctx.secret, 'access', { idt: t.idToken, ...who }, ttl, now());
    const rt = t.refreshToken || d.rt;
    /* 長期的那一張不換新：Firebase 沒換憑證的話，原樣交還（Gemini 要求這樣，這裡也沒有地方可以作廢舊的） */
    const longTerm = given && rt === d.rt ? given : await seal(ctx.secret, 'refresh', { rt, ...who, ch: d.ch });
    return json(200, { access_token: access, token_type: 'Bearer', expires_in: ttl, refresh_token: longTerm, scope: SCOPE }, NO_STORE);
  }

  /* ---------- /mcp：工具 ---------- */
  async function mcp(ctx, request) {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST, OPTIONS' } });
    const challenge = extra => ({ 'www-authenticate': `Bearer resource_metadata="${ctx.origin}/.well-known/oauth-protected-resource"${extra || ''}`, ...NO_STORE });
    const expired = () => json(401, { error: 'invalid_token', error_description: 'The access token is missing, expired or not valid.' }, challenge(', error="invalid_token"'));
    const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
    if (!m) return json(401, { error: 'unauthorized', error_description: 'Sign in first.' }, challenge());
    const a = await unseal(ctx.secret, 'access', m[1], now());
    if (a.error || !a.data.idt || !a.data.uid) return expired();
    const ver = request.headers.get('mcp-protocol-version');
    if (ver && !PROTOCOLS.includes(ver)) return json(400, rpcErr(null, -32600, `Unsupported MCP-Protocol-Version: ${clean(ver, 40)}. Supported: ${PROTOCOLS.join(', ')}`));
    const raw = await request.text();
    if (raw.length > 1500000) return json(413, rpcErr(null, -32600, 'Request too large'));
    let msg; try { msg = JSON.parse(raw); } catch (e) { return json(400, rpcErr(null, -32700, 'Parse error')); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0') return json(400, rpcErr(null, -32600, 'Invalid Request: send one JSON-RPC 2.0 message per POST.'));
    if (typeof msg.method !== 'string') {   // 對方的回覆：收下就好
      if ('result' in msg || 'error' in msg) return new Response(null, { status: 202 });
      return json(400, rpcErr(msg.id, -32600, 'Invalid Request'));
    }
    if (msg.id === undefined) return new Response(null, { status: 202 });   // 通知
    if (msg.id === null || (typeof msg.id !== 'string' && typeof msg.id !== 'number')) return json(400, rpcErr(null, -32600, 'Invalid Request: id must be a string or a number.'));
    const reply = result => json(200, { jsonrpc: '2.0', id: msg.id, result }, NO_STORE);
    const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    switch (msg.method) {
      case 'initialize':
        return reply({
          protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
          capabilities: { tools: {} }, serverInfo: { name: 'home-gym', title: '運動筆記', version: VERSION }, instructions: INSTRUCTIONS,
        });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: toolList() });
      case 'tools/call': {
        const { idt, uid, email, name } = a.data;
        let session;
        try {
          const config = await configOf(ctx);
          /* 通行證裡就是這個人的 Firebase 通行證；過期了就回 401，讓 AI 應用程式去 /token 換新的 */
          const getIdToken = async force => { if (force) throw Object.assign(new Error('expired'), { code: 'token-expired' }); return idt; };
          session = await makeSession({ uid, email, name, site: ctx.site, projectId: config.projectId, apiKey: config.apiKey, getIdToken, emuFs: ctx.emuFs, today: todayIn(ctx.tz, now()) });
        } catch (e) {
          return reply({ isError: true, content: [{ type: 'text', text: 'The connector could not read its configuration. Try again in a moment.' }] });
        }
        let result;
        try { result = await callTool(actions, session, params.name, params.arguments); }
        catch (e) { return expired(); }   // callTool 只會把「登入失效」丟出來
        if (!result) return json(200, rpcErr(msg.id, -32602, `Unknown tool: ${clean(params.name, 80)}`), NO_STORE);
        return reply(result);
      }
      default: return json(200, rpcErr(msg.id, -32601, `Method not found: ${clean(msg.method, 80)}`), NO_STORE);
    }
  }

  /* ---------- 分派 ---------- */
  const only = (request, methods, fn) => (methods.includes(request.method) || (request.method === 'HEAD' && methods.includes('GET')) ? fn() : new Response(null, { status: 405, headers: { allow: [...methods, 'OPTIONS'].join(', ') } }));
  async function route(request, env) {
    const ctx = context(request, env || {});
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: { 'access-control-max-age': '86400' } });
    const p = ctx.url.pathname.replace(/\/+$/, '') || '/';
    if (p === '/') {
      return ctx.ok
        ? page(200, '運動筆記 connector', '把下面這個網址貼到 AI 應用程式的「自訂 connector」：', `<code>${esc(ctx.origin + '/mcp')}</code>`)
        : page(500, 'connector 還沒設定好', '要先設定 SITE（運動筆記的網址）和 SECRET（至少 32 個字的亂碼）。');
    }
    if (!ctx.ok) return json(500, { error: 'server_error', error_description: 'The connector is not configured yet (SITE and SECRET).' });
    switch (p) {
      case '/.well-known/oauth-protected-resource': case '/.well-known/oauth-protected-resource/mcp':
        return only(request, ['GET'], () => resourceMeta(ctx));
      case '/.well-known/oauth-authorization-server': case '/.well-known/oauth-authorization-server/mcp':
      case '/.well-known/openid-configuration': case '/.well-known/openid-configuration/mcp': case '/mcp/.well-known/openid-configuration':
        return only(request, ['GET'], () => serverMeta(ctx));
      case '/register': return only(request, ['POST'], () => register(ctx, request));
      case '/authorize': return only(request, ['GET', 'POST'], () => authorize(ctx, request));
      case '/callback': return only(request, ['GET', 'POST'], () => callback(ctx, request));
      case '/token': return only(request, ['POST'], () => token(ctx, request));
      case '/mcp': return mcp(ctx, request);
      default: return json(404, { error: 'not_found' });
    }
  }
  function withCors(res) {
    res.headers.set('access-control-allow-origin', '*');
    res.headers.set('access-control-allow-methods', 'GET, POST, OPTIONS');
    res.headers.set('access-control-allow-headers', 'authorization, content-type, mcp-protocol-version, mcp-session-id');
    res.headers.set('access-control-expose-headers', 'www-authenticate');
    return res;
  }
  return {
    async fetch(request, env) {
      try { return withCors(await route(request, env)); }
      catch (e) {
        /* 紀錄裡不留任何金鑰或憑證：只記錯誤的種類，訊息裡長得像金鑰的都遮掉 */
        console.error('connector error:', e && e.name, e && e.code, String(e && e.message || e).replace(/key=[^&\s"']+/g, 'key=…').replace(/[A-Za-z0-9_-]{32,}/g, '…').slice(0, 300));
        return withCors(json(500, { error: 'server_error' }));
      }
    },
  };
}

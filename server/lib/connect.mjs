// 連接器：讓 AI 應用程式（Claude、ChatGPT、Gemini…）用「本人的帳號」讀寫運動筆記。
// 跟網頁、登入、資料是同一支 Worker、同一個網址：這裡同時是 OAuth 的授權伺服器和 MCP 伺服器。
//   1. AI 應用程式來登記（/register），帶使用者到 /authorize
//   2. 這裡把使用者送到網頁的「#/connect」，本人（已經在網頁登入）在那裡按「允許」或「不要」
//   3. 網頁叫 /api/connect/allow，拿到要送回 AI 應用程式的位址（帶一張兩分鐘內有效、只能用一次的授權碼）
//   4. AI 應用程式拿授權碼到 /token 換通行證，之後帶著通行證呼叫 /mcp 上的工具
// 記在資料庫裡的只有雜湊：授權碼（connect_codes）、每一次「允許」和它的長期通行證（grants）、一小時的短期通行證（grant_access）。
// 登記過的應用程式（hgc_）和登入的請求（hgq_）不存檔，只蓋上一把放在資料庫裡的鑰匙的簽名（誰都可以來登記，不能讓它把資料庫塞滿）。
// 工具實際做的事是指令列工具的同一份（cli/lib/actions.mjs），用 localSession「當作那個人」在這支 Worker 裡面讀寫，存取規則照常管著。
// 只用瀏覽器和 Workers 都有的東西（不用 Node 專有的）。

import * as realActions from '../../cli/lib/actions.mjs';
import { authenticate } from './auth.mjs';
import { all, first, batch } from './db.mjs';
import { localSession } from './local.mjs';
import { toolList, callTool } from './tools.mjs';
import { CONNECT_SCHEMA } from './connect-schema.mjs';
import { tr, pickLang, acceptLang } from '../../cli/lib/i18n.mjs';
import { HttpError, err, json, errorResponse, internalError, requestLang, cookiesOf, LANG_COOKIE, readJson, checkSameSite, randomToken, sha256hex, sha256b64u, hmac, sameText, autoId, b64uText, unb64uText } from './util.mjs';

export { CONNECT_SCHEMA };
export const VERSION = '0.3.0';
export const PROTOCOLS = ['2025-11-25', '2025-06-18', '2025-03-26'];
/* 連接器的自我介紹。icons／websiteUrl 是 2025-11-25 版加的：支援的 AI 應用程式會拿來當連接器的圖示（和網站的 favicon 同一組檔案，部署時放在網站最上層） */
const serverInfo = origin => ({
  name: 'home-gym', title: 'HomeGym家裡健身', version: VERSION, websiteUrl: origin + '/',
  icons: [
    { src: origin + '/icon.svg', mimeType: 'image/svg+xml', sizes: ['any'] },
    { src: origin + '/icon-192.png', mimeType: 'image/png', sizes: ['192x192'] },
    { src: origin + '/icon-512.png', mimeType: 'image/png', sizes: ['512x512'] },
  ],
});
const SCOPE = 'home-gym';
/* 可以把人送回去的地方：各家 AI 應用程式自己的網域，和這台電腦上的工具（127.0.0.1）。要加別的用 REDIRECTS（逗號分開） */
export const REDIRECTS = [
  'https://claude.ai', 'https://claude.com', 'https://chatgpt.com',
  'https://oauth-redirect.googleusercontent.com', 'https://oauth-redirect-sandbox.googleusercontent.com', 'https://oauth-redirect-test.googleusercontent.com',
  'https://agent.meta.ai/api/hatch/oauth/callback',   // Meta 的 Muse：只開這一個回傳位址，不是整個網域
  'http://127.0.0.1', 'http://127.0.0.1:*', 'http://localhost', 'http://localhost:*', 'http://[::1]', 'http://[::1]:*',
];
const INSTRUCTIONS = 'HomeGym家裡健身 keeps a person\'s workout plans and records. To save a plan, call add_plan: no other call is needed before it. Give every exercise in the plan its name; names are matched to the exercises the person already has, so do not call list_exercises or list_plans just to add a plan. get_guide is optional: it gives what the person already told you, their self-check result, language, exercises and recent records. Before you design or change a plan, make sure you know who will train, their health and what to watch for, their goal, how often and how long they train, the equipment at hand, what to avoid and what they want changed; ask the person for whatever is missing in one message instead of making it up (or that get_guide marks as old), keep their answers with save_plan_needs, and skip the questions when they only want their own notes saved as written. If their self-check was not passed, say first that a doctor or physiotherapist should clear exercise, and keep the plan cautious. Check as well, in your own words, whether their health or symptoms (a heart condition, chest pain, dizziness or fainting, a bone or joint problem, a recent operation or fall) mean a doctor or physiotherapist should clear exercise first, and say so plainly when they do; get_guide has the details. In add_plan, put days already completed in done and days still to come in schedule. When the person says two exercise names mean the same exercise, record that with set_exercise_names. To talk over today\'s workout, call get_day, then save what the person says with add_workout_note; notes on one exercise: get_notes, add_exercise_note. Runs, rides, swims and other activities outside the plans are read with get_activities and recorded with add_activities, also from what the person says or a screenshot of another app; personal bests (longest, fastest, heaviest) come from get_bests. Answer in the person\'s language and write titles, exercise names and notes in it. A plan written by an AI can be wrong or unsuitable for this person\'s age, medical history and condition: whenever you write or change a plan, tell the person so in their language, and that a doctor, physical therapist or qualified coach should look at it before they follow it. Tell them as well to stop training and seek medical care if they feel chest pain, dizziness, breathlessness or sharp joint pain. Do not give medical advice.';

const PREFIX = { client: 'hgc_', request: 'hgq_', code: 'hga_', access: 'hgt_', refresh: 'hgr_' };
const REQUEST_MS = 10 * 60 * 1000;   // 從 AI 應用程式過來到按下「允許」，最多十分鐘
const CODE_MS = 2 * 60 * 1000;       // 授權碼兩分鐘內要換成通行證
const ACCESS_S = 3600;               // 短期通行證一小時
const TOUCH_MS = 10 * 60 * 1000;     // 「上次使用」十分鐘最多記一次（免費方案一天能寫的列數有限）
const MAX_GRANTS = 30;               // 一個人最多連幾個；再多的話，最久沒用的那個會被擠掉
const MAC_LEN = 43;                  // 簽名（HMAC-SHA256 寫成 base64url）的長度
const MAX_REQ = 6000;                // hgq_ 最長多少個字（網頁那邊只認這麼長）

const LOOP = /^(127\.0\.0\.1|localhost|\[::1\])$/;
const enc = encodeURIComponent;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max = 60) => String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
/** 一個連接是哪一個 AI 應用程式：認得的三家用固定的名字（看回傳位址的網域，或它登記的名稱），其他的用它登記的名稱。
 *  跟運動筆記.html 的 aiKindOf 認的一樣（test/server/connect.js 比對） */
export function aiName(app, host) {
  const a = clean(app, 40), h = String(host == null ? '' : host).toLowerCase();
  if (/(^|\.)claude\.(ai|com)$/.test(h) || /^claude\b/i.test(a)) return 'Claude';
  if (/(^|\.)chatgpt\.com$/.test(h) || /chatgpt|openai/i.test(a)) return 'ChatGPT';
  if (/(^|\.)googleusercontent\.com$/.test(h) || /gemini/i.test(a)) return 'Gemini';
  return a || clean(h, 40);
}
const NO_STORE = { 'cache-control': 'no-store', pragma: 'no-cache' };
const out = (status, body, headers) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'x-content-type-options': 'nosniff', ...(headers || {}) } });
const oauthErr = (status, error, description) => out(status, { error, ...(description ? { error_description: description } : {}) }, NO_STORE);
const rpcErr = (id, code, message) => ({ jsonrpc: '2.0', id: id === undefined ? null : id, error: { code, message } });
/* 伺服器自己畫的頁面（/authorize 擋下來的時候）。語言見 pageLang；標題和說明寫中文，這裡照語言翻 */
const PAGE_LANG = { zh: ['zh-Hant', 'HomeGym家裡健身', '"PingFang TC","Noto Sans TC",'], en: ['en', 'HomeGym', ''], ja: ['ja', 'HomeGym おうちで運動', '"Hiragino Sans","Noto Sans JP",'] };
const page = (status, title, text, lang = 'zh') => { const [tag, brand, font] = PAGE_LANG[lang] || PAGE_LANG.zh; return new Response(
  `<!doctype html><html lang="${tag}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(brand)}</title>`
  + `<style>body{margin:0;font:1.15rem/1.7 system-ui,-apple-system,${font}sans-serif;background:#f2f2ee;color:#1d2420}main{max-width:34rem;margin:18vh auto 0;padding:1.6rem 1.8rem;background:#fff;border-radius:1rem;border:1px solid #dcdcd4}h1{font-size:1.4rem;margin:0 0 .6rem}p{margin:.4rem 0}</style></head>`
  + `<body><main><h1>${esc(tr(title, lang))}</h1>${text ? `<p>${esc(tr(text, lang))}</p>` : ''}</main></body></html>`,
  { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'", 'x-content-type-options': 'nosniff', 'referrer-policy': 'no-referrer' } }); };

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
/** 應用程式在 /authorize 帶的 login_hint（OpenID Connect）：只認得 email，轉成小寫；不是 email、超過 200 個字就當成沒帶 */
export function hintOf(v) {
  const t = String(v == null ? '' : v).trim().toLowerCase();
  return t.length <= 200 && /^[^\s@<>"'`]+@[^\s@<>"'`]+\.[^\s@<>"'`]+$/.test(t) ? t : '';
}
const redirectAllowed = (c, text) => { const u = redirectUrl(text); return !!u && [...REDIRECTS, ...c.extra].some(p => patternOk(p, u)); };
/** 登記的位址和這次給的是不是同一個。這台電腦上的工具每次開的埠不一樣，所以 127.0.0.1 不比埠 */
function sameRedirect(registered, given) {
  if (registered === given) return true;
  const a = redirectUrl(registered), b = redirectUrl(given);
  return !!a && !!b && LOOP.test(a.hostname) && a.protocol === b.protocol && a.hostname === b.hostname && a.pathname === b.pathname && a.search === b.search;
}
function withParams(to, params) {
  const u = new URL(to);
  for (const [k, v] of Object.entries(params)) if (v != null && v !== '') u.searchParams.set(k, v);
  return u.href;
}
const redirectTo = (to, params) => new Response(null, { status: 302, headers: { location: withParams(to, params), 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });

async function formOf(request) { return new URLSearchParams((await request.text()).slice(0, 200000)); }
async function bodyOf(request) {
  const text = (await request.text()).slice(0, 200000);
  if (/json/i.test(request.headers.get('content-type') || '')) {
    let o = null; try { o = JSON.parse(text); } catch (e) { /* 當成沒有內容 */ }
    return { get: k => (o && o[k] != null ? String(o[k]) : null) };
  }
  return new URLSearchParams(text);
}

/* ---------- 資料庫：自己的表還沒有的時候（剛建好的資料庫），第一次用到就建好再重做一次 ---------- */
const noTable = e => /no such table/i.test(String((e && e.message) || e));
async function mine(db, fn) {
  try { return await fn(); }
  catch (e) {
    if (!noTable(e)) throw e;
    await db.batch(CONNECT_SCHEMA.map(s => db.prepare(s)));
    return fn();
  }
}

/* ---------- 簽名：不存檔的東西（登記、登入的請求）蓋上資料庫裡那把鑰匙的簽名，改過或不是這裡發的就對不上 ---------- */
const keys = new WeakMap();   // 資料庫 → 鑰匙（同一個執行環境裡只問一次；之後的請求不花查詢）
function signKey(env) {
  const db = env.DB;
  let p = keys.get(db);
  if (!p) {
    p = mine(db, async () => {
      const row = await first(db, `SELECT v FROM connect_keys WHERE k = 'sign'`);
      if (row) return row.v;
      // 第一次：產生一把。兩個請求同時來的話，後到的那個拿到的是先到的那一把
      return (await first(db, `INSERT INTO connect_keys (k, v) VALUES ('sign', ?1) ON CONFLICT (k) DO UPDATE SET v = connect_keys.v RETURNING v`, randomToken(32))).v;
    });
    keys.set(db, p);
    p.catch(() => keys.delete(db));   // 這次沒拿到，下次再試
  }
  return p;
}
async function sign(key, kind, data) {
  const body = b64uText(JSON.stringify(data));
  return PREFIX[kind] + body + await hmac(key, kind + '\n' + body);
}
/** 回傳 { data } 或 { error: 'invalid' | 'expired' } */
async function unsign(key, kind, text, nowMs) {
  const p = PREFIX[kind], t = typeof text === 'string' ? text : '';
  if (!t.startsWith(p) || t.length < p.length + MAC_LEN + 2 || t.length > 9000 || !/^[A-Za-z0-9_-]+$/.test(t.slice(p.length))) return { error: 'invalid' };
  const body = t.slice(p.length, -MAC_LEN), mac = t.slice(-MAC_LEN);
  if (!sameText(mac, await hmac(key, kind + '\n' + body))) return { error: 'invalid' };
  let data = null; try { data = JSON.parse(unb64uText(body)); } catch (e) { /* 下面一起擋 */ }
  if (!data || typeof data !== 'object' || Array.isArray(data)) return { error: 'invalid' };
  if (data.exp != null && !(Number(data.exp) > nowMs)) return { error: 'expired' };
  return { data };
}

/**
 * actions：cli/lib/actions.mjs（讀寫運動筆記的動作）；now：現在幾點（毫秒）。兩個都是測試時可以換掉的。
 * 回傳 { route(request, env, ctx) }。
 */
export function createConnect({ actions = realActions, now = () => Date.now() } = {}) {
  const resourceOk = (c, v) => { const r = String(v || '').replace(/\/+$/, ''); return r === c.origin || r === c.origin + '/mcp'; };

  /* ---------- 給 AI 應用程式看的說明文件 ---------- */
  const resourceMeta = c => out(200, { resource: c.origin + '/mcp', authorization_servers: [c.origin], bearer_methods_supported: ['header'], scopes_supported: [SCOPE], resource_name: 'HomeGym家裡健身' }, { 'cache-control': 'public, max-age=3600' });
  const serverMeta = c => out(200, {
    issuer: c.origin, authorization_endpoint: c.origin + '/authorize', token_endpoint: c.origin + '/token', registration_endpoint: c.origin + '/register',
    response_types_supported: ['code'], response_modes_supported: ['query'], grant_types_supported: ['authorization_code', 'refresh_token'],
    code_challenge_methods_supported: ['S256'], token_endpoint_auth_methods_supported: ['none'], scopes_supported: [SCOPE],
    authorization_response_iss_parameter_supported: true,
  }, { 'cache-control': 'public, max-age=3600' });

  /* ---------- /register：AI 應用程式來登記自己（不存檔：登記的內容簽了名放進 client_id 交還給它） ---------- */
  async function register(c, request) {
    let body = null; try { body = JSON.parse((await request.text()).slice(0, 50000)); } catch (e) { /* 下面一起擋 */ }
    if (!body || typeof body !== 'object' || Array.isArray(body)) return oauthErr(400, 'invalid_client_metadata', 'The body must be a JSON object.');
    const uris = Array.isArray(body.redirect_uris) ? body.redirect_uris.map(String) : [];
    if (!uris.length || uris.length > 10) return oauthErr(400, 'invalid_redirect_uri', 'redirect_uris is required (1 to 10 entries).');
    const refused = uris.find(u => !redirectAllowed(c, u));
    if (refused != null) return oauthErr(400, 'invalid_redirect_uri', `This redirect URI is not on the connector's allow-list: ${clean(refused, 200)}`);
    const name = clean(body.client_name) || new URL(uris[0]).host;
    const client_id = await sign(await signKey(c.env), 'client', { r: uris, n: name });
    return out(201, {
      client_id, client_id_issued_at: Math.floor(now() / 1000), client_name: name, redirect_uris: uris,
      token_endpoint_auth_method: 'none', grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], scope: SCOPE,
    }, NO_STORE);
  }

  /* ---------- /authorize：檢查請求，把人送到網頁的「#/connect」去按「允許」 ---------- */
  async function authorize(c, request) {
    const q = request.method === 'POST' ? await formOf(request) : c.url.searchParams;
    const key = await signKey(c.env);
    const cid = q.get('client_id') || '', cl = await unsign(key, 'client', cid, now());
    if (cl.error || !Array.isArray(cl.data.r)) return page(400, '不認得這個應用程式', '請回到 AI 應用程式，把這個 connector 移除之後重新加入一次。', await pageLang(c, request));
    const client = cl.data;
    const ru = q.get('redirect_uri') || (client.r.length === 1 ? client.r[0] : '');
    if (!ru || !client.r.some(r => sameRedirect(r, ru)) || !redirectAllowed(c, ru)) return page(400, '回傳的位址對不上', '這個連結不是從登記過的應用程式來的，所以沒有繼續。', await pageLang(c, request));
    const state = q.get('state');
    const back = (error, description) => redirectTo(ru, { error, error_description: description, state, iss: c.origin });
    if (q.get('response_type') !== 'code') return back('unsupported_response_type', 'Only response_type=code is supported.');
    const cc = q.get('code_challenge') || '';
    if (!/^[A-Za-z0-9_-]{43,128}$/.test(cc) || q.get('code_challenge_method') !== 'S256') return back('invalid_request', 'PKCE is required: send code_challenge with code_challenge_method=S256.');
    if (q.get('resource') != null && !resourceOk(c, q.get('resource'))) return back('invalid_target', 'The resource parameter does not name this server.');
    if (state != null && state.length > 2000) return back('invalid_request', 'state is too long.');
    const app = clean(client.n), lh = hintOf(q.get('login_hint'));
    const req = await sign(key, 'request', { ch: await sha256b64u(cid), ru, st: state == null ? undefined : state, cc, n: app, lh: lh || undefined, exp: now() + REQUEST_MS });
    if (req.length > MAX_REQ) return back('invalid_request', 'state is too long.');
    const to = `${c.origin}/#/connect?req=${enc(req)}&app=${enc(app)}&host=${enc(new URL(ru).host)}${lh ? `&hint=${enc(lh)}` : ''}`;
    return new Response(null, { status: 302, headers: { location: to, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  }

  /* 伺服器自己畫的頁面用哪個語言（D23）：網址的 ?lang= → 網頁存的 cookie → 已經在網頁登入的話，帳號設定裡選的語言 → 瀏覽器的 Accept-Language → 英文。
     只在要畫錯誤頁的時候才問（/authorize 平常不查資料庫） */
  async function pageLang(c, request) {
    let q = null; try { q = pickLang(c.url.searchParams.get('lang')); } catch (e) { /* 不看 */ }
    const ck = pickLang(cookiesOf(request).get(LANG_COOKIE));
    if (q || ck) return q || ck;
    try {
      const user = await authenticate(request, c.env);
      if (user && user.via === 'cookie' && typeof actions.appLang === 'function') {
        const l = await actions.appLang(localSession(c.env, user, { site: c.origin }));
        if (l) return l;
      }
    } catch (e) { /* 讀不到就看瀏覽器 */ }
    return acceptLang(request.headers.get('accept-language')) || 'en';
  }

  /* ---------- 網頁用的：允許／不要、已經連上的清單。只認網頁的登入（cookie），通行證都不行 ---------- */
  async function pageUser(c, request) {
    const user = await authenticate(request, c.env);
    if (!user) throw err('unauthenticated', '還沒登入，或登入已經失效。');
    if (user.via !== 'cookie') throw err('permission-denied', '這件事要在網頁上登入之後才能做。');
    if (request.method !== 'GET' && request.method !== 'HEAD') checkSameSite(request);
    return user;
  }
  async function answer(c, request, allow) {
    const user = await pageUser(c, request), body = await readJson(request);
    const r = await unsign(await signKey(c.env), 'request', body.req, now());
    if (r.error === 'expired') throw err('invalid-argument', '這次連接等太久了。請回到 AI 應用程式，重新連接一次（十分鐘內要按完「允許」）。');
    if (r.error || typeof r.data.ru !== 'string' || !redirectAllowed(c, r.data.ru)) throw err('invalid-argument', '這個連結不完整。請回到 AI 應用程式，重新連接一次。');
    const { ch, ru, st, cc, n, lh } = r.data;
    // 應用程式說了要連哪個帳號（login_hint）：網頁上登入的不是那一個就不給。說「不要」不受影響
    if (allow && lh && String(user.email || '').toLowerCase() !== lh) throw err('permission-denied', `這個應用程式要連的是 ${lh}，現在登入的是另一個帳號。請先換帳號。`);
    if (!allow) return json({ redirect: withParams(ru, { error: 'access_denied', error_description: 'The person declined.', state: st, iss: c.origin }) });
    const code = PREFIX.code + randomToken(32), t = now(), db = c.env.DB;
    await mine(db, async () => batch(db, [
      [`INSERT INTO connect_codes (h, uid, client, redirect, challenge, app, host, exp) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)`,
        await sha256hex(code), user.uid, String(ch), ru, String(cc), clean(n), new URL(ru).host.slice(0, 200), t + CODE_MS],
      [`DELETE FROM connect_codes WHERE exp < ?1`, t],   // 順手把過期的清掉
    ]));
    return json({ redirect: withParams(ru, { code, state: st, iss: c.origin }) });
  }
  async function grantsList(c, request) {
    const user = await pageUser(c, request), db = c.env.DB;
    const rows = await mine(db, () => all(db, `SELECT id, app, host, created, used FROM grants WHERE uid = ?1 ORDER BY created DESC, id`, user.uid));
    return json({ grants: rows.map(g => ({ id: g.id, app: g.app, host: g.host, created: g.created, lastUsed: g.used == null ? null : g.used })) });
  }
  async function grantDelete(c, request, id) {
    const user = await pageUser(c, request), db = c.env.DB;
    const done = await mine(db, () => batch(db, [
      [`DELETE FROM grant_access WHERE grant_id IN (SELECT id FROM grants WHERE id = ?1 AND uid = ?2)`, id, user.uid],
      [`DELETE FROM grants WHERE id = ?1 AND uid = ?2 RETURNING id`, id, user.uid],
    ]));
    if (!done[1].length) throw err('not-found', '沒有這個連接。');
    return json({ ok: true });
  }

  /* ---------- /token：授權碼換通行證、短期的過期時用長期的換新的 ---------- */
  const passes = (access, refresh) => out(200, { access_token: access, token_type: 'Bearer', expires_in: ACCESS_S, refresh_token: refresh, scope: SCOPE }, NO_STORE);
  async function token(c, request) {
    const f = await bodyOf(request);
    let cid = f.get('client_id');
    const basic = /^Basic\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
    if (!cid && basic) { try { cid = decodeURIComponent(atob(basic[1]).split(':')[0]); } catch (e) { /* 當成沒給 */ } }
    const ch = cid ? await sha256b64u(cid) : null;
    if (f.get('resource') != null && !resourceOk(c, f.get('resource'))) return oauthErr(400, 'invalid_target', 'The resource parameter does not name this server.');
    const grant = f.get('grant_type'), db = c.env.DB, t = now();
    if (grant === 'authorization_code') {
      const code = f.get('code') || '';
      const bad = () => oauthErr(400, 'invalid_grant', 'The authorization code is not valid.');
      if (!code.startsWith(PREFIX.code) || code.length > 200) return bad();
      /* 拿出來的同時就刪掉：一張授權碼只能用一次，就算後面的檢查沒過也作廢 */
      const hash = await sha256hex(code);
      const row = await mine(db, () => first(db, `DELETE FROM connect_codes WHERE h = ?1 RETURNING uid, client, redirect, challenge, app, host, exp`, hash));
      if (!row) return bad();
      if (!(row.exp > t)) return oauthErr(400, 'invalid_grant', 'The authorization code has expired.');
      if (ch && ch !== row.client) return oauthErr(400, 'invalid_grant', 'The code was issued to another client.');
      const ru = f.get('redirect_uri');
      if (ru && !sameRedirect(row.redirect, ru)) return oauthErr(400, 'invalid_grant', 'redirect_uri does not match the authorization request.');
      const ver = f.get('code_verifier') || '';
      if (!/^[A-Za-z0-9._~-]{43,128}$/.test(ver) || !sameText(await sha256b64u(ver), row.challenge)) return oauthErr(400, 'invalid_grant', 'PKCE verification failed.');
      const id = autoId(), refresh = PREFIX.refresh + randomToken(32), access = PREFIX.access + randomToken(32);
      await batch(db, [
        [`INSERT INTO grants (id, uid, client, app, host, rh, created) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)`, id, row.uid, row.client, row.app, row.host, await sha256hex(refresh), t],
        [`INSERT INTO grant_access (h, grant_id, exp) VALUES (?1, ?2, ?3)`, await sha256hex(access), id, t + ACCESS_S * 1000],
        // 一個人最多 MAX_GRANTS 個：剛建的這個留著，其他的照「最近用過」排，排不進去的（最久沒用的）拿掉
        [`DELETE FROM grants WHERE uid = ?1 AND id <> ?2 AND id NOT IN (SELECT id FROM grants WHERE uid = ?1 AND id <> ?2 ORDER BY coalesce(used, created) DESC, created DESC, id LIMIT ?3)`, row.uid, id, MAX_GRANTS - 1],
        // 順手清掉過期的、和已經沒有主人的短期通行證
        [`DELETE FROM grant_access WHERE exp < ?1 OR grant_id NOT IN (SELECT id FROM grants)`, t],
      ]);
      return passes(access, refresh);
    }
    if (grant === 'refresh_token') {
      const given = f.get('refresh_token') || '';
      const bad = () => oauthErr(400, 'invalid_grant', 'The refresh token is not valid.');
      if (!given.startsWith(PREFIX.refresh) || given.length > 200) return bad();
      const hash = await sha256hex(given);
      const g = await mine(db, () => first(db, `SELECT id, client FROM grants WHERE rh = ?1`, hash));
      if (!g) return bad();
      if (ch && ch !== g.client) return oauthErr(400, 'invalid_grant', 'The refresh token was issued to another client.');
      const access = PREFIX.access + randomToken(32);
      const done = await batch(db, [
        [`INSERT INTO grant_access (h, grant_id, exp) SELECT ?1, id, ?3 FROM grants WHERE id = ?2 RETURNING h`, await sha256hex(access), g.id, t + ACCESS_S * 1000],
        [`DELETE FROM grant_access WHERE exp < ?1`, t],
      ]);
      if (!done[0].length) return bad();   // 剛好在這中間被移除了
      /* 長期的那一張原樣交還，不換新（Gemini 要求這樣）；要讓它失效，在網頁的設定裡把這個連接移除 */
      return passes(access, given);
    }
    return oauthErr(400, 'unsupported_grant_type', 'Use authorization_code or refresh_token.');
  }

  /* ---------- /mcp：工具 ---------- */
  /** 短期通行證是誰的。一次查詢；「上次使用」十分鐘最多記一次。app 是這個連接是哪一個 AI 應用程式（存課表時標「Claude 排的」用） */
  async function grantUser(c, pass) {
    if (!pass.startsWith(PREFIX.access) || pass.length > 200) return null;
    const db = c.env.DB, t = now(), hash = await sha256hex(pass);
    const row = await mine(db, () => first(db,
      `SELECT g.id AS gid, g.used, g.app, g.host, a.uid, a.email, a.name, a.photo, a.verified FROM grant_access AS x JOIN grants AS g ON g.id = x.grant_id JOIN accounts AS a ON a.uid = g.uid WHERE x.h = ?1 AND x.exp > ?2`, hash, t));
    if (!row) return null;
    if (!row.used || t - row.used > TOUCH_MS) await all(db, `UPDATE grants SET used = ?1 WHERE id = ?2`, t, row.gid);
    return { uid: row.uid, email: row.email, name: row.name || '', photo: row.photo || '', verified: !!row.verified, via: 'token', grantId: row.gid, app: aiName(row.app, row.host) };
  }
  async function mcp(c, request) {
    if (request.method !== 'POST') return new Response(null, { status: 405, headers: { allow: 'POST, OPTIONS' } });
    const challenge = extra => ({ 'www-authenticate': `Bearer resource_metadata="${c.origin}/.well-known/oauth-protected-resource"${extra || ''}`, ...NO_STORE });
    const expired = () => out(401, { error: 'invalid_token', error_description: 'The access token is missing, expired or not valid.' }, challenge(', error="invalid_token"'));
    const m = /^Bearer\s+(\S+)$/i.exec(request.headers.get('authorization') || '');
    if (!m) return out(401, { error: 'unauthorized', error_description: 'Sign in first.' }, challenge());
    const user = await grantUser(c, m[1]);
    if (!user) return expired();
    const ver = request.headers.get('mcp-protocol-version');
    if (ver && !PROTOCOLS.includes(ver)) return out(400, rpcErr(null, -32600, `Unsupported MCP-Protocol-Version: ${clean(ver, 40)}. Supported: ${PROTOCOLS.join(', ')}`));
    const raw = await request.text();
    if (raw.length > 1500000) return out(413, rpcErr(null, -32600, 'Request too large'));
    let msg; try { msg = JSON.parse(raw); } catch (e) { return out(400, rpcErr(null, -32700, 'Parse error')); }
    if (!msg || typeof msg !== 'object' || Array.isArray(msg) || msg.jsonrpc !== '2.0') return out(400, rpcErr(null, -32600, 'Invalid Request: send one JSON-RPC 2.0 message per POST.'));
    if (typeof msg.method !== 'string') {   // 對方的回覆：收下就好
      if ('result' in msg || 'error' in msg) return new Response(null, { status: 202 });
      return out(400, rpcErr(msg.id, -32600, 'Invalid Request'));
    }
    if (msg.id === undefined) return new Response(null, { status: 202 });   // 通知
    if (msg.id === null || (typeof msg.id !== 'string' && typeof msg.id !== 'number')) return out(400, rpcErr(null, -32600, 'Invalid Request: id must be a string or a number.'));
    const reply = result => out(200, { jsonrpc: '2.0', id: msg.id, result }, NO_STORE);
    const params = msg.params && typeof msg.params === 'object' ? msg.params : {};
    switch (msg.method) {
      case 'initialize':
        return reply({
          protocolVersion: PROTOCOLS.includes(params.protocolVersion) ? params.protocolVersion : PROTOCOLS[0],
          capabilities: { tools: {} }, serverInfo: serverInfo(c.origin), instructions: INSTRUCTIONS,
        });
      case 'ping': return reply({});
      case 'tools/list': return reply({ tools: toolList() });
      case 'tools/call': {
        /* 當作通行證的主人讀寫：跟他自己從網頁或指令列來是一樣的，存取規則照常管著 */
        const session = localSession(c.env, user, { site: c.origin, app: user.app });
        let result;
        try { result = await callTool(actions, session, params.name, params.arguments); }
        catch (e) { return expired(); }   // callTool 只會把「登入失效」丟出來
        if (!result) return out(200, rpcErr(msg.id, -32602, `Unknown tool: ${clean(params.name, 80)}`), NO_STORE);
        return reply(result);
      }
      default: return out(200, rpcErr(msg.id, -32601, `Method not found: ${clean(msg.method, 80)}`), NO_STORE);
    }
  }

  /* ---------- 分派 ---------- */
  const only = (request, methods, fn) => (methods.includes(request.method) || (request.method === 'HEAD' && methods.includes('GET')) ? fn() : new Response(null, { status: 405, headers: { allow: [...methods, 'OPTIONS'].join(', ') } }));
  /** OAuth 和 MCP 的網址（別的網站上的 AI 應用程式會直接來問，所以回應都帶跨來源的標頭）。不是這裡的回傳 undefined */
  function open(c, request, p) {
    switch (p) {
      case '/.well-known/oauth-protected-resource': case '/.well-known/oauth-protected-resource/mcp':
        return () => only(request, ['GET'], () => resourceMeta(c));
      case '/.well-known/oauth-authorization-server': case '/.well-known/oauth-authorization-server/mcp':
      case '/.well-known/openid-configuration': case '/.well-known/openid-configuration/mcp': case '/mcp/.well-known/openid-configuration':
        return () => only(request, ['GET'], () => serverMeta(c));
      case '/register': return () => only(request, ['POST'], () => register(c, request));
      case '/authorize': return () => only(request, ['GET', 'POST'], () => authorize(c, request));
      case '/token': return () => only(request, ['POST'], () => token(c, request));
      case '/mcp': return () => mcp(c, request);
      default: return undefined;
    }
  }
  /** 網頁自己用的（同一個網址、用 cookie）。不是這裡的回傳 undefined */
  function closed(c, request, p) {
    const m = request.method;
    if (p === '/api/connect/allow' && m === 'POST') return () => answer(c, request, true);
    if (p === '/api/connect/deny' && m === 'POST') return () => answer(c, request, false);
    if (p === '/api/grants' && m === 'GET') return () => grantsList(c, request);
    if (p.startsWith('/api/grants/') && m === 'DELETE') return () => grantDelete(c, request, decodeURIComponent(p.slice('/api/grants/'.length)));
    return undefined;
  }
  function withCors(res) {
    res.headers.set('access-control-allow-origin', '*');
    res.headers.set('access-control-allow-methods', 'GET, POST, OPTIONS');
    res.headers.set('access-control-allow-headers', 'authorization, content-type, mcp-protocol-version, mcp-session-id');
    res.headers.set('access-control-expose-headers', 'www-authenticate');
    return res;
  }
  /* 紀錄裡不留任何通行證：只記錯誤的種類，訊息裡長得像通行證的都遮掉 */
  const report = e => console.error('connector error:', e && e.name, e && e.code, String((e && e.message) || e).replace(/[A-Za-z0-9_-]{32,}/g, '…').slice(0, 300));

  /** 連接器的網址在這裡處理；其他的回傳 null（交給 api.mjs 和靜態檔案） */
  async function route(request, env) {
    const url = new URL(request.url), p = url.pathname.replace(/\/+$/, '') || '/';
    const c = { url, origin: url.origin, env: env || {}, extra: String((env && env.REDIRECTS) || '').split(',').map(s => s.trim()).filter(Boolean) };
    const o = open(c, request, p);
    if (o) {
      if (request.method === 'OPTIONS') return withCors(new Response(null, { status: 204, headers: { 'access-control-max-age': '86400' } }));
      try { return withCors(await o()); }
      catch (e) { report(e); return withCors(out(500, { error: 'server_error' })); }
    }
    if (!p.startsWith('/api/connect/') && p !== '/api/grants' && !p.startsWith('/api/grants/')) return null;
    try {
      const h = closed(c, request, p);
      return h ? await h() : null;
    } catch (e) {
      const lang = requestLang(request);   // 錯誤訊息的語言（D23）
      if (e instanceof HttpError) return errorResponse(e, lang);
      if (e instanceof URIError) return errorResponse(err('invalid-argument', '網址不對。'), lang);
      report(e);
      return internalError(lang);
    }
  }
  return { route };
}

const real = createConnect();
/** Worker 在 route() 之前先問這裡：是連接器的網址就回應，不是就回傳 null */
export const connectRoute = (request, env, ctx) => real.route(request, env, ctx);

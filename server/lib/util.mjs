// 小工具：回應、錯誤、亂數、雜湊、cookie、語言。只用瀏覽器和 Workers 都有的東西（不用 Node 專有的）。
import { tr, pickLang, acceptLang } from '../../cli/lib/i18n.mjs';

export const STATUS = { 'unauthenticated': 401, 'permission-denied': 403, 'not-found': 404, 'invalid-argument': 400, 'aborted': 409, 'already-exists': 409,
  'length-required': 411, 'too-large': 413, 'resource-exhausted': 507, 'unavailable': 503 };   // 後面四個是影片（videos.mjs）用的
/** 會直接變成回應的錯誤：{ error: { code, message, index? } }。index 是「第幾項」出的問題（從 0 算） */
export class HttpError extends Error {
  constructor(code, message, extra) { super(message); this.code = code; this.status = STATUS[code] || 500; if (extra) Object.assign(this, extra); }
}
export const err = (code, message, extra) => new HttpError(code, message, extra);

const BASE_HEADERS = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' };
const withHeaders = (base, extra) => { const h = new Headers(base); for (const [k, v] of extra || []) h.append(k, v); return h; };
/** JSON 回應。headers 是 [[名字, 值], …]（同一個名字可以有好幾個，例如 set-cookie） */
export const json = (data, status = 200, headers) => jsonText(JSON.stringify(data), status, headers);
/** 已經是 JSON 文字的回應（讀資料的時候直接把資料庫裡的 JSON 接起來，不用拆開再包一次） */
export const jsonText = (text, status = 200, headers) => new Response(text, { status, headers: withHeaders({ 'content-type': 'application/json; charset=utf-8', ...BASE_HEADERS }, headers) });
export const redirect = (location, headers) => new Response(null, { status: 302, headers: withHeaders({ location, ...BASE_HEADERS }, headers) });
/** 錯誤的回應。message 照 lang 翻（D23：程式裡寫的是中文，zh 就原樣） */
export const errorResponse = (e, lang) => json({ error: { code: e.code, message: tr(e.message, lang), ...(Number.isInteger(e.index) ? { index: e.index } : {}) } }, e.status || 500);
export const internalError = lang => json({ error: { code: 'internal', message: tr('伺服器出了問題，請稍後再試。', lang) } }, 500);

export const b64u = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const b64uText = text => b64u(new TextEncoder().encode(text));
export const unb64uText = t => { const s = atob(String(t).replace(/-/g, '+').replace(/_/g, '/')); return new TextDecoder().decode(Uint8Array.from(s, c => c.charCodeAt(0))); };
/** 猜不到的亂碼（預設 32 個位元組，寫成網址可以用的字） */
export const randomToken = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
const digest = async text => new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(String(text))));
/** 存進資料庫的是雜湊，不是原本的通行證 */
export const sha256hex = async text => [...await digest(text)].map(b => b.toString(16).padStart(2, '0')).join('');
export const sha256b64u = async text => b64u(await digest(text));
/** 用一把鑰匙簽名（HMAC-SHA256），別人改過內容就對不上 */
export async function hmac(keyText, text) {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(String(keyText)), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64u(new Uint8Array(await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(String(text)))));
}
/** 新文件的代號：20 個英數字 */
export function autoId() {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  let out = '';
  while (out.length < 20) for (const b of crypto.getRandomValues(new Uint8Array(40))) { if (b < 248 && out.length < 20) out += A[b % 62]; }
  return out;
}
/** 比對兩個字串，花的時間不隨「第幾個字開始不一樣」而變 */
export function sameText(a, b) {
  a = String(a); b = String(b);
  let d = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) d |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  return d === 0;
}
export const utf8Length = text => new TextEncoder().encode(text).length;
export const sleep = ms => new Promise(r => setTimeout(r, ms));

/** 是不是這台電腦自己（127.0.0.1、localhost）：測試用的登入和測試用的 Google 位址只在這裡才認 */
export const isLoopback = host => /^(127\.0\.0\.1|localhost|\[::1\])$/.test(String(host || ''));
export function cookiesOf(request) {
  const out = new Map();
  for (const part of String(request.headers.get('cookie') || '').split(';')) {
    const i = part.indexOf('='); if (i < 0) continue;
    const k = part.slice(0, i).trim(); if (k && !out.has(k)) out.set(k, part.slice(i + 1).trim());
  }
  return out;
}
/* 語言（D23）：網址的 ?lang= → 網頁存的 cookie（hg_lang，網頁換語言時寫）→ 瀏覽器的 Accept-Language。
   都沒有（指令列、程式直接呼叫，Accept-Language 是 * 或沒送）就用 fallback：API 照舊回中文，網頁頁面用英文 */
export const LANG_COOKIE = 'hg_lang';
export function requestLang(request, fallback = 'zh') {
  let q = null; try { q = pickLang(new URL(request.url).searchParams.get('lang')); } catch (e) { /* 網址壞了就不看 */ }
  return q || pickLang(cookiesOf(request).get(LANG_COOKIE)) || acceptLang(request.headers.get('accept-language')) || fallback;
}
export function cookie(name, value, { maxAge, path = '/', secure = true } = {}) {
  return `${name}=${value}; Path=${path}; HttpOnly; SameSite=Lax${secure ? '; Secure' : ''}${maxAge != null ? `; Max-Age=${maxAge}` : ''}`;
}
/** cookie 要不要加 Secure：只有在這台電腦上用 http 測試的時候不加 */
export const secureFor = url => !(url.protocol === 'http:' && isLoopback(url.hostname));

export const isMap = v => v !== null && typeof v === 'object' && !Array.isArray(v);
export const has = (o, k) => Object.prototype.hasOwnProperty.call(o, k);
export function deepEqual(a, b) {
  if (a === b) return true;
  if (a == null || b == null || typeof a !== 'object' || typeof b !== 'object') return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length && a.every((x, i) => deepEqual(x, b[i]));
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every(k => has(b, k) && deepEqual(a[k], b[k]));
}
/** 某個時區的「今天」：YYYY-MM-DD */
export function todayIn(timeZone) {
  const fmt = tz => new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  try { return fmt(timeZone || 'Asia/Taipei'); } catch (e) { return fmt('Asia/Taipei'); }
}

export const MAX_BODY = 1024 * 1024;   // 一次送上來的內容最多 1 MiB
const isJsonType = request => /^application\/json\b/i.test(request.headers.get('content-type') || '');
/** 讀 JSON 內容；不是 JSON、太大、不是物件都是 invalid-argument */
export async function readJson(request, maxBytes = MAX_BODY) {
  if (!isJsonType(request)) throw err('invalid-argument', '內容要是 JSON（Content-Type: application/json）。');
  const tooBig = () => err('invalid-argument', `一次送的內容太大了（上限 ${maxBytes} 個位元組）。請分成幾次送。`);
  if (Number(request.headers.get('content-length') || 0) > maxBytes) throw tooBig();
  const buf = await request.arrayBuffer();
  if (buf.byteLength > maxBytes) throw tooBig();
  try { const v = JSON.parse(new TextDecoder().decode(buf) || '{}'); if (isMap(v)) return v; } catch (e) { /* 下面一起回報 */ }
  throw err('invalid-argument', '內容不是 JSON 物件。');
}
/**
 * 擋別的網站借用瀏覽器裡的登入狀態：用 cookie 登入的請求，只要不是 GET，
 * 一定要是 JSON（別的網站沒辦法不先問過就送 JSON），而且瀏覽器有帶 Origin 的話，要是這個網站自己。
 */
export function checkSameSite(request) {
  const origin = request.headers.get('origin');
  if (origin && origin !== new URL(request.url).origin) throw err('permission-denied', '這個請求不是從 HomeGym家裡健身 的網頁送出來的。');
  if (!isJsonType(request)) throw err('invalid-argument', '內容要是 JSON（Content-Type: application/json）。');
}

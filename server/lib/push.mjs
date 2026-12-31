// 把一則通知推給一台裝置（Web Push）。只用瀏覽器和 Workers 都有的加密功能，不用裝東西。
//   內容用那台裝置的公鑰加密（RFC 8291、RFC 8188 的 aes128gcm）：中間經過的 Apple、Google、Mozilla 看不到寫了什麼
//   網站的身分用自己的鑰匙簽名（VAPID，RFC 8292）

import { b64u, b64uText } from './util.mjs';

const enc = t => new TextEncoder().encode(t), S = () => crypto.subtle, EC = { name: 'ECDH', namedCurve: 'P-256' }, SIG = { name: 'ECDSA', namedCurve: 'P-256' };
export const unb64u = t => { const s = atob(String(t).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(s, c => c.charCodeAt(0)); };
const join = (...a) => { const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { out.set(x, i); i += x.length; } return out; };
async function hkdf(salt, key, info, n) {
  const k = await S().importKey('raw', key, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await S().deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, n * 8));
}

/** 推得到的只有這幾家的推送服務：推送網址是瀏覽器給的，別的網址不收（不然可以叫這個伺服器去連任何地方） */
const HOSTS = [/^fcm\.googleapis\.com$/, /^jmt17\.google\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)notify\.windows\.com$/];
export function endpointOk(text, extra = '') {
  let u; try { u = new URL(String(text)); } catch (e) { return false; }
  if (extra && extra === u.host) return true;   // 測試用的假推送服務（只有本機的測試會設）
  return u.protocol === 'https:' && !u.port && !u.username && !u.password && u.href.length <= 1000 && HOSTS.some(r => r.test(u.hostname));
}

/** 加密一則內容。test 只有測試會給（固定的鹽和鑰匙，核對 RFC 8291 的例子） */
export async function encrypt(text, p256dh, auth, test) {
  const ua = unb64u(p256dh), secret = unb64u(auth), salt = test ? test.salt : crypto.getRandomValues(new Uint8Array(16));
  const pair = test ? test.pair : await S().generateKey(EC, true, ['deriveBits']);
  const me = new Uint8Array(await S().exportKey('raw', pair.publicKey));
  const shared = new Uint8Array(await S().deriveBits({ name: 'ECDH', public: await S().importKey('raw', ua, EC, false, []) }, pair.privateKey, 256));
  const ikm = await hkdf(secret, shared, join(enc('WebPush: info\0'), ua, me), 32);
  const key = await S().importKey('raw', await hkdf(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, ikm, enc('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await S().encrypt({ name: 'AES-GCM', iv }, key, join(enc(text), new Uint8Array([2]))));
  return join(salt, new Uint8Array([0, 0, 16, 0, me.length]), me, body);   // 開頭：鹽、一段 4096、公鑰多長、公鑰
}

/** 產生一把網站的鑰匙：{ pub, jwk } */
export async function newVapid() {
  const p = await S().generateKey(SIG, true, ['sign', 'verify']);
  return { pub: b64u(new Uint8Array(await S().exportKey('raw', p.publicKey))), jwk: await S().exportKey('jwk', p.privateKey) };
}
/** 推送的時候帶的簽名。同一次排程、同一家推送服務用同一個（cache） */
export async function vapidHeader(vapid, endpoint, origin, cache = new Map(), now = Date.now()) {
  const aud = new URL(endpoint).origin, id = aud + ' ' + origin;
  if (!cache.has(id)) {
    const key = await S().importKey('jwk', vapid.jwk, SIG, false, ['sign']);
    const text = b64uText(JSON.stringify({ typ: 'JWT', alg: 'ES256' })) + '.' + b64uText(JSON.stringify({ aud, exp: Math.floor(now / 1000) + 12 * 3600, sub: origin }));
    cache.set(id, text + '.' + b64u(new Uint8Array(await S().sign({ name: 'ECDSA', hash: 'SHA-256' }, key, enc(text)))));
  }
  return `vapid t=${cache.get(id)}, k=${vapid.pub}`;
}

/** 推一則。回傳 'ok'、'gone'（這台裝置不收了，可以刪掉）或 'fail' */
export async function push(vapid, dev, message, { topic, ttl = 7200, cache } = {}) {
  const body = await encrypt(JSON.stringify(message), dev.p256dh, dev.auth);
  const headers = { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: String(ttl), urgency: 'high', ...(topic ? { topic } : {}), authorization: await vapidHeader(vapid, dev.endpoint, dev.origin, cache) };
  try {
    const r = await fetch(dev.endpoint, { method: 'POST', headers, body, redirect: 'manual', signal: AbortSignal.timeout(10000) });
    if (r.status === 404 || r.status === 410) return 'gone';
    if (r.ok) return 'ok';
    console.error('推送沒有成功', new URL(dev.endpoint).hostname, r.status);
  } catch (e) { console.error('推送沒有成功', new URL(dev.endpoint).hostname, e && e.name); }
  return 'fail';
}

// 封條：這個 connector 不存任何資料，所有要記住的東西（登記過的應用程式、登入的請求、授權碼、通行證）
// 都是「用 SECRET 加密過的一小段 JSON」，交給對方保管，拿回來時解得開才算數。
// 只用瀏覽器／Workers／Node 都有的 WebCrypto：AES-256-GCM，金鑰 = HKDF-SHA256(SECRET, 用途)。
const te = new TextEncoder(), td = new TextDecoder();

export const b64u = bytes => { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
export const unb64u = text => {
  const t = String(text).replace(/-/g, '+').replace(/_/g, '/'), s = atob(t + '='.repeat((4 - t.length % 4) % 4));
  const out = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i); return out;
};
export const sha256u = async text => b64u(new Uint8Array(await crypto.subtle.digest('SHA-256', te.encode(String(text)))));

/* 用途 → 前綴（看前綴就知道拿錯東西了；真正擋住的是每個用途各有一把金鑰） */
export const KINDS = { client: 'hgc_', request: 'hgq_', code: 'hga_', access: 'hgt_', refresh: 'hgr_' };

const keys = new Map();   // SECRET + 用途 → 金鑰（同一個執行環境裡重複使用）
async function keyFor(secret, kind) {
  const id = kind + '\u0000' + secret;
  if (!keys.has(id)) {
    keys.set(id, (async () => {
      const base = await crypto.subtle.importKey('raw', te.encode(secret), 'HKDF', false, ['deriveKey']);
      return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(32), info: te.encode('home-gym-connector/' + kind) }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
    })());
  }
  return keys.get(id);
}

/** 封起來。ttlSec 有給的話，過了這麼多秒就打不開；now 是毫秒 */
export async function seal(secret, kind, data, ttlSec, now = Date.now()) {
  const body = ttlSec ? { ...data, exp: Math.floor(now / 1000) + Math.floor(ttlSec) } : { ...data };
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData: te.encode(kind) }, await keyFor(secret, kind), te.encode(JSON.stringify(body))));
  const all = new Uint8Array(iv.length + ct.length); all.set(iv); all.set(ct, iv.length);
  return KINDS[kind] + b64u(all);
}

/** 打開。回傳 { data } 或 { error: 'invalid' | 'expired' }（被改過、不是這個用途、不是這把 SECRET 封的，都是 invalid） */
export async function unseal(secret, kind, text, now = Date.now()) {
  const pre = KINDS[kind];
  if (typeof text !== 'string' || !text.startsWith(pre) || text.length > 16000) return { error: 'invalid' };
  try {
    const all = unb64u(text.slice(pre.length));
    if (all.length < 12 + 16 + 2) return { error: 'invalid' };
    const pt = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: all.slice(0, 12), additionalData: te.encode(kind) }, await keyFor(secret, kind), all.slice(12));
    const data = JSON.parse(td.decode(pt));
    if (!data || typeof data !== 'object') return { error: 'invalid' };
    if (data.exp != null && !(Number(data.exp) > now / 1000)) return { error: 'expired' };
    return { data };
  } catch (e) { return { error: 'invalid' }; }
}

/** 不驗簽，只把 JWT 中間那段讀出來（通行證是剛從 Firebase 拿到的，這裡只是要看到期時間和名字） */
export function jwtClaims(token) {
  try { return JSON.parse(td.decode(unb64u(String(token).split('.')[1]))) || {}; } catch (e) { return {}; }
}

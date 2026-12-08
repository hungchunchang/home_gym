// 連雲端的那一部分：換通行證、用 Firestore 的 REST 介面讀寫。
// 這個檔案不碰檔案系統、不用 Node 專有的東西（只用 fetch、URL、TextDecoder、atob、globalThis.crypto），
// 所以指令列工具（cli/home-gym.mjs）和放在網路上的連接器（connector/）用的是同一份。
// 登入資料放哪裡、怎麼存，是各自的事：指令列工具的在 api.mjs。

/** 帶著代碼的錯誤：permission-denied、not-signed-in、network、not-found、bad-config、invalid… */
export function fail(code, message, details) {
  const e = new Error(message);
  e.code = code;
  if (details) e.details = details;
  return e;
}

/** 從「雲端設定.js」的文字裡把 apiKey、projectId 找出來（那是一個 JS 檔：window.FB_CONFIG = { apiKey: "…", projectId: "…" }） */
export function parseConfigJs(text) {
  const pick = k => { const m = new RegExp(`["']?${k}["']?\\s*:\\s*(["'\`])((?:(?!\\1).)*)\\1`).exec(String(text || '')); return m ? m[2].trim() : ''; };
  const apiKey = pick('apiKey'), projectId = pick('projectId');
  return apiKey && projectId ? { apiKey, projectId } : null;
}

async function http(url, init) {
  try { return await fetch(url, init); }
  catch (e) { throw fail('network', '連不上雲端，請確認網路。'); }
}
/** 雲端回的錯誤訊息裡可能帶著專案的名字或金鑰：拿掉再給人看 */
function scrub(msg, secrets) {
  let t = String(msg || '');
  for (const secret of secrets || []) if (secret) t = t.split(secret).join('…');
  return t;
}

/** 通行證（JWT）中間那一段的內容。這裡不驗簽章：它是剛從 Google 直接拿到的 */
export function jwtPayload(token) {
  try {
    const b64 = String(token).split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bin = atob(b64 + '='.repeat((4 - b64.length % 4) % 4));
    return JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, c => c.charCodeAt(0))));
  } catch (e) { return {}; }
}

/**
 * 用長期的憑證換一張短期的通行證。
 * emuAuth：測試用的本機模擬器（'host:port'）；平常不給，連 Google。
 * 回傳 { idToken, refreshToken, uid, expiresIn（秒）, exp（到期的時間，毫秒） }
 */
export async function exchangeRefresh({ site, config, refreshToken, emuAuth }) {
  const url = `${emuAuth ? `http://${emuAuth}/securetoken.googleapis.com` : 'https://securetoken.googleapis.com'}/v1/token?key=${encodeURIComponent(config.apiKey)}`;
  const res = await http(url, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(site ? { referer: site + '/' } : {}) },   // 金鑰可能限定只有自己的網站能用
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }).toString(),
  });
  let j = null; try { j = await res.json(); } catch (e) { /* 不是 JSON */ }
  if (!res.ok || !j || !j.id_token) {
    const msg = j && j.error && (j.error.message || j.error.status) || `HTTP ${res.status}`;
    if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND|INVALID_GRANT|MISSING_REFRESH_TOKEN/i.test(msg)) throw fail('not-signed-in', '登入已經失效，請重新執行：home-gym login');
    throw fail('auth', `換不到通行證（${scrub(String(msg).replace(/key=[^&\s]+/g, 'key=…'), [config.apiKey, config.projectId])}）。`);
  }
  const expiresIn = Number(j.expires_in) || 3600;
  return { idToken: j.id_token, refreshToken: j.refresh_token || refreshToken, uid: j.user_id, expiresIn, exp: Date.now() + expiresIn * 1000 };
}

/* ---------- Firestore 的值：一般的 JS 值 ↔ REST 的寫法 ---------- */
export function toValue(v) {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isSafeInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (typeof v === 'string') return { stringValue: v };
  if (v instanceof Date) return { timestampValue: v.toISOString() };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(toValue) } };
  if (typeof v === 'object') return { mapValue: { fields: toFields(v) } };
  throw fail('invalid', `這種值不能存進雲端：${typeof v}`);
}
export const toFields = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined).map(([k, v]) => [k, toValue(v)]));
export function fromValue(v) {
  if (!v || typeof v !== 'object') return null;
  if ('nullValue' in v) return null;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('stringValue' in v) return v.stringValue;
  if ('timestampValue' in v) return v.timestampValue;                      // ISO 字串
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(fromValue);
  if ('mapValue' in v) return fromFields(v.mapValue.fields);
  if ('referenceValue' in v) return v.referenceValue;
  if ('bytesValue' in v) return v.bytesValue;
  if ('geoPointValue' in v) return v.geoPointValue;
  return null;
}
export const fromFields = f => Object.fromEntries(Object.entries(f || {}).map(([k, v]) => [k, fromValue(v)]));

/** 文件的名字：跟網頁一樣（cloudDocId）。放進 REST 的網址時還要再編碼一次，下面的 urlPath 會做 */
export const docId = id => encodeURIComponent(String(id)).replace(/\./g, '%2E');
/** 新文件用的隨機名字（20 個英數字，跟 Firestore 自己產生的一樣長） */
export function autoId() {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const c = globalThis.crypto;
  let out = '';
  while (out.length < 20) {
    const bytes = new Uint8Array(40);
    if (c && c.getRandomValues) c.getRandomValues(bytes); else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);   // 很舊的環境才會走到這裡
    for (const b of bytes) { if (b < 248 && out.length < 20) out += A[b % 62]; }
  }
  return out;
}
const segs = p => String(p).split('/').filter(Boolean);
const urlPath = p => segs(p).map(encodeURIComponent).join('/');
const fieldPath = f => /^[A-Za-z_][A-Za-z0-9_]*$/.test(f) ? f : '`' + String(f).replace(/\\/g, '\\\\').replace(/`/g, '\\`') + '`';

function restError(status, j, secrets) {
  const st = j && j.error && j.error.status || '', msg = scrub(j && j.error && j.error.message, secrets);
  if (status === 403 || st === 'PERMISSION_DENIED') return fail('permission-denied', '沒有權限（不在名單裡、看不到這個人，或這件事不是你能做的）。');
  if (status === 401 || st === 'UNAUTHENTICATED') return fail('unauthenticated', '登入已經失效，請重新執行：home-gym login');
  if (status === 404 || st === 'NOT_FOUND') return fail('not-found', '找不到這筆資料。');
  if (status === 400 || st === 'INVALID_ARGUMENT' || st === 'FAILED_PRECONDITION') return fail('invalid', `雲端不接受這個請求（${msg || status}）。`);
  return fail('cloud', `雲端回報錯誤（${st || status}${msg ? '：' + msg : ''}）。`);
}

const pad = n => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

/**
 * 開始用雲端：用某一個人的通行證讀寫（雲端的存取規則照常管著）。
 *   getIdToken(force)  給一張通行證；force 是 true 的時候要換一張新的（上一張被雲端說過期了）
 *   emuFs              測試用的本機模擬器（'host:port'）；平常不給
 *   today              「今天」是哪一天（() => 'YYYY-MM-DD'）；不給就用這台機器的日期
 *   apiKey             只用來把它從錯誤訊息裡拿掉（可以不給）
 * 回傳的東西：
 *   uid、email、name、site、projectId、today()
 *   getDoc(path)                       → 那份文件的內容（一般的 JS 物件），沒有就是 null
 *   listDocs(collectionPath)           → [{ id, data }]（全部，會自己翻頁）
 *   query(collectionPath, field, op, value) → [{ id, data }]；op 是 '==' 或 'array-contains'
 *   commit(writes)                     → 一次送出（全部成功或全部不動）。writes 的每一項是：
 *       { set: path, data, serverTime: ['_s'] }                      整份寫上去（原本有的整份換掉）
 *       { update: path, data, serverTime?, arrayUnion?, arrayRemove? } 只改這幾個欄位（文件要已經存在）
 *       { delete: path }
 */
export function makeSession({ uid, email, name, site, projectId, getIdToken, emuFs, today, apiKey }) {
  const db = `projects/${projectId}/databases/(default)`;
  const base = `${emuFs ? `http://${emuFs}` : 'https://firestore.googleapis.com'}/v1/${db}`;
  const secrets = [apiKey, projectId];
  async function call(method, url, body) {
    for (let attempt = 0; ; attempt++) {
      const res = await http(url, { method, headers: { authorization: 'Bearer ' + await getIdToken(attempt > 0), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      if (res.status === 401 && attempt === 0) continue;   // 通行證剛好過期：換一張再試一次
      let j = null; try { j = await res.json(); } catch (e) { /* 沒有內容 */ }
      return { status: res.status, ok: res.ok, j };
    }
  }
  const docName = p => `${db}/documents/${segs(p).join('/')}`;
  const out = d => ({ id: d.name.split('/').pop(), data: fromFields(d.fields) });

  async function getDoc(p) {
    const r = await call('GET', `${base}/documents/${urlPath(p)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw restError(r.status, r.j, secrets);
    return fromFields(r.j.fields);
  }
  async function listDocs(p) {
    const all = []; let pageToken = '';
    do {
      const r = await call('GET', `${base}/documents/${urlPath(p)}?pageSize=300${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`);
      if (!r.ok) throw restError(r.status, r.j, secrets);
      for (const d of r.j.documents || []) all.push(out(d));
      pageToken = r.j.nextPageToken || '';
    } while (pageToken);
    return all;
  }
  async function query(p, field, op, value) {
    const OPS = { '==': 'EQUAL', 'array-contains': 'ARRAY_CONTAINS' };
    if (!OPS[op]) throw fail('invalid', `不支援的比較方式：${op}`);
    const parts = segs(p), collectionId = parts.pop(), parent = parts.length ? '/' + parts.map(encodeURIComponent).join('/') : '';
    const r = await call('POST', `${base}/documents${parent}:runQuery`, { structuredQuery: { from: [{ collectionId }], where: { fieldFilter: { field: { fieldPath: fieldPath(field) }, op: OPS[op], value: toValue(value) } } } });
    if (!r.ok) throw restError(r.status, Array.isArray(r.j) ? r.j[0] : r.j, secrets);
    const rows = Array.isArray(r.j) ? r.j : [];
    const bad = rows.find(x => x && x.error);
    if (bad) throw restError(bad.error.code === 403 ? 403 : 0, bad, secrets);
    return rows.filter(x => x && x.document).map(x => out(x.document));
  }
  function toWrite(w) {
    const transforms = (w.serverTime || []).map(f => ({ fieldPath: fieldPath(f), setToServerValue: 'REQUEST_TIME' }));
    if (w.delete) return { delete: docName(w.delete) };
    if (w.set) return { update: { name: docName(w.set), fields: toFields(w.data || {}) }, ...(transforms.length ? { updateTransforms: transforms } : {}) };
    if (w.update) {
      for (const [f, vals] of Object.entries(w.arrayUnion || {})) transforms.push({ fieldPath: fieldPath(f), appendMissingElements: { values: vals.map(toValue) } });
      for (const [f, vals] of Object.entries(w.arrayRemove || {})) transforms.push({ fieldPath: fieldPath(f), removeAllFromArray: { values: vals.map(toValue) } });
      return { update: { name: docName(w.update), fields: toFields(w.data || {}) }, updateMask: { fieldPaths: Object.keys(w.data || {}).map(fieldPath) }, currentDocument: { exists: true }, ...(transforms.length ? { updateTransforms: transforms } : {}) };
    }
    throw fail('invalid', '寫入的每一項要有 set、update 或 delete。');
  }
  async function commit(writes) {
    const list = (writes || []).map(toWrite);
    for (let i = 0; i < list.length; i += 400) {   // 一次最多送 400 筆
      const r = await call('POST', `${base}/documents:commit`, { writes: list.slice(i, i + 400) });
      if (!r.ok) throw restError(r.status, r.j, secrets);
    }
    return { written: list.length };
  }
  return { uid, email: email || '', name: name || '', site: site || '', projectId, today: typeof today === 'function' ? today : localToday, getDoc, listDocs, query, commit };
}

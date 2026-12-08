// 指令列工具的連線部分：登入資料放哪裡、換通行證、用 Firestore 的 REST 介面讀寫。
// 這個工具等於「同一個帳號的另一台裝置」：用的是那個人自己的通行證，雲端的存取規則照常管著。
// 只用 Node 內建的東西（fetch、fs、crypto），不用另外安裝套件。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');            // 專案資料夾（cli/ 的上一層）
const CONFIG_FILE = '雲端設定.js';

/** 帶著代碼的錯誤：permission-denied、not-signed-in、network、not-found、bad-config、invalid… */
export function fail(code, message, details) {
  const e = new Error(message);
  e.code = code;
  if (details) e.details = details;
  return e;
}

/* ---------- 登入資料放哪裡 ---------- */
export const configDir = () => process.env.HOME_GYM_CONFIG_DIR || path.join(os.homedir(), '.config', 'home-gym');
export const authPath = () => path.join(configDir(), 'auth.json');
export function readAuth() {
  try { const a = JSON.parse(fs.readFileSync(authPath(), 'utf8')); return a && a.refreshToken && a.config && a.uid ? a : null; }
  catch (e) { return null; }
}
/** 存起來：資料夾只有自己進得去（700），檔案只有自己讀得到（600） */
export function writeAuth(a) {
  const dir = configDir();
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  try { fs.chmodSync(dir, 0o700); } catch (e) { /* 不是自己的資料夾就算了 */ }
  const tmp = path.join(dir, `auth.json.${process.pid}.tmp`);
  fs.writeFileSync(tmp, JSON.stringify(a, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(tmp, authPath());
  try { fs.chmodSync(authPath(), 0o600); } catch (e) { /* ignore */ }
}
export function clearAuth() { try { fs.unlinkSync(authPath()); return true; } catch (e) { return false; } }

/* ---------- Firebase 專案的設定（apiKey、projectId）從哪裡來 ---------- */
/** 從「雲端設定.js」的文字裡把 apiKey、projectId 找出來（那是一個 JS 檔：window.FB_CONFIG = { apiKey: "…", projectId: "…" }） */
export function parseConfigJs(text) {
  const pick = k => { const m = new RegExp(`["']?${k}["']?\\s*:\\s*(["'\`])((?:(?!\\1).)*)\\1`).exec(String(text || '')); return m ? m[2].trim() : ''; };
  const apiKey = pick('apiKey'), projectId = pick('projectId');
  return apiKey && projectId ? { apiKey, projectId } : null;
}
function localConfig() {
  try { return parseConfigJs(fs.readFileSync(path.join(REPO, CONFIG_FILE), 'utf8')); } catch (e) { return null; }
}
const cleanSite = s => String(s || '').trim().replace(/#.*$/, '').replace(/\/+$/, '');
/** 網站的網址和專案設定。順序：--site → 環境變數 HOME_GYM_SITE → 專案資料夾裡的「雲端設定.js」（網址就是 https://<專案>.web.app） */
export async function resolveSite(siteArg) {
  let site = cleanSite(siteArg || process.env.HOME_GYM_SITE);
  let config = null;
  if (process.env.HOME_GYM_FB_CONFIG) {
    try { const j = JSON.parse(process.env.HOME_GYM_FB_CONFIG); if (j && j.apiKey && j.projectId) config = { apiKey: String(j.apiKey), projectId: String(j.projectId) }; } catch (e) { /* 下面會報錯 */ }
    if (!config) throw fail('bad-config', 'HOME_GYM_FB_CONFIG 要是一段 JSON，裡面有 apiKey 和 projectId。');
  }
  if (!site) {
    const local = config || localConfig();
    if (!local) throw fail('bad-config', '不知道網站的網址。請用 --site 指定，例如：home-gym login --site https://你的網站');
    config = config || local;
    site = `https://${local.projectId}.web.app`;
  }
  if (!/^https?:\/\/[^/\s]+/.test(site)) throw fail('bad-config', `網址要以 http:// 或 https:// 開頭（收到的是 ${site}）。`);
  if (!config) {
    let res;
    try { res = await fetch(`${site}/${encodeURIComponent(CONFIG_FILE)}`, { redirect: 'follow' }); }
    catch (e) { throw fail('network', `連不上 ${new URL(site).host}，請確認網址和網路。`); }
    if (!res.ok) throw fail('bad-config', `在這個網址找不到「${CONFIG_FILE}」（HTTP ${res.status}）。請確認 --site 是運動筆記的網址。`);
    config = parseConfigJs(await res.text());
    if (!config) throw fail('bad-config', `「${CONFIG_FILE}」裡找不到 apiKey 和 projectId。`);
  }
  return { site, config };
}

/* ---------- 連到哪裡（平常是 Google；測試時用環境變數換成本機的模擬器） ---------- */
function endpoints(config) {
  const emuAuth = process.env.HOME_GYM_EMU_AUTH, emuFs = process.env.HOME_GYM_EMU_FS;
  const db = `projects/${config.projectId}/databases/(default)`;
  return {
    token: `${emuAuth ? `http://${emuAuth}/securetoken.googleapis.com` : 'https://securetoken.googleapis.com'}/v1/token?key=${encodeURIComponent(config.apiKey)}`,
    fs: `${emuFs ? `http://${emuFs}` : 'https://firestore.googleapis.com'}/v1/${db}`,
    db,
  };
}
async function http(url, init) {
  try { return await fetch(url, init); }
  catch (e) { throw fail('network', '連不上雲端，請確認網路。'); }
}
/** 通行證（JWT）中間那一段的內容。這裡不驗簽章：它是剛從 Google 直接拿到的 */
export function jwtPayload(token) {
  try { return JSON.parse(Buffer.from(String(token).split('.')[1], 'base64url').toString('utf8')); } catch (e) { return {}; }
}
/** 用長期的憑證換一張短期的通行證。回傳 { idToken, refreshToken, uid, exp（毫秒） } */
export async function exchangeRefresh({ site, config, refreshToken }) {
  const res = await http(endpoints(config).token, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(site ? { referer: site + '/' } : {}) },   // 金鑰可能限定只有自己的網站能用
    body: new URLSearchParams({ grant_type: 'refresh_token', refresh_token: refreshToken }).toString(),
  });
  let j = null; try { j = await res.json(); } catch (e) { /* 不是 JSON */ }
  if (!res.ok || !j || !j.id_token) {
    const msg = j && j.error && (j.error.message || j.error.status) || `HTTP ${res.status}`;
    if (/TOKEN_EXPIRED|INVALID_REFRESH_TOKEN|USER_DISABLED|USER_NOT_FOUND|INVALID_GRANT|MISSING_REFRESH_TOKEN/i.test(msg)) throw fail('not-signed-in', '登入已經失效，請重新執行：home-gym login');
    throw fail('auth', `換不到通行證（${scrub(String(msg).replace(/key=[^&\s]+/g, 'key=…'), config)}）。`);
  }
  return { idToken: j.id_token, refreshToken: j.refresh_token || refreshToken, uid: j.user_id, exp: Date.now() + (Number(j.expires_in) || 3600) * 1000 };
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
  let out = '';
  while (out.length < 20) for (const b of crypto.randomBytes(40)) { if (b < 248 && out.length < 20) out += A[b % 62]; }
  return out;
}
const segs = p => String(p).split('/').filter(Boolean);
const urlPath = p => segs(p).map(encodeURIComponent).join('/');
const fieldPath = f => /^[A-Za-z_][A-Za-z0-9_]*$/.test(f) ? f : '`' + String(f).replace(/\\/g, '\\\\').replace(/`/g, '\\`') + '`';

/** 雲端回的錯誤訊息裡可能帶著專案的名字或金鑰：拿掉再給人看 */
function scrub(msg, config) {
  let t = String(msg || '');
  for (const secret of [config && config.apiKey, config && config.projectId]) if (secret) t = t.split(secret).join('…');
  return t;
}
function restError(status, j, config) {
  const st = j && j.error && j.error.status || '', msg = scrub(j && j.error && j.error.message, config);
  if (status === 403 || st === 'PERMISSION_DENIED') return fail('permission-denied', '沒有權限（不在名單裡、看不到這個人，或這件事不是你能做的）。');
  if (status === 401 || st === 'UNAUTHENTICATED') return fail('unauthenticated', '登入已經失效，請重新執行：home-gym login');
  if (status === 404 || st === 'NOT_FOUND') return fail('not-found', '找不到這筆資料。');
  if (status === 400 || st === 'INVALID_ARGUMENT' || st === 'FAILED_PRECONDITION') return fail('invalid', `雲端不接受這個請求（${msg || status}）。`);
  return fail('cloud', `雲端回報錯誤（${st || status}${msg ? '：' + msg : ''}）。`);
}

/**
 * 開始用雲端。回傳的東西：
 *   uid、email、name、site、projectId
 *   getDoc(path)                       → 那份文件的內容（一般的 JS 物件），沒有就是 null
 *   listDocs(collectionPath)           → [{ id, data }]（全部，會自己翻頁）
 *   query(collectionPath, field, op, value) → [{ id, data }]；op 是 '==' 或 'array-contains'
 *   commit(writes)                     → 一次送出（全部成功或全部不動）。writes 的每一項是：
 *       { set: path, data, serverTime: ['_s'] }                      整份寫上去（原本有的整份換掉）
 *       { update: path, data, serverTime?, arrayUnion?, arrayRemove? } 只改這幾個欄位（文件要已經存在）
 *       { delete: path }
 */
export function openSession() {
  const auth = readAuth();
  if (!auth) throw fail('not-signed-in', '還沒登入。請先執行：home-gym login');
  const ep = endpoints(auth.config);
  let state = auth;
  async function token(force) {
    if (!force && state.idToken && state.idTokenExp && state.idTokenExp - Date.now() > 120000) return state.idToken;
    const fresh = readAuth();   // 別的指令可能剛換過
    if (fresh && fresh.uid === state.uid) state = fresh;
    if (!force && state.idToken && state.idTokenExp && state.idTokenExp - Date.now() > 120000) return state.idToken;
    const t = await exchangeRefresh(state);
    if (t.uid && t.uid !== state.uid) throw fail('not-signed-in', '登入資料對不上，請重新執行：home-gym login');
    state = { ...state, refreshToken: t.refreshToken, idToken: t.idToken, idTokenExp: t.exp };
    writeAuth(state);
    return state.idToken;
  }
  async function call(method, url, body) {
    for (let attempt = 0; ; attempt++) {
      const res = await http(url, { method, headers: { authorization: 'Bearer ' + await token(attempt > 0), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined });
      if (res.status === 401 && attempt === 0) continue;   // 通行證剛好過期：換一張再試一次
      let j = null; try { j = await res.json(); } catch (e) { /* 沒有內容 */ }
      return { status: res.status, ok: res.ok, j };
    }
  }
  const name = p => `${ep.db}/documents/${segs(p).join('/')}`;
  const out = d => ({ id: d.name.split('/').pop(), data: fromFields(d.fields) });

  async function getDoc(p) {
    const r = await call('GET', `${ep.fs}/documents/${urlPath(p)}`);
    if (r.status === 404) return null;
    if (!r.ok) throw restError(r.status, r.j, auth.config);
    return fromFields(r.j.fields);
  }
  async function listDocs(p) {
    const all = []; let pageToken = '';
    do {
      const r = await call('GET', `${ep.fs}/documents/${urlPath(p)}?pageSize=300${pageToken ? '&pageToken=' + encodeURIComponent(pageToken) : ''}`);
      if (!r.ok) throw restError(r.status, r.j, auth.config);
      for (const d of r.j.documents || []) all.push(out(d));
      pageToken = r.j.nextPageToken || '';
    } while (pageToken);
    return all;
  }
  async function query(p, field, op, value) {
    const OPS = { '==': 'EQUAL', 'array-contains': 'ARRAY_CONTAINS' };
    if (!OPS[op]) throw fail('invalid', `不支援的比較方式：${op}`);
    const parts = segs(p), collectionId = parts.pop(), parent = parts.length ? '/' + parts.map(encodeURIComponent).join('/') : '';
    const r = await call('POST', `${ep.fs}/documents${parent}:runQuery`, { structuredQuery: { from: [{ collectionId }], where: { fieldFilter: { field: { fieldPath: fieldPath(field) }, op: OPS[op], value: toValue(value) } } } });
    if (!r.ok) throw restError(r.status, Array.isArray(r.j) ? r.j[0] : r.j, auth.config);
    const rows = Array.isArray(r.j) ? r.j : [];
    const bad = rows.find(x => x && x.error);
    if (bad) throw restError(bad.error.code === 403 ? 403 : 0, bad, auth.config);
    return rows.filter(x => x && x.document).map(x => out(x.document));
  }
  function toWrite(w) {
    const transforms = (w.serverTime || []).map(f => ({ fieldPath: fieldPath(f), setToServerValue: 'REQUEST_TIME' }));
    if (w.delete) return { delete: name(w.delete) };
    if (w.set) return { update: { name: name(w.set), fields: toFields(w.data || {}) }, ...(transforms.length ? { updateTransforms: transforms } : {}) };
    if (w.update) {
      for (const [f, vals] of Object.entries(w.arrayUnion || {})) transforms.push({ fieldPath: fieldPath(f), appendMissingElements: { values: vals.map(toValue) } });
      for (const [f, vals] of Object.entries(w.arrayRemove || {})) transforms.push({ fieldPath: fieldPath(f), removeAllFromArray: { values: vals.map(toValue) } });
      return { update: { name: name(w.update), fields: toFields(w.data || {}) }, updateMask: { fieldPaths: Object.keys(w.data || {}).map(fieldPath) }, currentDocument: { exists: true }, ...(transforms.length ? { updateTransforms: transforms } : {}) };
    }
    throw fail('invalid', '寫入的每一項要有 set、update 或 delete。');
  }
  async function commit(writes) {
    const list = (writes || []).map(toWrite);
    for (let i = 0; i < list.length; i += 400) {   // 一次最多送 400 筆
      const r = await call('POST', `${ep.fs}/documents:commit`, { writes: list.slice(i, i + 400) });
      if (!r.ok) throw restError(r.status, r.j, auth.config);
    }
    return { written: list.length };
  }
  return { uid: auth.uid, email: auth.email || '', name: auth.name || '', site: auth.site || '', projectId: auth.config.projectId, getDoc, listDocs, query, commit };
}

// 指令列工具這一邊的事：登入資料放在這台電腦的哪裡、網站和專案設定從哪裡來、用存著的登入開始連雲端。
// 這個工具等於「同一個帳號的另一台裝置」：用的是那個人自己的通行證，雲端的存取規則照常管著。
// 真正連雲端的程式在 firestore.mjs（那一份不碰檔案，連接器也用它）。只用 Node 內建的東西，不用另外安裝套件。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { fail, parseConfigJs, exchangeRefresh as exchange, makeSession } from './firestore.mjs';

export { fail, parseConfigJs, jwtPayload, toValue, toFields, fromValue, fromFields, docId, autoId, makeSession } from './firestore.mjs';

if (!globalThis.crypto) globalThis.crypto = crypto.webcrypto;   // Node 18：firestore.mjs 產生隨機名字要用

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, '..', '..');            // 專案資料夾（cli/ 的上一層）
const CONFIG_FILE = '雲端設定.js';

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
/** 用長期的憑證換一張短期的通行證。回傳 { idToken, refreshToken, uid, expiresIn（秒）, exp（毫秒） } */
export const exchangeRefresh = a => exchange({ ...a, emuAuth: a.emuAuth || process.env.HOME_GYM_EMU_AUTH || undefined });

/** 用存在這台電腦上的登入開始連雲端（回傳的東西見 firestore.mjs 的 makeSession）。通行證快過期時自己換，換到的存回去 */
export function openSession() {
  const auth = readAuth();
  if (!auth) throw fail('not-signed-in', '還沒登入。請先執行：home-gym login');
  let state = auth;
  async function getIdToken(force) {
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
  return makeSession({ uid: auth.uid, email: auth.email, name: auth.name, site: auth.site, projectId: auth.config.projectId, apiKey: auth.config.apiKey, getIdToken, emuFs: process.env.HOME_GYM_EMU_FS || undefined });
}

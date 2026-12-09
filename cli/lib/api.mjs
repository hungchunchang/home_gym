// 指令列工具這一邊的事：登入資料放在這台電腦的哪裡、運動筆記的網址從哪裡來、用存著的登入開始連雲端。
// 這個工具等於「同一個帳號的另一台裝置」：用的是那個人在網頁上按「允許」拿到的個人通行碼，雲端的存取規則照常管著。
// 真正連雲端的程式在 store.mjs（那一份不碰檔案，別的地方也能用）。只用 Node 內建的東西，不用另外安裝套件。
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { fail, makeSession } from './store.mjs';

export { fail, docId, autoId, makeSession, fetchMe } from './store.mjs';

if (!globalThis.crypto) globalThis.crypto = crypto.webcrypto;   // Node 18：store.mjs 產生隨機名字要用

/* ---------- 登入資料放哪裡 ---------- */
export const configDir = () => process.env.HOME_GYM_CONFIG_DIR || path.join(os.homedir(), '.config', 'home-gym');
export const authPath = () => path.join(configDir(), 'auth.json');
function loadAuth() { try { return JSON.parse(fs.readFileSync(authPath(), 'utf8')); } catch (e) { return null; } }
const usable = a => !!(a && typeof a === 'object' && typeof a.site === 'string' && a.site && a.uid && typeof a.token === 'string' && a.token);
/** 存著的登入：{ site, uid, email, name, token }。沒有、壞了，或是搬家以前那一種舊的，都當作沒登入（null） */
export function readAuth() { const a = loadAuth(); return usable(a) ? a : null; }
/** 沒登入的時候要丟的錯誤。存著的是搬家以前的舊登入資料的話，說清楚要帶新的網址重新登入 */
export function notSignedIn() {
  const a = loadAuth();
  return a && typeof a === 'object' && a.refreshToken && !usable(a)
    ? fail('not-signed-in', '網站搬家了，這台電腦上存的是舊的登入資料，不能用了。請重新登入：home-gym login --site 新的網址')
    : fail('not-signed-in', '還沒登入。請先執行：home-gym login');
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

/* ---------- 運動筆記的網址從哪裡來 ---------- */
const cleanSite = s => String(s || '').trim().replace(/#.*$/, '').replace(/\/+$/, '');
const isLocal = site => { try { return ['localhost', '127.0.0.1', '[::1]'].includes(new URL(site).hostname); } catch (e) { return false; } };
/** 網站的網址。順序：--site → 環境變數 HOME_GYM_SITE → 上次登入存下來的那一個。回傳 { site } */
export async function resolveSite(siteArg) {
  const saved = readAuth();
  const site = cleanSite(siteArg || process.env.HOME_GYM_SITE || (saved && saved.site));
  if (!site) throw fail('bad-config', '不知道 HomeGym家裡健身 的網址。請用 --site 指定，例如：home-gym login --site https://你的網站');
  if (!/^https?:\/\/[^/\s]+/.test(site)) throw fail('bad-config', `網址要以 http:// 或 https:// 開頭（收到的是 ${site}）。`);
  if (/^http:/.test(site) && !isLocal(site)) throw fail('bad-config', `網址要用 https://（收到的是 ${site}）。沒有加密的 http:// 只能用在這台電腦自己（localhost）。`);
  return { site };
}

/** 用存在這台電腦上的登入開始連雲端（回傳的東西見 store.mjs 的 makeSession） */
export function openSession() {
  const a = readAuth();
  if (!a) throw notSignedIn();
  const s = makeSession({ uid: a.uid, email: a.email, name: a.name, site: a.site, token: a.token });
  /* 通行碼被撤銷了（或網站不認得了）：對這台電腦來說就是要重新登入 */
  const again = f => async (...args) => {
    try { return await f(...args); }
    catch (e) { throw e && e.code === 'unauthenticated' ? fail('not-signed-in', '登入已經失效（通行碼被撤銷了，或網站不認得了）。請重新執行：home-gym login') : e; }
  };
  return { ...s, getDoc: again(s.getDoc), listDocs: again(s.listDocs), query: again(s.query), commit: again(s.commit) };
}

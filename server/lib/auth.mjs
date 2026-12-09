// 「這個請求是誰送的」：瀏覽器的登入狀態（cookie）和個人通行碼（給指令列工具用的）。
// 資料庫裡存的都是雜湊：就算資料庫的內容外流，也拿不到能用的通行證。

import { all, first, batch } from './db.mjs';
import { err, randomToken, sha256hex, cookie, cookiesOf, autoId } from './util.mjs';

export const SESSION_COOKIE = 'hg_s';
export const SESSION_SECONDS = 180 * 24 * 3600;   // 登入一次維持 180 天
export const TOKEN_PREFIX = 'hgp_';
const MAX_TOKENS = 20;                            // 一個人最多幾組個人通行碼
const HOUR = 3600000;

/**
 * 其他種類的通行證（例如連接器發的）在這裡登記：(token, env, request) => 那個人（同 authenticate 回傳的樣子）或 null。
 * hgp_ 開頭的個人通行碼不會問到這裡。
 */
export const bearerResolvers = [];

const userOf = (row, via, more) => ({ uid: row.uid, email: row.email, name: row.name || '', photo: row.photo || '', verified: !!row.verified, via, ...more });
/** 用 uid 找帳號：{ uid, email, name, photo, verified, via: 'token' }；沒有這個帳號是 null（連接器拿自己的通行證換人的時候用） */
export async function getAccount(env, uid) {
  const row = await first(env.DB, `SELECT uid, email, name, photo, verified FROM accounts WHERE uid = ?1`, String(uid));
  return row ? userOf(row, 'token') : null;
}

/**
 * 這個請求是誰送的。回傳 { uid, email, name, photo, verified, via: 'cookie' | 'token' }，認不出來是 null。
 * 有帶 Authorization: Bearer 的話只看它（不對就是 null，不會退回去看 cookie）。
 * verified 是 email 有沒有驗證過（Google 登入的一定有；存取規則會看）。
 */
export async function authenticate(request, env) {
  const header = (request.headers.get('authorization') || '').trim();
  if (header) {
    const m = /^Bearer\s+(\S+)$/i.exec(header);
    if (!m) return null;
    if (!m[1].startsWith(TOKEN_PREFIX)) {
      for (const resolve of bearerResolvers) { const u = await resolve(m[1], env, request); if (u) return u; }
      return null;
    }
    const row = await first(env.DB, `SELECT t.id AS tid, t.used, a.uid, a.email, a.name, a.photo, a.verified FROM tokens AS t JOIN accounts AS a ON a.uid = t.uid WHERE t.h = ?1`, await sha256hex(m[1]));
    if (!row) return null;
    const now = Date.now();
    if (!row.used || now - row.used > HOUR) await all(env.DB, `UPDATE tokens SET used = ?1 WHERE id = ?2`, now, row.tid);   // 「上次使用」一小時最多記一次
    return userOf(row, 'token', { tokenId: row.tid });
  }
  const sid = cookiesOf(request).get(SESSION_COOKIE);
  if (!sid) return null;
  const row = await first(env.DB, `SELECT a.uid, a.email, a.name, a.photo, a.verified FROM sessions AS s JOIN accounts AS a ON a.uid = s.uid WHERE s.h = ?1 AND s.exp > ?2`, await sha256hex(sid), Date.now());
  return row ? userOf(row, 'cookie') : null;
}

/**
 * 登入：把帳號記下來（有就更新名字、照片），開一個登入狀態。回傳要設的 cookie。
 *   who     { uid, email, name, photo, verified }
 *   secure  cookie 要不要加 Secure（只有在這台電腦上用 http 測試的時候不加）
 */
export async function openSession(env, who, secure) {
  const now = Date.now(), sid = randomToken(32);
  await batch(env.DB, [
    [`INSERT INTO accounts (uid, email, name, photo, verified, created, seen) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)
      ON CONFLICT (uid) DO UPDATE SET email = excluded.email, name = excluded.name, photo = excluded.photo, verified = excluded.verified, seen = excluded.seen`,
      who.uid, who.email, who.name || '', who.photo || '', who.verified ? 1 : 0, now],
    [`INSERT INTO sessions (h, uid, created, exp) VALUES (?1, ?2, ?3, ?4)`, await sha256hex(sid), who.uid, now, now + SESSION_SECONDS * 1000],
    [`DELETE FROM sessions WHERE exp < ?1`, now],   // 順手把過期的清掉
  ]);
  return cookie(SESSION_COOKIE, sid, { maxAge: SESSION_SECONDS, secure });
}
/** 登出：這個瀏覽器的登入狀態作廢。回傳要設的（清掉的）cookie */
export async function closeSession(request, env, secure) {
  const sid = cookiesOf(request).get(SESSION_COOKIE);
  if (sid) await all(env.DB, `DELETE FROM sessions WHERE h = ?1`, await sha256hex(sid));
  return cookie(SESSION_COOKIE, '', { maxAge: 0, secure });
}

/* ---------- 個人通行碼 ---------- */
/** 新的一組。通行碼只在這裡出現一次，之後查不到 */
export async function createToken(env, user, label) {
  const token = TOKEN_PREFIX + randomToken(32), id = autoId();
  const rows = await all(env.DB,
    `INSERT INTO tokens (id, h, uid, label, created) SELECT ?1, ?2, ?3, ?4, ?5 WHERE (SELECT count(*) FROM tokens WHERE uid = ?3) < ?6 RETURNING id`,
    id, await sha256hex(token), user.uid, String(label || '').slice(0, 60), Date.now(), MAX_TOKENS);
  if (!rows.length) throw err('invalid-argument', `個人通行碼最多 ${MAX_TOKENS} 組，請先刪掉用不到的。`);
  return { id, token };
}
export const listTokens = (env, user) => all(env.DB, `SELECT id, label, created, used FROM tokens WHERE uid = ?1 ORDER BY created DESC, id`, user.uid);
export async function deleteToken(env, user, id) {
  const rows = await all(env.DB, `DELETE FROM tokens WHERE id = ?1 AND uid = ?2 RETURNING id`, String(id), user.uid);
  if (!rows.length) throw err('not-found', '沒有這組個人通行碼。');
}

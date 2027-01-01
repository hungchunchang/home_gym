// 放不出來的錄影（只剩後面一小段，2027-1-1 以前手機錄的「最後一組」）：看得到這個人影片的人可以刪掉。
//   DELETE /api/sv/{學生}/{id}
// 誰可以：學生本人、那個教室的教練（跟讀 /api/sv/ 一樣的規矩；家人、別人、個人通行碼一律「沒有這段影片」）。
// 刪得掉的只有「伺服器自己看過檔案、確定放不出來」的那幾段（brokenVideo，跟網頁的 vidCutFor 同一套）：
//   放得出來的影片教練還是不能刪（permission-denied），聲音筆記不給。
// 做的事跟本人在網頁上刪影片一樣：刪掉 users/{學生}/videos/{id} 那份文件、寫 users/{學生}/owngone/videos_{id}
//   （學生的裝置下次同步看到，就把那台裝置上的那一段和紀錄上指到它的地方拿掉）、刪掉 R2 上的檔案。

import { err, json } from './util.mjs';
import { okId } from './rules.mjs';
import { getAccount } from './auth.mjs';
import { commit } from './store.mjs';
import { first } from './db.mjs';

const at = (b, i, n) => String.fromCharCode(...b.slice(i, i + n));
/** 檔案最前面 12 個位元組是 MP4／MOV（ftyp）或 WebM 的開頭 */
const videoStart = b => b.length >= 12 && ((at(b, 4, 4) === 'ftyp') || (b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3));
/** 別種影片的開頭（很舊的 .mov、AVI、Ogg、FLV、MPEG-TS、MPEG、WMV）：自己選檔案放進來的可能是這些 */
const oldStart = b => b.length >= 12 && (['moov', 'mdat', 'wide', 'free', 'skip', 'pnot'].includes(at(b, 4, 4)) || ['RIFF', 'OggS'].includes(at(b, 0, 4)) || at(b, 0, 3) === 'FLV'
  || b[0] === 0x47 || (b[0] === 0 && b[1] === 0 && b[2] === 1 && b[3] >= 0xb0) || (b[0] === 0x30 && b[1] === 0x26 && b[2] === 0xb2 && b[3] === 0x75));
const MADE = ['camera', 'game', 'reel'];   // 用這個 App 錄出來的：開頭一定是 MP4 或 WebM
/**
 * 這個檔案是不是只剩後面一小段、放不出來。head：最前面 12 個位元組；about：那段影片的資料（source 怎麼來的、durationSec 多長）；size：檔案多大。
 * 開頭是影片的一律不算；完全不像影片的算；像舊格式的：App 錄的算，自己上傳的不算，不知道怎麼來的看大小跟長度（一秒不到 4 KB 不會是完整的影片）
 */
export function brokenVideo(head, about, size) {
  if (!head || !head.length || videoStart(head)) return false;
  if (!oldStart(head)) return true;
  const a = about || {};
  if (a.source === 'upload') return false;
  if (MADE.includes(a.source)) return true;
  const d = Number(a.durationSec) || 0, n = Number(size) || 0;
  return d >= 5 && n > 0 && n < d * 4096;
}

const isAudio = o => /^audio\//i.test(String((o && o.httpMetadata && o.httpMetadata.contentType) || ''));
/** DELETE /api/sv/{student}/{id}。may(誰)：這個登入的人看得到那個人的影片嗎（api.mjs） */
export async function brokenVideoDelete(env, user, student, id, may) {
  if (!okId(student) || !okId(id)) throw err('invalid-argument', '影片的代號不對。');
  const none = () => err('not-found', '沒有這段影片。');
  const bucket = env && env.VIDEOS;
  if (!bucket) throw err('unavailable', '雲端還沒有放影片的地方。');
  if (/^voi/.test(id) || !await may(student)) throw none();
  const key = `u/${student}/${id}`, path = `users/${student}/videos/${id}`;
  const row = await first(env.DB, `SELECT json_extract(data, '$.d') AS d FROM docs WHERE path = ?1`, path);
  let meta = null; try { meta = row && row.d ? JSON.parse(row.d) : null; } catch (e) { /* 下面當成沒有 */ }
  if (meta && /^audio\//i.test(String(meta.mime || ''))) throw none();   // 聲音筆記只給本人
  const info = await bucket.head(key);
  if (!info || isAudio(info) || !info.size) throw none();
  const obj = await bucket.get(key, { range: { offset: 0, length: Math.min(12, info.size) } });
  if (!obj) throw none();
  const head = new Uint8Array(await new Response(obj.body).arrayBuffer()).slice(0, 12);
  let about = meta; if (!about) { try { about = JSON.parse(decodeURIComponent(info.customMetadata.about)); } catch (e) { about = null; } }   // 文件不見了：看跟檔案放在一起的說明
  if (!brokenVideo(head, about, info.size)) throw err('permission-denied', '這段影片放得出來，只有本人可以刪。');
  /* 照本人刪影片的做法：文件刪掉、寫「刪掉了」那一份（用學生的身分寫，規則只給本人）；再刪檔案。檔案沒刪成的話下次清單也不會列出來（有「刪掉了」那一份、沒有文件） */
  const acct = await getAccount(env, student);
  if (!acct) throw none();
  await commit(env, { uid: acct.uid, email: acct.email, verified: true }, [
    { delete: path },
    { set: `users/${student}/owngone/videos_${id}`, data: { st: 'videos', id, _u: Date.now(), _s: { $serverTime: true } } },
  ]);
  await bucket.delete([key, 'cut/' + key]);   // cut/…：那段影片「完整一次在哪幾秒」的紀錄（有的話）
  return json({ ok: true, by: user.uid === student ? 'self' : 'coach' });
}

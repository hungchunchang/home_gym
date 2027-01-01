// 影片的檔案本體放在 Cloudflare R2（binding：VIDEOS）。每個帳號一個資料夾 u/{uid}/，只有本人在網頁上登入（cookie）才讀得到、寫得進、刪得掉：
// 鑰匙是從登入的人算出來的，別人（家人、教室、教練）根本叫不到別人的；指令列工具和 AI 應用程式的通行碼也不行（影片只給網頁用）。
//   PUT    /api/videos/{id}   放一段（body 就是影片；要有 content-length）。太大 413，這個帳號的空間滿了 507
//   GET    /api/videos/{id}   拿一段；支援 Range（Safari 的 <video> 一定會用）
//   HEAD   /api/videos/{id}   只看大小
//   DELETE /api/videos/{id}   刪掉（本來就沒有也算成功）
// 教練傳給學生的影片（/api/coachv/{學生}/{id}）：檔案放在教練的資料夾 u/{教練}/cv/{學生}/{id}，算教練的空間；
//   先有 users/{學生}/coachv/{id} 那份文件（規則：只有那個教室的教練放得進去），才放得進檔案；
//   讀：學生本人和傳的教練（照那份文件，規則跟文件一樣）；刪：只有傳的教練（刪自己資料夾裡的那一段，不用看文件）
// 學生自己錄的影片給教練看（/api/sv/{學生}/{id}）：只有 GET、HEAD；照規則讀得到 users/{學生}/videos/{id} 那份文件（學生本人、那個教室的教練）才拿得到 u/{學生}/{id}。
//   聲音筆記（mime 是 audio/…）不給；教練不能放、不能刪（空間是學生的）
//   GET /api/sv/{學生}：列出他有哪些影片。以 R2 上實際有的檔案為準，文件只是補充（哪個動作、哪一次）；檔案在、文件不見了的照樣列出來、照樣拿得到
// 當日影片「第一個完整動作在哪幾秒」（/api/vcut/videos/{id}、/api/vcut/sv/{學生}/{id}、/api/vcut/coachv/{學生}/{id}）：GET 讀、PUT 記一筆。
//   是打開的人那台裝置用鏡頭模型看影片算出來的；第一個人算完記在這裡，之後打開的人（本人、教練）不用再算一次。
//   拿得到那段影片的人才讀得到、記得進去；放在 cut/{影片的位置}（不在 u/{uid}/ 下面，不算空間、不會被當成影片列出來），影片刪掉就一起刪。
// 影片的其他資料（哪個動作、什麼時候錄的、縮圖）是一般的文件 users/{uid}/videos/{id}，跟紀錄一起同步，規則只給本人（rules.mjs）。
// 上限可以用環境變數改（測試用）：VIDEO_MAX（一段最大，位元組）、VIDEO_CAP（一個帳號全部加起來最大）。

import { err, json } from './util.mjs';
import { okId } from './rules.mjs';
import { all } from './db.mjs';

export const VIDEO_MAX = 95 * 1024 * 1024;         // 一段最大 95 MB（Workers 一個請求最多 100 MB）
export const VIDEO_CAP = 20 * 1024 * 1024 * 1024;  // 一個帳號最多 20 GB
const limitOf = (env, name, dflt) => { const n = Number(env && env[name]); return Number.isFinite(n) && n > 0 ? n : dflt; };
const keyOf = (uid, id) => `u/${uid}/${id}`;
export const coachKey = (coach, student, id) => `u/${coach}/cv/${student}/${id}`;
const TYPE = /^(video|audio)\/[a-z0-9.+-]{1,40}(;[ a-z0-9=.,"_-]{0,80})?$/i;   // 聲音筆記（audio/…）也放在這裡，規則一樣

/** 這個帳號在 R2 上用了多少（一頁一千個，照頁加起來）；skip 那一段不算（要換掉的那段） */
async function usedBy(bucket, uid, skip) {
  let total = 0, cursor;
  for (let i = 0; i < 1000; i++) {
    const page = await bucket.list({ prefix: `u/${uid}/`, cursor, limit: 1000 });
    for (const o of page.objects) if (o.key !== skip) total += o.size || 0;
    if (!page.truncated) break;
    cursor = page.cursor;
  }
  return total;
}
/** Range: bytes=a-b／bytes=a-／bytes=-n。回傳 { offset, length }、null（沒有要一段），或 false（要的那段不合理） */
export function rangeOf(header, size) {
  if (!header) return null;
  const m = /^bytes=(\d*)-(\d*)$/.exec(String(header).trim());
  if (!m || (m[1] === '' && m[2] === '')) return false;
  if (m[1] === '') { const n = Math.min(Number(m[2]), size); return n > 0 ? { offset: size - n, length: n } : false; }
  const a = Number(m[1]), b = m[2] === '' ? size - 1 : Math.min(Number(m[2]), size - 1);
  if (!Number.isSafeInteger(a) || a >= size || b < a) return false;
  return { offset: a, length: b - a + 1 };
}

const ABOUT = ['exerciseId', 'logId', 'recordedAt', 'kind', 'date', 'durationSec', 'source'];
function aboutOf(text) {
  if (!text || text.length > 3000) return null;
  try { const o = JSON.parse(decodeURIComponent(text)), out = {}; for (const k of ABOUT) if ((typeof o[k] === 'string' && o[k].length <= 200) || Number.isFinite(o[k])) out[k] = o[k]; return encodeURIComponent(JSON.stringify(out)); } catch (e) { return null; }
}
/** /api/videos/{id}。user 是已經登入的那個人（api.mjs 確認過是網頁的 cookie） */
export async function videoRoute(request, env, user, id, key = keyOf(user.uid, id)) {   // key：要放在哪裡（教練傳給學生的另外給；空間一律算 user 的）
  const bucket = env && env.VIDEOS;
  if (!okId(id)) throw err('invalid-argument', '影片的代號不對。');
  if (!bucket) throw err('unavailable', '雲端還沒有放影片的地方。');
  const method = request.method;
  const base = { 'cache-control': 'private, no-store', 'x-content-type-options': 'nosniff' };

  if (method === 'PUT') {
    const max = limitOf(env, 'VIDEO_MAX', VIDEO_MAX), cap = limitOf(env, 'VIDEO_CAP', VIDEO_CAP);
    const len = Number(request.headers.get('content-length'));
    if (!request.headers.has('content-length') || !Number.isSafeInteger(len) || len < 0) throw err('length-required', '要告訴伺服器影片有多大（content-length）。');
    if (len === 0) throw err('invalid-argument', '影片是空的。');
    if (len > max) throw err('too-large', `一段影片最大 ${Math.floor(max / 1048576)} MB，這一段只存在這台裝置。`);
    if (await usedBy(bucket, user.uid, key) + len > cap) throw err('resource-exhausted', '雲端的影片空間滿了。');
    const type = request.headers.get('content-type') || '';
    const about = aboutOf(request.headers.get('x-video-about'));   // 哪個動作、哪一次、什麼時候錄的：跟檔案放在一起，文件不見了也知道是哪一段
    await bucket.put(key, request.body, { httpMetadata: { contentType: TYPE.test(type) ? type : 'video/mp4' }, ...(about ? { customMetadata: { about } } : {}) });
    return json({ ok: true, size: len });
  }
  if (method === 'DELETE') { await bucket.delete([key, CUT + key]); return json({ ok: true }); }
  if (method !== 'GET' && method !== 'HEAD') throw err('not-found', '沒有這個網址。');

  const head = await bucket.head(key);
  if (!head) throw err('not-found', '沒有這段影片。');
  const size = head.size, type = (head.httpMetadata && head.httpMetadata.contentType) || 'video/mp4';
  const headers = { ...base, 'content-type': type, 'accept-ranges': 'bytes', ...(head.httpEtag ? { etag: head.httpEtag } : {}) };
  const r = rangeOf(request.headers.get('range'), size);
  if (r === false) return new Response(null, { status: 416, headers: { ...headers, 'content-range': `bytes */${size}` } });
  if (method === 'HEAD') return new Response(null, { status: 200, headers: { ...headers, 'content-length': String(size) } });
  const obj = await bucket.get(key, r ? { range: r } : undefined);
  if (!obj) throw err('not-found', '沒有這段影片。');
  if (!r) return new Response(obj.body, { status: 200, headers: { ...headers, 'content-length': String(size) } });
  return new Response(obj.body, { status: 206, headers: { ...headers, 'content-length': String(r.length), 'content-range': `bytes ${r.offset}-${r.offset + r.length - 1}/${size}` } });
}

/** /api/coachv/{student}/{id}。ask(路徑)：照規則讀那份文件（讀不到、沒有都是 null） */
export async function coachVideoRoute(request, env, user, student, id, ask) {
  if (!okId(student) || !okId(id)) throw err('invalid-argument', '影片的代號不對。');
  const method = request.method;
  if (method === 'DELETE') return videoRoute(request, env, user, id, coachKey(user.uid, student, id));   // 只刪得到自己資料夾裡的
  const d = await ask(`users/${student}/coachv/${id}`);
  if (!d || typeof d.from !== 'string' || !okId(d.from)) throw err('not-found', '沒有這段影片。');
  if (method === 'PUT' && d.from !== user.uid) throw err('not-found', '沒有這段影片。');   // 只有傳的教練放得進去
  if (method === 'PUT' || method === 'GET' || method === 'HEAD') return videoRoute(request, env, user, id, coachKey(d.from, student, id));
  throw err('not-found', '沒有這個網址。');
}
/** 教練傳給學生的那一段放在哪裡（照那份文件：學生本人和傳的教練才問得到） */
export async function coachVideoKey(student, id, ask) {
  if (!okId(student) || !okId(id)) throw err('invalid-argument', '影片的代號不對。');
  const d = await ask(`users/${student}/coachv/${id}`);
  if (!d || typeof d.from !== 'string' || !okId(d.from)) throw err('not-found', '沒有這段影片。');
  return coachKey(d.from, student, id);
}

/** /api/sv/{student}/{id}：學生自己錄的影片（教練看）。ask(路徑)：照規則讀那份文件（讀不到、沒有都是 null） */
export async function studentVideoRoute(request, env, user, student, id, ask, may) {
  if (!okId(student) || !okId(id)) throw err('invalid-argument', '影片的代號不對。');
  if (request.method !== 'GET' && request.method !== 'HEAD') throw err('not-found', '沒有這個網址。');
  return videoRoute(request, env, user, id, await studentVideoKey(env, student, id, ask, may));
}
/** 學生自己錄的那一段放在哪裡；這個人拿不到（不是本人、不是教練、是聲音筆記）就是「沒有這段影片」 */
export async function studentVideoKey(env, student, id, ask, may) {
  if (!okId(student) || !okId(id)) throw err('invalid-argument', '影片的代號不對。');
  const doc = await ask(`users/${student}/videos/${id}`);
  let meta = null; try { meta = doc && JSON.parse(doc.d); } catch (e) { /* 下面當成沒有 */ }
  const none = () => err('not-found', '沒有這段影片。');
  if (meta && /^audio\//i.test(String(meta.mime || ''))) throw none();   // 聲音筆記只給本人
  if (!meta) {   // 文件不見了、檔案還在：看得到這個人的影片的人照樣拿得到（聲音看檔案本身的種類和代號）
    if (/^voi/.test(id) || !env.VIDEOS || !await may(student)) throw none();
    const head = await env.VIDEOS.head(keyOf(student, id));
    if (!head || isAudio(head)) throw none();
  }
  return keyOf(student, id);
}
export const ownVideoKey = (uid, id) => { if (!okId(id)) throw err('invalid-argument', '影片的代號不對。'); return keyOf(uid, id); };

const CUT = 'cut/', CUT_KINDS = 12, CUT_HOW = ['rep', 'span', 'none'];
const sec = n => typeof n === 'number' && Number.isFinite(n) && n >= 0 && n <= 86400 ? Math.round(n * 100) / 100 : null;
/** 一筆「完整一次在哪幾秒」：{ v 算法第幾版, how rep 一次來回｜span 一段時間｜none 沒找到, start, len }；不合的是 null */
function cutOf(o) {
  if (!o || typeof o !== 'object' || !Number.isInteger(o.v) || o.v < 1 || o.v > 999 || !CUT_HOW.includes(o.how)) return null;
  if (o.how === 'none') return { v: o.v, how: 'none' };
  const start = sec(o.start), len = sec(o.len);
  return start == null || !len ? null : { v: o.v, how: o.how, start, len };
}
async function cutRead(bucket, key) {
  const out = {}; let o = null;
  try { const f = await bucket.get(CUT + key); o = f ? JSON.parse(await new Response(f.body).text()) : null; } catch (e) { /* 壞掉的當成沒有 */ }
  if (o && typeof o === 'object') for (const k of Object.keys(o).slice(0, CUT_KINDS)) { const c = /^[a-z0-9_-]{1,40}$/i.test(k) ? cutOf(o[k]) : null; if (c) out[k] = c; }
  return out;
}
/**
 * /api/vcut/…。key 是那段影片放在哪裡（api.mjs 照讀影片的規矩確認過這個人拿得到）。
 *   GET → { cut: { 動作種類: { v, how, start, len } } }（沒有人算過是空的）
 *   PUT { kind, v, how, start, len } → 記這個動作種類的一筆（同一種的換掉），回傳全部。影片不在雲端的不記
 */
export async function cutRoute(request, env, key, body) {
  const bucket = env && env.VIDEOS;
  if (!bucket) throw err('unavailable', '雲端還沒有放影片的地方。');
  if (request.method === 'GET') return json({ cut: await cutRead(bucket, key) });
  if (request.method !== 'PUT') throw err('not-found', '沒有這個網址。');
  const kind = body && body.kind, one = cutOf(body);
  if (typeof kind !== 'string' || !/^[a-z0-9_-]{1,40}$/i.test(kind) || !one) throw err('invalid-argument', '要給動作種類（kind）、算法第幾版（v）、怎麼找到的（how）和第幾秒開始、多長（start、len）。');
  if (!await bucket.head(key)) throw err('not-found', '沒有這段影片。');
  const all = await cutRead(bucket, key);
  if (!(kind in all) && Object.keys(all).length >= CUT_KINDS) throw err('resource-exhausted', '這段影片記的動作種類太多了。');
  all[kind] = one;
  await bucket.put(CUT + key, JSON.stringify(all), { httpMetadata: { contentType: 'application/json' } });
  return json({ ok: true, cut: all });
}
const isAudio = o => /^audio\//i.test(String((o.httpMetadata && o.httpMetadata.contentType) || ''));
/**
 * GET /api/sv/{student}：這個人有哪些影片。回傳 { videos: [{ id, size, type, at, about, d }], lost: [{ id, d }], gone: [id] }
 *   videos：R2 上實際有的檔案；d 是那份文件（不含縮圖，沒有文件是 null），about 是跟檔案放在一起的說明（以前傳的沒有）
 *   lost：有文件、沒有檔案（還在他的裝置上，或不見了）
 *   gone：刪掉了的（紀錄上可能還指著它：那台裝置還沒同步到）。教練那邊看到這些代號就知道不是「找不到影片檔」
 * 縮圖一張幾十 KB、全部加起來好幾 MB，手機上會等到逾時：不放在這裡，要的時候再一份一份讀文件
 */
export async function studentVideoList(env, user, student, may) {
  if (!okId(student) || !await may(student)) throw err('not-found', '沒有這段影片。');
  const bucket = env && env.VIDEOS; if (!bucket) throw err('unavailable', '雲端還沒有放影片的地方。');
  const files = async () => {
    const out = [], prefix = `u/${student}/`; let cursor;
    for (let i = 0; i < 1000; i++) {
      const page = await bucket.list({ prefix, delimiter: '/', cursor, limit: 1000, include: ['httpMetadata', 'customMetadata'] });   // delimiter：他當教練傳給學生的（cv/…）不算
      out.push(...page.objects);
      if (!page.truncated) break;
      cursor = page.cursor;
    }
    return out.map(o => ({ o, id: o.key.slice(prefix.length) }));
  };
  const [objs, rows, gone] = await Promise.all([files(),
    all(env.DB, `SELECT id, CASE WHEN json_valid(json_extract(data, '$.d')) THEN json_remove(json_extract(data, '$.d'), '$.thumb') END AS d FROM docs WHERE parent = ?1`, `users/${student}/videos`),
    all(env.DB, `SELECT json_extract(data, '$.id') AS id FROM docs WHERE parent = ?1 AND json_extract(data, '$.st') = 'videos'`, `users/${student}/owngone`)]);
  const docs = new Map(), drop = new Set(gone.map(r => r.id));   // drop：他刪掉的
  for (const r of rows) { try { const d = JSON.parse(r.d); if (d && d.id != null) docs.set(String(d.id), d); } catch (e) { /* 壞掉的那一份跳過 */ } }
  const voice = d => /^audio\//i.test(String((d && d.mime) || '')), videos = [], have = new Set();
  for (const { o, id } of objs) {
    const d = docs.get(id) || null; have.add(id);
    if (voice(d) || isAudio(o) || (!d && (/^voi/.test(id) || drop.has(id)))) continue;   // 聲音筆記只給本人
    let about = null; try { about = JSON.parse(decodeURIComponent(o.customMetadata.about)); } catch (e) { /* 以前傳的沒有 */ }
    videos.push({ id, size: o.size, type: (o.httpMetadata && o.httpMetadata.contentType) || 'video/mp4', at: new Date(o.uploaded).getTime(), about, d });
  }
  return json({ videos, lost: [...docs].filter(([id, d]) => !have.has(id) && !voice(d)).map(([id, d]) => ({ id, d })), gone: [...drop].filter(id => typeof id === 'string' && !docs.has(id) && !/^voi/.test(id)) });
}

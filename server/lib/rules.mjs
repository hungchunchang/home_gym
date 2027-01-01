// 存取規則：照原本的 firestore.rules 一條一條搬過來，每一種情況放行或擋下的結果都一樣。
// 誰能登入只由 Google 登入決定（Google Cloud Console 的設定）：email 驗證過的 Google 帳號都可以進來，各自有自己的資料。
// 家人名單（family/main 的 emails）不再擋人，也不再給任何權限：資料留著，只有管理名單的人和名單上的人讀得到它。「family」這個教室不能再新開（舊的留著搬成家人用）。
// 誰看得到誰由兩件事決定：
//   家人：兩個人之間的關係（users/{A}/fam/{B} 和 users/{B}/fam/{A} 兩份都在），兩個人互相看得到；不會傳下去（家人的家人不算）；
//   教室（rooms）：教練看得到自己教室裡已經加入的學生；教室打開「學生可以互相看進度」的話，教室裡的人（含教練）互相看得到。
// 每個人只能改自己的資料；只有教練可以把課表放進自己教室裡學生的收件匣（家人不行）。
//
// 和原本不一樣的只有三件事：
//   _s 是伺服器蓋的時間（毫秒）：規則裡「_s 要是時間」變成「_s 是這次請伺服器蓋的，或是沒有動到原本那個」；
//   「email 驗證過」是登入的時候就確認好、記在帳號上的；
//   新增（add）的文件代號是伺服器給的。
//
// 規則要查別的文件（名單、教室、字條、家人、邀請）的時候跟 doc(路徑) 要；還沒讀進來的會丟出 NEED，
// 外面把缺的一次讀進來再問一次（見 store.mjs），所以這裡不碰資料庫。

import { deepEqual, has, isMap } from './util.mjs';

export const FAM_HIDE = ['notes', 'activities'];   // 家人看得到的，每個人自己可以關掉的（簡介的 famHide）；紀錄一定看得到，體重和影片本來就只有自己（影片多給教練）
export const STORES = ['exercises', 'plans', 'logs', 'activities', 'notes', 'kv', 'gone', 'sees'];   // activities：課表以外的運動（跑步、單車…），規則跟 logs 一樣；notes：文字筆記（只收 noteShape 那幾欄）
/** 只有本人讀得到、寫得進的：videos（影片和聲音筆記的資料；檔案本體在 R2）、own（自我檢查的結果、設定、排課表之前要知道的事 own/needs）、owngone（這兩種刪掉了哪些）。家人、教室、教練都看不到 */
export const OWN = ['videos', 'own', 'owngone'];
/**
 * users/{uid}/own 只收五份，內容都是 { id, d（JSON 字串）, _u, _s }：
 *   selfCheck：d 只能是 { at: 'YYYY-MM-DD', kind: 'ok' | 'see' }（只記通過或不通過和日期，不記哪一題答「是」）
 *   settings：d 只能有 SYNC_SETTINGS 這幾項，值只能是 null、是非、數字或短的字（不能是物件）。
 *     網頁設定裡「給 AI 的提示詞」那張表格（settings.needs：身體狀況那些自己打的字）、本機 AI（ai）、鏡頭、上次備份…都只留在裝置上，送上來就擋（網頁本來就不送：運動筆記.html 的 SYNC_SETTINGS）
 *   needs：排課表之前要知道的事（連接器 save_plan_needs 存的，cli/lib/actions.mjs 的 needsSave）：d 只能是 { v: 1, items }，
 *     items 只能有 NEED_KEYS 這七項，每一項是 { t: 最多 NEED_MAX 個字, at: 'YYYY-MM-DD' }。身體狀況不在裡面
 *   body：身體紀錄（網頁紀錄頁的「身體」）：d 只能是 { v: 1, items }，items 最多 BODY_MAX 筆 { at: 'YYYY-MM-DD', kg?: 20–400, fat?: 2–70 }，kg、fat 至少一項
 *   shop：美幣和商店（網頁的 shopOf）：d 只能是 { v: 1, earned（拿到過的美幣，整數）, last（最後一次拿到的日子或 null）, own（買過的東西的 id）, use（{ 位置: 買過的 id }）}
 *   gift：領過哪些禮包（網頁的 giftOf）：d 只能是 { v: 1, got }，got 是 GIFTS 裡的名稱、不重複
 *   pets：寵物（網頁的 petsOf）：d 只能是 { v: 1, list, with, egg }，list 最多 PETS_MAX 隻 { id, kind, coat, name（1–12 個字）, at, born? }，with 是 list 裡的一隻或 null，egg 是 { kind, coat, at, did?, day? } 或 null
 *   bests：自訂的個人最佳（cli/lib/bests.mjs 的 customOf）：d 只能是 { v: 1, items }，items 最多 BESTS_MAX 項，id 不重複，每一項是
 *     { id, m: 'weightFor', ex, n: 1–100 的整數 }、{ id, m: 'repsAt', ex, n: 0.5–1000 }、{ id, m: 'volume', ex } 或 { id, m: 'fastest', sport, n: 100–500000 的整數 }
 */
export const SYNC_SETTINGS = ['fontScale', 'sound', 'autoplayDemo', 'loop', 'recCountdown', 'recMaxSec', 'activePlanId', 'statsWeeks', 'timeUnit', 'lang', 'wUnit', 'formOn', 'formStd', 'build', 'person', 'birth', 'buddy', 'skin', 'hair', 'hairdo', 'shareCoin', 'voice', 'musicVol', 'mob', 'musName'];
export const NEED_KEYS = ['who', 'goal', 'freq', 'mins', 'gear', 'avoid', 'change'];   // 跟 cli/lib/actions.mjs 的 NEED_KEYS、NEED_MAX 一樣（test/server/rules.js 比對）
export const NEED_MAX = 300;
export const GIFTS = ['starter'];   // 跟 運動筆記.html 的 GIFTS 一樣
export const FOOD_TOP = 999, COIN_TOP = 9999999, SHOP_MAX = 200, SHOP_SLOTS = ['shirt', 'shorts', 'shoe', 'rug', 'lamp', 'plant'], SHOP_ID = /^[a-z0-9-]{1,32}$/;   // 跟 運動筆記.html 的 COIN_TOP、SHOP_SLOTS 一樣
export const PETS_MAX = 50, PET_COATS = { cat: ['calico', 'orange', 'gray', 'black', 'white'], dog: ['tan', 'white', 'brown', 'formosan'], bird: ['bulbul'], cow: ['holstein'], rabbit: ['brown', 'pink', 'white', 'gray'] };   // 跟 運動筆記.html 的 PETS_MAX、PET_ZH 一樣
export const BODY_MAX = 1000;   // 跟 運動筆記.html 的 BODY_MAX 一樣
export const BESTS_MAX = 50, BESTS_SPORTS = ['running', 'cycling', 'swimming', 'rowing', 'walking', 'hiking'];   // 跟 cli/lib/bests.mjs 的 CUSTOM_MAX、CUSTOM_SPORTS 一樣（test/server/rules.js 比對）
const BEST_ID = /^[a-z0-9]{1,16}$/, num = (v, lo, hi, int) => typeof v === 'number' && Number.isFinite(v) && v >= lo && v <= hi && (!int || Number.isInteger(v));
function bestItemOk(x) {
  if (!isMap(x) || typeof x.id !== 'string' || !BEST_ID.test(x.id)) return false;
  const keys = Object.keys(x).sort().join(','), ex = typeof x.ex === 'string' && x.ex.length >= 1 && x.ex.length <= 64;
  if (x.m === 'weightFor') return keys === 'ex,id,m,n' && ex && num(x.n, 1, 100, true);
  if (x.m === 'repsAt') return keys === 'ex,id,m,n' && ex && num(x.n, 0.5, 1000);
  if (x.m === 'volume') return keys === 'ex,id,m' && ex;
  if (x.m === 'fastest') return keys === 'id,m,n,sport' && BESTS_SPORTS.includes(x.sport) && num(x.n, 100, 500000, true);
  return false;
}
const YMD = /^\d{4}-\d{2}-\d{2}$/;
const OWN_FIELDS = ['id', 'd', '_u', '_s'];
function ownShape(k, neu) {
  if (k.coll !== 'own') return true;   // videos、owngone：只看是不是本人
  if (Object.keys(neu).some(f => !OWN_FIELDS.includes(f)) || neu.id !== k.id || typeof neu.d !== 'string') return false;
  let d; try { d = JSON.parse(neu.d); } catch (e) { return false; }
  if (!isMap(d)) return false;
  if (k.id === 'selfCheck') return Object.keys(d).sort().join(',') === 'at,kind' && typeof d.at === 'string' && YMD.test(d.at) && (d.kind === 'ok' || d.kind === 'see');
  if (k.id === 'settings') return Object.entries(d).every(([f, v]) => SYNC_SETTINGS.includes(f)
    && (v === null || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || (typeof v === 'string' && v.length <= 80)));
  if (k.id === 'needs') return Object.keys(d).sort().join(',') === 'items,v' && d.v === 1 && isMap(d.items)
    && Object.entries(d.items).every(([f, x]) => NEED_KEYS.includes(f) && isMap(x) && Object.keys(x).sort().join(',') === 'at,t'
      && typeof x.t === 'string' && [...x.t].length <= NEED_MAX && typeof x.at === 'string' && YMD.test(x.at));
  if (k.id === 'body') return Object.keys(d).sort().join(',') === 'items,v' && d.v === 1 && Array.isArray(d.items) && d.items.length <= BODY_MAX
    && d.items.every(x => isMap(x) && typeof x.at === 'string' && YMD.test(x.at) && Object.keys(x).every(f => ['at', 'kg', 'fat'].includes(f)) && (x.kg != null || x.fat != null)
      && (x.kg == null || (typeof x.kg === 'number' && x.kg >= 20 && x.kg <= 400)) && (x.fat == null || (typeof x.fat === 'number' && x.fat >= 2 && x.fat <= 70)));
  if (k.id === 'bests') return Object.keys(d).sort().join(',') === 'items,v' && d.v === 1 && Array.isArray(d.items) && d.items.length <= BESTS_MAX
    && d.items.every(bestItemOk) && new Set(d.items.map(x => x.id)).size === d.items.length;
  if (k.id === 'shop') return ['earned,last,own,use,v', 'earned,food,last,own,spent,use,v'].includes(Object.keys(d).sort().join(',')) && d.v === 1
    && (d.food === undefined || (Number.isInteger(d.food) && d.food >= 0 && d.food <= FOOD_TOP && Number.isInteger(d.spent) && d.spent >= 0 && d.spent <= COIN_TOP)) && Number.isInteger(d.earned) && d.earned >= 0 && d.earned <= COIN_TOP
    && (d.last === null || (typeof d.last === 'string' && YMD.test(d.last))) && Array.isArray(d.own) && d.own.length <= SHOP_MAX && d.own.every(x => typeof x === 'string' && SHOP_ID.test(x))
    && new Set(d.own).size === d.own.length && isMap(d.use) && Object.entries(d.use).every(([f, x]) => SHOP_SLOTS.includes(f) && d.own.includes(x));   // 美幣和商店：{ v: 1, earned, last, own, use }
  if (k.id === 'gift') return Object.keys(d).sort().join(',') === 'got,v' && d.v === 1 && Array.isArray(d.got) && d.got.every(x => GIFTS.includes(x)) && new Set(d.got).size === d.got.length;   // 領過哪些禮包：{ v: 1, got: ['starter'] }
  if (k.id === 'pets') {   // 寵物：{ v: 1, list, with, egg }
    const kindOk = x => isMap(x) && Array.isArray(PET_COATS[x.kind]) && PET_COATS[x.kind].includes(x.coat) && typeof x.at === 'string' && YMD.test(x.at);
    return Object.keys(d).sort().join(',') === 'egg,list,v,with' && d.v === 1 && Array.isArray(d.list) && d.list.length <= PETS_MAX
      && d.list.every(x => kindOk(x) && okId(x.id) && typeof x.name === 'string' && x.name.length >= 1 && [...x.name].length <= 12 && (x.born === undefined || (typeof x.born === 'string' && x.born.length <= 64)) && (x.fed === undefined || (typeof x.fed === 'string' && YMD.test(x.fed)))
        && Object.keys(x).every(f => ['id', 'kind', 'coat', 'name', 'at', 'born', 'fed', 'new'].includes(f)) && (x.new === undefined || x.new === true))
      && new Set(d.list.map(x => x.id)).size === d.list.length && (d.with === null || d.list.some(x => x.id === d.with))
      && (d.egg === null || (kindOk(d.egg) && Object.keys(d.egg).every(f => ['at', 'coat', 'kind', 'did', 'day'].includes(f)) && (d.egg.day === undefined || (typeof d.egg.day === 'string' && YMD.test(d.egg.day))) && (d.egg.did === undefined || (Number.isInteger(d.egg.did) && d.egg.did >= 1 && d.egg.did <= 9))));
  }
  return false;   // own 裡沒有別的
}
export const NEED = Symbol('還有文件沒讀進來');
export const okId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);
/** 以前家人指派的課表：收件匣裡的 room 寫這個（不是哪一個教室）。現在不能再新放，已經在收件匣裡的照樣收 */
export const FAM_ROOM = '_fam';
/** 邀請連結可以用幾天 */
export const LINK_MS = 7 * 86400000;

/** 一份文件的路徑是哪一種 */
export function docKind(path) {
  const p = path.split('/');
  if (p.length === 2 && p[0] === 'family' && p[1] === 'main') return { kind: 'family' };
  if (p.length === 2 && p[0] === 'rooms') return { kind: 'room', id: p[1] };
  if (p.length === 2 && p[0] === 'users') return { kind: 'profile', uid: p[1] };
  if (p.length === 4 && p[0] === 'users' && STORES.includes(p[2])) return { kind: 'store', uid: p[1], coll: p[2], id: p[3] };
  if (p.length === 4 && p[0] === 'users' && OWN.includes(p[2])) return { kind: 'own', uid: p[1], coll: p[2], id: p[3] };
  if (p.length === 4 && p[0] === 'users' && p[2] === 'inbox') return { kind: 'inbox', uid: p[1], id: p[3] };
  if (p.length === 4 && p[0] === 'users' && p[2] === 'coachv') return { kind: 'coachv', uid: p[1], id: p[3] };
  if (p.length === 4 && p[0] === 'users' && p[2] === 'cnotes') return { kind: 'cnote', uid: p[1], id: p[3] };
  if (p.length === 4 && p[0] === 'users' && p[2] === 'feed') return { kind: 'feed', uid: p[1], id: p[3] };
  if (p.length === 4 && p[0] === 'users' && p[2] === 'watch') return { kind: 'watch', uid: p[1], id: p[3] };
  if (p.length === 4 && p[0] === 'users' && p[2] === 'fam') return { kind: 'fam', uid: p[1], id: p[3] };
  if (p.length === 2 && p[0] === 'faminv') return { kind: 'faminv', id: p[1] };
  return { kind: null };   // 其他名字的集合、更深的路徑：一律不開
}
/** 一個集合的路徑是哪一種 */
export function collKind(path) {
  const p = path.split('/');
  if (p.length === 1 && p[0] === 'rooms') return { kind: 'rooms' };
  if (p.length === 3 && p[0] === 'users' && STORES.includes(p[2])) return { kind: 'store', uid: p[1], coll: p[2] };
  if (p.length === 3 && p[0] === 'users' && OWN.includes(p[2])) return { kind: 'own', uid: p[1], coll: p[2] };
  if (p.length === 3 && p[0] === 'users' && p[2] === 'inbox') return { kind: 'inbox', uid: p[1] };
  if (p.length === 3 && p[0] === 'users' && p[2] === 'coachv') return { kind: 'coachv', uid: p[1] };
  if (p.length === 3 && p[0] === 'users' && p[2] === 'cnotes') return { kind: 'cnote', uid: p[1] };
  if (p.length === 3 && p[0] === 'users' && p[2] === 'feed') return { kind: 'feed', uid: p[1] };
  if (p.length === 3 && p[0] === 'users' && p[2] === 'watch') return { kind: 'watch', uid: p[1] };
  if (p.length === 3 && p[0] === 'users' && p[2] === 'fam') return { kind: 'fam', uid: p[1] };
  if (p.length === 1 && p[0] === 'faminv') return { kind: 'faminv' };
  return { kind: null };   // users（所有人的清單）、family、其他：不能列
}

const hasOnly = (d, keys) => Object.keys(d).every(k => keys.includes(k));
/**
 * users/{uid}/notes/{id}：一則文字筆記，內容是 { id, d（JSON 字串）, _u, _s }。d 只能有這幾欄：
 *   id（跟文件的代號一樣）、exerciseId（哪一個動作）、date（哪一天，YYYY-MM-DD）、at（寫的時間）、text（1 到 2000 個字）、
 *   editedAt（改過的時間）、by（'ai'：連接的 AI 記的）。
 * 跟紀錄的備註一樣，家人、教練讀得到（canRead）；聲音和影片筆記不在這裡（在只有本人的 videos）。
 */
export const NOTE_FIELDS = ['id', 'exerciseId', 'date', 'at', 'text', 'editedAt', 'by'];
export const NOTE_MAX = 2000;
const DOC_FIELDS = ['id', 'd', '_u', '_s'];
const ISO = /^\d{4}-\d{2}-\d{2}T[0-9:.]{5,18}(Z|[+-]\d{2}:\d{2})$/;
function noteShape(k, neu) {
  if (!hasOnly(neu, DOC_FIELDS) || typeof neu.id !== 'string' || encodeURIComponent(neu.id).replace(/\./g, '%2E') !== k.id || typeof neu.d !== 'string' || neu.d.length > 12000 || typeof neu._u !== 'number') return false;   // 文件的代號是 id 換掉點和斜線（網頁的 cloudDocId）
  let d; try { d = JSON.parse(neu.d); } catch (e) { return false; }
  if (!isMap(d) || !hasOnly(d, NOTE_FIELDS) || d.id !== neu.id) return false;
  if (typeof d.exerciseId !== 'string' || !sizeIn(d.exerciseId, 1, 120)) return false;
  if (typeof d.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d.date)) return false;
  if (typeof d.at !== 'string' || !ISO.test(d.at)) return false;
  if (typeof d.text !== 'string' || !d.text.trim() || !sizeIn(d.text, 1, NOTE_MAX)) return false;
  if (has(d, 'editedAt') && (typeof d.editedAt !== 'string' || !ISO.test(d.editedAt))) return false;
  return !has(d, 'by') || d.by === 'ai';
}
const hasAll = (d, keys) => keys.every(k => has(d, k));
const inList = (list, x) => Array.isArray(list) && list.includes(x);
/** 字數（一個中文字、一個表情符號都算一個）在範圍裡 */
const sizeIn = (s, min, max) => { if (s.length > max * 2) return false; const n = [...s].length; return n >= min && n <= max; };
/** 用逗號接成一串（規則是接成一串來檢查的）；裡面有不是字串的就不行 */
const joined = list => (list.every(x => typeof x === 'string') ? list.join(',') : null);
const sameSet = (a, b) => { const x = new Set(a), y = new Set(b); return x.size === y.size && [...x].every(v => y.has(v)); };
/** 這次修改只動到這幾個欄位 */
function onlyChanged(old, neu, keys) {
  for (const k of new Set([...Object.keys(old), ...Object.keys(neu)])) {
    if (has(old, k) && has(neu, k) && deepEqual(old[k], neu[k])) continue;
    if (!keys.includes(k)) return false;
  }
  return true;
}

const ROOM_KEYS = ['name', 'coach', 'coachName', 'open', 'invited', 'members', '_s'], ROOM_NEED = ROOM_KEYS.slice(0, 6);
const INBOX_KEYS = ['from', 'fromName', 'room', 'd', '_u', '_s'], INBOX_NEED = INBOX_KEYS.slice(0, 5);
/** 教練傳給學生的影片（users/{學生}/coachv/{id}）：欄位跟收件匣一樣；d 是影片的資料（哪個動作、哪一天、第幾組、長度、縮圖…）的 JSON 字串 */
export const COACHV_MAX = 150000;
/**
 * 教練寫在學生紀錄上的筆記（users/{學生}/cnotes/{id}）：{ from, fromName, room, d, _u, _s }，欄位跟收件匣一樣。
 * d 是 JSON 字串，只能有 CNOTE_FIELDS：exerciseId（學生動作庫裡的哪個動作）、date（哪一天）、at（寫的時間）、text（1 到 NOTE_MAX 個字），
 * 可以有 logId（哪一次訓練）、set（第幾組，1–99）、editedAt（改過的時間）。
 * 只有學生本人和寫的教練看得到（家人、同學都看不到）；只有寫的教練改得了、刪得掉（D50 A）
 */
export const CNOTE_FIELDS = ['exerciseId', 'date', 'at', 'text', 'logId', 'set', 'editedAt'];
function cnoteD(s) {
  if (typeof s !== 'string' || s.length > 12000) return false;
  let d; try { d = JSON.parse(s); } catch (e) { return false; }
  if (!isMap(d) || !hasOnly(d, CNOTE_FIELDS)) return false;
  if (typeof d.exerciseId !== 'string' || !sizeIn(d.exerciseId, 1, 120)) return false;
  if (typeof d.date !== 'string' || !YMD.test(d.date)) return false;
  if (typeof d.at !== 'string' || !ISO.test(d.at)) return false;
  if (typeof d.text !== 'string' || !d.text.trim() || !sizeIn(d.text, 1, NOTE_MAX)) return false;
  if (has(d, 'logId') && (typeof d.logId !== 'string' || !sizeIn(d.logId, 1, 120))) return false;
  if (has(d, 'set') && !num(d.set, 1, 99, true)) return false;
  return !has(d, 'editedAt') || (typeof d.editedAt === 'string' && ISO.test(d.editedAt));
}
/**
 * 動態貼文的加油和留言：users/{貼文的主人}/feed/{id} = { kind, from, fromName, on, at, text?, _s }。
 *   on：哪一則貼文，'logs/{訓練紀錄的 id}' 或 'activities/{活動的 id}'；at：什麼時候（ISO）
 *   kind 'cheer'（加油）：沒有 text，文件代號一定是 c_{誰}_{on 換掉斜線和點}，一個人對一則貼文只有一個
 *   kind 'say'（留言）：text 1 到 SAY_MAX 個字
 * 看得到主人紀錄的人（家人、教練、互相看得到的同學）和主人自己都讀得到、寫得進；不能改；寫的人和主人刪得掉
 */
export const SAY_MAX = 500;
const FEED_KEYS = ['kind', 'from', 'fromName', 'on', 'at', '_s'];
const FEED_ON = /^(?:logs|activities)\/[^\u0000-\u001f]{1,120}$/;
export const cheerId = (from, on) => `c_${from}_${encodeURIComponent(on).replace(/\./g, '%2E')}`;
function feedShape(k, neu) {
  if (!hasAll(neu, FEED_KEYS) || typeof neu.on !== 'string' || !FEED_ON.test(neu.on) || typeof neu.at !== 'string' || !ISO.test(neu.at)) return false;
  if (typeof neu.fromName !== 'string' || !sizeIn(neu.fromName, 0, 60)) return false;
  if (neu.kind === 'cheer') return hasOnly(neu, FEED_KEYS) && k.id === cheerId(neu.from, neu.on);
  return neu.kind === 'say' && okId(k.id) && !k.id.startsWith('c_') && hasOnly(neu, [...FEED_KEYS, 'text']) && typeof neu.text === 'string' && !!neu.text.trim() && sizeIn(neu.text, 1, SAY_MAX);
}
/** 教練正在即時看學生訓練（users/{學生}/watch/{教練}）：{ room, name, _s }。學生的訓練畫面照這個顯示「{教練}在看」 */
const WATCH_KEYS = ['room', 'name', '_s'];
const FAM_KEYS = ['inv', 'room', '_s'];
const INV_KEYS = ['from', 'fromName', 'fromEmail', 'to', 'exp', '_s'], INV_NEED = INV_KEYS.slice(0, 3);
const EMAIL = /^[^,@\s]+@[^,@\s]+$/;

/**
 * 替某一個人準備好規則。
 *   user    { uid, email, verified }（verified 要是 true 才算登入）
 *   lookup  (路徑) => 那份文件的內容、null（沒有這份文件），或 undefined（還沒讀進來）
 *   now     現在的時間（毫秒；邀請連結有沒有過期用的）
 * 回傳 { missing, canGet, canList, canWrite, mayKnowMissing }；都回傳 true / false，或丟出 NEED（missing 裡是缺的路徑）。
 */
export function makeRules(user, lookup, now = Date.now()) {
  const uid = String((user && user.uid) || ''), email = String((user && user.email) || '').toLowerCase();
  const signedIn = !!uid && !!email && user.verified === true;
  const missing = new Set();
  const doc = path => { const d = lookup(path); if (d === undefined) { missing.add(path); throw NEED; } return d; };

  const family = () => doc('family/main');
  const onList = () => { if (!signedIn) return false; const f = family(); return !!f && inList(f.emails, email); };   // 只用來決定讀不讀得到名單本身
  const isOwner = () => { if (!signedIn) return false; const f = family(); return !!f && f.owner === uid; };

  /* ---------- 名單 ---------- */
  // 還沒有名單的時候，第一個登入的人建立它並成為 owner；之後只有 owner 能改，而且 owner 不能換人、不能把自己移出名單（名單本身不再給任何權限）
  const familyShape = d => hasOnly(d, ['owner', 'emails']) && Array.isArray(d.emails) && d.emails.length >= 1 && d.emails.length <= 30 && d.emails.includes(email);

  /* ---------- 教室 ----------
     rooms/{id} = { name, coach（教練的 uid）, coachName, open（學生可以互相看進度）,
                    invited（邀請了、還沒加入的 email，小寫）, members（已經加入的學生 uid）, _s } */
  function validRoom(d, isTime) {
    if (!hasOnly(d, ROOM_KEYS) || !hasAll(d, ROOM_NEED)) return false;
    if (typeof d.name !== 'string' || !sizeIn(d.name, 1, 40)) return false;
    if (typeof d.coach !== 'string') return false;
    if (typeof d.coachName !== 'string' || !sizeIn(d.coachName, 0, 60)) return false;
    if (typeof d.open !== 'boolean') return false;
    if (!Array.isArray(d.invited) || d.invited.length > 60) return false;
    const inv = joined(d.invited);
    if (inv === null || inv.length > 6000 || inv.toLowerCase() !== inv) return false;                  // 都是小寫
    if (!/^([^,@ ]+@[^,@ ]+(,[^,@ ]+@[^,@ ]+)*)?$/.test(inv)) return false;                            // 每一個都長得像 email
    if (!Array.isArray(d.members) || d.members.length > 60) return false;
    const mem = joined(d.members);
    if (mem === null || mem.length > 6000) return false;
    return !has(d, '_s') || isTime('_s');
  }
  // 教練：改名字、開關、邀請名單，或把學生移出去。不能換教練，也不能自己把人放進 members（加入一定要學生本人按）
  const coachEdits = (old, neu) => old.coach === uid && neu.coach === old.coach && Array.isArray(old.members) && neu.members.every(m => old.members.includes(m));
  // 被邀請的人加入：members 多自己一個、invited 少自己的 email，其他都不變
  const joins = (old, neu) => inList(old.invited, email) && Array.isArray(old.members) && !old.members.includes(uid)
    && onlyChanged(old, neu, ['members', 'invited', '_s'])
    && neu.members.length === old.members.length + 1 && sameSet(neu.members, [...old.members, uid])
    && neu.invited.length < old.invited.length && sameSet(neu.invited, old.invited.filter(x => x !== email));
  // 學生退出：members 少自己一個，其他都不變
  const leaves = (old, neu) => inList(old.members, uid)
    && onlyChanged(old, neu, ['members', '_s'])
    && neu.members.length < old.members.length && sameSet(neu.members, old.members.filter(x => x !== uid));
  // 被邀請的人不加入：invited 少自己的 email，其他都不變
  const declines = (old, neu) => inList(old.invited, email)
    && onlyChanged(old, neu, ['invited', '_s'])
    && neu.invited.length < old.invited.length && sameSet(neu.invited, old.invited.filter(x => x !== email));
  // 看得到這個教室的人：教練、已經加入的學生、被邀請的人
  const roomVisible = r => r.coach === uid || inList(r.members, uid) || inList(r.invited, email);

  const inRoom = (r, u) => r.coach === u || inList(r.members, u);

  /* ---------- 家人 ----------
     家人是兩個人之間的關係：users/{A}/fam/{B} = { inv?, room?, _s }（A 這一邊）。兩邊都在，兩個人才互相看得到；
     任何一個人刪掉其中一邊，馬上就看不到。一邊要寫得進去，得有下面其中一個理由：
       對方那一邊已經在了（補上自己這一邊）；
       對方的邀請 faminv/{inv}：寄給我的 email，或還沒過期的邀請連結，而且這一批同時把那份邀請刪掉（用一次就沒了）。
         接受邀請的人一次寫兩邊（對方那一邊的理由就是對方送出的邀請）；
       舊的「家人」教室（rooms/family，打開了「互相看進度」）裡兩個人都在：每個人寫自己這一邊（從舊版搬過來，room 寫 'family'）。
     邀請 faminv/{id} = { from, fromName, fromEmail, to（寄給誰的 email，小寫）或 exp（邀請連結到什麼時候，毫秒）, _s } */
  const fam = (a, b) => doc(`users/${a}/fam/${b}`);
  const famPair = b => okId(b) && b !== uid && !!fam(uid, b) && !!fam(b, uid);
  /** 一份還能用的邀請：from 送出的，寄給我（email 對得上），或是還沒過期的邀請連結 */
  const inviteFrom = (id, from) => {
    if (!okId(id)) return false;
    const v = doc(`faminv/${id}`);
    return !!v && v.from === from && (has(v, 'to') ? v.to === email : typeof v.exp === 'number' && v.exp > now);
  };
  function famWrite(k, neu, isTime, after) {
    const a = k.uid, b = k.id;
    if (a === b || !okId(a) || !okId(b)) return false;
    if (!hasOnly(neu, FAM_KEYS) || (has(neu, 'inv') && !okId(neu.inv)) || (has(neu, 'room') && neu.room !== 'family') || (has(neu, '_s') && !isTime('_s'))) return false;
    const used = has(neu, 'inv') && typeof after === 'function' && after(`faminv/${neu.inv}`) === null;   // 這一批把那份邀請刪掉了
    if (uid === a) {
      if (fam(b, a)) return true;
      if (used && inviteFrom(neu.inv, b)) return true;
      if (neu.room === 'family') { const r = doc('rooms/family'); return !!r && r.open === true && inRoom(r, a) && inRoom(r, b); }
      return false;
    }
    return uid === b && used && inviteFrom(neu.inv, a);   // 接受邀請的人替送邀請的人寫那一邊
  }
  function validInvite(d, isTime) {
    if (!hasOnly(d, INV_KEYS) || !hasAll(d, INV_NEED)) return false;
    if (typeof d.fromName !== 'string' || !sizeIn(d.fromName, 0, 60)) return false;
    if (has(d, '_s') && !isTime('_s')) return false;
    if (has(d, 'to') === has(d, 'exp')) return false;   // email 邀請或邀請連結，二選一
    if (has(d, 'to')) return typeof d.to === 'string' && d.to.length <= 200 && d.to.toLowerCase() === d.to && EMAIL.test(d.to) && d.to !== email;
    return typeof d.exp === 'number' && d.exp > now && d.exp <= now + LINK_MS + 3600000;   // 到期時間是網頁算的：容許手機的時鐘快一個小時以內
  }

  /* ---------- 每個人的資料 ----------
     家人：兩邊都在就看得到（上面）。教室：得先在自己這邊寫一張「我透過哪個教室看他」的字條 users/{我}/sees/{他} = { room }，
     每次讀的時候都拿那個教室現在的內容來核對，所以字條亂寫沒有用，被移出教室或關掉開關就馬上看不到 */
  function canSee(b) { return famPair(b) || roomSee(b); }
  function roomSee(b) {
    const note = doc(`users/${uid}/sees/${b}`);
    if (!note) return false;
    const id = has(note, 'room') ? note.room : '';
    if (!okId(id)) return false;
    const r = doc(`rooms/${id}`);
    return !!r && inRoom(r, uid) && inRoom(r, b) && (r.coach === uid || r.open === true);
  }
  const canRead = b => signedIn && (uid === b || canSee(b));
  /** 家人看得到哪些（社群頁「家人看得到」）：b 在自己的簡介 users/{b} 的 famHide 關掉的集合（筆記、活動），
      只靠家人看得到 b 的人讀到的是空的（讀得進來、拿不到東西，網頁和 AI 都不會出錯）；也透過教室看得到的，照教室 */
  function famHidden(path, isList) {
    const k = isList ? collKind(path) : docKind(path);
    if (k.kind !== 'store' || !FAM_HIDE.includes(k.coll) || !signedIn || uid === k.uid || !okId(k.uid)) return false;
    const p = doc(`users/${k.uid}`);
    if (!p || !Array.isArray(p.famHide) || !p.famHide.includes(k.coll)) return false;
    return !roomSee(k.uid);
  }
  /** 我是 b 的教練：透過字條上的教室（我開的、b 已經加入）。教練看得到學生自己錄的影片和聲音（videos），家人、同學看不到 */
  function iCoach(b) {
    if (!signedIn || !okId(b) || b === uid) return false;
    const note = doc(`users/${uid}/sees/${b}`);
    const id = note && has(note, 'room') ? note.room : '';
    if (!okId(id) || id === 'family') return false;
    const r = doc(`rooms/${id}`);
    return !!r && r.coach === uid && inList(r.members, b);
  }

  /** 讀一份文件 */
  function canGet(path) {
    const k = docKind(path);
    switch (k.kind) {
      case 'family': return signedIn && (family() === null || onList() || isOwner());
      case 'room': { if (!signedIn) return false; const r = doc(path); return r === null || roomVisible(r); }   // 還沒有這個教室：讓登入的人問得到「沒有」
      case 'profile': case 'store': case 'feed': return canRead(k.uid);
      case 'own': return signedIn && (uid === k.uid || (k.coll === 'videos' && iCoach(k.uid)));   // 只有本人；影片（和聲音）多給那個教室的教練看（家人、同學不行）
      case 'inbox': case 'coachv': case 'cnote': { if (!signedIn) return false; if (uid === k.uid) return true; const d = doc(path); return !!d && d.from === uid; }   // 教練傳的影片也一樣：只有學生本人和傳的教練（家人、同學都不行）
      case 'watch': return signedIn && (uid === k.uid || uid === k.id);   // 學生本人和那位教練
      case 'fam': return signedIn && (uid === k.uid || uid === k.id);   // 自己的那幾邊，和別人「把我當家人」的那一邊
      case 'faminv': { if (!signedIn) return false; const d = doc(path); return d === null || d.from === uid || (has(d, 'to') ? d.to === email : true); }   // 邀請連結：拿得到連結的人都讀得到
      default: return false;
    }
  }
  /** 列出一個集合。where 是 [[欄位, 比較方式, 值], …]；條件要對得上規則，才保證列出來的每一筆都是這個人看得到的 */
  function canList(path, where) {
    const k = collKind(path);
    const asks = (f, op, v) => where.some(w => w[0] === f && w[1] === op && w[2] === v);
    switch (k.kind) {
      // 教室要照三種身分各查一次：我教的、我加入的、邀請我的
      case 'rooms': return signedIn && (asks('coach', '==', uid) || asks('members', 'array-contains', uid) || asks('invited', 'array-contains', email));
      case 'store': case 'feed': return canRead(k.uid);
      case 'own': return signedIn && (uid === k.uid || (k.coll === 'videos' && iCoach(k.uid)));
      // 指派的課表：本人可以整個列出來；放的人只能查自己放的（where from == 我）
      case 'inbox': case 'coachv': case 'cnote': return signedIn && (uid === k.uid || asks('from', '==', uid));
      case 'fam': case 'watch': return signedIn && uid === k.uid;
      // 邀請：我送出的（where from == 我）、寄給我的（where to == 我的 email）
      case 'faminv': return signedIn && (asks('from', '==', uid) || asks('to', '==', email));
      default: return false;
    }
  }
  /**
   * 寫一份文件。old 是現在的內容（沒有就是 null），neu 是寫完之後的樣子（刪除就是 null）。
   * isTime(欄位)：那個欄位是不是伺服器的時間（這次請伺服器蓋的，或原本就有、這次沒動到）。
   * after(路徑)：同一批全部寫完之後那份文件的樣子（null 是刪掉）；這一批沒有動到的是 undefined。
   */
  /* ---------- 教練幫學生記訓練（D48） ----------
     教練可以直接寫進「自己教室裡已經加入的學生」的 users/{學生}/logs（一筆訓練紀錄）和 exercises（紀錄用到、學生動作庫裡還沒有的動作）。
     那一筆的 d（JSON）裡要有 coach: { uid: 教練自己, room: 教室, name }；學生改過也留著這一欄。
     教練只動得到自己記的那幾筆：紀錄可以改、刪（刪的時候同一批寫墓碑 gone/logs_{代號}，學生別台裝置才知道刪了）；動作只能新增，不能改、不能刪。
     學生退出教室（或教練被換掉）之後，教練就再也動不到 */
  const coachOf = rec => {
    if (!isMap(rec) || typeof rec.d !== 'string' || rec.d.length > 900000) return null;
    let d; try { d = JSON.parse(rec.d); } catch (e) { return null; }
    const c = isMap(d) ? d.coach : null;
    return isMap(c) && typeof c.uid === 'string' && okId(c.room) && typeof d.id === 'string' && d.id === rec.id ? c : null;
  };
  const coachRoom = (room, stu) => { if (room === FAM_ROOM || room === 'family') return false; const r = doc(`rooms/${room}`); return !!r && r.coach === uid && inList(r.members, stu); };
  const docIdOf = id => encodeURIComponent(id).replace(/\./g, '%2E');
  function coachStore(k, op, old, neu, isTime, after) {
    if (!signedIn || uid === k.uid || !okId(k.uid)) return false;
    if (k.coll === 'logs' || k.coll === 'exercises') {
      const was = old ? coachOf(old) : null;
      if (old && !(k.coll === 'logs' && was && was.uid === uid && coachRoom(was.room, k.uid))) return false;
      if (op === 'delete') return true;
      if (!hasOnly(neu, DOC_FIELDS) || typeof neu.id !== 'string' || docIdOf(neu.id) !== k.id || typeof neu._u !== 'number' || (has(neu, '_s') && !isTime('_s'))) return false;
      const now = coachOf(neu);
      return !!now && now.uid === uid && (!was || was.room === now.room) && typeof now.name === 'string' && sizeIn(now.name, 0, 60) && coachRoom(now.room, k.uid);
    }
    if (k.coll === 'gone') {   // 刪掉自己記的那一筆時的墓碑
      if (op === 'delete' || !hasOnly(neu, ['st', 'id', '_u', '_s']) || neu.st !== 'logs' || typeof neu.id !== 'string' || typeof neu._u !== 'number' || (has(neu, '_s') && !isTime('_s'))) return false;
      const lp = `users/${k.uid}/logs/${docIdOf(neu.id)}`;
      if (k.id !== 'logs_' + docIdOf(neu.id) || typeof after !== 'function' || after(lp) !== null) return false;
      const c = coachOf(doc(lp));
      return !!c && c.uid === uid && coachRoom(c.room, k.uid);
    }
    return false;
  }

  function canWrite(path, old, neu, isTime, after) {
    const k = docKind(path);
    const op = neu === null ? 'delete' : old === null ? 'create' : 'update';
    if (neu !== null && !isMap(neu)) return false;
    switch (k.kind) {
      case 'family':
        if (op === 'delete') return false;
        if (op === 'create') return signedIn && familyShape(neu) && neu.owner === uid;
        return isOwner() && familyShape(neu) && neu.owner === old.owner;
      case 'room':
        if (!signedIn) return false;
        if (op === 'delete') return old !== null && old.coach === uid;
        // 開教室：自己當教練，一開始沒有學生。「family」這個 id 是舊的家人教室（搬成家人用），不能再新開
        if (op === 'create') return okId(k.id) && validRoom(neu, isTime) && neu.coach === uid && neu.members.length === 0 && k.id !== 'family';
        return validRoom(neu, isTime) && (coachEdits(old, neu) || joins(old, neu) || leaves(old, neu) || declines(old, neu));
      case 'profile':
        return signedIn && uid === k.uid;
      case 'store':
        if (signedIn && uid === k.uid) return op === 'delete' || k.coll !== 'notes' || noteShape(k, neu);
        return coachStore(k, op, old, neu, isTime, after);
      case 'own':
        return signedIn && uid === k.uid && (op === 'delete' || ownShape(k, neu));
      case 'inbox': {
        // 指派的課表：users/{學生}/inbox/{id} = { from, fromName, room, d（課表的 JSON 字串）, _u, _s }
        // 只有「那個教室的教練」可以放給「已經加入那個教室的學生」。家人不能互相指派（room 寫 '_fam' 的，和透過舊的「家人」教室的，一律擋下）。
        // 收到的人和放的人看得到、刪得掉；不能改
        if (!signedIn) return false;
        if (op === 'update') return false;
        if (op === 'delete') return uid === k.uid || (old !== null && old.from === uid);
        if (!hasOnly(neu, INBOX_KEYS) || !hasAll(neu, INBOX_NEED)) return false;
        if (neu.from !== uid) return false;
        if (typeof neu.fromName !== 'string' || !sizeIn(neu.fromName, 0, 60)) return false;
        if (typeof neu.d !== 'string' || neu.d.length > 300000) return false;
        if (typeof neu._u !== 'number') return false;
        if (has(neu, '_s') && !isTime('_s')) return false;
        if (!okId(neu.room)) return false;
        if (neu.room === FAM_ROOM || neu.room === 'family') return false;   // 家人不能指派課表，只有教練可以
        const r = doc(`rooms/${neu.room}`);
        return !!r && r.coach === uid && inList(r.members, k.uid);
      }
      case 'coachv': {
        // 教練傳給學生的影片：users/{學生}/coachv/{id} = { from, fromName, room, d, _u, _s }。檔案本體在教練的 R2 資料夾（算教練的空間，見 videos.mjs）。
        // 只有「那個教室的教練」可以放給「已經加入那個教室的學生」；只有傳的教練刪得掉（學生不能刪：檔案佔的是教練的空間）；不能改。
        // 學生之後退出教室，影片照樣留著，學生和教練都還看得到
        if (!signedIn) return false;
        if (op === 'update') return false;
        if (op === 'delete') return old !== null && old.from === uid;
        if (!okId(k.id) || !hasOnly(neu, INBOX_KEYS) || !hasAll(neu, INBOX_NEED)) return false;
        if (neu.from !== uid || uid === k.uid) return false;
        if (typeof neu.fromName !== 'string' || !sizeIn(neu.fromName, 0, 60)) return false;
        if (typeof neu.d !== 'string' || neu.d.length > COACHV_MAX) return false;
        if (typeof neu._u !== 'number') return false;
        if (has(neu, '_s') && !isTime('_s')) return false;
        if (!okId(neu.room) || neu.room === FAM_ROOM || neu.room === 'family') return false;
        const r = doc(`rooms/${neu.room}`);
        return !!r && r.coach === uid && inList(r.members, k.uid);
      }
      case 'cnote': {
        // 教練寫在學生紀錄上的筆記：只有「那個教室的教練」寫給「已經加入那個教室的學生」；寫的教練可以改內容（教室、寫的人不能換）、刪掉；學生只能看
        if (!signedIn) return false;
        if (op === 'delete') return old !== null && old.from === uid;
        if (!okId(k.id) || !hasOnly(neu, INBOX_KEYS) || !hasAll(neu, INBOX_NEED)) return false;
        if (neu.from !== uid || uid === k.uid) return false;
        if (op === 'update' && (old.from !== uid || neu.room !== old.room)) return false;
        if (typeof neu.fromName !== 'string' || !sizeIn(neu.fromName, 0, 60)) return false;
        if (!cnoteD(neu.d) || typeof neu._u !== 'number') return false;
        if (has(neu, '_s') && !isTime('_s')) return false;
        if (!okId(neu.room) || neu.room === FAM_ROOM || neu.room === 'family') return false;
        const r = doc(`rooms/${neu.room}`);
        return !!r && r.coach === uid && inList(r.members, k.uid);
      }
      case 'watch': {
        // 教練正在即時看學生訓練：users/{學生}/watch/{教練} = { room, name, _s }。只有「那個教室的教練」寫自己那一份（文件代號就是教練），
        // 學生和那位教練都刪得掉（學生不能寫）
        if (!signedIn) return false;
        if (op === 'delete') return uid === k.uid || uid === k.id;
        if (uid !== k.id || uid === k.uid || !hasOnly(neu, WATCH_KEYS) || !has(neu, '_s') || !isTime('_s')) return false;
        if (typeof neu.name !== 'string' || !sizeIn(neu.name, 0, 60)) return false;
        if (!okId(neu.room) || neu.room === FAM_ROOM || neu.room === 'family') return false;
        const r = doc(`rooms/${neu.room}`);
        return !!r && r.coach === uid && inList(r.members, k.uid);
      }
      case 'feed':   // 加油、留言（看上面 feedShape）
        if (!signedIn) return false;
        if (op === 'delete') return uid === k.uid || (old !== null && old.from === uid);
        return op === 'create' && neu.from === uid && isTime('_s') && feedShape(k, neu) && canRead(k.uid);
      case 'fam':
        if (!signedIn) return false;
        if (op === 'delete') return uid === k.uid || uid === k.id;   // 兩個人都可以拆掉任何一邊
        return famWrite(k, neu, isTime, after);
      case 'faminv':
        if (!signedIn) return false;
        if (op === 'update') return false;
        if (op === 'delete') return old === null || old.from === uid || (has(old, 'to') ? old.to === email : true);   // 送的人收回；收到的人接受或不要；邀請連結：拿到連結的人用掉
        return okId(k.id) && validInvite(neu, isTime) && neu.from === uid && neu.fromEmail === email && (has(neu, 'to') || k.id.length >= 20);   // 邀請連結的代號要夠長，猜不到
      default: return false;
    }
  }
  /** 要「只改幾欄」的那份文件不存在的時候，可不可以老實說「沒有這份文件」（不行的話一律說沒有權限，免得被拿來探別人有什麼） */
  function mayKnowMissing(path) {
    const k = docKind(path);
    switch (k.kind) {
      case 'family': return signedIn;
      case 'room': return signedIn;
      case 'profile': case 'store': case 'own': case 'inbox': case 'coachv': case 'cnote': case 'feed': case 'fam': case 'watch': return signedIn && uid === k.uid;
      default: return false;
    }
  }
  return { uid, email, signedIn, missing, canGet, canList, canWrite, mayKnowMissing, famHidden };
}

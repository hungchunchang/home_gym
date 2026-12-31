// 資料庫（Cloudflare D1）的幾個小幫手。全部的程式都從這裡下指令，好處有兩個：
// 一、寫法短；二、資料表還沒建的時候（剛建好的資料庫）會自己建好再重做一次，平常不多花任何一次查詢。
// 免費方案一個請求最多 50 次查詢（batch 裡的每一句都算），所以每個請求用到的句數要少，而且不能隨資料筆數變多。

import { SCHEMA } from './schema.mjs';
import { REMIND_SCHEMA } from './remind-schema.mjs';

const TABLES = [...SCHEMA, ...REMIND_SCHEMA];

const noTable = e => /no such table/i.test(String((e && e.message) || e));
const prep = (db, sql, args) => (args.length ? db.prepare(sql).bind(...args) : db.prepare(sql));
async function run(db, fn) {
  try { return await fn(); }
  catch (e) {
    if (!noTable(e)) throw e;
    await db.batch(TABLES.map(s => db.prepare(s)));
    return fn();
  }
}

/** 一句查詢，回傳每一列（物件的陣列）。寫入的句子加 RETURNING 就拿得到被動到的那幾列 */
export async function all(db, sql, ...args) { return (await run(db, () => prep(db, sql, args).all())).results || []; }
/** 一句查詢的第一列；沒有就是 null */
export async function first(db, sql, ...args) { return (await all(db, sql, ...args))[0] || null; }
/** 幾句一起做：全部成功或全部不算。list 是 [[sql, ...參數], …]，回傳每一句的列 */
export async function batch(db, list) {
  return (await run(db, () => db.batch(list.map(([sql, ...args]) => prep(db, sql, args))))).map(r => r.results || []);
}
/** 自己把資料表建好（平常用不到：第一次用到的時候會自己建） */
export const createTables = db => db.batch(TABLES.map(s => db.prepare(s)));

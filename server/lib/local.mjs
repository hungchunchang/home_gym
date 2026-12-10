// 在伺服器裡面「當作某個人」讀寫：長得跟指令列工具連雲端用的那個 session 一模一樣
// （cli/lib/store.mjs 的 makeSession），所以 cli/lib/actions.mjs 可以原封不動在這裡面跑（連接器用）。
// 存取規則照常管著，跟那個人自己從網頁或指令列來是一樣的。

import { read, commit, resultsData, LIMITS } from './store.mjs';
import { todayIn, sleep } from './util.mjs';

function fail(code, message) { const e = new Error(message); e.code = code; return e; }
/* 我們的錯誤 → 指令列工具那邊的代號和說法（跟 cli/lib/store.mjs 的 apiError 一樣） */
function translate(e) {
  if (!e || typeof e.code !== 'string' || !e.status) return e;
  if (e.code === 'permission-denied') return fail('permission-denied', '沒有權限（看不到這個人，或這件事不是你能做的）。');
  if (e.code === 'unauthenticated') return fail('unauthenticated', '登入已經失效，請重新登入。');
  if (e.code === 'not-found') return fail('not-found', '找不到這筆資料。');
  if (e.code === 'invalid-argument') return fail('invalid', `雲端不接受這個請求（${String(e.message).slice(0, 200)}）。`);
  if (e.code === 'already-exists') return fail('invalid', String(e.message));
  if (e.code === 'aborted') return fail('cloud', '同一份資料剛好有別的地方在改，這次沒有寫進去。請再試一次。');
  return fail('cloud', `雲端回報錯誤（${String(e.message).slice(0, 200)}）。`);
}
/* 指令列工具的寫入 → 這裡的寫入：伺服器時間、陣列加減，都是放在那個欄位上的記號 */
function toWrite(w) {
  if (!w || typeof w !== 'object') throw fail('invalid', '寫入的每一項要有 set、update 或 delete。');
  if (typeof w.delete === 'string') return { delete: w.delete };
  const kind = typeof w.set === 'string' ? 'set' : typeof w.update === 'string' ? 'update' : null;
  if (!kind) throw fail('invalid', '寫入的每一項要有 set、update 或 delete。');
  const data = { ...(w.data || {}) };
  for (const f of w.serverTime || []) data[f] = { $serverTime: true };
  if (kind === 'update') {
    for (const [f, list] of Object.entries(w.arrayUnion || {})) data[f] = { $arrayUnion: list };
    for (const [f, list] of Object.entries(w.arrayRemove || {})) data[f] = { $arrayRemove: list };
  }
  return { [kind]: w[kind], data };
}

/**
 * 當作 user 這個人讀寫。
 *   user  authenticate() 或 getAccount() 給的那個人（verified 要是 true，存取規則才會放行）
 *   site  運動筆記的網址（給要顯示網址的地方用）；today 不給的話用 env.TIMEZONE（預設 Asia/Taipei）的今天
 *   app   從哪一個 AI 應用程式連進來的（連接器才有，例如 Claude）：存課表的時候記在課表上
 * 回傳 { uid, email, name, site, app, today(),getDoc(路徑), listDocs(集合路徑), query(集合路徑, 欄位, 比較方式, 值), commit(寫入) }
 */
export function localSession(env, user, { site = '', today, app = '' } = {}) {
  const who = { uid: user.uid, email: user.email, verified: user.verified === true };
  const run = async fn => { try { return await fn(); } catch (e) { throw translate(e); } };
  const one = async op => resultsData(await read(env, who, [op]))[0];
  const rows = list => list.map(d => ({ id: d.id, data: d.data || {} }));
  return {
    uid: user.uid, email: String(user.email || '').toLowerCase(), name: user.name || '', site: String(site || '').replace(/\/+$/, ''), app: String(app || '').slice(0, 40),
    today: typeof today === 'function' ? today : () => todayIn(env.TIMEZONE),
    getDoc: path => run(async () => { const d = await one({ get: path }); return d ? d.data || {} : null; }),
    listDocs: collectionPath => run(async () => rows(await one({ list: collectionPath }))),
    query: (collectionPath, field, op, value) => run(async () => rows(await one({ list: collectionPath, where: [[field, op, value]] }))),
    commit: writes => run(async () => {
      const list = (writes || []).map(toWrite);
      for (let i = 0; i < list.length; i += LIMITS.writes) {   // 一次最多送這麼多筆；更多的分成幾次
        const part = list.slice(i, i + LIMITS.writes);
        try { await commit(env, who, part); }
        catch (e) { if (!e || e.code !== 'aborted') throw e; await sleep(200); await commit(env, who, part); }
      }
      return { written: list.length };
    }),
  };
}

// 連雲端：運動筆記自己的網站（<網址>/api/read、/api/commit、/api/me），帶著那個人的個人通行碼。
// 雲端的存取規則照常管著（只能改自己的、只看得到教室讓你看的人）；這裡只負責把話傳過去、把錯誤講成人看得懂的。
// 這個檔案不碰檔案、不用任何 Node 才有的東西（只用 fetch），所以指令列工具以外的地方也能直接拿去用。

/** 帶著代號的錯誤：code 給程式看，message 給人看，details 是一條一條的細節（有的話） */
export function fail(code, message, details) { const e = new Error(message); e.code = code; if (details) e.details = details; return e; }

/** 一筆資料在雲端的文件名字：跟網頁用的是同一個算法（點和斜線都要換掉） */
export const docId = id => encodeURIComponent(String(id)).replace(/\./g, '%2E');

/** 隨機的文件名字：20 個英數字 */
export function autoId() {
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  const c = globalThis.crypto; let out = '';
  while (out.length < 20) {
    const bytes = new Uint8Array(40);
    if (c && c.getRandomValues) c.getRandomValues(bytes); else for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
    for (const b of bytes) { if (b < 248 && out.length < 20) out += A[b % 62]; }
  }
  return out;
}

const pad = n => String(n).padStart(2, '0');
const localToday = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
const cleanSite = s => String(s || '').trim().replace(/#.*$/, '').replace(/\/+$/, '');
const wait = ms => new Promise(r => setTimeout(r, ms));

/* 雲端一次收的量有上限（一次 60 筆、全部內容 1.9 MB），超過的要分成幾次送。
   大小照雲端的算法估：每一份文件的 JSON 會再包一層（引號多跳脫一次），所以這裡也包一層來量，並且留一點餘裕 */
const MAX_WRITES = 60, MAX_BYTES = 900000;      // 雲端一次最多收 60 筆、1 MiB
const utf8 = t => new TextEncoder().encode(t).length;
const costOf = w => 3 * utf8(w.set || w.update || w.delete) + 40 + (w.data ? utf8(JSON.stringify(JSON.stringify(w.data))) : 0);
const OPS = new Set(['==', '>', 'array-contains']);       // 雲端認得的比較方式

/* 雲端說不行的時候：{ error: { code, message } } 加上 HTTP 的狀態碼 → 我們自己的代號和說法 */
function apiError(status, body) {
  const err = body && typeof body === 'object' && body.error && typeof body.error === 'object' ? body.error : null;
  const code = err && typeof err.code === 'string' ? err.code : '';
  const said = err && typeof err.message === 'string' ? err.message.slice(0, 200) : '';
  if (code === 'permission-denied' || (!code && status === 403)) return fail('permission-denied', '沒有權限（看不到這個人，或這件事不是你能做的）。');
  if (code === 'unauthenticated' || (!code && status === 401)) return fail('unauthenticated', '登入已經失效，請重新執行：home-gym login');
  if (code === 'not-found') return fail('not-found', '找不到這筆資料。');
  if (code === 'invalid-argument' || (!code && status === 400)) return fail('invalid', `雲端不接受這個請求（${said || 'HTTP ' + status}）。`);
  if (code === 'already-exists') return fail('invalid', said);
  if (code === 'aborted') return fail('cloud', '同一份資料剛好有別的地方在改，這次沒有寫進去。請再試一次。');
  return fail('cloud', `雲端回報錯誤（${said || 'HTTP ' + status}）。`);
}

/**
 * 問網站「這個通行碼是誰的」。回傳 { uid, email, name, photo }；通行碼不能用（或沒有帶）回傳 null。
 * 那個網址根本不是運動筆記的話丟 bad-config；連不上丟 network。
 */
export async function fetchMe({ site, token, fetch: f } = {}) {
  const doFetch = f || ((...a) => fetch(...a));
  let res;
  try { res = await doFetch(`${cleanSite(site)}/api/me`, { headers: token ? { authorization: 'Bearer ' + token } : {} }); }
  catch (e) { throw fail('network', '連不上雲端，請確認網址和網路。'); }
  let j = null;
  try { j = await res.json(); } catch (e) { /* 不是 JSON：下面會說 */ }
  const isObj = j && typeof j === 'object' && !Array.isArray(j);
  if (res.status === 401 && isObj && j.error) return null;
  if (!res.ok || !isObj || !('user' in j)) throw fail('bad-config', `這個網址不是 HomeGym家裡健身（HTTP ${res.status}）。請確認網址。`);
  const u = j.user;
  return u && u.uid ? { uid: String(u.uid), email: String(u.email || '').toLowerCase(), name: String(u.name || ''), photo: String(u.photo || '') } : null;
}

/* 寫入的每一項 → 雲端要的樣子。伺服器時間、陣列加減，都是放在那個欄位上的記號 */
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
 * 開始連雲端。
 *   uid、email、name  登入的那個人
 *   site              運動筆記的網址
 *   token             那個人的個人通行碼（hgp_ 開頭）
 *   today             () => 'YYYY-MM-DD'：今天是哪一天（不給就用這台機器的日期）
 *   fetch             測試時換掉用的
 * 回傳 { uid, email, name, site, today(), getDoc(路徑), listDocs(集合路徑), query(集合路徑, 欄位, 比較方式, 值), commit(寫入) }
 *   getDoc    那份文件的內容；沒有這份文件是 null
 *   listDocs  整個集合：[{ id, data }]
 *   query     符合條件的：[{ id, data }]。比較方式：'=='、'>'、'array-contains'
 *   commit    [{ set: 路徑, data, serverTime?: [欄位] }（整份換掉）
 *              | { update: 路徑, data, serverTime?, arrayUnion?: { 欄位: [值] }, arrayRemove?: { 欄位: [值] } }（只改這幾欄；文件要已經在）
 *              | { delete: 路徑 }]
 *             一次送出去的全部一起成功或一起失敗。雲端一次最多收 60 筆、1 MiB：超過的照順序分成幾次送，
 *             那時候是一批一批各自算（前面的批已經寫進去了），所以要先有的東西請排在前面。回傳 { written: 筆數 }
 * 路徑和文件的樣子跟網頁用的一樣（users/{uid}/plans/{docId(id)} = { id, d, _u, _s }…）；_s 讀回來是毫秒數。
 */
export function makeSession({ uid, email, name, site, token, today, fetch: f } = {}) {
  const base = cleanSite(site);
  if (!base || !token || !uid) throw fail('not-signed-in', '還沒登入。請先執行：home-gym login');
  const doFetch = f || ((...a) => fetch(...a));

  async function call(path, body) {
    let res;
    try { res = await doFetch(`${base}/api/${path}`, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body) }); }
    catch (e) { throw fail('network', '連不上雲端，請確認網路。'); }
    let j = null;
    try { j = await res.json(); } catch (e) { /* 不是 JSON：下面當作錯誤 */ }
    if (res.ok && j && typeof j === 'object' && !j.error) return j;
    const err = apiError(res.status, j);
    err.aborted = !!(j && j.error && j.error.code === 'aborted');
    throw err;
  }
  async function read(op) {
    const j = await call('read', { ops: [op] });
    if (!Array.isArray(j.results) || j.results.length !== 1) throw fail('cloud', '雲端回的資料看不懂。');
    return j.results[0];
  }
  const rows = list => {
    if (!Array.isArray(list)) throw fail('cloud', '雲端回的資料看不懂。');
    return list.map(d => ({ id: String(d.id), data: d.data || {} }));
  };

  return {
    uid, email: email || '', name: name || '', site: base,
    today: typeof today === 'function' ? today : localToday,
    async getDoc(path) { const d = await read({ get: path }); return d ? d.data || {} : null; },
    async listDocs(collectionPath) { return rows(await read({ list: collectionPath })); },
    async query(collectionPath, field, op, value) {
      if (!OPS.has(op)) throw fail('invalid', `不支援的比較方式：${op}`);
      return rows(await read({ list: collectionPath, where: [[field, op, value]] }));
    },
    async commit(writes) {
      const list = (writes || []).map(toWrite);
      let batch = [], size = 0;
      const send = async () => {
        if (!batch.length) return;
        const body = { writes: batch };
        batch = []; size = 0;
        try { await call('commit', body); }
        catch (e) {
          if (!e.aborted) throw e;
          await wait(200);            // 剛好撞到別的地方在改同一份資料：什麼都沒寫進去，等一下再送一次
          await call('commit', body);
        }
      };
      for (const w of list) {
        const n = costOf(w);
        if (batch.length >= MAX_WRITES || (batch.length && size + n > MAX_BYTES)) await send();
        batch.push(w); size += n;
      }
      await send();
      return { written: list.length };
    },
  };
}

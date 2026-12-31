// 文件的讀和寫。資料長得跟原本放在 Firestore 的一樣：用路徑找的 JSON 文件
//   family/main、rooms/{id}、faminv/{id}、users/{uid}、users/{uid}/{exercises|plans|logs|kv|gone|sees|inbox|fam|feed}/{id}
// 每一次讀、每一筆寫都先過存取規則（rules.mjs）。
//
// 一個請求用到的資料庫查詢次數是固定的幾次，不會隨著讀幾份、寫幾筆變多（免費方案一個請求最多 50 次）：
//   讀：要的文件一次讀進來（最多再一次，讀規則要核對的教室）＋列集合最多兩句
//   寫：要核對的文件一次讀進來＋一個批次（核對版本、往前撥時間、刪、寫 共四句）

import { all, batch } from './db.mjs';
import { err, autoId, deepEqual, has, isMap, randomToken, sleep, utf8Length } from './util.mjs';
import { makeRules, NEED, docKind, collKind, okId, FAM_ROOM } from './rules.mjs';

export const LIMITS = {
  ops: 60,          // 一次最多讀幾項
  writes: 60,       // 一次最多寫幾筆
  where: 5,         // 一個查詢最多幾個條件
  doc: 1000000,     // 一份文件最大（位元組）
  batch: 1900000,   // 一次寫進資料庫的全部內容最大（位元組；D1 一個值最多 2 MB）
  attempts: 6,      // 撞到別人同時在改的時候，最多重做幾次
};
const OPS = ['==', '>', 'array-contains'];
/** 「請伺服器蓋時間」的記號（算規則的時候用；存進資料庫之前換成真正的時間） */
const STAMP = Object.freeze({ $serverTime: true });

/* ---------- 路徑 ---------- */
function segments(path, what) {
  const bad = () => err('invalid-argument', `${what}：路徑不對。`);
  if (typeof path !== 'string' || !path || path.length > 1024) throw bad();
  const p = path.split('/');
  if (p.some(s => !s || s === '.' || s === '..' || /[\u0000-\u001f\u007f]/.test(s) || /^__.*__$/.test(s))) throw bad();
  return p;
}
function docPath(path, what) { if (segments(path, what).length % 2) throw err('invalid-argument', `${what}：這不是一份文件的路徑。`); return path; }
function collPath(path, what) { if (segments(path, what).length % 2 === 0) throw err('invalid-argument', `${what}：這不是一個集合的路徑。`); return path; }
const lastOf = path => path.slice(path.lastIndexOf('/') + 1);
const parentOf = path => path.slice(0, path.lastIndexOf('/'));

/* ---------- 讀進來的文件（這個請求裡同一份只讀一次） ---------- */
class Snapshot {
  constructor(db) { this.db = db; this.m = new Map(); }
  /** 把這些路徑的文件一次讀進來（已經讀過的不再讀） */
  async load(paths) {
    const want = [...new Set(paths)].filter(p => !this.m.has(p));
    if (!want.length) return;
    const rows = await all(this.db, `SELECT path, data, v FROM docs WHERE path IN (SELECT value FROM json_each(?1))`, JSON.stringify(want));
    for (const p of want) this.m.set(p, { raw: null, v: 0, data: null });
    for (const r of rows) this.m.set(r.path, { raw: r.data, v: r.v, data: undefined });
  }
  /** 內容：物件、null（沒有這份文件），或 undefined（還沒讀進來） */
  get(path) {
    const e = this.m.get(path);
    if (!e) return undefined;
    if (e.data === undefined) e.data = JSON.parse(e.raw);
    return e.data;
  }
  raw(path) { return this.m.get(path).raw; }
  versions() { return [...this.m].map(([p, e]) => ({ p, v: e.v })); }
}
/** 問規則；缺文件就讀進來再問，直到問得出來。ask() 回傳答案，中途缺文件的話回傳 undefined */
async function settle(snap, rules, ask) {
  for (let round = 0; round < 6; round++) {
    rules.missing.clear();
    const out = ask();
    if (out !== undefined) return out;
    if (!rules.missing.size) break;
    await snap.load([...rules.missing]);
  }
  throw new Error('規則一直問不出結果');
}
/** 問一條規則：true / false；缺文件回傳 undefined。規則裡出錯（資料長得不對）就當作不行，跟原本一樣 */
function verdict(fn) {
  try { return fn() === true; }
  catch (e) { if (e === NEED) return undefined; if (e instanceof TypeError) return false; throw e; }
}
const denied = i => err('permission-denied', `第 ${i + 1} 項：沒有權限（看不到這個人，或這件事不是你能做的）。`, { index: i });

/* ---------- 讀 ---------- */
function matches(data, [f, op, v]) {
  if (!has(data, f)) return false;
  const x = data[f];
  if (op === '==') return deepEqual(x, v);
  if (op === 'array-contains') return Array.isArray(x) && x.some(e => deepEqual(e, v));
  return (typeof x === 'number' && typeof v === 'number' && x > v) || (typeof x === 'string' && typeof v === 'string' && x > v);
}
function readOp(op, i) {
  const bad = why => err('invalid-argument', `第 ${i + 1} 項：${why}`, { index: i });
  if (!isMap(op)) throw bad('要是 { get: 路徑 } 或 { list: 集合路徑, where? }。');
  if (typeof op.get === 'string' && op.list === undefined) return { get: docPath(op.get, `第 ${i + 1} 項`) };
  if (typeof op.list !== 'string' || op.get !== undefined) throw bad('要是 { get: 路徑 } 或 { list: 集合路徑, where? }。');
  const where = op.where === undefined ? [] : op.where;
  if (!Array.isArray(where) || where.length > LIMITS.where) throw bad(`where 要是 [[欄位, 比較方式, 值], …]，最多 ${LIMITS.where} 個條件。`);
  for (const w of where) {
    if (!Array.isArray(w) || w.length !== 3 || typeof w[0] !== 'string' || !w[0] || /^__.*__$/.test(w[0])) throw bad('where 的每個條件要是 [欄位, 比較方式, 值]。');
    if (!OPS.includes(w[1])) throw bad(`不支援的比較方式：${String(w[1]).slice(0, 20)}（可以用 ==、>、array-contains）。`);
    if (w[1] === '>' && typeof w[2] !== 'number' && typeof w[2] !== 'string') throw bad('「>」只能比數字或文字。');
  }
  return { list: collPath(op.list, `第 ${i + 1} 項`), where };
}
/**
 * 讀。ops 是 [{ get: 路徑 } | { list: 集合路徑, where?: [[欄位, 比較方式, 值], …] }]。
 * 回傳和 ops 一一對應的結果：get → { id, path, raw } 或 null；list → [{ id, path, raw }, …]。raw 是那份文件的 JSON 文字。
 * 有任何一項不能讀，整個請求都不給（permission-denied，index 是第幾項）。
 */
export async function read(env, user, ops) {
  if (!Array.isArray(ops) || ops.length > LIMITS.ops) throw err('invalid-argument', `ops 要是陣列，一次最多 ${LIMITS.ops} 項。`);
  const list = ops.map(readOp);
  const snap = new Snapshot(env.DB), rules = makeRules(user, p => snap.get(p), Date.now());
  // 規則會用到的先一次讀進來：要讀的文件；看別人的時候，兩個人的家人那兩邊和「我透過哪個教室看他」的字條
  const seed = [];
  for (const op of list) {
    if (op.get) seed.push(op.get);
    const k = op.get ? docKind(op.get) : collKind(op.list);
    if ((k.kind === 'profile' || k.kind === 'store' || k.kind === 'feed') && rules.uid && k.uid !== rules.uid && okId(k.uid)) seed.push(`users/${rules.uid}/fam/${k.uid}`, `users/${k.uid}/fam/${rules.uid}`, `users/${rules.uid}/sees/${k.uid}`);
  }
  await snap.load(seed);
  const answers = await settle(snap, rules, () => {
    const out = list.map(op => verdict(() => (op.get ? rules.canGet(op.get) : rules.canList(op.list, op.where))));
    if (out.includes(undefined)) return undefined;
    const hid = list.map((op, i) => out[i] && verdict(() => rules.famHidden(op.get || op.list, !op.get)));
    return hid.includes(undefined) ? undefined : out.map((ok, i) => (ok ? (hid[i] ? 'hide' : true) : false));
  });
  const no = answers.indexOf(false);
  if (no >= 0) throw denied(no);

  // 列集合：全部的集合一起查（最多兩句）。「_s > 上次同步的時間」直接在資料庫裡篩（有索引），其他條件拿出來再篩
  const results = list.map(op => (op.get ? (snap.raw(op.get) === null ? null : { id: lastOf(op.get), path: op.get, raw: snap.raw(op.get) }) : []));
  const plain = [], since = [];
  list.forEach((op, i) => {
    if (!op.list) return;
    const c = op.where.findIndex(w => w[0] === '_s' && w[1] === '>' && typeof w[2] === 'number');
    const rest = op.where.filter((w, j) => j !== c);
    if (c >= 0) since.push({ i, rest, arg: [op.list, op.where[c][2]] }); else plain.push({ i, rest, arg: op.list });
  });
  const fill = (group, rows) => {
    for (const r of rows) {
      const g = group[r.li];
      if (g.rest.length) { const data = JSON.parse(r.data); if (!g.rest.every(w => matches(data, w))) continue; }
      results[g.i].push({ id: r.id, path: r.path, raw: r.data });
    }
  };
  if (plain.length) fill(plain, await all(env.DB,
    `SELECT l.key AS li, d.path, d.id, d.data FROM json_each(?1) AS l JOIN docs AS d ON d.parent = l.value ORDER BY l.key, d.id`, JSON.stringify(plain.map(g => g.arg))));
  if (since.length) fill(since, await all(env.DB,
    `SELECT l.key AS li, d.path, d.id, d.data FROM json_each(?1) AS l JOIN docs AS d ON d.parent = json_extract(l.value, '$[0]') AND d.s > json_extract(l.value, '$[1]')
     WHERE typeof(d.s) IN ('integer', 'real') ORDER BY l.key, d.id`, JSON.stringify(since.map(g => g.arg))));
  // 家人關掉的（筆記、活動）：只靠家人看得到的人拿到空的
  answers.forEach((a, i) => { if (a === 'hide') results[i] = list[i].get ? null : []; });
  // Strava 的使用條款：一個人從 Strava 來的資料只能給他本人看（strava.mjs）。看別人的活動時，source 是 strava 的那幾筆當作沒有
  list.forEach((op, i) => {
    const k = op.get ? docKind(op.get) : collKind(op.list);
    if (k.kind !== 'store' || k.coll !== 'activities' || (user && k.uid === user.uid)) return;
    if (op.get) { if (results[i] && fromStrava(results[i].raw)) results[i] = null; }
    else results[i] = results[i].filter(e => !fromStrava(e.raw));
  });
  return results;
}
/** 一份活動的 JSON 文字是不是從 Strava 來的（d 裡面 source 是 strava） */
function fromStrava(raw) {
  if (!raw.includes('strava')) return false;
  try { const d = JSON.parse(JSON.parse(raw).d); return !!d && d.source === 'strava'; } catch (e) { return false; }
}
const entryText = e => `{"id":${JSON.stringify(e.id)},"path":${JSON.stringify(e.path)},"data":${e.raw}}`;
/** read() 的結果 → 回應裡 results 的 JSON 文字（文件的內容直接接上去，不拆開再包一次） */
export const resultsText = results => '[' + results.map(r => (r === null ? 'null' : Array.isArray(r) ? '[' + r.map(entryText).join(',') + ']' : entryText(r))).join(',') + ']';
/** read() 的結果 → 物件：{ id, path, data } | null | [{ id, path, data }] */
export const resultsData = results => results.map(r => { const one = e => ({ id: e.id, path: e.path, data: JSON.parse(e.raw) }); return r === null ? null : Array.isArray(r) ? r.map(one) : one(r); });

/* ---------- 寫 ---------- */
/** 欄位上的記號：{ $serverTime: true }、{ $arrayUnion: [..] }、{ $arrayRemove: [..] }。只在文件最上面一層的欄位上才算 */
function sentinel(v, bad) {
  if (!isMap(v)) return null;
  const ks = Object.keys(v);
  if (ks.length !== 1) return null;
  if (ks[0] === '$serverTime') { if (v.$serverTime !== true) throw bad('$serverTime 要寫成 { "$serverTime": true }。'); return 'time'; }
  if (ks[0] === '$arrayUnion' || ks[0] === '$arrayRemove') { if (!Array.isArray(v[ks[0]])) throw bad(`${ks[0]} 要是陣列。`); return ks[0] === '$arrayUnion' ? 'union' : 'remove'; }
  return null;
}
function writeOp(w, i) {
  const bad = why => err('invalid-argument', `第 ${i + 1} 筆：${why}`, { index: i });
  const shape = '要是 { set: 路徑, data, merge? }、{ update: 路徑, data }、{ delete: 路徑 } 或 { add: 集合路徑, data }。';
  if (!isMap(w)) throw bad(shape);
  const kinds = ['set', 'update', 'delete', 'add'].filter(k => w[k] !== undefined);
  if (kinds.length !== 1 || typeof w[kinds[0]] !== 'string') throw bad(shape);
  const kind = kinds[0], what = `第 ${i + 1} 筆`;
  if (kind === 'delete') return { kind, path: docPath(w.delete, what), id: null };
  if (!isMap(w.data)) throw bad('data 要是物件。');
  if (w.merge !== undefined && (kind !== 'set' || typeof w.merge !== 'boolean')) throw bad('merge 只能用在 set，而且要是 true 或 false。');
  const marks = {};
  for (const [f, v] of Object.entries(w.data)) {
    if (!f || /^__.*__$/.test(f)) throw bad(`欄位名字不對：${f.slice(0, 40)}`);
    const s = sentinel(v, bad);
    if (s) marks[f] = s;
  }
  if (kind === 'add') { const id = autoId(); return { kind: 'set', path: `${collPath(w.add, what)}/${id}`, data: w.data, marks, merge: false, id }; }
  return { kind, path: docPath(w[kind], what), data: w.data, marks, merge: kind === 'set' && w.merge === true, id: null };
}
/**
 * 照順序把每一筆寫入算出來，再一筆一筆過規則（規則看得到「這一批全部寫完之後」的樣子：用掉的邀請要在同一批刪掉）。
 * 回傳 路徑 → 寫完的樣子（null 是刪掉）；缺文件的話回傳 undefined（每一筆缺的一起記下來，下一輪一次讀進來）
 */
function plan(writes, snap, rules) {
  const after = new Map(), steps = [];
  for (const w of writes) {
    const old = after.has(w.path) ? after.get(w.path) : snap.get(w.path);
    const stamped = new Set();
    let neu = null;
    if (w.kind !== 'delete') {
      if (w.kind === 'update' && old === null) { steps.push({ w, gap: true }); continue; }   // 要改的那份不存在（下面再說是哪一種錯）
      const base = w.kind === 'set' && !w.merge ? {} : (old || {});
      neu = { ...base };
      for (const [f, v] of Object.entries(w.data)) {
        const mark = w.marks[f];
        if (!mark) { neu[f] = v; continue; }
        if (mark === 'time') { neu[f] = STAMP; stamped.add(f); continue; }
        const cur = Array.isArray(base[f]) ? base[f] : [], given = mark === 'union' ? v.$arrayUnion : v.$arrayRemove;
        if (mark === 'remove') neu[f] = cur.filter(x => !given.some(g => deepEqual(g, x)));
        else { const out = [...cur]; for (const g of given) if (!out.some(x => deepEqual(x, g))) out.push(g); neu[f] = out; }
      }
    }
    const isTime = f => stamped.has(f) || (old !== null && neu !== null && has(old, f) && has(neu, f) && deepEqual(neu[f], old[f]));
    steps.push({ w, old, neu, isTime });
    after.set(w.path, neu);
  }
  const final = p => (after.has(p) ? after.get(p) : undefined);
  let wait = false;   // 前面有一筆還缺文件：後面的照樣問（把缺的一起記下來），但先不下結論
  for (const [i, { w, gap, old, neu, isTime }] of steps.entries()) {
    if (gap) {
      // 要改的那份不存在：看得出來的人說「沒有這份文件」，其他人一律說沒有權限
      const may = verdict(() => rules.mayKnowMissing(w.path));
      if (may === undefined) { wait = true; continue; }
      if (wait) continue;
      throw may ? err('not-found', `第 ${i + 1} 筆：沒有這份文件，不能只改幾欄。`, { index: i }) : denied(i);
    }
    const ok = verdict(() => rules.canWrite(w.path, old, neu, isTime, final));
    if (ok === undefined) { wait = true; continue; }
    if (wait) continue;
    if (!ok) throw denied(i);
    // _s 一律是伺服器蓋的時間：同步靠它找「上次之後改過的」，所以不能自己填
    if (neu !== null && has(neu, '_s') && !isTime('_s')) throw err('invalid-argument', `第 ${i + 1} 筆：_s 是伺服器蓋的時間，不能自己填（請寫 { "$serverTime": true }）。`, { index: i });
  }
  return wait ? undefined : after;
}
/** 這一批新送出的家人 email 邀請：[{ p: 路徑, f: 誰送的, t: 給誰（email） }] */
function famInvites(after, snap) {
  const out = [];
  for (const [path, data] of after) {
    if (data === null || docKind(path).kind !== 'faminv' || snap.raw(path) !== null || typeof data.to !== 'string') continue;
    out.push({ p: path, f: String(data.from), t: data.to });
  }
  return out;
}
/** 重複的邀請擋下來：同一批裡送兩份、已經有一份還沒處理的（這一批刪掉的不算），或對方已經是家人了 */
async function noDupInvites(db, invs, gone) {
  const seen = new Set();
  for (const x of invs) { const k = x.f + '\n' + x.t; if (seen.has(k)) throw err('already-exists', '已經邀請過這個 email 了。'); seen.add(k); }
  const rows = await all(db, `SELECT
      EXISTS (SELECT 1 FROM docs AS d WHERE d.parent = 'faminv' AND json_extract(d.data, '$.from') = json_extract(e.value, '$.f') AND json_extract(d.data, '$.to') = json_extract(e.value, '$.t')
        AND d.path <> json_extract(e.value, '$.p') AND d.path NOT IN (SELECT value FROM json_each(?2))) AS dup,
      EXISTS (SELECT 1 FROM accounts AS a
        JOIN docs AS x ON x.path = 'users/' || json_extract(e.value, '$.f') || '/fam/' || a.uid
        JOIN docs AS y ON y.path = 'users/' || a.uid || '/fam/' || json_extract(e.value, '$.f')
        WHERE lower(a.email) = json_extract(e.value, '$.t')) AS fam
    FROM json_each(?1) AS e`, JSON.stringify(invs), JSON.stringify(gone));
  if (rows.some(r => r.fam)) throw err('already-exists', '你們已經是家人了。');
  if (rows.some(r => r.dup)) throw err('already-exists', '已經邀請過這個 email 了。');
}
/**
 * 寫。writes 是 [{ set: 路徑, data, merge? } | { update: 路徑, data } | { delete: 路徑 } | { add: 集合路徑, data }]，全部成功或全部不算。
 * 回傳 { ids（add 的那幾筆是新的代號，其他是 null）, time（這次提交的伺服器時間，毫秒）, attempts }。
 *
 * D1 沒有「先讀、想一想、再寫」的交易，所以這樣做：先把要核對的文件讀進來（記下每一份的版本），算好要寫什麼，
 * 再用一個批次寫進去；批次的第一句會核對那些文件的版本都沒變，有人改過的話整批作廢，從頭再做一次。
 */
export async function commit(env, user, writes) {
  if (!Array.isArray(writes) || writes.length > LIMITS.writes) throw err('invalid-argument', `writes 要是陣列，一次最多 ${LIMITS.writes} 筆。更多的請分成幾次送。`);
  const list = writes.map(writeOp), ids = list.map(w => w.id);
  if (!list.length) return { ids, time: Date.now(), attempts: 0 };
  const mark = '$T$' + randomToken(18), markJson = JSON.stringify(mark);   // 「蓋時間」的地方先放這個別人猜不到的字，寫進資料庫的那一句再換成時間
  // 規則會用到的先一次讀進來：要寫的文件；指派的課表要核對的教室；家人那一邊要核對的對方那一邊、邀請、舊的「家人」教室
  const seed = [];
  for (const w of list) {
    seed.push(w.path);
    if (w.kind === 'delete') continue;
    const k = docKind(w.path);
    if ((k.kind === 'inbox' || k.kind === 'coachv' || k.kind === 'cnote' || k.kind === 'watch') && okId(w.data.room) && w.data.room !== FAM_ROOM && w.data.room !== 'family') seed.push(`rooms/${w.data.room}`);   // 家人不能指派，不用讀
    if (k.kind === 'feed' && user && okId(k.uid) && k.uid !== user.uid) seed.push(`users/${user.uid}/fam/${k.uid}`, `users/${k.uid}/fam/${user.uid}`, `users/${user.uid}/sees/${k.uid}`);
    if (k.kind === 'fam') {
      if (okId(k.id)) seed.push(`users/${k.id}/fam/${k.uid}`);
      if (okId(w.data.inv)) seed.push(`faminv/${w.data.inv}`);
      if (w.data.room === 'family') seed.push('rooms/family');
    }
  }
  for (let attempt = 1; ; attempt++) {
    const snap = new Snapshot(env.DB), rules = makeRules(user, p => snap.get(p), Date.now());
    await snap.load(seed);
    const after = await settle(snap, rules, () => plan(list, snap, rules));
    const gone = [], put = [];
    for (const [path, data] of after) {
      if (data === null) { if (snap.raw(path) !== null) gone.push(path); continue; }
      const text = JSON.stringify(data, (k, v) => (v === STAMP ? mark : v));
      if (utf8Length(text) > LIMITS.doc) throw err('invalid-argument', `${path.slice(0, 80)}：這份文件太大了（上限 ${LIMITS.doc} 個位元組）。`);
      put.push({ p: path, c: parentOf(path), i: lastOf(path), d: text });
    }
    // 家人的 email 邀請不能重複：同一個人送給同一個 email 的邀請還在（還沒接受或不要），或已經是家人了，就不能再送一份（按兩次也一樣）
    const invs = famInvites(after, snap);
    if (invs.length) await noDupInvites(env.DB, invs, gone);
    const putJson = JSON.stringify(put);
    if (utf8Length(putJson) > LIMITS.batch) throw err('invalid-argument', '一次寫的內容太大了，請分成幾次送。');
    const steps = [
      // 讀進來核對過的文件，版本都要跟剛剛讀到的一樣（0 是「沒有這份文件」）；有不一樣的就放一個不合格的值進 guard，整批失敗
      [`INSERT INTO guard (ok) SELECT 0 FROM json_each(?1) AS e LEFT JOIN docs AS d ON d.path = json_extract(e.value, '$.p')
        WHERE coalesce(d.v, 0) <> json_extract(e.value, '$.v') LIMIT 1`, JSON.stringify(snap.versions())],
      // 伺服器時間：現在的時間，但一定比上一次提交大
      [`UPDATE meta SET v = CAST(max(v + 1, ?1) AS INTEGER) WHERE k = 'clock' RETURNING v`, Date.now()],
    ];
    if (gone.length) steps.push([`DELETE FROM docs WHERE path IN (SELECT value FROM json_each(?1))`, JSON.stringify(gone)]);
    // 上面檢查過之後、這一批寫進去之前，別的請求剛好送了同一份邀請：整批作廢，重做一次（重做的時候上面的檢查就擋下來）
    if (invs.length) steps.push([`INSERT INTO guard (ok) SELECT 0 FROM json_each(?1) AS e JOIN docs AS d ON d.parent = 'faminv'
      AND json_extract(d.data, '$.from') = json_extract(e.value, '$.f') AND json_extract(d.data, '$.to') = json_extract(e.value, '$.t') AND d.path <> json_extract(e.value, '$.p') LIMIT 1`, JSON.stringify(invs)]);
    if (put.length) steps.push([
      `INSERT INTO docs (path, parent, id, data, v)
       SELECT json_extract(value, '$.p'), json_extract(value, '$.c'), json_extract(value, '$.i'),
              replace(json_extract(value, '$.d'), ?2, (SELECT CAST(v AS TEXT) FROM meta WHERE k = 'clock')), (SELECT v FROM meta WHERE k = 'clock')
       FROM json_each(?1) WHERE true
       ON CONFLICT (path) DO UPDATE SET data = excluded.data, v = excluded.v`, putJson, markJson]);
    let rows;
    try { rows = await batch(env.DB, steps); }
    catch (e) {
      if (!/hg_guard|CHECK constraint/i.test(String((e && e.message) || e))) throw e;
      if (attempt >= LIMITS.attempts) throw err('aborted', '同一份資料剛好有別的地方在改，這次沒有寫進去。請再試一次。');
      await sleep(5 + Math.random() * 20 * attempt);
      continue;
    }
    const time = rows[1] && rows[1][0] && rows[1][0].v;
    if (!Number.isInteger(time)) throw new Error('伺服器時間沒有撥成功');
    return { ids, time, attempts: attempt };
  }
}

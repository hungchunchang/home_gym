// 動作的名稱：同一個動作有好幾種叫法（深蹲／背蹲舉／back squat）的時候，怎麼認、怎麼記。
//
// 每個人自己的動作庫裡，一個動作可以多兩個欄位：
//   aliases  其他名稱（字串的陣列）。課表、筆記裡用這些名稱，也找得到這個動作，不會多出一個重複的
//   sameAs   「它跟另一個動作是同一個」：那個動作的 id。不搬資料、不改課表和紀錄，只在讀的時候算在一起；拿掉就恢復原狀
//   apart    true：「分開算」。同義詞表同一列的動作本來會自己算在一起（見下面），標了這個就不算進去
// 同義詞表同一列的動作（keyOf 一樣的，例如「深蹲」和「背蹲舉」）不用本人說，讀的時候就自動算在同一個動作底下（canonId），
// 一樣不搬資料、不改紀錄；名稱後面多寫的 max、2RM、easy max、(205kg) 之類（baseName）不影響是哪一列。
// 名稱怎麼比：先整理過（normName）再比，所以全形半形、大小寫、空白、標點、括號的符號、臺和台，都不影響。
// 表裡「不同列」但很像的（徒手深蹲和槓鈴深蹲）只拿來提醒（similarTo），不會自己合併：要不要算同一個，是本人決定的。
// 這個檔案只算，不讀寫、不連網路、不用 Node 專有的東西；網頁要用的時候整個抄過去。

const str = v => (v == null ? '' : String(v).trim());
const listOf = x => (x instanceof Map ? [...x.values()] : Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : []).filter(e => e && e.id != null);
const mapOf = x => (x instanceof Map ? x : new Map(listOf(x).map(e => [e.id, e])));

/** 一個動作最多幾個其他名稱、每個名稱最多幾個字 */
export const MAX_ALIASES = 20, MAX_NAME = 60;

/** 名稱整理成拿來比的樣子：全形變半形、小寫、臺變台，空白、標點、括號和其他符號都拿掉（括號裡的字留著） */
export function normName(v) {
  return String(v == null ? '' : v).normalize('NFKC').toLowerCase().replace(/臺/g, '台').replace(/[\p{P}\p{S}\p{Z}\p{C}]/gu, '');
}
/**
 * 名稱拿掉後面多寫的測試、重量、組數：「深蹲 max」「相撲硬舉 easy max (205kg)」「臥推 3RM」「前蹲舉 5x5」都是那個動作本身。
 * 只拿掉最後面的；拿完是空的就回原本的名稱
 */
const TAIL = [
  /[\s　]*[(（][^()（）]*\d[^()（）]*[)）]$/u,   // (205kg)、（3x5）
  /(?<=[\s　\p{sc=Han}\p{sc=Hiragana}\p{sc=Katakana}])[\s　]*(?:easy[\s　]*)?(?:max|pr|test)$/iu,   // 「深蹲 max」，不會動到 climax
  /[\s　]*(?:測試|最大重量)$/u,
  /(?:[\s　]*\d+|[\s　]+)[\s　]*rm$/iu,   // 「臥推 3RM」，不會動到 arm
  /[\s　]*[@＠]$/u,
  /[\s　]*\d+(?:\.\d+)?[\s　]*(?:kg|公斤|lbs?|磅)$/iu,
  /[\s　]*\d+[\s　]*[x×*＊][\s　]*\d+(?:[\s　]*[x×*＊@][\s　]*\d+(?:\.\d+)?)?[\s　]*(?:kg|公斤)?$/iu,
];
export function baseName(v) {
  const raw = String(v == null ? '' : v).normalize('NFKC').trim();
  let t = raw, before;
  do { before = t; for (const re of TAIL) t = t.replace(re, '').trim(); } while (t !== before && t);
  return normName(t) ? t : raw;
}
/** 一個動作記著的其他名稱（沒有就是空的） */
export const aliasesOf = e => (e && Array.isArray(e.aliases) ? e.aliases.map(str).filter(Boolean) : []);
/** name 是不是這個動作的名稱（本名或其他名稱） */
export const hasName = (e, name) => { const n = normName(name); return !!n && !!e && (normName(e.name) === n || aliasesOf(e).some(a => normName(a) === n)); };

/* 順著 sameAs 一路走到底。指到的動作不存在就停在原地；繞成一圈的話當作沒有指（回傳原本的 id） */
function chainEnd(id, m) {
  const seen = new Set([id]);
  let cur = id;
  for (;;) {
    const e = m.get(cur), next = e && typeof e.sameAs === 'string' && e.sameAs ? e.sameAs : null;
    if (next == null || !m.has(next)) return cur;
    if (seen.has(next)) return id;
    seen.add(next); cur = next;
  }
}
const pointsAway = (e, m) => !!e && typeof e.sameAs === 'string' && !!e.sameAs && m.has(e.sameAs);
/* 會跟同一列的其他動作自動算在一起的：沒有「分開算」、沒有指到別人、不是「跟著影片做」的影片 */
const autoOk = (e, m) => !!e && !e.apart && !e.follow && !pointsAway(e, m);
/* 同一列自動算在一起的時候，誰當本尊：本人指過來的優先；再來名稱在表裡那一列越前面的（多寫了 max 之類的排後面）；再來先建的 */
function headRank(e, m, key) {
  const row = ROW_OF_KEY.get(key), n = normName(e.name), b = normName(baseName(e.name));
  let r = 1000;
  if (row) { const i = row.norm.indexOf(b); if (i >= 0) r = i + (n === b ? 0 : 0.5); }
  for (const x of m.values()) if (x.sameAs === e.id) { r = -1; break; }
  return r;
}
function headOf(key, m) {
  let best = null, br = 0;
  for (const e of m.values()) {
    if (!autoOk(e, m) || keyOf(e) !== key) continue;
    const r = headRank(e, m, key);
    if (!best || r < br || (r === br && (String(e.createdAt || '') < String(best.createdAt || '') || (String(e.createdAt || '') === String(best.createdAt || '') && String(e.id) < String(best.id))))) { best = e; br = r; }
  }
  return best;
}

/**
 * 這個動作算在哪一個動作底下：先順著 sameAs 一路走到底；走到的那個如果在同義詞表的某一列、
 * 動作庫裡同一列還有別的動作，就算在那一列的本尊底下（標了 apart 的不算）。
 */
export function canonId(id, exercises) {
  const m = mapOf(exercises), c = chainEnd(id, m), e = m.get(c);
  if (!autoOk(e, m)) return c;
  const k = keyOf(e), h = k ? headOf(k, m) : null;
  return h ? h.id : c;
}
/** 有沒有哪個動作算在別的動作底下（本人標的，或同義詞表同一列自動算的）：都沒有的話，紀錄照原本的動作算就好 */
export function anyGrouped(exercises) {
  const m = mapOf(exercises), keys = new Set();
  for (const e of m.values()) {
    if (pointsAway(e, m)) return true;
    if (!autoOk(e, m)) continue;
    const k = keyOf(e);
    if (k) { if (keys.has(k)) return true; keys.add(k); }
  }
  return false;
}

/**
 * 照名稱找動作：本名（一模一樣的優先，再來是整理過之後一樣的），然後是其他名稱。
 * 回傳 { exercise, by: 'name' | 'alias' }；找不到是 null。同名的有好幾個時，先拿沒有指到別人的那個。
 */
export function matchByName(name, exercises) {
  const raw = str(name), n = normName(raw);
  if (!n) return null;
  const list = listOf(exercises), pick = hits => hits.find(e => !e.sameAs) || hits[0] || null;
  let e = pick(list.filter(x => str(x.name) === raw)) || pick(list.filter(x => normName(x.name) === n));
  if (e) return { exercise: e, by: 'name' };
  e = pick(list.filter(x => aliasesOf(x).some(a => normName(a) === n)));
  if (e) return { exercise: e, by: 'alias' };
  const b = normName(baseName(raw));   // 「深蹲 max」「臥推 3RM」：拿掉後面的測試、重量再比一次
  if (b === n) return null;
  e = pick(list.filter(x => normName(x.name) === b)) || pick(list.filter(x => aliasesOf(x).some(a => normName(a) === b)));
  return e ? { exercise: e, by: 'name' } : null;
}
/** 照名稱（本名或其他名稱）找動作；找不到是 null */
export function findByName(name, exercises) { const m = matchByName(name, exercises); return m ? m.exercise : null; }

/**
 * 動作庫裡「可能是同一個動作」的：照下面那張同義詞表，跟 name 是同一組、但名稱不一樣的那些。
 * 回傳 [{ id, name }]（算在別人底下的，回的是它底下的那個本尊）。只是提醒，要不要算同一個由本人決定。
 */
export function similarTo(name, exercises) {
  const g = GROUP_OF.get(normName(name));
  if (g == null) return [];
  const m = mapOf(exercises), out = new Map();
  for (const e of m.values()) {
    if (hasName(e, name) || ![e.name, ...aliasesOf(e)].some(x => GROUP_OF.get(normName(x)) === g)) continue;
    const t = m.get(canonId(e.id, m)) || e;
    if (!hasName(t, name)) out.set(t.id, { id: t.id, name: t.name });
  }
  return [...out.values()];
}

/** 把幾個名稱加進一個動作的 aliases：已經有的、跟本名一樣的不加；超過上限的不加。回傳新的動作（沒有變就是原本那個） */
export function withAliases(e, names) {
  const list = aliasesOf(e);
  let changed = false;
  for (const x of names || []) {
    const t = str(x);
    if (!t || [...t].length > MAX_NAME || list.length >= MAX_ALIASES || normName(t) === normName(e.name) || list.some(a => normName(a) === normName(t))) continue;
    list.push(t); changed = true;
  }
  return changed ? { ...e, aliases: list } : e;
}

/* ---------- 讀的時候：算在同一個動作底下 ---------- */
/** 紀錄裡每個動作換成它算在哪個動作底下（id 和名稱）；原本記的名稱留在 loggedAs。沒有人指到別人的話原樣回傳 */
export function canonLogs(logs, exercises) {
  const m = mapOf(exercises);
  if (!anyGrouped(m)) return logs;
  return (logs || []).map(l => (!l || !Array.isArray(l.items) ? l : { ...l, items: l.items.map(it => {
    if (!it || it.exerciseId == null) return it;
    const c = canonId(it.exerciseId, m);
    if (c === it.exerciseId) return it;
    return { ...it, exerciseId: c, name: m.get(c).name || it.name, loggedAs: it.name || String(it.exerciseId) };
  }) }));
}
/** 課表裡每個動作換成它算在哪個動作底下（只換 id；給人看的時候用，不是拿來存的） */
export function canonPlan(plan, exercises) {
  const m = mapOf(exercises);
  if (!plan || !Array.isArray(plan.sessions) || !anyGrouped(m)) return plan;
  return { ...plan, sessions: plan.sessions.map(se => (!se || !Array.isArray(se.items) ? se : { ...se, items: se.items.map(it => (it && it.exerciseId != null && canonId(it.exerciseId, m) !== it.exerciseId ? { ...it, exerciseId: canonId(it.exerciseId, m) } : it)) })) };
}
/**
 * 動作庫整理成「一個動作一筆」：算在別人底下的不單獨列，收在那個動作的 same 裡。
 * 回傳 [{ exercise, aliases: [其他名稱], same: [算在它底下的動作] }]，順序跟給進來的一樣。
 */
export function libraryGroups(exercises) {
  const m = mapOf(exercises), under = new Map();
  for (const e of m.values()) { const c = canonId(e.id, m); if (c !== e.id) { if (!under.has(c)) under.set(c, []); under.get(c).push(e); } }
  return [...m.values()].filter(e => canonId(e.id, m) === e.id).map(e => ({ exercise: e, aliases: aliasesOf(e), same: under.get(e.id) || [] }));
}
/** 給 AI 的說明裡多的那一段：哪些名稱指的是同一個動作。沒有的話是空字串 */
export function otherNamesText(exercises) {
  const rows = libraryGroups(exercises).map(g => ({ e: g.exercise, names: [...g.aliases, ...g.same.flatMap(x => [x.name, ...aliasesOf(x)])].map(str).filter(Boolean) })).filter(r => r.names.length)
    .sort((a, b) => String(a.e.name).localeCompare(String(b.e.name), 'zh-Hant'));
  if (!rows.length) return '';
  return '\n\n## 同一個動作的其他名稱\n\n下面每一行的名稱指的都是同一個動作。課表裡用哪一個名稱都會對到它，id 請用最前面的那個。\n\n'
    + rows.map(r => `- ${r.e.id}｜${r.e.name}：${[...new Set(r.names)].join('、')}`).join('\n');
}

/**
 * 名稱看起來是好幾個動作寫在一起（「深蹲 2RM 與地板臥推 2RM」「腿推與雪橇」）：用「與、和、、、＋」切開，
 * 切出至少兩段、其中有一段是同義詞表或動作庫裡的動作，就回傳切開的那幾段；不是的話 null。「／」常是「或」，不切
 */
export function combinedParts(name, exercises) {
  const parts = String(name == null ? '' : name).split(/[\s　]*(?:與|和|及|跟|、|＋|\+|&|＆|,|，|;|；)[\s　]*/u).map(str).filter(x => normName(x));
  if (parts.length < 2) return null;
  return parts.some(x => ROW_OF_NAME.has(normName(baseName(x))) || matchByName(x, exercises)) ? parts : null;
}

/* ---------- 匯入課表的時候：照名稱對到已經有的動作 ---------- */
const ID_OK = /^[a-z0-9][a-z0-9_-]*$/;
const normId = v => str(v).toLowerCase().replace(/\s+/g, '-');   // 跟網頁的 normId 一樣
function hash(t) { let h = 0x811c9dc5; for (let i = 0; i < t.length; i++) { h ^= t.charCodeAt(i); h = Math.imul(h, 0x01000193); } return (h >>> 0).toString(36).padStart(7, '0'); }
/** 只有名稱的動作要用的 id：英文名稱照字拼（Wall Push-up → wall-push-up），其他的用名稱算出一個固定的代號（同一個名稱永遠一樣） */
export function idFromName(name, used) {
  const ascii = str(name).normalize('NFKC').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40).replace(/-+$/, '');
  const base = ascii.length >= 2 && !/[^\x20-\x7e]/.test(str(name).normalize('NFKC')) ? ascii : 'ex-' + hash(normName(name));
  let id = base, n = 2;
  while (used && used.has(id)) id = `${base}-${n++}`;
  return id;
}

/**
 * 一份要匯入的課表（workout-plan/v1，還沒檢查過的），先照 key 和名稱對一次這個人的動作庫：
 *   exercises 裡的定義寫了 key（同義詞表的一列，或動作庫裡某個動作記著的 key）→ 動作庫裡同一列的那個動作；動作庫還沒有就照這一列新建；
 *   id 不在動作庫裡、但是名稱（或 catalogId）對得上已經有的動作 → 改用那個動作的 id，不另外建一個；
 *     是用 catalogId 或 key 對上、名稱卻不一樣的 → 把這個名稱記成那個動作的其他名稱（只在這個人的帳號裡）；
 *   定義沒有寫 id → 用名稱對，對不上就給它一個 id；
 *   items 裡的 exerciseId 寫的是名稱（或 key）→ 換成那個動作的 id（課表自己定義的，或動作庫裡的）；
 *     哪裡都沒有定義、寫的又不是 id 的樣子 → 先只用名稱建一個動作（bare 會列出來）。
 * 對不到、要新建的名稱：不偷偷新建，下面三種先列在 unresolved（附上候選），等 AI 或本人選：
 *   好幾個動作寫成一個名稱的（combinedParts；parts 是切開的那幾段）：請拆開寫；
 *   名稱在同義詞表的某一列、動作庫裡已經有同一列的動作（叫別的名字）；或名稱不在表裡、但跟表裡或動作庫裡的名稱互相包含。
 *   選好了就寫上 key（或直接用動作庫裡的 id）；確定是另一個動作就在定義寫 new: true。
 * 新建的動作記著它的 key：名稱在表裡的用那一列的，不在的（或寫了 new）在自己帳號裡另開一列（ownKey）。
 * 對到的動作如果算在別的動作底下（sameAs），用的是底下那個本尊的 id。寫的本來就是動作庫裡的 id 的，一律不動。
 * 回傳：
 *   plan        改好的課表（沒有東西要改就是原本那一份）；接著照平常的方式檢查、匯入
 *   matched     [{ given 課表裡寫的, id, name 對到的動作, by: 'name' | 'alias' | 'catalogId' | 'key' }]
 *   created     [{ id, name, key }] 這份課表會新建的動作
 *   similar     [{ given, id, name }] 新建的動作裡，照同義詞表可能跟哪個已有的動作是同一個（只是提醒）
 *   aliases     Map（動作的 id → 要加進它的其他名稱）
 *   keys        Map（動作的 id → 要記上的 key：動作庫裡原本沒記 key、這次照 key 對到的）
 *   unresolved  [{ given, candidates: candidatesFor 的結果, key? 寫了但對不到的 key, parts? 看起來寫在一起的幾個動作 }] 有的話不要存
 *   bare        只有名稱、沒有定義的那幾個
 */
export function resolvePlanExercises(raw, exercises, { lang = 'zh' } = {}) {
  const out = { plan: raw, matched: [], created: [], similar: [], aliases: new Map(), keys: new Map(), unresolved: [], bare: [] };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const lib = mapOf(exercises), libList = [...lib.values()];
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const target = e => lib.get(canonId(e.id, lib)) || e;
  const idTo = new Map(), nameTo = new Map(), used = new Set(lib.keys()), defs = [], defIds = new Set(), mapped = new Set(), seen = new Set();
  const keyTo = new Map(), usedKeys = new Set(libList.map(keyOf).filter(Boolean)), asked = new Set();
  const canDefine = raw.exercises == null || Array.isArray(raw.exercises);
  let changed = false;
  const note = (given, t, by) => { const k = `${normName(given)}|${t.id}`; if (!seen.has(k)) { seen.add(k); out.matched.push({ given, id: t.id, name: t.name, by }); } };
  const useExisting = (given, ex, by, id0) => {
    const t = target(ex);
    note(given, t, by);
    if (id0) idTo.set(id0, t.id);
    return t;
  };
  const addAlias = (t, name) => { if (name && !hasName(t, name) && !(out.aliases.get(t.id) || []).some(a => normName(a) === normName(name))) out.aliases.set(t.id, [...(out.aliases.get(t.id) || []), name]); };
  const create = (id, name, key) => { used.add(id); defIds.add(id); if (key) { usedKeys.add(key); keyTo.set(key, id); } if (name && !nameTo.has(normName(name))) nameTo.set(normName(name), id); if (!lib.has(id)) out.created.push({ id, name: name || id, ...(key ? { key } : {}) }); };
  /* 動作庫裡已經有這個 key 的（算在別人底下的換成本尊）；沒有指到別人的優先 */
  const keyMate = key => { const l = exercisesWithKey(key, lib); return l.find(e => !e.sameAs) || l[0] || null; };
  /* 要新建的名稱：要不要先問（回傳候選；不用問是 null）。動作庫裡有可能是同一個的才問 */
  const ask = name => {
    const row = ROW_OF_NAME.get(normName(name));
    if (row) return keyMate(row.key) ? candidatesFor(name, lib, { lang }) : null;
    const c = candidatesFor(name, lib, { lang });
    return c.some(x => x.id) ? c : null;   // 只有表裡的列像、動作庫裡沒有像的：就是新的動作，不用問
  };
  const unresolved = (given, candidates, key, parts) => { const k = normName(given) + '|' + (key || ''); if (!asked.has(k)) { asked.add(k); out.unresolved.push({ given, candidates, ...(key ? { key } : {}), ...(parts ? { parts } : {}) }); } changed = true; };
  const combined = name => { const parts = combinedParts(name, lib); if (parts) unresolved(name, [], null, parts); return !!parts; };
  const newKey = (name, isNew) => { const row = !isNew && ROW_OF_NAME.get(normName(name)); return row ? row.key : ownKey(name, usedKeys); };
  const strip = e => { const { new: _n, ...rest } = e; return rest; };

  for (const e of Array.isArray(raw.exercises) ? raw.exercises : []) {
    if (!isObj(e)) { defs.push(e); continue; }
    const id0 = normId(e.id), name = str(e.name), cat = str(e.catalogId), key = str(e.key), isNew = e.new === true || e.new === 'true';
    if (id0 && mapped.has(id0)) { changed = true; continue; }   // 前面已經有一個定義對到這個動作了
    if (id0 && lib.has(id0)) { defs.push(strip(e)); defIds.add(id0); if (name && !nameTo.has(normName(name))) nameTo.set(normName(name), id0); if (isNew || 'new' in e) changed = true; continue; }   // 寫的就是動作庫裡的 id：照原本的規則
    if (!id0 && name && nameTo.has(normName(name))) { changed = true; continue; }   // 這份課表裡已經定義過同一個名稱
    if (key && !isNew) {
      const mate = keyMate(key);
      if (mate) {   // 動作庫裡同一列的動作：用它，這個名稱記成它的其他名稱
        const t = useExisting(name || id0, mate, 'key', id0);
        if (name) { if (!nameTo.has(normName(name))) nameTo.set(normName(name), t.id); addAlias(t, name); }
        if (keyOf(t) !== key) out.keys.set(t.id, key);
        if (!defIds.has(t.id)) { defs.push({ ...strip(e), id: t.id, name: t.name }); defIds.add(t.id); mapped.add(t.id); }
        changed = true; continue;
      }
      if (keyTo.has(key)) { if (id0) idTo.set(id0, keyTo.get(key)); if (name && !nameTo.has(normName(name))) nameTo.set(normName(name), keyTo.get(key)); changed = true; continue; }   // 這份課表裡已經照這一列建了
      const row = ROW_OF_KEY.get(key);
      if (!row) { unresolved(name || id0, candidatesFor(name || id0, lib, { lang }), key); continue; }
      const nm = name || rowName(row, lang), id = id0 && ID_OK.test(id0) && !used.has(id0) ? id0 : idFromName(nm, used);
      if (id0) idTo.set(id0, id);
      defs.push({ ...strip(e), id, name: nm }); create(id, nm, key); changed = true; continue;
    }
    const hit = name ? matchByName(name, lib) : null, byCat = !hit && cat ? libList.find(x => x.catalogId != null && String(x.catalogId) === cat) || null : null;
    const ex = hit ? hit.exercise : byCat;
    if (ex) {
      const t = useExisting(name || id0, ex, hit ? hit.by : 'catalogId', id0);
      if (name) { if (!nameTo.has(normName(name))) nameTo.set(normName(name), t.id); if (byCat && !hasName(ex, name)) addAlias(t, name); }
      if (!defIds.has(t.id)) { defs.push({ ...strip(e), id: t.id, name: t.name }); defIds.add(t.id); mapped.add(t.id); }
      changed = true; continue;
    }
    if (name && !isNew) { if (combined(name)) continue; const c = ask(name); if (c) { unresolved(name, c); continue; } }
    const k = name ? newKey(name, isNew) : null;
    if (!id0 && name) { const id = idFromName(name, used); defs.push({ ...strip(e), id }); create(id, name, k); changed = true; continue; }
    defs.push(strip(e)); if ('new' in e) changed = true;
    if (id0 && ID_OK.test(id0) && !defIds.has(id0)) create(id0, name, k);
  }

  const sessions = !Array.isArray(raw.sessions) ? raw.sessions : raw.sessions.map(se => (!isObj(se) || !Array.isArray(se.items) ? se : { ...se, items: se.items.map(it => {
    if (!isObj(it)) return it;
    const ref = it.exerciseId != null ? it.exerciseId : it.id != null ? it.id : it.exercise != null ? it.exercise : it.name;
    const given = str(ref), rid = normId(given);
    if (!given) return it;
    /* 先看這份課表自己定義的（id，再來是名稱），再看動作庫（id，再來是名稱）。
       寫得像名稱的（有大寫、空白、中文）先當名稱比，比不到才照網頁的規則把它當成寫得比較隨便的 id（Back Squat → back-squat）；
       寫得像 id 的反過來：哪裡都沒有這個 id，才當名稱比。寫的是 key（ex_ 加 10 碼）的，找動作庫裡同一列的，沒有就照那一列建 */
    const asId = ID_OK.test(given), byName = () => { const m = matchByName(given, lib); return m ? useExisting(given, m.exercise, m.by, null).id : null; };
    let to = null;
    if (idTo.has(given)) to = idTo.get(given);
    else if (defIds.has(given)) to = given;
    else if (nameTo.has(normName(given))) to = nameTo.get(normName(given));
    else if (lib.has(given)) to = given;
    else if (KEY_OK.test(given) && keyTo.has(given)) to = keyTo.get(given);
    else if (KEY_OK.test(given) && keyMate(given)) to = useExisting(given, keyMate(given), 'key', null).id;
    else if (KEY_OK.test(given) && ROW_OF_KEY.has(given) && canDefine) { const nm = rowName(ROW_OF_KEY.get(given), lang); to = nameTo.get(normName(nm)) || idFromName(nm, used); if (!defIds.has(to)) { defs.push({ id: to, name: nm }); create(to, nm, given); } }
    else if (!asId && (to = byName()) != null) { /* 動作庫裡叫這個名稱的 */ }
    else if (idTo.has(rid)) to = idTo.get(rid);
    else if (defIds.has(rid) || lib.has(rid)) to = rid;
    else if (asId) to = byName();
    else if (canDefine) {   // 只寫了名稱，哪裡都沒有定義
      if (combined(given)) return it;
      const c = ask(given);
      if (c) { unresolved(given, c); return it; }
      const k = newKey(given, false);
      to = idFromName(given, used); defs.push({ id: to, name: given }); create(to, given, k); out.bare.push(given);
    }
    if (to == null || (it.exerciseId != null && str(it.exerciseId) === to)) return it;
    changed = true;
    return { ...it, exerciseId: to };
  }) }));

  for (const c of out.created) for (const s of similarTo(c.name, lib)) out.similar.push({ given: c.name, id: s.id, name: s.name });
  if (changed) out.plan = { ...raw, ...(defs.length || Array.isArray(raw.exercises) ? { exercises: defs } : {}), sessions };
  return out;
}

/* ---------- 動作同義詞表（平台的，只透過 PR 改） ----------
   每一列是同一個動作，key 是固定的雜湊字串（ex_ 加 10 碼 hex，跟名稱無關：名稱改了、加了，key 都不變）。
   一列裡是這個動作常見的叫法：繁體中文、英文、日文。只收「就是同一個動作」的，不收「很像」的：
   徒手深蹲和槓鈴深蹲、伏地挺身和跪姿伏地挺身，都分開放。
   使用者自己加的名稱（aliases）只存在自己的帳號；表裡沒有的動作，在使用者自己的帳號裡另開一列（ownKey）。
   匯入課表時 AI 可以替每個動作寫上 key（find_exercises 查得到），寫了就分到那一列、跟動作庫裡同一列的那個動作算同一個。 */
const THESAURUS = [
  { key: 'ex_41a4ea47d3', zh: ['深蹲', '背蹲舉', '槓鈴深蹲', '後蹲舉', '頸後深蹲', '高背蹲舉', '高槓深蹲'], en: ['squat', 'back squat', 'barbell squat'], ja: ['スクワット', 'バックスクワット', 'バーベルスクワット'] },
  { key: 'ex_666249934c', zh: ['前蹲舉', '頸前深蹲', '前槓深蹲', '前抱式深蹲', '前抱蹲', '槓鈴前蹲舉'], en: ['front squat', 'barbell front squat', 'front barbell squat'], ja: ['フロントスクワット', 'バーベルフロントスクワット'] },
  { key: 'ex_e51071f994', zh: ['高腳杯深蹲', '酒杯深蹲', '杯式深蹲', '酒杯式深蹲'], en: ['goblet squat'], ja: ['ゴブレットスクワット'] },
  { key: 'ex_9eb4ce985a', zh: ['徒手深蹲', '自體重深蹲'], en: ['bodyweight squat', 'air squat'], ja: ['自重スクワット', 'エアスクワット'] },
  { key: 'ex_993155e277', zh: ['坐到站', '椅子深蹲', '椅子坐站', '椅上坐站', '坐站', '坐姿起立', '椅子起立', '起立坐下'], en: ['sit to stand', 'chair squat', 'chair stand'], ja: ['椅子からの立ち上がり', '椅子スクワット', 'チェアスクワット'] },
  { key: 'ex_0388f273dc', zh: ['靠牆坐', '靠牆蹲', '靠牆深蹲', '靠牆半蹲'], en: ['wall sit'], ja: ['ウォールシット', '空気椅子'] },
  { key: 'ex_56438487fa', zh: ['硬舉', '傳統硬舉', '槓鈴硬舉'], en: ['deadlift', 'conventional deadlift', 'barbell deadlift'], ja: ['デッドリフト'] },
  { key: 'ex_4437fe926a', zh: ['羅馬尼亞硬舉', '羅馬尼亞式硬舉'], en: ['romanian deadlift', 'rdl'], ja: ['ルーマニアンデッドリフト'] },
  { key: 'ex_39a19ae274', zh: ['臥推', '仰臥推舉', '槓鈴臥推', '中握槓鈴臥推'], en: ['bench press', 'barbell bench press', 'barbell bench press medium grip'], ja: ['ベンチプレス', 'バーベルベンチプレス', 'バーベル・ベンチプレス（ミディアムグリップ）'] },
  { key: 'ex_e3bb928b90', zh: ['肩推', '肩上推舉', '過頭推舉', '肩上推', '軍式肩推', '站姿軍式肩推'], en: ['overhead press', 'shoulder press', 'military press', 'ohp', 'standing military press'], ja: ['ショルダープレス', 'オーバーヘッドプレス', 'ミリタリープレス', 'スタンディング・ミリタリープレス'] },
  { key: 'ex_71e137e016', zh: ['伏地挺身', '掌上壓', '俯臥撐'], en: ['push up', 'press up'], ja: ['腕立て伏せ', 'プッシュアップ'] },
  { key: 'ex_acfead1cef', zh: ['扶牆伏地挺身', '牆壁伏地挺身', '牆上伏地挺身', '推牆'], en: ['wall push up'], ja: ['壁腕立て伏せ', 'ウォールプッシュアップ'] },
  { key: 'ex_6334dce058', zh: ['跪姿伏地挺身', '跪膝伏地挺身', '膝蓋著地伏地挺身'], en: ['knee push up', 'kneeling push up'], ja: ['膝つき腕立て伏せ', 'ニープッシュアップ'] },
  { key: 'ex_0e9a74cdde', zh: ['引體向上', '正手引體向上', '拉單槓'], en: ['pull up'], ja: ['懸垂', 'プルアップ'] },
  { key: 'ex_7255c54863', zh: ['反手引體向上'], en: ['chin up'], ja: ['逆手懸垂', 'チンアップ'] },
  { key: 'ex_887ad5d6e8', zh: ['滑輪下拉', '高位下拉', '背闊肌下拉', '寬握背闊肌下拉'], en: ['lat pulldown', 'lat pull down', 'wide grip lat pulldown'], ja: ['ラットプルダウン', 'ワイドグリップ・ラットプルダウン'] },
  { key: 'ex_e22009f2bc', zh: ['坐姿划船', '坐姿拉', '坐姿繩索划船'], en: ['seated row', 'seated cable row'], ja: ['シーテッドロー', 'シーテッドケーブルロー'] },
  { key: 'ex_bbe4de17e6', zh: ['俯身划船', '槓鈴划船', '屈體划船', '俯身槓鈴划船'], en: ['bent over row', 'barbell row', 'bent over barbell row'], ja: ['ベントオーバーロー', 'バーベルロー', 'ベントオーバー・バーベルロウ'] },
  { key: 'ex_1c692938cd', zh: ['單臂啞鈴划船', '單手啞鈴划船', '啞鈴划船'], en: ['one arm dumbbell row', 'single arm dumbbell row', 'dumbbell row'], ja: ['ワンハンドダンベルロー', 'ダンベルロー'] },
  { key: 'ex_081e4f7cbf', zh: ['面拉', '臉拉'], en: ['face pull'], ja: ['フェイスプル'] },
  { key: 'ex_e5e158a918', zh: ['棒式', '平板支撐', '平板式'], en: ['plank', 'front plank'], ja: ['プランク', 'フロントプランク'] },
  { key: 'ex_e509362452', zh: ['側棒式', '側平板', '側平板支撐'], en: ['side plank'], ja: ['サイドプランク'] },
  { key: 'ex_1e39af311a', zh: ['橋式', '臀橋', '仰臥抬臀', '橋式抬臀'], en: ['bridge', 'glute bridge', 'hip bridge', 'butt lift bridge'], ja: ['ブリッジ', 'グルートブリッジ', 'ヒップリフト', 'ヒップリフト（ブリッジ）'] },
  { key: 'ex_04eb7e65c2', zh: ['臀推', '臀部推舉', '槓鈴臀推'], en: ['hip thrust', 'barbell hip thrust'], ja: ['ヒップスラスト'] },
  { key: 'ex_9130b4935c', zh: ['弓箭步', '弓步', '弓步蹲'], en: ['lunge', 'lunges'], ja: ['ランジ', 'フロントランジ'] },
  { key: 'ex_c57087c137', zh: ['分腿蹲'], en: ['split squat'], ja: ['スプリットスクワット'] },
  { key: 'ex_486283395b', zh: ['保加利亞分腿蹲', '後腳抬高分腿蹲'], en: ['bulgarian split squat'], ja: ['ブルガリアンスクワット', 'ブルガリアンスプリットスクワット'] },
  { key: 'ex_0cc1fb82d6', zh: ['登階', '踏階', '上階梯'], en: ['step up'], ja: ['ステップアップ'] },
  { key: 'ex_8d3aee9c82', zh: ['提踵', '踮腳尖', '舉踵', '墊腳尖', '小腿上提'], en: ['calf raise', 'heel raise'], ja: ['カーフレイズ', 'かかと上げ'] },
  { key: 'ex_4f1737e738', zh: ['二頭彎舉', '二頭肌彎舉', '肱二頭彎舉', '啞鈴彎舉'], en: ['biceps curl', 'bicep curl', 'dumbbell curl', 'arm curl'], ja: ['アームカール', 'ダンベルカール', 'バイセップスカール'] },
  { key: 'ex_12512cdc7c', zh: ['三頭下壓', '三頭肌下壓', '滑輪下壓'], en: ['triceps pushdown', 'tricep pushdown'], ja: ['トライセプスプッシュダウン', 'ケーブルプッシュダウン'] },
  { key: 'ex_bf490aa3bc', zh: ['側平舉', '啞鈴側平舉', '肩側平舉'], en: ['lateral raise', 'side raise'], ja: ['サイドレイズ', 'ラテラルレイズ'] },
  { key: 'ex_ce434a444c', zh: ['飛鳥', '啞鈴飛鳥', '胸飛鳥'], en: ['chest fly', 'dumbbell fly'], ja: ['ダンベルフライ', 'チェストフライ'] },
  { key: 'ex_98922b9253', zh: ['雙槓撐體', '雙槓下壓'], en: ['dip', 'dips'], ja: ['ディップス'] },
  { key: 'ex_185dd89a1f', zh: ['腿推', '腿推舉', '腿舉', '坐姿腿推'], en: ['leg press', 'seated leg press'], ja: ['レッグプレス'] },
  { key: 'ex_af6441130f', zh: ['腿伸展', '腿屈伸', '坐姿腿伸展', '坐姿伸膝'], en: ['leg extension', 'knee extension'], ja: ['レッグエクステンション'] },
  { key: 'ex_305da19012', zh: ['腿彎舉', '腿後勾', '腿後彎舉', '俯臥腿後勾', '俯臥腿彎舉'], en: ['leg curl', 'hamstring curl', 'lying leg curl', 'prone leg curl'], ja: ['レッグカール'] },
  { key: 'ex_0a0811e7f6', zh: ['直腿抬高', '仰臥直腿抬高'], en: ['straight leg raise'], ja: ['ストレートレッグレイズ'] },
  { key: 'ex_5bd68b5942', zh: ['蚌殼式', '蚌式'], en: ['clamshell', 'clam shell'], ja: ['クラムシェル'] },
  { key: 'ex_7e0b40750f', zh: ['鳥狗式', '鳥狗'], en: ['bird dog'], ja: ['バードドッグ'] },
  { key: 'ex_06d602d0fa', zh: ['死蟲式', '死蟲'], en: ['dead bug'], ja: ['デッドバグ'] },
  { key: 'ex_abdbb0525e', zh: ['超人式', '俯臥挺身'], en: ['superman'], ja: ['スーパーマン'] },
  { key: 'ex_972dec2df6', zh: ['捲腹', '卷腹', '腹部捲曲'], en: ['crunch', 'crunches'], ja: ['クランチ'] },
  { key: 'ex_0ebba5d326', zh: ['仰臥起坐'], en: ['sit up'], ja: ['上体起こし', 'シットアップ'] },
  { key: 'ex_b87f2d5d59', zh: ['單腳站', '單腳站立', '單足站立', '金雞獨立'], en: ['single leg stand', 'one leg stand', 'single leg balance'], ja: ['片足立ち'] },
  { key: 'ex_2ec63b31a4', zh: ['腳跟接腳尖走', '腳跟對腳尖走', '一字步'], en: ['tandem walk', 'heel to toe walk'], ja: ['継ぎ足歩行', 'タンデム歩行'] },
  { key: 'ex_b182017814', zh: ['原地踏步', '原地抬膝踏步'], en: ['march in place', 'marching in place'], ja: ['その場足踏み', '足踏み'] },
  { key: 'ex_48e908ddb0', zh: ['農夫走路', '農夫行走', '農夫走'], en: ['farmer walk', 'farmers walk', 'farmer carry'], ja: ['ファーマーズウォーク', 'ファーマーズキャリー'] },
  { key: 'ex_95ef6c2150', zh: ['壺鈴擺盪', '壺鈴盪壺', '壺鈴甩擺'], en: ['kettlebell swing'], ja: ['ケトルベルスイング'] },
  { key: 'ex_59dac007d7', zh: ['開合跳'], en: ['jumping jack', 'jumping jacks'], ja: ['ジャンピングジャック'] },
  { key: 'ex_c0243db23c', zh: ['登山者', '登山式', '登山跑'], en: ['mountain climber', 'mountain climbers'], ja: ['マウンテンクライマー'] },
  { key: 'ex_65fcfc2427', zh: ['波比跳', '立臥撐跳'], en: ['burpee', 'burpees'], ja: ['バーピー', 'バーピージャンプ'] },
  { key: 'ex_45553e1184', zh: ['六角槓硬舉', '菱形槓硬舉'], en: ['trap bar deadlift', 'hex bar deadlift'], ja: ['トラップバーデッドリフト', 'ヘックスバーデッドリフト'] },
  { key: 'ex_fb5d966c1c', zh: ['相撲硬舉'], en: ['sumo deadlift'], ja: ['スモウデッドリフト', '相撲デッドリフト'] },
  { key: 'ex_873e04e98b', zh: ['直腿硬舉', '僵腿硬舉', '槓鈴直腿硬舉'], en: ['stiff leg deadlift', 'straight leg deadlift', 'stiff legged deadlift', 'stiff legged barbell deadlift'], ja: ['スティッフレッグデッドリフト', 'バーベル・スティッフレッグド・デッドリフト'] },
  { key: 'ex_efc771fbf7', zh: ['早安', '早安式'], en: ['good morning'], ja: ['グッドモーニング'] },
  { key: 'ex_90c1d3848f', zh: ['地板臥推'], en: ['floor press'], ja: ['フロアプレス'] },
  { key: 'ex_d28c354b22', zh: ['窄臥推', '窄握臥推', '窄距臥推', '窄握槓鈴臥推'], en: ['close grip bench press', 'close grip barbell bench press'], ja: ['ナローベンチプレス', 'クローズグリップベンチプレス', 'ナローグリップ・ベンチプレス'] },
  { key: 'ex_1306b84222', zh: ['啞鈴肩推', '坐姿啞鈴肩推', '啞鈴肩上推舉'], en: ['dumbbell shoulder press', 'seated dumbbell shoulder press'], ja: ['ダンベルショルダープレス'] },
  { key: 'ex_b0f4016026', zh: ['反式划船', '反向划船', '澳洲式引體向上'], en: ['inverted row', 'australian pull up'], ja: ['インバーテッドロウ'] },
  { key: 'ex_8efd565c03', zh: ['板凳撐體', '椅子撐體'], en: ['bench dip', 'bench dips'], ja: ['ベンチディップス'] },
  { key: 'ex_2d2df4f2cd', zh: ['三頭肌伸展', '三頭伸展', '站姿啞鈴三頭肌伸展'], en: ['triceps extension', 'tricep extension', 'overhead triceps extension', 'standing dumbbell triceps extension'], ja: ['トライセプスエクステンション', 'スタンディング・ダンベル・トライセプスエクステンション'] },
  { key: 'ex_747d1eda20', zh: ['壺鈴抓舉', '單手壺鈴抓舉'], en: ['kettlebell snatch', 'one arm kettlebell snatch'], ja: ['ケトルベルスナッチ', 'ワンアーム・ケトルベルスナッチ'] },
  { key: 'ex_65204c3c81', zh: ['單腳蹲', '單腿蹲', '單腳深蹲', '槍式深蹲'], en: ['single leg squat', 'one leg squat', 'pistol squat'], ja: ['片足スクワット', 'ピストルスクワット'] },
  { key: 'ex_f214c320ef', zh: ['站姿划船', '站姿滑輪划船', '站姿繩索划船', '站姿彈力帶划船'], en: ['standing row', 'standing cable row', 'standing band row'], ja: ['スタンディングロー', 'スタンディングケーブルロー'] },
  { key: 'ex_5045de635f', zh: ['雙膝跪姿帕洛夫推', '跪姿帕洛夫推'], en: ['tall kneeling pallof press', 'kneeling pallof press'], ja: ['パロフプレス（両ひざ立ち）', '両ひざ立ちパロフプレス'] },
  { key: 'ex_a6c5b6acbe', zh: ['單膝跪姿帕洛夫推', '半跪姿帕洛夫推'], en: ['half kneeling pallof press'], ja: ['パロフプレス（片ひざ立ち）', '片ひざ立ちパロフプレス'] },
  { key: 'ex_6a4a0e9bfc', zh: ['前後腳站帕洛夫推', '前後腳帕洛夫推'], en: ['tandem stance pallof press', 'split stance pallof press'], ja: ['パロフプレス（足を前後）', '足前後パロフプレス'] },
  /* 別的動作清單常收、有照片的動作庫裡沒有的基本動作（2027-1 補的；姿勢和示範在 standards/variants.mjs） */
  { key: 'ex_b0003ece37', zh: ['髖鉸鏈練習', '髖鉸鏈', '屈髖練習'], en: ['hip hinge', 'hip hinge drill'], ja: ['ヒップヒンジ', 'ヒップヒンジドリル'] },
  { key: 'ex_c97107496c', zh: ['踏併步', '側併步', '左右踏併'], en: ['step touch', 'side step touch'], ja: ['ステップタッチ', 'サイドステップタッチ'] },
  { key: 'ex_0c07a40b9b', zh: ['收下巴', '縮下巴', '下巴後收'], en: ['chin tuck', 'chin tucks', 'neck retraction'], ja: ['チンタック', 'あご引き'] },
  { key: 'ex_381e845cc0', zh: ['肩胛後收', '夾肩胛', '肩胛骨後收'], en: ['scapular retraction', 'shoulder blade squeeze', 'scap squeeze'], ja: ['肩甲骨寄せ', 'スキャプラリトラクション'] },
  { key: 'ex_279b1c111f', zh: ['胸椎旋轉', '四足跪姿胸椎旋轉', '跪姿胸椎旋轉'], en: ['thoracic rotation', 'quadruped thoracic rotation', 't spine rotation'], ja: ['胸椎回旋', '四つ這い胸椎回旋', 'ソラシックローテーション'] },
  { key: 'ex_4f96f4f7c5', zh: ['開書式', '側躺開書', '開書伸展'], en: ['open book', 'side lying open book', 'open book stretch'], ja: ['オープンブック', 'オープンブックストレッチ'] },
  { key: 'ex_f951b4e4e8', zh: ['穿針式', '穿針引線'], en: ['thread the needle', 'thread the needle stretch'], ja: ['スレッドザニードル', '針の糸通しのポーズ'] },
  { key: 'ex_ff15c8e271', zh: ['過頭繞肩', '繞肩', '木棍繞肩'], en: ['shoulder pass through', 'shoulder dislocates', 'pass throughs'], ja: ['ショルダーパススルー', 'ショルダーディスロケート', '棒の肩回し'] },
  { key: 'ex_0489fb59db', zh: ['90/90 髖轉換', '90/90 髖轉', '90/90 髖關節轉換'], en: ['90/90 hip switch', '90/90 hip rotation', 'ninety ninety hip switch'], ja: ['90/90ヒップスイッチ', '90/90ヒップローテーション'] },
  { key: 'ex_ff33f74d27', zh: ['反向棒式', '反向平板', '仰式棒式', '反向平板支撐'], en: ['reverse plank'], ja: ['リバースプランク'] },
  { key: 'ex_3ac73f2284', zh: ['棒式摸肩', '平板摸肩', '棒式拍肩'], en: ['plank shoulder tap', 'shoulder taps', 'plank shoulder taps'], ja: ['プランクショルダータップ', 'ショルダータップ'] },
  { key: 'ex_aeff8e0dd3', zh: ['空心撐', '空心支撐', '船型支撐'], en: ['hollow hold', 'hollow body hold'], ja: ['ホロウホールド', 'ホローボディホールド'] },
  { key: 'ex_868e83cbc3', zh: ['熊爬', '熊爬行', '熊式爬行'], en: ['bear crawl', 'bear crawls'], ja: ['ベアクロール', 'クマ歩き'] },
  { key: 'ex_5e80ce0d53', zh: ['門框毛巾划船', '毛巾划船', '門框划船'], en: ['doorway towel row', 'towel row', 'door frame row'], ja: ['タオルロウ', 'ドア枠タオルロウ'] },
  { key: 'ex_43fdf489b1', zh: ['弓箭手伏地挺身', '射手伏地挺身', '弓箭手掌上壓'], en: ['archer push up', 'archer push ups'], ja: ['アーチャープッシュアップ', 'アーチャー腕立て伏せ'] },
  { key: 'ex_b35a0f06b6', zh: ['印度式伏地挺身', '俯衝伏地挺身', '潛水式伏地挺身', '印度俯臥撐'], en: ['hindu push up', 'dive bomber push up', 'hindu push ups'], ja: ['ヒンズープッシュアップ', 'ダイブボンバープッシュアップ'] },
  { key: 'ex_aec91daa02', zh: ['偽俄式伏地挺身', '偽俄挺', '偽俄式掌上壓'], en: ['pseudo planche push up', 'pseudo planche push ups', 'planche lean push up'], ja: ['擬似プランシェプッシュアップ', 'シュードプランシェプッシュアップ'] },
  { key: 'ex_19045d3778', zh: ['棒式前後鋸', '鋸式棒式', '棒式鋸'], en: ['body saw', 'plank saw', 'body saw plank'], ja: ['ボディソー', 'プランクソー'] },
  { key: 'ex_1a2ff3b07b', zh: ['雨刷式', '仰臥雨刷', '雨刷式轉體'], en: ['windshield wiper', 'windshield wipers', 'lying windshield wipers'], ja: ['ウィンドシールドワイパー', 'ワイパー'] },
  { key: 'ex_f5be295944', zh: ['繞頭', '壺鈴繞頭', '啞鈴繞頭'], en: ['halo', 'kettlebell halo', 'halos'], ja: ['ヘイロー', 'ケトルベルヘイロー'] },
  { key: 'ex_233805ada8', zh: ['過頭負重走', '過頭行走', '服務生走路'], en: ['overhead carry', 'waiter walk', 'overhead walk'], ja: ['オーバーヘッドキャリー', 'ウェイターウォーク'] },
  { key: 'ex_e2a3a13c4b', zh: ['滑冰者單腳蹲', '溜冰者深蹲', '滑冰者深蹲'], en: ['skater squat', 'skater squats'], ja: ['スケータースクワット'] },
  { key: 'ex_e5a23c7957', zh: ['蝦式單腳蹲', '蝦式深蹲', '蝦蹲'], en: ['shrimp squat', 'shrimp squats'], ja: ['シュリンプスクワット'] },
  { key: 'ex_d85a9dce0c', zh: ['反向北歐', '反向北歐式', '反向北歐腿伸'], en: ['reverse nordic', 'reverse nordic curl', 'reverse nordics'], ja: ['リバースノルディック', 'リバースノルディックカール'] },
  { key: 'ex_74f0e6e432', zh: ['傑佛遜捲體', '傑佛遜捲曲', '傑佛森彎舉'], en: ['jefferson curl', 'jefferson curls'], ja: ['ジェファーソンカール'] },
  { key: 'ex_099f597148', zh: ['下犬式', '下犬'], en: ['downward dog', 'downward facing dog', 'down dog'], ja: ['ダウンドッグ', '下向きの犬のポーズ'] },
  { key: 'ex_0b43c10d8d', zh: ['戰士式', '戰士一式', '英雄式'], en: ['warrior pose', 'warrior one', 'warrior 1'], ja: ['戦士のポーズ', '戦士のポーズ1', 'ウォーリアポーズ'] },
  { key: 'ex_b21148a5e9', zh: ['螃蟹走', '仰面四足走', '蟹式爬行', '螃蟹爬'], en: ['crab walk', 'crab walks'], ja: ['クラブウォーク', 'カニ歩き'] },
  { key: 'ex_c1c59adad5', zh: ['L 型撐', 'L 撐', 'L 型支撐', 'L 坐'], en: ['l sit', 'l sit hold'], ja: ['Lシット', 'エルシット'] },
  { key: 'ex_bb6d252fbd', zh: ['前水平', '前槓桿', '前水平支撐'], en: ['front lever', 'front lever hold'], ja: ['フロントレバー'] },
  { key: 'ex_14a9882ac1', zh: ['後水平', '後槓桿', '後水平支撐'], en: ['back lever', 'back lever hold'], ja: ['バックレバー'] },
  { key: 'ex_7554338110', zh: ['靠牆倒立', '倒立', '牆壁倒立'], en: ['wall handstand', 'handstand', 'handstand hold'], ja: ['壁倒立', '逆立ち', 'ハンドスタンド'] },
  { key: 'ex_57cb2922ae', zh: ['俄式撐', '俄挺', '俄式挺身'], en: ['planche', 'planche hold'], ja: ['プランシェ'] },
  { key: 'ex_5581f251d1', zh: ['V 型撐', 'V 撐', 'V 型支撐', 'V 坐'], en: ['v sit', 'v sit hold'], ja: ['Vシット', 'ブイシット'] },
  { key: 'ex_635974181f', zh: ['穿臂翻', '後翻下', '猴子翻'], en: ['skin the cat', 'skin the cats'], ja: ['スキンザキャット'] },
  { key: 'ex_d876a3a99b', zh: ['人體旗', '人體國旗', '人體旗幟'], en: ['human flag', 'human flag hold'], ja: ['ヒューマンフラッグ', '人間鯉のぼり'] },
  { key: 'ex_b9bc623bd5', zh: ['攪鍋', '抗力球攪鍋', '抗力球畫圈棒式'], en: ['stir the pot', 'stability ball stir the pot'], ja: ['スターザポット', 'バランスボールプランクサークル'] },
  { key: 'ex_8a338a39d5', zh: ['牆球', '藥球牆球', '藥球丟牆'], en: ['wall ball', 'wall balls', 'wall ball shot'], ja: ['ウォールボール', 'ウォールボールショット'] },
  { key: 'ex_962e76b58c', zh: ['龍旗', '龍旗舉腿'], en: ['dragon flag', 'dragon flags'], ja: ['ドラゴンフラッグ'] },
];
export const KEY_OK = /^ex_[0-9a-f]{10}$/;
const ROW_OF_KEY = new Map(THESAURUS.map(r => [r.key, { ...r, norm: [...r.zh, ...r.en, ...r.ja].map(normName) }]));
const ROW_OF_NAME = new Map();
for (const r of THESAURUS) for (const n of [...r.zh, ...r.en, ...r.ja]) ROW_OF_NAME.set(normName(n), r);
const GROUP_OF = new Map([...ROW_OF_NAME].map(([n, r]) => [n, r.key]));
const rowCopy = r => ({ key: r.key, zh: r.zh.slice(), en: r.en.slice(), ja: r.ja.slice() });
/** 同義詞表（測試、說明用）：每一列的 key 和三種語言的名稱 */
export const thesaurusRows = () => THESAURUS.map(rowCopy);
/** 同義詞表的每一組名稱（舊的測試用） */
export const synonymGroups = () => THESAURUS.map(r => [...r.zh, ...r.en]);
/** key 對到的那一列；沒有是 null */
export const rowByKey = key => { const r = ROW_OF_KEY.get(String(key == null ? '' : key).trim()); return r ? rowCopy(r) : null; };
/** 名稱（整理過之後一模一樣）在表裡的哪一列；沒有是 null */
export const rowOfName = name => { const r = ROW_OF_NAME.get(normName(name)); return r ? rowCopy(r) : null; };
/** 一列給人看的名稱：那個語言的第一個（沒有就中文、英文） */
export const rowName = (row, lang) => { const r = row || {}; return (lang === 'en' ? r.en : lang === 'ja' ? r.ja : r.zh)?.[0] || (r.zh || [])[0] || (r.en || [])[0] || ''; };

/**
 * 一個動作分在哪一列：自己記著的 key，沒有的話看本名和其他名稱有沒有在表裡（再拿掉後面的 max、2RM 之類看一次）。都沒有是 null。
 * （記著的 key 可能是平台的，也可能是自己帳號裡另開的那一列）
 */
const KEY_MEMO = new Map();
export function keyOf(e) {
  if (!e) return null;
  if (typeof e.key === 'string' && KEY_OK.test(e.key)) return e.key;
  const names = [e.name, ...aliasesOf(e)].map(str), sig = names.join('\u0001');
  if (KEY_MEMO.has(sig)) return KEY_MEMO.get(sig);
  let out = null;
  for (const n of names) { const r = ROW_OF_NAME.get(normName(n)); if (r) { out = r.key; break; } }
  if (!out) for (const n of names) { const r = ROW_OF_NAME.get(normName(baseName(n))); if (r) { out = r.key; break; } }   // 「深蹲 max」→ 深蹲那一列
  if (KEY_MEMO.size > 5000) KEY_MEMO.clear();
  KEY_MEMO.set(sig, out);
  return out;
}
/**
 * 個人最佳要一起比的「同一組」：照同義詞表的列（keyOf）。給 bestsOf 的 groupOf 用。
 * 先順著 sameAs 找到本尊，看它分在哪一列；動作庫裡沒有的看紀錄裡記的名稱；都沒有就是那個動作自己。
 */
export function bestGroupOf(exercises) {
  const m = mapOf(exercises);
  return (id, name) => { const c = canonId(id, m), e = m.get(c); return e && e.apart ? c : keyOf(e) || keyOf({ name }) || c; };   // 標了「分開算」的自己比
}
/** 動作庫裡分在這一列的動作（算在別人底下的換成它底下的本尊，不重複） */
export function exercisesWithKey(key, exercises) {
  const m = mapOf(exercises), out = new Map();
  if (!key) return [];
  for (const e of m.values()) if (keyOf(e) === key) { const t = m.get(canonId(e.id, m)) || e; out.set(t.id, t); }
  return [...out.values()];
}
/** 表裡沒有的動作：在自己帳號裡另開一列的 key（照名稱算，同一個名稱永遠一樣；撞到平台的或 used 裡的就換一個） */
export function ownKey(name, used) {
  const base = normName(name) || 'x';
  for (let n = 0; ; n++) {
    const t = n ? `${base}#${n}` : base;
    let a = 0x811c9dc5, b = 0x01000193 ^ 0x9e3779b9;
    for (let i = 0; i < t.length; i++) { const c = t.charCodeAt(i); a ^= c; a = Math.imul(a, 0x01000193); b ^= c; b = Math.imul(b, 0x5bd1e995); b ^= b >>> 13; }
    const key = 'ex_' + ((a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0')).slice(0, 10);
    if (!ROW_OF_KEY.has(key) && !(used && used.has(key))) return key;
  }
}

/**
 * 對不到的名稱：可能是哪一個（給 AI 或本人選，不會自己決定）。
 *   動作庫裡的：名稱（或其他名稱）跟它互相包含（至少兩個字），或在表裡同一列
 *   表裡的：某個名稱跟它互相包含（至少兩個字）
 * 回傳 [{ id, name, key? }（動作庫裡的）…, { key, names }（表裡、動作庫還沒有的）…]，最多 limit 個，一模一樣的列排前面。
 */
export function candidatesFor(name, exercises, { limit = 6, lang = 'zh' } = {}) {
  const n = normName(name), m = mapOf(exercises);
  if (!n) return [];
  const near = x => { const k = normName(x); return !!k && (k === n || (Math.min(k.length, n.length) >= 2 && (k.includes(n) || n.includes(k)))); };
  const exact = ROW_OF_NAME.get(n), rows = [];
  if (exact) rows.push(exact);
  for (const r of THESAURUS) if (r !== exact && [...r.zh, ...r.en, ...r.ja].some(near)) rows.push(r);
  const lib = new Map(), rowKeys = new Set(rows.map(r => r.key));
  for (const e of m.values()) {
    const k = keyOf(e);
    if (!(rowKeys.has(k) || [e.name, ...aliasesOf(e)].some(near))) continue;
    const t = m.get(canonId(e.id, m)) || e, tk = keyOf(t);
    lib.set(t.id, { id: t.id, name: t.name, ...(tk ? { key: tk } : {}) });
  }
  const had = new Set([...lib.values()].map(x => x.key).filter(Boolean));
  const out = [...lib.values()].sort((a, b) => (exact && b.key === exact.key) - (exact && a.key === exact.key));
  for (const r of rows) if (!had.has(r.key)) out.push({ key: r.key, names: [rowName(r, lang), ...[...r.zh, ...r.en, ...r.ja].filter(x => x !== rowName(r, lang))].slice(0, 6) });
  return out.slice(0, limit);
}

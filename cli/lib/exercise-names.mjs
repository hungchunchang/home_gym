// 動作的名稱：同一個動作有好幾種叫法（深蹲／背蹲舉／back squat）的時候，怎麼認、怎麼記。
//
// 每個人自己的動作庫裡，一個動作可以多兩個欄位：
//   aliases  其他名稱（字串的陣列）。課表、筆記裡用這些名稱，也找得到這個動作，不會多出一個重複的
//   sameAs   「它跟另一個動作是同一個」：那個動作的 id。不搬資料、不改課表和紀錄，只在讀的時候算在一起；拿掉就恢復原狀
// 名稱怎麼比：先整理過（normName）再比，所以全形半形、大小寫、空白、標點、括號的符號、臺和台，都不影響。
// 最下面那張同義詞表只拿來「提醒」可能是同一個動作（similarTo），不會自己合併：
// 徒手做的和扛槓鈴的要不要算同一個，是本人決定的（算在一起，個人最佳就會一起比）。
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
/** 一個動作記著的其他名稱（沒有就是空的） */
export const aliasesOf = e => (e && Array.isArray(e.aliases) ? e.aliases.map(str).filter(Boolean) : []);
/** name 是不是這個動作的名稱（本名或其他名稱） */
export const hasName = (e, name) => { const n = normName(name); return !!n && !!e && (normName(e.name) === n || aliasesOf(e).some(a => normName(a) === n)); };

/**
 * 這個動作算在哪一個動作底下：順著 sameAs 一路走到底。
 * 指到的動作不存在就停在原地；繞成一圈的話當作沒有指（回傳原本的 id），所以不會卡住。
 */
export function canonId(id, exercises) {
  const m = mapOf(exercises), seen = new Set([id]);
  let cur = id;
  for (;;) {
    const e = m.get(cur), next = e && typeof e.sameAs === 'string' && e.sameAs ? e.sameAs : null;
    if (next == null || !m.has(next)) return cur;
    if (seen.has(next)) return id;
    seen.add(next); cur = next;
  }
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
  return e ? { exercise: e, by: 'alias' } : null;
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
  if (![...m.values()].some(e => e.sameAs)) return logs;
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
  if (!plan || !Array.isArray(plan.sessions) || ![...m.values()].some(e => e.sameAs)) return plan;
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
 * 對不到、要新建的名稱：不偷偷新建，下面兩種先列在 unresolved（附上候選），等 AI 或本人選：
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
 *   unresolved  [{ given, candidates: candidatesFor 的結果, key? 寫了但對不到的 key }] 有的話不要存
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
  const unresolved = (given, candidates, key) => { const k = normName(given) + '|' + (key || ''); if (!asked.has(k)) { asked.add(k); out.unresolved.push({ given, candidates, ...(key ? { key } : {}) }); } changed = true; };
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
    if (name && !isNew) { const c = ask(name); if (c) { unresolved(name, c); continue; } }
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
  { key: 'ex_41a4ea47d3', zh: ['深蹲', '背蹲舉', '槓鈴深蹲', '後蹲舉', '頸後深蹲'], en: ['squat', 'back squat', 'barbell squat'], ja: ['スクワット', 'バックスクワット', 'バーベルスクワット'] },
  { key: 'ex_666249934c', zh: ['前蹲舉', '頸前深蹲', '前槓深蹲'], en: ['front squat'], ja: ['フロントスクワット'] },
  { key: 'ex_e51071f994', zh: ['高腳杯深蹲', '酒杯深蹲', '杯式深蹲'], en: ['goblet squat'], ja: ['ゴブレットスクワット'] },
  { key: 'ex_9eb4ce985a', zh: ['徒手深蹲', '自體重深蹲'], en: ['bodyweight squat', 'air squat'], ja: ['自重スクワット', 'エアスクワット'] },
  { key: 'ex_993155e277', zh: ['坐到站', '椅子深蹲', '椅子坐站', '椅上坐站', '坐站', '坐姿起立', '椅子起立', '起立坐下'], en: ['sit to stand', 'chair squat', 'chair stand'], ja: ['椅子からの立ち上がり', '椅子スクワット', 'チェアスクワット'] },
  { key: 'ex_0388f273dc', zh: ['靠牆坐', '靠牆蹲', '靠牆深蹲', '靠牆半蹲'], en: ['wall sit'], ja: ['ウォールシット', '空気椅子'] },
  { key: 'ex_56438487fa', zh: ['硬舉', '傳統硬舉'], en: ['deadlift', 'conventional deadlift'], ja: ['デッドリフト'] },
  { key: 'ex_4437fe926a', zh: ['羅馬尼亞硬舉', '羅馬尼亞式硬舉'], en: ['romanian deadlift', 'rdl'], ja: ['ルーマニアンデッドリフト'] },
  { key: 'ex_39a19ae274', zh: ['臥推', '仰臥推舉', '槓鈴臥推'], en: ['bench press', 'barbell bench press'], ja: ['ベンチプレス', 'バーベルベンチプレス'] },
  { key: 'ex_e3bb928b90', zh: ['肩推', '肩上推舉', '過頭推舉', '肩上推'], en: ['overhead press', 'shoulder press', 'military press', 'ohp'], ja: ['ショルダープレス', 'オーバーヘッドプレス', 'ミリタリープレス'] },
  { key: 'ex_71e137e016', zh: ['伏地挺身', '掌上壓', '俯臥撐'], en: ['push up', 'press up'], ja: ['腕立て伏せ', 'プッシュアップ'] },
  { key: 'ex_acfead1cef', zh: ['扶牆伏地挺身', '牆壁伏地挺身', '牆上伏地挺身', '推牆'], en: ['wall push up'], ja: ['壁腕立て伏せ', 'ウォールプッシュアップ'] },
  { key: 'ex_6334dce058', zh: ['跪姿伏地挺身', '跪膝伏地挺身', '膝蓋著地伏地挺身'], en: ['knee push up', 'kneeling push up'], ja: ['膝つき腕立て伏せ', 'ニープッシュアップ'] },
  { key: 'ex_0e9a74cdde', zh: ['引體向上', '正手引體向上', '拉單槓'], en: ['pull up'], ja: ['懸垂', 'プルアップ'] },
  { key: 'ex_7255c54863', zh: ['反手引體向上'], en: ['chin up'], ja: ['逆手懸垂', 'チンアップ'] },
  { key: 'ex_887ad5d6e8', zh: ['滑輪下拉', '高位下拉', '背闊肌下拉'], en: ['lat pulldown', 'lat pull down'], ja: ['ラットプルダウン'] },
  { key: 'ex_e22009f2bc', zh: ['坐姿划船', '坐姿拉'], en: ['seated row', 'seated cable row'], ja: ['シーテッドロー', 'シーテッドケーブルロー'] },
  { key: 'ex_bbe4de17e6', zh: ['俯身划船', '槓鈴划船', '屈體划船'], en: ['bent over row', 'barbell row'], ja: ['ベントオーバーロー', 'バーベルロー'] },
  { key: 'ex_1c692938cd', zh: ['單臂啞鈴划船', '單手啞鈴划船', '啞鈴划船'], en: ['one arm dumbbell row', 'single arm dumbbell row', 'dumbbell row'], ja: ['ワンハンドダンベルロー', 'ダンベルロー'] },
  { key: 'ex_081e4f7cbf', zh: ['面拉', '臉拉'], en: ['face pull'], ja: ['フェイスプル'] },
  { key: 'ex_e5e158a918', zh: ['棒式', '平板支撐', '平板式'], en: ['plank', 'front plank'], ja: ['プランク', 'フロントプランク'] },
  { key: 'ex_e509362452', zh: ['側棒式', '側平板', '側平板支撐'], en: ['side plank'], ja: ['サイドプランク'] },
  { key: 'ex_1e39af311a', zh: ['橋式', '臀橋', '仰臥抬臀'], en: ['bridge', 'glute bridge', 'hip bridge'], ja: ['ブリッジ', 'グルートブリッジ', 'ヒップリフト'] },
  { key: 'ex_04eb7e65c2', zh: ['臀推', '臀部推舉'], en: ['hip thrust'], ja: ['ヒップスラスト'] },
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
  { key: 'ex_185dd89a1f', zh: ['腿推', '腿推舉', '腿舉'], en: ['leg press'], ja: ['レッグプレス'] },
  { key: 'ex_af6441130f', zh: ['腿伸展', '腿屈伸', '坐姿腿伸展', '坐姿伸膝'], en: ['leg extension', 'knee extension'], ja: ['レッグエクステンション'] },
  { key: 'ex_305da19012', zh: ['腿彎舉', '腿後勾', '腿後彎舉'], en: ['leg curl', 'hamstring curl'], ja: ['レッグカール'] },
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
];
export const KEY_OK = /^ex_[0-9a-f]{10}$/;
const ROW_OF_KEY = new Map(THESAURUS.map(r => [r.key, r]));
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
 * 一個動作分在哪一列：自己記著的 key，沒有的話看本名和其他名稱有沒有在表裡。都沒有是 null。
 * （記著的 key 可能是平台的，也可能是自己帳號裡另開的那一列）
 */
export function keyOf(e) {
  if (!e) return null;
  if (typeof e.key === 'string' && KEY_OK.test(e.key)) return e.key;
  for (const n of [e.name, ...aliasesOf(e)]) { const r = ROW_OF_NAME.get(normName(n)); if (r) return r.key; }
  return null;
}
/**
 * 個人最佳要一起比的「同一組」：照同義詞表的列（keyOf）。給 bestsOf 的 groupOf 用。
 * 先順著 sameAs 找到本尊，看它分在哪一列；動作庫裡沒有的看紀錄裡記的名稱；都沒有就是那個動作自己。
 */
export function bestGroupOf(exercises) {
  const m = mapOf(exercises);
  return (id, name) => { const c = canonId(id, m); return keyOf(m.get(c)) || keyOf({ name }) || c; };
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

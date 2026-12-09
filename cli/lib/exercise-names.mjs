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
 * 一份要匯入的課表（workout-plan/v1，還沒檢查過的），先照名稱對一次這個人的動作庫：
 *   exercises 裡的定義，id 不在動作庫裡、但是名稱（或 catalogId）對得上已經有的動作 → 改用那個動作的 id，不另外建一個；
 *     是用 catalogId 對上、名稱卻不一樣的 → 把這個名稱記成那個動作的其他名稱；
 *   定義沒有寫 id → 用名稱對，對不上就給它一個 id；
 *   items 裡的 exerciseId 寫的是名稱 → 換成那個動作的 id（課表自己定義的，或動作庫裡的）；
 *     哪裡都沒有定義、寫的又不是 id 的樣子 → 先只用名稱建一個動作（bare 會列出來）。
 * 對到的動作如果算在別的動作底下（sameAs），用的是底下那個本尊的 id。寫的本來就是動作庫裡的 id 的，一律不動。
 * 回傳：
 *   plan     改好的課表（沒有東西要改就是原本那一份）；接著照平常的方式檢查、匯入
 *   matched  [{ given 課表裡寫的, id, name 對到的動作, by: 'name' | 'alias' | 'catalogId' }]
 *   created  [{ id, name }] 這份課表會新建的動作
 *   similar  [{ given, id, name }] 新建的動作裡，照同義詞表可能跟哪個已有的動作是同一個（只是提醒）
 *   aliases  Map（動作的 id → 要加進它的其他名稱）
 *   bare     只有名稱、沒有定義的那幾個
 */
export function resolvePlanExercises(raw, exercises) {
  const out = { plan: raw, matched: [], created: [], similar: [], aliases: new Map(), bare: [] };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  const lib = mapOf(exercises), libList = [...lib.values()];
  const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
  const target = e => lib.get(canonId(e.id, lib)) || e;
  const idTo = new Map(), nameTo = new Map(), used = new Set(lib.keys()), defs = [], defIds = new Set(), mapped = new Set(), seen = new Set();
  const canDefine = raw.exercises == null || Array.isArray(raw.exercises);
  let changed = false;
  const note = (given, t, by) => { const k = `${normName(given)}|${t.id}`; if (!seen.has(k)) { seen.add(k); out.matched.push({ given, id: t.id, name: t.name, by }); } };
  const useExisting = (given, ex, by, id0) => {
    const t = target(ex);
    note(given, t, by);
    if (id0) idTo.set(id0, t.id);
    return t;
  };
  const create = (id, name) => { used.add(id); defIds.add(id); if (name && !nameTo.has(normName(name))) nameTo.set(normName(name), id); if (!lib.has(id)) out.created.push({ id, name: name || id }); };

  for (const e of Array.isArray(raw.exercises) ? raw.exercises : []) {
    if (!isObj(e)) { defs.push(e); continue; }
    const id0 = normId(e.id), name = str(e.name), cat = str(e.catalogId);
    if (id0 && mapped.has(id0)) { changed = true; continue; }   // 前面已經有一個定義對到這個動作了
    if (id0 && lib.has(id0)) { defs.push(e); defIds.add(id0); if (name && !nameTo.has(normName(name))) nameTo.set(normName(name), id0); continue; }   // 寫的就是動作庫裡的 id：照原本的規則
    if (!id0 && name && nameTo.has(normName(name))) { changed = true; continue; }   // 這份課表裡已經定義過同一個名稱
    const hit = name ? matchByName(name, lib) : null, byCat = !hit && cat ? libList.find(x => x.catalogId != null && String(x.catalogId) === cat) || null : null;
    const ex = hit ? hit.exercise : byCat;
    if (ex) {
      const t = useExisting(name || id0, ex, hit ? hit.by : 'catalogId', id0);
      if (name) { if (!nameTo.has(normName(name))) nameTo.set(normName(name), t.id); if (byCat && !hasName(t, name) && !hasName(ex, name)) out.aliases.set(t.id, [...(out.aliases.get(t.id) || []), name]); }
      if (!defIds.has(t.id)) { defs.push({ ...e, id: t.id, name: t.name }); defIds.add(t.id); mapped.add(t.id); }
      changed = true; continue;
    }
    if (!id0 && name) { const id = idFromName(name, used); defs.push({ ...e, id }); create(id, name); changed = true; continue; }
    defs.push(e);
    if (id0 && ID_OK.test(id0) && !defIds.has(id0)) create(id0, name);
  }

  const sessions = !Array.isArray(raw.sessions) ? raw.sessions : raw.sessions.map(se => (!isObj(se) || !Array.isArray(se.items) ? se : { ...se, items: se.items.map(it => {
    if (!isObj(it)) return it;
    const ref = it.exerciseId != null ? it.exerciseId : it.id != null ? it.id : it.exercise != null ? it.exercise : it.name;
    const given = str(ref), rid = normId(given);
    if (!given) return it;
    /* 先看這份課表自己定義的（id，再來是名稱），再看動作庫（id，再來是名稱）。
       寫得像名稱的（有大寫、空白、中文）先當名稱比，比不到才照網頁的規則把它當成寫得比較隨便的 id（Back Squat → back-squat）；
       寫得像 id 的反過來：哪裡都沒有這個 id，才當名稱比 */
    const asId = ID_OK.test(given), byName = () => { const m = matchByName(given, lib); return m ? useExisting(given, m.exercise, m.by, null).id : null; };
    let to = null;
    if (idTo.has(given)) to = idTo.get(given);
    else if (defIds.has(given)) to = given;
    else if (nameTo.has(normName(given))) to = nameTo.get(normName(given));
    else if (lib.has(given)) to = given;
    else if (!asId && (to = byName()) != null) { /* 動作庫裡叫這個名稱的 */ }
    else if (idTo.has(rid)) to = idTo.get(rid);
    else if (defIds.has(rid) || lib.has(rid)) to = rid;
    else if (asId) to = byName();
    else if (canDefine) {   // 只寫了名稱，哪裡都沒有定義
      to = idFromName(given, used); defs.push({ id: to, name: given }); create(to, given); out.bare.push(given);
    }
    if (to == null || (it.exerciseId != null && str(it.exerciseId) === to)) return it;
    changed = true;
    return { ...it, exerciseId: to };
  }) }));

  for (const c of out.created) for (const s of similarTo(c.name, lib)) out.similar.push({ given: c.name, id: s.id, name: s.name });
  if (changed) out.plan = { ...raw, ...(defs.length || Array.isArray(raw.exercises) ? { exercises: defs } : {}), sessions };
  return out;
}

/* ---------- 同義詞表（只拿來提醒） ----------
   每一行是同一個動作常見的幾種叫法（繁體中文和英文）。只收「就是同一個動作」的，不收「很像」的：
   徒手深蹲和槓鈴深蹲、伏地挺身和跪姿伏地挺身，都分開放。 */
const SYNONYMS = [
  ['深蹲', '背蹲舉', '槓鈴深蹲', '後蹲舉', '頸後深蹲', 'squat', 'back squat', 'barbell squat'],
  ['前蹲舉', '頸前深蹲', '前槓深蹲', 'front squat'],
  ['高腳杯深蹲', '酒杯深蹲', '杯式深蹲', 'goblet squat'],
  ['徒手深蹲', '自體重深蹲', 'bodyweight squat', 'air squat'],
  ['坐到站', '椅子深蹲', '椅子坐站', '坐站', '坐姿起立', '椅子起立', '起立坐下', 'sit to stand', 'chair squat', 'chair stand'],
  ['靠牆坐', '靠牆蹲', '靠牆深蹲', '靠牆半蹲', 'wall sit'],
  ['硬舉', '傳統硬舉', 'deadlift', 'conventional deadlift'],
  ['羅馬尼亞硬舉', '羅馬尼亞式硬舉', 'romanian deadlift', 'rdl'],
  ['臥推', '仰臥推舉', '槓鈴臥推', 'bench press', 'barbell bench press'],
  ['肩推', '肩上推舉', '過頭推舉', '肩上推', 'overhead press', 'shoulder press', 'military press', 'ohp'],
  ['伏地挺身', '掌上壓', '俯臥撐', 'push up', 'press up'],
  ['扶牆伏地挺身', '牆壁伏地挺身', '牆上伏地挺身', '推牆', 'wall push up'],
  ['跪姿伏地挺身', '跪膝伏地挺身', '膝蓋著地伏地挺身', 'knee push up', 'kneeling push up'],
  ['引體向上', '正手引體向上', '拉單槓', 'pull up'],
  ['反手引體向上', 'chin up'],
  ['滑輪下拉', '高位下拉', '背闊肌下拉', 'lat pulldown', 'lat pull down'],
  ['坐姿划船', '坐姿拉', 'seated row', 'seated cable row'],
  ['俯身划船', '槓鈴划船', '屈體划船', 'bent over row', 'barbell row'],
  ['單臂啞鈴划船', '單手啞鈴划船', '啞鈴划船', 'one arm dumbbell row', 'single arm dumbbell row', 'dumbbell row'],
  ['面拉', '臉拉', 'face pull'],
  ['棒式', '平板支撐', '平板式', 'plank', 'front plank'],
  ['側棒式', '側平板', '側平板支撐', 'side plank'],
  ['橋式', '臀橋', '仰臥抬臀', 'bridge', 'glute bridge', 'hip bridge'],
  ['臀推', '臀部推舉', 'hip thrust'],
  ['弓箭步', '弓步', '弓步蹲', 'lunge', 'lunges'],
  ['分腿蹲', 'split squat'],
  ['保加利亞分腿蹲', '後腳抬高分腿蹲', 'bulgarian split squat'],
  ['登階', '踏階', '上階梯', 'step up'],
  ['提踵', '踮腳尖', '舉踵', '墊腳尖', '小腿上提', 'calf raise', 'heel raise'],
  ['二頭彎舉', '二頭肌彎舉', '肱二頭彎舉', '啞鈴彎舉', 'biceps curl', 'bicep curl', 'dumbbell curl', 'arm curl'],
  ['三頭下壓', '三頭肌下壓', '滑輪下壓', 'triceps pushdown', 'tricep pushdown'],
  ['側平舉', '啞鈴側平舉', '肩側平舉', 'lateral raise', 'side raise'],
  ['飛鳥', '啞鈴飛鳥', '胸飛鳥', 'chest fly', 'dumbbell fly'],
  ['雙槓撐體', '雙槓下壓', 'dip', 'dips'],
  ['腿推', '腿推舉', '腿舉', 'leg press'],
  ['腿伸展', '腿屈伸', '坐姿腿伸展', '坐姿伸膝', 'leg extension', 'knee extension'],
  ['腿彎舉', '腿後勾', '腿後彎舉', 'leg curl', 'hamstring curl'],
  ['直腿抬高', '仰臥直腿抬高', 'straight leg raise'],
  ['蚌殼式', '蚌式', 'clamshell', 'clam shell'],
  ['鳥狗式', '鳥狗', 'bird dog'],
  ['死蟲式', '死蟲', 'dead bug'],
  ['超人式', '俯臥挺身', 'superman'],
  ['捲腹', '卷腹', '腹部捲曲', 'crunch', 'crunches'],
  ['仰臥起坐', 'sit up'],
  ['單腳站', '單腳站立', '單足站立', '金雞獨立', 'single leg stand', 'one leg stand', 'single leg balance'],
  ['腳跟接腳尖走', '腳跟對腳尖走', '一字步', 'tandem walk', 'heel to toe walk'],
  ['原地踏步', '原地抬膝踏步', 'march in place', 'marching in place'],
  ['農夫走路', '農夫行走', '農夫走', 'farmer walk', 'farmers walk', 'farmer carry'],
  ['壺鈴擺盪', '壺鈴盪壺', '壺鈴甩擺', 'kettlebell swing'],
  ['開合跳', 'jumping jack', 'jumping jacks'],
  ['登山者', '登山式', '登山跑', 'mountain climber', 'mountain climbers'],
  ['波比跳', '立臥撐跳', 'burpee', 'burpees'],
];
const GROUP_OF = new Map();
SYNONYMS.forEach((names, g) => { for (const n of names) GROUP_OF.set(normName(n), g); });
/** 同義詞表（測試用）：每一組的名稱 */
export const synonymGroups = () => SYNONYMS.map(g => g.slice());

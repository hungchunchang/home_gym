// 個人最佳（PR／PB）：每一種運動最遠、最久、最快的那一次，和每個訓練動作做得最好的那一組。
//
// 只從已經存著的紀錄算，不另外存：
//   「其他運動」的紀錄（activity/v1）只有每一次的總結，沒有分段的數字，所以「5 公里最快」是估的：
//     從距離差不多就是 5 公里的那幾次（5 公里到 5.4 公里：目標的 1 到 1.08 倍）裡，挑平均配速最快的，
//     再用那個配速換算成剛好 5 公里要多久。沒有這樣的一次，就沒有那一列。
//   訓練動作的最佳看「單獨一組」：有負重的看最重（一樣重看做比較多的），沒有負重的看一組最多幾下，計時的看撐最久幾秒。
//     只算做完的訓練（status 是 done）裡真的有記到的組；跳過的動作不算；補記的也算。
// 一樣好的時候，比較早的那一次是最佳（後來的只是平紀錄）。
// 配速、時速的算法和 activity-format.mjs 的 derivedOf 一樣（用 durationSec）。
// 這個檔案只算，不讀寫、不連網路、不用 Node 專有的東西；網頁要用的時候整個抄過去。
import { ACTIVITY_TABLE, ACTIVITY_TYPES, TYPE_NAMES, derivedOf, durationText, distanceText } from './activity-format.mjs';

/* ---------- 其他運動：每一種運動有哪幾列 ---------- */
/** 跑步用整次活動去估的那幾個距離（公尺） */
export const RUN_DISTANCES = [
  { key: 'fastest5k', label: '5 公里最快', m: 5000 },
  { key: 'fastest10k', label: '10 公里最快', m: 10000 },
  { key: 'fastestHalf', label: '半程馬拉松最快', m: 21097.5 },
  { key: 'fastestFull', label: '全程馬拉松最快', m: 42195 },
];
/** 距離在目標的 1 到 1.08 倍之間，才算「差不多就是那個距離」（寫成整數的比，免得小數算不準） */
export const DISTANCE_WINDOW = 1.08;
const inWindow = (m, target) => m >= target && m * 100 <= target * 108;

const pos = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const LONGEST = { key: 'longestDistance', label: '最長距離', of: a => { const m = pos(a.distanceM); return m == null ? null : Math.round(m); }, text: distanceText };
const LONGEST_TIME = { key: 'longestTime', label: '最久', of: a => { const s = pos(a.durationSec); return s == null ? null : Math.round(s); }, text: durationText };
const CLIMB = { key: 'mostClimb', label: '最多爬升', of: a => { const m = pos(a.elevGainM); return m == null ? null : Math.round(m); }, text: v => `${v} 公尺` };
/** 剛好那個距離要多久（秒）：用整次的平均配速換算；越小越好 */
const overDistance = d => ({ key: d.key, label: d.label, less: true, text: durationText,
  of: a => { const m = pos(a.distanceM), s = pos(a.durationSec); return m != null && s != null && inWindow(m, d.m) ? Math.round(s / m * d.m) : null; } });
/** derivedOf 算出來的那個數字（時速、每 100／500 公尺幾秒），距離至少要 minM 公尺才算 */
const derivedRow = (type, key, label, minM, less) => {
  const d = ACTIVITY_TABLE.types[type].derived;
  return { key, label, less, text: v => (d.kind === 'speed' ? `${v} ${d.unit}` : durationText(v)),
    of: a => { const m = pos(a.distanceM), v = m != null && m >= minM ? derivedOf(a)[d.key] : undefined; return v == null || !(v > 0) ? null : v; } };
};
const ROWS = {
  running: [LONGEST, LONGEST_TIME, ...RUN_DISTANCES.map(overDistance)],
  cycling: [LONGEST, LONGEST_TIME, derivedRow('cycling', 'fastestSpeed', '最快時速', 5000, false), CLIMB],
  swimming: [LONGEST, LONGEST_TIME, derivedRow('swimming', 'fastest100m', '每 100 公尺最快', 200, true)],
  rowing: [LONGEST, LONGEST_TIME, derivedRow('rowing', 'fastest500m', '每 500 公尺最快', 500, true)],
  walking: [LONGEST, LONGEST_TIME],
  hiking: [LONGEST, LONGEST_TIME, CLIMB],
};
/** 這一種運動會有哪幾列（照順序）：[{ key, label }]。表上沒有的運動（重訓、有氧、瑜伽、其他）只有「最久」 */
const rowsOf = type => ROWS[type] || [LONGEST_TIME];
export const bestRowsOf = type => rowsOf(type).map(r => ({ key: r.key, label: r.label }));

const cmp = (x, y) => (x < y ? -1 : x > y ? 1 : 0);
const byWhen = (a, b) => cmp(String(a.date) + (a.startedAt || ''), String(b.date) + (b.startedAt || '')) || cmp(String(a.id), String(b.id));

function activityBests(activities) {
  const all = (activities || []).filter(a => a && a.id != null && a.date && ACTIVITY_TYPES.includes(a.type)).slice().sort(byWhen);
  const out = [];
  for (const type of ACTIVITY_TYPES) {
    const list = all.filter(a => a.type === type), rows = [];
    for (const r of rowsOf(type)) {
      let best = null;
      for (const a of list) {   // 舊的先看：一樣好的時候留比較早的那一次
        const v = r.of(a);
        if (v != null && (!best || (r.less ? v < best.value : v > best.value))) best = { value: v, a };
      }
      if (best) rows.push({ key: r.key, label: r.label, text: r.text(best.value), value: best.value, date: best.a.date, id: best.a.id });
    }
    if (rows.length) out.push({ type, name: TYPE_NAMES[type], rows });
  }
  return out;
}

/* ---------- 訓練動作：單獨一組最好的那一次 ---------- */
const fmtNum = n => String(Math.round((Number(n) || 0) * 100) / 100);
const nameIn = (exercises, id) => {
  if (!exercises) return null;
  const e = typeof exercises.get === 'function' ? exercises.get(id) : Array.isArray(exercises) ? exercises.find(x => x && x.id === id) : exercises[id];
  return e && e.name ? String(e.name) : null;
};
function strengthBests(logs, exercises, groupOf) {
  const done = (logs || []).filter(l => l && l.id != null && l.date && l.status === 'done' && Array.isArray(l.items)).slice().sort(byWhen);
  const per = new Map();   // 哪一組（同義詞表的同一列算一組；沒給 groupOf 就是動作 id）→ 做過的每一組（舊的在前面）
  for (const l of done) for (const it of l.items) {
    if (!it || it.skipped || it.unnamed || it.exerciseId == null || !Array.isArray(it.sets)) continue;   // 還沒改名的「未辨識的動作」不算
    const g = (groupOf && groupOf(it.exerciseId, it.name)) || it.exerciseId;
    for (const x of it.sets) {
      if (!x) continue;
      const timed = x.durationSec != null && x.reps == null, amount = pos(timed ? x.durationSec : x.reps);
      if (amount == null) continue;   // 這一組沒有記到東西
      if (!per.has(g)) per.set(g, []);
      per.get(g).push({ timed, amount: Math.round(amount), w: pos(x.weightKg) || 0, date: l.date, logId: l.id, exerciseId: it.exerciseId, name: it.name });
    }
  }
  const out = [];
  for (const [group, sets] of per) {
    const kind = sets.some(s => s.w > 0) ? 'weight' : sets.some(s => !s.timed) ? 'reps' : 'time';
    const pool = kind === 'weight' ? sets.filter(s => s.w > 0) : kind === 'reps' ? sets.filter(s => !s.timed) : sets;
    let best = null;
    for (const s of pool) {
      const better = !best || (kind === 'weight' ? s.w > best.w || (s.w === best.w && s.timed === best.timed && s.amount > best.amount) : s.amount > best.amount);
      if (better) best = s;
    }
    /* 名稱用最近一次記的；算在一起的每個動作（最近的在前面）和它們的名稱另外列 */
    const ids = [], names = [];
    for (let i = sets.length - 1; i >= 0; i--) {
      const s = sets[i], nm = (s.name && String(s.name)) || nameIn(exercises, s.exerciseId) || String(s.exerciseId);
      if (!ids.includes(s.exerciseId)) ids.push(s.exerciseId);
      if (!names.includes(nm)) names.push(nm);
    }
    const unit = best.timed ? '秒' : '下';
    out.push({ exerciseId: best.exerciseId, name: names[0], group: String(group), ids, names, kind,
      text: kind === 'weight' ? `${fmtNum(best.w)} 公斤 × ${best.amount} ${unit}` : `${best.amount} ${unit}`,
      value: kind === 'weight' ? best.w : best.amount, ...(kind === 'weight' ? (best.timed ? { durationSec: best.amount } : { reps: best.amount }) : {}),
      date: best.date, logId: best.logId });
  }
  return out.sort((a, b) => String(a.name).localeCompare(String(b.name), 'zh-Hant') || cmp(String(a.exerciseId), String(b.exerciseId)));
}

/* ---------- 自訂的最佳：本人自己加的那幾項 ----------
   存在帳號裡（own/bests：{ v: 1, items }），一項是 { id, m, ex 或 sport, n }：
     weightFor  ex 這個動作做到 n 下（含）以上的那幾組裡最重的（例如 5 下最重）
     repsAt     ex 這個動作 n 公斤（含）以上的那幾組裡最多下的（例如 60 公斤最多幾下）
     volume     ex 這個動作一次訓練加起來的總量（下數 × 公斤）最多的
     fastest    sport 這種運動剛好 n 公尺要多久：跟「5 公里最快」一樣，從距離差不多就是那麼長的那幾次裡估
   ex 是動作的 id；跟它同一組（groupOf）的動作一起算。計時的組不算。一樣好的時候算比較早的那一次。 */
export const CUSTOM_MAX = 50;
export const CUSTOM_KINDS = ['weightFor', 'repsAt', 'volume', 'fastest'];
/** fastest 可以選的運動（有距離的那幾種） */
export const CUSTOM_SPORTS = Object.keys(ROWS);
const CUSTOM_ID = /^[a-z0-9]{1,16}$/;
const CUSTOM_N = { weightFor: [1, 100], repsAt: [0.5, 1000], fastest: [100, 500000] };
/** 存著的自訂最佳整理成乾淨的樣子：壞掉的、重複 id 的不要，最多 CUSTOM_MAX 項 */
export function customOf(v) {
  const raw = v && typeof v === 'object' && Array.isArray(v.items) ? v.items : [], out = [], ids = new Set();
  for (const x of raw) {
    if (!x || typeof x !== 'object' || !CUSTOM_ID.test(String(x.id)) || ids.has(x.id) || !CUSTOM_KINDS.includes(x.m)) continue;
    const o = { id: x.id, m: x.m };
    if (x.m === 'fastest') { if (!CUSTOM_SPORTS.includes(x.sport)) continue; o.sport = x.sport; }
    else { if (typeof x.ex !== 'string' || !x.ex || x.ex.length > 64) continue; o.ex = x.ex; }
    if (CUSTOM_N[x.m]) {
      const n = Number(x.n), [lo, hi] = CUSTOM_N[x.m];
      if (!Number.isFinite(n) || n < lo || n > hi) continue;
      o.n = x.m === 'weightFor' || x.m === 'fastest' ? Math.round(n) : Math.round(n * 1000) / 1000;
    }
    ids.add(o.id); out.push(o);
    if (out.length >= CUSTOM_MAX) break;
  }
  return { v: 1, items: out };
}
/** 一項自訂最佳的名稱（中文；網頁另外照語言寫） */
export function customLabel(c) {
  return c.m === 'weightFor' ? `${c.n} 下最重` : c.m === 'repsAt' ? `${fmtNum(c.n)} 公斤最多幾下` : c.m === 'volume' ? '一次總量最多' : `${distanceText(c.n)}最快`;
}
function customBests(custom, { logs, activities, exercises, groupOf }) {
  const items = customOf(custom).items;
  if (!items.length) return [];
  const done = (logs || []).filter(l => l && l.id != null && l.date && l.status === 'done' && Array.isArray(l.items)).slice().sort(byWhen);
  const acts = (activities || []).filter(a => a && a.id != null && a.date && ACTIVITY_TYPES.includes(a.type)).slice().sort(byWhen);
  const groupFor = (id, name) => (groupOf && groupOf(id, name)) || id;
  return items.map(c => {
    const base = { id: c.id, m: c.m, ...(c.ex != null ? { ex: c.ex } : { sport: c.sport }), ...(c.n != null ? { n: c.n } : {}), label: customLabel(c),
      name: c.ex != null ? nameIn(exercises, c.ex) || c.ex : TYPE_NAMES[c.sport] };
    let best = null;
    if (c.m === 'fastest') {
      for (const a of acts) {
        if (a.type !== c.sport) continue;
        const m = pos(a.distanceM), sec = pos(a.durationSec);
        if (m == null || sec == null || !inWindow(m, c.n)) continue;
        const v = Math.round(sec / m * c.n);
        if (!best || v < best.value) best = { value: v, date: a.date, actId: a.id };
      }
      return best ? { ...base, text: durationText(best.value), ...best } : { ...base, text: null, value: null };
    }
    const g = groupFor(c.ex, nameIn(exercises, c.ex));
    for (const l of done) {
      let vol = 0, volEx = null;
      for (const it of l.items) {
        if (!it || it.skipped || it.unnamed || it.exerciseId == null || !Array.isArray(it.sets) || groupFor(it.exerciseId, it.name) !== g) continue;
        for (const x of it.sets) {
          if (!x || (x.durationSec != null && x.reps == null)) continue;   // 計時的不算
          const r = pos(x.reps), w = pos(x.weightKg) || 0;
          if (r == null) continue;
          vol += Math.round(r) * w; if (w > 0 && volEx == null) volEx = it.exerciseId;
          if (c.m === 'weightFor' && w > 0 && r >= c.n && (!best || w > best.value)) best = { value: w, reps: Math.round(r), date: l.date, logId: l.id, exerciseId: it.exerciseId };
          if (c.m === 'repsAt' && w >= c.n && (!best || r > best.value)) best = { value: Math.round(r), weightKg: w, date: l.date, logId: l.id, exerciseId: it.exerciseId };
        }
      }
      vol = Math.round(vol * 100) / 100;
      if (c.m === 'volume' && vol > 0 && (!best || vol > best.value)) best = { value: vol, date: l.date, logId: l.id, exerciseId: volEx };
    }
    if (!best) return { ...base, text: null, value: null };
    const text = c.m === 'weightFor' ? `${fmtNum(best.value)} 公斤 × ${best.reps} 下` : c.m === 'repsAt' ? `${best.value} 下` : `${fmtNum(best.value)} 公斤`;
    return { ...base, text, ...best };
  });
}

/**
 * 個人最佳。
 *   logs        訓練紀錄（workout-log/v1 的整筆資料）
 *   activities  其他運動的紀錄（activity/v1）
 *   exercises   動作庫（Map、陣列或物件；只有在紀錄自己沒有動作名稱的時候拿來查名字，可以不給）
 *   custom      自訂的最佳（own/bests 那一份：{ v: 1, items }）；給了才有回傳的 custom
 *   groupOf     (動作 id, 紀錄裡的名稱) → 算在哪一組（同義詞表的 key）：同一組的動作一起比。不給就是一個動作 id 一組
 * 回傳：
 *   activities  [{ type, name（運動的中文名字）, rows: [{ key, label, text（給人看的）, value（數字）, date, id（是哪一筆活動）}] }]
 *               照 ACTIVITY_TYPES 的順序；有紀錄的運動才有，有數字的列才有
 *               value 的單位：最長距離、最多爬升是公尺；最久和各種「最快」是秒；最快時速是公里／小時
 *   strength    [{ exerciseId（創下最佳的那一組是哪個動作）, name（最近一次記的名稱）, group, ids（算在一起的動作 id）, names（它們的名稱）, kind（weight 最重／reps 最多下／time 撐最久）, text, value（公斤、下數或秒數）, date, logId（是哪一筆訓練紀錄）}]
 *               kind 是 weight 的還會有那一組做了多少：reps（下）或 durationSec（秒）；照名字排
 *   custom      （有給 custom 才有）[{ id, m, ex 或 sport, n, name, label, text, value, date, logId 和 exerciseId（那一次的哪個動作）或 actId（活動）}]，照存的順序；
 *               還沒有紀錄的那一項 text、value 是 null。weightFor 多 reps；repsAt 多 weightKg
 */
export function bestsOf({ logs, activities, exercises, groupOf, custom } = {}) {
  const out = { activities: activityBests(activities), strength: strengthBests(logs, exercises, groupOf) };
  if (custom !== undefined) out.custom = customBests(custom, { logs, activities, exercises, groupOf });
  return out;
}

/** 訓練紀錄裡「哪一筆的哪個動作」寫成一個字串（bestHolders 用它當鑰匙） */
export const strengthKey = (logId, exerciseId) => `${logId}|${exerciseId}`;
/**
 * 現在是誰保持著最佳：網頁用來在那一天的圓球上做記號。
 *   activities  Map（活動的 id → 它保持的那幾列的名稱，例如 ['最長距離', '5 公里最快']）
 *   strength    Map（strengthKey(訓練紀錄的 id, 動作的 id) → 那一組的寫法，例如 '5 公斤 × 8 下'）
 * 只要知道「是不是」的話用 .has()。
 */
export function bestHolders(bests) {
  const activities = new Map(), strength = new Map();
  for (const g of (bests && bests.activities) || []) for (const r of g.rows) { if (!activities.has(r.id)) activities.set(r.id, []); activities.get(r.id).push(r.label); }
  for (const s of (bests && bests.strength) || []) strength.set(strengthKey(s.logId, s.exerciseId), s.text);
  return { activities, strength };
}

/** bestsOf 的結果寫成文字（一種運動一段，一列一行：名稱、數字、哪一天） */
export function bestsText(bests) {
  const lines = [];
  for (const g of (bests && bests.activities) || []) { lines.push(g.name); for (const r of g.rows) lines.push(`- ${r.label}　${r.text}　${r.date}`); }
  const st = (bests && bests.strength) || [];
  const cu = (bests && bests.custom) || [];
  if (cu.length) { lines.push('自訂'); for (const c of cu) lines.push(`- ${c.name} ${c.label}　${c.text == null ? '（還沒有）' : `${c.text}　${c.date}`}`); }
  if (st.length) { lines.push('訓練動作（單獨一組最好的一次）'); for (const s of st) lines.push(`- ${s.name}${s.names && s.names.length > 1 ? `（也算：${s.names.slice(1).join('、')}）` : ''}　${s.text}　${s.date}`); }
  return lines.length ? lines.join('\n') : '（還沒有可以算個人最佳的紀錄）';
}

// 成效分析：從已經存著的活動和訓練紀錄算「練得怎樣」，不另外存。
//
// 算這幾件事（insightsOf 一次全部給）：
//   profile       用到的個人數字（最大心率、安靜心率、LT1、閾值心率、參考心率）：帳號裡設的優先，沒設的從紀錄估，並標明哪些是估的
//   weeks         每一週：各種運動的次數／時間／距離／負荷，兩軸負荷（全身、衝擊），強度分布（輕鬆／中等／高強度的時間）、下肢重訓組數
//   acwr          兩軸各自的「最近 7 天 ÷ 最近 28 天的週平均」（急慢性負荷比），太高、太低都標出來
//   efficiency    有氧效率：每一次路跑換算成「參考心率下的配速」（有天氣的話另外給熱修正後的），每週中位數、雜訊、最近 4 週和前 4 週比
//   vdot          VDOT 階梯：最近半年 5 公里、10 公里、半馬、全馬各自最好的一次「全力」換算成 VDOT（Daniels），和彼此差幾點。
//                 全力 = 名稱像比賽，或平均心率在閾值心率 3 下以內；距離是活動記的（GPS 在操場會多算，那一場會被高估）
//   interactions  不同運動之間：跑步效率在「前 48 小時做過某件事」和「沒做過」時差多少（騎車、健行下坡、下肢重訓、硬的跑步、長跑）
//   tanda         最近 8 週的週均跑量和平均配速，和照 Tanda（2011）估的全馬配速
//
// 負荷的算法（寫在結果的 method 裡，給人和 AI 看）：
//   全身負荷  活動自己的 trainingLoad（Garmin 的訓練負荷）；沒有的話用心率算 Banister TRIMP；再沒有的話用「多累 × 分鐘 ÷ 4」
//   衝擊負荷  腳著地的衝擊，單位大約是「路跑一公里」：跑步一公里算 1、健行 0.5、走路 0.3，再加上每下降 100 公尺算 1；
//             單車、游泳、划船、重訓不算（這幾樣的負擔在全身負荷那一軸）。這是經驗上的權重，不是量出來的
// 強度分布：有每一圈的話一圈一圈看平均心率，沒有的話看整次的平均心率：低於 LT1 是輕鬆、LT1 到閾值心率是中等、閾值以上是高強度。
// 有氧效率只用路跑：越野（trail）、跑步機、操場的配速不可比，不算；第一圈（心率還沒跟上）不算；有每一圈的話只用穩定的圈；
// 胸帶量的有 6 次以上就只用胸帶的（手腕光學常黏在步頻上）。
// 這個檔案只算，不讀寫、不連網路、不用 Node 專有的東西。
import { ymd, parseYmd, addDays, mondayOf } from './read.mjs';
import { ACTIVITY_TYPES, TYPE_NAMES } from './activity-format.mjs';

export const INSIGHTS_SCHEMA = 'insights/v1';
export const PROFILE_FIELDS = {
  hrMax: { label: '最大心率', min: 100, max: 240 },
  hrRest: { label: '安靜心率', min: 25, max: 110 },
  lt1Hr: { label: 'LT1（有氧閾值）心率', min: 80, max: 230 },
  lthr: { label: '閾值心率（LT2）', min: 100, max: 235 },
  refHr: { label: '有氧效率的參考心率', min: 90, max: 200 },
  thresholdPaceSecPerKm: { label: '閾值配速（秒／公里）', min: 150, max: 720 },
};
const ENDURANCE = ['running', 'cycling', 'swimming', 'rowing', 'walking', 'hiking', 'cardio'];
const IMPACT_PER_KM = { running: 1, hiking: 0.5, walking: 0.3 };
const LOWER_BODY = /蹲|硬舉|弓步|分腿|腿推|腿舉|提踵|登階|臀推|squat|deadlift|lunge|leg[ _-]?(press|curl|extension)|calf|step[ _-]?up|hip[ _-]?thrust|split|rdl/i;
const RACE_DISTANCES = [
  { key: '5k', label: '5 公里', m: 5000 }, { key: '10k', label: '10 公里', m: 10000 },
  { key: 'half', label: '半程馬拉松', m: 21097.5 }, { key: 'full', label: '全程馬拉松', m: 42195 },
];

const pos = v => { const n = Number(v); return Number.isFinite(n) && n > 0 ? n : null; };
const round = (n, d = 0) => { const m = 10 ** d; return Math.round(n * m) / m; };
const median = xs => { const a = xs.filter(x => Number.isFinite(x)).sort((p, q) => p - q); if (!a.length) return null; const i = a.length >> 1; return a.length % 2 ? a[i] : (a[i - 1] + a[i]) / 2; };
const mean = xs => (xs.length ? xs.reduce((s, x) => s + x, 0) / xs.length : null);
const sd = xs => { const m = mean(xs); return xs.length > 1 ? Math.sqrt(xs.reduce((s, x) => s + (x - m) ** 2, 0) / (xs.length - 1)) : null; };
const whenOf = a => String(a.startedAt || `${a.date}T12:00:00`);
const hoursBetween = (a, b) => (Date.parse(b + 'Z') - Date.parse(a + 'Z')) / 3600000;   // 兩個當地時間相差幾小時（都當成同一個時區）
const isRoadRun = a => a.type === 'running' && !/trail|treadmill|track|indoor|virtual/i.test(String(a.sport || '')) && !/跑步機|操場|越野/.test(String(a.title || ''));

/* ---------- 個人數字 ---------- */
/**
 * 用到的個人數字：設了的照用，沒設的從紀錄估。
 *   最大心率：設的；沒有的話取最近一年活動的最高心率
 *   安靜心率：設的；沒有的話 60（TRIMP 用，標成估的）
 *   閾值心率：設的；沒有的話最大心率 × 0.89；LT1：設的；沒有的話最大心率 × 0.78；參考心率：設的；沒有的話 140
 */
export function profileOf(profile, activities, today) {
  const p = profile || {}, from = ymd(addDays(parseYmd(today), -365)), out = { estimated: [] };
  const set = (k, v, est) => { if (v != null) { out[k] = v; if (est) out.estimated.push(k); } };
  const seenMax = Math.max(0, ...(activities || []).filter(a => a.date >= from && ENDURANCE.includes(a.type)).map(a => Number(a.maxHr) || 0));
  set('hrMax', pos(p.hrMax) || (seenMax > 0 ? seenMax : null), !pos(p.hrMax));
  set('hrRest', pos(p.hrRest) || 60, !pos(p.hrRest));
  set('lthr', pos(p.lthr) || (out.hrMax ? Math.round(out.hrMax * 0.89) : null), !pos(p.lthr));
  set('lt1Hr', pos(p.lt1Hr) || (out.hrMax ? Math.round(out.hrMax * 0.78) : null), !pos(p.lt1Hr));
  set('refHr', pos(p.refHr) || 140, !pos(p.refHr));
  if (pos(p.thresholdPaceSecPerKm)) out.thresholdPaceSecPerKm = pos(p.thresholdPaceSecPerKm);
  return out;
}
/** 帳號裡要存的個人數字：檢查好的 { 欄位: 數字 }；null 是清掉。回傳 { errors, profile } */
export function validateProfile(input, current = {}) {
  const errors = [], out = { ...(current || {}) };
  if (!input || typeof input !== 'object' || Array.isArray(input)) return { errors: ['請給要設定的數字，例如 { "hrMax": 194, "lthr": 173 }。'], profile: out };
  for (const [k, v] of Object.entries(input)) {
    const spec = PROFILE_FIELDS[k];
    if (!spec) { errors.push(`不認得 ${k}（可以設：${Object.keys(PROFILE_FIELDS).join('、')}）。`); continue; }
    if (v === null || v === '') { delete out[k]; continue; }
    const n = typeof v === 'boolean' ? NaN : Number(v);
    if (!Number.isFinite(n) || n < spec.min || n > spec.max) errors.push(`${k} 要是 ${spec.min} 到 ${spec.max} 的數字（收到的是 ${JSON.stringify(v)}）。`);
    else out[k] = Math.round(n);
  }
  if (out.lt1Hr && out.lthr && out.lt1Hr >= out.lthr) errors.push('LT1 心率（lt1Hr）要比閾值心率（lthr）低。');
  if (out.lthr && out.hrMax && out.lthr >= out.hrMax) errors.push('閾值心率（lthr）要比最大心率（hrMax）低。');
  if (out.hrRest && out.hrMax && out.hrRest >= out.hrMax) errors.push('安靜心率（hrRest）要比最大心率（hrMax）低。');
  return { errors, profile: out };
}

/* ---------- 一次活動的負荷 ---------- */
/** 全身負荷和它是怎麼來的：{ load, by: 'device' | 'trimp' | 'rpe' | null } */
export function systemicLoad(a, prof) {
  if (pos(a.trainingLoad)) return { load: round(a.trainingLoad, 1), by: 'device' };
  const hr = pos(a.avgHr), min = (Number(a.durationSec) || 0) / 60;
  if (hr && prof.hrMax && prof.hrRest && prof.hrMax > prof.hrRest) {
    const r = Math.min(1, Math.max(0, (hr - prof.hrRest) / (prof.hrMax - prof.hrRest)));
    return { load: round(min * r * 0.64 * Math.exp(1.92 * r), 1), by: 'trimp' };
  }
  if (pos(a.rpe)) return { load: round(min * a.rpe / 4, 1), by: 'rpe' };
  return { load: 0, by: null };
}
/** 衝擊負荷（大約幾個「路跑一公里」） */
export function impactLoad(a) {
  const k = IMPACT_PER_KM[a.type];
  if (k == null) return 0;
  return round(k * (Number(a.distanceM) || 0) / 1000 + (Number(a.elevLossM) || 0) / 100, 2);
}
/** 強度分布（秒）：{ easy, moderate, hard }；沒有心率的是 null */
export function intensityOf(a, prof) {
  if (!ENDURANCE.includes(a.type) || !prof.lt1Hr || !prof.lthr) return null;
  const zone = hr => (hr < prof.lt1Hr ? 'easy' : hr < prof.lthr ? 'moderate' : 'hard'), out = { easy: 0, moderate: 0, hard: 0 };
  const laps = (a.laps || []).filter(l => pos(l.avgHr) && pos(l.durationSec));
  if (laps.length) { for (const l of laps) out[zone(l.avgHr)] += l.durationSec; return out; }
  if (!pos(a.avgHr)) return null;
  out[zone(a.avgHr)] += Number(a.durationSec) || 0;
  return out;
}
/** 下肢重訓：一筆訓練紀錄裡下肢動作做了幾組 */
export function lowerBodySets(log) {
  let n = 0;
  for (const it of (log && log.items) || []) {
    if (it.skipped || !LOWER_BODY.test(`${it.name || ''} ${it.exerciseId || ''}`)) continue;
    n += (it.sets || []).filter(s => (s.reps || s.durationSec)).length;
  }
  return n;
}

/* ---------- 熱 ---------- */
/** 溫度＋露點（°F 相加）的經驗法則：配速大約慢幾 %（取區間中間）。沒有露點就用溫度和濕度算 */
export function heatPenalty(w) {
  if (!w || !Number.isFinite(Number(w.tempC))) return null;
  let dew = Number(w.dewC);
  if (!Number.isFinite(dew) && Number.isFinite(Number(w.humidity)) && w.humidity > 0) {
    const g = Math.log(w.humidity / 100) + 17.625 * w.tempC / (243.04 + w.tempC);
    dew = 243.04 * g / (17.625 - g);
  }
  if (!Number.isFinite(dew)) return null;
  const f = c => c * 9 / 5 + 32, s = f(Number(w.tempC)) + f(dew);
  const table = [[100, 0], [110, 0.25], [120, 0.75], [130, 1.5], [140, 2.5], [150, 3.75], [160, 5.25], [170, 7], [180, 9]];
  for (const [lim, pct] of table) if (s <= lim) return { sumF: Math.round(s), pct };
  return { sumF: Math.round(s), pct: 10 };
}

/* ---------- 有氧效率 ---------- */
/** 一次路跑可以拿來比的「點」：[{ hr, pace }]（穩定的每一圈；沒有每一圈就整次一個點） */
function effPoints(a) {
  const laps = a.laps || [];
  if (laps.length) {
    return laps.slice(1).filter(l => pos(l.avgHr) && pos(l.distanceM) >= 800 && pos(l.durationSec) >= 180 && !['rest', 'recovery'].includes(l.intensity)
      && Math.abs((Number(l.elevGainM) || 0) - (Number(l.elevLossM) || 0)) / l.distanceM < 0.02)
      .map(l => ({ hr: l.avgHr, pace: l.durationSec / l.distanceM * 1000 })).filter(p => p.pace >= 150 && p.pace <= 600);
  }
  const d = pos(a.distanceM), hr = pos(a.avgHr), t = pos(a.movingSec) || pos(a.durationSec);
  return d && hr && t && d >= 3000 ? [{ hr, pace: t / d * 1000 }] : [];
}
/** 一個人「心率每高 1 下，配速快幾秒」：所有點一起擬合；點太少或心率差太小就用 −2.5，限制在 −6 到 −0.5 之間 */
function paceSlope(points) {
  if (points.length < 10) return -2.5;
  const mx = mean(points.map(p => p.hr)), my = mean(points.map(p => p.pace));
  const sxx = points.reduce((s, p) => s + (p.hr - mx) ** 2, 0), sxy = points.reduce((s, p) => s + (p.hr - mx) * (p.pace - my), 0);
  if (sxx / points.length < 25) return -2.5;   // 心率差不到 ±5
  return Math.min(-0.5, Math.max(-6, sxy / sxx));
}
function efficiencyOf(runs, prof, weeksList) {
  const ref = prof.refHr, per = [];
  const all = runs.map(a => ({ a, pts: effPoints(a) })).filter(x => x.pts.length);
  const slope = paceSlope(all.flatMap(x => x.pts));
  for (const { a, pts } of all) {
    const near = pts.filter(p => Math.abs(p.hr - ref) <= 15);
    if (!near.length) continue;
    const paceAtRef = median(near.map(p => p.pace + slope * (ref - p.hr)));
    const heat = heatPenalty(a.weather);
    per.push({ id: a.id, date: a.date, paceAtRef: Math.round(paceAtRef), ...(heat ? { heatAdjusted: Math.round(paceAtRef / (1 + heat.pct / 100)), heatPct: heat.pct } : {}),
      points: near.length, from: (a.laps || []).length ? 'laps' : 'whole', ...(a.hrSource ? { hrSource: a.hrSource } : {}), ...(a.hrSource && a.hrSource !== 'strap' ? { lowConfidence: true } : {}) });
  }
  // 胸帶量的夠多（6 次以上）就只用胸帶的：手腕光學在間歇、步頻高的時候常黏在步頻上，會把雜訊拉大
  const strapOnly = per.filter(x => x.hrSource === 'strap').length >= 6;
  if (strapOnly) for (let i = per.length - 1; i >= 0; i--) if (per[i].hrSource !== 'strap') per.splice(i, 1);
  const val = x => (x.heatAdjusted != null ? x.heatAdjusted : x.paceAtRef);
  const weekly = weeksList.map(w => { const xs = per.filter(x => x.date >= w.from && x.date <= w.to); return { weekOf: w.from, count: xs.length, median: xs.length ? Math.round(median(xs.map(val))) : null }; });
  const center = median(per.map(val)), noise = per.length > 2 ? Math.round(sd(per.map(val)) || 0) : null;
  const lastIdx = weeksList.length;
  const recent = per.filter(x => x.date >= weeksList[Math.max(0, lastIdx - 4)].from).map(val), before = per.filter(x => x.date >= weeksList[Math.max(0, lastIdx - 8)].from && x.date < weeksList[Math.max(0, lastIdx - 4)].from).map(val);
  let trend = null;
  if (recent.length >= 2 && before.length >= 2) {
    const diff = Math.round(median(recent) - median(before));
    trend = { recentMedian: Math.round(median(recent)), previousMedian: Math.round(median(before)), diffSec: diff, beyondNoise: noise != null && Math.abs(diff) > noise, faster: diff < 0 };
  }
  return { refHr: ref, slopeSecPerBpm: round(slope, 2), sensors: strapOnly ? 'strap-only' : 'all', runs: per, weekly, center: center == null ? null : Math.round(center), noiseSec: noise, trend };
}

/* ---------- VDOT ---------- */
/** Daniels & Gilbert：距離（公尺）＋時間（秒）→ VDOT */
export function vdotOf(m, sec) {
  const t = sec / 60, v = m / t;
  const vo2 = -4.6 + 0.182258 * v + 0.000104 * v * v, pct = 0.8 + 0.1894393 * Math.exp(-0.012778 * t) + 0.2989558 * Math.exp(-0.1932605 * t);
  return vo2 / pct;
}
const RACE_WORDS = /比賽|競賽|馬拉松|半馬|全馬|race|marathon|parkrun|🏁|\b5k\b|\b10k\b/i;
/** 看起來是全力的一次：名稱像比賽，或整次平均心率在閾值心率 3 下以內（長跑裡的一段、輕鬆跑不算） */
export const isRaceEffort = (a, prof) => RACE_WORDS.test(String(a.title || '')) || (prof.lthr != null && pos(a.avgHr) != null && a.avgHr >= prof.lthr - 3);
function vdotLadder(runs) {
  const rows = [];
  for (const d of RACE_DISTANCES) {
    let best = null;
    for (const a of runs) {
      const m = pos(a.distanceM), s = pos(a.movingSec) || pos(a.durationSec);
      if (!m || !s || m < d.m * 0.98 || m > d.m * 1.08) continue;
      const t = s * Math.pow(d.m / m, 1.06), v = vdotOf(d.m, t);   // 換算成剛好那個距離（Riegel）
      if (!best || v > best.vdot) best = { key: d.key, label: d.label, vdot: round(v, 1), timeSec: Math.round(t), date: a.date, id: a.id, ...(a.weather ? { weather: { tempC: a.weather.tempC, ...(a.weather.dewC != null ? { dewC: a.weather.dewC } : {}) } } : {}) };
    }
    if (best) rows.push(best);
  }
  for (let i = 1; i < rows.length; i++) rows[i].gapFromPrevious = round(rows[i - 1].vdot - rows[i].vdot, 1);
  return rows;
}

/* ---------- 不同運動之間 ---------- */
const FACTORS = [
  { key: 'ride', label: '前 48 小時騎車 1 小時以上' },
  { key: 'hike', label: '前 48 小時健行（下降 300 公尺以上或 2 小時以上）' },
  { key: 'lowerStrength', label: '前 48 小時下肢重訓 6 組以上' },
  { key: 'hardRun', label: '前 48 小時有一次硬的跑步（閾值以上 15 分鐘）' },
  { key: 'longRun', label: '前 48 小時跑了 90 分鐘以上' },
];
function interactionsOf(effRuns, all, logs, prof) {
  if (effRuns.length < 6) return { note: '路跑的效率資料太少（少於 6 次），還比不出來。', factors: [] };
  const val = x => (x.heatAdjusted != null ? x.heatAdjusted : x.paceAtRef);
  const byId = new Map(all.map(a => [a.id, a]));
  const rows = effRuns.map(x => {
    const a = byId.get(x.id), at = whenOf(a);
    const others = effRuns.filter(y => y.id !== x.id && Math.abs(hoursBetween(whenOf(byId.get(y.id)), at)) <= 14 * 24).map(val);
    if (others.length < 3) return null;
    const before = all.filter(b => b.id !== a.id && hoursBetween(whenOf(b), at) > 0 && hoursBetween(whenOf(b), at) <= 48);
    const logsBefore = (logs || []).filter(l => l && l.status !== 'skipped' && l.date && hoursBetween(`${l.date}T18:00:00`, at) > 0 && hoursBetween(`${l.date}T18:00:00`, at) <= 48);
    const intens = b => intensityOf(b, prof) || { hard: 0 };
    const exp = {
      ride: before.filter(b => b.type === 'cycling').reduce((s, b) => s + b.durationSec, 0) >= 3600,
      hike: before.some(b => b.type === 'hiking' && ((Number(b.elevLossM) || 0) >= 300 || b.durationSec >= 7200)),
      lowerStrength: logsBefore.reduce((s, l) => s + lowerBodySets(l), 0) >= 6,
      hardRun: before.some(b => b.type === 'running' && intens(b).hard >= 900),
      longRun: before.some(b => b.type === 'running' && b.durationSec >= 5400),
    };
    return { residual: val(x) - median(others), exp };
  }).filter(Boolean);
  const factors = FACTORS.map(f => {
    const yes = rows.filter(r => r.exp[f.key]).map(r => r.residual), no = rows.filter(r => !r.exp[f.key]).map(r => r.residual);
    const out = { key: f.key, label: f.label, exposed: yes.length, notExposed: no.length };
    if (yes.length && no.length) out.diffSec = Math.round(mean(yes) - mean(no));   // 正的：做過那件事之後，同心率下比較慢
    out.confidence = yes.length < 4 || no.length < 4 ? 'too-few' : 'exploratory';
    return out;
  });
  return { note: '比的是「同一個人、同心率下的配速」跟前後兩週其他路跑的差距（正的 = 比較慢）。樣本小、天氣和其他因素混在一起，只能當線索，不是因果。', runs: rows.length, factors };
}

/* ---------- Tanda ---------- */
function tandaOf(runs, today) {
  const from = ymd(addDays(parseYmd(today), -55)), list = runs.filter(a => a.date >= from && a.date <= today && pos(a.distanceM));
  const km = list.reduce((s, a) => s + a.distanceM, 0) / 1000, sec = list.reduce((s, a) => s + (pos(a.movingSec) || a.durationSec), 0);
  if (km < 20) return null;
  const K = km / 8, P = sec / km, pm = 17.1 + 140 * Math.exp(-0.0053 * K) + 0.55 * P;
  return { weeklyKm: round(K, 1), avgPaceSecPerKm: Math.round(P), marathonPaceSecPerKm: Math.round(pm), marathonSec: Math.round(pm * 42.195), note: 'Tanda（2011）是全馬的預測模型，只拿來當趨勢；把輕鬆跑跑快會讓預測變好看但不會變強。' };
}

/* ---------- 全部 ---------- */
/**
 * 成效分析。
 *   activities  活動紀錄（activity/v1）
 *   logs        訓練紀錄（照 canonLogs 整理過的：每個 item 有 name、exerciseId、sets）
 *   profile     帳號裡設的個人數字（可以沒有）
 *   today       今天（YYYY-MM-DD）；weeks 看幾週（1–52，預設 12）
 */
export function insightsOf({ activities, logs, profile, today = ymd(), weeks = 12 } = {}) {
  const n = Math.max(1, Math.min(52, Number(weeks) || 12)), thisMon = mondayOf(parseYmd(today));
  const all = (activities || []).filter(a => a && a.id != null && a.date && ACTIVITY_TYPES.includes(a.type) && a.date <= today).sort((x, y) => whenOf(x).localeCompare(whenOf(y)));
  const prof = profileOf(profile, all, today);
  const weeksList = [];
  for (let i = n - 1; i >= 0; i--) { const mon = addDays(thisMon, -7 * i); weeksList.push({ from: ymd(mon), to: ymd(addDays(mon, 6)) }); }
  const start = weeksList[0].from, inRange = all.filter(a => a.date >= start);
  const loadBy = new Map(all.map(a => [a.id, systemicLoad(a, prof)]));
  const weeksOut = weeksList.map(w => {
    const part = inRange.filter(a => a.date >= w.from && a.date <= w.to), bySport = {};
    const zones = { easy: 0, moderate: 0, hard: 0 };
    for (const a of part) {
      const s = bySport[a.type] || (bySport[a.type] = { count: 0, durationSec: 0, distanceM: 0, load: 0 });
      s.count++; s.durationSec += a.durationSec; s.distanceM += Number(a.distanceM) || 0; s.load = round(s.load + loadBy.get(a.id).load, 1);
      const z = intensityOf(a, prof); if (z) for (const k of Object.keys(zones)) zones[k] += z[k];
    }
    const lower = (logs || []).filter(l => l && l.date >= w.from && l.date <= w.to && l.status !== 'skipped').reduce((s, l) => s + lowerBodySets(l), 0);
    const zt = zones.easy + zones.moderate + zones.hard;
    return { weekOf: w.from, systemic: round(part.reduce((s, a) => s + loadBy.get(a.id).load, 0), 1), impact: round(part.reduce((s, a) => s + impactLoad(a), 0), 1),
      runKm: round(part.filter(a => a.type === 'running').reduce((s, a) => s + (Number(a.distanceM) || 0), 0) / 1000, 1), bySport,
      intensity: zt ? { ...zones, easyPct: Math.round(zones.easy / zt * 100), moderatePct: Math.round(zones.moderate / zt * 100), hardPct: Math.round(zones.hard / zt * 100) } : null,
      lowerBodySets: lower };
  });
  // 急慢性負荷比：今天往回 7 天 ÷（往回 28 天 ÷ 4）
  const sumSince = (days, f) => all.filter(a => a.date > ymd(addDays(parseYmd(today), -days))).reduce((s, a) => s + f(a), 0);
  const ratio = f => { const acute = sumSince(7, f), chronic = sumSince(28, f) / 4; return { acute: round(acute, 1), chronicWeekly: round(chronic, 1), ratio: chronic > 0 ? round(acute / chronic, 2) : null }; };
  const flag = r => (r == null ? null : r > 1.5 ? 'high' : r > 1.3 ? 'elevated' : r < 0.8 ? 'low' : 'ok');
  const sys = ratio(a => loadBy.get(a.id).load), imp = ratio(impactLoad);
  const runs = all.filter(a => a.type === 'running');
  const eff = efficiencyOf(all.filter(a => a.date >= start && isRoadRun(a)), prof, weeksList);
  return {
    schema: INSIGHTS_SCHEMA, today, weeks: n, profile: prof,
    method: {
      systemic: '活動的 trainingLoad；沒有的話用心率算 Banister TRIMP；再沒有的話用「多累 × 分鐘 ÷ 4」',
      impact: '跑步每公里 1、健行 0.5、走路 0.3，加上每下降 100 公尺 1；單車、游泳、划船、重訓不算',
      intensity: '每一圈（沒有就整次）的平均心率：低於 LT1 輕鬆、LT1 到閾值心率中等、閾值以上高強度',
      efficiency: `只用路跑；把每一圈（或整次）換算成心率 ${prof.refHr} 時的配速，心率每差 1 下差 ${round(eff.slopeSecPerBpm, 2)} 秒；有天氣的另外給熱修正後的`,
    },
    weeksOut,
    acwr: { systemic: { ...sys, flag: flag(sys.ratio) }, impact: { ...imp, flag: flag(imp.ratio) } },
    efficiency: eff,
    vdot: vdotLadder(runs.filter(a => a.date >= ymd(addDays(parseYmd(today), -182)) && isRaceEffort(a, prof))),
    interactions: interactionsOf(eff.runs, all, logs, prof),
    tanda: tandaOf(runs, today),
  };
}

/* ---------- 寫成文字 ---------- */
const mmss = s => (s == null ? '—' : `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`);
const hms = s => (s >= 3600 ? `${Math.floor(s / 3600)}:${String(Math.floor(s % 3600 / 60)).padStart(2, '0')}:${String(Math.round(s % 60)).padStart(2, '0')}` : mmss(s));
const FLAG = { high: '偏高（>1.5，受傷風險上升）', elevated: '稍高（>1.3）', low: '偏低（<0.8，量掉下來了）', ok: '正常' };
/** insightsOf 的結果寫成給人看的文字 */
export function insightsText(r) {
  const p = r.profile, L = [];
  L.push(`成效分析（最近 ${r.weeks} 週，到 ${r.today}）`);
  L.push(`個人數字：最大心率 ${p.hrMax ?? '—'}、閾值心率 ${p.lthr ?? '—'}、LT1 ${p.lt1Hr ?? '—'}、安靜心率 ${p.hrRest ?? '—'}、參考心率 ${p.refHr}` + (p.estimated.length ? `（估的：${p.estimated.join('、')}；用 home-gym profile set 設定會更準）` : ''));
  L.push('', '每週（全身負荷／衝擊負荷／跑量／強度 輕鬆-中等-高／下肢重訓組數）');
  for (const w of r.weeksOut) {
    const z = w.intensity ? `${w.intensity.easyPct}-${w.intensity.moderatePct}-${w.intensity.hardPct}%` : '—';
    const sports = Object.entries(w.bySport).map(([t, s]) => `${TYPE_NAMES[t]}${s.count}`).join(' ');
    L.push(`- ${w.weekOf}：${w.systemic}／${w.impact}／${w.runKm} 公里／${z}／${w.lowerBodySets} 組　${sports}`);
  }
  const a = r.acwr;
  L.push('', `急慢性負荷比：全身 ${a.systemic.ratio ?? '—'}（${FLAG[a.systemic.flag] || '資料不夠'}）、衝擊 ${a.impact.ratio ?? '—'}（${FLAG[a.impact.flag] || '資料不夠'}）`);
  const e = r.efficiency;
  L.push('', `有氧效率（路跑、心率 ${e.refHr} 時的配速；熱修正後的優先${e.sensors === 'strap-only' ? '；只用胸帶量的' : ''}）：中位數 ${mmss(e.center)}／公里，雜訊約 ±${e.noiseSec ?? '—'} 秒`);
  if (e.trend) L.push(`- 最近 4 週 ${mmss(e.trend.recentMedian)} vs 前 4 週 ${mmss(e.trend.previousMedian)}：${e.trend.diffSec > 0 ? '慢' : '快'} ${Math.abs(e.trend.diffSec)} 秒${e.trend.beyondNoise ? '（超過雜訊）' : '（在雜訊之內，還看不出變化）'}`);
  if (r.vdot.length) {
    L.push('', 'VDOT 階梯（最近半年，各距離最好的一次）');
    for (const v of r.vdot) L.push(`- ${v.label}：VDOT ${v.vdot}（${hms(v.timeSec)}，${v.date}${v.weather ? `，${v.weather.tempC}°C` : ''}）${v.gapFromPrevious != null ? `　比上一個距離低 ${v.gapFromPrevious}` : ''}`);
  }
  L.push('', '不同運動之間（同心率下的配速，正的 = 之後比較慢）');
  if (!r.interactions.factors.length) L.push(`- ${r.interactions.note}`);
  for (const f of r.interactions.factors) L.push(`- ${f.label}：${f.diffSec != null ? `${f.diffSec > 0 ? '+' : ''}${f.diffSec} 秒` : '—'}（有 ${f.exposed} 次、沒有 ${f.notExposed} 次${f.confidence === 'too-few' ? '，次數太少' : '，探索性'}）`);
  if (r.tanda) L.push('', `Tanda：最近 8 週週均 ${r.tanda.weeklyKm} 公里、平均配速 ${mmss(r.tanda.avgPaceSecPerKm)} → 全馬配速 ${mmss(r.tanda.marathonPaceSecPerKm)}（約 ${hms(r.tanda.marathonSec)}）`);
  return L.join('\n');
}

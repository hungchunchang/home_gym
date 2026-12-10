// 課表以外的運動（跑步、單車、游泳、划船、走路…）的紀錄：長什麼樣子、怎麼從 Garmin 的紀錄轉過來、怎麼檢查、怎麼整理給人看。
//
// 一筆紀錄（activity/v1）主要記「這一次運動的總結」；可以多帶每一圈的數字（laps）、天氣、心率從哪裡量的，不記路線和每一秒的數字。
// 每一種運動都有的欄位：
//   id          garmin-<Garmin 的活動代號>（同一筆再上傳一次會蓋掉舊的，不會變兩筆）；別的來源有代號的是 <來源>-<代號>；都沒有的是 act_ 開頭的隨機代號
//   date        哪一天開始的（當地日期，YYYY-MM-DD）
//   startedAt   幾點開始（當地時間，YYYY-MM-DDTHH:MM:SS；可以沒有）
//   type        ACTIVITY_TABLE.types 裡的其中一種
//   sport       來源自己的分類（例如 Garmin 的 trail_running、lap_swimming、indoor_cycling；可以沒有）
//   title       名稱
//   durationSec 花了幾秒（一定要有，大於 0）
//   note（筆記）、source（哪裡來的：garmin、strava、apple、manual…）、sourceId、addedAt（什麼時候加進來的）
//   logId       這一次重訓每一組的資料記在哪一筆訓練紀錄（Garmin 的重訓帶著 exerciseSets 匯入的時候才有；見 garmin-sets.mjs）
//   laps        每一圈（可以沒有）：[{ durationSec, distanceM?, avgHr?, maxHr?, avgCadence?, elevGainM?, elevLossM?, avgPowerW?, intensity? }]，
//               Garmin 的 lapDTOs（活動的 splits）原樣給也收；最多 LAP_MAX 圈。分析（insights.mjs）用它挑「穩定的那幾圈」
//   weather     那時候的天氣（可以沒有）：{ tempC, dewC?, humidity?, windMs?, station?, source? }，例如氣象站的逐時實測
//   hrSource    心率從哪裡量的（可以沒有）：strap（胸帶）、wrist（手腕光學）、arm（手臂光學）、other
//   加上 ACTIVITY_TABLE.common 的數字（心率、熱量、多累…）
// 每一種運動自己才有的數字（距離、步頻、泳池長度…）寫在 ACTIVITY_TABLE.types[種類].fields；不是那一種運動的欄位不存。
// 配速、時速這種「算得出來」的數字不存，要給人看的時候才算（ACTIVITY_TABLE.types[種類].derived）。
// 沒有的欄位就不寫。
//
// 收三種寫法（自己認）：
//   1. Garmin Connect 的活動（活動清單裡的每一筆，或單一活動的詳細資料）
//   2. 底線寫法的一列（activity_id、start_local、distance_m、duration_s…：從 Garmin 抓下來存在自己資料庫的那種）
//   3. 上面這個 activity/v1
// 這個檔案不連網路、不存檔、不用 Node 專有的東西（連接器也用它）。
import { ymd, parseYmd, isYmd, addDays, mondayOf } from './read.mjs';

export const ACTIVITY_SCHEMA = 'activity/v1';

/* ---------- 那一張表：每一種運動有哪些數字 ----------
   每個欄位：label 中文名字、unit 單位、min／max 範圍、digits 小數幾位、en 給 AI 看的英文說明。
   檢查、從 Garmin 轉過來、連接器的工具說明、印成文字，都是照這一張表；網頁要用的時候整張抄過去。 */
const num = (label, unit, min, max, digits, en) => ({ label, unit, min, max, digits, en });
const DIST = num('距離', '公尺', 0, 2000000, 0, 'Distance in metres (5 km = 5000).');
const GAIN = num('爬升', '公尺', 0, 30000, 0, 'Total ascent in metres.');
const LOSS = num('下降', '公尺', 0, 30000, 0, 'Total descent in metres.');
const STEP_CADENCE = num('平均步頻', '步／分', 0, 400, 0, 'Average cadence in steps per minute.');
const STEPS = num('步數', '步', 0, 1000000, 0, 'Number of steps.');
const POWER = num('平均功率', '瓦', 0, 3000, 0, 'Average power in watts.');
const STROKE_RATE = num('平均划頻', '下／分', 0, 200, 0, 'Average stroke rate in strokes per minute.');
const ON_FOOT = { distanceM: DIST, elevGainM: GAIN, elevLossM: LOSS, avgCadence: STEP_CADENCE, steps: STEPS };
const PACE_KM = { key: 'paceSecPerKm', kind: 'pace', perM: 1000, label: '配速', unit: '／公里', en: 'pace in seconds per kilometre' };
export const ACTIVITY_TABLE = {
  common: {
    movingSec: num('實際在動的時間', '秒', 0, 864000, 0, 'Moving time in seconds, when it differs from the total time.'),
    avgHr: num('平均心率', '下／分', 20, 260, 0, 'Average heart rate in beats per minute.'),
    maxHr: num('最高心率', '下／分', 20, 260, 0, 'Highest heart rate in beats per minute.'),
    calories: num('熱量', '大卡', 0, 50000, 0, 'Energy burned in kilocalories.'),
    aerobicTE: num('有氧訓練效果', '0–5', 0, 5, 1, 'Aerobic training effect, 0 to 5.'),
    anaerobicTE: num('無氧訓練效果', '0–5', 0, 5, 1, 'Anaerobic training effect, 0 to 5.'),
    trainingLoad: num('訓練負荷', '', 0, 10000, 0, 'Training load of the activity.'),
    rpe: num('多累', '1–10', 1, 10, 0, 'How hard it felt, from 1 (very easy) to 10 (all out).'),
    feel: num('感覺', '1–5', 1, 5, 0, 'How the person felt, from 1 (very weak) to 5 (very strong).'),
  },
  types: {
    running: { label: '跑步', fields: ON_FOOT, derived: PACE_KM },
    cycling: { label: '單車', fields: { distanceM: DIST, elevGainM: GAIN, elevLossM: LOSS, avgCadence: num('平均迴轉數', '轉／分', 0, 300, 0, 'Average cadence in revolutions per minute.'), avgPowerW: POWER },
      derived: { key: 'speedKmh', kind: 'speed', label: '時速', unit: '公里／小時', en: 'average speed in km/h' } },
    swimming: { label: '游泳', fields: { distanceM: DIST, poolLengthM: num('泳池長度', '公尺', 5, 200, 2, 'Length of the pool in metres.'), lengths: num('趟數', '趟', 0, 10000, 0, 'Number of pool lengths swum.'),
      strokes: num('划水次數', '下', 0, 200000, 0, 'Total number of strokes.'), avgStrokeRate: STROKE_RATE, avgSwolf: num('平均 SWOLF', '', 0, 500, 0, 'Average SWOLF score.') },
      derived: { key: 'paceSecPer100m', kind: 'pace', perM: 100, label: '配速', unit: '／100 公尺', en: 'pace in seconds per 100 metres' } },
    rowing: { label: '划船', fields: { distanceM: DIST, strokes: num('划槳次數', '下', 0, 200000, 0, 'Total number of strokes.'), avgStrokeRate: STROKE_RATE, avgPowerW: POWER },
      derived: { key: 'paceSecPer500m', kind: 'pace', perM: 500, label: '配速', unit: '／500 公尺', en: 'pace in seconds per 500 metres' } },
    walking: { label: '走路', fields: ON_FOOT, derived: PACE_KM },
    hiking: { label: '健行', fields: ON_FOOT, derived: PACE_KM },
    strength: { label: '重訓', fields: {} },
    cardio: { label: '有氧', fields: { distanceM: DIST } },
    yoga: { label: '瑜伽', fields: {} },
    other: { label: '其他', fields: { distanceM: DIST } },
  },
};
export const ACTIVITY_TYPES = Object.keys(ACTIVITY_TABLE.types);
export const TYPE_NAMES = Object.fromEntries(ACTIVITY_TYPES.map(t => [t, ACTIVITY_TABLE.types[t].label]));
/** 這一種運動可以有的數字欄位：{ 欄位: { label, unit, min, max, digits, en } }（大家都有的排前面） */
export const fieldsOf = type => ({ ...ACTIVITY_TABLE.common, ...((ACTIVITY_TABLE.types[type] || {}).fields || {}) });
/** 每個數字欄位是哪幾種運動的（給工具說明用）：[{ name, en, types: 哪幾種（大家都有的是 null） }] */
export function fieldDocs() {
  const out = Object.entries(ACTIVITY_TABLE.common).map(([name, f]) => ({ name, en: f.en, types: null })), seen = new Map();
  for (const t of ACTIVITY_TYPES) for (const [name, f] of Object.entries(ACTIVITY_TABLE.types[t].fields)) {
    const hit = seen.get(name) || { name, en: [], types: [] };
    if (!hit.en.includes(f.en)) hit.en.push(f.en);
    hit.types.push(t); seen.set(name, hit);
  }
  return [...out, ...[...seen.values()].map(x => ({ name: x.name, en: x.en.join(' For cycling: '), types: x.types }))];
}
const EXTRA_FIELDS = [...new Set(ACTIVITY_TYPES.flatMap(t => Object.keys(ACTIVITY_TABLE.types[t].fields)))];
const NUMBER_FIELDS = [...Object.keys(ACTIVITY_TABLE.common), ...EXTRA_FIELDS];
export const MAX_ACTIVITIES = 2000;   // 一次最多收幾筆
const WD = ['日', '一', '二', '三', '四', '五', '六'];

const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const str = v => (v == null ? '' : String(v)).trim();
const has = v => v != null && v !== '';

/* ---------- 種類 ---------- */
/** Garmin 的分類（typeKey）是我們的哪一種 */
export function garminType(key) {
  const k = str(key).toLowerCase();
  if (!k) return 'other';
  if (/swim/.test(k)) return 'swimming';
  if (/run/.test(k)) return 'running';
  if (/cycl|bik|ride|bmx/.test(k)) return 'cycling';
  if (/^(indoor_)?rowing(_v2)?$/.test(k)) return 'rowing';
  if (/walk/.test(k)) return 'walking';
  if (/hik|mountaineering/.test(k)) return 'hiking';
  if (/strength/.test(k)) return 'strength';
  if (/yoga|pilates/.test(k)) return 'yoga';
  if (/cardio|hiit|elliptical|stair|floor_climb|fitness_equipment|jump_rope|aerobic|boxing|dance|ski_erg/.test(k)) return 'cardio';
  return 'other';
}
const NAME_TO_TYPE = new Map(Object.entries(TYPE_NAMES).map(([k, v]) => [v, k]));
for (const [zh, k] of [['腳踏車', 'cycling'], ['自行車', 'cycling'], ['騎車', 'cycling'], ['慢跑', 'running'], ['健走', 'walking'], ['散步', 'walking'], ['登山', 'hiking'], ['爬山', 'hiking'], ['重量訓練', 'strength'], ['瑜珈', 'yoga'], ['划船機', 'rowing']]) NAME_TO_TYPE.set(zh, k);
/** 一個字是哪一種運動：我們的十種、中文的說法，或 Garmin 的分類。認不出來回 null */
export function typeOf(word) {
  const t = str(word), k = t.toLowerCase();
  if (!t) return null;
  if (ACTIVITY_TYPES.includes(k)) return k;
  if (NAME_TO_TYPE.has(t)) return NAME_TO_TYPE.get(t);
  const g = garminType(k);
  return g === 'other' ? null : g;
}

/* ---------- 讀進來 ---------- */
/**
 * 一段文字裡的活動資料：一個 JSON 物件、一個陣列，或一行一個物件。可以包在 ```json 區塊裡。
 * 讀不懂的話丟 Error（訊息是給人看的）。
 */
export function activitiesFromText(text) {
  let t = String(text == null ? '' : text).replace(/^﻿/, '').trim();
  if (!t) throw new Error('內容是空的。');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  try { return JSON.parse(t); } catch (e1) {
    const lines = t.split(/\r?\n/).map(l => l.trim()).filter(Boolean);
    if (lines.length > 1 && lines.every(l => l.startsWith('{'))) {
      try { return lines.map(l => JSON.parse(l.replace(/,$/, ''))); } catch (e2) { /* 不是一行一個物件：往下 */ }
    }
    const a = t.search(/[[{]/), b = Math.max(t.lastIndexOf(']'), t.lastIndexOf('}'));
    if (a === -1 || b <= a) throw new Error('找不到 JSON 內容（應該是一個物件或一個陣列）。');
    try { return JSON.parse(t.slice(a, b + 1)); } catch (e3) { throw new Error('JSON 語法有錯：' + e1.message); }
  }
}
/** 給進來的東西攤成一筆一筆：陣列、{ activities: [...] }、或單獨一筆 */
function listOf(input) {
  if (Array.isArray(input)) return input;
  if (isObj(input) && Array.isArray(input.activities)) return input.activities;
  if (isObj(input)) return [input];
  return null;
}
/** 這一筆是哪一種寫法 */
function kindOf(raw) {
  if (has(raw.activityId) && (raw.activityType != null || raw.activityTypeDTO != null || raw.summaryDTO != null || raw.startTimeLocal != null || raw.activityName != null)) return 'garmin';
  if (has(raw.activity_id) || has(raw.duration_s) || has(raw.start_local) || has(raw.distance_m)) return 'row';
  return 'v1';
}
const first = (...vals) => vals.find(has);

/** Garmin Connect 的一筆活動（清單裡的，或單一活動的詳細資料）→ 還沒檢查的 activity/v1（每一種運動的欄位都先填，不是那一種的後面會拿掉） */
function fromGarmin(g) {
  const s = isObj(g.summaryDTO) ? g.summaryDTO : {};
  const key = str((isObj(g.activityType) && g.activityType.typeKey) || (isObj(g.activityTypeDTO) && g.activityTypeDTO.typeKey));
  const type = garminType(key), rpe = first(g.directWorkoutRpe, s.directWorkoutRpe), feel = first(g.directWorkoutFeel, s.directWorkoutFeel);
  const strokeRate = first(g.averageSwimCadenceInStrokesPerMinute, s.averageSwimCadence, g.avgStrokeCadence, s.avgStrokeCadence, g.averageStrokeCadence, s.averageStrokeCadence);
  return {
    source: 'garmin', sourceId: str(g.activityId), type, sport: key, title: str(g.activityName),
    startedAt: first(g.startTimeLocal, s.startTimeLocal),
    durationSec: first(g.duration, s.duration, g.elapsedDuration, s.elapsedDuration, g.movingDuration, s.movingDuration),
    movingSec: first(g.movingDuration, s.movingDuration), distanceM: first(g.distance, s.distance),
    avgHr: first(g.averageHR, s.averageHR), maxHr: first(g.maxHR, s.maxHR), calories: first(g.calories, s.calories),
    elevGainM: first(g.elevationGain, s.elevationGain), elevLossM: first(g.elevationLoss, s.elevationLoss),
    avgCadence: type === 'cycling' ? first(g.averageBikingCadenceInRevPerMinute, s.averageBikeCadence) : first(g.averageRunningCadenceInStepsPerMinute, s.averageRunCadence),
    steps: first(g.steps, s.steps), avgPowerW: first(g.avgPower, s.averagePower),
    poolLengthM: poolMetres(first(g.poolLength, s.poolLength), g.unitOfPoolLength || s.unitOfPoolLength),
    lengths: first(g.activeLengths, s.numberOfActiveLengths, g.numberOfActiveLengths, g.lengths), strokes: first(g.strokes, s.totalNumberOfStrokes, g.totalNumberOfStrokes),
    avgStrokeRate: strokeRate, avgSwolf: first(g.averageSwolf, s.averageSwolf, g.avgSwolf),
    aerobicTE: first(g.aerobicTrainingEffect, s.trainingEffect), anaerobicTE: first(g.anaerobicTrainingEffect, s.anaerobicTrainingEffect),
    trainingLoad: first(g.activityTrainingLoad, s.activityTrainingLoad),
    rpe: garminRpe(rpe), feel: garminFeel(feel),
  };
}
/* Garmin 的泳池長度是公分，旁邊的 unitOfPoolLength.factor 是「幾個才是一公尺」（公尺是 100）；沒有那個數字的話，大於 200 的當作公分 */
function poolMetres(v, unit) {
  const n = Number(v), f = isObj(unit) ? Number(unit.factor) : NaN;
  if (!has(v) || !Number.isFinite(n) || n <= 0) return undefined;
  return Number.isFinite(f) && f > 0 ? n / f : n > 200 ? n / 100 : n;
}
/* Garmin 的「多累」存 0–100（10 的倍數）、「感覺」存 0／25／50／75／100 */
const garminRpe = v => { const n = Number(v); return has(v) && Number.isFinite(n) && n > 0 ? Math.min(10, Math.max(1, Math.round(n / 10))) : undefined; };
const garminFeel = v => { const n = Number(v); return has(v) && Number.isFinite(n) && n >= 0 ? Math.min(5, Math.max(1, Math.round(n / 25) + 1)) : undefined; };
/** 底線寫法的一列 → 還沒檢查的 activity/v1 */
function fromRow(r) {
  const key = str(r.type);
  return {
    source: str(r.source) || 'garmin', sourceId: str(r.activity_id), type: garminType(key), sport: key, title: str(first(r.name, r.title)),
    date: r.date, startedAt: r.start_local, durationSec: r.duration_s, movingSec: r.moving_s, distanceM: r.distance_m,
    avgHr: r.avg_hr, maxHr: r.max_hr, calories: r.calories, elevGainM: r.elev_gain, elevLossM: r.elev_loss, avgCadence: r.avg_cadence, steps: r.steps, avgPowerW: r.avg_power,
    poolLengthM: r.pool_length_m, lengths: r.lengths, strokes: r.strokes, avgStrokeRate: r.avg_stroke_rate, avgSwolf: r.avg_swolf,
    aerobicTE: r.aerobic_te, anaerobicTE: r.anaerobic_te, trainingLoad: r.training_load, rpe: garminRpe(r.rpe), feel: garminFeel(r.feel), note: r.note,
  };
}

/* ---------- 每一圈、天氣、心率從哪裡量的（都可以沒有） ---------- */
export const LAP_MAX = 300;   // 一筆活動最多存幾圈
export const LAP_INTENSITIES = ['active', 'rest', 'warmup', 'cooldown', 'interval', 'recovery'];
export const HR_SOURCES = ['strap', 'wrist', 'arm', 'other'];
const HR_SOURCE_NAMES = { strap: '胸帶', wrist: '手腕', arm: '手臂', other: '其他' };
/** 一圈可以有的數字（跟活動一樣的範圍） */
const LAP_FIELDS = {
  durationSec: num('時間', '秒', 0, 864000, 0, 'Duration of the lap in seconds.'),
  distanceM: DIST, avgHr: ACTIVITY_TABLE.common.avgHr, maxHr: ACTIVITY_TABLE.common.maxHr,
  avgCadence: num('平均步頻／迴轉數', '／分', 0, 400, 0, 'Average cadence (steps or revolutions per minute).'),
  elevGainM: GAIN, elevLossM: LOSS, avgPowerW: POWER,
};
export const WEATHER_FIELDS = {
  tempC: num('氣溫', '°C', -50, 60, 1, 'Air temperature in °C.'),
  dewC: num('露點', '°C', -60, 40, 1, 'Dew point in °C.'),
  humidity: num('相對濕度', '%', 0, 100, 0, 'Relative humidity in percent.'),
  windMs: num('風速', '公尺／秒', 0, 80, 1, 'Wind speed in metres per second.'),
};
/** Garmin 的一圈（lapDTOs 裡的一個）→ 我們的一圈（還沒檢查） */
const lapFromGarmin = l => ({
  durationSec: first(l.duration, l.elapsedDuration, l.movingDuration), distanceM: l.distance, avgHr: l.averageHR, maxHr: l.maxHR,
  avgCadence: first(l.averageRunCadence, l.averageBikeCadence, l.averageRunningCadenceInStepsPerMinute), elevGainM: l.elevationGain, elevLossM: l.elevationLoss,
  avgPowerW: l.averagePower, intensity: str(l.intensityType).toLowerCase() || undefined,
});
/** 給進來的那一筆身上的每一圈：laps（我們的寫法），或 Garmin 的 lapDTOs（也可以是 { lapDTOs: [...] }） */
function rawLaps(raw) {
  if (Array.isArray(raw.laps)) return { list: raw.laps, garmin: false };
  const g = Array.isArray(raw.lapDTOs) ? raw.lapDTOs : isObj(raw.lapDTOs) && Array.isArray(raw.lapDTOs.lapDTOs) ? raw.lapDTOs.lapDTOs : isObj(raw.splits) && Array.isArray(raw.splits.lapDTOs) ? raw.splits.lapDTOs : null;
  return g ? { list: g, garmin: true } : raw.laps == null ? null : { bad: true };
}
/**
 * 每一圈、天氣、心率從哪裡量的：檢查好放進 rec。strict（自己寫的 activity/v1）寫錯要說，從 Garmin 轉過來的怪怪的值就不留。
 * problems 收「寫錯了」的話（加進 errors），回傳 rec。
 */
function extrasInto(rec, raw, strict, problems) {
  const got = rawLaps(raw);
  if (got && got.bad) problems.push('laps 要是每一圈一個物件的陣列。');
  else if (got) {
    if (got.list.length > LAP_MAX) problems.push(`laps 最多 ${LAP_MAX} 圈（收到 ${got.list.length} 圈）。`);
    else {
      const laps = [];
      got.list.forEach((l0, i) => {
        if (!isObj(l0)) { if (strict) problems.push(`laps 第 ${i + 1} 圈不是一個物件。`); return; }
        const l = got.garmin ? lapFromGarmin(l0) : l0, lap = {};
        for (const [f, spec] of Object.entries(LAP_FIELDS)) {
          if (!has(l[f])) continue;
          const v = typeof l[f] === 'boolean' ? NaN : Number(l[f]);
          if (Number.isFinite(v) && v >= spec.min && v <= spec.max) { if (v !== 0) lap[f] = round(v, spec.digits); }
          else if (strict) problems.push(`laps 第 ${i + 1} 圈的 ${f} 要是 ${spec.min} 到 ${spec.max} 的數字（收到的是 ${JSON.stringify(l[f])}）。`);
        }
        const it = str(l.intensity).toLowerCase();
        if (it && LAP_INTENSITIES.includes(it)) lap.intensity = it;
        else if (it && strict) problems.push(`laps 第 ${i + 1} 圈的 intensity 要是 ${LAP_INTENSITIES.join('、')} 其中一個。`);
        if (!lap.durationSec) { if (strict) problems.push(`laps 第 ${i + 1} 圈沒有 durationSec（這一圈幾秒）。`); return; }
        laps.push(Object.fromEntries(Object.keys(LAP_FIELDS).concat('intensity').filter(k => has(lap[k])).map(k => [k, lap[k]])));
      });
      if (laps.length) rec.laps = laps;
    }
  }
  if (raw.weather != null) {
    if (!isObj(raw.weather)) problems.push('weather 要是一個物件（例如 { "tempC": 24.6, "dewC": 21.2 }）。');
    else {
      const w = {};
      for (const [f, spec] of Object.entries(WEATHER_FIELDS)) {
        if (!has(raw.weather[f])) continue;
        const v = typeof raw.weather[f] === 'boolean' ? NaN : Number(raw.weather[f]);
        if (Number.isFinite(v) && v >= spec.min && v <= spec.max) w[f] = round(v, spec.digits);
        else if (strict) problems.push(`weather.${f} 要是 ${spec.min} 到 ${spec.max} 的數字（收到的是 ${JSON.stringify(raw.weather[f])}）。`);
      }
      for (const f of ['station', 'source']) { const t = [...str(raw.weather[f])].slice(0, 40).join(''); if (t) w[f] = t; }
      if (has(w.tempC)) rec.weather = w;
      else if (Object.keys(w).length && strict) problems.push('weather 至少要有 tempC（氣溫）。');
    }
  }
  const hs = str(raw.hrSource).toLowerCase();
  if (hs && HR_SOURCES.includes(hs)) rec.hrSource = hs;
  else if (hs && strict) problems.push(`hrSource 要是 ${HR_SOURCES.join('、')} 其中一個（收到的是 ${JSON.stringify(raw.hrSource)}）。`);
  return rec;
}

/* ---------- 檢查 ---------- */
const round = (n, d) => { const m = 10 ** d; return Math.round(n * m) / m; };
/** 當地時間：收 YYYY-MM-DD HH:MM[:SS]、中間是 T 的、後面帶小數秒的；回 YYYY-MM-DDTHH:MM:SS，不是這種寫法回 null */
function localTime(v) {
  const m = str(v).match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?(?:\.\d+)?$/);
  if (!m || !isYmd(m[1]) || Number(m[2]) > 23 || Number(m[3]) > 59 || Number(m[4] || 0) > 59) return null;
  return `${m[1]}T${m[2]}:${m[3]}:${m[4] || '00'}`;
}
const cleanId = v => str(v).replace(/[^A-Za-z0-9_.-]/g, '-').slice(0, 48);

/**
 * 檢查給進來的活動，整理成要存的樣子。
 *   input  一筆、一個陣列，或 { activities: [...] }；三種寫法可以混在一起
 *   today  今天（YYYY-MM-DD）：沒寫日期的當作今天；還沒到的日子不收
 * 回傳 { errors: [給人看的問題，一條一條], warnings: [提醒：照樣會存，但有東西沒收], activities: [整理好的紀錄（還沒有 id 和 addedAt）], kinds: { garmin, row, v1 各幾筆 },
 *        exerciseSets: [跟 activities 一一對應：那一筆帶著的 Garmin 每一組的資料（exerciseSets 的回覆或陣列），沒有的是 null] }
 * 有任何一筆有問題（errors），就整批都不該存。
 * 自己寫的（activity/v1）裡不是那一種運動的數字（例如游泳寫了步頻）不存，列在 warnings；從 Garmin 轉過來的直接不留，不另外說。
 */
export function validateActivities(input, { today = ymd() } = {}) {
  const errors = [], warnings = [], activities = [], kinds = { garmin: 0, row: 0, v1: 0 }, exerciseSets = [];
  const list = listOf(input);
  if (!list) return { errors: ['請給活動資料：一筆活動、一個陣列，或 { "activities": [...] }。'], warnings, activities, kinds, exerciseSets };
  if (!list.length) return { errors: ['裡面一筆活動都沒有。'], warnings, activities, kinds, exerciseSets };
  if (list.length > MAX_ACTIVITIES) return { errors: [`一次最多 ${MAX_ACTIVITIES} 筆（收到 ${list.length} 筆），請分幾次上傳。`], warnings, activities, kinds, exerciseSets };
  list.forEach((raw, i) => {
    const n = errors.length;
    const where = () => `第 ${i + 1} 筆${label ? `（${label}）` : ''}`;
    let label = '';
    if (!isObj(raw)) { errors.push(`第 ${i + 1} 筆不是一筆活動（要是 { } 包起來的物件）。`); return; }
    const kind = kindOf(raw), strict = kind === 'v1';
    kinds[kind]++;
    const a = kind === 'garmin' ? fromGarmin(raw) : kind === 'row' ? fromRow(raw) : { ...raw, startedAt: first(raw.startedAt, raw.start) };
    const rec = {};
    // 什麼時候
    let startedAt = null;
    if (has(a.startedAt)) {
      startedAt = localTime(a.startedAt);
      if (!startedAt && isYmd(str(a.startedAt)) && !has(a.date)) a.date = str(a.startedAt);
      else if (!startedAt) errors.push(`${where()}：${strict ? 'startedAt ' : '開始時間'}要寫成當地時間 YYYY-MM-DDTHH:MM:SS，不帶時區（收到的是 ${JSON.stringify(a.startedAt)}）。`);
    }
    let date = has(a.date) ? str(a.date) : startedAt ? startedAt.slice(0, 10) : strict ? today : '';
    if (!date) errors.push(`${where()}：不知道是哪一天的（沒有日期，也沒有開始時間）。`);
    else if (!isYmd(date)) { errors.push(`${where()}：date 要寫成 YYYY-MM-DD（收到的是 ${JSON.stringify(a.date)}）。`); date = ''; }
    else if (startedAt && startedAt.slice(0, 10) !== date) errors.push(`${where()}：date（${date}）和 startedAt（${startedAt}）不是同一天。`);
    else if (date > today) errors.push(`${where()}：${date} 還沒到，還沒做的運動不能記。`);
    // 哪一種
    let type = null;
    if (strict) {
      type = typeOf(a.type);
      if (!has(a.type)) errors.push(`${where()}：沒有寫 type（${ACTIVITY_TYPES.join('、')} 其中一個）。`);
      else if (!type) errors.push(`${where()}：type 要是 ${ACTIVITY_TYPES.join('、')} 其中一個（收到的是 ${JSON.stringify(a.type)}）。`);
    } else type = a.type;
    const sport = str(a.sport).toLowerCase().replace(/[^a-z0-9_-]/g, '_').slice(0, 40) || (strict && type && str(a.type).toLowerCase() !== type && /^[a-z0-9_-]{1,40}$/.test(str(a.type).toLowerCase()) ? str(a.type).toLowerCase() : '');
    const title = [...str(a.title)].slice(0, 80).join('') || (type ? TYPE_NAMES[type] : '');
    label = [date, title].filter(Boolean).join(' ');
    // 多久
    const dur = typeof a.durationSec === 'boolean' ? NaN : Number(a.durationSec);
    if (!has(a.durationSec)) errors.push(`${where()}：沒有寫花了多久（${strict ? 'durationSec，' : ''}秒數）。`);
    else if (!Number.isFinite(dur) || dur <= 0 || dur > 864000) errors.push(`${where()}：${strict ? 'durationSec ' : '花了多久'}要是大於 0 的秒數（收到的是 ${JSON.stringify(a.durationSec)}）。`);
    Object.assign(rec, { date, ...(startedAt ? { startedAt } : {}), type, ...(sport && sport !== type ? { sport } : {}), title, durationSec: Math.max(1, Math.round(dur)) });
    // 數字：只收這一種運動有的那幾欄。自己寫的（activity/v1）寫錯要說；從 Garmin 轉過來的，怪怪的值、沒有量到的 0 就不留
    const spec = fieldsOf(type);
    for (const f of NUMBER_FIELDS) {
      if (!has(a[f])) continue;
      if (!spec[f]) { if (strict && type) warnings.push(`${where()}：${TYPE_NAMES[type]}的紀錄沒有 ${f} 這一欄，這個數字沒有存。`); continue; }
      const { min, max, digits, label: name, unit } = spec[f];
      const v = typeof a[f] === 'boolean' ? NaN : Number(a[f]);
      if (Number.isFinite(v) && v >= min && v <= max) { if (v !== 0) rec[f] = round(v, digits); continue; }   // 0 是「沒有量到」，不留
      if (strict) errors.push(`${where()}：${f}（${name}${unit && !/–/.test(unit) ? `，${unit}` : ''}）要是 ${min} 到 ${max} 的數字（收到的是 ${JSON.stringify(a[f])}）。`);
    }
    const note = str(a.note);
    if (note.length > 2000) errors.push(`${where()}：note 太長了（最多 2000 個字）。`);
    else if (note) rec.note = note;
    // 哪裡來的
    const source = str(a.source).toLowerCase() || 'manual';
    if (!/^[a-z][a-z0-9_-]{0,19}$/.test(source)) errors.push(`${where()}：source 要是一個簡短的英文小寫字（例如 garmin、manual）。`);
    else rec.source = source;
    const sourceId = cleanId(a.sourceId);
    if (sourceId) rec.sourceId = sourceId;
    if (kind === 'garmin' && !sourceId) errors.push(`${where()}：沒有 Garmin 的活動代號（activityId）。`);
    if (strict && has(raw.id) && /^[A-Za-z0-9_-]{1,64}$/.test(str(raw.id))) rec.id = str(raw.id);
    // 每一圈、天氣、心率從哪裡量的（都可以沒有）
    const extra = [];
    extrasInto(rec, raw, strict, extra);
    for (const m of extra) errors.push(`${where()}：${m}`);
    // Garmin 每一組的資料（重訓）：陣列，或 { exerciseSets: [...] }
    const sets = raw.exerciseSets;
    if (sets != null && !Array.isArray(sets) && !(isObj(sets) && Array.isArray(sets.exerciseSets))) errors.push(`${where()}：exerciseSets 要是 Garmin 給的每一組的資料（一個陣列，或 { "exerciseSets": [...] }）。`);
    if (errors.length === n) { activities.push(rec); exerciseSets.push(sets == null ? null : sets); }
  });
  return { errors, warnings, activities, kinds, exerciseSets };
}

/* ---------- 認出同一筆、要存的整筆資料 ---------- */
/** 有來源代號的，同一個代號就是同一筆；沒有的（自己講的），同一天、同一種、同時間、一樣久、一樣遠就當作同一筆 */
export const activityKey = a => (a.sourceId ? `${a.source}:${a.sourceId}` : `~${a.date}|${a.type}|${a.startedAt || ''}|${a.durationSec}|${a.distanceM || 0}`);
const FIELDS = ['id', 'date', 'startedAt', 'type', 'sport', 'title', 'durationSec', ...EXTRA_FIELDS, ...Object.keys(ACTIVITY_TABLE.common), 'hrSource', 'weather', 'laps', 'note', 'source', 'sourceId', 'logId', 'addedAt'];
const ordered = a => Object.fromEntries(FIELDS.filter(f => has(a[f])).map(f => [f, a[f]]));
const randomId = () => 'act_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
/**
 * 要寫進帳號的紀錄。
 *   checked   validateActivities 給的 activities
 *   existing  帳號裡已經有的活動紀錄
 *   now       現在（Date）
 * 回傳 { records: [要寫的整筆資料], added: [新增的], updated: [蓋掉舊的], unchanged: [跟原本一模一樣、不用寫的], ids: [跟 checked 一一對應：每一筆存成哪個 id] }
 * 蓋掉舊的那一筆的時候，舊的上面有、新的沒有的筆記和 rpe／feel 會留著（那是本人後來自己寫的）；接到哪一筆訓練紀錄（logId）、每一圈、天氣、心率從哪裡量的也是（只帶總結的再傳一次，不會把細節洗掉）。
 */
export function activityWrites(checked, existing, now = new Date()) {
  const byKey = new Map(), byId = new Map();
  for (const e of existing || []) { if (!e || e.id == null) continue; byKey.set(activityKey(e), e); byId.set(e.id, e); }
  const out = new Map(), ids = [];
  for (const a of checked) {
    const old = (a.id && byId.get(a.id)) || byKey.get(activityKey(a)) || null;
    const id = old ? old.id : a.id || (a.sourceId ? `${a.source}-${a.sourceId}`.replace(/[^A-Za-z0-9_-]/g, '-').slice(0, 64) : randomId());
    const keep = old ? Object.fromEntries(['note', 'rpe', 'feel', 'logId', 'laps', 'weather', 'hrSource'].filter(f => !has(a[f]) && has(old[f])).map(f => [f, old[f]])) : {};
    ids.push(id);
    out.set(id, { rec: ordered({ ...a, ...keep, id, addedAt: old && old.addedAt ? old.addedAt : now.toISOString() }), old });   // 同一批裡重複的：留後面那一筆
  }
  const records = [], added = [], updated = [], unchanged = [];
  for (const { rec, old } of out.values()) {
    if (old && JSON.stringify(ordered(old)) === JSON.stringify(rec)) { unchanged.push(rec); continue; }
    records.push(rec); (old ? updated : added).push(rec);
  }
  return { records, added, updated, unchanged, ids };
}

/* ---------- 整理給人看 ---------- */
/** 挑出要看的那一段（舊的在前面）。since／until 是 YYYY-MM-DD；days 是「最近幾天」；type 只看那一種 */
export function pickActivities(list, { since, until, days, type, today = ymd() } = {}) {
  const from = since || (days ? ymd(addDays(parseYmd(today), -(Number(days) - 1))) : null);
  return (list || []).filter(a => a && a.date && (!from || a.date >= from) && (!until || a.date <= until) && (!type || a.type === type))
    .sort((a, b) => String(a.date + (a.startedAt || '')).localeCompare(String(b.date + (b.startedAt || ''))));
}
/**
 * 算得出來的數字（不存，要看的時候才算）：跑步、走路、健行是每公里幾秒，單車是時速，游泳是每 100 公尺幾秒，划船是每 500 公尺幾秒。
 * 沒有距離就算不出來，回 {}。
 */
export function derivedOf(a) {
  const d = (ACTIVITY_TABLE.types[a.type] || {}).derived, dist = Number(a.distanceM) || 0, sec = Number(a.durationSec) || 0;
  if (!d || dist <= 0 || sec <= 0) return {};
  return { [d.key]: d.kind === 'speed' ? round(dist / 1000 / (sec / 3600), 1) : Math.round(sec / (dist / d.perM)) };
}
/** 算出來的那個數字寫成文字：配速 5:52／公里、時速 25.3 公里／小時 */
export function derivedText(a) {
  const d = (ACTIVITY_TABLE.types[a.type] || {}).derived, v = d ? derivedOf(a)[d.key] : undefined;
  if (v == null) return '';
  return d.kind === 'speed' ? `${d.label} ${v} ${d.unit}` : `${d.label} ${durationText(v)}${d.unit}`;
}
/** 一筆紀錄給出去的樣子：多一個星期幾和算出來的配速／時速，欄位照固定的順序。每一圈預設只給圈數（lapCount），laps: true 才整份給 */
export const activityOut = (a, { laps = false } = {}) => {
  const { id, date, laps: L, ...rest } = ordered(a);
  return { id, date, weekday: '週' + WD[parseYmd(a.date).getDay()], ...rest, ...derivedOf(a), ...(Array.isArray(L) && L.length ? (laps ? { laps: L } : { lapCount: L.length }) : {}) };
};
/** 1:05:30、30:05 這種寫法 */
export function durationText(sec) {
  const s = Math.max(0, Math.round(Number(sec) || 0)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60), pad = n => String(n).padStart(2, '0');
  return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
}
/** 5.01 公里、800 公尺 */
export function distanceText(m) {
  const n = Number(m) || 0;
  if (!n) return '';
  return n >= 1000 ? `${String(Math.round(n / 10) / 100)} 公里` : `${Math.round(n)} 公尺`;
}
/** 一筆紀錄寫成一行：- 2026-12-06（週日）跑步　晨跑　35:10　5.01 公里　配速 7:01／公里　平均心率 142 */
export function activityText(a) {
  const parts = [`${a.date}（週${WD[parseYmd(a.date).getDay()]}）${TYPE_NAMES[a.type] || a.type}`];
  if (a.title && a.title !== TYPE_NAMES[a.type]) parts.push(a.title);
  parts.push(durationText(a.durationSec));
  if (a.distanceM) parts.push(distanceText(a.distanceM));
  if (derivedText(a)) parts.push(derivedText(a));
  if (a.avgHr) parts.push(`平均心率 ${a.avgHr}${a.hrSource ? `（${HR_SOURCE_NAMES[a.hrSource] || a.hrSource}）` : ''}`);
  if (a.weather && has(a.weather.tempC)) parts.push(`${a.weather.tempC}°C${has(a.weather.dewC) ? `／露點 ${a.weather.dewC}°C` : ''}`);
  if (Array.isArray(a.laps) && a.laps.length) parts.push(`${a.laps.length} 圈`);
  return '- ' + parts.join('　') + (a.note ? `　筆記：${String(a.note).replace(/\s+/g, ' ')}` : '');
}
const tally = list => ({ count: list.length, durationSec: list.reduce((n, a) => n + (a.durationSec || 0), 0), distanceM: list.reduce((n, a) => n + (a.distanceM || 0), 0) });
const byType = list => Object.fromEntries(ACTIVITY_TYPES.filter(t => list.some(a => a.type === t)).map(t => [t, tally(list.filter(a => a.type === t))]));
/** 最近幾週的其他運動：總共幾次、多久、多遠、各種運動各多少；每一週也一樣 */
export function activitySummary(list, { weeks = 4, today = ymd() } = {}) {
  const n = Math.max(1, Math.min(52, Number(weeks) || 4)), thisMon = mondayOf(parseYmd(today));
  const all = pickActivities(list, { since: ymd(addDays(thisMon, -7 * (n - 1))), until: today });
  const wk = [];
  for (let i = n - 1; i >= 0; i--) {
    const mon = addDays(thisMon, -7 * i), a = ymd(mon), b = ymd(addDays(mon, 6)), part = all.filter(x => x.date >= a && x.date <= b);
    wk.push({ weekOf: a, ...tally(part), byType: byType(part) });
  }
  return { ...tally(all), byType: byType(all), weeks: wk };
}
/** activitySummary 的結果寫成文字（接在訓練的整理後面） */
export function activitySummaryText(s) {
  const one = (t, x) => `${TYPE_NAMES[t]} ${x.count} 次、${durationText(x.durationSec)}${x.distanceM ? `、${distanceText(x.distanceM)}` : ''}`;
  const lines = ['其他運動', `- 總共 ${s.count} 次、${durationText(s.durationSec)}${s.distanceM ? `、${distanceText(s.distanceM)}` : ''}`];
  for (const w of s.weeks) if (w.count) lines.push(`- ${w.weekOf} 那一週：${Object.entries(w.byType).map(([t, x]) => one(t, x)).join('；')}`);
  return lines.join('\n');
}

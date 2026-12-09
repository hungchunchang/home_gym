// Garmin 手錶記下來的「重訓每一組」→ 一筆訓練紀錄（跟網頁裡做完一次訓練存下來的是同一種，只是沒有課表）。
//
// Garmin Connect 的 /activity-service/activity/<活動代號>/exerciseSets 回來的是 { activityId, exerciseSets: [...] }，每一組：
//   setType      ACTIVE（在做）或 REST（休息）
//   startTime    開始的時間（格林威治時間，YYYY-MM-DDTHH:MM:SS.s，沒有寫時區）
//   duration     幾秒
//   repetitionCount  幾下（0 或沒有＝沒數到）
//   weight       重量，單位是「公克」（0 或沒有＝沒有負重）
//   exercises    手錶猜的動作 [{ category, name, probability }]，機率最高的那個就是它；category 是 UNKNOWN 的是沒認出來
// 換成紀錄的規則：
//   - 一個 Garmin 活動一筆紀錄：planId 是 null（沒有課表）、planTitle 是活動的名稱、sessionTitle 是 'Garmin'、
//     source 'garmin'、sourceId 是 Garmin 的活動代號、activityId 是 HomeGym 那一筆活動的 id；做完了（done），不是補記的
//   - 連在一起、同一個動作的 ACTIVE 組合成一個動作；中間的 REST 變成前一組的 restSec（做完這一組休息了幾秒）
//   - 重量換成公斤、取到 0.5；沒有數到下數的那一組記成計時（durationSec）；每一組的開始、結束時間都留著
//   - 動作照下面的表換成中文名稱，先用名稱（和其他名稱）對這個人的動作庫，對不上才新建一個動作
//   - 沒認出來的（UNKNOWN）：連在一起的一段算一個「未辨識的動作 N」（N 是這一次裡的第幾段），標著 unnamed，等本人在網頁上改名；
//     它們的 exerciseId 都是 garmin-unknown，但動作庫裡不建這個動作（不是一個真的動作，不該出現在動作庫和挑動作的地方）
//   - 紀錄的開始、結束是手錶那一筆活動的時間（每一組的時間在那一段裡面），跟活動的長度一樣
// 這個檔案只算，不讀寫、不連網路、不用 Node 專有的東西（連接器也用它）。
import { findByName, canonId } from './exercise-names.mjs';

const str = v => (v == null ? '' : String(v).trim());
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const mapOf = x => (x instanceof Map ? x : new Map((Array.isArray(x) ? x : isObj(x) ? Object.values(x) : []).filter(e => e && e.id != null).map(e => [e.id, e])));

/* ---------- Garmin 的動作分類（FIT SDK 的 exercise_category，21.223 版的每一個） ----------
   [中文名稱, 英文名稱, 訓練部位]。訓練部位用網頁肌群圖認得的字 */
export const GARMIN_CATEGORIES = {
  BENCH_PRESS: ['臥推', 'Bench Press', ['胸部', '肩膀', '手臂']],
  CALF_RAISE: ['提踵', 'Calf Raise', ['小腿']],
  CARDIO: ['有氧運動', 'Cardio', ['心肺']],
  CARRY: ['負重行走', 'Carry', ['前臂', '核心', '肩膀']],
  CHOP: ['劈砍', 'Chop', ['核心']],
  CORE: ['核心訓練', 'Core', ['核心']],
  CRUNCH: ['捲腹', 'Crunch', ['核心']],
  CURL: ['彎舉', 'Curl', ['手臂']],
  DEADLIFT: ['硬舉', 'Deadlift', ['大腿後側', '臀部', '下背']],
  FLYE: ['飛鳥', 'Flye', ['胸部']],
  HIP_RAISE: ['臀橋', 'Hip Raise', ['臀部', '大腿後側']],
  HIP_STABILITY: ['髖部穩定', 'Hip Stability', ['髖部', '臀部']],
  HIP_SWING: ['壺鈴擺盪', 'Hip Swing', ['臀部', '大腿後側', '核心']],
  HYPEREXTENSION: ['背部伸展', 'Hyperextension', ['下背', '臀部']],
  LATERAL_RAISE: ['側平舉', 'Lateral Raise', ['肩膀']],
  LEG_CURL: ['腿後勾', 'Leg Curl', ['大腿後側']],
  LEG_RAISE: ['抬腿', 'Leg Raise', ['核心']],
  LUNGE: ['弓步蹲', 'Lunge', ['大腿前側', '臀部']],
  OLYMPIC_LIFT: ['奧林匹克舉重', 'Olympic Lift', ['全身']],
  PLANK: ['平板支撐', 'Plank', ['核心']],
  PLYO: ['跳躍訓練', 'Plyometrics', ['大腿前側', '小腿', '心肺']],
  PULL_UP: ['引體向上', 'Pull-up', ['上背', '手臂']],
  PUSH_UP: ['伏地挺身', 'Push-up', ['胸部', '手臂', '肩膀']],
  ROW: ['划船', 'Row', ['上背', '手臂']],
  SHOULDER_PRESS: ['肩推', 'Shoulder Press', ['肩膀', '手臂']],
  SHOULDER_STABILITY: ['肩部穩定', 'Shoulder Stability', ['肩膀']],
  SHRUG: ['聳肩', 'Shrug', ['上背']],
  SIT_UP: ['仰臥起坐', 'Sit-up', ['核心']],
  SQUAT: ['深蹲', 'Squat', ['大腿前側', '臀部']],
  TOTAL_BODY: ['全身訓練', 'Total Body', ['全身']],
  TRICEPS_EXTENSION: ['三頭肌伸展', 'Triceps Extension', ['手臂']],
  WARM_UP: ['熱身', 'Warm-up', []],
  RUN: ['跑步', 'Run', ['心肺']],
  BIKE: ['騎單車', 'Bike', ['心肺']],
  CARDIO_SENSORS: ['有氧（感測器）', 'Cardio Sensors', ['心肺']],
  MOVE: ['動作練習', 'Move', []],
  POSE: ['瑜珈姿勢', 'Pose', []],
  BANDED_EXERCISES: ['彈力帶訓練', 'Banded Exercises', []],
  BATTLE_ROPE: ['戰繩', 'Battle Rope', ['肩膀', '心肺']],
  ELLIPTICAL: ['滑步機', 'Elliptical', ['心肺']],
  FLOOR_CLIMB: ['爬樓梯', 'Floor Climb', ['心肺', '大腿前側']],
  INDOOR_BIKE: ['室內單車', 'Indoor Bike', ['心肺']],
  INDOOR_ROW: ['划船機', 'Indoor Row', ['心肺', '上背']],
  LADDER: ['敏捷梯', 'Ladder', ['心肺', '小腿']],
  SANDBAG: ['沙袋訓練', 'Sandbag', ['全身']],
  SLED: ['推雪橇', 'Sled', ['大腿前側', '臀部']],
  SLEDGE_HAMMER: ['大錘', 'Sledge Hammer', ['核心', '肩膀']],
  STAIR_STEPPER: ['踏步機', 'Stair Stepper', ['心肺', '大腿前側']],
  SUSPENSION: ['懸吊訓練', 'Suspension', ['核心']],
  TIRE: ['翻輪胎', 'Tire', ['全身']],
  RUN_INDOOR: ['室內跑步', 'Run Indoor', ['心肺']],
  BIKE_OUTDOOR: ['戶外單車', 'Bike Outdoor', ['心肺']],
};
/* 常見的動作名稱（exercise_name）：有中文名稱的就用；不在這裡的寫成「分類的中文（英文名稱）」 */
export const GARMIN_NAMES = {
  BARBELL_BENCH_PRESS: '槓鈴臥推', DUMBBELL_BENCH_PRESS: '啞鈴臥推', INCLINE_BARBELL_BENCH_PRESS: '上斜槓鈴臥推', INCLINE_DUMBBELL_BENCH_PRESS: '上斜啞鈴臥推',
  CLOSE_GRIP_BARBELL_BENCH_PRESS: '窄握槓鈴臥推', DECLINE_DUMBBELL_BENCH_PRESS: '下斜啞鈴臥推', BARBELL_FLOOR_PRESS: '槓鈴地板臥推',
  STANDING_CALF_RAISE: '站姿提踵', SEATED_CALF_RAISE: '坐姿提踵', SINGLE_LEG_STANDING_CALF_RAISE: '單腳提踵',
  FARMERS_WALK: '農夫走路', BAR_HOLDS: '握槓支撐',
  BARBELL_BICEPS_CURL: '槓鈴彎舉', DUMBBELL_BICEPS_CURL: '啞鈴彎舉', DUMBBELL_HAMMER_CURL: '錘式彎舉', CABLE_BICEPS_CURL: '繩索彎舉',
  BARBELL_DEADLIFT: '槓鈴硬舉', DUMBBELL_DEADLIFT: '啞鈴硬舉', STRAIGHT_LEG_DEADLIFT: '直腿硬舉', BARBELL_STRAIGHT_LEG_DEADLIFT: '槓鈴直腿硬舉',
  DUMBBELL_STRAIGHT_LEG_DEADLIFT: '啞鈴直腿硬舉', SUMO_DEADLIFT: '相撲硬舉', TRAP_BAR_DEADLIFT: '六角槓硬舉', ROMANIAN_DEADLIFT: '羅馬尼亞硬舉',
  SINGLE_LEG_ROMANIAN_DEADLIFT_WITH_DUMBBELL: '單腳啞鈴羅馬尼亞硬舉', KETTLEBELL_DEADLIFT: '壺鈴硬舉',
  DUMBBELL_FLYE: '啞鈴飛鳥', INCLINE_DUMBBELL_FLYE: '上斜啞鈴飛鳥', CABLE_CROSSOVER: '繩索夾胸',
  BARBELL_HIP_THRUST_ON_FLOOR: '槓鈴臀推（地板）', BARBELL_HIP_THRUST_WITH_BENCH: '槓鈴臀推', SINGLE_LEG_HIP_RAISE: '單腳臀橋', HIP_RAISE: '臀橋',
  CLAMSHELL: '蚌殼式', FIRE_HYDRANT_KICKS: '消防栓', SINGLE_ARM_KETTLEBELL_SWING: '單手壺鈴擺盪', KETTLEBELL_SWING: '壺鈴擺盪',
  BACK_EXTENSION_WITH_OPPOSITE_ARM_AND_LEG_REACH: '鳥狗式', SUPERMAN_ON_FLOOR: '超人式',
  DUMBBELL_LATERAL_RAISE: '啞鈴側平舉', SEATED_LATERAL_RAISE: '坐姿側平舉', FRONT_RAISE: '前平舉', DUMBBELL_FRONT_RAISE: '啞鈴前平舉',
  LEG_CURL: '腿後勾', SEATED_LEG_CURL: '坐姿腿後勾', LYING_LEG_CURL: '俯臥腿後勾',
  HANGING_LEG_RAISE: '懸垂抬腿', LYING_STRAIGHT_LEG_RAISE: '仰臥直腿抬腿',
  DUMBBELL_LUNGE: '啞鈴弓步蹲', WALKING_LUNGE: '行走弓步蹲', BARBELL_LUNGE: '槓鈴弓步蹲', REVERSE_LUNGE: '後跨弓步蹲', DUMBBELL_REVERSE_LUNGE: '啞鈴後跨弓步蹲',
  BULGARIAN_SPLIT_SQUAT: '保加利亞分腿蹲', DUMBBELL_BULGARIAN_SPLIT_SQUAT: '啞鈴保加利亞分腿蹲', SPLIT_SQUAT: '分腿蹲', SIDE_LUNGE: '側弓步',
  PLANK: '平板支撐', SIDE_PLANK: '側平板支撐', PUSH_UP_TO_SIDE_PLANK: '伏地挺身轉側平板',
  BOX_JUMP: '跳箱', JUMP_SQUAT: '深蹲跳', BURPEE: '波比跳',
  PULL_UP: '引體向上', CHIN_UP: '反手引體向上', LAT_PULLDOWN: '滑輪下拉', BANDED_PULL_UPS: '彈力帶輔助引體向上', CLOSE_GRIP_LAT_PULLDOWN: '窄握滑輪下拉',
  PUSH_UP: '伏地挺身', KNEELING_PUSH_UP: '跪姿伏地挺身', INCLINE_PUSH_UP: '上斜伏地挺身', DECLINE_PUSH_UP: '下斜伏地挺身', DIAMOND_PUSH_UP: '鑽石伏地挺身', WALL_PUSH_UP: '推牆伏地挺身',
  BARBELL_ROW: '槓鈴划船', DUMBBELL_ROW: '啞鈴划船', ONE_ARM_BENT_OVER_ROW: '單手俯身划船', SEATED_CABLE_ROW: '坐姿繩索划船', T_BAR_ROW: 'T 槓划船',
  INVERTED_ROW: '反式划船', REVERSE_GRIP_BARBELL_ROW: '反握槓鈴划船', FACE_PULL: '臉拉',
  OVERHEAD_BARBELL_PRESS: '槓鈴肩推', OVERHEAD_DUMBBELL_PRESS: '啞鈴肩推', SEATED_DUMBBELL_SHOULDER_PRESS: '坐姿啞鈴肩推', ARNOLD_PRESS: '阿諾肩推', BARBELL_PUSH_PRESS: '槓鈴借力推',
  BARBELL_SHRUG: '槓鈴聳肩', DUMBBELL_SHRUG: '啞鈴聳肩',
  SIT_UP: '仰臥起坐', CRUNCH: '捲腹', BICYCLE_CRUNCH: '單車捲腹', RUSSIAN_TWIST: '俄羅斯轉體', DEAD_BUG: '死蟲式',
  BARBELL_BACK_SQUAT: '槓鈴背蹲舉', BARBELL_FRONT_SQUAT: '槓鈴前蹲舉', GOBLET_SQUAT: '高腳杯深蹲', DUMBBELL_SQUAT: '啞鈴深蹲', LEG_PRESS: '腿推',
  BODY_WEIGHT_SQUAT: '徒手深蹲', SQUAT: '深蹲', WALL_SIT: '靠牆深蹲', SUMO_SQUAT: '相撲深蹲', STEP_UP: '登階', DUMBBELL_STEP_UP: '啞鈴登階',
  BENCH_DIP: '板凳撐體', BODY_WEIGHT_DIP: '雙槓撐體', ROPE_PRESSDOWN: '繩索下壓', TRICEPS_PRESSDOWN: '三頭下壓', OVERHEAD_DUMBBELL_TRICEPS_EXTENSION: '過頭啞鈴三頭伸展',
  SKULL_CRUSHER: '仰臥三頭伸展', DUMBBELL_KICKBACK: '啞鈴後踢',
};
export const UNKNOWN_ID = 'garmin-unknown', UNKNOWN_NAME = '未辨識的動作';

const title = k => str(k).toLowerCase().split('_').filter(Boolean).map(w => w[0].toUpperCase() + w.slice(1)).join(' ');
const upper = k => str(k).toUpperCase().replace(/[^A-Z0-9]+/g, '_').replace(/^_+|_+$/g, '');
const slug = k => upper(k).toLowerCase().replace(/_/g, '-');
/** Garmin 的分類和名稱 → { key, id, name（中文）, en（英文）, bodyParts, unknown }；不在表裡的分類照英文寫 */
export function garminExercise(category, name) {
  const c = upper(category), n = upper(name);
  if (!c || c === 'UNKNOWN') return { key: 'UNKNOWN', id: UNKNOWN_ID, name: UNKNOWN_NAME, en: 'Unknown', bodyParts: [], unknown: true };
  const cat = GARMIN_CATEGORIES[c] || [title(c), title(c), []];
  if (!n || n === c) return { key: c, id: 'garmin-' + slug(c), name: cat[0], en: cat[1], bodyParts: cat[2].slice(), unknown: false };
  const zh = GARMIN_NAMES[n] || `${cat[0]}（${title(n)}）`;
  return { key: `${c}/${n}`, id: 'garmin-' + slug(n), name: zh, en: title(n), bodyParts: cat[2].slice(), unknown: false };
}

/* ---------- 時間 ---------- */
/** Garmin 寫的格林威治時間（沒有時區）→ ISO（…Z）；讀不懂回 null */
function gmtIso(v) {
  const m = str(v).match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2}):(\d{2})(\.\d+)?Z?$/);
  if (!m) return null;
  const t = Date.parse(`${m[1]}T${m[2]}:${m[3]}:${m[4]}${m[5] ? m[5].slice(0, 4).padEnd(4, '0') : '.000'}Z`);
  return Number.isFinite(t) ? new Date(t).toISOString() : null;
}
const plus = (iso, sec) => (iso ? new Date(Date.parse(iso) + Math.round(sec * 1000)).toISOString() : null);
const posNum = v => { const n = typeof v === 'boolean' ? NaN : Number(v); return Number.isFinite(n) && n > 0 ? n : 0; };
/** 公克 → 公斤，取到 0.5 */
export const kgOf = g => Math.round(posNum(g) / 500) / 2;

/** exerciseSets 的回覆（{ exerciseSets: [...] } 或直接一個陣列）→ 一組一組；不是這種東西回 null */
export function setsOf(reply) {
  const list = Array.isArray(reply) ? reply : isObj(reply) && Array.isArray(reply.exerciseSets) ? reply.exerciseSets : null;
  return list ? list.filter(isObj) : null;
}
/** 一組的動作：機率最高的那個（一樣高的拿前面的） */
function pick(set) {
  let best = null;
  for (const e of Array.isArray(set.exercises) ? set.exercises : []) {
    if (!isObj(e)) continue;
    const p = Number(e.probability);
    if (!best || (Number.isFinite(p) ? p : -1) > best.p) best = { p: Number.isFinite(p) ? p : -1, category: e.category, name: e.name };
  }
  return garminExercise(best && best.category, best && best.name);
}

/**
 * 一個 Garmin 重訓活動 → 一筆訓練紀錄。
 *   activity  HomeGym 那一筆活動（activity/v1，要有 id、date、title、source、sourceId；startedAt、durationSec 有的話拿來補時間）
 *   reply     /exerciseSets 的回覆（{ activityId, exerciseSets: [...] }，或只有那個陣列）
 *   library   這個人的動作庫（Map、陣列或物件）；這次前面已經新建的動作也要放進來
 *   old       同一個活動之前匯入過的那一筆紀錄（可以不給）：本人後來在網頁上改的動作名稱、筆記會留著，組數重量換成 Garmin 這一次給的
 *   now       新建的動作的 createdAt
 * 回傳 { log, newExercises: [要新建的動作], report }；一組在做的都沒有的話 log 是 null。
 */
export function garminLog(activity, reply, library, { old = null, now = new Date() } = {}) {
  const a = activity || {}, lib = mapOf(library), all = setsOf(reply) || [];
  const report = { sets: all.length, active: 0, rest: 0, items: 0, named: 0, unnamed: 0, unknownSets: 0, reps: 0, weighted: 0, timed: 0, matched: [], created: [] };
  const newExercises = new Map(), resolved = new Map();
  /* 動作對到動作庫：先找 Garmin 給的 id，再用中文、英文名稱（含其他名稱）找；都沒有就新建一個。未辨識的不對、不建 */
  const resolve = g => {
    if (resolved.has(g.key)) return resolved.get(g.key);
    if (g.unknown) { const r = { id: UNKNOWN_ID, name: UNKNOWN_NAME, bodyParts: [] }; resolved.set(g.key, r); return r; }
    let e = lib.get(g.id) || newExercises.get(g.id) || null, by = e ? 'id' : '';
    if (!e) { e = findByName(g.name, lib) || findByName(g.en, lib); by = e ? 'name' : ''; }
    if (e) { const c = lib.get(canonId(e.id, lib)) || e; e = c; }
    if (!e) {
      e = { id: g.id, name: g.name, bodyParts: g.bodyParts.slice(), description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: now.toISOString(), aliases: [g.en] };
      newExercises.set(e.id, e); report.created.push({ id: e.id, name: e.name, garmin: g.key });
    } else if (by && !report.matched.some(m => m.garmin === g.key)) report.matched.push({ garmin: g.key, id: e.id, name: e.name, by });
    const r = { id: e.id, name: e.name, bodyParts: Array.isArray(e.bodyParts) && e.bodyParts.length ? e.bodyParts.slice() : g.bodyParts.slice() };
    resolved.set(g.key, r);
    return r;
  };

  const sorted = all.map((s, i) => ({ s, i })).sort((x, y) => {
    const a1 = Number(x.s.messageIndex), b1 = Number(y.s.messageIndex);
    return Number.isFinite(a1) && Number.isFinite(b1) && a1 !== b1 ? a1 - b1 : x.i - y.i;
  }).map(x => x.s);
  const items = [];
  let cur = null, lastSet = null, unknownRun = 0;
  for (const s of sorted) {
    const type = str(s.setType).toUpperCase();
    const dur = posNum(s.duration);
    if (type === 'REST') { report.rest++; if (lastSet && dur) lastSet.restSec = (lastSet.restSec || 0) + Math.round(dur); continue; }
    if (type !== 'ACTIVE') continue;
    const reps = Math.round(posNum(s.repetitionCount)), w = kgOf(s.weight);
    if (!reps && !dur) continue;   // 什麼都沒有記到的一組
    report.active++;
    const g = pick(s);
    if (!cur || cur.g.key !== g.key) {
      const r = resolve(g);
      if (g.unknown) unknownRun++;
      cur = { g, item: {
        exerciseId: r.id, name: g.unknown ? `${UNKNOWN_NAME} ${unknownRun}` : r.name, bodyParts: r.bodyParts, planned: null,
        phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: null, endedAt: null, done: true, skipped: false,
        sets: [], note: '', videoIds: [], garmin: g.key, ...(g.unknown ? { unnamed: unknownRun } : {}),
      } };
      items.push(cur.item);
    }
    const at = gmtIso(s.startTime);
    const set = { startedAt: at, endedAt: plus(at, dur), elapsedSec: Math.max(1, Math.round(dur)), reps: reps || null, durationSec: reps ? null : Math.max(1, Math.round(dur)), weightKg: w };
    cur.item.sets.push(set); lastSet = set;
    if (!cur.item.startedAt) cur.item.startedAt = set.startedAt;
    cur.item.endedAt = set.endedAt;
    if (g.unknown) report.unknownSets++;
    if (reps) report.reps++; else report.timed++;
    if (w) report.weighted++;
  }
  if (!items.length) return { log: null, newExercises: [], report };
  report.items = items.length; report.unnamed = items.filter(i => i.unnamed).length; report.named = items.length - report.unnamed;

  /* 再匯入一次：本人改過的名稱（未辨識的改了名、或換成別的動作）和筆記留著。照「Garmin 的動作 + 第幾次出現」對回去 */
  if (old && Array.isArray(old.items)) {
    const nth = list => { const c = new Map(); return list.map(it => { const k = str(it && it.garmin); const n = (c.get(k) || 0) + 1; c.set(k, n); return `${k}#${n}`; }); };
    const before = new Map(nth(old.items).map((k, i) => [k, old.items[i]]));
    nth(items).forEach((k, i) => {
      const was = before.get(k), it = items[i];
      if (!was || !isObj(was)) return;
      const renamed = it.unnamed ? !was.unnamed && was.exerciseId != null : was.exerciseId != null && was.exerciseId !== it.exerciseId;
      if (renamed) { it.exerciseId = was.exerciseId; it.name = str(was.name) || it.name; it.bodyParts = Array.isArray(was.bodyParts) ? was.bodyParts.slice() : it.bodyParts; delete it.unnamed; }
      if (str(was.note)) it.note = was.note;
      if (Array.isArray(was.videoIds) && was.videoIds.length) it.videoIds = was.videoIds.slice();
    });
    report.unnamed = items.filter(i => i.unnamed).length; report.named = items.length - report.unnamed;
  }
  // 新建的動作被改過名、沒有用到的話就不建
  for (const c of report.created.slice()) if (!items.some(i => i.exerciseId === c.id)) { newExercises.delete(c.id); report.created = report.created.filter(x => x !== c); }

  let start = items[0].startedAt, last = items[items.length - 1].endedAt;
  /* 手錶那一筆活動的開始（當地時間）換成 ISO：跟第一組的時間比，差的時區取到 15 分鐘；紀錄從活動開始、到活動結束（每一組都在裡面） */
  const local = str(a.startedAt).match(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/) ? Date.parse(str(a.startedAt) + 'Z') : NaN;
  if (start && Number.isFinite(local)) {
    const q = 15 * 60000, t0 = local - Math.round((local - Date.parse(start)) / q) * q, dur = posNum(a.durationSec);
    if (t0 < Date.parse(start)) start = new Date(t0).toISOString();
    if (dur && t0 + dur * 1000 > Date.parse(last)) last = new Date(t0 + Math.round(dur * 1000)).toISOString();
  }
  const date = str(a.date) || (a.startedAt ? str(a.startedAt).slice(0, 10) : '');
  const log = {
    id: 'log-' + str(a.id), planId: null, sessionId: null, planTitle: str(a.title) || '重訓', sessionTitle: 'Garmin',
    date, startedAt: start, endedAt: last || start, status: 'done', note: old && str(old.note) ? old.note : '', cursor: 0, backfilled: false,
    source: str(a.source) || 'garmin', sourceId: str(a.sourceId), activityId: str(a.id),
    items,
  };
  if (!log.startedAt) {   // 每一組都沒有時間：用那一天中午（跟補記的一樣）
    const noon = date ? new Date(`${date}T12:00:00`).toISOString() : new Date().toISOString();
    log.startedAt = noon; log.endedAt = noon;
    for (const it of items) { it.startedAt = it.startedAt || noon; it.endedAt = it.endedAt || noon; for (const x of it.sets) { x.startedAt = x.startedAt || noon; x.endedAt = x.endedAt || noon; } }
  }
  return { log, newExercises: [...newExercises.values()], report };
}

/* ---------- 上次匯入到哪裡 ---------- */
const digits = v => { const s = str(v); return /^\d{1,20}$/.test(s) ? s.replace(/^0+(?=\d)/, '') : null; };
const later = (a, b) => (a.length !== b.length ? a.length > b.length : a > b);   // 兩個數字字串比大小（Garmin 的活動代號很長，不換成數字）
/**
 * 每一組的資料上次匯入到哪一個 Garmin 活動：給 garmin_sets.py 平常「只抓新的」用。
 *   logs  這個人的訓練紀錄；gone  users/<uid>/gone 裡的記號（{ st, id }，刪掉了哪些）
 * lastId：有每一組資料的 Garmin 紀錄裡（還在的，和刪掉的）最新的那個 Garmin 活動代號（Garmin 的代號越後面上傳的越大）；一筆都沒有是 null。
 * lastDate：還在的那幾筆裡最新的日期。deleted：刪掉的 Garmin 活動代號（活動或那一筆訓練紀錄被刪掉的），平常不再抓回來。
 */
export function garminImportState(logs, gone) {
  let lastId = null, lastDate = null, n = 0;
  const bump = id => { if (id && (!lastId || later(id, lastId))) lastId = id; };
  for (const l of logs || []) {
    if (!isObj(l) || str(l.source) !== 'garmin') continue;
    const id = digits(l.sourceId);
    if (!id) continue;
    n++; bump(id);
    if (str(l.date) && (!lastDate || str(l.date) > lastDate)) lastDate = str(l.date);
  }
  const deleted = new Set();
  for (const g of gone || []) {
    if (!isObj(g)) continue;
    const m = str(g.st) === 'logs' ? /^log-garmin-(\d+)$/.exec(str(g.id)) : str(g.st) === 'activities' ? /^garmin-(\d+)$/.exec(str(g.id)) : null;
    if (!m) continue;
    const id = digits(m[1]);
    deleted.add(id);
    if (str(g.st) === 'logs') bump(id);   // 刪掉的那一筆也是匯入過的
  }
  return { lastId, lastDate, logs: n, deleted: [...deleted].sort((a, b) => (later(a, b) ? 1 : a === b ? 0 : -1)) };
}

/** 幾個 garminLog 的 report 加起來（給 --dry-run 印的） */
export function garminReportTotal(reports) {
  const t = { logs: 0, sets: 0, active: 0, rest: 0, items: 0, named: 0, unnamed: 0, unknownSets: 0, reps: 0, weighted: 0, timed: 0 };
  for (const r of reports || []) { if (!r) continue; t.logs++; for (const k of Object.keys(t)) if (k !== 'logs') t[k] += r[k] || 0; }
  return t;
}

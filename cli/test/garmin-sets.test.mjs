// garmin-sets.mjs：Garmin 重訓每一組 → 沒有課表的訓練紀錄。不連網路；裡面的活動和每一組都是編出來的例子。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../lib/garmin-sets.mjs';
import { validateActivities, activityWrites } from '../lib/activity-format.mjs';
import { bestsOf } from '../lib/bests.mjs';
import { setsText, logOut, logTextLocal, summaryOut, exerciseIn } from '../lib/read.mjs';

/* 編的：Garmin exerciseSets 裡的一組。t 是從 01:00:00（格林威治）開始的第幾秒 */
const T0 = Date.parse('2026-12-05T01:00:00Z');
const at = t => new Date(T0 + t * 1000).toISOString().replace('Z', '').replace(/\.(\d)\d\d$/, '.$1');
let mi = 0;
const ex = (category, name, p = 100) => ({ category, name, probability: p });
const A = (t, dur, reps, grams, exercises) => ({ setType: 'ACTIVE', startTime: at(t), duration: dur, repetitionCount: reps, weight: grams, messageIndex: mi++, wktStepIndex: null, exercises, avgConcentricMeanVelocity: null });
const R = (t, dur) => ({ setType: 'REST', startTime: at(t), duration: dur, repetitionCount: null, weight: null, messageIndex: mi++, wktStepIndex: null, exercises: [] });
function reply() {
  mi = 0;
  return { activityId: 91000000001, exerciseSets: [
    A(0, 35.2, 10, 40000, [ex('SQUAT', null)]), R(35.2, 90),
    A(125, 33, 10, 42300, [ex('SQUAT', null)]), R(158, 95.6),                                   // 42.3 公斤 → 42.5
    A(260, 30, 8, 60000, [ex('DEADLIFT', 'BARBELL_DEADLIFT', 98), ex('DEADLIFT', 'STRAIGHT_LEG_DEADLIFT', 2)]), R(290, 120),
    A(410, 41, 0, null, [ex('UNKNOWN', 'UNKNOWN', 60), ex('UNKNOWN', 'UNKNOWN', 40)]), R(451, 30), // 沒數到下數 → 計時
    A(481, 38, 0, 0, [ex('UNKNOWN', 'UNKNOWN')]), R(519, 60),
    A(579, 45.4, 12, 0, [ex('PUSH_UP', 'PUSH_UP')]), R(624.4, 60),
    A(684, 50, null, null, [ex('UNKNOWN', null)]),                                                 // 第二段未辨識
    A(734, 0, 0, null, [ex('PLANK', null)]),                                                       // 什麼都沒記到：不算
    A(740, 28, 6, 8000, [ex('CURL', 'MYSTERY_CURL_VARIANT')]),                                     // 表裡沒有的名稱
    A(770, 30, 5, 10000, [ex('BRAND_NEW_CATEGORY', null)]),                                        // 表裡沒有的分類
  ] };
}
const ACT = { id: 'garmin-91000000001', date: '2026-12-05', startedAt: '2026-12-05T09:00:00', title: '下午重訓', type: 'strength', durationSec: 900, source: 'garmin', sourceId: '91000000001' };
const LIB = [
  { id: 'squat', name: '深蹲', bodyParts: ['大腿前側', '臀部'] },
  { id: 'my-dl', name: '我的硬舉', aliases: ['Barbell Deadlift'], bodyParts: ['大腿後側'] },
  { id: 'old-pushup', name: '伏地挺身', sameAs: 'pushup' }, { id: 'pushup', name: '標準伏地挺身', bodyParts: ['胸部'] },
];
const NOW = new Date('2026-12-09T00:00:00Z');

test('匯出的東西', () => {
  assert.deepEqual(Object.keys(G).sort(), ['GARMIN_CATEGORIES', 'GARMIN_NAMES', 'UNKNOWN_ID', 'UNKNOWN_NAME', 'garminExercise', 'garminImportState', 'garminLog', 'garminReportTotal', 'kgOf', 'setsOf']);
});

test('分類表：FIT SDK 的每一個分類都有中文名稱，id 和名稱照規則', () => {
  const fit = ['BENCH_PRESS', 'CALF_RAISE', 'CARDIO', 'CARRY', 'CHOP', 'CORE', 'CRUNCH', 'CURL', 'DEADLIFT', 'FLYE', 'HIP_RAISE', 'HIP_STABILITY', 'HIP_SWING', 'HYPEREXTENSION', 'LATERAL_RAISE',
    'LEG_CURL', 'LEG_RAISE', 'LUNGE', 'OLYMPIC_LIFT', 'PLANK', 'PLYO', 'PULL_UP', 'PUSH_UP', 'ROW', 'SHOULDER_PRESS', 'SHOULDER_STABILITY', 'SHRUG', 'SIT_UP', 'SQUAT', 'TOTAL_BODY',
    'TRICEPS_EXTENSION', 'WARM_UP', 'RUN', 'BIKE', 'CARDIO_SENSORS', 'MOVE', 'POSE', 'BANDED_EXERCISES', 'BATTLE_ROPE', 'ELLIPTICAL', 'FLOOR_CLIMB', 'INDOOR_BIKE', 'INDOOR_ROW', 'LADDER',
    'SANDBAG', 'SLED', 'SLEDGE_HAMMER', 'STAIR_STEPPER', 'SUSPENSION', 'TIRE', 'RUN_INDOOR', 'BIKE_OUTDOOR'];
  assert.deepEqual(Object.keys(G.GARMIN_CATEGORIES).sort(), fit.slice().sort());
  for (const [k, [zh, en, parts]] of Object.entries(G.GARMIN_CATEGORIES)) assert.ok(/\p{Script=Han}/u.test(zh) && /^[A-Z]/.test(en) && Array.isArray(parts), k);
  const zhNames = Object.values(G.GARMIN_CATEGORIES).map(c => c[0]);
  assert.equal(new Set(zhNames).size, zhNames.length, '中文名稱不重複');
  assert.deepEqual(G.garminExercise('SQUAT', null), { key: 'SQUAT', id: 'garmin-squat', name: '深蹲', en: 'Squat', bodyParts: ['大腿前側', '臀部'], unknown: false });
  assert.deepEqual(G.garminExercise('squat', 'SQUAT'), G.garminExercise('SQUAT', ''), '名稱跟分類一樣的、小寫的，都當作只有分類');
  assert.equal(G.garminExercise('DEADLIFT', 'BARBELL_DEADLIFT').name, '槓鈴硬舉');
  assert.equal(G.garminExercise('DEADLIFT', 'BARBELL_DEADLIFT').id, 'garmin-barbell-deadlift');
  assert.equal(G.garminExercise('CURL', 'MYSTERY_CURL_VARIANT').name, '彎舉（Mystery Curl Variant）');
  assert.equal(G.garminExercise('BRAND_NEW_CATEGORY', null).name, 'Brand New Category');
  for (const u of [['UNKNOWN', 'UNKNOWN'], [null, null], ['', 'X']]) assert.deepEqual(G.garminExercise(...u), { key: 'UNKNOWN', id: 'garmin-unknown', name: '未辨識的動作', en: 'Unknown', bodyParts: [], unknown: true });
  assert.deepEqual([G.kgOf(42300), G.kgOf(42200), G.kgOf(0), G.kgOf(null), G.kgOf(-5), G.kgOf(250)], [42.5, 42, 0, 0, 0, 0.5]);
  assert.deepEqual([G.setsOf([1, { a: 1 }]), G.setsOf({ exerciseSets: [] }), G.setsOf('x'), G.setsOf({})], [[{ a: 1 }], [], null, null]);
});

test('一個活動 → 一筆沒有課表的紀錄：連在一起的同一個動作一個動作、休息、公斤、計時、未辨識的編號', () => {
  const { log, newExercises, report } = G.garminLog(ACT, reply(), LIB, { now: NOW });
  assert.equal(log.id, 'log-garmin-91000000001');
  assert.deepEqual([log.planId, log.sessionId, log.planTitle, log.sessionTitle, log.status, log.backfilled, log.source, log.sourceId, log.activityId, log.date, log.note, log.cursor],
    [null, null, '下午重訓', 'Garmin', 'done', false, 'garmin', '91000000001', 'garmin-91000000001', '2026-12-05', '', 0]);
  assert.equal(log.startedAt, '2026-12-05T01:00:00.000Z');
  assert.equal(log.endedAt, new Date(T0 + 900 * 1000).toISOString(), '到活動結束（09:00 開始、900 秒；最後一組 800 秒就做完了）');
  const early = G.garminLog({ ...ACT, startedAt: '2026-12-05T08:57:00' }, reply(), LIB).log;   // 活動比第一組早 3 分鐘開始
  assert.deepEqual([early.startedAt, early.endedAt], ['2026-12-05T00:57:00.000Z', '2026-12-05T01:13:20.000Z']);
  const noStart = G.garminLog({ ...ACT, startedAt: undefined }, reply(), LIB).log;
  assert.deepEqual([noStart.startedAt, noStart.endedAt], ['2026-12-05T01:00:00.000Z', '2026-12-05T01:13:20.000Z']);
  assert.deepEqual(log.items.map(i => [i.exerciseId, i.name, i.garmin, i.unnamed || 0, i.sets.length]), [
    ['squat', '深蹲', 'SQUAT', 0, 2],
    ['my-dl', '我的硬舉', 'DEADLIFT/BARBELL_DEADLIFT', 0, 1],                 // 用其他名稱（英文）對到
    ['garmin-unknown', '未辨識的動作 1', 'UNKNOWN', 1, 2],                     // 連在一起的兩組未辨識算一段
    ['pushup', '標準伏地挺身', 'PUSH_UP', 0, 1],                             // 名稱跟分類一樣的只看分類；對到的動作算在別人底下，用的是本尊
    ['garmin-unknown', '未辨識的動作 2', 'UNKNOWN', 2, 1],
    ['garmin-mystery-curl-variant', '彎舉（Mystery Curl Variant）', 'CURL/MYSTERY_CURL_VARIANT', 0, 1],
    ['garmin-brand-new-category', 'Brand New Category', 'BRAND_NEW_CATEGORY', 0, 1],
  ]);
  const [sq, dl, u1] = log.items;
  assert.deepEqual(sq.sets.map(x => [x.reps, x.durationSec, x.weightKg, x.elapsedSec, x.restSec]), [[10, null, 40, 35, 90], [10, null, 42.5, 33, 96]]);
  assert.equal(sq.sets[0].startedAt, '2026-12-05T01:00:00.000Z');
  assert.equal(sq.sets[0].endedAt, '2026-12-05T01:00:35.200Z');
  assert.deepEqual([sq.planned, sq.done, sq.skipped, sq.phase, sq.bodyParts, sq.startedAt, sq.endedAt], [null, true, false, 'wrap', ['大腿前側', '臀部'], sq.sets[0].startedAt, sq.sets[1].endedAt]);
  assert.deepEqual(dl.sets.map(x => [x.reps, x.weightKg, x.restSec]), [[8, 60, 120]]);
  assert.deepEqual(dl.bodyParts, ['大腿後側']);
  assert.deepEqual(u1.sets.map(x => [x.reps, x.durationSec, x.weightKg, x.restSec]), [[null, 41, 0, 30], [null, 38, 0, 60]]);
  assert.deepEqual(log.items[4].sets.map(x => [x.reps, x.durationSec, x.restSec]), [[null, 50, undefined]]);
  assert.deepEqual(newExercises.map(e => [e.id, e.name, e.aliases, e.bodyParts, e.createdAt]), [   // 「未辨識的動作」不建成動作庫裡的動作
    ['garmin-mystery-curl-variant', '彎舉（Mystery Curl Variant）', ['Mystery Curl Variant'], ['手臂'], NOW.toISOString()],
    ['garmin-brand-new-category', 'Brand New Category', ['Brand New Category'], [], NOW.toISOString()],
  ]);
  assert.deepEqual({ ...report, matched: report.matched.map(m => m.by), created: report.created.length },
    { sets: 16, active: 9, rest: 6, items: 7, named: 5, unnamed: 2, unknownSets: 3, reps: 6, weighted: 5, timed: 3, matched: ['name', 'name', 'name'], created: 2 });
  assert.deepEqual(G.garminReportTotal([report, null, report]), { logs: 2, sets: 32, active: 18, rest: 12, items: 14, named: 10, unnamed: 4, unknownSets: 6, reps: 12, weighted: 10, timed: 6 });
});

test('第二次：上次建的動作用 id 對回去，不再新建；組的順序照 messageIndex；只有陣列也收', () => {
  const first = G.garminLog(ACT, reply(), LIB, { now: NOW });
  const lib2 = [...LIB, ...first.newExercises];
  const shuffled = reply().exerciseSets.slice().reverse();
  const second = G.garminLog(ACT, shuffled, lib2, { now: NOW });
  assert.deepEqual(second.newExercises, []);
  assert.deepEqual(second.log, first.log);
  assert.ok(second.report.matched.some(m => m.by === 'id'));
});

test('再匯入一次：在網頁上改的名稱和筆記留著，數字換成新的', () => {
  const first = G.garminLog(ACT, reply(), LIB, { now: NOW }).log;
  const edited = JSON.parse(JSON.stringify(first));
  edited.note = '今天腿很酸';
  Object.assign(edited.items[2], { exerciseId: 'goblet', name: '高腳杯深蹲', bodyParts: ['臀部'], note: '用 8 公斤壺鈴' }); delete edited.items[2].unnamed;   // 未辨識 1 改了名
  Object.assign(edited.items[0], { note: '膝蓋 OK', videoIds: ['v1'] });
  const r2 = reply(); r2.exerciseSets[0].repetitionCount = 12;   // Garmin 那邊改了數字
  const again = G.garminLog(ACT, r2, [...LIB, { id: 'goblet', name: '高腳杯深蹲' }], { old: edited, now: NOW });
  assert.equal(again.log.note, '今天腿很酸');
  assert.deepEqual([again.log.items[0].sets[0].reps, again.log.items[0].note, again.log.items[0].videoIds], [12, '膝蓋 OK', ['v1']]);
  assert.deepEqual([again.log.items[2].exerciseId, again.log.items[2].name, again.log.items[2].unnamed, again.log.items[2].note, again.log.items[2].garmin], ['goblet', '高腳杯深蹲', undefined, '用 8 公斤壺鈴', 'UNKNOWN']);
  assert.deepEqual([again.log.items[4].name, again.log.items[4].unnamed], ['未辨識的動作 2', 2], '沒改的那一段照舊等著改名');
  assert.deepEqual([again.report.unnamed, again.report.named], [1, 6]);
  // 第一次匯入時新建的動作，本人把那一段改成別的動作了：再匯入一次就不用再建
  Object.assign(edited.items[5], { exerciseId: 'my-curl', name: '我的彎舉' });
  const none = G.garminLog(ACT, reply(), [...LIB, { id: 'goblet', name: '高腳杯深蹲' }, { id: 'my-curl', name: '我的彎舉' }], { old: edited, now: NOW });
  assert.equal(none.log.items[5].exerciseId, 'my-curl');
  assert.ok(!none.newExercises.some(e => e.id === 'garmin-mystery-curl-variant'));
  assert.ok(!none.report.created.some(e => e.id === 'garmin-mystery-curl-variant'));
});

test('沒有在做的組：沒有紀錄；時間讀不懂的：那一天中午', () => {
  const r = G.garminLog(ACT, { exerciseSets: [R(0, 60), A(60, 0, 0, null, [ex('SQUAT', null)])] }, LIB);
  assert.equal(r.log, null);
  assert.deepEqual(r.newExercises, []);
  assert.equal(r.report.active, 0);
  const noTime = G.garminLog(ACT, [{ setType: 'ACTIVE', startTime: 'later', duration: 20, repetitionCount: 5, exercises: [ex('SQUAT', null)] }], LIB);
  assert.equal(noTime.log.startedAt, new Date('2026-12-05T12:00:00').toISOString());
  assert.equal(noTime.log.items[0].sets[0].startedAt, noTime.log.startedAt);
  assert.deepEqual(G.garminLog(ACT, 'nope', LIB).log, null);
});

test('讀的那一邊：沒有課表的紀錄印得出來；個人最佳和整理不算未辨識的', () => {
  const { log } = G.garminLog(ACT, reply(), LIB, { now: NOW });
  assert.equal(setsText(log.items[0]), '2 組：10、10 下・40 / 42.5 公斤');
  assert.equal(setsText(log.items[2]), '2 組：41、38 秒');
  const mixed = { planned: null, sets: [{ reps: 10, durationSec: null, weightKg: 0 }, { reps: 9, durationSec: null, weightKg: 0 }, { reps: null, durationSec: 45, weightKg: 0 }] };
  assert.equal(setsText(mixed), '3 組：10、9 下、45 秒');
  const out = logOut(log);
  assert.deepEqual([out.planId, out.source, out.sourceId, out.activityId, out.items[0].planned, out.items[2].unnamed, out.items[0].unnamed], [null, 'garmin', '91000000001', 'garmin-91000000001', null, true, undefined]);
  assert.deepEqual(out.items[0].sets, [{ reps: 10, weightKg: 40, elapsedSec: 35, restSec: 90 }, { reps: 10, weightKg: 42.5, elapsedSec: 33, restSec: 96 }]);
  assert.deepEqual(out.items[2].sets[0], { durationSec: 41, elapsedSec: 41, restSec: 30 });
  const txt = logTextLocal(log);
  assert.ok(txt.includes('squat 深蹲：實際 2 組：10、10 下・40 / 42.5 公斤') && !/計畫|undefined|NaN/.test(txt), txt);
  const b = bestsOf({ logs: [log] });
  assert.ok(!b.strength.some(s => s.exerciseId === 'garmin-unknown'));
  assert.deepEqual(b.strength.find(s => s.exerciseId === 'squat').text, '42.5 公斤 × 10 下');
  const sm = summaryOut([log], { weeks: 1, today: '2026-12-06' });
  assert.ok(!sm.exercises.some(e => e.exerciseId === 'garmin-unknown') && sm.exercises.some(e => e.exerciseId === 'squat' && e.lastPlanned === ''));
});

test('跟活動接起來：exerciseSets 跟著檢查過的活動走，logId 寫進活動、蓋掉的時候留著', () => {
  const g = { activityId: 91000000001, activityName: '下午重訓', startTimeLocal: '2026-12-05 09:00:00', activityType: { typeKey: 'strength_training' }, duration: 900, averageHR: 110, calories: 200, exerciseSets: reply().exerciseSets };
  const row = { activity_id: 91000000002, type: 'strength_training', name: '晚上', start_local: '2026-12-06 20:00:00', duration_s: 600, exerciseSets: reply() };
  const v = validateActivities([g, { type: 'walking', date: '2026-12-05', durationSec: 600 }, row], { today: '2026-12-09' });
  assert.deepEqual(v.errors, []);
  assert.equal(v.exerciseSets.length, 3);
  assert.ok(Array.isArray(v.exerciseSets[0]) && v.exerciseSets[1] === null && Array.isArray(v.exerciseSets[2].exerciseSets));
  assert.equal(v.activities[0].type, 'strength');
  const bad = validateActivities([{ ...g, exerciseSets: 'x' }], { today: '2026-12-09' });
  assert.equal(bad.errors.length, 1);
  assert.ok(/exerciseSets/.test(bad.errors[0]));
  const w = activityWrites(v.activities, [], NOW);
  assert.deepEqual(w.ids.slice(0, 1).concat(w.ids.slice(2)), ['garmin-91000000001', 'garmin-91000000002']);
  const withLog = activityWrites([{ ...v.activities[0], logId: 'log-garmin-91000000001' }], [], NOW).records[0];
  assert.equal(withLog.logId, 'log-garmin-91000000001');
  assert.ok(Object.keys(withLog).indexOf('logId') > Object.keys(withLog).indexOf('sourceId'));
  const again = activityWrites([v.activities[0]], [withLog], NOW);   // 之後只上傳摘要（沒有每一組）：接到的紀錄留著
  assert.deepEqual([again.unchanged.length, again.records.length], [1, 0]);
});

/* D27-1：兩段沒認出來的，中間隔著深蹲，本人兩段都改成「啞鈴划船」 */
function twoRows() {
  mi = 0;
  const U = [ex('UNKNOWN', 'UNKNOWN')];
  const r = { activityId: 91000000002, exerciseSets: [
    A(0, 30, 12, 20000, U), R(30, 60), A(90, 30, 12, 20000, U), R(120, 60), A(180, 30, 12, 20000, U), R(210, 90),
    A(300, 35, 10, 40000, [ex('SQUAT', null)]), R(335, 90),
    A(425, 30, 10, 22000, U), R(455, 60), A(515, 30, 10, 22000, U), R(545, 60), A(605, 30, 10, 22000, U),
  ] };
  const act = { ...ACT, id: 'garmin-91000000002', sourceId: '91000000002' };
  const { log } = G.garminLog(act, r, LIB, { now: NOW });
  for (const it of log.items) if (it.unnamed) { it.exerciseId = 'db-row'; it.name = '啞鈴划船'; it.bodyParts = ['上背']; delete it.unnamed; }
  return log;
}
test('改成同一個動作的兩段：兩段都算（做了一次、6 組），紀錄裡還是分開的兩段、照原本的順序', () => {
  const log = twoRows();
  assert.deepEqual(log.items.map(i => i.name), ['啞鈴划船', '深蹲', '啞鈴划船']);
  const both = exerciseIn(log, 'db-row');
  assert.equal(both.sets.length, 6);
  assert.equal(setsText(both), '6 組：12、12、12、10、10、10 下・20 / 20 / 20 / 22 / 22 / 22 公斤');
  assert.equal(exerciseIn(log, 'squat').sets.length, 1);
  assert.equal(exerciseIn(log, 'nope'), null);
  const sm = summaryOut([log], { weeks: 1, today: '2026-12-06' });
  const row = sm.exercises.find(e => e.exerciseId === 'db-row');
  assert.deepEqual([row.times, row.last], [1, '6 組：12、12、12、10、10、10 下・20 / 20 / 20 / 22 / 22 / 22 公斤']);
  const out = logOut(log);
  assert.deepEqual(out.items.map(i => [i.exerciseId, i.sets.length]), [['db-row', 3], ['squat', 1], ['db-row', 3]]);
  const b = bestsOf({ logs: [log] }).strength.find(x => x.exerciseId === 'db-row');
  assert.equal(b.text, '22 公斤 × 10 下');   // 第二段比較重：兩段都看
  // 還沒改名的不合：只改了第一段的話，第二段還是未辨識，不算進去
  const half = twoRows(); Object.assign(half.items[2], { exerciseId: 'garmin-unknown', name: '未辨識的動作 2', unnamed: 2 });
  assert.equal(exerciseIn(half, 'db-row').sets.length, 3);
});

test('照課表練到一半自己加的動作（extra）：不是課表排的，不寫計畫；課表裡的照樣寫', () => {
  const p = { sets: 2, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60 }, set = { reps: 10, durationSec: null, weightKg: 0 };
  const log = { id: 'l1', date: '2026-12-05', startedAt: '2026-12-05T01:00:00.000Z', status: 'done', planId: 'p1', planTitle: '週末快練', sessionId: 's1', sessionTitle: '週末快練', items: [
    { exerciseId: 'squat', name: '深蹲', planned: p, sets: [set, set], note: '' }, { exerciseId: 'push', name: '伏地挺身', planned: { ...p, sets: 1 }, extra: true, sets: [set], note: '' }] };
  assert.deepEqual(logOut(log).items.map(i => i.planned && i.planned.sets), [2, null]);
  const rows = logTextLocal(log).split('\n');
  assert.match(rows[1], /深蹲：計畫 2 組.*；實際 2 組/); assert.match(rows[2], /伏地挺身：實際 1 組/);
  assert.deepEqual(summaryOut([log], { weeks: 1, today: '2026-12-06' }).exercises.map(e => [e.exerciseId, !!e.lastPlanned]).sort(), [['push', false], ['squat', true]]);
});

test('上次匯入到哪裡：有每一組資料的 Garmin 紀錄（還在的和刪掉的）最新的代號；刪掉的列出來', () => {
  assert.deepEqual(G.garminImportState([], []), { lastId: null, lastDate: null, logs: 0, deleted: [] });
  const logs = [
    { id: 'log-garmin-91000000002', source: 'garmin', sourceId: '91000000002', date: '2026-12-02' },
    { id: 'log-garmin-9100000001', source: 'garmin', sourceId: '9100000001', date: '2026-12-05' },   // 位數少的比較小（不是照字母排）
    { id: 'log-abc', planId: 'p1', date: '2026-12-08' },                                               // 照課表做的，不算
    { id: 'log-x', source: 'garmin', sourceId: 'abc', date: '2026-12-09' },                            // 代號不是數字，不算
    null,
  ];
  assert.deepEqual(G.garminImportState(logs, []), { lastId: '91000000002', lastDate: '2026-12-05', logs: 2, deleted: [] });
  const gone = [
    { st: 'logs', id: 'log-garmin-91000000007' },        // 刪掉的紀錄：也算匯入過，最新的是它
    { st: 'activities', id: 'garmin-91000000009' },      // 刪掉的活動（可能是跑步）：不往後推，只列在刪掉的
    { st: 'activities', id: 'manual-abc' }, { st: 'plans', id: 'garmin-1' }, {},
  ];
  assert.deepEqual(G.garminImportState(logs, gone), { lastId: '91000000007', lastDate: '2026-12-05', logs: 2, deleted: ['91000000007', '91000000009'] });
});

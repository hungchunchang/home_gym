// activity-format.mjs：課表以外的運動。不連網路；裡面的活動都是編出來的例子。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as F from '../lib/activity-format.mjs';

const TODAY = '2026-12-09';
const check = input => F.validateActivities(input, { today: TODAY });
const one = input => { const r = check(input); assert.deepEqual(r.errors, []); assert.equal(r.activities.length, 1); return r.activities[0]; };

/* Garmin Connect 活動清單裡的一筆（編的） */
const G_RUN = {
  activityId: 90000000001, activityName: '河濱晨跑', startTimeLocal: '2026-12-06 06:31:05', startTimeGMT: '2026-12-05 22:31:05',
  activityType: { typeId: 1, typeKey: 'running', parentTypeId: 17 }, distance: 5012.34, duration: 1834.52, elapsedDuration: 1900.1, movingDuration: 1820.0,
  elevationGain: 23.4, elevationLoss: 21.0, averageHR: 142.0, maxHR: 165.0, calories: 312.6, averageRunningCadenceInStepsPerMinute: 171.3, steps: 5230,
  avgPower: 0, aerobicTrainingEffect: 3.14, anaerobicTrainingEffect: 0.0, activityTrainingLoad: 87.6, averageBikingCadenceInRevPerMinute: null,
};
const G_SWIM = {
  activityId: 90000000002, activityName: '泳池', startTimeLocal: '2026-12-05 19:00:00', activityType: { typeKey: 'lap_swimming' },
  distance: 1000, duration: 1500.4, poolLength: 2500, unitOfPoolLength: { unitKey: 'meter', factor: 100 }, activeLengths: 40, strokes: 812, averageSwolf: 38,
  averageSwimCadenceInStrokesPerMinute: 27, averageHR: 128, steps: 0, averageRunningCadenceInStepsPerMinute: 0,
};
const G_RIDE = { activityId: 90000000003, activityName: '河堤', startTimeLocal: '2026-12-04 07:00:00', activityType: { typeKey: 'road_biking' }, distance: 30500, duration: 4380, elevationGain: 210, averageBikingCadenceInRevPerMinute: 84, averageRunningCadenceInStepsPerMinute: 0, avgPower: 151.6, steps: 0 };
const G_ROW = { activityId: 90000000004, activityName: '划船機', startTimeLocal: '2026-12-03 20:10:00', activityType: { typeKey: 'indoor_rowing' }, distance: 5000, duration: 1320, strokes: 540, avgStrokeCadence: 24.6, avgPower: 120, steps: 0 };

test('匯出的東西', () => {
  assert.deepEqual(Object.keys(F).sort(), ['ACTIVITY_SCHEMA', 'ACTIVITY_TABLE', 'ACTIVITY_TYPES', 'HR_SOURCES', 'LAP_INTENSITIES', 'LAP_MAX', 'MAX_ACTIVITIES', 'TYPE_NAMES', 'WEATHER_FIELDS', 'activitiesFromText', 'activityKey', 'activityOut', 'activitySummary',
    'activitySummaryText', 'activityText', 'activityWrites', 'derivedOf', 'derivedText', 'distanceText', 'durationText', 'fieldDocs', 'fieldsOf', 'garminType', 'pickActivities', 'typeOf', 'validateActivities']);
  assert.equal(F.ACTIVITY_SCHEMA, 'activity/v1');
});

test('那張表：十種運動，每個欄位都有名字、單位、範圍；整張可以變成 JSON 抄走', () => {
  assert.deepEqual(F.ACTIVITY_TYPES, ['running', 'cycling', 'swimming', 'rowing', 'walking', 'hiking', 'strength', 'cardio', 'yoga', 'other']);
  assert.deepEqual(F.TYPE_NAMES, { running: '跑步', cycling: '單車', swimming: '游泳', rowing: '划船', walking: '走路', hiking: '健行', strength: '重訓', cardio: '有氧', yoga: '瑜伽', other: '其他' });
  assert.deepEqual(JSON.parse(JSON.stringify(F.ACTIVITY_TABLE)), F.ACTIVITY_TABLE);
  const extra = t => Object.keys(F.ACTIVITY_TABLE.types[t].fields);
  assert.deepEqual(Object.keys(F.ACTIVITY_TABLE.common), ['movingSec', 'avgHr', 'maxHr', 'calories', 'aerobicTE', 'anaerobicTE', 'trainingLoad', 'rpe', 'feel']);
  for (const t of ['running', 'walking', 'hiking']) assert.deepEqual(extra(t), ['distanceM', 'elevGainM', 'elevLossM', 'avgCadence', 'steps']);
  assert.deepEqual(extra('cycling'), ['distanceM', 'elevGainM', 'elevLossM', 'avgCadence', 'avgPowerW']);
  assert.deepEqual(extra('swimming'), ['distanceM', 'poolLengthM', 'lengths', 'strokes', 'avgStrokeRate', 'avgSwolf']);
  assert.deepEqual(extra('rowing'), ['distanceM', 'strokes', 'avgStrokeRate', 'avgPowerW']);
  assert.deepEqual([extra('strength'), extra('yoga'), extra('cardio'), extra('other')], [[], [], ['distanceM'], ['distanceM']]);
  for (const t of F.ACTIVITY_TYPES) for (const f of Object.values(F.fieldsOf(t))) {
    assert.ok(f.label && typeof f.unit === 'string' && f.min <= f.max && Number.isInteger(f.digits) && /\.$/.test(f.en), JSON.stringify(f));
  }
  assert.equal(F.ACTIVITY_TABLE.types.running.fields.avgCadence.unit, '步／分');
  assert.equal(F.ACTIVITY_TABLE.types.cycling.fields.avgCadence.unit, '轉／分');
  assert.deepEqual(F.ACTIVITY_TYPES.map(t => (F.ACTIVITY_TABLE.types[t].derived || {}).key || null), ['paceSecPerKm', 'speedKmh', 'paceSecPer100m', 'paceSecPer500m', 'paceSecPerKm', 'paceSecPerKm', null, null, null, null]);
  const docs = F.fieldDocs();
  assert.equal(docs.length, 20);
  assert.deepEqual(docs.find(d => d.name === 'avgHr').types, null);
  assert.deepEqual(docs.find(d => d.name === 'avgCadence').types, ['running', 'cycling', 'walking', 'hiking']);
  assert.match(docs.find(d => d.name === 'avgCadence').en, /steps per minute\. For cycling: .*revolutions per minute\./);
});

test('Garmin 的分類是哪一種運動', () => {
  const map = { running: 'running', trail_running: 'running', treadmill_running: 'running', virtual_run: 'running', track_running: 'running', indoor_running: 'running',
    cycling: 'cycling', road_biking: 'cycling', mountain_biking: 'cycling', indoor_cycling: 'cycling', virtual_ride: 'cycling', gravel_cycling: 'cycling', e_bike_fitness: 'cycling',
    lap_swimming: 'swimming', open_water_swimming: 'swimming', rowing: 'rowing', indoor_rowing: 'rowing', rowing_v2: 'rowing', paddling: 'other', kayaking_v2: 'other',
    walking: 'walking', casual_walking: 'walking', hiking: 'hiking', mountaineering: 'hiking', strength_training: 'strength', yoga: 'yoga', pilates: 'yoga',
    indoor_cardio: 'cardio', hiit: 'cardio', elliptical: 'cardio', stair_climbing: 'cardio', fitness_equipment: 'cardio', golf: 'other', '': 'other' };
  for (const [k, v] of Object.entries(map)) assert.equal(F.garminType(k), v, k);
  assert.equal(F.garminType(undefined), 'other');
  assert.deepEqual(['跑步', 'Running', '腳踏車', '划船機', 'trail_running', 'other', '不知道', ''].map(F.typeOf), ['running', 'running', 'cycling', 'rowing', 'running', 'other', null, null]);
});

test('Garmin 活動清單裡的一筆：欄位對過來、四捨五入、沒量到的 0 不留、不是這一種運動的數字不留', () => {
  const r = check([G_RUN]);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.warnings, []); assert.deepEqual(r.kinds, { garmin: 1, row: 0, v1: 0 });
  assert.deepEqual(r.activities[0], { date: '2026-12-06', startedAt: '2026-12-06T06:31:05', type: 'running', title: '河濱晨跑', durationSec: 1835, movingSec: 1820, avgHr: 142, maxHr: 165, calories: 313,
    aerobicTE: 3.1, trainingLoad: 88, distanceM: 5012, elevGainM: 23, elevLossM: 21, avgCadence: 171, steps: 5230, source: 'garmin', sourceId: '90000000001' });
  assert.deepEqual(one(G_SWIM), { date: '2026-12-05', startedAt: '2026-12-05T19:00:00', type: 'swimming', sport: 'lap_swimming', title: '泳池', durationSec: 1500, avgHr: 128,
    distanceM: 1000, poolLengthM: 25, lengths: 40, strokes: 812, avgStrokeRate: 27, avgSwolf: 38, source: 'garmin', sourceId: '90000000002' });
  assert.equal(one({ ...G_SWIM, unitOfPoolLength: undefined }).poolLengthM, 25);                    // 沒有 factor：大於 200 的當作公分
  assert.equal(one({ ...G_SWIM, poolLength: 2286, unitOfPoolLength: { factor: 100 } }).poolLengthM, 22.86);   // 25 碼的池
  assert.equal(one({ ...G_SWIM, poolLength: 50, unitOfPoolLength: undefined }).poolLengthM, 50);
  assert.deepEqual(one(G_RIDE), { date: '2026-12-04', startedAt: '2026-12-04T07:00:00', type: 'cycling', sport: 'road_biking', title: '河堤', durationSec: 4380,
    distanceM: 30500, elevGainM: 210, avgCadence: 84, avgPowerW: 152, source: 'garmin', sourceId: '90000000003' });
  assert.deepEqual(one(G_ROW), { date: '2026-12-03', startedAt: '2026-12-03T20:10:00', type: 'rowing', sport: 'indoor_rowing', title: '划船機', durationSec: 1320,
    distanceM: 5000, strokes: 540, avgStrokeRate: 25, avgPowerW: 120, source: 'garmin', sourceId: '90000000004' });
  // 重訓：只留大家都有的
  assert.deepEqual(one({ activityId: 7, activityName: '', startTimeLocal: '2026-12-02 18:00:00', activityType: { typeKey: 'strength_training' }, duration: 2400, distance: 0, steps: 300, averageHR: 101, calories: 180 }),
    { date: '2026-12-02', startedAt: '2026-12-02T18:00:00', type: 'strength', sport: 'strength_training', title: '重訓', durationSec: 2400, avgHr: 101, calories: 180, source: 'garmin', sourceId: '7' });
});

test('Garmin 單一活動的詳細資料（summaryDTO）、多累和感覺的換算', () => {
  const a = one({ activityId: 90000000009, activityName: '間歇', activityTypeDTO: { typeKey: 'track_running' },
    summaryDTO: { startTimeLocal: '2026-12-01T18:30:00.0', distance: 8000.4, duration: 2700.2, movingDuration: 2600, averageHR: 155, maxHR: 181, calories: 520, elevationGain: 4,
      averageRunCadence: 176.4, trainingEffect: 4.2, anaerobicTrainingEffect: 2.26, activityTrainingLoad: 143, directWorkoutRpe: 70, directWorkoutFeel: 75 } });
  assert.deepEqual(a, { date: '2026-12-01', startedAt: '2026-12-01T18:30:00', type: 'running', sport: 'track_running', title: '間歇', durationSec: 2700, movingSec: 2600, avgHr: 155, maxHr: 181, calories: 520,
    aerobicTE: 4.2, anaerobicTE: 2.3, trainingLoad: 143, rpe: 7, feel: 4, distanceM: 8000, elevGainM: 4, avgCadence: 176, source: 'garmin', sourceId: '90000000009' });
  const feel = v => one({ ...G_RUN, directWorkoutFeel: v, directWorkoutRpe: 100 });
  assert.deepEqual([0, 25, 50, 75, 100].map(v => feel(v).feel), [1, 2, 3, 4, 5]);
  assert.equal(feel(0).rpe, 10);
  assert.equal(one({ ...G_RUN, directWorkoutRpe: 0 }).rpe, undefined);
});

test('底線寫法的一列（存在自己資料庫的那種）', () => {
  const r = check([{ activity_id: 90000000011, date: '2026-11-30', start_local: '2026-11-30 06:10:00', type: 'trail_running', name: '後山', distance_m: 12034.7, duration_s: 5400.9, moving_s: 5100,
    avg_hr: 149, max_hr: 172, avg_cadence: 164, steps: 14760, elev_gain: 612, elev_loss: 608, aerobic_te: 3.9, anaerobic_te: 0, training_load: 201.4, calories: 890, rpe: 60, feel: 50, detail_fetched: 1 }]);
  assert.deepEqual(r.errors, []); assert.deepEqual(r.kinds, { garmin: 0, row: 1, v1: 0 });
  assert.deepEqual(r.activities[0], { date: '2026-11-30', startedAt: '2026-11-30T06:10:00', type: 'running', sport: 'trail_running', title: '後山', durationSec: 5401, movingSec: 5100, avgHr: 149, maxHr: 172, calories: 890,
    aerobicTE: 3.9, trainingLoad: 201, rpe: 6, feel: 3, distanceM: 12035, elevGainM: 612, elevLossM: 608, avgCadence: 164, steps: 14760, source: 'garmin', sourceId: '90000000011' });
  // 只有日期、沒有時間也可以；沒有的欄位（null）不留
  assert.deepEqual(one({ activity_id: 5, date: '2026-11-29', type: 'walking', name: null, distance_m: null, duration_s: 1800, avg_hr: null, rpe: null, feel: null }),
    { date: '2026-11-29', type: 'walking', title: '走路', durationSec: 1800, source: 'garmin', sourceId: '5' });
});

test('自己寫的（activity/v1）：只要種類和多久；日期不寫就是今天', () => {
  assert.deepEqual(one({ type: 'running', durationSec: 1800, distanceM: 5000 }), { date: TODAY, type: 'running', title: '跑步', durationSec: 1800, distanceM: 5000, source: 'manual' });
  assert.deepEqual(one({ type: '游泳', date: '2026-12-08', durationSec: '2400', distanceM: 1200, poolLengthM: 25, lengths: 48, note: ' 自由式為主 ', source: 'Strava', sourceId: '123 45/6' }),
    { date: '2026-12-08', type: 'swimming', title: '游泳', durationSec: 2400, distanceM: 1200, poolLengthM: 25, lengths: 48, note: '自由式為主', source: 'strava', sourceId: '123-45-6' });
  assert.deepEqual(one({ type: 'cycling', start: '2026-12-07 06:00', durationSec: 3600.4, distanceM: 25300, avgPowerW: 148.6, rpe: 6, feel: 4, title: '早上的河堤' }),
    { date: '2026-12-07', startedAt: '2026-12-07T06:00:00', type: 'cycling', title: '早上的河堤', durationSec: 3600, rpe: 6, feel: 4, distanceM: 25300, avgPowerW: 149, source: 'manual' });
  assert.deepEqual(one({ type: 'trail_running', durationSec: 60 }), { date: TODAY, type: 'running', sport: 'trail_running', title: '跑步', durationSec: 60, source: 'manual' });
  assert.equal(one({ type: 'yoga', durationSec: 1800, id: 'my-own_1' }).id, 'my-own_1');
  assert.equal(one({ activities: [{ type: 'other', durationSec: 600, title: '桌球' }] }.activities[0]).title, '桌球');
  assert.equal(check({ activities: [{ type: 'other', durationSec: 600 }, { type: 'walking', durationSec: 900 }] }).activities.length, 2);
});

test('不是那一種運動的數字：不存，列在提醒裡，其他照收', () => {
  const r = check([{ type: 'swimming', date: '2026-12-08', durationSec: 1800, distanceM: 800, steps: 2000, avgCadence: 60, avgPowerW: 100, avgHr: 120 }, { type: 'strength', durationSec: 2400, distanceM: 100 }]);
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.activities, [{ date: '2026-12-08', type: 'swimming', title: '游泳', durationSec: 1800, avgHr: 120, distanceM: 800, source: 'manual' }, { date: TODAY, type: 'strength', title: '重訓', durationSec: 2400, source: 'manual' }]);
  assert.equal(r.warnings.length, 4);
  assert.match(r.warnings[0], /^第 1 筆（2026-12-08 游泳）：游泳的紀錄沒有 /);
  assert.ok(['steps', 'avgCadence', 'avgPowerW'].every(f => r.warnings.some(w => w.includes(` ${f} `))));
  assert.match(r.warnings[3], /^第 2 筆.*重訓的紀錄沒有 distanceM /);
});

test('寫錯的：說是第幾筆、哪一欄；有一筆錯就整批不該存', () => {
  const bad = (item, re) => { const r = check([{ type: 'walking', durationSec: 600 }, item]); assert.equal(r.errors.length, 1, JSON.stringify(r.errors)); assert.match(r.errors[0], re); assert.match(r.errors[0], /^第 2 筆/); assert.equal(r.activities.length, 1); };
  bad({ durationSec: 600 }, /沒有寫 type/);
  bad({ type: '飛行傘', durationSec: 600 }, /type 要是 running、cycling/);
  bad({ type: 'running' }, /沒有寫花了多久（durationSec，秒數）/);
  bad({ type: 'running', durationSec: 0 }, /durationSec 要是大於 0 的秒數/);
  bad({ type: 'running', durationSec: '三十分鐘' }, /durationSec 要是大於 0 的秒數/);
  bad({ type: 'running', durationSec: 600, date: '12/06' }, /date 要寫成 YYYY-MM-DD/);
  bad({ type: 'running', durationSec: 600, date: '2026-12-10' }, /2026-12-10 還沒到/);
  bad({ type: 'running', durationSec: 600, startedAt: '2026-12-06T06:00:00+08:00' }, /startedAt 要寫成當地時間/);
  bad({ type: 'running', durationSec: 600, date: '2026-12-05', startedAt: '2026-12-06T06:00:00' }, /不是同一天/);
  bad({ type: 'running', durationSec: 600, avgHr: 400 }, /avgHr（平均心率，下／分）要是 20 到 260 的數字/);
  bad({ type: 'running', durationSec: 600, rpe: 11 }, /rpe（多累）要是 1 到 10/);
  bad({ type: 'running', durationSec: 600, note: '長'.repeat(2001) }, /note 太長了/);
  bad({ type: 'running', durationSec: 600, source: 'My App!' }, /source 要是一個簡短的英文小寫字/);
  bad('跑步三十分鐘', /不是一筆活動/);
  bad({ activityId: 3, activityName: 'x', activityType: { typeKey: 'running' }, duration: 600 }, /不知道是哪一天的/);
  bad({ activityId: 3, startTimeLocal: '2026-12-01 06:00:00', activityType: { typeKey: 'running' } }, /沒有寫花了多久（秒數）/);
  assert.match(check('abc').errors[0], /請給活動資料/);
  assert.match(check([]).errors[0], /一筆活動都沒有/);
  assert.match(check(Array.from({ length: F.MAX_ACTIVITIES + 1 }, () => ({ type: 'walking', durationSec: 60 }))).errors[0], /一次最多 2000 筆/);
  // Garmin 來的怪數字不擋，只是不留
  assert.deepEqual(one({ ...G_RUN, averageHR: 999, maxHR: 'n/a' }).avgHr, undefined);
});

test('從一段文字讀出來：物件、陣列、包在 ```json 裡、一行一個物件', () => {
  assert.deepEqual(F.activitiesFromText('[{"type":"running"},{"type":"cycling"}]'), [{ type: 'running' }, { type: 'cycling' }]);
  assert.deepEqual(F.activitiesFromText('﻿ {"activities":[{"type":"running"}]} '), { activities: [{ type: 'running' }] });
  assert.deepEqual(F.activitiesFromText('這是我的活動：\n```json\n[{"type":"walking","durationSec":600}]\n```\n謝謝'), [{ type: 'walking', durationSec: 600 }]);
  assert.deepEqual(F.activitiesFromText('{"activity_id":1,"duration_s":60}\n{"activity_id":2,"duration_s":90}\n'), [{ activity_id: 1, duration_s: 60 }, { activity_id: 2, duration_s: 90 }]);
  assert.deepEqual(F.activitiesFromText('抓到 2 筆\n[{"activityId":1}]\n完成'), [{ activityId: 1 }]);
  assert.throws(() => F.activitiesFromText('   '), /內容是空的/);
  assert.throws(() => F.activitiesFromText('沒有東西'), /找不到 JSON/);
  assert.throws(() => F.activitiesFromText('[{"a":1},'), /JSON 語法有錯|找不到 JSON/);
});

test('要寫的整筆資料：代號、新增或蓋掉、一樣的不重寫、本人後來寫的筆記留著', () => {
  const now = new Date('2026-12-09T03:00:00.000Z'), checked = check([G_RUN, G_SWIM, { type: 'walking', date: '2026-12-08', durationSec: 1800, distanceM: 2000 }]).activities;
  const w1 = F.activityWrites(checked, [], now);
  assert.deepEqual(w1.records.map(a => a.id).slice(0, 2), ['garmin-90000000001', 'garmin-90000000002']);
  assert.match(w1.records[2].id, /^act_[a-z0-9]+$/);
  assert.deepEqual([w1.added.length, w1.updated.length, w1.unchanged.length], [3, 0, 0]);
  assert.ok(w1.records.every(a => a.addedAt === '2026-12-09T03:00:00.000Z'));
  assert.deepEqual(Object.keys(w1.records[0]), ['id', 'date', 'startedAt', 'type', 'title', 'durationSec', 'distanceM', 'elevGainM', 'elevLossM', 'avgCadence', 'steps', 'movingSec', 'avgHr', 'maxHr', 'calories', 'aerobicTE', 'trainingLoad', 'source', 'sourceId', 'addedAt']);
  assert.ok(JSON.stringify(w1.records[0]).length < 600);
  // 再上傳一次一模一樣的：都不用寫
  const later = new Date('2026-12-10T03:00:00.000Z'), w2 = F.activityWrites(checked, w1.records, later);
  assert.deepEqual([w2.records.length, w2.added.length, w2.updated.length, w2.unchanged.length], [0, 0, 0, 3]);
  // 本人在網頁上替那一筆寫了筆記和感覺；Garmin 那邊改了名字再上傳：蓋掉，但筆記、感覺、加進來的時間留著
  const mine = w1.records.map(a => (a.id === 'garmin-90000000001' ? { ...a, note: '膝蓋有點緊', feel: 2 } : a));
  const w3 = F.activityWrites(check([{ ...G_RUN, activityName: '河濱晨跑（改名）' }]).activities, mine, later);
  assert.deepEqual([w3.added.length, w3.updated.length, w3.unchanged.length], [0, 1, 0]);
  assert.deepEqual([w3.records[0].id, w3.records[0].title, w3.records[0].note, w3.records[0].feel, w3.records[0].addedAt], ['garmin-90000000001', '河濱晨跑（改名）', '膝蓋有點緊', 2, '2026-12-09T03:00:00.000Z']);
  // 自己講的那一筆：同一天、同一種、一樣久、一樣遠是同一筆（多了心率就是蓋掉）；多久不一樣就是另一筆
  const w4 = F.activityWrites(check([{ type: 'walking', date: '2026-12-08', durationSec: 1800, distanceM: 2000, avgHr: 98 }, { type: 'walking', date: '2026-12-08', durationSec: 1200, distanceM: 2000 }]).activities, w1.records, later);
  assert.deepEqual([w4.added.length, w4.updated.length], [1, 1]);
  assert.equal(w4.updated[0].id, w1.records[2].id);
  assert.equal(w4.updated[0].avgHr, 98);
  // 同一批裡重複的：留後面那一筆
  const w5 = F.activityWrites(check([G_RUN, { ...G_RUN, activityName: '後面那一筆' }]).activities, [], now);
  assert.deepEqual(w5.records.map(a => a.title), ['後面那一筆']);
  // 別的來源有代號的：<來源>-<代號>；自己給 id 的用那個 id
  assert.equal(F.activityWrites(check([{ type: 'running', durationSec: 600, source: 'strava', sourceId: '1234567' }]).activities, [], now).records[0].id, 'strava-1234567');
  assert.equal(F.activityWrites(check([{ id: 'keep-me', type: 'running', durationSec: 600 }]).activities, [], now).records[0].id, 'keep-me');
});

test('挑一段、給出去的樣子、算出來的配速和時速', () => {
  const now = new Date('2026-12-09T03:00:00.000Z');
  const all = F.activityWrites(check([G_RUN, G_SWIM, G_RIDE, G_ROW, { type: 'walking', date: '2026-11-01', durationSec: 1800, distanceM: 2400 }, { type: 'yoga', date: '2026-12-06', startedAt: '2026-12-06T20:00:00', durationSec: 1800 }]).activities, [], now).records;
  const ids = list => list.map(a => a.id.replace('garmin-9000000000', 'g').replace(/^act_.*/, 'act'));
  assert.deepEqual(ids(F.pickActivities(all, { today: TODAY })), ['act', 'g4', 'g3', 'g2', 'g1', 'act']);
  assert.deepEqual(ids(F.pickActivities(all, { days: 5, today: TODAY })), ['g2', 'g1', 'act']);
  assert.deepEqual(ids(F.pickActivities(all, { since: '2026-12-03', until: '2026-12-04', today: TODAY })), ['g4', 'g3']);
  assert.deepEqual(ids(F.pickActivities(all, { type: 'swimming', today: TODAY })), ['g2']);
  const out = Object.fromEntries(all.map(a => [a.type, F.activityOut(a)]));
  assert.deepEqual(Object.keys(out.running).slice(0, 4), ['id', 'date', 'weekday', 'startedAt']);
  assert.equal(out.running.weekday, '週日');
  assert.deepEqual([out.running.paceSecPerKm, out.cycling.speedKmh, out.swimming.paceSecPer100m, out.rowing.paceSecPer500m, out.walking.paceSecPerKm], [366, 25.1, 150, 132, 750]);
  assert.ok(!('paceSecPerKm' in out.yoga) && !('speedKmh' in out.running));
  assert.deepEqual(F.derivedOf({ type: 'running', durationSec: 1800 }), {});
  assert.ok(!('paceSecPerKm' in all[0]), '算出來的不存');
  assert.deepEqual([F.derivedText(out.running), F.derivedText(out.cycling), F.derivedText(out.swimming), F.derivedText(out.rowing), F.derivedText(out.yoga)], ['配速 6:06／公里', '時速 25.1 公里／小時', '配速 2:30／100 公尺', '配速 2:12／500 公尺', '']);
  assert.equal(F.activityText(all.find(a => a.type === 'running')), '- 2026-12-06（週日）跑步　河濱晨跑　30:35　5.01 公里　配速 6:06／公里　平均心率 142');
  assert.equal(F.activityText({ date: '2026-12-06', type: 'yoga', title: '瑜伽', durationSec: 3900, note: '很放鬆\n睡前做' }), '- 2026-12-06（週日）瑜伽　1:05:00　筆記：很放鬆 睡前做');
  assert.deepEqual([F.durationText(59), F.durationText(3599.6), F.distanceText(800), F.distanceText(21097), F.distanceText(0)], ['0:59', '1:00:00', '800 公尺', '21.1 公里', '']);
});

test('最近幾週的整理', () => {
  const now = new Date('2026-12-09T03:00:00.000Z');
  const all = F.activityWrites(check([G_RUN, G_SWIM, G_RIDE, G_ROW, { type: 'running', date: '2026-12-08', durationSec: 1200, distanceM: 3000 }, { type: 'walking', date: '2026-11-01', durationSec: 1800, distanceM: 2400 }]).activities, [], now).records;
  const s = F.activitySummary(all, { weeks: 2, today: TODAY });
  assert.deepEqual([s.count, s.durationSec, s.distanceM], [5, 1835 + 1500 + 4380 + 1320 + 1200, 5012 + 1000 + 30500 + 5000 + 3000]);
  assert.deepEqual(Object.keys(s.byType), ['running', 'cycling', 'swimming', 'rowing']);
  assert.deepEqual(s.byType.running, { count: 2, durationSec: 3035, distanceM: 8012 });
  assert.deepEqual(s.weeks.map(w => [w.weekOf, w.count]), [['2026-11-30', 4], ['2026-12-07', 1]]);
  assert.deepEqual(s.weeks[1].byType, { running: { count: 1, durationSec: 1200, distanceM: 3000 } });
  assert.equal(F.activitySummary([], { weeks: 4, today: TODAY }).count, 0);
  assert.equal(F.activitySummaryText(s), ['其他運動', '- 總共 5 次、2:50:35、44.51 公里', '- 2026-11-30 那一週：跑步 1 次、30:35、5.01 公里；單車 1 次、1:13:00、30.5 公里；游泳 1 次、25:00、1 公里；划船 1 次、22:00、5 公里', '- 2026-12-07 那一週：跑步 1 次、20:00、3 公里'].join('\n'));
});

/* ---------- 每一圈、天氣、心率從哪裡量的 ---------- */
const G_LAPS = { lapDTOs: [
  { distance: 1000, duration: 418.2, averageHR: 130, maxHR: 138, averageRunCadence: 142, elevationGain: 3, elevationLoss: 0, intensityType: 'WARMUP' },
  { distance: 600, duration: 163.4, averageHR: 163, averageRunCadence: 169, intensityType: 'INTERVAL', averagePower: 0 },
  { distance: 0, duration: 90, averageHR: 141, intensityType: 'RECOVERY' },
  { distance: 900, duration: 0, averageHR: 150 },   // 沒有時間：不留
] };
test('Garmin 的 lapDTOs 變成每一圈；沒量到的 0 不留、沒有時間的那一圈不留', () => {
  const a = one({ ...G_RUN, ...G_LAPS });
  assert.deepEqual(a.laps, [
    { durationSec: 418, distanceM: 1000, avgHr: 130, maxHr: 138, avgCadence: 142, elevGainM: 3, intensity: 'warmup' },
    { durationSec: 163, distanceM: 600, avgHr: 163, avgCadence: 169, intensity: 'interval' },
    { durationSec: 90, avgHr: 141, intensity: 'recovery' },
  ]);
  assert.deepEqual(one({ ...G_RUN, lapDTOs: { lapDTOs: G_LAPS.lapDTOs.slice(0, 1) } }).laps.length, 1);   // splits 端點原樣（包在 { lapDTOs } 裡）
});
test('天氣、心率從哪裡量的：收好的就存；activity/v1 寫錯要說，Garmin 的就不留', () => {
  const a = one({ ...G_RUN, weather: { tempC: 24.64, dewC: 21.2, humidity: 81, windMs: 2.24, station: '466920 臺北', source: 'cwa', extra: 1 }, hrSource: 'STRAP' });
  assert.deepEqual(a.weather, { tempC: 24.6, dewC: 21.2, humidity: 81, windMs: 2.2, station: '466920 臺北', source: 'cwa' });
  assert.equal(a.hrSource, 'strap');
  assert.equal(one({ ...G_RUN, hrSource: 'chest', weather: { tempC: 99 } }).hrSource, undefined);
  const r = check({ type: 'running', date: TODAY, durationSec: 600, hrSource: 'chest', weather: { dewC: 10 }, laps: [{ durationSec: 'x' }, 5] });
  assert.equal(r.activities.length, 0);
  assert.ok(r.errors.some(e => /hrSource/.test(e)) && r.errors.some(e => /weather 至少要有 tempC/.test(e)) && r.errors.some(e => /laps 第 1 圈的 durationSec/.test(e)) && r.errors.some(e => /laps 第 2 圈不是一個物件/.test(e)), r.errors);
  assert.ok(check({ type: 'running', date: TODAY, durationSec: 600, laps: 'x' }).errors.some(e => /laps 要是/.test(e)));
  assert.ok(check({ type: 'running', date: TODAY, durationSec: 600, laps: Array(F.LAP_MAX + 1).fill({ durationSec: 1 }) }).errors.some(e => /最多/.test(e)));
});
test('再傳一次只有總結的同一筆：每一圈、天氣、心率從哪裡量的留著；給出去預設只說幾圈', () => {
  const first = F.activityWrites([one({ ...G_RUN, ...G_LAPS, hrSource: 'strap', weather: { tempC: 22 } })], [], new Date('2026-12-09T00:00:00Z')).records[0];
  const again = F.activityWrites([one(G_RUN)], [first], new Date('2026-12-10T00:00:00Z'));
  assert.equal(again.unchanged.length, 1);
  const out = F.activityOut(first);
  assert.equal(out.lapCount, 3); assert.equal(out.laps, undefined); assert.equal(out.hrSource, 'strap');
  assert.equal(F.activityOut(first, { laps: true }).laps.length, 3);
  assert.match(F.activityText(first), /平均心率 142（胸帶）　22°C　3 圈/);
});

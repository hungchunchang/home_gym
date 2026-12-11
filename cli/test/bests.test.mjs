// bests.mjs：個人最佳。不連網路；裡面的活動和訓練紀錄都是編出來的例子。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../lib/bests.mjs';
import { ACTIVITY_TYPES, derivedOf } from '../lib/activity-format.mjs';

let seq = 0;
const act = (type, date, durationSec, extra = {}) => ({ id: extra.id || `act_${++seq}`, date, type, title: '編的', durationSec, source: 'manual', ...extra });
const group = (b, type) => b.activities.find(g => g.type === type);
const row = (b, type, key) => { const g = group(b, type); return g ? g.rows.find(r => r.key === key) : undefined; };
const keys = (b, type) => (group(b, type) || { rows: [] }).rows.map(r => r.key);

/* 訓練紀錄的一筆（跟網頁存的樣子一樣，只留算最佳會看的欄位） */
const set = (o) => ({ startedAt: null, endedAt: null, elapsedSec: 0, reps: null, durationSec: null, weightKg: 0, ...o });
const item = (exerciseId, name, sets, extra = {}) => ({ exerciseId, name, planned: {}, done: true, skipped: false, sets, note: '', ...extra });
const log = (id, date, items, extra = {}) => ({ id, planId: 'p1', sessionId: 's1', planTitle: '編的課表', sessionTitle: 'A', date, startedAt: date + 'T08:00:00.000Z', endedAt: date + 'T09:00:00.000Z', status: 'done', note: '', items, ...extra });
const st = (b, id) => b.strength.find(s => s.exerciseId === id);

test('沒有紀錄：兩邊都是空的，文字版說還沒有', () => {
  for (const input of [undefined, {}, { logs: [], activities: [] }, { logs: null, activities: null }]) {
    const b = B.bestsOf(input);
    assert.deepEqual(b, { activities: [], strength: [] });
    assert.equal(B.bestsText(b), '（還沒有可以算個人最佳的紀錄）');
    const h = B.bestHolders(b);
    assert.equal(h.activities.size, 0); assert.equal(h.strength.size, 0);
  }
});

test('跑步：最長距離、最久，和用整次活動估的 5 公里、10 公里、半馬、全馬', () => {
  const runs = [
    act('running', '2026-09-01', 1500, { id: 'r5a', distanceM: 5000 }),            // 5:00／公里
    act('running', '2026-09-08', 1560, { id: 'r5b', distanceM: 5300 }),            // 4:54／公里 → 5 公里 24:32
    act('running', '2026-09-15', 3300, { id: 'r10', distanceM: 10400 }),           // 10 公里 52:53
    act('running', '2026-10-01', 7600, { id: 'rH', distanceM: 21300 }),            // 半馬
    act('running', '2026-11-02', 16000, { id: 'rF', distanceM: 42500 }),           // 全馬，也是最長、最久
    act('running', '2026-11-20', 900, { id: 'r3', distanceM: 3000 }),              // 太短：不進任何一個距離
  ];
  const b = B.bestsOf({ activities: runs });
  assert.deepEqual(b.activities.map(g => [g.type, g.name]), [['running', '跑步']]);
  assert.deepEqual(keys(b, 'running'), ['longestDistance', 'longestTime', 'fastest5k', 'fastest10k', 'fastestHalf', 'fastestFull']);
  assert.deepEqual(row(b, 'running', 'longestDistance'), { key: 'longestDistance', label: '最長距離', text: '42.5 公里', value: 42500, date: '2026-11-02', id: 'rF' });
  assert.deepEqual(row(b, 'running', 'longestTime'), { key: 'longestTime', label: '最久', text: '4:26:40', value: 16000, date: '2026-11-02', id: 'rF' });
  assert.deepEqual(row(b, 'running', 'fastest5k'), { key: 'fastest5k', label: '5 公里最快', text: '24:32', value: Math.round(1560 / 5300 * 5000), date: '2026-09-08', id: 'r5b' });
  assert.deepEqual(row(b, 'running', 'fastest10k'), { key: 'fastest10k', label: '10 公里最快', text: '52:53', value: Math.round(3300 / 10400 * 10000), date: '2026-09-15', id: 'r10' });
  assert.equal(row(b, 'running', 'fastestHalf').id, 'rH');
  assert.equal(row(b, 'running', 'fastestHalf').value, Math.round(7600 / 21300 * 21097.5));
  assert.equal(row(b, 'running', 'fastestHalf').label, '半程馬拉松最快');
  assert.equal(row(b, 'running', 'fastestFull').id, 'rF');
  assert.equal(row(b, 'running', 'fastestFull').label, '全程馬拉松最快');
  assert.equal(row(b, 'running', 'fastestFull').text, '4:24:45');
});

test('距離的範圍是目標的 1 到 1.08 倍，兩頭都算；差一公尺就不算', () => {
  const only = (distanceM, sec = 1500) => B.bestsOf({ activities: [act('running', '2026-10-01', sec, { distanceM })] });
  assert.ok(row(only(5000), 'running', 'fastest5k'));
  assert.ok(row(only(5400), 'running', 'fastest5k'));
  assert.equal(row(only(4999), 'running', 'fastest5k'), undefined);
  assert.equal(row(only(5401), 'running', 'fastest5k'), undefined);
  assert.ok(row(only(10000), 'running', 'fastest10k'));
  assert.ok(row(only(10800), 'running', 'fastest10k'));
  assert.equal(row(only(10801), 'running', 'fastest10k'), undefined);
  assert.equal(row(only(9999), 'running', 'fastest10k'), undefined);
  assert.equal(row(only(21097), 'running', 'fastestHalf'), undefined);
  assert.ok(row(only(21098), 'running', 'fastestHalf'));
  assert.ok(row(only(22785), 'running', 'fastestHalf'));          // 21097.5 × 1.08 = 22785.3
  assert.equal(row(only(22786), 'running', 'fastestHalf'), undefined);
  assert.ok(row(only(42195), 'running', 'fastestFull'));
  assert.ok(row(only(45570), 'running', 'fastestFull'));          // 42195 × 1.08 = 45570.6
  assert.equal(row(only(45571), 'running', 'fastestFull'), undefined);
  // 沒有這樣的一次，就沒有那一列（其他列照樣有）
  assert.deepEqual(keys(only(7000), 'running'), ['longestDistance', 'longestTime']);
  // 範圍裡挑的是配速最快的，不是時間最短的：5.4 公里跑 27:00（5:00／公里）贏 5 公里跑 25:30（5:06／公里）
  const b = B.bestsOf({ activities: [act('running', '2026-10-01', 1530, { id: 'slow', distanceM: 5000 }), act('running', '2026-10-02', 1620, { id: 'fast', distanceM: 5400 })] });
  assert.equal(row(b, 'running', 'fastest5k').id, 'fast');
  assert.equal(row(b, 'running', 'fastest5k').text, '25:00');
});

test('一樣好的時候，比較早的那一次是最佳；輸入的順序不影響結果', () => {
  const a = act('running', '2026-10-05', 1500, { id: 'later', distanceM: 5000 });
  const c = act('running', '2026-10-01', 1500, { id: 'earlier', distanceM: 5000 });
  const d = act('running', '2026-10-01', 1500, { id: 'same-day-later', distanceM: 5000, startedAt: '2026-10-01T18:00:00' });
  const e = act('running', '2026-10-01', 1500, { id: 'same-day-morning', distanceM: 5000, startedAt: '2026-10-01T06:00:00' });
  for (const list of [[a, c], [c, a]]) {
    const b = B.bestsOf({ activities: list });
    for (const r of group(b, 'running').rows) assert.equal(r.id, 'earlier', r.key);
  }
  // 同一天：沒有寫幾點的排在有寫的前面，有寫的照時間
  for (const list of [[d, e], [e, d]]) assert.equal(row(B.bestsOf({ activities: list }), 'running', 'longestDistance').id, 'same-day-morning');
  assert.deepEqual(B.bestsOf({ activities: [a, c, d, e] }), B.bestsOf({ activities: [e, d, c, a] }));
  // 後來真的比較好，才換人
  const better = act('running', '2026-10-09', 1499, { id: 'better', distanceM: 5000 });
  const b2 = B.bestsOf({ activities: [a, c, better] });
  assert.equal(row(b2, 'running', 'fastest5k').id, 'better');
  assert.equal(row(b2, 'running', 'longestTime').id, 'earlier');
});

test('每一種運動各有哪幾列：單車、游泳、划船、走路、健行，其他的只有最久', () => {
  const list = [
    act('cycling', '2026-08-15', 7200, { id: 'c1', distanceM: 62000, elevGainM: 300 }),    // 31 公里／小時
    act('cycling', '2026-08-20', 3600, { id: 'c2', distanceM: 33500, elevGainM: 820 }),    // 33.5 公里／小時，爬最多
    act('cycling', '2026-08-25', 300, { id: 'c3', distanceM: 4900 }),                       // 很快但不到 5 公里：不算時速
    act('swimming', '2026-07-01', 1500, { id: 's1', distanceM: 1000 }),                     // 2:30／100 公尺
    act('swimming', '2026-07-08', 880, { id: 's2', distanceM: 800 }),                       // 1:50／100 公尺
    act('swimming', '2026-07-09', 100, { id: 's3', distanceM: 150 }),                       // 不到 200 公尺：不算
    act('rowing', '2026-06-01', 1260, { id: 'w1', distanceM: 5000 }),                       // 2:06／500 公尺
    act('rowing', '2026-06-03', 100, { id: 'w2', distanceM: 499 }),                         // 不到 500 公尺：不算
    act('walking', '2026-05-01', 3600, { id: 'k1', distanceM: 4200, elevGainM: 50 }),
    act('hiking', '2026-04-01', 18000, { id: 'h1', distanceM: 11000, elevGainM: 950 }),
    act('hiking', '2026-04-08', 20000, { id: 'h2', distanceM: 9000, elevGainM: 1200 }),
    act('strength', '2026-03-01', 2700, { id: 'g1' }),
    act('cardio', '2026-03-02', 1800, { id: 'o1', distanceM: 3000 }),
    act('yoga', '2026-03-03', 3600, { id: 'y1' }),
    act('other', '2026-03-04', 600, { id: 'x1', distanceM: 100 }),
  ];
  const b = B.bestsOf({ activities: list });
  assert.deepEqual(b.activities.map(g => g.type), ACTIVITY_TYPES.filter(t => t !== 'running'));   // 照固定的順序；沒有紀錄的跑步不出現
  assert.deepEqual(keys(b, 'cycling'), ['longestDistance', 'longestTime', 'fastestSpeed', 'mostClimb']);
  assert.deepEqual(row(b, 'cycling', 'fastestSpeed'), { key: 'fastestSpeed', label: '最快時速', text: '33.5 公里／小時', value: 33.5, date: '2026-08-20', id: 'c2' });
  assert.equal(row(b, 'cycling', 'fastestSpeed').value, derivedOf(list[1]).speedKmh);
  assert.deepEqual(row(b, 'cycling', 'mostClimb'), { key: 'mostClimb', label: '最多爬升', text: '820 公尺', value: 820, date: '2026-08-20', id: 'c2' });
  assert.equal(row(b, 'cycling', 'longestDistance').text, '62 公里');
  assert.deepEqual(keys(b, 'swimming'), ['longestDistance', 'longestTime', 'fastest100m']);
  assert.deepEqual(row(b, 'swimming', 'fastest100m'), { key: 'fastest100m', label: '每 100 公尺最快', text: '1:50', value: 110, date: '2026-07-08', id: 's2' });
  assert.equal(row(b, 'swimming', 'fastest100m').value, derivedOf(list[4]).paceSecPer100m);
  assert.equal(row(b, 'swimming', 'longestDistance').text, '1 公里');
  assert.deepEqual(keys(b, 'rowing'), ['longestDistance', 'longestTime', 'fastest500m']);
  assert.deepEqual(row(b, 'rowing', 'fastest500m'), { key: 'fastest500m', label: '每 500 公尺最快', text: '2:06', value: 126, date: '2026-06-01', id: 'w1' });
  assert.deepEqual(keys(b, 'walking'), ['longestDistance', 'longestTime']);
  assert.deepEqual(keys(b, 'hiking'), ['longestDistance', 'longestTime', 'mostClimb']);
  assert.equal(row(b, 'hiking', 'longestDistance').id, 'h1');
  assert.equal(row(b, 'hiking', 'longestTime').id, 'h2');
  assert.equal(row(b, 'hiking', 'mostClimb').id, 'h2');
  for (const t of ['strength', 'cardio', 'yoga', 'other']) assert.deepEqual(keys(b, t), ['longestTime'], t);
  assert.deepEqual(group(b, 'yoga'), { type: 'yoga', name: '瑜伽', rows: [{ key: 'longestTime', label: '最久', text: '1:00:00', value: 3600, date: '2026-03-03', id: 'y1' }] });
  for (const t of ACTIVITY_TYPES) assert.deepEqual(B.bestRowsOf(t).map(r => r.key).filter(k => keys(b, t).includes(k) || t === 'running'), t === 'running' ? B.bestRowsOf(t).map(r => r.key) : keys(b, t), t);
});

test('少了數字的那一列就沒有；壞掉的紀錄不會讓整個算不出來', () => {
  const b = B.bestsOf({ activities: [
    act('cycling', '2026-08-01', 3600, { id: 'nodist' }),                         // 沒有距離：只有最久
    act('swimming', '2026-08-02', 0, { id: 'zero', distanceM: 400 }),             // 沒有時間：只有最長距離
    null, {}, { id: 'x', type: 'running' }, { id: 'y', date: '2026-08-03', type: 'flying', durationSec: 60 }, act('hiking', '2026-08-04', 'abc', { id: 'bad', distanceM: -5, elevGainM: 'x' }),
  ] });
  assert.deepEqual(keys(b, 'cycling'), ['longestTime']);
  assert.deepEqual(keys(b, 'swimming'), ['longestDistance']);
  assert.deepEqual(b.activities.map(g => g.type), ['cycling', 'swimming']);
});

test('訓練動作：有負重看最重（一樣重看做比較多的），沒有負重看一組最多幾下，計時的看撐最久', () => {
  const logs = [
    log('L1', '2026-12-01', [
      item('chair-stand', '椅上坐站', [set({ reps: 8, weightKg: 5 }), set({ reps: 10, weightKg: 5 }), set({ reps: 6, weightKg: 4 })]),
      item('crab-walk', '彈力帶螃蟹側走', [set({ reps: 8 }), set({ reps: 12 }), set({ reps: 10 })]),
      item('plank', '棒式', [set({ durationSec: 30 }), set({ durationSec: 45 })]),
    ]),
    log('L2', '2026-12-05', [
      item('chair-stand', '椅上坐站', [set({ reps: 12, weightKg: 2.5 }), set({ reps: 10, weightKg: 5 })]),   // 平了 5 公斤 × 10 下：比較早的那一次留著
      item('crab-walk', '彈力帶螃蟹側走', [set({ reps: 12 })]),
      item('plank', '棒式', [set({ durationSec: 45 })]),
      item('carry', '農夫走路', [set({ durationSec: 40, weightKg: 8 }), set({ durationSec: 60, weightKg: 8 })]),
    ]),
  ];
  const b = B.bestsOf({ logs });
  assert.deepEqual(st(b, 'chair-stand'), { exerciseId: 'chair-stand', name: '椅上坐站', group: 'chair-stand', ids: ['chair-stand'], names: ['椅上坐站'], kind: 'weight', text: '5 公斤 × 10 下', value: 5, reps: 10, date: '2026-12-01', logId: 'L1' });
  assert.deepEqual(st(b, 'crab-walk'), { exerciseId: 'crab-walk', name: '彈力帶螃蟹側走', group: 'crab-walk', ids: ['crab-walk'], names: ['彈力帶螃蟹側走'], kind: 'reps', text: '12 下', value: 12, date: '2026-12-01', logId: 'L1' });
  assert.deepEqual(st(b, 'plank'), { exerciseId: 'plank', name: '棒式', group: 'plank', ids: ['plank'], names: ['棒式'], kind: 'time', text: '45 秒', value: 45, date: '2026-12-01', logId: 'L1' });
  assert.deepEqual(st(b, 'carry'), { exerciseId: 'carry', name: '農夫走路', group: 'carry', ids: ['carry'], names: ['農夫走路'], kind: 'weight', text: '8 公斤 × 60 秒', value: 8, durationSec: 60, date: '2026-12-05', logId: 'L2' });
  assert.deepEqual(b.strength.map(s => s.name), b.strength.map(s => s.name).slice().sort((x, y) => x.localeCompare(y, 'zh-Hant')));
  assert.equal(b.strength.length, 4);
  // 後來更重（就算下數少）、或一樣重但做比較多，才換
  const more = [...logs, log('L3', '2026-12-08', [item('chair-stand', '椅上坐站', [set({ reps: 3, weightKg: 7.5 })]), item('crab-walk', '彈力帶螃蟹側走', [set({ reps: 13 })])])];
  const b2 = B.bestsOf({ logs: more.slice().reverse() });
  assert.equal(st(b2, 'chair-stand').text, '7.5 公斤 × 3 下'); assert.equal(st(b2, 'chair-stand').logId, 'L3');
  assert.equal(st(b2, 'crab-walk').text, '13 下');
  const same = [...logs, log('L4', '2026-12-08', [item('chair-stand', '椅上坐站', [set({ reps: 11, weightKg: 5 })])])];
  assert.deepEqual([st(B.bestsOf({ logs: same }), 'chair-stand').text, st(B.bestsOf({ logs: same }), 'chair-stand').logId], ['5 公斤 × 11 下', 'L4']);
});

test('訓練動作：只算做完的訓練和真的有記到的組；跳過的不算，補記的算', () => {
  const logs = [
    log('A', '2026-11-01', [item('squat', '深蹲', [set({ reps: 30 })])], { status: 'active' }),                         // 還在進行中
    log('B', '2026-11-02', [item('squat', '深蹲', [set({ reps: 25 })], { skipped: true })]),                             // 跳過
    log('C', '2026-11-03', [item('squat', '深蹲', [set({ reps: 0 }), set({ reps: null }), set({})]), item('bridge', '橋式', [])]),   // 沒有記到東西
    log('D', '2026-11-04', [item('squat', '深蹲', [set({ reps: 15 })])], { backfilled: true }),                          // 補記的
    log('E', '2026-11-05', [item('squat', '深蹲', [set({ reps: 12 })])]),
    { id: 'F', date: '2026-11-06', status: 'done' }, null, log('G', '', [item('squat', '深蹲', [set({ reps: 99 })])]),   // 壞掉的
  ];
  const b = B.bestsOf({ logs });
  assert.deepEqual(b.strength, [{ exerciseId: 'squat', name: '深蹲', group: 'squat', ids: ['squat'], names: ['深蹲'], kind: 'reps', text: '15 下', value: 15, date: '2026-11-04', logId: 'D' }]);
});

test('groupOf：同一組的動作一起比，最佳只有一列；名稱用最近一次記的，算在一起的動作和名稱另外列', () => {
  const logs = [
    log('L1', '2026-11-01', [item('squat', '深蹲', [set({ reps: 8, weightKg: 60 }), set({ reps: 6, weightKg: 65 })]), item('bench', '臥推', [set({ reps: 8, weightKg: 50 })])]),
    log('L2', '2026-11-10', [item('bsq', '背蹲舉', [set({ reps: 3, weightKg: 75 })])]),
    log('L3', '2026-11-20', [item('squat', '深蹲', [set({ reps: 6, weightKg: 70 })])]),
  ];
  const G = { squat: 'ex_41a4ea47d3', bsq: 'ex_41a4ea47d3' }, groupOf = id => G[id] || null;   // 沒有組的（null）就是動作自己
  const b = B.bestsOf({ logs, groupOf });
  assert.equal(b.strength.length, 2);
  assert.deepEqual(b.strength.find(s => s.group === 'ex_41a4ea47d3'), { exerciseId: 'bsq', name: '深蹲', group: 'ex_41a4ea47d3', ids: ['squat', 'bsq'], names: ['深蹲', '背蹲舉'], kind: 'weight', text: '75 公斤 × 3 下', value: 75, reps: 3, date: '2026-11-10', logId: 'L2' });
  assert.equal(b.strength.find(s => s.group === 'bench').exerciseId, 'bench');
  assert.ok(B.bestHolders(b).strength.has(B.strengthKey('L2', 'bsq')));   // 那一天的星掛在真的做那一組的動作上
  assert.ok(B.bestsText(b).includes('- 深蹲（也算：背蹲舉）　75 公斤 × 3 下　2026-11-10'));
  assert.equal(B.bestsOf({ logs }).strength.length, 3, '沒給 groupOf：一個動作一列');
  // 名稱是紀錄裡給的（groupOf 第二個參數）
  const seen = []; B.bestsOf({ logs, groupOf: (id, name) => { seen.push([id, name]); return null; } });
  assert.deepEqual(seen, [['squat', '深蹲'], ['bench', '臥推'], ['bsq', '背蹲舉'], ['squat', '深蹲']]);
});

test('自訂的最佳：N 下最重、N 公斤最多下、一次總量、多遠最快；同一組的動作一起算；還沒有紀錄的 text 是 null；壞掉的不算', () => {
  const logs = [
    log('a', '2026-11-01', [item('sq', '深蹲', [set({ reps: 5, weightKg: 60 }), set({ reps: 5, weightKg: 60 }), set({ reps: 3, weightKg: 70 }), set({ durationSec: 30, weightKg: 90 })])]),
    log('b', '2026-11-05', [item('bsq', '背蹲舉', [set({ reps: 6, weightKg: 65 }), set({ reps: 8, weightKg: 55 })])]),
    log('c', '2026-11-08', [item('sq', '深蹲', [set({ reps: 6, weightKg: 65 })])]),   // 平了 65 × 6：比較早的那一次留著
    log('d', '2026-11-09', [item('sq', '深蹲', [set({ reps: 20, weightKg: 100 })])], { status: 'active' }),   // 沒做完的不算
  ];
  const acts = [act('running', '2026-11-03', 960, { id: 'r1', distanceM: 3050 }), act('running', '2026-11-04', 1000, { id: 'r2', distanceM: 3100 }), act('cycling', '2026-11-04', 600, { id: 'c1', distanceM: 3000 })];
  const G = { sq: 'k', bsq: 'k' };
  const custom = { v: 1, items: [{ id: 'a1', m: 'weightFor', ex: 'sq', n: 5 }, { id: 'a2', m: 'repsAt', ex: 'sq', n: 60 }, { id: 'a3', m: 'volume', ex: 'sq' }, { id: 'a4', m: 'fastest', sport: 'running', n: 3000 },
    { id: 'a5', m: 'fastest', sport: 'running', n: 21000 }, { id: 'a1', m: 'volume', ex: 'x' }, { id: 'bad', m: 'max', ex: 'sq' }, { id: 'a6', m: 'weightFor', ex: 'sq', n: 0 }] };
  const b = B.bestsOf({ logs, activities: acts, exercises: [{ id: 'sq', name: '深蹲' }], groupOf: id => G[id] || null, custom });
  assert.deepEqual(b.custom, [
    { id: 'a1', m: 'weightFor', ex: 'sq', n: 5, label: '5 下最重', name: '深蹲', text: '65 公斤 × 6 下', value: 65, reps: 6, date: '2026-11-05', logId: 'b', exerciseId: 'bsq' },
    { id: 'a2', m: 'repsAt', ex: 'sq', n: 60, label: '60 公斤最多幾下', name: '深蹲', text: '6 下', value: 6, weightKg: 65, date: '2026-11-05', logId: 'b', exerciseId: 'bsq' },
    { id: 'a3', m: 'volume', ex: 'sq', label: '一次總量最多', name: '深蹲', text: '830 公斤', value: 830, date: '2026-11-05', logId: 'b', exerciseId: 'bsq' },
    { id: 'a4', m: 'fastest', sport: 'running', n: 3000, label: '3 公里最快', name: '跑步', text: '15:44', value: 944, date: '2026-11-03', actId: 'r1' },
    { id: 'a5', m: 'fastest', sport: 'running', n: 21000, label: '21 公里最快', name: '跑步', text: null, value: null },
  ]);
  assert.ok(!('custom' in B.bestsOf({ logs })), '沒給 custom 就沒有那一項');
  assert.deepEqual(B.bestsOf({ logs, custom: null }).custom, []);
  const t = B.bestsText(b);
  assert.ok(t.includes('自訂\n- 深蹲 5 下最重　65 公斤 × 6 下　2026-11-05\n') && t.includes('- 跑步 21 公里最快　（還沒有）'));
  assert.deepEqual(B.customOf({ v: 1, items: Array.from({ length: 60 }, (_, i) => ({ id: 'x' + i, m: 'volume', ex: 'sq' })) }).items.length, B.CUSTOM_MAX);
  assert.deepEqual(B.customOf({ v: 1, items: [{ id: 'a', m: 'repsAt', ex: 'sq', n: 62.5 }, { id: 'b', m: 'fastest', sport: 'yoga', n: 3000 }, { id: 'c', m: 'weightFor', ex: 'sq', n: 5.4 }] }).items,
    [{ id: 'a', m: 'repsAt', ex: 'sq', n: 62.5 }, { id: 'c', m: 'weightFor', ex: 'sq', n: 5 }]);
});

test('訓練動作的名字：用紀錄自己的；紀錄沒有名字才查動作庫，再沒有就用 id', () => {
  const logs = [log('L', '2026-10-01', [item('a', '', [set({ reps: 5 })]), item('b', undefined, [set({ reps: 5 })]), item('c', '紀錄上的名字', [set({ reps: 5 })])])];
  const names = ex => Object.fromEntries(B.bestsOf({ logs, exercises: ex }).strength.map(s => [s.exerciseId, s.name]));
  assert.deepEqual(names(undefined), { a: 'a', b: 'b', c: '紀錄上的名字' });
  const lib = [{ id: 'a', name: '動作庫的 A' }, { id: 'c', name: '動作庫的 C' }];
  assert.deepEqual(names(lib), { a: '動作庫的 A', b: 'b', c: '紀錄上的名字' });
  assert.deepEqual(names(new Map(lib.map(e => [e.id, e]))), { a: '動作庫的 A', b: 'b', c: '紀錄上的名字' });
  assert.deepEqual(names({ a: { name: '動作庫的 A' } }), { a: '動作庫的 A', b: 'b', c: '紀錄上的名字' });
});

test('bestHolders：現在保持著最佳的是哪幾筆（網頁用來做記號）', () => {
  const b = B.bestsOf({
    activities: [act('running', '2026-09-01', 1500, { id: 'r1', distanceM: 5000 }), act('running', '2026-09-02', 1400, { id: 'r2', distanceM: 3000 }), act('yoga', '2026-09-03', 600, { id: 'y1' })],
    logs: [log('L1', '2026-12-01', [item('plank', '棒式', [set({ durationSec: 45 })]), item('squat', '深蹲', [set({ reps: 10 })])]), log('L2', '2026-12-02', [item('squat', '深蹲', [set({ reps: 12 })])])],
  });
  const h = B.bestHolders(b);
  assert.deepEqual([...h.activities.keys()].sort(), ['r1', 'y1']);
  assert.deepEqual(h.activities.get('r1'), ['最長距離', '最久', '5 公里最快']);
  assert.deepEqual(h.activities.get('y1'), ['最久']);
  assert.equal(h.activities.has('r2'), false);
  assert.equal(B.strengthKey('L1', 'plank'), 'L1|plank');
  assert.deepEqual([...h.strength.entries()].sort(), [['L1|plank', '45 秒'], ['L2|squat', '12 下']]);
  assert.equal(h.strength.has(B.strengthKey('L1', 'squat')), false);
  const none = B.bestHolders(undefined);
  assert.equal(none.activities.size + none.strength.size, 0);
});

test('bestsText：一種運動一段，一列一行；最後是訓練動作', () => {
  const b = B.bestsOf({
    activities: [act('running', '2026-10-12', 1490, { id: 'r1', distanceM: 5000 }), act('cycling', '2026-08-15', 8100, { id: 'c1', distanceM: 62000 })],
    logs: [log('L1', '2026-12-08', [item('chair-stand', '椅上坐站', [set({ reps: 8, weightKg: 5 })])])],
  });
  assert.equal(B.bestsText(b), [
    '跑步', '- 最長距離　5 公里　2026-10-12', '- 最久　24:50　2026-10-12', '- 5 公里最快　24:50　2026-10-12',
    '單車', '- 最長距離　62 公里　2026-08-15', '- 最久　2:15:00　2026-08-15', '- 最快時速　27.6 公里／小時　2026-08-15',
    '訓練動作（單獨一組最好的一次）', '- 椅上坐站　5 公斤 × 8 下　2026-12-08',
  ].join('\n'));
  assert.equal(B.bestsText({ activities: [], strength: b.strength }), '訓練動作（單獨一組最好的一次）\n- 椅上坐站　5 公斤 × 8 下　2026-12-08');
});

test('這個檔案不用 Node 專有的東西，只從另外兩個純的檔案拿東西', async () => {
  const fs = await import('node:fs');
  const src = fs.readFileSync(new URL('../lib/bests.mjs', import.meta.url), 'utf8');
  const imports = [...src.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]);
  assert.deepEqual(imports, ['./activity-format.mjs']);
  assert.ok(!/\b(process|require|Buffer|__dirname)\b|node:/.test(src));
  assert.deepEqual(Object.keys(B).sort(), ['CUSTOM_KINDS', 'CUSTOM_MAX', 'CUSTOM_SPORTS', 'DISTANCE_WINDOW', 'RUN_DISTANCES', 'bestHolders', 'bestRowsOf', 'bestsOf', 'bestsText', 'customLabel', 'customOf', 'strengthKey']);
});

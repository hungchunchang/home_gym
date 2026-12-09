// 一份課表還缺什麼（M15）：cli/lib/plan-format.mjs 的 planGaps（網頁 planGaps 的副本，plan-format.test.mjs 逐字比對）。
// 執行：node --test cli/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { planGaps } from '../lib/plan-format.mjs';

const EX = [
  { id: 'sit-stand', name: '椅子坐站', bodyParts: ['大腿前側', '臀部'] },
  { id: 'heel-raise', name: '扶椅踮腳尖', bodyParts: ['小腿'] },
  { id: 'knee-ext', name: '坐姿抬腿', bodyParts: ['大腿前側'] },
  { id: 'one-leg', name: '扶椅單腳站', bodyParts: ['平衡', '臀部'] },
  { id: 'wall-push', name: '扶牆伏地挺身', bodyParts: ['胸部', '手臂'] },
  { id: 'march', name: '坐姿踏步', bodyParts: ['核心', '髖部'] },
  { id: 'breath', name: '呼吸 1 分鐘', bodyParts: [] },
];
const it = (exerciseId, o = {}) => ({ exerciseId, sets: 3, reps: 10, perSide: false, weightKg: null, restSec: 60, note: '', ...o });
const keys = g => g.map(x => x.key);

/* 樣品（M15 A）上的那份課表：沒有平衡動作、踮腳尖一組 20 下、只排星期六一天、都沒寫多重、沒寫怎麼往上加 */
const MOCK = () => ({ title: '王媽媽的課表（第 3 週）', notes: '', sessions: [{ id: 's1', title: '陪練', day: 'sat', items: [
  it('sit-stand', { weightKg: 0 }), it('heel-raise', { reps: 20 }), it('knee-ext', { sets: 2, perSide: true, weightKg: 0 })] }] });
/* 每一項都寫清楚的課表 */
const GOOD = () => ({ title: '第 4 週', notes: '每個動作都能輕鬆做完，下一週多做 2 下；胸悶、頭暈就停下來。', sessions: [
  { id: 's1', title: '下肢與平衡', day: 'mon', items: [it('sit-stand', { weightKg: 2 }), it('one-leg', { sets: 2, reps: null, durationSec: 20, perSide: true }), it('heel-raise', { note: '做完還能再做兩三下' })] },
  { id: 's2', title: '上肢', day: 'thu', items: [it('wall-push', { note: '做完有點累、還能再做兩下' }), it('march', { sets: 2, reps: null, durationSec: 30 })] },
] });

test('樣品那份課表：五項，跟樣品上的字一樣', () => {
  const g = planGaps(MOCK(), EX);
  assert.deepEqual(g.map(x => [x.label, x.text]), [
    ['做什麼', '沒有平衡動作'],
    ['每次多久', '扶椅踮腳尖一組 20 下，超過 15 下'],
    ['多久練一次', '一週只排了 1 天肌力（建議 2–3 天）'],
    ['多費力', '3 個動作都沒寫用多重，或做完該有多累'],
    ['怎麼往上加', '沒寫什麼時候加、一次加多少'],
  ]);
  assert.deepEqual(Object.keys(g[0]).sort(), ['key', 'label', 'text'], '給連接器的不帶網頁用的 fix、at');
});

test('都寫清楚了：什麼都不缺', () => {
  assert.deepEqual(planGaps(GOOD(), EX), []);
});

test('做什麼：沒有動作、只有伸展（沒有肌力也沒有平衡）', () => {
  assert.deepEqual(planGaps({ title: 'x', notes: '下一週多做 1 組', sessions: [{ title: '空的', day: 'mon', items: [] }] }, EX).map(x => x.text), ['還沒有動作']);
  const g = planGaps({ title: '呼吸', notes: '下週加到 2 分鐘', sessions: [{ title: '呼吸', day: 'wed', items: [it('breath', { sets: 1, reps: null, durationSec: 60 })] }] }, EX);
  assert.deepEqual(g.map(x => x.text), ['沒有肌力和平衡動作'], '沒有肌力動作時，不提醒肌力排幾天、多費力');
});

test('每次多久：一組超過 15 下、超過 3 組；每邊的寫「每邊」；好幾個只列第一個', () => {
  const p = GOOD();
  p.sessions[0].items[0].reps = 18; p.sessions[0].items[0].perSide = true; p.sessions[1].items[0].sets = 4;
  const g = planGaps(p, EX);
  assert.deepEqual(keys(g), ['dose']);
  assert.equal(g[0].text, '椅子坐站一組每邊 18 下，超過 15 下（還有 1 個動作）');
  p.sessions[0].items[0].reps = 12;
  assert.equal(planGaps(p, EX)[0].text, '扶牆伏地挺身排了 4 組，超過 3 組');
});

test('平衡、心肺、計時的動作：不算「每次多久」「多費力」', () => {
  const p = GOOD();
  p.sessions[0].items[1] = it('one-leg', { reps: 30, sets: 5 });     // 平衡
  p.sessions[1].items[1] = it('march', { reps: 40 });                // 心肺（踏步）
  assert.deepEqual(planGaps(p, EX), []);
});

test('多久練一次：還沒排星期幾的先講；肌力只有一天、兩次排在同一天', () => {
  const p = GOOD(); p.sessions[1].day = '';
  assert.deepEqual(planGaps(p, EX).map(x => x.text), ['「上肢」還沒排星期幾']);
  p.sessions[1].day = 'mon';
  assert.deepEqual(planGaps(p, EX).map(x => x.text), ['一週只排了 1 天肌力（建議 2–3 天）']);
});

test('多費力：只有一個動作時寫名字；有寫重量或寫做完多累就算有', () => {
  const p = GOOD(); p.sessions[0].items[2].note = '';
  assert.deepEqual(planGaps(p, EX).map(x => x.text), ['扶椅踮腳尖沒寫用多重，或做完該有多累']);
  p.sessions[0].items[2].weightKg = 1;
  assert.deepEqual(planGaps(p, EX), []);
});

test('同一個動作排在好幾次訓練（每次訓練都做一樣的動作）只算一次', () => {
  const p = MOCK(); p.sessions.push({ ...p.sessions[0], id: 's2', title: '自己做', day: 'wed', items: p.sessions[0].items.map(x => ({ ...x })) });
  const g = planGaps(p, EX);
  assert.equal(g.find(x => x.key === 'load').text, '3 個動作都沒寫用多重，或做完該有多累');
  assert.equal(g.find(x => x.key === 'dose').text, '扶椅踮腳尖一組 20 下，超過 15 下');
  assert.equal(g.find(x => x.key === 'freq'), undefined, '兩天肌力就夠了');
});

test('總共多少：一次訓練超過 60 分鐘', () => {
  const p = GOOD(); p.sessions[1].items.push(it('march', { sets: 3, reps: null, durationSec: 1200 }));
  assert.deepEqual(planGaps(p, EX).map(x => x.text), ['「上肢」大約 75 分鐘，超過 60 分鐘']);
});

test('怎麼往上加：整週的提醒裡要寫；只寫「加油」不算', () => {
  const p = GOOD(); p.notes = '加油！';
  assert.deepEqual(keys(planGaps(p, EX)), ['prog']);
  for (const t of ['能做完 12 下就加 0.5 公斤', '下週每個動作多做一組', '慢慢增加次數', '每兩週加重一點']) { p.notes = t; assert.deepEqual(planGaps(p, EX), [], t); }
});

test('動作可以給 Map、物件、函式；找不到的動作當成肌力、用 id 當名字', () => {
  const map = new Map(EX.map(e => [e.id, e])), obj = Object.fromEntries(EX.map(e => [e.id, e]));
  for (const lib of [map, obj, id => map.get(id)]) assert.deepEqual(planGaps(MOCK(), lib).length, 5);
  const p = GOOD(); p.sessions[0].items[0] = it('who-knows', { reps: 20, weightKg: 1 });
  assert.equal(planGaps(p, EX)[0].text, 'who-knows一組 20 下，超過 15 下');
});

test('跟著影片做（D35）：照它做完算成哪一種，不算肌力，所以不問多重、幾下；時間照樣算進總共多少', () => {
  const vid = { id: 'yt-abc', name: '20 分鐘 HIIT', bodyParts: [], yt: { id: 'abcdefghijk' }, follow: { as: 'hiit' } };
  const lib = [...EX, vid, { ...vid, id: 'yt-def', name: '椅子瑜伽', follow: { as: 'yoga' } }, { ...vid, id: 'yt-ghi', name: '跟著做', follow: { as: 'other' } }];
  const follow = (id, min) => it(id, { sets: 1, reps: null, durationSec: min * 60, restSec: 0 });
  const p = GOOD(); p.sessions[1].items.push(follow('yt-abc', 20), follow('yt-def', 15), follow('yt-ghi', 10));
  assert.deepEqual(planGaps(p, lib), []);
  const only = { title: '只跟影片', notes: '下週加到 25 分鐘', sessions: [{ id: 's1', title: '影片', day: 'mon', items: [follow('yt-abc', 20)] }] };
  assert.deepEqual(planGaps(only, lib).map(x => x.text), ['沒有肌力和平衡動作']);
  p.sessions[1].items.push(follow('yt-abc', 40));
  assert.deepEqual(keys(planGaps(p, lib)), ['total']);
});

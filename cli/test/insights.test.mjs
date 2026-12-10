// insights.mjs：成效分析。不連網路；裡面的活動和訓練紀錄都是編出來的例子。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../lib/insights.mjs';

const TODAY = '2026-12-10';   // 週四
const PROF = { hrMax: 194, hrRest: 50, lt1Hr: 150, lthr: 173 };
let seq = 0;
const run = (date, km, paceSec, avgHr, extra = {}) => ({ id: extra.id || `r${++seq}`, date, startedAt: `${date}T20:00:00`, type: 'running', title: '路跑', durationSec: Math.round(km * paceSec), distanceM: km * 1000, avgHr, source: 'manual', ...extra });
const act = (type, date, durationSec, extra = {}) => ({ id: extra.id || `a${++seq}`, date, startedAt: `${date}T08:00:00`, type, title: '編的', durationSec, source: 'manual', ...extra });
const day = n => { const d = new Date(Date.parse(TODAY + 'T00:00:00Z') + n * 86400000); return d.toISOString().slice(0, 10); };

test('匯出的東西', () => {
  assert.deepEqual(Object.keys(I).sort(), ['INSIGHTS_SCHEMA', 'PROFILE_FIELDS', 'heatPenalty', 'impactLoad', 'insightsOf', 'insightsText', 'intensityOf', 'isRaceEffort', 'lowerBodySets', 'profileOf', 'systemicLoad', 'validateProfile', 'vdotOf']);
});

test('個人數字：設了的照用，沒設的從紀錄估，並列出哪些是估的', () => {
  const acts = [run(day(-3), 10, 300, 150, { maxHr: 188 }), act('cycling', day(-2), 3600, { maxHr: 190 }), act('strength', day(-1), 3000, { maxHr: 199 })];
  const p = I.profileOf({ lthr: 172 }, acts, TODAY);
  assert.equal(p.hrMax, 190);                    // 重訓的心率不算
  assert.equal(p.lthr, 172); assert.equal(p.lt1Hr, Math.round(190 * 0.78)); assert.equal(p.hrRest, 60); assert.equal(p.refHr, 140);
  assert.deepEqual(p.estimated.sort(), ['hrMax', 'hrRest', 'lt1Hr', 'refHr']);
  assert.deepEqual(I.profileOf(PROF, [], TODAY).estimated, ['refHr']);
});

test('個人數字的檢查：範圍、彼此的大小、null 是清掉、不認得的欄位', () => {
  assert.deepEqual(I.validateProfile({ hrMax: 194, lthr: '173' }, {}), { errors: [], profile: { hrMax: 194, lthr: 173 } });
  assert.deepEqual(I.validateProfile({ lthr: null }, { hrMax: 194, lthr: 173 }).profile, { hrMax: 194 });
  assert.ok(I.validateProfile({ hrMax: 300 }).errors[0].startsWith('hrMax 要是 100 到 240'));
  assert.ok(I.validateProfile({ lt1Hr: 175, lthr: 170 }).errors.some(e => /LT1/.test(e)));
  assert.ok(I.validateProfile({ lthr: 195, hrMax: 190 }).errors.some(e => /閾值心率（lthr）要比最大心率/.test(e)));
  assert.ok(I.validateProfile({ vo2: 55 }).errors[0].startsWith('不認得 vo2'));
  assert.ok(I.validateProfile(null).errors.length === 1);
});

test('兩軸負荷：全身用裝置的、沒有就用心率（TRIMP）、再沒有用多累；衝擊只算腳著地的', () => {
  assert.deepEqual(I.systemicLoad({ trainingLoad: 87.64 }, PROF), { load: 87.6, by: 'device' });
  const t = I.systemicLoad({ durationSec: 3600, avgHr: 140 }, PROF);
  assert.equal(t.by, 'trimp'); assert.ok(t.load > 70 && t.load < 120, t.load);
  assert.deepEqual(I.systemicLoad({ durationSec: 2400, rpe: 6 }, { ...PROF, hrMax: null }), { load: 60, by: 'rpe' });
  assert.deepEqual(I.systemicLoad({ durationSec: 600 }, { ...PROF, hrMax: null }), { load: 0, by: null });
  assert.equal(I.impactLoad({ type: 'running', distanceM: 10000, elevLossM: 200 }), 12);
  assert.equal(I.impactLoad({ type: 'hiking', distanceM: 20000, elevLossM: 1500 }), 25);
  assert.equal(I.impactLoad({ type: 'walking', distanceM: 5000 }), 1.5);
  assert.equal(I.impactLoad({ type: 'cycling', distanceM: 60000, elevLossM: 800 }), 0);
});

test('強度分布：有每一圈就一圈一圈看，沒有就看整次；重訓不算', () => {
  const laps = [{ durationSec: 600, avgHr: 135 }, { durationSec: 300, avgHr: 165 }, { durationSec: 300, avgHr: 178 }, { durationSec: 60 }];
  assert.deepEqual(I.intensityOf({ type: 'running', durationSec: 1260, avgHr: 150, laps }, PROF), { easy: 600, moderate: 300, hard: 300 });
  assert.deepEqual(I.intensityOf({ type: 'cycling', durationSec: 3600, avgHr: 140 }, PROF), { easy: 3600, moderate: 0, hard: 0 });
  assert.equal(I.intensityOf({ type: 'strength', durationSec: 3600, avgHr: 140 }, PROF), null);
  assert.equal(I.intensityOf({ type: 'running', durationSec: 3600 }, PROF), null);
});

test('下肢重訓組數：照動作名稱認，跳過的動作和沒做的組不算', () => {
  const log = { items: [
    { name: '槓鈴硬舉', sets: [{ reps: 5 }, { reps: 5 }, { reps: null, durationSec: null }] },
    { name: 'Bulgarian split squat', sets: [{ reps: 8 }] },
    { name: '單腳提踵', sets: [{ reps: 15 }], skipped: true },
    { name: '臥推', sets: [{ reps: 6 }, { reps: 6 }] },
  ] };
  assert.equal(I.lowerBodySets(log), 3);
});

test('熱：溫度＋露點的經驗法則；沒有露點用濕度算', () => {
  assert.deepEqual(I.heatPenalty({ tempC: 10, dewC: 0 }), { sumF: 82, pct: 0 });
  assert.deepEqual(I.heatPenalty({ tempC: 28.5, dewC: 22.7 }), { sumF: 156, pct: 5.25 });
  assert.equal(I.heatPenalty({ tempC: 25, humidity: 80 }).pct, 3.75);
  assert.equal(I.heatPenalty({ dewC: 20 }), null);
  assert.equal(I.heatPenalty(null), null);
});

test('VDOT：Daniels 的公式；全力的判斷', () => {
  assert.ok(Math.abs(I.vdotOf(5000, 20 * 60 + 39) - 48) < 0.2);
  assert.ok(Math.abs(I.vdotOf(21097.5, 100 * 60) - 45.1) < 0.2);
  assert.equal(I.isRaceEffort({ title: '🏁 板橋 5K', avgHr: 140 }, PROF), true);
  assert.equal(I.isRaceEffort({ title: '長跑', avgHr: 171 }, PROF), true);
  assert.equal(I.isRaceEffort({ title: '長跑', avgHr: 158 }, PROF), false);
});

/* 一段編的 12 週：每週 4 次路跑（心率 140 左右，配速慢慢變快），中間夾騎車、健行、重訓，最後一週是比賽 */
function season() {
  const acts = [], logs = [];
  for (let w = 11; w >= 0; w--) {
    const base = day(-7 * w - 3), p = 360 - (11 - w) * 2;   // 每週快 2 秒
    for (let k = 0; k < 4; k++) {
      const d = day(-7 * w - 3 - k * 1);
      if (d > TODAY) continue;
      acts.push(run(d, 8, p + (k % 2 ? 4 : -4), 140 + (k % 2 ? 2 : -2), { trainingLoad: 70, weather: { tempC: 22, dewC: 15 }, hrSource: 'strap' }));
    }
    acts.push(act('cycling', day(-7 * w - 5), 5400, { distanceM: 40000, trainingLoad: 90 }));
    if (w % 3 === 0) acts.push(act('hiking', day(-7 * w - 6), 14400, { distanceM: 18000, elevLossM: 900, trainingLoad: 120 }));
    logs.push({ date: day(-7 * w - 4), status: 'done', items: [{ name: '深蹲', sets: [{ reps: 5 }, { reps: 5 }, { reps: 5 }] }, { name: '弓步蹲', sets: [{ reps: 8 }, { reps: 8 }, { reps: 8 }] }] });
    void base;
  }
  acts.push(run(day(-1), 21.1, 300, 175, { title: '🏁 半馬', trainingLoad: 300 }));
  acts.push(run(day(-30), 5, 250, 182, { title: '月賽 5K', trainingLoad: 150 }));
  return { acts, logs };
}

test('整體：每週、急慢性負荷比、有氧效率、VDOT 階梯、不同運動之間、Tanda 都有，文字版也印得出來', () => {
  const { acts, logs } = season();
  const r = I.insightsOf({ activities: acts, logs, profile: PROF, today: TODAY });
  assert.equal(r.schema, 'insights/v1'); assert.equal(r.weeks, 12); assert.equal(r.weeksOut.length, 12);
  const w = r.weeksOut[5];
  assert.ok(w.bySport.running.count >= 3 && w.bySport.cycling.count === 1 && w.lowerBodySets === 6, JSON.stringify(w));
  assert.ok(w.impact > w.runKm - 0.01 && w.systemic > 0);
  assert.ok(w.intensity.easyPct + w.intensity.moderatePct + w.intensity.hardPct >= 99);
  assert.ok(['ok', 'elevated', 'high', 'low'].includes(r.acwr.systemic.flag) && r.acwr.impact.ratio > 0);
  // 有氧效率：配速每週快 2 秒 → 最近 4 週比前 4 週快
  assert.ok(r.efficiency.runs.length > 30 && r.efficiency.trend && r.efficiency.trend.faster, JSON.stringify(r.efficiency.trend));
  assert.ok(r.efficiency.runs.every(x => x.heatAdjusted != null && x.heatPct === 2.5));   // 22°C＋露點 15°C ≈ 131°F → 2.5%;
  assert.ok(!r.efficiency.runs.some(x => x.date === day(-1)));   // 比賽的心率離參考心率太遠：不算
  // VDOT：月賽 5K 和半馬，半馬比 5K 低
  assert.deepEqual(r.vdot.map(v => v.key), ['5k', 'half']);
  assert.ok(r.vdot[1].gapFromPrevious > 0);
  // 不同運動之間：每一個因素都有次數
  assert.equal(r.interactions.factors.length, 5);
  assert.ok(r.interactions.factors.find(f => f.key === 'lowerStrength').exposed > 0);
  assert.ok(r.tanda.weeklyKm > 20 && r.tanda.marathonSec > 3 * 3600);
  const t = I.insightsText(r);
  for (const s of ['成效分析（最近 12 週', '急慢性負荷比', '有氧效率', 'VDOT 階梯', '不同運動之間', 'Tanda']) assert.ok(t.includes(s), s);
});

test('越野、跑步機、第一圈、休息的圈：不進有氧效率；有每一圈就用穩定的圈', () => {
  const laps = [{ durationSec: 400, distanceM: 1000, avgHr: 120 }, { durationSec: 330, distanceM: 1000, avgHr: 140 }, { durationSec: 340, distanceM: 1000, avgHr: 142 }, { durationSec: 90, distanceM: 200, avgHr: 150, intensity: 'recovery' }];
  const acts = [];
  for (let i = 0; i < 8; i++) acts.push(run(day(-2 - i * 3), 3.2, 350, 140, { laps }));
  acts.push(run(day(-1), 10, 400, 140, { sport: 'trail_running' }), run(day(-1), 8, 300, 140, { id: 'tm', title: '跑步機 爬坡' }));
  const r = I.insightsOf({ activities: acts, profile: PROF, today: TODAY, weeks: 4 });
  assert.equal(r.efficiency.runs.length, 8); assert.equal(r.efficiency.sensors, 'all');
  // 胸帶的有 6 次以上：手腕的不算
  const mixed = acts.map((a, i) => ({ ...a, hrSource: i < 6 ? 'strap' : 'wrist' }));
  const m = I.insightsOf({ activities: mixed, profile: PROF, today: TODAY, weeks: 4 });
  assert.equal(m.efficiency.sensors, 'strap-only'); assert.ok(m.efficiency.runs.every(x => x.hrSource === 'strap') && m.efficiency.runs.length === 6);
  assert.ok(r.efficiency.runs.every(x => x.from === 'laps' && x.points === 2));
  assert.equal(r.interactions.factors.length, 5);
});

test('沒有紀錄也不會壞', () => {
  const r = I.insightsOf({ today: TODAY });
  assert.equal(r.weeksOut.length, 12); assert.deepEqual(r.vdot, []); assert.equal(r.tanda, null);
  assert.equal(r.efficiency.trend, null); assert.deepEqual(r.interactions.factors, []);
  assert.ok(I.insightsText(r).includes('還比不出來'));
});

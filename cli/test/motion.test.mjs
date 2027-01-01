// 會動的示範（standards/motion.mjs）：一頭要是標準的姿勢、手腳不會變長變短、一格一格不會跳
import test from 'node:test';
import assert from 'node:assert/strict';
import { POSES as BASE, GENERAL, fullBody } from '../../standards/poses.mjs';
import { VARIANTS } from '../../standards/variants.mjs';
import { LIBRARY, LIB_LOOSE } from '../../standards/library.mjs';
import { MOTION, frames } from '../../standards/motion.mjs';
import { figure } from '../../person/draw.mjs';

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), J = ['ankle', 'knee', 'hip', 'shoulder', 'elbow', 'hand', 'knee2', 'ankle2'];
const HOLD = ['plank', 'side-plank', 'wall-sit', 'single-leg-stand', 'downward-dog', 'l-sit', 'v-sit', 'front-lever', 'back-lever', 'wall-handstand', 'planche', 'human-flag'];   // 撐著不動
const SIDE = ['bench-press', 'close-grip-bench'];   // 標準的圖是從上面看，示範從側面看
const LOOSE = ['floor-press', 'crunch', 'face-pull', 'pallof-rotation', 't-spine-rotation', 'open-book', 'thread-needle', 'plank-shoulder-tap', ...LIB_LOOSE];   // 標準的圖手肘往外張（看起來比較短），示範的手肘自己彎；帕洛夫推轉體是身體轉開，從側面看手臂變短；胸椎旋轉、開書式、穿針式、棒式摸肩的手有一段是朝著我們的
const b2 = fullBody({ thigh: 36, shank: 36, trunk: 46, shoulders: 34, ankle: 30 });

const POSES = { ...BASE, ...VARIANTS, ...LIBRARY };
test('每個姿勢都會動，撐著不動的除外', () => { for (const id in POSES) assert.equal(!!MOTION[id], !HOLD.includes(id), id); for (const id in MOTION) assert.ok(POSES[id], id); });
for (const [name, b] of [['一般身材', GENERAL], ['矮的人', b2]]) for (const id in MOTION) {
  test(`${id}（${name}）`, () => {
    const e = POSES[id](b), f = MOTION[id];
    if (!f.loop && !SIDE.includes(id) && !e.front && !e.free) {
      const off = t => { const p = f(b, t); return Math.max(...J.filter(k => p[k] && e[k] && !(LOOSE.includes(id) && k === 'elbow')).map(k => far(p[k], e[k]))); };
      assert.ok(Math.min(off(0), off(1)) < 1.5, `兩頭都不是標準的姿勢：${off(0).toFixed(1)}、${off(1).toFixed(1)}`);
    }
    const fr = frames(id, b, 90);
    for (let i = 0; i < fr.length; i++) {
      const p = fr[i], q = fr[(i + 1) % fr.length], s = figure(id, p, b).s;
      assert.ok(!/NaN|undefined|Infinity/.test(s), `第 ${i} 格畫不出來`);
      if (p.front || p.free) continue;
      for (const [x, y, l] of [['ankle', 'knee', b.shank], ['hip', 'shoulder', b.trunk], ['shoulder', 'elbow', b.upper]]) if (p[x] && p[y] && !(LOOSE.includes(id) && y === 'elbow')) assert.ok(Math.abs(far(p[x], p[y]) - l) < 3.5, `第 ${i} 格 ${x}–${y} 長 ${far(p[x], p[y]).toFixed(1)}，應該是 ${l.toFixed(1)}`);
      if (!f.alt || (i + 1) % 90) for (const k of J) if (p[k] && q[k]) assert.ok(far(p[k], q[k]) < (id === 'burpee' ? 36 : id === 'skin-the-cat' ? 44 : 16), `第 ${i} 格到下一格 ${k} 跳了 ${far(p[k], q[k]).toFixed(1)} 公分`);
    }
  });
}

/* ---------- 跟評分的標準對 ---------- */
const { load } = await import('../../standards/check.mjs');
const { measure, inside, lines, whatOf } = await import('../../standards/track.mjs');
const moves = load().moves;
test('示範做到該量的那一頭，每一項都在標準裡面', () => {
  const bad = [];
  for (const [who, b] of [['一般身材', GENERAL], ['矮的人', b2]]) for (const m of moves) {
    const js = frames(m.id, b, 60).map(p => figure(m.id, p, b).j);
    for (const c of m.checks.filter(c => whatOf(m.id, c))) {
      const v = js.map(j => measure(whatOf(m.id, c), j)?.deg);
      if (!v.some(x => x != null && inside(c, x))) bad.push(`${who} ${m.id} ${c.id}（${c.use}）${c.min ?? ''}–${c.max ?? ''}：${Math.min(...v).toFixed(0)}–${Math.max(...v).toFixed(0)}`);
    }
    if (js.some(j => lines(j).flat(2).some(x => !Number.isFinite(x)))) bad.push(`${m.id} 追蹤線畫不出來`);
  }
  assert.deepEqual(bad, []);
});
test('深蹲、前蹲舉的槓一直在腳掌中間的正上方，一路往下不往回', () => {
  for (const b of [GENERAL, b2]) for (const id of ['squat', 'front-squat']) {
    const ps = Array.from({ length: 31 }, (_, i) => MOTION[id](b, i / 30));
    for (const p of ps) assert.ok(Math.abs(p.bar[0] - p.plumb) < .6, `${id} 槓離線 ${(p.bar[0] - p.plumb).toFixed(1)} 公分`);
    for (let i = 1; i < ps.length; i++) assert.ok(ps[i].bar[1] < ps[i - 1].bar[1], `${id} 第 ${i} 格槓往上`);
  }
});

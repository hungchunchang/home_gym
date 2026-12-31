// 會動的示範（standards/motion.mjs）：一頭要是標準的姿勢、手腳不會變長變短、一格一格不會跳
import test from 'node:test';
import assert from 'node:assert/strict';
import { POSES, GENERAL, fullBody } from '../../standards/poses.mjs';
import { MOTION, frames } from '../../standards/motion.mjs';
import { figure } from '../../person/draw.mjs';

const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), J = ['ankle', 'knee', 'hip', 'shoulder', 'elbow', 'hand', 'knee2', 'ankle2'];
const HOLD = ['plank', 'side-plank', 'wall-sit', 'single-leg-stand'];   // 撐著不動
const SIDE = ['bench-press', 'close-grip-bench'];   // 標準的圖是從上面看，示範從側面看
const LOOSE = ['floor-press', 'crunch', 'face-pull'];   // 標準的圖手肘往外張（看起來比較短），示範的手肘自己彎
const b2 = fullBody({ thigh: 36, shank: 36, trunk: 46, shoulders: 34, ankle: 30 });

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
      if (!f.alt || (i + 1) % 90) for (const k of J) if (p[k] && q[k]) assert.ok(far(p[k], q[k]) < (id === 'burpee' ? 36 : 16), `第 ${i} 格到下一格 ${k} 跳了 ${far(p[k], q[k]).toFixed(1)} 公分`);
    }
  });
}

// 會動的示範：每個動作從起始姿勢做到標準的那個姿勢，再回來。姿勢的數字在 poses.mjs，這裡只寫另一頭和中間怎麼走。
// MOTION[id](b, t)：t 從 0（一頭）到 1（另一頭），其中一頭就是 POSES[id](b)（cli/test/motion.test.mjs 會檢查）。
// loop：一直往前走的（走路、波比跳），t 是一圈裡走到哪裡；alt：左右輪流；沒有列在這裡的是撐著不動的動作。
import { MID } from './model.mjs';
import { VARIANTS, onThigh, quad, crawl, crab, saw, pot, hindu, cat, frontStand, sit9090, archer, wiper, haloFig, passFig, jeff } from './variants.mjs';
import { POSES, go, leanFor } from './poses.mjs';
import { LIBRARY, LIB_MOVES } from './library.mjs';

const ALL = { ...POSES, ...VARIANTS, ...LIBRARY };
const TAU = Math.PI / 180, mix = (a, b, t) => a + (b - a) * t, mixP = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)], add = (a, x, y) => [a[0] + x, a[1] + y];
const dirOf = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) / TAU, far = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
/* 兩段連起來從 a 到 b，中間那個關節在哪裡；s 選彎向哪一邊（跟 poses.mjs 的一樣） */
const kink = (a, b, l1, l2, s) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, e = Math.min(d, l1 + l2 - .01), m = (l1 * l1 - l2 * l2 + e * e) / (2 * e), q = Math.sqrt(Math.max(0, l1 * l1 - m * m));
  return [a[0] + (dx / d) * m - (dy / d) * q * s, a[1] + (dy / d) * m + (dx / d) * q * s];
};
const kneeOf = (b, ankle, hip) => kink(ankle, hip, b.shank, b.thigh, -1), knee2Of = (b, hip, ankle) => kink(hip, ankle, b.thigh, b.shank, 1);
const elbowOf = (b, sh, hand, s) => kink(sh, hand, b.upper, b.fore, s);
const up = b => { const y = b.shank + b.thigh; return { ankle: [0, 0], knee: [0, b.shank], hip: [0, y], shoulder: [0, y + b.trunk] }; };
const bent = (b, a, k, tr, wide = 1) => { const ankle = [0, 0], knee = go(ankle, b.shank, a), hip = go(knee, b.thigh * wide, a - (180 - k)); return { ankle, knee, hip, shoulder: go(hip, b.trunk, tr) }; };
const reach = (b, s, a1, a2, k = 1) => { const elbow = go(s, b.upper, a1); return { elbow, hand: go(elbow, b.fore * k, a2) }; };
/* 兩個姿勢的中間：從 root 開始一段一段接，每一段轉角度，不會變短 */
const BONES = [['ankle', 'knee'], ['knee', 'hip'], ['hip', 'shoulder'], ['shoulder', 'elbow'], ['elbow', 'hand'], ['hip', 'knee2'], ['knee2', 'ankle2'], ['ankle2', 'toe2'], ['shoulder', 'elbow2'], ['elbow2', 'hand2'], ['ankle', 'foot']];
function tween(p, q, t, root = 'ankle') {
  const r = { [root]: mixP(p[root], q[root], t) }, todo = [root];
  while (todo.length) {
    const a = todo.pop();
    for (const e of BONES) {
      const c = e[0] === a ? e[1] : e[1] === a ? e[0] : null;
      if (!c || r[c] || !p[c] || !q[c]) continue;
      const d1 = dirOf(p[a], p[c]); let d = dirOf(q[a], q[c]) - d1; d -= 360 * Math.round(d / 360);
      r[c] = go(r[a], mix(far(p[a], p[c]), far(q[a], q[c]), t), d1 + d * t); todo.push(c);
    }
  }
  return r;
}
/* 手往下拿著槓：離腳掌中間最近的地方，手打直 */
const hang = (b, p, x) => { const s = p.shoulder, L = b.upper + b.fore, d = Math.max(-L * .9, Math.min(L * .9, x - s[0])), hand = [s[0] + d, s[1] - Math.sqrt(L * L - d * d)]; return { hand, elbow: go(s, b.upper, dirOf(s, hand)) }; };
/* 站直 → 彎下去拿著槓（硬舉那幾個） */
const pull = (id, wide = 1) => (b, t) => { const e = POSES[id](b), s = bent(b, 0, 180, 0, wide), p = tween(s, e, t), h = hang(b, p, e.hand[0]); return { ...e, ...p, ...h, plate: h.hand }; };
/* 扛著槓蹲下去、彎下去：小腿和膝蓋從站直彎到標準的角度，上身跟著前傾，讓槓一直在同一條鉛直線上（標準圖上腳掌中間的那條虛線） */
const overFoot = (id, more = () => ({}), x0) => (b, t) => {   // x0：站直的時候槓在哪裡（早安式彎下去槓會往前，不是直上直下）
  const e = POSES[id](b), a1 = dirOf(e.ankle, e.knee), k1 = 180 - (a1 - dirOf(e.knee, e.hip)), tr = dirOf(e.hip, e.shoulder), u = go([0, 0], 1, tr), d = [e.bar[0] - e.hip[0], e.bar[1] - e.hip[1]], along = d[0] * u[0] + d[1] * u[1], fr = d[0] * u[1] - d[1] * u[0];
  const knee = go(e.ankle, b.shank, mix(3, a1, t)), hip = go(knee, b.thigh, mix(3, a1, t) - (180 - mix(179, k1, t))), a = leanFor(hip[0], along, fr, x0 == null ? e.bar[0] : mix(x0 * b.foot, e.bar[0], t)), p = { knee, hip, shoulder: go(hip, b.trunk, a), bar: go(go(hip, along, a), fr, a + 90) };
  return { ...e, ...p, ...more(b, p) };
};
/* 腳不動，臀部上下，兩條腿跟著彎 */
const lunge = (id, top) => (b, t) => { const e = POSES[id](b), hip = mixP(top(b, e), e.hip, t); return { ...e, hip, knee: kneeOf(b, e.ankle, hip), knee2: knee2Of(b, hip, e.ankle2), shoulder: go(hip, b.trunk, mix(2, dirOf(e.hip, e.shoulder), t)) }; };
/* 站著，上臂不動，前臂從 a 到 z */
const fore = (id, a, k = 1) => (b, t) => { const { elbow2, hand2, ...e } = POSES[id](b), z = dirOf(e.elbow, e.hand); let d = z - a; d -= 360 * Math.round(d / 360); const hand = go(e.elbow, b.fore * k, a + d * t); return { ...e, hand, bar: hand, ...(e.ropes ? { ropes: [[hand, e.ropes[0][1]]] } : {}) }; };
/* 手從 a 到標準的位置（手肘自己彎） */
const handTo = (id, from, s, more = () => ({})) => (b, t) => { const e = ALL[id](b), hand = mixP(from(b, e), e.hand, t); return { ...e, hand, elbow: elbowOf(b, e.shoulder, hand, s), ...(e.bar ? { bar: hand } : {}), ...(e.plate ? { plate: hand } : {}), ...(e.ropes ? { ropes: [[hand, e.ropes[0][1]]] } : {}), ...more(b, e, hand, t) }; };
/* 躺在椅子上從側面看的臥推：標準的圖是從上面看握距，看不出槓怎麼走 */
const bench = () => (b, t) => {
  const y = 50, shoulder = [0, y], hip = [b.trunk, y], ankle = [hip[0] + b.thigh * .8, 0], hand = mixP([1, y + (b.upper + b.fore) * .985], [15, y + 13], t);   // 槓放到胸口，不是脖子
  return { ankle, knee: knee2Of(b, hip, ankle), hip, shoulder, hand, elbow: elbowOf(b, shoulder, hand, -1), bar: hand, boxes: [[-26, 0, hip[0] + 9, y - 8]], marks: [] };
};
const hang2 = id => (b, t) => ({ ...POSES[id](b), up: t });
/* 走路：站著的那隻腳往後滑，另一隻抬起來往前跨 */
const step = (b, u, len, lift) => { u -= Math.floor(u); if (u < .5) return [mix(len / 2, -len / 2, u * 2), 0]; const k = u * 2 - 1; return [mix(-len / 2, len / 2, (1 - Math.cos(Math.PI * k)) / 2), lift * Math.sin(Math.PI * k)]; };
const walk = (id, len, lift, lean) => Object.assign((b, t) => {
  const e = ALL[id](b), a = step(b, t, len, lift), c = step(b, t + .5, len, lift), L = b.thigh + b.shank - .5, hip = [2, Math.sqrt(L * L - (len / 2 + 2) ** 2) - .5], shoulder = go(hip, b.trunk, lean);
  const toe = q => [q[0] + b.foot * .72, q[1] * .55], hands = reach(b, shoulder, dirOf(e.shoulder, e.elbow), dirOf(e.elbow, e.hand));
  return { ...e, ankle: a, foot: toe(a), knee: kneeOf(b, a, hip), ankle2: c, toe2: toe(c), knee2: knee2Of(b, hip, c), hip, shoulder, ...hands, ...(e.bar ? { bar: add(hands.hand, 0, -5) } : {}) };
}, { loop: true });
const alt = f => Object.assign(f, { alt: true });
const ease = x => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, x)))) / 2;
/* 一連串的樣子：K 是每個樣子、T 是各在什麼時候（0–1），中間照 tween 接起來 */
const seq = (K, T, t, root) => { const n = T.findIndex(x => x > t), i = n < 0 ? K.length - 2 : Math.max(0, n - 1); return tween(K[i], K[i + 1], t >= 1 ? 1 : ease((t - T[i]) / (T[i + 1] - T[i])), root); };
/* 撐著地、身體一直線：以 root 為軸，往上往下 */
const press = (id, root, more) => (b, t) => {
  const e = ALL[id](b), len = far(e[root], e.shoulder), L = (b.upper + b.fore) * .994; let a0 = dirOf(e[root], e.shoulder), lo = a0 - 40;   // a0：手推直的時候身體幾度
  for (let i = 0; i < 40; i++) { const m = (a0 + lo) / 2; if (far(go(e[root], len, m), e.hand) > L) lo = m; else a0 = m; }
  const a = mix(a0, dirOf(e[root], e.shoulder), t);
  const p = more(b, e, a), shoulder = go(e[root], len, a); return { ...e, ...p, shoulder, elbow: elbowOf(b, shoulder, e.hand, -1) };
};
/* 從正面看的手：上臂往外 a 度（0 是往下），前臂再往外 k 度 */
const sideArm = (b, sh, d, a, k = 0) => { const el = [sh[0] + d * b.upper * Math.sin(a * TAU), sh[1] - b.upper * Math.cos(a * TAU)]; return [sh, el, [el[0] + d * b.fore * Math.sin((a + k) * TAU), el[1] - b.fore * Math.cos((a + k) * TAU)]]; };
const isArm = l => l.cls === 'ps-arm';

export const MOTION = {
  squat: overFoot('squat'),
  'front-squat': overFoot('front-squat', (b, p) => ({ elbow: go(p.shoulder, b.upper, 100), hand: p.bar })),
  'split-squat': lunge('split-squat', (b, e) => { const x = e.ankle2[0] / 2, L = (b.thigh + b.shank) * .985; return [x, Math.min(Math.sqrt(L * L - x * x), 11 + Math.sqrt(L * L - x * x))]; }),
  'bulgarian-split-squat': lunge('bulgarian-split-squat', b => [-6, (b.thigh + b.shank) * .985]),
  deadlift: pull('deadlift'), 'sumo-deadlift': pull('sumo-deadlift', .94), rdl: pull('rdl'), 'stiff-leg-deadlift': pull('stiff-leg-deadlift'),
  'trap-bar-deadlift'(b, t) { const e = POSES['trap-bar-deadlift'](b), p = tween(bent(b, 12, 100, 45), { ankle: e.ankle, knee: e.knee, hip: e.hip, shoulder: e.shoulder }, t), h = hang(b, p, p.shoulder[0] + 3 * t); return { ...e, ...p, ...h, plate: h.hand }; },
  'good-morning': overFoot('good-morning', (b, p) => ({ hand: p.bar, elbow: elbowOf(b, p.shoulder, p.bar, 1) }), MID),
  'hip-thrust'(b, t) { const e = POSES['hip-thrust'](b), a = mix(122, dirOf(e.shoulder, e.hip), t), hip = go(e.shoulder, b.trunk, a); return { ...e, hip, knee: kneeOf(b, e.ankle, hip), bar: add(hip, mix(6, 0, t), 10) }; },
  bridge(b, t) { const e = POSES.bridge(b), a = mix(90, dirOf(e.shoulder, e.hip), t), hip = go(e.shoulder, b.trunk, a); return { ...e, hip, knee: kneeOf(b, e.ankle, hip) }; },
  'kettlebell-swing'(b, t) { const e = POSES['kettlebell-swing'](b), s = bent(b, 4, 148, 62), p = tween({ ...s, ...reach(b, s.shoulder, 212, 212) }, e, t); return { ...e, ...p, bar: go(p.hand, 9, dirOf(p.elbow, p.hand)) }; },
  'kettlebell-snatch'(b, t) {
    const e = POSES['kettlebell-snatch'](b), p = tween(bent(b, 4, 148, 60), { ankle: e.ankle, knee: e.knee, hip: e.hip, shoulder: e.shoulder }, Math.min(1, t * 1.6)), a = mix(208, 3, t), h = reach(b, p.shoulder, a - 22 * Math.sin(Math.PI * t), mix(208, 0, t) + 22 * Math.sin(Math.PI * t));
    return { ...e, ...p, ...h, bar: add(h.hand, -7, -3) };
  },
  'farmer-walk': walk('farmer-walk', 40, 9, 5), 'tandem-walk': walk('tandem-walk', 26, 7, 0),

  'push-up': press('push-up', 'ankle', (b, e, a) => { const knee = go(e.ankle, b.shank, a); return { knee, hip: go(knee, b.thigh, a) }; }),
  'knee-push-up': press('knee-push-up', 'knee', (b, e, a) => ({ hip: go(e.knee, b.thigh, a) })),
  'wall-push-up'(b, t) { const e = POSES['wall-push-up'](b), a = mix(12.6, 18, t), knee = go(e.ankle, b.shank, a), hip = go(knee, b.thigh, a), shoulder = go(hip, b.trunk, a); return { ...e, knee, hip, shoulder, elbow: elbowOf(b, shoulder, e.hand, -1) }; },
  'overhead-press': handTo('overhead-press', (b, e) => add(e.shoulder, 13, 3), -1),
  'bench-press': bench(), 'close-grip-bench': bench(),
  'floor-press': handTo('floor-press', (b, e) => add(e.shoulder, 1, (b.upper + b.fore) * .985), -1),
  'chest-fly'(b, t) {
    const e = POSES['chest-fly'](b), limbs = e.limbs.map(l => { if (!isArm(l)) return l; const [s, el, hd] = l.pts, d = Math.sign(s[0]); return { ...l, pts: [s, mixP([d * (Math.abs(s[0]) + 3), s[1] + 1], el, t), mixP([d * 9, s[1] + 2], hd, t)] }; });
    return { ...e, limbs };
  },
  dip(b, t) { const e = POSES.dip(b), top = [e.hand[0] - 1, e.hand[1] + (b.upper + b.fore) * .995], d = mixP([top[0] - e.shoulder[0], top[1] - e.shoulder[1]], [0, 0], t), p = {}; for (const k of ['shoulder', 'hip', 'knee', 'ankle', 'foot']) p[k] = add(e[k], ...d); return { ...e, ...p, elbow: elbowOf(b, p.shoulder, e.hand, -1) }; },
  'bench-dip'(b, t) { const e = POSES['bench-dip'](b), shoulder = mixP(add(e.shoulder, 5, -23), e.shoulder, t), hip = go(shoulder, b.trunk, 172); return { ...e, shoulder, hip, knee: knee2Of(b, hip, e.ankle), elbow: elbowOf(b, shoulder, e.hand, 1) }; },
  'lateral-raise'(b, t) { const e = POSES['lateral-raise'](b); return { ...e, limbs: e.limbs.map(l => { if (!isArm(l)) return l; const s = l.pts[0], d = Math.sign(s[0]); return t === 1 ? l : { ...l, pts: sideArm(b, s, d, mix(10, 86.4, t), mix(2, -1.5, t)) }; }) }; },
  'triceps-pushdown': fore('triceps-pushdown', 55), 'triceps-extension': fore('triceps-extension', -110),
  'biceps-curl'(b, t) { const { elbow2, hand2, ...e } = POSES['biceps-curl'](b), hand = go(e.elbow, b.fore, mix(170, 38, t)); return { ...e, hand, bar: hand }; },

  'pull-up': hang2('pull-up'), 'chin-up': hang2('chin-up'),
  'lat-pulldown'(b, t) { const e = POSES['lat-pulldown'](b), hand = mixP(e.hand, add(e.shoulder, 15, -3), t), top = e.ropes[0][1]; return { ...e, hand, elbow: elbowOf(b, e.shoulder, hand, -1), bar: hand, ropes: [[hand, top]] }; },
  row: handTo('row', (b, e) => add(e.shoulder, 1, -(b.upper + b.fore) * .985), -1),
  'dumbbell-row': handTo('dumbbell-row', (b, e) => add(e.shoulder, 1, -(b.upper + b.fore) * .985), -1),
  'seated-row': handTo('seated-row', (b, e) => add(e.shoulder, (b.upper + b.fore) * .96, -13), -1),
  'face-pull': handTo('face-pull', (b, e) => add(e.shoulder, (b.upper + b.fore) * .97, 6), -1),

  'sit-to-stand'(b, t) {
    const e = POSES['sit-to-stand'](b), hip = mixP([-b.thigh * .93, 51], e.hip, t), shoulder = go(hip, b.trunk, mix(6, 0, t) + 34 * Math.sin(Math.PI * Math.min(1, t * 1.15)) * (1 - t * .3));
    return { ...e, hip, knee: kneeOf(b, e.ankle, hip), shoulder, ...reach(b, shoulder, 176 - .6 * dirOf(hip, shoulder), 25 + dirOf(hip, shoulder), .8) };
  },
  'step-up'(b, t) {
    const e = POSES['step-up'](b), low = [-34, 0], k = Math.max(0, (t - .15) / .85), hip = mixP([-22, (b.thigh + b.shank) * .98], e.hip, t), ankle2 = t === 1 ? e.ankle2 : add(mixP(low, e.ankle2, k), 0, 9 * Math.sin(Math.PI * k)), shoulder = go(hip, b.trunk, 16 * (1 - t) + 8 * Math.sin(Math.PI * t));
    return { ...e, hip, shoulder, knee: kneeOf(b, e.ankle, hip), ankle2, knee2: knee2Of(b, hip, ankle2), toe2: add(ankle2, mix(14, 9, k), mix(0, -4, k)), ...reach(b, shoulder, 176, 168) };
  },
  'calf-raise'(b, t) { const e = POSES['calf-raise'](b), p = {}; for (const k of ['ankle', 'knee', 'hip', 'shoulder', 'elbow', 'hand']) p[k] = add(e[k], 0, -8 * (1 - t)); return { ...e, ...p, foot: mixP([b.foot * .72, 0], e.foot, t) }; },
  'leg-press'(b, t) {
    const e = POSES['leg-press'](b), a = dirOf(e.hip, e.ankle), d = go([0, 0], ((b.thigh + b.shank) * .975 - far(e.hip, e.ankle)) * (1 - t), a), ankle = add(e.ankle, ...d);
    return { ...e, ankle, knee: knee2Of(b, e.hip, ankle), foot: add(e.foot, ...d), limbs: [{ ...e.limbs[0], pts: e.limbs[0].pts.map(q => add(q, ...d)) }, e.limbs[1]] };
  },
  'leg-extension'(b, t) { const e = POSES['leg-extension'](b), a = mix(186, 90, t), ankle = go(e.knee, b.shank, a); return { ...e, ankle, foot: go(ankle, far(e.ankle, e.foot), a - 90 + dirOf(e.ankle, e.foot)) }; },
  'leg-curl'(b, t) { const e = POSES['leg-curl'](b), a = mix(-92, 0, t), ankle = go(e.knee, b.shank, a); return { ...e, ankle, foot: go(ankle, far(e.ankle, e.foot), a + dirOf(e.ankle, e.foot)) }; },

  'bird-dog': alt((b, t) => {
    const e = POSES['bird-dog'](b), s = { hip: e.hip, shoulder: e.shoulder, knee: e.knee2, ankle: e.ankle2, foot: e.toe2, elbow: e.elbow2, hand: e.hand2 };
    const { ankle, knee, foot, elbow, hand } = tween(s, { hip: e.hip, shoulder: e.shoulder, knee: e.knee, ankle: e.ankle, foot: e.foot, elbow: e.elbow, hand: e.hand }, t, 'hip'); return { ...e, ankle, knee, foot, elbow, hand };
  }),
  'dead-bug': alt((b, t) => {
    const e = POSES['dead-bug'](b), mk = o => ({ hip: e.hip, shoulder: e.shoulder, knee2: o.k, ankle2: o.a, toe2: o.f, elbow2: o.e, hand2: o.h });
    const { knee2, ankle2, toe2, elbow2, hand2 } = tween(mk({ k: e.knee, a: e.ankle, f: e.foot, e: e.elbow, h: e.hand }), mk({ k: e.knee2, a: e.ankle2, f: e.toe2, e: e.elbow2, h: e.hand2 }), t, 'hip'); return { ...e, knee2, ankle2, toe2, elbow2, hand2 };
  }),
  superman(b, t) { const e = POSES.superman(b), hip = e.hip, shoulder = go(hip, b.trunk, 90), knee = go(hip, b.thigh, -91), ankle = go(knee, b.shank, -91); return { ...e, ...tween({ hip, shoulder, knee, ankle, foot: go(ankle, 11, -86), ...reach(b, shoulder, 92, 92) }, e, t, 'hip') }; },
  crunch(b, t) { const e = POSES.crunch(b), shoulder = go(e.hip, b.trunk, mix(-89, dirOf(e.hip, e.shoulder), t)); return { ...e, shoulder, elbow: add(shoulder, -4, 22), hand: add(shoulder, -12, 12) }; },
  'sit-up'(b, t) { const e = POSES['sit-up'](b), a = mix(-89, 12, t), shoulder = go(e.hip, b.trunk, a); return { ...e, shoulder, ...reach(b, shoulder, a + 148, a - 2, .8) }; },
  'straight-leg-raise'(b, t) { const e = POSES['straight-leg-raise'](b), a = mix(90, 45, t), knee = go(e.hip, b.thigh, a), ankle = go(knee, b.shank, a); return { ...e, knee, ankle, foot: go(ankle, 11, a - 85) }; },
  clamshell(b, t) { return { ...POSES.clamshell(b), open: t }; },

  march: alt((b, t) => {
    const e = POSES.march(b), p = tween({ hip: e.hip, knee2: [0, b.shank], ankle2: [0, 0], toe2: [b.foot * .72, 0] }, { hip: e.hip, knee2: e.knee2, ankle2: e.ankle2, toe2: e.toe2 }, t, 'hip'), h = reach(b, e.shoulder, mix(178, 170, t), mix(170, 95, t));
    return { ...e, ...p, ...h };
  }),
  'jumping-jack'(b, t) {
    const e = POSES['jumping-jack'](b), hop = 7 * Math.sin(Math.PI * t), L = b.thigh + b.shank, legs = mix(8, 28, t), hipY = Math.sqrt(L * L - (legs - 6) ** 2) + hop, shY = hipY + b.trunk;
    return { ...e, limbs: e.limbs.map(l => {
      if (isArm(l)) { const d = Math.sign(l.pts[0][0]); return t === 1 ? l : { ...l, pts: sideArm(b, [l.pts[0][0], shY], d, mix(12, 140, t)) }; }
      if (l.pts.length !== 4 || t === 1) return l;
      const d = Math.sign(l.pts[2][0]); return { ...l, pts: [[d * 6, hipY], [d * (6 + (legs - 6) * b.thigh / L), hop + (hipY - hop) * b.shank / L], [d * legs, hop], [d * (legs + 7), hop - .6]] };
    }) };
  },
  'mountain-climber': alt((b, t) => {
    const e = POSES['mountain-climber'](b), p = tween({ hip: e.hip, knee2: e.knee, ankle2: e.ankle, toe2: [e.ankle[0] + 4, -1] }, { hip: e.hip, knee2: e.knee2, ankle2: e.ankle2, toe2: e.toe2 }, t, 'hip');
    return { ...e, ...p, ankle2: [p.ankle2[0], Math.max(mix(7, e.ankle2[1], t), p.ankle2[1])] };
  }),
  burpee: Object.assign((b, t) => {   // 站 → 蹲下手撐地 → 腳往後跳 → 收回來 → 跳起來
    const e = POSES.burpee(b), y = b.shank + b.thigh, stand = { ankle: [0, 0], knee: [0, b.shank], hip: [0, y], shoulder: [0, y + b.trunk], foot: [b.foot * .72, 0], ...reach(b, [0, y + b.trunk], 178, 170) };
    const c = bent(b, 32, 52, 62), hand = [c.shoulder[0] + 8, 1], low = { ...c, foot: [b.foot * .72, 0], hand, elbow: elbowOf(b, c.shoulder, hand, -1) };
    const m = POSES['mountain-climber'](b), dx = hand[0] - m.hand[0], mv = q => add(q, dx, 0), plank = { ankle: mv(m.ankle), knee: mv(m.knee), hip: mv(m.hip), shoulder: mv(m.shoulder), elbow: mv(m.elbow), hand: mv(m.hand), foot: add(mv(m.ankle), 5, -6) };
    const K = [stand, low, plank, plank, low, stand, { ankle: e.ankle, knee: e.knee, hip: e.hip, shoulder: e.shoulder, foot: e.foot, elbow: e.elbow, hand: e.hand }, stand], T = [0, .2, .36, .48, .62, .78, .88, 1];
    const i = Math.max(0, Math.min(K.length - 2, T.findIndex(x => x > t) - 1)), k = (t - T[i]) / (T[i + 1] - T[i]), s = (1 - Math.cos(Math.PI * k)) / 2, p = tween(K[i], K[i + 1], t >= 1 ? 1 : s);
    return { ...e, ...p };
  }, { loop: true }),

  /* 只有圖的動作（variants.mjs） */
  ...Object.fromEntries(['pallof-tall', 'pallof-half', 'pallof-tandem', 'pallof'].map(id => [id, handTo(id, (b, e) => add(e.shoulder, 13, -13), -1)])),
  'pallof-rotation': Object.assign((b, t) => {   // 手從胸口推直 → 身體轉開（從側面看手往身體靠）→ 轉回來 → 收回胸口
    const e = ALL['pallof-rotation'](b), near = add(e.shoulder, 13, -13), u = x => (1 - Math.cos(Math.PI * Math.max(0, Math.min(1, x)))) / 2, out = t < .5 ? u(t / .22) : u((1 - t) / .22), turn = u(1 - Math.abs(t - .5) / .24);
    const h0 = mixP(near, e.hand, out), el0 = elbowOf(b, e.shoulder, h0, -1), k = Math.cos(turn * 58 * TAU), sq = q => [e.shoulder[0] + (q[0] - e.shoulder[0]) * k, q[1]], hand = sq(h0);
    return { ...e, hand, elbow: sq(el0), ropes: [[hand, e.ropes[0][1]]] };
  }, { loop: true }),
  'incline-push-up': press('incline-push-up', 'ankle', (b, e, a) => { const knee = go(e.ankle, b.shank, a); return { knee, hip: go(knee, b.thigh, a) }; }),
  'feet-up-push-up': press('feet-up-push-up', 'ankle', (b, e, a) => { const knee = go(e.ankle, b.shank, a); return { knee, hip: go(knee, b.thigh, a) }; }),
  'handstand-push-up'(b, t) { const e = ALL['handstand-push-up'](b), d = (e.shoulder[1] - 31) * (1 - t), p = {}; for (const k of ['shoulder', 'hip', 'knee', 'ankle', 'foot']) p[k] = add(e[k], 0, -d); return { ...e, ...p, elbow: elbowOf(b, p.shoulder, e.hand, 1) }; },
  'incline-dumbbell-press': handTo('incline-dumbbell-press', (b, e) => add(e.shoulder, 12, 10), -1),
  'standing-dumbbell-press': handTo('standing-dumbbell-press', (b, e) => add(e.shoulder, 13, 3), -1),
  'one-arm-press': handTo('one-arm-press', (b, e) => add(e.shoulder, 13, 3), -1),

  /* 別的清單常收的基本動作（variants.mjs 後半） */
  'hip-hinge'(b, t) { const e = ALL['hip-hinge'](b), p = tween(up(b), e, t), hand = onThigh(b, p, mix(8, 25, t)); return { ...e, ...p, hand, elbow: elbowOf(b, p.shoulder, hand, 1) }; },
  'step-touch': Object.assign((b, u) => {   // 右腳往旁邊踏 → 左腳併過來 → 左腳踏回去 → 右腳併回來
    const d = 25, k = x => ease((u - x) / .25), R = 8.6 + d * (k(0) - k(.75)), Lf = -8.6 + d * (k(.25) - k(.5)), lift = x => u >= x && u < x + .25 ? 5 * Math.sin(Math.PI * (u - x) / .25) : 0;
    return { free: true, fig: frontStand(b, (R + Lf) / 2, -Lf, R, [lift(.25) + lift(.5), lift(0) + lift(.75)], Math.sin(2 * Math.PI * u)), marks: [] };
  }, { loop: true }),
  'chin-tuck'(b, t) { const e = ALL['chin-tuck'](b); return { ...e, head: [0, mix(8.5, -4, t)], look: mix(9, 0, t) }; },
  'scap-retraction'(b, t) { const e = ALL['scap-retraction'](b); return { ...e, ...reach(b, e.shoulder, 174 + 28 * t, mix(86, 78, t)) }; },
  't-spine-rotation'(b, t) {   // 手肘從朝下轉到朝上；轉的時候手肘朝著我們，看起來比較短
    const e = ALL['t-spine-rotation'](b), a = mix(152, 28, t), elbow = go(e.shoulder, b.upper * (1 - .5 * Math.sin(Math.PI * t)), a), nape = add(e.shoulder, 9, 2);
    return { ...e, elbow, hand: mixP(nape, e.hand, t * t), look: mix(8, e.look, t) };
  },
  'open-book'(b, t) {   // 手從前面舉到正上方（朝著我們，看起來變短）再放到背後
    const e = ALL['open-book'](b), c = Math.cos(Math.PI * t), sn = Math.sin(Math.PI * t), s = e.shoulder;
    return { ...e, elbow: [s[0] - 3 * sn, s[1] + b.upper * c], hand: [s[0] - 6 * sn, s[1] + (b.upper + b.fore) * c], look: mix(0, e.look, t) };
  },
  'thread-needle'(b, t) {   // 手往上打開 → 放下來 → 從身體下面穿過去，肩膀跟著放低
    const e = ALL['thread-needle'](b), q = quad(b), L = b.upper + b.fore, shoulder = mixP(q.shoulder, e.shoulder, ease((t - .35) / .65)), z = dirOf(e.shoulder, e.hand) + 360, a = mix(-12, z, t);
    const r = Math.min(L, mix(L, far(e.shoulder, e.hand), ease((t - .08) / .4)), Math.cos(a * TAU) < -.05 ? (shoulder[1] - 2.5) / -Math.cos(a * TAU) : L), hand = go(shoulder, r, a);
    return { ...e, shoulder, hand, elbow: go(shoulder, r * b.upper / L, a), elbow2: elbowOf(b, shoulder, e.hand2, -1), look: mix(-42, e.look, t) };
  },
  'pass-through'(b, t) { return { free: true, fig: passFig(b, t), marks: [] }; },
  'hip-90-90': Object.assign((b, u) => ({ free: true, fig: sit9090(b, Math.cos(2 * Math.PI * u)), marks: [] }), { loop: true }),
  'reverse-plank'(b, t) {   // 坐著 → 臀部撐起來
    const e = ALL['reverse-plank'](b), L = b.thigh + b.shank, hip = mixP([e.ankle[0] - Math.sqrt(L * L - (9 - e.ankle[1]) ** 2) + .5, 9], e.hip, t), shoulder = go(hip, b.trunk, mix(-40, dirOf(e.hip, e.shoulder), t));   // 坐著的時候腿也是伸直的
    return { ...e, hip, shoulder, knee: knee2Of(b, hip, e.ankle), elbow: elbowOf(b, shoulder, e.hand, 1) };
  },
  'plank-shoulder-tap': alt((b, t) => { const e = ALL['plank-shoulder-tap'](b); return { ...e, hand: add(mixP(e.hand, add(e.shoulder, 4, -8), t), 0, 6 * Math.sin(Math.PI * t)), elbow: mixP(e.elbow, add(e.shoulder, -11, -27.5), t) }; }),
  'hollow-hold'(b, t) {
    const e = ALL['hollow-hold'](b), hip = e.hip, shoulder = go(hip, b.trunk, -89), knee = go(hip, b.thigh, 89), ankle = go(knee, b.shank, 89);
    return { ...e, ...tween({ hip, shoulder, knee, ankle, foot: go(ankle, 11, 12), ...reach(b, shoulder, -88, -88) }, e, t, 'hip'), look: mix(0, e.look, t) };
  },
  'bear-crawl': Object.assign((b, u) => crawl(b, u), { loop: true }),
  'towel-row'(b, t) {
    const e = ALL['towel-row'](b), a = mix(27, 7, t), knee = go(e.ankle, b.shank, -a), hip = go(knee, b.thigh, -a), shoulder = go(hip, b.trunk, -a), A = e.ropes[0][1], d = dirOf(shoulder, A);
    const hand = mixP(go(shoulder, (b.upper + b.fore) * .98, d), e.hand, t);
    return { ...e, knee, hip, shoulder, hand, elbow: elbowOf(b, shoulder, hand, -1), ropes: [[hand, A]] };
  },
  'archer-push-up': Object.assign((b, u) => ({ free: true, fig: archer(b, u < .5 ? 1 : -1, Math.sin(Math.PI * (u < .5 ? u : u - .5) * 2) ** 2), marks: [] }), { loop: true }),
  'hindu-push-up': Object.assign((b, u) => { const [pike, low, upd] = hindu(b), p = seq([pike, low, upd, pike], [0, .36, .66, 1], u, 'hand'); const w = Math.max(0, 1 - Math.abs(u - .66) / .2), c = dirOf(p.hip, p.shoulder) * TAU; return { ...pike, ...p, ...(w ? { spine: [(p.hip[0] + p.shoulder[0]) / 2 + Math.cos(c) * 9 * w, (p.hip[1] + p.shoulder[1]) / 2 - Math.sin(c) * 9 * w] } : {}), look: u < .36 ? mix(18, 0, ease(u / .36)) : u < .66 ? mix(0, -24, ease((u - .36) / .3)) : mix(-24, 18, ease((u - .66) / .34)) }; }, { loop: true }),
  'pseudo-planche-push-up': press('pseudo-planche-push-up', 'ankle', (b, e, a) => { const knee = go(e.ankle, b.shank, a); return { knee, hip: go(knee, b.thigh, a) }; }),
  'body-saw'(b, t) { return saw(b, mix(-11, 8, t)); },
  'windshield-wiper': Object.assign((b, u) => ({ free: true, fig: wiper(b, Math.sin(2 * Math.PI * u)), marks: [] }), { loop: true }),
  halo: Object.assign((b, u) => ({ free: true, fig: haloFig(b, u), marks: [] }), { loop: true }),
  'overhead-carry': walk('overhead-carry', 40, 7, 1),
  'skater-squat'(b, t) {
    const e = ALL['skater-squat'](b), s = bent(b, 3, 178, 2), knee2 = go(s.hip, b.thigh, 176), ankle2 = go(knee2, b.shank, -100);
    return { ...e, ...tween({ ...s, knee2, ankle2, toe2: go(ankle2, 11, -170), ...reach(b, s.shoulder, 172, 160) }, e, t) };
  },
  'shrimp-squat'(b, t) {
    const e = ALL['shrimp-squat'](b), s = bent(b, 3, 178, 2), knee2 = go(s.hip, b.thigh, 178), ankle2 = go(knee2, b.shank, -14);
    const p = tween({ ...s, knee2, ankle2, toe2: go(ankle2, 11, 30), ...reach(b, s.shoulder, 172, 160) }, e, t);
    return { ...e, ...p, hand2: p.ankle2, elbow2: elbowOf(b, p.shoulder, p.ankle2, -1) };
  },
  'reverse-nordic'(b, t) { const e = ALL['reverse-nordic'](b), a = mix(2, 38, t), hip = go(e.knee, b.thigh, -a), shoulder = go(hip, b.trunk, -a); return { ...e, hip, shoulder, ...reach(b, shoulder, mix(130, 100, t), mix(100, 92, t)) }; },
  'jefferson-curl'(b, t) { return jeff(b, t); },
  warrior(b, t) {   // 前後腳站好 → 前腳彎下去、手舉過頭
    const e = ALL.warrior(b), L = b.thigh + b.shank - .4, mx = (e.ankle[0] + e.ankle2[0]) / 2, top = [mx - 4, Math.sqrt(L * L - (mx - 4 - e.ankle2[0]) ** 2) - 1], hip = mixP(top, e.hip, t), shoulder = go(hip, b.trunk, 0), a = mix(172, 1, t);
    return { ...e, hip, shoulder, knee: kneeOf(b, e.ankle, hip), knee2: knee2Of(b, hip, e.ankle2), ...reach(b, shoulder, a, a - 6 * Math.sin(Math.PI * t)) };
  },
  'crab-walk': Object.assign((b, u) => crab(b, u), { loop: true }),
  'skin-the-cat': Object.assign((b, t) => { const K = cat(b), p = seq(K, [0, .14, .5, .72, 1], t, 'shoulder'); return { ...K[0], ...p, hand: K[0].hand, elbow: elbowOf(b, p.shoulder, K[0].hand, 1) }; }, { still: .5 }),   // still：示意圖的第二張拿做到一半（倒過來）那一格
  'stir-the-pot': Object.assign((b, u) => pot(b, u), { loop: true }),
  'wall-ball': Object.assign((b, u) => {   // 蹲下去 → 站起來把球丟到牆上 → 接住
    const e = ALL['wall-ball'](b), sh = up(b).shoulder, h0 = add(sh, 12, -21), s = { ...up(b), hand: h0, elbow: elbowOf(b, sh, h0, -1) }, hi = { ...up(b), ...reach(b, up(b).shoulder, 24, 18) }, wx = e.boxes[0][0] - 14;
    const p = u < .3 ? tween(s, e, ease(u / .3)) : u < .54 ? tween(e, hi, ease((u - .3) / .24)) : u < .86 ? hi : tween(hi, s, ease((u - .86) / .14));
    const held = add(p.hand, 5, 10), rel = add(hi.hand, 5, 10), k = (u - .54) / .32, ball = u >= .54 && u < .86 ? [mix(rel[0], wx, Math.sin(Math.PI * k)), mix(rel[1], 214, Math.sin(Math.PI * k))] : held;
    return { ...e, ...p, balls: [[ball[0], ball[1], 14]] };
  }, { loop: true }),
  'dragon-flag'(b, t) { const e = ALL['dragon-flag'](b), d = mix(13, 64, t), hip = go(e.shoulder, b.trunk, d), knee = go(hip, b.thigh, d), ankle = go(knee, b.shank, d); return { ...e, hip, knee, ankle, foot: go(ankle, 11, d - 80), look: 90 - d }; },
  'standing-row': handTo('standing-row', (b, e) => add(e.shoulder, (b.upper + b.fore) * .94, -17), -1),
  'single-leg-squat'(b, t) {
    const e = ALL['single-leg-squat'](b), s = bent(b, 3, 178, 2), knee2 = go(s.hip, b.thigh, 150), p = tween({ ...s, knee2, ankle2: go(knee2, b.shank, 158), toe2: go(go(knee2, b.shank, 158), 13, 70), ...reach(b, s.shoulder, 150, 146) }, e, t);
    return { ...e, ...p };
  },
  /* 動作庫另外畫的（library.mjs） */
  ...LIB_MOVES,
};
/* 左右換邊（輪流的動作） */
const PAIR = [['knee', 'knee2'], ['ankle', 'ankle2'], ['foot', 'toe2'], ['elbow', 'elbow2'], ['hand', 'hand2']];
export function flip(p) { const q = { ...p }; for (const [a, b] of PAIR) if (p[b]) { q[a] = p[b]; q[b] = p[a] || [p.ankle[0] + 18, p.ankle[1]]; } return q; }
/* 一輪幾秒（沒寫的 3.4 秒；輪流的是左右各一次） */
const SEC = { 'farmer-walk': 1.3, 'tandem-walk': 2, march: 3, 'jumping-jack': 1.6, 'mountain-climber': 2.4, burpee: 5.5, 'pallof-rotation': 6, 'step-touch': 2.6, 't-spine-rotation': 5, 'open-book': 6, 'thread-needle': 6, 'pass-through': 5, 'hip-90-90': 6, 'reverse-plank': 5, 'plank-shoulder-tap': 4, 'hollow-hold': 5, 'bear-crawl': 1.8, 'crab-walk': 1.8, 'archer-push-up': 6, 'hindu-push-up': 5, 'windshield-wiper': 5, halo: 4, 'overhead-carry': 1.4, 'skin-the-cat': 9, 'stir-the-pot': 3, 'wall-ball': 3.2, 'dragon-flag': 5, warrior: 6, 'jefferson-curl': 7, 'kettlebell-swing': 2.2, 'bird-dog': 7, 'dead-bug': 7 };
export const secOf = id => SEC[id] || 3.4;
/* 一輪：n 格的姿勢。來回的動作兩頭各停一下；輪流的左右各做一次；撐著不動的只有一格 */
export function frames(id, b, n = 40) {
  const f = MOTION[id];
  if (!f) return ALL[id] ? [ALL[id](b)] : [];
  if (f.loop) return Array.from({ length: n }, (_, i) => f(b, i / n));
  const rep = Array.from({ length: n }, (_, i) => { const u = i / n, v = u < .5 ? u * 2 : 2 - u * 2, k = Math.max(0, Math.min(1, (v - .08) / .84)); return f(b, (1 - Math.cos(Math.PI * k)) / 2); });
  return f.alt ? [...rep, ...rep.map(flip)] : rep;
}

// 動作庫（圖示/動作庫.js）裡的動作另外畫的示範：沒有角度標準，只有會動的人。哪個動作用哪一個寫在 catalog.json。
// LIB_MOVES[id](b, t)：t 從 0（一頭）到 1（另一頭），跟 motion.mjs 一樣；LIBRARY[id](b) 是 t = 1 的姿勢（清單的小圖、減少動態效果的人看這個）。
// 座標和 poses.mjs 一樣：x 往前（往右）、y 往上、地面 y = 0；方向 0 往上、90 往前、180 往下、-90 往後。
// 手裡拿的東西不畫在這裡：catalog.json 的冒號後面寫（沒寫就是空手）。
// loop：一圈一直往前走（蹲下再跳）；alt：左右輪流；LIB_LOOSE：手肘朝著我們張開的，從側面看上臂會變短。
import { go, joint, arm, stand, POSES } from './poses.mjs';

const mix = (a, b, t) => a + (b - a) * t, mixP = (a, b, t) => [mix(a[0], b[0], t), mix(a[1], b[1], t)], add = (a, x, y) => [a[0] + x, a[1] + y];
const dirOf = (a, b) => Math.atan2(b[0] - a[0], b[1] - a[1]) * 180 / Math.PI;
const ease = (t, a, z) => { const k = Math.max(0, Math.min(1, (t - a) / (z - a))); return (1 - Math.cos(Math.PI * k)) / 2; };
/* 手：上臂、前臂的方向各從 from 轉到 to */
const swing = (b, s, from, to, t) => arm(b, s, mix(from[0], to[0], t), mix(from[1], to[1], t));
/* 手到 hand，手肘自己彎（side：-1 手肘在後面或下面，1 在前面或上面） */
const reach = (b, s, hand, side = -1) => ({ hand, elbow: joint(s, hand, b.upper, b.fore, side) });
/* 腳踝、臀部固定，膝蓋自己彎 */
const kneeOf = (b, ankle, hip) => joint(ankle, hip, b.shank, b.thigh, -1), knee2Of = (b, hip, ankle) => joint(hip, ankle, b.thigh, b.shank, 1);

/* 手撐著的一直線身體（腳尖著地、頭在右邊）：肩膀離地 h */
const bodyLine = (b, h) => { const len = b.shank + b.thigh + b.trunk, ankle = [0, 7], up = 90 - Math.asin((h - 7) / len) * 180 / Math.PI; return { ankle, knee: go(ankle, b.shank, up), hip: go(ankle, b.shank + b.thigh, up), shoulder: go(ankle, len, up) }; };
/* 手肘兩種彎法挑比較低的那個 */
const lowOf = (b, s, hand) => { const a = joint(s, hand, b.upper, b.fore, 1), z = joint(s, hand, b.upper, b.fore, -1); return a[1] < z[1] ? a : z; };
/* 手放在 H 高的地方做伏地挺身：t = 0 手打直，t = 1 胸口放低 */
const pushAt = (b, t, H) => { const L = (b.upper + b.fore) * .985, X = bodyLine(b, H + L * .8).shoulder[0], q = bodyLine(b, mix(H + L, H + 12, t)), hand = [X, H], a = joint(q.shoulder, hand, b.upper, b.fore, 1), z = joint(q.shoulder, hand, b.upper, b.fore, -1); return { ...q, hand, elbow: a[0] < z[0] ? a : z, toes: true }; };
/* 吊在單槓上（側面）：up 身體往上幾公分 */
const hang = (b, up) => { const H = b.shank + b.thigh + b.trunk + b.upper + b.fore + 32, hand = [0, H], shoulder = [-2, H - (b.upper + b.fore) * .985 + up], hip = go(shoulder, b.trunk, 180), knee = go(hip, b.thigh, 178), ankle = go(knee, b.shank, 180); return { hand, shoulder, hip, knee, ankle, foot: go(ankle, 11, 138), limbs: [{ pts: [[-5, H - 1], [5, H - 1]], w: 5 }], box: [[0, H + 8], [0, 0], [40, 0]] }; };

/* ---------- 身體的幾種擺法 ---------- */
const tall = b => stand(b, 0, 180, 0);
/* 坐在椅子上：lean 上身往前幾度；pad 有椅背 */
const seat = (b, lean = 0, pad = false) => {
  const hip = [0, b.shank], shoulder = go(hip, b.trunk, lean), back = d => go(go(hip, d, lean), 8.5, lean - 90);
  return { ankle: [b.thigh, 0], knee: [b.thigh, b.shank], hip, shoulder, boxes: [[-15, 0, b.thigh * .62, b.shank - 5]], ...(pad ? { limbs: [{ pts: [back(-4), back(b.trunk * .92)], w: 6 }] } : {}) };
};
/* 仰躺在平椅上：頭在左邊，腳踩地 */
const lie = (b, y = 50) => { const shoulder = [0, y], hip = [b.trunk, y], ankle = [hip[0] + b.thigh * .8, 0]; return { ankle, knee: knee2Of(b, hip, ankle), hip, shoulder, boxes: [[-26, 0, hip[0] + 9, y - 8]] }; };
/* 靠在斜椅上：椅背往後倒 deg 度（跟 variants.mjs 的上斜啞鈴臥推同一張椅子） */
const recline = (b, deg = 55) => {
  const hip = [0, 44], shoulder = go(hip, b.trunk, -deg), ankle = [b.thigh * .82, 0], back = d => { const q = go(hip, d, -deg); return go(q, 11.5, -deg - 90); };
  return { ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1), hip, shoulder, limbs: [{ pts: [back(-8), back(b.trunk + 18)], w: 7 }], boxes: [[-10, 0, -3, 34], [-16, 30, 12, 37]] };
};
/* 趴在斜椅上：胸口靠著椅背，腳在後面踩地 */
const prone = (b, deg = 48) => {
  const ankle = [0, 0], knee = go(ankle, b.shank, 8), hip = go(knee, b.thigh, 14), shoulder = go(hip, b.trunk, deg), pad = d => go(go(hip, d, deg), 10, deg + 90);
  return { ankle, knee, hip, shoulder, limbs: [{ pts: [pad(2), pad(b.trunk + 2)], w: 7 }], boxes: [[pad(10)[0] - 3, 0, pad(10)[0] + 4, pad(10)[1]]] };
};
/* 扛著槓或抱著東西蹲：小腿往前 a、膝蓋夾角 k、上身往前 tr，從站直（t = 0）到蹲下（t = 1） */
const squatTo = (b, t, a, k, tr) => stand(b, mix(2, a, t), mix(178, k, t), mix(2, tr, t));

/* 躺在下斜椅上：頭在左下、膝蓋勾在右上 */
const decline = (b, deg = 20) => {
  const shoulder = [0, 34], hip = go(shoulder, b.trunk, 90 - deg), knee = go(hip, b.thigh, 90 - deg - 4), ankle = go(knee, b.shank, 176), pad = d => go(go(shoulder, d, 90 - deg), 8.5, 180 - deg);
  return { shoulder, hip, knee, ankle, foot: go(ankle, 11, 84), limbs: [{ pts: [pad(-24), pad(b.trunk + b.thigh * .92)], w: 7 }], boxes: [[pad(0)[0] - 3, 0, pad(0)[0] + 3, pad(0)[1] - 3], [knee[0] - 8, 0, knee[0] - 2, knee[1] - 9]] };
};
/* 手往兩邊張開（朝著我們，從側面看變短）：t = 0 手垂向 down 的方向，t = 1 張到肩膀的高度 */
const flyArm = (b, s, t, down) => { const L = b.upper + b.fore, k = 1 - t; return { elbow: go(add(s, 0, 0), b.upper * (.12 + .88 * k), down + 180 * 0), hand: go(s, L * (.1 + .88 * k), down) }; };

/* 整個人搬到別的地方（跳起來、往前跳） */
const shift = (j, dx, dy) => { const p = {}; for (const k in j) p[k] = Array.isArray(j[k]) && typeof j[k][0] === 'number' ? add(j[k], dx, dy) : j[k]; return p; };
const airOf = (t, a, z) => Math.sin(Math.PI * Math.max(0, Math.min(1, (t - a) / (z - a))));
/* 仰躺在地上 */
const supine = b => ({ shoulder: [0, 6], hip: [b.trunk, 6] });
const floorArm = b => ({ elbow: [b.upper * .95, 3], hand: [b.upper + b.fore - 3, 3] });
/* 蹲一下跳起來：down 蹲多深（0–1）、air 離地多高（0–1） */
const hop = (b, t, h, deep = [26, 100, 26]) => {
  const down = ease(t, 0, .2) - ease(t, .2, .32) + .6 * (ease(t, .8, .9) - ease(t, .9, 1)), air = airOf(t, .3, .8);
  return { down, air, j: shift(squatTo(b, down, ...deep), 0, h * air) };
};

/* 仰躺、膝蓋彎著腳踩地，上身可以捲起來：up 是上身離地的角度 */
const crunchBody = (b, up) => { const hip = [0, 6], ankle = [b.thigh * .9, 0]; return { hip, ankle, knee: knee2Of(b, hip, ankle), shoulder: go(hip, b.trunk, -89 + up) }; };

/* ---------- 正面看的人（側平舉、夾胸、開合這類要從正面才看得懂的） ----------
   spread 兩腳離中線多遠、drop 蹲下去多少、out 膝蓋往外多少、up 整個人離地多高；
   arms 左右各一個：[a, k] 手臂從垂著（0）往外抬 a 度、手肘再彎 k 度，或 { pts: [手肘, 手] }；legs 可以自己給四個點。
   lines 畫繩子、彈力帶（c: 'band'）、椅子（c: 'wood'）；pulleys 滑輪；dumb 哪幾隻手拿啞鈴（0 左、1 右）。 */
const RADF = Math.PI / 180;
/* 上半身側彎：把站直時的點轉到往右彎 tilt 度（以骨盆為軸）、再往右移 x 之後的位置；y 是站直時肩膀的高度 */
const tip = (b, tilt = 0, x = 0, y) => { const h = y - b.trunk, c = Math.cos(tilt * RADF), s = Math.sin(tilt * RADF); return q => [x + q[0] * c + (q[1] - h) * s, h - q[0] * s + (q[1] - h) * c]; };
const akimbo = (b, d, y, T = q => q) => ({ pts: [T([d * (b.shoulders / 2 + 13), y - 24]), T([d * (b.shoulders / 2 - 1), y - 44])] });   // 手扠腰
const post = (x, top) => ({ pts: [[x, 0], [x, top]], c: 'wood', w: 5 });
const rack = y => [post(-36, y + 34), post(36, y + 34), { pts: [[-36, y - 20], [36, y - 20]], c: 'wood', w: 4 }].map(l => ({ ...l, behind: true }));   // 人後面的架子，彈力帶繞在橫桿上
const barOnBack = (y, T, R = 62) => [{ pts: [T([-R, y + 3]), T([R, y + 3])], w: 3 }, ...[-1, 1].map(d => ({ pts: [T([d * (R - 7), y - 10]), T([d * (R - 7), y + 16])], w: 7 }))];
const onBar = (b, d, y, T) => ({ pts: [T([d * (b.shoulders / 2 + 10), y - 19]), T([d * (b.shoulders / 2 + 15), y + 2])] });
const frontPose = (b, { spread = 8, drop = 0, out = 0, up = 0, sit = false, arms, legs = [], lean = null, shYTo, ...more }) => {   // sit：坐著（大腿朝著我們，看起來短）
  const L = b.thigh + b.shank, hipY = sit ? b.shank + 5 : Math.sqrt(L * L - (spread - 6) ** 2) - drop + up, shY = shYTo ?? hipY + b.trunk, s2 = b.shoulders / 2;
  const T0 = lean ? tip(b, lean.tilt, lean.x, shY) : q => q, T = lean && lean.sx ? q => T0([q[0] * lean.sx, q[1]]) : T0, limbs = [{ pts: [T([0, hipY]), T([0, shY])], w: 9.2 }, { pts: [T([-s2, shY]), T([s2, shY])], w: 7 }], hands = [];
  [-1, 1].forEach((d, i) => limbs.push({ pts: legs[i] || (sit ? [[d * 6, hipY], [d * spread, hipY - 5], [d * spread, 0], [d * (spread + 7), -.6]] : 0) || [[d * 6, hipY], [d * (6 + (spread - 6) * b.thigh / L + out), up + (hipY - up) * b.shank / L], [d * spread, up], [d * (spread + 7), up - .6]], w: 6.5 }));
  [-1, 1].forEach((d, i) => {
    const sh = [d * s2, shY], q = arms[i]; let el, hd;
    if (q.pts) [el, hd] = q.pts; else { const [a, k = 0] = q; el = [sh[0] + d * b.upper * Math.sin(a * RADF), sh[1] - b.upper * Math.cos(a * RADF)]; hd = [el[0] + d * b.fore * Math.sin((a + k) * RADF), el[1] - b.fore * Math.cos((a + k) * RADF)]; }
    if (lean && !q.pts) { el = T(el); hd = T(hd); }
    limbs.push({ pts: [T(sh), el, hd], w: 5, cls: 'ps-arm' }); hands.push(hd);
  });
  return { free: true, air: true, limbs, lean, dots: [{ at: T([0, shY + 15]), r: 7.4 }], marks: [], hands, shY, hipY, ...more };
};
const armPts = (b, shY, d, a, k = 0) => { const sh = [d * b.shoulders / 2, shY], el = [sh[0] + d * b.upper * Math.sin(a * RADF), sh[1] - b.upper * Math.cos(a * RADF)]; return [el, [el[0] + d * b.fore * Math.sin((a + k) * RADF), el[1] - b.fore * Math.cos((a + k) * RADF)]]; };
const sitY = b => b.shank + 5 + b.trunk, stool = (b, w = 17) => [{ pts: [[-w, b.shank - 3], [w, b.shank - 3]], c: 'wood', w: 6 }, { pts: [[-w + 4, b.shank - 6], [-w + 4, 0]], c: 'wood', w: 3 }, { pts: [[w - 4, b.shank - 6], [w - 4, 0]], c: 'wood', w: 3 }];
const standY = b => b.thigh + b.shank - .03 + b.trunk;   // 兩腳站 8 公分寬時肩膀的高度（差不多）
const rotator = (b, t, { X, out = false, band = false, sit = false }) => {   // 肩膀內外旋：右手上臂夾在身體旁邊，X 是柱子
  const y = sit ? sitY(b) : standY(b), s2 = b.shoulders / 2, el = [s2 + 4, y - b.upper + 1], belly = [-3, el[1] + 1], side = [el[0] + b.fore * .95, el[1] + 3], h = mixP(out ? belly : side, out ? side : belly, t), P = [X, el[1] + 1];
  return frontPose(b, { sit, spread: sit ? 12 : 10, over: true, arms: [[7], { pts: [el, h] }], lines: [...(sit ? stool(b, 31) : []), post(X, el[1] + 30), { pts: [h, P], ...(band ? { c: 'band' } : {}) }], pulleys: band ? [] : [P], back: !out });
};
const windmill = (b, t, kind) => {
  const y = Math.sqrt((b.thigh + b.shank) ** 2 - 20 ** 2) + b.trunk, hipY = y - b.trunk, T = 84 * t, x = -9 * t, W = tip(b, T, x, y), s2 = b.shoulders / 2, L = b.upper + b.fore, A = W([-s2, y]), B = W([s2, y]), up = [A[0] + 1, A[1] + L * .985], dn = [B[0] + mix(7, 0, t), B[1] - L * .97];
  const leg = d => [[x + d * 6, hipY], [x * .5 + d * (6 + 16 * b.thigh / (b.thigh + b.shank)), hipY * b.shank / (b.thigh + b.shank)], [d * 24, 0], [d * 31, -.6]], E = tip(b, 84, -9, y)([s2, y]);
  return frontPose(b, { spread: 26, legs: [leg(-1), leg(1)], lean: { tilt: T, x }, arms: [{ pts: [mixP(A, up, .5), up] }, kind === 'back' ? { pts: [W([s2 + 8, y - 24]), W([-4, y - 27])] } : { pts: [mixP(B, dn, .5), dn] }], pad: [[b.trunk + 24, hipY + b.trunk + L + 26]], kb: kind === 'double' ? [0, [E[0], Math.max(18, E[1] - L * .97), -1]] : [0] });
};

/* 手從一個位置到另一個位置（兩邊對稱） */
const armsTo = (b, shY, from, to, t) => [-1, 1].map(d => { const A = from(d), Z = to(d); return { pts: [mixP(A[0], Z[0], t), mixP(A[1], Z[1], t)] }; });
const withLines = (p, f) => ({ ...p, ...f(p.hands, p) });

/* ---------- 跳躍、跑步練習共用的 ---------- */
const keys = (t, K) => { let i = 0; while (i < K.length - 2 && t > K[i + 1][0]) i++; const [a, p] = K[i], [z, q] = K[i + 1], k = ease(t, a, z), o = {}; for (const n in p) o[n] = Array.isArray(p[n]) ? mixP(p[n], q[n], k) : mix(p[n], q[n], k); return o; };   // 一串關鍵姿勢，中間慢慢接起來
const SIDES = [['knee', 'knee2'], ['ankle', 'ankle2'], ['foot', 'toe2'], ['elbow', 'elbow2'], ['hand', 'hand2']];
const twoSides = (t, f, after = j => j) => { const j = f((t % .5) * 2); if (t < .5) return after(j); const q = { ...j }; for (const [a, z] of j.ankle2 ? SIDES : SIDES.slice(3)) { if (j[a]) q[z] = j[a]; if (j[z]) q[a] = j[z]; } return after(q); };   // 前半圈一邊、後半圈左右對調
/* 兩腳各踩各的、兩手像跑步一樣擺：a1、a2 腳踝，sw 前面那隻手往前擺幾度；p1、p2 腳尖比腳踝低多少 */
const runner = (b, hip, lean, a1, a2, sw, { p1 = 0, p2 = 0, ...more } = {}) => {
  const L = (b.thigh + b.shank) * .992, near = a => { const d = Math.hypot(a[0] - hip[0], a[1] - hip[1]); return d > L ? mixP(hip, a, L / d) : a; }, A = near(a1), Z = near(a2), shoulder = go(hip, b.trunk, lean), toe = (a, p) => [a[0] + b.foot * .68, a[1] - p], e = arm(b, shoulder, 180 - sw, 180 - sw - 78), g = arm(b, shoulder, 180 + sw, 180 + sw - 78);
  return { hip, shoulder, ankle: A, knee: kneeOf(b, A, hip), foot: toe(A, p1), ankle2: Z, knee2: knee2Of(b, hip, Z), toe2: toe(Z, p2), ...e, elbow2: g.elbow, hand2: g.hand, ...more };
};
const cone = x => [{ pts: [[x - 7, 0], [x, 19], [x + 7, 0]], w: 3.4 }];
/* 正面的一條腿：腳踝在 a，膝蓋照比例、往外 out；kneeUp 膝蓋往我們這邊抬起來（大腿看起來短） */
const legTo = (b, d, H, a, out = 0) => [[d * 6, H], [mix(d * 6, a[0], b.thigh / (b.thigh + b.shank)) + d * out, mix(H, a[1], b.thigh / (b.thigh + b.shank))], a, [a[0] + d * 7, a[1] - .6]];
const kneeUp = (b, d, H, x, k = 1) => { const q = legTo(b, d, H, [d * 8, H - (b.thigh + b.shank) * .99]), z = [[d * 6, H], [d * x, H - 9], [d * (x - 1), H - 9 - b.shank * .86], [d * (x + 3), H - 15 - b.shank * .86]]; return q.map((p, i) => mixP(p, z[i], k)); };
/* 正面：左右兩邊單腳跨步跳（X 左右各幾公分、h 跳多高、low 蹲多低、line 中間有沒有線） */
const bound = (b, t, X, h, low, line) => {
  const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .26, .76), x = s * X * (1 - 2 * k), air = airOf(u, .26, .76), L = b.thigh + b.shank, drop = low * (1 - .85 * (ease(u, .1, .3) - ease(u, .7, .9))) + 3, up = h * air, H = L - drop + up;
  const push = [[-s * 6, H], 0, 0, 0], far = 17 * (ease(u, .12, .3) - ease(u, .36, .6)), a1 = [-s * (9 + far), up * (1 - .2 * air)], stand1 = legTo(b, -s, H, a1, drop * .34), free = kneeUp(b, s, H, 14, 1), land = legTo(b, s, H, [s * (9 + 12 * airOf(u, .4, .84)), up], drop * .34), g = ease(u, line ? .5 : .3, .76), A = free.map((p, i) => mixP(p, land[i], g)), q = ease(u, line ? .5 : .56, .94), B = stand1.map((p, i) => mixP(p, kneeUp(b, -s, H, 14, 1)[i], q));
  const arms = s > 0 ? [[24 + 30 * air], [24 + 46 * air]] : [[24 + 46 * air], [24 + 30 * air]];
  return frontPose(b, { drop: L, shYTo: H + b.trunk, lean: { tilt: s * 9 * (ease(u, .1, .3) - ease(u, .5, .8)), x: 0 }, legs: s > 0 ? [B, A] : [A, B], arms, lines: line ? [{ pts: [[x - 5, 0], [x, 12], [x + 5, 0]], c: 'wood', w: 3.4 }] : [-1, 1].map(i => ({ pts: [[x + i * (X + 8) - 13, 0], [x + i * (X + 8) + 13, 0]], c: 'wood', w: 5 })), back: true, pad: [[-70, 0], [70, 0]] });
};
/* 正面：一腳踩在箱子上往上跳；cross 落到箱子另一邊、換腳，不然落回原位；knee 另一邊膝蓋要不要抬 */
const boxSide = (b, t, { cross, air: h, knee }) => {
  const s = cross ? (t < .5 ? 1 : -1) : 1, u = cross ? (t % .5) * 2 : t, k = cross ? ease(u, .32, .72) : 0, air = airOf(u, .28, .76), L = b.thigh + b.shank, B = 28, drop = 8 * (ease(u, 0, .18) - ease(u, .18, .32)) + 10 * (ease(u, .72, .85) - ease(u, .86, 1)) + 3, H = L - drop + h * air, hx = s * mix(-23, 23, k), up = air * h;
  const top = (d, x, v) => [[d * 6, H], [x + d * 3, Math.min(H - 7, v + b.shank * .96)], [x, v], [x + d * 6, v - .6]], flo = (d, x, v) => legTo(b, d, H, [x, v], drop * .3);
  const c1 = cross ? mixP([-3 * s, B], [33 * s, 0], k) : [-3, B], c2 = cross ? mixP([-33 * s, 0], [3 * s, B], k) : [-33, 0], mixL = (p, q, n) => p.map((v, i) => mixP(v, q[i], n));
  let a = mixL(top(s, c1[0] - hx, c1[1] + up), flo(s, c1[0] - hx, c1[1] + up), cross ? k : .85 * air), z = mixL(flo(-s, c2[0] - hx, c2[1] + up), top(-s, c2[0] - hx, c2[1] + up), k); if (knee) z = mixL(z, kneeUp(b, -s, H, 13, 1), airOf(u, .24, .8) ** .8);
  const ar = 14 + 128 * (knee ? airOf(u, .2, .84) : .34 * air);
  return frontPose(b, { drop: L, shYTo: H + b.trunk, legs: s > 0 ? [z, a] : [a, z], arms: [[ar], [ar]], lines: [{ pts: [[-hx - 21, 0], [-hx + 21, B]], sq: true, c: 'wood' }], back: true, pad: [[-62, 0], [62, 0]] });
};
/* 深跳：矮箱子（H1）落到地上、馬上彈起來跳上高箱子（H2），再一腳一腳往前走下來、踩上下一個矮箱子 */
const depthJump = (b, t, H1, H2) => {
  const L = b.thigh + b.shank, P = 250, X = 132, U = L * .985, q = keys(t, [[0, { h: [0, H1 + U], a: [0, H1], z: [0, H1], n: 2, r: 176 }], [.1, { h: [18, H1 + L * .95], a: [24, H1 + 3], z: [14, H1 + 1], n: 8, r: 190 }], [.24, { h: [46, L * .66], a: [62, 0], z: [62, 0], n: 32, r: 200 }], [.42, { h: [108, H2 + L * .8 + 12], a: [112, H2 + 16], z: [112, H2 + 16], n: 14, r: 108 }], [.53, { h: [X - 12, H2 + L * .74], a: [X, H2], z: [X, H2], n: 26, r: 120 }], [.63, { h: [X, H2 + U], a: [X, H2], z: [X, H2], n: 2, r: 174 }], [.78, { h: [158, L * .97], a: [176, 0], z: [X + 4, H2], n: 8, r: 170 }], [.9, { h: [206, L * 1.02], a: [180, 2], z: [P - 14, H1], n: 12, r: 180 }], [1, { h: [P, H1 + U], a: [P, H1], z: [P, H1], n: 2, r: 176 }]]), x = q.h[0], air = airOf(t, .06, .24) + airOf(t, .26, .52), j = runner(b, [0, q.h[1]], q.n, add(q.a, -x, 0), add(q.z, -x, 0), 0, { p1: 6 * air, p2: 6 * air });
  const { elbow2, hand2, ...o } = j;
  return { ...o, ...arm(b, j.shoulder, q.r, q.r - 12), boxes: [-1, 0, 1].flatMap(i => [[P * i - x - 14, 0, P * i - x + 26, H1 - .5], [P * i + X - x - 14, 0, P * i + X - x + 28, H2 - .5]]).filter(r => r[2] > -110 && r[0] < 130), box: [[-80, 0], [100, 0]] };
};
/* 伏地挺身的手換高度：腳踝在 A 高，手從 h0 換到 h1，每次落地都彎手肘接住再推；boxHand 器材是一開始撐的箱子（不然是後來撐的踏板） */
const dropPush = (b, t, A, h0, h1, boxHand) => {
  const L = (b.upper + b.fore) * .985, len = b.shank + b.thigh + b.trunk, ankle = [0, A + 7], at = h => 90 - Math.asin(Math.max(-1, Math.min(1, (h - A - 7) / len))) * 180 / Math.PI, k = ease(t, .24, .4) - ease(t, .7, .88), H = mix(h0, h1, k), air = airOf(t, .22, .42) + airOf(t, .68, .9), low = .75 * (ease(t, 0, .1) - ease(t, .12, .24)) + (boxHand ? .68 : .85) * (ease(t, .34, .5) - ease(t, .5, .68)) + .3 * (ease(t, .86, .93) - ease(t, .93, 1)), h = mix(H + L, H + 13, low) + 9 * air, up = at(h), X = go(ankle, len, at(mix(h0, h1, .5) + L * .85))[0], hand = [X, H + 12 * air], shoulder = go(ankle, len, up), e1 = joint(shoulder, hand, b.upper, b.fore, 1), e2 = joint(shoulder, hand, b.upper, b.fore, -1), top = boxHand ? h0 : h1;
  return { ankle, knee: go(ankle, b.shank, up), hip: go(ankle, b.shank + b.thigh, up), shoulder, hand, elbow: e1[0] < e2[0] ? e1 : e2, ...(A ? { foot: [5, A + .5] } : { toes: true }), boxes: [[X - 11, 0, X + 11, top - 2.5], ...(A ? [[-16, 0, 16, A - .5]] : [])] };
};

/* ---------- 壺鈴、吊環、單槓共用的 ---------- */
const hipStand = (b, d) => stand(b, mix(2, 13, d), mix(176, 128, d), mix(2, 50, d));   // d：屁股往後坐、上身前傾多少
const rackOf = s => add(s, 11, -9);
/* 手的位置給定，手肘固定一邊 */
const armTo = (b, s, hand, side = -1) => ({ hand, elbow: joint(s, hand, b.upper, b.fore, side) });
const both2 = (a, z) => ({ ...a, elbow2: z.elbow, hand2: z.hand });
/* 土耳其起立：躺著舉壺鈴 → 坐起來 → 一手撐地 → lunge 單膝跪、不然兩腳蹲 → 站起來 */
const getUp = (b, t, lunge) => {
  const L = b.thigh + b.shank, R = (b.upper + b.fore) * .985, T = b.trunk, F = T + b.thigh * .98, kx = T + 12, u = t < .5 ? t / .5 : (1 - t) / .5;
  const mid = lunge ? { h: [kx, b.thigh + 5], n: 10, a: [F, 0], z: [kx - b.shank, 4], g: [kx - 6, 30], k: 0 } : { h: [F - 30, 26], n: 26, a: [F, 0], z: [F - 8, 0], g: [F - 2, 24], k: 1 };
  const q = keys(u, [[0, { h: [T, 6], n: -90, a: [F, 0], z: [T + L * .97, 5], g: [T - 8, 3], k: 1 }], [.06, { h: [T, 6], n: -90, a: [F, 0], z: [T + L * .97, 5], g: [T - 8, 3], k: 1 }], [.25, { h: [T, 6], n: -26, a: [F, 0], z: [T + L * .97, 5], g: [T - 44, 3], k: 1 }], [.42, { h: [T - 2, 21], n: -50, a: [F, 0], z: lunge ? [T + 24, 4] : [F - 2, 0], g: [T - 54, 3], k: lunge ? 0 : 1 }], [.58, { h: [T - (lunge ? 3 : 0), lunge ? 44 : 30], n: lunge ? -74 : -46, a: [F, 0], z: lunge ? [T - 20, 4] : [F - 8, 0], g: [T - 54, 3], k: lunge ? 0 : 1 }], [.79, mid], [.98, { h: [F - 4, L * .985], n: 1, a: [F, 0], z: [F - 9, 0], g: [F - 2, L * .985 - 8], k: 1 }], [1, { h: [F - 4, L * .985], n: 1, a: [F, 0], z: [F - 9, 0], g: [F - 2, L * .985 - 8], k: 1 }]]);
  const { elbow, hand, ...j } = runner(b, q.h, q.n, q.a, q.z, 0), s = j.shoulder, up = add(s, 0, R), g = (d => d > R ? mixP(s, q.g, R / d) : q.g)(Math.hypot(q.g[0] - s[0], q.g[1] - s[1]));
  return { ...j, toe2: [j.ankle2[0] + mix(-8, j.ankle2[1] > 3 && q.k > .9 ? 5 : b.foot * .68, q.k), q.k > .9 && j.ankle2[1] > 3 ? 14 : Math.max(1, j.ankle2[1] - 3 * (1 - q.k))], hand: up, elbow: mixP(s, up, b.upper / (b.upper + b.fore)), hand2: g, elbow2: joint(s, g, b.upper, b.fore, 1), look: mix(-20, 0, 0), box: [[-10, 0], [T + L + 14, 0]] };
};
/* 開掌上膊：從地上拉起來、放手讓壺鈴翻半圈，球落在手掌上，再往前丟、抓回把手 */
const openPalm = (b, t, two) => {
  const q = keys(t, [[0, { d: 1, x: 0, y: 0, r: 0 }], [.22, { d: 0, x: 1, y: .72, r: 20 }], [.36, { d: .12, x: 1, y: .92, r: 360 }], [.56, { d: 0, x: 1, y: .92, r: 360 }], [.72, { d: .1, x: 1.3, y: .55, r: 720 }], [1, { d: 1, x: 0, y: 0, r: 720 }]]), L = b.upper + b.fore, j = stand(b, mix(2, 24, q.d), mix(176, 96, q.d), mix(2, 58, q.d)), s = j.shoulder, low = [s[0] + 2, Math.max(23, s[1] - L * .96)], hand = [low[0] + 20 * q.x, mix(low[1], s[1] - 8, q.y)], palm = ease(t, .28, .36) - ease(t, .56, .66), fly = airOf(t, .23, .36) + airOf(t, .57, .72), A = armTo(b, s, hand), side = arm(b, s, 176 + 16 * q.d, 172 + 10 * q.d);
  const e = { ...j, ...both2(A, two ? { elbow: add(A.elbow, 2, -1), hand: add(hand, 2, 0) } : side), kbs: [[hand[0] + 1 + 8 * fly, hand[1] + 7 * fly + 23 * palm, q.r]], box: [[-44, 0], [56, 0]] };
  return e;
};
/* 吊環：手固定在 Y 高，身體從下面拉上去、轉到環上面、再撐直；kip 先擺腿借力 */
const muscleUp = (b, t, kip) => {
  const R = b.upper + b.fore, Y = b.trunk + b.thigh + b.shank + R + 14, u = kip ? t : t < .55 ? t / .55 : (1 - t) / .45, K = kip
    ? [[0, { s: [-2, -R * .985], n: 180, l: 180 }], [.12, { s: [4, -R * .97], n: 186, l: 214 }], [.28, { s: [-10, -R * .9], n: 168, l: 134 }], [.42, { s: [-5, -20], n: 168, l: 142 }], [.5, { s: [14, -6], n: 180, l: 166 }], [.58, { s: [12, 13], n: 190, l: 180 }], [.72, { s: [2, R * .98], n: 180, l: 180 }], [.74, { s: [2, R * .98], n: 180, l: 180 }], [.82, { s: [12, 13], n: 188, l: 180 }], [.89, { s: [14, -6], n: 182, l: 180 }], [.95, { s: [-2, -26], n: 180, l: 180 }], [1, { s: [-2, -R * .985], n: 180, l: 180 }]]
    : [[0, { s: [-2, -R * .985], n: 180, l: 180 }], [.06, { s: [-2, -R * .985], n: 180, l: 180 }], [.42, { s: [-5, -20], n: 174, l: 168 }], [.56, { s: [14, -6], n: 182, l: 176 }], [.68, { s: [12, 13], n: 190, l: 180 }], [.94, { s: [1, R * .985], n: 180, l: 180 }], [1, { s: [1, R * .985], n: 180, l: 180 }]];
  const q = keys(u, K), hand = [0, Y], shoulder = add(hand, ...q.s), hip = go(shoulder, b.trunk, q.n), knee = go(hip, b.thigh, q.l), ankle = go(knee, b.shank, q.l + 8 + (kip ? Math.max(0, q.l - 180) * .6 : 0));
  return { hand, shoulder, hip, knee, ankle, foot: go(ankle, 11, q.l - 40), elbow: joint(shoulder, hand, b.upper, b.fore, -1), ropes: [[[0, Y + 7], [0, Y + R + b.trunk]]], bars: Array.from({ length: 10 }, (_, i) => [go([0, Y], 7, 36 * i), go([0, Y], 7, 36 * i + 36), 2.2]), box: [[-40, 0], [60, 0], [0, Y + R + b.trunk]] };
};
/* 往後仰著拉單槓：lean 開始時身體往後仰幾度、end 拉到頂時幾度、touch 槓碰到肩膀下面幾公分的胸口 */
const leanHang = (b, t, { lean, end, touch, legs, at }) => {
  const q = hang(b, 0), R = b.upper + b.fore, h = q.hand, a = mix(lean, end, t), s0 = go(h, R * .985, 180 + lean * .5), u = go([0, 0], 1, 180 - end), n = [u[1] * 1, -u[0]], s1 = at ? add(h, ...at) : [h[0] - u[0] * touch - 13 * Math.cos(end * RADF), h[1] - u[1] * touch - 13 * Math.sin(end * RADF)], shoulder = mixP(s0, s1, t), hip = go(shoulder, b.trunk, 180 - a), knee = go(hip, b.thigh, 180 - a + legs * t * .4), ankle = go(knee, b.shank, 180 - a + 16);
  return { ...q, shoulder, hip, knee, ankle, foot: go(ankle, 11, 150 - a), elbow: joint(shoulder, h, b.upper, b.fore, at ? 1 : -1), look: -8 * t, box: [[-40, 0], [86, 0], [0, h[1] + 30]] };
};
/* 槓鈴順著身體前後的方向，從側面看到整支 */
const longBar = (x, y, near) => ({ [near ? 'fore' : 'bars']: [[[x - 78, y], [x + 78, y], 3], [[x - 66, y - 20], [x - 66, y + 20], 6], [[x + 66, y - 20], [x + 66, y + 20], 6]], box: [[x - 84, 0], [x + 84, 0]] });

/* ---------- 轉體、彈力帶和鐵鍊共用的 ---------- */
const turn = t => Math.sin(2 * Math.PI * t);   // 左 → 右 → 左
const chain = (h, w = 3.6) => Array.from({ length: Math.max(1, Math.ceil(h[1] / 7)) }, (_, i) => [[h[0], Math.max(1.7, h[1] - 7 * i - 2)], [h[0], Math.max(1.6, h[1] - 7 * i - 6)], w]).concat([[[h[0], 1.6], [h[0] - 6 - Math.max(0, 74 - h[1]) * .3, 1.6], w]]);   // 從手垂到地上的鐵鍊，手越低、堆在地上的越長
/* 正面、兩手一起抓著一個東西在身體前面移動；T 上半身側彎 */
const twoHands = (b, c, { spread = 14, drop = 0, tilt = 0, gap = 4, yaw = 0, ...more }) => {   // yaw：上身轉向旁邊多少（0–1）；手臂打直，朝著我們的時候看起來短
  const L = b.thigh + b.shank, y = Math.sqrt(L * L - (spread - 6) ** 2) - drop + b.trunk, W = tip(b, tilt, 0, y), s2 = b.shoulders / 2;
  return { y, p: frontPose(b, { spread, drop, out: drop * .5, over: true, lean: { tilt, x: 0, sx: 1 - .36 * Math.abs(yaw) }, arms: [-1, 1].map(d => { const S = W([d * s2 * (1 - .36 * Math.abs(yaw)), y]), h = add(c, d * gap, 0); return { pts: [add(mixP(S, h, .56), d * 1.5, -1), h] }; }), ...more }) };
};
/* 側躺在椅子上、臉朝著我們（頭在左邊）：rot 90 是平的；up 上面那隻手的 [手肘, 手]（站直時的位置） */
const openBench = j => [[-26, j.hip[1] - 16, j.hip[0] + 9, j.hip[1] - 8], [-23, 0, -17, j.hip[1] - 16], [j.hip[0], 0, j.hip[0] + 6, j.hip[1] - 16]];   // 有椅腳的平椅
const sideLie = (b, { rot = 90, at, up, bed, legs, box, db = 0 }) => {
  const L = b.thigh + b.shank, shY = L + b.trunk, s2 = b.shoulders / 2, r = rot * Math.PI / 180, mv = q => [at[0] + q[0] * Math.cos(r) - q[1] * Math.sin(r), at[1] + q[0] * Math.sin(r) + q[1] * Math.cos(r)], h = mv(up[1]), a = db * Math.PI / 180;
  return { free: true, fig: { at, rot, arms: [[[-s2 + 1, shY - 2], [-s2 + 2, shY + 29], [-4, shY + 33]], [[s2 - 1, shY - 2], ...up]], legs: legs || [[[-7, L], [-8, b.shank], [-8, 0]], [[7, L], [6, b.shank + 2], [5, 3]]], ...bed, over: [[[h[0] - 9 * Math.cos(a), h[1] - 9 * Math.sin(a)], [h[0] + 9 * Math.cos(a), h[1] + 9 * Math.sin(a)], 3.4], ...[-1, 1].map(d => [[h[0] + d * 8 * Math.cos(a) - 4 * Math.sin(a), h[1] + d * 8 * Math.sin(a) + 4 * Math.cos(a)], [h[0] + d * 8 * Math.cos(a) + 4 * Math.sin(a), h[1] + d * 8 * Math.sin(a) - 4 * Math.cos(a)], 6])], box } };
};

/* ---------- 伸展：躺著從上面看、坐在地上、有夥伴幫忙 ---------- */
const SKIN = '#eeb08c', GREY2 = '#6c7a89', BLUE = '#2f62cf';
/* 躺著（從上面往下看，頭在左邊）：手、腿、器材都用站直時的位置給，這裡轉 90 度 */
const topLie = (b, { bars = [], over = [], discs = [], balls = [], pal, box = [-44, -14, 44, 172], mat = [-30, -12, 30, 170], legs, ...more }) => {
  const Y = b.thigh + b.shank + b.trunk, M = q => [Y - q[1], q[0]], R = r => [Y - r[3], r[0], Y - r[1], r[2]], B = a => a.map(([p, q, ...r]) => [M(p), M(q), ...r]);
  return { free: true, fig: { top: true, at: [Y, 0], rot: 90, legs: legs || [legStraight(b, -1), legStraight(b, 1)], bars: B(bars), over: B(over), balls: balls.map(([x, y, ...r]) => [...M([x, y]), ...r]), discs: discs.map(([x, y, ...r]) => [...M([x, y]), ...r]), ...(pal ? { pal: { ...pal, at: M(pal.at), rot: pal.rot + 90 } } : {}), ...(mat ? { mat: R(mat) } : {}), box: R(box), ...more } };
};
/* 躺著的一條直腿：a 往外打開幾度（負的是跨到另一邊），k 看起來變短多少（腿抬起來） */
const legStraight = (b, d, a = 3, k = 1) => { const h = [d * 7, b.thigh + b.shank], u = [d * Math.sin(a * RADF) * k, -Math.cos(a * RADF) * k]; return [h, add(h, u[0] * b.thigh, u[1] * b.thigh), add(h, u[0] * (b.thigh + b.shank), u[1] * (b.thigh + b.shank))]; };
const armT = (b, d, a = 90) => { const S = [d * (b.shoulders / 2 - 1), b.thigh + b.shank + b.trunk - 2], u = [d * Math.sin(a * RADF), -Math.cos(a * RADF)]; return [S, add(S, u[0] * b.upper, u[1] * b.upper), add(S, u[0] * (b.upper + b.fore), u[1] * (b.upper + b.fore))]; };
/* 躺著的人的手：肩膀 → 手，手肘往外彎 out 公分 */
const armOn = (b, d, hand, out = 4) => { const S = [d * (b.shoulders / 2 - 1), b.thigh + b.shank + b.trunk - 2]; return [S, add(mixP(S, hand, .52), d * out, 0), hand]; };
/* 從上面看的夥伴：肩膀中心在 S、頭朝 face 度（0 往上、90 往左），兩手到 hands */
const palTop = (b, S, face, hands, bt = 20) => {
  const r = face * RADF, L = b.thigh + b.shank, sh = L + bt, rot = q => [q[0] * Math.cos(r) - q[1] * Math.sin(r), q[0] * Math.sin(r) + q[1] * Math.cos(r)], at = add(S, -rot([0, sh])[0], -rot([0, sh])[1]), inv = q => { const x = q[0] - at[0], y = q[1] - at[1]; return [x * Math.cos(r) + y * Math.sin(r), -x * Math.sin(r) + y * Math.cos(r)]; };
  return { at, rot: face, bt, back: true, legs: [-1, 1].map(d => [[d * 7, L], [d * 12, L - 10], [d * 12, L - 24]]), arms: [-1, 1].map((d, i) => { const A = [d * 19, sh - 2], h = inv(hands[i]); return [A, add(mixP(A, h, .5), d * 3, 0), h]; }) };
};
/* 從頭那邊看過去躺著的人（頭在下面、腿往上）：夥伴在後面面對我們 */
const headView = (b, { bt = 24, H = b.thigh + b.shank + bt + 32, legs, arms, pal, pad }) => {
  const L = b.thigh + b.shank, F = q => [-q[0], H - q[1]], s2 = b.shoulders / 2;
  return { free: true, bt, fig: { at: [0, H], rot: 180, legs: legs.map(l => l.map(F)), arms: arms || [-1, 1].map(d => [[d * (s2 - 1), L + bt - 2], [d * (s2 + 9), L + bt - 12], [d * (s2 + 14), L + 2]]), armsOver: true, mat: [-40, -4, 40, H - L + 10], pal, box: pad } };
};
const palFace = (b, y, drop, hands, bt) => { const L = b.thigh + b.shank, sh = L + (bt || b.trunk) - 2; return { at: [0, y - drop], rot: 0, bt, under: true, legs: [-1, 1].map(d => [[d * 7, L], [d * 15, mix(b.shank, drop, .35)], [d * 15, drop]]), arms: hands.map((h, i) => { const d = i ? 1 : -1, A = [d * 20, sh], g = [h[0], h[1] - y + drop]; return [A, add(mixP(A, g, .52), d * 7, -2), g]; }) }; };
/* 坐在地上（側面）：lean 上身往前幾度；knee 膝蓋彎著、腳踩地 */
const sitFloor = (b, lean = 0, bent = false) => { const hip = [0, 8], ankle = bent ? [b.thigh * .92, 1] : [(b.thigh + b.shank) * .985, 5]; return { hip, ankle, knee: knee2Of(b, hip, ankle), shoulder: go(hip, b.trunk, lean), ...(bent ? {} : { foot: add(ankle, 3, 13) }) }; };
/* 側面的夥伴站在後面（腳踝在 x）：膝蓋彎 k、上身往前 tr，兩手到 h（h2 另一隻手） */
const near1 = (b, s, h) => { const R = (b.upper + b.fore) * .985, d = Math.hypot(h[0] - s[0], h[1] - s[1]); return d > R ? mixP(s, h, R / d) : h; };
const palBack = (b, x, { a = 4, k = 168, tr = 20 }, h, h2, more = {}) => { const j = shift(stand(b, a, k, tr), x, 0), H1 = near1(b, j.shoulder, h), e = reach(b, j.shoulder, H1, 1), g = h2 && near1(b, j.shoulder, h2); return { p: { ...j, ...e, elbow: lowOf(b, j.shoulder, H1), ...(g ? { hand2: g, elbow2: lowOf(b, j.shoulder, g) } : {}) }, ...more }; };
/* 側面的夥伴跪在旁邊（膝蓋在 x）；flip 面朝左 */
const palKneel = (b, x, { tr = 12, back = 0, flip }, h, h2, more = {}) => {
  const X = flip ? 2 * x : 0, m = q => flip ? [X - q[0], q[1]] : q, knee = [x, 4], hip = go(knee, b.thigh, -back), shoulder = go(hip, b.trunk, tr), H1 = near1(b, shoulder, m(h)), g = h2 && near1(b, shoulder, m(h2));
  return { p: { ankle: [x - b.shank, 4], knee, hip, shoulder, hand: H1, elbow: lowOf(b, shoulder, H1), foot: [x - b.shank - 10, 2], ...(g ? { hand2: g, elbow2: lowOf(b, shoulder, g) } : {}) }, ...(flip ? { flip: X } : {}), ...more };
};
const sideTop = (b, t, belt) => {   // 從上面看的側躺：上面那條腿往後彎
  const hip = [0, 62], shoulder = go(hip, b.trunk, 90), a = mix(262, 290, t), knee = go(hip, b.thigh, a), c = a + (belt ? mix(110, 136, t) : mix(138, 138, t)), ankle = go(knee, b.shank, c), k2 = go(hip, b.thigh, 214), a2 = go(k2, b.shank, 302), foot = go(ankle, 14, c + 34), hand = belt ? add(shoulder, mix(20, 27, t), mix(24, 22, t)) : near1(b, shoulder, add(ankle, 2, 4));
  return { top: true, hip, shoulder, knee, ankle, foot, knee2: k2, ankle2: a2, toe2: go(a2, 14, 232), hand, elbow: joint(shoulder, hand, b.upper, b.fore, belt ? 1 : -1), elbow2: go(shoulder, b.upper, 140), hand2: go(go(shoulder, b.upper, 140), b.fore, 70), ...(belt ? { fore: [[hand, foot, 2.6, BLUE]] } : {}), mat: [-62, 10, 100, 114] };
};
const overArm = (b, t, lat) => {   // 坐在地上，一手舉高、手肘彎到頭後面；夥伴跪在後面
  const j = sitFloor(b, 0, true), s = j.shoulder, a = lat ? mix(16, -8, t) : 2, elbow = go(s, b.upper, a), hand = go(elbow, b.fore, lat ? a + 180 + 16 : mix(238, 200, t)), rest = add(j.knee, -6, 6);
  return { ...j, hand, elbow, hand2: rest, elbow2: lowOf(b, s, rest), pal: palKneel(b, -52, { tr: 4 }, lat ? add(elbow, -3, -7) : hand, lat ? hand : add(elbow, -4, -3)) };
};
const stick = (b, t, rear) => {
  const y = standY(b), s2 = b.shoulders / 2, R = b.upper + b.fore, a = rear ? mix(18, 76, t) : mix(20, 160, ease(t, 0, .8)), k = rear ? 1 : 1 - .22 * Math.sin(Math.PI * ease(t, 0, .8)), f = rear ? 0 : ease(t, .78, 1), W = rear ? mix(33, 46, t) : 38, h = d => [d * W, y - Math.cos(a * RADF) * R * .97 * k - 24 * f];
  return frontPose(b, { spread: rear ? 7 : 7, rear, over: rear || t < .78 ? true : false, arms: [-1, 1].map(d => ({ pts: [add(mixP([d * s2, y], h(d), .52), d * (1 + 11 * f), 0), h(d)] })), lines: [{ pts: [[-64, h(1)[1]], [64, h(1)[1]]], c: 'wood', w: 4, behind: !rear && t >= .78 }], pad: [[-66, 0], [66, 0], [0, y + R + 6]] });
};
const sideRollOn = (b, t, from, to, cross) => {   // 側躺撐著、腿的外側在滾筒上滾：整個人左右滑，滾筒也滾一半
  const L = b.thigh + b.shank, Y = L + b.trunk, s2 = b.shoulders / 2, at = mix(from, to, t), X = Y - (from + to) / 2, up = 2 * ROLL + 15, x = X + at - Y, S0 = [-s2 + 1, Y - 2], tilt = Array.from({ length: 81 }, (_, i) => i / 2 - 20).map(d => { const r = (90 + d) * RADF, h = q => q[0] * Math.sin(r) + q[1] * Math.cos(r); return [Math.abs(h(S0) - h([-16, at]) + 2 * ROLL - b.upper - 3), d]; }).sort((m, n) => m[0] - n[0])[0][1], r = (90 + tilt) * RADF, mv = q => [q[0] * Math.cos(r) - q[1] * Math.sin(r), q[0] * Math.sin(r) + q[1] * Math.cos(r)], o = mv([-16, at]), O = [X - o[0], 2 * ROLL - o[1]], inv = q => { const u = q[0] - O[0], v = q[1] - O[1]; return [u * Math.cos(r) + v * Math.sin(r), -u * Math.sin(r) + v * Math.cos(r)]; }, S = add(O, ...mv([-s2 + 1, Y - 2])), el = inv([S[0] - 2, 5]), fo = inv([S[0] - 20, 2]), T = add(O, ...mv([7, L]));
  const free = cross ? [[7, L], inv([(T[0] + X) / 2 + 16, 47]), inv([X + 27, 6])] : [[7, L], [5, b.shank], [3, 3]], hd = inv([S[0] + 18, 3]);
  return { free: true, fig: { at: O, rot: 90 + tilt, legs: [[[-7, L], [-8, b.shank], [-9, 0]], free], up: cross ? [1] : [], arms: [[[-s2 + 1, Y - 2], el, fo], [[s2 - 1, Y - 2], [s2 + 5, Y - 28], [s2 - 8, Y - 50]]], armsOver: true, balls: [[X, ROLL, ROLL, GREY]], box: [X - (Y - Math.min(from, to)) - 36, -4, X + Math.max(from, to) + 16, 88] } };
};
const soleTurn = (b, t, k) => {   // 坐在地上、一腿伸直、腳跟離地，帶子勾著腳掌往自己拉：腳底慢慢轉向我們（k -1 內翻：遠的那隻腳；1 外翻：近的那隻腳）
  const hip = [0, 8], shoulder = go(hip, b.trunk, mix(-2, -8, t)), L = b.thigh + b.shank, K = [b.thigh * .995, 10], A = [L * .99, 14], toe = go(A, 17, mix(14, 4, t)), bent = [b.thigh * .86, 1], bk = knee2Of(b, hip, bent), hand = add(shoulder, mix(36, 27, t), -22), w = mix(1.5, 10, t), p = add(A, mix(3, 1, t), -5), q = add(toe, mix(3, 1, t), 2);
  return { hip, shoulder, ...(k > 0 ? { knee: K, ankle: A, foot: toe, knee2: bk, ankle2: bent, toe2: add(bent, 17, -1) } : { knee: bk, ankle: bent, foot: add(bent, 17, -1), knee2: K, ankle2: A, toe2: toe }), hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), fore: [[p, q, w + 4, '#fffdf8'], [p, q, w, '#d9a441'], [hand, mixP(p, q, .78), 2.6, BLUE], [add(mixP(p, q, .78), -w * .55 - 1, 0), add(mixP(p, q, .78), w * .55 + 1, 0), 3, BLUE]], look: 8 };
};

/* ---------- 大力士搬東西、拖雪橇、兩腳跑起來、最後一批 ---------- */
const TAN = '#c9a26b', STEEL = '#8b8f94', WOODC = '#a5653a';
const sled = x => ({ boxes: [[x, 0, x + 44, 7]], balls: [[x + 22, 15, 8, '#3a2f2a']] });
/* 兩手到 h（夠不到就停在手臂長度），手肘往下 */
const reachLow = (b, s, h) => { const g = near1(b, s, h); return { hand: g, elbow: joint(s, g, b.upper, b.fore, -1) }; };
const softEl = (b, s, h, o = [.9, -.45]) => { const d = Math.hypot(h[0] - s[0], h[1] - s[1]), q = Math.sqrt(Math.max(0, b.upper * b.upper - d * d / 4)); return add(mixP(s, h, .52), o[0] * q, o[1] * q); };   // 手肘固定往前下方彎（手繞過肩膀的時候不會突然翻面）
/* 大啞鈴（馬戲團啞鈴）：中心 c、轉 a 度 */
const bigBell = (c, a) => { const u = [Math.sin(a * RADF), Math.cos(a * RADF)], e = k => add(c, u[0] * k, u[1] * k); return { fore: [[e(-9), e(9), 6]], discs: [-15, 15].map(k => [...e(k), 10.5, '#2b2642']) }; };
/* 一圈兩步：腳在地上往後滑、離地往前擺；f 是這隻腳的相位 */
const stepOf = (f, A, h) => { const w = 2 * Math.PI * f; return [A * Math.cos(w), h * Math.max(0, -Math.sin(w))]; };
/* 抱東西放上台子：從地上抱起來、往前走兩步、放到台子上；draw(c, k) 畫那個東西，k 直立 → 橫著 */
const loadUp = (b, t, draw) => {
  const q = keys(t, [[0, { d: 1, x: 0, c: [24, 22], r: 0 }], [.14, { d: .92, x: 0, c: [26, 26], r: 1 }], [.42, { d: 0, x: 0, c: [25, 104], r: 1 }], [.72, { d: 0, x: 44, c: [69, 106], r: 1 }], [1, { d: .1, x: 50, c: [98, 102], r: 1 }]]), j = shift(stand(b, mix(3, 32, q.d), mix(174, 86, q.d), mix(-4, 62, q.d)), q.x, 0), s = j.shoulder, plat = b.shank + b.thigh;
  const A = [50 * ease(t, .36, .6), 5 * airOf(t, .36, .6)], Z = [50 * ease(t, .52, .78), 5 * airOf(t, .52, .78)], c = q.c, h = add(c, 9, mix(-6, -9, q.r));
  return { ...j, ankle: A, knee: kneeOf(b, A, j.hip), ankle2: Z, knee2: knee2Of(b, j.hip, Z), toe2: add(Z, 17, -1), ...reachLow(b, s, h), ...draw(c, q.r), boxes: [[82, 0, 130, plat]], box: [[-40, 0], [132, 0]] };
};
/* 從跪在兩手一腳的起跑姿勢往前衝：關鍵格自己給，地面固定，最後往右跑出去 */
const dash = (b, t, K, ball) => {
  t = Math.acos(1 - 2 * Math.max(0, Math.min(1, t))) / Math.PI;   // 衝出去的動作很長，頭尾不要再放慢一次，不然中間太快
  const q = keys(t, K), e = runner(b, q.h, q.n, q.a, q.z, q.w ?? 0, { p1: q.p1 ?? 0, p2: q.p2 ?? 0 }), s = e.shoulder, H1 = q.g ? near1(b, s, add(s, ...q.g)) : e.hand, G2 = q.i ? near1(b, s, add(s, ...q.i)) : e.hand2;
  return { ...e, hand: H1, elbow: softEl(b, s, H1, [-.62, -.78]), hand2: G2, elbow2: softEl(b, s, G2, [-.62, -.78]), ...(ball ? { discs: [[...q.c, 10, BLUE], [...q.c, 4, '#7fa4ee']] } : {}), box: [[-60, 0], [190, 0]] };
};
/* 正面看的伏地挺身（頭朝我們）：身體左右移 x、胸口高 y */
const pushFront = (b, x, y, hands, more = {}) => {
  const s2 = b.shoulders / 2, bt = 12; return frontPose(b, { crop: true, drop: b.thigh + b.shank, shYTo: y, bt, duck: 9, over: true, lean: { tilt: 0, x }, legs: [-1, 1].map(d => [[x + d * 7, y - bt], [x * .7 + d * 8, y * .5], [x * .4 + d * 8, 3], [x * .4 + d * 9, 2]]), arms: hands.map((h, i) => { const d = i ? 1 : -1, S = [x + d * s2, y], k = Math.max(0, 1 - Math.hypot(S[0] - h[0], S[1] - h[1]) / (b.upper + b.fore)); return { pts: [[mix(S[0], h[0], .5) + d * 34 * k, mix(S[1], h[1], .5) + 3 * k], h] }; }), pad: [[-74, 0], [74, 0]], ...more });
};
/* 側躺在地上、臉朝著我們：上身往上側彎 tilt 度 */
const sideCrunch = (b, tilt, { legs, arm1, arm0, balls, at, rot = 90, box }) => {
  const L = b.thigh + b.shank, Y = L + b.trunk, s2 = b.shoulders / 2, W = tip(b, tilt, 0, Y); return { free: true, fig: { at: at || [Y, s2 + 5], rot, lean: { tilt, x: 0 }, legs, arms: [[W([-s2 + 1, Y - 2]), ...arm0(W, Y, s2)], [W([s2 - 1, Y - 2]), ...arm1(W, Y, s2)]], armsOver: true, balls, box } };
};
const near2 = (a, q, L) => { const d = Math.hypot(q[0] - a[0], q[1] - a[1]); return d > L ? mixP(a, q, L / d) : q; };
/* 兩點中間往上拱 h 公分（畫背用） */
const bendMid = (a, z, h) => { const d = Math.hypot(z[0] - a[0], z[1] - a[1]); return [(a[0] + z[0]) / 2 - (z[1] - a[1]) / d * h, (a[1] + z[1]) / 2 + (z[0] - a[0]) / d * h]; };

const overTop = (b, s, from, top, q) => { const A = reach(b, s, from), Z = reach(b, s, top); return { elbow: mixP(A.elbow, Z.elbow, q), hand: mixP(A.hand, Z.hand, q) }; };
/* 原地走、跑（跑步機）：兩腿一前一後輪流，腳最低的地方剛好踩在跑帶上；air 跑的時候離地多高 */
const gait = (b, t, { amp, bend, lean, arm: sw, elbow, air = 0, back = 0 }) => {   // back：兩腿整個往後偏幾度（身體斜斜往前頂著東西推）
  const leg = f => { const ph = 2 * Math.PI * f, th = amp * Math.sin(ph) - back, k = 6 + bend * Math.max(0, Math.cos(ph)) ** 1.5, knee = go([0, 0], b.thigh, 180 - th); return [knee, go(knee, b.shank, 180 - th + k)]; };
  const [k1, a1] = leg(t), [k2, a2] = leg(t + .5), up = 8 - Math.min(a1[1], a2[1]) + air * Math.abs(Math.sin(2 * Math.PI * t)) ** 2, hip = [0, up], shoulder = go(hip, b.trunk, lean), a = 180 + sw * Math.sin(2 * Math.PI * t), T = q => [q[0], q[1] + up];
  return { hip, shoulder, knee: T(k1), ankle: T(a1), knee2: T(k2), ankle2: T(a2), foot: add(T(a1), 11, 0), toe2: add(T(a2), b.foot * .72, 0), ...arm(b, shoulder, a, a - elbow), ...(q => ({ elbow2: q.elbow, hand2: q.hand }))(arm(b, shoulder, 360 - a, 360 - a - elbow)), boxes: [[-52, 0, 66, 7]], limbs: [{ pts: [[60, 7], [66, 104]], w: 4 }, { pts: [[66, 104], [50, 108]], w: 4 }] };
};
/* 在地上走（不是跑步機）：gait 去掉跑步機，腳踩在地上 */
const walkOn = (b, t, o) => { const { boxes, limbs, ...j } = gait(b, t, o); return shift(j, 0, -8); };
/* 背彎：下半段照 dir 的方向，上半段再多彎 curl 度（往前是正的）。回傳 spine（畫背用的中間那一點）和 shoulder */
/* 上身要往前傾幾度，肩膀到 p 才剛好是上臂那麼長（手肘放在 p） */
const leanTo = (b, hip, p) => { let best = 40, d = 1e9; for (let a = 20; a <= 75; a += .5) { const s = go(hip, b.trunk, a), e = Math.abs(Math.hypot(s[0] - p[0], s[1] - p[1]) - b.upper); if (e < d) { d = e; best = a; } } return best; };
const bend = (b, hip, dir, curl) => { const h = Math.max(b.trunk * .495, (b.trunk - 3) / (2 * Math.cos(curl * Math.PI / 360))), spine = go(hip, h, dir); return { spine, shoulder: go(spine, h, dir + curl) }; };   // 兩段放長一點：畫出來的弧線比折線短，臀到肩膀的直線也才不會比身高量的短太多
/* 滾筒：從側面看是一個圓 */
const fwdOf = (b, s, hand) => { const a = joint(s, hand, b.upper, b.fore, 1), z = joint(s, hand, b.upper, b.fore, -1); return a[0] > z[0] ? a : z; };   // 手肘朝前的那一個解
const rackArm = (b, s, low, r) => reach(b, s, mixP(low, add(s, 13, -11), r));   // 上膊接槓：跟 squat-clean 一樣，槓接在肩膀前面、不擋臉
const flatProne = (b, H, over = -8) => { const hip = [0, H], shoulder = [b.trunk, H], knee = [-b.thigh, H], ankle = [-b.thigh - b.shank, H + 3]; return { hip, shoulder, knee, ankle, foot: add(ankle, -10, -4), boxes: [[-b.thigh - b.shank * .7, H - 17, b.trunk + over, H - 9], [-b.thigh - 6, 0, -b.thigh, H - 17], [b.trunk - 28, 0, b.trunk - 22, H - 17]] }; };   // 趴在平椅上、頭朝右，肩膀剛好在椅子前緣
const ROLL = 7.5, GREY = '#6c7a89';
/* 坐著、手撐在後面、屁股離地，腿伸直放在滾筒上；at：滾筒離屁股多遠。身體前後移 */
const rollSit = (b, t, at) => {
  const d = mix(-8, 8, t), L = (b.thigh + b.shank) * .985, hip = [d, 2 * ROLL + 4 - at * .05], ay = 2 * ROLL + 4 + (at > b.thigh ? -2 : 3), ankle = [hip[0] + Math.sqrt(L * L - (hip[1] - ay) ** 2), ay], s = go(hip, b.trunk, -20), hand = [-b.trunk * .6, 2];
  return { hip, ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1), foot: add(ankle, 3, 12), shoulder: s, hand, elbow: joint(s, hand, b.upper, b.fore, -1), balls: [[at, ROLL, ROLL, GREY]] };
};
/* 仰躺、腳踩地、屁股抬起來、雙手抱胸；k：滾筒在背的哪裡（0 肩膀、1 屁股）。用腳推著前後移 */
const rollBack = (b, t, k) => {
  const d = mix(-8, 8, t), ankle = [b.trunk * (1 - k) + b.thigh * 1.25, 0], dir = mix(-97, -84, k), hip = [b.trunk * (1 - k) * Math.cos((dir + 90) * Math.PI / 180) + d, 2 * ROLL + 6 + b.trunk * (1 - k) * Math.sin((dir + 90) * Math.PI / 180) * -1], s = go(hip, b.trunk, dir), m = mixP(s, hip, .4);
  return { ankle, hip, knee: kneeOf(b, ankle, hip), shoulder: s, elbow: add(m, 4, 14), hand: add(s, 12, 11), look: 0, balls: [[0, ROLL, ROLL, GREY]] };
};
/* ---------- 動作 ---------- */
export const LIB_MOVES = {
  /* 彎舉 */
  'seated-curl'(b, t) { const j = seat(b, 0), a = arm(b, j.shoulder, 180, mix(172, 36, t)); return { ...j, ...a }; },
  'curl-alt': Object.assign((b, t) => { const j = tall(b), a = arm(b, j.shoulder, 180, mix(170, 38, t)), o = arm(b, j.shoulder, 180, 170); return { ...j, ...a, elbow2: o.elbow, hand2: o.hand, both: true }; }, { alt: true }),
  'incline-curl'(b, t) { const j = recline(b, 50), a = arm(b, j.shoulder, 180, mix(176, 42, t)); return { ...j, ...a }; },
  'preacher-curl'(b, t) {
    const j = seat(b, 14), s = j.shoulder, a = arm(b, s, 128, mix(124, 12, t)), pad = d => go(go(s, d, 128), 6.5, 218);
    return { ...j, ...a, limbs: [{ pts: [pad(5), pad(b.upper + 7)], w: 7 }], boxes: [...j.boxes, [pad(20)[0] - 3, 0, pad(20)[0] + 4, pad(20)[1]]] };
  },
  'concentration-curl'(b, t) { const j = seat(b, 42), a = arm(b, j.shoulder, 172, mix(150, 28, t)); return { ...j, ...a }; },
  'spider-curl'(b, t) { const j = prone(b), a = arm(b, j.shoulder, 180, mix(176, 40, t)); return { ...j, ...a }; },

  /* 肩推 */
  'seated-press'(b, t) { const j = seat(b, -4, true), s = j.shoulder, a = reach(b, s, mixP(add(s, 13, 3), add(s, 2, (b.upper + b.fore) * .985), t)); return { ...j, ...a }; },
  'press-alt': Object.assign((b, t) => { const j = tall(b), s = j.shoulder, a = reach(b, s, mixP(add(s, 13, 3), add(s, 2, (b.upper + b.fore) * .985), t)), o = reach(b, s, add(s, 13, 3)); return { ...j, ...a, elbow2: o.elbow, hand2: o.hand, both: true }; }, { alt: true }),
  'press-behind-neck'(b, t) {   // 手肘往兩邊張開，從側面看上臂變短
    const j = tall(b), s = j.shoulder, top = add(s, -2, (b.upper + b.fore) * .985), hand = mixP(add(s, -7, 6), top, t);
    return { ...j, hand, elbow: mixP(add(s, -3, -16), go(s, b.upper, dirOf(s, top)), t) };
  },
  'push-press': Object.assign((b, t) => {   // 膝蓋微彎借力 → 站直把槓推過頭 → 放回肩膀
    const dip = Math.sin(Math.PI * ease(t, 0, .44)), up = ease(t, .3, .56) - ease(t, .72, .95), j = stand(b, 20 * dip, 180 - 46 * dip, 3 * dip), s = j.shoulder, a = reach(b, s, mixP(add(s, 13, 3), add(s, 2, (b.upper + b.fore) * .985), up));
    return { ...j, ...a };
  }, { loop: true }),
  thruster: Object.assign((b, t) => {   // 蹲下去 → 站起來順勢推過頭
    const down = ease(t, 0, .4) - ease(t, .4, .7), up = ease(t, .55, .78) - ease(t, .84, 1), j = squatTo(b, down, 30, 80, 28), s = j.shoulder, a = reach(b, s, mixP(add(s, 13, 3), add(s, 2, (b.upper + b.fore) * .985), up));
    return { ...j, ...a };
  }, { loop: true }),

  /* 平舉、聳肩、直立划船 */
  'front-raise'(b, t) { const j = tall(b), a = arm(b, j.shoulder, mix(176, 88, t), mix(172, 86, t)); return { ...j, ...a }; },
  'front-raise-alt': Object.assign((b, t) => { const j = tall(b), a = arm(b, j.shoulder, mix(176, 88, t), mix(172, 86, t)), o = arm(b, j.shoulder, 176, 172); return { ...j, ...a, elbow2: o.elbow, hand2: o.hand, both: true }; }, { alt: true }),
  'front-raise-high'(b, t) { const j = tall(b), a = arm(b, j.shoulder, mix(176, 6, t), mix(172, 4, t)); return { ...j, ...a }; },
  shrug(b, t) { const j = tall(b), s = add(j.shoulder, 0, 3.4 * t), a = arm(b, s, 178, 176); return { ...j, shoulder: s, ...a }; },
  'upright-row'(b, t) {   // 手肘往兩邊抬高，從側面看上臂變短
    const j = tall(b), s = j.shoulder, hand = [s[0] + 8, mix(s[1] - (b.upper + b.fore) * .97, s[1] - 13, t)];
    return { ...j, elbow: [s[0] + mix(2, 3, t), mix(s[1] - b.upper, s[1] + 8, t)], hand };
  },

  /* 三頭肌 */
  'skull-crusher'(b, t) { const j = lie(b), a = arm(b, j.shoulder, -6, mix(-4, -104, t)); return { ...j, ...a }; },
  kickback(b, t) { const j = stand(b, 8, 152, 74), a = arm(b, j.shoulder, -104, mix(174, 256, t)); return { ...j, ...a }; },
  'seated-kickback'(b, t) { const j = seat(b, 62), a = arm(b, j.shoulder, -110, mix(170, 252, t)); return { ...j, ...a }; },
  'seated-triceps-extension'(b, t) { const j = seat(b, 0, true), a = arm(b, j.shoulder, 8, mix(-112, 12, t)); return { ...j, ...a }; },

  /* 腿 */
  lunge: Object.assign((b, t) => {   // 站著 → 往前跨一大步蹲下（後腳跟抬起來、後膝快碰到地）→ 推回來
    const L = (b.thigh + b.shank) * .99, S = L * .84, k = ease(t, 0, 1), ankle = [S * k, 5 * Math.sin(Math.PI * t) * (t < 1 ? 1 : 0)], ankle2 = [-3 * k, 22 * k], hip = [S * .5 * k, mix(L, b.thigh + 10, k)], shoulder = go(hip, b.trunk, 6 * k), a = arm(b, shoulder, 180, 178);
    return { ankle, knee: kneeOf(b, ankle, hip), hip, shoulder, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + mix(b.foot * .72, 13, k), 0], ...a };
  }, { alt: true }),
  'rear-lunge': Object.assign((b, t) => {   // 站著 → 往後跨一大步蹲下 → 收回來
    const L = (b.thigh + b.shank) * .99, S = L * .84, k = ease(t, 0, 1), ankle = [0, 0], ankle2 = [-S * k - 3 * k, 22 * k + 4 * Math.sin(Math.PI * t) * (t < 1 ? 1 : 0)], hip = [-S * .5 * k, mix(L, b.thigh + 10, k)], shoulder = go(hip, b.trunk, 8 * k), a = arm(b, shoulder, 180, 178);
    return { ankle, knee: kneeOf(b, ankle, hip), hip, shoulder, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + mix(b.foot * .72, 13, k), 0], ...a };
  }, { alt: true }),
  'box-squat'(b, t) { const j = squatTo(b, t, 12, 88, 32), e = squatTo(b, 1, 12, 88, 32); return { ...j, boxes: [[e.hip[0] - 24, 0, e.hip[0] + 6, e.hip[1] - 9]] }; },
  'dumbbell-squat'(b, t) { const j = squatTo(b, t, 30, 78, 36), a = arm(b, j.shoulder, 180, 180); return { ...j, ...a }; },
  'bench-squat'(b, t) { const j = squatTo(b, t, 12, 88, 30), e = squatTo(b, 1, 12, 88, 30), a = arm(b, j.shoulder, 180, 180); return { ...j, ...a, boxes: [[e.hip[0] - 24, 0, e.hip[0] + 6, e.hip[1] - 9]] }; },
  'jump-squat': Object.assign((b, t) => {   // 蹲下 → 跳起來 → 落地
    const down = ease(t, 0, .4) - ease(t, .4, .55) + .5 * (ease(t, .8, .9) - ease(t, .9, 1)), air = Math.sin(Math.PI * Math.max(0, Math.min(1, (t - .52) / .3))), j = squatTo(b, down, 30, 82, 34), up = 26 * air, p = {};
    for (const k in j) p[k] = add(j[k], 0, up);
    return { ...p, foot: [p.ankle[0] + b.foot * .62, Math.max(0, up - 9)], ...swing(b, p.shoulder, [150, 120], [185, 178], 1 - down) };
  }, { loop: true }),
  'seated-calf-raise'(b, t) {
    const up = 7 * t, hip = [0, b.shank], ankle = [b.thigh - 3, up], knee = joint(hip, ankle, b.thigh, b.shank, 1), shoulder = go(hip, b.trunk, 4), hand = add(knee, -5, 6);
    return { ankle, knee, hip, shoulder, foot: [ankle[0] + b.foot * .7, 2], ...reach(b, shoulder, hand), boxes: [[-15, 0, b.thigh * .55, b.shank - 5], [ankle[0] + 6, 0, ankle[0] + 24, 2.5]] };
  },
  'seated-leg-curl'(b, t) {
    const h = b.shank + 12, hip = [0, h], knee = [b.thigh, h], a = mix(96, 214, t), ankle = go(knee, b.shank, a), roll = go(ankle, 7, a + 90), j = { ankle, knee, hip, shoulder: go(hip, b.trunk, -12) }, back = d => go(go(hip, d, -12), 8.5, -102);
    return { ...j, foot: go(ankle, 11, a - 88), ...arm(b, j.shoulder, 170, 120), boxes: [[-15, 0, b.thigh * .7, h - 5]], limbs: [{ pts: [back(-4), back(b.trunk * .9)], w: 6 }, { pts: [add(roll, -.5, 0), add(roll, .5, 0)], w: 8 }] };
  },

  /* 臀、下背 */
  'barbell-glute-bridge'(b, t) { const e = POSES.bridge(b), hip = go(e.shoulder, b.trunk, mix(90, dirOf(e.shoulder, e.hip), t)); return { ...e, marks: [], hip, knee: kneeOf(b, e.ankle, hip), elbow: add(e.shoulder, b.upper * .8, mix(3, 12, t)), hand: add(hip, -2, 9) }; },
  'single-leg-bridge'(b, t) {
    const e = POSES.bridge(b), hip = go(e.shoulder, b.trunk, mix(90, dirOf(e.shoulder, e.hip), t)), knee2 = go(hip, b.thigh, mix(20, 8, t)), ankle2 = go(knee2, b.shank, 95);
    return { ...e, marks: [], hip, knee: kneeOf(b, e.ankle, hip), knee2, ankle2, toe2: add(ankle2, 2, 12) };
  },
  hyperextension(b, t) {   // 45 度的羅馬椅：腳固定，上身從垂下來抬到跟腿一直線
    const ankle = [0, 12], knee = go(ankle, b.shank, 42), hip = go(knee, b.thigh, 42), tr = mix(128, 44, t), shoulder = go(hip, b.trunk, tr), pad = go(hip, 9, 132);
    return { ankle, knee, hip, shoulder, foot: go(ankle, 12, 132), elbow: go(shoulder, b.upper * .8, tr + 150), hand: go(shoulder, 8, tr + 100), limbs: [{ pts: [go(pad, -16, 42), go(pad, 6, 42)], w: 7 }, { pts: [[ankle[0] - 8, 0], go(ankle, 5, 222)], w: 4 }], boxes: [[pad[0] - 3, 0, pad[0] + 4, pad[1] - 2]] };
  },
  'glute-kickback'(b, t) {   // 四足跪姿，膝蓋保持彎著，一隻腳往上抬到大腿跟背一樣高
    const e = POSES['bird-dog'](b), d = dirOf(e.hip, e.shoulder), th = mix(180, d + 180, t), knee = go(e.hip, b.thigh, th), ankle = go(knee, b.shank, th + 90);
    return { ...e, marks: [], knee, ankle, foot: go(ankle, 10, th + mix(55, 90, t)), box: [add(ankle, -12, 8), add(ankle, -12, -4)], elbow: e.elbow2, hand: e.hand2 };
  },
  'pull-through'(b, t) {   // 背對低滑輪，繩子從兩腿中間往後拉：屁股往後坐再站直
    const j = stand(b, mix(6, 1, t), mix(150, 178, t), mix(62, 2, t)), hand = [j.hip[0] + mix(-9, 6, t), j.hip[1] - mix(16, 9, t)];
    return { ...j, ...reach(b, j.shoulder, hand) };
  },
  'rack-pull'(b, t) {   // 槓放在膝蓋高度的架子上，從那裡拉到站直
    const j = stand(b, mix(6, 0, t), mix(156, 180, t), mix(46, 0, t)), s = j.shoulder, L = b.upper + b.fore, x = 9, hand = [x, s[1] - Math.sqrt(L * L - (x - s[0]) ** 2)], y0 = (() => { const q = stand(b, 6, 156, 46).shoulder; return q[1] - Math.sqrt(L * L - (x - q[0]) ** 2); })();
    return { ...j, hand, elbow: go(s, b.upper, dirOf(s, hand)), plate: hand, boxes: [[x - 2.5, 0, x + 2.5, y0 - 3]] };
  },

  /* ---------- 第三批 ---------- */
  /* 胸 */
  'decline-press'(b, t) { const j = decline(b), s = j.shoulder, hand = [s[0] + 13, mix(s[1] + 14, s[1] + (b.upper + b.fore) * .96, t)]; return { ...j, hand, elbow: [s[0] + mix(7, 10, t), mix(s[1] - 6, s[1] + b.upper * .96, t)] }; },
  'incline-fly'(b, t) { const j = recline(b, 50); return { ...j, ...flyArm(b, j.shoulder, 1 - t, 0) }; },
  'decline-fly'(b, t) { const j = decline(b); return { ...j, ...flyArm(b, add(j.shoulder, 4, 0), 1 - t, 0) }; },
  'bent-pullover'(b, t) { const j = lie(b), u = mix(-96, 14, t), a = arm(b, j.shoulder, u, u - 52); return { ...j, ...a }; },
  pullover(b, t) { const j = lie(b), a = arm(b, j.shoulder, mix(-104, 6, t), mix(-84, 4, t)); return { ...j, ...a }; },

  /* 背、後三角 */
  'straight-arm-pulldown'(b, t) { const j = stand(b, 5, 168, 16), a = arm(b, j.shoulder, mix(58, 170, t), mix(54, 164, t)); return { ...j, ...a, pulley: [j.ankle[0] + 100, j.shoulder[1] + 62] }; },
  'seated-rear-delt-raise'(b, t) { const j = seat(b, 64); return { ...j, ...flyArm(b, j.shoulder, t, 150) }; },
  'prone-rear-delt-raise'(b, t) { const j = prone(b, 58); return { ...j, ...flyArm(b, j.shoulder, t, 180) }; },
  'prone-row'(b, t) { const j = prone(b, 56), a = arm(b, j.shoulder, mix(180, 258, t), mix(178, 150, t)); return { ...j, ...a }; },
  'inverted-row'(b, t) {   // 躺在吊帶下面，腳跟著地、身體一直線，把胸口拉向手
    const A = [-96, 150], th = mix(66, 50, t), ankle = [0, 4], knee = go(ankle, b.shank, -th), hip = go(knee, b.thigh, -th), shoulder = go(hip, b.trunk, -th), d = dirOf(shoulder, A), hand = go(shoulder, mix((b.upper + b.fore) * .97, 17, t), d);
    return { ankle, knee, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), foot: add(ankle, 4, 12), ropes: [[hand, A]], box: [A] };
  },
  'shrug-behind'(b, t) { const j = tall(b), s = add(j.shoulder, 0, 3.4 * t), a = arm(b, s, 190, 186); return { ...j, shoulder: s, ...a }; },

  /* 手臂 */
  'drag-curl'(b, t) { const j = tall(b), a = arm(b, j.shoulder, mix(182, 222, t), mix(168, 52, t)); return { ...j, ...a }; },
  'incline-curl-alt': Object.assign((b, t) => { const j = recline(b, 50), a = arm(b, j.shoulder, 180, mix(176, 42, t)), o = arm(b, j.shoulder, 180, 176); return { ...j, ...a, elbow2: o.elbow, hand2: o.hand, both: true }; }, { alt: true }),
  'standing-concentration-curl'(b, t) { const j = stand(b, 10, 150, 68), a = arm(b, j.shoulder, 180, mix(174, 62, t)), o = reach(b, j.shoulder, add(j.knee, 1, 5)); return { ...j, ...a, elbow2: o.elbow, hand2: o.hand }; },
  'incline-triceps-extension'(b, t) { const j = recline(b, 50), a = arm(b, j.shoulder, -24, mix(-150, -26, t)); return { ...j, ...a }; },
  'decline-skull-crusher'(b, t) { const j = decline(b), a = arm(b, add(j.shoulder, 4, 0), -4, mix(-106, -2, t)); return { ...j, ...a }; },

  /* 腹 */
  'reverse-crunch'(b, t) {   // 仰躺，膝蓋彎著，屁股捲離地板、膝蓋往胸口
    const shoulder = [0, 6], hip = [b.trunk - 3 * t, 6 + 11 * t], knee = go(hip, b.thigh, mix(8, -36, t)), ankle = go(knee, b.shank, mix(92, 58, t));
    return { shoulder, hip, knee, ankle, foot: go(ankle, 11, mix(6, -30, t)), elbow: [b.upper * .95, 3], hand: [b.upper + b.fore - 3, 3] };
  },
  'leg-pull-in'(b, t) {   // 仰躺，腿伸直離地 → 膝蓋收到胸口
    const shoulder = [0, 6], hip = [b.trunk, 6], knee = go(hip, b.thigh, mix(80, -2, t)), ankle = go(knee, b.shank, mix(84, 98, t));
    return { shoulder, hip, knee, ankle, foot: go(ankle, 11, mix(-2, 8, t)), elbow: [b.upper * .95, 3], hand: [b.upper + b.fore - 3, 3] };
  },
  'lying-leg-raise'(b, t) {   // 仰躺在平椅上，兩腿伸出椅尾，伸直從比椅面低一點抬到朝上
    const y = 50, shoulder = [0, y], hip = [b.trunk, y], a = mix(97, 6, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a + 2);
    return { shoulder, hip, knee, ankle, foot: go(ankle, 11, a - 86), elbow: [b.upper * .9, y - 5], hand: [b.upper + b.fore * .6, y - 3], boxes: [[-26, 0, hip[0] + 6, y - 8]] };
  },
  'hanging-leg-raise'(b, t) {   // 吊在單槓上，兩腿伸直往前抬到水平
    const H = b.shank + b.thigh + b.trunk + b.upper + b.fore + 14, hand = [0, H], shoulder = [-2, H - (b.upper + b.fore) * .985], hip = go(shoulder, b.trunk, mix(180, 186, t)), a = mix(178, 92, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a + 2);
    return { hand, elbow: mixP(hand, shoulder, b.fore / (b.upper + b.fore)), shoulder, hip, knee, ankle, foot: go(ankle, 11, a - 80), limbs: [{ pts: [[-5, H - 1], [5, H - 1]], w: 5 }], box: [[0, H + 8], [0, 0]] };
  },
  'cable-crunch'(b, t) {   // 跪在高滑輪前面，手拉著繩子放在頭旁邊，把上身捲下去
    const ankle = [-b.shank, 4], knee = [0, 4], hip = go(knee, b.thigh, mix(-6, -16, t)), tr = mix(14, 96, t), shoulder = go(hip, b.trunk, tr), hand = go(shoulder, 17, tr + 18);
    return { ankle, knee, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, 1), foot: [ankle[0] - 10, 2] };
  },
  jackknife(b, t) {   // 仰躺，手腳伸直 → 同時抬起來，手去碰腳
    const hip = [0, 8], tr = mix(-88, -34, t), shoulder = go(hip, b.trunk, tr), a = mix(87, 38, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a), ar = mix(-88, 44, t);
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, a - 86), ...arm(b, shoulder, ar, ar) };
  },
  'seated-leg-tuck'(b, t) {   // 坐在椅子邊，上身往後靠，腿伸出去 → 膝蓋收向胸口
    const hip = [0, 50], shoulder = go(hip, b.trunk, mix(-42, -16, t)), knee = go(hip, b.thigh, mix(96, 40, t)), ankle = go(knee, b.shank, mix(98, 150, t));
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, mix(10, 62, t)), ...reach(b, shoulder, [-14, 47]), boxes: [[-44, 0, 6, 45]] };
  },
  'ab-rollout'(b, t) {   // 跪著握滾輪，往前滾到身體快貼地，再捲回來
    const ankle = [-b.shank, 4], knee = [0, 4], hip = go(knee, b.thigh, mix(8, 58, t)), shoulder = go(hip, b.trunk, mix(58, 80, t)), L = (b.upper + b.fore) * mix(.9, .985, t), hand = [shoulder[0] + Math.sqrt(Math.max(0, L * L - (shoulder[1] - 10.5) ** 2)), 10.5];
    return { ankle, knee, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, 1), foot: [ankle[0] - 10, 2] };
  },

  /* 腿臀 */
  'cable-kickback'(b, t) {   // 面對低滑輪扶著架子，繩子扣在腳踝，一隻腳往後踢
    const hip = [0, (b.thigh + b.shank) * .985], shoulder = go(hip, b.trunk, 14), a = mix(172, 218, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a + 6), ankle2 = [2, 0], P = [34, 5];
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, a - 82), ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], ...reach(b, shoulder, [34, shoulder[1] - 16]), ropes: [[ankle, P]], boxes: [[34, 0, 37, shoulder[1] + 8]], box: [add(ankle, -10, 0)] };
  },
  'single-leg-rdl'(b, t) {   // 單腳站，上身往前倒、另一隻腳往後抬成一直線
    const j = stand(b, mix(0, 6, t), mix(178, 160, t), mix(2, 78, t)), d0 = dirOf(j.shoulder, j.hip), d = d0 < 0 ? d0 + 360 : d0, knee2 = go(j.hip, b.thigh, mix(180, d, t)), ankle2 = go(knee2, b.shank, mix(180, d, t) + 4);
    return { ...j, knee2, ankle2, toe2: go(ankle2, 11, mix(90, d - 80, t)), ...arm(b, j.shoulder, 180, 178), box: [add(ankle2, -8, 6)] };
  },

  /* ---------- 第四批：伸展、跳 ---------- */
  'wall-calf-stretch'(b, t) {   // 面對牆一腳前一腳後，手撐牆，後腳跟踩著地，身體往前靠
    const lean = mix(14, 25, t), ankle = [0, 0], knee = go(ankle, b.shank, lean), hip = go(knee, b.thigh, lean), shoulder = go(hip, b.trunk, lean), sx = go([0, 0], b.shank + b.thigh + b.trunk, 25)[0], hand = [sx + (b.upper + b.fore) * .72, shoulder[1] - 4], ankle2 = [hand[0] - b.foot - 14, 0];
    return { ankle, knee, hip, shoulder, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], ...reach(b, shoulder, hand), boxes: [[hand[0] + 1.5, 0, hand[0] + 8, shoulder[1] + 34]], wall: true };
  },
  'soleus-stretch'(b, t) {   // 一腳前一腳後站著，兩個膝蓋往下彎，後腳跟不離地
    const ankle = [0, 0], knee = go(ankle, b.shank, mix(3, 30, t)), hip = go(knee, b.thigh, mix(2, -12, t)), shoulder = go(hip, b.trunk, 3), ankle2 = [30, 0];
    return { ankle, knee, hip, shoulder, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], ...reach(b, shoulder, add(hip, 5, 5)) };
  },
  'childs-pose'(b, t) {   // 四足跪姿 → 屁股往後坐到腳跟上，手留在前面
    const ankle = [-b.shank, 4], knee = [0, 4], hip = go(knee, b.thigh, mix(0, -70, t)), shoulder = go(hip, b.trunk, mix(84, 99, t)), hx = go([0, 4 + b.thigh], b.trunk, 84)[0], hand = [mix(hx, hx + 26, t), 2];
    return { ankle, knee, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, 1), foot: [ankle[0] - 10, 2] };
  },
  'toe-touch'(b, t) { const j = stand(b, mix(0, -5, t), 178, mix(0, 112, t)); return { ...j, ...arm(b, j.shoulder, 180, 180) }; },
  'knees-to-chest'(b, t) {   // 仰躺，兩手抱著膝蓋後面，把膝蓋拉向胸口
    const j = supine(b), knee = go(j.hip, b.thigh, mix(38, -40, t)), ankle = go(knee, b.shank, mix(150, 96, t)), hand = mixP([b.upper + b.fore - 3, 3], add(knee, 3, -5), ease(t, 0, .5));
    return { ...j, knee, ankle, foot: go(ankle, 11, mix(80, 10, t)), ...reach(b, j.shoulder, hand, 1) };
  },
  'one-knee-to-chest'(b, t) {
    const j = supine(b), knee = go(j.hip, b.thigh, mix(84, -40, t)), ankle = go(knee, b.shank, mix(88, 96, t)), hand = mixP([b.upper + b.fore - 3, 3], add(knee, 3, -5), ease(t, 0, .5)), knee2 = add(j.hip, b.thigh, -1), ankle2 = add(knee2, b.shank, -1);
    return { ...j, knee, ankle, foot: go(ankle, 11, mix(0, 10, t)), knee2, ankle2, toe2: add(ankle2, 2, 11), ...reach(b, j.shoulder, hand, 1), box: [add(ankle, 0, 16)] };
  },
  'kneeling-hip-flexor'(b, t) {   // 單膝跪地，另一腳踩在前面，身體重心往前移
    const knee2 = [0, 4], ankle2 = [-b.shank, 4], hip = go(knee2, b.thigh, mix(2, 30, t)), ankle = [b.thigh + 12, 0], shoulder = go(hip, b.trunk, 2);
    return { hip, shoulder, ankle, knee: kneeOf(b, ankle, hip), knee2, ankle2, toe2: [ankle2[0] - 9, 2], ...reach(b, shoulder, add(hip, 5, 6)) };
  },
  'overhead-stretch'(b, t) { const j = tall(b); return { ...j, ...arm(b, j.shoulder, mix(176, 3, t), mix(172, -3, t)) }; },
  'upper-back-stretch'(b, t) { const j = stand(b, 0, 178, 12 * t), s = add(j.shoulder, 5 * t, -2 * t); return { ...j, shoulder: s, ...arm(b, s, mix(178, 94, t), mix(174, 92, t)) }; },
  'triceps-stretch'(b, t) {   // 一隻手舉到頭後面往下伸，另一隻手扶著手肘
    const j = tall(b), a = arm(b, j.shoulder, mix(176, -20, t), mix(172, -150, t)), h = arm(b, j.shoulder, 180, 176), k = ease(t, .35, 1), o = reach(b, j.shoulder, mixP(h.hand, add(a.elbow, 1, -1), k), 1);
    return { ...j, ...a, elbow2: o.elbow, hand2: o.hand };
  },
  'leg-up-hamstring'(b, t) {   // 仰躺，一腳彎著踩地，另一腳伸直往上抬
    const j = supine(b), a = mix(84, 4, t), knee = go(j.hip, b.thigh, a), ankle = go(knee, b.shank, a + 2), ankle2 = [j.hip[0] + b.thigh * .85, 0];
    return { ...j, knee, ankle, foot: go(ankle, 11, a - 86), ankle2, knee2: knee2Of(b, j.hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], ...floorArm(b) };
  },
  'ninety-hamstring'(b, t) {   // 仰躺，大腿朝上、膝蓋彎 90 度 → 小腿往上伸直
    const j = supine(b), knee = go(j.hip, b.thigh, 0), ankle = go(knee, b.shank, mix(90, 4, t)), knee2 = add(j.hip, b.thigh, -1), ankle2 = add(knee2, b.shank, -1), hand = add(knee, -4, -8);
    return { ...j, knee, ankle, foot: go(ankle, 11, mix(4, -82, t)), knee2, ankle2, toe2: add(ankle2, 2, 11), ...reach(b, j.shoulder, hand, 1) };
  },
  'seated-hamstring-stretch'(b, t) {   // 坐在地上一腳伸直、一腳彎進來，上身往前、手去碰腳踝
    const hip = [0, 8], knee = [b.thigh, 7], ankle = [b.thigh + b.shank, 6], shoulder = go(hip, b.trunk, mix(2, 52, t)), hand = mixP(add(knee, -6, 6), add(ankle, -5, 6), t), knee2 = [b.thigh * .62, 12], ankle2 = [b.thigh * .3, 5];
    return { hip, knee, ankle, shoulder, foot: add(ankle, 2, 12), knee2, ankle2, toe2: add(ankle2, 9, 1), ...reach(b, shoulder, hand, 1) };
  },
  'front-leg-swing'(b, t) {   // 扶著椅子，一隻腳伸直往前擺、再往後擺
    const hip = [0, (b.thigh + b.shank) * .99], shoulder = go(hip, b.trunk, 0), a = mix(206, 112, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a), ankle2 = [0, 0], hand = [-9, shoulder[1] - 47];
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, a - 86), ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [b.foot * .72, 0], ...reach(b, shoulder, hand), boxes: [[-30, 0, -8, 44]], limbs: [{ pts: [[-9.5, 44], [-9.5, hand[1] - 1]], w: 4 }], box: [add(ankle, 12, 0), [-34, 0]] };
  },
  'rear-leg-raise'(b, t) {   // 四足跪姿，一隻腳往後伸直抬到跟背一樣高
    const e = POSES['bird-dog'](b), d = dirOf(e.hip, e.shoulder) + 180, knee = go(e.hip, b.thigh, mix(180, d, t)), ankle = go(knee, b.shank, mix(270, d, t));
    return { ...e, marks: [], knee, ankle, foot: go(ankle, 10, mix(250, d + 70, t)), box: [add(ankle, -12, 0)], elbow: e.elbow2, hand: e.hand2 };
  },
  'elevated-quad-stretch'(b, t) {   // 背對椅子，一隻腳的腳背放在椅子上，站著的腳慢慢往下蹲
    const j = stand(b, mix(0, 14, t), mix(178, 146, t), 3), ankle2 = [-46, 47];
    return { ...j, ankle2, knee2: joint(j.hip, ankle2, b.thigh, b.shank, 1), toe2: add(ankle2, -10, -2), ...reach(b, j.shoulder, add(j.hip, 5, 5)), boxes: [[-66, 0, -40, 43]], box: [[-68, 0]] };
  },
  'sit-squat'(b, t) { const j = squatTo(b, t, 16, 122, 24); return { ...j, ...swing(b, j.shoulder, [180, 178], [100, 94], t) }; },
  'prone-chest-lift'(b, t) {   // 趴著，手在身體兩邊，只把胸口抬離地板
    const hip = [0, 7], knee = go(hip, b.thigh, -91), ankle = go(knee, b.shank, -91), shoulder = go(hip, b.trunk, mix(90, 64, t));
    return { hip, knee, ankle, shoulder, foot: go(ankle, 11, -86), elbow: add(shoulder, -5, -1), hand: add(shoulder, -2, -3) };
  },
  inchworm(b, t) {   // 站著彎腰手撐地 → 手一步一步往前走到伏地挺身的姿勢
    const Lg = b.thigh + b.shank, La = (b.upper + b.fore) * .96, far = Math.sqrt(((Lg + b.trunk) * .985) ** 2 - (La - 5) ** 2), hx = mix(34, far, t), ankle = [0, 5], shoulder = [hx - 3, La], hip = joint(ankle, shoulder, Lg, b.trunk, 1), hand = [hx, 0];
    return { ankle, knee: mixP(ankle, hip, b.shank / Lg), hip, shoulder, hand, elbow: mixP(shoulder, hand, b.upper / (b.upper + b.fore)), toes: true, box: [add(hip, 0, 14)] };
  },

  'knee-tuck-jump': Object.assign((b, t) => {   // 蹲一下跳起來，在空中把膝蓋收到胸口
    const { air, j } = hop(b, t, 28), k = air, pos = d => d < 0 ? d + 360 : d, knee = go(j.hip, b.thigh, mix(pos(dirOf(j.hip, j.knee)), 62, k)), ankle = go(knee, b.shank, mix(pos(dirOf(j.knee, j.ankle)), 176, k));
    return { ...j, knee, ankle, foot: [ankle[0] + b.foot * .68, Math.max(0, ankle[1] - 6 * air)], ...arm(b, j.shoulder, 150, 84) };
  }, { loop: true }),
  'butt-kick-jump': Object.assign((b, t) => {   // 蹲一下跳起來，在空中腳跟往後踢到屁股
    const { air, j } = hop(b, t, 32), k = air * air, d = dirOf(j.knee, j.ankle), knee = go(j.hip, b.thigh, mix(dirOf(j.hip, j.knee), 172, k)), a = mix(d < 0 ? d + 360 : d, 322, k), ankle = go(knee, b.shank, a);
    return { ...j, knee, ankle, foot: go(ankle, 11, a - mix(88, 10, k)), ...arm(b, j.shoulder, 170, 110) };
  }, { loop: true }),
  'rocket-jump': Object.assign((b, t) => {   // 蹲一半跳起來，整個人伸直、手往上伸到最高
    const { down, air, j } = hop(b, t, 30, [28, 92, 30]), up = ease(t, .12, .5) - ease(t, .66, 1), a = mix(196 - 12 * down, 4, up);
    return { ...j, foot: [j.ankle[0] + b.foot * .62, Math.max(0, j.ankle[1] - 9 * air)], ...arm(b, j.shoulder, a, a - 4) };
  }, { loop: true }),
  'box-jump': Object.assign((b, t0) => {   // 蹲一下、手往後擺 → 跳上前面的箱子 → 站直
    const t = t0 < .5 ? t0 / .5 : (1 - t0) / .5, H = 42, X = 66, go2 = ease(t, .26, .8), air = airOf(t, .26, .8), down = ease(t, 0, .18) - ease(t, .18, .32) + .7 * (ease(t, .7, .82) - ease(t, .84, 1)), j = shift(squatTo(b, Math.max(down, .75 * air), 26, 96, 30), X * go2, H * go2 + 24 * air), a = 170 + 24 * ease(t, 0, .2) - 84 * ease(t, .2, .72) + 60 * ease(t, .72, 1);
    return { ...j, foot: [j.ankle[0] + b.foot * .68, Math.max(H * (go2 > .98 ? 1 : 0), j.ankle[1] - 7 * air)], ...arm(b, j.shoulder, a, a - 8), boxes: [[X - 16, 0, X + 34, H - .5]], box: [[-20, 0], [X + 36, 0]] };
  }, { loop: true }),   // 跳上去，再照原路跳下來
  'long-jump': Object.assign((b, t) => {   // 立定跳遠：蹲、手往後擺 → 往前跳 → 蹲著落地 → 站起來
    const X = 96, u = Math.min(1, t / .72), back = ease(t, .74, 1), go2 = ease(u, .3, .62), air = airOf(u, .3, .62), down = ease(u, 0, .2) - .8 * ease(u, .2, .36) + .8 * (ease(u, .5, .66) - ease(u, .74, .96)) - .2 * ease(u, .74, .96), j = shift(squatTo(b, Math.max(0, down), 30, 88, 42), X * (go2 - back), 24 * air), a = 170 + 40 * ease(u, 0, .2) - 140 * ease(u, .16, .62) + 100 * ease(u, .62, 1);   // 最後滑回起點再跳一次
    return { ...j, foot: [j.ankle[0] + b.foot * .68, Math.max(0, j.ankle[1] - 7 * air)], ...arm(b, j.shoulder, a, a - 8), box: [[-24, 0], [X + 40, 0]] };
  }, { loop: true }),
  'split-jump': Object.assign((b, t) => {   // 弓箭步蹲著 → 用力往上跳 → 落回弓箭步
    const air = airOf(t, .3, .75), k = 1 - .55 * air, j = shift(LIB_MOVES.lunge(b, k), -(b.thigh + b.shank) * .99 * .84 * .5 * k, 26 * air), a = mix(150, 30, air);
    return { ...j, ...arm(b, j.shoulder, a, a - 20) };
  }, { loop: true }),
  'overhead-slam'(b, t) {   // 球舉過頭、身體伸直 → 用力往下砸到腳前面的地上
    const j = stand(b, mix(0, 26, t), mix(178, 84, t), mix(-2, 52, t)), up = arm(b, j.shoulder, 4, -2).hand, a = mix(4, 150, t), sw = arm(b, j.shoulder, a, a - 6).hand, hand = mixP(sw, [j.ankle[0] + 40, 10], ease(t, .25, 1));
    return { ...j, ...reach(b, j.shoulder, hand), box: [add(up, 0, 12)] };
  },
  'chest-pass'(b, t) { const j = stand(b, 4, 168, 4), s = j.shoulder, hand = mixP(add(s, 11, -9), add(s, (b.upper + b.fore) * .96, -3), t); return { ...j, ...reach(b, s, hand) }; },

  /* ---------- 第五批：壺鈴和舉重、腹部、繩索、划船機 ---------- */
  clean(b, t) {   // 上膊：屁股往後、手在膝蓋下面 → 腿和髖伸直，把東西拉到肩膀前面接住
    const j = stand(b, mix(26, 2, t), mix(96, 176, t), mix(62, 2, t)), s = j.shoulder, low = arm(b, s, 180, 178).hand, hand = mixP(low, add(s, 13, -11), ease(t, .3, 1));
    return { ...j, ...reach(b, s, hand) };
  },
  'clean-press': Object.assign((b, t) => {   // 從地上拉到肩膀 → 推過頭 → 放回來
    const c = ease(t, 0, .26) - ease(t, .8, 1), p = ease(t, .3, .48) - ease(t, .6, .78), j = stand(b, mix(26, 0, c), mix(96, 178, c), mix(62, 0, c)), s = j.shoulder, low = arm(b, s, 180, 178).hand, rack = add(s, 13, -11), top = [s[0] + 3, s[1] + (b.upper + b.fore) * .96], hand = mixP(mixP(low, rack, ease(c, .3, 1)), top, p);
    return { ...j, ...reach(b, s, hand) };
  }, { loop: true }),
  'high-pull'(b, t) {   // 腳站寬、蹲著握壺鈴 → 站直，手肘往上帶到比手高、壺鈴到下巴
    const j = stand(b, mix(26, 2, t), mix(94, 176, t), mix(58, 2, t)), s = j.shoulder, low = arm(b, s, 180, 178).hand, hand = mixP(low, add(s, 8, -10), ease(t, .35, 1));
    return { ...j, hand, elbow: mixP(arm(b, s, 180, 178).elbow, add(s, 3, 7), ease(t, .35, 1)) };
  },
  'hack-squat-bar'(b, t) { const j = squatTo(b, t, 30, 84, 22), hand = add(j.ankle, -9, mix(b.shank + b.thigh * .5, 22, t)); return { ...j, ...reach(b, j.shoulder, hand) }; },
  'rack-squat'(b, t) { const j = squatTo(b, t, 32, 78, 18), s = j.shoulder; return { ...j, ...reach(b, s, add(s, 9, -3)) }; },
  'overhead-squat'(b, t) { const j = squatTo(b, t, 32, 80, 24), s = j.shoulder; return { ...j, ...arm(b, s, mix(2, -16, t), mix(0, -18, t)) }; },
  'pistol-squat'(b, t) {   // 單腳蹲：一隻腳伸在前面不著地，兩手把壺鈴拿在胸前
    const j = squatTo(b, t, 34, 62, 34), s = j.shoulder, knee2 = go(j.hip, b.thigh, mix(172, 84, t)), ankle2 = go(knee2, b.shank, mix(168, 92, t));
    return { ...j, knee2, ankle2, toe2: go(ankle2, 11, mix(80, 8, t)), ...reach(b, s, add(s, mix(12, 24, t), -8)) };
  },
  'glute-ham-raise'(b, t) {   // 跪著、腳踝被壓住，身體打直慢慢往前倒，手在前面準備撐地
    const knee = [0, 5], ankle = [-b.shank, 5], d = mix(2, 74, t), hip = go(knee, b.thigh, d), shoulder = go(hip, b.trunk, d), hand = mixP(add(shoulder, 12, -10), [shoulder[0] + 10, 2], ease(t, .5, 1));
    return { knee, ankle, hip, shoulder, foot: [ankle[0] - 10, 3], ...reach(b, shoulder, hand), limbs: [{ pts: [add(ankle, -3, 9), add(ankle, 5, 9)], w: 7 }], boxes: [[ankle[0] - 1, 0, ankle[0] + 3, 6]] };
  },
  'reverse-hyper'(b, t) {   // 趴在高檯上、手抓著握把，兩腿從垂下來抬到跟身體一直線
    const y = 96, hip = [0, y], shoulder = go(hip, b.trunk, 90), a = mix(184, 268, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a), hand = [b.trunk * .72, y - 24];
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, a - 84), ...reach(b, shoulder, hand), boxes: [[5, 0, b.trunk + 6, y - 8]], box: [[-(b.thigh + b.shank) - 12, y]] };
  },
  'decline-crunch'(b, t) {   // 躺在下斜椅上、腳勾住，手放頭旁邊，上身捲起來
    const j = decline(b), d = mix(270 - 20, 270 + 8, t), shoulder = go(j.hip, b.trunk, d), hand = go(shoulder, 17, d + 20);
    return { ...j, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, 1) };
  },
  'overhead-crunch'(b, t) { const up = mix(0, 20, t), j = crunchBody(b, up); return { ...j, ...arm(b, j.shoulder, -89 + up, -89 + up) }; },
  'weighted-crunch'(b, t) { const up = mix(0, 20, t), j = crunchBody(b, up), hand = go(go(j.hip, b.trunk * .7, -89 + up), 13, up); return { ...j, ...reach(b, j.shoulder, hand, -1) }; },
  'captains-chair'(b, t) {   // 前臂撐在扶手上、背靠著，膝蓋彎著往上抬
    const S = b.trunk + b.thigh + b.shank + 16, shoulder = [0, S], elbow = [1, S - b.upper], hand = [1 + b.fore, S - b.upper + 1], hip = go(shoulder, b.trunk, 180), knee = go(hip, b.thigh, mix(176, 74, t)), ankle = go(knee, b.shank, mix(178, 168, t));
    return { shoulder, elbow, hand, hip, knee, ankle, foot: go(ankle, 11, mix(96, 80, t)), limbs: [{ pts: [add(elbow, -4, -4), add(hand, 2, -5)], w: 6 }, { pts: [[-9, hip[1] + 6], [-9, S + 4]], w: 6 }], boxes: [[-14, 0, -10, S - 4]], box: [[0, 0]] };
  },
  cocoon(b, t) {   // 仰躺、手腳伸直 → 膝蓋收向胸口、上身捲起來，手去抱膝蓋
    const hip = [0, 8], shoulder = go(hip, b.trunk, mix(-88, -52, t)), knee = go(hip, b.thigh, mix(87, 8, t)), ankle = go(knee, b.shank, mix(87, 104, t)), ar = mix(-88, 58, t);
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, mix(0, 14, t)), ...arm(b, shoulder, ar, ar + 8) };
  },
  'butt-up'(b, t) {   // 前臂撐地的棒式 → 屁股往上頂高，腳尖往前收一點
    const e = POSES.plank(b), ankle = add(e.ankle, 34 * t, 0), Lg = b.thigh + b.shank, hip = joint(ankle, e.shoulder, Lg, b.trunk, 1);
    return { ...e, marks: [], ankle, hip, knee: mixP(ankle, hip, b.shank / Lg), box: [add(hip, 0, 12)] };
  },
  'kneeling-high-row'(b, t) {   // 跪在高滑輪前面，手伸直抓著繩子 → 拉到臉前面，手肘往後
    const knee = [0, 5], ankle = [-b.shank, 5], hip = go(knee, b.thigh, -2), shoulder = go(hip, b.trunk, 4), P = [70, shoulder[1] + 52], d = dirOf(shoulder, P), hand = mixP(go(shoulder, (b.upper + b.fore) * .96, d), add(shoulder, 11, -9), t);
    return { knee, ankle, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), foot: [ankle[0] - 10, 3], pulley: P };
  },
  'lying-cable-curl'(b, t) {   // 仰躺、腳朝著低滑輪，上臂貼地，把橫桿彎舉到肩膀
    const j = supine(b), knee = add(j.hip, b.thigh, -1), ankle = add(knee, b.shank, -1), a = arm(b, j.shoulder, 86, mix(84, -30, t));
    return { ...j, knee, ankle, foot: add(ankle, 2, 11), ...a, pulley: [ankle[0] + 26, 14] };
  },
  'lying-curl'(b, t) { const j = lie(b, 64), a = arm(b, j.shoulder, 176, mix(174, 24, t)); return { ...j, ...a, boxes: [[-30, 0, j.hip[0] + 12, 56]] }; },
  'rowing-machine'(b, t) {   // 划船機：膝蓋彎著、手在前面 → 腿蹬直、上身往後、把握把拉到肚子
    const y = 28, ankle = [b.thigh + b.shank * .72, 22], hx = mix(b.shank * .45, -3, t), hip = [hx, y + 6], knee = kneeOf(b, ankle, hip), shoulder = go(hip, b.trunk, mix(22, -18, t)), P = [ankle[0] + 26, 46], hand = mixP(add(ankle, -6, 28), add(hip, 16, 22), t);
    return { ankle, knee, hip, shoulder, foot: add(ankle, 6, 10), ...reach(b, shoulder, hand), ropes: [[hand, P]], limbs: [{ pts: [[-22, y - 4], [ankle[0] + 30, y - 4]], w: 4 }, { pts: [[hx - 8, y + 1], [hx + 8, y + 1]], w: 5 }], boxes: [[-22, 0, -18, y - 6], [ankle[0] + 22, 0, ankle[0] + 30, 52]] };
  },

  /* ---------- 第六批：正面看的 ---------- */
  'one-arm-lateral-raise'(b, t) { return frontPose(b, { arms: [[8], [mix(8, 90, t), 4]], dumb: [1] }); },
  'band-lateral-raise'(b, t) { const a = mix(8, 90, t); return withLines(frontPose(b, { arms: [[a, 4], [a, 4]], back: true }), h => ({ lines: [{ pts: [[-8, 1], h[0]], c: 'band' }, { pts: [[8, 1], h[1]], c: 'band' }] })); },
  'cable-lateral-raise'(b, t) { const P = [-78, 7]; return withLines(frontPose(b, { arms: [[8], [mix(-14, 90, t), 4]], pulleys: [P] }), h => ({ lines: [{ pts: [h[1], P] }] })); },
  'cable-crossover'(b, t) {   // 兩邊的高滑輪：手從斜上方張開，往下往中間夾到身體前面
    const y = standY(b), P = [[-106, y + 50], [106, y + 50]], arms = armsTo(b, y, d => armPts(b, y, d, 112, 10), d => [[d * (b.shoulders / 2 + 4), y - 21], [d * 3, y - 36]], t);
    return withLines(frontPose(b, { arms, pulleys: P, back: t < .55, over: t >= .55 }), h => ({ lines: [{ pts: [h[0], P[0]] }, { pts: [h[1], P[1]] }] }));
  },
  'low-cable-crossover'(b, t) {   // 兩邊的低滑輪：手從身體兩側下面，往上往中間夾到胸前
    const y = standY(b), P = [[-96, 7], [96, 7]], arms = armsTo(b, y, d => armPts(b, y, d, 34, 6), d => [[d * (b.shoulders / 2 + 3), y - 27], [d * 3, y - 18]], t);
    return withLines(frontPose(b, { arms, pulleys: P, back: t < .45, over: t >= .45 }), h => ({ lines: [{ pts: [h[0], P[0]] }, { pts: [h[1], P[1]] }] }));
  },
  'cable-iron-cross'(b, t) {   // 站在兩個高滑輪中間，手往兩邊平舉 → 直直往下壓到大腿旁邊
    const a = mix(98, 12, t), y = standY(b), P = [[-104, y + 30], [104, y + 30]];
    return withLines(frontPose(b, { arms: [[a], [a]], pulleys: P, back: true }), h => ({ lines: [{ pts: [h[0], P[0]] }, { pts: [h[1], P[1]] }] }));
  },
  'arm-circles': Object.assign((b, t) => { const a = 90 + 11 * Math.sin(2 * Math.PI * t), k = 6 * Math.cos(2 * Math.PI * t); return frontPose(b, { arms: [[a, k], [a, k]] }); }, { loop: true }),
  'dynamic-chest-stretch'(b, t) {   // 手在身體前面合起來（朝著我們，看起來短）→ 往兩邊張到最開
    const y = standY(b); return frontPose(b, { arms: armsTo(b, y, d => [[d * (b.shoulders / 2 + 2), y - 20], [d * 3, y - 13]], d => armPts(b, y, d, 97, 3), t), over: t < .4 });
  },
  'band-pull-apart'(b, t) {
    const y = standY(b); return withLines(frontPose(b, { arms: armsTo(b, y, d => [[d * (b.shoulders / 2 + 2), y - 21], [d * 8, y - 14]], d => armPts(b, y, d, 76, 2), t), over: t < .4 }), h => ({ lines: [{ pts: [h[0], h[1]], c: 'band' }] }));
  },
  'plie-squat'(b, t) {   // 腳站得比肩膀寬、腳尖朝外，兩手在身體前面提著一個啞鈴，直直蹲下去
    const drop = 30 * t, L = b.thigh + b.shank, y = Math.sqrt(L * L - 26 * 26) - drop + b.trunk, s2 = b.shoulders / 2;
    return frontPose(b, { spread: 32, drop, out: 15 * t, arms: [-1, 1].map(d => ({ pts: [[d * (s2 + 1), y - b.upper + 2], [d * 3, y - b.upper - b.fore + 7]] })), dumb: [0] });
  },
  'side-leg-raise'(b, t) {   // 扶著椅子單腳站，另一隻腳伸直往旁邊抬高
    const y = standY(b), hipY = y - b.trunk, g = mix(5, 58, t) * RADF, kn = [6 + b.thigh * Math.sin(g), hipY - b.thigh * Math.cos(g)], ft = [kn[0] + b.shank * Math.sin(g), kn[1] - b.shank * Math.cos(g)], X = -(b.shoulders / 2 + 34), top = y - 34;
    return frontPose(b, { legs: [null, [[6, hipY], kn, ft, [ft[0] + 6 * Math.cos(g), ft[1] + 6 * Math.sin(g) - .6]]], arms: [{ pts: [[-(b.shoulders / 2 + 12), y - 22], [X + 2, top + 1]] }, [10]], lines: [{ pts: [[X, 0], [X, top]], c: 'wood', w: 4 }, { pts: [[X, 44], [X - 26, 44], [X - 26, 0]], c: 'wood', w: 4 }], back: true });
  },
  'star-jump': Object.assign((b, t) => {   // 蹲一半 → 跳起來，手腳在空中往外張開成大字 → 收回來落地
    const air = airOf(t, .32, .8), drop = 30 * (ease(t, 0, .2) - ease(t, .2, .34)) + 12 * (ease(t, .76, .87) - ease(t, .87, 1)), a = 10 + 118 * air;
    return frontPose(b, { spread: 8 + 24 * air, drop, out: drop * .45, up: 32 * air, arms: [[a], [a]] });
  }, { loop: true }),
  'rope-jump': Object.assign((b, t) => {   // 跳繩：繩子從頭上繞到腳下的時候輕輕跳過去
    const up = 7 * airOf(t, .36, .66), y = standY(b) + up, s2 = b.shoulders / 2, c = Math.cos(2 * Math.PI * t), p = frontPose(b, { up, arms: [-1, 1].map(d => ({ pts: [[d * (s2 + 3), y - b.upper + 2], [d * (s2 + 17), y - b.upper - 9]] })), back: c < 0 });
    const [l, r] = p.hands, rope = Array.from({ length: 13 }, (_, i) => { const x = mix(l[0], r[0], i / 12), k = 1 - (x / r[0]) ** 2; return [x, l[1] + (c >= 0 ? y + 36 - l[1] : l[1] + 3) * c * k - 9 * Math.abs(Math.sin(2 * Math.PI * t)) * k]; });
    return { ...p, lines: [{ pts: rope, w: 1.8 }] };
  }, { loop: true }),

  /* ---------- 第七批：正面看的機器和滑輪 ---------- */
  'seated-lateral-raise'(b, t) { const a = mix(8, 90, t); return frontPose(b, { sit: true, spread: 9, arms: [[a, 4], [a, 4]], dumb: [0, 1], lines: stool(b), back: true }); },
  'thigh-abductor'(b, t) {   // 坐著，膝蓋外側頂著墊子，兩腿往外打開
    const sp = mix(9, 31, t), y = b.shank + 5; return frontPose(b, { sit: true, spread: sp, arms: [[14, 6], [14, 6]], back: true, lines: [...stool(b, 20), ...[-1, 1].map(d => ({ pts: [[d * (sp + 7), y - 14], [d * (sp + 7), y + 3]], w: 4.5 }))] });
  },
  'thigh-adductor'(b, t) {   // 坐著兩腿張開，膝蓋內側頂著墊子，往中間夾
    const sp = mix(31, 12, t), y = b.shank + 5; return frontPose(b, { sit: true, spread: sp, arms: [[14, 6], [14, 6]], back: true, lines: [...stool(b, 20), ...[-1, 1].map(d => ({ pts: [[d * (sp - 7), y - 14], [d * (sp - 7), y + 3]], w: 4.5 }))] });
  },
  'pec-deck'(b, t) {   // 蝴蝶機：手肘彎著張在身體兩邊 → 前臂頂著墊子往前面夾在一起
    const y = sitY(b), s2 = b.shoulders / 2, arms = armsTo(b, y, d => [[d * (s2 + b.upper - 3), y - 4], [d * (s2 + b.upper - 3), y + b.fore - 8]], d => [[d * 6, y - 9], [d * 6, y + b.fore - 14]], t);
    return frontPose(b, { sit: true, spread: 11, arms, over: t >= .55, back: true, lines: [...stool(b), ...arms.map((a, i) => ({ pts: a.pts.map(q => [q[0] + (i ? 5 : -5) * (1 - t), q[1]]), w: 4 }))] });
  },
  'reverse-pec-deck'(b, t) {   // 反向飛鳥機：手伸直在前面握著把手 → 往兩邊往後張開
    const y = sitY(b), arms = armsTo(b, y, d => [[d * (b.shoulders / 2 + 2), y - 14], [d * 5, y - 9]], d => armPts(b, y, d, 94, 2), t);
    return withLines(frontPose(b, { sit: true, spread: 11, arms, over: t < .4, back: true }), h => ({ lines: [...stool(b), ...h.map(q => ({ pts: [[q[0], q[1] - 9], [q[0], q[1] + 9]], w: 3.6 }))] }));
  },
  'high-cable-curl'(b, t) {   // 站在兩個高滑輪中間，手臂往兩邊平舉，彎手肘把握把拉到頭旁邊
    const y = standY(b), P = [[-104, y + 26], [104, y + 26]], k = mix(-8, 128, t);
    return withLines(frontPose(b, { arms: [[96, k], [96, k]], pulleys: P, back: true }), h => ({ lines: [{ pts: [h[0], P[0]] }, { pts: [h[1], P[1]] }] }));
  },
  'single-cable-crossover'(b, t) {   // 單手：從斜上方張開往下往中間拉到身體前面，另一隻手扠腰
    const y = standY(b), P = [106, y + 50], A = armPts(b, y, 1, 112, 10), Z = [[b.shoulders / 2 + 4, y - 21], [1, y - 36]];
    return withLines(frontPose(b, { arms: [{ pts: [[-(b.shoulders / 2 + 13), y - 24], [-(b.shoulders / 2 - 1), y - 44]] }, { pts: [mixP(A[0], Z[0], t), mixP(A[1], Z[1], t)] }], pulleys: [P], back: t < .55, over: t >= .55 }), h => ({ lines: [{ pts: [h[1], P] }] }));
  },
  'cable-rear-delt-fly'(b, t) {   // 兩條繩子交叉握：手在臉前面交叉 → 手肘微彎往兩邊往後拉開到跟肩膀一樣高
    const y = standY(b), P = [[-104, y + 46], [104, y + 46]], arms = armsTo(b, y, d => [[d * (b.shoulders / 2 + 1), y - 12], [-d * 6, y - 6]], d => armPts(b, y, d, 92, 6), t);
    return withLines(frontPose(b, { arms, pulleys: P, back: true, over: t < .4 }), h => ({ lines: [{ pts: [h[0], P[1]] }, { pts: [h[1], P[0]] }] }));
  },
  'machine-chest-press'(b, t) { const j = seat(b, -4, true), s = j.shoulder, a = reach(b, s, mixP(add(s, 11, -7), add(s, (b.upper + b.fore) * .97, -7), t)); return { ...j, ...a, limbs: [...j.limbs, { pts: [add(a.hand, 0, -6), add(a.hand, 0, 6)], w: 3.5 }, { pts: [a.hand, add(s, 28, 30)], w: 3 }] }; },   // 機器的推桿從頭上面的軸垂下來

  /* ---------- 第八批：伸展和徒手 ---------- */
  'shoulder-stretch'(b, t) {   // 正面：一隻手伸直橫過胸前，另一隻手的前臂勾著它往身體壓
    const y = standY(b), s2 = b.shoulders / 2, A = armPts(b, y, 1, 8), B = armPts(b, y, -1, 8);
    return frontPose(b, { over: true, arms: [{ pts: [mixP(B[0], [-(s2 + 5), y - 31], t), mixP(B[1], [-(s2 - 5), y - 2], t)] }, { pts: [mixP(A[0], [1, y - 11], t), mixP(A[1], [-(s2 + 10), y - 10], t)] }] });
  },
  'standing-biceps-stretch'(b, t) { const j = tall(b), a = mix(-172, -122, t); return { ...j, ...arm(b, j.shoulder, a, a) }; },   // 兩手在背後互握、手臂伸直，往後往上抬
  'elbows-back'(b, t) {   // 側面：兩手扶著後腰，手肘從身體旁邊（朝著我們，看起來短）往背後夾
    const j = tall(b), s = j.shoulder, hand = add(j.hip, -4, 11), e1 = joint(s, hand, b.upper, b.fore, 1), e2 = joint(s, hand, b.upper, b.fore, -1), e = e1[0] < e2[0] ? e1 : e2;
    return { ...j, hand, elbow: mixP([s[0] - 2, (s[1] + hand[1]) / 2 - 2], e, t) };
  },
  'forearm-wall-calf-stretch'(b, t) {   // 面對牆，前臂貼在牆上撐著，身體斜斜的一直線，腳跟踩著地
    const lean = mix(19, 23, t), H = b.shank + b.thigh + b.trunk, ankle = [0, 0], knee = go(ankle, b.shank, lean), hip = go(knee, b.thigh, lean), shoulder = go(hip, b.trunk, lean), wx = go([0, 0], H, 25)[0] + b.upper * .5;
    const elbow = [wx, shoulder[1] - Math.sqrt(b.upper ** 2 - (wx - shoulder[0]) ** 2)], hand = [wx, elbow[1] + b.fore];
    return { ankle, knee, hip, shoulder, elbow, hand, boxes: [[wx + 1.5, 0, wx + 8, shoulder[1] + 34]], wall: true };
  },
  'scissor-kick': Object.assign((b, t) => {   // 仰躺，兩腿伸直離地，一上一下交替
    const j = supine(b), w = 17 * Math.sin(2 * Math.PI * t), leg = e => { const knee = go(j.hip, b.thigh, 90 - e); return [knee, go(knee, b.shank, 86 - e)]; }, [knee, ankle] = leg(26 + w), [knee2, ankle2] = leg(26 - w);
    return { ...j, knee, ankle, knee2, ankle2, toe2: go(ankle2, b.foot * .72, 20), foot: go(ankle, 11, 20), ...floorArm(b) };
  }, { loop: true }),
  'toe-touchers'(b, t) {   // 仰躺，兩腿伸直朝上，肩膀離地、手往腳尖伸
    const hip = [b.trunk, 6], up = mix(0, 36, t), shoulder = go(hip, b.trunk, -90 + up), knee = go(hip, b.thigh, mix(3, -9, t)), ankle = go(knee, b.shank, mix(0, -12, t)), L = (b.upper + b.fore) * .97, d = dirOf(shoulder, ankle);
    return { hip, shoulder, knee, ankle, ...reach(b, shoulder, mixP(add(shoulder, L, -3), go(shoulder, L, d), t), -1), box: [add(ankle, 0, 22)] };
  },
  'frog-hops': Object.assign((b, t) => {   // 手放頭後面蹲著 → 往前上方跳 → 落地蹲回去
    const air = airOf(t, .25, .75), j = shift(squatTo(b, 1 - .7 * air, 34, 70, 10), 0, 15 * air), s = j.shoulder;
    return { ...j, elbow: add(s, -2, 7), hand: add(s, -4, 15) };
  }, { loop: true }),

  /* ---------- 第九批：舉重 ---------- */
  /* 手從身體前面翻到頭上：手肘跟著慢慢轉過去，不要突然跳到另一邊 */
  snatch(b, t) {   // 抓舉：從地上一口氣拉到頭上，手臂伸直
    const j = stand(b, mix(26, 2, t), mix(96, 176, t), mix(62, 2, t)), s = j.shoulder, low = arm(b, s, 180, 178).hand, top = [s[0] + 1, s[1] + (b.upper + b.fore) * .97];
    return { ...j, ...overTop(b, s, mixP(low, add(s, 6, -12), ease(t, .25, .65)), top, ease(t, .6, 1)) };
  },
  'hang-clean'(b, t) {   // 站著槓在大腿前面 → 屁股往後讓槓滑到膝蓋 → 伸直把槓拉到肩膀前面接住
    const d = ease(t, 0, .35) - ease(t, .35, .75), j = stand(b, mix(2, 12, d), mix(176, 142, d), mix(2, 40, d)), s = j.shoulder, low = arm(b, s, 180, 178).hand;
    return { ...j, ...reach(b, s, mixP(low, add(s, 13, -11), ease(t, .45, 1))) };
  },
  'hang-snatch'(b, t) {   // 站著槓在大腿前面 → 屁股往後讓槓滑到膝蓋 → 伸直一口氣拉到頭上
    const d = ease(t, 0, .3) - ease(t, .3, .65), j = stand(b, mix(2, 12, d), mix(176, 142, d), mix(2, 40, d)), s = j.shoulder, low = arm(b, s, 180, 178).hand, top = [s[0] + 1, s[1] + (b.upper + b.fore) * .97];
    return { ...j, ...overTop(b, s, mixP(low, add(s, 6, -12), ease(t, .38, .68)), top, ease(t, .62, 1)) };
  },
  jerk: Object.assign((b, t) => {   // 挺舉：槓在肩膀前面 → 膝蓋微彎借力往上頂 → 再蹲一點鑽到槓下面手伸直接住 → 站直 → 放回肩膀
    const d = ease(t, 0, .14) - ease(t, .14, .26) + ease(t, .26, .38) - ease(t, .46, .6), p = ease(t, .22, .4) - ease(t, .76, .96), j = stand(b, mix(0, 13, d), mix(178, 140, d), 2), s = j.shoulder;
    return { ...j, ...reach(b, s, mixP(add(s, 13, -11), [s[0] + 2, s[1] + (b.upper + b.fore) * .97], p)) };
  }, { loop: true }),
  'split-jerk'(b, t) {   // 分腿挺舉：槓在肩膀前面 → 往上頂的同時一腳往前、一腳往後分開，手伸直接住
    const j = LIB_MOVES.lunge(b, .5 * ease(t, .2, 1)), s = j.shoulder;
    return { ...j, ...reach(b, s, mixP(mixP(add(s, 13, -11), add(s, 19, 22), ease(t, .12, .5)), [s[0] + 2, s[1] + (b.upper + b.fore) * .97], ease(t, .45, .9))) };   // 槓從臉前面繞上去，不擋臉
  },
  'jerk-dip'(b, t) { const j = stand(b, mix(0, 11, t), mix(178, 146, t), 2), s = j.shoulder; return { ...j, ...reach(b, s, add(s, 13, -11)) }; },   // 槓在肩膀前面，上身挺直，膝蓋彎下去一點再站直

  /* ---------- 第十批：跑步機、腳踏車、腹部、槓鈴 ---------- */
  'treadmill-walk': Object.assign((b, t) => gait(b, t, { amp: 22, bend: 32, lean: 3, arm: 18, elbow: 12 }), { loop: true }),
  'treadmill-run': Object.assign((b, t) => gait(b, t, { amp: 27, bend: 70, lean: 8, arm: 32, elbow: 85, air: 6 }), { loop: true }),
  'stationary-bike': Object.assign((b, t) => {   // 坐在座墊上，手扶把手，兩腳輪流踩一圈
    const C = [22, 31], r = 14, hip = [0, C[1] + Math.sqrt(((b.thigh + b.shank) * .985 - r) ** 2 - C[0] ** 2)],   // 座墊高度照腿長：踩到最下面腿快伸直
     at = f => go(C, r, 360 * f), ankle = at(t), ankle2 = at(t + .5), shoulder = go(hip, b.trunk, 32), hand = [58, hip[1] + 25];
    return { hip, shoulder, ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1), ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, 1), foot: add(ankle, 11, 1), toe2: add(ankle2, b.foot * .72, 1), ...reach(b, shoulder, hand),
      limbs: [{ pts: [[-11, hip[1] - 7], [9, hip[1] - 7]], w: 7 }, { pts: [[0, hip[1] - 9], C], w: 4 }, { pts: [C, [56, 70]], w: 4 }, { pts: [[60, hip[1] + 23], [52, 2]], w: 4 }, { pts: [[-24, 2], [78, 2]], w: 4 }, { pts: [C, [-6, 2]], w: 4 }, { pts: Array.from({ length: 19 }, (_, i) => go([56, 26], 21, 20 * i)), w: 3.5 }, { pts: [ankle, C, ankle2], w: 3 }] };   // 前面的圓是飛輪，中間是曲柄和踏板
  }, { loop: true }),
  'tuck-crunch'(b, t) {   // 仰躺，大腿朝上、小腿平放在空中，手放頭旁邊，肩胛捲離地
    const up = mix(0, 22, t), hip = [0, 6], shoulder = go(hip, b.trunk, -89 + up), knee = go(hip, b.thigh, 4), ankle = go(knee, b.shank, 92), hand = go(go(hip, b.trunk * .72, -89 + up), 8, up);   // 手交叉放胸前
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, 62), ...reach(b, shoulder, hand, 1), box: [add(ankle, 18, 0)] };
  },
  'air-bike': Object.assign((b, t) => {   // 仰躺肩胛離地，手放頭旁邊，兩腳像踩腳踏車一樣輪流收到胸前、往前伸直
    const up = 18, hip = [0, 6], shoulder = go(hip, b.trunk, -89 + up), hand = go(go(shoulder, 13, -89 + up), 9, up), leg = f => { const w = .5 + .5 * Math.sin(2 * Math.PI * f), knee = go(hip, b.thigh, mix(8, 62, w)); return [knee, go(knee, b.shank, mix(112, 66, w))]; }, [knee, ankle] = leg(t), [knee2, ankle2] = leg(t + .5);
    return { hip, shoulder, knee, ankle, knee2, ankle2, foot: go(ankle, 11, 30), toe2: go(ankle2, b.foot * .72, 30), ...reach(b, shoulder, hand, 1) };
  }, { loop: true }),
  'seated-good-morning'(b, t) { return seat(b, mix(2, 58, t)); },   // 坐著，槓扛在背上，背打直往前彎到快跟地面平行
  'kneeling-squat'(b, t) {   // 跪著，槓扛在背上，跪直 → 屁股往後坐到腳跟 → 髖往前推回來
    const knee = [0, 4], ankle = [-b.shank, 4], hip = go(knee, b.thigh, mix(0, -62, t)), shoulder = go(hip, b.trunk, mix(2, 24, t));
    return { ankle, knee, hip, shoulder, foot: [ankle[0] - 10, 2] };
  },

  /* ---------- 第十一批：要彎背的、抗力球 ---------- */
  'cat-stretch'(b, t) {   // 四足跪姿，肚子往內收，把背往上拱圓、頭垂下去
    const knee = [0, 4], ankle = [-b.shank, 4], hip = [0, 4 + b.thigh], shoulder = [b.trunk - 3 * t, hip[1] + 4], A = (b.upper + b.fore) * .992, hand = [shoulder[0] + Math.sqrt(Math.max(0, A * A - (shoulder[1] - 2) ** 2)), 2];   // 手臂打直撐著
    return { ankle, knee, hip, shoulder, spine: [b.trunk * .5, hip[1] + 1 + 14 * t], hand, elbow: mixP(shoulder, hand, b.upper / (b.upper + b.fore)), foot: [ankle[0] - 10, 2], look: 38 * t };
  },
  'standing-rope-crunch'(b, t) {   // 背對高滑輪站著，繩子從肩膀上面拉到胸口，腰以上往前往下捲
    const j = tall(b), c = mix(2, 62, t), u = bend(b, j.hip, 2, c), hand = go(u.shoulder, 11, 150 + c);
    return { ...j, ...u, hand, elbow: go(u.shoulder, b.upper * .8, 168 + c), pulley: [-52, j.shoulder[1] + 44], look: 16 * t };
  },
  'seated-cable-crunch'(b, t) {   // 背對高滑輪坐著，繩子握在肩膀上，上身往前捲向大腿
    const j = seat(b, 0), c = mix(0, 64, t), u = bend(b, j.hip, 0, c), hand = go(u.shoulder, 11, 150 + c);
    return { ...j, ...u, hand, elbow: go(u.shoulder, b.upper * .8, 168 + c), pulley: [-50, j.shoulder[1] + 46], look: 16 * t };
  },
  'ball-crunch'(b, t) {   // 下背靠在抗力球上、腳踩地，上身往後躺過球頂 → 肩胛捲起來
    const hip = [14, 50], ankle = [hip[0] + b.thigh * .8, 0], u = bend(b, hip, -72, mix(-36, 26, t)), hand = add(u.shoulder, -9, 7);
    return { hip, ankle, knee: knee2Of(b, hip, ankle), ...u, hand, elbow: add(u.shoulder, -2, 17), balls: [[-8, 29, 29, '#5b8fd9']] };
  },
  'ball-leg-curl'(b, t) {   // 仰躺，腳跟放在球上、屁股抬離地 → 彎膝蓋把球滾向屁股
    const shoulder = [0, 10], r = 27, L = b.thigh + b.shank, A = Math.sqrt((b.trunk + L * .97) ** 2 - (2 * r + 2 - 10) ** 2), ankle = [mix(A, A - 42, t), 2 * r + 2], e = dirOf(shoulder, [A, 2 * r + 2]) - 9 * t, hip = go(shoulder, b.trunk, e), k1 = joint(hip, ankle, b.thigh, b.shank, 1), k2 = joint(hip, ankle, b.thigh, b.shank, -1);
    return { shoulder, hip, ankle, knee: k1[1] > k2[1] ? k1 : k2, foot: go(ankle, 11, 35), elbow: [b.upper * .95, 6], hand: [b.upper + b.fore - 3, 5], balls: [[ankle[0] + 3, r, r, '#5b8fd9']] };
  },
  'ball-pull-in'(b, t) {   // 伏地挺身的姿勢、小腿放在球上 → 膝蓋往胸口收，球跟著滾過來
    const r = 26, hand = [0, 2], shoulder = [0, 2 + (b.upper + b.fore) * .992], hip = [shoulder[0] - b.trunk * Math.cos(.12 * t), shoulder[1] + 2 + 11 * t], L = b.thigh + b.shank, ankle = [mix(hip[0] - L * .98, hip[0] - 34, t), 2 * r + 4], k1 = joint(hip, ankle, b.thigh, b.shank, 1), k2 = joint(hip, ankle, b.thigh, b.shank, -1);
    return { hand, shoulder, hip, ankle, knee: k1[1] < k2[1] ? k1 : k2, elbow: mixP(shoulder, hand, b.upper / (b.upper + b.fore)), foot: add(ankle, -10, -3), balls: [[ankle[0] + 9, r, r, '#5b8fd9']] };
  },
  'ball-push-up'(b, t) {   // 腳尖放在球上、手撐地，身體一直線，彎手肘把胸口放低再撐起來
    const r = 26, hand = [0, 2], L = b.thigh + b.shank, shoulder = [-2, mix((b.upper + b.fore) * .97, 31, t)], ax = -2 - Math.sqrt((b.trunk + L) ** 2 - (2 * r + 6 - (b.upper + b.fore) * .97) ** 2), d = dirOf(shoulder, [ax, 2 * r + 6]), hip = go(shoulder, b.trunk, d), knee = go(hip, b.thigh, d), ankle = go(knee, b.shank, d);
    return { hand, shoulder, hip, knee, ankle, elbow: joint(shoulder, hand, b.upper, b.fore, -1), foot: add(ankle, -3, -9), balls: [[ankle[0] + 2, r, r, '#5b8fd9']] };
  },
  'ball-hip-bridge'(b, t) {   // 上背靠在球上、腳踩地，屁股往下沉 → 往上頂到肩膀、屁股、膝蓋一直線
    const shoulder = [8, 47], ankle = [8 + b.trunk + b.thigh * .96, 0], hip = go(shoulder, b.trunk, mix(120, 91, t)), hand = add(hip, -6, 9), e1 = joint(shoulder, hand, b.upper, b.fore, 1), e2 = joint(shoulder, hand, b.upper, b.fore, -1);   // 手放在髖上，手肘朝上
    return { shoulder, hip, ankle, knee: knee2Of(b, hip, ankle), hand, elbow: e1[1] > e2[1] ? e1 : e2, balls: [[-7, 27, 27, '#5b8fd9']] };
  },
  'ball-legs-crunch'(b, t) {   // 仰躺，小腿放在球上、膝蓋彎九十度，手放頭旁邊，肩胛捲離地
    const up = mix(0, 40, t), hip = [0, 10], u = bend(b, hip, -89, up), knee = go(hip, b.thigh, 6), ankle = go(knee, b.shank, 92), hand = go(go(u.shoulder, 13, -89 + up), 9, up);
    return { hip, ...u, knee, ankle, foot: go(ankle, 11, 40), ...reach(b, u.shoulder, hand, 1), balls: [[knee[0] + b.shank * .72, (knee[1] - 4) / 2, (knee[1] - 4) / 2, '#5b8fd9']] };
  },

  /* ---------- 第十二批：機器 ---------- */
  'hack-squat'(b, t) {   // 背靠著往後斜的靠墊、肩膀頂著肩墊，腳踩前面的踏板：順著滑軌蹲下再推上去
    const L = b.thigh + b.shank, ankle = [0, 12], top = add(go(ankle, L * .97, -20), 0, 0), hip = go(top, 36 * t, 150), shoulder = go(hip, b.trunk, -30), heel = go(ankle, 4, 150), pad = d => go(go(hip, d, -30), 9, -120), hand = go(hip, 9, 50), rail = go(go(top, 17, -120), 80, 150);
    return { ankle, knee: kneeOf(b, ankle, hip), hip, shoulder, foot: go(ankle, 12, 60), hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1),
      limbs: [{ pts: [pad(-6), pad(b.trunk + 14)], w: 7 }, { pts: [add(shoulder, -4, 8), add(shoulder, 8, 6)], w: 5 }, { pts: [go(heel, 9, 240), go(heel, 24, 60)], w: 3.5 }],
      bars: [[rail, go(rail, 80 + b.trunk + 26, -30), 3]] };
  },
  'calf-press'(b, t) {   // 坐在腿推機上、腿推直，只用腳掌前半踩著踏板：腳尖往前推、再讓腳跟沉回來
    const e = POSES['leg-press'](b), a = dirOf(e.hip, e.ankle), L = (b.thigh + b.shank) * .97, ankle = go(e.hip, L, a), fd = a - 90 + mix(-18, 30, t), ball = go(ankle, 12, fd), on = go(ball, 2.5, a);
    return { ...e, marks: [], ankle, knee: joint(e.hip, ankle, b.thigh, b.shank, 1), foot: go(ankle, 13, fd), limbs: [{ pts: [go(on, 22, a + 90), go(on, 16, a - 90)], w: 3, cls: 'ps-ink' }, e.limbs[1]] };
  },
  'standing-leg-curl'(b, t) {   // 站著、上身往前靠在墊子上，一腳的小腿往後勾起來
    const j = tall(b), hip = j.hip, shoulder = go(hip, b.trunk, 32), a = mix(180, 285, t), knee2 = go(hip, b.thigh, 178), ankle2 = go(knee2, b.shank, a), roll = go(ankle2, 7, a + 90), hand = add(shoulder, 14, -16);
    return { ...j, shoulder, knee2, ankle2, toe2: go(ankle2, 10, a - 90), hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1),
      limbs: [{ pts: [add(hip, 9, -4), add(hip, 9, -b.thigh * .8)], w: 6 }, { pts: [add(roll, -.5, 0), add(roll, .5, 0)], w: 8 }, { pts: [add(hand, 0, -4), add(hand, 0, 4)], w: 3.5 }], boxes: [[14, 0, 20, hand[1]]] };
  },
  'machine-calf-raise'(b, t) {   // 肩膀頂著肩墊，腳掌前半踩在踏階上：腳跟先沉下去，再踮到最高
    const dy = mix(5, 16, t), j = shift(tall(b), 0, dy), s = j.shoulder, top = tall(b).shoulder[1] + 16, hand = add(s, 9, 4);
    return { ...j, foot: [12, 9.5], hand, elbow: joint(s, hand, b.upper, b.fore, -1), boxes: [[5, 0, 26, 9], [-40, 0, -34, top + 14]], limbs: [{ pts: [add(s, -8, 8), add(s, 8, 8)], w: 5 }, { pts: [add(s, -8, 9), [-37, top + 6]], w: 3 }] };
  },
  'calf-machine-shrug'(b, t) {   // 站在提踵機裡、肩墊壓在肩膀上，手垂著：肩膀往耳朵聳
    const j = tall(b), s = add(j.shoulder, 0, 3.3 * t), top = j.shoulder[1] + 3.3;
    return { ...j, shoulder: s, ...arm(b, s, 178, 176), head: [0, -2.2 * t], boxes: [[-40, 0, -34, top + 22]], limbs: [{ pts: [add(s, -8, 8), add(s, 8, 8)], w: 5 }, { pts: [add(s, -8, 9), [-37, top + 14]], w: 3 }] };
  },
  'machine-incline-press'(b, t) {   // 椅背往後斜，握把從胸口上緣往斜上方推
    const j = seat(b, -24, true), s = j.shoulder, a = reach(b, s, mixP(add(s, 12, -3), go(s, (b.upper + b.fore) * .97, 42), t));
    return { ...j, ...a, limbs: [...j.limbs, { pts: [go(a.hand, 6, 132), go(a.hand, 6, -48)], w: 3.5 }, { pts: [a.hand, add(s, 62, -26)], w: 3 }] };
  },
  'machine-decline-press'(b, t) {   // 握把在胸口下緣，往斜下方推出去
    const j = seat(b, -6, true), s = j.shoulder, a = reach(b, s, mixP(add(s, 11, -13), go(s, (b.upper + b.fore) * .97, 112), t));
    return { ...j, ...a, limbs: [...j.limbs, { pts: [go(a.hand, 6, 22), go(a.hand, 6, 202)], w: 3.5 }, { pts: [a.hand, add(s, 20, 42)], w: 3 }] };
  },
  'machine-row'(b, t) {   // 胸口靠著前面的墊子坐著，握把從前面拉到身體兩側
    const j = seat(b, 3), s = j.shoulder, hand = mixP(add(s, (b.upper + b.fore) * .96, -9), add(s, 13, -12), t), px = s[0] + 9.5;
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), limbs: [{ pts: [[px, s[1] - 3], [px, s[1] - 26]], w: 6 }, { pts: [add(hand, 0, -6), add(hand, 0, 6)], w: 3.5 }, { pts: [hand, [s[0] + 74, 8]], w: 3 }], boxes: [...j.boxes, [px + 3, 0, px + 8, s[1] - 14]] };
  },
  'machine-high-row'(b, t) {   // 坐著、大腿卡在墊子下面，握把從頭上前面拉到胸口
    const j = seat(b, -4), s = j.shoulder, hand = mixP(go(s, (b.upper + b.fore) * .97, 38), add(s, 12, -5), t), k = j.knee;
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), limbs: [{ pts: [add(k, -14, 9), add(k, -2, 9)], w: 6 }, { pts: [add(hand, -4, -4), add(hand, 4, 4)], w: 3.5 }, { pts: [hand, add(s, 50, 66)], w: 3 }], boxes: [...j.boxes, [k[0] - 10, 0, k[0] - 6, k[1] + 6]] };
  },
  'machine-triceps-extension'(b, t) {   // 坐著、上臂放在前面的墊子上：手肘不動，前臂往前下方伸直
    const j = seat(b, 12), s = j.shoulder, a = arm(b, s, 104, mix(14, 108, t)), pad = d => go(go(s, d, 104), 6.5, 194);
    return { ...j, ...a, limbs: [{ pts: [pad(5), pad(b.upper + 7)], w: 7 }], boxes: [...j.boxes, [pad(18)[0] - 3, 0, pad(18)[0] + 4, pad(18)[1]]] };
  },
  'dip-machine'(b, t) {   // 坐著握住身體兩側的握把：手肘貼著身體，往下壓到手打直
    const j = seat(b, 4, true), s = j.shoulder, a = arm(b, s, mix(222, 184, t), mix(112, 172, t));
    return { ...j, ...a, limbs: [...j.limbs, { pts: [add(a.hand, -5, 0), add(a.hand, 5, 0)], w: 3.5 }, { pts: [a.hand, [-36, j.hip[1] + 10]], w: 3 }], boxes: [...j.boxes, [-40, 0, -34, j.hip[1] + 14]] };
  },
  'ab-crunch-machine'(b, t) {   // 坐著、腳勾在墊子下，手握頭兩邊的握把：上身往前捲
    const j = seat(b, -4, true), c = mix(0, 56, t), u = bend(b, j.hip, -4, c), elbow = go(u.shoulder, b.upper * .9, 96 + c), hand = go(elbow, b.fore * .9, -14 + c), an = go(j.knee, b.shank, 180 - 24 * t);
    return { ...j, ...u, ankle: an, foot: go(an, 11, 90 - 24 * t), elbow, hand, look: 14 * t, limbs: [...j.limbs, { pts: [add(an, 7.5, 5), add(an, 8.5, 5)], w: 8 }, { pts: [add(hand, -4, 3), add(hand, 4, -3)], w: 3.5 }] };
  },
  'lying-t-bar-row'(b, t) {   // 趴在斜墊上，把一頭固定在腳邊的長槓往胸口拉
    const j = prone(b, 56), a = arm(b, j.shoulder, mix(180, 236, t), mix(178, 150, t)), pivot = [-26, 5], d = dirOf(pivot, a.hand), at = go(a.hand, 9, d);
    return { ...j, ...a, limbs: [...j.limbs, { pts: [pivot, go(a.hand, 18, d)], w: 3 }, { pts: [go(at, 19, d + 90), go(at, 19, d - 90)], w: 4.5 }] };
  },
  'lying-bar-leg-press'(b, t) {   // 仰躺在史密斯機的槓下面，腳掌踩著槓：膝蓋從胸口往上蹬直
    const hip = [0, 9], shoulder = [-b.trunk, 9], L = b.thigh + b.shank, ankle = [6, 9 + mix(L * .56, L * .97, t)], bar = add(ankle, 5, 6);
    return { hip, shoulder, ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1), foot: add(ankle, 12, 3), elbow: add(shoulder, b.upper * .95, -3), hand: add(shoulder, b.upper + b.fore - 3, -4), limbs: [{ pts: Array.from({ length: 13 }, (_, i) => go(bar, 5.5, i * 30)), w: 11, cls: 'ps-ink' }], bars: [[[bar[0] + 15, 0], [bar[0] + 15, 9 + L + 34], 3]] };
  },
  'donkey-calf-raise'(b, t) {   // 彎腰、下背頂著墊子，前臂撐在前面：腳掌前半踩在踏階上踮腳
    const dy = mix(5, 15, t), j = shift(stand(b, 0, 178, 0), 0, dy), S = stand(b, 0, 178, 0).hip[1] + 7, hip = j.hip, dir = Math.acos(Math.max(-1, Math.min(1, (S - hip[1]) / b.trunk))) * 180 / Math.PI, shoulder = go(hip, b.trunk, dir), elbow = go(shoulder, b.upper, 176), hand = go(elbow, b.fore, 92);
    return { ankle: j.ankle, knee: j.knee, hip, shoulder, foot: [12, 9.5], elbow, hand, boxes: [[5, 0, 26, 9], [elbow[0] - 2, 0, hand[0] + 4, stand(b, 0, 178, 0).hip[1] + 7 - b.upper - 3]], limbs: [{ pts: [add(hip, -3, 9), add(hip, 13, 9)], w: 6 }] };
  },
  'reverse-calf-raise'(b, t) {   // 腳跟踩在踏階上、腳掌前半懸空：腳尖往上翹
    const j = shift(tall(b), 0, 7);
    return { ...j, foot: [12, 7 + mix(-4, 8, t)], boxes: [[-9, 0, 4, 6.5]], bars: [[[-17, 0], [-17, j.shoulder[1] + 34], 3]] };
  },
  'lever-deadlift'(b, t) {   // 站在機器兩根槓桿中間，蹲低握住下面的握把 → 站直
    const j = squatTo(b, 1 - t, 26, 92, 42), s = j.shoulder, L = b.upper + b.fore, hand = add(s, 0, -L * .985);
    return { ...j, hand, elbow: mixP(s, hand, b.upper / L), limbs: [{ pts: [add(hand, -5, 0), add(hand, 5, 0)], w: 3.5 }, { pts: [hand, [-78, 26]], w: 3 }], boxes: [[-84, 0, -77, 30]], balls: [[mix(hand[0], -78, .62), mix(hand[1], 26, .62), 10, '#3a2f2a']] };   // 槓桿上掛的重量
  },
  'lever-shrug'(b, t) {   // 站在機器兩根槓桿中間，握住上面的握把站直：肩膀往耳朵聳
    const j = tall(b), s = add(j.shoulder, 0, 3.3 * t), L = b.upper + b.fore, hand = add(s, 1, -L * .985);
    return { ...j, shoulder: s, hand, elbow: mixP(s, hand, b.upper / L), head: [0, -2.2 * t], limbs: [{ pts: [add(hand, -5, 0), add(hand, 5, 0)], w: 3.5 }, { pts: [hand, [-78, 44]], w: 3 }], boxes: [[-84, 0, -77, 48]] };
  },

  /* ---------- 第十三批：前臂 ---------- */
  'seated-wrist-curl'(b, t) {   // 坐著往前傾，前臂放在大腿上、手腕伸出膝蓋外：只動手腕，把重量往上捲
    const j0 = seat(b, 0), w = add(j0.knee, 6, 7), elbow = add(w, -(b.fore - 7), 0), lean = leanTo(b, j0.hip, elbow), j = seat(b, lean);
    return { ...j, elbow, hand: w, grip: go(w, 7, mix(150, 42, t)) };   // grip：手裡的東西在哪（手腕到這裡畫手掌），前臂不動
  },
  'bench-wrist-curl'(b, t) {   // 跪在平椅前面，前臂放在椅面上、手腕伸出椅子外：只動手腕
    const knee = [0, 3], ankle = [-b.shank, 3], hip = go(knee, b.thigh, 8), s = go(hip, b.trunk, 56), dy = s[1] - 47, elbow = [s[0] + Math.sqrt(Math.max(0, b.upper ** 2 - dy * dy)), 47], w = add(elbow, b.fore - 7, 0);
    return { ankle, knee, hip, shoulder: s, foot: [ankle[0] - 10, 1], elbow, hand: w, grip: go(w, 7, mix(150, 42, t)), boxes: [[elbow[0] - 8, 0, w[0] - 3, 44]] };
  },
  'behind-back-wrist-curl'(b, t) {   // 站直，槓握在屁股後面：只動手腕，把槓往後上方捲
    const j = tall(b), a = arm(b, j.shoulder, 193, 191), w = go(a.elbow, b.fore - 7, 191);
    return { ...j, elbow: a.elbow, hand: w, grip: go(w, 7, mix(185, 262, t)) };
  },
  'wrist-roller'(b, t) {   // 站直、兩手往前平舉握著捲棒：轉手腕把繩子捲起來，重物往上升
    const j = tall(b), a = arm(b, j.shoulder, 90, 90), h = a.hand, y = h[1] - mix(78, 26, t), at = [h[0], y - 7];
    return { ...j, ...a, ropes: [[h, [h[0], y]]], limbs: [{ pts: Array.from({ length: 13 }, (_, i) => go(at, 4, i * 30)), w: 8, cls: 'ps-ink' }] };
  },
  'plate-hold'(b, t) {   // 站直，兩手各捏著一片槓片垂在身體旁邊：手指放鬆讓槓片往下滑一點，再捏回來
    const j = tall(b), a = arm(b, j.shoulder, 180, 178);
    return { ...j, ...a, grip: add(a.hand, 0, -10.5 + mix(-5, 0, t)) };   // 槓片掛在手指下面
  },

  /* ---------- 第十四批：滾筒放鬆（身體在滾筒上前後慢慢滾） ---------- */
  'roll-hamstring'(b, t) { return rollSit(b, t, b.thigh * .55); },   // 坐著、手撐在後面、屁股離地，滾筒在大腿後面
  'roll-calf'(b, t) { return rollSit(b, t, b.thigh + b.shank * .5); },   // 同樣的坐法，滾筒在小腿下面
  'roll-quad'(b, t) {   // 趴著用前臂撐地，滾筒在大腿前面，腳離地
    const d = mix(-7, 7, t), elbow = [0, 3], s = [d, 3 + Math.sqrt(b.upper ** 2 - d * d)], hip = go(s, b.trunk, -90 - 9), knee = go(hip, b.thigh, -92), ankle = go(knee, b.shank, -84);
    return { shoulder: s, hip, knee, ankle, foot: add(ankle, -4, -10), elbow, hand: [b.fore, 3], look: -20, balls: [[-b.trunk - b.thigh * .68, ROLL, ROLL, GREY]] };
  },
  'roll-upper-back'(b, t) { return rollBack(b, t, .22); },   // 仰躺、腳踩地、屁股抬起來，雙手抱胸，滾筒在上背
  'roll-lower-back'(b, t) {   // 坐在地上往後靠在滾筒上（滾筒在下背），屁股稍微離地、腳踩地，雙手抱胸
    const d = mix(-5, 6, t), hip = [13 + d, 12.5], ankle = [13 + b.thigh * 1.15, 0], s = go(hip, b.trunk, -50), m = mixP(s, hip, .4);
    return { ankle, hip, knee: kneeOf(b, ankle, hip), shoulder: s, elbow: add(m, 12, 6), hand: add(s, 13, 0), balls: [[0, ROLL, ROLL, GREY]] };
  },
  'roll-glute'(b, t) {   // 坐在滾筒上、手撐在後面，一腳的腳踝跨在另一腳膝蓋上
    const d = mix(-6, 6, t), hip = [d, 2 * ROLL + 5], ankle = [b.thigh * .95, 0], knee = kneeOf(b, ankle, hip), s = go(hip, b.trunk, -18), hand = [-b.trunk * .62, 2], ankle2 = add(knee, 1, 7), knee2 = add(mixP(hip, ankle2, .55), 2, 9);   // 4 字腿：膝蓋朝著我們，從側面看大腿變短
    return { hip, ankle, knee, shoulder: s, hand, elbow: joint(s, hand, b.upper, b.fore, -1), knee2, ankle2, toe2: add(ankle2, 9, 5), balls: [[0, ROLL, ROLL, GREY]] };
  },
  'foot-roll'(b, t) {   // 坐在椅子上，腳底踩著小滾筒前後滾
    const j = seat(b, 0), knee = add(j.knee, 0, 12), hip = add(j.hip, 0, 12), a = mix(-9, 9, t), ankle = go(knee, b.shank, 180 - a), s = go(hip, b.trunk, 0);
    return { ...j, hip, knee, shoulder: s, ankle, foot: add(ankle, 12, -1), ...arm(b, s, 172, 110), boxes: [[-15, 0, b.thigh * .62, b.shank + 7]], balls: [[knee[0] + 5, 5, 5, GREY]], box: [[knee[0] + 34, 0]] };
  },
  'shin-roll'(b, t) {   // 坐在地上、膝蓋彎著腳踩地，手拿按摩棒在小腿前面上下滾
    const hip = [0, 9], ankle = [b.thigh * 1.02, 0], knee = kneeOf(b, ankle, hip), s = go(hip, b.trunk, 12), at = add(mixP(knee, ankle, mix(.2, .8, t)), 6, 3);
    return { hip, ankle, knee, shoulder: s, hand: at, elbow: joint(s, at, b.upper, b.fore, -1) };
  },

  /* ---------- 第十五批：腹部和下背 ---------- */
  'decline-reverse-crunch'(b, t) {   // 頭在高的那一頭躺在斜椅上、手抓著頭頂的椅子，腿從平舉收到胸口、屁股稍微捲起來
    const hip = [b.trunk * .94, 20 + 7 * t], shoulder = go(hip, b.trunk, -70 - 4 * t), knee = go(hip, b.thigh, mix(88, -30, t)), ankle = go(knee, b.shank, mix(90, 74, t)), hand = go(shoulder, 24, -66), pad = d => go(go([b.trunk * .94, 20], d, -70), 8.5, 200);
    return { shoulder, hip, knee, ankle, foot: go(ankle, 11, mix(4, -14, t)), hand, elbow: joint(shoulder, hand, b.upper, b.fore, 1), limbs: [{ pts: [pad(-10), pad(b.trunk + 30)], w: 8 }], boxes: [[pad(b.trunk + 20)[0] - 3, 0, pad(b.trunk + 20)[0] + 3, pad(b.trunk + 20)[1] - 3], [pad(-4)[0] - 3, 0, pad(-4)[0] + 3, pad(-4)[1] - 3]], box: [[hip[0], 20 + b.thigh + b.shank * .75]] };
  },
  'bottoms-up'(b, t) {   // 仰躺，腿伸直 → 兩腿朝天花板，再把屁股頂離地板
    const shoulder = [0, 6], k = ease(t, 0, .38), k2 = ease(t, .36, .72), u = ease(t, .7, 1), hip = go(shoulder, b.trunk, 90 - 16 * u), a = mix(86, -6, k), sd = mix(mix(87, 104, k), a + 1, k2), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, sd);   // 先收膝蓋到胸口、再把腿伸直朝上、最後抬屁股
    return { shoulder, hip, knee, ankle, foot: go(ankle, 11, sd - 84), ...floorArm(b) };
  },
  'heel-touch'(b, t) {   // 仰躺、膝蓋彎著腳踩地，手貼著地板：肩膀稍微離地，手往同一邊的腳跟伸
    const up = mix(0, 13, t), j = crunchBody(b, up), hand = [mix(j.ankle[0] - b.fore * 1.1, j.ankle[0] - 7, t), 4];
    return { ...j, hand, elbow: add(mixP(j.shoulder, hand, b.upper / (b.upper + b.fore)), 0, 2), look: 8 * t };
  },
  'cross-crunch': Object.assign((b, t) => {   // 仰躺、手放頭後面：肩膀捲起來，同時一邊的膝蓋抬過來碰另一邊的手肘
    const up = mix(0, 17, t), j = crunchBody(b, up), knee = go(j.hip, b.thigh, mix(dirOf(j.hip, j.knee), -14, t)), ankle = go(knee, b.shank, mix(dirOf(j.knee, j.ankle), 112, t)), s = j.shoulder;
    return { ...j, knee, ankle, foot: go(ankle, 11, mix(88, 30, t)), knee2: j.knee, ankle2: j.ankle, toe2: add(j.ankle, 11, 0), hand: add(go(s, 15, -89 + up), 0, -2), elbow: add(go(s, 6, -89 + up), 2 + 6 * t, 15) };
  }, { alt: true }),
  'russian-twist': Object.assign((b, t) => {   // 坐在地上、上身往後倒成 V 字、膝蓋彎著，兩手伸直在前面：上身帶著手轉到一邊、再轉到另一邊
    const hip = [0, 8], ankle = [b.thigh * 1.25, 0], s = go(hip, b.trunk, -38), k = 1 - .62 * t, L = (b.upper + b.fore) * .97;
    return { hip, ankle, knee: kneeOf(b, ankle, hip), shoulder: s, elbow: go(s, b.upper * k, 84), hand: go(s, L * k, 84), look: 30 * t };
  }, { alt: true }),
  'bench-hyperextension'(b, t) {   // 趴在平椅上、髖部在椅子邊緣、腳有人壓著：上身從垂向地板抬到跟身體一直線
    const y = 60, hip = [0, y], knee = [-b.thigh, y], ankle = [knee[0] - b.shank, y], d = mix(128, 88, t), s = go(hip, b.trunk, d);
    return { hip, knee, ankle, foot: [ankle[0] - 3, y - 11], shoulder: s, elbow: go(s, b.upper * .8, d + 60), hand: go(s, 9, d - 10), boxes: [[ankle[0] - 4, 0, -5, y - 8]] };
  },
  'flutter-kicks': Object.assign((b, t) => {   // 趴在平椅上、髖部在椅子邊緣、手抓著椅子前面：兩腿伸直懸空，一上一下交替
    const y = 52, hip = [0, y], s = [b.trunk, y], w = 13 * Math.sin(2 * Math.PI * t), leg = e => { const knee = go(hip, b.thigh, -90 + e); return [knee, go(knee, b.shank, -90 + e)]; }, [knee, ankle] = leg(4 + w), [knee2, ankle2] = leg(4 - w), hand = [s[0] - 1, y - 12];
    return { hip, shoulder: s, knee, ankle, foot: add(ankle, -3, -11), knee2, ankle2, toe2: add(ankle2, -3, -11), hand, elbow: add(s, 9, -14), boxes: [[-4, 0, s[0] - 4, y - 8]] };
  }, { loop: true }),

  /* ---------- 第十六批：雪橇和大力士 ---------- */
  'sled-push': Object.assign((b, t) => {   // 身體往前傾、兩手伸直撐著雪橇的握把，一步一步往前推
    const j = walkOn(b, t, { amp: 22, bend: 50, lean: 50, arm: 0, elbow: 0, back: 24 }), s = j.shoulder, hand = add(s, (b.upper + b.fore) * .96, -10), x = hand[0] + 3;
    return { ...j, hand, elbow: mixP(s, hand, .52), elbow2: null, hand2: null, boxes: [[x - 8, 0, x + 46, 7]], limbs: [{ pts: [[x, 7], [x, hand[1] + 8]], w: 4 }], balls: [[x + 24, 15, 8, '#3a2f2a']] };
  }, { loop: true }),
  'sled-drag': Object.assign((b, t) => {   // 腰上繫著帶子、背對雪橇，身體往前傾一步一步往前拖
    const j = walkOn(b, t, { amp: 22, bend: 40, lean: 26, arm: 16, elbow: 40 }), x = -92;
    return { ...j, ropes: [[add(j.hip, -6, 3), [x + 40, 8]]], boxes: [[x, 0, x + 44, 7]], balls: [[x + 20, 15, 8, '#3a2f2a']] };
  }, { loop: true }),
  'backward-drag': Object.assign((b, t) => {   // 面對雪橇、兩手拉著繩子，身體往後坐，小步倒退著走
    const j = walkOn(b, 1 - t, { amp: 15, bend: 26, lean: -18, arm: 0, elbow: 0 }), s = j.shoulder, hand = go(s, (b.upper + b.fore) * .97, 128), x = 158;
    return { ...j, hand, elbow: mixP(s, hand, .52), elbow2: null, hand2: null, ropes: [[hand, [x, 8]]], boxes: [[x - 2, 0, x + 42, 7]], balls: [[x + 20, 15, 8, '#3a2f2a']] };
  }, { loop: true }),
  'rickshaw-carry': Object.assign((b, t) => {   // 站在架子中間、兩手握著兩邊的握把把架子提起來，一步一步往前走
    const j = walkOn(b, t, { amp: 18, bend: 28, lean: 4, arm: 0, elbow: 0 }), s = j.shoulder, hand = add(s, 2, -(b.upper + b.fore) * .97);
    return { ...j, hand, elbow: mixP(s, hand, .52), elbow2: null, hand2: null, limbs: [{ pts: [[hand[0] - 70, 14], add(hand, 14, 3)], w: 3.5 }, { pts: [[hand[0] - 60, 30], [hand[0] - 36, 30]], w: 12 }], balls: [[hand[0] - 70, 12, 12, '#3a2f2a']] };   // 後面的輪子著地，架子斜上來到手，重量放在架子上
  }, { loop: true }),
  'yoke-walk': Object.assign((b, t) => {   // 橫桿扛在肩膀後面、兩邊的柱子吊著重量，挺直小步快走
    const j = walkOn(b, t, { amp: 14, bend: 22, lean: 3, arm: 0, elbow: 0 }), s = j.shoulder, x = s[0] - 17, y = 13;
    return { ...j, bars: [[[x, s[1] + 5], [x, y], 4], [[x, s[1] + 5], [s[0] - 2, s[1] + 5], 4]], limbs: [{ pts: [[x - 22, y], [x + 8, y]], w: 5 }, { pts: [[x - 20, y + 9], [x - 4, y + 9]], w: 10 }], hand: add(s, -13, -16), elbow: add(s, -3, -b.upper * .8) };   // 柱子在身體後面一點、底座離地，手扶著柱子
  }, { loop: true }),
  'atlas-stone'(b, t) {   // 彎腰抱住兩腳中間的大石球 → 抱到大腿上 → 站起來放上前面的台子
    const k = ease(t, 0, .75), j = squatTo(b, 1 - k, 30, 84, 62), s = j.shoulder, plat = [64, b.shank + b.thigh * .95], hold = add(j.hip, 19, 20), at = t < .75 ? mixP([17, 17], hold, k) : mixP(hold, [plat[0] + 12, plat[1] + 17], ease(t, .75, 1)), hand = add(at, 9, -8),   // 手臂環抱著石球、貼在肚子前面
       L = (b.upper + b.fore) * .97, d = Math.hypot(hand[0] - s[0], hand[1] - s[1]), h = d > L ? mixP(s, hand, L / d) : hand;
    return { ...j, hand: h, elbow: joint(s, h, b.upper, b.fore, -1), balls: [[at[0], at[1], 17, '#8b8f94']], boxes: [[plat[0] - 6, 0, plat[0] + 30, plat[1]]] };
  },
  'tire-flip'(b, t) {   // 蹲低、手扣住輪胎下緣、胸口頂著輪胎 → 腿和髖一起伸直把輪胎掀起來推倒
    const th = mix(0, 82, t) * Math.PI / 180, W = 100, piv = [112, 2], at = W * mix(1, .88, t), near = [piv[0] - at * Math.cos(th) - 6 * Math.sin(th), piv[1] + at * Math.sin(th) + (t < .2 ? 0 : 0)], q = shift(stand(b, mix(38, 18, t), mix(62, 152, t), mix(62, 36, t)), 44 * ease(t, .25, 1), 0), s = q.shoulder,   // 輪胎掀起來以後人跟上去、改成往前推
       L = (b.upper + b.fore) * .97, d = Math.hypot(near[0] - s[0], near[1] - s[1]), h = d > L ? mixP(s, near, L / d) : near, n = [Math.sin(th) * 12, Math.cos(th) * 12], far = [piv[0] - W * Math.cos(th), piv[1] + W * Math.sin(th)];
    return { ...q, hand: h, elbow: joint(s, h, b.upper, b.fore, -1), bars: [[add(far, n[0], n[1]), add(piv, n[0], n[1]), 24]] };
  },
  'sled-row'(b, t) {   // 面對雪橇、膝蓋微彎、兩手各握一個握把：把握把拉到身體兩側，雪橇被拉過來
    const j = stand(b, 12, 150, 4), s = j.shoulder, hand = mixP(add(s, (b.upper + b.fore) * .9, -34), add(s, 8, -30), t), x = 170 - 22 * t;
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), ropes: [[hand, [x, 8]]], boxes: [[x - 2, 0, x + 42, 7]], balls: [[x + 20, 15, 8, '#3a2f2a']] };
  },
  crucifix(b, t) { return frontPose(b, { arms: [[mix(8, 90, t), 0], [mix(8, 90, t), 0]], dumb: [0, 1] }); },   // 兩手各拿重物往兩邊平舉，撐住不動

  /* ---------- 第十七批：槓鈴（長槓划船、地雷管、頸上臥推、上斜的舉、拉、赤字硬舉、澤奇深蹲） ---------- */
  'long-bar-row'(b, t) {   // 槓的一頭固定在身後的地上，跨在槓上彎腰，把有槓片的那一頭拉向肚子
    const j = stand(b, 10, 138, 66), s = j.shoulder, L = (b.upper + b.fore) * .97, hand = mixP(add(s, 2, -L), add(mixP(s, j.hip, .5), 4, -13), t), piv = [-150, 3], d = dirOf(piv, hand), at = go(hand, 9, d);
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), bars: [[piv, go(hand, 14, d), 3]], limbs: [{ pts: [go(at, 17, d + 90), go(at, 17, d - 90)], w: 5 }], box: [[-154, 0]] };
  },
  'landmine-jammer'(b, t) {   // 槓的一頭固定在前面的地上，另一頭握在肩膀前面：微蹲 → 腿和手一起把槓往前上方推出去，手推直
    const pose = k => stand(b, mix(16, 3, k), mix(140, 176, k), mix(14, 24, k)), q = pose(t), s = q.shoulder, piv = [175, 3], h0 = add(pose(0).shoulder, 12, -3), v = [h0[0] - piv[0], h0[1] - piv[1]], L = (b.upper + b.fore) * .97;
    const at = f => [piv[0] + v[0] * Math.cos(f) - v[1] * Math.sin(f), piv[1] + v[0] * Math.sin(f) + v[1] * Math.cos(f)], s1 = pose(1).shoulder;
    let f1 = 0; while (f1 > -1 && Math.hypot(at(f1)[0] - s1[0], at(f1)[1] - s1[1]) < L) f1 -= .005;
    const hand = at(f1 * ease(t, .15, 1)), d = Math.hypot(hand[0] - s[0], hand[1] - s[1]), h = d > L ? mixP(s, hand, L / d) : hand, c = mixP(hand, piv, .1), a = dirOf(hand, piv);
    return { ...q, hand: h, elbow: joint(s, h, b.upper, b.fore, -1), bars: [[piv, hand, 3]], limbs: [{ pts: [go(c, 17, a + 90), go(c, 17, a - 90)], w: 5 }] };
  },
  'neck-press'(b, t) {   // 躺在平椅上，槓在脖子正上方：放到快碰到脖子，再推直
    const j = lie(b), s = j.shoulder, hand = [s[0] + 3, mix(s[1] + 16, s[1] + (b.upper + b.fore) * .96, t)];
    return { ...j, hand, elbow: [s[0] + mix(7, 1.5, t), mix(s[1] - 6, s[1] + b.upper * .96, t)] };
  },
  'incline-shoulder-raise'(b, t) {   // 靠在斜椅上，手打直把槓舉在正上方：手不彎，只把肩膀往上頂
    const j = recline(b, 42), s = add(j.shoulder, 1.5 * t, 3 * t), L = b.upper + b.fore;
    return { ...j, shoulder: s, elbow: add(s, 1, b.upper), hand: add(s, 2, L * .99) };
  },
  'prone-incline-raise'(b, t) {   // 趴在斜椅上，手打直垂著拿槓：手不彎，往前舉到跟身體一直線
    const j = prone(b, 48), a = arm(b, j.shoulder, mix(180, 62, t), mix(180, 60, t)); return { ...j, ...a };
  },
  'incline-front-raise'(b, t) {   // 靠在斜椅上，手打直：從大腿旁邊往前舉到比肩膀高一點
    const j = recline(b, 48), a = arm(b, j.shoulder, mix(122, 52, t), mix(114, 50, t)); return { ...j, ...a };
  },
  'decline-pullover'(b, t) {   // 躺在下斜椅上、腳勾住：槓從頭後面，手幾乎打直拉到胸口正上方
    const j = decline(b), a = arm(b, j.shoulder, mix(-104, 0, t), mix(-112, 2, t)); return { ...j, ...a, balls: [[j.ankle[0] + 5, j.ankle[1] + 3, 4, ROLL]], box: [[j.foot[0] + 12, 0]] };
  },
  'raise-pullover'(b, t) {   // 躺在平椅上，槓放在大腿上：手幾乎打直，往上舉、越過頭頂放到頭後面
    const j = lie(b), a = arm(b, j.shoulder, mix(97, -98, t), mix(100, -106, t)); return { ...j, ...a };
  },
  'clean-pull'(b, t) {   // 從地上把槓拉起來：腿和髖用力伸直、踮腳、聳肩，手不彎
    const k = ease(t, 0, .78), up = ease(t, .7, 1), j = shift(squatTo(b, 1 - k, 26, 88, 55), 0, 6 * up), s = add(j.shoulder, 0, 3 * up), L = (b.upper + b.fore) * .985, hand = [s[0] + (7 - s[0]) * .5, s[1] - L];
    return { ...j, shoulder: s, foot: [b.foot * .72, 0], hand, elbow: mixP(s, hand, b.upper / (b.upper + b.fore)) };
  },
  'deficit-deadlift'(b, t) {   // 站在墊高的板子上做硬舉：槓片還是在地上，所以要蹲得更低
    const j = shift(squatTo(b, 1 - t, 31, 86, 68), 0, 13), s = j.shoulder, L = (b.upper + b.fore) * .985, hand = [s[0] + (7 - s[0]) * .5, s[1] - L];
    return { ...j, foot: [j.ankle[0] + b.foot * .72, 13], hand, elbow: mixP(s, hand, b.upper / (b.upper + b.fore)), boxes: [[j.ankle[0] - 34, 0, j.ankle[0] + b.foot * .72 + 3, 12.5]] };
  },
  'zercher-squat'(b, t) {   // 槓夾在兩邊手肘彎裡、抱在肚子前面，蹲下再站起來
    const j = squatTo(b, t, 28, 74, 34), s = j.shoulder, elbow = go(s, b.upper, 168 - 10 * t), hand = go(elbow, b.fore, 30);
    return { ...j, elbow, hand, grip: add(elbow, 3, 1) };
  },

  /* ---------- 第十八批：滑輪繩索 ---------- */
  'cable-chest-press'(b, t) {   // 坐著、滑輪在身後跟胸口一樣高：握把從胸口兩旁往前推直
    const j = seat(b, 0, true), s = j.shoulder, hand = mixP(add(s, 9, -7), add(s, (b.upper + b.fore) * .96, -2), t);
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), pulley: [-46, s[1] - 4], boxes: [...j.boxes, [-50, 0, -46, s[1] + 12]] };
  },
  'incline-cable-press'(b, t) {   // 靠在斜椅上、滑輪在身後低的地方：握把從胸口兩旁往前上方推直
    const j = recline(b, 35), s = j.shoulder, hand = mixP(add(s, 10, -2), go(s, (b.upper + b.fore) * .96, 40), t);
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), pulley: [-62, 8] };
  },
  'standing-cable-press'(b, t) {   // 背對兩邊跟胸口一樣高的滑輪、前後腳站：握把從胸口兩旁往前推直
    const j = stand(b, 4, 172, 8), s = j.shoulder, hand = mixP(add(s, 9, -8), add(s, (b.upper + b.fore) * .96, -3), t), ankle2 = [j.ankle[0] - 34, 0];
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), ankle2, knee2: knee2Of(b, j.hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], pulley: [-78, s[1] - 2], boxes: [[-82, 0, -78, s[1] + 14]] };
  },
  'cable-shoulder-press'(b, t) {   // 站在兩個低滑輪中間，握把在肩膀旁邊 → 往頭上推直
    const j = tall(b), s = j.shoulder, a = arm(b, s, mix(150, 6, t), mix(8, 2, t));
    return { ...j, ...a, pulley: [j.ankle[0] - 4, 3] };
  },
  'seated-cable-press'(b, t) {   // 坐著、滑輪在身後低的地方，握把在肩膀旁邊 → 往頭上推直
    const j = seat(b, 0, true), s = j.shoulder, a = arm(b, s, mix(150, 6, t), mix(8, 2, t));
    return { ...j, ...a, pulley: [-30, 6] };
  },
  'cable-deadlift'(b, t) {   // 站在兩個低滑輪中間，蹲下去抓握把，再站直
    const j = squatTo(b, 1 - t, 24, 84, 50), s = j.shoulder, hand = [s[0] + (2 - s[0]) * .5, s[1] - (b.upper + b.fore) * .985];
    return { ...j, hand, elbow: mixP(s, hand, b.upper / (b.upper + b.fore)), pulley: [j.ankle[0] + 4, 3] };
  },
  'cable-incline-pushdown'(b, t) {   // 靠在斜椅上、高滑輪在身後：手打直，把橫桿從頭上方壓到大腿
    const j = recline(b, 45), s = j.shoulder, a = arm(b, s, mix(112, -14, t), mix(106, -10, t));
    return { ...j, ...a, pulley: [-86, s[1] + 74] };
  },
  'cable-incline-triceps-extension'(b, t) {   // 靠在斜椅上、高滑輪在身後：上臂不動，前臂從頭後面伸直到頭頂前上方
    const j = recline(b, 50), s = j.shoulder, a = arm(b, s, -14, mix(-128, -10, t));
    return { ...j, ...a, pulley: [-100, s[1] + 84] };
  },
  'cable-lying-triceps-extension'(b, t) {   // 躺在平椅上、低滑輪在頭那一邊：上臂不動，前臂從頭旁邊伸直到正上方
    const j = lie(b), s = j.shoulder, a = arm(b, s, -10, mix(-118, -6, t));
    return { ...j, ...a, pulley: [-78, 8] };
  },
  'kneeling-cable-triceps-extension'(b, t) {   // 背對高滑輪跪著，頭和上臂靠在橫放的椅子上：只動前臂，往前伸直
    const knee = [0, 5], ankle = [-b.shank, 5], hip = go(knee, b.thigh, 8), shoulder = go(hip, b.trunk, 74), elbow = go(shoulder, b.upper, 104), hand = go(elbow, b.fore, mix(-42, 98, t));
    return { knee, ankle, hip, shoulder, elbow, hand, foot: [ankle[0] - 10, 3], pulley: [-58, shoulder[1] + 96], boxes: [[elbow[0] - 14, 0, elbow[0] + 16, elbow[1] - 4]], look: -8 };
  },
  'cable-row-to-neck'(b, t) {   // 坐在划船機上、背打直：繩子從手伸直拉到脖子前面，手肘抬到跟肩膀一樣高、往兩邊張開
    const j = POSES['seated-row'](b), s = j.shoulder, L = (b.upper + b.fore) * .96, far = go(s, L, 100), hand = mixP(far, add(s, 9, 2), t);
    return { ...j, hand, elbow: mixP(mixP(s, far, b.upper / (b.upper + b.fore)), add(s, 3, -1), t) };
  },
  'shotgun-row'(b, t) {   // 前後腳站開、面對低滑輪，單手：手伸直、肩膀往前送 → 手肘往後拉到腰旁邊
    const j = stand(b, 16, 150, 22), s = j.shoulder, P = [118, 10], ankle2 = [j.ankle[0] - 52, 0], hand = mixP(go(s, (b.upper + b.fore) * .97, dirOf(s, P)), add(j.hip, 6, 14), t);
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), ankle2, knee2: knee2Of(b, j.hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], pulley: P };
  },
  'pulldown-behind-neck'(b, t) {   // 坐在下拉機上、上身稍微往前：寬握橫桿從頭上拉到脖子後面
    const j = seat(b, 8), s = j.shoulder, top = add(s, -3, (b.upper + b.fore) * .95), hand = mixP(top, add(s, -7, 9), t);
    return { ...j, hand, elbow: mixP(mixP(s, top, .5), add(s, -5, -15), t), pulley: [s[0] - 4, s[1] + 92], look: 12 * t, boxes: [...j.boxes, [b.thigh * .42, b.shank + 7, b.thigh * .8, b.shank + 12], [b.thigh * .58, 0, b.thigh * .64, b.shank + 7]] };
  },
  'cable-reverse-crunch'(b, t) {   // 仰躺、腳朝著低滑輪，繩子扣在腳踝：膝蓋往胸口收、屁股捲離地板
    const j = LIB_MOVES['reverse-crunch'](b, t), P = [LIB_MOVES['reverse-crunch'](b, 0).ankle[0] + 46, 8];
    return { ...j, ropes: [[j.ankle, P]], balls: [[P[0], P[1], 5, '#7a4324']], box: [add(P, 6, 0), add(j.ankle, 0, 16)] };
  },
  'cable-fly-flat'(b, t) {   // 躺在平椅上、兩邊是低滑輪：手微彎往兩邊張開，再合到胸口正上方
    const j = lie(b), a = flyArm(b, j.shoulder, 1 - t, 0);
    return { ...j, ...a, pulley: [j.shoulder[0] - 34, 5] };
  },
  'cable-fly-incline'(b, t) {   // 靠在斜椅上、兩邊是低滑輪：手微彎往兩邊張開，再合到胸口正上方
    const j = recline(b, 50), a = flyArm(b, j.shoulder, 1 - t, 0);
    return { ...j, ...a, pulley: [j.shoulder[0] - 30, 5] };
  },
  'lying-high-cable-curl'(b, t) {   // 躺在高滑輪下面的平椅上，手往上伸直握橫桿：上臂不動，把橫桿彎舉到額頭
    const j = lie(b), s = j.shoulder, a = arm(b, s, 2, mix(0, -148, t));
    return { ...j, ...a, pulley: [s[0] - 6, s[1] + 118] };
  },

  /* ---------- 第十九批：啞鈴和壺鈴 ---------- */
  'lying-rear-delt-raise'(b, t) {   // 趴在平椅上，手垂向地板 → 手微彎往兩邊張開到跟肩膀一樣高
    const y = 70, hip = [0, y], shoulder = [b.trunk, y], knee = [-b.thigh, y], ankle = [knee[0] - b.shank, y];
    return { hip, shoulder, knee, ankle, foot: [ankle[0] - 3, y - 11], ...flyArm(b, add(shoulder, -9, 0), t, 180), boxes: [[ankle[0] + 6, 0, b.trunk - 6, y - 8]] };
  },
  'prone-shrug'(b, t) {   // 趴在斜椅上，手打直垂著：手不彎，只把肩胛骨往中間夾，啞鈴上來幾公分
    const j = prone(b, 48), s = add(j.shoulder, -1.2 * t, 3.2 * t), L = b.upper + b.fore;
    return { ...j, shoulder: s, elbow: add(s, 0, -b.upper), hand: add(s, 0, -L * .99) };
  },
  'head-on-bench-rear-raise'(b, t) {   // 站著往前彎、額頭靠在斜椅的頂端，手垂著 → 往兩邊張開到跟肩膀一樣高
    const j = stand(b, 8, 158, 66), s = j.shoulder, f = go(s, 27, 72);
    return { ...j, ...flyArm(b, go(s, 9, dirOf(s, j.hip)), t, 180), look: -22, limbs: [{ pts: [add(f, 5, 3), add(f, 20, -26)], w: 7 }], boxes: [[f[0] + 14, 0, f[0] + 19, f[1] - 18]], box: [[f[0] + 28, 0]] };
  },
  'tate-press'(b, t) {   // 躺在平椅上，啞鈴舉在胸口上方、手肘朝外：上臂不動，把啞鈴往內放到胸口再推回去
    const j = lie(b), s = j.shoulder, L = b.upper + b.fore, top = add(s, 3, L * .95), hand = mixP(top, add(s, 8, 14), t);
    return { ...j, hand, elbow: mixP(mixP(s, top, .5), add(s, 1, 12), t) };
  },
  'flat-fly'(b, t) {   // 躺在平椅上，啞鈴舉在胸口上方 → 手微彎往旁邊張開到跟胸口一樣高，再合回來
    const j = lie(b); return { ...j, ...flyArm(b, add(j.shoulder, 9, 0), t, 0) };
  },
  'around-the-worlds'(b, t) {   // 躺在平椅上，手心朝上、啞鈴在大腿旁邊：手微彎貼著水平面往外畫半圓到頭頂上方
    const j = lie(b), s = j.shoulder, L = (b.upper + b.fore) * .93, hand = [s[0] + L * Math.cos(Math.PI * t) + 11 * Math.sin(Math.PI * t), s[1] + 1 + 3 * Math.sin(Math.PI * t)];
    return { ...j, hand, elbow: mixP(s, hand, .5) };
  },
  'calf-raise-on-dumbbell'(b, t) {   // 扶著柱子、腳掌前半踩在啞鈴的握把上：腳跟沉下去，再踮到最高
    const dy = mix(9, 19, t), j = shift(tall(b), 0, dy), s = j.shoulder, hand = [30, s[1] - 18];
    return { ...j, foot: [12, 14], hand, elbow: joint(s, hand, b.upper, b.fore, -1), balls: [[14, 7, 7, '#3a2a20']], boxes: [[30, 0, 34, s[1] + 6]] };
  },
  'standing-preacher-curl'(b, t) {   // 站在斜椅背後，上臂靠在椅背上：只動前臂，把啞鈴彎舉到肩膀
    const j = stand(b, 0, 178, 14), s = j.shoulder, a = arm(b, s, 132, mix(128, 14, t)), pad = d => go(go(s, d, 132), 6.5, 222);
    return { ...j, ...a, limbs: [{ pts: [pad(2), pad(b.upper + 14)], w: 7 }], boxes: [[pad(24)[0] - 3, 0, pad(24)[0] + 4, pad(24)[1]]] };
  },
  'cross-bench-press'(b, t) {   // 只有肩膀靠在椅子上、屁股懸空放低、腳踩地：兩手夾著一個啞鈴，從胸口推到正上方
    const shoulder = [0, 46], hip = go(shoulder, b.trunk, 104), ankle = [hip[0] + b.thigh * .75, 0], L = b.upper + b.fore, hand = [mix(13, 6, t), mix(shoulder[1] + 13, shoulder[1] + L * .96, t)];
    return { shoulder, hip, ankle, knee: knee2Of(b, hip, ankle), hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), boxes: [[-16, 0, 12, 38]] };
  },
  'floor-seated-press'(b, t) {   // 坐在地上、腿往前伸直張開：壺鈴從肩膀推到頭頂正上方
    const hip = [0, 8], knee = [b.thigh, 8], ankle = [b.thigh + b.shank, 6], shoulder = go(hip, b.trunk, 0), a = arm(b, shoulder, mix(150, 6, t), mix(8, 2, t));
    return { hip, knee, ankle, foot: add(ankle, 2, 11), shoulder, ...a };
  },

  /* ---------- 第二十批：徒手、單槓、懸吊帶 ---------- */
  'body-up'(b, t) {   // 手肘撐地的棒式 → 手掌壓在原地，把手肘抬離地板、手推直，再放回手肘
    const L = (b.upper + b.fore) * .985, X = bodyLine(b, b.upper + 2).shoulder[0] + b.fore; let h = b.upper + 2 + 14;
    for (let i = 0; i < 4; i++) { const dx = X - bodyLine(b, h).shoulder[0]; h = Math.sqrt(Math.max(1, L * L - dx * dx)) + 2; }
    const q = bodyLine(b, mix(b.upper + 2, h, t)), hand = [X, 2];
    return { ...q, hand, elbow: lowOf(b, q.shoulder, hand), toes: true };
  },
  'body-tricep-press'(b, t) {   // 手握胸口高的橫槓、腳往後站，身體一直線靠著槓：彎手肘讓頭鑽到槓下面，再把手伸直
    const len = b.shank + b.thigh + b.trunk, at = a => ({ ankle: [0, 4], knee: go([0, 4], b.shank, a), hip: go([0, 4], b.shank + b.thigh, a), shoulder: go([0, 4], len, a) }), bar = go(at(34).shoulder, (b.upper + b.fore) * .985, 92), q = at(mix(34, 45, t));
    return { ...q, hand: bar, elbow: joint(q.shoulder, bar, b.upper, b.fore, -1), foot: [9, 0], bars: [[add(bar, -.5, 0), add(bar, .5, 0), 6]], ropes: [[add(bar, 0, -4), [bar[0], 0]]], box: [[bar[0] + 30, 0]] };
  },
  'dumbbell-push-up'(b, t) {   // 兩手疊在一個直立的啞鈴上做伏地挺身，手肘貼著身體
    const H = 30, q = pushAt(b, t, H);
    return { ...q, boxes: [[q.hand[0] - 7, 0, q.hand[0] + 7, 5], [q.hand[0] - 3, 5, q.hand[0] + 3, H - 6], [q.hand[0] - 7, H - 6, q.hand[0] + 7, H - 1]] };
  },
  'triceps-dip'(b, t) {   // 雙槓撐體、上身保持直立：手肘往後彎到上臂跟地面平行，再撐直
    const Y = b.trunk + b.thigh + 16, hand = [0, Y], L = b.upper + b.fore, low = go(go(hand, b.fore, -30), b.upper, 75), shoulder = mixP([-1, Y + L * .99], low, t), hip = go(shoulder, b.trunk, 178), knee = go(hip, b.thigh, 176), ankle = go(knee, b.shank, -110), e1 = joint(shoulder, hand, b.upper, b.fore, 1), e2 = joint(shoulder, hand, b.upper, b.fore, -1);
    return { hand, shoulder, hip, knee, ankle, elbow: e1[0] < e2[0] ? e1 : e2, foot: go(ankle, 10, -160), limbs: [{ pts: [[-25, Y - 2.5], [32, Y - 2.5]], w: 3 }], ropes: [[[-22, Y - 2.5], [-22, 0]], [[29, Y - 2.5], [29, 0]]], box: [[-b.shank - 14, 0]] };
  },
  'scapular-pull-up'(b, t) {   // 吊在單槓上，手不彎：只把肩胛骨往下壓，身體上來幾公分
    const q = hang(b, 5.5 * t); return { ...q, elbow: mixP(q.hand, q.shoulder, b.fore / (b.upper + b.fore)) };
  },
  'wind-sprints': Object.assign((b, t) => {   // 吊在單槓上，兩腿輪流把膝蓋抬到最高
    const q = hang(b, 0), a = mix(178, 62, t), knee = go(q.hip, b.thigh, a), ankle = go(knee, b.shank, mix(180, 172, t)), knee2 = go(q.hip, b.thigh, 178), ankle2 = go(knee2, b.shank, 180);
    return { ...q, elbow: mixP(q.hand, q.shoulder, b.fore / (b.upper + b.fore)), knee, ankle, foot: go(ankle, 11, 84), knee2, ankle2, toe2: go(ankle2, 11, 138) };
  }, { alt: true }),
  'gorilla-chin-crunch'(b, t) {   // 反手吊在單槓上、小腿往後勾：一邊把身體拉上去，一邊把膝蓋收到胸口
    const q = hang(b, 0), L = b.upper + b.fore, shoulder = mixP(q.shoulder, [-12, q.hand[1] - 22], t), hip = go(shoulder, b.trunk, mix(180, 174, t)), knee = go(hip, b.thigh, mix(176, 66, t)), ankle = go(knee, b.shank, mix(262, 176, t));
    return { ...q, shoulder, hip, knee, ankle, foot: go(ankle, 11, mix(190, 84, t)), elbow: lowOf(b, shoulder, q.hand) };
  },
  'weighted-pull-up'(b, t) {   // 腰上掛著槓片吊在單槓上，把身體拉到下巴過槓
    const q = hang(b, 0), shoulder = mixP(q.shoulder, [-12, q.hand[1] - 22], t), hip = go(shoulder, b.trunk, 180), knee = go(hip, b.thigh, 176), ankle = go(knee, b.shank, 214);
    return { ...q, shoulder, hip, knee, ankle, foot: go(ankle, 11, 150), elbow: lowOf(b, shoulder, q.hand), ropes: [[add(hip, 6, 2), add(hip, 15, -12)]], balls: [[hip[0] + 16, hip[1] - 23, 11, '#8a84b8']] };
  },
  'step-up-knee-raise'(b, t) {   // 一腳踩上箱子站直，另一腳順勢把膝蓋抬到腰的高度
    const e = POSES['step-up'](b), t1 = ease(t, 0, .6), t2 = ease(t, .6, 1), hip = mixP([-22, (b.thigh + b.shank) * .98], e.hip, t1), shoulder = go(hip, b.trunk, 16 * (1 - t1) + 8 * Math.sin(Math.PI * t1)), low = [-34, 0];
    const a2 = add(mixP(low, e.ankle2, t1), 0, 17 * Math.sin(Math.PI * t1)), k2 = t1 < 1 ? knee2Of(b, hip, a2) : go(hip, b.thigh, mix(165, 84, t2)), an2 = t1 < 1 ? a2 : go(k2, b.shank, mix(195, 178, t2));
    return { ...e, marks: [], hip, shoulder, knee: kneeOf(b, e.ankle, hip), ankle2: an2, knee2: k2, toe2: add(an2, mix(14, 10, t1), mix(0, -4, t1)), ...arm(b, shoulder, 176, 168) };
  },
  'suspended-row'(b, t) {   // 抓著吊帶、身體打直往後倒，腳跟著地：把胸口拉向手，手肘往後
    const len = b.shank + b.thigh + b.trunk, A = [66, len + 62], at = a => ({ ankle: [0, 4], knee: go([0, 4], b.shank, a), hip: go([0, 4], b.shank + b.thigh, a), shoulder: go([0, 4], len, a) }), q = at(mix(-40, -22, t)), s = q.shoulder, hand = mixP(go(s, (b.upper + b.fore) * .97, dirOf(s, A)), add(s, 12, -9), t);
    return { ...q, hand, elbow: joint(s, hand, b.upper, b.fore, -1), foot: [8, 9], ropes: [[hand, A]], box: [add(A, 0, 8)] };
  },
  'suspended-push-up'(b, t) {   // 兩手抓著離地很近的吊帶握把做伏地挺身
    const H = 14, q = pushAt(b, t, H);
    return { ...q, ropes: [[q.hand, [q.hand[0] - 6, 190]]], box: [[q.hand[0], 198]] };
  },
  'suspended-pull-in'(b, t) {   // 伏地挺身的姿勢、兩腳套在吊帶裡 → 膝蓋往胸口收，再伸直
    const hand = [0, 2], shoulder = [0, 2 + (b.upper + b.fore) * .992], hip = [shoulder[0] - b.trunk * Math.cos(.12 * t), shoulder[1] - 6 + 15 * t], L = b.thigh + b.shank, ankle = [mix(hip[0] - L * .98, hip[0] - 34, t), mix(30, 36, t)], k1 = joint(hip, ankle, b.thigh, b.shank, 1), k2 = joint(hip, ankle, b.thigh, b.shank, -1), A = [hip[0] - L * .7, 190];
    return { hand, shoulder, hip, ankle, knee: k1[1] < k2[1] ? k1 : k2, elbow: mixP(shoulder, hand, b.upper / (b.upper + b.fore)), foot: add(ankle, -10, -3), ropes: [[ankle, A]], box: [add(A, 0, 8), [hip[0] - L - 18, 0]] };
  },
  'suspended-fallout'(b, t) {   // 抓著吊帶、身體斜斜撐著：手打直慢慢往頭頂的方向伸出去，身體跟著往前倒，再拉回來
    const len = b.shank + b.thigh + b.trunk, a = mix(38, 58, t), ankle = [0, 7], knee = go(ankle, b.shank, a), hip = go(ankle, b.shank + b.thigh, a), shoulder = go(ankle, len, a), d = mix(150, 64, t), L = b.upper + b.fore, hand = go(shoulder, L * .985, d), h0 = go(go(ankle, len, 38), L * .985, 150), h1 = go(go(ankle, len, 58), L * .985, 64), A = [((h1[0] ** 2 - h0[0] ** 2) + (215 - h1[1]) ** 2 - (215 - h0[1]) ** 2) / (2 * (h1[0] - h0[0])), 215];
    return { ankle, knee, hip, shoulder, hand, elbow: go(shoulder, b.upper, d), toes: true, ropes: [[hand, A]], box: [add(A, 0, 8)] };
  },
  'svend-press'(b, t) {   // 站著，兩手掌把槓片夾在胸口前面 → 往前推直，再收回來
    const j = tall(b), s = j.shoulder, hand = mixP(add(s, 13, -7), add(s, (b.upper + b.fore) * .96, -5), t);
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1) };
  },

  /* ---------- 第二十一批：增強式和舉重 ---------- */
  'hurdle-hop': Object.assign((b, t) => {   // 兩腳一起跳過一排小欄架：蹲、擺手 → 往前跳過去 → 落地再跳下一個
    const j = LIB_MOVES['long-jump'](b, t), x = -96 * ease(t, .74, 1), bar = q => [{ pts: [[q - 5, 0], [q, 17], [q + 5, 0]], w: 2.4 }, { pts: [[q - 3, 17], [q + 3, 17]], w: 3 }];
    return { ...j, limbs: [...bar(48 + x), ...bar(144 + x)], box: [[-60, 0], [150, 0]] };
  }, { loop: true }),
  'depth-jump': Object.assign((b, t0) => {   // 站在箱子上 → 往前落到地上、膝蓋彎著接住 → 馬上彈起來跳上前面的箱子
    const t = t0 < .5 ? t0 / .5 : (1 - t0) / .5, H1 = 30, H2 = 42, X1 = 62, X2 = 128, d = ease(t, .04, .36), g = ease(t, .5, .9), airA = airOf(t, .04, .36), airB = airOf(t, .5, .9), down = .3 * airA + ease(t, .3, .44) - ease(t, .44, .58) + .75 * airB + .6 * (ease(t, .84, .92) - ease(t, .92, 1)), x = X1 * d + (X2 - X1) * g, y = H1 * (1 - d) + 6 * airA + H2 * g + 22 * airB, j = shift(squatTo(b, Math.min(1, down), 26, 96, 30), x, y), a = 170 + 30 * ease(t, .28, .46) - 90 * ease(t, .46, .84) + 60 * ease(t, .8, 1);
    return { ...j, foot: [j.ankle[0] + b.foot * .68, Math.max(0, j.ankle[1] - 6 * Math.max(airA, airB))], ...arm(b, j.shoulder, a, a - 8), boxes: [[-26, 0, 20, H1 - .5], [X2 - 16, 0, X2 + 34, H2 - .5]], box: [[-30, 0], [X2 + 38, 0]] };
  }, { loop: true }),
  'single-leg-push-off': Object.assign((b, t) => {   // 一腳踩在箱子上、一腳在地上：用箱子上那隻腳用力蹬，跳到最高，落回原來的樣子
    const H = 30, air = airOf(t, .3, .72), dip = ease(t, 0, .2) - ease(t, .2, .34) + .6 * (ease(t, .7, .84) - ease(t, .84, 1)), hip = [2, (b.thigh + b.shank) * .97 - 9 * dip + 27 * air], shoulder = go(hip, b.trunk, 8 + 8 * dip), ankle = [24, H + 21 * air], ankle2 = [-10 + 6 * air, 25 * air], a = 168 - 150 * air;
    return { hip, shoulder, ankle, knee: kneeOf(b, ankle, hip), foot: [ankle[0] + b.foot * .7, ankle[1] - 5 * air], ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + b.foot * .7, ankle2[1] - 6 * air], ...arm(b, shoulder, a, a - 14), boxes: [[10, 0, 58, H - .5]] };
  }, { loop: true }),
  'plyo-push-up': Object.assign((b, t) => {   // 伏地挺身放低 → 用力把身體推離地面、手離地 → 手落回去接住
    const L = (b.upper + b.fore) * .985, X = bodyLine(b, 2 + L * .8).shoulder[0], low = ease(t, 0, .3) - ease(t, .3, .48) + .5 * (ease(t, .8, .9) - ease(t, .9, 1)), air = airOf(t, .46, .84), q = bodyLine(b, mix(2 + L, 14, low) + 17 * air), hand = [X, 2 + 21 * air], e1 = joint(q.shoulder, hand, b.upper, b.fore, 1), e2 = joint(q.shoulder, hand, b.upper, b.fore, -1);
    return { ...q, hand, elbow: e1[0] < e2[0] ? e1 : e2, toes: true };
  }, { loop: true }),
  'lateral-hop': Object.assign((b, t) => {   // 站在角錐旁邊，兩腳併攏往旁邊跳過角錐，落地馬上再跳回來
    const u = t < .5 ? t / .5 : (t - .5) / .5, k = ease(u, .3, .8), x = (t < .5 ? 1 : -1) * 26 * (1 - 2 * k), air = airOf(u, .3, .8), drop = 22 * (ease(u, 0, .2) - ease(u, .2, .34)) + 10 * (ease(u, .76, .87) - ease(u, .87, 1)), a = 14 + 40 * air;
    return frontPose(b, { drop, out: drop * .45, up: 27 * air, arms: [[a], [a]], lines: [{ pts: [[x - 8, 0], [x, 19], [x + 8, 0]], c: 'wood', w: 4 }], back: true });
  }, { loop: true }),
  'squat-clean': Object.assign((b, t) => {   // 上膊：從地上拉起來 → 蹲下去在肩膀前面接住槓 → 站直 → 放回地上
    const c = ease(t, 0, .28) - ease(t, .84, 1), q = ease(t, .15, .34) - ease(t, .5, .7), j = stand(b, mix(mix(26, 2, c), 30, q), mix(mix(96, 176, c), 62, q), mix(mix(62, 2, c), 14, q)), s = j.shoulder, low = arm(b, s, 180, 178).hand;
    return { ...j, ...reach(b, s, mixP(low, add(s, 13, -11), ease(c, .3, 1))) };
  }, { loop: true }),
  'squat-snatch': Object.assign((b, t) => {   // 抓舉：從地上一口氣拉到頭上，同時蹲下去接住 → 站直 → 放回地上
    const c = ease(t, 0, .3) - ease(t, .7, 1), q = ease(t, .15, .36) - ease(t, .48, .66), j = stand(b, mix(mix(26, 2, c), 32, q), mix(mix(96, 176, c), 78, q), mix(mix(62, 2, c), 24, q)), s = j.shoulder, low = arm(b, s, 180, 178).hand, top = [s[0] + 1 - 10 * q, s[1] + (b.upper + b.fore) * .97];
    return { ...j, ...overTop(b, s, mixP(low, add(s, 6, -12), ease(c, .25, .65)), top, ease(c, .6, 1)) };
  }, { loop: true }),
  'clean-and-jerk': Object.assign((b, t) => {   // 挺舉：從地上拉起來、蹲著接在肩膀前面 → 站直 → 膝蓋微彎借力把槓頂過頭 → 放回來
    const c = ease(t, 0, .18) - ease(t, .86, 1), q = ease(t, .1, .24) - ease(t, .28, .4), d = ease(t, .42, .47) - ease(t, .47, .52), p = ease(t, .48, .66) - ease(t, .7, .87), j = stand(b, mix(mix(mix(26, 2, c), 30, q), 13, d), mix(mix(mix(96, 176, c), 62, q), 140, d), mix(mix(62, 2, c), 14, q)), s = j.shoulder, low = arm(b, s, 180, 178).hand, rack = add(s, 13, -11);
    return { ...j, ...reach(b, s, mixP(mixP(low, rack, t < .5 ? ease(c, .3, 1) : c), [s[0] + 2, s[1] + (b.upper + b.fore) * .97], p)) };
  }, { loop: true }),
  'block-clean'(b, t) {   // 槓放在膝蓋高的墊塊上：從那裡伸直腿和髖，把槓拉到肩膀前面接住
    const j = stand(b, mix(12, 2, t), mix(142, 176, t), mix(40, 2, t)), s = j.shoulder, j0 = stand(b, 12, 142, 40), low0 = arm(b, j0.shoulder, 180, 178).hand, low = arm(b, s, 180, 178).hand;
    return { ...j, ...reach(b, s, mixP(low, add(s, 13, -11), ease(t, .3, 1))), boxes: [[low0[0] - 14, 0, low0[0] + 14, low0[1] - 23]], box: [[low0[0] + 26, 0]] };
  },
  'block-snatch'(b, t) {   // 槓放在膝蓋高的墊塊上：從那裡一口氣拉到頭上，手臂伸直
    const j = stand(b, mix(12, 2, t), mix(142, 176, t), mix(40, 2, t)), s = j.shoulder, j0 = stand(b, 12, 142, 40), low0 = arm(b, j0.shoulder, 180, 178).hand, low = arm(b, s, 180, 178).hand, top = [s[0] + 1, s[1] + (b.upper + b.fore) * .97];
    return { ...j, ...overTop(b, s, mixP(low, add(s, 6, -12), ease(t, .25, .65)), top, ease(t, .6, 1)), boxes: [[low0[0] - 14, 0, low0[0] + 14, low0[1] - 23]], box: [[low0[0] + 26, 0]] };
  },
  'push-press-behind': Object.assign((b, t) => {   // 槓扛在頸後：膝蓋微彎借力 → 站直把槓推過頭 → 放回頸後
    const dip = Math.sin(Math.PI * ease(t, 0, .44)), up = ease(t, .3, .56) - ease(t, .72, .95), j = stand(b, 12 * dip, 180 - 30 * dip, 0), s = j.shoulder, hand = mixP(add(s, -7, 5), add(s, -1, (b.upper + b.fore) * .985), up);
    return { ...j, hand, elbow: mixP(add(s, -4, -b.upper * .7), mixP(s, hand, b.upper / (b.upper + b.fore)), up) };
  }, { loop: true }),
  'frankenstein-squat'(b, t) {   // 槓放在肩膀前面、兩手往前平舉不扶槓：上身挺直蹲下去再站起來
    const j = squatTo(b, t, 30, 66, 12), s = j.shoulder; return { ...j, ...arm(b, s, 92, 90), grip: add(s, 8, 2) };
  },
  'snatch-balance'(b, t) {   // 槓扛在頸後、寬握：一邊快速蹲下去，一邊把手推直，蹲到底時槓在頭頂
    const j = squatTo(b, t, 32, 78, 24), s = j.shoulder, hand = mixP(add(s, -7, 5), [s[0] - 9, s[1] + (b.upper + b.fore) * .97], ease(t, 0, .8));
    return { ...j, hand, elbow: mixP(add(s, -4, -b.upper * .7), mixP(s, hand, b.upper / (b.upper + b.fore)), ease(t, 0, .8)) };
  },
  'squat-jerk'(b, t) {   // 槓在肩膀前面：往上頂的同時整個人蹲下去鑽到槓下面，手伸直接住
    const j = squatTo(b, ease(t, .2, 1), 32, 78, 22), s = j.shoulder;
    return { ...j, ...reach(b, s, mixP(mixP(add(s, 13, -11), add(s, 19, 22), ease(t, .1, .45)), [s[0] - 6, s[1] + (b.upper + b.fore) * .97], ease(t, .4, .85))) };
  },
  'deficit-rdl'(b, t) {   // 站在墊高的板子上：膝蓋微彎、屁股往後推，槓貼著腿放到腳背，再站直
    const j = shift(stand(b, mix(2, 12, t), mix(176, 152, t), mix(2, 84, t)), 0, 13), s = j.shoulder, L = (b.upper + b.fore) * .985, hand = [s[0] + (j.ankle[0] + 9 - s[0]) * .6, s[1] - L];
    return { ...j, foot: [j.ankle[0] + b.foot * .72, 13], hand, elbow: mixP(s, hand, b.upper / (b.upper + b.fore)), boxes: [[j.ankle[0] - 34, 0, j.ankle[0] + b.foot * .72 + 3, 12.5]] };
  },

  /* ---------- 第二十二批：伸展 ---------- */
  'chin-to-chest'(b, t) {   // 坐在地上，兩手十指交扣放在後腦勺、手肘朝前：慢慢把頭往胸口拉
    const hip = [0, 8], ankle = [b.thigh * .98, 0], knee = knee2Of(b, hip, ankle), shoulder = go(hip, b.trunk, 2), hand = add(shoulder, mix(-5, 5, t), mix(22, 19, t)), e1 = joint(shoulder, hand, b.upper, b.fore, 1), e2 = joint(shoulder, hand, b.upper, b.fore, -1);
    return { hip, knee, ankle, shoulder, hand, elbow: e1[0] > e2[0] ? e1 : e2, look: 58 * t };
  },
  'groin-back-stretch'(b, t) {   // 坐在地上、腳掌相對、膝蓋往兩邊打開，手放後腦勺：上身往下捲，手肘碰到大腿內側
    const hip = [0, 8], ankle = [b.thigh * .98, 0], knee = knee2Of(b, hip, ankle), c = mix(0, 54, t), u = bend(b, hip, 4 + 10 * t, c), hand = go(u.shoulder, 19, c + 2);
    return { hip, knee, ankle, ...u, hand, elbow: go(u.shoulder, b.upper * .85, c + 74), look: 24 * t };
  },
  'kneeling-forearm-stretch'(b, t) {   // 四足跪姿、手掌貼地、手指朝膝蓋、手打直：手掌不動，屁股慢慢往後坐，拉到前臂
    const knee = [0, 4], ankle = [-b.shank, 4], hip = go(knee, b.thigh, mix(6, -30, t)), A = (b.upper + b.fore) * .992, hand = [go(knee, b.thigh, 6)[0] + b.trunk + 18, 2], s1 = joint(hip, hand, b.trunk, A, 1), s2 = joint(hip, hand, b.trunk, A, -1), shoulder = s1[1] > s2[1] ? s1 : s2;
    return { knee, ankle, hip, shoulder, hand, elbow: mixP(shoulder, hand, b.upper / (b.upper + b.fore)), foot: [ankle[0] - 10, 2] };
  },
  'looking-at-ceiling'(b, t) {   // 跪著、兩手抓腳跟：屁股往前往上頂，頭往後仰看天花板，背往後拱
    const knee = [0, 4], ankle = [-b.shank, 6], hip = go(knee, b.thigh, mix(-16, 6, t)), u = bend(b, hip, mix(4, -8, t), mix(0, -44, t)), hand = add(ankle, 2, 7);
    return { knee, ankle, hip, ...u, hand, elbow: joint(u.shoulder, hand, b.upper, b.fore, -1), foot: [ankle[0] - 10, 2], look: -36 * t };
  },
  'seated-calf-stretch'(b, t) {   // 坐在地上、一腳彎著踩地、一腳伸直：用帶子勾住伸直那隻腳的腳掌，把腳尖往自己拉
    const hip = [0, 8], knee = [b.thigh, 7], ankle = [b.thigh + b.shank, 6], foot = go(ankle, 12, mix(24, -12, t)), ankle2 = [b.thigh * .95, 0], knee2 = knee2Of(b, hip, ankle2), shoulder = go(hip, b.trunk, mix(6, 14, t)), hand = add(shoulder, mix(34, 24, t), -22);
    return { hip, knee, ankle, foot, knee2, ankle2, toe2: [ankle2[0] + b.foot * .72, 0], shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), ropes: [[hand, foot]] };
  },
  'seated-belt-hamstring'(b, t) {   // 坐在地上、兩腿伸直：帶子勾住一隻腳的腳掌，上身稍微往前，把腳尖往自己拉
    const hip = [0, 8], knee = [b.thigh, 7], ankle = [b.thigh + b.shank, 6], foot = go(ankle, 12, mix(24, -12, t)), shoulder = go(hip, b.trunk, mix(4, 22, t)), hand = add(shoulder, mix(34, 22, t), -22);
    return { hip, knee, ankle, foot, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), ropes: [[hand, foot]] };
  },
  'standing-belt-calf-stretch'(b, t) {   // 站著、一腳往前伸直、腳尖翹起來，後腳彎著：帶子勾住前腳的腳掌往上拉，上身往前
    const ankle = [44, 3], L = (b.thigh + b.shank) * .992, hip = [0, 3 + Math.sqrt(L * L - 44 * 44)], ankle2 = [-6, 0], shoulder = go(hip, b.trunk, mix(8, 40, t)), foot = go(ankle, 12, mix(70, 18, t)), hand = add(shoulder, mix(18, 14, t), mix(-40, -30, t));
    return { hip, ankle, knee: mixP(hip, ankle, b.thigh / (b.thigh + b.shank)), foot, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), ropes: [[hand, foot]] };
  },
  'standing-gastroc-stretch'(b, t) {   // 一腳的腳跟踩在台階上、膝蓋打直，另一腳微彎：上身往前彎，用手把腳尖往自己拉
    const ankle = [46, 12], L = (b.thigh + b.shank) * .992, hip = [0, 12 + Math.sqrt(L * L - 46 * 46)], ankle2 = [-4, 0], u = bend(b, hip, mix(10, 80, t), mix(0, 12, t)), foot = go(ankle, 12, mix(40, 12, t)), Lr = (b.upper + b.fore) * .97, dd = Math.hypot(foot[0] - u.shoulder[0], foot[1] - u.shoulder[1]), hand = dd > Lr ? mixP(u.shoulder, foot, Lr / dd) : foot;
    return { hip, ankle, knee: mixP(hip, ankle, b.thigh / (b.thigh + b.shank)), foot, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], ...u, hand, elbow: joint(u.shoulder, hand, b.upper, b.fore, -1), boxes: [[34, 0, 70, 9]] };
  },
  'upper-back-leg-grab'(b, t) {   // 坐在地上、兩腿併攏往前伸（膝蓋微彎）：往前彎，兩手從下面抱住大腿，胸口貼向膝蓋
    const hip = [0, 8], ankle = [(b.thigh + b.shank) * .95, 5], knee = knee2Of(b, hip, ankle), u = bend(b, hip, mix(4, 34, t), mix(0, 50, t)), target = add(mixP(hip, knee, .7), 0, -5), hand = mixP(add(hip, 16, 12), target, t);
    return { hip, ankle, knee, foot: [ankle[0] + 3, ankle[1] + 12], ...u, hand, elbow: joint(u.shoulder, hand, b.upper, b.fore, 1), look: 20 * t };
  },
  'chair-upper-body-stretch'(b, t) {   // 坐在椅子前緣、兩手往後抓著椅背：手打直、背挺直，把上身往前拉
    const j = seat(b, mix(2, 26, t)), hand = [-15, b.shank + 27];
    return { ...j, hand, elbow: joint(j.shoulder, hand, b.upper, b.fore, 1), boxes: [...j.boxes, [-18, 0, -13, b.shank + 31]] };
  },
  'belt-hamstring-stretch'(b, t) {   // 仰躺、一腳平放，另一腳伸直舉向天花板、帶子勾住腳掌：拉帶子把腿往頭的方向帶
    const j = supine(b), a = mix(28, -6, t), knee = go(j.hip, b.thigh, a), ankle = go(knee, b.shank, a), foot = go(ankle, 12, a - 84), knee2 = add(j.hip, b.thigh, -1), ankle2 = add(knee2, b.shank, -1), hand = add(j.shoulder, mix(34, 26, t), mix(30, 34, t));
    return { ...j, knee, ankle, foot, knee2, ankle2, toe2: add(ankle2, 2, 11), hand, elbow: joint(j.shoulder, hand, b.upper, b.fore, -1), ropes: [[hand, foot]] };
  },
  groiners: Object.assign((b, t) => {   // 伏地挺身的姿勢 → 兩腳一起跳到手的旁邊、頭抬著 → 再跳回去
    const k = (1 - Math.cos(2 * Math.PI * t)) / 2, q0 = bodyLine(b, 2 + (b.upper + b.fore) * .985), s = q0.shoulder, hand = [s[0] + 2, 2], d0 = dirOf(s, q0.hip), hip = go(s, b.trunk, mix(d0 < 0 ? d0 + 360 : d0, 218, k) + 26 * Math.sin(Math.PI * k)), ankle = add(mixP(q0.ankle, [hand[0] - 12, 5], k), 0, 24 * Math.sin(Math.PI * k)), k1 = joint(hip, ankle, b.thigh, b.shank, 1), k2 = joint(hip, ankle, b.thigh, b.shank, -1);
    return { shoulder: s, hip, ankle, knee: k1[0] > k2[0] ? k1 : k2, hand, elbow: mixP(s, hand, b.upper / (b.upper + b.fore)), toes: true, look: -14 * k };
  }, { loop: true }),
  /* 第二十三批 */
  'front-squat-grip'(b, t) {   // 槓架在肩膀前面、手肘抬高朝前、指尖扶著槓：上身挺直蹲下去再站起來
    const j = squatTo(b, t, 30, 66, 12), s = j.shoulder, hand = add(s, 9, 5);
    return { ...j, hand, elbow: fwdOf(b, s, hand), grip: add(s, 7, 1) };
  },
  'front-bench-squat'(b, t) {   // 同樣的握法，後面放一張椅子：蹲到屁股碰到椅子再站起來
    const j = squatTo(b, t, 24, 86, 16), e = squatTo(b, 1, 24, 86, 16), s = j.shoulder, hand = add(s, 9, 5);
    return { ...j, hand, elbow: fwdOf(b, s, hand), grip: add(s, 7, 1), boxes: [[e.hip[0] - 26, 0, e.hip[0] + 4, e.hip[1] - 9]] };
  },
  'block-squat-clean': Object.assign((b, t) => {   // 槓放在膝蓋高的墊塊上：拉起來 → 蹲下去在肩膀前面接住 → 站直 → 放回墊塊
    const c = ease(t, 0, .28) - ease(t, .84, 1), q = ease(t, .15, .34) - ease(t, .5, .7), j = stand(b, mix(mix(12, 2, c), 30, q), mix(mix(142, 176, c), 62, q), mix(mix(40, 2, c), 14, q)), s = j.shoulder, j0 = stand(b, 12, 142, 40), low0 = arm(b, j0.shoulder, 180, 178).hand, low = arm(b, s, 180, 178).hand;
    return { ...j, ...rackArm(b, s, low, ease(c, .3, 1)), boxes: [[low0[0] - 14, 0, low0[0] + 14, low0[1] - 23]], box: [[low0[0] + 26, 0]] };
  }, { loop: true }),
  'block-squat-snatch': Object.assign((b, t) => {   // 槓放在墊塊上：一口氣拉到頭上，同時蹲下去接住 → 站直 → 放回墊塊
    const c = ease(t, 0, .3) - ease(t, .7, 1), q = ease(t, .15, .36) - ease(t, .48, .66), j = stand(b, mix(mix(12, 2, c), 32, q), mix(mix(142, 176, c), 78, q), mix(mix(40, 2, c), 24, q)), s = j.shoulder, j0 = stand(b, 12, 142, 40), low0 = arm(b, j0.shoulder, 180, 178).hand, low = arm(b, s, 180, 178).hand, top = [s[0] + 1 - 10 * q, s[1] + (b.upper + b.fore) * .97];
    return { ...j, ...overTop(b, s, mixP(low, add(s, 6, -12), ease(c, .25, .65)), top, ease(c, .6, 1)), boxes: [[low0[0] - 14, 0, low0[0] + 14, low0[1] - 23]], box: [[low0[0] + 26, 0]] };
  }, { loop: true }),
  'hang-clean-low': Object.assign((b, t) => {   // 站著、上身前傾，槓垂在膝蓋下面一點：用力伸直髖膝把槓拉上來 → 蹲下去在肩膀前面接住 → 站直 → 放回膝蓋下面
    const c = ease(t, 0, .25) - ease(t, .8, 1), q = ease(t, .18, .36) - ease(t, .5, .7), j = stand(b, mix(mix(14, 2, c), 30, q), mix(mix(134, 176, c), 62, q), mix(mix(56, 2, c), 14, q)), s = j.shoulder, low = arm(b, s, 180, 178).hand;
    return { ...j, ...rackArm(b, s, low, ease(c, .3, 1)) };
  }, { loop: true }),
  'hang-snatch-low': Object.assign((b, t) => {   // 寬握、槓垂在膝蓋下面一點：一口氣拉過頭，同時蹲下去接住 → 站直 → 放回膝蓋下面
    const c = ease(t, 0, .27) - ease(t, .7, 1), q = ease(t, .18, .36) - ease(t, .48, .66), j = stand(b, mix(mix(14, 2, c), 32, q), mix(mix(134, 176, c), 78, q), mix(mix(56, 2, c), 24, q)), s = j.shoulder, low = arm(b, s, 180, 178).hand, top = [s[0] + 1 - 10 * q, s[1] + (b.upper + b.fore) * .97];
    return { ...j, ...overTop(b, s, mixP(low, add(s, 6, -12), ease(c, .25, .65)), top, ease(c, .6, 1)) };
  }, { loop: true }),
  'split-clean'(b, t) {   // 從地上把槓拉起來，接槓的時候一腳往前、一腳往後分開蹲，槓接在肩膀前面
    const c = ease(t, 0, .5), k = ease(t, .45, 1), j0 = stand(b, mix(26, 2, c), mix(96, 176, c), mix(62, 2, c)), j = t < .5 ? { ...j0, ankle2: j0.ankle, knee2: j0.knee, toe2: [j0.ankle[0] + b.foot * .72, 0] } : LIB_MOVES.lunge(b, .5 * k), s = j.shoulder, low = arm(b, s, 180, 178).hand;
    return { ...j, ...rackArm(b, s, low, ease(t, .25, .62)) };
  },
  'split-snatch'(b, t) {   // 從地上一口氣把槓拉過頭，接槓的時候一腳往前、一腳往後分開蹲
    const c = ease(t, 0, .5), k = ease(t, .45, 1), j0 = stand(b, mix(26, 2, c), mix(96, 176, c), mix(62, 2, c)), j = t < .5 ? { ...j0, ankle2: j0.ankle, knee2: j0.knee, toe2: [j0.ankle[0] + b.foot * .72, 0] } : LIB_MOVES.lunge(b, .5 * k), s = j.shoulder, low = arm(b, s, 180, 178).hand, top = [s[0] + 1, s[1] + (b.upper + b.fore) * .97];
    return { ...j, ...overTop(b, s, mixP(low, add(s, 6, -12), ease(t, .2, .5)), top, ease(t, .45, .8)) };
  },
  'ring-dip'(b, t) {   // 兩手各抓一個吊環撐直，手肘彎到超過 90 度，再撐直；身體不晃
    const Y = b.trunk + b.thigh + 16, hand = [0, Y], L = b.upper + b.fore, low = go(go(hand, b.fore, -30), b.upper, 75), shoulder = mixP([-1, Y + L * .99], low, t), hip = go(shoulder, b.trunk, 178), knee = go(hip, b.thigh, 176), ankle = go(knee, b.shank, -110), e1 = joint(shoulder, hand, b.upper, b.fore, 1), e2 = joint(shoulder, hand, b.upper, b.fore, -1);
    return { hand, shoulder, hip, knee, ankle, elbow: e1[0] < e2[0] ? e1 : e2, foot: go(ankle, 10, -160), ropes: [[[-1, Y + 6], [-46, Y + L + 62]]], bars: Array.from({ length: 10 }, (_, i) => [go([1, Y], 7, 36 * i), go([1, Y], 7, 36 * i + 36), 2.2]), box: [[-b.shank - 14, 0], [-48, Y + L + 68]] };
  },
  'band-pull-up'(b, t) {   // 彈力帶套在單槓上，一邊膝蓋跪進帶子裡：帶子幫忙把身體拉到下巴過槓
    const q = hang(b, 0), shoulder = mixP(q.shoulder, [-12, q.hand[1] - 22], t), hip = go(shoulder, b.trunk, 180), knee = go(hip, b.thigh, 178), ankle = go(knee, b.shank, 186), knee2 = go(hip, b.thigh, 118), ankle2 = go(knee2, b.shank, 205);
    return { ...q, shoulder, hip, knee, ankle, foot: go(ankle, 11, 140), knee2, ankle2, toe2: go(ankle2, 11, 160), elbow: lowOf(b, shoulder, q.hand), pulley: add(knee2, 3, -4), limbs: [{ pts: [[-5, q.hand[1] - 1], [5, q.hand[1] - 1]], w: 5 }, { pts: [[-30, q.hand[1] + 4], [-30, 0]], w: 4 }, { pts: [[-30, q.hand[1] - 1], [4, q.hand[1] - 1]], w: 4 }], box: [...q.box, [-34, 0]] };
  },
  'band-squat'(b, t) {   // 兩腳踩著彈力帶中間，兩手把握把拉到肩膀旁邊：蹲下去再站起來
    const j = squatTo(b, t, 30, 80, 30), s = j.shoulder, hand = add(s, 9, -3); return { ...j, hand, elbow: lowOf(b, s, hand) };
  },
  'band-calf-raise'(b, t) {   // 前腳掌踩著彈力帶，握把拉到肩膀旁邊：腳跟抬高、停一下、放下來
    const j = stand(b, 2, 178, 2), up = 7 * t, p = {}; for (const k in j) p[k] = add(j[k], 0, up);
    const hand = add(p.shoulder, 9, -3); return { ...p, foot: [p.ankle[0] + b.foot * .62, 0], hand, elbow: lowOf(b, p.shoulder, hand) };
  },
  'band-good-morning'(b, t) {   // 踩著彈力帶一頭，另一頭套在脖子後面：腿打直，從彎腰的姿勢把髖伸直站起來
    const j = stand(b, mix(-6, 2, t), 172, mix(72, 4, t)), s = j.shoulder, hand = add(s, 6, -3);
    return { ...j, hand, elbow: lowOf(b, s, hand), grip: add(s, -1, 2), pulley: [9, 1], look: mix(12, 0, t) };
  },
  'recumbent-bike': Object.assign((b, t) => {   // 坐在有靠背的低座椅上，手扶兩旁的握把，兩腳在前面輪流踩
    const r = 12, hip = [0, 42], D = (b.thigh + b.shank) * .97 - r, C = [Math.sqrt(D * D - 64), 34], at = f => go(C, r, 360 * f), ankle = at(t), ankle2 = at(t + .5), shoulder = go(hip, b.trunk, -24), hand = add(hip, 3, 5),
      K = a => { const x = joint(hip, a, b.thigh, b.shank, 1), y = joint(hip, a, b.thigh, b.shank, -1); return x[1] > y[1] ? x : y; }, e1 = joint(shoulder, hand, b.upper, b.fore, 1), e2 = joint(shoulder, hand, b.upper, b.fore, -1);
    return { hip, shoulder, ankle, knee: K(ankle), ankle2, knee2: K(ankle2), foot: add(ankle, 4, 10), toe2: add(ankle2, 4, 10), hand, elbow: e1[0] < e2[0] ? e1 : e2,
      limbs: [{ pts: [[-12, 34], [13, 34]], w: 8 }, { pts: [[-16, 38], go([-16, 38], b.trunk * .9, -24)], w: 7 }, { pts: [[-2, 30], [-2, 3]], w: 4 }, { pts: [[-22, 3], [C[0] + 50, 3]], w: 4 }, { pts: [C, [C[0] + 6, 3]], w: 4 }, { pts: [[C[0] + 44, 3], [C[0] + 34, 84]], w: 4 }, { pts: [C, [C[0] + 38, 40]], w: 4 }, { pts: Array.from({ length: 19 }, (_, i) => go(C, 17, 20 * i)), w: 3 }, { pts: [ankle, C, ankle2], w: 3 }], box: [[C[0] + 52, 0]] };
  }, { loop: true }),
  bicycle: Object.assign((b, t) => {   // 坐在座墊上、手握龍頭，兩腳輪流踩
    const C = [22, 31], r = 14, hip = [0, C[1] + Math.sqrt(((b.thigh + b.shank) * .985 - r) ** 2 - C[0] ** 2)], at = f => go(C, r, 360 * f), ankle = at(t), ankle2 = at(t + .5), shoulder = go(hip, b.trunk, 36), top = [56, hip[1] + 12], hand = [62, hip[1] + 20], R = [-36, 30], F = [82, 30], wheel = c => ({ pts: Array.from({ length: 25 }, (_, i) => go(c, 28, 15 * i)), w: 3 });
    return { hip, shoulder, ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1), ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, 1), foot: add(ankle, 11, 1), toe2: add(ankle2, b.foot * .72, 1), ...reach(b, shoulder, hand),
      limbs: [{ pts: [[-11, hip[1] - 7], [9, hip[1] - 7]], w: 7 }, { pts: [[0, hip[1] - 9], C], w: 4 }, { pts: [C, top], w: 4 }, { pts: [[0, hip[1] - 12], top], w: 4 }, { pts: [hand, top, F], w: 4 }, { pts: [C, R, [0, hip[1] - 12]], w: 3.5 }, wheel(R), wheel(F), { pts: [ankle, C, ankle2], w: 3 }], box: [[-68, 0], [114, 0]] };
  }, { loop: true }),
  'trail-run': Object.assign((b, t) => walkOn(b, t, { amp: 27, bend: 70, lean: 8, arm: 32, elbow: 85, air: 6 }), { loop: true }),
  'ghr-machine'(b, t) {   // 趴在機器上、膝蓋在圓墊後面一點、腳掌頂著後面的踏板：彎膝蓋把打直的上身拉到直立，再慢慢放回水平
    const H = 66, knee = [0, H], ankle = go(knee, b.shank, -82), a = mix(86, 4, t), hip = go(knee, b.thigh, a), shoulder = go(hip, b.trunk, mix(88, 2, t)), elbow = go(shoulder, b.upper, a + 170), hand = go(elbow, b.fore, a + 10);
    return { knee, ankle, hip, shoulder, foot: add(ankle, -5, -10), hand, elbow, balls: [[11, H - 16, 15, GREY], [ankle[0] + 3, ankle[1] + 9, 5, GREY]],
      limbs: [{ pts: [[11, H - 30], [11, 3]], w: 5 }, { pts: [[ankle[0] - 16, 3], [34, 3]], w: 4 }, { pts: [[ankle[0] - 10, H - 12], [ankle[0] - 10, H + 24]], w: 4 }, { pts: [[ankle[0] - 10, H], [ankle[0] - 10, 3]], w: 4 }], box: [[b.thigh + b.trunk + 26, H], [0, H + b.thigh + b.trunk + 26]] };
  },
  'board-press'(b, t) {   // 胸口放幾塊木板：槓只下降到碰到木板，再推直
    const j = lie(b), s = j.shoulder, hand = [s[0] + 13, mix(s[1] + (b.upper + b.fore) * .96, s[1] + 25, t)], elbow = [hand[0] - 4, hand[1] - Math.sqrt(b.fore ** 2 - 16)];
    return { ...j, hand, elbow, bars: [[[s[0] + 4, s[1] + 15], [s[0] + 22, s[1] + 15], 8]] };
  },
  'pin-press'(b, t) {   // 在架子裡臥推，保護槓調到想練的高度：槓從保護槓上推直，再放回保護槓上
    const j = lie(b), s = j.shoulder, yb = s[1] + 27, hand = [s[0] + 13, mix(yb, s[1] + (b.upper + b.fore) * .96, t)], elbow = [hand[0] - 4, hand[1] - Math.sqrt(b.fore ** 2 - 16)];
    return { ...j, hand, elbow, limbs: [{ pts: [[s[0] - 34, yb - 5], [s[0] + 62, yb - 5]], w: 3 }], bars: [[[s[0] - 34, 0], [s[0] - 34, 128], 3], [[s[0] + 62, 0], [s[0] + 62, 128], 3]], box: [[s[0] - 38, 130], [s[0] + 66, 0]] };
  },
  'jm-press'(b, t) {   // 仰躺窄握、槓在上胸上方：手肘往前下方彎，槓朝下巴和脖子降下來，前臂碰到上臂再推直
    const j = lie(b), a = arm(b, j.shoulder, mix(-2, 55, t), mix(-2, -80, t)); return { ...j, ...a };
  },
  /* 第二十四批 */
  'rear-delt-row'(b, t) {   // 寬握、上身前傾到快水平：手肘往兩旁張開，把槓拉到上胸
    const j = stand(b, 10, 160, 82), s = j.shoulder, elbow = add(s, -4 * t, mix(-b.upper, 5, t)), hand = add(elbow, 2 * t, -b.fore * .99);
    return { ...j, elbow, hand };
  },
  'flat-prone-row'(b, t) {   // 趴在平椅上，槓在椅子下面：手肘往上帶，把槓拉到碰到椅子底
    const j = flatProne(b, 64, 10), s = j.shoulder, elbow = add(s, -3 * t, mix(-b.upper, 9, t)), hand = add(elbow, 0, -b.fore * .99);
    return { ...j, elbow, hand };
  },
  'prone-bench-curl'(b, t) {   // 趴在高的平椅上，手垂在椅子前面握槓：上臂不動，把槓彎舉上來
    const j = flatProne(b, 80); return { ...j, ...arm(b, j.shoulder, 180, mix(178, 62, t)) };
  },
  'bench-row'(b, t) {   // 站在椅子上、屁股往後、上身前傾：把槓拉到肚子，手肘往後
    const B = 44, j = shift(stand(b, 8, 150, 66), 0, B), s = j.shoulder, low = arm(b, s, 180, 178).hand, top = add(mixP(s, j.hip, .6), 8, -8), hand = mixP(low, top, t), side = joint(s, top, b.upper, b.fore, 1)[1] > joint(s, top, b.upper, b.fore, -1)[1] ? 1 : -1;
    return { ...j, foot: [j.ankle[0] + b.foot * .7, B], hand, elbow: joint(s, hand, b.upper, b.fore, side), boxes: [[-34, B - 8, 46, B], [-26, 0, -20, B - 8], [32, 0, 38, B - 8]] };
  },
  'elevated-back-lunge': Object.assign((b, t) => {   // 扛著槓站在矮台上：一腳往後跨到地上蹲下去，再踩回台上
    const P = 10, q = LIB_MOVES['rear-lunge'](b, t), k = ease(t, 0, 1), hip = add(q.hip, 0, P - P * .6 * k), ankle = [0, P], ankle2 = add(q.ankle2, 0, P * (1 - k)), shoulder = go(hip, b.trunk, 8 * k), hand = add(shoulder, -5, -1);
    return { ankle, knee: kneeOf(b, ankle, hip), hip, shoulder, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + mix(b.foot * .72, 13, k), P * (1 - k)], hand, elbow: lowOf(b, shoulder, hand), foot: [b.foot * .7, P], boxes: [[-16, 0, 24, P - 1]], box: [[-(b.thigh + b.shank), 0]] };
  }, { alt: true }),
  'bench-rollout'(b, t) {   // 跪在椅子上、兩手握著地上的槓：髖往前伸，讓槓往前滾出去，再用肚子把槓拉回來
    const H = 46, knee = [0, H + 4], ankle = [-b.shank, H + 4], hip = go(knee, b.thigh, mix(-8, 52, t)), A = (b.upper + b.fore) * .99, hand = [mix(30, 98, t), 9], s1 = joint(hip, hand, b.trunk, A, 1), s2 = joint(hip, hand, b.trunk, A, -1), shoulder = s1[1] > s2[1] ? s1 : s2;
    return { knee, ankle, hip, shoulder, hand, elbow: mixP(shoulder, hand, b.upper / (b.upper + b.fore)), foot: add(ankle, -10, -2), boxes: [[-b.shank - 8, H - 8, 12, H], [-b.shank, 0, -b.shank + 6, H - 8], [2, 0, 8, H - 8]] };
  },
  'plank-rollout'(b, t) {   // 伏地挺身的姿勢、手握地上的槓：腿打直，把屁股抬高，讓槓往腳的方向滾，再滾回去
    const A = (b.upper + b.fore) * .99, Lg = b.shank + b.thigh, ankle = [0, 7], h0 = 9 + A, X0 = Math.sqrt(((Lg + b.trunk) * .998) ** 2 - (h0 - 7) ** 2), hand = [X0 - 40 * t, 9], shoulder = [hand[0], h0], h1 = joint(ankle, shoulder, Lg, b.trunk, 1), h2 = joint(ankle, shoulder, Lg, b.trunk, -1), hip = h1[1] > h2[1] ? h1 : h2;
    return { ankle, knee: mixP(ankle, hip, b.shank / Lg), hip, shoulder, hand, elbow: mixP(shoulder, hand, b.upper / (b.upper + b.fore)), foot: [3, 0] };
  },
  'press-sit-up'(b, t) {   // 躺在下斜椅上、腳勾住、槓放胸口：一邊坐起來，一邊把槓推過頭
    const j = decline(b), d = mix(250, 322, t), shoulder = go(j.hip, b.trunk, d), L = b.upper + b.fore, hand = go(shoulder, mix(16, L * .97, t), d + mix(118, 8, t));
    return { ...j, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1) };
  },
  'sissy-squat'(b, t) {   // 一手扶著架子、一手把槓片抱在胸口：腳跟抬起、膝蓋往前頂，膝蓋到肩膀一直線往後倒
    const ankle = [0, mix(0, 8, t)], knee = go(ankle, b.shank, mix(2, 46, t)), a = mix(0, -30, t), hip = go(knee, b.thigh, a), shoulder = go(hip, b.trunk, a), hand = go(mixP(shoulder, hip, .3), 9, a + 90), hand2 = [36, 8 + b.shank * Math.cos(46 * Math.PI / 180) + (b.thigh + b.trunk) * Math.cos(30 * Math.PI / 180) - 4];
    return { ankle, knee, hip, shoulder, foot: [ankle[0] + b.foot * .68, 0], hand, elbow: lowOf(b, shoulder, hand), hand2, elbow2: lowOf(b, shoulder, hand2), boxes: [[36, 0, 39, b.shank + b.thigh + b.trunk + 30]] };
  },
  'bradford-press': Object.assign((b, t) => {   // 槓在肩膀前面 → 推到剛好高過頭 → 放到脖子後面 → 再推過頭回到前面
    const j = tall(b), s = j.shoulder, w = 2 * Math.PI * t, hand = [s[0] + .5 + 9.5 * Math.cos(w), s[1] + 27 * Math.sin(w) ** 2], elbow = go(hand, b.fore, 180 - 24 * Math.cos(w));
    return { ...j, hand, elbow };
  }, { loop: true }),
  'anti-gravity-press'(b, t) {   // 趴在斜椅上、槓拿在胸口前：順著身體的方向把槓往前推直，再收回來
    const j = prone(b), s = j.shoulder, L = b.upper + b.fore, hand = go(s, mix(18, L * .97, t), 48 + mix(104, 0, t));
    return { ...j, hand, elbow: lowOf(b, s, hand) };
  },
  'seated-band-leg-curl'(b, t) {   // 坐在椅子上、腿往前伸直，彈力帶從前面勾住腳踝後面：彎膝蓋把腳收到椅子下面
    const H = b.shank + 4, hip = [0, H], knee = [b.thigh, H], ankle = go(knee, b.shank, mix(104, 186, t)), shoulder = go(hip, b.trunk, -3), hand = [-7, H - 1], X = b.thigh + b.shank + 52;
    return { hip, knee, ankle, shoulder, foot: go(ankle, 11, mix(20, 95, t)), hand, elbow: lowOf(b, shoulder, hand), bands: [[ankle, [X, 6]]], boxes: [[-15, H - 17, b.thigh - 9, H - 9], [-10, 0, -4, H - 17], [b.thigh - 22, 0, b.thigh - 16, H - 17], [X, 0, X + 4, 16]], box: [[X + 8, 0]] };
  },
  'band-hip-extension'(b, t) {   // 面對柱子扶著，彈力帶一頭綁柱子底、一頭套腳踝：那隻腳打直往後踢
    const hip = [0, (b.thigh + b.shank) * .985], shoulder = go(hip, b.trunk, 7), a = mix(172, 202, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a + 6), ankle2 = [2, 0], P = [34, 5];
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, a - 82), ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + b.foot * .72, 0], ...reach(b, shoulder, [34, shoulder[1] - 16]), bands: [[ankle, P]], boxes: [[34, 0, 37, shoulder[1] + 8]], box: [add(ankle, -10, 0)] };
  },
  'band-hip-flexion'(b, t) {   // 背對柱子站，彈力帶從後面套住腳踝：把那隻腳的膝蓋往前抬到 90 度，停一下放回去
    const j = tall(b), a = mix(176, 92, t), knee2 = go(j.hip, b.thigh, a), ankle2 = go(knee2, b.shank, mix(180, 176, t)), hand = add(j.hip, 6, 4), e1 = joint(j.shoulder, hand, b.upper, b.fore, 1), e2 = joint(j.shoulder, hand, b.upper, b.fore, -1);
    return { ...j, knee2, ankle2, toe2: [ankle2[0] + 10, Math.max(0, ankle2[1] - 3)], hand, elbow: e1[0] < e2[0] ? e1 : e2, bands: [[ankle2, [-46, 5]]], boxes: [[-50, 0, -46, 40]], box: [[-54, 0]] };
  },
  'band-skull-crusher'(b, t) {   // 仰躺，彈力帶綁在頭那一側的椅腳：上臂朝上不動，把手肘伸直再彎回來
    const j = lie(b), a = arm(b, j.shoulder, -6, mix(-104, -4, t)); return { ...j, ...a, bands: [[a.hand, [-48, 4]]], boxes: [...j.boxes, [-52, 0, -48, 10]], box: [[-56, 0]] };
  },
  stepper: Object.assign((b, t) => {   // 站在兩塊踏板上、手扶把手：兩腳輪流往下踩，像爬樓梯
    const w = 2 * Math.PI * t, hip = [0, (b.thigh + b.shank) * .84 + 22], at = s => [8, 22 + 9 * s], ankle = at(Math.sin(w)), ankle2 = at(-Math.sin(w)), shoulder = go(hip, b.trunk, 10), hand = [36, hip[1] + 18],
      K = q => { const x = joint(hip, q, b.thigh, b.shank, 1), y = joint(hip, q, b.thigh, b.shank, -1); return x[0] > y[0] ? x : y; }, ped = q => ({ pts: [[46, 12], [q[0] + 16, q[1] - 4], [q[0] - 12, q[1] - 4]], w: 4 });
    return { hip, shoulder, ankle, knee: K(ankle), ankle2, knee2: K(ankle2), foot: [ankle[0] + b.foot * .7, ankle[1]], toe2: [ankle2[0] + b.foot * .7, ankle2[1]], hand, elbow: lowOf(b, shoulder, hand),
      limbs: [ped(ankle), ped(ankle2), { pts: [[48, 3], [44, hand[1] + 4], [34, hand[1] + 1]], w: 5 }, { pts: [[-16, 3], [58, 3]], w: 5 }], box: [[62, 0]] };
  }, { loop: true }),
  elliptical: Object.assign((b, t) => {   // 站在踏板上、手握會動的把手：兩腳畫橢圓輪流往前滑，手跟著一推一拉
    const w = 2 * Math.PI * t, hip = [0, (b.thigh + b.shank) * .82 + 24], at = q => [6 + 17 * Math.cos(q), 20 + 6 * Math.sin(q)], ankle = at(w), ankle2 = at(w + Math.PI), shoulder = go(hip, b.trunk, 8), hz = q => [36 + 9 * Math.cos(q), shoulder[1] - 12], hand = hz(w + Math.PI), hand2 = hz(w),
      K = q => { const x = joint(hip, q, b.thigh, b.shank, 1), y = joint(hip, q, b.thigh, b.shank, -1); return x[0] > y[0] ? x : y; }, ped = q => ({ pts: [[q[0] - 12, q[1] - 4], [q[0] + 18, q[1] - 4]], w: 4 }), C = [-30, 18];
    return { hip, shoulder, ankle, knee: K(ankle), ankle2, knee2: K(ankle2), foot: [ankle[0] + b.foot * .7, ankle[1]], toe2: [ankle2[0] + b.foot * .7, ankle2[1]], hand, elbow: lowOf(b, shoulder, hand), hand2, elbow2: lowOf(b, shoulder, hand2),
      limbs: [ped(ankle), ped(ankle2), { pts: [hand, [46, 44], [ankle[0] + 18, ankle[1] - 4]], w: 3 }, { pts: [hand2, [46, 44], [ankle2[0] + 18, ankle2[1] - 4]], w: 3 }, { pts: [[48, 3], [46, 44], [44, shoulder[1] + 12]], w: 5 }, { pts: [[-46, 3], [58, 3]], w: 5 }, { pts: Array.from({ length: 19 }, (_, i) => go(C, 13, 20 * i)), w: 3.5 }, { pts: [[ankle[0] - 12, ankle[1] - 4], go(C, 8, 360 * t + 90)], w: 3 }, { pts: [[ankle2[0] - 12, ankle2[1] - 4], go(C, 8, 360 * t + 270)], w: 3 }], box: [[62, 0], [-50, 0]] };
  }, { loop: true }),
  /* 第二十五批 */
  'backward-throw'(b, t) {   // 半蹲、球垂在兩腿中間 → 腿和髖用力伸直，手打直把球往上、往頭後面甩出去
    const j = stand(b, mix(28, 0, t), mix(104, 178, t), mix(44, -8, t)), a = mix(168, -24, t);
    return { ...j, ...arm(b, j.shoulder, a, a - 4), box: [[-30, b.shank + b.thigh + b.trunk + 60]] };
  },
  'overhead-throw'(b, t) {   // 站著、球拿到頭後面、身體微微後仰 → 整個身體往前帶，把球從頭上往前丟出去
    const j = stand(b, mix(2, 6, t), mix(168, 172, t), mix(-8, 20, t)), s = j.shoulder, L = b.upper + b.fore, k = ease(t, .1, 1);
    return { ...j, ...arm(b, s, mix(-14, 56, k), mix(-118, 60, k)), box: [[-24, 0], [0, s[1] + L + 12]] };
  },
  'kneeling-chest-push'(b, t) {   // 跪直、球貼在胸口 → 髖往前頂、身體往前倒，兩手把球用力往前推出去
    const knee = [0, 4], ankle = [-b.shank, 4], hip = go(knee, b.thigh, mix(-6, 26, t)), lean = mix(2, 42, t), shoulder = go(hip, b.trunk, lean), hand = mixP(add(shoulder, 10, -9), go(shoulder, (b.upper + b.fore) * .96, lean + 52), ease(t, .15, 1));
    return { knee, ankle, hip, shoulder, foot: add(ankle, -10, -2), hand, elbow: lowOf(b, shoulder, hand) };
  },
  'supine-chest-throw'(b, t) {   // 仰躺、膝蓋彎著、球放在胸口 → 手肘用力伸直，把球直直往上推出去
    const q = supine(b), ankle = [q.hip[0] + b.thigh * .8, 0], s = q.shoulder, hand = [s[0] + 9, mix(s[1] + 15, s[1] + (b.upper + b.fore) * .97, t)], e1 = joint(s, hand, b.upper, b.fore, 1), e2 = joint(s, hand, b.upper, b.fore, -1);
    return { ...q, ankle, knee: knee2Of(b, q.hip, ankle), hand, elbow: e1[0] > e2[0] ? e1 : e2, box: [[s[0], s[1] + b.upper + b.fore + 12]] };
  },
  'supine-overhead-throw'(b, t) {   // 仰躺、膝蓋彎著、手打直把球放在頭後面的地上 → 一邊坐起來，一邊把球從頭上往前丟出去
    const hip = [0, 7], ankle = [b.thigh * .8, 0], d = mix(-89, -18, t), shoulder = go(hip, b.trunk, d), a = mix(-89, 62, t);
    return { hip, ankle, knee: knee2Of(b, hip, ankle), shoulder, ...arm(b, shoulder, a, a + 3), box: [[-b.trunk - b.upper - b.fore - 16, 0], [0, b.trunk * .7 + b.upper + b.fore + 18]] };
  },
  'cuban-press': Object.assign((b, t) => {   // 正面：上臂往兩旁抬平、前臂垂著（稻草人） → 上臂不動，前臂往上轉到朝天 → 推過頭 → 原路回來
    const y = standY(b), c1 = ease(t, 0, .25) - ease(t, .75, 1), c2 = ease(t, .25, .5) - ease(t, .5, .75), a = 90 + 68 * c2, r = a * RADF;
    return frontPose(b, { arms: [-1, 1].map(d => { const el = [d * (b.shoulders / 2 + b.upper * Math.sin(r)), y - b.upper * Math.cos(r)]; return { pts: [el, [el[0] - d * 9 * c2, el[1] - b.fore * Math.cos(Math.PI * c1) * .98]] }; }), dumb: [0, 1] });
  }, { loop: true }),
  'renegade-row': Object.assign((b, t) => {   // 兩手撐在兩個壺鈴的握把上、身體像伏地挺身一樣打直：一手撐著，另一手把壺鈴拉到腰旁邊
    const H = 21, A = (b.upper + b.fore) * .985, q = bodyLine(b, H + A), s = q.shoulder, hand2 = [s[0] + 11, H], hand = mixP([s[0] + 1, H], add(mixP(s, q.hip, .34), 2, -7), t), e1 = joint(s, hand, b.upper, b.fore, 1), e2 = joint(s, hand, b.upper, b.fore, -1);
    return { ...q, toes: true, hand2, elbow2: mixP(s, hand2, b.upper / (b.upper + b.fore)), hand, elbow: e1[0] < e2[0] ? e1 : e2, balls: [[s[0] + 11, 9, 9, '#2b2b33']], bars: [[[s[0] + 7, H - 1], [s[0] + 15, H - 1], 2.6]] };
  }, { alt: true }),
  'vertical-swing'(b, t) {   // 兩手握一個啞鈴：屁股往後、啞鈴盪到兩腿中間 → 髖膝踝用力伸直、踮起腳，啞鈴順勢盪過頭
    const j = stand(b, mix(8, 0, t), mix(146, 178, t), mix(60, 0, t)), up = 7 * ease(t, .6, 1), p = {}; for (const k in j) p[k] = add(j[k], 0, up);
    const a = mix(208, 8, t); return { ...p, foot: [p.ankle[0] + b.foot * .62, 0], ...arm(b, p.shoulder, a, a), box: [[0, b.shank + b.thigh + b.trunk + b.upper + b.fore + 26]] };
  },
  'kb-clean-jerk': Object.assign((b, t) => {   // 腿和髖伸直把壺鈴拉到肩膀 → 站直 → 膝蓋微彎、上身保持直 → 伸直腿把壺鈴頂過頭 → 放回來
    const c = ease(t, 0, .22) - ease(t, .82, 1), d = ease(t, .25, .33) - ease(t, .33, .4), p = ease(t, .34, .5) - ease(t, .6, .8), j = stand(b, mix(mix(14, 2, c), 13, d), mix(mix(122, 176, c), 142, d), mix(mix(54, 2, c), 2, d)), s = j.shoulder, low = arm(b, s, 180, 178).hand, rack = add(s, 11, -9);
    return { ...j, ...overTop(b, s, mixP(low, rack, ease(c, .15, 1)), [s[0] + 3, s[1] + (b.upper + b.fore) * .97], p) };
  }, { loop: true }),
  'kb-snatch'(b, t) {   // 壺鈴先盪到兩腿後面 → 髖用力往前頂，手打直一口氣把壺鈴盪過頭鎖住
    const j = stand(b, mix(8, 1, t), mix(138, 177, t), mix(62, 0, t)), a = mix(212, 3, t); return { ...j, ...arm(b, j.shoulder, a, a), both: true };
  },
  'stance-push'(b, t) {   // 屈膝、屁股往後的預備姿勢、兩手在胸前接住球 → 馬上把球推回去給夥伴
    const j = stand(b, mix(20, 10, t), mix(118, 150, t), mix(34, 18, t)), s = j.shoulder; return { ...j, ...reach(b, s, mixP(add(s, 13, -12), add(s, (b.upper + b.fore) * .96, -3), t)) };
  },
  'staggered-slam'(b, t) {   // 兩腳前後站、一手拿球舉過頭、身體伸直 → 用力把球往前面的地上砸
    const L = b.thigh + b.shank, ankle = [18, 0], ankle2 = [-20, 6], hip = [mix(0, -6, t), mix(L * .965, L * .78, t)], shoulder = go(hip, b.trunk, mix(-3, 56, t)), a = mix(4, 158, t), hand = mixP(arm(b, shoulder, a, a - 6).hand, [ankle[0] + 34, 12], ease(t, .3, 1));
    return { ankle, knee: kneeOf(b, ankle, hip), hip, shoulder, ankle2, knee2: knee2Of(b, hip, ankle2), toe2: [ankle2[0] + 14, 0], ...reach(b, shoulder, hand), box: [[0, L + b.trunk + b.upper + b.fore + 16]] };
  },
  'leg-over-press'(b, t) {   // 躺在地上兩腿伸直、推的那一邊的腿跨在另一腿上：手肘碰地，再把壺鈴推直
    const q = supine(b), s = q.shoulder, L = b.thigh + b.shank, ankle2 = [q.hip[0] + L * .99, 5], ankle = [q.hip[0] + L * .95, 15], hand = mixP([s[0] + 14, s[1] + b.fore * .96], [s[0] + 2, s[1] + (b.upper + b.fore) * .985], t), e1 = joint(s, hand, b.upper, b.fore, 1), e2 = joint(s, hand, b.upper, b.fore, -1);
    return { ...q, ankle, knee: knee2Of(b, q.hip, ankle), ankle2, knee2: knee2Of(b, q.hip, ankle2), foot: add(ankle, 3, 11), toe2: add(ankle2, 3, 11), hand, elbow: e1[1] < e2[1] ? e1 : e2 };
  },
  /* 第二十六批：正面看的 */
  'side-bend'(b, t) {   // 一手拿啞鈴、一手扠腰站直：只從腰往沒拿啞鈴的那一邊彎
    const y = standY(b), T = 30 * t, W = tip(b, T, 0, y), A = W([-b.shoulders / 2, y]), X = -27, h = [X, A[1] - Math.sqrt(((b.upper + b.fore) * .98) ** 2 - (A[0] - X) ** 2)]; return frontPose(b, { spread: 13, lean: { tilt: T }, arms: [{ pts: [mixP(A, h, .52), h] }, akimbo(b, 1, y, W)], dumb: [0] });
  },
  'bar-side-bend'(b, t) {   // 槓扛在背上站直：只從腰往旁邊彎
    const y = standY(b), T = 26 * t, W = tip(b, T, 0, y); return frontPose(b, { spread: 13, lean: { tilt: T }, arms: [-1, 1].map(d => onBar(b, d, y, W)), lines: barOnBack(y, W), back: true });
  },
  'standing-side-stretch'(b, t) {   // 一手扠腰、另一手舉高彎到頭後面：身體往扠腰那一邊彎
    const y = standY(b), T = 28 * t, W = tip(b, T, 0, y), s2 = b.shoulders / 2; return frontPose(b, { spread: 16, lean: { tilt: T }, arms: [{ pts: [W([-s2 + 1, y + b.upper * .95]), W([-2, y + 20])] }, akimbo(b, 1, y, W)] });
  },
  'pulley-side-bend'(b, t) {   // 站在高滑輪旁邊，把手拉到肩膀旁、手肘貼著身體不動：腰往滑輪那一邊縮
    const y = standY(b), T = mix(-8, 24, t), W = tip(b, T, 0, y), s2 = b.shoulders / 2, P = [70, y + 52];
    return withLines(frontPose(b, { spread: 11, lean: { tilt: T }, arms: [akimbo(b, -1, y, W), { pts: [W([s2 + 5, y - b.upper + 2]), W([s2 + 11, y + 2])] }], pulleys: [P] }), h => ({ lines: [post(84, y + 58), { pts: [[84, y + 56], [70, y + 56]], c: 'wood', w: 4 }, { pts: [h[1], P] }] }));
  },
  'side-neck-stretch'(b, t) {   // 肩膀放鬆，頭慢慢往旁邊歪，手輕輕扶著頭幫忙
    const y = standY(b), s2 = b.shoulders / 2, n = 28 * t, q = tip(b, n, 0, y + 5 + b.trunk), h = q([-8, y + 28]);
    return frontPose(b, { nod: n, over: 'head', arms: [[7], { pts: [[s2 + 11, y + 31 - 9 * t], h] }] });
  },
  'neck-side-press'(b, t) {   // 手掌貼著頭的側邊：頭往手的方向用力、手頂住，頭不動
    const y = standY(b), s2 = b.shoulders / 2; return frontPose(b, { over: 'head', nod: -2.5 * t, arms: [{ pts: [[-(s2 + mix(13, 17, t)), y + mix(5, 1, t)], [-10.5, y + 20]] }, [7]] });
  },
  'chest-squeeze'(b, t) {   // 手肘彎 90 度、兩手掌在胸前合起來互相用力推
    const y = standY(b), s2 = b.shoulders / 2; return frontPose(b, { over: true, arms: [-1, 1].map(d => ({ pts: [[d * mix(s2 + 13, s2 + 7, t), y - mix(23, 19, t)], [d * 3.2, y - 14]] })) });
  },
  'triceps-side-stretch'(b, t) {   // 一手橫過胸前搭到另一邊肩膀後面，另一手扶著手肘往身體壓
    const y = standY(b), s2 = b.shoulders / 2, e = [mix(14, 1, t), y - 10]; return frontPose(b, { over: true, dim: 0, arms: [{ pts: [[-(s2 + 9), y - 22], add(e, 1, -4)] }, { pts: [e, [mix(-9, -s2 - 2, t), mix(y - 2, y + 2, t)]] }] });
  },
  'wrist-pull'(b, t) {   // 一手橫過身體，另一手抓住它的手腕：慢慢拉直、抬到肩膀高
    const y = standY(b), s2 = b.shoulders / 2, h = mixP([4, y - b.trunk + 6], [s2 + 18, y - 5], t); return frontPose(b, { over: true, dim: 1, arms: [{ pts: [mixP([-s2 - 3, y - 26], [2, y - 7], t), h] }, { pts: [mixP([s2 + 9, y - 25], [s2 + 20, y - 24], t), add(h, -2, -1)] }] });
  },
  'elbow-circles': Object.assign((b, t) => {   // 兩手放在肩膀上、手肘往兩旁抬平：手肘慢慢畫圓
    const y = standY(b), s2 = b.shoulders / 2, w = 2 * Math.PI * t; return frontPose(b, { over: true, arms: [-1, 1].map(d => ({ pts: [[d * (s2 + 18 + 7 * Math.cos(w)), y - 3 + 11 * Math.sin(w)], [d * (s2 - 1), y + 1]] })) });
  }, { loop: true }),
  'shoulder-circles': Object.assign((b, t) => {   // 手放鬆垂著，肩膀往前、往上、往後、往下慢慢繞圈
    const j = tall(b), w = 2 * Math.PI * t, s = add(j.shoulder, 3.3 * Math.cos(w), 3.3 * Math.sin(w)); return { ...j, shoulder: s, ...arm(b, s, 180, 176), head: [-3.3 * Math.sin(w), -3.3 * Math.cos(w)] };
  }, { loop: true }),
  'wide-upright-row'(b, t) {   // 啞鈴在大腿兩側：手肘帶頭往外往上抬，啞鈴沿著身體兩側拉到下巴附近，手肘一直比手高
    const y = standY(b), s2 = b.shoulders / 2; return frontPose(b, { arms: armsTo(b, y, d => armPts(b, y, d, 9, -4), d => [[d * (s2 + b.upper * .96), y + 7], [d * (s2 + 18), y - 12]], t), dumb: [0, 1] });
  },
  'front-to-side-raise': Object.assign((b, t) => {   // 啞鈴先往前抬到肩膀高（朝著我們）→ 往兩旁打開 → 慢慢放下
    const y = standY(b), s2 = b.shoulders / 2, D = d => armPts(b, y, d, 8, 2), F = d => [[d * (s2 - 1), y - 7], [d * (s2 - 2), y - 4]], S = d => armPts(b, y, d, 86, 3), k = Math.min(2, Math.floor(t * 3)), u = ease(t * 3 - k, 0, 1), P = [D, F, S, D];
    return frontPose(b, { arms: armsTo(b, y, P[k], P[k + 1], u), dumb: [0, 1], over: (k === 0 && u > .3) || (k === 1 && u < .6) });
  }, { loop: true }),
  'band-external-rotation': (b, t) => rotator(b, t, { X: -72, out: true, band: true }),      // 上臂貼著身體、手肘 90 度：前臂從肚子前面往外轉
  'cable-external-rotation': (b, t) => rotator(b, t, { X: -72, out: true }),
  'band-internal-rotation': (b, t) => rotator(b, t, { X: 84, band: true }),                  // 前臂從外面往肚子前面轉
  'cable-internal-rotation': (b, t) => rotator(b, t, { X: 84, sit: true }),
  'cable-leg-cross'(b, t) {   // 側面對低滑輪，繩子扣在內側的腳踝：腿打直，從旁邊往內收、越過站著的那隻腳前面
    const y = standY(b), hipY = y - b.trunk, g = mix(27, -19, t) * RADF, kn = [6 + b.thigh * Math.sin(g), hipY - b.thigh * Math.cos(g)], ft = [kn[0] + b.shank * Math.sin(g), kn[1] - b.shank * Math.cos(g)], X = b.shoulders / 2 + 46;
    return frontPose(b, { legs: [null, [[6, hipY], kn, ft, [ft[0] + 6, ft[1]]]], arms: [akimbo(b, -1, y), { pts: [[b.shoulders / 2 + 20, y - 20], [X - 2, y - 24]] }], lines: [post(X, y + 10), { pts: [add(ft, 3, 4), [X, 5]] }], pulleys: [[X, 5]] });
  },
  'smith-one-arm-row'(b, t) {   // 史密斯機：一手寬握槓，手肘往外往上抬到上臂水平，另一手放開
    const y = standY(b), s2 = b.shoulders / 2, L = armPts(b, y, 1, 12, 0), A = [mixP(L[0], [s2 + b.upper * .98, y + 2], t), mixP(L[1], [s2 + 17, y - b.fore * .75], t)];
    return withLines(frontPose(b, { spread: 11, arms: [{ pts: [[-(s2 + 11), y - 25], [-2, y - 32]] }, { pts: A }] }), h => ({ lines: [post(-60, y + 44), post(66, y + 44), { pts: [[-60, h[1][1]], [66, h[1][1]]], w: 3.4 }] }));
  },
  'side-split-squat'(b, t) {   // 槓扛在背上、兩腳站很開：往一邊的腳蹲下去，另一腳幾乎打直
    const Lg = b.thigh + b.shank, x = 20 * t, fx = [-34, 41], H = Math.min(Math.sqrt((Lg * .995) ** 2 - (x - 6 - fx[0]) ** 2), Math.sqrt((Lg * .995) ** 2 - (x + 6 - fx[1]) ** 2)), y = H + b.trunk, W = tip(b, 4 * t, x, y),
      leg = (d, f) => { const h = [x + d * 6, H], a = joint(h, [f, 0], b.thigh, b.shank, 1), z = joint(h, [f, 0], b.thigh, b.shank, -1); return [h, a[0] * d > z[0] * d ? a : z, [f, 0], [f + d * 7, -.6]]; };
    return frontPose(b, { drop: Lg, shYTo: y, legs: [leg(-1, fx[0]), leg(1, fx[1])], lean: { tilt: 4 * t, x }, arms: [-1, 1].map(d => onBar(b, d, y, W)), lines: barOnBack(y, W), back: true });
  },
  'windmill': (b, t) => windmill(b, t),                       // 一手把壺鈴撐在頭上，屁股往壺鈴那邊推，身體往另一邊彎到手碰到腳邊
  'windmill-back': (b, t) => windmill(b, t, 'back'),          // 另一手放在背後
  'windmill-double': (b, t) => windmill(b, t, 'double'),      // 另一手去拿腳邊地上的壺鈴
  'band-crossover'(b, t) {   // 彈力帶繞在身後的柱子上，兩手往旁邊張開：手打直，往身體前面合起來
    const y = standY(b), s2 = b.shoulders / 2, front = t >= .5; return withLines(frontPose(b, { arms: armsTo(b, y, d => armPts(b, y, d, 88, 3), d => [[d * (s2 + 3), y - 18], [d * 5, y - 14]], t), over: front, back: !front }), h => ({ lines: [...rack(y), ...h.map((q, i) => ({ pts: front ? [q, [(i ? 1 : -1) * (s2 + 4), y - 18], [(i ? 1 : -1) * (s2 + 5), y - 5]] : [q, [0, y - 20]], c: 'band' }))] }));
  },
  'band-back-fly'(b, t) {   // 從背後看：面對柱子，兩手往前伸直抓著彈力帶 → 手打直，往兩旁往後拉開成一直線
    const y = standY(b), s2 = b.shoulders / 2; return withLines(frontPose(b, { rear: true, arms: armsTo(b, y, d => [[d * (s2 + 1), y - 9], [d * 9, y - 12]], d => armPts(b, y, d, 88, 2), t), back: true }), h => ({ lines: [...rack(y), ...h.map(q => ({ pts: [q, [0, y - 20]], c: 'band' }))] }));
  },
  'monster-walk': Object.assign((b, t) => {   // 正面：兩腳踝、兩膝蓋各套一條彈力帶，腳保持跟肩膀一樣寬、膝蓋微彎，左右腳一小步一小步往前走
    const w = 2 * Math.PI * t, L = b.thigh + b.shank, H = L * .965, lift = [Math.max(0, Math.sin(w)) * 10, Math.max(0, -Math.sin(w)) * 10], leg = (d, i) => [[d * 6, H], [d * (15 + lift[i] * .15), H - b.thigh * .97 + lift[i] * .9], [d * 18, lift[i]], [d * 25, lift[i] - .6]], A = [leg(-1, 0), leg(1, 1)], k = 6 * Math.sin(w);
    return frontPose(b, { drop: L, shYTo: H + b.trunk, legs: A, arms: [[24 + k, -62], [24 - k, -62]], over: true, lines: [{ pts: [A[0][1], A[1][1]], c: 'band', w: 3.4 }, { pts: [add(A[0][2], 0, 6), add(A[1][2], 0, 6)], c: 'band', w: 3.4 }] });
  }, { loop: true }),
  'bench-sprint': Object.assign((b, t) => twoSides(t, u => {   // 一腳踩在椅子上：用上面那隻腳蹬起來，空中換腳，換另一腳踩上去
    const H = 30, L = b.thigh + b.shank, k = ease(u, .3, .74), air = airOf(u, .28, .76), dip = ease(u, 0, .18) - ease(u, .18, .32) + .6 * (ease(u, .72, .86) - ease(u, .86, 1)), hip = [1, L * .96 - 8 * dip + 24 * air], a = 30 * (1 - 2 * k);
    return runner(b, hip, 8 + 5 * dip, [mix(23, -14, k), mix(H, 0, k) + 20 * air], [mix(-14, 23, k), mix(0, H, k) + 20 * air], -a, { p1: 6 * air, p2: 6 * air, boxes: [[8, 0, 58, H - .5]] });
  }), { loop: true }),
  'scissors-jump': Object.assign((b, t) => twoSides(t, u => {   // 弓箭步蹲低 → 往上跳、空中前後腳交換 → 換邊落回弓箭步
    const L = b.thigh + b.shank, k = ease(u, .36, .7), air = airOf(u, .32, .76), up = ease(u, .06, .32) - ease(u, .76, 1), F = b.thigh * .92, R = -40, hip = [0, mix(b.shank + 7, L * .9, up) + 26 * air];
    return runner(b, hip, 6, [mix(F, R, k), mix(0, 7, k) + 30 * air], [mix(R, F, k), mix(7, 0, k) + 30 * air], 34 * (2 * k - 1), { p1: 7 * k, p2: 7 * (1 - k) });
  }), { loop: true }),
  'single-leg-butt-kick': Object.assign((b, t) => {   // 單腳站、另一腳膝蓋抬著：跳起來時用跳的那隻腳的腳跟去碰屁股，再落回來
    const L = b.thigh + b.shank, dip = ease(t, 0, .2) - ease(t, .2, .32) + .7 * (ease(t, .8, .9) - ease(t, .9, 1)), air = airOf(t, .3, .8), hip = [0, L * .985 - 11 * dip + 32 * air], k = air ** 1.6, shoulder = go(hip, b.trunk, 4 + 10 * dip), st = kneeOf(b, [0, 0], [0, Math.min(hip[1], L * .985)]), d0 = dirOf([0, Math.min(hip[1], L * .985)], st), s0 = dirOf(st, [0, 0]), pos = a => a < 0 ? a + 360 : a, knee = go(hip, b.thigh, mix(pos(d0), 172, k)), ankle = go(knee, b.shank, mix(pos(s0), 330, k)), knee2 = go(hip, b.thigh, 104), ankle2 = go(knee2, b.shank, 184), a = 176 - 60 * air + 20 * dip;
    return { hip, shoulder, knee, ankle, foot: go(ankle, 11, mix(90, 310, k)), knee2, ankle2, toe2: go(ankle2, 10, 96), ...arm(b, shoulder, a, a - 50), box: [[-58, 0], [44, 0]] };
  }, { loop: true }),
  'single-leg-hop': Object.assign((b, t) => {   // 單腳往前跳過一排角錐，用同一隻腳落地，馬上再跳下一個
    const L = b.thigh + b.shank, P = 84, dip = ease(t, 0, .2) - ease(t, .2, .34) + .7 * (ease(t, .8, .9) - ease(t, .9, 1)), air = airOf(t, .32, .8), x = P * ease(t, .32, .8), hip = [3, L * .97 - 13 * dip + 28 * air], shoulder = go(hip, b.trunk, 8 + 12 * dip), ankle = [-8 * ease(t, .3, .42) + 20 * ease(t, .5, .74) - 12 * ease(t, .8, 1), 30 * air], knee2 = go(hip, b.thigh, 118 - 14 * air), ankle2 = go(knee2, b.shank, 196), a = 190 + 26 * dip - 100 * air;
    return { hip, shoulder, ankle, knee: kneeOf(b, ankle, hip), foot: [ankle[0] + b.foot * .68, ankle[1] - 5 * air], knee2, ankle2, toe2: go(ankle2, 10, 110), ...arm(b, shoulder, a, a - 40), limbs: [-1, 0, 1, 2].flatMap(i => cone(P / 2 + P * i - x)), box: [[-60, 0], [110, 0]] };
  }, { loop: true }),
  'single-leg-lateral-hop': Object.assign((b, t) => {   // 單腳站在角錐旁邊，用同一隻腳往旁邊跳過去，落地馬上再跳回來
    const u = t < .5 ? t / .5 : (t - .5) / .5, x = (t < .5 ? 1 : -1) * 26 * (1 - 2 * ease(u, .3, .8)), air = airOf(u, .3, .8), drop = 16 * (ease(u, 0, .2) - ease(u, .2, .34)) + 9 * (ease(u, .76, .87) - ease(u, .87, 1)), up = 25 * air, L = b.thigh + b.shank, H = L - drop + up, a = 18 + 36 * air;
    return frontPose(b, { drop, up, spread: 6, legs: [legTo(b, -1, H, [-3, up], drop * .4), kneeUp(b, 1, H, 12)], arms: [[a], [a]], lines: [{ pts: [[x - 8, 0], [x, 19], [x + 8, 0]], c: 'wood', w: 4 }], back: true });
  }, { loop: true }),
  'lateral-box-jump': Object.assign((b, t) => {   // 站在箱子旁邊：往旁邊跳上箱子 → 跳下另一邊 → 再跳回來
    const s = t < .5 ? 1 : -1, v = (t % .5) * 2, w = v < .5 ? v / .5 : (v - .5) / .5, k = ease(w, .28, .78), on = v < .5 ? k : 1 - k, x = s * (v < .5 ? 54 * (1 - k) : -54 * k), air = airOf(w, .28, .78), drop = 20 * (ease(w, 0, .18) - ease(w, .18, .32)) + 16 * (ease(w, .72, .86) - ease(w, .86, 1)) + 20 * air, H = 30, a = 16 + 40 * air;
    return frontPose(b, { drop, out: drop * .4, up: H * on + 20 * air, arms: [[a], [a]], lines: [{ pts: [[x - 21, 0], [x + 21, H]], sq: true, c: 'wood' }], back: true, pad: [[-78, 0], [78, 0]] });
  }, { loop: true }),
  'lateral-bound': Object.assign((b, t) => bound(b, t, 52, 12, 30, false), { loop: true }),   // 半蹲，用外側腳往旁邊蹬，跳得越遠越好，另一腳落地後馬上跳回來
  'diagonal-bound': Object.assign((b, t) => bound(b, t, 44, 22, 14, true), { loop: true }),   // 一腳蹬地、另一邊膝蓋往前往上抬高，左右跨過中間的線往前跳
  'side-long-jump': Object.assign((b, t) => {   // 兩腳微蹲 → 身體往旁邊倒、手帶著往旁邊跳最遠 → 兩腳一起落地
    const P = 100, k = ease(t, .3, .76), air = airOf(t, .3, .76), drop = 24 * (ease(t, 0, .18) - ease(t, .2, .34)) + 22 * (ease(t, .72, .84) - ease(t, .86, 1)) + 6, x = P * k, tl = 10 * (ease(t, .1, .34) - ease(t, .5, .78)), d = 12 * airOf(t, .3, .62), L = b.thigh + b.shank, up = 24 * air, H = Math.sqrt(L * L - 64) - drop + up;
    return frontPose(b, { drop: drop - up, up: 0, lean: { tilt: -tl, x: 0 }, legs: [legTo(b, -1, H, [-13 + d, up], drop * .4), legTo(b, 1, H, [13 + d, up], drop * .4)], arms: [[16 + 56 * air], [16 + 20 * air]], lines: [-2, -1, 0, 1].map(i => ({ pts: [[P * i + x - 16, 0], [P * i + x + 16, 0]], c: 'wood', w: 5 })), back: true, pad: [[-70, 0], [70, 0]] });
  }, { loop: true }),
  'box-shuffle': Object.assign((b, t) => boxSide(b, t, { cross: true, air: 15, knee: 0 }), { loop: true }),   // 一腳踩在箱子中間，跳過箱子，換另一腳踩在箱子上，左右來回
  'stride-jump-crossover': Object.assign((b, t) => boxSide(b, t, { cross: true, air: 27, knee: 1 }), { loop: true }),   // 內側腳踩箱子：往上跳最高、另一邊膝蓋抬起，落到箱子另一邊、換腳踩箱子
  'single-leg-stride-jump': Object.assign((b, t) => boxSide(b, t, { cross: false, air: 27, knee: 1 }), { loop: true }),   // 內側腳踩箱子：往上跳最高、另一邊膝蓋抬起，落回原來的位置
  'box-skip': Object.assign((b, t) => {   // 一腳蹬地跳上箱子、單腳落在箱子上 → 抬另一邊膝蓋跳下來、同一隻腳落地 → 跨一步再跳下一個
    const L = b.thigh + b.shank, P = 200, q = keys(t, [[0, { h: [0, L * .94], a: [20, 12], z: [-14, 0], s: -24 }], [.14, { h: [8, L * .95], a: [40, 38], z: [-14, 0], s: 30 }], [.28, { h: [45, L + 34], a: [68, 44], z: [12, 34], s: 34 }], [.38, { h: [74, L * .88 + 30], a: [78, 30], z: [54, 42], s: 10 }], [.5, { h: [88, L * .96 + 30], a: [78, 30], z: [114, 70], s: -34 }], [.64, { h: [124, L + 26], a: [110, 30], z: [150, 54], s: -34 }], [.78, { h: [150, L * .88], a: [154, 0], z: [152, 30], s: -8 }], [.9, { h: [174, L * .94], a: [156, 0], z: [186, 0], s: 10 }], [1, { h: [P, L * .94], a: [P + 20, 12], z: [P - 14, 0], s: -24 }]]), x = q.h[0];
    return runner(b, [0, q.h[1]], 8, add(q.a, -x, 0), add(q.z, -x, 0), q.s, { p1: 6 * (airOf(t, .16, .36) + airOf(t, .52, .76)), p2: Math.min(6, q.z[1] * .2), boxes: [-1, 0, 1].map(i => [58 + P * i - x, 0, 100 + P * i - x, 29.5]).filter(r => r[2] > -100 && r[0] < 130), box: [[-70, 0], [95, 0]] });
  }, { loop: true }),
  'quick-skip': Object.assign((b, t) => twoSides(t, u => {   // 快速墊步跳：同一隻腳踏一步、小跳一下，再換腳，腳離地很低
    const L = b.thigh + b.shank, q = keys(u, [[0, { h: [0, L * .94], a: [-22, 20], z: [2, 0], s: 30 }], [.34, { h: [24, L * .97], a: [42, 34], z: [2, 0], s: -30 }], [.58, { h: [40, L * .97 + 6], a: [60, 38], z: [24, 9], s: -34 }], [.78, { h: [52, L * .94], a: [68, 14], z: [48, 0], s: -32 }], [1, { h: [70, L * .94], a: [72, 0], z: [48, 20], s: -30 }]]), x = q.h[0];
    return runner(b, [0, q.h[1]], 8, add(q.a, -x, 0), add(q.z, -x, 0), q.s, { p1: Math.min(6, q.a[1] * .25), p2: Math.min(6, q.z[1] * .25) });
  }), { loop: true }),
  'bench-jump': Object.assign((b, t) => {   // 站在椅子前面：蹲一下、手往後擺 → 跳過椅子 → 落地膝蓋彎著接住
    const P = 170, H = 30, x = P * ease(t, .28, .78), air = airOf(t, .28, .78), down = ease(t, 0, .18) - ease(t, .18, .32) + .8 * (ease(t, .72, .84) - ease(t, .86, 1)) + .85 * air, j = shift(squatTo(b, Math.min(1, down), 26, 92, 30), 0, 50 * air), a = 180 + 40 * (ease(t, 0, .16) - ease(t, .18, .34)) - 90 * airOf(t, .2, .86);
    return { ...j, foot: [j.ankle[0] + b.foot * .68, Math.max(0, j.ankle[1] - 6 * air)], ...arm(b, j.shoulder, a, a - 10), boxes: [-1, 0, 1].flatMap(i => { const c = P / 2 + P * i - x; return [[c - 15, H - 7, c + 15, H], [c - 11, 0, c - 7, H - 7], [c + 7, 0, c + 11, H - 7]]; }).filter(r => r[2] > -110 && r[0] < 130), box: [[-70, 0], [100, 0]] };
  }, { loop: true }),
  'quick-leap': Object.assign((b, t) => {   // 跳上箱子、膝蓋彎著落穩 → 馬上整個人打直、手舉過頭往前跳下來 → 膝蓋彎著落地
    const P = 190, H = 34, x = 62 * ease(t, .12, .36) + (P - 62) * ease(t, .5, .84), a1 = airOf(t, .12, .36), a2 = airOf(t, .5, .84), on = ease(t, .12, .34) - ease(t, .56, .84), down = .8 * ease(t, 0, .1) - .1 * a1 - .8 * ease(t, .42, .54) + .7 * (ease(t, .82, .92) - ease(t, .93, 1)) + .1 * ease(t, .3, .42) - .1 * ease(t, .42, .54), j = shift(squatTo(b, Math.max(0, Math.min(1, down)), 26, 98, 30), 0, H * on + 25 * a1 + 22 * a2), a = 176 + 30 * ease(t, 0, .1) - 60 * ease(t, .1, .34) + 50 * ease(t, .34, .44) - 160 * ease(t, .42, .64) + 140 * ease(t, .66, .98);
    return { ...j, foot: [j.ankle[0] + b.foot * .68, Math.max(0, j.ankle[1] - 5 * Math.max(a1, a2))], ...arm(b, j.shoulder, a, a - 8), boxes: [-1, 0, 1].map(i => [P * i + 44 - x, 0, P * i + 92 - x, H - .5]).filter(r => r[2] > -120 && r[0] < 130), box: [[-70, 0], [100, 0]] };
  }, { loop: true }),
  'depth-jump-high': Object.assign((b, t) => depthJump(b, t, 34, 58), { loop: true }),   // 從矮箱子落地，兩腳馬上彈起來跳上前面比較高的箱子
  'seated-box-jump': Object.assign((b, t) => {   // 坐在椅子上、啞鈴抱在胸前：往前傾站起來直接跳上箱子 → 一腳一腳往後踩下來、坐回去
    const L = b.thigh + b.shank, H = 30, X = 62, B = -b.thigh * .94, sit = { h: [B, b.shank + 5], a: [0, 0], z: [0, 0], n: 4 }, up = { h: [X, H + L * .985], a: [X, H], z: [X, H], n: 2 }, q = keys(t, [[0, sit], [.12, { h: [B * .85, b.shank + 7], a: [0, 0], z: [0, 0], n: 38 }], [.25, { h: [2, L * .96], a: [0, 0], z: [0, 0], n: 14 }], [.37, { h: [34, L * .8 + 48], a: [36, 48], z: [36, 48], n: 20 }], [.47, { h: [X - 18, H + L * .62], a: [X, H], z: [X, H], n: 32 }], [.58, up], [.7, { h: [36, L * .96], a: [X, H], z: [18, 0], n: 12 }], [.8, { h: [8, L * .97], a: [2, 2], z: [6, 0], n: 8 }], [.85, { h: [0, L * .95], a: [0, 0], z: [0, 0], n: 14 }], [1, sit]]), S = b.shank - 4;
    const { elbow2, hand2, ...j } = runner(b, q.h, q.n, q.a, q.z, 0), hand = go(go(j.shoulder, 17, q.n + 180), 19, q.n + 90);
    return { ...j, hand, elbow: lowOf(b, j.shoulder, hand), boxes: [[B - 22, S - 7, B + 20, S], [B - 18, 0, B - 13, S - 7], [B + 11, 0, B + 16, S - 7], [X - 14, 0, X + 32, H - .5]] };
  }, { loop: true }),
  'kneeling-jump-squat': Object.assign((b, t) => {   // 跪坐在腳跟上 → 髖部用力往上跳，兩腳踩回地面變成深蹲 → 站起來 → 一腳一腳跪回去
    const L = b.thigh + b.shank, S = [-b.shank, 4], kn = d => go([0, 5], b.thigh, d), sit = { h: kn(-77), a: S, z: S, n: 16, i: 0, o: 0 }, q = keys(t, [[0, sit], [.2, { h: kn(-3), a: S, z: S, n: 6, i: 0, o: 0 }], [.33, { h: [-14, b.thigh + 18], a: [0, 15], z: [0, 15], n: 24, i: 1, o: 1 }], [.41, { h: [-b.thigh * .72, b.shank * .86], a: [0, 0], z: [0, 0], n: 36, i: 1, o: 1 }], [.58, { h: [0, L * .985], a: [0, 0], z: [0, 0], n: 2, i: 1, o: 1 }], [.64, { h: [0, L * .985], a: [0, 0], z: [0, 0], n: 2, i: 1, o: 1 }], [.78, { h: kn(-1), a: [10, 0], z: S, n: 8, i: 1, o: 0 }], [.88, { h: kn(-3), a: S, z: S, n: 6, i: 0, o: 0 }], [1, sit]]), toe = (a, k) => [a[0] + mix(-9, b.foot * .68, k), Math.max(1, a[1] - 3 * (1 - k))];
    const { elbow2, hand2, ...j } = runner(b, q.h, q.n, q.a, q.z, 0);
    return { ...j, foot: toe(j.ankle, q.i), toe2: toe(j.ankle2, q.o), box: [[-b.shank - 20, 0], [40, 0]] };
  }, { loop: true }),
  'kneeling-arm-drill': Object.assign((b, t) => twoSides(t, u => {   // 單腳跪著，兩手像跑步一樣前後擺
    const k = 2 * ease(u, 0, 1) - 1, hip = [0, b.thigh + 5], shoulder = go(hip, b.trunk, 3), a = 180 + 48 * k, z = 180 - 48 * k, B = v => 84 + 14 * (v - 180) / -48, A = arm(b, shoulder, a, a - B(a)), Z = arm(b, shoulder, z, z - B(z));
    return { hip, shoulder, ...A, elbow2: Z.elbow, hand2: Z.hand };
  }, j => ({ ...j, knee: [b.thigh * .97, b.shank * .99], ankle: [b.thigh * .97, 0], foot: [b.thigh * .97 + b.foot * .7, 0], knee2: [0, 5], ankle2: [-b.shank, 4], toe2: [-b.shank - 8, 1], box: [[-b.shank - 20, 0], [b.thigh * .97 + b.foot + 12, 0]] })), { loop: true }),
  'wall-drill': Object.assign((b, t) => {   // 手撐著牆、身體斜成一直線，快速把一邊膝蓋抬高，再用力往下踩，左右輪流
    const L = b.thigh + b.shank, A = 36, ankle = [0, 3], hip = go(ankle, L * .99, A), shoulder = go(hip, b.trunk, A), W = shoulder[0] + (b.upper + b.fore) * .86, hand = [W - 3, shoulder[1] + 6], knee2 = go(hip, b.thigh, mix(180 + A, 104, t)), ankle2 = go(knee2, b.shank, mix(180 + A, 206, t) + 52 * Math.sin(Math.PI * t));
    return { hip, shoulder, ankle, knee: kneeOf(b, ankle, hip), foot: [b.foot * .62, 0], hand, elbow: lowOf(b, shoulder, hand), knee2, ankle2, toe2: go(ankle2, 11, mix(104, 120, t) + 30 * Math.sin(Math.PI * t)), boxes: [[W, 0, W + 9, shoulder[1] + 46]] };
  }, { alt: true }),
  'claw-run': Object.assign((b, t) => walkOn(b, t, { amp: 36, bend: 112, lean: 7, arm: 42, elbow: 88, air: 7 }), { loop: true }),   // 跑步：腳往後時腳跟勾到屁股，再往前抬、往下扒地
  'carioca': Object.assign((b, t) => {   // 側著走：後面那隻腳抬高膝蓋、從後面跨過去，另一腳再往旁邊踏
    const L = b.thigh + b.shank, P = 46, H = L * .97, q = keys(t, [[0, { h: [0, H], a: [-14, 0], k: [-12, b.shank], z: [14, 0], s: 0 }], [.26, { h: [10, H + 1], a: [30, b.thigh * .92], k: [29, H - 1], z: [14, 0], s: 1 }], [.52, { h: [22, H], a: [33, 0], k: [29, b.shank], z: [14, 0], s: .2 }], [.76, { h: [35, H], a: [33, 0], k: [34, b.shank], z: [42, 13], s: 0 }], [1, { h: [P, H], a: [P - 14, 0], k: [P - 12, b.shank], z: [P + 14, 0], s: 0 }]]), x = q.h[0], A = add(q.a, -x, 0), Z = add(q.z, -x, 0);
    return frontPose(b, { drop: L, shYTo: q.h[1] + b.trunk, legs: [[[-6, q.h[1]], add(q.k, -x, 0), A, add(A, -4, -.6)], legTo(b, 1, q.h[1], Z, 2)], arms: [[62 + 20 * q.s, 40], [62 + 20 * q.s, 40]], lines: [-2, -1, 0, 1, 2].map(i => ({ pts: [[P * i - x - 7, 0], [P * i - x + 7, 0]], c: 'wood', w: 5 })), back: true });
  }, { loop: true }),
  'drop-push-up': Object.assign((b, t) => {   // 手撐在兩個矮箱子上 → 手離開箱子落到地上、手肘彎著接住 → 用力推起來、手回到箱子上
    return dropPush(b, t, 0, 24, 2, true);
  }, { loop: true }),
  'incline-depth-push-up': Object.assign((b, t) => dropPush(b, t, 32, 2, 17, false), { loop: true }),   // 腳在箱子上、手撐地：放低後把身體推離地面，手落到兩旁的踏板上，再推回來
  'sledgehammer': Object.assign((b, t) => {   // 前後腳站在輪胎前面：把大錘舉過頭 → 用力往下砸在輪胎上，再拉回來
    const q = keys(t, [[0, { c: 0, h: 92, e: 8, s: 7, x: 0 }], [.3, { c: -8, h: 26, e: -38, s: 42, x: 0 }], [.42, { c: -8, h: 26, e: -38, s: 42, x: 0 }], [.56, { c: 20, h: 70, e: 34, s: 20, x: 0 }], [.69, { c: 52, h: 158, e: 97, s: 7, x: 0 }], [.76, { c: 52, h: 158, e: 96, s: 7, x: 0 }], [.86, { c: 34, h: 128, e: 80, s: 7, x: 0 }], [1, { c: 0, h: 92, e: 8, s: 7, x: 0 }]]), L = b.thigh + b.shank, hip = [-4 - q.c * .16, L * .95 - q.c * .32], shoulder = go(hip, b.trunk, q.c), R = b.upper + b.fore, hand = go(shoulder, R * .8, q.h), n = q.e, hand2 = go(hand, q.s, n), head = go(hand, 74, n), f2 = joint(shoulder, hand2, b.upper, b.fore, -1);
    return { hip, shoulder, ankle: [18, 0], knee: kneeOf(b, [18, 0], hip), foot: [18 + b.foot * .7, 0], ankle2: [-20, 0], knee2: knee2Of(b, hip, [-20, 0]), toe2: [-20 + b.foot * .7, 0], hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), hand2, elbow2: f2, limbs: [{ pts: [go(hand, 6, n + 180), head], w: 3.4 }], bars: [[go(head, 9, n + 90), go(head, 9, n - 90), 9], [[92, 12], [158, 12], 24]], box: [[-40, 0], [170, 0], [-30, 210]] };
  }, { loop: true }),
  'battling-ropes': Object.assign((b, t) => {   // 膝蓋微彎、兩手各抓一條粗繩，左右輪流快速往上甩到肩膀高，繩子像波浪
    const j = squatTo(b, .42, 24, 104, 24), w = 2 * Math.PI * (3 * t + .04), s = j.shoulder, R = b.upper + b.fore, at = p => { const k = .5 + .5 * Math.sin(w + p); return go(s, R * mix(.8, .9, k), mix(158, 96, k)); }, hand = at(0), hand2 = at(Math.PI), rope = (h, p) => Array.from({ length: 64 }, (_, i) => { const u = i / 63; return [mix(h[0], 250, u), mix(h[1], 3, Math.min(1, u * 1.5) ** .6) * (1 - u) + 3 * u + 15 * Math.sin(w + p - u * 20) * Math.min(1, u * 5) * (1 - u) + 6 * Math.min(1, u * 5) * (1 - u)]; }).map(q => [q[0], Math.max(2.5, q[1])]);
    return { ...j, hand, elbow: lowOf(b, s, hand), hand2, elbow2: lowOf(b, s, hand2), limbs: [{ pts: rope(hand2, Math.PI), w: 4 }, { pts: rope(hand, 0), w: 4 }], box: [[250, 0]] };
  }, { loop: true }),
  'alt-hang-clean': Object.assign((b, t) => twoSides(t, u => {   // 兩手各一個壺鈴：肩上的先放下來懸著，再把另一個拉到肩膀，輪流
    const d = ease(u, .1, .32) - ease(u, .4, .58), j = hipStand(b, .85 * d), s = j.shoulder, low = arm(b, s, 180, 178).hand, r = rackOf(s);
    return { ...j, ...both2(armTo(b, s, mixP(r, low, ease(u, .02, .3))), armTo(b, s, mixP(low, r, ease(u, .44, .76)))), both: true };
  }), { loop: true, sec: 4.4 }),
  'switch-clean': Object.assign((b, t) => twoSides(t, u => {   // 兩手各一個壺鈴：一個放下來的同時，把另一個拉到肩膀
    const d = ease(u, .08, .4) - ease(u, .42, .66), j = hipStand(b, .7 * d), s = j.shoulder, low = arm(b, s, 180, 178).hand, r = rackOf(s), k = ease(u, .18, .72);
    return { ...j, ...both2(armTo(b, s, mixP(r, low, k)), armTo(b, s, mixP(low, r, k))), both: true };
  }), { loop: true }),
  'bottoms-up-clean'(b, t) {   // 壺鈴先盪到兩腿後面 → 髖往前頂把壺鈴帶到肩膀，底朝上停住
    const j = hipStand(b, 1 - t), s = j.shoulder, back = arm(b, s, 208, 208).hand, hand = mixP(mixP(back, [s[0] + 30, s[1] - 42], Math.min(1, t * 2)), [s[0] + 17, s[1] - 6], ease(t, .4, 1));
    return { ...j, ...armTo(b, s, hand), kbs: [[...hand, mix(-26, 180, ease(t, .3, .95)), t < .3]] };
  },
  'deep-floor-press'(b, t) {   // 躺在地上，推的那一邊膝蓋彎著、跨過身體中間，手肘碰地再把壺鈴推直
    const q = supine(b), s = q.shoulder, L = b.thigh + b.shank, ankle2 = [q.hip[0] + L * .99, 5], ankle = [q.hip[0] + b.thigh * .82, 2], hand = mixP([s[0] + 12, s[1] + b.fore * .9], [s[0] + 2, s[1] + (b.upper + b.fore) * .985], t), e1 = joint(s, hand, b.upper, b.fore, 1), e2 = joint(s, hand, b.upper, b.fore, -1);
    return { ...q, ankle, knee: knee2Of(b, q.hip, ankle), foot: add(ankle, 11, -2), ankle2, knee2: knee2Of(b, q.hip, ankle2), toe2: add(ankle2, 3, 11), hand, elbow: e1[1] < e2[1] ? e1 : e2 };
  },
  'figure-8': Object.assign((b, t) => {   // 正面：兩腳張開、屁股往後彎腰，壺鈴從兩腿中間繞到腿外面再換手，走 8 字
    const w = -2 * Math.PI * t, bt = b.trunk * .68, L = b.thigh + b.shank, H = L * .78, sh = H + bt, x = 31 * Math.sin(w), z = Math.sin(2 * w), y = b.shank * .62 + 16, s2 = b.shoulders / 2, back = z < 0, near = d => d * x > -2 ? [x, y + 3] : [d * 4, y + 6];
    return frontPose(b, { drop: L, shYTo: sh, bt, over: !back, legs: [legTo(b, -1, H, [-22, 0], 9), legTo(b, 1, H, [22, 0], 9)], arms: [-1, 1].map(d => { const S = [d * s2, sh], h = near(d); return { pts: [joint(S, h, b.upper, b.fore, d), h] }; }), kbs: [[x, y, -x * .4, back]], pad: [[-46, 0], [46, 0]] });
  }, { loop: true }),
  'pirate-ship': Object.assign((b, t) => {   // 正面：兩腳張開，兩手抓一個壺鈴，從一邊盪到頭的高度，落下來再盪到另一邊
    const c = Math.cos(2 * Math.PI * t), k = Math.sign(c) * Math.abs(c) ** .7, y = Math.sqrt((b.thigh + b.shank) ** 2 - 18 ** 2) + b.trunk, a = 112 * k, s2 = b.shoulders / 2, hand = [Math.sin(a * RADF) * (b.upper + b.fore) * .84, y - 2 - Math.cos(a * RADF) * (b.upper + b.fore) * .84 - 2];
    return frontPose(b, { spread: 24, over: true, lean: { tilt: 5 * k, x: 0 }, arms: [-1, 1].map(d => { const S = tip(b, 5 * k, 0, y)([d * s2, y]), D = Math.hypot(hand[0] - S[0], hand[1] - S[1]), R = (b.upper + b.fore) * .985, e = D >= R ? mixP(S, hand, b.upper / (b.upper + b.fore)) : [1, -1].map(v => joint(S, hand, b.upper, b.fore, v)).sort((m, n) => m[1] - n[1])[0]; return { pts: [e, hand] }; }), kbs: [[...hand, a]], pad: [[-74, 0], [74, 0]] });
  }, { loop: true }),
  'bent-press': Object.assign((b, t) => {   // 壺鈴在肩膀旁邊：上身往另一邊側彎到手碰地，手臂一直垂直、手肘推直 → 站直、壺鈴在頭上 → 放回肩膀
    const T = 82 * (ease(t, .06, .42) - ease(t, .5, .78)), p = ease(t, .06, .42) - ease(t, .84, .98), y = Math.sqrt((b.thigh + b.shank) ** 2 - 20 ** 2) + b.trunk, dip = 14 * T / 82, hipY = y - b.trunk - dip, x = -9 * T / 82, W = tip(b, T, x, y - dip), s2 = b.shoulders / 2, L = b.upper + b.fore, A = W([-s2, y - dip]), B = W([s2, y - dip]), up = mixP([A[0] - 9, A[1] - 3], [A[0], A[1] + L * .998], p), dn = [B[0] + mix(7, 0, T / 82), Math.max(3, B[1] - L * .97)], LL = b.thigh + b.shank;
    const leg = d => [[x + d * 6, hipY], [x * .5 + d * (6 + 16 * b.thigh / LL + dip * .6), hipY * b.shank / LL], [d * 24, 0], [d * 31, -.6]];
    return frontPose(b, { spread: 26, drop: LL, shYTo: y - dip, legs: [leg(-1), leg(1)], lean: { tilt: T, x }, nod: -.3 * T, arms: [{ pts: [(e => e[0][1] < e[1][1] ? e[0] : e[1])([1, -1].map(v => joint(A, up, b.upper, b.fore, v))), up] }, { pts: [mixP(B, dn, .5), dn] }], pad: [[b.trunk + 24, hipY + b.trunk + L + 26]], kbs: [[...up, mix(-60, -100, p)]] });
  }, { loop: true, sec: 5 }),
  'get-up-lunge': Object.assign((b, t) => getUp(b, t, true), { loop: true, sec: 8 }),   // 土耳其起立：坐起來 → 單膝跪 → 站起來，壺鈴一直舉著，再照原路躺回去
  'get-up-squat': Object.assign((b, t) => getUp(b, t, false), { loop: true, sec: 8 }),   // 土耳其起立：坐起來 → 兩腳蹲著 → 站起來
  'lunge-pass': Object.assign((b, t) => twoSides(t, u => {   // 往前跨弓箭步蹲低，壺鈴從前腿下面換到另一手，再站回來
    const L = b.thigh + b.shank, F = b.thigh * 1.0, q = keys(u, [[0, { h: [0, L * .985], z: [0, 0], a: [-3, 0], p: 0, n: 2 }], [.34, { h: [F * .42, b.shank + 7], z: [F * .42 + b.thigh * .95, 0], a: [F * .42 - 38, 7], p: 7, n: 12 }], [.62, { h: [F * .42, b.shank + 7], z: [F * .42 + b.thigh * .95, 0], a: [F * .42 - 38, 7], p: 7, n: 12 }], [.96, { h: [0, L * .985], z: [-3, 0], a: [0, 0], p: 0, n: 2 }], [1, { h: [0, L * .985], z: [-3, 0], a: [0, 0], p: 0, n: 2 }]]), j = runner(b, q.h, q.n, q.a, q.z, 0, { p1: q.p }), s = j.shoulder, R = b.upper + b.fore, hang = add(s, 0, -R * .97), un = [q.h[0] + 24, q.h[1] - 16], d = ease(u, .1, .36) - ease(u, .6, .9), to = mixP(hang, un, d), k = ease(u, .44, .54);
    return { ...j, ...both2(armTo(b, s, to), armTo(b, s, add(to, 2, 0))), kbs: [[to[0] + 1, to[1], 0, k > .5]], box: [[-44, 0], [70, 0]] };
  }, j => j), { loop: true, sec: 5 }),
  'kb-split-snatch': Object.assign((b, t) => {   // 單手：蹲下去抓壺鈴 → 一口氣拉過頭，落成一腳前一腳後 → 站直、腳收回來 → 放下來
    const L = b.thigh + b.shank, R = b.upper + b.fore, q = keys(t, [[0, { h: [-24, L * .6], a: [0, 0], z: [0, 0], n: 50, p: 0, c: 0 }], [.2, { h: [0, L * .985], a: [0, 0], z: [0, 0], n: 2, p: 0, c: .45 }], [.36, { h: [0, L * .7], a: [34, 0], z: [-34, 7], n: 4, p: 7, c: 1 }], [.5, { h: [0, L * .7], a: [34, 0], z: [-34, 7], n: 4, p: 7, c: 1 }], [.66, { h: [0, L * .985], a: [0, 0], z: [0, 0], n: 2, p: 0, c: 1 }], [.72, { h: [0, L * .985], a: [0, 0], z: [0, 0], n: 2, p: 0, c: 1 }], [1, { h: [-24, L * .6], a: [0, 0], z: [0, 0], n: 50, p: 0, c: 0 }]]), j = runner(b, q.h, q.n, q.a, q.z, 0, { p2: q.p }), s = j.shoulder, a = mix(180, 2, q.c), r = R * mix(.97, .998, q.c) * (1 - .22 * Math.sin(Math.PI * q.c));
    return { ...j, ...both2(armTo(b, s, go(s, r, a), -1), arm(b, s, 204, 196)) };
  }, { loop: true }),
  'open-palm-clean': Object.assign((b, t) => openPalm(b, t, false), { loop: true }),   // 單手把壺鈴拉起來、放手讓它翻過來，球落在手掌上，再往前丟、抓回把手放下
  'open-palm-clean-two': Object.assign((b, t) => openPalm(b, t, true), { loop: true }),   // 兩手的版本
  'muscle-up': Object.assign((b, t) => muscleUp(b, t, false), { loop: true, sec: 5 }),   // 吊環：拉到最高 → 肩膀往前翻過環 → 撐直
  'kipping-muscle-up': Object.assign((b, t) => muscleUp(b, t, true), { loop: true }),   // 先把腿往後擺、再往前往上甩，借力翻上吊環、撐直
  'rope-climb': Object.assign((b, t) => {   // 兩手抓高、腳夾著繩子 → 手拉、膝蓋收到胸口 → 腳重新夾住、站起來，手再往上抓
    const L = b.thigh + b.shank, R = b.upper + b.fore, P = 54, q = keys(t, [[0, { y: 0, f: 0, a: 0, z: 0 }], [.36, { y: 22, f: P, a: 0, z: 0 }], [.46, { y: 22, f: P, a: 0, z: 0 }], [.64, { y: 40, f: P, a: P, z: 0 }], [.9, { y: P, f: P, a: P, z: P }], [1, { y: P, f: P, a: P, z: P }]]), H = 120, hip = [-23, H], shoulder = go(hip, b.trunk, 1), Y = h => h - q.y, feet = [0, Y(H - L * .96 + q.f) + 2], top = shoulder[1] + R * .9, hand = [0, Y(top + q.a)], hand2 = [0, Y(top - 11 + q.z)], near = (s, h) => { const d = Math.hypot(h[0] - s[0], h[1] - s[1]); return d > R * .99 ? mixP(s, h, R * .99 / d) : h; }, A = near(shoulder, hand), Z = near(shoulder, hand2);
    const k = joint(hip, feet, b.thigh, b.shank, 1);
    return { hip, shoulder, ankle: [feet[0] - 3, feet[1]], knee: kneeOf(b, [feet[0] - 3, feet[1]], hip), foot: [feet[0] + 7, feet[1] - 5], ankle2: [feet[0] - 1, feet[1] + 3], knee2: knee2Of(b, hip, [feet[0] - 1, feet[1] + 3]), toe2: [feet[0] + 9, feet[1] - 1], ...both2(armTo(b, shoulder, A, -1), armTo(b, shoulder, Z, -1)), limbs: [{ pts: [[0, 0], [0, H + 150]], w: 4 }], balls: [0, 1, 2, 3, 4, 5].map(i => [0, 20 + i * P - q.y, 4.4, '#8a5a34']).filter(r => r[1] > 4 && r[1] < H + 148), box: [[-50, 0], [44, 0]] };
  }, { loop: true, sec: 5 }),
  'rope-lean'(b, t) {   // 腳踩在固定的槓上、抓著上面垂下來的繩子：身體打直往後倒，手一把一把往下放，再一把一把拉回來
    const a = mix(-8, -74, t), ankle = [0, 42], hip = go(ankle, (b.thigh + b.shank) * .99, a), shoulder = go(hip, b.trunk, a), top = [4, 262], R = b.upper + b.fore, d = dirOf(shoulder, top), n = 6 * t, sw = .1 * Math.sin(Math.PI * 2 * n) * (t > .02 && t < .98 ? 1 : 0), hand = go(shoulder, R * (.86 + sw), d), hand2 = go(shoulder, R * (.72 - sw), d);
    return { hip, shoulder, ankle, knee: mixP(ankle, hip, b.shank / (b.thigh + b.shank)), foot: go(ankle, 11, 78), ...both2(armTo(b, shoulder, hand, -1), armTo(b, shoulder, hand2, -1)), limbs: [{ pts: [top, go(shoulder, R * .7, d)], w: 3.6 }, { pts: [go(shoulder, R * .7, d), [go(shoulder, R * .7, d)[0] + 3, 6]], w: 3.6 }, { pts: [[-14, 262], [34, 262]], w: 8 }], bars: [[[0, 37], [0, 37.1], 9], [[-10, 32], [14, 32], 3]], boxes: [[-8, 0, -4, 31], [8, 0, 12, 31]], box: [[-130, 0], [40, 0]] };
  },
  'sternum-chin'(b, t) {   // 反手吊單槓、身體往後仰：一路往後仰著拉到下胸口碰槓，腿和地板約 45 度
    return leanHang(b, t, { lean: 24, end: 56, touch: 15, legs: 10 });
  },
  'lean-pull-up': Object.assign((b, t) => {   // 寬握：這一下身體往後仰、拉到上胸口碰槓；下一下身體打直、槓到脖子後面，輪流
    const u = (t % .5) * 2, k = ease(u, .04, .48) - ease(u, .54, .98); return leanHang(b, k, t < .5 ? { lean: 12, end: 30, touch: 6, legs: 0 } : { lean: 12, end: -7, touch: 0, legs: 0, at: [9, -9] });
  }, { loop: true, sec: 5 }),
  'towel-chin'(b, t) {   // 一手抓單槓、另一手抓掛在槓上的毛巾，拉到胸口碰槓
    const q = leanHang(b, t, { lean: 20, end: 30, touch: 6, legs: 0 }), h = q.hand, low = add(h, 6, -24), s = q.shoulder;
    return { ...q, elbow2: joint(s, low, b.upper, b.fore, -1), hand2: low, bands: [-2, 0, 2].map(d => [add(h, 5 + d, 2), add(h, 7 + d, -44)]) };
  },
  'side-to-side-chin': Object.assign((b, t) => twoSides(t, u => {   // 背面看：寬握單槓，往一邊的手拉上去，放下來再換另一邊
    const k = ease(u, .06, .46) - ease(u, .54, .96), s = t < .5 ? -1 : 1, R = b.upper + b.fore, s2 = b.shoulders / 2, G = s2 + 26, up = Math.sqrt((R * .985) ** 2 - 26 ** 2), L0 = b.thigh + b.shank, base = 12, y0 = base + L0 + b.trunk, Y = y0 + up, rise = (up - 4) * k, dx = s * 17 * k, tilt = s * 7 * k, y = y0 + rise, W = tip(b, tilt, dx, y), hipY = y - b.trunk;
    return frontPose(b, { drop: L0, shYTo: y, lean: { tilt, x: dx }, rear: true, over: true, legs: [-1, 1].map(d => legTo(b, d, hipY, [d * 7 + dx * .7, hipY - L0 * .985])).map(l => l.map((p, i) => i ? p : [p[0] + dx, p[1]])), arms: [-1, 1].map(d => { const S = W([d * s2, y]), h = [d * G, Y]; return { pts: [d === s ? joint(S, h, b.upper, b.fore, d) : [1, -1].map(v => joint(S, h, b.upper, b.fore, v)).sort((m, n) => m[1] - n[1])[0], h] }; }), lines: [{ pts: [[-G - 24, Y], [G + 24, Y]], w: 4.4, behind: true }] });
  }), { loop: true, sec: 5 }),
  'hanging-pike'(b, t) {   // 吊在單槓上、膝蓋彎 90 度：把腿伸直往上抬，小腿快碰到槓，再慢慢放下
    const q = hang(b, 0), R = b.upper + b.fore, n = mix(180, 152, t), a = mix(178, 196, t), shoulder = go(q.hand, R * .985, a), hip = go(shoulder, b.trunk, n), knee = go(hip, b.thigh, mix(90, 20, t)), ankle = go(knee, b.shank, mix(180, 6, t));
    return { ...q, shoulder, hip, knee, ankle, foot: go(ankle, 11, mix(92, -40, t)), elbow: mixP(shoulder, q.hand, b.upper / R) };
  },
  'one-arm-hang'(b, t) {   // 正面：一手抓單槓、腳還踩在地上，膝蓋彎一點讓身體的重量掛在那隻手上
    const L = b.thigh + b.shank, R = b.upper + b.fore, d = mix(1, 13, t), H = L - d, y = H + b.trunk, s2 = b.shoulders / 2, tl = 5 * t, W = tip(b, tl, 0, y), Y = L - 13 + b.trunk + R * .985, S = W([-s2, y]), h = [-s2 - 13, Y];
    return frontPose(b, { drop: L, shYTo: y, lean: { tilt: tl, x: 0 }, over: 'head', legs: [legTo(b, -1, H, [-9, 0], d * .55), legTo(b, 1, H, [9, 0], d * .55)], arms: [{ pts: [joint(S, h, b.upper, b.fore, -1), h] }, [10]], lines: [{ pts: [[-s2 - 42, Y], [s2 + 40, Y]], w: 4.4, behind: true }] });
  },
  'jerk-balance': Object.assign((b, t) => {   // 兩腳小小前後分開、槓在肩膀：微蹲 → 往上頂，前腳往前踩成大分腿、手伸直 → 前腳收回來站直
    const L = b.thigh + b.shank, R = b.upper + b.fore, q = keys(t, [[0, { h: [0, L * .97], a: [12, 0], z: [-14, 2], n: 1, p: 2, c: 0 }], [.1, { h: [0, L * .87], a: [12, 0], z: [-14, 2], n: 1, p: 2, c: 0 }], [.2, { h: [1, L * .985], a: [12, 0], z: [-14, 7], n: 1, p: 7, c: .3 }], [.36, { h: [10, L * .74], a: [46, 0], z: [-18, 8], n: 2, p: 8, c: 1 }], [.5, { h: [10, L * .74], a: [46, 0], z: [-18, 8], n: 2, p: 8, c: 1 }], [.68, { h: [0, L * .97], a: [12, 0], z: [-14, 2], n: 1, p: 2, c: 1 }], [.74, { h: [0, L * .97], a: [12, 0], z: [-14, 2], n: 1, p: 2, c: 1 }], [1, { h: [0, L * .97], a: [12, 0], z: [-14, 2], n: 1, p: 2, c: 0 }]]), { elbow2, hand2, ...j } = runner(b, q.h, q.n, q.a, q.z, 0, { p2: q.p }), s = j.shoulder;
    return { ...j, ...armTo(b, s, mixP(mixP(add(s, 13, -11), add(s, 19, 22), ease(q.c, 0, .5)), [s[0] + 2, s[1] + R * .97], ease(q.c, .4, 1))), box: [[-44, 0], [70, 0]] };
  }, { loop: true }),
  'rack-delivery'(b, t) {   // 稻草人姿勢（上臂抬平、前臂垂著握槓）→ 手肘繞到槓前面，把槓送到肩膀上
    const j = stand(b, 3, 176, 2), s = j.shoulder, el = mixP([s[0] + 5, s[1] - 2], [s[0] + b.upper * .86, s[1] - 9], t), hand = mixP([s[0] + 11, s[1] - b.fore * .96], [s[0] + 12, s[1] - 3], t);
    return { ...j, elbow: el, hand };
  },
  'smith-hang-clean'(b, t) {   // 史密斯機：槓在膝蓋高度、屁股往後 → 伸直身體把槓沿著軌道拉上來，膝蓋再彎一下接在肩膀上，站直
    const d = 1 - ease(t, 0, .45), c = ease(t, .5, .72) - ease(t, .8, 1), j = stand(b, mix(mix(2, 15, d), 16, c), mix(mix(177, 112, d), 140, c), mix(mix(2, 50, d), 8, c)), s = j.shoulder, low = arm(b, s, 180, 178).hand, hand = mixP(low, add(s, 13, -9), ease(t, .36, .74)), dx = 16 - hand[0], e = shift({ ...j, ...reach(b, s, hand) }, dx, 0);
    return { ...e, limbs: [{ pts: [[16, 0], [16, 176]], w: 3.4 }, { pts: [[-4, 1], [44, 1]], w: 4 }] };
  },
  'smith-hip-raise'(b, t) {   // 躺在椅子上、腳底頂著史密斯機的槓，腿幾乎伸直：把屁股捲離椅面，槓往上頂
    const H = 42, shoulder = [0, H], up = 17 * t, hip = [b.trunk - 3 * t, H + up], spine = [b.trunk * .5, H + 2 * t], X = b.trunk + 6, knee = add(go(hip, b.thigh, 2), 5, 0), ankle = [X - 2, hip[1] + (b.thigh + b.shank) * .97], top = ankle[1] + 7;
    return { shoulder, hip, spine, ankle, knee: knee2Of(b, hip, ankle), foot: [ankle[0] - 11, ankle[1] + 2], grip: [X + 3, top + 5], ...(h => ({ hand: h, elbow: lowOf(b, shoulder, h) }))([b.upper + b.fore * .7, H - 8]), boxes: [[-26, H - 17, b.trunk + 12, H - 9], [-16, 0, -10, H - 17], [b.trunk - 4, 0, b.trunk + 2, H - 17]], limbs: [{ pts: [[X + 3, 0], [X + 3, H + b.thigh + b.shank + 44]], w: 3.4 }], box: [[-36, 0], [X + 34, 0]] };
  },
  'smith-pistol-squat'(b, t) {   // 史密斯機的槓扛在背上、一腳伸在前面：單腳蹲下去，槓沿著軌道上下
    const j = LIB_MOVES['pistol-squat'](b, t), dx = -j.shoulder[0], e = shift(j, dx + 2, 0), { hand, elbow, ...r } = e, top = b.thigh + b.shank + b.trunk + 24;
    return { ...r, limbs: [{ pts: [[-6, 0], [-6, top]], w: 3.4 }], box: [[-36, 0], [60, 0]] };
  },
  'jefferson-squat'(b, t) {   // 跨在槓鈴上，一手在前、一手在後抓槓：膝蓋彎、背打直蹲下去，再站起來
    const j = squatTo(b, t, 32, 74, 18), s = j.shoulder, R = (b.upper + b.fore) * .97, y = s[1] - Math.sqrt(R * R - 15 * 15), X = s[0];
    return { ...j, ...both2(armTo(b, s, [X + 15, y]), armTo(b, s, [X - 15, y], 1)), ...longBar(X, y) };
  },
  'side-deadlift'(b, t) {   // 槓鈴放在身體旁邊，一手抓中間（像提公事包）：膝蓋彎蹲下去抓，腿用力站起來
    const j = squatTo(b, 1 - t, 30, 72, 42), s = j.shoulder, hand = arm(b, s, 180, 178).hand, back = arm(b, s, 196, 176);
    return { ...j, ...both2({ hand, elbow: arm(b, s, 180, 178).elbow }, back), ...longBar(hand[0], hand[1], true) };
  },
  'wood-chop'(b, t) {   // 側對高滑輪：兩手抓把手從斜上方，手打直、往下拉到另一邊膝蓋前面，身體跟著轉、膝蓋彎
    const y0 = standY(b), P = [-72, y0 + 42], c = mixP([-b.shoulders / 2 - 27, y0 + 27], [30, b.shank + 14], t), { p } = twoHands(b, c, { drop: 18 * t, tilt: 20 * t - 3, gap: 2, yaw: 2 * Math.abs(t - .5) });
    return { ...p, lines: [post(-72, y0 + 52), { pts: [P, c] }], pulleys: [P], back: true };
  },
  'cable-lift'(b, t) {   // 側對低滑輪：蹲下去兩手抓把手，手打直、斜斜往上拉過身體到另一邊頭上，腿伸直
    const y0 = standY(b), P = [-72, 6], c = [mix(-38, 42, ease(t, 0, .62)), mix(b.shank * .8, y0 + 34, t)], { p } = twoHands(b, c, { drop: 26 * (1 - t), tilt: mix(-12, 8, t), gap: 2, yaw: 2 * Math.abs(t - .5) });
    return { ...p, lines: [post(-72, y0 + 20), { pts: [P, c] }], pulleys: [P], back: true };
  },
  'judo-flip'(b, t) {   // 側對低滑輪：把繩子拉過肩膀，身體往另一邊轉、往前往下捲，像柔道過肩摔
    const y0 = standY(b), P = [-72, 6], drop = 16 * t, tilt = mix(-10, 30, t), W = tip(b, tilt, 0, y0 - drop - 2), c = mixP([-36, y0 - b.trunk + 2], W([b.shoulders / 2 + 4, y0 - 34]), t), sh = W([-b.shoulders / 2 + 5, y0 - drop + 3]), { p } = twoHands(b, c, { spread: 20, drop, tilt, gap: 2, yaw: t });
    return { ...p, lines: [post(-72, y0 + 20), { pts: [P, mixP(mixP(P, c, .8), sh, ease(t, .05, .4)), c], w: 2.4 }], pulleys: [P] };
  },
  'landmine-180': Object.assign((b, t) => {   // 槓的一頭固定在地上，兩手抓另一頭、手打直：從一邊髖旁邊往上過肩膀高、再放到另一邊
    const k = turn(t), y = standY(b), c = [k * (b.shoulders / 2 + 25), y - 4 - (b.trunk - 2) * k * k], { p } = twoHands(b, c, { spread: 22, tilt: 7 * k, gap: 3, yaw: k });
    return { ...p, lines: [{ pts: [c, [0, 3]], w: 3.6 }], discs: [[...mixP(c, [0, 3], .16), 10]], pad: [[-58, 0], [58, 0]] };
  }, { loop: true, sec: 4 }),
  'spell-caster': Object.assign((b, t) => {   // 兩手各一個啞鈴、手打直：身體轉，啞鈴從一邊髖旁邊甩到另一邊
    const k = turn(t), y = standY(b), c = [k * 36, y - b.trunk - 3 + 15 * k * k], { p } = twoHands(b, c, { spread: 20, tilt: 6 * k, gap: 12, yaw: k });
    return { ...p, lines: p.hands.flatMap(h => [{ pts: [add(h, -7, 0), add(h, 7, 0)], w: 3 }, ...[-8, 8].map(x => ({ pts: [add(h, x, -4), add(h, x, 4)], w: 5.5 }))]), pad: [[-62, 0], [62, 0]] };
  }, { loop: true }),
  'plate-steering': Object.assign((b, t) => {   // 兩手在三點和九點抓槓片、往前伸直：像轉方向盤往兩邊轉到底
    const a = 78 * turn(t) * RADF, y = standY(b), c = [0, y - 27], R = 18, s2 = b.shoulders / 2;
    return frontPose(b, { spread: 11, over: true, arms: [-1, 1].map(d => { const h = [c[0] + d * R * Math.cos(a), c[1] + d * R * Math.sin(a)]; return { pts: [mixP([d * (s2 + 4), y - 4], h, .55), h] }; }), discs: [[...c, 14], [c[0] - 9 * Math.sin(a), c[1] + 9 * Math.cos(a), 2.2, '#f2c14e']] });
  }, { loop: true }),
  'ball-twist': Object.assign((b, t) => {   // 兩手抱大球往前伸直，上身往一邊轉、再轉到另一邊，眼睛看著球
    const k = turn(t), y = standY(b), c = [k * 50, y - 16], { p } = twoHands(b, c, { spread: 14, gap: 13 * (1 - .6 * Math.abs(k)), yaw: k });
    return { ...p, discs: [[...c, mix(17, 14, Math.abs(k)), '#2f62cf']], pad: [[-66, 0], [66, 0]] };
  }, { loop: true }),
  'seated-bar-twist': Object.assign((b, t) => {   // 坐著、槓扛在脖子後面：腳和頭不動，腰往左往右轉
    const a = 48 * turn(t) * RADF, y = sitY(b), s2 = b.shoulders / 2, e = (d, R) => [d * R * Math.cos(a), y + 3 - d * 9 * Math.sin(a) * R / 62], hand = d => e(d, s2 + 17);
    return frontPose(b, { sit: true, spread: 15, arms: [-1, 1].map(d => ({ pts: [add(hand(d), d * 1, -22), hand(d)] })), lines: [...stool(b, 24).map(l => ({ ...l, behind: true })), { pts: [e(-1, 62), e(1, 62)], w: 3, behind: true }, ...[-1, 1].map(d => ({ pts: [add(e(d, 55), 0, -13 * mix(.9, 1, Math.cos(a))), add(e(d, 55), 0, 13)], w: 7 + 9 * Math.abs(Math.sin(a)), behind: true }))], pad: [[-72, 0], [72, 0]] });
  }, { loop: true, sec: 4 }),
  'bent-cable-lateral'(b, t) {   // 彎腰、一手撐在大腿上：另一手從身體前面垂著，把低滑輪的把手往旁邊抬到跟地板平行
    const L = b.thigh + b.shank, H = L * .93, bt = b.trunk * .42, sh = H + bt, s2 = b.shoulders / 2, S = [s2, sh], a = mix(-14, 92, t), R = b.upper + b.fore, h = [S[0] + R * .96 * Math.sin(a * RADF), sh - R * .96 * Math.cos(a * RADF)], P = [-66, 6];
    return frontPose(b, { drop: L, shYTo: sh, bt, duck: 15, over: true, legs: [legTo(b, -1, H, [-13, 0], 6), legTo(b, 1, H, [13, 0], 6)], arms: [{ pts: [[-s2 - 9, sh - 24], [-13, b.shank + 9]] }, { pts: [add(mixP(S, h, b.upper / R), 0, 2), h] }], lines: [post(-66, 60), { pts: [P, h] }], pulleys: [P] });
  },
  'seated-cable-lateral'(b, t) {   // 坐在椅子邊、上身趴在大腿上：兩手交叉抓兩邊的低滑輪，往旁邊抬到肩膀高
    const H = b.shank + 5, bt = b.trunk * .3, sh = H + bt, s2 = b.shoulders / 2, R = b.upper + b.fore, hand = d => { const S = [d * s2, sh], h = mixP([d * 3, b.shank * .3], [d * (s2 + R * .93), sh + 1], t), D = Math.hypot(h[0] - S[0], h[1] - S[1]); return { pts: [add(mixP(S, h, .55), d * 5 * (1 - t), 2), h] }; }, A = [hand(-1), hand(1)], P = d => [d * 78, 6];
    return frontPose(b, { sit: true, spread: 13, shYTo: sh, bt, duck: 15, over: true, arms: A, lines: [...stool(b, 20).map(l => ({ ...l, behind: true })), post(-78, 50), post(78, 50), ...[0, 1].map(i => ({ pts: [P(i ? -1 : 1), [0, b.shank * .55], A[i].pts[1]], behind: true }))], pulleys: [P(-1), P(1)] });
  },
  'bench-gap-squat'(b, t) {   // 兩腳各踩一張椅子，負重腰帶把槓片吊在兩腿中間：往下蹲到大腿低於水平，再站起來
    const H = 34, up = H, drop = 46 * t, L = b.thigh + b.shank, hy = Math.sqrt(L * L - 17 ** 2) - drop + up;
    return frontPose(b, { spread: 23, drop, out: drop * .36, up, arms: [[14], [14]], lines: [-1, 1].map(d => ({ pts: [[d * 23 - 13, 0], [d * 23 + 13, H]], sq: true, c: 'wood' })).concat([{ pts: [[0, hy - 4], [0, hy - 27]], w: 2 }]), discs: [[0, hy - 33, 11]], back: true, pad: [[-50, 0], [50, 0], [0, L + H + b.trunk + 36]] });
  },
  'plate-mover-squat': Object.assign((b, t) => {   // 扛著槓、一腳踩在槓片上蹲下去站起來 → 往旁邊跨過槓片、兩腳併攏 → 用裡面那隻腳把槓片推開，換邊再蹲
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, q = keys(u, [[0, { d: 0, p: 23, f: -23, g: 23, l: 0 }], [.26, { d: 36, p: 23, f: -23, g: 23, l: 0 }], [.5, { d: 0, p: 23, f: -23, g: 23, l: 0 }], [.6, { d: 0, p: 8, f: -12, g: 14, l: 7 }], [.74, { d: 0, p: -8, f: -8, g: 9, l: 0 }], [.96, { d: 0, p: -23, f: -23, g: 23, l: 0 }], [1, { d: 0, p: -23, f: -23, g: 23, l: 0 }]]), L = b.thigh + b.shank, H = Math.sqrt(L * L - 17 ** 2) - q.d, on = ease(u, .66, .74), A = legTo(b, -s, H, [s * q.f, 3 * on + q.l], q.d * .5), G = legTo(b, s, H, [s * q.g, 3 * (1 - ease(u, .5, .58))], q.d * .5), y = H + b.trunk;
    return frontPose(b, { drop: L, shYTo: y, legs: s > 0 ? [A, G] : [G, A], arms: [-1, 1].map(d => onBar(b, d, y, v => v)), lines: [...barOnBack(y, v => v, 58).map(l => ({ ...l, behind: true })), { pts: [[s * q.p - 11, 1], [s * q.p + 11, 1]], w: 4.5 }], back: true, pad: [[-70, 0], [70, 0], [0, L + b.trunk + 36]] });
  }, { loop: true, sec: 5 }),
  'heel-toe-rock': Object.assign((b, t) => {   // 扛著槓：踮腳尖到最高 → 放下來 → 換把腳尖翹起來 → 放下來，膝蓋不動
    const k = turn(t), up = 8.5 * Math.max(0, k), dn = Math.max(0, -k), j = shift(stand(b, 1 - 3 * dn, 176, 1 + 3 * dn), 0, up);
    return { ...j, foot: [b.foot * .72, 9 * dn], box: [[0, b.thigh + b.shank + b.trunk + 46]] };
  }, { loop: true }),
  'band-bar-curl'(b, t) {   // 站在彈力帶上、帶子兩頭套在槓的兩端：上臂不動，把槓彎舉到肩膀
    const j = tall(b), s = j.shoulder, el = go(s, b.upper, 178), hand = go(el, b.fore, mix(168, 34, t));
    return { ...j, elbow: el, hand, bands: [[hand, [b.foot * .3, 1]]] };
  },
  'band-bench-press'(b, t) {   // 彈力帶繞過椅腳，兩手抓把手：手肘彎 90 度放在胸口兩側，往上推直
    const j = lie(b), s = j.shoulder, hand = [s[0] + mix(14, 5, t), mix(s[1] + 13, s[1] + (b.upper + b.fore) * .96, t)];
    return { ...j, hand, elbow: [s[0] + mix(12, 4, t), mix(s[1] - 10, s[1] + b.upper * .96, t)], pulley: [-20, 3], boxes: openBench(j) };
  },
  'chain-press'(b, t) {   // 兩手抓著接鐵鍊的握把躺在椅子上：放低時鐵鍊堆到地上，手肘 90 度，再推直
    const j = lie(b), s = j.shoulder, hand = [s[0] + mix(12, 5, t), mix(s[1] + 13, s[1] + (b.upper + b.fore) * .96, t)];
    return { ...j, hand, elbow: [s[0] + mix(10, 4, t), mix(s[1] - 10, s[1] + b.upper * .96, t)], fore: chain(hand), boxes: openBench(j) };
  },
  'chain-extension'(b, t) {   // 躺在椅子上、手肘朝天不動：前臂從頭旁邊往上伸直，手上吊著鐵鍊
    const j = lie(b), s = j.shoulder, el = go(s, b.upper, -14), hand = go(el, b.fore, mix(-112, -6, t));
    return { ...j, hand, elbow: el, bars: chain(hand), boxes: openBench(j) };
  },
  'weighted-bench-dip'(b, t) {   // 手撐在後面的椅子、腳放在前面的椅子上，大腿上放重量：手肘往後彎把身體放低，再撐起來
    const H = 43, hand = [-6, H], shoulder = [mix(-6, 1, t), H + (b.upper + b.fore) * .985 - 25 * t], hip = go(shoulder, b.trunk, 172), L = b.thigh + b.shank, ankle = [L * .96, H + 4], e1 = joint(shoulder, hand, b.upper, b.fore, 1), e2 = joint(shoulder, hand, b.upper, b.fore, -1), knee = knee2Of(b, hip, ankle);
    return { hand, shoulder, hip, ankle, knee, elbow: e1[0] < e2[0] ? e1 : e2, foot: add(ankle, 3, 11), boxes: [[-48, H - 8, -1, H], [-44, 0, -38, H - 8], [-11, 0, -5, H - 8], [ankle[0] - 16, H - 8, ankle[0] + 30, H], [ankle[0] - 12, 0, ankle[0] - 6, H - 8], [ankle[0] + 20, 0, ankle[0] + 26, H - 8]], discs: [[...add(mixP(hip, knee, .42), 0, 15), 11]], box: [[-52, 0], [-6, H + 100]] };
  },
  'band-hip-lift'(b, t) {   // 躺在地上、膝蓋彎著腳踩地，彈力帶橫過髖部固定在兩邊：腳跟用力把屁股往上頂開帶子
    const shoulder = [0, 6], ankle = [b.trunk + b.thigh * .62, 0], hip = go(shoulder, b.trunk, 90 - 24 * t), X = b.trunk + 2;
    return { shoulder, hip, ankle, knee: knee2Of(b, hip, ankle), ...floorArm(b), bands: [[[X - 20, 3], add(hip, -3, 9)], [add(hip, -3, 9), add(hip, 3, 9)], [add(hip, 3, 9), [X + 16, 3]]], look: 24 * t, limbs: [X - 20, X + 16].map(x => ({ pts: [[x, 0], [x, 9]], w: 5 })), box: [[-34, -6], [0, 0]] };
  },
  'band-behind-good-morning'(b, t) {   // 彈力帶一頭固定在後面的柱子、另一頭套在脖子後面：屁股往後推、背打直彎到 90 度，再把髖往前頂站直
    const j = stand(b, mix(2, -6, t), mix(178, 160, t), mix(2, 80, t)), s = j.shoulder, n = add(s, -2, 3), hand = add(s, 7, -5);
    return { ...j, hand, elbow: lowOf(b, s, hand), look: -14 * t, bands: [[n, [-88, 38]]], limbs: [{ pts: [[-88, 0], [-88, 66]], w: 7 }], box: [[-94, 0], [60, 0]] };
  },
  'band-sit-up'(b, t) {   // 下斜椅上腳勾住，兩手抓著綁在椅子底下的彈力帶放在鎖骨前：上身捲起來到跟地板垂直
    const j = decline(b), shoulder = go(j.hip, b.trunk, mix(250, 352, t)), d = mix(250, 352, t), hand = go(go(shoulder, 9, d + 180), 8, d + 90);
    return { ...j, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), bands: [[[2, 10], go(shoulder, 7, d - 60)], [go(shoulder, 7, d - 60), hand]], box: [[j.ankle[0] + 26, 0]] };
  },
  'side-bar-floor-press'(b, t) {   // 躺在地上膝蓋彎，一手抓槓鈴中間、槓跟身體同方向：手肘碰地，再推直
    const s = [0, 6], hip = [b.trunk, 6], ankle = [b.trunk + b.thigh * .8, 0], hand = mixP([s[0] + 12, s[1] + b.fore * .92], [s[0] + 3, s[1] + (b.upper + b.fore) * .985], t);
    return { shoulder: s, hip, ankle, knee: knee2Of(b, hip, ankle), hand, elbow: mixP([s[0] + 11, 4], [s[0] + 2, s[1] + b.upper * .98], t), elbow2: floorArm(b).elbow, hand2: floorArm(b).hand, ...longBar(hand[0], hand[1], true) };
  },
  'chin-triceps-press'(b, t) {   // 躺在平椅上、頭伸出椅子：上臂直直朝上不動，前臂把槓放到下巴，再推直
    const j = lie(b), s = j.shoulder, el = go(s, b.upper, 2), hand = go(el, b.fore * .98, mix(0, -162, t));
    return { ...j, elbow: el, hand, discs: [[...hand, 6, '#4b4468']], boxes: [[-5, 34, j.hip[0] + 9, 42], [0, 0, 6, 34], [j.hip[0] - 4, 0, j.hip[0] + 2, 34]] };
  },
  'decline-press-crusher': Object.assign((b, t) => {   // 下斜椅上窄握：槓放到下胸口、推直 → 上臂不動，前臂把槓放到額頭、再伸直
    const j = decline(b), s = j.shoulder, k = ease(t, .03, .24) - ease(t, .26, .48), q = ease(t, .52, .74) - ease(t, .76, .97), el = go(s, b.upper, mix(0, 102, k)), hand = go(el, b.fore, mix(0, -14, k) - 128 * q);
    return { ...j, elbow: el, hand };
  }, { loop: true, sec: 5 }),
  'raised-cable-row'(b, t) {   // 坐墊上再墊一塊板子，膝蓋微彎腳踩踏板：上身直、把握把拉到肚子，再慢慢往前伸直
    const hip = [0, 32], ankle = [(b.thigh + b.shank) * .9, 20], shoulder = go(hip, b.trunk, 0), hand = mixP([shoulder[0] + (b.upper + b.fore) * .93, shoulder[1] - 17], [14, hip[1] + 20], t), P = [ankle[0] + 34, hip[1] + 24];
    return { hip, shoulder, ankle, knee: knee2Of(b, hip, ankle), foot: [ankle[0] + 2, ankle[1] + 13], hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), boxes: [[-20, 0, 24, 15], [-15, 16, 17, 26], [ankle[0] + 4, 0, ankle[0] + 9, 40]], ropes: [[hand, P]], limbs: [{ pts: [[P[0] + 4, 0], [P[0] + 4, P[1] + 34]], w: 6 }] };
  },
  'finger-curl'(b, t) {   // 掌心朝前拿槓垂在大腿前面：手指慢慢張開讓槓滾到指尖，再握緊捲回手心
    const j = tall(b), a = arm(b, j.shoulder, 176, 168); return { ...j, ...a, grip: add(a.hand, mix(3, 5.5, t < .5 ? 2 * t : 2 - 2 * t), -mix(3, 7.8, t < .5 ? 2 * t : 2 - 2 * t)) };
  },
  'bar-wrist-roll': Object.assign((b, t) => {   // 掌心朝下拿直槓在身體前面，兩手手腕輪流轉，像捲報紙（槓上的黃點跟著轉）
    const y = standY(b), s2 = b.shoulders / 2, Y = y - b.upper - 2, w = 4 * Math.PI * t, up = d => 2.6 * Math.sin(w + (d > 0 ? Math.PI : 0)), a = 2 * Math.PI * t;
    return frontPose(b, { spread: 10, over: true, arms: [-1, 1].map(d => ({ pts: [[d * (s2 + 6), y - b.upper * .8], [d * 15, Y + up(d)]] })), lines: [{ pts: [[-58, Y], [58, Y]], w: 4.4 }, ...[-1, 1].map(d => ({ pts: [[d * 51, Y - 11], [d * 51, Y + 11]], w: 7 }))], back: false, discs: [[0, Y + 1.5 * Math.cos(a), 1.6 + .8 * Math.sin(a), '#f2c14e'], ...[-1, 1].flatMap(d => [[d * 15, Y + up(d), 4.4, '#eeb08c'], [d * 51, Y + 8 * Math.cos(a), 2.4, '#f2c14e']])] });
  }, { loop: true }),
  'plate-curl'(b, t) {   // 兩手抓槓片的上緣、掌心朝下：上臂不動，把槓片翻舉到胸前
    const j = tall(b), s = j.shoulder, el = go(s, b.upper, 177), a = mix(166, 26, t), hand = go(el, b.fore, a);
    return { ...j, elbow: el, hand, fore: [[go(hand, 2, a), go(hand, 34, a), 6.5]] };
  },
  'side-lying-rotation'(b, t) {   // 側躺在平椅上，上面那隻手的上臂貼著身體、手肘 90 度：前臂從肚子前面往上轉
    const s2 = b.shoulders / 2, y = b.thigh + b.shank + b.trunk, el = [s2 + 1, y - b.upper], h = [el[0] + mix(-b.fore * .82, b.fore * .9, t), el[1] - mix(7, 2, t)], X = y - 12;
    return sideLie(b, { at: [X, 62], up: [el, h], bed: { boxes: [[-36, 36, X + 6, 44], [-26, 0, -20, 36], [X - 14, 0, X - 8, 36]] }, box: [-44, -4, X + 12, 122] });
  },
  'side-incline-lateral'(b, t) {   // 側躺在斜椅上：上面那隻手打直、從肚子前面往上抬到指向天花板
    const s2 = b.shoulders / 2, y = b.thigh + b.shank + b.trunk, L = b.upper + b.fore, a = mix(-22, 128, t), h = [s2 + L * .97 * Math.sin(a * RADF), y - 2 - L * .97 * Math.cos(a * RADF)], el = [s2 + b.upper * .97 * Math.sin(a * RADF), y - 2 - b.upper * .97 * Math.cos(a * RADF)], at = [70, 6], r = 48, c = Math.cos(r * RADF), n = Math.sin(r * RADF), W = q => [at[0] + q[0] * c - q[1] * n, at[1] + q[0] * n + q[1] * c];
    return sideLie(b, { rot: r, at, up: [el, h], db: 0, bed: { limbs: [{ pts: [W([-s2 - 7, b.shank + b.thigh * .7]), W([-s2 - 7, y + 20])], w: 8 }, { pts: [W([-s2 - 9, y - 6]), [W([-s2 - 9, y - 6])[0] - 2, 0]], w: 6 }, { pts: [W([-s2 - 9, b.shank + b.thigh]), [W([-s2 - 9, b.shank + b.thigh])[0], 0]], w: 6 }] }, box: [-76, -4, 92, 176] });
  },
  'prone-forearm-rotation'(b, t) {   // 趴在平椅上，上臂往旁邊打開跟地板平行、手肘 90 度：前臂從垂著往前轉到跟地板平行
    const j = flatProne(b, 58, 26), s = j.shoulder, el = add(s, -6, -3), hand = go(el, b.fore * .98, mix(180, 112, t));
    return { ...j, elbow: el, hand, hand2: [s[0] + 19, s[1] - 6], elbow2: [s[0] + 30, s[1] - 4], look: -18 };
  },
  'low-incline-rear-raise'(b, t) {   // 趴在斜 15 度的椅子上、一手扶椅腳：另一手拿啞鈴從垂著往旁邊抬到跟地板平行
    const hip = [0, 60], D = 75, shoulder = go(hip, b.trunk, D), knee = go(hip, b.thigh, 245), pad = d => go(go(hip, d, D), 9.5, D + 90), S = add(shoulder, -3, -2), h2 = [pad(b.trunk - 12)[0] + 1, 32];
    return { hip, shoulder, knee, ankle: go(knee, b.shank, 228), foot: add(go(knee, b.shank, 228), 2, -6), ...flyArm(b, S, t, 180), hand2: h2, elbow2: lowOf(b, shoulder, h2), limbs: [{ pts: [pad(-22), pad(b.trunk - 2)], w: 7 }], boxes: [[pad(-10)[0], 0, pad(-10)[0] + 6, pad(-10)[1]], [pad(b.trunk - 12)[0] - 3, 0, pad(b.trunk - 12)[0] + 3, pad(b.trunk - 12)[1]]] };
  },
  'rotating-reverse-fly'(b, t) {   // 趴在斜 30 度的椅子上、腳尖著地：兩手垂在身體前面，往兩邊張開，同時把手腕往外轉
    const j = prone(b, 58), s = add(j.shoulder, 2, -2);
    const f = flyArm(b, s, t, 168), h = f.hand, k = ease(t, 0, .9), w = 8 * k; return { ...j, ...f, look: -8, fore: [[add(h, -w, 0), add(h, w, 0), 3], ...[-1, 1].map(d => [add(h, d * w, -4), add(h, d * w, 4), 6])], discs: [[...h, 6 * (1 - k) + .1, '#2b2642']] };
  },
  'plate-twist': Object.assign((b, t) => {   // 正面：坐在地上、兩腳交叉離地，兩手抓槓片：上身轉到一邊讓槓片碰地，回到中間，再轉另一邊
    const k = turn(t), sh = 9 + b.trunk * .94, s2 = b.shoulders / 2, c = [k * (s2 + 21), mix(33, 11, Math.abs(k) ** 1.5)], sx = 1 - .36 * Math.abs(k), W = tip(b, 9 * k, 0, 9 + b.trunk);
    return frontPose(b, { drop: b.thigh + b.shank, shYTo: 9 + b.trunk, lean: { tilt: 9 * k, x: 0, sx }, over: true, legs: [[[-6, 11], [-17, 25], [5, 17], [10, 24]], [[6, 11], [17, 25], [-5, 13], [-11, 20]]], arms: [-1, 1].map(d => { const S = W([d * s2 * sx, sh]), h = add(c, d * 11 * (1 - .4 * Math.abs(k)), 0); return { pts: [add(mixP(S, h, .55), d * 3, -2), h] }; }), discs: [[...c, 11]], pad: [[-54, 0], [54, 0]] });
  }, { loop: true, sec: 4 }),
  'kneeling-crunch-twist': Object.assign((b, t) => {   // 正面：跪著、兩手把繩子抓在耳朵旁邊，往下捲的時候轉身，一邊手肘碰另一邊膝蓋，左右輪流
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .05, .45) - ease(u, .55, .95), H = b.thigh + 5 - 12 * k, bt = b.trunk * (1 - .5 * k), y = H + bt, s2 = b.shoulders / 2, tilt = s * 20 * k, sx = 1 - .3 * k, lean = { tilt, x: s * 3 * k, sx }, W = q => { const c = Math.cos(tilt * RADF), n = Math.sin(tilt * RADF), h = q[1] - H; return [lean.x + q[0] * c + h * n, H - q[0] * n + h * c]; }, duck = 12 * k, ear = d => W([d * 11, y + 17 - duck]), P = [0, b.thigh + b.trunk + 78];
    return frontPose(b, { drop: b.thigh + b.shank, shYTo: y, bt, lean, duck, over: 'head', legs: [-1, 1].map(d => [[d * 6, H], [d * 11, 6], [d * 12, 5], [d * 14, 1]]), arms: [-1, 1].map(d => ({ pts: [d === -s ? mixP(W([d * (s2 + 15), y + 2]), [s * 9, 17], k) : mixP(W([d * (s2 + 15), y + 2]), W([d * (s2 + 16), y + 16]), k), ear(d)] })), lines: [{ pts: [P, W([0, y + 29 - duck])] }], pulleys: [P], pad: [[-48, 0], [48, 0]] });
  }, { loop: true, sec: 5 }),
  'rolling-bar-fly'(b, t) {   // 從上面看：伏地挺身的姿勢、手各放在一支 EZ 槓上，把兩支槓往外滾開，再收回來
    const y = b.thigh + b.shank + b.trunk, s2 = b.shoulders / 2, hx = mix(s2 - 1, s2 + (b.upper + b.fore) * .74, t), hand = d => [d * hx, y + mix(9, 5, t)];
    return { free: true, fig: { top: true, back: true, at: [0, 0], rot: 0, arms: [-1, 1].map(d => [[d * (s2 - 1), y - 2], [d * mix(s2 + 1, (s2 + hx) / 2 + 2, t), y + mix(3, 1, t)], hand(d)]), bars: [-1, 1].flatMap(d => { const [x, v] = hand(d); return [[[x, v - 27], [x, v + 27], 3.2], [[x - 8, v - 21], [x + 8, v - 21], 6], [[x - 8, v + 21], [x + 8, v + 21], 6]]; }), mat: [-26, -10, 26, y + 36], box: [-84, -12, 84, y + 44] } };
  },
  'cable-ball-twist'(b, t) {   // 從上面看：仰躺在抗力球上，兩手伸直抓滑輪把手在胸口上方，上身往滑輪的反方向轉
    const y = b.thigh + b.shank * .35 + b.trunk, Y = b.thigh + b.shank + b.trunk, s2 = b.shoulders / 2, a = mix(-4, 82, t), sx = 1 - .4 * t, h = [Math.sin(a * RADF) * (b.upper + b.fore) * .95, Y - 14], P = [-96, Y - 14], L = b.thigh + b.shank;
    return { free: true, fig: { top: true, at: [0, 0], rot: 0, arms: [-1, 1].map(d => { const S = [d * (s2 - 1) * sx, Y - 2]; return [S, add(mixP(S, h, .56), 0, d * 3 * t), add(h, d * 3 * (1 - t), 0)]; }), lean: { tilt: 0, x: 0, sx }, legs: [-1, 1].map(d => [[d * 7, L], [d * 12, b.shank + 6], [d * 13, b.shank - 6]]), balls: [[0, L + b.trunk * .62, 32, '#2f62cf']], mat: [-46, b.shank - 16, 46, Y + 40], discs: [[...h, 4.6, '#2b2642']], over: [[P, h, 1.8], [[P[0], P[1] - 16], [P[0], P[1] + 16], 7]], box: [-104, b.shank - 22, 72, Y + 46] } };
  },
  'seated-bradford': Object.assign((b, t) => {   // 坐在有靠背的椅子上：槓從肩膀前面推過頭 → 放到頭後面 → 再推過頭、放回前面
    const j = seat(b, 0, true), s = j.shoulder, w = 2 * Math.PI * t, R = (b.upper + b.fore) * .96, up = Math.sin(w) ** 2, hand = [s[0] + 2 + 10 * Math.cos(w), s[1] + mix(2, R, up)], el = [s[0] + 4 * Math.cos(w) * (1 - up) + 1, s[1] + mix(-b.upper * .7, b.upper * .93, up)];
    return { ...j, hand, elbow: el };
  }, { loop: true, sec: 5 }),
  'quad-kneel-stretch'(b, t) {   // 四足跪姿：一腿離地、膝蓋彎到底，同邊的手抓住腳，把髖往前往下推開、大腿往後抬
    const hip = [0, b.thigh + 4], R = (b.upper + b.fore) * .985, shoulder = add(hip, b.trunk * Math.sqrt(1 - ((R + 2 - hip[1]) / b.trunk) ** 2), R + 2 - hip[1]), g = [shoulder[0] + 1, 2], a = mix(194, 234, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a + 156), foot = go(ankle, 15, mix(48, 78, t)), hand = near1(b, shoulder, go(ankle, 10, mix(48, 78, t)));
    return { hip, shoulder, knee, ankle, foot, knee2: [0, 4], ankle2: [-b.shank, 4], toe2: [-b.shank - 10, 2], hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), hand2: g, elbow2: mixP(shoulder, g, b.upper / (b.upper + b.fore)), look: -14 };
  },
  'ankle-circles': Object.assign((b, t) => {   // 扶著架子站著，一腳離地一點點，腳尖畫圓
    const j = stand(b, 0, 180, 0), s = j.shoulder, w = 2 * Math.PI * t, a = [15, 9], hip = j.hip, hand = [34, s[1] - 22];
    return { ...j, ankle2: j.ankle, knee2: j.knee, toe2: [j.ankle[0] + b.foot * .68, 0], ankle: a, knee: knee2Of(b, hip, a), foot: add(a, 14 + 3 * Math.cos(w), 1 + 9 * Math.sin(w)), hand, elbow: lowOf(b, s, hand), boxes: [[36, 0, 41, s[1] + 26]], bars: Array.from({ length: 12 }, (_, i) => [add(a, 19 + 5 * Math.cos(i * RADF * 30), 1 + 11 * Math.sin(i * RADF * 30)), add(a, 19 + 5 * Math.cos((i + .5) * RADF * 30), 1 + 11 * Math.sin((i + .5) * RADF * 30)), 1.5, '#d98a3d']) };
  }, { loop: true }),
  'figure-four-stretch'(b, t) {   // 仰躺（從頭那邊看過去）：一腳腳踝跨在另一腳膝蓋上，兩手抱著下面那條大腿往胸口拉
    const L = b.thigh + b.shank, y = 56, v = mix(y + 39, y + 25, t), F = q => [-q[0], y + L - q[1]], h = d => [-8 + d * 9, v - 15], s2 = b.shoulders / 2, S = L + 22;
    return headView(b, { legs: [[[-7, y], [-9, v], [-10, mix(v - 20, v + 13, t)]], [[7, y], [34, v - 9], [-15, v + 3]]], arms: [1, -1].map(d => { const A = [-d * (s2 - 1), S], g = F(h(d)); return [A, [-d * (s2 + 12), L + 9], g]; }), pad: [-58, -4, 58, 120] });
  },
  'figure-four-partner'(b, t) {   // 從上面看：仰躺，一腿抬起來、小腿橫過身體，另一腿平放；夥伴跪在旁邊，扶著膝蓋和腳踝往胸口推
    const L = b.thigh + b.shank, n = [24, mix(L + 4, L + 25, t)], a = [-17, mix(L + 8, L + 29, t)];
    return topLie(b, { legs: [legStraight(b, -1), [[7, L], n, a]], up: [1], arms: [armT(b, -1, 24), armT(b, 1, 12)], pal: palTop(b, [70, mix(L + 4, L + 14, t)], 90, [[n[0] + 4, n[1] - 4], [-8, a[1] + 3]]), box: [-54, -20, 124, 176] });
  },
  'crossover-partner'(b, t) {   // 從上面看：仰躺，一腳屈膝跨到另一邊；夥伴跪在旁邊，一手按住肩膀、一手把膝蓋往地上壓
    const L = b.thigh + b.shank, n = [mix(-14, -33, t), mix(L + 2, L - 3, t)], a = [mix(-16, -38, t), mix(L - 26, L - 42, t)];
    return topLie(b, { legs: [legStraight(b, -1), [[7, L], n, a]], up: [1], arms: [armT(b, -1, 62), armT(b, 1, 12)], pal: palTop(b, [mix(62, 56, t), L + 26], 90, [[mix(3, -8, t), L + 2], [18, L + b.trunk - 7]]), face: -.5, box: [-84, -20, 118, 176] });
  },
  'knee-across'(b, t) {   // 從上面看：仰躺，一腳屈膝跨過身體放到另一邊，另一邊的手按著膝蓋，頭轉向反方向
    const L = b.thigh + b.shank, n = [mix(-9, -36, t), mix(L + 10, L - 2, t)], a = [mix(-5, -36, t), mix(L - 22, L - 42, t)];
    return topLie(b, { legs: [legStraight(b, -1), [[7, L], n, a]], up: [1], arms: [armOn(b, -1, add(n, -1, 6), 12), armT(b, 1, mix(40, 84, t))], armsOver: true, face: .9 * t, box: [-62, -14, 84, 172] });
  },
  'belt-crossover'(b, t) {   // 從上面看：仰躺，帶子套在一隻腳上，腿伸直跨過身體擺到另一邊，拉帶子
    const l = legStraight(b, 1, mix(-8, -98, t)), L = b.thigh + b.shank, h = [mix(-4, -30, t), L + b.trunk * mix(.5, .62, t)], q = l[2], e = add(q, mix(-2, -9, t), mix(-9, 2, t));
    return topLie(b, { legs: [legStraight(b, -1), l], up: [1], arms: [armOn(b, -1, h, 8), armT(b, 1, 70)], armsOver: true, over: [[h, e, 2.6, BLUE]], box: [-104, -20, 92, 176] });
  },
  'belt-groin'(b, t) {   // 從上面看：仰躺，帶子套在一隻腳上，腿伸直往外側打開，輕輕拉帶子
    const l = legStraight(b, 1, mix(6, 78, t)), L = b.thigh + b.shank, h = [mix(14, 36, t), L + b.trunk * .42], q = l[2], e = add(q, mix(2, 9, t), mix(-9, -2, t));
    return topLie(b, { legs: [legStraight(b, -1), l], arms: [armT(b, -1, 40), armOn(b, 1, h, 10)], armsOver: true, over: [[h, e, 2.6, BLUE]], box: [-62, -14, 104, 172] });
  },
  'iron-cross-prone': Object.assign((b, t) => {   // 從上面看：趴著、兩手往兩邊張開，一腳屈膝往背後跨到對側的手附近，左右輪流
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .04, .46) - ease(u, .54, .96), L = b.thigh + b.shank, l = legStraight(b, s), q = [[s * 7, L], mixP(l[1], [-s * 24, L - 17], k), mixP(l[2], [-s * 56, L + 8], k)], o = legStraight(b, -s);
    return topLie(b, { back: true, legs: s > 0 ? [o, q] : [q, o], up: [s > 0 ? 1 : 0], arms: [armT(b, -1, 84), armT(b, 1, 84)], box: [-84, -14, 84, 172] });
  }, { loop: true, sec: 4 }),
  'windmill-supine': Object.assign((b, t) => {   // 從上面看：仰躺、兩手張開，一腿伸直快速跨過身體去碰對側的手附近，左右輪流
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .04, .46) - ease(u, .54, .96), q = legStraight(b, s, mix(3, -112, k), 1 - .25 * Math.sin(Math.PI * k)), o = legStraight(b, -s);
    return topLie(b, { legs: s > 0 ? [o, q] : [q, o], up: [s > 0 ? 1 : 0], arms: [armT(b, -1, 84), armT(b, 1, 84)], box: [-90, -14, 90, 172] });
  }, { loop: true, sec: 4 }),
  'side-quad-stretch'(b, t) {   // 從上面看：側躺，下面的腿屈膝放在前面穩住，上面的膝蓋往後彎、手抓腳，髖往前推
    return sideTop(b, t, false);
  },
  'side-belt-quad'(b, t) { return sideTop(b, t, true); },   // 從上面看：側躺，帶子套在上面那隻腳、從肩膀上面拉，腳跟往屁股靠
  'side-reach-stretch'(b, t) {   // 從上面看：側躺，下面的膝蓋彎在前面，上面的腿伸直，手臂伸過頭，另一手拉著手腕
    const hip = [0, 60], shoulder = go(hip, b.trunk, mix(90, 84, t)), a = mix(130, 76, t), e = arm(b, shoulder, a, a), k2 = go(hip, b.thigh, 218), knee = go(hip, b.thigh, 268), g = mixP(e.elbow, e.hand, .72);
    return { top: true, hip, shoulder, knee, ankle: go(knee, b.shank, 270), foot: go(go(knee, b.shank, 270), 14, 214), knee2: k2, ankle2: go(k2, b.shank, 300), toe2: go(go(k2, b.shank, 300), 14, 232), ...e, hand2: g, elbow2: joint(shoulder, g, b.upper, b.fore, 1), mat: [-100, 12, 104, 92] };
  },
  'side-groin-stretch'(b, t) {   // 側躺、臉朝著我們：下面的膝蓋彎在前面，上面的腿往上抬，手抓住膝蓋後面往肩膀拉
    const L = b.thigh + b.shank, Y = L + b.trunk, s2 = b.shoulders / 2, a = mix(50, 128, t), n = [7 + b.thigh * Math.sin(a * RADF), L - b.thigh * Math.cos(a * RADF)], k = mix(20, 58, t), c = a - k, q = [n[0] + b.shank * Math.sin(c * RADF), n[1] - b.shank * Math.cos(c * RADF)], h = add(n, -3, mix(6, -5, t));
    return { free: true, fig: { at: [Y, s2 + 5], rot: 90, legs: [[[-7, L], [-11, L - 24], [-12, L - 38]], [[7, L], n, q]], up: [1], arms: [[[-s2 + 1, Y - 2], [-s2 + 2, Y + 29], [-4, Y + 33]], armOn(b, 1, h, 6)], armsOver: true, box: [-40, -4, 150, 116] } };
  },
  'groin-partner-straight'(b, t) {   // 仰躺（從頭那邊看過去）：兩腿往上伸直，夥伴扶著腳踝慢慢往兩邊推開
    const a = mix(14, 46, t), L = b.thigh + b.shank, H = L + 24 + 32, y = H - L, leg = d => { const u = [d * Math.sin(a * RADF), Math.cos(a * RADF)], h = [d * 7, y]; return [h, add(h, u[0] * b.thigh * .9, u[1] * b.thigh * .9), add(h, u[0] * L * .88, u[1] * L * .88)]; }, l = [leg(1), leg(-1)], g = l.map(q => mixP(q[1], q[2], .8)).reverse();
    return headView(b, { legs: l, pal: palFace(b, 40, mix(6, 42, t), g), pad: [-84, -4, 84, 212] });
  },
  'groin-partner-bent'(b, t) {   // 仰躺（從頭那邊看過去）：膝蓋往兩邊打開、腳掌相對，夥伴把膝蓋慢慢往地上壓
    const L = b.thigh + b.shank, H = L + 24 + 32, y = H - L, x = mix(24, 39, t), v = mix(y + 33, y + 15, t), l = [1, -1].map(d => [[d * 7, y], [d * x, v], [d * 6, y + 30]]);
    return headView(b, { legs: l, pal: palFace(b, 52, 52, [[-x, v + 4], [x, v + 4]], 40), pad: [-66, -4, 66, 172] });
  },
  'elbows-back-partner'(b, t) {   // 坐在地上、手放後腦勺；夥伴跪在後面，扶著手肘慢慢往後拉
    const j = sitFloor(b, 0, true), s = j.shoulder, hand = add(s, -5, 15), elbow = add(s, mix(7, -14, t), mix(3, 15, t));
    return { ...j, hand, elbow, pal: palKneel(b, -50, { tr: 2 }, add(elbow, -3, -2), add(elbow, -4, 1)) };
  },
  'seated-biceps-partner'(b, t) {   // 坐在地上、膝蓋彎，手臂往後伸直；夥伴站在後面拉著手腕慢慢往上抬
    const j = sitFloor(b, 4, true), e = arm(b, j.shoulder, mix(-120, -94, t), mix(-120, -94, t));
    return { ...j, ...e, pal: palBack(b, mix(-80, -96, t), { a: 22, k: 112, tr: mix(58, 46, t) }, e.hand, e.hand) };
  },
  'seated-shoulder-partner'(b, t) {   // 坐在地上、手臂往兩邊伸直（朝著我們，看起來短），夥伴在後面拉著手腕慢慢往後帶
    const j = sitFloor(b, 2, true), s = j.shoulder, hand = add(s, mix(-6, -47, t), mix(-9, -5, t));
    return { ...j, hand, elbow: add(mixP(s, hand, .52), 0, -1), pal: palKneel(b, mix(-56, -82, t), { tr: 10 }, hand, hand) };
  },
  'overhead-lat-partner'(b, t) { return overArm(b, t, true); },   // 坐在地上、一手舉高彎肘碰背；夥伴扶著上臂和手腕，把上臂往後往上推
  'overhead-triceps-partner'(b, t) { return overArm(b, t, false); },   // 同樣坐姿；夥伴扶著手肘，把手腕往下壓
  'seated-glute-partner'(b, t) {   // 坐在地上、一腳腳踝跨在另一腳膝蓋上，上身往前；夥伴在後面推肩膀
    const j0 = sitFloor(b, mix(4, 27, t), true), A0 = [b.thigh * 1.62, 1], j = { ...j0, ankle: A0, knee: knee2Of(b, j0.hip, A0) }, s = j.shoulder, kn = j.knee, an = add(kn, 5, 6), nk = go(an, b.shank, dirOf(an, add(j.hip, 4, 15))), hand = [mix(8, 20, t), 5];
    return { ...j, ankle2: j.ankle, knee2: kn, toe2: add(j.ankle, 17, -1), knee: nk, ankle: an, foot: add(an, 12, 8), hand, elbow: joint(s, hand, b.upper, b.fore, 1), look: 8, pal: palBack(b, mix(-36, -24, t), { a: 14, k: 138, tr: mix(36, 50, t) }, add(s, -6, -2), add(s, -3, 1)) };
  },
  'seated-hamstring-partner'(b, t) {   // 坐在地上、兩腿伸直，上身往前；夥伴在後面推肩膀，慢慢往前壓
    const j = sitFloor(b, mix(16, 50, t)), s = j.shoulder, hand = near1(b, s, [mix(62, 80, t), 14]);
    return { ...j, hand, elbow: lowOf(b, s, hand), look: 6, pal: palBack(b, mix(-32, -14, t), { a: 14, k: 136, tr: mix(42, 64, t) }, add(s, mix(-6, -8, t), 0), add(s, mix(-3, -4, t), 3)) };
  },
  'lying-hamstring-partner'(b, t) {   // 仰躺、一腿伸直抬高；夥伴跪在旁邊扶著腳踝，慢慢往頭的方向推
    const s = [0, 6], hip = [b.trunk, 6], a = mix(28, -14, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a);
    return { ...supine(b), ...floorArm(b), knee, ankle, foot: go(ankle, 14, a + 4 - 90), knee2: [hip[0] + b.thigh, 6], ankle2: [hip[0] + b.thigh + b.shank, 5], toe2: [hip[0] + b.thigh + b.shank + 3, 18], pal: palKneel(b, mix(122, 104, t), { tr: mix(-2, 14, t), flip: true }, mixP(knee, ankle, .82), add(knee, 3, 4), { under: true }), box: [[s[0] - 34, 0], [178, 0]] };
  },
  'prone-quad-partner'(b, t) {   // 趴著、一腳膝蓋彎起來；夥伴跪在旁邊，扶著腳踝慢慢往屁股推
    const hip = [0, 9], shoulder = [b.trunk, 8], a = mix(-88, -80, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, mix(-6, 44, t)), hand = [b.trunk + 24, 4];
    return { hip, shoulder, knee, ankle, foot: go(ankle, 14, mix(-40, -6, t) + 60), knee2: [-b.thigh, 6], ankle2: [-b.thigh - b.shank, 5], toe2: [-b.thigh - b.shank - 15, 2], hand, elbow: [b.trunk + 18, 5], look: -14, pal: palKneel(b, mix(-76, -66, t), { tr: mix(10, 24, t) }, add(ankle, -3, -2), add(knee, -2, 7), { under: true }) };
  },
  'chair-leg-sweep'(b, t) {   // 正面：坐在椅子上、兩手抓椅子兩邊，一腿伸直抬起來，慢慢往外側移
    const y = sitY(b), H = b.shank + 5, s2 = b.shoulders / 2, k = ease(t, 0, .35), a = 74 * ease(t, .3, 1), F = mixP([12, 0], [13 + (b.thigh + b.shank) * .9 * Math.sin(a * RADF), mix(H - 16, H - 24, Math.sin(a * RADF))], k), N = mixP([12, H - 5], mixP([6, H], F, .5), k);
    return frontPose(b, { sit: true, spread: 12, legs: [0, [[6, H], N, F, add(F, 7, 0)]], arms: [-1, 1].map(d => ({ pts: [[d * (s2 + 7), y - b.upper + 2], [d * 20, H - 1]] })), lines: stool(b, 24).map(l => ({ ...l, behind: true })), pad: [[-40, 0], [96, 0]] });
  },
  'chair-side-bend'(b, t) {   // 正面：坐在椅子上，一手舉過頭往另一邊側彎，另一手扶著椅子
    const y = sitY(b), T = 30 * t, W = tip(b, T, 0, y), s2 = b.shoulders / 2, H = b.shank + 5;
    return frontPose(b, { sit: true, spread: 13, lean: { tilt: T, x: 0 }, over: 'head', arms: [{ pts: [W([-s2 - 5, y + b.upper * .95]), W([mix(-s2, 2, t), y + b.upper + b.fore * .9])] }, { pts: [mixP(W([s2, y]), [24, H], .5).map((v, i) => i ? v : v + 9), [24, H - 1]] }], lines: stool(b, 24).map(l => ({ ...l, behind: true })), pad: [[-44, 0], [60, 0]] });
  },
  'stick-overhead-stretch'(b, t) { return stick(b, t, false); },   // 正面：兩手寬握棍子，從大腿前面直直舉過頭，慢慢放到頭後面
  'stick-behind-stretch'(b, t) { return stick(b, t, true); },   // 背面：棍子在屁股後面、兩手寬握，手伸直往後往上抬
  'ball-chest-stretch'(b, t) {   // 四足跪姿，球在身體另一邊：遠的那隻手肘放在球上、手臂往外張，胸口慢慢往地上沉
    const r = 27, hip = [mix(0, -6, t), b.thigh + mix(4, 2, t)], shoulder = go(hip, b.trunk, mix(75, 99, t)), hand = [56, 2], c = [shoulder[0] + 4, r];
    return { hip, shoulder, knee: [0, 4], ankle: [-b.shank, 4], foot: [-b.shank - 10, 2], hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), elbow2: [c[0] + 3, 2 * r + 5], hand2: [c[0] + 28, 2 * r + 3], balls: [[c[0] + 6, r, r, '#5b8fd9']], look: -12 };
  },
  'crossover-reverse-lunge': Object.assign((b, t) => {   // 正面：一腳往後跨弓箭步蹲下去，上身轉向前腳那邊，左右輪流
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .04, .44) - ease(u, .56, .96), L = b.thigh + b.shank, H = L * .985 - 34 * k, y = H + b.trunk, f = legTo(b, s, H, [s * 11, 0], 9 * k), g0 = legTo(b, -s, H, [-s * 11, 0], 0), g1 = [[-s * 6, H], [-s * 13, 14], [-s * 12, 15], [-s * 13, 12]], g = g0.map((q, i) => add(mixP(q, g1[i], k), 0, 0)), s2 = b.shoulders / 2, sx = 1 - .34 * k, c = [s * 26 * k, y - 19];
    return frontPose(b, { drop: L, shYTo: y, lean: { tilt: 0, x: 0, sx }, face: .7 * s * k, over: true, legs: s > 0 ? [g, f] : [f, g], arms: [-1, 1].map(d => ({ pts: [[mix(d * (s2 + 8), d * s2 * .7 + c[0] * .6, k), y - 26], add(c, d * 4, 0)] })), pad: [[-46, 0], [46, 0]] });
  }, { loop: true, sec: 4.4 }),
  'dancers-stretch'(b, t) {   // 坐在地上、一腿伸直，另一腿屈膝跨過去；遠的手伸過來扣住膝蓋外側、近的手撐到後面地上，上身轉過來
    const hip = [0, 8], shoulder = go(hip, b.trunk, mix(6, -3, t)), ankle = [b.thigh * .8, 2], knee = knee2Of(b, hip, ankle), hand = mixP(add(knee, 1, 3), add(knee, 5, -15), t), h2 = mixP(add(knee, 3, 1), [-27, 3], ease(t, .05, .85));
    return { hip, shoulder, ankle, knee, foot: [ankle[0] + b.foot * .7, 1], knee2: [b.thigh, 7], ankle2: [b.thigh + b.shank, 6], toe2: [b.thigh + b.shank + 3, 19], hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), hand2: h2, elbow2: joint(shoulder, h2, b.upper, b.fore, -1), look: -16 * t };
  },
  'ball-prone-balance'(b, t) {   // 肚子趴在抗力球上，手往前走、撐直手臂，兩腿抬起來伸直
    const r = 27, hip = [mix(-4, 2, t), 2 * r + mix(4, 7, t)], shoulder = go(hip, b.trunk, mix(104, 92, t)), hand = [shoulder[0] + mix(-2, 8, t), 2], a = mix(-132, -82, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, mix(-104, -80, t)), g = near1(b, shoulder, hand);
    return { hip, shoulder, hand: g, elbow: joint(shoulder, g, b.upper, b.fore, -1), knee, ankle, foot: go(ankle, 14, mix(-140, -100, t)), balls: [[mix(8, 14, t), r, r, '#5b8fd9']], look: -24, box: [[-118, 0]] };
  },
  'kneeling-hip-circles': Object.assign((b, t) => {   // 從背後看四足跪姿：一腿屈膝離地，膝蓋往外畫一個大圈
    const H = b.thigh + 4, bt = 13, y = H + bt, w = 2 * Math.PI * t, n = [mix(0, 1, 1) * (27 + 15 * Math.sin(w)), 33 - 14 * Math.cos(w)], s2 = b.shoulders / 2;
    return frontPose(b, { crop: true, drop: b.thigh + b.shank, shYTo: y, bt, rear: true, upLegs: [1], legs: [[[-7, H], [-9, 6], [-9, 3], [-10, 1]], [[7, H], n, add(n, -3, -11), add(n, -3, -13)]], arms: [-1, 1].map(d => ({ pts: [[d * (s2 + 2), y * .5], [d * (s2 + 1), 2]] })), pad: [[-46, 0], [58, 0]] });
  }, { loop: true }),
  'hug-a-ball'(b, t) {   // 跨坐在抗力球前，屁股往下沉、兩手抱著球，腳踩平、膝蓋在腳踝上面
    const r = 27, ankle = [26, 0], hip = mixP([-12, 44], [-16, 20], t), shoulder = go(hip, b.trunk, mix(28, 24, t)), c = [hip[0] + r + 8, r], hand = add(c, r * .72, r * .6);
    return { hip, ankle, knee: knee2Of(b, hip, ankle), shoulder, hand, elbow: lowOf(b, shoulder, hand), look: 6, balls: [[...c, r, '#5b8fd9']] };
  },
  'roll-it-band'(b, t) {   // 側躺（臉朝我們）：前臂撐地、下面的大腿外側壓在滾筒上，上面的腳踩在前面，從髖滾到膝蓋
    const L = b.thigh + b.shank; return sideRollOn(b, t, L - b.thigh * .18, L - b.thigh * .84, true);
  },
  'roll-peroneals'(b, t) { return sideRollOn(b, t, b.shank * .86, b.shank * .22, false); },   // 側躺：滾筒在小腿外側，屁股離地，從膝蓋下面滾到腳踝上面
  'roll-lat'(b, t) {   // 側躺：滾筒在腋下後面，手伸過頭，髖和腳留在地上，上身來回滾一點點
    const L = b.thigh + b.shank, Y = L + b.trunk, s2 = b.shoulders / 2, at = mix(Y - 12, Y - 26, t), X = 60, tilt = -7.5, r = (90 + tilt) * RADF, mv = q => [q[0] * Math.cos(r) - q[1] * Math.sin(r), q[0] * Math.sin(r) + q[1] * Math.cos(r)], o = mv([-s2 * .84, at]), O = [X - o[0], 2 * ROLL - 1 - o[1]], inv = q => { const u = q[0] - O[0], v = q[1] - O[1]; return [u * Math.cos(r) + v * Math.sin(r), -u * Math.sin(r) + v * Math.cos(r)]; }, S = add(O, ...mv([-s2 + 1, Y - 2])), H = add(O, ...mv([7, L])), ak = inv([H[0] + 82, 5]), fo = inv([H[0] + 44, 6]);
    return { free: true, fig: { at: O, rot: 90 + tilt, legs: [[[-7, L], mixP([-7, L], ak, .5), ak], [[7, L], inv([H[0] + 30, 34]), fo]], up: [1], arms: [[[-s2 + 1, Y - 2], inv([S[0] - 29, 10]), inv([S[0] - 56, 5])], [[s2 - 1, Y - 2], [s2 + 2, Y - 26], [1, Y - 40]]], armsOver: true, balls: [[X, ROLL, ROLL, GREY]], box: [-30, -4, X + Y - 4, 80] } };
  },
  'roll-upper-arm'(b, t) {   // 側躺：上臂外側壓在滾筒上，屁股抬離地，重量放在手臂和腳上
    const L = b.thigh + b.shank, Y = L + b.trunk, s2 = b.shoulders / 2, X = 46, u = 15 * (1 - t), tilt = mix(-12, -5.5, t), r = (90 + tilt) * RADF, el = Y - 16, mv = q => [q[0] * Math.cos(r) - q[1] * Math.sin(r), q[0] * Math.sin(r) + q[1] * Math.cos(r)], o = mv([-s2 + 1, el]);
    return { free: true, fig: { at: [X - o[0], 2 * ROLL - o[1]], rot: 90 + tilt, legs: [[[-7, L], [-9 + u / 2, b.shank], [-12 + u, 2]], [[7, L], [6 + u / 2, b.shank], [0 + u, 3]]], arms: [[[-s2 + 3, Y - 4], [-s2 - 1, Y - 30], [-s2 + 15, Y - 46]], [[s2 - 1, Y - 2], [s2 + 5, Y - 30], [s2 - 6, Y - 54]]], armsOver: true, balls: [[X, ROLL, ROLL, GREY]], box: [-14, -4, X + Y + 2, 84] } };
  },
  'roll-adductor'(b, t) {   // 從上面看：趴著、前臂撐地，一腿往外打開、大腿內側壓在滾筒上，從髖滾到膝蓋
    const L = b.thigh + b.shank, Y = L + b.trunk, x = mix(10, -12, t), X = 30, n = [7 + b.thigh * .94, L - 15], s2 = b.shoulders / 2, q = topLie(b, { back: true, legs: [legStraight(b, -1), [[7, L], n, add(n, 4, -b.shank)]], arms: [-1, 1].map(d => [[d * (s2 - 1), Y - 2], [d * (s2 + 3), Y + 6], [d * 9, Y + 32]]), mat: null });
    const f = q.fig; return { free: true, fig: { ...f, at: [f.at[0], x], bars: [[[Y - L - 14, X], [Y - L + 36, X], 15, GREY2]], mat: [-38, -38, Y + 14, 62], box: [-46, -42, Y + 18, 72] } };
  },
  'belt-prone-quad'(b, t) {   // 趴著，帶子套在一隻腳上、從肩膀上面拉：膝蓋彎、大腿離地
    const hip = [0, mix(9, 11, t)], shoulder = go(hip, b.trunk, mix(91, 84, t)), a = mix(-90, -68, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, mix(-20, 24, t)), foot = go(ankle, 14, mix(10, 60, t)), hand = add(shoulder, mix(12, 20, t), mix(24, 26, t));
    return { hip, shoulder, knee, ankle, foot, knee2: [-b.thigh, 6], ankle2: [-b.thigh - b.shank, 5], toe2: [-b.thigh - b.shank - 15, 2], hand, elbow: joint(shoulder, hand, b.upper, b.fore, 1), fore: [[hand, foot, 2.6, BLUE]], look: -18 };
  },
  'neck-press-hold': Object.assign((b, t) => {   // 手壓著額頭、頭用力往前頂但不動；再換手放後腦勺、頭往後頂
    const j = stand(b, 0, 180, 0), s = j.shoulder, k = ease(t, .4, .52) - ease(t, .88, 1), push = Math.abs(Math.sin(2 * Math.PI * t)), F = add(s, 15, 24), B = add(s, -13, 21), hand = add(mixP(F, B, k), 0, 22 * Math.sin(Math.PI * k));
    return { ...j, hand, elbow: add(s, mix(25, 5, k), mix(-2, 2, k) + 14 * Math.sin(Math.PI * k)), look: 3 * push * (1 - 2 * k) };
  }, { loop: true, sec: 6 }),
  'knee-circles': Object.assign((b, t) => {   // 正面：兩腿併著、手扶著腰，膝蓋一起畫圓
    const w = 2 * Math.PI * t, x = 9 * Math.sin(w), L = b.thigh + b.shank, H = L * .975 - 4 + 3 * Math.cos(w), y = H + b.trunk, kx = x * 1.5, n = b.shank - 1 + 3.4 * Math.cos(w);
    return frontPose(b, { drop: L, shYTo: y, arms: [-1, 1].map(d => akimbo(b, d, y)), over: false, legs: [-1, 1].map(d => [[d * 6, H], [d * 6.5 + kx, n], [d * 6.5, 0], [d * 12, -.6]]), pad: [[-36, 0], [36, 0]] });
  }, { loop: true }),
  'standing-waist-twist': Object.assign((b, t) => {   // 正面：兩腳與肩同寬、手扠腰，從腰往一邊轉停一下，再轉另一邊
    const k = Math.sign(Math.sin(2 * Math.PI * t)) * Math.abs(Math.sin(2 * Math.PI * t)) ** .6, a = Math.abs(k), y = standY(b), s2 = b.shoulders / 2, near = Math.sign(k) || 1;
    return frontPose(b, { spread: 13, lean: { tilt: 0, x: 0, sx: 1 - .4 * a }, face: k, over: true, arms: [-1, 1].map(d => { const f = d === -near ? 1 : 0; return { pts: [[d * (s2 + 13) * (1 - .4 * a) + k * (f ? 21 : 3), y - 24 - (f ? 3 * a : 0)], [d * (s2 - 2) * (1 - .25 * a) + k * (f ? 9 : 0), y - 45]] }; }), pad: [[-40, 0], [40, 0]] });
  }, { loop: true, sec: 5 }),
  'neck-roller'(b, t) {   // 站著，兩手拿小滾筒放在脖子後面，從上往下慢慢滾
    const j = stand(b, 0, 180, 0), s = j.shoulder, c = add(s, mix(-7.6, -7.4, t), mix(12, 1, t));
    return { ...j, hand: add(c, 2, -1), elbow: add(s, 9, mix(-6, -15, t)), discs: [[...c, 4.4, GREY]], look: 22 };
  },
  'bench-quad-hang'(b, t) {   // 仰躺在平椅上，靠外面的腿垂下去、膝蓋往後彎，同一邊的手抓住腳背；腳往手裡壓、髖往上頂
    const j = lie(b, 50), s = j.shoulder, hip = add(j.hip, 0, 3 * t), a = mix(122, 138, t), knee = go(hip, b.thigh, a), ankle = go(knee, b.shank, a + mix(112, 122, t)), hand = near1(b, s, add(ankle, 0, 3));
    return { ...j, shoulder: s, hip, ankle2: j.ankle, knee2: j.knee, toe2: add(j.ankle, 17, -1), knee, ankle, foot: go(ankle, 14, mix(262, 284, t)), hand, elbow: joint(s, hand, b.upper, b.fore, 1), boxes: openBench(j) };
  },
  'wall-lat-lean'(b, t) {   // 正面：一手彎著、前臂貼在牆上，身體慢慢往手臂那邊靠
    const y = standY(b), s2 = b.shoulders / 2, T = 15 * t, W = tip(b, T, 5 * t, y), X = s2 + 24, S = W([s2, y]), el = [X - 5, y + 18];
    return frontPose(b, { spread: 10, lean: { tilt: T, x: 5 * t }, legs: [-1, 1].map(d => [[d * 6 + 5 * t, y - b.trunk], [d * 8 + 2 * t, b.shank], [d * 10, 0], [d * 17, -.6]]), arms: [[6], { pts: [el, [X - 5, y + 18 + b.fore * .95]] }], over: 'head', lines: [{ pts: [[X, 0], [X + 8, y + 62]], sq: true, c: 'wood' }], pad: [[-40, 0], [X + 12, 0]] });
  },
  'half-locust'(b, t) {   // 趴著，一手墊在髖下面，另一手往後抓住腳，腳往上抬、肩膀離地
    const hip = [0, 9], shoulder = go(hip, b.trunk, mix(90, 66, t)), a = mix(-90, -74, t), knee = go(hip, b.thigh, a), c = mix(56, 40, t), ankle = go(knee, b.shank, c), hand = near1(b, shoulder, add(ankle, 2, 3));
    return { hip, shoulder, knee, ankle, foot: go(ankle, 13, c - 14), knee2: [-b.thigh, 6], ankle2: [-b.thigh - b.shank, 5], toe2: [-b.thigh - b.shank - 15, 2], hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), hand2: [6, 4], elbow2: [mix(30, 25, t), mix(4, 12, t)], look: mix(-10, -22, t), box: [[0, 66]] };
  },
  'ankle-inversion-belt'(b, t) { return soleTurn(b, t, -1); },   // 側面：坐在地上、一腿往我們這邊伸直，帶子勾住腳，把腳底往內轉
  'ankle-eversion-belt'(b, t) { return soleTurn(b, t, 1); },   // 同樣坐法，把腳底往外轉
  'ball-pyramid'(b, t) {   // 抗力球在肚子下面，往前滾到髖在球頂、變成最高點，手和腳都撐在地上
    const r = 30, hip = mixP([-31, 42], [2, 2 * r + 10], t), shoulder = mixP([hip[0] + 33, 2 * r + 10], [hip[0] + 33, 2 * r - 26], t), d = dirOf(hip, shoulder), s = go(hip, b.trunk * .97, d), hand = near1(b, s, [mix(44, 62, t), 2]), ankle = mixP([-58, 8.5], [-50, 8.5], t), knee = joint(ankle, hip, b.shank, b.thigh, t > .5 ? -1 : -1);
    return { hip, shoulder: s, hand, elbow: joint(s, hand, b.upper, b.fore, -1), ankle, knee, toes: true, balls: [[4, r, r, '#5b8fd9']], look: mix(0, 16, t) };
  },
  'runners-stretch'(b, t) {   // 一腳在後伸直、兩手撐在前腳兩邊；屁股往上推再慢慢往下沉
    const a = [0, 0], z = [-96, 7], hip = mixP([-34, 62], [-27, 38], t), shoulder = go(hip, b.trunk, mix(106, 74, t)), hand = near1(b, shoulder, [14, 2]), L = b.thigh + b.shank, B = add(hip, 0, 0), d = Math.hypot(z[0] - B[0], z[1] - B[1]), Z = d > L * .99 ? mixP(B, z, L * .99 / d) : z;
    return { hip, shoulder, ankle: a, knee: kneeOf(b, a, hip), ankle2: Z, knee2: joint(hip, Z, b.thigh, b.shank, 1), toe2: [Z[0] + 9, Math.max(1, Z[1] - 10)], hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), look: -10 };
  },
  'seated-side-reach'(b, t) {   // 正面：坐在地上、腳掌相對，一手撐在旁邊，另一手放頭後面、手肘往天花板抬，上身側彎
    const H = 9, y = H + b.trunk, T = 32 * t, W = tip(b, T, 0, y), s2 = b.shoulders / 2, S = W([s2, y]), g = [s2 + 21, 2];
    return frontPose(b, { crop: true, drop: b.thigh + b.shank, shYTo: y, lean: { tilt: T, x: 0 }, over: 'head', legs: [-1, 1].map(d => [[d * 6, H + 2], [d * 35, 15], [d * 5, 5], [d * 1, 5]]), arms: [{ pts: [W([-s2 - mix(13, 8, t), y + mix(10, 24, t)]), W([-9, y + 15])] }, { pts: [add(mixP(S, g, .5), 6, 2), g] }], pad: [[-54, 0], [62, 0]] });
  },
  'chair-spinal-twist': Object.assign((b, t) => {   // 正面：坐在椅子上、手抱頭，上身轉向一邊，再往前彎、手肘伸向膝蓋內側的地上，回來換邊
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .03, .26) - ease(u, .78, .97), q = ease(u, .3, .52) - ease(u, .6, .8), H = b.shank + 5, bt = b.trunk * (1 - .62 * q), y = H + bt, s2 = b.shoulders / 2, tilt = s * 15 * q, sx = 1 - .32 * k, duck = 15 * q, W = z => { const c = Math.cos(tilt * RADF), n = Math.sin(tilt * RADF), h = z[1] - H; return [z[0] * c + h * n, H - z[0] * n + h * c]; };
    return frontPose(b, { sit: true, spread: 21, shYTo: y, bt, lean: { tilt, x: 0, sx }, face: .8 * s * k, duck, over: 'head', arms: [-1, 1].map(d => ({ pts: [mixP(W([d * (s2 + 14) * (1 - .25 * k) + s * (d === -s ? 9 : 0) * k, y + 9]), d === -s ? [s * 5, 15] : W([d * (s2 + 12), y + 14]), q), W([d * 11, y + 16 - duck])] })), lines: stool(b, 20).map(l => ({ ...l, behind: true })), pad: [[-44, 0], [44, 0]] });
  }, { loop: true, sec: 6 }),
  'standing-hip-circles': Object.assign((b, t) => {   // 正面：單腳站、扶著柱子，另一腳膝蓋抬到 90 度，往外打開畫一個大圈
    const w = 2 * Math.PI * t, L = b.thigh + b.shank, H = L * .985, y = H + b.trunk, s2 = b.shoulders / 2, n = [21 + 15 * Math.sin(w), H - 11 + 11 * Math.cos(w)], X = -s2 - 24, hd = [X + 3, y - 26];
    return frontPose(b, { drop: L, shYTo: y, legs: [[[-6, H], [-7, b.shank], [-7, 0], [-14, -.6]], [[6, H], n, add(n, mix(2, 5, (1 + Math.sin(w)) / 2), -b.shank * .88), add(n, 9, -b.shank * .9)]], arms: [{ pts: [[-s2 - 13, y - 27], hd] }, akimbo(b, 1, y)], lines: [post(X, y + 20)], pad: [[X - 8, 0], [54, 0]] });
  }, { loop: true }),
  'standing-hip-flexor'(b, t) {   // 一腳稍微在前，兩膝微彎、後腳跟抬起來，後腳那邊的髖往前推
    const hip = [mix(-4, 2, t), mix(80, 74, t)], a = [13, 0], z = [-22, mix(1, 9, t)], shoulder = go(hip, b.trunk, mix(0, -4, t)), e = arm(b, shoulder, 196, 100);
    return { hip, shoulder, ankle: a, knee: kneeOf(b, a, hip), ankle2: z, knee2: knee2Of(b, hip, z), toe2: [-22 + b.foot * .62, 0], ...e, hand: add(hip, 3, 6), elbow: joint(shoulder, add(hip, 3, 6), b.upper, b.fore, 1) };
  },
  'pelvic-tilt-stand': Object.assign((b, t) => {   // 站著、膝蓋微彎，骨盆前後輕輕擺，最後停在尾骨往前收的位置
    const w = Math.sin(2 * Math.PI * t), j = stand(b, 9, 158, 4), hip = add(j.hip, 4.5 * w, .5), shoulder = [j.hip[0] + 3, hip[1] + b.trunk * .992], h = add(hip, 4, 8);
    return { ...j, hip, knee: kneeOf(b, j.ankle, hip), shoulder, spine: [hip[0] - 1 - 8 * w + 3, hip[1] + b.trunk * .42], hand: h, elbow: joint(shoulder, h, b.upper, b.fore, 1) };
  }, { loop: true }),
  'stomach-vacuum'(b, t) {   // 站直、手扠腰，吐氣把肚子往內收到底，停住
    const j = tall(b), h = add(j.hip, 3, 7); return { ...j, suck: t, hand: h, elbow: joint(j.shoulder, h, b.upper, b.fore, 1) };
  },
  'greatest-stretch': Object.assign((b, t) => {   // 大弓箭步蹲低上身直 → 前腳那邊的手肘放到腳旁邊的地上 → 兩手撐在前腳兩側、前腿伸直腳跟著地
    const q = keys(t, [[0, { h: [-26, 31], n: 2, g: [-14, 32] }], [.12, { h: [-26, 31], n: 2, g: [-14, 32] }], [.36, { h: [-30, 37], n: 99, g: [46, 4] }], [.52, { h: [-30, 37], n: 99, g: [46, 4] }], [.72, { h: [-38, 70], n: 122, g: [8, 2] }], [.82, { h: [-38, 70], n: 122, g: [8, 2] }], [1, { h: [-26, 31], n: 2, g: [-14, 32] }]]);
    const a = [14, 0], L = b.thigh + b.shank, shoulder = go(q.h, b.trunk, q.n), z = [-94, 8], d = Math.hypot(z[0] - q.h[0], z[1] - q.h[1]), Z = d > L * .99 ? mixP(q.h, z, L * .99 / d) : z, hand = near1(b, shoulder, q.g), low = ease(t, .2, .36) - ease(t, .52, .68), h2 = near1(b, shoulder, [q.g[0] - 8 * low, q.g[1]]), flat = [shoulder[0] + 1, 4];
    return { hip: q.h, shoulder, ankle: a, knee: kneeOf(b, a, q.h), ankle2: Z, knee2: joint(q.h, Z, b.thigh, b.shank, 1), toe2: [Z[0] + 9, Math.max(1, Z[1] - 9)], ...(t > .68 && t < .84 ? { foot: [a[0] + 9, 15 * (ease(t, .66, .72) - ease(t, .82, .88)) + 1] } : {}), hand: hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), hand2: h2, elbow2: joint(shoulder, h2, b.upper, b.fore, -1), look: -8 * low };
  }, { loop: true, sec: 8 }),
  'wrist-circles': Object.assign((b, t) => {   // 正面：兩手往兩邊平舉、手掌朝下，只有手腕轉圈
    const y = standY(b), s2 = b.shoulders / 2, w = 2 * Math.PI * t, X = s2 + b.upper + b.fore * .9, c = d => [d * X, y - 2], h = d => [d * (X + 11 + 2 * Math.cos(w)), y - 2 + 7 * Math.sin(w)];
    return frontPose(b, { spread: 12, arms: [-1, 1].map(d => ({ pts: [[d * (s2 + b.upper), y - 2], c(d)] })), lines: [-1, 1].flatMap(d => Array.from({ length: 10 }, (_, i) => ({ pts: [0, .5].map(o => [d * (X + 17 + 3 * Math.cos((i + o) * 36 * RADF)), y - 2 + 12 * Math.sin((i + o) * 36 * RADF)]), w: 1.5 }))), discs: [-1, 1].flatMap(d => [0, .33, .66, 1].map(k => [...mixP(c(d), h(d), k), 3.6 - .7 * k, SKIN])), pad: [[-X - 24, 0], [X + 24, 0]] });
  }, { loop: true }),
  'stone-trainer'(b, t) {   // 練抱石球的器材（粗管子下面裝槓片）：跨在上面彎腰抱住 → 抱到大腿上 → 髖和膝伸直站高
    const k = ease(t, 0, .55), up = ease(t, .55, 1), j = squatTo(b, t < .55 ? mix(1, .62, k) : mix(.62, 0, up), 30, 84, 54), s = j.shoulder, c = mixP(mixP([18, 30], add(squatTo(b, .62, 30, 84, 54).hip, 30, 24), k), [22, b.shank + b.thigh + 26], up), h = near1(b, s, add(c, 10, 3));
    return { ...j, hand: h, elbow: joint(s, h, b.upper, b.fore, -1), bars: [[add(c, 0, -20), add(c, 0, 18), 19, STEEL, 'butt'], [add(c, -17, -20), add(c, 17, -20), 7]], box: [[-46, 0], [52, 0]] };
  },
  'balance-board': Object.assign((b, t) => {   // 正面：站在平衡板上，板子左右晃，兩手張開保持平衡
    const k = turn(t), L = b.thigh + b.shank, a = 7 * k, base = 13, F = d => [d * 17 * Math.cos(a * RADF), base + 5 + d * 17 * Math.sin(-a * RADF) * 1.2], H = base + L * .955, y = H + b.trunk, T = -5 * k;
    return frontPose(b, { drop: L, shYTo: y, lean: { tilt: T, x: 0 }, legs: [-1, 1].map(d => legTo(b, d, H, F(d), 5)), arms: [[66 + 12 * k], [66 - 12 * k]], lines: [{ pts: [[-38 * Math.cos(a * RADF), base + 38 * Math.sin(a * RADF)], [38 * Math.cos(a * RADF), base - 38 * Math.sin(a * RADF)]], c: 'wood', w: 5 }], discs: [[0, 5.5, 5.5, GREY]], back: true, pad: [[-80, 0], [80, 0]] });
  }, { loop: true }),
  'band-leg-side'(b, t) {   // 左邊靠著柱子站、彈力帶套在外側的腳踝：膝蓋打直，腿往外側抬到最高
    const y = standY(b), H = y - b.trunk, s2 = b.shoulders / 2, g = mix(6, 48, t) * RADF, F = [6 + (b.thigh + b.shank) * Math.sin(g), H - (b.thigh + b.shank) * Math.cos(g)], X = -s2 - 28;
    return frontPose(b, { legs: [null, [[6, H], mixP([6, H], F, .5), F, add(F, 6, 0)]], arms: [{ pts: [[-s2 - 14, y - 26], [X + 3, y - 24]] }, akimbo(b, 1, y)], lines: [post(X, y + 10), { pts: [[X, 9], add(F, -2, 5)], c: 'band' }], pad: [[X - 8, 0], [84, 0]] });
  },
  'bear-crawl-sled': Object.assign((b, t) => {   // 腰上綁著帶子拖雪橇，兩手兩腳撐地往前爬，背放平
    const R = (b.upper + b.fore) * .96, hip = [0, 60], shoulder = add(hip, b.trunk * .995, -3), f = q => add(stepOf(q, 15, 11), 12, 7), h = q => add(stepOf(q, 12, 8), shoulder[0] + 4, 2), a = f(t), z = f(t + .5), g = near1(b, shoulder, h(t + .5)), i = near1(b, shoulder, h(t));
    return { hip, shoulder, ankle: a, knee: knee2Of(b, hip, a), foot: add(a, 12, -5), ankle2: z, knee2: knee2Of(b, hip, z), toe2: add(z, 12, -5), hand: g, elbow: joint(shoulder, g, b.upper, b.fore, -1), hand2: i, elbow2: joint(shoulder, i, b.upper, b.fore, -1), ropes: [[add(hip, -7, 3), [-78, 8]]], ...sled(-122), look: -20, box: [[92, 0]] };
  }, { loop: true }),
  'tucked-bar-row'(b, t) {   // 吊在單槓上、膝蓋收到胸口、腿在槓的另一邊、身體往後躺平：彎手肘把身體往上拉，直到腿碰到槓
    const Y = 152, hand = [0, Y], shoulder = mixP([-20, Y - 56], [-27, Y - 32], t), hip = go(shoulder, b.trunk, mix(103, 105, t)), knee = go(hip, b.thigh, mix(-16, -22, t)), ankle = go(knee, b.shank, mix(66, 60, t));
    return { hand, shoulder, hip, knee, ankle, foot: go(ankle, 13, 20), elbow: joint(shoulder, hand, b.upper, b.fore, 1), limbs: [{ pts: [[0, 0], [0, Y + 2]], w: 5 }], discs: [[0, Y, 3.6, '#33241c']], look: 20, box: [[-58, 0], [60, 0], [0, 222]] };
  },
  'bosu-cable-crunch': Object.assign((b, t) => {   // 下背躺在半圓平衡球上：先抓著低滑輪的握把、手臂打直捲腹，再放開握把、上身離開球，兩手放身體旁邊輪流去摸腳跟
    const q = keys(t, [[0, { c: 0, r: 0, a: 74 }], [.2, { c: 1, r: 0, a: 84 }], [.25, { c: 1, r: 0, a: 84 }], [.42, { c: 0, r: 0, a: 74 }], [.52, { c: .62, r: 1, a: 96 }], [.92, { c: .62, r: 1, a: 96 }], [1, { c: 0, r: 0, a: 74 }]]), w = q.r > .99 ? Math.sin(4 * Math.PI * (t - .52) / .4) : 0;
    const hip = [34, 13], shoulder = go(hip, b.trunk, mix(-88, -52, q.c)), ankle = [hip[0] + 50, 0], knee = knee2Of(b, hip, ankle), R = (b.upper + b.fore) * .97, A = go(shoulder, R, q.a), low = x => near1(b, shoulder, [ankle[0] - 26 + x, 15]), hand = mixP(A, low(15 * w), q.r), hand2 = mixP(A, low(-15 * w), q.r), el = h => add(mixP(shoulder, h, b.upper / (b.upper + b.fore)), 0, 2 * q.r), G = mixP(hand, [-88, 14], ease(q.r, 0, .6));
    return { hip, shoulder, spine: [mix(10, 12, q.c), mix(33, 25, q.c)], ankle, knee, hand, elbow: el(hand), hand2, elbow2: el(hand2), look: 12 * q.c, domes: [[8, 23, '#5b8fd9']], ropes: [[G, [-96, 8]]], limbs: [{ pts: [[-98, 0], [-98, 60]], w: 6 }], box: [[-102, 0], [100, 0], [0, 86]] };
  }, { loop: true, sec: 9 }),
  'three-point-push'(b, t) {   // 一手撐地、球放在面前：第一步把球拉到胸口，第二步用力把球往前推出去
    return dash(b, t, [[0, { h: [-10, 57], n: 88, a: [14, 0], z: [-36, 6], p2: 5, g: [8, -55], i: [-34, 4], c: [66, 10] }], [0.053, { h: [-8, 56], n: 86, a: [14, 0], z: [-36, 6], p2: 5, g: [16, -52], i: [14, -52], c: [62, 11] }], [0.445, { h: [32, 66], n: 48, a: [14, 7], z: [66, 0], p2: 0, g: [22, -12], i: [20, -12], c: [93, 88] }], [0.67, { h: [56, 72], n: 40, a: [70, 16], z: [66, 0], p2: 0, g: [20, -12], i: [18, -12], c: [113, 98] }], [0.947, { h: [88, 74], n: 44, a: [118, 0], z: [66, 9], p2: 8, g: [56, -2], i: [55, -4], c: [190, 106] }], [1, { h: [92, 72], n: 46, a: [118, 0], z: [66, 10], p2: 9, g: [52, -14], i: [50, -16], c: [254, 88] }]], true);
  },
  'push-and-sprint'(b, t) {   // 屈膝預備、球拿在腿邊：第一步把球拉到胸口，第二步往前推出去，接著馬上衝刺
    return dash(b, t, [[0, { h: [-14, 60], n: 52, a: [4, 0], z: [-8, 0], p2: 0, g: [10, -46], i: [8, -46], c: [30, 42] }], [0.163, { h: [14, 70], n: 38, a: [44, 0], z: [-8, 7], p2: 6, g: [20, -14], i: [18, -14], c: [66, 95] }], [0.417, { h: [56, 76], n: 34, a: [44, 2], z: [84, 0], p2: 0, g: [56, 0], i: [55, -2], c: [152, 118] }], [0.627, { h: [90, 78], n: 28, a: [114, 20], z: [84, 4], p2: 6, g: [-16, -34], i: [34, -12], c: [254, 90] }], [0.776, { h: [124, 79], n: 24, a: [120, 0], z: [104, 40], p2: 10, g: [2, -42], i: [22, -26], c: [330, 30] }], [1, { h: [156, 79], n: 22, a: [124, 18], z: [178, 24], p2: -2, g: [34, -8], i: [-20, -32], c: [400, 10] }]], true);
  },
  'circus-bell': Object.assign((b, t) => {   // 特大號啞鈴放在兩腳中間：兩手拉起來翻上肩膀，放開一手，微蹲往上蹬，單手推過頭，再放回地上
    const L = b.upper + b.fore, q = keys(t, [[0, { d: 1, c: [15, 12], r: 90, u: 0 }], [.24, { d: 0, c: [14, 92], r: 90, u: 0 }], [.36, { d: .14, c: [14, 122], r: 92, u: 1 }], [.46, { d: .22, c: [15, 114], r: 92, u: 1 }], [.64, { d: 0, c: [3, 194], r: 90, u: 1 }], [.74, { d: 0, c: [3, 194], r: 90, u: 1 }], [.84, { d: .1, c: [14, 120], r: 70, u: .6 }], [.9, { d: .4, c: [26, 74], r: 90, u: 0 }], [1, { d: 1, c: [15, 12], r: 90, u: 0 }]]), j = stand(b, mix(2, 30, q.d), mix(177, 82, q.d), mix(-2, 58, q.d)), s = j.shoulder, h = near1(b, s, q.c), g = mixP(h, near1(b, s, add(s, 24, -34)), q.u);
    return { ...j, hand: h, elbow: softEl(b, s, h), hand2: g, elbow2: softEl(b, s, g), ...bigBell(h, q.r), box: [[-46, 0], [56, 0], [0, 218]] };
  }, { loop: true, sec: 7 }),
  'clock-push-up': Object.assign((b, t) => {   // 從上面看：伏地挺身壓低（手肘往外張）、用力推起來整個人跳離地（變大、影子跑開），一次轉三十度，轉完一整圈
    const n = 12, i = Math.floor(t * n), u = t * n - i, k = ease(u, .46, .8), low = ease(u, .02, .26) - ease(u, .3, .46) + .35 * (ease(u, .76, .87) - ease(u, .87, 1)), air = airOf(u, .46, .8), Y = b.thigh + b.shank + b.trunk, s2 = b.shoulders / 2, rot = (i + k) * 30, r = rot * RADF, z = 1 - .07 * low + .1 * air, at = [Y * .55 * z * Math.sin(r), -Y * .55 * z * Math.cos(r)], C = 108;
    return { free: true, fig: { top: true, back: true, at, rot, zoom: z, shade: [[0, 0, Y, air, low]], arms: [-1, 1].map(d => [[d * (s2 - 1), Y - 2], [d * mix(s2 + 4, s2 + 25, low), Y - mix(1, 12, low)], [d * mix(s2 + 7, s2 + 2, air), Y + 5]]), legs: [-1, 1].map(d => legStraight(b, d, 3)), balls: Array.from({ length: 12 }, (_, m) => [C * Math.sin(m * 30 * RADF), C * Math.cos(m * 30 * RADF), m % 3 ? 2.6 : 4.4, '#d98a3d']), box: [-116, -116, 116, 116] } };
  }, { loop: true, sec: 24 }),
  'conans-wheel': Object.assign((b, t) => {   // 從前面看：槓子一頭連著中間的柱子，另一頭架在兩手的手肘彎裡、兩手互握在胸前，挺直上身小步快走，繞著柱子轉
    const v = Math.sin(6 * Math.PI * t + .6), F = (d, l) => [[d * 6, b.thigh + b.shank], [d * 9, b.shank + 7 * l], [d * 9, 9 * l], [d * 15, 9 * l]], Y = b.thigh + b.shank + b.trunk, s2 = b.shoulders / 2, y = Y - 22, P = 96;
    return frontPose(b, { spread: 9, over: true, lean: { tilt: 1.6 * v, x: 0 }, face: .25, legs: [F(-1, Math.max(0, v)), F(1, Math.max(0, -v))], arms: [-1, 1].map(d => ({ pts: [[d * (s2 + 4), y - 4], [d * 4, y + 11]] })), lines: [{ pts: [[-s2 - 14, y - 1], [P, y + 3]], w: 5.5 }, { pts: [[P, 0], [P, y + 13]], c: 'wood', w: 8 }, { pts: [[P - 16, 2], [P + 16, 2]], c: 'wood', w: 5 }] });
  }, { loop: true }),
  'decline-oblique-crunch'(b, t) {   // 下斜椅上腳勾住、上身離開椅子：一手放頭旁邊、一手放大腿，邊捲邊轉，手肘去碰對側膝蓋
    const j = decline(b), d = mix(309, 344, t), shoulder = go(j.hip, b.trunk, d), head = go(shoulder, 15, d + 12), hand = head, elbow = mixP(add(head, -2, 17), add(j.knee, -6, 12), ease(t, .1, 1)), g = add(mixP(j.hip, j.knee, .55), 0, 9);
    return { ...j, shoulder, hand: mixP(hand, add(hand, 7, 2), t), elbow, hand2: g, elbow2: joint(shoulder, g, b.upper, b.fore, -1), look: 10 * t, balls: [[j.ankle[0] + 9, j.ankle[1] + 11, 5, GREY]], limbs: [...j.limbs, { pts: [[j.ankle[0] + 11, j.ankle[1] + 11], [j.ankle[0] + 24, j.ankle[1] + 11], [j.ankle[0] + 24, 0]], w: 4 }], box: [[j.ankle[0] + 30, 0]] };
  },
  'elbow-to-knee'(b, t) {   // 仰躺、一腳腳踝跨在另一腳膝蓋上、手抱頭：上身捲起來轉過去，手肘去碰跨起來的膝蓋
    const up = mix(0, 30, t), j = crunchBody(b, up), s = j.shoulder, hd = add(go(s, 15, -89 + up), 0, 0), k2 = [j.hip[0] + 12, 43], e0 = add(hd, 3, 17);
    return { ...j, ankle2: add(j.knee, 3, 7), knee2: k2, toe2: add(j.knee, 13, 15), hand: hd, elbow: mixP(e0, add(s, 21, 13), t), look: 8 * t };
  },
  'bench-leg-pull-in'(b, t) {   // 仰躺在平椅上、腿伸直懸在椅子外面、手抓椅子兩側：膝蓋收到胸口再伸直
    const y = 50, shoulder = [0, y], hip = [b.trunk, y], knee = go(hip, b.thigh, mix(88, -44, t)), ankle = go(knee, b.shank, mix(90, 82, t)), hand = [b.trunk * .98, y - 7];
    return { shoulder, hip, knee, ankle, foot: go(ankle, 12, mix(8, 20, t)), hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), elbow2: [26, y - 6], hand2: hand, boxes: openBench({ hip }), box: [[140, 0], [60, 122]] };
  },
  'forward-drag-press': Object.assign((b, t) => {   // 背對雪橇、兩手握把：身體前傾往前走一步，停一下把手臂往前推直，再收回來走下一步
    const j = walkOn(b, t, { amp: 20, bend: 36, lean: 30, arm: 0, elbow: 0 }), s = j.shoulder, k = (1 - Math.cos(4 * Math.PI * t)) / 2, hand = mixP(add(s, 11, -13), add(s, (b.upper + b.fore) * .95, 4), k);
    return { ...j, ...reachLow(b, s, hand), elbow2: null, hand2: null, ropes: [[near1(b, s, hand), [-78, 8]]], ...sled(-122), box: [[100, 0]] };
  }, { loop: true, sec: 3.6 }),
  'frog-sit-up'(b, t) {   // 從上面看：仰躺、兩腳腳掌相對、膝蓋往兩邊攤開貼地，手在胸前交叉：頭和上背往上捲離地面（靠近我們：頭變大、上身變短、影子留在地上）
    const L = b.thigh + b.shank, B = { ...b, trunk: b.trunk * mix(1, .66, t) }, Y = L + B.trunk, s2 = b.shoulders / 2, d0 = b.trunk - B.trunk, o = { legs: [-1, 1].map(d => [[d * 7, L], [d * 38, L - 22], [d * 5, L - 44]]), arms: [-1, 1].map(d => [[d * (s2 - 1), Y - 2], [d * (s2 - 2), Y - 25 * (B.trunk / b.trunk)], [-d * 12, Y - 9]]), armsOver: true, hk: mix(1, 1.24, t), cast: [[0, Y + 6, 21 + 3 * t, 21, 14 * t, 9 * t]], mat: [-46, L - 58, 46, 170], box: [-54, L - 64, 54, 176] }, f = topLie(B, o), g = topLie(b, o).fig;
    return { ...f, bt: B.trunk, fig: { ...f.fig, at: [f.fig.at[0] + d0, 0], mat: g.mat, box: g.box } };
  },
  'heavy-bag-push'(b, t) {   // 兩腳前後站、手放在沙包胸口高的地方：腰一轉，用力把沙包推出去，盪回來再接住
    const a = [20, 0], z = [-30, mix(1, 6, t)], hip = [mix(-9, 3, t), (b.thigh + b.shank) * .91], shoulder = go(hip, b.trunk, mix(2, 17, t)), T = [62, 236], q = 14 * ease(t, .1, 1), dir = 180 - q, top = go(T, 62, dir), bot = go(T, 176, dir), c = go(T, 104, dir), hand = near1(b, shoulder, add(c, -16, mix(-4, 0, t))), e0 = joint(shoulder, hand, b.upper, b.fore, -1);
    return { hip, shoulder, ankle: a, knee: kneeOf(b, a, hip), ankle2: z, knee2: knee2Of(b, hip, z), toe2: [z[0] + 17, 0], hand, elbow: e0, hand2: mixP(add(shoulder, 15, -12), add(shoulder, -4, -26), t), elbow2: mixP(add(shoulder, 4, -31), add(shoulder, -26, -24), t), bars: [[top, bot, 30, '#7a3f34']], ropes: [[T, top]], box: [[130, 0], [0, 240]] };
  },
  'dumbbell-iron-cross'(b, t) {   // 正面：兩手拿啞鈴往兩邊平舉站著 → 一邊蹲下、一邊把伸直的手臂帶到身體前面
    const L = b.thigh + b.shank, drop = 36 * t, spread = 19, y = Math.sqrt(L * L - 13 * 13) - drop + b.trunk, s2 = b.shoulders / 2, R = b.upper + b.fore, a = mix(0, 84, t) * RADF, h = d => [d * (s2 * (1 - .5 * t) + R * .95 * Math.cos(a)), y - 2 - 6 * t];
    return frontPose(b, { spread, drop, out: 13 * t, over: true, arms: [-1, 1].map(d => ({ pts: [[d * mix(s2 + b.upper, s2 + 4, t), y - 2 - 9 * t], h(d)] })), dumb: [0, 1], pad: [[-R - s2 - 6, 0], [R + s2 + 6, 0]] });
  },
  'push-up-wipers': Object.assign((b, t) => {   // 正面看伏地挺身：手寬寬撐著不動，胸口放低，身體往一邊靠、那邊手肘彎，再推到另一邊
    const k = turn(t), y = (b.upper + b.fore) * (.62 - .2 * Math.abs(k)); return pushFront(b, 27 * k, y, [[-46, 2], [46, 2]]);
  }, { loop: true, sec: 4 }),
  'keg-load'(b, t) { return loadUp(b, t, (c, k) => { const a = mix(0, 90, k) * RADF, u = [Math.sin(a), Math.cos(a)], e = v => add(c, u[0] * v, u[1] * v); return { bars: [[e(-23), e(23), 28, STEEL, 'butt'], [e(-18), e(18), 33, STEEL, 'butt'], [e(-11), e(11), 36.5, STEEL, 'butt'], ...[-9, 9].map(v => [add(e(v), -u[1] * 17, u[0] * 17), add(e(v), u[1] * 17, -u[0] * 17), 2.4, '#6a6e73'])] }; }); },   // 彎腰把酒桶放倒抱起來，抱在胸前快步走到台子邊，往上放好
  'sandbag-load'(b, t) { return loadUp(b, t, c => ({ bars: [[add(c, -15, -4), add(c, 15, -4), 25, TAN], [add(c, -12, 4), add(c, 11, 3), 20, TAN], [add(c, -10, 1), add(c, 8, -5), 1.6, '#9a7643']] })); },   // 彎腰抱起沙袋，抱在胸前快步走到台子邊，往上放好
  'standing-rear-leg-lift'(b, t) {   // 扶著架子站直，一腳往後抬、像彎腿一樣把腳跟往上帶，另一腳打直
    const j = stand(b, 0, 180, 1), s = j.shoulder, knee = go(j.hip, b.thigh, mix(180, 200, t)), ankle = go(knee, b.shank, mix(180, 262, t)), hand = [36, s[1] - 20];
    return { ...j, ankle2: j.ankle, knee2: j.knee, toe2: [j.ankle[0] + b.foot * .68, 0], knee, ankle, foot: go(ankle, 15, mix(91, 176, t)), ...reachLow(b, s, hand), boxes: [[38, 0, 43, s[1] + 24]], box: [[-66, 0]] };
  },
  'three-part-start'(b, t) {   // 一手撐在線上、身體蹲低、重心在前腳、另一手往後伸：聽到信號往前衝出去
    return { ...dash(b, t, [[0, { h: [-10, 62], n: 95, a: [-8, 7], z: [12, 0], p1: 6, p2: 0, g: [14, -54], i: [-54, 12] }], [0.057, { h: [-7, 62], n: 93, a: [-8, 7], z: [12, 0], p1: 6, p2: 0, g: [12, -55], i: [-54, 12] }], [0.303, { h: [36, 66], n: 62, a: [58, 22], z: [12, 8], p1: 0, p2: 7, g: [-34, -20], i: [30, -2] }], [0.668, { h: [74, 72], n: 48, a: [64, 2], z: [92, 30], p1: 3, p2: 0, g: [32, -8], i: [-26, -30] }], [1, { h: [126, 76], n: 34, a: [152, 30], z: [110, 2], p1: 0, p2: 5, g: [-24, -30], i: [34, -8] }]]), bars: [[[46, 1.2], [62, 1.2], 3, '#e07b2f', 'butt']] };
  },
  'smith-lunge-jump': Object.assign((b, t) => {   // 史密斯機的槓扛在背上：弓箭步蹲低 → 跳起來前後腳交換 → 再蹲低
    const j = LIB_MOVES['scissors-jump'](b, t), e = shift(j, -j.shoulder[0], 0), { hand, elbow, hand2, elbow2, ...r } = e, top = b.thigh + b.shank + b.trunk + 34;
    return { ...r, limbs: [{ pts: [[-6, 0], [-6, top]], w: 3.4 }], box: [[-70, 0], [66, 0], [0, top]] };
  }, { loop: true }),
  'neck-plate-prone'(b, t) {   // 趴在平椅上、頭伸出椅子，兩手把槓片按在後腦勺：頭慢慢往下點，再抬起來
    const j = flatProne(b, 56, -6), s = j.shoulder, k = mix(-22, 40, t), c = add(go(s, 17, 90 + k), 0, 0), n = [Math.sin((90 + k - 90) * RADF), Math.cos((90 + k - 90) * RADF)], P0 = add(c, n[0] * 12, n[1] * 12), u = [n[1], -n[0]], hand = add(P0, -u[0] * 4, -u[1] * 4 + 3);
    return { ...j, look: k, fore: [[add(P0, -u[0] * 14, -u[1] * 14), add(P0, u[0] * 14, u[1] * 14), 6, '#4b4468']], hand, elbow: add(s, mix(13, 9, t), mix(-12, -16, t)), box: [[j.ankle[0] - 30, 0]] };
  },
  'neck-plate-supine'(b, t) {   // 仰躺在平椅上、頭伸出椅子，兩手扶著放在額頭的槓片：頭慢慢往後仰，再抬起來
    const j = lie(b, 54), s = j.shoulder, k = mix(24, -34, t), dir = -90 + k, c = go(s, 17, dir), n = [Math.sin((dir + 90) * RADF), Math.cos((dir + 90) * RADF)], P0 = add(c, n[0] * 13 - 3, n[1] * 13), u = [n[1], -n[0]], hand = add(P0, u[0] * 4, u[1] * 4 + 3);
    return { ...j, look: k, fore: [[add(P0, -u[0] * 14, -u[1] * 14), add(P0, u[0] * 14, u[1] * 14), 6, '#4b4468']], hand, elbow: add(s, mix(3, -4, t), 28), boxes: [[8, j.hip[1] - 16, j.hip[0] + 9, j.hip[1] - 8], [12, 0, 18, j.hip[1] - 16], [j.hip[0], 0, j.hip[0] + 6, j.hip[1] - 16]], box: [[-40, 0]] };
  },
  'lying-machine-squat'(b, t) {   // 仰躺在機器的滑台上、肩膀頂著墊子、腳踩踏板：用力蹬直，滑台跟著往後移，再慢慢收回來
    const X = 132, y = 46, ankle = [X - 7, y + 12], d = mix((b.thigh + b.shank) * .58, (b.thigh + b.shank) * .985, t), hip = [ankle[0] - d, y], shoulder = [hip[0] - b.trunk, y], h = [shoulder[0] + 21, y + 13];
    return { hip, shoulder, ankle, knee: knee2Of(b, hip, ankle), foot: add(ankle, 2, 17), hand: h, elbow: [shoulder[0] + 28, y - 4], boxes: [[shoulder[0] - 30, y - 17, hip[0] + 10, y - 9], [X, y - 10, X + 6, y + 52]], limbs: [{ pts: [[-76, 18], [X + 3, 18]], w: 5 }, { pts: [[-70, 0], [-70, 18]], w: 5 }, { pts: [[X + 3, 0], [X + 3, 40]], w: 5 }, { pts: [[shoulder[0] + 4, 20], [shoulder[0] + 4, y - 14]], w: 4 }, { pts: [[hip[0] - 4, 20], [hip[0] - 4, y - 14]], w: 4 }, { pts: [[shoulder[0] - 1, y + 7], [shoulder[0] - 1, y + 19]], w: 7 }], box: [[-112, 0]] };
  },
  'partner-ball-twist': Object.assign((b, t) => {   // 兩個人背對背站著：一起轉身面向我們，把藥球遞給對方；再一起往另一邊轉到背面接回來，球繞著兩個人走
    const X = 31, th = Math.PI / 2 * (1 - Math.cos(2 * Math.PI * t)), sn = Math.sin(th), cs = Math.cos(th), mine = t < .5, Y = b.thigh + b.shank + b.trunk, s2 = b.shoulders / 2, sx = Math.max(.46, Math.abs(cs)), y = Y - 25, meet = Math.max(0, 1 - 1.5 * sn) ** 2, own = X * (1 - meet) + 31 * sn, give = mix(own, 2, meet), B = [(mine ? 1 : -1) * mix(own, 0, meet), y];
    const body = d => { const h = d > 0 === mine ? (B[0] - d * X) : d * (mix(own, 2, meet) - X) * .9; return { at: [d * X, 0], rot: 0, lean: { tilt: 0, x: 0, sx }, face: d * sn, back: cs < 0, legs: [-1, 1].map(e => [[e * 7 * mix(.7, 1, sx), b.thigh + b.shank], [e * 8 * mix(.7, 1, sx) + d * 2 * sn, b.shank], [e * 8.6 * mix(.7, 1, sx), 0]]), arms: [-1, 1].map(e => { const S = [e * (s2 - 1) * sx, Y - 2], H = [h + e * 7 * mix(.5, 1, sx), y + 1]; return [S, add(mixP(S, H, .5), e * 5 * sx, -9), H]; }) }; }, m = body(1), p = body(-1), disc = [[...B, 11, BLUE], [...B, 4.4, '#7fa4ee']];
    return { free: true, fig: { ...m, armsOver: cs >= 0, pal: { ...p, over: cs >= 0 }, ...(cs >= 0 ? { discs: disc } : { balls: [[...B, 11, BLUE]] }), box: [-84, -4, 84, Y + 36] } };
  }, { loop: true, sec: 6 }),
  'feet-up-oblique-crunch'(b, t) {   // 仰躺、腳放在椅子上：一手放頭旁邊、一手放地上，肩膀捲起來轉過去，手肘碰對側膝蓋
    const hip = [0, 7], up = mix(0, 38, t), s = go(hip, b.trunk, -89 + up), H = b.shank * .78, knee2 = [hip[0] + Math.sqrt(b.thigh ** 2 - (H - 1) ** 2) * .55, H + 8], ankle = [knee2[0] + b.shank * .97, H + 2], knee = joint(hip, ankle, b.thigh, b.shank, 1), hd = go(s, 15, -89 + up + 10);
    return { hip, shoulder: s, ankle, knee, foot: add(ankle, 6, 13), hand: hd, elbow: mixP(add(hd, 3, 17), add(knee, -11, 2), ease(t, .05, 1)), hand2: [20, 3], elbow2: mixP([-20, 3], [-10, 6], t), look: 6 * t, boxes: [[ankle[0] - 26, H - 10, ankle[0] + 22, H - 3], [ankle[0] - 20, 0, ankle[0] - 15, H - 10], [ankle[0] + 11, 0, ankle[0] + 16, H - 10]] };
  },
  'side-lying-crunch'(b, t) {   // 側躺、膝蓋微彎、上面的手放頭後面：上身往上側彎，手肘往髖的方向帶
    const L = b.thigh + b.shank, T = mix(0, 27, t); return sideCrunch(b, T, { legs: [[[-7, L], [-13, L - 36], [-9, L - 70]], [[7, L], [0, L - 36], [3, L - 70]]], arm0: (W, Y, s2) => [W([-s2 - 2, Y - 29]), W([-2, Y - 40])], arm1: (W, Y, s2) => [W([s2 + 17, Y + mix(13, 3, t)]), W([10, Y + 15])], box: [-42, -4, 132, 92] });
  },
  'side-jackknife'(b, t) {   // 側躺、兩腿伸直疊著、上面的手放頭後面：上身側彎起來，同時上面的腿往上抬，手肘去找膝蓋
    const L = b.thigh + b.shank, T = mix(0, 27, t), l = legStraight(b, 1, mix(1, 50, t)); return sideCrunch(b, T, { legs: [legStraight(b, -1, 1), l], arm0: (W, Y, s2) => [W([-s2 - 2, Y - 29]), W([-2, Y - 40])], arm1: (W, Y, s2) => [W([s2 + 17, Y + mix(13, -2, t)]), W([10, Y + 15])], box: [-42, -4, 176, 112] });
  },
  'sit-up-press-over'(b, t) {   // 仰躺、膝蓋彎、腳勾住，槓片抱在胸口（手肘在身體兩側）：坐起來的同時把槓片推過頭
    const hip = [0, 7], up = mix(10, 88, t), s = go(hip, b.trunk, -90 + up), ankle = [b.thigh * .95, 0], R = (b.upper + b.fore) * .97, k = ease(t, .15, 1), q = (a, c, z) => (1 - k) ** 2 * a + 2 * k * (1 - k) * c + k * k * z, hand = go(go(s, q(-13, 2, R), -90 + up), q(13, 32, 3), up);
    return { hip, shoulder: s, ankle, knee: knee2Of(b, hip, ankle), hand, elbow: joint(s, hand, b.upper, b.fore, -1), fore: [[go(hand, 12, -90 + up), go(hand, -12, -90 + up), 6, '#4b4468']], balls: [[ankle[0] + 10, 12, 5, GREY]], limbs: [{ pts: [[ankle[0] + 28, 0], [ankle[0] + 28, 12], [ankle[0] + 12, 12]], w: 4 }], box: [[-76, 0], [8, 176]] };
  },
  'heel-slide-curl'(b, t) {   // 仰躺、一腳腳跟下面墊毛巾：膝蓋彎起來，把腳跟沿著地板滑向屁股，另一腿打直不動
    const hip = [b.trunk, 7], ankle = [hip[0] + mix((b.thigh + b.shank) * .985, 24, t), 6];
    return { ...supine(b), ...floorArm(b), hip, ankle, knee: knee2Of(b, hip, ankle), foot: add(ankle, mix(4, 13, t), mix(13, 5, t)), ankle2: [hip[0] + (b.thigh + b.shank) * .985, 6], knee2: [hip[0] + b.thigh, 8], toe2: [hip[0] + (b.thigh + b.shank) * .985 + 4, 19], bars: [[[ankle[0] - 11, 1.4], [ankle[0] + 11, 1.4], 3.4, BLUE]], box: [[150, 0]] };
  },
  'kettlebell-cross-push-up': Object.assign((b, t) => {   // 正面看伏地挺身：一手撐在壺鈴上、一手撐地，放低後用力推起來跳到另一邊換手
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .46, .82), air = airOf(u, .46, .82), low = ease(u, .04, .3) - ease(u, .32, .5) + .25 * (ease(u, .78, .88) - ease(u, .88, 1)), x = s * mix(20, -20, k), R = b.upper + b.fore, y = mix(R * .97, 43, low) + 9 * air, bell = 21, out = d => [d * 43, 2];
    const A = s > 0 ? mixP([-1, bell], out(-1), ease(u, .5, .8)) : mixP(out(-1), [-1, bell], ease(u, .46, .72)), B = s > 0 ? mixP(out(1), [1, bell], ease(u, .46, .72)) : mixP([1, bell], out(1), ease(u, .5, .8));
    return pushFront(b, x, y, [add(A, 0, 9 * air), add(B, 0, 9 * air)], { kbs: [[0, bell + 1, 0]] });
  }, { loop: true, sec: 4 }),
  'power-stairs'(b, t) {   // 兩手抓著重物的把手、兩腳站寬：腳跟用力站起來、身體往後仰，把重物盪上一階樓梯
    const q = keys(t, [[0, { d: 1, c: [14, 11], n: 30 }], [.5, { d: .12, c: [16, 47], n: 2 }], [.72, { d: .05, c: [34, 58], n: -12 }], [.9, { d: .5, c: [51, 53], n: 30 }], [1, { d: .5, c: [51, 53], n: 30 }]]), j = stand(b, mix(0, 20, q.d), mix(176, 106, q.d), q.n + 10 * q.d), s = j.shoulder, hand = near1(b, s, add(q.c, 0, 22)), S = 42;
    return { ...j, hand, elbow: joint(s, hand, b.upper, b.fore, -1), fore: [[add(hand, 0, -2), add(hand, 0, -12), 3], [add(hand, 0, -13), add(hand, 0, -24), 19, '#4b4468']], boxes: [[30, 0, 70, S - 1], [70, 0, 110, S * 2 - 1], [110, 0, 138, S * 3 - 1]], box: [[-44, 0]] };
  },
  'prone-partner-curl'(b, t) {   // 趴著、腿伸直：夥伴的手放在腳跟上給阻力，膝蓋彎起來把腳跟往屁股帶
    const hip = [0, 9], shoulder = [b.trunk, 8], knee = [-b.thigh, 7], ankle = go(knee, b.shank, mix(-88, 14, t));
    return { hip, shoulder, knee, ankle, foot: go(ankle, 14, mix(-120, -44, t)), knee2: [-b.thigh, 6], ankle2: [-b.thigh - b.shank, 5], toe2: [-b.thigh - b.shank - 15, 2], hand: [b.trunk + 24, 4], elbow: [b.trunk + 18, 5], look: -14, pal: palKneel(b, mix(-114, -96, t), { tr: mix(52, 10, t), back: mix(8, 0, t) }, add(ankle, -3, 5), add(ankle, -1, 5), { under: true }) };
  },
  'push-up-side-plank': Object.assign((b, t) => {   // 做一下伏地挺身，推起來時整個身體轉成側面、兩腳疊著、一手往天花板伸直（側棒式），放下來再做，換另一邊
    const u = (t % .5) * 2, low = ease(u, 0, .13) - ease(u, .13, .26), k = ease(u, .26, .5) - ease(u, .74, .98), L = b.thigh + b.shank, Y = L + b.trunk, s2 = b.shoulders / 2, R = (b.upper + b.fore) * .985, at = [0, 6], h = mix(mix(R, 20, low), R + 13, k), a = Math.asin((h - 6) / Y), sx = mix(.5, 1, k), ux = Math.cos(a), uy = Math.sin(a);
    const W = ([x, y]) => [at[0] + x * uy + y * ux, at[1] - x * ux + y * uy], V = q => { const x = q[0] - at[0], y = q[1] - at[1]; return [x * uy - y * ux, x * ux + y * uy]; }, G = [Y * Math.cos(Math.asin((R - 6) / Y)) + 2, 2];
    const arm = (d, H) => { const S = [d * (s2 - 1) * sx, Y - 2], P = W(S), e = Math.hypot(H[0] - P[0], H[1] - P[1]), m = Math.sqrt(Math.max(0, b.upper ** 2 - e * e / 4)) * (1 - k); return [S, V(add(mixP(P, H, .5), -.95 * m, .3 * m)), V(H)]; }, T = W([-(s2 - 1) * sx, Y - 2]);
    return { free: true, fig: { at, rot: a / RADF - 90, back: t >= .5, face: 1 - k, lean: { tilt: 0, x: 0, sx }, armsOver: k > .3 && t < .5, legs: [-1, 1].map(d => [[d * 6.5 * sx, L], [d * 6 * sx, b.shank], [d * mix(1.5, 4.5, k), 2]]), arms: [arm(-1, [mix(G[0] + 3, T[0] + 2, k), mix(2, T[1] + R, k)]), arm(1, G)], box: [-16, -4, Y * .94 + 38, R * 2 + 32] } };
  }, { loop: true, sec: 8 }),
  'head-harness'(b, t) {   // 坐在椅子邊、上身前傾、手放膝蓋，頭帶前面的鍊子掛著槓片、垂在兩膝中間：頭慢慢低下去、下巴碰胸口，再抬起來
    const n = 36, j = seat(b, n), s = j.shoulder, k = mix(-24, 32, t), a = n + k, c = go(s, 17, a), h = add(j.knee, -6, 5), f = go(c, 11, a + 62), y = f[1] - mix(66, 54, t);
    return { ...j, ...reachLow(b, s, h), hand: h, look: k, fore: [[go(c, 11, a - 66), f, 4.2, '#b5462f'], [go(c, 11.4, a - 20), go(c, 11.4, a + 24), 3, '#b5462f'], [go(c, 11, a - 66), go(c, 11.4, a - 20), 3, '#b5462f'], [go(c, 11.4, a + 24), f, 3, '#b5462f'], [f, [f[0], Math.max(y, j.knee[1] + 7)], 1.8, '#33241c']], bars: [[f, [f[0], y], 1.8, '#33241c'], [[f[0] - 11, y], [f[0] + 11, y], 6, '#4b4468'], [[f[0] - 9, y - 6.5], [f[0] + 9, y - 6.5], 5.5, '#4b4468']] };
  },
  'cone-circle-sprint': Object.assign((b, t) => {   // 角錐放在中間不動，膝蓋抬高、腳步又快又碎、兩手前後擺，繞著它跑一圈：前面往右、右邊背對我們、後面往左、左邊面向我們
    const w = 2 * Math.PI * t, sn = -Math.sin(w), cs = -Math.cos(w), sx = Math.max(.46, Math.abs(cs)), v = Math.sin(10 * Math.PI * t + .9), H = b.thigh + b.shank, Y = H + b.trunk, s2 = b.shoulders / 2, front = cs >= 0, C = '#e07b2f', y0 = 10, bars = [[[-14, y0], [14, y0], 3.4, C, 'butt'], ...Array.from({ length: 9 }, (_, i) => [[-9 + .92 * i, y0 + 2.6 + 3 * i], [9 - .92 * i, y0 + 2.6 + 3 * i], 3.4, i === 3 || i === 4 ? '#fff' : C, 'butt'])];
    const leg = (d, l) => { const kn = [d * 7.5 * sx + sn * 30 * l, H - b.thigh * (1 - .66 * l)]; return [[d * 7 * sx, H], kn, [kn[0] - sn * 9 * l, kn[1] - b.shank * (1 - .1 * l)]]; }, hand = (d, a) => { const S = [d * (s2 - 1) * sx, Y - 2], E = add(S, d * 6 * sx + sn * mix(-17, 9, a), -24); return [S, E, add(E, sn * mix(8, 23, a) - d * 7 * sx, mix(-15, 15, a))]; };
    return { free: true, fig: { at: [44 * Math.cos(w), 10 + 10 * Math.sin(w)], rot: 0, lean: { tilt: 4 * sn, x: 0, sx }, face: sn, back: !front, armsOver: front, up: front ? (v > 0 ? [0] : [1]) : [], legs: [leg(-1, Math.max(0, v)), leg(1, Math.max(0, -v))], arms: [hand(-1, .5 - .5 * v), hand(1, .5 + .5 * v)], ...(Math.sin(w) > 0 ? { over: bars } : { bars }), box: [-78, -4, 78, Y + 56] } };
  }, { loop: true, sec: 6 }),
  'high-box-step'(b, t) {   // 單腳站在高箱子上、手抓著上面的帶子保持平衡：同一隻腳慢慢蹲下去，再站起來，另一腳懸空
    const H = 46, L = b.thigh + b.shank, hip = mixP([6, H + 35], [14, H + L * .98], t), shoulder = go(hip, b.trunk, mix(30, 4, t)), ankle = [18, H], a2 = mixP([-15, 2], [2, H - 8], t), T = [62, H + L + b.trunk + 56], hand = near1(b, shoulder, [62, mix(H + 84, H + 130, t)]);
    return { hip, shoulder, ankle, knee: kneeOf(b, ankle, hip), foot: [ankle[0] + b.foot * .68, H], ankle2: a2, knee2: knee2Of(b, hip, a2), toe2: add(a2, 15, -3), hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), ropes: [[T, [62, H + 62]]], boxes: [[6, 0, 56, H - .5]], box: [[-44, 0], [0, T[1] + 4]] };
  },
  'roller-skating': Object.assign((b, t) => {   // 穿著直排輪、膝蓋彎、上身前傾，兩腳輪流往後外側蹬出去，滑著前進
    const w = 2 * Math.PI * t, hip = [0, (b.thigh + b.shank) * .8 + 8], shoulder = go(hip, b.trunk, 36), A = p => { const c = Math.cos(p); return [-16 + 27 * c, 8 + 9 * Math.max(0, -Math.sin(p)) + 4 * (1 - c) / 2]; }, a = A(w), z = A(w + Math.PI), sw = 30 * Math.cos(w), e = arm(b, shoulder, 180 + sw, 158 + sw - 10), g = arm(b, shoulder, 180 - sw, 158 - sw - 10), wheels = (q, p) => [-5, 2, 9, 16].map(x => [q[0] + x, q[1] - 5.4 - p * (x + 5) / 21, 2.7]), d1 = 4 * Math.max(0, -Math.cos(w)), d2 = 4 * Math.max(0, Math.cos(w));
    return { hip, shoulder, ankle: a, knee: knee2Of(b, hip, a), foot: [a[0] + 18, a[1] - d1], ankle2: z, knee2: knee2Of(b, hip, z), toe2: [z[0] + 18, z[1] - d2], ...e, elbow2: g.elbow, hand2: g.hand, balls: wheels(z, d2).map(q => [...q, '#5a5148']), discs: wheels(a, d1).map(q => [...q, '#33241c']), look: -18, box: [[-62, 0], [66, 0]] };
  }, { loop: true, sec: 3 }),
  'sled-overhead-walk-back': Object.assign((b, t) => {   // 面對雪橇、兩手握把直直舉在頭上，手臂打直，一步一步倒退走
    const j = walkOn(b, 1 - t, { amp: 16, bend: 26, lean: -7, arm: 0, elbow: 0 }), s = j.shoulder, hand = go(s, (b.upper + b.fore) * .97, 8);
    return { ...j, hand, elbow: mixP(s, hand, .52), elbow2: null, hand2: null, ropes: [[[150, 8], hand]], ...sled(148), box: [[-50, 0]] };
  }, { loop: true }),
  'sled-overhead-triceps'(b, t) {   // 背對雪橇、兩腳前後站、手舉在頭上：手肘彎著朝前上方，把手臂往上伸直
    const a = [20, 0], z = [-22, 4], hip = [-1, (b.thigh + b.shank) * .955], shoulder = go(hip, b.trunk, 14), elbow = go(shoulder, b.upper, 32), hand = go(elbow, b.fore, mix(-112, 26, t)), x = mix(-128, -122, t);
    return { hip, shoulder, ankle: a, knee: kneeOf(b, a, hip), ankle2: z, knee2: knee2Of(b, hip, z), toe2: [-7, 0], elbow, hand, ropes: [[[x + 44, 8], hand]], ...sled(x), look: -6, box: [[0, 218]] };
  },
  'sled-reverse-fly'(b, t) {   // 從前面看：雪橇在身體前面，膝蓋微彎、兩手各抓一條繩子在腰的高度：手臂打直，往上、往兩邊打開
    const Y = Math.sqrt((b.thigh + b.shank) ** 2 - 22 ** 2) - 4 + b.trunk, s2 = b.shoulders / 2, R = (b.upper + b.fore) * .96, a = mix(-14, 88, t), r = mix(.62, 1, ease(t, 0, .8)), hands = [-1, 1].map(d => [d * (s2 + R * r * Math.sin(a * RADF)), Y - 2 - R * r * Math.cos(a * RADF)]);
    return frontPose(b, { spread: 28, drop: 4, over: true, arms: hands.map((h, i) => { const d = i ? 1 : -1; return { pts: [add(mixP([d * s2, Y], h, .52), d * 1.5, 0), h] }; }), lines: [...hands.map((h, i) => ({ pts: [h, [(i ? 1 : -1) * 11, 13]] })), { pts: [[-16, 6], [16, 6]], c: 'wood', w: 9 }, { pts: [[-9, 15], [9, 15]], w: 9 }] });
  },
  'spider-crawl': Object.assign((b, t) => {   // 從上面看：趴低、手肘彎九十度撐著，一腳離地、膝蓋從旁邊往手肘帶，收回來換另一腳
    const s = t < .5 ? 1 : -1, u = (t % .5) * 2, k = ease(u, .04, .46) - ease(u, .54, .96), L = b.thigh + b.shank, Y = L + b.trunk, s2 = b.shoulders / 2, l = legStraight(b, s, 2), q = [l[0], mixP(l[1], [s * 41, L + 13], k), mixP(l[2], [s * 45, L - 26], k)], o = legStraight(b, -s, 2);
    return topLie(b, { back: true, legs: s > 0 ? [o, q] : [q, o], arms: [-1, 1].map(d => [[d * (s2 - 1), Y - 2], [d * (s2 + 22), Y - 15], [d * (s2 + 15), Y + 10]]), box: [-58, -14, 58, 174] });
  }, { loop: true, sec: 4 }),
  'towel-triceps-partner'(b, t) {   // 站著兩手抓毛巾一頭舉過頭，夥伴在後面拉住另一頭：上臂不動，手放到頭後面，再用力伸直
    const j = tall(b), s = j.shoulder, elbow = go(s, b.upper, 4), hand = go(elbow, b.fore, mix(212, 352, t)), g = [-43, mix(s[1] - 22, s[1] + 12, t)];
    return { ...j, elbow, hand, fore: [[hand, g, 5, '#e9e2d4'], [hand, g, 1.2, '#c4b9a3']], pal: { ...palBack(b, -84, { a: 2, k: 174, tr: 4 }, g, add(g, -3, -2)) } };
  },
  'step-mill': Object.assign((b, t) => {   // 站在會往下轉的樓梯上、手扶把手，一腳一階往上踩，人留在原地
    const P = q => [24 - 25 * q, 40 - 19 * q], foot = f => { f = ((f % 1) + 1) % 1; if (f < .6) return P(2 * f); const u = (f - .6) / .4, a = P(1.2), z = P(0); return [mix(a[0], z[0], ease(u, .12, 1)), mix(a[1], z[1], ease(u, 0, .75)) + 8 * Math.sin(Math.PI * u)]; }, hip = [-1, 17 + (b.thigh + b.shank) * .95], shoulder = go(hip, b.trunk, 9), a = foot(t), z = foot(t + .5), o = (t * 2) % 1, hand = [40, shoulder[1] - 27];
    return { hip, shoulder, ankle: a, knee: knee2Of(b, hip, a), foot: add(a, 17, -1), ankle2: z, knee2: knee2Of(b, hip, z), toe2: add(z, 17, -1), ...reachLow(b, shoulder, hand), boxes: [0, 1, 2, 3].map(i => P(i - 1 + o)).filter(([x, y]) => y > 5 && x < 58).map(([x, y]) => [x - 9, 0, x + 18, y - 1.5]), limbs: [{ pts: [[72, 0], [54, hand[1] + 24]], w: 6 }, { pts: [[56, hand[1] + 4], [38, hand[1] - 1], [-30, hand[1] - 24]], w: 4 }], box: [[-56, 0], [78, 0]] };
  }, { loop: true, sec: 2.8 }),
  'suspended-split-squat'(b, t) {   // 背對吊帶站著、後腳勾在吊環裡：前腳膝蓋彎、往下蹲，再站起來
    const L = b.thigh + b.shank, ankle = [8, 0], hip = mixP([0, L * .97], [-10, b.shank + 4], t), shoulder = go(hip, b.trunk, mix(4, 12, t)), a2 = near2(hip, [mix(-46, -62, t), mix(44, 38, t)], L * .97), k2 = joint(hip, a2, b.thigh, b.shank, 1), h = add(shoulder, 15, -25);
    return { hip, shoulder, ankle, knee: kneeOf(b, ankle, hip), ankle2: a2, knee2: k2, toe2: add(a2, -4, -13), hand: h, elbow: joint(shoulder, h, b.upper, b.fore, -1), ropes: [[[-54, 214], a2]], box: [[-84, 0], [48, 0]] };
  },
  'ball-back-extension'(b, t) {   // 肚子趴在抗力球上、腳尖踩地，槓片放在脖子後面：上身從球上垂下去抬到跟身體一直線
    const r = 28, hip = [-6, 2 * r + 2], a = mix(112, 66, t), shoulder = go(hip, b.trunk, a), ankle = [hip[0] - Math.sqrt(((b.thigh + b.shank) * .985) ** 2 - (hip[1] - 7) ** 2), 7], knee = joint(hip, ankle, b.thigh, b.shank, 1), n = a - 90, hd = go(go(shoulder, 9, a), 11, n), u = [Math.sin(a * RADF), Math.cos(a * RADF)];
    return { hip, shoulder, spine: bendMid(hip, shoulder, mix(7, -2, t)), ankle, knee, toes: true, hand: hd, elbow: add(shoulder, 13 * u[0] - 2, 13 * u[1] - 14), balls: [[4, r, r, '#5b8fd9']], fore: [[add(hd, -u[0] * 12, -u[1] * 12), add(hd, u[0] * 12, u[1] * 12), 6, '#4b4468']], look: -6 };
  },
  'ball-side-bend'(b, t) {   // 身體側面靠在抗力球上、腳踩地，槓片放在頭旁邊：上身從球上側彎抬起來
    const L = b.thigh + b.shank, r = 28, X = 78, rot = 62, T = mix(-38, 2, t), q = rot * RADF, mv = p => [p[0] * Math.cos(q) - p[1] * Math.sin(q), p[0] * Math.sin(q) + p[1] * Math.cos(q)], o = mv([-16, L + 13]), at = [X - 7 - o[0], 2 * r - 3 - o[1]], inv = p => { const u = p[0] - at[0], v = p[1] - at[1]; return [u * Math.cos(q) + v * Math.sin(q), -u * Math.sin(q) + v * Math.cos(q)]; }, hp = add(at, ...mv([0, L])), g1 = inv([hp[0] + 66, 7]), g2 = inv([hp[0] + 48, 7]), W0 = tip(b, T, 0, L + b.trunk), P0 = W0([19, L + b.trunk + 18]);
    const M = add(at, ...mv(P0)), f = sideCrunch(b, T, { at, rot, legs: [[[-7, L], add(mixP([-7, L], g1, .5), 3, 0), g1], [[7, L], add(mixP([7, L], g2, .5), 7, 0), g2]], arm0: (W, Y, s2) => [W([-s2 + 8, Y - 30]), W([6, Y - 38])], arm1: (W, Y, s2) => [W([s2 + 19, Y + 2]), W([17, Y + 15])], balls: [[X, r, r, '#5b8fd9']], box: [-20, -4, 180, 152] });
    return { ...f, fig: { ...f.fig, discs: [[...M, 11]] } };
  },
};
export const LIB_LOOSE = ['circus-bell', 'three-point-push', 'push-and-sprint', 'three-part-start', 'decline-oblique-crunch', 'elbow-to-knee', 'bench-leg-pull-in', 'heavy-bag-push', 'neck-plate-prone', 'neck-plate-supine', 'lying-machine-squat', 'partner-ball-twist', 'feet-up-oblique-crunch', 'prone-partner-curl', 'push-up-side-plank', 'head-harness', 'sled-reverse-fly', 'spider-crawl', 'ball-back-extension', 'conans-wheel', 'seated-glute-partner', 'half-locust', 'prone-quad-partner', 'elbows-back-partner', 'seated-shoulder-partner', 'neck-press-hold', 'neck-roller', 'side-bar-floor-press', 'prone-forearm-rotation', 'low-incline-rear-raise', 'rotating-reverse-fly', 'seated-bradford', 'band-bench-press', 'chain-press', 'kneeling-crunch-twist', 'rack-delivery', 'kb-clean-jerk', 'rear-delt-row', 'flat-prone-row', 'bradford-press', 'board-press', 'pin-press', 'block-squat-snatch', 'hang-snatch-low', 'split-snatch', 'groin-back-stretch', 'push-press-behind', 'snatch-balance', 'squat-snatch', 'block-snatch', 'scapular-pull-up', 'lying-rear-delt-raise', 'head-on-bench-rear-raise', 'tate-press', 'flat-fly', 'around-the-worlds', 'pulldown-behind-neck', 'cable-row-to-neck', 'cable-fly-flat', 'cable-fly-incline', 'neck-press', 'yoke-walk', 'sled-push', 'backward-drag', 'rickshaw-carry', 'russian-twist', 'flutter-kicks', 'heel-touch', 'cross-crunch', 'bench-hyperextension', 'roll-upper-back', 'roll-lower-back', 'roll-glute', 'hack-squat', 'ab-crunch-machine', 'cat-stretch', 'standing-rope-crunch', 'seated-cable-crunch', 'ball-crunch', 'ball-legs-crunch', 'snatch', 'hang-snatch', 'elbows-back', 'frog-hops', 'upright-row', 'press-behind-neck', 'barbell-glute-bridge', 'hyperextension', 'incline-fly', 'decline-fly', 'seated-rear-delt-raise', 'prone-rear-delt-raise', 'decline-press', 'hanging-leg-raise', 'seated-hamstring-stretch', 'prone-chest-lift', 'inchworm', 'high-pull', 'butt-up'];
export const LIBRARY = Object.fromEntries(Object.entries(LIB_MOVES).map(([id, f]) => [id, b => f(b, 1)]));

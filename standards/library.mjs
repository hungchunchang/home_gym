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
};
export const LIB_LOOSE = ['upright-row', 'press-behind-neck', 'barbell-glute-bridge', 'hyperextension', 'incline-fly', 'decline-fly', 'seated-rear-delt-raise', 'prone-rear-delt-raise', 'decline-press', 'hanging-leg-raise'];
export const LIBRARY = Object.fromEntries(Object.entries(LIB_MOVES).map(([id, f]) => [id, b => f(b, 1)]));

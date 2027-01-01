// 每個動作畫成火柴人的樣子：照身材（公分）算出每個關節的位置。網頁的「標準」分頁照這個畫。
// 座標：x 往前（往右）、y 往上，地面是 y = 0。方向的角度：0 是往上，90 是往前，-90 是往後。
// 畫出來的角度要在 moves/*.json 的標準裡面（cli/test/standards.test.mjs 會檢查）。
import { HEIGHT_RATIO, MID, fromHeight, squatLean, splitStep, benchGrip, narrowGrip } from './model.mjs';

const RAD = Math.PI / 180;
export const go = (p, len, deg) => [p[0] + len * Math.sin(deg * RAD), p[1] + len * Math.cos(deg * RAD)];
/** a—at—b 三點在 at 的夾角（度） */
export const angle = (a, at, b) => {
  const d = Math.abs(Math.atan2(a[0] - at[0], a[1] - at[1]) - Math.atan2(b[0] - at[0], b[1] - at[1])) / RAD;
  return d > 180 ? 360 - d : d;
};
/* 兩段連起來（l1、l2）從 a 到 b，中間那個關節在哪裡；side 選彎向哪一邊。搆不到就拉直 */
export const joint = (a, b, l1, l2, side) => {
  const dx = b[0] - a[0], dy = b[1] - a[1], d = Math.hypot(dx, dy) || 1, e = Math.min(d, l1 + l2 - 0.01), m = (l1 * l1 - l2 * l2 + e * e) / (2 * e), q = Math.sqrt(Math.max(0, l1 * l1 - m * m));
  return [a[0] + (dx / d) * m - (dy / d) * q * side, a[1] + (dy / d) * m + (dx / d) * q * side];
};

/** 自己量的五個數字，補上沒量的（腳長、手臂照這三段加起來推身高） */
export function fullBody(b) {
  const height = (b.thigh + b.shank + b.trunk) / (HEIGHT_RATIO.thigh + HEIGHT_RATIO.shank + HEIGHT_RATIO.trunk);
  return { ...b, foot: HEIGHT_RATIO.foot * height, upper: 0.186 * height, fore: 0.17 * height };
}
/** 一般身材（170 公分的平均比例）；肩寬是概略的平均值，只用來畫圖，不寫出公分數 */
export const GENERAL = fullBody({ ...fromHeight(170), shoulders: 38, ankle: 35 });
/** 背槓深蹲的重量當成體重的一半（畫圖和估計上身前傾用） */
export const SQUAT_LOAD = 0.5;

/* 站著或蹲著的人：小腿往前 a 度、膝蓋的夾角 k、上身往前 t 度；wide：從側面看大腿變短多少（相撲站得開） */
export const stand = (b, a, k, t, wide = 1) => {
  const ankle = [0, 0], knee = go(ankle, b.shank, a), hip = go(knee, b.thigh * wide, a - (180 - k)), shoulder = go(hip, b.trunk, t);
  return { ankle, knee, hip, shoulder };
};
/* 角度標在哪個關節（at）、夾的是哪兩段（from、to）。lab：度數的字放哪裡（不給就放在弧線外面）；anchor：字靠哪一邊（start、middle、end） */
const mark = (id, at, from, to, lab, anchor = 'start') => ({ id, at, from, to, ...(lab ? { lab, anchor } : {}) });
const trunkMark = (id, j) => mark(id, j.hip, [j.hip[0], j.hip[1] + 10], j.shoulder);
/* 手往下拿著槓：槓在腳掌中間的正上方；手一樣長，太低的話手就打直 */
const hang = (b, j) => { const s = j.shoulder, r = b.upper + b.fore, x = MID * b.foot + 4, d = Math.min(Math.abs(s[0] - x), r * 0.9), hand = [x, s[1] - Math.sqrt(r * r - d * d)]; return { hand, elbow: go(s, b.upper, Math.atan2(hand[0] - s[0], hand[1] - s[1]) / RAD) }; };

/* 站直的人；往上抬 dy（站在階上、踮腳、跳起來） */
const tall = (b, dy = 0) => { const j = stand(b, 0, 180, 0); for (const k in j) j[k] = [j[k][0], j[k][1] + dy]; return j; };
const UP = j => [mark('hipTop', j.hip, j.knee, j.shoulder), mark('kneeTop', j.knee, j.ankle, j.hip)];
/* 手：上臂往 a1、前臂往 a2 */
export const arm = (b, s, a1, a2, k = 1) => { const elbow = go(s, b.upper, a1); return { elbow, hand: go(elbow, b.fore * k, a2) }; };
/* 躺著、膝蓋彎起來腳踩地的腿 */
const bentLegs = (b, hip) => { const ankle = [hip[0] + Math.hypot(b.thigh, b.shank) * 0.97, 0]; return { ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1) }; };
/* 從正面看站著的人：兩腳各往外 spread 公分。回傳畫圖用的線和點（free 的圖不畫側面的那一套） */
const frontBody = (b, spread = 8) => {
  const hipY = Math.sqrt((b.shank + b.thigh) ** 2 - (spread - 6) ** 2), shY = hipY + b.trunk, s2 = b.shoulders / 2, limbs = [{ pts: [[0, hipY], [0, shY]], w: 9.2 }, { pts: [[-s2, shY], [s2, shY]], w: 7 }];
  for (const d of [-1, 1]) limbs.push({ pts: [[d * 6, hipY], [d * (6 + (spread - 6) * b.thigh / (b.thigh + b.shank)), hipY * b.shank / (b.thigh + b.shank)], [d * spread, 0], [d * (spread + 7), -.6]], w: 6.5 });
  return { limbs, dots: [{ at: [0, shY + 15], r: 7.4 }], shY, s2 };
};

/** 上身要前傾幾度，槓（從臀部沿著上身 up 公分、往前 fr 公分，負的是背後）才會在 x 的正上方 */
export const leanFor = (hipX, up, fr, x) => (Math.asin(Math.max(-1, Math.min(1, (x - hipX) / Math.hypot(up, fr)))) - Math.atan2(fr, up)) / RAD;
/* 背槓：槓在肩膀後面 6.3 公分，沿著背放高一點或低一點，讓它在腳掌中間（x）的正上方 */
const onBack = (j, x) => {
  const a = Math.atan2(j.shoulder[0] - j.hip[0], j.shoulder[1] - j.hip[1]), up = Math.max(-7, Math.min(4, (x - j.shoulder[0] + 6.3 * Math.cos(a)) / Math.sin(a)));
  return [j.shoulder[0] + up * Math.sin(a) - 6.3 * Math.cos(a), j.shoulder[1] + up * Math.cos(a) + 6.3 * Math.sin(a)];
};

export const POSES = {
  squat(b) {
    const lean = squatLean(b, b.ankle, SQUAT_LOAD), j = stand(b, b.ankle, 90 - b.ankle, lean ? lean.trunk : 80);
    return { ...j, bar: onBack(j, MID * b.foot), plumb: MID * b.foot, marks: [mark('knee', j.knee, j.ankle, j.hip), ...(lean ? [trunkMark('lean', j)] : [])] };
  },
  'front-squat'(b) {
    const j = stand(b, b.ankle, 90 - b.ankle, 0), mid = MID * b.foot, a = leanFor(j.hip[0], b.trunk + 1, 8, mid), bar = go(go(j.hip, b.trunk + 1, a), 8, a + 90); j.shoulder = go(j.hip, b.trunk, a);   // 上身前傾到槓剛好在腳掌中間上面
    return { ...j, elbow: go(j.shoulder, b.upper, 100), hand: bar, bar, plumb: MID * b.foot, marks: [mark('knee', j.knee, j.ankle, j.hip)] };
  },
  'split-squat'(b) {
    const j = stand(b, 15, 75, 8), step = splitStep(b.thigh + b.shank).std, ankle2 = [-step, 11];
    return { ...j, ankle2, toe2: [-step + b.foot * 0.45, 1.5], knee2: joint(j.hip, ankle2, b.thigh, b.shank, 1), span: { id: 'step', x: [-step, 0] }, marks: [mark('knee', j.knee, j.ankle, j.hip)] };
  },
  deadlift(b) { const j = stand(b, 8, 120, 70), h = hang(b, j); return { ...j, ...h, plate: h.hand, marks: [mark('knee', j.knee, j.ankle, j.hip), trunkMark('trunk', j), mark('hip', j.hip, j.knee, j.shoulder)] }; },
  'sumo-deadlift'(b) { const j = stand(b, 3, 112, 61, 0.75), h = hang(b, j); return { ...j, ...h, plate: h.hand, marks: [trunkMark('trunk', j)] }; },
  rdl(b) { const j = stand(b, 0, 160, 72), h = hang(b, j); return { ...j, ...h, plate: h.hand, marks: [mark('knee', j.knee, j.ankle, j.hip), mark('hip', j.hip, j.knee, j.shoulder)] }; },
  'hip-thrust'(b) {
    const ankle = [0, 0], knee = go(ankle, b.shank, 0), hip = go(knee, b.thigh, -90), shoulder = go(hip, b.trunk, -90);
    return { ankle, knee, hip, shoulder, bench: [shoulder[0] - 14, shoulder[0] + 16, shoulder[1] - 5], bar: [hip[0], hip[1] + 10], marks: [mark('hipTop', hip, knee, shoulder), mark('kneeTop', knee, ankle, hip)] };
  },
  'push-up'(b) {
    const h = b.fore, len = b.shank + b.thigh + b.trunk, ankle = [0, 7], up = 90 - Math.asin((h - 7) / len) / RAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up), elbow = go(shoulder, b.upper, -90);
    return { ankle, knee, hip, shoulder, elbow, hand: [elbow[0], 0], toes: true, marks: [mark('elbow', elbow, shoulder, [elbow[0], 0]), mark('line', hip, ankle, shoulder)] };
  },
  plank(b) {
    const h = b.upper, len = b.shank + b.thigh + b.trunk, ankle = [0, 7], up = 90 - Math.asin((h - 7) / len) / RAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up), elbow = [shoulder[0], 2];
    return { ankle, knee, hip, shoulder, elbow, hand: [elbow[0] + b.fore, 2], toes: true, marks: [mark('line', hip, ankle, shoulder)] };
  },
  'overhead-press'(b) { const j = stand(b, 0, 180, 0), elbow = go(j.shoulder, b.upper, 0), hand = go(elbow, b.fore, 0); return { ...j, elbow, hand, bar: hand, marks: [mark('elbowTop', elbow, j.shoulder, hand)] }; },
  row(b) { const j = stand(b, 5, 150, 55), hand = [j.hip[0] + 14, j.hip[1] - 1]; return { ...j, hand, elbow: joint(j.shoulder, hand, b.upper, b.fore, -1), plate: hand, marks: [] }; },
  /* 從正面看：half 是一邊的握距；grip 是兩手可以握的範圍 */
  'bench-press'(b) { const g = benchGrip(b.shoulders); return { front: 'bench', shoulders: b.shoulders, trunk: b.trunk, upper: b.upper, grip: [g.min, g.max], gripId: 'grip', marks: [] }; },
  'pull-up'(b) { const g = benchGrip(b.shoulders); return { front: 'hang', shoulders: b.shoulders, trunk: b.trunk, upper: b.upper, fore: b.fore, thigh: b.thigh, shank: b.shank, grip: [g.min, g.max], gripId: 'grip', marks: [] }; },
  'chin-up'(b) { return { front: 'hang', shoulders: b.shoulders, trunk: b.trunk, upper: b.upper, fore: b.fore, thigh: b.thigh, shank: b.shank, grip: [b.shoulders, b.shoulders], marks: [] }; },
  'close-grip-bench'(b) { const g = narrowGrip(b.shoulders); return { front: 'bench', shoulders: b.shoulders, trunk: b.trunk, upper: b.upper, grip: [g.min, g.max], gripId: 'grip', marks: [] }; },

  /* 蹲、站 */
  'sit-to-stand'(b) { const j = tall(b); return { ...j, ...arm(b, j.shoulder, 176, 25, .8), boxes: [[-b.thigh - 6, 0, -9, 43]], marks: UP(j) }; },
  'wall-sit'(b) {
    const ankle = [0, 0], knee = go(ankle, b.shank, 0), hip = go(knee, b.thigh, -74), shoulder = go(hip, b.trunk, 0);
    return { ankle, knee, hip, shoulder, ...arm(b, shoulder, 172, 150), boxes: [[hip[0] - 13, 0, hip[0] - 6, shoulder[1] + 24]], wall: true, marks: [mark('knee', knee, ankle, hip)] };
  },
  'bulgarian-split-squat'(b) {
    const j = stand(b, 15, 84, 12), ankle2 = [-(b.thigh + b.shank) * 0.85, b.shank];
    return { ...j, ankle2, toe2: [ankle2[0] - 11, ankle2[1] - 2], knee2: joint(j.hip, ankle2, b.thigh, b.shank, 1), boxes: [[ankle2[0] - 22, 0, ankle2[0] + 8, b.shank - 3]], marks: [mark('knee', j.knee, j.ankle, j.hip)] };
  },
  'step-up'(b) {
    const j = tall(b, 20), knee2 = go(j.hip, b.thigh, 165), ankle2 = go(knee2, b.shank, -165);
    return { ...j, foot: [b.foot * .75, 20], knee2, ankle2, toe2: [ankle2[0] + 9, ankle2[1] - 4], ...arm(b, j.shoulder, 176, 168), boxes: [[-14, 0, 30, 19]], marks: [mark('kneeTop', j.knee, j.ankle, j.hip)] };
  },
  'calf-raise'(b) { const j = tall(b, 8); return { ...j, foot: [11, .5], ...arm(b, j.shoulder, 176, 168), marks: [mark('knee', j.knee, j.ankle, j.hip)] }; },
  'leg-press'(b) {
    const hip = [0, 22], shoulder = go(hip, b.trunk, -55), knee = go(hip, b.thigh, 30), ankle = go(knee, b.shank, 120), sole = go(ankle, 4, 120);
    return { ankle, knee, hip, shoulder, foot: go(ankle, 13, 30), ...arm(b, shoulder, 150, 120),
      limbs: [{ pts: [go(sole, 14, 210), go(sole, 26, 30)], w: 3, cls: 'ps-ink' }, { pts: [go(hip, 7, -145), go(shoulder, 7, -145)], w: 3, cls: 'ps-ink' }], marks: [mark('knee', knee, ankle, hip)] };
  },
  'leg-extension'(b) {
    const h = b.shank + 8, hip = [0, h], shoulder = go(hip, b.trunk, -8), knee = [b.thigh, h], ankle = [b.thigh + b.shank, h];
    return { ankle, knee, hip, shoulder, foot: [ankle[0] + 3, h + 12], ...arm(b, shoulder, 178, 150), boxes: [[-10, 0, b.thigh - 8, h - 5]], marks: [mark('kneeTop', knee, ankle, hip)] };
  },
  'leg-curl'(b) {   // 趴著：頭在右邊，臉朝下
    const y = 51, hip = [0, y], shoulder = [b.trunk, y], knee = [-b.thigh, y], ankle = [knee[0], y + b.shank];
    return { ankle, knee, hip, shoulder, foot: [ankle[0] - 11, ankle[1] + 3], ...arm(b, shoulder, 120, 205), boxes: [[knee[0] + 6, 0, shoulder[0] + 4, y - 6]], marks: [mark('knee', knee, hip, ankle)] };
  },
  /* 髖主導 */
  'trap-bar-deadlift'(b) { const j = tall(b), hand = [3, j.shoulder[1] - b.upper - b.fore]; return { ...j, elbow: [1.5, j.shoulder[1] - b.upper], hand, plate: hand, marks: UP(j) }; },
  'stiff-leg-deadlift'(b) { const j = stand(b, -4, 174, 82), h = hang(b, j); return { ...j, ...h, plate: h.hand, marks: [mark('knee', j.knee, j.ankle, j.hip)] }; },
  'good-morning'(b) {
    const j = stand(b, 0, 165, 65), bar = go(go(j.shoulder, -4, 65), 5, -25);
    return { ...j, bar, hand: bar, elbow: joint(j.shoulder, bar, b.upper, b.fore, 1), marks: [mark('knee', j.knee, j.ankle, j.hip), mark('hip', j.hip, j.knee, j.shoulder)] };
  },
  'kettlebell-swing'(b) { const j = tall(b), a = arm(b, j.shoulder, 95, 95); return { ...j, ...a, bar: go(a.hand, 9, 100), marks: UP(j) }; },
  'kettlebell-snatch'(b) {
    const j = tall(b), a = arm(b, j.shoulder, 3, 0);
    return { ...j, ...a, bar: [a.hand[0] - 7, a.hand[1] - 3], marks: [mark('elbowTop', a.elbow, j.shoulder, a.hand), mark('hipTop', j.hip, j.knee, j.shoulder)] };
  },
  'farmer-walk'(b) {
    const L = b.thigh + b.shank - .5, ankle = [0, 0], hip = [16, Math.sqrt(L * L - 256)], knee = joint(ankle, hip, b.shank, b.thigh, -1), shoulder = go(hip, b.trunk, 6), ankle2 = [34, 0], a = arm(b, shoulder, 180, 180);
    return { ankle, knee, hip, shoulder, ...a, bar: [a.hand[0], a.hand[1] - 5], ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, -1), toe2: [34 + b.foot * .75, 0], marks: [] };
  },

  /* 推 */
  'knee-push-up'(b) {
    const knee = [0, 5], up = 90 - Math.asin((b.fore - 5) / (b.thigh + b.trunk)) / RAD, hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up), ankle = go(knee, b.shank, -50), elbow = go(shoulder, b.upper, -90);
    return { ankle, knee, hip, shoulder, elbow, hand: [elbow[0], 0], foot: go(ankle, 9, -20), marks: [mark('elbow', elbow, shoulder, [elbow[0], 0]), mark('line', hip, knee, shoulder)] };
  },
  'wall-push-up'(b) {
    const ankle = [0, 0], knee = go(ankle, b.shank, 18), hip = go(knee, b.thigh, 18), shoulder = go(hip, b.trunk, 18), hand = [shoulder[0] + (b.upper + b.fore) * .75, shoulder[1] - 4];
    return { ankle, knee, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), boxes: [[hand[0] + 1.5, 0, hand[0] + 8, shoulder[1] + 30]], wall: true, marks: [mark('line', hip, ankle, shoulder)] };
  },
  'floor-press'(b) {
    const shoulder = [0, 6], hip = [b.trunk, 6], elbow = [5, 3], hand = [5, 3 + b.fore];
    return { ...bentLegs(b, hip), hip, shoulder, elbow, hand, bar: hand, plate: hand, marks: [] };
  },
  'chest-fly'(b) {
    const y = 52, s2 = b.shoulders / 2, limbs = [{ pts: [[-s2, y], [s2, y]], w: 9 }], dots = [{ at: [0, y + 1], r: 10 }, { at: [0, y + 15], r: 7.4 }], marks = [];
    for (const d of [-1, 1]) {
      const sh = [d * s2, y], el = [sh[0] + d * b.upper * Math.cos(8 * RAD), y - b.upper * Math.sin(8 * RAD)], hd = [el[0] + d * b.fore * Math.cos(17 * RAD), el[1] + b.fore * Math.sin(17 * RAD)];
      limbs.push({ pts: [sh, el, hd], w: 5, cls: 'ps-arm' }); dots.push({ at: hd, r: 4, cls: 'ps-inkf' });
      if (d > 0) marks.push(mark('elbow', el, sh, hd));
    }
    return { free: true, boxes: [[-15, 0, 15, y - 7]], limbs, dots, marks };
  },
  dip(b) {
    const q = { hand: [0, 0], elbow: [0, b.fore] }; q.shoulder = go(q.elbow, b.upper, 115); q.hip = go(q.shoulder, b.trunk, -143); q.knee = go(q.hip, b.thigh, 180); q.ankle = go(q.knee, b.shank, -120);
    const dy = 10 - q.ankle[1]; for (const k in q) q[k] = [q[k][0], q[k][1] + dy];
    return { ...q, foot: go(q.ankle, 10, -170), limbs: [{ pts: [[-25, dy - 2.5], [32, dy - 2.5]], w: 3, cls: 'ps-ink' }], ropes: [[[-22, dy - 2.5], [-22, 0]], [[29, dy - 2.5], [29, 0]]],
      marks: [mark('elbow', q.elbow, q.hand, q.shoulder, [q.elbow[0] - 9, q.elbow[1] - 15], 'end')] };
  },
  'bench-dip'(b) {
    const hand = [-6, 43], elbow = [-6, 43 + b.fore], shoulder = [-6, elbow[1] + b.upper], hip = go(shoulder, b.trunk, 172), L = b.thigh + b.shank, ankle = [hip[0] + Math.sqrt(L * L - (hip[1] - 3) ** 2), 3];
    return { ankle, knee: [hip[0] + (ankle[0] - hip[0]) * b.thigh / L, hip[1] + (3 - hip[1]) * b.thigh / L], hip, shoulder, elbow, hand, foot: [ankle[0] + 2, 15], boxes: [[-42, 0, -1, 43]], marks: [mark('elbowTop', elbow, shoulder, hand)] };
  },
  'lateral-raise'(b) {
    const f = frontBody(b), marks = [];
    for (const d of [-1, 1]) {
      const sh = [d * f.s2, f.shY], el = [sh[0] + d * b.upper, f.shY - 2], hd = [el[0] + d * b.fore, f.shY - 5];
      f.limbs.push({ pts: [sh, el, hd], w: 5, cls: 'ps-arm' }); f.dots.push({ at: hd, r: 4, cls: 'ps-inkf' });
      if (d > 0) marks.push(mark('arm', sh, [sh[0], f.shY - 30], el));
    }
    return { free: true, limbs: f.limbs, dots: f.dots, marks };
  },
  'triceps-pushdown'(b) {
    const j = tall(b), a = arm(b, j.shoulder, 178, 172), hand2 = go(a.elbow, b.fore, 55);
    return { ...j, ...a, elbow2: a.elbow, hand2, bar: a.hand, ropes: [[hand2, [hand2[0] + 5, j.shoulder[1] + 40]]], marks: [mark('elbowLow', a.elbow, j.shoulder, a.hand), mark('elbowStart', a.elbow, j.shoulder, hand2, [hand2[0] + 11, hand2[1] + 6])] };
  },
  'triceps-extension'(b) {
    const j = tall(b), a = arm(b, j.shoulder, 8, 14), hand2 = go(a.elbow, b.fore, -110);
    return { ...j, ...a, elbow2: a.elbow, hand2, bar: a.hand, marks: [mark('elbowTop', a.elbow, j.shoulder, a.hand), mark('elbowLow', a.elbow, j.shoulder, hand2)] };
  },

  /* 拉 */
  'lat-pulldown'(b) {
    const hip = [0, b.shank], knee = [b.thigh, b.shank], ankle = [b.thigh, 0], shoulder = go(hip, b.trunk, -8), hand = go(shoulder, (b.upper + b.fore) * .97, 6);
    return { ankle, knee, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), bar: hand, ropes: [[hand, [hand[0], hand[1] + 30]]], boxes: [[-14, 0, b.thigh * .6, b.shank - 4]], marks: [] };
  },
  'seated-row'(b) {
    const hip = [0, 18], knee = go(hip, b.thigh, 72), ankle = go(knee, b.shank, 112), shoulder = go(hip, b.trunk, 0), a = arm(b, shoulder, 190, 100);
    return { ankle, knee, hip, shoulder, ...a, foot: [ankle[0] + 2, ankle[1] + 13], bar: a.hand, ropes: [[a.hand, [ankle[0] + 26, a.hand[1]]]], boxes: [[-14, 0, 16, 13], [ankle[0] + 4, 0, ankle[0] + 9, ankle[1] + 18]], marks: [mark('elbowEnd', a.elbow, shoulder, a.hand)] };
  },
  'dumbbell-row'(b) {
    const j = stand(b, 6, 150, 72), a = arm(b, j.shoulder, -75, 175), hand2 = [j.shoulder[0] + 4, 45];
    return { ...j, ...a, bar: a.hand, hand2, elbow2: joint(j.shoulder, hand2, b.upper, b.fore, 1), boxes: [[24, 0, j.shoulder[0] + 36, 43]], marks: [] };
  },
  'face-pull'(b) { const j = tall(b), a = arm(b, j.shoulder, 78, -20, .9); return { ...j, ...a, ropes: [[a.hand, [a.hand[0] + 75, a.hand[1] + 4]]], marks: [] }; },
  'biceps-curl'(b) {
    const j = tall(b), a = arm(b, j.shoulder, 180, 170), hand2 = go(a.elbow, b.fore, 38);
    return { ...j, ...a, elbow2: a.elbow, hand2, bar: a.hand, marks: [mark('elbowLow', a.elbow, j.shoulder, a.hand), mark('elbowTop', a.elbow, j.shoulder, hand2, [hand2[0] + 7, hand2[1] + 1])] };
  },

  /* 核心 */
  'side-plank'(b) {
    const p = POSES.plank(b), a = arm(b, p.shoulder, 0, 0);
    return { ...p, elbow2: a.elbow, hand2: a.hand };
  },
  bridge(b) {
    const L = b.trunk + b.thigh, th = (Math.atan2(b.shank, L) - Math.asin(6 / Math.hypot(L, b.shank))) / RAD, shoulder = [0, 6], hip = go(shoulder, b.trunk, 90 - th), knee = go(hip, b.thigh, 90 - th), ankle = go(knee, b.shank, 180 - th);
    return { ankle: [ankle[0], 0], knee, hip, shoulder, elbow: [b.upper * .9, 2], hand: [b.upper * .9 + b.fore, 2], marks: [mark('hipTop', hip, knee, shoulder)] };
  },
  'bird-dog'(b) {
    const hip = [0, 4 + b.thigh], sy = Math.min(.93 * (b.upper + b.fore), hip[1] + b.trunk * .5), sx = Math.sqrt(b.trunk ** 2 - (sy - hip[1]) ** 2), shoulder = [sx, sy], dir = Math.atan2(sx, sy - hip[1]) / RAD;
    const knee = go(hip, b.thigh, dir + 180), ankle = go(knee, b.shank, dir + 180), a = arm(b, shoulder, dir, dir), hand2 = [sx + 2, 0];
    return { ankle, knee, hip, shoulder, ...a, foot: go(ankle, 10, dir + 250), knee2: [0, 4], ankle2: [-b.shank, 4], toe2: [-b.shank - 8, 1], hand2, elbow2: joint(shoulder, hand2, b.upper, b.fore, -1),
      marks: [mark('hipTop', hip, knee, shoulder), mark('arm', shoulder, hip, a.hand)] };
  },
  'dead-bug'(b) {
    const shoulder = [0, 6], hip = [b.trunk, 6], knee = [hip[0], 6 + b.thigh], ankle = [knee[0] + b.shank, knee[1]], knee2 = go(hip, b.thigh, 72), ankle2 = go(knee2, b.shank, 72), a2 = arm(b, shoulder, -65, -65);
    return { ankle, knee, hip, shoulder, foot: [ankle[0] + 2, ankle[1] + 12], elbow: [0, 6 + b.upper], hand: [0, 6 + b.upper + b.fore], knee2, ankle2, toe2: [ankle2[0] + 3, ankle2[1] + 11], elbow2: a2.elbow, hand2: a2.hand,
      marks: [mark('hip', hip, shoulder, knee), mark('knee', knee, hip, ankle)] };
  },
  superman(b) {   // 趴著：頭在右邊，臉朝下
    const hip = [0, 7], shoulder = go(hip, b.trunk, 72), knee = go(hip, b.thigh, -80), ankle = go(knee, b.shank, -80);
    return { ankle, knee, hip, shoulder, foot: go(ankle, 11, -75), ...arm(b, shoulder, 78, 78), marks: [] };
  },
  crunch(b) {
    const hip = [0, 6], shoulder = go(hip, b.trunk, -72);
    return { ...bentLegs(b, hip), hip, shoulder, elbow: [shoulder[0] - 4, shoulder[1] + 22], hand: [shoulder[0] - 12, shoulder[1] + 12], marks: [] };
  },
  'sit-up'(b) {
    const hip = [0, 6], shoulder = go(hip, b.trunk, 12);
    return { ...bentLegs(b, hip), hip, shoulder, ...arm(b, shoulder, 160, 10, .8), marks: [] };
  },
  'straight-leg-raise'(b) {
    const shoulder = [0, 6], hip = [b.trunk, 6], knee = go(hip, b.thigh, 45), ankle = go(knee, b.shank, 45), knee2 = [hip[0] + b.thigh, 6], ankle2 = [knee2[0] + b.shank, 6];
    return { ankle, knee, hip, shoulder, foot: go(ankle, 11, -40), knee2, ankle2, toe2: [ankle2[0] + 1, 17], elbow: [b.upper, 2], hand: [b.upper + b.fore, 2], marks: [mark('knee', knee, ankle, hip), mark('hip', hip, shoulder, knee)] };
  },
  clamshell(b) {
    const sh = [0, 13], hip = [b.trunk, 9], kx = hip[0] + b.thigh * .71, ax = kx + b.shank * .71;
    return { free: true, limbs: [{ pts: [sh, [-22, 3]], w: 5, cls: 'ps-arm' }, { pts: [hip, [kx, 5], [ax, 4]], w: 6.5, cls: 'ps-b2' }, { pts: [sh, hip], w: 9.2 }, { pts: [hip, [kx - 2, 29], [ax, 9]], w: 6.5 }], dots: [{ at: [-13, 17], r: 7.4 }], marks: [] };
  },

  /* 平衡、心肺 */
  'single-leg-stand'(b) {
    const j = tall(b), knee2 = go(j.hip, b.thigh, 150), ankle2 = go(knee2, b.shank, -175);
    return { ...j, knee2, ankle2, toe2: [ankle2[0] + 9, ankle2[1] - 5], ...arm(b, j.shoulder, 176, 25, .8), marks: [] };
  },
  'tandem-walk'(b) {
    const f = b.foot, L = b.thigh + b.shank - .3, ankle = [0, 0], hip = [f / 2, Math.sqrt(L * L - f * f / 4)], shoulder = go(hip, b.trunk, 0), ankle2 = [f, 0];
    return { ankle, knee: joint(ankle, hip, b.shank, b.thigh, -1), hip, shoulder, ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, -1), toe2: [f * 1.75, 0], ...arm(b, shoulder, 176, 168), marks: [] };
  },
  march(b) {
    const j = tall(b), knee2 = go(j.hip, b.thigh, 118), ankle2 = go(knee2, b.shank, 178);
    return { ...j, knee2, ankle2, toe2: [ankle2[0] + 10, ankle2[1] - 3], ...arm(b, j.shoulder, 170, 95), marks: [] };
  },
  'jumping-jack'(b) {
    const f = frontBody(b, 28);
    for (const d of [-1, 1]) { const sh = [d * f.s2, f.shY], at = k => [sh[0] + d * k * Math.sin(40 * RAD), sh[1] + k * Math.cos(40 * RAD)]; f.limbs.push({ pts: [sh, at(b.upper), at(b.upper + b.fore)], w: 5, cls: 'ps-arm' }); }
    return { free: true, limbs: f.limbs, dots: f.dots, marks: [] };
  },
  'mountain-climber'(b) {
    const ankle = [0, 7], up = 90 - Math.asin(((b.upper + b.fore) * .97 - 7) / (b.shank + b.thigh + b.trunk)) / RAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up);
    const knee2 = go(hip, b.thigh, 125), ankle2 = go(knee2, b.shank, -110);
    return { ankle, knee, hip, shoulder, elbow: [shoulder[0], shoulder[1] - b.upper], hand: [shoulder[0], 0], toes: true, knee2, ankle2, toe2: [ankle2[0] + 4, .5], marks: [mark('line', hip, ankle, shoulder)] };
  },
  burpee(b) { const j = tall(b, 12); return { ...j, foot: [6, 1], ...arm(b, j.shoulder, 5, 0), marks: [mark('hipTop', j.hip, j.knee, j.shoulder)] }; },
};

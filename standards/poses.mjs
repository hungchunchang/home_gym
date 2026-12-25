// 每個動作畫成火柴人的樣子：照身材（公分）算出每個關節的位置。網頁的「標準」分頁照這個畫。
// 座標：x 往前（往右）、y 往上，地面是 y = 0。方向的角度：0 是往上，90 是往前，-90 是往後。
// 畫出來的角度要在 moves/*.json 的標準裡面（cli/test/standards.test.mjs 會檢查）。
import { HEIGHT_RATIO, MID, fromHeight, squatLean, splitStep, benchGrip } from './model.mjs';

const RAD = Math.PI / 180;
export const go = (p, len, deg) => [p[0] + len * Math.sin(deg * RAD), p[1] + len * Math.cos(deg * RAD)];
/** a—at—b 三點在 at 的夾角（度） */
export const angle = (a, at, b) => {
  const d = Math.abs(Math.atan2(a[0] - at[0], a[1] - at[1]) - Math.atan2(b[0] - at[0], b[1] - at[1])) / RAD;
  return d > 180 ? 360 - d : d;
};
/* 兩段連起來（l1、l2）從 a 到 b，中間那個關節在哪裡；side 選彎向哪一邊。搆不到就拉直 */
const joint = (a, b, l1, l2, side) => {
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
const stand = (b, a, k, t, wide = 1) => {
  const ankle = [0, 0], knee = go(ankle, b.shank, a), hip = go(knee, b.thigh * wide, a - (180 - k)), shoulder = go(hip, b.trunk, t);
  return { ankle, knee, hip, shoulder };
};
const mark = (id, at, from, to) => ({ id, at, from, to });
const trunkMark = (id, j) => mark(id, j.hip, [j.hip[0], j.hip[1] + 10], j.shoulder);
/* 手往下拿著槓：槓在腳掌中間的正上方；手一樣長，太低的話手就打直 */
const hang = (b, j) => { const s = j.shoulder, r = b.upper + b.fore, x = MID * b.foot + 4, d = Math.min(Math.abs(s[0] - x), r * 0.9), hand = [x, s[1] - Math.sqrt(r * r - d * d)]; return { hand, elbow: go(s, b.upper, Math.atan2(hand[0] - s[0], hand[1] - s[1]) / RAD) }; };

export const POSES = {
  squat(b) {
    const lean = squatLean(b, b.ankle, SQUAT_LOAD), j = stand(b, b.ankle, 90 - b.ankle, lean ? lean.trunk : 80);
    return { ...j, bar: [j.shoulder[0] - 2.5, j.shoulder[1] + 3], plumb: MID * b.foot, marks: [mark('knee', j.knee, j.ankle, j.hip), ...(lean ? [trunkMark('lean', j)] : [])] };
  },
  'front-squat'(b) {
    const j = stand(b, b.ankle, 90 - b.ankle, 25), bar = go(j.shoulder, 8, 80);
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
};

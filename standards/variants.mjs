// 只有圖、還沒有角度標準的動作（ladder.json 裡寫 pose 的）：關節的位置照身材算，座標和 poses.mjs 一樣。
import { stand, arm, joint, go } from './poses.mjs';
const VRAD = Math.PI / 180;

/* 帕洛夫推：兩手在胸口前面推直；繩子從身體側邊的牆上拉過來，從側面看就是手後面那一塊板子，不是在前面 */
const pallof = (b, j) => { const a = arm(b, j.shoulder, 112, 88), [x, y] = a.hand; return { ...j, ...a, ropes: [[a.hand, [x + 34, y + 11]]], boxes: [[x + 28, y - 14, x + 46, y + 30]], marks: [] }; };
export const VARIANTS = {
  'pallof-tall'(b) {
    const knee = [0, 5], hip = [0, 5 + b.thigh], ankle = [-b.shank, 5];
    return pallof(b, { ankle, knee, hip, shoulder: go(hip, b.trunk, 0), foot: [ankle[0] - 9, 0], knee2: [5, 5], ankle2: [5 - b.shank, 5], toe2: [-4 - b.shank, 0] });
  },
  'pallof-half'(b) {
    const y = 5 + b.thigh, d = y - b.shank, knee = [0, b.shank], hip = [-Math.sqrt(b.thigh ** 2 - d * d), y], knee2 = [hip[0], 5], ankle2 = [hip[0] - b.shank, 5];
    return pallof(b, { ankle: [0, 0], knee, hip, shoulder: go(hip, b.trunk, 0), knee2, ankle2, toe2: [ankle2[0] - 9, 0] });
  },
  'pallof-tandem'(b) {
    const f = b.foot, L = b.thigh + b.shank - .3, ankle = [f, 0], hip = [f / 2, Math.sqrt(L * L - f * f / 4)], ankle2 = [0, 0];
    return pallof(b, { ankle, knee: joint(ankle, hip, b.shank, b.thigh, -1), hip, shoulder: go(hip, b.trunk, 0), ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, -1), toe2: [f * .75, 0] });
  },
  'standing-row'(b) {
    const j = stand(b, 8, 164, 0), a = arm(b, j.shoulder, 200, 88);
    return { ...j, ...a, ropes: [[a.hand, [a.hand[0] + 62, a.hand[1] + 2]]], boxes: [[a.hand[0] + 62, 0, a.hand[0] + 68, a.hand[1] + 28]], marks: [] };
  },
  'single-leg-squat'(b) {
    const j = stand(b, 32, 72, 38), knee2 = go(j.hip, b.thigh, 84), ankle2 = go(knee2, b.shank, 92);
    return { ...j, knee2, ankle2, toe2: [ankle2[0] + 5, ankle2[1] + 12], ...arm(b, j.shoulder, 84, 82), marks: [] };
  },
  /* 站著的帕洛夫推（雙腳與肩同寬）；轉體的那一種推直以後身體再轉開，從側面看手會往身體靠 */
  pallof(b) { return pallof(b, stand(b, 2, 177, 0)); },
  'pallof-rotation'(b) { return pallof(b, stand(b, 2, 177, 0)); },
  /* 手撐在椅子上、腳墊在箱子上的伏地挺身：最低點，手肘在肩膀後面 */
  'incline-push-up'(b) {
    const H = 45, len = b.shank + b.thigh + b.trunk, ankle = [0, 7], up = 90 - Math.asin((H + b.fore - 7) / len) / VRAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up), elbow = go(shoulder, b.upper, -90), hand = [elbow[0], H];
    return { ankle, knee, hip, shoulder, elbow, hand, foot: [4, -1], boxes: [[hand[0] - 14, 0, hand[0] + 16, H - 2]], marks: [] };
  },
  'feet-up-push-up'(b) {
    const H = 40, len = b.shank + b.thigh + b.trunk, ankle = [0, H + 7], up = 90 + Math.asin((H + 7 - b.fore) / len) / VRAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up), elbow = go(shoulder, b.upper, -90), hand = [elbow[0], 0];
    return { ankle, knee, hip, shoulder, elbow, hand, foot: [4, H], boxes: [[-16, 0, 14, H - 2]], marks: [] };
  },
  /* 倒立伏地挺身：腳跟靠牆，最高點（手推直） */
  'handstand-push-up'(b) {
    const hand = [0, 0], elbow = go(hand, b.fore, -2), shoulder = go(elbow, b.upper, -2), hip = go(shoulder, b.trunk, -4), knee = go(hip, b.thigh, -4), ankle = go(knee, b.shank, -4);
    return { ankle, knee, hip, shoulder, elbow, hand, foot: [ankle[0] + 4, ankle[1] + 12], boxes: [[ankle[0] - 13, 0, ankle[0] - 6, ankle[1] + 26]], marks: [] };
  },
  /* 上斜啞鈴臥推：椅背斜 35 度，最高點（手推直） */
  'incline-dumbbell-press'(b) {
    const hip = [0, 44], shoulder = go(hip, b.trunk, -55), ankle = [b.thigh * .82, 0], elbow = go(shoulder, b.upper, 3), hand = go(elbow, b.fore, 3), back = d => { const q = go(hip, d, -55); return [q[0] - 6.5, q[1] - 9.5]; };
    return { ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1), hip, shoulder, elbow, hand, bar: hand, limbs: [{ pts: [back(-8), back(b.trunk + 18)], w: 7 }], boxes: [[-10, 0, -3, 34], [-16, 30, 12, 37]], marks: [] };
  },
  /* 站著的啞鈴肩推、單手的啞鈴肩推：最高點 */
  'standing-dumbbell-press'(b) { const j = stand(b, 0, 180, 0), a = arm(b, j.shoulder, 0, 0); return { ...j, ...a, bar: a.hand, marks: [] }; },
  'one-arm-press'(b) { const j = stand(b, 0, 180, 0), a = arm(b, j.shoulder, 0, 0), o = arm(b, j.shoulder, 176, 168); return { ...j, ...a, elbow2: o.elbow, hand2: o.hand, bar: a.hand, marks: [] }; },
};

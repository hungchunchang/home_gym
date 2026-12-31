// 只有圖、還沒有角度標準的動作（ladder.json 裡寫 pose 的）：關節的位置照身材算，座標和 poses.mjs 一樣。
import { stand, arm, joint, go } from './poses.mjs';

/* 帕洛夫推：兩手在胸口前面推直；繩子從身體側邊的牆上拉過來，從側面看就是手後面那一塊板子，不是在前面 */
const pallof = (b, j) => { const a = arm(b, j.shoulder, 112, 88), [x, y] = a.hand; return { ...j, ...a, ropes: [[a.hand, [x + 12, y + 11]]], boxes: [[x + 3, y - 14, x + 21, y + 30]], marks: [] }; };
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
};

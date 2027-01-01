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

  /* ---------- 別的清單常收、動作庫沒有的基本動作（2027-1）：都沒有角度標準，只有圖和會動的示範 ----------
     從側面看不出來的改從正面或上面看：fig 是正面的人（person/draw.mjs 的 front），arms、legs 是相對於身體的位置，at 是整個人放在哪裡、rot 轉幾度。
     top：從上面往下看（沒有地面）；look：頭另外轉幾度；head：頭往前後移（收下巴）；balls、bars：球和槓 */
  /* 髖鉸鏈練習：膝蓋微彎、臀部往後推、背打直往前傾，手順著大腿往下滑 */
  'hip-hinge'(b) { const j = stand(b, 2, 156, 48), hand = onThigh(b, j, 25); return { ...j, hand, elbow: joint(j.shoulder, hand, b.upper, b.fore, 1), marks: [] }; },
  /* 踏併步：從正面看，往旁邊踏一步、另一腳併過來 */
  'step-touch'(b) { return { free: true, fig: frontStand(b, 0, 8.6, 8.6), marks: [] }; },
  /* 收下巴：站直，頭水平往後收（不是低頭） */
  'chin-tuck'(b) { const j = stand(b, 0, 180, 0); return { ...j, ...arm(b, j.shoulder, 177, 172), head: [0, -3.4], marks: [] }; },
  /* 肩胛後收：手肘彎著往後夾 */
  'scap-retraction'(b) { const j = stand(b, 0, 180, 0), a = arm(b, j.shoulder, -158, 78); return { ...j, ...a, marks: [] }; },
  /* 胸椎旋轉：四足跪姿，一手扶在頭後面，手肘往上打開 */
  't-spine-rotation'(b) { const q = quad(b), s = q.shoulder, elbow = go(s, b.upper, 28); return { ...q, elbow, hand: go(elbow, b.fore, 196), look: -38, marks: [] }; },
  /* 開書式：側躺（從上面往下看），上面那隻手從前面打開到背後 */
  'open-book'(b) {
    const shoulder = [0, 74], hip = [b.trunk, 74], knee = go(hip, b.thigh, 8), ankle = go(knee, b.shank, 96), a = arm(b, shoulder, 180, 180), o = arm(b, shoulder, 2, 2);
    return { ankle, knee, hip, shoulder, foot: go(ankle, 11, 20), ...a, elbow2: o.elbow, hand2: o.hand, top: true, look: -50, mat: [-36, 46, b.trunk + b.shank + 34, 110], marks: [] };
  },
  /* 穿針式：四足跪姿，一手從另一手和膝蓋中間穿過去，肩膀貼近地面 */
  'thread-needle'(b) {
    const q = quad(b), hip = q.hip, shoulder = [hip[0] + Math.sqrt(b.trunk ** 2 - (hip[1] - 25) ** 2), 25], hand = [shoulder[0] - 12, 2.5], hand2 = q.hand2;   // 手是橫著穿到身體另一邊（朝著我們），從側面看很短
    return { ...q, shoulder, hand, elbow: [(shoulder[0] + hand[0]) / 2 + 1, 10], elbow2: joint(shoulder, hand2, b.upper, b.fore, 1), look: -8, marks: [] };
  },
  /* 過頭繞肩：握著棍子，手打直從前面繞過頭頂到背後 */
  'pass-through'(b) { return { free: true, fig: passFig(b, .5), marks: [] }; },   // 從正面看，才看得到整根棍子
  /* 90/90 髖轉換：坐在地上，兩邊膝蓋一起倒向同一邊 */
  'hip-90-90'(b) { return { free: true, fig: sit9090(b, 1), marks: [] }; },
  /* 反向棒式：臉朝上，手撐在肩膀下面，腳跟到肩膀一直線 */
  'reverse-plank'(b) {
    const L = (b.upper + b.fore) * .985, len = b.shank + b.thigh + b.trunk, shoulder = [0, L], d = 90 + Math.asin((L - 4) / len) / VRAD, hip = go(shoulder, b.trunk, d), knee = go(hip, b.thigh, d), ankle = go(knee, b.shank, d);
    return { ankle, knee, hip, shoulder, elbow: joint(shoulder, [-6, 0], b.upper, b.fore, 1), hand: [-6, 0], foot: [ankle[0] + 5, ankle[1] + 11], marks: [] };
  },
  /* 棒式摸肩：手撐直的棒式，一手離地摸另一邊肩膀 */
  'plank-shoulder-tap'(b) {
    const ankle = [0, 7], up = 90 - Math.asin(((b.upper + b.fore) * .97 - 7) / (b.shank + b.thigh + b.trunk)) / VRAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up), hand = [shoulder[0], 0], elbow = joint(shoulder, hand, b.upper, b.fore, -1);
    return { ankle, knee, hip, shoulder, elbow, hand, toes: true, elbow2: [elbow[0] + 2, elbow[1]], hand2: [hand[0] + 2, 0], marks: [] };
  },
  /* 空心撐：仰躺，下背貼地，肩膀和腿離地，手伸過頭 */
  'hollow-hold'(b) {
    const hip = [0, 8], shoulder = go(hip, b.trunk, -74), knee = go(hip, b.thigh, 72), ankle = go(knee, b.shank, 72), a = arm(b, shoulder, -58, -58);
    return { ankle, knee, hip, shoulder, foot: go(ankle, 11, 64), ...a, look: 14, marks: [] };
  },
  /* 熊爬：手腳撐地、膝蓋離地，對邊的手和腳一起往前 */
  'bear-crawl'(b) { return crawl(b); },
  /* 門框毛巾划船：毛巾繞在門框上，身體往後倒，再把自己拉回來 */
  'towel-row'(b) {
    const a = 7, ankle = [0, 0], knee = go(ankle, b.shank, -a), hip = go(knee, b.thigh, -a), shoulder = go(hip, b.trunk, -a), hand = [shoulder[0] + 19, shoulder[1] - 15], post = 30;
    return { ankle, knee, hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), ropes: [[hand, [post, hand[1] + 1]]], boxes: [[post, 0, post + 7, b.shank + b.thigh + b.trunk + 44]], marks: [] };
  },

  /* 弓箭手伏地挺身：從上面往下看，身體往一邊的手靠過去，另一手打直 */
  'archer-push-up'(b) { return { free: true, fig: archer(b, 0, 0), marks: [] }; },
  /* 印度式（俯衝）伏地挺身：臀部翹高 → 胸口貼著地面往前滑 → 上身撐起來 */
  'hindu-push-up'(b) { return hindu(b)[0]; },
  /* 偽俄式伏地挺身：手撐在腰旁邊、肩膀超過手，最低點 */
  'pseudo-planche-push-up'(b) {
    const h = 23, len = b.shank + b.thigh + b.trunk, ankle = [0, 7], up = 90 - Math.asin((h - 7) / len) / VRAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up), shoulder = go(hip, b.trunk, up), hand = [shoulder[0] - 38, 0];
    return { ankle, knee, hip, shoulder, elbow: joint(shoulder, hand, b.upper, b.fore, -1), hand, toes: true, marks: [] };
  },
  /* 棒式前後鋸：前臂撐著，整個人往前、往後滑 */
  'body-saw'(b) { return saw(b, 8); },
  /* 雨刷式：仰躺（從上面往下看），兩腿併攏舉高，往左右倒 */
  'windshield-wiper'(b) { return { free: true, fig: wiper(b, 0), marks: [] }; },
  /* 繞頭：兩手握著壺鈴，繞著頭轉 */
  halo(b) { return { free: true, fig: haloFig(b, 0), marks: [] }; },
  /* 過頭負重走：一手把重物舉過頭、手打直，往前走 */
  'overhead-carry'(b) { const j = stand(b, 0, 180, 0), a = arm(b, j.shoulder, 2, 2), o = arm(b, j.shoulder, 176, 168); return { ...j, ...a, elbow2: o.elbow, hand2: o.hand, bar: a.hand, marks: [] }; },
  /* 滑冰者單腳蹲：後腳懸空，膝蓋往下碰地，手往前伸 */
  'skater-squat'(b) {
    const j = stand(b, 30, 74, 52), knee2 = [j.hip[0] - 2, 5], ankle2 = go(knee2, b.shank, -52);   // 後腳的小腿翹起來，腳不碰地
    return { ...j, knee2, ankle2, toe2: go(ankle2, 11, -128), ...arm(b, j.shoulder, 96, 88), marks: [] };
  },
  /* 蝦式單腳蹲：後腳往後勾、手抓著腳背，膝蓋往下碰地 */
  'shrimp-squat'(b) {
    const j = stand(b, 31, 72, 60), knee2 = [j.hip[0] - 1, 5], ankle2 = go(knee2, b.shank, -26), o = { hand: ankle2, elbow: joint(j.shoulder, ankle2, b.upper, b.fore, 1) };
    return { ...j, knee2, ankle2, toe2: go(ankle2, 11, 20), ...arm(b, j.shoulder, 98, 90), elbow2: o.elbow, hand2: o.hand, marks: [] };
  },
  /* 反向北歐：跪著，膝蓋到肩膀一直線往後倒 */
  'reverse-nordic'(b) {
    const a = 38, knee = [0, 5], ankle = [-b.shank, 5], hip = go(knee, b.thigh, -a), shoulder = go(hip, b.trunk, -a);
    return { ankle, knee, hip, shoulder, foot: [ankle[0] - 9, 0], ...arm(b, shoulder, 100, 92), marks: [] };
  },
  /* 傑佛遜捲體：站在墊高的地方，拿著重物從頭開始一節一節往下捲 */
  'jefferson-curl'(b) { return jeff(b, 1); },
  /* 下犬式：手腳撐地、臀部推高，手到臀部一直線 */
  'downward-dog'(b) {
    const ankle = [0, 0], hip = go(ankle, b.shank + b.thigh, 33), knee = go(ankle, b.shank, 33), L = b.trunk + (b.upper + b.fore) * .99, hx = hip[0] + Math.sqrt(L * L - hip[1] ** 2), d = Math.atan2(hx - hip[0], -hip[1]) / VRAD, shoulder = go(hip, b.trunk, d);
    return { ankle, knee, hip, shoulder, elbow: go(shoulder, b.upper, d), hand: [hx, 0], look: 12, marks: [] };
  },
  /* 戰士式（一式）：前腳彎、後腳打直，上身挺直，兩手舉過頭 */
  warrior(b) {
    const ankle = [0, 0], knee = go(ankle, b.shank, 8), hip = go(knee, b.thigh, -70), L = b.thigh + b.shank - .4, ankle2 = [hip[0] - Math.sqrt(L * L - hip[1] ** 2), 0], shoulder = go(hip, b.trunk, 0);
    return { ankle, knee, hip, shoulder, ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, 1), toe2: [ankle2[0] + 12, 0], ...arm(b, shoulder, 1, 1), marks: [] };
  },
  /* 螃蟹走：臉朝上，手腳撐地、臀部離地，對邊的手和腳一起走 */
  'crab-walk'(b) { return crab(b); },

  /* 進階的徒手技巧 */
  /* L 型撐：手撐地、手打直，臀部離地，兩腿併攏往前伸直 */
  'l-sit'(b) { return lsit(b, 176, 90); },
  /* V 型撐：手撐著，上身往後倒一點，兩腿併攏舉高 */
  'v-sit'(b) { return lsit(b, 157, 22); },
  /* 前水平：吊在槓上，臉朝上，身體打直跟地面平行 */
  'front-lever'(b) {
    const H = 158, L = (b.upper + b.fore) * .99, y = H - L * .74, shoulder = [0, y], hip = [b.trunk, y], knee = [hip[0] + b.thigh, y], ankle = [knee[0] + b.shank, y], hand = [Math.sqrt(L * L - (H - y) ** 2), H];
    return { ankle, knee, hip, shoulder, elbow: go(shoulder, b.upper, Math.atan2(hand[0], H - y) / VRAD), hand, foot: [ankle[0] + 10, y + 3], bars: hangBar(hand), marks: [] };
  },
  /* 後水平：吊在槓上，臉朝下，手在背後，身體打直跟地面平行 */
  'back-lever'(b) {
    const H = 158, L = (b.upper + b.fore) * .99, y = H - L * .74, shoulder = [0, y], hip = [-b.trunk, y], knee = [hip[0] - b.thigh, y], ankle = [knee[0] - b.shank, y], hand = [-Math.sqrt(L * L - (H - y) ** 2), H];
    return { ankle, knee, hip, shoulder, elbow: go(shoulder, b.upper, Math.atan2(hand[0], H - y) / VRAD), hand, foot: [ankle[0] - 10, y - 3], bars: hangBar(hand), marks: [] };
  },
  /* 靠牆倒立：手撐地、手打直，腳跟靠牆 */
  'wall-handstand'(b) {
    const hand = [0, 0], elbow = go(hand, b.fore, -2), shoulder = go(elbow, b.upper, -2), hip = go(shoulder, b.trunk, -4), knee = go(hip, b.thigh, -4), ankle = go(knee, b.shank, -4);
    return { ankle, knee, hip, shoulder, elbow, hand, foot: [ankle[0] + 4, ankle[1] + 12], wall: true, boxes: [[ankle[0] - 20, 0, ankle[0] - 6, ankle[1] + 26]], marks: [] };
  },
  /* 俄式撐：手撐地、手打直，肩膀往前超過手，整個人離地跟地面平行 */
  planche(b) {
    const X = 39, hand = [0, 0], shoulder = [X, Math.sqrt(((b.upper + b.fore) * .99) ** 2 - X * X)], hip = go(shoulder, b.trunk, -88), knee = go(hip, b.thigh, -88), ankle = go(knee, b.shank, -88);
    return { ankle, knee, hip, shoulder, elbow: go(shoulder, b.upper, Math.atan2(-X, -shoulder[1]) / VRAD), hand, foot: go(ankle, 11, -96), look: -14, marks: [] };
  },
  /* 穿臂翻：吊在槓上，腿收起來從兩手中間往後翻過去，再翻回來 */
  'skin-the-cat'(b) { return cat(b)[0]; },
  /* 人體旗：兩手抓著直立的柱子，身體打橫 */
  'human-flag'(b) { return { free: true, fig: flag(b), marks: [] }; },

  /* 要器材的 */
  /* 攪鍋：前臂撐在抗力球上的棒式，前臂帶著球畫圈 */
  'stir-the-pot'(b) { return pot(b, 0); },
  /* 牆球：抱著藥球蹲下去，站起來的時候把球往牆上丟，接住再蹲 */
  'wall-ball'(b) { const j = stand(b, 24, 82, 34), hand = [j.shoulder[0] + 12, j.shoulder[1] - 21]; return { ...j, hand, elbow: joint(j.shoulder, hand, b.upper, b.fore, -1), balls: [[hand[0] + 5, hand[1] + 10, 14]], wall: true, boxes: [[80, 0, 94, 250]], marks: [] }; },
  /* 龍旗：躺在椅子上、手抓著頭後面的椅子，肩膀以下整個人打直舉起來，慢慢放低 */
  'dragon-flag'(b) {
    const Y = 46, shoulder = [0, Y + 7], d = 64, hip = go(shoulder, b.trunk, d), knee = go(hip, b.thigh, d), ankle = go(knee, b.shank, d), hand = [-33, Y - 5];   // 手抓著頭後面的凳子邊
    return { ankle, knee, hip, shoulder, elbow: joint(shoulder, hand, b.upper, b.fore, -1), hand, foot: go(ankle, 11, d - 80), look: 90 - d, boxes: [[-34, Y - 9, 156, Y - 2], [-24, 0, -18, Y - 9], [140, 0, 146, Y - 9]], marks: [] };
  },
};
/* ---- 上面那些姿勢用到的（function 宣告，寫在後面也可以用） ---- */
/* 手放在大腿前面，離髖 d 公分 */
export function onThigh(b, j, d) {   // 手搆不到就停在手打直的地方
  const u = [(j.knee[0] - j.hip[0]) / b.thigh, (j.knee[1] - j.hip[1]) / b.thigh], h = [j.hip[0] + u[0] * d + 7, j.hip[1] + u[1] * d + 1], L = (b.upper + b.fore) * .985, r = Math.hypot(h[0] - j.shoulder[0], h[1] - j.shoulder[1]);
  return r <= L ? h : [j.shoulder[0] + (h[0] - j.shoulder[0]) * L / r, j.shoulder[1] + (h[1] - j.shoulder[1]) * L / r];
}
/* 四足跪姿：膝蓋在臀部下面、手在肩膀下面；另一隻手（hand2）撐著 */
export function quad(b) {
  const hip = [0, 4 + b.thigh], sy = Math.min(.93 * (b.upper + b.fore), hip[1] + b.trunk * .5), sx = Math.sqrt(b.trunk ** 2 - (sy - hip[1]) ** 2), shoulder = [sx, sy], hand2 = [sx + 2, 0];
  return { ankle: [-b.shank, 4], knee: [0, 4], hip, shoulder, foot: [-b.shank - 8, 1], hand2, elbow2: joint(shoulder, hand2, b.upper, b.fore, -1) };
}
/* 熊爬：u 是一圈走到哪裡（0–1），手和對邊的腳一起往前 */
export function crawl(b, u = null) {
  const sy = .95 * (b.upper + b.fore), hip = [0, sy - 1], shoulder = [Math.sqrt(b.trunk ** 2 - (sy - hip[1]) ** 2), sy], st = v => { if (u == null) return [0, 0]; v -= Math.floor(v); if (v < .5) return [9 - 36 * v, 0]; const k = v * 2 - 1; return [-9 + 18 * (1 - Math.cos(Math.PI * k)) / 2, 5 * Math.sin(Math.PI * k)]; };
  const a = st(u), c = st(u == null ? 0 : u + .5), hand = [shoulder[0] + 4 + a[0], a[1]], hand2 = [shoulder[0] + 4 + c[0], c[1]], ankle = [-49 + c[0], 8 + c[1]], ankle2 = [-49 + a[0], 8 + a[1]];
  return { ankle, knee: joint(ankle, hip, b.shank, b.thigh, -1), hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, 1), foot: [ankle[0] + 5, ankle[1] - 7], ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, 1), toe2: [ankle2[0] + 5, ankle2[1] - 7], hand2, elbow2: joint(shoulder, hand2, b.upper, b.fore, 1), look: -22, marks: [] };
}
/* 螃蟹走 */
export function crab(b, u = null) {
  const shoulder = [0, .94 * (b.upper + b.fore)], hip = go(shoulder, b.trunk, 130), st = v => { if (u == null) return [0, 0]; v -= Math.floor(v); if (v < .5) return [-9 + 36 * v, 0]; const k = v * 2 - 1; return [9 - 18 * (1 - Math.cos(Math.PI * k)) / 2, 5 * Math.sin(Math.PI * k)]; };
  const a = st(u), c = st(u == null ? 0 : u + .5), hand = [-12 + a[0], a[1]], hand2 = [-12 + c[0], c[1]], ankle = [hip[0] + 52 + c[0], c[1]], ankle2 = [hip[0] + 52 + a[0], a[1]];
  return { ankle, knee: joint(hip, ankle, b.thigh, b.shank, 1), hip, shoulder, hand, elbow: joint(shoulder, hand, b.upper, b.fore, -1), foot: [ankle[0] + 13, ankle[1] + (c[1] ? 3 : 0)], ankle2, knee2: joint(hip, ankle2, b.thigh, b.shank, 1), toe2: [ankle2[0] + 13, ankle2[1] + (a[1] ? 3 : 0)], hand2, elbow2: joint(shoulder, hand2, b.upper, b.fore, -1), look: 26, marks: [] };
}
/* 前臂撐著的棒式，整個人往前（正的）往後移 dx 公分；手肘不動 */
export function saw(b, dx) {
  const len = b.shank + b.thigh + b.trunk, elbow = [0, 2], sx = dx, sy = 2 + Math.sqrt(b.upper ** 2 - sx * sx), up = 90 - Math.asin((sy - 7) / len) / VRAD, shoulder = [sx, sy], hip = go(shoulder, b.trunk, up + 180), knee = go(hip, b.thigh, up + 180), ankle = go(knee, b.shank, up + 180);
  return { ankle, knee, hip, shoulder, elbow, hand: [b.fore, 2], foot: [ankle[0] + 4, 0], marks: [] };
}
/* 前臂撐在球上的棒式；u：畫圈畫到哪裡 */
export function pot(b, u) {
  const R = 27, len = b.shank + b.thigh + b.trunk, ankle = [0, 7], ey = 2 * R + 2.5, at = sy => { const up = 90 - Math.asin((sy - 7) / len) / VRAD, knee = go(ankle, b.shank, up), hip = go(knee, b.thigh, up); return { knee, hip, shoulder: go(hip, b.trunk, up) }; };
  const s0 = at(ey + 1.2 + Math.sqrt(b.upper ** 2 - 1)), ex = s0.shoulder[0] + 1 + 13 * Math.sin(2 * Math.PI * u); let j = s0;   // 手肘帶著球畫圈；上臂長度不變，所以肩膀跟著高高低低
  const elbow = [ex, ey + 1.6 * Math.cos(2 * Math.PI * u)];
  for (let i = 0; i < 6; i++) j = at(elbow[1] + Math.sqrt(Math.max(1, b.upper ** 2 - (j.shoulder[0] - ex) ** 2)));
  const hand = go(elbow, b.fore, 98);
  return { ankle, ...j, elbow, hand, toes: true, balls: [[elbow[0] + 10, R, R, '#3f7fd6']], marks: [] };
}
/* 吊著的單槓：從側面看是一個圓點，上面一小段吊架 */
export function hangBar(hand) { return [[[hand[0], hand[1] + 1], [hand[0], hand[1] + 26], 3], [[hand[0] - 1.5, hand[1]], [hand[0] + 1.5, hand[1]], 9]]; }
/* 印度式伏地挺身的三個樣子：臀部翹高、胸口貼地、上身撐起來 */
export function hindu(b) {
  const A = b.upper + b.fore, leg = b.shank + b.thigh, hand = [146, 0], a0 = [0, 7], w = b.trunk + A * .99, hipP = joint(a0, hand, leg, w, 1), d = Math.atan2(hand[0] - hipP[0], -hipP[1]) / VRAD, shP = go(hipP, b.trunk, d);
  const pike = { ankle: a0, knee: [a0[0] + (hipP[0] - a0[0]) * b.shank / leg, a0[1] + (hipP[1] - a0[1]) * b.shank / leg], hip: hipP, shoulder: shP, elbow: go(shP, b.upper, d), hand, foot: [4, -1], look: 18, marks: [] };
  const shL = [hand[0] - 14, 15], hipL = go(shL, b.trunk, -94), aL = [hipL[0] - Math.sqrt(leg * leg - (hipL[1] - 7) ** 2), 7];
  const low = { ankle: aL, knee: [aL[0] + (hipL[0] - aL[0]) * b.shank / leg, aL[1] + (hipL[1] - aL[1]) * b.shank / leg], hip: hipL, shoulder: shL, elbow: joint(shL, hand, b.upper, b.fore, 1), hand, foot: [aL[0] + 4, -1] };
  const shU = [hand[0] - 8, Math.sqrt((A * .99) ** 2 - 64)], hipU = go(shU, b.trunk * .97, -146), aU = [hipU[0] - Math.sqrt(leg * leg - (hipU[1] - 6) ** 2), 6];
  const up = { ankle: aU, knee: [aU[0] + (hipU[0] - aU[0]) * b.shank / leg, aU[1] + (hipU[1] - aU[1]) * b.shank / leg], hip: hipU, shoulder: shU, elbow: go(shU, b.upper, Math.atan2(8, -shU[1]) / VRAD), hand, foot: [aU[0] - 9, 1] };
  return [pike, low, up];
}
/* 穿臂翻的幾個樣子：吊著、腿收到胸前、倒過來、翻到背後吊著 */
export function cat(b) {
  const H = 214, hand = [0, H], A = (b.upper + b.fore) * .99, mk = (sh, tr, lg, kn = lg) => { const hip = go(sh, b.trunk, tr), knee = go(hip, b.thigh, lg), ankle = go(knee, b.shank, kn); return { shoulder: sh, hip, knee, ankle, foot: go(ankle, 11, kn - 75), hand, elbow: joint(sh, hand, b.upper, b.fore, 1) }; };
  const K = [mk([0, H - A], 180, 180), mk([1, H - A], 172, 58, 176), mk([2, H - A + 2], 52, -28, 20), mk([0, H - A + 2], 8, -95, -80), mk([-13, H - A + 5], -128, -140)];   // 吊著、膝蓋收到胸前、倒過來、腿往後放、手在背後斜斜吊著
  return K.map(p => ({ ...p, bars: hangBar(hand), marks: [] }));
}
/* ---- 正面的人（fig） ---- */
/* 站著：整個人在 cx，兩腳在 xl、xr（地面上的位置） */
export function frontStand(b, cx, xl, xr, lift = [0, 0], swing = 0) {
  const hipY = b.shank + b.thigh, L = hipY - .5, far = Math.max(Math.abs(-xl - cx + 7) , Math.abs(xr - cx - 7)), y = Math.sqrt(L * L - far * far), drop = hipY - y, shY = hipY + b.trunk, s2 = b.shoulders / 2 * .9;
  const leg = (d, x, up) => { const h = [d * 7, hipY], a = [x - cx, drop + up]; return [h, [(h[0] + a[0]) / 2 + d * 1, (h[1] + a[1]) / 2], a]; };
  const arms = [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * (s2 + 5 + 4 * swing * d), shY - 29], [d * (s2 + 7 + 9 * swing * d), shY - 55]]);
  return { arms, legs: [leg(-1, -xl, lift[0]), leg(1, xr, lift[1])], at: [cx, -drop], box: [-40, -4, 66, shY + 34], hands: true };
}
/* 坐在地上的 90/90：k 從 -1（膝蓋倒向左邊）到 1（倒向右邊），0 是兩邊膝蓋朝上 */
export function sit9090(b, k) {
  const hipY = b.shank + b.thigh, shY = hipY + b.trunk, s2 = b.shoulders / 2 * .9, y0 = hipY - 9, a = Math.abs(k), m = (p, q) => [p[0] + (q[0] - p[0]) * a, p[1] + (q[1] - p[1]) * a];
  const up = d => [[d * 8, hipY - 1], [d * 19, y0 + 37], [d * 31, y0 + 1]];
  const lead = [[8, hipY - 1], [43, y0 + 4], [17, y0 - 7]], trail = [[-8, hipY - 1], [-1, y0 - 2], [-37, y0 + 4]], fl = q => q.map(p => [-p[0], p[1]]);
  const R = k >= 0 ? lead : fl(trail), Lg = k >= 0 ? trail : fl(lead), mixL = (u, t) => u.map((p, i) => m(p, t[i]));
  const arms = [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * (s2 + 7), shY - 27], [d * 5, shY - 17]]);
  return { arms, legs: [mixL(up(-1), Lg), mixL(up(1), R)], at: [0, -y0 + 3], box: [-58, -8, 58, shY - y0 + 38] };
}
/* 弓箭手伏地挺身（從上面往下看）：side -1 左、1 右、0 中間；down 往那一邊下去多少 */
export function archer(b, side, down) {
  const hipY = b.shank + b.thigh, shY = hipY + b.trunk, s2 = b.shoulders / 2 * .9, X = s2 + 40, cx = side * down * 17, hy = shY - 1;
  const arm = d => { const sh = [d * (s2 - 1), shY - 2], h = [d * X - cx, hy], l = Math.hypot(h[0] - sh[0], h[1] - sh[1]), q = Math.sqrt(Math.max(0, ((b.upper + b.fore) / 2) ** 2 - (l / 2) ** 2)) * .8 * (d === side ? down : 0); return [sh, [(sh[0] + h[0]) / 2, (sh[1] + h[1]) / 2 - q], h]; };   // 撐在上面的時候手是直的（從上面看比較短），往哪邊下去哪邊的手肘才彎
  return { arms: [arm(-1), arm(1)], at: [cx, 6], box: [-X - 12, 0, X + 12, shY + 40], back: true, top: true, mat: [-33, 1, 33, shY + 39] };
}
/* 雨刷式（從上面往下看）：k 從 -1（腿倒向左）到 1（倒向右），0 是腿舉直 */
export function wiper(b, k) {
  const hipY = b.shank + b.thigh, shY = hipY + b.trunk, s2 = b.shoulders / 2 * .9, L = hipY * .94, a = k * 78 * VRAD, c = Math.cos(a), s = Math.sin(a);
  const leg = d => { const h = [d * 6, hipY - 2], e = [h[0] + L * s + d * 2 * (1 - Math.abs(s)), h[1] - 10 - L * .3 * c - 4 * Math.abs(s)]; return [h, [(h[0] + e[0]) / 2, (h[1] + e[1]) / 2], e]; };
  const arms = [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * (s2 + 28), shY - 5], [d * (s2 + 55), shY - 9]]);
  return { arms, legs: [leg(-1), leg(1)], at: [0, 6 - (hipY - 40)], box: [-84, 0, 84, shY - hipY + 80], top: true, cut: hipY - 36, mat: [-31, 1, 31, shY - hipY + 79] };
}
/* 繞頭：u 是繞到哪裡（0 在臉前面，順著轉一圈） */
export function haloFig(b, u) {
  const hipY = b.shank + b.thigh, shY = hipY + b.trunk, s2 = b.shoulders / 2 * .9, a = 2 * Math.PI * u, h = [19 * Math.sin(a), shY - 21 + 13.5 * (1 - Math.cos(a))], behind = Math.cos(a) < -.2;   // 水平繞頭一圈：前面在胸口，繞到後面在後腦勺（被頭擋住）
  const arm = d => { const sh = [d * (s2 - 1), shY - 2], g = [h[0] + d * 4, h[1]], l = Math.hypot(g[0] - sh[0], g[1] - sh[1]), q = Math.sqrt(Math.max(0, ((b.upper + b.fore) / 2) ** 2 - (l / 2) ** 2)) * .7; return [sh, [(sh[0] + g[0]) / 2 + d * q * .9, (sh[1] + g[1]) / 2 - q * .35 + (behind ? q * .7 : 0)], g]; };   // 兩隻手都握著，手肘往外；繞到後面手肘朝上
  return { arms: [arm(-1), arm(1)], at: [0, 0], box: [-48, -4, 48, shY + 56], kettle: h, behind };
}
/* 人體旗：柱子在 x = 0，人打橫在右邊，臉朝我們 */
export function flag(b) {
  const hipY = b.shank + b.thigh, shY = hipY + b.trunk, s2 = b.shoulders / 2 * .9, py = shY + 50;
  const arms = [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * (s2 + 9), shY + 24], [d * (s2 + 16), py]]);
  return { arms, at: [py, 112], rot: 90, box: [-12, -4, py + 16, 200], bars: [[[0, 0], [0, 196], 7]] };
}

/* 過頭繞肩（從正面看）：t 從 0（棍子在身體前面、大腿的高度）到 1（繞過頭頂放到背後） */
export function passFig(b, t) {
  const hipY = b.shank + b.thigh, shY = hipY + b.trunk, s2 = b.shoulders / 2 * .9, w = 25, v = Math.sqrt(((b.upper + b.fore) * .98) ** 2 - w * w), ph = (18 + 324 * t) * VRAD, y = shY - 2 - v * Math.cos(ph), x = s2 - 1 + w;
  const arms = [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * (s2 - 1 + w * .5), (shY - 2 + y) / 2], [d * x, y]]), bar = [[[-x - 12, y], [x + 12, y], 3.4]];
  return { arms, at: [0, 0], box: [-x - 18, -4, x + 18, shY + v + 12], hands: true, ...(t > .5 ? { bars: bar } : { over: bar }) };
}
/* 傑佛遜捲體：站在墊高的地方，t 從 0（站直）到 1（整個背捲下去）；spine 是背彎的那一點 */
export function jeff(b, t) {
  const H = 24, leg = b.shank + b.thigh, ankle = [0, H], hip = [-7 * t, H + Math.sqrt(leg * leg - 49 * t * t)], knee = [hip[0] * b.shank / leg, H + (hip[1] - H) * b.shank / leg];
  const d = 138 * t, c = b.trunk * (1 - .06 * t), shoulder = go(hip, c, d), m = go(hip, c / 2, d), k = 15 * t, spine = [m[0] - Math.cos(d * VRAD) * k, m[1] + Math.sin(d * VRAD) * k];
  const a = arm(b, shoulder, 180, 180);
  return { ankle, knee, hip, shoulder, spine, ...a, bar: a.hand, look: 26 * Math.min(1, t * 3) - 14 * t, boxes: [[-17, 0, 15, H - 2]], marks: [] };
}
/* 撐在兩個把手上的 L 型撐、V 型撐：tr 上身的方向、lg 腿的方向 */
export function lsit(b, tr, lg) {
  const H = 22, shoulder = [0, H + (b.upper + b.fore) * .99], hip = go(shoulder, b.trunk, tr), knee = go(hip, b.thigh, lg), ankle = go(knee, b.shank, lg);
  return { ankle, knee, hip, shoulder, elbow: [1, shoulder[1] - b.upper], hand: [2, H], foot: go(ankle, 11, lg - 8), boxes: [[-2, 0, 6, H - 2], [-8, 0, 12, 3]], marks: [] };
}

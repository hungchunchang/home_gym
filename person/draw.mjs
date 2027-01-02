// 家裡的人物：同一個人，畫在房間裡、休息畫面、也畫在示範動作裡。只算，回傳 SVG 的字（數字和固定的顏色），不碰網頁。
// 改了要跑 node person/embed.mjs，寫進 運動筆記.html 的 const PERSON。
export const WHO = {
  f: { skin: '#eeb08b', skin2: '#d08e69', hair: '#3b2418', shirt: '#d9533a', shirt2: '#ab3b27', shorts: '#2b2140', shorts2: '#1d1630', shoe: '#ffffff', sole: '#e0a63f', k: .92, sh: .9 },
  m: { skin: '#e0a07a', skin2: '#c07f5b', hair: '#241a17', shirt: '#1f8a70', shirt2: '#156552', shorts: '#24305e', shorts2: '#182147', shoe: '#ffffff', sole: '#e0a63f', k: 1.06, sh: 1.08 },
};
const f = n => (Math.round(n * 100) / 100), P = q => `${f(q[0])} ${f(q[1])}`;
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]], len = v => Math.hypot(v[0], v[1]) || 1, unit = v => { const l = len(v); return [v[0] / l, v[1] / l]; };
const at = (o, u, a, n, b) => [o[0] + u[0] * a + n[0] * b, o[1] + u[1] * a + n[1] * b], mid = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const path = (d, fill, x = '') => `<path d="${d}" fill="${fill}"${x}></path>`;
const circ = (c, r, fill, x = '') => `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${f(r)}" fill="${fill}"${x}></circle>`;
/* 一段手腳：兩頭圓、粗細不同；bulge 讓肚子（小腿肚、大腿）鼓一點 */
function limb(a, b, w1, w2, bulge = 0) {
  const u = unit(sub(b, a)), n = [-u[1], u[0]], r1 = w1 / 2, r2 = w2 / 2, L = len(sub(b, a));
  const p = (s, t, r) => at(a, u, t, n, s * r), c = (s, t, r) => P(p(s, t, r));
  const m = (r1 + r2) / 2;
  return `M${c(1, 0, r1)}C${c(1, L * .3, r1 + bulge)} ${c(1, L * .6, m + bulge * .4)} ${c(1, L, r2)}A${f(r2)} ${f(r2)} 0 0 0 ${c(-1, L, r2)}C${c(-1, L * .6, m)} ${c(-1, L * .3, r1)} ${c(-1, 0, r1)}A${f(r1)} ${f(r1)} 0 0 0 ${c(1, 0, r1)}Z`;
}
/* 鞋：腳跟、腳尖、鞋底一條 */
function shoe(ankle, toe, w, dim, F) {
  const u = unit(sub(toe, ankle)), n0 = [-u[1], u[0]], n = n0[1] >= -.2 || Math.abs(u[1]) > .9 ? n0 : [u[1], -u[0]];
  const L = Math.max(len(sub(toe, ankle)), F * .72) + 3, h = 5.2, q = (a, b) => P(at(ankle, u, a, n, b));
  return path(`M${q(-7, -2)}L${q(-7, 2)}C${q(-7, h + 3)} ${q(5, h + 3.4)} ${q(6.5, h)}C${q(9, 3.6)} ${q(L - 2, 3.6)} ${q(L, -.4)}L${q(L, -2)}Z`, dim ? '#d6cfc4' : w.shoe) + path(`M${q(-7.4, -1.6)}L${q(L + .4, -1.6)}L${q(L, -3.4)}L${q(-7, -3.4)}Z`, dim ? '#b98a3a' : w.sole);
}
/* 肌肉：m = { leg, chest, back, arm }，0（剛開始）到 1（最壯）；女生長得少一點。沒給就是原本的樣子 */
/* 商店買的衣服：整個網頁的人物（首頁、休息、示範）都穿同一套。setLook({ shirt, shirt2, shorts, shorts2, shoe }) */
let LOOK = {};
export const setLook = o => { LOOK = o || {}; };
const grow = (m, who) => { const F = who === 'f' ? { leg: 1, chest: .5, back: .75, arm: .62 } : { leg: 1.1, chest: 1.1, back: 1.1, arm: 1.05 }, v = k => Math.pow((m && m[k]) || 0, 1.15) * F[k]; return { leg: v('leg'), chest: v('chest'), back: v('back'), arm: v('arm') }; };
/* 一整條手或腳：中線的點和兩側的寬度，外輪廓一筆畫完，關節不會有折角 */
function tube(pts) {
  const n = pts.map((q, i) => { const u = unit(sub((pts[i + 1] || q).c, (pts[i - 1] || q).c)); return [-u[1], u[0]]; });
  const L = pts.map((q, i) => [q.c[0] + n[i][0] * q.a, q.c[1] + n[i][1] * q.a]), R = pts.map((q, i) => [q.c[0] - n[i][0] * q.b, q.c[1] - n[i][1] * q.b]).reverse();
  const run = v => v.slice(1).map((q, i) => { const p0 = v[i - 1] || v[i], p1 = v[i], p3 = v[i + 2] || q; return `C${P([p1[0] + (q[0] - p0[0]) / 6, p1[1] + (q[1] - p0[1]) / 6])} ${P([q[0] - (p3[0] - p1[0]) / 6, q[1] - (p3[1] - p1[1]) / 6])} ${P(q)}`; }).join('');
  const e = pts[pts.length - 1], r1 = (e.a + e.b) / 2, r0 = (pts[0].a + pts[0].b) / 2;
  return `M${P(L[0])}${run(L)}A${f(r1)} ${f(r1)} 0 0 0 ${P(R[0])}${run(R)}A${f(r0)} ${f(r0)} 0 0 0 ${P(L[0])}Z`;
}
const line = (d, c, o, w = 1.3) => o > .02 ? `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" opacity="${f(Math.min(1, o))}"></path>` : '';
const fist = (c, r, fill, x = '') => circ(c, r, fill, x);
const bunOf = (who, w) => (w.do || (who === 'f' ? 'bun' : 'short')) === 'bun';   // 髮型：包頭或短髮；沒選就照人物原本的（女包頭、男短髮）
/* 頭（側面）：u 往頭頂、fr 往臉的方向 */
function head(c, u, fr, who, w, R = 10.2) {
  const band = () => w.band ? `<path d="M${q(4.6, 8.7)}C${q(5, 3)} ${q(3.4, -5)} ${q(1.4, -10)}" fill="none" stroke="${w.band}" stroke-width="${f(R * .3)}"></path>` : '';
  const q = (a, b) => P(at(c, u, a * R / 10, fr, b * R / 10)), r = v => f(v * R / 10);
  let s = '';
  if (bunOf(who, w)) s += circ(at(c, u, (fr[1] > .5 ? 13 : 9.4) * R / 10, fr, (fr[1] > .5 ? -1 : -9.6) * R / 10), R * .5, w.hair);
  s += path(`M${q(9.6, 0)}C${q(9.6, 6)} ${q(6, 8.6)} ${q(2.6, 8.8)}C${q(1.4, 9)} ${q(-.6, 10.8)} ${q(-1.6, 10.6)}C${q(-2.6, 10.4)} ${q(-2.6, 9)} ${q(-3.6, 8.8)}C${q(-6, 8.6)} ${q(-8.6, 8.2)} ${q(-9.4, 5.2)}C${q(-10, 2)} ${q(-9, -4)} ${q(-6, -7.6)}C${q(-2, -11)} ${q(9.6, -10)} ${q(9.6, 0)}Z`, w.skin);
  s += bunOf(who, w)
    ? path(`M${q(3.6, 8.6)}C${q(12, 8)} ${q(13.4, -3)} ${q(9, -8)}C${q(5, -12)} ${q(-4, -11.4)} ${q(-6.4, -7)}C${q(-3, -7)} ${q(-1, -5)} ${q(0, -2.6)}C${q(4, -2.4)} ${q(5.6, 3)} ${q(3.6, 8.6)}Z`, w.hair)
    : path(`M${q(4.8, 9.2)}C${q(11, 10.4)} ${q(13.6, 1)} ${q(11, -5)}C${q(8, -11.6)} ${q(-1, -12)} ${q(-4.4, -8.6)}C${q(-3, -6)} ${q(-1, -4.6)} ${q(-.6, -2.4)}L${q(2.6, -1.6)}C${q(3, 1)} ${q(4, 3)} ${q(6, 4)}C${q(6.4, 6)} ${q(5.6, 8)} ${q(4.8, 9.2)}Z`, w.hair);
  s += circ(at(c, u, -1.4 * R / 10, fr, -3 * R / 10), R * .2, w.skin2) + circ(at(c, u, .3 * R / 10, fr, 5.6 * R / 10), R * .1, '#2a1b16');
  s += `<path d="M${q(-5, 5.2)}Q${q(-6, 6.6)} ${q(-5.2, 7.8)}" stroke="#8a4a34" stroke-width="${r(.9)}" fill="none" stroke-linecap="round"></path>`;
  return s + band();
}
function headFront(c, who, w, R = 10.2, flip = 1, face = 0) {   // face：臉轉向旁邊（-1 左、1 右）
  const q = (a, b) => `${f(c[0] + b * R / 10)} ${f(c[1] + a * flip * R / 10)}`; let s = '';
  if (bunOf(who, w)) s += circ([c[0], c[1] + 11.5 * flip * R / 10], R * .46, w.hair) + path(`M${q(4, -10.4)}C${q(14, -9)} ${q(14, 9)} ${q(4, 10.4)}L${q(-3, 9.6)}L${q(-3, -9.6)}Z`, w.hair);
  s += circ([c[0] - R * .92, c[1] - 1 * flip], R * .18, w.skin2) + circ([c[0] + R * .92, c[1] - 1 * flip], R * .18, w.skin2);
  s += path(`M${q(8, 0)}C${q(8, 12)} ${q(-10.6, 10)} ${q(-10.6, 0)}C${q(-10.6, -10)} ${q(8, -12)} ${q(8, 0)}Z`, w.skin);
  s += bunOf(who, w) ? path(`M${q(1, -9.2)}C${q(12, -11)} ${q(13, 11)} ${q(1, 9.2)}C${q(5, 6)} ${q(6, 0)} ${q(7, -3)}C${q(5, -6)} ${q(4, -8)} ${q(1, -9.2)}Z`, w.hair) : path(`M${q(1.6, -9.6)}C${q(14.6, -12)} ${q(14.6, 12)} ${q(1.6, 9.6)}C${q(4, 8)} ${q(5, 6)} ${q(5, 4)}C${q(6.4, 0)} ${q(5, -4)} ${q(5.4, -7)}C${q(4, -8)} ${q(3, -9)} ${q(1.6, -9.6)}Z`, w.hair);
  s += circ([c[0] + R * (.42 * face - .36), c[1] - .6 * flip], R * .1, '#2a1b16') + circ([c[0] + R * (.42 * face + .36), c[1] - .6 * flip], R * .1, '#2a1b16') + `<path d="M${q(-5.4, 4 * face - 2)}Q${q(-7, 4 * face)} ${q(-5.4, 4 * face + 2)}" stroke="#8a4a34" stroke-width="${f(R * .09)}" fill="none" stroke-linecap="round"></path>`;
  return s + (w.band ? `<path d="M${q(3.6, -9.9)}Q${q(6.4, 0)} ${q(3.6, 9.9)}" fill="none" stroke="${w.band}" stroke-width="${f(R * .3)}"></path>` : '');
}
/* 側面的人。look：頭另外轉幾度（正的往臉的方向低頭） */
/* 兩段手從 a 到 b，手肘彎向 s 那一邊 */
export function bend(a, b, l1, l2, s = 1) { const d = Math.min(len(sub(b, a)), l1 + l2 - .01), u = unit(sub(b, a)), m = (l1 * l1 - l2 * l2 + d * d) / (2 * d), q = Math.sqrt(Math.max(0, l1 * l1 - m * m)); return at(a, u, m, [-u[1], u[0]], q * s); }
/* 標準裡沒有寫手在哪的動作：扛槓就握著槓，其他的手自然放 */
function withArms(p, body) {
  if (p.elbow || p.free) return p;
  const S = p.shoulder, H = p.hip, u = unit(sub(S, H)), fr = [u[1], -u[0]], b = p.bar;
  if (b && len(sub(b, S)) < 14) { const hand = at(b, u, 1, fr, 3); return { ...p, hand, elbow: at(S, u, -19, fr, -3.5) }; }
  const hand = b ? [b[0] - 3, b[1] + 1] : Math.abs(u[1]) < .5 ? at(S, u, -52, fr, 4) : at(H, u, 9, fr, 12);
  return { ...p, hand, elbow: bend(S, hand, body.upper, body.fore, b || Math.abs(u[1]) < .5 ? 1 : -1) };
}
export function side(p, body, who = 'f', { halo = '', look = 0, tilt = null, m = null, wear = null } = {}) {
  p = withArms(p, body); if (p.look != null) look = p.look;   // 姿勢自己寫的：頭另外轉幾度（look）、頭往上往前移幾公分（head，收下巴）
  const hs = p.head || [0, 0];
  const w = { ...WHO[who], ...LOOK, ...wear }, k = w.k, g = grow(m, who), kl = k * (1 + .3 * g.leg), ka = k * (1 + .46 * g.arm), Q = c => ` stroke="${c}" stroke-width="1.1" stroke-linejoin="round"`, SK = Q(w.skin2), ST = Q(w.shirt2), SO = Q(w.shorts2);
  const { ankle: A, knee: K, hip: Hp, shoulder: Sh } = p, F = body.foot, SP = p.spine, u = unit(sub(Sh, SP || Hp)), fr = [u[1], -u[0]];   // spine：背彎的時候中間那一點（二次曲線的控制點），頭跟著肩膀那一端的方向
  const toe = p.toes ? [A[0] + (p.toes === true ? 1 : 1) * 4, -1] : p.foot || [A[0] + F * .72, A[1]];
  const leg = (h, kn, an, t, dim) => path(limb(kn, mid(kn, an, .93), 11 * kl, 7 * k, 1 + 1.6 * g.leg), dim ? w.skin2 : w.skin, SK) + (p.toes && !dim ? toeShoe(an) : dim && p.toes ? toeShoe(an, 1) : shoe(an, t, w, dim, F)) + path(limb(h, kn, 16.5 * kl, 11.4 * kl, .6 + g.leg), dim ? w.skin2 : w.skin, SK) + path(limb(h, mid(h, kn, .58), 17.6 * kl, 15.4 * kl, .4 + g.leg), dim ? w.shorts2 : w.shorts, SO);
  const toeShoe = (an, dim) => { const d = unit(sub(an, K)), t = [an[0] + 3.5, 0], n = unit(sub([an[0], an[1]], t)); return path(limb(at(an, [0, 1], 1, [1, 0], -1), [an[0] + 4, -.4], 8, 5.4), dim ? '#d6cfc4' : w.shoe) + path(limb([an[0] + 1.6, -2.4], [an[0] + 6.6, -2.4], 2, 2), w.sole); };
  const armOf = (e, h, dim) => path(limb(e, h, 7 * ka, 5 * k * (1 + .2 * g.arm), .3 + g.arm), dim ? w.skin2 : w.skin, SK) + path(limb(Sh, e, 8.6 * ka, 7 * ka, .3 + 1.6 * g.arm), dim ? w.skin2 : w.skin, SK) + (w.tank ? '' : path(limb(Sh, mid(Sh, e, .56), 10 * ka, 9.2 * ka), dim ? w.shirt2 : w.shirt, ST)) + fist(h, 3.7 * k, dim ? w.skin2 : w.skin);
  let far = '', near = '', arm = '';
  if (p.knee2) far += leg(Hp, p.knee2, p.ankle2, p.toe2, 1);
  if (p.elbow2) far += armOf(p.elbow2, p.hand2, 1); else if (p.elbow && !p.free) { const o = [2.2, 1.2]; far += `<g transform="translate(${o})">${armOf(p.elbow, p.hand, 1)}</g>`; }
  /* 上身：胸、背、腰。t 從臀往肩膀 */
  const L = len(sub(Sh, Hp)), q = !SP ? (a, b) => P(at(Hp, u, a, fr, b)) : (a, b) => { const t = a / L, c = Math.max(0, Math.min(1, t)), o = [0, 1].map(i => (1 - c) * (1 - c) * Hp[i] + 2 * c * (1 - c) * SP[i] + c * c * Sh[i]), g = unit([0, 1].map(i => 2 * (1 - c) * (SP[i] - Hp[i]) + 2 * c * (Sh[i] - SP[i]))); return P(at(o, g, (t - c) * L, [g[1], -g[0]], b)); }, W = (who === 'f' ? .92 : 1.08) * (1 + .2 * g.back), ch = (who === 'f' ? 10.6 : 10.8) * (1 + .26 * g.chest);
  const torso = path(`M${q(-3, -8.4 * W)}C${q(L * .25, -8 * W)} ${q(L * .5, -9.4 * W)} ${q(L * .82, -8.6 * W)}C${q(L + 3.4, -7 * W)} ${q(L + 5.6, -2)} ${q(L + 4.6, 2)}C${q(L + 3.6, 5)} ${q(L * .9, ch * .8)} ${q(L * .74, ch * .92)}C${q(L * .56, ch * (1 - .2 * (p.suck || 0)))} ${q(L * .42, 7.2 * W * (1 - .95 * (p.suck || 0)))} ${q(L * .2, 7.4 * W * (1 - .7 * (p.suck || 0)))}C${q(L * .08, 7.8 * W)} ${q(-1, 8.4 * W)} ${q(-4, 7.6 * W)}Z`, w.shirt, ST);
  const pr = Math.abs(u[1]) < .7 ? 7 : 0, a = (tilt ?? look) * Math.PI / 180, hu = unit([u[0] * Math.cos(a) + fr[0] * Math.sin(a), u[1] * Math.cos(a) + fr[1] * Math.sin(a)]), hf = [hu[1], -hu[0]];
  const lie = Math.max(0, fr[1]), nb = at(Sh, u, 1, fr, .4), hc = at(nb, hu, 16.5 - lie * 1.5 + hs[0], hf, 1.8 + lie * 3.4 + hs[1]), neck = path(limb(nb, at(nb, hu, 9, hf, .4 + hs[1] * .6), 8.4 * k, 7.6 * k), w.skin2);
  near = leg(Hp, K, A, toe);
  if (p.elbow) arm = armOf(p.elbow, p.hand);
  return { far, near, torso, neck, head: head(hc, hu, hf, who, w), arm, hc, p, all: far + near + neck + torso + head(hc, hu, hf, who, w) + arm };
}
/* 正面站著的人：給臀高、肩高、腳張開、手的關節 */
export function front(b, who = 'f', { arms, legs, m = null, wear = null, over = false, back = false, hands = false, cut = 0, lean = null, nod = 0, duck = 0, dim = null, up = [], face = 0, hk = 1 } = {}) {   // lean：{ tilt 上半身往右側彎幾度, x 整個上半身往右移 }（手的關節要自己給彎完的位置）；nod 頭往右歪幾度；over：'head' 手臂畫在頭上面   // over：手在身體前面（夾胸、合掌），手臂畫在衣服上面   // 給了 arms：手不是放下來的，手掌畫成拳頭
  const w = { ...WHO[who], ...LOOK, ...wear }, k = w.k, g = grow(m, who), kl = k * (1 + .3 * g.leg), ka = k * (1 + .5 * g.arm), hipY = b.shank + b.thigh, shY = hipY + b.trunk, s0 = b.shoulders / 2 * w.sh, s2 = s0 * (1 + .1 * g.back + .08 * g.chest); let s = '';
  const free = !!arms && !hands;   // hands：給了 arms 還是畫成放下來的手掌
  legs = legs || [-1, 1].map(d => [[d * (7 + 1.8 * g.leg), hipY], [d * (8 + 2.2 * g.leg), b.shank], [d * (8.6 + 1.6 * g.leg), 0]]);
  arms = arms || [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * (s2 + 6 + 3 * g.arm + 2 * g.back), shY - 30], [d * (s2 + 8 + 4 * g.arm + 2 * g.back), shY - 57]]);
  const W = q => lean ? `<g transform="translate(${f(lean.x || 0)} 0) rotate(${f(-(lean.tilt || 0))} 0 ${f(hipY)})${lean.sx ? ` scale(${f(lean.sx)} 1)` : ''}">${q}</g>` : q, W0 = q => lean && lean.sx ? `<g transform="translate(${f(lean.x || 0)} 0) rotate(${f(-(lean.tilt || 0))} 0 ${f(hipY)})">${q}</g>` : W(q), sideOf = (v, i) => lean ? (i ? 1 : -1) : Math.sign(v);   // 上半身側彎
  let topLegs = '';   // up：哪幾條腿畫在身體前面（躺著把膝蓋抬到肚子上）
  for (const [h, kn, an] of legs) { const li = legs.findIndex(l => l[0] === h), d = sideOf(h[0], li), s0 = s;
    const io = (o, n) => d > 0 ? { a: o, b: n } : { a: n, b: o };
    s += path(tube([{ c: up.includes(li) ? h : [h[0], h[1] - 8], ...io(8 * kl, 8 * kl) }, { c: mid(h, kn, .45), ...io(8.3 * k + 3.4 * g.leg, 7.6 * k + 1.2 * g.leg) }, { c: mid(h, kn, .8), ...io(6.7 * k + 1.7 * g.leg, 6.6 * k + 1.9 * g.leg) }, { c: kn, ...io(5.5 * k + .5 * g.leg, 5.4 * k + .5 * g.leg) }, { c: mid(kn, an, .3), ...io(5.7 * k + 2.9 * g.leg, 5.3 * k + 2.2 * g.leg) }, { c: mid(kn, an, .65), ...io(4.5 * k + .8 * g.leg, 4.3 * k + .6 * g.leg) }, { c: [an[0], an[1] + 4], a: 3.5 * k, b: 3.5 * k }]), w.skin) + path(`M${f(an[0] - 6 + d)} ${f(an[1] - 2)}C${f(an[0] - 6.6 + d)} ${f(an[1] + 3)} ${f(an[0] - 4.8)} ${f(an[1] + 7)} ${f(an[0])} ${f(an[1] + 7)}C${f(an[0] + 4.8)} ${f(an[1] + 7)} ${f(an[0] + 6.6 + d)} ${f(an[1] + 3)} ${f(an[0] + 6 + d)} ${f(an[1] - 2)}Z`, w.shoe) + path(`M${f(an[0] - 6.3 + d)} ${f(an[1] - 1.8)}h12.6v-1.4q0 -1 -1 -1h-10.6q-1 0 -1 1z`, w.sole) + path(limb([h[0], h[1] - 7 * g.leg], mid(h, kn, .46), 17.6 * kl, 17 * k + 4.6 * g.leg), w.shorts);   if (up.includes(li)) { topLegs += s.slice(s0.length); s = s0; }
  }
  const ws = (who === 'f' ? .72 : .84) * s0 / s2, lat = .9 + .1 * g.back, ch = 1.6 * g.chest;
  let low = s; s = '';
  s += path(limb([0, shY - 1], [0, shY + 9], 9.4 * k * (1 + .16 * g.back), 8.2 * k), w.skin2);
  if (g.back) s += path(`M${f(-s2 + 4)} ${f(shY + 1.6)}Q${f(-6)} ${f(shY + 3.4 + 3 * g.back)} ${f(-4.4)} ${f(shY + 6.6)}L4.4 ${f(shY + 6.6)}Q6 ${f(shY + 3.4 + 3 * g.back)} ${f(s2 - 4)} ${f(shY + 1.6)}Z`, w.skin2);
  s = low + W(s);
  const armS = ([sh, e, h], i) => { const d = sideOf(sh[0], i), sk = dim === i ? w.skin2 : w.skin, U = [sh[0] - e[0], sh[1] - e[1]], V = [h[0] - e[0], h[1] - e[1]], fold = (U[0] * V[0] + U[1] * V[1]) / (Math.hypot(...U) * Math.hypot(...V) || 1) > .8,   // dim：哪一隻手畫深一點（兩手疊在一起）；fold：手肘折很緊，分兩段畫才不會裂開
      up = mid(sh, e, .3), be = mid(sh, e, .62);
    const io = (o, n) => d > 0 ? { a: o, b: n } : { a: n, b: o }, S = [sh[0] - d * 1.4, sh[1] - 2.6];
    return (fold ? path(limb(S, e, 10.4 * k, 7.6 * k), sk) + circ(e, 3.8 * k, sk) + path(limb(e, h, 7.4 * k, 5.4 * k), sk) : path(tube([{ c: S, ...io(5.3 * k + 1.6 * g.arm, 5 * k) }, { c: mid(S, e, .24), ...io(5.4 * k + 3 * g.arm, 4.8 * k + 1.2 * g.arm) }, { c: mid(S, e, .6), ...io(4.4 * k + 2.2 * g.arm, 4.3 * k + 2.5 * g.arm) }, { c: e, ...io(3.7 * k + .8 * g.arm, 3.7 * k + .8 * g.arm) }, { c: mid(e, h, .28), ...io(3.8 * k + 1.9 * g.arm, 3.7 * k + 1.3 * g.arm) }, { c: mid(e, h, .7), ...io(3 * k + .6 * g.arm, 3 * k + .5 * g.arm) }, { c: h, a: 2.6 * k, b: 2.6 * k }]), sk))
      + (w.tank ? '' : path(limb([sh[0] - d * 2, sh[1] - 1.6], mid(sh, e, .52), 12 * ka, 11 * ka), w.shirt)) + (free ? circ(h, 4.2 * k, sk) : path(limb([h[0], h[1] + .6], [h[0] - d * .4, h[1] - 5.2], 7.4 * k, 6 * k), w.skin) + path(limb([h[0] - d * 2.8, h[1] + 1], [h[0] - d * 4.8, h[1] - 4], 3.2 * k, 2.8 * k), w.skin))
      + (w.tank && !free ? line(`M${f(sh[0] + d * 5 * ka)} ${f(sh[1] - 11)}Q${f(sh[0] + d * 1.5)} ${f(sh[1] - 15.5)} ${f(sh[0] - d * 1.6)} ${f(sh[1] - 11.5)}`, w.skin2, (g.arm - .2) * (who === 'f' ? .9 : 1.2)) : ''); };
  if (!over) arms.forEach((a, i) => { s += armS(a, i); });
  low = s; s = '';
  const sq = b.trunk < 38 ? Math.max(.3, b.trunk / 48) : 1;   // 上身很短（趴著、朝著我們）的時候，衣服的腰身也照比例縮
  const nk = w.tank ? s2 * .62 : s2 - 3, top = w.tank ? shY + 3.2 : shY + 2.4, pit = w.tank ? s2 * .86 : s2;
  s += w.tank ? path(`M${f(-s2 + 2.4)} ${f(shY + 1.6)}Q0 ${f(shY + 6)} ${f(s2 - 2.4)} ${f(shY + 1.6)}L${f(s2 * .9)} ${f(shY - 16 * sq)}L${f(-s2 * .9)} ${f(shY - 16 * sq)}Z`, w.skin) : '';
  const neckline = w.tank ? `C${f(-nk + 3)} ${f(shY - 8)} ${f(-4)} ${f(shY - 9)} 0 ${f(shY - 9)}C4 ${f(shY - 9)} ${f(nk - 3)} ${f(shY - 8)} ${f(nk - 1)} ${f(top)}L${f(nk + 2)} ${f(top - .4)}C${f(nk + 2)} ${f(shY - 8)} ${f(pit - 1)} ${f(shY - 11)} ${f(s2 * lat + ch)} ${f(shY - 14 * sq)}` : `C${f(-6)} ${f(shY + 5)} ${f(-5)} ${f(shY + 1)} 0 ${f(shY + 1)}C5 ${f(shY + 1)} 6 ${f(shY + 5)} ${f(s2 - 3)} ${f(shY + 2.4)}C${f(s2)} ${f(shY - 5)} ${f(s2 * lat + ch)} ${f(shY - 9)} ${f(s2 * lat + ch)} ${f(shY - 14 * sq)}`;
  s += path(`M${f(w.tank ? -nk + 1 : -s2 + 3)} ${f(top)}${neckline}C${f(s2 * lat)} ${f(shY - 21 * sq)} ${f(s2 * ws + 1)} ${f(shY - 25 * sq)} ${f(s2 * ws)} ${f(shY - 31 * sq)}C${f(s2 * ws)} ${f(hipY + 8)} ${f(14.6 * k + 1.8 * g.leg)} ${f(hipY + 4)} ${f(15.2 * k + 2 * g.leg)} ${f(hipY - 3)}L${f(-15.2 * k - 2 * g.leg)} ${f(hipY - 3)}C${f(-14.6 * k - 1.8 * g.leg)} ${f(hipY + 4)} ${f(-s2 * ws)} ${f(hipY + 8)} ${f(-s2 * ws)} ${f(shY - 31 * sq)}C${f(-s2 * ws - 1)} ${f(shY - 25 * sq)} ${f(-s2 * lat)} ${f(shY - 21 * sq)} ${f(-s2 * lat - ch)} ${f(shY - 14 * sq)}${w.tank ? `C${f(-pit + 1)} ${f(shY - 11)} ${f(-nk - 2)} ${f(shY - 8)} ${f(-nk - 2)} ${f(top - .4)}Z` : `C${f(-s2 * lat - ch)} ${f(shY - 9)} ${f(-s2)} ${f(shY - 5)} ${f(-s2 + 3)} ${f(shY + 2.4)}Z`}`, w.shirt);
  s += line(`M${f(-s2 * .74)} ${f(shY - 17)}Q${f(-s2 * .4)} ${f(shY - 23.5)} -1.6 ${f(shY - 19)}M${f(s2 * .74)} ${f(shY - 17)}Q${f(s2 * .4)} ${f(shY - 23.5)} 1.6 ${f(shY - 19)}`, w.shirt2, who === 'f' ? 0 : (g.chest - .1) * 1.1, 1.5);
  s = low + W(s) + topLegs;
  const armsOver = over ? arms.map(armS).join('') : '', headS = q => W0((hk !== 1 ? `<g transform="translate(0 ${f((shY + 4) * (1 - hk))}) scale(${f(hk)})">` : duck ? `<g transform="translate(0 ${f(-duck)})">` : '<g>') + (nod ? `<g transform="rotate(${f(-nod)} 0 ${f(shY + 5)})">${q}</g>` : q) + '</g>');   // duck：頭往下低幾公分（彎腰朝著我們）；lean.sx 上半身轉向旁邊、看起來變窄
  if (over && over !== 'head') s += armsOver;
  return s + headS(headFront([0, shY + 17], who, w, 10.2, 1, face) + (back ? circ([0, shY + 17.6], 10.9, w.hair) + (bunOf(who, w) ? circ([0, shY + 29], 4.8, w.hair) : '') : '')) + (over === 'head' ? armsOver : '');   // back：趴著從上面看，看到的是後腦勺
}

/* ---------- 一個動作的樣子 ----------
   figure(id, p, b, who, { m, hold })：p 是 STD.POSES[id](b)。回傳 { s：SVG（公分、往上是正的）, box：左下右上, j：畫出來的關節在哪裡（另一隻手腳的名字後面加 2），top：從上面往下看（沒有地面）} */
const INK = '#33241c', WOOD = '#a5653a', ln = (a, b, w, c, cap = 'round') => `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="${c}" stroke-width="${f(w)}" stroke-linecap="${cap}"></line>`;
const rect = (x, y, w, h, r, c) => `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}" rx="${r}" fill="${c}"></rect>`;
const plate = (c, r) => circ(c, r, '#4b4468') + `<circle cx="${f(c[0])}" cy="${f(c[1])}" r="${f(r * .72)}" fill="none" stroke="#6d6690" stroke-width="1.6"></circle>` + circ(c, 2.6, '#ffd98a');
const kettle = (c, turn = 0) => `<g transform="translate(${P(c)}) rotate(${turn})"><path d="M-5 -4C-6 4 6 4 5 -4" fill="none" stroke="${INK}" stroke-width="3"></path><circle cx="0" cy="-12" r="9.5" fill="${INK}"></circle></g>`;
const dumb = c => rect(c[0] - 10, c[1] - 2, 20, 4, 1, INK) + rect(c[0] - 15, c[1] - 7.5, 8, 15, 2.6, INK) + rect(c[0] + 7, c[1] - 7.5, 8, 15, 2.6, INK);
const dumbUp = (c, k = 1) => rect(c[0] - 3 * k, c[1] - 10 * k, 6 * k, 20 * k, 2, INK) + rect(c[0] - 8.5 * k, c[1] + 6 * k, 17 * k, 9 * k, 3, INK) + rect(c[0] - 8.5 * k, c[1] - 15 * k, 17 * k, 9 * k, 3, INK);
const TANK = { tank: 1 };
const HOLD = { squat: 'p', 'front-squat': 'p', 'good-morning': 'p', 'hip-thrust': 'P', 'overhead-press': 'p', 'kettlebell-swing': 'k', 'kettlebell-snatch': 'k', 'farmer-walk': 'd', 'dumbbell-row': 'd', 'biceps-curl': 'd', 'triceps-extension': 'd', 'floor-press': 'p', 'bench-press': 'p', 'close-grip-bench': 'p', 'incline-dumbbell-press': 'd', 'standing-dumbbell-press': 'd', 'one-arm-press': 'd', 'overhead-carry': 'd', 'jefferson-curl': 'd' };
function things(p) {
  let s = '';
  if (p.mat) s += rect(p.mat[0], p.mat[1], p.mat[2] - p.mat[0], p.mat[3] - p.mat[1], 6, '#a9c9bd');   // 從上面往下看的動作：人底下的地墊（看得出是躺著、趴著）
  for (const q of p.boxes || []) {
    if (p.wall && p.hip) {   // 靠牆的動作（wall: true）：牆畫成一整面到圖的邊（不然像一根柱子）
      const left = q[2] <= p.hip[0]; s += rect(left ? q[2] - 3000 : q[0], 0, 3000, 3000, 0, '#d8a776') + ln([left ? q[2] : q[0], 0], [left ? q[2] : q[0], 3000], 1.6, WOOD);
    } else s += rect(q[0], q[1], q[2] - q[0], q[3] - q[1], 2.5, WOOD);
  }
  if (p.bench) s += rect(p.bench[0], -3.4, p.bench[1] - p.bench[0], p.bench[2] + 3.4, 2.5, WOOD);
  for (const [a, b] of p.bands || []) s += ln(a, b, 2.6, '#2f62cf');   // 彈力帶（藍色）
  for (const [a, b] of p.ropes || []) { s += ln(a, b, 1.6, INK); const o = Math.max(Math.abs(a[0]), a[1]) > Math.max(Math.abs(b[0]), b[1]) ? a : b; if (o[1] > 60) s += circ(o, 5, '#7a4324'); }
  if (!p.free) for (const l of p.limbs || []) for (let i = 1; i < l.pts.length; i++) s += ln(l.pts[i - 1], l.pts[i], Math.max(l.w, 4), WOOD);
  for (const [a, b, w = 5, c = INK, cap] of p.bars || []) s += ln(a, b, w, c, cap);   // 單槓、柱子
  for (const [x, y, r, c = '#c8553d'] of p.balls || []) s += circ([x, y], r, c) + `<path d="M${f(x - r * .8)} ${f(y + r * .25)}Q${f(x)} ${f(y + r * .62)} ${f(x + r * .8)} ${f(y + r * .25)}" fill="none" stroke="#fff" stroke-opacity=".45" stroke-width="${f(Math.max(1.2, r * .09))}"></path>`;   // 藥球、抗力球
  for (const [x, r, c] of p.domes || []) s += path(`M${f(x - r)} 2A${f(r)} ${f(r)} 0 0 0 ${f(x + r)} 2Z`, c) + rect(x - r - 2, 0, 2 * r + 4, 4, 2, '#3d4a5c');   // 半圓平衡球
  return p.plate ? s + plate(p.plate, 22.5) : s;
}
const boxOf = (q, pad = 10) => { q = q.filter(Boolean); return [Math.min(...q.map(a => a[0])) - pad, Math.min(-4, ...q.map(a => a[1])), Math.max(...q.map(a => a[0])) + pad, Math.max(...q.map(a => a[1])) + 5]; };
/* 正面的手腳變成關節的名字（右邊是主要的，左邊加 2）；mv：畫的時候整個人移到哪裡 */
/* 一起做的夥伴：換一個人、換一套衣服。palSide 側面（p 是姿勢、flip 面朝左的鏡子軸）；palFront 正面或從上面看 */
const PAL = { tank: 1, shirt: '#3f8079', shirt2: '#33675f', shorts: '#5b4a3f', shorts2: '#46382f' }, other = who => who === 'f' ? 'm' : 'f';
const palSide = (q, b, who) => { const r = side(q.p, b, other(who), { wear: PAL }); return q.flip == null ? r.all : `<g transform="translate(${f(q.flip)} 0) scale(-1 1)">${r.all}</g>`; };
const palBox = (q, x = v => q.flip == null ? v : q.flip - v) => q ? [q.p.ankle, q.p.knee, q.p.hip, q.p.hand, q.p.elbow, [q.p.ankle[0] + 26, 0], [q.p.ankle[0] - 16, 0], [q.p.shoulder[0] - 14, q.p.shoulder[1]], [q.p.shoulder[0] + 24, q.p.shoulder[1] + 32]].filter(Boolean).map(a => [x(a[0]), a[1]]) : [];
const palFront = (q, b, who) => `<g transform="translate(${f(q.at[0])} ${f(q.at[1])}) rotate(${f(q.rot || 0)})">${front({ ...b, trunk: q.bt || b.trunk }, other(who), { wear: PAL, arms: q.arms, legs: q.legs, over: q.over !== false, back: !!q.back, lean: q.lean, face: q.face })}</g>`;
const jointsOf = (arms, legs, mv) => { const o = {}; arms.forEach((a, i) => { const x = i ? '' : '2'; [o['shoulder' + x], o['elbow' + x], o['hand' + x]] = a.map(mv); }); legs.forEach((a, i) => { const x = i ? '' : '2'; [o['hip' + x], o['knee' + x], o['ankle' + x]] = a.map(mv); }); return o; };
function facing(id, p, b, who, m) {   // 正面（或從上面往下看）的幾個動作：用正面的人，換手和腳
  const b0 = b; if (p.bt) b = { ...b, trunk: p.bt };   // bt：往我們這邊彎腰，上身看起來變短
  const shY = b.shank + b.thigh + b.trunk, hipY = b.shank + b.thigh, s2 = b.shoulders / 2 * WHO[who].sh, o = { m, wear: TANK }, put = (dy, s) => `<g transform="translate(0 ${f(dy)})">${s}</g>`;
  const stand = [-1, 1].map(d => [[d * 7, hipY], [d * 8, b.shank], [d * 8.6, 0]]), down = dy => q => [q[0], q[1] + dy];
  const lying = [-1, 1].map(d => [[d * 8, hipY], [d * 13, hipY - 34], [d * 13.5, hipY - 48]]);
  if (p.fig) {   // 正面的人整個搬過去、轉個方向（standards/variants.mjs 的 fig）
    const g = p.fig, [tx, ty] = g.at || [0, 0], r = (g.rot || 0) * Math.PI / 180, mv = q => [tx + q[0] * Math.cos(r) - q[1] * Math.sin(r), ty + q[0] * Math.sin(r) + q[1] * Math.cos(r)];
    const arms = g.arms || [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * (s2 + 6), shY - 30], [d * (s2 + 8), shY - 57]]), legs = g.legs || stand;
    const ket = g.kettle ? `<g transform="translate(${P(mv(g.kettle))})"><path d="M-6.5 3C-7.5 -6.5 7.5 -6.5 6.5 3" fill="none" stroke="${INK}" stroke-width="3"></path><circle cx="0" cy="11" r="8.5" fill="#4b4468"></circle></g>` : '';
    const shadow = (x, y, rx, ry) => `<ellipse cx="${f(x)}" cy="${f(y)}" rx="${f(rx)}" ry="${f(ry)}" fill="${INK}" opacity=".16"></ellipse>`, shade = (g.shade || []).map(([x, y, len, air, low]) => `<g transform="translate(${f(tx + 5 + 9 * air)} ${f(ty - 5 - 9 * air)}) rotate(${f(g.rot || 0)})">${shadow(x, y + len * .78, 19, len * .26)}${shadow(x, y + len * .3, 9, len * .32)}</g>`).join('') + (g.cast ? `<g transform="translate(${f(tx)} ${f(ty)}) rotate(${f(g.rot || 0)})">${g.cast.map(([x, y, rx, ry, dx, dy]) => dx ? shadow(x + dx, y + dy, rx, ry) : '').join('')}</g>` : '');   // shade、cast：從上面看的時候，離開地面留下的影子；zoom：靠近我們變大；hk：頭變大幾倍
    const body = `${shade}<g transform="translate(${f(tx)} ${f(ty)}) rotate(${f(g.rot || 0)})${g.zoom ? ` scale(${f(g.zoom)})` : ''}">${front(b, who, { ...o, arms, legs, back: g.back, hands: g.hands, lean: g.lean, up: g.up, face: g.face, hk: g.hk, over: !!g.armsOver })}</g>`, pal = g.pal ? palFront(g.pal, b0, who) : '';
    return { s: things(g) + (g.pal && g.pal.under ? pal : '') + (g.behind ? ket + body : body + ket) + (g.pal && !g.pal.under ? pal : '') + (g.over ? things({ bars: g.over }) : '') + discsOf(g), box: g.box, top: !!g.top, j: jointsOf(arms, legs, mv) };
  }
  if (p.front === 'hang') {
    const mid = (p.grip[0] + p.grip[1]) / 4, r = p.upper + p.fore, dx = mid - b.shoulders / 2, bar = Math.sqrt(r * r - dx * dx), lift = (bar - 8) * (p.up || 0), dy = lift - shY;   // up：拉上去多少（會動的示範），1 是下巴過槓
    const arms = [-1, 1].map(d => { const a = [d * (s2 - 1), shY - 1], h = [d * mid, shY + bar - lift]; if (p.up) return [a, bend(a, h, p.upper, p.fore, -d), h]; return [a, [a[0] + (h[0] - a[0]) * .52, a[1] + (h[1] - a[1]) * .52], h]; });
    return { s: ln([-mid - 30, bar], [mid + 30, bar], 4, INK) + put(dy, front(b, who, { ...o, arms })), box: [-mid - 34, dy - 6, mid + 34, Math.max(bar + 6, lift + 34)], top: true, j: jointsOf(arms, stand, down(dy)) };
  }
  if (p.front === 'bench') {
    const mid = (p.grip[0] + p.grip[1]) / 4, hi = p.grip[1] / 2, y = 14, dy = y - shY;
    const arms = [-1, 1].map(d => [[d * (s2 - 1), shY - 2], [d * Math.max(s2 + 6, mid + 6), shY - 24], [d * mid, shY - y - 1]]);
    return { s: rect(-14, hipY + dy - 14, 28, b.trunk + 46, 5, WOOD) + put(dy, front(b, who, { ...o, arms, legs: lying })) + ln([-hi - 26, 0], [hi + 26, 0], 3, INK) + [-1, 1].map(d => rect(d * (hi + 22) - 3.5, -17, 7, 34, 2.5, '#4b4468') + `<circle cx="${f(d * mid)}" cy="0" r="4.4" fill="${WHO[who].skin}" stroke="${WHO[who].skin2}" stroke-width="1"></circle>`).join(''), box: [-hi - 34, hipY + dy - 58, hi + 34, y + 42], top: true };
  }
  if (id === 'chest-fly') {
    const L = (p.limbs || []).filter(l => l.cls === 'ps-arm').map(l => l.pts), y = L[0][0][1], dy = y - shY, arms = L.map(q => q.map(a => [a[0], a[1] - dy]));
    return { s: rect(-14, hipY + dy - 14, 28, b.trunk + 46, 5, WOOD) + L.map(q => dumbUp(q[2], .9)).join('') + put(dy, front(b, who, { ...o, arms, legs: lying })), box: [L[0][2][0] - 14, hipY + dy - 58, L[1][2][0] + 14, y + 42], top: true, j: jointsOf(arms, lying, down(dy)) };
  }
  if (id === 'clamshell') {   // 側躺、臉朝著我們：正面的人轉 90 度，上面那條腿的膝蓋打開
    const o1 = p.open ?? 1, legs = [[[-5, hipY], [-13, hipY - 31], [-11, hipY - 57]], [[6, hipY], [-3 + 31 * o1, hipY - 31 + 7 * o1], [-6, hipY - 56]]];   // 兩條腿疊在一起、膝蓋彎著（看起來短一點），才看得出是側躺不是仰躺   // open：上面的膝蓋打開多少
    const arms = [[[-(s2 - 1), shY - 2], [-(s2 - 2), shY + 26], [-(s2 - 6), shY + 48]], [[s2 - 1, shY - 2], [s2 + 9, shY - 28], [15, hipY + 6]]];
    return { s: `<g transform="translate(${f(shY)} ${f(s2 + 6)}) rotate(90)">${front(b, who, { ...o, arms, legs })}</g>`, box: [-58, -4, shY - hipY + 76, s2 * 2 + 18], j: jointsOf(arms, legs, q => [shY - q[1], s2 + 6 + q[0]]) };
  }
  const L = (p.limbs || []).filter(l => l.cls === 'ps-arm').map(l => l.pts), G = (p.limbs || []).filter(l => l.pts.length === 4).map(l => l.pts.slice(0, 3)), X = [...(p.lines || []).flatMap(l => l.pts), ...(p.pad || [])], top = Math.max(p.crop ? 0 : shY + 40, L[0][0][1] + 38, ...L.map(q => q[2][1] + 6), ...X.map(q => q[1] + 6)), side = Math.max(...L.flat().map(q => Math.abs(q[0])), ...G.flat().map(q => Math.abs(q[0])), ...X.map(q => Math.abs(q[0]))) + 12;
  const dy = (p.lean ? p.shY : L[0][0][1]) - shY, turn = p.lean && ((x, y) => { const r = (p.lean.tilt || 0) * Math.PI / 180; x *= p.lean.sx || 1; return [(p.lean.x || 0) + x * Math.cos(r) + (y - hipY) * Math.sin(r), hipY - x * Math.sin(r) + (y - hipY) * Math.cos(r)]; }), arms = L.map((q, n) => q.map((a, i) => !i && turn ? turn((n ? 1 : -1) * (s2 - 1), shY - 1) : [i ? a[0] : Math.sign(a[0]) * (s2 - 1), a[1] - dy - (i ? 0 : 1)])), legs = G.map(q => q.map((a, i) => [a[0], i === 2 && !p.air ? 0 : a[1] - dy]));   // air：腳的高度照姿勢給的（蹲、跳、抬腿）
  const seg = v => (p.lines || []).filter(l => !!l.behind === v).map(l => l.sq ? path(`M${f(l.pts[0][0])} ${f(l.pts[0][1])}H${f(l.pts[1][0])}V${f(l.pts[1][1])}H${f(l.pts[0][0])}Z`, WOOD) : l.pts.slice(1).map((q, i) => ln(l.pts[i], q, l.w || (l.c === 'band' ? 2.6 : 1.6), l.c === 'band' ? '#2f62cf' : l.c === 'wood' ? WOOD : INK)).join('')).join(''), ket = v => (p.kbs || []).filter(q => !!q[3] === v).map(q => kettle(q, q[2] || 0)).join(''), rear = seg(true) + ket(true), gear = seg(false) + (p.pulleys || []).map(q => circ(q, 5, '#7a4324')).join(''), held = (p.dumb || []).map(i => dumbUp([L[i][2][0], L[i][2][1] - 1], .72)).join('')
    + (p.kb || []).map(q => Array.isArray(q) ? q : [...L[q][2], L[q][2][1] > L[q][0][1] ? 1 : -1]).map(([x, y, v]) => `<path d="M${f(x - 5)} ${f(y + v * 5)}C${f(x - 6)} ${f(y - v * 4)} ${f(x + 6)} ${f(y - v * 4)} ${f(x + 5)} ${f(y + v * 5)}" fill="none" stroke="${INK}" stroke-width="2.8"></path>` + circ([x, y + v * 12], 8.2, INK)).join('');   // kb：哪隻手拿壺鈴，或 [x, y, -1] 放在地上的
  return { s: rear + (p.back ? gear : '') + put(dy, front(b, who, { ...o, arms, legs, over: p.over === 'head' ? 'head' : !!p.over, lean: p.lean, nod: p.nod, duck: p.duck, dim: p.dim, back: !!p.rear, face: p.face, up: p.upLegs })) + (p.back ? '' : gear) + held + discsOf(p) + ket(false) + (id === 'lateral-raise' ? L.map(q => dumbUp([q[2][0], q[2][1] - 1], .72)).join('') : ''), box: [-side, -4, side, top], j: jointsOf(arms, legs, down(dy)) };
}
/* 畫在人前面的圓盤：[x, y, 半徑, 顏色]（槓片、大球） */
const discsOf = p => (p.discs || []).map(([x, y, r, c]) => circ([x, y], r, c || '#4b4468') + (c ? '' : circ([x, y], r * .62, '#625a86') + circ([x, y], r * .16, '#2b2642'))).join('');
/* 同一個動作、手裡的東西不一樣（standards/catalog.json 的冒號後面）：p 槓鈴、P 大槓片、d 啞鈴、k 壺鈴、n 空手、cl 前面低滑輪的繩索、ch 前面高滑輪、cb 後面低滑輪、cf 踩在腳下的彈力帶、B 槓鈴扛在肩膀後面、h 機器的握把、b 藥球。姿勢寫 both: true 的，另一隻手也拿著 */
export const HOLDS = ['p', 'P', 'd', 'k', 'n', 'cl', 'ch', 'cb', 'cf', 'B', 'h', 'b'];
const pulleyOf = (p, b, k) => p.pulley ? p.pulley : k === 'ch' ? [p.ankle[0] + 58, b.shank + b.thigh + b.trunk + 42] : k === 'cf' ? [p.ankle[0] + b.foot * .3, 1] : [p.ankle[0] + (k === 'cb' ? -62 : 78), 5];
export function figure(id, p, b, who = 'f', { m = null, hold = '' } = {}) {   // hold：'goblet' 抱著啞鈴、'none' 徒手（標準是同一個，手裡的東西不一樣）；其他的見 HOLDS
  if (p.front || p.free) return facing(id, p, b, who, m);
  if (p.top) return { ...figure(id, { ...p, top: false }, b, who, { m, hold }), top: true };   // 從上面往下看的側躺（沒有地面）
  const goblet = hold === 'goblet';
  if (hold === 'none' && p.bar) { const hand = [p.shoulder[0] + (b.upper + b.fore) * .92, p.shoulder[1] + 3]; p = { ...p, bar: null, hand, elbow: bend(p.shoulder, hand, b.upper, b.fore, -1) }; }
  if (goblet) { const hand = [p.shoulder[0] + 21, p.shoulder[1] - 13]; p = { ...p, bar: null, hand, elbow: bend(p.shoulder, hand, b.upper, b.fore, -1) }; }
  const own = HOLDS.includes(hold) ? hold : '', cable = own[0] === 'c' ? pulleyOf(p, b, own) : null;
  if (own && p.plate) p = { ...p, plate: null };
  if (own === 'B') { const u = unit(sub(p.shoulder, p.hip)), bar = at(p.shoulder, u, -1.5, [u[1], -u[0]], -6.3), { elbow, hand, elbow2, hand2, ...rest } = p; p = { ...rest, bar }; }   // 手回去扶著槓（side() 的 withArms）   // 地上的大槓片換成手裡拿的
  const r = side(p, b, who, { m, wear: TANK }), k = goblet ? 'g' : own === 'B' ? 'p' : own ? (cable ? 'c' : own) : HOLD[id], hand = own && p.grip ? p.grip : r.p.hand, palm = own && p.grip && len(sub(p.grip, r.p.hand)) < 10 ? ln(r.p.hand, p.grip, 5.2, WHO[who].skin) : '', grip = own === 'B' ? p.bar : own ? hand || p.bar : p.bar;
  let back = '';
  if (id === 'leg-press') { const S = p.shoulder, H = p.hip, l = len(sub(S, H)), d = unit(sub(S, H)), n0 = [d[1], -d[0]], n = n0[1] < 0 ? n0 : [-n0[0], -n0[1]]; back = ln(at(H, d, 0, n, 13), at(S, d, l * .5, n, 13), 8, WOOD); }
  const low = !!grip && grip[1] < p.shoulder[1] - 4, band = own === 'cf' && grip ? ln(grip, cable, 2.6, '#2f62cf') : '';   // 彈力帶：手在肩膀以下畫在身體前面，舉過頭畫在人後面（不擋臉）
  const held = k === 'g' ? dumbUp([p.hand[0] + 2, p.hand[1] + 1], .82) : !grip || k === 'n' ? '' : own === 'cf' ? (low ? band : '') + circ(grip, 3.4, INK) : own === 'cb' ? circ(grip, 3.4, INK) : k === 'c' ? ln(grip, cable, 1.6, INK) + circ(cable, 5, '#7a4324') + circ(grip, 3.4, INK) : k === 'h' ? circ(grip, 4.2, INK) : k === 'b' ? circ(grip, 9.5, '#2f62cf') : k === 'p' ? plate(grip, own === 'p' ? 10.5 : 13) : k === 'P' ? plate(grip, 20) : k === 'k' ? kettle(hand, own && hand[1] > p.shoulder[1] - 6 ? 100 : 0) : k === 'd' ? dumb(hand) : circ(grip, 4.2, INK);
  const a = r.hc, q = [p.ankle, p.knee, p.hip, p.shoulder, p.hand, p.elbow, p.ankle2, p.toe2, p.knee2, p.hand2, p.elbow2, p.bar, [a[0], a[1] + 15], [a[0] - 15, a[1]], [a[0] + 13, a[1]], [p.ankle[0] + (p.foot ? 0 : b.foot * .8), 0], p.plate && [p.plate[0] + 23, 0], k === 'g' && [p.hand[0] + 10, p.hand[1]], cable, (k === 'd' || k === 'k') && hand && [hand[0] + 6, hand[1] - 24], k === 'd' && hand && [hand[0] - 8, hand[1] + 6], ...(p.box || []), ...palBox(p.pal), ...(p.discs || []).flatMap(q => [[q[0] - q[2], q[1] - q[2]], [q[0] + q[2], q[1] + q[2]]]), ...(p.kbs || []).flatMap(q => [[q[0] - 12, q[1] - 20], [q[0] + 12, q[1] + 8]]), k === 'k' && own && hand && [hand[0] + 14, hand[1] + 8], ...((k === 'p' || k === 'P') && own && grip ? [[grip[0] + (k === 'P' ? 12 : 5), grip[1] + (k === 'P' ? 17 : 10)], [grip[0] - (k === 'P' ? 12 : 5), grip[1] - (k === 'P' ? 17 : 10)]] : []),
    ...(p.boxes || []).flatMap(x => [[x[0], x[1]], [x[2], x[3]]]), p.bench && [p.bench[0], 0], ...(p.ropes || []).flat(), ...(p.bands || []).flat(), ...(p.limbs || []).flatMap(l => l.pts), ...[...(p.bars || []), ...(p.fore || [])].flatMap(x => [x[0], x[1]]), ...(p.mat ? [[p.mat[0], p.mat[1]], [p.mat[2], p.mat[3]]] : []), ...(p.balls || []).flatMap(x => [[x[0] - x[2], x[1] - x[2]], [x[0] + x[2], x[1] + x[2]]])];
  if (band && !low) back += band;
  if (own === 'cb' && grip) back += ln(grip, cable, 1.6, INK) + circ(cable, 5, '#7a4324');   // 後面的滑輪：繩子畫在人後面
  if (p.both && p.hand2 && (k === 'd' || k === 'k')) back += k === 'd' ? dumb(p.hand2) : kettle(p.hand2, p.hand2[1] > p.shoulder[1] - 6 ? 100 : 0);   // 另一隻手也拿著
  const turned = k === 'k' && own && hand[1] > p.shoulder[1] - 6;   // 舉起來的壺鈴畫在手的前面，才看得到把手
  const K = v => (p.kbs || []).filter(q => !!q[3] === v).map(q => kettle(q, q[2] || 0)).join('');   // kbs：[x, y, 轉幾度, 畫在人後面]，自己決定位置的壺鈴
  return { s: K(true) + back + things(p) + (p.pal && p.pal.under ? palSide(p.pal, b, who) : '') + r.far + r.near + r.neck + r.torso + r.head + (p.fore ? things({ bars: p.fore }) : '') + (k && !turned ? held + r.arm + palm : r.arm + palm + held) + discsOf(p) + K(false) + (p.pal && !p.pal.under ? palSide(p.pal, b, who) : '') + discsOf({ discs: p.topDiscs }), box: boxOf(q), j: r.p };
}
/* 坐在矮凳上休息，手肘放膝蓋 */
export function sitting(b, who = 'f', m = null) {
  const kn = [0, b.shank], hp = [-b.thigh + 1, b.shank + 1], sh = [hp[0] + 25, hp[1] + 42], hd = [kn[0] + 1, kn[1] + 9];
  const r = side({ ankle: [2, 0], knee: kn, hip: hp, shoulder: sh, hand: hd, elbow: bend(sh, hd, b.upper, b.fore, -1) }, b, who, { look: -8, m, wear: TANK }), C = '#7a4324';
  return { s: rect(hp[0] - 20, hp[1] - 15, 44, 6.4, 3, C) + rect(hp[0] - 15, -3.4, 5, hp[1] - 8, 2, C) + rect(hp[0] + 14, -3.4, 5, hp[1] - 8, 2, C) + r.far + r.near + r.neck + r.torso + r.head + r.arm, box: [hp[0] - 24, -4, 30, r.hc[1] + 16] };
}
export const standing = (b, who = 'f', m = null, look = null) => ({ s: front(b, who, { m, wear: look ? { ...WHO[who], ...look, ...TANK } : TANK }),   // look：別人的衣服（朋友、夥伴），不給就是自己現在穿的
  box: [-36, -4, 36, b.shank + b.thigh + b.trunk + 34] });

/* ---------- 房間 ----------
   牆和地板是網頁的底色（可以一直往左右延長），這裡畫裡面的東西。390 × 230，地板從 172 開始，人站在 y = 212 */
export const ROOM = { w: 390, h: 230, floor: 172, foot: 212 };
export function room(fig, { night = false, x = 236, k = 1, lamp = 44, rug: rugC = '', shade = '', plant: plantK = '', buddy = null } = {}) {   // buddy：一起練的夥伴（standing() 畫的），站在左邊   // rug、shade：地墊和燈罩的顏色；plant：'big' 大盆栽、'cactus' 仙人掌（商店買的）
  const sky = night ? '#141d42' : '#8ec5f0', w = 5;
  const win = rect(292, 18, 88, 74, 8, '#fff') + rect(299, 25, 74, 60, 2, sky)
    + (night ? '<circle cx="320" cy="50" r="12" fill="#ffe9a8"></circle><circle cx="314.5" cy="46" r="10.5" fill="#141d42"></circle><circle cx="358" cy="42" r="1.8" fill="#ffe9a8"></circle><circle cx="350" cy="68" r="1.5" fill="#ffe9a8"></circle>'
      : '<circle cx="318" cy="46" r="11" fill="#fff3c4"></circle><path d="M299 85v-12q16 -13 34 -2q20 -13 40 2v12z" fill="#5fa06a"></path>')
    + rect(336 - w / 2, 22, w, 66, 0, '#fff') + rect(287, 89, 98, 8, 4, '#fff');
  const leaf = '<path d="M361 164c-3 -27 -20 -31 -25 -39c15 0 23 9 25 20c0 -17 6 -27 18 -32c3 20 -7 31 -16 51z" fill="#2f7a52"></path>';
  const plant = plantK === 'cactus' ? rect(346, 162, 30, 31, 5, '#c0532c') + '<path d="M354 164v-38a7 7 0 0 1 14 0v38z" fill="#4f9a63"></path><path d="M368 150h6v-12a4 4 0 0 1 8 0v14a6 6 0 0 1 -6 6h-8z" fill="#4f9a63"></path><path d="M354 156h-4a6 6 0 0 1 -6 -6v-8a4 4 0 0 1 8 0v6h2z" fill="#4f9a63"></path><circle cx="361" cy="120" r="4" fill="#f7b9c4"></circle>'
    : plantK === 'corn' ? rect(346, 162, 30, 31, 5, '#c0532c') + '<path d="M361 164v-52" stroke="#4f9a63" stroke-width="3.4" stroke-linecap="round"></path><path d="M361 150q-16 -4 -19 -20q14 2 19 14zM361 138q16 -4 20 -22q-15 3 -20 16zM361 126q-12 -6 -12 -20q10 4 12 14z" fill="#4f9a63"></path><path d="M363 146q8 -3 9 -14q-8 2 -9 9z" fill="#f2c94c"></path><path d="M363 146q9 -1 10 -9" stroke="#8fbf6a" stroke-width="2.4" fill="none" stroke-linecap="round"></path><path d="M358 113l3 -8l3 8z" fill="#e0a63f"></path>'
    : plantK === 'clover' ? rect(344, 166, 34, 27, 5, '#c0532c') + [[352, 152], [370, 150], [361, 140], [347, 164], [375, 163]].map(([cx, cy]) => `<path d="M${cx} ${cy + 12}v-10" stroke="#3c9163" stroke-width="1.6"></path><g fill="#5fb27a">${[-90, 30, 150].map(a => `<path transform="rotate(${a} ${cx} ${cy})" d="M${cx} ${cy}q7 -6 8 0q-1 6 -8 0z"></path>`).join('')}</g>`).join('') + '<circle cx="358" cy="146" r="2.4" fill="#f4a9c4"></circle><circle cx="367" cy="158" r="2.2" fill="#f4a9c4"></circle>'
    : plantK === 'big' ? rect(342, 158, 38, 35, 6, '#c0532c') + `<g transform="translate(361 164) scale(1.45) translate(-361 -164)">${leaf}<path d="M360 164c-9 -14 -20 -12 -27 -18c12 -4 22 2 27 18z" fill="#3c9163"></path></g>`
    : rect(346, 162, 30, 31, 5, '#c0532c') + leaf;
  const L = lamp, light = night ? `<circle cx="${L}" cy="112" r="56" fill="#ffd98a" opacity=".1"></circle><circle cx="${L}" cy="112" r="36" fill="#ffd98a" opacity=".16"></circle>` : `<circle cx="${L}" cy="112" r="56" fill="#ffeec2" opacity=".55"></circle><circle cx="${L}" cy="112" r="35" fill="#fff3cf" opacity=".75"></circle>`;
  const lampS = `<g class="lamp">${light}<path d="M${L} 188v-62" stroke="#7a4324" stroke-width="5"></path><path d="M${L - 17} 126l9 -34h16l9 34z" fill="${shade || '#ffd98a'}"></path>${rect(L - 15, 184, 30, 6, 3, '#7a4324')}</g>`;
  const bx = fig.box, mid = (bx[0] + bx[2]) / 2, K = Math.min(k, 226 / (bx[2] - bx[0]), 192 / (bx[3] + 2));
  const rug = `<ellipse cx="${x}" cy="211" rx="${f(Math.min(128, Math.max(86, (bx[2] - bx[0]) * K * .62)))}" ry="15" fill="${rugC || (night ? '#4f5fae' : '#2f62cf')}"></ellipse>`;
  const bud = buddy ? `<g class="room-buddy" transform="translate(${f(x - 92)} ${ROOM.foot - 4}) scale(${f(Math.min(K, 118 / (buddy.box[3] + 2)) * .94)} ${f(-Math.min(K, 118 / (buddy.box[3] + 2)) * .94)})">${buddy.s}</g>` : '';
  return `${win}${plant}${lampS}${rug}${bud}<g transform="translate(${f(x - mid * K)} ${ROOM.foot}) scale(${f(K)} ${f(-K)})">${fig.s}</g>`;
}
/* 頭像：正面的頭和肩膀 */
export const face = (b, who = 'f') => ({ s: front(b, who, { wear: TANK }), y: b.shank + b.thigh + b.trunk + 18 });

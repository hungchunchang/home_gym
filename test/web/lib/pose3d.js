// 立體人形：用來測鏡頭計次（弓箭步、高抬腿）在不同鏡頭位置數得對不對，不用瀏覽器。
// 座標（公尺）：X＝人的正前方、Y＝人的左邊、Z＝往上。產生 MediaPipe 的點：11、12 肩，23、24 髖，25、26 膝，27、28 踝（奇數是左邊）。
//   MOVES.xxx(選項) → { pose(秒) → 立體的點, reps(秒數) → 這段時間真的做了幾下 }
//   camera({ az, dist, hc, vfov, ar }) → 針孔相機：在人前面 az 度（0＝正面、90＝左側、180＝背面）、離 dist 公尺、高 hc 公尺，看著人的中間
//   film(動作, 相機, { T, fps, noise, seed }) → 一格一格的 { t 毫秒, lm 33 個點（x、y 是 0–1）, ar }；noise 是每個點亂跳的標準差（畫面高的幾分之幾），seed 固定所以每次一樣
const B = { thigh: 0.42, shin: 0.40, ankleH: 0.08, torso: 0.50, hipW: 0.10, shW: 0.18 };
const HIP_H = B.ankleH + B.shin + B.thigh;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
/* 一條腿：髖、踝給定，膝蓋往前彎（X–Z 平面上的兩節連桿）；伸不到就把腳踝拉回來 */
function leg(H, A) {
  let dx = A[0] - H[0], dz = A[2] - H[2], d = Math.hypot(dx, dz);
  const max = B.thigh + B.shin - 1e-4;
  if (d > max) { const k = max / d; dx *= k; dz *= k; d = max; A = [H[0] + dx, A[1], H[2] + dz]; }
  const a = (B.thigh ** 2 - B.shin ** 2 + d * d) / (2 * d), b = Math.sqrt(Math.max(0, B.thigh ** 2 - a * a));
  const vx = dx / d, vz = dz / d;
  return { K: [H[0] + vx * a - vz * b, (H[1] + A[1]) / 2, H[2] + vz * a + vx * b], A };
}
/* 整個人：髖中心（hx、hz）、上身前傾 lean（弧度）、兩腳踝 aL／aR；kL／kR 有給就直接用（抬起來的那隻腳） */
function body({ hx = 0, hz = HIP_H, lean = 0, aL, aR, kL, kR }) {
  const J = {}, HL = [hx, B.hipW, hz], HR = [hx, -B.hipW, hz];
  const sx = hx + B.torso * Math.sin(lean), sz = hz + B.torso * Math.cos(lean);
  J[11] = [sx, B.shW, sz]; J[12] = [sx, -B.shW, sz]; J[23] = HL; J[24] = HR;
  const L = kL ? { K: kL, A: aL } : leg(HL, aL), R = kR ? { K: kR, A: aR } : leg(HR, aR);
  J[25] = L.K; J[27] = L.A; J[26] = R.K; J[28] = R.A;
  return J;
}
const foot = y => [0, y, B.ankleH];
/* 一下的深度：下去 40%、停 10%、上來 40%、站 10% */
const prof = p => { p = ((p % 1) + 1) % 1; const s = x => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x, 0, 1)); return p < 0.4 ? s(p / 0.4) : p < 0.5 ? 1 : p < 0.9 ? 1 - s((p - 0.5) / 0.4) : 0; };
const MOVES = {
  stand: () => ({ pose: t => body({ hx: 0.01 * Math.sin(t * 1.3), hz: HIP_H - 0.005 + 0.005 * Math.sin(t * 0.7), aL: foot(B.hipW), aR: foot(-B.hipW) }), reps: () => 0 }),
  /* 弓箭步：dir 1 往前跨、-1 往後跨、0 兩腳前後站開不動；depth 髖往下幾公尺；stride 兩腳前後的距離；period 一下幾秒；alt 左右輪流 */
  lunge: ({ dir = 1, depth = 0.4, stride = 0.8, period = 2.4, alt = true, lean = 0.15 } = {}) => ({
    pose: t => {
      const n = Math.floor(t / period), u = prof(t / period), left = alt ? n % 2 === 0 : true, out = clamp(u * 2.5, 0, 1);   // 腳先跨出去，髖再往下
      let fx, bx, hx, top = HIP_H;
      if (dir === 1) { fx = stride * out; bx = 0; hx = stride / 2 * out; }
      else if (dir === -1) { fx = 0; bx = -stride * out; hx = -stride / 2 * out; }
      else { fx = stride / 2; bx = -stride / 2; hx = 0; top = Math.sqrt((B.thigh + B.shin - 0.01) ** 2 - (stride / 2) ** 2) + B.ankleH; }
      const spread = dir === 0 ? 1 : out;
      const hz = Math.min(top - depth * u * (top / HIP_H), Math.sqrt(Math.max(0.01, (B.thigh + B.shin - 0.005) ** 2 - (stride / 2 * spread) ** 2)) + B.ankleH);
      const F = [fx, 0, B.ankleH], K = [bx, 0, B.ankleH + 0.07 * (dir === 0 ? 0.5 + 0.5 * u : u)];   // 後腳踮起來
      return body({ hx, hz, lean: lean * u, aL: left ? [F[0], B.hipW, F[2]] : [K[0], B.hipW, K[2]], aR: left ? [K[0], -B.hipW, K[2]] : [F[0], -B.hipW, F[2]] });
    },
    reps: T => Math.floor(T / period + 0.05),
  }),
  /* 高抬腿、原地踏步、超慢跑：th 大腿抬到幾度（90＝水平）、cad 一分鐘幾下（左右都算）、hop 身體上下幾公尺、tuck 小腿往後收多少 */
  knees: ({ th = 85, cad = 120, hop = 0.02, tuck = 0.3 } = {}) => ({
    pose: t => {
      const per = 60 / cad, n = Math.floor(t / per), p = (t / per) % 1, left = n % 2 === 0;
      const a = (th * Math.PI / 180) * Math.sin(Math.PI * p) ** 1.2, hz = HIP_H + hop * Math.sin(Math.PI * p), y = left ? B.hipW : -B.hipW;
      const K = [B.thigh * Math.sin(a), y, hz - B.thigh * Math.cos(a)], ph = -tuck * a, A = [K[0] + B.shin * Math.sin(ph), y, K[2] - B.shin * Math.cos(ph)];
      const S = [0, -y, B.ankleH + hop * 0.5 * Math.sin(Math.PI * p)];
      return left ? body({ hz, aL: A, kL: K, aR: S }) : body({ hz, aR: A, kR: K, aL: S });
    },
    reps: T => Math.floor(T / (60 / cad) + 0.3),
  }),
  squat: ({ depth = 0.35, period = 2.4 } = {}) => ({
    pose: t => { const u = prof(t / period); return body({ hx: -0.18 * u, hz: HIP_H - depth * u, lean: 0.6 * u, aL: foot(B.hipW), aR: foot(-B.hipW) }); },
    reps: T => Math.floor(T / period + 0.05),
  }),
  jack: ({ period = 1 } = {}) => ({
    pose: t => { const p = (t / period) % 1, up = 0.07 * Math.abs(Math.sin(2 * Math.PI * p)), open = 0.5 - 0.5 * Math.cos(2 * Math.PI * p), dip = 0.04 * (1 - Math.abs(Math.sin(2 * Math.PI * p)));
      return body({ hz: HIP_H + up - dip, aL: [0, B.hipW + 0.3 * open, B.ankleH + up], aR: [0, -B.hipW - 0.3 * open, B.ankleH + up] }); },
    reps: T => Math.floor(T / period),
  }),
  /* 彎腰（像硬舉）：髖往後、上身往前倒，髖只低一點點 */
  bow: ({ period = 2.4 } = {}) => ({
    pose: t => { const u = prof(t / period); return body({ hx: -0.15 * u, hz: HIP_H - 0.06 * u, lean: 1.1 * u, aL: foot(B.hipW), aR: foot(-B.hipW) }); },
    reps: T => Math.floor(T / period + 0.05),
  }),
};
function camera({ az = 0, dist = 2.6, hc = 0.8, lookZ = 0.85, vfov = 70, ar = 3 / 4 } = {}) {
  const a = az * Math.PI / 180, C = [dist * Math.cos(a), dist * Math.sin(a), hc];
  const sub = (p, q) => [p[0] - q[0], p[1] - q[1], p[2] - q[2]], dot = (p, q) => p[0] * q[0] + p[1] * q[1] + p[2] * q[2];
  const cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], norm = p => { const l = Math.hypot(...p); return p.map(x => x / l); };
  const fwd = norm(sub([0, 0, lookZ], C)), right = norm(cross(fwd, [0, 0, 1])), up = cross(right, fwd), f = 1 / (2 * Math.tan(vfov * Math.PI / 360));
  return { ar, project: P => { const r = sub(P, C), z = dot(r, fwd); return { x: 0.5 + f * dot(r, right) / z / ar, y: 0.5 - f * dot(r, up) / z, visibility: 0.99 }; } };
}
function film(move, cam, { T = 30, fps = 30, noise = 0.005, seed = 1 } = {}) {
  let s = seed >>> 0;
  const rnd = () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
  const gauss = () => { let u = 0; for (let i = 0; i < 6; i++) u += rnd(); return (u - 3) * Math.SQRT2; };   // 大約是常態分布，標準差 1
  const frames = [];
  for (let i = 0; i < T * fps; i++) {
    const J = move.pose(i / fps), lm = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    for (const k in J) { const p = cam.project(J[k]); p.x += noise * gauss() / cam.ar; p.y += noise * gauss(); lm[k] = p; }
    frames.push({ t: i * 1000 / fps, lm, ar: cam.ar });
  }
  return frames;
}
module.exports = { MOVES, camera, film, B, HIP_H };

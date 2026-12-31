// 運動遊戲的鏡頭計次（弓箭步、高抬腿），用立體人形從不同的鏡頭位置「拍」再數：正面、斜的、側面，手機放地上／桌上／櫃子上、筆電放桌上。
// 不開瀏覽器：直接把網頁裡的 lungeCounter、kneeCounter 抓出來跑。人形和相機在 lib/pose3d.js。
//   node test/web/game_sim.js      SITE_DIR（沒給就自己準備一份）   V=1 每一項都印出各個鏡頭位置數到幾下
const fs = require('fs'), path = require('path');
const { prepare } = require('./lib/site.js'); const { MOVES, camera, film } = require('./lib/pose3d.js');
const { SITE_DIR } = prepare();
const src = fs.readFileSync(path.join(SITE_DIR, '運動筆記.html'), 'utf8');
const a = src.indexOf('function recentPct('), b = src.indexOf('const gameCounter = kind');
if (a < 0 || b < a) { console.log('FAIL 網頁裡找不到弓箭步、高抬腿的計次程式'); process.exit(1); }
const { lungeCounter, kneeCounter } = new Function(src.slice(a, b) + '\nreturn { lungeCounter, kneeCounter };')();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };

/* 鏡頭位置：手機直的（看得比較廣）放地上、桌上、櫃子上，筆電橫的放桌上；各從正面、斜 45 度、側面拍 */
const CAMS = [];
for (const az of [0, 45, 90]) {
  for (const hc of [0.05, 0.7, 1.2]) CAMS.push({ name: `手機 ${az}° 高${hc}`, az, hc, dist: 2.6, vfov: 70, ar: 3 / 4 });
  CAMS.push({ name: `筆電 ${az}° 高1`, az, hc: 1, dist: 3.4, vfov: 48, ar: 16 / 9 });
}
const COND = [{ fps: 30, noise: 0.004 }, { fps: 15, noise: 0.006 }], T = 20;
/* 每個鏡頭位置、每種格數各數一次；want 是應該數到幾下（沒給就是這個動作真的做了幾下）；回傳差最多多少（少算是負的）和差超過 tol 的那幾個 */
function count(make, move, want, tol) {
  if (want == null) want = move.reps(T);
  let lo = 0, hi = 0; const bad = [];
  for (const c of CAMS) for (const cd of COND) {
    const k = make(); for (const f of film(move, camera(c), { T, ...cd, seed: 7 })) k.push(f.lm, f.t, f.ar);
    const d = k.reps - want; lo = Math.min(lo, d); hi = Math.max(hi, d);
    if (Math.abs(d) > tol) bad.push(`${c.name} ${cd.fps}格: ${k.reps}/${want}`);
  }
  return { want, lo, hi, bad };
}
/* reps：每個鏡頭位置數到的跟真的差不超過 1 下（或 5%）；zero：一下都不能算 */
const reps = (label, make, list) => { const r = list.map(([n, mv]) => [n, count(make, mv, null, Math.max(1, Math.round(mv.reps(T) * 0.05)))]); check(label, r.every(x => !x[1].bad.length), Object.fromEntries(r.map(([n, x]) => [n, x.bad.length ? x.bad.slice(0, 6) : `${x.want} 下，差 ${x.lo}～${x.hi}`]))); };
const zero = (label, make, list) => { const r = list.map(([n, mv]) => [n, count(make, mv, 0, 0)]); check(label, r.every(x => !x[1].bad.length), Object.fromEntries(r.map(([n, x]) => [n, x.bad.length ? x.bad.slice(0, 6) : 0]))); };
reps('G1 lunges are counted right from the front, at 45° and from the side, with the camera on the floor, a table or a shelf: stepping forward (deep, medium), stepping back, feet staying apart, fast and slow', lungeCounter, [
  ['往前 深', MOVES.lunge({ dir: 1, depth: 0.4, stride: 0.8 })], ['往前 中', MOVES.lunge({ dir: 1, depth: 0.3, stride: 0.7 })], ['往後 深', MOVES.lunge({ dir: -1, depth: 0.4, stride: 0.8 })],
  ['腳不動', MOVES.lunge({ dir: 0, depth: 0.32, stride: 0.8, alt: false })], ['快', MOVES.lunge({ dir: 1, depth: 0.35, stride: 0.75, period: 1.4 })], ['慢', MOVES.lunge({ dir: -1, depth: 0.35, stride: 0.75, period: 5 })],
]);
zero('G2 the lunge counter counts nothing for high knees, marching, slow jogging, jumping jacks, standing and bowing', lungeCounter, [
  ['高抬腿', MOVES.knees({ th: 85, cad: 120 })], ['高抬腿 跳', MOVES.knees({ th: 60, cad: 170, hop: 0.05 })], ['踏步', MOVES.knees({ th: 35, cad: 110, hop: 0 })], ['超慢跑', MOVES.knees({ th: 20, cad: 180 })],
  ['開合跳', MOVES.jack()], ['站著', MOVES.stand()], ['彎腰', MOVES.bow()],
]);
reps('G3 high knees are counted right from every camera position when the thigh comes up to 75° or more, slow and fast (up to 200 a minute)', kneeCounter, [
  ['90° 慢', MOVES.knees({ th: 90, cad: 100 })], ['90° 快', MOVES.knees({ th: 90, cad: 170, hop: 0.04 })], ['80° 很快', MOVES.knees({ th: 80, cad: 200, hop: 0.04 })], ['75°', MOVES.knees({ th: 75, cad: 140 })],
]);
zero('G4 the high-knee counter counts nothing for marching (thigh to 35°), slow jogging, lunges, squats, jumping jacks, standing and bowing', kneeCounter, [
  ['踏步', MOVES.knees({ th: 35, cad: 110, hop: 0 })], ['超慢跑', MOVES.knees({ th: 20, cad: 180 })], ['弓箭步 往前', MOVES.lunge({ dir: 1, depth: 0.4, stride: 0.8 })], ['弓箭步 往後', MOVES.lunge({ dir: -1, depth: 0.4, stride: 0.8 })],
  ['深蹲', MOVES.squat()], ['開合跳', MOVES.jack()], ['站著', MOVES.stand()], ['彎腰', MOVES.bow()],
]);
/* 人離開畫面再回來（站的地方不一樣了）：基準重新抓，照樣數 */
{
  const mv = MOVES.lunge({ dir: -1, depth: 0.4, stride: 0.8 }), k = lungeCounter();
  for (const f of film(mv, camera({ az: 0, hc: 0.7, dist: 2.6 }), { T: 9.6, fps: 30, noise: 0.004, seed: 3 })) k.push(f.lm, f.t, f.ar);
  const before = k.reps;
  for (let i = 0; i < 60; i++) k.push(null, 9600 + i * 33, 0.75);   // 2 秒看不到人
  for (const f of film(mv, camera({ az: 30, hc: 0.7, dist: 3.3 }), { T: 9.6, fps: 30, noise: 0.004, seed: 4 })) k.push(f.lm, f.t + 11600, f.ar);
  check('G5 leaving the picture and coming back farther away: the standing height is measured again and lunges keep counting (4 + 4)', before === 4 && k.reps === 8, { before, after: k.reps });
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);

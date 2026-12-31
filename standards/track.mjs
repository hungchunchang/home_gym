// 示範上的追蹤線和角度：跟鏡頭評分量的是同一套（肩、肘、腕、髖、膝、踝），角度是關節的夾角，打直是 180°。
// j：人物畫出來的關節（PERSON.figure 回傳的 j），公分、往上是正的；另一隻手腳的名字後面加 2。
const TAU = Math.PI / 180;
export const LINKS = [['shoulder', 'shoulder2'], ['hip', 'hip2'], ['shoulder2', 'hip2'], ['shoulder', 'elbow2', 1], ['shoulder2', 'elbow2', 2], ['elbow2', 'hand2'], ['hip', 'knee2', 1], ['hip2', 'knee2', 2], ['knee2', 'ankle2'], ['shoulder', 'hip'], ['shoulder', 'elbow'], ['elbow', 'hand'], ['hip', 'knee'], ['knee', 'ankle']];
/** 追蹤線：每一段的兩頭。側面的圖兩隻手腳接在同一個肩膀、同一個髖 */
export const lines = j => LINKS.filter(([a, b, n]) => j[a] && j[b] && !(n === 1 && j[a + '2'])).map(([a, b]) => [j[a], j[b]]);
/* 量哪個角度：[在哪個關節, 從哪一段量起, 量到哪一段]；up、down 是鉛直線 */
export const ANGLE = { knee: ['knee', 'ankle', 'hip'], hip: ['hip', 'knee', 'shoulder'], elbow: ['elbow', 'shoulder', 'hand'], line: ['hip', 'ankle', 'shoulder'], lineK: ['hip', 'knee', 'shoulder'], trunk: ['hip', 'up', 'shoulder'], arm: ['shoulder', 'down', 'elbow'], reach: ['shoulder', 'hip', 'hand'] };
/** 這個動作的這一項量哪個角度（ANGLE 的名字）；沒有的是 undefined（用手量的、要站多久的、起始姿勢的） */
const WHAT = { knee: 'knee', kneeTop: 'knee', hip: 'hip', hipTop: 'hip', elbow: 'elbow', top: 'elbow', elbowTop: 'elbow', elbowLow: 'elbow', elbowStart: 'elbow', elbowEnd: 'elbow', line: 'line', trunk: 'trunk', arm: 'arm' };
export const whatOf = (id, c) => c.unit !== 'deg' || c.at === 'setup' ? undefined : id === 'knee-push-up' && c.id === 'line' ? 'lineK' : id === 'bird-dog' && c.id === 'arm' ? 'reach' : WHAT[c.id];
/** 量出來的角度：{ at（關節在哪）, ref（從哪個方向量起，度）, deg（幾度）, side（往哪一邊轉，1 或 -1）, from、to（兩段的另一頭）} */
export function measure(m, j) {
  if (m === 'line' && j.ankle2 && !j.hip2) { const a = measure('line', { ...j, ankle2: null }), b = measure('line', { ...j, ankle: j.ankle2, ankle2: null }); return a.deg >= b.deg ? a : b; }   // 登山者：看撐著地、伸直的那隻腳
  const [o, f, t] = ANGLE[m], at = j[o], to = j[t], from = f === 'up' ? [at[0], at[1] + 10] : f === 'down' ? [at[0], at[1] - 10] : j[f];
  if (!at || !to || !from) return null;
  const a = Math.atan2(from[1] - at[1], from[0] - at[0]) / TAU; let d = Math.atan2(to[1] - at[1], to[0] - at[0]) / TAU - a; d -= 360 * Math.round(d / 360);
  return { at, from, to, ref: a, deg: Math.abs(d), side: d < 0 ? -1 : 1 };
}
/** 有沒有在標準裡面（量一整圈的誤差不算，差不到半度當成有） */
export const inside = (c, deg) => (c.min == null || deg >= c.min - .5) && (c.max == null || deg <= c.max + .5);

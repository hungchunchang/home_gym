// 人物有多壯：照訓練紀錄算四個部位（腿、胸、背、手臂）的 1–5 分，中間也有小數，所以每次破自己的最佳都會長一點。整個部位停下來超過三週會慢慢消風（見下面 KEEP_DAYS），再練到那個重量就長回來。
//   有常模的動作（臥推、腿推、深蹲、硬舉）：推估最大重量 ÷ 體重，跟同年齡、同性別的人比。要知道性別、出生年、體重
//   沒有常模的（划船、彎舉、伏地挺身、啞鈴…）：跟自己第一次的紀錄比，變成兩倍就是第 3 級，最多到第 3 級
// 五級是什麼：1 剛開始；2 一般人的中間；3 一般人的前 20%；4 健力比賽選手的中間；5 健力比賽選手的前 10%
// 出處：
//   臥推的 2、3 級：Cooper Institute 2013（7,180 人）的第 50、80 百分位。第 80 見 ACE 的臥推評估表，第 50 見 fitnessnorms.com
//   腿推的 2、3、4 級：ACSM's Resource Manual（Roitman 2001）轉載的表，第 40 和 60 百分位的中間、第 80、第 90；沒有第 5 級的數字
//   4、5 級：van den Hoek 等 2024（80 萬筆健力比賽成績）第 50、90 百分位，doi 10.1016/j.jsams.2024.07.005
//   深蹲、硬舉的 2、3 級：沒有一般人的常模。3 用上面那份選手的第 10 百分位，2 是它的八成，這是自己估的
// 改了要跑 node person/embed.mjs，寫進 運動筆記.html 的 const PERSON。
export const PARTS = ['leg', 'chest', 'back', 'arm'];
export const NORM_SRC = [
  ['Cooper Institute 2013', 'https://contentcdn.eacefitness.com/assets/certification/ace-answers/forms/pt/38_Bench-Press_Assessment_Protocol.pdf'],
  ['Roitman 2001', 'http://www.professortrujillo.com/uploads/1/8/2/4/18248683/powers6_lab_04-1.pdf'],
  ['van den Hoek et al. 2024', 'https://doi.org/10.1016/j.jsams.2024.07.005'],
  ['McMaster et al. 2013', 'https://doi.org/10.1007/s40279-013-0031-3'],
  ['Bosquet et al. 2013', 'https://doi.org/10.1111/sms.12047'],
  ['Yang et al. 2022', 'https://doi.org/10.1123/japa.2020-0493'],
  ['Halonen et al. 2024', 'https://doi.org/10.1111/sms.14739'],
];
/* 一般人：到幾歲（含）→ [第 2 級, 第 3 級, （腿推）第 4 級]，都是體重的幾倍 */
const PEOPLE = {
  bench: { m: [[19, 1.125, 1.34], [29, 1.06, 1.32], [39, .93, 1.12], [49, .84, 1], [59, .75, .9], [200, .68, .82]], f: [[19, .615, .77], [29, .65, .8], [39, .57, .7], [49, .52, .62], [59, .46, .55], [200, .45, .54]] },
  legpress: { m: [[29, 1.9, 2.13, 2.27], [39, 1.71, 1.93, 2.07], [49, 1.625, 1.82, 1.91], [59, 1.52, 1.71, 1.79], [200, 1.435, 1.62, 1.72]], f: [[29, 1.435, 1.68, 1.81], [39, 1.27, 1.47, 1.6], [49, 1.18, 1.37, 1.47], [59, 1.045, 1.25, 1.36], [200, .985, 1.18, 1.31]] },
};
/* 健力比賽選手：到幾歲 → 第 10、50、90 百分位 */
const LIFTERS = {
  squat: { f: [[17, 1.01, 1.45, 1.95], [35, 1.23, 1.72, 2.26], [59, 1.01, 1.51, 2.05], [79, .72, 1.17, 1.65], [200, .29, .67, 1.01]], m: [[17, 1.32, 1.92, 2.5], [35, 1.75, 2.28, 2.83], [59, 1.48, 2.03, 2.58], [79, 1.04, 1.62, 2.16], [200, .52, 1.11, 1.72]] },
  bench: { f: [[17, .56, .81, 1.14], [35, .67, .96, 1.35], [59, .62, .9, 1.28], [79, .49, .72, 1.04], [200, .41, .55, .92]], m: [[17, .85, 1.24, 1.63], [35, 1.19, 1.56, 1.96], [59, 1.13, 1.51, 1.92], [79, .88, 1.23, 1.6], [200, .61, .93, 1.31]] },
  deadlift: { f: [[17, 1.26, 1.76, 2.3], [35, 1.49, 2.06, 2.66], [59, 1.32, 1.88, 2.51], [79, 1.11, 1.6, 2.19], [200, .61, 1.16, 1.68]], m: [[17, 1.61, 2.28, 2.9], [35, 2.03, 2.63, 3.25], [59, 1.75, 2.34, 2.98], [79, 1.42, 2.02, 2.64], [200, .96, 1.5, 2.3]] },
};
const row = (t, sex, age) => t[sex].find(r => age <= r[0]);
/** 第 2、3、4、5 級是體重的幾倍（腿推沒有第 5 級）；沒有這個動作的常模回 null。
    未滿 18 歲的臥推，4、5 級照成人選手：國中、高中選手的中間比一般人（那份表把 19 歲以下算在一起）的前 20% 還低 */
export function levelsOf(lift, sex, age) {
  if (!['f', 'm'].includes(sex) || !(age >= 5)) return null;
  if (lift === 'legpress') return row(PEOPLE.legpress, sex, age).slice(1);
  const L = LIFTERS[lift]; if (!L) return null;
  const [, p10, p50, p90] = row(L, sex, lift === 'bench' ? Math.max(18, age) : age), low = lift === 'bench' ? row(PEOPLE.bench, sex, age).slice(1) : [p10 * .8, p10];
  return [...low, p50, p90];
}
/** 倍數 → 分數（1–5）：第 2 級的四成以下是 1，級和級中間照比例 */
export function scoreOf(r, lv) {
  const at = [lv[0] * .4, ...lv];
  if (r <= at[0]) return 1;
  for (let i = 1; i < at.length; i++) if (r < at[i]) return i + (r - at[i - 1]) / (at[i] - at[i - 1]);
  return at.length;
}
/** 跟自己第一次比：兩倍是 3，最多 3 */
export const selfScore = (v, first) => Math.min(3, 1 + 2 * Math.log2(Math.max(1, v / first)));
/** 推估最大重量（Epley）。下數多的時候這個公式會估太高：跟別人比的只算到 12 下 */
export const max1 = (kg, reps, cap = 12) => (reps <= 1 ? kg : kg * (1 + Math.min(reps, cap) / 30));

/* 停練會消風。照文獻：
 *   停 3 週以內力量維持得住，之後才開始掉；選手平均停 7.2 週掉 14.5%（McMaster 等 2013，doi 10.1007/s40279-013-0031-3）。
 *     這裡照這兩個數字定：前 21 天不掉，之後每週剩 96.3%（3 週後再過 4.2 週剛好掉 14.5%）。這條線是自己從那兩個平均數推的，不是論文裡的公式
 *   停越久掉越多（Bosquet 等 2013，103 篇研究的統合分析，doi 10.1111/sms.12047）；65 歲以上掉得比較多，但摘要沒有給數字，這裡沒有另外算
 *   停練以後力量還是比開始訓練以前高（Yang 等 2022，doi 10.1123/japa.2020-0493）：所以不會掉到比自己第一次的紀錄還低
 *   停 10 週掉的，回來練 5 週就長回來（Halonen 等 2024，doi 10.1111/sms.14739）：這裡不另外算，再做到那個重量就回來了
 * 算的是「這個部位沒有練的日子」：有在練胸，以前臥推的最佳就不會掉；整個部位停下來超過 21 天，多出來的天數才算 */
export const KEEP_DAYS = 21, KEEP_WEEK = Math.pow(1 - .145, 1 / 4.2);
const dayNo = d => Math.round(Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5);
/** 停了幾天（扣掉不會掉的 21 天）→ 還剩幾成 */
export const kept = days => Math.pow(KEEP_WEEK, Math.max(0, days) / 7);

/**
 * 四個部位現在幾分。
 *   logs   訓練紀錄（只看 status 是 done 的；順序不限）
 *   infoOf (那一筆的動作) → { group（算同一個動作的鑰匙）, name, lift（bench／legpress／squat／deadlift，沒有就不給）, parts: [[部位, 比重 0–1], …] }，不算的回 null
 *   sex 'f'／'m'、birth 出生年、kgAt(日期) → 體重；少一樣就都跟自己比
 *   today 'YYYY-MM-DD'：算到哪一天（沒給就是最後一筆紀錄那天，也就是不算最後一次之後停了多久）
 * 回傳 { leg, chest, back, arm }，每一個是 { score, level, peak, top, rest }；peak 是沒有消風的話會是幾分（比 score 大就是消風了）；rest 是這個部位到 today 已經幾天沒練（沒練過是 null）；
 *   top 是撐起這個分數的那個動作：
 *   { name, group, kind（weight／reps／time）, value（現在大約：推估最大公斤、下數、秒數，停練掉的已經扣掉）, best（這個動作做到過最多的；比 value 大就是消風了）,
 *     first, date, norm（第 2 級起的公斤數，跟自己比的是 null）, w }；還沒有紀錄是 null
 */
export function strength({ logs, infoOf, sex, birth, kgAt, today }) {
  const out = Object.fromEntries(PARTS.map(p => [p, { score: 1, level: 1, peak: 1, top: null, rest: null }])), seen = new Map(), peak = new Map(), recs = [], days = Object.fromEntries(PARTS.map(p => [p, new Set()]));
  const list = [...logs].filter(l => l && l.status === 'done' && Array.isArray(l.items) && /^\d{4}-\d\d-\d\d/.test(l.date || '')).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : String(a.startedAt || '') < String(b.startedAt || '') ? -1 : 1));
  for (const l of list) for (const it of l.items) {
    if (!it || it.unnamed || it.skipped || !Array.isArray(it.sets) || !it.sets.length) continue;
    const info = infoOf(it); if (!info || !info.parts.length) continue;
    const best = { weight: 0, reps: 0, time: 0 }; let raw = 0;
    for (const x of it.sets) {
      if (!x || x.warm) continue;
      const kg = Number(x.weightKg) || 0, reps = Number(x.reps) || 0, sec = Number(x.durationSec) || 0;
      if (kg > 0 && reps > 0) { best.weight = Math.max(best.weight, max1(kg, reps, 30)); raw = Math.max(raw, max1(kg, reps)); }
      else if (reps > 0) best.reps = Math.max(best.reps, reps);
      else if (sec > 0 && !kg) best.time = Math.max(best.time, sec);
    }
    for (const kind of ['weight', 'reps', 'time']) {
      const v = best[kind]; if (!v) continue;
      const id = info.group + '|' + kind; if (!seen.has(id)) seen.set(id, v);
      const kg = kind === 'weight' && info.lift && birth && kgAt ? kgAt(l.date) : 0, lv = kg > 0 ? levelsOf(info.lift, sex, Number(l.date.slice(0, 4)) - birth) : null;
      for (const [part] of info.parts) days[part].add(dayNo(l.date));
      peak.set(id, Math.max(peak.get(id) || 0, lv ? raw : v));
      recs.push({ info, kind, id, v, raw, first: seen.get(id), kg, lv, date: l.date });
    }
  }
  const end = today ? dayNo(today) : list.length ? dayNo(list[list.length - 1].date) : 0, when = {};
  for (const p of PARTS) { when[p] = [...days[p]].filter(d => d <= end).sort((a, b) => a - b); if (when[p].length) out[p].rest = end - when[p][when[p].length - 1]; }
  /* 從那一天到 today，這個部位沒練、又超過 21 天的日子一共幾天 */
  const idle = (part, d0) => { const t = when[part]; let n = 0, at = d0; for (const d of t) { if (d <= d0) continue; n += Math.max(0, d - at - KEEP_DAYS); at = d; } return n + Math.max(0, end - at - KEEP_DAYS); };
  for (const r of recs) {
    if (dayNo(r.date) > end) continue;
    for (const [part, w] of r.info.parts) {
      const k = kept(idle(part, dayNo(r.date))), now = Math.max(Math.min(r.first, r.v), r.v * k);
      let score = selfScore(now, r.first), norm = null, value = now, full = selfScore(r.v, r.first);
      if (r.lv) { const s = scoreOf(r.raw * (now / r.v) / r.kg, r.lv); if (s >= score) { score = s; norm = r.lv.map(x => x * r.kg); value = r.raw * (now / r.v); } full = Math.max(full, scoreOf(r.raw / r.kg, r.lv)); }
      const sc = 1 + (score - 1) * w, o = out[part]; o.peak = Math.max(o.peak, 1 + (full - 1) * w);
      if (!o.top || sc > o.score || (sc === o.score && w > o.top.w)) Object.assign(o, { score: sc, level: Math.floor(sc + 1e-9), top: { name: r.info.name, group: r.info.group, kind: r.kind, value, best: Math.max(value, norm ? peak.get(r.id) : r.v), first: r.first, date: r.date, norm, w } });
    }
  }
  return out;
}
/** 分數 → 畫圖用的 0–1 */
export const muscle = st => Object.fromEntries(PARTS.map(p => [p, (st[p].score - 1) / 4]));
/** 哪些部位長大了（兩次算出來的比）：[[部位, 以前幾級, 現在幾級], …] */
export const grown = (a, b) => PARTS.filter(p => b[p].score - a[p].score > .004).map(p => [p, a[p].level, b[p].level]);

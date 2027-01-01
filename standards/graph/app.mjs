// 關係圖在 App 裡要用的那一小塊（運動筆記.html 的 STD.graph）。standards/embed.mjs 會把它跟動作標準一起寫進網頁，
// 「網頁裡的跟資料一樣」的檢查（embed.mjs --check、cli/test/standards.test.mjs）也連這一塊一起比。
// 只放畫面會用到的欄位（整個資料夾有 560 篇研究、三千多列數字，畫面用不到的不放）：
//   regions  七個部位在畫面上的順序（頸沒有自己的一塊，所以不在裡面）
//   muscles  id、zh、en、region
//   moves    id、zh、en、gear、pose、main、assist、level（第幾階，從 0 算：最長的前置鏈，skip 的那幾條不算）、
//            key（同義詞表那一列，有才寫）、lib（動作庫的 id，有才寫）
//   steps    easy、hard、why、skip（有才寫）、refs（這一階在畫面上列的研究 id：不重複，最多 REFS 篇，沒有就不寫）
//   studies  只放 steps 列出來的：id → [「第一作者 年份」, 網址]（網址不是 https:// 開頭的不放）
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { WHYS } from './build.mjs';

const json = f => JSON.parse(readFileSync(fileURLToPath(new URL(f, import.meta.url)), 'utf8'));
export const REGIONS = ['胸', '肩', '手臂', '背', '核心', '髖臀', '腿'];
export const REFS = 2;
/* 「Kim & Jeon」「Burnett A, Beard A, Netto K」「Scattone Silva et al.」→ 第一作者的姓：Kim、Burnett、Scattone Silva */
export const firstAuthor = s => String(s).replace(/ et al\.?$/, '').replace(/ &.*$/, '').replace(/,.*$/, '').replace(/ [A-Z]{1,3}$/, '');
/* 第幾階：前面最長有幾階（skip 的那幾條是跳階，不算） */
export function levels(moves, steps) {
  const prev = new Map(moves.map(m => [m.id, []])), lv = new Map();
  for (const s of steps) if (!s.skip) prev.get(s.hard).push(s.easy);
  const of = (id, path = new Set()) => {
    if (lv.has(id)) return lv.get(id);
    if (path.has(id)) throw new Error(`進退階繞了一圈：${[...path, id].join(' → ')}`);
    path.add(id);
    const v = prev.get(id).reduce((a, p) => Math.max(a, of(p, path) + 1), 0);
    path.delete(id); lv.set(id, v); return v;
  };
  for (const m of moves) of(m.id);
  return lv;
}
export function appGraph(d = { moves: json('moves.json'), muscles: json('muscles.json'), steps: json('steps.json'), studies: json('studies.json') }) {
  const mus = new Map(d.muscles.map(u => [u.id, u])), ids = new Set(d.moves.map(m => m.id)), study = new Map(d.studies.map(x => [x.id, x]));
  for (const m of d.moves) {
    for (const u of [...m.main, ...m.assist]) if (!mus.has(u)) throw new Error(`${m.id}：沒有「${u}」這塊肌肉`);
    if (!m.main.length || !REGIONS.includes(mus.get(m.main[0]).region)) throw new Error(`${m.id}：第一塊主要肌肉要在七個部位裡（${REGIONS.join('、')}）`);
  }
  for (const s of d.steps) {
    if (!ids.has(s.easy) || !ids.has(s.hard)) throw new Error(`${s.id}：沒有「${ids.has(s.easy) ? s.hard : s.easy}」這個動作`);
    if (!(s.why in WHYS)) throw new Error(`${s.id}：沒有「${s.why}」這種難在哪裡`);
  }
  const lv = levels(d.moves, d.steps), used = new Map();
  const steps = d.steps.map(s => {
    const refs = [...new Set((s.refs || []).map(r => r.study))].filter(id => study.has(id) && /^https:\/\//.test(study.get(id).url || '')).slice(0, REFS);
    for (const id of refs) used.set(id, [`${firstAuthor(study.get(id).authors)} ${study.get(id).year}`, study.get(id).url]);
    return { easy: s.easy, hard: s.hard, why: s.why, ...(s.skip ? { skip: true } : {}), ...(refs.length ? { refs } : {}) };
  });
  return {
    regions: REGIONS,
    muscles: d.muscles.map(u => ({ id: u.id, zh: u.zh, en: u.en, region: u.region })),
    moves: d.moves.map(m => ({ id: m.id, zh: m.zh, en: m.en, gear: m.gear, pose: m.pose, main: m.main, assist: m.assist, level: lv.get(m.id), ...(m.key ? { key: m.key } : {}), ...(m.lib && m.lib.length ? { lib: m.lib } : {}) })),
    steps,
    studies: Object.fromEntries([...used].sort((a, b) => (a[0] < b[0] ? -1 : 1))),
  };
}
/* 寫進網頁的樣子：一列一筆，好看得出哪裡改了 */
export function appGraphText(g = appGraph()) {
  const row = o => JSON.stringify(o), rows = list => list.map(row).join(',\n');
  return `{ regions: ${row(g.regions)}, muscles: [\n${rows(g.muscles)}\n], moves: [\n${rows(g.moves)}\n], steps: [\n${rows(g.steps)}\n], studies: {\n${Object.entries(g.studies).map(([k, v]) => `${row(k)}: ${row(v)}`).join(',\n')}\n} }`;
}

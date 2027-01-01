// 把動作標準放進 運動筆記.html 的 const STD（網頁從硬碟直接打開也要能用，所以整份放在網頁裡）。
// 關係圖要用的那一小塊（standards/graph/app.mjs）也在裡面：STD.graph。
//   node standards/embed.mjs           先檢查資料，沒問題就寫進網頁
//   node standards/embed.mjs --check   網頁裡的跟 standards/ 不一樣就結束碼 1
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load, problems } from './check.mjs';
import { load as graphLoad, problems as graphProblems } from './graph/build.mjs';
import { appGraph, appGraphText } from './graph/app.mjs';

const file = f => fileURLToPath(new URL(f, import.meta.url));
export const PAGE = file('../運動筆記.html');
const code = f => readFileSync(file(f), 'utf8').replace(/^import .*\n/gm, '').replace(/^export /gm, '').replace(/\n+$/, '');
/* 網頁只要看得到的：標準、教學重點、出處（文獻說了什麼、還不知道什麼在 overview.md）。
   每一項標準、每一條教學重點是哪幾篇（checks[].src、tsrc，跟 teach 同一個順序）；
   出處：t 短名稱、a 作者、y 年、ti 篇名、url（有 DOI 的是 https://doi.org/…）、k 不是期刊論文的（check.mjs 的 KIND）、pub 期刊版的 DOI */
export function pageData({ sources, moves, extra = [], ladder = { moves: {}, steps: [] }, norms = [], catalog = {} }) {
  const ids = x => [...new Set((x.refs || []).map(r => r.src))];
  const used = m => [...new Set([...m.checks, ...(m.teach || [])].flatMap(ids))];
  return {
    moves: moves.map(m => ({
      id: m.id, keys: m.keys || [], ...(m.camera === 'front' ? { camera: 'front' } : {}),   // camera：鏡頭評分要從正面拍的（沒寫是側面）
      checks: m.checks.map(c => ({ id: c.id, zh: c.zh, at: c.at, unit: c.unit, min: c.min, max: c.max, use: c.use, ...(c.personal ? { fn: c.personal.fn, ok: c.personal.ok, me: c.personal.zh } : {}), ...(ids(c).length ? { src: ids(c) } : {}) })),
      teach: (m.teach || []).map(t => t.zh), tsrc: (m.teach || []).map(ids), src: used(m),
    })),
    extra: Object.fromEntries(extra.map(e => [e.id, ids(e)])),   // 動作以外的標準（extra.json）是哪幾篇
    norms: Object.fromEntries(norms.map(n => [n.id, { f: n.f, m: n.m }])),   // 身體檢定的常模（norms.json）
    ladder: { moves: ladder.moves, steps: ladder.steps.map(s => ({ easy: s.easy, hard: s.hard, why: s.why, basis: s.basis, ...(ids(s).length ? { src: ids(s) } : {}) })) },   // 簡單一點、難一點（ladder.json）
    catalog,   // 動作庫的哪一筆用哪個示範（catalog.json）
    sources: Object.fromEntries(Object.entries(sources).map(([id, s]) => [id, { t: `${s.authors} ${s.year}`, url: s.url, a: s.authors, y: s.year, ti: s.title, ...(s.kind ? { k: s.kind } : {}), ...(s.pub ? { pub: s.pub } : {}) }])),
  };
}
export function blockText(data = load(), graph = appGraph()) {
  const d = pageData(data), row = o => JSON.stringify(o);
  return `const STD = (() => {\n${code('model.mjs')}\n\n${code('poses.mjs')}\n\n${code('variants.mjs')}\n\nconst { LIBRARY, LIB_MOVES } = (() => {\n${code('library.mjs')}\nreturn { LIBRARY, LIB_MOVES }; })();\n\nconst { MOTION, frames, secOf } = (() => {\n${code('motion.mjs')}\nreturn { MOTION, frames, secOf }; })();\n\nconst TRACK = (() => {\n${code('track.mjs')}\nreturn { lines, measure, inside, whatOf }; })();\n\nconst MOVES = [\n${d.moves.map(row).join(',\n')}\n];\nconst SOURCES = {\n${Object.entries(d.sources).map(([k, v]) => `${row(k)}: ${row(v)}`).join(',\n')}\n};\nconst EXTRA = ${row(d.extra)};\nconst NORMS = {\n${Object.entries(d.norms).map(([k, v]) => `${row(k)}: ${row(v)}`).join(',\n')}\n};\nconst LADDER = { moves: {\n${Object.entries(d.ladder.moves).map(([k, v]) => `${row(k)}: ${row(v)}`).join(',\n')}\n}, steps: [\n${d.ladder.steps.map(row).join(',\n')}\n] };\nconst CATALOG = ${row(d.catalog)};\nconst GRAPH = ${appGraphText(graph)};\nreturn { MOVES, SOURCES, EXTRA, NORMS, LADDER, CATALOG, graph: GRAPH, POSES: { ...POSES, ...VARIANTS, ...LIBRARY }, MOTION, frames, secOf, TRACK, GENERAL, SQUAT_LOAD, fullBody, byHeight, angle, squatLean, splitStep, benchGrip, narrowGrip, pulldownGrip };\n})();\n`;
}
/* 網頁裡那一段的位置：從 const STD = 到它自己的 })(); */
export function blockSpan(html) {
  const i = html.indexOf('\nconst STD = (() => {\n') + 1, j = html.indexOf('\n})();\n', i);
  if (i <= 0 || j < 0) throw new Error('網頁裡找不到 const STD');
  return [i, j + '\n})();\n'.length];
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = load(), bad = [...problems(d), ...graphProblems(graphLoad())];
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const html = readFileSync(PAGE, 'utf8'), [i, j] = blockSpan(html), text = blockText(d);
  if (process.argv.includes('--check')) {
    const same = html.slice(i, j) === text;
    console.log(same ? '網頁裡的動作標準跟 standards/ 一樣' : '網頁裡的動作標準跟 standards/ 不一樣：跑 node standards/embed.mjs');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(PAGE, html.slice(0, i) + text + html.slice(j));
  console.log(`寫好網頁裡的動作標準：${d.moves.length} 個動作；關係圖：${appGraph().moves.length} 個動作`);
}

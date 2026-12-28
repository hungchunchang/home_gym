// 把動作標準放進 運動筆記.html 的 const STD（網頁從硬碟直接打開也要能用，所以整份放在網頁裡）。
//   node standards/embed.mjs           先檢查資料，沒問題就寫進網頁
//   node standards/embed.mjs --check   網頁裡的跟 standards/ 不一樣就結束碼 1
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { load, problems } from './check.mjs';

const file = f => fileURLToPath(new URL(f, import.meta.url));
export const PAGE = file('../運動筆記.html');
const code = f => readFileSync(file(f), 'utf8').replace(/^import .*\n/gm, '').replace(/^export /gm, '').replace(/\n+$/, '');
/* 網頁只要看得到的：標準、教學重點、出處（文獻說了什麼、還不知道什麼在 overview.md） */
export function pageData({ sources, moves }) {
  const used = m => [...new Set([...m.checks, ...(m.teach || [])].flatMap(x => (x.refs || []).map(r => r.src)))];
  return {
    moves: moves.map(m => ({
      id: m.id, keys: m.keys || [], ...(m.camera === 'front' ? { camera: 'front' } : {}),   // camera：鏡頭評分要從正面拍的（沒寫是側面）
      checks: m.checks.map(c => ({ id: c.id, zh: c.zh, at: c.at, unit: c.unit, min: c.min, max: c.max, use: c.use, ...(c.personal ? { fn: c.personal.fn, ok: c.personal.ok, me: c.personal.zh } : {}) })),
      teach: (m.teach || []).map(t => t.zh), src: used(m),
    })),
    sources: Object.fromEntries(Object.entries(sources).map(([id, s]) => [id, { t: `${s.authors} ${s.year}`, url: s.url }])),
  };
}
export function blockText(data = load()) {
  const d = pageData(data), row = o => JSON.stringify(o);
  return `const STD = (() => {\n${code('model.mjs')}\n\n${code('poses.mjs')}\n\nconst MOVES = [\n${d.moves.map(row).join(',\n')}\n];\nconst SOURCES = {\n${Object.entries(d.sources).map(([k, v]) => `${row(k)}: ${row(v)}`).join(',\n')}\n};\nreturn { MOVES, SOURCES, POSES, GENERAL, SQUAT_LOAD, fullBody, byHeight, angle, squatLean, splitStep, benchGrip, narrowGrip, pulldownGrip };\n})();\n`;
}
/* 網頁裡那一段的位置：從 const STD = 到它自己的 })(); */
export function blockSpan(html) {
  const i = html.indexOf('\nconst STD = (() => {\n') + 1, j = html.indexOf('\n})();\n', i);
  if (i <= 0 || j < 0) throw new Error('網頁裡找不到 const STD');
  return [i, j + '\n})();\n'.length];
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = load(), bad = problems(d);
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const html = readFileSync(PAGE, 'utf8'), [i, j] = blockSpan(html), text = blockText(d);
  if (process.argv.includes('--check')) {
    const same = html.slice(i, j) === text;
    console.log(same ? '網頁裡的動作標準跟 standards/ 一樣' : '網頁裡的動作標準跟 standards/ 不一樣：跑 node standards/embed.mjs');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(PAGE, html.slice(0, i) + text + html.slice(j));
  console.log(`寫好網頁裡的動作標準：${d.moves.length} 個動作`);
}

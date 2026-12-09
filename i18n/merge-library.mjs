// 動作庫的翻譯（日文名稱 ja、中文和日文的做法 zhSteps、jaSteps）併進 圖示/動作庫.js，再把網頁裡內建的那一份換成新的。
//   node i18n/merge-library.mjs <翻譯的資料夾>   資料夾裡的 *.json 都是 { 動作代號: { ja, zhSteps, jaSteps } }；先全部檢查過，有錯就不寫
//   node i18n/merge-library.mjs --check          只檢查網頁內建的那一份是不是跟 圖示/動作庫.js 一致
// 網頁內建的那一份（沒有「圖示」資料夾時用）只放名稱：做法的翻譯有一百多萬字，不塞進網頁；那時做法顯示英文原文。
import { readFileSync, writeFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { PAGE } from './keys.mjs';

export const LIB = fileURLToPath(new URL('../圖示/動作庫.js', import.meta.url));
const HEAD = 'window.EX_CATALOG = ';
const FIELDS = ['id', 'zh', 'en', 'ja', 'lv', 'eq', 'cat', 'pm', 'sm', 'steps', 'zhSteps', 'jaSteps'];

const ordered = x => Object.fromEntries(FIELDS.filter(k => x[k] !== undefined).map(k => [k, x[k]]));
export function readLib(src) {
  const a = src.indexOf(HEAD), b = src.lastIndexOf('};');
  if (a < 0 || b < a) throw new Error('圖示/動作庫.js 的格式不對');
  return JSON.parse(src.slice(a + HEAD.length, b + 1));
}
/* 動作庫.js 的寫法：開頭的說明、labels 和 links 各一行，items 一個動作一行 */
export function libText(src, cat) {
  const a = src.indexOf('"items": [\n');
  if (a < 0) throw new Error('圖示/動作庫.js 找不到 "items": [');
  const items = cat.items.map(x => JSON.stringify(ordered(x))).join(',\n');
  return src.slice(0, a) + '"items": [\n' + items + '\n]\n};\n';
}
/* 網頁內建的那一份：跟檔案一樣，只是少了做法的翻譯 */
export const builtinOf = cat => JSON.stringify({ ...cat, items: cat.items.map(({ zhSteps, jaSteps, ...x }) => ordered(x)) });
export function builtinSpan(html) {
  const tag = '<script type="application/json" id="cat-builtin">', i = html.indexOf(tag), j = html.indexOf('</script>', i);
  if (i < 0 || j < 0) throw new Error('網頁裡找不到 cat-builtin');
  return [i + tag.length, j];
}
export function check(tr, cat) {
  const bad = [], byId = new Map(cat.items.map(x => [x.id, x]));
  const strs = (a, n) => Array.isArray(a) && a.length === n && a.every(t => typeof t === 'string' && t.trim());
  for (const [id, t] of Object.entries(tr)) {
    const x = byId.get(id);
    if (!x) { bad.push(`動作庫沒有「${id}」`); continue; }
    if (typeof t.ja !== 'string' || !t.ja.trim()) bad.push(`${id}：ja 是空的`);
    for (const k of ['zhSteps', 'jaSteps']) if (!strs(t[k], x.steps.length)) bad.push(`${id}：${k} 要是 ${x.steps.length} 句（跟 steps 一樣多），而且不能是空的`);
  }
  for (const id of byId.keys()) if (!(id in tr)) bad.push(`「${id}」還沒翻`);
  return bad;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const src = readFileSync(LIB, 'utf8'), cat = readLib(src), html = readFileSync(PAGE, 'utf8'), [i, j] = builtinSpan(html);
  if (process.argv.includes('--check')) {
    const same = html.slice(i, j) === builtinOf(cat);
    console.log(same ? '網頁內建的動作庫跟 圖示/動作庫.js 一致' : '網頁內建的動作庫跟 圖示/動作庫.js 不一樣：跑 node i18n/merge-library.mjs <翻譯的資料夾>，或把檔案改回來');
    process.exit(same ? 0 : 1);
  }
  const dir = process.argv[2];
  if (!dir) { console.log('用法：node i18n/merge-library.mjs <翻譯的資料夾>'); process.exit(2); }
  const tr = {};
  for (const f of readdirSync(dir).filter(f => f.endsWith('.json')).sort()) {
    const o = JSON.parse(readFileSync(join(dir, f), 'utf8'));
    for (const [id, t] of Object.entries(o)) { if (id in tr) { console.log(`「${id}」在兩個檔案裡都有（${f}）`); process.exit(1); } tr[id] = t; }
  }
  const bad = check(tr, cat);
  if (bad.length) { console.log(bad.slice(0, 40).join('\n') + (bad.length > 40 ? `\n…還有 ${bad.length - 40} 個` : '')); process.exit(1); }
  for (const x of cat.items) { const t = tr[x.id]; x.ja = t.ja.trim(); x.zhSteps = t.zhSteps.map(s => s.trim()); x.jaSteps = t.jaSteps.map(s => s.trim()); }
  writeFileSync(LIB, libText(src, cat));
  writeFileSync(PAGE, html.slice(0, i) + builtinOf(cat) + html.slice(j));
  console.log(`併好 ${cat.items.length} 個動作的翻譯：圖示/動作庫.js、網頁內建的那一份（只有名稱）`);
}

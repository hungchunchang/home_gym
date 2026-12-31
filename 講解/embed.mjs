// 把補寫的系統講解（extra.json）放進 運動筆記.html 的 <script id="how-extra">（網頁從硬碟直接打開也要能用，所以整份放在網頁裡）。
//   node 講解/embed.mjs           先檢查資料，沒問題就寫進網頁
//   node 講解/embed.mjs --check   網頁裡的跟 extra.json 不一樣就結束碼 1
// extra.json 一筆是一個動作：n 是它的名稱（哪一種語言都可以，照名稱對到使用者的動作），
//   zh／en／ja 是做法（三種語言步數一樣；每個人做都一樣的做法，不寫某一次的組數、重量、成績），
//   或是 cat：動作庫（圖示/動作庫.js）裡同一個動作的代號，做法就用那一筆的。
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = f => fileURLToPath(new URL(f, import.meta.url)), PAGE = file('../運動筆記.html');
const OPEN = '<script type="application/json" id="how-extra">', SHUT = '</script>';
export const load = () => JSON.parse(readFileSync(file('extra.json'), 'utf8'));
export function catalogIds() { const s = readFileSync(file('../圖示/動作庫.js'), 'utf8'); return new Set(JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1)).items.map(x => x.id)); }
export function problems(list, ids = catalogIds()) {
  const bad = [], seen = new Set(), norm = n => String(n).toLowerCase().replace(/\s+/g, '');
  list.forEach((x, i) => {
    const at = `第 ${i + 1} 筆（${(x.n || [])[0] || '沒有名稱'}）`;
    if (!Array.isArray(x.n) || !x.n.length || x.n.some(n => typeof n !== 'string' || !n.trim())) bad.push(`${at}：n 要是名稱的清單`);
    for (const n of x.n || []) { if (seen.has(norm(n))) bad.push(`${at}：名稱「${n}」重複了`); seen.add(norm(n)); }
    if (x.cat != null) { if (!ids.has(x.cat)) bad.push(`${at}：動作庫沒有 ${x.cat}`); if (x.zh || x.en || x.ja) bad.push(`${at}：有 cat 就不用再寫做法`); return; }
    for (const l of ['zh', 'en', 'ja']) if (!Array.isArray(x[l]) || !x[l].length || x[l].some(t => typeof t !== 'string' || !t.trim())) bad.push(`${at}：${l} 要有做法`);
    if (new Set(['zh', 'en', 'ja'].map(l => (x[l] || []).length)).size > 1) bad.push(`${at}：三種語言的步數不一樣`);
    if (/<\/script/i.test(JSON.stringify(x))) bad.push(`${at}：不能有 </script`);
  });
  return bad;
}
export const blockText = list => `${OPEN}[\n${list.map(x => JSON.stringify(x)).join(',\n')}\n]${SHUT}`;
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const list = load(), bad = problems(list);
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  const html = readFileSync(PAGE, 'utf8'), i = html.indexOf(OPEN), j = html.indexOf(SHUT, i), text = blockText(list);
  if (i < 0 || j < 0) { console.error('網頁裡找不到 how-extra'); process.exit(1); }
  if (process.argv.includes('--check')) {
    const same = html.slice(i, j + SHUT.length) === text;
    console.log(same ? '網頁裡補寫的講解跟 講解/extra.json 一樣' : '網頁裡補寫的講解跟 講解/extra.json 不一樣：跑 node 講解/embed.mjs');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(PAGE, html.slice(0, i) + text + html.slice(j + SHUT.length));
  console.log(`寫好網頁裡補寫的講解：${list.length} 筆`);
}

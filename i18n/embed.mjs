// 把 i18n/en.json、i18n/ja.json（翻譯的正本）放進 運動筆記.html 的 const I18N（網頁從硬碟直接打開也要能用，所以整份放在網頁裡）。
// 要翻的字是 i18n/zh.json（$t 的字）加上 i18n/data.json（抄過來那幾段的字，$c 用）；先跑 node i18n/keys.mjs 更新這兩份。
//   node i18n/embed.mjs           檢查翻譯齊不齊，齊了就寫進網頁
//   node i18n/embed.mjs --check   網頁裡的表跟 en.json、ja.json 不一樣（或翻譯不齊）就結束碼 1
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { PAGE, ZH, DATA, mainScript, holes } from './keys.mjs';

export const LANGS = ['en', 'ja'];
export const TABLE = lang => fileURLToPath(new URL(`./${lang}.json`, import.meta.url));
/* 這幾個英文故意是空的：品牌的第二段（英文只寫 HomeGym）、量詞（英文的數字後面不加） */
export const EMPTY_OK = { en: new Set(['家裡健身', ' 日', '個', '則', '都']), ja: new Set() };

/* 翻譯有沒有問題：缺的、多的、空的、{名稱} 不一樣的 */
export function problems(keys, tables) {
  const out = [], want = new Set(keys);
  for (const lang of LANGS) {
    const T = tables[lang];
    for (const k of keys) {
      if (!(k in T)) { out.push(`${lang}：還沒翻「${k}」`); continue; }
      const v = T[k];
      if (typeof v !== 'string') out.push(`${lang}：「${k}」不是字串`);
      else if (!v.trim() && !EMPTY_OK[lang].has(k) && k.trim()) out.push(`${lang}：「${k}」是空的`);
      else if (holes(v).join() !== holes(k).join()) out.push(`${lang}：「${k}」的 {名稱} 不一樣`);
    }
    for (const k of Object.keys(T)) if (!want.has(k)) out.push(`${lang}：「${k}」網頁已經不用了`);
  }
  return out;
}
/* 照樣子拆的那幾句（$c 用）：有 {名稱} 的 data 字；字面愈長的愈先比（比較特別的先），一樣長照原本的順序 */
export const patterns = data => data.filter(k => /\{\w+\}/.test(k))
  .map((k, i) => [k, k.replace(/\{\w+\}/g, '').length, i]).sort((a, b) => b[1] - a[1] || a[2] - b[2]).map(x => x[0]);

export function tableText(keys, data, tables) {
  const body = lang => keys.map(k => `${JSON.stringify(k)}: ${JSON.stringify(tables[lang][k])}`).join(',\n');
  return `const I18N = {\nen: {\n${body('en')}\n},\nja: {\n${body('ja')}\n}\n};\nconst I18N_PAT = ${JSON.stringify(patterns(data))};\n`;
}
/* 網頁裡那一段的位置：從 const I18N = 到 const I18N_PAT 那一行結束 */
export function tableSpan(html) {
  const [a, b] = mainScript(html);
  const i = html.indexOf('\nconst I18N = ', a) + 1, p = html.indexOf('\nconst I18N_PAT = ', i), j = p < 0 || p > b ? -1 : html.indexOf('\n', p + 1) + 1;
  if (i <= 0 || i > b || j <= 0) throw new Error('網頁裡找不到 const I18N … const I18N_PAT');
  return [i, j];
}
export function load() {
  const zh = JSON.parse(readFileSync(ZH, 'utf8')), data = JSON.parse(readFileSync(DATA, 'utf8'));
  const keys = [...new Set([...zh, ...data])];
  const tables = Object.fromEntries(LANGS.map(l => [l, JSON.parse(readFileSync(TABLE(l), 'utf8'))]));
  return { zh, data, keys, tables };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { data, keys, tables } = load(), bad = problems(keys, tables);
  if (bad.length) { console.log(bad.slice(0, 60).join('\n') + (bad.length > 60 ? `\n…還有 ${bad.length - 60} 個` : '')); process.exit(1); }
  const html = readFileSync(PAGE, 'utf8'), [i, j] = tableSpan(html), text = tableText(keys, data, tables);
  if (process.argv.includes('--check')) {
    const same = html.slice(i, j) === text;
    console.log(same ? `網頁裡的翻譯表跟 i18n/en.json、ja.json 一樣（${keys.length} 個字）` : '網頁裡的翻譯表跟 i18n/en.json、ja.json 不一樣：跑 node i18n/embed.mjs');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(PAGE, html.slice(0, i) + text + html.slice(j));
  console.log(`寫好網頁裡的翻譯表：${keys.length} 個字 × ${LANGS.length} 種語言`);
}

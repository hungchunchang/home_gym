// 網頁上所有要翻的字（i18n/zh.json）：繁體中文是原文，字本身就是 key（{name} 是要填進去的值）。
// 從 運動筆記.html 收：程式裡 $t('…') 的字、<body> 裡寫死的選單字和按鈕說明、活動表的單位（畫面上 $t(d.unit)）。
//   node i18n/keys.mjs           重寫 i18n/zh.json
//   node i18n/keys.mjs --check   不一樣就結束碼 1
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PAGE = fileURLToPath(new URL('../運動筆記.html', import.meta.url));
export const ZH = fileURLToPath(new URL('./zh.json', import.meta.url));
/* $t() 裡不是直接寫字的只有這幾個；它們的字從哪裡來，下面另外收 */
export const DYNAMIC = ['$t(d.unit)', '$t(el.textContent)', "$t(el.getAttribute('aria-label'))"];

const cook = raw => Function(`'use strict'; return '${raw}';`)();
export function mainScript(html) {
  const a = html.lastIndexOf("<script>\n'use strict';\n"), b = html.indexOf('\n</script>', a);
  if (a < 0 || b < 0) throw new Error('找不到主程式');
  return [a, b];
}
export function pageKeys(html) {
  const [a, b] = mainScript(html), js = html.slice(a, b), found = [];
  for (const m of js.matchAll(/\$t\('((?:[^'\\\n]|\\.)*)'/g)) found.push([a + m.index, cook(m[1])]);
  const dynamic = [...js.matchAll(/(?<!function )\$t\((?!')/g)].map(m => {
    const k = DYNAMIC.find(d => js.startsWith(d, m.index)); return k || js.slice(m.index, m.index + 40);
  });
  // <header id="topbar"> 裡寫死的字：分頁名稱、品牌第二段、按鈕說明
  const h0 = html.indexOf('<header id="topbar">'), h1 = html.indexOf('</header>', h0);
  for (const re of [/<span class="lbl">([^<]+)<\/span>/g, /<a class="brand[^"]*"[^>]*><span>[^<]*<\/span><span>([^<]+)<\/span>/g, /aria-label="([^"]+)"/g])
    for (const m of html.slice(h0, h1).matchAll(re)) found.push([h0 + m.index, m[1]]);
  // 活動表的單位（表本身是從 cli/lib/activity-format.mjs 抄的，不能改）
  const t0 = html.indexOf('\nconst num = ', a), t1 = html.indexOf('\n};', html.indexOf('\nconst ACTIVITY_TABLE = {', t0));
  for (const m of html.slice(t0, t1).matchAll(/unit: '([^']+)'/g)) found.push([t0 + m.index, m[1]]);
  const keys = [...new Set(found.sort((x, y) => x[0] - y[0]).map(x => x[1]))];
  return { keys, dynamic };
}
/* 網頁裡的翻譯表 const I18N = { en: {…}, ja: {…} }; */
export function pageTables(html) {
  const [a, b] = mainScript(html), js = html.slice(a, b);
  const i = js.indexOf('\nconst I18N = '), j = js.indexOf('};\n', i);
  if (i < 0 || j < 0) throw new Error('找不到 I18N');
  return Function(`'use strict'; return ${js.slice(i + '\nconst I18N = '.length, j + 1)};`)();
}
export const holes = s => [...String(s).matchAll(/\{([\w$]+)\}/g)].map(m => m[1]).sort();

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { keys } = pageKeys(readFileSync(PAGE, 'utf8'));
  const text = JSON.stringify(keys, null, 1).replace(/\n /g, '\n  ') + '\n';
  if (process.argv.includes('--check')) {
    const same = readFileSync(ZH, 'utf8') === text;
    console.log(same ? `zh.json 跟網頁一樣（${keys.length} 個字）` : 'zh.json 跟網頁不一樣：跑 node i18n/keys.mjs');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(ZH, text);
  console.log(`寫好 i18n/zh.json：${keys.length} 個字`);
}

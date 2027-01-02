// 網頁上所有要翻的字（i18n/zh.json）：繁體中文是原文，字本身就是 key（{name} 是要填進去的值）。
// 從 運動筆記.html 收：程式裡 $t('…') 的字、<body> 裡寫死的選單字和按鈕說明、活動表的單位（畫面上 $t(d.unit)）。
// 另外 i18n/data.json：從 cli 抄過來、一個字都不能改的那幾段（活動表、個人最佳、課表檢查）寫出來的中文、動作庫的分類名稱、
// 動作標準的項目、動作關係圖的肌肉名稱和沒有對到 App 動作的動作名稱；
// 畫面上用 $c() 換（整句查表；有填東西的照樣子拆開，見網頁的 $c）。翻譯都在 i18n/en.json、i18n/ja.json（embed.mjs 放進網頁）。
//   node i18n/keys.mjs           重寫 i18n/zh.json、i18n/data.json
//   node i18n/keys.mjs --check   不一樣就結束碼 1
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

export const PAGE = fileURLToPath(new URL('../運動筆記.html', import.meta.url));
export const ZH = fileURLToPath(new URL('./zh.json', import.meta.url));
export const DATA = fileURLToPath(new URL('./data.json', import.meta.url));
/* $t() 裡不是直接寫字的只有這幾個；它們的字從哪裡來，下面另外收 */
export const DYNAMIC = ['$t(d.unit)', '$t(el.textContent)', "$t(el.getAttribute('aria-label'))", '$t(k, ', '$t(label)', '$t(ph)'];   // $t(label)、$t(ph)：「給 AI 的提示詞」那張表（NEED_FIELDS）的名稱和例子   // $t(k, …)：$c 照樣子拆開以後填回去（k 是 data.json 的字）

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
  // 「給 AI 的提示詞」那張表的名稱和例子（NEED_FIELDS 照原樣寫：server/lib/tools.mjs 的 INTAKE 要跟它一樣）
  const n0 = html.indexOf('\nconst NEED_FIELDS = [', a), n1 = html.indexOf('\n];', n0);
  for (const m of html.slice(n0, n1).matchAll(/^\s*\['[a-z]+', '([^']+)', '([^']+)'/gm)) found.push([n0 + m.index, m[1]], [n0 + m.index + 1, m[2]]);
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
/* 一段 JS 裡含中文的字串和樣板字串（樣板的 ${…} 寫成 {0}、{1}…；註解和正規表示式跳過） */
const CJK = /[\u3000-\u9fff\uff00-\uffef]/;
export function literals(src) {
  const out = [];
  let i = 0;
  const readStr = q => { let s = ''; i++; while (i < src.length && src[i] !== q) { if (src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; } else s += src[i++]; } i++; return s; };
  const readTpl = () => {
    let s = '', n = 0; i++;
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { s += src[i] + src[i + 1]; i += 2; } else if (src[i] === '$' && src[i + 1] === '{') { i += 2; scan('}'); s += `{${n++}}`; } else s += src[i++];
    }
    i++; return s;
  };
  function scan(end) {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (end && c === end && depth === 0) { i++; return; }
      if ('{(['.includes(c)) depth++; else if ('})]'.includes(c)) depth--;
      if (c === '/' && src[i + 1] === '/') { while (i < src.length && src[i] !== '\n') i++; continue; }
      if (c === '/' && src[i + 1] === '*') { i = src.indexOf('*/', i) + 2; continue; }
      if (c === "'" || c === '"') { const s = readStr(c); if (CJK.test(s)) out.push(cook(s.replace(/'/g, "\\'"))); continue; }
      if (c === '`') { const s = readTpl(); if (CJK.test(s)) out.push(cook(s.replace(/'/g, "\\'"))); continue; }
      if (c === '/' && /[=(,:!&|?{};]\s*$/.test(src.slice(Math.max(0, i - 3), i))) {   // 正規表示式
        i++;
        while (i < src.length && src[i] !== '/') { if (src[i] === '\\') i++; else if (src[i] === '[') { while (src[i] !== ']') { if (src[i] === '\\') i++; i++; } } i++; }
        i++; continue;
      }
      i++;
    }
  }
  scan(null);
  return out;
}
/* 抄過來的那幾段：[開頭, 結尾]（開頭在網頁裡要剛好是一行的開始） */
export const COPIED = [['const num = ', '\n};'], ['function distanceText(', '\n}'], ['const BESTS = (() => {', '\n})();'],
  ['function extractJson(', '\n}'], ['function validateSteps(', '\n}'], ['function validatePlan(', '\n}'], ['function planGaps(', '\n}']];
/* 抄過來的字拼起來以後，照樣子拆不好（或拆了讀起來不順）的那幾句：整句另外翻 */
export const COPIED_EXTRA = ['JSON 語法有錯：{0}', '{0}（還有 {1} 個動作）', '沒有肌力動作', '沒有平衡動作', '沒有肌力和平衡動作', '加肌力動作', '加平衡動作',
  '{0}一組每邊 {1} 下，超過 15 下', '{0}一組 {1} 下，超過 15 下'];
/* 常見的部位寫法（動作的「訓練部位」是 AI 或自己打的字；動作庫的分類沒有涵蓋到的）：畫面上一樣用 $c 換 */
export const COMMON_PARTS = ['胸', '背', '髖', '髖關節', '大腿', '腿', '腳踝', '手腕', '握力', '脖子', '肩膀前側', '肩膀後側', '二頭肌', '三頭肌', '腰', '膝蓋', '足部', '上肢', '下肢', '柔軟度'];
export function dataKeys(html) {
  const [a, b] = mainScript(html), js = html.slice(a, b), found = [];
  for (const [at, until] of COPIED) {
    const i = js.indexOf('\n' + at), j = js.indexOf(until, i + 1);
    if (i < 0 || j < 0) throw new Error(`找不到抄過來的「${at}」`);
    found.push(...literals(js.slice(i + 1, j + until.length)));
  }
  // 動作庫的分類名稱（部位、器材、難度、類型）：網頁裡內建那一份的 labels
  const c0 = html.indexOf('<script type="application/json" id="cat-builtin">'), c1 = html.indexOf('</script>', c0);
  const L = JSON.parse(html.slice(html.indexOf('>', c0) + 1, c1)).labels;
  for (const g of ['muscle', 'equipment', 'level', 'category']) found.push(...Object.values(L[g]));
  // 動作標準（const STD）：每個項目的名稱、教學重點（出處是人名和年份，不翻）
  const m0 = js.indexOf('\nconst MOVES = [', js.indexOf('\nconst STD = (() => {')), m1 = js.indexOf('\n];', m0);
  for (const m of JSON.parse(js.slice(js.indexOf('[', m0), m1 + 2))) found.push(...m.checks.flatMap(c => [c.zh, c.me].filter(Boolean)), ...m.teach);
  // 動作關係圖（STD.graph，standards/graph/app.mjs 寫進網頁的）：資料只有中文、英文名，日文在翻譯表。
  // 要翻的是每一塊肌肉的名稱，和沒有對到這個 App 動作的那幾個動作的名稱（對得到的用 App 自己的名稱，不用翻）
  const g0 = js.indexOf('\nconst GRAPH = { regions: ', js.indexOf('\nconst STD = (() => {'));
  if (g0 < 0) throw new Error('找不到動作關係圖（const GRAPH）');
  const rows = name => { const i = js.indexOf(`${name}: [\n`, g0), j = js.indexOf('\n]', i); if (i < 0 || j < 0) throw new Error(`動作關係圖裡找不到 ${name}`); return JSON.parse(`[${js.slice(i + name.length + 4, j)}]`); };
  found.push(...rows('muscles').map(u => u.zh), ...rows('moves').filter(m => !m.key && !(m.lib && m.lib.length)).map(m => m.zh));
  return [...new Set([...found, ...COPIED_EXTRA, ...COMMON_PARTS])];
}
export const holes = s => [...String(s).matchAll(/\{([\w$]+)\}/g)].map(m => m[1]).sort();

export const listText = keys => JSON.stringify(keys, null, 1).replace(/\n /g, '\n  ') + '\n';

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = readFileSync(PAGE, 'utf8'), { keys } = pageKeys(html), data = dataKeys(html);
  const text = listText(keys), dtext = listText(data);
  if (process.argv.includes('--check')) {
    const same = readFileSync(ZH, 'utf8') === text && readFileSync(DATA, 'utf8') === dtext;
    console.log(same ? `zh.json、data.json 跟網頁一樣（${keys.length} + ${data.length} 個字）` : 'zh.json 或 data.json 跟網頁不一樣：跑 node i18n/keys.mjs');
    process.exit(same ? 0 : 1);
  }
  writeFileSync(ZH, text); writeFileSync(DATA, dtext);
  console.log(`寫好 i18n/zh.json：${keys.length} 個字；i18n/data.json：${data.length} 個字`);
}

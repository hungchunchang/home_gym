// 多國語言：網頁上每個 $t() 的字都在 i18n/zh.json 裡、抄過來那幾段的字都在 i18n/data.json 裡，兩份都沒有用不到的字；
// 英文、日文（i18n/en.json、ja.json）每個字都有翻、{名稱} 跟原文一樣，網頁裡的翻譯表跟這兩份一樣；
// 動作庫的翻譯（日文名稱、中文和日文的做法）每一個動作都有、句數跟原文一樣，網頁內建的那一份跟 圖示/動作庫.js 一致。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PAGE, ZH, DATA, DYNAMIC, pageKeys, dataKeys, pageTables, holes } from '../../i18n/keys.mjs';
import { load, problems, tableSpan, tableText, LANGS } from '../../i18n/embed.mjs';
import { LIB, readLib, builtinOf, builtinSpan } from '../../i18n/merge-library.mjs';

const skip = existsSync(PAGE) ? false : '旁邊沒有 運動筆記.html';
const html = existsSync(PAGE) ? readFileSync(PAGE, 'utf8') : '';
const zh = existsSync(ZH) ? JSON.parse(readFileSync(ZH, 'utf8')) : [];
const data = existsSync(DATA) ? JSON.parse(readFileSync(DATA, 'utf8')) : [];

test('網頁上每個 $t() 的字都在 i18n/zh.json 裡（少了就跑 node i18n/keys.mjs）', { skip }, () => {
  const { keys } = pageKeys(html), have = new Set(zh);
  assert.ok(keys.length > 1000, `只收到 ${keys.length} 個字`);
  assert.deepEqual(keys.filter(k => !have.has(k)), []);
});
test('i18n/zh.json 沒有網頁已經不用的字，也沒有重複', { skip }, () => {
  const used = new Set(pageKeys(html).keys);
  assert.deepEqual(zh.filter(k => !used.has(k)), []);
  assert.equal(new Set(zh).size, zh.length);
});
test('抄過來那幾段（活動表、個人最佳、課表檢查）和動作庫分類的字，跟 i18n/data.json 一樣（不一樣就跑 node i18n/keys.mjs）', { skip }, () => {
  const d = dataKeys(html);
  assert.ok(d.length > 100, `只收到 ${d.length} 個字`);
  assert.deepEqual(d, data);
  for (const k of ['跑步', '5 公里最快', '沒有{0}動作', '必須是物件', '啞鈴', '進階']) assert.ok(d.includes(k), `沒收到「${k}」`);
});
test('$t() 裡不是直接寫字的只有已知的那幾個（選單的字、按鈕說明、活動的單位、$c 填回去的），其他一律直接寫字', { skip }, () => {
  assert.deepEqual([...new Set(pageKeys(html).dynamic)].sort(), [...DYNAMIC].sort());
});
test('字裡的 {名稱} 只用英文字母、數字（填值用的），沒有打錯的括號', { skip }, () => {
  const bad = zh.filter(k => /\{(?![\w$]+\})/.test(k) && /\{[^}]*$/.test(k));
  assert.deepEqual(bad, []);
});
test('英文、日文：每個字都有翻（只有品牌第二段和量詞那幾個英文可以是空的）、{名稱} 跟原文一樣、沒有網頁不用的字', () => {
  const { keys, tables } = load();
  assert.ok(keys.length > 1700, `只有 ${keys.length} 個字`);
  assert.deepEqual(problems(keys, tables), []);
  for (const lang of LANGS) for (const k of keys) assert.deepEqual(holes(tables[lang][k]), holes(k), `${lang}：「${k}」`);
});
test('網頁裡的翻譯表就是 i18n/en.json、ja.json（不一樣就跑 node i18n/embed.mjs），照樣子拆的那幾句是 data.json 有 {名稱} 的字', { skip }, () => {
  const { keys, data: d, tables } = load(), [i, j] = tableSpan(html);
  assert.equal(html.slice(i, j), tableText(keys, d, tables));
  const T = pageTables(html);
  assert.deepEqual(Object.keys(T).sort(), ['en', 'ja']);
  for (const lang of LANGS) assert.deepEqual(T[lang], Object.fromEntries(keys.map(k => [k, tables[lang][k]])));
});
test('品牌：英文 HomeGym、日文 HomeGym おうちで運動', () => {
  const { tables } = load();
  assert.equal(tables.en['HomeGym家裡健身'], 'HomeGym');
  assert.equal(tables.ja['HomeGym家裡健身'], 'HomeGym おうちで運動');
  assert.equal(tables.en['家裡健身'], '');
  assert.equal(tables.ja['家裡健身'], 'おうちで運動');
});
const libSkip = existsSync(LIB) && existsSync(PAGE) ? false : '沒有 圖示/動作庫.js';
test('動作庫：每個動作都有日文名稱、中文和日文的做法（句數跟英文原文一樣）；網頁內建的那一份跟 圖示/動作庫.js 一致（只少了做法的翻譯）', { skip: libSkip }, () => {
  const cat = readLib(readFileSync(LIB, 'utf8'));
  assert.ok(cat.items.length > 800);
  const bad = cat.items.filter(x => !(typeof x.ja === 'string' && x.ja.trim()) || ['zhSteps', 'jaSteps'].some(k => !Array.isArray(x[k]) || x[k].length !== x.steps.length || x[k].some(t => !String(t).trim())));
  assert.deepEqual(bad.map(x => x.id), []);
  const [i, j] = builtinSpan(html);
  assert.equal(html.slice(i, j), builtinOf(cat));
  const b = JSON.parse(html.slice(i, j));
  assert.ok(b.items.every(x => x.ja && !x.zhSteps && !x.jaSteps));
});

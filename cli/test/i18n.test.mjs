// 多國語言（第一階段：只把字抽出來）：網頁上每個 $t() 的字都在 i18n/zh.json 裡、zh.json 沒有用不到的字，
// 英文、日文的翻譯表（目前是空的）只能放 zh.json 裡有的字、不能是空字串、{名稱} 要跟原文一樣。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { PAGE, ZH, DYNAMIC, pageKeys, pageTables, holes } from '../../i18n/keys.mjs';

const skip = existsSync(PAGE) ? false : '旁邊沒有 運動筆記.html';
const html = existsSync(PAGE) ? readFileSync(PAGE, 'utf8') : '';
const zh = existsSync(ZH) ? JSON.parse(readFileSync(ZH, 'utf8')) : [];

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
test('$t() 裡不是直接寫字的只有已知的那幾個（選單的字、按鈕說明、活動的單位），其他一律直接寫字', { skip }, () => {
  assert.deepEqual([...new Set(pageKeys(html).dynamic)].sort(), [...DYNAMIC].sort());
});
test('字裡的 {名稱} 只用英文字母、數字（填值用的），沒有打錯的括號', { skip }, () => {
  const bad = zh.filter(k => /\{(?![\w$]+\})/.test(k) && /\{[^}]*$/.test(k));
  assert.deepEqual(bad, []);
});
test('英文、日文翻譯表：只有 zh.json 裡的字、不是空字串、{名稱} 跟原文一樣', { skip }, () => {
  const T = pageTables(html), have = new Set(zh);
  assert.deepEqual(Object.keys(T).sort(), ['en', 'ja']);
  for (const lang of ['en', 'ja']) for (const [k, v] of Object.entries(T[lang])) {
    assert.ok(have.has(k), `${lang}：zh.json 沒有「${k}」`);
    assert.ok(typeof v === 'string' && v.trim(), `${lang}：「${k}」是空的`);
    assert.deepEqual(holes(v), holes(k), `${lang}：「${k}」的 {名稱} 不一樣`);
  }
});

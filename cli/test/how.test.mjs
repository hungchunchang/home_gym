// 補寫的系統講解（講解/extra.json）：資料沒問題、網頁裡那一份是最新的
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { load, problems } from '../../講解/embed.mjs';
import { plainHow } from '../lib/plan-format.mjs';

test('系統講解：extra.json 每一筆都有名稱，做法三種語言步數一樣，或連到動作庫裡有的動作', () => { assert.deepEqual(problems(load()), []); });
test('系統講解：做法不寫某一次的組數、重量、成績', () => {
  for (const x of load()) for (const l of ['zh', 'en', 'ja']) for (const t of x[l] || []) assert.deepEqual(plainHow(t).cut, [], `${x.n[0]}：${t}`);
});
test('系統講解：網頁裡的跟 講解/extra.json 一樣（改完要跑 node 講解/embed.mjs）', () => { execFileSync(process.execPath, [fileURLToPath(new URL('../../講解/embed.mjs', import.meta.url)), '--check']); });

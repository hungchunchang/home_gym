import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, problems } from '../../standards/check.mjs';
import { overview } from '../../standards/build.mjs';
import { fromHeight, squatLean, splitStep, benchGrip } from '../../standards/model.mjs';

test('動作標準：格式、出處、打分數的條件都對', () => assert.deepEqual(problems(load()), []));

test('動作標準：overview.md 是最新的（改完要跑 node standards/build.mjs）', () =>
  assert.equal(readFileSync(new URL('../../standards/overview.md', import.meta.url), 'utf8'), overview(load())));

test('動作標準：沒有出處、沒讀全文、公式沒驗證的不能打分數', () => {
  const d = load(), squat = d.moves.find(m => m.id === 'squat');
  const lean = squat.checks.find(c => c.personal);
  lean.use = 'score';
  assert.ok(problems(d).some(p => p.includes('還沒跟真人的數字對過')));
  squat.checks.find(c => c.id === 'knee').refs = [];
  assert.ok(problems(d).some(p => p.includes('沒有出處')));
  const e = load(); e.sources.straub2024.read = 'abstract';
  assert.ok(problems(e).some(p => p.includes('至少要有一篇讀過全文')));
});

test('深蹲前傾的公式：跟身高無關、大腿長或腳踝緊會更前傾、蹲不到是 null', () => {
  const b = fromHeight(170), at = (x, a = 35, l = 0.5) => squatLean({ ...b, ...x }, a, l).trunk;
  assert.ok(Math.abs(at({}) - squatLean(fromHeight(185), 35, 0.5).trunk) < 0.01);
  assert.ok(Math.abs(at({}) - 38) < 0.5);
  assert.ok(at({ thigh: b.thigh * 1.07 }) > at({}) + 2);
  assert.ok(at({}, 25) > at({}) + 10);
  assert.equal(squatLean(b, 25, 0), null);
});

test('前後腳距離、握距', () => {
  assert.deepEqual(splitStep(80), { min: 80, max: 96, std: 80 });
  assert.deepEqual(benchGrip(40), { min: 40, max: 60 });
});

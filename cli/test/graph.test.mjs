import { test } from 'node:test';
import assert from 'node:assert/strict';
import { load, problems, sql } from '../../standards/graph/build.mjs';

test('動作關係圖：動作、文獻、數字、進退階都對', () => assert.deepEqual(problems(load()), []));

test('動作關係圖：數字不在原文裡、進退階繞圈、沒有出處的會擋下來', () => {
  const d = load(); d.evidence[0].value = 987.6;
  assert.ok(problems(d).length);
  const e = load(), s = e.steps[0]; e.steps.push({ ...s, easy: s.hard, hard: s.easy });
  assert.ok(problems(e).some(p => p.includes('繞圈')));
  const f = load(); f.steps.find(s => s.basis === 'study').refs = [];
  assert.ok(problems(f).some(p => p.includes('沒有出處')));
});

test('動作關係圖：資料庫建得起來，四種線都查得到', async t => {
  const { DatabaseSync } = await import('node:sqlite').catch(() => ({}));
  if (!DatabaseSync) return t.skip('這個版本的 Node 沒有 node:sqlite');
  const d = load(), db = new DatabaseSync(':memory:');
  db.exec('BEGIN;' + sql(d) + 'COMMIT;');
  const n = q => db.prepare(`SELECT COUNT(*) AS n FROM ${q}`).get().n;
  assert.equal(n('moves'), d.moves.length);
  assert.equal(n('evidence'), d.evidence.length);
  assert.equal(n('edge_step'), d.steps.length);
  for (const v of ['edge_muscle', 'edge_similar', 'edge_study']) assert.ok(n(v) > 0, v);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(), []);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { PARTS, levelsOf, scoreOf, strength, muscle, grown, kept } from '../../person/strength.mjs';
import { figure, sitting, standing, room } from '../../person/draw.mjs';
import { GENERAL } from '../../standards/poses.mjs';
import { readFileSync } from 'node:fs';
import { TEXT } from '../../person/boot.mjs';

const info = { bench: { group: 'bench', name: '槓鈴臥推', lift: 'bench', parts: [['chest', 1], ['arm', .5]] }, row: { group: 'row', name: '划船', parts: [['back', 1]] }, push: { group: 'push', name: '伏地挺身', parts: [['chest', 1]] } };
const log = (date, id, reps, weightKg = 0, more = {}) => ({ date, status: 'done', items: [{ id, sets: [{ reps, weightKg }] }], ...more });
const run = (logs, o = {}) => strength({ logs, infoOf: it => info[it.id], sex: 'f', birth: 1991, kgAt: () => 60, ...o });

test('人物：網頁裡的 PERSON 跟 person/ 一樣（改完要跑 node person/embed.mjs）', () => { execFileSync(process.execPath, [fileURLToPath(new URL('../../person/embed.mjs', import.meta.url)), '--check']); });

test('載入畫面：網頁裡的跟 person/boot.mjs 一樣（改完要跑 node person/boot.mjs），估的字數跟網頁差不多', () => {
  execFileSync(process.execPath, [fileURLToPath(new URL('../../person/boot.mjs', import.meta.url)), '--check']);
  const html = readFileSync(new URL('../../運動筆記.html', import.meta.url), 'utf8'), n = [...html.slice(html.indexOf('動作庫.js"></script>')).matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)].reduce((a, m) => a + m[1].length, 0);
  assert.ok(Math.abs(n / TEXT - 1) < .15, `網頁現在有 ${n} 個字，person/boot.mjs 的 TEXT 寫 ${TEXT}：改成差不多的再跑一次`);
});

test('力量五級：每個年齡、性別、動作的界線都一級比一級高', () => {
  for (const lift of ['bench', 'legpress', 'squat', 'deadlift']) for (const sex of ['f', 'm']) for (let age = 10; age <= 100; age++) {
    const lv = levelsOf(lift, sex, age); assert.equal(lv.length, lift === 'legpress' ? 3 : 4);
    for (let i = 1; i < lv.length; i++) assert.ok(lv[i] > lv[i - 1], `${lift} ${sex} ${age} 歲：${lv}`);
    lv.forEach((r, i) => assert.ok(Math.abs(scoreOf(r, lv) - (i + 2)) < 1e-9));
  }
  assert.equal(levelsOf('row', 'f', 35), null); assert.equal(levelsOf('bench', null, 35), null);
});

test('力量五級：一樣的重量，女生、年紀大、體重輕的人級數不會比較低', () => {
  const at = o => run([log('2026-12-01', 'bench', 5, 45)], o).chest.score;
  assert.ok(at() > at({ sex: 'm' })); assert.ok(at({ birth: 1961 }) > at()); assert.ok(at({ kgAt: () => 50 }) > at());
});

test('力量五級：破最佳就長；有在練這個部位，做得輕也不會縮；做完的才算，順序不影響', () => {
  const a = log('2026-10-01', 'bench', 8, 20), b = log('2026-10-15', 'bench', 8, 30), c = log('2026-10-29', 'bench', 8, 10);
  const s1 = run([a]), s2 = run([a, b]), s3 = run([c, b, a]);
  assert.ok(s2.chest.score > s1.chest.score); assert.equal(s3.chest.score, s2.chest.score); assert.equal(s3.chest.top.value, s3.chest.top.best);
  assert.deepEqual(run([a, { ...b, status: 'active' }]), s1);
  assert.deepEqual(grown(s1, s2).map(x => x[0]), ['chest', 'arm']); assert.deepEqual(grown(s2, s3), []);
});

test('力量五級：整個部位停下來，三週內不掉，之後每週掉一點，再過 4.2 週掉 14.5%（McMaster 2013）；不會掉到比第一次還低；再做到就回來', () => {
  const logs = [log('2026-09-01', 'bench', 5, 20), log('2026-10-01', 'bench', 5, 45)], at = (today, more = []) => run([...logs, ...more], { today }).chest;
  const full = at('2026-10-01'), d21 = at('2026-10-22'), d50 = at('2026-11-20'), far = at('2028-10-01');
  assert.equal(d21.score, full.score); assert.equal(d21.rest, 21);
  assert.ok(Math.abs(kept(29.4) - .855) < 1e-9); assert.ok(Math.abs(d50.top.value / full.top.value - kept(29)) < 1e-9); assert.ok(d50.score < full.score); assert.equal(d50.peak, full.score); assert.equal(full.peak, full.score); assert.equal(d50.top.best, full.top.value);
  for (let n = 22, last = full.score; n < 400; n += 7) { const s = at(new Date(Date.UTC(2026, 9, 1 + n)).toISOString().slice(0, 10)).score; assert.ok(s <= last + 1e-12); last = s; }
  assert.ok(Math.abs(far.top.value - full.top.first) < 1e-9); assert.ok(far.score >= 1);
  const back = at('2026-12-02', [log('2026-12-01', 'bench', 5, 45)]); assert.equal(back.score, full.score); assert.equal(back.rest, 1);
  const light = at('2026-12-02', [log('2026-12-01', 'bench', 5, 25)]); assert.ok(light.score < full.score); assert.ok(Math.abs(light.top.value / full.top.value - kept(40)) < 1e-9);   // 回來只做輕的：之前掉的不會自己回來，但不再掉
  assert.equal(run(logs).chest.score, full.score);   // 沒給 today：算到最後一筆
  const other = run([...logs, log('2026-10-20', 'push', 5), log('2026-11-08', 'push', 5), log('2026-11-27', 'push', 5)], { today: '2026-12-10' }).chest; assert.equal(other.score, full.score);   // 有在練胸（伏地挺身）：臥推的最佳不掉
});

test('力量五級：沒有常模的動作、沒填性別年齡體重的人，跟自己第一次比，兩倍是第 3 級，最多第 3 級', () => {
  assert.equal(run([log('2026-10-01', 'row', 10, 20)]).back.score, 1);
  assert.equal(run([log('2026-10-01', 'row', 10, 20), log('2026-12-01', 'row', 10, 40)]).back.level, 3);
  assert.equal(run([log('2026-10-01', 'push', 5), log('2026-12-01', 'push', 50)]).chest.score, 3);
  for (const o of [{ sex: null }, { birth: null }, { kgAt: () => 0 }]) { const t = run([log('2026-10-01', 'bench', 8, 60)], o).chest; assert.equal(t.score, 1); assert.equal(t.top.norm, null); }
});

test('力量五級：沒有紀錄、熱身、還沒取名的都不算', () => {
  const none = run([]); for (const p of PARTS) assert.deepEqual(none[p], { score: 1, level: 1, peak: 1, top: null, rest: null });
  assert.deepEqual(muscle(none), { leg: 0, chest: 0, back: 0, arm: 0 });
  assert.equal(run([{ date: '2026-12-01', status: 'done', items: [{ id: 'bench', sets: [{ reps: 5, weightKg: 50, warm: true }] }, { id: 'bench', unnamed: true, sets: [{ reps: 5, weightKg: 50 }] }] }]).chest.top, null);
});

test('人物：站著、坐著、房間，瘦的壯的、女生男生都畫得出來', () => {
  for (const who of ['f', 'm']) for (const v of [0, 1]) for (const fig of [standing, sitting]) {
    const f = fig(GENERAL, who, Object.fromEntries(PARTS.map(p => [p, v]))), svg = room(f) + room(f, { night: true });
    assert.ok(f.s.length > 800); assert.ok(!/NaN|undefined|Infinity/.test(svg)); assert.ok(f.box.every(Number.isFinite));
  }
  assert.equal(typeof figure, 'function');
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, problems } from '../../standards/check.mjs';
import { overview } from '../../standards/build.mjs';
import { fromHeight, squatLean, splitStep, benchGrip, narrowGrip, pulldownGrip } from '../../standards/model.mjs';
import { POSES, GENERAL, SQUAT_LOAD, fullBody, angle } from '../../standards/poses.mjs';
import { VARIANTS } from '../../standards/variants.mjs';
import { PAGE, blockSpan, blockText, pageData } from '../../standards/embed.mjs';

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

test('出處的連結：有 DOI 的要是 doi.org、沒有的連到 PubMed Central，其他的要寫是哪一種；動作以外的標準也要有出處', () => {
  const d = load(); d.sources.straub2024.url = 'https://example.org/squat';
  assert.ok(problems(d).some(p => p.includes('straub2024') && p.includes('doi.org')));
  d.sources.straub2024.kind = 'guide';
  assert.ok(!problems(d).some(p => p.includes('straub2024')));
  const e = load(); e.sources.larsen2024.pub = 'https://example.org/x'; e.sources.otago2024.kind = 'blog';
  assert.ok(problems(e).some(p => p.includes('larsen2024') && p.includes('pub')) && problems(e).some(p => p.includes('otago2024') && p.includes('kind')));
  const f = load(); f.extra[0].refs = [];
  assert.ok(problems(f).some(p => p.includes(`extra.json ${f.extra[0].id}：沒有出處`)));
  const g = load(); g.extra[0].refs = [{ src: 'nobody2000', says: 'x' }];
  assert.ok(problems(g).some(p => p.includes('nobody2000')));
});

test('網頁拿到的資料：每一項標準、每一條教學重點帶著它自己的出處；出處有作者、年、篇名，沒讀全文和不是期刊論文的有標', () => {
  const d = load(), p = pageData(d), ids = x => [...new Set((x.refs || []).map(r => r.src))];
  for (const m of d.moves) {
    const pm = p.moves.find(x => x.id === m.id);
    m.checks.forEach((c, i) => assert.deepEqual(pm.checks[i].src, ids(c).length ? ids(c) : undefined, `${m.id} ${c.id}`));
    assert.deepEqual(pm.tsrc, (m.teach || []).map(ids), m.id);
    assert.deepEqual([...pm.src].sort(), [...new Set([...pm.checks.flatMap(c => c.src || []), ...pm.tsrc.flat()])].sort(), m.id);
  }
  assert.deepEqual(Object.keys(p.extra), d.extra.map(e => e.id));
  for (const [id, s] of Object.entries(d.sources)) {
    const x = p.sources[id];
    assert.deepEqual([x.t, x.url, x.a, x.y, x.ti, x.r, x.k, x.pub], [`${s.authors} ${s.year}`, s.url, s.authors, s.year, s.title, undefined, s.kind, s.pub], id);
  }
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
  assert.deepEqual(narrowGrip(40), { min: 38, max: 40 });
  assert.deepEqual(pulldownGrip(40), { min: 40, max: 80 });
});

test('動作標準：網頁裡的 const STD 是最新的（改完要跑 node standards/embed.mjs）', () => {
  const html = readFileSync(PAGE, 'utf8'), [i, j] = blockSpan(html);
  assert.ok(html.slice(i, j) === blockText());
});

test('姿勢圖：每個動作都有，畫出來的角度在標準裡面，腳和身體不會跑到地面下', () => {
  const tall = fullBody({ thigh: 48, shank: 44, trunk: 47, shoulders: 42, ankle: 28 });
  for (const m of load().moves) for (const b of [GENERAL, tall]) {
    const p = POSES[m.id](b), at = `${m.id}`;
    for (const c of m.checks.filter(c => c.unit === 'deg' && !c.personal)) for (const k of p.marks.filter(k => k.id === c.id)) {
      const v = angle(k.from, k.at, k.to);
      assert.ok(v >= (c.min ?? 0) - 0.5 && v <= (c.max ?? 180) + 0.5, `${at} ${c.id} 畫成 ${v}`);
    }
    for (const [k, q] of Object.entries(p)) if (!['marks', 'grip', 'bench', 'boxes', 'ropes', 'limbs', 'dots'].includes(k) && Array.isArray(q)) assert.ok(Number.isFinite(q[0]) && q[1] >= -4, `${at} ${k} ${q}`);
    for (const q of [...(p.limbs || []).flatMap(l => l.pts), ...(p.dots || []).map(d => d.at), ...(p.ropes || []).flat(), ...(p.boxes || []).flatMap(x => [[x[0], x[1]], [x[2], x[3]]])]) assert.ok(q.every(Number.isFinite) && q[1] >= -4, `${at} ${q}`);
  }
});

test('深蹲的圖：重心公式算的上身角度就是圖上的角度', () => {
  const p = POSES.squat(GENERAL), k = p.marks.find(x => x.id === 'lean');
  assert.ok(Math.abs(angle(k.from, k.at, k.to) - squatLean(GENERAL, GENERAL.ankle, SQUAT_LOAD).trunk) < 0.01);
});

const JOINTS = ['ankle', 'knee', 'hip', 'shoulder', 'elbow', 'hand', 'foot', 'knee2', 'ankle2', 'toe2', 'elbow2', 'hand2', 'bar'], FLAT = ['thread-needle'];   // FLAT：手朝著我們（看起來比較短）的姿勢；背彎著的（spine）臀到肩膀的直線也比較短
test('簡單一點、難一點（ladder.json）：沒有出處的不能寫成研究、不能繞一圈；只有圖的動作畫得出來，腳和身體不會跑到地面下', () => {
  const d = load(), i = d.ladder.steps.findIndex(s => s.basis === 'study');
  d.ladder.steps[i] = { ...d.ladder.steps[i], refs: [] };
  assert.ok(problems(d).some(p => p.startsWith('ladder.json') && p.includes('沒有出處')));
  const e = load(), a = e.ladder.steps[0]; e.ladder.steps.push({ easy: a.hard, hard: a.easy, why: a.why, basis: 'coach' });
  assert.ok(problems(e).some(p => p.includes('會繞回來')));
  const { moves } = load().ladder, only = Object.values(moves).filter(m => m.pose), small = fullBody({ thigh: 36, shank: 36, trunk: 46, shoulders: 34, ankle: 30 });
  assert.deepEqual(only.map(m => m.pose).sort(), Object.keys(VARIANTS).sort());
  for (const b of [GENERAL, small]) for (const [id, f] of Object.entries(VARIANTS)) {
    assert.ok(!POSES[id], id);
    const p = f(b), far = (x, y) => Math.hypot(p[x][0] - p[y][0], p[x][1] - p[y][1]);
    if (p.free) { assert.ok(p.fig && p.fig.box.every(Number.isFinite), id); for (const q of [...p.fig.arms, ...(p.fig.legs || [])].flat()) assert.ok(q.every(Number.isFinite), `${id} ${q}`); continue; }   // 正面的人：手腳的位置寫在 fig
    for (const [k, q] of Object.entries(p)) if (JOINTS.includes(k)) assert.ok(q.every(Number.isFinite) && q[1] >= -4, `${id} ${k} ${q}`);
    for (const [x, y, l] of [['ankle', 'knee', b.shank], ['knee', 'hip', b.thigh], ['hip', 'shoulder', b.trunk], ['shoulder', 'elbow', b.upper], ['elbow', 'hand', b.fore]]) if (!(FLAT.includes(id) && y !== 'knee' && y !== 'hip' && y !== 'shoulder') && !(p.spine && y === 'shoulder')) assert.ok(Math.abs(far(x, y) - l) < 1, `${id} ${x}–${y} ${far(x, y)}`);
  }
});

test('動作庫用哪個示範（catalog.json）：代號都在動作庫裡、只寫一次、姿勢和手裡拿的都有、每一格畫得出來', async () => {
  const { frames } = await import('../../standards/motion.mjs'), { figure, HOLDS } = await import('../../person/draw.mjs'), { LIBRARY } = await import('../../standards/library.mjs');
  assert.deepEqual(Object.keys(LIBRARY).filter(id => !new Set(Object.values(load().catalog).map(v => v.split(':')[0])).has(id)), [], '畫了沒有動作在用的姿勢');
  globalThis.window = {}; await import('../../圖示/動作庫.js');
  const ids = new Set(window.EX_CATALOG.items.map(x => x.id)), { catalog, ladder } = load(), taken = new Set(Object.values(ladder.moves).filter(m => m.cat && m.pose).map(m => m.cat)), seen = new Set();
  assert.ok(Object.keys(catalog).length > 90);
  for (const [id, v] of Object.entries(catalog)) {
    assert.ok(ids.has(id), `動作庫沒有 ${id}`); assert.ok(!v.includes('|'), `${id} 寫了兩次：${v}`); assert.ok(!taken.has(id), `${id} 在 ladder.json 已經有示範`);
    const [pose, hold = ''] = v.split(':'); assert.ok({ ...POSES, ...VARIANTS, ...LIBRARY }[pose], `${id}：沒有 ${pose} 這個姿勢`); assert.ok(!hold || HOLDS.includes(hold), `${id}：手裡拿的 ${hold} 不認得`);
    if (seen.has(v)) continue; seen.add(v);
    for (const p of frames(pose, GENERAL, 12)) { const f = figure(pose, p, GENERAL, 'f', { hold }); assert.ok(!/NaN|undefined|Infinity/.test(f.s) && f.box.every(Number.isFinite), `${v} 畫不出來`); }
  }
});

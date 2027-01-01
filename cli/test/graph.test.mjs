import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { load, problems, sql, num, scaled, WHYS, BASES, UNITS, PROCESS_WORDS } from '../../standards/graph/build.mjs';

test('動作關係圖：動作、研究、數字、比較、進退階都對', () => assert.deepEqual(problems(load()), []));

test('動作關係圖：總數', () => {
  const d = load();
  assert.equal(d.moves.length, 192);
  assert.equal(d.muscles.length, 29);
  assert.equal(new Set(d.moves.map(m => m.group)).size, 14);
  assert.deepEqual(Object.keys(d.files).sort(), [...new Set(d.moves.map(m => m.group))].sort());
  assert.equal(Object.values(d.files).flat().length, d.evidence.length);
  assert.equal(Object.keys(WHYS).length, 12);
  assert.deepEqual(Object.values(BASES), ['研究直接比過', '照研究數字推的', '照動作定義', '教練常規']);
});

test('動作關係圖：數字有沒有在原文裡（num）', () => {
  assert.ok(num(53.8, 'ES |  53.8 ± 16.7*  |  63.4 ± 23.3*'));
  assert.ok(num(16.7, 'ES |  53.8 ± 16.7*'));
  assert.ok(!num(53, 'ES |  53.8 ± 16.7*'));
  assert.ok(num(0.64, 'Regular 0.64 ± 0.04*'));
  assert.ok(num(1.5, '中位數 1,5（歐式小數點）'));
  assert.ok(!num(1.5, '1,5 and 2.5'), '整句已經有一般的小數點時，逗號不當小數點');
  assert.ok(num(12.5, '１２．５％（全形）'));
  assert.ok(num(3.2, '3·2 (middle dot)'));
  assert.ok(num(-4.1, 'a change of −4.1%'), '不看正負號');
  assert.ok(num(0.5, 'p = .5'));
});

// 故意弄壞一個地方，檢查要擋下來、而且說得出原因
const BREAK = {
  '數字不在原文': [d => { d.evidence[0].value = 987.6; }, '不在 quote 裡'],
  '標準差不在原文': [d => { d.evidence.find(e => e.sd != null).sd = 987.6; }, 'sd 987.6 不在 quote 裡'],
  '原文是空的': [d => { d.compare[0].quote = ' '; }, 'quote 是空的'],
  '進退階繞圈': [d => { const s = d.steps[0]; d.steps.push({ ...s, id: 's9999', easy: s.hard, hard: s.easy }); }, '繞圈'],
  '進退階自己接自己': [d => { d.steps[0].hard = d.steps[0].easy; }, '自己接自己'],
  '進退階同一對重複': [d => { d.steps.push({ ...d.steps[0], id: 's9999' }); }, '重複了'],
  'study 沒有出處': [d => { d.steps.find(s => s.basis === 'study').refs = []; }, '沒有出處'],
  'inferred 沒有出處': [d => { delete d.steps.find(s => s.basis === 'inferred' && !s.skip).refs; }, '沒有出處'],
  '跳階沒有標 skip（拿掉標記）': [d => { delete d.steps.find(s => s.id === 's138').skip; }, '沒有標 skip'],
  '跳階沒有標 skip（新加一條）': [d => { d.steps.push({ id: 's9999', easy: 'knee-push-up', hard: 'feet-up-push-up', why: 'load', basis: 'coach', note: '測試' }); }, '沒有標 skip'],
  '不是 study 的跳階不能自己留': [d => { d.steps.push({ id: 's9999', easy: 'knee-push-up', hard: 'feet-up-push-up', why: 'load', basis: 'coach', skip: true, skip_note: '測試' }); }, '照規則不留'],
  '不是跳階卻標了 skip': [d => { d.steps[0].skip = true; }, '不是跳階'],
  '留下的跳階沒寫原因': [d => { delete d.steps.find(s => s.id === 's138').skip_note; }, 'skip_note'],
  '數字的動作不存在': [d => { d.evidence[0].move = 'no-such-move'; }, '沒有這個動作 no-such-move'],
  '比較的動作不存在': [d => { d.compare[0].lo = 'no-such-move'; }, '沒有這個動作 no-such-move'],
  '進退階的動作不存在': [d => { d.steps[0].hard = 'no-such-move'; }, '沒有這個動作 no-such-move'],
  '肌肉不存在': [d => { d.evidence.find(e => e.measure === 'emg').muscle = 'no-such-muscle'; }, '沒有這條肌肉 no-such-muscle'],
  '研究不存在': [d => { d.compare[0].study = 'nobody1999'; }, '沒有這篇研究 nobody1999'],
  '出處的研究不存在': [d => { d.steps.find(s => (s.refs || []).length).refs[0].study = 'nobody1999'; }, '沒有這篇研究 nobody1999'],
  '沒用到的研究': [d => { d.studies.push({ ...d.studies[0], id: 'nobody1999' }); }, '沒有任何一列用到這篇研究'],
  'id 重複': [d => { d.evidence[1].id = d.evidence[0].id; }, 'id 重複'],
  '肌電沒有肌肉': [d => { delete d.evidence.find(e => e.measure === 'emg').muscle; }, '要寫是哪一條肌肉'],
  '肌肉長大沒有肌肉': [d => { d.compare.find(c => c.measure === 'growth').muscle = ''; }, '要寫是哪一條肌肉'],
  '負重不分肌肉': [d => { d.evidence.find(e => e.measure === 'load').muscle = 'quad'; }, '不分肌肉'],
  'measure 不對': [d => { d.evidence[0].measure = 'feel'; }, 'measure 不在允許的值裡'],
  'unit 不對': [d => { d.evidence.find(e => e.measure === 'emg').unit = '%MVC?'; }, 'unit 不在'],
  'stat 不對': [d => { d.evidence[0].stat = 'max'; }, 'stat 不在允許的值裡'],
  'phase 不對': [d => { d.evidence[0].phase = 'up'; }, 'phase 不在允許的值裡'],
  'rel 不對': [d => { d.compare[0].rel = '<'; }, 'rel 不在允許的值裡'],
  'why 不對': [d => { d.steps[0].why = 'fun'; }, 'why 不在允許的值裡'],
  'basis 不對': [d => { d.steps[0].basis = 'guess'; }, 'basis 不在允許的值裡'],
  '動作沒有進退階也沒寫原因': [d => { delete d.moves.find(m => m.alone).alone; }, '沒有進退階，也沒寫原因'],
  '動作沒有主要肌肉': [d => { d.moves[0].main = []; }, '沒寫主要練哪裡'],
  '同義詞表沒有': [d => { d.moves[0].key = 'ex_0000000000'; }, '同義詞表沒有'],
  '動作庫沒有': [d => { d.moves[0].lib = ['No_Such_Exercise']; }, '動作庫沒有'],
  'App 的階梯走不到': [d => { d.steps = d.steps.filter(s => !(s.easy === 'sit-to-stand' && s.hard === 'bodyweight-squat')); }, 'ladder.json 的 sit-to-stand → bodyweight-squat 在 steps.json 裡走不到'],
  '更正通知格式不對': [d => { d.studies.find(s => s.notices).notices[0].date = '2026'; }, '更正通知要有'],
  'doi 和連結不一致': [d => { d.studies.find(s => s.doi).doi = '10.1000/wrong'; }, 'doi 要和連結一致'],
  'crossref 的值不對': [d => { d.studies[0].crossref = 'yes'; }, 'crossref 要是'],
  '放錯檔': [d => { const [a, b] = Object.keys(d.files); d.files[a].push(d.files[b].pop()); }, '放錯檔'],
  '整理過程的欄位': [d => { d.evidence[0].audit_why = '測試'; }, '不可以放進來'],
  '單位的舊寫法（Nm）': [d => { d.evidence.find(e => e.unit === 'N·m').unit = 'Nm'; }, 'unit 不在 moment 允許的值裡（Nm）'],
  '單位的舊寫法（×BW）': [d => { d.evidence.find(e => e.measure === 'force' && e.unit === 'BW').unit = '×BW'; }, 'unit 不在 force 允許的值裡（×BW）'],
  '單位的舊寫法（deg）': [d => { d.evidence.find(e => e.unit === '°').unit = 'deg'; }, 'unit 不在 sway 允許的值裡（deg）'],
  '體重倍數的 load 沒有 scale': [d => { delete d.evidence.find(e => e.measure === 'load' && e.unit === 'BW').scale; }, '要寫 scale 100'],
  'ratio 沒有 scale': [d => { delete d.evidence.find(e => e.unit === 'ratio').scale; }, '要寫 scale 100'],
  'scale 不是 100': [d => { d.evidence.find(e => e.unit === 'ratio').scale = 10; }, '要寫 scale 100'],
  '不該有 scale 的列有 scale（force 的 BW）': [d => { d.evidence.find(e => e.measure === 'force' && e.unit === 'BW').scale = 100; }, 'scale 只給'],
  '不該有 scale 的列有 scale（%MVIC）': [d => { d.evidence.find(e => e.unit === '%MVIC').scale = 100; }, 'scale 只給'],
  'crossref 不能寫 unchecked': [d => { d.studies.find(s => s.doi).crossref = 'unchecked'; }, 'crossref 要是'],
  '整理用語：主持人（doubt）': [d => { d.evidence[0].doubt = '能不能代表這個動作要主持人決定'; }, 'doubt 有整理資料時的用語「主持人」'],
  '整理用語：抄錄（cond）': [d => { d.compare[0].cond = '抄錄者取的近似'; }, 'cond 有整理資料時的用語「抄錄」'],
  '整理用語：研究員（note）': [d => { d.steps[0].note = '前一位研究員抄的'; }, 'note 有整理資料時的用語「研究員」'],
  '整理用語：第一輪（gaps）': [d => { d.gaps[0].say = '第一輪沒有找到，這一輪補到一篇。'; }, 'say 有整理資料時的用語「第幾輪」'],
  '整理用語：第二輪（出處）': [d => { d.steps.find(s => (s.refs || []).length).refs[0].says = '第二輪找到的'; }, 'says 有整理資料時的用語「第幾輪」'],
  '整理用語：第一版（alone）': [d => { d.moves.find(m => m.alone).alone = '第一版沒有接'; }, 'alone 有整理資料時的用語「第幾版」'],
  '整理用語：v1（who）': [d => { d.studies[0].who = '和 v1 的寫法相同'; }, 'who 有整理資料時的用語「v1」'],
  '整理用語：這個環境連不到': [d => { d.gaps[0].say = '全文在出版社網站，這個環境連不到。'; }, 'say 有整理資料時的用語「這個環境」'],
  '整理用語：主機連不上': [d => { d.compare[0].doubt = '全文主機連不上'; }, 'doubt 有整理資料時的用語「連不到」'],
  '整理用語：流程標記': [d => { d.steps[0].note = '【依據改為 inferred】只有肌電'; }, 'note 有整理資料時的用語「標記」'],
};
for (const [name, [breakIt, say]] of Object.entries(BREAK)) test(`動作關係圖：擋得住「${name}」`, () => {
  const d = load(); breakIt(d);
  const bad = problems(d);
  assert.ok(bad.some(p => p.includes(say)), `應該要有「${say}」，實際：${bad.slice(0, 3).join('｜') || '沒有問題'}`);
});

test('動作關係圖：整理用語只查說明文字，照抄原文的欄位不查', () => {
  const d = load();
  d.evidence[0].quote += ' (v1 protocol; see text/appendix)';
  d.evidence[0].head = '第一輪 | 第二輪';
  d.studies[0].title += ' v2';
  assert.deepEqual(problems(d).filter(p => p.includes('整理資料時的用語')), []);
  assert.ok(PROCESS_WORDS.length >= 20 && PROCESS_WORDS.every(([name, rx]) => name && new RegExp(rx)));
  // v1、v2 前後是英數字的不算（例如肌肉名、型號）
  const v = new RegExp(PROCESS_WORDS.find(([name]) => name === 'v1')[1]);
  assert.ok(v.test('和 v1 相同') && !v.test('EMGv1x') && !v.test('serratus anterior (Lv1)'));
});

test('動作關係圖：單位只有一種寫法，scale 只在 ratio 和體重倍數的 load', () => {
  const d = load(), all = Object.values(UNITS).flat();
  for (const old of ['Nm', 'N∙m', 'N.m', 'Nm/kg', 'N*m/BW', '×BW', 'deg', 'deg/sec', 'degree/s', 'm/s2', 'kg/kg 體重']) assert.ok(!all.includes(old), old);
  for (const e of d.evidence) assert.equal(e.scale != null, scaled(e), e.id);
  const bw = d.evidence.filter(e => e.measure === 'load' && e.unit === 'BW');
  assert.ok(bw.length >= 11 && bw.every(e => e.scale === 100 && e.value > 0 && e.value < 5), '體重倍數是 0 到 5 之間的小數，乘 100 才是 %BW');
  // 同一篇研究的伏地挺身：一般（64 %BW）比手墊高（0.55 × 100 ＝ 55 %BW）撐得多
  const pct = id => { const e = d.evidence.find(x => x.id === id); return e.value * (e.scale ?? 1); };
  assert.ok(pct('e1484') > pct('e1488') && Math.round(pct('e1488')) === 55);
});

test('動作關係圖：DOI 裡有特殊字元的，連結寫成 %XX、doi 照原樣', () => {
  const d = load(), s = d.studies.find(x => /%3C/.test(x.url));
  assert.ok(s && s.doi.includes('<') && !s.doi.includes('%3C'), 'flanagan2004 這一類');
  assert.deepEqual(problems(d).filter(p => p.includes('doi 要和連結一致')), []);
});

test('動作關係圖：App 的階梯經過中間幾階也算走得到', () => {
  const d = load(), direct = new Set(d.steps.map(s => `${s.easy} → ${s.hard}`));
  assert.ok(d.ladder.some(s => !direct.has(`${s.easy} → ${s.hard}`)), '至少有一條不是直接的（例如腳墊高伏地挺身 → 倒立伏地挺身）');
  assert.deepEqual(problems(d).filter(p => p.includes('ladder.json')), []);
});

test('動作關係圖：檢查和做資料庫都不靠 page.html', () => {
  assert.ok(!readFileSync(new URL('../../standards/graph/build.mjs', import.meta.url), 'utf8').includes('page.html'));
});

test('動作關係圖：資料庫建得起來，七種線都查得到，幾個查詢的結果對', async t => {
  const { DatabaseSync } = await import('node:sqlite').catch(() => ({}));
  if (!DatabaseSync) return t.skip('這個版本的 Node 沒有 node:sqlite');
  const d = load(), db = new DatabaseSync(':memory:');
  db.exec('BEGIN;' + sql(d) + 'COMMIT;');
  const all = (q, ...a) => db.prepare(q).all(...a).map(r => ({ ...r })), n = q => db.prepare(`SELECT COUNT(*) AS n FROM ${q}`).get().n, col = (q, ...a) => all(q, ...a).map(r => Object.values(r)[0]);
  assert.deepEqual(all('PRAGMA foreign_key_check'), []);

  // 總數
  assert.equal(n('moves'), 192);
  assert.equal(n('muscles'), 29);
  assert.equal(n('regions'), 8);
  assert.equal(n('bases'), 4);
  assert.equal(n('whys'), 12);
  assert.equal(n('studies'), d.studies.length);
  assert.equal(n('evidence'), d.evidence.length);
  assert.equal(n('compare'), d.compare.length);
  assert.equal(n('steps'), d.steps.length);
  assert.equal(n('step_refs'), d.steps.reduce((k, s) => k + (s.refs || []).length, 0));
  assert.equal(n('gaps'), d.gaps.length);
  assert.equal(n('roles'), d.moves.reduce((k, m) => k + m.main.length + m.assist.length, 0));
  assert.equal(n('move_lib'), d.moves.reduce((k, m) => k + m.lib.length, 0));
  assert.equal(n('notices'), d.studies.reduce((k, s) => k + (s.notices || []).length, 0));
  assert.equal(n('evidence WHERE muscle IS NULL'), d.evidence.filter(e => !e.muscle).length);

  // 七種線：每一種都回傳 a、b，而且查得到東西
  for (const v of ['edge_muscle', 'edge_region', 'edge_step', 'edge_similar', 'edge_study', 'edge_more', 'edge_same']) {
    assert.ok(n(v) > 0, v);
    assert.deepEqual(Object.keys(db.prepare(`SELECT * FROM ${v} LIMIT 1`).get()).slice(0, 2), ['a', 'b'], v);
    assert.equal(n(`${v} WHERE a NOT IN (SELECT id FROM moves) OR b NOT IN (SELECT id FROM moves) OR a = b`), 0, v);
  }
  assert.equal(n('edge_step'), d.steps.length);
  assert.equal(n('edge_more'), new Set(d.compare.filter(c => c.rel === '>').map(c => [c.hi, c.lo, c.muscle || '', c.measure].join('|'))).size);
  for (const v of ['edge_muscle', 'edge_region', 'edge_similar', 'edge_study', 'edge_same']) assert.equal(n(`${v} WHERE a >= b`), 0, `${v} 每一對只出現一次`);
  assert.equal(n('edge_similar WHERE score <= 0 OR score > 1'), 0);
  for (const v of ['move_region', 'emg', 'trains', 'level', 'move_summary']) assert.ok(n(v) > 0, v);
  assert.equal(n('level'), 192);
  assert.equal(n('move_summary'), 192);

  // 伏地挺身：下一階、上一階、階數
  assert.deepEqual(col("SELECT b FROM edge_step WHERE a = 'push-up' ORDER BY b"), ['dip', 'feet-up-push-up', 'narrow-push-up', 'push-up-plus', 'single-arm-push-up', 'suspended-push-up']);
  assert.deepEqual(col("SELECT a FROM edge_step WHERE b = 'push-up' ORDER BY a"), ['incline-push-up', 'knee-push-up', 'wide-push-up']);
  assert.deepEqual(all("SELECT move, lv FROM level WHERE move IN ('wall-push-up', 'incline-push-up', 'push-up', 'feet-up-push-up') ORDER BY lv"),
    [{ move: 'wall-push-up', lv: 0 }, { move: 'incline-push-up', lv: 1 }, { move: 'push-up', lv: 2 }, { move: 'feet-up-push-up', lv: 3 }]);
  // 深蹲主要練腿和髖臀，背是協助
  assert.deepEqual(col("SELECT region FROM move_region WHERE move = 'squat' AND role = 'main' ORDER BY region"), ['腿', '髖臀'].sort());
  assert.deepEqual(col("SELECT region FROM move_region WHERE move = 'squat' AND role = 'assist'"), ['背']);
  assert.deepEqual(col("SELECT muscle FROM roles WHERE move = 'squat' AND role = 'main' ORDER BY seq"), ['quad', 'glute-max']);
  // 臥推和伏地挺身：主要都練胸大肌和三角肌前束；同一個部位；有研究同時量過；作者寫過沒有差別
  assert.deepEqual(col("SELECT muscle FROM edge_muscle WHERE a = 'bench-press' AND b = 'push-up' ORDER BY muscle"), ['delt-front', 'pec-mid']);
  assert.deepEqual(col("SELECT region FROM edge_region WHERE a = 'bench-press' AND b = 'push-up' ORDER BY region"), ['肩', '胸'].sort());
  assert.ok(db.prepare("SELECT n FROM edge_study WHERE a = 'bench-press' AND b = 'push-up'").get().n >= 2);
  assert.ok(n("edge_same WHERE a = 'bench-press' AND b = 'push-up' AND muscle = 'pec-mid' AND measure = 'emg'") === 1);
  const score = (a, b) => db.prepare('SELECT score FROM edge_similar WHERE a = ? AND b = ?').get(a, b)?.score ?? 0;
  assert.ok(score('incline-push-up', 'push-up') >= 0.8 && score('incline-push-up', 'push-up') > score('push-up', 'squat'), '上斜伏地挺身比深蹲更像伏地挺身');
  // 作者寫的比較：深蹲的股四頭肌比臀推長得多，臀推的臀大肌肌電比深蹲高
  assert.equal(n("edge_more WHERE a = 'squat' AND b = 'hip-thrust' AND muscle = 'quad' AND measure = 'growth'"), 1);
  assert.ok(db.prepare("SELECT studies FROM edge_more WHERE a = 'hip-thrust' AND b = 'squat' AND muscle = 'glute-max' AND measure = 'emg'").get().studies >= 2);
  // 跳階：只有特別留下的那一條，階數不算它
  assert.deepEqual(all('SELECT a, b, basis FROM edge_step WHERE skip = 1'), [{ a: 'assisted-pull-up', b: 'pull-up', basis: 'inferred' }]);
  assert.deepEqual(all("SELECT move, lv FROM level WHERE move IN ('assisted-pull-up', 'chin-up', 'pull-up') ORDER BY lv"),
    [{ move: 'assisted-pull-up', lv: 2 }, { move: 'chin-up', lv: 3 }, { move: 'pull-up', lv: 4 }]);
  // 沒有進退階的動作都寫了原因；肌電的中位數落在各篇的最低和最高之間
  assert.equal(n('move_summary WHERE has_step = 0'), n('moves WHERE alone IS NOT NULL'));
  assert.equal(n('move_summary s JOIN moves m ON m.id = s.move WHERE s.has_step = 0 AND m.alone IS NULL'), 0);
  assert.equal(n('emg WHERE pct < lo OR pct > hi OR n < 1'), 0);
  assert.equal(n("emg_study e JOIN evidence x ON x.move = e.move AND x.muscle = e.muscle AND x.study = e.study WHERE x.measure = 'emg' AND x.unit = '%MVIC' AND x.stat = 'mean'"),
    d.evidence.filter(e => e.measure === 'emg' && e.unit === '%MVIC' && e.stat === 'mean').length);
  assert.ok(db.prepare("SELECT n FROM emg WHERE move = 'squat' AND muscle = 'quad'").get().n >= 2);
  // 更正通知和 Crossref
  assert.equal(n("notices WHERE study = 'yoshiko2021' AND kind = 'author-correction' AND date = '2021-07-29'"), 1);
  assert.equal(n("studies WHERE (doi IS NULL) <> (crossref = 'no-doi')"), 0);
  assert.equal(n("studies WHERE crossref NOT IN ('ok', 'not-found', 'no-doi')"), 0);
  assert.equal(n("studies WHERE doi IS NOT NULL AND url NOT LIKE 'https://doi.org/%'"), 0);
  // scale：只有 ratio 和體重倍數的 load 有，乘起來就是百分比；資料庫自己也擋（CHECK）
  assert.equal(n("evidence WHERE (scale IS NOT NULL) <> (unit = 'ratio' OR (measure = 'load' AND unit = 'BW'))"), 0);
  assert.equal(db.prepare("SELECT ROUND(value * scale) AS pct FROM evidence WHERE id = 'e1490'").get().pct, 70);
  assert.throws(() => db.exec("UPDATE evidence SET scale = 100 WHERE id = (SELECT id FROM evidence WHERE unit = '%MVIC' LIMIT 1)"), /CHECK/);
  assert.throws(() => db.exec("UPDATE studies SET crossref = 'unchecked' WHERE id = (SELECT id FROM studies LIMIT 1)"), /CHECK/);
});

/* ── App 裡的那一小塊（STD.graph）：standards/graph/app.mjs ── */
import { appGraph, appGraphText, levels, firstAuthor, REGIONS, REFS } from '../../standards/graph/app.mjs';
import { blockText, PAGE as APP_PAGE } from '../../standards/embed.mjs';

test('App 的關係圖（STD.graph）：第幾階是最長的前置鏈，跳階的不算；繞一圈會說', () => {
  const ms = ['a', 'b', 'c', 'd', 'e'].map(id => ({ id }));
  const lv = levels(ms, [{ easy: 'a', hard: 'b' }, { easy: 'b', hard: 'c' }, { easy: 'a', hard: 'c' }, { easy: 'a', hard: 'd', skip: true }, { easy: 'c', hard: 'd' }]);
  assert.deepEqual([...lv], [['a', 0], ['b', 1], ['c', 2], ['d', 3], ['e', 0]]);
  assert.equal(levels(ms, [{ easy: 'a', hard: 'b' }, { easy: 'a', hard: 'd', skip: true }]).get('d'), 0, '只有跳階連過來的還是第一階');
  assert.throws(() => levels(ms, [{ easy: 'a', hard: 'b' }, { easy: 'b', hard: 'a' }]), /繞了一圈/);
  const g = appGraph(), by = new Map(g.moves.map(m => [m.id, m]));
  for (const s of g.steps) if (!s.skip) assert.ok(by.get(s.hard).level > by.get(s.easy).level, `${s.easy} → ${s.hard}`);
  assert.equal(by.get('push-up').level, 2);
  assert.equal(Math.max(...g.moves.map(m => m.level)), 6, '最多七階');
});

test('App 的關係圖（STD.graph）：只放畫面用到的欄位；出處最多兩篇、不重複、只有 https 的，寫成「第一作者 年份」', () => {
  const g = appGraph(), d = load();
  assert.deepEqual(g.regions, REGIONS);
  assert.equal(g.moves.length, 192); assert.equal(g.muscles.length, 29); assert.equal(g.steps.length, d.steps.length);
  const keys = list => [...new Set(list.flatMap(o => Object.keys(o)))].sort();
  assert.deepEqual(keys(g.moves), ['assist', 'en', 'gear', 'id', 'key', 'level', 'lib', 'main', 'pose', 'zh']);
  assert.deepEqual(keys(g.muscles), ['en', 'id', 'region', 'zh']);
  assert.deepEqual(keys(g.steps), ['easy', 'hard', 'refs', 'skip', 'why']);
  assert.equal(g.moves.filter(m => m.key || m.lib).length, 160, '192 個裡對得到 App 動作的有 160 個');
  const mus = new Map(g.muscles.map(u => [u.id, u]));
  for (const m of g.moves) assert.ok(REGIONS.includes(mus.get(m.main[0]).region), m.id);
  const used = new Set();
  for (const s of g.steps) { assert.ok(s.why in WHYS); const r = s.refs || []; assert.ok(r.length <= REFS && new Set(r).size === r.length, `${s.easy} → ${s.hard}`); for (const id of r) { assert.ok(g.studies[id], id); used.add(id); } }
  assert.deepEqual(Object.keys(g.studies).sort(), [...used].sort(), '只放畫面上列得到的研究');
  for (const [label, url] of Object.values(g.studies)) { assert.match(url, /^https:\/\//); assert.match(label, /^\S.* \d{4}$/); }
  assert.deepEqual(['Kim & Jeon', 'Burnett A, Beard A, Netto K', 'Scattone Silva et al.', 'San Juan JG'].map(firstAuthor), ['Kim', 'Burnett', 'Scattone Silva', 'San Juan']);
  /* 網址不是 https 的研究不放，那一階的出處就少一篇 */
  const st = d.steps.find(s => (s.refs || []).length), id = st.refs[0].study;
  const bad = appGraph({ ...d, studies: d.studies.map(x => (x.id === id ? { ...x, url: 'http://example.com/' } : x)) });
  assert.ok(!(id in bad.studies)); assert.ok(!bad.steps.some(s => (s.refs || []).includes(id)));
  assert.throws(() => appGraph({ ...d, steps: [...d.steps, { id: 'x', easy: 'push-up', hard: 'nope', why: 'load' }] }), /沒有「nope」這個動作/);
});

test('App 的關係圖（STD.graph）：寫在網頁裡的就是這一塊（一列一筆），沒有別的欄位混進去', () => {
  const text = appGraphText(), html = readFileSync(APP_PAGE, 'utf8');
  assert.ok(blockText().includes(`const GRAPH = ${text};`));
  assert.ok(html.includes(`const GRAPH = ${text};`), '網頁裡的 STD.graph 跟 standards/graph/ 不一樣：跑 node standards/embed.mjs');
  assert.deepEqual(Function(`return ${text}`)(), appGraph());
  assert.ok(text.length < 80000, `這一塊有 ${text.length} 個字，太大了`);
  for (const w of ['"basis"', '"quote"', '"doi"', '"authors"', '"groupZh"', '"note"']) assert.ok(!text.includes(w), w);
});

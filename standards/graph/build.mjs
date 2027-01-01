// 把這個資料夾的 json 變成一份 graph.sql（動作、肌肉、文獻、進退階），並檢查資料對不對。node standards/graph/build.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rowByKey } from '../../cli/lib/exercise-names.mjs';

const dir = fileURLToPath(new URL('.', import.meta.url)), json = f => JSON.parse(readFileSync(dir + f, 'utf8'));
export const WHYS = { load: '重量變大', balance: '更不穩', kneel: '要跪', rotate: '多了轉體', back: '下背負擔', 'front-leg': '前腳負擔', knee: '膝蓋負擔', depth: '活動範圍更大', overhead: '舉過頭', lever: '力臂變長', speed: '要快、要跳', skill: '技術、協調' };

export function load() {
  const page = readFileSync(dir + '../../運動筆記.html', 'utf8').match(/id="cat-builtin">(.*?)<\/script>/s);
  const lib = JSON.parse(page[1]).items;
  return { muscles: json('muscles.json'), moves: json('moves.json'), studies: json('studies.json'), evidence: json('evidence.json'), steps: json('steps.json'), gaps: json('gaps.json'), ladder: json('../ladder.json').steps, lib };
}

export function problems(d) {
  const out = [], ids = (name, rows) => { const s = new Set(rows.map(r => r.id)); if (s.size !== rows.length) out.push(`${name} 有重複的 id`); return s; };
  const M = ids('moves', d.moves), U = ids('muscles', d.muscles), S = ids('studies', d.studies), L = new Set(d.lib.map(x => x.id));
  ids('evidence', d.evidence);
  const libs = new Set(), nums = q => (q.normalize('NFKC').replace(/·/g, '.').match(/\d+(?:\.\d+)?|\.\d+/g) || []).map(Number);
  for (const m of d.moves) {
    if (!m.main.length) out.push(`${m.id}：沒寫主要練哪裡`);
    for (const x of [...m.main, ...m.assist]) if (!U.has(x)) out.push(`${m.id}：沒有這塊肌肉 ${x}`);
    if (new Set([...m.main, ...m.assist]).size !== m.main.length + m.assist.length) out.push(`${m.id}：肌肉重複`);
    if (m.key && !rowByKey(m.key)) out.push(`${m.id}：同義詞表沒有 ${m.key}`);
    for (const x of m.lib || []) { if (!L.has(x)) out.push(`${m.id}：動作庫沒有 ${x}`); if (libs.has(x)) out.push(`${m.id}：${x} 已經在別的動作裡`); libs.add(x); }
  }
  for (const s of d.studies) if (!/^https:\/\//.test(s.url) || !s.title || !s.authors || !s.year) out.push(`${s.id}：篇名、作者、年、連結要寫齊`);
  for (const e of d.evidence) {
    const w = `evidence ${e.id}`;
    if (!M.has(e.move) || !U.has(e.muscle) || !S.has(e.study)) out.push(`${w}：動作、肌肉或文獻的 id 不對`);
    if (!e.quote || !nums(e.quote).includes(Math.abs(e.value))) out.push(`${w}：引文裡沒有 ${e.value}`);
  }
  const next = new Map(), have = new Set();
  for (const s of d.steps) {
    const w = `${s.easy} → ${s.hard}`;
    if (!M.has(s.easy) || !M.has(s.hard)) out.push(`${w}：沒有這個動作`);
    if (!WHYS[s.why]) out.push(`${w}：why 不對`);
    if (have.has(w)) out.push(`${w}：重複`);
    have.add(w); next.set(s.easy, [...(next.get(s.easy) || []), s.hard]);
    if (['study', 'inferred'].includes(s.basis) && !(s.refs || []).length) out.push(`${w}：沒有出處`);
    for (const r of s.refs || []) if (!S.has(r.study) || !r.says || !r.quote) out.push(`${w}：出處 ${r.study} 要有說了什麼和原文`);
  }
  const state = new Map(), walk = (n, path) => {
    if (state.get(n) === 1) { out.push(`進退階繞圈：${[...path, n].join(' → ')}`); return; }
    if (state.get(n) === 2) return;
    state.set(n, 1); for (const m of next.get(n) || []) walk(m, [...path, n]); state.set(n, 2);
  };
  for (const n of next.keys()) walk(n, []);
  for (const s of d.ladder) if (!have.has(`${s.easy} → ${s.hard}`)) out.push(`ladder.json 的 ${s.easy} → ${s.hard} 不在 steps.json`);
  return out;
}

export function sql(d) {
  const q = v => (v == null || v === '' ? 'NULL' : typeof v === 'number' ? String(v) : `'${String(v).replace(/'/g, "''").replace(/\s*\n\s*/g, ' ')}'`);
  const put = (t, rows) => rows.map(r => `INSERT INTO ${t} VALUES (${r.map(q).join(', ')});`).join('\n');
  const gap = new Map(d.gaps.map(g => [g.move, g.say])), at = new Map(d.moves.flatMap(m => (m.lib || []).map(l => [l, m.id])));
  return [readFileSync(dir + 'schema.sql', 'utf8').trim(),
    put('muscles', d.muscles.map(m => [m.id, m.zh, m.en, m.lib, m.region])),
    put('whys', Object.entries(WHYS)),
    put('moves', d.moves.map(m => [m.id, m.zh, m.en, m.family, m.gear, m.stance, m.key, m.alone, gap.get(m.id)])),
    put('library', d.lib.map(x => [x.id, x.zh, x.en, x.ja, x.eq, x.cat, x.pm[0], at.get(x.id)])),
    put('roles', d.moves.flatMap(m => [...m.main.map(u => [m.id, u, 'main']), ...m.assist.map(u => [m.id, u, 'assist'])])),
    put('studies', d.studies.map(s => [s.id, s.authors, s.year, s.title, s.url, s.read, s.n, s.who, s.design])),
    put('evidence', d.evidence.map(e => [e.id, e.move, e.muscle, e.study, e.measure, e.unit, e.stat, e.value, e.sd, e.cond, e.load, e.quote, e.head, e.doubt])),
    put('steps', d.steps.map((s, i) => [i + 1, s.easy, s.hard, s.why, s.basis, s.note])),
    put('step_refs', d.steps.flatMap((s, i) => (s.refs || []).map(r => [i + 1, r.study, r.says, r.quote])))].join('\n\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = load(), bad = problems(d);
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  writeFileSync(dir + 'graph.sql', sql(d)); console.log('寫好 graph.sql');
}

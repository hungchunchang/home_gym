// 檢查 sources.json 和 moves/*.json：格式、出處、能不能拿來打分數。npm test 會跑；也可以 node standards/check.mjs。
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rowByKey } from '../cli/lib/exercise-names.mjs';
import * as model from './model.mjs';

const dir = fileURLToPath(new URL('.', import.meta.url));
const json = f => JSON.parse(readFileSync(dir + f, 'utf8'));
export const BASIS = { measured: '研究量到的', review: '回顧文章的分類', protocol: '研究規定的做法', expert: '技術文章', definition: '動作的定義' };
const CAN_SCORE = ['measured', 'review', 'protocol', 'definition'];
export const READ = { full: '全文', abstract: '只讀摘要', secondary: '只讀到別人的整理' };

export function load() {
  return { sources: json('sources.json'), moves: readdirSync(dir + 'moves').filter(f => f.endsWith('.json')).sort().map(f => ({ file: f, ...json('moves/' + f) })).sort((a, b) => a.order - b.order) };
}

export function problems({ sources, moves }) {
  const out = [], used = new Set(), seen = new Set();
  const refs = (at, list) => (list || []).forEach(r => {
    used.add(r.src);
    if (!sources[r.src]) out.push(`${at}：沒有這篇出處 ${r.src}`);
    if (!r.says) out.push(`${at}：${r.src} 沒寫它說了什麼`);
  });
  for (const [id, s] of Object.entries(sources)) {
    if (!s.authors || !s.year || !s.title || !s.about) out.push(`出處 ${id}：authors、year、title、about 要寫齊`);
    if (!/^https:\/\//.test(s.url || '')) out.push(`出處 ${id}：url 要是 https`);
    if (!READ[s.read]) out.push(`出處 ${id}：read 要是 ${Object.keys(READ).join('、')}`);
  }
  for (const m of moves) {
    const at = m.file;
    if (m.file !== m.id + '.json') out.push(`${at}：檔名要跟 id 一樣`);
    if (!m.zh || !m.en || !Array.isArray(m.checks) || !Array.isArray(m.gaps) || !m.gaps.length) out.push(`${at}：zh、en、checks、gaps 要寫（gaps 至少一條：還不知道什麼）`);
    for (const k of m.keys || []) { if (!rowByKey(k)) out.push(`${at}：同義詞表沒有 ${k}`); if (seen.has(k)) out.push(`${at}：${k} 已經在別的動作裡`); seen.add(k); }
    refs(`${at} teach`, (m.teach || []).flatMap(t => t.refs || []));
    for (const c of m.checks) {
      const w = `${at} ${c.id}`;
      if (!c.zh || !['low', 'top', 'setup'].includes(c.at)) out.push(`${w}：zh、at（low、top、setup）要寫`);
      if (!['score', 'show'].includes(c.use)) out.push(`${w}：use 要是 score 或 show`);
      if (!BASIS[c.basis]) out.push(`${w}：basis 要是 ${Object.keys(BASIS).join('、')}`);
      if (c.min == null && c.max == null && !c.personal) out.push(`${w}：min、max、personal 至少要有一個`);
      if (c.min != null && c.max != null && c.min > c.max) out.push(`${w}：min 比 max 大`);
      if (c.unit === 'deg') for (const v of [c.min, c.max]) if (v != null && (v < 0 || v > 180)) out.push(`${w}：角度要在 0–180`);
      refs(w, c.refs);
      if (c.basis !== 'definition' && !(c.refs || []).length) out.push(`${w}：沒有出處`);
      if (c.basis === 'definition' && !c.note) out.push(`${w}：動作的定義也要寫 note，說清楚數字怎麼來`);
      if (c.use === 'score') {
        if (!CAN_SCORE.includes(c.basis)) out.push(`${w}：${BASIS[c.basis]}不能拿來打分數`);
        if (!m.camera || c.unit !== 'deg') out.push(`${w}：鏡頭量不到的不能打分數`);
        if (c.basis !== 'definition' && !(c.refs || []).some(r => sources[r.src] && sources[r.src].read === 'full')) out.push(`${w}：打分數的標準至少要有一篇讀過全文`);
        if (c.personal && !c.personal.ok) out.push(`${w}：公式還沒跟真人的數字對過，不能打分數`);
      }
      if (c.personal && (typeof model[c.personal.fn] !== 'function' || !c.personal.inputs || !c.personal.why)) out.push(`${w}：personal 的 fn 要在 model.mjs 裡，inputs、why 要寫`);
    }
  }
  for (const id of Object.keys(sources)) if (!used.has(id)) out.push(`出處 ${id}：沒有動作用到`);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bad = problems(load());
  console.log(bad.length ? bad.join('\n') : '沒有問題');
  process.exitCode = bad.length ? 1 : 0;
}

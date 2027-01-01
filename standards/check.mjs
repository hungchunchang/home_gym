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
/* 不是期刊論文的出處要標是哪一種（kind）；讀的是預印本、研討會論文，同一個研究後來有期刊版的，期刊版的 DOI 寫在 pub */
export const KIND = { preprint: '預印本', conference: '研討會論文', thesis: '碩士論文', guide: '手冊', book: '書' };

/* catalog.json：動作庫（圖示/動作庫.js）裡跟已經畫好的示範是同一個動作的。寫成「姿勢」或「姿勢:手裡拿的」→ 動作庫的代號；這裡攤平成 代號 → 姿勢:手裡拿的 */
export const catalogOf = raw => { const o = {}; for (const [v, ids] of Object.entries(raw)) for (const id of ids) o[id] = o[id] ? o[id] + '|' + v : v; return o; };
export function load() {
  return { sources: json('sources.json'), extra: json('extra.json'), ladder: json('ladder.json'), norms: json('norms.json'), catalog: catalogOf(json('catalog.json')), moves: readdirSync(dir + 'moves').filter(f => f.endsWith('.json')).sort().map(f => ({ file: f, ...json('moves/' + f) })).sort((a, b) => a.order - b.order) };
}

/* ladder.json：哪個動作比哪個簡單（easy → hard）、差在哪（why）、依據（basis）。study 要有出處；inferred 是照那篇的結果推的；definition 照動作定義；coach 是教練經驗 */
export const WHY = { load: '重量', balance: '平衡', kneel: '要跪', rotate: '多了轉體', back: '下背負擔', 'front-leg': '前腳負擔', knee: '膝蓋負擔', depth: '蹲的深度', overhead: '舉過頭' };
export const LADDER_BASIS = { study: '研究', inferred: '照研究推算', definition: '依動作定義', coach: '教練經驗' };

export function problems({ sources, moves, extra = [], ladder = { moves: {}, steps: [] }, norms = [] }) {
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
    if (s.kind != null && !KIND[s.kind]) out.push(`出處 ${id}：kind 要是 ${Object.keys(KIND).join('、')}`);
    if (s.pub != null && !/^https:\/\/doi\.org\/10\./.test(s.pub)) out.push(`出處 ${id}：pub（期刊版）要是 https://doi.org/ 的連結`);
    /* 連結要直接開那一篇：有 DOI 的寫 https://doi.org/…；期刊沒給 DOI 的連到 PubMed Central；兩種都不是的（手冊、碩士論文、研討會論文）要寫 kind，畫面上才會標出來 */
    if (!/^https:\/\/doi\.org\/10\.\d{4,9}\/\S+$/.test(s.url || '') && !/^https:\/\/pmc\.ncbi\.nlm\.nih\.gov\/articles\/PMC\d+\/?$/.test(s.url || '') && !s.kind) out.push(`出處 ${id}：url 要是 https://doi.org/…（期刊沒給 DOI 的連到 PubMed Central）；不是期刊論文的要寫 kind`);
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
  /* extra.json：動作以外、畫面上也有寫出來的標準（超慢跑的步頻、用身高估身材），一樣要有出處 */
  for (const e of extra) {
    if (!e.id || !e.zh) out.push(`extra.json ${e.id || '?'}：id、zh 要寫`);
    refs(`extra.json ${e.id}`, e.refs);
    if (!(e.refs || []).length) out.push(`extra.json ${e.id}：沒有出處`);
  }
  /* norms.json：身體檢定的常模。f、m 各一張表，一列是 [從幾歲, 到幾歲（null 是以上）, 一般範圍從, 到, 哪一篇]；兩張表重疊的年齡用前面那一列 */
  for (const n of norms) {
    if (!n.id || !n.zh || !n.unit || !n.band) out.push(`norms.json ${n.id || '?'}：id、zh、unit、band 要寫`);
    for (const x of ['f', 'm']) for (const r of n[x] || [null]) {
      const at = `norms.json ${n.id} ${x} ${r ? r[0] : ''}`;
      if (!Array.isArray(r) || r.length !== 5) { out.push(`${at}：一列要有五格`); continue; }
      if (!Number.isInteger(r[0]) || (r[1] !== null && !(r[1] > r[0]))) out.push(`${at}：年齡不對`);
      if (!(r[2] < r[3])) out.push(`${at}：範圍不對`);
      used.add(r[4]); if (!sources[r[4]]) out.push(`${at}：沒有這篇出處 ${r[4]}`);
    }
  }
  /* ladder.json */
  const LM = ladder.moves, pair = new Set(), taken = new Set();
  for (const [id, m] of Object.entries(LM)) {
    if (!m.key && !m.cat) out.push(`ladder.json ${id}：key、cat 至少要有一個`);
    if (m.key && !rowByKey(m.key)) out.push(`ladder.json ${id}：同義詞表沒有 ${m.key}`);
    if (!m.key && !m.zh) out.push(`ladder.json ${id}：沒有 key 的要寫 zh`);
    for (const k of [m.key, m.cat].filter(Boolean)) { if (taken.has(k)) out.push(`ladder.json ${id}：${k} 已經在別的動作裡`); taken.add(k); }
    if (m.alone ? !(m.key && m.pose) : !ladder.steps.some(s => s.easy === id || s.hard === id)) out.push(m.alone ? `ladder.json ${id}：alone（只有圖和示範、沒有接到別的動作）要有 key 和 pose` : `ladder.json ${id}：沒有接到別的動作`);   // alone：別的清單常收的基本動作，只在這裡登記它的圖
  }
  for (const s of ladder.steps) {
    const at = `ladder.json ${s.easy} → ${s.hard}`, study = s.basis === 'study' || s.basis === 'inferred';
    if (!LM[s.easy] || !LM[s.hard] || s.easy === s.hard) out.push(`${at}：兩個動作都要在 moves 裡`);
    if (!WHY[s.why]) out.push(`${at}：why 要是 ${Object.keys(WHY).join('、')}`);
    if (!LADDER_BASIS[s.basis]) out.push(`${at}：basis 要是 ${Object.keys(LADDER_BASIS).join('、')}`);
    if (study !== !!(s.refs || []).length) out.push(`${at}：${study ? '沒有出處' : '有出處的 basis 要寫 study 或 inferred'}`);
    if (pair.has(s.easy + ' ' + s.hard)) out.push(`${at}：寫了兩次`); pair.add(s.easy + ' ' + s.hard);
    refs(at, s.refs);
  }
  const harder = (id, seen = []) => ladder.steps.filter(s => s.easy === id).some(s => seen.includes(s.hard) || harder(s.hard, [...seen, s.hard]));
  for (const id of Object.keys(LM)) if (harder(id, [id])) { out.push(`ladder.json ${id}：一路往難的走會繞回來`); break; }
  for (const id of Object.keys(sources)) if (!used.has(id)) out.push(`出處 ${id}：沒有動作用到`);
  return out;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const bad = problems(load());
  console.log(bad.length ? bad.join('\n') : '沒有問題');
  process.exitCode = bad.length ? 1 : 0;
}

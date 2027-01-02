// 把這個資料夾的 json 變成一份 graph.sql（動作、肌肉、研究、數字、比較、進退階），並檢查資料對不對。
// node standards/graph/build.mjs            檢查，通過就寫 graph.sql（不進 git）
// node standards/graph/build.mjs --sqlite x.sqlite   另外用 Node 內建的 sqlite 做出 x.sqlite（沒有 sqlite3 指令時用）
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rowByKey } from '../../cli/lib/exercise-names.mjs';

const dir = fileURLToPath(new URL('.', import.meta.url)), json = f => JSON.parse(readFileSync(dir + f, 'utf8'));

// ---- 允許的值 ----
export const WHYS = { load: '重量變大', balance: '更不穩', kneel: '要跪', rotate: '多了轉體', back: '下背負擔', 'front-leg': '前腳負擔', knee: '膝蓋負擔', depth: '活動範圍更大', overhead: '舉過頭', lever: '力臂變長', speed: '要快、要跳', skill: '技術、協調' };
export const BASES = { study: '研究直接比過', inferred: '照研究數字推的', definition: '照動作定義', coach: '教練常規' };
// 每一種 measure 可以用的 unit。同一個單位只有一種寫法：力矩 N·m（每公斤體重 N·m/kg、除以體重 N·m/BW）、角度 °、角速度 °/s、
// 體重的倍數 BW（不寫 ×BW）。數字照原文，不換算；要加新的單位就加在這裡
export const UNITS = {
  emg: ['%MVIC', '%other', 'ratio'],
  growth: ['%'],
  load: ['kg', 'lb', 'N', '%', '%BW', 'BW'],
  moment: ['N·m', 'N·m/kg', 'N·m/BW', 'N·m/(kg·cm)', 'N·cm', 'BW·m', '%max'],
  force: ['N', 'N/kg', 'N·s', 'BW', '%BW', '倍槓重'],
  sway: ['mm', 'cm', 'mm/s', 'cm/s', 'm/s²', '°', '°/s'],
};
// value 乘 scale（100）才是百分比的兩種列：unit 是 ratio 的，和 load 裡 unit 是 BW（撐了體重的幾倍、1RM 是體重的幾倍）的
export const scaled = e => e.unit === 'ratio' || (e.measure === 'load' && e.unit === 'BW');
export const MEASURES = Object.keys(UNITS), STATS = ['mean', 'peak', 'unknown'], PHASES = ['whole', 'con', 'ecc', 'iso'], RELS = ['>', '='];
const NEED_MUSCLE = ['emg', 'growth'], MAY_MUSCLE = ['emg', 'growth', 'force'];   // force 可以帶肌肉（模型估計的肌肉力）；load、moment、sway 不分肌肉
const READS = ['full', 'abstract'], AUDITS = ['ok', 'fix', 'adj'], DESIGNS = ['emg', 'hypertrophy', 'biomech', 'review', 'other'];
const CROSSREF = ['ok', 'not-found', 'no-doi'], NOTICES = ['correction', 'corrigendum', 'author-correction'], ROLE_BASIS = ['emg', 'anatomy'];
// 不是 study 的跳階照規則不留；這裡列的是特別決定留下的例外（那一條要寫 skip_note 說明為什麼留）
export const KEPT_SKIPS = new Set(['s138']);
// 整理資料時的過程欄位，不可以進這個公開的資料夾
const PRIVATE = ['text', 'texts', 'by', 'groups', 'audit_file', 'audit_why', 'audit_note', 'adj', 'patch', 'basis_orig', 'basis_review', 'basis_check', 'review', 'review_file', 'review_why', 'skip_via'];
// 整理資料時的用語：誰抄的、誰決定、第幾輪、哪個網站連不到、內部的檔案和待查的清單。讀資料的人不知道這些是什麼，
// 所以說明文字（cond、doubt、note、says、say、who、alone…）不可以出現；要寫的是資料本身（原文哪裡沒寫清楚、沒有讀到全文、這份資料沒有這個動作）。
// 每一項是 [名稱, 正規表示式]；照抄原文的欄位和 id 不查（NOT_PROSE）
export const PROCESS_WORDS = [
  ['主持人', '主持人'],
  ['抄錄', '抄錄'],
  ['研究員', '研究員'],
  ['複查', '複查'],
  ['重查', '重查'],
  ['對帳', '對帳'],
  ['補查', '補查'],
  ['子代理', '子代理'],
  ['第幾輪', '(第[一二三四]|這一?|兩|上一?|前一?|本)輪'],
  ['第幾版', '第[一二]版'],
  ['v1', '(?<![A-Za-z0-9])v[12](?![A-Za-z0-9])'],
  ['這個環境', '這個環境'],
  ['連不到', '連不[到上]'],
  ['抓不到', '抓不到'],
  ['主機', '主機'],
  ['名單', '名單'],
  ['清單', '清單'],
  ['標記', '[【】]'],
  ['文字檔', 'text ?檔|text/|摘要檔|文字檔|全文檔|原檔'],
  ['讀取工具', '讀取工具'],
  ['人工對', '請人工|人工對'],
  ['前一位', '[前上]一位|抽查'],
];
const WORD_RX = PROCESS_WORDS.map(([name, rx]) => [name, new RegExp(rx)]);
const NOT_PROSE = new Set(['quote', 'head', 'title', 'authors', 'url', 'doi', 'id', 'study', 'move', 'muscle', 'hi', 'lo', 'easy', 'hard', 'key', 'lib']);
// 常見的簡體字（說明文字只用臺灣繁體中文；原文的 quote、head、part 不查）
const SIMP = new Set('这个们来时为说国对会过还没动进发现实间经长开关问样点么种数机电话题应当两体无产总变学习运练设备华东车门见观视觉亲边达选适钟铃锻闻项顺须领频颈风飞马驱验鸟龙龟');

/** 數字 v 有沒有在原文 q 裡：照 tools/verify.py 的 num()。全形變半形，歐式小數點（整句只有 1,5 沒有 1.5）當小數點，不看正負號。scale 的列一樣直接比 value，不換算 */
export function num(v, q) {
  q = String(q).normalize('NFKC').replace(/·/g, '.').replace(/−/g, '-').replace(/–/g, '-');
  if (/\d,\d/.test(q) && !/\d\.\d/.test(q)) q = q.replace(/(?<=\d),(?=\d)/g, '.');
  return (q.match(/\d+(?:\.\d+)?|\.\d+/g) || []).some(x => Math.abs(parseFloat(x) - Math.abs(v)) < 1e-9);
}

/** 連結是 https://doi.org/… 的取出 DOI，其他回 null */
const doiOf = url => { const m = /^https:\/\/doi\.org\/(10\.\d{4,9}\/\S+)$/.exec(url || ''); if (!m) return null; try { return decodeURIComponent(m[1]); } catch { return m[1]; } };

export function load() {
  const page = readFileSync(dir + '../../運動筆記.html', 'utf8').match(/id="cat-builtin">(.*?)<\/script>/s);
  const lib = JSON.parse(page[1]).items.map(x => x.id);
  // evidence 照動作的組拆成 evidence/<組>.json；讀進來接成一個陣列，files 記每個檔有哪幾列
  const files = Object.fromEntries(readdirSync(dir + 'evidence').filter(f => f.endsWith('.json')).sort().map(f => [f.slice(0, -5), json('evidence/' + f)]));
  const idn = e => Number(String(e.id).slice(1)) || 0;
  return { muscles: json('muscles.json'), moves: json('moves.json'), studies: json('studies.json'), evidence: Object.values(files).flat().sort((a, b) => idn(a) - idn(b)),
    files: Object.fromEntries(Object.entries(files).map(([g, rows]) => [g, rows.map(e => e.id)])),
    compare: json('compare.json'), steps: json('steps.json'), gaps: json('gaps.json'), ladder: json('../ladder.json').steps, lib };
}

export function problems(d) {
  const out = [], has = v => v != null && String(v).trim() !== '';
  const ids = (name, rows) => { const s = new Set(); for (const r of rows) { if (s.has(r.id)) out.push(`${name} 的 id 重複：${r.id}`); s.add(r.id); } return s; };
  const M = ids('moves', d.moves), U = ids('muscles', d.muscles), S = ids('studies', d.studies), L = new Set(d.lib);
  ids('evidence', d.evidence); ids('compare', d.compare); ids('steps', d.steps);
  const used = new Set(), group = new Map(d.moves.map(m => [m.id, m.group])), study = new Map(d.studies.map(s => [s.id, s]));
  const zh = (w, ...texts) => { const bad = [...new Set(texts.filter(has).join(''))].filter(c => SIMP.has(c)); if (bad.length) out.push(`${w}：說明文字有簡體字 ${bad.join('')}`); };
  // 每一列都過這一關：不可以有整理過程的欄位，說明文字不可以有整理資料時的用語（進退階的出處 refs 每一筆自己過一次，這裡不重複查）
  const prose = (w, k, v) => {
    if (NOT_PROSE.has(k) || k === 'refs') return;
    if (typeof v === 'string') { for (const [name, rx] of WORD_RX) if (rx.test(v)) out.push(`${w}：${k} 有整理資料時的用語「${name}」，請改成講資料本身`); }
    else if (Array.isArray(v)) for (const x of v) prose(w, k, x);
    else if (v && typeof v === 'object') for (const [kk, x] of Object.entries(v)) prose(w, kk, x);
  };
  const open = (w, row) => { for (const k of PRIVATE) if (k in row) out.push(`${w}：有整理過程的欄位 ${k}，不可以放進來`); for (const [k, v] of Object.entries(row)) prose(w, k, v); };

  // 肌肉、動作
  for (const u of d.muscles) { open(`muscles ${u.id}`, u); if (!has(u.zh) || !has(u.en) || !has(u.region)) out.push(`muscles ${u.id}：中文、英文、部位要寫齊`); zh(`muscles ${u.id}`, u.zh, u.region); }
  const libs = new Set();
  for (const m of d.moves) {
    const w = `moves ${m.id}`; open(w, m); zh(w, m.zh, m.gear, m.pose, m.alone);
    if (!has(m.zh) || !has(m.en) || !has(m.group) || !has(m.gear) || !has(m.pose)) out.push(`${w}：中文、英文、組、器材、姿勢要寫齊`);
    if (!Array.isArray(m.main) || !m.main.length) out.push(`${w}：沒寫主要練哪裡（main）`);
    const all = [...(m.main || []), ...(m.assist || [])];
    for (const x of all) if (!U.has(x)) out.push(`${w}：沒有這條肌肉 ${x}`);
    if (new Set(all).size !== all.length) out.push(`${w}：main、assist 裡有重複的肌肉`);
    if (!ROLE_BASIS.includes(m.roles_basis)) out.push(`${w}：roles_basis 要是 ${ROLE_BASIS.join('、')}`);
    if (has(m.key) && !rowByKey(m.key)) out.push(`${w}：同義詞表沒有 ${m.key}`);
    for (const x of m.lib || []) { if (!L.has(x)) out.push(`${w}：動作庫沒有 ${x}`); if (libs.has(x)) out.push(`${w}：動作庫的 ${x} 已經在別的動作裡`); libs.add(x); }
  }

  // 數字和比較共用的檢查
  const row = (w, e, moves) => {
    open(w, e); zh(w, e.cond, e.load, e.where, e.says, e.doubt);
    for (const m of moves) if (!M.has(m)) out.push(`${w}：沒有這個動作 ${m}`);
    if (!S.has(e.study)) out.push(`${w}：沒有這篇研究 ${e.study}`); else used.add(e.study);
    if (!MEASURES.includes(e.measure)) out.push(`${w}：measure 不在允許的值裡（${e.measure}）`);
    if (has(e.muscle) && !U.has(e.muscle)) out.push(`${w}：沒有這條肌肉 ${e.muscle}`);
    if (NEED_MUSCLE.includes(e.measure) && !has(e.muscle)) out.push(`${w}：${e.measure} 要寫是哪一條肌肉`);
    if (has(e.muscle) && MEASURES.includes(e.measure) && !MAY_MUSCLE.includes(e.measure)) out.push(`${w}：${e.measure} 不分肌肉，muscle 要留空`);
    if (!has(e.quote)) out.push(`${w}：quote 是空的（要照抄原文那一句）`);
    if (!has(e.where)) out.push(`${w}：沒寫在原文哪裡（where）`);
    if (!READS.includes(e.read)) out.push(`${w}：read 要是 ${READS.join('、')}`);
    if (!AUDITS.includes(e.audit)) out.push(`${w}：audit 要是 ${AUDITS.join('、')}`);
  };
  for (const e of d.evidence) {
    const w = `evidence ${e.id}`; row(w, e, [e.move]);
    if (MEASURES.includes(e.measure) && !UNITS[e.measure].includes(e.unit)) out.push(`${w}：unit 不在 ${e.measure} 允許的值裡（${e.unit}）`);
    if (!STATS.includes(e.stat)) out.push(`${w}：stat 不在允許的值裡（${e.stat}）`);
    if (!PHASES.includes(e.phase)) out.push(`${w}：phase 不在允許的值裡（${e.phase}）`);
    if (typeof e.value !== 'number' || !Number.isFinite(e.value)) out.push(`${w}：value 要是數字`);
    else if (has(e.quote) && !num(e.value, e.quote)) out.push(`${w}：value ${e.value} 不在 quote 裡`);
    if (e.sd != null && (typeof e.sd !== 'number' || !num(e.sd, e.quote || ''))) out.push(`${w}：sd ${e.sd} 不在 quote 裡`);
    if (scaled(e) && e.scale !== 100) out.push(`${w}：unit 是 ratio 的列、和 load 裡 unit 是 BW 的列要寫 scale 100`);
    if (!scaled(e) && e.scale != null) out.push(`${w}：scale 只給 unit 是 ratio 的列、和 load 裡 unit 是 BW 的列用`);
  }
  const at = new Map(d.evidence.map(e => [e.id, e])), groups = new Set(group.values());
  for (const [g, list] of Object.entries(d.files || {})) {
    if (!groups.has(g)) out.push(`evidence/${g}.json：沒有這一組動作`);
    for (const id of list) if (at.has(id) && M.has(at.get(id).move) && group.get(at.get(id).move) !== g) out.push(`evidence ${id}：放錯檔，${at.get(id).move} 是 ${group.get(at.get(id).move)} 那一組，不是 ${g}`);
  }
  for (const c of d.compare) {
    const w = `compare ${c.id}`; row(w, c, [c.hi, c.lo]);
    if (!RELS.includes(c.rel)) out.push(`${w}：rel 不在允許的值裡（${c.rel}）`);
    if (c.hi === c.lo) out.push(`${w}：自己比自己`);
    if (!has(c.says)) out.push(`${w}：沒寫這一句在說什麼（says）`);
  }

  // 進退階
  const next = new Map(), have = new Set(), touched = new Set();
  for (const s of d.steps) {
    const w = `steps ${s.id}（${s.easy} → ${s.hard}）`; open(w, s); zh(w, s.note, s.skip_note);
    for (const m of [s.easy, s.hard]) { if (!M.has(m)) out.push(`${w}：沒有這個動作 ${m}`); touched.add(m); }
    if (s.easy === s.hard) out.push(`${w}：自己接自己`);
    if (!WHYS[s.why]) out.push(`${w}：why 不在允許的值裡（${s.why}）`);
    if (!BASES[s.basis]) out.push(`${w}：basis 不在允許的值裡（${s.basis}）`);
    if (have.has(`${s.easy} → ${s.hard}`)) out.push(`${w}：這一對動作重複了`);
    have.add(`${s.easy} → ${s.hard}`); next.set(s.easy, [...(next.get(s.easy) || []), s.hard]);
    if (['study', 'inferred'].includes(s.basis) && !(s.refs || []).length) out.push(`${w}：${s.basis} 的進退階沒有出處`);
    for (const r of s.refs || []) {
      open(w, r); zh(w, r.says);
      if (!S.has(r.study)) out.push(`${w}：出處沒有這篇研究 ${r.study}`); else used.add(r.study);
      if (!has(r.says) || !has(r.quote)) out.push(`${w}：出處 ${r.study} 要有說了什麼（says）和原文（quote）`);
    }
  }
  const state = new Map(), walk = (n, path) => {
    if (state.get(n) === 1) { out.push(`進退階繞圈：${[...path.slice(path.indexOf(n)), n].join(' → ')}`); return; }
    if (state.get(n) === 2) return;
    state.set(n, 1); for (const m of next.get(n) || []) walk(m, [...path, n]); state.set(n, 2);
  };
  for (const n of next.keys()) walk(n, []);
  // 走得到嗎：from 出發到 to，direct 是 false 時不算直接那一條（找的是經過中間動作的另一條路）
  const reach = (from, to, direct) => {
    const seen = new Set([from]), todo = (next.get(from) || []).filter(m => direct || m !== to);
    while (todo.length) { const m = todo.pop(); if (m === to) return true; if (!seen.has(m)) { seen.add(m); todo.push(...(next.get(m) || [])); } }
    return false;
  };
  for (const s of d.steps) {
    const w = `steps ${s.id}（${s.easy} → ${s.hard}）`, jump = s.easy !== s.hard && reach(s.easy, s.hard, false);
    if (jump && s.skip !== true) out.push(`${w}：是跳階（另外有一條經過中間動作的路），沒有標 skip`);
    if (!jump && s.skip != null) out.push(`${w}：標了 skip，但它不是跳階`);
    if (jump && s.basis !== 'study' && !KEPT_SKIPS.has(s.id)) out.push(`${w}：不是 study 的跳階照規則不留（特別決定要留的才加進 KEPT_SKIPS）`);
    if (jump && s.basis !== 'study' && !has(s.skip_note)) out.push(`${w}：留下來的跳階要寫 skip_note 說明為什麼留`);
  }
  for (const m of d.moves) {
    if (!touched.has(m.id) && !has(m.alone)) out.push(`moves ${m.id}：沒有進退階，也沒寫原因（alone）`);
    if (touched.has(m.id) && has(m.alone)) out.push(`moves ${m.id}：有進退階，又寫了 alone`);
  }
  // App 的階梯（../ladder.json，動作 id 和這裡相同）每一條都要走得到：直接一條，或經過中間幾階
  for (const s of d.ladder) {
    if (!M.has(s.easy) || !M.has(s.hard)) out.push(`ladder.json 的 ${s.easy} → ${s.hard}：動作不在 moves.json`);
    else if (!reach(s.easy, s.hard, true)) out.push(`ladder.json 的 ${s.easy} → ${s.hard} 在 steps.json 裡走不到`);
  }

  // 研究
  for (const s of d.studies) {
    const w = `studies ${s.id}`; open(w, s); zh(w, s.who);
    if (!/^https:\/\//.test(s.url || '') || !has(s.title) || !has(s.authors) || !Number.isInteger(s.year)) out.push(`${w}：篇名、作者、年、連結要寫齊`);
    if (!READS.includes(s.read)) out.push(`${w}：read 要是 ${READS.join('、')}`);
    if (has(s.design) && !DESIGNS.includes(s.design)) out.push(`${w}：design 不在允許的值裡（${s.design}）`);
    const doi = doiOf(s.url);
    if (!('doi' in s) || s.doi !== doi) out.push(`${w}：doi 要和連結一致（連結是 https://doi.org/… 就是後面那一段，不是就寫 null）`);
    if (!CROSSREF.includes(s.crossref) || (s.crossref === 'no-doi') !== (doi == null)) out.push(`${w}：crossref 要是 ${CROSSREF.join('、')}，沒有 DOI 的才寫 no-doi`);
    for (const n of s.notices || []) if (!NOTICES.includes(n.kind) || !/^\d{4}-\d{2}-\d{2}$/.test(n.date || '') || !/^10\.\d{4,9}\/\S+$/.test(n.doi || '')) out.push(`${w}：更正通知要有 kind（${NOTICES.join('、')}）、date（年-月-日）、doi`);
    if ('notices' in s && !(Array.isArray(s.notices) && s.notices.length)) out.push(`${w}：notices 有寫就不能是空的`);
    if (!used.has(s.id)) out.push(`${w}：沒有任何一列用到這篇研究`);
  }
  for (const g of d.gaps) { open(`gaps ${g.move}`, g); zh(`gaps ${g.move}`, g.say); if (!M.has(g.move) || !has(g.say)) out.push(`gaps ${g.move}：沒有這個動作，或沒寫內容`); }
  return out;
}

export function sql(d) {
  const q = v => (v == null || v === '' ? 'NULL' : typeof v === 'number' ? String(v) : typeof v === 'boolean' ? String(+v) : `'${String(v).replace(/'/g, "''").replace(/\s*\n\s*/g, ' ')}'`);
  const put = (t, rows) => rows.map(r => `INSERT INTO ${t} VALUES (${r.map(q).join(', ')});`).join('\n');
  const regions = [...new Set(d.muscles.map(u => u.region))];
  return [readFileSync(dir + 'schema.sql', 'utf8').trim(),
    put('regions', regions.map((r, i) => [r, i + 1])),
    put('muscles', d.muscles.map((u, i) => [u.id, u.zh, u.en, u.lib, u.region, i + 1])),
    put('whys', Object.entries(WHYS)),
    put('bases', Object.entries(BASES).map(([id, zh], i) => [id, zh, i + 1])),
    put('moves', d.moves.map((m, i) => [m.id, m.zh, m.en, m.group, m.gear, m.pose, m.roles_basis, m.key, m.alone, i + 1])),
    put('move_lib', d.moves.flatMap(m => (m.lib || []).map(x => [m.id, x]))),
    put('roles', d.moves.flatMap(m => [...m.main.map(u => [m.id, u, 'main']), ...(m.assist || []).map(u => [m.id, u, 'assist'])].map((r, i) => [...r, i + 1]))),
    put('studies', d.studies.map(s => [s.id, s.authors, s.year, s.title, s.url, s.doi, s.crossref, s.read, s.n, s.who, s.design])),
    put('notices', d.studies.flatMap(s => (s.notices || []).map(n => [s.id, n.kind, n.date, n.doi]))),
    put('evidence', d.evidence.map(e => [e.id, e.move, e.muscle, e.part, e.study, e.measure, e.unit, e.stat, e.phase, e.value, e.sd, e.scale, e.cond, e.load, e.where, e.quote, e.head, e.read, e.audit, e.doubt, e.secondhand])),
    put('compare', d.compare.map(c => [c.id, c.study, c.hi, c.rel, c.lo, c.muscle, c.part, c.measure, c.cond, c.where, c.says, c.quote, c.read, c.audit, c.doubt, c.secondhand])),
    put('steps', d.steps.map(s => [s.id, s.easy, s.hard, s.why, s.basis, s.skip === true, s.skip_note, s.note])),
    put('step_refs', d.steps.flatMap(s => (s.refs || []).map((r, i) => [s.id, i + 1, r.study, r.says, r.quote]))),
    put('gaps', d.gaps.map((g, i) => [i + 1, g.move, g.say]))].join('\n\n') + '\n';
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = load(), bad = problems(d);
  if (bad.length) { console.error(bad.join('\n')); console.error(`\n有 ${bad.length} 個問題，沒有寫 graph.sql`); process.exit(1); }
  const text = sql(d); writeFileSync(dir + 'graph.sql', text);
  console.log(`寫好 graph.sql：動作 ${d.moves.length}、肌肉 ${d.muscles.length}、研究 ${d.studies.length}、數字 ${d.evidence.length}、比較 ${d.compare.length}、進退階 ${d.steps.length}`);
  const at = process.argv.indexOf('--sqlite');
  if (at > 0 && process.argv[at + 1]) {
    const file = process.argv[at + 1], { DatabaseSync } = await import('node:sqlite');
    if (existsSync(file)) { console.error(`${file} 已經有了：先移走或換個檔名（這支程式不覆蓋、不刪檔）`); process.exit(1); }
    const db = new DatabaseSync(file); db.exec('BEGIN;' + text + 'COMMIT;');
    const fk = db.prepare('PRAGMA foreign_key_check').all(); db.close();
    if (fk.length) { console.error(`${file}：有 ${fk.length} 個參照對不上`); process.exit(1); }
    console.log(`寫好 ${file}`);
  }
}

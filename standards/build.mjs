// 從 sources.json 和 moves/*.json 做出 overview.md（給人看的總表）。改完資料跑一次：node standards/build.mjs
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { rowByKey } from '../cli/lib/exercise-names.mjs';
import { load, problems, BASIS, READ, KIND, WHY, LADDER_BASIS } from './check.mjs';

export const range = c => {
  const u = { deg: '°', ratio: ' 倍', sec: ' 秒', yes: '' }[c.unit] ?? '';
  if (c.unit === 'yes') return '有做到';
  if (c.min != null && c.max != null) return `${c.min}–${c.max}${u}`;
  return c.min != null ? `≥ ${c.min}${u}` : c.max != null ? `≤ ${c.max}${u}` : '照身材算';
};
export function overview({ sources, moves, extra = [], ladder = { moves: {}, steps: [] }, norms = [] }) {
  const cite = r => { const s = sources[r.src]; return `[${s.authors} ${s.year}](${s.url})${s.read === 'full' ? '' : `（${READ[s.read]}）`}`; };
  const says = r => `${cite(r)}：${r.says}`;
  const L = ['<!-- 這個檔案是 node standards/build.mjs 做出來的，不要直接改 -->', '# 各動作的標準和出處', '', '角度是關節的夾角，打直是 180°。「打分數」是鏡頭可以拿來算分的；「只顯示」是給人參考、不扣分。', '',
    '| 動作 | 打分數 | 只顯示 | 照身材算 |', '|---|---|---|---|',
    ...moves.map(m => { const n = u => m.checks.filter(c => c.use === u).map(c => c.zh).join('、') || '—', p = m.checks.filter(c => c.personal).map(c => c.zh + (c.personal.ok ? '' : '（還沒驗證）')).join('、') || '—'; return `| ${m.zh} | ${n('score')} | ${n('show')} | ${p} |`; })];
  for (const m of moves) {
    L.push('', `## ${m.zh}`, '', m.camera === 'side' ? '從側面拍。' : m.camera === 'front' ? '從正面或背面拍。' : '鏡頭量不到這裡的標準。');
    if (m.checks.length) {
      L.push('', '| 項目 | 標準 | 用途 | 依據 |', '|---|---|---|---|');
      for (const c of m.checks) L.push(`| ${c.zh} | ${range(c)} | ${c.use === 'score' ? '打分數' : '只顯示'} | ${[BASIS[c.basis], ...(c.refs || []).map(says), c.note, c.personal && `照身材算：${c.personal.why}`].filter(Boolean).join('。')} |`);
    }
    if (m.teach?.length) L.push('', '教學重點：', '', ...m.teach.map(t => `- ${t.zh}${t.refs?.length ? `（${t.refs.map(says).join('；')}）` : ''}`));
    L.push('', '還不知道的：', '', ...m.gaps.map(g => `- ${g}`));
  }
  if (extra.length) L.push('', '## 動作以外的標準', '', ...extra.map(e => `- ${e.zh}（${e.refs.map(says).join('；')}）`));
  if (norms.length) {
    const u = { cm: '公分', deg: '°', reps: '下', sec: '秒' }, who = { f: '女', m: '男' };
    L.push('', '## 身體檢定的常模');
    for (const n of norms) L.push('', `### ${n.zh}`, '', `一般範圍：${n.band}。${n.note ? n.note + '。' : ''}`, '', `| 性別 | 年齡 | 一般範圍（${u[n.unit]}） | 出處 |`, '|---|---|---|---|', ...['f', 'm'].flatMap(x => n[x].map(r => `| ${who[x]} | ${r[1] ? `${r[0]}–${r[1]}` : r[0] + ' 以上'} | ${r[2]} 到 ${r[3]} | ${cite({ src: r[4] })} |`)));
  }
  const nm = id => { const m = ladder.moves[id]; return m.zh || rowByKey(m.key).zh[0]; };
  if (ladder.steps.length) L.push('', '## 簡單一點、難一點', '', '| 簡單一點 | 難一點 | 差在哪 | 依據 |', '|---|---|---|---|', ...ladder.steps.map(s => `| ${nm(s.easy)} | ${nm(s.hard)} | ${WHY[s.why]} | ${[LADDER_BASIS[s.basis], ...(s.refs || []).map(says)].join('。')} |`));
  L.push('', '## 出處', '', ...Object.values(sources).map(s => `- ${s.authors} ${s.year}. [${s.title}](${s.url})${s.kind ? `〔${KIND[s.kind]}〕` : ''}。${s.about}。${READ[s.read]}。${s.pub ? `期刊版：<${s.pub}>。` : ''}`), '');
  return L.join('\n');
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const d = load(), bad = problems(d);
  if (bad.length) { console.error(bad.join('\n')); process.exit(1); }
  writeFileSync(fileURLToPath(new URL('overview.md', import.meta.url)), overview(d));
}

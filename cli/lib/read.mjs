// 讀一個人的動作、課表、紀錄、排好的日子，整理成給人（和 AI）看的樣子。這個檔案只讀不寫。
// 雲端上每一筆是 { id, d: 整筆資料的 JSON 字串, _u, _s }，跟網頁同步用的是同一份。
import { libraryGroups, aliasesOf, keyOf } from './exercise-names.mjs';
import { ytWatch } from './plan-format.mjs';

const pad = n => String(n).padStart(2, '0');
export const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = t => { const [y, m, d] = String(t).split('-').map(Number); return new Date(y, m - 1, d); };
export const isYmd = t => /^\d{4}-\d{2}-\d{2}$/.test(String(t)) && !isNaN(parseYmd(t)) && ymd(parseYmd(t)) === String(t);
export const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
export const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const WD = ['日', '一', '二', '三', '四', '五', '六'];
export const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
export const dayKeyOf = date => DAY_KEYS[(parseYmd(date).getDay() + 6) % 7];
const fmtNum = n => String(Math.round((Number(n) || 0) * 100) / 100);

/** 一個人某一種資料的全部。回傳 { records: [資料], meta: Map(id → 雲端文件上其他的欄位，例如 nophoto) } */
export async function loadStore(session, uid, store) {
  const docs = await session.listDocs(`users/${uid}/${store}`);
  const records = [], meta = new Map();
  for (const d of docs) {
    let rec = null;
    try { rec = JSON.parse(d.data.d); } catch (e) { continue; }   // 壞掉的那一筆跳過
    if (!rec || rec.id == null) continue;
    records.push(rec);
    meta.set(rec.id, { nophoto: !!d.data.nophoto, _u: d.data._u, _s: d.data._s });
  }
  return { records, meta };
}
/** 排好的日子：{ 'YYYY-MM-DD': { planId, sessionId } } */
export async function loadSchedule(session, uid) {
  const d = await session.getDoc(`users/${uid}/kv/schedule`);
  if (!d || typeof d.d !== 'string') return {};
  try { const o = JSON.parse(d.d); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}

/* ---------- 動作 ---------- */
/** 動作庫：照名字排；照片、影片那些很大或只有本機才有的東西不列。
    aliases 是這個動作的其他名稱；本人說「跟它是同一個」的動作不另外列，收在它的 same 裡（id、名稱、那個動作自己的其他名稱） */
export function exercisesOut(records) {
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '' && !(Array.isArray(v) && !v.length)));
  return libraryGroups(records).sort((a, b) => String(a.exercise.name).localeCompare(String(b.exercise.name), 'zh-Hant'))
    .map(({ exercise: e, aliases, same }) => clean({ id: e.id, name: e.name, key: keyOf(e), aliases, same: same.map(x => clean({ id: x.id, name: x.name, aliases: aliasesOf(x) })),
      bodyParts: e.bodyParts, equipment: e.equipment, description: e.description, force: e.force, cues: e.cues, mistakes: e.mistakes, breathing: e.breathing, catalogId: e.catalogId,
      // 示範影片（YouTube，可能只播一段）；followAs：這一項是課表裡「跟著影片做」的那支影片，做完算成哪一種運動
      youtube: e.yt && e.yt.id ? clean({ url: ytWatch(e.yt.id), title: e.yt.title, from: e.yt.from, to: e.yt.to }) : null, followAs: e.follow && e.follow.as }));
}

/* ---------- 課表 ---------- */
export const logHasWork = l => Array.isArray(l.items) && l.items.some(i => Array.isArray(i.sets) && i.sets.length);
const byPlanOrder = (a, b) => String((b.weekOf || '') + (b.importedAt || '')).localeCompare(String((a.weekOf || '') + (a.importedAt || '')));
/** 課表清單（新的在前面）：幾次訓練、幾個動作、排在哪幾天、哪幾天做過 */
export function plansList(plans, schedule, logs, today = ymd()) {
  return plans.slice().sort(byPlanOrder).map(p => {
    const sessions = Array.isArray(p.sessions) ? p.sessions : [];
    const scheduled = Object.entries(schedule || {}).filter(([d, e]) => e && e.planId === p.id && d >= today).map(([d]) => d).sort();
    const done = [...new Set((logs || []).filter(l => l.planId === p.id && l.status === 'done' && logHasWork(l)).map(l => l.date))].sort();
    return { id: p.id, title: p.title, weekOf: p.weekOf, sessions: sessions.length, exercises: new Set(sessions.flatMap(s => (s.items || []).map(i => i.exerciseId))).size,
      ...(p.from && p.from.name ? { assignedBy: p.from.name } : {}), ...(p.aiDraft ? { aiDraft: true } : {}), scheduled, done };
  });
}
/** 照 id 或名稱找一份課表（名稱一樣的話拿最新的那份；也接受名稱的開頭，只要只有一份對得上） */
export function findPlan(plans, text) {
  const t = String(text == null ? '' : text).trim();
  if (!t) return null;
  const sorted = plans.slice().sort(byPlanOrder);
  return sorted.find(p => p.id === t) || sorted.find(p => p.title === t) || (() => { const hit = sorted.filter(p => String(p.title).startsWith(t)); return hit.length === 1 ? hit[0] : null; })();
}
/** 一份課表的內容：每個動作帶上名字（課表本身只記動作的 id） */
export function planShow(plan, exercises, schedule, today = ymd()) {
  const name = id => { const e = exercises.get(id); return e ? e.name : id; };
  const dates = sid => Object.entries(schedule || {}).filter(([d, e]) => e && e.planId === plan.id && e.sessionId === sid && d >= today).map(([d]) => d).sort();
  return { id: plan.id, title: plan.title, weekOf: plan.weekOf, ...(plan.notes ? { notes: plan.notes } : {}), ...(plan.from && plan.from.name ? { assignedBy: plan.from.name } : {}), ...(plan.aiDraft ? { aiDraft: true } : {}),
    sessions: (plan.sessions || []).map(se => ({ id: se.id, title: se.title, ...(se.day ? { day: se.day } : {}), ...(Array.isArray(se.steps) ? { sport: se.sport, steps: se.steps } : {}), scheduled: dates(se.id),
      items: (se.items || []).map(i => ({ exerciseId: i.exerciseId, name: name(i.exerciseId), sets: i.sets, ...(i.durationSec != null ? { durationSec: i.durationSec } : { reps: i.reps }), ...(i.perSide ? { perSide: true } : {}), ...(i.weightKg ? { weightKg: i.weightKg } : {}), restSec: i.restSec, ...(i.note ? { note: i.note } : {}) })) })) };
}

/* 耐力課的步驟寫成文字：一步一行，重複的那幾步寫成「重複 5 次：…／…」 */
const STEP_NAMES = { warmup: '熱身', interval: '間歇', recovery: '恢復', rest: '休息', cooldown: '緩和', other: '一步' };
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
export function stepText(x) {
  const len = x.durationSec != null ? (x.durationSec % 60 ? mmss(x.durationSec) : `${x.durationSec / 60} 分鐘`) : x.distanceM != null ? (x.distanceM >= 1000 ? `${Math.round(x.distanceM / 10) / 100} 公里` : `${x.distanceM} 公尺`) : '按圈數鍵換下一步';
  const t = x.target, rng = (a, b, f = v => v) => a === b ? f(a) : `${f(a)}–${f(b)}`;
  const tgt = !t ? '' : t.type === 'pace' ? `配速 ${rng(t.min, t.max, mmss)}／公里` : t.type === 'heartRate' ? `心率 ${rng(t.min, t.max)}` : t.type === 'power' ? `功率 ${rng(t.min, t.max)} W` : t.type === 'speed' ? `時速 ${rng(t.min, t.max)} 公里` : `步頻 ${rng(t.min, t.max)}`;
  return [STEP_NAMES[x.type] || STEP_NAMES.other, len, tgt, x.inclinePct != null ? `坡度 ${x.inclinePct}%` : '', x.note ? String(x.note).replace(/\s+/g, ' ') : ''].filter(Boolean).join('・');
}
export const stepLines = steps => (steps || []).map(s => s.repeat ? `重複 ${s.repeat} 次：${s.steps.map(stepText).join('／')}` : stepText(s));

const DAYS = { mon: '週一', tue: '週二', wed: '週三', thu: '週四', fri: '週五', sat: '週六', sun: '週日' };
/** planShow 的結果寫成文字 */
export function planText(p) {
  const lines = [`${p.title}（${p.weekOf} 那一週${p.assignedBy ? `；${p.assignedBy}指派` : ''}）`];
  if (p.notes) lines.push(`提醒：${String(p.notes).replace(/\s+/g, ' ')}`);
  for (const se of p.sessions) {
    lines.push(`${se.title}${se.day && DAYS[se.day] ? `（${DAYS[se.day]}）` : ''}${se.scheduled.length ? `｜排在 ${se.scheduled.join('、')}` : ''}`);
    if (se.steps) for (const t of stepLines(se.steps)) lines.push('  - ' + t);
    for (const i of se.items) lines.push(`  - ${i.exerciseId} ${i.name}：${rxText(i)}${i.note ? `；${String(i.note).replace(/\s+/g, ' ')}` : ''}`);
  }
  return lines.join('\n');
}

/* ---------- 紀錄 ---------- */
/** 計畫的寫法：3 組 × 10 下・2 公斤（跟網頁的 rxText 一樣） */
export function rxText(p) {
  if (!p) return '';
  const per = p.durationSec != null ? `${p.durationSec} 秒` : `${p.reps} 下`;
  let t = `${p.sets} 組 × ${p.perSide ? '每邊 ' : ''}${per}`;
  if (p.weightKg) t += `・${fmtNum(p.weightKg)} 公斤`;
  return t;
}
/** 這個動作是不是計時的：有課表的看課表；沒有課表的（Garmin 匯入的）看每一組是不是都只有秒數 */
export const isTimed = item => (item.planned ? item.planned.durationSec != null : Array.isArray(item.sets) && item.sets.length > 0 && item.sets.every(x => x && x.reps == null && x.durationSec != null));
/** 實際做的寫法：3 組：10、10、8 下・2 公斤（跟網頁的 setsText 一樣）；沒有課表、有幾組只有秒數的：3 組：10、10 下、45 秒 */
export function setsText(item) {
  const sets = Array.isArray(item.sets) ? item.sets : [];
  if (!sets.length) return item.skipped ? '跳過' : '沒有做';
  const timed = isTimed(item);
  const secs = !timed && !item.planned ? sets.filter(x => x.reps == null && x.durationSec != null).map(x => x.durationSec) : [];
  const vals = timed ? sets.map(x => x.durationSec).join('、') + ' 秒' : sets.filter(x => !(secs.length && x.reps == null && x.durationSec != null)).map(x => x.reps).join('、') + ' 下' + (secs.length ? `、${secs.join('、')} 秒` : '');
  const ws = sets.map(x => x.weightKg || 0), same = ws.every(w => w === ws[0]);
  const w = same ? (ws[0] ? `・${fmtNum(ws[0])} 公斤` : '') : `・${ws.map(fmtNum).join(' / ')} 公斤`;
  return `${sets.length} 組：${vals}${w}`;
}
/** 挑出要看的那一段紀錄（舊的在前面）。since／until 是 YYYY-MM-DD；days 是「最近幾天」；work：只留真的有做的 */
export function pickLogs(logs, { since, until, days, work = true, today = ymd() } = {}) {
  const from = since || (days ? ymd(addDays(parseYmd(today), -(Number(days) - 1))) : null);
  return logs.filter(l => l && l.date && (!from || l.date >= from) && (!until || l.date <= until) && (!work || logHasWork(l)))
    .sort((a, b) => String(a.date + (a.startedAt || '')).localeCompare(String(b.date + (b.startedAt || ''))));
}
/** 一筆紀錄整理過的樣子：留下訓練的內容，網頁畫面用的狀態（做到第幾個、倒數到哪）不列。
    extra 是當天自己加的動作（不在課表裡），不寫計畫 */
export function logOut(l) {
  return { id: l.id, date: l.date, weekday: '週' + WD[parseYmd(l.date).getDay()], planId: l.planId, planTitle: l.planTitle, sessionId: l.sessionId, sessionTitle: l.sessionTitle, status: l.status,
    startedAt: l.startedAt, endedAt: l.endedAt, ...(l.backfilled ? { backfilled: true } : {}), ...(l.source ? { source: l.source, sourceId: l.sourceId } : {}), ...(l.activityId ? { activityId: l.activityId } : {}), ...(l.note ? { note: l.note } : {}),
    items: (l.items || []).map(it => ({ exerciseId: it.exerciseId, name: it.name, ...(it.unnamed ? { unnamed: true } : {}), ...(it.loggedAs ? { loggedAs: it.loggedAs } : {}), ...(it.bodyParts && it.bodyParts.length ? { bodyParts: it.bodyParts } : {}),
      planned: it.planned && !it.extra ? { sets: it.planned.sets, ...(it.planned.durationSec != null ? { durationSec: it.planned.durationSec } : { reps: it.planned.reps }), ...(it.planned.perSide ? { perSide: true } : {}), ...(it.planned.weightKg ? { weightKg: it.planned.weightKg } : {}) } : null,
      sets: (it.sets || []).map(x => ({ ...(x.durationSec != null && x.reps == null ? { durationSec: x.durationSec } : { reps: x.reps }), ...(x.weightKg ? { weightKg: x.weightKg } : {}), ...(x.elapsedSec ? { elapsedSec: x.elapsedSec } : {}), ...(x.restSec ? { restSec: x.restSec } : {}) })),
      ...(it.skipped ? { skipped: true } : {}), ...(it.note ? { note: it.note } : {}) })) };
}
/** 紀錄的名稱：沒有課表的（Garmin 匯入的）是「活動名稱（Garmin）」（跟網頁的 logTitle 一樣） */
export const logTitle = l => (!l.planId && l.planTitle && l.sessionTitle && l.planTitle !== l.sessionTitle ? `${l.planTitle}（${l.sessionTitle}）` : l.sessionTitle);
/** 一筆紀錄的文字版（跟網頁「給 AI 的提示詞」裡列紀錄的寫法一樣） */
export function logTextLocal(l) {
  const head = `- ${l.date}（週${WD[parseYmd(l.date).getDay()]}）${logTitle(l) || ''}`;
  const rows = (l.items || []).map(it => `  - ${it.exerciseId} ${it.name}：${it.planned && !it.extra ? `計畫 ${rxText(it.planned)}；` : ''}實際 ${setsText(it)}${it.note ? `；筆記：${String(it.note).replace(/\s+/g, ' ')}` : ''}`);
  return [head, ...rows, l.note ? `  - 整體筆記：${String(l.note).replace(/\s+/g, ' ')}` : null].filter(Boolean).join('\n');
}

/* ---------- 整理 ---------- */
/** 一筆紀錄裡這個動作做了什麼（跟網頁的 exerciseIn 一樣）：同一個動作有好幾段（Garmin 匯入時中間隔著別的動作、後來改成同一個動作）的話，
 *  每一段的組數都算，合成一個（組照原本的順序）；還沒改名的「未辨識的動作」、沒做到的回 null */
export function exerciseIn(l, exId) {
  const parts = (l && l.items || []).filter(i => i && i.exerciseId === exId && Array.isArray(i.sets) && i.sets.length && !i.unnamed);
  if (parts.length < 2) return parts[0] || null;
  return { ...parts[0], sets: parts.flatMap(i => i.sets), note: parts.map(i => i.note).filter(Boolean).join('；') };
}
/** 最近幾週：每一週哪幾天有運動；每個動作做過幾次、上次是哪天、上次做了多少 */
export function summaryOut(logs, { weeks = 4, today = ymd() } = {}) {
  const n = Math.max(1, Math.min(52, Number(weeks) || 4)), thisMon = mondayOf(parseYmd(today));
  const first = ymd(addDays(thisMon, -7 * (n - 1)));
  const work = pickLogs(logs, { since: first, until: today });
  const wk = [];
  for (let i = n - 1; i >= 0; i--) {
    const mon = addDays(thisMon, -7 * i), a = ymd(mon), b = ymd(addDays(mon, 6));
    const days = [...new Set(work.filter(l => l.date >= a && l.date <= b).map(l => l.date))].sort();
    wk.push({ weekOf: a, days, count: days.length });
  }
  const ex = new Map();
  for (const l of work) for (const id of new Set((l.items || []).map(it => it && it.exerciseId))) {
    const it = exerciseIn(l, id);   // 同一次裡同一個動作的每一段合在一起：算做了一次，組數全部都算
    if (!it) continue;
    const e = ex.get(id) || { exerciseId: id, name: it.name, times: 0, lastDate: '', last: '', lastPlanned: '', lastNote: '' };
    e.times++;
    if (l.date >= e.lastDate) { e.lastDate = l.date; e.name = it.name; e.last = setsText(it); e.lastPlanned = it.extra ? '' : rxText(it.planned); e.lastNote = it.note || ''; }
    ex.set(id, e);
  }
  const exercises = [...ex.values()].sort((a, b) => b.times - a.times || String(a.name).localeCompare(String(b.name), 'zh-Hant')).map(e => { const { lastNote, ...rest } = e; return lastNote ? { ...rest, lastNote } : rest; });
  const allDays = [...new Set(work.map(l => l.date))];
  return { from: first, to: today, sessions: work.length, daysTrained: allDays.length, lastTrained: allDays.sort().pop() || null, weeks: wk, exercises };
}
export function summaryText(s, who) {
  const lines = [`${who ? who + '：' : ''}${s.from} 到 ${s.to}，有運動的日子 ${s.daysTrained} 天（${s.sessions} 次訓練）${s.lastTrained ? `，上次是 ${s.lastTrained}` : ''}`, '', '每一週'];
  for (const w of s.weeks) lines.push(`- ${w.weekOf} 那一週：${w.count} 天${w.days.length ? '（' + w.days.map(d => d.slice(5) + '週' + WD[parseYmd(d).getDay()]).join('、') + '）' : ''}`);
  lines.push('', '每個動作');
  if (!s.exercises.length) lines.push('（這段時間沒有紀錄）');
  for (const e of s.exercises) lines.push(`- ${e.exerciseId} ${e.name}：做過 ${e.times} 次，上次 ${e.lastDate}（${e.lastPlanned ? `計畫 ${e.lastPlanned}；` : ''}實際 ${e.last}）${e.lastNote ? `；筆記：${String(e.lastNote).replace(/\s+/g, ' ')}` : ''}`);
  return lines.join('\n');
}

// 每一個讀寫資料的指令實際做的事。指令列工具（cli/home-gym.mjs）和連接器（connector/）叫的是同一份。
// 每個函式：session 是 firestore.mjs 的 makeSession 給的那個東西；回傳的就是指令列工具印出來的那份 JSON；
// 不能做的時候丟 fail(代碼, 訊息, 細節)。這個檔案不碰檔案系統、不用 Node 專有的東西。
// 「今天」一律問 session.today()（連接器跑在別的時區，會自己告訴我們今天是哪一天）。
// 最後一個參數 { cli: true }：錯誤訊息用指令列的說法（--date、--to…）；不給的話用欄位的名字（dates、to…）。
import { fail, docId, autoId } from './firestore.mjs';
import { loadPeople, findPerson, findRoom } from './people.mjs';
import { ymd, parseYmd, isYmd, mondayOf, dayKeyOf, loadStore, loadSchedule, exercisesOut, plansList as plansListOut, findPlan, planShow as planShowOut, pickLogs, logOut, summaryOut } from './read.mjs';
import { SCHEMA, extractJson, validatePlan, planWrites, scheduleWrites, pastLogWrites, planToJson, logText, promptText } from './plan-format.mjs';

/* ---------- 小工具 ---------- */
/** who 指的是誰（名字、email 或 uid）。不寫、me、「我」就是自己：不用先讀教室（省幾次連線） */
async function target(session, who) {
  const w = String(who == null ? '' : who).trim();
  if (!w || w.toLowerCase() === 'me' || w === '我') return { uid: session.uid, name: session.name, email: session.email, me: true };
  return findPerson(await loadPeople(session), w);
}
const whoOut = p => ({ name: p.name, email: p.email, ...(p.me ? { me: true } : {}) });
const arg = (cli, n) => cli ? `--${n}` : n;
const intArg = (v, name, min, max, cli) => { const n = typeof v === 'boolean' ? NaN : Number(v); if (!Number.isInteger(n) || n < min || n > max) throw fail('usage', `${arg(cli, name)} 要是 ${min} 到 ${max} 的整數。`); return n; };
const dateArg = (v, name, cli) => { if (v == null || v === '') return undefined; if (!isYmd(v)) throw fail('usage', `${arg(cli, name)} 要寫成 YYYY-MM-DD（收到的是 ${v}）。`); return String(v); };
const mapOf = records => new Map(records.map(e => [e.id, e]));
const doc = (rec, extra) => ({ id: rec.id, d: JSON.stringify(rec), _u: Date.now(), ...(extra || {}) });
/** 找不到課表：列出有哪些。what: 'plan' 讓叫的人認得出是這一種錯 */
function noPlan(ref, plans) {
  const e = fail('not-found', `找不到課表「${ref}」。有的課表：${plans.map(p => p.title).join('、') || '（沒有）'}`);
  e.what = 'plan';
  return e;
}

/* ---------- 教室和人 ---------- */
/** 我的教室、還沒回的邀請、我看得到的人（自己排第一個） */
export async function people(session) {
  const ctx = await loadPeople(session), today = session.today();
  const nameOf = uid => (ctx.people.find(p => p.uid === uid) || {}).name || null;
  const weekStart = ymd(mondayOf(parseYmd(today)));
  return {
    rooms: ctx.rooms.map(r => ({ id: r.id, name: r.name, role: r.mine ? '教練' : '學生', coach: r.mine ? ctx.me.name : r.coachName, open: r.open,
      students: r.mine || r.open ? r.members.map(nameOf).filter(Boolean) : undefined, ...(r.mine ? { invited: r.invited } : {}) })),
    invites: ctx.invites.map(r => ({ name: r.name, coach: r.coachName })),
    people: ctx.people.map(p => ({ name: p.name, email: p.email, uid: p.uid, ...(p.me ? { me: true } : {}), rooms: p.rooms.map(id => (ctx.rooms.find(r => r.id === id) || {}).name).filter(Boolean),
      daysThisWeek: p.days.filter(d => d >= weekStart && d <= today).length, lastTrained: p.days.slice().sort().pop() || null })),
  };
}

/* ---------- 讀：動作、課表、紀錄 ---------- */
/** 動作庫 */
export async function exercises(session, { who } = {}) {
  const p = await target(session, who);
  const { records } = await loadStore(session, p.uid, 'exercises');
  const list = exercisesOut(records);
  return { who: whoOut(p), count: list.length, exercises: list };
}
/** 課表清單（新的在前面） */
export async function plansList(session, { who } = {}) {
  const p = await target(session, who);
  const [pl, lg, sc] = await Promise.all([loadStore(session, p.uid, 'plans'), loadStore(session, p.uid, 'logs'), loadSchedule(session, p.uid)]);
  const list = plansListOut(pl.records, sc, lg.records, session.today());
  return { who: whoOut(p), count: list.length, plans: list };
}
/** 一份課表的內容。plan：id 或名稱；v1：轉成可以再匯入的 workout-plan/v1 */
export async function planShow(session, { plan, who, v1 } = {}) {
  const ref = String(plan == null ? '' : plan).trim();
  if (!ref) throw fail('usage', '請寫要看哪一份課表（id 或名稱）。');
  const p = await target(session, who);
  const [pl, ex, sc] = await Promise.all([loadStore(session, p.uid, 'plans'), loadStore(session, p.uid, 'exercises'), loadSchedule(session, p.uid)]);
  const hit = findPlan(pl.records, ref);
  if (!hit) throw noPlan(ref, pl.records);
  if (v1) return planToJson(hit, mapOf(ex.records));
  return planShowOut(hit, mapOf(ex.records), sc, session.today());
}
/** 紀錄要看哪一段：沒指定就是最近 30 天 */
function logRange({ since, until, days, all }, cli) {
  const a = dateArg(since, 'since', cli), b = dateArg(until, 'until', cli);
  const n = days != null && days !== '' ? intArg(days, 'days', 1, 3650, cli) : (!a && !b && !all ? 30 : undefined);
  return { since: a, until: b, days: a ? undefined : n };
}
async function logsOf(session, opts, cli) {
  const range = logRange(opts, cli), p = await target(session, opts.who);
  const { records } = await loadStore(session, p.uid, 'logs');
  return { who: p, list: pickLogs(records, { ...range, today: session.today() }) };
}
/** 訓練紀錄（舊的在前面） */
export async function logs(session, opts = {}, { cli = false } = {}) {
  const { who, list } = await logsOf(session, opts, cli);
  return { who: whoOut(who), count: list.length, logs: list.map(logOut) };
}
/** 同一段紀錄寫成文字（一行一個動作；跟網頁給 AI 的提示詞裡的寫法一樣） */
export async function logsText(session, opts = {}, { cli = false } = {}) {
  const { who, list } = await logsOf(session, opts, cli);
  return { who: whoOut(who), count: list.length, text: list.length ? list.map(l => logText(l)).join('\n') : '（這段時間沒有訓練紀錄）' };
}
/** 最近幾週的整理 */
export async function summary(session, { who, weeks } = {}, { cli = false } = {}) {
  const n = weeks != null && weeks !== '' ? intArg(weeks, 'weeks', 1, 52, cli) : 4;
  const p = await target(session, who);
  const { records } = await loadStore(session, p.uid, 'logs');
  return { who: whoOut(p), ...summaryOut(records, { weeks: n, today: session.today() }) };
}
/** 排課表要用的說明（給 AI 看的純文字）：課表的格式、那個人動作庫裡已有的動作、最近幾天的紀錄 */
export async function guide(session, { who, days } = {}, { cli = false } = {}) {
  const n = days != null && days !== '' ? intArg(days, 'days', 1, 365, cli) : 14;
  const p = await target(session, who);
  const [ex, lg] = await Promise.all([loadStore(session, p.uid, 'exercises'), loadStore(session, p.uid, 'logs')]);
  return { text: promptText({ exercises: mapOf(ex.records), logs: lg.records, days: n, today: session.today() }) };
}

/* ---------- 課表從哪裡來、排到哪幾天 ---------- */
const isObj = x => !!x && typeof x === 'object' && !Array.isArray(x);
const isRef = x => isObj(x) && typeof x.ref === 'string' && Object.keys(x).length === 1;   // { ref: 'id 或名稱' }：明說是「我已經有的那一份」
/** 一段文字（可能是 AI 的整段回覆）裡的課表 JSON */
export function planFromText(text) {
  try { return extractJson(text); } catch (e) { throw fail('invalid', '課表讀不懂：' + e.message); }
}
/** 給進來的課表：物件就直接用；文字就從裡面找出 JSON */
function planRaw(input) {
  if (isObj(input)) return input;
  if (typeof input === 'string') return planFromText(input);
  throw fail('invalid', '請給一份課表（workout-plan/v1 的 JSON）。');
}
/** 是不是在指「已經有的課表」：{ ref }，或一段不像 JSON 的字（id 或名稱） */
const refOf = input => isRef(input) ? input.ref.trim() : typeof input === 'string' && !input.includes('{') ? input.trim() : null;
/** 檢查課表。沒寫 weekOf 的話，用 session 的今天算出這一週的週一（訊息跟網頁一樣） */
function check(raw, exMap, today) {
  let filled = null, r = raw;
  if (isObj(r) && !String(r.weekOf == null ? '' : r.weekOf).trim()) { filled = ymd(mondayOf(parseYmd(today))); r = { ...r, weekOf: filled }; }
  const v = validatePlan(r, exMap);
  if (filled) (v.warnings = v.warnings || []).splice(r.schema !== SCHEMA ? 1 : 0, 0, `沒有寫 weekOf，先當作本週（${filled}）。`);
  if (v.errors && v.errors.length) throw fail('invalid', `課表有 ${v.errors.length} 個地方要改，沒有存。`, v.errors);
  return v;
}
/**
 * 哪幾天、各是第幾次訓練。entries 的每一項：{ date: 'YYYY-MM-DD', session?: 第幾次（從 1 算）或那一次訓練的名稱 }，
 * 或指令列的寫法 'YYYY-MM-DD'、'YYYY-MM-DD=第幾次'。沒寫是哪一次：課表只有一次訓練就是它，不然看那一天的星期對得上哪一次的 day。
 * 回傳 [[日期, 第幾次（從 0 算）], …]
 */
function resolveDays(plan, entries, kind, cli) {
  const label = cli ? `--${kind}` : kind === 'date' ? 'dates' : kind;
  const count = plan.sessions.length, names = () => plan.sessions.map((se, i) => `${i + 1}＝${se.title}`).join('、');
  const code = cli ? 'usage' : 'invalid';
  return (Array.isArray(entries) ? entries : entries == null ? [] : [entries]).map(d => {
    let date, n, shown;
    if (isObj(d)) { date = d.date; n = d.session == null || d.session === '' ? null : d.session; shown = date; }
    else { const s = String(d), i = s.indexOf('='); date = i === -1 ? s : s.slice(0, i); n = i === -1 ? null : s.slice(i + 1); shown = s; }
    if (!isYmd(date)) throw fail(code, cli ? `${label} 要寫成 YYYY-MM-DD 或 YYYY-MM-DD=第幾次（收到的是 ${shown}）。` : `${label} 的 date 要寫成 YYYY-MM-DD（收到的是 ${JSON.stringify(shown === undefined ? null : shown)}）。`);
    if (n != null) {
      const i = typeof n === 'boolean' ? NaN : Number(n);
      if (Number.isInteger(i) && i >= 1 && i <= count) return [date, i - 1];
      if (!cli || isObj(d)) {   // 也可以寫那一次訓練的名稱
        const t = String(n).trim(), exact = plan.sessions.findIndex(se => se.title === t), pre = plan.sessions.filter(se => String(se.title).startsWith(t));
        if (t && exact !== -1) return [date, exact];
        if (t && pre.length === 1) return [date, plan.sessions.indexOf(pre[0])];
        throw fail(code, `${label}（${date}）：這份課表有 ${count} 次訓練（${names()}），session 要是 1 到 ${count} 的數字，或那一次訓練的名稱。`);
      }
      throw fail(code, `${label} ${shown}：這份課表有 ${count} 次訓練，= 後面要是 1 到 ${count}。`);
    }
    if (count === 1) return [date, 0];
    const hit = plan.sessions.findIndex(se => se.day === dayKeyOf(date));
    if (hit === -1) throw fail(code, cli ? `${label} ${date}：這份課表有 ${count} 次訓練（${names()}），請寫成 ${label} ${date}=第幾次。` : `${label}（${date}）：這份課表有 ${count} 次訓練（${names()}），請用 session 寫是第幾次。`);
    return [date, hit];
  });
}
const outline = plan => ({ id: plan.id, title: plan.title, weekOf: plan.weekOf, sessions: plan.sessions.map(se => se.title) });
/** 補記的紀錄要寫的東西（跟其他資料一樣：整筆放在 d，順便把「刪掉了」的記號清掉） */
const logWrites = (me, list) => list.flatMap(l => [{ set: `users/${me}/logs/${docId(l.id)}`, data: doc(l), serverTime: ['_s'] }, { delete: `users/${me}/gone/logs_${docId(l.id)}` }]);

/* ---------- 寫：新增課表、指派、補記 ---------- */
/**
 * 把一份課表加進我的帳號（同名同週的會取代舊的那一份；新的動作會加進動作庫）。
 *   plan    課表：物件，或一段裡面有 JSON 的文字
 *   dates   順便排到哪幾天（今天或以後）
 *   done    哪幾天已經做過了：照課表上的組數補成做完的紀錄（今天或以前）
 *   dryRun  只檢查，不寫（回傳 plans check 的那一份）
 */
export async function planAdd(session, { plan, dates, done, dryRun } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today();
  const raw = planRaw(plan);
  const [ex, pl] = await Promise.all([loadStore(session, me, 'exercises'), loadStore(session, me, 'plans')]);
  const exMap = mapOf(ex.records);
  const v = check(raw, exMap, today);
  if (dryRun) return { ok: true, warnings: v.warnings || [], plan: { title: v.plan.title, weekOf: v.plan.weekOf, sessions: v.plan.sessions.map(se => ({ title: se.title, ...(se.day ? { day: se.day } : {}), items: se.items.length })) } };
  const w = planWrites(v, { exercises: exMap, plans: pl.records, now: new Date() }), p = w.plan;
  const days = resolveDays(p, dates, 'date', cli), past = resolveDays(p, done, 'done', cli);
  const writes = [];
  for (const e of [...w.exercisesNew, ...w.exercisesChanged]) {
    const m = ex.meta.get(e.id);
    writes.push({ set: `users/${me}/exercises/${docId(e.id)}`, data: doc(e, m && m.nophoto ? { nophoto: true } : null), serverTime: ['_s'] }, { delete: `users/${me}/gone/exercises_${docId(e.id)}` });
  }
  writes.push({ set: `users/${me}/plans/${docId(p.id)}`, data: doc(p), serverTime: ['_s'] }, { delete: `users/${me}/gone/plans_${docId(p.id)}` });
  let sched = { scheduled: [], skipped: [] }, rec = { logs: [], recorded: [], skipped: [] };
  if (days.length || past.length) {
    const [sc, lg] = await Promise.all([days.length ? loadSchedule(session, me) : null, loadStore(session, me, 'logs')]);
    if (days.length) {
      sched = scheduleWrites(sc, p, days, { today, logs: lg.records });
      if (sched.scheduled.length) writes.push({ set: `users/${me}/kv/schedule`, data: { id: 'schedule', d: JSON.stringify(sched.schedule), _u: Date.now() }, serverTime: ['_s'] });
    }
    if (past.length) {
      const lib2 = new Map(exMap); for (const e of [...w.exercisesNew, ...w.exercisesChanged]) lib2.set(e.id, e);
      rec = pastLogWrites(p, past, { exercises: lib2, logs: lg.records, today });
      writes.push(...logWrites(me, rec.logs));
    }
  }
  await session.commit(writes);
  return { ok: true, plan: outline(p), replaced: !!w.replaced, exercises: { added: w.exercisesNew.map(e => e.id), updated: w.exercisesChanged.map(e => e.id) },
    scheduled: sched.scheduled, skipped: sched.skipped, recorded: rec.recorded, skippedDone: rec.skipped, warnings: v.warnings || [] };
}

/**
 * 教練把課表指派給教室裡已經加入的學生（學生下次打開網頁就會收到）。
 *   plan   課表（物件或文字），或我自己的一份課表的 id／名稱
 *   room   教室的名稱或 id（要是我當教練的）
 *   to     學生的名字（陣列，或用逗號分開的一串），或 'all'
 *   dates  順便幫學生排到哪幾天
 */
export async function planAssign(session, { plan, room, to, dates } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today();
  const ref = refOf(plan), raw = ref == null ? planRaw(plan) : null;
  const [ex, pl] = await Promise.all([loadStore(session, me, 'exercises'), loadStore(session, me, 'plans')]);
  const exMap = mapOf(ex.records);
  let p = null, v = null, lib2 = exMap;
  if (ref != null) {
    p = ref ? findPlan(pl.records, ref) : null;
    if (!p) throw noPlan(ref, pl.records);
  } else {
    v = check(raw, exMap, today);
    const w = planWrites(v, { exercises: exMap, plans: pl.records, now: new Date() });
    p = w.plan;
    lib2 = new Map(exMap); for (const e of [...w.exercisesNew, ...w.exercisesChanged]) lib2.set(e.id, e);
  }
  const days = resolveDays(p, dates, 'date', cli);
  const want = (Array.isArray(to) ? to : String(to == null ? '' : to).split(/[,，]/)).map(x => String(x).trim()).filter(Boolean);
  if (!want.length) throw fail('usage', cli ? '請用 --to 寫要給誰（名字用逗號分開，或 all）。' : '請寫要給誰（to：學生的名字，或 all）。');
  const ctx = await loadPeople(session);
  if (!cli && !String(room == null ? '' : room).trim()) throw fail('invalid', `請寫是哪個教室（room）。你當教練的教室：${ctx.rooms.filter(r => r.mine).map(r => r.name).join('、') || '（沒有）'}`);
  const rm = findRoom(ctx, room, { onlyMine: true });
  const students = rm.members.map(uid => ctx.people.find(x => x.uid === uid)).filter(Boolean);
  if (!students.length) throw fail('invalid', `「${rm.name}」還沒有已經加入的學生。`);
  const picked = want.some(x => x.toLowerCase() === 'all' || x === '全班') ? students : want.map(x => {
    try { return findPerson({ people: students }, x === 'me' || x === '我' ? '\u0000' : x); }
    catch (e) { throw fail(e.code, `「${rm.name}」裡找不到學生「${x}」。這個教室的學生：${students.map(s => s.name).join('、')}`); }
  });
  const targets = [...new Map(picked.map(x => [x.uid, x])).values()];
  const payload = JSON.stringify({ plan: planToJson(p, lib2), days });
  if (payload.length > 300000) throw fail('invalid', '這份課表太大了，沒辦法指派。');
  const assigned = [], failed = [];
  for (const x of targets) {   // 一個人送一次（雲端的規則是一筆一筆核對的）
    try { await session.commit([{ set: `users/${x.uid}/inbox/${autoId()}`, data: { from: me, fromName: String(ctx.me.name || session.name || '').slice(0, 60), room: rm.id, d: payload, _u: Date.now() }, serverTime: ['_s'] }]); assigned.push(x.name); }
    catch (e) { failed.push({ name: x.name, error: e.message }); }
  }
  if (failed.length && !assigned.length) throw fail('cloud', '沒有指派成功。', failed.map(f => `${f.name}：${f.error}`));
  return { ok: !failed.length, room: rm.name, plan: { title: p.title, weekOf: p.weekOf, sessions: p.sessions.map(se => se.title) }, assigned, ...(failed.length ? { failed } : {}),
    days: days.map(([date, i]) => ({ date, session: p.sessions[i].title })), warnings: v ? v.warnings || [] : [] };
}

/**
 * 補記：我已經有的一份課表，哪幾天做過了（照課表上的組數記成做完的紀錄，之後可以在網頁的「紀錄」修改）。
 *   plan   課表的 id 或名稱（也可以給整份課表：用名稱和那一週找出我已經有的那一份）
 *   dates  哪幾天做的（今天或以前）
 */
export async function logAdd(session, { plan, dates } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today();
  const ref = refOf(plan), raw = ref == null ? planRaw(plan) : null;
  const [pl, ex, lg] = await Promise.all([loadStore(session, me, 'plans'), loadStore(session, me, 'exercises'), loadStore(session, me, 'logs')]);
  let p = null;
  if (ref != null) p = ref ? findPlan(pl.records, ref) : null;
  else {
    const title = String(raw.title == null ? '' : raw.title).trim(), weekOf = String(raw.weekOf == null ? '' : raw.weekOf).trim();
    p = (raw.id != null && pl.records.find(x => x.id === raw.id)) || pl.records.find(x => x.title === title && x.weekOf === weekOf) || (title && !weekOf ? findPlan(pl.records, title) : null);
  }
  if (!p) throw noPlan(ref != null ? ref : String(raw.title || raw.id || ''), pl.records);
  const days = resolveDays(p, dates, 'date', cli);
  if (!days.length) throw fail('usage', cli ? '請用 --date 寫是哪一天做的（可以寫好幾個）。' : '請寫是哪幾天做的（dates）。');
  const r = pastLogWrites(p, days, { exercises: mapOf(ex.records), logs: lg.records, today });
  if (r.logs.length) await session.commit(logWrites(me, r.logs));
  return { ok: true, plan: { id: p.id, title: p.title, weekOf: p.weekOf }, recorded: r.recorded, skipped: r.skipped };
}

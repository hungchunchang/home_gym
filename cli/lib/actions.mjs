// 每一個讀寫資料的指令實際做的事。指令列工具（cli/home-gym.mjs）和連接器（server/lib/connect.mjs、server/lib/tools.mjs）叫的是同一份。
// 每個函式：session 是 store.mjs 的 makeSession 給的那個東西；回傳的就是指令列工具印出來的那份 JSON；
// 不能做的時候丟 fail(代碼, 訊息, 細節)。這個檔案不碰檔案系統、不用 Node 專有的東西。
// 「今天」一律問 session.today()（連接器跑在別的時區，會自己告訴我們今天是哪一天）。
// 最後一個參數 { cli: true }：錯誤訊息用指令列的說法（--date、--to…）；不給的話用欄位的名字（dates、to…）。
import { fail, docId, autoId } from './store.mjs';
import { loadPeople, findPerson, findRoom } from './people.mjs';
import { ymd, parseYmd, isYmd, mondayOf, dayKeyOf, loadStore, loadSchedule, exercisesOut, plansList as plansListOut, findPlan, planShow as planShowOut, pickLogs, logOut, summaryOut } from './read.mjs';
import { SCHEMA, extractJson, plainHow, validatePlan, planWrites, scheduleWrites, pastLogWrites, recordLogWrites, planToJson, planMark, planGaps, logText, promptText, ytParse, ytWatch, clockSec } from './plan-format.mjs';
import { ACTIVITY_TYPES, TYPE_NAMES, typeOf, activitiesFromText, validateActivities, activityWrites, pickActivities, activityOut, activityText, activitySummary } from './activity-format.mjs';
import { bestsOf, customOf } from './bests.mjs';
import { insightsOf, insightsText as insightsTextOf, validateProfile, profileOf } from './insights.mjs';
import { settingLang } from './i18n.mjs';
import { garminLog, garminReportTotal, garminImportState } from './garmin-sets.mjs';
import { normName, aliasesOf, canonId, findByName, hasName, withAliases, similarTo, canonLogs, canonPlan, otherNamesText, resolvePlanExercises, matchByName, keyOf, bestGroupOf, rowOfName, rowName, candidatesFor, MAX_ALIASES, MAX_NAME } from './exercise-names.mjs';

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
/** 我的教室、家人、還沒回的邀請、我看得到的人（自己排第一個） */
export async function people(session) {
  const ctx = await loadPeople(session), today = session.today();
  const nameOf = uid => (ctx.people.find(p => p.uid === uid) || {}).name || null;
  const weekStart = ymd(mondayOf(parseYmd(today)));
  return {
    rooms: ctx.rooms.map(r => ({ id: r.id, name: r.name, role: r.mine ? '教練' : '學生', coach: r.mine ? ctx.me.name : r.coachName, open: r.open,
      students: r.mine || r.open ? r.members.map(nameOf).filter(Boolean) : undefined, ...(r.mine ? { invited: r.invited } : {}) })),
    invites: ctx.invites.map(r => ({ name: r.name, coach: r.coachName })),
    family: ctx.people.filter(p => p.family).map(p => p.name),
    familyInvites: ctx.famInvites,
    // 我當教練的教室裡已經加入的學生：可以指派課表（assign_plan）、幫他們記做過的訓練（add_past_workouts 加 room、to）
    myStudents: ctx.rooms.filter(r => r.mine).map(r => ({ room: r.name, students: r.members.map(nameOf).filter(Boolean) })),
    people: ctx.people.map(p => ({ name: p.name, email: p.email, uid: p.uid, ...(p.me ? { me: true } : {}), ...(p.family ? { family: true } : {}), rooms: p.rooms.map(id => (ctx.rooms.find(r => r.id === id) || {}).name).filter(Boolean),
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
  const exMap = mapOf(ex.records);
  if (v1) return planToJson(hit, exMap);
  return planShowOut(canonPlan(hit, exMap), exMap, sc, session.today());   // 算在別的動作底下的，顯示的是那個動作
}
/** 紀錄要看哪一段：沒指定就是最近 30 天 */
function logRange({ since, until, days, all }, cli) {
  const a = dateArg(since, 'since', cli), b = dateArg(until, 'until', cli);
  const n = days != null && days !== '' ? intArg(days, 'days', 1, 3650, cli) : (!a && !b && !all ? 30 : undefined);
  return { since: a, until: b, days: a ? undefined : n };
}
async function logsOf(session, opts, cli) {
  const range = logRange(opts, cli), p = await target(session, opts.who);
  const [lg, ex] = await Promise.all([loadStore(session, p.uid, 'logs'), loadStore(session, p.uid, 'exercises')]);
  return { who: p, list: pickLogs(canonLogs(lg.records, mapOf(ex.records)), { ...range, today: session.today() }) };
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
  const [lg, ac, ex] = await Promise.all([loadStore(session, p.uid, 'logs'), loadStore(session, p.uid, 'activities'), loadStore(session, p.uid, 'exercises')]);
  return { who: whoOut(p), ...summaryOut(canonLogs(lg.records, mapOf(ex.records)), { weeks: n, today: session.today() }), activities: activitySummary(ac.records, { weeks: n, today: session.today() }) };
}
/** 排課表要用的說明（給 AI 看的純文字）：課表的格式、那個人動作庫裡已有的動作、最近幾天的紀錄，最後是哪些名稱指的是同一個動作。
    算在別的動作底下的（sameAs）不單獨列，紀錄也算在那個動作上 */
export async function guide(session, { who, days } = {}, { cli = false } = {}) {
  const n = days != null && days !== '' ? intArg(days, 'days', 1, 365, cli) : 14;
  const p = await target(session, who);
  const [ex, lg, mine, lang] = await Promise.all([loadStore(session, p.uid, 'exercises'), loadStore(session, p.uid, 'logs'), p.me ? needs(session) : null, appLang(session)]);
  const exMap = mapOf(ex.records), own = new Map([...exMap].filter(([id]) => canonId(id, exMap) === id));
  const text = promptText({ exercises: own, logs: canonLogs(lg.records, exMap), days: n, today: session.today() }) + otherNamesText(exMap);
  /* 自己的：帳號裡存的那幾項和自我檢查的結果。別人的存在那個人自己的帳號裡，只有本人讀得到（other：要問） */
  /* lang：登入的這個人在網頁上選的語言（D23；沒選是 null）。給 AI 看的說明本身照舊 */
  return mine ? { text, known: mine.needs, selfCheck: mine.selfCheck, today: session.today(), lang } : { text, other: true, lang };
}

/* ---------- 排課表之前要知道的事：存在本人的帳號裡（users/{uid}/own/needs），只有本人讀得到，家人、教練都看不到 ----------
   七項是本人說的話，每一項記著是哪一天說的（AI 拿來判斷是不是太久了、要再問）。
   身體狀況不存文字（不記病名、用藥）：只看網頁上運動前自我檢查的最後結果 users/{uid}/own/selfCheck = { at, kind }（ok 通過、see 不通過），
   不記哪一題答「是」。那一份是網頁存的，這裡只讀 */
export const NEED_KEYS = ['who', 'goal', 'freq', 'mins', 'gear', 'avoid', 'change'];
export const NEED_MAX = 300;
const NEEDS_PATH = uid => `users/${uid}/own/needs`, CHECK_PATH = uid => `users/${uid}/own/selfCheck`;
const inner = d => { try { const v = d && typeof d.d === 'string' ? JSON.parse(d.d) : null; return isObj(v) ? v : null; } catch (e) { return null; } };
function needsOf(d) {
  const v = inner(d), items = v && isObj(v.items) ? v.items : {}, out = {};
  for (const k of NEED_KEYS) { const x = items[k]; if (isObj(x) && typeof x.t === 'string' && x.t.trim() && isYmd(x.at)) out[k] = { t: x.t.trim().slice(0, NEED_MAX * 2), at: x.at }; }
  return out;
}
function selfCheckOf(d) { const v = inner(d); return v && isYmd(v.at) && (v.kind === 'ok' || v.kind === 'see') ? { kind: v.kind, at: v.at } : null; }
/* 讀自己的那一份：還不認得 own 的網站（比較舊的版本）回「沒有權限」，就當作沒有 */
const ownDoc = (session, path) => session.getDoc(path).catch(e => { if (e && e.code === 'permission-denied') return null; throw e; });
/** 登入的這個人在網頁「設定」選的語言（zh、en、ja；跟著帳號同步的 lang）。沒選、讀不到是 null（D23：連接器照這個翻訊息） */
export async function appLang(session) {
  try { const v = inner(await ownDoc(session, `users/${session.uid}/own/settings`)); return v ? settingLang(v.lang) : null; }
  catch (e) { if (e && (e.code === 'not-signed-in' || e.code === 'unauthenticated')) throw e; return null; }
}
/** 帳號裡存的：七項（各自是哪一天說的）和自我檢查的結果（沒做過是 null）。只讀自己的 */
export async function needs(session) {
  const me = session.uid;
  const [n, c] = await Promise.all([ownDoc(session, NEEDS_PATH(me)), ownDoc(session, CHECK_PATH(me))]);
  return { needs: needsOf(n), selfCheck: selfCheckOf(c) };
}
/** 存起來：set = { who: '…', … }（每一項記今天；一樣的字再存一次＝本人確認過還是這樣，日期也換成今天；空字串＝拿掉），clear = 要拿掉的項目（'all' 是全部）。
    全部拿掉之後就把那份文件刪掉 */
export async function needsSave(session, { set, clear } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today();
  const given = isObj(set) ? Object.entries(set).filter(([, v]) => v != null) : [], drop = (Array.isArray(clear) ? clear : clear == null || clear === '' ? [] : [clear]).map(String);
  const unknown = [...given.map(([k]) => k), ...drop.filter(k => k !== 'all')].filter(k => !NEED_KEYS.includes(k));
  if (unknown.length) throw fail('usage', `不認得：${unknown.join('、')}。可以存的是 ${NEED_KEYS.join('、')}（身體狀況不存，只看自我檢查的結果）。`);
  if (!given.length && !drop.length) throw fail('usage', `至少給一項（${NEED_KEYS.join('、')}），或用 ${arg(cli, 'clear')} 拿掉。`);
  const cur = needsOf(await ownDoc(session, NEEDS_PATH(me))), next = drop.includes('all') ? {} : { ...cur };
  for (const k of drop) delete next[k];
  for (const [k, v] of given) {
    if (typeof v !== 'string') throw fail('usage', `${k} 要是一段文字。`);
    const t = v.replace(/\s+/g, ' ').trim();
    if ([...t].length > NEED_MAX) throw fail('usage', `${k} 最多 ${NEED_MAX} 個字。`);
    if (t) next[k] = { t, at: today }; else delete next[k];
  }
  const items = Object.fromEntries(NEED_KEYS.filter(k => next[k]).map(k => [k, next[k]]));
  const removed = NEED_KEYS.filter(k => cur[k] && !items[k]);
  await session.commit([Object.keys(items).length
    ? { set: NEEDS_PATH(me), data: { id: 'needs', d: JSON.stringify({ v: 1, items }), _u: Date.now() }, serverTime: ['_s'] }
    : { delete: NEEDS_PATH(me) }]);
  return { saved: true, needs: items, removed };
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
/** 動作庫要寫的東西：新建的、補上內容的、多了其他名稱或 key 的動作（新增課表、匯入紀錄共用）。
    ex 是 loadStore 讀到的那一份、names 是 resolvePlanExercises 的結果、w 是 planWrites 的結果。touched：動作的 id → 要寫的那一份 */
function libWrites(me, ex, exMap, names, w) {
  const touched = new Map([...w.exercisesNew, ...w.exercisesChanged].map(e => [e.id, e]));
  for (const [id, more] of names.aliases) {   // 用 catalogId 或 key 對上、名稱不一樣的：把那個名稱記成它的其他名稱
    const base = touched.get(id) || exMap.get(id), next = base ? withAliases(base, more) : null;
    if (next && next !== base) touched.set(id, next);
  }
  /* 同義詞表的哪一列（key）：新建的記上它那一列；動作庫裡原本沒記、這次照 key 對到的補上 */
  const keyFor = new Map([...names.created.filter(c => c.key).map(c => [c.id, c.key]), ...names.keys]);
  for (const [id, key] of keyFor) {
    const base = touched.get(id) || exMap.get(id);
    if (base && base.key !== key && (!exMap.has(id) || names.keys.has(id))) touched.set(id, { ...base, key });
  }
  const writes = [];
  for (const e of touched.values()) {
    const m = ex.meta.get(e.id);
    writes.push({ set: `users/${me}/exercises/${docId(e.id)}`, data: doc(e, m && m.nophoto ? { nophoto: true } : null), serverTime: ['_s'] }, { delete: `users/${me}/gone/exercises_${docId(e.id)}` });
  }
  return { touched, keyFor, writes };
}

/**
 * 把一份課表加進我的帳號（同名同週的會取代舊的那一份；新的動作會加進動作庫）。
 *   plan    課表：物件，或一段裡面有 JSON 的文字
 *   dates   順便排到哪幾天（今天或以後）
 *   done    哪幾天已經做過了：照課表上的組數補成做完的紀錄（今天或以前）
 *   dryRun  只檢查，不寫（回傳 plans check 的那一份）
 * 動作先照名稱對一次動作庫（exercise-names.mjs 的 resolvePlanExercises），所以不用先查動作庫也不會多出重複的動作。回傳的多三欄：
 *   matched  照名稱（或其他名稱、catalogId）對到已有動作的；created  這次新建的動作；similar  新建的動作裡可能跟哪個已有的是同一個（只是提醒）
 */
export async function planAdd(session, { plan, dates, done, dryRun } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today();
  const raw = planRaw(plan);
  const [ex, pl] = await Promise.all([loadStore(session, me, 'exercises'), loadStore(session, me, 'plans')]);
  const exMap = mapOf(ex.records);
  const lang = /ex_[0-9a-f]{10}/.test(JSON.stringify(raw === undefined ? null : raw)) ? (await appLang(session)) || 'zh' : 'zh';   // 只寫了 key 的動作用哪個語言的名稱
  const names = resolvePlanExercises(raw, exMap, { lang });
  if (names.unresolved.length) throw unresolvedFail(names.unresolved);
  const v = check(names.plan, exMap, today);
  const warnings = [...(v.warnings || []), ...names.bare.map(n => `「${n}」只有名稱，沒有寫訓練部位和做法，先照名稱建了一個動作；之後可以在網頁的動作庫補上，或把它的定義寫在 exercises 裡再存一次。`)];
  /* 這份課表還缺什麼（跟網頁編輯課表最上面「還缺 N 項」同一份檢查）：只提醒，照樣存 */
  if (dryRun) return { ok: true, saved: false, dryRun: true, warnings, plan: { title: v.plan.title, weekOf: v.plan.weekOf, sessions: v.plan.sessions.map(se => ({ title: se.title, ...(se.day ? { day: se.day } : {}), items: se.items.length })) },
    gaps: planGaps(v.plan, id => exMap.get(id) || [...v.defs.values()].find(d => v.idMap.get(d.id) === id)),
    matched: names.matched, created: names.created, similar: names.similar };
  const w = planWrites(v, { exercises: exMap, plans: pl.records, now: new Date() }), p = w.plan;
  /* 從 AI 應用程式（連接器）存的：記下是哪一個，網頁上標「Claude 排的」。指令列工具沒有這一欄；同一份重存的話照這次的 */
  if (session.app) p.by = String(session.app).slice(0, 40); else delete p.by;
  const days = resolveDays(p, dates, 'date', cli), past = resolveDays(p, done, 'done', cli);
  const { touched, keyFor, writes } = libWrites(me, ex, exMap, names, w);
  writes.push({ set: `users/${me}/plans/${docId(p.id)}`, data: doc(p), serverTime: ['_s'] }, { delete: `users/${me}/gone/plans_${docId(p.id)}` });
  let sched = { scheduled: [], skipped: [] }, rec = { logs: [], recorded: [], skipped: [] };
  if (days.length || past.length) {
    const [sc, lg] = await Promise.all([days.length ? loadSchedule(session, me) : null, loadStore(session, me, 'logs')]);
    if (days.length) {
      sched = scheduleWrites(sc, p, days, { today, logs: lg.records });
      if (sched.scheduled.length) writes.push({ set: `users/${me}/kv/schedule`, data: { id: 'schedule', d: JSON.stringify(sched.schedule), _u: Date.now() }, serverTime: ['_s'] });
    }
    if (past.length) {
      const lib2 = new Map(exMap); for (const e of touched.values()) lib2.set(e.id, e);
      rec = pastLogWrites(p, past, { exercises: lib2, logs: lg.records, today });
      writes.push(...logWrites(me, rec.logs));
    }
  }
  await session.commit(writes);
  return { ok: true, saved: true, plan: outline(p), replaced: !!w.replaced, exercises: { added: w.exercisesNew.map(e => e.id), updated: [...touched.keys()].filter(id => exMap.has(id)) },
    scheduled: sched.scheduled, skipped: sched.skipped, recorded: rec.recorded, skippedDone: rec.skipped, warnings, gaps: planGaps(p, id => touched.get(id) || exMap.get(id)),
    matched: names.matched, created: w.exercisesNew.map(e => ({ id: e.id, name: e.name, ...(keyFor.get(e.id) ? { key: keyFor.get(e.id) } : {}) })), similar: names.similar };
}
/* ---------- 寫：以前的訓練直接存成紀錄（不建課表） ---------- */
export const RECORDS_MAX = 60;
const sameWork = l => JSON.stringify([l.date, (l.items || []).filter(i => i.sets && i.sets.length).map(i => [i.exerciseId, i.sets.map(x => x.reps != null ? [x.reps, x.weightKg || 0] : [null, x.weightKg || 0, x.durationSec])])]);
/** 檢查要匯入的紀錄。回傳 { errors, list, defs }；list 的 items[].name 還沒對到動作庫 */
function checkRecords(input, today) {
  const errors = [], list = [], defs = new Map();
  const err = (path, msg) => { errors.push(`${path}：${msg}`); };
  const has = v => v != null && v !== '';
  input.forEach((r, i) => {
    const p = `records[${i}]`;
    if (!isObj(r)) { err(p, '必須是物件'); return; }
    if (!isYmd(r.date) || ymd(parseYmd(r.date)) !== r.date) err(`${p}.date`, '要寫成 YYYY-MM-DD，而且要有這一天');
    else if (r.date > today) err(`${p}.date`, '還沒到的日子不能記成做過');
    if (!Array.isArray(r.items) || !r.items.length) { err(`${p}.items`, '必填，至少要有一個動作'); return; }
    const items = [];
    r.items.forEach((it, j) => {
      const q = `${p}.items[${j}]`;
      if (!isObj(it)) { err(q, '必須是物件'); return; }
      const name = String(it.exercise == null ? '' : it.exercise).trim();
      if (!name) { err(`${q}.exercise`, '必填，請寫動作名稱'); return; }
      const k = normName(name), d = defs.get(k) || { name };
      if (has(it.key)) d.key = String(it.key);
      if (it.new === true || it.new === 'true') d.new = true;
      if (Array.isArray(it.bodyParts) && it.bodyParts.length && !d.bodyParts) d.bodyParts = it.bodyParts;
      defs.set(k, d);
      if (!Array.isArray(it.sets) || !it.sets.length) { err(`${q}.sets`, '必填，至少要有一組'); return; }
      const sets = [];
      it.sets.forEach((x, n) => {
        const t = `${q}.sets[${n}]`;
        if (!isObj(x)) { err(t, '必須是物件'); return; }
        const num = v => (!has(v) || typeof v === 'boolean' ? NaN : Number(v)), whole = (v, max) => Number.isInteger(num(v)) && num(v) >= 1 && num(v) <= max;
        const reps = has(x.reps), timed = has(x.durationSec), count = has(x.count) ? num(x.count) : 1, kg = has(x.weightKg) ? num(x.weightKg) : 0;
        if (reps === timed) { err(t, 'reps（幾下）和 durationSec（幾秒）要寫一個，而且只能寫一個'); return; }
        if (reps && !whole(x.reps, 500)) { err(`${t}.reps`, '必須是 1 到 500 的整數（只寫數字，不要加「下」）'); return; }
        if (timed && !whole(x.durationSec, 3600)) { err(`${t}.durationSec`, '必須是 1 到 3600 的整數（秒）'); return; }
        if (!(kg >= 0 && kg <= 500)) { err(`${t}.weightKg`, '必須是 0 到 500 的數字（公斤，只寫數字）'); return; }
        if (!whole(count, 50)) { err(`${t}.count`, '必須是 1 到 50 的整數'); return; }
        for (let c = 0; c < count; c++) sets.push({ reps: reps ? Number(x.reps) : null, durationSec: timed ? Number(x.durationSec) : null, weightKg: kg });
      });
      if (sets.length > 50) err(`${q}.sets`, '一個動作最多 50 組');
      items.push({ k, sets, note: String(it.note == null ? '' : it.note).trim().slice(0, 2000) });
    });
    list.push({ date: r.date, title: String(r.title == null ? '' : r.title).trim().slice(0, 100), note: String(r.note == null ? '' : r.note).trim().slice(0, 2000), items });
  });
  return { errors, list, defs };
}
/** 把 checkRecords 看過的動作對到動作庫（recordsAdd、recordsChange 共用）：對不準就丟出候選。回傳 { names, w, writes 動作庫要寫的, lib 寫完之後的動作庫 } */
function matchRecords(me, ex, exMap, c, { today, lang }) {
  /* 對動作的規則只有課表那一套：借一份不會存的課表來對（一筆紀錄是一次訓練） */
  const raw = { schema: SCHEMA, title: '-', weekOf: ymd(mondayOf(parseYmd(today))), exercises: [...c.defs.values()].filter(d => d.key || d.new || !exMap.has(d.name)),
    sessions: c.list.map(r => ({ title: '-', items: r.items.map(it => ({ exerciseId: c.defs.get(it.k).name, sets: 1, reps: 1 })) })) };
  const names = resolvePlanExercises(raw, exMap, { lang });
  if (names.unresolved.length) throw unresolvedFail(names.unresolved);
  const w = planWrites(check(names.plan, exMap, today), { exercises: exMap, plans: [], now: new Date() });
  const { touched, writes } = libWrites(me, ex, exMap, names, w), lib = new Map(exMap);
  for (const e of touched.values()) lib.set(e.id, e);
  return { names, w, writes, lib };
}
/**
 * 以前做過的訓練直接存成紀錄：不建課表，每一筆就是一次訓練，每一組各自的次數和重量。
 *   records  [{ date, title?, note?, items: [{ exercise 名稱、id, key?, new?, bodyParts?, note?, sets: [{ reps 或 durationSec, weightKg?, count? }] }] }]
 *   dryRun   只檢查，不寫
 * 動作照名稱對到動作庫（跟新增課表同一套），對不準的先列候選、整批不存。同一天已經有一模一樣的動作和組數，就不再記一次
 */
export async function recordsAdd(session, { records, dryRun } = {}) {
  if (!Array.isArray(records) || !records.length) throw fail('invalid', '請給要匯入的紀錄（records：一串 { date, items }）。');
  if (records.length > RECORDS_MAX) throw fail('usage', `一次最多匯入 ${RECORDS_MAX} 次訓練，剩下的分幾次送。`);
  const me = session.uid, today = session.today(), c = checkRecords(records, today);
  if (c.errors.length) throw fail('invalid', `紀錄有 ${c.errors.length} 個地方要改，沒有存。`, c.errors);
  const [ex, lg, lang0] = await Promise.all([loadStore(session, me, 'exercises'), loadStore(session, me, 'logs'), appLang(session)]);
  const exMap = mapOf(ex.records), lang = lang0 || 'zh';
  const { names, w, writes, lib } = matchRecords(me, ex, exMap, c, { today, lang });
  const plain = { zh: '訓練', en: 'Workout', ja: 'トレーニング' }[lang] || '訓練';
  const list = c.list.map((r, i) => ({ ...r, title: r.title || plain, items: r.items.map((it, j) => ({ ...it, exerciseId: w.plan.sessions[i].items[j].exerciseId })) }));
  const had = new Set(lg.records.map(sameWork)), out = [], recorded = [], skipped = [];
  for (const l of recordLogWrites(list, { exercises: lib })) {
    const k = sameWork(l);
    if (had.has(k)) { skipped.push([l.date, '這一天已經有一樣的紀錄了']); continue; }
    had.add(k); out.push(l); recorded.push([l.date, l.sessionTitle]);
  }
  const used = new Set(out.flatMap(l => l.items.map(it => it.exerciseId))), created = w.exercisesNew.filter(e => used.has(e.id)).map(e => ({ id: e.id, name: e.name }));
  if (!dryRun && out.length) await session.commit([...writes, ...logWrites(me, out)]);
  return { ok: true, saved: !dryRun && out.length > 0, ...(dryRun ? { dryRun: true } : {}), recorded, skipped, matched: names.matched, created, similar: names.similar };
}

/** 紀錄裡的第幾個動作：照 id、名稱、名稱開頭找；都不是就看是不是算在同一個動作底下。找不到回傳 -1 */
function itemAt(list, ref, exMap) {
  let k = list.findIndex(it => it.exerciseId === ref);
  if (k === -1) k = list.findIndex(it => it.name === ref);
  if (k === -1) { const starts = list.map((it, n) => n).filter(n => String(list[n].name || '').startsWith(ref)); if (starts.length === 1) k = starts[0]; }
  if (k !== -1 || !exMap) return k;
  const e = exMap.get(ref) || findByName(ref, exMap), c = e ? canonId(e.id, exMap) : null;
  return c == null ? -1 : list.findIndex(it => canonId(it.exerciseId, exMap) === c);
}
const setKind = x => (x.reps == null && x.durationSec != null ? 'sec' : 'reps');
/**
 * 改已經存好的紀錄：把某一筆裡的某個動作，換成照實際做的那幾組（也可以拆成好幾個動作）。沒提到的動作、日期、整次的筆記都不動。
 *   changes  [{ record 紀錄的 id, exercises: [{ exercise 紀錄裡那個動作的 id 或名稱, to: [{ exercise? 沒寫就是同一個動作, key?, new?, bodyParts?, note?, sets }] }] }]
 *   dryRun   只檢查，不寫
 * 有一個地方不對就整批不存。只改自己的、做完的紀錄
 */
export async function recordsChange(session, { changes, dryRun } = {}) {
  if (!Array.isArray(changes) || !changes.length) throw fail('invalid', '請給要改的紀錄（changes：一串 { record, exercises }）。');
  if (changes.length > RECORDS_MAX) throw fail('usage', `一次最多改 ${RECORDS_MAX} 筆紀錄，剩下的分幾次送。`);
  const me = session.uid, today = session.today();
  const [ex, lg, lang0] = await Promise.all([loadStore(session, me, 'exercises'), loadStore(session, me, 'logs'), appLang(session)]);
  const exMap = mapOf(ex.records), logs = mapOf(lg.records), errors = [], plan = [], seen = new Set(), stubs = new Map(exMap);
  const err = (path, msg) => { errors.push(`${path}：${msg}`); };
  changes.forEach((g, i) => {
    const p = `changes[${i}]`, rec = isObj(g) ? logs.get(String(g.record == null ? '' : g.record).trim()) : null;
    if (!rec) { err(`${p}.record`, '找不到這一筆紀錄，請寫 get_logs 給的 id'); return; }
    if (rec.status !== 'done') { err(`${p}.record`, '這一筆還在進行中，做完再改'); return; }
    if (seen.has(rec.id)) { err(`${p}.record`, '同一筆紀錄寫了兩次，請合在一起'); return; }
    seen.add(rec.id);
    if (!Array.isArray(g.exercises) || !g.exercises.length) { err(`${p}.exercises`, '必填，至少要有一個動作'); return; }
    const items = Array.isArray(rec.items) ? rec.items : [], hit = new Set();
    g.exercises.forEach((x, j) => {
      const q = `${p}.exercises[${j}]`, ref = String(isObj(x) && x.exercise != null ? x.exercise : '').trim(), at = ref ? itemAt(items, ref, exMap) : -1;
      if (at === -1) { err(`${q}.exercise`, `那一次訓練沒有「${ref}」這個動作。有的動作：${items.map(it => `${it.name}（${it.exerciseId}）`).join('、')}`); return; }
      if (hit.has(at)) { err(`${q}.exercise`, '同一個動作寫了兩次，請合在一起'); return; }
      hit.add(at);
      if (!Array.isArray(x.to) || !x.to.length) { err(`${q}.to`, '必填，至少要有一個動作'); return; }
      const old = items[at];
      if (!stubs.has(old.exerciseId)) stubs.set(old.exerciseId, { id: old.exerciseId, name: old.name, bodyParts: old.bodyParts || [] });   // 動作庫裡已經刪掉的動作，也可以只改組數
      const c = checkRecords([{ date: rec.date, items: x.to.map(t => (isObj(t) && (t.exercise == null || t.exercise === '') ? { ...t, exercise: old.exerciseId } : t)) }], today);
      for (const e of c.errors) errors.push(e.replace(/^records\[0\]\.items/, `${q}.to`).replace(/^records\[0\]/, q));
      if (!c.errors.length) plan.push({ rec, at, c, noted: x.to.map(t => t.note != null) });
    });
  });
  if (errors.length) throw fail('invalid', `有 ${errors.length} 個地方要改，沒有存。`, errors);
  const defs = new Map();
  for (const { c } of plan) for (const [k, d] of c.defs) defs.set(k, { ...defs.get(k), ...d });
  const m = matchRecords(me, ex, stubs, { list: plan.map(x => x.c.list[0]), defs }, { today, lang: lang0 || 'zh' });
  const next = new Map();
  plan.forEach(({ rec, at, c, noted }, i) => {
    const made = recordLogWrites([{ ...c.list[0], items: c.list[0].items.map((it, j) => ({ ...it, exerciseId: m.w.plan.sessions[i].items[j].exerciseId })) }], { exercises: m.lib })[0].items;
    const old = rec.items[at], same = made.findIndex(it => canonId(it.exerciseId, m.lib) === canonId(old.exerciseId, m.lib)), heir = same === -1 ? 0 : same;   // 原本的影片、時間留給哪一個
    const t = { startedAt: old.startedAt || rec.startedAt, endedAt: old.endedAt || rec.endedAt };
    const out = made.map((it, j) => {
      const src = j === heir ? old.sets || [] : [];
      const sets = it.sets.map((x, n) => ({ ...t, elapsedSec: 0, ...src[n], reps: x.reps, durationSec: x.durationSec, weightKg: x.weightKg }));
      if (j !== heir) return { ...it, ...t, sets };
      const kinds = new Set(sets.map(setKind)), p = same !== -1 ? old.planned : null;
      return { ...old, ...(same === -1 ? { exerciseId: it.exerciseId, name: it.name, bodyParts: it.bodyParts } : {}), skipped: false, done: true, sets, note: noted[j] ? it.note : old.note || '',
        planned: p && kinds.size === 1 && kinds.has(p.durationSec != null ? 'sec' : 'reps') ? p : null };
    });
    if (!next.has(rec.id)) next.set(rec.id, { rec, at: new Map() });
    next.get(rec.id).at.set(at, out);
  });
  const done = [], same = [], put = [];
  for (const { rec, at } of next.values()) {
    const l = { ...rec, items: rec.items.flatMap((it, k) => at.get(k) || [it]) }, moved = JSON.stringify(l) !== JSON.stringify(rec);
    (moved ? done : same).push([rec.date, rec.sessionTitle || rec.id]);
    if (moved) put.push(l);
  }
  const used = new Set(put.flatMap(l => l.items.map(it => it.exerciseId))), created = m.w.exercisesNew.filter(e => used.has(e.id)).map(e => ({ id: e.id, name: e.name }));
  if (!dryRun && put.length) await session.commit([...m.writes, ...logWrites(me, put)]);
  return { ok: true, saved: !dryRun && put.length > 0, ...(dryRun ? { dryRun: true } : {}), changed: done, unchanged: same, matched: m.names.matched, created, similar: m.names.similar };
}

/** 對不到、要先選的動作：整份課表不存，列出每一個的候選（names.unresolved） */
function unresolvedFail(list) {
  const cand = c => c.id ? `「${c.name}」(id: ${c.id}${c.key ? `, key: ${c.key}` : ''})` : `「${c.names.join(' / ')}」(key: ${c.key})`;
  const lines = list.map(u => (u.parts ? `「${u.given}」看起來是好幾個動作寫在一起（${u.parts.join('、')}）：請拆成好幾個動作，各自寫組數、次數、重量；名稱只寫動作本身，max、2RM 之類寫在 note。真的是一個動作的話，在定義寫 "new": true。`
    : u.candidates.length ? `「${u.given}」對不到動作庫裡的動作，可能是：${u.candidates.map(cand).join(', ')}`
    : `「${u.given}」寫的 key 不在同義詞表裡，也不是動作庫裡的動作：${u.key}`));
  return fail('invalid', `有 ${list.length} 個動作要先確定是哪一個，沒有存。是表裡或動作庫裡的那一個，就在 exercises 的定義寫上它的 key，或在 items 直接用動作庫裡的 id；確定是另一個新的動作，在定義寫 "new": true。`, lines);
}

/** 教練要給教室裡的哪幾位學生（what：'assign' 指派課表、'log' 幫學生記訓練）：room 是我當教練的教室，want 是學生的名字，或 all／全班。家人不行 */
function roomTargets(ctx, room, want, cli, what) {
  const mine = ctx.rooms.filter(r => r.mine).map(r => r.name).join('、') || '（沒有）';
  if (!String(room == null ? '' : room).trim()) throw fail('invalid', what === 'log' ? `家人不能互相記訓練，只有教練可以幫自己教室裡的學生記。請寫是哪個教室（${arg(cli, 'room')}）。你當教練的教室：${mine}`
    : `家人不能指派課表，只有教練可以指派給自己教室裡的學生。請寫是哪個教室（${arg(cli, 'room')}）。你當教練的教室：${mine}`);
  const rm = findRoom(ctx, room, { onlyMine: true });
  const students = rm.members.map(uid => ctx.people.find(x => x.uid === uid)).filter(Boolean);
  if (!students.length) throw fail('invalid', `「${rm.name}」還沒有已經加入的學生。`);
  const picked = want.some(x => x.toLowerCase() === 'all' || x === '全班') ? students : want.map(x => {
    try { return findPerson({ people: students }, x === 'me' || x === '我' ? '\u0000' : x); }
    catch (e) { throw fail(e.code, `「${rm.name}」裡找不到學生「${x}」。這個教室的學生：${students.map(s => s.name).join('、')}`); }
  });
  return { rm, targets: [...new Map(picked.map(x => [x.uid, x])).values()] };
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
  let p = null, v = null, lib2 = exMap, names = null;
  if (ref != null) {
    p = ref ? findPlan(pl.records, ref) : null;
    if (!p) throw noPlan(ref, pl.records);
  } else {
    names = resolvePlanExercises(raw, exMap);   // 動作照名稱對到我自己動作庫裡已有的（指派不會改我的動作庫）
    if (names.unresolved.length) throw unresolvedFail(names.unresolved);
    v = check(names.plan, exMap, today);
    const w = planWrites(v, { exercises: exMap, plans: pl.records, now: new Date() });
    p = w.plan;
    lib2 = new Map(exMap); for (const e of [...w.exercisesNew, ...w.exercisesChanged]) lib2.set(e.id, e);
  }
  const days = resolveDays(p, dates, 'date', cli);
  const want = (Array.isArray(to) ? to : String(to == null ? '' : to).split(/[,，]/)).map(x => String(x).trim()).filter(Boolean);
  if (!want.length) throw fail('usage', cli ? '請用 --to 寫要給誰（名字用逗號分開，或 all）。' : '請寫要給誰（to：學生的名字，或 all）。');
  const ctx = await loadPeople(session);
  const { rm, targets } = roomTargets(ctx, room, want, cli, 'assign');
  const payload = JSON.stringify({ plan: planToJson(p, lib2), days, ...(ref != null ? { src: p.id, sig: planMark(p, lib2) } : {}) });   // 自己存好的那一份：跟網頁指派一樣，記著是哪一份、這時候的內容
  if (payload.length > 300000) throw fail('invalid', '這份課表太大了，沒辦法指派。');
  const assigned = [], failed = [];
  for (const x of targets) {   // 一個人送一次（雲端的規則是一筆一筆核對的）
    try { await session.commit([{ set: `users/${x.uid}/inbox/${autoId()}`, data: { from: me, fromName: String(ctx.me.name || session.name || '').slice(0, 60), room: rm.id, d: payload, _u: Date.now() }, serverTime: ['_s'] }]); assigned.push(x.name); }
    catch (e) { failed.push({ name: x.name, error: e.message }); }
  }
  if (failed.length && !assigned.length) throw fail('cloud', '沒有指派成功。', failed.map(f => `${f.name}：${f.error}`));
  return { ok: !failed.length, room: rm.name, plan: { title: p.title, weekOf: p.weekOf, sessions: p.sessions.map(se => se.title) }, assigned, ...(failed.length ? { failed } : {}),
    days: days.map(([date, i]) => ({ date, session: p.sessions[i].title })), warnings: v ? v.warnings || [] : [], ...(names && names.matched.length ? { matched: names.matched } : {}) };
}

/**
 * 補記：我已經有的一份課表，哪幾天做過了（照課表上的組數記成做完的紀錄，之後可以在網頁的「紀錄」修改）。
 *   plan   課表的 id 或名稱（也可以給整份課表：用名稱和那一週找出我已經有的那一份）
 *   dates  哪幾天做的（今天或以前）
 */
export async function logAdd(session, { plan, dates, room, to } = {}, { cli = false } = {}) {
  if (room != null && String(room).trim() !== '' || to != null && to !== '' && !(Array.isArray(to) && !to.length)) return coachLogAdd(session, { plan, dates, room, to }, { cli });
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

/**
 * 教練幫教室裡的學生記做過的訓練（D48）：用我（教練）的一份課表，照上面的組數，直接記進每一位學生的紀錄（不用等學生打開網頁）。
 *   plan   我的課表的 id 或名稱
 *   dates  哪幾天做的（今天或以前）
 *   room   我當教練的教室
 *   to     學生的名字（陣列或逗號分開），或 all
 * 動作照名稱、同義詞表對到學生自己動作庫裡的；學生沒有的就新增到學生的動作庫。每一筆紀錄和新增的動作都記 coach: { uid, room, name }，
 * 網頁顯示「{教練}記的」；之後學生和記的教練都可以改、刪（server/lib/rules.mjs 的 coachStore）
 */
async function coachLogAdd(session, { plan, dates, room, to } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today();
  const ref = refOf(plan);
  if (!ref) throw fail('usage', cli ? '請用 --plan 寫是我的哪一份課表（id 或名稱）。' : '請寫是我的哪一份課表（plan：id 或名稱）。');
  const [pl, ex] = await Promise.all([loadStore(session, me, 'plans'), loadStore(session, me, 'exercises')]);
  const p = findPlan(pl.records, ref);
  if (!p) throw noPlan(ref, pl.records);
  const days = resolveDays(p, dates, 'date', cli);
  if (!days.length) throw fail('usage', cli ? '請用 --date 寫是哪一天做的（可以寫好幾個）。' : '請寫是哪幾天做的（dates）。');
  const want = (Array.isArray(to) ? to : String(to == null ? '' : to).split(/[,，]/)).map(x => String(x).trim()).filter(Boolean);
  if (!want.length) throw fail('usage', cli ? '請用 --to 寫幫誰記（名字用逗號分開，或 all）。' : '請寫幫誰記（to：學生的名字，或 all）。');
  const ctx = await loadPeople(session);
  const { rm, targets } = roomTargets(ctx, room, want, cli, 'log');
  const coach = { uid: me, room: rm.id, name: String(ctx.me.name || session.name || '').slice(0, 60) };
  const raw = planToJson(p, mapOf(ex.records));
  const out = [], failed = [];
  for (const st of targets) {
    try {
      const [sx, sl] = await Promise.all([loadStore(session, st.uid, 'exercises'), loadStore(session, st.uid, 'logs')]);
      const lib = mapOf(sx.records);
      let names = resolvePlanExercises(raw, lib);
      if (names.unresolved.length) {   // 學生的動作庫裡有像、但說不準是不是同一個的：沒辦法問學生，當成新的動作
        const ask = new Set(names.unresolved.map(u => normName(u.given)));
        names = resolvePlanExercises({ ...raw, exercises: (raw.exercises || []).map(e => (e && ask.has(normName(e.name)) ? { ...e, new: true } : e)) }, lib);
        if (names.unresolved.length) throw fail('invalid', `有動作對不到${st.name}的動作庫：${names.unresolved.map(u => u.given).join('、')}`);
      }
      const v = check(names.plan, lib, today);
      const w = planWrites(v, { exercises: lib, plans: [], now: new Date() });
      const added = w.exercisesNew.map(e => { const { photos, primaryVideoId, ...rest } = e; return { ...rest, primaryVideoId: null, coach }; });
      const lib2 = new Map(lib); for (const e of added) lib2.set(e.id, e);
      const r = pastLogWrites(w.plan, days.map(([d, i]) => [d, i]), { exercises: lib2, logs: [], today });
      const have = new Set(sl.records.filter(l => l && l.coach && l.coach.uid === me).map(l => `${l.date}|${l.planTitle}|${l.sessionTitle}`));
      const logs = [], recorded = [], skipped = [...r.skipped];
      r.logs.forEach((l, i) => {
        const k = `${l.date}|${l.planTitle}|${l.sessionTitle}`;
        if (have.has(k)) { skipped.push([l.date, '這一天已經幫他記過這一次訓練了']); return; }
        have.add(k); logs.push({ ...l, coach }); recorded.push(r.recorded[i]);
      });
      const usedEx = new Set(logs.flatMap(l => l.items.map(it => it.exerciseId)));
      const exNew = added.filter(e => usedEx.has(e.id));
      if (logs.length) await session.commit([...exNew.map(e => ({ set: `users/${st.uid}/exercises/${docId(e.id)}`, data: doc(e), serverTime: ['_s'] })),
        ...logs.map(l => ({ set: `users/${st.uid}/logs/${docId(l.id)}`, data: doc(l), serverTime: ['_s'] }))]);
      out.push({ name: st.name, recorded, skipped, ...(exNew.length ? { exercisesAdded: exNew.map(e => e.name) } : {}) });
    } catch (e) { failed.push({ name: st.name, error: e.message }); }
  }
  if (failed.length && !out.length) throw fail('cloud', '沒有記成功。', failed.map(f => `${f.name}：${f.error}`));
  return { ok: !failed.length, room: rm.name, plan: { title: p.title, weekOf: p.weekOf }, students: out, ...(failed.length ? { failed } : {}) };
}

/* ---------- 某一天、訓練筆記 ---------- */
const WEEKDAY = ['日', '一', '二', '三', '四', '五', '六'];
/**
 * 某一天（不寫就是今天）：排了哪一次訓練、那一天的訓練紀錄（實際做了多少、已經寫的筆記）、那一天的其他運動（跑步、單車…）。
 * 要聊今天的訓練、寫心得的時候先叫這個：才知道今天是哪一天、排了什麼、做了什麼。
 */
export async function day(session, { date, who } = {}, { cli = false } = {}) {
  const today = session.today(), d = dateArg(date, 'date', cli) || today;
  const p = await target(session, who);
  const [pl, ex, lg, sc, ac, nt] = await Promise.all([loadStore(session, p.uid, 'plans'), loadStore(session, p.uid, 'exercises'), loadStore(session, p.uid, 'logs'), loadSchedule(session, p.uid), loadStore(session, p.uid, 'activities'), loadStore(session, p.uid, 'notes')]);
  const entry = Object.prototype.hasOwnProperty.call(sc, d) ? sc[d] : null;
  const plan = entry ? pl.records.find(x => x.id === entry.planId) : null;
  const exMap = mapOf(ex.records);
  const se = plan ? planShowOut(canonPlan(plan, exMap), exMap, sc, today).sessions.find(x => x.id === entry.sessionId) : null;
  return { who: whoOut(p), date: d, weekday: '週' + WEEKDAY[parseYmd(d).getDay()], today,
    planned: se ? { planId: plan.id, planTitle: plan.title, ...(plan.notes ? { notes: plan.notes } : {}), sessionId: se.id, sessionTitle: se.title, ...(se.steps ? { sport: se.sport, steps: se.steps } : {}), items: se.items } : null,
    logs: pickLogs(canonLogs(lg.records, exMap), { since: d, until: d, today }).map(logOut),
    activities: pickActivities(ac.records, { since: d, until: d, today }).map(a => activityOut(a)),
    notes: nt.records.filter(n => n.date === d && typeof n.text === 'string' && n.text.trim()).sort((a, b) => String(a.at).localeCompare(String(b.at)))   // 那一天另外寫的文字筆記（訓練時寫的在 logs 裡）
      .map(n => ({ exerciseId: n.exerciseId, exercise: (exMap.get(n.exerciseId) || {}).name || n.exerciseId, text: n.text })) };
}

const NOTE_MAX = 2000, ITEM_NOTE_MAX = 500;
/**
 * 替自己一筆做完的訓練紀錄寫筆記（心得、反思）：整次訓練的筆記，和每個動作各自的筆記。之後可以在網頁的「紀錄」修改。
 *   date     哪一天的訓練；不寫就是今天
 *   note     整次訓練的筆記
 *   items    每個動作的筆記：[{ exercise: 動作的 id 或名稱, note }]
 *   replace  true：取代原本的筆記。不寫：接在原本的筆記後面（原本就有一樣的那一段就不再加）
 *   log      那一天有好幾筆紀錄的時候，指定是哪一筆（紀錄的 id，或那一次訓練的名稱）；不寫就是最後做的那一筆
 */
export async function logNote(session, { date, note, items, replace, log } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today(), d = dateArg(date, 'date', cli) || today;
  const clip = (v, max, what) => { const t = String(v == null ? '' : v).trim(); if (t.length > max) throw fail('usage', `${what}太長了（最多 ${max} 個字）。`); return t; };
  const whole = clip(note, NOTE_MAX, '筆記');
  if (items != null && !Array.isArray(items)) throw fail('usage', cli ? '--item 要寫成「動作=筆記」。' : 'items 要是一串 { exercise, note }。');
  const per = (items || []).map(x => ({ ref: String(x && x.exercise != null ? x.exercise : '').trim(), note: clip(x && x.note, ITEM_NOTE_MAX, '動作的筆記') }));
  if (per.some(x => !x.ref || !x.note)) throw fail('usage', cli ? '--item 要寫成「動作=筆記」。' : 'items 的每一項要有 exercise（動作的 id 或名稱）和 note。');
  if (!whole && !per.length) throw fail('usage', cli ? '請用 --note 寫整次訓練的筆記，或用 --item 動作=筆記 寫某個動作的筆記。' : '請寫 note（整次訓練的筆記）或 items（每個動作的筆記）。');
  const { records } = await loadStore(session, me, 'logs');
  const same = pickLogs(records, { since: d, until: d, today });
  const ref = String(log == null ? '' : log).trim();
  const rec = ref ? same.find(l => l.id === ref) || same.filter(l => l.sessionTitle === ref).pop() : same[same.length - 1];
  if (!rec) {
    const e = fail('not-found', same.length ? `${d} 沒有「${ref}」這一筆紀錄。那一天有：${same.map(l => l.sessionTitle || l.id).join('、')}`
      : `${d} 沒有訓練紀錄，筆記沒有地方寫。${cli ? `先補記那一天做的訓練：home-gym logs add <課表> --date ${d}` : '先把那一天做的訓練補記起來。'}`);
    if (!same.length) e.what = 'log';
    throw e;
  }
  if (rec.status !== 'done') throw fail('invalid', `${d} 的「${rec.sessionTitle || rec.id}」還在進行中，做完再寫筆記。`);
  const join = (old, add, max) => {
    const o = String(old || '').trim(), t = replace || !o ? add : o.includes(add) ? o : `${o}\n${add}`;
    if (t.length > max * 2) throw fail('usage', `筆記加起來太長了（最多 ${max * 2} 個字）。${cli ? '加 --replace 改成取代原本的。' : '把 replace 設成 true，改成取代原本的。'}`);
    return t;
  };
  const list = Array.isArray(rec.items) ? rec.items : [];
  const found = per.map(x => itemAt(list, x.ref));
  if (found.includes(-1)) {   // 紀錄裡沒有這個 id 或名稱：也許寫的是動作的其他名稱，或它算在別的動作底下——這時候才去讀動作庫
    const exMap = mapOf((await loadStore(session, me, 'exercises')).records);
    per.forEach((x, i) => {
      if (found[i] !== -1) return;
      found[i] = itemAt(list, x.ref, exMap);
      if (found[i] === -1) throw fail('not-found', `那一次訓練沒有「${x.ref}」這個動作。有的動作：${list.map(it => `${it.name}（${it.exerciseId}）`).join('、')}`);
    });
  }
  const hits = per.map((x, i) => ({ k: found[i], note: x.note }));
  const next = { ...rec, items: list.map(it => ({ ...it })) };
  if (whole) next.note = join(rec.note, whole, NOTE_MAX);
  for (const h of hits) next.items[h.k].note = join(next.items[h.k].note, h.note, ITEM_NOTE_MAX);
  const changed = JSON.stringify(next) !== JSON.stringify(rec);
  if (changed) await session.commit(logWrites(me, [next]));
  return { ok: true, changed, log: { id: next.id, date: next.date, planTitle: next.planTitle, sessionTitle: next.sessionTitle }, ...(next.note ? { note: next.note } : {}),
    items: [...new Set(hits.map(h => h.k))].map(k => ({ exerciseId: next.items[k].exerciseId, name: next.items[k].name, note: next.items[k].note })) };
}

/* ---------- 文字筆記（每一則屬於一個動作和那一天） ----------
   三種：訓練時寫的（紀錄裡那個動作的備註，add_workout_note 寫的也是這種）、另外寫的（網頁動作頁的「寫字」、這裡 noteAdd 記的；users/{uid}/notes），
   和教練寫在學生紀錄上的（users/{學生}/cnotes，D50：只有學生本人和寫的教練看得到，只有寫的教練改得了、刪得掉）。每一則都標是誰寫的（author）。
   聲音和影片筆記只在網頁上看得到，這裡讀不到也寫不了。這裡只讀和新增，不改、不刪（要改要刪到網頁上） */
const TEXT_NOTE_MAX = 2000;
const noteExercise = (ref, exMap, what) => {
  const r = String(ref == null ? '' : ref).trim();
  if (!r) return null;
  const e = exMap.get(r) || findByName(r, exMap);
  if (!e) throw fail('not-found', `動作庫裡沒有「${r}」這個動作${what ? '' : '。'}`);
  return e;
};
/** 教練寫的筆記：學生本人讀全部；教練只讀得到自己寫的（讀不到就當沒有） */
async function coachNotesOf(session, uid) {
  try {
    const rows = uid === session.uid ? await session.listDocs(`users/${uid}/cnotes`) : await session.query(`users/${uid}/cnotes`, 'from', '==', session.uid);
    const out = [];
    for (const r of rows) { let d; try { d = JSON.parse(r.data.d); } catch (e) { continue; } if (d && typeof d.text === 'string' && d.text.trim()) out.push({ ...d, id: r.id, from: r.data.from, fromName: String(r.data.fromName || '') }); }
    return out;
  } catch (e) { if (e.code === 'permission-denied') return []; throw e; }
}
/**
 * 一個人的文字筆記（新的在前面）：訓練時寫的、另外寫的、教練寫的。每一則有 author（誰寫的：那個人的名字，AI 記的是 'AI'，教練寫的是教練的名字）。
 *   exercise  只看這個動作（id 或名稱；「同一個動作」的那幾個一起算）
 *   since、until  日期範圍（YYYY-MM-DD）
 *   limit     最多幾則（預設 50，最多 500）
 */
export async function notesList(session, { who, exercise, since, until, limit } = {}, { cli = false } = {}) {
  const s = dateArg(since, 'since', cli), u = dateArg(until, 'until', cli), max = limit == null || limit === '' ? 50 : intArg(limit, 'limit', 1, 500, cli);
  const p = await target(session, who);
  const [nt, lg, ex, cn] = await Promise.all([loadStore(session, p.uid, 'notes'), loadStore(session, p.uid, 'logs'), loadStore(session, p.uid, 'exercises'), coachNotesOf(session, p.uid)]);
  const exMap = mapOf(ex.records), e = noteExercise(exercise, exMap), want = e ? canonId(e.id, exMap) : null;
  const name = id => { const x = exMap.get(id); return x ? x.name : undefined; }, owner = p.name || p.email || '';
  const all = [];
  for (const n of nt.records) if (typeof n.text === 'string' && n.text.trim())
    all.push({ id: n.id, date: n.date, at: n.at, exerciseId: n.exerciseId, exercise: name(n.exerciseId) || n.exerciseId, text: n.text, author: n.by === 'ai' ? 'AI' : owner, written: n.by === 'ai' ? 'by AI' : 'in the app' });
  for (const l of lg.records) for (const it of Array.isArray(l.items) ? l.items : []) if (it && typeof it.note === 'string' && it.note.trim())
    all.push({ date: l.date, at: it.endedAt || it.startedAt || l.startedAt, exerciseId: it.exerciseId, exercise: it.name || name(it.exerciseId) || it.exerciseId, text: it.note, author: owner, written: 'during a workout', logId: l.id, ...(l.sessionTitle ? { session: l.sessionTitle } : {}) });
  for (const n of cn)
    all.push({ id: n.id, date: n.date, at: n.at, exerciseId: n.exerciseId, exercise: name(n.exerciseId) || n.exerciseId, text: n.text, author: n.fromName || 'coach', written: 'by the coach', ...(n.set ? { set: n.set } : {}), ...(n.logId ? { logId: n.logId } : {}), ...(n.from === session.uid && p.uid !== session.uid ? { mine: true } : {}) });
  const hit = all.filter(x => (!want || canonId(x.exerciseId, exMap) === want) && (!s || String(x.date) >= s) && (!u || String(x.date) <= u))
    .sort((a, b) => String(b.at || b.date).localeCompare(String(a.at || a.date)));
  return { who: whoOut(p), ...(e ? { exercise: { id: e.id, name: e.name } } : {}), total: hit.length, notes: hit.slice(0, max).map(({ at, ...x }) => x) };
}
/**
 * 記一則文字筆記：屬於一個動作（那個人動作庫裡的，id 或名稱）和一天（不寫就是今天；不能是以後的日子）。
 *   who  不寫（或 me）：記給自己，網頁上標「AI」。寫學生的名字：教練寫在自己教室裡學生的紀錄上（D50），網頁上標教練的名字；只有學生和這位教練看得到
 *   set  第幾組（只有寫給學生的時候用）
 * 一次一則；只新增，不改也不刪已經有的筆記。
 */
export async function noteAdd(session, { exercise, text, date, who, set } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today(), d = dateArg(date, 'date', cli) || today;
  if (d > today) throw fail('usage', `${d} 還沒到，筆記要記在今天或以前的日子。`);
  const body = String(text == null ? '' : text).trim();
  if (!body) throw fail('usage', cli ? '請用 --text 寫筆記的內容。' : '請寫 text（筆記的內容）。');
  if ([...body].length > TEXT_NOTE_MAX) throw fail('usage', `筆記太長了（最多 ${TEXT_NOTE_MAX} 個字）。`);
  if (!String(exercise == null ? '' : exercise).trim()) throw fail('usage', cli ? '請用 --exercise 寫是哪一個動作。' : '請寫 exercise（動作的 id 或名稱）。');
  const w = String(who == null ? '' : who).trim(), self = !w || w.toLowerCase() === 'me' || w === '我';
  const n0 = set == null || set === '' ? undefined : intArg(set, 'set', 1, 99, cli);
  let ctx = null, stu = null, rm = null;
  if (!self) {
    ctx = await loadPeople(session);
    stu = findPerson(ctx, w);
    if (stu.me) stu = null;
    else {
      rm = ctx.rooms.find(r => r.mine && r.members.includes(stu.uid));
      if (!rm) throw fail('invalid', `只有教練可以寫筆記在學生的紀錄上：「${stu.name || w}」不在你當教練的教室裡。你的學生：${ctx.rooms.filter(r => r.mine).flatMap(r => r.members).map(x => (ctx.people.find(p => p.uid === x) || {}).name).filter(Boolean).join('、') || '（沒有）'}`);
    }
  }
  if (!stu && n0 != null) throw fail('usage', `${arg(cli, 'set')} 只有寫在學生紀錄上的時候才用。`);
  const owner = stu ? stu.uid : me;
  const exMap = mapOf((await loadStore(session, owner, 'exercises')).records);
  let e;
  try { e = noteExercise(exercise, exMap, true); }
  catch (x) { x.message += `。有的動作：${[...exMap.values()].slice(0, 40).map(v => v.name).join('、') || '（沒有）'}`; throw x; }
  if (stu) {
    const id = autoId(), at = new Date().toISOString(), fromName = String((ctx.me && ctx.me.name) || session.name || '').slice(0, 60);
    const data = { exerciseId: e.id, date: d, at, text: body, ...(n0 ? { set: n0 } : {}) };
    await session.commit([{ set: `users/${stu.uid}/cnotes/${id}`, data: { from: me, fromName, room: rm.id, d: JSON.stringify(data), _u: Date.now() }, serverTime: ['_s'] }]);
    return { ok: true, who: whoOut(stu), room: rm.name, note: { id, date: d, exerciseId: e.id, exercise: e.name, text: body, author: fromName, ...(n0 ? { set: n0 } : {}) } };
  }
  const n = { id: 'note_' + autoId(), exerciseId: e.id, date: d, at: new Date().toISOString(), text: body, by: 'ai' };
  await session.commit([{ set: `users/${me}/notes/${docId(n.id)}`, data: doc(n), serverTime: ['_s'] }, { delete: `users/${me}/gone/notes_${docId(n.id)}` }]);
  return { ok: true, note: { id: n.id, date: n.date, exerciseId: e.id, exercise: e.name, text: n.text, author: 'AI' } };
}

/* ---------- 其他運動（跑步、單車、游泳、划船、走路…） ---------- */
/** 一段文字裡的活動資料（一個 JSON 物件、一個陣列，或一行一個物件） */
export function activitiesFromTextOrFail(text) {
  try { return activitiesFromText(text); } catch (e) { throw fail('invalid', '活動資料讀不懂：' + e.message); }
}
const typeArg = (v, cli) => {
  if (v == null || v === '') return undefined;
  const t = typeOf(v);
  if (!t) throw fail('usage', `${arg(cli, 'type')} 要是這幾種其中一個：${ACTIVITY_TYPES.map(k => `${k}（${TYPE_NAMES[k]}）`).join('、')}。`);
  return t;
};
/** 其他運動的紀錄（舊的在前面；沒指定範圍就是最近 30 天）。type：只看那一種 */
async function activitiesOf(session, opts, cli) {
  const range = logRange(opts, cli), type = typeArg(opts.type, cli), p = await target(session, opts.who);
  const { records } = await loadStore(session, p.uid, 'activities');
  return { who: p, list: pickActivities(records, { ...range, type, today: session.today() }) };
}
export async function activities(session, opts = {}, { cli = false } = {}) {
  const { who, list } = await activitiesOf(session, opts, cli);
  return { who: whoOut(who), count: list.length, activities: list.map(a => activityOut(a, { laps: opts.laps === true })) };
}
/** 同一段紀錄寫成文字（一行一筆） */
export async function activitiesText(session, opts = {}, { cli = false } = {}) {
  const { who, list } = await activitiesOf(session, opts, cli);
  return { who: whoOut(who), count: list.length, text: list.length ? list.map(activityText).join('\n') : '（這段時間沒有其他運動的紀錄）' };
}
const brief = a => ({ id: a.id, date: a.date, type: a.type, title: a.title, ...(a.logId ? { logId: a.logId } : {}) });
/**
 * 把課表以外的運動（跑步、單車、游泳…）記進我的帳號。
 *   activities  活動資料：Garmin Connect 的活動、底線寫法的一列，或 activity/v1；一筆、一個陣列、{ activities: [...] }，或一段裡面有 JSON 的文字
 *               Garmin 的重訓可以帶著 exerciseSets（/activity-service/activity/<代號>/exerciseSets 的回覆，或裡面那個陣列）：
 *               每一組會一起記成一筆訓練紀錄（沒有課表的，見 garmin-sets.mjs），活動的 logId 指到它、紀錄的 sourceId 是 Garmin 的活動代號
 *   dryRun      只檢查，不寫
 * 同一筆（Garmin 的同一個活動代號；或同一天、同一種、同時間、一樣久、一樣遠）再上傳一次是蓋掉舊的那一筆，不會變兩筆；
 * 那一筆訓練紀錄也是蓋掉（本人在網頁上改過的動作名稱和筆記會留著）。內容跟原本一模一樣的不重寫。有任何一筆有問題就整批不存。還沒到的日子不收。
 */
export async function activityAdd(session, { activities: input, dryRun } = {}, { cli = false } = {}) {
  const me = session.uid, today = session.today();
  const raw = typeof input === 'string' ? activitiesFromTextOrFail(input) : input;
  if (raw == null) throw fail('invalid', '請給活動資料（Garmin 的活動，或 activity/v1）。');
  const v = validateActivities(raw, { today });
  if (v.errors.length) throw fail('invalid', `活動資料有 ${v.errors.length} 個地方要改，沒有存。`, v.errors);
  const withSets = v.exerciseSets.some(x => x != null);
  const [{ records: existing }, ex, lg] = await Promise.all([loadStore(session, me, 'activities'), withSets ? loadStore(session, me, 'exercises') : null, withSets ? loadStore(session, me, 'logs') : null]);
  // 重訓每一組的資料 → 訓練紀錄（先算好每一筆活動存成哪個 id，紀錄才接得起來）
  const garmin = { logs: [], exercises: [], reports: [], written: [], unchangedLogs: 0 };
  if (withSets) {
    const ids = activityWrites(v.activities, existing, new Date()).ids, lib = mapOf(ex.records), logsById = mapOf(lg.records), now = new Date();
    v.activities.forEach((a, i) => {
      const sets = v.exerciseSets[i];
      if (sets == null) return;
      const logId = 'log-' + ids[i], old = logsById.get(logId) || null;
      const r = garminLog({ ...a, id: ids[i] }, sets, lib, { old, now });
      garmin.reports.push({ id: ids[i], date: a.date, title: a.title, ...r.report });
      if (!r.log) return;
      for (const e of r.newExercises) { lib.set(e.id, e); garmin.exercises.push(e); }
      a.logId = r.log.id;
      if (old && JSON.stringify(old) === JSON.stringify(r.log)) garmin.unchangedLogs++;
      else garmin.logs.push(r.log);
    });
  }
  const w = activityWrites(v.activities, existing, new Date());
  if (!dryRun && (w.records.length || garmin.logs.length || garmin.exercises.length)) {
    await session.commit([
      ...garmin.exercises.flatMap(e => [{ set: `users/${me}/exercises/${docId(e.id)}`, data: doc(e), serverTime: ['_s'] }, { delete: `users/${me}/gone/exercises_${docId(e.id)}` }]),
      ...w.records.flatMap(a => [{ set: `users/${me}/activities/${docId(a.id)}`, data: doc(a), serverTime: ['_s'] }, { delete: `users/${me}/gone/activities_${docId(a.id)}` }]),
      ...logWrites(me, garmin.logs),
    ]);
  }
  const out = { ok: true, ...(dryRun ? { dryRun: true } : {}), added: w.added.length, updated: w.updated.length, unchanged: w.unchanged.length,
    activities: [...w.added, ...w.updated].sort((a, b) => String(a.date + (a.startedAt || '')).localeCompare(String(b.date + (b.startedAt || '')))).map(brief), warnings: v.warnings };
  if (withSets) {
    const t = garminReportTotal(garmin.reports.filter(r => r.items));
    out.logs = { written: garmin.logs.length, unchanged: garmin.unchangedLogs, ids: garmin.logs.map(l => l.id) };
    out.sets = { activities: garmin.reports.length, logs: t.logs, items: t.items, named: t.named, unnamed: t.unnamed, sets: t.active, rest: t.rest, reps: t.reps, timed: t.timed, weighted: t.weighted, unknownSets: t.unknownSets };
    out.exercises = { created: garmin.exercises.map(e => ({ id: e.id, name: e.name })), matched: [...new Map(garmin.reports.flatMap(r => r.matched || []).filter(m => !garmin.exercises.some(e => e.id === m.id)).map(m => [m.garmin, m])).values()] };   // 這一批自己新建的不算「對到已有的」
    const empty = garmin.reports.filter(r => !r.items).map(r => `${r.date} ${r.title}`);
    if (empty.length) out.warnings = [...out.warnings, ...empty.map(x => `${x}：exerciseSets 裡沒有一組在做的（ACTIVE），沒有記成訓練紀錄。`)];
  }
  return out;
}
/**
 * Garmin 每一組的資料上次匯入到哪裡（只看我自己的）：garmin_sets.py 平常用它「只抓上次之後的新活動、不抓刪掉的」。
 * 回傳 { lastId, lastDate, logs, deleted }，見 garmin-sets.mjs 的 garminImportState
 */
export async function garminLast(session) {
  const me = session.uid;
  const [lg, gone] = await Promise.all([loadStore(session, me, 'logs'), session.listDocs(`users/${me}/gone`)]);
  return garminImportState(lg.records, (gone || []).map(d => d && d.data));
}
/** 刪掉我自己的一筆其他運動的紀錄（留一個「刪掉了」的記號，別台裝置同步的時候才知道要刪） */
export async function activityRemove(session, { id } = {}, { cli = false } = {}) {
  const me = session.uid, ref = String(id == null ? '' : id).trim();
  if (!ref) throw fail('usage', cli ? '請寫要刪哪一筆：home-gym activities remove <id>（id 用 home-gym activities 看）' : '請寫要刪哪一筆（id）。');
  const { records } = await loadStore(session, me, 'activities');
  const hit = records.find(a => a.id === ref);
  if (!hit) throw fail('not-found', `找不到 id 是「${ref}」的活動紀錄。`);
  await session.commit([{ delete: `users/${me}/activities/${docId(hit.id)}` }, { set: `users/${me}/gone/activities_${docId(hit.id)}`, data: { st: 'activities', id: hit.id, _u: Date.now() }, serverTime: ['_s'] }]);
  return { ok: true, removed: brief(hit) };
}

/* ---------- 個人最佳 ---------- */
/**
 * 個人最佳（PR／PB）：每一種運動最遠、最久、最快的那一次，和每個訓練動作做得最好的那一組。怎麼算的寫在 bests.mjs。
 *   who   看誰的；不寫就是自己
 *   type  只看一種：running、cycling…是那一種運動；strength 是重訓（訓練動作的最佳，加上記成「重訓」的活動）
 */
export async function bests(session, { who, type } = {}, { cli = false } = {}) {
  const t = typeArg(type, cli), p = await target(session, who);
  const none = { records: [] }, strength = !t || t === 'strength';
  const me = p.uid === session.uid;   // 自訂的最佳（own/bests）只有本人讀得到
  const [lg, ac, ex, cu] = await Promise.all([strength ? loadStore(session, p.uid, 'logs') : none, loadStore(session, p.uid, 'activities'), strength ? loadStore(session, p.uid, 'exercises') : none, me ? ownDoc(session, `users/${p.uid}/own/bests`) : null]);
  // 本人說是同一個動作的（sameAs），和同義詞表裡同一列的，一起比：最佳只有一列
  const exMap = mapOf(ex.records), custom = customOf(inner(cu));
  if (t) custom.items = custom.items.filter(c => (t === 'strength' ? c.m !== 'fastest' : c.sport === t));
  const out = bestsOf({ logs: canonLogs(lg.records, exMap), activities: t ? ac.records.filter(a => a && a.type === t) : ac.records, groupOf: bestGroupOf(exMap), exercises: exMap, ...(custom.items.length ? { custom } : {}) });
  return { who: whoOut(p), ...out };
}

/* ---------- 成效分析和個人數字（最大心率、閾值心率…） ---------- */
/** 帳號裡存的個人數字（users/{uid}/kv/athlete）；沒有是 {} */
async function loadAthlete(session, uid) {
  const d = await session.getDoc(`users/${uid}/kv/athlete`);
  if (!d || typeof d.d !== 'string') return {};
  try { const o = JSON.parse(d.d); return o && typeof o === 'object' && !Array.isArray(o) ? o : {}; } catch (e) { return {}; }
}
/** 個人數字：帳號裡存的（saved），和分析實際用的（used：沒設的從紀錄估，estimated 列出哪些是估的） */
export async function athlete(session, { who } = {}) {
  const p = await target(session, who);
  const [saved, ac] = await Promise.all([loadAthlete(session, p.uid), loadStore(session, p.uid, 'activities')]);
  return { who: whoOut(p), saved, used: profileOf(saved, ac.records, session.today()) };
}
/** 設定自己的個人數字：只改給的那幾個；給 null 是清掉那一個 */
export async function athleteSet(session, fields = {}, { cli = false } = {}) {
  const me = session.uid, current = await loadAthlete(session, me);
  if (!fields || typeof fields !== 'object' || !Object.keys(fields).length) throw fail('usage', cli ? '請寫要設定的數字，例如 home-gym profile set --hr-max 194 --lthr 173' : '請給要設定的數字，例如 { "hrMax": 194, "lthr": 173 }。');
  const { updatedAt, ...cur } = current, v = validateProfile(fields, cur);
  if (v.errors.length) throw fail('invalid', v.errors.join('\n'));
  const saved = { ...v.profile, updatedAt: session.today() };
  await session.commit([{ set: `users/${me}/kv/athlete`, data: { id: 'athlete', d: JSON.stringify(saved), _u: Date.now() }, serverTime: ['_s'] }]);
  return { saved };
}
/** 成效分析：兩軸負荷、強度分布、急慢性負荷比、有氧效率、VDOT 階梯、不同運動之間、Tanda（見 insights.mjs） */
export async function insights(session, { who, weeks } = {}, { cli = false } = {}) {
  const n = weeks == null || weeks === '' ? 12 : intArg(weeks, 'weeks', 1, 52, cli), p = await target(session, who);
  const [ac, lg, ex, saved] = await Promise.all([loadStore(session, p.uid, 'activities'), loadStore(session, p.uid, 'logs'), loadStore(session, p.uid, 'exercises'), loadAthlete(session, p.uid)]);
  return { who: whoOut(p), ...insightsOf({ activities: ac.records, logs: canonLogs(lg.records, mapOf(ex.records)), profile: saved, today: session.today(), weeks: n }) };
}
/** 成效分析寫成給人看的文字 */
export async function insightsText(session, opts = {}, o = {}) {
  const r = await insights(session, opts, o);
  return { who: r.who, text: (r.who.me ? '' : `（${r.who.name}）\n`) + insightsTextOf(r) };
}

/* ---------- 動作的其他名稱 ---------- */
/**
 * 排課表之前先查名稱（連接器的 find_exercises）：每個名稱對到動作庫裡的哪一個、在同義詞表的哪一列（key），
 * 都對不上的列出可能是哪幾個。只讀自己的動作庫。
 */
export async function exerciseFind(session, { names } = {}) {
  const list = (Array.isArray(names) ? names : [names]).map(x => String(x == null ? '' : x).trim()).filter(Boolean);
  if (!list.length) throw fail('usage', '請寫要查的動作名稱（names）。');
  if (list.length > 50) throw fail('invalid', '一次最多查 50 個名稱。');
  const [{ records }, lang] = await Promise.all([loadStore(session, session.uid, 'exercises'), appLang(session)]);
  const lib = mapOf(records), l = lang || 'zh';
  return { results: list.map(name => {
    const m = matchByName(name, lib), t = m ? lib.get(canonId(m.exercise.id, lib)) || m.exercise : null, row = rowOfName(name);
    const tk = t ? keyOf(t) : null;
    return { name,
      ...(t ? { library: { id: t.id, name: t.name, ...(tk ? { key: tk } : {}), by: m.by } } : {}),
      ...(row ? { table: { key: row.key, name: rowName(row, l), names: [...row.zh, ...row.en, ...row.ja] } } : {}),
      ...(t ? {} : { candidates: candidatesFor(name, lib, { lang: l }) }) };
  }) };
}
/**
 * 記下我的動作庫裡，一個動作還有哪些名稱，或它跟另一個動作是同一個。只改那個動作自己那一筆，課表和紀錄都不動，隨時可以改回來。
 *   exercise  哪個動作：id 或名稱（其他名稱也可以）
 *   add       要加的其他名稱（陣列）：之後課表、筆記裡用這些名稱，都會對到這個動作
 *   remove    要拿掉的其他名稱（陣列）
 *   sameAs    它跟哪個動作是同一個（id 或名稱）：之後讀紀錄、整理、個人最佳的時候，它算在那個動作底下，動作庫也只列那一個
 *   notSame   true：拿掉 sameAs，恢復成各算各的（同義詞表同一列自動算在一起的，標 apart）
 */
export async function exerciseAlias(session, { exercise, add, remove, sameAs, notSame } = {}, { cli = false } = {}) {
  const me = session.uid, ref = String(exercise == null ? '' : exercise).trim();
  if (!ref) throw fail('usage', cli ? '請寫是哪個動作：home-gym exercises alias <動作的 id 或名稱> --add 名稱' : '請寫是哪個動作（exercise：動作的 id 或名稱）。');
  const namesArg = (v, name) => {
    if (v == null || v === '') return [];
    if (!Array.isArray(v) || v.some(x => typeof x !== 'string')) throw fail('usage', `${arg(cli, name)} 要是一個或幾個名稱。`);
    const out = v.map(x => x.trim()).filter(Boolean);
    if (out.length > MAX_ALIASES) throw fail('usage', `${arg(cli, name)} 一次最多 ${MAX_ALIASES} 個名稱。`);
    const long = out.find(x => [...x].length > MAX_NAME);
    if (long) throw fail('usage', `名稱太長了（最多 ${MAX_NAME} 個字）：${long.slice(0, 30)}…`);
    return out;
  };
  const adds = namesArg(add, 'add'), removes = namesArg(remove, 'remove'), same = String(sameAs == null ? '' : sameAs).trim();
  if (same && notSame) throw fail('usage', cli ? '--same-as 和 --not-same 只能寫一個。' : 'same_as 和 not_same 只能給一個。');
  if (!adds.length && !removes.length && !same && !notSame) throw fail('usage', cli ? '請寫要做什麼：--add 名稱、--remove 名稱、--same-as 動作，或 --not-same。' : '請給 add、remove、same_as 或 not_same 其中至少一個。');
  const ex = await loadStore(session, me, 'exercises'), exMap = mapOf(ex.records);
  const find = t => {
    const e = exMap.get(t) || exMap.get(t.toLowerCase().replace(/\s+/g, '-')) || findByName(t, exMap);
    if (!e) throw fail('not-found', `動作庫裡找不到「${t}」。有的動作：${ex.records.slice(0, 40).map(x => `${x.name}（${x.id}）`).join('、') || '（沒有）'}`);
    return e;
  };
  const cur = find(ref), next = { ...cur };
  const root = id => canonId(id, exMap);
  let list = aliasesOf(cur);
  const removed = [], added = [];
  for (const r of removes) { const keep = list.filter(a => normName(a) !== normName(r)); if (keep.length !== list.length) removed.push(r); list = keep; }
  for (const a of adds) {
    if (!normName(a) || normName(a) === normName(cur.name) || list.some(x => normName(x) === normName(a))) continue;   // 已經是它的名稱
    const other = ex.records.find(x => x.id !== cur.id && hasName(x, a));
    if (other && root(other.id) === root(cur.id)) continue;   // 已經說過它們是同一個動作了
    if (other) throw fail('invalid', `「${a}」已經是另一個動作「${other.name}」（${other.id}）的名稱。這兩個是同一個動作的話，${cli ? `用 home-gym exercises alias ${other.id} --same-as ${cur.id}` : `對「${other.name}」用 same_as 指到「${cur.name}」`}。`);
    list.push(a); added.push(a);
  }
  if (list.length > MAX_ALIASES) throw fail('invalid', `一個動作最多 ${MAX_ALIASES} 個其他名稱（現在有 ${aliasesOf(cur).length} 個）。`);
  if (list.length) next.aliases = list; else delete next.aliases;
  if (notSame) { delete next.sameAs; const after = new Map(exMap); after.set(next.id, next); if (canonId(next.id, after) !== next.id) next.apart = true; }   // 同義詞表同一列自動算在一起的：標「分開算」
  if (same) {
    const to = find(same), top = exMap.get(root(to.id)) || to;
    if (to.id === cur.id) throw fail('invalid', '不能說一個動作跟它自己是同一個。');
    let end = to; for (const seen = new Set(); end.sameAs && exMap.has(end.sameAs) && !seen.has(end.id);) { seen.add(end.id); end = exMap.get(end.sameAs); }   // 只順著本人標的 sameAs 走
    if (top.id === cur.id && end.id === cur.id) throw fail('invalid', `「${to.name}」已經算在「${cur.name}」底下了。要反過來的話，先把那一邊拿掉${cli ? `：home-gym exercises alias ${to.id} --not-same` : '（對它用 not_same）'}。`);
    next.sameAs = top.id === cur.id ? end.id : top.id; delete next.apart;   // 同義詞表自動把它當本尊的：反過來算在 to 底下，本人指過去的那個就變成本尊
  }
  const changed = JSON.stringify(next) !== JSON.stringify(cur);
  if (changed) {
    const m = ex.meta.get(cur.id);
    await session.commit([{ set: `users/${me}/exercises/${docId(cur.id)}`, data: doc(next, m && m.nophoto ? { nophoto: true } : null), serverTime: ['_s'] }, { delete: `users/${me}/gone/exercises_${docId(cur.id)}` }]);
  }
  const after = new Map(exMap); after.set(next.id, next);
  const top = after.get(canonId(next.id, after));
  const hints = similarTo(next.name, after).filter(s => s.id !== next.id && s.id !== top.id);
  return { ok: true, changed, exercise: { id: next.id, name: next.name, ...(aliasesOf(next).length ? { aliases: aliasesOf(next) } : {}), ...(top.id !== next.id ? { sameAs: { id: top.id, name: top.name } } : {}) },
    ...(added.length ? { added } : {}), ...(removed.length ? { removed } : {}), ...(hints.length ? { similar: hints } : {}) };
}

/* ---------- 動作說明的分段（說明、發力方向、動作要點、常見錯誤、呼吸、器材） ---------- */
export const GUIDE_MAX = { text: 200, items: 10, description: 600, equipment: 100 };
/**
 * 補上或改掉我的動作庫裡一個動作的說明分段。網頁的「怎麼做」照分段顯示，沒有的那一段不顯示。只改那個動作自己那一筆。
 *   exercise     哪個動作：id 或名稱（其他名稱也可以）
 *   description  動作怎麼做（2 到 4 句，最多 600 字）
 *   force        發力方向（一句話，最多 200 字）
 *   cues         動作要點（最多 10 點，一點一句）：給了就整份換掉
 *   mistakes     常見錯誤（最多 10 點）：給了就整份換掉
 *   breathing    呼吸（一句話）
 *   equipment    器材（最多 100 字）
 *   clear        要拿掉的分段：description、force、cues、mistakes、breathing、equipment 裡的幾個
 * 說明和要點只寫怎麼做：某一次訓練的組數、重量、成績不收（plainHow），那些記在紀錄或筆記裡。
 */
export async function exerciseGuide(session, { exercise, description, force, cues, mistakes, breathing, equipment, clear } = {}, { cli = false } = {}) {
  const me = session.uid, ref = String(exercise == null ? '' : exercise).trim();
  if (!ref) throw fail('usage', '請寫是哪個動作（exercise：動作的 id 或名稱）。');
  const FIELDS = ['description', 'force', 'cues', 'mistakes', 'breathing', 'equipment'], drop = (clear == null ? [] : Array.isArray(clear) ? clear : [clear]).map(x => String(x).trim()).filter(Boolean);
  const bad = drop.filter(x => !FIELDS.includes(x));
  if (bad.length) throw fail('usage', `${arg(cli, 'clear')} 只能寫 ${FIELDS.join('、')}（看不懂：${bad.join('、')}）。`);
  const one = (v, name, max = GUIDE_MAX.text) => {
    if (v == null) return undefined;
    const t = String(v).replace(/\s+/g, ' ').trim();
    if ([...t].length > max) throw fail('invalid', `${arg(cli, name)} 太長了（最多 ${max} 個字）。`);
    return t;
  };
  const list = (v, name) => {
    if (v == null) return undefined;
    const a = (Array.isArray(v) ? v : [v]).map(x => String(x == null ? '' : x).replace(/\s+/g, ' ').trim()).filter(Boolean);
    if (a.length > GUIDE_MAX.items) throw fail('invalid', `${arg(cli, name)} 最多 ${GUIDE_MAX.items} 點。`);
    if (a.some(x => [...x].length > GUIDE_MAX.text)) throw fail('invalid', `${arg(cli, name)} 每一點最多 ${GUIDE_MAX.text} 個字。`);
    return a;
  };
  const set = { description: one(description, 'description', GUIDE_MAX.description), force: one(force, 'force'), cues: list(cues, 'cues'), mistakes: list(mistakes, 'mistakes'), breathing: one(breathing, 'breathing'), equipment: one(equipment, 'equipment', GUIDE_MAX.equipment) };
  const cut = [set.description, ...(set.cues || [])].flatMap(t => (t ? plainHow(t).cut : []));
  if (cut.length) throw fail('invalid', `說明和要點只寫怎麼做：某一次訓練的組數、重量、成績（${cut.join('、')}）不要寫在這裡，請記在紀錄或筆記裡。`);
  const both = FIELDS.filter(k => set[k] !== undefined && drop.includes(k));
  if (both.length) throw fail('usage', `${both.join('、')} 不能同時給內容又拿掉。`);
  if (FIELDS.every(k => set[k] === undefined) && !drop.length) throw fail('usage', `請至少給 ${FIELDS.join('、')} 其中一項，或用 clear 拿掉。`);
  const ex = await loadStore(session, me, 'exercises'), exMap = mapOf(ex.records);
  const cur = exMap.get(ref) || exMap.get(ref.toLowerCase().replace(/\s+/g, '-')) || findByName(ref, exMap);
  if (!cur) throw fail('not-found', `動作庫裡找不到「${ref}」。有的動作：${ex.records.filter(x => !x.follow).slice(0, 40).map(x => `${x.name}（${x.id}）`).join('、') || '（沒有）'}`);
  if (cur.follow) throw fail('invalid', `「${cur.name}」是課表裡「跟著影片做」的影片，不是一個動作。`);
  const next = { ...cur }, KEEP = ['description', 'equipment', 'cues'];   // 這幾欄每個動作本來就有：拿掉是變成空的，不是整欄刪掉
  for (const k of FIELDS) {
    const v = drop.includes(k) ? null : set[k];
    if (v === undefined) continue;
    if (v === null || !v.length) { if (KEEP.includes(k)) next[k] = k === 'cues' ? [] : ''; else delete next[k]; } else next[k] = v;
  }
  const changed = JSON.stringify(next) !== JSON.stringify(cur);
  if (changed) {
    const m = ex.meta.get(cur.id);
    await session.commit([{ set: `users/${me}/exercises/${docId(cur.id)}`, data: doc(next, m && m.nophoto ? { nophoto: true } : null), serverTime: ['_s'] }, { delete: `users/${me}/gone/exercises_${docId(cur.id)}` }]);
  }
  const out = Object.fromEntries(FIELDS.filter(k => next[k] != null && next[k].length).map(k => [k, next[k]]));
  return { ok: true, changed, exercise: { id: next.id, name: next.name, ...out } };
}

/* ---------- 動作的示範影片（YouTube） ---------- */
/**
 * 把我的動作庫裡一個動作的示範影片設成一支 YouTube 影片（可以只播其中一段，網頁上一直重播），或拿掉。只改那個動作自己那一筆。
 * 網頁要按了播放才會載入 YouTube。
 *   exercise  哪個動作：id 或名稱（其他名稱也可以）
 *   url       YouTube 影片的網址（youtube.com/watch?v=…、youtu.be/…、/shorts/…），或影片代號；網址裡的 t= 當成從哪裡開始
 *   from, to  只播這一段：從第幾秒、到第幾秒（也可以寫 1:30）
 *   clear     true：拿掉示範影片
 */
export async function exerciseDemo(session, { exercise, url, from, to, clear } = {}, { cli = false } = {}) {
  const me = session.uid, ref = String(exercise == null ? '' : exercise).trim(), u = String(url == null ? '' : url).trim();
  if (!ref) throw fail('usage', cli ? '請寫是哪個動作：home-gym exercises demo <動作的 id 或名稱> <YouTube 網址>' : '請寫是哪個動作（exercise：動作的 id 或名稱）。');
  if (clear && (u || from != null || to != null)) throw fail('usage', cli ? '--clear 不能和網址、--from、--to 一起寫。' : 'clear 不能和 url、from、to 一起給。');
  if (!clear && !u) throw fail('usage', cli ? '請寫 YouTube 影片的網址，或用 --clear 拿掉示範影片。' : '請給 url（YouTube 影片的網址），或用 clear 拿掉示範影片。');
  const sec = (v, name) => {
    if (v == null || v === '') return null;
    const n = typeof v === 'number' ? v : clockSec(v);
    if (!Number.isInteger(n) || n < 0 || n > 86400) throw fail('usage', `${arg(cli, name)} 要是秒數（例如 12）或 1:30 這樣的時間。`);
    return n;
  };
  let yt = null;
  if (!clear) {
    const p = ytParse(u);
    if (!p) throw fail('invalid', `這不是一支 YouTube 影片的網址：${u.slice(0, 120)}`);
    const f = sec(from, 'from') ?? p.from, t = sec(to, 'to');
    if (t != null && t <= (f || 0)) throw fail('invalid', `${arg(cli, 'to')} 要比${f ? ` ${arg(cli, 'from')}（${f} 秒）` : '影片開頭'}晚。`);
    yt = { id: p.id, ...(f ? { from: f } : {}), ...(t != null ? { to: t } : {}) };
  }
  const ex = await loadStore(session, me, 'exercises'), exMap = mapOf(ex.records);
  const cur = exMap.get(ref) || exMap.get(ref.toLowerCase().replace(/\s+/g, '-')) || findByName(ref, exMap);
  if (!cur) throw fail('not-found', `動作庫裡找不到「${ref}」。有的動作：${ex.records.filter(x => !x.follow).slice(0, 40).map(x => `${x.name}（${x.id}）`).join('、') || '（沒有）'}`);
  if (cur.follow) throw fail('invalid', `「${cur.name}」是課表裡「跟著影片做」的影片，不是一個動作。`);
  const next = { ...cur };
  if (yt) next.yt = { ...yt, ...(cur.yt && cur.yt.id === yt.id && cur.yt.title ? { title: cur.yt.title } : {}) };   // 同一支影片：網頁上取的名稱留著
  else delete next.yt;
  const changed = JSON.stringify(next) !== JSON.stringify(cur);
  if (changed) {
    const m = ex.meta.get(cur.id);
    await session.commit([{ set: `users/${me}/exercises/${docId(cur.id)}`, data: doc(next, m && m.nophoto ? { nophoto: true } : null), serverTime: ['_s'] }, { delete: `users/${me}/gone/exercises_${docId(cur.id)}` }]);
  }
  const y = next.yt;
  return { ok: true, changed, exercise: { id: next.id, name: next.name, demo: y ? { url: ytWatch(y.id), ...(y.from ? { from: y.from } : {}), ...(y.to ? { to: y.to } : {}) } : null } };
}

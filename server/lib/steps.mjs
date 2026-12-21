// 每天的步數：iPhone「健康」App 裡的步數（iPhone 自己記的、小米手環經 Mi Fitness 寫進去的）由 iOS 捷徑每天送過來。
// 網頁讀不到「健康」App，所以反過來由手機上的捷徑用個人通行碼（Authorization: Bearer）推給這裡。
//
//   POST /api/steps        { days: [{ date: 'YYYY-MM-DD', steps: 8432 }, …] }（也收一筆 { date, steps }）
//                          同一天送了好幾筆（例如捷徑照來源分開算）取最大的；同一天之前收過的，用這次的蓋掉（一天還沒過完，後面送的比較完整）
//   POST /api/steps/stop   { purge }：只能在網頁上（cookie）。刪掉步數捷徑用的通行碼；purge 的話把收到的步數清空
//
// 存在 users/{uid}/kv/steps：{ id: 'steps', d: JSON 字串 { v: 1, days: { 'YYYY-MM-DD': 步數 }, at: 最近收到的時間（毫秒） }, _u, _s }。
// kv 跟紀錄一樣，家人和教練讀得到（12-20 使用者決定：步數跟其他活動一樣）。

import { listTokens, deleteToken } from './auth.mjs';
import { read, commit } from './store.mjs';
import { err, json, readJson } from './util.mjs';

/** 步數捷徑用的個人通行碼的名字（網頁「設定」用這個名字認出它，不列在「連接的 AI」裡） */
export const STEPS_LABEL = 'HomeGym 步數捷徑';
export const STEPS_MAX = 300000, STEPS_DAYS = 730, STEPS_BATCH = 400, STEPS_PAST = 400;
const YMD = /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/;
const pad = n => String(n).padStart(2, '0');

/** '2026-12-20'、'2026/12/20'、'2026-12-20T00:00:00+08:00' → '2026-12-20'；認不出來是 null */
export function dayOf(v) {
  const m = YMD.exec(String(v == null ? '' : v).trim());
  if (!m) return null;
  const y = +m[1], mo = +m[2], d = +m[3], t = new Date(Date.UTC(y, mo - 1, d));
  if (t.getUTCFullYear() !== y || t.getUTCMonth() !== mo - 1 || t.getUTCDate() !== d) return null;
  return `${y}-${pad(mo)}-${pad(d)}`;
}
/** 8432、'8432'、'8,432'、'8432.6' → 8433；不是 0 到 STEPS_MAX 的數字是 null */
export function stepsOf(v) {
  const n = typeof v === 'number' ? v : Number(String(v == null ? '' : v).replace(/[,\s]/g, ''));
  if (v === '' || v == null || !Number.isFinite(n) || n < 0 || n > STEPS_MAX) return null;
  return Math.round(n);
}
const ymdUTC = ms => new Date(ms).toISOString().slice(0, 10);

/** 送來的內容 → { 'YYYY-MM-DD': 步數 }。日期太舊（STEPS_PAST 天以前）或在明天以後的不收（時區差一天也算得進來） */
export function parseDays(body, now = Date.now()) {
  const list = Array.isArray(body.days) ? body.days : body.date !== undefined || body.steps !== undefined ? [body] : null;
  if (!list) throw err('invalid-argument', '要送 days：[{ date: "YYYY-MM-DD", steps: 步數 }, …]。');
  if (list.length > STEPS_BATCH) throw err('invalid-argument', `一次最多送 ${STEPS_BATCH} 天。`);
  const lo = ymdUTC(now - STEPS_PAST * 86400000), hi = ymdUTC(now + 2 * 86400000);
  const out = {};
  list.forEach((x, i) => {
    const date = x && typeof x === 'object' ? dayOf(x.date) : null, n = x && typeof x === 'object' ? stepsOf(x.steps) : null;
    if (!date) throw err('invalid-argument', `第 ${i + 1} 筆的 date 要是 YYYY-MM-DD。`, { index: i });
    if (n === null) throw err('invalid-argument', `第 ${i + 1} 筆的 steps 要是 0 到 ${STEPS_MAX} 的數字。`, { index: i });
    if (date < lo || date >= hi) return;
    out[date] = Math.max(out[date] || 0, n);
  });
  return out;
}
/** 原本存的 + 這次收到的：同一天用這次的；只留最近 STEPS_DAYS 天 */
export function mergeDays(old, add) {
  const days = { ...(old || {}), ...add };
  const keep = Object.keys(days).filter(d => dayOf(d) === d && stepsOf(days[d]) !== null).sort().slice(-STEPS_DAYS);
  return Object.fromEntries(keep.map(d => [d, days[d]]));
}

const pathOf = uid => `users/${uid}/kv/steps`;
async function load(env, user) {
  const [r] = await read(env, user, [{ get: pathOf(user.uid) }]);
  if (!r) return null;
  try { const d = JSON.parse(JSON.parse(r.raw).d); return d && typeof d === 'object' && d.days && typeof d.days === 'object' ? d : null; } catch (e) { return null; }
}
const save = (env, user, rec) => commit(env, user, [{ set: pathOf(user.uid), data: { id: 'steps', d: JSON.stringify(rec), _u: Date.now(), _s: { $serverTime: true } } }]);

/** /api/steps、/api/steps/stop。user 是 api.mjs 認出來、已經登入的人 */
export async function stepsRoute(request, env, user, path) {
  if (path === '/api/steps' && request.method === 'POST') {
    const add = parseDays(await readJson(request));
    const n = Object.keys(add).length;
    if (!n) return json({ ok: true, saved: 0 });
    const old = await load(env, user);
    await save(env, user, { v: 1, days: mergeDays(old && old.days, add), at: Date.now() });
    return json({ ok: true, saved: n });
  }
  if (path === '/api/steps/stop' && request.method === 'POST') {
    if (user.via !== 'cookie') throw err('permission-denied', '這件事要在網頁上登入之後才能做。');
    const body = await readJson(request);
    for (const t of await listTokens(env, user)) if (t.label === STEPS_LABEL) await deleteToken(env, user, t.id).catch(e => { if (!e || e.code !== 'not-found') throw e; });
    if (body.purge === true && await load(env, user)) await save(env, user, { v: 1, days: {}, at: null });
    return json({ ok: true });
  }
  return null;
}

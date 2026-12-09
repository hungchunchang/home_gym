// 教室、家人和看得到的人。做法跟網頁的 cloudPeople 一樣：
// 教室照規則允許的三種查法各查一次；我看得到誰、是靠哪個教室，記在自己的 users/{我}/sees 底下（雲端每次都會照教室現在的樣子再核對）。
// 家人是兩個人之間的關係：users/{我}/fam/{他} 和 users/{他}/fam/{我} 兩邊都在才算（不用字條）。
// 舊的「家人」教室（rooms/family，大家互相看得到）裡的人也算家人（網頁會把它搬成家人，搬好就收掉），這裡不列成教室。
import { fail } from './store.mjs';

const zh = (a, b) => String(a).localeCompare(String(b), 'zh-Hant');
/** 這個教室裡我看得到的人：教練看得到所有學生；「學生可以互相看進度」打開的話，大家互相看得到 */
const roomSees = (r, me) => r.coach === me ? r.members.slice() : r.open ? [r.coach, ...r.members].filter(x => x !== me) : [];
/** 舊的「家人」教室 */
const isOldFam = r => r.id === 'family' && r.open;
/** 家人指派的課表：收件匣裡的 room 寫這個 */
export const FAM_ROOM = '_fam';

/**
 * 讀我的教室、家人、邀請、看得到的人。回傳：
 *   me          { uid, name, email, days }
 *   rooms       [{ id, name, coach, coachName, open, invited, members, mine }]（mine：我是教練；不含舊的「家人」教室）
 *   invites     [{ id, name, coachName }]（邀請了我、我還沒加入的教室）
 *   famInvites  [{ name, email }]（邀請我當家人、我還沒接受的）
 *   old         舊的「家人」教室（我在裡面的話），或 null
 *   pairs       Set：兩邊都寫好的家人
 *   people      [{ uid, name, email, days, rooms: [教室 id], family, via: 靠哪個教室看得到（家人是 null）, me? }]（自己排第一個）
 */
export async function loadPeople(session) {
  const me = session.uid, email = String(session.email || '').toLowerCase();
  const [a, b, c, own, seen, mineF, famIn] = await Promise.all([
    session.query('rooms', 'coach', '==', me),
    session.query('rooms', 'members', 'array-contains', me),
    email ? session.query('rooms', 'invited', 'array-contains', email) : [],
    session.getDoc(`users/${me}`),
    session.listDocs(`users/${me}/sees`),
    session.listDocs(`users/${me}/fam`),
    email ? session.query('faminv', 'to', '==', email) : [],
  ]);
  const all = new Map();
  for (const d of [...a, ...b, ...c]) {
    const x = d.data;
    all.set(d.id, { id: d.id, name: String(x.name || ''), coach: x.coach, coachName: String(x.coachName || ''), open: !!x.open, invited: Array.isArray(x.invited) ? x.invited : [], members: Array.isArray(x.members) ? x.members : [], mine: x.coach === me });
  }
  const old = [...all.values()].find(r => isOldFam(r) && (r.mine || r.members.includes(me))) || null;
  const rooms = [...all.values()].filter(r => !isOldFam(r) && (r.mine || r.members.includes(me))).sort((x, y) => (y.mine - x.mine) || zh(x.name, y.name));
  const invites = [...all.values()].filter(r => !isOldFam(r) && !r.mine && !r.members.includes(me) && r.invited.includes(email)).sort((x, y) => zh(x.name, y.name)).map(r => ({ id: r.id, name: r.name, coachName: r.coachName }));
  // 家人：我這一邊在、對方那一邊也在的（對方「把我當家人」的那一份我讀得到）
  const theirs = async x => { try { return !!(await session.getDoc(`users/${x}/fam/${me}`)); } catch (e) { if (e.code === 'permission-denied') return false; throw e; } };
  const pairs = new Set((await Promise.all(mineF.map(async d => (await theirs(d.id)) ? d.id : null))).filter(Boolean));
  const fams = new Set([...pairs, ...(old ? [old.coach, ...old.members].filter(x => x !== me) : [])]);
  const famInvites = famIn.filter(d => d.data.from !== me && !pairs.has(d.data.from)).map(d => ({ name: String(d.data.fromName || ''), email: String(d.data.fromEmail || '') })).sort((x, y) => zh(x.name, y.name));
  const want = new Map();
  for (const r of [old, ...rooms].filter(Boolean)) for (const x of roomSees(r, me)) if (!want.has(x)) want.set(x, r.id);
  const have = new Map(seen.map(d => [d.id, d.data.room]));
  const writes = [];
  for (const [x, rid] of want) if (have.get(x) !== rid) writes.push({ set: `users/${me}/sees/${x}`, data: { room: rid } });
  for (const x of have.keys()) if (!want.has(x)) writes.push({ delete: `users/${me}/sees/${x}` });
  if (writes.length) await session.commit(writes);
  const profile = async x => { try { const d = await session.getDoc(`users/${x}`); return d ? { uid: x, name: String(d.name || ''), email: String(d.email || ''), days: Array.isArray(d.days) ? d.days : [] } : null; } catch (e) { if (e.code === 'permission-denied') return null; throw e; } };
  const others = (await Promise.all([...new Set([...fams, ...want.keys()])].map(profile))).filter(Boolean).sort((x, y) => zh(x.name, y.name));
  const mine = { uid: me, name: String((own && own.name) || session.name || ''), email: String((own && own.email) || email), days: own && Array.isArray(own.days) ? own.days : [] };
  const roomsOf = x => rooms.filter(r => r.coach === x || r.members.includes(x)).map(r => r.id);
  const people = [{ ...mine, rooms: rooms.map(r => r.id), family: false, via: null, me: true },
    ...others.map(p => ({ ...p, rooms: roomsOf(p.uid), family: fams.has(p.uid), via: fams.has(p.uid) ? null : want.get(p.uid) }))];
  return { me: mine, rooms, invites, famInvites, old, pairs, people };
}

/** 照名字、email 或 uid 找一個看得到的人。沒寫或寫 me（或「我」）就是自己。先找完全一樣的，再找開頭一樣而且只有一個的 */
export function findPerson(ctx, text) {
  const t = String(text == null ? '' : text).trim(), low = t.toLowerCase();
  if (!t || low === 'me' || t === '我') return ctx.people[0];
  const keys = p => [p.name, p.email, p.uid].filter(Boolean);
  const exact = ctx.people.filter(p => keys(p).some(k => k === t || k.toLowerCase() === low));
  const hit = exact.length ? exact : ctx.people.filter(p => [p.name, p.email].filter(Boolean).some(k => k.toLowerCase().startsWith(low)));
  const label = p => p.me ? `${p.name}（我）` : p.name || p.email || p.uid;
  if (!hit.length) throw fail('not-found', `找不到「${t}」。你看得到的人：${ctx.people.map(label).join('、')}`);
  if (hit.length > 1) throw fail('ambiguous', `「${t}」不只一個人：${hit.map(p => `${p.name}（${p.email}）`).join('、')}。請寫完整的名字或 email。`);
  return hit[0];
}

/** 照名字或 id 找一個教室。onlyMine：只找我當教練的 */
export function findRoom(ctx, text, { onlyMine = false } = {}) {
  const t = String(text == null ? '' : text).trim();
  const pool = ctx.rooms.filter(r => !onlyMine || r.mine);
  const names = pool.map(r => r.name).join('、') || '（沒有）';
  if (!t) throw fail('invalid', `請用 --room 指定教室。${onlyMine ? '你當教練的教室' : '你的教室'}：${names}`);
  const exact = pool.filter(r => r.id === t || r.name === t);
  const hit = exact.length ? exact : pool.filter(r => r.name.startsWith(t));
  if (!hit.length) throw fail('not-found', `找不到教室「${t}」。${onlyMine ? '你當教練的教室' : '你的教室'}：${names}`);
  if (hit.length > 1) throw fail('ambiguous', `「${t}」不只一個教室：${hit.map(r => `${r.name}（${r.id}）`).join('、')}。請寫完整的名字或 id。`);
  return hit[0];
}

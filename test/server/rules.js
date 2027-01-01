/* 存取規則的檢查（新的伺服器版）：t/run_rules.js 是對 Firestore 模擬器跑的 178 項，這裡把同樣的 178 項對 server/ 的 /api/read、/api/commit 再跑一次，
   看每一種該過的過、該擋的擋。每一項的名字和內容都跟原本一樣（這個檔案是 srv/mk_rules2.js 從原本那個產生的），多一項 K1b。
   家人名單不再擋人（能不能登入只看 Google 登入）：不在名單上的 X 現在是一般使用者，B5、C7、C16、G10、G11 改成放行，最後多一段 L 檢查他能做和不能做的事。
   M 是家人（兩個人之間的關係）：邀請、邀請連結、接受、互相看得到、不會傳下去、移除、家人不能互相指派課表、同一個 email 不能重複邀請、從舊的「家人」教室搬過來。
   用法：node test/server/rules.js     環境變數：PORT_BASE（預設 9320）
   自己把伺服器開在 127.0.0.1:PORT_BASE（資料放在系統暫存資料夾），跑完關掉。有一項不對就以非 0 結束。 */
const fs = require('fs'), path = require('path'), os = require('os'), { pathToFileURL } = require('url');
const PORT = +(process.env.PORT_BASE || 9320), ROOT = path.resolve(__dirname, '..', '..');
const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-rules-'));
const BASE = 'http://127.0.0.1:' + PORT, DBFILE = path.join(TMP, 'rules.db');
const STAMP = { $serverTime: true };
let srv = null;

/* 一個人 = 一個登入狀態（cookie）。token() 原本是做一張 Firebase 的通行證，現在是用測試用的登入換 cookie */
async function token(uid, email, verified = true) {
  const r = await fetch(BASE + '/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub: uid, email, name: uid, verified }) });
  if (!r.ok) throw new Error('dev login failed ' + r.status);
  return r.headers.getSetCookie()[0].split(';')[0];
}
async function call(tok, url, body) {
  const r = await fetch(BASE + url, { method: 'POST', headers: { cookie: tok, 'content-type': 'application/json' }, body: JSON.stringify(body) });
  let j = null; try { j = await r.json(); } catch (e) { /* 不是 JSON */ }
  const code = j && j.error ? j.error.code : r.ok ? 'OK' : String(r.status);
  return { ok: r.ok && code === 'OK', denied: r.status === 403 && code === 'permission-denied', missing: false, st: code, body: j, msg: j && j.error && j.error.message };
}
const read = (t, op) => call(t, '/api/read', { ops: [op] });
const commit = (t, writes) => call(t, '/api/commit', { writes });
/* get：有這份文件才算 ok；沒有（但沒被擋）是 missing，跟原本 404 的意思一樣 */
const get = async (t, p) => { const r = await read(t, { get: p }); if (r.ok && r.body.results[0] === null) { r.ok = false; r.missing = true; r.st = 'NOT_FOUND'; } return r; };
const list = (t, p) => read(t, { list: p });
const set = (t, p, data) => commit(t, [{ set: p, data }]);                                             // setDoc：沒有就建立、有就整份換掉
const upd = (t, p, data) => commit(t, [{ update: p, data }]);                                          // updateDoc：只動這幾個欄位
const del = (t, p) => commit(t, [{ delete: p }]);
/* updateDoc(ref, { members: arrayUnion(..), invited: arrayRemove(..), _s: serverTimestamp() }) 在線上的樣子 */
const tf = (t, p, { union = {}, remove = {}, stamp = ['_s'], data = {} }) => commit(t, [{ update: p, data: { ...data,
  ...Object.fromEntries(Object.entries(union).map(([k, v]) => [k, { $arrayUnion: v }])),
  ...Object.fromEntries(Object.entries(remove).map(([k, v]) => [k, { $arrayRemove: v }])),
  ...Object.fromEntries(stamp.map(k => [k, STAMP])) } }]);
const OPS = { EQUAL: '==', ARRAY_CONTAINS: 'array-contains', GREATER_THAN: '>' };
const where = (t, parent, coll, field, op, value) => read(t, { list: (parent ? parent + '/' : '') + coll, where: [[field, OPS[op], value]] });
const ids = r => (r.body && r.body.results && Array.isArray(r.body.results[0]) ? r.body.results[0] : []).map(d => d.id).sort();

let pass = 0, fail = 0;
function check(name, cond, detail) {
  if (cond) { pass++; console.log('PASS', name); } else { fail++; console.log('FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 700)); }
}
const yes = (name, r) => check(name, r.ok, { st: r.st, msg: r.msg });
const no = (name, r) => check(name, r.denied, { st: r.st, msg: r.msg });

(async () => {
  for (const f of [DBFILE, DBFILE + '-wal', DBFILE + '-shm']) fs.rmSync(f, { force: true });
  const dev = await import(pathToFileURL(path.join(ROOT, 'server', 'dev.mjs')).href);
  srv = dev.serve({ port: PORT, db: DBFILE, env: { DEV_LOGIN: '1' } });
  await new Promise((ok, bad) => { srv.server.on('listening', ok); srv.server.on('error', bad); });
  const sql = srv.db.raw;

  // 人：O 是名單的 owner；C 是教練；S1、S2、S3 是學生（S2 的 Google 帳號 email 帶大寫）；X 不在家人名單（一般的 Google 帳號）；U 在名單但 email 沒驗證
  const O = await token('uO', 'o@example.com'), C = await token('uC', 'c@example.com'), S1 = await token('uS1', 's1@example.com'), S2 = await token('uS2', 'S2@Example.com'),
    S3 = await token('uS3', 's3@example.com'), X = await token('uX', 'x@example.com'), U = await token('uU', 'u@example.com', false);
  const EMAILS = ['o@example.com', 'c@example.com', 's1@example.com', 's2@example.com', 's3@example.com', 'u@example.com'];
  const room = (o = {}) => ({ name: '週六班', coach: 'uC', coachName: '王教練', open: false, invited: ['s1@example.com', 's2@example.com', 's3@example.com'], members: [], ...o });
  // 管理員：直接動資料庫（繞過規則），拿來準備情境和看結果
  const cur = async id => { const row = sql.prepare('SELECT data FROM docs WHERE path = ?').get('rooms/' + id); return row ? JSON.parse(row.data) : {}; };
  const forceDoc = async (path, o) => { const v = sql.prepare("UPDATE meta SET v = v + 1 WHERE k = 'clock' RETURNING v").get().v, i = path.lastIndexOf('/');
    sql.prepare('INSERT INTO docs (path, parent, id, data, v) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET data = excluded.data, v = excluded.v').run(path, path.slice(0, i), path.slice(i + 1), JSON.stringify(o), v); };
  const force = (id, o) => forceDoc('rooms/' + id, o);

  // ---------- A. 名單（原本的行為不變；名單本身不再給任何權限） ----------
  yes('A1 before any list exists, the first verified account creates family/main and becomes owner', await set(O, 'family/main', { owner: 'uO', emails: ['o@example.com'] }));
  yes('A2 the owner edits the list', await set(O, 'family/main', { owner: 'uO', emails: EMAILS }));
  no('A3 a member who is not the owner cannot edit the list', await set(C, 'family/main', { owner: 'uO', emails: [...EMAILS, 'x@example.com'] }));
  yes('A4 a member reads the list', await get(C, 'family/main'));
  no('A5 someone not on the list cannot read the list itself', await get(X, 'family/main'));
  no('A6 an account whose email is not verified cannot read it', await get(U, 'family/main'));

  // ---------- B. 開教室 ----------
  yes('B1 a member opens a classroom with themself as coach and no students', await set(C, 'rooms/r1', room()));
  yes('B2 the same coach opens a second classroom', await set(C, 'rooms/r2', room({ name: '週三班', open: true, invited: [] })));
  no('B3 cannot open a classroom with students already in it', await set(C, 'rooms/b3', room({ members: ['uS1'] })));
  no('B4 cannot open a classroom naming someone else as coach', await set(C, 'rooms/b4', room({ coach: 'uS1' })));
  yes('B5 someone not on the family list opens a classroom of their own (signing in with Google is enough)', await set(X, 'rooms/b5', room({ coach: 'uX', coachName: '路人', invited: [] })));
  no('B6 an unverified account cannot open a classroom', await set(U, 'rooms/b6', room({ coach: 'uU' })));
  no('B7 extra fields are refused', await set(C, 'rooms/b7', room({ secret: 1 })));
  no('B8 an empty name is refused', await set(C, 'rooms/b8', room({ name: '' })));
  no('B9 a name over 40 characters is refused', await set(C, 'rooms/b9', room({ name: '班'.repeat(41) })));
  no('B10 an invited email with capital letters is refused', await set(C, 'rooms/b10', room({ invited: ['S1@example.com'] })));
  no('B11 invited must be a list of strings', await set(C, 'rooms/b11', room({ invited: [5] })));
  no('B11b invited entries must look like emails', await set(C, 'rooms/b11b', room({ invited: ['not-an-email'] })));
  no('B11c an invited entry cannot smuggle two addresses', await set(C, 'rooms/b11c', room({ invited: ['a@example.com b@example.com'] })));
  no('B12 open must be true or false', await set(C, 'rooms/b12', room({ open: 'yes' })));
  no('B13 a missing field is refused', await set(C, 'rooms/b13', (({ coachName, ...r }) => r)(room())));
  no('B14 more than 60 invited emails is refused', await set(C, 'rooms/b14', room({ invited: Array.from({ length: 61 }, (_, i) => `p${i}@example.com`) })));
  no('B15 nobody else opens a classroom called "family"', await set(C, 'rooms/family', room({ name: '家人' })));
  no('B16 even the owner cannot open "family" with students already in it', await set(O, 'rooms/family', room({ name: '家人', coach: 'uO', members: ['uS1'] })));
  no('B17 not even the owner of the old list opens a new "family" classroom any more (the old one is only there to be turned into family)', await set(O, 'rooms/family', room({ name: '家人', coach: 'uO', coachName: '阿宏', open: true, invited: ['s1@example.com'] })));
  no('B18 a classroom id with odd characters is refused', await set(C, 'rooms/' + encodeURIComponent('a b!'), room()));
  yes('B19 a classroom stamped with the server time is accepted', await commit(C, [{ set: 'rooms/r3', data: { ...room({ invited: [] }), _s: STAMP } }]));
  no('B20 _s must be a time', await set(C, 'rooms/b20', room({ _s: 'now' })));

  // ---------- C. 看教室、列出教室 ----------
  yes('C1 the coach reads the classroom', await get(C, 'rooms/r1'));
  yes('C2 an invited person reads the classroom', await get(S1, 'rooms/r1'));
  yes('C3 an invited person whose account email has capitals reads it too', await get(S2, 'rooms/r1'));
  no('C4 a member with nothing to do with the classroom cannot read it', await get(O, 'rooms/r1'));
  no('C5 someone who is not in the classroom cannot read it', await get(X, 'rooms/r1'));
  let r = await get(C, 'rooms/nope');
  check('C6 a member asking for a classroom that does not exist gets "not found", not "refused"', r.missing && !r.denied, r.st);
  check('C7 someone not on the family list asking for a missing classroom is told it is not there', (await get(X, 'rooms/nope')).missing);
  r = await where(C, '', 'rooms', 'coach', 'EQUAL', 'uC');
  check('C8 query: where coach == me', r.ok && JSON.stringify(ids(r)) === '["r1","r2","r3"]', { st: r.st, msg: r.msg, ids: ids(r) });
  r = await where(S1, '', 'rooms', 'invited', 'ARRAY_CONTAINS', 's1@example.com');
  check('C9 query: where invited array-contains my email', r.ok && JSON.stringify(ids(r)) === '["r1"]', { st: r.st, msg: r.msg, ids: ids(r) });
  r = await where(S2, '', 'rooms', 'invited', 'ARRAY_CONTAINS', 's2@example.com');
  check('C10 the same query with the lower-cased email when the account email has capitals', r.ok && JSON.stringify(ids(r)) === '["r1"]', { st: r.st, msg: r.msg, ids: ids(r) });
  r = await where(S1, '', 'rooms', 'members', 'ARRAY_CONTAINS', 'uS1');
  check('C11 query: where members array-contains me (nothing yet)', r.ok && ids(r).length === 0, { st: r.st, msg: r.msg, ids: ids(r) });
  no('C12 listing every classroom without a condition is refused, even for a coach', await list(C, 'rooms'));
  no('C13 querying for someone else\'s classrooms (coach == other) is refused', await where(S1, '', 'rooms', 'coach', 'EQUAL', 'uC'));
  no('C14 querying with someone else\'s email is refused', await where(S1, '', 'rooms', 'invited', 'ARRAY_CONTAINS', 's2@example.com'));
  no('C15 querying with someone else\'s uid is refused', await where(S1, '', 'rooms', 'members', 'ARRAY_CONTAINS', 'uS2'));
  r = await where(X, '', 'rooms', 'coach', 'EQUAL', 'uX');
  check('C16 someone not on the family list runs their own query and gets only their own classroom', r.ok && JSON.stringify(ids(r)) === '["b5"]', ids(r));
  no('C17 the capitalised form of the email does not work in the query', await where(S2, '', 'rooms', 'invited', 'ARRAY_CONTAINS', 'S2@Example.com'));

  // ---------- D. 加入 ----------
  const inv = ['s1@example.com', 's2@example.com', 's3@example.com'];
  no('D1 joining while adding someone else is refused', await upd(S1, 'rooms/r1', { members: ['uS1', 'uS2'], invited: ['s2@example.com', 's3@example.com'] }));
  no('D2 joining while switching "students see each other" is refused', await upd(S1, 'rooms/r1', { members: ['uS1'], invited: ['s2@example.com', 's3@example.com'], open: true }));
  no('D3 joining while renaming is refused', await upd(S1, 'rooms/r1', { members: ['uS1'], invited: ['s2@example.com', 's3@example.com'], name: '我的班' }));
  no('D4 joining while leaving one\'s own invitation in place is refused', await upd(S1, 'rooms/r1', { members: ['uS1'] }));
  no('D5 joining while removing someone else\'s invitation is refused', await upd(S1, 'rooms/r1', { members: ['uS1'], invited: ['s3@example.com'] }));
  no('D6 joining while making oneself the coach is refused', await upd(S1, 'rooms/r1', { members: ['uS1'], invited: ['s2@example.com', 's3@example.com'], coach: 'uS1' }));
  no('D7 a member who was not invited cannot join', await tf(O, 'rooms/r1', { union: { members: ['uO'] }, remove: { invited: ['o@example.com'] } }));
  no('D8 someone who was not invited cannot join', await tf(X, 'rooms/r1', { union: { members: ['uX'] }, remove: { invited: ['x@example.com'] } }));
  no('D9 the coach cannot put a student in directly (whole list)', await upd(C, 'rooms/r1', { members: ['uS3'] }));
  no('D10 the coach cannot put a student in directly (arrayUnion)', await tf(C, 'rooms/r1', { union: { members: ['uS3'] } }));
  no('D11 the coach cannot move an invited person to members in one go', await upd(C, 'rooms/r1', { members: ['uS1'], invited: ['s2@example.com', 's3@example.com'] }));
  yes('D12 an invited person joins (arrayUnion + arrayRemove + server time, as updateDoc sends it)', await tf(S1, 'rooms/r1', { union: { members: ['uS1'] }, remove: { invited: ['s1@example.com'] } }));
  let d = await cur('r1');
  check('D13 after joining: in members, out of invited, nothing else changed', JSON.stringify(d.members) === '["uS1"]' && JSON.stringify(d.invited) === '["s2@example.com","s3@example.com"]' && d.name === '週六班' && d.open === false && d.coach === 'uC' && !!d._s, d);
  yes('D14 another invited person joins by writing both lists whole', await upd(S2, 'rooms/r1', { members: ['uS1', 'uS2'], invited: ['s3@example.com'] }));
  no('D15 someone already in cannot "join" again', await tf(S1, 'rooms/r1', { union: { members: ['uS1'] }, remove: { invited: ['s1@example.com'] } }));
  r = await where(S1, '', 'rooms', 'members', 'ARRAY_CONTAINS', 'uS1');
  check('D16 the joined student now finds the classroom with the members query', r.ok && JSON.stringify(ids(r)) === '["r1"]', { st: r.st, ids: ids(r) });
  await set(O, 'family/main', { owner: 'uO', emails: EMAILS });
  await force('ru', room({ invited: ['u@example.com'] }));
  no('D17 an unverified account cannot join even when invited', await tf(U, 'rooms/ru', { union: { members: ['uU'] }, remove: { invited: ['u@example.com'] } }));
  await force('rfull', room({ invited: ['s1@example.com'], members: Array.from({ length: 60 }, (_, i) => 'm' + i) }));
  no('D18 a full classroom (60 students) takes no more', await tf(S1, 'rooms/rfull', { union: { members: ['uS1'] }, remove: { invited: ['s1@example.com'] } }));

  // ---------- E. 教練改教室、學生不能改 ----------
  yes('E1 the coach renames, switches "students see each other" and changes the invitations', await upd(C, 'rooms/r1', { name: '週六早班', open: true, invited: ['s3@example.com', 'o@example.com'], coachName: '王老師' }));
  yes('E2 the coach switches it back off', await tf(C, 'rooms/r1', { data: { open: false, invited: ['s3@example.com'] } }));
  no('E3 the coach cannot hand the classroom to someone else', await upd(C, 'rooms/r1', { coach: 'uS1' }));
  no('E4 a student cannot rename the classroom', await upd(S1, 'rooms/r1', { name: '我的班' }));
  no('E5 a student cannot switch "students see each other"', await upd(S1, 'rooms/r1', { open: true }));
  no('E6 a student cannot invite people', await upd(S1, 'rooms/r1', { invited: ['s3@example.com', 'o@example.com'] }));
  no('E7 a student cannot remove another student', await upd(S1, 'rooms/r1', { members: ['uS1'] }));
  no('E8 an unrelated member cannot change the classroom', await upd(O, 'rooms/r1', { name: 'x' }));
  no('E9 the coach cannot add fields', await upd(C, 'rooms/r1', { note: 'hi' }));
  no('E10 a student cannot delete the classroom', await del(S1, 'rooms/r1'));

  // ---------- F. 不加入、退出 ----------
  no('F1 declining while touching members is refused', await upd(S3, 'rooms/r1', { invited: [], members: ['uS1'] }));
  no('F2 declining while inviting someone else is refused', await upd(S3, 'rooms/r1', { invited: ['x@example.com'] }));
  yes('F3 an invited person declines (arrayRemove)', await tf(S3, 'rooms/r1', { remove: { invited: ['s3@example.com'] } }));
  no('F4 after declining they cannot read the classroom any more', await get(S3, 'rooms/r1'));
  no('F5 and cannot decline again', await tf(S3, 'rooms/r1', { remove: { invited: ['s3@example.com'] } }));
  no('F6 leaving while removing another student is refused', await upd(S2, 'rooms/r1', { members: [] }));
  no('F7 leaving while changing something else is refused', await upd(S2, 'rooms/r1', { members: ['uS1'], open: true }));
  no('F8 someone who is not in the classroom cannot "leave"', await tf(O, 'rooms/r1', { remove: { members: ['uO'] } }));
  yes('F9 a student leaves (arrayRemove)', await tf(S2, 'rooms/r1', { remove: { members: ['uS2'] } }));
  d = await cur('r1');
  check('F10 after leaving: only that student is gone', JSON.stringify(d.members) === '["uS1"]' && d.name === '週六早班', d);
  no('F11 after leaving they cannot read the classroom', await get(S2, 'rooms/r1'));
  yes('F12 the coach invites them again', await upd(C, 'rooms/r1', { invited: ['s2@example.com', 's3@example.com'] }));
  yes('F13 and they join again', await tf(S2, 'rooms/r1', { union: { members: ['uS2'] }, remove: { invited: ['s2@example.com'] } }));
  // 這時 r1：教練 C；學生 S1、S2；S3 被邀請、還沒加入；open = false

  // ---------- G. 自己的資料 ----------
  const prof = n => ({ name: n, email: n + '@example.com', days: ['2026-12-06'] });
  yes('G1 a member writes their own profile', await set(S1, 'users/uS1', prof('s1')));
  for (const [t, u, n] of [[S2, 'uS2', 's2'], [C, 'uC', 'c'], [O, 'uO', 'o'], [S3, 'uS3', 's3']]) await set(t, 'users/' + u, prof(n));
  r = await Promise.all(['exercises', 'plans', 'logs', 'activities', 'kv', 'gone', 'sees'].map(c => set(S1, `users/uS1/${c}/a1`, { id: 'a1', d: '{}', _u: 1 })));
  check('G2 and their own records, other activities, plans, exercises, schedule, delete marks and pointers', r.every(x => x.ok), r.map(x => x.st));
  for (const [t, u] of [[S2, 'uS2'], [C, 'uC'], [O, 'uO']]) await set(t, `users/${u}/logs/a1`, { id: 'a1', d: '{}', _u: 1 });
  for (const [t, u] of [[S2, 'uS2'], [C, 'uC'], [O, 'uO']]) await set(t, `users/${u}/activities/a1`, { id: 'a1', d: '{}', _u: 1 });
  yes('G3 they read their own profile', await get(S1, 'users/uS1'));
  yes('G4 and list their own records', await list(S1, 'users/uS1/logs'));
  yes('G5 a query on their own records (as sync does)', await where(S1, 'users/uS1', 'logs', '_u', 'GREATER_THAN', 0));
  r = [await list(S1, 'users/uS1/activities'), await where(S1, 'users/uS1', 'activities', '_u', 'GREATER_THAN', 0), await get(S1, 'users/uS1/activities/a1'), await set(S1, 'users/uS1/gone/activities_a9', { st: 'activities', id: 'a9', _u: 3 }), await del(S1, 'users/uS1/gone/activities_a9')];
  check('G5b (other activities) they list, query and read their own, and write and clear a delete mark for one', r.every(x => x.ok), r.map(x => x.st));
  no('G6 nobody writes another person\'s profile', await set(C, 'users/uS1', prof('hacked')));
  no('G7 nor another person\'s records, even their own student\'s', await set(C, 'users/uS1/logs/x', { id: 'x', d: '{}', _u: 1 }));
  no('G7b nor another person\'s other activities', await set(C, 'users/uS1/activities/x', { id: 'x', d: '{}', _u: 1 }));
  no('G7c nor delete one', await del(C, 'users/uS1/activities/a1'));
  no('G8 other sub-collections are closed, even one\'s own', await set(S1, 'users/uS1/secret/x', { a: 1 }));
  no('G9 deeper paths are closed', await set(S1, 'users/uS1/logs/a1/deep/x', { a: 1 }));
  yes('G10 someone not on the family list writes their own profile', await set(X, 'users/uX', prof('x')));
  yes('G11 and reads it', await get(X, 'users/uX'));
  no('G12 an unverified account cannot write its own profile', await set(U, 'users/uU', prof('u')));
  no('G13 listing all profiles is refused', await list(O, 'users'));
  no('G14 other top-level collections are closed', await set(O, 'misc/x', { a: 1 }));

  // ---------- H. 誰看得到誰 ----------
  no('H1 without a pointer the coach cannot read a student\'s profile', await get(C, 'users/uS1'));
  no('H2 nor their records', await list(C, 'users/uS1/logs'));
  no('H2b nor their other activities', await list(C, 'users/uS1/activities'));
  yes('H3 the coach writes the pointer "I see S1 through r1"', await set(C, 'users/uC/sees/uS1', { room: 'r1' }));
  yes('H4 now the coach reads the student\'s profile', await get(C, 'users/uS1'));
  r = await Promise.all(['exercises', 'plans', 'logs', 'activities', 'kv', 'gone'].map(c => list(C, `users/uS1/${c}`)));
  check('H5 and lists their records, other activities, plans, exercises, schedule and delete marks', r.every(x => x.ok), r.map(x => x.st));
  yes('H6 and runs the sync-style query on their records', await where(C, 'users/uS1', 'logs', '_u', 'GREATER_THAN', 0));
  yes('H7 and reads one record', await get(C, 'users/uS1/logs/a1'));
  r = [await where(C, 'users/uS1', 'activities', '_u', 'GREATER_THAN', 0), await get(C, 'users/uS1/activities/a1')];
  check('H7b and queries and reads the student\'s other activities', r.every(x => x.ok), r.map(x => x.st));
  no('H7c but still cannot write one for the student', await set(C, 'users/uS1/activities/y', { id: 'y', d: '{}', _u: 1 }));
  no('H8 the pointer for S1 gives nothing on S2', await get(C, 'users/uS2'));
  await set(S1, 'users/uS1/sees/uS2', { room: 'r1' }); await set(S1, 'users/uS1/sees/uC', { room: 'r1' });
  no('H9 switch off: a student cannot read a classmate\'s profile', await get(S1, 'users/uS2'));
  no('H10 nor their records', await list(S1, 'users/uS2/logs'));
  no('H10b nor their other activities', await list(S1, 'users/uS2/activities'));
  no('H11 nor the coach\'s', await get(S1, 'users/uC'));
  yes('H12 (the coach switches "students see each other" on)', await upd(C, 'rooms/r1', { open: true }));
  yes('H13 switch on: a student reads a classmate\'s profile', await get(S1, 'users/uS2'));
  yes('H14 and their records', await list(S1, 'users/uS2/logs'));
  yes('H14b and their other activities', await list(S1, 'users/uS2/activities'));
  yes('H15 and the coach\'s profile', await get(S1, 'users/uC'));
  no('H15b seeing a classmate\'s other activities never means writing them', await set(S1, 'users/uS2/activities/x', { id: 'x', d: '{}', _u: 1 }));
  no('H16 seeing someone never means writing to them', await set(S1, 'users/uS2/logs/x', { id: 'x', d: '{}', _u: 1 }));
  await set(S3, 'users/uS3/sees/uS1', { room: 'r1' });
  no('H17 invited but not joined: a pointer gives nothing', await get(S3, 'users/uS1'));
  await set(O, 'users/uO/sees/uS1', { room: 'r1' });
  no('H18 forged pointer to a classroom one is not in gives nothing', await get(O, 'users/uS1'));
  no('H19 nor on the records', await list(O, 'users/uS1/logs'));
  no('H19b nor on the other activities', await list(O, 'users/uS1/activities'));
  await set(C, 'users/uC/sees/uO', { room: 'r1' });
  no('H20 pointer to one\'s own classroom for someone who is not in it gives nothing', await get(C, 'users/uO'));
  await set(O, 'users/uO/sees/uS2', { room: 'nope' });
  no('H21 pointer to a classroom that does not exist gives nothing', await get(O, 'users/uS2'));
  await set(O, 'users/uO/sees/uS2', { note: 'no room' });
  no('H22 pointer without a classroom gives nothing', await get(O, 'users/uS2'));
  await set(O, 'users/uO/sees/uS2', { room: 7 });
  no('H23 pointer with a number for the classroom gives nothing', await get(O, 'users/uS2'));
  await set(O, 'users/uO/sees/uS2', { room: 'r1/x/y' });
  no('H24 pointer with a path for the classroom gives nothing', await get(O, 'users/uS2'));
  await set(O, 'users/uO/sees/uC', { room: 'family' });
  no('H25 being coach of another classroom gives nothing on people outside it', await get(O, 'users/uC'));
  yes('H26 (the coach switches it off again)', await upd(C, 'rooms/r1', { open: false }));
  no('H27 switched off: classmates lose sight of each other at once', await get(S1, 'users/uS2'));
  yes('H28 the coach still sees the student', await get(C, 'users/uS1'));
  yes('H29 (the coach removes S1 from the classroom)', await upd(C, 'rooms/r1', { members: ['uS2'] }));
  no('H30 removed: the coach loses sight of that student at once, pointer or not', await get(C, 'users/uS1'));
  no('H31 and of their records', await list(C, 'users/uS1/logs'));
  no('H31b and of their other activities', await list(C, 'users/uS1/activities'));
  await set(C, 'users/uC/sees/uS2', { room: 'r1' });
  yes('H32 the coach still sees the student who stayed', await get(C, 'users/uS2'));
  yes('H33 (the owner takes the coach off the list)', await set(O, 'family/main', { owner: 'uO', emails: EMAILS.filter(e => e !== 'c@example.com') }));
  yes('H34 off the family list changes nothing (only Google sign-in decides who gets in): the coach still sees the student', await get(C, 'users/uS2'));
  yes('H35 and their own classroom', await get(C, 'rooms/r1'));
  yes('H36 and their own profile', await get(C, 'users/uC'));
  await set(O, 'family/main', { owner: 'uO', emails: EMAILS });
  yes('H37 back on the list: still the same', await get(C, 'users/uS2'));
  yes('H38 (the student leaves)', await tf(S2, 'rooms/r1', { remove: { members: ['uS2'] } }));
  no('H39 left: the coach loses sight of them at once', await get(C, 'users/uS2'));
  await force('r1', room({ name: '週六早班', invited: ['s3@example.com'], members: ['uS1', 'uS2'], open: true }));
  // 這時 r1：教練 C；學生 S1、S2；S3 被邀請；open = true

  // ---------- I. 指派的課表（inbox） ----------
  const box = (o = {}) => ({ from: 'uC', fromName: '王教練', room: 'r1', d: '{"schema":"workout-plan/v1"}', _u: 1765000000000, ...o });
  yes('I1 the coach puts a plan in a joined student\'s inbox', await set(C, 'users/uS2/inbox/a', box()));
  yes('I2 with the server time on it too', await commit(C, [{ set: 'users/uS2/inbox/b', data: { ...box(), _s: STAMP } }]));
  no('I3 not for someone invited who has not joined', await set(C, 'users/uS3/inbox/a', box()));
  no('I4 not through a classroom the student is not in', await set(C, 'users/uS2/inbox/c', box({ room: 'r2' })));
  no('I5 not through a classroom that does not exist', await set(C, 'users/uS2/inbox/c', box({ room: 'nope' })));
  no('I6 a classmate cannot put a plan in', await set(S1, 'users/uS2/inbox/c', box({ from: 'uS1' })));
  no('I7 a classmate cannot put one in under the coach\'s name', await set(S1, 'users/uS2/inbox/c', box()));
  no('I8 an unrelated member cannot', await set(O, 'users/uS2/inbox/c', box({ from: 'uO' })));
  no('I9 the coach of another classroom cannot borrow this one', await set(O, 'users/uS2/inbox/c', box({ from: 'uO', room: 'r1' })));
  no('I10 someone who is not the coach cannot', await set(X, 'users/uS2/inbox/c', box({ from: 'uX' })));
  no('I11 a student cannot fill their own inbox', await set(S2, 'users/uS2/inbox/c', box({ from: 'uS2' })));
  no('I12 extra fields are refused', await set(C, 'users/uS2/inbox/c', box({ extra: 1 })));
  no('I13 a missing field is refused', await set(C, 'users/uS2/inbox/c', (({ _u, ...b }) => b)(box())));
  no('I14 a plan over 300,000 characters is refused', await set(C, 'users/uS2/inbox/c', box({ d: 'x'.repeat(300001) })));
  yes('I15 one of exactly 300,000 characters is accepted', await set(C, 'users/uS2/inbox/big', box({ d: 'x'.repeat(300000) })));
  no('I16 the coach cannot change one already sent', await set(C, 'users/uS2/inbox/a', box({ d: '{}' })));
  no('I17 nor can the student', await upd(S2, 'users/uS2/inbox/a', { d: '{}' }));
  yes('I18 the student reads it', await get(S2, 'users/uS2/inbox/a'));
  r = await list(S2, 'users/uS2/inbox');
  check('I19 the student lists their inbox', r.ok && JSON.stringify(ids(r)) === '["a","b","big"]', { st: r.st, ids: ids(r) });
  yes('I20 the coach reads what they sent', await get(C, 'users/uS2/inbox/a'));
  r = await where(C, 'users/uS2', 'inbox', 'from', 'EQUAL', 'uC');
  check('I21 the coach finds what they sent with where from == me', r.ok && ids(r).length === 3, { st: r.st, msg: r.msg, ids: ids(r) });
  no('I22 the coach cannot list a student\'s whole inbox', await list(C, 'users/uS2/inbox'));
  await set(S1, 'users/uS1/sees/uS2', { room: 'r1' });
  yes('I23 (a classmate who can see the student reads their profile)', await get(S1, 'users/uS2'));
  no('I24 but cannot read a plan in their inbox', await get(S1, 'users/uS2/inbox/a'));
  no('I25 nor list the inbox', await list(S1, 'users/uS2/inbox'));
  no('I26 nor query it', await where(S1, 'users/uS2', 'inbox', 'from', 'EQUAL', 'uC'));
  no('I27 nor delete from it', await del(S1, 'users/uS2/inbox/a'));
  yes('I28 the student deletes one after taking it', await del(S2, 'users/uS2/inbox/a'));
  yes('I29 the coach takes back one they sent', await del(C, 'users/uS2/inbox/b'));
  await set(O, 'family/main', { owner: 'uO', emails: EMAILS.filter(e => e !== 'c@example.com') });
  yes('I30 a coach taken off the family list still sends to their own students', await set(C, 'users/uS2/inbox/c', box()));
  await del(C, 'users/uS2/inbox/c');
  await set(O, 'family/main', { owner: 'uO', emails: EMAILS });

  // ---------- W. 教練正在即時看（users/{學生}/watch/{教練}，D48） ----------
  const watch = (o = {}) => ({ room: 'r1', name: '王教練', _s: STAMP, ...o });
  yes('W1 the coach marks that they are watching a joined student', await set(C, 'users/uS2/watch/uC', watch()));
  no('W2 not without the server time', await set(C, 'users/uS2/watch/uC', watch({ _s: 1 })));
  no('W3 not under another person\'s id', await set(C, 'users/uS2/watch/uO', watch()));
  no('W4 not for someone invited who has not joined', await set(C, 'users/uS3/watch/uC', watch()));
  no('W5 not through a classroom that is not theirs', await set(S1, 'users/uS2/watch/uS1', watch({ name: 'x' })));
  no('W6 extra fields are refused', await set(C, 'users/uS2/watch/uC', watch({ extra: 1 })));
  no('W7 the student cannot write one', await set(S2, 'users/uS2/watch/uC', watch()));
  yes('W8 the student reads it', await get(S2, 'users/uS2/watch/uC'));
  r = await list(S2, 'users/uS2/watch');
  check('W9 the student lists who is watching', r.ok && JSON.stringify(ids(r)) === '["uC"]', { st: r.st, ids: ids(r) });
  yes('W10 the coach reads their own', await get(C, 'users/uS2/watch/uC'));
  no('W11 a classmate cannot read it', await get(S1, 'users/uS2/watch/uC'));
  no('W12 nor list it', await list(S1, 'users/uS2/watch'));
  no('W13 nor can the coach list the whole collection', await list(C, 'users/uS2/watch'));
  yes('W14 the coach removes it when they stop watching', await del(C, 'users/uS2/watch/uC'));
  await set(C, 'users/uS2/watch/uC', watch());
  yes('W15 the student can remove it too', await del(S2, 'users/uS2/watch/uC'));

  // ---------- K. 一次寫很多筆（規則裡查別的文件有次數上限，確認平常的批次不會撞到） ----------
  const many = (tok, docs) => commit(tok, docs.map(([p, data]) => ({ set: p, data })));
  // 原本是「400 筆一次送」。新的伺服器一次最多 60 筆（免費方案每個請求的資料庫查詢次數有限），網頁本來就是 40 筆送一次，所以改成照網頁的送法：400 筆分 10 次
  r = []; for (let n = 0; n < 400; n += 40) r.push(await many(S1, Array.from({ length: 40 }, (_, i) => [`users/uS1/logs/k${n + i}`, { id: 'k' + (n + i), d: '{}', _u: 2 }])));
  check('K1 400 of one\'s own records, sent 40 at a time as the page does', r.every(x => x.ok) && (await list(S1, 'users/uS1/logs')).body.results[0].length === 401, r.map(x => x.st));
  r = await many(S1, Array.from({ length: 61 }, (_, i) => [`users/uS1/logs/over${i}`, { id: 'over' + i, d: '{}', _u: 2 }]));
  check('K1b (new) more than 60 writes in one request is refused as a bad request, and nothing is written', r.st === 'invalid-argument' && (await list(S1, 'users/uS1/logs')).body.results[0].length === 401, r.st);
  yes('K2 60 pointers in one batch', await many(C, Array.from({ length: 60 }, (_, i) => [`users/uC/sees/p${i}`, { room: 'r1' }])));
  await force('rbig', room({ invited: [], members: Array.from({ length: 30 }, (_, i) => 'st' + i) }));
  r = []; for (const n of [1, 2, 4, 5, 6, 10, 30]) r.push([n, (await many(C, Array.from({ length: n }, (_, i) => [`users/st${i}/inbox/k${n}`, box({ room: 'rbig' })]))).st]);
  console.log('INFO plans sent to N students in ONE batch →', JSON.stringify(r));
  check('K3 a plan sent to one student per request always works; how many fit in one batch is printed above', r[0][1] === 'OK', r);
  r = await Promise.all(Array.from({ length: 30 }, (_, i) => set(C, `users/st${i}/inbox/solo`, box({ room: 'rbig' }))));
  check('K4 30 students, one request each, all accepted', r.every(x => x.ok), r.map(x => x.st));
  await force('rA', room({ invited: [], members: ['uS1'] })); await force('rB', room({ invited: [], members: ['uS2'] }));
  r = []; for (const n of [2, 3, 4, 5]) r.push([n, (await many(C, Array.from({ length: n }, (_, i) => [`users/${i % 2 ? 'uS2' : 'uS1'}/inbox/m${n}_${i}`, box({ room: i % 2 ? 'rB' : 'rA' })]))).st]);
  console.log('INFO plans through 2 different classrooms in ONE batch →', JSON.stringify(r));

  // ---------- J. 刪教室 ----------
  no('J1 an unrelated member cannot delete a classroom', await del(O, 'rooms/r2'));
  yes('J2 the coach deletes their classroom', await del(C, 'rooms/r2'));
  yes('J3 (the coach deletes r1)', await del(C, 'rooms/r1'));
  no('J4 with the classroom gone, the coach no longer sees its students', await get(C, 'users/uS2'));
  no('J5 and can no longer send plans through it', await set(C, 'users/uS2/inbox/c', box()));

  // ---------- L. 不在家人名單上的一般 Google 帳號（家人名單不再擋人） ----------
  yes('L1 a non-listed account writes its own records', await set(X, 'users/uX/logs/x1', { id: 'x1', d: '{}', _u: 1 }));
  r = await list(X, 'users/uX/logs');
  check('L2 and lists them back', r.ok && JSON.stringify(ids(r)) === '["x1"]', ids(r));
  no('L3 but cannot read another person\'s records', await get(X, 'users/uS1/logs/a1'));
  no('L4 nor list them', await list(X, 'users/uS1/logs'));
  no('L5 nor read their profile', await get(X, 'users/uS1'));
  no('L6 nor write into them', await set(X, 'users/uS1/logs/evil', { id: 'evil', d: '{}', _u: 1 }));
  no('L7 nor list someone else\'s inbox', await list(X, 'users/uS2/inbox'));
  no('L8 nor list classrooms it is not in (asking for another coach\'s)', await where(X, '', 'rooms', 'coach', 'EQUAL', 'uC'));
  no('L9 nor change the family list', await set(X, 'family/main', { owner: 'uX', emails: ['x@example.com'] }));
  await force('rx', room({ name: '週日班', invited: ['x@example.com'], members: [] }));
  yes('L10 invited to a classroom, it joins like anyone else', await tf(X, 'rooms/rx', { union: { members: ['uX'] }, remove: { invited: ['x@example.com'] } }));
  yes('L11 and then reads that classroom', await get(X, 'rooms/rx'));
  yes('L12 the coach can then see it (through a pointer to that classroom)', await set(C, 'users/uC/sees/uX', { room: 'rx' }));
  yes('L13 and read its records', await get(C, 'users/uX/logs/x1'));
  no('L14 an unverified account still cannot write its own records', await set(U, 'users/uU/logs/u1', { id: 'u1', d: '{}', _u: 1 }));
  no('L15 nor list classrooms', await where(U, '', 'rooms', 'coach', 'EQUAL', 'uU'));

  // ---------- M. 家人：兩個人之間的關係（users/{A}/fam/{B} 和 users/{B}/fam/{A} 兩邊都在才互相看得到） ----------
  const F1 = await token('uF1', 'f1@example.com'), F2 = await token('uF2', 'f2@example.com'), F3 = await token('uF3', 'f3@example.com'), F4 = await token('uF4', 'f4@example.com');
  for (const [t, u] of [[F1, 'uF1'], [F2, 'uF2'], [F3, 'uF3']]) { await set(t, `users/${u}`, { name: u, days: [] }); await set(t, `users/${u}/logs/l1`, { id: 'l1', d: '{}', _u: 1 }); }
  const putDoc = (p, o) => { const v = sql.prepare("UPDATE meta SET v = v + 1 WHERE k = 'clock' RETURNING v").get().v;
    sql.prepare('INSERT INTO docs (path, parent, id, data, v) VALUES (?, ?, ?, ?, ?) ON CONFLICT (path) DO UPDATE SET data = excluded.data, v = excluded.v').run(p, p.slice(0, p.lastIndexOf('/')), p.slice(p.lastIndexOf('/') + 1), JSON.stringify(o), v); };
  const sees = async (t, u) => (await get(t, `users/${u}`)).ok && (await list(t, `users/${u}/logs`)).ok;
  const blind = async (t, u) => (await get(t, `users/${u}`)).denied && (await list(t, `users/${u}/logs`)).denied && (await get(t, `users/${u}/logs/l1`)).denied;
  const finv = (o = {}) => ({ from: 'uF1', fromName: '小安', fromEmail: 'f1@example.com', to: 'f2@example.com', _s: STAMP, ...o });
  const accept = (t, me, from, id) => commit(t, [{ delete: `faminv/${id}` }, { set: `users/${me}/fam/${from}`, data: { inv: id, _s: STAMP } }, { set: `users/${from}/fam/${me}`, data: { inv: id, _s: STAMP } }]);
  // 用 email 邀請
  yes('M1 someone invites another person by email', await set(F1, 'faminv/e1', finv()));
  r = await Promise.all([set(F1, 'faminv/m2a', finv({ from: 'uF2' })), set(F1, 'faminv/m2b', finv({ fromEmail: 'x@example.com' })), set(F1, 'faminv/m2c', finv({ to: 'F2@example.com' })),
    set(F1, 'faminv/m2d', finv({ exp: Date.now() + 1000 })), set(F1, 'faminv/m2e', (({ to, ...x }) => x)(finv())), set(F1, 'faminv/m2f', finv({ to: 'f1@example.com' })), set(F1, 'faminv/m2g', finv({ extra: 1 })),
    set(F1, 'faminv/m2h', finv({ to: 'a@example.com,b@example.com' })), set(F1, 'faminv/m2i', finv({ fromName: '名'.repeat(61) }))]);
  check('M2 an invite in someone else\'s name, with another email, a capital letter, both kinds at once, neither, to oneself, extra fields, two addresses or a long name is refused', r.every(x => x.denied), r.map(x => x.st));
  r = await where(F2, '', 'faminv', 'to', 'EQUAL', 'f2@example.com');
  check('M3 the invited person finds it with where to == my email', r.ok && JSON.stringify(ids(r)) === '["e1"]', { st: r.st, ids: ids(r) });
  yes('M3b and reads it', await get(F2, 'faminv/e1'));
  r = await Promise.all([get(X, 'faminv/e1'), where(X, '', 'faminv', 'to', 'EQUAL', 'f2@example.com'), list(X, 'faminv'), del(X, 'faminv/e1'), upd(F1, 'faminv/e1', { fromName: '別人' })]);
  check('M4 an outsider cannot read, list or delete an email invite meant for someone else, and nobody can change one', r.every(x => x.denied), r.map(x => x.st));
  check('M5 a pending invite gives nothing either way', await blind(F1, 'uF2') && await blind(F2, 'uF1'));
  no('M6 the inviter cannot write their own side before it is accepted', await set(F1, 'users/uF1/fam/uF2', { inv: 'e1' }));
  no('M7 accepting without using up the invite in the same request is refused', await commit(F2, [{ set: 'users/uF2/fam/uF1', data: { inv: 'e1' } }, { set: 'users/uF1/fam/uF2', data: { inv: 'e1' } }]));
  no('M8 someone else cannot accept an invite sent to another email', await accept(X, 'uX', 'uF1', 'e1'));
  yes('M9 the invited person accepts: uses up the invite and writes both sides in one request', await accept(F2, 'uF2', 'uF1', 'e1'));
  check('M10 now both see each other\'s profile and records', await sees(F1, 'uF2') && await sees(F2, 'uF1'));
  r = await get(F2, 'faminv/e1');
  check('M11 the invite is gone', r.missing, r.st);
  // 邀請連結（不用 email，7 天內，用一次）
  const L1 = 'link' + 'A'.repeat(20), L2 = 'link' + 'B'.repeat(20), L3 = 'link' + 'C'.repeat(20);
  const link = (o = {}) => ({ from: 'uF2', fromName: '小美', fromEmail: 'f2@example.com', exp: Date.now() + 7 * 86400000 - 1000, _s: STAMP, ...o });
  yes('M12 someone makes an invite link (valid 7 days)', await set(F2, `faminv/${L1}`, link()));
  r = await Promise.all([set(F2, `faminv/${L2}`, link({ exp: Date.now() + 8 * 86400000 })), set(F2, `faminv/${L2}`, link({ exp: Date.now() - 1000 })), set(F2, 'faminv/short', link()), set(F2, `faminv/${L2}`, link({ exp: 'soon' }))]);
  check('M13 a link valid for more than 7 days, already expired, with a short guessable id, or without a time is refused', r.every(x => x.denied), r.map(x => x.st));
  yes('M14 whoever has the link reads it (no email needed)', await get(F3, `faminv/${L1}`));
  yes('M15 they accept it', await accept(F3, 'uF3', 'uF2', L1));
  check('M16 the two see each other', await sees(F2, 'uF3') && await sees(F3, 'uF2'));
  no('M17 a link works only once', await accept(X, 'uX', 'uF2', L1));
  check('M18 not passed on: family of my family is not my family', await blind(F1, 'uF3') && await blind(F3, 'uF1'));
  putDoc(`faminv/${L3}`, { from: 'uF1', fromName: '小安', fromEmail: 'f1@example.com', exp: Date.now() - 1000 });
  no('M19 an expired link cannot be used', await accept(F4, 'uF4', 'uF1', L3));
  check('M19b and gives nothing', await blind(F4, 'uF1') && await blind(F1, 'uF4'));
  // 讀家人那幾邊
  yes('M20 the other person reads the side about them', await get(F3, 'users/uF2/fam/uF3'));
  yes('M20b and lists their own sides', await list(F3, 'users/uF3/fam'));
  r = await Promise.all([get(F1, 'users/uF2/fam/uF3'), list(F3, 'users/uF2/fam'), list(F2, 'users/uF3/fam')]);
  check('M21 nobody else reads someone\'s family sides, and nobody lists another person\'s family (not even their family)', r.every(x => x.denied), r.map(x => x.st));
  // 另一邊造不出來
  r = await Promise.all([set(X, 'users/uF1/fam/uX', {}), set(X, 'users/uX/fam/uF1', {}), set(X, 'users/uX/fam/uF1', { inv: 'e1' }), set(F1, 'users/uF1/fam/uF1', {}), set(F1, 'users/uF3/fam/uF1', {}),
    commit(X, [{ set: `faminv/${'x'.repeat(24)}`, data: link({ from: 'uX', fromEmail: 'x@example.com' }) }])]);
  check('M22 an outsider cannot write either side, nor oneself as family, nor someone else\'s side', r.slice(0, 5).every(x => x.denied) && r[5].ok, r.map(x => x.st));
  no('M23 nor use their own link to write the other person\'s side', await commit(X, [{ delete: `faminv/${'x'.repeat(24)}` }, { set: 'users/uF1/fam/uX', data: { inv: 'x'.repeat(24) } }, { set: 'users/uX/fam/uF1', data: { inv: 'x'.repeat(24) } }]));
  putDoc('users/uX/fam/uF1', {});
  check('M24 one side alone gives nothing (put there directly)', await blind(X, 'uF1') && await blind(F1, 'uX'));
  // 家人看得到哪些（社群頁）：自己的簡介 famHide 關掉的筆記、活動，只靠家人看得到的人拿到空的；紀錄照樣看得到；也透過教室看得到的照教室
  const delDoc = p => sql.prepare('DELETE FROM docs WHERE path = ?').run(p);
  const rec = (id, o = {}) => ({ id, d: JSON.stringify({ id, ...o }), _u: 1 });
  putDoc('users/uF3/notes/n1', rec('n1', { exerciseId: 'squat', date: '2026-12-01', at: '2026-12-01T10:00:00Z', text: '膝蓋有點緊' }));
  putDoc('users/uF3/activities/a1', rec('a1', { date: '2026-12-01', sport: 'run' }));
  putDoc('users/uF3/logs/l1', rec('l1', { date: '2026-12-01', items: [] }));
  const peek = async () => { const q = await read(F2, { list: 'users/uF3/notes' }), w = await read(F2, { list: 'users/uF3/activities' }), g = await read(F2, { get: 'users/uF3/notes/n1' }), l = await read(F2, { list: 'users/uF3/logs' });
    return [q, w, g, l].map(x => (x.ok ? (Array.isArray(x.body.results[0]) ? x.body.results[0].length : x.body.results[0] === null ? 'null' : 'doc') : x.st)).join(); };
  check('M24b family reads notes and activities by default', (r = await peek()) === '1,1,doc,1', r);
  yes('M24c someone turns notes off for family in their own profile', await set(F3, 'users/uF3', { name: 'uF3', famHide: ['notes'] }));
  check('M24d family then gets no notes (empty, not an error) but still activities and records', (r = await peek()) === '0,1,null,1', r);
  yes('M24e activities off too', await set(F3, 'users/uF3', { name: 'uF3', famHide: ['notes', 'activities'] }));
  check('M24f family gets neither, records still there; the owner still reads their own', (r = await peek()) === '0,0,null,1' && (await read(F3, { list: 'users/uF3/notes' })).body.results[0].length === 1, r);
  putDoc('rooms/rmh', { name: '班', coach: 'uF2', coachName: '小美', open: false, members: ['uF3'], invited: [] }); putDoc('users/uF2/sees/uF3', { room: 'rmh' });
  check('M24g someone who is also their coach (through a classroom) still reads them', (r = await peek()) === '1,1,doc,1', r);
  delDoc('users/uF2/sees/uF3'); delDoc('rooms/rmh');
  yes('M24h turned back on', await set(F3, 'users/uF3', { name: 'uF3', famHide: [] }));
  check('M24i family reads them again', (r = await peek()) === '1,1,doc,1', r);
  // 指派課表
  const fbox = (o = {}) => ({ from: 'uF2', fromName: '小美', room: '_fam', d: '{"schema":"workout-plan/v1"}', _u: 1765000000000, _s: STAMP, ...o });
  // 家人不能互相指派課表，只有教練可以（透過自己的教室）
  no('M25 family cannot put a plan in each other\'s inbox', await set(F2, 'users/uF3/inbox/f1', fbox()));
  no('M25b not the other way either', await set(F3, 'users/uF2/inbox/f1', fbox({ from: 'uF3', fromName: '小琪' })));
  r = await Promise.all([set(F1, 'users/uF3/inbox/f2', fbox({ from: 'uF1' })), set(X, 'users/uF1/inbox/f2', fbox({ from: 'uX' })), set(F1, 'users/uF2/inbox/f2', fbox({ from: 'uF2' })), set(C, 'users/uS1/inbox/f2', fbox({ from: 'uC' }))]);
  check('M26 someone who is not family cannot (not family of family, not one side alone, not under another name, not a coach through "_fam")', r.every(x => x.denied), r.map(x => x.st));
  // 移除
  yes('M27 one person removes the other: both sides go in one request', await commit(F1, [{ delete: 'users/uF1/fam/uF2' }, { delete: 'users/uF2/fam/uF1' }]));
  check('M28 at once neither sees the other', await blind(F1, 'uF2') && await blind(F2, 'uF1'));
  no('M29 and neither can come back without a new invite', await set(F2, 'users/uF2/fam/uF1', {}));
  no('M30 an outsider cannot break someone else\'s family', await del(X, 'users/uF3/fam/uF2'));
  yes('M31 taking away just the other person\'s side also works', await del(F3, 'users/uF2/fam/uF3'));
  check('M32 and at once neither sees the other', await blind(F2, 'uF3') && await blind(F3, 'uF2'));
  no('M33 nor can plans be sent any more', await set(F2, 'users/uF3/inbox/f3', fbox()));
  // 收回、不要
  yes('M34 the sender takes back an invite', (await set(F1, 'faminv/e2', finv({ to: 'f3@example.com' }))).ok ? await del(F1, 'faminv/e2') : { ok: false });
  yes('M35 the invited person says no', (await set(F1, 'faminv/e3', finv({ to: 'f3@example.com' }))).ok ? await del(F3, 'faminv/e3') : { ok: false });
  await set(F1, 'faminv/e4', finv({ to: 'f3@example.com' }));
  r = await where(F1, '', 'faminv', 'from', 'EQUAL', 'uF1');
  check('M36 the sender lists what they sent with where from == me (the expired link too, so it can be cleaned up)', r.ok && JSON.stringify(ids(r)) === JSON.stringify(['e4', L3]), { st: r.st, ids: ids(r) });
  no('M37 but not someone else\'s', await where(F1, '', 'faminv', 'from', 'EQUAL', 'uF2'));
  // 同一個人送給同一個 email 的邀請只能有一份（按兩次也一樣）
  const dup = r => r.st === 'already-exists' && r.body && r.body.error && r.body.error.code === 'already-exists';
  r = await set(F1, 'faminv/e5', finv({ to: 'f3@example.com' }));
  check('M37b a second invite from the same person to the same email, while the first is still pending, is refused', dup(r), { st: r.st, msg: r.msg });
  r = await Promise.all([set(F1, 'faminv/e6', finv({ to: 'f4@example.com' })), set(F1, 'faminv/e7', finv({ to: 'f4@example.com' }))]);
  check('M37c two at the same moment (a double tap): exactly one goes through', r.filter(x => x.ok).length === 1 && r.filter(dup).length === 1, r.map(x => x.st));
  r = await commit(F1, [{ set: 'faminv/e8', data: finv({ to: 'f5@example.com' }) }, { set: 'faminv/e9', data: finv({ to: 'f5@example.com' }) }]);
  check('M37d nor two in one request', dup(r), { st: r.st });
  r = await Promise.all([get(F1, 'faminv/e5'), get(F1, 'faminv/e8'), get(F1, 'faminv/e9')]);
  check('M37e and nothing of those was written', r.every(x => x.missing), r.map(x => x.st));
  yes('M37f someone else may still invite the same email', await set(F2, 'faminv/e10', finv({ from: 'uF2', fromName: '小美', fromEmail: 'f2@example.com', to: 'f3@example.com' })));
  yes('M37g taking it back and sending a new one in the same request is fine', await commit(F1, [{ delete: 'faminv/e4' }, { set: 'faminv/e11', data: finv({ to: 'f3@example.com' }) }]));
  for (const [t, id] of [[F1, 'e11'], [F2, 'e10'], [F1, 'e6'], [F1, 'e7']]) await del(t, `faminv/${id}`);   // 收掉，後面照原本的樣子
  await set(F1, 'faminv/e4', finv({ to: 'f3@example.com' }));
  // 舊的「家人」教室搬過來：每個人寫自己這一邊
  await force('family', room({ name: '家人', coach: 'uO', coachName: '阿宏', open: true, invited: [], members: ['uS1', 'uS3'] }));
  yes('M38 someone in the old family classroom writes their side toward everyone else in it, in one request', await commit(S1, [{ set: 'users/uS1/fam/uO', data: { room: 'family', _s: STAMP } }, { set: 'users/uS1/fam/uS3', data: { room: 'family', _s: STAMP } }]));
  r = await Promise.all([set(S1, 'users/uS1/fam/uC', { room: 'family' }), set(X, 'users/uX/fam/uO', { room: 'family' }), set(S1, 'users/uS1/fam/uS2', { room: 'other' })]);
  check('M39 not toward someone outside it, not from outside it, not naming another classroom', r.every(x => x.denied), r.map(x => x.st));
  check('M40 one side alone gives nothing yet', await blind(S1, 'uS3'));
  yes('M41 the other person writes their side', await commit(S3, [{ set: 'users/uS3/fam/uO', data: { room: 'family', _s: STAMP } }, { set: 'users/uS3/fam/uS1', data: { room: 'family', _s: STAMP } }]));
  check('M42 now they see each other as family', await sees(S1, 'uS3') && await sees(S3, 'uS1'));
  yes('M43 writing the same side again changes nothing (runs every time the app opens)', await commit(S1, [{ set: 'users/uS1/fam/uO', data: { room: 'family', _s: STAMP } }, { set: 'users/uS1/fam/uS3', data: { room: 'family', _s: STAMP } }]));
  r = await list(S1, 'users/uS1/fam');
  check('M43b still the same two', r.ok && JSON.stringify(ids(r)) === '["uO","uS3"]', ids(r));
  r = await set(S1, 'faminv/e12', finv({ from: 'uS1', fromName: '小一', fromEmail: 's1@example.com', to: 's3@example.com' }));
  check('M43c an invite to someone who is already family is refused', r.st === 'already-exists', { st: r.st, msg: r.msg });
  await force('family', room({ name: '家人', coach: 'uO', coachName: '阿宏', open: false, invited: [], members: ['uS1', 'uS3', 'uS2'] }));
  no('M44 a classroom called family that is not open does not make anyone family', await set(S2, 'users/uS2/fam/uS1', { room: 'family' }));
  yes('M45 (the classroom is deleted)', await del(O, 'rooms/family'));
  check('M46 the family made from it stays', await sees(S1, 'uS3'));
  yes('M47 someone whose other side is already there can still complete the pair', await set(O, 'users/uO/fam/uS1', { room: 'family', _s: STAMP }));
  check('M48 and they see each other', await sees(O, 'uS1') && await sees(S1, 'uO'));

  // ---------- N. 只有本人：影片的資料（videos）、自我檢查的結果和設定（own）、刪掉的影片（owngone）。家人、教練、別人都不行 ----------
  // 這時候：O 和 S1 是家人（M48）；C 透過教室 rx 看得到 X（L12、L13）
  const OWN = ['videos/v1', 'own/selfCheck', 'own/settings', 'owngone/videos_v0'];
  const OWN_D = { 'own/selfCheck': JSON.stringify({ at: '2026-12-09', kind: 'see' }), 'own/settings': JSON.stringify({ fontScale: 'xl', sound: false, activePlanId: 'p1', recMaxSec: 180 }) };
  const ownDoc = p => ({ id: p.split('/')[1], d: OWN_D[p] || '{}', _u: 1 });
  r = await Promise.all([...OWN.map(p => set(S1, `users/uS1/${p}`, ownDoc(p))), ...OWN.map(p => set(X, `users/uX/${p}`, ownDoc(p)))]);
  check('N1 each person writes their own video details, self-check result, settings and deleted-video list', r.every(x => x.ok), r.map(x => x.st));
  r = await Promise.all([...OWN.map(p => get(S1, `users/uS1/${p}`)), ...['videos', 'own', 'owngone'].map(c => list(S1, `users/uS1/${c}`))]);
  check('N2 and reads and lists them back', r.every(x => x.ok), r.map(x => x.st));
  r = await get(S1, 'users/uS1/own/none');
  check('N3 a missing one is just "not there" for the owner', r.missing, r.st);
  const shut = async (t, u) => (await Promise.all([...OWN.map(p => get(t, `users/${u}/${p}`)), get(t, `users/${u}/own/none`), ...['videos', 'own', 'owngone'].map(c => list(t, `users/${u}/${c}`)),
    ...OWN.map(p => set(t, `users/${u}/${p}`, { id: 'x', d: '{}', _u: 2 })), del(t, `users/${u}/videos/v1`)])).map(x => x.denied);
  let n4 = await shut(O, 'uS1');
  check('N4 family (who sees the other\'s records) cannot read, list, write or delete any of them, nor learn whether one exists', await sees(O, 'uS1') && n4.every(Boolean), n4);
  n4 = await shut(C, 'uX');
  // 教練（D50）：學生自己錄的影片（videos）讀得到、列得出來（給教練檢查動作），其他的（自我檢查、設定、刪掉的影片）一樣不行；都不能寫、不能刪
  check('N5 the coach (who sees the student\'s records through the classroom) reads and lists the video details only; everything else, and every write, is refused',
    (await get(C, 'users/uX/logs/x1')).ok && JSON.stringify(n4) === JSON.stringify([false, true, true, true, true, false, true, true, true, true, true, true, true]), n4);
  n4 = await shut(F4, 'uS1');
  check('N6 nor can anyone else', n4.every(Boolean), n4);
  r = await Promise.all(['videos', 'own', 'owngone'].map(c => where(O, 'users/uS1', c, '_s', 'GREATER_THAN', 0)));
  check('N7 nor list them with a condition (what syncing uses)', r.every(x => x.denied), r.map(x => x.st));
  r = await Promise.all([set(S1, 'users/uS1/videos/a/b', { d: '{}' }), set(S1, 'users/uS1/other/x', { d: '{}' })]);
  check('N8 nothing deeper, and no other collection names', r.every(x => !x.ok), r.map(x => x.st));
  // 自我檢查只收結果和日期；設定只收跟著帳號走的那幾項（給 AI 的需求表格、本機 AI、鏡頭…這些只留在裝置上，送上來就擋）
  const sc = d => set(S1, 'users/uS1/own/selfCheck', { id: 'selfCheck', d: JSON.stringify(d), _u: 3 });
  r = await Promise.all([sc({ at: '2026-12-09', kind: 'see', ans: [true, false, false, false, false, false, false] }), sc({ at: '2026-12-09', ans: [false] }), sc({ at: '2026-12-09', kind: 'maybe' }),
    sc({ at: '12/9', kind: 'ok' }), sc({ at: '2026-12-09', kind: 'ok', note: '右膝退化' }), set(S1, 'users/uS1/own/selfCheck', { id: 'selfCheck', d: JSON.stringify({ at: '2026-12-09', kind: 'ok' }), _u: 3, health: '高血壓' })]);
  check('N9 the self-check is refused unless it is only { at, kind } — answers, a note, an unknown result, a bad date or an extra field next to it are all refused', r.every(x => x.denied), r.map(x => x.st));
  const st = (d, extra) => set(S1, 'users/uS1/own/settings', { id: 'settings', d: typeof d === 'string' ? d : JSON.stringify(d), _u: 3, ...(extra || {}) });
  r = await Promise.all([st({ fontScale: 'l', needs: { health: '右膝退化、有高血壓', who: '78 歲，女性' } }), st({ needs: null }), st({ ai: { addr: '11434', model: 'm' } }), st({ cameraId: 'cam' }), st({ lastBackupAt: '2026-12-09T00:00:00Z' }),
    st({ schedV: 1 }), st({ health: '右膝' }), st({ fontScale: { x: 1 } }), st({ activePlanId: 'x'.repeat(81) }), st({ sound: [true] }), st('not json'), st('[1]'), st({ fontScale: 'l' }, { needs: '右膝' })]);
  check('N10 settings are refused if they carry the AI needs form (body condition and the rest), the local AI, the camera, the last backup time, an unknown field, an object, a list, a long text, something that is not JSON, or an extra field next to them', r.every(x => x.denied), r.map(x => x.st));
  r = await Promise.all([st({ fontScale: 'm', sound: true, autoplayDemo: false, loop: true, recCountdown: 3, recMaxSec: 60, activePlanId: null, statsWeeks: 8, timeUnit: 'sec', lang: 'ja', wUnit: 'lb', formOn: true, formStd: 'sk=80;pt=160' }), st({}),
    set(S1, 'users/uS1/own/other', { id: 'other', d: '{}', _u: 1 }), set(S1, 'users/uS1/own/settings', { id: 'selfCheck', d: '{}', _u: 1 })]);
  check('N11 the fields that do follow the account are accepted (font size, sound, demo and recording settings, current plan, weeks on the records page, minutes or seconds, language, kg or lb); nothing else can be stored under own', r[0].ok && r[1].ok && r[2].denied && r[3].denied, r.map(x => x.st));
  // own/needs（排課表之前要知道的事，連接器存的）跟 own 裡其他的一樣：只有本人
  const needsDoc = { id: 'needs', d: JSON.stringify({ v: 1, items: { who: { t: '78 歲，女性', at: '2026-12-09' } } }), _u: 1, _s: STAMP };
  r = [await set(S1, 'users/uS1/own/needs', needsDoc), await get(S1, 'users/uS1/own/needs')];
  check('N12 a person keeps what to know before planning in their own account and reads it back', r.every(x => x.ok), r.map(x => x.st));
  r = [await get(O, 'users/uS1/own/needs'), await get(C, 'users/uS1/own/needs'), await get(F4, 'users/uS1/own/needs'), await set(O, 'users/uS1/own/needs', needsDoc), await del(O, 'users/uS1/own/needs')];
  check('N13 family, a coach or anyone else cannot read, write or delete it', r.every(x => x.denied), r.map(x => x.st));
  r = [await del(S1, 'users/uS1/own/needs'), await get(S1, 'users/uS1/own/needs')];
  check('N14 the person deletes it', r[0].ok && r[1].missing, r.map(x => x.st));
  // own/needs 也只收七項、每項是 { t, at }（身體狀況或別的東西送上來就擋）
  const nd = (d, extra) => set(S1, 'users/uS1/own/needs', { id: 'needs', d: typeof d === 'string' ? d : JSON.stringify(d), _u: 4, ...(extra || {}) });
  const it = (t, at) => ({ t, at: at || '2026-12-09' });
  r = await Promise.all([nd({ v: 1, items: { health: it('右膝退化') } }), nd({ v: 1, items: { who: it('78 歲'), health: it('高血壓') } }), nd({ v: 1, items: { who: 'x' } }),
    nd({ v: 1, items: { who: { t: '78 歲', at: '2026-12-09', note: '高血壓' } } }), nd({ v: 1, items: { who: it('x'.repeat(301)) } }), nd({ v: 1, items: { who: it('78 歲', '12/9') } }),
    nd({ v: 2, items: {} }), nd({ v: 1, items: {}, health: '右膝' }), nd({ items: {} }), nd('not json'), nd({ v: 1, items: { who: it('78 歲') } }, { health: '右膝' })]);
  check('N15 what to know before planning is refused if it carries anything but the seven items as { text, date } (body condition, an extra field, a long text, a bad date)', r.every(x => x.denied), r.map(x => x.st));
  r = await Promise.all([nd({ v: 1, items: { who: it('78 歲，女性'), goal: it('腿有力一點'), freq: it('一週三次'), mins: it('30 分鐘'), gear: it('椅子'), avoid: it('不要跳'), change: it('坐站多一組') } }), nd({ v: 1, items: {} })]);
  const cliA = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'actions.mjs')).href), rulesM = await import(pathToFileURL(path.join(ROOT, 'server', 'lib', 'rules.mjs')).href);
  check('N16 all seven items are accepted, and the server keeps the same seven as the connector', r.every(x => x.ok) && JSON.stringify(rulesM.NEED_KEYS) === JSON.stringify(cliA.NEED_KEYS) && rulesM.NEED_MAX === cliA.NEED_MAX, r.map(x => x.st));

  // own/body（身體紀錄：體重、體脂）：只有本人；只收 { v: 1, items: [{ at, kg?, fat? }] }
  const bd = (d, extra) => set(S1, 'users/uS1/own/body', { id: 'body', d: typeof d === 'string' ? d : JSON.stringify(d), _u: 5, ...(extra || {}) });
  r = [await bd({ v: 1, items: [{ at: '2026-12-08', kg: 70.4, fat: 22.6 }, { at: '2026-12-09', kg: 70.1 }, { at: '2026-12-10', fat: 22.4 }] }), await get(S1, 'users/uS1/own/body')];
  check('N17 a person keeps their own body records (weight, body fat) and reads them back', r.every(x => x.ok), r.map(x => x.st));
  r = [await get(O, 'users/uS1/own/body'), await get(C, 'users/uS1/own/body'), await get(F4, 'users/uS1/own/body'), await set(O, 'users/uS1/own/body', { id: 'body', d: JSON.stringify({ v: 1, items: [] }), _u: 6 })];
  check('N18 family, a coach or anyone else cannot read or write them', r.every(x => x.denied), r.map(x => x.st));
  r = await Promise.all([bd({ v: 1, items: [{ at: '2026-12-09' }] }), bd({ v: 1, items: [{ at: '12/9', kg: 70 }] }), bd({ v: 1, items: [{ at: '2026-12-09', kg: 700 }] }), bd({ v: 1, items: [{ at: '2026-12-09', fat: 90 }] }),
    bd({ v: 1, items: [{ at: '2026-12-09', kg: '70' }] }), bd({ v: 1, items: [{ at: '2026-12-09', kg: 70, note: '高血壓' }] }), bd({ v: 1, items: {} }), bd({ v: 2, items: [] }), bd({ v: 1, items: [], health: 'x' }),
    bd({ v: 1, items: Array.from({ length: rulesM.BODY_MAX + 1 }, (_, i) => ({ at: '2026-12-09', kg: 60 + i % 10 })) }), bd({ v: 1, items: [] }, { health: '右膝' })]);
  check('N19 body records are refused with no number, a bad date, a number out of range or as text, an extra field, the wrong shape or too many', r.every(x => x.denied), r.map(x => x.st));

  // own/pets（寵物）：只有本人；只收 { v: 1, list, with, egg }
  const pp = d => set(S1, 'users/uS1/own/pets', { id: 'pets', d: JSON.stringify(d), _u: 7 });
  const P1 = { id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: '2026-12-30', born: 'log1' };
  r = [await pp({ v: 1, list: [], with: null, egg: { kind: 'dog', coat: 'tan', at: '2026-12-30' } }), await pp({ v: 1, list: [P1, { id: 'p2', kind: 'rabbit', coat: 'pink', name: '粉紅垂耳兔', at: '2027-01-01' }, { id: 'p3', kind: 'rabbit', coat: 'white', name: '雪球', at: '2026-12-30' }], with: 'p1', egg: null }), await pp({ v: 1, list: [P1], with: 'p1', egg: null }), await get(S1, 'users/uS1/own/pets')];
  check('N19p a person keeps their own pets (an egg, then a named pet that walks with them) and reads them back', r.every(x => x.ok), r.map(x => x.st));
  const gg = d => set(S1, 'users/uS1/own/gift', { id: 'gift', d: JSON.stringify(d), _u: 7 });
  r = [await gg({ v: 1, got: [] }), await gg({ v: 1, got: ['starter'] }), await gg({ v: 1, got: ['starter', 'starter'] }), await gg({ v: 1, got: ['other'] }), await gg({ v: 1, got: ['starter'], coins: 9 }), await get(S1, 'users/uS1/own/gift'), await get(O, 'users/uS1/own/gift'), await set(O, 'users/uS1/own/gift', { id: 'gift', d: JSON.stringify({ v: 1, got: [] }), _u: 8 })];
  check('N19v a person keeps which gift packs they have opened (only known packs, each once, nothing else in it); nobody else reads or writes it', r[0].ok && r[1].ok && r[2].denied && r[3].denied && r[4].denied && r[5].ok && r[6].denied && r[7].denied, r.map(x => x.st));
  r = [await pp({ v: 1, list: [{ ...P1, new: true }], with: 'p1', egg: null }), await pp({ v: 1, list: [{ ...P1, new: false }], with: 'p1', egg: null }), await pp({ v: 1, list: [P1], with: 'p1', egg: null })];
  check('N19u a pet that has just hatched and has no name of its own yet is marked new: true (nothing else is accepted there)', r[0].ok && r[1].denied && r[2].ok, r.map(x => x.st));
  r = await Promise.all([pp({ v: 1, list: [{ ...P1, kind: 'dragon' }], with: null, egg: null }), pp({ v: 1, list: [{ ...P1, coat: 'tan' }], with: null, egg: null }), pp({ v: 1, list: [{ ...P1, name: '' }], with: null, egg: null }),
    pp({ v: 1, list: [{ ...P1, name: '一二三四五六七八九十一二三' }], with: null, egg: null }), pp({ v: 1, list: [P1, P1], with: null, egg: null }), pp({ v: 1, list: [P1], with: 'p9', egg: null }),
    pp({ v: 1, list: [{ ...P1, coins: 9 }], with: null, egg: null }), pp({ v: 1, list: [], with: null, egg: { kind: 'cat', coat: 'calico', at: '2026-12-30', x: 1 } }), pp({ v: 1, list: [], with: null }),
    pp({ v: 1, list: Array.from({ length: rulesM.PETS_MAX + 1 }, (_, i) => ({ ...P1, id: 'p' + i })), with: null, egg: null }),
    get(O, 'users/uS1/own/pets'), get(C, 'users/uS1/own/pets'), set(O, 'users/uS1/own/pets', { id: 'pets', d: JSON.stringify({ v: 1, list: [], with: null, egg: null }), _u: 8 })]);
  check('N19q anything else is refused (an unknown animal or coat, no name, a long name, the same pet twice, walking with a pet that is not there, extra fields, too many); nobody else reads or writes them', r.every(x => x.denied), r.map(x => x.st));
  // own/shop（美幣和商店）：只有本人
  const sp = d => set(S1, 'users/uS1/own/shop', { id: 'shop', d: JSON.stringify(d), _u: 7 });
  const SH = { v: 1, earned: 125, last: '2026-12-30', own: ['shirt-blue', 'rug-green'], use: { shirt: 'shirt-blue' } };
  r = [await sp({ v: 1, earned: 0, last: null, own: [], use: {} }), await sp(SH), await sp({ ...SH, food: 5, spent: 15 }), await pp({ v: 1, list: [{ ...P1, fed: '2026-12-30' }], with: 'p1', egg: { kind: 'dog', coat: 'tan', at: '2026-12-30', did: 2, day: '2026-12-31' } }), await get(S1, 'users/uS1/own/shop')];
  check('N19s a person keeps their own coins and what they bought and reads it back', r.every(x => x.ok), r.map(x => x.st));
  r = await Promise.all([sp({ ...SH, food: 1000, spent: 0 }), sp({ ...SH, food: 5 }), sp({ ...SH, food: 5, spent: -1 }), pp({ v: 1, list: [{ ...P1, fed: 'x' }], with: null, egg: null }), pp({ v: 1, list: [], with: null, egg: { kind: 'dog', coat: 'tan', at: '2026-12-30', did: 10 } }), pp({ v: 1, list: [], with: null, egg: { kind: 'dog', coat: 'tan', at: '2026-12-30', day: 'today' } }), sp({ ...SH, earned: -1 }), sp({ ...SH, earned: 1.5 }), sp({ ...SH, earned: rulesM.COIN_TOP + 1 }), sp({ ...SH, last: 'today' }), sp({ ...SH, own: ['shirt-blue', 'shirt-blue'] }), sp({ ...SH, own: ['A b'] }),
    sp({ ...SH, use: { shirt: 'shirt-red' } }), sp({ ...SH, use: { hat: 'shirt-blue' } }), sp({ ...SH, extra: 1 }), sp({ ...SH, own: Array.from({ length: rulesM.SHOP_MAX + 1 }, (_, i) => 'x' + i) }),
    get(O, 'users/uS1/own/shop'), get(C, 'users/uS1/own/shop'), set(O, 'users/uS1/own/shop', { id: 'shop', d: JSON.stringify(SH), _u: 8 })]);
  check('N19t anything else is refused (coins below zero, not a whole number or too many, a bad date, the same thing twice, using what was not bought, an unknown place, extra fields); nobody else reads or writes it', r.every(x => x.denied), r.map(x => x.st));
  // own/bests（自訂的個人最佳）：只有本人；只收 { v: 1, items: [...] }，跟 cli/lib/bests.mjs 的 customOf 一樣
  const bsM = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'bests.mjs')).href);
  const cb = (d, extra) => set(S1, 'users/uS1/own/bests', { id: 'bests', d: typeof d === 'string' ? d : JSON.stringify(d), _u: 7, ...(extra || {}) });
  const CB = [{ id: 'a1', m: 'weightFor', ex: 'ex_sq', n: 5 }, { id: 'a2', m: 'repsAt', ex: 'bench', n: 62.5 }, { id: 'a3', m: 'volume', ex: 'ex_sq' }, { id: 'a4', m: 'fastest', sport: 'running', n: 3000 }];
  r = [await cb({ v: 1, items: CB }), await get(S1, 'users/uS1/own/bests'), await cb({ v: 1, items: [] })];
  check('N20 a person keeps their own custom bests (each kind) and reads them back; an empty list is fine; the server keeps the same limits as bests.mjs',
    r.every(x => x.ok) && rulesM.BESTS_MAX === bsM.CUSTOM_MAX && JSON.stringify(rulesM.BESTS_SPORTS) === JSON.stringify(bsM.CUSTOM_SPORTS) && JSON.stringify(bsM.customOf({ v: 1, items: CB })) === JSON.stringify({ v: 1, items: CB }), r.map(x => x.st));
  r = [await get(O, 'users/uS1/own/bests'), await get(C, 'users/uS1/own/bests'), await set(O, 'users/uS1/own/bests', { id: 'bests', d: JSON.stringify({ v: 1, items: [] }), _u: 8 })];
  check('N21 family, a coach or anyone else cannot read or write them', r.every(x => x.denied), r.map(x => x.st));
  r = await Promise.all([cb({ v: 1, items: [{ id: 'a1', m: 'weightFor', ex: 'sq', n: 0 }] }), cb({ v: 1, items: [{ id: 'a1', m: 'weightFor', ex: 'sq', n: 5.5 }] }), cb({ v: 1, items: [{ id: 'a1', m: 'repsAt', ex: 'sq', n: '60' }] }),
    cb({ v: 1, items: [{ id: 'a1', m: 'volume', ex: 'sq', n: 3 }] }), cb({ v: 1, items: [{ id: 'a1', m: 'fastest', sport: 'yoga', n: 3000 }] }), cb({ v: 1, items: [{ id: 'a1', m: 'fastest', sport: 'running', n: 50 }] }),
    cb({ v: 1, items: [{ id: 'A 1', m: 'volume', ex: 'sq' }] }), cb({ v: 1, items: [{ id: 'a1', m: 'volume', ex: 'sq' }, { id: 'a1', m: 'volume', ex: 'bench' }] }), cb({ v: 1, items: [{ id: 'a1', m: 'max', ex: 'sq' }] }),
    cb({ v: 1, items: [{ id: 'a1', m: 'volume', ex: 'sq', note: '右膝' }] }), cb({ v: 2, items: [] }), cb({ v: 1, items: {} }), cb({ v: 1, items: [] }, { health: 'x' }),
    cb({ v: 1, items: Array.from({ length: rulesM.BESTS_MAX + 1 }, (_, i) => ({ id: 'a' + i, m: 'volume', ex: 'sq' })) })]);
  check('N22 custom bests are refused with a number out of range or as text, an unknown kind or sport, a bad or repeated id, an extra field, the wrong shape or too many', r.every(x => x.denied), r.map(x => x.st));

  // ---------- P. 文字筆記（notes）：跟紀錄的備註一樣，家人、教練讀得到；只有本人寫得進，而且只收這幾欄 ----------
  const NOTE = { id: 'note_a1', exerciseId: 'ex_sq', date: '2026-12-09', at: '2026-12-09T02:18:00.000Z', text: '膝蓋對準腳尖' };
  const noteDoc = (d, extra) => ({ id: (d && d.id) || 'note_a1', d: typeof d === 'string' ? d : JSON.stringify(d), _u: 3, ...(extra || {}) });
  r = await Promise.all([set(S1, 'users/uS1/notes/note_a1', noteDoc(NOTE)), set(S1, 'users/uS1/notes/note_a2', noteDoc({ ...NOTE, id: 'note_a2', by: 'ai', editedAt: '2026-12-09T03:00:00.000Z', text: '右膝有一點緊。\n下次先不加重量' })),
    set(S1, 'users/uS1/gone/notes_note_a0', { st: 'notes', id: 'note_a0', _u: 3 })]);
  check('P1 a person writes their own text notes (one written by AI, one edited) and the delete mark of one', r.every(x => x.ok), r.map(x => x.st));
  r = [await list(O, 'users/uS1/notes'), await get(O, 'users/uS1/notes/note_a1'), await where(O, 'users/uS1', 'notes', '_s', 'GREATER_THAN', 0)];
  check('P2 family (who sees the other\'s records) lists, reads and queries them, like the notes in a record', await sees(O, 'uS1') && r.every(x => x.ok), r.map(x => x.st));
  await set(X, 'users/uX/notes/note_x1', noteDoc({ ...NOTE, id: 'note_x1' }));
  r = [await list(C, 'users/uX/notes'), await get(C, 'users/uX/notes/note_x1')];
  check('P3 the coach reads a student\'s text notes through the classroom', r.every(x => x.ok), r.map(x => x.st));
  r = await Promise.all([set(O, 'users/uS1/notes/note_o', noteDoc({ ...NOTE, id: 'note_o' })), del(O, 'users/uS1/notes/note_a1'), set(C, 'users/uX/notes/note_c', noteDoc({ ...NOTE, id: 'note_c' })), list(F4, 'users/uS1/notes'), get(F4, 'users/uS1/notes/note_a1')]);
  check('P4 but they cannot write or delete one, and someone who does not see the person cannot read them', r.every(x => x.denied), r.map(x => x.st));
  const bad = [noteDoc({ ...NOTE, health: '高血壓' }), noteDoc({ ...NOTE, text: '' }), noteDoc({ ...NOTE, text: '   ' }), noteDoc({ ...NOTE, text: '長'.repeat(2001) }), noteDoc({ ...NOTE, date: '12/9' }), noteDoc({ ...NOTE, at: 'yesterday' }), noteDoc({ ...NOTE, by: 'coach' }),
    noteDoc({ ...NOTE, exerciseId: 3 }), noteDoc({ ...NOTE, id: 'note_zz' }), noteDoc(NOTE, { extra: 1 }), noteDoc('not json'), noteDoc('[1]'), { id: 'note_a1', d: JSON.stringify(NOTE) }, noteDoc({ ...NOTE, editedAt: 5 })];
  r = await Promise.all(bad.map(b => set(S1, 'users/uS1/notes/note_a1', b)));
  check('P5 a text note is refused with an unknown field (anything else that could carry other data), an empty or too long text, a date or time in another form, an unknown writer, a non-text exercise, an id that is not the document\'s, an extra field next to it, something that is not a note, or no time stamp',
    r.every(x => x.denied), r.map(x => x.st));
  r = [await get(S1, 'users/uS1/notes/note_a1'), await del(S1, 'users/uS1/notes/note_a2')];
  check('P6 the note is still the one written first, and the owner can delete one', r[0].ok && JSON.parse(r[0].body.results[0].data.d).text === '膝蓋對準腳尖' && r[1].ok, r.map(x => x.st));

  // ---------- Q. 教練幫學生記訓練（D48）：教練直接寫進自己教室裡學生的 logs、exercises；只動得到自己記的 ----------
  await force('r1', room({ name: '週六早班', invited: ['s3@example.com'], members: ['uS1', 'uS2'], open: true }));
  const CO = { uid: 'uC', room: 'r1', name: '王教練' };
  const cl = (id, o = {}, extra) => ({ id, d: JSON.stringify({ id, date: '2026-12-10', status: 'done', items: [], coach: CO, ...o }), _u: 9, ...(extra || {}) });
  r = await Promise.all([set(C, 'users/uS2/logs/log_c1', cl('log_c1')), commit(C, [{ set: 'users/uS2/logs/log_c2', data: { ...cl('log_c2'), _s: STAMP } }, { set: 'users/uS2/exercises/ex_c1', data: cl('ex_c1') }])]);
  check('Q1 the coach writes a record and a new exercise into a joined student\'s account', r.every(x => x.ok), r.map(x => x.st));
  r = [await get(S2, 'users/uS2/logs/log_c1'), await set(C, 'users/uS2/logs/log_c1', cl('log_c1', { note: '改' })), await set(S2, 'users/uS2/logs/log_c2', cl('log_c2', { note: '學生改的' })), await set(C, 'users/uS2/logs/log_c2', cl('log_c2', { note: '教練再改' }))];
  check('Q2 the student reads it; the coach changes it, also after the student changed it', r.every(x => x.ok), r.map(x => x.st));
  r = [await commit(C, [{ delete: 'users/uS2/logs/log_c2' }, { set: 'users/uS2/gone/logs_log_c2', data: { st: 'logs', id: 'log_c2', _u: 10, _s: STAMP } }])];
  check('Q3 the coach deletes one they recorded, with its delete mark', r.every(x => x.ok), r.map(x => x.st));
  await set(S2, 'users/uS2/logs/log_own', { id: 'log_own', d: JSON.stringify({ id: 'log_own', items: [] }), _u: 1 });
  await set(S2, 'users/uS2/exercises/ex_own', { id: 'ex_own', d: JSON.stringify({ id: 'ex_own', name: '深蹲' }), _u: 1 });
  r = await Promise.all([set(C, 'users/uS2/logs/log_own', cl('log_own')), del(C, 'users/uS2/logs/log_own'), set(C, 'users/uS2/exercises/ex_own', cl('ex_own')), set(C, 'users/uS2/exercises/ex_c1', cl('ex_c1', { name: 'x' })), del(C, 'users/uS2/exercises/ex_c1'),
    set(C, 'users/uS2/gone/logs_log_own', { st: 'logs', id: 'log_own', _u: 2 }), set(C, 'users/uS2/gone/logs_log_c1', { st: 'logs', id: 'log_c1', _u: 2 }),
    set(C, 'users/uS2/plans/p1', cl('p1')), set(C, 'users/uS2/activities/a1', cl('a1')), set(C, 'users/uS2/notes/n1', cl('n1')), set(C, 'users/uS2/kv/schedule', cl('schedule'))]);
  check('Q4 but not the student\'s own records or exercises, nor change or delete an exercise, nor a delete mark without deleting their own record, nor plans, activities, notes or the schedule', r.every(x => x.denied), r.map(x => x.st));
  r = await Promise.all([set(C, 'users/uS3/logs/l', cl('l')), set(C, 'users/uS2/logs/l', cl('l', { coach: { ...CO, room: 'r2' } })), set(C, 'users/uS2/logs/l', cl('l', { coach: { ...CO, uid: 'uO' } })), set(C, 'users/uS2/logs/l', cl('l', { coach: null })),
    set(C, 'users/uS2/logs/l', cl('l', { id: 'other' })), set(C, 'users/uS2/logs/l', cl('l', {}, { extra: 1 })), set(C, 'users/uS2/logs/l', { ...cl('l'), d: 'nope' }), set(C, 'users/uS2/logs/log_c1', cl('log_c1', { coach: { ...CO, room: 'r2' } })),
    set(S1, 'users/uS2/logs/l', cl('l', { coach: { ...CO, uid: 'uS1' } })), set(O, 'users/uS2/logs/l', cl('l', { coach: { ...CO, uid: 'uO' } })), set(X, 'users/uS2/logs/l', cl('l', { coach: { ...CO, uid: 'uX' } })), set(C, 'users/uS2/logs/l', cl('l', { coach: { ...CO, room: '_fam' } }))]);
  check('Q5 refused for someone not joined, through another classroom, under another coach\'s name or none, with a wrong id, an extra field or bad data, moving it to another classroom, or written by a classmate, family or a stranger', r.every(x => x.denied), r.map(x => x.st));
  await force('r1', room({ name: '週六早班', invited: ['s3@example.com'], members: ['uS1'], open: true }));
  r = await Promise.all([set(C, 'users/uS2/logs/log_c1', cl('log_c1', { note: '再改' })), del(C, 'users/uS2/logs/log_c1'), set(C, 'users/uS2/logs/l2', cl('l2'))]);
  check('Q6 once the student has left, the coach can no longer touch them', r.every(x => x.denied), r.map(x => x.st));
  r = [await get(S2, 'users/uS2/logs/log_c1'), await del(S2, 'users/uS2/logs/log_c1')];
  check('Q7 the record stays with the student, who can delete it', r.every(x => x.ok), r.map(x => x.st));

  console.log(`${pass}/${pass + fail}`);
  await srv.close();
  fs.rmSync(TMP, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(async e => { console.error('CRASH', e); if (srv) await srv.close().catch(() => {}); fs.rmSync(TMP, { recursive: true, force: true }); process.exit(2); });

// store.mjs：不連網路，fetch 換成假的，看它送出去什麼、怎麼讀回來的東西和錯誤。
import test from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../lib/store.mjs';

const SITE = 'https://notes.example', TOKEN = 'hgp_test-token';
/** 假的 fetch：把每一次請求記下來，照 answers 一個一個回（最後一個會一直重複用） */
function fake(...answers) {
  const log = [];
  const f = async (url, init = {}) => {
    log.push({ url, method: init.method || 'GET', headers: init.headers || {}, body: init.body ? JSON.parse(init.body) : undefined });
    const a = answers.length > 1 ? answers.shift() : answers[0];
    if (a instanceof Error) throw a;
    const { status = 200, json, text } = typeof a === 'function' ? a(log[log.length - 1]) : a;
    return { ok: status >= 200 && status < 300, status, json: async () => { if (text !== undefined) throw new SyntaxError('not json'); return json; } };
  };
  f.log = log;
  return f;
}
const open = (f, extra = {}) => S.makeSession({ uid: 'U1', email: 'a@example.com', name: '小安', site: SITE + '/', token: TOKEN, fetch: f, ...extra });
const err = (status, code, message = 'x') => ({ status, json: { error: { code, message } } });
const codeOf = async p => { try { await p; return null; } catch (e) { return e.code; } };

test('匯出的東西', () => {
  assert.deepEqual(Object.keys(S).sort(), ['autoId', 'docId', 'fail', 'fetchMe', 'makeSession']);
});

test('docId 和 autoId', () => {
  assert.equal(S.docId('a.b 腿/1'), 'a%2Eb%20%E8%85%BF%2F1');
  const a = S.autoId(), b = S.autoId();
  assert.match(a, /^[A-Za-z0-9]{20}$/); assert.notEqual(a, b);
});

test('fail：代號、說法、細節', () => {
  const e = S.fail('invalid', '不對', ['一', '二']);
  assert.ok(e instanceof Error); assert.equal(e.code, 'invalid'); assert.equal(e.message, '不對'); assert.deepEqual(e.details, ['一', '二']);
  assert.equal('details' in S.fail('x', 'y'), false);
});

test('session 有哪些東西；網址尾巴的斜線拿掉；today 可以換', () => {
  const s = open(fake({ json: {} }));
  assert.deepEqual(Object.keys(s).sort(), ['commit', 'email', 'getDoc', 'listDocs', 'name', 'query', 'site', 'today', 'uid']);
  assert.deepEqual([s.uid, s.email, s.name, s.site], ['U1', 'a@example.com', '小安', SITE]);
  assert.match(s.today(), /^\d{4}-\d\d-\d\d$/);
  const d = new Date(), pad = n => String(n).padStart(2, '0');
  assert.equal(s.today(), `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`);
  assert.equal(open(fake({ json: {} }), { today: () => '2030-01-02' }).today(), '2030-01-02');
});

test('沒有網址、通行碼或 uid：當作沒登入', () => {
  for (const o of [{ token: '' }, { site: '' }, { uid: '' }]) assert.throws(() => open(fake({ json: {} }), o), e => e.code === 'not-signed-in');
});

test('getDoc：POST /api/read，帶通行碼；有就回內容，沒有回 null', async () => {
  const f = fake({ json: { results: [{ id: 'p1', path: 'users/U1/plans/p1', data: { id: 'p1', d: '{}', _u: 5, _s: 1700000000000 } }] } }, { json: { results: [null] } });
  const s = open(f);
  assert.deepEqual(await s.getDoc('users/U1/plans/p1'), { id: 'p1', d: '{}', _u: 5, _s: 1700000000000 });
  assert.equal(await s.getDoc('users/U1/plans/nope'), null);
  assert.equal(f.log.length, 2);
  assert.equal(f.log[0].url, SITE + '/api/read'); assert.equal(f.log[0].method, 'POST');
  assert.equal(f.log[0].headers.authorization, 'Bearer ' + TOKEN); assert.equal(f.log[0].headers['content-type'], 'application/json');
  assert.deepEqual(f.log[0].body, { ops: [{ get: 'users/U1/plans/p1' }] });
});

test('listDocs 和 query：送出去的條件、讀回來的 [{ id, data }]', async () => {
  const docs = [{ id: 'r1', path: 'rooms/r1', data: { name: '週六班' } }, { id: 'r2', path: 'rooms/r2', data: { name: '家人' } }];
  const f = fake({ json: { results: [docs] } });
  const s = open(f);
  assert.deepEqual(await s.listDocs('users/U1/logs'), [{ id: 'r1', data: { name: '週六班' } }, { id: 'r2', data: { name: '家人' } }]);
  assert.deepEqual(f.log[0].body, { ops: [{ list: 'users/U1/logs' }] });
  await s.query('rooms', 'coach', '==', 'U1'); await s.query('rooms', 'members', 'array-contains', 'U1'); await s.query('users/U1/logs', '_s', '>', 12);
  assert.deepEqual(f.log.slice(1).map(q => q.body), [
    { ops: [{ list: 'rooms', where: [['coach', '==', 'U1']] }] },
    { ops: [{ list: 'rooms', where: [['members', 'array-contains', 'U1']] }] },
    { ops: [{ list: 'users/U1/logs', where: [['_s', '>', 12]] }] }]);
  assert.equal(await codeOf(s.query('rooms', 'coach', '<', 'U1')), 'invalid');
  assert.equal(await codeOf(s.query('rooms', 'coach', '!=', 'U1')), 'invalid');
  assert.equal(f.log.length, 4, '不支援的比較方式：不送出去');
});

test('commit：三種寫入變成雲端要的樣子，一次送出', async () => {
  const f = fake({ json: { ok: true, ids: [], time: 1 } });
  const s = open(f);
  const r = await s.commit([
    { set: 'users/U1/plans/p1', data: { id: 'p1', d: '{}', _u: 7 }, serverTime: ['_s'] },
    { set: 'users/U1/sees/U2', data: { room: 'r1' } },
    { update: 'rooms/r1', data: {}, arrayUnion: { members: ['U1'] }, arrayRemove: { invited: ['a@example.com'] }, serverTime: ['_s'] },
    { update: 'users/U1', data: { name: '安', 'weird key': 1 } },
    { delete: 'users/U1/gone/plans_p1' },
  ]);
  assert.deepEqual(r, { written: 5 });
  assert.equal(f.log.length, 1); assert.equal(f.log[0].url, SITE + '/api/commit'); assert.equal(f.log[0].headers.authorization, 'Bearer ' + TOKEN);
  assert.deepEqual(f.log[0].body, { writes: [
    { set: 'users/U1/plans/p1', data: { id: 'p1', d: '{}', _u: 7, _s: { $serverTime: true } } },
    { set: 'users/U1/sees/U2', data: { room: 'r1' } },
    { update: 'rooms/r1', data: { members: { $arrayUnion: ['U1'] }, invited: { $arrayRemove: ['a@example.com'] }, _s: { $serverTime: true } } },
    { update: 'users/U1', data: { name: '安', 'weird key': 1 } },
    { delete: 'users/U1/gone/plans_p1' }] });
});

test('commit：沒給的值（undefined）不送；給的資料不會被改到', async () => {
  const f = fake({ json: { ok: true, ids: [], time: 1 } });
  const data = { a: 1, und: undefined, n: null, arr: [1, { k: [2.5] }], em: {} }, w = { set: 'users/U1/kv/x', data, serverTime: ['_s'] };
  await open(f).commit([w]);
  assert.deepEqual(f.log[0].body.writes[0].data, { a: 1, n: null, arr: [1, { k: [2.5] }], em: {}, _s: { $serverTime: true } });
  assert.deepEqual(Object.keys(data), ['a', 'und', 'n', 'arr', 'em']); assert.equal('_s' in data, false);
});

test('commit：60 筆以內一次送；130 筆分成 60 + 60 + 10，順序不變；空的不送', async () => {
  const f = fake({ json: { ok: true, ids: [], time: 1 } });
  const s = open(f), many = n => Array.from({ length: n }, (_, i) => ({ delete: 'users/U1/gone/x' + i }));
  assert.deepEqual(await s.commit(many(60)), { written: 60 });
  assert.deepEqual(await s.commit(many(130)), { written: 130 });
  assert.deepEqual(await s.commit([]), { written: 0 });
  assert.deepEqual(f.log.map(q => q.body.writes.length), [60, 60, 60, 10]);
  assert.deepEqual(f.log.slice(1).flatMap(q => q.body.writes.map(w => w.delete)), many(130).map(w => w.delete));
});

test('commit：太大的也分開送（照位元組算：中文字一個算三個，引號要多算跳脫的）', async () => {
  const f = fake({ json: { ok: true, ids: [], time: 1 } });
  const big = (id, ch, n = 400000) => ({ set: 'users/U1/logs/' + id, data: { id, d: ch.repeat(n) } });
  assert.deepEqual(await open(f).commit([big('a', 'x'), big('b', 'x'), big('c', 'x'), { delete: 'users/U1/gone/z' }]), { written: 4 });
  assert.deepEqual(f.log.map(q => q.body.writes.length), [2, 2]);
  const g = fake({ json: { ok: true, ids: [], time: 1 } });
  await open(g).commit([big('a', '腿', 250000), big('b', '腿', 250000), { delete: 'users/U1/gone/z' }]);   // 25 萬個中文字 = 0.75 MB：兩筆放不進同一批
  assert.deepEqual(g.log.map(q => q.body.writes.map(w => w.set || w.delete)), [['users/U1/logs/a'], ['users/U1/logs/b', 'users/U1/gone/z']]);
  const h = fake({ json: { ok: true, ids: [], time: 1 } });
  await open(h).commit([big('a', '"', 300000), big('b', '"', 300000)]);   // 30 萬個引號：包兩層之後一個變四個位元組
  assert.deepEqual(h.log.map(q => q.body.writes.length), [1, 1]);
});

test('commit：有一項寫得不對，整批都不送', async () => {
  const f = fake({ json: { ok: true, ids: [], time: 1 } });
  const s = open(f);
  for (const bad of [{ data: { a: 1 } }, null, 'x', { add: 'users/U1/inbox', data: {} }]) assert.equal(await codeOf(s.commit([{ delete: 'users/U1/gone/a' }, bad])), 'invalid');
  assert.equal(f.log.length, 0);
});

test('雲端說不行：代號對到我們自己的代號', async () => {
  const cases = [
    [err(403, 'permission-denied'), 'permission-denied'], [err(401, 'unauthenticated'), 'unauthenticated'], [err(404, 'not-found'), 'not-found'],
    [err(400, 'invalid-argument', 'path must have an even number of segments'), 'invalid'], [err(500, 'internal'), 'cloud'],
    [{ status: 403, text: 'Forbidden' }, 'permission-denied'], [{ status: 401, text: '' }, 'unauthenticated'], [{ status: 400, text: 'bad' }, 'invalid'],
    [{ status: 404, text: '<html>not found</html>' }, 'cloud'], [{ status: 502, text: 'bad gateway' }, 'cloud'], [{ status: 200, text: 'not json' }, 'cloud'],
    [{ status: 200, json: { results: 'x' } }, 'cloud'], [{ status: 200, json: { results: [] } }, 'cloud'],
    [new TypeError('fetch failed'), 'network'],
  ];
  for (const [answer, want] of cases) assert.equal(await codeOf(open(fake(answer)).getDoc('users/U1')), want, JSON.stringify(answer.json || answer.text || 'network'));
  assert.equal(await codeOf(open(fake({ status: 200, json: { results: [{ id: 'a' }] } })).listDocs('rooms')), 'cloud', 'listDocs 要拿到一串');
  assert.equal(await codeOf(open(fake(err(403, 'permission-denied'))).commit([{ delete: 'users/U2/logs/x' }])), 'permission-denied');
  assert.equal(await codeOf(open(fake(err(404, 'not-found'))).commit([{ update: 'users/U1/plans/nope', data: { a: 1 } }])), 'not-found');
  assert.equal(await codeOf(open(fake(new Error('ECONNREFUSED'))).commit([{ delete: 'users/U1/gone/x' }])), 'network');
});

test('錯誤的說法：雲端講的話放進來（太長就截短），登入失效的說要重新登入', async () => {
  const msg = async a => { try { await open(fake(a)).getDoc('users/U1'); } catch (e) { return e.message; } };
  assert.match(await msg(err(400, 'invalid-argument', 'bad path')), /bad path/);
  assert.ok((await msg(err(400, 'invalid-argument', 'x'.repeat(5000)))).length < 300);
  assert.match(await msg(err(401, 'unauthenticated')), /home-gym login/);
  assert.match(await msg({ status: 503, text: 'down' }), /HTTP 503/);
});

test('commit 撞到別的地方同時在改（aborted）：再送一次；還是不行才報錯', async () => {
  const f = fake(err(409, 'aborted'), { json: { ok: true, ids: [], time: 1 } });
  assert.deepEqual(await open(f).commit([{ delete: 'users/U1/gone/x' }]), { written: 1 });
  assert.equal(f.log.length, 2); assert.deepEqual(f.log[0].body, f.log[1].body);
  const g = fake(err(409, 'aborted'));
  assert.equal(await codeOf(open(g).commit([{ delete: 'users/U1/gone/x' }])), 'cloud');
  assert.equal(g.log.length, 2);
  const h = fake(err(403, 'permission-denied'));
  await codeOf(open(h).commit([{ delete: 'users/U1/gone/x' }]));
  assert.equal(h.log.length, 1, '別種錯誤不重送');
});

test('fetchMe：問網站這個通行碼是誰的', async () => {
  const f = fake({ json: { user: { uid: 'U1', email: 'A@Example.com', name: '小安', photo: 'https://x/p.png' } } });
  assert.deepEqual(await S.fetchMe({ site: SITE + '/#/cli', token: TOKEN, fetch: f }), { uid: 'U1', email: 'a@example.com', name: '小安', photo: 'https://x/p.png' });
  assert.equal(f.log[0].url, SITE + '/api/me'); assert.equal(f.log[0].method, 'GET'); assert.equal(f.log[0].headers.authorization, 'Bearer ' + TOKEN);
  const g = fake({ json: { user: null } });
  assert.equal(await S.fetchMe({ site: SITE, fetch: g }), null);
  assert.equal('authorization' in g.log[0].headers, false, '沒有通行碼就不帶');
  assert.equal(await S.fetchMe({ site: SITE, token: 'hgp_dead', fetch: fake(err(401, 'unauthenticated')) }), null);
  assert.equal(await codeOf(S.fetchMe({ site: SITE, fetch: fake({ status: 404, text: '<html>' }) })), 'bad-config');
  assert.equal(await codeOf(S.fetchMe({ site: SITE, fetch: fake({ status: 200, text: '<html>首頁</html>' }) })), 'bad-config');
  assert.equal(await codeOf(S.fetchMe({ site: SITE, fetch: fake({ status: 200, json: { hello: 1 } }) })), 'bad-config');
  assert.equal(await codeOf(S.fetchMe({ site: SITE, fetch: fake(new TypeError('fetch failed')) })), 'network');
});

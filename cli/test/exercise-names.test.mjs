// 動作的名稱（cli/lib/exercise-names.mjs）和它接上去的地方（cli/lib/actions.mjs）的檢查。執行：node --test cli/test/*.test.mjs
// 一、名稱怎麼比、sameAs 怎麼走、同義詞表；二、匯入課表時照名稱對到已有的動作；三、接上動作之後：存課表、記其他名稱、讀的時候算在一起。
// 資料都是假的，放在記憶體裡（下面的 fakeSession）。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as N from '../lib/exercise-names.mjs';
import * as A from '../lib/actions.mjs';
import { docId } from '../lib/store.mjs';

const ex = (id, name, more) => ({ id, name, bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: '2026-11-01T00:00:00.000Z', ...(more || {}) });
const LIB = () => [
  ex('squat', '深蹲', { bodyParts: ['大腿前側'], aliases: ['背蹲舉'] }),
  ex('bs', 'Back Squat', { sameAs: 'squat' }),
  ex('plank', '棒式', { catalogId: 'c-plank' }),
  ex('sit', '椅子坐站', { bodyParts: ['臀部'] }),
];

/* ---------- 名稱怎麼比 ---------- */
test('normName：全形半形、大小寫、空白、標點、括號的符號、臺和台都不影響；括號裡的字留著', () => {
  assert.equal(N.normName(' Ｐｕｓｈ－Ｕｐ '), 'pushup');
  assert.equal(N.normName('push up'), N.normName('Push-Up'));
  assert.equal(N.normName('臺灣式 深蹲'), N.normName('台灣式深蹲'));
  assert.equal(N.normName('椅子深蹲（測試）'), '椅子深蹲測試');
  assert.notEqual(N.normName('椅子深蹲（測試）'), N.normName('椅子深蹲'));
  assert.equal(N.normName('坐到站・慢'), '坐到站慢');
  assert.equal(N.normName(null), '');
  assert.equal(N.normName('  （）  '), '');
});

test('canonId：順著 sameAs 走到底；指到不存在的停在原地；繞成一圈當作沒有指', () => {
  const lib = [ex('a', 'A', { sameAs: 'b' }), ex('b', 'B', { sameAs: 'c' }), ex('c', 'C'), ex('d', 'D', { sameAs: 'gone' }), ex('x', 'X', { sameAs: 'y' }), ex('y', 'Y', { sameAs: 'x' }), ex('z', 'Z', { sameAs: 'x' }), ex('self', 'S', { sameAs: 'self' })];
  assert.equal(N.canonId('a', lib), 'c');
  assert.equal(N.canonId('b', lib), 'c');
  assert.equal(N.canonId('c', lib), 'c');
  assert.equal(N.canonId('d', lib), 'd');
  assert.equal(N.canonId('x', lib), 'x');
  assert.equal(N.canonId('y', lib), 'y');
  assert.equal(N.canonId('z', lib), 'z');
  assert.equal(N.canonId('self', lib), 'self');
  assert.equal(N.canonId('not-there', lib), 'not-there');
  assert.equal(N.canonId('a', new Map(lib.map(e => [e.id, e]))), 'c', 'Map 也可以');
  assert.equal(N.canonId('a', Object.fromEntries(lib.map(e => [e.id, e]))), 'c', '物件也可以');
});

test('findByName：本名或其他名稱；一模一樣的本名優先；同名時先拿沒有指到別人的', () => {
  const lib = LIB();
  assert.equal(N.findByName('深蹲', lib).id, 'squat');
  assert.equal(N.findByName(' 深 蹲 ', lib).id, 'squat');
  assert.equal(N.findByName('背蹲舉', lib).id, 'squat');
  assert.deepEqual(N.matchByName('背蹲舉', lib).by, 'alias');
  assert.deepEqual(N.matchByName('back  squat', lib), { exercise: lib[1], by: 'name' });
  assert.equal(N.findByName('沒有的', lib), null);
  assert.equal(N.findByName('', lib), null);
  const twins = [ex('old', '橋式', { sameAs: 'new' }), ex('new', '橋式'), ex('other', '臀橋', { aliases: ['橋式'] })];
  assert.equal(N.findByName('橋式', twins).id, 'new');
  assert.equal(N.findByName('橋 式', [ex('p1', '橋 式'), ex('p2', '橋式')]).id, 'p1', '一模一樣的先');
});

test('similarTo：照同義詞表提醒可能是同一個動作；名稱已經對得上的不算；算在別人底下的回它底下的本尊', () => {
  const lib = LIB();
  assert.deepEqual(N.similarTo('槓鈴深蹲', lib), [{ id: 'squat', name: '深蹲' }]);
  assert.deepEqual(N.similarTo('平板支撐', lib), [{ id: 'plank', name: '棒式' }]);
  assert.deepEqual(N.similarTo('Sit-to-Stand', lib), [{ id: 'sit', name: '椅子坐站' }]);
  assert.deepEqual(N.similarTo('深蹲', lib), [], '本來就是它的名稱');
  assert.deepEqual(N.similarTo('徒手深蹲', lib), [], '徒手的和扛槓鈴的不是同一組');
  assert.deepEqual(N.similarTo('伏地挺身', lib), []);
  assert.deepEqual(N.similarTo('不在表上的動作', lib), []);
  assert.deepEqual(N.similarTo('barbell squat', [ex('bs', 'Back Squat', { sameAs: 'squat' }), ex('squat', '我的腿部動作')]), [{ id: 'squat', name: '我的腿部動作' }]);
});

test('同義詞表：幾十組，每一組至少兩個名稱，一個名稱只在一組裡，中文英文都有', () => {
  const groups = N.synonymGroups(), where = new Map();
  assert.ok(groups.length >= 36 && groups.length <= 130, String(groups.length));
  groups.forEach((g, i) => {
    assert.ok(g.length >= 2, g.join('／'));
    assert.ok(g.some(n => /[一-鿿]/.test(n)) && g.some(n => /^[a-z ]+$/.test(n)), g.join('／'));
    for (const n of g) { const k = N.normName(n); assert.ok(k, n); assert.ok(!where.has(k) || where.get(k) === i, `「${n}」出現在兩組`); where.set(k, i); }
  });
  const same = (a, b) => where.get(N.normName(a)) === where.get(N.normName(b)) && where.has(N.normName(a));
  assert.ok(same('深蹲', '背蹲舉') && same('槓鈴深蹲', 'back squat') && same('硬舉', 'deadlift') && same('臥推', 'bench press') && same('伏地挺身', '掌上壓') && same('掌上壓', 'Push-up'));
  assert.ok(same('棒式', '平板支撐') && same('平板支撐', 'plank') && same('橋式', '臀橋') && same('臀橋', 'glute bridge') && same('坐到站', '椅子深蹲') && same('椅子深蹲', 'sit-to-stand'));
  assert.ok(!same('深蹲', '徒手深蹲') && !same('伏地挺身', '跪姿伏地挺身') && !same('橋式', '臀推') && !same('引體向上', '反手引體向上'));
});

test('withAliases：已經有的、跟本名一樣的、太長的、超過 20 個的不加；沒有變就是原本那個物件', () => {
  const e = ex('squat', '深蹲', { aliases: ['背蹲舉'] });
  assert.equal(N.withAliases(e, ['背 蹲舉', '深蹲', '', '長'.repeat(61)]), e);
  const n = N.withAliases(e, ['Back Squat', 'back squat', '槓鈴深蹲']);
  assert.deepEqual(n.aliases, ['背蹲舉', 'Back Squat', '槓鈴深蹲']);
  assert.deepEqual(e.aliases, ['背蹲舉'], '原本的不會被改到');
  assert.equal(N.withAliases(ex('a', 'A'), Array.from({ length: 30 }, (_, i) => '名稱' + i)).aliases.length, 20);
});

test('idFromName：英文名稱照字拼，其他的用名稱算出固定的代號；撞到已經有的就加號碼', () => {
  assert.equal(N.idFromName('Wall Push-up'), 'wall-push-up');
  assert.equal(N.idFromName('椅子坐站'), N.idFromName(' 椅子 坐站 '));
  assert.match(N.idFromName('椅子坐站'), /^ex-[a-z0-9]{7}$/);
  assert.notEqual(N.idFromName('椅子坐站'), N.idFromName('扶牆伏地挺身'));
  assert.equal(N.idFromName('Squat', new Set(['squat', 'squat-2'])), 'squat-3');
  assert.match(N.idFromName('X'), /^ex-/);
  for (const n of ['Wall Push-up', '椅子坐站', '(a b)', '3 分鐘走路', 'é']) assert.match(N.idFromName(n), /^[a-z0-9][a-z0-9_-]*$/, n);
});

/* ---------- 匯入課表時照名稱對 ---------- */
const item = (exerciseId, more) => ({ exerciseId, sets: 2, reps: 8, ...(more || {}) });
test('resolvePlanExercises：沒有東西要對的課表原封不動', () => {
  const raw = { title: 't', exercises: [{ id: 'squat' }, { id: 'new-move', name: '新動作', bodyParts: ['腿'] }], sessions: [{ title: 'A', items: [item('squat'), item('new-move'), item('sit')] }] };
  const r = N.resolvePlanExercises(raw, LIB());
  assert.equal(r.plan, raw);
  assert.deepEqual([r.matched, r.created, r.similar, [...r.aliases], r.bare, r.unresolved], [[], [{ id: 'new-move', name: '新動作', key: N.ownKey('新動作') }], [], [], [], []]);
  for (const junk of [null, 'x', [], 5]) assert.equal(N.resolvePlanExercises(junk, LIB()).plan, junk);
});

test('resolvePlanExercises：id 不在動作庫、名稱（或其他名稱）對得上 → 用原本那個動作，items 跟著換；對到算在別人底下的，用底下的本尊', () => {
  const raw = { title: 't', exercises: [{ id: 'my-squat', name: '背 蹲舉', description: '扛著槓鈴蹲' }, { id: 'chair', name: '椅子坐站' }, { id: 'bsq', name: 'back squat' }],
    sessions: [{ title: 'A', items: [item('my-squat'), item('chair'), item('bsq'), item('My-Squat')] }] };
  const r = N.resolvePlanExercises(raw, LIB());
  assert.deepEqual(r.plan.exercises, [{ id: 'squat', name: '深蹲', description: '扛著槓鈴蹲' }, { id: 'sit', name: '椅子坐站' }]);
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), ['squat', 'sit', 'squat', 'squat']);
  assert.deepEqual(r.matched, [{ given: '背 蹲舉', id: 'squat', name: '深蹲', by: 'alias' }, { given: '椅子坐站', id: 'sit', name: '椅子坐站', by: 'name' }, { given: 'back squat', id: 'squat', name: '深蹲', by: 'name' }]);
  assert.deepEqual([r.created, r.similar, r.bare], [[], [], []]);
  assert.deepEqual(raw.exercises[0], { id: 'my-squat', name: '背 蹲舉', description: '扛著槓鈴蹲' }, '給進來的不會被改到');
});

test('resolvePlanExercises：catalogId 對得上、名稱不一樣 → 用原本那個動作，並把新名稱記成它的其他名稱；名稱一樣就不用記', () => {
  const r = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'front-plank', name: '平板支撐', catalogId: 'c-plank' }], sessions: [{ items: [item('front-plank', { reps: undefined, durationSec: 30 })] }] }, LIB());
  assert.deepEqual(r.matched, [{ given: '平板支撐', id: 'plank', name: '棒式', by: 'catalogId' }]);
  assert.deepEqual([...r.aliases], [['plank', ['平板支撐']]]);
  assert.equal(r.plan.sessions[0].items[0].exerciseId, 'plank');
  const again = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'p2', name: '棒 式', catalogId: 'c-plank' }], sessions: [{ items: [item('p2')] }] }, LIB());
  assert.deepEqual([again.matched[0].by, [...again.aliases]], ['name', []]);
  const noName = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'p3', catalogId: 'c-plank' }], sessions: [{ items: [item('p3')] }] }, LIB());
  assert.deepEqual([noName.matched, [...noName.aliases], noName.plan.exercises], [[{ given: 'p3', id: 'plank', name: '棒式', by: 'catalogId' }], [], [{ id: 'plank', catalogId: 'c-plank', name: '棒式' }]]);
});

test('resolvePlanExercises：定義沒有寫 id → 用名稱對，對不上就給一個 id；items 可以直接寫名稱', () => {
  const raw = { title: 't', exercises: [{ name: '深蹲' }, { name: '彈力帶划船', bodyParts: ['背'] }, { name: 'Wall Push-up' }, { name: '彈力帶 划船' }],
    sessions: [{ title: 'A', items: [item('深蹲'), item('彈力帶划船'), item('Wall Push-up'), item('棒式'), { exercise: '背蹲舉', sets: 1, reps: 5 }, { name: 'Back Squat', sets: 1, reps: 5 }] }] };
  const r = N.resolvePlanExercises(raw, LIB()), band = N.idFromName('彈力帶划船');
  assert.deepEqual(r.plan.exercises, [{ name: '深蹲', id: 'squat' }, { name: '彈力帶划船', bodyParts: ['背'], id: band }, { name: 'Wall Push-up', id: 'wall-push-up' }]);
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), ['squat', band, 'wall-push-up', 'plank', 'squat', 'squat']);
  assert.deepEqual(r.created, [{ id: band, name: '彈力帶划船', key: N.ownKey('彈力帶划船') }, { id: 'wall-push-up', name: 'Wall Push-up', key: N.rowOfName('扶牆伏地挺身').key }], '表裡有的記那一列的 key，沒有的在自己帳號另開一列');
  assert.deepEqual(r.matched.map(m => [m.given, m.id, m.by]), [['深蹲', 'squat', 'name'], ['棒式', 'plank', 'name'], ['背蹲舉', 'squat', 'alias'], ['Back Squat', 'squat', 'name']]);
  assert.deepEqual(r.similar, [{ given: 'Wall Push-up', id: undefined, name: undefined }].slice(1), '動作庫裡沒有同一組的');
});

test('resolvePlanExercises：只寫了名稱、哪裡都沒有定義 → 先照名稱建一個（列在 bare）；寫的是 id 的樣子就留給檢查去說找不到', () => {
  const r = N.resolvePlanExercises({ title: 't', sessions: [{ title: 'A', items: [item('農夫走路'), item('農夫走路'), item('no-such-id'), item('深蹲')] }] }, LIB()), id = N.idFromName('農夫走路');
  assert.deepEqual(r.plan.exercises, [{ id, name: '農夫走路' }]);
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), [id, id, 'no-such-id', 'squat']);
  assert.deepEqual([r.created, r.bare, r.unresolved], [[{ id, name: '農夫走路', key: N.rowOfName('farmer walk').key }], ['農夫走路'], []]);
  const bad = N.resolvePlanExercises({ title: 't', exercises: { nope: 1 }, sessions: [{ items: [item('沒定義的')] }] }, LIB());
  assert.deepEqual([bad.created, bad.plan.exercises, bad.plan.sessions[0].items[0].exerciseId], [[], { nope: 1 }, '沒定義的'], 'exercises 寫錯的時候不幫忙補');
});

test('resolvePlanExercises：對不到、可能是動作庫裡已有動作的名稱不偷偷新建，列出候選（同一列的、名稱互相包含的）；動作庫裡沒有像的就照寫的新建', () => {
  const SQ = N.rowOfName('深蹲').key;
  const r = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'gs', name: '槓鈴深蹲' }, { name: '啞鈴弓箭步' }], sessions: [{ title: 'A', items: [item('gs'), item('啞鈴弓箭步'), item('啞鈴深蹲'), item('啞鈴深蹲')] }] }, LIB());
  assert.deepEqual(r.unresolved, [
    { given: '槓鈴深蹲', candidates: [{ id: 'squat', name: '深蹲', key: SQ }] },
    { given: '啞鈴深蹲', candidates: [{ id: 'squat', name: '深蹲', key: SQ }] },
  ]);
  const lunge = r.created.find(c => c.name === '啞鈴弓箭步');
  assert.ok(lunge && lunge.key === N.ownKey('啞鈴弓箭步'), '只有表裡的「弓箭步」像、動作庫裡沒有像的：照寫的新建，在自己帳號另開一列');
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), ['gs', lunge.id, '啞鈴深蹲', '啞鈴深蹲'], '沒有對到的照原樣（存的時候整份退回）');
  const e = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'x', name: '單腳硬舉' }], sessions: [{ items: [item('x')] }] }, []);
  assert.deepEqual([e.unresolved, e.created.map(c => c.id)], [[], ['x']], '動作庫是空的：不用問');
});

test('resolvePlanExercises：寫了 key → 動作庫裡同一列的那個動作（名稱記成它的其他名稱、補上 key）；動作庫沒有就照那一列建；new 是確定要另一個', () => {
  const SQ = N.rowOfName('深蹲').key, DL = N.rowOfName('deadlift').key;
  let r = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'gs', name: '槓鈴深蹲', key: SQ }, { id: 'dl', key: DL }, { id: 'db', name: '啞鈴深蹲', new: true }],
    sessions: [{ items: [item('gs'), item('dl'), item('db'), item(SQ), item(DL)] }] }, LIB(), { lang: 'ja' });
  assert.deepEqual(r.unresolved, []);
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), ['squat', 'dl', 'db', 'squat', 'dl']);
  assert.deepEqual(r.matched, [{ given: '槓鈴深蹲', id: 'squat', name: '深蹲', by: 'key' }, { given: SQ, id: 'squat', name: '深蹲', by: 'key' }], 'items 直接寫 key 也可以');
  assert.deepEqual([...r.aliases], [['squat', ['槓鈴深蹲']]]);
  assert.deepEqual([...r.keys], [], '深蹲的名稱本來就在那一列，不用另外記');
  assert.deepEqual(r.created, [{ id: 'dl', name: 'デッドリフト', key: DL }, { id: 'db', name: '啞鈴深蹲', key: N.ownKey('啞鈴深蹲') }], '只寫 key 的用那個語言的名稱；new 的在自己帳號另開一列');
  assert.deepEqual(r.plan.exercises, [{ id: 'squat', name: '深蹲', key: SQ }, { id: 'dl', name: 'デッドリフト', key: DL }, { id: 'db', name: '啞鈴深蹲' }], 'new 拿掉了');
  // 動作庫裡的名稱不在表裡、但記著 key 的，也算同一列；寫錯的 key 列在 unresolved
  r = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'a', name: 'Back squat', key: SQ }, { id: 'b', name: '怪動作', key: 'ex_0000000000' }], sessions: [{ items: [item('a'), item('b')] }] }, [ex('mine', '我的蹲', { key: SQ })]);
  assert.deepEqual([r.plan.sessions[0].items[0].exerciseId, [...r.aliases]], ['mine', [['mine', ['Back squat']]]]);
  assert.deepEqual(r.unresolved, [{ given: '怪動作', candidates: [], key: 'ex_0000000000' }]);
  // 照 key 對到、動作庫裡那個原本沒記 key 的（名稱不在表裡、只是本人說是同一個）：補上
  r = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'a', name: '深蹲', key: N.rowOfName('plank').key }], sessions: [{ items: [item('a')] }] }, [ex('p', '我的撐')]);
  assert.deepEqual(r.created.map(c => [c.id, c.key]), [['a', N.rowOfName('plank').key]], '動作庫裡沒有那一列的：照那一列建（名稱照寫的）');
});

test('keyOf、rowByKey、ownKey、candidatesFor', () => {
  const SQ = N.rowOfName('back squat').key;
  assert.match(SQ, N.KEY_OK);
  assert.equal(N.keyOf(ex('a', '背 蹲舉')), SQ);
  assert.equal(N.keyOf(ex('a', '我的', { aliases: ['スクワット'] })), SQ);
  assert.equal(N.keyOf(ex('a', '我的', { key: 'ex_abcdef0123' })), 'ex_abcdef0123');
  assert.equal(N.keyOf(ex('a', '我的', { key: 'bad' })), null);
  assert.deepEqual(N.rowByKey(SQ).ja[0], 'スクワット');
  assert.equal(N.rowByKey('ex_0000000000'), null);
  assert.equal(N.rowName(N.rowByKey(SQ), 'en'), 'squat');
  assert.match(N.ownKey('彈力帶划船'), N.KEY_OK);
  assert.equal(N.ownKey('彈力帶 划船'), N.ownKey('彈力帶划船'));
  assert.notEqual(N.ownKey('彈力帶划船', new Set([N.ownKey('彈力帶划船')])), N.ownKey('彈力帶划船'));
  assert.ok(N.thesaurusRows().every(r => !N.rowByKey(N.ownKey(r.en[0])) || N.ownKey(r.en[0]) !== r.key));
  assert.deepEqual(N.candidatesFor('', LIB()), []);
  assert.deepEqual(N.candidatesFor('平板支撐', LIB()).map(c => c.id || c.key), ['plank', N.rowOfName('side plank').key, N.rowOfName('reverse plank').key], '同一列的（動作庫裡有）排前面，名稱互相包含的那幾列在後面');
  assert.deepEqual(N.candidatesFor('完全不一樣', LIB()), []);
});

test('同義詞表：每一列的 key 不一樣（ex_ 加 10 碼 hex），中文、英文、日文都有，一個名稱只在一列', () => {
  const rows = N.thesaurusRows(), keys = new Set(), where = new Map();
  for (const r of rows) {
    assert.match(r.key, /^ex_[0-9a-f]{10}$/); assert.ok(!keys.has(r.key), r.key); keys.add(r.key);
    assert.ok(r.zh.length && r.en.length && r.ja.length, r.key);
    assert.ok(r.ja.every(n => /[\u3040-\u30ff\u4e00-\u9fff]/.test(n)), r.ja.join('／'));
    for (const n of [...r.zh, ...r.en, ...r.ja]) { const k = N.normName(n); assert.ok(!where.has(k) || where.get(k) === r.key, `「${n}」出現在兩列`); where.set(k, r.key); }
  }
});

test('resolvePlanExercises：兩個定義對到同一個動作只留一個；寫的本來就是動作庫裡的 id 的不動（就算它算在別人底下）', () => {
  const r = N.resolvePlanExercises({ title: 't', exercises: [{ id: 'a1', name: '深蹲' }, { id: 'a2', name: '背蹲舉' }, { id: 'squat', name: '改名' }, { id: 'bs' }], sessions: [{ items: [item('a1'), item('a2'), item('squat'), item('bs')] }] }, LIB());
  assert.deepEqual(r.plan.exercises, [{ id: 'squat', name: '深蹲' }, { id: 'bs' }]);
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), ['squat', 'squat', 'squat', 'bs']);
});

/* ---------- 接上動作：假的雲端 ---------- */
function fakeSession(records = {}, { today = '2026-12-09', meta = {} } = {}) {
  const docs = new Map(), commits = [], reads = [];
  for (const [store, list] of Object.entries(records)) for (const r of list) docs.set(`users/U1/${store}/${docId(r.id)}`, { id: r.id, d: JSON.stringify(r), _u: 1, _s: 1, ...(meta[r.id] || {}) });
  const s = {
    uid: 'U1', name: '小安', email: 'an@example.com', site: '', today: () => today,
    getDoc: async p => (docs.has(p) ? docs.get(p) : null),
    listDocs: async coll => { reads.push(coll.split('/').pop()); return [...docs].filter(([p]) => p.startsWith(coll + '/') && !p.slice(coll.length + 1).includes('/')).map(([p, data]) => ({ id: p.slice(coll.length + 1), data })); },
    query: async () => [],
    commit: async writes => { commits.push(writes); for (const w of writes) { if (w.delete) docs.delete(w.delete); else docs.set(w.set, { ...w.data, _s: 2 }); } return { written: writes.length }; },
    docs, commits, reads,
    all: store => [...docs].filter(([p]) => p.startsWith(`users/U1/${store}/`)).map(([, d]) => JSON.parse(d.d)),
    one: (store, id) => { const d = docs.get(`users/U1/${store}/${docId(id)}`); return d ? JSON.parse(d.d) : null; },
  };
  return s;
}
const paths = c => c.map(w => (w.set ? 'set ' + w.set : 'del ' + w.delete).replace('users/U1/', ''));

test('resolvePlanExercises：items 寫的名稱，先看這份課表自己定義的，再看動作庫；寫得像名稱的先當名稱比，不會直接被當成動作庫裡拼法相近的 id', () => {
  const lib = [ex('back-squat', '背蹲舉'), ex('squat', '深蹲'), ex('barbell-squat', '槓鈴深蹲', { aliases: ['Squat'] })];
  // 課表自己定義了一個新的「Back Squat」：items 寫 Back Squat 指的是它，不是動作庫裡 id 剛好叫 back-squat 的那個（那兩個是不是同一個，只列在 similar 讓本人決定）
  let r = N.resolvePlanExercises({ title: 'x', exercises: [{ name: 'Back Squat', new: true }], sessions: [{ title: 'a', items: [{ exerciseId: 'Back Squat', sets: 1, reps: 5 }] }] }, lib);
  assert.deepEqual([r.created, r.plan.sessions[0].items[0].exerciseId, r.matched], [[{ id: 'back-squat-2', name: 'Back Squat', key: N.ownKey('Back Squat') }], 'back-squat-2', []]);
  assert.deepEqual(N.resolvePlanExercises({ title: 'x', exercises: [{ name: 'Back Squat' }], sessions: [{ title: 'a', items: [{ exerciseId: 'Back Squat', sets: 1, reps: 5 }] }] }, lib).unresolved.map(u => u.given), ['Back Squat'], '沒寫 new 的話先問');
  assert.ok(r.similar.some(x => x.given === 'Back Squat' && x.id === 'squat'), '同一列的三個自動算在「深蹲」底下，提醒的是它');
  // 寫得像名稱的（Squat）：比到記了這個名稱的那個動作（它跟深蹲同一列，用本尊深蹲）；寫得像 id 的（squat）：就是那個 id；名稱比不到的（Back-Squat）才照網頁的規則當成 id
  r = N.resolvePlanExercises({ title: 'x', sessions: [{ title: 'a', items: [{ exerciseId: 'Squat', sets: 1, reps: 5 }, { exerciseId: 'squat', sets: 1, reps: 5 }, { exerciseId: 'Back-Squat', sets: 1, reps: 5 }] }] }, lib);
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), ['squat', 'squat', 'back-squat']);
  assert.deepEqual(r.matched, [{ given: 'Squat', id: 'squat', name: '深蹲', by: 'alias' }]);
  // 標了「分開算」的，照原本的動作
  const lib2 = lib.map(e => (e.id === 'barbell-squat' ? { ...e, apart: true } : e));
  r = N.resolvePlanExercises({ title: 'x', sessions: [{ title: 'a', items: [{ exerciseId: 'Squat', sets: 1, reps: 5 }] }] }, lib2);
  assert.deepEqual(r.plan.sessions[0].items.map(i => i.exerciseId), ['barbell-squat']);
  // 這份課表自己宣告的 id 最優先
  r = N.resolvePlanExercises({ title: 'x', exercises: [{ id: 'squat', name: '深蹲' }, { id: 'new-one', name: 'Squat 2' }], sessions: [{ title: 'a', items: [{ exerciseId: 'new-one', sets: 1, reps: 5 }, { exerciseId: 'squat', sets: 1, reps: 5 }] }] }, lib);
  assert.equal(r.plan.sessions[0].items.map(i => i.exerciseId).join(), 'new-one,squat');
});

test('planAdd：第一次呼叫、沒查過動作庫，動作只給名稱 → 對到已有的動作，只新建真的沒有的；一次寫入；結果說存了什麼', async () => {
  const s = fakeSession({ exercises: LIB() });
  const plan = { schema: 'workout-plan/v1', title: '下週', weekOf: '2026-12-14', exercises: [{ id: 'barbell-back-squat', name: '背蹲舉', bodyParts: ['大腿'] }, { id: 'front-plank', name: '平板支撐', catalogId: 'c-plank' }, { id: 'band-row', name: '彈力帶划船', bodyParts: ['背'], description: '坐著拉。' }, { id: 'goblet', name: '槓鈴深蹲', new: true }],
    sessions: [{ title: '甲', day: 'sat', items: [item('barbell-back-squat', { weightKg: 20 }), item('front-plank', { reps: undefined, durationSec: 30 }), item('band-row'), item('椅子 坐站'), item('goblet')] }] };
  const r = await A.planAdd(s, { plan, dates: [{ date: '2026-12-19' }], done: [{ date: '2026-12-06' }] });
  assert.equal(r.ok, true); assert.equal(r.saved, true);
  assert.deepEqual(r.matched, [{ given: '背蹲舉', id: 'squat', name: '深蹲', by: 'alias' }, { given: '平板支撐', id: 'plank', name: '棒式', by: 'catalogId' }, { given: '椅子 坐站', id: 'sit', name: '椅子坐站', by: 'name' }]);
  assert.deepEqual(r.created, [{ id: 'band-row', name: '彈力帶划船', key: N.ownKey('彈力帶划船') }, { id: 'goblet', name: '槓鈴深蹲', key: N.ownKey('槓鈴深蹲') }]);
  assert.equal(s.one('exercises', 'goblet').key, N.ownKey('槓鈴深蹲'), '新建的動作記著它那一列的 key');
  assert.deepEqual(r.similar, [{ given: '槓鈴深蹲', id: 'squat', name: '深蹲' }]);
  assert.deepEqual(r.exercises, { added: ['band-row', 'goblet'], updated: ['plank'] });
  assert.deepEqual(s.reads, ['exercises', 'plans', 'logs'], '沒有多讀任何東西（排日子要讀的 kv/schedule 是 getDoc）');
  assert.equal(s.commits.length, 1);
  const pid = r.plan.id, lid = s.all('logs')[0].id;
  assert.deepEqual(paths(s.commits[0]), ['set exercises/band-row', 'del gone/exercises_band-row', 'set exercises/goblet', 'del gone/exercises_goblet', 'set exercises/plank', 'del gone/exercises_plank',
    `set plans/${pid}`, `del gone/plans_${pid}`, 'set kv/schedule', `set logs/${lid}`, `del gone/logs_${lid}`]);
  assert.deepEqual(s.all('exercises').map(e => e.id).sort(), ['band-row', 'bs', 'goblet', 'plank', 'sit', 'squat'], '沒有多出 barbell-back-squat、front-plank');
  assert.deepEqual(s.one('exercises', 'plank').aliases, ['平板支撐']);
  assert.equal(s.one('exercises', 'plank').name, '棒式');
  assert.deepEqual(s.one('exercises', 'squat'), LIB()[0], '對到的動作沒有被改');
  assert.deepEqual(s.one('plans', pid).sessions[0].items.map(i => i.exerciseId), ['squat', 'plank', 'band-row', 'sit', 'goblet']);
  assert.deepEqual(s.all('logs')[0].items.map(i => [i.exerciseId, i.name]), [['squat', '深蹲'], ['plank', '棒式'], ['band-row', '彈力帶划船'], ['sit', '椅子坐站'], ['goblet', '槓鈴深蹲']]);
  assert.deepEqual(r.scheduled, [['2026-12-19', '甲']]); assert.deepEqual(r.recorded, [['2026-12-06', '甲']]);
  // 同一份再存一次：取代原本那一份，動作庫不再變
  const again = await A.planAdd(s, { plan });
  assert.deepEqual([again.replaced, again.exercises, again.created, s.commits[1].length], [true, { added: [], updated: [] }, [], 2]);
  assert.deepEqual(again.matched.map(m => [m.given, m.id, m.by]), [['背蹲舉', 'squat', 'alias'], ['平板支撐', 'plank', 'alias'], ['椅子 坐站', 'sit', 'name']], '平板支撐這次是用上次記下的其他名稱對到的；id 本來就在動作庫裡的不用列');
});

test('planAdd：只檢查（dryRun）也照名稱對，說明白沒有存；只寫名稱、沒有定義的會提醒；寫錯的課表照原本的訊息退回', async () => {
  const s = fakeSession({ exercises: LIB() });
  const r = await A.planAdd(s, { plan: { title: '只有名稱', weekOf: '2026-12-14', sessions: [{ title: '甲', items: [item('深蹲'), item('農夫走路')] }] }, dryRun: true });
  assert.deepEqual([r.ok, r.saved, r.dryRun, s.commits.length], [true, false, true, 0]);
  assert.deepEqual(r.matched, [{ given: '深蹲', id: 'squat', name: '深蹲', by: 'name' }]);
  assert.deepEqual(r.created, [{ id: N.idFromName('農夫走路'), name: '農夫走路', key: N.rowOfName('農夫走路').key }]);
  assert.ok(r.warnings.some(w => w.includes('「農夫走路」只有名稱')));
  await assert.rejects(A.planAdd(s, { plan: { title: 'x', weekOf: '2026-12-14', sessions: [{ title: '甲', items: [item('no-such-id')] }] } }), e => e.code === 'invalid' && e.details.some(d => d.includes('找不到動作 "no-such-id"')));
  assert.equal(s.commits.length, 0);
});

test('planAdd：真的存只有名稱的動作時，建出來的動作跟網頁匯入的長得一樣（欄位齊全，只是空的）', async () => {
  const s = fakeSession({ exercises: LIB() });
  const r = await A.planAdd(s, { plan: { title: '只有名稱', weekOf: '2026-12-14', sessions: [{ title: '甲', items: [item('農夫走路')] }] } });
  const id = N.idFromName('農夫走路'), e = s.one('exercises', id);
  assert.deepEqual(r.created, [{ id, name: '農夫走路', key: N.rowOfName('農夫走路').key }]);
  assert.deepEqual({ ...e, createdAt: '' }, { id, name: '農夫走路', bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: '', key: N.rowOfName('農夫走路').key });
});

test('exerciseAlias：加名稱、拿掉名稱；只改那個動作那一筆；照片的記號留著；沒有變就不寫', async () => {
  const s = fakeSession({ exercises: LIB() }, { meta: { squat: { nophoto: true } } });
  let r = await A.exerciseAlias(s, { exercise: '深蹲', add: ['Back Squat（槓鈴）', '背 蹲舉', '深蹲', ' 後蹲舉 '] });
  assert.deepEqual(r, { ok: true, changed: true, exercise: { id: 'squat', name: '深蹲', aliases: ['背蹲舉', 'Back Squat（槓鈴）', '後蹲舉'] }, added: ['Back Squat（槓鈴）', '後蹲舉'] });
  assert.deepEqual(paths(s.commits[0]), ['set exercises/squat', 'del gone/exercises_squat']);
  assert.equal(s.docs.get('users/U1/exercises/squat').nophoto, true);
  assert.deepEqual(s.one('exercises', 'squat'), { ...LIB()[0], aliases: ['背蹲舉', 'Back Squat（槓鈴）', '後蹲舉'] });
  r = await A.exerciseAlias(s, { exercise: '後蹲舉', add: ['back squat'] });   // 用其他名稱找得到它；Back Squat 是另一個動作的本名，但那個動作已經算在它底下了
  assert.deepEqual([r.changed, s.commits.length], [false, 1]);
  r = await A.exerciseAlias(s, { exercise: 'squat', remove: ['背蹲舉', '沒有的'], add: ['頸後深蹲'] });
  assert.deepEqual([r.exercise.aliases, r.removed, r.added], [['Back Squat（槓鈴）', '後蹲舉', '頸後深蹲'], ['背蹲舉'], ['頸後深蹲']]);
  r = await A.exerciseAlias(s, { exercise: 'squat', remove: ['Back Squat（槓鈴）', '後蹲舉', '頸後深蹲'] });
  assert.deepEqual(r.exercise, { id: 'squat', name: '深蹲' });
  assert.ok(!('aliases' in s.one('exercises', 'squat')));
});

test('exerciseAlias：說兩個動作是同一個（sameAs）和改回來；不會繞成一圈；指到的是最底下的本尊', async () => {
  const s = fakeSession({ exercises: [...LIB(), ex('goblet', '高腳杯深蹲')] });
  let r = await A.exerciseAlias(s, { exercise: 'goblet', sameAs: 'Back Squat' });
  assert.deepEqual(r.exercise, { id: 'goblet', name: '高腳杯深蹲', sameAs: { id: 'squat', name: '深蹲' } });
  assert.equal(s.one('exercises', 'goblet').sameAs, 'squat', '指到最底下的那個，不是中間的');
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', sameAs: 'goblet' }), e => e.code === 'invalid' && /已經算在/.test(e.message));
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', sameAs: '深蹲' }), e => e.code === 'invalid');
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', sameAs: '沒有的動作' }), e => e.code === 'not-found' && e.message.includes('深蹲（squat）'));
  r = await A.exerciseAlias(s, { exercise: '高腳杯深蹲', notSame: true });
  assert.deepEqual([r.changed, r.exercise], [true, { id: 'goblet', name: '高腳杯深蹲' }]);
  assert.ok(!('sameAs' in s.one('exercises', 'goblet')));
  assert.deepEqual(s.commits.map(c => paths(c)), [['set exercises/goblet', 'del gone/exercises_goblet'], ['set exercises/goblet', 'del gone/exercises_goblet']]);
});

test('exerciseAlias：別的動作已經用的名稱不收（並說怎麼把兩個算成同一個）；太多、太長、什麼都沒給、找不到都說清楚，而且什麼都不寫', async () => {
  const s = fakeSession({ exercises: LIB() });
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', add: ['棒式'] }), e => e.code === 'invalid' && e.message.includes('棒式') && e.message.includes('same_as'));
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', add: ['棒式'] }, { cli: true }), e => e.message.includes('home-gym exercises alias plank --same-as squat'));
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', add: ['長'.repeat(61)] }), e => e.code === 'usage');
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', add: Array.from({ length: 21 }, (_, i) => 'n' + i) }), e => e.code === 'usage');
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', add: Array.from({ length: 20 }, (_, i) => '別名' + i) }), e => e.code === 'invalid' && /最多 20 個/.test(e.message));
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat' }), e => e.code === 'usage');
  await assert.rejects(A.exerciseAlias(s, { exercise: '', add: ['x'] }), e => e.code === 'usage');
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', add: 'x' }), e => e.code === 'usage');
  await assert.rejects(A.exerciseAlias(s, { exercise: 'squat', sameAs: 'plank', notSame: true }), e => e.code === 'usage');
  await assert.rejects(A.exerciseAlias(s, { exercise: '沒有的', add: ['x'] }), e => e.code === 'not-found');
  assert.equal(s.commits.length, 0);
});

/* ---------- 讀的時候算在一起 ---------- */
const set = (reps, weightKg) => ({ startedAt: '', endedAt: '', elapsedSec: 0, reps, durationSec: null, weightKg });
const logOf = (id, date, items) => ({ id, planId: 'p1', sessionId: 's1', planTitle: '本週', sessionTitle: '下肢', date, startedAt: date + 'T04:00:00.000Z', endedAt: date + 'T04:30:00.000Z', status: 'done', note: '', cursor: 0,
  items: items.map(([exerciseId, name, sets]) => ({ exerciseId, name, bodyParts: [], planned: { sets: sets.length, reps: 8, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, done: true, skipped: false, sets, note: '', videoIds: [] })) });
const DATA = () => ({
  exercises: LIB(),
  plans: [{ id: 'p1', title: '本週', weekOf: '2026-12-07', notes: '', importedAt: '2026-12-07T00:00:00.000Z', sessions: [{ id: 's1', title: '下肢', day: 'wed', items: [{ exerciseId: 'bs', sets: 2, reps: 8, durationSec: null, perSide: false, weightKg: 20, restSec: 60, note: '' }, { exerciseId: 'sit', sets: 2, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' }] }] }],
  logs: [logOf('l1', '2026-12-02', [['squat', '深蹲', [set(8, 30), set(8, 30)]], ['sit', '椅子坐站', [set(10, 0)]]]), logOf('l2', '2026-12-09', [['bs', 'Back Squat', [set(5, 40), set(5, 40)]]])],
});

test('動作庫：算在別人底下的不另外列，收在那個動作的 same 裡；其他名稱列在 aliases；沒有的動作不多出欄位', async () => {
  const r = await A.exercises(fakeSession(DATA()));
  assert.equal(r.count, 3);
  assert.deepEqual(r.exercises.map(e => e.id).sort(), ['plank', 'sit', 'squat']);
  assert.deepEqual(r.exercises.find(e => e.id === 'squat'), { id: 'squat', name: '深蹲', key: N.rowOfName('深蹲').key, aliases: ['背蹲舉'], same: [{ id: 'bs', name: 'Back Squat' }], bodyParts: ['大腿前側'] });
  assert.deepEqual(r.exercises.find(e => e.id === 'plank'), { id: 'plank', name: '棒式', key: N.rowOfName('棒式').key, catalogId: 'c-plank' });
});

test('紀錄、某一天、整理、個人最佳：算在同一個動作底下，原本記的名稱留在 loggedAs；課表和紀錄本身沒有被改', async () => {
  const s = fakeSession(DATA()), before = JSON.stringify([...s.docs]);
  const lg = await A.logs(s, { all: true });
  assert.deepEqual(lg.logs.map(l => l.items.map(i => [i.exerciseId, i.name, i.loggedAs])), [[['squat', '深蹲', undefined], ['sit', '椅子坐站', undefined]], [['squat', '深蹲', 'Back Squat']]]);
  assert.match((await A.logsText(s, { all: true })).text, /- squat 深蹲：計畫 2 組 × 8 下；實際 2 組：5、5 下・40 公斤/);
  s.docs.set('users/U1/kv/schedule', { id: 'schedule', d: JSON.stringify({ '2026-12-09': { planId: 'p1', sessionId: 's1' } }), _u: 1 });
  const d = await A.day(s, {});
  assert.deepEqual(d.planned.items.map(i => [i.exerciseId, i.name]), [['squat', '深蹲'], ['sit', '椅子坐站']]);
  assert.deepEqual(d.logs[0].items.map(i => [i.exerciseId, i.name, i.loggedAs]), [['squat', '深蹲', 'Back Squat']]);
  const sm = await A.summary(s, { weeks: 2 });
  assert.deepEqual(sm.exercises.map(e => [e.exerciseId, e.name, e.times, e.lastDate]), [['squat', '深蹲', 2, '2026-12-09'], ['sit', '椅子坐站', 1, '2026-12-02']]);
  const b = await A.bests(s, {});
  assert.deepEqual(b.strength.map(x => [x.exerciseId, x.name, x.text, x.date, x.logId]).sort(), [['sit', '椅子坐站', '10 下', '2026-12-02', 'l1'], ['squat', '深蹲', '40 公斤 × 5 下', '2026-12-09', 'l2']]);
  const show = await A.planShow(s, { plan: '本週' }), v1 = await A.planShow(s, { plan: '本週', v1: true });
  assert.deepEqual(show.sessions[0].items.map(i => [i.exerciseId, i.name]), [['squat', '深蹲'], ['sit', '椅子坐站']]);
  assert.deepEqual(v1.sessions[0].items.map(i => i.exerciseId), ['bs', 'sit'], '轉回可以匯入的格式時照原本存的');
  s.docs.delete('users/U1/kv/schedule');
  assert.equal(JSON.stringify([...s.docs]), before);
  assert.equal(s.commits.length, 0);
});

test('沒有人指到別人、同一列的也標了「分開算」的時候，讀出來的跟原本一模一樣（同一批物件，沒有 loggedAs），個人最佳也分開比', async () => {
  const data = DATA(); data.exercises = data.exercises.map(e => { const { sameAs, ...rest } = e; return e.id === 'bs' ? { ...rest, apart: true } : rest; });
  const s = fakeSession(data), lg = await A.logs(s, { all: true });
  assert.deepEqual(lg.logs.map(l => l.items.map(i => [i.exerciseId, i.name, 'loggedAs' in i])), [[['squat', '深蹲', false], ['sit', '椅子坐站', false]], [['bs', 'Back Squat', false]]]);
  assert.equal(N.canonLogs(data.logs, data.exercises), data.logs);
  assert.equal(N.canonPlan(data.plans[0], data.exercises), data.plans[0]);
  assert.equal((await A.exercises(s)).count, 4);
  assert.equal((await A.bests(s, {})).strength.length, 3);
});

test('同義詞表同一列的動作（深蹲、Back Squat）沒標也自動算在一起：紀錄算在本尊上、原本的名稱留在 loggedAs，動作庫只列一個，個人最佳一起比', async () => {
  const data = DATA(); data.exercises = data.exercises.map(e => { const { sameAs, ...rest } = e; return rest; });
  const s = fakeSession(data), lg = await A.logs(s, { all: true });
  assert.deepEqual(lg.logs.map(l => l.items.map(i => [i.exerciseId, i.name, i.loggedAs || null])), [[['squat', '深蹲', null], ['sit', '椅子坐站', null]], [['squat', '深蹲', 'Back Squat']]]);
  assert.equal(N.anyGrouped(data.exercises), true);
  assert.equal(N.canonId('bs', data.exercises), 'squat');
  const r = await A.exercises(s);
  assert.equal(r.count, 3);
  assert.deepEqual(r.exercises.find(e => e.id === 'squat').same, [{ id: 'bs', name: 'Back Squat' }]);
  const b = await A.bests(s, {});
  assert.deepEqual(b.strength.map(x => [x.exerciseId, x.name, x.text, x.date, x.logId]).sort(), [['sit', '椅子坐站', '10 下', '2026-12-02', 'l1'], ['squat', '深蹲', '40 公斤 × 5 下', '2026-12-09', 'l2']]);
});

test('給 AI 的說明：算在別人底下的動作不單獨列，紀錄算在本尊上，最後多一段哪些名稱是同一個動作；沒有其他名稱的人沒有那一段', async () => {
  const t = (await A.guide(fakeSession(DATA()), {})).text;
  assert.ok(t.includes('- squat｜深蹲｜大腿前側') && !t.includes('- bs｜Back Squat'));
  assert.ok(t.includes('  - squat 深蹲：計畫 2 組 × 8 下；實際 2 組：5、5 下・40 公斤'));
  assert.ok(t.endsWith('## 同一個動作的其他名稱\n\n下面每一行的名稱指的都是同一個動作。課表裡用哪一個名稱都會對到它，id 請用最前面的那個。\n\n- squat｜深蹲：背蹲舉、Back Squat'));
  const plain = (await A.guide(fakeSession({ exercises: [ex('sit', '椅子坐站')] }), {})).text;
  assert.ok(!plain.includes('其他名稱') && plain.includes('- sit｜椅子坐站'));
});

test('logNote：動作可以寫其他名稱，或它底下那個本尊的 id／名稱；紀錄裡直接對得上的時候不多讀動作庫', async () => {
  const s = fakeSession(DATA());
  let r = await A.logNote(s, { date: '2026-12-09', items: [{ exercise: 'Back Squat', note: '最後一組很重' }] });
  assert.deepEqual([r.changed, r.items, s.reads], [true, [{ exerciseId: 'bs', name: 'Back Squat', note: '最後一組很重' }], ['logs']]);
  r = await A.logNote(s, { date: '2026-12-09', items: [{ exercise: '背蹲舉', note: '下次加 2.5 公斤' }, { exercise: 'squat', note: '膝蓋對腳尖' }] });
  assert.deepEqual(r.items, [{ exerciseId: 'bs', name: 'Back Squat', note: '最後一組很重\n下次加 2.5 公斤\n膝蓋對腳尖' }]);
  assert.deepEqual(s.reads, ['logs', 'logs', 'exercises']);
  await assert.rejects(A.logNote(s, { date: '2026-12-09', items: [{ exercise: '棒式', note: 'x' }] }), e => e.code === 'not-found' && e.message.includes('Back Squat（bs）'));
  await assert.rejects(A.logNote(s, { date: '2026-12-09', items: [{ exercise: '沒有的', note: 'x' }] }), e => e.code === 'not-found');
});

test('bestGroupOf：照同義詞表的列；先找本尊（sameAs），動作庫沒有的看名稱，都沒有就是動作自己', () => {
  const lib = [{ id: 'squat', name: '深蹲' }, { id: 'bs', name: 'Back Squat' }, { id: 'mine', name: '我的深蹲', sameAs: 'squat' }, { id: 'odd', name: '奇怪的動作' }, { id: 'own', name: '自創', key: 'ex_0123456789' }];
  const g = N.bestGroupOf(lib);
  assert.equal(g('squat', '深蹲'), 'ex_41a4ea47d3');
  assert.equal(g('bs', 'Back Squat'), 'ex_41a4ea47d3');
  assert.equal(g('mine', '我的深蹲'), 'ex_41a4ea47d3');
  assert.equal(g('odd', '奇怪的動作'), 'odd');
  assert.equal(g('own', '自創'), 'ex_0123456789');
  assert.equal(g('gone', '背蹲舉'), 'ex_41a4ea47d3');
  assert.equal(g('gone', '沒有這個'), 'gone');
});

test('這個檔案不用 Node 專有的東西，也不從別的檔案拿東西', () => {
  const src = readFileSync(new URL('../lib/exercise-names.mjs', import.meta.url), 'utf8');
  assert.deepEqual([...src.matchAll(/^import .* from '([^']+)';$/gm)].map(m => m[1]), []);
  assert.ok(!/\b(process|require|Buffer|__dirname)\b|node:/.test(src));
  assert.deepEqual(Object.keys(N).sort(), ['KEY_OK', 'MAX_ALIASES', 'MAX_NAME', 'aliasesOf', 'anyGrouped', 'baseName', 'bestGroupOf', 'candidatesFor', 'canonId', 'canonLogs', 'canonPlan', 'combinedParts', 'exercisesWithKey', 'findByName', 'hasName', 'idFromName', 'keyOf', 'libraryGroups', 'matchByName', 'normName', 'otherNamesText', 'ownKey', 'resolvePlanExercises', 'rowByKey', 'rowName', 'rowOfName', 'similarTo', 'synonymGroups', 'thesaurusRows', 'withAliases']);
});

/* ---------- 示範影片（YouTube） ---------- */
test('exerciseDemo：設好一支影片（只播一段）、換一段、拿掉；只改那個動作那一筆；照片的記號留著；沒有變就不寫', async () => {
  const s = fakeSession({ exercises: [...LIB(), ex('yt-zyxwvutsrqp', '坐著的 HIIT', { follow: { as: 'hiit' }, yt: { id: 'ZyXwVuTsRqP' } })] }, { meta: { squat: { nophoto: true } } });
  let r = await A.exerciseDemo(s, { exercise: '背蹲舉', url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK&t=12', to: '0:47' });
  assert.deepEqual(r, { ok: true, changed: true, exercise: { id: 'squat', name: '深蹲', demo: { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', from: 12, to: 47 } } });
  assert.deepEqual(paths(s.commits[0]), ['set exercises/squat', 'del gone/exercises_squat']);
  assert.equal(s.docs.get('users/U1/exercises/squat').nophoto, true);
  assert.deepEqual(s.one('exercises', 'squat'), { ...LIB()[0], yt: { id: 'AbCdEfGhIjK', from: 12, to: 47 } });
  r = await A.exerciseDemo(s, { exercise: 'squat', url: 'AbCdEfGhIjK', from: 12, to: 47 });
  assert.deepEqual([r.changed, s.commits.length], [false, 1]);
  r = await A.exerciseDemo(s, { exercise: 'squat', url: 'https://youtu.be/AbCdEfGhIjK' });
  assert.deepEqual(r.exercise.demo, { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK' });
  r = await A.exerciseDemo(s, { exercise: 'squat', clear: true });
  assert.deepEqual([r.changed, r.exercise.demo], [true, null]);
  assert.ok(!('yt' in s.one('exercises', 'squat')));
  const n = s.commits.length;
  await assert.rejects(A.exerciseDemo(s, { exercise: 'squat', url: 'https://www.youtube.com/@channel' }), e => e.code === 'invalid' && /不是一支 YouTube 影片的網址/.test(e.message));
  await assert.rejects(A.exerciseDemo(s, { exercise: 'squat', url: 'AbCdEfGhIjK', from: 50, to: 40 }), e => e.code === 'invalid');
  await assert.rejects(A.exerciseDemo(s, { exercise: 'squat', url: 'AbCdEfGhIjK', from: 'abc' }), e => e.code === 'usage');
  await assert.rejects(A.exerciseDemo(s, { exercise: 'squat' }), e => e.code === 'usage');
  await assert.rejects(A.exerciseDemo(s, { exercise: 'squat', url: 'AbCdEfGhIjK', clear: true }), e => e.code === 'usage');
  await assert.rejects(A.exerciseDemo(s, { exercise: '沒有的', url: 'AbCdEfGhIjK' }), e => e.code === 'not-found');
  await assert.rejects(A.exerciseDemo(s, { exercise: '坐著的 HIIT', url: 'AbCdEfGhIjK' }), e => e.code === 'invalid' && /跟著影片做/.test(e.message));
  assert.equal(s.commits.length, n, '不對的時候什麼都不寫');
  // 動作清單：示範影片和「跟著影片做」都列出來
  const out = (await A.exercises(fakeSession({ exercises: [ex('sit', '椅子坐站', { yt: { id: 'AbCdEfGhIjK', from: 12, to: 47, title: '正確姿勢' } }), ex('yt-zyxwvutsrqp', '坐著的 HIIT', { follow: { as: 'hiit' }, yt: { id: 'ZyXwVuTsRqP' } })] }))).exercises;
  assert.deepEqual(out.map(e => [e.id, e.youtube, e.followAs]), [['yt-zyxwvutsrqp', { url: 'https://www.youtube.com/watch?v=ZyXwVuTsRqP' }, 'hiit'], ['sit', { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', title: '正確姿勢', from: 12, to: 47 }, undefined]]);
});

/* ---------- 動作說明的分段 ---------- */
test('exerciseGuide：補上發力方向、要點、常見錯誤、呼吸；給的清單整份換掉；clear 拿掉；只改那個動作那一筆；沒有變就不寫；動作清單列出來', async () => {
  const s = fakeSession({ exercises: LIB() });
  let r = await A.exerciseGuide(s, { exercise: '背蹲舉', force: ' 往下坐  再站起來 ', cues: ['膝蓋對準腳尖', '', '背打直'], mistakes: ['膝蓋往內夾'], breathing: '下去吸氣、上來吐氣' });
  assert.deepEqual(r, { ok: true, changed: true, exercise: { id: 'squat', name: '深蹲', force: '往下坐 再站起來', cues: ['膝蓋對準腳尖', '背打直'], mistakes: ['膝蓋往內夾'], breathing: '下去吸氣、上來吐氣' } });
  assert.deepEqual(paths(s.commits[0]), ['set exercises/squat', 'del gone/exercises_squat']);
  r = await A.exerciseGuide(s, { exercise: 'squat', mistakes: ['膝蓋往內夾'] });
  assert.deepEqual([r.changed, s.commits.length], [false, 1]);
  r = await A.exerciseGuide(s, { exercise: 'squat', clear: ['breathing', 'force'], mistakes: ['腳跟離地'] });
  assert.deepEqual(r.exercise, { id: 'squat', name: '深蹲', cues: ['膝蓋對準腳尖', '背打直'], mistakes: ['腳跟離地'] });
  assert.ok(!('force' in s.one('exercises', 'squat')) && !('breathing' in s.one('exercises', 'squat')));
  const n = s.commits.length;
  await assert.rejects(A.exerciseGuide(s, { exercise: 'squat' }), e => e.code === 'usage');
  await assert.rejects(A.exerciseGuide(s, { exercise: 'squat', clear: ['steps'] }), e => e.code === 'usage');
  await assert.rejects(A.exerciseGuide(s, { exercise: 'squat', force: 'x', clear: 'force' }), e => e.code === 'usage');
  await assert.rejects(A.exerciseGuide(s, { exercise: 'squat', force: 'x'.repeat(201) }), e => e.code === 'invalid');
  await assert.rejects(A.exerciseGuide(s, { exercise: 'squat', cues: Array.from({ length: 11 }, (_, i) => String(i)) }), e => e.code === 'invalid');
  await assert.rejects(A.exerciseGuide(s, { exercise: '沒有的', force: 'x' }), e => e.code === 'not-found');
  assert.equal(s.commits.length, n, '不對的時候什麼都不寫');
  const out = (await A.exercises(s)).exercises.find(e => e.id === 'squat');
  assert.deepEqual([out.force, out.cues, out.mistakes, out.breathing], [undefined, ['膝蓋對準腳尖', '背打直'], ['腳跟離地'], undefined]);
});

/* ---------- 名稱後面多寫的、好幾個動作寫在一起的、同一列自動算在一起 ---------- */
test('baseName：拿掉後面的 max、easy max、3RM、重量、組數；不會動到 arm、climax 這種字', () => {
  const t = ['深蹲 max', '相撲硬舉 easy max (205kg)', '臥推 3RM', '前蹲舉 5x5', '深蹲 3x5@100kg', '硬舉 200kg', 'スクワット MAX', 'bench press max', 'Arm', 'climax', 'MAX', '深蹲'];
  assert.deepEqual(t.map(N.baseName), ['深蹲', '相撲硬舉', '臥推', '前蹲舉', '深蹲', '硬舉', 'スクワット', 'bench press', 'Arm', 'climax', 'MAX', '深蹲']);
});

test('「深蹲 max」「臥推 3RM」：對到動作庫裡的深蹲、臥推，也分在同一列', () => {
  const lib = [ex('squat', '深蹲'), ex('bench', '臥推')];
  assert.equal(N.findByName('深蹲 max', lib).id, 'squat');
  assert.equal(N.findByName('臥推 3RM', lib).id, 'bench');
  assert.equal(N.keyOf({ name: '深蹲 max' }), N.rowOfName('深蹲').key);
  const r = N.resolvePlanExercises({ title: 'x', exercises: [{ id: 'squat-max', name: '深蹲 max' }], sessions: [{ title: 'a', items: [{ exerciseId: 'squat-max', sets: 1, reps: 1 }] }] }, lib);
  assert.deepEqual([r.unresolved, r.created, r.plan.sessions[0].items[0].exerciseId], [[], [], 'squat']);
});

test('同一列自動算在一起：本尊是名稱在表裡最前面的；多寫了 max 的排後面；本人指過去的優先；分開算的不算進去', () => {
  const lib = [ex('a', '背蹲舉', { createdAt: '2020-01-01' }), ex('b', '深蹲 max', { createdAt: '2020-01-02' }), ex('c', '深蹲', { createdAt: '2021-01-01' }), ex('d', '臥推')];
  assert.deepEqual(lib.map(e => N.canonId(e.id, lib)), ['c', 'c', 'c', 'd']);
  const apart = lib.map(e => (e.id === 'a' ? { ...e, apart: true } : e));
  assert.deepEqual(apart.map(e => N.canonId(e.id, apart)), ['a', 'c', 'c', 'd']);
  const pointed = [...lib, ex('e', 'Back Squat', { sameAs: 'a' })];
  assert.deepEqual(pointed.map(e => N.canonId(e.id, pointed)), ['a', 'a', 'a', 'd', 'a']);
  assert.equal(N.anyGrouped([ex('c', '深蹲'), ex('d', '臥推')]), false);
  assert.equal(N.anyGrouped(lib), true);
});

test('好幾個動作寫成一個名稱：切開來問，不新建；真的是一個動作的寫 new 照建', () => {
  const lib = [ex('squat', '深蹲')];
  assert.deepEqual(N.combinedParts('深蹲 2RM 與地板臥推 2RM', lib), ['深蹲 2RM', '地板臥推 2RM']);
  assert.deepEqual(N.combinedParts('腿推與雪橇', lib), ['腿推', '雪橇']);
  assert.equal(N.combinedParts('分腿蹲／蹲跳', lib), null);
  assert.equal(N.combinedParts('手臂和肩膀放鬆', lib), null);
  let r = N.resolvePlanExercises({ title: 'x', exercises: [{ id: 'blk', name: '深蹲 2RM 與地板臥推 2RM' }], sessions: [{ title: 'a', items: [{ exerciseId: 'blk', sets: 1, reps: 1 }] }] }, lib);
  assert.deepEqual(r.unresolved, [{ given: '深蹲 2RM 與地板臥推 2RM', candidates: [], parts: ['深蹲 2RM', '地板臥推 2RM'] }]);
  r = N.resolvePlanExercises({ title: 'x', sessions: [{ title: 'a', items: [{ exerciseId: '深蹲與臥推', sets: 1, reps: 1 }] }] }, lib);
  assert.equal(r.unresolved[0].parts.length, 2);
  r = N.resolvePlanExercises({ title: 'x', exercises: [{ id: 'blk', name: '深蹲與臥推', new: true }], sessions: [{ title: 'a', items: [{ exerciseId: 'blk', sets: 1, reps: 1 }] }] }, lib);
  assert.deepEqual([r.unresolved, r.created.map(c => c.name)], [[], ['深蹲與臥推']]);
});

test('set_exercise_names：自動算在一起的按 not_same 標成分開算；本尊反過來說跟別人同一個，就換別人當本尊', async () => {
  const s = fakeSession({ exercises: [ex('squat', '深蹲'), ex('bs', '背蹲舉')] });
  let r = await A.exerciseAlias(s, { exercise: 'bs', notSame: true });
  assert.equal(r.changed, true);
  assert.equal(s.one('exercises', 'bs').apart, true);
  r = await A.exerciseAlias(s, { exercise: 'bs', sameAs: 'squat' });
  assert.equal(s.one('exercises', 'bs').apart, undefined);
  const s2 = fakeSession({ exercises: [ex('squat', '深蹲'), ex('bs', '背蹲舉')] });
  r = await A.exerciseAlias(s2, { exercise: 'squat', sameAs: 'bs' });
  assert.deepEqual(r.exercise.sameAs, { id: 'bs', name: '背蹲舉' });
});

test('exerciseGuide：也可以改說明和器材（clear 是變成空的）；說明、要點裡有某一次訓練的成績就不收，什麼都不寫', async () => {
  const s = fakeSession({ exercises: LIB() });
  let r = await A.exerciseGuide(s, { exercise: 'squat', description: ' 雙腳與肩同寬，\n往下坐再站起來。 ', equipment: '槓鈴、深蹲架' });
  assert.equal(r.changed, true);
  assert.equal(r.exercise.description, '雙腳與肩同寬， 往下坐再站起來。');
  assert.equal(r.exercise.equipment, '槓鈴、深蹲架');
  const n = s.commits.length;
  for (const bad of [{ description: '往下坐再站起來。此筆紀錄為 easy max 190 kg。' }, { description: '進行深蹲（5x5，80 kg）。' }, { cues: ['背打直', '上次 3RM 120'] }])
    await assert.rejects(A.exerciseGuide(s, { exercise: 'squat', ...bad }), e => e.code === 'invalid' && /只寫怎麼做/.test(e.message));
  assert.equal(s.commits.length, n);
  await assert.rejects(A.exerciseGuide(s, { exercise: 'squat', description: 'x'.repeat(601) }), e => e.code === 'invalid');
  r = await A.exerciseGuide(s, { exercise: 'squat', clear: ['description', 'equipment'] });
  assert.equal(r.changed, true);
  assert.ok(!('description' in r.exercise) && !('equipment' in r.exercise));
  const last = s.commits[s.commits.length - 1][0].data;
  assert.equal(last.description === '' || (last.d && JSON.parse(last.d).description === ''), true);
});

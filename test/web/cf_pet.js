// 寵物跟著帳號走：一台裝置抽蛋、做完訓練孵出來，另一台看得到；沒取完名字離開，寵物還在，下次可以接著取。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔），帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的。
//   node test/web/cf_pet.js      CF_PORT=後端的埠（預設 9830）
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_pet');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 9830);
const HELP = () => {
  window.__train = async id => { const ex = { id: 'p-sq', name: '深蹲', bodyParts: [], cues: [], createdAt: 1 }; S.exercises.set(ex.id, ex); await DB.put('exercises', ex);
    const log = { schema: 'workout-log/v1', id, date: ymd(), status: 'active', free: true, planTitle: '', sessionTitle: '', startedAt: new Date(Date.now() - 6e5).toISOString(), cursor: 0,
      items: [{ exerciseId: ex.id, name: ex.name, bodyParts: [], planned: { sets: 1, reps: 10, weightKg: null }, videoIds: [], phase: 'rest', sets: [{ reps: 10, weightKg: null, elapsedSec: 30, startedAt: new Date(Date.now() - 5e5).toISOString(), endedAt: new Date(Date.now() - 4e5).toISOString() }] }] };
    S.logs.set(log.id, log); return endLog(log); };
};
(async () => {
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const help = async p => { await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };
  const A = await open(be.url + '/#/', 'petA', { w: 390, h: 844, plans: 0 }), A2 = await open(be.url + '/#/', 'petA2', { w: 390, h: 844, plans: 0 });
  for (const p of [A, A2]) { await help(p); await p.ev(() => __signIn('pa', 'pa@example.com', '小安')); }
  const a = await A.ev(async () => { await __t.go('#/', 400); await __t.click('打開', document.querySelector('.gift-card')); await __t.sleep(300); await __t.click('好', __t.modal()); await __sync(); return S.pets.egg; });
  const b0 = await A2.ev(async () => { await __t.go('#/', 400); return !!document.querySelector('.gift-card'); });
  const b = await A2.ev(async () => { await __sync(); return S.pets.egg; });
  const b1 = await A2.ev(async () => { await __t.go('#/plans', 200); await __t.go('#/', 400); return { gift: !!document.querySelector('.gift-card'), coin: coinsNow(), food: S.shop.food, got: S.gift.got, again: giftOpen() }; });
  const gsrv = JSON.parse((await be.admin('users/' + (await A.ev(() => cloud.user.uid)) + '/own/gift'))[0].data.d);
  check('P1 一台打開新手禮包（裡面有一顆蛋），另一台同步以後也有同一顆、同樣的美幣和飼料，禮包不會再出現、不能再領一次', !!a && JSON.stringify(a) === JSON.stringify(b) && b0 && !b1.gift && b1.coin === 100 && b1.food === 5 && b1.again === null && JSON.stringify(gsrv) === JSON.stringify({ v: 1, got: ['starter'] }), { a, b, b0, b1, gsrv });
  const c = await A.ev(async () => { await __train('L1'); await __sync(); return S.pets; });
  const d = await A2.ev(async () => { await __sync(); return S.pets; });
  check('P2 做完訓練孵出來，另一台同步以後也有這一隻、蛋沒有了', c.list.length === 1 && !c.egg && JSON.stringify(c) === JSON.stringify(d), { c, d });
  // 另一台停在舊的樣子（還是蛋）就先存了一次：整份文件誰晚存誰贏，但是寵物不能因此不見
  const e = await A2.ev(async egg => { const old = { v: 1, list: [], with: null, egg }; S.pets = petsOf(old); await DB.put('kv', S.pets, 'pets'); await __sync(); return S.pets; }, a);
  const f = await A.ev(async () => { await __sync(); await __sync(); return S.pets; });
  const e2 = await A2.ev(async () => { await __sync(); return S.pets; });
  const srv = JSON.parse((await be.admin('users/' + (await A.ev(() => cloud.user.uid)) + '/own/pets'))[0].data.d);
  check('P3 另一台用舊的那一份（只有蛋）蓋過去：孵出來的那一隻還在，兩台和雲端都有', e.list.length === 0 && e2.list.length === 1 && !e2.egg && f.list.length === 1 && !f.egg && srv.list.length === 1 && !srv.egg && f.list[0].id === c.list[0].id, { e, e2, f, srv });
  const g = await A.ev(async () => { await __t.go('#/', 400); const card = document.querySelector('.pet-card.pet-new'); return { card: !!card, isNew: S.pets.list[0].new }; });
  const h2 = await A2.ev(async () => { await __t.go('#/', 400); const card = document.querySelector('.pet-card.pet-new'), i = card && card.querySelector('.pet-name'); if (i) { i.value = '阿土'; i.dispatchEvent(new Event('change')); } await __sync(); return { card: !!card, name: S.pets.list[0].name }; });
  const i2 = await A.ev(async () => { await __sync(); await __t.go('#/', 400); return { name: S.pets.list[0].name, isNew: S.pets.list[0].new, card: !!document.querySelector('.pet-card.pet-new') }; });
  check('P4 沒取名字就離開：兩台的首頁都還有取名字的卡片；在另一台取了，這一台也跟著收起來', g.card && g.isNew === true && h2.card && h2.name === '阿土' && i2.name === '阿土' && i2.isNew === undefined && !i2.card, { g, h2, i2 });
  // 買的東西也一樣：另一台用舊的那一份（什麼都沒買）蓋過去，買過的還在
  const s1 = await A.ev(async () => { shopSave({ ...S.shop, earned: 300, own: ['rug-green'], use: { rug: 'rug-green' } }); await __sync(); return S.shop; });
  await A2.ev(async () => { S.shop = shopOf({ v: 1, earned: 120, last: null, own: [], use: {}, food: 5, spent: 0 }); await DB.put('kv', S.shop, 'shop'); await __sync(); });
  const s2 = await A.ev(async () => { await __sync(); await __sync(); return S.shop; }), s3 = await A2.ev(async () => { await __sync(); return S.shop; });
  check('P6 另一台用舊的那一份（什麼都沒買）蓋過去：買過的地墊和賺的美幣還在，兩台一樣', s1.own.length === 1 && JSON.stringify(s2.own) === JSON.stringify(['rug-green']) && s2.earned === 300 && JSON.stringify(s3.own) === JSON.stringify(['rug-green']) && s3.earned === 300, { s1, s2, s3 });
  const errs = [...A.errs, ...A2.errs]; check('P5 兩台都沒有錯誤', errs.length === 0, errs.slice(0, 3));
  console.log(`${pass}/${pass + fail}`); fs.writeFileSync(path.join(OUT, 'result.txt'), `${pass}/${pass + fail}\n`);
  await A.close(); await A2.close(); await be.close(); process.exit(fail ? 1 : 0);
})().catch(async e => { console.error('CRASH', e); process.exit(2); });

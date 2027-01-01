#!/usr/bin/env node
// 美幣和商店：做完訓練拿美幣（一天一次、寵物跟著多 5）、買了就換上、可以換回原本的、買不起的按不了、傢俱出現在房間裡。
// 只開本機的網頁（沒有登入、沒有後端）；紀錄都是編的。瀏覽器是靜音的無頭 Chrome。
//   node test/web/shop.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份）
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js'); const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const J = JSON.stringify;
(async () => {
  const web = await front(DEPLOY_DIR), P = await open(web.url + '/', 'shop', { w: 390, h: 844, plans: 0 }), ev = P.ev;
  await ev(() => { window.__mk = id => { const ex = { id: 'p-sq', name: '深蹲', bodyParts: [], cues: [], createdAt: 1 }; S.exercises.set(ex.id, ex);
    const log = { schema: 'workout-log/v1', id, date: ymd(), status: 'active', free: true, planTitle: '', sessionTitle: '', startedAt: new Date(Date.now() - 6e5).toISOString(), cursor: 0,
      items: [{ exerciseId: ex.id, name: ex.name, bodyParts: [], planned: { sets: 1, reps: 10, weightKg: null }, videoIds: [], phase: 'rest', sets: [{ reps: 10, weightKg: null, elapsedSec: 30, startedAt: new Date(Date.now() - 5e5).toISOString(), endedAt: new Date(Date.now() - 4e5).toISOString() }] }] };
    S.logs.set(id, log); return log; };
    window.__it = t => [...document.querySelectorAll('.shop-it')].find(x => x.querySelector('strong').textContent === t);
    window.__its = () => [...document.querySelectorAll('.shop-it')].map(x => [x.querySelector('strong').textContent, x.querySelector('.badge') ? 'on' : x.querySelector('.btn').disabled ? 'no' : x.querySelector('.btn').textContent]); });
  let r = await ev(async () => { await __t.go('#/', 400); const c = document.querySelector('.coin-chip'); return { n: c && c.textContent, href: c && c.getAttribute('href'), earned: S.shop.earned }; });
  check('S1 首頁的房間裡看得到有幾個美幣（一開始 0），點了到商店', r.n === '0' && r.href === '#/shop' && r.earned === 0, r);
  r = await ev(async () => { const a = __mk('L1'); await endLog(a); const one = S.shop.earned; await endLog(__mk('L2')); const two = S.shop.earned;
    await __t.go('#/train/L1', 500); const c = document.querySelector('.coin-card:not([hidden])');
    return { one, two, card: c && c.textContent, last: S.shop.last === ymd(), kv: (await DB.get('kv', 'shop')).earned }; });
  check('S2 做完一次訓練拿 20 美幣，一天一次（同一天第二次不再給）；做完那一頁寫「＋20 美幣」和一顆「商店」；有存起來', r.one === 20 && r.two === 20 && r.card === '＋20 美幣商店' && r.last && r.kv === 20, r);
  r = await ev(async () => { S.shop = shopOf({ ...S.shop, earned: 100, last: null }); S.pets = petsOf({ v: 1, list: [{ id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: ymd() }], with: 'p1', egg: null }); await endLog(__mk('L3')); return S.shop.earned; });
  check('S3 有寵物跟著多 5 個', r === 125, r);
  r = await ev(async () => { await __t.go('#/shop', 500); const fig = () => document.querySelector('.page-head .hroom svg').innerHTML, bal = () => document.querySelector('.shop-bal b').textContent, a = __its(), b0 = bal(), f0 = fig();
    __it('藍上衣').querySelector('.btn').click(); await __t.sleep(200); const b = __its(), f1 = fig(), b1 = bal();
    const w = __it('白上衣').querySelector('.btn'); w.click(); await __t.sleep(200); const c = __its(), b2 = bal();
    __it('原本的上衣').querySelector('.btn').click(); await __t.sleep(200); const d = __its(), f2 = fig();
    return { a: a.slice(0, 5), b: b.slice(0, 5), c: c.slice(0, 5), d: d.slice(0, 5), bal: [b0, b1, b2], blue: [f1 !== f0 && f1.split('#2f62cf').length > f0.split('#2f62cf').length, f2 !== f0], kv: await DB.get('kv', 'shop'), over: document.documentElement.scrollWidth > innerWidth,
      h2: [...document.querySelectorAll('.shop h2')].map(x => x.textContent), n: document.querySelectorAll('.shop-it').length }; });
  check('S4 商店：用著的寫「用著」；買了扣美幣、馬上換上（房間裡的人物跟著換）；剩下的不夠的按不了；可以換回原本的；手機上不會往右超出去',
    J(r.h2) === J(['服裝', '傢俱', '寵物', '蛋裡的寵物']) && r.n === 38 && r.a[0][1] === 'on' && r.a[1][1] === '60' && J(r.bal) === J(['125', '65', '65']) && r.b[1][1] === 'on' && r.b[0][1] === '換這個' && r.c[4][1] === 'no' && r.d[0][1] === 'on' && r.d[1][1] === '換這個'
    && r.blue[0] && !r.blue[1] && J(r.kv.own) === J(['shirt-blue']) && !r.kv.use.shirt && !r.over, r);
  r = await ev(async () => { __it('綠地墊').querySelector('.btn').click(); await __t.sleep(200); await __t.go('#/', 500);
    const c = document.querySelector('.coin-chip'), st = c.getBoundingClientRect(), hr = document.querySelector('.hroom').getBoundingClientRect();
    return { rug: document.querySelector('.hroom svg ellipse').getAttribute('fill'), n: c.textContent, inRoom: st.left >= hr.left && st.bottom <= hr.bottom + 1 && st.top >= hr.top, st: [st.left, st.top, st.bottom], hr: [hr.left, hr.top, hr.bottom],
      own: shopOf({ v: 1, earned: 5, own: ['nope', 'rug-green', 'rug-green'], use: { rug: 'rug-green', shirt: 'rug-green', hat: 'x' } }) }; });
  check('S5 傢俱出現在首頁的房間裡（綠地墊），剩下的美幣在房間裡面；存的資料裡不認得的東西留著（別台裝置比較新，丟掉會把它從雲端洗掉），只是用不了、不算錢', r.rug === '#5fa06a' && r.n === '15' && r.inRoom && J(r.own.own) === J(['nope', 'rug-green']) && J(r.own.use) === J({ rug: 'rug-green' }), r);
  r = await ev(async () => { S.shop = shopOf({ v: 1, earned: 130, last: null, own: [], use: {} }); S.pets = petsOf({ v: 1, list: [{ id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: ymd() }, { id: 'p2', kind: 'cat', coat: 'calico', name: '小花', at: ymd() }], with: 'p1', egg: null });
    await __t.go('#/shop', 500); const tab = document.querySelector('#tabs .tab.on'), zoo = () => [...document.querySelectorAll('.shop-pet')].map(c => [c.querySelector('strong').textContent, c.querySelector('.badge').textContent, !!c.querySelector('svg path')]);
    const z = zoo(), egg0 = __it('寵物蛋').querySelector('.btn'), e0 = egg0 && [egg0.textContent, egg0.disabled]; egg0.click(); await __t.sleep(200);
    const e1 = __it('寵物蛋').textContent, bal = document.querySelector('.shop-bal b').textContent, egg = S.pets.egg, spent = S.shop.spent;
    S.shop = shopOf({ ...S.shop, earned: 500 }); S.pets = petsOf({ ...S.pets, egg: null }); await __t.go('#/pets', 300); const tab2 = document.querySelector('#tabs .tab.on').dataset.tab; await __t.go('#/shop', 400); S.shop = shopOf({ ...S.shop, earned: S.shop.spent + 100 }); await __t.go('#/', 300); await __t.go('#/shop', 400);
    return { tab: tab && tab.dataset.tab, lbl: tab && tab.textContent, tab2, n: z.length, have: z.filter(x => x[1] === '有了').map(x => x[0]), none: z.filter(x => x[1] === '還沒有').length, pics: z.every(x => x[2]), e0, e1, bal, egg: !!(egg && PET_ZH[egg.kind][egg.coat]), spent, poor: __it('寵物蛋').querySelector('.btn').disabled, rab: z.map(x => x[0]).filter(x => /兔/.test(x)), was: petsOf({ v: 1, list: [{ id: 'r1', kind: 'rabbit', coat: 'brown', name: '棕兔', at: ymd() }, { id: 'r2', kind: 'rabbit', coat: 'white', name: '雪球', at: ymd() }, { id: 'r3', kind: 'rabbit', coat: 'gray', name: 'Gray rabbit', at: ymd() }], with: null, egg: null }).list.map(x => x.name), lop: ['brown', 'pink'].every(c => !/M-8 -30q-5 -12/.test(PERSON.pet('rabbit', c)) && PERSON.pet('rabbit', c) !== PERSON.pet('cat', '')) && PERSON.pet('rabbit', 'brown') !== PERSON.pet('rabbit', 'pink'), over: document.documentElement.scrollWidth > innerWidth }; });
  check('S6 選單有「商店」；商店裡看得到全部 13 種寵物（兔子是棕色、粉紅垂耳兔；以前的白兔、灰兔留著，沒另外取名字的換成新的種類名稱），有的寫「有了」、其他寫「還沒有」；寵物蛋 120 美幣，買了變成「孵蛋中」（一次一顆），美幣不夠按不了；寵物頁也算在「商店」這一格',
    r.tab === 'shop' && r.lbl === '商店' && r.tab2 === 'shop' && r.n === 13 && J(r.have) === J(['三花貓']) && r.none === 12 && J(r.rab) === J(['棕色垂耳兔', '粉紅垂耳兔']) && J(r.was) === J(['棕色垂耳兔', '雪球', '灰色垂耳兔']) && r.lop && r.pics && J(r.e0) === J(['120', false]) && r.e1 === '寵物蛋孵蛋中' && r.bal === '10' && r.egg && r.spent === 120 && r.poor && !r.over, r);
  r = await ev(async () => { const a = shopMerge({ v: 1, earned: 20, last: '2026-12-30', own: ['rug-green'], use: { rug: 'rug-green' }, food: 2, spent: 15 }, { v: 1, earned: 120, last: '2026-12-31', own: ['shirt-blue'], use: { shirt: 'shirt-blue' }, food: 9, spent: 0 });
    return { a, g: giftMerge({ v: 1, got: [] }, { v: 1, got: ['starter', 'x'] }), g0: giftOf(null) }; });
  check('S7 兩台裝置各存一份：買過的東西合起來、賺的和花的取多的、飼料和現在用的照要留的那一份；禮包領過就是領過',
    r.a.earned === 120 && r.a.spent === 15 && r.a.last === '2026-12-31' && J(r.a.own) === J(['rug-green', 'shirt-blue']) && J(r.a.use) === J({ rug: 'rug-green' }) && r.a.food === 2 && J(r.g.got) === J(['starter']) && J(r.g0.got) === J([]), r);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await P.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

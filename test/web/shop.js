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
    J(r.h2) === J(['服裝', '傢俱', '寵物']) && r.n === 22 && r.a[0][1] === 'on' && r.a[1][1] === '60' && J(r.bal) === J(['125', '65', '65']) && r.b[1][1] === 'on' && r.b[0][1] === '換這個' && r.c[4][1] === 'no' && r.d[0][1] === 'on' && r.d[1][1] === '換這個'
    && r.blue[0] && !r.blue[1] && J(r.kv.own) === J(['shirt-blue']) && !r.kv.use.shirt && !r.over, r);
  r = await ev(async () => { __it('綠地墊').querySelector('.btn').click(); await __t.sleep(200); await __t.go('#/', 500);
    const c = document.querySelector('.coin-chip'), st = c.getBoundingClientRect(), hr = document.querySelector('.hroom').getBoundingClientRect();
    return { rug: document.querySelector('.hroom svg ellipse').getAttribute('fill'), n: c.textContent, inRoom: st.left >= hr.left && st.bottom <= hr.bottom + 1 && st.top >= hr.top, st: [st.left, st.top, st.bottom], hr: [hr.left, hr.top, hr.bottom],
      own: shopOf({ v: 1, earned: 5, own: ['nope', 'rug-green', 'rug-green'], use: { rug: 'rug-green', shirt: 'rug-green', hat: 'x' } }) }; });
  check('S5 傢俱出現在首頁的房間裡（綠地墊），剩下的美幣在房間裡面；存的資料裡不認得的東西會被清掉', r.rug === '#5fa06a' && r.n === '15' && r.inRoom && J(r.own.own) === J(['rug-green']) && J(r.own.use) === J({ rug: 'rug-green' }), r);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await P.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

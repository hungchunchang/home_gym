#!/usr/bin/env node
// 寵物第一步：首頁抽一顆蛋、蛋在房間裡、做完一次訓練孵出來、可以取名字、設定頁也能改名字。
// 只開本機的網頁（沒有登入、沒有後端）；紀錄都是編的。瀏覽器是靜音的無頭 Chrome。
//   node test/web/pet.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份）
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js'); const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
(async () => {
  const web = await front(DEPLOY_DIR), P = await open(web.url + '/', 'pet', { w: 390, h: 844, plans: 0 }), ev = P.ev;
  const a = await ev(async () => { await __t.go('#/', 400); const c = document.querySelector('.gift-card'); return { txt: c && c.textContent, btn: c && c.querySelectorAll('.btn').length, cards: document.querySelectorAll('.pet-card').length, room: !!document.querySelector('.hroom .room-pet'), all: PET_POOL.every(([k, c]) => PERSON.pet(k, c).length > 200 && PET_ZH[k][c]), wide: document.documentElement.scrollWidth <= innerWidth }; });
  check('A1 還沒有寵物：首頁一張小卡片「新手禮包」和一顆「打開」（蛋在禮包裡，不另外放「抽一顆」），房間裡還沒有東西；每一種寵物都畫得出來、有名稱', a.txt === '新手禮包打開' && a.btn === 1 && a.cards === 1 && !a.room && a.all && a.wide, a);
  const gf = await ev(async () => { await __t.click('打開', document.querySelector('.gift-card')); await __t.sleep(300); const m = __t.modal(), its = [...m.querySelectorAll('.shop-it strong')].map(x => x.textContent), btns = [...m.querySelectorAll('.modal-foot .btn')].map(x => x.textContent);
    await __t.click('好', m); await __t.sleep(400); return { title: m.querySelector('h2').textContent, its, btns, coin: coinsNow(), food: S.shop.food, got: (await DB.get('kv', 'gift')).got, gift: !!document.querySelector('.gift-card'), chip: document.querySelector('.coin-chip b').textContent, again: giftOpen() }; });
  check('A1b 打開禮包：視窗列出 100 美幣、飼料 5 份、寵物蛋；按「好」以後美幣和飼料進帳、領過的有存，卡片不再出現，再領也沒有', gf.title === '新手禮包' && JSON.stringify(gf.its) === JSON.stringify(['100 美幣', '飼料 5 份', '寵物蛋']) && JSON.stringify(gf.btns) === JSON.stringify(['商店', '好']) && gf.coin === 100 && gf.food === 5 && JSON.stringify(gf.got) === JSON.stringify(['starter']) && !gf.gift && gf.chip === '100' && gf.again === null, gf);
  const b = await ev(async () => { const c = document.querySelector('.pet-card'), e = S.pets.egg; return { txt: c && c.textContent, egg: !!(e && PET_ZH[e.kind][e.coat]), room: document.querySelectorAll('.hroom .room-pet').length, list: S.pets.list.length }; });
  check('A2 禮包裡的蛋：卡片寫「做完一次訓練就孵出來」，旁邊是「呼吸 1 分鐘」；蛋出現在房間裡，再抽也只有一顆', b.txt === '做完一次訓練就孵出來呼吸 1 分鐘' && b.egg && b.room === 1 && b.list === 0 && await ev(() => { const e = JSON.stringify(S.pets.egg); petDraw(); petEgg(); return e === JSON.stringify(S.pets.egg); }), b);
  const g2 = await ev(async () => { const keep = [S.pets, S.shop, S.gift]; S.gift = giftOf(null); S.shop = shopOf({ v: 1, earned: 0, last: null, own: [], use: {} }); S.pets = petsOf({ v: 1, list: [{ id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: ymd() }], with: 'p1', egg: { kind: 'dog', coat: 'tan', at: ymd() } });
    const r1 = giftOpen(), egg1 = S.pets.egg.kind; S.gift = giftOf(null); S.pets = petsOf({ v: 1, list: [], with: null, egg: null }); await __t.go('#/plans', 200); await __t.go('#/', 400); const draw = !!document.querySelector('.pet-card:not(.gift-card)'), gift = !!document.querySelector('.gift-card');
    S.gift = giftOf({ got: ['starter'] }); await __t.go('#/plans', 200); await __t.go('#/', 400); const draw2 = document.querySelector('.pet-card') && document.querySelector('.pet-card').textContent; [S.pets, S.shop, S.gift] = keep; await DB.put('kv', S.pets, 'pets'); await DB.put('kv', S.shop, 'shop'); await DB.put('kv', S.gift, 'gift'); return { r1, egg1, draw, gift, draw2 }; });
  check('A3 已經有寵物和蛋的人打開禮包：一樣拿美幣和飼料，原本的蛋不動、不多一顆；領過了又沒有寵物和蛋的人才看到「抽一顆」', g2.r1 && g2.r1.coin === 100 && g2.r1.egg === null && g2.egg1 === 'dog' && !g2.draw && g2.gift && g2.draw2 === '寵物蛋抽一顆', g2);
  const c = await ev(async () => {
    petLuck = () => .9;   // 這一次不要剛好又撿到一顆蛋（四次有一次），撿蛋在 C1 測
    S.pets = { v: 1, list: [], with: null, egg: { kind: 'cat', coat: 'calico', at: ymd() } };
    const ex = { id: 'p-sq', name: '深蹲', bodyParts: [], cues: [], createdAt: 1 }; S.exercises.set(ex.id, ex);
    const log = { schema: 'workout-log/v1', id: 'L1', date: ymd(), status: 'active', free: true, planTitle: '', sessionTitle: '', startedAt: new Date(Date.now() - 6e5).toISOString(), cursor: 0,
      items: [{ exerciseId: ex.id, name: ex.name, bodyParts: [], planned: { sets: 1, reps: 10, weightKg: null }, videoIds: [], phase: 'rest', sets: [{ reps: 10, weightKg: null, elapsedSec: 30, startedAt: new Date(Date.now() - 5e5).toISOString(), endedAt: new Date(Date.now() - 4e5).toISOString() }] }] };
    S.logs.set(log.id, log); const r = await endLog(log); await __t.go('#/train/' + log.id, 500);
    const card = document.querySelector('.pet-hatch:not([hidden])'), x = S.pets.list[0];
    return { r, h2: card && card.querySelector('h2').textContent, name: card && card.querySelector('.pet-name').placeholder, typed: card && card.querySelector('.pet-name').value, pic: card && card.querySelectorAll('svg path').length, x, with: S.pets.with, egg: S.pets.egg };
  });
  check('B1 做完一次訓練：蛋孵出來，做完那一頁有「三花貓孵出來了」，名字先叫小咪（格子裡淡淡的，不用先刪掉，直接打），直接跟在身邊', c.r === 'done' && c.h2 === '三花貓孵出來了' && c.name === '小咪' && c.typed === '' && c.x.name === '小咪' && c.pic > 5 && c.x && c.x.born === 'L1' && c.with === c.x.id && c.egg === null, c);
  const d = await ev(async () => { const i = document.querySelector('.pet-hatch .pet-name'); const said = () => [...document.querySelectorAll('#toast-root .toast')].map(x => x.textContent); i.value = '  花花  '; i.dispatchEvent(new Event('change')); await __t.sleep(100); const n1 = S.pets.list[0].name, t1 = said(); i.value = ''; i.dispatchEvent(new Event('change')); await __t.sleep(100); const t2 = said();
    await __t.go('#/', 400); return { t1, t2, n1, n2: S.pets.list[0].name, back: i.value, card: !!document.querySelector('.pet-card'), room: document.querySelectorAll('.hroom .room-pet').length }; });
  check('B2 改名字會存（前後空白拿掉），存好了畫面會說；清空不會存；回首頁卡片不見了，寵物在房間裡', d.t1.filter(x => x === '名字存好了：花花').length === 1 && d.t2.length === d.t1.length && d.n1 === '花花' && d.n2 === '花花' && d.back === '花花' && !d.card && d.room === 1, d);
  const e = await ev(async () => { const l2 = { ...S.logs.get('L1'), id: 'L2', status: 'active' }; S.logs.set('L2', l2); await endLog(l2); return S.pets.list.length; });
  check('B3 沒有蛋的時候做完訓練不會多一隻', e === 1, e);
  const e2 = await ev(async () => { const keep = S.pets, at = ymd(), cat = (id, name, more) => ({ id, kind: 'cat', coat: 'calico', name, at, ...more });
    S.pets = petsOf({ v: 1, list: [cat('p1', '小咪')], with: 'p1', egg: { kind: 'cat', coat: 'calico', at, did: 2 } }); const x = petHatch('LX'), two = S.pets.list.map(y => y.name);
    const old = petsOf({ v: 1, list: [cat('a', '三花貓', { new: true }), cat('b', '三花貓'), cat('c', ''), cat('d', '花花', { new: true }), { id: 'e', kind: 'cat', coat: 'orange', name: '橘貓', at, new: true }], with: 'a', egg: null }).list.map(y => y.name);
    await petSave(keep); return { x: x && x.name, two, old }; });
  check('B4 三花貓每一隻預設都叫小咪：已經有一隻小咪也一樣；以前孵出來還沒取名字的也改叫小咪，取好的名字和其他寵物不動', e2.x === '小咪' && e2.two.join() === '小咪,小咪' && e2.old.join() === '小咪,三花貓,小咪,花花,橘貓', e2);
  const e3 = await ev(async () => { const keep = S.pets, logs = new Map(S.logs), t = ymd(), cat = { id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: t };
    const back = (id, date, more) => ({ ...logs.get('L1'), id, date, status: 'done', backfilled: true, free: false, ...more }), egg = more => ({ kind: 'dog', coat: 'tan', at: '2026-01-01', ...more }), put = (e, list) => { S.pets = petsOf({ v: 1, list: list || [cat], with: list ? null : 'p1', egg: e }); };
    for (const id of [...S.logs.keys()]) S.logs.delete(id);   // 前面幾次是在 App 裡練的，先拿開
    S.logs.set('O1', back('O1', '2026-12-01')); S.logs.set('O2', back('O2', '2026-12-02')); S.logs.set('O3', back('O3', '2026-12-03')); put(egg()); petHatch(null); const old = S.pets.egg.did || 0;
    S.logs.set('T1', back('T1', t)); S.logs.set('T2', back('T2', t, { backfilled: false, source: 'garmin' })); petHatch(null); const one = S.pets.egg.did, day = S.pets.egg.day === t; petHatch(null); petHatch(null); const again = S.pets.egg.did;
    put(egg({ did: 2, day: '2026-12-31' })); const born = petHatch(null), n = S.pets.list.length;   // 前一天算過的，今天的補登再算一次：第三次，孵出來
    put(egg({ did: 1 })); petHatch('LIVE'); const live = S.pets.egg.did; petHatch(null); const after = S.pets.egg.did;   // 今天先在 App 裡練完，再補登的不多算
    put(egg(), []); const first = petHatch(null);   // 第一顆蛋：今天補登一筆就孵出來
    put(null); petLuck = () => 0; petFind(); petLuck = () => .9; petHatch(null); const found = S.pets.egg && (S.pets.egg.did || 0);   // 今天撿到的蛋：今天的補登不算
    for (const id of [...S.logs.keys()]) S.logs.delete(id); for (const [k, v] of logs) S.logs.set(k, v); await petSave(keep);
    return { old, one, day, again, born: !!born, n, live, after, first: !!first, found }; });
  check('B5 補登、匯入的紀錄：日期是以前的不算；今天的算一次、一天最多一次（補登兩筆、看幾次都一樣）；隔天再補登再算，滿三次孵出來；今天在 App 裡練過了再補登不多算；第一顆蛋今天補登一筆就孵；今天撿到的蛋不算今天的補登',
    e3.old === 0 && e3.one === 1 && e3.day && e3.again === 1 && e3.born && e3.n === 2 && e3.live === 2 && e3.after === 2 && e3.first && e3.found === 0, e3);
  const f = await ev(async () => { petLuck = () => 0; S.shop = shopOf({ v: 1, earned: 100, last: null, own: [], use: {} }); S.logs.set('L3', { ...S.logs.get('L1'), id: 'L3', status: 'active' }); await endLog(S.logs.get('L3'));
    const egg = S.pets.egg && { ...S.pets.egg }, got = S.shop.earned; petLuck = () => .9;
    S.logs.set('L4', { ...S.logs.get('L1'), id: 'L4', status: 'active' }); await endLog(S.logs.get('L4')); const did1 = S.pets.egg && S.pets.egg.did, n1 = S.pets.list.length;
    S.steps = { v: 1, days: { [ymd()]: 5200 }, at: null }; await __t.go('#/shop', 300); await __t.go('#/', 400); return { egg, got, did1, n1, n2: S.pets.list.length, egg2: S.pets.egg, chips: [...document.querySelectorAll('.home-chips .coin-chip')].map(x => x.getAttribute('href') + x.textContent) }; });
  check('C1 有寵物以後做完訓練（一天一次）有機會撿到一顆蛋；這顆蛋做一次訓練不會孵（記成做了 1 次），走滿 5,000 步回到首頁就孵出來；首頁有美幣和寵物兩個小數字', f.egg && f.got === 125 && f.did1 === 1 && f.n1 === 1 && f.n2 === 2 && f.egg2 === null && JSON.stringify(f.chips) === JSON.stringify(['#/shop125', '#/pets2']), f);
  const g = await ev(async () => { const d = new Date(); d.setDate(d.getDate() - 5); const old = ymd(d); S.pets = petsOf({ ...S.pets, list: S.pets.list.map((x, i) => (i ? x : { ...x, fed: old })) }); S.shop = shopOf({ ...S.shop, last: null, food: 0 });
    S.logs.set('L5', { ...S.logs.get('L1'), id: 'L5', status: 'active' }); await endLog(S.logs.get('L5')); const hungry = S.shop.earned;
    await __t.go('#/pets', 500); const rows = () => [...document.querySelectorAll('.pet-row')].map(r => [r.querySelector('.pet-name') && r.querySelector('.pet-name').value, r.querySelectorAll('.pet-bar .on').length, [...r.querySelectorAll('.btn')].map(b => b.textContent + (b.disabled ? '×' : '')).join(','), !!r.querySelector('.badge')]);
    const a = rows(), food0 = document.querySelector('.pet-food strong').textContent; S.shop = shopOf({ ...S.shop, food: 2 }); await __t.go('#/', 200); await __t.go('#/pets', 500); const b0 = rows();
    document.querySelector('.pet-row .btn').click(); await __t.sleep(300); const ask = __t.modal() && __t.modal().querySelector('h2').textContent; await __t.click('用飼料（2 份）', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelector('.feed-done'), 4000); await __t.click('好了', __t.modal()); await __t.sleep(200); const b = rows(), food1 = document.querySelector('.pet-food strong').textContent;
    [...document.querySelectorAll('.pet-row .btn')].find(x => x.textContent === '帶牠').click(); await __t.sleep(200); const c = rows();
    return { hungry, a, b0, b, c, ask, food0, food1, with: S.pets.with === S.pets.list[1].id, over: document.documentElement.scrollWidth > innerWidth }; });
  check('C2 帶著的寵物餓了（5 天沒餵）就沒有多的 5 個美幣；寵物頁每一隻有名字、吃飽幾格、「餵牠」和「帶牠」，吃飽的那一隻「餵牠」也按得了；按「餵牠」出視窗，用一份飼料餵了變 4 格、飼料少一份（做動作餵的、掉飼料的動畫在 feed.js）；可以換另一隻跟著',
    g.hungry === 145 && g.a.length === 2 && g.a[0][1] === 0 && g.a[0][2] === '餵牠' && g.a[0][3] && g.a[1][2] === '餵牠,帶牠' && g.food0 === '飼料 0 份' && g.b0[0][2] === '餵牠' && /^餵/.test(g.ask || '') && g.b[0][1] === 4 && g.food1 === '飼料 1 份' && g.c[1][3] && !g.c[0][3] && g.with && !g.over, g);
  const k = await ev(async () => { await __t.go('#/shop', 500); const it = [...document.querySelectorAll('.shop-it')].find(x => x.textContent.includes('飼料 5 份')), bal = () => +document.querySelector('.shop-bal b').textContent, b0 = bal(); it.querySelector('.btn').click(); await __t.sleep(200);
    return { d: b0 - bal(), food: S.shop.food, spent: S.shop.spent, go: document.querySelector('a.shop-go').getAttribute('href') }; });
  check('C3 商店的「寵物」賣飼料：15 美幣 5 份；旁邊可以到寵物頁', k.d === 15 && k.food === 6 && k.spent === 15 && k.go === '#/pets', k);
  const q = await ev(async () => {   // 練完才打開新手禮包
    const keep = [S.pets, S.shop, S.gift, S.steps], mk = id => { S.logs.set(id, { ...S.logs.get('L1'), id, status: 'active' }); return S.logs.get(id); }, none = () => petsOf({ v: 1, list: [], with: null, egg: null });
    const gift = () => document.querySelector('#main .gift-card'), open = async () => { gift().querySelector('.btn').click(); await __t.sleep(200); const its = [...__t.modal().querySelectorAll('.shop-it strong')].map(x => x.textContent); await __t.click('好', __t.modal()); await __t.sleep(400); return its; };
    S.steps = { v: 1, days: {}, at: null }; S.gift = giftOf(null); S.pets = none(); await endLog(mk('G1')); await __t.go('#/train/G1', 400); const hatched0 = !!document.querySelector('.pet-hatch:not([hidden])'), had = !!gift(), its = await open(), x = S.pets.list[0], card = document.querySelector('.pet-hatch:not([hidden])'), box = card && card.getBoundingClientRect();
    const a = { hatched0, had, its, born: x && x.born, egg: S.pets.egg, card: !!card, seen: !!box && box.top >= 0 && box.bottom <= innerHeight, left: !!gift(), over: __t.overflow() };
    S.gift = giftOf(null); S.pets = petsOf({ v: 1, list: [{ id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: ymd() }], with: 'p1', egg: { kind: 'dog', coat: 'tan', at: ymd() } }); await endLog(mk('G2')); await __t.go('#/', 200); await __t.go('#/train/G2', 400); const did0 = S.pets.egg.did, its2 = await open();
    const b = { its2, did0, did: S.pets.egg && S.pets.egg.did, list: S.pets.list.length }; [S.pets, S.shop, S.gift, S.steps] = keep; await DB.put('kv', S.pets, 'pets'); await DB.put('kv', S.shop, 'shop'); await DB.put('kv', S.gift, 'gift'); return { a, b }; });
  check('G1 新手禮包還沒開就練完了：做完的那一頁也有「新手禮包」；打開以後，剛做完的這一次就算，蛋馬上孵出來、可以取名字，畫面捲到那裡；禮包的卡片收掉',
    !q.a.hatched0 && q.a.had && JSON.stringify(q.a.its) === JSON.stringify(['100 美幣', '飼料 5 份', '寵物蛋']) && q.a.born === 'G1' && q.a.egg === null && q.a.card && q.a.seen && !q.a.left && q.a.over <= 0, q.a);
  check('G2 手上本來就有一顆蛋的人在那裡打開：沒有多一顆，原本那顆蛋不會多算一次訓練', JSON.stringify(q.b.its2) === JSON.stringify(['100 美幣', '飼料 5 份']) && q.b.did0 === 1 && q.b.did === 1 && q.b.list === 1, q.b);
  const n = await ev(async () => {   // 孵出來還沒取名字就離開
    S.pets = petsOf({ v: 1, list: [], with: null, egg: { kind: 'dog', coat: 'formosan', at: ymd() } }); await DB.put('kv', S.pets, 'pets');
    S.logs.set('L9', { ...S.logs.get('L1'), id: 'L9', status: 'active' }); await endLog(S.logs.get('L9')); await __t.go('#/train/L9', 400); const fin = !!document.querySelector('.pet-hatch:not([hidden]) .pet-name');
    await __t.go('#/', 400); const c = document.querySelector('.pet-card.pet-new'); return { fin, txt: c && c.querySelector('strong').textContent, name: c && c.querySelector('.pet-name').placeholder, btn: c && [...c.querySelectorAll('.btn')].map(b => b.textContent), isNew: S.pets.list[0].new, room: document.querySelectorAll('.hroom .room-pet').length }; });
  await P.reload('#/'); await ev(() => __t.until(() => document.querySelector('#main > *'), 4000, 15));
  const n2 = await ev(async () => { await __t.go('#/', 400); const c = document.querySelector('.pet-card.pet-new'), had = !!c, saved = (await DB.get('kv', 'pets')).list[0];
    const i = c.querySelector('.pet-name'); i.value = '阿土'; i.dispatchEvent(new Event('change')); await __t.sleep(400);
    return { had, saved, name: S.pets.list[0].name, isNew: S.pets.list[0].new, card: !!document.querySelector('.pet-card'), keep: petsOf({ v: 1, list: [{ id: 'z1', kind: 'dragon', coat: 'gold', name: '小龍', at: ymd() }], with: 'z1', egg: null }).list.length }; });
  check('N1 孵出來沒取名字就離開：寵物還在，首頁有一張卡片「台灣土狗孵出來了」、名字的格子和「好了」；重新開網頁還在；取了名字卡片就收起來。這一版不認得的種類也留著',
    n.fin && n.txt === '台灣土狗孵出來了' && n.name === '台灣土狗' && n.btn.join() === '好了' && n.isNew === true && n.room === 1 && n2.had && n2.saved.kind === 'dog' && n2.saved.new === true && n2.name === '阿土' && n2.isNew === undefined && !n2.card && n2.keep === 1, { n, n2 });
  const n3 = await ev(async () => { S.pets = petsOf({ v: 1, list: [{ id: 'q1', kind: 'cow', coat: 'holstein', name: '乳牛', at: ymd(), new: true }], with: 'q1', egg: null }); await __t.go('#/pets', 300); await __t.go('#/', 400);
    await __t.click('好了', document.querySelector('.pet-card.pet-new')); await __t.sleep(300); return { isNew: S.pets.list[0].new, name: S.pets.list[0].name, card: !!document.querySelector('.pet-card') }; });
  check('N2 不想改名字就按「好了」：名字照舊，卡片收起來', n3.isNew === undefined && n3.name === '乳牛' && !n3.card, n3);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await P.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

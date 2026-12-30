#!/usr/bin/env node
// 寵物第一步：首頁抽一顆蛋、蛋在房間裡、做完一次訓練孵出來、可以取名字、設定頁也能改名字。
// 只開本機的網頁（沒有登入、沒有後端）；紀錄都是編的。瀏覽器是靜音的無頭 Chrome。
//   node test/web/pet.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份）
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js'); const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
(async () => {
  const web = await front(DEPLOY_DIR), P = await open(web.url + '/', 'pet', { w: 390, h: 844, plans: 0 }), ev = P.ev;
  const a = await ev(async () => { await __t.go('#/', 400); const c = document.querySelector('.pet-card'); return { txt: c && c.textContent, btn: c && c.querySelectorAll('.btn').length, room: !!document.querySelector('.hroom .room-pet'), all: PET_POOL.every(([k, c]) => PERSON.pet(k, c).length > 200 && PET_ZH[k][c]), wide: document.documentElement.scrollWidth <= innerWidth }; });
  check('A1 還沒有寵物：首頁一張小卡片「寵物蛋」和一顆「抽一顆」，房間裡還沒有東西；每一種寵物都畫得出來、有名稱', a.txt === '寵物蛋抽一顆' && a.btn === 1 && !a.room && a.all && a.wide, a);
  const b = await ev(async () => { await __t.click('抽一顆', document.querySelector('.pet-card')); await __t.sleep(300); const c = document.querySelector('.pet-card'), e = S.pets.egg; return { txt: c && c.textContent, egg: !!(e && PET_ZH[e.kind][e.coat]), room: document.querySelectorAll('.hroom .room-pet').length, list: S.pets.list.length }; });
  check('A2 抽了：卡片寫「做完一次訓練就孵出來」，旁邊是「呼吸 1 分鐘」；蛋出現在房間裡，再抽也只有一顆', b.txt === '做完一次訓練就孵出來呼吸 1 分鐘' && b.egg && b.room === 1 && b.list === 0 && await ev(() => { const e = JSON.stringify(S.pets.egg); petDraw(); return e === JSON.stringify(S.pets.egg); }), b);
  const c = await ev(async () => {
    S.pets = { v: 1, list: [], with: null, egg: { kind: 'cat', coat: 'calico', at: ymd() } };
    const ex = { id: 'p-sq', name: '深蹲', bodyParts: [], cues: [], createdAt: 1 }; S.exercises.set(ex.id, ex);
    const log = { schema: 'workout-log/v1', id: 'L1', date: ymd(), status: 'active', free: true, planTitle: '', sessionTitle: '', startedAt: new Date(Date.now() - 6e5).toISOString(), cursor: 0,
      items: [{ exerciseId: ex.id, name: ex.name, bodyParts: [], planned: { sets: 1, reps: 10, weightKg: null }, videoIds: [], phase: 'rest', sets: [{ reps: 10, weightKg: null, elapsedSec: 30, startedAt: new Date(Date.now() - 5e5).toISOString(), endedAt: new Date(Date.now() - 4e5).toISOString() }] }] };
    S.logs.set(log.id, log); const r = await endLog(log); await __t.go('#/train/' + log.id, 500);
    const card = document.querySelector('.pet-hatch:not([hidden])'), x = S.pets.list[0];
    return { r, h2: card && card.querySelector('h2').textContent, name: card && card.querySelector('.pet-name').value, pic: card && card.querySelectorAll('svg path').length, x, with: S.pets.with, egg: S.pets.egg };
  });
  check('B1 做完一次訓練：蛋孵出來，做完那一頁有「三花貓孵出來了」，名字先叫小咪，直接跟在身邊', c.r === 'done' && c.h2 === '三花貓孵出來了' && c.name === '小咪' && c.pic > 5 && c.x && c.x.born === 'L1' && c.with === c.x.id && c.egg === null, c);
  const d = await ev(async () => { const i = document.querySelector('.pet-hatch .pet-name'); i.value = '  花花  '; i.dispatchEvent(new Event('change')); await __t.sleep(100); const n1 = S.pets.list[0].name; i.value = ''; i.dispatchEvent(new Event('change')); await __t.sleep(100);
    await __t.go('#/', 400); return { n1, n2: S.pets.list[0].name, back: i.value, card: !!document.querySelector('.pet-card'), room: document.querySelectorAll('.hroom .room-pet').length }; });
  check('B2 改名字會存（前後空白拿掉）；清空不會存；回首頁卡片不見了，寵物在房間裡', d.n1 === '花花' && d.n2 === '花花' && d.back === '花花' && !d.card && d.room === 1, d);
  const e = await ev(async () => { const l2 = { ...S.logs.get('L1'), id: 'L2', status: 'active' }; S.logs.set('L2', l2); await endLog(l2); return S.pets.list.length; });
  check('B3 沒有蛋的時候做完訓練不會多一隻', e === 1, e);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await P.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

#!/usr/bin/env node
// 視覺美感測試員第二輪（12-31）找到的壞掉的版面：改好以後守住。
// 電腦版完成畫面的房間要跟橫幅一樣寬；橫幅裡的字、美幣、按鈕不壓到牆和地板的交界線；
// 英文的寵物頁不超出畫面；剛孵出來的卡片「好了」是看得見的按鈕；上一頁的字放不下就只留箭頭。
// 只開本機的網頁（沒有登入、沒有後端）。瀏覽器是靜音的無頭 Chrome。
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js'); const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const PETS = `S.pets = petsOf({ v: 1, list: [{ id: 'q1', kind: 'cat', coat: 'calico', name: '小咪', at: ymd() }, { id: 'q2', kind: 'dog', coat: 'formosan', name: '台灣土狗', at: ymd() }], with: 'q1', egg: { at: ymd(), steps0: 0, did: 0 } }); S.shop = shopOf({ v: 1, earned: 200, spent: 0, last: '', own: [], use: {}, food: 5 });`;
(async () => {
  const web = await front(DEPLOY_DIR), P = await open(web.url + '/', 'visfix', { w: 390, h: 844, plans: 0 }), ev = P.ev;
  // 橫幅：字放在牆上（地板是橫幅最下面 1.614rem）
  const floor = `const wall = hd => { const r = hd.getBoundingClientRect(); return r.bottom - 1.614 * parseFloat(getComputedStyle(document.documentElement).fontSize); };`;
  const a = await ev(new Function(`return (async () => { ${PETS} ${floor}
    await __t.go('#/shop', 400); let hd = document.querySelector('#main .ph-room'); const shop = { wall: wall(hd), bottom: Math.max(...[...hd.querySelectorAll('h1, .coin-chip, span, b')].map(x => x.getBoundingClientRect().bottom)) };
    await __t.go('#/plans', 400); hd = document.querySelector('#main .ph-room'); const btn = hd.querySelector('.btn'), plans = { wall: wall(hd), bottom: btn ? btn.getBoundingClientRect().bottom : 0, h1: hd.querySelector('h1').getBoundingClientRect().bottom };
    return { shop, plans }; })()`));
  check('V1 手機：商店橫幅的「商店」和美幣、課表橫幅的標題和「新增課表」都在牆上，不壓到牆和地板的交界線', a.shop.bottom > 0 && a.shop.bottom <= a.shop.wall + 1 && a.plans.bottom > 0 && a.plans.bottom <= a.plans.wall + 1 && a.plans.h1 <= a.plans.wall, a);
  // 剛孵出來的卡片
  const b = await ev(async () => { S.pets = petsOf({ v: 1, list: [{ id: 'q1', kind: 'cow', coat: 'holstein', name: '乳牛', at: ymd(), new: true }], with: 'q1', egg: null }); S.gift = giftOf({ v: 1, got: ['starter'] }); await __t.go('#/pets', 300); await __t.go('#/', 400);
    const c = document.querySelector('.pet-new'), k = c && c.querySelector('.btn'); return c ? { card: getComputedStyle(c).backgroundColor, btn: getComputedStyle(k).backgroundColor, text: k.textContent, h: Math.round(k.getBoundingClientRect().height) } : null; });
  check('V2 剛孵出來的卡片：「好了」的底色跟卡片不一樣（看得出是按鈕），高度至少 44', !!b && b.text === '好了' && b.btn !== b.card && b.btn !== 'rgba(0, 0, 0, 0)' && b.h >= 44, b);
  // 上一頁的字
  const c = await ev(async () => { const bk = document.querySelector('#back-m'), t = bk.lastElementChild, was = [bk.hidden, t.textContent]; bk.hidden = false;
    t.textContent = '很長很長很長很長很長很長很長很長很長很長的上一頁'; fitBack(); await __t.frames(2); const long = { tight: bk.classList.contains('tight'), shown: getComputedStyle(t).display, w: Math.round(bk.getBoundingClientRect().width), icon: !!bk.querySelector('svg') };
    t.textContent = '課表'; fitBack(); await __t.frames(2); const short = { tight: bk.classList.contains('tight'), shown: getComputedStyle(t).display };
    bk.hidden = was[0]; t.textContent = was[1]; fitBack(); return { long, short }; });
  check('V3 手機：上一頁的字放不下就只留箭頭（不切成一半），至少 44 寬；放得下就照常顯示', c.long.tight && c.long.shown === 'none' && c.long.icon && c.long.w >= 44 && !c.short.tight && c.short.shown !== 'none', c);
  // 電腦版完成畫面：房間跟橫幅一樣寬（只有旁邊的字限制在 62%）
  await P.size(1280, 900);
  const d = await ev(async () => { await __t.go('#/shop', 300); const hd = h('div', { class: 'page-head fin-hero' }, Room(PERSON.standing(STD.GENERAL, who(), myM())), h('div', null, h('h1', null, $t('訓練完成，辛苦了！')))); document.querySelector('#main').prepend(hd); await __t.frames(2);
    const r = hd.getBoundingClientRect(), room = hd.querySelector('.hroom').getBoundingClientRect(), txt = hd.lastElementChild.getBoundingClientRect(); hd.remove(); return { hd: Math.round(r.width), room: Math.round(room.width), txt: Math.round(txt.width) }; });
  check('V4 電腦：完成畫面的房間跟橫幅一樣寬，字那一塊最多 62%', d.hd > 600 && Math.abs(d.room - d.hd) <= 1 && d.txt <= d.hd * .62 + 1, d);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  await P.close();
  // 英文：寵物頁不超出畫面
  const E = await open(web.url + '/?lang=en', 'visfix-en', { w: 390, h: 844, plans: 0 });
  const e = await E.ev(new Function(`return (async () => { ${PETS} await __t.go('#/pets', 400); const vw = document.documentElement.clientWidth; return { lang: LANG, over: __t.overflow(), rows: [...document.querySelectorAll('.pet-row')].map(x => Math.round(x.getBoundingClientRect().right)), vw, btn: [...document.querySelectorAll('.pet-acts .btn')].map(x => x.textContent) }; })()`));
  check('V5 英文手機：寵物頁的卡片和按鈕都在畫面裡，整頁不能左右捲', e.lang === 'en' && e.over <= 0 && e.rows.length === 3 && e.rows.every(x => x <= e.vw) && e.btn.includes('Take along'), e);
  check('E2 英文的網頁沒有錯誤', !E.errs.length, E.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await E.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

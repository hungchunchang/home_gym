#!/usr/bin/env node
// 餵寵物的小遊戲：寵物頁「餵牠」→ 選動作（深蹲 10 下、開合跳 20 下、高抬腿 20 下）和怎麼數（用鏡頭數｜自己數）→ 每做一下掉一顆飼料 → 做滿了吃飽、記到今天的紀錄。
// 商店買的飼料也還可以餵（使用者 2027-01-01 選「兩種都留」）。相機打不開、辨識載入不了、沒存成功都寫在畫面上、可以再試。
// 偵測身體的點用假的（__poseStub），相機是 Chrome 假的那一組；只開本機的網頁，寵物和紀錄都是編的。
//   node test/web/feed.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { HELP } = require('./lib/game_help.js');
const { SITE_DIR } = prepare(); const OUT = outDir('feed');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const SEED = async food => {   // 小咪跟著我、5 天沒吃（餓了）；小黑今天吃過（飽的）
  const old = ymd(addDays(new Date(), -5));
  S.pets = petsOf({ v: 1, list: [{ id: 'p1', kind: 'cat', coat: 'calico', name: '小咪', at: old, fed: old }, { id: 'p2', kind: 'cat', coat: 'black', name: '小黑', at: old, fed: ymd() }], with: 'p1', egg: null });
  S.shop = shopOf({ v: 1, earned: 100, last: null, own: [], use: {}, food });
  for (const a of [...S.activities.values()]) if (a.source === 'game') S.activities.delete(a.id);
  feedCtx = { pet: null, kind: 'squat', mode: 'cam' };
  await __t.go('#/', 200); await __t.go('#/pets', 400);
};
const ROWS = () => [...document.querySelectorAll('#main .pet-row')].map(r => { const b = r.querySelector('.pet-acts .btn'); return [r.querySelector('.pet-name').value, r.querySelectorAll('.pet-bar i.on').length, b.textContent, b.disabled, b.classList.contains('btn-primary'), [...r.querySelectorAll('.pet-acts > *')].map(x => x.textContent.trim()).join()]; });
const SCENE = () => { const s = document.querySelector('.gm-scene'), ov = document.querySelector('.gm-ov').getBoundingClientRect(), r = s && s.getBoundingClientRect(), pet = s && s.querySelector('.feed-pet').getBoundingClientRect(), bowl = s && s.querySelector('.feed-bowl').getBoundingClientRect();
  return s ? { n: s.dataset.n, dots: s.querySelectorAll('.feed-bowl circle').length, top: Math.round(r.top), bottom: Math.round(r.bottom), ovBottom: Math.round(ov.bottom), petIn: pet.top >= r.top - 1 && pet.bottom <= r.bottom + 1 && pet.width > 40, bowlIn: bowl.top >= r.top && bowl.bottom <= r.bottom + 1 && bowl.width > 60, apart: pet.right <= bowl.left } : null; };
// 「餵牠」視窗最上面那一格：寵物、碗、吃飽幾格
const TOP = () => { const m = __t.modal(), t = m && m.querySelector('.feed-top'); if (!t) return null; const r = t.getBoundingClientRect(), pet = t.querySelector('.feed-pet').getBoundingClientRect(), bowl = t.querySelector('.feed-bowl').getBoundingClientRect(), bar = t.querySelector('.feed-full').getBoundingClientRect(), box = m.getBoundingClientRect();
  return { dots: t.querySelectorAll('.feed-bowl circle').length, bar: t.querySelectorAll('.feed-full .pet-bar i.on').length, petIn: pet.top >= r.top - 1 && pet.bottom <= r.bottom + 1 && pet.width > 40 && pet.left >= r.left, bowlIn: bowl.top >= r.top && bowl.bottom <= r.bottom + 1 && bowl.width > 60 && bowl.right <= r.right, apart: pet.right <= bowl.left, barIn: bar.left >= r.left && bar.right <= r.right && bar.top >= r.top && (bar.left >= pet.right + 8 || bar.bottom <= pet.top - 12) && bar.bottom <= bowl.top && r.left >= box.left && r.right <= box.right }; };   // 吃飽幾格的小膠囊：在那一格裡、不在寵物頭上（牠會跳）、沒蓋到碗
(async () => {
  const p = await open(FILE, 'feed', { media: true, plans: 0, w: 390, h: 844 });
  const { ev } = p;
  await ev(HELP);
  await ev(`() => { window.__seed = ${SEED}; window.__rows = ${ROWS}; window.__scene = ${SCENE}; window.__top = ${TOP}; }`);

  // ---------- 1. 寵物頁和「餵牠」的視窗 ----------
  let r = await ev(async () => {
    await __seed(2);
    const rows = __rows(), prim = document.querySelectorAll('#main .btn-primary').length;
    await __t.click('餵牠', document.querySelector('#main .pet-row')); await __t.sleep(300);
    const m = __t.modal(), foot = [...m.querySelectorAll('.modal-foot .btn')];
    return { rows, prim, title: m.querySelector('h2').textContent, h3: m.querySelector('h3').textContent,
      ks: [...m.querySelectorAll('.gm-k')].map(b => [b.textContent, b.getAttribute('aria-pressed')]), groups: [...m.querySelectorAll('.gm-sel')].map(g => g.getAttribute('aria-label')),
      foot: foot.map(b => [b.textContent, b.disabled, Math.round(b.getBoundingClientRect().width), b.classList.contains('btn-primary')]), over: __t.overflow(), text: m.querySelector('.modal-body').innerText.replace(/\s+/g, ' ').trim(), top: __top() };
  });
  check('F1 寵物頁：餓了的那一隻（跟著我的）「餵牠」是這一頁唯一的藍色按鈕；吃飽的那一隻「餵牠」也按得了（不是藍色），旁邊是「帶牠」',
    JSON.stringify(r.rows) === JSON.stringify([['小咪', 0, '餵牠', false, true, '餵牠,跟著我'], ['小黑', 4, '餵牠', false, false, '餵牠,帶牠']]) && r.prim === 1, r);
  check('F2a 視窗最上面就看得到寵物和碗（碗是空的）、牠現在吃飽幾格（0 格），都在視窗裡、沒有疊在一起', r.top && r.top.petIn && r.top.bowlIn && r.top.apart && r.top.dots === 0 && r.top.bar === 0 && r.top.barIn, r.top);
  check('F2 按「餵牠」：視窗「餵小咪」，選動作（深蹲 10 下 已選、開合跳 20 下、高抬腿 20 下）和怎麼數（用鏡頭數 已選｜自己數），下面兩顆一樣寬「用飼料（2 份）｜開始」，只有「開始」是藍色；沒有多的說明文字',
    r.title === '餵小咪' && r.h3 === '做哪一個？' && JSON.stringify(r.ks) === JSON.stringify([['深蹲 10 下', 'true'], ['開合跳 20 下', 'false'], ['高抬腿 20 下', 'false'], ['用鏡頭數', 'true'], ['自己數', 'false']]) && JSON.stringify(r.groups) === JSON.stringify(['做哪一個？', '怎麼數'])
    && r.foot.length === 2 && r.foot[0][0] === '用飼料（2 份）' && !r.foot[0][1] && !r.foot[0][3] && r.foot[1][0] === '開始' && r.foot[1][3] && Math.abs(r.foot[0][2] - r.foot[1][2]) <= 1 && r.over === 0 && r.text === '做哪一個？ 深蹲 10 下 開合跳 20 下 高抬腿 20 下 用鏡頭數 自己數', r);
  await p.shot(path.join(OUT, 'ask-390.png'));
  r = await ev(async () => {
    const m = __t.modal(), q = s => m.querySelector(s);
    await __t.click('用飼料（2 份）', m);
    let drops = 0, mid = 0, hop = false, dim = false; const t0 = performance.now();
    while (!q('.feed-done') && performance.now() - t0 < 4000) { drops = Math.max(drops, m.querySelectorAll('.feed-drop').length); dim = dim || (q('.feed-opts').classList.contains('busy') && getComputedStyle(q('.feed-opts')).pointerEvents === 'none' && [...m.querySelectorAll('.modal-foot .btn')].every(b => b.disabled)); const k = m.querySelectorAll('.feed-bowl circle').length; if (k > 0 && k < 10) mid++; hop = hop || q('.feed-pet').classList.contains('hop'); await __t.frames(1); }
    const busy = [...m.querySelectorAll('.modal-foot .btn')].length;
    await __t.sleep(200);
    const foot = [...m.querySelectorAll('.modal-foot .btn')], a = { ms: Math.round(performance.now() - t0), drops, mid, hop, dim, dimAfter: q('.feed-opts').classList.contains('busy'), done: q('.feed-done') && q('.feed-done').textContent, text: q('.modal-body').innerText.replace(/\s+/g, ' ').trim(), top: __top(),
      foot: foot.map(b => [b.textContent, b.classList.contains('btn-primary'), Math.round(b.getBoundingClientRect().width), Math.round(m.querySelector('.modal-foot').getBoundingClientRect().width)]),
      food: S.shop.food, rows: __rows(), back: document.querySelector('#main .pet-food strong').textContent, kv: (await DB.get('kv', 'pets')).list[0].fed === ymd(), kvFood: (await DB.get('kv', 'shop')).food, over: __t.overflow() };
    foot[0].click(); await __t.sleep(200); a.closed = !__t.modal();
    await __seed(0); await __t.click('餵牠', document.querySelector('#main .pet-row')); await __t.sleep(300);
    const b = __t.find('用飼料（0 份）', __t.modal()); a.none = b && b.disabled;
    return a;
  });
  check('F3 商店買的飼料還可以餵，而且看得到：按「用飼料」飼料一顆一顆掉進碗裡、牠會跳（這時候選項和兩顆按鈕先不能按），碗滿了才寫「小咪吃飽了」，格子補滿 4 格；扣一份、有存起來，後面的寵物頁也跟著變',
    r.drops >= 1 && r.mid >= 3 && r.hop && r.dim && !r.dimAfter && r.ms > 800 && r.done === '小咪吃飽了' && r.text === '小咪吃飽了' && r.top.dots === 10 && r.top.bar === 4 && r.food === 1 && r.kv && r.kvFood === 1 && r.rows[0][1] === 4 && r.back === '飼料 1 份' && r.over === 0, r);
  check('F3a 餵完視窗下面只剩一顆藍色的「好了」（跟視窗一樣寬），按了關掉；沒有飼料的時候「用飼料」按不了', r.foot.length === 1 && r.foot[0][0] === '好了' && r.foot[0][1] && r.foot[0][2] > r.foot[0][3] - 60 && r.closed && r.none === true, r);
  r = await ev(async () => {
    __t.modal().querySelector('.modal-x').click(); await __seed(2); await __t.click('餵牠', document.querySelector('#main .pet-row')); await __t.sleep(300);
    const m = __t.modal(), q = s => m.querySelector(s), put = DB.put; let bad = true;
    DB.put = function (st, v, k) { return bad && k === 'pets' ? Promise.reject(new Error('full')) : put.apply(DB, arguments); };
    await __t.click('用飼料（2 份）', m); await __t.until(() => q('.gm-warn .btn'), 3000); await __t.sleep(200);
    const a = { warn: [q('.gm-warn span').textContent, q('.gm-warn .btn').textContent], done: !!q('.feed-done'), food: S.shop.food, full: petFull(S.pets.list[0]), top: __top(), foot: [...m.querySelectorAll('.modal-foot .btn')].map(b => [b.textContent, b.disabled]), picks: m.querySelectorAll('.gm-k').length, over: __t.overflow() };
    bad = false; q('.gm-warn .btn').click(); await __t.until(() => q('.feed-done'), 4000); await __t.sleep(100);
    a.after = [q('.feed-done').textContent, !!q('.gm-warn .btn'), S.shop.food, petFull(S.pets.list[0]), (await DB.get('kv', 'shop')).food];
    DB.put = put; m.querySelector('.modal-foot .btn').click(); await __t.sleep(150); document.querySelectorAll('.toast').forEach(t => t.remove());
    await __seed(0); await __t.click('餵牠', document.querySelector('#main .pet-row')); await __t.sleep(300);
    return a;
  });
  check('F3b 用飼料餵但沒存成功：視窗裡寫「小咪還沒吃到，沒有存成功」和「再試一次」，飼料沒有扣、格子沒有變、不假裝吃飽，兩顆按鈕還能按；再試成功就掉飼料、吃飽、扣一份',
    JSON.stringify(r.warn) === JSON.stringify(['小咪還沒吃到，沒有存成功', '再試一次']) && !r.done && r.food === 2 && r.full === 0 && r.top.dots === 0 && r.top.bar === 0 && JSON.stringify(r.foot) === JSON.stringify([['用飼料（2 份）', false], ['開始', false]]) && r.picks === 5 && r.over === 0
    && JSON.stringify(r.after) === JSON.stringify(['小咪吃飽了', false, 1, 4, 1]), r);

  // ---------- 2. 自己數 ----------
  r = await ev(async () => {
    const gums = __gums.length;
    await __t.click('自己數', __t.modal()); await __t.sleep(100);
    const on = [...__t.modal().querySelectorAll('.gm-k.on')].map(b => b.textContent);
    await __t.click('開始', __t.modal()); await __t.until(() => window.__game && __game.id === 'feed' && __game.state === 'play', 4000); await __t.sleep(200);
    const q = s => document.querySelector(s), vis = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    const a = { on, hash: location.hash, gums: __gums.length - gums, motion: !!q('.gm.motion[data-game="feed"]'), video: vis(q('.gm-v')), tap: vis(q('.gm-tap')) && q('.gm-tap').textContent, big: q('.gm-big').textContent, hud: q('.gm-sc').innerText.replace(/\s+/g, ' '), tVis: getComputedStyle(q('.gm-t')).visibility, label: q('.gm').getAttribute('aria-label'), scene: __scene(), foot: vis(q('.gm-foot')), over: __t.overflow() };
    for (let i = 0; i < 3; i++) { q('.gm-tap').click(); await __t.sleep(60); }
    await __t.until(() => __game.score === 3, 2000); await __t.sleep(100);
    a.big3 = q('.gm-big').textContent; a.scene3 = __scene(); a.state3 = __game.state;
    return a;
  });
  check('F4 自己數：不開相機，直接開始；畫面上是「餵小咪／深蹲 10 下」、大數字「0/ 10」、一顆「做了一下」，下面一條是寵物和碗（不疊在一起、不超出去），沒有時間',
    JSON.stringify(r.on) === JSON.stringify(['深蹲 10 下', '自己數']) && r.hash === '#/game/feed/squat' && r.gums === 0 && r.motion && !r.video && r.tap === '做了一下' && r.big === '0/ 10' && r.hud === '餵小咪 深蹲 10 下' && r.tVis === 'hidden' && r.label === '餵小咪'
    && r.scene && r.scene.n === '0' && r.scene.dots === 0 && r.scene.petIn && r.scene.bowlIn && r.scene.apart && r.scene.top === r.scene.ovBottom && r.scene.bottom === 844 && !r.foot && r.over === 0, r);
  check('F5 按三次「做了一下」：數字變 3/ 10，碗裡多了三顆飼料，還沒結束', r.big3 === '3/ 10' && r.scene3.n === '3' && r.scene3.dots === 3 && r.state3 === 'play', r);
  await p.shot(path.join(OUT, 'self-390.png'));
  r = await ev(async () => {
    const q = s => document.querySelector(s);
    for (let i = 0; i < 7; i++) { q('.gm-tap').click(); await __t.sleep(40); }
    await __t.until(() => __game.state === 'end' && __game.saved, 4000); await __t.sleep(200);
    const g = __gm(), acts = __acts(), x = S.pets.list.find(y => y.id === 'p1');
    const a = { end: g.end, btns: [...q('.gm-end .gm-two').children].map(b => [b.textContent.trim(), b.getAttribute('href'), b.classList.contains('btn-primary')]), bar: q('.gm-end').querySelectorAll('.pet-bar i.on').length, full: petFull(x), fed: x.fed === ymd(), food: S.shop.food,
      act: acts.map(a => [a.title, a.note, a.type, a.date === ymd(), a.game.id, a.game.kind, a.game.score, JSON.stringify(a.game.reps)]), scene: __scene(), tap: !q('.gm-tap').hidden, kv: (await DB.get('kv', 'pets')).list[0].fed === ymd(), over: g.over };
    q('.gm-end .btn-primary').click(); await __t.until(() => !q('.gm') && location.hash === '#/pets', 3000); await __t.sleep(300);
    a.rows = __rows(); a.inGame = document.body.classList.contains('in-game');
    return a;
  });
  check('F6 做滿 10 下：結果是「小咪吃飽了」、四格全滿、「深蹲 10 下，記到今天的紀錄」，只有一顆藍色的「好了」；牠今天吃過了（有存起來）、飼料沒有少；碗是滿的',
    r.end === '小咪吃飽了 深蹲 10 下，記到今天的紀錄 好了' && JSON.stringify(r.btns) === JSON.stringify([['好了', '#/pets', true]]) && r.bar === 4 && r.full === 4 && r.fed && r.kv && r.food === 0 && r.scene.dots === 10 && !r.tap && r.over === 0, r);
  check('F7 這 10 下記成一筆其他運動「餵小咪・深蹲」（10 下，遊戲 feed／squat）；按「好了」回寵物頁，小咪 4 格，「餵牠」不再是藍色（吃飽了）',
    JSON.stringify(r.act) === JSON.stringify([['餵小咪・深蹲', '10 下', 'cardio', true, 'feed', 'squat', 10, '{"squat":10}']]) && r.rows[0][1] === 4 && r.rows[0][4] === false && !r.inGame, r);

  // ---------- 3. 用鏡頭數 ----------
  r = await ev(async () => {
    await __seed(0); const q = s => document.querySelector(s);
    await __t.click('餵牠', q('#main .pet-row')); await __t.sleep(300);
    await __t.click('開合跳 20 下', __t.modal()); await __t.sleep(100);
    await __t.click('開始', __t.modal());
    await __t.until(() => window.__game && __game.id === 'feed' && q('.gm video') && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000);
    window.__pose = __body(); await __t.sleep(300);
    const g0 = __gm(), ovr = q('.gm-ov').getBoundingClientRect(), fr = q('.gm-frame').getBoundingClientRect(), pts = [0, 27, 28].map(i => __game.P(__pose[i])[1]);
    const a = { hash: location.hash, gums: __gums.length, state: g0.state, chip: g0.chip, foot: g0.foot && g0.foot.map(b => b[0]), motion: !!q('.gm.motion'), scene: __scene(), ovH: Math.round(ovr.height), frameIn: fr.top >= ovr.top && fr.bottom <= ovr.bottom + 1, ptsIn: pts.every(y => y > ovr.top && y < ovr.bottom), over: g0.over };
    q('.gm-start').click(); await __t.until(() => __game.state === 'play', 5000); await __t.sleep(100);
    a.big0 = q('.gm-big').textContent; a.hud = q('.gm-sc').innerText.replace(/\s+/g, ' ');
    for (let i = 0; i < 3; i++) { window.__pose = __body({ jack: true }); await __t.sleep(300); window.__pose = __body(); await __t.sleep(300); }
    await __t.until(() => __game.score === 3, 3000); await __t.sleep(100);
    a.big3 = q('.gm-big').textContent; a.scene3 = __scene(); a.ring = q('.gm-ring').style.display !== 'none' && +q('.gm-ring-on').getAttribute('stroke-dashoffset');
    return a;
  });
  check('F8 用鏡頭數（開合跳 20 下）：開相機，先「整個人站進框裡」和「開始｜換鏡頭」；鏡頭只占上面那一格（框和身體的點都在裡面），下面是寵物和碗',
    r.hash === '#/game/feed/jack' && r.gums >= 1 && r.state === 'ready' && r.chip === '看到了' && JSON.stringify(r.foot) === JSON.stringify(['開始', '換鏡頭']) && !r.motion && r.scene.top === r.scene.ovBottom && r.ovH === r.scene.top && r.ovH > 600 && r.frameIn && r.ptsIn && r.over === 0, r);
  check('F9 做三下開合跳：數字從「0/ 20」變「3/ 20」、那一圈跟著走、碗裡有飼料（二十下裝滿十顆，三下兩顆）', r.big0 === '0/ 20' && r.hud === '餵小咪 開合跳 20 下' && r.big3 === '3/ 20' && r.scene3.n === '3' && r.scene3.dots === 2 && Math.abs(r.ring - 289 * (1 - 3 / 20)) < 1, r);
  await p.shot(path.join(OUT, 'cam-390.png'));
  r = await ev(async () => {
    const q = s => document.querySelector(s);
    q('.gm-x').click(); await __t.until(() => __game.state === 'end', 3000); await __t.sleep(300);
    const g = __gm(), x = S.pets.list.find(y => y.id === 'p1');
    const a = { end: g.end, btns: [...q('.gm-end .gm-two').children].map(b => [b.textContent.trim(), b.getAttribute('href') || '', b.classList.contains('btn-primary'), Math.round(b.getBoundingClientRect().width)]), full: petFull(x), saved: __game.saved, acts: __acts().length };
    __t.find('再做一次', q('.gm-end')).click(); await __t.sleep(300);
    a.again = [__game.state, __game.score, __scene().dots, !!q('.gm-end').hidden];
    q('.gm-x').click(); await __t.until(() => !q('.gm') && location.hash === '#/pets', 3000);
    return a;
  });
  check('F10 做到一半按結束：寫「還差 17 下」，兩顆一樣寬「再做一次｜回寵物頁」；牠沒有吃到，才幾秒的不記；「再做一次」從頭來',
    r.end === '還差 17 下 再做一次 回寵物頁' && r.btns.length === 2 && r.btns[0][2] && !r.btns[1][2] && r.btns[1][1] === '#/pets' && Math.abs(r.btns[0][3] - r.btns[1][3]) <= 1 && r.full === 0 && r.saved === null && r.acts === 0 && JSON.stringify(r.again) === JSON.stringify(['ready', 0, 0, true]), r);

  // ---------- 4. 會失敗的地方 ----------
  r = await ev(async () => {
    await __seed(0); const q = s => document.querySelector(s), vis = e => !!e && !e.hidden && e.getClientRects().length > 0;
    const md = navigator.mediaDevices, gum = md.getUserMedia; md.getUserMedia = () => Promise.reject(new Error('NotAllowedError'));
    await __t.click('餵牠', q('#main .pet-row')); await __t.sleep(300); await __t.click('開始', __t.modal());
    await __t.until(() => vis(q('.gm-err')), 5000); await __t.sleep(100);
    const a = { cam: q('.gm-err h2').textContent, camBtns: [...q('.gm-err .gm-two').children].map(b => b.textContent.trim()) };
    md.getUserMedia = gum; __t.find('再試一次', q('.gm-err')).click(); await __t.until(() => !vis(q('.gm-err')) && q('.gm video').videoWidth, 6000);
    a.camBack = __game.state;
    q('.gm-x').click(); await __t.until(() => !q('.gm'), 3000); await __t.sleep(200);
    /* 辨識載入不了 */
    const stub = window.__poseStub; window.__poseStub = null; window.__poseSrc = { lib: 'data:text/javascript,throw new Error("no")' }; posePromise = null;
    await __t.click('餵牠', q('#main .pet-row')); await __t.sleep(300); await __t.click('開始', __t.modal());
    await __t.until(() => vis(q('.gm-err')), 6000); await __t.sleep(100);
    a.pose = q('.gm-err h2').textContent; a.poseBtns = [...q('.gm-err .gm-two').children].map(b => b.textContent.trim());
    window.__poseStub = stub; window.__poseSrc = null;
    __t.find('再試一次', q('.gm-err')).click(); await __t.until(() => !vis(q('.gm-err')) && !q('.gm-start').disabled, 5000);
    a.poseBack = [__game.state, q('.gm-start').disabled];
    /* 再壞一次，改成自己數 */
    q('.gm-x').click(); await __t.until(() => !q('.gm'), 3000); await __t.sleep(200);
    md.getUserMedia = () => Promise.reject(new Error('NotAllowedError'));
    await __t.click('餵牠', q('#main .pet-row')); await __t.sleep(300); await __t.click('開始', __t.modal());
    await __t.until(() => vis(q('.gm-err')), 5000);
    __t.find('自己數', q('.gm-err')).click(); await __t.until(() => window.__game && __game.state === 'play' && vis(q('.gm-tap')), 4000);
    md.getUserMedia = gum;
    a.self = [!!q('.gm.motion'), vis(q('.gm-err')), location.hash, document.querySelectorAll('.gm').length];
    return a;
  });
  check('F11 相機打不開：寫「相機沒有打開」，可以「再試一次」或改成「自己數」；再試一次打開了就回到站進框裡', r.cam === '相機沒有打開' && JSON.stringify(r.camBtns) === JSON.stringify(['再試一次', '自己數']) && r.camBack === 'ready', r);
  check('F12 鏡頭辨識載入不了：也寫出來，「再試一次」載到了就可以開始；按「自己數」直接換成自己數（只有一個遊戲畫面）', r.pose === '鏡頭辨識載入不了' && JSON.stringify(r.poseBtns) === JSON.stringify(['再試一次', '自己數']) && JSON.stringify(r.poseBack) === JSON.stringify(['ready', false]) && JSON.stringify(r.self) === JSON.stringify([true, false, '#/game/feed/squat', 1]), r);
  r = await ev(async () => {
    const q = s => document.querySelector(s);
    const put = DB.put, keep = persist; let bad = true;
    DB.put = function (st, v, k) { return bad && k === 'pets' ? Promise.reject(new Error('full')) : put.apply(DB, arguments); };
    window.persist = persist = function (st) { return bad && st === 'activities' ? Promise.reject(new Error('full')) : keep.apply(null, arguments); };
    for (let i = 0; i < 10; i++) { q('.gm-tap').click(); await __t.sleep(40); }
    await __t.until(() => __game.state === 'end' && __game.saved === false, 4000); await __t.sleep(300);
    const a = { end: __gm().end, warns: [...q('.gm-end').querySelectorAll('.gm-warn')].map(w => [w.querySelector('span').textContent, w.querySelector('.btn').textContent]), bar: !!q('.gm-end .pet-bar'), acts: __acts().length };
    bad = false;
    for (const w of [...q('.gm-end').querySelectorAll('.gm-warn')]) { w.querySelector('.btn').click(); await __t.sleep(300); }
    await __t.until(() => __game.saved && __game.fedOk === true, 4000); await __t.sleep(200);
    a.after = __gm().end; a.kv = (await DB.get('kv', 'pets')).list[0].fed === ymd(); a.acts2 = __acts().length; a.bar2 = q('.gm-end .pet-bar i.on') ? q('.gm-end').querySelectorAll('.pet-bar i.on').length : 0;
    DB.put = put; window.persist = persist = keep;
    q('.gm-end .btn-primary').click(); await __t.until(() => !q('.gm'), 3000);
    return a;
  });
  check('F13 做滿了但沒存成功：卡片上寫「小咪還沒吃到，沒有存成功」和「這幾下沒有記到紀錄」，各有一顆「再試一次」，不假裝吃飽；再試成功就變成吃飽、記到紀錄',
    r.end && r.end.startsWith('小咪吃飽了') && JSON.stringify(r.warns) === JSON.stringify([['小咪還沒吃到，沒有存成功', '再試一次'], ['這幾下沒有記到紀錄', '再試一次']]) && !r.bar && r.acts === 0
    && r.after === '小咪吃飽了 深蹲 10 下，記到今天的紀錄 好了' && r.kv && r.acts2 === 1 && r.bar2 === 4, r);

  // ---------- 4b. 吃飽的那一隻也進得了小遊戲；還沒開始的畫面左上角的「返回」回寵物頁 ----------
  r = await ev(async () => {
    await __seed(2); const q = s => document.querySelector(s), vis = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    await __t.click('餵牠', document.querySelectorAll('#main .pet-row')[1]); await __t.sleep(300);
    const m = __t.modal(), a = { title: m.querySelector('h2').textContent, top: __top(), foot: [...m.querySelectorAll('.modal-foot .btn')].map(b => [b.textContent, b.disabled, b.classList.contains('btn-primary')]) };
    await __t.click('開始', m); await __t.until(() => window.__game && __game.id === 'feed' && q('.gm video') && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000); await __t.sleep(200);
    const bk = q('.gm-back'), bb = bk.getBoundingClientRect(), sc = q('.gm-scene').getBoundingClientRect();
    a.ready = [__game.state, vis(bk), bk.contains(document.elementFromPoint(bb.left + bb.width / 2, bb.top + bb.height / 2)), bb.bottom < sc.top, __scene().petIn, __scene().bowlIn];
    bk.click(); await __t.until(() => !q('.gm'), 3000); await __t.sleep(200); a.back = [location.hash, !!q('#main .pet-row')];
    await __t.click('餵牠', document.querySelectorAll('#main .pet-row')[1]); await __t.sleep(300); await __t.click('自己數', __t.modal()); await __t.click('開始', __t.modal());
    await __t.until(() => window.__game && __game.state === 'play', 4000); a.who = q('.gm-sc').innerText.replace(/\s+/g, ' ').trim();
    for (let i = 0; i < 10; i++) { q('.gm-tap').click(); await __t.sleep(40); }
    await __t.until(() => __game.state === 'end' && __game.saved, 4000); await __t.sleep(200);
    a.end = __gm().end; a.full = petFull(S.pets.list[1]); a.food = S.shop.food; a.acts = __acts().map(x => x.title);
    q('.gm-end .btn-primary').click(); await __t.until(() => !q('.gm'), 3000);
    return a;
  });
  check('F16 吃飽的那一隻：「餵牠」開得了視窗（4 格），「用飼料」按不了、「開始」可以；還沒開始的畫面左上角有「返回」、沒被蓋住，下面看得到寵物和碗，按了回寵物頁',
    r.title === '餵小黑' && r.top.bar === 4 && JSON.stringify(r.foot) === JSON.stringify([['用飼料（2 份）', true, false], ['開始', false, true]]) && JSON.stringify(r.ready) === JSON.stringify(['ready', true, true, true, true, true]) && JSON.stringify(r.back) === JSON.stringify(['#/pets', true]), r);
  check('F17 吃飽的那一隻做完小遊戲：還是吃飽、不扣飼料，這幾下照樣記到今天的紀錄', r.who === '餵小黑 深蹲 10 下' && r.end === '小黑吃飽了 深蹲 10 下，記到今天的紀錄 好了' && r.full === 4 && r.food === 2 && JSON.stringify(r.acts) === JSON.stringify(['餵小黑・深蹲']), r);

  // ---------- 5. 電腦、英文、日文 ----------
  await p.size(1280, 800);
  r = await ev(async () => {
    await __seed(3); const q = s => document.querySelector(s);
    await __t.click('餵牠', q('#main .pet-row')); await __t.sleep(300);
    const foot = [...__t.modal().querySelectorAll('.modal-foot .btn')].map(b => Math.round(b.getBoundingClientRect().width)), over0 = __t.overflow(), top = __top(), span = Math.round(__t.modal().querySelector('.modal-foot').getBoundingClientRect().width);
    await __t.click('高抬腿 20 下', __t.modal()); await __t.click('開始', __t.modal());
    await __t.until(() => window.__game && __game.id === 'feed' && q('.gm video') && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000);
    window.__pose = __body(); await __t.sleep(300); q('.gm-start').click(); await __t.until(() => __game.state === 'play', 5000);
    for (let i = 0; i < 2; i++) { window.__pose = __body({ hk: i % 2 ? -1 : 1 }); await __t.sleep(400); window.__pose = __body(); await __t.sleep(400); }
    await __t.until(() => __game.score === 2, 3000); await __t.sleep(100);
    return { foot, over0, top, span, big: q('.gm-big').textContent, scene: __scene(), over: __gm().over, h: innerHeight };
  });
  check('F14a 電腦 1280：視窗最上面的寵物、碗、吃飽幾格都在格子裡、沒有疊在一起；下面兩顆各佔一半（不是縮在右邊）', r.top.petIn && r.top.bowlIn && r.top.apart && r.top.barIn && r.foot[0] + r.foot[1] > r.span - 80, { top: r.top, foot: r.foot, span: r.span });
  check('F14 電腦 1280：視窗下面兩顆一樣寬；高抬腿數得到（2/ 20），下面那一條貼著鏡頭那一格、到畫面底', Math.abs(r.foot[0] - r.foot[1]) <= 1 && r.over0 === 0 && r.big === '2/ 20' && r.scene.top === r.scene.ovBottom && r.scene.bottom === r.h && r.scene.petIn && r.scene.bowlIn && r.over === 0, r);
  await p.shot(path.join(OUT, 'cam-1280.png'));
  await ev(async () => { document.querySelector('.gm-x').click(); await __t.until(() => !document.querySelector('.gm'), 3000); });
  for (const lang of ['en', 'ja']) {
    const pl = await open(FILE + '?lang=' + lang, 'feed-' + lang, { media: true, plans: 0, w: 390, h: 844 });
    await pl.ev(HELP); await pl.ev(`() => { window.__seed = ${SEED}; window.__rows = ${ROWS}; window.__scene = ${SCENE}; window.__top = ${TOP}; }`);
    r = await pl.ev(async () => {
      await __seed(2); const q = s => document.querySelector(s), wide = e => e.scrollWidth > e.clientWidth + 1;
      const rowOver = [...document.querySelectorAll('#main .pet-row')].some(r => r.getBoundingClientRect().right > innerWidth), over0 = __t.overflow();
      q('#main .pet-row .pet-acts .btn').click(); await __t.sleep(300);
      const m = __t.modal(), a = { rowOver, over0, ks: [...m.querySelectorAll('.gm-k')].map(b => [b.textContent, wide(b), Math.round(b.getBoundingClientRect().height)]), foot: [...m.querySelectorAll('.modal-foot .btn')].map(b => [b.textContent, wide(b), Math.round(b.getBoundingClientRect().width)]), over1: __t.overflow(), nb: [...m.querySelectorAll('.gm-k .nb')].map(x => [x.textContent, x.getClientRects().length]), top: __top() };
      m.querySelectorAll('.gm-k')[4].click(); await __t.sleep(100); __t.modal().querySelector('.modal-foot .btn-primary').click();
      await __t.until(() => window.__game && __game.state === 'play', 4000); await __t.sleep(200);
      a.tap = [q('.gm-tap').textContent, wide(q('.gm-tap'))]; a.hud = q('.gm-sc').innerText.replace(/\s+/g, ' '); a.hudOver = wide(q('.gm-sc b')) || q('.gm-sc').getBoundingClientRect().right > q('.gm-ib').getBoundingClientRect().left;
      for (let i = 0; i < 10; i++) { q('.gm-tap').click(); await __t.sleep(40); }
      await __t.until(() => __game.state === 'end' && __game.saved, 4000); await __t.sleep(200);
      const card = q('.gm-end .gm-card').getBoundingClientRect();
      a.end = __gm().end; a.cardIn = card.left >= 0 && card.right <= innerWidth && card.bottom <= q('.gm-ov').getBoundingClientRect().bottom; a.over = __gm().over; a.zh = /[\u4e00-\u9fff]/.test((a.end + a.hud + a.tap[0] + a.ks.join() + a.foot.join()).replace(/小咪/g, '')) && document.documentElement.lang === 'en';   // 寵物的名字是自己取的，不算
      return a;
    });
    await pl.shot(path.join(OUT, `end-${lang}-390.png`));
    check(`F15 ${lang} 手機：寵物頁、視窗、小遊戲、結果卡片都不超出畫面，字沒有被切掉，按鈕一樣寬，動作的次數（10 reps／10 回）不拆成兩行` + (lang === 'en' ? '，沒有漏翻的中文' : ''),
      !r.rowOver && r.over0 === 0 && r.over1 === 0 && r.nb.length === 3 && r.nb.every(x => x[1] === 1) && r.top.petIn && r.top.bowlIn && r.top.barIn && r.ks.length === 5 && r.ks.every(k => !k[1]) && r.foot.every(b => !b[1]) && Math.abs(r.foot[0][2] - r.foot[1][2]) <= 1 && !r.tap[1] && !r.hudOver && r.cardIn && r.over === 0 && !r.zh, r);
    await pl.close();
  }
  check('E1 整個過程沒有錯誤（測試自己弄壞的相機、辨識、存檔不算）', !p.errs.filter(e => !/NotAllowedError|no$|full|Failed to fetch dynamically|throw new Error/.test(e)).length, p.errs);
  await p.close();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

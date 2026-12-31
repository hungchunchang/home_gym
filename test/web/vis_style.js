#!/usr/bin/env node
// 視覺美感測試員第二輪（12-31）的第二批：按鈕和風格統一以後守住。
// 一個畫面只有一顆主要（藍色）按鈕；分段選擇沒有框、選到的是深咖啡色；「開｜關」是滑動開關；狀態是字不是按鈕；
// 勾選格跟 App 同一套顏色；手機最上面的頁名不跟橫幅重複；換日期的按鈕沒有框；遊戲的圖是家裡的牆和地板；
// 電腦版紀錄頁右邊那一欄，內容短的時候白色卡片只包到內容。
// 只開本機的網頁（沒有登入、沒有後端）。瀏覽器是靜音的無頭 Chrome。
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js'); const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const SEL = 'rgb(51, 36, 28)', NONE = 'rgba(0, 0, 0, 0)';
(async () => {
  const web = await front(DEPLOY_DIR), P = await open(web.url + '/', 'visstyle', { w: 390, h: 844, plans: 0 }), ev = P.ev;
  // 課表內容：好幾次訓練，也只有一顆藍色
  const a = await ev(async () => { const plan = await commitPlanImport(validatePlan(samplePlan())); await __t.go('#/plan/' + plan.id, 400);
    const shown = x => x.getClientRects().length > 0, prim = [...document.querySelectorAll('#main .btn-primary')].filter(shown), starts = [...document.querySelectorAll('#main .day-act .btn')].filter(b => b.textContent === '開始訓練');
    return { sessions: plan.sessions.length, prim: prim.map(b => b.textContent), starts: starts.length }; });
  check('S1 課表內容：每一次訓練都有「開始訓練」，但只有接下來要練的那一次是主要按鈕', a.sessions > 1 && a.starts === a.sessions && a.prim.length === 1 && a.prim[0] === '開始訓練', a);
  // 分段選擇、滑動開關
  const b = await ev(async () => { await __t.go('#/settings', 300); document.querySelector('#main [data-set="show"] .set-h').click(); await __t.sleep(400);
    const sec = document.querySelector('#main [data-set="show"]'), seg = sec.querySelector('.seg:not(.tog)'), cs = getComputedStyle(seg), on = getComputedStyle(seg.querySelector('button.on'));
    const tog = sec.querySelector('.seg.tog'), r = tog.getBoundingClientRect(), was = tog.firstElementChild.classList.contains('on'); tog.querySelector('button:not(.on)').click(); await __t.sleep(400);
    const tog2 = document.querySelector('#main [data-set="show"] .seg.tog'), now = tog2.firstElementChild.classList.contains('on'); tog2.querySelector('button:not(.on)').click(); await __t.sleep(300);
    return { border: cs.borderTopWidth, on: on.backgroundColor, togW: Math.round(r.width), togH: Math.round(r.height), was, now, back: document.querySelector('#main [data-set="show"] .seg.tog').firstElementChild.classList.contains('on'), over: __t.overflow() }; });
  check('S2 設定：分段選擇沒有框、選到的是深咖啡色；「開｜關」是一顆小的滑動開關（至少 44 高），按一下就換、再按換回來', b.border === '0px' && b.on === SEL && b.togW <= 80 && b.togH >= 44 && b.was !== b.now && b.back === b.was && b.over <= 0, b);
  // 商店：狀態是字；買和換的按鈕都是次要的
  const c = await ev(async () => { S.shop = shopOf({ v: 1, earned: 200, spent: 0, last: '', own: ['shirt-blue'], use: { shirt: 'shirt-blue' }, food: 5 }); await __t.go('#/shop', 400);
    const st = [...document.querySelectorAll('#main .shop-it > .badge')].map(x => getComputedStyle(x).backgroundColor), ck = h('input', { type: 'checkbox' }); ck.checked = true; document.querySelector('#main').append(ck); await __t.frames(2);
    const cs = getComputedStyle(ck), box = { ap: cs.appearance || cs.webkitAppearance, bg: cs.backgroundColor }; ck.remove();
    return { st: [...new Set(st)], n: st.length, prim: document.querySelectorAll('#main .btn-primary').length, box }; });
  check('S3 商店：「用著」「有了」「還沒有」沒有底色（是字，不像按鈕），整頁沒有藍色的主要按鈕', c.n > 3 && c.st.length === 1 && c.st[0] === NONE && c.prim === 0, c);
  check('S4 勾選格是自己畫的（不是瀏覽器預設的藍），勾起來是深咖啡色', c.box.ap === 'none' && c.box.bg === SEL, c.box);
  // 手機最上面的頁名：橫幅還在畫面上就不寫，捲下去才出現
  const d = await ev(async () => { await __t.go('#/shop', 400); await __t.sleep(200); const t = document.querySelector('#tb-title'), top = getComputedStyle(t).visibility; scrollTo(0, 500); await __t.sleep(300); const down = getComputedStyle(t).visibility; scrollTo(0, 0); await __t.sleep(300);
    const back = getComputedStyle(t).visibility; await __t.go('#/stats', 400); await __t.sleep(200); return { text: t.textContent, top, down, back, other: getComputedStyle(t).visibility }; });
  check('S5 手機：商店的橫幅已經寫了「商店」，最上面那一條先不寫；橫幅捲出去才出現，捲回來又收起來；沒有橫幅的頁照常寫', d.top === 'hidden' && d.down === 'visible' && d.back === 'hidden' && d.other === 'visible', d);
  // 換日期的按鈕、遊戲的圖
  const e = await ev(async () => { await __t.go('#/game', 400); const art = document.querySelector('#main .gm-art'), nb = h('button', { class: 'rnav-b', type: 'button' }, 'x'); document.querySelector('#main').append(nb); await __t.frames(2);
    const o = { art: getComputedStyle(art).backgroundImage, go: [...document.querySelectorAll('#main .gm-go')].map(x => x.classList.contains('btn-primary')), nav: getComputedStyle(nb).borderTopWidth, title: document.querySelector('#main .ph-room h1').textContent }; nb.remove(); return o; });
  check('S6 遊戲：卡片上面的圖是家裡的牆和地板（不是黑底）；每張卡片的「開始」是次要按鈕；換日期的按鈕沒有框', /249, 217, 168/.test(e.art) && e.go.length >= 3 && e.go.every(x => !x) && e.nav === '0px' && e.title === '遊戲', e);
  // 電腦版紀錄頁右邊那一欄
  await P.size(1280, 900);
  const f = await ev(async () => { await __t.go('#/stats', 400); const sp = h('div', { class: 'rsplit' }, h('div', null, 'x'), h('div', { class: 'rpanel', style: 'height:500px' }, h('div', { class: 'rpanel-top' }, h('h2', null, '短的')), h('div', { class: 'rpanel-scroll' }, h('p', null, '一行')))); document.querySelector('#main').append(sp); await __t.frames(2);
    const p = sp.querySelector('.rpanel'); panelFill(p); const short = parseFloat(p.style.getPropertyValue('--fill')) || 0, box = Math.round(p.getBoundingClientRect().height), bg = getComputedStyle(p).backgroundColor;
    p.querySelector('.rpanel-scroll').append(h('div', { style: 'height:900px' }, 'y')); await __t.frames(2); panelFill(p); const long = p.style.getPropertyValue('--fill'); sp.remove(); return { short, box, bg, long }; });
  check('S7 電腦：紀錄頁右邊那一欄高度不變；內容短的時候白色卡片只包到內容，內容要捲的時候包滿', f.box === 500 && f.short > 60 && f.short < 300 && f.bg === NONE && f.long === '', f);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await P.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

#!/usr/bin/env node
// 自己調的外型：設定「人物」可以選膚色、髮型、髮色；整個網頁的人物跟著換；再按一次同一個顏色就換回原本的。
// 只開本機的網頁（沒有登入、沒有後端）。瀏覽器是靜音的無頭 Chrome。
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js'); const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
(async () => {
  const web = await front(DEPLOY_DIR), P = await open(web.url + '/', 'look', { w: 390, h: 844, plans: 0 }), ev = P.ev;
  const a = await ev(async () => { await __t.sec('me'); const card = document.querySelector('#main [data-set="me"]'), dots = [...card.querySelectorAll('.me-dots')].map(g => [...g.children].map(b => b.getAttribute('aria-label')));
    const fig = () => PERSON.standing(STD.GENERAL, who(), myM()).s, f0 = fig(); card.querySelector('[aria-label="膚色 5"]').click(); card.querySelector('[aria-label="紅棕色"]').click(); [...card.querySelectorAll('.seg button')].find(b => b.textContent === '短髮').click(); await __t.sleep(200);
    const f1 = fig(), on = [...card.querySelectorAll('.me-dot.on')].map(b => b.getAttribute('aria-label')), set = [S.settings.skin, S.settings.hair, S.settings.hairdo];
    await __t.go('#/', 400); const room = document.querySelector('.hroom svg').innerHTML;
    return { dots, on, set, skin: f1.includes('#8a5636') && !f0.includes('#8a5636'), hair: f1.includes('#b5462f'), short: f1 !== f0, room: room.includes('#8a5636') && room.includes('#b5462f'), sync: ['skin', 'hair', 'hairdo'].every(k => SYNC_SETTINGS.includes(k)) }; });
  check('K1 設定「人物」有五個膚色、兩種髮型、五個髮色；選了以後人物馬上換（首頁房間裡也是），選到的有框；這三項跟著帳號', a.dots.length === 2 && a.dots[0].length === 5 && a.dots[1].length === 5 && JSON.stringify(a.on) === JSON.stringify(['膚色 5', '紅棕色']) && JSON.stringify(a.set) === JSON.stringify(['s5', 'red', 'short']) && a.skin && a.hair && a.short && a.room && a.sync, a);
  const b = await ev(async () => { await __t.sec('me'); const card = document.querySelector('#main [data-set="me"]'); card.querySelector('[aria-label="膚色 5"]').click(); await __t.sleep(150);
    return { skin: S.settings.skin, on: [...card.querySelectorAll('.me-dot.on')].map(x => x.getAttribute('aria-label')), fig: PERSON.standing(STD.GENERAL, who(), myM()).s.includes('#8a5636'), friend: showOf({ show: { who: 'm', skin: 's4', hair: 'gray', hairdo: 'bun', use: [] } }).look, bad: showOf({ show: { skin: 'x', hair: 'y', hairdo: 'z' } }).look }; });
  check('K2 再按一次同一個膚色就換回原本的；朋友的膚色、髮色、髮型也照他選的畫，不認得的不管', b.skin === null && JSON.stringify(b.on) === JSON.stringify(['紅棕色']) && !b.fig && b.friend.skin === '#b9794f' && b.friend.hair === '#9a948f' && b.friend.do === 'bun' && Object.keys(b.bad).length === 0, b);
  const c = await ev(async () => { await __t.sec('me'); const rows = [...document.querySelectorAll('#main [data-set="me"] .set-line')], r = rows.find(x => x.querySelector('.label').textContent === '衣服'), a = r && r.querySelector('a'); if (a) a.click(); await __t.sleep(300); const h1 = location.hash;
    await __t.go('#/stats', 200); await __t.go('#/me', 400); const f = [...document.querySelectorAll('.me-form .me-f')].find(x => x.firstElementChild.textContent === '衣服'); return { txt: a && a.textContent, h1, me: !!f, go: f && f.querySelector('a').getAttribute('href'), at: f && [...f.parentElement.children].indexOf(f) }; });
  check('K3 「人物」的欄位有一行「衣服」，按了到商店；「我的力量」那裡的欄位也有，排在「人物」下面', c.txt === '換一件' && c.h1 === '#/shop' && c.me && c.go === '#/shop' && c.at === 1, c);
  check('E1 網頁沒有錯誤', !P.errs.length, P.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await P.close(); await web.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

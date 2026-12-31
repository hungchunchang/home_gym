// 定時提醒（設定頁「定時提醒」、sw.js 收通知）：開這台裝置的通知、選時間和星期、每日簡單操建立一份課表、傳一則試試、重開網頁還在、登出就不收了；
// iPhone 的 Safari 分頁寫怎麼開；通知按了到對的頁。瀏覽器的推送換成假的（推送網址指到這裡開的小伺服器）；sw.js 的 push 用 DevTools 送進去。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔），帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的。
//   node test/web/cf_remind.js      CF_PORT=後端的埠（預設 9840；用到 CF_PORT、CF_PORT+1）
const http = require('http'); const path = require('path');
const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_remind');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 9840), HOST = `127.0.0.1:${PORT + 1}`;
const got = []; const fake = http.createServer((q, s) => { q.resume(); q.on('end', () => { got.push(q.url); s.writeHead(201).end(); }); });

/* 假的推送：權限照 __perm，訂閱存在 localStorage（重新載入還在，跟真的一樣） */
const STUB = host => `(() => {
  const P = Uint8Array.from(atob('BCVxsr7N/eNgVRqvHtD0zTZsEc6+VV+JvLexhqUzORcxaOzi6+AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4='), c => c.charCodeAt(0));
  const b = u => btoa(String.fromCharCode(...u)).replace(/\\+/g, '-').replace(/\\//g, '_').replace(/=+$/, '');
  const make = ep => ({ endpoint: ep, toJSON: () => ({ endpoint: ep, keys: { p256dh: b(P), auth: b(P.slice(1, 17)) } }), unsubscribe: async () => { localStorage.removeItem('t-sub'); return true; } });
  PushManager.prototype.getSubscription = async () => localStorage.getItem('t-sub') ? make(localStorage.getItem('t-sub')) : null;
  PushManager.prototype.subscribe = async o => { window.__subKey = o.applicationServerKey.length; localStorage.setItem('t-sub', 'http://${host}/dev1'); return make('http://${host}/dev1'); };
  Object.defineProperty(Notification, 'permission', { get: () => localStorage.getItem('t-perm') || 'default' });
  Notification.requestPermission = async () => { window.__asked = (window.__asked || 0) + 1; const v = localStorage.getItem('t-ans') || 'granted'; localStorage.setItem('t-perm', v); return v; };
})()`;
const HELP = () => {
  window.__rm = () => [...document.querySelectorAll('#set-b-remind .rm-row')].map(r => ({ t: (r.querySelector('.label') || {}).textContent || '', time: (r.querySelector('.rm-time span') || {}).textContent || '', on: (r.querySelector('.seg .on') || {}).textContent || '',
    days: [...r.querySelectorAll('.rm-days button')].map(b => b.classList.contains('on') ? '1' : '0').join(''), btn: [...r.querySelectorAll(':scope > .btn, .rm-wide .btn')].map(b => b.textContent).join('|') }));
  window.__rmOpen = async () => { goSet('remind'); await __t.quiet(); await __t.until(() => rem.at, 5000); await __t.quiet(); return __rm(); };
  window.__rmSet = async (i, text) => { [...document.querySelectorAll('#set-b-remind .rm-row')[i].querySelectorAll('button')].find(b => b.textContent === text).click(); await __t.sleep(300); await __t.quiet(); await __t.sleep(300); };
  window.__val = () => document.querySelector('#set-v-remind').textContent;
  window.__saved = () => document.querySelector('#set-b-remind .rm-saved').textContent;
};

(async () => {
  await new Promise(r => fake.listen(PORT + 1, '127.0.0.1', r));
  const be = await backend(PORT, { site: DEPLOY_DIR, env: { PUSH_TEST_HOST: HOST } });
  const help = async p => { await p.ev(HELP0); await p.ev(HELP); };
  const A = await open(be.url + '/#/', 'remindA', { w: 390, h: 844, plans: 0, pre: STUB(HOST) }); await help(A);
  await A.ev(() => __signIn('ra', 'ra@example.com', '小安'));
  const db = sql => { const { DatabaseSync } = require('node:sqlite'); const d = new DatabaseSync(be.db, { readOnly: true }); try { return d.prepare(sql).all(); } finally { d.close(); } };

  let r = await A.ev(async () => ({ rows: await __rmOpen(), v: __val(), over: __t.overflow(), asked: window.__asked || 0 }));
  check('R1 everything is off at first, with a time ready for each, and nothing has been asked', r.rows.length === 4 && r.rows.every(x => x.on === '關') && r.rows.map(x => x.time).join() === ',18:30,08:00,20:30' && r.v === '關' && r.over <= 0 && !r.asked, r);
  check('R1b the easy moves and the jog already show the seven weekdays, none of them chosen; the plan has none', r.rows.map(x => x.days).join() === ',,0000000,0000000' && r.rows[2].t === '簡單操' && r.rows[3].t === '超慢跑', r.rows);
  r = await A.ev(async () => { await __rmSet(0, '開'); return { rows: __rm(), v: __val(), key: window.__subKey }; });
  check('R2 turning this device on also turns on the plan reminder, and offers a test', r.rows[0].on === '開' && r.rows[1].on === '開' && r.rows[4] && r.rows[4].btn === '傳一則試試' && r.v === '1 個開著' && r.key === 65, r);
  r = await A.ev(async () => { await __rmSet(4, '傳一則試試'); return document.querySelector('#toast-root').textContent; });
  check('R3 the test goes out to this device, and the page says it was sent', got.join() === '/dev1' && !/沒有成功/.test(r) && /送出了/.test(r), { got, r });
  r = await A.ev(async () => { await __rmSet(2, '開'); await __rmSet(3, '開'); await __sync(); const p = [...S.plans.values()]; return { rows: __rm(), n: p.length, title: p[0].title, items: p[0].sessions[0].items.length, sched: S.schedule.size, pose: p[0].sessions[0].items.filter(i => stdOf(S.exercises.get(i.exerciseId))).length }; });
  const rows = db("SELECT kind, time, days, tz, ref, next_at FROM reminders");
  check('R4 daily moves become one ordinary plan (5 moves, each with its own drawing), not put on a date', r.n === 1 && r.title === '每日簡單操' && r.items === 5 && r.pose === 5 && r.sched === 0 && r.rows[2].days === '1111111' && rows.length === 3 && rows.every(x => x.next_at > Date.now()) && rows.find(x => x.kind === 'daily').ref, { r, rows });
  r = await A.ev(async () => { const b = i => document.querySelectorAll('#set-b-remind .rm-row')[3].querySelectorAll('.rm-days button')[i]; b(5).click(); b(6).click();
    const inp = document.querySelectorAll('#set-b-remind .rm-row')[3].querySelector('input'); inp.focus(); inp.value = '19:05'; inp.dispatchEvent(new Event('input', { bubbles: true })); inp.dispatchEvent(new Event('change', { bubbles: true })); await __t.sleep(700); return { row: __rm()[3], over: __t.overflow() }; });
  const jog = db("SELECT * FROM reminders WHERE kind = 'jog'")[0];
  check('R5 weekdays and the time can be changed and are saved', r.row.days === '1111100' && r.row.time === '19:05' && r.over <= 0 && jog.days === '12345' && jog.time === '19:05', { r, jog });
  await A.shot(path.join(OUT, 'set-390.png'));
  const e0 = A.errs.length;
  r = await A.ev(async () => {
    const real = cloudApi, day = i => document.querySelectorAll('#set-b-remind .rm-row')[3].querySelectorAll('.rm-days button')[i], toast1 = () => document.querySelector('#toast-root').textContent; const a = __saved();
    day(5).click(); await __t.sleep(30); const now = __saved(); await __t.sleep(900); const b = __saved(); day(5).click(); await __t.sleep(900);
    cloudApi = async (m, u, x) => { if (m === 'POST') throw cloudErr('unavailable', $t('連不上雲端')); return real(m, u, x); };
    day(6).click(); await __t.sleep(1200); const c = { saved: __saved(), days: __rm()[3].days, toast: toast1() }; await __rmSet(1, '關'); const d = { saved: __saved(), on: __rm()[1].on }; cloudApi = real; return { a, now, b, c, d };
  });
  check('R5e the card says "已儲存" once a change is kept (not while it is on its way); when it could not be kept it says why, drops that word and shows what was there before', r.a === '已儲存' && r.now === '' && r.b === '已儲存' && r.c.saved === '' && r.c.days === '1111100' && /連不上雲端，請再試一次/.test(r.c.toast) && r.d.saved === '' && r.d.on === '開', r);
  r = await A.ev(async () => {
    const real = cloudApi, was = rem; rem = remFresh(cloudMe()); let ok = false, n = 0; cloudApi = async (m, u, x) => { if (m === 'GET' && u === '/api/remind') { n++; await __t.sleep(150); if (!ok) throw cloudErr('unavailable', $t('連不上雲端')); } return real(m, u, x); };
    const box = () => document.querySelector('#set-b-remind .rm'), grey = () => [...box().querySelectorAll('.seg button, .rm-days button')].every(b => b.disabled);
    refresh(); await __t.sleep(60); await __t.sec('remind'); const a = { txt: __saved(), grey: grey() }; await __t.until(() => /讀不到/.test(box().textContent), 3000); const b = { row: box().firstElementChild.textContent, grey: grey(), saved: __saved(), over: __t.overflow() };
    ok = true; [...box().querySelectorAll('button')].find(x => x.textContent === '再試一次').click(); await __t.until(() => rem.at, 3000); await __t.sleep(100); const c = { row: box().firstElementChild.textContent, grey: grey(), days: __rm()[3].days, n }; cloudApi = real; return { a, b, c, had: !!was.at };
  });
  check('R5f when the settings cannot be read, the card says so with the reason and a button to try again; that brings them back', r.a.txt === '連線中…' && r.a.grey && /讀不到提醒的設定/.test(r.b.row) && /連不上雲端/.test(r.b.row) && /再試一次/.test(r.b.row) && r.b.grey && r.b.saved === '' && r.b.over <= 0 && /這台裝置收通知/.test(r.c.row) && !r.c.grey && r.c.days === '1111100' && r.c.n === 2, r);
  await A.ev(() => __t.sleep(100)); const mine = A.errs.splice(e0);   // 上面兩項故意弄出來的：兩次沒存到、一次讀不到，網頁會記在 console；別的錯誤照樣算在最後的 E
  check('R5g those failures are also in the console, and nothing else is', mine.length === 3 && mine.every(e => /連不上雲端（unavailable）/.test(e)), mine);
  r = await A.ev(async () => { await __rmSet(2, '關'); await __rmSet(2, '開'); return S.plans.size; });
  check('R6 turning daily moves off and on again keeps the same plan', r === 1, r);

  r = await A.ev(async () => { const real = cloudApi; let let1; const gate = new Promise(z => { let1 = z; });
    cloudApi = async (m, u, b) => { const j = await real(m, u, b); if (m === 'GET' && u === '/api/remind') await gate; return j; };
    const slow = remLoad(); await __t.sleep(200); await __rmSet(1, '關'); let1(); await slow; cloudApi = real; const off = remItem('plan').on; await __rmSet(1, '開'); return { off, on: remItem('plan').on }; });
  check('R6b an answer that was asked for before a change does not undo it on the screen', r.off === false && r.on === true, r);

  r = await A.ev(async () => { const b = i => document.querySelectorAll('#set-b-remind .rm-row')[3].querySelectorAll('.rm-days button')[i]; await __rmSet(3, '關'); const off = __rm()[3]; b(0).click(); await __t.sleep(30); const now = __rm()[3]; b(2).click(); b(4).click(); await __t.sleep(1200); return { off, now, end: __rm()[3] }; });
  const three = db("SELECT * FROM reminders WHERE kind = 'jog'")[0];
  check('R5b with the reminder off, pressing a weekday turns it on for that day only; more days can be added right away', r.off.on === '關' && r.off.days === '0000000' && r.now.on === '開' && r.now.days === '1000000' && r.end.on === '開' && r.end.days === '1010100' && three.days === '135' && three.time === '19:05', { r, three });
  r = await A.ev(async () => { const p = [...S.plans.values()][0], d = ymd(addDays(new Date(), 3)); openAssign(p, null, () => {}); await __t.sleep(100); const before = /幾點提醒我/.test(__t.modal().textContent); __t.modal().querySelector('.modal-x').click(); await assignTraining(d, p, p.sessions[0]);
    openAssign(p, null, () => {}); await __t.sleep(100); await __t.click('選時間', __t.modal()); await __t.sleep(400); const out = { before, open: !!__t.modal(), hash: location.hash, on: (document.querySelector('#main .set-sec.on') || { dataset: {} }).dataset.set }; await unassignTraining(d); return out; });
  check('R5c after a plan is put on a date, that dialog leads to where the reminder time is chosen', !r.before && !r.open && r.hash === '#/settings' && r.on === 'remind', r);

  await A.reload(); await A.inject(); await help(A);
  r = await A.ev(async () => { await __t.until(() => cloud.state === 'in' && rem.sub, 8000); return { rows: await __rmOpen(), asked: window.__asked || 0 }; });
  check('R7 after reopening the page this device is still on, without asking again', r.rows[0].on === '開' && r.rows[3].time === '19:05' && r.asked === 0, r);

  // 按了通知
  r = await A.ev(async () => { const go = async g => { navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { go: g } })); await __t.sleep(500); await __t.quiet(); return location.hash; };
    const ref = rem.items.daily.ref, a = await go('#/plan/' + ref), h = document.querySelector('#main h1').textContent, b = await go('#/game/go/jog'), c = document.querySelector('#main [data-game="jog"]').getBoundingClientRect();
    const d = await go('#/'); return { a: a === '#/plan/' + ref, h, b, seen: c.top < innerHeight && c.bottom > 0, mid: Math.abs((c.top + c.bottom) / 2 - innerHeight / 2) < 200, d }; });
  check('R8 pressing a notification opens the daily moves, the slow jog card, or today', r.a && r.h === '每日簡單操' && r.b === '#/game' && r.seen && r.mid && r.d === '#/', r);
  r = await A.ev(async () => { const p = [...S.plans.values()][0]; startSession(p, p.sessions[0]); await __t.sleep(500); const h0 = location.hash; navigator.serviceWorker.dispatchEvent(new MessageEvent('message', { data: { go: '#/game/go/jog' } })); await __t.sleep(400); return { h0, h1: location.hash }; });
  check('R9 in the middle of a workout a notification does not leave it', /^#\/train\//.test(r.h0) && r.h0 === r.h1, r);

  // sw.js：在假的 service worker 環境裡跑同一個檔案
  const sw = (tabs = []) => { const on = {}, out = { shown: [], opened: [], closed: 0 }, wait = [];
    const self = { addEventListener: (k, f) => { on[k] = f; }, location: new URL(be.url + '/sw.js'), registration: { showNotification: async (t, o) => { out.shown.push({ t, ...o }); } },
      clients: { matchAll: async () => tabs, openWindow: async u => { out.opened.push(u); } } };
    require('vm').runInNewContext(require('fs').readFileSync(path.join(DEPLOY_DIR, 'sw.js'), 'utf8'), { self, URL, caches: {}, console });
    const run = async (k, e) => { on[k]({ waitUntil: x => wait.push(x), ...e }); await Promise.all(wait); return out; };
    return { push: text => run('push', { data: { json: () => JSON.parse(text) } }), click: url => run('notificationclick', { notification: { data: { url }, close: () => { out.closed++; } } }) }; };
  const jogUrl = be.url + '/#/game/go/jog';
  r = (await sw().push(JSON.stringify({ web_push: 8030, notification: { title: '超慢跑', body: '今天還沒做', tag: 'hg-jog', navigate: jogUrl } }))).shown;
  check('R10 a pushed reminder is shown with its text and where it goes', r.length === 1 && r[0].t === '超慢跑' && r[0].body === '今天還沒做' && r[0].data.url === jogUrl, r);
  r = (await sw().push('not json')).shown;
  check('R11 content that cannot be read still shows something (or the browser would cancel it)', r.length === 1 && r[0].t === 'HomeGym', r);
  const said = [], tab = { url: be.url + '/#/', postMessage: m => said.push(m), focus: async () => said.push('focus') }, c0 = await sw().click(jogUrl), c1 = await sw([tab]).click(jogUrl), c2 = await sw().click('https://example.com/x');
  check('R11b pressing it opens the app there, or uses the one already open; never another site', c0.opened.join() === jogUrl && c1.opened.length === 0 && said[0].go === '#/game/go/jog' && said[1] === 'focus' && c2.opened.join() === be.url + '/' && c0.closed === 1, { c0, said, c2 });

  await A.ev(async () => { location.hash = '#/'; await __t.sleep(300); await cloudSignOut(); await __t.sleep(500); });
  r = await A.ev(async () => { goSet('remind'); await __t.quiet(); return { rows: __rm(), sub: localStorage.getItem('t-sub') }; });
  check('R12 signing out stops notifications on this device', db('SELECT count(*) AS n FROM push_devices')[0].n === 0 && r.sub === null && r.rows.length === 1 && /登入/.test(r.rows[0].btn), r);

  const B = await open(be.url + '/#/', 'remindB', { w: 390, h: 844, plans: 0, pre: STUB(HOST) + `;localStorage.setItem('t-ans', 'denied')` }); await help(B); await B.ev(() => __signIn('rb', 'rb@example.com', '小白'));
  r = await B.ev(async () => { await __rmOpen(); document.querySelectorAll('#set-b-remind .rm-row')[3].querySelector('.rm-days button').click(); await __t.sleep(500); const day = __rm()[3]; localStorage.removeItem('t-perm'); await __rmSet(1, '開'); return [...__rm(), day]; });
  check('R13 saying no to the browser: it says so, and nothing is turned on (not by a weekday either)', r[0].on === '' && r[1].on === '關' && r[4].on === '關' && r[4].days === '0000000' && r.length === 5 && db("SELECT count(*) AS n FROM reminders WHERE uid = 'rb'")[0].n === 0, r);
  await B.ev(() => { delete window.PushManager; Object.defineProperty(navigator, 'userAgent', { value: 'Mozilla/5.0 (iPhone; CPU iPhone OS 19_0 like Mac OS X)', configurable: true }); });
  r = await B.ev(async () => { location.hash = '#/'; await __t.sleep(300); const rows = await __rmOpen(); [...document.querySelectorAll('#set-b-remind .btn')].find(b => b.textContent === '怎麼開').click(); await __t.sleep(200); return { b: rows[0].btn, li: [...document.querySelectorAll('.modal li')].map(x => x.textContent) }; });
  check('R14 in an iPhone browser tab it says how to add the app to the Home Screen', r.b === '怎麼開' && r.li.length === 3, r);
  check('E no errors on the page', !A.errs.length && !B.errs.length, [...A.errs, ...B.errs]);
  await A.close(); await B.close(); await be.close(); fake.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL', e); process.exit(1); });

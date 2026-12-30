// 照課表練到一半多做一個課表裡沒有的動作；改紀錄的時候補一個漏記的。新手測試第四十五輪：那一天排了課表，8 位有 7 位按「開始訓練」，練到一半想做課表裡沒有的伏地挺身，
// 4 位打開「全部動作」找地方加，找不到，3 位就停在那裡；另外 1 位打開「修改昨天的紀錄」想補一個漏記的動作，也找不到，只好再記一筆。
//   node test/web/add_ex.js      SITE_DIR（沒給就自己準備一份）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

(async () => {
  /* 不載入真的骨架模型：沒有顯示卡的電腦（GitHub）上它會自己印錯誤訊息 */
  const p = await open(FILE, 'add_ex', { media: true, plans: 0, pre: 'window.__poseStub = { detect: () => null };' }); const { ev } = p;
  await p.size(390, 664);
  await ev(async () => {
    const q = s => document.querySelector(s), all = (s, e = document) => [...e.querySelectorAll(s)];
    Object.assign(S.settings, { camRec: false, freeCam: false, recCountdown: 0 }); await saveSettings();
    window.__pl = await commitPlanImport(validatePlan({ schema: 'workout-plan/v1', title: '週末快練', notes: '', weekOf: ymd(mondayOf(new Date())),
      exercises: [['ax_0', '測試深蹲'], ['ax_1', '測試划船'], ['ax_2', '測試棒式']].map(([id, name]) => ({ id, name, bodyParts: ['腿'], cues: [] })),
      sessions: [{ title: '週末快練', day: dayKeyOf(ymd()), items: [{ exerciseId: 'ax_0', sets: 2, reps: 10, restSec: 60 }, { exerciseId: 'ax_1', sets: 2, reps: 8, restSec: 60 }, { exerciseId: 'ax_2', sets: 1, durationSec: 30, restSec: 60 }] }] }));
    await assignTraining(ymd(), __pl, __pl.sessions[0]);
    window.__log = () => S.logs.get(__id); window.__it = () => __log().items[__log().cursor];
    window.__st = () => { const l = __log(), i = __it(); return { cur: i.name, phase: i.phase, items: l.items.map(x => x.name), n: l.items.map(x => x.sets.length), back: all('#main .tr-back1').length, over: document.documentElement.scrollWidth - innerWidth, modal: !!__t.modal() }; };
    window.__go = async () => { await __t.go('#/'); startSession(__pl, __pl.sessions[0]); await __t.until(() => q('#main .big-btn'), 4000); await __t.frames(2); __id = [...S.logs.values()].filter(l => l.status === 'active').pop().id; };
    window.__big = async () => { q('#main .big-btn').click(); await __t.frames(2); };
    window.__set = async () => { if (__it().phase !== 'set') await __big(); __it().setStartedAt -= 20000; await __big(); };
    window.__list = async () => { all('#main button').find(b => b.textContent.trim() === '全部動作').click(); await __t.until(() => __t.modal(), 3000); await __t.frames(2); return all('button', __t.modal()).map(b => b.textContent.trim()); };
    window.__add = async (...names) => { const m = __t.modal(); (m ? __t.find('＋ 加入動作', m) : all('.logcard-body .cl-add button').pop()).click(); await __t.until(() => __t.modal() && __t.modal() !== m && __t.modal().querySelector('.pick-it'), 4000); const w = __t.modal(), i = w.querySelector('input[type=search]'), see = [];
      for (const n of names) { i.value = n; i.dispatchEvent(new Event('input')); await __t.frames(2); const b = all('.pick-it', w).find(b => b.querySelector('b').textContent === n && !b.classList.contains('pick-new')); see.push(b.innerText); b.click(); }
      await __t.click(new RegExp('^都選好了（' + names.length + ' 個）$'), w); await __t.until(() => !__t.modal(), 3000); await __t.sleep(150); return see; };
    window.__shut = async () => { __log().items.forEach(i => { if (i.phase === 'set') i.phase = i.sets.length ? 'rest' : 'ready'; }); await endLog(__log(), nowISO()); await __t.go('#/'); };
    window.__edit = async () => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', ty: null, sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: true, back: false, step: null, list: false, jump: false, pick: 0, day: ymd(), who: null }); if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh(); await __t.until(() => q('.rdetail .log-item'), 4000); await __t.sleep(200); };
    window.__rows = () => all('.rdetail .log-item').map(x => [x.querySelector('.lc-nm').textContent, all('.set-row', x).length, (x.querySelector('.muted.small') || { textContent: '' }).textContent]);
  });

  // ---------- 1. 照課表練到一半 ----------
  let r = await ev(async () => { await __go(); await __set(); const a = __st(), b = await __list(); const see = await __add('伏地挺身'), it = __it(); return { a, b, see, st: __st(), extra: it.extra, pl: it.planned, plan: S.plans.get(__pl.id).sessions[0].items.length, h: document.querySelector('#main').innerText.replace(/\s+/g, ' ') }; });
  check('A1 resting after a set: "全部動作" has "＋ 加入動作"; the exercise picked goes right after the current one and is on the screen, ready to start; the plan itself is not changed',
    r.a.phase === 'rest' && r.b.includes('＋ 加入動作') && eq(r.st.items, ['測試深蹲', '伏地挺身', '測試划船', '測試棒式']) && r.st.cur === '伏地挺身' && r.st.phase === 'ready' && r.extra && r.pl.sets > 0 && r.plan === 3 && /伏地挺身/.test(r.h) && /動作 2 \/ 4/.test(r.h) && r.st.over <= 0, r);
  r = await ev(async () => { const n = __st().back; document.querySelector('#main .tr-back1').click(); await __t.frames(3); const st = __st(); return { n, st, db: (await DB.get('logs', __id)).items.length }; });
  check('A2 "回到上一步" takes the added exercise away again and goes back to the rest', r.n === 1 && eq(r.st.items, ['測試深蹲', '測試划船', '測試棒式']) && r.st.cur === '測試深蹲' && r.st.phase === 'rest' && r.db === 3, r);
  r = await ev(async () => { await __big(); const a = __st(); await __list(); await __add('伏地挺身'); const b = __st(), t = __t.lastToast(); await __set(); const c = __st(); return { a, b, t, c }; });
  check('A3 in the middle of a set: the set goes on, the exercise only waits in the list and a line says so', r.a.phase === 'set' && r.b.phase === 'set' && r.b.cur === '測試深蹲' && r.b.items[1] === '伏地挺身' && r.t === '已加入「伏地挺身」，做完這一組就可以換過去' && r.c.cur === '測試深蹲' && eq(r.c.n, [2, 0, 0, 0]), r);
  r = await ev(async () => { await __list(); const see = await __add('測試棒式'), a = __st(); return { see, a }; });
  check('A4 picking one that is in today\'s plan and not done yet goes to that one instead of adding it twice (the list says it is in the plan already)', /課表裡已經有了/.test(r.see[0]) && r.a.cur === '測試棒式' && r.a.items.length === 4, r);
  r = await ev(async () => { await __set(); const o = [__st().cur]; for (let i = 0; i < 6 && __log().status === 'active' && __it().phase === 'wrap' && !__t.modal(); i++) { await __big(); o.push(__log().status === 'active' ? __st().cur : 'end'); if (__log().status !== 'active' || __it().phase !== 'ready') break; await __set(); while (__it().phase === 'rest') await __set(); } return { o, st: __log().status, n: __log().items.map(x => [x.name, x.sets.length]) }; });
  check('A5 going on from there: "下一個動作" reaches the ones left out, the added one too, and the training ends when all are done', eq(r.o, ['測試棒式', '伏地挺身', '測試划船', 'end']) && r.st === 'done' && r.n.every(x => x[1] > 0), r);

  /* 第四十六輪：加的做完了，下一步直接接著往下走，8 位有 4 位漏掉深蹲的第 2 組就結束了；加的動作自己帶 2 組，只想做一組的也多做了一組 */
  r = await ev(async () => { await __t.go('#/'); S.logs.delete(__id); await DB.del('logs', __id); await __go(); await __set(); await __list();
    const flat = e => e.innerText.replace(/\s+/g, ' ').trim(), lines = () => [...__t.modal().querySelectorAll('.fin-row')].map(x => flat(x).replace(/ ?(換到這個動作|現在在這裡)$/, '')), next = () => flat(document.querySelector('#main .big-btn')), links = () => [...document.querySelectorAll('#main .tr-links button')].map(flat);
    const o = { l0: lines() }; await __add('伏地挺身', '啞鈴深蹲'); o.pl = __log().items.map(i => i.planned.sets); await __set(); o.a = { st: __st(), next: next(), links: links() };
    __it().restEndsAt = Date.now() + 700; await __t.sleep(1600); o.wait = [__st().cur, __st().phase];
    await __t.click('再做一組'); await __t.frames(2); const b = __st(); o.b = [b.cur, b.phase, flat(document.querySelector('#main .tr-of') || document.querySelector('#main'))]; __it().setStartedAt -= 20000; await __big(); o.b2 = __st();
    await __big(); o.c = __st(); await __set(); o.d = { st: __st(), next: next() }; await __list(); o.l1 = lines(); __t.modal().querySelector('.modal-x').click(); await __t.sleep(200);
    await __big(); o.e = __st(); await __set(); o.f = { st: __st(), next: next(), links: links() }; await __big(); o.g = __st(); return o; });
  check('A15 "全部動作" says how many sets are left of an exercise that was begun; nothing like that on the others', eq(r.l0.map(x => /，還有 1 組$/.test(x)), [true, false, false]) && /做了 1 組/.test(r.l0[0]) && r.l1.length === 5 && /，還有 1 組$/.test(r.l1[0]) && r.l1.slice(1).every(x => !/還有/.test(x)), [r.l0, r.l1]);
  check('A16 an added exercise is one set; when it is done "再做一組" does another one, and the countdown does not move on by itself', eq(r.pl, [2, 1, 1, 2, 1]) && r.a.st.phase === 'wrap' && r.a.st.cur === '伏地挺身' && r.a.links.includes('再做一組') && eq(r.wait, ['伏地挺身', 'wrap'])
    && r.b[0] === '伏地挺身' && r.b[1] === 'set' && r.b2.phase === 'wrap' && r.b2.n[1] === 2, r);
  check('A17 after the added ones the next step is the exercise that was interrupted, with the set it is at; then the plan goes on and has no "再做一組"', /啞鈴深蹲$/.test(r.a.next) && r.c.cur === '啞鈴深蹲' && /測試深蹲 ?・第 2 組$/.test(r.d.next) && r.e.cur === '測試深蹲' && r.e.phase !== 'wrap'
    && eq(r.f.st.n, [2, 2, 1, 0, 0]) && r.f.st.phase === 'wrap' && /測試划船$/.test(r.f.next) && !r.f.links.includes('再做一組') && r.g.cur === '測試划船', r);

  // ---------- 2. 結束以後：紀錄和首頁 ----------
  r = await ev(async () => { await __t.go('#/'); S.logs.delete(__id); await DB.del('logs', __id); await __go(); await __set(); await __list(); await __add('伏地挺身', '啞鈴深蹲'); await __set(); await __shut(); homeSel.date = ymd(); refresh(); await __t.sleep(400); const db = await DB.get('logs', __id);
    return { items: db.items.map(x => [x.name, x.sets.length, x.planned && x.planned.sets]), cur: db.cursor, short: setsShort(db.items), rows: [...document.querySelectorAll('.hx-row')].map(x => x.innerText.replace(/\s+/g, ' ').trim()), tiles: document.querySelector('#main').innerText.replace(/\s+/g, ' ') }; });
  check('A6 ended early: an added exercise with no set is not kept; the one that was done counts for the sets it got (it is never "少做")', eq(r.items, [['測試深蹲', 1, 2], ['伏地挺身', 1, 1], ['測試划船', 0, 2], ['測試棒式', 0, 1]]) && r.short === 4 && r.cur < 4, r);
  check('A7 the day on the home page lists it below the plan\'s own exercises and counts it', r.rows.length === 4 && /^測試深蹲/.test(r.rows[0]) && /^測試划船.*沒有做/.test(r.rows[1]) && /^伏地挺身.*1 組/.test(r.rows[3]) && /4 個動作/.test(r.tiles) && /2 ?\/ ?6 組做完/.test(r.tiles), r);

  // ---------- 3. 改紀錄的時候補一個漏記的 ----------
  r = await ev(async () => { await __edit(); const a = __rows(); await __add('啞鈴肩推'); const b = __rows(), t = ([...document.querySelectorAll('.toast')].find(x => x.querySelector('button')) || { innerText: '' }).innerText, db = await DB.get('logs', __id), x = db.items.at(-1), box = [...document.querySelectorAll('.rdetail .log-item')].at(-1).getBoundingClientRect(), row = document.querySelector('.toast button'); const u = row && row.textContent;
    return { a, b, t, u, x: [x.extra, x.done, x.phase, x.sets.length, x.sets[0].reps > 0], see: box.top >= 0 && box.bottom <= innerHeight, over: document.documentElement.scrollWidth - innerWidth }; });
  check('A8 changing a record: "＋ 加入動作" puts a forgotten exercise at the end with its usual sets, in view, saved at once, and says so with "復原"', r.b.length === r.a.length + 1 && r.b.at(-1)[1] >= 1 && /^啞鈴肩推/.test(r.b.at(-1)[0]) && /^已加入「啞鈴肩推/.test(r.t) && r.u === '復原' && eq(r.x.slice(0, 3), [true, true, 'wrap']) && r.x[3] === r.b.at(-1)[1] && r.x[4] && r.see && r.over <= 0, r);
  r = await ev(async () => { document.querySelector('.toast button').click(); await __t.sleep(250); const a = __rows().length, n = (await DB.get('logs', __id)).items.length; await __add('啞鈴肩推'); const x = [...document.querySelectorAll('.rdetail .log-item')].at(-1); for (let b; (b = x.querySelector('button[aria-label^="刪除第"]'));) { b.click(); await __t.frames(2); }
    const left = (await DB.get('logs', __id)).items.length; await __t.click('改好了'); await __t.sleep(300); return { a, n, left, end: (await DB.get('logs', __id)).items.map(x => x.name), live: S.logs.get(__id).items.length }; });
  check('A9 "復原" takes it away again; one whose sets were all deleted is not left behind as an empty line', r.a === 4 && r.n === 4 && r.left === 5 && eq(r.end, ['測試深蹲', '伏地挺身', '測試划船', '測試棒式']) && r.live === 4, r);
  r = await ev(async () => { const l0 = S.logs.get(__id), row = l0.items.find(x => x.name === '測試划船'); row.sets.push({ ...l0.items[0].sets[0], reps: 8 }); row.done = true; await persist('logs', l0);   // 留一個有做的：全部刪光的話，整筆紀錄都會拿掉
    await __edit(); const old = new Set(document.querySelectorAll('.toast button')), at = n => [...document.querySelectorAll('.rdetail .log-item')].find(e => e.querySelector('.lc-nm').textContent === n), flat = n => at(n).innerText.replace(/\s+/g, ' ').trim(), o = { had: flat('伏地挺身') };
    for (const n of ['伏地挺身', '測試深蹲']) for (let b; (b = at(n).querySelector('button[aria-label^="刪除第"]'));) { b.click(); await __t.frames(2); }
    o.gone = [flat('伏地挺身'), flat('測試深蹲')]; const back = [...document.querySelectorAll('.toast button')].filter(b => !old.has(b)); await __t.click('收起修改'); await __t.sleep(400); const now = async () => (await DB.get('logs', __id)).items.map(x => x.name + x.sets.length);
    o.a = await now(); back.forEach(b => b.click()); await __t.sleep(400); o.b = await now(); o.live = S.logs.get(__id).items.length; return o; });
  check('A18 an exercise added on the day shows no "計畫"; with every set deleted it says "這個動作拿掉了" (one from the plan says "沒有做"), "收起修改" takes it out as well, and "復原" after that still puts it back', !/計畫/.test(r.had) && r.gone[0] === '伏地挺身 這個動作拿掉了' && /^測試深蹲 計畫.*沒有做$/.test(r.gone[1])
    && eq(r.a, ['測試深蹲0', '測試划船1', '測試棒式0']) && eq(r.b, ['測試深蹲1', '伏地挺身1', '測試划船1', '測試棒式0']) && r.live === 4, r);
  r = await ev(async () => { const o = {}, wipe = async names => { for (const n of names) for (let b; (b = [...document.querySelectorAll('.rdetail .log-item')].find(e => e.querySelector('.lc-nm').textContent === n).querySelector('button[aria-label^="刪除第"]'));) { b.click(); await __t.frames(2); } };
    const keep = JSON.parse(JSON.stringify(S.logs.get(__id))), now = async () => { const l = await DB.get('logs', __id); return l && l.items.map(x => x.name + x.sets.length); };
    Object.assign(statsState, { detail: false, step: null }); await __t.go('#/stats'); await __t.until(() => __t.find('修改今天的紀錄'), 3000); await __t.click('修改今天的紀錄'); await __t.until(() => document.querySelector('.rdetail .log-item'), 3000);
    await wipe(['伏地挺身']); o.mid = (await now()).length; history.back(); await __t.until(() => !document.querySelector('.rdetail'), 3000); o.page = location.hash; await __t.sleep(900); o.back = await now(); o.shown = document.querySelector('#main').innerText.includes('伏地挺身');
    await __edit(); await wipe(['測試深蹲', '測試划船']); await __t.go('#/'); await __t.sleep(900); o.all = await now(); o.live = S.logs.has(__id);
    S.logs.set(keep.id, keep); await persist('logs', keep); return o; });
  check('A19 leaving with the Back button or to another page tidies up the same way: the emptied exercise is gone, and a record with nothing left in it is gone too', r.mid === 4 && r.page === '#/stats' && eq(r.back, ['測試深蹲1', '測試划船1', '測試棒式0']) && !r.shown && r.all === undefined && !r.live, r);
  r = await ev(async () => { await __t.go('#/'); S.logs.delete(__id); await DB.del('logs', __id); startFree(); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2); __id = [...S.logs.values()].filter(l => l.status === 'active').pop().id;
    await __set(); const add = [...document.querySelectorAll('#main button')].map(b => b.textContent.trim()); __it().exerciseId = 'ax_0'; __it().name = '測試深蹲'; __it().unnamed = 0; const live = LogCard(__log(), { only: true }); await __shut(); await __edit(); await __add('伏地挺身'); return { add, live: [...live.querySelectorAll('button')].some(b => b.textContent.trim() === '＋ 加入動作'), rows: __rows(), pl: (await DB.get('logs', __id)).items.map(x => x.planned) }; });
  check('A10 a record without a plan (直接開始): the added one has no "計畫" either; a training that is still going on has no such button in its record', eq(r.rows.map(x => x[0]), ['測試深蹲', '伏地挺身']) && r.rows.every(x => !/計畫/.test(x[2])) && eq(r.pl, [null, null]) && !r.live, r);
  r = await ev(async () => { const x = document.querySelectorAll('.rdetail .log-item')[0]; for (let b; (b = x.querySelector('button[aria-label^="刪除第"]'));) { b.click(); await __t.frames(2); } await __t.click('改好了'); await __t.sleep(300); const a = (await DB.get('logs', __id)).items.map(x => x.name);
    await __edit(); for (let b; (b = document.querySelector('.rdetail button[aria-label^="刪除第"]'));) { b.click(); await __t.frames(2); } const note = [...document.querySelectorAll('.rdetail textarea')].at(-1); note.value = '膝蓋有點痠'; note.dispatchEvent(new Event('change')); await __t.click('改好了'); await __t.sleep(300); const l = await DB.get('logs', __id); const o = { a, b: l && l.items.length, note: l && l.note }; await __edit(); await __add('伏地挺身'); return o; });
  check('A11 without a plan, an exercise whose sets were all deleted is taken out of the record; the last one stays when there is still a note', eq(r, { a: ['伏地挺身'], b: 1, note: '膝蓋有點痠' }), r);
  r = await ev(async () => { await __add('啞鈴深蹲'); const id = __id; S.logs.delete(id); await DB.del('logs', id); document.querySelector('.toast button').click(); await __t.sleep(300); return [S.logs.has(id), !!(await DB.get('logs', id))]; });
  check('A12 "復原" after the record itself was deleted does not bring the record back', eq(r, [false, false]), r);

  // ---------- 4. 小手機 ----------
  for (const [w, h] of [[360, 640], [390, 664], [820, 1106]]) {
    await p.size(w, h);
    r = await ev(async () => { await __go(); await __set(); await __list(); const m = __t.modal(), b = __t.find('＋ 加入動作', m).getBoundingClientRect(), c = m.getBoundingClientRect(), o = { h: Math.round(b.height), in: b.left >= c.left && b.right <= c.right, over: m.scrollWidth - m.clientWidth }; m.querySelector('.modal-x').click(); await __t.sleep(200); const id = __id; await __t.go('#/'); S.logs.delete(id); await DB.del('logs', id); return o; });
    check(`A13 ${w}: the button in the list is big enough to press and inside the window`, r.h >= 44 && r.in && r.over <= 0, r);
  }
  check('A14 no errors on the page', !p.errs.length, p.errs);
  await p.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

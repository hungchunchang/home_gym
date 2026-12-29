// 改紀錄、做的時候填公斤、找動作的順序。新手測試第二十七輪：改前天記錯的動作，8 位有 6 位先按動作的名稱，跑到說明頁去，2 位放棄；手機上一組要三行，大家都在往下找；
// 做啞鈴彎舉的 6 位都在做之前找地方填公斤，那一格按不到；2 位把次數打進寫著 0 的公斤那一格；打「啞鈴彎舉」，動作庫明明有，2 位多建了一個。
//   node test/web/log_edit.js      SITE_DIR（沒給就自己準備一份）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js'); const { FREE } = require('./lib/free.js');
const { SITE_DIR } = prepare(); const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const J = JSON.stringify;

(async () => {
  const p = await open(FILE, 'log_edit', { media: true, plans: 0 }); const { ev } = p;
  await p.size(390, 664); await ev(FREE);
  await ev(async () => {
    const q = s => document.querySelector(s), all = (s, e = document) => [...e.querySelectorAll(s)];
    window.__put = async (i, v) => { i.value = String(v); i.dispatchEvent(new Event('change')); await __t.frames(2); };
    /* 前天的一筆：徒手深蹲三組、啞鈴彎舉三組 7.5 公斤、棒式兩組（要寫分秒）、名字很長的一個 */
    window.__day2 = ymd(addDays(new Date(), -2));
    window.__plan = async (items, exs) => commitPlanImport(validatePlan({ schema: 'workout-plan/v1', title: 'P' + Math.random(), notes: '', exercises: exs.map(([id, name]) => ({ id, name, bodyParts: ['腿'], cues: [] })), weekOf: ymd(mondayOf(new Date())), sessions: [{ title: '全身', day: dayKeyOf(ymd()), items }] }));
    const pl = await __plan([{ exerciseId: 'le_0', sets: 3, reps: 10, restSec: 60 }, { exerciseId: 'le_1', sets: 3, reps: 10, restSec: 60, weightKg: 7.5 }, { exerciseId: 'le_2', sets: 2, durationSec: 75, restSec: 60 }, { exerciseId: 'le_3', sets: 1, reps: 15, perSide: true, restSec: 60 }],
      [['le_0', '測試深蹲'], ['le_1', '測試彎舉'], ['le_2', '測試棒式'], ['le_3', '坐姿交替抬腳跟和腳尖，手扶著前面的椅子']]);
    await addPastLog(pl, pl.sessions[0], __day2); window.__old = [...S.logs.values()].find(l => l.date === __day2);
    window.__show = async (pick, detail = false) => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', ty: null, sub: null, week: null, month: null, year: null, ym: null, exId: null, detail, list: false, jump: false, pick, day: __day2, who: null }); if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh(); await __t.until(() => q('.rdone-it'), 4000); await __t.sleep(300); };
    /* 每一組：那一行多高、每一格在第幾排、有沒有加減的圓鈕、有沒有字被切掉 */
    window.__rows = box => all('.log-item', box).map(x => all('.set-row', x).map(r => { const t = r.getBoundingClientRect(), ys = [...r.children].map(c => { const b = c.getBoundingClientRect(); return Math.round((b.top + b.height / 2 - t.top) / 10); }); return { h: Math.round(t.height), lines: new Set(ys).size, v: all('input', r).map(i => i.value || i.placeholder), pm: all('.st-btn', r).length, del: r.querySelector('.btn').getAttribute('aria-label'), cut: [r, ...all('*', r)].some(e => e.scrollWidth > e.clientWidth + 1 && e.clientWidth) || t.right > innerWidth }; }));
  });

  // ---------- 1. 改紀錄的那一格 ----------
  for (const [w, h] of [[390, 664], [360, 640], [1280, 800]]) {
    await p.size(w, h);
    const r = await ev(async () => { await __show(0, true); await __t.until(() => document.querySelector('.rdetail .log-item'), 3000); await __t.sleep(200); return { rows: __rows(document.querySelector('.rdetail')), over: document.documentElement.scrollWidth - innerWidth, names: [...document.querySelectorAll('.rdetail .log-item')].map(x => [x.querySelector('.lc-nm').tagName, x.querySelectorAll('a').length]) }; });
    const reps = [r.rows[0], r.rows[1], r.rows[3]].flat();
    check(`E1 ${w}: every set is one line (第幾組, 下, 公斤, delete) with boxes to type in and no round +/- buttons; no weight is "—", not 0; nothing is cut off`,
      reps.length === 7 && reps.every(x => x.lines === 1 && x.h < 72) && r.rows.flat().every(x => !x.pm && !x.cut && /^刪除第 \d 組$/.test(x.del)) && J(r.rows[0].map(x => x.v)) === J([['10', '—'], ['10', '—'], ['10', '—']]) && J(r.rows[1][0].v) === J(['10', '7.5']) && J(r.rows[2][0].v) === J(['1', '15', '—']) && r.over <= 0 && r.names.every(n => J(n) === J(['BUTTON', 0])), r);
  }
  await p.size(390, 664);
  let r = await ev(async () => { await __show(2); await __t.click('修改這一天的紀錄'); await __t.until(() => document.querySelector('.rdetail .log-item'), 3000); await __t.sleep(700); const xs = [...document.querySelectorAll('.rdetail .log-item')], t = xs.map(x => Math.round(x.getBoundingClientRect().top)), e = xs[2].querySelector('.lc-nm').getBoundingClientRect(); return { t, vh: innerHeight, name: xs[2].querySelector('.lc-nm').textContent, clear: !!document.elementFromPoint(e.left + 5, e.top + 5).closest('.log-item') }; });
  check('E2 "修改這一天的紀錄" while looking at the third exercise scrolls the form to that exercise, its name in view', r.name === '測試棒式' && r.t[2] >= 0 && r.t[2] < r.vh / 3 && r.clear, r);
  r = await ev(async () => { const x = document.querySelectorAll('.rdetail .log-item')[1], i = n => x.querySelector(`input[aria-label="${n}"]`), sv = () => x.querySelector('.saved-mark').textContent; const a = sv(); await __put(i('第 2 組下數'), 8); await __put(i('第 3 組重量'), 5); await __put(i('第 1 組重量'), ''); await __t.sleep(200);
    const db = await DB.get('logs', __old.id), s = db.items[1].sets.map(s => [s.reps, s.weightKg]); x.querySelector('button[aria-label="刪除第 1 組"]').click(); await __t.frames(3); return { a, b: sv(), s, blank: i('第 1 組重量').value, left: __old.items[1].sets.map(s => [s.reps, s.weightKg]), rows: x.querySelectorAll('.set-row').length }; });
  check('E3 typed numbers are saved at once (已儲存); an emptied weight is no weight; the red bin removes that one set', r.b === '已儲存' && J(r.s) === J([[10, 0], [8, 7.5], [10, 5]]) && J(r.left) === J([[8, 7.5], [10, 5]]) && r.rows === 2, r);
  r = await ev(async () => { const nEx = S.exercises.size, hash = location.hash; document.querySelectorAll('.rdetail .log-item')[0].querySelector('.lc-nm').click(); await __t.until(() => __t.modal(), 3000); await __t.sleep(200); const m = __t.modal(), o = { hash: location.hash === hash, t: m.querySelector('h2').textContent, now: m.querySelector('.pick-it').textContent }; await __pick('測試彎舉'); await __t.sleep(300);
    return { ...o, it: __old.items.map(x => x.name), ex: S.exercises.get('le_0').name, n: S.exercises.size - nEx, toast: __t.lastToast(), form: document.querySelectorAll('.rdetail .log-item').length, y: document.querySelectorAll('.rdetail .log-item')[0].querySelector('.lc-nm').textContent }; });
  check('E4 pressing the name of the exercise stays on the page and opens the list (the current one first); choosing another changes this record only', r.hash && /現在是這個/.test(r.now) && r.it[0] === '測試彎舉' && r.ex === '測試深蹲' && r.n === 0 && r.form === 4 && r.y === '測試彎舉', r);

  // ---------- 2. 打的名字，清單上就有 ----------
  r = await ev(async () => { document.querySelectorAll('.rdetail .log-item')[0].querySelector('.lc-nm').click(); await __t.until(() => __t.modal(), 3000); const m = __t.modal(), i = m.querySelector('input[type=search]'), top = async t => { i.value = t; i.dispatchEvent(new Event('input')); await __t.frames(2); return [...m.querySelectorAll('.pick-it')].slice(0, 3).map(b => [b.querySelector('b').textContent, b.classList.contains('pick-new')]); };
    const lib = await top('啞鈴彎舉'), mine = await top('測試棒式'), none = await top('奶奶的抬腿操'), part = await top('彎舉'); await top('啞鈴彎舉'); const nEx = S.exercises.size; i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await __t.until(() => !__t.modal(), 3000); await __t.sleep(200); const ex = S.exercises.get(__old.items[0].exerciseId);
    return { lib, mine, none, part, name: __old.items[0].name, cat: !!ex && ex.id !== 'le_0' && ex.id !== 'le_1' && S.exercises.size - nEx <= 1 && !/^custom-/.test(ex.id), id: ex.id }; });
  check('E5 the typed name is in the library (also as another name for it): that one comes first and "用這個名稱" right after it; Enter takes the first one', /啞鈴彎舉/.test(r.lib[0][0]) && !r.lib[0][1] && r.lib[1][0] === '啞鈴彎舉' && r.lib[1][1] && r.name === r.lib[0][0].replace(/（啞鈴彎舉）$/, '') && r.cat, r);
  check('E6 a name that is not on the list, or only part of a name: "用這個名稱" stays first; the exact name of one of my own exercises is just that one', r.none[0][1] && r.none[0][0] === '奶奶的抬腿操' && r.part[0][1] && r.mine[0][0] === '測試棒式' && !r.mine[0][1] && !r.mine.some(x => x[1]), r);

  // ---------- 2b. 看紀錄的時候名稱旁邊的鉛筆；手機上改紀錄時下面不再放同一個動作 ----------
  r = await ev(async () => { await __show(2); await __t.until(() => document.querySelector('.rpanel .rn-i'), 3000); const h = document.querySelector('.rpanel h2'), b = h.querySelector('.rn-i'), o = { link: h.querySelector('a').getAttribute('href'), say: b.getAttribute('aria-label'), box: [b.offsetWidth, b.offsetHeight], n: S.exercises.size };
    b.click(); await __t.until(() => __t.modal(), 3000); await __t.sleep(150); const m = __t.modal(), i = m.querySelector('input[type=search]'); i.value = '測試深蹲'; i.dispatchEvent(new Event('input')); await __t.frames(2); m.querySelector('.pick-it').click(); await __t.until(() => !__t.modal(), 3000); await __t.sleep(200);
    const db = await DB.get('logs', __old.id), x = { ...o, hash: location.hash, db: db.items.map(x => x.name), h: document.querySelector('.rpanel h2 a').textContent, sets: db.items[2].sets.length, ex: S.exercises.get('le_2').name, n: S.exercises.size - o.n }; return x; });
  check('E7 looking at a day: the pencil beside the name changes that one entry without leaving the page (the name itself still opens the exercise); its sets stay, the library is not touched', r.link === '#/exercise/le_2' && r.say === '把「測試棒式」換成別的動作' && r.box.every(n => n >= 36) && r.hash === '#/stats' && J(r.db) === J([r.db[0], '測試彎舉', '測試深蹲', '坐姿交替抬腳跟和腳尖，手扶著前面的椅子']) && r.h === '測試深蹲' && r.sets === 2 && r.ex === '測試棒式' && r.n === 0, r);
  const ed = async (w, h) => { await p.size(w, h); return ev(async () => { const pan = () => !!document.querySelector('.rpanel').offsetParent, tops = () => [...document.querySelectorAll('.rdetail .log-item')].map(x => Math.round(x.getBoundingClientRect().top)), balls = () => [...document.querySelectorAll('.rdone-it')];
    await __show(0); await __t.sleep(200); const o = { a: pan() }; await __t.click('修改這一天的紀錄'); await __t.until(() => document.querySelector('.rdetail .log-item'), 3000); await __t.sleep(900); o.b = pan(); o.names = [...document.querySelectorAll('#main a[href^="#/exercise/"]')].filter(x => x.offsetParent).length;
    balls()[3].click(); await __t.sleep(1100); o.t = tops()[3]; o.vh = innerHeight; o.sel = balls().findIndex(x => x.getAttribute('aria-pressed') === 'true'); o.c = pan(); o.form = tops().length;
    await __t.click('收起修改'); await __t.sleep(300); o.d = pan(); o.left = document.querySelectorAll('.rdetail').length; o.h = document.querySelector('.rpanel h2').textContent; return o; }); };
  r = await ed(390, 664);
  check('E8 390: while the form is open the read-only copy below it is put away (no second name that leads off the page); pressing another exercise scrolls the form to it; closing the form brings the copy back', r.a && !r.b && r.names === 0 && !r.c && r.t >= 0 && r.t < r.vh * .75 && r.sel === 3 && r.form === 4 && r.d && r.left === 0 && /^坐姿交替抬腳跟/.test(r.h), r);
  r = await ed(1280, 800);
  check('E9 1280: the two are side by side, both stay', r.a && r.b && r.c && r.d && r.form === 4 && r.sel === 3, r);

  // ---------- 2c. 首頁：會錄影的前面一台攝影機，自己填的前面一支筆 ----------
  const homeB = () => ev(async () => { location.hash = '#/'; await __t.sleep(200); refresh(); await __t.frames(3); const CAM = ICONS.camera, PEN = ICONS.edit;
    return [...document.querySelectorAll('.home-head .btn')].map(b => { const g = document.createRange(), t = [...b.childNodes].find(n => n.nodeType === 3); g.selectNodeContents(t); const d = (b.querySelector('svg path') || { getAttribute: () => '' }).getAttribute('d'); return [t.textContent, d === CAM ? 'cam' : d === PEN ? 'pen' : d ? '?' : '', new Set([...g.getClientRects()].map(x => Math.round(x.top / 8))).size, b.scrollWidth > b.clientWidth + 1]; }); });
  await p.size(360, 640); await ev(async () => { const pl = [...S.plans.values()][0]; homeSel.date = ymd(); S.schedule.set(ymd(), { planId: pl.id, sessionId: pl.sessions[0].id }); }); r = { on: await homeB() };
  await ev(async () => { S.settings.camRec = false; saveSettings(); }); r.off = await homeB(); await ev(async () => { delete S.settings.camRec; saveSettings(); S.schedule.delete(ymd()); });
  check('H1 360: 開始訓練 and 直接開始 show a camera, 新增紀錄 a pen, each on one line; with recording turned off there is no camera', J(r.on.map(x => x.slice(0, 2))) === J([['開始訓練', 'cam'], ['直接開始', 'cam'], ['新增紀錄', 'pen']]) && r.on.every(x => x[2] === 1 && !x[3]) && J(r.off.map(x => x[1])) === J(['', '', 'pen']), r);

  // ---------- 3. 做之前、做的時候就能填公斤 ----------
  r = await ev(async () => { const q = s => document.querySelector(s); __clip = null; __hold(); __go(); startFree(); await __t.until(() => __it() && __it().phase === 'set' && q('#main .sw-rec.live'), 8000); const t0 = __it().setStartedAt, b = q('#main .tr-kg'), o = { tag: b.tagName, txt: b.textContent, say: b.getAttribute('aria-label') };
    b.click(); await __t.until(() => __t.modal(), 3000); await __t.sleep(150); const m = __t.modal(), i = m.querySelector('.st-in'); o.t = m.querySelector('h2').textContent; o.v = [i.value, i.placeholder]; await __put(i, 5); m.querySelector('.st-btn:last-of-type').click(); await __t.frames(2); await __t.click('好了', m); await __t.until(() => !__t.modal(), 3000);
    return { ...o, after: q('#main .tr-kg').textContent, same: q('#main .tr-kg') === b, live: !!q('#main .sw-rec.live'), run: __it().setStartedAt === t0, phase: __it().phase, tall: document.documentElement.scrollHeight - innerHeight }; });
  check('K1 while doing the first set the weight is a button: it opens "這一組的重量", the number appears on the page, the set keeps running and recording, no scrolling on a small phone', r.tag === 'BUTTON' && r.txt === '重量—公斤' && r.say === '改這一組的重量' && r.t === '這一組的重量' && J(r.v) === J(['', '—']) && r.after === '重量5.5公斤' && r.same && r.live && r.run && r.phase === 'set' && r.tall === 0, r);
  r = await ev(async () => { const q = s => document.querySelector(s), kg = () => { const i = q('#main .rest-card input[aria-label$="重量"]'); return i.value || i.placeholder; }; await __t.sleep(700); q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.sleep(200); const a = { rest: kg(), set: __it().sets[0].weightKg, kg: 'kg' in __it() };
    q('#main .fr-two > .big-btn').click(); await __t.until(() => __it().phase === 'set' && q('#main .tr-kg'), 5000); a.second = q('#main .tr-kg').textContent; await __t.until(() => q('#main .sw-rec.live'), 8000); q('#main .tr-kg').click(); await __t.until(() => __t.modal(), 3000); await __put(__t.modal().querySelector('.st-in'), 7); await __t.click('好了', __t.modal()); await __t.sleep(500); q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.sleep(200);
    const s2 = __it().sets.map(s => s.weightKg); await __put(q('#main .rest-card input[aria-label$="重量"]'), 6); await __t.click('回到上一步'); await __t.until(() => __it().phase === 'set', 3000); await __t.sleep(300); const back = q('#main .tr-kg').textContent; q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); return { ...a, s2, back, s3: __it().sets.map(s => s.weightKg) }; });
  check('K2 that weight is on the set (rest screen too) and the next set starts from it; changing it during the second set leaves the first alone; "回到上一步" keeps the corrected weight', r.rest === '5.5' && r.set === 5.5 && !r.kg && r.second === '重量5.5公斤' && J(r.s2) === J([5.5, 7]) && r.back === '重量6公斤' && J(r.s3) === J([5.5, 6]), r);
  r = await ev(async () => { const q = s => document.querySelector(s); await __end(); await __t.sleep(200); const m = __t.modal(); if (m) { m.querySelector('.modal-x').click(); await __t.sleep(300); } const l = __log(); location.hash = '#/'; await __t.sleep(200); await __t.until(() => l.status === 'done', 3000);
    const pl = await __plan([{ exerciseId: 'le_1', sets: 3, reps: 10, restSec: 60, weightKg: 7.5 }, { exerciseId: 'le_0', sets: 1, reps: 10, restSec: 60 }], [['le_1', '測試彎舉'], ['le_0', '測試深蹲']]); startSession(pl, pl.sessions[0]); await __t.until(() => q('#main .tr-panel .big-btn'), 4000); await __t.sleep(700);
    const ready = q('#main .tr-kg').textContent, rn = q('#main .tr-panel .big-btn').textContent; q('#main .tr-kg').click(); await __t.until(() => __t.modal(), 3000); await __put(__t.modal().querySelector('.st-in'), 9); await __t.click('好了', __t.modal()); await __t.sleep(700); q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'set', 8000); await __t.sleep(700); const doing = q('#main .tr-kg').textContent; q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000);
    return { ready, rn, doing, set: __it().sets[0].weightKg, plan: __it().planned.weightKg, left: l.items.some(x => 'kg' in x), pl: pl.sessions[0].items[0].weightKg }; });
  check('K3 a planned exercise with a weight: the same button before starting; it changes what was done, not the plan', r.ready === '重量7.5公斤' && r.doing === '重量9公斤' && r.set === 9 && r.plan === 7.5 && r.pl === 7.5 && !r.left, r);

  check('Z no errors on the page', !p.errs.length, p.errs.slice(0, 3));
  await p.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

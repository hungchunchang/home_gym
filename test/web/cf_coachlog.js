// 教練幫學生記訓練（D48）：接本機的後端（server/dev.mjs，暫存的資料庫），帳號和資料都是假的；瀏覽器是靜音的。
// 王教練看還沒有紀錄的學生阿寶：「幫阿寶記訓練」，用自己的課表記一筆（拿掉一個動作、改組數），一起記給小美；
// 阿寶、小美同步之後自己的紀錄裡就有，標「王教練記的」，動作庫多了沒有的動作；教練「改我記的」改數字、刪掉，學生那邊跟著變。
// 學生今天練過，教練「社群」的教室那一段就有「今天練過的學生」，點名字看他的紀錄（首頁不放）。
// 最後：教練自己首頁的「新增紀錄」和「排到日期」先選是誰的（我自己、每一位學生），按鈕寫著記給誰；沒有教學生的人沒有這一排。
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_coachlog');
const PORT = +(process.env.CF_PORT || 9681), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const HELP = () => {
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };   // 正在跑的那一次可能已經拿過了：等它做完再真的跑一次（lib/env.js 同一個）
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('login ' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };
  window.__toasts = window.__toasts || []; const t0 = window.toast; window.toast = (msg, ...a) => { window.__toasts.push(String(msg)); return t0(msg, ...a); };
  window.__day = async (who, date) => {
    Object.assign(statsState, { who, tab: 'today', unit: 'ex', last: 'today', sub: date, day: date, pick: 0, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false });
    if (location.hash !== '#/stats') await __t.go('#/stats'); else refresh();
    await __t.frames(3); await __t.quiet();
  };
  window.__head = () => { const b = document.querySelector('#main .rbig'); const row = document.querySelector('#main .cl-row'); const bs = row ? [...row.querySelectorAll('button')] : []; const rc = x => x.getBoundingClientRect();
    return { title: b ? b.querySelector('h1').textContent : null, badges: b ? [...b.querySelectorAll('.badge')].map(x => x.textContent) : [], btns: bs.map(x => x.textContent),
      eqW: bs.length < 2 || (Math.abs(rc(bs[0]).width - rc(bs[1]).width) < 1 && Math.abs(rc(bs[0]).top - rc(bs[1]).top) < 1), rects: bs.map(x => { const r = rc(x); return [Math.round(r.left), Math.round(r.top), Math.round(r.width)]; }) }; };
};
(async () => {
  const be = await backend(PORT);
  const srv = [await front(SITE, be.url), await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'clC', { plans: 0, w: 1280, h: 900 });   // 王教練
  const S = await open(srv[1].url + '/', 'clS', { plans: 0, w: 1280, h: 900 });   // 阿寶（還沒有紀錄）
  const M = await open(srv[2].url + '/', 'clM', { plans: 0, w: 390, h: 844 });    // 小美（手機）
  for (const p of [C, S, M]) { await p.ev(HELP); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練'));
  await S.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  await M.ev(() => __signIn('m1', 'mei@example.com', '小美'));
  const uidS = await S.ev(() => cloud.user.uid), uidM = await M.ev(() => cloud.user.uid);
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '王教練', open: false, invited: ['bao@example.com', 'mei@example.com'], members: [] }); });
  for (const [p, e] of [[S, 'bao@example.com'], [M, 'mei@example.com']]) await p.ev(async e => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove(e) }); }, e);
  // 教練的課表（三個動作，一個是秒數）；小美自己已經有「椅子深蹲」（另一個 id）
  await C.ev(async () => {
    const at = nowISO(), mk = (id, name, parts) => ({ id, name, bodyParts: parts, description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at });
    for (const e of [mk('cl-squat', '椅子深蹲', ['大腿前側']), mk('cl-plank', '扶牆棒式', ['腹部']), mk('cl-row', '彈力帶划船', ['上背'])]) { S.exercises.set(e.id, e); await persist('exercises', e); }
    const it = (exerciseId, o) => ({ exerciseId, sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '', ...o });
    const plan = { id: 'cl-plan', title: '老人家週六課', weekOf: ymd(mondayOf(new Date())), importedAt: at, sessions: [{ id: 'cl-s1', title: '陪練', day: null, items: [it('cl-squat'), it('cl-plank', { sets: 2, reps: null, durationSec: 30 }), it('cl-row', { sets: 2, reps: 12, weightKg: 5 })] }] };
    S.plans.set(plan.id, plan); await persist('plans', plan); await __sync();
  });
  await M.ev(async () => { const e = { id: 'mei-sq', name: '椅子深蹲', bodyParts: ['大腿前側'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: nowISO() }; S.exercises.set(e.id, e); await persist('exercises', e); await __sync(); });
  for (const p of [C, S, M]) await p.ev(async () => { await cloudPeople(); await __settle(); });
  const DAY = await C.ev(() => ymd(addDays(new Date(), -1)));

  // ---------- 1 阿寶還沒有紀錄：空的那一頁有「幫阿寶記訓練」 ----------
  let r = await C.ev(async u => { await openPerson(u); await __day(u, null); const e = document.querySelector('#main .card.empty'); return { who: statsState.who, h2: e && e.querySelector('h2').textContent, btns: e ? [...e.querySelectorAll('button, a.btn')].map(b => b.textContent) : [] }; }, uidS);
  check('CL1 the coach opens a student with no records: the empty page has one button, 幫阿寶記訓練', r.who === uidS && r.h2 === '還沒有訓練紀錄' && r.btns.join('|') === '幫阿寶記訓練', r);

  // ---------- 2 記的視窗 ----------
  r = await C.ev(async d => {
    await __t.click('幫阿寶記訓練'); await __t.until(() => __t.modal() && __t.modal().querySelector('.cl-it')); await __t.frames(2);
    const m = __t.modal(), its = [...m.querySelectorAll('.cl-it')], who = [...m.querySelectorAll('.cl-who label')].map(l => l.textContent + (l.querySelector('input').checked ? '*' : ''));
    const out = { title: m.querySelector('h2').textContent, labels: [...m.querySelectorAll('.field > label, .label')].map(x => x.textContent), who, names: its.map(x => x.querySelector('.cl-nm span').textContent),
      nums: its.map(x => [...x.querySelectorAll('.cl-n')].map(n => n.querySelector('input').value + n.querySelector('span').textContent).join(' ')), foot: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent),
      sel: m.querySelector('select').selectedOptions[0].textContent };
    const rc = [...m.querySelectorAll('.modal-foot button')].map(b => b.getBoundingClientRect()); out.eqW = Math.abs(rc[0].width - rc[1].width) < 1;
    const date = m.querySelector('input[type=date]'); date.value = d; date.dispatchEvent(new Event('change'));
    its[1].querySelector('.cl-nm input').click(); const sets = its[0].querySelector('.cl-n input'); sets.value = '2';
    [...m.querySelectorAll('.cl-who label')].find(l => l.textContent === '小美').querySelector('input').click();
    m.querySelector('textarea').value = '膝蓋有點緊，慢慢做';
    await __t.click('記下 2 個動作', m); await __t.until(() => !__t.modal(), 15000); await __t.quiet();
    out.toast = __toasts[__toasts.length - 1]; out.head = __head(); return out; }, DAY);
  check('CL2 the dialog: date, the coach\'s plan, who (阿寶 ticked, 小美 not), each exercise with sets / reps or seconds / kg from the plan, a note; 取消 | 記下 3 個動作 (how many are ticked) the same width',
    r.title === '幫阿寶記訓練' && r.sel === '老人家週六課' && r.who.join('|') === '阿寶*|小美' && r.names.join('|') === '椅子深蹲|扶牆棒式|彈力帶划船' && r.nums.join('|') === '3組 10下 公斤|2組 30秒 公斤|2組 12下 5公斤' && r.foot.join('|') === '取消|記下 3 個動作' && r.eqW
    && ['哪一天', '課表', '記給誰', '做了什麼', '備註'].every(l => r.labels.includes(l)), r);
  check('CL3 saved for both: the toast names them and the coach now sees the day with 王教練記的 and 再派一次 (D55) | 幫阿寶記訓練, then 改我記的 | 做成阿寶的當日影片 (D52), all the same width',
    r.toast === '已記給 阿寶、小美' && /^(昨天|前天|這一天)有運動$/.test(r.head.title) && r.head.badges.join('|') === '王教練記的' && r.head.btns.join('|') === '再派一次|幫阿寶記訓練|改我記的|做成阿寶的當日影片' && r.head.eqW, r);

  // ---------- 3 學生那邊 ----------
  const mine = p => p.ev(async d => { await __sync(); const l = [...S.logs.values()].find(x => x.coach); await __day(null, d);
    return { log: l ? { date: l.date, note: l.note, coach: l.coach.name, items: l.items.map(i => `${i.name}:${i.sets.length}x${i.sets[0].reps}${i.sets[0].weightKg ? '@' + i.sets[0].weightKg : ''}`) } : null, n: S.logs.size,
      ex: [...S.exercises.values()].map(e => e.name + (e.coach ? '*' : '')).sort(), head: __head() }; }, DAY);
  r = await mine(S);
  check('CL4 阿寶 syncs: the record is in his own records (2 sets of squats, no plank, the rows at 5 kg, the note), marked 王教練記的; the two exercises were added to his library',
    r.log && r.n === 1 && r.log.date === DAY && r.log.note === '膝蓋有點緊，慢慢做' && r.log.items.join('|') === '椅子深蹲:2x10|彈力帶划船:2x12@5' && r.ex.join('|') === '彈力帶划船*|椅子深蹲*' && r.head.badges.join('|') === '王教練記的' && r.head.btns.length === 0, r);
  r = await mine(M);
  check('CL5 小美 (phone) gets it too, using her own 椅子深蹲 instead of adding a second one', r.log && r.n === 1 && r.ex.join('|') === '彈力帶划船*|椅子深蹲' && r.head.badges.join('|') === '王教練記的', r);

  // ---------- 4 教練改、刪 ----------
  r = await C.ev(async () => {
    await __t.click('改我記的'); await __t.until(() => __t.modal() && __t.modal().querySelector('.cl-it')); await __t.frames(2);
    const m = __t.modal(), out = { title: m.querySelector('h2').textContent, foot: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent), names: [...m.querySelectorAll('.cl-it .cl-nm span')].map(x => x.textContent), who: !!m.querySelector('.cl-who') };
    const reps = m.querySelectorAll('.cl-it')[0].querySelectorAll('.cl-n input')[1]; reps.value = '8';
    await __t.click('儲存', m); await __t.until(() => !__t.modal(), 15000); await __t.quiet(); out.toast = __toasts[__toasts.length - 1]; return out; });
  check('CL6 改我記的 opens that record (its two exercises, no one else to pick) with 刪除 | 取消 | 儲存; saving says 已更新', r.title === '改我記的' && r.names.join('|') === '椅子深蹲|彈力帶划船' && !r.who && r.foot.join('|') === '刪除|取消|儲存' && r.toast === '已更新', r);
  r = await mine(S);
  check('CL7 阿寶 sees the change', r.log && r.n === 1 && r.log.items.join('|') === '椅子深蹲:2x8|彈力帶划船:2x12@5', r);
  r = await C.ev(async () => {
    await __t.click('改我記的'); await __t.until(() => __t.modal() && __t.modal().querySelector('.cl-it'));
    await __t.click('刪除', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelector('h2').textContent === '刪掉這一筆紀錄？'); const msg = __t.modal().querySelector('.modal-msg').textContent;
    await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 15000); await __t.quiet(); return { msg, toast: __toasts[__toasts.length - 1], empty: !!document.querySelector('#main .card.empty') }; });
  check('CL8 the coach deletes it (asked first, naming 阿寶)', r.msg === '阿寶的這一筆紀錄會刪掉。' && r.toast === '已刪除' && r.empty, r);
  r = await mine(S);
  check('CL9 it is gone from 阿寶\'s records too; 小美\'s stays', !r.log && r.n === 0 && (await mine(M)).n === 1, r);

  // ---------- 4 教練的「社群」：今天練過的學生（首頁不放，使用者 12-29） ----------
  const strip = () => { const e = document.querySelector('#main .soc-rooms .soc-today'), c = document.querySelector('#main .soc-rooms .room-grid'); return e ? { l: e.querySelector('.rwho-l').textContent, who: [...e.querySelectorAll('.rwho-b')].map(b => b.textContent), above: !!c && e.getBoundingClientRect().bottom < c.getBoundingClientRect().top } : null; };
  r = await C.ev(async f => { statsState.who = null; await cloudPeople(); await __t.go('#/social'); await __t.quiet(); return { rooms: !!document.querySelector('#main .soc-rooms .room-grid'), row: new Function('return (' + f + ')()')() }; }, String(strip));
  check('CL10 nobody trained today: nothing extra on the coach\'s community page', r.rooms && r.row === null, r);
  await M.ev(async () => { const at = nowISO(), l = { id: 'mei-today', date: ymd(), planId: null, sessionId: null, sessionTitle: '直接開始', free: true, startedAt: at, endedAt: at, status: 'done', note: '',
    items: [{ exerciseId: 'mei-sq', name: '椅子深蹲', planned: { sets: 1, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' }, sets: [{ reps: 10, durationSec: null, weightKg: null, warm: false, at }], videoIds: [], note: '', done: true }] };
    S.logs.set(l.id, l); await persist('logs', l); await cloudSync(); await cloudProfile(); await __settle(); });
  r = await C.ev(async f => { cloud.peopleAt = 1; await __t.go('#/library'); await __t.go('#/social'); await __t.until(() => document.querySelector('#main .soc-today'), 15000); return new Function('return (' + f + ')()')(); }, String(strip));
  check('CL11 小美 trained today: the community page finds out by itself and lists her (not 阿寶) above the class cards', r && r.l === '今天練過的學生' && r.who.join('|') === '小美' && r.above, r);
  r = await C.ev(async () => { await __t.go('#/'); await __t.quiet(); return { day: !!document.querySelector('#main .btn-start, #main .empty'), txt: /今天練過/.test(document.querySelector('#main').textContent) }; });
  check('CL11b the coach\'s home page does not have this row', r.day && !r.txt, r);
  r = await C.ev(async () => { await __t.go('#/social'); document.querySelector('#main .soc-today .rwho-b').click(); await __t.until(() => location.hash === '#/stats' && document.querySelector('#main .rbig'), 15000); await __t.quiet(); return { who: statsState.who, h: __head().title }; });
  check('CL12 pressing her name opens her records of today (read again: the copy from before the workout is not used)', r.who === uidM && r.h === '今天做完了', r);
  r = await S.ev(async f => { await cloudPeople(); await __t.go('#/social'); await __t.quiet(); return { rooms: !!document.querySelector('#main .soc-rooms .room-grid'), row: new Function('return (' + f + ')()')() }; }, String(strip));
  check('CL13 a student does not get this row', r.rooms && r.row === null, r);

  // ---------- 5 教練自己的「新增紀錄」「排到日期」：先選是誰的（新手測試第三十七輪：8 位教練都記進自己的紀錄，還以為記給學生了） ----------
  await C.ev(() => {
    window.__who = () => [...__t.modal().querySelectorAll('.who-f .rwho-b')].map(b => b.textContent + (b.getAttribute('aria-checked') === 'true' ? '*' : ''));
    window.__foot = () => [...__t.modal().querySelectorAll('.modal-foot button')].map(b => b.textContent);
    window.__pick = async n => { [...__t.modal().querySelectorAll('.who-f .rwho-b')].find(b => b.textContent === n).click(); await __t.sleep(50); };
    window.__add = async () => { statsState.who = null; await __t.go('#/'); await __t.quiet(); await __t.click('新增紀錄'); await __t.until(() => __t.modal() && __t.modal().querySelector('.cl-list')); await __t.frames(2); return __t.modal(); };
    window.__plan = m => { const s = m.querySelector('select'); s.value = s.options[0].value; s.dispatchEvent(new Event('change')); };   // 那一天沒有排課表的，打開來是「不照課表」：自己選課表
    window.__date = (m, d) => { const i = m.querySelector('input[type=date]'); i.value = d; i.dispatchEvent(new Event('change', { bubbles: true })); };
  });
  r = await C.ev(async () => {
    const m = await __add(), had = m.querySelector('.cl-had'), o = { label: m.querySelector('.who-f label').textContent, who: __who(), empty: __foot()[1], had: had.hidden }; __plan(m); o.foot = __foot();
    await __pick('小美'); await __t.until(() => !had.hidden, 8000); Object.assign(o, { who2: __who(), foot2: __foot(), had2: had.textContent });
    const bs = [...m.querySelectorAll('.modal-foot button')].map(b => b.getBoundingClientRect()); o.eq = Math.abs(bs[0].width - bs[1].width) < 1;
    await __pick('我自己'); Object.assign(o, { foot3: __foot()[1], had3: had.hidden }); m.querySelector('.modal-x').click(); await __t.until(() => !__t.modal()); return o; });
  check('CL14 新增紀錄 on the coach\'s own page first asks whose record: 我自己 (chosen) or one of the students; the button says for whom, and what is already recorded that day is that person\'s',
    r.label === '誰的紀錄' && r.who.join('|') === '我自己*|小美|阿寶' && r.empty === '記給自己' && r.foot.join('|') === '取消|記給自己（3 個動作）' && r.had && r.who2.join('|') === '我自己|小美*|阿寶' && r.foot2[1] === '記給小美（3 個動作）' && r.had2 === '這一天已經記了：椅子深蹲 1 組' && r.eq && r.foot3 === '記給自己（3 個動作）' && r.had3, r);
  r = await C.ev(async d => {
    const n = S.logs.size, m = await __add(); __plan(m); await __pick('小美'); await __t.sleep(400); __date(m, d); await __t.click(__foot()[1], m); await __t.sleep(200); const o = { dup: __toasts[__toasts.length - 1], open: __t.modal() === m };
    const d2 = ymd(addDays(parseYmd(d), -1)); __date(m, d2); [...m.querySelectorAll('.cl-it')].slice(1).forEach(x => x.querySelector('.cl-nm input').click()); o.ok = __foot()[1]; await __t.click(o.ok, m); await __t.until(() => !__t.modal(), 15000); await __t.until(() => location.hash === '#/stats' && document.querySelector('#main .rdone-it'), 8000); await __t.quiet();
    Object.assign(o, { toast: __toasts[__toasts.length - 1], own: S.logs.size - n, who: statsState.who, day: statsState.day === d2, head: __head(), balls: [...document.querySelectorAll('#main .rdone-it')].map(b => b.innerText.replace(/\s+/g, ' ').trim()) });
    history.back(); await __t.until(() => location.hash === '#/' || !location.hash, 5000); o.back = location.hash; return o; }, DAY);
  check('CL15 recorded for 小美: refused when she already has that workout on that day; otherwise it goes into her records (none into the coach\'s own), says so, and opens her page on that day; Back returns to the coach\'s own page',
    /已經有這次訓練的紀錄了/.test(r.dup) && r.open && r.ok === '記給小美（1 個動作）' && r.toast === '已記給 小美' && r.own === 0 && r.who === uidM && r.day && r.head.title === '前天有運動' && r.head.badges.join() === '王教練記的' && r.balls.join() === '椅子深蹲 3 組 × 10 下' && /^#?\/?$/.test(r.back), r);
  r = await C.ev(async d => {
    const m = await __add(), sel = m.querySelector('select'); await __pick('阿寶'); __date(m, d); sel.value = ''; sel.dispatchEvent(new Event('change')); const o = { none: __foot()[1] };
    await __t.click('＋ 加入動作', m); await __t.until(() => __t.modal() !== m); [...__t.modal().querySelectorAll('.pick-it')].find(b => b.querySelector('b').textContent === '椅子深蹲').click(); await __t.click('都選好了（1 個）', __t.modal()); await __t.until(() => __t.modal() === m && m.querySelector('.cl-it'));
    const n = m.querySelectorAll('.cl-it input[type=number]'); n[0].value = '2'; n[1].value = '15'; o.ok = __foot()[1]; await __t.click(o.ok, m); await __t.until(() => !__t.modal(), 15000); await __t.until(() => location.hash === '#/stats' && document.querySelector('#main .rdone-it'), 8000); await __t.quiet(); return { ...o, btns: __head().btns }; }, DAY);
  const free = await S.ev(async d => { await __sync(); const l = [...S.logs.values()].find(x => x.coach && x.date === d); await __day(null, d); return l ? { plan: l.planId, title: l.sessionTitle, planned: l.items[0].planned, sets: l.items[0].sets.map(x => x.reps), n: l.items.length, head: __head(), balls: [...document.querySelectorAll('#main .rdone-it')].map(b => b.innerText.replace(/\s+/g, ' ').trim()) } : null; }, DAY);
  check('CL16 without a plan (不照課表) works for a student too: one exercise, 2 sets of 15; 阿寶 has it after syncing, marked 王教練記的; nothing to assign again, the coach can still edit it',
    r.none === '記給阿寶' && r.ok === '記給阿寶（1 個動作）' && r.btns.join('|') === '幫阿寶記訓練|改我記的|做成阿寶的當日影片' && free && free.plan === null && free.title === '訓練' && free.planned === null && free.sets.join() === '15,15' && free.n === 1 && free.head.badges.join() === '王教練記的' && free.balls.join() === '椅子深蹲 2 組 × 15 下', { r, free });
  r = await S.ev(async () => { await __t.go('#/'); await __t.quiet(); await __t.click('新增紀錄'); await __t.until(() => __t.modal() && __t.modal().querySelector('.cl-list')); await __t.frames(2); const m = __t.modal(), o = { who: !!m.querySelector('.who-f'), foot: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent) }; m.querySelector('.modal-x').click(); return o; });
  check('CL17 someone who teaches nobody does not get this row, and the button stays as it was', !r.who && r.foot.join('|') === '取消|記下來', r);
  r = await C.ev(async () => {
    const p = S.plans.get('cl-plan'), n = S.schedule.size; openAssign(p, null, () => {}); await __t.until(() => __t.modal()); await __t.frames(2); const m = __t.modal(), o = { h: m.querySelector('h2').textContent, label: m.querySelector('.who-f label').textContent, who: __who(), foot: __foot() };
    const d = ymd(addDays(new Date(), 3)); __date(m, d); await __pick('阿寶'); await __t.until(() => __t.modal() && __t.modal() !== m); await __t.frames(2); const a = __t.modal();
    Object.assign(o, { h2: a.querySelector('h2').textContent, sel: a.querySelector('select').selectedOptions[0].textContent, tick: [...a.querySelectorAll('.asg-who label')].map(l => l.textContent + (l.querySelector('input').checked ? '*' : '')), day: a.querySelector('input[type=date]').value === d, foot2: __foot() });
    await __t.click('指派', a); await __t.until(() => !__t.modal(), 15000); o.toast = __toasts[__toasts.length - 1]; o.mine = S.schedule.size - n; return o; });
  const got = await S.ev(async () => { await __sync(); const d = ymd(addDays(new Date(), 3)), e = S.schedule.get(d), p = e && S.plans.get(e.planId); return p ? { t: p.title, from: p.from && p.from.name } : null; });
  check('CL18 排到日期 asks for whom as well (排給自己 on the button); choosing a student goes on to 指派課表 with that plan, only that student and the chosen day filled in, and it lands on the student\'s calendar, not the coach\'s',
    r.h === '排到日期｜老人家週六課' && r.label === '排給誰' && r.who.join('|') === '我自己*|小美|阿寶' && r.foot.join('|') === '關閉|排給自己' && r.h2 === '指派課表' && r.sel === '老人家週六課' && r.tick.slice().sort().join('|') === ['小美', '阿寶*'].sort().join('|') && r.day && r.foot2.join('|') === '取消|指派' && /^已指派給 阿寶，排在 /.test(r.toast) && r.mine === 0 && got && got.t === '老人家週六課' && got.from === '王教練', { r, got });

  for (const [p, n] of [[C, 'coach'], [S, 'student']]) await p.shot(`${OUT}/${n}.png`);
  const errs = [...C.errs, ...S.errs, ...M.errs].filter(e => !/permission|Failed to load resource|404/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, S, M]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

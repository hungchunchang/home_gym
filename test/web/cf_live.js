// 教練即時看學生訓練（D48）：接本機的後端（server/dev.mjs，資料庫和影片都是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的。
// 學生（阿寶）開始一次訓練；教練（王教練）的教室頁，阿寶的卡片多一顆「即時看」（和「指派課表」一樣寬）；點進去看得到阿寶做到第幾個動作、第幾組、
// 做組中、休息倒數、做過的組（幾秒內跟上）；阿寶的訓練畫面上面出現「王教練在看」，教練離開就消失；教練在即時畫面傳一段影片，第幾組先選好，
// 存到阿寶這一次的這個動作。阿寶的家人：教室頁沒有、網址打進去也看不到；手機寬度不會往旁邊多出來。
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_live');
const PORT = +(process.env.CF_PORT || 9681), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const HELP = () => {
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };   // 正在跑的那一次可能已經拿過了：等它做完再真的跑一次（lib/env.js 同一個）
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('login ' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };
  window.__mkfile = async () => {
    const c = document.createElement('canvas'); c.width = 90; c.height = 160; const g = c.getContext('2d'); let n = 0;
    const t = setInterval(() => { g.fillStyle = n++ % 2 ? '#135' : '#531'; g.fillRect(0, 0, 90, 160); }, 40);
    const rec = new MediaRecorder(c.captureStream(15)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, 700)); rec.stop(); await done; clearInterval(t);
    return new File(parts, 'clip.webm', { type: (rec.mimeType || 'video/webm').split(';')[0] });
  };
  const r = e => e.getBoundingClientRect();
  window.__live = () => { const q = s => document.querySelector('#main ' + s), bs = [...document.querySelectorAll('#main .lv-btns .btn')];
    return { who: (q('.lv-who b') || {}).textContent || null, badge: (q('.lv-who .badge') || {}).textContent || null, prog: (q('.lv-prog b') || {}).textContent || null,
      ex: (q('.tr-kicker') || {}).textContent || null, big: (q('.tr-set') || {}).textContent || null, of: (q('.tr-of') || {}).textContent || null, plan: (q('.tr-target') || {}).textContent || null,
      timer: (q('.do-timer') || {}).textContent || null, bar: !!q('.rest-bar'), sets: [...document.querySelectorAll('#main .lv-sets span')].map(x => x.textContent), none: (q('.lv-none') || {}).textContent || null,
      btns: bs.map(b => b.textContent), eqW: bs.length === 3 && bs.every(b => Math.abs(r(b).width - r(bs[0]).width) < 1 && Math.abs(r(b).top - r(bs[0]).top) < 1), img: !!q('.lv-media img'), over: __t.overflow() }; };
  window.__card = name => { const c = [...document.querySelectorAll('#main .fam-card')].find(x => x.querySelector('strong').textContent.startsWith(name)); if (!c) return null;
    const bs = [...c.querySelectorAll('.lv-acts > *')]; return { acts: [...c.querySelectorAll(':scope > .btn, .lv-acts > *')].map(b => b.textContent), eqW: bs.length === 2 && Math.abs(r(bs[0]).width - r(bs[1]).width) < 1 && Math.abs(r(bs[0]).top - r(bs[1]).top) < 1, href: (c.querySelector('a[href^="#/live/"]') || {}).getAttribute ? c.querySelector('a[href^="#/live/"]').getAttribute('href') : null }; };
  window.__chip = () => { const c = document.querySelector('#main .tr-top .lv-watch'); return c ? (c.hidden ? '' : c.textContent) : null; };
  window.__big = () => document.querySelector('#main .tr-panel .big-btn') || document.querySelector('#main .tr-rest .big-btn');
};
(async () => {
  const be = await backend(PORT);
  const srv = [await front(SITE, be.url), await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'lvC', { plans: 0, w: 1280, h: 900 });   // 王教練
  const S = await open(srv[1].url + '/', 'lvS', { plans: 0, w: 1280, h: 900 });   // 學生阿寶
  const F = await open(srv[2].url + '/', 'lvF', { plans: 0, w: 1280, h: 900 });   // 阿寶的家人
  for (const p of [C, S, F]) { await p.ev(HELP); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練'));
  await S.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  await F.ev(() => __signIn('f1', 'mom@example.com', '阿寶媽'));
  const uidC = await C.ev(() => cloud.user.uid), uidS = await S.ev(() => cloud.user.uid), uidF = await F.ev(() => cloud.user.uid);
  await be.put(`users/${uidS}/fam/${uidF}`, { inv: 'e1' }); await be.put(`users/${uidF}/fam/${uidS}`, { inv: 'e1' });
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '王教練', open: false, invited: ['bao@example.com'], members: [] }); });
  await S.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('bao@example.com') }); });
  for (const p of [C, S, F]) await p.ev(async () => { await cloudPeople(); await __settle(); });

  // ---------- 1 阿寶還沒在練 ----------
  let r = await C.ev(async () => { await __t.go('#/rooms/r1'); await __t.until(() => cloud.live, 8000); await __t.frames(2); return __card('阿寶'); });
  check('L1 before the student trains, their card on the coach\'s room page has only 指派課表', r && r.acts.join('|') === '指派課表' && !r.href, r);
  r = await C.ev(async u => { await __t.go('#/live/' + u); await __t.until(() => document.querySelector('#main .lv-none'), 8000); return __live(); }, uidS);
  check('L2 the live page when they are not training: 阿寶 · 沒有在訓練 · 阿寶現在沒有在訓練', r.who === '阿寶' && r.badge === '沒有在訓練' && r.none === '阿寶現在沒有在訓練', r);

  // ---------- 2 阿寶開始練 ----------
  await S.ev(async () => {
    const v = validatePlan({ schema: 'workout-plan/v1', title: '週六', weekOf: ymd(mondayOf(new Date())), notes: '', exercises: [{ id: 'lv-sq', name: '椅子深蹲', bodyParts: ['大腿前側'], description: '' }, { id: 'lv-pu', name: '跪姿伏地挺身', bodyParts: ['胸'], description: '' }],
      sessions: [{ title: '下肢', day: 'sat', items: [{ exerciseId: 'lv-sq', sets: 3, reps: 10, weightKg: 8, restSec: 60 }, { exerciseId: 'lv-pu', sets: 2, reps: 8, restSec: 45 }] }] });
    const plan = await commitPlanImport(v); startSession(plan, plan.sessions[0]); await __t.until(() => __big(), 8000); await __settle(); });
  r = await C.ev(async u => { await __t.until(() => document.querySelector('#main .tr-set'), 12000); await __t.frames(2); return __live(); }, uidS);
  check('L3 within seconds the coach\'s live page shows 訓練中, 動作 1 / 2, 椅子深蹲, 準備第 1 組 · 共 3 組, the plan 8 公斤 × 10 下, a picture, and 錄影 | 上傳影片 | 寫筆記 the same width on one row',
    r.badge === '訓練中' && r.prog === '動作 1 / 2' && r.ex === '椅子深蹲' && r.big === '準備第 1 組' && r.of === '共 3 組' && r.plan === '8 公斤 × 10 下' && r.btns.join('|') === '錄影|上傳影片|寫筆記' && r.eqW, r);
  r = await C.ev(async () => { await __t.go('#/rooms/r1'); await __t.until(() => __card('阿寶') && __card('阿寶').href, 25000); await __t.frames(2); return __card('阿寶'); });
  check('L4 the room page now shows 即時看 next to 指派課表 on the student\'s card, the two the same width on one row', r && r.acts.join('|') === '即時看|指派課表' && r.eqW && r.href === '#/live/' + uidS, r);

  // ---------- 3 做組、休息：教練跟得上；阿寶看到「王教練在看」 ----------
  await C.ev(async u => { await __t.go('#/live/' + u); await __t.until(() => document.querySelector('#main .tr-set'), 8000); }, uidS);
  await S.ev(async () => { __big().click(); await __settle(); });
  r = await C.ev(async () => { await __t.until(() => __live().big === '第 1 組', 12000); await __t.sleep(1100); return __live(); });
  check('L5 the student starts set 1: the coach sees 第 1 組 with 已經做了 counting up', r.big === '第 1 組' && /^0:0[1-9]$/.test(r.timer || ''), r);
  r = await S.ev(async () => { await __t.until(() => __chip(), 15000); return { chip: __chip() }; });
  check('L6 the student\'s training screen shows 王教練在看 at the top while the coach watches', r.chip === '王教練在看', r);
  await S.shot(`${OUT}/student-watch.png`);
  await S.ev(async () => { __big().click(); await __settle(); });
  r = await C.ev(async () => { await __t.until(() => __live().big === '休息', 12000); await __t.frames(2); return __live(); });
  check('L7 the student finishes set 1: the coach sees 休息 · 第 1 組做完了 with the time left and a bar, and the set done 1・8 公斤 × 10 下',
    r.big === '休息' && r.of === '第 1 組做完了' && /^[01]:\d\d$/.test(r.timer || '') && r.bar && r.sets.join('|') === '1・8 公斤 × 10 下', r);

  // ---------- 4 教練在即時畫面傳影片 ----------
  r = await C.ev(async u => {
    const f = await __mkfile(), room = coachRoomOf(u); let out = {};
    const live = __live();
    // 跟按「上傳影片」一樣（選檔的視窗在無頭瀏覽器裡開不了，直接把檔案交給它）
    const it = { exerciseId: 'lv-sq', sets: [{}] }, log = { id: null, date: null };
    const btn = [...document.querySelectorAll('#main .lv-btns .btn')][1]; const realPick = window.pickVideoFor; window.pickVideoFor = async () => f;
    btn.click(); await __t.until(() => __t.modal() && __t.modal().querySelector('select'), 15000); await __t.frames(2); window.pickVideoFor = realPick;
    const m = __t.modal(), sel = m.querySelector('select');
    out = { title: m.querySelector('h2').textContent, opts: [...sel.options].map(o => o.textContent), picked: sel.options[sel.selectedIndex].textContent };
    await __t.click('傳給阿寶', m); await __t.until(() => !__t.modal(), 15000); await __t.quiet(); out.toast = __t.lastToast(); return out;
  }, uidS);
  const docs = await be.admin(`users/${uidS}/coachv`), d0 = docs[0] && JSON.parse(docs[0].data.d), logId = await S.ev(() => ([...S.logs.values()].find(l => l.status === 'active') || {}).id);
  check('L8 上傳影片 on the live page opens 傳給阿寶 with 第 1 組 already picked (the set just done)', r.title === '傳給阿寶' && r.picked === '第 1 組' && r.opts.join('|') === '整個動作|第 1 組', r);
  check('L9 it is saved to this very workout: the student\'s exercise, today, this log, set 1', r.toast === '已傳給阿寶' && docs.length === 1 && d0.exerciseId === 'lv-sq' && d0.logId === logId && d0.set === 1 && d0.date === await S.ev(() => ymd()), { r, d0: d0 && { ...d0, thumb: 0 } });

  r = await C.ev(async () => { await __t.until(() => document.querySelector('#main .lv-vids .nt-th'), 8000); await __t.frames(2);
    const rows = [...document.querySelectorAll('#main .lv-vids .nt-rpi')].map(x => x.querySelector('.nt-rpw').textContent), img = !!document.querySelector('#main .lv-vids .nt-th img');
    const below = (() => { const a = document.querySelector('#main .lv-vids'), b = document.querySelector('#main .lv-btns'); return !!(a && b && a.getBoundingClientRect().bottom <= b.getBoundingClientRect().top); })();
    document.querySelector('#main .lv-vids .nt-th').click(); await __t.until(() => __t.modal()); await __t.frames(2);
    await __t.until(() => __t.modal().querySelector('video').getAttribute('src'), 10000);
    const m = __t.modal(), out = { from: [...wholes.keys()], rows, img, below, src: (m.querySelector('video') || { getAttribute: () => '' }).getAttribute('src'), foot: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent), live: __live() };
    m.querySelector('.modal-x').click(); await __t.frames(2); return out; });
  check('L9b right away the live page lists what the coach sent for this exercise (王教練・第 1 組 with a thumbnail, above the buttons); tapping plays it, with 刪除',
    r.rows.join('|') === '王教練・第 1 組' && r.img && r.below && /^blob:/.test(r.src || '') && r.from.some(u => u.startsWith('/api/coachv/')) && r.foot.join('|') === '刪除' && r.live.btns.length === 3, r);

  // ---------- 5 家人看不到 ----------
  r = await F.ev(async u => { await __t.go('#/rooms'); await __t.sleep(300); const onRooms = !!document.querySelector('#main a[href^="#/live/"]');
    await __t.go('#/live/' + u); await __t.frames(2); const t = document.querySelector('#main').textContent;
    let watch; try { const { doc, setDoc, serverTimestamp } = cloud.fb; await setDoc(doc(cloud.db, 'users', u, 'watch', cloud.user.uid), { room: 'r1', name: 'x', _s: serverTimestamp() }); watch = 'allowed'; } catch (e) { watch = e.code || String(e); }
    let read; try { const { collection, getDocs } = cloud.fb; await getDocs(collection(cloud.db, 'users', u, 'watch')); read = 'allowed'; } catch (e) { read = e.code || String(e); }
    return { onRooms, t, watch, read }; }, uidS);
  check('L10 family: no 即時看 anywhere, the address shows 看不到這個人的訓練, and the cloud refuses writing or reading who is watching',
    !r.onRooms && /看不到這個人的訓練/.test(r.t) && !/訓練中/.test(r.t) && r.watch === 'permission-denied' && r.read === 'permission-denied', r);

  // ---------- 6 手機寬度 ----------
  await C.size(390, 844);
  r = await C.ev(async () => { await __t.frames(3); return __live(); });
  check('L11 at 390 wide the live page does not scroll sideways and the three buttons stay the same width on one row', r.over <= 0 && r.eqW && r.big === '休息', r);
  await C.shot(`${OUT}/coach-390.png`); await C.size(1280, 900);

  // ---------- 7 教練離開：阿寶的「在看」消失；練完了教練看到「沒有在訓練」 ----------
  await C.ev(async () => { await __t.go('#/rooms/r1'); await __t.quiet(); });
  r = await S.ev(async () => { await __t.until(() => __chip() === '', 15000); return { chip: __chip() }; });
  const w = await be.admin(`users/${uidS}/watch`);
  check('L12 when the coach leaves the live page, the mark is removed and 王教練在看 disappears from the student\'s screen', r.chip === '' && w.length === 0, { r, w });
  await S.ev(async () => { const l = [...S.logs.values()].find(x => x.status === 'active'); await endLog(l); await __sync(); });
  r = await C.ev(async u => { await __t.go('#/live/' + u); await __t.until(() => document.querySelector('#main .lv-none'), 12000); return __live(); }, uidS);
  check('L13 once the workout is finished, the live page says 沒有在訓練', r.badge === '沒有在訓練' && r.none === '阿寶現在沒有在訓練', r);

  for (const [p, n] of [[C, 'coach'], [S, 'student']]) await p.shot(`${OUT}/${n}.png`);
  const errs = [...C.errs, ...S.errs, ...F.errs].filter(e => !/permission|Failed to load resource|404/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, S, F]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

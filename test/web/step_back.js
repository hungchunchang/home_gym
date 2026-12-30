// 回到上一步：訓練中不小心按了「做完這一組」「結束這個動作」「下一個動作」「跳過」「完成今天的訓練」，都可以回到按之前的樣子；
// 做完的那一組拿掉、時間和鏡頭數到的下數接著算；中間改過的東西不會不見；離開過再回來也退得回去；在外面收掉的也救得回來；大按鈕連點兩下只算一下。偵測身體的點用假的（__poseStub），相機是 Chrome 假的那一組。
//   node test/web/step_back.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡  SHOTS=1 三種寬度都截圖，L=en、L=ja 換語言（只為了截圖：檢查看的是中文的字）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('step_back');
const FILE = path.join(SITE_DIR, '運動筆記.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  window.__id = null;
  window.__log = () => S.logs.get(__id);
  window.__kept = () => { const l = __log(); return l ? [l.status, l.items.map(i => i.sets.map(s => [s.reps, s.weightKg, s.videoId || ''])), l.items.some(i => 'had' in i)] : null; };
  window.__it = () => __log().items[__log().cursor];
  window.__back = async () => { q('#main .tr-back1').click(); await __t.frames(2); return __st(); };
  window.__big = async () => { q('#main .big-btn:not(.dark)').click(); await __t.frames(2); return __st(); };
  window.__link = async t => { const b = all('#main .tr-links .btn').find(b => b.textContent.trim() === $t(t)); if (b) b.click(); else { document.querySelector('#main .tr-stop').click(); await __t.until(() => __t.modal(), 3000); [...__t.modal().querySelectorAll('.btn')].find(b => b.textContent.trim() === $t(t)).click(); }   /* 「結束這個動作」在「暫停或結束」裡 */ await __t.frames(2); return __st(); };
  window.__st = () => { const l = __log(), it = __it(), T = q('#main .do-timer');
    return { status: l.status, cursor: l.cursor, phase: it.phase, sets: l.items.map(i => i.sets.length), done: l.items.map(i => !!i.done), skipped: l.items.map(i => !!i.skipped),
      back: all('#main .tr-back1').length, big: (q('#main .big-btn') || { textContent: '' }).textContent.trim(), timer: T && T.textContent, rest: it.restEndsAt ? Math.round((it.restEndsAt - Date.now()) / 1000) : null,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth, train: document.body.classList.contains('in-train') }; };
  let shown = null, since = 0;   // 網頁現在看到的是哪一個姿勢、從什麼時候開始看到的
  window.__pose = null; window.__poseStub = { detect: () => { if (shown !== window.__pose) { shown = window.__pose; since = performance.now(); } return shown; } };
  /* 站著的人，膝蓋彎成 deg 度 */
  window.__squat = deg => {
    const v = q('#main .ac-cam video'), ar = v && v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9, th = deg * Math.PI / 180, L = 0.15;
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, visibility: 0.99 })), put = (i, x, y) => { P[i] = { x, y, visibility: 0.99 }; };
    for (const [k, dx] of [[0, -0.04], [1, 0.04]]) {
      const kx = 0.5 + dx, ky = 0.65, hx = kx - L * Math.sin(th) / ar, hy = ky + L * Math.cos(th);
      put(25 + k, kx, ky); put(27 + k, kx, ky + L); put(23 + k, hx, hy); put(11 + k, hx, hy - 0.25); put(13 + k, hx, hy - 0.15); put(15 + k, hx, hy - 0.05);
    }
    return P;
  };
  /* 時間從網頁真的看到那個姿勢才開始算：電腦慢的時候，這一組的計次還沒開始看人就蹲下去，網頁沒看過站著的樣子，第一下就不會算 */
  window.__hold = async (d, ms) => { const p = window.__pose = __squat(d); await __t.until(() => shown === p && performance.now() - since >= ms, 8000); };
  window.__reps = async n => { await __hold(170, 300); for (let i = 0; i < n; i++) { await __hold(80, 420); await __hold(170, 420); } };
  window.__cam = () => __t.until(() => { const v = q('#main .ac-cam video'); return v && v.videoWidth; }, 8000);
  window.__n = () => (q('#main .ac-n b') || {}).textContent;
};
const PLAN = { schema: 'workout-plan/v1', title: '回到上一步', notes: '',
  exercises: [{ id: 'sb_row', name: '啞鈴划船', bodyParts: ['背'], cues: ['背打直'] }, { id: 'sb_calf', name: '踮腳尖', bodyParts: ['腿'] }, { id: 'sb_sq', name: '深蹲', bodyParts: ['腿'] }],
  sessions: [{ title: 'A', items: [{ exerciseId: 'sb_row', sets: 2, reps: 10, weightKg: 12, restSec: 60 }, { exerciseId: 'sb_calf', sets: 1, reps: 15, restSec: 30 }] },
    { title: 'B', items: [{ exerciseId: 'sb_sq', sets: 2, reps: 3, restSec: 60 }] }] };

(async () => {
  const p = await open(FILE, 'step_back', { media: true });
  const { ev } = p;
  if (process.env.L) { await ev(l => setLang(l), process.env.L).catch(() => {}); await sleep(1500); await p.inject(); }
  await ev(HELP);
  const pid = await ev(async P => { P.weekOf = ymd(mondayOf(new Date())); P.sessions.forEach(s => { s.day = dayKeyOf(ymd()); });
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；')); const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings(); return plan.id; }, PLAN);
  const start = k => ev(async (id, k) => { const plan = S.plans.get(id); startSession(plan, plan.sessions[k]); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2);
    __id = [...S.logs.values()].find(l => l.status === 'active' && l.sessionId === plan.sessions[k].id).id; return __st(); }, pid, k);
  const shots = async name => {
    if (process.env.SHOTS !== '1') return;
    await ev(() => document.querySelectorAll('.toast').forEach(t => t.remove()));
    for (const w of [1728, 1280, 390]) { await p.size(w, w === 390 ? 844 : w === 1280 ? 800 : 1000); await sleep(250); await p.shot(path.join(OUT, `${name}-${process.env.L || 'zh'}-${w}.png`)); }
    await p.size(1728, 1000);
  };

  // ---------- 1. 照課表 ----------
  let r = await start(0);
  check('B1 nothing done yet: no "回到上一步"', r.back === 0 && r.phase === 'ready', r);
  r = await ev(async () => { await __big(); __it().setStartedAt -= 20000; return __big(); });
  const rest = r;
  check('B2 "做完這一組": the rest screen has one "回到上一步"', r.phase === 'rest' && r.back === 1 && eq(r.sets, [1, 0]), r);
  await shots('rest');
  r = await ev(async () => { await __t.sleep(1500); return __back(); });
  check('B3 back from the rest: the set is running again, taken off the record, and the clock goes on from where it was stopped (not counting the rest)', r.phase === 'set' && eq(r.sets, [0, 0]) && /^0:2[01]$/.test(r.timer) && r.big === '做完這一組' && r.back === 0, r);
  r = await ev(async () => { await __big(); __it().sets[0].reps = 8; return __link('剩下的不做了，結束這個動作'); });
  const wrap = r;
  await shots('wrap');
  r = await ev(() => __back());
  check('B4 "剩下的不做了，結束這個動作" then back: the rest goes on, the set and the number changed meanwhile stay', wrap.phase === 'wrap' && wrap.back === 1 && r.phase === 'rest' && r.rest > 50 && eq(r.sets, [1, 0]) && await ev(() => __it().sets[0].reps) === 8, { wrap, r });
  r = await ev(async () => { await __link('剩下的不做了，結束這個動作'); return __big(); });
  const nxt = r;
  await shots('next');
  r = await ev(async () => { const a = await __back(), b = await __back(), c = await __back(); return [a, b, c]; });
  check('B5 "下一個動作" then back three times: the finished page of the first exercise, its rest, its set', nxt.cursor === 1 && nxt.phase === 'ready' && nxt.back === 1 && r[0].cursor === 0 && r[0].phase === 'wrap' && !r[0].done[0] && r[1].phase === 'rest' && r[2].phase === 'set' && eq(r[2].sets, [0, 0]) && r[2].back === 0, { nxt, r });
  r = await ev(async () => { await __big(); document.querySelector('#main .big-btn').click(); await __t.frames(2); await __big(); __it().restEndsAt = Date.now() + 1200; await __t.until(() => __log().cursor === 1 && __it().phase === 'set', 5000); const a = __st(); const b = await __link('按錯了，取消這一組'); return [a, b, await __back()]; });
  check('B6 the countdown started the next exercise by itself: cancel that set, then back to the first exercise; it does not run on again by itself', r[0].phase === 'set' && r[1].phase === 'ready' && r[1].back === 1 && r[2].cursor === 0 && r[2].phase === 'wrap', r);
  await sleep(900);
  r = await ev(async () => { const still = __st(); await __big(); const sk = await __link('跳過這個動作'); return [still, sk]; });
  check('B7 skipping the last exercise ends the training; the finish page has "回到上一步"', r[0].cursor === 0 && r[1].status === 'done' && r[1].back === 1 && !r[1].train, r);
  await shots('finish');
  r = await ev(() => __back());
  check('B8 back from the finish page: the training is open again at the exercise that was skipped, and saved so', r.status === 'active' && r.cursor === 1 && r.phase === 'ready' && !r.skipped[1] && r.train && await ev(async () => (await DB.get('logs', __id)).status) === 'active', r);
  r = await ev(async () => { await __big(); await __big(); await __big(); const fin = __st(); const w = await __back(); await __big(); return [fin, w, __st()]; });
  check('B9 "完成今天的訓練" then back: the finished page of the last exercise; finishing again works and keeps the same sets', r[0].status === 'done' && r[1].status === 'active' && r[1].phase === 'wrap' && eq(r[1].sets, [2, 1]) && r[2].status === 'done' && eq(r[2].sets, [2, 1]), r);

  // ---------- 2. 鏡頭自動計次：回來接著數、接著錄 ----------
  await start(1);
  r = await ev(async () => { await __cam(); window.__pose = __squat(170); await __big(); await __cam(); await __reps(2); const n = __n(); const a = await __big(); await __t.sleep(800); const vid = __it().videoIds.length;
    const b = await __back(); await __t.until(() => document.querySelector('#main .sw-rec.live'), 5000); await __t.sleep(400); const n2 = __n(), phase = __it().phase; await __reps(1); await __t.until(() => __it().phase === 'rest', 4000);
    await __t.until(() => __it().sets[0] && __it().sets[0].videoId, 5000); return { n, a, b, n2, phase, vid, sets: __it().sets.map(s => s.reps), vids: __it().videoIds.length }; });
  check('B10 camera counting: back in the set it goes on from 2, records again, and one more rep ends the set at 3; the part recorded first is kept', r.n === '2' && r.b.phase === 'set' && r.n2 === '2' && r.phase === 'set' && eq(r.sets, [3]) && r.vid === 1 && r.vids === 2, r);
  r = await ev(async () => { await __back(); await __cam(); window.__pose = __squat(170); await __t.sleep(4200); const st = __st(); await __reps(1); await __t.sleep(1200); const more = __it().phase, n = __n(); return { st, more, n }; });
  check('B11 back in a set the camera ended at the target: standing still does not end it again, and further reps count past the target', r.st.phase === 'set' && r.more === 'set' && r.n === '4', r);
  await ev(async () => { __log().items.forEach(i => { i.phase = 'rest'; i.setStartedAt = null; }); await endLog(__log(), nowISO()); location.hash = '#/'; await __t.sleep(400); });

  // ---------- 3. 直接開始 ----------
  await ev(async () => { S.settings.freeCam = false; S.settings.camRec = false; await saveSettings(); startFree(); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2); __id = [...S.logs.values()].find(l => l.status === 'active' && l.free).id; });
  r = await ev(() => __big());
  await shots('free-rest');
  check('B12 直接開始: the rest screen has "回到上一步"; it goes back into the set', r.phase === 'rest' && r.back === 1 && r.over === 0, r);
  r = await ev(async () => { const a = await __back(); await __big(); await __big(); const nx = __st(); const c = await __link('按錯了，取消這一組'); const d = await __back(); return [a, nx, c, d]; });
  check('B13 直接開始: "換下一個動作" by mistake: cancel brings back the rest of the one before, and back again resumes its set', r[0].phase === 'set' && eq(r[1].sets, [1, 0]) && eq(r[2].sets, [1]) && r[2].phase === 'rest' && r[3].phase === 'set' && eq(r[3].sets, [0]), r);
  r = await ev(async () => { await __big(); document.querySelector('#main .tr-stop').click(); await __t.until(() => __t.modal(), 3000); await __t.click($t('結束這次訓練'), __t.modal()); await __t.frames(3); const a = __st(); const pl = __it().planned; const b = await __back(); return [a, pl, b, !!__it().planned, __log().items.length]; });
  check('B14 直接開始: ended by mistake: back to the rest, and the training can go on', r[0].status === 'done' && r[1] === null && r[2].status === 'active' && r[2].phase === 'rest' && r[3] && r[4] === 1, r);

  // ---------- 4. 離開過訓練畫面再回來：走過的步不記得了，照紀錄退 ----------
  const again = () => ev(async () => { const h = location.hash; await __t.go('#/'); await __t.go(h); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2); return __st(); });
  await ev(async () => { await endLog(__log(), nowISO()); location.hash = '#/'; await __t.sleep(300); });
  await start(0);
  await ev(async () => { await __big(); __it().setStartedAt -= 20000; await __big(); __it().sets[0].reps = 8; return __link('剩下的不做了，結束這個動作'); });
  let a = await again();
  r = await ev(async () => { const x = await __back(); await __t.sleep(700); return [x, __st(), __it().sets[0].reps]; });
  check('B15 left the training on "做完了" with sets still to do, came back: "回到上一步" is there, goes to the rest and stays there; the set and its number stay', a.phase === 'wrap' && a.back === 1 && r[0].phase === 'rest' && r[1].phase === 'rest' && eq(r[1].sets, [1, 0]) && r[2] === 8, { a, r });
  r = await ev(async () => { const x = await __back(); __it().setStartedAt -= 10000; await __big(); document.querySelector('#main .big-btn').click(); await __t.frames(2); __it().setStartedAt -= 15000; await __big(); return [x, __st()]; });
  a = await again();
  const b = await ev(() => __back());
  check('B16 the same on the rest page (the set opens again with its own time) and on "做完了" with every set done (the last set opens again)', r[0].phase === 'set' && /^0:2[01]$/.test(r[0].timer) && eq(r[0].sets, [0, 0]) && r[1].phase === 'wrap' && a.back === 1 && b.phase === 'set' && eq(b.sets, [1, 0]) && /^0:1[56]$/.test(b.timer) && b.back === 0, { r, a, b });

  // ---------- 5. 連點兩下：真的滑鼠，同一個位置 ----------
  const tap = async n => { const [x, y] = await ev(() => { const b = document.querySelector('#main .big-btn').getBoundingClientRect(); return [b.x + b.width / 2, b.y + b.height / 2]; });
    for (let i = 1; i <= n; i++) for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: i }); await ev(() => __t.frames(2)); return ev(() => __st()); };
  await sleep(700);
  r = [await tap(2)]; await sleep(700); r.push(await tap(2)); await sleep(700); r.push(await tap(1));
  check('B17 a double tap on the big button counts once: "做完這一組" stops on "做完了", "下一個動作" stops before the first set; a single tap later works', r[0].phase === 'wrap' && r[0].cursor === 0 && eq(r[0].sets, [2, 0]) && r[1].cursor === 1 && r[1].phase === 'ready' && r[2].phase === 'set', r);
  r = [await tap(1)]; await sleep(700); r.push(await tap(1));
  check('B18 a second tap right after "開始第 1 組" does not finish the set; one after a moment does', r[0].phase === 'set' && r[1].phase === 'wrap' && eq(r[1].sets, [2, 1]), r);

  // ---------- 6. 按鈕的位置：每一頁都在左上角同一個地方；正在做的時候沒有，那個角落空著（使用者 12-29） ----------
  {
    const o = {}, at = () => { const b = document.querySelector('#main .tr-back1'), r = b && b.getBoundingClientRect(), el = document.elementFromPoint(r ? r.left + r.width / 2 : 60, r ? r.top + r.height / 2 : 26); const s = __st();
      return { phase: s.phase, n: s.back, box: r ? [r.left, r.top, r.width, r.height].map(Math.round) : null, hit: r ? b.contains(el) : !(el && el.closest('button, a')), over: s.over }; };
    for (const [w, hh] of [[390, 664], [1280, 800]]) {
      await p.size(w, hh); const pos = () => ev(async f => { await __t.frames(2); return new Function('return (' + f + ')()')(); }, String(at)), a = [];
      await ev(async () => { for (const l of [...S.logs.values()].filter(l => l.status === 'active')) await endLog(l, nowISO()); location.hash = '#/'; await __t.sleep(200); });
      await start(0); await ev(() => __big()); a.push(await pos());
      await ev(() => __big()); a.push(await pos());
      await ev(() => __link('剩下的不做了，結束這個動作')); a.push(await pos());
      await ev(() => __big()); a.push(await pos());
      await ev(async () => { await endLog(__log(), nowISO()); location.hash = '#/'; await __t.sleep(200); startFree(); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2); __id = [...S.logs.values()].find(l => l.status === 'active' && l.free).id; }); a.push(await pos());
      await ev(() => __big()); a.push(await pos());
      await ev(async () => { await endLog(__log(), nowISO()); location.hash = '#/'; await __t.sleep(200); });
      o[w] = a;
    }
    const good = a => eq(a.map(x => x.phase), ['set', 'rest', 'wrap', 'ready', 'set', 'rest']) && eq(a.map(x => x.n), [0, 1, 1, 1, 0, 1]) && a.every(x => x.hit && x.over === 0) && [2, 3, 5].every(i => Math.abs(a[i].box[0] - a[1].box[0]) <= 1 && Math.abs(a[i].box[1] - a[1].box[1]) <= 1 && a[i].box[2] === a[1].box[2]) && a[1].box[0] < 50 && a[1].box[1] < 20;
    check('B19 phone and laptop: on every page (rest, "做完了", the next exercise, the rest of 直接開始) the button is in the same spot in the top left corner; during a set that corner is empty', good(o[390]) && good(o[1280]), o);
  }
  // ---------- 7. 在外面收掉（訓練計劃最上面那一條）：按錯了也回得去（第十七輪的新手：一組做到一半，按了就整次不見） ----------
  const out = () => ev(async () => { location.hash = '#/'; await __t.until(() => document.querySelector('.home > .banner .btn-line'), 4000); await __t.frames(2); const b = document.querySelector('.home > .banner .btn-line'), t = b.textContent.trim(); b.click(); return t; });
  await start(0);
  await ev(async () => { await __big(); __it().setStartedAt -= 20000; await __big(); __it().sets[0].reps = 7; });
  r = [await out()];
  r.push(await ev(async () => { await __t.until(() => document.querySelector('.fin-back .tr-back1'), 4000); const a = __st(), b = await __back(); await __t.sleep(200); const d = await DB.get('logs', __id); return { a, b, reps: __it().sets[0].reps, db: [d.status, d.items[0].phase, d.items[0].sets.length] }; }));
  check('B20 ended from the notice on the training plan by mistake, one set done: the finish page has "回到上一步" too; back to the same rest, open again and saved so, the set and its number stay', r[0] === '不做了，直接結束' && r[1].a.status === 'done' && r[1].a.back === 1 && r[1].b.status === 'active' && r[1].b.phase === 'rest' && r[1].b.train && eq(r[1].b.sets, [1, 0]) && r[1].reps === 7 && eq(r[1].db, ['active', 'rest', 1]), r);
  await ev(async () => { await endLog(__log(), nowISO()); location.hash = '#/'; await __t.sleep(200); });
  await start(0);
  await ev(async () => { await __big(); __it().setStartedAt -= 20000; __it().note = '膝蓋有點緊'; await persist('logs', __log()); });
  r = [await out()];
  r.push(await ev(async () => { const q = s => document.querySelector(s); await __t.until(() => q('.home > .ban-gone'), 4000); await __t.sleep(200); const gone = [S.logs.has(__id), !!(await DB.get('logs', __id)), !!q('.home > .banner:not(.ban-gone)')], text = q('.home > .ban-gone').textContent; route(); await __t.sleep(100); const stays = !!q('.home > .ban-gone'); q('.home > .ban-gone .btn').click(); await __t.until(() => q('.home > .banner:not(.ban-gone)'), 4000); await __t.sleep(200);
    const d = await DB.get('logs', __id), kept = [d.status, d.items[0].phase, d.items[0].note]; document.querySelector('.home > .banner .btn-primary').click(); await __t.until(() => document.querySelector('#main .do-timer'), 4000); await __t.frames(2); return { gone, text, stays, kept, st: __st() }; }));
  check('B21 the same in the middle of the first set: nothing is left of the workout, but the notice itself turns into "已取消這次訓練｜復原" (it stays while you are on the page) and "復原" brings the workout back as it was; "繼續訓練" opens the set with its clock going on', r[0] === '不做了，直接結束' && eq(r[1].gone, [false, false, false]) && r[1].text === '已取消這次訓練復原' && r[1].stays && eq(r[1].kept, ['active', 'set', '膝蓋有點緊']) && r[1].st.phase === 'set' && /^0:2\d$/.test(r[1].st.timer), r);
  await ev(async () => { await __big(); await endLog(__log(), nowISO()); location.hash = '#/'; await __t.sleep(200); startFree(); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2); __id = [...S.logs.values()].find(l => l.status === 'active' && l.free).id; await __big(); });
  r = [await out()];
  r.push(await ev(async () => { await __t.until(() => document.querySelector('.fin-back .tr-back1'), 4000); const a = __st(), pl = __it().planned, b = await __back(); return [a, pl, b, !!__it().planned]; }));
  check('B22 直接開始, ended from the notice by mistake: back to the rest, and the training can go on', r[0] === '結束這次訓練' && r[1][0].status === 'done' && r[1][0].back === 1 && r[1][1] === null && r[1][2].status === 'active' && r[1][2].phase === 'rest' && r[1][3], r);
  r = await ev(async () => { const it = __it(), n = S.videos.size, sets = it.sets.length; Object.assign(it, { exerciseId: 'sb_sq', name: '深蹲', bodyParts: ['腿'] }); delete it.unnamed;
    document.querySelector('#main .big-btn.dark').click(); await __t.until(() => __it().phase === 'set', 3000); await __t.sleep(700); document.querySelector('#main .tr-ctl .btn').click(); await __t.until(() => __t.modal(), 3000); await __t.frames(2);
    const bs = [...__t.modal().querySelectorAll('.fr-stop .btn')], btn = bs.map(b => b.textContent.trim()), w = bs.map(b => Math.round(b.getBoundingClientRect().width)); bs[1].click(); await __t.until(() => __log().cursor === 1, 6000); await __t.sleep(300);
    const a = __st(); await __t.click('按錯了，取消這一組', document.querySelector('#main')); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(2); return { btn, w, sets, a, b: __st(), vids: S.videos.size - n }; });
  check('B22b they pressed "再做一組" and then want another exercise: "全部動作" offers "結束今天的訓練｜這一組不算，換下一個動作" (the same width); that set is dropped and the next exercise starts; "按錯了，取消這一組" there goes back to the rest of the one before',
    eq(r.btn, ['結束今天的訓練', '這一組不算，換下一個動作']) && Math.abs(r.w[0] - r.w[1]) <= 1 && r.sets === 1 && r.a.cursor === 1 && r.a.phase === 'set' && eq(r.a.sets, [1, 0]) && eq(r.a.done, [true, false]) && r.b.cursor === 0 && r.b.phase === 'rest' && r.b.sets[0] === 1 && r.vids === 0, r);
  r = await ev(async () => { await endLog(__log(), nowISO()); await __t.go('#/'); await __t.go('#/train/' + __id); await __t.frames(3); return document.querySelectorAll('.fin-back').length; });
  check('B23 opening a finished workout later has no "回到上一步"', r === 0, r);
  await start(0);
  r = await ev(async () => { await __link('跳過這個動作'); [...document.querySelectorAll('#main .tr-links .btn')].find(b => b.textContent.trim() === '跳過這個動作').click(); await __t.until(() => __t.modal(), 3000); const ask = __t.modal().querySelector('h2').textContent;
    location.hash = '#/'; await __t.until(() => document.querySelector('.home'), 4000); await __t.sleep(500); return { ask, home: !!document.querySelector('.home'), tr: !!document.querySelector('#main .tr-top'), body: document.body.className, status: __log().status, modals: document.querySelectorAll('.modal').length }; });
  check('B23b every exercise skipped, "還沒有做任何動作" is asked, and the phone\'s back button leaves the page instead: the training plan is there, not the training screen drawn over it',
    r.ask === '還沒有做任何動作' && r.home && !r.tr && !/in-train/.test(r.body) && r.status === 'active' && r.modals === 0, r);
  await ev(async () => { await endLog(__log(), nowISO()); route(); });

  // ---------- 8. 退回去以後就離開：那一組還在（第三十二輪：8 位有 2 位做完一組、按了「回到上一步」，後來訓練在外面收掉，那一組連影片都不見） ----------
  const redo = () => ev(async () => { location.hash = '#/'; await __t.sleep(200); startFree(); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2); __id = [...S.logs.values()].find(l => l.status === 'active' && l.free).id;
    __it().setStartedAt -= 40000; await __big(); Object.assign(__it().sets[0], { reps: 10, weightKg: 5, videoId: 'sb_v' }); __it().videoIds.push('sb_v'); await __back(); return [__it().phase, __kept()]; });
  const stop = n => ev(async n => { document.querySelector('#main .tr-stop').click(); await __t.until(() => __t.modal(), 3000); const bs = [...__t.modal().querySelectorAll('.fr-stop .btn')], t = bs.map(b => b.textContent.trim()); bs[n].click(); await __t.sleep(300); return t; }, n);
  const one = [[[10, 5, 'sb_v']]], again1 = x => eq(x, ['set', ['active', [[]], true]]);
  r = { a: await redo(), win: await stop(0) };
  r.ban = await ev(async () => { await __t.until(() => document.querySelector('.home > .banner'), 4000); await __t.frames(2); return document.querySelector('.home > .banner strong').nextSibling.textContent; }); r.out = await out();
  Object.assign(r, await ev(async () => { await __t.until(() => document.querySelector('.fin-back .tr-back1'), 4000); const fin = __kept(), db = (await DB.get('logs', __id)).items.map(i => [i.sets.length, 'had' in i]), b = await __back(), open = [b.phase, __kept()]; await __big(); return { fin, db, open, end: __kept() }; }));
  check('B25 a set done, "回到上一步", then away through "先離開，等一下繼續": the notice counts that set, "結束這次訓練" there keeps it with its reps, weight and video; back from the finish page the set is open again, and finishing it gives the same one set',
    again1(r.a) && eq(r.win, ['先離開，等一下繼續', '結束這次訓練']) && r.ban.endsWith('　第 1 個動作 1 組') && r.out === '結束這次訓練' && eq(r.fin, ['done', one, false]) && eq(r.db, [[1, false]]) && again1(r.open) && eq(r.end, ['active', one, false]), r);
  await ev(async () => { await endLog(__log(), nowISO()); });
  r = { a: await redo() };
  r.b = await ev(async () => { location.hash = '#/settings'; await __t.sleep(300); const H = 3600000, l = __log(), t = new Date(Date.now() - 4 * H).toISOString(); l.startedAt = l.items[0].startedAt = new Date(Date.now() - 5 * H).toISOString(); l.items[0].setStartedAt = Date.now() - 4 * H; l.items[0].had.endedAt = t; closeIdle(); await __t.sleep(200); return [__kept(), l.endedAt === t]; });
  r.c = await redo(); r.cancel = await ev(async () => { await __link('按錯了，取消這一組').catch(() => {}); await __t.sleep(300); return [__kept(), !!(await DB.get('logs', __id)), location.hash]; });
  r.d = await redo(); r.win = await stop(1); r.e = await ev(() => __kept());
  check('B26 left alone for 3 hours it is kept too (ending when that set ended); "按錯了，取消這一組" after going back does drop it; "結束這次訓練" right after going back keeps it', [r.a, r.c, r.d].every(again1) && eq(r.b, [['done', one, false], true]) && r.cancel[0] === null && !r.cancel[1] && r.cancel[2] === '#/' && eq(r.e, ['done', one, false]), r);
  await start(0);
  r = { a: await ev(async () => { await __big(); __it().setStartedAt -= 20000; await __big(); __it().sets[0].reps = 7; await __back(); return [__it().phase, __kept()]; }), out: await out() };
  r.b = await ev(async () => { await __t.until(() => document.querySelector('.fin-back .tr-back1'), 4000); return __kept(); });
  check('B27 the same with a plan', eq(r.a, ['set', ['active', [[], []], true]]) && r.out === '不做了，直接結束' && eq(r.b, ['done', [[[7, 12, '']], []], false]), r);
  await ev(() => { delete S.settings.camRec; delete S.settings.freeCam; saveSettings(); }); await start(1);
  r = await ev(async () => { await __cam(); window.__pose = __squat(170); await __big(); await __cam(); await __reps(2); await __big(); const a = __it().sets[0].reps; __it().sets[0].reps = 5; await __t.sleep(800); await __back(); await __t.sleep(800); const n = __n(); await __big(); const b = __it().sets[0].reps; await __t.sleep(800);
    await __back(); await __t.until(() => document.querySelector('#main .sw-rec.live'), 5000); await __reps(1); await __t.until(() => __it().phase === 'rest', 4000); return { a, n, b, c: __it().sets.map(s => s.reps) }; });
  check('B28 the camera counted 2, corrected to 5, then back and done again: still 5; back and one more rep counted: 3', r.a === 2 && r.n === '2' && r.b === 5 && eq(r.c, [3]), r);

  // ---------- 9. 離開訓練畫面的路：「暫停或結束」「全部動作」兩個視窗都寫得出來 ----------
  const wins = () => ev(async () => { const lines = b => { const g = document.createRange(); g.selectNodeContents(b); return new Set([...g.getClientRects()].map(x => Math.round(x.top / 8))).size; }, o = [];
    const first = b => { const n = b.firstChild, g = document.createRange(), top = i => { g.setStart(n, i); g.setEnd(n, i + 1); return g.getBoundingClientRect().top; }; let i = 1; while (i < n.length && top(i) < top(0) + 8) i++; return n.data.slice(0, i); };   // 第一行寫到哪裡
    for (const i of [0, 1]) { document.querySelectorAll('#main .tr-ctl .btn')[i].click(); await __t.until(() => __t.modal(), 3000); await __t.frames(2); const m = __t.modal(); o.push([...m.querySelectorAll('.fr-stop .btn, .fr-out .btn')].map(b => ({ t: b.textContent.trim(), w: Math.round(b.getBoundingClientRect().width), n: lines(b), cut: b.scrollWidth > b.clientWidth + 1, l1: first(b) }))); m.querySelector('.modal-x, .modal-head .btn').click(); await __t.until(() => !__t.modal(), 3000); } return o; });
  const go = (id, l) => ev(async (id, h) => { __id = id; location.hash = h; await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(2); }, id, '#/train/' + id);
  await ev(async () => { await endLog(__log(), nowISO()); }); await start(0); const planId = await ev(async () => { await __big(); __it().setStartedAt -= 20000; await __big(); return __id; });
  const freeId = await ev(async () => { location.hash = '#/'; await __t.sleep(200); startFree(); await __t.until(() => document.querySelector('#main .big-btn') && [...S.logs.values()].some(l => l.status === 'active' && l.free), 4000); __id = [...S.logs.values()].find(l => l.status === 'active' && l.free).id; await __t.frames(2); __it().setStartedAt -= 20000; await __big(); return __id; });
  const seen = {};
  for (const l of ['zh', 'en', 'ja']) {
    if (l !== 'zh') { await ev(l => setLang(l), l).catch(() => {}); await sleep(1500); await p.inject(); await ev(HELP); }
    const T = await ev(() => [$t('先離開，等一下繼續'), $t('結束這次訓練'), $t('結束今天的訓練'), $t('換下一個動作'), $t('剩下的不做了，結束這個動作')]);   // 照課表、休息的時候「暫停或結束」多一顆「結束這個動作」（手機上三顆排成直的）
    for (const w of [360, 390, 1280]) { await p.size(w, w === 1280 ? 800 : 640); await go(freeId); const f = await wins(); await go(planId); seen[l + w] = { T, f, pl: await wins() }; }
  }
  const fits = a => a.every(b => b.n <= 2 && !b.cut), same = (a, b) => Math.abs(a.w - b.w) <= 1, ts = a => a.map(b => b.t);
  check('B29 zh, en, ja at 360, 390, 1280: "暫停或結束" is "先離開，等一下繼續｜結束這次訓練"; "全部動作" has the way out too, under "結束今天的訓練｜換下一個動作" while resting in 直接開始 and beside "結束今天的訓練" with a plan; buttons side by side are the same width, two lines at most (Chinese breaks after the comma), nothing cut off',
    Object.values(seen).every(({ T: [out, end, end2, next, $t3], f, pl }) => eq(ts(f[0]), [end2, next, out]) && eq(ts(f[1]), [out, end]) && eq(ts(pl[0]), [out, end2]) && eq(ts(pl[1]), [out, $t3, end]) && [f[0].slice(0, 2), f[1], pl[0], pl[1], pl[1].slice(1)].every(a => same(a[0], a[1])) && [f, pl].flat().every(fits)) && ['zh360', 'zh390'].every(k => [seen[k].f[1][0], seen[k].pl[0][0]].every(b => b.l1 === '先離開，')), seen);
  r = await ev(async () => { document.querySelector('#main .tr-ctl .btn').click(); await __t.until(() => __t.modal(), 3000); __t.modal().querySelector('.fr-stop .btn').click(); await __t.until(() => document.querySelector('.home > .banner'), 4000); await __t.frames(2); return [__log().status, __t.modal() ? 1 : 0, document.body.classList.contains('in-train')]; });
  check('B30 the one in "全部動作" goes to the training plan with the workout still open', eq(r, ['active', 0, false]), r);
  check('B24 no page errors', p.errs.length === 0, p.errs.slice(0, 5));
  console.log(`\n${pass} passed, ${fail} failed`);
  await p.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });

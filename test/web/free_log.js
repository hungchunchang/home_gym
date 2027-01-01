// 直接開始（D54）：不用先排課表，首頁今天「直接開始」→ 馬上開始第一組，鏡頭邊數邊認動作（深蹲、伏地挺身、硬舉）；
// 認出來左上角「認出來：深蹲」、名稱旁邊「不是這個」，還沒認出來「認動作中」、下面「自己挑動作」；休息畫面「再做一組（深蹲）｜換下一個動作」一樣寬；「結束這次訓練」在左上角「暫停或結束」後面。
// 結束後是一筆沒有課表的紀錄（planned 是 null），沒做的動作不留。偵測身體的點用假的（__poseStub），相機是 Chrome 假的那一組。
//   node test/web/free_log.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡  SHOTS=1 三種語言、三種寬度都截圖
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('free_log');
const FILE = path.join(SITE_DIR, '運動筆記.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };

const HELP = () => {
  const q = s => document.querySelector(s);
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active' && l.free) || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  window.__pose = null; window.__calls = 0;
  window.__end = async () => { q('#main .tr-stop').click(); await __t.until(() => __t.modal(), 3000); await __t.click('結束這次訓練', __t.modal()); await __t.frames(2); };
  /* 「全部動作」那個視窗：每一列寫什麼、有什麼按鈕 */
  window.__menu = async () => { q('#main .tr-ctl .btn').click(); await __t.until(() => __t.modal(), 3000); await __t.frames(2); const m = __t.modal();
    return { all: m.textContent, rows: [...m.querySelectorAll('.fin-row')].map(x => [x.querySelector('strong').textContent, x.querySelector('.badge') ? x.querySelector('.badge').textContent : null, x.querySelector('.muted') ? x.querySelector('.muted').textContent : null, [...x.querySelectorAll('.btn')].map(b => b.textContent.trim()).join()]) }; };
  /* 最上面那一行：按鈕由左到右寫什麼、寬和高低差多少；第幾個動作那幾個字在哪（top＝那一行裡、按鈕的中間；name＝動作名稱那一行，手機） */
  window.__top = () => { const bs = [...document.querySelectorAll('#main .tr-top .btn')], a = bs.map(b => b.getBoundingClientRect()), d = k => Math.max(...a.map(r => r[k])) - Math.min(...a.map(r => r[k])), seen = e => { const r = e && e.getBoundingClientRect(); return r && r.width ? r : null; };
    const r = seen(q('#main .tr-top .tr-prog > b')), at = seen(q('#main .tr-at')), end = a[a.length - 1], back = q('#main .tr-top .tr-back1'), b = back && back.getBoundingClientRect(), stop = q('#main .tr-stop').getBoundingClientRect();
    return { txt: bs.map(b => b.textContent.trim()), order: a.every((r, i) => !i || r.left >= a[i - 1].right), dw: d('width'), dy: d('top'), back: b && [Math.round(b.left), Math.round(b.top)], stop: Math.round(innerWidth - stop.right), label: r ? (a.every(x => r.left >= x.right || r.right <= x.left) && r.top < end.bottom && r.bottom > end.top ? 'top' : 'bad') : at ? 'name' : null,
      cut: bs.some(b => b.scrollWidth > b.clientWidth + 1), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; };
  window.__poseStub = { detect: () => { window.__calls++; return window.__pose; } };
  /* 做出一個人（跟 auto_count.js 一樣）：kind 那個關節彎成 deg 度；深蹲、硬舉是站著的，伏地挺身是橫的 */
  window.__body = (kind, deg, ar) => {
    const v = q('#main .ac-cam video'); ar = ar || (v && v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9);
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, visibility: 0.99 }));
    const put = (i, x, y) => { P[i] = { x, y, visibility: 0.99 }; };
    const th = deg * Math.PI / 180, L = 0.15;
    const bend = (b, dirX, dirY) => ({ x: b.x + L * (dirX * Math.cos(th) - dirY * Math.sin(th)) / ar, y: b.y + L * (dirX * Math.sin(th) + dirY * Math.cos(th)) });
    for (const [k, dx] of [[0, -0.04], [1, 0.04]]) {
      const o = (a) => a + k;
      if (kind === 'squat') {
        const knee = { x: 0.5 + dx, y: 0.65 }; put(o(25), knee.x, knee.y); put(o(27), knee.x, knee.y + L);
        const hip = bend(knee, 0, 1); put(o(23), hip.x, hip.y); put(o(11), hip.x, hip.y - 0.25); put(o(13), hip.x, hip.y - 0.15); put(o(15), hip.x, hip.y - 0.05);
      } else if (kind === 'pushup') {
        const el = { x: 0.5 + dx, y: 0.6 }; put(o(13), el.x, el.y); put(o(15), el.x, el.y + L);
        const sh = bend(el, 0, 1); put(o(11), sh.x, sh.y); put(o(23), sh.x + 0.25 / ar, sh.y); put(o(25), sh.x + 0.4 / ar, sh.y); put(o(27), sh.x + 0.55 / ar, sh.y);
      } else {
        const hip = { x: 0.5 + dx, y: 0.5 }; put(o(23), hip.x, hip.y); put(o(25), hip.x, hip.y + L); put(o(27), hip.x, hip.y + 2 * L);
        const sh = bend(hip, 0, 1); put(o(11), sh.x, sh.y); put(o(13), sh.x, sh.y + 0.1); put(o(15), sh.x, sh.y + 0.2);
      }
    }
    return P;
  };
  window.__tr = () => {
    const it = __it(), tog = q('#main .sw-cnt'), chip = q('#main .ac-chip'), n = q('#main .ac-n'), tg = [...document.querySelectorAll('#main .tr-target')];
    const row = [...document.querySelectorAll('#main .fr-two > .big-btn')];
    return {
      phase: it && it.phase, name: it && it.name, unnamed: it && it.unnamed, guessed: it && it.guessed, reps: it && it.sets.map(s => s.reps), cursor: __log() && __log().cursor,
      top: (q('#main .tr-prog b') || {}).textContent || null, segs: !!q('#main .tr-segs'),
      kicker: (q('#main .tr-kicker') || {}).textContent || null, notit: !!q('#main .tr-notit'), of: !!q('#main .tr-of'),
      targets: tg.map(x => x.textContent.replace(/\s+/g, '')),
      chip: chip ? { text: chip.textContent.trim(), cls: chip.className } : null, n: n && !n.hidden ? n.textContent.trim() : null, view: !!q('#main .ac-view'), badge: !!q('#main .sw-rec.live'),
      tog: tog ? { text: tog.textContent.trim(), cls: tog.className } : null,
      links: [...document.querySelectorAll('#main .tr-links .btn')].map(b => b.textContent.trim()), end: (q('#main .fr-two > .fr-end') || {}).textContent || null,
      title: (q('#main .rest-title') || {}).textContent || null, restB: ((q('#main .rest-card > b') || {}).firstChild || {}).textContent || null,
      row: row.map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width)]),
      rec: q('#main .sw-rec') ? { text: q('#main .sw-rec').textContent.trim(), on: q('#main .sw-rec').getAttribute('aria-checked') === 'true' } : null,
      nm: q('#main .fr-name b') ? q('#main .fr-name b').textContent : null, edit: q('#main .fr-edit') ? q('#main .fr-edit').getAttribute('aria-label') : null, who: q('#main .fr-who') ? q('#main .fr-who').textContent : null,
      clip: !!q('#main .rs-clip video, #main .rs-two video'),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  };
  window.__play = async (kind, degs, ms = 140) => { for (const d of degs) { window.__pose = d == null ? null : __body(kind, d); await __t.sleep(ms); } };
  window.__reps = (n, kind = 'squat') => Array.from({ length: n }, () => kind === 'deadlift' ? [100, 100, 100, 175, 175, 175] : [80, 80, 80, 170, 170, 170]).flat();
  window.__ready = () => __t.until(() => { const v = q('#main .ac-cam video'); return v && v.videoWidth && window.__calls > 2; }, 8000);
};

(async () => {
  const p = await open(FILE, 'free_log', { media: true });
  const { ev } = p;
  await ev(HELP);

  // ---------- 1. 邊數邊認的規則（直接算） ----------
  const rule = await ev(() => {
    const run = (kind, degs, dt = 100) => { const g = poseGuesser(); let t = 0; for (const d of degs) g.push(d == null ? null : __body(kind, d, 16 / 9), t += dt, 16 / 9); return { kind: g.kind, reps: g.reps }; };
    const rep = (a, b, n) => Array.from({ length: n }, () => [a, a, a, b, b, b]).flat();
    const lockF = (() => { const g = poseGuesser(); g.lock = false; let t = 0; for (const d of [170, ...rep(80, 170, 3)]) g.push(__body('squat', d, 16 / 9), t += 100, 16 / 9); return { kind: g.kind, reps: g.reps }; })();
    const lockD = (() => { const g = poseGuesser(); g.lock = 'deadlift'; let t = 0; for (const d of [175, ...rep(100, 175, 2)]) g.push(__body('deadlift', d, 16 / 9), t += 100, 16 / 9); return { kind: g.kind, reps: g.reps }; })();
    return {
      sq1: run('squat', [170, 170, ...rep(80, 170, 1)]), sq3: run('squat', [170, 170, ...rep(80, 170, 3)]),
      pu: run('pushup', [170, 170, ...rep(80, 170, 2)]), dl: run('deadlift', [175, 175, ...rep(100, 175, 2)]),
      still: run('squat', Array(30).fill(170)), none: run('squat', [null, null, null]), lockF, lockD,
    };
  });
  check('G1 squats: not named after one rep; named "squat" after two and keeps counting (3)', rule.sq1.kind === null && rule.sq1.reps === 1 && rule.sq3.kind === 'squat' && rule.sq3.reps === 3, rule);
  check('G2 a body lying flat bending the elbows is a push-up; standing with straight knees bending the hips is a deadlift', rule.pu.kind === 'pushup' && rule.pu.reps === 2 && rule.dl.kind === 'deadlift' && rule.dl.reps === 2, rule);
  const walk = await ev(() => { const g = poseGuesser(); let t = 0; for (const d of [170, 80, 80, 80, 170, 170, 170]) g.push(__body('squat', d, 16 / 9), t += 100, 16 / 9); const a = g.reps; for (let i = 0; i < 20; i++) g.push(null, t += 100, 16 / 9); return [a, g.reps, g.kind]; });
  check('G3b one rep, not named yet, then the person walks out of view (to press the phone): the count stays 1, not back to 0', walk[0] === 1 && walk[1] === 1 && walk[2] === null, walk);
  check('G3 standing still or nobody in view: nothing is named, 0 reps', rule.still.kind === null && rule.still.reps === 0 && rule.none.kind === null, rule);
  check('G4 picked an exercise the camera cannot count: no guessing, no counting; picked deadlift: only deadlifts are counted', rule.lockF.kind === null && rule.lockF.reps === 0 && rule.lockD.reps === 2, rule);

  // ---------- 2. 首頁的入口 ----------
  let r = await ev(async () => {
    await __t.go('#/'); await __t.until(() => document.querySelector('#main .home-head'), 4000);
    const b = [...document.querySelectorAll('#main button')].find(x => /^(直接開始|不照課表，直接開始)$/.test(x.textContent.trim()));
    return { has: !!b, text: b && b.textContent.trim() };
  });
  check('H1 the home page offers "直接開始" for today (a button on a rest day, a link under a planned day)', r.has, r);
  r = await ev(async () => {
    const plans = [...S.plans.keys()]; const keep = new Map(S.schedule); S.schedule.clear();   // 今天沒排：休息日，兩顆一樣寬
    homeSel.date = ymd(); route(); await __t.until(() => document.querySelector('#main .aip-start.eq'), 3000); await __t.frames(2);
    const bs = [...document.querySelectorAll('#main .aip-start.eq > .btn')].map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width)]);
    for (const [k, v] of keep) S.schedule.set(k, v);
    return { bs, plans: plans.length };
  });
  check('H2 a rest day today: "直接開始｜選這一天的課表" (or 排課表 when the plan is used up), same width', r.bs.length >= 2 && r.bs[0][0] === '直接開始' && r.bs.every(b => Math.abs(b[1] - r.bs[0][1]) <= 1), r);

  // ---------- 3. 直接開始：做的時候只數、只錄；做完這一組才問是哪個動作 ----------
  /* 數動作的程式還在下載、啟動：右上角寫「準備中」，下數寫「—」，不寫 0（那時候做的不會算）；看到第一格畫面才換成數字 */
  r = await ev(async () => {
    const stub = window.__poseStub, was = poseOn; let ok; poseOn = false; window.__poseStub = null; const src = window.__poseSrc; posePromise = new Promise(f => { ok = f; });
    const see = () => { const w = document.querySelector('#main .ac-wait'), n = document.querySelector('#main .ac-n'); return [w && !w.hidden ? w.textContent : null, n && !n.hidden ? n.textContent : null, document.querySelector('#main .tr-target b').textContent]; };
    window.__pose = __body('squat', 170); startFree(); await __t.until(() => { const v = document.querySelector('#main .ac-cam video'); return v && v.videoWidth; }, 8000); await __t.sleep(400); const before = see();
    ok(stub); await __t.until(() => !document.querySelector('#main .ac-n').hidden, 4000).catch(() => {}); await __t.frames(2); const after = see(); window.__poseStub = stub; posePromise = null; window.__poseSrc = src;
    await __t.click('按錯了，取消這一組'); await __t.until(() => location.hash === '#/' || location.hash === '', 3000); return { before, after, was, on: poseOn, left: !!__log() };
  });
  check('F0 while the counting model is still loading the camera view says "準備中" and the reps read "—" instead of 0; once it has looked at the first frame the numbers appear', JSON.stringify(r.before) === JSON.stringify(['準備中', null, '—']) && JSON.stringify(r.after) === JSON.stringify([null, '0', '0']) && r.on && !r.left, r);
  /* 鏡頭看了一陣子一下都沒數到（彎舉、站著不動）：不要一直寫 0。第三十一輪有人以為會記成 0 下，還沒做完就離開了 */
  r = await ev(async () => {
    const see = () => { const w = document.querySelector('#main .ac-wait'), n = document.querySelector('#main .ac-n'); return [w && !w.hidden ? w.textContent : null, n && !n.hidden ? n.textContent : null, document.querySelector('#main .tr-target b').textContent]; };
    const was = NO_COUNT.ms, o = { was }; NO_COUNT.ms = 900; window.__pose = __body('squat', 170); startFree(); await __t.until(() => { const n = document.querySelector('#main .ac-n'); return n && !n.hidden; }, 8000); o.first = see();
    await __t.until(() => see()[0], 4000).catch(() => {}); o.none = see(); const w = document.querySelector('#main .ac-wait').getBoundingClientRect(), v = document.querySelector('#main .ac-view').getBoundingClientRect(); o.inside = w.left >= v.left && w.right <= v.right && w.height < 60;
    await __play('squat', __reps(2)); await __t.frames(2); o.counted = see(); NO_COUNT.ms = was;
    await __t.click('按錯了，取消這一組'); await __t.until(() => location.hash === '#/' || location.hash === '', 3000); return { ...o, left: !!__log() };
  });
  check('F0b nothing counted for a while: the "0" turns into "做完再填" and "—"; as soon as something is counted the numbers are back', r.was === 12000 && JSON.stringify(r.first) === JSON.stringify([null, '0', '0']) && JSON.stringify(r.none) === JSON.stringify(['做完再填', null, '—']) && r.inside && r.counted[0] === null && +r.counted[1] >= 1 && r.counted[1] === r.counted[2] && !r.left, r);
  r = await ev(async () => {
    window.__pose = __body('squat', 170);
    await __t.click('直接開始'); await __t.until(() => __it() && document.querySelector('#main .ac-view'), 8000); await __ready();
    await __t.until(() => document.querySelector('#main .sw-rec.live'), 4000).catch(() => {}); await __t.sleep(200); return { ...__tr(), set: S.settings.camRec };
  });
  check('F1 "直接開始" starts set 1 at once: "第 1 個動作" where the name goes (not a second time at the top), no progress bar, no name and nothing to rename, no "共 N 組", the whole frame is the camera with 0, two switches "自動計次" and "錄影", both on; it records by default (the "錄影" switch blinks)',
    r.phase === 'set' && r.unnamed === 1 && !r.top && !r.segs && r.kicker === '第 1 個動作' && !r.notit && !r.of && !r.chip && r.n === '0' && r.tog && r.tog.text === '自動計次' && / on/.test(r.tog.cls) && r.badge && r.rec && r.rec.text === '錄影' && r.rec.on && r.over === 0, r);
  check('F2 below the big button only "按錯了，取消這一組"; the targets read "0 下" and "重量 — 公斤"', JSON.stringify(r.links) === JSON.stringify(['按錯了，取消這一組']) && r.targets[0] === '0下' && /^重量—/.test(r.targets[1]), r);
  r = await ev(async () => { await __play('squat', __reps(1)); return __tr(); });
  check('F3 one squat: both counters read 1', r.unnamed && r.n === '1' && r.targets[0] === '1下', r);
  r = await ev(async () => { await __play('squat', __reps(1)); await __t.until(() => __it().guess, 3000); await __t.frames(2); return { ...__tr(), guess: __it().guess, modal: !!__t.modal() }; });
  check('F4 the second squat: the camera has a guess (squat) but the screen does not change while doing the set — still no name, nothing to press, counting 2',
    r.phase === 'set' && r.unnamed === 1 && r.guess === 'squat' && r.kicker === '第 1 個動作' && !r.chip && !r.notit && !r.modal && r.n === '2' && JSON.stringify(r.links) === JSON.stringify(['按錯了，取消這一組']), r);
  r = await ev(async () => { await __play('squat', __reps(1)); window.__pose = null; await __t.sleep(4500); const mid = { phase: __it().phase, n: __tr().n };
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => document.querySelector('#main .rs-clip video, #main .rs-two video'), 4000).catch(() => {}); await __t.frames(2); return { ...__tr(), mid }; });
  check('F5 one more, then standing still or walking out of view for 4.5 s does not end the set (still counting 3); "做完這一組" ends it with the 3 counted reps',
    r.mid.phase === 'set' && r.mid.n === '3' && r.phase === 'rest' && JSON.stringify(r.reps) === '[3]' && r.restB === '鏡頭數到這一組做了', r);
  r = await ev(async () => { await __t.until(() => !__it().unnamed, 3000); await __t.until(() => __it().sets[0].videoId, 5000).catch(() => {}); await __t.frames(3);
    const it = __it(), v = S.videos.get(it.sets[0].videoId); return { ...__tr(), vid: v ? [v.exerciseId === it.exerciseId, v.logId === __log().id, v.source] : null }; });
  check('F5a finishing the set fills in the camera\'s guess: on the rest screen the name (a squat exercise of mine) has a pencil button beside it, the title is "第 1 組做完了", the set just recorded plays and is saved on that exercise',
    !r.unnamed && r.guessed === 'squat' && /深蹲|squat/i.test(r.name) && r.nm === r.name && r.edit === '改動作名稱' && r.title === '第 1 組做完了' && r.clip && r.vid && r.vid[0] && r.vid[1] && r.vid[2] === 'camera' && r.over === 0, r);
  check('F6 two buttons of the same width: "再做一組" with the name on a line of its own｜"換下一個動作"; under them only "暫停或結束" (people who wanted to stop looked here and kept pressing "換下一個動作"), "結束這次訓練" is behind it',
    r.row.length === 2 && r.row[0][0] === '再做一組' + r.name && r.row[1][0] === '換下一個動作' && Math.abs(r.row[0][1] - r.row[1][1]) <= 1 && !r.links.length && r.end === '暫停或結束', r);
  r = await ev(async () => { const e = document.querySelector('#main .fr-end'), b = e.getBoundingClientRect(), bs = [...document.querySelectorAll('#main .fr-two > .big-btn')].map(x => x.getBoundingClientRect()), o = { under: bs.every(x => x.bottom <= b.top + 1), seen: b.bottom <= innerHeight };
    e.click(); await __t.until(() => __t.modal(), 3000); const m = __t.modal(); o.title = m.querySelector('h2').textContent; o.acts = [...m.querySelectorAll('.fr-stop .btn')].map(x => x.textContent.trim()); m.querySelector('.modal-x').click(); await __t.frames(2); o.phase = __it().phase; return o; });
  check('F6e it is right under the two buttons, on the screen, and asks the same as the one at the top right: 先離開，等一下繼續｜結束這次訓練; closing it stays on the rest screen', r.under && r.seen && r.title === '暫停或結束' && r.acts.join('|') === '先離開，等一下繼續|結束這次訓練' && r.phase === 'rest', r);
  r = await ev(async () => {
    const vis = e => !!e && e.checkVisibility({ visibilityProperty: true }), q = x => document.querySelector(x);
    const acts0 = vis(q('#main .rs-acts')), open = q('#main .rs-open'); open.click(); await __t.until(() => __t.modal(), 3000); await __t.frames(2);
    let m = __t.modal(); const vm = { title: m.querySelector('.modal-head h2').textContent, btns: [...m.querySelectorAll('.rs-acts .btn')].filter(vis).map(b => b.textContent.trim()), video: !!m.querySelector('video'), openHid: !vis(m.querySelector('.rs-open')) };
    m.querySelector('.modal-x').click(); await __t.frames(3); const back = !!q('#main .vp-compact video') && !vis(q('#main .rs-acts'));
    const nb = [...document.querySelectorAll('#main .nt-quick .btn')].map(b => b.textContent.trim()); q('#main .nt-quick .btn').click(); await __t.until(() => __t.modal(), 3000); m = __t.modal();
    const note = { ta: !!m.querySelector('textarea'), say: (m.querySelector('.nt-say') || {}).textContent }; await __t.click('取消', m); await __t.frames(2);
    const it = __it(), t0 = it.restTotal, e0 = it.restEndsAt, adj = [...document.querySelectorAll('#main .fr-adj')];
    adj[1].click(); await __t.frames(2); const up = [it.restTotal, Math.round((it.restEndsAt - e0) / 1000), S.settings.freeRest, it.planned.restSec];
    adj[0].click(); adj[0].click(); await __t.frames(2); const down = [it.restTotal, S.settings.freeRest];
    adj[1].click(); await __t.frames(2);
    return { acts0, vm, back, nb, note, t0, up, down, labels: adj.map(b => b.getAttribute('aria-label')), end: it.restTotal, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  });
  check('F6a the clip has no row of buttons under it: "看影片" opens a window with the clip and 和上次比｜慢動作｜刪掉 (no 留下); closing puts the clip back',
    !r.acts0 && /第 1 組/.test(r.vm.title) && r.vm.video && JSON.stringify(r.vm.btns) === JSON.stringify(['和上次比', '慢動作', '刪掉']) && r.vm.openHid && r.back, r);
  check('F6b one note button "加筆記": the window has the text box and "用說的"', JSON.stringify(r.nb) === JSON.stringify(['加筆記']) && r.note.ta && r.note.say === '用說的', r);
  check('F6c − and + beside the countdown change the rest by 15 s and are remembered as the rest for "直接開始"',
    r.t0 === 90 && JSON.stringify(r.up) === '[105,15,105,105]' && JSON.stringify(r.down) === '[75,75]' && r.end === 90 && r.labels[0] === '少休息 15 秒' && r.labels[1] === '多休息 15 秒' && r.over === 0, r);
  await p.shot(path.join(OUT, 'rest-1728.png'));
  r = await ev(async () => { const it = __it(); it.restEndsAt = Date.now() + 600; await __t.sleep(1500); return __tr(); });
  check('F7 when the rest runs out it does not start a set by itself', r.phase === 'rest', r);

  // 第 2 組：再一組深蹲，沒數到就自己按「做完這一組」→ 照上一組的下數；「不錄影」之後這一組不錄
  r = await ev(async () => {
    window.__pose = null; document.querySelector('#main .fr-two > .big-btn').click(); await __t.until(() => __it().phase === 'set' && document.querySelector('#main .ac-view'), 6000); await __t.sleep(300);
    const mid = __tr(); document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(2); return { mid, ...__tr() };
  });
  check('F8 "再一組": set 2 shows the name above (nothing to rename); pressing "做完這一組" with nothing counted keeps the last reps (3)', r.mid.phase === 'set' && r.mid.kicker === r.name && !r.mid.notit && JSON.stringify(r.reps) === '[3,3]' && r.phase === 'rest', r);
  r = await ev(async () => {
    document.querySelector('#main .fr-two > .big-btn').click(); await __t.until(() => document.querySelector('#main .sw-rec.live'), 6000);
    document.querySelector('#main .sw-rec').click(); await __t.frames(3); const off = { ...__tr(), set: S.settings.camRec };
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.sleep(600);
    document.querySelector('#main .fr-two > .big-btn').click(); await __t.until(() => __it().phase === 'set' && document.querySelector('#main .ac-view'), 6000); await __t.sleep(500); const next = __tr();
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.sleep(400); const n4 = __it().sets.length, v4 = __it().sets[3].videoId || null, clip4 = __tr().clip;
    S.settings.camRec = true; saveSettings();
    return { off, next, n4, v4, clip4 };
  });
  check('F9 the "錄影" switch turns recording off without closing the camera or the counting (remembered in settings): the switch is off; the next set is counted but not recorded',
    r.off.view && !r.off.badge && r.off.rec && r.off.rec.text === '錄影' && !r.off.rec.on && / on/.test(r.off.tog.cls) && r.off.set === false && r.next.view && !r.next.badge && r.next.n === '0' && r.n4 === 4 && !r.v4 && !r.clip4, r);

  // ---------- 4. 換下一個動作、做完才挑 ----------
  r = await ev(async () => { window.__pose = __body('squat', 170); await __t.click('換下一個動作'); await __t.until(() => __log().cursor === 1 && document.querySelector('#main .ac-view'), 6000); await __t.frames(2); return __tr(); });
  check('P1 "換下一個動作": exercise 2 starts set 1 at once, unknown again (未辨識的動作 1 inside)', r.cursor === 1 && !r.top && r.phase === 'set' && r.unnamed === 1 && r.kicker === '第 2 個動作', r);
  r = await ev(async () => { const m = await __menu(); __t.modal().querySelector('.modal-x').click(); await __t.frames(2); return { m, first: __log().items[0].name, ...__tr() }; });
  check('P1b "全部動作" lists what was done and the exercise being done now as "第 2 個動作" (not "未辨識的動作 1", no "0 組 × 0 下") with a "選動作" button; closing it leaves the set running and unnamed',
    JSON.stringify(r.m.rows.map(x => [x[0], x[1], x[3]])) === JSON.stringify([['1. ' + r.first, null, ''], ['第 2 個動作', '現在在這裡', '選動作']]) && /^做了 4 組/.test(r.m.rows[0][2]) && r.m.rows[1][2] === null && !/未辨識|0 組|換下一個動作/.test(r.m.all) && r.phase === 'set' && r.unnamed === 1, r);
  r = await ev(async () => {
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(3); const rest = __tr();
    const menu = (await __menu()).rows; __t.modal().querySelector('.modal-x').click(); await __t.frames(2);
    document.querySelector('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); const m = __t.modal();
    const mtitle = (m.querySelector('.modal-head h2') || {}).textContent; const also = !!m.querySelector('.rn-also');
    const inp = m.querySelector('input[type=search]'); inp.value = '划船'; inp.dispatchEvent(new Event('input')); await __t.frames(2);
    const pick = [...m.querySelectorAll('.pick-it')].find(b => !b.classList.contains('pick-new')); const want = pick.querySelector('b').textContent; pick.click();
    await __t.until(() => !__it().unnamed, 3000); await __t.until(() => __it().sets[0].videoId, 5000).catch(() => {}); await __t.frames(3); return { ...__tr(), rest, menu, mtitle, also, want, vid: !!__it().sets[0].videoId };
  });
  check('P1c on the rest screen of a set without a name, "全部動作" says how much was done and the button is "改名稱" (naming what was done), not "選動作" (choosing what to do)', JSON.stringify(r.menu[1]) === JSON.stringify(['第 2 個動作', '現在在這裡', r.menu[1][2], '改名稱']) && /^做了 1 組/.test(r.menu[1][2]), r.menu);
  check('P2 nothing guessed: where the name goes, the rest screen asks "剛剛做的是哪個動作？" (one button, no name and no separate pencil); the picker (my exercises and the catalog) is titled "剛剛做的是哪個動作" (a set already done, not the next one) without the "一起改" list; picking a row names this exercise (not guessed) and saves its recording',
    r.rest.who === '剛剛做的是哪個動作？' && !r.rest.nm && !r.rest.edit && r.edit === '改動作名稱' && !r.who && r.mtitle === '剛剛做的是哪個動作' && !r.also && r.name === r.want && !r.unnamed && !r.guessed && r.nm === r.want && r.vid && r.phase === 'rest', r);
  r = await ev(async () => { document.querySelector('#main .fr-two > .big-btn').click(); await __t.until(() => __it().phase === 'set' && document.querySelector('#main .ac-view'), 6000); await __ready(); await __play('squat', __reps(2)); return { ...__tr(), guess: __it().guess || null }; });
  check('P3 after picking an exercise the camera cannot count, squatting does not rename it or count', r.name !== '深蹲' && !r.guessed && !r.guess && r.n === '0', r);

  // 自動計次關掉 → 鏡頭還在（還要錄影），只是不數；錄影也關掉 → 鏡頭關了；再打開
  r = await ev(async () => { document.querySelector('#main .sw-cnt').click(); await __t.frames(3); const off = { ...__tr(), set: S.settings.freeCam };
    document.querySelector('#main .sw-rec').click(); await __t.frames(3); const none = __tr();
    document.querySelector('#main .sw-rec').click(); await __t.until(() => document.querySelector('#main .ac-view'), 6000); await __t.frames(2); const recOnly = __tr();
    document.querySelector('#main .sw-cnt').click(); await __t.until(() => document.querySelector('#main .ac-n'), 6000); await __t.frames(2); return { off, none, recOnly, on: __tr(), set: S.settings.freeCam }; });
  check('P4 the two switches are independent: "自動計次" off keeps the camera (still recording) without the count; "錄影" off too closes the camera; each comes back by itself (remembered in settings)',
    r.off.view && r.off.n === null && r.off.set === false && !/ on/.test(r.off.tog.cls) && r.off.rec.on && !r.none.view && !r.none.rec.on && r.recOnly.view && r.recOnly.n === null && r.recOnly.rec.on && r.on.view && r.on.n !== null && r.set === true, r);

  // ---------- 5. 結束 ----------
  r = await ev(async () => {
    window.__pose = null; document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000);
    await __menu(); const foot = [...__t.modal().querySelectorAll('.fr-stop .btn')].map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width), Math.round(b.getBoundingClientRect().top)]);   // 這次從「全部動作」換
    await __t.click('換下一個動作', __t.modal()); await __t.until(() => __log().cursor === 2 && document.querySelector('#main .sw-rec.live'), 6000); const closed = !__t.modal(); await __t.sleep(1200);
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => document.querySelector('#main .rs-clip video'), 4000).catch(() => {});
    const l = __log(); await __end(); await __t.until(() => __t.modal(), 3000).catch(() => {}); const m = __t.modal(), asked = m ? (m.querySelector('.modal-head h2') || {}).textContent : null;
    if (m) await __t.click('取消', m);
    await __t.until(() => l.status === 'done' && document.querySelector('#main .page-head'), 4000); await __t.frames(2);
    await __t.until(() => l.items[2].videoIds.length, 4000); await __t.frames(3); return { foot, closed, asked, rec: l.items[2].videoIds.map(id => (S.videos.get(id) || {}).exerciseId), see: [...document.querySelectorAll('.fin-row')].map(x => [...x.querySelectorAll('.btn')].filter(b => /^看影片/.test(b.textContent.trim())).length), status: l.status, n: l.items.length, planned: l.items.map(i => i.planned), unnamed: l.items.map(i => !!i.unnamed), free: l.free, planId: l.planId, sets: l.items.map(i => i.sets.length), h1: (document.querySelector('#main h1') || {}).textContent };
  });
  check('P5 on the rest screen "全部動作" also has "換下一個動作" (beside "結束今天的訓練", the same width, one row): it closes the list and starts exercise 3; people looking for the next exercise open this list first',
    JSON.stringify(r.foot.map(x => x[0])) === JSON.stringify(['結束今天的訓練', '換下一個動作']) && Math.abs(r.foot[0][1] - r.foot[1][1]) <= 1 && r.foot[0][2] === r.foot[1][2] && r.closed && r.n === 3, r);
  check('E1 "結束這次訓練" with the last exercise unnamed and recorded asks once which exercise it was; cancelling still saves the record without a plan: 3 exercises (the third unnamed for renaming later, its recording kept with it), planned is null, finish page shown',
    r.asked === '剛剛做的是哪個動作' && JSON.stringify(r.rec) === '["free-unknown"]' && r.see[2] === 1 && r.status === 'done' && r.n === 3 && r.planned.every(x => x === null) && JSON.stringify(r.unnamed) === '[false,false,true]' && r.free && r.planId === null && JSON.stringify(r.sets) === '[4,2,1]' && r.h1 === '訓練完成，辛苦了！', r);

  r = await ev(async () => {
    await __t.go('#/'); homeSel.date = ymd(); route(); await __t.frames(2);
    startFree(); await __t.until(() => __log() && document.querySelector('#main .tr-panel .big-btn'), 4000); const id = __log().id;
    await __t.click('按錯了，取消這一組'); await __t.until(() => location.hash === '#/' || location.hash === '', 3000);
    return { gone: !S.logs.has(id), hash: location.hash };
  });
  check('E2 "按錯了，取消這一組" on the very first set cancels the whole thing (no record left) and goes home', r.gone && (r.hash === '#/' || r.hash === ''), r);
  /* 收掉的時候存檔慢（0.7 秒）：計時器還在跑，可是那一次已經沒有動作了，不可以出錯 */
  const errs0 = p.errs.length;
  r = await ev(async () => {
    startFree(); await __t.until(() => __log() && document.querySelector('#main .tr-panel .big-btn'), 4000); const id = __log().id, del = DB.del;
    DB.del = async (...a) => { await __t.sleep(700); return del(...a); };
    await __t.click('按錯了，取消這一組'); await __t.until(() => location.hash === '#/' || location.hash === '', 4000); DB.del = del;
    return { gone: !S.logs.has(id) };
  });
  check('E2b the same while saving takes 0.7 s: the timer keeps running with no exercise left and nothing throws', r.gone && p.errs.length === errs0, p.errs.slice(errs0, errs0 + 2));

  // 忘了按「結束這次訓練」：回首頁看得到還沒結束的那一次做了什麼；放著 3 小時自己收好；隔天按「直接開始」是新的一筆，不會接著記到昨天
  r = await ev(async () => {
    const H = 3600000, name = '深蹲', set = t => ({ startedAt: new Date(t - 30000).toISOString(), endedAt: new Date(t).toISOString(), reps: 8, durationSec: null, weightKg: 0 });
    const mk = (id, ago, n) => { const t0 = Date.now() - ago, ex = [...S.exercises.values()].find(e => e.name === name) || [...S.exercises.values()].find(e => !e.follow), l = { id, planId: null, sessionId: null, free: true, planTitle: '', sessionTitle: '直接開始', date: ymd(new Date(t0)), startedAt: new Date(t0 - 10 * 60000).toISOString(), endedAt: null, status: 'active', note: '', cursor: 0,
      items: [{ ...freeItem({ items: [] }), exerciseId: ex.id, name: exName(ex.id), unnamed: false, phase: 'rest', startedAt: new Date(t0 - 10 * 60000).toISOString(), sets: Array.from({ length: n }, (_, k) => set(t0 - (n - 1 - k) * 60000)) }] }; S.logs.set(id, l); return [l, exName(ex.id)]; };
    const banner = async () => { homeSel.date = ymd(); await __t.go('#/settings'); await __t.go('#/'); await __t.frames(3); const b = document.querySelector('#main .banner'); return b ? { t: b.querySelector('strong').textContent, s: b.querySelector('strong').nextSibling.textContent, btns: [...b.querySelectorAll('.btn')].map(x => x.textContent.trim()) } : null; };
    const o = {}; let [a, nm] = mk('idle-a', 1 * H, 2); o.nm = nm; o.near = await banner(); o.nearSt = a.status;
    a.items[0].unnamed = 1; o.noname = (await banner()).s; a.items[0].unnamed = false;
    a.pausedAt = null; a.startedAt = new Date(Date.now() - 5 * H).toISOString(); a.items[0].startedAt = a.startedAt; a.items[0].sets.forEach((x, k) => { x.endedAt = new Date(Date.now() - 4 * H + k * 60000).toISOString(); }); o.wantEnd = a.items[0].sets[1].endedAt;
    a.pausedAt = new Date(Date.now() - 1 * H).toISOString(); await banner(); o.paused = a.status;   // 一小時前才按「先離開，等一下繼續」：還留著
    a.pausedAt = null; o.gone = await banner(); o.a = [a.status, a.endedAt === o.wantEnd, a.items.length, a.items[0].sets.length, a.items[0].planned];
    const [b] = mk('idle-b', 20 * H, 1); homeSel.date = ymd(); startFree(); await __t.until(() => __log() && __log().id !== 'idle-b' && document.querySelector('#main .tr-panel .big-btn'), 4000);
    o.b = [b.status, __log().id !== b.id, __log().date === ymd()]; const id = __log().id; await __t.click('按錯了，取消這一組'); await __t.until(() => location.hash === '#/' || location.hash === '', 3000); o.clean = !S.logs.has(id);
    for (const x of ['idle-a', 'idle-b']) S.logs.delete(x); return o;
  });
  check('E2b an unfinished "直接開始" on the home page: "有一次訓練還沒結束", the day and what was done so far (an exercise without a name: "第 1 個動作 2 組", as on the training screen), 結束這次訓練｜繼續訓練',
    r.nearSt === 'active' && r.noname.endsWith('　第 1 個動作 2 組') && r.near && r.near.t === '有一次訓練還沒結束' && r.near.s.endsWith('　' + r.nm + ' 2 組') && JSON.stringify(r.near.btns) === JSON.stringify(['結束這次訓練', '繼續訓練']), r);
  check('E2c left alone for 3 hours it ends by itself, at the time of the last set, with every set kept; 先離開，等一下繼續 starts the 3 hours again', r.paused === 'active' && r.gone === null && JSON.stringify(r.a) === '["done",true,1,2,null]', r);
  check('E2d 直接開始 the next day starts a new record of today instead of adding to yesterday\'s', JSON.stringify(r.b) === '["done",true,true]' && r.clean, r);

  // 動作名稱自己打：清單裡沒有一模一樣的，第一格就是「用這個名稱」，按 Enter 也可以
  r = await ev(async () => {
    startFree(); await __t.until(() => __log() && document.querySelector('#main .tr-panel .big-btn'), 4000);
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest' && document.querySelector('#main .fr-who'), 3000);
    document.querySelector('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); const m = __t.modal();
    const inp = m.querySelector('input[type=search]'), type = async v => { inp.value = v; inp.dispatchEvent(new Event('input')); await __t.frames(2); };
    const first = () => { const b = m.querySelector('.pick-grid .pick-it'); return b ? [b.classList.contains('pick-new'), b.querySelector('b').textContent, (b.querySelector(':scope > span') || {}).textContent] : null; };
    const exName = [...S.exercises.values()].find(e => !e.follow).name;
    await type(exName.toUpperCase()); const same = first();
    await type('阿嬤的毛巾操'); const own = first(), nEx = S.exercises.size;
    inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    await __t.until(() => !__it().unnamed, 3000); await __t.frames(3);
    const ex = S.exercises.get(__it().exerciseId);
    return { same, own, added: S.exercises.size - nEx, name: __it().name, ex: ex && [ex.name, ex.bodyParts.length, /^custom-/.test(ex.id)], modal: !!__t.modal(), ...__tr() };
  });
  check('E3 the picker takes a typed name: an exercise already in my list by that exact name has no extra row; a new name is the first row "用這個名稱", Enter adds it to my exercises and names this exercise',
    r.same && !r.same[0] && r.own && r.own[0] && r.own[1] === '阿嬤的毛巾操' && r.own[2] === '用這個名稱' && r.added === 1 && r.name === '阿嬤的毛巾操' && r.ex && r.ex[0] === '阿嬤的毛巾操' && r.ex[2] && !r.modal && r.nm === '阿嬤的毛巾操', r);
  await ev(async () => { const l = __log(); await __end(); await __t.until(() => l.status === 'done', 4000); });

  // 做到一半先選是哪個動作（全部動作 → 選動作）：同一組接著做，鏡頭和錄影不斷，只數選的那一種；做完影片存在那個動作
  r = await ev(async () => {
    window.__pose = __body('squat', 170); startFree(); await __t.until(() => document.querySelector('#main .sw-rec.live'), 8000); await __ready(); await __play('squat', __reps(1));
    const at = __it().setStartedAt, before = __tr(); await __menu(); [...__t.modal().querySelectorAll('.fin-row .btn')].pop().click(); await __t.sleep(300); const m = __t.modal(), title = m.querySelector('.modal-head h2').textContent;
    const inp = m.querySelector('input[type=search]'); inp.value = '伏地挺身'; inp.dispatchEvent(new Event('input')); await __t.frames(2); const pick = [...m.querySelectorAll('.pick-it')].find(b => !b.classList.contains('pick-new') && /伏地挺身/.test(b.textContent)), want = pick.querySelector('b').textContent; pick.click();
    await __t.until(() => !__it().unnamed && !__t.modal(), 3000); await __t.sleep(400); const mid = { ...__tr(), same: __it().setStartedAt === at };
    await __play('squat', __reps(2)); const sq = __tr().n; await __play('pushup', [170, 170, ...__reps(3)]); const pu = __tr().n;
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => __it().sets[0].videoId, 5000).catch(() => {}); await __t.frames(3);
    const v = S.videos.get(__it().sets[0].videoId), end = __tr(), l = __log(), o = { before, title, want, mid, sq, pu, end, vid: v ? v.exerciseId === __it().exerciseId : null, menu: (await __menu()).rows };
    __t.modal().querySelector('.modal-x').click(); await __t.frames(2); await __end(); await __t.until(() => l.status === 'done', 4000); S.logs.delete(l.id); return o;
  });
  check('E3b choosing the exercise during the set ("全部動作" → "選動作"): the same set goes on with the camera and the recording, the name appears on the screen, only that exercise is counted from then on, and the recording is saved on it',
    r.before.unnamed === 1 && r.title === '這一組是哪個動作' && r.mid.same && r.mid.phase === 'set' && r.mid.name === r.want && r.mid.kicker === r.want && r.mid.top === '第 1 個動作' && r.mid.view && r.mid.badge && r.sq === r.mid.n && Number(r.pu) - Number(r.sq) === 3 && r.end.phase === 'rest' && r.end.nm === r.want && r.vid === true && r.menu.length === 1 && r.menu[0][0] === '1. ' + r.want && r.menu[0][3] === '', r);

  // 第 1 組鏡頭沒認出來（還沒準備好、角度不對）、第 2 組認出來了：休息畫面問一次第 1 組是不是同一個動作。
  // 本來不問、直接算成同一個：新手測試有兩輪 16 位裡 15 位做了兩個動作，紀錄上只剩一個
  const twoSets = () => ev(async () => {
    const q = x => document.querySelector(x), done = async () => { q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); };
    window.__pose = null; startFree(); await __t.until(() => q('#main .sw-rec.live'), 8000); await __t.sleep(700); await done(); await __t.sleep(500); const one = { who: __tr().who, ask: !!q('#main .fr-ask') };
    q('#main .fr-two > .big-btn').click(); await __t.until(() => __it().phase === 'set' && q('#main .sw-rec.live'), 8000); await __ready(); await __play('pushup', [170, 170, ...__reps(3)]); await done(); await __t.until(() => !__it().unnamed, 4000); await __t.sleep(700);
    const a = q('#main .fr-ask'); return { one, ...__tr(), ask: a && [a.querySelector('span').textContent, ...[...a.querySelectorAll('.btn')].map(b => b.textContent)], w: a && [...a.querySelectorAll('.btn')].map(b => Math.round(b.getBoundingClientRect().width)), tall: document.documentElement.scrollHeight - innerHeight, saved: __it().videoIds.length };
  });
  const what = () => ev(async () => { await __t.sleep(500); const l = __log(); return { items: l.items.map(x => [x.name, x.unnamed || 0, x.sets.map(y => y.reps), x.sets.map(y => { const v = S.videos.get(y.videoId); return !!v && v.exerciseId === x.exerciseId; }), x.videoIds.length, x.done, x.asks || 0]), cursor: l.cursor, phase: __it().phase, ask: !!document.querySelector('#main .fr-ask'), title: __tr().title, modal: !!__t.modal() }; });
  const drop = () => ev(async () => { const l = __log(); await __end(); await __t.until(() => l.status === 'done', 4000); const o = l.items.map(x => 'asks' in x); S.logs.delete(l.id); return o; });
  await p.size(390, 664);
  r = await twoSets(); const PU = r.name;   // 鏡頭認出來的那個動作（範例資料裡是「推牆伏地挺身」）
  check('E3d set 1 not recognised, set 2 recognised (a push-up): the rest screen asks "第 1 組也是「…伏地挺身」嗎？" 是｜不是 (same width); nothing to ask after set 1; still no scrolling on a small phone (390×664)',
    r.one.who === '剛剛做的是哪個動作？' && !r.one.ask && /伏地挺身/.test(PU) && r.nm === PU && JSON.stringify(r.ask) === JSON.stringify([`第 1 組也是「${PU}」嗎？`, '是', '不是']) && r.w[0] === r.w[1] && r.tall === 0 && r.over === 0, r);
  r = await ev(async () => { const no = () => [...document.querySelectorAll('#main .fr-ask .btn')].pop().click(); no(); await __t.until(() => __t.modal(), 3000); const t = __t.modal().querySelector('h2').textContent; await __t.click('取消', __t.modal()); await __t.frames(3);
    const kept = [!!document.querySelector('#main .fr-ask'), __log().items.length, __it().sets.length]; no(); await __t.until(() => __t.modal(), 3000); const m = __t.modal(), i = m.querySelector('input[type=search]'); i.value = '徒手深蹲'; i.dispatchEvent(new Event('input')); await __t.frames(2);
    [...m.querySelectorAll('.pick-it')].find(b => b.querySelector('b').textContent === '徒手深蹲' && !b.classList.contains('pick-new')).click(); await __t.until(() => !__t.modal(), 3000); return { t, kept }; });
  let w2 = await what();
  check('E3e "不是" asks "第 1 組是哪個動作" (closing it changes nothing, it is asked again); picking one makes two exercises, each with its own set and its own recording; the rest screen goes on with the second one, set 1',
    r.t === '第 1 組是哪個動作' && JSON.stringify(r.kept) === '[true,1,2]' && JSON.stringify(w2.items) === JSON.stringify([['徒手深蹲', 0, [0], [true], 1, true, 0], [PU, 0, [3], [true], 1, false, 0]]) && w2.cursor === 1 && w2.phase === 'rest' && !w2.ask && w2.title === '第 1 組做完了', { r, w2 });
  r = await ev(async PU => { document.querySelector('#main .fr-edit').click(); await __t.until(() => __t.modal(), 3000); const m = __t.modal(), row = () => { const b = m.querySelector('.pick-it'); return [b.querySelector('b').textContent, b.querySelector(':scope > span').textContent, b.classList.contains('on')]; }, first = row(), i = m.querySelector('input[type=search]');
    i.value = PU; i.dispatchEvent(new Event('input')); await __t.frames(2); const typed = row(), n = S.exercises.size; m.querySelector('.pick-it').click(); await __t.until(() => !__t.modal(), 3000); return { first, typed, same: S.exercises.size === n, nm: __it().name, guessed: __it().guessed }; }, PU);
  check('E3f the pencil: the exercise it is now leads the list, marked "現在是這個", also when its own name is typed (it used to be missing, and people added it a second time); pressing it just closes the window',
    JSON.stringify(r.first) === JSON.stringify([PU, '現在是這個', true]) && JSON.stringify(r.typed) === JSON.stringify(r.first) && r.same && r.nm === PU && r.guessed === 'pushup', r);
  r = await ev(async () => { document.querySelector('#main .tr-back1').click(); await __t.until(() => __it().phase === 'set', 3000); await __t.sleep(300); return { items: __log().items.map(x => [x.name, x.sets.length]), cursor: __log().cursor }; });
  check('E3g "回到上一步" after that goes back into the push-up set; the squat set stays', JSON.stringify(r) === JSON.stringify({ items: [['徒手深蹲', 1], [PU, 0]], cursor: 1 }), r);
  await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); }); let ends = await drop();
  r = await twoSets(); await ev(() => document.querySelector('#main .fr-ask .btn').click()); w2 = await what();
  check('E3h "是" keeps them as one exercise with two sets; both recordings are saved on it and the question is gone', r.ask && JSON.stringify(w2.items) === JSON.stringify([[PU, 0, [0, 3], [true, true], 2, false, 0]]) && !w2.ask && w2.title === '第 2 組做完了', { r, w2 }); ends = ends.concat(await drop());
  r = await twoSets(); await ev(async () => { await __t.click('換下一個動作'); await __t.until(() => __log().cursor === 1, 4000); }); w2 = await what();
  check('E3i not answering counts as the same exercise: going on to the next one asks nothing more, both recordings are on it; nothing about the question is left in a finished record',
    r.ask && r.saved === 2 && !w2.modal && JSON.stringify(w2.items[0]) === JSON.stringify([PU, 0, [0, 3], [true, true], 2, true, 0]) && w2.items.length === 2 && ends.every(x => !x), { r, w2, ends }); await ev(async () => { const l = __log(); await __end(); await __t.until(() => l.status === 'done', 4000).catch(() => {}); S.logs.delete(l.id); });
  // 鏡頭一下都沒數到的那一組：不知道做了幾下，問「做了幾下？」，不要當成 0 下。新手測試 8 位有 6 位沒發現記成 0 下
  const missed = () => ev(async () => { const q = x => document.querySelector(x); window.__pose = null; startFree(); await __t.until(() => q('#main .sw-rec.live'), 8000); await __t.sleep(700); q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.sleep(500);
    window.__card = () => { const c = q('#main .rest-card'), i = c.querySelector('.st-in'); return { lab: c.querySelector('b').firstChild.textContent, saved: !!c.querySelector('.rc-ok'), ask: c.classList.contains('ask'), v: i.value, ph: i.placeholder, reps: __it().sets.map(x => x.reps) }; };
    window.__set = (i, v) => { i.value = v; i.dispatchEvent(new Event('change')); }; window.__move = async (m, n) => { const i = m.querySelector('input[type=search]'); i.value = n; i.dispatchEvent(new Event('input')); await __t.frames(2); [...m.querySelectorAll('.pick-it')].find(b => b.querySelector('b').textContent === n && !b.classList.contains('pick-new')).click(); await __t.until(() => !__t.modal(), 3000); }; return { ...__card(), tall: document.documentElement.scrollHeight - innerHeight }; });
  r = await missed();
  w2 = await ev(() => { const i = () => document.querySelector('#main .rest-card .st-in'); __set(i(), '8'); const a = __card(); __set(i(), ''); const b = __card(); [...document.querySelectorAll('#main .rest-card .st-btn')][1].click(); return { a, b, c: __card() }; });
  check('E4a the camera counted nothing: the rest card asks "做了幾下？" with an empty box (—) and does not say 已儲存; a number (typed, or +) is saved at once and the card reads "剛剛這一組做了 已儲存"; emptied, it asks again; no scrolling on a small phone',
    r.lab === '做了幾下？' && r.ask && !r.saved && r.v === '' && r.ph === '—' && r.tall === 0 && w2.a.lab === '剛剛這一組做了' && w2.a.saved && !w2.a.ask && JSON.stringify(w2.a.reps) === '[8]' && w2.b.ask && w2.b.lab === '做了幾下？' && w2.b.v === '' && JSON.stringify(w2.c.reps) === '[1]' && !w2.c.ask, { r, w2 });
  await drop(); r = await missed();
  w2 = await ev(async () => { await __t.click('換下一個動作'); await __t.until(() => __t.modal(), 4000); await __t.sleep(400); const m = __t.modal(), hd = m.querySelector('.rn-done'), v = hd.querySelector('video');
    const o = { t: m.querySelector('h2').textContent, first: hd === m.querySelector('.modal-body .stack').firstElementChild, vid: [v.readyState > 1, v.muted, v.paused], ask: hd.querySelector('b').textContent, box: hd.querySelector('.st-in').value };
    __set(hd.querySelector('.st-in'), '8'); await __move(m, '徒手深蹲'); o.toast = __t.lastToast(); await __t.until(() => __log().cursor === 1, 3000); await __t.sleep(400);
    const x = __log().items[0]; return { ...o, item: [x.name, x.sets.map(y => y.reps), x.sets.map(y => S.videos.has(y.videoId))] }; });
  check('E4b "換下一個動作" with no name yet: the window "剛剛做的是哪個動作" starts with that set\'s recording playing (muted) and asks "做了幾下？" too; both answers are kept, and the message says what was saved ("剛剛做的記成…", not the next one)',
    w2.t === '剛剛做的是哪個動作' && w2.first && JSON.stringify(w2.vid) === '[true,true,false]' && w2.ask === '做了幾下？' && w2.box === '' && w2.toast === '剛剛做的記成「徒手深蹲」' && JSON.stringify(w2.item) === JSON.stringify(['徒手深蹲', [8], [true]]), w2);
  await drop(); r = await missed();
  w2 = await ev(async () => { const l = __log(); await __t.click('換下一個動作'); await __t.until(() => __t.modal(), 4000); await __move(__t.modal(), '徒手深蹲'); await __t.until(() => __log().cursor === 1, 4000); await __t.sleep(300); await __end(); await __t.until(() => l.status === 'done' && document.querySelector('.fin-did'), 5000); await __t.frames(3);
    const one = () => document.querySelector('.fin-row'), row = () => { const x = one(), k = x.querySelector('.fin-ask'); return [x.querySelector('strong').textContent, x.querySelector('.fin-sets').textContent, k ? k.querySelector('b').textContent : '', k ? k.querySelector('.st-in').value : null, !!k && k.classList.contains('ok')]; }, a = row();
    const ring = getComputedStyle(one().querySelector('.fin-ask .stepper')).boxShadow, box = one().querySelector('.fin-ask'), up = () => [...one().querySelectorAll('.fin-ask .st-btn')].pop(); for (let i = 0; i < 7; i++) up().click(); const b = row(), kept = one().querySelector('.fin-ask') === box;
    __set(box.querySelector('.st-in'), '8'); const c = row(), db = (await DB.get('logs', l.id)).items[0].sets[0].reps, modal = !!__t.modal(); await __t.go('#/'); await __t.go('#/train/' + l.id); await __t.until(() => one(), 4000); await __t.frames(2); return { a, ring, b, kept, c, db, modal, again: row(), id: l.id }; });
  check('E4c still not filled in at the end: the finish page writes "1 組", not "0 下", and asks "做了幾下？" right there (an empty box with a blue ring, no window); every press of + is saved at once and the box stays; the line reads "1 組：8 下" with 已儲存; opened again later there is nothing left to ask',
    JSON.stringify(w2.a) === JSON.stringify(['徒手深蹲', '1 組', '做了幾下？', '', false]) && /rgb\(31, 79, 191\)/.test(w2.ring) && JSON.stringify(w2.b) === JSON.stringify(['徒手深蹲', '1 組：7 下', '已儲存', '7', true]) && w2.kept && JSON.stringify(w2.c) === JSON.stringify(['徒手深蹲', '1 組：8 下', '已儲存', '8', true]) && w2.db === 8 && !w2.modal && JSON.stringify(w2.again) === JSON.stringify(['徒手深蹲', '1 組：8 下', '', null, false]), w2);
  r = await ev(async id => { const l = S.logs.get(id), it = l.items[0], ex = it.exerciseId; it.sets[0].reps = 0; const show = setsShow(it), rx = defaultRx(ex); it.sets.push({ ...it.sets[0], reps: 12 }); const two = setsShow(it), rx2 = defaultRx(ex);
    const bad = await commitPlanImport(validatePlan(textPlan('空的\n徒手深蹲 3x8').raw)); const pi = bad.sessions[0].items[0]; pi.exerciseId = ex; pi.reps = null; const rx3 = defaultRx(ex); pi.reps = 8; const rx4 = defaultRx(ex); await deletePlans([bad.id]); S.logs.delete(id);
    return { show, two, rx: [rx.sets, rx.reps], rx2: [rx2.sets, rx2.reps], rx3: [rx3.sets, rx3.reps], rx4: [rx4.sets, rx4.reps] }; }, w2.id);
  check('E4d a set with an unknown count reads "— 下" elsewhere, and is never used as "0 下" when the exercise is put in a plan (another set of that day, or 10); a plan item without a count is passed over too',
    r.show === '1 組：— 下' && r.two === '2 組：—、12 下' && JSON.stringify([r.rx, r.rx2, r.rx3, r.rx4]) === '[[1,10],[2,12],[2,12],[3,8]]', r);
  await p.size(1728, 1080);

  // 最上面一行：左上角「回到上一步」（正在做的時候空著），右上角「全部動作｜暫停或結束」，一樣寬、同一排，字沒有被切掉（做的時候、休息的時候）
  {
    const o = {};
    for (const [w, hh] of [[390, 844], [1280, 800]]) {
      await p.size(w, hh);
      o[w] = await ev(async () => { window.__pose = __body('squat', 170); startFree(); await __t.until(() => document.querySelector('#main .ac-view'), 8000); await __ready(); await __t.frames(2); const set = __top(); await __play('squat', [170, 170, ...__reps(2)]);
        document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => !__it().unnamed, 3000).catch(() => {}); await __t.frames(3); const rest = __top();
        document.querySelector('#main .fr-two > .big-btn').click(); await __t.until(() => __it().phase === 'set' && document.querySelector('#main .ac-view'), 6000); await __t.frames(3); const again = __top();
        document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); const l = __log(); await __end(); await __t.until(() => l.status === 'done', 4000); S.logs.delete(l.id); return { set, rest, again }; });
    }
    const good = (x, back, label) => x.txt.join('|') === (back ? '回到上一步|' : '') + '全部動作|暫停或結束' && x.order && x.dw <= 1 && x.dy <= 1 && x.label === label && !x.cut && x.over === 0 && (!back || (x.back[0] < 50 && x.back[1] < 20)) && x.stop < 50;
    check('E3c the top row is one line on a phone and on a laptop: "回到上一步" in the top left corner (nothing there during a set), "全部動作" and "暫停或結束" on the right in the same place, all the same width, nothing cut off; the exercise number is in the row on a laptop, beside the name on a phone (not while the name is still open: it is in large type below)',
      [390, 1280].every(w => { const l = w === 390 ? 'name' : 'top'; return good(o[w].set, false, null) && good(o[w].rest, true, l) && good(o[w].again, false, l) && o[w].set.stop === o[w].rest.stop; }), o);
  }

  // 筆電（1280×800）：休息畫面多了評分的時候，名稱不會被擠到畫面外面，大按鈕也看得到
  await p.size(1280, 800);
  r = await ev(async () => {
    startFree(); await __t.until(() => __log() && document.querySelector('#main .ac-view'), 6000); await __ready(); await __play('squat', [170, 170, ...__reps(3)]);
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => !__it().unnamed, 3000).catch(() => {}); await __t.sleep(700);
    const box = s => { const b = document.querySelector('#main ' + s).getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; }, o = { score: !!document.querySelector('#main .rest-card .fs-row, #main .rest-card .rs-score, #main .rest-card [class*=score]'), card: box('.rest-card'), name: box('.fr-name'), split: box('.tr-split'), btn: box('.fr-two > .big-btn'), h: innerHeight };
    const l = __log(); await __end(); await __t.until(() => l.status === 'done', 4000); S.logs.delete(l.id); return o;
  });
  check('E4 on a 1280×800 laptop the rest screen with a score keeps the name on the screen, above the card, and the buttons too', r.name[0] >= r.split[0] && r.name[1] <= r.card[0] + 1 && r.btn[1] <= r.h, r);
  await p.size(1728, 1000);

  // ---------- 6. 截圖：三種語言、三種寬度（SHOTS=1） ----------
  if (process.env.SHOTS) {
    for (const lang of ['zh', 'en', 'ja']) {
      if (lang !== 'zh') { await ev(l => { setLang(l); }, lang).catch(() => {}); await sleep(1500); await p.inject(); await ev(HELP); }
      for (const w of [1728, 1280, 390]) {
        await p.size(w, w === 390 ? 844 : 1000);
        await ev(async () => { for (const l of [...S.logs.values()]) if (l.status === 'active') await endLog(l, nowISO()); const keep = new Map(S.schedule); window.__keepS = keep; S.schedule.clear(); await __t.go('#/'); homeSel.date = ymd(); route(); await __t.frames(3); });
        await sleep(300); await p.shot(path.join(OUT, `home-${lang}-${w}.png`));
        await ev(async () => { for (const [k, v] of window.__keepS) S.schedule.set(k, v); window.__pose = __body('squat', 170); startFree(); await __t.until(() => document.querySelector('#main .sw-rec.live'), 8000); await __ready();
          await __play('squat', [80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 100, 95, 92]); await __t.frames(2); });
        await sleep(300); await p.shot(path.join(OUT, `set-${lang}-${w}.png`));
        await ev(async () => { window.__pose = __body('squat', 170); await __t.sleep(200); document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => document.querySelector('#main .rs-clip video'), 4000).catch(() => {}); await __t.frames(3); });
        const o = await ev(async () => { await __t.until(() => !__it().unnamed, 3000); await __t.frames(3); return __tr(); });
        await sleep(400); await p.shot(path.join(OUT, `rest-${lang}-${w}.png`));
        if (w === 390) {   // 三個視窗：看影片、加筆記、暫停或結束
          await ev(async () => { document.querySelector('#main .rs-open').click(); await __t.until(() => __t.modal(), 3000); await __t.frames(3); }); await sleep(400); await p.shot(path.join(OUT, `clipwin-${lang}-${w}.png`));
          await ev(async () => { __t.modal().querySelector('.modal-x').click(); await __t.frames(2); document.querySelector('#main .nt-quick .btn').click(); await __t.until(() => __t.modal(), 3000); await __t.frames(3); }); await sleep(300); await p.shot(path.join(OUT, `notewin-${lang}-${w}.png`));
          await ev(async () => { await __t.click(__t.modal().querySelector('.modal-foot .btn-line').textContent.trim(), __t.modal()); await __t.frames(2); document.querySelector('#main .tr-stop').click(); await __t.until(() => __t.modal(), 3000); await __t.frames(3); }); await sleep(300); await p.shot(path.join(OUT, `stopwin-${lang}-${w}.png`));
          await ev(async () => { __t.modal().querySelector('.modal-x').click(); await __t.frames(2); });
        }
        const a = await ev(async () => { window.__pose = null; document.querySelector('#main .fr-two > .big-btn:last-child').click(); await __t.until(() => __log().items.length === 2 && document.querySelector('#main .sw-rec.live'), 6000); await __t.sleep(1200);
          document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => document.querySelector('#main .rs-clip video'), 4000).catch(() => {}); await __t.frames(3); return __tr(); });
        await sleep(400); await p.shot(path.join(OUT, `noname-${lang}-${w}.png`));
        check(`S ${lang} ${w}: no sideways overflow on the rest screen, named or not; the pencil is there; the two rest buttons are the same width and translated`,
          a.over === 0 && o.over === 0 && o.edit && a.edit && o.nm === o.name && o.row.length === 2 && Math.abs(o.row[0][1] - o.row[1][1]) <= 1 && (lang === 'zh' || (o.row[1][0] !== '換下一個動作' && a.nm !== '還沒有名稱')), { a, o });
      }
    }
  }

  check('Z no page errors', p.errs.length === 0, p.errs);
  console.log(`\n${pass} passed, ${fail} failed`);
  await p.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

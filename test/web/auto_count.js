// 鏡頭自動計次（D53）：深蹲、伏地挺身、硬舉「錄這一組」換成「自動計次」；做的時候整個框是自己的鏡頭畫面＋骨架、右上角「幾下 / 要做幾下」，
// 看不到整個人就跳「看不到全身」；到了次數、或做了之後停住 3 秒就自己結束這一組，記下鏡頭數到的下數，休息畫面寫「鏡頭數到這一組做了」。
// 偵測身體的點用假的（__poseStub：測試自己給每一格的點），不下載 MediaPipe；相機是 Chrome 假的那一組。計次的規則另外直接用 repCounter 算。
//   node test/web/auto_count.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡  SHOTS=1 三種語言、三種寬度都截圖
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('auto_count');
const FILE = path.join(SITE_DIR, '運動筆記.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };

const HELP = () => {
  const q = s => document.querySelector(s);
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  /* 假的偵測：每一格回傳 __pose（null 是沒看到人） */
  window.__pose = null; window.__calls = 0;
  /* 假裝有前、後兩個鏡頭；__tall 的話要直的畫面（720×1280）；記下每一次要相機時要的是哪一個 */
  const md = navigator.mediaDevices, gum = md.getUserMedia.bind(md), en = md.enumerateDevices.bind(md);
  window.__gums = [];
  md.enumerateDevices = async () => { const ds = await en(); const v = ds.find(d => d.kind === 'videoinput'); return v ? [...ds, { kind: 'videoinput', deviceId: 'back', label: 'back', groupId: 'b' }] : ds; };
  md.getUserMedia = c => { const v = c && c.video && typeof c.video === 'object' ? { ...c.video } : c.video; window.__gums.push(v && v.facingMode ? v.facingMode.ideal : null);
    if (window.__tall && v) { v.width = { exact: 720 }; v.height = { exact: 1280 }; delete v.facingMode; } return gum({ ...c, video: v }); };
  window.__poseStub = { detect: () => { window.__calls++; return window.__pose; } };
  /* 做出一個人：kind 那個關節彎成 deg 度（照畫面的寬高比算，跟網頁算的一樣） */
  window.__body = (kind, deg, ar) => {
    const v = q('#main .ac-cam video'); ar = ar || (v && v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9);
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, visibility: 0.99 }));
    const put = (i, x, y) => { P[i] = { x, y, visibility: 0.99 }; };
    const th = deg * Math.PI / 180, L = 0.15;
    const bend = (b, dirX, dirY) => ({ x: b.x + L * (dirX * Math.cos(th) - dirY * Math.sin(th)) / ar, y: b.y + L * (dirX * Math.sin(th) + dirY * Math.cos(th)) });
    for (const [k, dx] of [[0, -0.04], [1, 0.04]]) {   // 左右兩邊（k=0 左邊的點：11 13 15 23 25 27；右邊加 1）
      const o = (a) => a + k;
      if (kind === 'squat') {   // 膝蓋在中間，腳踝在正下方，髖在膝蓋轉 deg 度的地方
        const knee = { x: 0.5 + dx, y: 0.65 }; put(o(25), knee.x, knee.y); put(o(27), knee.x, knee.y + L);
        const hip = bend(knee, 0, 1); put(o(23), hip.x, hip.y); put(o(11), hip.x, hip.y - 0.25); put(o(13), hip.x, hip.y - 0.15); put(o(15), hip.x, hip.y - 0.05);
      } else if (kind === 'pushup') {
        const el = { x: 0.5 + dx, y: 0.6 }; put(o(13), el.x, el.y); put(o(15), el.x, el.y + L);
        const sh = bend(el, 0, 1); put(o(11), sh.x, sh.y); put(o(23), sh.x + 0.25 / ar, sh.y); put(o(25), sh.x + 0.4 / ar, sh.y); put(o(27), sh.x + 0.55 / ar, sh.y);
      } else {   // deadlift：髖在中間，膝蓋在正下方，肩膀在髖轉 deg 度的地方
        const hip = { x: 0.5 + dx, y: 0.5 }; put(o(23), hip.x, hip.y); put(o(25), hip.x, hip.y + L); put(o(27), hip.x, hip.y + 2 * L);
        const sh = bend(hip, 0, 1); put(o(11), sh.x, sh.y); put(o(13), sh.x, sh.y + 0.1); put(o(15), sh.x, sh.y + 0.2);
      }
    }
    return P;
  };
  window.__tr = () => {
    const tog = q('#main .sw-cnt') || q('#main .rs-tog'), it = __it(), n = q('#main .ac-n'), lost = q('#main .ac-lost'), cv = q('#main .ac-bones');
    return {
      phase: it && it.phase, reps: it && it.sets.map(s => s.reps),
      tog: tog ? { text: tog.textContent.trim(), cls: tog.className } : null,
      view: !!q('#main .ac-view'), flip: (q('#main .ac-flip') || {}).textContent || null, back: !!q('#main .ac-view.back'), tall: !!q('#main .ac-view.tall'),
      stage: (() => { const e = q('#main .tr-media .vp-stage'); if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.width), Math.round(b.height)]; })(),
      mirror: (() => { const e = q('#main .ac-cam'); return e ? getComputedStyle(e).transform : null; })(), n: n && !n.hidden ? n.textContent.replace(/\s+/g, ' ').trim() : null, lost: !!(lost && !lost.hidden && lost.getClientRects().length), lostText: lost ? lost.textContent : null,
      badge: q('#main .sw-rec.live') ? '錄影中' : null, rec: q('#main .sw-rec') ? q('#main .sw-rec').getAttribute('aria-checked') : null, pip: !!q('#main .rs-pip'), cv: cv ? [cv.width, cv.height] : null,
      ink: cv && cv.width ? (() => { const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let c = 0; for (let i = 3; i < d.length; i += 4 * 16) if (d[i]) c++; return c; })() : 0,
      restB: (q('#main .rest-card > b') || {}).textContent || null,
      big: ((q('#main .tr-panel .big-btn') || q('#main .tr-rest .big-btn')) || {}).textContent || null,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  };
  /* 照順序一格一格給角度（每一格 ms 毫秒） */
  window.__play = async (kind, degs, ms = 140) => { for (const d of degs) { window.__pose = d == null ? null : __body(kind, d); await __t.sleep(ms); } };
};

const PLAN = { schema: 'workout-plan/v1', title: '自動計次測試', notes: '',
  exercises: [{ id: 'ac_sq', name: '深蹲', bodyParts: ['腿'] }, { id: 'ac_pl', name: '自動計次測試平板', bodyParts: ['核心'] }, { id: 'ac_pu', name: '伏地挺身', bodyParts: ['胸'] }],
  sessions: [{ title: 'A', items: [{ exerciseId: 'ac_sq', sets: 3, reps: 3, restSec: 30 }, { exerciseId: 'ac_pl', sets: 1, reps: 5, restSec: 0 }, { exerciseId: 'ac_pu', sets: 1, durationSec: 20, restSec: 0 }] }] };

(async () => {
  const p = await open(FILE, 'auto_count', { media: true });
  const { ev } = p;
  await ev(HELP);

  // ---------- 1. 計次的規則（直接算，不用畫面） ----------
  const rule = await ev(() => {
    const run = (kind, degs, dt = 100, ar = 16 / 9) => { const c = repCounter(kind); let t = 0, r; for (const d of degs) { r = c.push(d == null ? null : __body(kind, d, ar), t += dt, ar); } return { reps: r.reps, seen: r.seen, lostFor: r.lostFor, still: r.still, up: r.up }; };
    const rep = (a, b, n) => Array.from({ length: n }, () => [a, a, a, b, b, b]).flat();
    return {
      sq: run('squat', [170, 170, ...rep(80, 170, 4)]),
      wobble: run('squat', [170, 125, 140, 120, 150, 118, 170, 130, 170]),   // 在 down 和 up 之間晃：一下都不算
      half: run('squat', [170, 170, 150, 140, 170, 170]),   // 沒蹲下去
      dlFloor: run('deadlift', [90, 90, 90, ...rep(175, 100, 1), 175, 175, 175]),   // 硬舉從地上開始：第一次拉起來就算
      pu: run('pushup', [170, 170, ...rep(80, 170, 3)]),
      ar43: run('squat', [170, 170, ...rep(85, 168, 2)], 100, 4 / 3),
      lost: run('squat', [170, 170, ...rep(80, 170, 1), null, null, null, null], 400),
      still: run('squat', [170, 170, ...rep(80, 170, 1), ...Array(33).fill(170)], 100),
      kinds: ['深蹲', '背蹲舉', 'Goblet Squat', 'スクワット', '伏地挺身', 'Push-ups', '腕立て伏せ', '羅馬尼亞硬舉', 'Deadlift', 'デッドリフト', '平板支撐', '划船'].map(poseKind),
    };
  });
  check('C1 squat: 4 times down and up counts 4 (the first standing frame does not count); jitter between the two thresholds counts nothing; a half squat counts nothing',
    rule.sq.reps === 4 && rule.wobble.reps === 0 && rule.half.reps === 0, rule);
  check('C2 deadlift starting from the floor counts the first pull; push-up counts by the elbow (3); a 4:3 camera counts the same',
    rule.dlFloor.reps === 2 && rule.pu.reps === 3 && rule.ar43.reps === 2, rule);
  check('C3 walking out of view: seen goes false and lostFor grows (1.6 s after 4 empty frames); standing still after a rep: still grows past 3 s',
    rule.lost.reps === 1 && !rule.lost.seen && rule.lost.lostFor === 1600 && rule.still.reps === 1 && rule.still.still >= 3000 && rule.still.up, rule);
  check('C4 which exercises count: squat (深蹲, 背蹲舉, Goblet Squat, スクワット), push-up (zh/en/ja), deadlift (incl. Romanian); plank and row do not',
    JSON.stringify(rule.kinds) === JSON.stringify(['squat', 'squat', 'squat', 'squat', 'pushup', 'pushup', 'pushup', 'deadlift', 'deadlift', 'deadlift', null, null]), rule.kinds);

  // ---------- 2. 做組：自動計次 ----------
  const ids = await ev(async P => {
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
    const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings();
    startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000); await __t.frames(2);
    return { plan: plan.id, sq: v.idMap.get('ac_sq') };
  }, PLAN);
  let r = await ev(() => __tr());
  check('A1 squat: two switches, "自動計次" and "錄影", both on by default for a new exercise (the camera opens by itself)', r.tog && r.tog.text === '自動計次' && r.tog.cls === 'sw sw-cnt on' && r.rec === 'true', r);
  r = await ev(async () => { await __t.until(() => document.querySelector('#main .ac-view') && document.querySelector('#main .ac-cam video').videoWidth, 8000); window.__pose = __body('squat', 170); await __t.sleep(400); return __tr(); });
  check('P1 before the set: auto count on shows the own camera in the whole frame right away (to set the phone up), skeleton drawn, mirrored front camera; no counter, no recording badge; a "換鏡頭" button',
    r.phase === 'ready' && r.view && r.n === null && !r.badge && r.flip === '換鏡頭' && !r.back && r.mirror !== 'none' && r.ink > 20 && !r.lost, r);
  r = await ev(async () => { await __play('squat', [null, null, null, null, null, null, null, null]); return __tr(); });
  check('P2 before the set, out of view: "看不到全身" shows already', r.lost && r.phase === 'ready', r);
  r = await ev(async () => { window.__pose = __body('squat', 170); const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .ac-view.back') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(200); return { ...__tr(), asked: __gums.slice(n), kept: S.settings.camFacing }; });
  check('P3 "換鏡頭" reopens the camera asking for the back one, remembered on this device; the back camera is not mirrored', r.back && r.mirror === 'none' && r.asked[0] === 'environment' && r.kept === 'environment' && r.view, r);
  r = await ev(async () => { window.__tall = true; const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .ac-view.tall'), 8000); await __t.sleep(200); return __tr(); });
  check('P4 an upright camera picture (phone standing up): the frame turns upright (3:4) and shows the whole picture (no cropping); front camera mirrored again', r.tall && r.stage && r.stage[1] > r.stage[0] && !r.back && r.over === 0, r);
  await p.shot(path.join(OUT, 'auto-tall-1728.png'));
  r = await ev(async () => { window.__tall = false; const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .ac-view') && !document.querySelector('#main .ac-view.tall') && document.querySelector('#main .ac-cam video').videoWidth, 8000); return __tr(); });
  check('P5 back to a landscape picture: the frame is 16:9 again', !r.tall && r.stage && r.stage[0] > r.stage[1], r);
  r = await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .sw-rec.live') && document.querySelector('#main .ac-cam video').videoWidth, 8000); window.__pose = __body('squat', 170); await __t.until(() => window.__calls > 2, 4000); await __t.sleep(200); return __tr(); });
  check('A2 the set starts: the whole frame is the own camera with a skeleton drawn on a canvas the size of the camera, "0 / 3" top right, the "錄影" switch blinks (recording), "自動計次" stays on; no corner pip; "換鏡頭" still there',
    r.phase === 'set' && r.view && r.n === '0 / 3' && r.flip === '換鏡頭' && /錄影中/.test(r.badge) && r.tog.text === '自動計次' && / on/.test(r.tog.cls) && !r.pip && r.cv && r.cv[0] > 0 && r.ink > 20 && !r.lost && r.over === 0, r);
  r = await ev(async () => { await __play('squat', [80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170]); return __tr(); });
  check('A3 two squats: the counter reads "2 / 3"; the set goes on', r.phase === 'set' && r.n === '2 / 3', r);
  r = await ev(async () => { const was = S.settings.camFacing, n = __gums.length; window.__pose = null; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .sw-rec.live') && document.querySelector('#main .ac-cam video').videoWidth, 8000);
    await __play('squat', Array(30).fill(170)); return { ...__tr(), was, now: S.settings.camFacing }; });
  check('A3b "換鏡頭" during the set (while recording): the other camera opens, recording starts again, the count stays "2 / 3"; walking to the phone and standing still afterwards does not end the set', r.phase === 'set' && r.was !== r.now && /錄影中/.test(r.badge || '') && r.n === '2 / 3', r);
  r = await ev(async () => { await __play('squat', [null, null, null, null, null, null, null, null]); return __tr(); });
  check('A4 out of view for about a second: the yellow "看不到全身" shows; the set goes on', r.lost && r.lostText === '看不到全身' && r.phase === 'set' && r.n === '2 / 3', r);
  r = await ev(async () => { await __play('squat', [170, 170, 170]); return __tr(); });
  check('A5 back in view: the warning goes away', !r.lost && r.phase === 'set', r);
  r = await ev(async () => { await __play('squat', [80, 80, 80, 170, 170]); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(2); return __tr(); });
  check('A6 the third squat reaches the planned 3: the set ends by itself, 3 reps saved, the rest card says "鏡頭數到這一組做了"',
    r.phase === 'rest' && JSON.stringify(r.reps) === '[3]' && r.restB === '鏡頭數到這一組做了', r);
  await p.shot(path.join(OUT, 'auto-rest-1728.png'));

  // 第 2 組：做 1 下就停住 → 3 秒後自己結束，記 1 下
  r = await ev(async () => { window.__pose = __body('squat', 170); document.querySelector('#main .tr-rest .big-btn, #main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .ac-view') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
    await __play('squat', [170, 80, 80, 80, 170, 170]); const t0 = Date.now(); await __t.until(() => __it().phase !== 'set', 6000); const waited = Date.now() - t0; await __t.frames(2); return { ...__tr(), waited }; });
  check('A7 set 2: one squat then standing still: the set ends by itself after about 3 s with 1 rep', r.phase === 'rest' && JSON.stringify(r.reps) === '[3,1]' && r.waited >= 2300 && r.waited < 5000 && r.restB === '鏡頭數到這一組做了', r);

  // 第 3 組：還沒數到就自己按「做完這一組」→ 照計畫的下數，休息畫面是原本的字（最後一組：到「做完了」）
  r = await ev(async () => { window.__pose = null; document.querySelector('#main .tr-rest .big-btn, #main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .ac-view'), 8000); await __t.sleep(400); const mid = __tr();
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.frames(3); return { mid, ...__tr() }; });
  check('A8 nobody counted: pressing "做完這一組" saves the planned 3 reps', r.phase === 'wrap' && JSON.stringify(r.reps) === '[3,1,3]', r);

  // ---------- 3. 不算次數的動作 ----------
  r = await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().name === '自動計次測試平板' && document.querySelector('#main .rs-tog'), 4000); await __t.frames(2); return __tr(); });
  check('B1 an exercise the camera cannot count keeps "錄這一組"', r.tog && r.tog.text === '錄這一組', r);
  r = await ev(async () => { await __t.click('跳過這個動作'); await __t.until(() => __it().name === '伏地挺身' && document.querySelector('#main .rs-tog'), 4000); await __t.frames(2); return __tr(); });
  check('B2 a timed push-up (20 s) keeps "錄這一組" (only reps are counted)', r.tog && r.tog.text === '錄這一組', r);
  r = await ev(async () => { document.querySelector('#main .rs-tog').click(); await __t.until(() => { const v = document.querySelector('#main .rs-pip video'); return v && v.videoWidth && document.querySelector('#main .rs-pip .ac-flip'); }, 8000); await __t.frames(2);
    const v = document.querySelector('#main .rs-pip video'); return { ...__tr(), fit: getComputedStyle(v).objectFit, flipIn: !!document.querySelector('#main .rs-pip .ac-flip'), cam: !!document.querySelector('#main .tr.cam') }; });
  check('B3 "錄這一組" on: the own camera shows before the set, whole picture (contain), with "換鏡頭"', r.pip && r.flipIn && r.fit === 'contain' && r.cam && r.phase === 'ready', r);
  await p.size(390, 844);
  r = await ev(async () => { window.__tall = true; const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .rs-pip video') && document.querySelector('#main .rs-pip video').videoHeight > document.querySelector('#main .rs-pip video').videoWidth, 8000); await __t.frames(3);
    const b = document.querySelector('#main .tr-panel .big-btn').getBoundingClientRect(), st = document.querySelector('#main .tr-media .vp-stage').getBoundingClientRect();
    return { ...__tr(), H: innerHeight, sh: document.scrollingElement.scrollHeight, btnBottom: Math.round(b.bottom), stageH: Math.round(st.height) }; });
  check('B4 phone (390×844), upright camera: the whole page fits one screen (no scrolling), the big button is on screen, the camera frame takes most of the height', r.sh <= r.H + 1 && r.btnBottom <= r.H && r.stageH > r.H * 0.5 && r.over === 0, r);
  r = await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => document.querySelector('#main .rs-live'), 6000); await __t.frames(3);
    const b = document.querySelector('#main .tr-panel .big-btn').getBoundingClientRect(); return { ...__tr(), H: innerHeight, sh: document.scrollingElement.scrollHeight, btnBottom: Math.round(b.bottom) }; });
  check('B5 phone, recording: still one screen, "換鏡頭" still there', r.sh <= r.H + 1 && r.btnBottom <= r.H && r.flip === '換鏡頭', r);
  await p.size(1728, 1000);
  r = await ev(() => { const x = 'zz_test_ex'; const a = recWanted(x, true); recWant(x, false); const b = recWanted(x, true); recWant(x, true); const c = recWanted(x, false); const m = { ...S.settings.recSet }; delete m[x]; S.settings.recSet = m; saveSettings(); return [a, b, c]; });
  check('B6 auto count on by default; turning it off is remembered (stays off), turning on is remembered', JSON.stringify(r) === '[true,false,true]', r);

  // ---------- 4. 截圖：三種語言、三種寬度（SHOTS=1） ----------
  if (process.env.SHOTS) {
    for (const lang of ['zh', 'en', 'ja']) {
      if (lang !== 'zh') { await ev(l => { setLang(l); }, lang).catch(() => {}); await sleep(1500); await p.inject(); await ev(HELP); }
      for (const w of [1728, 1280, 390]) {
        await p.size(w, w === 390 ? 844 : 1000);
        await ev(async P => {
          P.title = '截圖' + Math.random(); P.sessions[0].items = [{ exerciseId: 'ac_sq', sets: 3, reps: 10, weightKg: 40, restSec: 90 }];
          P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
          for (const l of [...S.logs.values()]) if (l.status === 'active') await endLog(l, nowISO());
          const v = validatePlan(P); const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings();
          startSession(plan, plan.sessions[0]);
          await __t.until(() => { const l = __log(), b = document.querySelector('#main .tr-panel .big-btn'); return l && l.planId === plan.id && b && b.isConnected && /1/.test(b.textContent); }, 6000); await __t.sleep(800);
          window.__pose = __body('squat', 170, 9 / 16); window.__tall = true;
          if (!document.querySelector('#main .sw-cnt.on')) document.querySelector('#main .sw-cnt').click();
          else { await __t.until(() => document.querySelector('#main .ac-flip'), 8000); document.querySelector('#main .ac-flip').click(); }
          await __t.until(() => document.querySelector('#main .ac-view.tall'), 8000); await __t.sleep(500);
        }, { ...PLAN, sessions: [{ ...PLAN.sessions[0] }] });
        await sleep(300); await p.shot(path.join(OUT, `auto-ready-${lang}-${w}.png`));
        const pre = await ev(() => __tr());
        check(`S0 ${lang} ${w}: before the set, upright camera: upright frame, switch button, no sideways overflow`, pre.tall && pre.flip && pre.over === 0, pre);
        await ev(async () => {
          window.__tall = false; document.querySelector('#main .ac-flip').click();
          await __t.until(() => document.querySelector('#main .ac-view') && !document.querySelector('#main .ac-view.tall') && document.querySelector('#main .ac-cam video').videoWidth, 8000);
          window.__pose = __body('squat', 170);
          document.querySelector('#main .tr-panel .big-btn').click();
          await __t.until(() => document.querySelector('#main .ac-view') && document.querySelector('#main .ac-cam video').videoWidth, 8000);
          await __play('squat', [80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 80, 80, 80, 170, 170, 170, 110, 105, 100, 100]);
        }, { ...PLAN, sessions: [{ ...PLAN.sessions[0] }] });
        await sleep(300); await p.shot(path.join(OUT, `auto-set-${lang}-${w}.png`));
        await ev(async () => { await __play('squat', [null, null, null, null, null, null, null, null]); });
        await p.shot(path.join(OUT, `auto-lost-${lang}-${w}.png`));
        const o = await ev(async () => { window.__pose = __body('squat', 170); await __t.sleep(300); document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(3); return __tr(); });
        await sleep(300); await p.shot(path.join(OUT, `auto-rest-${lang}-${w}.png`));
        check(`S ${lang} ${w}: no sideways overflow; the rest label is translated`, o.over === 0 && o.restB && o.restB !== '剛剛這一組做了' && (lang === 'zh' ? o.restB === '鏡頭數到這一組做了' : !/[鏡頭]/.test(o.restB)), o);
      }
    }
  }

  check('E no page errors', p.errs.length === 0, p.errs);
  console.log(`\n${pass} passed, ${fail} failed`);
  await p.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

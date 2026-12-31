// 鏡頭自動計次（D53）：鏡頭會數的動作（深蹲、伏地挺身、硬舉、弓箭步、彎舉、划船…照名稱分成二十幾種）有「自動計次」和「錄影」兩個開關；做的時候整個框是自己的鏡頭畫面＋骨架、右上角「幾下 / 要做幾下」，
// 看不到整個人就跳「看不到全身」；做到次數、而且停下來 2 秒才自己結束這一組（沒做到不會自己結束），記下鏡頭數到的下數，休息畫面寫「鏡頭數到這一組做了」。「每邊幾下」的動作兩邊都數。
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
  window.__body = (kind, deg, ar, degR) => {
    const v = q('#main .ac-cam video'); ar = ar || (v && v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9);
    const J = (POSE_KINDS[kind] || {}).j; kind = J === 'knee' ? 'squat' : J === 'elbow' ? 'pushup' : J === 'arm' ? 'arm' : 'deadlift';   // 照這一種看的關節排（膝、手肘、手臂和身體、髖）
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, visibility: 0.99 }));
    const put = (i, x, y) => { P[i] = { x, y, visibility: 0.99 }; };
    const L = 0.15;
    for (const [k, dx] of [[0, -0.04], [1, 0.04]]) {   // 左右兩邊（k=0 左邊的點：11 13 15 23 25 27；右邊加 1；degR 是右邊的角度，沒給就跟左邊一樣）
      const o = (a) => a + k, th = (k && degR != null ? degR : deg) * Math.PI / 180;
      const bend = (b, dirX, dirY) => ({ x: b.x + L * (dirX * Math.cos(th) - dirY * Math.sin(th)) / ar, y: b.y + L * (dirX * Math.sin(th) + dirY * Math.cos(th)) });
      if (kind === 'squat') {   // 膝蓋在中間，腳踝在正下方，髖在膝蓋轉 deg 度的地方
        const knee = { x: 0.5 + dx, y: 0.65 }; put(o(25), knee.x, knee.y); put(o(27), knee.x, knee.y + L);
        const hip = bend(knee, 0, 1); put(o(23), hip.x, hip.y); put(o(11), hip.x, hip.y - 0.25); put(o(13), hip.x, hip.y - 0.15); put(o(15), hip.x, hip.y - 0.05);
      } else if (kind === 'pushup') {
        const el = { x: 0.5 + dx, y: 0.6 }; put(o(13), el.x, el.y); put(o(15), el.x, el.y + L);
        const sh = bend(el, 0, 1); put(o(11), sh.x, sh.y); put(o(23), sh.x + 0.25 / ar, sh.y); put(o(25), sh.x + 0.4 / ar, sh.y); put(o(27), sh.x + 0.55 / ar, sh.y);
      } else if (kind === 'arm') {   // 肩膀在中間，髖在正下方，手肘在肩膀轉 deg 度的地方
        const sh = { x: 0.5 + dx, y: 0.35 }; put(o(11), sh.x, sh.y); put(o(23), sh.x, sh.y + 0.25); put(o(25), sh.x, sh.y + 0.4); put(o(27), sh.x, sh.y + 0.55);
        const el = bend(sh, 0, 1); put(o(13), el.x, el.y); put(o(15), el.x + (el.x - sh.x), el.y + (el.y - sh.y));
      } else {   // deadlift：髖在中間，膝蓋在正下方，肩膀在髖轉 deg 度的地方
        const hip = { x: 0.5 + dx, y: 0.5 }; put(o(23), hip.x, hip.y); put(o(25), hip.x, hip.y + L); put(o(27), hip.x, hip.y + 2 * L);
        const sh = bend(hip, 0, 1); put(o(11), sh.x, sh.y); put(o(13), sh.x, sh.y + 0.1); put(o(15), sh.x, sh.y + 0.2);
      }
    }
    return P;
  };
  /* 立體的點（.w）：把另一組畫面上的點（from，沒給就是自己）當成 2 公尺高的畫面換成公尺；shift 是整個人在畫面上往右移多少（0–1） */
  window.__w3 = (P, ar, { from = P, shift = 0 } = {}) => {
    const lm = P.map(p => ({ ...p, x: p.x + shift }));
    lm.w = from.map(p => ({ x: (p.x - 0.5) * ar * 2, y: (p.y - 0.5) * 2, z: 0 }));
    return lm;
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
      restB: ((q('#main .rest-card > b') || {}).firstChild || {}).textContent || null,
      big: ((q('#main .tr-panel .big-btn') || q('#main .tr-rest .big-btn')) || {}).textContent || null,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  };
  /* 照順序一格一格給角度（每一格 ms 毫秒） */
  window.__play = async (kind, degs, ms = 140) => { for (const d of degs) { window.__pose = d == null ? null : Array.isArray(d) ? __body(kind, d[0], undefined, d[1]) : __body(kind, d); await __t.sleep(ms); } };   // 一格可以是 [左, 右]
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
    /* degs 的一格可以是角度、[左, 右]、null（沒看到人），或自己做好的點 */
    const run = (kind, degs, dt = 100, ar = 16 / 9) => { const c = repCounter(kind); let t = 0, r; for (const d of degs) { r = c.push(d == null ? null : Array.isArray(d) && d.length === 2 ? __body(kind, d[0], ar, d[1]) : typeof d === 'number' ? __body(kind, d, ar) : d, t += dt, ar); } return { reps: r.reps, seen: r.seen, lostFor: r.lostFor, still: r.still, up: r.up }; };
    const rep = (a, b, n) => Array.from({ length: n }, () => [a, a, a, b, b, b]).flat();
    const AR = 16 / 9, sq3 = (d, shift) => __w3(__body('squat', d, AR), AR, { shift });
    return {
      sq: run('squat', [170, 170, ...rep(80, 170, 4)]),
      wobble: run('squat', [170, 170, 150, 165, 145, 170, 150, 170, 170]),   // 小小的晃（不到 40 度）：一下都不算
      shallow: run('squat', [170, 170, ...rep(125, 170, 2)]),   // 蹲得淺（只到 125 度）：動了 45 度，照算
      twitch: run('squat', [170, 170, 170, 100, 100, 170, 170, 170], 60),   // 一下子彎下去又回來（不到 0.3 秒）：是點跳掉，不算
      half: run('squat', [170, 170, 150, 140, 170, 170]),   // 沒蹲下去
      /* 彎起來算一下的：彎舉（手放下開始，第一次彎起來就算）；左右輪流做各算各的，兩手一起做是同一下 */
      curl: run('curl', [170, 170, ...rep(50, 170, 3)]),
      curlAlt: run('curl', [[170, 170], [170, 170], ...Array(4).fill([50, 170]), ...Array(4).fill([170, 170]), ...Array(4).fill([170, 50]), ...Array(4).fill([170, 170]), ...Array(4).fill([50, 170]), ...Array(4).fill([170, 170]), ...Array(4).fill([170, 50]), ...Array(4).fill([170, 170])]),
      pull: run('pullup', [170, 170, ...rep(60, 170, 3)]),   // 引體向上：手打直吊著開始，拉上去算一下
      raise: run('raise', [15, 15, ...rep(85, 15, 3)]),   // 側平舉：手臂和身體的夾角
      bridge: run('hipthrust', [140, 140, ...rep(172, 140, 3)]),   // 臀推：髖只動 32 度（門檻 25）
      lunge: run('split', [[170, 170], [170, 170], ...Array(4).fill([95, 120]), ...Array(4).fill([170, 170]), ...Array(4).fill([120, 95]), ...Array(4).fill([170, 170])]),   // 弓箭步：兩腳一前一後，換腳也是一下
      walk: run('squat', [[170, 170], ...Array(3).fill([110, 170]), ...Array(3).fill([170, 110]), ...Array(3).fill([110, 170]), ...Array(3).fill([170, 110]), [170, 170], [170, 170]]),   // 走路：兩腳輪流彎，平均起來不到 40 度，不算
      /* 有立體的點的時候：正面拍深蹲，畫面上膝蓋看不出彎（一直 170 度），立體的有彎，照算 */
      front: run('squat', [170, 170, ...rep(80, 170, 3)].map(d => __w3(__body('squat', 170, AR), AR, { from: __body('squat', d, AR) }))),
      /* 留在原地蹲兩下算兩下；一邊蹲一邊橫著走過去（一下走 1 公尺以上）不算 */
      stay: run('squat', [170, 170, ...rep(80, 170, 2)].map(d => sq3(d, 0))),
      away: run('squat', [170, 170, ...rep(80, 170, 2)].map((d, i) => sq3(d, -0.25 + i * 0.04))),
      dlFloor: run('deadlift', [90, 90, 90, ...rep(175, 100, 1), 175, 175, 175]),   // 硬舉從地上開始：第一次拉起來就算
      pu: run('pushup', [170, 170, ...rep(80, 170, 3)]),
      ar43: run('squat', [170, 170, ...rep(85, 168, 2)], 100, 4 / 3),
      lost: run('squat', [170, 170, ...rep(80, 170, 1), null, null, null, null], 400),
      still: run('squat', [170, 170, ...rep(80, 170, 1), ...Array(33).fill(170)], 100),
      kinds: ['深蹲', '背蹲舉', 'Goblet Squat', 'スクワット', '伏地挺身', 'Push-ups', '腕立て伏せ', '羅馬尼亞硬舉', 'Deadlift', 'デッドリフト', '平板支撐', '划船'].map(poseKind),
      more: Object.fromEntries(['弓箭步', '保加利亞分腿蹲', '椅子坐站', '啞鈴肩推', 'Overhead Press', '引體向上', '二頭彎舉', '臀推', '三頭下壓', 'Lat Pulldown', 'レッグプレス', '側平舉', '仰臥起坐', '臥推', 'Leg Extension', '腿後勾', '雙槓撐體', '早安式', '懸吊抬腿', '扶牆伏地挺身', '伏地挺身（窄握與寬握）',
        '農夫走路', '提踵', '捲腹', '深蹲推舉', '深蹲、硬舉', '壺鈴擺盪', '腿部伸展（放鬆）', '波比跳', '跑步', '呼吸'].map(n => [n, poseKind(n)])),
      /* 自己取的名稱看不出來：看其他名稱、課表上的名稱；自己的名稱寫明了不數的（走路）就不數 */
      ex: [exKind({ id: 'x1', name: '週三主項', aliases: ['背蹲舉'] }), exKind({ id: 'x2', name: '奶奶的椅子運動' }, '椅子坐站'), exKind({ id: 'x3', name: '農夫走路', aliases: ['深蹲'] }), exKind({ id: 'x4', name: '週三主項' }), exKind(null, '硬舉')],
    };
  });
  check('C1 squat: 4 times down and up counts 4 (the first standing frame does not count); a small wobble (under 40°) counts nothing; a half squat counts nothing; a shallow squat (45° of movement) still counts; a twitch faster than 0.3 s does not',
    rule.sq.reps === 4 && rule.wobble.reps === 0 && rule.half.reps === 0 && rule.shallow.reps === 2 && rule.twitch.reps === 0, rule);
  check('C2 deadlift starting from the floor counts the first pull; push-up counts by the elbow (3); a 4:3 camera counts the same',
    rule.dlFloor.reps === 2 && rule.pu.reps === 3 && rule.ar43.reps === 2, rule);
  check('C3 walking out of view: seen goes false and lostFor grows (1.6 s after 4 empty frames); standing still after a rep: still grows past 3 s',
    rule.lost.reps === 1 && !rule.lost.seen && rule.lost.lostFor === 1600 && rule.still.reps === 1 && rule.still.still >= 3000 && rule.still.up, rule);
  check('C4 which exercises count: squat (深蹲, 背蹲舉, Goblet Squat, スクワット), push-up (zh/en/ja), Romanian deadlift (each leg on its own), deadlift, row; a plank does not',
    JSON.stringify(rule.kinds) === JSON.stringify(['squat', 'squat', 'squat', 'squat', 'pushup', 'pushup', 'pushup', 'rdl', 'deadlift', 'deadlift', null, 'row']), rule.kinds);
  const WANT = { 弓箭步: 'split', 保加利亞分腿蹲: 'split', 椅子坐站: 'sitstand', 啞鈴肩推: 'press', 'Overhead Press': 'press', 引體向上: 'pullup', 二頭彎舉: 'curl', 臀推: 'hipthrust', 三頭下壓: 'triceps', 'Lat Pulldown': 'pulldown', レッグプレス: 'legpress', 側平舉: 'raise', 仰臥起坐: 'situp', 臥推: 'bench',
    'Leg Extension': 'legext', 腿後勾: 'legcurl', 雙槓撐體: 'dip', 早安式: 'hinge', 懸吊抬腿: 'legraise', 扶牆伏地挺身: 'pushup', '伏地挺身（窄握與寬握）': 'pushup',
    農夫走路: null, 提踵: null, 捲腹: null, 深蹲推舉: null, '深蹲、硬舉': null, 壺鈴擺盪: null, '腿部伸展（放鬆）': null, 波比跳: null, 跑步: null, 呼吸: null };
  check('C5 more kinds by name: lunge and split squat, sit-to-stand, press, pull-up, curl, hip thrust, triceps, pulldown, leg press, raise, sit-up, bench, leg extension and curl, dip, good morning, leg raise; not counted: carries, calf raises, crunches, two moves in one name, swings, stretches, burpees, running',
    Object.keys(WANT).every(n => rule.more[n] === WANT[n]), Object.fromEntries(Object.keys(WANT).filter(n => rule.more[n] !== WANT[n]).map(n => [n, rule.more[n]])));
  check('C6 an exercise whose own name says nothing is counted by its other names or the name on the plan; an own name that is plainly not countable wins; nothing to go by counts nothing',
    JSON.stringify(rule.ex) === JSON.stringify(['squat', 'sitstand', null, null, 'deadlift']), rule.ex);
  check('C7 counted at the bent end: curls from hanging arms (3), alternating arms count each arm (4), both arms together count once; pull-ups from a dead hang (3); lateral raises by the arm-to-body angle (3); hip thrusts with only 32° of movement (3); lunges count either leg (2)',
    rule.curl.reps === 3 && rule.curlAlt.reps === 4 && rule.pull.reps === 3 && rule.raise.reps === 3 && rule.bridge.reps === 3 && rule.lunge.reps === 2, { curl: rule.curl.reps, alt: rule.curlAlt.reps, pull: rule.pull.reps, raise: rule.raise.reps, bridge: rule.bridge.reps, lunge: rule.lunge.reps });
  check('C8 walking (knees bending in turn) is not a squat; with 3D points a squat filmed from the front (no bend on screen) still counts (3); squats in place count (2) but the same motion while moving a metre sideways each time does not',
    rule.walk.reps === 0 && rule.front.reps === 3 && rule.stay.reps === 2 && rule.away.reps === 0, { walk: rule.walk.reps, front: rule.front.reps, stay: rule.stay.reps, away: rule.away.reps });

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
  r = await ev(async () => { await __t.until(() => document.querySelector('#main .ac-view') && document.querySelector('#main .ac-cam video').videoWidth, 8000); window.__pose = __body('squat', 170); document.querySelector('#main .rdp .ac-view').click(); await __t.sleep(400); return __tr(); });
  check('P1 before the set: auto count on: pressing the small camera picture in the corner shows it in the whole frame (to set the phone up), skeleton drawn, mirrored front camera; no counter, no recording badge; a "換鏡頭" button',
    r.phase === 'ready' && r.view && r.n === null && !r.badge && r.flip === '換鏡頭' && !r.back && r.mirror !== 'none' && r.ink > 20 && !r.lost, r);
  r = await ev(async () => { await __play('squat', [null, null, null, null, null, null, null, null]); return __tr(); });
  check('P2 before the set, out of view: "看不到全身" shows already', r.lost && r.phase === 'ready', r);
  r = await ev(async () => { window.__pose = __body('squat', 170); const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .ac-view.back') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(200); return { ...__tr(), asked: __gums.slice(n), kept: S.settings.camFacing }; });
  check('P3 "換鏡頭" reopens the camera asking for the back one, remembered on this device; the back camera is not mirrored', r.back && r.mirror === 'none' && r.asked[0] === 'environment' && r.kept === 'environment' && r.view, r);
  r = await ev(async () => { window.__tall = true; const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .ac-view.tall'), 8000); await __t.sleep(200); return __tr(); });
  check('P4 an upright camera picture (phone standing up): the frame turns upright (3:4) and shows the whole picture (no cropping); front camera mirrored again', r.tall && r.stage && r.stage[1] > r.stage[0] && !r.back && r.over === 0, r);
  await p.shot(path.join(OUT, 'auto-tall-1728.png'));
  r = await ev(async () => { window.__tall = false; const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .ac-view') && !document.querySelector('#main .ac-view.tall') && document.querySelector('#main .ac-cam video').videoWidth
    && (b => b.width > b.height)(document.querySelector('#main .tr-media .vp-stage').getBoundingClientRect()), 8000); return __tr(); });   // 影片的大小先知道，框要等 loadedmetadata 才跟著變：等框真的變回橫的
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
  r = await ev(async () => { await __play('squat', [80, 80, 80, 170, 170]); const t0 = Date.now(), at = __tr(); await __t.until(() => __it().phase === 'rest', 6000); const waited = Date.now() - t0; await __t.frames(2); return { ...__tr(), at, waited }; });
  check('A6 the third squat reaches the planned 3: the set does not end at once (still moving) but about 2 s after standing still; 3 reps saved, the rest card says "鏡頭數到這一組做了"',
    r.at.phase === 'set' && r.at.n === '3 / 3' && r.phase === 'rest' && r.waited >= 1200 && r.waited < 4500 && JSON.stringify(r.reps) === '[3]' && r.restB === '鏡頭數到這一組做了', r);
  await p.shot(path.join(OUT, 'auto-rest-1728.png'));

  // 第 2 組：做 1 下就停住 → 沒做到要做的 3 下，不會自己結束；自己按「做完這一組」記鏡頭數到的 1 下
  r = await ev(async () => { window.__pose = __body('squat', 170); document.querySelector('#main .tr-rest .big-btn, #main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .ac-view') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
    await __play('squat', [170, 80, 80, 80, 170, 170]); await __t.sleep(4200); const mid = __tr();
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase !== 'set', 3000); await __t.frames(2); return { ...__tr(), mid }; });
  check('A7 set 2: one squat then standing still for over 4 s: the set does not end by itself (the planned 3 are not done); "做完這一組" saves the 1 rep the camera counted',
    r.mid.phase === 'set' && r.mid.n === '1 / 3' && r.phase === 'rest' && JSON.stringify(r.reps) === '[3,1]' && r.restB === '鏡頭數到這一組做了', r);

  // 第 3 組：還沒數到就自己按「做完這一組」→ 照計畫的下數，休息畫面是原本的字（最後一組：到「做完了」）
  r = await ev(async () => { window.__pose = null; document.querySelector('#main .tr-rest .big-btn, #main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .ac-view'), 8000); await __t.sleep(400); const mid = __tr();
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.frames(3); return { mid, ...__tr() }; });
  check('A8 nobody counted: pressing "做完這一組" saves the planned 3 reps', r.phase === 'wrap' && JSON.stringify(r.reps) === '[3,1,3]', r);

  // ---------- 3. 不算次數的動作 ----------
  r = await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().name === '自動計次測試平板' && document.querySelector('#main .rs-tog'), 4000); await __t.frames(2); return __tr(); });
  check('B1 an exercise the camera cannot count keeps the single "錄這一組", on by default like every exercise', r.tog && r.tog.text === '錄這一組' && r.tog.cls === 'rs-tog on', r);
  r = await ev(async () => { await __t.click('跳過這個動作'); await __t.until(() => __it().name === '伏地挺身' && document.querySelector('#main .rs-tog'), 4000); await __t.frames(2); return __tr(); });
  check('B2 a timed push-up (20 s) keeps "錄這一組" (only reps are counted)', r.tog && r.tog.text === '錄這一組' && r.tog.cls === 'rs-tog on', r);
  r = await ev(async () => { await __t.until(() => { const v = document.querySelector('#main .rdp .ac-view video'); return v && v.videoWidth && document.querySelector('#main .rdp .ac-flip'); }, 8000); document.querySelector('#main .rd-tabs [data-k="cam"]').click(); await __t.frames(2);
    const v = document.querySelector('#main .rdp .ac-view video'); return { ...__tr(), fit: getComputedStyle(v).objectFit, flipIn: !!document.querySelector('#main .rdp .ac-view .ac-flip'), cam: !!document.querySelector('#main .tr.cam') }; });
  check('B3 "錄這一組" is on without pressing anything: the own camera shows before the set under 「鏡頭」, whole picture (contain), with "換鏡頭"', r.view && r.flipIn && r.fit === 'contain' && r.cam && r.phase === 'ready', r);
  await p.size(390, 844);
  r = await ev(async () => { window.__tall = true; const n = __gums.length; document.querySelector('#main .ac-flip').click(); await __t.until(() => __gums.length > n && document.querySelector('#main .rdp .ac-view video') && document.querySelector('#main .rdp .ac-view video').videoHeight > document.querySelector('#main .rdp .ac-view video').videoWidth, 8000); await __t.frames(3);
    const b = document.querySelector('#main .tr-panel .big-btn').getBoundingClientRect(), st = document.querySelector('#main .tr-media .vp-stage').getBoundingClientRect();
    return { ...__tr(), H: innerHeight, sh: document.scrollingElement.scrollHeight, btnBottom: Math.round(b.bottom), stageH: Math.round(st.height) }; });
  check('B4 phone (390×844), upright camera: the whole page fits one screen (no scrolling), the big button is on screen, the camera frame takes most of the height', r.sh <= r.H + 1 && r.btnBottom <= r.H && r.stageH > r.H * 0.5 && r.over === 0, r);
  r = await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => document.querySelector('#main .rs-live'), 6000); await __t.frames(3);
    const b = document.querySelector('#main .tr-panel .big-btn').getBoundingClientRect(); return { ...__tr(), H: innerHeight, sh: document.scrollingElement.scrollHeight, btnBottom: Math.round(b.bottom) }; });
  check('B5 phone, recording: still one screen, "換鏡頭" still there', r.sh <= r.H + 1 && r.btnBottom <= r.H && r.flip === '換鏡頭', r);
  await p.size(1728, 1000);
  r = await ev(() => { const x = 'zz_test_ex'; const a = recWanted(x, true); recWant(x, false); const b = recWanted(x, true); recWant(x, true); const c = recWanted(x, false); const m = { ...S.settings.recSet }; delete m[x]; S.settings.recSet = m; saveSettings(); return [a, b, c]; });
  check('B6 auto count on by default; turning it off is remembered (stays off), turning on is remembered', JSON.stringify(r) === '[true,false,true]', r);

  // ---------- 4. 「每邊幾下」的動作、彎舉；錄影是每個動作同一個設定 ----------
  await ev(async () => { for (const l of [...S.logs.values()]) if (l.status === 'active') await endLog(l, nowISO()); });
  r = await ev(async P => {
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
    const plan = await commitPlanImport(v); window.__pose = __body('split', 170); startSession(plan, plan.sessions[0]);
    await __t.until(() => { const l = __log(), v2 = document.querySelector('#main .ac-cam video'); return l && l.planId === plan.id && v2 && v2.videoWidth; }, 8000); await __t.sleep(300);
    const pre = __tr(); document.querySelector('#main .tr-panel .big-btn').click();
    await __t.until(() => document.querySelector('#main .ac-n') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300); const at0 = __tr();
    const L = Array(4).fill([95, 120]), R = Array(4).fill([120, 95]), U = Array(4).fill([170, 170]);
    await __play('split', [...L, ...U, ...R, ...U, ...L, ...U]); const at3 = __tr();
    await __t.sleep(2600); const still3 = __tr();
    await __play('split', [...R, ...U]); const at4 = __tr(); await __t.until(() => __it().phase !== 'set', 6000); await __t.frames(2);
    return { pre, at0, at3, still3, at4, end: __tr() };
  }, { schema: 'workout-plan/v1', title: '每邊測試', notes: '', exercises: [{ id: 'ac_lu', name: '弓箭步', bodyParts: ['腿'] }, { id: 'ac_cu', name: '二頭彎舉', bodyParts: ['手臂'] }],
    sessions: [{ title: 'B', items: [{ exerciseId: 'ac_lu', sets: 1, reps: 2, perSide: true, restSec: 0 }, { exerciseId: 'ac_cu', sets: 1, reps: 2, restSec: 0 }] }] });
  check('D1 a lunge "2 each side" is counted by the camera too (two switches); both legs count, so the target reads "0 / 4"', r.pre.tog && r.pre.tog.text === '自動計次' && / on/.test(r.pre.tog.cls) && r.at0.n === '0 / 4', [r.pre.tog, r.at0.n]);
  check('D2 three lunges then standing still for 2.6 s: "3 / 4", the set goes on (the planned count is not reached); the fourth ends it and the record says 2 (each side)',
    r.at3.n === '3 / 4' && r.still3.phase === 'set' && r.at4.n === '4 / 4' && r.end.phase === 'wrap' && JSON.stringify(r.end.reps) === '[2]', r);
  r = await ev(async () => { window.__pose = __body('curl', 170); document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().name === '二頭彎舉' && document.querySelector('#main .ac-cam video') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
    const pre = __tr(); document.querySelector('#main .sw-rec').click(); await __t.frames(3); const off = { ...__tr(), set: S.settings.camRec };
    document.querySelector('#main .sw-rec').click(); await __t.frames(3); const on = { ...__tr(), set: S.settings.camRec };
    document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => document.querySelector('#main .ac-n') && document.querySelector('#main .sw-rec.live'), 8000); await __t.sleep(300);
    await __play('curl', [170, 50, 50, 50, 170, 170, 170, 50, 50, 50, 170, 170]); const at2 = __tr(); await __t.until(() => __it().phase !== 'set', 6000); await __t.frames(2);
    return { pre, off, on, at2, end: __tr() }; });
  check('D3 a curl is counted too: "自動計次" and "錄影" both on; turning "錄影" off keeps the camera for counting and is the one setting every exercise shares; back on',
    r.pre.tog.text === '自動計次' && r.pre.rec === 'true' && r.off.rec === 'false' && r.off.set === false && r.off.view && r.on.rec === 'true' && r.on.set === true, r);
  check('D4 two curls (counted when the arms bend) reach "2 / 2"; the set ends by itself after standing still and saves 2', r.at2.n === '2 / 2' && r.at2.phase === 'set' && r.end.phase === 'wrap' && JSON.stringify(r.end.reps) === '[2]', r);

  // ---------- 5. 截圖：三種語言、三種寬度（SHOTS=1） ----------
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

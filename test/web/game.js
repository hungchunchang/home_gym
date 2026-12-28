// 運動遊戲：側欄「遊戲」→ 打氣球、躲橫桿、60 秒挑戰三張卡片（最高分、60 秒挑戰挑動作）；玩的時候整個畫面是鏡頭＋骨架，
// 開始前「整個人站進框裡」、「開始｜換鏡頭」；玩的時候右上角換鏡頭、結束；玩完結果卡片「再玩一次｜換一個遊戲」，記成一筆其他運動（source game）。
// 偵測身體的點用假的（__poseStub），相機是 Chrome 假的那一組（假裝有前後兩個）。
//   node test/web/game.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡  SHOTS=1 三種語言、三種寬度都截圖
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('game');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
// 截圖上那幾個位置（CSS px）的顏色。畫布上有畫不代表看得到（前鏡頭的影片曾經整個蓋在畫布上面），所以要看真的畫出來的畫面
const pixels = async (p, pts) => {
  const r = await p.send('Page.captureScreenshot', { format: 'png' });
  return p.ev(async (b64, pts) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const k = im.width / innerWidth;
    return pts.map(([x, y]) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3));
  }, r.result.data, pts);
};
const white = px => px.length > 0 && px.every(c => c.every(v => v >= 235));

const HELP = () => {
  const q = s => document.querySelector(s);
  window.__pose = null;
  window.__poseStub = { detect: () => window.__pose };
  const md = navigator.mediaDevices, gum = md.getUserMedia.bind(md), en = md.enumerateDevices.bind(md);
  window.__gums = [];
  md.enumerateDevices = async () => { const ds = await en(); const v = ds.find(d => d.kind === 'videoinput'); return v ? [...ds, { kind: 'videoinput', deviceId: 'back', label: 'back', groupId: 'b' }] : ds; };
  md.getUserMedia = c => { const v = c && c.video && typeof c.video === 'object' ? { ...c.video } : c.video; window.__gums.push(v && v.facingMode ? v.facingMode.ideal : null); return gum({ ...c, video: v }); };
  /* 一個站著的人（點是影片的 0–1）：knee 膝蓋的角度、lift 整個人往上（跳）、jack 手舉起來腳張開 */
  window.__body = ({ knee = 175, lift = 0, jack = false, step = 0, hk = 0 } = {}, ar) => {
    const v = q('.gm video'); ar = ar || (v && v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9);
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    const put = (i, x, y) => { P[i] = { x, y: y - lift, visibility: 0.99 }; };
    const th = knee * Math.PI / 180, L = 0.14;
    for (const [k, dx] of [[0, -0.03], [1, 0.03]]) {
      const kn = { x: 0.5 + dx, y: 0.7 };
      const up = (step === 1 && k === 0) || (step === -1 && k === 1) ? 0.05 : 0;   // 超慢跑：這一隻腳抬起來
      put(25 + k, kn.x, kn.y - up); put(27 + k, jack ? 0.5 + dx * 3.5 : kn.x, kn.y + L - up);
      if ((hk === 1 && k === 0) || (hk === -1 && k === 1)) { put(25 + k, kn.x + 0.08, kn.y - 0.16); put(27 + k, kn.x + 0.08, kn.y - 0.02); }   // 高抬腿：這一隻膝蓋抬到髖那麼高
      const hip = { x: kn.x - L * Math.sin(th) / ar, y: kn.y + L * Math.cos(th) };
      put(23 + k, hip.x, hip.y); put(11 + k, hip.x, hip.y - 0.24); put(13 + k, hip.x + dx, hip.y - (jack ? 0.32 : 0.12));
      put(15 + k, hip.x + dx * (jack ? 2.5 : 1.3), hip.y + (jack ? -0.42 : 0)); put(19 + k, P[15 + k].x, P[15 + k].y + lift);
      if (k === 0) put(0, 0.5, hip.y - 0.36);
    }
    return P;
  };
  window.__gm = () => {
    const G = window.__game, vis = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    return {
      on: !!q('.gm'), state: G && G.state, score: G && G.score, back: !!q('.gm.back'), inGame: document.body.classList.contains('in-game'),
      mirror: q('.gm-v') ? getComputedStyle(q('.gm-v')).transform : null,
      chip: vis(q('.gm-chip')) ? q('.gm-chip').textContent : null, chipOk: !!q('.gm-chip.ok'),
      foot: vis(q('.gm-foot')) ? [...q('.gm-foot').children].filter(vis).map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width), b.disabled]) : null,
      hud: vis(q('.gm-hud')), flipHud: vis(q('.gm-flip')), t: (q('.gm-t') || {}).textContent, big: vis(q('.gm-big')) ? q('.gm-big').textContent : null, cue: vis(q('.gm-cue')) ? q('.gm-cue').textContent : null,
      end: vis(q('.gm-end')) ? q('.gm-end').innerText.replace(/\s+/g, ' ').trim() : null,
      endBtns: vis(q('.gm-end')) ? [...q('.gm-end .gm-two').children].map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width)]) : null,
      ink: (() => { const cv = q('.gm-cv'); if (!cv || !cv.width) return 0; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let c = 0; for (let i = 3; i < d.length; i += 4 * 16) if (d[i]) c++; return c; })(),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  };
  window.__acts = () => [...S.activities.values()].filter(a => a.source === 'game');
};

(async () => {
  const p = await open(FILE, 'game', { media: true, plans: 0 });
  const { ev } = p;
  await ev(HELP);

  // ---------- 1. 開合跳的規則 ----------
  let r = await ev(() => {
    const run = seq => { const c = jackCounter(); let t = 0, x; for (const j of seq) x = c.push(__body({ jack: j }, 16 / 9), t += 100, 16 / 9); return x.reps; };
    return { three: run([false, true, false, true, false, true, false]), open: run([false, true, true, true]), none: run([false, false, false]) };
  });
  const j1 = r;
  r = await ev(() => {
    const c = stepCounter(); let t = 0;
    for (const st of [0, 1, -1, 1, -1, 1, -1, 1, -1, 0, 0]) c.push(__body({ step: st }, 16 / 9), t += 333);
    const still = stepCounter(); for (let i = 0; i < 10; i++) still.push(__body(), i * 100);
    const m = motionSteps(); let tt = 0;
    for (let i = 0; i < 120; i++) { tt += 50; m.push({ x: 0, y: i % 7 === 3 ? 13.5 : 9.8, z: 0.2 }, tt); }   // 每 0.35 秒落地一次，6 秒
    const calm = motionSteps(); for (let i = 0; i < 60; i++) calm.push({ x: 0, y: 9.8 + (i % 2 ? 0.2 : -0.2), z: 0 }, i * 50);
    return { cam: c.reps, still: still.reps, mot: m.reps, cad: cadenceOf(m.at, tt), calm: calm.reps };
  });
  check('J2 slow jog: alternating feet count a step per switch (8 switches = 7 steps), standing counts none; phone motion counts each landing (17 in 6 s, about 171 steps/min), holding still counts none',
    r.cam === 7 && r.still === 0 && r.mot === 17 && r.cad >= 165 && r.cad <= 180 && r.calm === 0, r);
  r = await ev(() => {
    /* 站著的人，再把髖（連肩膀）、膝蓋、腳踝在畫面上往下（正）或往上（負）移；每個姿勢連續 4 格（一格 0.1 秒） */
    const pose = (o = {}) => { const P = __body({}, 16 / 9), mv = (i, dy) => { P[i] = { ...P[i], y: P[i].y + (dy || 0) }; };
      for (const i of [11, 12, 23, 24]) mv(i, o.hip); mv(25, o.kL); mv(26, o.kR); mv(27, o.aL); mv(28, o.aR); return P; };
    const run = (c, seq) => { let t = 0; for (const o of seq) for (let i = 0; i < 4; i++) c.push(pose(o), t += 100, 16 / 9); return c.reps; };
    const S = {}, SIDE = { hip: 0.11 }, FRONT = { hip: 0.15, aL: 0.15, aR: -0.01, kL: 0.1 }, DIP = { hip: 0.03 }, HOP = { hip: -0.03, kL: -0.03, kR: -0.03, aL: -0.03, aR: -0.03 };
    const KL = { kL: -0.16, aL: -0.16 }, KR = { kR: -0.16, aR: -0.16 }, STL = { kL: -0.05, aL: -0.05 }, STR = { kR: -0.05, aR: -0.05 };
    const P0 = pose(), leg = (P0[27].y + P0[28].y) / 2 - (P0[23].y + P0[24].y) / 2;
    return {
      leg: +leg.toFixed(3),
      side: run(lungeCounter(), [S, SIDE, S, SIDE, S, SIDE, S]), front: run(lungeCounter(), [S, FRONT, S, FRONT, S]),
      lungeKnees: run(lungeCounter(), [S, KL, S, KR, S, KL, S, KR, S]), lungeSmall: run(lungeCounter(), [S, DIP, S, DIP, S, HOP, S, HOP, S]),
      knees: run(kneeCounter(), [S, KL, S, KR, S, KL, KL, S, KR, S]), steps: run(kneeCounter(), [S, STL, S, STR, S, STL, S, STR, S]), kneeLunge: run(kneeCounter(), [S, SIDE, S, FRONT, S, SIDE, S]),
    };
  });
  check('J3 lunge: the hips dropping toward the floor and back counts one, from the side (3) and facing the camera with the front foot lower in the picture (2); lifted knees, a small dip and hops count none',
    r.side === 3 && r.front === 2 && r.lungeKnees === 0 && r.lungeSmall === 0, r);
  check('J4 high knees: each knee lifted well above where it stands counts one (4, holding it up counts once); small steps and lunges count none',
    r.knees === 4 && r.steps === 0 && r.kneeLunge === 0, r);
  r = await ev(async () => {
    /* 節拍聲的排法：假的 AudioContext，時間自己撥 */
    const real = window.AudioContext; let now = 0, live = 0; const made = [];
    window.AudioContext = function () { return { get currentTime() { return now; }, state: 'running', resume: () => Promise.resolve(), close: () => Promise.resolve(), destination: {},
      createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() { live++; }, disconnect() { live--; } }),
      createOscillator: () => ({ frequency: {}, connect() {}, start: t => made.push(+t.toFixed(3)), stop() {} }) }; };
    const b = beatMaker(180); b.start();
    const first = made.slice(); now = 5; await __t.sleep(250);
    const later = made.slice(first.length); b.stop(); const n = made.length; now = 7; await __t.sleep(250);
    const res = { first, later, on: b.on, after: made.length - n };
    b.close(); window.AudioContext = real;
    const was = { sound: S.settings.sound, has: 'jogBeat' in S.settings, beat: S.settings.jogBeat };
    delete S.settings.jogBeat; S.settings.sound = false; res.quiet = jogBeatOn(); S.settings.jogBeat = true; res.asked = jogBeatOn(); delete S.settings.jogBeat; S.settings.sound = true; res.dflt = jogBeatOn();
    S.settings.sound = was.sound; if (was.has) S.settings.jogBeat = was.beat; else delete S.settings.jogBeat;
    return res;
  });
  check('S6 the beat is laid out on the audio clock a third of a second apart, about 0.8 s ahead; beats missed while the page was busy are skipped without shifting the grid; off stops laying out more; with 提示音 off the beat starts off unless its button was pressed',
    JSON.stringify(r.first) === '[0.05,0.383,0.717]' && r.later.length === 3 && r.later[0] >= 5 && r.later[0] < 5.34 && Math.abs(((r.later[0] - 0.05) * 3) % 1 - 0.5) > 0.49 && !r.on && r.after === 0 && r.quiet === false && r.asked === true && r.dflt === true, r);
  check('J1 jumping jacks: arms up and feet apart then back counts one (3 cycles = 3); staying open or never opening counts nothing', j1.three === 3 && j1.open === 0 && j1.none === 0, j1);

  // ---------- 2. 遊戲頁 ----------
  r = await ev(async () => {
    location.hash = '#/game'; await __t.until(() => document.querySelector('#main .gm-list'), 4000);
    const tab = document.querySelector('#tabs a.tab[data-tab="game"]');
    return { tab: tab && tab.textContent.trim(), on: tab && tab.classList.contains('on'), after: tab && tab.previousElementSibling.dataset.tab,
      cards: [...document.querySelectorAll('#main .gm-list .room-card')].map(c => [c.querySelector('h2').textContent, c.querySelector('.gm-best').textContent, c.querySelector('.gm-go').getAttribute('href')]),
      kinds: [...document.querySelectorAll('#main .gm-k')].map(b => [b.textContent, b.getAttribute('aria-pressed')]), over: __t.overflow() };
  });
  check('L1 the side menu has "遊戲" right after "紀錄"; the page lists 打氣球, 躲橫桿, 60 秒挑戰 with their best (0 to start) and a start link each',
    r.tab === '遊戲' && r.on && r.after === 'stats' && JSON.stringify(r.cards) === JSON.stringify([['打氣球', '最高 0 分', '#/game/balloon'], ['躲橫桿', '最高 0 分', '#/game/bar'], ['60 秒挑戰', '最高 0 下', '#/game/race/squat'], ['超慢跑', '最多 0 步', '#/game/jog/cam']]) && r.over === 0, r);
  check('L4 超慢跑 picks how to count steps (鏡頭 | 手機感應) and the time (5 | 10 | 20 | 30 分鐘, 10 picked)', JSON.stringify(r.kinds.slice(5)) === JSON.stringify([['鏡頭', 'true'], ['手機感應', 'false'], ['5 分鐘', 'false'], ['10 分鐘', 'true'], ['20 分鐘', 'false'], ['30 分鐘', 'false']]), r.kinds);
  check('L2 60 秒挑戰 picks the exercise: 深蹲 (picked), 伏地挺身, 開合跳, 弓箭步, 高抬腿', JSON.stringify(r.kinds.slice(0, 5)) === JSON.stringify([['深蹲', 'true'], ['伏地挺身', 'false'], ['開合跳', 'false'], ['弓箭步', 'false'], ['高抬腿', 'false']]), r.kinds);
  await p.shot(path.join(OUT, 'list-1728.png'));
  r = await ev(async () => { [...document.querySelectorAll('#main .gm-k')][2].click(); await __t.until(() => document.querySelector('#main .gm-k.on') && document.querySelector('#main .gm-k.on').textContent === '開合跳', 3000);
    return document.querySelector('#main .gm-list .room-card:nth-child(3) .gm-go').getAttribute('href'); });
  check('L3 picking 開合跳 changes the start link', r === '#/game/race/jack', r);

  // ---------- 3. 打氣球 ----------
  r = await ev(async () => {
    window.__gameSec = 6; window.__gameRand = () => 0.99; S.settings.camFacing = 'user';   // 自己冒出來的氣球都在右下角，碰不到
    location.hash = '#/game/balloon';
    await __t.until(() => document.querySelector('.gm video') && document.querySelector('.gm video').videoWidth && window.__game && !document.querySelector('.gm-start').disabled, 8000);
    await __t.sleep(300); return __gm();
  });
  check('B1 the game opens over the whole screen with the own (mirrored) camera; before start: dashed frame, "整個人站進框裡", "開始｜換鏡頭" the same width; no score bar yet',
    r.on && r.inGame && r.state === 'ready' && r.mirror !== 'none' && r.chip === '整個人站進框裡' && r.foot && r.foot.length === 2 && r.foot[0][0] === '開始' && r.foot[1][0] === '換鏡頭' && Math.abs(r.foot[0][1] - r.foot[1][1]) <= 1 && !r.hud, r);
  await p.shot(path.join(OUT, 'ready-1728.png'));
  r = await ev(async () => { window.__pose = __body(); await __t.sleep(300); return __gm(); });
  check('B2 a whole body in view: the chip turns green "看到了" and the skeleton is drawn', r.chip === '看到了' && r.chipOk && r.ink > 20, r);
  const JOINTS = () => ({ pts: [11, 12, 23, 24].map(i => __game.P(__pose[i])), left: __game.P({ x: 0.25, y: 0.5 })[0], mid: innerWidth / 2 });
  let j = await ev(JOINTS), px = await pixels(p, j.pts);
  check('B2b own camera: the skeleton shows on screen on top of the mirrored camera picture (white dots at the shoulders and hips), and a point on the camera\'s left is drawn on the right', white(px) && j.left > j.mid, { px, j });
  r = await ev(async () => { const n = __gums.length; document.querySelector('.gm-flip2').click(); await __t.until(() => __gums.length > n && document.querySelector('.gm.back') && document.querySelector('.gm video').videoWidth, 8000); await __t.sleep(200); return { ...__gm(), asked: __gums.slice(n), kept: S.settings.camFacing }; });
  check('B3 "換鏡頭" reopens asking for the back camera, remembered on this device; the back camera is not mirrored', r.back && r.mirror === 'none' && r.asked[0] === 'environment' && r.kept === 'environment', r);
  j = await ev(JOINTS); px = await pixels(p, j.pts);
  check('B3b back camera: the skeleton shows on screen too, and a point on the camera\'s left stays on the left', white(px) && j.left < j.mid, { px, j });
  r = await ev(async () => { document.querySelector('.gm-start').click(); await __t.sleep(200); const c = __gm(); await __t.until(() => __game.state === 'play', 5000); await __t.sleep(100); return { c, p: __gm() }; });
  check('B4 開始 counts down 3-2-1 then plays: score, time, and round 換鏡頭 / 結束 buttons on top', r.c.state === 'count' && /^[123]$/.test(r.c.big) && r.p.state === 'play' && r.p.hud && r.p.flipHud && !r.p.foot && /^0:0[56]$/.test(r.p.t), r);
  r = await ev(async () => {
    const lm = __body(); const [x, y] = __game.P(lm[15]);
    __game.balloons.push({ x, y, r: 40, born: performance.now(), color: '#f00', pts: 5 });
    await __t.until(() => __game.score > 0, 2000);
    const s1 = __game.score;
    for (let i = 0; i < 2; i++) { window.__pose = __body({ knee: 80 }); await __t.sleep(400); window.__pose = __body(); await __t.sleep(400); }
    await __t.until(() => __game.state === 'end' && __game.saved, 8000); await __t.sleep(200);
    return { s1, g: __gm(), a: __acts().map(a => ({ title: a.title, type: a.type, game: a.game, note: a.note, dur: a.durationSec })) };
  });
  check('B5 a hand on a balloon pops it (+5); squats while playing are counted', r.s1 === 5, r);
  check('B6 time up: the result card shows the score, balloons popped, squats, time, "記到今天的紀錄"; "再玩一次｜換一個遊戲" the same width',
    r.g.state === 'end' && /打氣球 · 時間到/.test(r.g.end) && /打破氣球 1/.test(r.g.end) && /深蹲 2 下/.test(r.g.end) && /記到今天的紀錄/.test(r.g.end) && r.g.endBtns && r.g.endBtns[0][0] === '再玩一次' && Math.abs(r.g.endBtns[0][1] - r.g.endBtns[1][1]) <= 1, r);
  check('B7 saved as an activity (cardio, source game) with the score and reps', r.a.length === 1 && r.a[0].title === '打氣球' && r.a[0].type === 'cardio' && r.a[0].game.id === 'balloon' && r.a[0].game.score === 5 && r.a[0].game.reps.squat === 2 && r.a[0].game.popped === 1 && r.a[0].dur >= 5, r.a);
  await p.shot(path.join(OUT, 'result-1728.png'));
  r = await ev(async () => { [...document.querySelectorAll('.gm-end button')][0].click(); await __t.sleep(200); return __gm(); });
  check('B8 再玩一次 goes back to the start screen with the score at 0', r.state === 'ready' && r.score === 0 && r.foot, r);

  // ---------- 4. 躲橫桿 ----------
  r = await ev(async () => {
    window.__gameSec = 9; window.__gameRand = () => 0.1;   // 都是頭那麼高的（要蹲）
    location.hash = '#/game/bar';
    await __t.until(() => window.__game && __game.id === 'bar' && !document.querySelector('.gm-start').disabled && document.querySelector('.gm video').videoWidth, 8000);
    window.__pose = __body(); await __t.sleep(200);
    document.querySelector('.gm-start').click(); await __t.until(() => __game.state === 'play', 5000);
    await __t.until(() => __game.bars.length, 4000); await __t.sleep(100);
    const cue = __gm().cue, b = __game.bars[0];
    await __t.until(() => performance.now() > b.at - 250, 4000);
    window.__pose = __body({ knee: 90 }); await __t.sleep(600); window.__pose = __body();
    await __t.until(() => __game.passed + __game.missed >= 1, 3000);
    const p1 = __game.passed;
    await __t.until(() => __game.passed + __game.missed >= 2, 5000);   // 第二根站著不動：沒躲過
    const m = __game.missed;
    await __t.until(() => __game.state === 'end' && __game.saved, 8000);
    return { cue, p1, m, g: __gm(), a: __acts().find(a => a.game.id === 'bar') };
  });
  check('R1 a bar at head height shows "蹲！"; squatting when it arrives dodges it, standing still misses the next one',
    r.cue === '蹲！' && r.p1 === 1 && r.m >= 1, r);
  check('R2 result card lists dodged / missed; saved with passed and missed', /躲過/.test(r.g.end) && /沒躲過/.test(r.g.end) && r.a && r.a.game.passed >= 1 && r.a.game.missed >= 1, r);

  // ---------- 5. 60 秒挑戰（開合跳），提早結束 ----------
  r = await ev(async () => {
    window.__gameSec = 60; window.__gameRand = null;
    location.hash = '#/game/race/jack';
    await __t.until(() => window.__game && __game.id === 'race' && !document.querySelector('.gm-start').disabled && document.querySelector('.gm video').videoWidth, 8000);
    window.__pose = __body(); await __t.sleep(200);
    document.querySelector('.gm-start').click(); await __t.until(() => __game.state === 'play', 5000);
    for (let i = 0; i < 3; i++) { window.__pose = __body({ jack: true }); await __t.sleep(300); window.__pose = __body(); await __t.sleep(300); }
    await __t.sleep(3600);
    const mid = __gm(), hudSc = document.querySelector('.gm-sc b').textContent;
    document.querySelector('.gm-x').click(); await __t.until(() => __game.state === 'end' && __game.saved, 4000);
    return { mid, hudSc, g: __gm(), a: __acts().find(a => a.game.id === 'race') };
  });
  check('C1 60 秒挑戰・開合跳: the big number counts the jumping jacks (3), the top left names the exercise', r.mid.big === '3' && r.hudSc === '開合跳' && r.mid.state === 'play', r);
  check('C2 結束 ends early; the result is saved with kind jack and score 3', r.g.state === 'end' && /60 秒挑戰・開合跳/.test(r.g.end) && !/時間到/.test(r.g.end) && r.a && r.a.game.kind === 'jack' && r.a.game.score === 3, r);
  r = await ev(async () => { [...document.querySelectorAll('.gm-end a')][0].click(); await __t.until(() => document.querySelector('#main .gm-list') && !document.querySelector('.gm'), 4000); await __t.sleep(200);
    const tr = () => { const v = document.querySelector('.gm video'); return v ? v.srcObject : null; };
    return { gone: !document.querySelector('.gm'), inGame: document.body.classList.contains('in-game'), best: document.querySelector('#main .gm-list .room-card:nth-child(3) .gm-best').textContent,
      bal: document.querySelector('#main .gm-list .room-card:nth-child(1) .gm-best').textContent, act: actSource(__acts()[0]) }; });
  check('C3 換一個遊戲 goes back to the list, camera closed; the bests show (60 秒挑戰 with 開合跳 picked: 3 下, 打氣球 5 分); the activity source reads 遊戲',
    r.gone && !r.inGame && r.best === '最高 3 下' && r.bal === '最高 5 分' && r.act === '遊戲', r);

  // ---------- 6. 超慢跑 ----------
  r = await ev(async () => {
    window.__gameSec = 8; window.__pose = __body();
    location.hash = '#/game/jog/cam';
    await __t.until(() => window.__game && __game.id === 'jog' && !document.querySelector('.gm-start').disabled && document.querySelector('.gm video').videoWidth, 8000);
    document.querySelector('.gm-start').click(); await __t.until(() => __game.state === 'play', 5000);
    for (let i = 0; i < 12; i++) { window.__pose = __body({ step: i % 2 ? -1 : 1 }); await __t.sleep(330); }
    const bb = document.querySelector('.gm-beatb');
    const mid = { ...__gm(), cad: document.querySelector('.gm-jog b').textContent, ok: !!document.querySelector('.gm-jog.ok'), sc: document.querySelector('.gm-sc').textContent,
      beat: { shown: !!bb && !bb.hidden, on: bb && bb.classList.contains('on'), pressed: bb && bb.getAttribute('aria-pressed'), playing: __game.beat.on, n: __game.beat.n } };
    bb.click(); await __t.sleep(100);
    mid.off = { setting: S.settings.jogBeat, playing: __game.beat.on, on: bb.classList.contains('on') };
    bb.click(); await __t.sleep(100);
    mid.again = { setting: S.settings.jogBeat, playing: __game.beat.on, on: bb.classList.contains('on') };
    window.__pose = __body();
    await __t.until(() => __game.state === 'end' && __game.saved, 8000);
    return { mid, g: __gm(), a: __acts().find(a => a.game.id === 'jog') };
  });
  check('S1 超慢跑 with the camera: alternating feet count steps; the steps top left, the cadence big at the bottom right, green near 180',
    r.mid.state === 'play' && r.mid.score === 11 && /^11步$/.test(r.mid.sc) && +r.mid.cad >= 165 && +r.mid.cad <= 195 && r.mid.ok, r.mid);
  check('S5 超慢跑 plays a 180-a-minute beat (on by default, the round 節拍聲 button lit); tapping it stops the beat and remembers off, tapping again brings it back',
    r.mid.beat.shown && r.mid.beat.on && r.mid.beat.pressed === 'true' && r.mid.beat.playing && r.mid.beat.n > 10 && r.mid.off.setting === false && !r.mid.off.playing && !r.mid.off.on && r.mid.again.setting === true && r.mid.again.playing && r.mid.again.on, { beat: r.mid.beat, off: r.mid.off, again: r.mid.again });
  check('S2 the result: steps, average cadence, how they were counted; saved as running with steps and avgCadence',
    /超慢跑 · 時間到/.test(r.g.end) && /平均步頻/.test(r.g.end) && /鏡頭/.test(r.g.end) && !/下/.test(r.g.end) && r.a && r.a.type === 'running' && r.a.steps === 11 && r.a.avgCadence > 0 && r.a.game.kind === 'cam' && r.a.game.score === 11, { end: r.g.end, a: r.a });
  r = await ev(async () => {
    location.hash = '#/game'; await __t.until(() => document.querySelector('#main .gm-list'), 4000);
    [...document.querySelectorAll('#main .gm-k')].find(b => b.textContent === '手機感應').click();
    await __t.until(() => document.querySelector('#main [data-game="jog"] .gm-go').getAttribute('href') === '#/game/jog/motion', 3000);
    const href = document.querySelector('#main [data-game="jog"] .gm-go').getAttribute('href'), kept = S.settings.jogMode;
    const n = __gums.length;
    location.hash = href; await __t.until(() => window.__game && __game.id === 'jog' && document.querySelector('.gm.motion'), 5000); await __t.sleep(300);
    const ready = { ...__gm(), jog: document.querySelector('.gm-jog').innerText.replace(/\s+/g, ' ').trim(), cams: __gums.length - n };
    document.querySelector('.gm-start').click(); await __t.until(() => __game.state === 'play', 5000);
    for (let i = 0; i < 100; i++) { window.dispatchEvent(new DeviceMotionEvent('devicemotion', { accelerationIncludingGravity: { x: 0, y: i % 7 === 3 ? 13.5 : 9.8, z: 0.2 }, interval: 50 })); await __t.sleep(50); }
    const mid = { ...__gm(), cad: document.querySelector('.gm-jog b').textContent };
    await __t.until(() => __game.state === 'end' && __game.saved, 8000);
    return { href, kept, ready, mid, g: __gm(), a: __acts().filter(a => a.game.id === 'jog').find(a => a.game.kind === 'motion') };
  });
  check('S3 手機感應: the start link and the choice are kept; no camera is opened; the start screen shows the target 180 steps/min and one 開始 button, no 換鏡頭',
    r.href === '#/game/jog/motion' && r.kept === 'motion' && r.ready.cams === 0 && r.ready.jog === '180 目標 180 步／分' && r.ready.foot && r.ready.foot.length === 1 && r.ready.foot[0][0] === '開始' && !r.ready.flipHud, r.ready);
  check('S4 phone motion: each landing counts a step, the cadence shows; the result is saved with kind motion', r.mid.score >= 12 && +r.mid.cad > 100 && r.a && r.a.steps >= 12 && /手機感應/.test(r.g.end), { mid: r.mid, a: r.a });

  // ---------- 7. 英文、日文、手機 ----------
  for (const [lang, w, hh] of [['zh', 390, 844], ['en', 390, 844], ['ja', 390, 844], ['en', 1280, 900], ['ja', 1280, 900]]) {
    if (!process.env.SHOTS && !(lang === 'zh' && w === 390)) continue;
    await p.size(w, hh);
    r = await ev(async lang => {
      if (LANG !== lang) { S.settings.lang = lang; saveSettings(); }
      location.hash = '#/game'; await __t.until(() => document.querySelector('#main .gm-list'), 4000); await __t.sleep(200);
      return { over: __t.overflow() };
    }, lang);
    await p.shot(path.join(OUT, `list-${lang}-${w}.png`));
    r = await ev(async () => { location.hash = '#/game/balloon'; await __t.until(() => window.__game && !document.querySelector('.gm-start').disabled && document.querySelector('.gm video').videoWidth, 8000); window.__pose = __body(); await __t.sleep(300); return __gm(); });
    if (lang === 'zh') check('M1 phone (390): the start screen fits, "開始｜換鏡頭" the same width, no sideways scroll', r.foot && r.foot.length === 2 && Math.abs(r.foot[0][1] - r.foot[1][1]) <= 1 && r.over === 0, r);
    await p.shot(path.join(OUT, `ready-${lang}-${w}.png`));
  }

  console.log(p.errs.length ? 'page errors: ' + p.errs.join(' | ') : 'no page errors');
  check('E1 no page errors', !p.errs.length, p.errs);
  await p.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

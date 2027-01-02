// 遊戲怎麼開始、鏡頭怎麼開：整個人站進框裡滿一下子就自己倒數（不用按「開始」），走出去就取消；
// 前鏡頭有超廣角的就用那一顆、變焦調到最小、照到的全部都看得到；手機橫放改要 4:3；手機直放、橫放「開始｜換鏡頭」的排法。
//   node test/web/game_start.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { HELP } = require('./lib/game_help.js');
const { SITE_DIR } = prepare(); const OUT = outDir('game_start');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const num = v => v && v.ideal != null ? v.ideal : v;   // 1280 和 { ideal: 1280 } 是一樣的意思
const IPHONE = `Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' });`;

(async () => {
  const p = await open(FILE, 'gamest', { media: true, plans: 0 });
  const { ev } = p;
  await ev(HELP);

  // ---------- 1. 站進框裡自己開始；前鏡頭盡量照廣 ----------
  let r = await ev(async () => {
    const q = x => document.querySelector(x);
    const st = () => ({ state: __game.state, auto: __game.auto, fill: q('.gm-start').classList.contains('auto'), frame: q('.gm-frame').classList.contains('ok'), big: q('.gm-big').hidden ? null : q('.gm-big').textContent });
    window.__gameAutoMs = 600; window.__gameSec = 6; window.__gameRand = () => 0.99; window.__pose = null; S.settings.camFacing = 'user';
    location.hash = '#/game'; await __t.until(() => q('#main .gm-list'), 4000);
    location.hash = '#/game/balloon';
    await __t.until(() => window.__game && __game.id === 'balloon' && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000);
    await __t.sleep(900); const empty = st();                                                          // 沒有人：不會開始
    window.__pose = __body(); await __t.sleep(250); const half = st();                                  // 站進來，還沒滿
    window.__pose = null; await __t.sleep(700); const left = st();                                      // 還沒滿就走掉
    window.__pose = __body(); await __t.until(() => __game.state === 'count', 3000); const count = st();   // 站滿了：自己倒數
    window.__pose = null; await __t.until(() => __game.state === 'ready', 3000); const cancel = st();      // 倒數到一半走出去：取消
    window.__pose = __body(); await __t.until(() => __game.state === 'play', 8000); const play = st();     // 再站進來：倒數、開始
    await __t.until(() => __game.state === 'end', 9000);
    [...document.querySelectorAll('.gm-end button')].find(b => b.textContent.trim() === '再玩一次').click(); await __t.sleep(200); const again = st();   // 人還站在框裡：重新算滿才開始
    await __t.until(() => __game.state === 'count', 3000); const again2 = st();
    window.__pose = null; await __t.until(() => __game.state === 'ready', 3000);
    q('.gm-start').click(); await __t.sleep(700); const manual = st();                                  // 用按的：沒有人在框裡也開始，倒數不會被取消
    await __t.until(() => __game.state === 'play', 5000); const manualPlay = st();
    q('.gm-x').click(); await __t.sleep(200);
    return { empty, half, left, count, cancel, play, again, again2, manual, manualPlay };
  });
  check('A1 nobody in the frame: the game waits; a whole body in the frame turns the frame green and starts filling the 開始 button; stepping out before it is full does not start',
    r.empty.state === 'ready' && !r.empty.fill && !r.empty.frame && r.half.state === 'ready' && r.half.fill && r.half.frame && r.left.state === 'ready' && !r.left.fill && !r.left.frame, { empty: r.empty, half: r.half, left: r.left });
  check('A2 staying in the frame starts the 3-2-1 countdown by itself, nothing pressed; stepping out during it goes back to waiting; stepping in again counts down and plays',
    r.count.state === 'count' && r.count.auto && /^[123]$/.test(r.count.big) && r.cancel.state === 'ready' && !r.cancel.auto && r.play.state === 'play', { count: r.count, cancel: r.cancel, play: r.play });
  check('A3 再玩一次 with the player still in the frame waits the full time again before counting down', r.again.state === 'ready' && r.again.fill && r.again2.state === 'count' && r.again2.auto, { again: r.again, again2: r.again2 });
  r.side = await ev(async () => {
    /* 畫面很寬、人站在旁邊（看得到整個人，但是不在框裡）：不會開始；走到框裡就會 */
    const q = x => document.querySelector(x), at = dx => __body().map(p => ({ ...p, x: p.x + dx }));
    location.hash = '#/game'; await __t.until(() => q('#main .gm-list'), 4000); window.__pose = at(0.35); location.hash = '#/game/balloon';
    await __t.until(() => window.__game && __game.id === 'balloon' && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000); await __t.sleep(1000);
    const out = { state: __game.state, chip: q('.gm-chip').textContent, ok: q('.gm-frame').classList.contains('ok') };
    window.__pose = at(0.05); await __t.until(() => __game.state === 'count', 3000); const inn = { state: __game.state, auto: __game.auto };
    window.__pose = null; const v = q('.gm video'), r = v.getBoundingClientRect(), V = __game.V;
    const res = { out, inn, fit: getComputedStyle(v).objectFit, V: [V.x, V.y, V.w, V.h].map(Math.round), box: [Math.round(r.width), Math.round(r.height)], ar: +(V.w / V.h).toFixed(3), cam: +(v.videoWidth / v.videoHeight).toFixed(3) };
    location.hash = '#/game'; await __t.sleep(200); return res;
  });
  check('A6 standing beside the frame (whole body seen, but not in the frame) does not start; stepping into the frame does',
    r.side.out.state === 'ready' && r.side.out.chip === '整個人站進框裡' && !r.side.out.ok && r.side.inn.state === 'count' && r.side.inn.auto, r.side);
  check('W4 everything the camera sees is on screen: the picture keeps its shape and nothing is cut off at the edges',
    r.side.fit === 'contain' && Math.abs(r.side.ar - r.side.cam) < 0.01 && r.side.V[0] >= 0 && r.side.V[1] >= 0 && r.side.V[0] + r.side.V[2] <= r.side.box[0] + 1 && r.side.V[1] + r.side.V[3] <= r.side.box[1] + 1 && (r.side.V[2] >= r.side.box[0] - 1 || r.side.V[3] >= r.side.box[1] - 1), r.side);
  check('A4 pressing 開始 still works with nobody in the frame, and that countdown is not cancelled', r.manual.state === 'count' && !r.manual.auto && r.manualPlay.state === 'play', { manual: r.manual, manualPlay: r.manualPlay });
  r = await ev(async () => {
    /* 超慢跑：在遊戲頁按「開始」那一下就把聲音開好，站進框裡自己開始以後，節拍聲用的就是那一個（iPhone 不在按的當下開就不會響）；
       中間畫面重畫一次（例如同步完）也還是那一個；離開遊戲只暫停、不關掉 */
    const q = x => document.querySelector(x);
    const real = window.AudioContext; let made = 0, resumed = 0, started = 0, state = 'suspended';
    beatCtx = null;
    window.AudioContext = function () { made++; return { get currentTime() { return performance.now() / 1000; }, get state() { return state; }, resume: () => { resumed++; state = 'running'; return Promise.resolve(); }, suspend: () => { state = 'suspended'; return Promise.resolve(); }, close: () => { state = 'closed'; return Promise.resolve(); }, destination: {},
      createGain: () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect() {}, disconnect() {} }),
      createOscillator: () => ({ frequency: {}, connect() {}, start: () => { started++; }, stop() {} }) }; };
    const was = { has: 'jogBeat' in S.settings, beat: S.settings.jogBeat };
    window.__gameAutoMs = 600; window.__gameSec = 6; window.__pose = null; S.settings.jogBeat = true; S.settings.camFacing = 'user';
    location.hash = '#/game'; await __t.until(() => q('#main .gm-list'), 4000);
    [...document.querySelectorAll('#main .gm-k')].find(b => b.textContent === '鏡頭').click();
    await __t.until(() => q('#main [data-game="jog"] .gm-go').getAttribute('href') === '#/game/jog/cam', 3000);
    q('#main [data-game="jog"] .gm-go').click();
    const atClick = { made, resumed };
    await __t.until(() => window.__game && __game.id === 'jog' && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000);
    refresh();   // 畫面整個重畫一次
    await __t.until(() => window.__game && __game.id === 'jog' && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000);
    window.__pose = __body(); await __t.until(() => __game.state === 'play', 8000); await __t.sleep(700);
    const res = { atClick, made, started, playing: __game.beat.on, auto: __game.auto, during: state };
    q('.gm-x').click(); await __t.sleep(200); location.hash = '#/game'; await __t.sleep(300);
    res.after = state; beatCtx = null; window.AudioContext = real;
    if (was.has) S.settings.jogBeat = was.beat; else delete S.settings.jogBeat;
    return res;
  });
  check('A5 超慢跑 started by standing in the frame still plays the beat: the sound is opened at the tap on the game page\'s 開始 link and that same one is used even after the screen was redrawn (none opened later without a tap); leaving the game pauses it',
    r.atClick.made === 1 && r.atClick.resumed === 1 && r.made === 1 && r.started >= 2 && r.playing && r.auto && r.during === 'running' && r.after === 'suspended', r);
  r = await ev(async () => {
    /* 假裝這顆鏡頭可以變焦（0.5–4，現在 1）：前鏡頭調到最小，後鏡頭不動；已經在最小就不調 */
    const q = x => document.querySelector(x);
    const md = navigator.mediaDevices, gum0 = md.getUserMedia, calls = []; let zoomNow = 1;
    md.getUserMedia = async c => { const s = await gum0(c), t = s.getVideoTracks()[0], gs = t.getSettings.bind(t);
      t.getCapabilities = () => ({ zoom: { min: 0.5, max: 4, step: 0.1 } }); t.getSettings = () => ({ ...gs(), zoom: zoomNow });
      t.applyConstraints = c2 => { calls.push(c2); return Promise.resolve(); }; return s; };
    window.__gameAutoMs = 1e9; window.__pose = null; S.settings.camFacing = 'user';
    const openGame = async () => { location.hash = '#/game'; await __t.until(() => q('#main .gm-list'), 4000); location.hash = '#/game/balloon'; await __t.until(() => window.__game && __game.id === 'balloon' && q('.gm video').videoWidth, 8000); await __t.sleep(150); };
    await openGame(); const front = calls.splice(0);
    const n = __gums.length; q('.gm-flip2').click(); await __t.until(() => __gums.length > n && q('.gm.back') && q('.gm video').videoWidth, 8000); await __t.sleep(150); const back = calls.splice(0);
    zoomNow = 0.5; S.settings.camFacing = 'user'; await openGame(); const atMin = calls.splice(0);
    md.getUserMedia = gum0; location.hash = '#/game'; await __t.sleep(200);
    return { front, back, atMin };
  });
  check('W1 a front camera that can zoom out further is set to its smallest zoom (the widest view), keeping the picture size it was asked for; the back camera is left as it is; nothing is done when it is already at the smallest',
    r.front.length === 1 && JSON.stringify(r.front[0].advanced) === '[{"zoom":0.5}]' && num(r.front[0].width) === 1280 && num(r.front[0].height) === 720 && r.back.length === 0 && r.atMin.length === 0, r);
  r = await ev(async () => {
    /* 假裝有兩顆前鏡頭：瀏覽器先給普通的那一顆，超廣角的要用 deviceId 另外開。mode：給哪一顆、開不開得起來 */
    const q = x => document.querySelector(x);
    const md = navigator.mediaDevices, gum0 = md.getUserMedia, en0 = md.enumerateDevices; let mode = {}, asked = [], open = 0, most = 0;
    const cap = (w, h, f) => () => ({ width: { min: 1, max: w }, height: { min: 1, max: h }, facingMode: [f] });
    const cams = () => [{ deviceId: 'front', label: 'Front Camera', getCapabilities: cap(4032, 3024, 'user') }, { deviceId: 'bw', label: 'Back Ultra Wide Camera', getCapabilities: cap(4032, 3024, 'environment') },
      ...(mode.one ? [] : [{ deviceId: 'fw', label: mode.tw ? '前置超廣角相機' : mode.sq ? 'Kamera 7' : 'Front Ultra Wide Camera', getCapabilities: mode.sq ? cap(4032, 4032, 'user') : cap(4032, 3024, 'user') }])].map(d => ({ kind: 'videoinput', groupId: '', ...d }));
    md.enumerateDevices = async () => cams();
    md.getUserMedia = async c => {
      const id = c.video.deviceId ? c.video.deviceId.exact : mode.first || 'front'; asked.push(c.video.deviceId ? id : c.video.facingMode.ideal);
      if (c.video.deviceId && mode.broken) throw new DOMException('x', 'OverconstrainedError');
      const s = await gum0({ video: { width: c.video.width, height: c.video.height } }), t = s.getVideoTracks()[0], d = cams().find(d => d.deviceId === id), gs = t.getSettings.bind(t), stop = t.stop.bind(t);
      open++; most = Math.max(most, open); t.stop = () => { if (t.readyState === 'live') open--; stop(); };
      Object.defineProperty(t, 'label', { value: d.label }); t.getCapabilities = d.getCapabilities; t.getSettings = () => ({ ...gs(), facingMode: 'user', deviceId: id }); return s; };
    window.__gameAutoMs = 1e9; window.__pose = null; S.settings.camFacing = 'user';
    const run = async m => { mode = m; asked = []; most = open; location.hash = '#/game'; await __t.until(() => q('#main .gm-list'), 4000); await __t.sleep(100); most = open; location.hash = '#/game/balloon';
      await __t.until(() => window.__game && __game.id === 'balloon' && q('.gm video').videoWidth, 8000); await __t.sleep(200); return { asked: asked.join(), using: q('.gm video').srcObject.getVideoTracks()[0].getSettings().deviceId, most, mirrored: !q('.gm.back'), err: !q('.gm-err').hidden }; };
    const res = { two: await run({}), tw: await run({ tw: true }), sq: await run({ sq: true }), already: await run({ first: 'fw' }), one: await run({ one: true }), broken: await run({ broken: true }) };
    md.getUserMedia = gum0; md.enumerateDevices = en0; location.hash = '#/game'; await __t.sleep(200);
    return res;
  });
  check('W2 with two front cameras the ultra wide one is used, found by its name (English or 繁中) or by its square sensor; the first one is closed before the other opens; still mirrored',
    ['two', 'tw', 'sq'].every(k => r[k].asked === 'user,fw' && r[k].using === 'fw' && r[k].most === 1 && r[k].mirrored && !r[k].err), r);
  check('W3 nothing is reopened when the browser already gave the ultra wide one or there is only one front camera; when the ultra wide one does not open, the usual one is used',
    r.already.asked === 'user' && r.already.using === 'fw' && r.one.asked === 'user' && r.one.using === 'front' && r.broken.asked === 'user,fw,user' && r.broken.using === 'front' && !r.broken.err, r);

  await p.size(1440, 640);
  r = await ev(async () => {
    /* 很寬很扁的視窗（比鏡頭畫面還扁）：按鈕都在螢幕裡，畫骨架的那一層跟螢幕一樣大（才對得到人） */
    const q = x => document.querySelector(x), bx = s => { const r = q(s).getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map(Math.round); };
    window.__gameAutoMs = 1e9; S.settings.camFacing = 'user'; location.hash = '#/game/balloon';
    await __t.until(() => window.__game && __game.id === 'balloon' && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000); await __t.sleep(200);
    return { win: [0, 0, innerWidth, innerHeight], cv: bx('.gm-cv'), ov: bx('.gm-ov'), start: bx('.gm-start'), flip: bx('.gm-flip2'), frame: bx('.gm-frame') };
  });
  check('W5 in a wide, short window the buttons stay on screen below the frame and the layer the skeleton is drawn on is exactly the size of the screen',
    r.cv.join() === r.win.join() && r.ov.join() === r.win.join() && r.start[3] <= r.win[3] && r.flip[3] <= r.win[3] && r.frame[3] <= r.start[1] && r.frame[1] >= 0, r);

  check('E1 no page errors', !p.errs.length, p.errs);
  await p.close();

  // ---------- 2. 手機：日文（字最長）直放，再轉成橫的 ----------
  const pj = await open(FILE + '?lang=ja', 'gamest-ja', { media: true, plans: 0, w: 390, h: 844, pre: IPHONE });
  await pj.ev(HELP);
  r = await pj.ev(async () => {
    const md = navigator.mediaDevices, g0 = md.getUserMedia; window.__sizes = []; md.getUserMedia = c => { window.__sizes.push([c.video.width.ideal, c.video.height.ideal].join('x')); return g0(c); };
    location.hash = '#/game/balloon';
    await __t.until(() => window.__game && !document.querySelector('.gm-start').disabled && document.querySelector('.gm video').videoWidth, 8000); await __t.sleep(200);
    return { ...__gm(), lang: LANG, sizes: __sizes.join(), rows: [...document.querySelector('.gm-foot').children].map(b => Math.round(b.scrollHeight)), cut: [...document.querySelector('.gm-foot').children].map(b => b.scrollWidth - b.clientWidth) };
  });
  check('M2 phone upright (390) in Japanese: "始める｜カメラ切替" are the same width, nothing cut off, no sideways scroll; the camera is asked for 1280x720 (tall when upright)',
    r.lang === 'ja' && r.foot && r.foot.length === 2 && r.foot[0][0] === '始める' && Math.abs(r.foot[0][1] - r.foot[1][1]) <= 1 && r.cut.every(x => x <= 0) && r.rows[0] === r.rows[1] && r.over === 0 && r.sizes === '1280x720', r);
  await pj.shot(path.join(OUT, 'ready-ja-390.png'));
  await pj.size(844, 390);
  r = await pj.ev(async () => {
    await __t.until(() => __sizes.length > 1 && document.querySelector('.gm video').videoWidth, 5000); await __t.sleep(400);
    const bx = s => { const r = document.querySelector(s).getBoundingClientRect(); return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom) }; };
    return { sizes: __sizes.join(), cv: bx('.gm-cv'), frame: bx('.gm-frame'), start: bx('.gm-start'), flip: bx('.gm-flip2'), chip: bx('.gm-chip'), V: [__game.V.x, __game.V.y, __game.V.w, __game.V.h].map(Math.round), over: __t.overflow(), h: innerHeight, w: innerWidth };
  });
  const apart = (a, b) => a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t;
  check('M3 turning the phone on its side before the start reopens the camera at 4:3 (1280x960, a third more top to bottom); the buttons stand at the right, the same width, and the frame uses the whole height without touching them or the hint',
    r.sizes === '1280x720,1280x960' && r.start.r - r.start.l === r.flip.r - r.flip.l && r.start.l > r.w / 2 && r.start.b <= r.flip.t && r.flip.b <= r.h && apart(r.frame, r.start) && apart(r.frame, r.flip) && apart(r.frame, r.chip) && r.frame.b - r.frame.t > r.h * 0.85 && r.cv.b === r.h && r.cv.r === r.w && r.over === 0, r);
  await pj.shot(path.join(OUT, 'ready-ja-844.png'));
  await pj.size(390, 844);
  r = await pj.ev(async () => {
    /* 相機還沒打開（等人按「允許」）的時候，框就已經在之後的位置：不會先小小一個、打開以後才變大 */
    const q = x => document.querySelector(x), md = navigator.mediaDevices, g0 = md.getUserMedia, bx = () => { const r = q('.gm-frame').getBoundingClientRect(); return [r.left, r.top, r.width, r.height].map(Math.round); };
    const c = Object.assign(document.createElement('canvas'), { width: 720, height: 1280 }), x = c.getContext('2d'); let n = 0, give = null;
    const iv = setInterval(() => { x.fillStyle = n++ % 2 ? '#456' : '#465'; x.fillRect(0, 0, 720, 1280); }, 40);
    md.getUserMedia = () => new Promise(res => { give = () => res(c.captureStream(25)); });
    location.hash = '#/game'; await __t.until(() => q('#main .gm-list'), 4000); location.hash = '#/game/balloon';
    await __t.until(() => give && q('.gm-frame'), 4000); await __t.sleep(300);
    const wait = bx(); give(); await __t.until(() => q('.gm video').videoWidth === 720, 5000); await __t.sleep(300); const on = bx();
    clearInterval(iv); md.getUserMedia = g0; location.hash = '#/game'; await __t.sleep(200);
    return { wait, on, h: innerHeight };
  });
  check('M4 while the camera is still being opened the frame already has the place and size it will have (upright phone), so it does not jump',
    r.wait.every((v, i) => Math.abs(v - r.on[i]) <= 2) && r.on[3] > r.h * 0.6, r);
  await pj.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
  await pj.ev(async () => {
    /* 超慢跑直接從網址打開（沒按過遊戲頁的「開始」）：手指碰一下畫面，聲音要在瀏覽器認得的那一下打開 */
    window.__real = window.AudioContext; window.__acts = []; beatCtx = null; S.settings.jogBeat = true; window.__gameAutoMs = 1e9;
    window.AudioContext = function () { const note = () => __acts.push(!!(navigator.userActivation && navigator.userActivation.isActive)); note(); return { currentTime: 0, state: 'suspended', resume: () => { note(); return Promise.resolve(); }, suspend: () => Promise.resolve(), close: () => Promise.resolve() }; };
    location.hash = '#/game/jog/cam'; await __t.until(() => window.__game && __game.id === 'jog' && document.querySelector('.gm'), 5000); await __t.sleep(5200);   // 前面按過的那一下過期（瀏覽器大約 5 秒）
    window.__acts = [];
  });
  await pj.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 195, y: 330 }] });
  await pj.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  r = await pj.ev(async () => { await __t.sleep(200); const acts = window.__acts; window.AudioContext = window.__real; beatCtx = null; location.hash = '#/game'; await __t.sleep(200); return acts; });
  check('A7 超慢跑 opened from its address: touching the screen with a finger opens the sound at the moment the browser accepts as a tap', r.length >= 2 && r[0] === true && r[1] === true, r);
  // ---------- 3. 還沒開始的時候左上角有「戻る」（返回）：手機從主畫面打開沒有瀏覽器的上一頁 ----------
  r = await pj.ev(async () => {
    const q = x => document.querySelector(x), vis = e => !!e && !e.hidden && e.getClientRects().length > 0, box = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); };
    const hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3], top = e => { const b = e.getBoundingClientRect(); return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); };
    window.__gameAutoMs = 1e9; window.__pose = null;
    location.hash = '#/game/balloon'; await __t.until(() => window.__game && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000); await __t.sleep(200);
    const bk = q('.gm-back'), a = { ready: vis(bk), label: bk.getAttribute('aria-label'), box: box(bk), chip: box(q('.gm-chip')), frame: box(q('.gm-frame')), onTop: bk.contains(top(bk)), inW: innerWidth };
    a.clear = !hit(a.box, a.chip) && !hit(a.box, a.frame);
    q('.gm-start').click(); await __t.until(() => __game.state === 'play', 6000); a.play = [vis(bk), vis(q('.gm-x'))];
    q('.gm-x').click(); await __t.until(() => __game.state === 'end', 3000); await __t.sleep(100); a.end = vis(bk);
    [...document.querySelectorAll('.gm-end button')][0].click(); await __t.sleep(200); a.again = [__game.state, vis(bk)];
    bk.click(); await __t.until(() => !q('.gm') && location.hash === '#/game', 3000).catch(() => {}); a.back = [!q('.gm'), location.hash];
    /* 相機打不開的卡片上面也按得到 */
    const md = navigator.mediaDevices, gum = md.getUserMedia; md.getUserMedia = () => Promise.reject(new Error('NotAllowedError'));
    location.hash = '#/game/bar'; await __t.until(() => vis(q('.gm-err')), 5000); await __t.sleep(100);
    const b2 = q('.gm-back'); a.err = [vis(b2), b2.contains(top(b2)), !hit(box(b2), box(q('.gm-err .gm-card')))];
    md.getUserMedia = gum; b2.click(); await __t.until(() => !q('.gm') && location.hash === '#/game', 3000).catch(() => {}); a.errBack = [!q('.gm'), location.hash];
    return a;
  });
  check('K1 phone (Japanese) before the start: a round 戻る button is at the top left, inside the screen, not touching the hint or the frame, and nothing covers it',
    r.ready && r.label === '戻る' && r.onTop && r.clear && r.box[0] >= 0 && r.box[1] >= 0 && r.box[2] <= r.inW / 2, r);
  check('K2 it is hidden while playing (the 終了 button is there instead) and on the result card; after もう一度 it is back, and pressing it closes the game and returns to the games page',
    r.play[0] === false && r.play[1] === true && r.end === false && r.again[0] === 'ready' && r.again[1] === true && r.back[0] && r.back[1] === '#/game', r);
  check('K3 when the camera does not open the button is still there above the card, not on it, and goes back to the games page', r.err.every(Boolean) && r.errBack[0] && r.errBack[1] === '#/game', r);
  await pj.send('Emulation.setDeviceMetricsOverride', { width: 844, height: 390, deviceScaleFactor: 1, mobile: false });
  r = await pj.ev(async () => {
    const q = x => document.querySelector(x), box = e => { const b = e.getBoundingClientRect(); return [b.left, b.top, b.right, b.bottom].map(Math.round); }, hit = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
    location.hash = '#/game/balloon'; await __t.until(() => window.__game && q('.gm video').videoWidth && !q('.gm-start').disabled, 8000); await __t.sleep(700);
    const a = { bk: box(q('.gm-back')), chip: box(q('.gm-chip')), frame: box(q('.gm-frame')), foot: box(q('.gm-foot')) };
    a.clear = !hit(a.bk, a.chip) && !hit(a.bk, a.frame) && !hit(a.bk, a.foot) && !hit(a.chip, a.frame);
    location.hash = '#/game'; await __t.sleep(200); return a;
  });
  check('K4 phone on its side: the button is at the top left with the hint below it; neither touches the frame or the buttons at the right', r.clear && r.chip[1] >= r.bk[3], r);
  check('E2 no page errors (phone)', !pj.errs.length, pj.errs);
  await pj.close();

  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// 運動遊戲：側欄「遊戲」→ 打氣球、躲橫桿、60 秒挑戰三張卡片（最高分、60 秒挑戰挑動作）；玩的時候整個畫面是鏡頭＋骨架，
// 開始前「整個人站進框裡」、「開始｜換鏡頭」；玩的時候右上角換鏡頭、結束；玩完結果卡片「再玩一次｜換一個遊戲」，記成一筆其他運動（source game）。
// 偵測身體的點用假的（__poseStub），相機是 Chrome 假的那一組（假裝有前後兩個）。
//   node test/web/game.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡  SHOTS=1 三種語言、三種寬度都截圖
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('game');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };

const HELP = () => {
  const q = s => document.querySelector(s);
  window.__pose = null;
  window.__poseStub = { detect: () => window.__pose };
  const md = navigator.mediaDevices, gum = md.getUserMedia.bind(md), en = md.enumerateDevices.bind(md);
  window.__gums = [];
  md.enumerateDevices = async () => { const ds = await en(); const v = ds.find(d => d.kind === 'videoinput'); return v ? [...ds, { kind: 'videoinput', deviceId: 'back', label: 'back', groupId: 'b' }] : ds; };
  md.getUserMedia = c => { const v = c && c.video && typeof c.video === 'object' ? { ...c.video } : c.video; window.__gums.push(v && v.facingMode ? v.facingMode.ideal : null); return gum({ ...c, video: v }); };
  /* 一個站著的人（點是影片的 0–1）：knee 膝蓋的角度、lift 整個人往上（跳）、jack 手舉起來腳張開 */
  window.__body = ({ knee = 175, lift = 0, jack = false } = {}, ar) => {
    const v = q('.gm video'); ar = ar || (v && v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9);
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    const put = (i, x, y) => { P[i] = { x, y: y - lift, visibility: 0.99 }; };
    const th = knee * Math.PI / 180, L = 0.14;
    for (const [k, dx] of [[0, -0.03], [1, 0.03]]) {
      const kn = { x: 0.5 + dx, y: 0.7 };
      put(25 + k, kn.x, kn.y); put(27 + k, jack ? 0.5 + dx * 3.5 : kn.x, kn.y + L);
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
  check('J1 jumping jacks: arms up and feet apart then back counts one (3 cycles = 3); staying open or never opening counts nothing', r.three === 3 && r.open === 0 && r.none === 0, r);

  // ---------- 2. 遊戲頁 ----------
  r = await ev(async () => {
    location.hash = '#/game'; await __t.until(() => document.querySelector('#main .gm-list'), 4000);
    const tab = document.querySelector('#tabs a.tab[data-tab="game"]');
    return { tab: tab && tab.textContent.trim(), on: tab && tab.classList.contains('on'), after: tab && tab.previousElementSibling.dataset.tab,
      cards: [...document.querySelectorAll('#main .gm-list .room-card')].map(c => [c.querySelector('h2').textContent, c.querySelector('.gm-best').textContent, c.querySelector('.gm-go').getAttribute('href')]),
      kinds: [...document.querySelectorAll('#main .gm-k')].map(b => [b.textContent, b.getAttribute('aria-pressed')]), over: __t.overflow() };
  });
  check('L1 the side menu has "遊戲" right after "紀錄"; the page lists 打氣球, 躲橫桿, 60 秒挑戰 with their best (0 to start) and a start link each',
    r.tab === '遊戲' && r.on && r.after === 'stats' && JSON.stringify(r.cards) === JSON.stringify([['打氣球', '最高 0 分', '#/game/balloon'], ['躲橫桿', '最高 0 分', '#/game/bar'], ['60 秒挑戰', '最高 0 下', '#/game/race/squat']]) && r.over === 0, r);
  check('L2 60 秒挑戰 picks the exercise: 深蹲 (picked), 伏地挺身, 開合跳', JSON.stringify(r.kinds) === JSON.stringify([['深蹲', 'true'], ['伏地挺身', 'false'], ['開合跳', 'false']]), r.kinds);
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
  r = await ev(async () => { const n = __gums.length; document.querySelector('.gm-flip2').click(); await __t.until(() => __gums.length > n && document.querySelector('.gm.back') && document.querySelector('.gm video').videoWidth, 8000); await __t.sleep(200); return { ...__gm(), asked: __gums.slice(n), kept: S.settings.camFacing }; });
  check('B3 "換鏡頭" reopens asking for the back camera, remembered on this device; the back camera is not mirrored', r.back && r.mirror === 'none' && r.asked[0] === 'environment' && r.kept === 'environment', r);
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

  // ---------- 6. 英文、日文、手機 ----------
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

// 訓練畫面在每一種螢幕上都放得下：手機直放、手機橫放（架在腳架上從旁邊拍）、平板直放和橫放、矮的筆電。
// 主要的按鈕（開始、做完這一組、再做一組…）不用捲就按得到、不會往旁邊多出來；鏡頭畫面看得到（有示範影片又有自己錄過的影片也一樣，本來手機上那一格是空的）；
// 幾下、重量那兩格的字不會被切掉；字放到最大、休息超過 10 分鐘，倒數的數字也不會壓到旁邊的 − ＋；沒開鏡頭時兩個開關不蓋到影片的播放鍵。
// 直接用瀏覽器打開 SITE_DIR 裡的 運動筆記.html（沒有雲端）。相機是 Chrome 假的那一組；瀏覽器是靜音的無頭 Chrome。
//   node test/web/train_fit.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('train_fit');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PLAN = { schema: 'workout-plan/v1', title: '放得下', notes: '',
  exercises: [{ id: 'tf_a', name: '壺鈴深蹲', catalogId: 'Bodyweight_Squat', bodyParts: ['腿'], cues: ['腳跟踩穩'], youtube: { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', title: '示範', from: 12, to: 47 } },
    { id: 'tf_b', name: '單手彎舉', catalogId: 'Dumbbell_Bicep_Curl', bodyParts: ['手'], cues: ['手肘不動'] }],
  sessions: [{ title: '放得下', items: [{ exerciseId: 'tf_a', sets: 3, reps: 12, weightKg: 12.5, restSec: 60, note: '膝蓋不舒服就蹲淺一點' }, { exerciseId: 'tf_b', sets: 2, reps: 10, perSide: true, weightKg: 102.5, restSec: 30 }] }] };
const SIZES = [[390, 844], [390, 664], [844, 390], [740, 340], [768, 1024], [820, 1090], [1024, 768], [1024, 690], [1180, 740], [1366, 650], [1728, 1000]];
const HELP = () => {
  const vis = e => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden', all = s => [...document.querySelectorAll('#main ' + s)], q = s => document.querySelector('#main ' + s), R = e => e.getBoundingClientRect();
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  /* 名稱、角落的鏡頭、開關：哪兩個互相蓋到 */
  const over = ss => { const b = ss.map(s => q('.rdp ' + s)).filter(vis).map(R), out = []; b.forEach((x, i) => b.slice(i + 1).forEach((y, j) => { if (x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1) out.push(i + '+' + (i + 1 + j)); })); return out; };
  window.__look = () => {
    const bs = all('.big-btn').filter(vis), cam = [...all('.ac-view video'), ...all('.rs-pip video')].filter(vis)[0], num = [...all('.fr-num > .rest-num'), ...all('.wr-rest > b')].filter(vis)[0], adjs = all('.fr-adj').filter(vis), sw = q('.sw-row'), st = q('.vp-stage');
    let hit = null; if (num && adjs.length) { const g = document.createRange(); g.selectNodeContents(num); const a = R(g); hit = Math.max(...adjs.map(R).map(b => a.bottom > b.top && a.top < b.bottom ? Math.round(b.left < a.left ? b.right - a.left : a.right - b.left) : -99)); }   // − 在倒數左邊、＋ 在右邊：兩顆都不能碰到數字
    return { n: bs.length, big: num ? Math.round(parseFloat(getComputedStyle(num).fontSize)) : null, low: bs.length ? Math.round(Math.max(...bs.map(b => R(b).bottom)) - innerHeight) : 999, side: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      cam: cam ? [Math.round(R(cam).width), Math.round(R(cam).height)] : null, panes: all('.tr-pane-h').filter(vis).map(e => e.innerText.trim()), hit,
      tabs: all('.rd-tabs button').filter(vis).map(e => e.innerText.trim()), at: (q('.rdp') || { dataset: {} }).dataset.at || null, over: over(['.rd-tabs', '.ac-view', '.sw-row']),
      cut: all('.tr-target').filter(vis).filter(e => [...e.children].some(c => vis(c) && (R(c).right > R(e).right - 2 || c.getClientRects().length > 1))).map(e => e.innerText.replace(/\s+/g, ' ')),
      sw: sw && st && vis(sw) ? Math.round(R(st).bottom - R(sw).bottom) : null };
  };
  /* 用假的相機錄一小段，當成上次錄的 */
  window.__clip = async exId => { const st = await navigator.mediaDevices.getUserMedia({ video: true }), rec = new MediaRecorder(st), ch = []; rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(r => { rec.onstop = r; });
    rec.start(); await __t.sleep(700); rec.stop(); await done; st.getTracks().forEach(t => t.stop());
    return addVideo(S.exercises.get(exId), new Blob(ch, { type: rec.mimeType.split(';')[0] }), { source: 'camera', logId: 'log_before', recordedAt: new Date(Date.now() - 864e5).toISOString() }); };
  window.__big = async phase => { document.querySelector('#main .big-btn').click(); await __t.until(() => __it() && __it().phase === phase, 5000); await __t.sleep(phase === 'set' ? 900 : 300); await __t.frames(2); };
};
(async () => {
  /* 不載入真的骨架模型：沒有顯示卡的電腦（GitHub）上它會自己印錯誤訊息。換語言會重新載入網頁，所以放在 pre */
  const p = await open(FILE, 'train_fit', { media: true, w: 390, h: 844, pre: 'window.__poseStub = { detect: () => null };' }), { ev } = p;
  await ev(HELP);
  await ev(async raw => { S.settings.recCountdown = 0; saveSettings(); raw.weekOf = ymd(mondayOf(new Date())); const v = validatePlan(raw); if (v.errors.length) throw new Error(v.errors.join('；'));
    window.__pl = await commitPlanImport(v); for (const it of __pl.sessions[0].items) await __clip(it.exerciseId); }, PLAN);
  /* 每一種大小看一次；bad 是放不下的 */
  const each = async (state, shot) => { const out = {}; for (const [w, h] of SIZES) { await p.size(w, h); out[w + 'x' + h] = await ev(async () => { scrollTo(0, 0); await __t.frames(3); return __look(); }); if (shot && (w === 1024 || w === 844)) await p.shot(path.join(OUT, `${state}-${w}x${h}.png`)); } return out; };
  const bad = o => Object.entries(o).filter(([, x]) => !x.n || x.low > 0 || x.side > 0 || x.cut.length).map(([k, x]) => [k, x.low, x.side, x.cut]);
  const noCam = o => Object.entries(o).filter(([, x]) => !x.cam || x.cam[0] < 150 || x.cam[1] < 120).map(([k, x]) => [k, x.cam]);

  // ---------- 1 照課表練：有重量、有示範影片、也有自己上次錄的 ----------
  await ev(async () => { startSession(__pl, __pl.sessions[0]); await __t.until(() => document.querySelector('#main .tr.cam .big-btn'), 6000); await __t.sleep(500); });
  let r = await each('ready', true); const page = k => ev(k => { const b = document.querySelector(`#main .rd-tabs [data-k="${k}"]`); b.click(); }, k);
  check('F1 before a set, on every screen size: the start button is on the screen, nothing sticks out sideways, reps and weight are whole', bad(r).length === 0, bad(r));
  check('F3 before the set the three pages 示範｜鏡頭｜上次 are named on every size, 示範 first, with the camera picture small in the corner; the switches are clear of the player\'s own buttons at the bottom (3 rem or more above the edge)',
    Object.values(r).every(x => /^示範\|鏡頭\|上次 \d+\/\d+$/.test(x.tabs.join('|')) && x.at === 'demo' && x.cam && x.cam[1] >= 60 && x.sw > 48 && !x.over.length), Object.entries(r).map(([k, x]) => [k, x.tabs, x.at, x.cam, x.sw, x.over]));
  await page('cam'); r = await each('ready-cam', true);
  check('F2 the camera picture is there on every size, also for an exercise with a demo video and an earlier recording of mine (it used to be an empty box on phones)', noCam(r).length === 0, noCam(r));
  await ev(() => __big('set')); r = await each('doing', true);
  check('F4 during the set: 做完這一組 is on the screen everywhere and the camera picture stays', bad(r).length === 0 && noCam(r).length === 0, [bad(r), noCam(r)]);
  await ev(() => __big('rest')); r = await each('rest', true);
  check('F5 resting between sets: the button is on the screen everywhere, the countdown never touches the − and ＋ buttons and is never tiny', bad(r).length === 0 && Object.values(r).every(x => x.hit !== null && x.hit < 0), [bad(r), Object.entries(r).map(([k, x]) => [k, x.hit])]);

  // ---------- 2 字放到最大、休息 10 分鐘以上 ----------
  await ev(() => { document.documentElement.dataset.fs = 'xl'; const it = __it(); it.restEndsAt = Date.now() + 612000; it.restTotal = 612; }); await p.ev(() => __t.sleep(400));
  r = await each('rest-xl');
  check('F6 the largest text and a rest of over ten minutes: still no overlap, the button still on the screen', bad(r).filter(([k]) => k !== '740x340').length === 0 && Object.values(r).every(x => x.hit < 0), [bad(r), Object.entries(r).map(([k, x]) => [k, x.hit])]);
  await ev(() => { delete document.documentElement.dataset.fs; });

  // ---------- 3 每邊幾下＋很重的重量；沒開鏡頭、框裡是影片 ----------
  await ev(async () => { const l = __log(); l.cursor = 1; await persist('logs', l); location.hash = '#/plans'; await __t.sleep(200); location.hash = '#/train/' + l.id; await __t.until(() => document.querySelector('#main .tr .big-btn'), 5000); await __t.sleep(700); });
  r = await each('heavy');
  check('F7 「每邊 10 下」 next to 「102.5 公斤」 fits on every size', bad(r).length === 0, bad(r));
  await ev(async () => { for (let i = 0; i < 3; i++) { const b = document.querySelector('#main .sw.on'); if (!b) break; b.click(); await __t.frames(3); } await __t.sleep(200); });
  r = await each('camoff');
  check('F8 camera off: 示範 and 上次 are left, the switches stay in the frame, nothing covers anything', bad(r).length === 0 && Object.values(r).every(x => x.sw > 0 && x.tabs.length === 2 && x.at === 'demo' && !x.over.length), [bad(r), Object.entries(r).map(([k, x]) => [k, x.sw, x.tabs, x.over])]);

  // ---------- 4 直接開始 ----------
  await p.size(1024, 768);
  await ev(async () => { await endLog(__log(), nowISO()); location.hash = '#/'; await __t.sleep(200); startFree(); await __t.until(() => /train/.test(location.hash) && document.querySelector('#main .tr .big-btn'), 6000); await __t.sleep(900); if (__it().phase !== 'set') await __big('set'); });
  r = await each('free-doing', true);
  check('F9 a free workout during a set: 做完這一組 is on the screen on every size', bad(r).length === 0, bad(r));
  await ev(() => __big('rest')); r = await each('free-rest', true);
  check('F10 a free workout between sets: 再做一組 and 換下一個動作 are on the screen on every size, the countdown never touches the − and ＋ buttons and is never tiny', bad(r).length === 0 && Object.values(r).every(x => x.n === 2 && x.hit < 0 && x.big >= 44), [bad(r), Object.entries(r).map(([k, x]) => [k, x.n, x.hit, x.big])]);

  // ---------- 5 英文、日文：字比較長的那兩格 ----------
  await ev(async () => { await endLog(__log(), nowISO()); });
  for (const lang of ['en', 'ja']) {
    await ev(l => { setLang(l); }, lang).catch(() => {}); await new Promise(ok => setTimeout(ok, 1500)); await p.inject(); await ev(HELP);
    const o = {};
    for (const k of [0, 1]) {
      await p.size(390, 844);
      await ev(async k => { let l = __log(); if (!l) { const pl = [...S.plans.values()].find(x => x.title === '放得下'); startSession(pl, pl.sessions[0]); await __t.until(() => __log(), 4000); l = __log(); }
        l.cursor = k; await persist('logs', l); location.hash = '#/plans'; await __t.sleep(200); location.hash = '#/train/' + l.id; await __t.until(() => document.querySelector('#main .tr .big-btn'), 5000); await __t.sleep(600); }, k);
      for (const [w, h] of [[360, 740], [390, 844], [844, 390], [740, 340], [820, 1090], [1024, 768], [1280, 800]]) { await p.size(w, h); o[k + ' ' + w + 'x' + h] = await ev(async () => { await __t.frames(3); return __look(); }); }
    }
    check(`F11 ${lang}: reps and weight are whole and the button is on the screen on phones, tablets and a laptop, also with "each side"`, bad(o).length === 0, bad(o));
    await ev(async () => { await endLog(__log(), nowISO()); });
  }

  check('F12 no page errors', p.errs.length === 0, p.errs.slice(0, 5));
  console.log(`\n${pass} passed, ${fail} failed`);
  await p.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

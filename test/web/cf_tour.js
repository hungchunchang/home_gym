// 新手導覽（第二版）：第一次登入自動開始；暗幕挖一個洞亮出要按的地方，旁邊一個小氣泡。按的是真的滑鼠（CDP 的滑鼠事件），所以洞外面按不到、洞裡面按得到。
//   歡迎 → 打開新手禮包（一顆寵物蛋）→ 自我檢查（網頁本身的對話框）→ 有沒有以前的紀錄（有：設定 → 從備份檔還原 → 說明的連接 AI；沒有：跳過）→ 課表 → 新增課表 → 呼吸 1 分鐘（真的建立、排在今天）
//   → 開始訓練 → 問要不要錄影（答了才開鏡頭；電腦選「要錄」、手機選「不錄」各走一次）→ 開始第 1 組 → （一邊錄）一邊倒數 → 做完這一組 → 完成今天的訓練 → 蛋孵出來、取名字 → 心得 → 紀錄 → 球 → 說明（完成）。
//   之後再說、略過、做完都記在這個帳號，不再自動開始；說明頁「重新看新手教學」從自我檢查開始（禮包開過了）；「在新手教學裡做一次」只做匯入那一段；手機（390）也走一次。
// 接本機的後端（server/dev.mjs，資料庫是這一次新開的暫存檔），帳號和資料都是假的。瀏覽器是靜音的無頭 Chrome，相機和麥克風是 Chrome 假的那一組（不會碰到真的相機）。
const path = require('path'), fs = require('fs'), { execFileSync } = require('child_process');
const { open } = require('./lib/cdp.js'); const { backend, front, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_tour');
const PORT = +(process.env.CF_PORT || 9760);
const SHOTS = process.env.TOUR_SHOTS || '';   // 有給的話，截圖另外存一份 JPEG 到這個資料夾
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const R = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)]; };
  /* 現在導覽長什麼樣子：哪一步、字、按鈕、圓點、洞和氣泡的位置；洞的正中間按得到東西、洞外面按到的是擋住的那一層；氣泡在畫面裡、不蓋住洞 */
  window.__tour = () => {
    const root = q('.tour-root'), b = q('.tour-bub');
    if (!tour || !root || root.hidden || !b) return { on: !!tour, step: tour ? tour.step : null, shown: false };
    const vw = document.documentElement.clientWidth, vh = innerHeight, hole = q('.tour-root .tour-hole'), bub = R(b), c = b.classList.contains('c');
    const o = { on: true, shown: true, step: b.dataset.step, c, text: q('.tour-t').textContent, btns: all('.tour-bub .tour-b').map(x => x.textContent), skip: !!q('.tour-bub .tour-skip'),
      dots: q('.tour-dots') ? [all('.tour-dots i').length, all('.tour-dots i').findIndex(i => i.classList.contains('on')) + 1] : null, bub, inView: bub[0] >= 0 && bub[1] >= 0 && bub[2] <= vw && bub[3] <= vh,
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
    if (c) { const e = document.elementFromPoint(5, vh - 5); o.blocked = !!e && e.classList.contains('tour-dim'); return o; }
    const hr = R(hole); o.hole = hr;
    const cx = (hr[0] + hr[2]) / 2, cy = (hr[1] + hr[3]) / 2, at = document.elementFromPoint(cx, cy);
    o.through = !!at && !at.closest('.tour-root'); o.menu = !!at && !!at.closest('#menu-btn'); o.help = !!at && !!at.closest('#qhelp-m'); o.hit = at ? (at.closest('button, a, input, .rdone-it, .ab-addr, .ab-seg, .do-status, .rs-refl-cam') || at).textContent.trim().slice(0, 30) : null;
    const inside = (x, y, r) => x >= r[0] - 2 && x <= r[2] + 2 && y >= r[1] - 2 && y <= r[3] + 2;
    const pts = [[6, 6], [vw - 6, vh - 6], [6, vh - 6], [vw - 6, 6], [vw / 2, 6], [vw / 2, vh - 6]].filter(([x, y]) => !inside(x, y, hr) && !inside(x, y, bub));
    const e = pts.length ? document.elementFromPoint(pts[0][0], pts[0][1]) : null; o.blocked = !!e && e.classList.contains('tour-blk');
    o.clear = bub[2] <= hr[0] || bub[0] >= hr[2] || bub[3] <= hr[1] || bub[1] >= hr[3];
    o.tap = [Math.round(cx), Math.round(cy)];
    return o;
  };
  /* 等到導覽到了某一步，而且畫好、停住了（洞和氣泡連續兩次量都一樣） */
  window.__at = async (id, ms = 15000) => {
    let last = '';
    await __t.until(() => { const t = __tour(); if (!t.shown || t.step !== id) { last = ''; return false; } const k = JSON.stringify([t.bub, t.hole]); const same = k === last; last = k; return same; }, ms, 120);
    await __t.frames(3); return __tour();
  };
  window.__tourKv = () => DB.get('kv', 'tour').catch(() => 'err');
  window.__tbtn = text => { const b = all('.tour-bub button').find(x => x.textContent.trim() === text); if (!b) throw new Error('導覽沒有這個按鈕：' + text); b.click(); };
};
/* 真的滑鼠：在畫面上 (x, y) 按一下（剛換畫面的 0.6 秒，訓練畫面的大按鈕不收，人也不會按那麼快） */
const tap = async (p, [x, y]) => { await new Promise(r => setTimeout(r, 650)); for (const type of ['mouseMoved', 'mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); };
/* 新手禮包：亮的是「打開」，真的按下去；視窗開著的時候導覽讓開，按「好」就往下。回傳視窗裡的字和手上的蛋 */
const gift = async (p, tapAt) => {
  await tap(p, tapAt);
  return p.ev(async () => { await __t.until(() => __t.modal(), 3000); await __t.frames(3); const m = __t.modal(), o = { title: m.querySelector('h2').firstChild.textContent, got: [...m.querySelectorAll('.shop-it strong')].map(x => x.textContent), hidden: document.querySelector('.tour-root').hidden, step: tour.step };
    await __t.click('好', m); o.egg = !!S.pets.egg; o.left = giftLeft(); return o; });
};
const good = t => t.shown && t.inView && t.over === 0 && (t.c ? t.blocked : t.through && t.blocked && t.clear);

(async () => {
  const be = await backend(PORT);
  const srv = await front(DEPLOY_DIR, be.url);
  const shots = [];
  const shot = async (p, name) => { const f = path.join(OUT, name + '.png'); await p.shot(f); shots.push(f); };
  const boot = async (name, w, h) => { const p = await open(srv.url + '/', name, { plans: 0, tour: true, media: true, w, h }); await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); return p; };
  /* 一個步驟：等它出現、檢查、截圖，然後照它說的做（按洞裡面、或按氣泡上的按鈕） */
  const step = async (p, id, label, want, act, png) => {
    const t = await p.ev(x => __at(x), id);
    check(label, t.step === id && good(t) && want(t), t);
    if (png) await shot(p, png);
    if (act === 'tap') await tap(p, t.tap); else if (typeof act === 'string') await p.ev(x => __tbtn(x), act); else if (act) await act(t);
    return t;
  };

  // =====================================================================
  // A　1728：第一次登入，整個走一次（有以前的紀錄，所以有匯入那一段）
  // =====================================================================
  const A = await boot('tourA', 1728, 1000);
  let r = await A.ev(async () => { const before = !!tour; await __signIn('g-tour', 'tour@example.com', '小途'); return { before, hash: location.hash }; });
  let t = await step(A, 'welcome', 'T1 first sign-in on a new account: the tour starts by itself — centred over a dim layer: "第一次來嗎？…", 之後再說 / 開始, no 略過 and no dots; nothing behind it can be pressed',
    t => !r.before && t.c && t.text === '第一次來嗎？跟著亮起來的地方按，五分鐘做完第一次訓練。' && eq(t.btns, ['之後再說', '開始']) && !t.skip && !t.dots, '開始', 'tour2-d00-welcome-1728');
  t = await step(A, 'gift', 'T1b first the starter pack on the home page: the hole is on its "打開" ("先打開新手禮包，裡面有一顆寵物蛋。"), no dots, only 略過', t => t.hit === '打開' && t.text === '先打開新手禮包，裡面有一顆寵物蛋。' && !t.dots && !t.btns.length && t.skip, null, 'tour2-d00a-gift-1728');
  r = await gift(A, t.tap);
  check('T1c pressing it really opens the pack (coins, food and an egg), the tour out of the way while the window is open', r.title === '新手禮包' && r.got.length === 3 && r.got[2] === '寵物蛋' && r.hidden && r.step === 'gift' && r.egg && !r.left, r);
  r = await A.ev(async () => { await __t.until(() => __t.modal() && tour.step === 'check', 3000); await __t.frames(2); const m = __t.modal(); return { title: m.querySelector('h2').firstChild.textContent, hidden: document.querySelector('.tour-root').hidden }; });
  check('T2 "好" goes on to the self-check — the page\'s own dialog ("開始前，先看看身體狀況"); the tour gets out of the way while it is open', r.title === '開始前，先看看身體狀況' && r.hidden, r);
  await shot(A, 'tour2-d00b-check-1728');
  await A.ev(async () => { const m = __t.modal(); for (const g of m.querySelectorAll('.pq-row .seg')) g.querySelectorAll('button')[1].click(); await __t.frames(1); await __t.click('好了', m); });
  await step(A, 'mob', 'T2b every answer "否" and no body check yet: "要做身體檢定嗎？", centred, with 之後再說 and 開始', t => t.c && t.text === '要做身體檢定嗎？五個動作，大約 5 分鐘。' && eq(t.btns, ['之後再說', '開始']) && !t.skip, '開始', 'tour2-d00c-mob-1728');
  r = await A.ev(async () => { await __t.until(() => __t.modal(), 3000); const m = __t.modal(), title = m.querySelector('h2').firstChild.textContent; m.querySelector('.modal-head button').click(); return { title }; });
  check('T2c "開始" opens 身體檢定; closing it goes on with the tour', r.title === '身體檢定', r);
  await step(A, 'history', 'T3 after the self-check: "你有以前的運動紀錄嗎？" centred, with 略過, 沒有 and 有', t => t.c && t.text === '你有以前的運動紀錄嗎？' && eq(t.btns, ['沒有', '有']) && t.skip, '有', 'tour2-d01-history-1728');
  await step(A, 'settings', 'T4 "有": the hole is on "設定" in the side bar, the bubble to its right; five dots, the first one on; only "略過" (it has to be pressed)',
    t => t.text === '以前的紀錄從「設定」匯入，先按這裡。' && eq(t.dots, [5, 1]) && t.btns.length === 0 && t.skip && t.hit === '設定' && t.bub[0] >= t.hole[2], 'tap', 'tour2-d02a-settings-1728');
  await step(A, 'restore', 'T5 settings: the hole is on "從備份檔還原", with "下一步"', t => t.hit === '從備份檔還原' && eq(t.btns, ['下一步']) && eq(t.dots, [5, 1]), '下一步', 'tour2-d02b-restore-1728');
  await step(A, 'aiAbout', 'T6 then "說明" in the side bar, for watches and other apps: "不用" or press it', t => t.hit === '說明' && eq(t.btns, ['不用']) && /^手錶或其他 App/.test(t.text), 'tap', 'tour2-d02c-ai-about-1728');
  t = await step(A, 'aiUrl', 'T7 on 說明, the connector part is opened for you and the hole is on the address and its "複製網址"', t => t.hit === '複製網址' && eq(t.btns, ['下一步']), '下一步', 'tour2-d02d-ai-url-1728');
  await step(A, 'aiApps', 'T8 then the four AI tabs and the steps under them, together', t => eq(t.btns, ['下一步']) && /幫我匯入紀錄/.test(t.text) && t.hole[3] - t.hole[1] > 150, '下一步', 'tour2-d02e-ai-apps-1728');
  await step(A, 'plans', 'T9 second part: "課表" in the side bar, dot 2 of 5', t => t.hit === '課表' && eq(t.dots, [5, 2]) && t.text === '練完一次，蛋就孵出來。先排一份課表：按「課表」。', 'tap', 'tour2-d03a-plans-nav-1728');
  await step(A, 'add', 'T10 on 課表: the hole is on "＋ 新增課表"', t => t.hit === '＋ 新增課表', 'tap', 'tour2-d03b-add-1728');
  await step(A, 'breath', 'T11 in the dialog the hole is on "呼吸 1 分鐘" (the dialog\'s first row, "先試一個動作")', t => t.hit === '呼吸 1 分鐘' && t.text === '先試最簡單的：呼吸 1 分鐘。', 'tap', 'tour2-d03c-breath-1728');
  t = await step(A, 'start', 'T12 that really makes the plan and puts it on today: back on 訓練計劃 the hole is on "開始訓練"', t => t.hit === '開始訓練' && t.text === '排好了，就在今天。按「開始訓練」，要不要錄影等一下再選。' && eq(t.dots, [5, 3]), null, 'tour2-d04a-start-1728');
  r = await A.ev(() => { const tr = trainingOn(ymd()), p = tr && tr.plan, it = p && p.sessions[0].items[0]; return { title: p && p.title, n: [...S.plans.values()].length, it: it && [it.exerciseId, it.sets, it.durationSec, it.restSec], ex: (S.exercises.get('breathing') || {}).name, cues: (S.exercises.get('breathing') || {}).cues }; });
  check('T13 the plan is real: "呼吸 1 分鐘", one exercise 呼吸, 1 set of 60 seconds, scheduled today; it stays like any plan', r.title === '呼吸 1 分鐘' && r.n === 1 && eq(r.it, ['breathing', 1, 60, 0]) && r.ex === '呼吸' && r.cues.length === 2, r);
  await tap(A, t.tap);
  t = await step(A, 'tog', 'T14 training: asks first whether to record ("不錄" or "要錄", no 略過: leaving the tour here used to leave the recording on), centred',
    t => t.c && t.text === '做的時候要錄影嗎？要錄的話，瀏覽器會問能不能用相機，請按「允許」。' && eq(t.btns, ['不錄', '要錄']) && !t.skip, null, 'tour2-d04b-record-1728');
  r = await A.ev(async () => { await __t.sleep(500); return { on: document.querySelector('#main .rs-tog').classList.contains('on'), set: S.settings.camRec !== false, cam: document.querySelectorAll('#main video').length }; });
  check('T14b the switch is on by itself (every exercise is recorded unless it is turned off), but the camera is not opened before the answer', r.on && r.set && r.cam === 0, r);
  await A.ev(x => __tbtn(x), '要錄');
  r = await A.ev(async () => { await __t.until(() => document.querySelector('#main .rs-pip video'), 6000); return { cam: !!document.querySelector('#main .rs-pip video'), set: S.settings.camRec }; });
  check('T14c "要錄" opens the camera', r.cam && r.set === true, r);
  await step(A, 'set', 'T15 and the hole moves to "開始第 1 組"', t => t.hit === '開始第 1 組' && t.text === '按下去，跟著慢慢呼吸 1 分鐘，一邊錄。', 'tap', 'tour2-d04c-set-1728');
  t = await step(A, 'count', 'T16 counting down while recording: the hole is on the countdown, the bubble above it, no buttons (only 略過); the video frame shows the live camera', t => t.btns.length === 0 && t.skip && t.bub[3] <= t.hole[1], null);
  r = await A.ev(async () => { await __t.until(() => document.querySelector('#main .rs-live'), 6000); await __t.frames(2); return { text: __tour().text, pip: !!document.querySelector('#main .rs-pip video') }; });
  check('T17 the bubble says it is recording ("正在錄。慢慢吸氣、慢慢吐氣，時間到會有哨聲。")', r.text === '正在錄。慢慢吸氣、慢慢吐氣，時間到會有哨聲。' && r.pip, r);
  await shot(A, 'tour2-d04d-count-1728');
  await A.ev(async () => { await __t.sleep(1200); const l = S.logs.get(tour.logId), it = l.items[l.cursor]; it.setStartedAt -= 59000; });   // 一分鐘：測試不用真的等
  await step(A, 'finish', 'T18 time up: the bubble moves to "做完這一組" by itself', t => t.hit === '做完這一組' && t.text === '時間到了，按「做完這一組」。', 'tap', 'tour2-d04e-finish-1728');
  await step(A, 'done', 'T20 the clip just recorded plays where the photo was; the hole is on "完成今天的訓練"', t => /^完成今天的訓練/.test(t.hit) && t.text === '按「完成今天的訓練」。', 'tap', 'tour2-d04g-done-1728');
  t = await step(A, 'pet', 'T20b the finish page: the egg has hatched, the hole is on its card with the name box, "蛋孵出來了！幫牠取個名字。"', t => t.text === '蛋孵出來了！幫牠取個名字。' && eq(t.btns, ['下一步']) && eq(t.dots, [5, 3]), null, 'tour2-d04g2-pet-1728');
  r = await A.ev(() => { const b = document.querySelector('#main .pet-hatch .pet-name').getBoundingClientRect(), e = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2); return { at: [Math.round(b.left + b.width / 2), Math.round(b.top + b.height / 2)], through: !!e && e.classList.contains('pet-name') && !e.value && e.placeholder === S.pets.list[0].name }; });
  await tap(A, r.at); await A.send('Input.insertText', { text: '豆豆' }); await A.ev(() => __tbtn('下一步'));
  r = Object.assign(r, await A.ev(async () => { document.activeElement.blur(); await __t.frames(3); return { pets: S.pets.list.map(x => [x.name, x.born === [...S.logs.keys()][0], !!x.new]), egg: S.pets.egg, toast: [...document.querySelectorAll('.toast')].map(x => x.textContent).join('|') }; }));
  check('T20c the name box only hints at the kind (nothing to erase first) and can be typed in through the hole; the pet from this very workout is called 豆豆', r.through && eq(r.pets, [['豆豆', true, false]]) && !r.egg && /名字存好了：豆豆/.test(r.toast), r);
  await step(A, 'refl', 'T21 the finish page: the hole is on the reflection box ("錄心得" / "只錄聲音"), with "下一步" (no need to record)', t => /錄心得.*只錄聲音/.test(t.hit) && eq(t.btns, ['下一步']), '下一步', 'tour2-d04h-reflection-1728');
  await step(A, 'records', 'T22 fourth part: "紀錄" in the side bar', t => t.hit === '紀錄' && eq(t.dots, [5, 4]), 'tap', 'tour2-d05a-records-nav-1728');
  await step(A, 'ball', 'T23 on 紀錄 the hole is on today\'s ball, 呼吸, with its small camera', t => /^呼吸/.test(t.hit) && eq(t.btns, ['下一步']), '下一步', 'tour2-d05b-ball-1728');
  r = await A.ev(() => !!document.querySelector('#main .rdone-it .rvid-mark'));
  check('T24 the ball has the camera mark (the set was recorded)', r, r);
  await step(A, 'about', 'T25 last: "說明" in the side bar, "其他功能都在這裡。", only "完成" (no 略過), last dot', t => t.hit === '說明' && eq(t.btns, ['完成']) && !t.skip && eq(t.dots, [5, 5]), '完成', 'tour2-d06-about-1728');
  r = await A.ev(async () => { await __t.until(() => !tour && location.hash === '#/about', 3000); await __t.frames(2); return { tour: !!tour, root: !!document.querySelector('.tour-root'), hash: location.hash, kv: await __tourKv(), btn: !!__t.find('重新看新手教學'),
    log: [...S.logs.values()].map(l => [l.status, l.items[0].exerciseId, l.items[0].sets.length, !!l.items[0].sets[0].videoId]) }; });
  check('T26 "完成" ends it on 說明 (with "重新看新手教學"); the account remembers it was done; the training was really recorded (1 set, with its video)', !r.tour && !r.root && r.hash === '#/about' && r.kv === 'done' && r.btn && eq(r.log, [['done', 'breathing', 1, true]]), r);
  await shot(A, 'tour2-d07-replay-1728');
  r = await A.ev(async () => { await __t.go('#/'); await __t.sleep(800); return { tour: !!tour }; });
  check('T27 going home again does not start it again', !r.tour, r);

  // ---------- 說明頁：重新看（從自我檢查開始）、略過 ----------
  r = await A.ev(async () => { await __t.go('#/about'); await __t.click('重新看新手教學'); await __t.until(() => __t.modal(), 3000); const m = __t.modal(); const o = { title: m.querySelector('h2').firstChild.textContent, step: tour && tour.step };
    await __t.click('略過', m); return o; });
  check('T28 "重新看新手教學" starts again from the self-check (no welcome)', r.title === '開始前，先看看身體狀況' && r.step === 'check', r);
  await step(A, 'mob', 'T28b still no body check: asked again', t => t.c, '之後再說');
  await step(A, 'history', 'T29 then the history question', t => t.c, '沒有');
  await step(A, 'plans', 'T30 "沒有" skips the import part: four dots, the first one on', t => eq(t.dots, [4, 1]), null);
  r = await A.ev(async () => { document.querySelector('.tour-bub .tour-skip').click(); await __t.frames(2); return { tour: !!tour, root: !!document.querySelector('.tour-root'), kv: await __tourKv() }; });
  check('T31 "略過" ends it at once, nothing left on the screen', !r.tour && !r.root && r.kv === 'skip', r);
  // ---------- 說明頁：在新手教學裡做一次（只有匯入那一段） ----------
  r = await A.ev(async () => { await __t.go('#/about'); goAboutTab('import'); await __t.until(() => __t.find('在新手教學裡做一次'), 3000); __t.find('在新手教學裡做一次').click(); await __t.frames(2); return { step: tour && tour.step }; });
  t = await step(A, 'settings', 'T32 "在新手教學裡做一次" (匯入紀錄 on 說明) starts only the import part, at "設定", with no dots', t => !t.dots && t.hit === '設定', 'tap');
  await step(A, 'restore', 'T33 → 從備份檔還原', t => true, '下一步');
  await step(A, 'aiAbout', 'T34 → 說明 for the AI', t => true, '不用');
  r = await A.ev(async () => { await __t.frames(3); return { tour: !!tour, kv: await __tourKv() }; });
  check('T35 "不用" ends that part (it does not go on to 課表); it does not change what the account remembers', !r.tour && r.kv === 'skip', r);
  check('T36 no page errors (1728)', A.errs.length === 0, A.errs.slice(0, 5));
  await A.close();

  // =====================================================================
  // B　之後再說：記在這個帳號，重新整理也不會再出現
  // =====================================================================
  const Bp = await boot('tourB', 1280, 800);
  await Bp.ev(() => __signIn('g-later', 'later@example.com', '小緩'));
  await step(Bp, 'welcome', 'T37 1280: another new account gets the welcome too', t => t.c, '之後再說', 'tour2-d00-welcome-1280');
  r = await Bp.ev(async () => { await __t.frames(2); return { tour: !!tour, kv: await __tourKv() }; });
  await Bp.reload('');
  await Bp.inject(); await Bp.ev(HELP0); await Bp.ev(HELP); await Bp.ev(() => __settle());
  const r2 = await Bp.ev(async () => { await __t.sleep(800); return { tour: !!tour, state: cloud.state }; });
  check('T38 "之後再說" closes it and the account remembers; after reloading the page (still signed in) it does not start again', !r.tour && r.kv === 'later' && !r2.tour && r2.state === 'in', { r, r2 });
  check('T39 no page errors (1280)', Bp.errs.length === 0, Bp.errs.slice(0, 5));
  await Bp.close();

  // =====================================================================
  // D　沒有登入：首頁（介紹頁）的「先試試看」＝先走一次新手教學
  // =====================================================================
  const D = await boot('tourD', 1728, 1000);
  r = await D.ev(async () => { await __t.until(() => document.body.classList.contains('landing'), 5000); const land = document.body.classList.contains('landing'); await __t.click('先試試看'); return { land, state: cloud.state }; });
  t = await step(D, 'welcome', 'T40 signed out, "先試試看" at the bottom of the landing page goes into the page (the nav is back) and starts the tutorial with its welcome',
    t => t.c && eq(t.btns, ['之後再說', '開始']) && r.land && r.state === 'out', '開始');
  t = await step(D, 'gift', 'T40b signed out there is a starter pack too', t => t.hit === '打開', null); await gift(D, t.tap);
  await D.ev(async () => { await __t.until(() => __t.modal() && tour.step === 'check', 3000); await __t.click('略過', __t.modal()); });
  await step(D, 'history', 'T41 then the self-check and the history question, as on first sign-in', t => t.c, '沒有');
  await step(D, 'plans', 'T42 "課表" in the side bar (the landing page is gone), four dots', t => t.hit === '課表' && eq(t.dots, [4, 1]), null);
  r = await D.ev(async () => { document.querySelector('.tour-bub .tour-skip').click(); await __t.frames(2); return { tour: !!tour, kv: await __tourKv(), skip: await DB.get('kv', 'aboutSkip'), land: document.body.classList.contains('landing') }; });
  check('T43 "略過" ends it; signed out, the device remembers both the skip of the landing page and the tutorial', !r.tour && r.kv === 'skip' && r.skip === true && !r.land, r);
  check('T44 no page errors (signed out)', D.errs.length === 0, D.errs.slice(0, 5));
  await D.close();

  // =====================================================================
  // C　手機 390：沒有以前的紀錄，整個走一次
  // =====================================================================
  const C = await boot('tourC', 390, 844);
  await C.ev(() => __signIn('g-phone', 'phone@example.com', '小機'));
  await step(C, 'welcome', 'P1 390: the welcome is centred and fits', t => t.c && t.bub[0] >= 12 && t.bub[2] <= 378, '開始', 'tour2-p00-welcome-390');
  t = await step(C, 'gift', 'P1b the starter pack: scrolled into view, the hole is on "打開"', t => t.hit === '打開' && t.text === '先打開新手禮包，裡面有一顆寵物蛋。', null, 'tour2-p00a-gift-390');
  r = await gift(C, t.tap); check('P1c the pack opens and there is an egg', r.got.length === 3 && r.egg && !r.left && r.hidden, r);
  await C.ev(async () => { await __t.until(() => __t.modal() && tour.step === 'check', 3000); await __t.frames(2); });
  await shot(C, 'tour2-p00b-check-390');
  await C.ev(async () => { await __t.click('略過', __t.modal()); });
  await step(C, 'history', 'P2 the history question (略過 on the self-check also goes on)', t => t.c, '沒有', 'tour2-p01-history-390');
  await step(C, 'plans', 'P3 the menu is shut on a phone, so the hole is on ☰ first: "先按 ☰ 打開選單。", four dots', t => t.menu && t.text === '先按 ☰ 打開選單。' && eq(t.dots, [4, 1]), 'tap', 'tour2-p03a-menu-390');
  await step(C, 'plans', 'P3b the menu slides open: now the hole is on "課表" inside it, with the step\'s own words', t => t.hit === '課表' && t.text === '練完一次，蛋就孵出來。先排一份課表：按「課表」。' && eq(t.dots, [4, 1]), 'tap', 'tour2-p03a-plans-390');
  await step(C, 'add', 'P4 "＋ 新增課表"', t => t.hit === '＋ 新增課表', 'tap', 'tour2-p03b-add-390');
  await step(C, 'breath', 'P5 "呼吸 1 分鐘" in the dialog', t => t.hit === '呼吸 1 分鐘', 'tap', 'tour2-p03c-breath-390');
  await step(C, 'start', 'P6 "開始訓練"', t => t.hit === '開始訓練' && eq(t.dots, [4, 2]), 'tap', 'tour2-p04a-start-390');
  await step(C, 'tog', 'P7 the question about recording fits on a phone', t => t.c && eq(t.btns, ['不錄', '要錄']) && !t.skip, '不錄', 'tour2-p04b-record-390');
  await step(C, 'set', 'P8 "不錄": the tour goes on, "開始第 1 組" without a word about recording', t => t.hit === '開始第 1 組' && t.text === '按下去，跟著慢慢呼吸 1 分鐘。', null, 'tour2-p04c-set-390');
  r = await C.ev(() => ({ on: document.querySelector('#main .rs-tog').classList.contains('on'), set: S.settings.camRec, cam: document.querySelectorAll('#main video').length }));
  check('P8b and the switch is really off: 錄這一組 is not red, the camera stays shut', !r.on && r.set === false && r.cam === 0, r);
  await tap(C, (await C.ev(() => __at('set'))).tap);
  await step(C, 'count', 'P9 the countdown, not recording', t => t.btns.length === 0 && t.text === '慢慢吸氣、慢慢吐氣，時間到會有哨聲。', null);
  r = await C.ev(async () => { await __t.sleep(800); return { live: !!document.querySelector('#main .rs-live'), cam: document.querySelectorAll('#main video').length }; });
  check('P9b still no camera while breathing', !r.live && r.cam === 0, r);
  await shot(C, 'tour2-p04d-count-390');
  await C.ev(async () => { await __t.sleep(1200); const l = S.logs.get(tour.logId), it = l.items[l.cursor]; it.setStartedAt -= 59000; });
  await step(C, 'finish', 'P10 "做完這一組"', t => t.hit === '做完這一組', 'tap', 'tour2-p04e-finish-390');
  await step(C, 'done', 'P12 "完成今天的訓練"', t => /^完成今天的訓練/.test(t.hit), 'tap', 'tour2-p04g-done-390');
  await step(C, 'pet', 'P12b the pet that hatched, with its name box; "下一步" keeps the name it has', t => t.text === '蛋孵出來了！幫牠取個名字。' && eq(t.btns, ['下一步']), '下一步', 'tour2-p04g2-pet-390');
  await step(C, 'refl', 'P13 the reflection box', t => /錄心得.*只錄聲音/.test(t.hit), '下一步', 'tour2-p04h-reflection-390');
  r = await C.ev(() => [...S.logs.values()].map(l => [l.status, l.items[0].sets.length, !!l.items[0].sets[0].videoId]));
  check('P13b the set is in the record, with no video', eq(r, [['done', 1, false]]), r);
  await step(C, 'records', 'P14 on a phone it is the finish page\'s own "看紀錄"', t => t.hit === '看紀錄' && t.text === '按「看紀錄」看看今天做的。', 'tap', 'tour2-p05a-records-390');
  await step(C, 'ball', 'P15 today\'s ball', t => /^呼吸/.test(t.hit), '下一步', 'tour2-p05b-ball-390');
  await step(C, 'about', 'P16 the last step on a phone: the "?" at the top right, not ☰ again, "其他功能都在這裡。", "完成"', t => t.help && !t.menu && t.text === '其他功能都在這裡。' && eq(t.btns, ['完成']) && eq(t.dots, [4, 4]), '完成', 'tour2-p06-about-390');
  r = await C.ev(async () => { await __t.until(() => !tour, 3000); return { tour: !!tour, hash: location.hash, kv: await __tourKv() }; });
  r.menu = await C.ev(() => document.body.classList.contains('menu-open'));
  check('P17 done on 說明, and the menu is shut again', !r.tour && r.hash === '#/about' && r.kv === 'done' && !r.menu, r);
  // 按亮起來的「?」也一樣：到說明，導覽結束（不會留一個指著空的地方的氣泡）
  await C.ev(async () => { await __t.go('#/stats'); await DB.del('kv', 'tour'); startTour(); while (modalStack.length) modalStack[modalStack.length - 1].close(); tourGo('about'); });
  await step(C, 'about', 'P17b the last step once more', t => t.help, 'tap');
  r = await C.ev(async () => { await __t.until(() => !tour && /^#\/about/.test(location.hash), 3000); return { tour: !!tour, root: !!document.querySelector('.tour-root'), hash: location.hash, kv: await __tourKv() }; });
  check('P17c pressing the lit "?" itself also ends the tour on 說明', !r.tour && !r.root && /^#\/about/.test(r.hash) && r.kv === 'done', r);
  check('P18 no page errors (390)', C.errs.length === 0, C.errs.slice(0, 5));
  await C.close();

  if (SHOTS) {   // 截圖：另外存一份 JPEG
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const f of shots) { try { execFileSync('sips', ['-s', 'format', 'jpeg', '-s', 'formatOptions', '82', f, '--out', path.join(SHOTS, path.basename(f, '.png') + '.jpg')], { stdio: 'ignore' }); } catch (e) { /* 沒有 sips 就算了 */ } }
  }
  await srv.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });

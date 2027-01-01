// 一個人練也錄得好（站定才開始、做完自己停、錄完當場確認）：
// 鏡頭開著的時候按「開始第 N 組」或休息倒數完，先不錄、不計時；鏡頭看到整個人才倒數 3、2、1，數完才開始這一組和錄影。
// 大按鈕變成「直接開始」（鏡頭看不到人的退路）；倒數中人走出去就回去等；計時的動作時間到自己結束；
// 休息畫面寫「錄好了」；存不進去寫「沒錄到」和原因，可以「再錄這一組」。
// 其他測試檔這個功能是關著的（lib/cdp.js 預設 window.__soloGate = false），這裡在 pre 打開。鏡頭是 Chrome 假的那一組，身體是假的點。
//   node test/web/train_solo.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('train_solo');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PLAN = { schema: 'workout-plan/v1', title: '奶奶居家訓練', notes: '',
  exercises: [{ id: 's_sit', name: '負重椅上坐站', bodyParts: ['大腿前側', '臀部'], cues: ['腳底平均踩在地上'] }, { id: 's_walk', name: '單邊農夫走路', bodyParts: ['握力', '核心'], cues: ['身體不要歪'] }],
  sessions: [{ title: '居家肌力', items: [{ exerciseId: 's_sit', sets: 2, reps: 8, weightKg: 8, restSec: 75 }, { exerciseId: 's_walk', sets: 1, durationSec: 3, weightKg: 8, restSec: 60 }] }] };
/* 假的身體：top、bot 是頭頂和腳在畫面的哪裡（0–1）；超出畫面的點當成看不到 */
const PRE = `window.__soloGate = true; window.__soloHoldMs = 400; window.__pose = null; window.__poseStub = { detect: () => window.__pose };
window.__body = (top = 0.12, bot = 0.9) => { const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 })); const put = (i, x, y) => { P[i] = { x, y, visibility: y > 1 || y < 0 ? 0.1 : 0.99 }; }; const H = bot - top;
  put(0, .5, top); for (const [k, dx] of [[0, -.04], [1, .04]]) { put(11 + k, .5 + dx, top + H * .18); put(13 + k, .5 + dx * 1.6, top + H * .36); put(15 + k, .5 + dx * 1.7, top + H * .52); put(23 + k, .5 + dx * .7, top + H * .52); put(25 + k, .5 + dx * .7, top + H * .76); put(27 + k, .5 + dx * .7, bot); } return P; };`;
const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  window.__st = () => { const l = [...S.logs.values()].find(l => l.status === 'active'), it = l && l.items[l.cursor], tr = q('#main .tr'), c = q('#main .tr-media .ac-view, #main .tr-media .rs-pip');
    return { phase: it && it.phase, sets: it && it.sets.length, cur: l && l.cursor, started: !!(it && it.setStartedAt), solo: (tr && tr.dataset.solo) || null, big: (q('#main .big-btn') || {}).textContent, bigCls: (q('#main .big-btn') || {}).className,
      band: (q('#main .so-live .so-band') || {}).textContent || null, num: (q('#main .so-num') || {}).textContent || null, miss: all('#main .so-miss').map(x => x.textContent + (x.classList.contains('ok') ? '✓' : '✕')),
      rec: all('#main video').some(v => v.srcObject) && !!(q('#main .sw-rec.live, #main .rs-tog.live')), fail: q('#main .so-fail') ? [q('#main .so-fail b').textContent, q('#main .so-fail p').textContent, q('#main .so-fail .btn').textContent] : null,
      ok: q('#main .so-ok:not([hidden])') ? q('#main .so-ok .so-band').textContent : null, under: all('#main .tr-links .btn').map(b => b.textContent.trim()).filter(Boolean),
      bandR: r(q('#main .so-live .so-band')), camR: r(c), bandFits: !q('#main .so-live .so-band') || q('#main .so-live .so-band').scrollWidth <= q('#main .so-live .so-band').clientWidth + 1, over: document.documentElement.scrollWidth - document.documentElement.clientWidth };
  };
  window.__w = async (fn, ms = 8000) => { await __t.until(fn, ms, 30); await __t.frames(2); return __st(); };
  window.__big = () => q('#main .tr-panel .big-btn') || q('#main .big-btn');
};
(async () => {
  const p = await open(FILE, 'train_solo', { media: true, w: 390, h: 844, plans: 0, pre: PRE });
  const { ev } = p; const shot = async n => { await ev(() => document.querySelector('#toast-root').replaceChildren()); await p.shot(path.join(OUT, n + '.png')); };
  await ev(HELP);
  let r = await ev(async P => { P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd()); const v = validatePlan(P); const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings();
    startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn') && document.querySelector('#main .tr-media video'), 6000); await __t.sleep(600); return __st(); }, PLAN);
  check('S1 before pressing anything the screen is the usual one: "開始第 1 組", no frame or banner on the camera', r.phase === 'ready' && r.big === '開始第 1 組' && !r.solo && !r.band, r);

  r = await ev(async () => { window.__pose = __body(-0.3, 1.3); __big().click(); await __t.sleep(1200); return __st(); });
  check('S2 "開始第 1 組" with the camera on and nobody fully in view: the set does not start and nothing is recorded; the camera gets the banner "站進畫面" and says which end is missing (頭✕ 腳✕); the big button turns into the pale "直接開始"',
    r.phase === 'ready' && !r.started && !r.rec && r.solo === 'wait' && r.band === '站進畫面' && r.miss.join() === '頭✕,腳✕' && r.big === '直接開始' && /soft/.test(r.bigCls) && r.under.includes('按錯了，取消這一組') && r.over === 0, r);
  check('S2b the banner spans the top of the camera box and its words fit', r.bandR && r.camR && Math.abs(r.bandR[0] - r.camR[0]) <= 1 && Math.abs(r.bandR[2] - r.camR[2]) <= 1 && r.bandR[3] >= 44 && r.bandFits, r);
  await shot('solo-1-wait-390');
  r = await ev(async () => { window.__pose = __body(0.12, 1.3); return __w(() => document.querySelector('#main .so-miss.hd.ok')); });
  check('S3 the head comes into view but the feet do not: 頭 turns to a tick, 腳 stays a cross, still waiting', r.solo === 'wait' && r.miss.join() === '頭✓,腳✕' && r.phase === 'ready', r);

  r = await ev(async () => { window.__pose = __body(); return __w(() => document.querySelector('#main .so-num')); });
  check('S4 the whole body in view for a moment: the countdown starts (big 3, yellow frame), still not recording, still "直接開始"', r.solo === 'count' && r.num === '3' && r.phase === 'ready' && !r.rec && r.big === '直接開始', r);
  await shot('solo-2-count-390');
  r = await ev(async () => { window.__pose = null; return __w(() => document.querySelector('#main .tr').dataset.solo === 'wait', 4000); });
  check('S5 walking out during the countdown: back to waiting, the set has not started', r.solo === 'wait' && r.phase === 'ready' && !r.started, r);
  const t0 = Date.now();
  r = await ev(async () => { window.__pose = __body(); return __w(() => document.querySelector('#main .so-rec')); });
  const took = Date.now() - t0;
  check('S6 back in view: after 3, 2, 1 the set starts by itself and records — red frame, "錄影中" banner, "做完這一組"; the countdown takes about three seconds',
    r.phase === 'set' && r.started && r.solo === 'rec' && r.band === '錄影中' && r.rec && r.big === '做完這一組' && took > 2800 && took < 7000 && r.bandFits && r.over === 0, { r, took });
  await ev(() => __t.sleep(1200)); await shot('solo-3-rec-390');

  r = await ev(async () => { __big().click(); return __w(() => document.querySelector('#main .so-ok:not([hidden])')); });
  check('S7 "做完這一組": the rest screen replays the clip and says "錄好了" once it is saved', r.phase === 'rest' && r.sets === 1 && r.ok === '錄好了' && !r.fail, r);
  await shot('solo-4-saved-390');

  // 休息畫面按「開始第 2 組」：也要先等人；「按錯了」回到休息
  r = await ev(async () => { window.__pose = null; __big().click(); await __t.sleep(900); return __st(); });
  check('S8 "開始第 2 組" from the rest screen also waits for the person first (no set started)', r.phase === 'ready' && r.solo === 'wait' && !r.started && r.sets === 1 && r.big === '直接開始', r);
  r = await ev(async () => { [...document.querySelectorAll('#main .tr-links .btn')].find(b => b.textContent.trim() === '按錯了，取消這一組').click(); await __t.sleep(500); return __st(); });
  check('S8b "按錯了，取消這一組" while waiting goes back to the rest screen, the finished set is still there', r.phase === 'rest' && r.sets === 1 && !r.solo, r);
  r = await ev(async () => { __big().click(); await __t.sleep(900); __big().click(); return __w(() => document.querySelector('#main .so-rec')); });
  check('S9 "直接開始" while waiting starts the set and the recording at once, without the camera seeing anyone', r.phase === 'set' && r.started && r.rec && r.solo === 'rec', r);

  // 存不進去：沒錄到、原因、再錄這一組
  r = await ev(async () => { await __t.sleep(700); window.__add0 = addVideo; addVideo = async () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; };
    __big().click(); return __w(() => document.querySelector('#main .so-fail')); });
  check('S10 the clip cannot be stored (storage full): where the replay would be it says "沒錄到" with the reason and a "再錄這一組" button; the set itself is kept',
    r.sets === 2 && r.fail && r.fail[0] === '沒錄到' && /儲存空間/.test(r.fail[1]) && r.fail[2] === '再錄這一組' && !r.ok && r.over === 0, r);
  await shot('solo-5-fail-390');
  r = await ev(async () => { addVideo = window.__add0; window.__pose = __body(); document.querySelector('#main .so-fail .btn').click(); await __t.sleep(300); const a = __st(); const b = await __w(() => document.querySelector('#main .so-rec')); return { a, b }; });
  check('S11 "再錄這一組": that set is taken back (1 set left), it waits for the person, counts down and records again', r.a.sets === 1 && r.a.phase === 'ready' && (r.a.solo === 'wait' || r.a.solo === 'count') && r.b.phase === 'set' && r.b.rec, r);
  r = await ev(async () => { await __t.sleep(600); __big().click(); return __w(() => document.querySelector('#main .so-ok:not([hidden])')); });
  check('S11b finishing it again: two sets, saved', r.sets === 2 && r.phase === 'wrap' && r.ok === '錄好了', r);

  // 計時的動作：等人、倒數、時間到自己結束
  r = await ev(async () => { __big().click(); await __t.until(() => { const s = __st(); return s.cur === 1 && s.phase === 'ready'; }, 4000); await __t.sleep(400); __big().click(); return __w(() => document.querySelector('#main .so-rec')); });
  check('S12 the next (timed) exercise: after pressing start it waits, counts down and starts recording by itself', r.cur === 1 && r.phase === 'set' && r.rec && r.band === '錄影中', r);
  await shot('solo-6-timed-390');
  r = await ev(() => __w(() => { const s = __st(); return s.cur === 1 && s.phase !== 'set'; }, 9000));
  const saved = await ev(async () => { await __t.until(() => document.querySelector('#main .so-ok:not([hidden])'), 6000); const l = [...S.logs.values()].find(l => l.status === 'active'); const s = l.items[1].sets[0]; return { d: s.durationSec, v: !!(s.videoId && S.videos.has(s.videoId)), st: __st() }; });
  check('S13 when the 3 seconds are up the set ends by itself (nobody pressed "做完這一組"), the clip is saved', r.phase === 'wrap' && r.sets === 1 && saved.d === 3 && saved.v && saved.st.ok === '錄好了', { r, saved });

  // 換大小、換語言：字牌放得下、不會往旁邊多出來
  for (const [lang, w, h] of [['zh', 1280, 900], ['zh', 1728, 1000], ['en', 390, 844], ['ja', 390, 844], ['en', 1280, 900], ['ja', 1280, 900]]) {
    const q = await open(FILE + (lang === 'zh' ? '' : '?lang=' + lang), 'train_solo_' + lang + w, { media: true, w, h, plans: 0, pre: PRE });
    await q.ev(HELP); const sh = async n => { await q.ev(() => document.querySelector('#toast-root').replaceChildren()); await q.shot(path.join(OUT, `solo-${n}-${lang}-${w}.png`)); };
    const a = await q.ev(async P => { P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd()); const v = validatePlan(P); const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings();
      startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn') && document.querySelector('#main .tr-media video'), 6000); await __t.sleep(600);
      window.__pose = __body(0.12, 1.3); __big().click(); return __w(() => document.querySelector('#main .so-miss.hd.ok')); }, PLAN);
    await sh('1-wait');
    const b = await q.ev(async () => { window.__pose = __body(); const c = await __w(() => document.querySelector('#main .so-num')); return c; }); await sh('2-count');
    const c = await q.ev(async () => { const x = await __w(() => document.querySelector('#main .so-rec')); await __t.sleep(1100); return x; }); await sh('3-rec');
    const d = await q.ev(async () => { __big().click(); return __w(() => document.querySelector('#main .so-ok:not([hidden])')); }); await sh('4-saved');
    const e = await q.ev(async () => { __big().click(); await __w(() => document.querySelector('#main .so-rec')); await __t.sleep(500); addVideo = async () => { const e = new Error('quota'); e.name = 'QuotaExceededError'; throw e; }; __big().click(); return __w(() => document.querySelector('#main .so-fail')); }); await sh('5-fail');
    check(`S14 ${lang} ${w}: waiting, countdown, recording, saved and not-saved all appear; the banner words fit; nothing sticks out sideways`,
      a.solo === 'wait' && a.bandFits && b.solo === 'count' && c.solo === 'rec' && c.bandFits && !!d.ok && !!e.fail && [a, b, c, d, e].every(x => x.over === 0), { a: [a.band, a.bandFits, a.over], c: [c.band, c.bandFits, c.over], d: d.ok, e: e.fail, over: [a, b, c, d, e].map(x => x.over) });
    const errs = q.errs.filter(x => !/QuotaExceededError/.test(x)); check(`S15 ${lang} ${w}: no errors`, !errs.length, errs);
    await q.close();
  }
  const errs = p.errs.filter(x => !/QuotaExceededError/.test(x)); check('S16 no errors on the page (besides the storage failure the test causes)', !errs.length, errs);
  await p.close();
  console.log(`\n${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

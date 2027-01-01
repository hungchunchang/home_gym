// 做的時候錄（「錄這一組」）和做完的心得：開始第 N 組旁邊的「錄這一組」（預設開著；每個動作都看同一個設定，關掉就都不錄）、做的時候左下角重點＋右下角鏡頭畫面（手機上整個框）、
// 組間休息重播剛剛那一組（「看影片」裡：和上次比、慢動作、刪掉）、最後一組做完先看剛剛那一段、有時間的動作也能錄、相機沒有打開、按錯了取消、一段最長的時間、
// 完成頁「今天的心得」（影片＋文字）、紀錄頁的小相機和心得、三種寬度不會往旁邊多出來、大按鈕不會跳。
// 直接用瀏覽器打開 SITE_DIR 裡的 運動筆記.html（沒有雲端）。相機和麥克風是 Chrome 假的那一組（不會碰到真的相機）；瀏覽器是靜音的無頭 Chrome，資料只在暫時的瀏覽器設定檔裡。
//   node test/web/train_rec.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('train_rec');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const near = (a, b, d = 1) => Math.abs(a - b) <= d;
/* 位置和大小：四捨五入成整數，半個像素的差（不同機器的字型）可能變成 1，所以容許差 1 */
const same = (a, b) => !!a && !!b && a.length === b.length && a.every((x, i) => near(x, b[i]));
/* 網頁裡用的：現在的訓練畫面長什麼樣子 */
const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  window.__lastLog = () => [...S.logs.values()].sort((a, b) => (b.startedAt || '').localeCompare(a.startedAt || ''))[0] || null;
  window.__tr = () => {
    const tog = q('#main .rs-tog'), big = q('#main .tr-panel .big-btn') || q('#main .tr-rest .big-btn'), pv = q('#main .rs-pip video'), vids = all('#main .rs-clip video, #main .rs-two video'), it = __it();
    return {
      phase: it && it.phase, sets: it && it.sets.length,
      tog: tog ? { cls: tog.className, pressed: tog.getAttribute('aria-pressed'), text: tog.textContent.trim(), d: (tog.querySelector('path') || { getAttribute: () => '' }).getAttribute('d') } : null,
      big: big ? big.textContent.trim() : null, bigR: r(big), togR: r(tog), rowSame: !!(tog && big && Math.abs(tog.getBoundingClientRect().top - big.getBoundingClientRect().top) < 1 && Math.abs(tog.getBoundingClientRect().height - big.getBoundingClientRect().height) < 1),
      band: q('#main .rs-band') ? { cues: all('#main .rs-cues .c').map(x => x.textContent), pip: !!pv, stream: !!(pv && pv.srcObject), live: (q('#main .rs-live') || {}).textContent || null, nocam: q('#main .rs-nocam') ? q('#main .rs-nocam').textContent : null, off: !!q('#main .rs-pip.off'), pipR: r(q('#main .rs-pip')), stageR: r(q('#main .tr-media .vp-stage')) } : null,
      clip: vids.length ? { two: !!q('#main .rs-two'), chips: all('#main .rs-chip').map(x => x.textContent), srcs: vids.map(v => (v.getAttribute('src') || '').split(':')[0]), rates: vids.map(v => v.playbackRate), muted: vids.every(v => v.muted), loop: vids.every(v => v.loop) } : null,
      acts: all('#main .rs-acts .btn').map(b => [b.textContent.trim(), b.disabled, b.getAttribute('aria-pressed')]),
      name: (q('#main .fr-name b') || {}).textContent || null, head: (q('#main .rest-title') || q('#main .rs-done-h') || q('#main .tr-set') || {}).textContent || null, of: (q('#main .tr-panel .tr-of') || {}).textContent || null,
      links: all('#main .tr-links .btn').map(b => b.textContent.trim()), quick: all('#main .nt-quick button').map(b => b.textContent.trim()), foot: !!q('#main .tr-foot'), old: /用自己的話|把重點說一次/.test(q('#main').textContent),
      split: !!q('#main .tr-split'), rest: !!q('#main .tr-rest'), stageR: r(q('#main .tr-media .vp-stage')), capR: r(q('#main .tr-media .vp-cap')),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  };
  /* 等到 fn() 成立（最多 ms 毫秒），回傳那時候的畫面 */
  window.__wait = async (fn, ms = 6000) => { await __t.until(fn, ms, 30); await __t.frames(2); return __tr(); };
  window.__press = async sel => { const b = typeof sel === 'string' ? q(sel) : sel; if (!b) throw new Error('找不到 ' + sel); b.click(); await __t.frames(2); };
  window.__act = text => all('#main .rs-acts .btn').find(b => b.textContent.trim() === text);
  window.__big = () => q('#main .tr-panel .big-btn') || q('#main .tr-rest .big-btn');
  /* 用假的相機錄一小段，當成「以前的訓練」錄的（和上次比要用） */
  window.__oldClip = async (exId, at) => {
    const st = await navigator.mediaDevices.getUserMedia({ video: true }); const rec = new MediaRecorder(st), ch = [];
    rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(r => { rec.onstop = r; });
    rec.start(); await __t.sleep(900); rec.stop(); await done; st.getTracks().forEach(t => t.stop());
    return addVideo(S.exercises.get(exId), new Blob(ch, { type: rec.mimeType.split(';')[0] }), { source: 'camera', logId: 'log_before', recordedAt: at });
  };
  window.__gum = 0; const g0 = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices), g = async c => (window.__stream = await g0(c));
  navigator.mediaDevices.getUserMedia = c => { window.__gum++; if (window.__deny) return Promise.reject(new DOMException('拒絕', 'NotAllowedError')); return g(c); };
};
const PLAN = { schema: 'workout-plan/v1', title: '錄影測試', notes: '',
  exercises: [{ id: 'rt_sq', name: '錄影測試甲', bodyParts: ['腿'], cues: ['腳跟踩穩', '慢慢坐下', '膝蓋不要內夾', '第四點不會出現'] }, { id: 'rt_pl', name: '錄影測試平板', bodyParts: ['核心'], cues: ['身體一直線'] }],
  sessions: [{ title: '錄影', items: [{ exerciseId: 'rt_sq', sets: 3, reps: 5, restSec: 30 }, { exerciseId: 'rt_pl', sets: 1, durationSec: 3, restSec: 0 }] }] };

(async () => {
  const p = await open(FILE, 'train_rec', { media: true });
  const { ev } = p;
  const jpg = async name => { await p.shot(path.join(OUT, name + '.png')); };
  await ev(HELP);
  const ids = await ev(async P => {
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
    const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings();
    return { plan: plan.id, sq: v.idMap.get('rt_sq'), pl: v.idMap.get('rt_pl') };
  }, PLAN);
  const start = () => ev(async id => { const plan = S.plans.get(id); startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000); await __t.frames(2); return __tr(); }, ids.plan);

  // ---------- 1. 開始第 1 組旁邊的「錄這一組」：預設就是開的（每個動作都錄） ----------
  let r = await start();
  r = await ev(() => __wait(() => window.__gum > 0 && document.querySelector('#main .rs-pip video')));
  check('R1 a new exercise: "錄這一組" sits beside "開始第 1 組", same row and height, already on (red outline, pressed) without touching anything; the camera is asked for right away and the own camera shows in the corner',
    r.big === '開始第 1 組' && r.tog && r.tog.text === '錄這一組' && r.tog.cls === 'rs-tog on' && r.tog.pressed === 'true' && r.rowSame && r.band && r.band.pip && r.over === 0, r);
  const ready = r;
  r = await ev(async () => { await __press('#main .rs-tog'); return __wait(() => !document.querySelector('#main .rs-tog.on') && !document.querySelector('#main .rs-band')); });
  const off = await ev(() => S.settings.camRec);
  check('R1b pressing it turns recording off (kept in the one setting every exercise shares): no outline, not pressed, the camera picture goes away; the buttons do not move',
    r.tog.cls === 'rs-tog' && r.tog.pressed === 'false' && off === false && !r.band && same(r.bigR, ready.bigR) && same(r.togR, ready.togR), { r, off });
  await jpg('rec-set-off-1728');
  r = await ev(async () => { const n = window.__gum; await __press('#main .rs-tog'); return __wait(() => window.__gum > n && document.querySelector('#main .rs-tog.on') && document.querySelector('#main .rs-pip video')); });
  const pref = await ev(() => S.settings.camRec);
  check('R2 pressing it again: red outline, pressed, remembered; the camera is asked for right away (so the browser asks before the set); before the set the own camera already shows in the corner (no cues, not recording yet), to set the phone up',
    r.tog.cls === 'rs-tog on' && r.tog.pressed === 'true' && pref === true && r.band && r.band.pip && !r.band.cues.length && !r.band.live && same(r.bigR, ready.bigR) && same(r.togR, ready.togR), { r, pref });
  await jpg('rec-set-on-1728');

  // ---------- 2. 做的時候在錄 ----------
  r = await ev(async () => { await __press(__big()); return __wait(() => document.querySelector('#main .rs-live') && document.querySelector('#main .rs-pip video') && document.querySelector('#main .rs-pip video').readyState >= 2); });
  check('R3 "開始第 1 組": the set and the recording start together — the switch turns solid red "● 錄影中", the video gets the exercise\'s cues (first three) bottom-left and the live camera bottom-right with a red-dot timer',
    r.phase === 'set' && r.tog.cls === 'rs-tog live' && r.tog.text === '錄影中' && r.band && eq(r.band.cues, ['腳跟踩穩', '慢慢坐下', '膝蓋不要內夾']) && r.band.stream && /^0:0\d$/.test(r.band.live) && r.big === '做完這一組', r);
  check('R4 the big button and the switch stay exactly where they were before the set started (nothing jumps); the camera picture is a small box inside the video frame, bottom-right',
    same(r.bigR, ready.bigR) && same(r.togR, ready.togR) && r.band.pipR[0] + r.band.pipR[2] <= r.band.stageR[0] + r.band.stageR[2] && r.band.pipR[2] < r.band.stageR[2] / 2 && r.over === 0, { big: [r.bigR, ready.bigR], tog: [r.togR, ready.togR], pip: r.band.pipR, stage: r.band.stageR });
  await ev(() => __t.until(() => /^0:0[1-9]$/.test((document.querySelector('#main .rs-live') || {}).textContent || ''), 3000, 50));
  await jpg('rec-set-recording-1728');

  // ---------- 3. 休息：重播剛剛那一組 ----------
  const doGeo = r;
  r = await ev(async () => { await __press(__big()); return __wait(() => document.querySelector('#main .rs-clip video[src]') && !__act('刪掉').disabled); });
  r.win = await ev(async () => { const vis = () => document.querySelector('.rs-acts').checkVisibility({ visibilityProperty: true }), closed = !vis(); await __press('#main .rs-open'); const m = __t.modal(), open = !!m && !!m.querySelector('video') && vis(); m.querySelector('.modal-x').click(); await __t.frames(3); return { closed, open, back: !!document.querySelector('#main .rs-clip video') && !vis() }; });
  let vids = await ev(() => { const it = __it(); return { ids: it.videoIds.slice(), set0: it.sets[0].videoId, metas: it.videoIds.map(id => { const v = S.videos.get(id); return v && [v.exerciseId, v.logId === __log().id, v.source, v.durationSec >= 1, (v.mime || '').startsWith('video/')]; }) }; });
  check('R5 "做完這一組": the clip is saved at once (like every other video, through addVideo: this exercise, this training, from the camera) and tied to that set',
    vids.ids.length === 1 && vids.set0 === vids.ids[0] && eq(vids.metas[0], [ids.sq, true, 'camera', true, true]), vids);
  check('R6 rest: the clip loops, muted, where the photo was, with the chip "剛剛・第 1 組"; "看影片" on it opens the window with 和上次比 (no earlier clip: greyed out), 慢動作, 刪掉; on the right the set card, the countdown, "開始第 2 組" with "錄這一組" beside it',
    r.phase === 'rest' && r.split && r.clip && !r.clip.two && eq(r.clip.chips, ['剛剛・第 1 組']) && eq(r.clip.srcs, ['blob']) && r.clip.muted && r.clip.loop && eq(r.acts.map(a => a[0]), ['和上次比', '慢動作', '刪掉']) && r.acts[0][1] === true && r.acts[2][1] === false && r.win.closed && r.win.open && r.win.back
      && r.big === '開始第 2 組' && r.tog.cls === 'rs-tog on' && r.name === '錄影測試甲' && r.head === '第 1 組做完了' && eq(r.links, []), r);
  check('R7 the big button and "錄這一組" are in the same place as while doing the set; the video frame is the same size as the photo was; the row of buttons is not shown',
    same(r.bigR, doGeo.bigR) && same(r.togR, doGeo.togR) && same(r.stageR, doGeo.stageR) && r.over === 0, { big: [r.bigR, doGeo.bigR], tog: [r.togR, doGeo.togR], stage: [r.stageR, doGeo.stageR], cap: [r.capR, doGeo.capR] });
  await jpg('rec-rest-review-1728');
  r = await ev(async () => { await __press(__act('慢動作')); const a = __tr(); await __press(__act('慢動作')); const b = __tr(); return { a, b }; });
  check('R8 慢動作 slows the clip to half speed and stays pressed; again goes back to normal',
    eq(r.a.clip.rates, [0.5]) && r.a.acts[1][2] === 'true' && eq(r.b.clip.rates, [1]) && r.b.acts[1][2] === 'false', { a: r.a.acts, rates: [r.a.clip.rates, r.b.clip.rates] });

  // ---------- 4. 第 2 組：刪掉 ----------
  r = await ev(async () => { await __press(__big()); await __wait(() => document.querySelector('#main .rs-live')); await __t.sleep(600); await __press(__big()); return __wait(() => !__act('刪掉').disabled && __tr().clip && __tr().clip.chips[0] === '剛剛・第 2 組'); });
  const beforeDel = r;
  r = await ev(async () => { const n0 = S.videos.size; await __press(__act('刪掉')); const m = __t.modal(), t = m && m.querySelector('h2').textContent; await __t.click('刪掉', m); await __wait(() => !document.querySelector('#main .rs-clip')); const it = __it();
    return { t, n0, n1: S.videos.size, ids: it.videoIds.length, set1: it.sets[1].videoId || null, toast: __t.lastToast(), tr: __tr() }; });
  check('R9 刪掉 asks first with the page\'s own dialog, then removes the clip for good (the video, its link from the set); the screen keeps its layout — the frame shows the exercise again, the right side does not move',
    r.t === '刪掉剛剛錄的這一段？' && r.n1 === r.n0 - 1 && r.ids === 1 && r.set1 === null && r.toast === '已經刪掉了' && r.tr.split && !r.tr.clip && same(r.tr.bigR, beforeDel.bigR) && same(r.tr.togR, beforeDel.togR) && r.tr.big === '開始第 3 組', r);

  // ---------- 5. 和上次比（以前的訓練錄過這個動作） ----------
  const OLD = await ev(async id => { const m = await __oldClip(id, '2026-12-02T02:00:00.000Z'); return { id: m.id, md: `${new Date(m.recordedAt).getMonth() + 1}/${new Date(m.recordedAt).getDate()}` }; }, ids.sq);
  r = await ev(async () => { await __press(__big()); await __wait(() => document.querySelector('#main .rs-live')); await __t.sleep(500); await __press(__big()); return __wait(() => !__act('刪掉').disabled); });
  check('R10 the last set: the same review comes first (resting before the next exercise, so − / + 15 seconds are there too) — "做完了", "3 組，每組 5 下", one big "下一個動作" with the next exercise\'s name, "加筆記" under the count, and 修改這幾組; no separate "say the key points" page any more',
    r.phase === 'wrap' && r.split && r.head === '做完了' && r.of === '3 組，每組 5 下' && r.big === '下一個動作錄影測試平板' && eq(r.links, ['修改這幾組']) && eq(r.quick, ['加筆記']) && !r.foot && !r.old && r.clip && eq(r.clip.chips, ['剛剛・第 3 組']) && r.acts[0][1] === false && r.over === 0, r);
  await jpg('rec-last-set-1728');
  r = await ev(async () => { await __press(__act('和上次比')); const a = await __wait(() => document.querySelectorAll('#main .rs-two video[src]').length === 2); await __press(__act('慢動作')); const b = __tr(); await __press(__act('慢動作')); await __press(__act('只看剛剛的')); return { a, b, c: __tr() }; });
  check('R11 和上次比: the most recent clip of this exercise from an earlier training on the left ("上次・' + OLD.md + '"), the one just recorded on the right, side by side; the button becomes a pressed "只看剛剛的"; 慢動作 slows both; pressing again goes back',
    r.a.clip.two && eq(r.a.clip.chips, ['上次・' + OLD.md, '剛剛・第 3 組']) && eq(r.a.acts[0].slice(0, 1).concat(r.a.acts[0][2]), ['只看剛剛的', 'true']) && eq(r.b.clip.rates, [0.5, 0.5]) && !r.c.clip.two && r.c.acts[0][0] === '和上次比' && r.a.over === 0, r);
  await ev(async () => { await __press(__act('和上次比')); await __wait(() => document.querySelectorAll('#main .rs-two video[src]').length === 2); });
  await jpg('rec-compare-1728');

  // ---------- 6. 下一個動作（有時間的）：一樣是開的，也能錄 ----------
  r = await ev(async () => { const n = window.__gum; await __press(__big()); return __wait(() => __it().exerciseId !== undefined && document.querySelector('#main .tr-set') && window.__gum > n && document.querySelector('#main .rs-pip video')); });
  check('R12 the next exercise records too (one setting for every exercise): "錄這一組" is on and its own camera opens', r.big === '開始第 1 組' && r.tog.cls === 'rs-tog on' && r.band && r.band.pip && !r.band.live, r);
  r = await ev(async () => { await __wait(() => document.querySelector('#main .rs-tog.on')); await __press(__big()); return __wait(() => document.querySelector('#main .rs-live')); });
  check('R13 a timed exercise records too: the countdown and the recording run together', r.phase === 'set' && r.tog.cls === 'rs-tog live' && r.band && r.band.stream && eq(r.band.cues, ['身體一直線']), r);
  r = await ev(async () => { await __wait(() => (__it().timedStage || 0) >= 3, 6000); await __press(__big()); return __wait(() => !__act('刪掉').disabled); });
  check('R14 time up, "做完這一組": "做完了", "1 組，3 秒", the clip, and "完成今天的訓練"', r.phase === 'wrap' && r.head === '做完了' && r.of === '1 組，3 秒' && r.big === '完成今天的訓練' && r.clip && eq(r.clip.chips, ['剛剛・第 1 組']), r);

  // ---------- 7. 完成頁：今天的心得 ----------
  r = await ev(async () => { await __press(__big()); await __t.until(() => document.querySelector('#main .rs-refl-cam'), 4000); await __t.frames(2);
    const card = document.querySelector('#main .rs-refl').closest('.card'), cam = card.querySelector('.rs-refl-cam'), ta = card.querySelector('textarea');
    return { h2: card.querySelector('h2').textContent, btn: [...cam.querySelectorAll('button')].map(b => [b.textContent.trim(), b.className]), ta: ta && ta.getAttribute('aria-label'), old: /今天的整體筆記/.test(document.querySelector('#main').textContent), side: cam.getBoundingClientRect().right <= ta.getBoundingClientRect().left,
      tiles: [...document.querySelectorAll('#main .fin-tiles .home-tile')].map(t => t.textContent), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  check('R15 the finish page: the old "今天的整體筆記" card is now "今天的心得" — a dark box with a red "錄心得" and a "只錄聲音" on the left, the text box on the right; the tile counts the 3 clips kept as notes',
    r.h2 === '今天的心得' && eq(r.btn.map(b => b[0]), ['錄心得', '只錄聲音']) && /\br\b/.test(r.btn[0][1]) && r.ta === '今天的心得（文字）' && !r.old && r.side && r.tiles.some(t => /^3\s*影片和筆記$/.test(t)) && r.over === 0, r);
  await jpg('rec-finish-1728');
  r = await ev(async () => { const ta = document.querySelector('#main .rs-refl textarea'); ta.value = '今天腿比較有力'; ta.dispatchEvent(new Event('change'));
    await __t.click('錄心得', document.querySelector('#main .rs-refl-cam')); const m = __t.modal(); await __t.until(() => __t.find('開始錄影', m) && !__t.find('開始錄影', m).disabled, 6000);
    const o = { title: m.querySelector('h2').textContent, hints: [...m.querySelectorAll('.cue-card .c')].map(c => c.textContent) };
    /* 錄影前倒數：在這裡就改得到，跟設定頁是同一個設定；改完按「開始錄影」照新的秒數數，那一行每個階段一樣高（按鈕不會跳） */
    const sel = () => m.querySelector('.rec-cd-s'), ht = () => Math.round(m.querySelector('.rec-ctrl').children[1].getBoundingClientRect().height), pick = v => { sel().value = v; sel().dispatchEvent(new Event('change')); };
    const cd = { label: m.querySelector('.rec-cd').firstChild.textContent, opts: [...sel().options].map(x => x.textContent), was: sel().value, h: [ht()] };
    pick('3'); cd.set = S.settings.recCountdown; await __t.click('開始錄影', m); await __t.until(() => m.querySelector('.rec-count'), 3000); cd.n = m.querySelector('.rec-count').textContent; cd.h.push(ht());
    await __t.click('取消', m); await __t.until(() => sel(), 3000); cd.again = sel().value; pick('0'); cd.end = S.settings.recCountdown; o.cd = cd;
    await __t.click('開始錄影', m); await __t.until(() => __t.find('錄好了，停止', m), 4000); await __t.sleep(1200); await __t.click('錄好了，停止', m); await __t.until(() => __t.find('存起來', m), 4000); await __t.click('存起來', m);
    await __t.until(() => !__t.modal() && document.querySelector('#main .rs-refl-cam video[src]'), 8000); await __t.frames(2);
    const v = reflOf(__lastLog().id); return { ...o, kind: v && v.kind, ex: v && v.exerciseId, dur: v && v.durationSec, more: [...document.querySelectorAll('#main .rs-refl-head .btn')].map(b => b.textContent), note: __lastLog().note }; });
  check('R16 "錄心得" opens the page\'s recorder for the reflection (its own three hints); saved, it is one video for this training that belongs to no exercise, the box plays it, and "重錄一段" appears; the typed text is the training\'s note',
    r.title === '錄今天的心得' && eq(r.hints, ['今天做了什麼', '身體的感覺', '下次想調整的地方']) && r.kind === 'reflection' && r.ex === null && r.dur >= 1 && eq(r.more, ['重錄一段']) && r.note === '今天腿比較有力', r);
  check('R16b the recorder has "錄影前倒數" right under the button (the same setting as in settings): pick 3 seconds and it counts from 3; the line keeps its height, so the button does not move', r.cd.label === '錄影前倒數' && eq(r.cd.opts, ['不倒數', '3 秒', '5 秒', '10 秒']) && r.cd.was === '0' && r.cd.set === 3 && r.cd.n === '3' && r.cd.again === '3' && r.cd.end === 0 && Math.abs(r.cd.h[0] - r.cd.h[1]) <= 1, r.cd);
  await jpg('rec-finish-reflection-1728');

  // ---------- 8. 紀錄頁：小相機和心得 ----------
  r = await ev(async () => { await __t.go('#/stats'); await __t.until(() => document.querySelector('#main .rdone-it'), 4000); await __t.frames(2);
    const balls = [...document.querySelectorAll('#main .rdone-it')].map(b => [b.querySelector('b').textContent, !!b.querySelector('.rvid-mark svg')]);
    const rf = document.querySelector('#main .rrefl'); const o = { balls, refl: rf ? { t: rf.querySelector('b').textContent, s: (rf.querySelector('.rrefl-t span') || {}).textContent, thumb: !!rf.querySelector('img'), len: (rf.querySelector('em') || {}).textContent, first: rf === document.querySelector('#main .rmain .stack').firstElementChild } : null };
    if (rf) { rf.click(); await __t.until(() => __t.modal(), 2000); o.modal = __t.modal().querySelector('h2').textContent; o.vid = !!__t.modal().querySelector('video'); __t.modal().querySelector('.modal-x').click(); }
    o.over = document.documentElement.scrollWidth - document.documentElement.clientWidth; return o; });
  check('R17 records, today: the balls of exercises with video get a small camera (both here); the reflection is the first row — thumbnail, length, "今天的心得" and the typed text — and opens the video',
    r.balls.length >= 2 && r.balls.filter(b => /^錄影測試/.test(b[0])).every(b => b[1]) && r.refl && r.refl.t === '今天的心得' && r.refl.s === '今天腿比較有力' && r.refl.thumb && /^0:0\d$/.test(r.refl.len) && r.refl.first && /^心得｜/.test(r.modal) && r.vid && r.over === 0, r);
  await jpg('rec-records-1728');

  // ---------- 9. 再練一次：還是開的；相機沒有打開；按錯了取消；最長的時間 ----------
  r = await start();
  check('R18 a new training of the same plan: "錄這一組" is still on', r.tog.cls === 'rs-tog on' && await ev(() => S.settings.camRec !== false), r);
  r = await ev(async () => { const n0 = S.videos.size; await __wait(() => document.querySelector('#main .rs-tog.on')); await __press(__big()); await __wait(() => document.querySelector('#main .rs-live')); await __t.sleep(400); await __press(document.querySelector('#main .tr-links .btn:last-child'));
    const a = await __wait(() => __it().phase === 'ready'); await __t.sleep(300); return { a, n0, n1: S.videos.size }; });
  check('R19 "按錯了，取消這一組" while recording: back to set 1, nothing saved', r.a.phase === 'ready' && r.a.sets === 0 && r.n1 === r.n0 && r.a.tog.cls === 'rs-tog on', r);
  r = await ev(async () => { S.settings.recMaxSec = 1; await __press(__big()); await __wait(() => document.querySelector('#main .rs-live')); const a = await __wait(() => document.querySelector('#main .rs-tog:not(.live)'), 4000); await __t.sleep(500);
    await __press(__big()); const b = await __wait(() => !__act('刪掉').disabled); S.settings.recMaxSec = 180; const it = __it(); return { a, b, dur: S.videos.get(it.sets[0].videoId).durationSec, max: recMax() }; });
  check('R20 a clip stops at the longest time (here set to 1 second): the set keeps running, the switch is no longer "錄影中", and what was recorded is still kept for that set; the longest is never more than 3 minutes',
    r.a.phase === 'set' && r.a.tog.cls === 'rs-tog on' && r.b.clip && r.dur <= 2 && r.max === 180, { a: r.a.tog, dur: r.dur, max: r.max });
  r = await ev(async () => { window.__deny = true; await __press('#main .rs-tog'); await __wait(() => !document.querySelector('#main .rs-tog.on')); await __press('#main .rs-tog'); const a = await __wait(() => /^M3 3l18 18/.test((document.querySelector('#main .rs-tog path') || { getAttribute: () => '' }).getAttribute('d')));
    await __press(__big()); const b = await __wait(() => document.querySelector('#main .rs-nocam')); await __t.sleep(1200); return { a, b, c: __tr(), timer: document.querySelector('#main .do-timer').textContent }; });
  check('R21 the camera refused: the switch keeps its red outline with a crossed-out camera; during the set, over the video, "相機沒有打開" with "改用手機拍好的影片檔" and a crossed-out camera box; the set still runs and counts',
    r.a.tog.cls === 'rs-tog on' && r.a.tog.d.startsWith('M3 3l18 18') && r.b.phase === 'set' && r.b.band && r.b.band.nocam === '相機沒有打開改用手機拍好的影片檔' && r.b.band.off && !r.b.band.pip && r.c.phase === 'set' && /^0:0[1-9]$/.test(r.timer) && same(r.b.bigR, r.a.bigR), r);
  await jpg('rec-permission-refused-1728');
  r = await ev(async () => { await __press(__big()); return __wait(() => __it().phase === 'rest'); });
  check('R22 without a clip the rest screen is the usual full countdown, with "錄這一組" beside "直接開始第 3 組"', r.rest && !r.split && r.big === '直接開始第 3 組' && r.tog && r.rowSame && r.over === 0, r);
  await jpg('rec-rest-nocam-1728');
  await ev(() => { window.__deny = false; });

  // ---------- 10. 三種寬度：不會往旁邊多出來；手機上整個框都是自己的鏡頭畫面 ----------
  await ev(async () => { const l = __log(); await endLog(l, nowISO()); await __t.go('#/'); });
  for (const [w, hh] of [[1280, 800], [390, 844]]) {
    await p.size(w, hh);
    r = await start();
    const a = await ev(async () => { await __wait(() => document.querySelector('#main .rs-tog.on')); await __press(__big()); return __wait(() => document.querySelector('#main .rs-live') && document.querySelector('#main .rs-pip video').readyState >= 2); });
    if (w === 390) await jpg('rec-set-recording-390');
    const b = await ev(async () => { await __t.sleep(400); await __press(__big()); return __wait(() => !__act('刪掉').disabled); });
    if (w === 390) await jpg('rec-rest-review-390');
    const c = await ev(async () => { await __press(__act('和上次比')); await __press('#main .rs-open'); return __wait(() => document.querySelectorAll('.modal .rs-two video[src]').length === 2); });
    if (w === 390) await jpg('rec-compare-390');
    const fits = await ev(() => [...document.querySelectorAll('.modal .rs-acts .btn')].every(x => x.getBoundingClientRect().right <= innerWidth && x.scrollWidth <= x.clientWidth + 1 && x.offsetTop === document.querySelector('.modal .rs-acts .btn').offsetTop));
    await ev(async () => { __t.modal().querySelector('.modal-x').click(); await __t.frames(2); });
    const lines = await ev(() => [...document.querySelectorAll('#main .big-btn, #main .rs-tog')].map(x => { const t = x.querySelector('span') || x; const r = t.getClientRects(); return [x.textContent.trim(), Math.round(t.getBoundingClientRect().height / parseFloat(getComputedStyle(t).lineHeight || 20))]; }));
    check(`R23 ${w}: recording, the rest review and 和上次比 fit — nothing sticks out sideways, the three buttons in the clip window on one row, "開始第 2 組" on one line`, a.over === 0 && b.over === 0 && c.over === 0 && fits && b.acts.length === 3 && b.big === '開始第 2 組' && lines.every(l => l[1] <= 1) && b.rowSame, { a: a.over, b: b.over, c: c.over, fits, lines });
    if (w === 390) check('R24 390: the whole video frame is the camera picture (not a small box); the cues sit over it', a.band && eq(a.band.pipR, a.band.stageR) && a.band.cues.length === 3, a.band);
    else check('R24 1280: the camera picture is the small box, bottom-right', a.band && a.band.pipR[2] < a.band.stageR[2] / 2, a.band);
    await ev(async () => { const l = __log(); await endLog(l, nowISO()); await __t.go('#/'); });
  }
  await p.size(390, 844);
  r = await ev(async () => { const l = [...S.logs.values()].filter(x => x.status === 'done').sort((a, b) => b.startedAt.localeCompare(a.startedAt)).find(x => reflOf(x.id)); await __t.go('#/train/' + l.id); await __t.until(() => document.querySelector('#main .rs-refl-cam'), 3000); await __t.frames(2);
    const cam = document.querySelector('#main .rs-refl-cam').getBoundingClientRect(), ta = document.querySelector('#main .rs-refl textarea').getBoundingClientRect(); return { stacked: ta.top >= cam.bottom - 1, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  check('R25 390: on the finish page the reflection box and the text box stack, nothing sticks out', r.stacked && r.over === 0, r);
  await jpg('rec-finish-390');
  /* 手機開著鏡頭：這個動作最近的一句話，開始這一組之前在鏡頭畫面正下方，做的時候讓給鏡頭畫面；整頁一個畫面放得下（本來這一句藏起來，鏡頭畫面卻照樣縮小、下面空一塊） */
  await p.size(390, 664);
  r = await ev(async id => { const plan = S.plans.get(id), n = await addTextNote(S.exercises.get(plan.sessions[0].items[0].exerciseId), '坐下時數到 3 再站起來');
    startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr.cam .big-btn'), 5000); await __t.frames(3);
    const look = () => { const s = document.querySelector('#main .nt-strip'), st = document.querySelector('#main .vp-stage').getBoundingClientRect(), b = document.querySelector('#main .big-btn').getBoundingClientRect(), on = !!(s && s.offsetParent);
      return { text: on ? s.innerText.trim() : null, gap: on ? Math.round(s.getBoundingClientRect().top - st.bottom) : null, stage: Math.round(st.height), btn: b.bottom <= innerHeight, scroll: document.documentElement.scrollHeight - innerHeight }; };
    const ready = look(); document.querySelector('#main .big-btn').click(); await __t.until(() => __it() && __it().phase === 'set' && document.querySelector('#main .tr.cam .do-timer'), 5000); await __t.frames(3); const doing = look();
    await endLog(__log(), nowISO()); await delTextNote(n); await __t.go('#/'); return { ready, doing }; }, ids.plan);
  check('R25b 390×664 with the camera on: the exercise\'s latest note is right under the camera picture before the set and gone while the set is done; the page never scrolls',
    r.ready.text === '坐下時數到 3 再站起來' && r.ready.gap >= 0 && r.ready.gap < 20 && r.ready.btn && r.ready.scroll <= 0 && r.doing.text === null && r.doing.btn && r.doing.scroll <= 0, r);
  /* 手機開著鏡頭，這個動作有 YouTube 示範、自己之前也錄過：鏡頭畫面照樣佔滿那一格（本來高度是 0，整塊空白） */
  await p.size(390, 844);
  r = await ev(async id => { const plan = S.plans.get(id), ex = S.exercises.get(plan.sessions[0].items[0].exerciseId), had = ex.yt; ex.yt = { id: 'AbCdEfGhIjK', title: '示範' };
    startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr.cam .big-btn'), 5000); await __t.frames(3);
    const look = () => { const v = [...document.querySelectorAll('#main .rs-pip video, #main .ac-view video')].find(x => x.getClientRects().length), b = document.querySelector('#main .big-btn').getBoundingClientRect(); return { two: !!document.querySelector('#main .tr-two'), cam: v ? [Math.round(v.getBoundingClientRect().width), Math.round(v.getBoundingClientRect().height)] : null, btn: b.bottom <= innerHeight }; };
    document.querySelector('#main .rd-tabs [data-k="cam"]').click(); await __t.frames(2);
    const ready = look(); document.querySelector('#main .big-btn').click(); await __t.until(() => __it() && __it().phase === 'set' && document.querySelector('#main .tr.cam .do-timer'), 5000); await __t.frames(3); const doing = look();
    await endLog(__log(), nowISO()); if (had) ex.yt = had; else delete ex.yt; await __t.go('#/'); return { ready, doing }; }, ids.plan);
  check('R25c 390 with the camera on, an exercise with a demo video and an earlier recording of mine: before the set 「鏡頭」 fills the box with the camera picture, and so does the set (it used to be an empty box)',
    !r.ready.two && r.doing.two && [r.ready, r.doing].every(x => x.cam && x.cam[0] > 200 && x.cam[1] > 200 && x.btn), r);
  await p.size(390, 844);
  r = await ev(() => [...document.querySelectorAll('#main .seg button, #main button')].length >= 0 && (() => { location.hash = '#/settings'; return true; })());
  r = await ev(async () => { await __t.until(() => /最長錄影時間/.test(document.querySelector('#main').textContent), 3000); const row = [...document.querySelectorAll('#main *')].find(e => e.children.length && /^最長錄影時間/.test(e.textContent.trim()) && e.querySelector('.seg'));
    return row ? [...row.querySelectorAll('.seg button')].map(b => b.textContent) : null; });
  check('R26 settings: the longest recording is at most 3 minutes (1, 2 or 3)', eq(r, ['1 分鐘', '2 分鐘', '3 分鐘']), r);

  // ---------- 11. 同一天好幾次訓練（紀錄頁疊起來）：心得在打開的那一疊裡面 ----------
  await p.size(1728, 1000);
  r = await ev(async () => { await __t.go('#/stats'); await __t.until(() => document.querySelector('#main .rstack'), 4000); await __t.frames(2);
    const n = document.querySelectorAll('#main .rstack').length, top = !!document.querySelector('#main .rmain .stack > .rrefl');
    for (let i = 0; i < n; i++) { const b = document.querySelectorAll('#main .rstack')[i]; if (!b) break; b.click(); await __t.frames(3); if (document.querySelector('#main .rsess-open .rrefl')) break; }
    const open = document.querySelector('#main .rsess-open'), kids = open ? [...open.children].map(k => k.className.split(' ')[0]) : [];
    return { n, top, kids, t: open && (open.querySelector('.rrefl b') || {}).textContent, marks: open ? open.querySelectorAll('.rsess-balls .rvid-mark').length : 0, over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  check('R28 records on a day with several trainings (piles): no reflection row above the piles; opening the training that has one shows it inside, between its title row and its balls, and its balls have the camera mark',
    r.n >= 2 && !r.top && eq(r.kids, ['rsess-head', 'rrefl', 'rdone']) && r.t === '今天的心得' && r.marks >= 1 && r.over === 0, r);
  await jpg('rec-records-stack-1728');
  // ---------- 12. 鏡頭被系統關掉（螢幕鎖住、來電）：錄到的留著，下一組重新打開鏡頭照樣錄 ----------
  r = await ev(async () => {
    const at = nowISO(), ex = { id: 'rt_lost', name: '鏡頭斷掉測試', bodyParts: ['腿'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at };
    S.exercises.set(ex.id, ex); await persist('exercises', ex); S.settings.recSet = { ...(S.settings.recSet || {}), rt_lost: true };
    const plan = { id: 'rt_lostp', title: '斷掉', sessions: [{ id: 's1', title: '斷掉', items: [{ exerciseId: 'rt_lost', sets: 3, reps: 5, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' }] }] };
    S.plans.set(plan.id, plan); startSession(plan, plan.sessions[0]);
    const live = () => /錄影中/.test((document.querySelector('#main .rs-tog') || {}).textContent || ''), out = [];
    await __t.until(() => document.querySelector('#main .rs-pip video'), 4000);
    const kill = fire => { for (const t of document.querySelector('#main .rs-pip video').srcObject.getTracks()) { t.stop(); if (fire) t.dispatchEvent(new Event('ended')); } };
    __big().click(); await __t.until(live, 4000); await __t.sleep(1500);
    kill(true); await __t.frames(2); out.push(live());   // 第 1 組做到一半斷掉
    __big().click(); await __t.until(() => __it().sets[0] && __it().sets[0].videoId, 12000);
    __big().click(); out.push(!!await __t.until(live, 4000)); await __t.sleep(1200);   // 第 2 組
    __big().click(); await __t.until(() => __it().sets[1] && __it().sets[1].videoId, 12000);
    const v = document.querySelector('#main .rs-pip video'); if (v) kill(false); else for (const t of (window.__stream || { getTracks: () => [] }).getTracks()) t.stop();
    __big().click(); out.push(!!await __t.until(live, 4000)); await __t.sleep(1200);   // 第 3 組：開始的時候才發現鏡頭斷了
    __big().click(); await __t.until(() => __it().sets[2] && __it().sets[2].videoId, 12000);
    return { live: out, vids: __it().sets.map(s => !!(s.videoId && S.videos.get(s.videoId).size > 0)) };
  });
  check('R29 the camera cut off in the middle of a set: what was recorded is kept, 錄影中 goes off, and the next sets open the camera again and record', eq(r, { live: [false, true, true], vids: [true, true, true] }), r);
  check('R27 no page errors', p.errs.length === 0, p.errs.slice(0, 5));
  await p.close();

  /* ---------- 手機的錄影是一秒交一小段（電腦 Chrome 的 MP4 是停下來才一次交出來，所以上面的檢查看不出來）。
     這裡不讓 Chrome 用 MP4，改用也是一秒交一段的 WebM：每個動作的最後一組做完馬上關相機，那一段還是要完整、放得出來 ---------- */
  const q = await open(FILE, 'train_rec_chunks', { media: true, pre: 'const sup0 = MediaRecorder.isTypeSupported.bind(MediaRecorder); MediaRecorder.isTypeSupported = t => !/mp4/.test(t) && sup0(t);' });
  await q.ev(HELP);
  const id2 = await q.ev(async P => {
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
    const v = validatePlan(P); const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings(); return plan.id;
  }, PLAN);
  r = await q.ev(async id => {
    const plan = S.plans.get(id); startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000);
    await __wait(() => window.__gum > 0 && document.querySelector('#main .rs-pip video'));
    const live = () => !!document.querySelector('#main .rs-live'), setDone = n => __t.until(() => { const l = __lastLog(), s = l.items[0].sets[n - 1]; return s && s.videoId && S.videos.get(s.videoId); }, 12000);
    for (let n = 1; n <= 3; n++) {   // 甲：三組，每組錄 2.4 秒左右（至少交過兩小段）
      await __press(__big()); await __t.until(live, 5000); await __t.sleep(2400); await __press(__big()); await setDone(n);
      if (n < 3) await __t.until(() => /直接開始|開始第/.test((__big() || {}).textContent || ''), 4000);
    }
    const phase = __it().phase;
    await __press(__big()); await __t.until(() => __log().cursor === 1 && __big(), 4000);   // 下一個動作：平板 3 秒、只有一組（第一組就是最後一組）
    await __press(__big()); await __t.until(live, 5000); await __t.sleep(2400);
    if (__it().phase === 'set') await __press(__big());
    await __t.until(() => { const s = __log().items[1].sets[0]; return s && s.videoId && S.videos.get(s.videoId); }, 12000);
    const look = async vid => {
      const b = await videoBlob(vid), head = new Uint8Array(await b.slice(0, 12).arrayBuffer()), v = document.createElement('video'); v.muted = true; v.src = URL.createObjectURL(b);
      const ok = await new Promise(res => { v.onloadedmetadata = () => res(true); v.onerror = () => res(false); setTimeout(() => res(false), 5000); });
      return { kind: vidKind(head), cut: vidCut(head), size: b.size, plays: ok, w: v.videoWidth, dur: S.videos.get(vid).durationSec };
    };
    const l = __log(), out = [];
    for (const s of [...l.items[0].sets, ...l.items[1].sets]) out.push(await look(s.videoId));
    return { phase, clips: out, toast: __t.lastToast() };
  }, id2);
  const big = Math.max(...r.clips.map(c => c.size));
  check('R30 a recorder that hands over a piece every second (like the phones): the last set of an exercise is closed at once, and its clip is still whole — starts like a video, plays, about as big as the other sets (not just the last second)',
    r.phase === 'wrap' && r.clips.length === 4 && r.clips.every(c => c.kind === 'video/webm' && !c.cut && c.plays && c.w > 0) && r.clips.slice(0, 3).every(c => c.size > big * .5) && r.clips[3].size > 40000, r);
  r = await q.ev(async () => {   // 停下來馬上錄下一段、停下來馬上關：兩段都要完整
    const c = createSetCam(() => {}); c.open(); await __t.until(() => c.state === 'ready', 8000);
    c.record(); await __t.sleep(2300); const a = c.stop(); c.record(); await __t.sleep(2300); const b = c.stop(); c.close();
    const st = c.stream, ra = await a, rb = await b, head = async x => vidKind(new Uint8Array(await x.blob.slice(0, 12).arrayBuffer()));
    await __t.sleep(200);
    return { a: [await head(ra), ra.blob.size, ra.dur], b: [await head(rb), rb.blob.size, rb.dur], closed: c.state === 'off' && !st, camOff: (window.__stream ? window.__stream.getTracks() : []).every(t => t.readyState === 'ended') };
  });
  check('R31 stopping and recording the next one right away, then closing right away: both clips are whole, and the camera is switched off once the last one is in',
    r.a[0] === 'video/webm' && r.b[0] === 'video/webm' && r.a[1] > 40000 && r.b[1] > 40000 && r.closed && r.camOff, r);
  r = await q.ev(async () => {   // 以前存壞的（只剩後面一小段）：寫清楚，不叫人再試
    const ex = [...S.exercises.values()][0], good = await videoBlob([...S.videos.values()].find(v => v.durationSec).id), tail = good.slice(good.size - 30000, good.size, 'video/webm');
    const m = await addVideo(ex, tail, { source: 'camera', durationSec: 41, logId: 'log_cut' });
    const url = await videoUrl(m.id), gone = videoGone(m).textContent, w = vidWait(); w.fail(null, CUT_MSG());
    return { url, cut: vidCuts.has(m.id), gone, retry: !!w.el.querySelector('button'), text: w.el.textContent };
  });
  check('R32 a clip saved broken before the fix (only its last piece): no player, it says "這一段錄影沒有存完整，放不出來", and there is no "再試一次"',
    r.url === null && r.cut && r.gone === '這一段錄影沒有存完整，放不出來' && !r.retry && r.text === '這一段錄影沒有存完整，放不出來', r);
  r = await q.ev(async () => {   // 剩下的那一小段開頭剛好像舊的 .mov（mdat）：用這個 App 錄的一樣算壞掉；自己選檔案放進來的不算
    const ex = [...S.exercises.values()][0], junk = new Uint8Array(120000); junk.set([0, 1, 0xc4, 0x20, 0x6d, 0x64, 0x61, 0x74]); for (let i = 8; i < junk.length; i++) junk[i] = (i * 31) % 251;
    const mk = () => new Blob([junk], { type: 'video/mp4' });
    const cam = await addVideo(ex, mk(), { source: 'camera', durationSec: 75, logId: 'log_cut' }), up = await addVideo(ex, mk(), { source: 'upload', durationSec: 75 });
    const a = await videoUrl(cam.id), b = await videoUrl(up.id);
    return { cam: a, camCut: vidCuts.has(cam.id), gone: videoGone(cam).textContent, up: String(b).slice(0, 5), upCut: vidCuts.has(up.id), fresh: await blobCut(mk(), { source: 'camera' }), head: [vidCutFor({ source: 'camera' }, junk.slice(0, 12)), vidCutFor({ source: 'upload', durationSec: 75 }, junk.slice(0, 12), 120000), vidCutFor({ durationSec: 75 }, junk.slice(0, 12), 120000), vidCutFor({ durationSec: 75 }, junk.slice(0, 12), 9e6), vidCutFor(null, junk.slice(0, 12))] };
  });
  check('R32b what is left starts like an old .mov (mdat): a clip this app recorded is still "沒有存完整" (奶奶的側蹲, 116 KB); a file the user picked themselves is left alone; unknown origin goes by size against length',
    r.cam === null && r.camCut && r.gone === '這一段錄影沒有存完整，放不出來' && r.up === 'blob:' && !r.upCut && r.fresh === true && JSON.stringify(r.head) === '[true,false,true,false,false]', r);
  r = await q.ev(async () => {   // 自己的當日影片清單：放不出來的那一段有「刪掉」，按了就刪（不再問一次），紀錄上不再指著它
    const ex = [...S.exercises.values()][0], date = '2026-11-20', at = date + 'T04:00:00.000Z', junk = new Uint8Array(90000); junk.set([0, 1, 0xc4, 0x20, 0x6d, 0x64, 0x61, 0x74]); for (let i = 8; i < junk.length; i++) junk[i] = (i * 17) % 251;
    const log = { id: 'log_cutdel', planId: null, sessionId: null, planTitle: '', sessionTitle: '下肢', date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items: [{ exerciseId: ex.id, name: ex.name, bodyParts: (ex.bodyParts || []).slice(),
      planned: { sets: 1, reps: 6, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: [{ startedAt: at, endedAt: at, elapsedSec: 41, reps: 6, durationSec: null, weightKg: 0 }], note: '', videoIds: [] }] };
    S.logs.set(log.id, log); await persist('logs', log);
    const v = await addVideo(ex, new Blob([junk], { type: 'video/mp4' }), { source: 'camera', durationSec: 41, logId: log.id });
    log.items[0].sets[0].videoId = v.id; log.items[0].videoIds = [v.id]; await persist('logs', log);
    while (modalStack.length) modalStack[modalStack.length - 1].close();
    openDayReel(date); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-row.cut .cut-del'), 15000);
    const row = __t.modal().querySelector('.rl-row'), chk = row.querySelector('input[type=checkbox]');
    const before = { text: row.querySelector('.rl-strip > p').textContent, cam: !!row.querySelector('.rl-frame .cut-cam'), on: chk.checked, dis: chk.disabled, off: row.classList.contains('off'), asks: 0 };
    row.querySelector('.cut-del').click(); await __t.until(() => !row.classList.contains('cut'), 15000); await __t.frames(2);
    const l = S.logs.get(log.id).items[0];
    return { before, dialogs: document.querySelectorAll('.modal').length, toast: __t.lastToast(), has: S.videos.has(v.id), blob: !!(await DB.get('blobs', v.id)), ref: [l.sets[0].videoId || '', (l.videoIds || []).join()], cls: row.className, dis: chk.disabled, on: chk.checked, del: !!row.querySelector('.cut-del') };
  });
  check('R32c 刪掉 on one\'s own broken clip in the day-video list: one press deletes it (no second question) from this device and from the record; the row becomes a picture row that can be ticked',
    r.before.text === '這一段錄影沒有存完整，放不出來' && r.before.cam && !r.before.on && r.before.dis && !r.before.off && r.dialogs === 1 && r.toast === '影片已刪除' && !r.has && !r.blob && r.ref.join('|') === '|' && /\bpic\b/.test(r.cls) && !/\bcut\b/.test(r.cls) && !r.dis && !r.on && !r.del, r);
  check('R33 no page errors there either', q.errs.length === 0, q.errs.slice(0, 5));
  console.log(`\n${pass} passed, ${fail} failed`);
  await q.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });

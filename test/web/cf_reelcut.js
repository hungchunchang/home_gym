// 當日影片自動截完整動作、選封面、選要不要訓練總結（2027-01-01）。
// A：找完整動作的規則（scanPose、scanPick、scanSpan）直接餵立體人形的點（lib/pose3d.js）；B：真的走一次「做成當日影片」。
// 影片是網頁裡用畫布錄的假影片，身體的點用假的（__poseStub 照影片放到第幾秒給人形的點），瀏覽器是靜音的。
// SHOTS=資料夾：只截圖（SHOT_RUNS=zh:390,en:1280…；CLIPS=a.webm,b.webm,c.webm 換成真的影片；POSE_URL=放著 MediaPipe 程式和模型的網址，用真的模型看；REEL_OUT=檔名開頭，真的做一支存下來）
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js'); const P3 = require('./lib/pose3d.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR } = prepare(); const OUT = outDir('cf_reelcut');
const PORT = +(process.env.CF_PORT || 9735);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const sq = P3.MOVES.squat({}), still = P3.MOVES.stand(), walk = P3.MOVES.knees({ th: 40, cad: 110 });
/* 先站 2 秒、彎一點點（撿東西，髖只低 8 公分），第 4 秒起才一直蹲，一下 2.4 秒 */
const late = { pose: t => t < 2 ? still.pose(t) : t < 3.5 ? P3.MOVES.squat({ depth: .08, period: 1.5 }).pose(t - 2) : t < 4 ? still.pose(t) : sq.pose(t - 4) };
const cam = az => P3.camera({ az, dist: 3, hc: 1, vfov: 50, ar: 9 / 16 });
const film = (mv, az, T, fps = 12) => P3.film(mv, cam(az), { T, fps, noise: .003, seed: 5 });

/* 昨天的一次訓練：深蹲兩組（第 2 組最重）、農夫走路（計時）、平板支撐沒錄、沒有人的一段。who 的點照影片的寬分 */
const setup = async (films, real = [], pose = null) => {
  if (pose) window.__poseSrc = { lib: pose + '/package/vision_bundle.mjs', wasm: pose + '/package/wasm', model: pose + '/pose.task' };   // 真的模型（POSE_URL）
  else window.__poseStub = { n: 0, detect: v => { __poseStub.n++; const f = films[v.videoWidth]; return f ? f[Math.min(f.length - 1, Math.floor(v.currentTime * 12))] : null; } };
  const mk = async (w, h, sec, hue) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); let t0 = performance.now();
    const t = setInterval(() => { const n = (performance.now() - t0) / 1000; g.fillStyle = `hsl(${hue},40%,30%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.font = '40px sans-serif'; g.fillText(n.toFixed(1), 50, 60); g.beginPath(); g.arc(w / 2, h / 2 + Math.sin(n * 2.6) * h / 4, Math.min(w, h) / 8, 0, 7); g.fill(); }, 33);
    const rec = new MediaRecorder(c.captureStream(30)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, sec * 1000)); rec.stop(); await done; clearInterval(t);
    return new Blob(parts, { type: (rec.mimeType || 'video/webm').split(';')[0] });
  };
  const clip = (i, ...a) => real[i] ? fetch('data:video/webm;base64,' + real[i]).then(r => r.blob()) : mk(...a);   // real：截圖用的真影片（CLIPS）
  const [b1, b2, b3] = await Promise.all([clip(0, 180, 320, 12, 160), clip(1, 200, 320, 7, 30), clip(2, 160, 320, 7, 260)]);
  const d = new Date(); d.setDate(d.getDate() - 1); const D = ymd(d), at = D + 'T04:00:00.000Z';
  const items = [], sets = (n, o) => Array.from({ length: n }, (_, i) => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: 8, durationSec: null, weightKg: 20 + i * 10, ...o }));
  const log = { id: 'cut-log', planId: null, sessionId: null, planTitle: '', sessionTitle: $t('訓練'), date: D, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items };
  const add = async (id, name, ss, blob, n) => {
    const ex = { id, name, bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at }; S.exercises.set(id, ex); await persist('exercises', ex);
    const v = await addVideo(ex, blob, { source: 'camera', logId: log.id }); ss[n].videoId = v.id;
    items.push({ exerciseId: id, name, bodyParts: [], planned: { sets: ss.length, reps: 8, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: ss, note: '', videoIds: [v.id] });
  };
  await add('cut-sq', LANG === 'en' ? 'Goblet squat' : LANG === 'ja' ? 'ゴブレットスクワット' : '高腳杯深蹲', sets(2, {}), b1, 1);
  await add('cut-fw', LANG === 'en' ? 'Farmer\'s walk' : LANG === 'ja' ? 'ファーマーズウォーク' : '農夫走路', sets(1, { reps: null, durationSec: 30 }), b2, 0);
  await add('cut-no', LANG === 'en' ? 'Dumbbell row' : LANG === 'ja' ? 'ダンベルロウ' : '啞鈴划船', sets(1, {}), b3, 0);
  S.logs.set(log.id, log); await persist('logs', log); window.__log = log;
  Object.assign(statsState, { who: null, tab: 'today', unit: 'ex', last: 'today', sub: D, day: D, pick: 0, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, dsel: null, dopen: null });
  await __t.go('#/stats'); await __t.until(() => document.querySelector('#main .rl-go')); return D;
};
const pick = async () => { document.querySelector('.rl-go button').click(); await __t.until(() => { const r = [...document.querySelectorAll('.modal .rl-row')]; return r.length === 3 && r.every(x => x.querySelector('.rl-strip.full')); }, 20000); };
const scanned = async () => { await __t.until(() => [...document.querySelectorAll('.modal .rl-row .rl-time b')].every(b => /\d:\d\d/.test(b.textContent)), 90000); await __t.frames(2); };
const films = { 180: film(late, 60, 12), 200: film({ pose: t => t < 2 ? still.pose(t) : walk.pose(t - 2) }, 60, 7) }, LM = Object.fromEntries(Object.entries(films).map(([k, f]) => [k, f.map(x => x.lm)]));

(async () => {
  const be = await backend(PORT); const fr = await front(SITE_DIR, be.url);
  if (process.env.SHOTS) {
    fs.mkdirSync(process.env.SHOTS, { recursive: true }); const real = (process.env.CLIPS || '').split(',').filter(Boolean).map(f => fs.readFileSync(f).toString('base64'));
    for (const [lang, ws] of (process.env.SHOT_RUNS || 'zh:1728,zh:1280,zh:390,en:1280,en:390,ja:1280,ja:390').split(',').map(x => x.split(':'))) {
      const w = +ws, hh = w < 500 ? 844 : w > 1500 ? 1080 : 900, p = await open(fr.url + '/' + encodeURIComponent('運動筆記.html') + (lang !== 'zh' ? '?lang=' + lang : ''), 'cut' + lang + w, { w, h: hh, plans: 1, flags: ['--autoplay-policy=no-user-gesture-required'] });
      const shot = n => p.shot(path.join(process.env.SHOTS, `${n}-${lang}-${w}.png`));
      await p.ev(setup, real.length ? { 640: LM[200], ...LM, 720: LM[180], 1080: LM[200] } : LM, real, process.env.POSE_URL || null); await p.ev(pick); await p.ev(scanned); await p.ev(() => { document.activeElement.blur(); document.querySelectorAll('.toast').forEach(t => t.remove()); });
      await shot('edit');
      await p.ev(async () => { document.querySelector('.rl-row .rl-cov').click(); await __t.until(() => !document.querySelector('.rl-cover .rl-strip').hidden); await __t.sleep(1200); document.activeElement.blur(); document.querySelector('.modal-body').scrollTop = 0; }); await shot('cover');
      await p.ev(async () => { await songAdd(new File([new Uint8Array(200)], (LANG === 'en' ? 'Morning run' : LANG === 'ja' ? '朝ランの曲' : '晨跑的歌') + '.mp3', { type: 'audio/mpeg' }));   // 配樂：有一首自己的，選了「琴聲」
        document.querySelector('.rl-music .sd-opt[data-k=piano]').click(); await __t.until(() => document.querySelectorAll('.rl-music .sd-opt').length === 8 && document.querySelector('.rl-music .sd-opt[data-k=piano]').ariaPressed === 'true'); musicStop(); document.activeElement.blur();
        const b = document.querySelector('.modal-body'); b.scrollTop = b.scrollHeight; await __t.frames(2); }); await shot('end');
      if (process.env.REEL_OUT) {   // 真的做一支，存成檔案
        const b64 = await p.ev(async () => { __t.find('做成影片', __t.modal()).click(); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 90000, 200); document.querySelectorAll('.toast').forEach(t => t.remove());
          const b = await (await fetch(__t.modal().querySelector('.rl-done video').src)).blob(); return new Promise(r => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.readAsDataURL(b); }); });
        fs.writeFileSync(`${process.env.REEL_OUT}-${lang}-${w}.webm`, Buffer.from(b64, 'base64')); await p.ev(() => __t.frames(3)); await shot('done');
      }
      console.log(lang, w, await p.ev(() => { const b = document.querySelector('.modal-body'); return b.scrollWidth - b.clientWidth; }), p.errs); await p.close();
    }
    process.exit(0);
  }
  const p = await open(fr.url + '/' + encodeURIComponent('運動筆記.html'), 'reelcut', { w: 1280, h: 900, plans: 1, flags: ['--autoplay-policy=no-user-gesture-required'] }); const { ev } = p;   // 配樂要 AudioContext 真的在跑（瀏覽器還是靜音的）
  /* A. 規則 */
  const rule = (fm, kind, done, go) => ev((fm, kind, done, go) => { const ps = []; for (const x of fm) { ps.push(scanPose(x.lm, x.t / 1000, x.ar)); const r = go ? scanSpan(ps, true, 99, x.t / 1000) : scanPick(ps, kind, false); if (r) return { ...r, seenTo: x.t / 1000 }; } return done ? scanPick(ps, kind, true) : null; }, fm, kind, !!done, !!go);
  for (const az of [45, 90]) {
    const r = await rule(film(late, az, 14), 'squat');
    check(`A1 squat filmed from ${az}°: the first full rep (4.0–6.4 s), not the small bend before it, and it stops before the end`, r && Math.abs(r.a - 4) < .4 && Math.abs(r.b - 6.2) < .45 && r.seenTo < 10, r);
  }
  let r = await rule(film({ pose: t => t < 2 ? still.pose(t) : t < 4.4 ? sq.pose(t - 2) : still.pose(t) }, 90, 8), 'squat', true);
  check('A2 only one rep in the whole clip: that one', r && Math.abs(r.a - 2) < .4 && Math.abs(r.b - 4.2) < .45, r);
  r = await rule(film(still, 90, 10), 'squat', true); check('A3 just standing: nothing found', !r, r);
  r = await rule(film(sq, 90, 12), null); check('A4 an exercise the camera does not count, moving back and forth: one cycle', r && r.b - r.a > 1.4 && r.b - r.a < 2.5, r);
  r = await rule(film({ pose: t => t < 3 ? still.pose(t) : walk.pose(t - 3) }, 90, 9), null, false, true); check('A5 walking: 3 seconds, once really moving', r && r.len === 3 && r.start > 1.5 && r.start < 3.3, r);
  r = await ev(() => ['農夫走路', "Farmer's carry", '跑步', 'ファーマーズウォーク', '弓箭步走', '平板支撐', '深蹲'].map(n => !exKind(null, n) && SCAN_GO.test(n))); check('A6 which names are "walking"', r.join() === 'true,true,true,true,false,false,false', r);

  /* B. 走一次 */
  const D = await ev(setup, LM); await ev(pick); await ev(scanned);
  const rows = () => ev(() => [...document.querySelectorAll('.modal .rl-row')].map(r => ({ time: r.querySelector('.rl-time b').textContent, start: +r.querySelector('.rl-range').value, max: +r.querySelector('.rl-range').max, w: parseFloat(r.querySelector('.rl-win').style.width), note: [...r.querySelectorAll('.rl-wait')].filter(x => !x.hidden).map(x => x.textContent).join() })));
  let st = await rows();
  check('B1 squat: the blue frame is on the first full rep (about 3.8–6.5 s)', Math.abs(st[0].start - 3.85) < .5 && st[0].w / 100 * 12 > 2 && st[0].w / 100 * 12 < 3.3 && !st[0].note, st[0]);
  check('B2 farmer\'s walk: 3 seconds of walking', st[1].start > .8 && st[1].start < 2.4 && Math.abs(st[1].w / 100 * 7 - 3) < .2 && !st[1].note, st[1]);
  check('B3 nobody in the clip: the middle 4 seconds, and it says so', Math.abs(st[2].start - 1.5) < .5 && /沒找到完整動作/.test(st[2].note), st[2]);
  st = await ev(() => ({ picks: document.querySelectorAll('.rl-pick').length, on: [...document.querySelectorAll('.rl-pick')].findIndex(b => b.classList.contains('on')), strip: document.querySelector('.rl-cover .rl-strip').hidden, tail: document.querySelector('.rl-end input').checked,
    cov: [...document.querySelectorAll('.rl-row .rl-cov')].map(l => !l.hidden && l.getAttribute('aria-pressed') === 'false') }));
  check('B4 cover: the date card (chosen) or your own photo; every clip row has "use as cover", unticked; the workout summary is ticked', st.picks === 2 && st.on === 0 && st.strip && st.tail && st.cov.join() === 'true,true,true', st);
  const mid = () => ev(() => { const c = document.querySelector('.rl-cover .rl-frame canvas'), d = c.getContext('2d').getImageData(c.width / 2, c.height * .3, 1, 1).data; return [...d].slice(0, 3); });
  const blue = await mid();
  await ev(async () => { document.querySelector('.rl-row .rl-cov').click(); await __t.until(() => !document.querySelector('.rl-cover .rl-strip').hidden); await __t.sleep(1000); });
  const g1 = await mid(), at1 = await ev(() => +document.querySelector('.rl-cover .rl-range').value);
  check('B5 "use as cover" on an exercise: its picture becomes the cover (middle of the rep) and the frame can be chosen', g1.join() !== blue.join() && g1[1] > g1[0] && at1 > 4.3 && at1 < 6, { blue, g1, at1 });
  st = await ev(async () => { const c = [...document.querySelectorAll('.rl-row .rl-cov')], P = () => c.map(x => x.getAttribute('aria-pressed') === 'true'); c[1].click(); await __t.sleep(800); const a = P(), cells = document.querySelectorAll('.rl-pick').length, name = document.querySelector('.rl-cover .rl-head span').textContent, framed = document.querySelectorAll('.rl-row.cov').length; c[1].click(); await __t.frames(2); const b = P(), on = [...document.querySelectorAll('.rl-pick')].findIndex(x => x.classList.contains('on'));
    c[0].click(); await __t.until(() => !document.querySelector('.rl-cover .rl-strip').hidden); await __t.sleep(1000); return { a, b, on, cells, name, framed }; });
  check('B5b only one exercise is the cover at a time; unticking it goes back to the date card', st.a.join() === 'false,true,false' && st.b.join() === 'false,false,false' && st.on === 0 && st.cells === 3 && /農夫走路/.test(st.name) && st.framed === 1, st);
  await ev(async () => { const i = document.querySelector('.rl-cover .rl-range'); i.value = '1'; i.dispatchEvent(new Event('input')); document.querySelector('.rl-end input').click(); });
  await p.shot(path.join(OUT, 'edit.png'));
  await ev(async () => { __t.find('做成影片', __t.modal()).click(); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 60000, 200); });
  st = await ev(async D => { const v = __t.modal().querySelector('.rl-done video'); await __t.until(() => v.readyState >= 1, 8000); if (!isFinite(v.duration)) { v.currentTime = 1e6; await __t.until(() => isFinite(v.duration), 8000); }
    const k = reelsOf(D)[0], im = await reelImg(k.thumb), c = document.createElement('canvas'); c.width = im.naturalWidth; c.height = im.naturalHeight; c.getContext('2d').drawImage(im, 0, 0);
    let aud = 'none'; try { const b = await new AudioContext().decodeAudioData(await (await fetch(v.src)).arrayBuffer()); aud = b.duration; } catch (e) { /* 沒有聲音 */ }
    return { dur: v.duration, aud, n: __t.modal().querySelectorAll('.rl-story button').length, th: [...c.getContext('2d').getImageData(c.width / 2, c.height * .3, 1, 1).data].slice(0, 3) }; }, D);
  check('B6 the video: cover 2.5 s + the rep + 3 s + 4 s, no summary at the end, no sound', st.aud === 'none' && st.n === 4 && Math.abs(st.dur - (2.5 + 2.7 + 3 + 4)) < 1.8, st);
  check('B7 the cover is the thumbnail on that day', st.th[1] > st.th[0] && st.th[1] >= st.th[2] && st.th[2] < 120, st);
  st = await ev(async () => { const n = __poseStub.n; __t.find('重做', __t.modal()).click(); await __t.until(() => document.querySelectorAll('.modal .rl-row .rl-strip.full').length >= 3, 20000); await __t.frames(2);
    return { scans: __poseStub.n - n, tail: document.querySelector('.rl-end input').checked, on: [...document.querySelectorAll('.rl-row .rl-cov')].findIndex(b => b.getAttribute('aria-pressed') === 'true'), at: +document.querySelector('.rl-cover .rl-range').value, start: +document.querySelector('.modal .rl-row .rl-range').value }; });
  check('B8 "redo" keeps the cover, the summary choice and the cuts, without looking again', st.scans === 0 && !st.tail && st.on === 0 && Math.abs(st.at - 1) < .11 && Math.abs(st.start - 3.85) < .5, st);
  /* 自己的照片 */
  st = await ev(async () => { const c = document.createElement('canvas'); c.width = 300; c.height = 400; const g = c.getContext('2d'); g.fillStyle = '#e02020'; g.fillRect(0, 0, 300, 400); const b = await new Promise(r => c.toBlob(r, 'image/png'));
    const i = document.querySelector('.rl-cover input[type=file]'), dt = new DataTransfer(); dt.items.add(new File([b], 'a.png', { type: 'image/png' })); i.files = dt.files; i.dispatchEvent(new Event('change'));
    await __t.until(() => document.querySelector('.rl-cover .rl-pick:last-child.on'), 5000); if (document.querySelector('.rl-row.cov')) throw new Error('still framed'); await __t.frames(2); return 1; });
  const red = await mid(); check('B9 your own photo as the cover', red[0] > 180 && red[1] < 80, red);
  /* 模型沒載到：寫出來、可以再試一次；自己拖了就不再動 */
  st = await ev(async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); scanMemo.clear(); localStorage.removeItem('hg-cut'); const ok = window.__poseStub; window.__poseStub = { then: (a, b) => b(new Error('offline')) };
    document.querySelector('.rl-go button').click(); await __t.until(() => /動作辨識沒有載入/.test((document.querySelector('.modal .rl-row') || {}).textContent || ''), 15000);
    const r = document.querySelector('.modal .rl-row'), t = r.querySelector('.rl-time b').textContent; window.__poseStub = ok; __t.find('再試一次', r).click(); await __t.until(() => !/動作辨識沒有載入|找完整/.test(r.textContent), 20000); return { t, start: +r.querySelector('.rl-range').value, tail: document.querySelector('.rl-end input').checked }; });
  check('B10 the model did not load: says so with "try again"; trying again finds the rep. The summary choice is remembered', /0:0\d – 0:0\d/.test(st.t) && Math.abs(st.start - 3.85) < .5 && !st.tail, st);
  st = await ev(async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); scanMemo.clear(); localStorage.removeItem('hg-cut'); document.querySelector('.rl-go button').click(); await __t.until(() => /找完整動作中/.test((document.querySelector('.modal .rl-row .rl-time b') || {}).textContent || ''), 15000);
    const i = document.querySelector('.modal .rl-row .rl-range'); i.value = '0.5'; i.dispatchEvent(new Event('input')); await __t.until(() => [...document.querySelectorAll('.modal .rl-row .rl-time b')].every(b => /\d:\d\d/.test(b.textContent)), 30000); await __t.sleep(500); return { v: +i.value, t: document.querySelector('.modal .rl-row .rl-time b').textContent }; });
  check('B11 dragging the frame while it is still looking: your choice stays', st.v === .5 && st.t === '4 秒0:01 – 0:05', st);
  /* 藍框兩邊可以拖：改這一段多長 */
  st = await ev(async () => {
    const r = document.querySelector('.modal .rl-row'), [a, b] = ['.rl-grip.a', '.rl-grip.b'].map(q => r.querySelector(q)), i = r.querySelector('.rl-range'), strip = r.querySelector('.rl-strip');
    const key = (g, k, n = 1, shift = true) => { for (let j = 0; j < n; j++) g.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey: shift, bubbles: true })); };
    const see = () => ({ v: +i.value, max: +i.max, t: r.querySelector('.rl-time b').textContent, w: Math.round(parseFloat(r.querySelector('.rl-win').style.width) / 100 * 12 * 10) / 10, now: [a, b].map(g => +g.getAttribute('aria-valuenow')) });
    const out = {}; key(b, 'ArrowRight', 2); out.longer = see(); key(b, 'ArrowLeft', 1, false); out.fine = see();
    const box = r.querySelector('.rl-track').getBoundingClientRect(), ab = a.getBoundingClientRect(), pe = (t, x) => a.dispatchEvent(new PointerEvent(t, { clientX: x, clientY: box.top + 5, pointerId: 7, bubbles: true, button: 0 }));
    pe('pointerdown', ab.left + 4); pe('pointermove', ab.left + 4 + box.width / 12); pe('pointerup', ab.left + 4 + box.width / 12); pe('pointermove', ab.left + 4 + box.width / 2); out.drag = see();   // 往右拖一秒：開頭晚一秒，結尾不動；放開之後再動不算
    key(b, 'ArrowLeft', 30); out.min = see(); key(b, 'ArrowRight', 30); out.max = see(); key(a, 'ArrowLeft', 30); out.left = see(); key(b, 'ArrowRight', 30); out.cap = see();
    out.hit = [a, b].map(g => { const q = g.getBoundingClientRect(); const sb = strip.getBoundingClientRect(); return [Math.round(q.width), q.left >= sb.left - .5 && q.right <= sb.right + .5]; }); out.names = [a, b, i].map(g => g.getAttribute('aria-label'));
    key(b, 'ArrowLeft', 9); out.end = see(); return out; });
  check('B13 the ends of the frame can be moved (keys or dragging): the part gets longer or shorter, 1 to 15 seconds, inside the clip; the time says how long',
    st.longer.w === 6 && st.longer.t === '6 秒0:01 – 0:07' && Math.abs(st.longer.max - 5.94) < .1 && st.longer.v === .5 && st.fine.w === 5.9 && /^5\.9 秒/.test(st.fine.t)
    && Math.abs(st.drag.v - 1.5) < .06 && Math.abs(st.drag.w - 4.9) < .06 && st.min.w === 1 && /^1 秒0:0/.test(st.min.t) && Math.abs(st.max.w - 10.45) < .15 && st.left.v === 0 && st.left.w === 12 && st.cap.w === 12
    && st.hit.every(h => h[0] >= 44 && h[1]) && new Set(st.names).size === 3 && st.end.w === 3, st);
  /* 找到的記在這台裝置：關掉再開、重新整理都不用再看一次 */
  st = await ev(async (pick, scanned) => {
    const again = async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); scanMemo.clear(); await (0, eval)('(' + pick + ')')(); await (0, eval)('(' + scanned + ')')(); return __poseStub.n; };
    const n1 = await again(), n2 = await again(), rows = [...document.querySelectorAll('.modal .rl-row')].map(r => ({ v: +r.querySelector('.rl-range').value, note: [...r.querySelectorAll('.rl-wait')].filter(x => !x.hidden).map(x => x.textContent).join() }));
    const kept = Object.values(JSON.parse(localStorage.getItem('hg-cut'))).map(x => x.how).sort().join(); localStorage.setItem('hg-cut', JSON.stringify(Object.fromEntries(Object.entries(JSON.parse(localStorage.getItem('hg-cut'))).map(([k, v]) => [k, { ...v, v: 0 }]))));
    const n3 = await again(); return { n1, n2, n3, rows, kept }; }, String(pick), String(scanned));
  check('B14 what was found is kept on this device: opening again does not look at the clips again (an older way of finding is looked at again)',
    st.n2 === st.n1 && st.n3 > st.n2 && Math.abs(st.rows[0].v - 3.85) < .5 && /沒找到完整動作/.test(st.rows[2].note) && st.kept === 'none,rep,span', st);
  /* 配樂：內建的、自己的檔案；做出來的影片裡真的有聲音，開頭和最後是淡的；讀不到的寫出來、不做 */
  const sound = `async () => { const v = __t.modal().querySelector('.rl-done video'), b = await new AudioContext().decodeAudioData(await (await fetch(v.src)).arrayBuffer()), d = b.getChannelData(0), sr = b.sampleRate;
    const rms = (a, z) => { let q = 0, n = 0; for (let i = Math.max(0, Math.floor(a * sr)); i < Math.min(d.length, Math.floor(z * sr)); i++) { q += d[i] * d[i]; n++; } return Math.sqrt(q / (n || 1)); };
    return { dur: b.duration, head: rms(0, .08), mid: rms(b.duration / 2 - .7, b.duration / 2 + .7), end: rms(b.duration - .08, b.duration) }; }`;
  const tilesOf = `() => [...document.querySelectorAll('.modal .rl-music .sd-opt')]`, make = `async () => { __t.find('做成影片', __t.modal()).click(); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 90000, 200); }`;
  st = await ev(async (tilesOf, make, sound) => { const tiles = (0, eval)(tilesOf), out = { n: tiles().length, on0: tiles().findIndex(b => b.getAttribute('aria-pressed') === 'true') };
    tiles().find(b => b.dataset.k === 'beat').click(); await __t.until(() => (tiles().find(b => b.dataset.k === 'beat') || {}).ariaPressed === 'true'); await __t.sleep(300);
    Object.assign(out, { name: document.querySelector('.rl-music .rl-head span').textContent, ls: localStorage.getItem('hg-reel-music'), trying: MUS.key });
    [...document.querySelectorAll('.modal .rl-row .rl-head input')].slice(1).forEach(c => c.click());   // 只留第一段，做快一點
    await (0, eval)(make)(); out.after = MUS.key; out.snd = await (0, eval)(sound)(); return out; }, tilesOf, make, sound);
  check('B15 music: none by default, five built-in ones and "your own"; choosing one plays it and is remembered; the video has that music in it, faded in and out',
    st.n === 7 && st.on0 === 0 && st.name === '節奏' && st.ls === 'beat' && st.trying === 'beat' && !st.after && st.snd.dur > 4 && st.snd.mid > .05 && st.snd.head < st.snd.mid / 3 && st.snd.end < st.snd.mid / 3, st);
  const redo = `async () => { __t.find('重做', __t.modal()).click(); await __t.until(() => document.querySelectorAll('.modal .rl-row .rl-strip.full').length >= 3, 20000); await __t.frames(2); }`;
  st = await ev(async (tilesOf, make, sound, redo) => { const tiles = (0, eval)(tilesOf); await (0, eval)(redo)(); const out = { kept: (tiles().find(b => b.ariaPressed === 'true') || {}).dataset.k };
    const sr = 8000, n = sr * 1, wav = new DataView(new ArrayBuffer(44 + n * 2)), w = (o, t) => [...t].forEach((c, i) => wav.setUint8(o + i, c.charCodeAt(0)));   // 一秒 440 Hz 的聲音
    w(0, 'RIFF'); wav.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); wav.setUint32(16, 16, true); wav.setUint16(20, 1, true); wav.setUint16(22, 1, true); wav.setUint32(24, sr, true); wav.setUint32(28, sr * 2, true); wav.setUint16(32, 2, true); wav.setUint16(34, 16, true); w(36, 'data'); wav.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) wav.setInt16(44 + i * 2, Math.round(Math.sin(i / sr * 2 * Math.PI * 440) * 12000), true);
    const give = f => { const i = document.querySelector('.modal .rl-music input[type=file]'), dt = new DataTransfer(); dt.items.add(f); i.files = dt.files; i.dispatchEvent(new Event('change')); };
    give(new File([wav.buffer], '我的歌.wav', { type: 'audio/wav' })); await __t.until(() => tiles().some(b => b.ariaPressed === 'true' && /^own:/.test(b.dataset.k)), 8000); await __t.sleep(300);
    Object.assign(out, { n: tiles().length, name: document.querySelector('.rl-music .rl-head span').textContent, note: !document.querySelector('.rl-music .rl-wait').hidden });
    await (0, eval)(make)(); out.snd = await (0, eval)(sound)(); await (0, eval)(redo)();
    give(new File([new Uint8Array(3000).fill(7)], '壞掉.mp3', { type: 'audio/mpeg' })); await __t.until(() => !document.querySelector('.rl-music .rl-wait').hidden, 8000);
    out.bad = document.querySelector('.rl-music .rl-wait').textContent; __toasts.length = 0; __t.find('做成影片', __t.modal()).click(); await __t.until(() => __toasts.length, 8000); await __t.sleep(300);
    out.toast = __toasts.join(); out.still = !!document.querySelector('.modal .rl-music') && !document.querySelector('.rl-making');
    tiles()[0].click(); await __t.until(() => tiles()[0].ariaPressed === 'true'); await __t.sleep(200); out.off = [document.querySelector('.rl-music .rl-wait').hidden, localStorage.getItem('hg-reel-music'), MUS.key]; return out; }, tilesOf, make, sound, redo);
  check('B16 your own file as the music: it is added, chosen and is in the video (a short one repeats); "redo" keeps the choice',
    st.kept === 'beat' && st.n === 8 && st.name === '我的歌' && !st.note && st.snd.dur > 4 && st.snd.mid > .05, st);
  check('B17 a music file that cannot be read: the row says so with "try again", the video is not made without it; "none" clears it',
    /配樂讀不到（這個音樂檔讀不出來）/.test(st.bad) && /再試一次/.test(st.bad) && /配樂讀不到，請換一首/.test(st.toast) && st.still && st.off[0] && st.off[1] === '' && !st.off[2], st);
  st = await ev(async tilesOf => { const tiles = (0, eval)(tilesOf), ac = musCtx(), real = ac.resume; await ac.suspend(); ac.resume = () => Promise.resolve();   // 這台裝置不讓網頁出聲音
    tiles().find(b => b.dataset.k === 'rain').click(); await __t.until(() => (tiles().find(b => b.dataset.k === 'rain') || {}).ariaPressed === 'true'); __t.find('做成影片', __t.modal()).click();
    await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-note'), 15000); const note = __t.modal().querySelector('.rl-note').textContent; ac.resume = real; await ac.resume();
    __t.find('再試一次', __t.modal()).click(); await __t.until(() => document.querySelectorAll('.modal .rl-row .rl-strip.full').length >= 3, 20000); const kept = (tiles().find(b => b.ariaPressed === 'true') || {}).dataset.k; tiles()[0].click(); await __t.sleep(300); return { note, kept }; }, tilesOf);
  check('B18 the device will not let the page make sound: no silent video, the reason is on the screen, "try again" goes back with the music still chosen', /影片沒有做成功/.test(st.note) && /不讓網頁出聲音/.test(st.note) && st.kept === 'rain', st);
  const errs = p.errs.filter(e => !/不讓網頁出聲音/.test(e));   // B18 故意的那一個
  check('B12 no errors in the page', errs.length === 0, errs);
  await p.close(); await fr.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

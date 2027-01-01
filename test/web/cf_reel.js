// 當日影片（D51）：紀錄頁那一天、練完的畫面有「做成當日影片」（那一天有錄影才有）；挑片段的視窗每個有影片的動作一列，預設最重的那一組、影片中間 4 秒；
// 拖綠框改開始的秒數、取消勾選就不放；做成影片之後有一支放得出來的影片，長度是片頭＋每段 4 秒＋片尾，每一段一張小圖，可以存到這台裝置。
// 開本機的網頁（假課表、不登入）；影片是網頁裡用畫布錄的假影片，瀏覽器是靜音的。
const path = require('path');
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { SITE_DIR } = prepare(); const OUT = outDir('cf_reel');
const PORT = +(process.env.CF_PORT || 9731);
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };

(async () => {
  const be = await backend(PORT); const fr = await front(SITE_DIR, be.url);
  const p = await open(fr.url + '/' + encodeURIComponent('運動筆記.html'), 'reel', { w: 1280, h: 900, plans: 1 });
  const { ev } = p;
  await ev(() => { window.__poseStub = { detect: () => null }; });   // 假影片裡沒有人：找不到完整動作，用中間 4 秒（找得到的在 cf_reelcut）
  // 昨天做完一次訓練：第一個有好幾組的動作，第 1、3 組錄了影片（第 3 組最重）；第二個動作有一段補錄的影片（不屬於哪一組）；其他動作沒有影片
  const D = await ev(async () => {
    const mk = async (w, h, sec, hue) => {
      const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'); let n = 0;
      const t = setInterval(() => { n++; g.fillStyle = `hsl(${hue},40%,30%)`; g.fillRect(0, 0, w, h); g.fillStyle = '#fff'; g.beginPath(); g.arc(w / 2, h / 2 + Math.sin(n / 6) * h / 4, Math.min(w, h) / 8, 0, 7); g.fill(); }, 33);
      const rec = new MediaRecorder(c.captureStream(30)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
      const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, sec * 1000)); rec.stop(); await done; clearInterval(t);
      return new Blob(parts, { type: (rec.mimeType || 'video/webm').split(';')[0] });
    };
    const [b1, b2, b3] = await Promise.all([mk(180, 320, 6.5, 160), mk(180, 320, 6.5, 30), mk(320, 180, 6.5, 260)]);
    const d = new Date(); d.setDate(d.getDate() - 1); const D = ymd(d);
    const plans = [...S.plans.values()].filter(x => x.sessions.length);
    const plan = plans.find(x => x.sessions[0].items.filter(i => i.sets >= 2).length >= 2) || plans[0];
    const log = await addPastLog(plan, plan.sessions[0], D);
    const multi = log.items.filter(i => i.sets.length >= 2);
    const A = multi[0], Bi = multi[1];
    A.sets = A.sets.slice(0, 3); while (A.sets.length < 3) A.sets.push({ ...A.sets[0] });
    A.sets.forEach((s, n) => { s.weightKg = [6, 8, 10][n]; s.reps = 8; s.durationSec = null; });
    const v1 = await addVideo(S.exercises.get(A.exerciseId), b1, { source: 'camera', logId: log.id });
    const v3 = await addVideo(S.exercises.get(A.exerciseId), b2, { source: 'camera', logId: log.id });
    A.videoIds = [v1.id, v3.id]; A.sets[0].videoId = v1.id; A.sets[2].videoId = v3.id;
    const vb = await addVideo(S.exercises.get(Bi.exerciseId), b3, { source: 'upload', logId: log.id });
    Bi.videoIds = [vb.id];
    await persist('logs', log);
    window.__log = log; window.__A = A.name; window.__B = Bi.name;
    return D;
  });
  const day = async date => ev(async date => {
    Object.assign(statsState, { who: null, tab: 'today', unit: 'ex', last: 'today', sub: date, day: date, pick: 0, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false, dsel: null, dopen: null });
    if (location.hash !== '#/stats') await __t.go('#/stats'); else refresh();
    await __t.until(() => document.querySelector('#main .rdone')); await __t.frames(2);
  }, date);

  await day(D);
  let st = await ev(() => ({ btn: !!__t.find('做成當日影片'), all: __log.items.filter(i => i.sets.length).length,
    items: reelItems(__log.date).map(x => ({ name: x.it.name, n: x.vids.map(y => y.n), pick: x.pick, photo: !!x.photo, on: x.on })) }));
  const vidRows = st.items.filter(x => !x.photo), picRows = st.items.filter(x => x.photo);
  check('V1 the records page shows "make a day video"; every exercise done is in it, the ones with clips are ticked (heaviest set, set 3, picked), the ones without start unticked with the demo photo',
    st.btn && st.items.length === st.all && vidRows.length === 2 && vidRows[0].pick === 1 && vidRows[0].n.join() === '0,2' && vidRows[1].n.join() === '' && vidRows.every(x => x.on) && picRows.length === st.all - 2 && picRows.every(x => !x.on), st);
  const other = await ev(async D => { const d = new Date(D + 'T12:00:00'); d.setDate(d.getDate() - 3); const D2 = ymd(d); return D2; }, D);
  await day(other);
  check('V2 a day without a finished workout has no button', await ev(() => !__t.find('做成當日影片')));

  // 挑片段
  await day(D);
  await ev(async () => { await __t.click('做成當日影片'); await __t.until(() => document.querySelectorAll('.modal .rl-strip.full').length >= 2, 15000); await __t.frames(2); });
  st = await ev(() => { const rows = [...__t.modal().querySelectorAll('.rl-row:not(.pic)')];
    return rows.map(r => ({ name: r.querySelector('h3').textContent, on: r.querySelector('.rl-sets .btn-primary') && r.querySelector('.rl-sets .btn-primary').textContent, sets: r.querySelectorAll('.rl-sets .btn').length,
      max: +r.querySelector('.rl-range').max, val: +r.querySelector('.rl-range').value, time: r.querySelector('.rl-time b').textContent, imgs: r.querySelectorAll('.rl-strip img').length })); });
  check('V3 the picker: one row per exercise with clips, set 3 selected with its weight, a strip of frames, the 4-second window in the middle of the clip',
    st.length === 2 && st[0].name === (await ev(() => __A)) && /第 3 組/.test(st[0].on) && /10 公斤 × 8 下/.test(st[0].on) && st[0].sets === 2 && st[0].imgs >= 10 && Math.abs(st[0].max - (6.5 - 4)) < .6 && Math.abs(st[0].val - st[0].max / 2) < .4 && st[1].sets === 1, st);
  await p.shot(path.join(OUT, 'edit-1280.png'));
  st = await ev(async () => { const r = __t.modal().querySelector('.rl-row:not(.pic)'), inp = r.querySelector('.rl-range'); inp.value = '0'; inp.dispatchEvent(new Event('input')); await __t.frames(1);
    const w = r.querySelector('.rl-win'); return { time: r.querySelector('.rl-time b').textContent, left: w.style.left }; });
  check('V4 dragging the window to the start changes the time to 0:00 – 0:04', st.time === '4 秒0:00 – 0:04' && st.left === '0%', st);
  st = await ev(async () => { const r = __t.modal().querySelectorAll('.rl-row:not(.pic)')[0]; r.querySelectorAll('.rl-sets .btn')[0].click(); await __t.until(() => r.querySelectorAll('.rl-strip img').length >= 10 && /第 1 組/.test(r.querySelector('.rl-sets .btn-primary').textContent), 10000); await __t.frames(1);
    return { on: r.querySelector('.rl-sets .btn-primary').textContent, val: +r.querySelector('.rl-range').value }; });
  check('V5 picking another set switches the clip (window back in the middle)', /第 1 組/.test(st.on) && st.val > 1, st);

  // 做成影片
  await ev(async () => { await __t.click('做成影片'); });
  st = await ev(async () => { await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-making canvas'), 8000); return { pct: !!__t.modal().querySelector('.rl-pct'), cancel: !!__t.find('取消', __t.modal()) }; });
  check('V6 while making: the live picture, a progress bar and "cancel"', st.pct && st.cancel, st);
  await p.shot(path.join(OUT, 'make-1280.png'));
  st = await ev(async () => {
    await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 40000, 200);
    const m = __t.modal(), v = m.querySelector('.rl-done video');
    await __t.until(() => v.readyState >= 1, 8000);
    if (!isFinite(v.duration)) { v.currentTime = 1e6; await __t.until(() => isFinite(v.duration), 8000); v.currentTime = 0; }
    const blob = await (await fetch(v.src)).blob();
    return { dur: v.duration, w: v.videoWidth, h: v.videoHeight, size: blob.size, type: blob.type, shots: m.querySelectorAll('.rl-story button').length, imgs: m.querySelectorAll('.rl-story img').length,
      btns: [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent) };
  });
  const want = 2.5 + 4 + 4 + 3;
  check('V7 the finished video plays: 720×1280, about title + 4 s per clip + ending long, one thumbnail per part', st.w === 720 && st.h === 1280 && Math.abs(st.dur - want) < 1.6 && st.size > 20000 && st.shots === 4 && st.imgs === 4, st);
  check('V8 "redo", "save to this device" (and "share" where the browser can share files)', st.btns[0] === '重做' && st.btns[1] === '存到這台裝置' && st.btns.length >= 2, st.btns);
  await p.shot(path.join(OUT, 'done-1280.png'));
  /* 電腦上沒有系統的分享選單：「分享」從按鈕長出一張小選單（視覺審美員設計的），選一個平台就存檔、開那個平台的網頁 */
  const sh = await ev(async () => {
    const m = __t.modal(), b = __t.find('分享', m), saved = [], click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) saved.push(this.download); else click.call(this); };
    const stop = e => { if (e.target.closest && e.target.closest('.sh-item')) e.preventDefault(); }; document.addEventListener('click', stop, true);   // 測試裡不要真的開新分頁
    const box = () => document.querySelector('#modal-root .sh-menu'), rc = el => el.getBoundingClientRect();
    b.click(); await __t.frames(3);
    const its = [...box().querySelectorAll('a.sh-item')], r = rc(box()), br = rc(b), spot = rc(document.querySelector('.sh-spot'));
    const o = { names: its.map(a => a.textContent).join(), links: its.every(a => /^https:\/\//.test(a.href) && a.target === '_blank' && /noopener/.test(a.rel)), icons: its.every(a => a.querySelector('.sh-dot svg path')),
      same: Math.abs(r.width - br.width) < 1 && Math.abs(r.right - br.right) < 1, above: r.bottom < br.top && r.top >= 8, lit: Math.abs(spot.left - br.left) < 1 && Math.abs(spot.top - br.top) < 1 && Math.abs(spot.width - br.width) < 1,
      rows: its.every(a => rc(a).height >= 44 && Math.abs(rc(a).width - rc(its[0]).width) < 1 && a.scrollWidth <= a.clientWidth + 1), fs: its.every(a => parseFloat(getComputedStyle(a).fontSize) >= parseFloat(getComputedStyle(document.documentElement).fontSize)),
      blue: box().querySelectorAll('.btn-primary').length, words: box().textContent.replace(/分享到|Instagram|Facebook|Threads|YouTube|TikTok|X/g, '') };
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); await __t.frames(2); o.esc = !box() && __t.modal() === m && document.activeElement === b;
    b.click(); await __t.frames(3); document.querySelector('.sh-back').click(); await __t.frames(2); o.out = !box() && __t.modal() === m;
    b.click(); await __t.frames(3); box().querySelector('.sh-x').click(); await __t.frames(2); o.x = !box();
    b.click(); await __t.frames(3); [...box().querySelectorAll('a.sh-item')][3].click(); await __t.until(() => [...document.querySelectorAll('#toast-root .toast')].some(t => /YouTube/.test(t.textContent)), 4000);
    o.saved = saved.slice(); o.gone = !box() && __t.modal() === m; o.toast = [...document.querySelectorAll('#toast-root .toast')].map(t => t.textContent).join('|');
    HTMLAnchorElement.prototype.click = click; document.removeEventListener('click', stop, true); return o;
  });
  check('V8b no share sheet on this computer: "share" opens a small menu that grows out of the button (same width, above it, the button stays lit), six platforms with icons, no other words, no second blue button',
    sh.names === 'Instagram,Facebook,Threads,YouTube,TikTok,X' && sh.links && sh.icons && sh.same && sh.above && sh.lit && sh.rows && sh.fs && sh.blue === 0 && sh.words === '', sh);
  check('V8c Esc, a click outside and the x close it (the finished video stays open); picking a platform saves the file and says so', sh.esc && sh.out && sh.x && sh.gone && sh.saved.length === 1 && /^HomeGym-/.test(sh.saved[0]) && /YouTube/.test(sh.toast), sh);
  await p.size(390, 844);
  const shp = await ev(async () => {
    const b = __t.find('分享', __t.modal()); b.click(); await __t.frames(3);
    const box = document.querySelector('#modal-root .sh-menu'), rc = el => el.getBoundingClientRect(), its = [...box.querySelectorAll('a.sh-item')], r = rc(box);
    const o = { low: box.classList.contains('low'), in: r.left >= 0 && r.right <= innerWidth + .5 && r.top >= 0 && Math.abs(r.bottom - innerHeight) < 1, cols: rc(its[0]).top === rc(its[2]).top && rc(its[3]).top > rc(its[0]).top && rc(its[3]).left === rc(its[0]).left,
      eq: its.every(a => Math.abs(rc(a).width - rc(its[0]).width) < 1 && rc(a).height >= 44 && a.scrollWidth <= a.clientWidth + 1) };
    document.querySelector('.sh-back').click(); await __t.frames(2); o.closed = !document.querySelector('.sh-menu'); return o;
  });
  await p.size(1280, 900);
  check('V8d on a narrow screen the menu is a sheet at the bottom: three equal tiles in a row, nothing off screen', shp.low && shp.in && shp.cols && shp.eq && shp.closed, shp);
  st = await ev(async () => { await __t.click('重做'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-row:not(.pic)').length === 2, 5000);
    const r = __t.modal().querySelector('.rl-row:not(.pic)'); return /第 1 組/.test(r.querySelector('.rl-sets .btn-primary').textContent); });
  check('V9 "redo" goes back to the picker with the same choices', st);
  // 取消勾選：兩個都不放就做不了
  st = await ev(async () => { for (const c of __t.modal().querySelectorAll('.rl-row .rl-head input')) { c.checked = false; c.dispatchEvent(new Event('change')); }
    await __t.click('做成影片'); return { still: !!__t.modal().querySelector('.rl-row'), toast: __t.lastToast(), off: __t.modal().querySelectorAll('.rl-row.off').length, rows: __t.modal().querySelectorAll('.rl-row').length }; });
  check('V10 unticking every exercise: nothing is made, it says to include at least one clip', st.still && st.off === st.rows && st.toast === '至少要放一段影片', st);
  await ev(() => { while (modalStack.length) modalStack[modalStack.length - 1].close(); });

  // 練完的畫面也有
  st = await ev(async () => { await __t.go('#/train/' + __log.id); await __t.until(() => __t.find('做成當日影片'), 5000); return { btn: !!__t.find('做成當日影片'), h1: document.querySelector('#main h1').textContent }; });
  check('V11 the "workout done" screen also has "make a day video"', st.btn, st);
  await p.shot(path.join(OUT, 'finish-1280.png'));
  // 沒有錄影的一天：按鈕照樣有，每個動作用示意照片，做得出來
  await ev(() => { while (modalStack.length) modalStack[modalStack.length - 1].close(); });
  const D3 = await ev(async D => { const d = new Date(D + 'T12:00:00'); d.setDate(d.getDate() - 1); const D3 = ymd(d);
    const plan = [...S.plans.values()].find(x => x.sessions.length); const log = await addPastLog(plan, plan.sessions[0], D3);
    log.items = log.items.filter(i => i.sets.length).slice(0, 2); await persist('logs', log); return D3; }, D);
  await day(D3);
  st = await ev(async () => { const btn = !!__t.find('做成當日影片'); await __t.click('做成當日影片'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-row').length, 5000); await __t.frames(2);
    const m = __t.modal(), rows = [...m.querySelectorAll('.rl-row')];
    return { btn, rows: rows.length, pic: rows.filter(r => r.classList.contains('pic') && !r.classList.contains('off')).length, imgs: m.querySelectorAll('.rl-row .rl-frame img').length, strip: rows.filter(r => getComputedStyle(r.querySelector('.rl-strip')).display !== 'none').length }; });
  check('V13 a day with no clips still has the button; each exercise is a ticked demo-photo row with no clip strip', st.btn && st.rows === 2 && st.pic === 2 && st.imgs >= 2 && st.strip === 0, st);
  await p.shot(path.join(OUT, 'pic-edit-1280.png'));
  st = await ev(async () => { await __t.click('做成影片', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 40000, 200);
    const v = __t.modal().querySelector('.rl-done video'); await __t.until(() => v.readyState >= 1, 8000);
    if (!isFinite(v.duration)) { v.currentTime = 1e6; await __t.until(() => isFinite(v.duration), 8000); v.currentTime = 0; }
    return { dur: v.duration, w: v.videoWidth, shots: __t.modal().querySelectorAll('.rl-story button').length }; });
  check('V14 the photo-only video is made: opening + 2.5 s per exercise + ending', st.w === 720 && Math.abs(st.dur - (2.5 + 2.5 * 2 + 3)) < 1.6 && st.shots === 4, st);
  await p.shot(path.join(OUT, 'pic-done-1280.png'));
  await ev(() => { while (modalStack.length) modalStack[modalStack.length - 1].close(); });
  /* 做好的留在紀錄那一天（12-25）：重看、存到裝置、分享、刪除；「重做」換掉剛剛那一支，從那一天再做的是另外一支 */
  await ev(async () => { for (const v of [...S.videos.values()].filter(isReel)) await deleteVideo(v.id); reelPaint(); });
  await day(D);
  const make = async () => { await ev(async () => { await __t.click('做成當日影片'); await __t.until(() => document.querySelectorAll('.modal .rl-strip.full').length >= 2, 15000); await __t.click('做成影片');
    await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 40000, 200); }); };
  await make();
  st = await ev(async D => { const vs = reelsOf(D), v = vs[0], b = await videoBlob(v.id); return { n: vs.length, ex: v.exerciseId, date: v.date, thumb: !!v.thumb, dur: v.durationSec, blob: b && b.size, size: v.size, prim: [...S.exercises.values()].some(e => e.primaryVideoId === v.id) }; }, D);
  check('V13 a finished day video is kept by itself: a video of that day that belongs to no exercise, with a thumbnail, length and its file', st.n === 1 && st.ex === null && st.date === D && st.thumb && st.dur >= 10 && st.blob === st.size && !st.prim, st);
  st = await ev(async D => { const was = reelsOf(D)[0].id; await __t.click('重做'); await __t.until(() => document.querySelectorAll('.modal .rl-strip.full').length >= 2, 15000); const mid = reelsOf(D).map(v => v.id); await __t.click('做成影片');
    await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 40000, 200); return { was, mid, now: reelsOf(D).map(v => v.id), old: !!(await DB.get('blobs', was)) }; }, D);
  check('V14 "redo" replaces the one just made, and only once the new one is done', st.mid.join() === st.was && st.now.length === 1 && st.now[0] !== st.was && !st.old, st);
  await ev(() => { while (modalStack.length) modalStack[modalStack.length - 1].close(); });
  await ev(async () => { await loadAll(); });
  await day(other);
  const none = await ev(() => document.querySelectorAll('#main .rl-card').length);
  await day(D);
  st = await ev(() => [...document.querySelectorAll('#main .rl-card')].map(c => ({ t: c.textContent, img: !!c.querySelector('img') })));
  check('V15 after reading the data again, that day (and no other) has the card "當日影片"', none === 0 && st.length === 1 && /當日影片/.test(st[0].t) && st[0].img, { none, st });
  await p.shot(path.join(OUT, 'kept-day-1280.png'));
  st = await ev(async () => {
    window.__shared = []; window.__saved = [];
    navigator.canShare = d => !!(d && d.files && d.files.length); navigator.share = async d => { __shared.push(d.files[0]); };
    const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) __saved.push(this.download); else click.call(this); };
    document.querySelector('#main .rl-card').click(); await __t.until(() => __t.modal() && __t.modal().querySelector('video') && __t.find('分享', __t.modal()) && !__t.find('分享', __t.modal()).disabled, 8000);
    const m = __t.modal(), v = m.querySelector('video'); await __t.until(() => v.readyState >= 1, 8000);
    const btns = [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent);
    __t.find('存到這台裝置', m).click(); __t.find('分享', m).click(); await __t.frames(2);
    HTMLAnchorElement.prototype.click = click;
    return { btns, w: v.videoWidth, h: v.videoHeight, saved: __saved, shared: __shared.map(f => [f.name, f.type, f.size]) };
  });
  check('V16 the card plays it again; "delete", "save to this device" and "share" (the file is named after the day)', st.btns.join() === '刪除,存到這台裝置,分享' && st.w === 720 && st.h === 1280 && st.saved.length === 1 && st.saved[0].startsWith('HomeGym-' + D + '.') && st.shared.length === 1 && st.shared[0][0] === st.saved[0] && st.shared[0][2] > 20000, st);
  await p.shot(path.join(OUT, 'kept-play-1280.png'));
  st = await ev(async D => { __t.find('刪除', __t.modal()).click(); await __t.until(() => modalStack.length === 2, 3000); const id = reelsOf(D)[0].id; __t.find('刪除', __t.modal()).click(); await __t.until(() => !modalStack.length && !reelsOf(D).length, 5000); await __t.frames(1);
    return { cards: document.querySelectorAll('#main .rl-card').length, blob: !!(await DB.get('blobs', id)), clips: __log.items.flatMap(i => i.videoIds).filter(x => S.videos.has(x)).length }; }, D);
  check('V17 "delete" asks first, then the card and the file are gone; the clips stay', st.cards === 0 && !st.blob && st.clips === 3, st);
  st = await ev(async D => { const mk = () => addVideo(null, new Blob(['x'], { type: 'video/mp4' }), { source: 'reel', kind: 'reel', date: D, probe: { thumb: null, duration: 12 } }); await mk(); await mk();
    await __t.go('#/train/' + __log.id); await __t.until(() => document.querySelector('.rl-go'), 5000); return document.querySelectorAll('#main .rl-card').length; }, D);
  check('V18 the finish page shows them too, one card each', st === 2, st);
  check('V12 no errors in the page', p.errs.length === 0, p.errs);
  await p.close(); await fr.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

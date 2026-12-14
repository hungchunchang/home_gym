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
  let st = await ev(() => ({ btn: !!__t.find('做成當日影片'), items: reelItems(__log.date).map(x => ({ name: x.it.name, n: x.vids.map(y => y.n), pick: x.pick })) }));
  check('V1 the records page shows "make a day video" on a day with clips; only the exercises with clips are in it, the heaviest set (set 3) is picked',
    st.btn && st.items.length === 2 && st.items[0].pick === 1 && st.items[0].n.join() === '0,2' && st.items[1].n.join() === '', st);
  const other = await ev(async D => { const d = new Date(D + 'T12:00:00'); d.setDate(d.getDate() - 3); const D2 = ymd(d); return D2; }, D);
  await day(other);
  check('V2 a day without clips has no button', await ev(() => !__t.find('做成當日影片')));

  // 挑片段
  await day(D);
  await ev(async () => { await __t.click('做成當日影片'); await __t.until(() => document.querySelectorAll('.modal .rl-strip img').length >= 20, 15000); await __t.frames(2); });
  st = await ev(() => { const rows = [...__t.modal().querySelectorAll('.rl-row')];
    return rows.map(r => ({ name: r.querySelector('h3').textContent, on: r.querySelector('.rl-sets .btn-primary') && r.querySelector('.rl-sets .btn-primary').textContent, sets: r.querySelectorAll('.rl-sets .btn').length,
      max: +r.querySelector('.rl-range').max, val: +r.querySelector('.rl-range').value, time: r.querySelector('.rl-time b').textContent, imgs: r.querySelectorAll('.rl-strip img').length })); });
  check('V3 the picker: one row per exercise with clips, set 3 selected with its weight, a 10-frame strip, the 4-second window in the middle of the clip',
    st.length === 2 && st[0].name === (await ev(() => __A)) && /第 3 組/.test(st[0].on) && /10 公斤 × 8 下/.test(st[0].on) && st[0].sets === 2 && st[0].imgs === 10 && Math.abs(st[0].max - (6.5 - 4)) < .6 && Math.abs(st[0].val - st[0].max / 2) < .4 && st[1].sets === 1, st);
  await p.shot(path.join(OUT, 'edit-1280.png'));
  st = await ev(async () => { const r = __t.modal().querySelector('.rl-row'), inp = r.querySelector('.rl-range'); inp.value = '0'; inp.dispatchEvent(new Event('input')); await __t.frames(1);
    const w = r.querySelector('.rl-win'); return { time: r.querySelector('.rl-time b').textContent, left: w.style.left }; });
  check('V4 dragging the window to the start changes the time to 0:00 – 0:04', st.time === '0:00 – 0:04' && st.left === '0%', st);
  st = await ev(async () => { const r = __t.modal().querySelectorAll('.rl-row')[0]; r.querySelectorAll('.rl-sets .btn')[0].click(); await __t.until(() => r.querySelectorAll('.rl-strip img').length >= 10 && /第 1 組/.test(r.querySelector('.rl-sets .btn-primary').textContent), 10000); await __t.frames(1);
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
  st = await ev(async () => { await __t.click('重做'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-row').length === 2, 5000);
    const r = __t.modal().querySelector('.rl-row'); return /第 1 組/.test(r.querySelector('.rl-sets .btn-primary').textContent); });
  check('V9 "redo" goes back to the picker with the same choices', st);
  // 取消勾選：兩個都不放就做不了
  st = await ev(async () => { for (const c of __t.modal().querySelectorAll('.rl-head input')) { c.checked = false; c.dispatchEvent(new Event('change')); }
    await __t.click('做成影片'); return { still: !!__t.modal().querySelector('.rl-row'), toast: __t.lastToast(), off: __t.modal().querySelectorAll('.rl-row.off').length }; });
  check('V10 unticking every exercise: nothing is made, it says to include at least one clip', st.still && st.off === 2 && st.toast === '至少要放一段影片', st);
  await ev(() => { while (modalStack.length) modalStack[modalStack.length - 1].close(); });

  // 練完的畫面也有
  st = await ev(async () => { await __t.go('#/train/' + __log.id); await __t.until(() => __t.find('做成當日影片'), 5000); return { btn: !!__t.find('做成當日影片'), h1: document.querySelector('#main h1').textContent }; });
  check('V11 the "workout done" screen also has "make a day video"', st.btn, st);
  await p.shot(path.join(OUT, 'finish-1280.png'));
  check('V12 no errors in the page', p.errs.length === 0, p.errs);
  await p.close(); await fr.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

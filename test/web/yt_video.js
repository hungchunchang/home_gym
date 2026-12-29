// YouTube 影片：動作的示範影片（可以只播一段，一直重播）、課表裡的「跟著影片做」。
// 連結影片的對話框（網址不對、只播一段的時間）、動作頁的「示範影片」、編輯課表加「跟著影片做」、課表和首頁那一列、
// 訓練時的「跟著影片做」（按了才載入、做完了記成一筆其他運動、回頭再按不會多一筆）、有示範影片又有自己錄的影片時左右兩個框、
// 有開「自動播放示範」也不會自己載入 YouTube、休息時和示範比、紀錄頁的示範和來源、不能在這裡播的時候（框的大小不變，換回示意照片或只留「到 YouTube 看」）。
// 不會連到真的 YouTube：網頁裡的 YouTube 播放器程式換成假的（記下建了哪些播放器，可以假裝「不能在這裡播」或「播完了」），
// iframe 要開的網址記下來、實際換成空白頁；Chrome 也把 YouTube 和 Google 的網域都當成找不到（萬一漏掉了也連不出去）。
// 用本機 http 伺服器開 SITE_DIR（才有 origin）；相機是 Chrome 假的那一組；瀏覽器是靜音的無頭 Chrome。
//   node test/web/yt_video.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js'); const { serve } = require('./lib/serve.js');
const { SITE_DIR } = prepare(); const OUT = outDir('yt_video');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const same = (a, b) => !!(a && b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1));   // 位置、大小：容許 1 像素（不同機器的字型會差半個像素）
const NO_YT = '--host-resolver-rules=' + ['youtube.com', '*.youtube.com', 'youtube-nocookie.com', '*.youtube-nocookie.com', 'youtu.be', '*.ytimg.com', '*.googlevideo.com', '*.google.com', '*.doubleclick.net']
  .map(d => `MAP ${d} ~NOTFOUND`).join(', ');
/* 每次載入網頁前：假的 YouTube 播放器程式；iframe／script／img 要連到 YouTube 的網址記下來，實際不連 */
const PRE = `(() => {
  const Y = window.__yt = { frames: [], other: [], players: [] };
  const sa = Element.prototype.setAttribute, isYt = v => /youtube|youtu\\.be|ytimg|googlevideo/i.test(String(v));
  Element.prototype.setAttribute = function (k, v) {
    if (String(k).toLowerCase() === 'src' && isYt(v)) {
      if (this.tagName === 'IFRAME') { Y.frames.push(String(v)); sa.call(this, 'data-yt-src', String(v)); return sa.call(this, 'src', 'about:blank'); }
      Y.other.push(this.tagName + ' ' + v); return sa.call(this, 'src', 'data:,');
    }
    return sa.call(this, k, v);
  };
  for (const C of [HTMLIFrameElement, HTMLScriptElement, HTMLImageElement]) {
    const d = Object.getOwnPropertyDescriptor(C.prototype, 'src');
    Object.defineProperty(C.prototype, 'src', { configurable: true, get() { return d.get.call(this); }, set(v) { this.setAttribute('src', v); } });
  }
  window.YT = { Player: function (el, opts) {
    const p = { el, opts, gone: false, seeks: [], plays: 0, destroy() { p.gone = true; }, seekTo(s) { p.seeks.push(s); }, playVideo() { p.plays++; } };
    Y.players.push(p); return p;
  } };
  Y.last = () => Y.players[Y.players.length - 1];
  Y.fail = (code = 150) => { const p = Y.last(); p.opts.events.onError({ data: code, target: p }); };
  Y.end = () => { const p = Y.last(); p.opts.events.onStateChange({ data: 0, target: p }); };
})();`;
const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  window.__r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  window.__ytNet = () => performance.getEntriesByType('resource').map(e => e.name).filter(n => /youtube|youtu\.be|ytimg|googlevideo|google\.com/i.test(n));
  /* 一個 YouTube 框現在的樣子 */
  window.__yv = sel => {
    const y = typeof sel === 'string' ? q(sel) : sel; if (!y) return null;
    const f = y.querySelector('iframe'), p = y.querySelector('.yt-poster'), b = y.querySelector('.yt-bad'), a = b && b.querySelector('a');
    return { cls: y.className, poster: p ? p.getAttribute('aria-label') : null, cap: (y.querySelector('.yt-cap') || {}).textContent || null,
      frame: f ? { src: f.getAttribute('data-yt-src'), now: f.getAttribute('src'), ref: f.getAttribute('referrerpolicy'), allow: f.getAttribute('allow'), title: f.getAttribute('title') } : null,
      bad: b ? { role: b.getAttribute('role'), text: b.querySelector('b').textContent, shown: b.querySelector('b').innerText, go: a && a.href, target: a && a.target, rel: a && a.rel, big: !!(a && a.classList.contains('btn-lg')) } : null,
      fb: y.querySelectorAll('.yt-fb img').length, r: __r(y) };
  };
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__big = () => q('#main .tr-panel .big-btn') || q('#main .tr-rest .big-btn');
  window.__press = async sel => { const b = typeof sel === 'string' ? q(sel) : sel; if (!b) throw new Error('找不到 ' + sel); b.click(); await __t.frames(2); };
  window.__act = text => all('#main .rs-acts .btn').find(b => b.textContent.trim() === text);
  window.__set = (el, v) => { el.value = v; el.dispatchEvent(new Event('input', { bubbles: true })); };
  window.__follow = () => ({ kicker: (q('#main .tr-kicker') || {}).textContent, set: (q('#main .tr-set') || {}).textContent, of: (q('#main .tr-of') || {}).textContent,
    big: (__big() || { textContent: '' }).textContent.trim(), links: all('#main .tr-links .btn').map(b => b.textContent.trim()),
    under: q('#main .yt-under a') ? [q('#main .yt-under a').textContent, q('#main .yt-under a').href, q('#main .yt-under a').target] : null,
    v: __yv('#main .tr-media .yt'), frames: all('iframe').length, over: __t.overflow() });
  window.__two = () => {
    const t = q('#main .tr-two'); if (!t) return null; const panes = [...t.querySelectorAll('.tr-pane')];
    return { heads: panes.map(p => p.querySelector('.tr-pane-h').innerText.trim()), left: __yv(panes[0].querySelector('.yt')), right: !!panes[1].querySelector('video.vp-video'), rs: panes.map(p => __r(p)), over: __t.overflow() };
  };
  /* 用假的相機錄一小段，當成「以前的訓練」錄的 */
  window.__oldClip = async (exId, at) => {
    const st = await navigator.mediaDevices.getUserMedia({ video: true }); const rec = new MediaRecorder(st), ch = [];
    rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(r => { rec.onstop = r; });
    rec.start(); await __t.sleep(900); rec.stop(); await done; st.getTracks().forEach(t => t.stop());
    return addVideo(S.exercises.get(exId), new Blob(ch, { type: rec.mimeType.split(';')[0] }), { source: 'camera', logId: 'log_before', recordedAt: at });
  };
};
const PLAN = { schema: 'workout-plan/v1', title: '影片測試', notes: '',
  exercises: [
    { id: 'yv_sq', name: '影片測試提踵', catalogId: 'Bodyweight_Squat', bodyParts: ['腿'], cues: ['腳跟踩穩'], youtube: { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', title: '椅子坐站示範', from: 12, to: 47 } },
    { id: 'yv_pl', name: '影片測試平板', catalogId: 'Plank', bodyParts: ['核心'], cues: ['身體一直線'] }],
  sessions: [{ title: '影片', items: [{ exerciseId: 'yv_sq', sets: 2, reps: 5, restSec: 30 }, { exerciseId: 'yv_pl', sets: 1, durationSec: 3, restSec: 0 }] }] };
const frameOf = src => { try { const u = new URL(src); return { host: u.host, path: u.pathname, q: Object.fromEntries(u.searchParams) }; } catch (e) { return null; } };

(async () => {
  const srv = await serve(SITE_DIR);
  const URL0 = srv.url + '/' + encodeURIComponent('運動筆記.html');
  const p = await open(URL0, 'yt_video', { media: true, pre: PRE, flags: [NO_YT] });
  const { ev } = p;
  const shot = async name => { await ev(() => { document.querySelectorAll('#toast-root .toast').forEach(x => x.remove()); return __t.frames(2); }); await p.shot(path.join(OUT, name + '.png')); };   // 截圖不要被剛剛的提示蓋住
  const at = async (w, h, name, sel) => { await p.size(w, h); await ev(s => { if (s && document.querySelector(s)) document.querySelector(s).scrollIntoView({ block: 'center' }); return __t.frames(3); }, sel || null); if (name) await shot(name); return ev(() => __t.overflow()); };   // sel：截圖前把它捲到畫面中間
  await ev(HELP);
  const ORIGIN = await ev(() => location.origin);
  const ids = await ev(async P => {
    P.weekOf = ymd(mondayOf(new Date()));
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
    const plan = await commitPlanImport(v); S.settings.recCountdown = 0; S.settings.camRec = false; saveSettings();   // 這裡不錄每一組（預設是錄的，那個在 train_rec 測），要錄的那一組自己按「錄這一組」
    await assignTraining(ymd(), plan, plan.sessions[0]);
    return { plan: plan.id, sq: v.idMap.get('yv_sq'), pl: v.idMap.get('yv_pl') };
  }, PLAN);
  let r = await ev(id => ({ yt: S.exercises.get(id).yt, auto: S.settings.autoplayDemo }), ids.sq);
  check('Y1 a plan file can give an exercise its demo video (address, title, a segment): it is kept on the exercise; "自動播放示範" is on (the default)', eq(r.yt, { id: 'AbCdEfGhIjK', title: '椅子坐站示範', from: 12, to: 47 }) && r.auto === true, r);

  // ---------- 1. 動作頁：連結 YouTube 影片（「示範」分頁的「改示範」） ----------
  r = await ev(async id => { await __t.go('#/exercise/' + id); const pane = document.querySelector('#main #exp-demo');
    return { photo: !!pane.querySelector('.exf-photo img'), strip: pane.querySelectorAll('.exd-tb').length, yt: !!pane.querySelector('.yt'), btns: [...pane.querySelectorAll('.ex-under > button')].map(b => b.textContent.trim()) }; }, ids.pl);
  check('Y2 an exercise with no demo video: its 示範 shows the photos, with 改示範 under them', r.photo && r.strip === 2 && !r.yt && eq(r.btns, ['改示範']), r);
  r = await ev(async () => {
    await __t.click('改示範'); const m = __t.modal(), url = m.querySelector('input[aria-label="YouTube 網址"]'), ok = m.querySelector('.modal-foot .btn-primary');
    const st = () => ({ err: !m.querySelector('.yt-err').hidden, bad: url.classList.contains('bad'), ok: !ok.disabled, okText: ok.textContent, yt: m.querySelector('.dm-opt').getAttribute('aria-pressed'), len: m.querySelector('.yt-len').textContent, from: m.querySelector('input[aria-label="從哪裡開始"]').value });
    const s0 = st(); __set(url, 'https://example.com/watch?v=abc'); const s1 = st(); await __t.frames(2);
    return { title: m.querySelector('h2').textContent, labels: [...m.querySelectorAll('.field > label')].map(l => l.textContent), s0, s1, errText: m.querySelector('.yt-err').textContent, over: __t.overflow() };
  });
  check('Y3 改示範: "改示範｜<exercise>", YouTube not ticked yet (the button says 存好了), fields YouTube 網址 / 名稱 / 只播一段; typing an address ticks YouTube and the button becomes "連結", greyed out while the address is not a video ("這不是一支影片的網址")',
    r.title === '改示範｜影片測試平板' && eq(r.labels, ['YouTube 網址', '名稱', '只播一段']) && r.s0.yt === 'false' && r.s0.ok && r.s0.okText === '存好了' && !r.s0.err
      && r.s1.yt === 'true' && r.s1.okText === '連結' && r.s1.err && r.s1.bad && !r.s1.ok && r.errText === '這不是一支影片的網址' && r.over === 0, r);
  await shot('ex-bad-1728');
  r = await ev(async () => {
    const m = __t.modal(), url = m.querySelector('input[aria-label="YouTube 網址"]'), to = m.querySelector('input[aria-label="播到哪裡"]'), ok = m.querySelector('.modal-foot .btn-primary');
    const st = () => ({ err: !m.querySelector('.yt-err').hidden, ok: !ok.disabled, len: m.querySelector('.yt-len').textContent, lenErr: m.querySelector('.yt-len').classList.contains('err'), from: m.querySelector('input[aria-label="從哪裡開始"]').value });
    __set(url, 'https://youtu.be/PlankVid001?t=5'); const s2 = st(); __set(to, '0:35'); const s3 = st(); __set(to, '0:03'); const s4 = st(); __set(to, '半分鐘'); const s5 = st();
    __set(to, '0:35'); __set(m.querySelector('input[aria-label="名稱"]'), '平板示範'); await __t.frames(2); return { s2, s3, s4, s5, s6: st(), span: actSpan(30) };
  });
  check('Y4 a youtu.be address with t=5 fills "從" with 0:05; "到" 0:35 shows the length of the segment; a "到" before "從", or a time that is not a time, says so and greys "連結" out again',
    !r.s2.err && r.s2.ok && r.s2.from === '0:05' && r.s3.len === r.span && !r.s3.lenErr && r.s3.ok && r.s4.lenErr && r.s4.len === '「到」要比「從」晚' && !r.s4.ok && r.s5.lenErr && r.s5.len === '時間寫成 0:12 這樣' && !r.s5.ok && r.s6.ok, r);
  await shot('ex-modal-1728');
  r = await ev(async id => {
    await __t.click('連結', __t.modal()); await __t.until(() => !__t.modal() && document.querySelector('#main #exp-demo .yt'), 3000); await __t.frames(2);
    const pane = document.querySelector('#main #exp-demo');
    return { yt: S.exercises.get(id).yt, toast: __t.lastToast(), v: __yv(pane.querySelector('.yt')), tag: (pane.querySelector('.yt-tag') || {}).textContent, strip: [...pane.querySelectorAll('.exd-tb')].map(b => b.querySelector('img') ? 'photo' : 'yt'),
      frames: __yt.frames.length, players: __yt.players.length, net: __ytNet(), other: __yt.other };
  }, ids.pl);
  check('Y5 "連結" saves the video on the exercise (id, name, segment) and the frame shows a player that is not loaded yet: a play button "播放 YouTube 影片「平板示範」", the segment it repeats (0:05–0:35), "YouTube・平板示範", then the photos in the row under it; nothing has been asked of YouTube (no frame, no player, no request, no thumbnail)',
    eq(r.yt, { id: 'PlankVid001', title: '平板示範', from: 5, to: 35 }) && r.toast === '示範影片連好了' && r.v.cls === 'yt' && r.v.poster === '播放 YouTube 影片「平板示範」' && r.v.cap === 'YouTube・平板示範' && r.tag === '0:05–0:35'
      && eq(r.strip, ['yt', 'photo', 'photo']) && r.frames === 0 && r.players === 0 && r.net.length === 0 && r.other.length === 0, r);
  await shot('ex-linked-1728');
  r = await ev(async () => {
    const y = document.querySelector('#main #exp-demo .yt'), r0 = __r(y); y.querySelector('.yt-poster').click(); await __t.until(() => y.querySelector('iframe'), 2000); await __t.frames(2);
    const v = __yv(y), pl = __yt.last(); __yt.end(); return { v, r0, seeks: pl.seeks, plays: pl.plays, el: pl.el === y.querySelector('iframe'), net: __ytNet(), other: __yt.other };
  });
  let f = r.v.frame && frameOf(r.v.frame.src);
  check('Y6 pressing play builds the player only now: a youtube-nocookie.com embed of that video with the segment (start 5, end 35), autoplay, playsinline, the page\'s origin, and a referrer policy that sends the origin (no error 153); the frame keeps the size of the poster',
    f && f.host === 'www.youtube-nocookie.com' && f.path === '/embed/PlankVid001' && eq(f.q, { enablejsapi: '1', autoplay: '1', playsinline: '1', rel: '0', start: '5', end: '35', origin: ORIGIN })
      && r.v.frame.now === 'about:blank' && r.v.frame.ref === 'strict-origin-when-cross-origin' && /autoplay/.test(r.v.frame.allow) && /fullscreen/.test(r.v.frame.allow) && r.el && same(r.v.r, r.r0) && r.net.length === 0 && r.other.length === 0, { v: r.v, f, r0: r.r0 });
  check('Y7 when the segment ends it goes back to its start and plays again (loops)', eq(r.seeks, [5]) && r.plays === 1, r);
  r = await ev(async () => {
    await __t.click('改示範'); const m = __t.modal(), val = l => m.querySelector(`input[aria-label="${l}"]`).value;
    const o = { url: val('YouTube 網址'), name: val('名稱'), from: val('從哪裡開始'), to: val('播到哪裡'), tiles: [...m.querySelectorAll('.dm-opt')].map(b => b.getAttribute('aria-pressed')) }; await __t.click('取消', m); return o;
  });
  check('Y8 改示範 opens the same dialog filled in with what is saved, YouTube and the library photos both ticked', eq(r, { url: 'https://www.youtube.com/watch?v=PlankVid001', name: '平板示範', from: '0:05', to: '0:35', tiles: ['true', 'true', 'false'] }), r);
  r = await ev(async id => {
    await __t.click('改示範'); let m = __t.modal(); m.querySelector('.dm-opt').click(); await __t.frames(2); await __t.click('存好了', m); await __t.until(() => !__t.modal(), 2000);
    const a = { yt: S.exercises.get(id).yt || null, toast: __t.lastToast(), yt2: !!document.querySelector('#main #exp-demo .yt'), photo: !!document.querySelector('#main #exp-demo .exf-photo img') };
    await __t.click('改示範'); m = __t.modal(); __set(m.querySelector('input[aria-label="YouTube 網址"]'), 'https://www.youtube.com/shorts/PlankVid001'); await __t.frames(2); await __t.click('連結', m);
    await __t.until(() => document.querySelector('#main #exp-demo .yt'), 2000); return { a, b: S.exercises.get(id).yt };
  }, ids.pl);
  check('Y9 unticking YouTube and 存好了 takes the video off the exercise (the photos are the demo again); a /shorts/ address works too, with no name and no segment',
    r.a.yt === null && r.a.toast === '示範改好了' && !r.a.yt2 && r.a.photo && eq(r.b, { id: 'PlankVid001' }), r);

  // ---------- 2. 編輯課表：＋ 跟著影片做 ----------
  r = await ev(async id => {
    await __t.go('#/plan/' + id + '/edit'); await __t.click('＋ 跟著影片做'); const m = __t.modal(), ok = [...m.querySelectorAll('button')].find(b => b.textContent.trim() === '加進這次訓練');
    const min = m.querySelector('input[aria-label="多久（分鐘）"]'), as = m.querySelector('select[aria-label="做完算成"]');
    const s0 = { ok: !ok.disabled, min: min.value, as: as.value, opts: [...as.options].map(o => o.textContent) };
    __set(m.querySelector('input[aria-label="YouTube 網址"]'), 'https://www.youtube.com/watch?v=HiitVideo01&list=PL0123'); __set(m.querySelector('input[aria-label="名稱"]'), '20 分鐘燃脂 HIIT');
    __set(min, '0'); const s1 = !ok.disabled; __set(min, '61'); const s2 = !ok.disabled; __set(min, '20'); await __t.frames(2);
    return { title: m.querySelector('h2').textContent, labels: [...m.querySelectorAll('.field > label')].map(l => l.textContent), s0, s1, s2, s3: !ok.disabled, over: __t.overflow() };
  }, ids.plan);
  check('Y10 編輯課表 has "＋ 跟著影片做" next to "＋ 加入動作": a dialog 跟著影片做 with YouTube 網址 / 名稱 / 多久 (20 分鐘) / 做完算成 (HIIT, 瑜伽, 伸展, 其他); "加進這次訓練" waits for a video address and a length of 1–60 minutes',
    r.title === '跟著影片做' && eq(r.labels, ['YouTube 網址', '名稱', '多久', '做完算成']) && !r.s0.ok && r.s0.min === '20' && r.s0.as === 'hiit' && eq(r.s0.opts, ['HIIT', '瑜伽', '伸展', '其他']) && !r.s1 && !r.s2 && r.s3 && r.over === 0, r);
  await shot('follow-add-1728');
  r = await ev(async id => {
    await __t.click('加進這次訓練', __t.modal()); await __t.until(() => !__t.modal(), 2000); await __t.idle(200);
    const plan = S.plans.get(id), items = plan.sessions[0].items, last = items[items.length - 1], ex = S.exercises.get(last.exerciseId);
    const row = [...document.querySelectorAll('#main .item-row')].pop();
    return { n: items.length, last, ex: ex && { name: ex.name, yt: ex.yt, follow: ex.follow }, toast: __t.lastToast(), row: row.querySelector('strong').textContent, chip: (row.querySelector('.chip') || {}).textContent, rx: (row.querySelector('.rx') || {}).textContent,
      btns: [...row.querySelectorAll('button')].map(b => b.getAttribute('aria-label') || b.textContent.trim()) };
  }, ids.plan);
  check('Y11 it goes into the plan as one item (1 × 20 minutes) of a video exercise that remembers the video and "HIIT"; the editor shows "3. 跟著影片做：20 分鐘燃脂 HIIT", a HIIT chip, "20 分鐘・YouTube", and the usual move / 調整 / 拿掉',
    r.n === 3 && r.last.exerciseId === 'yt-hiitvideo01' && r.last.sets === 1 && r.last.durationSec === 1200 && r.last.reps === null && eq(r.ex, { name: '20 分鐘燃脂 HIIT', yt: { id: 'HiitVideo01', title: '20 分鐘燃脂 HIIT' }, follow: { as: 'hiit' } })
      && r.toast === '已把「20 分鐘燃脂 HIIT」加進課表' && r.row === '3. 跟著影片做：20 分鐘燃脂 HIIT' && r.chip === 'HIIT' && r.rx === '20 分鐘・YouTube'
      && eq(r.btns, ['把「20 分鐘燃脂 HIIT」往上移', '把「20 分鐘燃脂 HIIT」往下移', '調整', '從課表拿掉「20 分鐘燃脂 HIIT」']), r);
  await shot('follow-editor-1728');
  r = await ev(async id => {
    for (let k = 0; k < 2; k++) { document.querySelector('button[aria-label="把「20 分鐘燃脂 HIIT」往上移"]').click(); await __t.idle(200); }
    const order = S.plans.get(id).sessions[0].items.map(i => i.exerciseId);
    await __t.go('#/library'); const lib = document.querySelector('#main').textContent.includes('20 分鐘燃脂 HIIT');
    return { order, lib };
  }, ids.plan);
  check('Y12 it moves like any item (now first); the video exercise is not listed in the exercise library', r.order[0] === 'yt-hiitvideo01' && r.order.length === 3 && !r.lib, r);
  r = await ev(async id => {
    await __t.go('#/plan/' + id); const row = document.querySelector('#main .item-row'), a = row.querySelector('a.btn');
    const plan = { row: row.querySelector('strong').textContent, rx: row.querySelector('.rx').textContent, btns: [...row.querySelectorAll('button')].map(b => b.textContent.trim()), go: a && [a.textContent, a.href, a.target, a.rel] };
    await __t.go('#/'); const hx = document.querySelector('#main .hx-row');
    return { plan, home: { tag: hx.tagName, name: hx.querySelector('.hx-name b').textContent, label: hx.querySelector('.hx-name span').textContent, rx: hx.querySelector('.hx-rx').textContent, dots: hx.querySelectorAll('.hx-dot').length, dot: hx.querySelector('.hx-dots').getAttribute('aria-label'), vid: hx.querySelector('.hx-vid').textContent }, over: __t.overflow() };
  }, ids.plan);
  check('Y13 the plan page shows the same row with 調整 and a "到 YouTube 看" link (new tab, no referrer); the home list has "跟著影片做：20 分鐘燃脂 HIIT", HIIT, 20 分鐘, one dot (not done yet), YouTube',
    r.plan.row === '1. 跟著影片做：20 分鐘燃脂 HIIT' && r.plan.rx === '20 分鐘・YouTube' && eq(r.plan.btns, ['調整']) && eq(r.plan.go, ['到 YouTube 看', 'https://www.youtube.com/watch?v=HiitVideo01', '_blank', 'noopener noreferrer'])
      && eq(r.home, { tag: 'DIV', name: '跟著影片做：20 分鐘燃脂 HIIT', label: 'HIIT', rx: '20 分鐘', dots: 1, dot: '還沒做', vid: 'YouTube' }) && r.over === 0, r);
  await shot('follow-home-1728');

  // ---------- 3. 訓練：跟著影片做 ----------
  const OLD = await ev(async id => { const m = await __oldClip(id, '2026-12-02T02:00:00.000Z'); return m.id; }, ids.sq);
  const start = () => ev(async id => { const plan = S.plans.get(id); startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000); await __t.frames(2); }, ids.plan);
  await start();
  r = await ev(() => __follow());
  check('Y14 training: the video item comes up as "跟著影片做 / 20 分鐘 / 20 分鐘燃脂 HIIT" with one big "做完了" and "跳過這個"; on the left a player not loaded yet ("YouTube・20 分鐘") and a "到 YouTube 看" link under it; nothing asked of YouTube',
    r.kicker === '跟著影片做' && r.set === '20 分鐘' && r.of === '20 分鐘燃脂 HIIT' && r.big === '做完了' && eq(r.links, ['跳過這個']) && eq(r.under, ['到 YouTube 看', 'https://www.youtube.com/watch?v=HiitVideo01', '_blank'])
      && r.v.cls === 'yt' && r.v.poster === '播放 YouTube 影片「20 分鐘燃脂 HIIT」' && r.v.cap === 'YouTube・20 分鐘' && r.frames === 0 && r.over === 0, r);
  const overF = [await at(1728, 1000, 'follow-train-1728'), await at(1280, 900, 'follow-train-1280'), await at(390, 844, 'follow-train-390')];
  r = await ev(() => __follow());
  check('Y15 the video step fits at 1728, 1280 and 390 wide (nothing sideways); on a phone the player sits above the button', eq(overF, [0, 0, 0]) && r.over === 0, overF);
  await at(1728, 1000);
  r = await ev(async () => { const y = document.querySelector('#main .tr-media .yt'), r0 = __r(y); y.querySelector('.yt-poster').click(); await __t.until(() => y.querySelector('iframe'), 2000); await __t.frames(2); return { v: __yv(y), r0 }; });
  f = r.v.frame && frameOf(r.v.frame.src);
  check('Y16 pressing play loads that video in the same box (no start or end: the whole video)', f && f.host === 'www.youtube-nocookie.com' && f.path === '/embed/HiitVideo01' && eq(f.q, { enablejsapi: '1', autoplay: '1', playsinline: '1', rel: '0', origin: ORIGIN }) && same(r.v.r, r.r0), { v: r.v, f });
  await shot('follow-playing-1728');
  r = await ev(async () => {
    const n0 = S.activities.size, pl = __yt.last(); __big().click();
    await __t.until(() => document.querySelector('#main .tr-two'), 4000); await __t.frames(2);
    const l = __log(), it0 = l.items[0], a = S.activities.get(it0.actId);
    return { n0, n1: S.activities.size, a, it0: { done: it0.done, sets: it0.sets.length }, cursor: l.cursor, gone: pl.gone, frames: document.querySelectorAll('iframe').length, today: ymd() };
  });
  check('Y17 "做完了" records one activity — 有氧 (cardio) named HIIT, 20 minutes, today, source 跟著影片做 (youtube) with the video id — ties it to the item, closes the player and goes on to the next exercise',
    r.n1 === r.n0 + 1 && r.a && r.a.type === 'cardio' && r.a.title === 'HIIT' && r.a.durationSec === 1200 && r.a.date === r.today && r.a.source === 'youtube' && r.a.sourceId === 'HiitVideo01.' + r.a.id && r.a.note === '20 分鐘燃脂 HIIT'
      && r.it0.done === true && r.it0.sets === 0 && r.cursor === 1 && r.gone && r.frames === 0, r);
  const ACT = r.a && r.a.id;

  // ---------- 4. 有示範影片又有自己錄的：左右兩個框；自動播放示範不會自己載入 ----------
  r = await ev(() => __two());
  check('Y18 an exercise with a demo video and a video of my own: two boxes side by side — "示範" (the YouTube player, not loaded) and "我上次錄的・12 月 2 日" (my own video)',
    r && eq(r.heads, ['示範', '我上次錄的・12 月 2 日']) && r.left.poster === '播放 YouTube 影片「椅子坐站示範」' && r.left.cap === 'YouTube・0:12–0:47' && r.right && Math.abs(r.rs[0][1] - r.rs[1][1]) <= 1 && r.rs[0][0] < r.rs[1][0] && r.over === 0, r);
  const two = [await at(1728, 1000, 'demo-two-1728'), await ev(() => __two()), await at(1280, 900, 'demo-two-1280'), await at(390, 844, 'demo-two-390'), await ev(() => __two())];
  check('Y19 the two boxes fit at 1728, 1280 and 390; on a phone they are stacked', two[0] === 0 && two[2] === 0 && two[3] === 0 && two[4].rs[1][1] > two[4].rs[0][1] && Math.abs(two[4].rs[0][0] - two[4].rs[1][0]) <= 1, two);
  await at(1728, 1000);
  r = await ev(async () => {
    await __press('#main .rs-tog'); await __t.until(() => document.querySelector('#main .rs-tog.on'), 3000); const n0 = __yt.players.length, f0 = __yt.frames.length;
    await __press(__big()); await __t.until(() => document.querySelector('#main .rs-live'), 6000); await __t.frames(2);
    return { n0, n1: __yt.players.length, f0, f1: __yt.frames.length, frames: document.querySelectorAll('iframe').length, left: __two().left, net: __ytNet() };
  });
  check('Y20 "開始第 1 組" with "自動播放示範" on does not load YouTube: the demo stays a play button until pressed', r.n1 === r.n0 && r.f1 === r.f0 && r.frames === 0 && r.left && r.left.poster && r.net.length === 0, r);
  r = await ev(async () => {
    await __t.until(() => /^0:0[1-9]$/.test((document.querySelector('#main .rs-live') || {}).textContent || ''), 4000, 50);   // 錄到一秒以上再做完這一組
    await __press(__big()); await __t.until(() => document.querySelector('#main .rs-clip video[src]') && __act('和示範比') && !__act('和示範比').disabled, 8000);
    if (!__act('和示範比')) throw new Error('休息畫面沒有「和示範比」：' + document.querySelector('#main').innerText.slice(0, 300));
    await __press(__act('和示範比')); await __t.until(() => document.querySelector('#main .rs-two'), 3000); await __t.frames(2);
    const sw = [...document.querySelectorAll('#main .rs-sw button')].map(b => [b.textContent, b.getAttribute('aria-pressed')]);
    return { sw, left: __yv('#main .rs-two .yt'), chip: [...document.querySelectorAll('#main .rs-two .rs-chip')].map(c => c.textContent), btn: __act('只看剛剛的') ? __act('只看剛剛的').getAttribute('aria-pressed') : null, over: __t.overflow() };
  });
  check('Y21 rest after a recorded set: the button is "和示範比"; side by side the demo comes first on the left (a play button, not loaded), with a switch 示範 | 上次・12/2 at its top-left; the clip just recorded on the right',
    eq(r.sw, [['示範', 'true'], ['上次・12/2', 'false']]) && r.left && r.left.poster && eq(r.chip, ['剛剛・第 1 組']) && r.btn === 'true' && r.over === 0, r);
  await shot('rest-compare-demo-1728');
  r = await ev(async () => {
    [...document.querySelectorAll('#main .rs-sw button')][1].click(); await __t.until(() => document.querySelectorAll('#main .rs-two video').length === 2, 3000); await __t.frames(2);
    const a = { sw: [...document.querySelectorAll('#main .rs-sw button')].map(b => b.getAttribute('aria-pressed')), yt: !!document.querySelector('#main .rs-two .yt'), vids: document.querySelectorAll('#main .rs-two video').length };
    [...document.querySelectorAll('#main .rs-sw button')][0].click(); await __t.until(() => document.querySelector('#main .rs-two .yt'), 3000); await __t.frames(2);
    return { a, b: { sw: [...document.querySelectorAll('#main .rs-sw button')].map(b => b.getAttribute('aria-pressed')), yt: !!document.querySelector('#main .rs-two .yt') } };
  });
  check('Y22 the switch puts the earlier clip on the left instead, and back to the demo', eq(r.a, { sw: ['false', 'true'], yt: false, vids: 2 }) && eq(r.b, { sw: ['true', 'false'], yt: true }), r);
  await at(390, 844, 'rest-compare-demo-390');
  r = await ev(() => ({ over: __t.overflow(), sw: __r(document.querySelector('#main .rs-sw')), box: __r(document.querySelector('#main .rs-two > div')) }));
  check('Y23 on a phone the compare view fits too, the switch inside the left box', r.over === 0 && r.sw[0] >= r.box[0] && r.sw[0] + r.sw[2] <= r.box[0] + r.box[2], r);
  await at(1728, 1000);
  /* 第 2 組（不錄）→ 下一個動作（平板：只有示範影片，在原本的框裡） */
  const PLR = await ev(async () => {
    const big = async re => { await __t.until(() => __big() && re.test(__big().textContent), 8000); const b = __big(); if (!b || !re.test(b.textContent)) throw new Error('等不到「' + re.source + '」：' + document.querySelector('#main').innerText.slice(0, 300)); b.click(); await __t.frames(2); };
    await __press('#main .rs-tog'); await big(/開始第 2 組/); await big(/做完這一組/); await big(/下一個動作/);
    await __t.until(() => document.querySelector('#main .tr-media .vp-stage .yt'), 4000); await __t.frames(2);
    return { v: __yv('#main .tr-media .vp-stage .yt'), cap: document.querySelector('#main .tr-media .vp-cap > span').textContent.trim(), stage: __r(document.querySelector('#main .tr-media .vp-stage')), capR: __r(document.querySelector('#main .tr-media .vp-cap')), two: !!document.querySelector('#main .tr-two') };
  });
  check('Y24 an exercise whose only video is the demo: it sits in the usual video box (no second box), a play button, and the line under it says "示範影片"',
    PLR.v && PLR.v.poster === '播放 YouTube 影片「影片測試平板」' && PLR.v.cap === 'YouTube' && PLR.cap === '示範影片' && !PLR.two, PLR);
  await shot('demo-train-1728');
  r = await ev(async () => {
    document.querySelector('#main .tr-ctl .btn').click(); await __t.until(() => __t.modal(), 2000); const m = __t.modal();
    const rows = [...m.querySelectorAll('.fin-row')].map(x => x.querySelector('.muted').textContent);
    await __t.click('換到這個動作', m); await __t.until(() => /跟著影片做/.test((document.querySelector('#main .tr-kicker') || {}).textContent || ''), 3000); await __t.frames(2);
    const n0 = S.activities.size; __big().click(); await __t.until(() => document.querySelector('#main .tr-media .vp-stage .yt'), 3000); await __t.frames(2);
    const l = __log(); return { rows, n0, n1: S.activities.size, same: l.items[0].actId, cursor: l.cursor };
  });
  check('Y25 the list of all items says the video is done; going back to it and pressing "做完了" again does not record a second activity, and returns to the item still to do',
    r.rows[0] === '做完了' && r.n1 === r.n0 && r.same === ACT && r.cursor === 2, r);
  r = await ev(async () => {
    await __t.click('跳過這個動作'); await __t.until(() => /完成，回到訓練計劃/.test(document.querySelector('#main').textContent), 4000); await __t.idle(200);
    await __t.go('#/'); const hx = document.querySelector('#main .hx-row');
    return { dot: hx.querySelector('.hx-dots').getAttribute('aria-label'), done: !!hx.querySelector('.hx-dot.done') };
  });
  check('Y26 after the training the home row of the video shows its dot done', r.dot === '做完了' && r.done, r);

  // ---------- 5. 紀錄 ----------
  r = await ev(async () => {
    await __t.go('#/stats'); await __t.until(() => document.querySelector('.rdone-it'), 3000);
    const balls = [...document.querySelectorAll('.rdone-it')].map(b => b.querySelector('b').textContent);
    const sq = [...document.querySelectorAll('.rdone-it')].find(b => b.querySelector('b').textContent === '影片測試提踵'); sq.click(); await __t.frames(3);
    const sec = [...document.querySelectorAll('.rpanel .rsec')].find(s => s.querySelector('h3').textContent === '示範');
    return { balls, v: sec && __yv(sec.querySelector('.yt')), title: sec && (sec.querySelector('.yt-title') || {}).textContent, imgs: sec ? sec.querySelectorAll(':scope > .illus2 img').length : -1, over: __t.overflow() };
  });
  check('Y27 records: the day has the squat and the HIIT activity; the squat\'s "示範" is the YouTube demo (a play button, not loaded) with its name and segment instead of the photos',
    r.balls.includes('影片測試提踵') && r.balls.some(b => /HIIT|有氧/.test(b)) && r.v && r.v.poster === '播放 YouTube 影片「椅子坐站示範」' && r.title === '椅子坐站示範0:12–0:47' && r.imgs === 0 && r.over === 0, r);
  await shot('records-demo-1728');
  r = await ev(async () => {
    const b = [...document.querySelectorAll('.rdone-it')].find(x => /HIIT|有氧/.test(x.querySelector('b').textContent)); b.click(); await __t.frames(3);
    const p = document.querySelector('.rpanel'), a = [...p.querySelectorAll('a')].find(x => x.textContent === '到 YouTube 看');
    return { text: p.textContent, go: a && [a.href, a.target] };
  });
  check('Y28 the activity\'s panel says where it came from, "跟著影片做", with a "到 YouTube 看" link to that video', /來源\s*跟著影片做/.test(r.text) && eq(r.go, ['https://www.youtube.com/watch?v=HiitVideo01', '_blank']), r);
  await shot('records-activity-1728');
  const overR = [await at(1280, 900, 'records-activity-1280', '.rpanel'), await at(390, 844, 'records-activity-390', '.rpanel')];
  check('Y29 the records page fits at 1280 and 390', eq(overR, [0, 0]), overR);
  await at(1728, 1000);

  // ---------- 6. 不能在這裡播 ----------
  await p.reload('#/exercise/' + ids.sq); await ev(HELP);
  r = await ev(async () => {
    await __t.until(() => document.querySelector('#main #exp-demo .yt-poster'), 3000); const y = document.querySelector('#main #exp-demo .yt'), r0 = __r(y);
    y.querySelector('.yt-poster').click(); await __t.until(() => y.querySelector('iframe'), 2000); __yt.fail(150); await __t.frames(2);
    return { r0, v: __yv(y), want: ytWatch('AbCdEfGhIjK', 12) };
  });
  check('Y30 a video that may not be played here (YouTube says so): the box keeps its size, a strip at the top "這支影片不能在這裡播" with "到 YouTube 看" (opens the video at the segment, new tab, no referrer), the exercise\'s photos under it',
    r.v.cls === 'yt bad' && r.v.bad && r.v.bad.role === 'alert' && r.v.bad.text === '這支影片不能在這裡播' && r.v.bad.go === r.want && r.v.bad.target === '_blank' && r.v.bad.rel === 'noopener noreferrer' && r.v.fb === 2 && same(r.v.r, r.r0) && !r.v.frame, r);
  await shot('demo-bad-1728');
  await at(390, 844, 'demo-bad-390', '#main #exp-demo');
  r = await ev(() => ({ v: __yv('#main #exp-demo .yt'), long: getComputedStyle(document.querySelector('#main .yt-long')).display, over: __t.overflow() }));
  check('Y31 on a phone the strip is shorter ("不能在這裡播") and fits', r.long === 'none' && r.v.bad.shown === '不能在這裡播' && r.over === 0, r);
  await at(1728, 1000);
  await start();
  r = await ev(async () => {
    const y = document.querySelector('#main .tr-media .yt'), r0 = __r(y); y.querySelector('.yt-poster').click(); await __t.until(() => y.querySelector('iframe'), 2000); __yt.fail(101); await __t.frames(2);
    return { r0, v: __yv(y) };
  });
  check('Y32 the follow-along video may not be played here: in the same box, "這部影片只能在 YouTube 上看" and a big "到 YouTube 看"; "做完了" is still there',
    r.v.cls === 'yt bad solo' && r.v.bad.text === '這部影片只能在 YouTube 上看' && r.v.bad.big && r.v.bad.go === 'https://www.youtube.com/watch?v=HiitVideo01' && r.v.fb === 0 && same(r.v.r, r.r0), r);
  const overB = [await at(1728, 1000, 'follow-bad-1728'), await at(390, 844, 'follow-bad-390')];
  check('Y33 that fits at 1728 and 390', eq(overB, [0, 0]), overB);
  await at(1728, 1000);
  r = await ev(async () => {
    await __t.click('跳過這個'); await __t.until(() => document.querySelector('#main .tr-two'), 3000); await __t.frames(2); const t = __two(), n = __yt.players.length;
    await __t.click('跳過這個動作'); await __t.until(() => document.querySelector('#main .tr-media .vp-stage .yt'), 3000); await __t.frames(2);
    const y = document.querySelector('#main .tr-media .vp-stage .yt'); y.querySelector('.yt-poster').click(); await __t.until(() => y.querySelector('iframe'), 2000); __yt.fail(150); await __t.frames(3);
    return { t, n, v: __yv(y), cap: document.querySelector('#main .tr-media .vp-cap > span').textContent.trim(), stage: __r(document.querySelector('#main .tr-media .vp-stage')), capR: __r(document.querySelector('#main .tr-media .vp-cap')) };
  });
  check('Y34 a demo already found not playable here is not tried again: the squat\'s demo box is straight away the strip and the photos',
    r.t && r.t.left.cls === 'yt bad' && r.t.left.fb === 2 && r.t.left.bad.text === '這支影片不能在這裡播', r.t);
  check('Y35 in training the box keeps its size when the demo cannot play: strip at the top, the photos under it, and the line under the box says "示意照片"',
    r.v.cls === 'yt bad' && r.v.fb === 2 && r.cap === '示意照片' && same(r.stage, PLR.stage) && same(r.capR, PLR.capR), { v: r.v, cap: r.cap, stage: [r.stage, PLR.stage], capR: [r.capR, PLR.capR] });
  await shot('demo-bad-train-1728');
  r = await ev(() => ({ net: __ytNet(), other: __yt.other, frames: __yt.frames.map(s => new URL(s).host) }));
  check('Y36 all along the page asked nothing of YouTube or Google by itself: no script, image or request — only the frames built after pressing play (three since the page was reloaded), all on youtube-nocookie.com',
    r.net.length === 0 && r.other.length === 0 && r.frames.length === 3 && r.frames.every(h => h === 'www.youtube-nocookie.com'), r);
  const errs = p.errs.filter(e => !/Failed to load resource|net::ERR/.test(e));
  check('YZ no page errors', errs.length === 0, p.errs);
  await p.close(); await srv.close();
  console.log(`\n${pass} 項通過、${fail} 項失敗`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

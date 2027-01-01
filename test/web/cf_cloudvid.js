// 教練看學生傳上雲端的影片（12-31 奶奶的影片放不出來）：影片整段拿一次、從這台裝置放，不讓瀏覽器一小段一小段去問；
// 檔案在雲端但「傳好了」沒記上去的也放得出來；拿不到的寫明、可以再試一次；做當日影片會等影片載好。帳號和資料都是假的；瀏覽器是靜音的。
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_cloudvid');
const PORT = +(process.env.CF_PORT || 9763), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const HELP = () => {
  window.__poseStub = { detect: () => null };   // 假影片裡沒有人：當日影片用中間 4 秒
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };   // 正在跑的那一次可能已經拿過了：等它做完再真的跑一次（lib/env.js 同一個）
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('login ' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };
  window.__toasts = window.__toasts || []; const t0 = window.toast; window.toast = (msg, ...a) => { window.__toasts.push(String(msg)); return t0(msg, ...a); };
  // 錄一段直式、真的放得出來的影片（sec 秒）
  window.__mkfile = async (sec, hue) => {
    const c = document.createElement('canvas'); c.width = 90; c.height = 160; const g = c.getContext('2d'); let n = 0;
    const t = setInterval(() => { n++; g.fillStyle = `hsl(${hue},40%,30%)`; g.fillRect(0, 0, 90, 160); g.fillStyle = '#fff'; g.fillRect(30, 60 + Math.sin(n / 5) * 40, 30, 30); }, 33);
    const rec = new MediaRecorder(c.captureStream(30)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, sec * 1000)); rec.stop(); await done; clearInterval(t);
    return new File(parts, 'clip.webm', { type: (rec.mimeType || 'video/webm').split(';')[0] });
  };
  window.__play = async src => { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = src; document.body.append(v);
    const ok = await new Promise(r => { v.onloadeddata = () => r(true); v.onerror = () => r(false); setTimeout(() => r(null), 10000); });
    const out = { ok, w: v.videoWidth, h: v.videoHeight }; v.remove(); return out; };
  window.__day = async (who, date) => {
    Object.assign(statsState, { who, tab: 'today', unit: 'ex', last: 'today', sub: date, day: date, pick: 0, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false });
    if (location.hash !== '#/stats') await __t.go('#/stats'); else refresh();
    await __t.until(() => document.querySelector('.rpanel-top h2')); await __t.frames(2);
  };
  window.__head = () => { const rc = b => b.getBoundingClientRect(), bs = [...document.querySelectorAll('.cl-row button')];
    return { cl: bs.map(b => b.textContent), clEq: bs.length > 1 && bs.every(b => Math.abs(rc(b).width - rc(bs[0]).width) < 1), go: [...document.querySelectorAll('.rl-go button')].map(b => b.textContent),
      cards: [...document.querySelectorAll('.rl-card')].map(c => c.querySelector('b').textContent), cardImg: document.querySelectorAll('.rl-card img').length }; };
};
(async () => {
  const be = await backend(PORT);
  const net = { bad: 0 };   // bad：接下來幾次拿 rcv2 的檔案回 503
  const hook = async (req, body) => { if (net.put && req.method === 'PUT' && req.url.startsWith('/api/coachv/')) return { status: 507, body: {} }; if (net.list > 0 && /^\/api\/sv\/[^/]+$/.test(req.url)) { net.list--; return { status: 503, body: {} }; } if (req.method !== 'GET' || !req.url.startsWith('/api/sv/')) return null; await new Promise(r => setTimeout(r, 400)); return net.bad > 0 && req.url.endsWith('rcv2') ? (net.bad--, { status: 503, body: {} }) : null; };
  const srv = [await front(SITE, be.url, hook), await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'rcC', { plans: 0, w: 1280, h: 900 });   // 王教練
  const S = await open(srv[1].url + '/', 'rcS', { plans: 0, w: 390, h: 844 });   // 學生阿寶
  const F = await open(srv[2].url + '/', 'rcF', { plans: 0, w: 1280, h: 900 });   // 阿寶的家人
  for (const p of [C, S, F]) { await p.ev(HELP); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練'));
  await S.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  await F.ev(() => __signIn('f1', 'mom@example.com', '阿寶媽'));
  const uidC = await C.ev(() => cloud.user.uid), uidS = await S.ev(() => cloud.user.uid), uidF = await F.ev(() => cloud.user.uid);
  await be.put(`users/${uidS}/fam/${uidF}`, { inv: 'e1' }); await be.put(`users/${uidF}/fam/${uidS}`, { inv: 'e1' });
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '王教練', open: true, invited: ['bao@example.com'], members: [] }); });
  await S.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('bao@example.com') }); });
  // 阿寶的一次訓練：啞鈴肩推三組（6、8、10 公斤，第 3 組錄了影片、傳上雲端），椅子深蹲兩組（沒有錄）
  const DAY = await S.ev(async () => {
    const date = ymd(addDays(new Date(), -1)), at = date + 'T04:00:00.000Z';
    const mkEx = (id, name) => ({ id, name, bodyParts: ['肩膀'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at });
    const e1 = mkEx('rc-press', '啞鈴肩推'), e2 = mkEx('rc-squat', '椅子深蹲'), e3 = mkEx('rc-row', '坐姿划船');
    const set = (w, v) => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: 8, durationSec: null, weightKg: w, ...(v ? { videoId: v } : {}) });
    const item = (ex, sets, vids) => ({ exerciseId: ex.id, name: ex.name, bodyParts: ex.bodyParts.slice(), planned: { sets: sets.length, reps: 8, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0,
      startedAt: at, endedAt: at, done: true, skipped: false, sets, note: '', videoIds: vids });
    const log = { id: 'rc-log1', planId: null, sessionId: null, planTitle: '', sessionTitle: '上肢', date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true,
      items: [item(e1, [set(6), set(8), set(10, 'rcv1')], ['rcv1']), item(e2, [set(0), set(0)], []), item(e3, [set(5, 'rcv2')], ['rcv2'])] };
    for (const e of [e1, e2, e3]) { S.exercises.set(e.id, e); await persist('exercises', e); }
    S.logs.set(log.id, log); await persist('logs', log);
    const f = await __mkfile(5, 160); const put = await fetch(vidApi('rcv1'), { method: 'PUT', headers: { 'content-type': f.type }, body: f });
    const v = { id: 'rcv1', exerciseId: e1.id, logId: log.id, recordedAt: at, durationSec: 5, thumb: null, mime: f.type, size: f.size, cloud: true, source: 'record' };
    const { doc, setDoc, serverTimestamp } = cloud.fb; await setDoc(doc(cloud.db, 'users', cloud.user.uid, 'videos', 'rcv1'), { id: 'rcv1', d: JSON.stringify(v), _u: Date.now(), _s: serverTimestamp() });
    // 坐姿划船錄了一段，還在阿寶的瀏覽器裡、沒傳上雲端
    const v2 = { ...v, id: 'rcv2', exerciseId: e3.id, cloud: false }; await setDoc(doc(cloud.db, 'users', cloud.user.uid, 'videos', 'rcv2'), { id: 'rcv2', d: JSON.stringify(v2), _u: Date.now(), _s: serverTimestamp() });
    await fetch(vidApi('rcv2'), { method: 'PUT', headers: { 'content-type': f.type }, body: f });   // 檔案在雲端了，「傳好了」還沒記上去
    await __sync(); return put.ok ? date : null;
  });
  check('R0 setup: the student\'s video is in the cloud', !!DAY, DAY);
  for (const p of [C, S, F]) await p.ev(async () => { await cloudPeople(); await __settle(); });

  const gets = id => srv[0].seen.filter(x => x.method === 'GET' && x.url.endsWith('/' + id) && !x.url.includes('/api/vcut/')).length;
  await C.ev(async (u, d) => { await openPerson(u); await __day(u, d); }, uidS, DAY);
  let r = await C.ev(u => { const v = cloud.cache.get(u).videos; return { has: [...v.keys()].sort(), wait: [...v.wait] }; }, uidS);
  check('W1 a clip whose file is in the cloud but was never marked as uploaded is there for the coach', r.has.join() === 'rcv1,rcv2' && !r.wait.length, r);

  r = await C.ev(async u => {
    openStuVideo(u, cloud.cache.get(u).videos.get('rcv1')); await __t.until(() => __t.modal() && __t.modal().querySelector('.vp-load')); const load = __t.modal().querySelector('.vp-load').textContent;
    const v = __t.modal().querySelector('video'); await __t.until(() => v.videoWidth > 0 && v.currentTime > .3, 15000); await __t.until(() => isFinite(v.duration), 8000);
    const out = { load, src: v.src.slice(0, 5), t: v.currentTime, d: v.duration, left: !!__t.modal().querySelector('.vp-load') }; __t.modal().querySelector('.modal-x').click(); await __t.frames(2); return out;
  }, uidS);
  check('W2 one set: 影片載入中 first, then it plays from this device with its full length', /^影片載入中/.test(r.load) && r.src === 'blob:' && r.d > 4 && !r.left && gets('rcv1') === 1, { r, n: gets('rcv1') });

  net.bad = 2;   // 自己會再試一次；兩次都不行才寫出來
  r = await C.ev(async () => {
    await __t.click('做成阿寶的當日影片'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-row').length === 3);
    const row = [...__t.modal().querySelectorAll('.rl-row')].find(x => x.querySelector('h3').textContent === '坐姿划船');
    await __t.until(() => /影片載入失敗/.test(row.textContent), 15000); const out = { on: row.querySelector('input[type=checkbox]').checked, btn: !!row.querySelector('.vp-load button') };
    const bb = row.querySelector('.vp-load button'); if (bb) bb.click(); return out; });
  check('W3 a clip the cloud would not give says 影片載入失敗 with 再試一次, and stays ticked', r.on && r.btn, r);
  r = await C.ev(async () => {   // 還在載入就按「做成影片」：等載好再做
    const b = [...__t.modal().querySelectorAll('.modal-foot button')].pop(); b.click(); await __t.frames(1); const txt = b.textContent;
    await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 60000); return { txt, shots: __t.modal().querySelectorAll('.rl-done button').length, toasts: __toasts.filter(x => /打不開/.test(x)) }; });
  check('W4 making the video while a clip is still loading waits for it: both clips are in (opening, 2 clips, ending)', /^影片載入中，還有 1 段/.test(r.txt) && r.shots === 4 && !r.toasts.length, r);
  /* 找到的那幾秒記在雲端：教練看過一次，阿寶自己打開就不用再看一次影片 */
  const cutC = await C.ev(async u => { const j = await (await fetch('/api/vcut/sv/' + u + '/rcv1')).json(); return Object.entries(j.cut || {}).map(([k, v]) => k + ':' + v.how + ':' + v.v); }, uidS);
  const cutS = await S.ev(async d => {
    window.__poseStub = { n: 0, detect: () => { __poseStub.n++; return null; } }; localStorage.removeItem('hg-cut'); scanMemo.clear();
    openDayReel(d); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-row').length === 3);
    const row = [...__t.modal().querySelectorAll('.rl-row')].find(x => x.querySelector('h3').textContent === '啞鈴肩推'); await __t.until(() => /沒找到完整動作/.test(row.textContent), 30000);
    const out = { n: __poseStub.n, here: Object.keys(JSON.parse(localStorage.getItem('hg-cut') || '{}')) }; while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2); return out; }, DAY);
  check('W4b what the coach\'s device found in a clip is kept in the cloud: the student opening the same clip does not look at it again', cutC.length === 1 && /^[a-z-]+:none:1$/.test(cutC[0]) && cutS.n === 0 && cutS.here.join() === 'rcv1|' + cutC[0].split(':')[0], [cutC, cutS]);
  check('W5 the clip already played was not fetched again', gets('rcv1') === 1 && gets('rcv2') === 3, [gets('rcv1'), gets('rcv2')]);

  r = await C.ev(async () => {
    await __t.click('重做', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-strip.full').length >= 2, 20000); const see = __t.modal().querySelector('.rl-see'); see.click();
    await __t.until(() => { const v = __t.modal().querySelector('.rl-frame video'); return v && v.currentTime > 1; }, 8000); const st = __t.modal().querySelector('.rl-frame video').currentTime;
    __t.modal().querySelector('.rl-frame video').click(); await __t.frames(2); return { st, back: !__t.modal().querySelector('.rl-frame video') }; });
  check('W6 tapping the small picture plays the selected seconds there; tapping again stops', r.st > 0 && r.back, r);
  await C.shot(`${OUT}/picker.png`);

  // ---------- iPhone：沒叫過 play() 的影片不讀畫面（等不到 loadeddata）；低耗電模式還要在按下去的那一刻叫過才給放 ----------
  const phone = low => C.ev(async low => {
    if (__t.modal()) __t.modal().querySelector('.modal-x').click(); await __t.frames(2); if (typeof reelPool !== "undefined") reelPool.length = 0; wholeClear();
    const P = HTMLMediaElement.prototype, add = P.addEventListener, play = P.play, ok = window.__ok = new WeakSet(); let gest = false; window.__no = 0;
    const od = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'onloadeddata'); window.__undo = () => { P.addEventListener = add; P.play = play; delete P.onloadeddata; };
    Object.defineProperty(P, 'onloadeddata', { configurable: true, get: od.get, set(fn) { od.set.call(this, fn && function (e) { if (ok.has(this)) fn.call(this, e); }); } });
    P.addEventListener = function (ev, fn, o) { return add.call(this, ev, ev === 'loadeddata' ? e => { if (ok.has(this)) fn(e); } : fn, o); };
    P.play = function () { if (low === 'never' || (low && !gest && !ok.has(this))) { window.__no++; return Promise.reject(new DOMException('no', 'NotAllowedError')); } ok.add(this); return play.call(this); };
    const press = async (text, root) => { const b = __t.find(text, root); gest = true; b.click(); gest = false; };
    await press('做成阿寶的當日影片'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-strip.full').length >= 2, 25000);
    const strips = __t.modal().querySelectorAll('.rl-strip img').length, bad = [...__t.modal().querySelectorAll('.vp-load')].map(x => x.textContent);
    await press('做成影片', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 40000);
    const v = __t.modal() && __t.modal().querySelector('.rl-done video'), out = { strips, bad, shots: __t.modal() ? __t.modal().querySelectorAll('.rl-done button').length : 0, no: window.__no };
    window.__undo();
    if (v) {   // 做出來的第一段有在動：方塊的位置不一樣
      const p = document.createElement('video'); p.muted = true; p.src = v.src; await new Promise(r => { p.onloadeddata = r; }); const c = document.createElement('canvas'); c.width = 72; c.height = 128; const g = c.getContext('2d', { willReadFrequently: true });
      const at = async t => { p.currentTime = t; await new Promise(r => { p.onseeked = r; }); g.drawImage(p, 0, 0, 72, 128); return [...g.getImageData(0, 30, 72, 60).data]; };
      const a = await at(3.2), b = await at(4); out.diff = a.filter((x, i) => Math.abs(x - b[i]) > 60).length;
    }
    return out;
  }, low);
  for (const [n, low, what] of [['W8', false, 'on a phone that reads nothing before play()'], ['W9', true, 'in Low Power Mode (play() only when a finger is down)'], ['W10', 'never', 'where play() is never allowed (it steps through the frames)']]) {
    r = await phone(low);
    check(`${n} ${what}: both clips load, the video has both and they move`, r.strips >= 20 && !r.bad.length && r.shots === 4 && r.diff > 50, r);
  }
  /* 影片清單沒讀到（12-31 奶奶的當日影片：十個動作全是藍底和字）：不能當成沒有錄 */
  const rowsOf = () => C.ev(() => [...__t.modal().querySelectorAll('.rl-row')].map(x => ({ pic: x.classList.contains('pic'), on: x.querySelector('input[type=checkbox]').checked, note: (x.querySelector('.rl-wait') || {}).textContent || null })));
  const shut = () => C.ev(() => { while (modalStack.length) modalStack[modalStack.length - 1].close(); });
  await shut(); net.list = 2;
  r = await C.ev(async (u, d) => { cloud.cache.delete(u); await openPerson(u); await __day(u, d); const none = cloud.cache.get(u).videos === null;
    await __t.click('做成阿寶的當日影片'); await __t.until(() => __t.modal() && __t.find('再試一次', __t.modal()), 15000); const m = __t.modal();
    return { none, rows: m.querySelectorAll('.rl-row').length, text: m.querySelector('.vp-load').textContent, make: !!__t.find('做成影片', m) }; }, uidS, DAY);
  check('W11 the list of videos cannot be read: it says so and does not offer a video of text cards', r.none && r.rows === 0 && !r.make && r.text.includes('讀不到影片清單'), r);
  await C.ev(async () => { await __t.click('再試一次', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-strip.full').length >= 2, 30000); });
  r = await rowsOf();
  check('W12 trying again reads the list: both clips are in', r.length === 3 && r.filter(x => !x.pic && x.on).length === 2, r);
  await shut();
  await C.ev(async u => { const real = stuVideos; stuVideos = async () => { const m = new Map(); m.wait = new Set(); return m; }; cloud.cache.get(u).videos = null;
    await __t.click('做成阿寶的當日影片'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-row').length === 3, 15000); stuVideos = real; await __t.frames(2); }, uidS);
  r = await rowsOf();
  check('W13 recorded but the files are gone: the row says so and is left out', r.length === 3 && r.filter(x => x.note === '有錄影，但找不到影片檔' && !x.on).length === 2 && r.some(x => !x.note), r);
  await shut();
  /* 以雲端實際有的檔案為準（12-31：雲端有檔案、網頁卻說找不到）：資料那一份不見、紀錄上也沒記到代號，照樣接回那一組 */
  const t0 = Date.now() - 50 * 36e5, bareId = 'vid_' + (t0 + 65e3).toString(36) + 'abcdef';
  r = await S.ev(async (t0, id) => { const iso = t => new Date(t).toISOString(), f = await __mkfile(5, 90), l0 = S.logs.get('rc-log1'), date = ymd(new Date(t0));
    const log = JSON.parse(JSON.stringify(l0)); Object.assign(log, { id: 'rc-log2', date, startedAt: iso(t0), endedAt: iso(t0 + 3e5), backfilled: false }); log.items = log.items.slice(0, 2);
    log.items.forEach((it, i) => { it.videoIds = []; it.sets = it.sets.slice(0, 2).map((s, k) => { const { videoId, ...x } = s; return { ...x, startedAt: iso(t0 + i * 12e4 + k * 6e4), endedAt: iso(t0 + i * 12e4 + k * 6e4 + 6e4) }; }); });
    S.logs.set(log.id, log); await persist('logs', log); await __sync();
    const put = await fetch(vidApi(id), { method: 'PUT', headers: { 'content-type': f.type }, body: f }), voi = await fetch(vidApi('voi_x1'), { method: 'PUT', headers: { 'content-type': 'audio/webm' }, body: f }); return { ok: put.ok && voi.ok, date, has: S.videos.has(id) }; }, t0, bareId);
  const D2 = r.date;
  r = await C.ev(async (u, d, id) => { cloud.cache.delete(u); await openPerson(u); await __day(u, d); const p = cloud.cache.get(u), it = p.logs.get('rc-log2').items[0];
    const voi = (await fetch(svApi(u, 'voi_x1'))).status; await __t.click('做成阿寶的當日影片'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-strip.full').length >= 1, 30000);
    return { sets: it.sets.map(s => s.videoId || null), voi, inList: p.videos.has('voi_x1'), rows: [...__t.modal().querySelectorAll('.rl-row:not(.pic)')].map(x => x.querySelector('.rl-sets').textContent) }; }, uidS, D2, bareId);
  check('W22 the file is in the cloud but its details and the link are gone: the coach still gets it, on the set it was recorded after; voice notes stay private', r.sets[0] === bareId && r.voi === 404 && !r.inList && r.rows.length === 1 && /第 1 組/.test(r.rows[0]), r);
  await shut();
  r = await S.ev(async id => { await cloudMine(true); await __sync(); const v = S.videos.get(id), l = S.logs.get('rc-log2'); return { ex: v && v.exerciseId, log: v && v.logId, set: l.items[0].sets[0].videoId }; }, bareId);
  const healed = (await be.admin(`users/${uidS}/videos`)).some(d => d.id === bareId);
  check('W23 the student\'s own app puts the missing details and link back', r.ex === 'rc-press' && r.log === 'rc-log2' && r.set === bareId && healed, [r, healed]);
  r = await C.ev(async u => { const j = await (await fetch('/api/sv/' + u)).json(); return { n: j.videos.length, thumb: JSON.stringify(j).includes('thumb":"data') }; }, uidS);
  const fam = await F.ev(async u => (await fetch('/api/sv/' + u)).status, uidS);
  check('W24 the list has no pictures in it; family gets none of it', r.n >= 3 && !r.thumb && fam === 404, [r, fam]);
  await C.ev(async (u, d) => { await __day(u, d); }, uidS, DAY);
  /* 每一步都可能失敗：都要寫出來、可以再試，不能少一段卻不說，也不能當成做好了 */
  await C.ev(() => { cloud.cache.get(statsState.who).videos = null; window.__pick = async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.click('做成阿寶的當日影片'); };
    window.__ready = () => __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-strip.full').length >= 2, 30000);
    window.__done = () => __t.until(() => __t.modal() && (__t.modal().querySelector('.rl-done video') || __t.modal().querySelector('.rl-note')), 60000);
    window.__say = () => { const m = __t.modal(); return { done: !!m.querySelector('.rl-done video'), note: [...m.querySelectorAll('.rl-note')].map(x => x.textContent), btn: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent) }; }; });
  net.bad = 2;
  r = await C.ev(async () => { wholeClear(); await __pick(); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-strip .vp-load button') && __t.modal().querySelectorAll('.rl-strip.full').length >= 1, 30000);
    await __t.click('做成影片', __t.modal()); await __t.frames(3); const out = { still: !!__t.modal().querySelector('.rl-row'), toast: __t.lastToast() }; await __t.click('再試一次', __t.modal()); await __ready(); return out; });
  check('W14 a ticked clip that did not load is named; the video is not made without it', r.still && /坐姿划船/.test(r.toast), r);
  r = await C.ev(async () => { const real = reelVideo, u = __t.modal(); let n = 0; const row = wholes.get([...wholes.keys()].find(k => k.endsWith('rcv2'))).src;
    reelVideo = async (url, at) => url === row ? (n++, null) : real(url, at); await __t.click('做成影片', u); await __done(); reelVideo = real; return { n, ...__say() }; });
  check('W15 a clip that will not open while making is tried twice, then named on the finished screen', r.done && r.n === 2 && r.note.length === 1 && /坐姿划船/.test(r.note[0]), r);
  r = await C.ev(async () => { await __pick(); await __ready(); const real = reelVideo; reelVideo = async () => null; await __t.click('做成影片', __t.modal()); await __done(); reelVideo = real; const a = __say(); await __t.click('再試一次', __t.modal()); await __ready(); return { ...a, rows: __t.modal().querySelectorAll('.rl-row').length }; });
  check('W16 no clip opens: no video, the reason stays on the screen, trying again goes back to the picker', !r.done && /影片沒有做成功/.test(r.note[0]) && r.rows === 3, r);
  r = await C.ev(async () => { await __t.click('做成影片', __t.modal()); await __t.until(() => /[1-9]/.test((__t.modal().querySelector('.rl-pct') || {}).textContent || ''), 20000);
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); delete document.hidden; await __done(); return __say(); });
  check('W17 leaving the screen while it is made: says so instead of keeping a broken video', !r.done && /離開了這個畫面/.test(r.note[0]) && r.btn.includes('再試一次'), r);
  r = await C.ev(async () => { await __t.click('再試一次', __t.modal()); await __ready(); const st = MediaRecorder.prototype.start; MediaRecorder.prototype.start = function (...a) { st.apply(this, a); setTimeout(() => this.stop(), 700); };
    await __t.click('做成影片', __t.modal()); await __done(); MediaRecorder.prototype.start = st; return __say(); });
  check('W18 the recorder stops by itself: says so', !r.done && /沒有錄出影片/.test(r.note[0]), r);
  net.put = true;
  r = await C.ev(async () => { await __t.click('再試一次', __t.modal()); await __ready(); await __t.click('做成影片', __t.modal()); await __done(); await __t.click('傳給阿寶', __t.modal()); await __t.until(() => __t.modal().querySelector('.rl-note'), 15000); const b = __t.find('傳給阿寶', __t.modal()); return { ...__say(), can: b && !b.disabled }; });
  net.put = false;
  check('W19 sending fails: the reason stays, the video is still there, it can be sent again', r.done && /沒有傳出去/.test(r.note[0]) && r.can, r);
  await C.shot(`${OUT}/send-fail.png`); await shut();
  r = await S.ev(async d => { await __sync(); await __day(null, d); const real = addVideo; await __t.click('做成當日影片'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-strip.full').length >= 1, 30000);
    for (const x of __t.modal().querySelectorAll('.rl-row')) if (!x.querySelector('.rl-strip img')) { const c = x.querySelector('input[type=checkbox]'); if (c.checked) c.click(); }
    addVideo = async () => { throw new DOMException('full', 'QuotaExceededError'); }; await __t.click('做成影片', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 60000); addVideo = real;
    return [...__t.modal().querySelectorAll('.rl-note')].map(x => x.textContent); }, DAY);
  check('W20 there is no room to keep it: the finished screen says it is not kept', r.length === 1 && /沒有留在紀錄裡/.test(r[0]), r);
  await S.shot(`${OUT}/not-kept-390.png`);
  await S.ev(async d => { while (modalStack.length) modalStack[modalStack.length - 1].close(); S.videos.get('rcv1').cloud = false; cloudVid.bad.set('rcv1', { n: 1, at: Date.now() + 6e5 }); await __day(null, d); document.querySelector('.rl-up').scrollIntoView({ block: 'center' }); }, DAY); await S.shot(`${OUT}/stuck-390.png`);
  r = await S.ev(async d => { const v = S.videos.get('rcv1'); v.cloud = false; cloudVid.bad.set('rcv1', { n: 1, at: Date.now() + 6e5 }); await __day(null, d);
    const el = document.querySelector('.rl-up'), a = { hid: el.hidden, t: el.textContent }; let ran = 0; const real = cloudVideos; cloudVideos = () => { ran++; }; __t.find('再試一次', el).click(); cloudVideos = real; v.cloud = true; reelPaint(); return { ...a, ran, bad: cloudVid.bad.size, after: el.hidden }; }, DAY);
  check('W21 a clip of that day that will not upload is shown on the day, with a way to try again', !r.hid && /還有 1 段沒上傳/.test(r.t) && r.ran === 1 && !r.bad && r.after, r);
  /* 種類標錯的檔案照開頭認；壞掉的檔案寫出是什麼、多大 */
  r = await S.ev(async () => { const f = await __mkfile(2, 200); const a = await fetch(vidApi('rcv1'), { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: f }), junk = new Uint8Array(5000); junk.set([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]);   /* 開頭是 MP4 的開頭，後面是空的 */
    const b = await fetch(vidApi('rcv2'), { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: new Blob([junk], { type: 'video/mp4' }) }), c = await fetch(vidApi('rcv3'), { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: new Blob([new Uint8Array(5000)], { type: 'video/mp4' }) }); return a.ok && b.ok && c.ok; });
  const r25 = await C.ev(async u => { wholeClear(); const src = await wholeVideo(svApi(u, 'rcv1')), t = (await (await fetch(src)).blob()).type; reelWhy.clear(); const bad = await wholeVideo(svApi(u, 'rcv2')), v = await reelVideo(bad); let cut = null; try { await wholeVideo(svApi(u, 'rcv3')); } catch (e) { cut = [!!e.cut, e.message]; } return { t, v: !!v, why: reelWhy.get(bad), cut }; }, uidS);
  check('W25 a file stored under the wrong type is played as what it really is; a broken one says what it is and how big', r && r25.t === 'video/webm' && !r25.v && /（.*KB.*）/.test(r25.why || ''), r25);
  check('W25b a file that does not start like a video (a recording of which only the last piece was kept): it says the recording was not saved in full, without trying again', !!r25.cut && r25.cut[0] === true && r25.cut[1] === '這一段錄影沒有存完整，放不出來', r25.cut);
  /* 網路送來的第一塊很短（5 個位元組）：要看整個檔案的開頭，不能只看第一塊 */
  r = await C.ev(async u => { wholeClear(); const real = window.fetch, url = svApi(u, 'rcv1'); let cut = 0;
    window.fetch = async (a, b) => { const res = await real(a, b); if (String(a) !== url || !res.ok) return res; const all = new Uint8Array(await res.arrayBuffer()); cut++;
      return new Response(new ReadableStream({ start(c) { c.enqueue(all.slice(0, 5)); c.enqueue(all.slice(5)); c.close(); } }), { status: 200, headers: { 'content-type': 'video/mp4', 'content-length': String(all.length) } }); };
    try { const src = await wholeVideo(url), b = await (await real(src)).blob(); return { ok: true, t: b.type, cut, plays: !!(await reelVideo(src)) }; } catch (e) { return { ok: false, cut, why: e && e.message, isCut: !!(e && e.cut) }; } finally { window.fetch = real; wholeClear(); } }, uidS);
  check('W25c the first piece from the network is only 5 bytes: the start of the whole file is what counts — the clip is still a video and plays', r.ok && r.cut >= 1 && r.t === 'video/webm' && r.plays, r);
  /* 預設挑的那一組（最重的）只剩後面一小段，開頭又剛好像舊的 .mov（mdat）：換成放得出來的那一組；自己點壞掉的那一組才看到「沒有存完整」（2027-1-1 奶奶的側蹲） */
  r = await S.ev(async () => {
    const log = S.logs.get('rc-log1'), it = log.items[0], f = await __mkfile(3, 40);
    it.sets[1].videoId = 'rcv5'; it.videoIds = ['rcv1', 'rcv5']; await persist('logs', log);
    const junk = new Uint8Array(118000); junk.set([0, 1, 0xc4, 0x20, 0x6d, 0x64, 0x61, 0x74]); for (let i = 8; i < junk.length; i++) junk[i] = (i * 31) % 251;
    const a = await fetch(vidApi('rcv5'), { method: 'PUT', headers: { 'content-type': f.type }, body: f }), b = await fetch(vidApi('rcv1'), { method: 'PUT', headers: { 'content-type': 'video/mp4' }, body: new Blob([junk], { type: 'video/mp4' }) });
    const { doc, setDoc, serverTimestamp } = cloud.fb, base = { exerciseId: it.exerciseId, logId: log.id, recordedAt: log.startedAt, thumb: null, cloud: true, source: 'camera' };
    for (const v of [{ ...base, id: 'rcv5', durationSec: 3, mime: f.type, size: f.size }, { ...base, id: 'rcv1', durationSec: 75, mime: 'video/mp4', size: junk.length }]) await setDoc(doc(cloud.db, 'users', cloud.user.uid, 'videos', v.id), { id: v.id, d: JSON.stringify(v), _u: Date.now(), _s: serverTimestamp() });
    await __sync(); return a.ok && b.ok;
  });
  const r27 = await C.ev(async (u, d) => {
    wholeClear(); vidCuts.clear(); cloud.cache.delete(u); await openPerson(u); await __day(u, d); await __pick();
    const row = () => __t.modal() && [...__t.modal().querySelectorAll('.rl-row')].find(x => x.querySelector('h3').textContent === '啞鈴肩推');
    const see = () => { const e = row(), c = e.querySelector('input[type=checkbox]'), bs = [...e.querySelectorAll('.rl-sets button')];
      return { on: c.checked, dis: c.disabled, off: e.classList.contains('off'), cut: e.classList.contains('cut'), sel: bs.findIndex(b => b.getAttribute('aria-pressed') === 'true'), sets: bs.map(b => b.firstChild.textContent),
        text: (e.querySelector('.rl-strip > p') || e.querySelector('.vp-load') || {}).textContent || null, retry: !!e.querySelector('.vp-load button'), imgs: e.querySelectorAll('.rl-strip img').length,
        del: [...e.querySelectorAll('.rl-strip .cut-del')].map(b => b.textContent + (b.disabled ? '(off)' : '')).join(), cam: !!e.querySelector('.rl-frame .cut-cam'), time: getComputedStyle(e.querySelector('.rl-time')).display === 'none', miss: /找不到影片檔/.test(e.textContent) }; };   // 這一列本來就有一行放「沒找到完整動作」（平常藏著），看字才準
    await __t.until(() => row() && row().querySelectorAll('.rl-strip img').length >= 10, 30000);
    const a = see();
    row().querySelectorAll('.rl-sets button')[1].click(); await __t.until(() => /沒有存完整/.test(row().textContent), 15000); const b = see();
    row().querySelectorAll('.rl-sets button')[0].click(); await __t.until(() => row().querySelectorAll('.rl-strip img').length >= 10, 30000); const c = see();
    /* 「刪掉」：伺服器不給刪的時候寫原因、可以再按；刪掉以後這一列只剩放得出來的那一組 */
    row().querySelectorAll('.rl-sets button')[1].click(); await __t.until(() => row().querySelector('.cut-del'), 15000);
    const real = window.fetch; window.fetch = (url, o) => (o && o.method === 'DELETE' ? Promise.resolve(new Response(JSON.stringify({ error: { code: 'permission-denied', message: '這段影片放得出來，只有本人可以刪。' } }), { status: 403, headers: { 'content-type': 'application/json' } })) : real(url, o));
    row().querySelector('.cut-del').click(); await __t.until(() => /沒有刪掉/.test(__t.lastToast()), 10000); window.fetch = real;
    const no = { toast: __t.lastToast(), ...see(), file: (await fetch(svApi(u, 'rcv1'), { method: 'HEAD' })).status };
    row().querySelector('.cut-del').click(); await __t.until(() => row().querySelectorAll('.rl-sets button').length === 1 && row().querySelectorAll('.rl-strip img').length >= 10, 30000);
    const vs = cloud.cache.get(u).videos, yes = { toast: __t.lastToast(), ...see(), file: (await fetch(svApi(u, 'rcv1'), { method: 'HEAD' })).status, has: vs.has('rcv1'), dead: vs.dead.has('rcv1') };
    /* 學生的紀錄還指著那一段（他的裝置還沒同步）：重新打開，不會寫「找不到影片檔」 */
    cloud.cache.delete(u); await openPerson(u); await __day(u, d); await __pick(); await __t.until(() => row() && row().querySelectorAll('.rl-strip img').length >= 10, 30000);
    const again = { ...see(), ref: cloud.cache.get(u).logs.get('rc-log1').items[0].sets.map(x => x.videoId || '').join() };
    return { a, b, c, no, yes, again };
  }, uidS, DAY);
  check('W27 the set picked by default (the heaviest) is a recording of which only the end is left: the row starts on the set that plays, still ticked; picking the broken set oneself shows "沒有存完整" with 刪掉 (an unlit window, no time row, nothing to retry, cannot be ticked, the set button not faded); back on the good set it is ticked again',
    r && r27.a.sets.join() === '第 2 組,第 3 組' && r27.a.sel === 0 && r27.a.on && !r27.a.dis && !r27.a.off && !r27.a.cut && !r27.a.text && r27.b.sel === 1 && r27.b.text === '這一段錄影沒有存完整，放不出來' && r27.b.del === '刪掉' && r27.b.cut && r27.b.cam && r27.b.time && !r27.b.off
    && !r27.b.retry && !r27.b.on && r27.b.dis && r27.c.sel === 0 && r27.c.on && !r27.c.dis && !r27.c.off && !r27.c.cut && !r27.c.del && !r27.c.time, { a: r27.a, b: r27.b, c: r27.c });
  check('W28 刪掉 on the coach\'s side: when the server refuses, the reason is shown and nothing changes (the button can be pressed again); when it works the clip is gone from the cloud and from the row, which is back on the set that plays, ticked',
    /^沒有刪掉（這段影片放得出來，只有本人可以刪。/.test(r27.no.toast) && r27.no.cut && r27.no.del === '刪掉' && r27.no.file === 200 && r27.yes.toast === '影片已刪除' && r27.yes.sets.join() === '第 2 組' && r27.yes.on && !r27.yes.dis && !r27.yes.cut && !r27.yes.off
    && r27.yes.file === 404 && !r27.yes.has && r27.yes.dead, { no: r27.no, yes: r27.yes });
  check('W29 …the student\'s record still points at it until their device syncs: opened again, the row has only the set that plays and does not say a file is missing',
    r27.again.sets.join() === '第 2 組' && r27.again.on && !r27.again.miss && /rcv1/.test(r27.again.ref), r27.again);
  await shut();
  r = await S.ev(async () => { const had = S.videos.has('rcv1'); await __sync(); const it = S.logs.get('rc-log1').items[0]; await __sync(); return { had, has: S.videos.has('rcv1'), sets: it.sets.map(x => x.videoId || '').join(), ids: (it.videoIds || []).join(), blob: !!(await DB.get('blobs', 'rcv1')) }; });
  const r30 = await C.ev(async u => { cloud.cache.delete(u); await openPerson(u); return cloud.cache.get(u).logs.get('rc-log1').items[0].sets.map(x => x.videoId || '').join(); }, uidS);
  check('W30 …when the student\'s device syncs, that clip goes from it and the record no longer points at it (the other clip stays); the coach then sees the record without it',
    r.had && !r.has && r.sets === ',rcv5,' && r.ids === 'rcv5' && !r.blob && r30 === ',rcv5,', { r, r30 });
  r = await C.ev(async () => { const n = navigator; n.canShare = () => true; let shared = 0; n.share = async () => { shared++; }; const out = { blob: new Blob(['x'], { type: 'video/mp4' }), mime: 'video/mp4', shots: [], duration: 3 };
    reelDone(ymd(), [], out, {}, statsState.who); await __t.frames(3); const bs = [...__t.modal().querySelectorAll('.modal-foot button')], rc = bs.map(b => b.getBoundingClientRect()); __t.find('分享', __t.modal()).click(); await __t.frames(2);
    return { t: bs.map(b => b.textContent), eq: rc.every(x => Math.abs(x.width - rc[0].width) < 1 && Math.abs(x.top - rc[0].top) < 1), shared }; });
  check('W26 the coach can share the finished video too (four buttons of one width in a row)', r.t.join() === '重做,存到這台裝置,分享,傳給阿寶' && r.eq && r.shared === 1, r);
  await C.shot(`${OUT}/share-1280.png`); await shut();
  r = await C.ev(() => { wholeClear(); return wholes.size; });
  check('W7 changing accounts keeps none of the clips', r === 0, r);
  const errs = [...C.errs, ...S.errs, ...F.errs].filter(e => !/permission|Failed to load resource|404|503|507|影片載入失敗|離開了這個畫面|沒有錄出影片|雲端的影片空間滿了|QuotaExceeded|DOMException: full/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, S, F]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

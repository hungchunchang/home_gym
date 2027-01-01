// 教練替學生做當日影片（D52）：接本機的後端（server/dev.mjs，資料庫和影片都是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的。
// 王教練看阿寶某一天：「做成阿寶的當日影片」，素材是阿寶自己錄、已經上雲端的影片和教練傳給這次的影片；做好「傳給阿寶」，
// 放在教練的雲端空間、文件在阿寶底下（kind: reel）；阿寶那一天最上面看得到「王教練做的當日影片」、放得出來、刪不掉；家人看不到；教練刪得掉。
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_reelcoach');
const PORT = +(process.env.CF_PORT || 9741), SITE = DEPLOY_DIR;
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
  const srv = [await front(SITE, be.url), await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'rcC', { plans: 0, w: 1280, h: 900 });   // 王教練
  const S = await open(srv[1].url + '/', 'rcS', { plans: 0, w: 1280, h: 900 });   // 學生阿寶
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
    await __sync(); return put.ok ? date : null;
  });
  check('R0 setup: the student\'s video is in the cloud', !!DAY, DAY);
  for (const p of [C, S, F]) await p.ev(async () => { await cloudPeople(); await __settle(); });

  // ---------- 1 教練：先傳一段影片給椅子深蹲第 1 組，再看那一天 ----------
  let r = await C.ev(async (u, d) => {
    await openPerson(u); await __day(u, d);
    const f = await __mkfile(5, 30), room = coachRoomOf(u), log = DS.logs.get('rc-log1'), it = log.items[1];
    const v = await coachSend(u, room, log, it, f, { thumb: null, duration: 5 }, 1); cloud.cache.get(u).coachv.set(v.id, v); refresh(); await __t.quiet(); await __t.frames(2);
    return __head(); }, uidS, DAY);
  check('R1 the coach\'s view of the student\'s day: 幫阿寶記訓練 | 做成阿寶的當日影片, the same width; no own 做成當日影片, no day-video card yet',
    r.cl.join('|') === '幫阿寶記訓練|做成阿寶的當日影片' && r.clEq && r.go.length === 0 && r.cards.length === 0, r);
  const rf = await F.ev(async (u, d) => { await openPerson(u); await __day(u, d); return __head(); }, uidS, DAY);
  check('R2 family looking at the same day has no day-video button', rf.cl.length === 0 && rf.go.length === 0 && rf.cards.length === 0, rf);

  // ---------- 2 挑片段 ----------
  r = await C.ev(async () => {
    await __t.click('做成阿寶的當日影片'); await __t.until(() => __t.modal() && __t.modal().querySelectorAll('.rl-row').length && [...__t.modal().querySelectorAll('.rl-strip.full')].length >= 2, 30000); await __t.frames(2);
    const m = __t.modal();
    return { title: m.querySelector('h2').textContent, rows: [...m.querySelectorAll('.rl-row')].map(x => ({ name: x.querySelector('h3').textContent, sets: [...x.querySelectorAll('.rl-sets button')].map(b => [...b.children].map(s => s.textContent).join('/')), on: x.querySelector('input[type=checkbox]').checked,
      pic: x.classList.contains('pic'), wait: (x.querySelector('.rl-wait') || {}).textContent || null })) };
  });
  check('R3 the picker is titled 阿寶的當日影片 and has the student\'s own clip (第 3 組, 10 kg) and the coach\'s clip (王教練錄的 / 第 1 組)',
    r.title === '阿寶的當日影片' && r.rows.length === 3 && r.rows[0].name === '啞鈴肩推' && r.rows[0].sets.join() === '第 3 組/10 公斤 × 8 下' && r.rows[1].name === '椅子深蹲' && r.rows[1].sets.join() === '王教練錄的/第 1 組' && r.rows[0].on && r.rows[1].on, r);
  check('R3b an exercise whose clip is still only on the student\'s device is a demo-photo row, unticked, saying the video is not in the cloud yet',
    r.rows[2] && r.rows[2].name === '坐姿划船' && r.rows[2].pic && !r.rows[2].on && r.rows[2].wait === '影片還在阿寶的裝置上，還沒傳上雲端', r.rows[2]);

  // ---------- 3 做好 → 傳給阿寶 ----------
  r = await C.ev(async () => {
    await __t.click('做成影片', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelector('.rl-done video'), 60000); await __t.frames(2);
    const m = __t.modal(), v = m.querySelector('.rl-done video'), bs = [...m.querySelectorAll('.modal-foot button')], rc = b => b.getBoundingClientRect();
    await __t.until(() => v.videoWidth > 0, 8000);
    const out = { title: m.querySelector('h2').textContent, btns: bs.map(b => b.textContent), eq: bs.every(b => Math.abs(rc(b).width - rc(bs[0]).width) < 1 && Math.abs(rc(b).top - rc(bs[0]).top) < 1), w: v.videoWidth, h: v.videoHeight, shots: m.querySelectorAll('.rl-story button').length };
    await __t.click('傳給阿寶', m); await __t.until(() => !__t.modal(), 30000); await __t.quiet(); await __t.frames(2);
    return { ...out, toast: __t.lastToast(), head: __head() };
  });
  const keys = be.r2.keys().filter(k => k.startsWith(`u/${uidC}/cv/${uidS}/`)), docs = await be.admin(`users/${uidS}/coachv`);
  const reel = docs.map(x => ({ id: x.id, ...x.data, d: JSON.parse(x.data.d) })).find(x => x.d.kind === 'reel');
  check('R4 done window: 阿寶的當日影片, a 720×1280 video with four pictures (opening, two clips, ending), 重做 | 存到這台裝置 | 分享 | 傳給阿寶 the same width on one row',
    r.title === '阿寶的當日影片' && r.w === 720 && r.h === 1280 && r.shots === 4 && r.btns.join('|') === '重做|存到這台裝置|分享|傳給阿寶' && r.eq, r);
  check('R5 sending stores the video in the coach\'s folder and a reel document on the student (that day, no exercise, a thumbnail, its length)',
    r.toast === '已傳給阿寶' && keys.length === 2 && docs.length === 2 && reel && reel.from === uidC && reel.room === 'r1' && reel.d.date === DAY && reel.d.exerciseId === '' && /^data:image\/jpeg/.test(reel.d.thumb || '') && reel.d.durationSec >= 12 && reel.d.durationSec <= 15,
    { toast: r.toast, keys, reel: reel && { ...reel, d: { ...reel.d, thumb: (reel.d.thumb || '').length } } });
  check('R6 the coach sees 王教練做的當日影片 at the top of that day at once, with its picture', r.head.cards.join() === '王教練做的當日影片' && r.head.cardImg === 1, r.head);
  r = await C.ev(async () => { document.querySelectorAll('.rdone-it')[1].click(); await __t.frames(3);
    const s = [...document.querySelectorAll('.rpanel-scroll .rsec')].find(x => x.querySelector('h3').textContent === '教練的影片'); return s ? s.querySelectorAll('.nt-rpi').length : null; });
  check('R7 the day video is not listed under one exercise\'s 教練的影片 (椅子深蹲 still has just the one clip)', r === 1, r);

  // ---------- 4 阿寶看得到、放得出來、刪不掉；家人拿不到 ----------
  r = await S.ev(async d => { await __sync(); await __day(null, d); const head = __head();
    document.querySelector('.rl-card').click(); await __t.until(() => __t.modal() && __t.modal().querySelector('video').getAttribute('src'), 10000); await __t.frames(2);
    const m = __t.modal(), out = { from: [...wholes.keys()], head, title: m.querySelector('h2').textContent, foot: m.querySelectorAll('.modal-foot button').length, src: m.querySelector('video').getAttribute('src') };
    out.play = await __play(out.src); m.querySelector('.modal-x').click(); await __t.frames(2);
    return out; }, DAY);
  check('R8 after syncing, the student\'s day shows 王教練做的當日影片 under the heading', r.head.cards.join() === '王教練做的當日影片' && r.head.cardImg === 1, r.head);
  check('R9 the student plays it from the cloud (720×1280) in a window titled 當日影片｜date with no 刪除', /^當日影片｜/.test(r.title) && r.foot === 0 && /^blob:/.test(r.src || '') && r.from.some(u => u.startsWith('/api/coachv/')) && r.play.ok === true && r.play.w === 720 && r.play.h === 1280, r);
  r = await F.ev(async (u, id) => ({ file: await fetch(cvApi(u, id)).then(x => x.status) }), uidS, reel.id);
  check('R10 family gets "no such video" for the file', r.file === 404, r);

  // ---------- 5 教練刪掉 ----------
  await C.ev(async () => { refresh(); await __t.quiet(); await __t.frames(2); });
  await C.shot(`${OUT}/coach.png`); await S.shot(`${OUT}/student.png`);
  r = await C.ev(async () => { document.querySelector('.rl-card').click(); await __t.until(() => __t.modal()); await __t.frames(2);
    const foot = [...__t.modal().querySelectorAll('.modal-foot button')].map(b => b.textContent); await __t.click('刪除', __t.modal());
    await __t.until(() => __t.modal() && __t.modal().querySelector('h2').textContent === '刪除這段影片？'); await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 8000); await __t.quiet(); await __t.frames(2);
    return { foot, head: __head() }; });
  const docs2 = await be.admin(`users/${uidS}/coachv`), keys2 = be.r2.keys().filter(k => k.includes('/cv/') && !k.startsWith('cut/'));   // cut/…：找到的那幾秒（跟著影片，影片刪了才刪）
  check('R11 the coach deletes it from its window: the file and document are gone, the card too', r.foot.join('|') === '刪除' && docs2.length === 1 && keys2.length === 1 && r.head.cards.length === 0, { r, docs2: docs2.length, keys2 });

  const errs = [...C.errs, ...S.errs, ...F.errs].filter(e => !/permission|Failed to load resource|404/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, S, F]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

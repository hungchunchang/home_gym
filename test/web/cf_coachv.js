// 教練傳影片到學生的紀錄（D47）：接本機的後端（server/dev.mjs，資料庫和影片都是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的。
// 教練（王教練）看學生（阿寶）某一天的紀錄、選一個動作，傳一段直式影片（第 2 組）；阿寶自己的紀錄看得到、放得出來；
// 阿寶的家人看不到；阿寶刪不掉；教練刪掉之後阿寶那邊也沒了。另外看影片縮圖一律完整顯示（直式不裁切）。
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_coachv');
const PORT = +(process.env.CF_PORT || 9671), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const HELP = () => {
  window.__sync = async () => { while (cloud.busy) await cloud.busy; await cloudSync(); await window.__settle(); };   // 正在跑的那一次可能已經拿過了：等它做完再真的跑一次（lib/env.js 同一個）
  window.__settle = async () => { await __t.quiet(); for (let i = 0; i < 600; i++) { if (cloud.state !== 'loading' && !cloud.busy && (cloud.state !== 'in' || !cloud.member || !cloud.sync || cloud.dirty.size === 0)) break; await __t.sleep(50); }
    for (let i = 0; i < 1400 && cloud.state === 'in' && cloud.member && (cloud.err || cloud.busy || (cloud.sync && (!cloud.lastSync || cloud.dirty.size))); i++) await __t.sleep(50);
    await __t.quiet(); };
  window.__signIn = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('login ' + r.status);
    const me = await cloudHello(); await cloudEnter(cloudUserOf(me.user)); await window.__settle(); };
  window.__toasts = window.__toasts || []; const t0 = window.toast; window.toast = (msg, ...a) => { window.__toasts.push(String(msg)); return t0(msg, ...a); };
  // 錄一段直式（90×160）、真的放得出來的影片
  window.__mkfile = async () => {
    const c = document.createElement('canvas'); c.width = 90; c.height = 160; const g = c.getContext('2d'); let n = 0;
    const t = setInterval(() => { g.fillStyle = n++ % 2 ? '#135' : '#531'; g.fillRect(0, 0, 90, 160); }, 40);
    const rec = new MediaRecorder(c.captureStream(15)); const parts = []; rec.ondataavailable = e => parts.push(e.data);
    const done = new Promise(r => { rec.onstop = r; }); rec.start(); await new Promise(r => setTimeout(r, 700)); rec.stop(); await done; clearInterval(t);
    return new File(parts, 'clip.webm', { type: (rec.mimeType || 'video/webm').split(';')[0] });
  };
  window.__play = async src => { const v = document.createElement('video'); v.muted = true; v.preload = 'auto'; v.src = src; document.body.append(v);
    const ok = await new Promise(r => { v.onloadeddata = () => r(true); v.onerror = () => r(false); setTimeout(() => r(null), 10000); });
    const out = { ok, w: v.videoWidth, h: v.videoHeight }; v.remove(); return out; };
  // 紀錄頁：看 who 的那一天（who 是 null 就是自己），選第一個動作
  window.__day = async (who, date) => {
    Object.assign(statsState, { who, tab: 'today', unit: 'ex', last: 'today', sub: date, day: date, pick: 0, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false });
    if (location.hash !== '#/stats') await __t.go('#/stats'); else refresh();
    await __t.until(() => document.querySelector('.rpanel-top h2')); await __t.frames(2);
  };
  window.__sec = () => { const s = [...document.querySelectorAll('.rpanel-scroll .rsec')].find(x => x.querySelector('h3').textContent === '教練的影片'); if (!s) return null;
    const bs = [...s.querySelectorAll('.cv-btns button')], r = b => b.getBoundingClientRect();
    return { rows: [...s.querySelectorAll('.nt-rpi')].map(x => (x.querySelector('.nt-rpw') || {}).textContent || ''), thumbs: s.querySelectorAll('.nt-th img').length, btns: bs.map(b => b.textContent),
      eqW: bs.length === 2 && Math.abs(r(bs[0]).width - r(bs[1]).width) < 1 && Math.abs(r(bs[0]).top - r(bs[1]).top) < 1, fit: (s.querySelector('.nt-th img') && getComputedStyle(s.querySelector('.nt-th img')).objectFit) || null,
      after: (s.previousElementSibling && s.previousElementSibling.querySelector('h3') || {}).textContent || null };
  };
};
(async () => {
  const be = await backend(PORT);
  const srv = [await front(SITE, be.url), await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'cvC', { plans: 0, w: 1280, h: 900 });   // 王教練
  const S = await open(srv[1].url + '/', 'cvS', { plans: 0, w: 1280, h: 900 });   // 學生阿寶
  const F = await open(srv[2].url + '/', 'cvF', { plans: 0, w: 1280, h: 900 });   // 阿寶的家人
  for (const p of [C, S, F]) { await p.ev(HELP); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練'));
  await S.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  await F.ev(() => __signIn('f1', 'mom@example.com', '阿寶媽'));
  const uidC = await C.ev(() => cloud.user.uid), uidS = await S.ev(() => cloud.user.uid), uidF = await F.ev(() => cloud.user.uid);
  await be.put(`users/${uidS}/fam/${uidF}`, { inv: 'e1' }); await be.put(`users/${uidF}/fam/${uidS}`, { inv: 'e1' });
  // 教練開教室、邀請，阿寶自己加入
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '王教練', open: true, invited: ['bao@example.com'], members: [] }); });
  await S.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('bao@example.com') }); });
  // 阿寶的一次訓練：椅子深蹲三組
  const DAY = await S.ev(async () => {
    const date = ymd(addDays(new Date(), -1)), at = date + 'T04:00:00.000Z';
    const ex = { id: 'cv-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at };
    const set = { startedAt: at, endedAt: at, elapsedSec: 0, reps: 10, durationSec: null, weightKg: 0 };
    const item = { exerciseId: ex.id, name: ex.name, bodyParts: ex.bodyParts.slice(), planned: { sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0,
      startedAt: at, endedAt: at, done: true, skipped: false, sets: [set, set, set], note: '', videoIds: [] };
    const log = { id: 'cv-log1', planId: null, sessionId: null, planTitle: '', sessionTitle: '下肢', date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items: [item] };
    S.exercises.set(ex.id, ex); await persist('exercises', ex); S.logs.set(log.id, log); await persist('logs', log);
    await __sync(); return date;
  });
  for (const p of [C, S, F]) await p.ev(async () => { await cloudPeople(); await __settle(); });

  // ---------- 1 教練看阿寶的那一天 ----------
  let r = await C.ev(async (u, d) => { await openPerson(u); await __day(u, d); return { who: statsState.who, h2: document.querySelector('.rpanel-top h2').textContent, sec: __sec() }; }, uidS, DAY);
  check('CV1 the coach opens the student\'s day: under 做了幾下 there is 教練的影片 with 錄影 | 上傳影片, the two buttons the same width on one row, no videos yet',
    r.who === uidS && r.h2 === '椅子深蹲' && r.sec && r.sec.after === '做了幾下' && r.sec.rows.length === 0 && r.sec.btns.join('|') === '錄影|上傳影片' && r.sec.eqW, r);
  r = await F.ev(async (u, d) => { await openPerson(u); await __day(u, d); return { who: statsState.who, sec: __sec() }; }, uidS, DAY);
  check('CV2 family looking at the same day sees no 教練的影片 section (not the student\'s coach)', r.who === uidS && r.sec === null, r);
  r = await S.ev(async d => { await __day(null, d); return __sec(); }, DAY);
  check('CV3 the student\'s own day has no 教練的影片 section while nothing was sent', r === null, r);

  // ---------- 2 傳一段直式影片（第 2 組） ----------
  r = await C.ev(async u => {
    const f = await __mkfile(), room = coachRoomOf(u), log = DS.logs.get('cv-log1'), it = log.items[0];
    openCoachSend(u, room, log, it, false, f);
    await __t.until(() => __t.modal() && __t.modal().querySelector('select'), 15000); await __t.frames(2);
    const m = __t.modal(), sel = m.querySelector('select'), bs = [...m.querySelectorAll('.modal-foot button')], rc = b => b.getBoundingClientRect(), v = m.querySelector('video.cv-prev');
    await __t.until(() => v.videoWidth > 0, 5000);
    const out = { title: m.querySelector('h2').textContent, opts: [...sel.options].map(o => o.textContent), btns: bs.map(b => b.textContent), eqW: Math.abs(rc(bs[0]).width - rc(bs[1]).width) < 1, fit: getComputedStyle(v).objectFit, vw: v.videoWidth, vh: v.videoHeight };
    sel.value = '2'; sel.dispatchEvent(new Event('change'));
    await __t.click('傳給阿寶', m); await __t.until(() => !__t.modal(), 15000); await __t.quiet();
    out.toast = __t.lastToast(); out.sec = __sec(); return out;
  }, uidS);
  const keys = be.r2.keys().filter(k => k.startsWith(`u/${uidC}/cv/${uidS}/`)), docs = await be.admin(`users/${uidS}/coachv`);
  const d0 = docs[0] && JSON.parse(docs[0].data.d);
  check('CV4 the send window: 傳給阿寶 as its title, a preview showing the whole portrait frame (object-fit: contain), 第幾組 with 整個動作 and the three sets, 取消 | 傳給阿寶 the same width',
    r.title === '傳給阿寶' && r.fit === 'contain' && r.vw === 90 && r.vh === 160 && r.opts.join('|') === '整個動作|第 1 組|第 2 組|第 3 組' && r.btns.join('|') === '取消|傳給阿寶' && r.eqW, r);
  check('CV5 sending stores the file in the coach\'s folder and one document on the student (from the coach, the room, that day, that exercise, set 2, a small thumbnail)',
    r.toast === '已傳給阿寶' && keys.length === 1 && docs.length === 1 && docs[0].data.from === uidC && docs[0].data.fromName === '王教練' && docs[0].data.room === 'r1'
    && d0.date === DAY && d0.exerciseId === 'cv-squat' && d0.set === 2 && d0.logId === 'cv-log1' && /^data:image\/jpeg/.test(d0.thumb || '') && docs[0].data.d.length < 150000, { toast: r.toast, keys, doc: docs[0] && { ...docs[0].data, d: d0 && { ...d0, thumb: (d0.thumb || '').length } } });
  check('CV6 the coach sees it at once under 教練的影片: 第 2 組 with a thumbnail shown whole (contain), buttons still there', r.sec && r.sec.rows.join('|') === '第 2 組' && r.sec.thumbs === 1 && r.sec.fit === 'contain' && r.sec.btns.length === 2, r.sec);

  // ---------- 3 阿寶自己看得到、放得出來；家人拿不到 ----------
  r = await S.ev(async d => { await __sync(); await __day(null, d); const v = [...cloud.coachv.values()][0];
    const sec = __sec(); const btn = document.querySelector('.rpanel-scroll .nt-th'); btn.click(); await __t.until(() => __t.modal() && __t.modal().querySelector('video').getAttribute('src'), 10000); await __t.frames(2);
    const m = __t.modal(), out = { from: [...wholes.keys()], sec, n: cloud.coachv.size, play: await __play(cvApi(v.stu, v.id)), title: m.querySelector('h2').textContent, foot: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent), src: m.querySelector('video').getAttribute('src') };
    m.querySelector('.modal-x').click(); await __t.frames(2);
    const del = await fetch(cvApi(v.stu, v.id), { method: 'DELETE' }).then(x => x.status), still = await fetch(cvApi(v.stu, v.id)).then(x => x.status);
    let gone; try { const { doc, deleteDoc } = cloud.fb; await deleteDoc(doc(cloud.db, 'users', cloud.user.uid, 'coachv', v.id)); gone = 'allowed'; } catch (e) { gone = e.code || String(e); }
    return { ...out, del, still, gone }; }, DAY);
  check('CV7 after syncing, the student\'s own day shows 王教練・第 2 組 under 做了幾下, with no buttons', r.n === 1 && r.sec && r.sec.rows.join('|') === '王教練・第 2 組' && r.sec.btns.length === 0 && r.sec.after === '做了幾下', r.sec);
  check('CV8 the student plays it from the cloud (portrait 90×160), in a window with no 刪除; the student cannot delete the file or the document', r.play.ok === true && r.play.w === 90 && r.play.h === 160 && r.foot.length === 0 && /^blob:/.test(r.src || '') && r.from.some(u => u.startsWith('/api/coachv/')) && r.still === 200 && r.gone === 'permission-denied', r);
  const vid = docs[0].id;
  r = await F.ev(async (u, id) => { let meta; try { const { doc, getDoc } = cloud.fb; await getDoc(doc(cloud.db, 'users', u, 'coachv', id)); meta = 'allowed'; } catch (e) { meta = e.code || String(e); }
    return { file: await fetch(cvApi(u, id)).then(x => x.status), meta, cache: (cloud.cache.get(u) || {}).coachv ? cloud.cache.get(u).coachv.size : null }; }, uidS, vid);
  check('CV9 family gets "no such video" for the file, is refused the document, and loaded none with the student\'s records', r.file === 404 && r.meta === 'permission-denied' && r.cache === 0, r);

  // ---------- 4 教練刪掉 ----------
  r = await C.ev(async () => { document.querySelector('.rpanel-scroll .nt-th').click(); await __t.until(() => __t.modal()); await __t.frames(2);
    const foot = [...__t.modal().querySelectorAll('.modal-foot button')].map(b => b.textContent); await __t.click('刪除', __t.modal());
    await __t.until(() => __t.modal() && __t.modal().querySelector('h2').textContent === '刪除這段影片？'); const msg = __t.modal().querySelector('.modal-msg').textContent;
    await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 8000); await __t.quiet(); return { foot, msg, sec: __sec() }; });
  const keys2 = be.r2.keys().filter(k => k.includes('/cv/')), docs2 = await be.admin(`users/${uidS}/coachv`);
  check('CV10 the coach\'s play window has 刪除; confirming (「阿寶那邊也會看不到。」) removes the file and the document; the section is back to just the buttons',
    r.foot.join('|') === '刪除' && r.msg === '阿寶那邊也會看不到。' && keys2.length === 0 && docs2.length === 0 && r.sec && r.sec.rows.length === 0 && r.sec.btns.length === 2, { r, keys2, docs2: docs2.length });
  r = await S.ev(async d => { await __sync(); await __day(null, d); return { n: cloud.coachv.size, sec: __sec() }; }, DAY);
  check('CV11 after syncing the student no longer has it', r.n === 0 && r.sec === null, r);

  // ---------- 5 縮圖：直式的整張看得到 ----------
  r = await S.ev(() => { const st = sel => { const d = document.createElement('div'); d.innerHTML = sel; document.body.append(d); const img = d.querySelector('img'); const v = getComputedStyle(img).objectFit; d.remove(); return v; };
    return ['<div class="thumb"><img></div>', '<button class="nt-th"><img></button>', '<div class="rrefl-th"><img></div>', '<div class="hx-thumb"><img></div>', '<div class="dm-ot dark"><img></div>', '<button class="exd-tb"><img></button>'].map(st); });
  check('CV12 every video thumbnail shows the whole frame (object-fit: contain), so a portrait video is not zoomed and cropped', r.every(x => x === 'contain'), r);

  for (const [p, n] of [[C, 'coach'], [S, 'student']]) await p.shot(`${OUT}/${n}.png`);
  const errs = [...C.errs, ...S.errs, ...F.errs].filter(e => !/permission|Failed to load resource|404/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, S, F]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

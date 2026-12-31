// 教練遠端檢查動作（D50）：接本機的後端（server/dev.mjs，資料庫和影片都是這一次新開的暫存檔），帳號和資料都是假的；瀏覽器是靜音的。
// 阿寶自己錄了第 1 組的影片、寫了一則筆記；教練（王教練）看阿寶那一天：筆記裡看得到阿寶錄的影片（放得出來）、每一則都標是誰寫的；
// 教練寫一則筆記（第 2 組），阿寶看得到、標教練的名字、刪不掉；阿寶的家人看不到教練的筆記、拿不到影片；教練改、刪。
const { open } = require('./lib/cdp.js'); const { backend, front } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_cnotes');
const PORT = +(process.env.CF_PORT || 9671), SITE = DEPLOY_DIR;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const HELP = () => {
  window.__bell = async () => { const b = [...document.querySelectorAll('.bell-b')].find(x => x.offsetParent); if (b && b.getAttribute('aria-expanded') !== 'true') { b.click(); await __t.frames(); } return !!b; };   // 打開右上角的通知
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
  window.__day = async (who, date) => {
    Object.assign(statsState, { who, tab: 'today', unit: 'ex', last: 'today', sub: date, day: date, pick: 0, week: null, month: null, year: null, ym: null, exId: null, detail: false, list: false });
    if (location.hash !== '#/stats') await __t.go('#/stats'); else refresh();
    await __t.until(() => document.querySelector('.rpanel-top h2')); await __t.frames(2);
  };
  // 「筆記」那一段：每一則的標籤（誰・第幾組）、文字、影片縮圖幾個、按鈕
  window.__notes = () => { const s = [...document.querySelectorAll('.rpanel-scroll .rsec')].find(x => /筆記$/.test(x.querySelector('h3').textContent)); if (!s) return null;
    return { title: s.querySelector('h3').textContent, rows: [...s.querySelectorAll('.nt-rpi')].map(x => [(x.querySelector('.nt-rpw') || {}).textContent || '', (x.querySelector('p') || {}).textContent || (x.querySelector('.nt-th') ? 'video' : '')]),
      edits: s.querySelectorAll('.cn-edit').length, btns: [...s.querySelectorAll('.cv-btns button')].map(b => b.textContent) }; };
};
(async () => {
  const be = await backend(PORT);
  const srv = [await front(SITE, be.url), await front(SITE, be.url), await front(SITE, be.url)];
  const C = await open(srv[0].url + '/', 'cnC', { plans: 0, w: 1280, h: 900 });   // 王教練
  const S = await open(srv[1].url + '/', 'cnS', { plans: 0, w: 1280, h: 900 });   // 學生阿寶
  const F = await open(srv[2].url + '/', 'cnF', { plans: 0, w: 1280, h: 900 });   // 阿寶的家人
  for (const p of [C, S, F]) { await p.ev(HELP); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練'));
  await S.ev(() => __signIn('s1', 'bao@example.com', '阿寶'));
  await F.ev(() => __signIn('f1', 'mom@example.com', '阿寶媽'));
  const uidC = await C.ev(() => cloud.user.uid), uidS = await S.ev(() => cloud.user.uid), uidF = await F.ev(() => cloud.user.uid);
  await be.put(`users/${uidS}/fam/${uidF}`, { inv: 'e1' }); await be.put(`users/${uidF}/fam/${uidS}`, { inv: 'e1' });
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '王教練', open: false, invited: ['bao@example.com'], members: [] }); });
  await S.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('bao@example.com') }); });
  // 阿寶的一次訓練：椅子深蹲三組，第 1 組錄了影片（傳上雲端），另外寫了一則筆記
  const DAY = await S.ev(async () => {
    const date = ymd(addDays(new Date(), -1)), at = date + 'T04:00:00.000Z';
    const ex = { id: 'cn-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at };
    const set = k => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: 10, durationSec: null, weightKg: 0, ...(k ? { videoId: 'cnv1' } : {}) });
    const item = { exerciseId: ex.id, name: ex.name, bodyParts: ex.bodyParts.slice(), planned: { sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0,
      startedAt: at, endedAt: at, done: true, skipped: false, sets: [set(1), set(), set()], note: '', videoIds: ['cnv1'] };
    const log = { id: 'cn-log1', planId: null, sessionId: null, planTitle: '', sessionTitle: '下肢', date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items: [item] };
    S.exercises.set(ex.id, ex); await persist('exercises', ex); S.logs.set(log.id, log); await persist('logs', log);
    const n = { id: 'cn-note1', exerciseId: ex.id, date, at: date + 'T05:00:00.000Z', text: '大腿很酸' }; S.notes.set(n.id, n); await persist('notes', n);
    const f = await __mkfile(); const put = await fetch(vidApi('cnv1'), { method: 'PUT', headers: { 'content-type': f.type }, body: f });
    const v = { id: 'cnv1', exerciseId: ex.id, logId: log.id, recordedAt: at, durationSec: 1, thumb: null, mime: f.type, size: f.size, cloud: true, source: 'record' };
    const { doc, setDoc, serverTimestamp } = cloud.fb; await setDoc(doc(cloud.db, 'users', cloud.user.uid, 'videos', 'cnv1'), { id: 'cnv1', d: JSON.stringify(v), _u: Date.now(), _s: serverTimestamp() });
    await __sync(); return put.ok ? date : null;
  });
  check('CN0 setup: the student\'s video is in the cloud', !!DAY, DAY);
  for (const p of [C, S, F]) await p.ev(async () => { await cloudPeople(); await __settle(); });

  // ---------- 1 教練看阿寶的那一天：阿寶錄的影片、阿寶的筆記，都標「阿寶」；「寫筆記」 ----------
  let r = await C.ev(async (u, d) => { await openPerson(u); await __day(u, d); const n = __notes(); const play = await __play(svApi(u, 'cnv1'));
    const mark = !!document.querySelector('.rdone-it.sel .rvid-mark'), top = document.querySelector('.rpanel-scroll > .cv-btns:first-child').textContent; return { n, play, mark, top }; }, uidS, DAY);
  check('CN1 the coach opens the student\'s day: 影片和筆記 lists the student\'s own set-1 video (阿寶・第 1 組) and note (阿寶), with 寫筆記給阿寶 on top; the ball has the video mark',
    r.n && r.n.title === '影片和筆記' && JSON.stringify(r.n.rows) === JSON.stringify([['阿寶・第 1 組', 'video'], ['阿寶', '大腿很酸']]) && r.top === '寫筆記給阿寶' && r.mark, r);
  check('CN2 the coach plays the student\'s video from the cloud (/api/sv/)', r.play.ok === true && r.play.w === 90 && r.play.h === 160, r.play);
  r = await C.ev(async () => { document.querySelector('.rpanel-scroll .nt-th').click(); await __t.until(() => __t.modal() && __t.modal().querySelector('video').getAttribute('src'), 10000); await __t.frames(2); const m = __t.modal(); const out = { src: m.querySelector('video').getAttribute('src'), from: [...wholes.keys()], foot: m.querySelectorAll('.modal-foot button').length }; m.querySelector('.modal-x').click(); await __t.frames(2); return out; });
  check('CN3 clicking it opens a player with the whole file from /api/sv/, with no delete button', /^blob:/.test(r.src || '') && r.from.some(u => u.startsWith('/api/sv/')) && r.foot === 0, r);

  // ---------- 2 教練寫筆記（第 2 組） ----------
  r = await C.ev(async () => {
    await __t.click('寫筆記給阿寶', document.querySelector('.rpanel-scroll')); await __t.until(() => __t.modal() && __t.modal().querySelector('textarea')); await __t.frames(2);
    const m = __t.modal(), sel = m.querySelector('select'), bs = [...m.querySelectorAll('.modal-foot button')], rc = b => b.getBoundingClientRect();
    const out = { title: m.querySelector('h2').textContent, opts: [...sel.options].map(o => o.textContent), btns: bs.map(b => b.textContent), eqW: Math.abs(rc(bs[0]).width - rc(bs[1]).width) < 1 && Math.abs(rc(bs[0]).top - rc(bs[1]).top) < 1 };
    sel.value = '2'; m.querySelector('textarea').value = '第二組膝蓋往內夾';
    await __t.click('寫給阿寶', m); await __t.until(() => !__t.modal(), 8000); await __t.quiet(); out.toast = __t.lastToast(); out.n = __notes(); return out; });
  const docs = await be.admin(`users/${uidS}/cnotes`), d0 = docs[0] && JSON.parse(docs[0].data.d);
  check('CN4 the write window: 寫筆記給阿寶, 第幾組 with 整個動作 and the three sets, 取消 | 寫給阿寶 the same width on one row',
    r.title === '寫筆記給阿寶' && r.opts.join('|') === '整個動作|第 1 組|第 2 組|第 3 組' && r.btns.join('|') === '取消|寫給阿寶' && r.eqW, r);
  check('CN5 it stores one coach note on the student (from the coach, the room, that day, that exercise, that record, set 2) and shows at once as 王教練・第 2 組, editable',
    r.toast === '已寫給阿寶' && docs.length === 1 && docs[0].data.from === uidC && docs[0].data.fromName === '王教練' && docs[0].data.room === 'r1' && d0.date === DAY && d0.exerciseId === 'cn-squat' && d0.logId === 'cn-log1' && d0.set === 2 && d0.text === '第二組膝蓋往內夾'
    && r.n.rows.some(x => x[0] === '王教練・第 2 組' && x[1] === '第二組膝蓋往內夾') && r.n.edits === 1, { r, docs });

  // ---------- 2b 阿寶的首頁（手機）：點教練的話直接看到那一則；看過之後它留在那個動作下面 ----------
  await S.size(390, 844);
  r = await S.ev(async d => {
    const see = async () => { await __t.until(() => location.hash === '#/stats' && document.querySelector('.rsplit > .rpanel .cn-from'), 6000); await __t.sleep(900); const c = document.querySelector('.rsplit > .rpanel .cn-from'), b = c.getBoundingClientRect(); return { hit: c.classList.contains('hit'), text: c.textContent, inView: b.top >= 0 && b.bottom <= innerHeight }; };
    const day = async x => { homeSel.date = x; if (location.hash === '#/' || !location.hash) refresh(); else await __t.go('#/'); await __t.until(() => document.querySelector('#main .home .hx-row')); await __t.frames(3); };
    const said = () => [...document.querySelectorAll('#main .hx-row .hx-said')].map(x => x.textContent), news = async () => { await __bell(); return [...document.querySelectorAll('.bell-list:not([hidden]) .news-row')].map(x => x.textContent); };
    await commitPlanImport(validatePlan(textPlan('下肢練習\n椅子深蹲 3x10').raw));   // 一份課表都沒有的首頁不列每一天
    await __sync(); await __t.go('#/plans'); await day(d); const o = { news0: await news(), said0: said(), main: document.querySelectorAll('#main .news-row').length };
    document.querySelector('.bell-list:not([hidden]) .news-row').click(); o.a = await see();
    await day(d); o.news1 = await news(); o.said1 = said(); o.over = __t.overflow();
    document.querySelector('#main .hx-said').click(); o.b = await see(); return o; }, DAY);
  check('CN5b a tap on the coach\'s words under the bell shows that very note on the screen, marked for a moment',
    r.news0.length === 1 && /王教練/.test(r.news0[0]) && /第二組膝蓋往內夾/.test(r.news0[0]) && r.main === 0 && r.said0.length === 1 && r.a.hit && r.a.inView && /第二組膝蓋往內夾/.test(r.a.text), r);
  check('CN5c once seen it is gone from the bell but stays under that exercise on that day; a tap there shows the same note again', r.news1.length === 0 && JSON.stringify(r.said1) === JSON.stringify(['王教練第二組膝蓋往內夾']) && r.over <= 0 && r.b.hit && r.b.inView && /第二組膝蓋往內夾/.test(r.b.text), r);

  // ---------- 2c 還沒捲到教練的話就不算看過；動作頁的筆記也列；下次練這個動作，開始之前看得到 ----------
  await S.size(390, 560);
  r = await S.ev(async d => {
    localStorage.removeItem('hgNews:' + cloud.user.uid); const o = { h: innerHeight };
    Object.assign(statsState, { who: null, tab: 'today', unit: 'ex', day: d, pick: 0, jump: false, detail: false, list: false, showEdit: false, dopen: null, dsel: null });
    await __t.go('#/plans'); await __t.go('#/stats'); await __t.until(() => document.querySelector('.rsplit > .rpanel .cn-from')); scrollTo(0, 0); await __t.sleep(1300);
    const c = document.querySelector('.rsplit > .rpanel .cn-from'); o.top = Math.round(c.getBoundingClientRect().top); o.before = coachNews().length;
    c.scrollIntoView({ block: 'center' }); await __t.sleep(300); o.glance = coachNews().length; await __t.sleep(1200); o.after = coachNews().length; return o; }, DAY);
  check('CN5d words that are still below the screen do not count as seen; they do once they have been on the screen for a moment', r.top > r.h && r.before === 1 && r.glance === 1 && r.after === 0, r);
  r = await S.ev(async () => {
    localStorage.removeItem('hgNews:' + cloud.user.uid); exTabNext = 'notes'; await __t.go('#/exercise/cn-squat'); await __t.until(() => document.querySelectorAll('.exn-r').length === 3); const o = { tab: document.querySelector('#ext-notes').textContent };
    o.rows = [...document.querySelectorAll('.exn-r')].map(x => [x.dataset.k, (x.querySelector('.exn-star') || {}).textContent || '', x.querySelector('.exn-rt > span').textContent]);
    const row = [...document.querySelectorAll('.exn-r')].find(x => /第二組膝蓋往內夾/.test(x.textContent)); row.click(); await __t.frames(3);
    o.view = [document.querySelector('.exn-view .nt-text').textContent, document.querySelector('.exn-view .ex-src span').textContent, document.querySelector('.exn-view .ex-links').textContent]; document.querySelector('.exn-view').scrollIntoView({ block: 'center' }); await __t.sleep(1500); o.news = coachNews().length; o.over = __t.overflow();
    document.querySelector('#ext-rec').click(); await __t.frames(2); o.rec = [...document.querySelectorAll('.ex-nb')].map(b => b.getAttribute('aria-label')); return o; });
  check('CN5e the exercise page lists the coach\'s words with the coach\'s name; they can be read but not changed or deleted there, and the record beside them counts them', /3$/.test(r.tab) && r.rows.some(x => x[0] === 'text' && x[1] === '王教練' && x[2] === '第二組膝蓋往內夾') && JSON.stringify(r.view) === JSON.stringify(['第二組膝蓋往內夾', '王教練・第 2 組', '']) && r.news === 0 && r.over <= 0 && r.rec.includes('文字 1'), r);
  await S.size(390, 664);
  r = await S.ev(async () => {
    const p = { id: 'cn-plan', title: '在家練', weekOf: ymd(mondayOf(new Date())), importedAt: nowISO(), notes: '', sessions: [{ id: 's1', title: '訓練', day: '', items: [{ exerciseId: 'cn-squat', sets: 2, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }] }] };
    S.settings.rec = { ...(S.settings.rec || {}), on: false }; S.plans.set(p.id, p); startSession(p, p.sessions[0]); await __t.until(() => /^#\/train\//.test(location.hash) && document.querySelector('.big-btn')); await __t.sleep(400);
    const s = [...document.querySelectorAll('.nt-strip, .nt-in')].filter(x => x.offsetParent), b = document.querySelector('.big-btn').getBoundingClientRect(), o = { said: s.map(x => [x.querySelector('.nt-by') && x.querySelector('.nt-by').textContent, x.querySelector('p').textContent]), btn: b.bottom <= innerHeight, over: __t.overflow() };
    const id = location.hash.split('/')[2]; location.hash = '#/plans'; await __t.quiet(); S.logs.delete(id); await DB.del('logs', id); S.plans.delete(p.id); await DB.del('plans', p.id); await __t.quiet(); return o; });
  check('CN5f the next time that exercise is trained, the coach\'s words (with the name) are on the screen before the set starts', r.said.length === 1 && r.said[0][0] === '王教練' && /第二組膝蓋往內夾/.test(r.said[0][1]) && r.over <= 0, r);
  await S.size(1280, 900);

  // ---------- 3 阿寶看得到、刪不掉 ----------
  r = await S.ev(async d => { await __sync(); await __day(null, d); const n = __notes();
    let gone; try { const { doc, deleteDoc } = cloud.fb; await deleteDoc(doc(cloud.db, 'users', cloud.user.uid, 'cnotes', [...cloud.cnotes.keys()][0])); gone = 'allowed'; } catch (e) { gone = e.code || String(e); }
    return { n, gone }; }, DAY);
  check('CN6 after syncing, the student\'s own day lists 王教練・第 2 組 next to the student\'s own note (阿寶) under 影片和筆記, not editable; the student cannot delete it',
    r.n && r.n.title === '影片和筆記' && r.n.rows.some(x => x[0] === '王教練・第 2 組' && x[1] === '第二組膝蓋往內夾') && r.n.rows.some(x => x[0] === '阿寶' && x[1] === '大腿很酸') && r.n.edits === 0 && r.n.btns.length === 0 && r.gone === 'permission-denied', r);

  // ---------- 4 家人看不到 ----------
  r = await F.ev(async (u, d) => { await openPerson(u); await __day(u, d); const n = __notes(); let list; try { const { collection, getDocs } = cloud.fb; await getDocs(collection(cloud.db, 'users', u, 'cnotes')); list = 'allowed'; } catch (e) { list = e.code || String(e); }
    return { n, list, file: await fetch(svApi(u, 'cnv1')).then(x => x.status) }; }, uidS, DAY);
  check('CN7 family sees the student\'s own note but not the coach\'s note nor the student\'s video, has no 寫筆記, is refused the coach notes, and gets "no such video"',
    r.n && JSON.stringify(r.n.rows) === JSON.stringify([['阿寶', '大腿很酸']]) && r.n.btns.length === 0 && r.list === 'permission-denied' && r.file === 404, r);

  // ---------- 5 教練改、刪 ----------
  r = await C.ev(async () => { document.querySelector('.rpanel-scroll .cn-edit').click(); await __t.until(() => __t.modal() && __t.modal().querySelector('textarea')); await __t.frames(2);
    const m = __t.modal(), out = { title: m.querySelector('h2').textContent, btns: [...m.querySelectorAll('.modal-foot button')].map(b => b.textContent), text: m.querySelector('textarea').value, set: m.querySelector('select').value };
    m.querySelector('textarea').value = '膝蓋對準腳尖'; await __t.click('儲存', m); await __t.until(() => !__t.modal(), 8000); await __t.quiet(); out.n = __notes(); return out; });
  const docs2 = await be.admin(`users/${uidS}/cnotes`), d2 = docs2[0] && JSON.parse(docs2[0].data.d);
  check('CN8 the coach opens their note: 改筆記 with 刪除 | 取消 | 儲存 and the text and set filled in; saving changes the text and marks it edited',
    r.title === '改筆記' && r.btns.join('|') === '刪除|取消|儲存' && r.text === '第二組膝蓋往內夾' && r.set === '2' && docs2.length === 1 && d2.text === '膝蓋對準腳尖' && !!d2.editedAt && r.n.rows.some(x => x[1] === '膝蓋對準腳尖'), { r, d2 });
  r = await C.ev(async () => { document.querySelector('.rpanel-scroll .cn-edit').click(); await __t.until(() => __t.modal() && __t.modal().querySelector('textarea')); await __t.click('刪除', __t.modal());
    await __t.until(() => __t.modal() && __t.modal().querySelector('h2').textContent === '刪除這則筆記？'); const msg = __t.modal().querySelector('.modal-msg').textContent;
    await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 8000); await __t.quiet(); return { msg, n: __notes() }; });
  const docs3 = await be.admin(`users/${uidS}/cnotes`);
  check('CN9 deleting asks first (「阿寶那邊也會看不到。」) and removes it', r.msg === '阿寶那邊也會看不到。' && docs3.length === 0 && r.n.edits === 0, { r, n: docs3.length });
  r = await S.ev(async d => { await __sync(); await __day(null, d); return __notes(); }, DAY);
  check('CN10 after syncing the student no longer has it', r && r.title === '影片和筆記' && JSON.stringify(r.rows) === JSON.stringify([['阿寶・第 1 組', 'video'], ['阿寶', '大腿很酸']]), r);

  for (const [p, n] of [[C, 'coach'], [S, 'student']]) await p.shot(`${OUT}/${n}.png`);
  const errs = [...C.errs, ...S.errs, ...F.errs].filter(e => !/permission|Failed to load resource|404/i.test(e));
  check('Z no unexpected errors in any page', errs.length === 0, errs);
  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const p of [C, S, F]) await p.close(); for (const s of srv) await s.close(); await be.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

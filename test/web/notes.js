// 文字和聲音筆記（D39）：動作頁「我的筆記」的「寫字」「錄聲音」（都在左邊的框裡）和筆記清單、錄聲音（錄的時候、錄好了、麥克風沒有打開、最長 3 分鐘）、
// 訓練時這個動作最近的筆記（沒有影片放在中間、有影片放在下面一排）、組間休息和做完了的「加筆記」、完成頁的心得（影片或聲音＋文字）、
// 紀錄頁的小記號和右邊這一天的筆記、備份裡有文字筆記；三種寬度不會往旁邊多出來、按了之後東西不會跳；不跳出瀏覽器的對話框（語音辨識打不開也照樣錄得成，轉文字在 rest_timer.js）。
// 直接用瀏覽器打開 SITE_DIR 裡的 運動筆記.html（沒有雲端）。相機和麥克風是 Chrome 假的那一組；瀏覽器是靜音的無頭 Chrome，資料只在暫時的瀏覽器設定檔裡。
//   node test/web/notes.js      OUT_DIR=截圖放哪裡（每個畫面 1728、1280、390 三種寬）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('notes');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const SIZES = [[1728, 1000], [1280, 800], [390, 844]];

const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  window.__r = r;
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  window.__big = () => q('#main .tr-panel .big-btn') || q('#main .tr-rest .big-btn');
  window.__press = async sel => { const b = typeof sel === 'string' ? q(sel) : sel; if (!b) throw new Error('找不到 ' + sel); b.click(); await __t.frames(2); };
  window.__over = () => document.documentElement.scrollWidth - document.documentElement.clientWidth;
  window.__btns = root => [...(root || document).querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim() || b.getAttribute('aria-label'));
  /* 瀏覽器自己的對話框：一次都不該用到；語音辨識在這裡一打開就壞掉（錄聲音照樣要能用） */
  window.__alerts = 0; window.alert = window.confirm = window.prompt = () => { window.__alerts++; return false; };
  window.__speech = 0; for (const k of ['SpeechRecognition', 'webkitSpeechRecognition']) window[k] = function () { window.__speech++; throw new Error('語音辨識打不開'); };
  /* 麥克風：可以假裝被拒絕 */
  window.__gum = []; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = c => { window.__gum.push(Object.keys(c || {}).sort().join(',')); if (window.__deny) return Promise.reject(new DOMException('拒絕', 'NotAllowedError')); return g(c); };
  /* 錄聲音：訓練時是一個視窗；動作頁「我的筆記」是在左邊的框裡（沒有標題，按鈕在框下面） */
  window.__vrBox = () => {
    const m = __t.modal(); if (m && m.querySelector('.vr')) return { root: m, foot: m.querySelector('.modal-foot'), title: m.querySelector('h2').textContent, x: !!m.querySelector('.modal-x') };
    const f = q('#main .exf-rec'); return f ? { root: f, foot: q('#main .exn-view .ex-acts'), title: null, x: false } : null;
  };
  window.__vr = () => {
    const b = __vrBox(); if (!b) return null; const m = b.root;
    return { title: b.title, btn: (m.querySelector('.vr-btn') || {}).textContent || null, off: !!m.querySelector('.vr-btn.off'), time: (m.querySelector('.vr-time') || {}).textContent || null,
      bars: [...m.querySelectorAll('.vr-meter i')].map(i => parseInt(i.style.height, 10)), warn: (m.querySelector('.vr-warn b') || {}).textContent || null, warnBtn: __btns(m.querySelector('.vr-warn') || document.createElement('i')),
      vc: (m.querySelector('.vr-main .vc .vc-t') || {}).textContent || null, foot: __btns(b.foot), x: b.x, box: r(m) };
  };
  window.__rec = async (ms = 1300) => {
    await __t.until(() => __vr() && __vr().btn === '停', 8000); await __t.sleep(ms);
    const during = __vr(); __vrBox().root.querySelector('.vr-btn').click();
    await __t.until(() => __vr() && __vr().vc, 8000); await __t.frames(2); return { during, done: __vr() };
  };
  window.__save = async () => {
    const b = __vrBox();
    if (b && !b.title) { await __t.click('存好了', b.foot); await __t.until(() => !q('#main .exf-rec'), 8000); await __t.frames(3); return; }
    const m = __t.modal(); await __t.click('存好了', m); await __t.until(() => __t.modal() !== m, 8000); await __t.frames(3);
  };
  /* 寫字：訓練時是一個視窗；動作頁是左邊的框 */
  window.__write = async text => {
    const m = __t.modal();
    if (!m || !m.querySelector('textarea')) { const ta = q('#main .exf-compose textarea'); ta.value = text; ta.dispatchEvent(new Event('input')); await __t.click('存好了', q('#main .exn-view .ex-acts')); await __t.until(() => !q('#main .exf-compose'), 3000); await __t.frames(2); return; }
    const ta = m.querySelector('textarea'); ta.value = text; ta.dispatchEvent(new Event('input')); await __t.click('存好了', m); await __t.until(() => __t.modal() !== m, 3000); await __t.frames(2);
  };
  /* 動作頁「我的筆記」：分頁上的數字、框裡的東西、框下面、右邊的清單 */
  window.__nt = () => {
    const tab = [...document.querySelectorAll('#main .ex-tabs .rtab')].find(b => b.firstChild.textContent === '我的筆記'), v = q('#main .exn-view'), src = v && v.querySelector('.ex-src');
    return { n: tab ? Number(tab.querySelector('small').textContent) : null, on: !!(tab && tab.classList.contains('on')), text: (v && v.querySelector('.exf-text .nt-text') || {}).textContent || null, vc: (v && v.querySelector('.exf-voice .vc-t') || {}).textContent || null,
      ta: v ? v.querySelector('.exf-compose textarea') : null, src: src ? [src.querySelector('b').textContent, src.querySelector('span').textContent] : null, acts: __btns(v && v.querySelector('.ex-acts')),
      add: __btns(q('#main .exn-add')), addOn: all('#main .exn-add .btn.on').map(b => b.textContent.trim()),
      rows: all('#main .exn-r').map(x => [x.dataset.k, x.querySelector('.exn-rt > span').textContent, x.classList.contains('on')]), modal: !!__t.modal() };
  };
  window.__ntRow = async i => { all('#main .exn-r')[i].click(); await __t.frames(3); };
  window.__ntMenu = async item => { q('#main .exn-view .ex-acts .mm-btn').click(); await __t.frames(2); const b = all('#main .exn-view .mm-it').find(x => x.textContent.trim() === item); if (!b) throw new Error('選單裡沒有 ' + item); b.click(); await __t.frames(2); };
  /* 用假的麥克風錄一小段，當成以前錄的聲音 */
  window.__oldVoice = async (exId, at) => {
    const st = await g({ audio: true }); const rec = new MediaRecorder(st), ch = [];
    rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(res => { rec.onstop = res; });
    rec.start(); await __t.sleep(800); rec.stop(); await done; st.getTracks().forEach(t => t.stop());
    return addVideo(S.exercises.get(exId), new Blob(ch, { type: rec.mimeType.split(';')[0] }), { source: 'mic', durationSec: 21, recordedAt: at });
  };
  window.__oldClip = async (exId, at) => {
    const st = await g({ video: true }); const rec = new MediaRecorder(st), ch = [];
    rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(res => { rec.onstop = res; });
    rec.start(); await __t.sleep(900); rec.stop(); await done; st.getTracks().forEach(t => t.stop());
    return addVideo(S.exercises.get(exId), new Blob(ch, { type: rec.mimeType.split(';')[0] }), { source: 'camera', logId: 'log_before', recordedAt: at });
  };
  /* 做一組：開始、等一下、做完 */
  window.__set = async () => { const n = __it().sets.length; await __press(__big()); await __t.sleep(250); await __press(__big()); await __t.until(() => __it() && __it().sets.length > n, 6000); await __t.frames(3); };
  /* 每一個畫面上的筆記 */
  window.__train = () => ({
    phase: __it() && __it().phase, nin: q('#main .vp-empty.nt-has') ? { text: (q('#main .nt-in-p') || {}).textContent || null, voice: (q('#main .nt-in-v .vc-t') || {}).textContent || null, dates: all('#main .nt-in .nt-sd').map(x => x.textContent) } : null,
    empty: (q('#main .vp-empty') || {}).textContent || null,
    strip: q('#main .nt-strip') ? { text: (q('#main .nt-sn p') || {}).textContent || null, voice: (q('#main .nt-sv .vc-t') || {}).textContent || null, video: !!q('#main .tr-media video') } : null,
    quick: q('#main .nt-quick') ? __btns(q('#main .nt-quick')) : null, said: (q('#main .nt-said .vc-t') || {}).textContent || null,
    links: all('#main .tr-links .btn').map(b => b.textContent.trim()), bigR: r(__big()), over: __over(),
  });
};
const PLAN = { schema: 'workout-plan/v1', title: '筆記測試', notes: '',
  exercises: [{ id: 'nt_sq', name: '筆記測試伸展', bodyParts: ['腿'], cues: ['腳跟踩穩', '慢慢坐下'] }, { id: 'nt_hr', name: '筆記測試踮腳', bodyParts: ['小腿'], cues: ['慢慢放下'] }],
  sessions: [{ title: '筆記', items: [{ exerciseId: 'nt_sq', sets: 2, reps: 5, restSec: 90 }, { exerciseId: 'nt_hr', sets: 1, reps: 5, restSec: 0 }] }] };

(async () => {
  const p = await open(FILE, 'notes', { media: true });
  const { ev } = p;
  await ev(HELP);
  const ids = await ev(async P => {
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
    const plan = await commitPlanImport(v); S.settings.recCountdown = 0; S.settings.camRec = false; saveSettings();   // 這裡不錄每一組（預設是錄的，那個在 train_rec 測），要錄的那一組自己按「錄這一組」
    return { plan: plan.id, sq: v.idMap.get('nt_sq'), hr: v.idMap.get('nt_hr') };
  }, PLAN);
  /* 一個畫面：三種寬各截一張；回傳每一種寬有沒有往旁邊多出來 */
  const overs = [];
  const shots = async (name, { full = false } = {}) => {
    for (const [w, hh] of SIZES) {
      await p.size(w, hh); await ev(() => __t.frames(3));
      overs.push([name, w, await ev(() => __over())]);
      const file = path.join(OUT, `${name}-${w}.png`);
      if (full) {
        const ht = await ev(() => Math.max(document.documentElement.scrollHeight, innerHeight));
        const res = await p.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { x: 0, y: 0, width: w, height: Math.min(ht, w === 390 ? 3600 : 2400), scale: 1 } });
        require('fs').writeFileSync(file, Buffer.from(res.result.data, 'base64'));
      } else await p.shot(file);
    }
    await p.size(1728, 1000); await ev(() => __t.frames(3));
  };

  // ---------- 1. 動作頁「我的筆記」：寫字（在左邊的框裡） ----------
  let r = await ev(async id => { await __t.go('#/exercise/' + id); await __t.until(() => document.querySelector('#main .ex-tabs'), 4000); [...document.querySelectorAll('#main .ex-tabs .rtab')].find(b => b.firstChild.textContent === '我的筆記').click(); await __t.frames(3); return __nt(); }, ids.sq);
  check('A1 the exercise page\'s 我的筆記 has 錄影片 / 寫字 / 錄聲音 above its list; the tab says 0', r.on && eq(r.add, ['錄影片', '寫字', '錄聲音']) && r.n === 0 && r.rows.length === 0, r);
  r = await ev(async () => { await __t.click('寫字'); const o = __nt(); return { ...o, ta: !!o.ta, focus: document.activeElement === o.ta }; });
  check('A2 "寫字" turns the frame on the left into a text box (focused) with 取消 / 存好了 under it — no window', r.ta && r.focus && eq(r.acts, ['取消', '存好了']) && eq(r.addOn, ['寫字']) && r.src[1] === '寫字' && !r.modal, r);
  await ev(() => { document.querySelector('#main .exf-compose textarea').value = '坐下時心裡數到 3 再站起來，膝蓋對準腳尖。'; });
  await shots('a2-write');
  r = await ev(async () => { await __write('坐下時心裡數到 3 再站起來，膝蓋對準腳尖。'); const n = [...S.notes.values()]; const db = await DB.all('notes');
    return { n: n.map(x => [x.text, x.exerciseId, x.date === ymd(), !!x.at]), db: db.length, nt: __nt() }; });
  check('A3 saved: one text note on this exercise for today (kept in the browser\'s database), shown in the frame and first in the list; the tab says 1',
    eq(r.n, [['坐下時心裡數到 3 再站起來，膝蓋對準腳尖。', ids.sq, true, true]]) && r.db === 1 && r.nt.n === 1 && r.nt.text === '坐下時心裡數到 3 再站起來，膝蓋對準腳尖。' && eq(r.nt.rows, [['text', '坐下時心裡數到 3 再站起來，膝蓋對準腳尖。', true]]), r);

  // ---------- 2. 錄聲音（在左邊的框裡） ----------
  r = await ev(async () => { await __t.click('錄聲音'); const first = __vr(); const x = await __rec(1300); return { first, ...x, gum: __gum.slice(), addOn: __nt().addOn, modal: !!__t.modal() }; });
  check('B1 "錄聲音" starts recording with one press in the frame (the microphone only): a big red "停", the time running out of 3:00, a level bar that moves; only 取消 under it; no window',
    r.during.title === null && r.during.btn === '停' && /^0:0[1-2] \/ 3:00$/.test(r.during.time) && r.during.bars.length === 14 && Math.max(...r.during.bars) > 4 && eq(r.during.foot, ['取消']) && eq(r.addOn, ['錄聲音']) && !r.modal && eq(r.gum, ['audio']), r);
  check('B2 "停": the recording plays back in the same frame (play button, length), with 重錄 / 存好了; the frame keeps its size', r.done.vc && /^0:0\d$/.test(r.done.vc) && eq(r.done.foot, ['重錄', '存好了']) && eq(r.done.box, r.during.box), { during: r.during.box, done: r.done.box, vc: r.done.vc, foot: r.done.foot });
  await shots('b2-voice-done');
  r = await ev(async () => { await __t.click('重錄', __vrBox().foot); const x = await __rec(900); return x; });
  check('B3 "重錄" records again from 0:00', r.during.btn === '停' && /^0:0[01] \/ 3:00$/.test(r.during.time) && r.done.vc, r);
  r = await ev(async id => { await __save(); const ex = S.exercises.get(id), vs = [...S.videos.values()].filter(v => v.exerciseId === id);
    return { vs: vs.map(v => [v.mime.split('/')[0], v.source, v.durationSec >= 1, !!v.thumb, v.logId]), blob: vs[0] && await DB.has('blobs', vs[0].id), prim: ex.primaryVideoId, vids: videosOf(id).length, nt: __nt(), alerts: __alerts }; }, ids.sq);
  check('B4 "存好了": one voice note on this exercise (audio, from the microphone, its length, no picture), kept like a video (here in the browser), but not a video: not the main video; it plays in the frame and is first in the list; the tab says 2',
    eq(r.vs, [['audio', 'mic', true, false, null]]) && r.blob && r.prim == null && r.vids === 0 && r.nt.n === 2 && /^0:0\d$/.test(r.nt.vc) && eq(r.nt.rows.map(x => [x[0], x[2]]), [['voice', true], ['text', false]]) && r.alerts === 0, r);
  await ev(async () => { await __t.click('錄聲音'); await __t.until(() => __vr() && __vr().btn === '停', 8000); await __t.sleep(700); });
  await shots('b1-voice-recording');
  await ev(async () => { await __t.click('取消', __vrBox().foot); await __t.until(() => !__vrBox(), 3000); });
  r = await ev(id => [...S.videos.values()].filter(v => v.exerciseId === id).length, ids.sq);
  check('B5 取消 while recording keeps nothing', r === 1, r);

  // 麥克風沒有打開
  r = await ev(async () => { window.__deny = true; await __t.click('錄聲音'); await __t.until(() => __vr() && __vr().warn, 4000); await __t.frames(2); return { vr: __vr(), alerts: __alerts }; });
  check('B6 the microphone refused: a strip in the frame "麥克風沒有打開" with "再試一次", the button grey, and "改用寫的" / 關閉 under it — no browser dialog',
    r.vr.warn === '麥克風沒有打開' && eq(r.vr.warnBtn, ['再試一次']) && r.vr.off && r.vr.time === '0:00 / 3:00' && eq(r.vr.foot, ['改用寫的', '關閉']) && r.alerts === 0, r);
  await shots('b3-voice-refused');
  r = await ev(async () => { window.__deny = false; await __t.click('再試一次', __vrBox().root); const x = await __t.until(() => __vr() && __vr().btn === '停', 6000); await __t.click('取消', __vrBox().foot); await __t.until(() => !__vrBox(), 3000);
    window.__deny = true; await __t.click('錄聲音'); await __t.until(() => __vr() && __vr().warn, 4000); await __t.click('改用寫的', __vrBox().foot); await __t.frames(3);
    const o = { retried: !!x, ta: !!__nt().ta, addOn: __nt().addOn, modal: !!__t.modal() }; await __t.click('取消', document.querySelector('#main .exn-view .ex-acts')); window.__deny = false; return o; });
  check('B7 "再試一次" asks again and records; "改用寫的" switches the frame to writing instead', r.retried && r.ta && eq(r.addOn, ['寫字']) && !r.modal, r);

  // 改一則文字筆記
  r = await ev(async () => { await __ntRow(__nt().rows.findIndex(x => x[0] === 'text')); await __t.click('改', document.querySelector('#main .exn-view .ex-acts')); const o = __nt(); return { val: o.ta && o.ta.value, src: o.src, acts: o.acts }; });
  check('A4 "改" opens the note\'s text in the frame ("改筆記") with 取消 / 存好了', r.val === '坐下時心裡數到 3 再站起來，膝蓋對準腳尖。' && r.src[1] === '改筆記' && eq(r.acts, ['取消', '存好了']), r);
  await shots('a3-edit');
  r = await ev(async () => { await __write('坐下時數到 3 再站起來，膝蓋對準腳尖。'); const n = [...S.notes.values()][0]; return { text: n.text, edited: !!n.editedAt, shown: __nt().text }; });
  check('A5 saved: the same note now has the new text (and when it was changed)', r.text === '坐下時數到 3 再站起來，膝蓋對準腳尖。' && r.edited && r.shown === r.text, r);

  // 最長 3 分鐘：把時鐘往後撥（不用真的等）
  r = await ev(async id => {
    await __t.click('錄聲音'); await __t.until(() => __vr() && __vr().btn === '停', 6000);
    const real = Date.now; let off = 0; Date.now = () => real() + off; off = 181000;
    await __t.until(() => __vr() && __vr().vc, 6000); Date.now = real; await __t.frames(2);
    const done = __vr(); await __save(); const v = [...S.videos.values()].filter(x => x.exerciseId === id).sort(byNewest)[0];
    const o = { done, dur: v.durationSec }; await deleteVideo(v.id); return o; }, ids.sq);
  check('B8 a recording stops by itself at 3:00 and is kept as 3 minutes long', r.dur === 180 && r.done.vc === '3:00' && eq(r.done.foot, ['重錄', '存好了']), r);
  await ev(async id => { await __t.go('#/library'); await __t.go('#/exercise/' + id); await __t.until(() => document.querySelector('#main .exn-r'), 4000); window.scrollTo(0, 0); await __t.frames(2); }, ids.sq);
  await shots('a1-exercise-notes', { full: true });

  // ---------- 3. 訓練：這個動作最近的筆記 ----------
  await ev(async id => {   // 踮腳：以前錄的影片、寫的字、說的話
    await __oldClip(id, new Date(Date.now() - 7 * 864e5).toISOString());
    const n = await addTextNote(S.exercises.get(id), '腳跟慢慢放下，心裡數 2 下。', ymd(new Date(Date.now() - 2 * 864e5))); n.at = new Date(Date.now() - 2 * 864e5).toISOString(); await DB.put('notes', n);
    await __oldVoice(id, new Date(Date.now() - 4 * 864e5).toISOString());
  }, ids.hr);
  r = await ev(async id => { const plan = S.plans.get(id); startSession(plan, plan.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000); await __t.frames(3); return __train(); }, ids.plan);
  check('C1 training an exercise with no video: the grey box shows its latest text note in big letters with the day, and its latest voice note with a play button',
    r.nin && r.nin.text === '坐下時數到 3 再站起來，膝蓋對準腳尖。' && /^0:0\d$/.test(r.nin.voice) && r.nin.dates.length === 2 && r.nin.dates.every(d => /^\d+ 月 \d+ 日$/.test(d)) && !r.strip && r.over === 0, r);
  await shots('c1-train-notes');

  // 組間休息：加筆記（打字、用說的）
  r = await ev(async () => { await __set(); return __train(); });
  check('C3 resting after set 1: under "剛剛這一組做了" there is one button "加筆記"', r.phase === 'rest' && eq(r.quick, ['加筆記']) && r.over === 0, r);
  const rest0 = r;
  await shots('c3-rest');
  r = await ev(async () => { await __t.click('加筆記'); await __t.click('用說的', __t.modal()); await __t.until(() => __t.modal() && __t.modal().querySelector('.vr'), 3000); const t = __vr().title; await __rec(1100); await __save(); const tr = __train(); const l = __log(), it = __it();
    const v = voicesIn(l.id, it.exerciseId)[0]; return { t, tr, v: v && { when: v.when, log: v.logId === l.id, ex: v.exerciseId === it.exerciseId, audio: isVoice(v) }, vids: it.videoIds.length }; });
  check('C4 "加筆記" → "用說的" records a voice note for this set (after set 1, in this training); then the clip just said (play, length) sits beside the button and nothing else moves',
    r.t === '錄聲音｜筆記測試伸展' && eq(r.v, { when: 1, log: true, ex: true, audio: true }) && r.vids === 0 && /^0:0\d$/.test(r.tr.said) && eq(r.tr.quick, ['播放剛剛說的', '加筆記']) && eq(r.tr.bigR, rest0.bigR), r);
  await shots('c4-rest-said');
  r = await ev(async () => { await __t.click('加筆記'); const m = __t.modal(), say = !!m.querySelector('.nt-say'), t = m.querySelector('h2').textContent; await __write('第 1 組膝蓋有點緊。'); const it = __it(); return { t, say, note: it.note, when: it.noteWhen, tr: __train() }; });
  check('C5 "加筆記" writes this exercise\'s note for this training (after set 1); no "用說的" when this set already has a voice note', !r.say && r.t === '寫筆記｜筆記測試伸展' && r.note === '第 1 組膝蓋有點緊。' && r.when === 1 && eq(r.tr.bigR, rest0.bigR), r);

  // 做完了
  r = await ev(async () => { await __set(); return __train(); });
  check('C6 the last set done ("做完了"): the note button (now "改筆記") sits under how many were done, and the links no longer have "寫文字筆記" (− / + 15 seconds are beside the countdown)', r.phase === 'wrap' && eq(r.quick, ['改筆記']) && eq(r.links, ['修改這幾組']) && r.over === 0, r);
  await shots('c5-wrap');
  r = await ev(async () => { await __t.click('改筆記'); const m = __t.modal(), o = { t: m.querySelector('h2').textContent, val: m.querySelector('textarea').value, foot: __btns(m.querySelector('.modal-foot')) };
    await __write('第 2 組膝蓋有點緊，下次先不加重量。'); const it = __it(); return { ...o, note: it.note, when: it.noteWhen }; });
  check('C7 pressing it opens the same note ("改筆記", with 刪除) — one text note per exercise per training — now marked as written at the end', r.t === '改筆記｜筆記測試伸展' && r.val === '第 1 組膝蓋有點緊。' && eq(r.foot, ['刪除', '存好了']) && r.note === '第 2 組膝蓋有點緊，下次先不加重量。' && r.when === 'end', r);

  // 有影片的動作：影片照舊，下面一排是最近的文字和聲音
  r = await ev(async () => { await __press(__big()); await __t.until(() => /踮腳/.test((document.querySelector('#main .tr-kicker') || {}).textContent || ''), 6000); await __t.until(() => document.querySelector('#main .tr-media video'), 4000); await __t.frames(3); return __train(); });
  check('C2 an exercise with a video: the video stays, and one row under it shows the latest text note and the latest voice note', r.strip && r.strip.text === '腳跟慢慢放下，心裡數 2 下。' && r.strip.voice === '0:21' && r.strip.video && !r.nin && r.over === 0, r);
  await shots('c2-train-video');

  // ---------- 4. 完成頁 ----------
  r = await ev(async () => { await __set(); await __press(__big()); await __t.until(() => document.querySelector('#main .rs-refl-cam'), 6000); await __t.frames(3); window.scrollTo(0, 0);
    const tiles = [...document.querySelectorAll('#main .fin-tiles .home-tile')].map(t => t.textContent.replace(/\s+/g, ''));
    const rows = [...document.querySelectorAll('#main .fin-row')].map(x => ({ badges: [...x.querySelectorAll('.badge')].map(b => b.textContent), btn: (x.querySelector('.btn') || {}).textContent }));
    return { tiles, rows, refl: __btns(document.querySelector('#main .rs-refl-cam')), more: __btns(document.querySelector('#main .rs-refl-head')), ta: !!document.querySelector('#main .rs-refl textarea'), over: __over() }; });
  check('D1 the finish page counts "影片和筆記" (voice and text, 2); each exercise lists its notes (聲音 1 段, 文字 1 則) and "補錄影片"; 今天的心得 offers 錄心得 and 只錄聲音 next to the text box',
    r.tiles.includes('2影片和筆記') && eq(r.rows[0], { badges: ['聲音 1 段', '文字 1 則'], btn: '補錄影片' }) && eq(r.rows[1].badges, []) && eq(r.refl, ['錄心得', '只錄聲音']) && eq(r.more, []) && r.ta && r.over === 0, r);
  await shots('d1-finish', { full: true });
  r = await ev(async () => { await __t.click('只錄聲音', document.querySelector('#main .rs-refl-cam')); const t = __vr().title; await __rec(1100); await __save();
    const l = [...S.logs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0], v = reflOf(l.id);
    const ta = document.querySelector('#main .rs-refl textarea'); ta.value = '今天腿比較有力，第 3 組有點喘。'; ta.dispatchEvent(new Event('input')); ta.dispatchEvent(new Event('change'));
    return { t, v: v && { kind: v.kind, ex: v.exerciseId, audio: isVoice(v) }, box: !!document.querySelector('#main .rs-refl-cam .nt-reflv .vc'), more: __btns(document.querySelector('#main .rs-refl-head')), over: __over() }; });
  check('D2 "只錄聲音" records today\'s reflection as voice (one for this training, no exercise); the box then plays it, with "重錄一段"', r.t === '錄今天的心得' && eq(r.v, { kind: 'reflection', ex: null, audio: true }) && r.box && eq(r.more, ['重錄一段']) && r.over === 0, r);
  await ev(() => window.scrollTo(0, 0));
  await shots('d2-finish-voice', { full: true });

  // ---------- 5. 紀錄頁 ----------
  r = await ev(async () => { await __t.go('#/stats'); await __t.until(() => document.querySelector('#main .rdone-it'), 4000); await __t.frames(3);
    const mark = b => { const m = b.querySelector('.rvid-mark path'); return m ? m.getAttribute('d') : null; };
    const balls = [...document.querySelectorAll('#main .rdone-it')].map(b => [b.querySelector('b').textContent, mark(b)]);
    const rf = document.querySelector('#main .rrefl'), o = { balls, refl: rf ? { mic: !!rf.querySelector('.rrefl-th.nt-v'), len: (rf.querySelector('em') || {}).textContent, t: rf.querySelector('b').textContent, s: (rf.querySelector('.rrefl-t span') || {}).textContent } : null };
    const pn = document.querySelector('.rsplit > .rpanel'), sec = [...pn.querySelectorAll('.rsec')].find(s => /自己的筆記/.test(s.querySelector('h3').textContent));
    o.panel = { rows: [...sec.querySelectorAll('.nt-rpi')].map(x => [(x.querySelector('.nt-rpw') || {}).textContent || '', x.querySelector('.nt-k path').getAttribute('d') === ICONS.note ? 'text' : x.querySelector('.vc') ? 'voice' : 'video', (x.querySelector('p') || {}).textContent || null]),
      link: [...sec.querySelectorAll('a.rlink')].map(a => [a.textContent, a.getAttribute('href')]) };
    if (rf) { rf.click(); await __t.until(() => __t.modal(), 2000); await __t.frames(2); const m = __t.modal(); o.modal = { t: m.querySelector('h2').textContent, vc: !!m.querySelector('.vc'), video: !!m.querySelector('video') }; m.querySelector('.modal-x').click(); await __t.frames(2); }
    o.mic = ICONS.mic; o.camera = ICONS.camera; o.over = __over(); return o; });
  check('E1 records, today: the ball of the exercise with notes but no video has a small mark (a microphone: it has a voice note); the one with a video has the camera',
    eq(r.balls, [['筆記測試伸展', r.mic], ['筆記測試踮腳', null]]) || eq(r.balls.map(b => b[1]), [r.mic, null]), r.balls);
  check('E2 the reflection row is the voice one: a microphone with its length, "今天的心得" and the text; it plays in a window (no video)', r.refl && r.refl.mic && /^0:0\d$/.test(r.refl.len) && r.refl.t === '今天的心得' && r.refl.s === '今天腿比較有力，第 3 組有點喘。' && r.modal && /^心得｜/.test(r.modal.t) && r.modal.vc && !r.modal.video, r);
  check('E3 the right side lists this day\'s notes on the exercise in order: the one written on its page today, the voice after set 1 (第 1 組後), the text written at the end (做完); and links to all its notes',
    eq(r.panel.rows, [['', 'text', '坐下時數到 3 再站起來，膝蓋對準腳尖。'], ['第 1 組後', 'voice', null], ['做完', 'text', '第 2 組膝蓋有點緊，下次先不加重量。']]) && eq(r.panel.link, [['看這個動作的所有筆記', '#/exercise/' + ids.sq]]) && r.over === 0, r.panel);
  await shots('e1-records', { full: true });

  // ---------- 6. 回到動作頁（紀錄頁的「看這個動作的所有筆記」直接到「我的筆記」）：所有筆記都在一起；刪除 ----------
  r = await ev(async () => { const a = [...document.querySelectorAll('.rsplit > .rpanel a.rlink')].find(x => x.textContent === '看這個動作的所有筆記'); a.click(); await __t.until(() => document.querySelector('#main .exn-r'), 4000); await __t.frames(3);
    const o = __nt(); await __ntRow(0); o.first = __nt().src; return o; });
  check('F1 "看這個動作的所有筆記" opens 我的筆記, which lists every note newest first: the text written at the end of training, the voice after set 1 (訓練時・第 1 組後), the voice and the text from its page; the training one says 訓練時・做完 under the frame',
    r.on && r.n === 4 && eq(r.rows.map(c => c[0]), ['text', 'voice', 'voice', 'text']) && r.rows[0][1] === '第 2 組膝蓋有點緊，下次先不加重量。' && r.rows[1][1] === '訓練時・第 1 組後' && r.rows[2][1] === '錄聲音' && eq(r.first, [r.first[0], '訓練時・做完']), r);
  r = await ev(async () => { await __ntMenu('刪除這則筆記'); const m = __t.modal(), o = { t: m.querySelector('h2').textContent }; await __t.click('刪除', m); await __t.frames(3);
    const l = [...S.logs.values()].sort((a, b) => b.startedAt.localeCompare(a.startedAt))[0];
    return { ...o, note: l.items[0].note, n: __nt().n, alerts: __alerts }; });
  check('F2 deleting the training\'s text note ("⋯" → 刪除這則筆記, in the page\'s own window) clears that exercise\'s note in the record', r.t === '刪除這則筆記？' && r.note === '' && r.n === 3 && r.alerts === 0, r);
  r = await ev(async () => { const id = [...S.videos.values()].filter(isVoice).sort(byNewest).find(v => !isRefl(v)).id;
    await __ntRow(__nt().rows.findIndex(x => x[1] === '訓練時・第 1 組後')); await __ntMenu('刪除這段聲音'); await __t.click('刪除', __t.modal()); await __t.frames(3); return { gone: !S.videos.has(id), blob: await DB.has('blobs', id), n: __nt().n }; });
  check('F3 deleting a voice note ("⋯" → 刪除這段聲音) removes it and its sound', r.gone && !r.blob && r.n === 2, r);

  // ---------- 7. 備份、設定、不會發出聲音或用語音辨識 ----------
  r = await ev(() => { const b = backupData(); return { notes: b.notes.length, voices: b.videos.filter(isVoice).length, ext: extOf('audio/webm'), ext2: extOf('audio/mp4') }; });
  check('G1 the backup carries the text notes, and the voice notes with the videos', r.notes === 2 && r.voices === 3 && r.ext === 'webm' && r.ext2 === 'm4a', r);
  r = await ev(async () => { await __t.go('#/settings'); await __t.frames(2); return [...document.querySelectorAll('#main p')].map(x => x.textContent).find(t => /^目前有：/.test(t)); });
  check('G2 settings count videos, voice notes and text notes separately', /影片 1 段、聲音 3 段（[^）]+）、文字筆記 2 則/.test(r || ''), r);
  r = await ev(() => ({ speech: __speech, alerts: __alerts, tts: typeof speechSynthesis !== 'undefined' && speechSynthesis.speaking }));
  check('G3 speech recognition that fails does not get in the way (it was tried, the voice notes were saved anyway), no browser dialogs, nothing spoken', r.speech > 0 && r.alerts === 0 && !r.tts, r);
  const wide = overs.filter(x => x[2] > 0);
  check('G4 no screen is wider than the window at 1728, 1280 or 390', wide.length === 0, wide);
  check('G5 no page errors', p.errs.length === 0, p.errs.slice(0, 5));
  console.log(`\n${pass} passed, ${fail} failed`);
  await p.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(1); });

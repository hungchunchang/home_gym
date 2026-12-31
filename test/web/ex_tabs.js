// 動作頁（D40 A）：上面的分頁「示範｜我的筆記 N｜紀錄 N 次」；有動作標準的（例如這裡的坐到站）多一個「標準」。
// 示範：一個大框（YouTube 示範影片或示意照片，下面一排小圖換著看）＋右邊「怎麼做」；「改示範」的視窗 YouTube 和照片可以同時勾。
// 我的筆記：左邊固定大小的框放選到的那一則，右邊清單（錄影片／寫字／錄聲音、全部／影片／文字／聲音）；寫字、錄聲音都在左邊的框裡，清單不動。
// 紀錄：做過的每一次（筆記那一格按了到那一則）。改名稱、上傳影片檔、刪除這個動作在右上角「⋯」；一則筆記的刪除、存到這台裝置、備註直接寫在它下面。
// 新的動作（什麼都沒有）的樣子；換分頁、選別的、寫字、錄聲音的時候框和清單的位置大小都不變；三種寬度不會往旁邊多出來；不跳出瀏覽器的對話框。
// 不會連到真的 YouTube（網頁裡的播放器程式換成假的，iframe 換成空白頁，YouTube 和 Google 的網域都當成找不到）。
// 用本機 http 伺服器開 SITE_DIR；相機和麥克風是 Chrome 假的那一組；瀏覽器是靜音的無頭 Chrome，資料只在暫時的瀏覽器設定檔裡。
//   node test/web/ex_tabs.js      OUT_DIR=截圖放哪裡（每個畫面 1728、1280、390 三種寬）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js'); const { serve } = require('./lib/serve.js');
const { SITE_DIR } = prepare(); const OUT = outDir('ex_tabs');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const same = (a, b) => !!(a && b && a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= 1));   // 位置、大小：容許 1 像素
const SIZES = [[1728, 1000], [1280, 800], [390, 844]];
const NO_YT = '--host-resolver-rules=' + ['youtube.com', '*.youtube.com', 'youtube-nocookie.com', '*.youtube-nocookie.com', 'youtu.be', '*.ytimg.com', '*.googlevideo.com', '*.google.com', '*.doubleclick.net']
  .map(d => `MAP ${d} ~NOTFOUND`).join(', ');
const PRE = `(() => {
  const Y = window.__yt = { frames: [], players: [] };
  const sa = Element.prototype.setAttribute, isYt = v => /youtube|youtu\\.be|ytimg|googlevideo/i.test(String(v));
  Element.prototype.setAttribute = function (k, v) {
    if (String(k).toLowerCase() === 'src' && isYt(v)) { if (this.tagName === 'IFRAME') { Y.frames.push(String(v)); return sa.call(this, 'src', 'about:blank'); } return sa.call(this, 'src', 'data:,'); }
    return sa.call(this, k, v);
  };
  for (const C of [HTMLIFrameElement, HTMLScriptElement, HTMLImageElement]) {
    const d = Object.getOwnPropertyDescriptor(C.prototype, 'src');
    Object.defineProperty(C.prototype, 'src', { configurable: true, get() { return d.get.call(this); }, set(v) { this.setAttribute('src', v); } });
  }
  window.YT = { Player: function (el, opts) { const p = { el, opts, destroy() {}, seekTo() {}, playVideo() {} }; Y.players.push(p); return p; } };
})();`;

const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  const r = e => { if (!e) return null; const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top), Math.round(b.width), Math.round(b.height)]; };
  window.__r = r;
  window.__alerts = 0; window.alert = window.confirm = window.prompt = () => { window.__alerts++; return false; };
  window.__deny = false; const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
  navigator.mediaDevices.getUserMedia = c => window.__deny ? Promise.reject(new DOMException('拒絕', 'NotAllowedError')) : g(c);
  window.__btns = root => root ? [...root.querySelectorAll('button')].filter(b => b.getClientRects().length).map(b => b.textContent.trim() || b.getAttribute('aria-label')) : [];
  window.__pane = () => all('#main .ex-pane').find(p => !p.hidden) || null;
  window.__tab = async text => { const b = all('#main .ex-tabs .rtab').find(x => x.firstChild.textContent.trim() === text); if (!b) throw new Error('沒有分頁 ' + text); b.click(); await __t.frames(3); };
  window.__frame = () => { const p = __pane(); return p && p.querySelector('.exf'); };
  /* 現在的動作頁 */
  window.__ex = () => {
    const p = __pane(), f = __frame(), u = p && p.querySelector('.ex-under'), src = u && u.querySelector('.ex-src');
    return {
      h1: (q('#main .exh h1') || {}).textContent, tabs: all('#main .ex-tabs .rtab').map(b => [b.firstChild.textContent, (b.querySelector('small') || {}).textContent].filter(Boolean).join(' ')), on: (q('#main .ex-tabs .rtab.on') || { firstChild: {} }).firstChild.textContent,
      sel: all('#main .ex-tabs .rtab').map(b => b.getAttribute('aria-selected')).join(','),
      frame: f ? { cls: [...f.classList].filter(c => c.startsWith('exf-')).join(' '), r: r(f), img: !!f.querySelector(':scope > img'), video: !!f.querySelector('video.vp-video'), poster: !!f.querySelector('.yt-poster'),
        tag: (f.querySelector('.yt-tag') || {}).textContent || null, cap: (f.querySelector('.yt-cap') || {}).textContent || null, text: (f.querySelector('.nt-text') || {}).textContent || null,
        vc: (f.querySelector('.vc .vc-t') || {}).textContent || null, ta: !!f.querySelector('textarea'), btns: __btns(f), pills: __btns(f.querySelector('.exf-pills')) } : null,
      src: src ? [src.querySelector('b').textContent, src.querySelector('span').textContent] : null, acts: u && u.querySelector('.ex-acts') ? [...u.querySelector('.ex-acts').children].map(c => c.classList.contains('mm') ? '⋯' : c.textContent.trim()) : [], links: __btns(p && p.querySelector('.ex-links')),
      strip: p ? all('#main .ex-pane:not([hidden]) .exd-tb').map(b => (b.classList.contains('dark') ? 'yt' : 'photo') + (b.classList.contains('on') ? '*' : '')) : [],
      under: __btns(u), how: p && p.querySelector('.ex-how') ? { h: [...p.querySelectorAll('.ex-how h2, .ex-how h3')].map(x => x.textContent), btns: __btns(p.querySelector('.ex-how')), r: r(p.querySelector('.ex-how')) } : null,
      list: p && p.querySelector('.exn-list') ? { r: r(p.querySelector('.exn-list')), add: __btns(p.querySelector('.exn-add')), addOn: all('#main .exn-add .btn.on').map(b => b.textContent.trim()),
        filter: __btns(p.querySelector('.exn-filter')), filterOn: (p.querySelector('.exn-filter button.on') || {}).textContent || null,
        rows: [...p.querySelectorAll('.exn-r')].map(x => [x.dataset.k, x.querySelector('.exn-rt b').textContent, x.querySelector('.exn-rt > span').textContent, x.querySelector('.exn-rp').textContent, x.classList.contains('on')]),
        rowsR: r(p.querySelector('.exn-rows')) } : null,
      modal: !!__t.modal(), over: __t.overflow(), alerts: __alerts,
    };
  };
  /* 「⋯」打開後的選單 */
  window.__menu = root => { const l = (root || document).querySelector('.mm-list:not([hidden])'); return l ? [...l.querySelectorAll('.mm-it')].map(b => b.textContent.trim()) : null; };
  window.__pick = async (text, root) => { const b = [...(root || document).querySelectorAll('.mm-list:not([hidden]) .mm-it')].find(x => x.textContent.trim() === text); if (!b) throw new Error('選單裡沒有 ' + text); b.click(); await __t.frames(3); };
  window.__row = async text => { const b = all('#main .ex-pane:not([hidden]) .exn-r').find(x => x.textContent.includes(text)); if (!b) throw new Error('清單裡沒有 ' + text); b.click(); await __t.frames(3); };
  /* 用假的相機、麥克風錄一小段，當成以前錄的 */
  window.__clip = async (exId, at, logId, audio) => {
    const st = await g(audio ? { audio: true } : { video: true }); const rec = new MediaRecorder(st), ch = [];
    rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(res => { rec.onstop = res; });
    rec.start(); await __t.sleep(800); rec.stop(); await done; st.getTracks().forEach(t => t.stop());
    return addVideo(S.exercises.get(exId), new Blob(ch, { type: rec.mimeType.split(';')[0] }), audio ? { source: 'mic', durationSec: 21, recordedAt: at, logId, when: logId ? 1 : null } : { source: 'camera', logId, recordedAt: at });
  };
};
const PLAN = { schema: 'workout-plan/v1', title: '動作頁測試', notes: '',
  exercises: [
    { id: 'xt_sq', name: '椅子坐站', catalogId: 'Bodyweight_Squat', bodyParts: ['大腿前側', '臀部'], equipment: '有扶手的椅子',
      description: '坐在椅子前半，雙腳與肩同寬。身體微微前傾，用腳跟的力量站起來，再慢慢坐回去。', cues: ['膝蓋對準腳尖', '站起來時吐氣', '坐下慢慢數到 3'],
      youtube: { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', title: '椅子坐站示範', from: 12, to: 47 } },
    { id: 'xt_new', name: '扶椅側抬腿', bodyParts: ['臀部'] }],
  sessions: [{ title: '動作頁', items: [{ exerciseId: 'xt_sq', sets: 2, reps: 10, restSec: 60 }, { exerciseId: 'xt_new', sets: 1, reps: 8, restSec: 0 }] }] };
const SEED = async P => {
  P.weekOf = ymd(mondayOf(new Date()));
  const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
  const plan = await commitPlanImport(v), se = plan.sessions[0];
  const sq = v.idMap.get('xt_sq'), nw = v.idMap.get('xt_new'), ex = S.exercises.get(sq);
  ex.catalogId = 'Bodyweight_Squat'; ex.apart = true; await persist('exercises', ex);   // 跟範例的「椅上坐站」同義詞表同一列，本來會自己算在一起：這裡只看它自己的
  S.exercises.get(nw).catalogId = ''; await persist('exercises', S.exercises.get(nw));
  const day = n => ymd(new Date(Date.now() - n * 864e5));
  const logs = [[9, [10, 10], ''], [6, [10, 12], '右膝有點緊'], [2, [12, 12], '']].map(([n, reps, note], i) => {
    const at = new Date(Date.now() - n * 864e5).toISOString(), x = se.items[0];
    return { id: 'xt-log' + i, planId: plan.id, sessionId: se.id, planTitle: plan.title, sessionTitle: se.title, date: day(n), startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true,
      items: [{ exerciseId: sq, name: ex.name, bodyParts: ex.bodyParts.slice(), planned: { sets: 2, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0,
        startedAt: at, endedAt: at, done: true, skipped: false, sets: reps.map(rp => ({ startedAt: at, endedAt: at, elapsedSec: 30, reps: rp, durationSec: null, weightKg: 0 })), note, noteWhen: note ? 'end' : undefined, videoIds: [] }] };
  });
  for (const l of logs) { S.logs.set(l.id, l); await DB.put('logs', l); }
  const vid = await __clip(sq, new Date(Date.now() - 2 * 864e5).toISOString(), 'xt-log2');
  const voice = await __clip(sq, new Date(Date.now() - 6 * 864e5 + 60000).toISOString(), 'xt-log1', true);
  const n = await addTextNote(ex, '起立前先把腳往後收一點，比較好站。', day(4)); n.at = new Date(Date.now() - 4 * 864e5).toISOString(); await DB.put('notes', n);
  S.settings.recCountdown = 0; saveSettings();
  return { plan: plan.id, sq, nw, vid: vid.id, voice: voice.id, note: n.id };
};

(async () => {
  const srv = await serve(SITE_DIR);
  const p = await open(srv.url + '/' + encodeURIComponent('運動筆記.html'), 'ex_tabs', { media: true, pre: PRE, flags: [NO_YT] });
  const { ev } = p;
  await ev(HELP);
  const ids = await ev(SEED, PLAN);
  const overs = [];
  /* 一個畫面：三種寬各截一張（截圖前把提示拿掉、捲到最上面）；記下每一種寬有沒有往旁邊多出來 */
  const shots = async (name, { keepScroll = false } = {}) => {
    for (const [w, hh] of SIZES) {
      await p.size(w, hh); await ev(k => { document.querySelectorAll('#toast-root .toast').forEach(x => x.remove()); if (!k) window.scrollTo(0, 0); return __t.frames(3); }, keepScroll);
      overs.push([name, w, await ev(() => __t.overflow())]);
      await p.shot(path.join(OUT, `${name}-${w}.png`));
    }
    await p.size(1728, 1000); await ev(() => __t.frames(3));
  };
  const go = id => ev(async x => { await __t.go('#/exercise/' + x); await __t.until(() => document.querySelector('#main .ex-tabs'), 4000); await __t.frames(3); return __ex(); }, id);

  // ---------- 1. 示範 ----------
  let r = await go(ids.sq);
  check('X1 the exercise page: the name and its parts, a "⋯" (更多) on the right, and the tabs 示範｜標準｜我的筆記 4｜紀錄 3 次 (坐到站 has a standard) — 示範 first',
    r.h1 === '椅子坐站' && eq(r.tabs, ['示範', '標準', '我的筆記 4', '紀錄 3 次']) && r.on === '示範' && r.sel === 'true,false,false,false' && await ev(() => !!document.querySelector('#main .exh .mm-btn[aria-label="更多"]')), r);
  check('X2 示範: one big frame with the YouTube demo (not loaded: a poster with the segment it repeats and "YouTube・title"), a row of small pictures under it (the video and the two photos) and 改示範; 怎麼做 on the right (the system steps, 目標肌群 from the body parts, and own cues under 我的補充, and the 聲音設定 row with its own 改)',
    r.frame && r.frame.poster && r.frame.tag === '0:12–0:47' && r.frame.cap === 'YouTube・椅子坐站示範' && eq(r.strip, ['yt*', 'photo', 'photo']) && eq(r.under.slice(-1), ['改示範'])
    && r.how && eq(r.how.h, ['怎麼做', '目標肌群', '器材', '我的補充', '動作要點']) && eq(r.how.btns, ['改', '改']) && await ev(() => __yt.frames.length === 0), r);
  const demoR = r.frame.r;
  await shots('x1-demo');
  r = await ev(async () => { document.querySelectorAll('#main .exd-tb')[1].click(); await __t.frames(3); return __ex(); });
  check('X3 a photo picked from the row: it fills the same frame (same place, same size)', r.frame.img && !r.frame.poster && eq(r.strip, ['yt', 'photo*', 'photo']) && same(r.frame.r, demoR), r.frame);
  await shots('x2-demo-photo');
  await ev(async () => { document.querySelectorAll('#main .exd-tb')[0].click(); await __t.frames(2); });

  // ---------- 2. 我的筆記 ----------
  r = await ev(async () => { await __tab('我的筆記'); await __t.until(() => document.querySelector('#main .ex-pane:not([hidden]) video.vp-video'), 4000); await __t.frames(2); return __ex(); });
  check('X4 我的筆記: the frame is in the same place and size as on 示範 and plays the newest video; on the right 錄影片／寫字／錄聲音, 全部 4／影片 1／文字 2／聲音 1 and the notes newest first (the text written in a training is one of them)',
    r.on === '我的筆記' && same(r.frame.r, demoR) && r.frame.video && eq(r.frame.pills, ['1×', '重複播放']) && eq(r.list.add, ['錄影片', '寫字', '錄聲音']) && eq(r.list.filter, ['全部 4', '影片 1', '文字 2', '聲音 1'])
    && eq(r.list.rows.map(x => [x[0], x[4]]), [['video', true], ['text', false], ['voice', false], ['text', false]]) && r.list.rows[0][2] === '訓練時' && r.list.rows[1][2] === '起立前先把腳往後收一點，比較好站。'
    && r.list.rows[2][2] === '訓練時・第 1 組後' && r.list.rows[2][3] === '0:21' && /★ 主要/.test(r.list.rows[0][1]) && r.src && r.src[1] === '訓練時', r);
  check('X5 under the video: ★ 主要影片 (it is the only one), and what can be done with it in plain words: 刪除, 存到這台裝置, 加備註 (no second "⋯")', eq(r.acts, ['★ 主要影片']) && eq(r.links, ['刪除', '存到這台裝置', '加備註']), [r.acts, r.links]);
  // 真的按一下（用程式按的，瀏覽器不讓有聲音的影片自己播）
  const at = await ev(() => { const v = document.querySelector('#main .ex-pane:not([hidden]) video.vp-video'), b = [...document.querySelectorAll('#main .ex-pane:not([hidden]) .exn-r')].find(x => x.textContent.includes('訓練時')); b.scrollIntoView({ block: 'nearest' }); const q = b.getBoundingClientRect(); return { was: v.paused, x: q.left + q.width / 2, y: q.top + q.height / 2 }; });
  for (const type of ['mousePressed', 'mouseReleased']) await p.send('Input.dispatchMouseEvent', { type, x: at.x, y: at.y, button: 'left', clickCount: 1 });
  let play = await ev(async () => { const v = () => document.querySelector('#main .ex-pane:not([hidden]) video.vp-video'); await __t.until(() => v() && !v().paused, 4000).catch(() => {}); const now = v().paused; v().pause(); window.scrollTo(0, 0); await __t.frames(2); return { now }; }); play.was = at.was;
  check('X5b the video waits until it is asked for; a tap on its row plays it', play.was === true && play.now === false, play);
  const list0 = r.list.r, rows0 = r.list.rowsR;
  await shots('x3-notes');
  r = await ev(async () => { await __row('起立前'); return __ex(); });
  check('X6 a text note picked: its words fill the same frame; under it 刪除 and 修改; the list does not move', r.frame.text === '起立前先把腳往後收一點，比較好站。' && same(r.frame.r, demoR) && eq(r.acts, []) && eq(r.links, ['刪除', '修改'])
    && same(r.list.r, list0) && same(r.list.rowsR, rows0) && eq(r.list.rows.map(x => x[4]), [false, true, false, false]), r);
  await shots('x4-notes-text');
  r = await ev(async () => { await __row('第 1 組後'); return __ex(); });
  check('X7 a voice note picked: a player in the middle of the frame (its length); under it 刪除, 存到這台裝置, 加備註', r.frame.vc === '0:21' && same(r.frame.r, demoR) && eq(r.links, ['刪除', '存到這台裝置', '加備註']) && r.src[1] === '訓練時・第 1 組後', r);
  await shots('x5-notes-voice');
  r = await ev(async () => { await __t.click('文字 2'); const a = __ex(); await __t.click('全部 4'); return { a, b: __ex() }; });
  check('X8 the filter shows one kind (文字: only the text notes) and 全部 brings all back; the list card keeps its size', eq(r.a.list.rows.map(x => x[0]), ['text', 'text']) && r.a.list.filterOn === '文字 2' && same(r.a.list.r, list0) && r.b.list.rows.length === 4, r.a.list);

  // 寫字：在左邊的框裡
  r = await ev(async () => { await __t.click('寫字'); const a = __ex(); a.focus = document.activeElement === document.querySelector('#main .exf-compose textarea'); return a; });
  check('X9 寫字: the frame turns into a big text box (focused, same size), 寫字 is marked, under it today and 取消 / 存好了; the list stays where it was; no window opens',
    r.frame.ta && r.focus && same(r.frame.r, demoR) && eq(r.list.addOn, ['寫字']) && eq(r.acts, ['取消', '存好了']) && r.src[1] === '寫字' && !r.modal && same(r.list.r, list0) && same(r.list.rowsR, rows0) && eq(r.list.rows.map(x => x[4]), [false, false, false, false]), r);
  await ev(() => { const t = document.querySelector('#main .exf-compose textarea'); t.value = '今天站起來比較穩，下次試試看不扶椅子。'; });
  await shots('x6-write');
  r = await ev(async () => { await __t.click('存好了'); await __t.until(() => !document.querySelector('#main .exf-compose'), 3000); await __t.frames(2); return __ex(); });
  check('X10 存好了: the new note is kept and shown in the frame, first in the list and picked; the tab says 我的筆記 5',
    r.frame.text === '今天站起來比較穩，下次試試看不扶椅子。' && r.list.rows[0][0] === 'text' && r.list.rows[0][4] && r.tabs[2] === '我的筆記 5' && eq(r.list.addOn, []) && eq(r.links, ['刪除', '修改']), r);
  r = await ev(async () => { await __t.click('修改', document.querySelector('#main .ex-pane:not([hidden]) .ex-links')); const t = document.querySelector('#main .exf-compose textarea'); const a = { val: t.value, src: __ex().src };
    t.value = '今天站起來比較穩，下次試試看不扶椅子（教練說可以）。'; await __t.click('存好了'); await __t.until(() => !document.querySelector('#main .exf-compose'), 3000); await __t.frames(2);
    return { ...a, after: __ex(), n: [...S.notes.values()].filter(x => /教練說可以/.test(x.text)).length }; });
  check('X11 改 opens the same text in the frame ("改筆記"); saving changes that note', r.val === '今天站起來比較穩，下次試試看不扶椅子。' && r.src[1] === '改筆記' && r.n === 1 && /教練說可以/.test(r.after.frame.text), r);

  // 錄聲音：在左邊的框裡
  r = await ev(async () => { await __t.click('錄聲音'); await __t.until(() => { const b = document.querySelector('#main .exf-rec .vr-btn'); return b && b.textContent === '停'; }, 8000); await __t.sleep(1200);
    const a = __ex(); a.time = document.querySelector('#main .exf-rec .vr-time').textContent; a.bars = document.querySelectorAll('#main .exf-rec .vr-meter i').length; return a; });
  check('X12 錄聲音: recording starts in the frame (a big red 停, the time out of 3:00, the level bars), 錄聲音 is marked, under it only 取消; same frame, the list does not move, no window',
    r.frame.cls.includes('exf-rec') && eq(r.frame.btns, ['停']) && /^0:0[1-2] \/ 3:00$/.test(r.time) && r.bars === 14 && eq(r.list.addOn, ['錄聲音']) && eq(r.acts, ['取消']) && same(r.frame.r, demoR) && !r.modal && same(r.list.r, list0), r);
  await shots('x7-voice-rec');
  r = await ev(async () => { document.querySelector('#main .exf-rec .vr-btn').click(); await __t.until(() => document.querySelector('#main .exf-rec .vc'), 8000); await __t.frames(2); return __ex(); });
  check('X13 停: the recording plays back in the same frame, with 重錄 / 存好了', /^0:0\d$/.test(r.frame.vc) && eq(r.acts, ['重錄', '存好了']) && same(r.frame.r, demoR), r);
  await shots('x8-voice-done');
  r = await ev(async () => { await __t.click('存好了'); await __t.until(() => !document.querySelector('#main .exf-rec'), 6000); await __t.frames(2); return __ex(); });
  check('X14 存好了: the voice note is kept, first in the list, picked and playable in the frame; 我的筆記 6', r.list.rows[0][0] === 'voice' && r.list.rows[0][4] && r.list.rows[0][2] === '錄聲音' && /^0:0\d$/.test(r.frame.vc) && r.tabs[2] === '我的筆記 6', r);
  r = await ev(async () => { window.__deny = true; await __t.click('錄聲音'); await __t.until(() => document.querySelector('#main .exf-rec .vr-warn'), 4000); await __t.frames(2);
    const a = __ex(); a.warn = document.querySelector('#main .exf-rec .vr-warn b').textContent; a.warnBtn = __btns(document.querySelector('#main .exf-rec .vr-warn')); return a; });
  check('X15 the microphone refused: "麥克風沒有打開" with 再試一次 inside the frame, 改用寫的 / 關閉 under it — no browser dialog', r.warn === '麥克風沒有打開' && eq(r.warnBtn, ['再試一次']) && eq(r.acts, ['改用寫的', '關閉']) && same(r.frame.r, demoR) && r.alerts === 0, r);
  await shots('x9-voice-refused');
  r = await ev(async () => { await __t.click('改用寫的'); const a = __ex(); await __t.click('取消'); window.__deny = false; return { a, b: __ex() }; });
  check('X16 改用寫的 switches the frame to writing; 取消 goes back to the picked note', r.a.frame.ta && eq(r.a.list.addOn, ['寫字']) && !r.b.frame.ta && r.b.list.rows.some(x => x[4]), r);

  // 一則筆記下面寫著可以做的事
  r = await ev(async () => { await __row('訓練時'); const o = { names: [...document.querySelectorAll('#main .ex-pane:not([hidden]) .ex-links .rlink')].map(b => b.getAttribute('aria-label') || b.textContent) }, d = window.downloadBlob; document.querySelectorAll('#toast-root > *').forEach(t => t.remove());
    let name = null; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { name = this.download; };
    await __t.click('存到這台裝置', document.querySelector('#main .ex-pane:not([hidden]) .ex-links')); await __t.until(() => name, 3000); HTMLAnchorElement.prototype.click = c; await __t.frames(2); return { ...o, name, toast: (document.querySelector('#toast-root .toast') || {}).textContent }; });
  check('X17 存到這台裝置 saves the video under the exercise\'s name and says so; 刪除 is read out as 刪除這段影片', eq(r.names, ['刪除這段影片', '存到這台裝置', '加備註']) && /^椅子坐站_\d{4}-\d\d-\d\d\.(webm|mp4)$/.test(r.name) && r.toast === '開始下載：' + r.name, r);
  await shots('x10-note-menu', { keepScroll: true });
  r = await ev(async () => { await __t.click('加備註', document.querySelector('#main .ex-pane:not([hidden]) .ex-links')); await __t.until(() => __t.modal(), 2000); const m = __t.modal(); m.querySelector('input').value = '教練在旁邊'; await __t.click('存好了', m); await __t.until(() => !__t.modal(), 2000); await __t.frames(2); return __ex(); });
  check('X18 加備註: the note shows in the list and under the frame', r.list.rows.find(x => x[0] === 'video')[2] === '訓練時・教練在旁邊' && r.src[1] === '訓練時・教練在旁邊', r);
  r = await ev(async id => { await __row('第 1 組後'); await __t.click('刪除', document.querySelector('#main .ex-pane:not([hidden]) .ex-links')); await __t.until(() => __t.modal(), 2000);
    const m = __t.modal(), t = m.querySelector('h2').textContent; await __t.click('刪除', m); await __t.until(() => !S.videos.has(id) && __ex().tabs[1] === '我的筆記 5', 3000); await __t.frames(3); return { t, gone: !S.videos.has(id), blob: await DB.has('blobs', id), ex: __ex() }; }, ids.voice);
  check('X19 刪除這段聲音 asks in the page\'s own window, then removes it (and its sound); 我的筆記 5', r.t === '刪除這段聲音？' && r.gone && !r.blob && r.ex.tabs[2] === '我的筆記 5' && r.ex.alerts === 0, r);

  // 右上角「⋯」
  r = await ev(async () => { const b = document.querySelector('#main .exh .mm-btn'); b.click(); await __t.frames(2); const a = __menu(document.querySelector('#main .exh')); return { a, ex: __ex() }; });
  check('X20 the page\'s "⋯": 改名稱和說明, 其他名稱, 和別的動作是同一個, 上傳影片檔, 刪除這個動作', eq(r.a, ['改名稱和說明', '其他名稱', '和別的動作是同一個', '上傳影片檔', '刪除這個動作']) && r.ex.over === 0, r);
  await shots('x11-page-menu', { keepScroll: true });
  r = await ev(async () => { document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); await __t.frames(2); const esc = __menu(document.querySelector('#main .exh'));
    document.querySelector('#main .exh .mm-btn').click(); await __t.frames(2); document.querySelector('#main .exh h1').dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); await __t.frames(2);
    return { esc, away: __menu(document.querySelector('#main .exh')) }; });
  check('X21 the menu closes with Esc and with a tap anywhere else', r.esc === null && r.away === null, r);

  // ---------- 3. 紀錄 ----------
  r = await ev(async () => { await __tab('紀錄'); const p = __pane(); return { ex: __ex(), chart: !!p.querySelector('.card svg'), h: (p.querySelector('.card h2') || {}).textContent,
    rows: [...p.querySelectorAll('tbody tr')].map(tr => [tr.children[0].textContent, tr.children[2].textContent, [...tr.querySelectorAll('.ex-nb')].map(b => b.getAttribute('aria-label'))]) }; });
  check('X22 紀錄: the chart and the table of every time, newest first; the 筆記 column counts that day\'s video, voice and text',
    r.ex.on === '紀錄' && r.chart && /（下）$/.test(r.h) && r.rows.length === 3 && eq(r.rows.map(x => x[2]), [['影片 1'], ['文字 1'], []]) && r.ex.over === 0, r);
  await shots('x12-records');
  r = await ev(async () => { document.querySelector('#main .ex-pane:not([hidden]) .ex-nb').click(); await __t.frames(3); return __ex(); });
  check('X23 the video count in the table opens 我的筆記 with that video picked', r.on === '我的筆記' && r.frame.video && r.list.rows.find(x => x[4])[0] === 'video', r);
  r = await ev(async id => { await __tab('紀錄'); await __t.go('#/library'); await __t.go('#/exercise/' + id); await __t.until(() => document.querySelector('#main .ex-tabs'), 3000); await __t.frames(2); return __ex(); }, ids.sq);
  check('X24 leaving the page and coming back keeps the tab you were on', r.on === '紀錄', r.on);

  // ---------- 4. 改示範 ----------
  r = await ev(async () => { await __tab('示範'); await __t.click('改示範'); const m = __t.modal();
    return { t: m.querySelector('h2').textContent, tiles: [...m.querySelectorAll('.dm-opt')].map(b => [b.textContent.trim(), b.getAttribute('aria-pressed')]), url: m.querySelector('[aria-label="YouTube 網址"]').value,
      from: m.querySelector('[aria-label="從哪裡開始"]').value, to: m.querySelector('[aria-label="播到哪裡"]').value, foot: __btns(m.querySelector('.modal-foot')), over: __t.overflow() }; });
  check('X25 改示範: three choices on top (YouTube 影片 and 動作庫的照片 both ticked, 自己的照片), the YouTube address and the segment filled in; 拿掉示範 / 取消 / 連結',
    r.t === '改示範｜椅子坐站' && eq(r.tiles, [['YouTube 影片', 'true'], ['動作庫的照片', 'true'], ['自己的照片', 'false']]) && r.url === 'https://www.youtube.com/watch?v=AbCdEfGhIjK'
    && r.from === '0:12' && r.to === '0:47' && eq(r.foot, ['拿掉示範', '取消', '連結']), r);
  await shots('x13-demo-dialog', { keepScroll: true });
  r = await ev(async () => { const m = __t.modal(), box = __r(m); m.querySelector('.dm-opt').click(); await __t.frames(2);
    return { pressed: m.querySelector('.dm-opt').getAttribute('aria-pressed'), dim: m.querySelector('.modal-body .stack, .stack').classList.contains('yt-off'), foot: __btns(m.querySelector('.modal-foot')), same: JSON.stringify(__r(m)) === JSON.stringify(box) }; });
  check('X26 unticking YouTube greys out its fields (they stay where they are) and the button becomes 存好了', r.pressed === 'false' && r.dim && eq(r.foot, ['拿掉示範', '取消', '存好了']) && r.same, r);
  r = await ev(async id => { await __t.click('存好了', __t.modal()); await __t.until(() => !__t.modal(), 3000); await __t.frames(3); return { yt: S.exercises.get(id).yt || null, ex: __ex() }; }, ids.sq);
  check('X27 saved without YouTube: the demo is the photos only (two small pictures), the frame keeps its size', r.yt === null && r.ex.frame.img && eq(r.ex.strip, ['photo*', 'photo']) && same(r.ex.frame.r, demoR), r);
  r = await ev(async id => { await __t.click('改示範'); const m = __t.modal();
    const u = m.querySelector('[aria-label="YouTube 網址"]'); u.value = 'https://youtu.be/ZyXwVuTsRqP?t=5'; u.dispatchEvent(new Event('input', { bubbles: true }));
    const n = m.querySelector('[aria-label="名稱"]'); n.value = '另一支坐站'; n.dispatchEvent(new Event('input', { bubbles: true })); await __t.frames(2);
    await __t.click('連結', m); await __t.until(() => !__t.modal(), 3000); await __t.frames(3); return { yt: S.exercises.get(id).yt, ex: __ex(), frames: __yt.frames.length }; }, ids.sq);
  check('X28 typing a new address ticks YouTube again by itself: both are used — the video first, then the photos; still nothing loaded from YouTube', r.yt && r.yt.id === 'ZyXwVuTsRqP' && r.yt.title === '另一支坐站' && eq(r.ex.strip, ['yt*', 'photo', 'photo']) && r.frames === 0, r);
  r = await ev(async id => { await __t.click('改示範'); const m = __t.modal(); m.querySelectorAll('.dm-opt')[1].click(); await __t.until(() => __t.modal() !== m, 2000); await __t.frames(2);
    const pk = __t.modal(), o = { t: pk.querySelector('h2').textContent, foot: __btns(pk.querySelector('.modal-foot')) }; await __t.click('不用動作庫的照片', pk); await __t.frames(2);
    o.tiles = [...m.querySelectorAll('.dm-opt')].map(b => b.getAttribute('aria-pressed')); o.cat = S.exercises.get(id).catalogId; await __t.click('取消', m); await __t.until(() => !__t.modal(), 2000);
    o.after = S.exercises.get(id).catalogId; return o; }, ids.sq);
  check('X29 動作庫的照片 opens the catalog to pick a set (or 不用動作庫的照片); nothing is saved until 連結/存好了 — 取消 keeps the photos', r.foot.includes('不用動作庫的照片') && eq(r.tiles, ['true', 'false', 'false']) && r.cat === 'Bodyweight_Squat' && r.after === 'Bodyweight_Squat', r);

  // ---------- 5. 新的動作：什麼都沒有 ----------
  r = await go(ids.nw);
  check('X30 a new exercise: 示範 is an empty dashed frame with "＋ 加示範", 怎麼做 has only "寫怎麼做" and the 聲音設定 row; tabs 我的筆記 0, 紀錄 0 次',
    r.on === '示範' && r.frame.cls === 'exf-empty' && eq(r.frame.btns, ['加示範']) && eq(r.how.btns, ['寫怎麼做', '改']) && eq(r.how.h, ['怎麼做']) && eq(r.tabs, ['示範', '我的筆記 0', '紀錄 0 次']) && same(r.frame.r, demoR), r);
  await shots('x14-empty-demo');
  r = await ev(async () => { await __tab('我的筆記'); return __ex(); });
  check('X31 a new exercise, 我的筆記: the same empty frame, the three buttons on the right, no filter yet', r.frame.cls === 'exf-empty' && eq(r.list.add, ['錄影片', '寫字', '錄聲音']) && eq(r.list.filter, []) && r.list.rows.length === 0, r);
  await shots('x15-empty-notes');
  r = await ev(async () => { await __tab('紀錄'); return { t: __pane().textContent }; });
  check('X32 a new exercise, 紀錄: "還沒有做過這個動作。"', r.t === '還沒有做過這個動作。', r);
  r = await ev(async () => { await __tab('示範'); await __t.click('加示範'); const m = __t.modal(); const o = { t: m.querySelector('h2').textContent, tiles: [...m.querySelectorAll('.dm-opt')].map(b => [b.textContent.trim(), b.getAttribute('aria-pressed')]), foot: __btns(m.querySelector('.modal-foot')) };
    await __t.click('取消', m); await __t.until(() => !__t.modal(), 2000); return o; });
  check('X33 加示範 opens 改示範 with YouTube ticked and no 拿掉示範', r.t === '改示範｜扶椅側抬腿' && r.tiles[0][1] === 'true' && eq(r.foot, ['取消', '連結']), r);

  // ---------- 6. 手機 ----------
  await p.size(390, 844);
  r = await go(ids.sq);
  const narrow = await ev(async () => { const f = __frame(), how = __pane().querySelector('.ex-how'); const a = { f: __r(f), how: __r(how), tab: __r(document.querySelector('#main .ex-tabs .rtab')) };
    await __tab('我的筆記'); const l = __pane().querySelector('.exn-list'); a.list = __r(l); a.f2 = __r(__frame()); a.over = __t.overflow(); return a; });
  check('X34 phone: one column — the frame on top, 怎麼做 / the list under it; the tabs are big enough to press; nothing sticks out sideways',
    narrow.how[1] > narrow.f[1] + narrow.f[3] - 1 && narrow.list[1] > narrow.f2[1] + narrow.f2[3] - 1 && narrow.tab[3] >= 48 && narrow.over === 0 && same(narrow.f, narrow.f2), narrow);
  await p.size(1728, 1000);

  const bad = overs.filter(o => o[2] > 0);
  check('X35 nothing sticks out sideways at 1728, 1280 and 390 on any of these screens', bad.length === 0, bad);
  r = await ev(() => ({ alerts: __alerts }));
  check('X36 no browser dialogs', r.alerts === 0, r);
  const errs = p.errs.filter(e => !/youtube|ytimg|ERR_NAME_NOT_RESOLVED|favicon/i.test(e));
  check('X37 no errors in the page', errs.length === 0, errs);
  await p.close(); srv.close();
  console.log(`\n${pass} passed, ${fail} failed${fail ? '' : ''}   截圖：${OUT}`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// 看自己錄的一段影片，視窗下面「刪除｜存到這台裝置｜分享」。新手測試第三十五輪：只刪一段影片、紀錄留著，8 位只有 1 位做到，都找到那一段、打開來看了，那裡沒有刪除（只有動作頁的「⋯」裡面有）；
// 有 1 位按到那一組的垃圾桶，連做了幾下都不見了。
//   node test/web/vid_del.js      SITE_DIR（沒給就自己準備一份）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js'); const { FREE } = require('./lib/free.js');
const { SITE_DIR } = prepare(); const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const J = JSON.stringify;

(async () => {
  const p = await open(FILE, 'vid_del', { media: true, plans: 0 }); const { ev } = p;
  await p.size(390, 664); await ev(FREE);
  await ev(async () => {
    const at = (n, h, m) => { const d = addDays(new Date(), n); d.setHours(h, m, 0, 0); return d.toISOString(); };
    window.__q = (s, e = document) => e.querySelector(s); window.__all = (s, e = document) => [...e.querySelectorAll(s)]; window.__day = n => ymd(addDays(new Date(), n));
    const exs = [['vd_0', '測試深蹲'], ['vd_1', '測試伏地挺身']];
    await commitPlanImport(validatePlan({ schema: 'workout-plan/v1', title: '在家練', notes: '', exercises: exs.map(([id, name]) => ({ id, name, bodyParts: ['腿'], cues: [] })), weekOf: ymd(mondayOf(new Date())), sessions: [{ title: '全身', day: dayKeyOf(ymd()), items: exs.map(([exerciseId]) => ({ exerciseId, sets: 2, reps: 10, restSec: 60 })) }] }));
    for (const d of [...S.schedule.keys()]) S.schedule.delete(d); await saveSchedule();
    /* 錄一小段（畫布當鏡頭） */
    window.__vid = async (ex, logId, recordedAt, more = {}) => { const c = document.createElement('canvas'); c.width = 120; c.height = 200; const x = c.getContext('2d'), rec = new MediaRecorder(c.captureStream(20)), ch = []; rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(r => { rec.onstop = r; }); rec.start();
      for (let i = 0; i < 8; i++) { x.fillStyle = i % 2 ? '#a33' : '#357'; x.fillRect(0, 0, 120, 200); await __t.sleep(50); } rec.stop(); await done; return addVideo(ex && S.exercises.get(ex), new Blob(ch, { type: rec.mimeType.split(';')[0] }), { source: 'camera', logId, recordedAt, ...more }); };
    /* 一筆做完的紀錄，每個動作一段影片，掛在第一組上 */
    window.__mk = async (id, n, sets, more = {}) => { const items = []; for (const [k, reps] of sets) { const v = await __vid(exs[k][0], id, at(n, 18, 5 + k)); items.push({ exerciseId: exs[k][0], name: exs[k][1], bodyParts: ['腿'], planned: null, phase: 'wrap', done: true, startedAt: at(n, 18, 5 + k), endedAt: at(n, 18, 6 + k), sets: reps.map((r, i) => ({ startedAt: at(n, 18, 5 + k), endedAt: at(n, 18, 6 + k), elapsedSec: 30, reps: r, durationSec: null, weightKg: 0, ...(i ? {} : { videoId: v.id }) })), note: '', videoIds: [v.id] }); }
      const l = { id, planId: null, sessionId: null, free: true, planTitle: '', sessionTitle: '直接開始', date: __day(n), startedAt: at(n, 18, 5), endedAt: at(n, 18, 20), status: 'done', note: '', cursor: 0, items, ...more }; await persist('logs', l); S.logs.set(id, l); return l; };
    window.__see = async (n, o = {}) => { Object.assign(statsState, { tab: 'today', unit: 'ex', last: 'today', ty: null, sub: null, week: null, month: null, year: null, ym: null, exId: null, detail: false, showEdit: false, back: false, step: null, list: false, jump: false, pick: 0, day: n ? __day(n) : null, who: null, dopen: null, dsel: null, wopen: null, ...o }); if (location.hash !== '#/stats') location.hash = '#/stats'; else refresh(); await __t.until(() => __q('.rbig h1'), 4000); await __t.sleep(250); };
    window.__open = async b => { b.click(); await __t.until(() => __t.modal() && __q('.modal-foot .btn', __t.modal()), 4000); const s = __all('.modal-foot .btn', __t.modal())[1]; await __t.until(() => !s.disabled, 4000); await __t.frames(2); return __t.modal(); };
    window.__foot = m => __all('.modal-foot .btn', m).map(b => { const r = b.getBoundingClientRect(); return { t: b.textContent.trim(), w: Math.round(r.width), y: Math.round(r.top), in: r.bottom <= innerHeight && r.top > 0, cut: b.scrollWidth > b.clientWidth + 1, off: b.disabled }; });
    window.__sets = l => l.items.map(i => i.sets.map(s => s.reps)); window.__vids = l => l.items.map(i => i.videoIds.length);
    window.__L = await __mk('v-1', -1, [[0, [15, 14, 13]], [1, [8, 7]]]);
  });

  // ---------- 1. 視窗長什麼樣 ----------
  for (const [w, h] of [[390, 664], [360, 640], [1280, 800]]) { await p.size(w, h);
    const r = await ev(async () => { await __see(-1, { pick: 1 }); const m = await __open(__q('.rpanel .nt-th')); await __t.until(() => __q('.vp-stage', m).getBoundingClientRect().height > 150, 3000);   /* 影片讀到尺寸、框排好了再量（慢的機器剛打開還沒排好） */
      const s = __q('.vp-stage', m).getBoundingClientRect(), f = __foot(m); __q('.modal-x', m).click(); await __t.until(() => !__t.modal(), 3000);
      return { h2: __q('h2', m).textContent, f, seen: s.top >= 0 && s.bottom <= f[0].y + 1 && s.height > 150, over: document.documentElement.scrollWidth - innerWidth }; });
    check(`V1 ${w}: the window that plays a recording has 刪除 and 存到這台裝置 under the video, equally wide, on one row, on the screen together with the whole video`,
      r.h2.startsWith('測試伏地挺身｜') && J(r.f.map(x => x.t)) === J(['刪除', '存到這台裝置']) && new Set(r.f.map(x => x.w)).size === 1 && new Set(r.f.map(x => x.y)).size === 1 && r.f.every(x => x.in && !x.cut && !x.off) && r.seen && r.over <= 0, r); }
  await p.size(390, 664);
  let r = await ev(async () => { const got = []; const n0 = navigator.canShare, s0 = navigator.share, dl = HTMLAnchorElement.prototype.click; Object.defineProperty(navigator, 'canShare', { value: () => true, configurable: true }); Object.defineProperty(navigator, 'share', { value: async x => { got.push(x.files.map(f => [f.name, f.size > 100, f.type])); }, configurable: true });
    HTMLAnchorElement.prototype.click = function () { if (this.download) got.push(this.download); else dl.call(this); };
    await __see(-1); const m = await __open(__q('.rpanel .nt-th')), f = __foot(m); await __t.click('存到這台裝置', m); await __t.click('分享', m); HTMLAnchorElement.prototype.click = dl; delete navigator.canShare; delete navigator.share; __q('.modal-x', m).click(); await __t.until(() => !__t.modal(), 3000); return { f, got, day: __day(-1).replace(/-/g, '-') }; });
  check('V2 where files can be shared there is a third button of the same width; saving and sharing give a file named after the exercise and the day', J(r.f.map(x => x.t)) === J(['刪除', '存到這台裝置', '分享']) && new Set(r.f.map(x => x.w)).size === 1 && new Set(r.f.map(x => x.y)).size === 1 && r.f.every(x => !x.cut && x.in) && r.got[0] === `測試深蹲_${r.day}.webm` && J(r.got[1]) === J([[r.got[0], true, 'video/webm']]), r);

  // ---------- 2. 看那一天的時候刪一段：只刪影片 ----------
  r = await ev(async () => { await __see(-1, { pick: 1 }); const b = __q('.rpanel .nt-th'); b.scrollIntoView({ block: 'center' }); await __t.sleep(100); const y = scrollY, m = await __open(b), id = __L.items[1].videoIds[0], o = {}; await __t.click('刪除', m); await __t.until(() => /刪除這段影片/.test(__q('h2', __t.modal()).textContent), 3000);
    o.ask = __q('.modal-msg', __t.modal()).textContent; o.when = fmtDateTime(S.videos.get(id).recordedAt); await __t.click('取消', __t.modal()); o.no = [S.videos.has(id), !!__t.modal(), __vids(__L)]; await __t.click('刪除', __t.modal()); await __t.until(() => /刪除這段影片/.test(__q('h2', __t.modal()).textContent), 3000); await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 4000); await __t.sleep(200);
    const db = await DB.get('logs', 'v-1'); return { ...o, toast: __t.lastToast(), has: [S.videos.has(id), !!await DB.get('videos', id), !!await DB.get('blobs', id)], sets: __sets(db), vids: __vids(db), tie: db.items[1].sets.some(s => 'videoId' in s), h2: __q('.rpanel h2').textContent, th: __all('.rpanel .nt-th').length, rows: __all('.rpanel .rset').length, cams: __all('.rvid-mark').length, y: Math.abs(scrollY - y) < 3 || scrollY + innerHeight >= document.documentElement.scrollHeight - 3, day: statsState.day === __day(-1), hash: location.hash }; });
  check('V3 deleting asks first, says which recording and that the sets stay; 取消 keeps it and goes back to the video; 刪除 takes away that recording only: the sets and the other recording stay, the same exercise of the same day is still on the screen without it',
    r.ask === `${r.when} 錄的影片會永久刪除，無法復原。\n做了幾下的紀錄會留著。` && J(r.no) === J([true, true, [1, 1]]) && r.toast === '影片已刪除' && r.has.every(x => !x) && J(r.sets) === J([[15, 14, 13], [8, 7]]) && J(r.vids) === J([1, 0]) && !r.tie && r.h2.startsWith('測試伏地挺身') && r.th === 0 && r.rows === 2 && r.cams === 1 && r.y && r.day && r.hash === '#/stats', r);

  // ---------- 3. 修改的表單裡 ----------
  r = await ev(async () => { await __see(-1); await __t.click('修改昨天的紀錄'); await __t.until(() => __q('.rdetail .log-item'), 3000); const b = __t.find(/^這次錄的影片/); const m = await __open(b); await __t.click('刪除', m); await __t.until(() => /刪除這段影片/.test(__q('h2', __t.modal()).textContent), 3000); await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 4000); await __t.sleep(150);
    const o = { b: b.textContent, form: __all('.rdetail .log-item').length, gone: !__t.find(/^這次錄的影片/), sets: __sets(await DB.get('logs', 'v-1')), vids: __vids(__L), rows: __all('.rdetail .set-row').length, cams: __all('.rvid-mark').length, head: __q('.rdetail .logcard-head').textContent }; return o; });
  check('V4 the same from the edit form: the form stays open, the button for that recording is gone, every set is still there', r.form === 2 && r.gone && J(r.sets) === J([[15, 14, 13], [8, 7]]) && J(r.vids) === J([0, 0]) && r.rows === 5 && r.cams === 0 && !/影片/.test(r.head), r);

  // ---------- 4. 心得的影片；檔案已經不在的 ----------
  r = await ev(async () => { const l = await __mk('v-2', -2, [[0, [9]]], { note: '今天很順' }); await __vid(null, 'v-2', nowISO(), { kind: 'reflection' }); await __see(-2); const o = { was: !!__q('.rrefl') }, m = await __open(__q('.rrefl')); o.h2 = __q('h2', m).textContent; await __t.click('刪除', m); await __t.until(() => /刪除這段影片/.test(__q('h2', __t.modal()).textContent), 3000); o.ask = __q('.modal-msg', __t.modal()).textContent.split('\n').length; await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 4000); await __t.sleep(200); o.refl = [!!__q('.rrefl'), !!reflOf('v-2')]; o.note = document.querySelector('#main').textContent.includes('今天很順'); o.vids = __vids(l);
    const id = l.items[0].videoIds[0]; await DB.del('blobs', id); const u = urlCache.get(id); if (u) urlCache.delete(id); __q('.rpanel .nt-th').click(); await __t.until(() => __t.modal(), 3000); await __t.sleep(300); o.none = [/找不到這段影片的檔案/.test(__t.modal().textContent), __foot(__t.modal()).map(x => x.off)]; await __t.click('刪除', __t.modal()); await __t.until(() => /刪除這段影片/.test(__q('h2', __t.modal()).textContent), 3000); await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 4000); await __t.sleep(150); o.end = [S.videos.has(id), __vids(l), __sets(l)]; return o; });
  check('V5 the recording of how it went can be deleted the same way (no word about sets), what was written stays; a recording whose file is gone can still be taken off the list, but not saved',
    r.was && r.h2.startsWith('心得｜') && r.ask === 1 && J(r.refl) === J([false, false]) && r.note && J(r.vids) === J([1]) && J(r.none) === J([true, [false, true]]) && J(r.end) === J([false, [0], [[9]]]), r);

  // ---------- 5. 完成頁 ----------
  r = await ev(async () => { const sq = await adoptCatalog(CAT.byId.get('Bodyweight_Squat')), pu = await adoptCatalog(CAT.byId.get('Pushups')); window.__clip = null; __hold(); __go(); startFree(); await __set(900); __q('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); await __pick(exName(sq.id)); await __t.until(() => __it().videoIds.length, 6000); await __next(); await __set(900); if (__t.modal()) __q('.modal-x', __t.modal()).click(); __q('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); await __pick(exName(pu.id)); await __t.until(() => __it().videoIds.length, 6000);
    const l = __log(); await __end(); await __t.until(() => __q('.fin-did'), 4000); await __t.frames(3); const btn = i => __all('.btn', __all('.fin-row')[i]).map(b => b.textContent.trim()), tile = () => __q('.fin-tiles').lastElementChild.textContent, o = { a: [btn(0), btn(1)], t0: tile(), vids: __vids(l) }, keep = l.items[0].videoIds[0];
    const m = await __open(__all('.btn', __all('.fin-row')[1]).find(b => /看影片/.test(b.textContent))); await __t.click('刪除', m); await __t.until(() => /刪除這段影片/.test(__q('h2', __t.modal()).textContent), 3000); await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 4000); await __t.sleep(250);
    return { ...o, b: [btn(0), btn(1)], t1: tile(), v2: __vids(l), keep: S.videos.has(keep), sets: l.items.map(i => i.sets.length), hash: location.hash.startsWith('#/train/'), done: l.status }; });
  check('V6 on the finish page: after deleting one, its row offers to record one again, the count goes down by one, the other row still has its own',
    J(r.a) === J([['看影片', '再錄一段影片'], ['看影片', '再錄一段影片']]) && J(r.b) === J([['看影片', '再錄一段影片'], ['補錄影片']]) && /^2/.test(r.t0) && /^1/.test(r.t1) && J(r.v2) === J([1, 0]) && r.keep && J(r.sets) === J([1, 1]) && r.hash && r.done === 'done', r);

  // ---------- 6. 心得是聲音的：同一排 ----------
  r = await ev(async () => { location.hash = '#/stats'; await __t.sleep(200); const l = await __mk('v-3', -3, [[0, [9]]], { note: '有點喘' }), ch = new Uint8Array(4000).fill(7); await addVideo(null, new Blob([ch], { type: 'audio/webm' }), { source: 'camera', logId: 'v-3', recordedAt: nowISO(), kind: 'reflection', durationSec: 6 });
    let name = null; const c = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () { if (this.download) name = this.download; else c.call(this); };
    await __see(-3); const m = await __open(__q('.rrefl')), o = { h2: __q('h2', m).textContent, f: __foot(m) }; await __t.click('存到這台裝置', m); HTMLAnchorElement.prototype.click = c; o.name = name; o.said = __t.lastToast();
    await __t.click('刪除', m); await __t.until(() => /刪除這段聲音/.test(__q('h2', __t.modal()).textContent), 3000); await __t.click('刪除', __t.modal()); await __t.until(() => !__t.modal(), 4000); await __t.sleep(200); o.refl = [!!__q('.rrefl'), !!reflOf('v-3')]; o.note = document.querySelector('#main').textContent.includes('有點喘'); o.sets = __sets(l); o.toast = __t.lastToast(); o.day = ymd(); return o; });
  check('V7 a spoken reflection has the same two buttons in its window; saving says which file is being downloaded; deleting it keeps what was written and the sets',
    r.h2.startsWith('心得｜') && J(r.f.map(x => x.t)) === J(['刪除', '存到這台裝置']) && new Set(r.f.map(x => x.w)).size === 1 && r.f.every(x => !x.cut) && r.name === `心得_${r.day}_聲音.webm` && r.said === '開始下載：' + r.name && J(r.refl) === J([false, false]) && r.note && J(r.sets) === J([[9]]) && r.toast === '聲音已刪除', r);

  // ---------- 7. 動作頁「我的筆記」：清單比畫面長，點下面的一則，看得到上面那一格換了 ----------
  r = await ev(async () => { const ex = S.exercises.get('vd_1'); for (let i = 0; i < 14; i++) { await addTextNote(ex, '第 ' + (i + 1) + ' 則筆記'); await __t.sleep(3); }   /* 同一毫秒寫的兩則分不出先後 */ exTabNext = 'notes'; location.hash = '#/exercise/vd_1'; await __t.until(() => __all('.exn-r').length > 13, 4000); await __t.sleep(200);
    const rows = __all('.exn-r'), last = rows[rows.length - 1]; last.scrollIntoView({ block: 'center' }); await __t.sleep(200); const box = () => { const b = __q('.exn-view .exf').getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)]; }, o = { a: box(), h: innerHeight }; last.click(); await __t.sleep(900); o.b = box(); o.text = __q('.exn-view .nt-text').textContent; o.on = __all('.exn-r')[rows.length - 1].classList.contains('on');
    o.links = __all('.exn-view .ex-links .rlink').map(b => { const r = b.getBoundingClientRect(); return [b.textContent, Math.round(r.height), Math.round(r.top)]; }); return o; });
  check('V8 on the exercise page of a phone, picking a note far down the list brings the box above it back onto the screen; what can be done with the note is written under it, big enough to press',
    r.a[1] < 60 && r.b[0] >= 50 && r.b[1] <= r.h && r.text === '第 1 則筆記' && r.on && J(r.links.map(x => x[0])) === J(['刪除', '修改']) && r.links.every(x => x[1] >= 40) && new Set(r.links.map(x => x[2])).size === 1, r);

  // ---------- 8. 沒有課表的首頁：同一個動作記了兩次，名稱只寫一次 ----------
  r = await ev(async () => { for (const l of [...S.logs.values()]) S.logs.delete(l.id); for (const k of [...S.plans.keys()]) S.plans.delete(k); await __mk('v-5', 0, [[0, [8]], [1, [5]]]); await __mk('v-6', 0, [[0, [15, 15]]]); location.hash = '#/'; await __t.until(() => __q('.banner'), 4000); await __t.frames(3); return [...__q('.banner > div').children].map(x => x.textContent); });
  check('V9 with no plan, the line about today names each exercise once even when it was recorded twice, and counts all the sets', J(r) === J(['今天做了 4 組', '測試深蹲、測試伏地挺身']) || J(r) === J(['今天做了 4 組', '測試伏地挺身、測試深蹲']), r);

  check('Z no errors on the page', !p.errs.length, p.errs.slice(0, 3));
  await p.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

// 直接開始、還沒選名稱的動作：錄的影片做完就存（掛在 free-unknown 底下、跟著那一筆紀錄），選了名稱再搬到那個動作；動作或整筆紀錄拿掉的時候一起刪。
// 本來拿在手上等名稱，沒選就離開的話影片就沒了（新手測試裡有人把深蹲留著沒選名稱，那一段也跟著不見）。
// 完成頁上還不知道幾下、還沒有名稱的，直接在那一列填。
//   node test/web/rec_keep.js      SITE_DIR（沒給就自己準備一份）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js'); const { FREE } = require('./lib/free.js');
const { SITE_DIR } = prepare(); const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const J = JSON.stringify, UNK = 'free-unknown';

(async () => {
  const p = await open(FILE, 'rec_keep', { media: true }); const { ev } = p;
  await p.size(390, 664); await ev(FREE);
  const NM = await ev(async () => { const sq = await adoptCatalog(CAT.byId.get('Bodyweight_Squat')), pu = await adoptCatalog(CAT.byId.get('Pushups')); window.__sq = sq.id; window.__pu = pu.id; __clip = null; __hold(); __go();
    window.__of = l => l.items.map(x => x.videoIds.map(id => (S.videos.get(id) || {}).exerciseId || null)); window.__unk = () => [...S.videos.values()].filter(v => v.exerciseId === 'free-unknown').length;
    window.__shut = async () => { __t.modal().querySelector('.modal-x').click(); await __t.until(() => !__t.modal(), 3000); };
    window.__saved = n => __t.until(() => __log().items.slice(0, n).every(x => x.videoIds.length === x.sets.length), 6000); return { sq: exName(__sq), pu: exName(__pu) }; });

  // ---------- 1. 沒選名稱也留著 ----------
  let r = await ev(async () => { startFree(); await __set(900); await __t.until(() => __it().videoIds.length, 5000); const a = __of(__log()); await __next(); await __t.until(() => __t.modal(), 3000); await __shut(); await __t.until(() => __log().cursor === 1, 3000);
    await __set(900); await __saved(2); await __t.frames(3); return { a, b: __of(__log()), ask: !!document.querySelector('#main .fr-ask'), toast: __t.lastToast(), db: (await DB.get('videos', __log().items[0].videoIds[0]) || {}).exerciseId, main: S.exercises.has('free-unknown') }; });
  check('U1 the recording of an exercise without a name is saved as soon as the set is done; closing the naming window on "換下一個動作" keeps it, and it is not asked again on the next rest screen',
    J(r.a) === J([[UNK]]) && J(r.b) === J([[UNK], [UNK]]) && !r.ask && r.db === UNK && !r.main && !/沒有留下/.test(r.toast || ''), r);
  r = await ev(async () => { await __end(); if (__t.modal()) await __shut(); await __t.until(() => document.querySelector('.fin-did'), 4000); await __t.frames(3); const f = __fin(); [...document.querySelector('.fin-row').querySelectorAll('.btn')].find(b => /看影片/.test(b.textContent)).click(); await __t.until(() => __t.modal(), 3000);
    const v = __t.modal().querySelector('video'); await __t.until(() => v.readyState > 1, 4000); const o = { f, t: __t.modal().querySelector('h2').textContent, over: document.documentElement.scrollWidth - innerWidth }; await __shut(); return o; });
  check('U2 the finish page: both rows ask "是哪個動作？" and "做了幾下？" and have "看影片"; it plays that set',
    J(r.f) === J([1, 2].map(n => [`第 ${n} 個動作`, '1 組', null, '看影片', ['是哪個動作？', '做了幾下？|']])) && r.t.startsWith('影片｜') && r.over === 0, r);
  /* 完成頁：名稱、下數都在那一列填；兩個都沒有名稱的，選了一個只搬它自己那一段 */
  r = await ev(async nm => { const b = [...document.querySelectorAll('.fin-who')].map(x => x.getBoundingClientRect()), s = document.querySelector('.fin-ask .stepper').getBoundingClientRect(); document.querySelectorAll('.fin-who')[1].click(); await __t.until(() => __t.modal(), 3000); await __pick(nm); await __t.sleep(300); await __t.frames(2);
    return { tap: [Math.min(...b.map(x => x.height)) >= 44, s.height >= 44], of: __of(__log()), ids: [__log().items[1].exerciseId === __pu, S.exercises.get(__pu).primaryVideoId === __log().items[1].videoIds[0]], f: __fin() }; }, NM.pu);
  check('U3 naming the second one there moves its own recording only (it becomes the picture of that exercise); the first one still has its own', r.tap.every(x => x) && r.of[0][0] === UNK && r.of[1][0] !== UNK && r.ids.every(x => x) && J(r.f[1]) === J([NM.pu, '1 組', null, '看影片,再錄一段影片', ['做了幾下？|']]), r);

  // ---------- 2. 離開以後在紀錄裡看得到，選了名稱就搬過去 ----------
  r = await ev(async () => { await __t.click('看紀錄', document.querySelector('#main')); await __t.until(() => document.querySelector('.rpanel'), 4000); await __t.frames(4); const l = __log(); Object.assign(statsState, { dopen: { date: l.date, id: l.id }, dsel: { date: l.date, kind: 'i', id: l.id, n: 0 } }); route(); await __t.until(() => document.querySelector('.rpanel .nt-rp'), 4000);
    const q = document.querySelector('.rpanel'), h = [...q.querySelectorAll('h3')].map(x => x.textContent); return { nm: q.querySelector('h2').textContent, h, thumb: q.querySelectorAll('.nt-rp .nt-th').length }; });
  check('U4 the record of that day: the exercise without a name shows its recording under "影片和筆記"', /未辨識的動作 1/.test(r.nm) && r.h.includes('影片和筆記') && r.thumb === 1, r);
  r = await ev(async nm => { document.querySelector('.rpanel .rn-b').click(); await __t.until(() => __t.modal(), 3000); await __pick(nm); await __t.sleep(300); const l = __log(), v = S.videos.get(l.items[0].videoIds[0]); return { ok: l.items[0].exerciseId === __sq && v.exerciseId === __sq, db: (await DB.get('videos', v.id)).exerciseId === __sq, left: __unk() }; }, NM.sq);
  check('U5 choosing the name there moves the recording to that exercise; nothing is left without a name', r.ok && r.db && r.left === 0, r);

  // ---------- 3. 做到一半離開 ----------
  r = await ev(async nm => { startFree(); await __set(900); await __t.until(() => __it().videoIds.length, 5000); const l = __log(); await __t.go('#/'); await __t.sleep(300); await __t.go('#/train/' + l.id); await __t.until(() => document.querySelector('#main .rs-clip video'), 5000); const v = document.querySelector('#main .rs-clip video'); await __t.until(() => v.readyState > 1, 4000); const a = { of: __of(l), who: __now().who };
    document.querySelector('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); const w = !!__t.modal().querySelector('.rn-done video'); await __pick(nm); await __t.sleep(300); return { a, w, of: __of(l), sq: l.items[0].exerciseId === __sq, left: __unk() }; }, NM.sq);
  check('U6 leaving in the middle of a workout and coming back: the rest screen still replays that set (it used to be gone) and asks which exercise it was; choosing one moves the recording', J(r.a.of) === J([[UNK]]) && r.a.who === '剛剛做的是哪個動作？' && r.w && r.sq && r.left === 0, r);

  // ---------- 4. 不要的不留 ----------
  r = await ev(async () => { const l = __log(), n = S.videos.size; await __next(); await __t.until(() => __log().cursor === 1, 3000); await __set(900); await __t.until(() => __it().videoIds.length, 5000); const had = __unk(); document.querySelector('#main .tr-back1').click(); await __t.until(() => __it().phase === 'set', 3000); __it().setStartedAt = Date.now(); await __t.click('按錯了，取消這一組', document.querySelector('#main')); await __t.until(() => __log().cursor === 0 && __it().phase === 'rest', 3000); await __t.sleep(400);
    return { had, items: l.items.length, left: __unk(), n: S.videos.size - n }; });
  check('U7 a set done, taken back with "回到上一步" and then "按錯了，取消這一組": that exercise is gone from the workout and so is its recording', r.had === 1 && r.items === 1 && r.left === 0 && r.n === 0, r);
  r = await ev(async () => { const l = __log(); await __next(); await __t.until(() => __log().cursor === 1, 3000); await __set(900); await __saved(2); await __end(); if (__t.modal()) await __shut(); await __t.until(() => document.querySelector('.fin-did'), 4000); const ids = l.items.map(x => x.videoIds[0]);
    await __t.click('修改', document.querySelector('.fin-did')); await __t.until(() => __t.modal(), 3000); const m = __t.modal(); await __t.click('刪除這筆紀錄', m); await __t.until(() => __t.modal() !== m, 3000); const text = __t.modal().textContent; await __t.click('刪除', __t.modal()); await __t.until(() => !S.logs.has(l.id), 3000); await __t.sleep(500);
    return { text, kept: [S.videos.has(ids[0]), S.videos.has(ids[1])], db: [await DB.has('videos', ids[0]), await DB.has('videos', ids[1]), await DB.has('blobs', ids[1])] }; });
  check('U8 deleting the record: the window says recordings of exercises without a name go too; the one on a named exercise stays with that exercise', /這次錄的影片筆記會保留在動作裡。/.test(r.text) && /還沒有名稱的動作錄的影片會一起刪掉。/.test(r.text) && J(r.kept) === '[true,false]' && J(r.db) === '[true,false,false]', r);

  // ---------- 5. 完成頁：好幾組不知道幾下、正在打字的時候鏡頭數好了 ----------
  r = await ev(async nm => { startFree(); await __set(700); document.querySelector('#main .fr-who').click(); await __t.until(() => __t.modal(), 3000); await __pick(nm); document.querySelector('#main .fr-two > .big-btn').click(); await __set(700); await __t.sleep(300); await __end(); if (__t.modal()) await __shut(); await __t.until(() => document.querySelector('.fin-did'), 4000); await __t.frames(3); const a = __fin()[0];
    const i = document.querySelectorAll('.fin-ask .st-in')[1]; i.value = '12'; i.dispatchEvent(new Event('change')); return { a, q: document.querySelector('.fin-q').textContent, b: __fin()[0], reps: __log().items[0].sets.map(s => s.reps) }; }, NM.sq);
  check('U9 two sets without a count: "做了幾下？" once, then one line for each set; filling in the second leaves the first one asking', r.q === '做了幾下？' && J(r.a[4]) === J(['第 1 組|', '第 2 組|']) && r.a[1] === '2 組' && r.b[1] === '2 組：—、12 下' && J(r.b[4]) === J(['第 1 組|', '第 2 組已儲存|12']) && J(r.reps) === '[0,12]', r);
  r = await ev(async () => { __clip = { kind: 'squat', n: 3, per: 900 }; __hold(); startFree(); await __set(); await __looking(); await __end(); await __t.until(() => document.querySelector('.fin-ask'), 4000); const i = document.querySelector('.fin-ask .st-in'); i.focus(); i.value = '9'; const l = __log(); __go(); await __t.until(() => !l.items[0].unnamed, 15000); await __t.sleep(900);
    const a = { on: i.isConnected && document.activeElement === i && i.value === '9' }; i.dispatchEvent(new Event('change')); i.blur(); await __t.until(() => !i.isConnected, 4000); await __t.frames(2); return { ...a, row: __fin()[0], reps: l.items[0].sets[0].reps }; });
  check('U10 the camera finishes counting while a number is being typed there: the box is left alone until the person is done; their number stays (9, not 3) and the name is filled in', r.on && r.reps === 9 && r.row[0] === NM.sq && r.row[1] === '1 組：9 下' && J(r.row[4]) === J(['已儲存|9']), r);
  // ---------- 6. 休息時把剛剛那一段刪掉 ----------
  r = await ev(async () => { await __t.go('#/'); __clip = null; __go(); const n = S.videos.size; startFree(); await __set(900); await __t.until(() => __it().videoIds.length, 5000); await __t.frames(2); document.querySelector('#main .rs-open').click(); await __t.until(() => __t.modal(), 3000); const t = __t.modal().querySelector('h2').textContent, m = __t.modal();
    await __t.click('刪掉', m); await __t.until(() => __t.modal() !== m, 3000); await __t.click('刪掉', __t.modal()); await __t.until(() => !__t.modal(), 4000); await __t.frames(3);
    return { t, left: __unk(), n: S.videos.size - n, vid: __it().videoIds.length, set: 'videoId' in __it().sets[0], clip: !!document.querySelector('#main .rs-clip'), who: (document.querySelector('#main .fr-who') || {}).textContent, box: !!document.querySelector('#main .tr-media .vp') }; });
  if (process.env.SHOT) await p.shot(process.env.SHOT);
  check('U11 deleting the recording on the rest screen of an exercise without a name: it is gone, the frame goes back to the normal one and the question about the name stays', r.left === 0 && r.n === 0 && r.vid === 0 && !r.set && !r.clip && r.box && r.who === '剛剛做的是哪個動作？', r);

  check('Z no errors on the page', !p.errs.length, p.errs.slice(0, 3));
  await p.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

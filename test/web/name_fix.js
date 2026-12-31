// 直接開始：動作記錯了怎麼改。新手測試 8 位有 2 位把跳出來的「剛剛做的是哪個動作」當成在選下一個動作，深蹲記成伏地挺身，事後也找不到地方改。
// 下一個又是同一個動作就再問一次；紀錄裡按動作的名稱就能換；錄的影片跟著名稱走；不小心多開始一組再按結束，可以說「這一組沒有做」。
//   node test/web/name_fix.js      SITE_DIR（沒給就自己準備一份）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare } = require('./lib/site.js'); const { FREE } = require('./lib/free.js');
const { SITE_DIR } = prepare(); const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const J = JSON.stringify;

(async () => {
  const p = await open(FILE, 'name_fix', { media: true }); const { ev } = p;
  await p.size(390, 664); await ev(FREE);
  const NM = await ev(async () => { const q = s => document.querySelector(s); const sq = await adoptCatalog(CAT.byId.get('Bodyweight_Squat')), pu = await adoptCatalog(CAT.byId.get('Pushups'));
    for (const e of [...S.exercises.values()]) if (e.id !== sq.id && e.id !== pu.id && ['squat', 'pushup'].includes(exKind(e))) S.exercises.delete(e.id);   // 範例資料裡還有別種深蹲、伏地挺身：認出來的時候只會是這兩個
    window.__sq = sq.id; window.__pu = pu.id;
    /* 每個動作：名稱、幾下、錄的影片是不是都在這個動作底下 */
    window.__items = () => __log().items.map(x => [x.name, x.sets.map(s => s.reps), x.videoIds.map(id => (S.videos.get(id) || {}).exerciseId === x.exerciseId)]);
    window.__main = id => { const e = S.exercises.get(id), v = e && e.primaryVideoId ? S.videos.get(e.primaryVideoId) : null; return e.primaryVideoId ? !!v && v.exerciseId === id : null; };
    window.__saved = n => __t.until(() => __log().items.slice(0, n).every(x => x.videoIds.length === x.sets.length), 6000);
    window.__ask = () => { const a = q('#main .fr-ask'); return a && [a.querySelector('span').textContent, ...[...a.querySelectorAll('.btn')].map(b => b.textContent)]; };
    /* 第一個動作做了深蹲（鏡頭沒認出來），按「換下一個動作」跳出來的視窗選成伏地挺身；第二個真的做伏地挺身 */
    window.__slip = async () => { __hold(); __go(); __clip = null; startFree(); await __set(900); await __next(); await __t.until(() => __t.modal(), 3000); await __pick(exName(__pu)); await __t.until(() => __log().cursor === 1, 3000); await __t.until(() => q('#main .sw-rec.live'), 8000); await __t.sleep(400); await __play('pushup', 4);
      q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.until(() => !__it().unnamed, 4000); await __saved(2); await __t.frames(3); };
    return { sq: sq.name, pu: pu.name }; });
  const PU = NM.pu.replace(/（.*）$/, '');

  // ---------- 1. 下一個又是同一個動作：再問一次 ----------
  let r = await ev(async () => { await __slip(); const b = [...document.querySelectorAll('#main .fr-ask .btn')].map(x => Math.round(x.getBoundingClientRect().width)); return { ask: __ask(), b, it: __items(), main: [__main(__sq), __main(__pu)], tall: document.documentElement.scrollHeight - innerHeight }; });
  check('N1 the name was picked in the window after "換下一個動作" and the next exercise turns out to be the same one: the rest screen asks once "上一個動作也是「伏地挺身」嗎？" 是｜不是 (same width), no scrolling on a small phone',
    J(r.ask) === J([`上一個動作也是「${PU}」嗎？`, '是', '不是']) && r.b[0] === r.b[1] && r.tall === 0 && r.it[0][0] === NM.pu && r.it[1][0] === NM.pu, r);
  r = await ev(async () => { [...document.querySelectorAll('#main .fr-ask .btn')].pop().click(); await __t.until(() => __t.modal(), 3000); await __t.sleep(400); const m = __t.modal(), v = m.querySelector('.rn-done video'), o = { t: m.querySelector('h2').textContent, v: !!v && v.readyState > 1, ask: m.querySelector('.rn-done b').textContent, first: m.querySelector('.pick-it b').textContent };
    const i = m.querySelector('.rn-done .st-in'); i.value = '8'; i.dispatchEvent(new Event('change')); await __pick(exName(__sq)); await __t.sleep(300); return { ...o, toast: __t.lastToast(), it: __items(), main: [__main(__sq), __main(__pu)], ask2: __ask(), cursor: __log().cursor, phase: __it().phase, late: __log().items.map(x => !!x.late) }; });
  check('N2 "不是" opens "上一個動作是哪個" with that set\'s own recording and "做了幾下？"; picking the squat corrects that exercise only, its recording moves along with it (also as the picture of the exercise), and the question is gone',
    r.t === '上一個動作是哪個' && r.v && r.ask === '做了幾下？' && r.first === NM.pu && r.toast === `上一個動作記成「${NM.sq}」` && J(r.it) === J([[NM.sq, [8], [true]], [NM.pu, [4], [true]]]) && J(r.main) === '[true,true]' && !r.ask2 && r.cursor === 1 && r.phase === 'rest' && !r.late.some(x => x), r);

  // ---------- 2. 多開始了一組 ----------
  r = await ev(async () => { const nv = S.videos.size, l = __log(); await __next(); await __t.until(() => document.querySelector('#main .sw-rec.live'), 8000); await __t.sleep(700); __it().setStartedAt -= 6000; await __end(); await __t.sleep(400); const m = __t.modal(), t = m && m.querySelector('h2').textContent, foot = m && [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent);
    if (m) { await __t.click('這一組沒有做', m); await __t.until(() => l.status === 'done' && document.querySelector('.fin-row'), 4000); } await __t.sleep(300); return { t, foot, fin: __fin().map(x => x.slice(0, 2)), it: __items(), nv: S.videos.size - nv, cut: l.items.some(x => 'cut' in x), h1: document.querySelector('#main h1').textContent }; });
  check('N3 "換下一個動作" was pressed by mistake and then "結束這次訓練": the naming window has "這一組沒有做"; pressing it leaves only what was really done (2 exercises), and that recording is not kept',
    r.t === '剛剛做的是哪個動作' && J(r.foot) === J(['新增動作', '這一組沒有做']) && J(r.fin) === J([[NM.sq, '1 組：8 下'], [NM.pu, '1 組：4 下']]) && r.it.length === 2 && r.nv === 0 && !r.cut && r.h1 === '訓練完成，辛苦了！', r);

  // ---------- 3. 紀錄裡按名稱換動作 ----------
  r = await ev(async () => {
    const l = __log(), it = l.items[1], ex = S.exercises.get(__pu); it.sets[0].form = { k: 'pushup', score: 80, n: 4, items: [] };
    await addVideo(ex, new Blob(['x'], { type: 'audio/webm' }), { source: 'voice', logId: l.id }); const old = await addVideo(ex, new Blob(['y'], { type: 'video/webm' }), { source: 'camera', logId: 'before', recordedAt: '2026-01-01T00:00:00.000Z', probe: { thumb: null, duration: 1 } });
    await __t.click('修改'); await __t.until(() => __t.modal(), 3000); await __t.sleep(300); const m = __t.modal(), rows = [...m.querySelectorAll('.log-item')].map(x => [...x.querySelectorAll('.rn-b')].map(b => [b.textContent.trim(), b.getAttribute('aria-label'), !!b.querySelector('svg'), x.querySelectorAll('a').length])), nEx = S.exercises.size;
    m.querySelectorAll('.log-item')[1].querySelector('.rn-b').click(); await __t.until(() => __t.modal() !== m, 3000); const w = __t.modal(), t = w.querySelector('h2').textContent, also = !!w.querySelector('.rn-also'); await __pick(exName(__sq)).catch(() => {}); await __t.until(() => it.exerciseId === __sq, 3000); await __t.sleep(300);
    const o = { rows, t, also, it: __items(), form: !!it.sets[0].form, voice: voicesIn(l.id, __sq).length, left: voicesIn(l.id, __pu).length, main: S.exercises.get(__pu).primaryVideoId === old.id, name: S.exercises.get(__pu).name, same: S.exercises.size === nEx, db: (await DB.get('videos', it.videoIds[0])).exerciseId === __sq, card: [...m.querySelectorAll('.log-item')].map(x => x.querySelector('.rn-b').parentElement.textContent) };
    await __t.click('好了', m); await __t.until(() => !__t.modal(), 3000); return o; });
  check('N4 a finished record: the name of each exercise is a button (with a pencil, no link to the exercise page) that changes that record only (the exercise itself keeps its name); its recordings and voice notes move with it, the score for the other kind of exercise goes, and the old exercise shows its newest remaining recording',
    J(r.rows) === J([[[NM.sq, `把「${NM.sq}」換成別的動作`, true, 0]], [[NM.pu, `把「${NM.pu}」換成別的動作`, true, 0]]]) && !r.also && r.it[1][0] === NM.sq && J(r.it[1][2]) === '[true]' && !r.form && r.voice === 1 && r.left === 0 && r.main && r.name === NM.pu && r.same && r.db, r);

  // ---------- 4. 是同一個動作、鉛筆改名稱 ----------
  r = await ev(async () => { await __slip(); const a = __ask(); document.querySelector('#main .fr-ask .btn').click(); await __t.frames(2); const b = __ask(), it = __items(); document.querySelector('#main .fr-two > .big-btn').click(); await __set(600); await __t.sleep(400); return { a, b, c: __ask(), it, late: __log().items.map(x => !!x.late) }; });
  check('N5 "是" keeps both as they are, and it is not asked again after the next set', r.a && !r.b && !r.c && r.it.every(x => x[0] === NM.pu) && !r.late.some(x => x), r);
  r = await ev(async () => { await __t.until(() => __it().sets.length === 2 && __it().videoIds.length === 2, 6000); document.querySelector('#main .fr-edit').click(); await __t.until(() => __t.modal(), 3000); await __pick(exName(__sq)); await __t.sleep(400); const it = __items(); await __end(); const m = __t.modal(); if (m) m.querySelector('.modal-x').click(); await __t.until(() => __log().status === 'done', 4000); return { it, asked: !!m }; });
  check('N6 the pencil on the rest screen moves both recordings of that exercise too; ending then asks nothing (the last exercise has a name)', J(r.it[1].slice(0, 1).concat([r.it[1][2]])) === J([NM.sq, [true, true]]) && r.it[0][0] === NM.pu && J(r.it[0][2]) === '[true]' && !r.asked, r);

  // ---------- 5. 第一個動作就結束：照舊是「取消」 ----------
  r = await ev(async () => { startFree(); await __t.until(() => document.querySelector('#main .sw-rec.live'), 8000); await __t.sleep(500); __it().setStartedAt -= 6000; await __end(); await __t.sleep(300); const m = __t.modal(), o = { t: m && m.querySelector('h2').textContent, foot: m && [...m.querySelectorAll('.modal-foot .btn')].map(b => b.textContent) }; if (m) await __t.click('取消', m); await __t.until(() => __log().status === 'done', 4000); return { ...o, n: __log().items.length }; });
  check('N7 ending during the very first exercise: the window has "取消" as before (there is nothing else in this workout), and the record is kept', r.t === '剛剛做的是哪個動作' && J(r.foot) === J(['新增動作', '取消']) && r.n === 1, r);

  check('Z no errors on the page', !p.errs.length, p.errs.slice(0, 3));
  await p.close(); console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

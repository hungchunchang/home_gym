// 開始之前的框：「示範｜鏡頭｜上次」（會動的人、自己的鏡頭、這個動作最近錄的那一段）：先放示範、左右滑和按名稱換頁、鏡頭在角落、沒有的那一頁不列。
const path = require('path'); const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('ready');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && !ok ? '  ' + JSON.stringify(x) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PLAN = { schema: 'workout-plan/v1', title: '開始前', notes: '', exercises: [{ id: 'rd_a', name: '深蹲', bodyParts: ['腿'], cues: [] }, { id: 'rd_b', name: '棒式', bodyParts: ['核心'], cues: [] }, { id: 'rd_c', name: '阿嬤的毛巾操', bodyParts: ['肩'], cues: [] }],
  sessions: [{ title: '開始前', items: [{ exerciseId: 'rd_a', sets: 2, reps: 5, restSec: 30 }, { exerciseId: 'rd_b', sets: 1, durationSec: 20, restSec: 30 }, { exerciseId: 'rd_c', sets: 1, reps: 5, restSec: 30 }] }] };
const HELP = () => {
  const q = s => document.querySelector('#main ' + s);
  window.__rd = () => { const b = q('.rdp'), s = q('.rdp .vp-stage'); if (!b) return null; const R = s.getBoundingClientRect();
    const shown = [...s.querySelectorAll('.rd-page')].filter(p => { const r = p.getBoundingClientRect(); return r.left < R.right - 2 && r.right > R.left + 2; }).map(p => p.dataset.k), v = q('.ac-view'), c = v && getComputedStyle(v).visibility !== 'hidden' ? v.getBoundingClientRect() : null, l = q('.rd-last video');
    return { at: b.dataset.at || null, tabs: [...b.querySelectorAll('.rd-tabs button')].map(x => x.textContent), on: [...b.querySelectorAll('.rd-tabs [aria-selected="true"]')].map(x => x.dataset.k), shown, cam: c ? Math.round(c.width / R.width * 100) / 100 : null, fig: !!q('.rd-demo .pm svg'), last: l ? { t: l.currentTime, play: !l.paused, src: !!l.src } : null, over: __t.overflow() }; };
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active');
  window.__moves = async () => { const a = q('.rd-demo .pm').innerHTML; for (let i = 0; i < 20; i++) { await __t.sleep(100); if (q('.rd-demo .pm').innerHTML !== a) return true; } return false; }; /* 蹲到底、站直會停一下：看兩秒，不要只看一次 */
  window.__to = async k => { q(`.rd-tabs [data-k="${k}"]`).click(); await __t.sleep(350); return __rd(); };
  window.__clip = async (exId, days) => { const st = await navigator.mediaDevices.getUserMedia({ video: true }), rec = new MediaRecorder(st), ch = []; rec.ondataavailable = e => e.data.size && ch.push(e.data); const done = new Promise(r => { rec.onstop = r; });
    rec.start(); await __t.sleep(700); rec.stop(); await done; st.getTracks().forEach(t => t.stop());
    return addVideo(S.exercises.get(exId), new Blob(ch, { type: 'video/webm' }), { source: 'camera', logId: 'before' + days, recordedAt: new Date(Date.now() - days * 864e5).toISOString() }); };
};
(async () => {
  const p = await open(path.join(SITE_DIR, '運動筆記.html'), 'ready', { media: true, w: 390, h: 844, pre: 'window.__poseStub = { detect: () => null };' }), { ev } = p; await ev(HELP);
  const md = await ev(async P => { P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd()); S.settings.recCountdown = 0; saveSettings(); window.__pl = await commitPlanImport(validatePlan(P)); const id = __pl.sessions[0].items[0].exerciseId;
    await __clip(id, 9); await __clip(id, 3); startSession(__pl, __pl.sessions[0]); await __t.until(() => { const v = document.querySelector('#main .rdp .ac-view video'); return v && v.videoWidth; }, 9000); await __t.sleep(300); return mdOf(new Date(Date.now() - 3 * 864e5).toISOString()); }, PLAN);
  let r = await ev(async () => ({ ...__rd(), moves: await __moves() }));
  check('D1 before the set: the demonstration first (the drawn person, moving), the own camera small in the corner; the pages are 示範, 鏡頭 and 上次 with the date of the latest clip',
    r.at === 'demo' && eq(r.shown, ['demo']) && r.fig && r.moves && r.cam > 0.2 && r.cam < 0.5 && eq(r.tabs, ['示範', '鏡頭', '上次 ' + md]) && r.over === 0, r);
  await p.shot(path.join(OUT, 'demo-390.png'));
  /* 追蹤線、角度、合格範圍：看滿一下（兩秒多），記每一格的角度、有沒有變綠、槓離虛線多遠 */
  r = await ev(async () => { const q = s => document.querySelector('#main .rd-demo ' + s), out = [], t0 = performance.now(); while (performance.now() - t0 < 4200) { await new Promise(requestAnimationFrame); const n = q('.pm-n'); if (n) out.push([parseInt(n.textContent), n.classList.contains('ok'), q('.pm-c').classList.contains('ok'), q('.pm-z').classList.contains('ok')]); }
    const T = STD.TRACK, m = STD.MOVES.find(x => x.id === 'squat'); return { out, chip: q('.pm-c').innerText.replace(/\s+/g, ' ').trim(), bones: document.querySelectorAll('#main .rd-demo .pm-l path').length, plumb: !!q('.pm-plumb'), cam: STD.frames('squat', STD.GENERAL, 60).every(p => Math.abs(p.bar[0] - p.plumb) < .6) }; });
  check('D1b the tracking lines and the knee angle move with the person; the standard (膝蓋 ≤ 90°) turns green exactly while the knee is at 90° or less; the bar stays on the dashed line',
    r.chip === '膝蓋 ≤ 90°' && r.bones >= 5 && r.plumb && r.cam && Math.min(...r.out.map(x => x[0])) < 60 && Math.max(...r.out.map(x => x[0])) > 170 && r.out.every(([d, a, b, c]) => a === b && b === c && (d === 90 || d === 91 || a === (d <= 90))), { ...r, out: r.out.slice(0, 20) });
  /* 用滑鼠拖著走，跟手指同一套（pointer 事件） */
  const drag = async (dx, dy = 0) => { const b = await ev(() => { const r = document.querySelector('#main .rdp .vp-stage').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height * .42]; }), m = (type, x, y) => p.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mouseReleased' ? 0 : 1, clickCount: 1 });
    await m('mousePressed', b[0], b[1]); for (let i = 1; i <= 5; i++) await m('mouseMoved', b[0] + dx * i / 5, b[1] + dy * i / 5); await m('mouseReleased', b[0] + dx, b[1] + dy); return ev(async () => { await __t.sleep(350); return __rd(); }); };
  r = await drag(-20); check('D2 a small drag springs back', r.at === 'demo' && eq(r.shown, ['demo']), r);
  r = await drag(-140); check('D3 swiping left shows the own camera in the whole frame', r.at === 'cam' && eq(r.on, ['cam']) && r.cam === 1 && !r.shown.length, r);
  r = await drag(-140); const t0 = r.last && r.last.t; await ev(() => __t.until(() => { const v = document.querySelector('#main .rd-last video'); return v && v.currentTime > 0; }, 4000)); r = await ev(() => __rd());
  check('D4 swiping left again shows the latest clip of this exercise, playing; no camera over it', r.at === 'last' && eq(r.shown, ['last']) && r.last.src && r.last.play && r.cam === null, { ...r, t0 });
  await p.shot(path.join(OUT, 'last-390.png'));
  r = await drag(-140); check('D5 past the last page nothing changes', r.at === 'last', r);
  r = await drag(140); const back = r.at; r = await drag(140); check('D6 swiping right goes back, page by page; the clip stops and the person moves again', back === 'cam' && r.at === 'demo' && !r.last.play && await ev(() => __moves()), [back, r]);
  r = await ev(async () => { const a = await __to('last'), b = await __to('demo'); document.querySelector('#main .rdp .ac-view').click(); await __t.sleep(350); return [a.at, b.at, __rd().at]; });
  check('D7 the names work too, and pressing the small camera picture makes it large', eq(r, ['last', 'demo', 'cam']), r);
  r = await ev(async () => { await __to('demo'); for (const b of [...document.querySelectorAll('#main .sw.on')]) { document.querySelector('#main .sw.on').click(); await __t.frames(3); } return __rd(); });
  check('D8 camera off: 示範 and 上次 are left', eq(r.tabs, ['示範', '上次 ' + md]) && r.cam === null && r.at === 'demo', r);
  r = await ev(async () => { await __to('last'); document.querySelector('#main .big-btn').click(); await __t.until(() => __log().items[0].phase === 'set', 4000); await __t.frames(3); return { rd: __rd(), phase: __log().items[0].phase }; }).catch(e => String(e));
  check('D9 開始第 1 組 from any page starts the set and the three pages are gone', r.phase === 'set' && r.rd === null, r);
  const at = i => ev(async i => { const l = __log(); l.cursor = i; await persist('logs', l); location.hash = '#/plans'; await __t.sleep(200); location.hash = '#/train/' + l.id; await __t.until(() => document.querySelector('#main .rdp'), 4000); await __t.sleep(300); return __rd(); }, i);
  r = await ev(async () => { S.settings.formStd = 'sk=70'; saveSettings(); const l = __log(); l.items[0].phase = 'ready'; l.cursor = 0; await persist('logs', l); location.hash = '#/plans'; await __t.sleep(200); location.hash = '#/train/' + l.id; await __t.until(() => document.querySelector('#main .pm-c'), 4000); const x = document.querySelector('#main .pm-c').innerText.replace(/\s+/g, ' ').trim(); S.settings.formStd = null; saveSettings(); return x; }).catch(e => String(e));
  check('D9b the standard changed in the settings is the one shown', r === '膝蓋 ≤ 70°', r);
  r = await at(1); check('D10 a hold (plank) shows the person in position; with the camera off and no earlier clip there is only one page and no names', r.fig && r.at === 'demo' && !r.tabs.length, r);
  r = await ev(async () => { const l = __log(); l.cursor = 2; await persist('logs', l); location.hash = '#/plans'; await __t.sleep(200); location.hash = '#/train/' + l.id; await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.sleep(300); return { rd: __rd(), box: !!document.querySelector('#main .tr-media .vp-stage'), over: __t.overflow() }; });
  check('D11 an exercise the app does not know, no earlier clip: the usual box, no pages', r.rd === null && r.box && r.over === 0, r);
  /* 動作庫裡有照片、也畫了會動的示範的動作（帕洛夫推、上斜伏地挺身…）：開始前放會動的人；COMMON 借來的照片只在動作頁 */
  r = await ev(async () => {
    const lad = Object.entries(STD.LADDER.moves).filter(([, m]) => m.pose && !m.key), bad = lad.filter(([, m]) => { const ex = { id: 'x', name: catName(CAT.byId.get(m.cat)), cues: [], catalogId: m.cat }, d = demoOf(ex); return !d || d.id !== m.pose || STD.frames(m.pose, STD.GENERAL, 30).length < 2 || poseOf(ex) || !illusSrcs(ex).length; }).map(x => x[0]);
    const ex = { id: 'rd_near', name: '弓箭步', bodyParts: [], cues: [], createdAt: nowISO() }; S.exercises.set(ex.id, ex); await persist('exercises', ex);
    const near = nearSrcs(ex).length, thumb = illusSrcs(ex).length, own = nearSrcs({ ...ex, catalogId: 'Barbell_Lunge' }).length, plain = nearSrcs({ id: 'z', name: '深蹲' }).length;
    location.hash = '#/exercise/rd_near'; await __t.until(() => document.querySelector('#main .exf-photo img'), 4000); const img = document.querySelector('#main .exf-photo img');
    return { n: lad.length, bad, near, thumb, own, plain, img: img ? decodeURIComponent(img.getAttribute('src')).includes('Dumbbell_Lunges') : null };
  });
  check('D12 the 8 library moves with a drawn demonstration move before the set and keep their photos; a common move without photos borrows the closest library photos on its own page only',
    r.n === 8 && !r.bad.length && r.near === 2 && r.thumb === 0 && r.own === 0 && r.plain === 0 && r.img === true, r);
  /* 動作庫裡只有照片的動作（standards/catalog.json）：跟畫好的示範同一個動作的，開始前也是會動的人，手裡拿的照那一筆的器材 */
  r = await ev(async () => {
    const mk = c => ({ id: 'x_' + c.id, name: catName(c), cues: [], catalogId: c.id }), all = CAT.items.filter(c => STD.CATALOG[c.id]), bad = all.filter(c => { const d = demoOf(mk(c)); return !d || !STD.frames(d.id, STD.GENERAL, 12).length || !illusSrcs(mk(c)).length; }).map(c => c.id);
    const curl = CAT.byId.get('Barbell_Curl'), named = { id: 'x_n', name: curl.zh, cues: [] }, cable = mk(CAT.byId.get('Standing_Biceps_Cable_Curl'));
    const el = PoseMove(demoOf(cable), cable).el; document.body.append(el); const rope = el.querySelectorAll('svg line').length; el.remove();
    return { n: all.length, total: CAT.items.filter(c => demoOf(mk(c))).length, bad, hold: [holdOf(mk(curl)), holdOf(named), holdOf(cable), holdOf({ id: 'z', name: '深蹲' })], pose: [demoOf(named).id, demoOf(cable).id], std: !!stdOf(mk(curl)), rope };
  });
  check('D13 library moves that are the same movement as a drawn demonstration move before the set too, holding what that entry uses (barbell, cable); no angle standard is claimed for them',
    r.n > 100 && r.total >= r.n && !r.bad.length && eq(r.hold, ['p', 'p', 'cl', '']) && eq(r.pose, ['biceps-curl', 'biceps-curl']) && r.rope >= 1, r);
  check('E no page errors', !p.errs.length, p.errs);
  console.log(`\n${pass} passed, ${fail} failed`); await p.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });

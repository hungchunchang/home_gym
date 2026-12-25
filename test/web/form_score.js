// 動作評分：鏡頭自動計次的時候，每一下照關節角度打分數（深蹲、伏地挺身、硬舉）；標準在設定頁「動作評分」改；要從側面拍。
// 偵測身體的點用假的（__poseStub），規則另外直接用 repCounter + formScorer 算。
//   node test/web/form_score.js      SITE_DIR（沒給就自己準備一份）  OUT_DIR=截圖放哪裡  SHOTS=1 三種語言、三種寬度都截圖
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('form_score');
const FILE = path.join(SITE_DIR, '運動筆記.html');
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };

const HELP = () => {
  const AR = 16 / 9, R = Math.PI / 180;
  /* 從側面看的人（臉朝右）：o 是各節和垂直線的夾角（度）。wide 是兩個肩膀在畫面上差多少（側面很小，正面大） */
  window.__side = (kind, o, wide = 0.01, ar = AR) => {
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.2, visibility: 0.99 })), put = (i, x, y) => { P[i] = { x: 0.5 + (x - wide / 2) / ar, y, visibility: 0.99 }; P[i + 1] = { x: 0.5 + (x + wide / 2) / ar, y, visibility: 0.95 }; };
    if (kind === 'pushup') {   // o.elbow 手肘夾角、o.line 肩–髖–腳夾角
      const e = o.elbow * R, L = 0.13, S = [-0.25, 0.85 - 2 * L * Math.sin(e / 2)], el = [S[0] - L * Math.cos(e / 2), S[1] + L * Math.sin(e / 2)], wr = [S[0], 0.85];
      const b = (180 - o.line) * R, hip = [S[0] + 0.28, S[1] + 0.02], an = [hip[0] + 0.4 * Math.cos(b), hip[1] + 0.4 * Math.sin(b) + 0.4 * 0.0714], kn = [(hip[0] + an[0]) / 2, (hip[1] + an[1]) / 2];
      put(11, ...S); put(13, ...el); put(15, ...wr); put(23, ...hip); put(25, ...kn); put(27, ...an); return P;
    }
    /* 站著的：小腿前傾 shin、膝蓋夾角 knee、上身前傾 trunk */
    const s = o.shin * R, th = (180 - o.knee - o.shin) * R, t = o.trunk * R, an = [0, 0.9], kn = [an[0] + 0.2 * Math.sin(s), an[1] - 0.2 * Math.cos(s)], hip = [kn[0] - 0.2 * Math.sin(th), kn[1] - 0.2 * Math.cos(th)], sh = [hip[0] + 0.25 * Math.sin(t), hip[1] - 0.25 * Math.cos(t)];
    put(27, ...an); put(25, ...kn); put(23, ...hip); put(11, ...sh); put(13, sh[0] + 0.05, sh[1] + 0.12); put(15, sh[0] + 0.14, sh[1] + 0.08); return P;
  };
  window.__UP = { squat: { shin: 0, knee: 176, trunk: 2 }, deadlift: { shin: 0, knee: 176, trunk: 2 }, pushup: { elbow: 175, line: 178 } };
  const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map(x => [x, a[x] + (b[x] - a[x]) * k]));
  /* 做一下：慢慢下去、停一下、慢慢回來 */
  window.__rep = (kind, low, up = __UP[kind]) => [0, .25, .5, .75, 1, 1, 1, 1, .75, .5, .25, 0, 0, 0, 0].map(k => mix(up, low, k));
  window.__score = (kind, poses, wide) => { const c = repCounter(kind), f = formScorer(kind); let t = 0; for (const o of poses) { const lm = o && __side(kind, o, wide); t += 80; const r = c.push(lm, t, AR); f.push(lm, t, AR, r); } return { reps: c.reps, turned: f.turnedFor, last: f.last() && f.last().s, res: f.result() }; };
  window.__pose = null; window.__poseStub = { detect: () => window.__pose };
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  window.__play = async (kind, os, ms = 90, wide) => { for (const o of os) { window.__pose = o && __side(kind, o, wide); await __t.sleep(ms); } };
  const vis = s => { const e = document.querySelector(s); return !!e && !e.hidden && e.getClientRects().length > 0; };
  window.__st = () => ({ phase: __it() && __it().phase, n: (document.querySelector('#main .ac-n') || {}).textContent, form: vis('#main .ac-form') ? document.querySelector('#main .ac-form').textContent : null,
    side: [...document.querySelectorAll('#main .ac-lost')].filter(e => !e.hidden).map(e => e.textContent), row: (document.querySelector('#main .fs-row') || {}).textContent || null, over: document.documentElement.scrollWidth - document.documentElement.clientWidth });
  /* 鏡頭畫面：畫布上畫一個人（照 __pose） */
  navigator.mediaDevices.enumerateDevices = async () => [{ kind: 'videoinput', deviceId: 'a' }, { kind: 'videoinput', deviceId: 'b' }];
  navigator.mediaDevices.getUserMedia = async () => {
    const c = document.createElement('canvas'); c.width = window.__tall ? 720 : 1280; c.height = window.__tall ? 1280 : 720; const g = c.getContext('2d');
    const draw = () => { const W = c.width, H = c.height; g.fillStyle = '#46524c'; g.fillRect(0, 0, W, H); g.fillStyle = '#5b4a3a'; g.fillRect(0, H * .91, W, H * .09); const P = window.__pose; if (!P) return;
      const q = i => [P[i].x * W, P[i].y * H]; g.lineCap = 'round'; g.strokeStyle = '#c9b8a6'; g.lineWidth = H * .05;
      for (const [a, b] of [[11, 13], [13, 15], [23, 25], [25, 27]]) { g.beginPath(); g.moveTo(...q(a)); g.lineTo(...q(b)); g.stroke(); }
      g.strokeStyle = '#2f5d8a'; g.lineWidth = H * .08; g.beginPath(); g.moveTo(...q(11)); g.lineTo(...q(23)); g.stroke();
      const s = q(11), h2 = q(23), d = Math.hypot(s[0] - h2[0], s[1] - h2[1]) || 1; g.fillStyle = '#c9b8a6'; g.beginPath(); g.arc(s[0] + (s[0] - h2[0]) / d * H * .09, s[1] + (s[1] - h2[1]) / d * H * .09, H * .045, 0, 7); g.fill(); };
    draw(); const iv = setInterval(draw, 60), st = c.captureStream(15); st.getTracks()[0].addEventListener('ended', () => clearInterval(iv)); return st;
  };
};
const PLAN = { schema: 'workout-plan/v1', title: '評分測試', notes: '', exercises: [{ id: 'fs_sq', name: '深蹲', bodyParts: ['腿'] }, { id: 'fs_dl', name: '硬舉', bodyParts: ['腿'] }],
  sessions: [{ title: 'A', items: [{ exerciseId: 'fs_sq', sets: 2, reps: 8, weightKg: 40, restSec: 60 }, { exerciseId: 'fs_dl', sets: 1, reps: 5, restSec: 0 }] }] };
const START = async P => {
  for (const l of [...S.logs.values()]) if (l.status === 'active') await endLog(l, nowISO());
  P.title = '評分' + Math.random(); P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
  const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
  const plan = await commitPlanImport(v); S.settings.recCountdown = 0; saveSettings(); window.__pose = __side('squat', __UP.squat); startSession(plan, plan.sessions[0]);
  await __t.until(() => { const l = __log(), v2 = document.querySelector('#main .ac-cam video'); return l && l.planId === plan.id && v2 && v2.videoWidth; }, 8000); await __t.sleep(300);
};

(async () => {
  const p = await open(FILE, 'form_score', { media: true }); const { ev } = p; await ev(HELP);
  // ---------- 1. 規則 ----------
  const good = { shin: 30, knee: 85, trunk: 36 }, high = { shin: 25, knee: 105, trunk: 30 }, bent = { shin: 25, knee: 85, trunk: 55 };
  let r = await ev(({ good, high, bent }) => ({
    good: __score('squat', [...__rep('squat', good), ...__rep('squat', good)]), high: __score('squat', __rep('squat', high)), bent: __score('squat', __rep('squat', bent)),
    front: __score('squat', __rep('squat', good), 0.2), mixed: __score('squat', [...__rep('squat', good), ...__rep('squat', high)]), none: __score('squat', Array(9).fill(__UP.squat)),
    glitch: __score('squat', (() => { const a = __rep('squat', high); a[6] = { shin: 40, knee: 45, trunk: 10 }; return a; })()),
    puGood: __score('pushup', __rep('pushup', { elbow: 88, line: 176 })), puSag: __score('pushup', __rep('pushup', { elbow: 88, line: 145 })), puShort: __score('pushup', __rep('pushup', { elbow: 80, line: 176 }, { elbow: 154, line: 178 })),
    dlGood: __score('deadlift', __rep('deadlift', { shin: 12, knee: 125, trunk: 75 })), dl95: __score('deadlift', __rep('deadlift', { shin: 20, knee: 95, trunk: 70 })), dlSquat: __score('deadlift', __rep('deadlift', { shin: 35, knee: 70, trunk: 50 })),
  }), { good, high, bent });
  const near = (a, b) => Math.abs(a - b) <= 2;
  check('F1 a squat to 85° with the torso 6° beyond the shin scores 100 on every rep, and the mean angles are kept', r.good.reps === 2 && r.good.res.s === 100 && JSON.stringify(r.good.res.r) === '[100,100]' && near(r.good.res.a.knee, 85) && near(r.good.res.a.lean, 6), r.good);
  check('F2 too high (105° against 90°): 5° free, then 4 points a degree → 60', near(r.high.res.a.knee, 105) && Math.abs(r.high.res.s - 60) <= 6, r.high);
  check('F3 torso folded 30° beyond the shin: the lean is kept to show, it costs no points', near(r.bent.res.a.lean, 30) && r.bent.res.s === 100, r.bent);
  check('F4 filmed from the front: the rep is counted but gets no score, and "turned" grows', r.front.reps === 1 && r.front.res === null && r.front.turned >= 800, r.front);
  check('F5 the set score is the mean of the reps; no reps, no score', r.mixed.res.r[0] === 100 && r.mixed.res.r[1] < 90 && r.mixed.res.s === Math.round((r.mixed.res.r[0] + r.mixed.res.r[1]) / 2) && r.none.res === null, [r.mixed, r.none]);
  check('F6 one frame with jumping points does not make a high squat look deep', near(r.glitch.res.a.knee, 105), r.glitch);
  check('F7 push-up: 88° and a straight body is 100; a sagging body (145°) and arms not straightened (154°) both cost points', r.puGood.res.s === 100 && r.puSag.res.s < 85 && near(r.puSag.res.a.line, 145) && r.puShort.res.s < 100 && near(r.puShort.res.a.top, 154), [r.puGood, r.puSag, r.puShort]);
  check('F8 deadlift: hips folded, knees 125°, standing straight is 100, and so are the usual 95° knees; squatting it down (knees 70°) costs points', r.dlGood.res.s === 100 && r.dl95.res.s === 100 && r.dlSquat.res.s < 90 && near(r.dlSquat.res.a.knee, 70), [r.dlGood, r.dl95, r.dlSquat]);

  // ---------- 2. 設定 ----------
  r = await ev(async () => { location.hash = '#/settings'; await __t.until(() => document.querySelector('#form-card .stepper'), 5000); const c = document.querySelector('#form-card'), rows = () => [...c.querySelectorAll('.stepper input')].map(x => Number(x.value));
    const a = rows(), dis = [...c.querySelectorAll('.fs-two .btn')].map(b => b.disabled); for (let i = 0; i < 10; i++) c.querySelector('.stepper .st-btn').click(); const b = rows(), saved = S.settings.formStd, dis2 = c.querySelector('.fs-two .btn').disabled;
    [...c.querySelectorAll('.seg button')].find(x => x.textContent === '硬舉').click(); const d = rows(); [...c.querySelectorAll('.seg button')].find(x => x.textContent === '深蹲').click(); const e = rows();
    const w = [...c.querySelectorAll('.fs-two .btn')].map(x => Math.round(x.getBoundingClientRect().width)); return { a, dis, b, saved, dis2, d, e, w }; });
  check('G1 settings: squat 90° only (the lean has no standard); minus ten times → 80°, saved as one short line; deadlift has its own four; both buttons are equally wide',
    JSON.stringify(r.a) === '[90]' && r.dis[0] && JSON.stringify(r.b) === '[80]' && r.saved === 'sk=80' && !r.dis2 && JSON.stringify(r.d) === '[100,90,165,165]' && JSON.stringify(r.e) === '[80]' && Math.abs(r.w[0] - r.w[1]) <= 1, r);
  r = await ev(g => { const x = __score('squat', __rep('squat', g)); setFormStd('squat', 'knee', null); return { x, back: S.settings.formStd, longest: Object.entries(FORM).flatMap(([, cs]) => cs.map(c => `${c.key}=${c.hi}`)).join(';').length }; }, { shin: 30, knee: 90, trunk: 36 });
  check('G2 the changed standard is used (90° against 80° loses points) and kept with the score; the suggested value comes back', r.x.res.s < 100 && r.x.res.std.knee === 80 && r.back === null, r);
  check('G3 every standard changed at once still fits what the server accepts for one setting', r.longest <= 80, r.longest);
  r = await ev(async () => { const c = document.querySelector('#form-card'); [...c.querySelectorAll('.fs-two .btn')][1].click(); await __t.frames(2); const l = [...document.querySelectorAll('.modal a')].map(a => [a.textContent, a.href]); document.querySelector('.modal-x').click(); return l; });
  check('G4 "建議值的來源" lists the papers with links', r.length === 5 && r.every(x => /^https:/.test(x[1])), r);

  // ---------- 3. 做一組 ----------
  await ev(START, PLAN);
  r = await ev(async () => { await __play('squat', Array(14).fill(__UP.squat), 90, 0.2); const a = __st(); await __play('squat', Array(3).fill(__UP.squat)); return { a, b: __st() }; });
  check('H1 before the set, facing the camera: "要從側面拍才能評分"; turned sideways it goes away', r.a.side.join() === '要從側面拍才能評分' && r.b.side.length === 0, r);
  r = await ev(async g => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => document.querySelector('#main .ac-n') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
    await __play('squat', __rep('squat', g.good)); const a = __st(); await __play('squat', __rep('squat', g.high)); return { a, b: __st() }; }, { good, high });
  check('H2 after each rep the score shows under the count; a high squat names the knee and its angle', /^100 分$/.test(r.a.form) && /^\d\d 分膝蓋 1\d\d°$/.test(r.b.form) && r.b.over === 0, r);
  await p.shot(path.join(OUT, 'set.png'));
  r = await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(3); return { ...__st(), f: __it().sets[0].form, reps: __it().sets[0].reps }; });
  check('H3 the rest screen shows the set score and each angle against its standard; it is saved with the set', r.reps === 2 && r.f && r.f.k === 'squat' && r.f.r.length === 2 && r.row.startsWith(r.f.s + ' 分') && /≤ 90°/.test(r.row) && !/≤ 10°/.test(r.row) && /前傾\d+°$/.test(r.row) && r.f.a.lean != null, r);
  r = await ev(async () => { S.settings.formOn = false; document.querySelector('#main .big-btn').click(); await __t.until(() => document.querySelector('#main .ac-n') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
    await __play('squat', __rep('squat', { shin: 30, knee: 85, trunk: 36 })); const a = __st(); document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase !== 'set', 3000); S.settings.formOn = true; return { a, form: __it().sets[1].form || null, reps: __it().sets[1].reps }; });
  check('H4 turned off in settings: counted, no score on screen or in the record', r.reps === 1 && r.a.form === null && r.form === null, r);

  // ---------- 直接開始 ----------
  r = await ev(async g => { for (const l of [...S.logs.values()]) if (l.status === 'active') await endLog(l, nowISO()); window.__pose = __side('squat', __UP.squat); startFree();
    await __t.until(() => __log() && __log().free && document.querySelector('#main .ac-cam video') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
    for (let i = 0; i < 3; i++) await __play('squat', __rep('squat', g)); const a = __st(); document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest' && !__it().unnamed, 4000); await __t.frames(3);
    return { a, b: __st(), f: __it().sets[0].form, name: __it().name }; }, good);
  check('J1 "直接開始": once the camera knows it is a squat the score shows; the rest screen has the score row', /^100 分$/.test(r.a.form) && r.f && r.f.k === 'squat' && /^100 分/.test(r.b.row), r);
  await sleep(400); await p.shot(path.join(OUT, 'free-rest.png'));
  r = await ev(async () => { const b = document.querySelector('#main .tr-notit, #main [aria-label="改動作名稱"]'); b.click(); await __t.until(() => document.querySelector('.modal input'), 3000); const i = document.querySelector('.modal input'); i.value = '划船測試'; i.dispatchEvent(new Event('input', { bubbles: true })); await __t.sleep(300); i.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await __t.until(() => __it().name === '划船測試', 3000); await __t.frames(3); return { name: __it().name, form: __it().sets[0].form || null, row: __st().row }; });
  check('J2 renamed to another kind of exercise: the squat score is dropped', r.name === '划船測試' && r.form === null && r.row === null, r);

  // ---------- 4. 截圖 ----------
  if (process.env.SHOTS) for (const lang of (process.env.LANGS || 'zh,en,ja').split(',')) {
    if (lang !== 'zh') { await ev(l => { setLang(l); }, lang).catch(() => {}); await sleep(1500); await p.inject(); await ev(HELP); }
    for (const w of [1728, 1280, 390]) {
      await p.size(w, w === 390 ? 844 : 1000);
      const settle = async f => { await sleep(300); await ev(() => document.querySelectorAll('.toast').forEach(t => t.remove())); await p.shot(path.join(OUT, `${f}-${lang}-${w}.png`)); const o = await ev(() => __st().over); check(`S ${f} ${lang} ${w}: no sideways overflow`, o === 0, o); };
      await ev(async t => { window.__tall = t; location.hash = '#/settings'; await __t.until(() => document.querySelector('#form-card .stepper'), 5000); await __t.sleep(300); document.querySelector('#form-card').scrollIntoView({ block: 'center' }); }, w === 390); await settle('settings');
      await ev(START, PLAN);
      await ev(async g => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => document.querySelector('#main .ac-n') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
        const ar = window.__tall ? 9 / 16 : 16 / 9, S0 = window.__side; window.__side = (k, o, wd) => S0(k, o, wd, ar);
        for (const x of [g.good, g.good, g.high]) await __play('squat', __rep('squat', x)); await __play('squat', [.3, .6, .9].map(k => ({ shin: 25 * k, knee: 176 - 71 * k, trunk: 30 * k }))); window.__side = S0; }, { good, high });
      await settle('set');
      await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(3); }); await settle('rest');
      await ev(async () => { const it = __it(); it.sets[0].form = { k: 'deadlift', s: 74, r: [74], a: { hip: 88, knee: 74, hipTop: 172, kneeTop: 168 }, std: formStd('deadlift') }; window.dispatchEvent(new HashChangeEvent('hashchange')); await __t.sleep(600); await __t.until(() => document.querySelectorAll('#main .fs-cs li').length === 4, 3000); }); await settle('rest4');
    }
  }
  check('E no page errors', p.errs.length === 0, p.errs);
  console.log(`\n${pass} passed, ${fail} failed`); await p.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

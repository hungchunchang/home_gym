// 動作評分：鏡頭自動計次的時候，每一下照關節角度打分數；量什麼、標準幾度照這個動作在 standards/ 的那一類（沒有可以打分數的項目就只數不評分）；
// 深蹲、伏地挺身、硬舉的標準在設定頁「動作評分」改；大部分要從側面拍，引體向上從正面。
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
    put(27, ...an); put(25, ...kn); put(23, ...hip); put(11, ...sh); put(13, sh[0] + 0.05, sh[1] + 0.12); put(15, sh[0] + 0.14, sh[1] + 0.08);
    if (o.elbow != null) { const e = o.elbow * R, el = [sh[0], sh[1] + 0.12]; put(13, ...el); put(15, el[0] + 0.12 * Math.sin(e), el[1] - 0.12 * Math.cos(e)); }   // 手肘夾角 o.elbow：上臂垂下來，前臂往前彎
    if (o.back != null) {   // 弓箭步：右腳是後腳，膝蓋在髖的後下方彎成 o.back 度，小腿往後斜（左腳是前腳，照上面的）
      const at = (i, x, y) => { P[i] = { x: 0.5 + x / ar, y, visibility: 0.95 }; }, k2 = [hip[0] - 0.07, hip[1] + 0.185], d = Math.atan2(hip[0] - k2[0], hip[1] - k2[1]) + o.back * R;
      at(24, hip[0], hip[1]); at(26, ...k2); at(28, k2[0] + 0.2 * Math.sin(d), k2[1] + 0.2 * Math.cos(d));
    }
    return P;
  };
  window.__UP = { squat: { shin: 0, knee: 176, trunk: 2 }, deadlift: { shin: 0, knee: 176, trunk: 2 }, pushup: { elbow: 175, line: 178 } };
  const mix = (a, b, k) => Object.fromEntries(Object.keys(a).map(x => [x, a[x] + (b[x] - a[x]) * k]));
  /* 做一下：慢慢下去、停一下、慢慢回來 */
  window.__rep = (kind, low, up = __UP[kind]) => [0, .25, .5, .75, 1, 1, 1, 1, .75, .5, .25, 0, 0, 0, 0].map(k => mix(up, low, k));
  window.__score = (kind, poses, wide, ex) => { const c = repCounter(kind), f = formScorer(kind, ex); if (!f) return { reps: null, none: true }; let t = 0; for (const o of poses) { const lm = o && __side(kind, o, wide); t += 80; const r = c.push(lm, t, AR); f.push(lm, t, AR, r); } return { reps: c.reps, turned: f.turnedFor, front: f.front, last: f.last() && f.last().s, res: f.result() }; };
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
/* 截圖用：後來加的動作（彎舉：彎起來算一下、放到底手肘要伸直）和鏡頭不會數的動作（「錄這一組」本來就開著） */
const MORE = { schema: 'workout-plan/v1', title: '評分測試', notes: '', exercises: [{ id: 'fs_cu', name: '二頭彎舉', bodyParts: ['手臂'] }, { id: 'fs_fw', name: '農夫走路', bodyParts: ['全身'] }],
  sessions: [{ title: 'B', items: [{ exerciseId: 'fs_cu', sets: 2, reps: 8, weightKg: 8, restSec: 60 }, { exerciseId: 'fs_fw', sets: 2, durationSec: 40, weightKg: 8, restSec: 60 }] }] };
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
  const near = (a, b) => Math.abs(a - b) <= 2; const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  check('F1 a squat to 85° with the torso 6° beyond the shin scores 100 on every rep, and the mean angles are kept', r.good.reps === 2 && r.good.res.s === 100 && JSON.stringify(r.good.res.r) === '[100,100]' && near(r.good.res.a.knee, 85) && near(r.good.res.a.lean, 6), r.good);
  check('F2 too high (105° against 90°): 5° free, then 4 points a degree → 60', near(r.high.res.a.knee, 105) && Math.abs(r.high.res.s - 60) <= 6, r.high);
  check('F3 torso folded 30° beyond the shin: the lean is kept to show, it costs no points', near(r.bent.res.a.lean, 30) && r.bent.res.s === 100, r.bent);
  check('F4 filmed from the front: the rep is counted but gets no score, and "turned" grows', r.front.reps === 1 && r.front.res === null && r.front.turned >= 800, r.front);
  check('F5 the set score is the mean of the reps; no reps, no score', r.mixed.res.r[0] === 100 && r.mixed.res.r[1] < 90 && r.mixed.res.s === Math.round((r.mixed.res.r[0] + r.mixed.res.r[1]) / 2) && r.none.res === null, [r.mixed, r.none]);
  check('F6 one frame with jumping points does not make a high squat look deep', near(r.glitch.res.a.knee, 105), r.glitch);
  check('F7 push-up: 88° and a straight body is 100; a sagging body (145°) and arms not straightened (154°) both cost points', r.puGood.res.s === 100 && r.puSag.res.s < 85 && near(r.puSag.res.a.line, 145) && r.puShort.res.s < 100 && near(r.puShort.res.a.top, 154), [r.puGood, r.puSag, r.puShort]);
  check('F8 deadlift: hips folded, knees 125°, standing straight is 100, and so are the usual 95° knees; squatting it down (knees 70°) costs points', r.dlGood.res.s === 100 && r.dl95.res.s === 100 && r.dlSquat.res.s < 90 && near(r.dlSquat.res.a.knee, 70), [r.dlGood, r.dl95, r.dlSquat]);

  // ---------- 1b. 其他動作：照 standards/ 的那一類 ----------
  r = await ev(() => {
    const plan = (kind, name, extra) => { const P = formPlan(kind, name ? { id: 'x', name, ...extra } : null); return P && { move: P.move, front: P.front, list: P.list.map(c => `${c.id}${c.show ? '·' : c.max ? '≤' : '≥'}${c.std ?? ''}${c.m !== FORM_ANG[c.id] ? '@' + c.m : ''}`) }; };
    const tie = Object.entries(FORM).map(([k, cs]) => { const mv = STD.MOVES.find(m => m.id === FORM_MOVE[k]); return cs.every(c => { const x = mv.checks.find(y => y.id === c.id); return x && x.at === c.at && (c.max ? x.max === c.std && x.min == null : x.min === c.std && x.max == null) && (x.use === 'score') === !c.show; }); });
    const up = { shin: 0, knee: 176, trunk: 2, elbow: 172 }, U = o => ({ ...up, ...o });
    S.settings.formStd = 'sk=80'; const edited = plan('squat', '高腳杯深蹲'); S.settings.formStd = null;
    return {
      tie, edited,
      plans: { squat: plan('squat'), goblet: plan('squat', '高腳杯深蹲'), own: plan('squat', '評分測試自己取的名稱'), trap: plan('deadlift', '六角槓硬舉'), sumo: plan('hinge', '相撲硬舉'), row: plan('row', '划船'), bench: plan('bench', '臥推'), pull: plan('pullup', '引體向上'),
        kneePu: plan('pushup', '跪姿伏地挺身'), wallPu: plan('pushup', '扶牆伏地挺身'), stepup: plan('split', '登階'), lunge: plan('split', '弓箭步'), bridge: plan('hipthrust', '橋式'), stiff: plan('rdl', '直腿硬舉'), curl: plan('curl'), press: plan('press'), dip: plan('dip'), tri: plan('triceps'), sts: plan('sitstand') },
      /* 彎舉（彎起來算一下）：放到底手肘要伸直（≥160）；沒放到底的扣分；彎到頂的角度只顯示 */
      curl: __score('curl', [...__rep('curl', U({ elbow: 45 }), up), ...__rep('curl', U({ elbow: 45 }), up)]), curlShort: __score('curl', [...__rep('curl', U({ elbow: 45 }), U({ elbow: 135 })), ...__rep('curl', U({ elbow: 45 }), U({ elbow: 135 }))]),
      /* 肩推：推到頂手肘 ≥165 */
      press: __score('press', __rep('press', U({ elbow: 85 }), up)), pressShort: __score('press', [...__rep('press', U({ elbow: 85 }), U({ elbow: 148 })), ...__rep('press', U({ elbow: 85 }), U({ elbow: 148 }))]),
      /* 引體向上要從正面拍：正面有分數，側面沒有 */
      pullFront: __score('pullup', [...__rep('pullup', U({ elbow: 60 }), up), ...__rep('pullup', U({ elbow: 60 }), up)], 0.2), pullSide: __score('pullup', [...__rep('pullup', U({ elbow: 60 }), up), ...__rep('pullup', U({ elbow: 60 }), up)], 0.01),
      /* 椅子坐站：站直膝、髖都要 ≥165；髖沒伸直（上身還前傾 35 度）扣分 */
      sts: __score('sitstand', __rep('sitstand', { shin: 5, knee: 92, trunk: 30 }, up)), stsBent: __score('sitstand', [...__rep('sitstand', { shin: 5, knee: 92, trunk: 30 }, U({ trunk: 35 })), ...__rep('sitstand', { shin: 5, knee: 92, trunk: 30 }, U({ trunk: 35 }))]),
      /* 弓箭步：看前腳（小腿比較直的那一隻）的膝蓋 */
      lunge: __score('split', __rep('split', { shin: 2, knee: 86, trunk: 5, back: 100 }, U({ back: 176 }))), lungeHigh: __score('split', __rep('split', { shin: 2, knee: 118, trunk: 5, back: 125 }, U({ back: 176 }))),
      /* 六角槓硬舉（自己的那一類）：只看站直；划船沒有可以打分數的項目 */
      trap: __score('deadlift', __rep('deadlift', { shin: 25, knee: 100, trunk: 45 }, up), 0.01, { id: 'x', name: '六角槓硬舉' }), row: __score('row', __rep('row', U({ elbow: 60 }), up), 0.01, { id: 'x', name: '划船' }),
      rows: (() => { const txt = f => { const e = formRow(f); return e ? e.textContent : null; };
        return [txt({ k: 'squat', s: 74, r: [74], a: { knee: 101, lean: 12 }, std: { knee: 90, lean: 10 } }), txt({ k: 'deadlift', m: 'trap-bar-deadlift', s: 90, r: [90], a: { hipTop: 160, kneeTop: 171 }, std: { hipTop: 165, kneeTop: 165 } }),
          txt({ k: 'curl', m: 'biceps-curl', s: 100, r: [100], a: { elbowLow: 168, elbowTop: 44 }, std: { elbowLow: 160 } }), txt({ k: 'nothing', s: 50, r: [50], a: { knee: 100 }, std: {} })]; })(),
    };
  });
  check('K1 the three kinds whose standards can be edited in settings carry the same numbers, direction and score/show flags as standards/', r.tie.every(Boolean), r.tie);
  const PL = r.plans, L = x => x && x.list.join(' ');
  check('K2 what is measured follows the exercise\'s own entry in standards/: goblet squat (knee only), trap-bar deadlift (standing tall only), stiff-leg deadlift (knee ≥165), knee push-up (line by the knee), step-up (the straighter knee on top), bridge; an exercise with no entry uses the usual one of its kind; sumo deadlift, row, bench and wall push-up have nothing to score',
    PL.squat.move === 'squat' && L(PL.squat) === 'knee≤90 lean·10' && PL.goblet.move === 'front-squat' && L(PL.goblet) === 'knee≤90' && PL.own.move === 'squat' && PL.trap.move === 'trap-bar-deadlift' && L(PL.trap) === 'hipTop≥165 kneeTop≥165'
      && PL.sumo === null && PL.row === null && PL.bench === null && PL.wallPu === null && PL.stiff.move === 'stiff-leg-deadlift' && L(PL.stiff) === 'knee≥165 hipTop≥165' && PL.kneePu.move === 'knee-push-up' && L(PL.kneePu) === 'elbow≤90 line≥165@lineK top·160'
      && L(PL.stepup) === 'kneeTop≥165@kneeHi knee·' && L(PL.lunge) === 'knee≤90' && L(PL.bridge) === 'hipTop≥165', PL);
  check('K3 kinds without an entry of their own use the usual one: curl (arm straight at the bottom ≥160), press, dip and triceps (elbow straight ≥165), sit-to-stand (knee and hip ≥165); pull-ups are filmed from the front; a standard edited in settings also applies to other squats',
    L(PL.curl) === 'elbowLow≥160 elbowTop·50' && L(PL.press) === 'elbowTop≥165 elbowStart·' && L(PL.dip) === 'elbowTop≥165 elbow·' && L(PL.tri) === 'elbowLow≥165' && L(PL.sts) === 'kneeTop≥165 hipTop≥165' && PL.pull.front === true && L(PL.pull) === 'elbowLow≥165' && !PL.squat.front && L(r.edited) === 'knee≤80', [PL, r.edited]);
  check('K4 curl (counted at the bent end): arms let down straight score 100 and the top angle is only shown; not letting the arms down (135°) loses points on every rep',
    r.curl.reps === 2 && r.curl.res.s === 100 && near(r.curl.res.a.elbowLow, 172) && near(r.curl.res.a.elbowTop, 45) && r.curlShort.reps === 2 && r.curlShort.res.s < 60 && near(r.curlShort.res.a.elbowLow, 135) && r.curl.res.m === 'biceps-curl', [r.curl, r.curlShort]);
  check('K5 press: locked out at 172° scores 100, stopping at 148° loses points', r.press.res.s === 100 && near(r.press.res.a.elbowTop, 172) && r.pressShort.res.s < 70 && near(r.pressShort.res.a.elbowTop, 148), [r.press, r.pressShort]);
  check('K6 pull-up: filmed from the front it is scored (hanging with straight arms: 100); from the side it is counted but not scored', r.pullFront.reps === 2 && r.pullFront.front === true && r.pullFront.res && r.pullFront.res.s === 100 && r.pullSide.reps === 2 && r.pullSide.res === null && r.pullSide.turned >= 800, [r.pullFront, r.pullSide]);
  check('K7 sit-to-stand: standing up straight scores 100; hips left bent (torso 35° forward) lose points on the hip only', r.sts.res.s === 100 && near(r.sts.res.a.kneeTop, 176) && r.stsBent.res.s < 95 && r.stsBent.res.a.hipTop < 155 && near(r.stsBent.res.a.kneeTop, 176), [r.sts, r.stsBent]);
  check('K8 lunge: the front knee (the leg with the upright shin) is the one measured: 86° scores 100, 118° loses points', r.lunge.reps === 1 && r.lunge.res.s === 100 && near(r.lunge.res.a.knee, 86) && r.lungeHigh.res.s < 30 && near(r.lungeHigh.res.a.knee, 118), [r.lunge, r.lungeHigh]);
  check('K9 a trap-bar deadlift is scored on standing tall only (a deep knee bend at the bottom costs nothing); a row is counted without a score', r.trap.res.s === 100 && r.trap.res.m === 'trap-bar-deadlift' && r.trap.res.a.knee === undefined && r.row.none === true, [r.trap, r.row]);
  check('K10 the score row: an old record (no entry noted) still reads as before; a record with its entry lists that entry\'s items; a shown-only item has no standard beside it; an unknown kind draws nothing',
    /^74 分膝蓋101°≤ 90°前傾12°$/.test(r.rows[0]) && /^90 分髖站直160°≥ 165°膝站直171°≥ 165°$/.test(r.rows[1]) && /^100 分手肘伸直168°≥ 160°手肘44°$/.test(r.rows[2]) && r.rows[3] === null, r.rows);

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
  r = await ev(async () => { const c = document.querySelector('#form-card'), out = {}, urls = l => l.map(s => STD.SOURCES[s].url), tabTo = async name => { [...c.querySelectorAll('.seg button')].find(x => x.textContent === name).click(); await __t.frames(2); };
    for (const [tab, name] of [['squat', '深蹲'], ['pushup', '伏地挺身'], ['deadlift', '硬舉']]) {
      await tabTo(name); const cs = STD.MOVES.find(m => m.id === FORM_MOVE[tab]).checks.filter(k => k.use === 'score' && k.unit === 'deg');
      const hints = [...c.querySelectorAll('.cfg-row')].filter(row => row.querySelector('.stepper')).map(row => { const e = row.querySelector('.set-lbl .muted'); return !e ? null : e.querySelector('a') ? [...e.querySelectorAll('a')].map(a => a.getAttribute('href')) : e.textContent; });
      [...c.querySelectorAll('.fs-two .btn')][1].click(); await __t.frames(2); const m = document.querySelector('.modal');
      out[tab] = { hints, wantHints: cs.map(k => k.src ? urls(k.src) : '依動作定義'), t: m.querySelector('h2').textContent, rows: [...m.querySelectorAll('.sd-item')].map(i => [...[...i.querySelector('.sd-row').children].map(x => x.textContent), i.querySelector('.sd-by').textContent]),
        list: [...m.querySelectorAll('.src-l li')].map(li => [li.dataset.src, li.querySelector('a').getAttribute('href'), li.querySelector('a').target]), wantList: [...new Set(cs.flatMap(k => k.src || []))].map(s => [s, STD.SOURCES[s].url, '_blank']), over: m.scrollWidth - m.clientWidth };
      document.querySelector('.modal-x').click(); await __t.frames(2);
    }
    await tabTo('深蹲'); return out; });
  check('G4 settings: under each standard is the paper it comes from (a link) or "依動作定義"; "建議值的來源" lists each standard with its papers, then the full references with a link to the paper (doi.org when it has a DOI)',
    ['squat', 'pushup', 'deadlift'].every(k => same(r[k].hints, r[k].wantHints) && r[k].t === '建議值的來源' && same(r[k].list, r[k].wantList) && r[k].over <= 0) && same(r.squat.rows, [['蹲到底・膝蓋', '90°以下', 'Straub & Powers 2024']]) && same(r.squat.list, [['straub2024', 'https://doi.org/10.26603/001c.94600', '_blank']])
      && same(r.pushup.list.map(x => x[0]), ['fitnessgram2007', 'sanjuan2015']) && same(r.deadlift.rows.map(x => x[2]), ['Lee et al. 2018', 'Lee et al. 2018Hanen et al. 2025', '依動作定義', '依動作定義']), r);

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
  r = await ev(async () => { const b = document.querySelector('#main .fs-row .fs-by'), was = { tag: b && b.tagName, txt: b && b.textContent, n: document.querySelectorAll('#main .fs-row .fs-by').length, phase: __it().phase }; b.click(); await __t.frames(3);
    const m = document.querySelector('.modal'), out = { ...was, t: m && m.querySelector('h2').textContent, links: m ? [...m.querySelectorAll('.src-l a')].map(a => a.getAttribute('href')) : [], still: __it().phase }; document.querySelector('.modal-x').click(); await __t.frames(3); return { ...out, closed: !document.querySelector('.modal') }; });
  check('H3b the standard beside the angle is a button (only the scored item has one): it opens "建議值的來源" with the paper and its DOI link; the rest goes on behind it', r.tag === 'BUTTON' && r.txt === '≤ 90°' && r.n === 1 && r.t === '建議值的來源' && same(r.links, ['https://doi.org/10.26603/001c.94600']) && r.phase === 'rest' && r.still === 'rest' && r.closed, r);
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
      await ev(async t => { window.__tall = t; await __t.sec('form'); await __t.until(() => document.querySelector('#form-card .stepper'), 5000); await __t.sleep(300); document.querySelector('#form-card').scrollIntoView({ block: 'center' }); }, w === 390); await settle('settings');
      await ev(START, PLAN);
      await ev(async g => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => document.querySelector('#main .ac-n') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
        const ar = window.__tall ? 9 / 16 : 16 / 9, S0 = window.__side; window.__side = (k, o, wd) => S0(k, o, wd, ar);
        for (const x of [g.good, g.good, g.high]) await __play('squat', __rep('squat', x)); await __play('squat', [.3, .6, .9].map(k => ({ shin: 25 * k, knee: 176 - 71 * k, trunk: 30 * k }))); window.__side = S0; }, { good, high });
      await settle('set');
      await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(3); }); await settle('rest');
      await ev(async () => { const it = __it(); it.sets[0].form = { k: 'deadlift', s: 74, r: [74], a: { hip: 88, knee: 74, hipTop: 172, kneeTop: 168 }, std: formStd('deadlift') }; window.dispatchEvent(new HashChangeEvent('hashchange')); await __t.sleep(600); await __t.until(() => document.querySelectorAll('#main .fs-cs li').length === 4, 3000); }); await settle('rest4');
      await ev(START, MORE);
      await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => document.querySelector('#main .ac-n') && document.querySelector('#main .ac-cam video').videoWidth, 8000); await __t.sleep(300);
        const ar = window.__tall ? 9 / 16 : 16 / 9, S0 = window.__side, up = { shin: 0, knee: 176, trunk: 2, elbow: 172 }; window.__side = (k, o, wd) => S0(k, o, wd, ar);
        await __play('curl', [up, up, up]); for (const low of [172, 172, 138]) await __play('curl', __rep('curl', { ...up, elbow: 45 }, { ...up, elbow: low })); window.__side = S0; });
      await settle('more-set');
      await ev(async () => { document.querySelector('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); await __t.frames(3); }); await settle('more-rest');
      await ev(async () => { const l = __log(); l.cursor = 1; window.dispatchEvent(new HashChangeEvent('hashchange')); await __t.until(() => __it().name === '農夫走路' && document.querySelector('#main .rs-tog'), 5000); await __t.sleep(500); }); await settle('plain-ready');
    }
  }
  check('E no page errors', p.errs.length === 0, p.errs);
  console.log(`\n${pass} passed, ${fail} failed`); await p.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

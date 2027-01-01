// 語音提示和背景音樂：開始一組唸第幾組、動作、幾下和一句要點；呼吸照拍子唸「吸氣」「吐氣」；休息剩 10 秒說下一個動作；一個動作可以自己關掉。
// 背景音樂：五種都做得出來、有聲音、頭尾接得起來；自己的檔案只存在這台裝置；換到沒有音樂的動作、離開訓練就停。
// 直接用瀏覽器打開 SITE_DIR 裡的 運動筆記.html（沒有雲端）。瀏覽器是靜音的無頭 Chrome，唸的字用假的 speechSynthesis 記下來。
//   node test/web/sound_cues.js      OUT_DIR=截圖放哪裡
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('sound_cues');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PRE = `window.__said = [];
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speaking: false, pending: false, getVoices: () => [{ lang: 'zh-CN', localService: true, name: 'cn' }, { lang: 'zh_TW', localService: true, name: 'tw' }, { lang: 'en-US', localService: true, name: 'us' }],
    speak(u) { if (u.volume === 0) { window.__primed = (window.__primed || 0) + 1; return; } __said.push([u.text, u.lang, u.voice && u.voice.name]); setTimeout(() => { u.onstart && u.onstart(); u.onend && u.onend(); }, 0); }, cancel() {} } });
  window.SpeechSynthesisUtterance = function (t) { this.text = t; };`;
const HELP = () => {
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  window.__big = async () => { (document.querySelector('#main .tr-panel .big-btn') || document.querySelector('#main .tr-rest .big-btn')).click(); await __t.frames(3); };
  window.__words = () => __said.map(x => x[0]);
};
const PLAN = { schema: 'workout-plan/v1', title: '聲音測試', notes: '',
  exercises: [{ id: 'sc_a', name: '聲音深蹲', bodyParts: ['腿'], cues: ['膝蓋對著腳尖', '腳跟踩穩'] }, { id: 'sc_b', name: '腹式呼吸', bodyParts: ['核心'] }, { id: 'sc_c', name: '伏地挺身', bodyParts: ['胸'] }],
  sessions: [{ title: '聲音', items: [{ exerciseId: 'sc_a', sets: 1, reps: 8, restSec: 30 }, { exerciseId: 'sc_b', sets: 1, durationSec: 60, restSec: 30 }, { exerciseId: 'sc_c', sets: 1, reps: 5, restSec: 30 }] }] };
(async () => {
  const p = await open(FILE, 'sound_cues', { pre: PRE, w: 390, h: 844 }), { ev } = p;
  await ev(HELP);
  const ids = await ev(async P => {
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
    S.settings.camRec = false; saveSettings(); window.__pl = await commitPlanImport(v);
    return { a: v.idMap.get('sc_a'), b: v.idMap.get('sc_b'), c: v.idMap.get('sc_c') };
  }, PLAN);

  // ---------- 1. 做出來的音樂 ----------
  let r = await ev(async () => { const out = {}; for (const [k] of MUSICS) { const b = await musBuild(k), d = b.getChannelData(0); let e = 0, pk = 0, step = 0; for (let i = 0; i < d.length; i++) { e += d[i] * d[i]; pk = Math.max(pk, Math.abs(d[i])); if (i) step = Math.max(step, Math.abs(d[i] - d[i - 1])); }
    out[k] = { rms: +Math.sqrt(e / d.length).toFixed(3), peak: +pk.toFixed(2), seam: Math.abs(d[0] - d[d.length - 1]) <= step * 1.05, sec: d.length / b.sampleRate }; } return out; });
  check('S1 all five built-in tracks can be heard, none clips, and the end joins the start', Object.keys(r).length === 5 && Object.values(r).every(x => x.rms > 0.02 && x.rms < 0.3 && x.peak < 1 && x.seam), r);
  console.log(JSON.stringify(r));

  // ---------- 2. 「聲音設定」 ----------
  await ev(async id => { location.hash = '#/exercise/' + id; await __t.until(() => document.querySelector('.ex-snd'), 4000); document.querySelector('.ex-snd .btn').click(); await __t.until(() => document.querySelector('.sd-opt[data-k=sea]'), 3000); await __t.frames(3); }, ids.b);
  r = await ev(async () => { document.querySelector('.sd-opt[data-k=sea]').click(); await __t.until(() => MUS.stop, 5000); await __t.until(() => document.querySelector('.sd-opt.on').dataset.k === 'sea', 2000);
    const m = __t.modal(); return { on: MUS.key, br: m.querySelectorAll('.sd-br').length, over: m.scrollWidth - m.clientWidth, side: document.documentElement.scrollWidth - document.documentElement.clientWidth }; });
  check('S2 tapping 海浪 plays it right away and picks it; a breathing exercise also shows 吸氣、停住、吐氣', r.on === 'sea' && r.br === 3 && r.over <= 0 && r.side <= 0, r);
  await p.shot(path.join(OUT, 'dialog-zh-390.png'));
  r = await ev(async id => { await __t.click('好了', __t.modal()); await __t.frames(2); const e = await DB.get('exercises', id); return { snd: e.snd, key: MUS.key, row: document.querySelector('.ex-snd .grow > span').textContent }; }, ids.b);
  check('S3 好了 stops the preview; the choice is saved with the exercise and written on its page', eq(r.snd, { music: 'sea' }) && r.key === null && r.row === '語音提示、海浪', r);
  await p.shot(path.join(OUT, 'exercise-zh-390.png'));
  r = await ev(async () => { const s = await songAdd(new File([new Uint8Array(64)], '我的歌.mp3', { type: 'audio/mpeg' })), bad = await songAdd(new File(['x'], 'a.txt', { type: 'text/plain' })), has = !!(await DB.get('kv', 'song:' + s.id)), n = (await songsOf()).map(x => x.name); await songDel(s.id);
    return { has, bad, n, left: (await songsOf()).length, gone: !(await DB.get('kv', 'song:' + s.id)), sync: CLOUD_OWN_KV.includes('songs') }; });
  check('S4 my own file is kept on this device only, can be deleted, and a file that is not music is refused', r.has && r.bad === null && eq(r.n, ['我的歌']) && r.left === 0 && r.gone && !r.sync, r);

  // ---------- 3. 訓練 ----------
  r = await ev(async () => { __said = []; startSession(__pl, __pl.sessions[0]); await __t.until(() => document.querySelector('#main .big-btn'), 4000); await __t.frames(3); const before = __words().length; await __big(); return { before, said: __said.slice(), key: MUS.key }; });
  check('S5 starting a set says the set, the exercise, the reps and one key point, in the Taiwan voice (never the zh-CN one)', r.before === 0 && eq(r.said, [['第 1 組，聲音深蹲，8 下', 'zh-TW', 'tw'], ['膝蓋對著腳尖', 'zh-TW', 'tw']]) && r.key === null, r);
  r = await ev(async () => { __said = []; __it().setStartedAt -= 0; const t = Date.now; Date.now = () => t() + 11000; await __t.sleep(700); const a = __words(); Date.now = t; return a; });
  check('S6 ten seconds later it says the next key point, once', eq(r, ['腳跟踩穩']), r);
  await p.shot(path.join(OUT, 'set-zh-390.png'));
  r = await ev(async () => { __said = []; await __big(); const a = __words(); __it().restEndsAt = Date.now() + 10200; await __t.sleep(900); return { a, b: __words().slice(a.length), phase: __it().phase }; });
  check('S7 the rest says how long it is, and at 10 seconds what comes next', eq(r.a, ['休息 30 秒']) && eq(r.b, ['剩 10 秒，下一個動作，腹式呼吸']) && r.phase === 'wrap', r);
  r = await ev(async () => { await __big(); if (__it().phase !== 'set') { __said = []; await __big(); } await __t.until(() => MUS.stop, 5000); const it = __it(), t0 = it.setStartedAt; const a = __words(), sub = document.querySelector('.do-breath') && document.querySelector('.do-breath').textContent; it.setStartedAt = t0; const n = Date.now; Date.now = () => n() + 4200; await __t.sleep(500); const b = __words(), sub2 = document.querySelector('.do-breath').textContent; Date.now = () => n() + 10200; await __t.sleep(500); const c = __words(); Date.now = n; return { a, b, c, sub, sub2, key: MUS.key }; });
  check('S8 breathing: 吸氣 4 seconds, 吐氣 6 seconds, over and over, said and written; its music plays', eq(r.a.slice(-1), ['吸氣']) && eq(r.b.slice(-1), ['吐氣']) && eq(r.c.slice(-1), ['吸氣']) && r.sub === '吸氣 4' && r.sub2 === '吐氣 6' && r.key === 'sea', r);
  await p.shot(path.join(OUT, 'breath-zh-390.png'));
  r = await ev(async id => { S.exercises.get(id).snd = { voice: false }; await __big(); const key = MUS.key; await __big(); if (__it().phase !== 'set') { __said = []; await __big(); } __said = []; await __t.sleep(600); return { key, now: MUS.key, said: __words(), ex: __it().exerciseId === id }; }, ids.c);
  check('S9 the music stops when that exercise is done; an exercise with voice turned off is silent', r.key === null && r.now === null && r.ex && !r.said.length, r);
  r = await ev(async id => { delete S.exercises.get(id).snd; S.exercises.get(id).snd = { music: 'rain' }; await __t.until(() => MUS.key === 'rain' && MUS.stop, 5000); const a = MUS.key; location.hash = '#/'; await __t.until(() => MUS.key === null, 3000); return [a, MUS.key]; }, ids.c);
  check('S10 leaving the training stops the music', eq(r, ['rain', null]), r);
  r = await ev(() => { const f = id => { const m = STD.MOVES.find(m => m.id === id); return m && SAY_CUES[id] ? SAY_CUES[id]().length : 0; }; return STD.MOVES.map(m => m.id).filter(id => f(id) < 2); });
  check('S11 every kind of exercise in the standards has spoken key points', r.length === 0, r);
  // ---------- 4. 呼吸練習沒選過音樂也有配樂；算下數的也照拍子唸；手指按一下先把聲音叫醒 ----------
  r = await ev(() => [musicOf({ name: '腹式呼吸' }), musicOf({ id: 'breathing', name: 'Breathing' }), musicOf({ name: '深蹲' }), musicOf({ name: '呼吸', snd: { music: 'off' } }), musicOf({ name: '呼吸', snd: { music: 'rain' } }), musicOf({ name: '深蹲', snd: { music: 'beat' } })]);
  check('S13 a breathing exercise plays 海浪 unless another track or 不放 was chosen; other exercises stay silent by default', eq(r, ['sea', 'sea', '', '', 'rain', 'beat']), r);
  r = await ev(async () => { const l = __log(); if (l) await endLog(l); await __t.frames(3);
    const P = { schema: 'workout-plan/v1', title: '呼吸測試', notes: '', exercises: [{ id: 'sc_d', name: '鼻子呼吸', bodyParts: ['全身'] }], sessions: [{ title: '呼吸', items: [{ exerciseId: 'sc_d', sets: 1, reps: 3, restSec: 30 }] }] };
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd()); const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；')); const pl = await commitPlanImport(v);
    window.__primed = 0; sayPrimed = false; __said = []; startSession(pl, pl.sessions[0]); await __t.until(() => document.querySelector('#main .tr-panel .big-btn'), 4000); await __t.frames(3);
    const b = document.querySelector('#main .tr-panel .big-btn'); b.dispatchEvent(new PointerEvent('pointerup', { bubbles: true })); b.click(); await __t.until(() => MUS.stop, 5000); await __t.sleep(400);
    const a = __words(), n = Date.now; Date.now = () => n() + 4200; await __t.sleep(500); const c = __words(); Date.now = () => n() + 31000; await __t.sleep(500); const d = __words().length; Date.now = n;
    return { a, c, d, key: MUS.key, primed: __primed, ctx: _ac && _ac.state, id: v.idMap.get('sc_d') }; });
  check('S14 breathing counted in reps: the tap wakes the voice once, then 吸氣、吐氣 are said for that many breaths and 海浪 plays without choosing it', eq(r.a.slice(-1), ['吸氣']) && eq(r.c.slice(-1), ['吐氣']) && r.d === r.c.length && r.key === 'sea' && r.primed === 1, r);
  r = await ev(async id => { const ex = S.exercises.get(id); openSound(ex); await __t.until(() => document.querySelector('.sd-opt[data-k=sea].on'), 3000); document.querySelector('.sd-opt[data-k=""]').click(); await __t.until(() => ex.snd && ex.snd.music === 'off', 3000); await __t.click('好了', __t.modal()); await __t.sleep(600);
    return { snd: (await DB.get('exercises', id)).snd, key: MUS.key, of: musicOf(ex) }; }, r.id);
  check('S15 choosing 不放 on a breathing exercise is remembered and the music stays off', eq(r.snd, { music: 'off' }) && r.key === null && r.of === '', r);
  check('S12 no page errors', !p.errs.length, p.errs);
  await p.close();
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

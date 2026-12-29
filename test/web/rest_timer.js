// 組間休息和提示音：休息最後 5 秒一秒嗶一聲、倒數到了只吹一聲哨子就直接開始下一組（不用再按，也不會再吹一次）；
// 一個動作的最後一組做完也先休息（做完了那一頁底下倒數），倒數到了直接開始下一個動作的第一組；按「下一個動作」就不等了；
// 聲音筆記一邊錄一邊轉成文字（瀏覽器的語音辨識，這裡是假的），錄好了可以改，存起來，筆記上播放器底下就是那段文字。
// 直接用瀏覽器打開 SITE_DIR 裡的 運動筆記.html（沒有雲端）。麥克風是 Chrome 假的；瀏覽器是靜音的無頭 Chrome。
//   node test/web/rest_timer.js      OUT_DIR=截圖放哪裡（做完了、還在休息：1728、1280、390 × 中英日）
const path = require('path');
const { open } = require('./lib/cdp.js'); const { prepare, outDir } = require('./lib/site.js');
const { SITE_DIR } = prepare(); const OUT = outDir('rest_timer');
const FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);

const HELP = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  window.__log = () => [...S.logs.values()].find(l => l.status === 'active') || null;
  window.__it = () => { const l = __log(); return l ? l.items[l.cursor] : null; };
  window.__big = () => q('#main .tr-panel .big-btn') || q('#main .tr-rest .big-btn');
  window.__press = async sel => { const b = typeof sel === 'string' ? q(sel) : sel; if (!b) throw new Error('找不到 ' + sel); b.click(); await __t.frames(2); };
  /* 聲音：記下每一聲（第幾秒、哪一種），不真的放 */
  window.__snd = [];
  window.beep = (f, d) => { const it = __it(); __snd.push(['beep', it && it.restEndsAt ? Math.ceil((it.restEndsAt - Date.now()) / 1000) : null]); };
  window.whistle = short => { __snd.push([short ? 'short' : 'long']); };
  window.__tr = () => { const it = __it(), l = __log(); return { cursor: l && l.cursor, phase: it && it.phase, sets: it && it.sets.length, big: __big() ? __big().textContent.trim() : null, head: (q('#main .rest-title') || q('#main .rs-done-h') || q('#main .tr-set') || {}).textContent || null,
    adj: all('#main .fr-adj').map(b => b.getAttribute('aria-label')), wr: q('#main .wr-rest') ? q('#main .wr-rest').textContent : null, links: all('#main .tr-links .btn').map(b => b.textContent.trim()), over: document.documentElement.scrollWidth - document.documentElement.clientWidth }; };
  /* 語音辨識：假的，開始之後陸續聽到兩句 */
  window.__sr = [];
  window.SpeechRecognition = window.webkitSpeechRecognition = function () {
    const x = this; __sr.push(x);
    x.start = () => { x.started = true; setTimeout(() => x.onresult && x.onresult({ resultIndex: 0, results: [Object.assign([{ transcript: '膝蓋有點緊' }], { isFinal: true })] }), 150);
      setTimeout(() => x.onresult && x.onresult({ resultIndex: 1, results: [Object.assign([{ transcript: '膝蓋有點緊' }], { isFinal: true }), Object.assign([{ transcript: '下次減重量' }], { isFinal: false })] }), 300); };
    x.stop = () => { x.stopped = true; };
  };
};
const PLAN = { schema: 'workout-plan/v1', title: '休息測試', notes: '',
  exercises: [{ id: 'rt_a', name: '休息測試甲', bodyParts: ['腿'] }, { id: 'rt_b', name: '休息測試乙', bodyParts: ['核心'] }],
  sessions: [{ title: '休息', items: [{ exerciseId: 'rt_a', sets: 2, reps: 5, restSec: 7 }, { exerciseId: 'rt_b', sets: 2, reps: 5, restSec: 7 }] }] };

(async () => {
  const p = await open(FILE, 'rest_timer', { media: true });
  const { ev } = p;
  await ev(HELP);
  const ids = await ev(async P => {
    P.weekOf = ymd(mondayOf(new Date())); P.sessions[0].day = dayKeyOf(ymd());
    const v = validatePlan(P); if (v.errors.length) throw new Error(v.errors.join('；'));
    const plan = await commitPlanImport(v); S.settings.sound = true; S.settings.camRec = false; saveSettings();   // 這裡不錄每一組（預設是錄的，那個在 train_rec 測）
    return { plan: plan.id, a: v.idMap.get('rt_a'), b: v.idMap.get('rt_b') };
  }, PLAN);
  await ev(async id => { const plan = S.plans.get(id); startSession(plan, plan.sessions[0]); await __t.until(() => __big(), 4000); await __t.frames(2); }, ids.plan);

  // ---------- 1. 組間休息：最後 5 秒逐秒嗶、到了吹一聲就開始下一組 ----------
  let r = await ev(async () => { await __press(__big()); const a = __snd.slice(); await __press(__big()); const b = __tr(); __snd = []; return { a, b }; });
  check('T1 pressing 開始第 1 組 blows one short whistle; 做完這一組 goes to the rest countdown', eq(r.a, [['short']]) && r.b.phase === 'rest' && r.b.sets === 1, r);
  r = await ev(async () => { await __t.until(() => __it().phase === 'set', 10000, 50); await __t.frames(2); return { snd: __snd.slice(), tr: __tr() }; });
  check('T2 the last 5 seconds of the rest beep once a second (5, 4, 3, 2, 1), then one long whistle and the next set starts by itself — no second whistle',
    eq(r.snd, [['beep', 5], ['beep', 4], ['beep', 3], ['beep', 2], ['beep', 1], ['long']]) && r.tr.phase === 'set' && r.tr.head === '第 2 組' && r.tr.big === '做完這一組', r);

  // ---------- 2. 最後一組做完：做完了那一頁倒數，到了直接開始下一個動作 ----------
  r = await ev(async () => { __snd = []; await __press(__big()); return __tr(); });
  check('T3 the last set of an exercise: "做完了" with a rest countdown under it, the big "下一個動作" button, and − / + 15 seconds beside the countdown',
    r.phase === 'wrap' && r.head === '做完了' && /^休息0:0[67]$/.test(r.wr) && r.big === '下一個動作休息測試乙' && eq(r.links, ['修改這幾組']) && eq(r.adj, ['少休息 15 秒', '多休息 15 秒']) && r.over === 0, r);
  await p.shot(path.join(OUT, 'wrap-rest-zh-1728.png'));
  r = await ev(async () => { await __t.until(() => __log().cursor === 1 && __it().phase === 'set', 10000, 50); await __t.frames(2); return { snd: __snd.slice(), tr: __tr(), a: __log().items[0] }; });
  check('T4 when it runs out: beeps for the last 5 seconds, one long whistle, and the next exercise\'s first set is already going',
    eq(r.snd, [['beep', 5], ['beep', 4], ['beep', 3], ['beep', 2], ['beep', 1], ['long']]) && r.tr.cursor === 1 && r.tr.phase === 'set' && r.tr.head === '第 1 組' && r.a.done === true && r.a.restEndsAt === null, r);

  // ---------- 3. 不等了、多休息 15 秒、視窗開著的時候 ----------
  r = await ev(async () => { await __press(__big()); __snd = []; const adj = document.querySelectorAll('#main .fr-adj'), free0 = S.settings.freeRest; await __press(adj[1]); const it = __it(), left = Math.round((it.restEndsAt - Date.now()) / 1000), kept = [it.restSec - it.planned.restSec, S.settings.freeRest === free0, S.plans.get(__log().planId).sessions[0].items[__log().cursor].restSec === it.planned.restSec]; await __press(__big()); return { left, kept, snd: __snd.slice(), tr: __tr() }; });
  check('T5 + beside the countdown adds 15 seconds, for this exercise in this training only (the plan and the "直接開始" rest stay); "不等了，開始第 2 組" starts at once with one short whistle', r.left >= 20 && r.left <= 22 && eq(r.kept, [15, true, true]) && eq(r.snd, [['short']]) && r.tr.phase === 'set' && r.tr.head === '第 2 組', r);
  r = await ev(async () => { await __press(__big()); __snd = []; await __t.sleep(400); return __tr(); });
  check('T6 the last exercise\'s last set has no next exercise to rest for: "做完了" with no countdown and no − / +', r.phase === 'wrap' && r.cursor === 1 && r.wr === null && !r.adj.length && eq(r.links, ['修改這幾組']) && r.big === '完成今天的訓練', r);

  // ---------- 4. 聲音筆記轉成文字 ----------
  r = await ev(async exId => {
    const pr = openVoiceRecorder(S.exercises.get(exId));
    await __t.until(() => { const m = __t.modal(); return m && m.querySelector('.vr-btn:not([disabled])'); }, 5000); await __t.sleep(700);
    const m = __t.modal(); m.querySelector('.vr-btn').click(); await __t.until(() => m.querySelector('.vr-text'), 3000); await __t.frames(2);
    const ta = m.querySelector('.vr-text'), first = ta.value, lang = __sr[0].lang;
    ta.value = '膝蓋有點緊，下次減一點重量'; await __t.click('存好了', m); const meta = await pr;
    return { first, lang, text: meta && meta.text, saved: S.videos.get(meta.id).text };
  }, ids.a);
  check('T7 recording a voice note listens at the same time (zh-TW): when it stops, what was heard is in a box under the player (the finished sentence and the one still coming), and an edit is what gets saved',
    r.first === '膝蓋有點緊下次減重量' && r.lang === 'zh-TW' && r.text === '膝蓋有點緊，下次減一點重量' && r.saved === r.text, r);
  r = await ev(async exId => { await __t.go('#/exercise/' + exId); await __t.until(() => document.querySelector('#main .vc-text'), 4000); await __t.frames(2); return [...document.querySelectorAll('#main .vc-text')].map(x => x.textContent); }, ids.a);
  check('T8 the saved voice note shows its text under the player', r.includes('膝蓋有點緊，下次減一點重量'), r);

  /* 手機：麥克風已經給錄音用了，語音辨識一開就結束（或出錯）。以前會馬上一直重開，一直跳出麥克風的提示，「停」按不到 */
  for (const [name, err] of [['ends at once', null], ['audio-capture error', 'audio-capture']]) {
    r = await ev(async ([exId, err]) => {
      const keep = window.SpeechRecognition; let n = 0;
      window.SpeechRecognition = window.webkitSpeechRecognition = function () { const x = this; x.start = () => { n++; setTimeout(() => { if (err && x.onerror) x.onerror({ error: err }); if (x.onend) x.onend(); }, 20); }; x.stop = () => {}; };
      const pr = openVoiceRecorder(S.exercises.get(exId));
      await __t.until(() => { const m = __t.modal(); return m && m.querySelector('.vr-btn:not([disabled])'); }, 5000); await __t.sleep(3500);
      const m = __t.modal(), b = m.querySelector('.vr-btn'), R = b.getBoundingClientRect(), hit = b.contains(document.elementFromPoint(R.left + R.width / 2, R.top + R.height / 2));
      b.click(); await __t.until(() => m.querySelector('.vc'), 3000); const stopped = !!m.querySelector('.vc'), text = m.querySelector('.vr-text') ? m.querySelector('.vr-text').value : null;
      await __t.click('存好了', m); const meta = await pr;
      window.SpeechRecognition = window.webkitSpeechRecognition = keep;
      return { n, hit, stopped, text, saved: !!(meta && S.videos.get(meta.id)) };
    }, [ids.a, err]);
    check(`T8b speech recognition that ${name} (phones, where the recording already holds the microphone) is not restarted over and over: at most 3 tries, "停" can still be pressed and the sound is kept`,
      r.n >= 1 && r.n <= (err ? 1 : 3) && r.hit && r.stopped && r.saved, r);
  }

  /* 按了「停」，錄音那邊一直不回「停好了」（手機上麥克風被拿走的時候）：1.2 秒後自己收尾，錄到的照樣留著 */
  r = await ev(async exId => {
    const keep = MediaRecorder.prototype.stop; MediaRecorder.prototype.stop = function () { this.__stuck = true; };
    const pr = openVoiceRecorder(S.exercises.get(exId));
    await __t.until(() => { const m = __t.modal(); return m && m.querySelector('.vr-btn:not([disabled])'); }, 5000); await __t.sleep(1300);
    const m = __t.modal(); m.querySelector('.vr-btn').click(); await __t.sleep(300); const soon = !!m.querySelector('.vc');
    await __t.until(() => m.querySelector('.vc'), 3000).catch(() => {}); const done = !!m.querySelector('.vc');
    MediaRecorder.prototype.stop = keep;
    if (done) { await __t.click('存好了', m); } const meta = done ? await pr : null;
    return { soon, done, saved: !!(meta && S.videos.get(meta.id)) };
  }, ids.a);
  check('T8c "停" when the recorder never reports that it stopped: the page finishes by itself after about a second and the sound is kept', !r.soon && r.done && r.saved, r);

  // ---------- 休息畫面：幾下和公斤同一排、放得下，手機（Safari 有網址列的高度）不用捲 ----------
  for (const lang of ['zh', 'en', 'ja']) {
    await ev(l => localStorage.setItem('homegym-lang', l), lang);
    await p.reload();
    await ev(HELP);
    for (const timed of [false, true]) {
      await ev(async timed => { const l = __log(); l.cursor = 0; const it = l.items[0], x = it.sets[0]; it.planned = timed ? { sets: 3, durationSec: 90 } : { sets: 3, reps: 10 }; Object.assign(x, timed ? { reps: null, durationSec: 90 } : { reps: 10, durationSec: null }, { weightKg: 22.5 });
        it.sets = [x]; it.phase = 'rest'; it.done = false; it.restTotal = 90; it.restEndsAt = Date.now() + 75000; await persist('logs', l); await __t.go('#/'); await __t.go('#/train/' + l.id); await __t.until(() => document.querySelector('#main .rest-card'), 4000); }, timed);
      for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 664], [360, 640]]) {
        await p.size(w, hh); await ev(() => __t.frames(3));
        const o = await ev(() => { const d = document.documentElement, c = document.querySelector('.rest-card').getBoundingClientRect(), s = [...document.querySelectorAll('.rest-card .stepper')].map(e => e.getBoundingClientRect());
          return { n: s.length, dy: Math.round(s[1].top - s[0].top), dw: Math.round(s[1].width - s[0].width), out: s[1].right > c.right, cut: [...document.querySelectorAll('.rest-card .st-in')].filter(e => e.scrollWidth > e.clientWidth).map(e => e.value), mark: (m => m.width > 0 && m.left >= c.left && m.right <= c.right && (m.bottom <= s[0].top || m.right <= s[0].left))(document.querySelector('.rest-card .rc-ok').getBoundingClientRect()), over: d.scrollWidth - d.clientWidth, scroll: d.scrollHeight - innerHeight }; });
        check(`T10 ${lang} ${w}px ${timed ? 'seconds' : 'reps'}: what you did and the weight sit in one row, same width, numbers not cut off, 已儲存 fits above or beside them, and the rest screen does not scroll`,
          o.n === 2 && o.dy === 0 && o.dw === 0 && !o.out && !o.cut.length && o.mark && o.over === 0 && o.scroll <= 0, o);
      }
      if (lang === 'zh') {
        const o = await ev(async () => { const l = __log(), x = l.items[0].sets[0], v = x.durationSec || x.reps, m = document.querySelector('.rest-card .rc-ok'), was = m.classList.contains('hit'); document.querySelectorAll('.rest-card .stepper')[0].querySelectorAll('.st-btn')[1].click(); await __t.until(async () => { const y = (await DB.get('logs', l.id)).items[0].sets[0]; return (y.durationSec || y.reps) > v; }, 3000);
          return { text: m.textContent, was, hit: m.classList.contains('hit'), same: m === document.querySelector('.rest-card .rc-ok') }; });
        check(`T10b ${timed ? 'seconds' : 'reps'}: beside the title it says 已儲存; pressing + is kept at once and the mark moves for a moment`, o.text === '已儲存' && !o.was && o.hit && o.same, o);
      }
    }
    await p.size(1728, 1000);
  }

  // ---------- 5. 截圖：做完了、還在休息（三種寬 × 三種語言） ----------
  for (const lang of ['zh', 'en', 'ja']) {
    await ev(l => localStorage.setItem('homegym-lang', l), lang);
    await p.reload();
    await ev(HELP);
    await ev(async () => { const l = __log(); l.cursor = 0; const it = l.items[0]; it.phase = 'wrap'; it.done = false; it.restTotal = 90; it.restEndsAt = Date.now() + 75000; await persist('logs', l); await __t.go('#/train/' + l.id); await __t.until(() => document.querySelector('#main .wr-rest'), 4000); await __t.frames(2); });
    for (const [w, hh] of [[1728, 1000], [1280, 800], [390, 844]]) {
      await p.size(w, hh); await ev(() => __t.frames(3));
      const o = await ev(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
      check(`T9 ${lang} ${w}px: the rest countdown under 做完了 fits (nothing sticks out sideways)`, o === 0, o);
      await p.shot(path.join(OUT, `wrap-rest-${lang}-${w}.png`));
    }
    await p.size(1728, 1000);
  }

  check('Z1 no errors on the page', p.errs.length === 0, p.errs.slice(0, 5));
  await p.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

// 五段示範短片各做什麼：prepare 準備好資料、打開那一頁（不錄）；act 是錄下來的那一段。畫面上的字用網頁自己的翻譯（$t）找，所以同一份也能錄英文、日文。
// 人、課表、紀錄全部是編的。
const X = {
  who: '55 歲，剛開始運動', goal: '膝蓋有力，爬樓梯不喘', freq: '3 天',
  reply: '腿和核心\n週一、週三、週五\n1. 徒手深蹲 3組x10下 休60秒\n2. 橋式 3組x12下 休60秒\n3. 棒式 30秒 2組 休45秒\n4. 站姿提踵 3組x12下 休45秒',
  today: '肩膀和臀部\n週二\n1. 啞鈴肩推 2組x8下 4公斤 休60秒\n2. 橋式 1組x12下 休60秒',
  run: '河濱晨跑', ride: '河堤單車', walk: '晚飯後散步',
};
/* 編一段時間的紀錄：每週一、三、五做課表，中間有跑步、單車、散步 */
const seed = X => {
  const day = 86400000, ymd = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`, now = new Date();
  const v = validatePlan(textPlan(X.reply).raw); return commitPlanImport(v).then(async () => {
    const plan = [...S.plans.values()].sort((a, b) => String(b.importedAt).localeCompare(String(a.importedAt)))[0], se = plan.sessions[0];
    for (let n = 70; n >= 0; n--) {
      const d = new Date(now - n * day), wd = d.getDay(), date = ymd(d), up = Math.floor((70 - n) / 24);
      if ([1, 3, 5].includes(wd) && n % 13 !== 6 || n === 0) {
        const at = date + 'T11:00:00.000Z', id = 'demo-l' + n;
        const log = { id, planId: plan.id, sessionId: se.id, planTitle: plan.title, sessionTitle: se.title, date, startedAt: at, endedAt: date + 'T11:32:00.000Z', status: 'done', note: '', cursor: 0,
          items: se.items.map(it => { const ex = S.exercises.get(it.exerciseId); return { exerciseId: it.exerciseId, name: ex.name, bodyParts: ex.bodyParts.slice(), planned: { sets: it.sets, reps: it.reps, durationSec: it.durationSec, perSide: false, weightKg: it.weightKg, restSec: it.restSec, note: '' },
            phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, note: '', videoIds: [],
            sets: Array.from({ length: it.sets }, () => ({ reps: it.reps ? it.reps + (up > 1 ? 2 : 0) : null, durationSec: it.durationSec ? it.durationSec + up * 5 : null, weightKg: 0, startedAt: at, endedAt: at, elapsedSec: 0 })) }; }) };
        S.logs.set(id, log); await persist('logs', log);
      }
      const act = (type, title, extra) => { const a = { schema: 'activity/v1', id: 'demo-a' + n + type, type, date, startedAt: date + 'T06:32:00', title, source: 'garmin', ...extra }; S.activities.set(a.id, a); return persist('activities', a); };
      if (wd === 6 || n === 0) await act('running', X.run, { durationSec: 1836 + n * 6, movingSec: 1822 + n * 6, distanceM: 5020, avgHr: 142, maxHr: 163, calories: 311, elevGainM: 18 });
      if (wd === 0 && n % 2) await act('cycling', X.ride, { durationSec: 4380, movingSec: 4215, distanceM: 30480, avgHr: 131, maxHr: 158, calories: 742, elevGainM: 96 });
      if (wd === 4 && n % 3) await act('walking', X.walk, { durationSec: 2400, distanceM: 2600 });
    }
  });
};
const REQ = 'hgq_' + 'demo-'.repeat(12);

export default {
  /* 用 AI 排課表：填一張表、複製提示詞、把回覆貼回來 */
  import: {
    prepare: D => D.reload('#/plans'),
    act: async S => {
      await S.hold(700); await S.press('button', '新增課表');
      await S.hold(500); await S.press('.add-way', '請 AI 排');
      await S.hold(400); await S.press('#need-who'); await S.type(X.who);
      await S.press('#need-goal'); await S.type(X.goal); await S.press('#need-freq'); await S.type(X.freq);
      await S.hold(300); await S.press('button.btn-primary', '複製，下一步');
      await S.hold(900); await S.press('.imp-text'); await S.paste(X.reply);
      await S.hold(1500); await S.poster(); await S.press('button.btn-primary', '匯入');
      await S.hold(2200);
    },
  },
  /* 照課表訓練：首頁、開始、做完一組、休息、下一個動作、做完了 */
  train: {
    prepare: async D => {
      await D.ev(async X => { await commitPlanImport(validatePlan(textPlan(X.today).raw)); const p = [...S.plans.values()][0]; await assignTraining(ymd(), p, p.sessions[0]); S.settings.camRec = false; S.settings.recSet = Object.fromEntries([...S.exercises.keys()].map(k => [k, false])); saveSettings(); }, X);
      await D.reload('#/');
    },
    act: async S => {
      await S.hold(700); await S.press('.btn-start', '開始訓練');
      await S.hold(700); await S.press('.big-btn'); await S.hold(1500); await S.poster(); await S.press('.big-btn', '做完這一組');
      await S.hold(1700); await S.press('.big-btn', '不等了'); await S.hold(900); await S.press('.big-btn', '做完這一組');
      await S.hold(900); await S.press('.big-btn', '下一個動作'); await S.hold(600); await S.press('.big-btn');
      await S.hold(900); await S.press('.big-btn', '做完這一組'); await S.hold(700); await S.press('.big-btn');
      await S.hold(2000);
    },
  },
  /* 看成果：這一天、這一週、這個月、練到哪些部位、個人最佳 */
  records: {
    prepare: async D => { await D.ev(seed, X); await D.reload('#/stats'); },
    act: async S => {
      await S.hold(1300); await S.press('.rspan .rtab', '週'); await S.hold(1600);
      await S.press('.rspan .rtab', '月'); await S.hold(1700); await S.poster();
      await S.press('.runit button', '肌群'); await S.hold(1800); await S.press('.rbest-b'); await S.hold(2200);
    },
  },
  /* 連接 AI：應用程式打開的那一頁，按「允許」，設定裡看得到 */
  connect: {
    prepare: async D => {
      const grants = [];
      D.hook(async req => { const p = req.url.split('?')[0];
        if (p === '/api/connect/allow') { grants.push({ id: 'g1', app: 'Claude', host: 'claude.ai', created: Date.now(), lastUsed: Date.now() }); return { body: { redirect: D.f.url + '/#/settings' } }; }
        return p === '/api/grants' ? { body: { grants } } : null; });
      await D.reload('#/connect?' + new URLSearchParams({ req: REQ, app: 'Claude', host: 'claude.ai' }));
    },
    act: async S => { await S.hold(1900); await S.poster(); await S.press('.btn-primary', '允許'); await S.hold(900); await S.to('#ai-card h2'); await S.hold(2400); },
  },
  /* 匯入以前的紀錄：指令列工具把手錶的紀錄放進來，紀錄頁就看得到 */
  activities: {
    prepare: async D => { await D.ev(seed, X); await D.reload('#/stats'); },
    act: async S => {
      await S.ev(async X => {   // 終端機的樣子：照 home-gym activities add 印出來的開頭幾行
        const t = document.createElement('div'); t.id = 'demo-term'; t.style.cssText = 'position:fixed;inset:0;z-index:2147483000;background:#eef1f7;display:grid;place-items:center;transition:opacity .35s';
        t.innerHTML = '<div style="width:86%;height:74%;border-radius:16px;background:#141b2b;box-shadow:0 18px 50px rgba(20,27,43,.35);padding:22px 28px;box-sizing:border-box;font:500 26px/1.62 ui-monospace,Menlo,Consolas,\'DejaVu Sans Mono\',monospace;color:#e8ecf6"><div style="display:flex;gap:9px;margin-bottom:18px"><i></i><i></i><i></i></div><pre style="margin:0;font:inherit;white-space:pre-wrap"></pre></div>';
        for (const i of t.querySelectorAll('i')) i.style.cssText = 'width:13px;height:13px;border-radius:50%;background:#4a5568';
        document.body.append(t); __cur.hide(true); window.__term = t.querySelector('pre');
      }, X);
      await S.hold(500);
      await S.ev(async () => { const w = ms => new Promise(r => setTimeout(r, ms)), cmd = 'home-gym activities add garmin.json | head -5';
        for (let i = 0; i <= cmd.length; i++) { __term.textContent = '$ ' + cmd.slice(0, i) + '▌'; await w(38); }
        await w(500); const out = ['{', '  "ok": true,', '  "added": 24,', '  "updated": 0,', '  "unchanged": 0,']; __term.textContent = '$ ' + cmd + '\n'; await w(450);
        for (const l of out) { __term.textContent += l + '\n'; await w(70); } __term.textContent += '$ ▌'; });
      await S.hold(1500);
      await S.ev(async () => { document.querySelector('#demo-term').style.opacity = 0; await new Promise(r => setTimeout(r, 380)); document.querySelector('#demo-term').remove(); __cur.hide(false); });
      await S.hold(1200); await S.press('.rmain button', X.run); await S.hold(2000); await S.poster();
      await S.press('.rspan .rtab', '月'); await S.hold(1500); await S.press('.runit button', '運動類型'); await S.hold(2200);
    },
  },
};

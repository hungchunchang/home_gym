// 請 AI 排課表（D41 A）：「新增課表」最上面那一塊——沒登入只有「先登入」；登入了選 Claude／ChatGPT／Gemini，照三步連好（連上是看 /api/grants），
// 一句話＋「複製，打開 Claude」，等課表送過來（等的時候才同步，後面的畫面不動），送到了變成「Claude 排好了」（還缺什麼、排到哪幾天、每次做什麼），
// 課表上標「Claude 排的」；訓練計劃「課表做完了」的「排課表」（打開新增課表，怎麼排自己選）；設定的「連接的 AI」。
// 連接器是真的走一遍：本機的後端（server/dev.mjs，跑的是同一支 Worker，資料庫是這一次新開的暫存檔），在 Node 這邊扮演 AI 應用程式
// （登記、/authorize、按「允許」、換通行證、叫 add_plan），帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的；
// 「打開 Claude」不會真的開分頁（window.open 換成只記下網址），剪貼簿也換成只記下內容。
//   node test/web/ai_plan.js      CF_PORT=後端的埠（預設 9796）  SHOTS=截圖另外放一份到哪裡（有給才放）
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('ai_plan');
const { client } = require('../server/connect.js');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PORT = +(process.env.CF_PORT || 9796), SHOTS = process.env.SHOTS || null;
const WIDTHS = [[1728, 1000], [1280, 800], [390, 844]];
const pad = n => String(n).padStart(2, '0'), ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const ahead = wd => { const d = new Date(); d.setDate(d.getDate() + 1); while (d.getDay() !== wd) d.setDate(d.getDate() + 1); return d; };   // 下一個星期幾（不含今天）
const WED = ahead(3), SAT = ahead(6), short = d => `${d.getMonth() + 1}/${d.getDate()}（${'日一二三四五六'[d.getDay()]}）`;
const PAST = (() => { const d = new Date(); d.setDate(d.getDate() - 3); return ymd(d); })(), OLD = (() => { const d = new Date(); d.setMonth(d.getMonth() - 4); return ymd(d); })();
const TITLE = '腿力與平衡（測試）';
const PLAN = {
  title: TITLE,
  exercises: [{ id: 'aip-chair-squat', name: '椅子深蹲（測試）', bodyParts: ['大腿前側'], cues: ['膝蓋對腳尖'] }, { id: 'aip-wall-push', name: '扶牆伏地挺身（測試）', bodyParts: ['胸部'] }],
  sessions: [{ title: '腿和手', day: 'wed', items: [{ exerciseId: 'aip-chair-squat', sets: 2, reps: 10, weightKg: 2 }, { exerciseId: 'aip-wall-push', sets: 2, reps: 8, weightKg: 1 }] },
    { title: '再一次', day: 'sat', items: [{ exerciseId: 'aip-chair-squat', sets: 2, reps: 10, weightKg: 2 }] }],
};
// 補好的那一份：加了平衡動作、寫了怎麼往上加（同名同週，存進去會換掉原本那一份）
const FIXED = { ...PLAN, notes: '每週每組加 1 下，加到 12 下再加重量', exercises: [...PLAN.exercises, { id: 'aip-one-leg', name: '扶椅單腳站（測試）', bodyParts: ['平衡'] }],
  sessions: [{ ...PLAN.sessions[0], items: [...PLAN.sessions[0].items, { exerciseId: 'aip-one-leg', sets: 2, durationSec: 20, note: '扶著椅背' }] }, PLAN.sessions[1]] };
const SCHED = [{ date: ymd(WED), session: 1 }, { date: ymd(SAT), session: 2 }];

/* 每一頁載入前先跑：window.open 只記下網址（不開分頁），剪貼簿只記下內容 */
const PRE = `(() => { window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; };
  window.__copied = []; try { if (!navigator.clipboard) Object.defineProperty(navigator, 'clipboard', { value: {}, configurable: true }); navigator.clipboard.writeText = async t => { window.__copied.push(String(t)); }; } catch (e) {} })();`;
const HELP = () => {
  try { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); } catch (e) {}
  window.__dlg = () => __t.modal();
  window.__aip = () => { const m = __t.modal(); return m && m.querySelector('.aip'); };
  /* 新增課表視窗現在的樣子 */
  window.__state = () => {
    const m = __t.modal(); if (!m) return null;
    const a = m.querySelector('.aip'), vis = el => !!el && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
    const body = m.querySelector('.modal-body'), r = m.getBoundingClientRect();
    return {
      title: m.querySelector('.modal-head h2').textContent, label: m.getAttribute('aria-label'),
      head: a ? (a.querySelector('.aip-h h2') || {}).textContent : null, chip: a && a.querySelector('.aip-stat') ? a.querySelector('.aip-stat').textContent + (a.querySelector('.aip-stat.on') ? '(on)' : '') : null,
      apps: a ? [...a.querySelectorAll('.aip-app')].map(b => b.textContent + (b.classList.contains('on') ? '(on)' : '') + (b.querySelector('svg') ? '(✓)' : '')) : null,
      steps: a ? [...a.querySelectorAll('.aip-steps li > b')].map(b => b.textContent) : null, path: a && a.querySelector('.aip-steps .path') ? a.querySelector('.aip-steps .path').textContent : null,
      addr: a && a.querySelector('.aip-addr code') ? a.querySelector('.aip-addr code').textContent : null,
      add: a && a.querySelector('.aip-steps a') ? { href: a.querySelector('.aip-steps a').href, text: a.querySelector('.aip-steps a').textContent, target: a.querySelector('.aip-steps a').target, rel: a.querySelector('.aip-steps a').rel } : null,
      ask: a && a.querySelector('textarea') ? a.querySelector('textarea').value : null,
      btns: a ? [...a.querySelectorAll('button, a')].filter(vis).map(b => b.textContent.trim()) : null,
      wait: a && a.querySelector('.aip-wait h3') ? a.querySelector('.aip-wait h3').textContent : null, clock: a && a.querySelector('.aip-wait-h .muted') ? a.querySelector('.aip-wait-h .muted').textContent : null,
      quote: a && a.querySelector('.aip-quote') ? a.querySelector('.aip-quote').textContent : null,
      reads: vis(m.querySelector('.aip-reads')) ? [...m.querySelectorAll('.aip-reads dt')].map((dt, i) => dt.textContent + '=' + m.querySelectorAll('.aip-reads dd')[i].textContent) : null,
      readsS: vis(m.querySelector('.aip-reads-s')) ? m.querySelector('.aip-reads-s').textContent : null,
      other: m.querySelector('.aip-other h3') ? m.querySelector('.aip-other h3').textContent : null,
      ways: [...m.querySelectorAll('.way-row')].filter(w => !w.hidden).map(w => w.querySelector('strong').textContent + '=' + [...w.querySelectorAll('button')].map(b => b.textContent).join('|')),
      miss: m.querySelector('.aip-miss') ? { h: m.querySelector('.aip-miss h3').textContent, btn: (m.querySelector('.aip-miss .btn') || {}).textContent || null, rows: [...m.querySelectorAll('.aip-miss li')].map(li => li.querySelector('b').textContent + '=' + li.querySelector('span').textContent) } : null,
      plan: m.querySelector('.aip-plan') ? { title: m.querySelector('.aip-plan-h b').textContent, badge: (m.querySelector('.aip-plan-h .badge') || {}).textContent || null, dates: m.querySelector('.aip-plan > .muted').textContent,
        sess: [...m.querySelectorAll('.aip-sess')].map(x => [...x.children].map(c => c.textContent).join('|')) } : null,
      risk: m.querySelector('.aip-arrive .risk-line') ? m.querySelector('.aip-arrive .risk-line').textContent : null,
      foot: [...m.querySelectorAll('.modal-foot > *')].map(b => b.textContent.trim()),
      fits: r.left >= 0 && r.right <= innerWidth + 0.5 && r.top >= 0 && r.bottom <= innerHeight + 0.5, innerX: body.scrollWidth - body.clientWidth, over: __t.overflow(), box: [r.left, r.top, r.width, r.height].map(Math.round),
    };
  };
  window.__openAdd = async () => { await __t.go('#/plans', 450); const b = [...document.querySelectorAll('#main button')].find(x => x.textContent.trim() === '＋ 新增課表' && x.getClientRects().length); if (!b) throw new Error('找不到「＋ 新增課表」'); b.click(); await __t.until(() => __t.modal() && __t.modal().querySelector('.way-row'), 1500, 15);
    /* 還沒連過 AI 的話，「請 AI 排課表」那一塊收在「讓 AI 直接存進來 › 連接 AI」後面 */
    await __t.idle(300); const lk = __t.find('連接 AI', __t.modal()); if (lk && lk.getClientRects().length) { lk.click(); await __t.idle(200); } return __state(); };
  window.__closeAll = async () => { while (modalStack.length) modalStack[modalStack.length - 1].close(); await __t.frames(2); };
  /* 後面那一頁有沒有動：視窗開著的時候數 #main 裡的變動 */
  window.__watchMain = () => { window.__mut = 0; if (window.__mo) window.__mo.disconnect(); window.__mo = new MutationObserver(l => { window.__mut += l.length; }); window.__mo.observe(document.querySelector('#main'), { subtree: true, childList: true, characterData: true, attributes: true }); };
  /* 數同步：誰叫了 cloudSync */
  window.__syncs = 0; const s0 = window.cloudSync; window.cloudSync = (...a) => { window.__syncs++; return s0(...a); };
  window.__settingsRows = () => { const c = [...document.querySelectorAll('#main .card')].find(c => (c.querySelector('h2') || {}).textContent === '連接的 AI');
    return c ? { rows: [...c.querySelectorAll('.set-line')].map(l => l.textContent), group: c.closest('.set-grp').querySelector('.set-gt').textContent, after: c.previousElementSibling && c.previousElementSibling.querySelector('h2').textContent, next: c.nextElementSibling && c.nextElementSibling.querySelector('h2').textContent,
      p: c.querySelectorAll('p:not(.set-ttl)').length, inside: [...c.querySelectorAll('.set-line button, .set-line a')].every(b => { const r = b.getBoundingClientRect(), cr = c.querySelector('.set-b').getBoundingClientRect(); return r.right <= cr.right + 0.5 && r.left >= cr.left - 0.5; }), tops: [...c.querySelectorAll('.set-line')].map(l => Math.round(l.getBoundingClientRect().top + scrollY)) } : null; };
};
const steady = (p, w) => p.ev(async w => { const fr = () => new Promise(r => requestAnimationFrame(r)); let last = '', same = 0;
  for (let i = 0; i < 120 && same < 2; i++) { await fr(); const m = document.querySelector('#modal-root .modal'); const k = [innerWidth, document.documentElement.scrollWidth, document.documentElement.scrollHeight, m ? m.getBoundingClientRect().height : 0].join(); same = innerWidth === w && k === last ? same + 1 : 0; last = k; } }, w);

(async () => {
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const C = client({ url: be.url });
  const A = await open(be.url + '/#/plans', 'aiplanA', { pre: PRE, plans: 0 });
  const help = async () => { await A.ev(HELP0); await A.ev(HELP); await A.ev(() => __settle()); };
  await help();
  const shots = async (name, prep) => {   // 三種寬度各截一張（prep：換了寬度之後先做的事，例如捲到那一格）；回傳各寬度的量測
    const out = {};
    for (const [w, hh] of WIDTHS) {
      await A.size(w, hh); await steady(A, w); if (prep) await A.ev(prep); await A.ev(() => __t.frames(2));
      out[w] = await A.ev(() => ({ over: __t.overflow(), ...(__t.modal() ? (({ fits, innerX, box }) => ({ fits, innerX, box }))(__state()) : {}) }));
      const f = `d41-${name}-${w}.png`; await A.shot(path.join(OUT, f)); if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); fs.copyFileSync(path.join(OUT, f), path.join(SHOTS, f)); }
    }
    await A.size(1728, 1000); await steady(A, 1728);
    return out;
  };
  const fitsAll = o => Object.values(o).every(x => x.over <= 0 && (x.fits === undefined || (x.fits && x.innerX <= 0)));
  const boxes = {};   // 每一個狀態、每一種寬度，視窗的位置和大小（換狀態不能跳）
  const WAYS = ['先試一個動作=呼吸 1 分鐘', '請自己電腦上的 AI 排=自己電腦上的 AI'];

  // ---------- 沒登入：只有「先登入」 ----------
  let st = await A.ev(() => __openAdd());
  check('O1 not signed in: "新增課表" has "請 AI 排課表" on top with only "先登入" (no apps, no status, no "AI 會讀的"), then "其他方式" with the other ways; "關閉" at the bottom',
    st.title === '新增課表' && st.head === '請 AI 排課表' && st.chip === null && eq(st.apps, []) && eq(st.btns.filter(b => b !== '風險提醒' && b !== '隱私權政策' && b !== '服務條款'), ['先登入']) && st.reads === null && st.readsS === null
    && st.other === '其他方式' && eq(st.ways, WAYS) && eq(st.foot, ['關閉']), st);
  let fit = await shots('signed-out');
  check('O2 not signed in: the dialog fits at 1728, 1280 and 390 with no sideways scrolling', fitsAll(fit), fit);
  // 按「先登入」：去 Google 之前記下來，登入回來還在同一頁就再打開這個視窗（這裡不真的去 Google：cloudSignIn 換成只記一下）
  const back = await A.ev(async () => { window.__signedAsk = 0; window.cloudSignIn = () => { window.__signedAsk++; }; await __t.click('先登入', __aip()); const w = JSON.parse(sessionStorage.getItem('hgAiOpen') || 'null'); await __closeAll();
    await __signIn('g-an', 'an@example.com', '小安'); await __t.until(() => __t.modal(), 3000); await __t.idle(300); return { asked: window.__signedAsk, h: w && w.h, left: sessionStorage.getItem('hgAiOpen'), st: __state() }; });
  check('O3 "先登入" goes to sign in; back signed in on the same page, "新增課表" opens again by itself, now with the three AI apps to choose from (once: the note is used up)',
    back.asked === 1 && back.h === '#/plans' && back.left === null && back.st && back.st.title === '新增課表' && eq(back.st.apps, ['Claude', 'ChatGPT', 'Gemini']) && back.st.chip === null, back);
  await A.ev(() => __closeAll());

  // ---------- 登入：選 AI，「AI 會讀的」 ----------
  const today = await A.ev(() => ymd());
  await A.ev(async (OLD) => { S.needs.items.who = { t: '78 歲，女性', at: ymd() }; S.needs.items.goal = { t: '走路更穩', at: ymd() }; S.needs.items.gear = { t: '彈力帶、椅子', at: OLD };
    S.selfCheck = { at: ymd(), kind: 'ok' }; }, OLD);
  st = await A.ev(() => __openAdd());
  const md = d => { const x = new Date(d + 'T00:00'); return `${x.getMonth() + 1} 月 ${x.getDate()} 日`; };
  check('P1 signed in, nothing connected: pick an AI — Claude, ChatGPT, Gemini, none chosen, no status yet; beside it "AI 會讀的": the seven things to know (— when empty, the old one marked) and the self-check result',
    eq(st.apps, ['Claude', 'ChatGPT', 'Gemini']) && st.chip === null && eq(st.steps, []) && st.ask === null
    && eq(st.reads, ['運動的人=78 歲，女性', '目標=走路更穩', '一週幾次=—', '每次多久=—', '器材=彈力帶、椅子超過 3 個月', '要避開的=—', '這次想調整的=—', `身體狀況=通過・${md(today)}`]) && eq(st.ways, WAYS), st);
  fit = await shots('pick'); boxes['pick'] = fit;
  check('P2 pick: fits at every width', fitsAll(fit), fit);
  await A.size(390, 844); await steady(A, 390);
  st = await A.ev(() => __state());
  check('P3 on a phone "AI 會讀的" folds into one row (how many, the self-check, how many are old) instead of the table', st.reads === null && st.readsS === 'AI 會讀的3 項・自我檢查通過1 項超過 3 個月', st.readsS);
  await A.size(1728, 1000); await steady(A, 1728);
  const toNeeds = await A.ev(async () => { await __t.click('改', __t.modal().querySelector('.aip-reads')); await __t.until(() => location.hash === '#/settings' && document.querySelector('#needs-card'), 2000); await __t.idle(400);
    const c = document.querySelector('#needs-card').getBoundingClientRect(); return { hash: location.hash, modal: !!__t.modal(), top: Math.round(c.top), vh: innerHeight }; });
  check('P4 "改" closes the dialog and goes to "排課表之前要知道的事" in settings, in view', toNeeds.hash === '#/settings' && !toNeeds.modal && toNeeds.top >= 0 && toNeeds.top < toNeeds.vh / 2, toNeeds);

  // ---------- 選了 Claude：三步 ----------
  await A.ev(() => __openAdd());
  st = await A.ev(async () => { await __t.click('Claude', __aip()); return __state(); });
  const origin = await A.ev(() => location.origin);
  check('C1 choosing Claude: Claude marked, "還沒連上" at the top right, and three steps — copy the address (this site\'s /mcp), add the connector in Claude (where to click, "打開 Claude" in a new tab), sign in and press "允許"',
    eq(st.apps, ['Claude(on)', 'ChatGPT', 'Gemini']) && st.chip === '還沒連上' && eq(st.steps, ['複製網址', '在 Claude 加連接器', '登入，按「允許」']) && st.addr === origin + '/mcp'
    && st.path === 'Customize › Connectors › ＋ › Add custom connector › 貼上 › Add' && st.add && st.add.href === 'https://claude.ai/' && st.add.text === '打開 Claude' && st.add.target === '_blank' && st.add.rel === 'noopener', st);
  const cp = await A.ev(async () => { await __t.click('複製網址', __aip()); return { copied: __copied[__copied.length - 1], toast: __t.lastToast() }; });
  check('C2 "複製網址" copies the address', cp.copied === origin + '/mcp' && cp.toast === '網址已經複製了', cp);
  const others = await A.ev(async () => { const o = {}; for (const n of ['ChatGPT', 'Gemini']) { await __t.click(n, __aip()); const s = __state(); o[n] = [s.steps.join('/'), s.path, s.add && s.add.href, s.add && s.add.text]; } await __t.click('Claude', __aip()); return o; });
  check('C3 the steps follow the app: ChatGPT (its plugins page) and Gemini (its connectors page, and "Connect" after allowing)',
    eq(others.ChatGPT, ['複製網址/在 ChatGPT 加連接器/登入，按「允許」', '＋ › Add custom MCP server › 貼上 › OAuth › Create as a plugin', 'https://chatgpt.com/plugins', '打開 ChatGPT'])
    && eq(others.Gemini, ['複製網址/在 Gemini 加連接器/登入，按「允許」，再按「Connect」', '＋ Custom › 貼上 › Next', 'https://gemini.google.com/customize/connectors', '打開 Gemini']), others);
  fit = await shots('steps'); boxes['steps'] = fit;
  check('C4 steps: fits at every width', fitsAll(fit), fit);

  // ---------- 在 Claude 那邊連上（Node 扮演 Claude）：視窗自己換成那一句話 ----------
  const an = await C.account('g-an', 'an@example.com', '小安');
  const claude = await C.connect(an);   // 登記成「Claude」、回傳位址在 claude.ai
  st = await A.ev(async () => { await __t.until(() => __aip() && __aip().querySelector('.aip-stat.on'), 12000, 100); await __t.idle(200); return { ...__state(), toast: __t.lastToast() }; });
  check('C5 once Claude is connected (seen in the list of connections, checked every few seconds) the block turns into the request: "Claude 已連上", the sentence "幫我排下週的課表" to edit, "複製，打開 Claude", and "換一個 AI"',
    !!claude.access && st.chip === 'Claude 已連上(on)' && st.ask === '幫我排下週的課表' && eq(st.btns, ['複製，打開 Claude', '換一個 AI']) && st.toast === 'Claude 連上了', st);
  fit = await shots('ready'); boxes['ready'] = fit;
  check('C6 ready: fits at every width', fitsAll(fit), fit);

  // ---------- 複製，打開 Claude：等課表送過來 ----------
  const ASK = '幫我排下週的課表，週三和週六';
  const go = await A.ev(async ask => { const ta = __aip().querySelector('textarea'); ta.value = ask; ta.dispatchEvent(new Event('input', { bubbles: true }));
    __watchMain(); window.__syncs = 0; await __t.click('複製，打開 Claude', __aip()); return { opened: __opened[__opened.length - 1], copied: __copied[__copied.length - 1], kept: localStorage.getItem('hg-ai-ask'), st: __state() }; }, ASK);
  check('C7 "複製，打開 Claude" copies the sentence and opens Claude with it filled in (claude.ai/new?q=…, which only fills the box: the person still presses send); the sentence is kept for next time',
    go.opened === 'https://claude.ai/new?q=' + encodeURIComponent(ASK) && go.copied === ASK && go.kept === ASK, go);
  check('C8 the block waits: "等 Claude 送課表過來" with dots and a m:ss clock, the request quoted, and "再打開 Claude", "再複製一次", "不等了"',
    go.st.wait === '等 Claude 送課表過來' && go.st.clock === '0:00' && go.st.quote === ASK && eq(go.st.btns, ['再打開 Claude', '再複製一次', '不等了']) && go.st.chip === 'Claude 已連上(on)', go.st);
  fit = await shots('waiting'); boxes['waiting'] = fit;
  check('C9 waiting: fits at every width', fitsAll(fit), fit);
  const tick = await A.ev(async () => { await __t.until(() => /^0:0[2-9]$|^0:[1-5]\d$/.test(__state().clock), 6000, 100); const s = __state(); await __t.click('再複製一次', __aip()); await __t.click('再打開 Claude', __aip());
    return { clock: s.clock, copied: __copied[__copied.length - 1], opened: __opened[__opened.length - 1], n: __opened.length }; });
  check('C10 the clock runs (m:ss); "再複製一次" and "再打開 Claude" do it again with the same sentence', /^0:\d\d$/.test(tick.clock) && tick.copied === ASK && tick.opened === 'https://claude.ai/new?q=' + encodeURIComponent(ASK), tick);

  // Claude 把課表存進來（排在下週三、週六）
  const add = await C.run(claude.access, 'add_plan', { plan: PLAN, schedule: SCHED });
  st = await A.ev(async () => { await __t.until(() => __state() && __state().title === 'Claude 排好了', 15000, 100); await __t.idle(300); return { ...__state(), mut: window.__mut, syncs: window.__syncs }; });
  const gapsWant = await A.ev(t => { const p = [...S.plans.values()].find(x => x.title === t); return p ? planGaps(p, id => S.exercises.get(id)).map(g => g.label + '=' + g.text) : null; }, TITLE);
  check('A1 when the plan arrives (the page syncs only while waiting) the same dialog becomes "Claude 排好了"', !add.err && st.title === 'Claude 排好了' && st.label === 'Claude 排好了' && st.syncs >= 1, { add: add.text.slice(0, 120), title: st.title, syncs: st.syncs });
  check('A2 what is still missing comes first: "可以再補 N 項" (the same list as the plan editor) with "請 Claude 補上"',
    !!gapsWant && gapsWant.length >= 1 && st.miss && st.miss.h === `可以再補 ${gapsWant.length} 項` && st.miss.btn === '請 Claude 補上' && eq(st.miss.rows, gapsWant), { miss: st.miss, gapsWant });
  check('A3 then the plan: its name, "Claude 排的", the days it is already on ("已排到 …"), and each session (day, name, how many exercises and minutes) in the order they happen, the same as the dates above',
    st.plan && st.plan.title === TITLE && st.plan.badge === 'Claude 排的' && st.plan.dates === `已排到 ${[WED, SAT].sort((a, b) => a - b).map(short).join('、')}` && st.plan.sess.length === 2 && st.plan.sess.every((x, i) => (WED < SAT ? [/^週三\|腿和手\|2 個動作・\d+ 分鐘$/, /^週六\|再一次\|1 個動作・\d+ 分鐘$/] : [/^週六\|再一次\|1 個動作・\d+ 分鐘$/, /^週三\|腿和手\|2 個動作・\d+ 分鐘$/])[i].test(x)), st.plan);
  check('A4 under the plan the same one-line risk warning as every dialog where an AI plan comes in; at the bottom: "改日期", "看課表", and "好了"', st.risk === 'AI 產生的課表可能有風險，開始前請先請教專業人員。風險提醒' && eq(st.foot, ['改日期', '看課表', '', '好了']), { risk: st.risk, foot: st.foot });
  check('A5 nothing behind the dialog moved while waiting or when the plan arrived', st.mut === 0, st.mut);
  fit = await shots('arrived'); boxes['arrived'] = fit;
  check('A6 arrived: fits at every width', fitsAll(fit), fit);
  const still = Object.fromEntries(WIDTHS.map(([w]) => [w, ['pick', 'steps', 'ready', 'waiting', 'arrived'].map(k => boxes[k][w].box.join(','))]));
  check('A6b the dialog does not jump: from picking an AI to "Claude 排好了" its top edge and size stay the same, at 1728, 1280 and 390 (above all between waiting and arrived)',
    WIDTHS.every(([w]) => boxes.waiting[w].box[1] === boxes.arrived[w].box[1] && boxes.waiting[w].box[3] === boxes.arrived[w].box[3] && new Set(still[w]).size === 1), still);
  const dates = await A.ev(async () => { await __t.click('改日期', __t.modal()); const t = __t.modal().querySelector('h2').textContent, n = document.querySelectorAll('#modal-root .modal').length; await __t.click('關閉', __t.modal()); await __t.idle(200); return { t, n, after: __state().title, left: document.querySelectorAll('#modal-root .modal').length }; });
  check('A7 "改日期" opens the usual schedule dialog over it; closing that comes back to "Claude 排好了"', dates.t === `排到日期｜${TITLE}` && dates.n === 2 && dates.after === 'Claude 排好了' && dates.left === 1, dates);

  // 請 Claude 補上 → 又在等；Claude 補好再存一次（同名同週，換掉原本那一份）
  const fix = await A.ev(async () => { await __t.click('請 Claude 補上', __t.modal()); return { opened: __opened[__opened.length - 1], copied: __copied[__copied.length - 1], st: __state() }; });
  const fixQ = (() => { try { return decodeURIComponent(fix.opened.split('?q=')[1]); } catch (e) { return ''; } })();
  check('A8 "請 Claude 補上" sends Claude what is missing (the plan\'s name and each missing thing), copies the same, and goes back to waiting in "新增課表"',
    fix.opened.startsWith('https://claude.ai/new?q=') && fixQ === fix.copied && fixQ.includes(`「${TITLE}」還缺：`) && gapsWant.every(g => fixQ.includes(g.split('=')[0])) && fix.st.title === '新增課表' && fix.st.wait === '等 Claude 送課表過來' && fix.st.quote === fixQ, { fixQ, st: fix.st.title });
  const add2 = await C.run(claude.access, 'add_plan', { plan: FIXED, schedule: SCHED });
  st = await A.ev(async () => { await __t.until(() => __state() && __state().title === 'Claude 排好了', 15000, 100); await __t.idle(300); return { ...__state(), ids: [...S.plans.values()].filter(p => p.title === '腿力與平衡（測試）').map(p => p.id) }; });
  check('A9 the fixed plan arrives in place of the first (still one plan): nothing missing now, three exercises on Wednesday', !add2.err && st.title === 'Claude 排好了' && st.miss === null && st.ids.length === 1 && st.plan.sess.some(x => /^週三\|腿和手\|3 個動作/.test(x)), { miss: st.miss, ids: st.ids, sess: st.plan && st.plan.sess });
  const look = await A.ev(async () => { const id = [...S.plans.values()].find(p => p.title === '腿力與平衡（測試）').id; await __t.click('看課表', __t.modal()); await __t.until(() => location.hash === '#/plan/' + id && document.querySelector('#main h1'), 2000); await __t.idle(300);
    return { id, hash: location.hash, modal: !!__t.modal(), h1: document.querySelector('#main h1').textContent, badges: [...document.querySelectorAll('#main .badge')].map(b => b.textContent) }; });
  check('A10 "看課表" closes the dialog and opens the plan, marked "Claude 排的"', look.hash === '#/plan/' + look.id && !look.modal && look.h1 === TITLE && look.badges.includes('Claude 排的'), look);
  const row = await A.ev(async t => { await __t.go('#/plans', 450); const r = [...document.querySelectorAll('#main .plan-row')].find(x => x.textContent.includes(t)); return r ? [...r.querySelectorAll('.badge')].map(b => b.textContent) : null; }, TITLE);
  check('A11 the plans list marks it "Claude 排的" too', !!row && row.includes('Claude 排的'), row);
  const quiet = await A.ev(async () => { await __openAdd(); window.__syncs = 0; await __t.sleep(6500); const n1 = window.__syncs; await __closeAll(); window.__syncs = 0; await __t.sleep(6000); return { ready: n1, closed: window.__syncs }; });
  check('A12 the page only syncs for this while waiting: none while the request is just shown, none after the dialog is closed', quiet.ready === 0 && quiet.closed === 0, quiet);

  // ---------- 換一個 AI：Gemini（網址帶不了那句話：貼上，前面加 @HomeGym家裡健身） ----------
  st = await A.ev(async () => { await __openAdd(); const s0 = __state(); await __t.click('換一個 AI', __aip()); const s1 = __state(); await __t.click('Gemini', __aip()); return { s0, s1, s2: __state() }; });
  check('G1 opening again goes straight to the sentence for the AI used last; "換一個 AI" goes back to the three, Claude ticked as connected; Gemini is not connected yet, so its steps',
    st.s0.chip === 'Claude 已連上(on)' && st.s0.ask === ASK && eq(st.s1.apps, ['Claude(✓)', 'ChatGPT', 'Gemini']) && st.s2.chip === '還沒連上' && eq(st.s2.apps, ['Claude(✓)', 'ChatGPT', 'Gemini(on)']), st);
  const gem = await C.connect(an, { redirect: 'https://oauth-redirect.googleusercontent.com/r/home-gym', name: 'Google' });
  st = await A.ev(async () => { await __t.until(() => __aip() && __aip().querySelector('.aip-stat.on'), 12000, 100); await __t.idle(200); return __state(); });
  check('G2 Gemini connected (it sends people back to a googleusercontent.com address): "Gemini 已連上", "複製，打開 Gemini"', !!gem.access && st.chip === 'Gemini 已連上(on)' && eq(st.btns, ['複製，打開 Gemini', '換一個 AI']), st);
  const gGo = await A.ev(async () => { await __t.click('複製，打開 Gemini', __aip()); return { opened: __opened[__opened.length - 1], copied: __copied[__copied.length - 1], st: __state() }; });
  check('G3 Gemini cannot take the sentence in its address: it opens Gemini and copies the sentence with "@HomeGym家裡健身" in front (to call up the connector), to paste',
    gGo.opened === 'https://gemini.google.com/app' && gGo.copied === '@HomeGym家裡健身 ' + ASK && gGo.st.wait === '等 Gemini 送課表過來' && gGo.st.quote === '@HomeGym家裡健身 ' + ASK, gGo);
  const gPlan = await C.run(gem.access, 'add_plan', { plan: { ...FIXED, title: 'Gemini 排的測試課表' } });
  st = await A.ev(async () => { await __t.until(() => __state() && __state().title === 'Gemini 排好了', 15000, 100); await __t.idle(200); const s = __state(); await __t.click('好了', __t.modal()); await __t.idle(300); return { ...s, closed: !__t.modal() }; });
  check('G4 its plan arrives as "Gemini 排好了", marked "Gemini 排的" and not put on any day yet ("還沒排日期", so the button reads "排到日期"); "好了" closes',
    !gPlan.err && st.title === 'Gemini 排好了' && st.plan.badge === 'Gemini 排的' && st.plan.dates === '還沒排日期' && eq(st.foot, ['排到日期', '看課表', '', '好了']) && st.closed, st);

  // ---------- 設定：連接的 AI ----------
  let set = await A.ev(async () => { await __t.go('#/stats'); await __t.go('#/settings', 450); cloud.linksAt = 0; await __t.go('#/stats'); await __t.go('#/settings', 450); await __t.sec('ai'); await __t.until(() => !cloudLinksBusy, 3000); await __t.idle(300); return __settingsRows(); });
  check('S1 settings has "連接的 AI" first in the group 「連接」: Claude and Gemini with the day they connected and when last used, and "移除"; ChatGPT with "連接"; then the command-line tool with "看做法"; no sentences',
    !!set && set.after === null && set.group === '連接' && set.next === '手錶與其他 App' && set.rows.length === 4 && /^Claude\d+ 月 \d+ 日連接・今天 \d\d:\d\d 用過移除$/.test(set.rows[0]) && set.rows[1] === 'ChatGPT連接'
    && /^Gemini\d+ 月 \d+ 日連接・今天 \d\d:\d\d 用過移除$/.test(set.rows[2]) && set.rows[3] === '指令列工具看做法' && set.p === 0, set);
  fit = await shots('settings', () => { const c = [...document.querySelectorAll('#main .card')].find(c => (c.querySelector('h2') || {}).textContent === '連接的 AI'); window.scrollTo(0, Math.max(0, c.getBoundingClientRect().top + scrollY - 120)); });
  const inside = {}; for (const [w, hh] of WIDTHS) { await A.size(w, hh); await steady(A, w); inside[w] = await A.ev(() => __settingsRows().inside); }
  await A.size(1728, 1000); await steady(A, 1728);
  check('S2 settings: fits at every width, every button inside its card', fitsAll(fit) && Object.values(inside).every(Boolean), { fit, inside });
  const cg = await A.ev(async () => { const c = [...document.querySelectorAll('#main .card')].find(c => (c.querySelector('h2') || {}).textContent === '連接的 AI'); __t.find('連接', c).click(); await __t.until(() => __t.modal()); await __t.idle(200);
    const m = __t.modal(); return { title: m.querySelector('h2').textContent, chip: m.querySelector('.aip-stat').textContent, steps: [...m.querySelectorAll('.aip-steps li > b')].map(b => b.textContent), foot: [...m.querySelectorAll('.modal-foot > *')].map(b => b.textContent) }; });
  check('S3 "連接" opens "連接 ChatGPT": "還沒連上" and the same three steps', cg.title === '連接 ChatGPT' && cg.chip === '還沒連上' && eq(cg.steps, ['複製網址', '在 ChatGPT 加連接器', '登入，按「允許」']) && eq(cg.foot, ['關閉']), cg);
  const gpt = await C.connect(an, { redirect: 'https://chatgpt.com/connector_platform_oauth_redirect', name: 'ChatGPT' });
  const cg2 = await A.ev(async () => { await __t.until(() => __t.modal() && __t.modal().querySelector('.aip-stat.on'), 12000, 100); await __t.idle(200); const m = __t.modal(); const o = { chip: m.querySelector('.aip-stat').textContent, foot: [...m.querySelectorAll('.modal-foot > *')].map(b => b.textContent) };
    await __t.click('好了', m); await __t.until(() => !__t.modal()); await __t.idle(400); return { ...o, rows: __settingsRows().rows }; });
  check('S4 once ChatGPT is connected the dialog says so and offers "好了"; back in settings its row shows the connection, in the same place',
    !!gpt.access && cg2.chip === 'ChatGPT 已連上' && eq(cg2.foot, ['好了']) && cg2.rows.length === 4 && /^ChatGPT\d+ 月 \d+ 日連接/.test(cg2.rows[1]) && /移除$/.test(cg2.rows[1]), cg2);
  const rm = await A.ev(async () => { const before = __settingsRows().tops; const c = [...document.querySelectorAll('#main .card')].find(c => (c.querySelector('h2') || {}).textContent === '連接的 AI');
    c.querySelectorAll('.set-line')[2].querySelector('button').click(); await __t.until(() => __t.modal()); const t = __t.modal().querySelector('h2').textContent; await __t.click('移除', __t.modal()); await __t.until(() => __t.lastToast() === '已移除', 4000); await __t.idle(400);
    const after = __settingsRows(); return { t, rows: after.rows, same: JSON.stringify(after.tops.slice(0, 3)) === JSON.stringify(before.slice(0, 3)) }; });
  check('S5 removing Gemini asks first; its row turns back into "連接" where it was (the rows above it do not move)', rm.t === '移除「Gemini」？' && rm.rows[2] === 'Gemini連接' && rm.rows.length === 4 && rm.same, rm);
  const how = await A.ev(async () => { const c = [...document.querySelectorAll('#main .card')].find(c => (c.querySelector('h2') || {}).textContent === '連接的 AI'); __t.find('看做法', c).click(); await __t.until(() => location.hash === '#/about', 2000); await __t.idle(500); return { hash: location.hash, tab: aboutTab, way: aboutWay }; });
  check('S6 the command-line tool\'s "看做法" goes to the connect part of "說明", on the command-line tab', how.hash === '#/about' && how.tab === 'connect' && how.way === 3, how);

  // ---------- 訓練計劃：課表做完了 ----------
  const done = await A.ev(async ({ PAST }) => {
    const p = [...S.plans.values()].find(x => x.title === '腿力與平衡（測試）');
    for (const d of [...S.schedule.keys()]) S.schedule.delete(d);
    S.schedule.set(PAST, { planId: p.id, sessionId: p.sessions[0].id }); await saveSchedule();
    homeSel.date = null; await __t.go('#/', 450); await __t.idle(300);
    const hd = document.querySelector('#main .home-head');
    return { h1: hd.querySelector('h1').textContent, meta: hd.querySelector('.home-meta').textContent, btns: [...hd.querySelectorAll('button')].map(b => b.textContent),
      boxes: [...hd.querySelectorAll('.aip-start button')].map(b => { const r = b.getBoundingClientRect(); return { top: Math.round(r.top), h: Math.round(r.height) }; }) };
  }, { PAST });
  check('H1 nothing on the calendar from today on, a plan done before: the home page says "課表做完了" (which plan, up to which day), with "直接開始" (today, D54), "排課表" (not an AI-only one) and "選一份課表" as buttons',
    done.h1 === '課表做完了' && done.meta === `${TITLE}・排到 ${md(PAST)}` && eq(done.btns, ['直接開始', '排課表', '選一份課表']), done);
  check('H1b the buttons sit side by side, the same height',
    done.boxes.length === 3 && done.boxes.every(b => b.top === done.boxes[0].top && b.h === done.boxes[0].h), done.boxes);
  fit = await shots('finished');
  check('H2 plan finished: fits at every width', fitsAll(fit), fit);
  const next = await A.ev(async () => { await __t.click('排課表'); await __t.until(() => __t.modal()); await __t.idle(300); const s = __state(); await __closeAll(); await __t.click('選一份課表'); await __t.idle(300); return { s, hash: location.hash }; });
  check('H3 "排課表" opens "新增課表" where the person picks how: "請 AI 排課表" (ready for the AI used last) and "其他方式" with the four other ways; "選一份課表" picks a plan for today',
    next.s.title === '新增課表' && /已連上\(on\)$/.test(next.s.chip) && next.s.other === '其他方式' && eq(next.s.ways, WAYS) && next.hash === '#/plans/for/' + today, next);

  check('Z1 no errors on the page', A.errs.length === 0, A.errs);
  await A.close(); await be.close();
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

// 給 AI 的提示詞：「排課表的原則」那一段（一次、五條）、自己電腦上的 AI 的第 7 條、貼回來照樣匯得進去、登入之後也有；說明頁沒有多出卡片。
// 提示詞開頭那一大段（PROMPT_HEAD）要跟指令列工具的 cli/lib/plan-format.mjs 裡那一份一個字都不差。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔），帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的，複製出去的字只記在網頁裡（不碰真的剪貼簿）。
//   node test/web/cf_prompt.js      CF_PORT=後端的埠（預設 9730）  DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）  OUT_DIR=提示詞存哪裡
const path = require('path'), fs = require('fs'), { pathToFileURL } = require('url');
const { open, sleep } = require('./lib/cdp.js'); const { backend, HELP: HELP0, ROOT } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_prompt');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const PORT = +(process.env.CF_PORT || 9730);
const RULE_H = '## 排課表的原則';
const HELP = () => {
  const r = e => { const b = e.getBoundingClientRect(); return [Math.round(b.left), Math.round(b.top + scrollY), Math.round(b.width), Math.round(b.height)]; };
  window.__page = () => { const a = document.querySelector('#main .about'); return { know: !!document.querySelector('.ab-know'), over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    blocks: a ? [...a.children].map(c => [c.className, ...r(c)]) : null, docH: document.documentElement.scrollHeight }; };
  if (!navigator.clipboard) Object.defineProperty(navigator, 'clipboard', { value: {}, configurable: true });
  window.__clip = []; navigator.clipboard.writeText = async t => { window.__clip.push(String(t)); };   // 複製出去的字記下來（不碰真的剪貼簿）
  try { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); } catch (e) {}
};
(async () => {
  const PF = await import(pathToFileURL(path.join(ROOT, 'cli', 'lib', 'plan-format.mjs')).href);
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const help = async p => { await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };
  const A = await open(be.url + '/#/about', 'promptA', { plans: 0 });   // 首頁（還沒登入）是介紹頁；說明頁在 #/about
  await help(A);

  // ---------- 說明頁：沒有多出「要知道的事」那種卡片，三種寬度都不會橫向溢出 ----------
  for (const [w, h] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, h); await A.ev(() => __t.frames());
    const now = await A.ev(() => __page());
    check(`P1 ${w}: the intro page is there, with no extra card, and nothing sticks out sideways`, !!now.blocks && now.blocks.length > 0 && now.know === false && now.over === 0, { blocks: now.blocks && now.blocks.length, know: now.know, over: now.over });
  }
  await A.size(1728, 1000); await A.ev(() => __t.frames());

  // ---------- 提示詞 ----------
  let r = await A.ev(async () => { document.querySelector('#ab-t-plans').click(); await __t.click('複製提示詞', document.querySelector('#ab-f-plans')); await __t.until(() => window.__clip.length && __t.lastToast(), 1000, 15); return { clip: window.__clip.slice(), built: buildPrompt(), toast: __t.lastToast(), modals: document.querySelectorAll('#modal-root .modal:not(.sign-dlg)').length, head: PROMPT_HEAD }; });
  const P = r.clip[0] || '', i = P.indexOf(RULE_H), j = P.indexOf('## JSON 範例'), block = i >= 0 && j > i ? P.slice(i, j) : '';
  fs.writeFileSync(path.join(OUT, 'prompt.txt'), P + '\n'); fs.writeFileSync(path.join(OUT, 'prompt_block.txt'), block);
  check('S12 "copy the prompt" hands over exactly what the prompt dialog builds, with the usual toast and no dialog', r.clip.length === 1 && P === r.built && r.toast === '整份提示詞已經複製了，可以貼給 AI' && r.modals === 0, { n: r.clip.length, same: P === r.built, toast: r.toast });
  check('S13 the prompt has the block "排課表的原則" exactly once, right after the opening paragraph and before the JSON example', P.split(RULE_H).length === 2 && i > 0 && j > i && /以下規格（schema：workout-plan\/v1）。\n\n$/.test(P.slice(0, i)), { i, j, n: P.split(RULE_H).length - 1 });
  check('S14 the text given to the AI (PROMPT_HEAD, block included) is character for character the copy in cli/lib/plan-format.mjs, and the copied prompt starts with it, followed by the exercise list',
    block.length > 0 && r.head === PF.PROMPT_HEAD && P.startsWith(r.head + '\n\n## 動作庫') && r.head.includes(block), { blockLen: block.length, sameAsCli: r.head === PF.PROMPT_HEAD, lenPage: r.head.length, lenCli: PF.PROMPT_HEAD.length });
  const bullets = block.split('\n').filter(l => l.startsWith('- '));
  check('S15 the block is five short rules: screen first (doctor line goes first in notes, keep it conservative), say sets/reps-or-seconds/rest/effort for every exercise, progression and when to stop in notes, strength and balance for 65+, and use only the fields the format already has',
    bullets.length === 5 && /notes 的第一句就寫「開始之前，請先給醫師或物理治療師看過這份課表」/.test(bullets[0]) && /排得保守/.test(bullets[0]) && /心臟病或高血壓/.test(bullets[0]) && /醫師說過要有人看著才能運動/.test(bullets[0]) && !bullets[0].includes('我的需求')
    && /幾組、每組幾下或幾秒、組間休息多久/.test(bullets[1]) && /weightKg/.test(bullets[1]) && /sessions 和 day/.test(bullets[1]) && /怎麼往上加/.test(bullets[2]) && /什麼時候要停下來/.test(bullets[2])
    && /65 歲以上/.test(bullets[3]) && /肌力和平衡都要排/.test(bullets[3]) && /每週 2 到 3 天/.test(bullets[3]) && /不要另外加欄位/.test(bullets[4]), bullets.map(b => b.slice(0, 40)));
  check('S16 the prompt keeps its first line (JSON only, one reminder sentence after the code block) and still ends the format part with 「文字內容使用繁體中文。」; no backtick-semicolon inside the block (the command-line copy is cut at that mark)',
    /^請幫我產生一份「一週運動課表」。[^\n]*程式碼區塊後面只加一句話[^\n]*除此之外不要有其他文字。/.test(r.head) && /文字內容使用繁體中文。$/.test(r.head) && !block.includes('`') && !block.includes('${'), r.head.slice(0, 80));
  r = await A.ev(() => ({ sys: AI_SYSTEM, nums: (AI_SYSTEM.match(/^\d+\. /gm) || []).map(x => parseInt(x, 10)), last: AI_SYSTEM.split('\n').pop(), msgs: aiMessages({ request: '', ref: null, withLogs: false, exList: [] }).map(m => m.role).join('|') }));
  check('S17 the local-AI rules are numbered 1 to 7, once each and in order, and the last one, rule 7, is the screening line (doctor sentence first in notes); the messages are still system + user',
    JSON.stringify(r.nums) === '[1,2,3,4,5,6,7]' && /^7\. 「運動的人和條件」如果提到心臟病或高血壓/.test(r.last) && /notes 的第一句寫「開始之前，請先給醫師或物理治療師看過這份課表」/.test(r.last) && r.msgs === 'system|user', { nums: r.nums, last: r.last.slice(0, 60), msgs: r.msgs });

  // ---------- 貼回來照樣匯得進去（notes 第一句是請醫師看過的那一句） ----------
  // 「已經複製了」的提示框要 3.6 秒才自己消失；這裡不是在測它，直接拿掉（以前是等滿 3.6 秒）
  await A.ev(() => { document.querySelectorAll('#toast-root .toast').forEach(t => t.remove()); });
  r = await A.ev(async () => { document.querySelector('#ab-t-plans').click(); await __t.click('貼上課表', document.querySelector('#ab-f-plans')); const m = __t.modal(), ta = m.querySelector('textarea'), plan = samplePlan(); plan.title = '照原則排的課表';
    plan.notes = '開始之前，請先給醫師或物理治療師看過這份課表。下一週每個動作多做 1 到 2 下；胸悶、胸痛、頭暈、喘不過氣或關節劇痛就停下來。';
    ta.value = '```json\n' + JSON.stringify(plan, null, 2) + '\n```\n\n提醒：這份課表是 AI 產生的，可能有錯、也可能不適合你，開始之前請先請教醫師、物理治療師或合格的教練。';
    m.querySelector('textarea').dispatchEvent(new Event('input', { bubbles: true })); await __t.until(() => m.querySelector('.msg-ok, .msg-err'), 2000); const ok = (m.querySelector('.msg-ok') || {}).textContent || '', err = (m.querySelector('.msg-err') || {}).textContent || ''; const n0 = S.plans.size;
    await __t.click('匯入', m); await __t.until(() => [...S.plans.values()].some(x => x.title === '照原則排的課表') && /^#\/plan\//.test(location.hash) && !__t.modal() && document.querySelector('#main').textContent.includes('請先給醫師或物理治療師看過這份課表'), 3000, 15); await __t.idle(200); const p = [...S.plans.values()].find(x => x.title === '照原則排的課表');
    return { left: document.querySelectorAll('#modal-root .modal').length, ok, err, added: S.plans.size - n0, notes: p && p.notes, hash: location.hash, shown: document.querySelector('#main').textContent.includes('請先給醫師或物理治療師看過這份課表') }; });
  check('S18 a reply written to these rules (the doctor sentence first in notes) passes the check and is imported; the plan page shows the note', /讀到了/.test(r.ok) && !r.err && r.added === 1 && /^開始之前，請先給醫師或物理治療師看過這份課表。/.test(r.notes || '') && /^#\/plan\//.test(r.hash) && r.left === 0 && r.shown, r);

  // ---------- 登入之後 ----------
  const B = await open(be.url + '/', 'promptB', { plans: 0 });
  await help(B);
  await B.ev(async () => { await __signIn('g-mei', 'mei@example.com', '小美'); });
  r = await B.ev(() => { const t = buildPrompt(); return { state: cloud.state, n: t.split('## 排課表的原則').length - 1, needs: t.includes('## 我的需求') }; });
  check('S20 signed in, the prompt carries the block once too', r.state === 'in' && r.n === 1 && r.needs, r);

  const errs = [...A.errs, ...B.errs];
  check('Z no script errors', errs.length === 0, errs);
  await A.close(); await B.close(); await be.close();
  console.log(`\n${pass}/${pass + fail} checks passed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); process.exit(2); });

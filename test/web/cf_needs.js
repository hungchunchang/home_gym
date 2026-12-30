// 設定頁「排課表之前要知道的事」（D34）：七項在欄位裡改、離開就存、日期換成今天；超過 3 個月的標出來；身體狀況那一行是自我檢查的結果；
// 全部刪除不問、幾秒的「復原」；跟著帳號同步（只有七項，沒有身體狀況），連接器寫的也讀得到；「給 AI 的提示詞」表格是同一份（自己打的身體狀況只留在這台裝置）；
// 以前存在設定裡的搬過來；隱私權政策和服務條款的聯絡方式（D36）、備註家人和教練看得到（D37）。
// 接本機的後端（server/dev.mjs；資料庫是這一次新開的暫存檔），帳號和資料都是假的；只連 127.0.0.1；瀏覽器是靜音的。
//   node test/web/cf_needs.js      CF_PORT=後端的埠（預設 9790）  SHOTS=截圖放哪裡（有給才截）
const path = require('path'), fs = require('fs');
const { open } = require('./lib/cdp.js'); const { backend, HELP: HELP0 } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_needs');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const PORT = +(process.env.CF_PORT || 9790);
const HELP = () => {
  try { window.speechSynthesis && (window.speechSynthesis.speak = () => {}); } catch (e) {}
  if (!navigator.clipboard) Object.defineProperty(navigator, 'clipboard', { value: {}, configurable: true });
  navigator.clipboard.writeText = async () => {};
  const LBL = { who: '運動的人', goal: '目標', freq: '一週幾次', mins: '每次多久', gear: '器材', avoid: '要避開的', change: '這次想調整的' };
  window.__signOut = async () => { await cloud.fb.signOut(cloud.auth); await __settle(); };
  window.__card = () => document.querySelector('#needs-card');
  window.__in = k => __card().querySelector(`input[aria-label="${LBL[k]}"]`);
  // 在欄位裡打字、離開欄位（離開時才存）
  window.__type = async (k, text) => { const el = __in(k); el.focus(); el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true })); el.blur(); await __t.frames(); };
  window.__rows = () => [...__card().querySelectorAll('.set-line')].map(r => {
    const lab = r.querySelector('.label'), hint = r.querySelector('.muted.small'), inp = r.querySelector('input'), b = r.getBoundingClientRect();
    return { label: lab && lab.textContent, hint: hint ? hint.textContent.replace(/ /g, '·') : null, value: inp ? inp.value : null, old: !!r.querySelector('.badge.warn'), h: Math.round(b.height), top: Math.round(b.top + scrollY) };
  });
  window.__checkRow = () => { const r = [...__card().querySelectorAll('.set-line')][1]; return { text: r.querySelector('.nd-check').textContent, kind: r.querySelector('.nd-check').className, btn: r.querySelector('button').textContent }; };
  window.__wipeBtn = () => [...__card().querySelectorAll('button')].find(b => b.textContent === '全部刪除');
  window.__undoBtn = () => document.querySelector('#toast-root .toast-act');
  window.__today = () => { const d = new Date(); return `${d.getMonth() + 1} 月 ${d.getDate()} 日`; };
  window.__md = at => { const d = parseYmd(at); return `${d.getMonth() + 1} 月 ${d.getDate()} 日`; };
};
const OLD = (() => { const d = new Date(); d.setMonth(d.getMonth() - 4); return d.toISOString().slice(0, 10); })();
const RECENT = (() => { const d = new Date(); d.setDate(d.getDate() - 10); return d.toISOString().slice(0, 10); })();
const HEALTH = '右膝退化、有高血壓（測試用）';

(async () => {
  const be = await backend(PORT, { site: DEPLOY_DIR });
  const help = async p => { await p.ev(HELP0); await p.ev(HELP); await p.ev(() => __settle()); };
  const A = await open(be.url + '/#/settings', 'needsA', { plans: 0 });
  const A2 = await open(be.url + '/#/settings', 'needsA2', { plans: 0 });
  for (const p of [A, A2]) await help(p);
  const today = await A.ev(() => ymd());

  // ---------- 沒登入：一樣有這一區，只存在這台裝置 ----------
  const out0 = await A.ev(async () => {
    await __t.go('#/settings'); await __t.quiet();
    const card = __card(), rows = __rows();
    return { h2: card && card.querySelector('h2').textContent, second: [...document.querySelectorAll('#main .card h2')][1].textContent, labels: rows.map(r => r.label), hints: rows.map(r => r.hint), wipe: __wipeBtn().disabled, check: __checkRow(),
      after: card && card.previousElementSibling && card.previousElementSibling.querySelector('h2').textContent, next: card && card.nextElementSibling && card.nextElementSibling.querySelector('h2').textContent };
  });
  check('S1 the settings page has 「排課表之前要知道的事」 after 動作評分 (the account card is now the second card), before the backup, with the eight rows in order; nothing saved yet: no dates (the date line is kept, blank), 「全部刪除」 cannot be pressed',
    out0.h2 === '排課表之前要知道的事' && eq(out0.labels, ['運動的人', '身體狀況', '目標', '一週幾次', '每次多久', '器材', '要避開的', '這次想調整的'])
    && out0.hints.filter((x, i) => i !== 1).every(x => x === '·') && out0.wipe === true && out0.after === '動作評分' && out0.second === '帳號' && out0.next === '資料與備份', out0);
  check('S2 the body-condition row is the self-check result, not a text box: 「還沒做過」 and 「做自我檢查」', out0.hints[1] === '運動前自我檢查' && out0.check.text === '還沒做過' && out0.check.btn === '做自我檢查', out0.check);
  const local0 = await A.ev(async () => {
    const before = __rows()[0];
    await __type('who', '  78 歲，女性  ');
    const r = __rows();
    return { before, row: r[0], next: r[1].top - before.top, item: S.needs.items.who, kv: await DB.get('kv', 'needs'), wipe: __wipeBtn().disabled, dirty: [...cloud.dirty.keys()] };
  });
  check('S3 typing and leaving the field saves it with today\'s date (spaces trimmed), the date shows under the label, the row keeps its height (nothing below moves) and 「全部刪除」 can be pressed',
    eq(local0.item, { t: '78 歲，女性', at: today }) && eq(local0.kv, { v: 1, items: { who: { t: '78 歲，女性', at: today } } }) && local0.row.value === '78 歲，女性'
    && local0.row.hint === await A.ev(() => __today()) && local0.row.h === local0.before.h && local0.wipe === false, local0);

  // ---------- 登入：搬到帳號的那一份（每個帳號一份），同步上去的只有七項 ----------
  await A.ev(() => __signIn('nd1', 'nd@example.com', '小安'));
  const uid = await A.ev(() => cloudMe());
  const in1 = await A.ev(async () => {
    await __t.go('#/settings'); await __t.quiet();
    const carried = __rows().map(r => r.value);   // 這台裝置第一個登入的帳號接手沒登入時的資料（跟課表、紀錄一樣）
    await __type('who', '78 歲，女性'); await __type('goal', '腿有力一點，不容易跌倒'); await __type('gear', '椅子、1 公斤啞鈴');
    await __settle();
    return { carried, items: S.needs.items };
  });
  let cloud1 = await be.admin(`users/${uid}/own/needs`);
  const d1 = cloud1.length ? JSON.parse(cloud1[0].data.d) : null;
  check('S4 the first account to sign in on this device takes over what was typed signed out (like plans and logs), and it syncs to the account: only the seven items, each with its date',
    in1.carried[0] === '78 歲，女性' && in1.carried.slice(2).every(v => v === '') && eq(d1, { v: 1, items: { who: { t: '78 歲，女性', at: today }, goal: { t: '腿有力一點，不容易跌倒', at: today }, gear: { t: '椅子、1 公斤啞鈴', at: today } } })
    && Object.keys(cloud1[0].data).sort().join() === '_s,_u,d,id', { in1, d1 });

  // 第二台裝置：同一個帳號登入，看得到一樣的內容和日期
  await A2.ev(() => __signIn('nd1', 'nd@example.com', '小安'));
  const dev2 = await A2.ev(async () => { await __t.go('#/settings'); await __t.quiet(); return __rows().map(r => [r.label, r.value, r.hint]); });
  check('S5 on a second device with the same account, the settings page shows the same items and dates', eq(dev2.filter(r => r[1]).map(r => r[0]), ['運動的人', '目標', '器材'])
    && dev2.find(r => r[0] === '目標')[1] === '腿有力一點，不容易跌倒' && dev2.find(r => r[0] === '目標')[2] === await A2.ev(() => __today()), dev2);

  // ---------- 連接器（AI 應用程式）存的：網頁讀得到；超過 3 個月的標出來，改了就換成今天 ----------
  const ai = await be.as('nd1', 'nd@example.com', '小安');
  const wrote = await ai.commit([{ set: `users/${uid}/own/needs`, data: { id: 'needs', _s: { $serverTime: true }, _u: Date.now(), d: JSON.stringify({ v: 1, items: {
    who: { t: '78 歲，女性', at: OLD }, goal: { t: '腿有力一點，不容易跌倒', at: today }, freq: { t: '一週三次：週一、週三、週六', at: RECENT }, mins: { t: '30 分鐘', at: today }, gear: { t: '椅子、1 公斤啞鈴', at: today } } }) } }]);
  const pulled = await A.ev(async () => {
    await cloudSync(); await __settle(); await __t.go('#/settings'); await __t.quiet();
    return __rows().map(r => ({ l: r.label, v: r.value, hint: r.hint, old: r.old }));
  });
  const md = x => A.ev(at => __md(at), x);
  check('S6 what an AI app saved through the connector shows on the page after the next sync, each with its own date; one older than 3 months is tagged 「超過 3 個月」',
    wrote.status === 200 && pulled[0].v === '78 歲，女性' && pulled[0].old === true && pulled[0].hint === (await md(OLD)) + ' 超過 3 個月'
    && pulled[3].v === '一週三次：週一、週三、週六' && pulled[3].hint === await md(RECENT) && pulled[3].old === false && pulled[4].v === '30 分鐘', { status: wrote.status, pulled });
  const fresh = await A.ev(async () => { await __type('who', '79 歲，女性'); const r = __rows()[0]; return { hint: r.hint, old: r.old, item: S.needs.items.who }; });
  check('S7 changing that item saves it with today\'s date and the tag goes away', eq(fresh.item, { t: '79 歲，女性', at: today }) && fresh.hint === await A.ev(() => __today()) && !fresh.old, fresh);
  const same = await A.ev(async () => { const at0 = S.needs.items.freq.at; await __type('freq', '一週三次：週一、週三、週六'); return { at0, at: S.needs.items.freq.at }; });
  check('S8 leaving a field without changing it keeps its date', same.at === same.at0 && same.at === RECENT, same);
  const cleared = await A.ev(async () => { await __type('mins', '   '); await __settle(); return { has: 'mins' in S.needs.items, v: __in('mins').value, hint: __rows()[4].hint }; });
  cloud1 = await be.admin(`users/${uid}/own/needs`);
  check('S9 emptying a field removes that item, here and in the account', !cleared.has && cleared.v === '' && cleared.hint === '·' && !('mins' in JSON.parse(cloud1[0].data.d).items), { cleared, cloud: cloud1[0].data.d });

  // ---------- 全部刪除：不問，馬上刪；幾秒的「復原」拿得回來 ----------
  const before = await A.ev(() => JSON.parse(JSON.stringify(S.needs)));
  const wiped = await A.ev(async () => {
    const top = __rows().map(r => r.top);
    __wipeBtn().click(); await __t.frames();
    return { modals: modalStack.length, values: __rows().map(r => r.value), wipe: __wipeBtn().disabled, items: S.needs.items, undo: !!__undoBtn(), toast: document.querySelector('#toast-root .toast-undo').textContent, top: __rows().map(r => r.top), top0: top };
  });
  await A.ev(() => __settle());
  let cloud2 = await be.admin(`users/${uid}/own/needs`);
  check('S10 「全部刪除」 deletes everything at once with no dialog: the fields are empty, nothing moves, and the account copy is empty too', wiped.modals === 0 && wiped.values.every(v => v === '' || v === null) && eq(wiped.items, {})
    && wiped.wipe === true && eq(wiped.top, wiped.top0) && eq(JSON.parse(cloud2[0].data.d), { v: 1, items: {} }), { wiped, cloud: cloud2[0] && cloud2[0].data.d });
  check('S11 a toast offers 「復原」 for a few seconds', wiped.undo && /已經全部刪除/.test(wiped.toast) && /復原/.test(wiped.toast), wiped.toast);
  const undone = await A.ev(async () => { __undoBtn().click(); await __t.frames(); await __settle(); return { items: S.needs.items, values: __rows().map(r => r.value), hints: __rows().map(r => r.hint) }; });
  cloud2 = await be.admin(`users/${uid}/own/needs`);
  check('S12 「復原」 brings every item back with its original date, here and in the account', eq(undone.items, before.items) && eq(JSON.parse(cloud2[0].data.d), before) && undone.values[0] === '79 歲，女性', { undone, cloud: cloud2[0].data.d });
  const late = await A.ev(async () => {
    __wipeBtn().click(); await __t.frames();
    const gone = await __t.until(() => !__undoBtn(), 9000, 100);
    return { gone, items: S.needs.items };
  });
  check('S13 after a few seconds the 「復原」 is gone (the delete stays)', late.gone === true && eq(late.items, {}), late);
  await A.ev(async () => { await __type('who', '79 歲，女性'); await __type('goal', '腿有力一點，不容易跌倒'); await __settle(); });

  // ---------- 身體狀況那一行：自我檢查的結果 ----------
  const sc = await A.ev(async () => {
    const out = [];
    for (const yes of [false, true]) {
      [...__card().querySelectorAll('.set-line')][1].querySelector('button').click(); await __t.frames();
      const m = __t.modal(); [...m.querySelectorAll('.pq-row')].forEach((r, i) => r.querySelectorAll('button')[yes && i === 0 ? 0 : 1].click());
      await __t.click('好了', m); await __t.frames();
      out.push(__checkRow());
    }
    return out;
  });
  check('S14 doing the self-check from that row shows its result and date there, with 「再做一次」 (passed: 「可以開始，從輕的開始」; not passed: 「先問過醫師，再開始」)',
    sc[0].text === `${await A.ev(() => __today())}：可以開始，從輕的開始` && /ok/.test(sc[0].kind) && sc[0].btn === '再做一次' && sc[1].text === `${await A.ev(() => __today())}：先問過醫師，再開始` && /see/.test(sc[1].kind), sc);

  // ---------- 「給 AI 的提示詞」：同一份；自己打的身體狀況只留在這台裝置 ----------
  const pr = await A.ev(async (HEALTH) => {
    openPromptDialog(); await __t.frames();
    const m = __t.modal(), who = m.querySelector('#need-who'), health = m.querySelector('#need-health'), mins = m.querySelector('#need-mins'), ta = m.querySelector('textarea.code');
    const shown = { who: who.value, goal: m.querySelector('#need-goal').value };
    health.value = HEALTH; health.dispatchEvent(new Event('input', { bubbles: true }));
    mins.value = '35 分鐘'; mins.dispatchEvent(new Event('input', { bubbles: true }));
    const live = ta.value;   // 還沒離開欄位：提示詞已經跟著變
    health.dispatchEvent(new Event('change', { bubbles: true })); mins.dispatchEvent(new Event('change', { bubbles: true }));
    m.querySelector('.modal-x').click(); await __settle();
    return { shown, live: /右膝退化/.test(live) && /35 分鐘/.test(live), mins: S.needs.items.mins, health: S.settings.needs, onPage: (await __t.go('#/about'), await __t.go('#/settings'), await __t.quiet(), __in('mins').value) };
  }, HEALTH);
  const ownDocs = (await be.admin(`users/${uid}/own`)).map(x => x.data.d).join('\n');
  check('S15 the 「給 AI 的提示詞」 form shows the same items; what is typed there shows in the prompt right away and, on leaving the field, is saved into the same copy (and shows on the settings page)',
    pr.shown.who === '79 歲，女性' && pr.shown.goal === '腿有力一點，不容易跌倒' && pr.live && eq(pr.mins, { t: '35 分鐘', at: today }) && pr.onPage === '35 分鐘', pr);
  check('S16 the body condition typed in that form stays on this device only: it is in this device\'s settings, and in none of the account\'s own documents',
    pr.health && pr.health.health === HEALTH && Object.keys(pr.health).join() === 'health' && !ownDocs.includes('右膝') && /35 分鐘/.test(ownDocs), { health: pr.health, ownDocs });

  // ---------- 以前存在設定裡的：搬過來 ----------
  const mv = await A2.ev(async (HEALTH) => {
    await __signOut(); await __t.go('#/settings'); await __t.quiet();
    S.settings.needs = { who: '70 歲，男性', health: HEALTH, goal: '走路穩一點', freq: '', avoid: '不要跳' }; await rawPut('kv', S.settings, 'settings'); await rawDel('kv', 'needs');
    await loadAll(); await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet();
    return { items: S.needs.items, settings: S.settings.needs, kvSet: (await DB.get('kv', 'settings')).needs, up: await DB.get('kv', 'needsUp'), page: __rows().filter(r => r.value).map(r => r.label) };
  }, HEALTH);
  check('S17 items kept the old way (in this device\'s settings) move into the new copy dated the day they moved; the settings keep only the typed body condition',
    eq(mv.items, { who: { t: '70 歲，男性', at: today }, goal: { t: '走路穩一點', at: today }, avoid: { t: '不要跳', at: today } }) && eq(mv.settings, { health: HEALTH }) && eq(mv.kvSet, { health: HEALTH })
    && mv.up === true && eq(mv.page, ['運動的人', '目標', '要避開的']), mv);

  // ---------- 備份：帶著這一份，還原回來的補上這台裝置還沒有的 ----------
  const bk = await A.ev(async () => {
    const data = JSON.parse(JSON.stringify(backupData()));
    const had = data.needs;
    S.needs = { v: 1, items: {} }; await rawPut('kv', S.needs, 'needs');
    await applyBackup({ ...data, videos: [] });
    return { had: !!had && !!had.items.who, items: S.needs.items };
  });
  check('S18 backups carry these items, and restoring one fills them back in', bk.had && bk.items.who && bk.items.who.t === '79 歲，女性', bk);

  // ---------- 隱私權政策、服務條款 ----------
  const doc = async p => (await (await fetch(be.url + p)).text()).replace(/\s+/g, ' ');
  const priv = await doc('/privacy.html'), terms = await doc('/terms.html');
  const ISSUE = 'https://github.com/hungchunchang/home_gym/issues/new';
  check('S19 privacy policy and terms: 「九、聯絡」 points to GitHub Issues, says issues are public and not to write personal data, and no longer sends people to the support email',
    priv.includes(`<h2>九、聯絡</h2> <p>對這份政策或你的資料有任何問題，請在 GitHub 上<a href="${ISSUE}">開一則 issue</a>。issue 是公開的，請不要寫個人或健康方面的資料。`)
    && terms.includes(`請在 GitHub 上<a href="${ISSUE}">開一則 issue</a>。issue 是公開的，請不要寫個人或健康方面的資料。`) && !priv.includes('支援電子郵件') && !terms.includes('支援電子郵件'));
  check('S20 privacy policy: notes on training records sync to the cloud and the linked family and coach can see them; what to know before planning can be changed or deleted in 設定; the typed body condition stays on the device',
    priv.includes('它們跟著訓練紀錄存到雲端，你連結的家人和教練看得到') && priv.includes('課表、訓練紀錄（包括備註和文字筆記）') && priv.includes('以及你寫的備註和文字筆記') && priv.includes('你可以隨時在「設定」裡改掉或全部刪除')
    && priv.includes('「給 AI 的提示詞」表格裡自己打的身體狀況。</strong>只存在你自己的瀏覽器'));

  // ---------- 三種寬度：不會橫向捲動；分段按鈕不會一個字一行 ----------
  const SHOTS = process.env.SHOTS;
  await A.ev(async () => { await __type('who', '78 歲，女性'); await __type('freq', '一週三次：週一、週三、週六'); await __type('avoid', '不要跳、不要趴在地上'); await __type('change', '坐站多做一組'); await __settle(); });
  for (const [w, hgt] of [[1728, 1000], [1280, 800], [390, 844]]) {
    await A.size(w, hgt);
    const lay = await A.ev(async () => {
      await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet();
      const segs = [...document.querySelectorAll('#main .seg')].map(s => { const b = [...s.querySelectorAll('button')], r = s.getBoundingClientRect(); return { h: Math.max(...b.map(x => Math.round(x.getBoundingClientRect().height))), cut: b.filter(x => x.getBoundingClientRect().right > r.right + 1).map(x => x.textContent) }; });
      const ins = [...__card().querySelectorAll('input')].map(i => Math.round(i.getBoundingClientRect().right));
      return { over: __t.overflow(), segMax: Math.max(...segs.map(x => x.h)), cut: segs.flatMap(x => x.cut), inRight: Math.max(...ins), vw: document.documentElement.clientWidth, top: Math.round(__card().getBoundingClientRect().top + scrollY) };
    });
    check(`S21 ${w}: nothing sticks out sideways, the fields fit, and on the settings page no segmented button breaks one character per line or is cut off (whole buttons move to a second row)`, lay.over === 0 && lay.inRight <= lay.vw && lay.segMax < 70 && lay.cut.length === 0, lay);
    if (SHOTS) {
      fs.mkdirSync(SHOTS, { recursive: true });
      await A.ev(top => { scrollTo(0, Math.max(0, top - 80)); }, lay.top); await A.ev(() => __t.frames());
      await A.shot(path.join(SHOTS, `needs-${w}.png`));
      if (w === 390) { await A.ev(() => scrollTo(0, 0)); await A.ev(() => __t.frames()); await A.shot(path.join(SHOTS, `settings-top-${w}.png`)); }
    }
  }
  if (SHOTS) {
    await A.size(1728, 1000);
    await A.ev(async () => { await __t.go('#/about'); await __t.go('#/settings'); await __t.quiet(); __wipeBtn().click(); await __t.frames(); const t = __card().getBoundingClientRect().top + scrollY; scrollTo(0, Math.max(0, t - 80)); await __t.frames(); });
    await A.shot(path.join(SHOTS, 'needs-wiped-1728.png'));
    await A.ev(async () => { __undoBtn().click(); await __settle(); });
  }

  const errs = [...A.errs, ...A2.errs];
  check('S22 no script errors on either device', errs.length === 0, errs.slice(0, 3));
  await A.close(); await A2.close(); await be.close();
  console.log(`${pass}/${pass + fail}`);
  fs.writeFileSync(path.join(OUT, 'result.txt'), `${pass}/${pass + fail}\n`);
  process.exit(fail ? 1 : 0);
})().catch(async e => { console.error('CRASH', e); process.exit(2); });

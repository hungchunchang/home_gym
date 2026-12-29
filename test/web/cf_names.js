// 動作的其他名稱、「和別的動作是同一個」（M7 網頁那一半，照 mockup 做）。
// 動作頁的「⋯」多兩項：「其他名稱」（拿掉、加上、點常見的叫法加上；跟別的動作的名稱一樣的不能加）和「和別的動作是同一個」
// （同義詞表同一列的排最前面、標「可能是」；選了先確認）。算成同一個以後：主動作標題下面「也叫」列出其他名稱和算進來的動作，
// 動作清單只列主動作（搜被算進去的名字也找得到它），做過幾次、紀錄、個人最佳都合在一起算；被算進去的那個動作頁上一條
// 「算在「某某」底下｜分開算」，按了就恢復各算各的。網頁裡那一份 exercise-names.mjs 跟專案的檔案一樣。
// 三種寬度、英文、日文不會擠出去。沒有跳出瀏覽器的對話框，網頁沒有錯誤。
// 只開本機的網頁（沒有登入、沒有後端）；動作和紀錄都是編的。瀏覽器是靜音的無頭 Chrome，語音朗讀整個擋掉。
//   node test/web/cf_names.js      DEPLOY_DIR=放網頁的資料夾（沒給就自己準備一份；這個測試不會改它）
const fs = require('fs'), path = require('path');
const { open } = require('./lib/cdp.js'); const { front } = require('./lib/env.js');
const { prepare } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare();
const ROOT = path.join(__dirname, '..', '..');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const NO_VOICE = `try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: { speak() {}, cancel() {}, pause() {}, resume() {}, getVoices: () => [], addEventListener() {}, removeEventListener() {} } }); } catch (e) {}`;
const NO_DIALOG = `window.__dlg = []; for (const k of ['alert', 'confirm', 'prompt']) window[k] = (...a) => { window.__dlg.push(k + ':' + String(a[0])); return k === 'confirm' ? true : null; };`;
const PRE = `(() => { ${NO_VOICE} ${NO_DIALOG} })();`;
const EX = 'chair-sit-to-stand';

/* 椅上坐站做過 2 次；另一個自己加的「椅子深蹲」做過 3 次（其中一次 12 下，是兩個裡最多的）。椅子深蹲標了「分開算」，這裡試的是本人自己標同一個 */
const SEED = async EX => {
  const twin = { id: 'custom-twin', name: '椅子深蹲', bodyParts: ['大腿前側'], equipment: '', description: '', cues: [], primaryVideoId: null, createdAt: new Date().toISOString(), apart: true };   // 兩個在同義詞表同一列，本來會自己算在一起：先標分開算
  const ex = { ...twin, id: EX, name: '椅上坐站', bodyParts: ['大腿前側', '臀部'] };
  for (const e of [ex, twin]) { S.exercises.set(e.id, e); await persist('exercises', e); }
  const mk = async (n, id, name, reps) => {
    const d = new Date(); d.setDate(d.getDate() - n); const date = ymd(d);
    const l = { id: 'log_n' + n, date, startedAt: date + 'T08:00:00.000Z', endedAt: date + 'T08:30:00.000Z', status: 'done', planId: null, items: [{ exerciseId: id, name, bodyParts: [], sets: [{ reps }, { reps: reps - 2 }] }] };
    S.logs.set(l.id, l); await persist('logs', l);
  };
  await mk(1, EX, ex.name, 10); await mk(3, twin.id, twin.name, 12); await mk(5, EX, ex.name, 8); await mk(8, twin.id, twin.name, 9); await mk(10, twin.id, twin.name, 6);
};
const PAGE = () => {
  const q = s => [...document.querySelectorAll(s)], txt = e => e ? e.textContent.trim() : null;
  return { h1: txt(document.querySelector('#main .exh-t h1')), aka: q('#main .exh-aka .chip').map(txt), akaLinks: q('#main .exh-aka a.chip').map(a => a.getAttribute('href')),
    under: txt(document.querySelector('#main .exh-under a')), split: txt(document.querySelector('#main .exh-under .btn')), rec: txt(document.querySelector('#ext-rec small')) };
};
const MENU = async P => P.ev(async () => { document.querySelector('#main .exh .mm-btn').click(); await __t.idle(100); const r = [...document.querySelectorAll('#main .exh .mm-it')].map(b => b.textContent.trim()); document.querySelector('#main .exh .mm-btn').click(); return r; });
const ITEM = async (P, t) => P.ev(async t => { document.querySelector('#main .exh .mm-btn').click(); await __t.idle(100); [...document.querySelectorAll('#main .exh .mm-it')].find(b => b.textContent.trim() === t).click(); await __t.idle(300); }, t);
const MODAL = () => { const m = [...document.querySelectorAll('.modal')].pop(), q = s => m ? [...m.querySelectorAll(s)] : [], txt = e => e ? e.textContent.trim() : null;
  return m ? { title: txt(m.querySelector('.modal-head h2')), chips: q('.al-chips:not(.al-sug) .chip').map(c => c.firstChild.textContent), sug: q('.al-sug .chip').map(txt), sugShown: !!m.querySelector('.al-sug') && !m.querySelector('.al-sug').closest('.field').hidden,
    picks: q('.pick-it').map(b => [txt(b.querySelector('b')), txt(b.querySelector(':scope > span'))]), foot: q('.modal-foot .btn').map(txt), over: m.scrollWidth > m.clientWidth + 1 || q('.modal-body *').some(e => e.getBoundingClientRect().right > m.getBoundingClientRect().right + 1) } : null; };
const LIB = async (P, q) => P.ev(async q => { libFilter.q = q; libFilter.tab = 'all'; location.hash = '#/library'; route(true); await __t.idle(300);
  return [...document.querySelectorAll('#main .ex-card')].map(a => [a.querySelector('h3').textContent.trim(), a.querySelector('.muted').textContent.trim(), a.getAttribute('href')]).filter(r => /^#\/exercise\//.test(r[2])); }, q);

(async () => {
  // ---------- N0 抄進網頁的那一段跟專案的檔案一樣 ----------
  const html = fs.readFileSync(path.join(DEPLOY_DIR, 'index.html'), 'utf8'), mod = fs.readFileSync(path.join(ROOT, 'cli', 'lib', 'exercise-names.mjs'), 'utf8');
  const want = mod.replace(/^export /gm, '').replace(/\n+$/, '');
  check('N0 the copy of exercise-names.mjs inside the page is the module text itself (minus "export"; the module imports nothing)', !/^import /m.test(mod) && html.includes('const EXN = (() => {\n' + want + '\nreturn {'));

  const srv = await front(DEPLOY_DIR, null);
  const P = await open(srv.url + '/', 'names', { pre: PRE, plans: 0 });
  await P.ev(SEED, EX);
  const lib0 = await LIB(P, '');
  await P.ev(async EX => { location.hash = '#/exercise/' + EX; await __t.idle(400); }, EX);
  const menu = await MENU(P), p0 = await P.ev(PAGE);
  check('N1 the exercise page menu has "其他名稱" and "和別的動作是同一個" between editing and uploading; nothing is merged yet (no "也叫", both exercises listed with their own counts)',
    same(menu, ['改名稱和說明', '其他名稱', '和別的動作是同一個', '上傳影片檔', '刪除這個動作']) && same(p0.aka, []) && p0.rec === '2 次'
    && lib0.some(r => r[0] === '椅上坐站' && /^做過 2 次/.test(r[1])) && lib0.some(r => r[0] === '椅子深蹲' && /^做過 3 次/.test(r[1])), { menu, p0, lib0 });

  // ---------- 其他名稱 ----------
  await ITEM(P, '其他名稱');
  const a0 = await P.ev(MODAL);
  check('N2 "其他名稱" opens with no names yet, the add box, and the common names of its row of the table in Chinese (not its own name, and not "椅子深蹲", which is another exercise)',
    a0.title === '其他名稱｜椅上坐站' && same(a0.chips, []) && a0.sugShown && a0.sug[0] === '+ 坐到站' && !a0.sug.includes('+ 椅上坐站') && !a0.sug.includes('+ 椅子深蹲') && same(a0.foot, ['取消', '儲存']), a0);
  const a1 = await P.ev(async () => {
    const m = [...document.querySelectorAll('.modal')].pop(), inp = m.querySelector('.al-add .input'), type = async v => { inp.value = v; inp.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true })); await __t.idle(80); };
    [...m.querySelectorAll('.al-sug .chip')].find(b => b.textContent === '+ 坐到站').click(); await __t.idle(80);
    await type('起立坐下'); await type('椅子深蹲'); const err = [...document.querySelectorAll('.toast')].map(t => t.textContent.trim()).pop() || null, left = inp.value;
    inp.value = ''; await type('起立 坐下');   // 跟已經有的一樣（空白不算）：不會多一個
    return { err, left, chips: [...m.querySelectorAll('.al-chips:not(.al-sug) .chip')].map(c => c.firstChild.textContent), sug: [...m.querySelectorAll('.al-sug .chip')].map(b => b.textContent) };
  });
  check('N3 tapping a common name or typing one and pressing Enter adds it (and takes it off the suggestions); a name that belongs to another exercise is refused with a message and left in the box; the same name again is not added twice',
    same(a1.chips, ['坐到站', '起立坐下']) && !a1.sug.includes('+ 坐到站') && !a1.sug.includes('+ 起立坐下') && a1.err === '「椅子深蹲」已經是「椅子深蹲」的名稱' && a1.left === '椅子深蹲', a1);
  const a2 = await P.ev(async EX => {
    const m = [...document.querySelectorAll('.modal')].pop();
    m.querySelector('.al-chips:not(.al-sug) .chip .chip-x').click(); await __t.idle(80);   // 拿掉「坐到站」
    m.querySelector('.al-add .input').value = '坐站';   // 打了沒按「加上」就按儲存：也加上
    [...m.querySelectorAll('.modal-foot .btn')].pop().click(); await __t.idle(300);
    return { saved: S.exercises.get(EX).aliases, db: (await DB.get('exercises', EX)).aliases, open: !!document.querySelector('.modal') };
  }, EX);
  const p1 = await P.ev(PAGE);
  check('N4 ✕ takes a name off; Save keeps the list (a name left typed in the box is added too) on the exercise and in the database; the page then shows them under the title after "也叫"',
    same(a2.saved, ['起立坐下', '坐站']) && same(a2.db, ['起立坐下', '坐站']) && !a2.open && same(p1.aka, ['起立坐下', '坐站']), [a2, p1]);

  // ---------- 和別的動作是同一個 ----------
  await ITEM(P, '和別的動作是同一個');
  const s0 = await P.ev(MODAL);
  check('N5 "和別的動作是同一個" lists my other exercises (not this one), the one in the same row of the table first and marked "可能是", with how often each was done',
    s0.title === '算成同一個｜椅上坐站' && same(s0.picks[0], ['椅子深蹲', '可能是做過 3 次']) && !s0.picks.some(p => p[0] === '椅上坐站') && s0.picks.filter(p => /^可能是/.test(p[1])).length === 1 && same(s0.foot, ['取消']), s0);
  const s1 = await P.ev(async () => {
    const m = [...document.querySelectorAll('.modal')].pop(), s = m.querySelector('input[type=search]');
    s.value = '深蹲'; s.dispatchEvent(new Event('input')); await __t.idle(80);
    const found = [...m.querySelectorAll('.pick-it b')].map(b => b.textContent);
    m.querySelector('.pick-it').click(); await __t.idle(200);
    const c = [...document.querySelectorAll('.modal')].pop(), ask = { title: c.querySelector('h2').textContent, msg: c.querySelector('.modal-msg').textContent, btns: [...c.querySelectorAll('.modal-foot .btn')].map(b => b.textContent) };
    [...c.querySelectorAll('.modal-foot .btn')].pop().click(); await __t.idle(400);
    return { found, ask, twin: S.exercises.get('custom-twin').sameAs, db: (await DB.get('exercises', 'custom-twin')).sameAs, open: document.querySelectorAll('.modal').length };
  });
  check('N6 searching narrows the list; picking one asks first ("「椅子深蹲」算在「椅上坐站」底下？", 取消／算成同一個), then marks it as the same as this exercise (on the exercise and in the database) and closes both windows',
    same(s1.found, ['椅子深蹲']) && s1.ask.title === '「椅子深蹲」算在「椅上坐站」底下？' && s1.ask.msg === '紀錄和最佳會合在一起算。原本的紀錄不會改，之後也可以分開。' && same(s1.ask.btns, ['取消', '算成同一個'])
    && s1.twin === EX && s1.db === EX && s1.open === 0, s1);
  const p2 = await P.ev(PAGE);
  const merged = await P.ev(EX => ({ totals: exerciseTotals().map(r => [r.id, r.n]), best: BESTS.bestsOf({ logs: canonLogs([...DS.logs.values()]), activities: [], exercises: DS.exercises }).strength.map(b => [b.exerciseId, b.text]),
    last: (lastRecord(EX) || {}).log && lastRecord(EX).log.id }), EX);
  check('N7 after merging, "也叫" lists the other names and then the merged exercise (a link to its page); the records tab counts both (5), and so do the record totals and the personal best (12 reps, done under the other name)',
    same(p2.aka, ['起立坐下', '坐站', '椅子深蹲']) && same(p2.akaLinks, ['#/exercise/custom-twin']) && p2.rec === '5 次'
    && same(merged.totals, [[EX, 5]]) && same(merged.best, [[EX, '12 下']]) && merged.last === 'log_n1', [p2, merged]);
  const lib1 = await LIB(P, ''), lib2 = await LIB(P, '椅子深蹲'), lib3 = await LIB(P, '起立坐下');
  check('N8 the exercise list shows only the main one, done 5 times; searching the merged name or another name finds it, with the name that was typed after its own',
    lib1.some(r => r[0] === '椅上坐站' && /^做過 5 次/.test(r[1])) && !lib1.some(r => r[0] === '椅子深蹲') && same(lib2.map(r => r[0]), ['椅上坐站（椅子深蹲）']) && same(lib3.map(r => r[0]), ['椅上坐站（起立坐下）']), [lib1, lib2, lib3]);
  await P.ev(async () => { location.hash = '#/exercise/custom-twin'; await __t.idle(400); });
  const p3 = await P.ev(PAGE), menu3 = await MENU(P);
  await P.ev(async () => { document.querySelector('#main .exh-under .btn').click(); await __t.idle(400); });
  const p4 = await P.ev(PAGE), after = await P.ev(EX => ({ twin: S.exercises.get('custom-twin').sameAs || null, main: S.exercises.get(EX).aliases }), EX), lib4 = await LIB(P, '');
  check('N9 the merged exercise\'s page says "算在「椅上坐站」底下" (a link) with "分開算", its own records only (3), and its menu has no "和別的動作是同一個"; "分開算" undoes it (the other names stay) and both are listed again',
    p3.h1 === '椅子深蹲' && p3.under === '算在「椅上坐站」底下' && p3.split === '分開算' && p3.rec === '3 次' && !menu3.includes('和別的動作是同一個') && menu3.includes('其他名稱')
    && p4.under === null && after.twin === null && same(after.main, ['起立坐下', '坐站']) && lib4.some(r => r[0] === '椅子深蹲' && /^做過 3 次/.test(r[1])) && lib4.some(r => r[0] === '椅上坐站' && /^做過 2 次/.test(r[1])), [p3, menu3, p4, after]);

  // ---------- 同義詞表同一列的，自己算在一起（深蹲、背蹲舉）；貼上 AI 回覆匯入時照同義詞表對名稱 ----------
  await P.ev(async () => {
    for (const [id, name, n] of [['auto-sq', '深蹲', 1], ['auto-bs', '背蹲舉', 2]]) {
      const e = { id, name, bodyParts: ['大腿前側'], equipment: '', description: '', cues: [], primaryVideoId: null, createdAt: new Date().toISOString() };
      S.exercises.set(id, e); await persist('exercises', e);
      const d = new Date(); d.setDate(d.getDate() - n); const date = ymd(d);
      const l = { id: 'log_' + id, date, startedAt: date + 'T08:00:00.000Z', endedAt: date + 'T08:30:00.000Z', status: 'done', planId: null, items: [{ exerciseId: id, name, bodyParts: [], sets: [{ reps: 5, weightKg: 60 }] }] };
      S.logs.set(l.id, l); await persist('logs', l);
    }
  });
  const libA = await LIB(P, '蹲');
  await P.ev(async () => { location.hash = '#/exercise/auto-bs'; route(true); await __t.idle(400); });
  const pA = await P.ev(PAGE);
  const imp = await P.ev(() => {
    const mk = name => ({ schema: APP.schema, title: 't', weekOf: '2026-12-14', exercises: [{ id: 'x-new', name, bodyParts: ['腿'], description: '' }], sessions: [{ title: 'a', items: [{ exerciseId: 'x-new', sets: 1, reps: 1 }] }] });
    return ['深蹲 max', 'Back Squat', '背蹲舉', '前蹲舉'].map(n => { const v = validatePlan(matchImportDefs(mk(n))); return v.errors.length ? v.errors : v.plan.sessions[0].items[0].exerciseId; });
  });
  check('N12 深蹲 and 背蹲舉 are one row of the table: with nothing marked, 背蹲舉 counts under 深蹲 by itself (the banner with 分開算, one entry in the list with both workouts)',
    pA.under === '算在「深蹲」底下' && pA.split === '分開算' && libA.filter(r => /蹲舉?$/.test(r[0]) && ['深蹲', '背蹲舉'].includes(r[0])).length === 1 && libA.some(r => r[0] === '深蹲' && /^做過 2 次/.test(r[1])), { pA, libA });
  check('N13 a pasted plan from an AI: 「深蹲 max」 and 「Back Squat」 go to 深蹲 instead of a new exercise, 「背蹲舉」 to the exercise of that name (counted under 深蹲 anyway); 「前蹲舉」 (another row) is new', same(imp, ['auto-sq', 'auto-sq', 'auto-bs', 'x-new']), imp);
  await P.ev(async () => { document.querySelector('#main .exh-under .btn').click(); await __t.idle(400); });
  const pB = await P.ev(PAGE), apart = await P.ev(() => S.exercises.get('auto-bs').apart === true);
  check('N14 分開算 on it marks it apart: no banner any more, and it stays apart', pB.under === null && apart, { pB, apart });

  // ---------- 寬度、語言 ----------
  await P.ev(async EX => { S.exercises.get('custom-twin').sameAs = EX; await persist('exercises', S.exercises.get('custom-twin')); }, EX);
  const bad = [];
  for (const lang of ['zh', 'en', 'ja']) {
    if (lang !== 'zh') { await P.ev(l => localStorage.setItem('homegym-lang', l), lang); await P.reload(); }
    for (const w of [1728, 1280, 390]) {
      await P.size(w, w < 500 ? 844 : 900);
      for (const [id, item] of [[EX, 0], [EX, 1], ['custom-twin', null]]) {
        await P.ev(async id => { document.querySelectorAll('.modal-x').forEach(b => b.click()); location.hash = '#/exercise/' + id; route(true); await __t.idle(300); }, id);
        const pageOver = await P.ev(() => { const m = document.querySelector('#main'); return [...m.querySelectorAll('.exh *, .exh-under *')].some(e => e.getBoundingClientRect().right > m.getBoundingClientRect().right + 1) || document.documentElement.scrollWidth > innerWidth; });
        if (pageOver) bad.push([lang, w, id, 'page']);
        if (item == null) continue;
        await P.ev(async n => { document.querySelector('#main .exh .mm-btn').click(); await __t.idle(100); document.querySelectorAll('#main .exh .mm-it')[n + 1].click(); await __t.idle(300); }, item);
        const m = await P.ev(MODAL);
        if (!m || m.over) bad.push([lang, w, item, m]);
      }
    }
  }
  check('N10 at 1728, 1280 and 390 wide, in Chinese, English and Japanese, the page header, the banner and both windows fit', bad.length === 0, bad);
  const dlg = await P.ev(() => window.__dlg);
  check('N11 no browser dialogs and no page errors', dlg.length === 0 && P.errs.length === 0, { dlg, errs: P.errs });
  console.log(`\n${pass} passed, ${fail} failed`);
  await P.close(); srv.close && srv.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

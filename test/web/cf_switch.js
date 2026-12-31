// 紀錄頁換人看：接本機的後端（資料庫是這一次新開的暫存檔），帳號和資料都是假的；雲端的回應故意慢一點（每一趟 LAG 毫秒，影片清單更慢）。
//   K1  選了別人：馬上換過去，下面寫「載入中」，前一個人的紀錄不在了，上面那一排還在
//   K2  紀錄一趟問完，不等影片清單；影片清單到了再補上
//   K3  換回自己、再換回剛讀過的人：馬上看得到，不寫「載入中」
//   K4  兩分鐘前讀過的：先看上次的，後面重讀，有新的就換上去
//   K5  還沒到又換了別人：先前那一位晚到也不會蓋掉現在看的
//   K6  讀不到：寫「讀不到這個人的紀錄」、可以再試一次
//   K7  載入中的樣子：三種寬度、三種語言都不超出畫面；截圖
const path = require('path');
const { open } = require('./lib/cdp.js'); const { backend, front, HELP } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_switch');
const PORT = +(process.env.CF_PORT || 9676), LAG = 150;
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MORE = () => {
  window.__now = () => ({ who: statsState.who, sel: (document.querySelector('.rtop .rwho-s') || {}).value || null, wait: !!document.querySelector('.rbody .rwait'), txt: document.querySelector('.rbody') ? document.querySelector('.rbody').textContent : '', over: __t.overflow(),
    full: (c => !c || c.getBoundingClientRect().width > document.querySelector('.rbody').clientWidth * .9)(document.querySelector('.rbody > .empty')) });
  /* 換人，記下畫面什麼時候開始不一樣、什麼時候看得到 text */
  window.__pickWho = async (uid, text) => {
    const s = document.querySelector('.rtop .rwho-s'), t0 = performance.now(), ms = () => Math.round(performance.now() - t0);
    s.value = uid; s.dispatchEvent(new Event('change', { bubbles: true })); await __t.sleep(20);
    const first = __now(); await __t.until(() => __now().txt.includes(text), 15000); return { first, shown: ms() };
  };
  window.__seed = async (id, name) => {
    const date = ymd(new Date()), at = date + 'T04:00:00.000Z', ex = { id: 'sw-' + id, name, bodyParts: ['臀部'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at, updatedAt: at };
    const set = { startedAt: at, endedAt: at, elapsedSec: 0, reps: 10, durationSec: null, weightKg: 0 };
    const item = { exerciseId: ex.id, name, bodyParts: ex.bodyParts.slice(), planned: { sets: 1, reps: 10, durationSec: null, perSide: false, weightKg: 0, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: [set], note: '', videoIds: [] };
    const log = { id: 'log-' + id, planId: null, sessionId: null, planTitle: '', sessionTitle: '下肢', date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items: [item] };
    S.exercises.set(ex.id, ex); await persist('exercises', ex); S.logs.set(log.id, log); await persist('logs', log); await __sync();
  };
};
(async () => {
  const be = await backend(PORT), net = { lag: 0, list: 0, slow: null, bad: null };
  const slow = async (req, body) => { const read = /\/api\/read/.test(req.url), sv = /\/api\/sv\//.test(req.url);
    if (net.bad && read && body.includes(net.bad)) { await sleep(net.lag); return { status: 503, body: {} }; }
    if (read || sv) await sleep((sv ? net.list : net.lag) + (net.slow && read && body.includes(net.slow) ? 700 : 0)); return null; };
  const srv = [await front(DEPLOY_DIR, be.url, slow), await front(DEPLOY_DIR, be.url), await front(DEPLOY_DIR, be.url)];
  const C = await open(srv[0].url + '/', 'swC', { plans: 0, w: 1280, h: 900 }), A = await open(srv[1].url + '/', 'swA', { plans: 0 }), B = await open(srv[2].url + '/', 'swB', { plans: 0 });
  for (const p of [C, A, B]) { await p.ev(HELP); await p.ev(MORE); await p.ev(() => __settle()); }
  await C.ev(() => __signIn('c1', 'coach@example.com', '王教練')); await A.ev(() => __signIn('s1', 'bao@example.com', '阿寶')); await B.ev(() => __signIn('s2', 'lin@example.com', '小林'));
  await C.ev(() => __seed('c', '教練的深蹲')); await A.ev(() => __seed('a', '阿寶的硬舉')); await B.ev(() => __seed('b', '小林的橋式'));
  const [uA, uB, uC] = [await A.ev(() => cloud.user.uid), await B.ev(() => cloud.user.uid), await C.ev(() => cloud.user.uid)];
  await C.ev(async () => { const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '王教練', open: true, invited: ['bao@example.com', 'lin@example.com'], members: [] }); });
  for (const [p, e] of [[A, 'bao@example.com'], [B, 'lin@example.com']]) await p.ev(async e => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove(e) }); }, e);
  await C.ev(async () => { await cloudPeople(); await __settle(); await __t.go('#/stats'); await __t.until(() => __now().txt.includes('教練的深蹲')); });

  net.lag = LAG; net.list = 1000; srv[0].seen.length = 0;
  let r = await C.ev((u, t) => __pickWho(u, t), uA, '阿寶的硬舉');
  if (process.env.ONLY_TIME) { console.log('shown after', r.shown, 'ms; first', JSON.stringify(r.first)); process.exit(0); }
  check('K1 picking someone: at once the page is theirs and says 載入中, the other person\'s records are gone, the row on top stays', r.first.who === uA && r.first.sel === uA && r.first.wait && r.first.txt === '載入中…', r);
  const reads = srv[0].seen.filter(x => x.url === '/api/read' && x.body.includes(uA)).length;
  check('K2 the records come in one round trip and do not wait for the list of videos', r.shown < 1000 && reads <= 2, [r.shown, reads]);
  r = await C.ev(async u => { const early = cloud.cache.get(u).videos === null; await __t.until(() => !personBusy.has(u)); return { early, later: cloud.cache.get(u).videos instanceof Map, txt: __now().txt.includes('阿寶的硬舉') }; }, uA);
  check('K2b the list of videos arrives later', r.early && r.later && r.txt, r);

  let me = await C.ev((u, t) => __pickWho(u, t), uC, '教練的深蹲'), again = await C.ev((u, t) => __pickWho(u, t), uA, '阿寶的硬舉');
  check('K3 back to myself and to someone just read: there at once, no 載入中', me.first.txt.includes('教練的深蹲') && me.first.who === null && again.first.txt.includes('阿寶的硬舉') && !again.first.wait, [me, again]);

  await A.ev(() => __seed('a2', '阿寶的划船'));
  r = await C.ev(async (u, me) => { await __pickWho(me, '教練的深蹲'); cloud.cache.get(u).at = 0; return __pickWho(u, '阿寶的划船'); }, uA, uC);
  check('K4 read a while ago: last time\'s records first, the new one is put in when it arrives', r.first.txt.includes('阿寶的硬舉') && !r.first.txt.includes('阿寶的划船') && !r.first.wait, r);
  await C.ev(u => __t.until(() => !personBusy.has(u)), uA);

  net.slow = uA;
  r = await C.ev(async (a, b) => { cloud.cache.clear(); const s = document.querySelector('.rtop .rwho-s'); s.value = a; s.dispatchEvent(new Event('change', { bubbles: true })); await __t.sleep(30);
    const p = await __pickWho(b, '小林的橋式'); await __t.until(() => cloud.cache.has(a), 10000); await __t.sleep(100); return { p, end: __now() }; }, uA, uB);
  check('K5 picked someone else before the first arrived: the late one does not take over', r.p.first.wait && r.p.first.who === uB && r.end.who === uB && r.end.txt.includes('小林的橋式') && !r.end.txt.includes('阿寶'), r);
  net.slow = null; await C.ev(() => __t.until(() => !personBusy.size));

  net.bad = uA;
  r = await C.ev(async a => { cloud.cache.delete(a); const p = await __pickWho(a, '讀不到這個人的紀錄'); return { p, btn: !!__t.find('再試一次', document.querySelector('.rbody')) }; }, uA);
  net.bad = null;
  const ok = await C.ev(async () => { __t.find('再試一次', document.querySelector('.rbody')).click(); await __t.sleep(20); const w = __now().wait; await __t.until(() => __now().txt.includes('阿寶的硬舉'), 10000); return w; });
  check('K6 cannot be read: says so, 再試一次 reads it again', r.p.first.wait && r.btn && ok, [r, ok]);
  await C.ev(() => __t.until(() => !personBusy.size));

  for (const lang of ['zh', 'en', 'ja']) for (const [w, h] of [[1728, 1000], [1280, 900], [390, 844]]) {
    if (w === 1728 && lang !== 'zh') { net.lag = 0; await C.ev(l => { localStorage.setItem('homegym-lang', l); S.settings.lang = l; return saveSettings(); }, lang); await C.reload('#/stats'); await C.ev(HELP); await C.ev(MORE); await C.ev(() => __settle()); }
    await C.size(w, h); net.lag = 2500;
    r = await C.ev(async a => { await __t.until(() => !personBusy.size, 15000); cloud.cache.delete(a); openPerson(a); await __t.frames(2); return __now(); }, uA);
    check(`K7 ${lang} ${w}: 載入中 fits`, r.wait && r.full && r.over === 0 && r.txt === { zh: '載入中…', en: 'Loading…', ja: '読み込み中…' }[lang], r);
    await C.shot(path.join(OUT, `wait-${lang}-${w}.png`));
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  for (const p of [C, A, B]) await p.close(); for (const s of srv) await s.close(); await be.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

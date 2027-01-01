// 社群的動態（像 Strava 的貼文）、加油、留言：接本機的後端（server/dev.mjs，暫存的資料庫），帳號和資料都是假的；瀏覽器是靜音的。
//   P0     還沒有家人：看得到自己的貼文和「＋ 邀請家人」
//   P1–P4  家人、同教室的人的貼文：順序、內容、教室的牌子、個人最佳；關掉的筆記和其他運動不出現；看不到外人
//   P5–P8  加油（按、收回、送不出去換回來）、留言（送出、沒送成字還在、刪自己的、主人刪別人的）
//   P9     主人的通知，點了到那一則
//   P10    讀不到某個人：寫出是誰、可以再試，其他人照樣看得到
//   P11    只看一個人、看更早的、點標題到那一天
//   P12    三種寬度、英文日文：不超出畫面；截圖
//   P13    新開教室「學生可以互相看進度」預設打開
const path = require('path');
const { open } = require('./lib/cdp.js'); const { backend, front, HELP, sleep } = require('./lib/env.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('cf_feed');
const PORT = +(process.env.CF_PORT || 9693), T = { $serverTime: true };
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const FEED = () => {
  window.__feed = async () => { if (cloud.state === 'in') await cloudPeople(); feed.at = 0; if (location.hash !== '#/social') location.hash = '#/social'; else refresh(); await __t.until(() => feed.at && !feed.busy, 15000); await __t.quiet(); return __posts(); };
  window.__posts = () => [...document.querySelectorAll('.fd-post')].map(p => ({ who: p.querySelector('.fd-who').textContent, when: p.querySelector('.fd-top .small').textContent, room: (p.querySelector('.badge') || {}).textContent || null, title: p.querySelector('.fd-title').textContent,
    note: (p.querySelector('.fd-note') || {}).textContent || null, stats: [...p.querySelectorAll('.fd-stats > div')].map(d => d.textContent).join('|'), best: (p.querySelector('.fd-best') || {}).textContent || null, night: !!p.querySelector('.night'), out: !!p.querySelector('.fd-out'),
    list: [...p.querySelectorAll('.fd-list li')].map(l => l.textContent), acts: [...p.querySelectorAll('.fd-acts button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')).join('|'), says: [...p.querySelectorAll('.fd-say p')].map(x => x.textContent), x: p.querySelectorAll('.fd-x').length }));
  window.__post = (who, title) => [...document.querySelectorAll('.fd-post')].find(p => p.querySelector('.fd-who').textContent === who && (!title || p.querySelector('.fd-title').textContent.includes(title)));
  window.__say = async (p, text) => { if (!p.querySelector('.fd-write')) p.querySelectorAll('.fd-acts button')[1].click(); const i = p.querySelector('.fd-write input'); i.value = text; i.dispatchEvent(new Event('input', { bubbles: true })); p.querySelector('.fd-write button').click(); await __t.quiet(); };
  /* 一筆做完的訓練：d 天前、幾點開始；items = [[動作代號, 名字, [[公斤, 下]…]]…] */
  window.__log = async (id, d, hh, title, items, o = {}) => { const day = addDays(new Date(), -d), at = new Date(day.getFullYear(), day.getMonth(), day.getDate(), hh, 5), end = new Date(at.getTime() + 34 * 60000);
    for (const [eid, name] of items) if (!S.exercises.has(eid)) { const e = { id: eid, name, bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: at.toISOString() }; S.exercises.set(eid, e); await persist('exercises', e); }
    const l = { id, date: ymd(day), planId: title ? 'p-x' : null, sessionId: null, planTitle: title || '', sessionTitle: title || '直接開始', startedAt: at.toISOString(), endedAt: end.toISOString(), status: 'done', note: '', items: items.map(([exerciseId, name, sets]) => ({ exerciseId, name, sets: sets.map(([weightKg, reps]) => ({ reps, weightKg, durationSec: null, doneAt: at.toISOString() })) })), ...o };
    S.logs.set(id, l); await persist('logs', l); };
};
(async () => {
  const be = await backend(PORT), cut = { on: false, bad: null };
  const hookA = (req, body) => cut.bad && req.url.startsWith('/api/read') && body.includes(`users/${cut.bad}/logs`) ? { status: 500, body: { error: 'x' } } : cut.on && req.url.startsWith('/api/commit') ? { status: 500, body: { error: 'x' } } : null;
  const srv = [await front(DEPLOY_DIR, be.url, hookA), await front(DEPLOY_DIR, be.url), await front(DEPLOY_DIR, be.url), await front(DEPLOY_DIR, be.url)];
  const P = []; for (let i = 0; i < 4; i++) { const p = await open(srv[i].url + '/', 'feed' + i, { plans: 0, w: 1280, h: 900 }); await p.ev(HELP); await p.ev(FEED); await p.ev(() => __settle()); P.push(p); }
  const [A, M, C, N] = P, who = [['a1', 'an@example.com', '小安'], ['m1', 'mom@example.com', '媽媽'], ['c1', 'bao@example.com', '阿寶'], ['n1', 'out@example.com', '外人']];
  for (let i = 0; i < 4; i++) await P[i].ev((...w) => __signIn(...w), ...who[i]);
  const [a, m, c] = await Promise.all([A, M, C].map(p => p.ev(() => cloud.user.uid)));

  await A.ev(async () => { await __log('a-1', 1, 9, '腿日', [['sq', '深蹲', [[40, 8], [40, 8]]]], { note: '膝蓋不痛了' }); await __sync(); });
  let r = await A.ev(async () => { const p = await __feed(); return { p, tabs: [...document.querySelectorAll('.soc-tabs button')].map(b => b.textContent + (b.classList.contains('on') ? '*' : '')), inv: (document.querySelector('.fd .empty a') || {}).hash, people: !!document.querySelector('.fd-people') }; });
  check('P0 alone: the feed opens first (feed, family, classes), with my own post and a way to invite family; no row of people', eq(r.tabs, ['動態*', '家人', '教室']) && r.p.length === 1 && r.p[0].title === '腿日' && r.p[0].note === '膝蓋不痛了' && r.inv === '#/family' && !r.people, r);

  // 媽媽是家人、阿寶是同一個教室（教練是外人之外的另一個人：小安自己開的教室）
  await A.ev(async () => { await famInvite('mom@example.com'); const { doc, setDoc } = cloud.fb; await setDoc(doc(cloud.db, 'rooms', 'r1'), { name: '週六班', coach: cloud.user.uid, coachName: '小安', open: true, invited: ['bao@example.com'], members: [] }); });
  await M.ev(async () => { await cloudPeople(); await famAccept(cloud.famIn[0]); await __settle(); });
  await C.ev(async () => { const { doc, updateDoc, arrayUnion, arrayRemove } = cloud.fb; await updateDoc(doc(cloud.db, 'rooms', 'r1'), { members: arrayUnion(cloud.user.uid), invited: arrayRemove('bao@example.com') }); await cloudPeople(); });
  await M.ev(async () => { await __log('m-0', 6, 10, '', [['row', '划船', [[10, 10]]]]);
    await __log('m-1', 1, 20, '', [['row', '划船', [[12, 10], [12, 10]]], ['br', '橋式', [[0, 12]]], ['cu', '彎舉', [[5, 12]]]], { note: '今天很累' });
    await __log('m-old', 40, 10, '很久以前', [['row', '划船', [[8, 10]]]]);
    const x = { id: 'm-run', date: ymd(addDays(new Date(), -2)), type: 'running', title: '河邊慢跑', durationSec: 1800, distanceM: 4200, startedAt: addDays(new Date(), -2).toISOString(), source: 'manual', note: '' }; S.activities.set(x.id, x); await persist('activities', x); await __sync(); });
  await C.ev(async () => { await __log('c-1', 0, 0, '全身', [1, 2, 3, 4, 5, 6].map(i => ['e' + i, '動作' + i, [[i, 10]]])); await __sync(); });
  await N.ev(async () => { await __log('n-1', 0, 0, '外人的', [['z', '深蹲', [[1, 1]]]]); await __sync(); });
  r = await A.ev(() => __feed());
  check('P1 newest first: the classmate today (with the class badge), my own and mom’s day, her run, her earlier session; nobody else, nothing older than two weeks yet', eq(r.map(x => x.who + x.title), ['阿寶全身', '媽媽划船、橋式 等 3 個動作', '小安腿日', '媽媽河邊慢跑', '媽媽划船']) && r[0].room === '週六班' && r.slice(1).every(x => !x.room), r);
  check('P2 what is in a post: when, note, numbers, best (she had done it before), an evening room, outdoors for a run, the exercises (four, then "more")', /^昨天 /.test(r[1].when) && r[1].note === '今天很累' && r[1].stats === '動作3|組數4|總量300公斤|時間34分鐘' && /^划船 12 公斤 × 10 下・個人最佳$/.test(r[1].best || '') && r[1].night && !r[2].night && r[3].out && /距離4\.2/.test(r[3].stats) && /^划船12 公斤・2 組 × 10\s下$/.test(r[1].list[0]) && r[0].list.length === 5 && r[0].list[4] === '還有 2 個動作' && !r[2].best, r);
  await M.ev(async () => { S.settings.famHide = ['notes', 'activities']; await saveSettings(); await cloudProfile(); await __sync(); });
  r = await A.ev(() => __feed());
  check('P3 mom turned off notes and other activities: neither shows, her sessions still do, and it is not an error', r.length === 4 && !r.some(x => x.note === '今天很累' || x.title === '河邊慢跑') && await A.ev(() => !document.querySelector('.fd-bad')), r);
  await M.ev(async () => { S.settings.famHide = []; await saveSettings(); await cloudProfile(); await __sync(); });
  r = [await M.ev(() => __feed()), await N.ev(() => __feed())];
  check('P4 mom (family of the coach only) does not see the class; the outsider sees only their own', eq([...new Set(r[0].map(x => x.who))].sort(), ['媽媽', '小安'].sort()) && r[1].length === 1 && r[1][0].who === '外人', r);

  await A.ev(() => __feed());
  r = await A.ev(async () => { const f = () => { const b = __post('媽媽', '橋式').querySelector('.fd-acts button'); return [b.textContent, b.getAttribute('aria-pressed'), b.getAttribute('aria-label'), document.activeElement === b]; }; __post('媽媽', '橋式').querySelector('.fd-acts button').focus(); __post('媽媽', '橋式').querySelector('.fd-acts button').click(); const now = f(); await __t.quiet(); return { now, then: f() }; });
  check('P5 cheer: it shows at once, stays, says who cheered, keeps the focus, and is stored under mom', eq(r.now.slice(0, 2), ['加油1', 'true']) && eq(r.then, ['加油1', 'true', '加油（小安）', true]) && (await be.admin(`users/${m}/feed`)).filter(d => d.data.kind === 'cheer' && d.data.from === a && d.data.on === 'logs/m-1').length === 1, r);
  cut.on = true;
  r = await A.ev(async () => { __post('媽媽', '橋式').querySelector('.fd-acts button').click(); await __t.quiet(); await __t.sleep(300); const back = __post('媽媽', '橋式').querySelector('.fd-acts button').textContent, t1 = __t.lastToast(); await __say(__post('媽媽', '橋式'), '好厲害'); await __t.sleep(300); const i = __post('媽媽', '橋式').querySelector('.fd-write input'); return { back, t1, t2: __t.lastToast(), kept: i && i.value, dis: i && i.disabled }; });
  check('P6 the cloud refuses: the cheer goes back to what it was, the comment text stays, and both say so', r.back === '加油1' && r.t1 === '沒有成功，請再試一次' && r.t2 === '留言沒有送出去，請再試一次' && r.kept === '好厲害' && !r.dis, r);
  cut.on = false;
  r = await A.ev(async () => { await __say(__post('媽媽', '橋式'), '好厲害 <b>x</b>'); const one = __posts().find(x => x.who === '媽媽'); await __say(__post('媽媽', '橋式'), '第二則'); const two = __posts().find(x => x.who === '媽媽');
    [...__post('媽媽', '橋式').querySelectorAll('.fd-x')].pop().click(); await __t.frames(); await __t.click('刪除'); await __t.quiet(); return { one, two, after: __posts().find(x => x.who === '媽媽') }; });
  check('P7 comments: sent as plain text, counted, and I can delete mine (after a question)', eq(r.one.says, ['小安 好厲害 <b>x</b>']) && r.one.acts === '加油1*|留言1' && r.two.says.length === 2 && eq(r.after.says, ['小安 好厲害 <b>x</b>']), r);

  r = await M.ev(async () => { await __sync(); await __t.go('#/library'); bellPaint(); const b = [...document.querySelectorAll('.bell-b')].find(x => x.offsetParent); if (!b) return null; b.click(); await __t.frames(); const rows = [...document.querySelectorAll('.news-row')].filter(x => x.offsetParent), t = rows.map(x => x.querySelector('.news-t').textContent); rows[0].click(); await __t.until(() => feed.at && !feed.busy && document.querySelector('.fd-post')); await __t.quiet(); await __t.sleep(200);
    return { t, hash: location.hash, top: Math.round(__post('媽媽', '橋式').getBoundingClientRect().top), x: __posts().find(x => /橋式/.test(x.title)), vh: innerHeight }; });
  check('P9 the owner hears about it in the bell (a cheer, a comment); pressing it goes to that post, where the owner can delete the comment', r && r.t.length === 2 && r.t.some(x => /小安幫你加油/.test(x)) && r.t.some(x => /小安好厲害/.test(x)) && r.hash === '#/social' && r.top >= 0 && r.top < r.vh / 2 && r.x.x === 1 && r.x.acts === '加油1|留言1', r);
  r = await M.ev(async () => { __post('媽媽', '橋式').querySelector('.fd-x').click(); await __t.frames(); await __t.click('刪除'); await __t.quiet(); return __posts().find(x => /橋式/.test(x.title)).says; });
  check('P8 the owner of the post deletes someone else’s comment; it is gone in the cloud', r.length === 0 && !(await be.admin(`users/${m}/feed`)).some(d => d.data.kind === 'say'), r);

  cut.bad = m;
  r = await A.ev(async () => { feed = FEED0(); const p = await __feed(), b = document.querySelector('.fd-bad'); return { p: p.map(x => x.who), bad: b && b.textContent }; });
  cut.bad = null;
  const again = await A.ev(async () => { await __t.click('再試一次'); await __t.until(() => !feed.busy && !document.querySelector('.fd-bad'), 8000); return __posts().map(x => x.who); });
  check('P10 one person cannot be read: it says who and why, the others are still there, and "try again" brings them back', eq(r.p, ['阿寶', '小安']) && /讀不到媽媽的紀錄/.test(r.bad || '') && again.filter(x => x === '媽媽').length === 3, { r, again });
  // 手機上名字很多的時候，「再試一次」不能被擠成一個字一行
  await A.size(390, 844); cut.bad = m;
  r = await A.ev(async () => { const was = cloud.people.map(p => p.name); feed = FEED0(); await __feed(); cloud.people.forEach(p => { if (p.name === '媽媽') p.name = '阿寶、小琪、美玲、志明、媽媽、爸爸、奶奶、王教練'; }); refresh(); await __t.frames(); const b = document.querySelector('.fd-bad'), k = b.querySelector('button'), g = document.createRange(); g.selectNodeContents(k); const o = { lines: g.getClientRects().length, h: Math.round(k.getBoundingClientRect().height), over: __t.overflow(), in: k.getBoundingClientRect().right <= b.getBoundingClientRect().right }; cloud.people.forEach((p, n) => { p.name = was[n]; }); return o; });
  await A.shot(path.join(OUT, 'feed-bad-390.png')); cut.bad = null; await A.size(1280, 900); await A.ev(async () => { feed = FEED0(); await __feed(); });
  check('P10b on a phone, with many names, "try again" stays on one line inside the card', r.lines === 1 && r.h < 60 && r.over === 0 && r.in, r);

  r = await A.ev(async () => { const b = [...document.querySelectorAll('.fd-people button')].find(x => x.textContent.includes('媽媽')); b.click(); await __t.frames(); const only = __posts().map(x => x.who), foc = document.activeElement.dataset.who; await __t.click('看更早的'); await __t.until(() => __posts().some(x => x.title === '很久以前'), 10000); await __t.quiet(); const old = __posts().length, more = !!document.querySelector('.fd-more');
    [...document.querySelectorAll('.fd-people button')].find(x => x.textContent.includes('媽媽')).click(); await __t.frames(); const all = new Set(__posts().map(x => x.who)).size; __post('媽媽', '橋式').querySelector('.fd-title button').click(); await __t.until(() => location.hash === '#/stats' && document.querySelector('#main').textContent.includes('橋式'), 8000); await __t.quiet(); return { only, foc, old, more, all, who: statsState.who, day: statsState.day === ymd(addDays(new Date(), -1)), h: document.querySelector('#main').textContent.includes('橋式') }; });
  check('P11 tap a person: only theirs; "earlier" brings the session from 40 days ago and then goes away; the title opens that day in the records', r.only.length === 3 && r.only.every(x => x === '媽媽') && r.foc === m && r.old === 4 && !r.more && r.all === 3 && r.who === m && r.day && r.h, r);

  await A.ev(async () => { await __feed(); await __say(__post('媽媽', '橋式'), '今天也辛苦了，明天一起練'); });
  for (const lang of ['zh', 'en', 'ja']) { if (lang !== 'zh') { await A.ev(l => { setLang(l); }, lang).catch(() => {}); await sleep(1500); await A.inject(); await A.ev(HELP); await A.ev(FEED); await A.ev(() => __settle()); }
    for (const [w, h] of [[1728, 1000], [1280, 900], [390, 844]]) { await A.size(w, h); const l = await A.ev(async () => { await __t.go('#/library'); await __t.go('#/social'); await __t.quiet(); const m = document.querySelector('#main').getBoundingClientRect(); return { over: __t.overflow(), out: [...document.querySelectorAll('.fd-post, .fd-post *:not(svg *), .soc-tabs button')].filter(e => { const r = e.getBoundingClientRect(); return r.width && !e.closest('.fd-scene') && (r.left < m.left - 1 || r.right > m.right + 1); }).map(e => e.className).slice(0, 5), clip: [...document.querySelectorAll('.soc-tabs button, .fd-acts button, .fd-write button')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent), n: document.querySelectorAll('.fd-post').length }; });
      check(`P12 ${lang} ${w}: nothing sticks out`, l.over === 0 && !l.out.length && !l.clip.length && l.n >= 5, l); await A.shot(path.join(OUT, `feed-${lang}-${w}.png`)); } }
  r = await N.ev(async () => { await __t.go('#/rooms'); await __t.click('＋ 開一個教室'); await __t.frames(); return [...__t.modal().querySelectorAll('input[type=checkbox]')].map(x => x.checked); });
  check('P13 opening a class: "students can see each other" starts ticked', eq(r, [true]), r);
  const errs = P.flatMap(p => (p.errs || []).map(String)).filter(e => !/500|Failed to load|404|連不上|permission/i.test(e)); check('P14 no page errors', errs.length === 0, errs.slice(0, 5));
  console.log(`\n${pass} passed, ${fail} failed`);
  await Promise.all(P.map(p => p.close())); await Promise.all(srv.map(s => s.close())); await be.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });

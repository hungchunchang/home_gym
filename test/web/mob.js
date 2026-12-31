#!/usr/bin/env node
// 身體檢定：五項動作照順序做、每一項可以略過；結果跟同年齡、同性別的一般範圍比；勾了的調整會出現在課表和訓練畫面的「提醒」；設定頁打得開上次的結果。
// 只開本機的網頁。偵測身體的點用假的（__poseStub），相機是 Chrome 假的那一組。MOB_SHOTS=資料夾 會另外存截圖（MOB_RUNS=zh:390,en:1280）。
const path = require('path'), fs = require('fs'), { open } = require('./lib/cdp.js'), { prepare } = require('./lib/site.js'), { SITE_DIR } = prepare(), FILE = path.join(SITE_DIR, '運動筆記.html');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b), SHOTS = process.env.MOB_SHOTS || '', sleep = ms => new Promise(r => setTimeout(r, ms));
const PRE = 'window.__pose = null; window.__poseStub = { detect: () => typeof __pose === "function" ? __pose() : __pose };';
const HELP = () => {
  const $m = s => __t.modal().querySelector(s);
  window.__m = {
    set(i, x) { const el = __t.modal().querySelectorAll('.mb-in .st-in')[i]; el.value = x; el.dispatchEvent(new Event('change')); },
    go() { $m('.modal-foot .btn-primary').click(); }, skip() { $m('.modal-foot .btn-line').click(); },
    now: () => ({ how: ($m('.mb-r p') || {}).textContent, n: ($m('.mb-now i') || {}).textContent, foot: [...__t.modal().querySelectorAll('.modal-foot .btn')].map(b => b.textContent) }),
    rows: () => [...__t.modal().querySelectorAll('.mb-row')].map(r => [r.dataset.t, (r.querySelector('.chip') || {}).textContent, (r.querySelector('.mb-peer') || {}).textContent, [...r.querySelectorAll('.src-s a')].map(a => a.href), (r.querySelector('.mb-adj') || {}).textContent]),
    who(sex, age) { S.settings.person = sex; S.settings.birth = age ? new Date().getFullYear() - age : null; },
    /* 側面站著、手舉到跟身體夾 deg 度；大腿和小腿的角度 knee */
    pose(deg, knee = 180, side = true) {
      const p = Array.from({ length: 33 }, () => ({ x: .5, y: .1, visibility: .9 })), put = (a, x, y) => { p[a] = { x: x - (side ? .005 : .06), y, visibility: .9 }; p[a + 1] = { x: x + (side ? .005 : .06), y, visibility: .8 }; }, r = d => d * Math.PI / 180, ar = 16 / 9;
      const sh = [.45, .35], hip = [.45, .58]; put(11, ...sh); put(23, ...hip);
      put(13, sh[0] + .13 * Math.sin(r(deg)) / ar, sh[1] + .13 * Math.cos(r(deg))); put(15, sh[0] + .25 * Math.sin(r(deg)) / ar, sh[1] + .25 * Math.cos(r(deg)));
      const k = 180 - knee, kn = [hip[0] + .18 * Math.sin(r(k)) / ar, hip[1] + .18 * Math.cos(r(k))]; put(25, ...kn); put(27, kn[0], kn[1] + .18); return p;
    },
  };
};
const fill = async (p, vals) => p.ev(async v => { openMob(); await __t.sleep(60); __m.set(0, v[0]); __m.set(1, v[1]); __m.go(); if (v[2] != null) window.__shoulder = v[2]; __m.go(); __m.set(0, v[3]); __m.go(); __m.set(0, v[4]); __m.go(); __m.set(0, v[5]); __m.set(1, v[6]); __m.go(); await __t.sleep(50); }, vals);
(async () => {
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    for (const r of (process.env.MOB_RUNS || 'zh:390').split(',')) {
      const [L, w] = r.split(':'), W = +w, H = W < 500 ? 844 : W < 1000 ? 1180 : W > 1500 ? 1080 : 900, p = await open(FILE, 'mobs' + L + W, { w: W, h: H, plans: 0, media: true, pre: PRE });
      if (L !== 'zh') { await p.ev(l => setLang(l), L).catch(() => {}); await sleep(1500); await p.inject(); }
      await p.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: +(process.env.DSF || 2), mobile: false }); await p.ev(HELP);
      const shot = async n => { await sleep(300); const o = await p.ev(() => [document.documentElement.scrollWidth - innerWidth, ...[...document.querySelectorAll('.mb *, .modal-foot .btn, .gm-chip, .gm-foot *')].filter(e => !e.closest('svg') && e.getClientRects().length && (e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== 'inline' && !e.matches('input') || e.getBoundingClientRect().right > innerWidth)).map(e => e.className + ':' + e.textContent.slice(0, 16)), (b => b && b.scrollHeight > b.clientHeight + 1 ? '要捲 ' + (b.scrollHeight - b.clientHeight) : '')(document.querySelector('.modal-body'))]); console.log(L, W, n, JSON.stringify(o)); await p.shot(`${SHOTS}/${n}-${L}-${W}.png`); };
      const go = f => p.ev(f);
      await go(async () => { location.hash = '#/'; await __t.sleep(300); S.selfCheck = { at: ymd(), kind: 'ok' }; startTour('first'); tourGo('mob'); }); await shot('0-ask');
      await go(() => { tourEnd(null); openMob(); }); await shot('0b-who');
      await go(() => { __t.modal().querySelector('.modal-x').click(); __m.who('f', 43); openMob(); }); await sleep(100); await go(() => { __m.set(0, 7); __m.set(1, 9); }); await shot('1-ankle');
      await go(() => { __m.go(); }); await shot('2-shoulder');
      await go(() => { __pose = __m.pose(165); let n = 0; const P = window.__poseStub.detect; window.__poseStub.detect = () => { n++; return __m.pose(165 + (n % 3) * 6); }; window.__restore = () => { window.__poseStub.detect = P; }; __t.modal().querySelector('.mb-r .btn').click(); }); await sleep(900); await shot('2b-camera');
      await go(async () => { __restore(); __pose = __m.pose(165); await __t.until(() => !document.querySelector('.gm.ms'), 6000); __m.go(); __m.set(0, -6); }); await shot('3-reach');
      await go(() => { __m.go(); __m.set(0, 13); }); await shot('4-sit-stand');
      await go(() => { __m.go(); __m.set(0, 33); __m.set(1, 45); }); await shot('5-one-leg');
      await go(() => { __m.go(); }); await shot('6-result');
      await go(() => { __t.modal().querySelector('.modal-x').click(); __m.who('f', 72); openMob(); __m.go(); __m.go(); }); await shot('3b-reach-chair');
      await go(async () => { __t.modal().querySelector('.modal-x').click(); __m.who('f', 43); await __t.sec('me'); }); await shot('7-settings');
      if (p.errs.length) console.log(p.errs.slice(0, 3)); await p.close();
    }
    process.exit(0);
  }
  const p = await open(FILE, 'mob', { w: 390, h: 844, media: true, pre: PRE }), { ev } = p; await ev(HELP);
  let r = await ev(async () => { __m.who(null, null); openMob(); await __t.sleep(60); const lab = [...__t.modal().querySelectorAll('.me-f > span')].map(x => x.textContent), miss = () => [...__t.modal().querySelectorAll('.me-f')].map(x => x.classList.contains('miss') ? 'x' : '-').join('');
    const m0 = miss(); __m.go(); const m1 = miss(), at1 = document.activeElement.textContent; __t.modal().querySelector('.me-f .seg button').click(); await __t.sleep(30); const m2 = miss(); __m.go(); const m3 = miss(), at3 = document.activeElement.tagName, still = !!__t.modal().querySelector('.me-form');
    __m.skip(); const a = __m.now(); __t.modal().querySelector('.modal-x').click(); return { lab, m0, m1, at1, m2, m3, at3, still, a, saved: S.settings.mob }; });
  check('B1 沒填過性別、出生年的先問這兩項，按「略過」開始第 1 項；中途關掉不存', same(r.lab, ['人物', '出生年（西元）']) && r.a.n === '1/5' && !r.saved, r);
  check('B1b 少填一格就按「下一步」：不往下走，沒填的那一格框起來、游標停在那裡；填了框就拿掉', r.m0 === '--' && r.m1 === 'xx' && r.at1 === '女生' && r.m2 === '-x' && r.m3 === '-x' && r.at3 === 'INPUT' && r.still, r);
  r = await ev(async () => { __m.who('f', 43); openMob(); await __t.sleep(60); const seen = []; for (let i = 0; i < 5; i++) { seen.push(__m.now()); __m.skip(); } return { seen, open: !!__t.modal(), saved: S.settings.mob }; });
  check('B2 填過就直接從腳踝開始，五項照順序：腳踝、肩膀、大腿後側、坐站、單腳站；全部略過就關掉，不存', r.seen.map(x => x.n).join() === '1/5,2/5,3/5,4/5,5/5' && r.seen[4].foot.join() === '略過這一項,好了' && /牆的最遠/.test(r.seen[0].how) && /雙手抱胸/.test(r.seen[3].how) && !r.open && !r.saved, r);
  await fill(p, [7, 9, null, -6, 13, 33, 45]);
  r = await ev(() => ({ rows: __m.rows(), mob: S.settings.mob, foot: __m.now().foot }));
  check('C1 43 歲女生：左腳踝 7（一般 8.6–13）→ 左腳比較緊、前彎 −6 → 比較緊、坐站 13（15–20）→ 比較少、單腳站 33／45（32 以上）→ 一般；略過的肩膀不列', same(r.rows.map(x => x[0] + x[1]), ['ankle左腳比較緊', 'reach比較緊', 'sit比較少', 'leg一般']), r);
  check('C2 每一項都寫是哪個年齡的一般範圍，附原始文獻的 DOI 連結；單腳站不分性別', r.rows[0][2] === '40–49 歲女性一般範圍' && r.rows[1][2] === '40–44 歲女性一般範圍' && r.rows[3][2] === '40–49 歲一般範圍' && r.rows.every(x => x[3].length && x[3].every(u => u.startsWith('https://doi.org/10.'))), r.rows);
  check('C3 低於範圍的寫怎麼調整和依據（沒有文獻的寫教練經驗），一般的不寫；結果先存、還沒決定調整', /深蹲：腳跟墊高.*Straub/.test(r.rows[0][4]) && /羅馬尼亞硬舉：.*教練經驗/.test(r.rows[1][4]) && /坐到站：椅子墊高/.test(r.rows[2][4]) && !r.rows[3][4] && /;7;9;;-6;13;33;45;$/.test(r.mob) && r.foot.join() === '重測,照這樣調整', r);
  r = await ev(async () => { const ex = n => ({ id: 'x_' + n, name: n }), T = () => ['深蹲', '高腳杯深蹲', '羅馬尼亞硬舉', '坐到站', '肩推', '臥推', '靠牆蹲'].map(n => mobTip(ex(n))); const before = T(); __t.modal().querySelectorAll('.mb-adj input')[2].click(); __m.go(); await __t.sleep(80); return { before, after: T(), mob: S.settings.mob, open: !!__t.modal() }; });
  check('D1 按「照這樣調整」以前不改；按了以後深蹲類、羅馬尼亞硬舉出現提醒，取消勾選的坐到站沒有，不相干的動作沒有', r.before.every(x => x === null) && same(r.after, ['腳跟墊高', '腳跟墊高', '降到膝蓋下面就好', null, null, null, null]) && /;5$/.test(r.mob) && !r.open, r);
  r = await ev(async () => {
    const id = 'ex_mobsq'; S.exercises.set(id, { id, name: '深蹲', bodyParts: [], cues: [], createdAt: nowISO() }); const pl = { id: 'pl_mob', title: '檢定', sessions: [{ id: 's1', title: 'A', items: [{ exerciseId: id, sets: 2, reps: 5, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' }] }], createdAt: nowISO(), startDate: ymd() }; S.plans.set(pl.id, pl);
    await __t.go('#/plan/pl_mob', 400); const a = [...document.querySelectorAll('.mb-tip')].map(x => x.textContent); return { a };
  });
  check('D2 課表那一頁的深蹲下面寫「提醒：腳跟墊高」', same(r.a, ['提醒：腳跟墊高']), r);
  r = await ev(async () => { await __t.sec('mob'); const b = [...document.querySelectorAll('#main [data-set="mob"] .btn')].find(x => /的結果/.test(x.textContent)); const t = b && b.textContent, v = document.querySelector('#set-v-mob').textContent, inMe = /身體檢定/.test(document.querySelector('#main [data-set="me"]').textContent); b.click(); await __t.sleep(80); const rows = __m.rows().length, on = [...__t.modal().querySelectorAll('.mb-adj input')].map(x => x.checked); __m.skip(); const n = __m.now().n; __t.modal().querySelector('.modal-x').click(); return { t, v, inMe, rows, on, n, sync: SYNC_SETTINGS.includes('mob'), len: S.settings.mob.length }; });
  check('E1 設定裡「身體檢定」自己一行（不在「人物」裡面），右邊寫上次是哪一天；點開看得到上次的結果，勾選跟存的一樣；「重測」從第 1 項開始；這一項跟著帳號（80 個字以內）', /^上次 /.test(r.v) && !r.inMe && /的結果$/.test(r.t) && r.rows === 4 && same(r.on, [true, true, false]) && r.n === '1/5' && r.sync && r.len <= 80, r);
  r = await ev(() => { const o = {}; for (const [s, a] of [['f', 57], ['m', 67], ['f', 95], ['m', 62], ['f', 15]]) { __m.who(s, a); o[s + a] = MOB.map(t => { const n = mobNorm(t); return n ? `${n.a}-${n.b || ''}:${n.src}` : null; }); } return { o, chair: (__m.who('f', 60), MOB[2].how()), wall: (__m.who('f', 50), MOB[2].how()) }; });
  check('F1 55 歲以上的前彎和坐站用嘉義的常模（坐椅子量），65 歲以上的單腳站用宜蘭的；沒有常模的年齡不比', r.o.f57[2] === '55-59:wang2024' && r.o.f57[4] === '50-59:springer2007' && r.o.m67[4] === '65-69:pan2022' && r.o.f95.every(x => x) && r.o.m62[4] === '60-69:springer2007' && r.o.f15.every(x => x === null) && /椅子/.test(r.chair) && /牆/.test(r.wall), r);
  r = await ev(async () => {
    const A = [20, 90, 165].map(d => Math.round(mobArm(__m.pose(d), 16 / 9).deg)), front = mobArm(__m.pose(165, 180, false), 16 / 9).why, none = mobArm(null, 1).why;
    __m.who('f', 43); openMob(); __m.go(); __pose = __m.pose(150); __t.modal().querySelector('.mb-r .btn').click(); await __t.until(() => !document.querySelector('.gm.ms'), 8000); const big = __t.modal().querySelector('.mb-big').textContent; return { A, front, none, big };
  });
  check('G1 肩膀：側面量得出手舉幾度，正面、看不到人的不量；舉著停住就填進去', same(r.A, [20, 90, 165]) && r.front === 'side' && r.none === 'see' && r.big === '150°', r);
  r = await ev(async () => {
    __m.go(); __m.go(); const t0 = performance.now(), real = performance.now.bind(performance), K = 6; performance.now = () => t0 + (real() - t0) * K;   // 時間快轉 6 倍
    let s0 = null; window.__pose = () => { const t = performance.now(); if (!document.querySelector('.gm-big').textContent) return __m.pose(20, 85); if (s0 == null) s0 = t; const x = Math.max(0, t - s0 - 4200) / 3000; return __m.pose(20, 130 - 45 * Math.cos(x * 2 * Math.PI)); };
    [...__t.modal().querySelectorAll('.mb-r .btn')].pop().click(); await __t.until(() => !document.querySelector('.gm.ms'), 15000); performance.now = real; window.__pose = null; return { n: __t.modal().querySelector('.mb-in .st-in').value };
  });
  check('G2 坐站：坐好倒數 3 秒，數 30 秒，每 3 秒站一次是 9–10 下，填進去', +r.n >= 9 && +r.n <= 10, r);
  r = await ev(async () => {
    __m.go(); const b = () => __t.modal().querySelector('.mb-tm'), vals = () => [...__t.modal().querySelectorAll('.mb-in .st-in')].map(x => x.value), real = performance.now.bind(performance); let add = 0; performance.now = () => real() + add; const run = async s => { b().click(); add += 3000 + s * 1000; await __t.sleep(250); if (s < 45) b().click(); await __t.sleep(30); };
    const t0 = b().textContent; await run(12.2); const a = [vals(), b().textContent]; await run(50); const c = [vals(), b().textContent]; await run(8.1); const d = vals(); b().click(); b().click(); const e = vals(); performance.now = real; __t.modal().querySelector('.modal-x').click(); return { t0, a, c, d, e };
  });
  check('G3 單腳站計時：先左腳 12 秒、再右腳滿 45 秒自己停；再量一次比較短的不會蓋掉；倒數的時候按了是取消', r.t0 === '計時：左腳' && same(r.a, [['12', ''], '計時：右腳']) && same(r.c, [['12', '45'], '計時：左腳']) && same(r.d, ['12', '45']) && same(r.e, r.d), r);
  r = await ev(async () => {
    __m.who(null, null); mobPut({ at: ymd(), v: { al: 4, ar: 6, shoulder: null, reach: -6, sit: 13, ll: 20, lr: 30 }, on: null }); openMob(null, { result: true }); await __t.sleep(80);
    const a0 = __t.modal().querySelector('.mb-who strong').textContent + '|' + [...__t.modal().querySelectorAll('.mb-who .me-f')].map(x => x.classList.contains('miss') ? 'x' : '-').join('');
    const see = () => ({ miss: [...__t.modal().querySelectorAll('.mb-who .me-f')].map(x => x.classList.contains('miss') ? 'x' : '-').join(''), who: [...__t.modal().querySelectorAll('.mb-who .me-f > span')].map(x => x.textContent), peers: __m.rows().filter(x => x[2]).length, adj: __t.modal().querySelectorAll('.mb-adj').length, foot: __m.now().foot }), a = see();
    __t.modal().querySelector('.mb-who .seg button').click(); await __t.sleep(60); const b = see(), i = __t.modal().querySelector('.mb-who input'); i.value = '1500'; i.dispatchEvent(new Event('change')); await __t.sleep(60); const bad = see();
    const j = __t.modal().querySelector('.mb-who input'); j.value = String(new Date().getFullYear() - 43); j.dispatchEvent(new Event('change')); await __t.sleep(60); const c = see(), set = [S.settings.person, meAge()]; __t.modal().querySelector('.modal-x').click(); return { a, b, bad, c, set, h: a0 };
  });
  check('H1 沒填性別、出生年的人打開結果：最上面可以直接填，填完兩項馬上看得到一般範圍和做法的建議；只填一項、填錯年份的時候還留著', same(r.a.who, ['人物', '出生年（西元）']) && !r.a.peers && !r.a.adj && same(r.a.foot, ['重測', '好了']) && r.b.who.length === 2 && r.bad.who.length === 2 && !r.bad.peers && !r.c.who.length && r.c.peers === 4 && r.c.adj >= 2 && same(r.c.foot, ['重測', '照這樣調整']) && same(r.set, ['f', 43]) && r.h === '填這兩項，看哪裡比較緊|xx' && r.b.miss === '-x', r);
  check('Z1 網頁沒有錯誤', !p.errs.length, p.errs);
  console.log(`\n${pass}/${pass + fail} checks passed`); await p.close(); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e.stack || e); process.exit(2); });

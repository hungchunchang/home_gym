// 直接開始的測試共用（rec_count.js、name_fix.js）：假的數動作程式（什麼時候好、鏡頭看到什麼、錄影裡在做什麼都可以指定），還有做一組、換下一個動作、選名稱、結束。
// 在網頁裡執行：await ev(FREE)
const FREE = () => {
  const q = s => document.querySelector(s), all = s => [...document.querySelectorAll(s)];
  S.settings.recCountdown = 0;
  /* 錄的那一段裡在做什麼：n 下，一下 per 毫秒（前面 300 毫秒站著）；null 是沒有人。鏡頭現在看到的是 __live（[動作, 角度]） */
  window.__clip = { kind: 'squat', n: 3, per: 900 }; window.__live = null; window.__seen = { live: 0, clip: 0 };
  const body = (kind, deg, ar) => {
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.3, visibility: 0.99 })), put = (i, x, y) => { P[i] = { x, y, visibility: 0.99 }; }, th = deg * Math.PI / 180, L = 0.15;
    const bend = b => ({ x: b.x - L * Math.sin(th) / ar, y: b.y + L * Math.cos(th) });
    for (const [k, dx] of [[0, -0.04], [1, 0.04]]) {
      if (kind === 'squat') { const c = { x: 0.5 + dx, y: 0.65 }; put(25 + k, c.x, c.y); put(27 + k, c.x, c.y + L); const hip = bend(c); put(23 + k, hip.x, hip.y); put(11 + k, hip.x, hip.y - 0.25); put(13 + k, hip.x, hip.y - 0.15); put(15 + k, hip.x, hip.y - 0.05); }
      else { const c = { x: 0.5 + dx, y: 0.6 }; put(13 + k, c.x, c.y); put(15 + k, c.x, c.y + L); const sh = bend(c); put(11 + k, sh.x, sh.y); put(23 + k, sh.x + 0.25 / ar, sh.y); put(25 + k, sh.x + 0.4 / ar, sh.y); put(27 + k, sh.x + 0.55 / ar, sh.y); }
    }
    return P;
  };
  const model = { detect: v => {
    const ar = v.videoWidth / v.videoHeight || 16 / 9;
    if (v.isConnected) { __seen.live++; return __live && body(__live[0], __live[1], ar); }
    __seen.clip++; const c = __clip, t = v.currentTime * 1000 - 300; if (!c) return null;
    return body(c.kind, t < 0 || t >= c.n * c.per || t % c.per > c.per / 2 ? 170 : 80, ar);
  } };
  /* 數動作的程式什麼時候好：__hold() 之後一直在下載，__go() 好了，__no() 載入不了 */
  let go, no, gate = Promise.resolve(model);
  window.__hold = () => { gate = new Promise((a, b) => { go = a; no = b; }); gate.catch(() => {}); };
  window.__go = () => go(model); window.__no = () => no(new Error('載入不了'));
  window.loadPose = () => gate;
  window.__log = () => [...S.logs.values()].sort((a, b) => a.startedAt < b.startedAt ? -1 : 1).pop();
  window.__it = () => __log().items[__log().cursor];
  window.__card = () => { const c = q('#main .rest-card'); if (!c) return null; const b = c.querySelector('b'); return { lab: b.firstChild.textContent, look: !!c.querySelector('.rc-look'), ok: !!c.querySelector('.rc-ok:not(.rc-look)'), v: c.querySelector('.st-in').value }; };
  window.__now = () => ({ card: __card(), who: (q('#main .fr-who') || {}).textContent || null, nm: (q('#main .fr-name b') || {}).textContent || null, ask: (q('#main .fr-ask > span') || {}).textContent || null, modal: __t.modal() ? __t.modal().querySelector('h2').textContent : null,
    items: __log().items.map(x => [x.name, x.unnamed || 0, x.sets.map(s => s.reps), x.videoIds.length]), tall: document.documentElement.scrollHeight - innerHeight, over: document.documentElement.scrollWidth - innerWidth });
  /* 做一組：錄影開始以後做 ms 毫秒，按「做完這一組」 */
  window.__set = async (ms = 3300) => { await __t.until(() => __it().phase === 'set' && q('#main .sw-rec.live'), 8000); await __t.sleep(ms); q('#main .tr-panel .big-btn').click(); await __t.until(() => __it().phase === 'rest', 3000); };
  /* 鏡頭看到做 n 下（現在、不是錄影裡的） */
  window.__play = async (kind, n) => { __live = [kind, 170]; await __t.sleep(420); for (let i = 0; i < n; i++) for (const d of [80, 170]) { __live = [kind, d]; await __t.sleep(420); } __live = null; };
  window.__looking = () => __t.until(() => __card() && __card().look, 4000);
  window.__done = () => __t.until(() => !q('.rc-look'), 15000);
  window.__next = async () => { const n = __log().cursor; await __t.click('換下一個動作'); await __t.until(() => __t.modal() || __log().cursor === n + 1, 4000); };
  window.__pick = async name => { const m = __t.modal(), i = m.querySelector('input[type=search]'); i.value = name; i.dispatchEvent(new Event('input')); await __t.frames(2); [...m.querySelectorAll('.pick-it')].find(b => b.querySelector('b').textContent === name && !b.classList.contains('pick-new')).click(); await __t.until(() => !__t.modal(), 3000); };
  /* 完成頁一列一列：名稱、做了多少、正在從錄影看什麼、按鈕、還在問什麼（後面是那一格現在的數字） */
  window.__fin = () => all('.fin-row').map(x => [x.querySelector('strong').textContent, x.querySelector('.fin-sets').textContent, (x.querySelector('.rc-look') || {}).textContent || null, [...x.querySelectorAll('.btn')].map(b => b.textContent.trim()).join(),
    [...x.querySelectorAll('.fin-who, .fin-ask')].map(e => e.matches('.fin-who') ? e.textContent : e.querySelector('b').textContent + '|' + e.querySelector('.st-in').value)]);
  window.__end = async () => { const l = __log(); q('#main .tr-stop').click(); await __t.until(() => __t.modal(), 3000); await __t.click('結束這次訓練', __t.modal()); await __t.until(() => l.status === 'done' || (__t.modal() && __t.modal().querySelector('.pick-grid')), 4000); await __t.frames(2); };
};

module.exports = { FREE };

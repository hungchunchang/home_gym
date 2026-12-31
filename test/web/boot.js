// 載入畫面（person/boot.mjs）：網頁還沒下載完就看得到，窗一格一格亮、進度只往前；第一頁畫好就收掉；載到一半斷掉有「重新載入」。
const http = require('http'); const fs = require('fs'); const path = require('path'); const { open, sleep } = require('./lib/cdp.js'); const { serve } = require('./lib/serve.js');
const { prepare, outDir } = require('./lib/site.js'); const { DEPLOY_DIR } = prepare(); const OUT = outDir('boot');
let pass = 0, fail = 0; const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + JSON.stringify(x) : '')); };
/* 每次變化記一筆：[進度, 亮幾格窗, 有沒有重新載入, 在不在收起來]；沒有載入畫面記 null */
const WATCH = `(() => { const seen = window.__boot = []; let k = ''; const t = setInterval(() => { const e = document.querySelector('#boot'); if (!e && !seen.length) return;
  const v = e ? [+e.getAttribute('aria-valuenow'), e.querySelectorAll('.bt-on.on').length, !e.querySelector('button').hidden, e.classList.contains('out')] : null, j = JSON.stringify(v); if (j !== k) seen.push(v); k = j; if (!v) clearInterval(t); }, 20); })();`;
(async () => {
  const real = await serve(DEPLOY_DIR), html = fs.readFileSync(path.join(DEPLOY_DIR, 'index.html')), lib = fs.readFileSync(path.join(DEPLOY_DIR, '圖示', '動作庫.js'));
  // 慢的網站：網頁一段一段給，動作庫晚 1.5 秒才給；cut：給到一半就結束（等於連線斷掉）
  let cut = false;
  const slow = http.createServer(async (q, r) => {
    const p = decodeURIComponent(q.url.split('?')[0]);
    if (p === '/') { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); const end = cut ? html.length * .6 | 0 : html.length; for (let i = 0; i < end; i += 4e5) { r.write(html.subarray(i, Math.min(end, i + 4e5))); await sleep(i ? 250 : 20); } r.end(); return; }
    if (p === '/圖示/動作庫.js') { await sleep(1500); r.writeHead(200, { 'content-type': 'text/javascript; charset=utf-8' }); r.end(lib); return; }
    if (p === '/sw.js') { r.writeHead(404); r.end(); return; }
    r.writeHead(302, { location: real.url + q.url }); r.end();
  });
  await new Promise(r => slow.listen(0, '127.0.0.1', r)); const url = 'http://127.0.0.1:' + slow.address().port;

  const p = await open(url + '/?lang=zh#/', 'boot', { w: 390, h: 844, plans: 0, pre: WATCH });
  await sleep(400);
  const seen = await p.ev(() => window.__boot), on = seen.filter(Boolean), last = on[on.length - 1] || [];
  check('L1 the loading picture is there long before the page is, and shows many steps', on.length > 8 && on[0][0] < 10, seen);
  check('L2 progress only goes forward, and a window lights up for every fifth of it', on.every((v, i) => !i || v[0] >= on[i - 1][0]) && on.every(v => v[1] === Math.floor(v[0] / 20 + 1e-9) || Math.abs(v[0] % 20) < 1), seen);
  check('L3 it ends at 100% with every window lit, then it is gone and the page can be used', last[0] === 100 && last[1] === 5 && last[3] && seen[seen.length - 1] === null && await p.ev(() => !document.querySelector('#boot') && !!document.querySelector('#main > *')), seen);
  check('L4 no reload button while things go well', on.every(v => !v[2]), seen);
  await p.shot(path.join(OUT, 'after-390.png'));

  cut = true;
  for (const [lang, word] of [['zh', '重新載入'], ['en', 'Reload'], ['ja', '再読み込み']]) {
    await p.send('Page.navigate', { url: url + '/?lang=' + lang + '&cut=' + lang + '#/' });
    let st; for (let i = 0; i < 100; i++) { await sleep(100); st = await p.ev(l => { const b = document.querySelector('#boot > button'); return location.search.includes('cut=' + l) && b && !b.hidden ? { word: b.textContent, wide: document.documentElement.scrollWidth <= innerWidth } : null; }, lang).catch(() => null); if (st) break; }
    check('L5 ' + lang + ': the connection breaks halfway: the picture stays and offers to load again', !!st && st.word === word && st.wide, st);
    if (lang === 'zh') { await sleep(300); await p.shot(path.join(OUT, 'cut-390.png')); }
  }
  cut = false;
  await p.ev(() => document.querySelector('#boot > button').click());
  let ok = false; for (let i = 0; i < 150 && !ok; i++) { await sleep(100); ok = await p.ev(() => !document.querySelector('#boot') && !!document.querySelector('#main > *')).catch(() => false); }
  check('L6 pressing it loads the page', ok);
  await p.close(); slow.closeAllConnections(); slow.close(); await real.close();
  console.log(`${pass} passed, ${fail} failed`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error('FAIL ' + (e.stack || e)); process.exit(1); });

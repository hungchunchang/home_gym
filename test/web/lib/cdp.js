// 靜音的無頭 Chrome + DevTools 協定：開網頁（本機檔案或 http）、在網頁裡執行檢查、截圖。
// Chrome 從哪裡來：環境變數 CHROME_PATH；沒有的話找 macOS 的 Google Chrome；再沒有就在 PATH 裡找 google-chrome、google-chrome-stable、chromium。
// 一律靜音（--mute-audio），網頁裡的語音朗讀（speechSynthesis）也擋掉，不會發出任何聲音。
// 相機和麥克風：要的話（media: true）用 Chrome 假的那一組（畫面是一格一格跑的圖、聲音是嗶聲，也是靜音的），不會問、也不會碰到真的相機。
// 新手導覽：第一次登入會自動開始；測試一律先關掉（tour: true 才照常），免得蓋住別的測試要按的東西。
const { spawn, execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const { BUSY } = require('./busy.js');
const sleep = ms => new Promise(r => setTimeout(r, ms));

let chromePath = null;
function chrome() {
  if (chromePath) return chromePath;
  const cands = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'].filter(Boolean);
  for (const c of cands) if (fs.existsSync(c)) return (chromePath = c);
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser']) {
    try { const p = execFileSync('sh', ['-c', 'command -v ' + name], { encoding: 'utf8' }).trim(); if (p) return (chromePath = p); } catch (e) { /* 沒有這個 */ }
  }
  throw new Error('找不到 Chrome：請設定 CHROME_PATH');
}

/* 每一頁載入前先跑：把語音朗讀換成什麼都不做 */
/* 捲軸藏起來（下面的 setScrollbarsHidden）就等於浮在畫面上的捲軸（Mac、手機）：不佔寬度，scrollbar-gutter: stable 也不該留位置。
   可是 Linux（GitHub 上）的 Chrome 藏了捲軸還是照 stable 留 15px，量到的寬度和 Mac 不一樣（「不會往旁邊捲」變成 -15）。
   測試的瀏覽器裡一律不留（網頁本身寫的還是 stable，cf_nav G1 看的是網頁的樣式表） */
const GUTTER = `(() => { const put = () => { const s = document.createElement('style'); s.dataset.test = 'gutter'; s.textContent = 'html { scrollbar-gutter: auto !important; }'; document.documentElement.append(s); };
  if (document.documentElement) put(); else new MutationObserver((m, o) => { if (document.documentElement) { o.disconnect(); put(); } }).observe(document, { childList: true }); })();`;
const SILENT = `(() => { try { const s = window.speechSynthesis; if (s) { s.speak = () => {}; s.cancel = () => {}; } } catch (e) {} })();`;

const ready = n => typeof S !== 'undefined' && S.plans && S.plans.size >= n && !!document.querySelector('#main > *') && !!document.querySelector('#menu-btn svg');

async function open(file, name, { w = 1728, h = 1000, plans = 3, pre = null, media = false, tour = false, flags: more = [] } = {}) {   // file 可以是本機檔案的路徑，也可以是 http 網址；pre：每次載入網頁前先執行的程式；flags：這一次另外加的 Chrome 參數
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'home-gym-chrome-' + String(name).replace(/[^\w-]/g, '_') + '-'));
  const flags = ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--lang=zh-TW', `--window-size=${w},${h}`];
  if (media) flags.push('--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream');
  flags.push(...more);
  if (process.env.CI) flags.push('--no-sandbox', '--disable-dev-shm-usage');
  if (process.env.CHROME_FLAGS) flags.push(...process.env.CHROME_FLAGS.split(' ').filter(Boolean));
  /* 開瀏覽器。機器剛開機、好幾個一起開的時候，偶爾 30 秒還沒開起來（GitHub 上遇過）：關掉再開一次；兩次都不行才算失敗 */
  let proc, exited, port = 0;
  for (let n = 0; n < 2 && !port; n++) {
    if (proc) { try { proc.kill('SIGKILL'); } catch (e) {} await Promise.race([exited, sleep(3000)]); fs.rmSync(path.join(prof, 'SingletonLock'), { force: true }); }
    const pr = proc = spawn(chrome(), [...flags, 'about:blank'], { stdio: 'ignore', env: { ...process.env, LANG: 'zh_TW.UTF-8' } });
    process.on('exit', () => { try { pr.kill(); } catch (e) {} });
    let gone = false; exited = new Promise(r => pr.once('exit', () => { gone = true; r(); }));
    for (let i = 0; i < 1500 && !port && !gone; i++) { await sleep(20); try { port = +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} }
  }
  if (!port) throw new Error('Chrome 沒有開起來（' + chrome() + '）');
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let seq = 0; const pend = new Map(); const errs = [], subs = new Map();
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.text + ' ' + ((d.params.exceptionDetails.exception || {}).description || '').slice(0, 300)); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errs.push('console.error: ' + d.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 300)); else if (subs.has(d.method)) subs.get(d.method)(d.params); };
  const send = (method, params = {}) => new Promise(res => { const id = ++seq; pend.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (fn, ...a) => { const r = (await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; };
  // 網頁靜下來就往下（最多等 cap 毫秒，跟以前固定等的一樣久）；網頁裡沒有 __idle（例如換到別的網站）就等滿。
  // size()：開網頁之前第一次設大小不用等（還沒有東西要排版）；之後換大小，等網頁跟著排好（resize 之後的重畫、捲動）
  const idle = (cap, quiet) => ev((c, q) => window.__idle ? window.__idle(c, q == null ? undefined : q) : new Promise(r => setTimeout(r, c)), cap, quiet).catch(() => sleep(cap));
  let loaded = false;
  const size = async (ww, hh) => { await send('Emulation.setDeviceMetricsOverride', { width: ww, height: hh, deviceScaleFactor: 1, mobile: false }); if (loaded) await idle(250); };
  await send('Runtime.enable'); await send('Page.enable'); await size(w, h);
  // 手機和 Mac 的捲軸浮在畫面上、不佔寬度；Linux（GitHub 上）的捲軸會吃掉 15px，版面就和這些檢查想看的不一樣。一律藏起來，各台機器量到的版面才相同
  await send('Emulation.setScrollbarsHidden', { hidden: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: SILENT });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: GUTTER });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: BUSY });
  if (!tour) await send('Page.addScriptToEvaluateOnNewDocument', { source: `try { localStorage.setItem('exercise-notes-tour-auto', 'off'); } catch (e) {}` });
  if (pre) await send('Page.addScriptToEvaluateOnNewDocument', { source: pre });
  /* 「站定才開始」（鏡頭開著的時候，按了開始先等整個人站進畫面、倒數才開始這一組）：測試裡假的鏡頭看不到人，預設關掉，
     要測它的那幾個檔在 pre 裡寫 window.__soloGate = true（train_solo.js） */
  await send('Page.addScriptToEvaluateOnNewDocument', { source: 'if (window.__soloGate === undefined) window.__soloGate = false;' });
  const url = /^https?:/.test(file) ? file : 'file://' + encodeURI(file);
  // 等網頁開好：課表讀進來、畫面和導航列畫好（每 30 毫秒看一次，最多 30 秒），再等網頁靜下來（最多 400 毫秒）
  const waitReady = async () => { for (let i = 0; i < 1000; i++) { await sleep(30); if (await ev(ready, plans).catch(() => false)) break; } await idle(400, 80); loaded = true; };
  await send('Page.navigate', { url });
  await waitReady();
  const inject = () => ev(() => {
    window.__toasts = []; const t0 = window.toast; window.toast = (...a) => { window.__toasts.push(String(a[0])); return t0(...a); };
    const sl = ms => new Promise(r => (window.__busy ? window.__busy.setTimeout : setTimeout)(r, ms));
    const idle = (cap, t0, q, also) => window.__idle ? window.__idle(Math.max(0, cap - (performance.now() - t0)), q, also) : sl(cap);
    window.__t = {
      sleep: sl,
      // 等到 fn() 回傳真值（最多 ms 毫秒，每 step 毫秒看一次），回傳那個值；時間到還沒有就回傳最後一次的值。用來取代固定的 sleep：好了就往下，不用每次都等滿
      until: async (fn, ms = 4000, step = 40) => { const t0 = Date.now(); let v; for (;;) { try { v = await fn(); } catch (e) { v = undefined; } if (v || Date.now() - t0 >= ms) return v; await sl(step); } },
      // 等畫面畫完兩次（DOM 改完、版面算好），比固定等 300 毫秒快很多
      frames: (n = 2) => new Promise(r => { const go = k => k ? requestAnimationFrame(() => go(k - 1)) : r(); go(n); }),
      find: (text, root) => [...(root || document).querySelectorAll('button, a')].filter(b => b.offsetParent !== null || b.getClientRects().length).find(b => text instanceof RegExp ? text.test(b.textContent.trim()) : b.textContent.trim() === text),
      // 按下去之後：等網頁做完這一下引起的事（網路、資料庫、短的計時器、畫面變動、動畫），最多 300 毫秒
      click: async (text, root) => { const b = window.__t.find(text, root); if (!b) throw new Error('找不到按鈕：' + text); const t0 = performance.now(); b.click(); await idle(300, t0); },
      modal: () => { const all = document.querySelectorAll('#modal-root .modal'); return all[all.length - 1] || null; },
      // 換頁：等 hashchange 真的發生（網址沒變就不會發生），再等網頁靜下來，全部最多 ms 毫秒（沒給就是 350）
      go: async (hash, ms = 350) => { const t0 = performance.now(); const changed = new Promise(r => { addEventListener('hashchange', () => r(), { once: true }); sl(ms).then(r); }); const before = location.href; location.hash = hash; if (location.href !== before) await changed; await idle(ms, t0); },
      // 設定頁的某一格：到設定頁，那一格收著的話按它的名稱打開（SET_ROWS 的代號：acct、ai、rec、backup…）
      sec: async (key, ms = 350) => { if (location.hash !== '#/settings') await window.__t.go('#/settings', ms); const b = document.querySelector(`#main [data-set="${key}"] .set-h`); if (!b) throw new Error('設定頁沒有這一格：' + key); if (b.getAttribute('aria-expanded') !== 'true') { const t0 = performance.now(); b.click(); await idle(ms, t0); } },
      // 等網頁靜下來（最多 ms 毫秒）：取代「做了什麼之後固定等一下」
      idle: (ms = 300, quiet) => idle(ms, performance.now(), quiet),
      // 按了會連到後端的東西之後用：等網頁靜下來（網路和回應內容、本機資料庫、1.5 秒以內的計時器（撞到別人同時在改、0.25 秒後重送也算）、畫面變動），
      // 而且雲端沒有在忙（同步中、等著問要不要重新登入），hold 毫秒內都沒有新動作；最多 ms 毫秒。最後再等畫面畫完兩次
      quiet: async (hold = 150, ms = 20000) => { await idle(ms, performance.now(), hold, () => cloud.busy || cloudAskT !== null); await window.__t.frames(2); },
      overflow: () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      lastToast: () => window.__toasts[window.__toasts.length - 1] || '',
    };
  });
  await inject();
  // 重新開這一頁：先換到空白頁（舊的網頁整個關掉，連網址只差 # 後面也一樣重新載入），等空白頁真的換上了再開
  const reload = async (hash) => { loaded = false; await send('Page.navigate', { url: 'about:blank' }); for (let i = 0; i < 100; i++) { if (await ev(() => location.href).catch(() => '') === 'about:blank') break; await sleep(20); } await sleep(50); await send('Page.navigate', { url: url + (hash || '') }); await waitReady(); await inject(); };
  const shot = async f => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); };
  // 關瀏覽器最多等 3 秒：Chrome 有時不回這一句，整個測試就會一直等到被時限砍掉（測試其實都過了）
  // 關完等 Chrome 真的結束了（最多 1 秒，還沒結束就砍掉），再刪掉暫時的設定檔
  const close = async () => { try { await Promise.race([send('Browser.close'), exited, sleep(3000)]); } catch (e) {} try { ws.close(); } catch (e) {} await Promise.race([exited, sleep(1000)]); try { proc.kill(); } catch (e) {} await Promise.race([exited, sleep(1000)]); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} };
  // inject：整頁換到別的地方再回來之後（例如登入），把 __t 這組小工具裝回去
  // on：DevTools 的事件（錄示範短片用：Page.screencastFrame）
  return { ev, shot, close, errs, size, send, reload, inject, on: (m, f) => subs.set(m, f) };
}
module.exports = { open, sleep, chrome };

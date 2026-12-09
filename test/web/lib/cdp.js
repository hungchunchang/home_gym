// 靜音的無頭 Chrome + DevTools 協定：開網頁（本機檔案或 http）、在網頁裡執行檢查、截圖。
// Chrome 從哪裡來：環境變數 CHROME_PATH；沒有的話找 macOS 的 Google Chrome；再沒有就在 PATH 裡找 google-chrome、google-chrome-stable、chromium。
// 一律靜音（--mute-audio），網頁裡的語音朗讀（speechSynthesis）也擋掉，不會發出任何聲音。
const { spawn, execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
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
const SILENT = `(() => { try { const s = window.speechSynthesis; if (s) { s.speak = () => {}; s.cancel = () => {}; } } catch (e) {} })();`;

const ready = n => typeof S !== 'undefined' && S.plans && S.plans.size >= n && !!document.querySelector('#main > *') && !!document.querySelector('#back-btn svg');

async function open(file, name, { w = 1728, h = 1000, plans = 3, pre = null } = {}) {   // file 可以是本機檔案的路徑，也可以是 http 網址；pre：每次載入網頁前先執行的程式
  const prof = fs.mkdtempSync(path.join(os.tmpdir(), 'home-gym-chrome-' + String(name).replace(/[^\w-]/g, '_') + '-'));
  const flags = ['--headless=new', '--mute-audio', '--remote-debugging-port=0', '--user-data-dir=' + prof, '--no-first-run', '--no-default-browser-check', '--lang=zh-TW', `--window-size=${w},${h}`];
  if (process.env.CI) flags.push('--no-sandbox', '--disable-dev-shm-usage');
  if (process.env.CHROME_FLAGS) flags.push(...process.env.CHROME_FLAGS.split(' ').filter(Boolean));
  const proc = spawn(chrome(), [...flags, 'about:blank'], { stdio: 'ignore', env: { ...process.env, LANG: 'zh_TW.UTF-8' } });
  process.on('exit', () => { try { proc.kill(); } catch (e) {} });
  let port = 0; for (let i = 0; i < 300 && !port; i++) { await sleep(100); try { port = +fs.readFileSync(path.join(prof, 'DevToolsActivePort'), 'utf8').split('\n')[0]; } catch (e) {} }
  if (!port) throw new Error('Chrome 沒有開起來（' + chrome() + '）');
  const t = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find(x => x.type === 'page');
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => { ws.onopen = r; });
  let seq = 0; const pend = new Map(); const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.text + ' ' + ((d.params.exceptionDetails.exception || {}).description || '').slice(0, 300)); else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errs.push('console.error: ' + d.params.args.map(a => a.value || a.description || '').join(' ').slice(0, 300)); };
  const send = (method, params = {}) => new Promise(res => { const id = ++seq; pend.set(id, res); ws.send(JSON.stringify({ id, method, params })); });
  const ev = async (fn, ...a) => { const r = (await send('Runtime.evaluate', { expression: `(${fn})(...${JSON.stringify(a)})`, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result.value; };
  const size = async (ww, hh) => { await send('Emulation.setDeviceMetricsOverride', { width: ww, height: hh, deviceScaleFactor: 1, mobile: false }); await sleep(250); };
  await send('Runtime.enable'); await send('Page.enable'); await size(w, h);
  // 手機和 Mac 的捲軸浮在畫面上、不佔寬度；Linux（GitHub 上）的捲軸會吃掉 15px，版面就和這些檢查想看的不一樣。一律藏起來，各台機器量到的版面才相同
  await send('Emulation.setScrollbarsHidden', { hidden: true });
  await send('Page.addScriptToEvaluateOnNewDocument', { source: SILENT });
  if (pre) await send('Page.addScriptToEvaluateOnNewDocument', { source: pre });
  const url = /^https?:/.test(file) ? file : 'file://' + encodeURI(file);
  const waitReady = async () => { for (let i = 0; i < 200; i++) { await sleep(150); if (await ev(ready, plans).catch(() => false)) break; } await sleep(400); };
  await send('Page.navigate', { url });
  await waitReady();
  const inject = () => ev(() => {
    window.__toasts = []; const t0 = window.toast; window.toast = (...a) => { window.__toasts.push(String(a[0])); return t0(...a); };
    const sl = ms => new Promise(r => setTimeout(r, ms));
    window.__t = {
      sleep: sl,
      find: (text, root) => [...(root || document).querySelectorAll('button, a')].filter(b => b.offsetParent !== null || b.getClientRects().length).find(b => b.textContent.trim() === text),
      click: async (text, root) => { const b = window.__t.find(text, root); if (!b) throw new Error('找不到按鈕：' + text); b.click(); await sl(300); },
      modal: () => { const all = document.querySelectorAll('#modal-root .modal'); return all[all.length - 1] || null; },
      go: async hash => { location.hash = hash; await sl(350); },
      overflow: () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      lastToast: () => window.__toasts[window.__toasts.length - 1] || '',
    };
  });
  await inject();
  const reload = async (hash) => { await send('Page.navigate', { url: 'about:blank' }); await sleep(200); await send('Page.navigate', { url: url + (hash || '') }); await waitReady(); await inject(); };
  const shot = async f => { const r = await send('Page.captureScreenshot', { format: 'png' }); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, Buffer.from(r.result.data, 'base64')); };
  // 關瀏覽器最多等 3 秒：Chrome 有時不回這一句，整個測試就會一直等到被時限砍掉（測試其實都過了）
  const close = async () => { try { await Promise.race([send('Browser.close'), sleep(3000)]); } catch (e) {} try { ws.close(); } catch (e) {} await sleep(300); try { proc.kill(); } catch (e) {} try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) {} };
  return { ev, shot, close, errs, size, send, reload };
}
module.exports = { open, sleep, chrome };

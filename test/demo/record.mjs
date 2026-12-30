// 重錄介紹頁和說明頁的五段示範短片（示範/*.mp4 和第一個畫面 示範/*.jpg）。畫面改了就重跑一次，不用自己拿滑鼠錄。
//   node test/demo/record.mjs [import,train,records,connect,activities] [--out 資料夾] [--shots] [--site _site 資料夾]
//   先跑 ./部署.sh --no-deploy 準備 _site/。帳號和資料都是編的，只連 127.0.0.1；靜音。要有 ffmpeg。
//   --shots：不錄影，每停一下存一張圖，先看排得對不對
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url), HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..');
const cdp = require('../web/lib/cdp.js'), { backend, front } = require('../web/lib/env.js');
const args = process.argv.slice(2), opt = k => { const i = args.indexOf('--' + k); return i < 0 ? null : args[i + 1]; };
const SHOTS = args.includes('--shots'), OUT = path.resolve(opt('out') || path.join(ROOT, '示範')), SITE = path.resolve(opt('site') || path.join(ROOT, '_site'));
const W = +(opt('w') || 1280), H = Math.round(W * .625), SCALE = 1280 / W;   // 存成 1280 × 800；--w 1120 這種小一點的寬度，字會比較大
const sleep = ms => new Promise(r => setTimeout(r, ms));
fs.mkdirSync(OUT, { recursive: true });

/* 網頁裡的小工具：假的游標（藍色的圓點，按下去會縮一下）、登入假帳號 */
const HELP = () => {
  try { Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } }); } catch (e) { /* 已經換過 */ }
  const c = document.createElement('div'); c.id = 'demo-cur';
  c.style.cssText = 'position:fixed;left:0;top:0;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:rgba(31,79,191,.38);border:2px solid #fff;box-shadow:0 0 0 2px rgba(31,79,191,.75),0 2px 8px rgba(0,0,0,.25);z-index:2147483647;pointer-events:none;transform:translate(700px,560px)';
  document.documentElement.append(c);
  let at = [700, 560];
  const put = (x, y, s = 1) => { at = [x, y]; c.style.transform = `translate(${x}px,${y}px) scale(${s})`; };
  const ease = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
  const run = (ms, f) => new Promise(r => { const t0 = performance.now(), go = () => { const k = Math.min(1, (performance.now() - t0) / ms); f(k); k < 1 ? requestAnimationFrame(go) : r(); }; go(); });
  window.__cur = {
    move: async (x, y, ms) => { const [a, b] = at, d = Math.hypot(x - a, y - b); await run(ms || Math.min(900, 260 + d * .9), k => { const e = ease(k); put(a + (x - a) * e, b + (y - b) * e); }); },
    press: async () => { const [x, y] = at; await run(110, k => put(x, y, 1 - .3 * k)); await run(130, k => put(x, y, .7 + .3 * k)); },
    hide: v => { c.style.opacity = v ? 0 : 1; },
  };
  window.__wait = async (f, ms = 6000) => { const t0 = performance.now(); for (;;) { let v; try { v = f(); } catch (e) { v = null; } if (v || performance.now() - t0 > ms) return v; await new Promise(r => setTimeout(r, 40)); } };
  window.__pick = (s, text) => { const m = [...document.querySelectorAll('#modal-root .modal')].pop() || document;   // 有視窗就只看最上面那一個
    return [...m.querySelectorAll(s)].filter(e => e.getClientRects().length && (text == null || e.textContent.trim().includes($t(text))))[0]; };
  window.__in = async (sub, email, name) => { const r = await fetch('/api/dev/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ sub, email, name }) }); if (!r.ok) throw new Error('login ' + r.status); };
};

/* 一段短片：打開網站（登入了的假帳號），act(步驟) 一邊做一邊錄。poster：第幾秒的畫面當第一個畫面 */
async function clip(name, port, prepare, act) {
  let hook = null; const be = await backend(port), f = await front(SITE, be.url, (req, body) => hook ? hook(req, body) : null), errs = [];
  const P = await cdp.open(f.url + '/', 'demo-' + name, { plans: 0, w: W, h: H });
  try {
    await P.send('Emulation.setDeviceMetricsOverride', { width: W, height: H, deviceScaleFactor: SCALE, mobile: false });
    const reload = async hash => { await P.reload(hash || ''); await P.ev(HELP); await P.ev(() => { const s = document.createElement('style'); s.textContent = '*{caret-color:transparent!important}'; document.head.append(s); }); };
    await P.ev(HELP); await P.ev(() => __in('demo-an', 'an@example.com', '小安')); await reload();
    await P.ev(() => __wait(() => cloud.state === 'in' && cloud.member && cloud.lastSync));
    const D = { P, be, f, reload, ev: P.ev, hook: fn => { hook = fn; } };
    await prepare(D);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'home-gym-demo-')), frames = []; let n = 0, t0 = 0, skip = false;
    if (!SHOTS) {
      P.on('Page.screencastFrame', p => { P.send('Page.screencastFrameAck', { sessionId: p.sessionId }); if (skip) return; const file = path.join(dir, String(frames.length).padStart(5, '0') + '.jpg'); fs.writeFileSync(file, Buffer.from(p.data, 'base64')); frames.push([p.metadata.timestamp, file]); });
      await P.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: W * SCALE, maxHeight: H * SCALE, everyNthFrame: 1 });
    }
    if (!SHOTS) for (let i = 0; i < 100 && !frames.length; i++) await sleep(20);   // 等第一格
    t0 = Date.now();
    const S = {
      ...D,
      hold: async ms => { if (SHOTS) { await sleep(Math.min(ms, 350)); const r = await P.send('Page.captureScreenshot', { format: 'jpeg', quality: 80 }); fs.writeFileSync(path.join(OUT, `${name}-${String(++n).padStart(2, '0')}.jpg`), Buffer.from((r.result || r).data, 'base64')); } else await sleep(ms); },
      /* 第一個畫面：不要游標；拍的那一下不錄（影片裡游標才不會閃） */
      poster: async () => { if (SHOTS) return; skip = true; await P.ev(() => __cur.hide(true)); const r = await P.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(path.join(dir, 'poster.png'), Buffer.from((r.result || r).data, 'base64')); await P.ev(async () => { __cur.hide(false); for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame); }); skip = false; },
      /* 游標移到一個東西上（不在畫面裡就先捲過去）；press：按下去 */
      to: async (sel, text) => { const p = await P.ev(async (s, t) => { const e = await __wait(() => __pick(s, t)); if (!e) return null; let r = e.getBoundingClientRect(); if (r.top < 70 || r.bottom > innerHeight - 20) { e.scrollIntoView({ block: 'center', behavior: 'smooth' }); await new Promise(x => setTimeout(x, 600)); r = e.getBoundingClientRect(); } await __cur.move(r.left + r.width / 2, r.top + r.height / 2); return [r.left + r.width / 2, r.top + r.height / 2]; }, sel, text == null ? null : text); if (!p) throw new Error(`${name}：找不到 ${sel} ${text || ''}`); return p; },
      press: async (sel, text) => { const [x, y] = await S.to(sel, text); await sleep(160); await P.ev(() => __cur.press()); for (const type of ['mousePressed', 'mouseReleased']) await P.send('Input.dispatchMouseEvent', { type, x, y, button: 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1 }); await sleep(120); },
      paste: text => P.send('Input.insertText', { text }),
      type: async (text, ms = 40) => { for (const ch of text) { await P.send('Input.insertText', { text: ch }); await sleep(ms); } },
      scroll: async (y, ms = 700) => { await P.ev(async (y, ms) => { const a = scrollY, t0 = performance.now(); await new Promise(r => { const go = () => { const k = Math.min(1, (performance.now() - t0) / ms), e = k < .5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2; scrollTo(0, a + (y - a) * e); k < 1 ? requestAnimationFrame(go) : r(); }; go(); }); }, y, ms); },
    };
    await act(S);
    const end = Date.now() / 1000; let encode = () => {};
    if (!SHOTS) { await P.send('Page.stopScreencast'); await sleep(200); }
    /* 影片等這一輪都錄完再壓：壓的時候 node 停著，同時在錄的另一段會跟著卡住 */
    if (!SHOTS) encode = () => {
      /* Chrome 只在畫面有變的時候送一格：照送來的時間，每 1/30 秒拿那時候的那一格，停著的地方就重複 */
      const n30 = Math.round((end - t0 / 1000) * 30), tick = []; let k = 0;
      for (let i = 0; i < n30; i++) { while (k + 1 < frames.length && frames[k + 1][0] <= t0 / 1000 + i / 30) k++; tick.push(frames[k][1]); }
      const ff = (a, input) => { const r = spawnSync('ffmpeg', ['-v', 'error', '-y', ...a], { input, maxBuffer: 1 << 28 }); if (r.status) throw new Error(String(r.stderr)); };
      const read = new Map(), jpg = f => { if (!read.has(f)) read.set(f, fs.readFileSync(f)); return read.get(f); };
      ff(['-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-an', '-vf', `scale=${W * SCALE}:${H * SCALE}:flags=lanczos,format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '24', '-movflags', '+faststart', path.join(OUT, name + '.mp4')], Buffer.concat(tick.map(jpg)));
      ff(['-i', fs.existsSync(path.join(dir, 'poster.png')) ? path.join(dir, 'poster.png') : frames[0][1], '-vf', `scale=${W * SCALE}:${H * SCALE}:flags=lanczos`, '-q:v', '4', path.join(OUT, name + '.jpg')]);
      fs.rmSync(dir, { recursive: true, force: true });
    };
    errs.push(...P.errs);
    return () => { encode(); console.log(name, SHOTS ? n + ' 張' : `${(end - t0 / 1000).toFixed(1)} 秒，${frames.length} 格，${Math.round(fs.statSync(path.join(OUT, name + '.mp4')).size / 1024)} KB`, errs.length ? errs.slice(0, 3) : ''); };
  } finally { await P.close(); await be.close(); }
}
const CLIPS = (await import('./clips.mjs')).default;
const names = (args.find((a, i) => !a.startsWith('--') && !['--out', '--site', '--w'].includes(args[i - 1])) || Object.keys(CLIPS).join(',')).split(',');
let bad = 0;
for (let i = 0; i < names.length; i += 2) {
  const done = await Promise.all(names.slice(i, i + 2).map((k, j) => clip(k, 9921 + (i + j) * 2, CLIPS[k].prepare, CLIPS[k].act).catch(e => { bad++; console.error(k, e.message); })));
  for (const f of done) if (f) f();
}
process.exit(bad ? 1 : 0);

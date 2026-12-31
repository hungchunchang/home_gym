// 每一頁載入前先跑（cdp.js 的 open() 幫每一頁裝好）：記下網頁「還在忙」的事，讓測試好了就往下，不用每次都等滿固定的時間。
//   算「還在忙」的：網路（fetch、XHR、讀回應內容、讀串流）、資料庫（IndexedDB 開啟和交易）、1.5 秒以內的計時器（setTimeout、requestIdleCallback）、
//   影片資料夾（File System Access）、檔案和圖片和聲音的處理（FileReader、canvas.toBlob、Blob 讀取、createImageBitmap、圖片 decode、decodeAudioData、
//   crypto.subtle、剪貼簿、麥克風和鏡頭、還沒載完的圖片（延遲載入的不算，畫面外的會一直不載））；畫面上：DOM 最後一次變動和捲動的時間、還在跑的動畫（有結束時間的）、
//   畫面裡還沒載完的圖片、還在載的字型。
//   window.__idle(cap, quiet, also)：先等畫面畫完兩次，再等到上面都靜下來至少 quiet 毫秒；最多等 cap 毫秒，時間到就照樣往下（所以不會比原本固定等的久）。
//   also（可以不給）：另外再問網頁自己「還在忙嗎」，回傳真值就繼續等（例如 __t.quiet 問雲端是不是正在同步）。
//   更久的計時器（雲端兩秒後同步、提示框 3.2 秒後消失、每十分鐘看一次）和 setInterval 不算：那些本來就不是固定等幾百毫秒等得到的；提示框的淡入淡出也不算。
// 環境變數 TEST_FIXED_WAITS=1：回到以前的做法，每次都等滿 cap（懷疑哪裡被「太早往下」弄壞時，用來對照）；給了 also 的（__t.quiet）等 1.5 秒，跟以前按了連後端的按鈕之後固定等的差不多。
const BUSY = fixed => `(() => {
  if (window.__busy) return;
  const B = window.__busy = { n: 0, last: 0, mut: 0 };
  const now = () => performance.now();
  const ST = window.setTimeout.bind(window), CT = window.clearTimeout.bind(window);
  B.setTimeout = ST;   // 測試自己的 __t.sleep 用這個：不算網頁在忙
  if (${fixed ? 'true' : 'false'}) { window.__idle = (cap, q, also) => new Promise(r => ST(r, also ? Math.min(cap, 1500) : cap)); return; }
  const inc = () => { B.n++; };
  const dec = () => { B.n = Math.max(0, B.n - 1); B.last = now(); };
  const wrapP = p => { if (!p || typeof p.then !== 'function') return p; inc(); return p.then(v => { dec(); return v; }, e => { dec(); throw e; }); };
  const wrapM = (obj, name, self) => { try { const f = obj && obj[name]; if (typeof f !== 'function' || f.__w) return; const g = function (...a) { return wrapP(f.apply(self || this, a)); }; g.__w = 1; obj[name] = g; } catch (e) {} };
  const short = new Set();
  window.setTimeout = function (fn, ms, ...a) {
    if (typeof fn !== 'function' || (Number(ms) || 0) > 1500) return ST(fn, ms, ...a);
    inc(); const id = ST(function () { if (short.delete(id)) dec(); return fn.apply(this, a); }, ms); short.add(id); return id;
  };
  window.clearTimeout = function (id) { if (short.delete(id)) dec(); return CT(id); };
  const CIV = window.clearInterval.bind(window);
  window.clearInterval = function (id) { if (short.delete(id)) dec(); return CIV(id); };   // 用 clearInterval 取消 setTimeout 也是可以的，不然會一直算成在忙
  if (window.requestIdleCallback) { const RI = window.requestIdleCallback.bind(window), CI = window.cancelIdleCallback.bind(window), idl = new Set();
    window.requestIdleCallback = function (fn, o) { inc(); const id = RI(dl => { if (idl.delete(id)) dec(); return fn(dl); }, o); idl.add(id); return id; };
    window.cancelIdleCallback = function (id) { if (idl.delete(id)) dec(); return CI(id); }; }
  wrapM(window, 'fetch', window);
  if (window.Response) for (const m of ['json', 'text', 'arrayBuffer', 'blob', 'formData']) wrapM(Response.prototype, m);
  if (window.Blob) for (const m of ['arrayBuffer', 'text']) wrapM(Blob.prototype, m);
  if (window.ReadableStreamDefaultReader) wrapM(ReadableStreamDefaultReader.prototype, 'read');
  wrapM(window, 'createImageBitmap', window);
  if (window.HTMLImageElement) wrapM(HTMLImageElement.prototype, 'decode');
  if (window.BaseAudioContext) wrapM(BaseAudioContext.prototype, 'decodeAudioData');
  if (window.MediaDevices) wrapM(MediaDevices.prototype, 'getUserMedia');
  if (window.crypto && crypto.subtle) for (const m of ['digest', 'encrypt', 'decrypt', 'sign', 'verify', 'importKey', 'exportKey', 'generateKey', 'deriveKey', 'deriveBits']) wrapM(crypto.subtle, m);
  if (navigator.clipboard) for (const m of ['writeText', 'readText', 'write', 'read']) wrapM(navigator.clipboard, m);
  if (navigator.storage) for (const m of ['estimate', 'persist', 'persisted', 'getDirectory']) wrapM(navigator.storage, m);
  for (const C of ['FileSystemHandle', 'FileSystemFileHandle', 'FileSystemDirectoryHandle', 'FileSystemWritableFileStream', 'WritableStreamDefaultWriter']) {
    const P = window[C] && window[C].prototype; if (!P) continue;
    for (const m of Object.getOwnPropertyNames(P)) { if (m === 'constructor') continue; const d = Object.getOwnPropertyDescriptor(P, m); if (d && typeof d.value === 'function') wrapM(P, m); }
  }
  for (const m of ['showDirectoryPicker', 'showOpenFilePicker', 'showSaveFilePicker']) wrapM(window, m, window);
  if (window.XMLHttpRequest) { const S0 = XMLHttpRequest.prototype.send; XMLHttpRequest.prototype.send = function (...a) { inc(); this.addEventListener('loadend', dec, { once: true }); return S0.apply(this, a); }; }
  if (window.FileReader) for (const m of ['readAsArrayBuffer', 'readAsText', 'readAsDataURL', 'readAsBinaryString']) { const f = FileReader.prototype[m]; if (f) FileReader.prototype[m] = function (...a) { inc(); this.addEventListener('loadend', dec, { once: true }); return f.apply(this, a); }; }
  if (window.HTMLCanvasElement) { const TB = HTMLCanvasElement.prototype.toBlob; if (TB) HTMLCanvasElement.prototype.toBlob = function (cb, ...a) { inc(); let done = false; try { return TB.call(this, b => { if (!done) { done = true; dec(); } cb(b); }, ...a); } catch (e) { if (!done) { done = true; dec(); } throw e; } }; }
  const once = () => { let done = false; return () => { if (!done) { done = true; dec(); } }; };
  if (window.IDBDatabase) { const T0 = IDBDatabase.prototype.transaction;
    IDBDatabase.prototype.transaction = function (...a) { const tx = T0.apply(this, a); inc(); const fin = once(); tx.addEventListener('complete', fin); tx.addEventListener('error', fin); tx.addEventListener('abort', fin); return tx; }; }
  if (window.IDBFactory) { const O0 = IDBFactory.prototype.open;
    IDBFactory.prototype.open = function (...a) { const r = O0.apply(this, a); inc(); const fin = once(); r.addEventListener('success', fin); r.addEventListener('error', fin); r.addEventListener('blocked', fin); return r; }; }
  /* 圖片：設了 src 之後（等設定完其他屬性再看），不是延遲載入、也還沒好的，就算在忙，直到載好或失敗 */
  if (window.HTMLImageElement) {
    const watchImg = img => queueMicrotask(() => { try { if (img.loading === 'lazy' || img.complete) return; inc(); const fin = once(); for (const e of ['load', 'error', 'abort']) img.addEventListener(e, fin, { once: true }); } catch (e) {} });
    const d = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
    if (d && d.set) Object.defineProperty(HTMLImageElement.prototype, 'src', { ...d, set(v) { d.set.call(this, v); watchImg(this); } });
    const SA = Element.prototype.setAttribute;
    Element.prototype.setAttribute = function (k, v) { const r = SA.call(this, k, v); if (this instanceof HTMLImageElement && String(k).toLowerCase() === 'src') watchImg(this); return r; };
  }
  /* 提示框（#toast-root）自己會在幾秒後淡出、拿掉，開始前示範動作的人（.pm）一直在動，都跟測試做的事無關：它們的變動和動畫都不算 */
  const toasty = n => { const el = n && (n.nodeType === 1 ? n : n.parentElement); return !!(el && el.closest && el.closest('#toast-root, .pm')); };
  try { new MutationObserver(rs => { for (const r of rs) if (!toasty(r.target)) { B.mut = now(); return; } }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true }); } catch (e) {}
  addEventListener('scroll', () => { B.mut = now(); }, true);
  const frame = () => new Promise(r => { const t = ST(r, 100); requestAnimationFrame(() => { CT(t); r(); }); });
  const animating = () => { try { return document.getAnimations().some(a => a.playState === 'running' && a.effect && isFinite(a.effect.getComputedTiming().endTime) && !toasty(a.effect.target)); } catch (e) { return false; } };
  const loading = () => { try { if (document.fonts && document.fonts.status === 'loading') return true; for (const i of document.images) { if (i.complete) continue; const r = i.getBoundingClientRect(); if (r.width && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth) return true; } } catch (e) {} return false; };
  const appBusy = also => { if (!also) return false; try { return !!also(); } catch (e) { return false; } };
  window.__idle = async (cap = 300, quiet = 50, also = null) => {
    const t0 = now();
    await frame(); await frame();
    for (;;) {
      const t = now();
      if (!B.n && t - B.mut >= quiet && t - B.last >= quiet && !animating() && !loading() && !appBusy(also)) return true;
      if (t - t0 >= cap) return false;
      await new Promise(r => ST(r, 15));
    }
  };
})();`;
module.exports = { BUSY: BUSY(!!process.env.TEST_FIXED_WAITS) };

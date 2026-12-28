// 遊戲的測試共用的東西（game.js、game_start.js）：假的身體、讀畫面上的狀態、看截圖上的顏色
// 截圖上那幾個位置（CSS px）的顏色。畫布上有畫不代表看得到（前鏡頭的影片曾經整個蓋在畫布上面），所以要看真的畫出來的畫面
const pixels = async (p, pts) => {
  const r = await p.send('Page.captureScreenshot', { format: 'png' });
  return p.ev(async (b64, pts) => {
    const im = new Image(); im.src = 'data:image/png;base64,' + b64; await im.decode();
    const c = document.createElement('canvas'); c.width = im.width; c.height = im.height;
    const g = c.getContext('2d'); g.drawImage(im, 0, 0);
    const k = im.width / innerWidth;
    return pts.map(([x, y]) => [...g.getImageData(Math.round(x * k), Math.round(y * k), 1, 1).data].slice(0, 3));
  }, r.result.data, pts);
};
const white = px => px.length > 0 && px.every(c => c.every(v => v >= 235));

const HELP = () => {
  const q = s => document.querySelector(s);
  window.__pose = null;
  window.__poseStub = { detect: () => window.__pose };
  window.__gameAutoMs = 1e9;   // 站進框裡自己開始：先關掉，「自己開始」那一段再打開
  const md = navigator.mediaDevices, gum = md.getUserMedia.bind(md), en = md.enumerateDevices.bind(md);
  window.__gums = [];
  md.enumerateDevices = async () => { const ds = await en(); const v = ds.find(d => d.kind === 'videoinput'); return v ? [...ds, { kind: 'videoinput', deviceId: 'back', label: 'back', groupId: 'b' }] : ds; };
  md.getUserMedia = c => { const v = c && c.video && typeof c.video === 'object' ? { ...c.video } : c.video; window.__gums.push(v && v.facingMode ? v.facingMode.ideal : null); return gum({ ...c, video: v }); };
  /* 一個站著的人（點是影片的 0–1）：knee 膝蓋的角度、lift 整個人往上（跳）、jack 手舉起來腳張開 */
  window.__body = ({ knee = 175, lift = 0, jack = false, step = 0, hk = 0 } = {}, ar) => {
    const v = q('.gm video'); ar = ar || (v && v.videoWidth ? v.videoWidth / v.videoHeight : 16 / 9);
    const P = Array.from({ length: 33 }, () => ({ x: 0.5, y: 0.5, visibility: 0 }));
    const put = (i, x, y) => { P[i] = { x, y: y - lift, visibility: 0.99 }; };
    const th = knee * Math.PI / 180, L = 0.14;
    for (const [k, dx] of [[0, -0.03], [1, 0.03]]) {
      const kn = { x: 0.5 + dx, y: 0.7 };
      const up = (step === 1 && k === 0) || (step === -1 && k === 1) ? 0.05 : 0;   // 超慢跑：這一隻腳抬起來
      put(25 + k, kn.x, kn.y - up); put(27 + k, jack ? 0.5 + dx * 3.5 : kn.x, kn.y + L - up);
      if ((hk === 1 && k === 0) || (hk === -1 && k === 1)) { put(25 + k, kn.x + 0.08, kn.y - 0.16); put(27 + k, kn.x + 0.08, kn.y - 0.02); }   // 高抬腿：這一隻膝蓋抬到髖那麼高
      const hip = { x: kn.x - L * Math.sin(th) / ar, y: kn.y + L * Math.cos(th) };
      put(23 + k, hip.x, hip.y); put(11 + k, hip.x, hip.y - 0.24); put(13 + k, hip.x + dx, hip.y - (jack ? 0.32 : 0.12));
      put(15 + k, hip.x + dx * (jack ? 2.5 : 1.3), hip.y + (jack ? -0.42 : 0)); put(19 + k, P[15 + k].x, P[15 + k].y + lift);
      if (k === 0) put(0, 0.5, hip.y - 0.36);
    }
    return P;
  };
  window.__gm = () => {
    const G = window.__game, vis = e => !!e && !e.hidden && e.getClientRects().length > 0 && getComputedStyle(e).display !== 'none';
    return {
      on: !!q('.gm'), state: G && G.state, score: G && G.score, back: !!q('.gm.back'), inGame: document.body.classList.contains('in-game'),
      mirror: q('.gm-v') ? getComputedStyle(q('.gm-v')).transform : null,
      chip: vis(q('.gm-chip')) ? q('.gm-chip').textContent : null, chipOk: !!q('.gm-chip.ok'),
      foot: vis(q('.gm-foot')) ? [...q('.gm-foot').children].filter(vis).map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width), b.disabled]) : null,
      hud: vis(q('.gm-hud')), flipHud: vis(q('.gm-flip')), t: (q('.gm-t') || {}).textContent, big: vis(q('.gm-big')) ? q('.gm-big').textContent : null, cue: vis(q('.gm-cue')) ? q('.gm-cue').textContent : null,
      end: vis(q('.gm-end')) ? q('.gm-end').innerText.replace(/\s+/g, ' ').trim() : null,
      endBtns: vis(q('.gm-end')) ? [...q('.gm-end .gm-two').children].map(b => [b.textContent.trim(), Math.round(b.getBoundingClientRect().width)]) : null,
      ink: (() => { const cv = q('.gm-cv'); if (!cv || !cv.width) return 0; const d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data; let c = 0; for (let i = 3; i < d.length; i += 4 * 16) if (d[i]) c++; return c; })(),
      over: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  };
  window.__acts = () => [...S.activities.values()].filter(a => a.source === 'game');
};

module.exports = { HELP, pixels, white };

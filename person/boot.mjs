// 網頁載入時的畫面（晚上的房子，載入越多亮越多窗）：畫好、寫進 運動筆記.html 的 <body> 最前面，網頁其他部分還沒下載完就看得到。
//   node person/boot.mjs           寫進網頁
//   node person/boot.mjs --check   網頁裡的跟這裡不一樣就結束碼 1
// 改了 person/draw.mjs、pets.mjs 或 standards/poses.mjs 的深蹲也要跑。
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as D from './draw.mjs';
import { pet } from './pets.mjs';
import { GENERAL as B, POSES } from '../standards/poses.mjs';

const PAGE = fileURLToPath(new URL('../運動筆記.html', import.meta.url));
const OPEN = '<!-- boot：person/boot.mjs 寫的，不要直接改 -->\n', SHUT = '\n<!-- /boot -->\n';

/* ---------- 畫 ---------- */
const r1 = s => s.replace(/-?\d+\.\d{2,}/g, n => String(+(+n).toFixed(1)));
const put = (f, x, k) => `<g transform="translate(${x} 0) scale(${k} ${-k})">${r1(f.s)}</g>`, at = (x, k, s) => `<g transform="translate(${x} 0) scale(${k})">${s}</g>`;
const plant = '<rect x="-9" y="-18" width="18" height="18" rx="3" fill="#c0532c"/><path d="M0 -17c-2 -16 -12 -19 -15 -24c9 0 14 6 15 12c0 -10 4 -16 11 -19c2 12 -4 19 -10 31z" fill="#2f7a52"/>';
const lamp = '<path d="M0 0v-36" stroke="#7a4324" stroke-width="3"/><path d="M-11 -36l6 -18h10l6 18z" fill="#e0782f"/><rect x="-9" y="-3" width="18" height="3" rx="1.5" fill="#7a4324"/>';
const W = 96, H = 74, R = 7;
const WINS = [   // 亮的順序；裡面的東西原點在地板中間
  [52, 220, put(D.figure('squat', POSES.squat(B), B, 'f', { hold: 'goblet' }), -8, .43) + at(34, .62, plant)],
  [172, 220, at(-28, 1, lamp) + at(12, 1.15, pet('cat', 'calico'))],
  [172, 130, put(D.standing(B, 'm'), 0, .37)],
  [52, 130, at(-22, 1.15, plant) + at(20, 1.05, pet('dog', 'formosan'))],
];
const win = ([x, y, s]) => `<g transform="translate(${x} ${y})"><rect x="-4" y="-4" width="${W + 8}" height="${H + 8}" rx="10" fill="#55629f"/><rect width="${W}" height="${H}" rx="${R}" fill="#1b2550"/>`
  + `<g class="bt-on"><rect x="-4" y="-4" width="${W + 8}" height="${H + 8}" rx="10" fill="#fff6e0"/><rect width="${W}" height="${H}" rx="${R}" fill="#ffd98a"/><path d="M0 ${H - 9}h${W}v${9 - R}a${R} ${R} 0 0 1 -${R} ${R}h-${W - 2 * R}a${R} ${R} 0 0 1 -${R} -${R}z" fill="#e0a65c"/><g transform="translate(${W / 2} ${H - 3})">${s}</g></g></g>`;
const attic = '<circle cx="160" cy="70" r="21" fill="#55629f"/><circle cx="160" cy="70" r="17" fill="#1b2550"/><g class="bt-on"><circle cx="160" cy="70" r="21" fill="#fff6e0"/><circle cx="160" cy="70" r="17" fill="#ffd98a"/><g fill="#1f4fbf"><rect x="149" y="63" width="5" height="14" rx="1.8"/><rect x="153" y="67.6" width="14" height="4.8"/><rect x="166" y="63" width="5" height="14" rx="1.8"/></g></g>';
const house = `<svg class="bt-house" viewBox="0 0 320 312" aria-hidden="true"><path d="M30 104h260v202H30z" fill="#3a477f"/><path d="M160 10L10 110h300z" fill="#c0532c" stroke="#c0532c" stroke-width="12" stroke-linejoin="round"/>${WINS.map(win).join('')}${attic}<path d="M-3000 306h6320" stroke="#46539a" stroke-width="5"/></svg>`.replace(/pt-(cat|dog)/g, 'bt-$1');
const sky = `<svg class="bt-sky" aria-hidden="true"><svg x="80%" y="14%" overflow="visible"><path d="M6 -16a16 16 0 1 0 10 22a13 13 0 0 1 -10 -22z" fill="#ffe9a8"/></svg><g fill="#ffe9a8">${[[14, 12, 1.8], [30, 7, 1.5], [57, 9, 1.8], [7, 25, 1.5], [93, 27, 1.6], [45, 17, 1.3]].map(([x, y, r]) => `<circle cx="${x}%" cy="${y}%" r="${r}"/>`).join('')}</g></svg>`;

const css = `#boot { position: fixed; inset: 0; z-index: 9999; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 28px; overflow: hidden; background: linear-gradient(#141d42, #2b3566); color: #ffd98a; font: 700 17px/1.2 system-ui, sans-serif; animation: bt-in .2s .25s both; }
#boot.out { opacity: 0; pointer-events: none; transition: opacity .25s; animation: none; }
@keyframes bt-in { from { opacity: 0; } }
.bt-sky { position: absolute; inset: 0; width: 100%; height: 100%; }
.bt-house { position: relative; width: min(70vw, 320px, 46vh); overflow: visible; }
.bt-on { opacity: 0; transition: opacity .3s; } .bt-on.on { opacity: 1; }
.bt-bar { position: relative; width: min(70vw, 320px); display: flex; align-items: center; gap: 12px; font-variant-numeric: tabular-nums; }
.bt-bar > i { flex: 1; height: 10px; border-radius: 9px; overflow: hidden; background: #46539a; } .bt-bar > b { width: 2.8em; text-align: right; }
.bt-bar > i > i { display: block; height: 100%; border-radius: 9px; background: #ffd98a; transform: translateX(-100%); transition: transform .3s; }
#boot > button { position: absolute; bottom: max(2rem, env(safe-area-inset-bottom)); padding: .7em 1.5em; border: 0; border-radius: 999px; background: #ffd98a; color: #24305e; font: inherit; cursor: pointer; }
@media (max-height: 480px) { #boot { gap: 14px; } #boot > button { bottom: .6rem; right: 1rem; } }
@media (prefers-reduced-motion: reduce) { #boot, #boot.out, .bt-on, .bt-bar > i > i { animation: none; transition: none; } }`;

/* ---------- 進度 ----------
   三段：動作庫（一個檔案，下載到哪裡瀏覽器不說，這一段是照時間估的，最多走到 .6）→ 網頁自己（照已經到的字數，到 .9）→ 打開資料、畫第一頁（init 叫 bootAt）。
   只會往前，不會倒退。第一頁畫好（或開不起來、畫出說明）叫 bootDone 收掉。太久沒有動靜、或程式出錯，放一顆重新載入。 */
export const TEXT = 2.8e6;   // 動作庫後面那幾段 <script> 一共大約幾個字（多一點少一點沒關係，差太多測試會說）
const js = `(() => {
  const el = document.getElementById('boot'), bar = el.querySelector('.bt-bar > i > i'), num = el.querySelector('b'), again = el.querySelector('button'), lights = el.querySelectorAll('.bt-on'), t0 = performance.now();
  let p = 0, real = 0, moved = t0;
  const put = v => { if (v <= p) return; p = Math.min(1, v); const n = Math.round(p * 100); bar.style.transform = 'translateX(' + (n - 100) + '%)'; num.textContent = n + '%'; el.setAttribute('aria-valuenow', n); lights.forEach((g, i) => { if (p >= (i + 1) / lights.length) g.classList.add('on'); }); };
  const fact = v => { if (v > real) { real = v; moved = performance.now(); } put(v); };
  const stuck = () => { again.hidden = false; };
  const look = () => {
    const now = performance.now(), s = [...document.scripts], k = s.findIndex(x => (x.getAttribute('src') || '').endsWith('動作庫.js'));
    if (k < 0 || s.length === k + 1) put(.6 * (1 - Math.exp((t0 - now) / Math.max(600, 4 * t0))));
    else { let n = 0; for (const x of s.slice(k + 1)) for (const c of x.childNodes) n += c.length; fact(.6 + .3 * Math.min(1, n / ${TEXT})); }
    if (now - moved > 45000) stuck();
  };
  const tick = setInterval(look, 100);
  let lang = ''; try { lang = new URLSearchParams(location.search).get('lang') || localStorage.getItem('homegym-lang') || ''; } catch (e) { /* 讀不到就看瀏覽器 */ }
  const l = [lang, ...(lang ? [] : navigator.languages || [])].map(x => String(x).slice(0, 2).toLowerCase()).find(x => x === 'zh' || x === 'ja');
  again.textContent = l === 'zh' ? '重新載入' : l === 'ja' ? '再読み込み' : 'Reload';
  again.onclick = () => location.reload();
  addEventListener('error', stuck);
  document.addEventListener('DOMContentLoaded', () => { if (real < .91) stuck(); });   // 網頁收完了，最後那段程式卻沒有跑：載到一半斷線（瀏覽器會直接跳過沒收完的程式，不會報錯）
  window.bootAt = fact;
  window.bootDone = () => { window.bootDone = window.bootAt = () => {}; clearInterval(tick); removeEventListener('error', stuck); const shown = performance.now() - t0 > 250; put(1); if (!shown) { el.remove(); return; } el.classList.add('out'); setTimeout(() => el.remove(), 300); };
  el.hidden = false;
})();`;

const text = `${OPEN}<style>\n${css}\n</style>\n<div id="boot" role="progressbar" aria-label="HomeGym" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0" hidden>${sky}${house}<div class="bt-bar"><i><i></i></i><b>0%</b></div><button type="button" hidden></button></div>\n<script>\n${js}\n</script>${SHUT}`;

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const html = readFileSync(PAGE, 'utf8'), i = html.indexOf(OPEN), j = html.indexOf(SHUT, i), head = '\n<body>\n', b = html.indexOf(head) + head.length;
  if (process.argv.includes('--check')) { const same = i >= 0 && html.slice(i, j + SHUT.length) === text; console.log(same ? '網頁裡的載入畫面跟 person/boot.mjs 一樣' : '網頁裡的載入畫面不一樣：跑 node person/boot.mjs'); process.exit(same ? 0 : 1); }
  writeFileSync(PAGE, i >= 0 ? html.slice(0, i) + text + html.slice(j + SHUT.length) : html.slice(0, b) + text + html.slice(b));
  console.log(`寫好載入畫面（${Math.round(text.length / 1024)} KB）`);
}

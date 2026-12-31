// 準備兩份要測的網站（每次跑測試做一次，放在系統的暫存資料夾）：
//   SITE_DIR    直接用瀏覽器打開檔案的那一種：運動筆記.html、圖示/、示範/，和假課表 課表/（test/web/fixtures/課表）
//   DEPLOY_DIR  放上 Cloudflare 的那一份：跑 ./部署.sh --no-deploy 整理出 _site/，再複製一份
// 環境變數已經有 SITE_DIR、DEPLOY_DIR（test/web/run.mjs 會先準備好）就直接用，不再做一次。
const { execFileSync } = require('child_process'); const fs = require('fs'); const path = require('path'); const os = require('os');
const ROOT = path.resolve(__dirname, '..', '..', '..');
const sleep = ms => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);

/* 同一台電腦上好幾個測試同時準備時，_site/ 一次只讓一個人整理 */
function locked(fn) {
  const lock = path.join(os.tmpdir(), 'home-gym-site.lock');
  for (let i = 0; ; i++) {
    try { fs.mkdirSync(lock); break; } catch (e) {
      if (e.code !== 'EEXIST') throw e;
      try { if (Date.now() - fs.statSync(lock).mtimeMs > 120000) fs.rmSync(lock, { recursive: true, force: true }); } catch (e2) {}
      if (i > 1200) throw new Error('等 _site/ 等太久了');
      sleep(100);
    }
  }
  try { return fn(); } finally { fs.rmSync(lock, { recursive: true, force: true }); }
}

function prepare() {
  if (process.env.SITE_DIR && process.env.DEPLOY_DIR) return { SITE_DIR: process.env.SITE_DIR, DEPLOY_DIR: process.env.DEPLOY_DIR };
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'home-gym-site-'));
  const SITE_DIR = path.join(base, 'site'), DEPLOY_DIR = path.join(base, 'deploy');
  fs.mkdirSync(SITE_DIR, { recursive: true });
  fs.copyFileSync(path.join(ROOT, '運動筆記.html'), path.join(SITE_DIR, '運動筆記.html'));
  fs.cpSync(path.join(ROOT, '圖示'), path.join(SITE_DIR, '圖示'), { recursive: true });
  fs.cpSync(path.join(ROOT, '示範'), path.join(SITE_DIR, '示範'), { recursive: true });
  fs.cpSync(path.join(ROOT, '字型'), path.join(SITE_DIR, '字型'), { recursive: true });
  fs.cpSync(path.join(__dirname, '..', 'fixtures', '課表'), path.join(SITE_DIR, '課表'), { recursive: true });
  locked(() => {
    execFileSync(path.join(ROOT, '部署.sh'), ['--no-deploy'], { cwd: ROOT, stdio: 'ignore' });
    fs.cpSync(path.join(ROOT, '_site'), DEPLOY_DIR, { recursive: true });
  });
  process.env.SITE_DIR = SITE_DIR; process.env.DEPLOY_DIR = DEPLOY_DIR;
  return { SITE_DIR, DEPLOY_DIR };
}

/* 測試的輸出（截圖、紀錄）放哪裡：OUT_DIR，沒有的話放在暫存資料夾 */
function outDir(name) {
  const d = process.env.OUT_DIR || path.join(os.tmpdir(), 'home-gym-web-out', name || 'misc');
  fs.mkdirSync(d, { recursive: true });
  return d;
}

module.exports = { prepare, outDir, ROOT };

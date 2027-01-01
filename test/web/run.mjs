// 網頁測試：把 test/web/ 裡的每一個測試檔各開一個程序跑（無頭、靜音的 Chrome，本機的後端，假帳號），最後列出結果。
//   node test/web/run.mjs                    全部跑
//   node test/web/run.mjs --shard 2/3        分成三份，跑第二份（GitHub 上三台同時跑）
//   node test/web/run.mjs --only cf_boot,run_web
//   node test/web/run.mjs --list             只列出要跑哪些
// 其他：--concurrency N（同時跑幾個，預設 min(4, CPU 數/2)）、--timeout 秒（每個測試檔，預設 600）

// 每個測試檔拿到：SITE_DIR、DEPLOY_DIR（先準備好的兩份網站）、OUT_DIR（test/web/out/<名稱>/）、CF_PORT（各自一段 20 個埠，從 9100 開始；WEB_PORT_BASE 可以換起點）、HOME_GYM_CONFIG_DIR（暫存的）。

// 測試檔印出的每一行 PASS / FAIL 就是一項檢查；有任何 FAIL、程式沒有正常結束、或一項檢查都沒有，就算沒過（結束碼 1）。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const OUT = path.join(HERE, 'out');

/* 大約要跑幾秒（用來分成幾份時讓每份差不多久；沒列到的當 60 秒） */
const WEIGHT = {
  mob: 30, boot: 15,
  main: 240, run: 240, cf_family: 60, cf_activities: 200, cf_activities_env: 200, cf_records: 120, cf_nav: 160, cf_about: 150, cf_records17: 120, cf_cloud: 110,
  cf_bests: 100, cf_garmin: 70, cf_rooms: 90, cf_invite: 90, cf_boot: 80, cf_assign: 70, cf_coachv: 40, cf_switch: 45, cf_cnotes: 40, cf_coachlog: 45, cf_feed: 45, cf_reassign: 40, cf_live: 50, cf_reel: 40, cf_reelcut: 60, cf_reelcoach: 50, run_fs: 60, cf_clipage: 40, cf_cloudvid: 130,
  ex_tabs: 60, sys_how: 20, day_record: 12, cf_connectpage: 40, cf_prompt: 40, cf_prompt16: 40, run_web: 25, cf_pwa: 20, cf_remind: 25, cf_videos: 60, cf_tour: 90, train_rec: 60, notes: 70, cf_needs: 35, time_fmt: 40, i18n: 50, yt_video: 70, ai_plan: 90, plan_sym: 150, cf_names: 15, find_move: 10, ladder: 30, cf_endurance: 15, ironlog: 40, rest_timer: 40, cf_strava: 25, auto_count: 30, ready: 20, form_score: 30, free_log: 40, step_back: 40, past_log: 20, game: 45, game_start: 45, game_sim: 15, std: 45, person: 15,
};

const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const has = name => args.includes('--' + name);

const all = fs.readdirSync(HERE).filter(f => f.endsWith('.js') && !f.startsWith('.')).map(f => f.slice(0, -3)).sort();
let picked = all;
const only = opt('only');
if (only) {
  const want = only.split(',').map(s => s.trim()).filter(Boolean);
  const unknown = want.filter(w => !all.includes(w));
  if (unknown.length) { console.error('沒有這些測試：' + unknown.join('、')); process.exit(2); }
  picked = all.filter(s => want.includes(s));
}
const shard = opt('shard');
if (shard) {
  const m = /^(\d+)\/(\d+)$/.exec(shard);
  if (!m || +m[1] < 1 || +m[1] > +m[2]) { console.error('--shard 要寫成 2/3 這樣'); process.exit(2); }
  const k = +m[1], n = +m[2], load = Array(n).fill(0), mine = [];
  const order = picked.slice().sort((a, b) => (WEIGHT[b] || 60) - (WEIGHT[a] || 60) || a.localeCompare(b));
  for (const s of order) { let j = 0; for (let i = 1; i < n; i++) if (load[i] < load[j]) j = i; load[j] += WEIGHT[s] || 60; if (j === k - 1) mine.push(s); }
  picked = picked.filter(s => mine.includes(s));
}
if (has('list')) { console.log(picked.join('\n')); process.exit(0); }
if (!picked.length) { console.log('這一份沒有要跑的測試。'); process.exit(0); }

const conc = Math.max(1, +opt('concurrency', process.env.WEB_TEST_CONCURRENCY || Math.min(4, Math.floor(os.cpus().length / 2))));
const timeoutSec = +opt('timeout', process.env.WEB_TEST_TIMEOUT || 600);

const { prepare } = require('./lib/site.js');
const t0 = Date.now();
const dirs = prepare();
fs.mkdirSync(OUT, { recursive: true });
console.log(`要跑 ${picked.length} 個：${picked.join('、')}（同時 ${conc} 個）`);

/* 離午夜不到 3 分鐘就等過了再開始：跑到一半換日，「今天」「昨天」會中途變掉（2027-01-01 00:00 的 which_day） */
const toMidnight = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1) - d;
async function runOne(name) {
  const left = toMidnight();
  if (left < 180000) await new Promise(r => setTimeout(r, left + 1000));
  return new Promise(resolve => {
    const out = path.join(OUT, name); fs.rmSync(out, { recursive: true, force: true }); fs.mkdirSync(out, { recursive: true });
    const cfg = fs.mkdtempSync(path.join(os.tmpdir(), 'home-gym-cfg-'));
    const base = +process.env.WEB_PORT_BASE || 9100, at = base + 20 * all.indexOf(name);   // WEB_PORT_BASE：同一台電腦上兩份測試同時跑的時候，各用一段不同的埠
    const port = at + (base <= 10080 && at + 20 > 10080 ? 20 : 0);   // 10080 是瀏覽器和 fetch 不准連的埠，從那一段起往後移一段

    const env = { ...process.env, ...dirs, OUT_DIR: out, CF_PORT: String(port), HOME_GYM_CONFIG_DIR: cfg, NODE_NO_WARNINGS: '1' };
    const start = Date.now(); const chunks = [];
    const proc = spawn(process.execPath, [path.join(HERE, name + '.js')], { cwd: path.resolve(HERE, '..', '..'), env, stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stdout.on('data', d => chunks.push(d)); proc.stderr.on('data', d => chunks.push(d));
    let timedOut = false;
    const timer = setTimeout(() => { timedOut = true; try { proc.kill('SIGKILL'); } catch (e) {} }, timeoutSec * 1000);
    proc.on('close', code => {
      clearTimeout(timer);
      const text = Buffer.concat(chunks).toString('utf8');
      fs.writeFileSync(path.join(out, 'log.txt'), text);
      fs.rmSync(cfg, { recursive: true, force: true });
      const lines = text.split('\n');
      const pass = lines.filter(l => l.startsWith('PASS')).length, fails = lines.filter(l => l.startsWith('FAIL'));
      const crash = lines.filter(l => /^CRASH|^Error|^\s+at /.test(l)).slice(0, 6);
      const r = { name, code, pass, fail: fails.length, fails, crash, timedOut, sec: Math.round((Date.now() - start) / 1000) };
      r.ok = !timedOut && code === 0 && r.fail === 0 && pass > 0;
      console.log(`${r.ok ? '過了  ' : '沒過  '} ${name.padEnd(20)} ${String(pass).padStart(4)} 過 ${String(r.fail).padStart(3)} 沒過  ${r.sec} 秒${timedOut ? '（超過時間）' : code !== 0 && r.fail === 0 ? `（結束碼 ${code}）` : ''}`);
      resolve(r);
    });
  });
}

const queue = picked.slice(), results = [];
await Promise.all(Array.from({ length: Math.min(conc, queue.length) }, async () => { while (queue.length) results.push(await runOne(queue.shift())); }));
results.sort((a, b) => picked.indexOf(a.name) - picked.indexOf(b.name));

const tot = results.reduce((a, r) => ({ pass: a.pass + r.pass, fail: a.fail + r.fail }), { pass: 0, fail: 0 });
const bad = results.filter(r => !r.ok);
console.log('\n測試檔'.padEnd(22) + '過'.padStart(5) + '沒過'.padStart(5) + '秒'.padStart(6));
for (const r of results) console.log(`${r.ok ? ' ' : '✗'} ${r.name.padEnd(20)}${String(r.pass).padStart(5)}${String(r.fail).padStart(5)}${String(r.sec).padStart(6)}`);
console.log(`一共 ${tot.pass} 項過、${tot.fail} 項沒過，${results.length - bad.length}/${results.length} 個測試檔全過，${Math.round((Date.now() - t0) / 1000)} 秒`);
for (const r of bad) {
  console.log(`\n── ${r.name}${r.timedOut ? '：超過 ' + timeoutSec + ' 秒' : r.code !== 0 ? '：結束碼 ' + r.code : ''}${r.pass === 0 && r.fail === 0 ? '：一項檢查都沒有' : ''}（完整紀錄：test/web/out/${r.name}/log.txt）`);
  for (const l of r.fails.slice(0, 12)) console.log('  ' + l.slice(0, 400));
  for (const l of r.crash) console.log('  ' + l.slice(0, 300));
}
process.exit(bad.length ? 1 : 0);

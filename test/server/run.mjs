#!/usr/bin/env node
// 伺服器、存取規則、指令列工具、連接器的整套檢查（不開瀏覽器）。全部只連 127.0.0.1，帳號和資料都是假的，資料庫和設定都放在系統暫存資料夾。
//   node test/server/run.mjs                 全部跑
//   node test/server/run.mjs server cli      只跑這幾份（名字見下面的 SUITES）
//   --jobs N                                 同時跑幾份（預設 2）
// 環境變數：PORT_BASE（預設 9300；每份用 PORT_BASE + 10×順序 起的一段埠）
// 任何一項 FAIL、或某一份沒有正常結束，就以 1 結束。
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url)), ROOT = path.resolve(HERE, '..', '..');
const SUITES = [
  { name: 'server', file: 'server.js', what: '伺服器（server/dev.mjs、worker.mjs）' },
  { name: 'rules', file: 'rules.js', what: '存取規則（/api/read、/api/commit）' },
  { name: 'cli', file: 'cli.js', what: '指令列工具（cli/home-gym.mjs）' },
  { name: 'strava', file: 'strava.mjs', what: '連結 Strava（假的 Strava）' },
  { name: 'steps', file: 'steps.mjs', what: '每天的步數（iPhone 捷徑送來的）' },
  { name: 'remind', file: 'remind.mjs', what: '定時提醒（假的推送服務）' },
  { name: 'connect', file: 'connect.js', what: 'AI 連接器（OAuth、/mcp、每個工具）' },
  { name: 'workerd', file: 'workerd.js', what: '連接器在 workerd 裡（空的資料庫）' },
  { name: 'workerd-migrate', file: 'workerd.js', args: ['--migrate'], what: '連接器在 workerd 裡（先套 migrations）' },
];

const argv = process.argv.slice(2);
let jobs = 2;
const ji = argv.indexOf('--jobs');
if (ji >= 0) { jobs = Math.max(1, +argv[ji + 1] || 1); argv.splice(ji, 2); }
const unknown = argv.filter(a => !SUITES.some(s => s.name === a));
if (unknown.length) { console.error(`不認得：${unknown.join('、')}（可以用的有：${SUITES.map(s => s.name).join('、')}）`); process.exit(2); }
const chosen = SUITES.map((s, i) => ({ ...s, port: +(process.env.PORT_BASE || 9300) + 10 * i })).filter(s => !argv.length || argv.includes(s.name));

const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-server-tests-'));
const CONFIG = path.join(WORK, 'config');   // 指令列工具的登入檔：永遠不是這台電腦上真的那一份
fs.mkdirSync(CONFIG, { mode: 0o700 });

function runOne(s) {
  return new Promise(done => {
    const t0 = Date.now(); let out = '';
    const child = spawn(process.execPath, [path.join(HERE, s.file), ...(s.args || [])], {
      cwd: ROOT,
      env: { ...process.env, PORT_BASE: String(s.port), HOME_GYM_CONFIG_DIR: CONFIG, NODE_NO_WARNINGS: '1', FORCE_COLOR: '0' },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', d => { out += d; }); child.stderr.on('data', d => { out += d; });
    const limit = setTimeout(() => { out += '\n（超過 10 分鐘，停掉）'; child.kill('SIGKILL'); }, 10 * 60 * 1000);
    child.on('close', code => {
      clearTimeout(limit);
      const lines = out.split('\n');
      const pass = lines.filter(l => /^PASS\b/.test(l)).length, fails = lines.filter(l => /^FAIL\b/.test(l));
      fs.writeFileSync(path.join(WORK, s.name + '.txt'), out);
      done({ ...s, code, pass, fails, out, sec: Math.round((Date.now() - t0) / 1000) });
    });
  });
}

const results = [];
const queue = [...chosen];
await Promise.all(Array.from({ length: Math.min(jobs, queue.length) }, async () => {
  while (queue.length) {
    const s = queue.shift();
    const r = await runOne(s);
    results.push(r);
    console.log(`${r.code === 0 && !r.fails.length && r.pass ? 'ok  ' : 'FAIL'} ${r.name.padEnd(16)} ${String(r.pass).padStart(4)} 項通過 ${String(r.fails.length).padStart(3)} 項失敗  ${r.sec}s`);
  }
}));

results.sort((a, b) => chosen.indexOf(chosen.find(c => c.name === a.name)) - chosen.indexOf(chosen.find(c => c.name === b.name)));
const bad = results.filter(r => r.code !== 0 || r.fails.length || !r.pass);
console.log('\n| 檢查 | 內容 | 通過 | 失敗 | 秒 |\n|---|---|---:|---:|---:|');
for (const r of results) console.log(`| ${r.name} | ${r.what} | ${r.pass} | ${r.fails.length}${r.code !== 0 && !r.fails.length ? `（結束碼 ${r.code}）` : ''} | ${r.sec} |`);
const total = results.reduce((n, r) => n + r.pass, 0), totalFail = results.reduce((n, r) => n + r.fails.length, 0);
console.log(`\n合計 ${total} 項通過、${totalFail} 項失敗`);
for (const r of bad) {
  console.log(`\n==== ${r.name}：${r.fails.length ? '沒過的項目' : `沒有正常結束（結束碼 ${r.code}）`} ====`);
  if (r.fails.length) console.log(r.fails.join('\n'));
  console.log('---- 最後的輸出 ----\n' + r.out.split('\n').slice(-40).join('\n'));
}
if (process.env.GITHUB_STEP_SUMMARY) {
  fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, `### 伺服器和連接器的檢查\n\n| 檢查 | 內容 | 通過 | 失敗 |\n|---|---|---:|---:|\n${results.map(r => `| ${r.name} | ${r.what} | ${r.pass} | ${r.fails.length}${r.code !== 0 && !r.fails.length ? `（結束碼 ${r.code}）` : ''} |`).join('\n')}\n\n合計 ${total} 項通過、${totalFail} 項失敗\n`);
}
fs.rmSync(WORK, { recursive: true, force: true });
process.exit(bad.length ? 1 : 0);

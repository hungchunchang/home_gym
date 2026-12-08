#!/usr/bin/env node
// 運動筆記的指令列工具：登入之後，在終端機（或讓 AI 助理）讀動作、課表、訓練紀錄，新增課表、指派課表給學生。
// 它等於同一個帳號的另一台裝置：用你自己的登入，雲端的存取規則照常管著（只能改自己的、只看得到教室讓你看的人）。
// 只用 Node 內建的東西，不用安裝套件。Node 18 以上。
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fail, resolveSite, exchangeRefresh, jwtPayload, readAuth, writeAuth, clearAuth, openSession, docId, autoId } from './lib/api.mjs';
import { loadPeople, findPerson, findRoom } from './lib/people.mjs';
import { ymd, isYmd, dayKeyOf, loadStore, loadSchedule, exercisesOut, plansList, findPlan, planShow, planText, pickLogs, logOut, logTextLocal, summaryOut, summaryText } from './lib/read.mjs';

const HELP = `運動筆記 指令列工具（home-gym）

用法：home-gym <指令> [選項]

登入
  login [--site 網址] [--no-open]   用瀏覽器登入（開網頁按「允許」）；--no-open 只印出網址不自動開
  logout                            登出（刪掉這台電腦上的登入資料）
  whoami                            現在是誰登入

讀資料（預設印 JSON；加 --text 印成好讀的文字）
  people                            我的教室，和我看得到的人
  exercises [--who 誰]              動作庫
  plans list [--who 誰]             課表清單
  plans show <id 或名稱> [--who 誰] [--v1] [--text]   一份課表的內容；--v1 印成可以再匯入的格式（workout-plan/v1）
  logs [--who 誰] [--since 日期] [--until 日期] [--days N] [--all] [--text]   訓練紀錄（沒指定範圍就是最近 30 天）
  summary [--who 誰] [--weeks N] [--text]    最近幾週（預設 4 週）：每週哪幾天有運動、每個動作做了多少
  prompt [--who 誰] [--days 14]     排課表要用的說明：課表的格式、動作庫、最近的紀錄（純文字，給 AI 看的）

寫資料
  plans check <檔案 或 ->           檢查一份課表（workout-plan/v1 的 JSON）有沒有寫對，不會存
  plans add <檔案 或 -> [--date 日期[=第幾次] ...]
                                    把課表加進我的帳號（同名同週的會取代舊的）；--date 順便排到那一天
  plans assign <檔案 或 - 或 我的課表 id> --room 教室 --to 名字[,名字…|all] [--date 日期[=第幾次] ...]
                                    教練把課表指派給教室裡的學生（學生下次打開網頁就會收到）

說明
  --who 誰        名字、email 或 uid；不寫或寫 me 就是自己。只能看教室讓你看得到的人
  日期            YYYY-MM-DD
  - （一個減號）  從標準輸入讀課表
  home-gym help <指令>  看那個指令的說明和例子

例子
  home-gym login
  home-gym summary --who 媽媽 --weeks 4 --text
  home-gym prompt --who 媽媽 > 說明.txt
  home-gym plans check 下週課表.json
  home-gym plans add 下週課表.json --date 2026-12-12=1 --date 2026-12-16=2
  home-gym plans assign 下週課表.json --room 家人 --to 媽媽,爸爸 --date 2026-12-12
`;
const HELP_CMD = {
  login: `home-gym login [--site 網址] [--no-open]

用瀏覽器登入。指令會印出一個網址並幫你打開；在網頁上登入（Google 帳號）後按「允許」，這台電腦就登入好了。
登入資料存在 ~/.config/home-gym/auth.json（只有你自己讀得到）。等 5 分鐘沒有按就結束。

  --site 網址   運動筆記的網址。不寫的話看環境變數 HOME_GYM_SITE，再不然用專案資料夾裡的「雲端設定.js」
  --no-open     不自動開瀏覽器，只印出網址（自己複製去開；要在同一台電腦上的瀏覽器）
`,
  logout: `home-gym logout\n\n登出：刪掉這台電腦上的登入資料。\n`,
  whoami: `home-gym whoami\n\n印出現在登入的是誰：{ "signedIn": true, "name", "email", "uid" }。沒登入的話結束碼是 1。\n`,
  people: `home-gym people [--text]

我的教室和我看得到的人。
  rooms    每個教室：名稱、我是教練還是學生、學生能不能互相看、裡面有誰
  invites  邀請了我、我還沒加入的教室（要到網頁上按「加入」）
  people   我看得到的人（自己排第一個）：名字、email、這週有運動的天數、上次運動的日期
`,
  exercises: `home-gym exercises [--who 誰]

動作庫：每個動作的 id、名稱、訓練部位、器材、做法、提醒。排課表時同一個動作請沿用這裡的 id。
`,
  plans: `home-gym plans list [--who 誰]
home-gym plans show <id 或名稱> [--who 誰] [--v1] [--text]
home-gym plans check <檔案 或 ->
home-gym plans add <檔案 或 -> [--date 日期[=第幾次] ...]
home-gym plans assign <檔案 或 - 或 我的課表 id> --room 教室 --to 名字[,名字…|all] [--date 日期[=第幾次] ...]

list    課表清單（新的在前面）：幾次訓練、幾個動作、排在哪幾天、哪幾天做過
show    一份課表的內容。--v1 印成 workout-plan/v1（可以改一改再用 add 或 assign 放回去）
check   檢查課表的 JSON 有沒有寫對（格式見 home-gym prompt），不會存。有錯的話列出每一個錯、結束碼 1
add     加進我的帳號。課表裡新的動作會加進動作庫；同名同週的課表會取代舊的那一份。
        --date 2026-12-12      把課表排到那一天（課表只有一次訓練，或那一天的星期對得上某一次訓練的 day）
        --date 2026-12-12=2    排第 2 次訓練到那一天；可以寫好幾個 --date
        過去的日子、那天已經做完訓練的，會跳過並列在 skipped
assign  教練用：指派給教室裡已經加入的學生。學生下次打開網頁時收到，課表上會標「〈你的名字〉指派」。
        --room 教室的名稱或 id（要是你當教練的）；--to 學生的名字（逗號分開），或 all（全班）
        --date 的寫法同上：順便幫學生排到那一天

例子
  home-gym plans show 本週 --v1 > 這週.json
  cat 下週.json | home-gym plans add - --date 2026-12-12
  home-gym plans assign 下週.json --room 週六班 --to all --date 2026-12-12=1
`,
  logs: `home-gym logs [--who 誰] [--since 日期] [--until 日期] [--days N] [--all] [--text]

訓練紀錄，舊的在前面。每一筆：日期、哪份課表的哪一次訓練、每個動作計畫做多少和實際每一組做了多少、筆記。
  沒指定範圍：最近 30 天。--days N：最近 N 天；--since／--until：日期範圍；--all：全部
  --text：印成文字（一行一個動作），給人或 AI 直接讀
`,
  summary: `home-gym summary [--who 誰] [--weeks N] [--text]

最近 N 週（預設 4）的整理：每一週哪幾天有運動；每個動作做過幾次、上次是哪天、上次計畫和實際做了多少。
`,
  prompt: `home-gym prompt [--who 誰] [--days 14]

印出排課表要用的說明（純文字）：課表 JSON 的格式（workout-plan/v1）、那個人動作庫裡已有的動作（請沿用 id）、
最近 N 天（預設 14）的訓練紀錄。把它交給 AI，請它照格式產生一份課表，再用 plans check／add／assign。
`,
};

/* ---------- 讀指令的選項 ---------- */
const VALUE_FLAGS = new Set(['site', 'who', 'since', 'until', 'days', 'weeks', 'room', 'to', 'date']);
const BOOL_FLAGS = new Set(['text', 'json', 'v1', 'no-open', 'all', 'help']);
function parseArgs(argv) {
  const pos = [], flags = { date: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') { flags.help = true; continue; }
    if (a === '-' || !a.startsWith('--')) { pos.push(a); continue; }
    const eq = a.indexOf('='), k = a.slice(2, eq === -1 ? undefined : eq);
    if (BOOL_FLAGS.has(k)) { flags[k] = true; continue; }
    if (!VALUE_FLAGS.has(k)) throw fail('usage', `看不懂的選項：--${k}。用 home-gym --help 看用法。`);
    const v = eq !== -1 ? a.slice(eq + 1) : argv[++i];
    if (v == null || v === '') throw fail('usage', `--${k} 後面要接一個值。`);
    if (k === 'date') flags.date.push(v); else flags[k] = v;
  }
  return { pos, flags };
}
const out = o => process.stdout.write(JSON.stringify(o, null, 2) + '\n');
const text = t => process.stdout.write(String(t).replace(/\n*$/, '\n'));
const intFlag = (v, name, min, max) => { const n = Number(v); if (!Number.isInteger(n) || n < min || n > max) throw fail('usage', `--${name} 要是 ${min} 到 ${max} 的整數。`); return n; };
const dateFlag = (v, name) => { if (v == null) return undefined; if (!isYmd(v)) throw fail('usage', `--${name} 要寫成 YYYY-MM-DD（收到的是 ${v}）。`); return v; };

/* ---------- 登入 ---------- */
const CB_PAGE = `<!doctype html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>運動筆記 指令列登入</title>
<style>body{font-family:"PingFang TC","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f2f2ee;color:#1a2420}main{background:#fff;border:1px solid #dcdcd4;border-radius:1rem;padding:2rem 2.4rem;font-size:1.3rem;max-width:28rem;text-align:center}</style></head>
<body><main id="m" role="status">登入中…</main>
<script>
(async () => {
  const m = document.getElementById('m'), body = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);   // 網址上的登入資料馬上拿掉
  try {
    const r = await fetch('/done', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    const j = await r.json();
    m.textContent = j.ok ? '登入好了，可以關掉這個分頁' : '沒有登入成功：' + (j.error || '');
  } catch (e) { m.textContent = '沒有登入成功：連不上指令列工具（可能已經結束，或等太久了）'; }
})();
</script></body></html>`;
function openBrowser(url) {
  try {
    const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url.replace(/&/g, '^&')]] : ['xdg-open', [url]];
    const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
    p.on('error', () => {}); p.unref();
  } catch (e) { /* 開不了就請人自己複製網址 */ }
}
async function cmdLogin(flags) {
  const { site, config } = await resolveSite(flags.site);
  const state = crypto.randomBytes(16).toString('hex');
  const isLoop = a => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  let finish; const done = new Promise(res => { finish = res; });
  let port = 0;
  const server = http.createServer((req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }); res.end(body); };
    const json = (code, o) => send(code, 'application/json; charset=utf-8', JSON.stringify(o));
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!isLoop(req.socket.remoteAddress) || !hosts.includes(String(req.headers.host || ''))) { json(403, { ok: false, error: '只接受這台電腦自己的連線' }); return; }   // 只收本機的連線
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && p === '/cb') { send(200, 'text/html; charset=utf-8', CB_PAGE); return; }
    if (req.method !== 'POST' || p !== '/done') { json(404, { ok: false, error: '沒有這一頁' }); return; }
    if (req.headers.origin && !hosts.map(h => 'http://' + h).includes(req.headers.origin)) { json(403, { ok: false, error: '來源不對' }); return; }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', c => { body += c; if (body.length > 20000) req.destroy(); });
    req.on('end', async () => {
      const q = new URLSearchParams(body), st = q.get('state') || '';
      const got = Buffer.from(st), want = Buffer.from(state), same = got.length === want.length && crypto.timingSafeEqual(got, want);
      if (!same) { json(400, { ok: false, error: '這不是這一次登入的回應，請回到終端機再執行一次 home-gym login' }); return; }   // 不是這一次的：不理它，繼續等
      if (q.get('error')) { json(200, { ok: false, error: '已取消' }); finish({ code: 1, msg: '沒有登入：在網頁上取消了。' }); return; }
      const rt = q.get('rt') || '', uid = q.get('uid') || '';
      if (!rt || !uid) { json(400, { ok: false, error: '回應裡少了登入資料' }); finish({ code: 1, msg: '沒有登入：網頁傳回來的資料不完整。' }); return; }
      try {
        const t = await exchangeRefresh({ site, config, refreshToken: rt });   // 真的換一次通行證：確認這份登入資料能用，而且就是那個人的
        if (t.uid !== uid) { json(400, { ok: false, error: '登入資料和帳號對不上' }); finish({ code: 1, msg: '沒有登入：登入資料和帳號對不上。' }); return; }
        const claims = jwtPayload(t.idToken), email = String(claims.email || q.get('email') || '').toLowerCase(), name = q.get('name') || claims.name || email.split('@')[0];
        writeAuth({ site, config, uid, email, name, refreshToken: t.refreshToken, idToken: t.idToken, idTokenExp: t.exp });
        json(200, { ok: true, name });
        finish({ code: 0, msg: `已登入：${name}（${email}）` });
      } catch (e) {
        json(400, { ok: false, error: e.message });
        finish({ code: 1, msg: '沒有登入：' + e.message });
      }
    });
  });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
  port = server.address().port;
  const url = `${site}/#/cli?port=${port}&state=${state}`;
  text(`請在這台電腦的瀏覽器打開下面的網址，登入後按「允許」：\n${url}\n`);
  if (!flags['no-open']) openBrowser(url);
  const ms = Number(process.env.HOME_GYM_LOGIN_TIMEOUT_MS) || 300000;
  const timer = setTimeout(() => finish({ code: 1, msg: '等太久了，沒有登入。請再執行一次 home-gym login。' }), ms);
  const r = await done;
  clearTimeout(timer);
  await new Promise(res => setTimeout(res, 150));   // 讓瀏覽器收完最後那個回應
  server.close(); if (server.closeAllConnections) server.closeAllConnections();
  if (r.code) throw fail('login', r.msg);
  text(r.msg);
}

/* ---------- 讀資料 ---------- */
/** --who 指的是誰。自己的話不用先讀教室（省幾次連線） */
async function target(session, flags) {
  const w = String(flags.who || '').trim();
  if (!w || w.toLowerCase() === 'me' || w === '我') return { uid: session.uid, name: session.name, email: session.email, me: true };
  return findPerson(await loadPeople(session), w);
}
const whoOut = p => ({ name: p.name, email: p.email, ...(p.me ? { me: true } : {}) });
async function cmdPeople(flags) {
  const session = openSession(), ctx = await loadPeople(session), today = ymd();
  const nameOf = uid => (ctx.people.find(p => p.uid === uid) || {}).name || null;
  const weekStart = (() => { const d = new Date(); d.setDate(d.getDate() - (d.getDay() + 6) % 7); return ymd(d); })();
  const res = {
    rooms: ctx.rooms.map(r => ({ id: r.id, name: r.name, role: r.mine ? '教練' : '學生', coach: r.mine ? ctx.me.name : r.coachName, open: r.open,
      students: r.mine || r.open ? r.members.map(nameOf).filter(Boolean) : undefined, ...(r.mine ? { invited: r.invited } : {}) })),
    invites: ctx.invites.map(r => ({ name: r.name, coach: r.coachName })),
    people: ctx.people.map(p => ({ name: p.name, email: p.email, uid: p.uid, ...(p.me ? { me: true } : {}), rooms: p.rooms.map(id => (ctx.rooms.find(r => r.id === id) || {}).name).filter(Boolean),
      daysThisWeek: p.days.filter(d => d >= weekStart && d <= today).length, lastTrained: p.days.slice().sort().pop() || null })),
  };
  if (!flags.text) { out(res); return; }
  const L = ['教室'];
  if (!res.rooms.length) L.push('（還沒有教室）');
  for (const r of res.rooms) L.push(`- ${r.name}（我是${r.role}${r.role === '學生' ? `，教練：${r.coach}` : ''}；${r.open ? '大家互相看得到進度' : '只有教練看得到進度'}）${r.students && r.students.length ? '：' + r.students.join('、') : ''}${r.invited && r.invited.length ? `；還沒加入：${r.invited.join('、')}` : ''}`);
  if (res.invites.length) { L.push('', '邀請（到網頁的「教室」按加入）'); for (const r of res.invites) L.push(`- ${r.name}（教練：${r.coach}）`); }
  L.push('', '看得到的人');
  for (const p of res.people) L.push(`- ${p.name}${p.me ? '（我）' : ''} ${p.email}：這週 ${p.daysThisWeek} 天${p.lastTrained ? `，上次運動 ${p.lastTrained}` : '，還沒有紀錄'}`);
  text(L.join('\n'));
}
async function cmdExercises(flags) {
  const session = openSession(), who = await target(session, flags);
  const { records } = await loadStore(session, who.uid, 'exercises');
  const list = exercisesOut(records);
  if (!flags.text) { out({ who: whoOut(who), count: list.length, exercises: list }); return; }
  text(list.length ? list.map(e => `- ${e.id}｜${e.name}${e.bodyParts ? '｜' + e.bodyParts.join('、') : ''}`).join('\n') : '（動作庫是空的）');
}
async function loadLib() {
  try { return await import(new URL('./lib/plan-format.mjs', import.meta.url).href); }
  catch (e) {
    if (e && e.code === 'ERR_MODULE_NOT_FOUND' && /plan-format/.test(String(e.message))) throw fail('missing', '這個指令需要 cli/lib/plan-format.mjs（課表格式的那一份程式），這裡沒有這個檔案。');
    throw e;
  }
}
async function cmdPlans(pos, flags) {
  const sub = pos[0];
  if (sub === 'list') {
    const session = openSession(), who = await target(session, flags);
    const [pl, lg, sc] = await Promise.all([loadStore(session, who.uid, 'plans'), loadStore(session, who.uid, 'logs'), loadSchedule(session, who.uid)]);
    const list = plansList(pl.records, sc, lg.records);
    if (!flags.text) { out({ who: whoOut(who), count: list.length, plans: list }); return; }
    text(list.length ? list.map(p => `- ${p.id}｜${p.title}｜${p.weekOf} 那一週｜${p.sessions} 次訓練、${p.exercises} 個動作${p.assignedBy ? `｜${p.assignedBy}指派` : ''}${p.scheduled.length ? `｜排在 ${p.scheduled.join('、')}` : ''}${p.done.length ? `｜做過 ${p.done.join('、')}` : ''}`).join('\n') : '（還沒有課表）');
    return;
  }
  if (sub === 'show') {
    if (!pos[1]) throw fail('usage', '請寫要看哪一份課表：home-gym plans show <id 或名稱>');
    const session = openSession(), who = await target(session, flags);
    const [pl, ex, sc] = await Promise.all([loadStore(session, who.uid, 'plans'), loadStore(session, who.uid, 'exercises'), loadSchedule(session, who.uid)]);
    const plan = findPlan(pl.records, pos[1]);
    if (!plan) throw fail('not-found', `找不到課表「${pos[1]}」。有的課表：${pl.records.map(p => p.title).join('、') || '（沒有）'}`);
    const exMap = new Map(ex.records.map(e => [e.id, e]));
    if (flags.v1) { const lib = await loadLib(); out(lib.planToJson(plan, exMap)); return; }
    const shown = planShow(plan, exMap, sc);
    if (flags.text) text(planText(shown)); else out(shown);
    return;
  }
  if (sub === 'check' || sub === 'add' || sub === 'assign') {
    if (!pos[1]) throw fail('usage', `請寫課表的檔案（或用 - 從標準輸入讀）：home-gym plans ${sub} <檔案>`);
    const lib = await loadLib(), session = openSession(), me = session.uid, today = ymd();
    const [ex, pl] = await Promise.all([loadStore(session, me, 'exercises'), loadStore(session, me, 'plans')]);
    const exMap = new Map(ex.records.map(e => [e.id, e]));
    /* 課表從哪裡來：檔案、標準輸入，或（assign 的時候）我自己的一份課表 */
    let plan = null, v = null, w = null, lib2 = exMap;
    const own = sub === 'assign' && pos[1] !== '-' && !fs.existsSync(pos[1]) ? findPlan(pl.records, pos[1]) : null;
    if (own) plan = own;
    else {
      let src;
      try { src = fs.readFileSync(pos[1] === '-' ? 0 : pos[1], 'utf8'); }
      catch (e) { throw fail('not-found', pos[1] === '-' ? '標準輸入讀不到東西。' : `讀不到檔案 ${pos[1]}${sub === 'assign' ? '，也沒有這個 id 或名稱的課表' : ''}。`); }
      let raw;
      try { raw = lib.extractJson(src); } catch (e) { throw fail('invalid', '課表讀不懂：' + e.message); }
      v = lib.validatePlan(raw, exMap);
      if (v.errors && v.errors.length) throw fail('invalid', `課表有 ${v.errors.length} 個地方要改，沒有存。`, v.errors);
      if (sub === 'check') { out({ ok: true, warnings: v.warnings || [], plan: { title: v.plan.title, weekOf: v.plan.weekOf, sessions: v.plan.sessions.map(se => ({ title: se.title, ...(se.day ? { day: se.day } : {}), items: se.items.length })) } }); return; }
      w = lib.planWrites(v, { exercises: exMap, plans: pl.records, now: new Date() });
      plan = w.plan;
      lib2 = new Map(exMap); for (const e of [...w.exercisesNew, ...w.exercisesChanged]) lib2.set(e.id, e);
    }
    /* --date 2026-12-12 或 2026-12-12=2（第幾次訓練） */
    const days = flags.date.map(d => {
      const [date, n] = String(d).split('=');
      if (!isYmd(date)) throw fail('usage', `--date 要寫成 YYYY-MM-DD 或 YYYY-MM-DD=第幾次（收到的是 ${d}）。`);
      const count = plan.sessions.length;
      if (n != null) { const i = Number(n); if (!Number.isInteger(i) || i < 1 || i > count) throw fail('usage', `--date ${d}：這份課表有 ${count} 次訓練，= 後面要是 1 到 ${count}。`); return [date, i - 1]; }
      if (count === 1) return [date, 0];
      const hit = plan.sessions.findIndex(se => se.day === dayKeyOf(date));
      if (hit === -1) throw fail('usage', `--date ${date}：這份課表有 ${count} 次訓練（${plan.sessions.map((se, i) => `${i + 1}＝${se.title}`).join('、')}），請寫成 --date ${date}=第幾次。`);
      return [date, hit];
    });
    const doc = (rec, extra) => ({ id: rec.id, d: JSON.stringify(rec), _u: Date.now(), ...(extra || {}) });
    if (sub === 'add') {
      const writes = [];
      for (const e of [...w.exercisesNew, ...w.exercisesChanged]) {
        const m = ex.meta.get(e.id);
        writes.push({ set: `users/${me}/exercises/${docId(e.id)}`, data: doc(e, m && m.nophoto ? { nophoto: true } : null), serverTime: ['_s'] }, { delete: `users/${me}/gone/exercises_${docId(e.id)}` });
      }
      writes.push({ set: `users/${me}/plans/${docId(plan.id)}`, data: doc(plan), serverTime: ['_s'] }, { delete: `users/${me}/gone/plans_${docId(plan.id)}` });
      let sched = { scheduled: [], skipped: [] };
      if (days.length) {
        const [sc, lg] = await Promise.all([loadSchedule(session, me), loadStore(session, me, 'logs')]);
        sched = lib.scheduleWrites(sc, plan, days, { today, logs: lg.records });
        if (sched.scheduled.length) writes.push({ set: `users/${me}/kv/schedule`, data: { id: 'schedule', d: JSON.stringify(sched.schedule), _u: Date.now() }, serverTime: ['_s'] });
      }
      await session.commit(writes);
      out({ ok: true, plan: { id: plan.id, title: plan.title, weekOf: plan.weekOf, sessions: plan.sessions.map(se => se.title) }, replaced: !!w.replaced,
        exercises: { added: w.exercisesNew.map(e => e.id), updated: w.exercisesChanged.map(e => e.id) }, scheduled: sched.scheduled, skipped: sched.skipped, warnings: v.warnings || [] });
      return;
    }
    /* assign：教練指派給教室裡已經加入的學生 */
    if (!flags.to) throw fail('usage', '請用 --to 寫要給誰（名字用逗號分開，或 all）。');
    const ctx = await loadPeople(session), room = findRoom(ctx, flags.room, { onlyMine: true });
    const students = room.members.map(uid => ctx.people.find(p => p.uid === uid)).filter(Boolean);
    if (!students.length) throw fail('invalid', `「${room.name}」還沒有已經加入的學生。`);
    const want = String(flags.to).split(/[,，]/).map(x => x.trim()).filter(Boolean);
    const picked = want.some(x => x.toLowerCase() === 'all' || x === '全班') ? students : want.map(x => {
      try { return findPerson({ people: students }, x === 'me' || x === '我' ? '\u0000' : x); }
      catch (e) { throw fail(e.code, `「${room.name}」裡找不到學生「${x}」。這個教室的學生：${students.map(s => s.name).join('、')}`); }
    });
    const targets = [...new Map(picked.map(p => [p.uid, p])).values()];
    const payload = JSON.stringify({ plan: lib.planToJson(plan, lib2), days });
    if (payload.length > 300000) throw fail('invalid', '這份課表太大了，沒辦法指派。');
    const assigned = [], failed = [];
    for (const p of targets) {   // 一個人送一次（雲端的規則是一筆一筆核對的）
      try { await session.commit([{ set: `users/${p.uid}/inbox/${autoId()}`, data: { from: me, fromName: String(ctx.me.name || session.name || '').slice(0, 60), room: room.id, d: payload, _u: Date.now() }, serverTime: ['_s'] }]); assigned.push(p.name); }
      catch (e) { failed.push({ name: p.name, error: e.message }); }
    }
    if (failed.length && !assigned.length) throw fail('cloud', '沒有指派成功。', failed.map(f => `${f.name}：${f.error}`));
    out({ ok: !failed.length, room: room.name, plan: { title: plan.title, weekOf: plan.weekOf, sessions: plan.sessions.map(se => se.title) }, assigned, ...(failed.length ? { failed } : {}),
      days: days.map(([date, i]) => ({ date, session: plan.sessions[i].title })), warnings: v ? v.warnings || [] : [] });
    return;
  }
  throw fail('usage', `plans 後面要接 list、show、check、add 或 assign。用 home-gym help plans 看用法。`);
}
/** 紀錄的範圍。回傳 pickLogs 的選項 */
function logRange(flags) {
  const since = dateFlag(flags.since, 'since'), until = dateFlag(flags.until, 'until');
  const days = flags.days != null ? intFlag(flags.days, 'days', 1, 3650) : (!since && !until && !flags.all ? 30 : undefined);
  return { since, until, days: since ? undefined : days };
}
async function cmdLogs(flags) {
  const session = openSession(), who = await target(session, flags);
  const { records } = await loadStore(session, who.uid, 'logs');
  const list = pickLogs(records, logRange(flags));
  if (!flags.text) { out({ who: whoOut(who), count: list.length, logs: list.map(logOut) }); return; }
  let logText = logTextLocal;
  try { const lib = await loadLib(); if (typeof lib.logText === 'function') logText = lib.logText; } catch (e) { /* 沒有那個檔案就用這裡的寫法 */ }
  text(list.length ? list.map(l => logText(l)).join('\n') : '（這段時間沒有訓練紀錄）');
}
async function cmdSummary(flags) {
  const session = openSession(), who = await target(session, flags);
  const { records } = await loadStore(session, who.uid, 'logs');
  const s = summaryOut(records, { weeks: flags.weeks != null ? intFlag(flags.weeks, 'weeks', 1, 52) : 4 });
  if (flags.text) text(summaryText(s, who.me ? '' : who.name)); else out({ who: whoOut(who), ...s });
}
async function cmdPrompt(flags) {
  const lib = await loadLib(), session = openSession(), who = await target(session, flags);
  const days = flags.days != null ? intFlag(flags.days, 'days', 1, 365) : 14;
  const [ex, lg] = await Promise.all([loadStore(session, who.uid, 'exercises'), loadStore(session, who.uid, 'logs')]);
  text(lib.promptText({ exercises: new Map(ex.records.map(e => [e.id, e])), logs: lg.records, days, today: ymd() }));
}

/* ---------- 主程式 ---------- */
async function main(argv) {
  const { pos, flags } = parseArgs(argv);
  const cmd = pos.shift();
  if (!cmd || cmd === 'help' || flags.help) {
    const topic = cmd === 'help' ? pos[0] : cmd;
    text(topic && HELP_CMD[topic] ? HELP_CMD[topic] : HELP);
    return;
  }
  switch (cmd) {
    case 'login': return cmdLogin(flags);
    case 'logout': text(clearAuth() ? '已登出。' : '本來就沒有登入。'); return;
    case 'whoami': { const a = readAuth(); if (!a) throw fail('not-signed-in', '還沒登入。請先執行：home-gym login'); out({ signedIn: true, name: a.name || '', email: a.email || '', uid: a.uid }); return; }
    case 'people': return cmdPeople(flags);
    case 'exercises': return cmdExercises(flags);
    case 'plans': return cmdPlans(pos, flags);
    case 'logs': return cmdLogs(flags);
    case 'summary': return cmdSummary(flags);
    case 'prompt': return cmdPrompt(flags);
    default: throw fail('usage', `沒有「${cmd}」這個指令。用 home-gym --help 看有哪些指令。`);
  }
}
main(process.argv.slice(2)).then(() => { process.exitCode = process.exitCode || 0; }, e => {
  const known = e && typeof e.code === 'string' && !/^ERR_|^E[A-Z]+$/.test(e.code);
  process.stderr.write(JSON.stringify({ error: known ? e.message : `程式出錯了：${e && e.message || e}`, ...(e && e.code ? { code: e.code } : {}), ...(e && e.details ? { details: e.details } : {}) }) + '\n');
  process.exitCode = 1;
});

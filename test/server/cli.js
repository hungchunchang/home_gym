// 指令列工具（cli/home-gym.mjs）：接本機跑起來的運動筆記伺服器（server/dev.mjs，埠 PORT_BASE+1〜+3，預設 9341〜9343，資料庫是系統暫存資料夾裡的暫存檔），帳號和資料都是假的。
// 用法：node test/server/cli.js
// 不開瀏覽器（PATH 最前面放一個假的 open，只把網址記下來）、不出聲。瀏覽器在登入時該做的事，這裡直接用 HTTP 做。
const path = require('path'), fs = require('fs'), os = require('os'), http = require('http'), { spawn } = require('child_process'), { pathToFileURL } = require('url');
const REPO = path.resolve(__dirname, '..', '..');
const CLI = path.join(REPO, 'cli', 'home-gym.mjs'), LIB = path.join(REPO, 'cli', 'lib'), DEV = path.join(REPO, 'server', 'dev.mjs');
const WORK = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-cli-'));
const PB = +(process.env.PORT_BASE || 9340);
const SRV_PORT = PB + 1, PROXY_PORT = PB + 2, OTHER_PORT = PB + 3, SRV = `http://127.0.0.1:${SRV_PORT}`;
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, +(process.env.CUT || 1200)) : '')); };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const wait = ms => new Promise(r => setTimeout(r, ms));
const isTime = v => typeof v === 'number' && Math.abs(v - Date.now()) < 600000;   // 伺服器蓋的時間：毫秒數，而且就是剛剛

/* 日期：都從「這週一」算，星期幾跑都一樣 */
const pad = n => String(n).padStart(2, '0');
const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
const NOW = new Date(), TODAY = ymd(NOW), MON = addDays(NOW, -((NOW.getDay() + 6) % 7));
const D = n => ymd(addDays(MON, n)), F = n => ymd(addDays(NOW, n));
const WD = ['日', '一', '二', '三', '四', '五', '六'];
const nextDow = dow => { for (let n = 1; n <= 7; n++) if (addDays(NOW, n).getDay() === dow) return n; };

/* 伺服器：這裡直接對它講 HTTP（不經過指令列工具）。帳號用測試專用的登入（DEV_LOGIN=1 才有），拿到的是網頁那種登入（cookie）。
   沒有「管理者」這種身分：放資料、看資料，都用那份資料的主人的登入，規則照常管著 */
const A = {};   // 帳號：an、bao、ting、qi、mei、out
const post = async (p, body, cookie) => {
  const r = await fetch(SRV + p, { method: 'POST', headers: { 'content-type': 'application/json', origin: SRV, ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) });
  return { status: r.status, j: await r.json().catch(() => null), r };
};
async function account(sub, email, name) {
  const { status, j, r } = await post('/api/dev/login', { sub, email, name });
  const cookie = (r.headers.getSetCookie ? r.headers.getSetCookie() : [r.headers.get('set-cookie')]).filter(Boolean).map(c => c.split(';')[0]).join('; ');
  if (status !== 200 || !cookie) throw new Error(`account ${sub}: ${status} ${JSON.stringify(j)}`);
  const me = await (await fetch(SRV + '/api/me', { headers: { cookie } })).json();
  if (!me.user || !me.user.uid) throw new Error(`account ${sub}: /api/me ${JSON.stringify(me)}`);
  return { uid: me.user.uid, email, name, cookie, tokens: [] };
}
/** 那個人在網頁上按「允許」時，網頁做的事：幫指令列工具要一個個人通行碼 */
async function newToken(acct) {
  const { status, j } = await post('/api/tokens', { label: '指令列工具（測試）' }, acct.cookie);
  if (status !== 200 || !j || typeof j.token !== 'string') throw new Error(`token for ${acct.name}: ${status} ${JSON.stringify(j)}`);
  acct.tokens.push(j.token); acct.tokenIds = { ...acct.tokenIds, [j.token]: j.id };
  return j.token;
}
/** 那個人在網頁的「設定」把一個通行碼撤銷 */
async function revoke(acct, token) {
  const r = await fetch(`${SRV}/api/tokens/${encodeURIComponent(acct.tokenIds[token])}`, { method: 'DELETE', headers: { cookie: acct.cookie, origin: SRV, 'content-type': 'application/json' } });
  if (!r.ok) throw new Error(`revoke: ${r.status} ${await r.text()}`);
}
const ROOM_OF = { r1: 'an', r2: 'qi', r3: 'mei' };   // 每個教室的教練（放資料、看資料時用他的登入）
const ownerOf = p => { const s = p.split('/'); return s[0] === 'users' ? Object.values(A).find(x => x.uid === s[1]) : s[0] === 'rooms' ? A[ROOM_OF[s[1]]] : A.an; };
const commitAs = async (acct, writes) => { const { status, j } = await post('/api/commit', { writes }, acct.cookie); if (status !== 200) throw new Error(`seed ${status} ${JSON.stringify(j)} ← ${JSON.stringify(writes).slice(0, 300)}`); };
const readAs = async (acct, op) => { const { status, j } = await post('/api/read', { ops: [op] }, acct.cookie); if (status !== 200) throw new Error(`read ${JSON.stringify(op)}: ${status} ${JSON.stringify(j)}`); return j.results[0]; };
const put = (p, data) => commitAs(ownerOf(p), [{ set: p, data }]);
const raw = async p => { const d = await readAs(ownerOf(p), { get: p }); return d ? d.data : null; };
const rawList = async p => (await readAs(ownerOf(p), { list: p })).map(d => ({ id: d.id, f: d.data }));
const docIdT = id => encodeURIComponent(String(id)).replace(/\./g, '%2E');
const seedRec = (uid, store, rec) => put(`users/${uid}/${store}/${docIdT(rec.id)}`, { id: rec.id, d: JSON.stringify(rec), _u: Date.now() });

/* 中間人：指令列工具連到這裡，這裡記下請求再轉給伺服器（看它送了什麼、送了幾次；也能假裝伺服器回別的東西） */
function proxy(target, port) {
  const P = { log: [], mod: {} };
  P.srv = http.createServer((req, res) => {
    const chunks = [];
    req.on('data', c => chunks.push(c));
    req.on('end', async () => {
      try {
        const body = Buffer.concat(chunks).toString('utf8');
        const rec = { method: req.method, url: req.url, headers: req.headers, body };
        P.log.push(rec);
        const cut = P.mod.intercept && P.mod.intercept(rec);
        if (cut) { res.writeHead(cut.status, { 'content-type': 'application/json' }); res.end(JSON.stringify(cut.body)); return; }
        const headers = { ...req.headers }; for (const k of ['host', 'content-length', 'connection', 'transfer-encoding', 'accept-encoding']) delete headers[k];
        const r = await fetch(target + req.url, { method: req.method, headers, body: ['GET', 'HEAD'].includes(req.method) ? undefined : body });
        const text = await r.text();
        res.writeHead(r.status, { 'content-type': r.headers.get('content-type') || 'application/json' }); res.end(text);
      } catch (e) { res.writeHead(502); res.end(String(e)); }
    });
  });
  return new Promise((ok, no) => { P.srv.once('error', no); P.srv.listen(port, '127.0.0.1', () => { P.port = P.srv.address().port; ok(P); }); });
}
const rawReq = (port, { method = 'GET', p = '/cb', headers = {}, body, host = '127.0.0.1' } = {}) => new Promise((ok, no) => {
  const r = http.request({ host, port, path: p, method, headers, timeout: 3000 }, res => { let t = ''; res.on('data', c => t += c); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text: t })); });
  r.on('timeout', () => r.destroy(new Error('timeout'))); r.on('error', no); r.end(body);
});
const form = o => new URLSearchParams(o).toString();
let srvLog = '';   // 伺服器自己印的東西（出事的時候印出來看）

(async () => {
  const EXN = await import(pathToFileURL(path.join(LIB, 'exercise-names.mjs')).href);
  if (!fs.existsSync(DEV)) { console.log('還沒有 server/dev.mjs：這份測試要接著它跑，先不跑。'); process.exit(3); }
  fs.rmSync(WORK, { recursive: true, force: true });
  for (const d of ['bin', 'home', 'files', 'site']) fs.mkdirSync(path.join(WORK, d), { recursive: true });
  const OPEN_LOG = path.join(WORK, 'open.log');
  for (const opener of ['open', 'xdg-open']) fs.writeFileSync(path.join(WORK, 'bin', opener), '#!/bin/sh\nprintf \'%s\\n\' "$1" >> "$OPEN_LOG"\n', { mode: 0o755 });   // macOS 用 open，Linux（GitHub 上）用 xdg-open
  fs.writeFileSync(path.join(WORK, 'site', 'index.html'), '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>運動筆記（測試）</title></html>\n');

  /* 伺服器：全新的資料庫，開在 8821 */
  const srv = spawn(process.execPath, [DEV, '--port', String(SRV_PORT), '--site', path.join(WORK, 'site'), '--db', path.join(WORK, 'db.sqlite')], { env: { ...process.env, DEV_LOGIN: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  srv.stdout.on('data', c => { srvLog += c; }); srv.stderr.on('data', c => { srvLog += c; });
  process.on('exit', () => { try { srv.kill(); } catch (e) { /* 已經結束了 */ } });
  let up = false;
  for (let i = 0; i < 150 && !up && srv.exitCode === null; i++) { try { up = (await fetch(SRV + '/api/me')).status < 500; } catch (e) { await wait(100); } }
  if (!up) throw new Error('server/dev.mjs 沒有跑起來：\n' + srvLog);

  /* 別人的網站（不是運動筆記）：什麼都回 404 */
  const otherSrv = http.createServer((req, res) => { res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' }); res.end('<h1>not found</h1>'); });
  await new Promise((ok, no) => { otherSrv.once('error', no); otherSrv.listen(OTHER_PORT, '127.0.0.1', ok); });
  const OTHER = `http://127.0.0.1:${OTHER_PORT}`;
  const P = await proxy(SRV, PROXY_PORT), SITE = `http://127.0.0.1:${PROXY_PORT}`;   // 指令列工具眼中的「運動筆記的網址」
  const BASEENV = { PATH: path.join(WORK, 'bin') + ':' + process.env.PATH, HOME: path.join(WORK, 'home'), OPEN_LOG, LANG: 'zh_TW.UTF-8', ...(process.env.TZ ? { TZ: process.env.TZ } : {}) };   // 時區跟著測試本身（GitHub 上的機器預設是 UTC）；訊息用中文（D23：照 LANG 選語言，下面 H10 起另外測英文、日文）

  const outputs = [];   // 指令列工具印出來的每一段字，最後檢查裡面沒有不該出現的東西
  const dirOf = n => path.join(WORK, 'cfg-' + n);
  const authOf = n => { try { return JSON.parse(fs.readFileSync(path.join(dirOf(n), 'auth.json'), 'utf8')); } catch (e) { return null; } };
  const writeCfg = (n, a) => { fs.mkdirSync(dirOf(n), { recursive: true, mode: 0o700 }); fs.writeFileSync(path.join(dirOf(n), 'auth.json'), JSON.stringify(a, null, 2), { mode: 0o600 }); };
  const proc = (argv, { dir, env, input } = {}) => new Promise(ok => {
    const p = spawn(process.execPath, argv, { env: { ...BASEENV, ...(dir ? { HOME_GYM_CONFIG_DIR: dir } : {}), ...env }, stdio: ['pipe', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', c => { out += c; }); p.stderr.on('data', c => { err += c; });
    p.stdin.on('error', () => {}); p.stdin.end(input == null ? '' : input);
    p.on('close', code => { let json = null, ej = null; try { json = JSON.parse(out); } catch (e) { /* 不是 JSON */ } try { ej = JSON.parse(err); } catch (e) { /* 不是 JSON */ } ok({ code, out, err, json, ej }); });
  });
  const run = async (who, args, o = {}) => { const r = await proc([CLI, ...args], { dir: dirOf(who), ...o }); outputs.push(r.out, r.err); return r; };
  /* 直接用 lib/api.mjs（另外開一個 node）：body 是一段 async 程式，裡面有 s（openSession()）和 tryIt */
  const api = async (who, body) => {
    const code = `import { openSession, docId, autoId } from ${JSON.stringify(pathToFileURL(path.join(LIB, 'api.mjs')).href)};
const s = openSession();
const tryIt = async f => { try { return { ok: await f() }; } catch (e) { return { err: e.code || String(e), msg: e.message }; } };
const out = await (async () => { ${body} })();
process.stdout.write(JSON.stringify(out === undefined ? null : out));`;
    const r = await proc(['--input-type=module', '-e', code], { dir: dirOf(who) });
    if (r.code !== 0 || r.json === null && r.out !== 'null') throw new Error(`api(${who}) failed: ${r.err || r.out}`);
    return r.json;
  };
  function startLogin(who, { args = ['--site', SITE, '--no-open'], env = {} } = {}) {
    const p = spawn(process.execPath, [CLI, 'login', ...args], { env: { ...BASEENV, HOME_GYM_CONFIG_DIR: dirOf(who), ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
    const L = { p, out: '', err: '' };
    L.exited = new Promise(ok => p.on('close', code => { outputs.push(L.out, L.err); ok(code); }));
    L.ready = new Promise((ok, no) => {
      p.stdout.on('data', c => { L.out += c; const m = /^(\S+)\/#\/cli\?port=(\d+)&state=([0-9a-f]+)\s*$/m.exec(L.out); if (m) ok({ site: m[1], port: +m[2], state: m[3], url: m[0].trim() }); });
      L.exited.then(code => no(new Error(`login exited (${code}) before printing the link: ${L.err}`)));
    });
    L.ready.catch(() => {});
    p.stderr.on('data', c => { L.err += c; });
    return L;
  }
  const done = (port, body, headers = {}) => fetch(`http://127.0.0.1:${port}/done`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body }).then(async r => ({ status: r.status, j: await r.json().catch(() => null) }));
  /* 一次完整的登入：網頁要一個新的通行碼，交給指令列工具 */
  const login = async (who, acct) => { const L = startLogin(who); const { port, state } = await L.ready; const r = await done(port, form({ state, token: await newToken(acct), uid: acct.uid, email: acct.email, name: acct.name })); return { r, code: await L.exited, L }; };
  const commits = m => P.log.slice(m).filter(x => x.url === '/api/commit');
  const meCalls = m => P.log.slice(m).filter(x => x.url === '/api/me');

  /* ---------- 帳號和資料 ---------- */
  const an = A.an = await account('sub-an', 'an@example.com', '小安');        // 管理名單的人、週六班的教練
  const bao = A.bao = await account('sub-bao', 'bao@example.com', '阿寶');     // 週六班的學生；也在「家人」（互相看得到）
  const ting = A.ting = await account('sub-ting', 'ting@example.com', '小婷'); // 週六班：一開始只是被邀請，後面用指令加入
  const qi = A.qi = await account('sub-qi', 'qi@example.com', '小琪');         // 「家人」的教練；被邀請到週六班但沒加入
  const mei = A.mei = await account('sub-mei', 'mei@example.com', '小美');     // 「家人」的學生、晨間班的教練；跟小安沒有共同的教室
  const out = A.out = await account('sub-out', 'out@example.com', '路人');     // 不在家人名單裡（家人名單不再擋人：他是一般的使用者，只是沒有教室、沒有資料）
  await put('family/main', { owner: an.uid, emails: [an, bao, ting, qi, mei].map(x => x.email) });
  /* 教室照規則來：教練開（一開始沒有學生），學生自己加入 */
  const join = (acct, rid) => commitAs(acct, [{ update: `rooms/${rid}`, data: { members: { $arrayUnion: [acct.uid] }, invited: { $arrayRemove: [acct.email] } } }]);
  await put('rooms/r1', { name: '週六班', coach: an.uid, coachName: '小安', open: false, invited: ['bao@example.com', 'qi@example.com', 'ting@example.com'], members: [] });
  await join(bao, 'r1');
  await put('rooms/r2', { name: '家人', coach: qi.uid, coachName: '小琪', open: true, invited: ['bao@example.com', 'mei@example.com'], members: [] });
  await join(bao, 'r2'); await join(mei, 'r2');
  await put('rooms/r3', { name: '晨間班', coach: mei.uid, coachName: '小美', open: false, invited: ['an@example.com'], members: [] });
  const r1seed = await raw('rooms/r1'), r2seed = await raw('rooms/r2');
  if (!eq([r1seed.invited, r1seed.members, r2seed.invited, r2seed.members], [['qi@example.com', 'ting@example.com'], [bao.uid], [], [bao.uid, mei.uid]])) throw new Error('rooms were not seeded as expected: ' + JSON.stringify([r1seed, r2seed]));
  await put(`users/${an.uid}`, { name: '小安', email: an.email, photo: '', days: [D(-6), D(-3), D(0)] });
  await put(`users/${bao.uid}`, { name: '阿寶', email: bao.email, photo: '', days: [D(-6), D(0)] });
  await put(`users/${ting.uid}`, { name: '小婷', email: ting.email, photo: '', days: [] });
  await put(`users/${qi.uid}`, { name: '小琪', email: qi.email, photo: '', days: [D(-2)] });
  await put(`users/${mei.uid}`, { name: '小美', email: mei.email, photo: '', days: [] });
  await put(`users/${an.uid}/sees/${mei.uid}`, { room: 'r1' });   // 過期的字條：應該被清掉

  const EX = {
    squat: { id: 'chair-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], description: '坐下再站起來。', cues: ['膝蓋對準腳尖'], equipment: '椅子', primaryVideoId: null, createdAt: '2026-11-01T00:00:00.000Z' },
    push: { id: 'wall-pushup', name: '扶牆伏地挺身', bodyParts: ['胸'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: '2026-11-01T00:00:00.000Z' },
    plank: { id: 'plank', name: '棒式', bodyParts: ['核心'], description: '撐住。', cues: [], equipment: '', primaryVideoId: 'vid1', createdAt: '2026-11-01T00:00:00.000Z', catalogId: 'Plank' },
  };
  const Pn = (sets, n, o = {}) => ({ sets, reps: o.sec ? null : n, durationSec: o.sec ? n : null, perSide: !!o.perSide, weightKg: o.kg || null, restSec: 60, note: '' });
  const SETS = (vals, o = {}) => vals.map(v => ({ startedAt: '2026-12-01T01:00:00.000Z', endedAt: '2026-12-01T01:01:00.000Z', elapsedSec: 60, reps: o.sec ? null : v, durationSec: o.sec ? v : null, weightKg: o.kg || 0 }));
  const ITEM = (e, planned, sets, extra = {}) => ({ exerciseId: e.id, name: e.name, bodyParts: e.bodyParts, planned, done: sets.length > 0, skipped: false, sets, note: '', videoIds: [], ...extra });
  const LOG = (id, date, plan, si, items, extra = {}) => ({ id, planId: plan.id, sessionId: plan.sessions[si].id, planTitle: plan.title, sessionTitle: plan.sessions[si].title, date, startedAt: date + 'T01:00:00.000Z', endedAt: date + 'T01:30:00.000Z', status: 'done', note: '', cursor: null, items, ...extra });
  const p1 = { id: 'p1', title: '本週課表', weekOf: D(0), notes: '慢慢來', sessions: [
    { id: 's1', title: '下肢', day: 'sat', items: [{ exerciseId: 'chair-squat', ...Pn(3, 10) }, { exerciseId: 'plank', ...Pn(2, 20, { sec: true }) }] },
    { id: 's2', title: '上肢', day: 'wed', items: [{ exerciseId: 'wall-pushup', ...Pn(2, 8) }] }], importedAt: D(0) + 'T00:00:00.000Z' };
  const p0 = { id: 'p0', title: '上週課表', weekOf: D(-7), notes: '', sessions: [{ id: 's1', title: '全身', day: '', items: [{ exerciseId: 'chair-squat', ...Pn(2, 10, { kg: 2 }) }, { exerciseId: 'wall-pushup', ...Pn(2, 8) }] }], importedAt: D(-7) + 'T00:00:00.000Z' };
  for (const e of Object.values(EX)) await seedRec(an.uid, 'exercises', e);
  for (const p of [p1, p0]) await seedRec(an.uid, 'plans', p);
  const anLogs = [
    LOG('la1', D(0), p1, 0, [ITEM(EX.squat, Pn(3, 10), SETS([10, 10, 8]), { note: '膝蓋有點緊' }), ITEM(EX.plank, Pn(2, 20, { sec: true }), SETS([20, 15], { sec: true }))], { note: '今天精神不錯' }),
    LOG('la2', D(-3), p0, 0, [ITEM(EX.squat, Pn(2, 10, { kg: 2 }), SETS([10, 10], { kg: 2 })), ITEM(EX.push, Pn(2, 8), [], { skipped: true })]),
    LOG('la3', D(-6), p0, 0, [ITEM(EX.push, Pn(2, 8), SETS([8, 6]))]),
    LOG('la4', D(-30), p0, 0, [ITEM(EX.squat, Pn(2, 8), SETS([8]))], { backfilled: true }),
    LOG('la5', D(-1), p0, 0, [ITEM(EX.squat, Pn(2, 8), [])]),   // 開了沒做：不算
  ];
  for (const l of anLogs) await seedRec(an.uid, 'logs', l);
  await put(`users/${an.uid}/kv/schedule`, { id: 'schedule', d: JSON.stringify({ [F(20)]: { planId: 'p1', sessionId: 's1' }, [D(-3)]: { planId: 'p0', sessionId: 's1' } }), _u: Date.now() });
  await put(`users/${an.uid}/gone/exercises_new-move`, { st: 'exercises', id: 'new-move', _u: 1 });   // 以前刪過的動作：再加回來時這個記號要拿掉
  const bEx = { id: 'heel-raise', name: '踮腳尖', bodyParts: ['小腿'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: '2026-11-01T00:00:00.000Z' };
  const bp = { id: 'bp1', title: '阿寶的課表', weekOf: D(0), notes: '', sessions: [{ id: 's1', title: '小腿日', day: 'mon', items: [{ exerciseId: 'heel-raise', ...Pn(2, 12) }] }], importedAt: D(0) + 'T00:00:00.000Z' };
  await seedRec(bao.uid, 'exercises', bEx); await seedRec(bao.uid, 'plans', bp);
  await seedRec(bao.uid, 'logs', LOG('lb1', D(0), bp, 0, [ITEM(bEx, Pn(2, 12), SETS([12, 12]))]));
  await seedRec(bao.uid, 'logs', LOG('lb2', D(-6), bp, 0, [ITEM(bEx, Pn(2, 12), SETS([12, 9]), { note: '第二組沒力' })]));
  await seedRec(qi.uid, 'logs', LOG('lq1', D(-2), bp, 0, [ITEM(bEx, Pn(2, 12), SETS([12]))]));
  await seedRec(mei.uid, 'logs', LOG('lm1', D(-2), bp, 0, [ITEM(bEx, Pn(2, 12), SETS([12]))]));

  // ---------- H 說明 ----------
  let r = await run('an', []);
  check('H1 no arguments: prints the help (exit 0) with the command list and examples', r.code === 0 && /用法：home-gym <指令>/.test(r.out) && ['login', 'logout', 'whoami', 'people', 'exercises', 'plans list', 'plans show', 'logs', 'summary', 'prompt', 'plans check', 'plans add', 'plans assign'].every(c => r.out.includes('\n  ' + c)) && /例子/.test(r.out), r.out.slice(0, 200));
  const help = r.out;
  r = await run('an', ['--help']);
  check('H2 --help prints the same help', r.code === 0 && r.out === help);
  r = await run('an', ['help', 'plans']); const r2 = await run('an', ['plans', '--help']), r3 = await run('an', ['logs', '-h']);
  check('H3 per-command help: "help plans", "plans --help", "logs -h"', r.code === 0 && r.out === r2.out && /plans assign/.test(r.out) && /--date 2026-12-12=2/.test(r.out) && r3.code === 0 && /^home-gym logs /.test(r3.out) && r3.out !== help, [r.out.slice(0, 80), r3.out.slice(0, 80)]);
  r = await run('an', ['nonsense']); const u2 = await run('an', ['logs', '--bogus']), u3 = await run('an', ['logs', '--who']);
  check('H4 unknown command / unknown option / option without a value: one JSON error line on stderr, exit 1, nothing on stdout', [r, u2, u3].every(x => x.code === 1 && x.out === '' && x.ej && typeof x.ej.error === 'string' && x.ej.code === 'usage'), [r.err, u2.err, u3.err]);
  r = await run('an', ['whoami']);
  check('H5 before signing in: whoami says so and exits 1', r.code === 1 && r.ej && r.ej.code === 'not-signed-in' && /home-gym login/.test(r.ej.error), r.err);
  r = await run('an', ['logs']);
  check('H6 before signing in: a read command says to sign in first', r.code === 1 && r.ej && r.ej.code === 'not-signed-in', r.err);
  r = await proc(['--input-type=module', '-e', `import { authPath } from ${JSON.stringify(pathToFileURL(path.join(LIB, 'api.mjs')).href)}; process.stdout.write(authPath());`], {});
  check('H7 without HOME_GYM_CONFIG_DIR the sign-in file is ~/.config/home-gym/auth.json', r.out === path.join(WORK, 'home', '.config', 'home-gym', 'auth.json'), r.out);

  fs.symlinkSync(CLI, path.join(WORK, 'bin', 'home-gym'));
  r = await new Promise(ok => { const p = spawn('home-gym', ['help', 'logs'], { env: BASEENV, stdio: ['ignore', 'pipe', 'pipe'] }); let o = ''; p.stdout.on('data', c => { o += c; }); p.on('error', e => ok({ code: -1, out: String(e) })); p.on('close', code => ok({ code, out: o })); });
  check('H8 runs as a command on its own (executable, #! line, through a symlink like an installed bin)', r.code === 0 && /^home-gym logs /.test(r.out) && (fs.statSync(CLI).mode & 0o111) !== 0 && fs.readFileSync(CLI, 'utf8').startsWith('#!/usr/bin/env node\n'), r.out.slice(0, 120));
  const pkg = JSON.parse(fs.readFileSync(path.join(REPO, 'package.json'), 'utf8'));
  check('H9 package.json: private, bin home-gym → cli/home-gym.mjs, Node ≥ 18, no dependencies (the deploy tool is a devDependency only)', pkg.private === true && eq(pkg.bin, { 'home-gym': 'cli/home-gym.mjs' }) && pkg.engines.node === '>=18' && !pkg.dependencies && eq(Object.keys(pkg.devDependencies || {}), ['wrangler']), pkg);


  // ---------- H10 起：訊息的語言（D23）：--lang → LC_ALL → LC_MESSAGES → LANG（zh 是中文、ja 是日文，其他英文） ----------
  const say = async (args, env) => { const r = await proc([CLI, ...args], { dir: dirOf('nobody'), env }); outputs.push(r.out, r.err); return r; };
  const hEn = await say(['--help'], { LANG: 'en_US.UTF-8' }), hJa = await say(['--help'], { LANG: 'ja_JP.UTF-8' }), hZh = await say(['--help'], {}), hC = await say(['--help'], { LANG: 'C' }), hNone = await say(['--help'], { LANG: '' });
  const hAll = await say(['--help'], { LANG: 'zh_TW.UTF-8', LC_ALL: 'ja_JP.UTF-8' }), hMsg = await say(['--help'], { LANG: 'zh_TW.UTF-8', LC_MESSAGES: 'en_GB.UTF-8' }), hFlag = await say(['--lang', 'zh', '--help'], { LANG: 'en_US.UTF-8' }), hEq = await say(['--help', '--lang=ja'], { LANG: 'en_US.UTF-8' });
  const head = r => r.out.split('\n')[0];
  check('H10 the help follows the language: Chinese for zh_TW, Japanese for ja_JP, English for anything else (C, unset); LC_ALL comes before LC_MESSAGES before LANG, and --lang before all of them',
    head(hZh) === 'HomeGym家裡健身 指令列工具（home-gym）' && head(hEn) === 'HomeGym command-line tool (home-gym)' && head(hJa) === 'HomeGym おうちで運動 コマンドラインツール（home-gym）' && head(hC) === head(hEn) && head(hNone) === head(hEn)
    && head(hAll) === head(hJa) && head(hMsg) === head(hEn) && head(hFlag) === head(hZh) && head(hEq) === head(hJa) && [hEn, hJa, hZh].every(r => r.code === 0 && r.out.includes('--lang zh|en|ja')), [hZh, hEn, hJa, hC, hNone, hAll, hMsg, hFlag, hEq].map(head));
  /* 每個指令的說明三種語言都有，而且提到的選項一模一樣（翻譯漏了一個選項就會被抓到） */
  const TOPICS = ['login', 'logout', 'whoami', 'people', 'exercises', 'plans', 'logs', 'bests', 'activities', 'summary', 'prompt'], flagsOf = t => [...new Set(t.match(/--[a-z][a-z-]*/g) || [])].sort().join(' ');
  const helpDiff = [];
  for (const t of [null, ...TOPICS]) {
    const [z, en2, ja2] = await Promise.all(['zh', 'en', 'ja'].map(l => say([...(t ? ['help', t] : ['--help']), '--lang', l], {})));
    const ok = [en2, ja2].every(r => r.code === 0 && flagsOf(r.out) === flagsOf(z.out) && (!t || r.out.startsWith('home-gym ' + t)));
    if (!ok || !t && !flagsOf(z.out)) helpDiff.push([t, flagsOf(z.out), flagsOf(en2.out), flagsOf(ja2.out)]);
  }
  check('H11 every command\'s help exists in English and Japanese, starts with the same usage line, and names exactly the same options as the Chinese one', helpDiff.length === 0, helpDiff);
  const eEn = await say(['nosuch'], { LANG: 'en_US.UTF-8' }), eJa = await say(['nosuch'], { LANG: 'ja_JP.UTF-8' }), eZh = await say(['nosuch'], {}), eBad = await say(['--lang', 'fr', 'whoami'], { LANG: 'ja_JP.UTF-8' });
  const nsEn = await say(['plans', 'list'], { LANG: 'en_US.UTF-8' }), nsJa = await say(['plans', 'list'], { LANG: 'ja_JP.UTF-8' }), uEn = await say(['plans', 'list', '--bogus'], { LANG: 'en_US.UTF-8' });
  check('H12 errors keep their code and come in the chosen language (the JSON on stderr, exit code 1); a wrong --lang is a usage error in the environment\'s language',
    [eEn, eJa, eZh, eBad, nsEn, nsJa, uEn].every(r => r.code === 1 && r.ej) && eEn.ej.error === 'There is no command "nosuch". See home-gym --help for the commands.' && eJa.ej.error === '「nosuch」というコマンドはありません。コマンドの一覧は home-gym --help で確認してください。'
    && eZh.ej.error === '沒有「nosuch」這個指令。用 home-gym --help 看有哪些指令。' && eBad.ej.code === 'usage' && eBad.ej.error === '--lang は zh、en、ja のどれかにしてください（受け取ったのは fr です）。'
    && nsEn.ej.code === 'not-signed-in' && nsEn.ej.error === 'You are not signed in. Please run first: home-gym login' && nsJa.ej.error === 'ログインしていません。先に実行してください：home-gym login' && uEn.ej.error === 'Unknown option: --bogus. See home-gym --help for how to use it.',
    [eEn.ej, eJa.ej, eZh.ej, eBad.ej, nsEn.ej, nsJa.ej, uEn.ej]);

  // ---------- L 登入 ----------
  let pm = P.log.length;
  let L = startLogin('an');
  let info = await L.ready;
  check('L1 login prints a link to the site: <site>/#/cli?port=<port>&state=<32 hex>', info.site === SITE && /^[0-9a-f]{32}$/.test(info.state) && info.port > 1024 && info.url === `${SITE}/#/cli?port=${info.port}&state=${info.state}`, L.out);
  check('L2 before printing the link it asked the site whether it really is 運動筆記 (one GET /api/me, without any token), and --no-open opened nothing', eq(P.log.slice(pm).map(q => [q.method, q.url, q.headers.authorization || null]), [['GET', '/api/me', null]]) && !fs.existsSync(OPEN_LOG), P.log.slice(pm).map(q => [q.method, q.url]));
  let cb = await rawReq(info.port);
  check('L3 GET /cb serves the small zh-Hant page that posts the fragment to /done and wipes it from the address bar', cb.status === 200 && /text\/html/.test(cb.headers['content-type']) && cb.headers['cache-control'] === 'no-store' && /lang="zh-Hant"/.test(cb.text) && cb.text.includes('登入好了，可以關掉這個分頁') && cb.text.includes('location.hash.slice(1)') && cb.text.includes("history.replaceState") && cb.text.includes("fetch('/done'") && cb.text.includes('application/x-www-form-urlencoded'), cb.text.slice(0, 200));
  const tkAn = await newToken(an), tkBao = await newToken(bao);
  check('L2b the token the page hands over is a personal token: it starts with hgp_', /^hgp_\S{16,}$/.test(tkAn) && tkAn !== tkBao, tkAn.slice(0, 4));
  const good = () => form({ state: info.state, token: tkAn, uid: an.uid, email: an.email, name: an.name });
  let x1 = await rawReq(info.port, { headers: { host: 'evil.example' } }), x2 = await rawReq(info.port, { method: 'POST', p: '/done', headers: { host: `evil.example:${info.port}`, 'content-type': 'application/x-www-form-urlencoded' }, body: good() });
  check('L4 a request that names another host (DNS-rebinding style) is refused', x1.status === 403 && x2.status === 403 && authOf('an') === null, [x1.status, x2.status]);
  let d1 = await done(info.port, good(), { origin: 'https://evil.example' });
  check('L5 a POST from another web page (foreign Origin) is refused even with the right state', d1.status === 403 && authOf('an') === null, d1);
  pm = P.log.length;
  d1 = await done(info.port, form({ state: '0'.repeat(32), token: tkAn, uid: an.uid, email: an.email, name: an.name })); const d2 = await done(info.port, form({ token: tkAn, uid: an.uid }));
  const d3 = await done(info.port, form({ state: '錯'.repeat(32), token: tkAn, uid: an.uid }));
  await wait(300);
  check('L6 wrong or missing state: 400, nothing saved, the token is not even tried, and the CLI keeps waiting', d1.status === 400 && d2.status === 400 && d3.status === 400 && d1.j && d1.j.ok === false && authOf('an') === null && L.p.exitCode === null && P.log.length === pm, [d1, d2, L.p.exitCode]);
  x1 = await rawReq(info.port, { p: '/other' }); x2 = await rawReq(info.port, { method: 'GET', p: '/done' });
  check('L7 other paths: 404', x1.status === 404 && x2.status === 404, [x1.status, x2.status]);
  const lan = Object.values(os.networkInterfaces()).flat().find(i => i && i.family === 'IPv4' && !i.internal);
  if (lan) { const e = await rawReq(info.port, { host: lan.address }).then(x => 'answered ' + x.status, e => e.code || e.message); check('L8 the login listener is on the loopback address only (not reachable through the LAN address)', e === 'ECONNREFUSED', e); }
  else check('L8 (no LAN address on this machine: loopback-only not checked from outside)', true);
  d1 = await done(info.port, form({ state: info.state, token: tkBao, uid: an.uid, email: an.email, name: an.name }));
  let code = await L.exited;
  check('L9 a token that belongs to a different account than the uid it came with: refused, exit 1, nothing saved', d1.status === 400 && d1.j.ok === false && code === 1 && authOf('an') === null && /對不上/.test(L.err), [d1, code, L.err]);

  L = startLogin('an'); info = await L.ready;
  d1 = await done(info.port, form({ state: info.state, error: 'denied' })); code = await L.exited;
  check('L10 the person pressed "不允許" on the page: exit 1, nothing saved', d1.status === 200 && d1.j.ok === false && code === 1 && authOf('an') === null && /取消/.test(L.err), [d1, code, L.err]);
  L = startLogin('an'); info = await L.ready;
  d1 = await done(info.port, form({ state: info.state, token: 'hgp_' + 'x'.repeat(40), uid: an.uid })); code = await L.exited;
  check('L11 a token the site does not know: exit 1, nothing saved', d1.status === 400 && code === 1 && authOf('an') === null && /不能用/.test(L.err), [d1, code, L.err]);
  L = startLogin('an'); info = await L.ready;
  d1 = await done(info.port, form({ state: info.state, uid: an.uid })); code = await L.exited;
  L = startLogin('an'); info = await L.ready; pm = P.log.length;
  const d4 = await done(info.port, form({ state: info.state, token: 'garbage', uid: an.uid })), code4 = await L.exited;
  check('L12 right state but no token in the reply, or something that is not a personal token (never sent to the site): exit 1, nothing saved', d1.status === 400 && code === 1 && d4.status === 400 && code4 === 1 && P.log.length === pm && authOf('an') === null, [d1, code, d4, code4]);
  L = startLogin('an', { env: { HOME_GYM_LOGIN_TIMEOUT_MS: '500' } }); info = await L.ready; code = await L.exited;
  check('L13 nobody answers before the time limit: exit 1', code === 1 && /等太久/.test(L.err) && authOf('an') === null, L.err);

  pm = P.log.length;
  L = startLogin('an'); info = await L.ready;
  d1 = await done(info.port, good()); code = await L.exited;
  let au = authOf('an');
  check('L14 the real thing: /done answers ok, the CLI exits 0 and says who is signed in', d1.status === 200 && d1.j.ok === true && d1.j.name === '小安' && code === 0 && L.out.includes('已登入：小安（an@example.com）'), [d1, code, L.out, L.err]);
  check('L15 auth.json holds exactly site, uid, email, name and the personal token', !!au && eq(Object.keys(au).sort(), ['email', 'name', 'site', 'token', 'uid']) && au.site === SITE && au.uid === an.uid && au.email === an.email && au.name === '小安' && au.token === tkAn, au && Object.keys(au));
  const mode = f => (fs.statSync(f).mode & 0o777).toString(8);
  check('L16 auth.json is readable by the owner only (600) inside a private folder (700)', mode(path.join(dirOf('an'), 'auth.json')) === '600' && mode(dirOf('an')) === '700' && eq(fs.readdirSync(dirOf('an')), ['auth.json']), [mode(path.join(dirOf('an'), 'auth.json')), mode(dirOf('an')), fs.readdirSync(dirOf('an'))]);
  let tk = P.log.slice(pm);
  check('L17 login checked the token exactly once, by asking the site who it belongs to (GET /api/me with it as the Bearer token), and asked the site nothing else', tk.length === 2 && tk.every(q => q.method === 'GET' && q.url === '/api/me') && !tk[0].headers.authorization && tk[1].headers.authorization === 'Bearer ' + tkAn, tk.map(t => [t.method, t.url, !!t.headers.authorization]));
  r = await run('an', ['whoami']);
  check('L18 whoami', r.code === 0 && eq(r.json, { signedIn: true, name: '小安', email: 'an@example.com', uid: an.uid }), r.out);

  L = startLogin('scratch', { args: ['--site', SITE + '/'] }); info = await L.ready;
  for (let i = 0; i < 30 && !fs.existsSync(OPEN_LOG); i++) await wait(100);
  const opened = fs.existsSync(OPEN_LOG) ? fs.readFileSync(OPEN_LOG, 'utf8').trim() : '';
  d1 = await done(info.port, form({ state: info.state, error: 'denied' })); await L.exited;
  check('L19 without --no-open the link is also handed to the system browser opener (a stand-in here), and a trailing slash on --site is fine', opened === info.url && info.site === SITE, [opened, info.url]);
  r = await run('scratch', ['login', '--site', OTHER, '--no-open']);
  check('L20 an address that is not this site (some other web server): clear error before any link is printed, exit 1', r.code === 1 && r.out === '' && r.ej && r.ej.code === 'bad-config' && /不是 HomeGym家裡健身/.test(r.ej.error), r.err);
  r = await run('scratch', ['login', '--site', 'not-a-url', '--no-open']); const ls2 = await run('scratch', ['login', '--site', 'http://notes.example', '--no-open']);
  check('L21 --site that is not a web address, or plain http:// to another machine (the token would travel unencrypted): clear error, exit 1', r.code === 1 && r.ej && r.ej.code === 'bad-config' && ls2.code === 1 && ls2.out === '' && ls2.ej && ls2.ej.code === 'bad-config' && /https:\/\//.test(ls2.ej.error), [r.err, ls2.err]);
  L = startLogin('scratch', { args: ['--no-open'], env: { HOME_GYM_SITE: SITE } }); info = await L.ready;
  d1 = await done(info.port, form({ state: info.state, token: await newToken(qi), uid: qi.uid, email: qi.email, name: qi.name })); code = await L.exited;
  check('L22 HOME_GYM_SITE: signs in without --site', code === 0 && info.site === SITE && authOf('scratch').uid === qi.uid, [code, L.err]);
  L = startLogin('scratch', { args: ['--no-open'] }); info = await L.ready;
  d1 = await done(info.port, form({ state: info.state, error: 'denied' })); code = await L.exited;
  r = await run('nobody', ['login', '--no-open']);
  check('L23 with neither --site nor HOME_GYM_SITE, the address saved by the last sign-in is used (and a cancelled sign-in leaves the saved one alone); with nothing saved: clear error, exit 1', info.site === SITE && code === 1 && authOf('scratch').uid === qi.uid && r.code === 1 && r.out === '' && r.ej && r.ej.code === 'bad-config' && /--site/.test(r.ej.error), [info.site, code, r.err]);
  pm = P.log.length;
  r = await run('scratch', ['logout']); const lo2 = await run('scratch', ['whoami']), lo3 = await run('scratch', ['logout']);
  check('L24 logout deletes the sign-in file (without calling the site) and says where the token can be revoked; whoami then fails; logging out twice is harmless', r.code === 0 && /已登出/.test(r.out) && /撤銷/.test(r.out) && !fs.existsSync(path.join(dirOf('scratch'), 'auth.json')) && lo2.code === 1 && lo3.code === 0 && /沒有登入/.test(lo3.out) && P.log.length === pm, [r.out, lo2.err, lo3.out]);
  for (const n of ['bao', 'ting', 'qi', 'mei', 'out']) { const x = await login(n, A[n]); if (x.code !== 0) throw new Error('login ' + n + ': ' + x.L.err); }
  check('L25 five more people signed in, each in their own folder', ['bao', 'ting', 'qi', 'mei', 'out'].every(n => authOf(n).uid === A[n].uid));

  // ---------- T 通行碼 ----------
  let fm = P.log.length;
  r = await run('an', ['exercises']);
  check('T1 a command talks only to the site\'s /api/read and /api/commit, every request carrying the stored token as a Bearer token; the sign-in file is left as it was', r.code === 0 && P.log.length > fm && P.log.slice(fm).every(q => q.method === 'POST' && /^\/api\/(read|commit)$/.test(q.url) && q.headers.authorization === 'Bearer ' + au.token && !q.headers.cookie) && eq(authOf('an'), au), [r.err, P.log.slice(fm).map(q => q.url)]);
  const tkDead = await newToken(an);
  writeCfg('dead', { ...au, token: tkDead }); writeCfg('fake', { ...au, token: 'hgp_' + 'z'.repeat(40) });
  const alive = await run('dead', ['exercises']);
  await revoke(an, tkDead);
  r = await run('dead', ['exercises']); const dd2 = await run('fake', ['exercises']), dd3 = await run('an', ['exercises']);
  check('T7 a token that was revoked on the site (it worked until then), or one the site never issued: "sign in again", exit 1; the other tokens of the same account keep working', alive.code === 0 && alive.json.count === 3 && [r, dd2].every(x => x.code === 1 && x.out === '' && x.ej && x.ej.code === 'not-signed-in' && /home-gym login/.test(x.ej.error)) && dd3.code === 0, [alive.err, r.err, dd2.err, dd3.err]);
  writeCfg('offline', { ...au, site: 'http://127.0.0.1:1' });
  r = await run('offline', ['exercises']);
  check('T8 cloud unreachable: a plain network error, exit 1', r.code === 1 && r.ej && r.ej.code === 'network', r.err);
  writeCfg('old', { site: 'https://old.example', config: { apiKey: 'old-key', projectId: 'old-project' }, uid: an.uid, email: an.email, name: '小安', refreshToken: 'old-refresh-token', idToken: 'a.b.c', idTokenExp: Date.now() + 3600000 });
  r = await run('old', ['whoami']); const od2 = await run('old', ['logs']), od3 = await run('old', ['login', '--no-open']), od4 = await run('old', ['logout']);
  check('T9 a sign-in file from before the move (the old kind, with a refresh token) counts as not signed in: says to run "home-gym login --site …" again, its old address is not reused, and logout removes it', [r, od2].every(x => x.code === 1 && x.out === '' && x.ej && x.ej.code === 'not-signed-in' && /home-gym login --site/.test(x.ej.error)) && od3.code === 1 && od3.ej && od3.ej.code === 'bad-config' && od4.code === 0 && /已登出/.test(od4.out) && !fs.existsSync(path.join(dirOf('old'), 'auth.json')), [r.err, od2.err, od3.err, od4.out]);

  // ---------- A lib/api.mjs ----------
  fm = P.log.length;
  let a = await api('an', `
    const id = 'a.b 腿/1', p = 'users/' + s.uid + '/exercises/' + docId(id), before = Date.now();
    const data = { id, d: JSON.stringify({ id, name: '測' }), _u: before, f: 1.5, big: 9007199254740991, neg: -3, zero: 0, t: true, n: null, arr: [1, 'x', { k: [2.5] }, null, false], m: { a: { b: '深' } }, empty: [], em: {}, und: undefined };
    const w = await s.commit([{ set: p, data, serverTime: ['_s'] }]);
    return { p, before, w, got: await s.getDoc(p), did: docId(id), auto: [autoId(), autoId()], keys: Object.keys(s).sort(), who: [s.uid, s.email, s.name, s.site] };`);
  const DID = 'a%2Eb%20%E8%85%BF%2F1';
  let f = await raw(`users/${an.uid}/exercises/${DID}`);
  const WANT = { id: 'a.b 腿/1', d: JSON.stringify({ id: 'a.b 腿/1', name: '測' }), f: 1.5, big: 9007199254740991, neg: -3, zero: 0, t: true, n: null, arr: [1, 'x', { k: [2.5] }, null, false], m: { a: { b: '深' } }, empty: [], em: {} };
  const sameDoc = (x, want) => !!x && eq(Object.keys(x).sort(), Object.keys(want).sort()) && Object.keys(want).every(k => eq(x[k], want[k]));
  check('A1 openSession() gives uid, email, name, site, today() and getDoc / listDocs / query / commit', eq(a.keys, ['commit', 'email', 'getDoc', 'listDocs', 'name', 'query', 'site', 'today', 'uid']) && eq(a.who, [an.uid, an.email, '小安', SITE]), a.keys);
  check('A2 docId() matches the web page (dots and slashes escaped) and the document really is stored under that name', a.did === DID && !!f && f.id === 'a.b 腿/1', [a.did, f && Object.keys(f)]);
  check('A3 commit with server time: _s is the server\'s own time (milliseconds), _u stays the number the client sent', !!f && isTime(f._s) && f._u === a.before && eq(a.w, { written: 1 }), f && [f._s, f._u, a.w]);
  check('A4 values are stored as what they are (whole number / fraction / boolean / null / array / nested map; undefined left out)', sameDoc(f, { ...WANT, _u: a.before, _s: f && f._s }) && !('und' in f), f);
  check('A5 …and come back the same through the CLI (server time as a number)', sameDoc(a.got, { ...WANT, _u: a.before, _s: f && f._s }) && isTime(a.got._s), a.got);
  check('A6 autoId(): 20 letters and digits, different each time', a.auto.every(x => /^[A-Za-z0-9]{20}$/.test(x)) && a.auto[0] !== a.auto[1], a.auto);
  a = await api('an', `
    const p = ${JSON.stringify(`users/${an.uid}/exercises/${DID}`)};
    await s.commit([{ update: p, data: { f: 2, 'weird key': 'x' }, serverTime: ['_s2'] }]);
    const got = await s.getDoc(p);
    const missing = await tryIt(() => s.commit([{ update: 'users/' + s.uid + '/exercises/nope', data: { f: 1 } }]));
    const nope = await s.getDoc('users/' + s.uid + '/exercises/nope');
    await s.commit([{ delete: p }]);
    return { got, missing, nope, after: await s.getDoc(p) };`);
  check('A7 update changes only the named fields (odd field names too), adds its own server time, and leaves the rest', a.got.f === 2 && a.got['weird key'] === 'x' && a.got.t === true && a.got.big === 9007199254740991 && isTime(a.got._s2) && a.got._s === f._s, a.got);
  check('A8 update of a document that does not exist is an error (not-found) and creates nothing; delete removes; getDoc of a missing document is null', a.missing.err === 'not-found' && a.nope === null && a.after === null, a);
  a = await api('ting', `
    const before = await s.query('rooms', 'invited', 'array-contains', s.email);
    await s.commit([{ update: 'rooms/r1', data: {}, arrayUnion: { members: [s.uid] }, arrayRemove: { invited: [s.email] }, serverTime: ['_s'] }]);
    return { before: before.map(d => d.id), mine: (await s.query('rooms', 'members', 'array-contains', s.uid)).map(d => ({ id: d.id, data: d.data })) };`);
  f = await raw('rooms/r1');
  check('A9 arrayUnion / arrayRemove in one write: an invited person joins a classroom the way the page does (rules accept it)', eq(a.before, ['r1']) && a.mine.length === 1 && a.mine[0].id === 'r1' && eq(a.mine[0].data.members, [bao.uid, ting.uid]) && eq(a.mine[0].data.invited, ['qi@example.com']) && a.mine[0].data.name === '週六班' && isTime(f._s), a);
  a = await api('an', `
    const mine = await s.query('rooms', 'coach', '==', s.uid);
    const sub = await s.query('users/' + s.uid + '/logs', 'id', '==', 'la1');
    const badOp = await tryIt(() => s.query('rooms', 'coach', '<', s.uid));
    return { mine: mine.map(d => [d.id, d.data.name, d.data.open]), sub: sub.map(d => d.id), badOp: badOp.err, logs: (await s.listDocs('users/' + s.uid + '/logs')).map(d => d.id).sort() };`);
  check('A10 query: == on a top-level collection, on a sub-collection, and an unsupported operator is refused locally', eq(a.mine, [['r1', '週六班', false]]) && eq(a.sub, ['la1']) && a.badOp === 'invalid' && eq(a.logs, ['la1', 'la2', 'la3', 'la4', 'la5']), a);
  fm = P.log.length;
  a = await api('an', `
    const base = 'users/' + s.uid + '/gone/';
    const w = await s.commit(Array.from({ length: 650 }, (_, i) => ({ set: base + 'pg-' + String(i).padStart(3, '0'), data: { st: 'x', id: 'pg' + i, _u: i }, serverTime: ['_s'] })));
    const all = await s.listDocs('users/' + s.uid + '/gone');
    const ids = all.map(d => d.id).filter(x => x.startsWith('pg-'));
    const sample = all.find(d => d.id === 'pg-649');
    await s.commit(ids.map(id => ({ delete: base + id })));
    return { w, n: ids.length, uniq: new Set(ids).size, sample, left: (await s.listDocs('users/' + s.uid + '/gone')).map(d => d.id) };`);
  const lists = P.log.slice(fm).filter(q => q.url === '/api/read' && JSON.parse(q.body).ops[0].list === `users/${an.uid}/gone`);
  check('A11 listDocs brings back every document of a big collection: all 650, each one once, with its fields', a.n === 650 && a.uniq === 650 && a.sample.data._u === 649 && isTime(a.sample.data._s) && lists.length === 2, [a.n, a.uniq, lists.length]);
  const SPLIT = [...Array(10).fill(60), 50];
  check('A12 commit splits a big batch at 60 writes, the most the site takes at once (650 → ten of 60 and one of 50), and reports how many it wrote', a.w.written === 650 && eq(commits(fm).map(q => JSON.parse(q.body).writes.length), [...SPLIT, ...SPLIT]) && eq(a.left, ['exercises_new-move']), [a.w, commits(fm).map(q => JSON.parse(q.body).writes.length), a.left]);
  a = await api('an', `
    const o = {}, me = s.uid, MEI = ${JSON.stringify(mei.uid)}, BAO = ${JSON.stringify(bao.uid)}, QI = ${JSON.stringify(qi.uid)};
    o.profile = (await tryIt(() => s.getDoc('users/' + MEI))).err;
    o.logs = (await tryIt(() => s.listDocs('users/' + MEI + '/logs'))).err;
    await s.commit([{ set: 'users/' + me + '/sees/' + MEI, data: { room: 'r1' } }]);
    o.withNote = (await tryIt(() => s.listDocs('users/' + MEI + '/logs'))).err;
    await s.commit([{ set: 'users/' + me + '/sees/' + MEI, data: { room: 'r2' } }]);
    o.otherRoom = (await tryIt(() => s.listDocs('users/' + MEI + '/logs'))).err;
    o.allUsers = (await tryIt(() => s.listDocs('users'))).err;
    o.allRooms = (await tryIt(() => s.listDocs('rooms'))).err;
    o.otherRoomDoc = (await tryIt(() => s.getDoc('rooms/r2'))).err;
    o.writeStudent = (await tryIt(() => s.commit([{ set: 'users/' + BAO + '/logs/x', data: { id: 'x', d: '{}', _u: 1 } }]))).err;
    o.atomic = (await tryIt(() => s.commit([{ set: 'users/' + me + '/gone/atomic', data: { st: 'x', id: 'a', _u: 1 } }, { set: 'users/' + BAO + '/logs/x', data: { id: 'x', d: '{}', _u: 1 } }]))).err;
    o.atomicLeft = await s.getDoc('users/' + me + '/gone/atomic');
    o.inboxNotJoined = (await tryIt(() => s.commit([{ set: 'users/' + QI + '/inbox/' + autoId(), data: { from: me, fromName: '小安', room: 'r1', d: '{}', _u: 1 }, serverTime: ['_s'] }]))).err;
    o.badPath = await tryIt(() => s.commit([{ set: 'users', data: { a: 1 } }]));
    return o;`);
  check('A13 the rules still decide: someone I share no classroom with is closed to me, even with a made-up pointer; no listing of everyone or of all classrooms; cannot write a student\'s data', a.profile === 'permission-denied' && a.logs === 'permission-denied' && a.withNote === 'permission-denied' && a.otherRoom === 'permission-denied' && a.allUsers === 'permission-denied' && a.allRooms === 'permission-denied' && a.otherRoomDoc === 'permission-denied' && a.writeStudent === 'permission-denied' && a.inboxNotJoined === 'permission-denied', a);
  check('A14 one commit is all-or-nothing: a refused write takes the allowed one down with it', a.atomic === 'permission-denied' && a.atomicLeft === null, [a.atomic, a.atomicLeft]);
  check('A15 a request the cloud rejects as malformed: an error that is not "no permission", and the message does not carry the token', !!a.badPath.err && a.badPath.err !== 'permission-denied' && !a.badPath.msg.includes(au.token) && !/hgp_/.test(a.badPath.msg), a.badPath);

  // ---------- P 教室和看得到的人 ----------
  fm = P.log.length;
  r = await run('an', ['people']);
  let pj = r.json || {};
  check('P1 people (coach): my classroom with its joined students and pending invitations', r.code === 0 && eq(pj.rooms, [{ id: 'r1', name: '週六班', role: '教練', coach: '小安', open: false, students: ['阿寶', '小婷'], invited: ['qi@example.com'] }]), r.out || r.err);
  check('P2 people: an invitation I have not answered is listed', eq(pj.invites, [{ name: '晨間班', coach: '小美' }]), pj.invites);
  const byName = n => (pj.people || []).find(p => p.name === n);
  check('P3 people: myself first, then the students I coach, with this week\'s days and the last day trained — and nobody else', pj.people && pj.people.length === 3 && pj.people[0].me === true && pj.people[0].name === '小安' && pj.people[0].daysThisWeek === 1 && pj.people[0].lastTrained === D(0) && eq(byName('阿寶'), { name: '阿寶', email: 'bao@example.com', uid: bao.uid, rooms: ['週六班'], daysThisWeek: 1, lastTrained: D(0) }) && eq(byName('小婷'), { name: '小婷', email: 'ting@example.com', uid: ting.uid, rooms: ['週六班'], daysThisWeek: 0, lastTrained: null }), pj.people);
  let sees = await rawList(`users/${an.uid}/sees`);
  check('P4 the "who I see, through which classroom" notes are brought in step (two written, the stale one removed) in one commit', eq(sees.map(d => [d.id, d.f.room]).sort(), [[bao.uid, 'r1'], [ting.uid, 'r1']].sort()) && commits(fm).length === 1 && JSON.parse(commits(fm)[0].body).writes.length === 3, [sees.map(d => d.id), commits(fm).length]);
  const roomQs = P.log.slice(fm).filter(q => q.url === '/api/read').map(q => JSON.parse(q.body).ops[0]).filter(o => o.list === 'rooms').map(o => o.where.map(w => w[0] + ' ' + w[1]).join(' & ')).sort();
  check('P5 classrooms are read with exactly the three queries the rules allow', eq(roomQs, ['coach ==', 'invited array-contains', 'members array-contains']), roomQs);
  fm = P.log.length;
  r = await run('an', ['people', '--text']);
  check('P6 people --text; a second run writes nothing', r.code === 0 && r.out.includes('- 週六班（我是教練；只有教練看得到進度）：阿寶、小婷；還沒加入：qi@example.com') && r.out.includes('- 晨間班（教練：小美）') && r.out.includes(`- 小安（我） an@example.com：這週 1 天，上次運動 ${D(0)}`) && r.out.includes('- 小婷 ting@example.com：這週 0 天，還沒有紀錄') && commits(fm).length === 0, r.out || r.err);
  r = await run('bao', ['people']); pj = r.json || {};
  check('P7 people (student): a closed classroom shows only its coach\'s name; an open one shows everyone in it', r.code === 0 && eq(pj.rooms, [{ id: 'r2', name: '家人', role: '學生', coach: '小琪', open: true, students: ['阿寶', '小美'] }, { id: 'r1', name: '週六班', role: '學生', coach: '小安', open: false }].sort((x, y) => x.name.localeCompare(y.name, 'zh-Hant'))) && eq(pj.people.map(p => p.name).sort(), ['小琪', '小美', '阿寶'].sort()) && pj.people[0].name === '阿寶' && !pj.people.some(p => p.name === '小安' || p.name === '小婷'), r.out || r.err);
  r = await run('qi', ['people']); pj = r.json || {};
  check('P8 people (coach of an open classroom, invited elsewhere)', r.code === 0 && pj.rooms.length === 1 && pj.rooms[0].role === '教練' && eq(pj.rooms[0].students, ['阿寶', '小美']) && eq(pj.invites, [{ name: '週六班', coach: '小安' }]), r.out || r.err);
  r = await run('out', ['people']); pj = r.json || {};
  check('P9 someone who is not on the family list is an ordinary user: people works and shows no classrooms and no invitations', r.code === 0 && pj.rooms && pj.rooms.length === 0 && (pj.invites || []).length === 0, r.out || r.err);

  // ---------- R 讀資料：自己 ----------
  r = await run('an', ['exercises']);
  const KEY = n => EXN.rowOfName(n).key;   // 同義詞表的那一列（名稱在表裡的動作，清單上帶著它的 key）
  check('R1 exercises: my library sorted by name, without photo/video fields and without empty fields; an exercise whose name is in the shared table carries its key', r.code === 0 && eq(r.json.who, { name: '小安', email: 'an@example.com', me: true }) && r.json.count === 3 && eq(r.json.exercises.map(e => e.id).sort(), ['chair-squat', 'plank', 'wall-pushup']) && eq(r.json.exercises.find(e => e.id === 'chair-squat'), { id: 'chair-squat', name: '椅子深蹲', key: KEY('椅子深蹲'), bodyParts: ['大腿前側', '臀部'], equipment: '椅子', description: '坐下再站起來。', cues: ['膝蓋對準腳尖'] }) && eq(r.json.exercises.find(e => e.id === 'wall-pushup'), { id: 'wall-pushup', name: '扶牆伏地挺身', key: KEY('扶牆伏地挺身'), bodyParts: ['胸'] }) && r.json.exercises.find(e => e.id === 'plank').catalogId === 'Plank' && !r.out.includes('primaryVideoId'), r.out || r.err);
  r = await run('an', ['exercises', '--text']);
  check('R2 exercises --text: one line each (id｜name｜body parts)', r.code === 0 && r.out.trim().split('\n').length === 3 && r.out.includes('- chair-squat｜椅子深蹲｜大腿前側、臀部'), r.out || r.err);
  r = await run('an', ['plans', 'list']);
  check('R3 plans list: newest first, with counts, upcoming dates and days done', r.code === 0 && r.json.count === 2 && eq(r.json.plans, [{ id: 'p1', title: '本週課表', weekOf: D(0), sessions: 2, exercises: 3, scheduled: [F(20)], done: [D(0)] }, { id: 'p0', title: '上週課表', weekOf: D(-7), sessions: 1, exercises: 2, scheduled: [], done: [D(-30), D(-6), D(-3)] }]), r.out || r.err);
  r = await run('an', ['plans', 'list', '--text']);
  check('R4 plans list --text', r.code === 0 && r.out.includes(`- p1｜本週課表｜${D(0)} 那一週｜2 次訓練、3 個動作｜排在 ${F(20)}｜做過 ${D(0)}`), r.out || r.err);
  r = await run('an', ['plans', 'show', '本週課表']); const sh2 = await run('an', ['plans', 'show', 'p1']), sh3 = await run('an', ['plans', 'show', '本週']);
  check('R5 plans show by title, by id, or by the start of the title: sessions with each exercise\'s name and prescription', r.code === 0 && r.out === sh2.out && r.out === sh3.out && r.json.id === 'p1' && r.json.notes === '慢慢來' && eq(r.json.sessions.map(s => [s.id, s.title, s.day, s.scheduled]), [['s1', '下肢', 'sat', [F(20)]], ['s2', '上肢', 'wed', []]]) && eq(r.json.sessions[0].items, [{ exerciseId: 'chair-squat', name: '椅子深蹲', sets: 3, reps: 10, restSec: 60 }, { exerciseId: 'plank', name: '棒式', sets: 2, durationSec: 20, restSec: 60 }]), r.out || r.err);
  r = await run('an', ['plans', 'show', 'p1', '--text']);
  check('R5b plans show --text', r.code === 0 && r.out === [`本週課表（${D(0)} 那一週）`, '提醒：慢慢來', `下肢（週六）｜排在 ${F(20)}`, '  - chair-squat 椅子深蹲：3 組 × 10 下', '  - plank 棒式：2 組 × 20 秒', '上肢（週三）', '  - wall-pushup 扶牆伏地挺身：2 組 × 8 下'].join('\n') + '\n', r.out || r.err);
  r = await run('an', ['plans', 'show', '沒有這份']); const sh4 = await run('an', ['plans', 'show']);
  check('R6 plans show: unknown plan / no name given → error listing what exists, exit 1', r.code === 1 && r.ej.code === 'not-found' && /本週課表/.test(r.ej.error) && sh4.code === 1 && sh4.ej.code === 'usage', [r.err, sh4.err]);
  r = await run('an', ['logs']);
  let lj = r.json || {};
  check('R7 logs: last 30 days by default, oldest first, sessions with no sets left out', r.code === 0 && lj.count === 3 && eq(lj.logs.map(l => l.id), ['la3', 'la2', 'la1']) && eq(lj.logs.map(l => l.date), [D(-6), D(-3), D(0)]), r.out.slice(0, 300) || r.err);
  const l1 = (lj.logs || []).find(l => l.id === 'la1') || {};
  check('R8 logs: each entry carries plan, session, weekday, note, and per exercise the plan and every set actually done', l1.weekday === '週一' && l1.planId === 'p1' && l1.planTitle === '本週課表' && l1.sessionTitle === '下肢' && l1.status === 'done' && l1.note === '今天精神不錯' && eq(l1.items, [{ exerciseId: 'chair-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], planned: { sets: 3, reps: 10 }, sets: [{ reps: 10, elapsedSec: 60 }, { reps: 10, elapsedSec: 60 }, { reps: 8, elapsedSec: 60 }], note: '膝蓋有點緊' }, { exerciseId: 'plank', name: '棒式', bodyParts: ['核心'], planned: { sets: 2, durationSec: 20 }, sets: [{ durationSec: 20, elapsedSec: 60 }, { durationSec: 15, elapsedSec: 60 }] }]) && !('cursor' in l1), l1);
  const l2 = (lj.logs || []).find(l => l.id === 'la2') || {};
  check('R9 logs: weights and skipped exercises are kept', eq(l2.items && l2.items[0].planned, { sets: 2, reps: 10, weightKg: 2 }) && eq(l2.items[0].sets[0], { reps: 10, weightKg: 2, elapsedSec: 60 }) && l2.items[1].skipped === true && eq(l2.items[1].sets, []), l2.items);
  r = await run('an', ['logs', '--all']); const lg2 = await run('an', ['logs', '--days', '3650']), lg3 = await run('an', ['logs', '--since', D(-3), '--until', D(-1)]), lg4 = await run('an', ['logs', `--since=${D(-6)}`]), lg5 = await run('an', ['logs', '--until', D(-7)]);
  check('R10 logs ranges: --all, --days N, --since/--until (also --since=…)', eq(r.json.logs.map(l => l.id), ['la4', 'la3', 'la2', 'la1']) && r.json.logs[0].backfilled === true && eq(lg2.json.logs.map(l => l.id), ['la4', 'la3', 'la2', 'la1']) && eq(lg3.json.logs.map(l => l.id), ['la2']) && eq(lg4.json.logs.map(l => l.id), ['la3', 'la2', 'la1']) && eq(lg5.json.logs.map(l => l.id), ['la4']), [r.json.count, lg2.json.count, lg3.json.count, lg4.json.count, lg5.json.count]);
  r = await run('an', ['logs', '--text']);
  const wantText = [`- ${D(-6)}（週二）全身`, '  - wall-pushup 扶牆伏地挺身：計畫 2 組 × 8 下；實際 2 組：8、6 下', `- ${D(-3)}（週五）全身`, '  - chair-squat 椅子深蹲：計畫 2 組 × 10 下・2 公斤；實際 2 組：10、10 下・2 公斤', '  - wall-pushup 扶牆伏地挺身：計畫 2 組 × 8 下；實際 跳過',
    `- ${D(0)}（週一）下肢`, '  - chair-squat 椅子深蹲：計畫 3 組 × 10 下；實際 3 組：10、10、8 下；筆記：膝蓋有點緊', '  - plank 棒式：計畫 2 組 × 20 秒；實際 2 組：20、15 秒', '  - 整體筆記：今天精神不錯'].join('\n') + '\n';
  check('R11 logs --text: the same wording the page uses in its prompt', r.code === 0 && r.out === wantText, r.out || r.err);
  r = await run('an', ['logs', '--days', 'abc']); const bd2 = await run('an', ['logs', '--since', '2026-13-40']), bd3 = await run('an', ['summary', '--weeks', '0']);
  check('R12 bad numbers and dates are refused before anything is read', [r, bd2, bd3].every(x => x.code === 1 && x.ej && x.ej.code === 'usage'), [r.err, bd2.err, bd3.err]);
  r = await run('an', ['summary', '--weeks', '2']);
  const sj = r.json || {}, sx = id => (sj.exercises || []).find(e => e.exerciseId === id);
  check('R13 summary: per week, the days trained', r.code === 0 && sj.from === D(-7) && sj.to === TODAY && sj.sessions === 3 && sj.daysTrained === 3 && sj.lastTrained === D(0) && eq(sj.weeks, [{ weekOf: D(-7), days: [D(-6), D(-3)], count: 2 }, { weekOf: D(0), days: [D(0)], count: 1 }]), r.out.slice(0, 400) || r.err);
  check('R14 summary: per exercise, times done, last date, last plan and last sets (skipped ones do not count)', sj.exercises && sj.exercises.length === 3 && sj.exercises[0].exerciseId === 'chair-squat' && eq(sx('chair-squat'), { exerciseId: 'chair-squat', name: '椅子深蹲', times: 2, lastDate: D(0), last: '3 組：10、10、8 下', lastPlanned: '3 組 × 10 下', lastNote: '膝蓋有點緊' }) && eq(sx('wall-pushup'), { exerciseId: 'wall-pushup', name: '扶牆伏地挺身', times: 1, lastDate: D(-6), last: '2 組：8、6 下', lastPlanned: '2 組 × 8 下' }) && eq(sx('plank'), { exerciseId: 'plank', name: '棒式', times: 1, lastDate: D(0), last: '2 組：20、15 秒', lastPlanned: '2 組 × 20 秒' }), sj.exercises);
  r = await run('an', ['summary']); const sm2 = await run('an', ['summary', '--weeks', '2', '--text']);
  check('R15 summary defaults to 4 weeks; --text is readable', r.code === 0 && r.json.weeks.length === 4 && r.json.from === D(-21) && sm2.code === 0 && sm2.out.includes(`${D(-7)} 到 ${TODAY}，有運動的日子 3 天（3 次訓練），上次是 ${D(0)}`) && sm2.out.includes(`- ${D(-7)} 那一週：2 天（${D(-6).slice(5)}週二、${D(-3).slice(5)}週五）`) && sm2.out.includes(`- chair-squat 椅子深蹲：做過 2 次，上次 ${D(0)}（計畫 3 組 × 10 下；實際 3 組：10、10、8 下）；筆記：膝蓋有點緊`), sm2.out || sm2.err);

  // ---------- S 讀資料：我教的學生；看不到的人 ----------
  r = await run('an', ['exercises', '--who', '阿寶']);
  check('S1 exercises --who <student name>', r.code === 0 && eq(r.json.who, { name: '阿寶', email: 'bao@example.com' }) && eq(r.json.exercises, [{ id: 'heel-raise', name: '踮腳尖', key: KEY('踮腳尖'), bodyParts: ['小腿'] }]), r.out || r.err);
  r = await run('an', ['plans', 'list', '--who', 'bao@example.com']);
  check('S2 plans list --who <email>', r.code === 0 && eq(r.json.plans, [{ id: 'bp1', title: '阿寶的課表', weekOf: D(0), sessions: 1, exercises: 1, scheduled: [], done: [D(-6), D(0)] }]), r.out || r.err);
  r = await run('an', ['plans', 'show', '阿寶的課表', '--who', bao.uid]);
  check('S3 plans show --who <uid>', r.code === 0 && r.json.id === 'bp1' && eq(r.json.sessions[0].items, [{ exerciseId: 'heel-raise', name: '踮腳尖', sets: 2, reps: 12, restSec: 60 }]), r.out || r.err);
  r = await run('an', ['logs', '--who=阿', '--all']);
  check('S4 logs --who <start of the name>', r.code === 0 && r.json.who.name === '阿寶' && eq(r.json.logs.map(l => [l.id, l.date]), [['lb2', D(-6)], ['lb1', D(0)]]) && r.json.logs[0].items[0].note === '第二組沒力', r.out.slice(0, 300) || r.err);
  r = await run('an', ['summary', '--who', '阿寶', '--weeks', '2', '--text']);
  check('S5 summary --who <student> --text names the person', r.code === 0 && r.out.startsWith(`阿寶：${D(-7)} 到 ${TODAY}，有運動的日子 2 天`) && r.out.includes(`- heel-raise 踮腳尖：做過 2 次，上次 ${D(0)}（計畫 2 組 × 12 下；實際 2 組：12、12 下）`), r.out || r.err);
  r = await run('an', ['logs', '--who', 'me']); const me2 = await run('an', ['logs', '--who', '我']);
  check('S6 --who me (or 我) is myself', r.code === 0 && r.json.who.me === true && r.json.count === 3 && me2.out === r.out, r.err);
  r = await run('an', ['logs', '--who', '小美']); const no2 = await run('an', ['logs', '--who', mei.uid]), no3 = await run('an', ['summary', '--who', 'mei@example.com']), no4 = await run('an', ['logs', '--who', '小琪']);
  check('S7 someone I cannot see (no shared classroom; or only invited): refused by name, uid and email — the error lists who I can see', [r, no2, no3, no4].every(x => x.code === 1 && x.out === '' && x.ej.code === 'not-found') && /小安（我）/.test(r.ej.error) && /阿寶/.test(r.ej.error) && !/小美（|lm1/.test(JSON.stringify([no2.ej, no3.ej])), [r.err, no2.err]);
  r = await run('an', ['logs', '--who', '小']);
  check('S8 a name that fits more than one person: asks for the full name', r.code === 1 && r.ej.code === 'ambiguous' && /小安/.test(r.ej.error) && /小婷/.test(r.ej.error), r.err);
  r = await run('bao', ['logs', '--who', '小安']); const st2 = await run('bao', ['logs', '--who', '小婷']);
  check('S9 a student in a closed classroom cannot read the coach or a classmate', r.code === 1 && r.ej.code === 'not-found' && st2.code === 1, [r.err, st2.err]);
  r = await run('bao', ['logs', '--who', '小琪', '--all']); const op2 = await run('bao', ['logs', '--who', '小美', '--all']);
  check('S10 in an open classroom, a student can read the coach and a classmate', r.code === 0 && eq(r.json.logs.map(l => l.id), ['lq1']) && op2.code === 0 && eq(op2.json.logs.map(l => l.id), ['lm1']), [r.err, op2.err]);

  // ---------- W 課表：檢查、新增、指派 ----------
  const SAT = F(nextDow(6)), SUN = ymd(addDays(addDays(NOW, nextDow(6)), 1)), MONX = F(nextDow(1));
  const GOOD = { schema: 'workout-plan/v1', title: '下週課表', weekOf: D(7), notes: '記得喝水', exercises: [{ id: 'new-move', name: '新動作', bodyParts: ['腿'], description: '慢慢做。' }],
    sessions: [{ title: '第一次', day: 'sat', items: [{ exerciseId: 'chair-squat', sets: 3, reps: 10, restSec: 60 }, { exerciseId: 'new-move', sets: 2, durationSec: 20, perSide: true, restSec: 30 }] }, { title: '第二次', day: 'wed', items: [{ exerciseId: 'new-move', sets: 2, reps: 8, weightKg: 1.5, restSec: 30 }] }] };
  const file = (n, o) => { const p = path.join(WORK, 'files', n); fs.writeFileSync(p, typeof o === 'string' ? o : JSON.stringify(o, null, 2)); return p; };
  const goodF = file('good.json', GOOD), badF = file('bad.json', { schema: 'workout-plan/v1', title: '', sessions: [] }), junkF = file('junk.txt', '這不是課表');
  r = await run('an', ['prompt']);
  check('W1 prompt: the format, my exercise library (ids to reuse) and the last two weeks of logs, as plain text', r.code === 0 && r.out.startsWith('請幫我產生一份「一週運動課表」') && r.out.includes('workout-plan/v1') && r.out.includes('## 動作庫裡已有的動作') && r.out.includes('- chair-squat｜椅子深蹲｜大腿前側、臀部') && r.out.includes('## 最近兩週的訓練紀錄') && r.out.includes(`- ${D(0)}（週一）下肢`) && r.out.includes('實際 3 組：10、10、8 下；筆記：膝蓋有點緊') && !r.out.includes(D(-30)), r.out.slice(-600) || r.err);
  r = await run('an', ['prompt', '--who', '阿寶', '--days', '7']);
  check('W2 prompt --who <student> --days 7: that person\'s library and logs', r.code === 0 && r.out.includes('- heel-raise｜踮腳尖｜小腿') && !r.out.includes('chair-squat｜') && r.out.includes('## 最近 7 天的訓練紀錄') && r.out.includes(`- ${D(0)}（週一）小腿日`), r.out.slice(-400) || r.err);
  fm = P.log.length;
  r = await run('an', ['plans', 'check', goodF]);
  check('W3 plans check <file>: ok, with a short outline; writes nothing', r.code === 0 && r.json.ok === true && eq(r.json.plan, { title: '下週課表', weekOf: D(7), sessions: [{ title: '第一次', day: 'sat', items: 2 }, { title: '第二次', day: 'wed', items: 1 }] }) && Array.isArray(r.json.warnings) && commits(fm).length === 0, r.out || r.err);
  r = await run('an', ['plans', 'check', '-'], { input: '好的，這是課表：\n```json\n' + JSON.stringify(GOOD) + '\n```\n' });
  check('W4 plans check - : reads standard input, and digs the JSON out of an AI reply', r.code === 0 && r.json.ok === true && r.json.plan.title === '下週課表', r.out || r.err);
  r = await run('an', ['plans', 'check', badF]); const ck2 = await run('an', ['plans', 'check', junkF]), ck3 = await run('an', ['plans', 'check', path.join(WORK, 'files', 'nope.json')]), ck4 = await run('an', ['plans', 'check']);
  check('W5 plans check: every problem listed in details, exit 1; not JSON / missing file / no file given are errors too', r.code === 1 && r.out === '' && r.ej.code === 'invalid' && Array.isArray(r.ej.details) && r.ej.details.length >= 2 && r.ej.details.some(d => /title/.test(d)) && ck2.code === 1 && ck2.ej.code === 'invalid' && ck3.code === 1 && ck3.ej.code === 'not-found' && ck4.code === 1 && ck4.ej.code === 'usage', [r.err, ck2.err, ck3.err, ck4.err]);
  fm = P.log.length;
  r = await run('an', ['plans', 'add', badF, '--date', SAT]); const ad2 = await run('an', ['plans', 'add', goodF, '--date', MONX]), ad3 = await run('an', ['plans', 'add', goodF, '--date', 'tomorrow']), ad4 = await run('an', ['plans', 'add', goodF, '--date', SAT + '=3']);
  check('W6 plans add refuses and writes nothing: invalid plan; a date whose weekday fits no session; a malformed date; a session number that does not exist', [r, ad2, ad3, ad4].every(x => x.code === 1 && x.out === '') && r.ej.code === 'invalid' && r.ej.details.length >= 2 && ad2.ej.code === 'usage' && /=第幾次/.test(ad2.ej.error) && ad3.ej.code === 'usage' && ad4.ej.code === 'usage' && commits(fm).length === 0 && (await rawList(`users/${an.uid}/plans`)).length === 2, [r.err, ad2.err, ad3.err, ad4.err]);
  fm = P.log.length;
  r = await run('an', ['plans', 'add', goodF, '--date', SAT, '--date', SUN + '=2', '--date', D(-8) + '=1']);
  const aj = r.json || {}, PID = aj.plan && aj.plan.id;
  check('W7 plans add: reports the plan, the new exercise, what was scheduled and what was skipped (a past day)', r.code === 0 && aj.ok === true && typeof PID === 'string' && aj.plan.title === '下週課表' && aj.plan.weekOf === D(7) && eq(aj.plan.sessions, ['第一次', '第二次']) && aj.replaced === false && eq(aj.exercises, { added: ['new-move'], updated: [] }) && eq(aj.scheduled, [[SAT, '第一次'], [SUN, '第二次']]) && eq(aj.skipped, [[D(-8), '已經過去的日子']]) && Array.isArray(aj.warnings), r.out || r.err);
  let cm = commits(fm);
  check('W8 plans add sends everything in ONE commit (exercise, plan, schedule, and clearing the "deleted" marks)', cm.length === 1 && JSON.parse(cm[0].body).writes.length === 5, cm.map(q => JSON.parse(q.body).writes.map(w => (w.delete || w.set || w.update).replace(an.uid, 'ME'))));
  f = PID ? await raw(`users/${an.uid}/plans/${docIdT(PID)}`) : null;
  let pd = f ? JSON.parse(f.d) : {};
  check('W9 the plan is stored the way the page stores it: { id, d: JSON, _u: number, _s: server time }, sessions s1/s2 with full items', !!f && eq(Object.keys(f).sort(), ['_s', '_u', 'd', 'id']) && f.id === PID && Number.isInteger(f._u) && Math.abs(f._u - Date.now()) < 60000 && isTime(f._s) && pd.id === PID && pd.title === '下週課表' && pd.notes === '記得喝水' && eq(pd.sessions.map(s => [s.id, s.title, s.day, s.items.length]), [['s1', '第一次', 'sat', 2], ['s2', '第二次', 'wed', 1]]) && eq(pd.sessions[0].items[1], { exerciseId: 'new-move', sets: 2, reps: null, durationSec: 20, perSide: true, weightKg: null, restSec: 30, note: '' }) && typeof pd.importedAt === 'string', f && [Object.keys(f), pd]);
  f = await raw(`users/${an.uid}/exercises/new-move`); const ed = f ? JSON.parse(f.d) : {};
  check('W10 the new exercise is added to my library the same way, and the old "deleted" mark for it is gone; untouched exercises are not rewritten', !!f && isTime(f._s) && Number.isInteger(f._u) && ed.id === 'new-move' && ed.name === '新動作' && eq(ed.bodyParts, ['腿']) && ed.description === '慢慢做。' && (await raw(`users/${an.uid}/gone/exercises_new-move`)) === null && !('_s' in (await raw(`users/${an.uid}/exercises/chair-squat`))), [f && Object.keys(f), ed]);
  f = await raw(`users/${an.uid}/kv/schedule`); const sd = f ? JSON.parse(f.d) : {};
  check('W11 the schedule keeps what was there and gains the two new days', !!f && f.id === 'schedule' && isTime(f._s) && eq(sd[SAT], { planId: PID, sessionId: 's1' }) && eq(sd[SUN], { planId: PID, sessionId: 's2' }) && eq(sd[F(20)], { planId: 'p1', sessionId: 's1' }) && eq(sd[D(-3)], { planId: 'p0', sessionId: 's1' }) && Object.keys(sd).length === 4, sd);
  r = await run('an', ['plans', 'list']); const shn = await run('an', ['plans', 'show', '下週課表']);
  check('W12 the new plan shows up in plans list / plans show with its dates', r.code === 0 && r.json.count === 3 && eq(r.json.plans[0], { id: PID, title: '下週課表', weekOf: D(7), sessions: 2, exercises: 2, scheduled: [SAT, SUN], done: [] }) && shn.json.sessions[1].items[0].name === '新動作' && eq(shn.json.sessions[1].items[0], { exerciseId: 'new-move', name: '新動作', sets: 2, reps: 8, weightKg: 1.5, restSec: 30 }) && eq(shn.json.sessions[0].scheduled, [SAT]), r.out.slice(0, 500) || r.err);
  r = await run('an', ['plans', 'show', '下週課表', '--v1']);
  const v1 = r.json || {};
  const back = await run('an', ['plans', 'check', '-'], { input: r.out });
  check('W13 plans show --v1 prints workout-plan/v1 with the exercises it uses, and that output passes plans check', r.code === 0 && v1.schema === 'workout-plan/v1' && v1.title === '下週課表' && eq(v1.exercises.map(e => e.id).sort(), ['chair-squat', 'new-move']) && eq(v1.sessions[1].items, [{ exerciseId: 'new-move', sets: 2, reps: 8, weightKg: 1.5, restSec: 30 }]) && back.code === 0 && back.json.ok === true, r.out.slice(0, 400) || r.err);
  fm = P.log.length;
  r = await run('an', ['plans', 'add', '-'], { input: JSON.stringify({ ...GOOD, notes: '第二版' }) });
  check('W14 adding a plan with the same title and week replaces that plan (same id), adds no duplicate, and without --date leaves the schedule alone', r.code === 0 && r.json.plan.id === PID && r.json.replaced === true && eq(r.json.exercises, { added: [], updated: [] }) && eq(r.json.scheduled, []) && (await rawList(`users/${an.uid}/plans`)).length === 3 && JSON.parse((await raw(`users/${an.uid}/plans/${docIdT(PID)}`)).d).notes === '第二版' && commits(fm).length === 1 && JSON.parse(commits(fm)[0].body).writes.length === 2, r.out || r.err);
  const w14 = JSON.parse((await raw(`users/${an.uid}/plans/${docIdT(PID)}`)).d);
  check('W14b a plan saved by the command-line tool is not marked as made by an AI app (no "by" field)', !('by' in w14), Object.keys(w14));
  r = await run('bao', ['plans', 'add', goodF]);
  check('W15 a plan that uses an exercise the person does not have and does not define is refused (checked against THEIR library)', r.code === 1 && r.ej.code === 'invalid' && r.ej.details.some(d => /chair-squat/.test(d)), r.err);

  fm = P.log.length;
  r = await run('an', ['plans', 'assign', goodF, '--room', '週六班', '--to', '阿寶', '--date', SAT + '=1']);
  let inbox = await rawList(`users/${bao.uid}/inbox`), ib = inbox[0] ? inbox[0].f : {}, ibd = ib.d ? JSON.parse(ib.d) : {};
  check('W16 plans assign <file> --room --to <student> --date: reports who got it and which days', r.code === 0 && r.json.ok === true && r.json.room === '週六班' && eq(r.json.assigned, ['阿寶']) && eq(r.json.days, [{ date: SAT, session: '第一次' }]) && r.json.plan.title === '下週課表', r.out || r.err);
  check('W17 the student\'s inbox gets one document: { from, fromName, room, d, _u, _s } with the plan as workout-plan/v1 and the days', inbox.length === 1 && /^[A-Za-z0-9]{20}$/.test(inbox[0].id) && eq(Object.keys(ib).sort(), ['_s', '_u', 'd', 'from', 'fromName', 'room']) && ib.from === an.uid && ib.fromName === '小安' && ib.room === 'r1' && Number.isInteger(ib._u) && isTime(ib._s) && ibd.plan.schema === 'workout-plan/v1' && ibd.plan.title === '下週課表' && eq(ibd.plan.exercises.map(e => e.id).sort(), ['chair-squat', 'new-move']) && ibd.plan.exercises.find(e => e.id === 'chair-squat').name === '椅子深蹲' && eq(ibd.days, [[SAT, 0]]) && eq(ibd.plan.sessions.map(s => s.title), ['第一次', '第二次']), [inbox.map(d => d.id), Object.keys(ib), ibd]);
  check('W18 assigning does not touch my own plans, exercises or schedule', commits(fm).length === 1 && JSON.parse(commits(fm)[0].body).writes.length === 1 && (await rawList(`users/${an.uid}/plans`)).length === 3, commits(fm).length);
  fm = P.log.length;
  r = await run('an', ['plans', 'assign', '本週課表', '--room', 'r1', '--to', 'all']);
  inbox = await rawList(`users/${bao.uid}/inbox`); const inboxT = await rawList(`users/${ting.uid}/inbox`), td = inboxT[0] ? JSON.parse(inboxT[0].f.d) : {};
  check('W19 plans assign <one of my plans> --room <id> --to all: every joined student gets it, one write per student', r.code === 0 && eq(r.json.assigned, ['阿寶', '小婷']) && eq(r.json.days, []) && inbox.length === 2 && inboxT.length === 1 && td.plan.title === '本週課表' && eq(td.plan.exercises.map(e => e.id).sort(), ['chair-squat', 'plank', 'wall-pushup']) && eq(td.days, []) && commits(fm).length === 2 && commits(fm).every(q => JSON.parse(q.body).writes.length === 1), r.out || r.err);
  r = await run('an', ['plans', 'assign', '-', '--room', '週六', '--to', '小婷，阿寶', '--date', SUN + '=2'], { input: JSON.stringify(GOOD) });
  check('W20 plans assign - (standard input), room by the start of its name, several names (either kind of comma)', r.code === 0 && eq(r.json.assigned, ['小婷', '阿寶']) && eq(r.json.days, [{ date: SUN, session: '第二次' }]) && (await rawList(`users/${ting.uid}/inbox`)).length === 2, r.out || r.err);
  fm = P.log.length;
  r = await run('an', ['plans', 'assign', goodF, '--room', '週六班', '--to', '小琪']); const as2 = await run('an', ['plans', 'assign', goodF, '--room', '家人', '--to', '阿寶']), as3 = await run('an', ['plans', 'assign', goodF, '--room', '週六班']), as4 = await run('an', ['plans', 'assign', goodF, '--to', '阿寶']),
    as5 = await run('an', ['plans', 'assign', badF, '--room', '週六班', '--to', '阿寶']), as6 = await run('an', ['plans', 'assign', goodF, '--room', '週六班', '--to', '阿寶,小美']), as7 = await run('an', ['plans', 'assign', '沒有這份', '--room', '週六班', '--to', '阿寶']);
  check('W21 plans assign refuses and writes nothing: invited-but-not-joined student; a classroom I do not coach; no --to; no --room while I have no family (it names my classrooms); invalid plan; one unknown name among several; unknown plan', [r, as2, as3, as4, as5, as6, as7].every(x => x.code === 1 && x.out === '') && /小琪/.test(r.ej.error) && /阿寶/.test(r.ej.error) && as2.ej.code === 'not-found' && as3.ej.code === 'usage' && as4.ej.code === 'invalid' && /週六班/.test(as4.ej.error) && as5.ej.code === 'invalid' && /小美/.test(as6.ej.error) && as7.ej.code === 'not-found' && commits(fm).length === 0, [r, as2, as3, as4, as5, as6, as7].map(x => x.err));
  r = await run('bao', ['plans', 'assign', file('bao.json', { ...GOOD, exercises: [...GOOD.exercises, { id: 'chair-squat', name: '椅子深蹲', bodyParts: ['腿'], description: '坐下再站起來。' }] }), '--room', '家人', '--to', '小美']);
  a = await api('bao', `return (await tryIt(() => s.commit([{ set: 'users/${mei.uid}/inbox/' + autoId(), data: { from: s.uid, fromName: '阿寶', room: 'r2', d: '{}', _u: 1 }, serverTime: ['_s'] }]))).err;`);
  check('W22 a student cannot assign to a classmate — refused by the CLI, and by the rules if tried directly', r.code === 1 && r.ej.code === 'not-found' && a === 'permission-denied' && (await rawList(`users/${mei.uid}/inbox`)).length === 0, [r.err, a]);
  a = await api('bao', `return (await s.listDocs('users/' + s.uid + '/inbox')).map(d => Object.keys(d.data).sort().join(','));`);
  check('W23 the student can read their own inbox (that is how the page picks the plans up)', a.length === 3 && a.every(k => k === '_s,_u,d,from,fromName,room'), a);

  // ---------- F 家人：兩個人之間的關係，跟教室裡看得到的人一樣讀；家人不能互相指派課表 ----------
  await commitAs(out, [{ set: `users/${out.uid}`, data: { name: '路人', email: out.email, photo: '', days: [D(-1)] } }, { set: 'faminv/cf1', data: { from: out.uid, fromName: '路人', fromEmail: out.email, to: an.email } }]);
  await commitAs(an, [{ delete: 'faminv/cf1' }, { set: `users/${an.uid}/fam/${out.uid}`, data: { inv: 'cf1' } }, { set: `users/${out.uid}/fam/${an.uid}`, data: { inv: 'cf1' } }]);
  await commitAs(mei, [{ set: 'faminv/cf2', data: { from: mei.uid, fromName: '小美', fromEmail: mei.email, to: out.email } }]);
  r = await run('an', ['people']); pj = r.json || {};
  const anPpl = r, anText = await run('an', ['people', '--text']), outPpl = await run('out', ['people']), oj = outPpl.json || {};
  check('F1 people shows family: the list of family, and each family member marked as family; the other person sees me as family too, their invitation from someone else, and not my students (not passed on)',
    anPpl.code === 0 && eq(pj.family, ['路人']) && (pj.people.find(p => p.name === '路人') || {}).family === true && !pj.people.find(p => p.name === '阿寶').family
    && anText.code === 0 && anText.out.includes('家人\n- 路人') && anText.out.includes('- 路人（家人） out@example.com：')
    && outPpl.code === 0 && eq(oj.family, ['小安']) && eq(oj.familyInvites, [{ name: '小美', email: 'mei@example.com' }]) && !oj.people.some(p => p.name === '阿寶'), [anPpl.out || anPpl.err, anText.out, outPpl.out || outPpl.err]);
  r = await run('an', ['summary', '--who', '路人']); const fSumOut = await run('out', ['plans', 'list', '--who', '小安']);
  check('F2 --who reads a family member, both ways', r.code === 0 && r.json.who.name === '路人' && fSumOut.code === 0 && fSumOut.json.who.name === '小安', [r.err, fSumOut.err]);
  r = await run('an', ['plans', 'assign', '本週課表', '--to', '路人']);
  const fullF = file('full.json', { ...GOOD, exercises: [...GOOD.exercises, { id: 'chair-squat', name: '椅子深蹲', bodyParts: ['腿'], description: '坐下再站起來。' }] });
  const fBack = await run('out', ['plans', 'assign', fullF, '--to', 'all']);
  a = await api('an', `return (await tryIt(() => s.commit([{ set: 'users/${out.uid}/inbox/' + autoId(), data: { from: s.uid, fromName: '小安', room: '_fam', d: '{}', _u: 1 }, serverTime: ['_s'] }]))).err;`);
  const fIn = await rawList(`users/${out.uid}/inbox`), fInA = (await rawList(`users/${an.uid}/inbox`)).filter(d => d.f.from === out.uid);
  check('F3 family cannot assign plans to each other (only a coach can): plans assign without --room is refused and names my classrooms, the other way too; writing it directly is refused by the rules; nothing arrives',
    r.code === 1 && r.out === '' && r.ej.code === 'invalid' && /家人不能指派課表/.test(r.ej.error) && /週六班/.test(r.ej.error) && fBack.code === 1 && /家人不能指派課表/.test(fBack.ej.error)
    && a === 'permission-denied' && fIn.length === 0 && fInA.length === 0, [r.out || r.err, fBack.out || fBack.err, a]);
  await commitAs(out, [{ delete: `users/${out.uid}/fam/${an.uid}` }, ...fIn.map(d => ({ delete: `users/${out.uid}/inbox/${d.id}` }))]);
  await commitAs(an, [...fInA.map(d => ({ delete: `users/${an.uid}/inbox/${d.id}` }))]);
  r = await run('an', ['summary', '--who', '路人']); const fGone = await run('an', ['people']);
  check('F4 once either side is taken away, the other person can no longer be read, and people no longer lists them', r.code === 1 && r.ej.code === 'not-found' && fGone.code === 0 && eq(fGone.json.family, []) && !fGone.json.people.some(p => p.name === '路人'), [r.err, fGone.out]);

  // ---------- N 補記做過的訓練（--done、logs add），和 lib/actions.mjs 直接叫 ----------
  /* 直接用 lib/actions.mjs（另外開一個 node）：body 裡有 s（openSession()）、A（actions）、tryIt */
  const act = async (who, body) => {
    const code = `import { openSession } from ${JSON.stringify(pathToFileURL(path.join(LIB, 'api.mjs')).href)};
import * as A from ${JSON.stringify(pathToFileURL(path.join(LIB, 'actions.mjs')).href)};
const s = openSession();
const tryIt = async f => { try { return { ok: await f() }; } catch (e) { return { err: e.code || String(e), msg: e.message, details: e.details || null }; } };
const out = await (async () => { ${body} })();
process.stdout.write(JSON.stringify(out === undefined ? null : out));`;
    const r = await proc(['--input-type=module', '-e', code], { dir: dirOf(who) });
    if (r.code !== 0 || r.json === null && r.out !== 'null') throw new Error(`act(${who}) failed: ${r.err || r.out}`);
    return r.json;
  };
  const parseY = t => { const [y, m, d] = t.split('-').map(Number); return new Date(y, m - 1, d); };
  const noon = date => new Date(parseY(date).getTime() + 12 * 3600 * 1000).toISOString();
  const logsOfPlan = async (uid, planId) => (await rawList(`users/${uid}/logs`)).map(d => ({ id: d.id, f: d.f, rec: JSON.parse(d.f.d) })).filter(x => x.rec.planId === planId).sort((x, y) => x.rec.date.localeCompare(y.rec.date));
  const PAST = { schema: 'workout-plan/v1', title: '兩週前做的', weekOf: D(-14), exercises: [{ id: 'step-up', name: '登階', bodyParts: ['腿'], description: '踩上去再下來。' }],
    sessions: [{ title: 'A', items: [{ exerciseId: 'step-up', sets: 2, reps: 12, weightKg: 3 }, { exerciseId: 'plank', sets: 2, durationSec: 30, perSide: true, restSec: 20, note: '慢' }] }, { title: 'B', items: [{ exerciseId: 'chair-squat', sets: 3, reps: 8 }] }] };
  const pastF = file('past.json', PAST);
  fm = P.log.length;
  r = await run('an', ['plans', 'add', pastF, '--done', D(-9) + '=1', '--done', D(-8) + '=2', '--done', F(3) + '=1']);
  const nj = r.json || {}, QID = nj.plan && nj.plan.id;
  check('N1 plans add --done: adds the plan and records the days already done; a day that has not come yet is skipped and said so', r.code === 0 && nj.ok === true && typeof QID === 'string' && eq(nj.recorded, [[D(-9), 'A'], [D(-8), 'B']]) && eq(nj.skippedDone, [[F(3), '還沒到的日子']]) && eq(nj.scheduled, []) && eq(nj.skipped, []) && eq(nj.exercises, { added: ['step-up'], updated: [] }), r.out || r.err);
  cm = commits(fm);
  const nw = cm.length === 1 ? JSON.parse(cm[0].body).writes.map(w => (w.delete ? 'del ' + w.delete : 'set ' + w.set).replace(an.uid, 'ME')) : [];
  check('N2 plan, new exercise and the two records go up in ONE commit, each record with its "deleted" mark cleared', cm.length === 1 && nw.length === 8 && nw.filter(x => /^set users\/ME\/logs\/log_[a-z0-9]+$/.test(x)).length === 2 && nw.filter(x => /^del users\/ME\/gone\/logs_log_[a-z0-9]+$/.test(x)).length === 2, nw);
  let ql = QID ? await logsOfPlan(an.uid, QID) : [];
  const q0 = ql[0] ? ql[0].rec : {}, at0 = noon(D(-9));
  check('N3 a record is stored like every other record ({ id, d, _u, _s }) and is exactly what the page writes for "新增為訓練紀錄": done, backfilled, every planned set filled in', ql.length === 2 && eq(Object.keys(ql[0].f).sort(), ['_s', '_u', 'd', 'id']) && ql[0].f.id === q0.id && ql[0].id === docIdT(q0.id) && isTime(ql[0].f._s) && Number.isInteger(ql[0].f._u)
    && eq(Object.keys(q0), ['id', 'planId', 'sessionId', 'planTitle', 'sessionTitle', 'date', 'startedAt', 'endedAt', 'status', 'note', 'cursor', 'backfilled', 'items']) && /^log_[a-z0-9]+$/.test(q0.id)
    && eq({ ...q0, id: 0, items: 0 }, { id: 0, planId: QID, sessionId: 's1', planTitle: '兩週前做的', sessionTitle: 'A', date: D(-9), startedAt: at0, endedAt: at0, status: 'done', note: '', cursor: 0, backfilled: true, items: 0 })
    && eq(q0.items[0], { exerciseId: 'step-up', name: '登階', bodyParts: ['腿'], planned: { sets: 2, reps: 12, durationSec: null, perSide: false, weightKg: 3, restSec: 60, note: '' }, phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at0, endedAt: at0, done: true, skipped: false,
      sets: [{ startedAt: at0, endedAt: at0, elapsedSec: 0, reps: 12, durationSec: null, weightKg: 3 }, { startedAt: at0, endedAt: at0, elapsedSec: 0, reps: 12, durationSec: null, weightKg: 3 }], note: '', videoIds: [] })
    && q0.items[1].name === '棒式' && eq(q0.items[1].bodyParts, ['核心']) && eq(q0.items[1].planned, { sets: 2, reps: null, durationSec: 30, perSide: true, weightKg: null, restSec: 20, note: '慢' }) && eq(q0.items[1].sets, [0, 1].map(() => ({ startedAt: at0, endedAt: at0, elapsedSec: 0, reps: null, durationSec: 30, weightKg: 0 })))
    && ql[1].rec.sessionId === 's2' && ql[1].rec.date === D(-8) && ql[1].rec.items.length === 1 && ql[1].rec.items[0].sets.length === 3, ql.map(x => [Object.keys(x.f), x.rec]));
  r = await run('an', ['logs', '--all']); const pln = await run('an', ['plans', 'list']);
  const seen = r.json ? r.json.logs.filter(l => l.planId === QID) : [];
  check('N4 the records show up in logs (marked as added afterwards) and as days done in plans list', r.code === 0 && eq(seen.map(l => [l.date, l.sessionTitle, l.backfilled, l.status]), [[D(-9), 'A', true, 'done'], [D(-8), 'B', true, 'done']]) && eq(seen[0].items[0].sets, [{ reps: 12, weightKg: 3 }, { reps: 12, weightKg: 3 }]) && eq((pln.json.plans.find(p => p.id === QID) || {}).done, [D(-9), D(-8)]), [seen, pln.json && pln.json.plans.find(p => p.id === QID)]);
  fm = P.log.length;
  r = await run('an', ['plans', 'add', pastF, '--done', D(-9) + '=1']);
  check('N5 running it again records nothing twice: same plan, the day is skipped as already recorded', r.code === 0 && r.json.plan.id === QID && r.json.replaced === true && eq(r.json.recorded, []) && eq(r.json.skippedDone, [[D(-9), '這一天已經記過這一次訓練了']]) && (await logsOfPlan(an.uid, QID)).length === 2 && JSON.parse(commits(fm)[0].body).writes.length === 2, r.out || r.err);
  fm = P.log.length;
  r = await run('an', ['logs', 'add', '本週課表', '--date', D(-2), '--date', D(0) + '=1', '--date', D(-4) + '=2', '--date', F(1) + '=1']);
  ql = await logsOfPlan(an.uid, 'p1'); cm = commits(fm);
  check('N6 logs add <plan title>: records the days for a plan I already have (weekday picks the session when =N is left out); the day that already has that session and tomorrow are skipped', r.code === 0 && r.json.ok === true && eq(r.json.plan, { id: 'p1', title: '本週課表', weekOf: D(0) }) && eq(r.json.recorded, [[D(-2), '下肢'], [D(-4), '上肢']]) && eq(r.json.skipped, [[D(0), '這一天已經記過這一次訓練了'], [F(1), '還沒到的日子']])
    && eq(ql.map(x => [x.rec.date, x.rec.sessionId, !!x.rec.backfilled]), [[D(-4), 's2', true], [D(-2), 's1', true], [D(0), 's1', false]]) && cm.length === 1 && JSON.parse(cm[0].body).writes.length === 4 && ql[0].rec.items[0].name === '扶牆伏地挺身' && eq(ql[0].rec.items[0].sets.map(x => x.reps), [8, 8]), [r.out || r.err, ql.map(x => [x.rec.date, x.rec.sessionId])]);
  r = await run('an', ['logs', 'add', 'p0', '--date', D(-10)]);
  check('N7 logs add <plan id>: a plan with one session needs no =N', r.code === 0 && eq(r.json.recorded, [[D(-10), '全身']]) && eq(r.json.skipped, []) && (await logsOfPlan(an.uid, 'p0')).some(x => x.rec.date === D(-10) && x.rec.backfilled === true && x.rec.items[0].sets[0].weightKg === 2), r.out || r.err);
  fm = P.log.length;
  r = await run('an', ['logs', 'add', '沒有這份', '--date', D(-2)]); const la2 = await run('an', ['logs', 'add', '本週課表']), la3 = await run('an', ['logs', 'add', '本週課表', '--date', D(-2) + '=5']), la4 = await run('an', ['logs', 'add', '本週課表', '--date', 'yesterday']), la5 = await run('an', ['logs', 'add']), la6 = await run('an', ['logs', 'add', '本週課表', '--date', D(-6)]),
    la7 = await run('an', ['plans', 'add', pastF, '--done', D(-7)]);
  check('N8 logs add / --done refuse and write nothing: unknown plan (lists what exists); no --date; a session number that does not exist; a malformed date; no plan named; a weekday that fits no session', [r, la2, la3, la4, la5, la6, la7].every(x => x.code === 1 && x.out === '') && r.ej.code === 'not-found' && /本週課表/.test(r.ej.error) && [la2, la3, la4, la5, la6, la7].every(x => x.ej.code === 'usage') && /= 後面要是 1 到 2/.test(la3.ej.error) && /=第幾次/.test(la6.ej.error) && /--done/.test(la7.ej.error) && commits(fm).length === 0, [r, la2, la3, la4, la5, la6, la7].map(x => x.err));
  r = await run('an', ['help', 'logs']); const hp = await run('an', ['--help']), hpl = await run('an', ['help', 'plans']);
  check('N9 help mentions the new ways: logs add, and --done on plans add', r.code === 0 && /logs add <我的課表 id 或名稱> --date/.test(r.out) && /logs add/.test(hp.out) && /--done/.test(hp.out) && /--done 2026-12-02=1/.test(hpl.out), [r.out.slice(0, 200)]);

  /* lib/actions.mjs 直接叫（連接器就是這樣用的） */
  fm = P.log.length;
  a = await act('an', `return { t: s.today(), r: await tryIt(() => A.planAdd(s, { plan: ${JSON.stringify(GOOD)}, dryRun: true, dates: [{ date: 'nonsense' }] })) };`);
  check('N10 actions.planAdd with dryRun: only checks (the same answer as plans check), writes nothing; session.today() is this machine\'s date by default', a.t === TODAY && a.r.ok && a.r.ok.ok === true && eq(a.r.ok.plan, { title: '下週課表', weekOf: D(7), sessions: [{ title: '第一次', day: 'sat', items: 2 }, { title: '第二次', day: 'wed', items: 1 }] }) && commits(fm).length === 0, a);
  const FENCED = '好的，這是整理好的課表：\n```json\n' + JSON.stringify({ ...GOOD, title: '文字貼進來的', weekOf: D(14) }, null, 2) + '\n```\n祝順利！';
  a = await act('an', `return await tryIt(() => A.planAdd(s, { plan: ${JSON.stringify(FENCED)}, dates: [{ date: ${JSON.stringify(SAT)}, session: 2 }, { date: ${JSON.stringify(MONX)}, session: '第一次' }], done: [{ date: ${JSON.stringify(D(-5))}, session: '第二' }, { date: ${JSON.stringify(D(-9))} }] }));`);
  check('N11 actions.planAdd takes the plan as text (JSON inside a reply, in a code fence) and days as { date, session } — a number, a session title, the start of a title, or nothing when the weekday fits', a.ok && a.ok.ok === true && a.ok.plan.title === '文字貼進來的' && eq(a.ok.scheduled, [[SAT, '第二次'], [MONX, '第一次']]) && eq(a.ok.recorded, [[D(-5), '第二次'], [D(-9), '第一次']]), a);
  a = await act('an', `const p = ${JSON.stringify(GOOD)}; return [await tryIt(() => A.planAdd(s, { plan: p, dates: [{ date: ${JSON.stringify(MONX)} }] })), await tryIt(() => A.planAdd(s, { plan: p, done: [{ date: ${JSON.stringify(D(-5))}, session: 9 }] })), await tryIt(() => A.planAdd(s, { plan: p, dates: [{ date: '12/25' }] })),
    await tryIt(() => A.planAssign(s, { plan: p, to: ['阿寶'] })), await tryIt(() => A.planAssign(s, { plan: p, room: '週六班' })), await tryIt(() => A.planAdd(s, { plan: 42 })), await tryIt(() => A.logAdd(s, { plan: '本週課表' })), await tryIt(() => A.planShow(s, {})), await tryIt(() => A.logs(s, { days: 0 }))];`);
  check('N12 called directly, the errors name the fields (dates, done, session, room, to, days) and never a command-line option', a.every(x => x.err && !/--/.test(x.msg)) && /dates（/.test(a[0].msg) && /session/.test(a[0].msg) && /done（/.test(a[1].msg) && /1 到 2/.test(a[1].msg) && /dates 的 date/.test(a[2].msg) && /room/.test(a[3].msg) && /週六班/.test(a[3].msg) && /to/.test(a[4].msg) && a[5].err === 'invalid' && /dates/.test(a[6].msg) && a[7].err === 'usage' && /days/.test(a[8].msg), a);
  a = await act('an', `const titles = async () => (await A.plansList(s, {})).plans.map(p => p.title); const before = await titles();
    const r = [await tryIt(() => A.planAssign(s, { plan: { ref: '本週課表' }, room: 'r1', to: 'all', dates: [{ date: ${JSON.stringify(SAT)} }] })), await tryIt(() => A.planAssign(s, { plan: '本週', room: '週六班', to: '阿寶, 小婷' })), await tryIt(() => A.logAdd(s, { plan: { title: '本週課表', weekOf: ${JSON.stringify(D(0))} }, dates: [{ date: ${JSON.stringify(D(-9))}, session: '上肢' }] })), await tryIt(() => A.logAdd(s, { plan: '沒有這份', dates: [{ date: ${JSON.stringify(D(-9))} }] }))];
    return { r, same: JSON.stringify(before) === JSON.stringify(await titles()) };`);
  check('N13 actions.planAssign / logAdd accept one of my plans by { ref }, by a bare title (or its start), or (logAdd) by a plan object naming it; to can be a list, a comma string or "all"', a.r[0].ok && eq(a.r[0].ok.assigned, ['阿寶', '小婷']) && eq(a.r[0].ok.days, [{ date: SAT, session: '下肢' }]) && a.r[1].ok && eq(a.r[1].ok.assigned, ['阿寶', '小婷']) && a.r[2].ok && eq(a.r[2].ok.recorded, [[D(-9), '上肢']]) && a.r[2].ok.plan.id === 'p1' && a.r[3].err === 'not-found' && a.same, a);
  // ---------- N' 某一天、寫筆記（day、logs note） ----------
  const recOn = async (date, title) => (await rawList(`users/${an.uid}/logs`)).map(d => ({ f: d.f, rec: JSON.parse(d.f.d) })).filter(x => x.rec.date === date && x.rec.sessionTitle === title)[0];
  r = await run('an', ['day', '--date', D(-9)]);
  const dj = r.json || {}, dToday = await run('an', ['day']), dTwo = await run('an', ['day', '--date', D(-9), '--date', D(-8)]);
  check('N14 day: one day\'s scheduled session and finished records as JSON (today when no date is given); two dates are refused',
    r.code === 0 && dj.date === D(-9) && dj.who && dj.who.me === true && Array.isArray(dj.logs) && dj.logs.some(l => l.sessionTitle === 'A' && l.status === 'done' && l.items[0].exerciseId === 'step-up') && 'planned' in dj
    && dToday.code === 0 && dToday.json.date === dToday.json.today && /^\d{4}-\d{2}-\d{2}$/.test(dToday.json.date) && dTwo.code === 1 && dTwo.ej && dTwo.ej.code === 'usage', [r.out.slice(0, 200), dToday.out.slice(0, 120), dTwo.err]);
  const b4 = await recOn(D(-9), 'A');
  fm = P.log.length;
  r = await run('an', ['logs', 'note', '--date', D(-9), '--log', 'A', '--note', '腿很痠', '--item', 'step-up=最後一組很吃力', '--item', 'plank=慢慢來']);
  const a1 = await recOn(D(-9), 'A'), nc = commits(fm);
  const r2n = await run('an', ['logs', 'note', '--date', D(-9), '--log', 'A', '--note', '睡得不好', '--replace']), a2 = await recOn(D(-9), 'A');
  check('N15 logs note: writes the whole-workout note and the notes of two exercises onto that finished record in one commit, leaving the rest of the record alone; --replace swaps the whole-workout note and keeps the exercise notes',
    r.code === 0 && r.json.ok === true && r.json.changed === true && r.json.note === '腿很痠' && r.json.items.length === 2 && a1.rec.note === '腿很痠' && a1.rec.items[0].note === '最後一組很吃力' && a1.rec.items[1].note === '慢慢來'
    && eq({ ...a1.rec, note: '', items: a1.rec.items.map(i => ({ ...i, note: '' })) }, { ...b4.rec, note: '', items: b4.rec.items.map(i => ({ ...i, note: '' })) }) && nc.length === 1 && JSON.parse(nc[0].body).writes.length === 2
    && r2n.code === 0 && a2.rec.note === '睡得不好' && a2.rec.items[0].note === '最後一組很吃力', [r.out || r.err, r2n.out || r2n.err, nc.length]);
  fm = P.log.length;
  const e1 = await run('an', ['logs', 'note', '--date', F(-400), '--note', 'x']), e2 = await run('an', ['logs', 'note', '--date', D(-9)]), e3 = await run('an', ['logs', 'note', '--date', D(-9), '--item', '沒有等號']),
    e4 = await run('an', ['logs', 'note', '--date', D(-9), '--log', 'A', '--item', '沒有這個動作=x']), e5 = await run('an', ['logs', 'note', '--date', D(-9), '--date', D(-8), '--note', 'x']), e6 = await run('an', ['logs', 'note', '--date', '12/01', '--note', 'x']);
  check('N16 logs note refuses without writing: a day with no record (and says how to record it first), no text, --item without "=", an exercise that workout does not have (lists the ones it has), two dates, a date in another form',
    e1.code === 1 && e1.ej.code === 'not-found' && /home-gym logs add/.test(e1.ej.error) && e2.code === 1 && e2.ej.code === 'usage' && /--note/.test(e2.ej.error) && e3.code === 1 && e3.ej.code === 'usage' && e4.code === 1 && e4.ej.code === 'not-found' && /登階/.test(e4.ej.error)
    && e5.code === 1 && e5.ej.code === 'usage' && e6.code === 1 && e6.ej.code === 'usage' && commits(fm).length === 0 && (await recOn(D(-9), 'A')).rec.note === '睡得不好', [e1.err, e2.err, e3.err, e4.err, e5.err, e6.err]);
  const hpN = await run('an', ['help', 'logs']), hmN = await run('an', ['--help']);
  check('N17 the help lists both: day in the overview, logs note with its options in the overview and under help logs', /\n  day \[--date 日期\]/.test(hmN.out) && /logs note \[--date 日期\]/.test(hmN.out) && /--item 動作=文字/.test(hpN.out) && /--replace/.test(hpN.out) && /--log 哪一筆/.test(hpN.out), [hmN.out.length, hpN.out.length]);
  // ---------- N'' 課表以外的運動（activities） ----------
  {   // 自己一個範圍：裡面的名字不跟別段撞
  const actsOf = async u => (await rawList(`users/${u}/activities`)).map(d => ({ id: d.id, f: d.f, rec: JSON.parse(d.f.d) })).sort((x, y) => String(x.rec.date + (x.rec.startedAt || '')).localeCompare(String(y.rec.date + (y.rec.startedAt || ''))));
  const GARMIN = [
    { activityId: 93000000001, activityName: '河濱晨跑', startTimeLocal: F(-3) + ' 06:31:05', activityType: { typeKey: 'running' }, distance: 5012.34, duration: 1834.52, movingDuration: 1820, averageHR: 142, maxHR: 165, calories: 312.6, elevationGain: 23.4, averageRunningCadenceInStepsPerMinute: 171.3, steps: 5230, aerobicTrainingEffect: 3.14, activityTrainingLoad: 87.6 },
    { activityId: 93000000002, activityName: '泳池', startTimeLocal: F(-2) + ' 19:00:00', activityType: { typeKey: 'lap_swimming' }, distance: 1000, duration: 1500.4, poolLength: 2500, unitOfPoolLength: { factor: 100 }, activeLengths: 40, strokes: 812, averageSwolf: 38, steps: 0 },
  ];
  const gF = file('garmin.json', GARMIN);
  fm = P.log.length;
  const chk = await run('an', ['activities', 'check', gF]), n0 = (await actsOf(an.uid)).length, cm0 = commits(fm).length;
  r = await run('an', ['activities', 'add', gF]);
  const ac1 = await actsOf(an.uid), cmA = commits(fm), wA = cmA.length === 1 ? JSON.parse(cmA[0].body).writes.map(w => (w.delete ? 'del ' + w.delete : 'set ' + w.set).replace(an.uid, 'ME')) : [];
  check('N18 activities check / add with a Garmin export: check reports what it would add and writes nothing; add stores each activity as { id, d, _u, _s } under its Garmin id, in one commit, with its delete mark cleared; each kind keeps its own figures',
    chk.code === 0 && chk.json.ok === true && chk.json.dryRun === true && chk.json.added === 2 && n0 === 0 && cm0 === 0
    && r.code === 0 && r.json.ok === true && r.json.added === 2 && r.json.updated === 0 && r.json.unchanged === 0 && eq(r.json.warnings, []) && eq(r.json.activities, [{ id: 'garmin-93000000001', date: F(-3), type: 'running', title: '河濱晨跑' }, { id: 'garmin-93000000002', date: F(-2), type: 'swimming', title: '泳池' }])
    && eq(wA, ['set users/ME/activities/garmin-93000000001', 'del users/ME/gone/activities_garmin-93000000001', 'set users/ME/activities/garmin-93000000002', 'del users/ME/gone/activities_garmin-93000000002'])
    && ac1.length === 2 && eq(Object.keys(ac1[0].f).sort(), ['_s', '_u', 'd', 'id']) && ac1[0].f.id === 'garmin-93000000001' && isTime(ac1[0].f._s) && Number.isInteger(ac1[0].f._u)
    && eq({ ...ac1[0].rec, addedAt: 0 }, { id: 'garmin-93000000001', date: F(-3), startedAt: F(-3) + 'T06:31:05', type: 'running', title: '河濱晨跑', durationSec: 1835, distanceM: 5012, elevGainM: 23, avgCadence: 171, steps: 5230, movingSec: 1820, avgHr: 142, maxHr: 165, calories: 313, aerobicTE: 3.1, trainingLoad: 88, source: 'garmin', sourceId: '93000000001', addedAt: 0 })
    && eq({ ...ac1[1].rec, addedAt: 0 }, { id: 'garmin-93000000002', date: F(-2), startedAt: F(-2) + 'T19:00:00', type: 'swimming', sport: 'lap_swimming', title: '泳池', durationSec: 1500, distanceM: 1000, poolLengthM: 25, lengths: 40, strokes: 812, avgSwolf: 38, source: 'garmin', sourceId: '93000000002', addedAt: 0 }),
    [chk.out || chk.err, r.out || r.err, wA, ac1.map(x => x.rec)]);
  const ROWS = [JSON.stringify({ activity_id: 93000000003, date: F(-5), start_local: F(-5) + ' 07:00:00', type: 'road_biking', name: '河堤', distance_m: 30500, duration_s: 4380, avg_hr: 131, elev_gain: 210, rpe: 60, feel: 75 }),
    JSON.stringify({ type: 'walking', date: F(-1), durationSec: 1800, distanceM: 2400, steps: 3100, avgPowerW: 50, note: '飯後散步' })].join('\n') + '\n';
  fm = P.log.length;
  r = await run('an', ['activities', 'add', '-'], { input: ROWS });
  const ac2 = await actsOf(an.uid), ride = (ac2.find(x => x.rec.type === 'cycling') || {}).rec || {}, walk = (ac2.find(x => x.rec.type === 'walking') || {}).rec || {};
  const fm2 = P.log.length, again = await run('an', ['activities', 'add', '-'], { input: ROWS }), againG = await run('an', ['activities', 'add', gF]), cmAgain = commits(fm2).length;
  const upF = file('garmin2.json', [{ ...GARMIN[0], activityName: '河濱晨跑（改名）' }]), upA = await run('an', ['activities', 'add', upF]), ac3 = await actsOf(an.uid);
  check('N19 activities add - reads standard input, one object per line, mixing a row from a local database (Garmin\'s 0–100 effort and feel become 1–10 and 1–5) with one written by hand (a figure that does not belong to walking is left out and listed as a warning); sending the same things again writes nothing; a changed Garmin activity replaces its record',
    r.code === 0 && r.json.added === 2 && r.json.warnings.length === 1 && /avgPowerW/.test(r.json.warnings[0]) && ac2.length === 4
    && eq({ ...ride, addedAt: 0 }, { id: 'garmin-93000000003', date: F(-5), startedAt: F(-5) + 'T07:00:00', type: 'cycling', sport: 'road_biking', title: '河堤', durationSec: 4380, distanceM: 30500, elevGainM: 210, avgHr: 131, rpe: 6, feel: 4, source: 'garmin', sourceId: '93000000003', addedAt: 0 })
    && /^act_[a-z0-9]+$/.test(walk.id) && eq({ ...walk, id: 0, addedAt: 0 }, { id: 0, date: F(-1), type: 'walking', title: '走路', durationSec: 1800, distanceM: 2400, steps: 3100, note: '飯後散步', source: 'manual', addedAt: 0 })
    && again.code === 0 && again.json.added === 0 && again.json.unchanged === 2 && againG.code === 0 && againG.json.unchanged === 2 && cmAgain === 0
    && upA.code === 0 && upA.json.updated === 1 && upA.json.added === 0 && ac3.length === 4 && ac3.find(x => x.id === 'garmin-93000000001').rec.title === '河濱晨跑（改名）' && ac3.find(x => x.id === 'garmin-93000000001').rec.addedAt === ac1[0].rec.addedAt,
    [r.out || r.err, again.out || again.err, againG.out || againG.err, upA.out || upA.err, cmAgain]);
  r = await run('an', ['activities', '--days', '14']);
  const lsSwim = await run('an', ['activities', '--type', '游泳', '--all']), lsText = await run('an', ['activities', '--text']), lsBad = await run('an', ['activities', '--type', '飛行傘']), lsBao = await run('an', ['activities', '--who', '阿寶']), lsOld = await run('an', ['activities', '--until', F(-300)]);
  const tl = lsText.out.trim().split('\n');
  check('N20 activities lists them oldest first with the weekday and the pace or speed worked out; --type (also in Chinese) keeps one kind; --text prints one line each; a kind it does not know is a usage error; a coach reads a student\'s (none yet); an empty range says so in text',
    r.code === 0 && r.json.who.me === true && r.json.count === 4 && eq(r.json.activities.map(x => x.type), ['cycling', 'running', 'swimming', 'walking']) && r.json.activities[0].speedKmh === 25.1 && r.json.activities[1].paceSecPerKm === 366 && r.json.activities[2].paceSecPer100m === 150 && r.json.activities[3].paceSecPerKm === 750 && /^週[日一二三四五六]$/.test(r.json.activities[0].weekday)
    && lsSwim.code === 0 && lsSwim.json.count === 1 && lsSwim.json.activities[0].poolLengthM === 25
    && lsText.code === 0 && tl.length === 4 && tl[0] === `- ${F(-5)}（週${WD[addDays(NOW, -5).getDay()]}）單車　河堤　1:13:00　30.5 公里　時速 25.1 公里／小時　平均心率 131` && tl[1].includes('河濱晨跑（改名）　30:35　5.01 公里　配速 6:06／公里　平均心率 142') && tl[2].endsWith('游泳　泳池　25:00　1 公里　配速 2:30／100 公尺') && tl[3].endsWith('走路　30:00　2.4 公里　配速 12:30／公里　筆記：飯後散步')
    && lsBad.code === 1 && lsBad.ej.code === 'usage' && /--type/.test(lsBad.ej.error) && /running（跑步）/.test(lsBad.ej.error) && lsBao.code === 0 && lsBao.json.count === 0 && lsBao.json.who.name === '阿寶'
    && lsOld.code === 0 && lsOld.json.count === 0 && (await run('an', ['activities', '--until', F(-300), '--text'])).out.trim() === '（這段時間沒有其他運動的紀錄）',
    [r.out.slice(0, 300), lsText.out, lsBad.err, lsBao.out.slice(0, 120)]);
  fm = P.log.length;
  const badF = file('bad-acts.json', [{ type: 'walking', durationSec: 600 }, { type: 'running', date: F(-1) }, { type: 'swimming', durationSec: 900, avgHr: 999 }]), futF = file('future-acts.json', { activities: [{ type: 'walking', date: F(2), durationSec: 600 }] }), junkF = file('junk-acts.json', '這不是 JSON');
  const eb = await run('an', ['activities', 'add', badF]), ef = await run('an', ['activities', 'add', futF]), ej = await run('an', ['activities', 'add', junkF]), en = await run('an', ['activities', 'add', path.join(WORK, 'files', 'nope.json')]), ea = await run('an', ['activities', 'add']), es = await run('an', ['activities', 'upload', gF]);
  check('N21 activities add refuses the whole file when any item is wrong, naming the item and the field (exit 1, nothing written): a missing duration and a heart rate out of range; a day that has not come; a file that is not JSON; a missing file; no file; an unknown sub-command',
    eb.code === 1 && eb.ej.code === 'invalid' && /2 個地方要改/.test(eb.ej.error) && eb.ej.details.length === 2 && /^第 2 筆/.test(eb.ej.details[0]) && /durationSec/.test(eb.ej.details[0]) && /^第 3 筆/.test(eb.ej.details[1]) && /avgHr/.test(eb.ej.details[1])
    && ef.code === 1 && ef.ej.code === 'invalid' && /還沒到/.test(ef.ej.details[0]) && ej.code === 1 && ej.ej.code === 'invalid' && /讀不懂/.test(ej.ej.error) && en.code === 1 && en.ej.code === 'not-found' && ea.code === 1 && ea.ej.code === 'usage' && es.code === 1 && es.ej.code === 'usage'
    && commits(fm).length === 0 && (await actsOf(an.uid)).length === 4, [eb.err, ef.err, ej.err, en.err, ea.err, es.err]);
  fm = P.log.length;
  r = await run('an', ['activities', 'remove', 'garmin-93000000002']);
  const goneDoc = await raw(`users/${an.uid}/gone/activities_garmin-93000000002`), ac4 = await actsOf(an.uid), rmAgain = await run('an', ['activities', 'remove', 'garmin-93000000002']), rmNone = await run('an', ['activities', 'remove']);
  const back = await run('an', ['activities', 'add', gF]), goneAfter = await raw(`users/${an.uid}/gone/activities_garmin-93000000002`);
  check('N22 activities remove deletes one of my records and leaves the delete mark the page syncs on ({ st: "activities", id, _u, _s }); removing it again, or with no id, is an error; adding the activity back clears the mark',
    r.code === 0 && r.json.ok === true && eq(r.json.removed, { id: 'garmin-93000000002', date: F(-2), type: 'swimming', title: '泳池' }) && ac4.length === 3 && !ac4.some(x => x.id === 'garmin-93000000002')
    && goneDoc && goneDoc.st === 'activities' && goneDoc.id === 'garmin-93000000002' && Number.isInteger(goneDoc._u) && isTime(goneDoc._s) && eq(Object.keys(goneDoc).sort(), ['_s', '_u', 'id', 'st'])
    && rmAgain.code === 1 && rmAgain.ej.code === 'not-found' && rmNone.code === 1 && rmNone.ej.code === 'usage'
    && back.code === 0 && back.json.added === 1 && back.json.updated === 1 && goneAfter === null && (await actsOf(an.uid)).length === 4, [r.out || r.err, goneDoc, rmAgain.err, back.out || back.err]);
  const many = Array.from({ length: 70 }, (_, i) => ({ activityId: 94000000000 + i, activityName: '第 ' + (i + 1) + ' 次', startTimeLocal: F(-10 - i) + ' 06:00:00', activityType: { typeKey: i % 2 ? 'running' : 'walking' }, distance: 3000 + i, duration: 1500 + i }));
  fm = P.log.length;
  r = await run('an', ['activities', 'add', file('many.json', many)]);
  const cmM = commits(fm).map(c => JSON.parse(c.body).writes.length);
  check('N23 a long export goes up in several requests of at most 60 writes each (70 activities: 60 + 60 + 20), all of it stored', r.code === 0 && r.json.added === 70 && eq(cmM, [60, 60, 20]) && (await actsOf(an.uid)).length === 74, [r.err, cmM]);
  const dy = await run('an', ['day', '--date', F(-3)]), smA = await run('an', ['summary', '--weeks', '2']), smT = await run('an', ['summary', '--weeks', '2', '--text']), hA = await run('an', ['help', 'activities']), hO = await run('an', ['--help']);
  check('N24 they also show in day (that day\'s activities) and in summary (a section of their own in JSON, and an 其他運動 section at the end of the text); the overview and help activities describe the command, the three forms it accepts and piping a Garmin export in',
    dy.code === 0 && dy.json.activities.length >= 1 && dy.json.activities.some(x => x.id === 'garmin-93000000001' && x.paceSecPerKm === 366) && Array.isArray(dy.json.logs)
    && smA.code === 0 && smA.json.activities.count >= 4 && smA.json.activities.weeks.length === 2 && typeof smA.json.activities.byType.running.distanceM === 'number' && Array.isArray(smA.json.weeks) && Array.isArray(smA.json.exercises)
    && smT.code === 0 && /\n\n其他運動\n- 總共 \d+ 次、/.test(smT.out) && smT.out.indexOf('其他運動') > smT.out.indexOf('每個動作')
    && /\n  activities \[--who 誰\]/.test(hO.out) && /activities add <檔案 或 ->/.test(hO.out) && /activities remove <id>/.test(hO.out) && /\| home-gym activities add -/.test(hO.out)
    && hA.code === 0 && ['Garmin Connect', 'activity_id', 'activity/v1', 'durationSec', '--type 種類', 'rowing 划船', 'warnings', '| home-gym activities add -', 'activities remove garmin-'].every(t => hA.out.includes(t)),
    [dy.out.slice(0, 200), smA.out.slice(0, 100), smT.out.slice(-300), hA.out.length]);
  }
  // ---------- N''' 個人最佳（bests） ----------
  {   // 自己一個範圍：裡面的名字不跟別段撞
  const BM = await import(pathToFileURL(path.join(LIB, 'bests.mjs')).href);
  const recsOf = async (u, st) => (await rawList(`users/${u}/${st}`)).map(d => JSON.parse(d.f.d));
  const bWalk = await run('bao', ['activities', 'add', file('bao-walk.json', [{ type: 'walking', date: F(-1), durationSec: 1500, distanceM: 2000 }, { type: 'walking', date: F(-4), durationSec: 1500, distanceM: 2000 }])]);
  const anActs = await recsOf(an.uid, 'activities'), anLogsB = await recsOf(an.uid, 'logs'), wantB = BM.bestsOf({ logs: anLogsB, activities: anActs, groupOf: EXN.bestGroupOf(await recsOf(an.uid, 'exercises')) });
  const baoWant = BM.bestsOf({ logs: await recsOf(bao.uid, 'logs'), activities: await recsOf(bao.uid, 'activities'), groupOf: EXN.bestGroupOf(await recsOf(bao.uid, 'exercises')) });
  const urls = m => P.log.slice(m).map(q => q.method + ' ' + q.url), rowB = (j, type, key) => ((((j || {}).activities || []).find(g => g.type === type) || { rows: [] }).rows.find(x => x.key === key) || null);
  let bm = P.log.length;
  const bj = await run('an', ['bests']), bjUrls = urls(bm), bjWrites = commits(bm).length;
  bm = P.log.length;
  const bRun = await run('an', ['bests', '--type', '跑步']), bRunUrls = urls(bm);
  const bStr = await run('an', ['bests', '--type', 'strength']), bTxt = await run('an', ['bests', '--text']), bBadT = await run('an', ['bests', '--type', '飛行傘']);
  bm = P.log.length;
  const bBao = await run('an', ['bests', '--who', '阿寶']), bBaoUrls = urls(bm), bBaoTxt = await run('an', ['bests', '--who', '阿寶', '--type', 'walking', '--text']), bSelf = await run('bao', ['bests']);
  const bUp = await run('bao', ['bests', '--who', '小安']), bOut = await run('out', ['bests']), hB = await run('an', ['help', 'bests']), hOv = await run('an', ['--help']);
  const run5 = rowB(bj.json, 'running', 'fastest5k'), swim = rowB(bj.json, 'swimming', 'fastest100m');
  check('N25 bests prints the personal bests worked out from what is stored (the same as bestsOf on the raw records): per kind of activity, each row with its date and the id of the activity; per exercise the best single set of a finished workout; it reads three lists (activities, records, and the exercise library for the names that count as one exercise) and one\'s own custom bests, and writes nothing',
    bWalk.code === 0 && bj.code === 0 && bj.json.who.me === true && eq({ activities: bj.json.activities, strength: bj.json.strength }, wantB) && wantB.activities.length >= 4 && wantB.strength.length >= 1
    && eq(bj.json.activities.map(g => g.type), ['running', 'cycling', 'swimming', 'walking'].filter(t => wantB.activities.some(g => g.type === t))) && bj.json.activities.every(g => g.rows.every(x => anActs.some(v => v.id === x.id && v.date === x.date && v.type === g.type)))
    && run5 && run5.label === '5 公里最快' && /^\d+:\d\d$/.test(run5.text) && run5.value === Math.min(...anActs.filter(v => v.type === 'running' && v.distanceM >= 5000 && v.distanceM <= 5400).map(v => Math.round(v.durationSec / v.distanceM * 5000)))
    && swim && swim.value === 150 && swim.text === '2:30'
    && bj.json.strength.every(x => anLogsB.some(l => l.id === x.logId && l.status === 'done' && l.date === x.date && l.items.some(it => it.exerciseId === x.exerciseId && it.name === x.name && !it.skipped)))
    && eq(bjUrls.filter(u => u.includes('/api/read')).length, 4) && bjWrites === 0,
    [bWalk.err, bj.out.slice(0, 500), bjUrls, wantB.activities.map(g => [g.type, g.rows.length]), wantB.strength.length]);
  check('N26 bests --type keeps one kind (also in Chinese) and then reads only the activities (and one\'s own custom bests); --type strength gives the exercises; --text prints a section per kind with one line per row; a kind it does not know is a usage error',
    bRun.code === 0 && eq(bRun.json.activities, wantB.activities.filter(g => g.type === 'running')) && eq(bRun.json.strength, []) && eq(bRunUrls.filter(u => u.includes('/api/read')).length, 2)
    && bStr.code === 0 && eq(bStr.json.strength, wantB.strength) && eq(bStr.json.activities, wantB.activities.filter(g => g.type === 'strength'))
    && bTxt.code === 0 && bTxt.out.trim() === BM.bestsText(wantB) && bTxt.out.startsWith('跑步\n- 最長距離　') && /\n訓練動作（單獨一組最好的一次）\n- /.test(bTxt.out) && /\n- 5 公里最快　\d+:\d\d　\d{4}-\d\d-\d\d\n/.test(bTxt.out)
    && bBadT.code === 1 && bBadT.ej.code === 'usage' && /--type/.test(bBadT.ej.error) && /running（跑步）/.test(bBadT.ej.error),
    [bRun.out.slice(0, 200), bRunUrls, bStr.out.slice(0, 200), bTxt.out, bBadT.err]);
  check('N27 a coach reads a student\'s bests with --who (two equal walks: the earlier one holds the best); the student gets the same; a student cannot read the coach\'s, and someone off the family list gets only their own (empty) bests; the overview and help bests describe the command and how the distance bests are estimated',
    bBao.code === 0 && bBao.json.who.name === '阿寶' && !bBao.json.who.me && eq({ activities: bBao.json.activities, strength: bBao.json.strength }, baoWant)
    && eq(rowB(bBao.json, 'walking', 'longestDistance'), { key: 'longestDistance', label: '最長距離', text: '2 公里', value: 2000, date: F(-4), id: rowB(bBao.json, 'walking', 'longestTime').id }) && rowB(bBao.json, 'walking', 'longestTime').date === F(-4)
    && bBaoTxt.code === 0 && bBaoTxt.out.trim() === `走路\n- 最長距離　2 公里　${F(-4)}\n- 最久　25:00　${F(-4)}`
    && bSelf.code === 0 && bSelf.json.who.me === true && eq([bSelf.json.activities, bSelf.json.strength], [bBao.json.activities, bBao.json.strength])
    && bUp.code === 1 && bUp.out === '' && !!bUp.ej && bOut.code === 0 && bOut.json && bOut.json.who.me === true && eq(bOut.json.activities, []) && eq(bOut.json.strength, [])
    && /\n  bests \[--who 誰\] \[--type 種類\] \[--text\]/.test(hOv.out)
    && hB.code === 0 && ['home-gym bests [--who 誰] [--type 種類] [--text]', '5 公里、10 公里、半程馬拉松、全程馬拉松最快', '1 到 1.08 倍', '估的', '比較早的那一次是最佳', 'strength 是重訓', '跳過的動作不算', 'home-gym bests --who 媽媽 --type strength --text'].every(t => hB.out.includes(t)),
    [bBao.out.slice(0, 300), bBaoUrls, bBaoTxt.out, bUp.err, bOut.err, hB.out.length]);
  }
  // ---------- N28–N31 動作的其他名稱（exercises alias）；存課表時照名稱對動作 ----------
  // 用小美的帳號：她的動作庫是這裡放的四個動作（深蹲和背蹲舉是分開建的兩筆，各有一筆做完的紀錄；背蹲舉標了分開算）
  {
  const EN = await import(pathToFileURL(path.join(LIB, 'exercise-names.mjs')).href);
  const mEx = {
    chair: { id: 'chair-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], description: '坐下再站起來。', cues: ['膝蓋對準腳尖'], equipment: '椅子', primaryVideoId: null, createdAt: '2026-11-01T00:00:00.000Z' },
    plank: { id: 'plank', name: '棒式', bodyParts: ['核心'], description: '撐住。', cues: [], equipment: '', primaryVideoId: 'vid1', createdAt: '2026-11-01T00:00:00.000Z', catalogId: 'Plank' },
    squat: { id: 'squat', name: '深蹲', bodyParts: ['大腿前側', '臀部'], description: '', cues: [], equipment: '槓鈴', primaryVideoId: null, createdAt: '2026-11-01T00:00:00.000Z' },
    back: { id: 'back-squat', name: '背蹲舉', bodyParts: ['大腿前側'], description: '', cues: [], equipment: '槓鈴', primaryVideoId: null, createdAt: '2026-11-02T00:00:00.000Z', apart: true },   // 跟深蹲同義詞表同一列，本來會自己算在一起：先標分開算
  };
  for (const e of Object.values(mEx)) await seedRec(mei.uid, 'exercises', e);
  const mp = { id: 'mp1', title: '小美的重訓', weekOf: D(-7), notes: '', sessions: [{ id: 's1', title: '腿', day: '', items: [{ exerciseId: 'back-squat', ...Pn(2, 5, { kg: 50 }) }, { exerciseId: 'squat', ...Pn(3, 8, { kg: 40 }) }] }], importedAt: D(-7) + 'T00:00:00.000Z' };
  await seedRec(mei.uid, 'plans', mp);
  await seedRec(mei.uid, 'logs', LOG('lmA', D(-8), mp, 0, [ITEM(mEx.squat, Pn(3, 8, { kg: 40 }), SETS([8, 8, 8], { kg: 40 }))]));
  await seedRec(mei.uid, 'logs', LOG('lmB', D(-5), mp, 0, [ITEM(mEx.back, Pn(2, 5, { kg: 50 }), SETS([5, 5], { kg: 50 }))]));
  const exDoc = async id => { const f = await raw(`users/${mei.uid}/exercises/${id}`); return f ? { f, rec: JSON.parse(f.d) } : null; };
  const exIds = async () => (await rawList(`users/${mei.uid}/exercises`)).map(d => d.id).sort();
  const writesOf = m => commits(m).flatMap(c => JSON.parse(c.body).writes);
  const paths = ws => ws.map(w => (w.set ? 'set ' + w.set : w.update ? 'update ' + w.update : 'delete ' + w.delete).replace(`users/${mei.uid}/`, '')).sort();

  /* N28 多記幾個名稱 */
  let m = P.log.length;
  const al1 = await run('mei', ['exercises', 'alias', '椅子深蹲', '--add', '坐到站', '--add', 'Chair Squat']), w1 = writesOf(m), n1c = commits(m).length, d1 = await exDoc('chair-squat');
  m = P.log.length;
  const al2 = await run('mei', ['exercises', 'alias', 'chair-squat', '--add', '坐到站', '--add', 'chair  squat!', '--add', '椅子深蹲']), n2c = commits(m).length, d2 = await exDoc('chair-squat');
  const al3 = await run('mei', ['exercises', 'alias', '坐到站', '--add', '椅子坐站', '--remove', 'CHAIR SQUAT']), d3 = await exDoc('chair-squat');
  const al4 = await run('mei', ['exercises', 'alias', 'Chair-Squat', '--add', 'Chair Squat']);
  const ls1 = await run('mei', ['exercises']), lsT = await run('mei', ['exercises', '--text']), others = [await exDoc('plank'), await exDoc('squat'), await exDoc('back-squat')];
  const WANT_AL = ['坐到站', '椅子坐站', 'Chair Squat'];
  check('N28 exercises alias --add records further names on one exercise of my own library (found by id, name or a name already recorded): one commit that rewrites that record only, keeps every other field and stamps the server\'s time; names it already has (compared without case, spaces or punctuation) change nothing and write nothing; --remove takes a name off; the library lists them as aliases and --text as 「也叫」',
    al1.code === 0 && eq(al1.json, { ok: true, changed: true, exercise: { id: 'chair-squat', name: '椅子深蹲', aliases: ['坐到站', 'Chair Squat'] }, added: ['坐到站', 'Chair Squat'] })
    && n1c === 1 && eq(paths(w1), ['delete gone/exercises_chair-squat', 'set exercises/chair-squat']) && eq(d1.rec, { ...mEx.chair, aliases: ['坐到站', 'Chair Squat'] }) && isTime(d1.f._s) && Number.isInteger(d1.f._u) && d1.f.id === 'chair-squat'
    && al2.code === 0 && eq(al2.json, { ok: true, changed: false, exercise: { id: 'chair-squat', name: '椅子深蹲', aliases: ['坐到站', 'Chair Squat'] } }) && n2c === 0 && d2.f._s === d1.f._s
    && al3.code === 0 && al3.json.changed === true && eq(al3.json.exercise.aliases, ['坐到站', '椅子坐站']) && eq(al3.json.added, ['椅子坐站']) && eq(al3.json.removed, ['CHAIR SQUAT']) && eq(d3.rec.aliases, ['坐到站', '椅子坐站'])
    && al4.code === 0 && eq(al4.json.exercise.aliases, WANT_AL)
    && ls1.code === 0 && ls1.json.count === 4 && eq(ls1.json.exercises.find(e => e.id === 'chair-squat'), { id: 'chair-squat', name: '椅子深蹲', key: KEY('椅子深蹲'), aliases: WANT_AL, bodyParts: ['大腿前側', '臀部'], equipment: '椅子', description: '坐下再站起來。', cues: ['膝蓋對準腳尖'] })
    && ls1.json.exercises.filter(e => e.id !== 'chair-squat').every(e => !('aliases' in e) && !('same' in e))
    && lsT.code === 0 && lsT.out.includes('- chair-squat｜椅子深蹲｜大腿前側、臀部｜也叫 坐到站、椅子坐站、Chair Squat\n') && /^- plank｜棒式｜核心$/m.test(lsT.out)
    && others.every(x => !('_s' in x.f) && !('aliases' in x.rec)),
    [al1.out || al1.err, paths(w1), d1, al2.out || al2.err, al3.out || al3.err, al4.out || al4.err, ls1.out.slice(0, 600), lsT.out]);

  /* N28b 示範影片（exercises demo）：一支 YouTube 影片只播一段；拿掉；網址不對什麼都不寫 */
  m = P.log.length;
  const dm1 = await run('mei', ['exercises', 'demo', '椅子坐站', 'https://www.youtube.com/watch?v=AbCdEfGhIjK&t=12', '--to', '0:47']), dd1 = await exDoc('chair-squat'), dn1 = commits(m).length;
  m = P.log.length;
  const dm2 = await run('mei', ['exercises', 'demo', 'chair-squat', 'https://youtu.be/nope']), dn2 = commits(m).length;
  const dm3 = await run('mei', ['exercises', 'demo', 'chair-squat', '--clear']), dd3 = await exDoc('chair-squat');
  check('N28b exercises demo links a YouTube video (a segment of it) as the demo of one exercise of my own library, found by any of its names; a URL that is not a video writes nothing; --clear takes it off again, every other field kept',
    dm1.code === 0 && eq(dm1.json, { ok: true, changed: true, exercise: { id: 'chair-squat', name: '椅子深蹲', demo: { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', from: 12, to: 47 } } }) && dn1 === 1
    && eq(dd1.rec, { ...mEx.chair, aliases: WANT_AL, yt: { id: 'AbCdEfGhIjK', from: 12, to: 47 } })
    && dm2.code !== 0 && /不是一支 YouTube 影片的網址/.test(dm2.err) && dn2 === 0
    && dm3.code === 0 && dm3.json.changed === true && dm3.json.exercise.demo === null && eq(dd3.rec, { ...mEx.chair, aliases: WANT_AL }),
    [dm1.out || dm1.err, dd1 && dd1.rec, dm2.out || dm2.err, dn2, dm3.out || dm3.err, dd3 && dd3.rec]);

  /* N29 課表只寫名稱：對到已有的動作，只新建真的沒有的 */
  const newId = EN.idFromName('踮腳尖', new Set());
  const BYNAME = { schema: 'workout-plan/v1', title: '只寫名稱的課表', weekOf: D(0),
    exercises: [{ name: '坐到站', bodyParts: ['大腿前側'] }, { id: 'front-plank', name: 'Front Plank', catalogId: 'Plank', bodyParts: ['核心'] }, { name: '踮腳尖', bodyParts: ['小腿'], description: '扶著椅背。' }, { name: 'Wall Push-up', bodyParts: ['胸'] }],
    sessions: [{ title: '甲', items: [{ exerciseId: '坐到站', sets: 3, reps: 10 }, { exerciseId: 'front-plank', sets: 2, durationSec: 20 }, { exerciseId: '踮腳尖', sets: 2, reps: 12 }, { exerciseId: 'Wall Push-up', sets: 2, reps: 8 }, { exerciseId: 'chair squat', sets: 1, reps: 5 }] }] };
  const WANT_M = [{ given: '坐到站', id: 'chair-squat', name: '椅子深蹲', by: 'alias' }, { given: 'Front Plank', id: 'plank', name: '棒式', by: 'catalogId' }, { given: 'chair squat', id: 'chair-squat', name: '椅子深蹲', by: 'alias' }];
  const WANT_C = [{ id: newId, name: '踮腳尖', key: KEY('踮腳尖') }, { id: 'wall-push-up', name: 'Wall Push-up', key: KEY('wall push up') }];
  const byFile = file('byname.json', BYNAME), chairBefore = await exDoc('chair-squat');
  m = P.log.length;
  const pc = await run('mei', ['plans', 'check', byFile]), pcWrites = commits(m).length, idsDry = await exIds();
  m = P.log.length;
  const pa = await run('mei', ['plans', 'add', byFile]), paC = commits(m), paW = writesOf(m), idsAfter = await exIds();
  const planDoc = (await rawList(`users/${mei.uid}/plans`)).map(d => JSON.parse(d.f.d)).find(p => p.title === '只寫名稱的課表') || { sessions: [{ items: [] }] };
  const plankDoc = await exDoc('plank'), toeDoc = await exDoc(newId), wallDoc = await exDoc('wall-push-up'), chairAfter = await exDoc('chair-squat');
  m = P.log.length;
  const pa2 = await run('mei', ['plans', 'add', byFile]), pa2W = writesOf(m), idsAgain = await exIds(), plansNamed = (await rawList(`users/${mei.uid}/plans`)).map(d => JSON.parse(d.f.d)).filter(p => p.title === '只寫名稱的課表').length;
  const anExBefore = (await rawList(`users/${an.uid}/exercises`)).map(d => [d.id, d.f._s, d.f.d]), baoBox0 = (await rawList(`users/${bao.uid}/inbox`)).length;
  const asg = await run('an', ['plans', 'assign', file('byname-assign.json', { schema: 'workout-plan/v1', title: '只寫名稱、派給學生', weekOf: D(0), exercises: [{ name: '椅子深蹲' }, { name: '靠牆伏地挺身（新的）', bodyParts: ['胸'], new: true }], sessions: [{ title: '甲', items: [{ exerciseId: '椅子深蹲', sets: 2, reps: 8 }, { exerciseId: '靠牆伏地挺身（新的）', sets: 2, reps: 6 }] }] }), '--room', '週六班', '--to', '阿寶']);
  const baoBox = (await rawList(`users/${bao.uid}/inbox`)).map(d => JSON.parse(d.f.d)).find(x => x.plan && x.plan.title === '只寫名稱、派給學生') || { plan: { exercises: [], sessions: [{ items: [] }] } };
  check('N29 a plan that gives its exercises by name only, with no lookup first: plans check says what would be matched and created and writes nothing; plans add reuses the exercises the names (or recorded other names) belong to, creates only the two that are really new with ids of its own (each with its row of the synonym table as key), and stores the plan with the library\'s ids — in one commit; an exercise matched by its catalogue id under a new name gets that name recorded; adding the same file again creates nothing; assigning to a student matches against the coach\'s own library without writing to it',
    pc.code === 0 && pc.json.ok === true && pc.json.saved === false && pc.json.dryRun === true && eq(pc.json.matched, WANT_M) && eq(pc.json.created, WANT_C) && eq(pc.json.similar, []) && pcWrites === 0 && idsDry.length === 4
    && /^ex-[a-z0-9]{7}$/.test(newId)
    && pa.code === 0 && pa.json.ok === true && pa.json.saved === true && pa.json.replaced === false && eq(pa.json.matched, WANT_M) && eq(pa.json.created, WANT_C) && eq(pa.json.similar, []) && eq(pa.json.exercises, { added: [newId, 'wall-push-up'], updated: ['plank'] })
    && paC.length === 1 && eq(paths(paW).filter(x => x.startsWith('set exercises/')), [`set exercises/${newId}`, 'set exercises/plank', 'set exercises/wall-push-up'].sort()) && paths(paW).filter(x => x.startsWith('set plans/')).length === 1
    && eq(idsAfter, ['back-squat', 'chair-squat', newId, 'plank', 'squat', 'wall-push-up'].sort())
    && eq(planDoc.sessions[0].items.map(i => i.exerciseId), ['chair-squat', 'plank', newId, 'wall-push-up', 'chair-squat'])
    && eq(plankDoc.rec, { ...mEx.plank, aliases: ['Front Plank'] }) && isTime(plankDoc.f._s)
    && toeDoc.rec.name === '踮腳尖' && toeDoc.rec.key === KEY('踮腳尖') && wallDoc.rec.key === KEY('wall push up') && eq(toeDoc.rec.bodyParts, ['小腿']) && toeDoc.rec.description === '扶著椅背。' && wallDoc.rec.name === 'Wall Push-up' && chairAfter.f._s === chairBefore.f._s && chairAfter.f.d === chairBefore.f.d
    && pa2.code === 0 && pa2.json.replaced === true && eq(pa2.json.created, []) && eq(pa2.json.matched.map(x => [x.given, x.id, x.by]), [['坐到站', 'chair-squat', 'alias'], ['Front Plank', 'plank', 'alias'], ['踮腳尖', newId, 'name'], ['Wall Push-up', 'wall-push-up', 'name'], ['chair squat', 'chair-squat', 'alias']])
    && eq(pa2.json.exercises.added, []) && !paths(pa2W).some(x => x === 'set exercises/plank' || x === 'set exercises/chair-squat') && eq(idsAgain, idsAfter) && plansNamed === 1
    && asg.code === 0 && eq(asg.json.assigned, ['阿寶']) && eq(asg.json.matched, [{ given: '椅子深蹲', id: 'chair-squat', name: '椅子深蹲', by: 'name' }]) && (await rawList(`users/${bao.uid}/inbox`)).length === baoBox0 + 1
    && eq(baoBox.plan.sessions[0].items.map(i => i.exerciseId), ['chair-squat', baoBox.plan.exercises[1] && baoBox.plan.exercises[1].id]) && baoBox.plan.exercises[0].id === 'chair-squat' && /^ex-[a-z0-9]{7}$/.test(baoBox.plan.exercises[1].id)
    && eq((await rawList(`users/${an.uid}/exercises`)).map(d => [d.id, d.f._s, d.f.d]), anExBefore),
    [pc.out || pc.err, pa.out || pa.err, paths(paW), idsAfter, planDoc.sessions[0].items.map(i => i.exerciseId), plankDoc, pa2.out || pa2.err, paths(pa2W), asg.out || asg.err, baoBox.plan]);

  /* N30 兩個動作其實是同一個 */
  const rawOf = async p => { const f = await raw(p); return f ? [f.d, f._s === undefined ? null : f._s] : null; };
  const keep0 = [await rawOf(`users/${mei.uid}/logs/lmA`), await rawOf(`users/${mei.uid}/logs/lmB`), await rawOf(`users/${mei.uid}/plans/mp1`), await rawOf(`users/${mei.uid}/exercises/squat`)];
  const sq = rows => rows.filter(x => /^(back-)?squat$/.test(x[0])).sort((x, y) => x[0].localeCompare(y[0]));   // 深蹲和背蹲舉那幾列
  const st0 = (await run('mei', ['bests', '--type', 'strength'])).json.strength.map(x => [x.exerciseId, x.name, x.logId, x.date]);
  m = P.log.length;
  const sa = await run('mei', ['exercises', 'alias', '背蹲舉', '--same-as', '深蹲']), saW = writesOf(m), saC = commits(m).length, backDoc = await exDoc('back-squat');
  const sa2 = await run('mei', ['exercises', 'alias', 'back-squat', '--same-as', 'squat']);
  const st1j = (await run('mei', ['bests', '--type', 'strength'])).json, st1 = st1j.strength.map(x => [x.exerciseId, x.name, x.logId, x.date]), sqBest = st1j.strength.find(x => x.exerciseId === 'squat') || {};
  const lgs = await run('mei', ['logs', '--all']), lB = ((lgs.json || {}).logs || []).find(l => l.date === D(-5)) || { items: [{}] }, lA = ((lgs.json || {}).logs || []).find(l => l.date === D(-8)) || { items: [{}] };
  const sm = await run('mei', ['summary', '--weeks', '4']), smEx = ((sm.json || {}).exercises || []).filter(x => /squat/.test(x.exerciseId) && x.exerciseId !== 'chair-squat');
  const ls2 = await run('mei', ['exercises']), sqRow = ((ls2.json || {}).exercises || []).find(e => e.id === 'squat') || {}, ls2T = await run('mei', ['exercises', '--text']);
  const shw = await run('mei', ['plans', 'show', 'mp1']), shwV1 = await run('mei', ['plans', 'show', 'mp1', '--v1']), dy = await run('mei', ['day', '--date', D(-5)]), pr = await run('mei', ['prompt']);
  const keep1 = [await rawOf(`users/${mei.uid}/logs/lmA`), await rawOf(`users/${mei.uid}/logs/lmB`), await rawOf(`users/${mei.uid}/plans/mp1`), await rawOf(`users/${mei.uid}/exercises/squat`)];
  const rev = await run('mei', ['exercises', 'alias', '深蹲', '--same-as', '背蹲舉']), self = await run('mei', ['exercises', 'alias', '深蹲', '--same-as', 'squat']);
  const nt1 = await run('mei', ['logs', 'note', '--date', D(-5), '--item', '深蹲=很穩']), afterNote = JSON.parse((await raw(`users/${mei.uid}/logs/lmB`)).d);
  const al5 = await run('mei', ['exercises', 'alias', 'squat', '--add', '後蹲']), nt2 = await run('mei', ['logs', 'note', '--date', D(-5), '--item', '後蹲=再加一點']), afterNote2 = JSON.parse((await raw(`users/${mei.uid}/logs/lmB`)).d);
  m = P.log.length;
  const ns = await run('mei', ['exercises', 'alias', '背蹲舉', '--not-same']), nsC = commits(m).length, backDoc2 = await exDoc('back-squat'), ns2 = await run('mei', ['exercises', 'alias', '背蹲舉', '--not-same']);
  const st2 = (await run('mei', ['bests', '--type', 'strength'])).json.strength.map(x => [x.exerciseId, x.name, x.logId, x.date]), ls3 = await run('mei', ['exercises']);
  check('N30 exercises alias --same-as says two entries of my library are one exercise: a single commit marks that one entry (sameAs) and rewrites no plan and no record; from then on bests, logs, day, summary, plans show and the prompt count the two as the one it points to (the name it was logged under stays in loggedAs; --v1 still exports what is stored), and the library lists one entry with the other under same; the reverse and "same as itself" are refused; a note can name the exercise by any of these names; --not-same puts everything back',
    eq(sq(st0), [['back-squat', '背蹲舉', 'lmB', D(-5)], ['squat', '深蹲', 'lmA', D(-8)]])   // 背蹲舉標了分開算：個人最佳也各比各的
    && sa.code === 0 && eq(sa.json, { ok: true, changed: true, exercise: { id: 'back-squat', name: '背蹲舉', sameAs: { id: 'squat', name: '深蹲' } } }) && saC === 1 && eq(paths(saW), ['delete gone/exercises_back-squat', 'set exercises/back-squat']) && eq(backDoc.rec, (({ apart, ...rest }) => ({ ...rest, sameAs: 'squat' }))(mEx.back))   // 標成同一個就拿掉分開算
    && sa2.code === 0 && sa2.json.changed === false
    && eq(sq(st1), [['squat', '深蹲', 'lmB', D(-5)]]) && sqBest.kind === 'weight' && sqBest.value === 50 && st1.length === st0.length - 1
    && lgs.code === 0 && lB.items[0].exerciseId === 'squat' && lB.items[0].name === '深蹲' && lB.items[0].loggedAs === '背蹲舉' && lA.items[0].exerciseId === 'squat' && !('loggedAs' in lA.items[0])
    && sm.code === 0 && smEx.length === 1 && smEx[0].exerciseId === 'squat' && smEx[0].name === '深蹲' && smEx[0].times === 2 && smEx[0].lastDate === D(-5)
    && ls2.code === 0 && ls2.json.count === 5 && !ls2.json.exercises.some(e => e.id === 'back-squat') && eq(sqRow.same, [{ id: 'back-squat', name: '背蹲舉' }]) && ls2T.out.includes('- squat｜深蹲｜大腿前側、臀部｜也叫 背蹲舉\n')
    && shw.code === 0 && eq(shw.json.sessions[0].items.map(i => [i.exerciseId, i.name]), [['squat', '深蹲'], ['squat', '深蹲']]) && shwV1.code === 0 && eq(shwV1.json.sessions[0].items.map(i => i.exerciseId), ['back-squat', 'squat'])
    && dy.code === 0 && dy.json.logs[0].items[0].exerciseId === 'squat' && dy.json.logs[0].items[0].loggedAs === '背蹲舉'
    && pr.code === 0 && pr.out.includes('\n## 同一個動作的其他名稱\n') && pr.out.includes('\n- squat｜深蹲：背蹲舉\n') && pr.out.includes('\n- chair-squat｜椅子深蹲：坐到站、椅子坐站、Chair Squat\n') && pr.out.includes('\n- plank｜棒式：Front Plank') && !/^- back-squat｜/m.test(pr.out)
    && eq(keep0, keep1)
    && rev.code === 1 && rev.ej.code === 'invalid' && /--not-same/.test(rev.ej.error) && self.code === 1 && self.ej.code === 'invalid'
    && nt1.code === 0 && nt1.json.changed === true && afterNote.items[0].exerciseId === 'back-squat' && afterNote.items[0].name === '背蹲舉' && afterNote.items[0].note === '很穩'
    && al5.code === 0 && eq(al5.json.exercise.aliases, ['後蹲']) && nt2.code === 0 && afterNote2.items[0].note === '很穩\n再加一點'
    && ns.code === 0 && eq(ns.json, { ok: true, changed: true, exercise: { id: 'back-squat', name: '背蹲舉' }, similar: [{ id: 'squat', name: '深蹲' }] }) && nsC === 1 && eq(backDoc2.rec, mEx.back) && ns2.code === 0 && ns2.json.changed === false
    && eq(st2, st0) && ls3.json.count === 6 && ls3.json.exercises.some(e => e.id === 'back-squat') && !('same' in ls3.json.exercises.find(e => e.id === 'squat')),
    [st0, sa.out || sa.err, paths(saW), backDoc, st1, lB, smEx, sqRow, ls2T.out, shw.out.slice(0, 300), dy.out.slice(0, 300), pr.out.slice(-500), rev.err, self.err, nt1.out || nt1.err, nt2.out || nt2.err, ns.out || ns.err, st2]);

  /* N31 不收的情況、提醒、說明 */
  m = P.log.length;
  const eNone = await run('mei', ['exercises', 'alias', '沒有這個動作', '--add', 'x']), eTaken = await run('mei', ['exercises', 'alias', '深蹲', '--add', '棒式']), eTaken2 = await run('mei', ['exercises', 'alias', '深蹲', '--add', 'front plank']),
    eNothing = await run('mei', ['exercises', 'alias', '深蹲']), eNoName = await run('mei', ['exercises', 'alias']), eSub = await run('mei', ['exercises', 'rename', '深蹲']), eBoth = await run('mei', ['exercises', 'alias', '背蹲舉', '--same-as', '深蹲', '--not-same']),
    eLong = await run('mei', ['exercises', 'alias', '深蹲', '--add', '長'.repeat(61)]), eMany = await run('mei', ['exercises', 'alias', '深蹲', ...Array.from({ length: 21 }, (_, i) => ['--add', '名稱' + i]).flat()]),
    eFull = await run('mei', ['exercises', 'alias', '深蹲', ...Array.from({ length: 20 }, (_, i) => ['--add', '名稱' + i]).flat()]), eWho = await run('mei', ['exercises', 'alias', '深蹲', '--add', '蹲', '--who', '阿寶']), eOut = await run('out', ['exercises', 'alias', '深蹲', '--add', '蹲']);
  const errWrites = commits(m).length, sqAfter = await exDoc('squat');
  const sim = await run('mei', ['plans', 'check', file('similar.json', { schema: 'workout-plan/v1', title: '可能是同一個', weekOf: D(0), exercises: [{ name: '平板支撐', bodyParts: ['核心'] }, { name: 'Back Squat', bodyParts: ['大腿前側'] }], sessions: [{ title: '甲', items: [{ exerciseId: '平板支撐', sets: 2, durationSec: 30 }, { exerciseId: 'Back Squat', sets: 2, reps: 5 }] }] })]);
  const simT = await run('mei', ['plans', 'check', file('bare.json', { schema: 'workout-plan/v1', title: '只有名稱沒有定義', weekOf: D(0), sessions: [{ title: '甲', items: [{ exerciseId: '彈力帶划船', sets: 2, reps: 12 }, { exerciseId: 'no-such-id', sets: 1, reps: 5 }] }] })]);
  const simT2 = await run('mei', ['plans', 'check', file('bare2.json', { schema: 'workout-plan/v1', title: '只有名稱沒有定義', weekOf: D(0), sessions: [{ title: '甲', items: [{ exerciseId: '彈力帶划船', sets: 2, reps: 12 }] }] })]);
  const hE = await run('mei', ['help', 'exercises']), hO = await run('mei', ['--help']), hP = await run('mei', ['help', 'plans']);
  check('N31 exercises alias refuses, writing nothing: an exercise that is not in the library (and lists the ones that are), a name that already belongs to another exercise (and says how to mark the two as the same), nothing to do, no exercise, another sub-command, --same-as with --not-same, a name over 60 characters, more than 20 names at once or in total, --who (it only changes my own library), and someone off the list; a new name that the synonym table puts with an exercise I have is neither merged nor created: the plan is held back and the candidates listed (with their keys); a name that is defined nowhere becomes a bare exercise with a warning while an id that is defined nowhere is still a mistake; the help describes it all',
    eNone.code === 1 && eNone.ej.code === 'not-found' && /椅子深蹲（chair-squat）/.test(eNone.ej.error) && eTaken.code === 1 && eTaken.ej.code === 'invalid' && eTaken.ej.error.includes('home-gym exercises alias plank --same-as squat') && eTaken2.code === 1 && eTaken2.ej.code === 'invalid'
    && [eNothing, eNoName, eSub, eBoth, eLong, eMany, eWho].every(x => x.code === 1 && x.out === '' && x.ej && x.ej.code === 'usage') && /--add 名稱、--remove 名稱、--same-as 動作，或 --not-same/.test(eNothing.ej.error) && /最多 60 個字/.test(eLong.ej.error) && /一次最多 20 個名稱/.test(eMany.ej.error) && /--who/.test(eWho.ej.error)
    && eFull.code === 1 && eFull.ej.code === 'invalid' && /最多 20 個其他名稱（現在有 1 個）/.test(eFull.ej.error) && eOut.code === 1 && eOut.out === '' && eOut.ej.code === 'not-found'
    && errWrites === 0 && eq(sqAfter.rec.aliases, ['後蹲'])
    && sim.code === 1 && sim.out === '' && sim.ej.code === 'invalid' && /有 2 個動作要先確定是哪一個，沒有存/.test(sim.ej.error) && /"new": true/.test(sim.ej.error)
    && eq(sim.ej.details, [`「平板支撐」對不到動作庫裡的動作，可能是：「棒式」(id: plank, key: ${KEY('棒式')}), 「側棒式 / 側平板 / 側平板支撐 / side plank / サイドプランク」(key: ${KEY('side plank')}), 「反向棒式 / 反向平板 / 仰式棒式 / 反向平板支撐 / reverse plank / リバースプランク」(key: ${KEY('reverse plank')})`, `「Back Squat」對不到動作庫裡的動作，可能是：「背蹲舉」(id: back-squat, key: ${KEY('深蹲')}), 「深蹲」(id: squat, key: ${KEY('深蹲')})`])
    && simT.code === 1 && simT.ej.code === 'invalid' && JSON.stringify(simT.ej).includes('no-such-id') && !JSON.stringify(simT.ej).includes('彈力帶划船')
    && simT2.code === 0 && eq(simT2.json.created.map(x => x.name), ['彈力帶划船']) && /^ex_[0-9a-f]{10}$/.test(simT2.json.created[0].key) && simT2.json.warnings.some(w => w.startsWith('「彈力帶划船」只有名稱'))
    && (await exIds()).length === 6
    && hE.code === 0 && ['home-gym exercises alias <動作的 id 或名稱> [--add 名稱 ...] [--remove 名稱 ...] [--same-as 動作 | --not-same]', 'aliases  這個動作的其他名稱', '課表和紀錄都不動', '個人最佳', 'home-gym exercises alias 深蹲 --add 背蹲舉 --add "back squat"'].every(t => hE.out.includes(t))
    && /\n  exercises alias <動作的 id 或名稱> \[--add 名稱 \.\.\.\]/.test(hO.out) && hP.out.includes('動作是照名稱對的') && hP.out.includes('similar'),
    [eNone.err, eTaken.err, eTaken2.err, eNothing.err, eNoName.err, eSub.err, eBoth.err, eLong.err, eMany.err, eFull.err, eWho.err, eOut.err, errWrites, sim.out || sim.err, simT.err, simT2.out || simT2.err]);
  }
  // ---------- N32–N35 Garmin 重訓的每一組（activities add 帶著 exerciseSets） ----------
  {   // 自己一個範圍：裡面的名字不跟別段撞；資料都是編的
  const recsOf = async (u, st) => (await rawList(`users/${u}/${st}`)).map(d => JSON.parse(d.f.d));
  const gmt = (day, h, m, s) => `${day}T${pad(h)}:${pad(m)}:${pad(s)}.0`;
  const GD = F(-6);
  let mi = 0;
  const SA = (m, s, dur, reps, g, cat, name) => ({ setType: 'ACTIVE', startTime: gmt(GD, 2, m, s), duration: dur, repetitionCount: reps, weight: g, messageIndex: mi++, exercises: [{ category: cat, name, probability: 100 }] });
  const SR = (m, s, dur) => ({ setType: 'REST', startTime: gmt(GD, 2, m, s), duration: dur, repetitionCount: null, weight: null, messageIndex: mi++, exercises: [] });
  const SETS = [SA(0, 0, 30, 10, 30000, 'SQUAT', null), SR(0, 30, 60), SA(1, 30, 30, 10, 32300, 'SQUAT', null), SR(2, 0, 60),
    SA(3, 0, 40, 0, null, 'UNKNOWN', 'UNKNOWN'), SR(3, 40, 30), SA(4, 10, 20, 8, 0, 'PUSH_UP', 'PUSH_UP'), SR(4, 30, 30), SA(5, 0, 45, null, null, 'UNKNOWN', null), SA(6, 0, 25, 6, 50000, 'DEADLIFT', 'BARBELL_DEADLIFT')];
  const GS = { activityId: 94000000001, activityName: '週末重訓', startTimeLocal: GD + ' 10:00:00', startTimeGMT: GD + ' 02:00:00', activityType: { typeKey: 'strength_training' }, duration: 420, averageHR: 108, maxHR: 131, calories: 95, exerciseSets: SETS };
  const WALK = { activityId: 94000000002, activityName: '散步', startTimeLocal: GD + ' 17:00:00', activityType: { typeKey: 'walking' }, distance: 1500, duration: 1200 };
  await seedRec(bao.uid, 'exercises', { id: 'bao-squat', name: '深蹲', bodyParts: ['腿'] });   // 本人動作庫裡已經有的：照名稱對到
  const sF = file('garmin-sets.json', [GS, WALK]);
  let gm = P.log.length;
  const dry = await run('bao', ['activities', 'add', sF, '--dry-run']), dryW = commits(gm).length, dryLogs = (await recsOf(bao.uid, 'logs')).filter(l => l.source === 'garmin').length;
  check('N32 activities add --dry-run with a Garmin strength activity carrying exerciseSets: prints a short summary in text (activities, the record it would write, exercises, sets, new exercises) and writes nothing',
    dry.code === 0 && dry.json === null && dryW === 0 && dryLogs === 0 && /^試算，沒有存：活動新增 2 筆、更新 0 筆、不變 0 筆\n/.test(dry.out) && dry.out.includes('訓練紀錄會寫 1 筆') && dry.out.includes('5 個動作（認得的 3 個、未辨識的 2 段）')
    && dry.out.includes('在做的 6 組（數到下數 4、計時 2、有重量 3、未辨識 2），休息 4 段') && dry.out.includes('新建 2 個（伏地挺身、槓鈴硬舉）') && dry.out.includes('對到已有的 1 個（深蹲）'), dry.out || dry.err);
  gm = P.log.length;
  r = await run('bao', ['activities', 'add', sF]);
  const cmG = commits(gm), wG = cmG.length === 1 ? JSON.parse(cmG[0].body).writes.map(w => (w.delete ? 'del ' + w.delete : 'set ' + w.set).replace(bao.uid, 'ME')) : [];
  const acts = await recsOf(bao.uid, 'activities'), gAct = acts.find(x => x.id === 'garmin-94000000001'), walkA = acts.find(x => x.id === 'garmin-94000000002');
  const gLog = (await recsOf(bao.uid, 'logs')).find(l => l.id === 'log-garmin-94000000001'), exs = await recsOf(bao.uid, 'exercises');
  check('N33 activities add writes, in one commit, the new exercises, both activities and one plan-less workout record for the strength one (spanning the watch activity), linked both ways; the unrecognised runs get no exercise of their own in the library (activity.logId ↔ log.sourceId / activityId); the walk gets no record; weights in kilograms to 0.5, rests on the set before, unrecognised runs numbered',
    r.code === 0 && r.json.added === 2 && eq(r.json.logs, { written: 1, unchanged: 0, ids: ['log-garmin-94000000001'] }) && eq(r.json.sets, { activities: 1, logs: 1, items: 5, named: 3, unnamed: 2, sets: 6, rest: 4, reps: 4, timed: 2, weighted: 3, unknownSets: 2 })
    && eq(r.json.exercises.created.map(e => e.id), ['garmin-push-up', 'garmin-barbell-deadlift']) && !exs.some(e => e.id === 'garmin-unknown') && eq(r.json.exercises.matched.map(m => [m.garmin, m.id]), [['SQUAT', 'bao-squat']])
    && r.json.activities.some(a => a.id === 'garmin-94000000001' && a.logId === 'log-garmin-94000000001') && !r.json.activities.find(a => a.id === 'garmin-94000000002').logId
    && eq(wG, ['set users/ME/exercises/garmin-push-up', 'del users/ME/gone/exercises_garmin-push-up', 'set users/ME/exercises/garmin-barbell-deadlift', 'del users/ME/gone/exercises_garmin-barbell-deadlift',
      'set users/ME/activities/garmin-94000000001', 'del users/ME/gone/activities_garmin-94000000001', 'set users/ME/activities/garmin-94000000002', 'del users/ME/gone/activities_garmin-94000000002', 'set users/ME/logs/log-garmin-94000000001', 'del users/ME/gone/logs_log-garmin-94000000001'])
    && gAct && gAct.logId === 'log-garmin-94000000001' && gAct.type === 'strength' && gAct.avgHr === 108 && walkA && !('logId' in walkA)
    && gLog && gLog.planId === null && gLog.sessionTitle === 'Garmin' && gLog.planTitle === '週末重訓' && gLog.status === 'done' && gLog.backfilled === false && gLog.source === 'garmin' && gLog.sourceId === '94000000001' && gLog.activityId === 'garmin-94000000001' && gLog.date === GD
    && eq(gLog.items.map(i => [i.exerciseId, i.name, i.unnamed || 0, i.sets.map(x => [x.reps, x.durationSec, x.weightKg, x.restSec || 0])]), [
      ['bao-squat', '深蹲', 0, [[10, null, 30, 60], [10, null, 32.5, 60]]], ['garmin-unknown', '未辨識的動作 1', 1, [[null, 40, 0, 30]]], ['garmin-push-up', '伏地挺身', 0, [[8, null, 0, 30]]],
      ['garmin-unknown', '未辨識的動作 2', 2, [[null, 45, 0, 0]]], ['garmin-barbell-deadlift', '槓鈴硬舉', 0, [[6, null, 50, 0]]]])
    && gLog.startedAt === new Date(Date.parse(GD + 'T02:00:00Z')).toISOString() && gLog.endedAt === new Date(Date.parse(GD + 'T02:07:00Z')).toISOString() && exs.some(e => e.id === 'garmin-barbell-deadlift' && eq(e.aliases, ['Barbell Deadlift'])),
    [r.err, r.json && r.json.sets, wG, gLog && gLog.items.map(i => i.name)]);
  // 本人在網頁上把「未辨識的動作 1」改名、寫了筆記；Garmin 那邊後來改了一組的下數。再上傳一次
  const renamed = JSON.parse(JSON.stringify(gLog));
  Object.assign(renamed.items[1], { exerciseId: 'bao-squat', name: '深蹲', note: '其實是深蹲' }); delete renamed.items[1].unnamed; renamed.note = '腿很酸';
  await seedRec(bao.uid, 'logs', renamed);
  gm = P.log.length;
  const same = await run('bao', ['activities', 'add', sF]), sameW = commits(gm).length;
  SETS[0].repetitionCount = 12;
  const sF2 = file('garmin-sets2.json', [GS, WALK]);
  gm = P.log.length;
  const upd = await run('bao', ['activities', 'add', sF2]), updW = commits(gm), gLog2 = (await recsOf(bao.uid, 'logs')).find(l => l.id === 'log-garmin-94000000001');
  const nLogs = (await recsOf(bao.uid, 'logs')).filter(l => l.sourceId === '94000000001').length;
  const summ = await run('bao', ['activities', 'add', file('garmin-summary.json', [{ ...GS, exerciseSets: undefined }])]), gAct2 = (await recsOf(bao.uid, 'activities')).find(x => x.id === 'garmin-94000000001');
  check('N34 uploading the same file again writes nothing; when Garmin\'s numbers change the record is replaced (never a second one) and the name and notes the person changed in the app stay; uploading only the summary later keeps the link',
    same.code === 0 && same.json.unchanged === 2 && eq(same.json.logs, { written: 0, unchanged: 1, ids: [] }) && sameW === 0
    && upd.code === 0 && upd.json.updated === 0 && upd.json.logs.written === 1 && updW.length === 1 && nLogs === 1
    && gLog2.items[0].sets[0].reps === 12 && gLog2.items[1].exerciseId === 'bao-squat' && gLog2.items[1].note === '其實是深蹲' && !gLog2.items[1].unnamed && gLog2.note === '腿很酸' && gLog2.items[3].unnamed === 2
    && summ.code === 0 && summ.json.unchanged === 1 && !summ.json.logs && gAct2.logId === 'log-garmin-94000000001',
    [same.json, upd.json && upd.json.logs, nLogs, summ.json]);
  const lg = await run('bao', ['logs', '--since', GD, '--until', GD]), lgT = await run('bao', ['logs', '--since', GD, '--until', GD, '--text']), dy = await run('bao', ['day', '--date', GD]);
  const bs = await run('bao', ['bests', '--type', 'strength']), sm = await run('bao', ['summary', '--weeks', '2', '--text']);
  const badS = await run('bao', ['activities', 'add', file('garmin-bad.json', [{ ...GS, exerciseSets: '每一組' }])]), hA = await run('bao', ['help', 'activities']);
  const gl = lg.json && lg.json.logs.find(l => l.id === 'log-garmin-94000000001');
  check('N35 the record reads back everywhere without a plan: logs (planId null, source, unrecognised marked), logs --text and summary --text (no 計畫 part, nothing undefined), day (the record and its activity with logId), bests (the unrecognised run left out); exerciseSets that is not a list is refused; help activities explains exerciseSets and --dry-run',
    lg.code === 0 && gl && gl.planId === null && gl.source === 'garmin' && gl.activityId === 'garmin-94000000001' && gl.items[3].unnamed === true && gl.items[0].planned === null && eq(gl.items[0].sets[1], { reps: 10, weightKg: 32.5, elapsedSec: 30, restSec: 60 })
    && lgT.code === 0 && lgT.out.includes('bao-squat 深蹲：實際 2 組：12、10 下・30 / 32.5 公斤') && lgT.out.includes('未辨識的動作 2：實際 1 組：45 秒') && !/undefined|NaN|計畫 ；/.test(lgT.out + sm.out)
    && dy.code === 0 && dy.json.logs.some(l => l.id === 'log-garmin-94000000001') && dy.json.activities.some(a => a.id === 'garmin-94000000001' && a.logId === 'log-garmin-94000000001')
    && bs.code === 0 && !bs.json.strength.some(x => x.exerciseId === 'garmin-unknown') && bs.json.strength.some(x => x.exerciseId === 'garmin-barbell-deadlift' && x.value === 50)
    && sm.code === 0 && !sm.out.includes('garmin-unknown')
    && badS.code === 1 && badS.ej.code === 'invalid' && /exerciseSets/.test(JSON.stringify(badS.ej))
    && hA.code === 0 && ['exerciseSets', '--dry-run', '未辨識的動作', 'garmin_sets.py'].every(t => hA.out.includes(t)),
    [lgT.out.slice(0, 600), sm.out.slice(-300), badS.err, bs.json && bs.json.strength.map(x => x.exerciseId)]);

  // 本人在網頁上把兩段「未辨識的動作」（第 2、4 個，中間隔著伏地挺身；第 2 個在 N34 改過一次名）都改成同一個動作
  const cur = (await recsOf(bao.uid, 'logs')).find(l => l.id === 'log-garmin-94000000001');
  for (const it of [cur.items[1], cur.items[3]]) { it.exerciseId = 'bao-hold'; it.name = '靠牆支撐'; it.bodyParts = ['大腿前側']; delete it.unnamed; }
  await seedRec(bao.uid, 'exercises', { id: 'bao-hold', name: '靠牆支撐', bodyParts: ['大腿前側'] });
  await seedRec(bao.uid, 'logs', cur);
  const sm2 = await run('bao', ['summary', '--weeks', '2']), smT2 = await run('bao', ['summary', '--weeks', '2', '--text']), lg2 = await run('bao', ['logs', '--since', GD, '--until', GD]), bs2 = await run('bao', ['bests', '--type', 'strength']);
  const hold = sm2.json && sm2.json.exercises.find(e => e.exerciseId === 'bao-hold'), gl2 = lg2.json && lg2.json.logs.find(l => l.id === 'log-garmin-94000000001');
  check('N36 two segments renamed to the same exercise (with push-ups in between) both count: summary says done once with both sets, logs keep them as two separate items in their order, bests look at both',
    sm2.code === 0 && hold && hold.times === 1 && hold.last === '2 組：40、45 秒' && smT2.out.includes('bao-hold 靠牆支撐：做過 1 次') && smT2.out.includes('實際 2 組：40、45 秒')
    && gl2 && eq(gl2.items.map(i => i.exerciseId), ['bao-squat', 'bao-hold', 'garmin-push-up', 'bao-hold', 'garmin-barbell-deadlift']) && gl2.items[1].sets.length === 1 && gl2.items[3].sets.length === 1
    && bs2.code === 0 && bs2.json.strength.some(x => x.exerciseId === 'bao-hold' && x.value === 45),
    [hold, gl2 && gl2.items.map(i => i.exerciseId), bs2.json && bs2.json.strength.filter(x => x.exerciseId === 'bao-hold')]);

  // 上次匯入到哪裡：garmin_sets.py 平常只抓比它新的、不抓刪掉的
  const gl0 = await run('bao', ['activities', 'garmin-last']);
  const rmW = await run('bao', ['activities', 'remove', 'garmin-94000000002']), gl1 = await run('bao', ['activities', 'garmin-last']);
  const backW = await run('bao', ['activities', 'add', file('garmin-walk.json', [WALK])]), gl3 = await run('bao', ['activities', 'garmin-last']), none = await run('an', ['activities', 'garmin-last']);
  const badSub = await run('bao', ['activities', 'garmin-lastt']), hA2 = await run('bao', ['help', 'activities']);
  check('N37 activities garmin-last: the newest Garmin activity whose sets were imported (lastId) and the Garmin activities deleted in HomeGym; a deletion is listed, adding it again on purpose brings it back and takes it off the list; someone with no per-set import gets null; help explains it',
    gl0.code === 0 && eq(gl0.json, { lastId: '94000000001', lastDate: GD, logs: 1, deleted: [] })
    && rmW.code === 0 && gl1.code === 0 && eq(gl1.json, { lastId: '94000000001', lastDate: GD, logs: 1, deleted: ['94000000002'] })
    && backW.code === 0 && backW.json.added === 1 && gl3.code === 0 && eq(gl3.json.deleted, [])
    && none.code === 0 && none.json.lastId === null && none.json.logs === 0
    && badSub.code !== 0 && /garmin-last/.test(badSub.err + JSON.stringify(badSub.ej || {}))
    && hA2.code === 0 && ['garmin-last', 'lastId', 'deleted', '刪掉的也會回來'].every(t => hA2.out.includes(t)),
    [gl0.json, gl1.json, gl3.json, none.json, backW.json && backW.json.added, badSub.err]);
  }
  const T0 = D(-21);
  fm = P.log.length;
  a = await act('an', `const s2 = { ...s, today: () => ${JSON.stringify(T0)} };
    const add = await tryIt(() => A.planAdd(s2, { plan: { schema: 'workout-plan/v1', title: '時光機', sessions: [{ title: '一', items: [{ exerciseId: 'chair-squat', sets: 1, reps: 5 }] }] }, dates: [{ date: ${JSON.stringify(D(-20))} }, { date: ${JSON.stringify(D(-22))} }], done: [{ date: ${JSON.stringify(T0)} }, { date: ${JSON.stringify(D(-19))} }] }));
    const then = (await A.plansList(s2, {})).plans.find(p => p.title === '時光機'), now = (await A.plansList(s, {})).plans.find(p => p.title === '時光機');
    const sm = await A.summary(s2, { weeks: 1 }), lg = await A.logs(s2, { days: 1 }), pe = (await A.people(s2)).people[0];
    return { add, then: then && then.scheduled, now: now && now.scheduled, sm: [sm.from, sm.to, sm.sessions], lg: lg.logs.map(l => l.date), week: pe.daysThisWeek };`);
  check('N14 "today" comes from session.today(): with it set three weeks back, the missing weekOf becomes that week\'s Monday, a day after it can be scheduled, a day before it cannot, and "done" stops at it; lists, logs and summaries count from it too', a.add.ok && a.add.ok.plan.weekOf === T0 && a.add.ok.warnings.includes(`沒有寫 weekOf，先當作本週（${T0}）。`) && eq(a.add.ok.scheduled, [[D(-20), '一']]) && eq(a.add.ok.skipped, [[D(-22), '已經過去的日子']]) && eq(a.add.ok.recorded, [[T0, '一']]) && eq(a.add.ok.skippedDone, [[D(-19), '還沒到的日子']])
    && eq(a.then, [D(-20)]) && eq(a.now, []) && eq(a.sm, [T0, T0, 1]) && a.lg[0] === T0 && a.week === 0, a);
  const srcs = ['store.mjs', 'actions.mjs', 'people.mjs', 'read.mjs', 'plan-format.mjs', 'activity-format.mjs', 'bests.mjs', 'insights.mjs', 'exercise-names.mjs', 'garmin-sets.mjs', 'i18n.mjs'].map(n => [n, fs.readFileSync(path.join(LIB, n), 'utf8')]);
  const dirty = srcs.filter(([, t]) => /['"]node:|\brequire\s*\(|\bprocess\s*\.|\bBuffer\b|\b__dirname\b|import\.meta/.test(t)).map(([n]) => n);
  const imports = srcs.flatMap(([n, t]) => [...t.matchAll(/^\s*(?:import|export)\b[^'"\n]*from\s+['"]([^'"]+)['"]/gm)].map(m => n + ' ← ' + m[1]));
  check('N15 the shared code (store, actions, people, read, plan-format, activity-format, bests, insights, exercise-names, garmin-sets, i18n) uses nothing that only Node has — no node: imports, process, Buffer, require or import.meta — and imports only one another', dirty.length === 0 && imports.length === 18 && imports.every(x => /← \.\/(store|people|read|plan-format|activity-format|bests|insights|exercise-names|garmin-sets|i18n)\.mjs$/.test(x)) && !imports.some(x => x.startsWith('exercise-names.mjs')), { dirty, imports });
  a = await act('an', `const F = await import(${JSON.stringify(pathToFileURL(path.join(LIB, 'store.mjs')).href)}); const keys = Object.keys(F).sort();
    const au = (await import(${JSON.stringify(pathToFileURL(path.join(LIB, 'api.mjs')).href)})).readAuth(), seen = [];
    const s3 = F.makeSession({ uid: au.uid, email: au.email, name: au.name, site: au.site + '/', token: au.token, today: () => '2030-01-02', fetch: async (url, init) => { seen.push(new URL(url).pathname); return fetch(url, init); } });
    const me = await s3.getDoc('users/' + s.uid), who = await F.fetchMe({ site: au.site, token: au.token }), nobody = await F.fetchMe({ site: au.site });
    return { keys, name: me && me.name, seen, today: s3.today(), site: s3.site === au.site, id: F.autoId(), who: who && [who.uid, who.email, who.name], nobody };`);
  check('N16 store.mjs: makeSession works on its own from just a site and a token (through whatever fetch it is handed), takes its own today(), and the module exports the pure helpers; fetchMe says whose token it is', eq(a.keys, ['autoId', 'docId', 'fail', 'fetchMe', 'makeSession']) && a.name === '小安' && eq(a.seen, ['/api/read']) && a.today === '2030-01-02' && a.site === true && /^[A-Za-z0-9]{20}$/.test(a.id) && eq(a.who, [an.uid, an.email, '小安']) && a.nobody === null, a);

  // ---------- Z 不該印出來的東西 ----------
  const all = outputs.join('\n'), secrets = {};
  for (const [n, acct] of Object.entries(A)) { acct.tokens.forEach((t, i) => { secrets[`token ${i + 1} of ${n}`] = t; }); secrets['web session of ' + n] = acct.cookie.split('=').slice(1).join('='); }
  const leaked = Object.entries(secrets).filter(([, v]) => v && all.includes(v)).map(([k]) => k);
  check(`Z1 across all ${outputs.length / 2} CLI runs, no personal token (and no web session) was ever printed`, leaked.length === 0 && !/hgp_/.test(all) && Object.keys(secrets).length >= 14 && outputs.length > 150, leaked);
  check('Z2 the CLI left nothing in its folders but auth.json (no temp files), all still 600', ['an', 'bao', 'ting', 'qi', 'mei', 'out'].every(n => eq(fs.readdirSync(dirOf(n)), ['auth.json']) && mode(path.join(dirOf(n), 'auth.json')) === '600'));

  console.log(`\n${pass}/${pass + fail} checks passed`);
  for (const s of [otherSrv, P.srv]) { s.close(); if (s.closeAllConnections) s.closeAllConnections(); }
  srv.kill();
  await wait(200); fs.rmSync(WORK, { recursive: true, force: true });
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error('CRASH', e); if (srvLog.trim()) console.error('---- server/dev.mjs 印的 ----\n' + srvLog.slice(-3000)); fs.rmSync(WORK, { recursive: true, force: true }); process.exit(2); });

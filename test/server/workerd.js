// 連接器在「真的 Workers 執行環境」（workerd，wrangler dev 在這台電腦上跑的那個）裡走一遍。
// test/server/connect.js 是在 Node 裡跑的；這裡補的是：打包（server/lib 會 import cli/lib）、Web Crypto、D1 的寫法（RETURNING、batch、自己建表）在 workerd 裡也行。
// 只聽 127.0.0.1:PORT_BASE（預設 9380；除錯用的埠是 +1），工作資料夾和資料庫都在系統暫存資料夾，跑完刪掉。不部署、不連 Cloudflare 的帳號
// （HOME 換成暫存資料夾，碰不到這台電腦上 wrangler 的登入）。帳號都是假的（測試專用的登入）。
//   node test/server/workerd.js            資料庫是空的，讓程式自己建表
//   node test/server/workerd.js --migrate  先用 wrangler 把 server/migrations 的兩個檔案套上去
const path = require('path'), fs = require('fs'), os = require('os'), { spawn, execFileSync } = require('child_process'), { pathToFileURL } = require('url');
const { client, pkce, day, eq, form, CLAUDE, wa, infoOk, iconsServed } = require('./connect.js');
const REPO = path.resolve(__dirname, '..', '..'), WK = fs.mkdtempSync(path.join(os.tmpdir(), 'hg-workerd-'));
const WRANGLER = path.join(REPO, 'node_modules', '.bin', 'wrangler'), PORT = +(process.env.PORT_BASE || 9380), MIGRATE = process.argv.includes('--migrate');
/* 工作資料夾：一個只給這份測試用的 Worker（入口就是 server/worker.mjs）、兩頁假網頁、本機的 D1（代號是全 0 的假的）、本機的 R2（影片；上限調小） */
fs.mkdirSync(path.join(WK, 'site')); fs.mkdirSync(path.join(WK, 'home'));
fs.writeFileSync(path.join(WK, 'site', 'index.html'), '<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><title>運動筆記（測試）</title></html>\n');
for (const f of fs.readdirSync(path.join(REPO, 'icons'))) fs.copyFileSync(path.join(REPO, 'icons', f), path.join(WK, 'site', f));   // 部署時 icons/ 放在網站最上層
const PAGES = ['404.html', 'privacy.html', 'terms.html', 'docs.html', 'privacy.en.html', 'privacy.ja.html', 'terms.en.html', 'terms.ja.html', 'docs.ja.html'];
for (const f of PAGES) fs.copyFileSync(path.join(REPO, f), path.join(WK, 'site', f));   // 部署時這幾頁也在網站最上層（./部署.sh 照抄），網址不帶 .html；英文、日文版是 D23 加的
// 入口就是真的 server/worker.mjs（Muse 驗證網站、連接器、API、網頁檔案的順序都和 Cloudflare 上一樣）
const ENTRY = path.join(REPO, 'server', 'worker.mjs').split(path.sep).join('/');
fs.writeFileSync(path.join(WK, 'wrangler.toml'), `# 只給 test/server/workerd.js 用：在這台電腦上用真的 Workers 執行環境（workerd）跑「連接器 + 伺服器」。不會部署到任何地方。
name = "hg-connect-smoke"
main = "${ENTRY}"
compatibility_date = "2026-11-01"
send_metrics = false

[assets]
directory = "site"
binding = "ASSETS"
not_found_handling = "404-page"
run_worker_first = ["/api/*", "/auth/*", "/mcp", "/authorize", "/token", "/register", "/.well-known/*"]

[[d1_databases]]
binding = "DB"
database_name = "smoke"
database_id = "00000000-0000-0000-0000-000000000000"
migrations_dir = "migrations"

# 影片（R2）：wrangler dev 在這台電腦上放一份假的（--persist-to 那個資料夾裡），不會連到 Cloudflare
[[r2_buckets]]
binding = "VIDEOS"
bucket_name = "smoke-videos"

[vars]
TIMEZONE = "Asia/Taipei"
DEV_LOGIN = "1"
VIDEO_MAX = "100000"
VIDEO_CAP = "250000"
MUSE_CHALLENGE = "abc123def456abc789, 0123456789abcdef0123"
PUSH_TEST_HOST = "127.0.0.1:${PORT + 2}"

[triggers]
crons = ["* * * * *"]
`);
const STATE = path.join(WK, MIGRATE ? 'state-migrated' : 'state');
let pass = 0, fail = 0;
const check = (n, ok, x) => { ok ? pass++ : fail++; console.log((ok ? 'PASS ' : 'FAIL ') + n + (x !== undefined && (!ok || process.env.V) ? '  ' + (typeof x === 'string' ? x : JSON.stringify(x)).slice(0, 1200) : '')); };
const home = path.join(WK, 'home');
const env = { ...process.env, HOME: home, XDG_CONFIG_HOME: path.join(home, '.config'), CLOUDFLARE_API_TOKEN: '', CLOUDFLARE_ACCOUNT_ID: '', WRANGLER_SEND_METRICS: 'false', FORCE_COLOR: '0', NO_COLOR: '1' };
delete env.CLOUDFLARE_API_TOKEN; delete env.CLOUDFLARE_ACCOUNT_ID;
const wait = ms => new Promise(r => setTimeout(r, ms));

(async () => {
  fs.rmSync(STATE, { recursive: true, force: true });
  fs.rmSync(path.join(WK, 'migrations'), { recursive: true, force: true });
  let applied = '';
  if (MIGRATE) {
    fs.cpSync(path.join(REPO, 'server/migrations'), path.join(WK, 'migrations'), { recursive: true });
    applied = execFileSync(WRANGLER, ['d1', 'migrations', 'apply', 'smoke', '--local', '--persist-to', STATE], { cwd: WK, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
  }
  const log = [];
  const child = spawn(WRANGLER, ['dev', '--port', String(PORT), '--ip', '127.0.0.1', '--inspector-port', String(PORT + 1), '--persist-to', STATE, '--show-interactive-dev-session=false'], { cwd: WK, env, detached: true, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.on('data', d => log.push(String(d))); child.stderr.on('data', d => log.push(String(d)));
  const stop = () => new Promise(r => { child.once('exit', r); try { process.kill(-child.pid, 'SIGTERM'); } catch (e) { r(); } setTimeout(r, 5000); });
  const S = { url: `http://127.0.0.1:${PORT}` };
  try {
    let up = false;
    for (let i = 0; i < 180 && !up && child.exitCode === null; i++) { try { up = (await fetch(S.url + '/.well-known/oauth-protected-resource', { signal: AbortSignal.timeout(3000) })).status === 200; } catch (e) { /* 還沒起來 */ } if (!up) await wait(500); }
    if (!up) throw new Error('wrangler dev 沒有起來：\n' + log.join('').slice(-3000));
    const c = client(S), O = c.O, { call, rpc, run } = c;
    if (MIGRATE) check('W-M the three migration files apply cleanly with wrangler\'s own migration runner', /0001_init\.sql/.test(applied) && /0002_connect\.sql/.test(applied) && /0003_remind\.sql/.test(applied) && !/error/i.test(applied), applied.slice(-600));

    const page = await call('GET', '/'), meta = await call('GET', '/.well-known/oauth-authorization-server'), res = await call('GET', '/.well-known/oauth-protected-resource/mcp'), no = await rpc(null, { jsonrpc: '2.0', id: 1, method: 'tools/list' }), getMcp = await call('GET', '/mcp'), pre = await call('OPTIONS', '/mcp', { origin: 'https://inspector.example' });
    check('W0 in workerd one address serves the page, the discovery documents and the tool endpoint (401 with the pointer; GET is 405; a preflight is answered)',
      page.status === 200 && /運動筆記（測試）/.test(page.text) && meta.j.issuer === O && meta.j.token_endpoint === O + '/token' && res.j.resource === O + '/mcp' && no.status === 401 && wa(no).includes(O + '/.well-known/oauth-protected-resource') && getMcp.status === 405 && pre.status === 204 && pre.h.get('access-control-allow-origin') === '*', [page.status, meta.status, res.status, no.status, getMcp.status, pre.status]);

    const an = await c.account('sub-an', 'an@example.com', '小安'), bao = await c.account('sub-bao', 'bao@example.com', '阿寶');
    const bad = await c.register(['https://evil.example/cb']);
    const A = await c.connect(an);
    const reuse = await c.exchange(A), wrong = await c.exchange({ ...(await c.toCode(an)), pk: pkce() });
    check('W1 the whole sign-in works there: register (a foreign address is refused), be sent to the connect screen with a signed request, allow, exchange the code; the code works once, and a wrong proof is refused',
      bad.status === 400 && A.a.status === 302 && /#\/connect\?req=hgq_[A-Za-z0-9_-]{20,6000}&app=Claude&host=claude\.ai$/.test(A.a.loc) && A.al.status === 200 && A.tok.status === 200 && /^hgt_/.test(A.access) && /^hgr_/.test(A.refresh) && A.tok.j.expires_in === 3600 && reuse.status === 400 && reuse.j.error === 'invalid_grant' && wrong.status === 400,
      [bad.status, A.a.status, A.a.loc, A.al.status, A.al.text.slice(0, 200), A.tok.status, A.tok.text.slice(0, 200), reuse.status, wrong.status]);
    const pat = (await call('POST', '/api/tokens', { body: { label: 'cli' }, cookie: an.cookie, origin: O })).j.token;
    const x = await c.toCode(an), req = x.req, tam = req.slice(0, 40) + (req[40] === 'A' ? 'B' : 'A') + req.slice(41);
    const r1 = await c.allow(req, null), r2 = await c.allow(req, null, { headers: { authorization: 'Bearer ' + pat } }), r3 = await c.allow(req, null, { headers: { authorization: 'Bearer ' + A.access } }), r4 = await c.allow(req, an, { origin: 'https://evil.example' }), r5 = await c.allow(tam, an), r6 = await call('POST', '/api/connect/allow', { body: form({ req }), cookie: an.cookie, origin: O }), dn = await c.deny(req, an);
    check('W2 only the signed-in page can answer: no cookie, a personal token, a connector pass, another site, an altered request and a form post are all refused; "no" tells the app access was denied',
      eq([r1.status, r2.status, r3.status, r4.status, r5.status, r6.status], [401, 403, 401, 403, 400, 400]) && dn.status === 200 && new URL(dn.j.redirect).searchParams.get('error') === 'access_denied', [r1.status, r2.status, r3.status, r4.status, r5.status, r6.status, dn.status]);

    await c.commitAs(an, [{ set: 'family/main', data: { owner: an.uid, emails: [an.email, bao.email] } }]);
    await c.commitAs(an, [{ set: 'rooms/r1', data: { name: '週六班', coach: an.uid, coachName: '小安', open: false, invited: [bao.email], members: [], _s: { $serverTime: true } } }]);
    await c.commitAs(bao, [{ update: 'rooms/r1', data: { members: { $arrayUnion: [bao.uid] }, invited: { $arrayRemove: [bao.email] }, _s: { $serverTime: true } } }]);
    for (const p of [an, bao]) await c.commitAs(p, [{ set: `users/${p.uid}`, data: { name: p.name, email: p.email, photo: '', days: [], _s: { $serverTime: true } } }]);
    const ini = await rpc(A.access, { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '1' } } }), note = await rpc(A.access, { jsonrpc: '2.0', method: 'notifications/initialized' }), tl = await rpc(A.access, { jsonrpc: '2.0', id: 2, method: 'tools/list' });
    check('W3 it speaks MCP there: introduces itself, accepts the "ready" notice, lists twenty-six tools (get_notes, get_insights, add_exercise_note, set_athlete_profile, save_plan_needs and set_exercise_demo are among them; set_exercise_demo is last)', ini.j.result.protocolVersion === '2025-06-18' && ini.j.result.serverInfo.name === 'home-gym' && note.status === 202 && tl.j.result.tools.length === 26 && tl.j.result.tools[25].name === 'set_exercise_demo' && ['get_notes', 'get_insights', 'add_exercise_note', 'set_athlete_profile', 'save_plan_needs'].every(n => tl.j.result.tools.some(x => x.name === n)), [ini.status, note.status, tl.status]);
    const { VERSION } = await import(pathToFileURL(path.join(REPO, 'server', 'lib', 'connect.mjs')).href), wIcons = await iconsServed(ini.j.result.serverInfo, path.join(REPO, 'icons'));
    check('W3b in workerd too, the introduction names its own address as websiteUrl and its three icons, and each icon is served from the site (200, right type, same bytes as icons/)',
      infoOk(ini.j.result.serverInfo, S.url, VERSION) && wIcons.length === 3 && wIcons.every(x => x.status === 200 && (x.type || '').split(';')[0] === x.want && x.same), [ini.j.result.serverInfo, wIcons]);

    const legal = await Promise.all(['/docs', '/privacy', '/terms'].map(p => call('GET', p)));
    check('W3c the pages a connector platform asks for are served without .html: /docs (the connector documentation), /privacy and /terms (200, HTML)',
      legal.every(x => x.status === 200 && /^text\/html/i.test(x.h.get('content-type') || '')) && /MCP connector documentation/.test(legal[0].text) && /隱私權政策/.test(legal[1].text) && /服務條款/.test(legal[2].text), legal.map(x => [x.status, x.h.get('content-type')]));
    { const t = legal[0].text, sec = (t.split('<h2 id="contact">')[1] || '').split('<footer')[0], NEW = 'https://github.com/hungchunchang/home_gym/issues/new';
      check('W3e /docs: a "Contact us" section (also in the links at the top and in the Chinese summary) that sends people to open an issue on the repository\'s GitHub, saying issues are public; no email address anywhere on the page',
        /^7\. Contact us<\/h2>/.test(sec) && sec.includes(`href="${NEW}"`) && /public/.test(sec) && t.includes('<a href="#contact">Contact</a>') && /聯絡我們：在 GitHub 上<a href="https:\/\/github\.com\/hungchunchang\/home_gym\/issues\/new">開一則 issue<\/a>/.test(t) && !/mailto:|[\w.+-]+@[\w-]+\.[a-z]{2,}/i.test(t), sec.slice(0, 400)); }

    { const langs = await Promise.all(['/privacy.en', '/privacy.ja', '/terms.en', '/terms.ja', '/docs.ja'].map(p => call('GET', p)));
      const withExt = await call('GET', '/privacy.en.html'), missing = await call('GET', '/no-such-page'), langOf = x => (x.text.match(/<html lang="([^"]+)"/) || [])[1];
      check('W3f the English and Japanese versions are served too: /privacy.en, /privacy.ja, /terms.en, /terms.ja, /docs.ja (200, HTML, the right language; .html in the address redirects to the address without it); a page that does not exist gets the 404 page, which has all three languages',
        langs.every(x => x.status === 200 && /^text\/html/i.test(x.h.get('content-type') || '')) && eq(langs.map(langOf), ['en', 'ja', 'en', 'ja', 'ja']) && /Privacy Policy/.test(langs[0].text) && /利用規約/.test(langs[3].text)
        && [301, 307, 308].includes(withExt.status) && /\/privacy\.en$/.test(withExt.loc || '') && missing.status === 404 && ['lang="zh-Hant"', 'lang="en"', 'lang="ja"'].every(t => missing.text.includes(t)),
        [langs.map(x => [x.status, langOf(x)]), withExt.status, withExt.loc, missing.status]); }

    const muse = await Promise.all(['/.well-known/muse-challenge/0123456789abcdef0123', '/.well-known/muse-challenge/ffffffffffffffffffff', '/.well-known/muse-challenge/0123456789abcdef0123/', '/.well-known/oauth-protected-resource'].map(p => call('GET', p)));
    const museHead = await call('HEAD', '/.well-known/muse-challenge/abc123def456abc789'), musePost = await call('POST', '/.well-known/muse-challenge/abc123def456abc789');
    check('W3d the Muse site check: a listed code answers 200 text/plain "muse-challenge=<code>" with no redirect and no cache; HEAD too; a code that is not listed, a trailing slash and a POST get 404; the OAuth discovery next to it still works',
      muse[0].status === 200 && /^text\/plain/i.test(muse[0].h.get('content-type') || '') && muse[0].text.trim() === 'muse-challenge=0123456789abcdef0123' && muse[0].h.get('cache-control') === 'no-store'
      && museHead.status === 200 && muse[1].status === 404 && muse[2].status === 404 && musePost.status === 404 && muse[3].status === 200,
      [muse.map(x => [x.status, x.h.get('content-type'), x.text.slice(0, 60)]), museHead.status, musePost.status]);

    const plan = { title: 'Connector 測試課表', exercises: [{ id: 'conn-chair-squat', name: '椅子深蹲（測試）', new: true, bodyParts: ['大腿前側'], cues: ['膝蓋對腳尖'] }, { id: 'conn-wall-push', name: '扶牆伏地挺身（測試）', new: true, bodyParts: ['胸部'] }],
      sessions: [{ title: '第一次', items: [{ exerciseId: 'conn-chair-squat', sets: 3, reps: 10, weightKg: 2 }, { exerciseId: 'conn-wall-push', sets: 2, reps: 8 }] }, { title: '第二次', items: [{ exerciseId: 'conn-chair-squat', sets: 2, durationSec: 30 }] }] };
    const list = (who, p) => c.readAs(who, { list: p }), rec = d => JSON.parse(d.data.d);
    const guide = await run(A.access, 'get_guide', {}), badPlan = await run(A.access, 'add_plan', { plan: { title: '', sessions: [] } }), dry = await run(A.access, 'add_plan', { plan, dry_run: true }), none = (await list(an, `users/${an.uid}/plans`)).length;
    const add = await run(A.access, 'add_plan', { plan, schedule: [{ date: day(3), session: 2 }], done: [{ date: day(-2), session: 1 }, { date: day(-5), session_title: '第二次' }] });
    const plans = (await list(an, `users/${an.uid}/plans`)).map(rec), logs = (await list(an, `users/${an.uid}/logs`)).map(rec), kv = (await list(an, `users/${an.uid}/kv`)).find(d => d.id === 'schedule'), sched = kv ? JSON.parse(kv.data.d) : {};
    check('W4 the writing tools work there: the guide, a bad plan refused, a dry run writes nothing, add_plan writes the plan, the coming day on the calendar and the two past days as finished workouts',
      !guide.err && /call add_plan/.test(guide.text) && guide.text.startsWith('## Before you design or change a plan\n') && badPlan.err && badPlan.text.startsWith('Nothing was saved. ') && !dry.err && dry.text.startsWith('Nothing was saved: this was only a check') && none === 0 && !add.err && add.text.startsWith('Saved: the plan "') && add.data.saved === true && plans.length === 1 && plans[0].title === plan.title && sched[day(3)] && sched[day(3)].planId === plans[0].id && logs.length === 2 && logs.some(l => l.date === day(-2) && l.status === 'done' && l.items[0].sets.length === 3), [guide.err, badPlan.text, dry.text, add.text, plans.length, logs.length]);
    /* 排課表之前要知道的事：存在本人的帳號裡（D1 上也一樣），get_guide 帶出來；教練（看得到學生的紀錄）讀不到學生的 */
    const kept = await run(A.access, 'save_plan_needs', { who: '78 歲，女性', gear: '椅子' }), keptDoc = await c.readAs(an, { get: `users/${an.uid}/own/needs` });
    await c.commitAs(an, [{ set: `users/${an.uid}/own/selfCheck`, data: { id: 'selfCheck', d: JSON.stringify({ at: day(-1), kind: 'ok' }), _u: Date.now(), _s: { $serverTime: true } } }]);
    await c.commitAs(bao, [{ set: `users/${bao.uid}/own/needs`, data: { id: 'needs', d: JSON.stringify({ v: 1, items: { goal: { t: '不容易跌倒', at: day(0) } } }), _u: Date.now(), _s: { $serverTime: true } } }]);
    const g2 = await run(A.access, 'get_guide', {}), peek = await c.call('POST', '/api/read', { body: { ops: [{ get: `users/${bao.uid}/own/needs` }] }, cookie: an.cookie, origin: c.O });
    check('W4b there too, save_plan_needs keeps the answers in the person\'s own account, the next guide shows them with the self-check result, and a coach cannot read a student\'s (403)',
      !kept.err && !!keptDoc && eq(Object.keys(JSON.parse(keptDoc.data.d).items), ['who', 'gear']) && g2.text.includes('- 手邊的器材：椅子（') && g2.text.includes(`運動前自我檢查 ${day(-1)} 通過`) && peek.status === 403, [kept.text, g2.text && g2.text.slice(0, 200), peek.status]);
    const lp = await run(A.access, 'list_plans', {}), gp = await run(A.access, 'get_plan', { plan: 'Connector 測試', as_v1: true }), gl = await run(A.access, 'get_logs', { days: 14 }), le = await run(A.access, 'list_exercises', {}), gs = await run(A.access, 'get_summary', {}), past = await run(A.access, 'add_past_workouts', { plan: plan.title, done: [{ date: day(-9), session: 1 }] });
    check('W5 the reading tools work there (plans, one plan in importable form, records, exercises, summary), and add_past_workouts records one more finished day',
      !lp.err && JSON.stringify(lp.data).includes(plan.title) && !gp.err && JSON.stringify(gp.data).includes('workout-plan/v1') && !gl.err && JSON.stringify(gl.data).includes(day(-2)) && !le.err && JSON.stringify(le.data).includes('conn-wall-push') && !gs.err && !past.err && (await list(an, `users/${an.uid}/logs`)).length === 3, [lp.err, gp.err, gl.err, le.err, gs.err, past.text]);
    const wAdd = await run(A.access, 'add_activities', { activities: [{ type: 'running', durationSec: 1800, distanceM: 5000 }], garmin: [{ activityId: 95000000001, activityName: '泳池', startTimeLocal: day(-3) + ' 19:00:00', activityType: { typeKey: 'lap_swimming' }, distance: 1000, duration: 1500.4, poolLength: 2500, unitOfPoolLength: { factor: 100 }, activeLengths: 40 }] });
    const wAgain = await run(A.access, 'add_activities', { garmin: [{ activityId: 95000000001, activityName: '泳池', startTimeLocal: day(-3) + ' 19:00:00', activityType: { typeKey: 'lap_swimming' }, distance: 1000, duration: 1500.4, poolLength: 2500, unitOfPoolLength: { factor: 100 }, activeLengths: 40 }] });
    const wGet = await run(A.access, 'get_activities', {}), wDay = await run(A.access, 'get_day', {}), wNote = await run(A.access, 'add_workout_note', { date: day(-2), note: '在 workerd 裡寫的筆記' }), wBad = await run(A.access, 'add_activities', { activities: [{ type: 'running' }] });
    check('W5b the newer tools work there too: add_activities records one told activity and one Garmin activity (again: nothing new), get_activities reads them back with pace worked out, get_day shows today\'s, add_workout_note writes onto a finished record, and a bad activity is refused',
      !wAdd.err && wAdd.data.added === 2 && !wAgain.err && wAgain.data.added === 0 && wAgain.data.unchanged === 1 && !wGet.err && wGet.data.count === 2 && wGet.data.activities[0].poolLengthM === 25 && wGet.data.activities[0].paceSecPer100m === 150 && wGet.data.activities[1].paceSecPerKm === 360
      && !wDay.err && wDay.data.activities.length === 1 && !wNote.err && wNote.data.changed === true && wBad.err && /durationSec/.test(wBad.text), [wAdd.text, wAgain.text, wGet.text.slice(0, 200), wDay.text.slice(0, 120), wNote.text, wBad.text]);
    const wBest = await run(A.access, 'get_bests', {}), wRows = t => ((((wBest.data || {}).activities || []).find(g => g.type === t) || { rows: [] }).rows.map(x => [x.key, x.text])), wSt = (wBest.data || {}).strength || [];
    check('W5c get_bests works there: the 5 km run and the swim give their bests, and the finished workouts give one best set per exercise',
      !wBest.err && eq(wRows('running'), [['longestDistance', '5 公里'], ['longestTime', '30:00'], ['fastest5k', '30:00']]) && eq(wRows('swimming'), [['longestDistance', '1 公里'], ['longestTime', '25:00'], ['fastest100m', '2:30']])
      && wSt.length >= 1 && wSt.every(x => x.exerciseId && x.name && x.logId && /^\d{4}-\d\d-\d\d$/.test(x.date) && ['weight', 'reps', 'time'].includes(x.kind)) && wBest.n <= 7, [wBest.text.slice(0, 400), wBest.n]);
    const ppl = await run(A.access, 'list_people', {}), asg = await run(A.access, 'assign_plan', { plan_name: plan.title, room: '週六班', to: ['阿寶'], schedule: [{ date: day(4), session: 1 }] }), inbox = await list(bao, `users/${bao.uid}/inbox`), box = inbox[0] ? JSON.parse(inbox[0].data.d) : {}, bl = await run(A.access, 'get_logs', { who: '阿寶' });
    const B = await c.connect(bao), bAnn = await run(B.access, 'get_logs', { who: '小安' }), bAsg = await run(B.access, 'assign_plan', { plan, room: '週六班', to: ['all'] });
    check('W6 the coach sees the classroom, assigns to a student (it lands in the student\'s inbox, signed by the coach) and reads the student\'s records; the student cannot read the coach or assign',
      !ppl.err && JSON.stringify(ppl.data).includes('阿寶') && !asg.err && inbox.length === 1 && inbox[0].data.from === an.uid && inbox[0].data.room === 'r1' && box.plan.title === plan.title && eq(box.days, [[day(4), 0]]) && !bl.err && bAnn.err && bAsg.err, [ppl.err, asg.text, inbox.length, bl.err, bAnn.text, bAsg.text]);
    const rf = await c.refresh(A), again = await run(rf.j.access_token, 'list_plans', {}), old = await run(A.access, 'list_plans', {});
    check('W7 the long-term pass renews and comes back unchanged; the new and the old one-hour pass both work', rf.status === 200 && rf.j.refresh_token === A.refresh && rf.j.access_token !== A.access && !again.err && !old.err, [rf.status, rf.text.slice(0, 200)]);
    const mine = (await c.grants(an)).j.grants, theirs = (await c.grants(bao)).j.grants, g = mine[0] || {};
    const notMine = await c.ungrant(bao, g.id), cross = await c.ungrant(an, g.id, { origin: 'https://evil.example' }), viaPat = await call('GET', '/api/grants', { headers: { authorization: 'Bearer ' + pat } });
    const del = await c.ungrant(an, g.id), dead1 = await run(A.access, 'list_plans', {}), dead2 = await run(rf.j.access_token, 'add_plan', { plan: { ...plan, title: '不該存進去' } }), dead3 = await c.refresh(A), bStill = await run(B.access, 'list_plans', {});
    check('W8 the page lists one\'s own connections (app, where it answers, when, last used); only the owner on the page can remove one, and removing it stops its passes at once while other people\'s keep working',
      mine.length === 1 && g.app === 'Claude' && g.host === 'claude.ai' && g.lastUsed > 0 && theirs.length === 1 && theirs[0].id !== g.id && notMine.status === 404 && cross.status === 403 && viaPat.status === 403 && del.status === 200 && dead1.status === 401 && dead2.status === 401 && dead3.status === 400 && !bStill.err
      && (await c.grants(an)).j.grants.length === 0 && !(await list(an, `users/${an.uid}/plans`)).map(rec).some(p => p.title === '不該存進去'), [mine.length, theirs.length, notMine.status, cross.status, viaPat.status, del.status, dead1.status, dead2.status, dead3.status]);
    // 影片放在 R2：只有本人在網頁上拿得到；可以只拿一段；太大、空間滿了都擋
    const vid = Buffer.alloc(90000); for (let i = 0; i < vid.length; i++) vid[i] = (i * 7) % 256;
    const vreq = (m, id, o = {}) => fetch(S.url + '/api/videos/' + id, { method: m, headers: { ...(o.who ? { cookie: o.who.cookie } : {}), ...(m === 'GET' || m === 'HEAD' ? {} : { origin: S.url }), ...(o.headers || {}) }, body: o.body })
      .then(async x => ({ status: x.status, h: x.headers, b: Buffer.from(await x.arrayBuffer()) }));
    const vT = { 'content-type': 'video/mp4' };
    const vPut = await vreq('PUT', 'v1', { who: an, body: vid, headers: vT }), vGet = await vreq('GET', 'v1', { who: an }), vRange = await vreq('GET', 'v1', { who: an, headers: { range: 'bytes=10-19' } }), vTail = await vreq('GET', 'v1', { who: an, headers: { range: 'bytes=-5' } });
    const vBao = await vreq('GET', 'v1', { who: bao }), vPat = await vreq('GET', 'v1', { headers: { authorization: 'Bearer ' + pat } }), vConn = await vreq('GET', 'v1', { headers: { authorization: 'Bearer ' + B.access } });   // 還能用的那一張連接器通行證（小安的在 W8 已經收回）
    const vBig = await vreq('PUT', 'v2', { who: an, body: Buffer.alloc(100001), headers: vT }), v2 = await vreq('PUT', 'v2', { who: an, body: Buffer.alloc(90000), headers: vT }), vFull = await vreq('PUT', 'v3', { who: an, body: Buffer.alloc(90000), headers: vT });
    const vDel = await vreq('DELETE', 'v1', { who: an }), vGone = await vreq('GET', 'v1', { who: an }), v3 = await vreq('PUT', 'v3', { who: an, body: Buffer.alloc(90000), headers: vT });
    check('W10 videos in R2 there: the owner puts one and gets it back whole or a range (206); someone else and a personal code get "no such video", a connector pass is not accepted at all (401); over the per-video limit is 413, over the account\'s space 507; deleting frees it',
      vPut.status === 200 && vGet.status === 200 && vGet.b.equals(vid) && vGet.h.get('content-type') === 'video/mp4' && vRange.status === 206 && vRange.b.equals(vid.subarray(10, 20)) && vRange.h.get('content-range') === 'bytes 10-19/90000'
      && vTail.status === 206 && vTail.b.equals(vid.subarray(89995)) && vBao.status === 404 && vPat.status === 404 && vConn.status === 401 && vBig.status === 413 && v2.status === 200 && vFull.status === 507
      && vDel.status === 200 && vGone.status === 404 && v3.status === 200, [vPut.status, vGet.status, vRange.status, vRange.h.get('content-range'), vTail.status, vBao.status, vPat.status, vConn.status, vBig.status, v2.status, vFull.status, vDel.status, vGone.status, v3.status, String(vPut.b).slice(0, 200)]);
    const errs = log.join('').split('\n').filter(l => /\b(error|exception|uncaught)\b/i.test(l) && !/compatibility date|update available/i.test(l));
    { const got = [], fake = require('http').createServer((q, z) => { let n = 0; q.on('data', d => { n += d.length; }); q.on('end', () => { got.push([q.url, q.headers['content-encoding'], /^vapid t=/.test(q.headers.authorization || ''), n]); z.writeHead(201).end(); }); });
      await new Promise(z => fake.listen(PORT + 2, '127.0.0.1', z));
      const sub = { endpoint: `http://127.0.0.1:${PORT + 2}/w`, keys: { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' } }, post = (p, body) => call('POST', p, { body, cookie: an.cookie, origin: O });
      const d = await post('/api/remind/device', { sub, lang: 'zh' }), t = await post('/api/remind/test', { endpoint: sub.endpoint }), it = await post('/api/remind', { tz: 'Asia/Taipei', items: { jog: { on: true, time: '20:30', days: '1234567' } } }), cron = await fetch(S.url + '/cdn-cgi/handler/scheduled?cron=*+*+*+*+*');
      check('W11 reminders there: a device is saved, a test is encrypted, signed and sent, the next time is worked out, and the every-minute run works', d.status === 200 && t.status === 200 && t.j.ok === true && got.length === 1 && got[0][1] === 'aes128gcm' && got[0][2] && got[0][3] > 150 && it.status === 200 && it.j.items.jog.on && cron.status === 200, [d.status, t.status, t.text, got, it.status, cron.status]);
      fake.closeAllConnections(); fake.close(); }

    check('W9 the runtime logged no errors while all of that ran', errs.length === 0, errs.slice(0, 6));
  } catch (err) { fail++; console.log('FAIL the run stopped: ' + (err && err.stack || err)); }
  await stop();
  fs.rmSync(WK, { recursive: true, force: true });
  if (process.env.V) console.log(log.join('').slice(-4000));
  console.log(`\n${pass} passed, ${fail} failed（workerd，${MIGRATE ? '先套 migrations' : '空的資料庫、自己建表'}）`);
  process.exit(fail ? 1 : 0);
})();

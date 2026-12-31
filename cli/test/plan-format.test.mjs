// cli/lib/plan-format.mjs 的檢查。執行：node --test cli/test/*.test.mjs
//（Node 22 之後 node --test 後面不能只寫資料夾，要寫到檔案）
// 一、抄過來的每一段跟網頁（運動筆記.html）是不是還一樣；二、行為（檢查課表、要寫哪些資料、排日子、提示詞）。
// 網頁改了某一段、這裡指出不一樣的時候：UPDATE_PAGE_BLOCKS=1 node --test cli/test/*.test.mjs 會把網頁現在的內容抄進 plan-format.mjs，再跑一次檢查。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HTML = fileURLToPath(new URL('../../運動筆記.html', import.meta.url));
const MOD = fileURLToPath(new URL('../lib/plan-format.mjs', import.meta.url));

/* 每一段在網頁裡怎麼找：at 是那一段第一行的開頭（整份網頁只能出現一次）；
   lines 是往下幾行，或 until 是結尾的字（第 0 欄的 } 就是函式結束）。
   sync：網頁那一段要等存檔（async／await），抄過來的時候拿掉這兩個字 */
const SPEC = {
  APP: { at: 'const APP = ', lines: 1 },
  basics: { at: 'const uid = ', lines: 4 },                 // uid、pad、ymd、parseYmd
  WD: { at: 'const WD = ', lines: 1 },
  fmtNum: { at: 'const fmtNum = n => { ', lines: 1 },   // 「最佳」那一段（bests.mjs 的副本）也有一個 fmtNum，這裡要的是網頁本身的那一個
  week: { at: 'const mondayOf = ', lines: 2 },              // mondayOf、addDays
  text: { at: 'const str = ', lines: 3 },                   // str、strList、intOf
  plainHow: { at: 'function plainHow(', until: '\n}' },      // 說明、要點裡某一次訓練的成績不收
  ytLink: { at: 'const clockSec = ', until: '\n}' },          // clockSec、ytWatch、ytParse（YouTube 的網址）
  rxText: { at: 'function rxText(', until: '\n}' },
  setsText: { at: 'function setsText(', until: '\n}' },
  logHasWork: { at: 'const logHasWork = ', lines: 1 },
  DAYS: { at: 'const DAYS = ', lines: 1 },
  PROMPT_HEAD: { at: 'const PROMPT_HEAD = `', until: '`;' },
  extractJson: { at: 'function extractJson(', until: '\n}' },
  normId: { at: 'const normId = ', lines: 1 },
  steps: { at: 'const STEP_TYPES = ', until: '\n}' },           // 耐力課的步驟（STEP_TYPES、STEP_TARGETS、ENDURANCE_SPORTS、validateSteps）
  stepsTotal: { at: 'const stepsTotal = ', lines: 1 },
  validatePlan: { at: 'function validatePlan(', until: '\n}' },
  commitPlanImport: { at: 'async function commitPlanImport(', until: '\n}', sync: true },
  planToJson: { at: 'function planToJson(', until: '\n}' },
  planMark: { at: 'const asgHash = ', lines: 5 },             // asgHash、planMark（一份課表內容的記號，指派的時候跟著送）
  estMinutes: { at: 'function estMinutes(', until: '\n}' },   // 一次訓練大約幾分鐘（planGaps 用）
  planGaps: { at: 'function planGaps(', until: '\n}' },       // 一份課表還缺什麼（M15）
  days: { at: 'const DAY_KEYS = ', lines: 4 },              // DAY_KEYS、isYmd、dayKeyOf、sessOf
  assignTraining: { at: 'async function assignTraining(', lines: 1, sync: true },
  sessFor: { at: 'const sessFor = ', lines: 1 },
  addPastLog: { at: 'async function addPastLog(', until: '\n}', sync: true },   // 補記做過的訓練：一筆紀錄長什麼樣子
  // 下面三段是函式裡面的片段
  inboxDays: { at: '        for (const e of Array.isArray(raw.days) ? raw.days.slice(0, 60) : []) {', lines: 6, sync: true },   // 收下指派的課表時：哪些日子不排
  promptLog: { at: '      const head = `- ${l.date}（週', lines: 3 },                                                           // 一筆紀錄寫成文字
  promptLib: { at: '  let t = PROMPT_HEAD;', lines: 8 },                                                                        // 提示詞裡「動作庫裡已有的動作」那一段
};
function pageBlock(html, name, sp) {
  html = html.replace(/\nconst EXN = \(\(\) => \{\n[\s\S]*?\n\}\)\(\);\n/, '\n');   // 網頁裡那一份 exercise-names.mjs（整個檔案抄過去的）不算：它自己有 str、normId，跟這裡要找的一樣
  const i = html.indexOf('\n' + sp.at);
  if (i < 0) throw new Error(`網頁裡找不到「${name}」（那一段的開頭應該是 ${JSON.stringify(sp.at)}）`);
  if (html.indexOf('\n' + sp.at, i + 1) >= 0) throw new Error(`網頁裡「${name}」的開頭出現不只一次`);
  const a = i + 1;
  let b = a;
  if (sp.lines) { for (let n = 0; n < sp.lines; n++) b = html.indexOf('\n', b) + 1; b -= 1; }
  else { const j = html.indexOf(sp.until + '\n', a); if (j < 0) throw new Error(`網頁裡找不到「${name}」的結尾`); b = j + sp.until.length; }
  const t = html.slice(a, b);
  return sp.sync ? t.replace(/\basync /g, '').replace(/\bawait /g, '') : t;
}
const hasPage = existsSync(HTML);
let updated = [];
if (process.env.UPDATE_PAGE_BLOCKS === '1' && hasPage) {
  const html = readFileSync(HTML, 'utf8');
  let src = readFileSync(MOD, 'utf8');
  for (const [name, sp] of Object.entries(SPEC)) {
    const re = new RegExp(`(/\\* <page:${name}> \\*/\\n)(?:[\\s\\S]*?\\n)??([ \\t]*/\\* </page:${name}> \\*/)`);
    if (!re.test(src)) throw new Error(`plan-format.mjs 裡沒有「${name}」的標記`);
    const next = src.replace(re, (m, open, close) => open + pageBlock(html, name, sp) + '\n' + close);
    if (next !== src) updated.push(name);
    src = next;
  }
  if (updated.length) { writeFileSync(MOD, src); console.log('已經照網頁更新：' + updated.join('、')); }
}
const PF = await import(pathToFileURL(MOD).href + (updated.length ? '?t=' + Date.now() : ''));
const { SCHEMA, PROMPT_HEAD, extractJson, plainHow, validatePlan, planWrites, scheduleWrites, pastLogWrites, planToJson, logText, promptText } = PF;
/* 抄過來的每一段的原文（名稱 → 原文）：直接讀 plan-format.mjs 這個檔案，照標記切出來（那個檔案自己不讀檔，才能放到沒有檔案系統的環境） */
const PAGE_BLOCKS = (() => {
  const out = {};
  for (const m of readFileSync(MOD, 'utf8').matchAll(/\/\* <page:([\w-]+)> \*\/\n([\s\S]*?)\n[ \t]*\/\* <\/page:\1> \*\//g)) out[m[1]] = m[2];
  return out;
})();

/* ---------- 一、跟網頁比對 ---------- */
test('抄過來的每一段都跟網頁一樣', { skip: hasPage ? false : '旁邊沒有 運動筆記.html，沒辦法比對' }, () => {
  const html = readFileSync(HTML, 'utf8');
  assert.deepEqual(Object.keys(PAGE_BLOCKS).sort(), Object.keys(SPEC).sort(), 'plan-format.mjs 裡標記的段落和這裡列的不一樣');
  for (const [name, sp] of Object.entries(SPEC)) {
    assert.equal(PAGE_BLOCKS[name], pageBlock(html, name, sp), `「${name}」跟網頁不一樣了。確認網頁的改動沒問題之後，用 UPDATE_PAGE_BLOCKS=1 node --test cli/test/*.test.mjs 抄過來`);
  }
});
test('比對的方法本身：找得到每一段的頭尾', { skip: hasPage ? false : '旁邊沒有 運動筆記.html' }, () => {
  const html = readFileSync(HTML, 'utf8'), b = n => pageBlock(html, n, SPEC[n]);
  assert.match(b('PROMPT_HEAD'), /^const PROMPT_HEAD = `[\s\S]+繁體中文。`;$/);
  assert.match(b('validatePlan'), /^function validatePlan\(raw\) \{\n[\s\S]+\n  return \{ errors, warnings, defs, idMap, plan: [^\n]+\n\}$/);
  assert.match(b('commitPlanImport'), /^function commitPlanImport\(/);
  assert.ok(!/\b(async|await)\b/.test(b('commitPlanImport') + b('assignTraining') + b('inboxDays')));
  assert.equal(b('basics').split('\n').length, 4);
  assert.match(b('inboxDays'), /^ +for \(const e of [^\n]+\n[\s\S]+\n +\}$/);
});

/* ---------- 二、行為 ---------- */
const lib = () => new Map([
  ['chair-squat', { id: 'chair-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], description: '', cues: [], equipment: '', primaryVideoId: null, createdAt: '2026-11-01T00:00:00.000Z' }],
  ['band-row', { id: 'band-row', name: '彈力帶划船', bodyParts: ['上背'], description: '坐著拉', cues: ['肩膀放鬆'], equipment: '彈力帶', primaryVideoId: 'vid_1', createdAt: '2026-11-01T00:00:00.000Z' }],
]);
const RAW = () => ({
  schema: 'workout-plan/v1', title: '第一週', weekOf: '2026-12-07', notes: '慢慢來',
  exercises: [
    { id: 'calf-raise', name: '踮腳尖', bodyParts: ['小腿'], description: '扶著椅背', cues: ['慢慢放下'] },
    { id: 'sit-stand', name: '椅子深蹲', description: '坐到椅子再站起來' },                   // 跟動作庫裡的 chair-squat 同名
    { id: 'band-row', name: '改過的名字', cues: ['新的提醒'], equipment: '長彈力帶' },        // 動作庫裡已經有的 id
  ],
  sessions: [
    { title: 'A 下肢', day: 'sat', items: [{ exerciseId: 'sit-stand', sets: 3, reps: 10 }, { exerciseId: 'calf-raise', sets: 2, durationSec: 30, perSide: true, restSec: 45, note: '扶好' }] },
    { title: 'B 上肢', day: 'wed', items: [{ exerciseId: 'band-row', sets: 2, reps: 12, weightKg: 2.5 }] },
  ],
});
const NOW = new Date('2026-12-08T03:04:05.000Z');

test('SCHEMA 和提示詞開頭', () => {
  assert.equal(SCHEMA, 'workout-plan/v1');
  assert.ok(PROMPT_HEAD.includes('workout-plan/v1') && PROMPT_HEAD.includes('```json'));
});

test('extractJson：整段貼上、有沒有 ```json 都可以，小毛病會修', () => {
  assert.deepEqual(extractJson('好的，以下是課表：\n```json\n{ "title": "x", }\n```\n祝順利'), { title: 'x' });
  assert.deepEqual(extractJson('{ “title”: “x” }'), { title: 'x' });
  assert.throws(() => extractJson('  '), /內容是空的/);
  assert.throws(() => extractJson('沒有大括號'), /找不到 JSON/);
  assert.throws(() => extractJson('{ title: }'), /JSON 語法有錯/);
});

test('validatePlan：正確的課表', () => {
  const ex = lib(), v = validatePlan(RAW(), ex);
  assert.deepEqual(v.errors, []);
  assert.equal(v.warnings.length, 1);
  assert.match(v.warnings[0], /「椅子深蹲」（sit-stand）和動作庫裡的 chair-squat 同名/);
  assert.deepEqual([...v.idMap], [['calf-raise', 'calf-raise'], ['sit-stand', 'chair-squat'], ['band-row', 'band-row']]);
  assert.deepEqual(v.plan, { title: '第一週', weekOf: '2026-12-07', notes: '慢慢來', sessions: [
    { id: 's1', title: 'A 下肢', day: 'sat', items: [
      { exerciseId: 'chair-squat', sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' },
      { exerciseId: 'calf-raise', sets: 2, reps: null, durationSec: 30, perSide: true, weightKg: null, restSec: 45, note: '扶好' }] },
    { id: 's2', title: 'B 上肢', day: 'wed', items: [{ exerciseId: 'band-row', sets: 2, reps: 12, durationSec: null, perSide: false, weightKg: 2.5, restSec: 60, note: '' }] }] });
  assert.deepEqual(v.defs.get('calf-raise'), { id: 'calf-raise', name: '踮腳尖', bodyParts: ['小腿'], description: '扶著椅背', cues: ['慢慢放下'], equipment: '', catalogId: '' });
  assert.deepEqual(ex, lib(), '給進來的動作庫不會被改到');
  // 動作庫裡已有的動作可以直接用 id，不用再定義
  const v2 = validatePlan({ title: '只用現成的', weekOf: '2026-12-07', sessions: [{ items: [{ exerciseId: 'Band Row', sets: 1, reps: 5 }] }] }, lib());
  assert.deepEqual(v2.errors, []);
  assert.equal(v2.plan.sessions[0].items[0].exerciseId, 'band-row');
  assert.equal(v2.plan.sessions[0].title, '第 1 次訓練');
  // 動作庫也可以用陣列給
  assert.deepEqual(validatePlan(RAW(), [...lib().values()]).errors, []);
});

test('validatePlan：每一種錯誤都說得出是哪裡', () => {
  const bad = (change, re) => { const r = RAW(); change(r); const v = validatePlan(r, lib()); assert.ok(v.errors.some(e => re.test(e)), `${re}：${JSON.stringify(v.errors)}`); };
  for (const x of [null, [], '課表', 3]) assert.match(validatePlan(x, lib()).errors[0], /最外層必須是一個 JSON 物件/);
  bad(r => { r.title = ' '; }, /^title：必填/);
  bad(r => { r.weekOf = '2026/12/07'; }, /^weekOf："2026\/12\/07" 不是 YYYY-MM-DD/);
  bad(r => { r.exercises = {}; }, /^exercises：必須是陣列/);
  bad(r => { r.exercises[0] = '踮腳尖'; }, /^exercises\[0\]：必須是物件/);
  bad(r => { delete r.exercises[0].id; }, /^exercises\[0\]\.id：必填/);
  bad(r => { r.exercises[0].id = '踮腳尖'; }, /^exercises\[0\]\.id："踮腳尖" 只能用英文小寫/);
  bad(r => { r.exercises[1].id = 'calf-raise'; }, /^exercises\[1\]\.id："calf-raise" 重複定義了/);
  bad(r => { delete r.exercises[0].name; }, /^exercises\[0\]\.name：必填/);
  bad(r => { r.sessions = []; }, /^sessions：必填/);
  bad(r => { r.sessions[0] = 1; }, /^sessions\[0\]：必須是物件/);
  bad(r => { r.sessions[1].items = []; }, /^sessions\[1\]\.items：必填/);
  bad(r => { r.sessions[0].items[0] = null; }, /^sessions\[0\]\.items\[0\]：必須是物件/);
  bad(r => { delete r.sessions[0].items[0].exerciseId; }, /^sessions\[0\]\.items\[0\]\.exerciseId：必填/);
  bad(r => { r.sessions[0].items[0].exerciseId = 'nope'; }, /找不到動作 "nope"/);
  bad(r => { r.sessions[0].items[0].sets = 0; }, /\.sets：必須是 1 到 20 的整數/);
  bad(r => { r.sessions[0].items[0].sets = '3 組'; }, /\.sets：必須是 1 到 20 的整數/);
  bad(r => { delete r.sessions[0].items[0].reps; }, /reps（每組幾下）和 durationSec（每組幾秒）至少要寫一個/);
  bad(r => { r.sessions[0].items[0].reps = 0; }, /\.reps：必須是 1 到 500 的整數/);
  bad(r => { r.sessions[0].items[1].durationSec = 4000; }, /\.durationSec：必須是 1 到 3600 的整數/);
  bad(r => { r.sessions[1].items[0].weightKg = 999; }, /\.weightKg：必須是 0 到 500 的數字/);
  bad(r => { r.sessions[0].items[1].restSec = 1000; }, /\.restSec：必須是 0 到 900 的整數/);
});

test('validatePlan：耐力課用步驟寫（熱身、重複幾次、緩和；目標是配速、心率、功率、時速加坡度），不列動作；匯出、缺什麼、大約幾分鐘都認得', () => {
  const raw = { schema: SCHEMA, title: '跑步週', weekOf: '2026-12-07', notes: '每週多一趟', sessions: [
    { title: '跑步間歇', day: 'tue', sport: 'running', steps: [
      { type: 'warmup', durationSec: 900, target: { type: 'heartRate', min: 120, max: 140 } },
      { repeat: 5, steps: [{ type: 'interval', durationSec: 300, target: { type: 'speed', value: 12.9 }, inclinePct: 2 }, { type: 'recovery', durationSec: 120, note: '走路' }] },
      { type: 'cooldown', distanceM: 1000, target: { type: 'pace', min: '6:30', max: 420 } }] },
    { title: '腿', day: 'thu', items: [{ exerciseId: 'band-row', sets: 1, reps: 5 }] }] };
  const v = validatePlan(raw, lib());
  assert.deepEqual([v.errors, v.warnings], [[], []]);
  assert.deepEqual(v.plan.sessions[0], { id: 's1', title: '跑步間歇', day: 'tue', sport: 'running', items: [], steps: [
    { type: 'warmup', durationSec: 900, distanceM: null, target: { type: 'heartRate', min: 120, max: 140 }, inclinePct: null, note: '' },
    { repeat: 5, steps: [
      { type: 'interval', durationSec: 300, distanceM: null, target: { type: 'speed', min: 12.9, max: 12.9 }, inclinePct: 2, note: '' },
      { type: 'recovery', durationSec: 120, distanceM: null, target: null, inclinePct: null, note: '走路' }] },
    { type: 'cooldown', durationSec: null, distanceM: 1000, target: { type: 'pace', min: 390, max: 420 }, inclinePct: null, note: '' }] });
  const j = planToJson({ id: 'p', ...v.plan }, lib());
  assert.deepEqual(j.sessions[0], { title: '跑步間歇', day: 'tue', sport: 'running', steps: [
    { type: 'warmup', durationSec: 900, target: { type: 'heartRate', min: 120, max: 140 } },
    { repeat: 5, steps: [{ type: 'interval', durationSec: 300, target: { type: 'speed', min: 12.9, max: 12.9 }, inclinePct: 2 }, { type: 'recovery', durationSec: 120, note: '走路' }] },
    { type: 'cooldown', distanceM: 1000, target: { type: 'pace', min: 390, max: 420 } }] });
  assert.deepEqual(validatePlan(j, lib()).plan.sessions[0], v.plan.sessions[0], '匯出再匯入一樣');
  const gaps = PF.planGaps({ ...v.plan, sessions: [v.plan.sessions[0]] }, lib()).map(g => g.key);
  assert.ok(!gaps.includes('what') && !gaps.includes('freq'), '只有耐力課：不說「還沒有動作」；排了星期幾');
  const bad = validatePlan({ title: 'x', sessions: [{ sport: 'skiing', steps: [{ type: 'sprint', durationSec: 0, target: { type: 'pace', min: '9', max: '4:00' } }, { repeat: 1, steps: [{ repeat: 2, steps: [] }] }, 5], items: [{ exerciseId: 'band-row', sets: 1, reps: 5 }] }, { sport: 'running', steps: [] }] }, lib());
  assert.deepEqual(bad.errors, ['sessions[0].steps[0].durationSec：必須是 1 到 36000 的整數（秒）', 'sessions[0].steps[0].target：配速的 min、max（或 value）寫 "5:30" 或秒數（每公里），必須在 60 到 3600 秒之間，min 不能比 max 大',
    'sessions[0].steps[1].repeat：必須是 2 到 50 的整數', 'sessions[0].steps[1].steps[0]：重複裡面不能再包重複', 'sessions[0].steps[2]：必須是物件', 'sessions[1].steps：必填，至少要有一步']);
  assert.deepEqual(bad.warnings.filter(w => !/^(沒有寫 weekOf|schema)/.test(w)), ['sessions[0].sport "skiing" 看不懂（要用 running/cycling/walking/hiking/swimming/rowing/cardio/other），先當成 other。', 'sessions[0] 有 steps，items 先忽略（一次訓練是重訓或耐力課，只能選一種）。',
    'sessions[0].steps[0].type "sprint" 看不懂（要用 warmup/interval/recovery/rest/cooldown/other），先當成 other。']);
});

test('validatePlan：提醒（不擋匯入）', () => {
  const warn = (change, re, also) => { const r = RAW(); change(r); const v = validatePlan(r, lib()); assert.deepEqual(v.errors, []); assert.ok(v.warnings.some(w => re.test(w)), `${re}：${JSON.stringify(v.warnings)}`); if (also) also(v); };
  warn(r => { r.schema = 'plan/v0'; }, /^schema 應該是 "workout-plan\/v1"/);
  warn(r => { delete r.weekOf; }, /^沒有寫 weekOf，先當作本週/, v => assert.equal(v.plan.weekOf, PF.ymd(PF.mondayOf(new Date()))));
  warn(r => { r.sessions[0].day = '星期六'; }, /sessions\[0\]\.day "星期六" 看不懂/, v => assert.equal(v.plan.sessions[0].day, ''));
  warn(r => { r.sessions[0].items[0].durationSec = 20; }, /同時寫了 reps 和 durationSec/, v => assert.deepEqual([v.plan.sessions[0].items[0].reps, v.plan.sessions[0].items[0].durationSec], [null, 20]));
});

test('planWrites：新的動作新增、已有的動作只補空的欄位，課表拿到新的 id', () => {
  const ex = lib(), v = validatePlan(RAW(), ex), w = planWrites(v, { exercises: ex, plans: [], now: NOW });
  assert.match(w.plan.id, /^plan_[a-z0-9]+$/);
  assert.deepEqual({ ...w.plan, id: 0 }, { id: 0, ...v.plan, importedAt: '2026-12-08T03:04:05.000Z' });
  assert.equal(w.replaced, null);
  assert.deepEqual(w.exercisesNew, [{ id: 'calf-raise', name: '踮腳尖', bodyParts: ['小腿'], description: '扶著椅背', cues: ['慢慢放下'], equipment: '', primaryVideoId: null, createdAt: '2026-12-08T03:04:05.000Z' }]);
  // 椅子深蹲原本沒有說明：補上；彈力帶划船每一欄都有了：不動
  assert.deepEqual(w.exercisesChanged, [{ ...lib().get('chair-squat'), description: '坐到椅子再站起來' }]);
  assert.deepEqual(ex, lib(), '給進來的動作庫不會被改到');
  // 再匯入一次、兩次拿到的 id 不一樣（沒有同名同週的課表時）
  assert.notEqual(planWrites(v, { exercises: ex, now: NOW }).plan.id, w.plan.id);
});

test('planWrites：overwriteDefs 會用課表裡寫的蓋過動作庫（影片筆記留著）', () => {
  const ex = lib(), w = planWrites(validatePlan(RAW(), ex), { exercises: ex, now: NOW, overwriteDefs: true });
  const row = w.exercisesChanged.find(e => e.id === 'band-row');
  assert.deepEqual(row, { ...lib().get('band-row'), name: '改過的名字', cues: ['新的提醒'], equipment: '長彈力帶' });
  assert.equal(row.primaryVideoId, 'vid_1');
  assert.deepEqual(w.exercisesChanged.map(e => e.id).sort(), ['band-row', 'chair-squat']);
  assert.deepEqual(ex, lib());
});

test('planWrites：動作有 catalogId 的時候帶著', () => {
  const raw = { title: '有圖示的', weekOf: '2026-12-07', exercises: [{ id: 'new-one', name: '新動作', catalogId: 'Push_Ups' }, { id: 'chair-squat', catalogId: 'Chair_Squat' }], sessions: [{ items: [{ exerciseId: 'new-one', sets: 1, reps: 5 }, { exerciseId: 'chair-squat', sets: 1, reps: 5 }] }] };
  const w = planWrites(validatePlan(raw, lib()), { exercises: lib(), now: NOW });
  assert.equal(w.exercisesNew[0].catalogId, 'Push_Ups');
  assert.equal(w.exercisesChanged[0].catalogId, 'Chair_Squat');
});

test('planWrites：同名而且同一週的課表會被取代，id 不變', () => {
  const old = { id: 'plan_old', title: '第一週', weekOf: '2026-12-07', notes: '', sessions: [], importedAt: '2026-12-01T00:00:00.000Z', from: { uid: 'c1', name: '王教練', room: 'r1' } };
  const other = { id: 'plan_other', title: '第一週', weekOf: '2026-11-30', notes: '', sessions: [], importedAt: '2026-11-30T00:00:00.000Z' };
  const plans = [other, old], w = planWrites(validatePlan(RAW(), lib()), { exercises: lib(), plans, now: NOW });
  assert.equal(w.plan.id, 'plan_old');
  assert.equal(w.replaced, old);
  assert.equal(w.plan.importedAt, '2026-12-08T03:04:05.000Z');
  assert.ok(!('from' in w.plan), '跟網頁一樣：整份換掉');
  assert.equal(plans.length, 2);
  // 課表也可以用 Map 給
  assert.equal(planWrites(validatePlan(RAW(), lib()), { exercises: lib(), plans: new Map(plans.map(p => [p.id, p])), now: NOW }).plan.id, 'plan_old');
});

test('planWrites：沒通過檢查的不寫', () => {
  const r = RAW(); r.title = '';
  assert.throws(() => planWrites(validatePlan(r, lib()), { exercises: lib() }), /沒有通過檢查/);
  assert.throws(() => planWrites({ plan: {} }, { exercises: lib() }), /要先用 validatePlan 檢查過/);
});

test('scheduleWrites：排到日子上，跟網頁寫的一樣', () => {
  const plan = planWrites(validatePlan(RAW(), lib()), { exercises: lib(), now: NOW }).plan;
  const before = { '2026-12-10': { planId: 'plan_x', sessionId: 's1' }, '2026-12-12': { planId: 'plan_x', sessionId: 's2' } }, keep = JSON.stringify(before);
  const logs = [
    { id: 'l1', date: '2026-12-20', status: 'done', items: [{ sets: [{ reps: 10 }] }] },       // 那一天做完了
    { id: 'l2', date: '2026-12-21', status: 'done', items: [{ sets: [] }] },                   // 開了但什麼都沒做：不算
    { id: 'l3', date: '2026-12-22', status: 'active', items: [{ sets: [{ reps: 10 }] }] },     // 還沒按完成：不算
  ];
  const days = [['2026-12-12', 0], ['2026-12-16', 1], ['2026-12-01', 0], ['2026-13-01', 0], ['2026-02-30', 0], ['2026-12-19', 5], ['下週六', 0], '2026-12-25', ['2026-12-20', 0], ['2026-12-21', 0], ['2026-12-22', 1], ['2026-12-08', 1]];
  const r = scheduleWrites(before, plan, days, { today: '2026-12-08', logs });
  assert.equal(JSON.stringify(before), keep, '給進來的 schedule 不會被改到');
  assert.deepEqual(r.schedule, {
    '2026-12-10': { planId: 'plan_x', sessionId: 's1' },
    '2026-12-12': { planId: plan.id, sessionId: 's1' },          // 那一天原本排的被換掉
    '2026-12-16': { planId: plan.id, sessionId: 's2' },
    '2026-12-21': { planId: plan.id, sessionId: 's1' },
    '2026-12-22': { planId: plan.id, sessionId: 's2' },
    '2026-12-08': { planId: plan.id, sessionId: 's2' },          // 今天可以排
  });
  assert.deepEqual(r.scheduled, [['2026-12-12', 'A 下肢'], ['2026-12-16', 'B 上肢'], ['2026-12-21', 'A 下肢'], ['2026-12-22', 'B 上肢'], ['2026-12-08', 'B 上肢']]);
  assert.deepEqual(r.skipped, [['2026-12-01', '已經過去的日子'], ['2026-13-01', '沒有這一天'], ['2026-02-30', '沒有這一天'], ['2026-12-19', '課表裡沒有這一次訓練'], ['下週六', '不是 YYYY-MM-DD 的日期'], ['2026-12-25', '不是 YYYY-MM-DD 的日期'], ['2026-12-20', '那一天已經做完訓練了']]);
});

test('scheduleWrites：只有一次訓練的課表、同一天寫兩次、沒有東西要排、超過 60 天', () => {
  const plan = planWrites(validatePlan({ title: '每天伸展', weekOf: '2026-12-07', sessions: [{ title: '伸展', items: [{ exerciseId: 'band-row', sets: 1, durationSec: 30 }] }] }, lib()), { exercises: lib(), now: NOW }).plan;
  let r = scheduleWrites(undefined, plan, [['2026-12-09', 0], ['2026-12-09', 3], ['2026-12-09', 0]], { today: '2026-12-08' });
  assert.deepEqual(r.schedule, { '2026-12-09': { planId: plan.id, sessionId: 's1' } });
  assert.deepEqual(r.scheduled, [['2026-12-09', '伸展']]);
  assert.deepEqual(r.skipped, [['2026-12-09', '課表裡沒有這一次訓練']]);
  r = scheduleWrites({ '2026-12-09': { planId: 'p', sessionId: 's1' } }, plan, [], { today: '2026-12-08' });
  assert.deepEqual(r, { schedule: { '2026-12-09': { planId: 'p', sessionId: 's1' } }, scheduled: [], skipped: [] });
  assert.deepEqual(scheduleWrites({}, plan, undefined, { today: '2026-12-08' }).scheduled, []);
  const many = Array.from({ length: 62 }, (_, i) => [PF.ymd(PF.addDays(new Date(2027, 0, 1), i)), 0]);
  r = scheduleWrites({}, plan, many, { today: '2026-12-08' });
  assert.equal(r.scheduled.length, 60);
  assert.deepEqual(r.skipped, [[many[60][0], '一次最多排 60 天'], [many[61][0], '一次最多排 60 天']]);
  // 沒給 today 就是今天
  assert.deepEqual(scheduleWrites({}, plan, [[PF.ymd(PF.addDays(new Date(), -1)), 0], [PF.ymd(new Date()), 0]]).scheduled, [[PF.ymd(new Date()), '伸展']]);
});

test('planToJson：寫進去的課表轉回 JSON，再檢查一次會得到同一份', () => {
  const ex = lib(), w = planWrites(validatePlan(RAW(), ex), { exercises: ex, now: NOW });
  const after = new Map(ex); for (const e of [...w.exercisesNew, ...w.exercisesChanged]) after.set(e.id, e);
  const json = planToJson(w.plan, after);
  assert.equal(json.schema, 'workout-plan/v1');
  assert.deepEqual(json.exercises.map(e => e.id), ['chair-squat', 'calf-raise', 'band-row']);
  assert.deepEqual(json.sessions[0], { title: 'A 下肢', day: 'sat', items: [{ exerciseId: 'chair-squat', sets: 3, reps: 10, restSec: 60 }, { exerciseId: 'calf-raise', sets: 2, durationSec: 30, perSide: true, restSec: 45, note: '扶好' }] });
  for (const library of [new Map(), after]) {   // 給一個空的動作庫（別人）或原本的動作庫（自己），都得到同一份課表
    const v2 = validatePlan(JSON.parse(JSON.stringify(json)), library);
    assert.deepEqual(v2.errors, []);
    assert.deepEqual(v2.plan, { title: w.plan.title, weekOf: w.plan.weekOf, notes: w.plan.notes, sessions: w.plan.sessions });
  }
  const again = planWrites(validatePlan(json, new Map()), { exercises: new Map(), now: NOW });
  assert.deepEqual(again.exercisesNew.map(e => [e.id, e.name, e.description]), [['chair-squat', '椅子深蹲', '坐到椅子再站起來'], ['calf-raise', '踮腳尖', '扶著椅背'], ['band-row', '彈力帶划船', '坐著拉']]);
});

const LOGS = () => [
  { id: 'log_new', date: '2026-12-06', startedAt: '2026-12-06T01:00:00.000Z', status: 'done', sessionTitle: 'A 下肢', note: '今天\n精神不錯', items: [
    { exerciseId: 'chair-squat', name: '椅子深蹲', planned: { sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: null }, sets: [{ reps: 10, weightKg: 0 }, { reps: 10, weightKg: 0 }, { reps: 8, weightKg: 0 }], note: '第三組  有點喘' },
    { exerciseId: 'calf-raise', name: '踮腳尖', planned: { sets: 2, reps: null, durationSec: 30, perSide: true, weightKg: 2 }, sets: [{ durationSec: 30, weightKg: 2 }, { durationSec: 25, weightKg: 1 }], note: '' },
    { exerciseId: 'band-row', name: '彈力帶划船', planned: { sets: 2, reps: 12, durationSec: null, perSide: false, weightKg: 2.5 }, sets: [], skipped: true, note: '' }] },
  { id: 'log_mid', date: '2026-11-28', startedAt: '2026-11-28T01:00:00.000Z', status: 'done', sessionTitle: 'B 上肢', note: '', items: [
    { exerciseId: 'band-row', name: '彈力帶划船', planned: { sets: 2, reps: 12, durationSec: null, perSide: false, weightKg: 2.5 }, sets: [{ reps: 12, weightKg: 2.5 }, { reps: 12, weightKg: 2.5 }], note: '' }] },
  { id: 'log_empty', date: '2026-12-05', startedAt: '2026-12-05T01:00:00.000Z', status: 'done', sessionTitle: '沒做的那一次', note: '', items: [{ exerciseId: 'band-row', name: '彈力帶划船', planned: { sets: 2, reps: 12 }, sets: [], note: '' }] },
  { id: 'log_old', date: '2026-11-20', startedAt: '2026-11-20T01:00:00.000Z', status: 'done', sessionTitle: '太久以前', note: '', items: [{ exerciseId: 'band-row', name: '彈力帶划船', planned: { sets: 1, reps: 5 }, sets: [{ reps: 5, weightKg: 0 }], note: '' }] },
];

test('logText：一筆紀錄寫成文字', () => {
  assert.equal(logText(LOGS()[0]), [
    '- 2026-12-06（週日）A 下肢',
    '  - chair-squat 椅子深蹲：計畫 3 組 × 10 下；實際 3 組：10、10、8 下；筆記：第三組 有點喘',
    '  - calf-raise 踮腳尖：計畫 2 組 × 每邊 30 秒・2 公斤；實際 2 組：30、25 秒・2 / 1 公斤',
    '  - band-row 彈力帶划船：計畫 2 組 × 12 下・2.5 公斤；實際 跳過',
    '  - 整體筆記：今天 精神不錯'].join('\n'));
});

test('promptText：格式說明＋動作庫＋最近的紀錄（舊的在前面）', () => {
  const t = promptText({ exercises: lib(), logs: LOGS(), today: '2026-12-08' });
  assert.ok(t.startsWith(PROMPT_HEAD + '\n\n## 動作庫裡已有的動作\n\n'));
  const rows = ['- band-row｜彈力帶划船｜上背', '- chair-squat｜椅子深蹲｜大腿前側、臀部'];
  if ('彈力帶划船'.localeCompare('椅子深蹲', 'zh-Hant') > 0) rows.reverse();   // 照名稱排（跟網頁一樣用 zh-Hant 的順序）
  assert.ok(t.includes('\n\n' + rows.join('\n') + '\n\n## 最近兩週的訓練紀錄（調整難度時請參考）\n\n'));
  assert.ok(t.endsWith(logText(LOGS()[1]) + '\n' + logText(LOGS()[0])), '兩週內、有做東西的紀錄，由舊到新');
  assert.ok(!t.includes('太久以前') && !t.includes('沒做的那一次') && !t.includes('我的需求'));
  // 動作庫是空的、沒有紀錄
  const empty = promptText({ exercises: [], logs: [], today: '2026-12-08' });
  assert.ok(empty.includes('## 動作庫\n\n動作庫目前是空的，所有動作都要在 exercises 裡完整定義。'));
  assert.ok(empty.endsWith('（這兩週還沒有訓練紀錄）'));
  // 換天數
  const month = promptText({ exercises: lib(), logs: LOGS(), days: 30, today: '2026-12-08' });
  assert.ok(month.includes('## 最近 30 天的訓練紀錄') && month.includes('太久以前'));
  assert.ok(promptText({ exercises: lib(), logs: [], days: 7, today: '2026-12-08' }).endsWith('（這 7 天還沒有訓練紀錄）'));
});

test('一次呼叫不會留東西給下一次', () => {
  validatePlan(RAW(), lib());
  // 上一次的動作庫不在了：同一份課表對空的動作庫檢查，不會再有「同名」的提醒，id 也不會被換掉
  const v = validatePlan(RAW(), new Map());
  assert.deepEqual(v.warnings, []);
  assert.equal(v.plan.sessions[0].items[0].exerciseId, 'sit-stand');
  assert.match(validatePlan({ title: 'x', weekOf: '2026-12-07', sessions: [{ items: [{ exerciseId: 'band-row', sets: 1, reps: 1 }] }] }, new Map()).errors[0], /找不到動作 "band-row"/);
});

test('pastLogWrites：補記做過的訓練——照課表上的組數記成做完的紀錄', () => {
  const ex = lib(), v = validatePlan(RAW(), ex), w = planWrites(v, { exercises: ex, plans: [], now: NOW });
  const all = new Map(ex); for (const e of [...w.exercisesNew, ...w.exercisesChanged]) all.set(e.id, e);
  const r = pastLogWrites(w.plan, [['2026-12-05', 0], ['2026-12-02', 1]], { exercises: all, logs: [], today: '2026-12-08' });
  assert.deepEqual(r.recorded, [['2026-12-05', 'A 下肢'], ['2026-12-02', 'B 上肢']]);
  assert.deepEqual(r.skipped, []);
  const [a, b] = r.logs, at = new Date(new Date(2026, 11, 5).getTime() + 12 * 3600 * 1000).toISOString();
  assert.match(a.id, /^log_[a-z0-9]+$/); assert.notEqual(a.id, b.id);
  assert.deepEqual({ ...a, id: 0, items: 0 }, { id: 0, planId: w.plan.id, sessionId: 's1', planTitle: '第一週', sessionTitle: 'A 下肢', date: '2026-12-05', startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true, items: 0 });
  assert.deepEqual(a.items[0], { exerciseId: 'chair-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], planned: { sets: 3, reps: 10, durationSec: null, perSide: false, weightKg: null, restSec: 60, note: '' },
    phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false, sets: [0, 1, 2].map(() => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: 10, durationSec: null, weightKg: 0 })), note: '', videoIds: [] });
  assert.deepEqual(a.items[1].planned, { sets: 2, reps: null, durationSec: 30, perSide: true, weightKg: null, restSec: 45, note: '扶好' });
  assert.deepEqual(a.items[1].sets, [0, 1].map(() => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: null, durationSec: 30, weightKg: 0 })));   // 計時的動作記秒數
  assert.deepEqual(b.items[0].sets.map(x => [x.reps, x.weightKg]), [[12, 2.5], [12, 2.5]]);
  assert.equal(logText(a).split('\n')[1], '  - chair-squat 椅子深蹲：計畫 3 組 × 10 下；實際 3 組：10、10、10 下');
  all.get('chair-squat').bodyParts.push('改到了嗎'); assert.deepEqual(a.items[0].bodyParts, ['大腿前側', '臀部']);   // 紀錄裡的是複製的那一份
});

test('pastLogWrites：哪些日子不補', () => {
  const ex = lib(), v = validatePlan(RAW(), ex), w = planWrites(v, { exercises: ex, plans: [], now: NOW }), plan = w.plan;
  const all = new Map(ex); for (const e of w.exercisesNew) all.set(e.id, e);
  const have = [{ id: 'log_old', planId: plan.id, sessionId: 's1', date: '2026-12-05', status: 'done', items: [] }, { id: 'log_other', planId: 'another', sessionId: 's2', date: '2026-12-02', status: 'done', items: [] }];
  const r = pastLogWrites(plan, [['2026-12-05', 0], ['2026-12-05', 1], ['2026-12-02', 1], ['2026-12-02', 1], ['2026-12-09', 0], ['2026-12-08', 0], ['2026-02-30', 0], ['12/05', 0], ['2026-12-01', 5], '2026-12-01'], { exercises: all, logs: have, today: '2026-12-08' });
  assert.deepEqual(r.recorded, [['2026-12-05', 'B 上肢'], ['2026-12-02', 'B 上肢'], ['2026-12-08', 'A 下肢']]);   // 同一天的另一次訓練可以補；別份課表的紀錄不算；今天可以補
  assert.deepEqual(r.skipped, [['2026-12-05', '這一天已經記過這一次訓練了'], ['2026-12-02', '這一天已經記過這一次訓練了'], ['2026-12-09', '還沒到的日子'], ['2026-02-30', '沒有這一天'], ['12/05', '不是 YYYY-MM-DD 的日期'], ['2026-12-01', '課表裡沒有這一次訓練'], ['2026-12-01', '不是 YYYY-MM-DD 的日期']]);
  assert.equal(r.logs.length, 3);
  assert.deepEqual(pastLogWrites({ ...plan, sessions: [{ id: 's1', title: '空的', items: [] }] }, [['2026-12-01', 0]], { exercises: all, today: '2026-12-08' }).skipped, [['2026-12-01', '這一次訓練還沒有動作']]);
  assert.deepEqual(pastLogWrites(plan, [], { exercises: all, today: '2026-12-08' }), { logs: [], recorded: [], skipped: [] });
  const many = pastLogWrites(plan, Array.from({ length: 62 }, (_, i) => [`2026-${String(1 + Math.floor(i / 28)).padStart(2, '0')}-${String(1 + i % 28).padStart(2, '0')}`, 0]), { exercises: all, today: '2026-12-08' });
  assert.equal(many.logs.length, 60); assert.deepEqual(many.skipped.map(x => x[1]), ['一次最多補記 60 天', '一次最多補記 60 天']);
  // 動作庫裡沒有的動作：名字先用 id（跟網頁一樣），不會出錯
  assert.equal(pastLogWrites(plan, [['2026-12-01', 1]], { exercises: [], today: '2026-12-08' }).logs[0].items[0].name, 'band-row');
});

test('plan-format.mjs 不用 Node 專有的東西（要能放到沒有檔案系統的環境）', () => {
  const src = readFileSync(MOD, 'utf8');
  assert.ok(!/['"]node:|\brequire\s*\(|\bprocess\s*\.|\bBuffer\b|import\.meta|^\s*import\s/m.test(src));
  assert.equal(PF.PAGE_BLOCKS, undefined);
});

/* ---------- YouTube：示範影片、跟著影片做 ---------- */
test('ytParse：認得各種 YouTube 網址，t= 是從哪裡開始；不是一支影片的網址回 null', () => {
  const { ytParse, ytWatch, clockSec } = PF, ID = 'AbCdEfGhIjK';
  for (const [u, from] of [[`https://youtu.be/${ID}`, null], [`https://www.youtube.com/watch?v=${ID}&t=1m30s`, 90], [`youtube.com/shorts/${ID}`, null], [`https://m.youtube.com/watch?v=${ID}&t=90`, 90],
    [`https://www.youtube-nocookie.com/embed/${ID}?start=12`, 12], [`https://youtu.be/${ID}?t=45s`, 45], [ID, null], [`https://www.youtube.com/live/${ID}`, null]]) assert.deepEqual(ytParse(u), { id: ID, from }, u);
  for (const u of ['https://www.youtube.com/@homegym-demo', 'https://evil.example/watch?v=' + ID, 'javascript:alert(1)', '', null, 'hello', `https://youtu.be/${ID}x`, 'https://www.youtube.com/watch?v=short']) assert.equal(ytParse(u), null, String(u));
  assert.equal(ytWatch(ID), `https://www.youtube.com/watch?v=${ID}`);
  assert.equal(ytWatch(ID, 12), `https://www.youtube.com/watch?v=${ID}&t=12s`);
  assert.deepEqual(['12', '0:12', '1:02:03', '1：30', '', null, 'abc', '0:75'].map(clockSec), [12, 12, 3723, 90, null, null, NaN, NaN]);
});

test('課表 JSON：youtube（示範影片）和 followAs（跟著影片做）收進來、寫出去都一樣；看不懂的網址只是提醒', () => {
  const raw = { title: '有影片', weekOf: '2026-12-07', exercises: [
    { id: 'sit', name: '坐站', youtube: { url: 'https://youtu.be/AbCdEfGhIjK?t=12', to: 47, title: '正確姿勢' } },
    { id: 'yt-hiit', name: '坐著的 HIIT', youtube: 'https://www.youtube.com/watch?v=ZyXwVuTsRqP', followAs: 'hiit' },
    { id: 'bad', name: '壞網址', youtube: 'https://www.youtube.com/@channel' }],
    sessions: [{ items: [{ exerciseId: 'sit', sets: 2, reps: 8 }, { exerciseId: 'yt-hiit', sets: 1, durationSec: 1200, restSec: 0 }, { exerciseId: 'bad', sets: 1, reps: 5 }] }] };
  const v = validatePlan(raw, new Map());
  assert.deepEqual(v.errors, []);
  assert.ok(v.warnings.some(w => /exercises\[2\]\.youtube 不是一支 YouTube 影片的網址/.test(w)), v.warnings.join('\n'));
  assert.deepEqual(v.defs.get('sit').yt, { id: 'AbCdEfGhIjK', title: '正確姿勢', from: 12, to: 47 });
  assert.deepEqual([v.defs.get('yt-hiit').yt, v.defs.get('yt-hiit').follow], [{ id: 'ZyXwVuTsRqP' }, { as: 'hiit' }]);
  assert.ok(!('yt' in v.defs.get('bad')) && !('follow' in v.defs.get('bad')));
  const w = planWrites(v, { exercises: [], now: NOW });
  assert.deepEqual(w.exercisesNew.map(e => [e.id, e.yt || null, e.follow || null]), [['sit', { id: 'AbCdEfGhIjK', title: '正確姿勢', from: 12, to: 47 }, null], ['yt-hiit', { id: 'ZyXwVuTsRqP' }, { as: 'hiit' }], ['bad', null, null]]);
  const out = planToJson(w.plan, w.exercisesNew);
  assert.deepEqual(out.exercises.map(e => [e.id, e.youtube || null, e.followAs || null]), [
    ['sit', { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', title: '正確姿勢', from: 12, to: 47 }, null], ['yt-hiit', { url: 'https://www.youtube.com/watch?v=ZyXwVuTsRqP' }, 'hiit'], ['bad', null, null]]);
  // 寫出去的再收進來：一樣
  const v2 = validatePlan(out, new Map());
  assert.deepEqual([v2.defs.get('sit').yt, v2.defs.get('yt-hiit').yt, v2.defs.get('yt-hiit').follow], [v.defs.get('sit').yt, v.defs.get('yt-hiit').yt, { as: 'hiit' }]);
  // 已經有示範影片的動作：沒有 overwriteDefs 不會被換掉
  const have = [{ id: 'sit', name: '坐站', bodyParts: [], description: '', cues: [], equipment: '', primaryVideoId: null, yt: { id: 'OldOldOld12' } }];
  assert.deepEqual(planWrites(validatePlan(raw, have), { exercises: have, now: NOW }).exercisesChanged.filter(e => e.id === 'sit'), []);
  assert.deepEqual(planWrites(validatePlan(raw, have), { exercises: have, now: NOW, overwriteDefs: true }).exercisesChanged.find(e => e.id === 'sit').yt.id, 'AbCdEfGhIjK');
});

/* ---------- 說明裡不收某一次訓練的成績 ---------- */
test('plainHow：說明只留怎麼做；括號裡的組數重量拿掉括號，整句在講成績的拿掉那一句；平常的說明（幾公斤的重物、停幾秒、幾度）不動', () => {
  assert.deepEqual(plainHow('採用寬站距相撲站姿，保持背部平直。下蹲握緊槓鈴後拉起至站直。此筆紀錄為 easy max 190 kg。'), { text: '採用寬站距相撲站姿，保持背部平直。下蹲握緊槓鈴後拉起至站直。', cut: ['此筆紀錄為 easy max 190 kg。'] });
  assert.deepEqual(plainHow('仰躺於地面進行地板臥推（5x5，55 kg），大臂觸地停頓後推起。'), { text: '仰躺於地面進行地板臥推，大臂觸地停頓後推起。', cut: ['（5x5，55 kg）'] });
  assert.equal(plainHow('單手進行肩推訓練（3x10，10/12/16 kg），核心收緊。').text, '單手進行肩推訓練，核心收緊。');
  assert.equal(plainHow('進行地板臥推 easy max（60 kg）與頸前借力推（8x3，50 kg）。').text, '');
  assert.equal(plainHow('仰臥拉舉。此筆紀錄為總量 50 下，未填入重量。').text, '仰臥拉舉。');
  assert.equal(plainHow('Stand tall. This record was an easy max of 190 kg.').text, 'Stand tall.');
  for (const t of ['雙腳與肩同寬，雙手在胸前抱著 5 公斤重物。用臀部與腿部力量站起，再平穩慢速坐回椅面。', '往斜前上方推出去（像地雷管肩推的方向），手不超過頭頂。', '每個部位停留約 30–45 秒並保持自然呼吸。',
    '以約 75–85 RPM 的舒適節奏踩踏 10 分鐘。', '背部打直微前傾約 30 度。', '坐下時花約 3 秒慢速控制', '下背貼穩地面，吸氣 4 秒、吐氣 6 秒', '']) assert.deepEqual(plainHow(t), { text: t, cut: [] }, t);
});
test('validatePlan：動作的說明、要點裡某一次訓練的成績不存進去，提醒裡說拿掉了什麼；其他照常', () => {
  const raw = { schema: 'workout-plan/v1', title: '舊紀錄', weekOf: '2026-12-07', exercises: [
    { id: 'sumo-deadlift', name: '相撲硬舉', description: '寬站距握住槓鈴，拉起至站直。此筆紀錄為 easy max 190 kg。', cues: ['膝蓋順著腳尖打開', '這次 5x5 130'] },
    { id: 'chair-stand', name: '負重椅上坐站', description: '雙手在胸前抱著 5 公斤重物，站起再慢慢坐回。', cues: ['坐下時花約 3 秒'] }],
    sessions: [{ title: '一', items: [{ exerciseId: 'sumo-deadlift', sets: 3, reps: 5 }, { exerciseId: 'chair-stand', sets: 3, reps: 8 }] }] };
  const v = validatePlan(raw, new Map());
  assert.deepEqual(v.errors, []);
  const w = planWrites(v, { exercises: new Map(), plans: [], now: new Date('2026-12-07T00:00:00Z') }), by = Object.fromEntries(w.exercisesNew.map(e => [e.id, e]));
  assert.equal(by['sumo-deadlift'].description, '寬站距握住槓鈴，拉起至站直。');
  assert.deepEqual(by['sumo-deadlift'].cues, ['膝蓋順著腳尖打開']);
  assert.equal(by['chair-stand'].description, '雙手在胸前抱著 5 公斤重物，站起再慢慢坐回。');
  assert.deepEqual(by['chair-stand'].cues, ['坐下時花約 3 秒']);
  const hit = v.warnings.filter(x => /的說明只寫怎麼做/.test(x));
  assert.equal(hit.length, 1);
  assert.ok(hit[0].includes('相撲硬舉') && hit[0].includes('此筆紀錄為 easy max 190 kg。') && hit[0].includes('這次 5x5 130'), hit[0]);
});

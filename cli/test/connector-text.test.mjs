// 連接器講給 AI 聽的那些話（server/lib/tools.mjs、server/lib/connect.mjs）。執行：node --test cli/test/*.test.mjs
// 一、排課表之前要問的八件事，跟網頁「給 AI 的提示詞」那張表是不是同一張，還有開始之前的那一步（適不適合直接開始運動）；
// 二、存課表可以是第一個也是唯一一個呼叫，說明有沒有講清楚；
// 三、存課表的結果第一行是不是一句白話（存了／沒存）。動作是假的，不連網路。
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { TOOLS, INTAKE, intakeText, toolList, callTool } from '../../server/lib/tools.mjs';

const HTML = fileURLToPath(new URL('../../運動筆記.html', import.meta.url));
const hasPage = existsSync(HTML);
const tool = n => TOOLS.find(t => t.name === n);
const P = { title: '第 1 週', sessions: [{ title: 'A', items: [{ exerciseId: 'chair-sit-to-stand', sets: 3, reps: 10 }] }] };
const SAVED = { ok: true, saved: true, plan: { id: 'plan_1', title: '第 1 週', weekOf: '2026-12-07', sessions: ['第一次：下肢', '第二次：平衡'] }, replaced: false, exercises: { added: [], updated: [] },
  scheduled: [['2026-12-12', '第一次：下肢']], skipped: [['2026-12-01', '已經過去的日子']], recorded: [['2026-12-05', '第二次：平衡']], skippedDone: [], warnings: [], matched: [], created: [], similar: [] };

test('要問的八件事跟網頁那張表一樣：同樣的代號、同樣的順序、同樣的字（第一格帶著網頁上的例子）', { skip: hasPage ? false : '旁邊沒有 運動筆記.html，沒辦法比對' }, () => {
  const html = readFileSync(HTML, 'utf8'), a = html.indexOf('\nconst NEED_FIELDS = ['), b = html.indexOf('\n];', a);
  assert.ok(a > 0 && b > a);
  const page = [...html.slice(a, b).matchAll(/^\s*\['([a-z]+)', '([^']+)', '([^']+)'/gm)].map(m => [m[1], m[2], m[3]]);
  assert.equal(page.length, 8);
  assert.deepEqual(INTAKE.map(([k]) => k), page.map(([k]) => k));
  assert.deepEqual(INTAKE.map(([, label]) => label), page.map(([k, label, example]) => (k === 'who' ? `${label}（${example}）` : label)));
});

test('要問的八件事：字就是這八句', () => {
  assert.deepEqual(INTAKE.map(([, label]) => label), ['運動的人（例如：78 歲，女性）', '身體狀況、要注意的地方', '目標', '一週練幾次、哪幾天', '每次多久', '手邊的器材', '要避開的動作', '這次想調整的地方']);
});

test('get_guide 的回覆：最前面是「先問這八件事」，再來才是怎麼存和格式；說明了不要亂編、不要重問、只是整理筆記的時候不用問', async () => {
  const r = await callTool({ guide: async () => ({ text: '## 欄位規則\n- title：課表名稱' }) }, {}, 'get_guide', {}), t = r.content[0].text;
  assert.ok(t.startsWith('## Before you design or change a plan\n'));
  const at = INTAKE.map(([, label], i) => t.indexOf(`${i + 1}. ${label}\n`));
  assert.ok(at.every((x, i) => x > 0 && (i === 0 || x > at[i - 1])), JSON.stringify(at));
  assert.ok(at[7] < t.indexOf('## Saving the plan') && t.indexOf('## Saving the plan') < t.indexOf('## 欄位規則\n- title'));
  for (const s of ['in one message and in their language', 'Do not ask again', 'do not make any of it up', 'as they wrote them, save it without these questions and without the check below', 'call add_plan with the plan instead', 'doctor, physical therapist or qualified coach']) assert.ok(t.includes(s), s);
  assert.ok(!t.includes('What this person has already said'), '現在什麼都沒有存');
  assert.ok(!/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(t));
});

test('get_guide 的回覆：八件事後面是「適不適合直接開始」那一步——用自己的話問、只問還沒說的、不下診斷；有狀況就明說要先給醫師或物理治療師看，還是可以先排一份保守的但要標明；不照抄問卷', async () => {
  const t = (await callTool({ guide: async () => ({ text: 'BODY' }) }, {}, 'get_guide', {})).content[0].text;
  const a = t.indexOf('## Is it safe to start\n'), b = t.indexOf('## Saving the plan');
  assert.ok(a > t.indexOf('8. 這次想調整的地方') && b > a);
  const part = t.slice(a, b);
  for (const s of ['in your own words', 'a heart condition or high blood pressure', 'chest pain at rest or during activity', 'get dizzy, faint or lose their balance', 'a bone, joint or soft-tissue problem that activity could make worse', 'take medicine for a long-term condition',
    'an operation, a fall or a hospital stay recently', 'told by a doctor to exercise only under supervision', 'Ask only about what they have not told you', 'their answer to item 2 may already cover it', 'in the same message as the other missing items', 'Do not diagnose.',
    'does not exercise regularly and has a known heart, metabolic (such as diabetes) or kidney disease, or reports any of those symptoms', 'say plainly that a doctor or physiotherapist should clear exercise first', 'clearly marked as waiting for that review', 'do not present it as safe', 'With none of these, go ahead.',
    'ACSM 2015 preparticipation screening', 'PAR-Q+', 'do not reproduce or reword it', 'eparmedx.com']) assert.ok(part.includes(s), s);
  assert.ok(part.split('\n').filter(l => l.trim()).length <= 4, '短短幾行就好');
  assert.ok(!/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(part));
  assert.ok(!/\?/.test(part), '裡面沒有一題一題的問句（不是問卷）');
});

test('以後要帶出「這個人已經說過的」：交給 known 就多一段，沒說過的照樣要問', async () => {
  const t = intakeText({ who: ' 78 歲，女性 ', gear: '椅子\n彈力帶', goal: '', nope: 'x' });
  assert.ok(t.includes('## What this person has already said\n\n- 運動的人（例如：78 歲，女性）：78 歲，女性\n- 手邊的器材：椅子 彈力帶\n\nUse these as they are and ask only for the rest'));
  assert.ok(!t.includes('- 目標：') && !t.includes('nope'));
  const r = await callTool({ guide: async () => ({ text: 'BODY', known: { avoid: '不要跳' } }) }, {}, 'get_guide', {});
  assert.ok(r.content[0].text.includes('- 要避開的動作：不要跳') && r.content[0].text.endsWith('\n\nBODY'));
  assert.equal(intakeText(), intakeText({}));
});

test('二十五個工具；add_plan 的說明講了可以直接叫、動作照名稱對、設計之前要先問；get_guide 的說明講了它不是一定要叫', () => {
  assert.deepEqual(toolList().map(t => t.name), ['get_guide', 'list_people', 'list_exercises', 'find_exercises', 'list_plans', 'get_plan', 'get_logs', 'get_summary', 'get_day', 'get_activities', 'get_bests', 'get_notes', 'get_insights', 'add_plan', 'assign_plan', 'add_past_workouts', 'add_workout_records', 'change_workout_records', 'add_workout_note', 'add_exercise_note', 'add_activities', 'set_athlete_profile', 'set_exercise_names', 'save_plan_needs', 'set_exercise_guide', 'set_exercise_demo']);
  assert.ok(toolList().every(t => !('run' in t) && !('say' in t) && !('fails' in t)));
  const add = tool('add_plan').description, guide = tool('get_guide').description;
  for (const s of ['first and only call', 'no other tool has to be called before it', 'names are matched to the exercises already in the person\'s library', 'ask the person for whatever is missing instead of making it up', 'say plainly that a doctor or physiotherapist should clear exercise first (get_guide lists what to check)', 'begins with one line saying whether the plan was saved', 'doctor, physical therapist or qualified coach']) assert.ok(add.includes(s), s);
  for (const s of ['Optional', 'add_plan works without it', 'not needed just to save a plan']) assert.ok(guide.includes(s), s);
  assert.ok(!/before add_plan|first so that/i.test(guide) && !/see get_guide or list_exercises/.test(JSON.stringify(tool('add_plan').inputSchema)));
  const set = tool('set_exercise_names');
  assert.deepEqual([Object.keys(set.inputSchema.properties), set.inputSchema.required, set.annotations.readOnlyHint], [['exercise', 'add', 'remove', 'same_as', 'not_same'], ['exercise'], false]);
  for (const t of toolList()) assert.ok(!/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(JSON.stringify(t)), t.name);
});

test('add_plan 的結果：第一行說存了（名稱、哪一週、幾次訓練、排在哪幾天、補記了哪幾天），空一行之後是原本的 JSON', async () => {
  const r = await callTool({ planAdd: async () => SAVED }, {}, 'add_plan', { plan: P, schedule: [{ date: '2026-12-12' }] });
  const [first, ...rest] = r.content[0].text.split('\n');
  assert.equal(first, 'Saved: the plan "第 1 週" (week of 2026-12-07) is now in the person\'s account. Sessions (2): 第一次：下肢; 第二次：平衡. On the calendar: 2026-12-12 第一次：下肢. Recorded as done: 2026-12-05 第二次：平衡. Not put on the calendar: 2026-12-01 已經過去的日子.');
  assert.equal(rest[0], '');
  assert.deepEqual(JSON.parse(rest.slice(1).join('\n')), SAVED);
  assert.ok(!r.isError);
  const sim = await callTool({ planAdd: async () => ({ ...SAVED, replaced: true, scheduled: [], skipped: [], recorded: [], similar: [{ given: '背蹲舉', id: 'squat', name: '深蹲' }] }) }, {}, 'add_plan', { plan: P });
  assert.equal(sim.content[0].text.split('\n')[0], 'Saved: the plan "第 1 週" (week of 2026-12-07) is now in the person\'s account, in place of the earlier plan with the same title and week. Sessions (2): 第一次：下肢; 第二次：平衡. No day was put on the calendar. Possibly the same exercise as one the person already has: 背蹲舉 and 深蹲. Ask the person; when they say it is the same, call set_exercise_names with same_as.');
});

test('add_plan 只檢查、或被退回的時候：第一行說沒有存', async () => {
  const dry = await callTool({ planAdd: async () => ({ ok: true, saved: false, dryRun: true, warnings: [], plan: { title: '第 1 週', weekOf: '2026-12-07', sessions: [{ title: 'A', items: 1 }] } }) }, {}, 'add_plan', { plan: P, dry_run: true });
  assert.ok(dry.content[0].text.startsWith('Nothing was saved: this was only a check (dry_run), and the plan "第 1 週" (week of 2026-12-07) has no mistakes. Call add_plan again without dry_run to save it.\n\n{'));
  const bad = await callTool({ planAdd: async () => { throw Object.assign(new Error('課表有 1 個地方要改，沒有存。'), { code: 'invalid', details: ['title：必填，請寫課表名稱'] }); } }, {}, 'add_plan', { plan: P });
  assert.deepEqual([bad.isError, bad.content[0].text], [true, 'Nothing was saved. 課表有 1 個地方要改，沒有存。\n- title：必填，請寫課表名稱']);
  const none = await callTool({}, {}, 'add_plan', {});
  assert.deepEqual([none.isError, none.content[0].text], [true, 'Nothing was saved. plan is required.']);
  const other = await callTool({ plansList: async () => { throw Object.assign(new Error('沒有權限。'), { code: 'permission-denied' }); } }, {}, 'list_plans', {});
  assert.equal(other.content[0].text, '沒有權限。', '別的工具的錯誤訊息不變');
  const plain = await callTool({ plansList: async () => ({ count: 0, plans: [] }) }, {}, 'list_plans', {});
  assert.equal(plain.content[0].text, '{"count":0,"plans":[]}', '別的工具的結果還是只有 JSON');
});

test('set_exercise_names：參數交給 exerciseAlias；結果第一行說存了什麼；少了該給的東西不會去叫動作', async () => {
  const calls = [], a = { exerciseAlias: async (s, o) => { calls.push(o); return { ok: true, changed: true, exercise: { id: 'squat', name: '深蹲', aliases: ['背蹲舉'], ...(o.sameAs ? { sameAs: { id: 'x', name: '槓鈴深蹲' } } : {}) } }; } };
  let r = await callTool(a, {}, 'set_exercise_names', { exercise: '深蹲', add: ['背蹲舉'] });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { exercise: '深蹲', add: ['背蹲舉'], notSame: false });
  assert.ok(r.content[0].text.startsWith('Saved: "深蹲" also goes by 背蹲舉.\n\n{"ok":true'));
  r = await callTool(a, {}, 'set_exercise_names', { exercise: 'squat', add: '背蹲舉', remove: ['舊名'], same_as: '槓鈴深蹲' });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[1])), { exercise: 'squat', add: ['背蹲舉'], remove: ['舊名'], sameAs: '槓鈴深蹲', notSame: false });
  assert.ok(r.content[0].text.startsWith('Saved: "深蹲" also goes by 背蹲舉, and counts as the same exercise as "槓鈴深蹲".'));
  r = await callTool(a, {}, 'set_exercise_names', { exercise: 'squat', not_same: 'true' });
  assert.equal(calls[2].notSame, true);
  r = await callTool({ exerciseAlias: async () => ({ ok: true, changed: false, exercise: { id: 'squat', name: '深蹲' } }) }, {}, 'set_exercise_names', { exercise: 'squat', not_same: true });
  assert.ok(r.content[0].text.startsWith('Nothing changed: "深蹲" already was that way.'));
  for (const bad of [{}, { exercise: 'squat' }, { add: ['x'] }, { exercise: 'squat', add: [1] }, { exercise: 'squat', add: [] }]) { const x = await callTool(a, {}, 'set_exercise_names', bad); assert.equal(x.isError, true, JSON.stringify(bad)); }
  assert.equal(calls.length, 3);
});

test('set_exercise_demo：參數交給 exerciseDemo；結果第一行說存了什麼；少了該給的東西不會去叫動作', async () => {
  const calls = [], a = { exerciseDemo: async (s, o) => { calls.push(o); return { ok: true, changed: true, exercise: { id: 'squat', name: '深蹲', demo: o.clear ? null : { url: 'https://www.youtube.com/watch?v=AbCdEfGhIjK', ...(o.from ? { from: o.from } : {}), ...(o.to ? { to: o.to } : {}) } } }; } };
  let r = await callTool(a, {}, 'set_exercise_demo', { exercise: '深蹲', url: 'https://youtu.be/AbCdEfGhIjK', from: 12, to: 47 });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { exercise: '深蹲', url: 'https://youtu.be/AbCdEfGhIjK', from: 12, to: 47, clear: false });
  assert.ok(r.content[0].text.startsWith('Saved: "深蹲" now has the demo video https://www.youtube.com/watch?v=AbCdEfGhIjK (12s to 47s).\n\n{"ok":true'), r.content[0].text);
  r = await callTool(a, {}, 'set_exercise_demo', { exercise: 'squat', url: 'https://youtu.be/AbCdEfGhIjK' });
  assert.ok(r.content[0].text.startsWith('Saved: "深蹲" now has the demo video https://www.youtube.com/watch?v=AbCdEfGhIjK.'), r.content[0].text);
  r = await callTool(a, {}, 'set_exercise_demo', { exercise: 'squat', clear: 'true' });
  assert.equal(calls[2].clear, true);
  assert.ok(r.content[0].text.startsWith('Saved: "深蹲" no longer has a demo video.'));
  r = await callTool({ exerciseDemo: async () => ({ ok: true, changed: false, exercise: { id: 'squat', name: '深蹲', demo: null } }) }, {}, 'set_exercise_demo', { exercise: 'squat', clear: true });
  assert.ok(r.content[0].text.startsWith('Nothing changed: "深蹲" already was that way.'));
  for (const bad of [{}, { exercise: 'squat' }, { url: 'https://youtu.be/AbCdEfGhIjK' }, { exercise: '', clear: true }]) { const x = await callTool(a, {}, 'set_exercise_demo', bad); assert.equal(x.isError, true, JSON.stringify(bad)); }
  assert.equal(calls.length, 3);
});

test('連上的時候給 AI 的那段話：存課表不用先叫別的、動作照名稱對、get_guide 可叫可不叫、設計之前要先問、不要亂編；原本的風險提醒和就醫那一句都還在', () => {
  const src = readFileSync(new URL('../../server/lib/connect.mjs', import.meta.url), 'utf8'), m = src.match(/\nconst INSTRUCTIONS = '((?:[^'\\\n]|\\.)*)';\n/);
  assert.ok(m);
  const t = m[1].replace(/\\'/g, '\'');
  for (const s of ['To save a plan, call add_plan: no other call is needed before it', 'names are matched to the exercises the person already has', 'do not call list_exercises or list_plans just to add a plan', 'get_guide is optional',
    'Before you design or change a plan, make sure you know', 'ask the person for whatever is missing in one message instead of making it up', 'skip the questions when they only want their own notes saved as written', 'set_exercise_names',
    'Check as well, in your own words, whether their health or symptoms (a heart condition, chest pain, dizziness or fainting, a bone or joint problem, a recent operation or fall) mean a doctor or physiotherapist should clear exercise first, and say so plainly when they do',
    'get_day', 'add_workout_note', 'get_notes', 'add_exercise_note', 'get_activities', 'add_activities', 'get_bests', 'screenshot',
    'A plan written by an AI can be wrong or unsuitable for this person\'s age, medical history and condition', 'a doctor, physical therapist or qualified coach should look at it before they follow it',
    'stop training and seek medical care if they feel chest pain, dizziness, breathlessness or sharp joint pain', 'Do not give medical advice.']) assert.ok(t.includes(s), s);
  assert.ok(!/call get_guide first/.test(t) && !/\b(MUST|CRITICAL|IMPORTANT|ALWAYS|NEVER)\b/.test(t));
  assert.ok(t.length < 2400, String(t.length));
});

test('add_plan 的結果：課表還缺什麼（M15，跟網頁編輯課表最上面同一份檢查）接在第一行最後，只是提醒；get_guide 先講會檢查哪些', async () => {
  const GAPS = [{ key: 'what', label: '做什麼', text: '沒有平衡動作' }, { key: 'prog', label: '怎麼往上加', text: '沒寫什麼時候加、一次加多少' }];
  const r = await callTool({ planAdd: async () => ({ ...SAVED, gaps: GAPS }) }, {}, 'add_plan', { plan: P });
  assert.ok(r.content[0].text.split('\n')[0].endsWith('Not put on the calendar: 2026-12-01 已經過去的日子. It still leaves out (only a reminder; it was saved anyway): 做什麼: 沒有平衡動作; 怎麼往上加: 沒寫什麼時候加、一次加多少. The app shows the person the same list. Go over these with the person, then call add_plan again with the same title and week to replace it.'));
  assert.deepEqual(JSON.parse(r.content[0].text.slice(r.content[0].text.indexOf('\n\n') + 2)).gaps, GAPS);
  const ok = await callTool({ planAdd: async () => ({ ...SAVED, gaps: [] }) }, {}, 'add_plan', { plan: P });
  assert.ok(!ok.content[0].text.includes('leaves out'), '什麼都不缺就不提');
  const dry = await callTool({ planAdd: async () => ({ ok: true, saved: false, dryRun: true, warnings: [], gaps: GAPS.slice(1), plan: { title: '第 1 週', weekOf: '2026-12-07', sessions: [{ title: 'A', items: 1 }] } }) }, {}, 'add_plan', { plan: P, dry_run: true });
  assert.ok(dry.content[0].text.startsWith('Nothing was saved: this was only a check (dry_run), and the plan "第 1 週" (week of 2026-12-07) has no mistakes. Call add_plan again without dry_run to save it. It still leaves out (only a reminder; it can still be saved): 怎麼往上加: 沒寫什麼時候加、一次加多少.'));
  const g = (await callTool({ guide: async () => ({ text: 'BODY' }) }, {}, 'get_guide', {})).content[0].text;
  for (const s of ['add_plan also checks the plan the way the app does', 'at least one strength and one balance exercise', 'at most 15 repetitions and at most 3 sets per strength exercise', 'strength on 2 to 3 different days a week, every session on a day of the week', 'how heavy (weightKg) or, without a weight, how tiring it should feel (note)', 'sessions of about 60 minutes at most', 'in notes, when and by how much to progress'])
    assert.ok(g.includes(s), s);
  assert.ok(g.indexOf('add_plan also checks') > g.indexOf('## Saving the plan') && g.endsWith('\n\nBODY'));
});

test('成效分析和個人數字的兩個工具：一個只讀、一個寫；說明講了比較是探索性的、數字不要編', () => {
  const gi = tool('get_insights'), sp = tool('set_athlete_profile');
  assert.equal(gi.annotations.readOnlyHint, true); assert.equal(sp.annotations.readOnlyHint, false);
  for (const s of ['two axes', 'acute:chronic', 'aerobic efficiency', 'VDOT ladder', 'previous 48 hours', 'Tanda', 'exploratory', 'set_athlete_profile']) assert.ok(gi.description.includes(s), s);
  assert.deepEqual(Object.keys(sp.inputSchema.properties), ['hrMax', 'hrRest', 'lt1Hr', 'lthr', 'refHr', 'thresholdPaceSecPerKm', 'clear']);
  assert.ok(sp.description.includes('do not make them up'));
  const act = tool('add_activities').inputSchema.properties.activities.items.properties;
  assert.equal(act.laps.type, 'array'); assert.equal(act.weather.type, 'object'); assert.deepEqual(act.hrSource.enum, ['strap', 'wrist', 'arm', 'other']);
  assert.equal(tool('get_activities').inputSchema.properties.laps.type, 'boolean');
});

test('set_exercise_guide：參數交給 exerciseGuide；結果第一行說「怎麼做」現在有哪幾段；少了該給的東西不會去叫動作', async () => {
  const calls = [], a = { exerciseGuide: async (s, o) => { calls.push(o); return { ok: true, changed: true, exercise: { id: 'squat', name: '深蹲', ...(o.force ? { force: o.force } : {}), ...(o.cues ? { cues: o.cues } : {}) } }; } };
  let r = await callTool(a, {}, 'set_exercise_guide', { exercise: '深蹲', force: '往下坐', cues: ['膝蓋對準腳尖'] });
  assert.deepEqual(JSON.parse(JSON.stringify(calls[0])), { exercise: '深蹲', force: '往下坐', cues: ['膝蓋對準腳尖'], clear: [] });
  assert.ok(r.content[0].text.startsWith('Saved: "深蹲" now shows force, cues under "How to do it".\n\n{"ok":true'), r.content[0].text);
  r = await callTool(a, {}, 'set_exercise_guide', { exercise: 'squat', clear: 'breathing' });
  assert.deepEqual(calls[1].clear, ['breathing']);
  r = await callTool({ exerciseGuide: async () => ({ ok: true, changed: false, exercise: { id: 'squat', name: '深蹲' } }) }, {}, 'set_exercise_guide', { exercise: 'squat', breathing: 'x' });
  assert.ok(r.content[0].text.startsWith('Nothing changed: "深蹲" already was that way.'));
  for (const bad of [{}, { exercise: 'squat' }, { force: 'x' }, { exercise: '', force: 'x' }]) { const x = await callTool(a, {}, 'set_exercise_guide', bad); assert.equal(x.isError, true, JSON.stringify(bad)); }
  assert.equal(calls.length, 2);
});

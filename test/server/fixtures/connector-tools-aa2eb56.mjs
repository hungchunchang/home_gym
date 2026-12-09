// AI 應用程式看得到的工具：名稱、說明（給模型看的，用英文）、參數的格式，以及每個工具對到 cli/lib/actions.mjs 的哪個動作。
// 這裡不碰網路；actions 由外面傳進來（測試時是假的）。

const WHO = { type: 'string', description: 'Whose data to read: a name, email or id from list_people. Leave out for the signed-in person.' };
const YMD = '^\\d{4}-\\d{2}-\\d{2}$';
const dayItem = what => ({
  type: 'object',
  required: ['date'],
  properties: {
    date: { type: 'string', pattern: YMD, description: `${what}, as YYYY-MM-DD.` },
    session: { type: 'integer', minimum: 1, description: 'Which session of the plan, counting from 1. Leave out when the plan has a single session or the weekday of the date matches a session\'s day.' },
    session_title: { type: 'string', description: 'The session\'s title, as an alternative to its number.' },
  },
});
const SCHEDULE = { type: 'array', description: 'Days still to come (today or later) to put on the calendar.', items: dayItem('A day today or later') };
const DONE = { type: 'array', description: 'Days in the past (or today) on which the session was actually done. Each becomes a completed workout in the records, with the sets and reps written in the plan.', items: dayItem('A day already past, or today') };

/* workout-plan/v1：和網頁「匯入課表」收的格式一樣（檢查也是同一套） */
const PLAN = {
  type: 'object',
  description: 'The plan in workout-plan/v1 form. Text (titles, names, notes) goes in the user\'s language.',
  required: ['title', 'sessions'],
  properties: {
    title: { type: 'string', description: 'Name of the plan, for example "第 3 週：下肢肌力與平衡". A plan with the same title and weekOf replaces the earlier one.' },
    weekOf: { type: 'string', pattern: YMD, description: 'Monday of the week the plan belongs to, YYYY-MM-DD. Defaults to the current week.' },
    notes: { type: 'string', description: 'Reminders for the whole week (optional).' },
    exercises: {
      type: 'array',
      description: 'Definitions of the exercises this plan uses. An exercise that already exists (see get_guide or list_exercises) only needs its id here, or can be left out.',
      items: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]*$', description: 'Stable id in lowercase letters, digits and hyphens, for example "chair-sit-to-stand". Reuse the existing id for an exercise that is already in the library.' },
          name: { type: 'string', description: 'Name of the exercise in the user\'s language. Needed for a new exercise.' },
          bodyParts: { type: 'array', items: { type: 'string' }, description: 'Body parts trained, for example ["大腿前側", "臀部"].' },
          description: { type: 'string', description: 'How to do it, in two to four plain sentences.' },
          cues: { type: 'array', items: { type: 'string' }, description: 'Short form cues, one sentence each (optional).' },
          equipment: { type: 'string', description: 'Equipment needed (optional).' },
        },
      },
    },
    sessions: {
      type: 'array',
      minItems: 1,
      description: 'The workouts of this plan, in order.',
      items: {
        type: 'object',
        required: ['items'],
        properties: {
          title: { type: 'string', description: 'Name of this workout, for example "第一次：下肢肌力".' },
          day: { type: 'string', enum: ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], description: 'Suggested weekday (optional).' },
          items: {
            type: 'array',
            minItems: 1,
            description: 'Exercises of this workout, in order.',
            items: {
              type: 'object',
              required: ['exerciseId', 'sets'],
              properties: {
                exerciseId: { type: 'string', description: 'Id of an exercise defined in exercises or already in the library.' },
                sets: { type: 'integer', minimum: 1, maximum: 20, description: 'Number of sets.' },
                reps: { type: 'integer', minimum: 1, maximum: 500, description: 'Repetitions per set. Give either reps or durationSec.' },
                durationSec: { type: 'integer', minimum: 1, maximum: 3600, description: 'Seconds per set, for timed exercises such as a plank or a single-leg stand.' },
                perSide: { type: 'boolean', description: 'True when each side is done separately.' },
                weightKg: { type: 'number', minimum: 0, maximum: 500, description: 'Weight in kilograms; 0 or left out for bodyweight.' },
                restSec: { type: 'integer', minimum: 0, maximum: 900, description: 'Rest between sets in seconds; 60 when left out.' },
                note: { type: 'string', description: 'A reminder for this exercise (optional).' },
              },
            },
          },
        },
      },
    },
  },
};

const READ = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const WRITE = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };
const OAUTH = [{ type: 'oauth2', scopes: [] }];
const obj = (properties, required = []) => ({ type: 'object', properties, ...(required.length ? { required } : {}) });

/* 參數整理：日子的清單（session 可以是第幾次，也可以是名稱） */
function days(list, name) {
  if (list == null) return undefined;
  if (!Array.isArray(list)) throw bad(`${name} should be a list of { date, session }.`);
  return list.map((d, i) => {
    if (typeof d === 'string') return { date: d };
    if (!d || typeof d !== 'object' || !d.date) throw bad(`${name}[${i}] needs a date (YYYY-MM-DD).`);
    let session = d.session != null && d.session !== '' ? d.session : d.session_title;
    if (typeof session === 'string' && /^\d+$/.test(session.trim())) session = Number(session);
    return session == null || session === '' ? { date: String(d.date) } : { date: String(d.date), session };
  });
}
const bad = message => Object.assign(new Error(message), { code: 'usage' });
/* 課表：物件的話補上 schema（少了它檢查會多一句提醒）；字串就原樣交給後面解析 */
function planArg(plan) {
  if (plan && typeof plan === 'object' && !Array.isArray(plan)) return plan.schema ? plan : { schema: 'workout-plan/v1', ...plan };
  return plan;
}
const text = v => (v == null || v === '' ? undefined : String(v));
const int = v => (v == null || v === '' ? undefined : Number(v));

export const TOOLS = [
  {
    name: 'get_guide',
    title: 'Get the plan format and my exercise library',
    description: 'Returns what is needed to write a plan for this person: the workout-plan/v1 rules, the exercises already in their library (with ids to reuse), and their recent workout records. Call this before add_plan so that existing exercises keep their ids.',
    inputSchema: obj({ who: WHO, days: { type: 'integer', minimum: 1, maximum: 365, description: 'How many days of recent records to include. 14 when left out.' } }),
    annotations: READ,
    run: (a, s, x) => a.guide(s, { who: text(x.who), days: int(x.days) }),
  },
  {
    name: 'list_people',
    title: 'List my classrooms and people',
    description: 'Lists the classrooms the signed-in person coaches or belongs to, and the people whose progress they can see.',
    inputSchema: obj({}),
    annotations: READ,
    run: (a, s) => a.people(s),
  },
  {
    name: 'list_exercises',
    title: 'List exercises',
    description: 'Lists the exercise library: id, name, body parts and how each exercise is done.',
    inputSchema: obj({ who: WHO }),
    annotations: READ,
    run: (a, s, x) => a.exercises(s, { who: text(x.who) }),
  },
  {
    name: 'list_plans',
    title: 'List plans',
    description: 'Lists the workout plans, with their sessions and the days they are scheduled on.',
    inputSchema: obj({ who: WHO }),
    annotations: READ,
    run: (a, s, x) => a.plansList(s, { who: text(x.who) }),
  },
  {
    name: 'get_plan',
    title: 'Get one plan',
    description: 'Returns one plan in full. Set as_v1 to get it in workout-plan/v1 form, which can be edited and sent back with add_plan.',
    inputSchema: obj({ plan: { type: 'string', description: 'The plan\'s id or title (part of the title is enough when it is unique).' }, who: WHO, as_v1: { type: 'boolean', description: 'Return the importable workout-plan/v1 form.' } }, ['plan']),
    annotations: READ,
    run: (a, s, x) => a.planShow(s, { plan: text(x.plan), who: text(x.who), v1: x.as_v1 === true || x.as_v1 === 'true' }),
  },
  {
    name: 'get_logs',
    title: 'Get workout records',
    description: 'Returns completed workout records: date, session, and the sets, reps and weights actually done. The last 30 days when no range is given.',
    inputSchema: obj({
      who: WHO,
      since: { type: 'string', pattern: YMD, description: 'First day, YYYY-MM-DD.' },
      until: { type: 'string', pattern: YMD, description: 'Last day, YYYY-MM-DD.' },
      days: { type: 'integer', minimum: 1, maximum: 3650, description: 'Number of most recent days.' },
      all: { type: 'boolean', description: 'Return every record.' },
    }),
    annotations: READ,
    run: (a, s, x) => a.logs(s, { who: text(x.who), since: text(x.since), until: text(x.until), days: int(x.days), all: x.all === true || x.all === 'true' }),
  },
  {
    name: 'get_summary',
    title: 'Get a training summary',
    description: 'Summarises recent weeks: which days were trained each week, and for each exercise how often it was done and the last sets.',
    inputSchema: obj({ who: WHO, weeks: { type: 'integer', minimum: 1, maximum: 104, description: 'Number of weeks. 4 when left out.' } }),
    annotations: READ,
    run: (a, s, x) => a.summary(s, { who: text(x.who), weeks: int(x.weeks) }),
  },
  {
    name: 'add_plan',
    title: 'Add a workout plan',
    description: 'Saves a workout plan to the signed-in person\'s account; it appears in the app the next time it syncs. Use this to turn free-form workout notes into a structured plan. Put days still to come in schedule and days already done in done. When the plan has mistakes nothing is saved and the answer lists what to fix; correct those and call again. Set dry_run to check without saving.',
    inputSchema: obj({ plan: PLAN, schedule: SCHEDULE, done: DONE, dry_run: { type: 'boolean', description: 'Check the plan and report problems without saving anything.' } }, ['plan']),
    annotations: WRITE,
    run: (a, s, x) => {
      if (x.plan == null || x.plan === '') throw bad('plan is required.');
      return a.planAdd(s, { plan: planArg(x.plan), dates: days(x.schedule, 'schedule'), done: days(x.done, 'done'), dryRun: x.dry_run === true || x.dry_run === 'true' });
    },
  },
  {
    name: 'assign_plan',
    title: 'Assign a plan to students',
    description: 'For a coach: sends a plan to students who have joined one of the coach\'s classrooms. Each student receives it the next time they open the app. Give either plan (a full workout-plan/v1 object) or plan_name (the id or title of a plan already in the coach\'s account).',
    inputSchema: obj({
      plan: PLAN,
      plan_name: { type: 'string', description: 'Id or title of a plan already in my account, instead of plan.' },
      room: { type: 'string', description: 'Name or id of the classroom (see list_people).' },
      to: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Names of the students, or ["all"] for everyone in the classroom.' },
      schedule: SCHEDULE,
    }, ['room', 'to']),
    annotations: WRITE,
    run: (a, s, x) => {
      const plan = x.plan != null && x.plan !== '' ? planArg(x.plan) : text(x.plan_name);
      if (plan == null) throw bad('Give plan (a workout-plan/v1 object) or plan_name (the id or title of one of my plans).');
      const list = (Array.isArray(x.to) ? x.to : String(x.to == null ? '' : x.to).split(/[,，]/)).map(t => String(t).trim()).filter(Boolean);
      if (!list.length) throw bad('to is required: the students\' names, or ["all"].');
      const to = list.some(t => t.toLowerCase() === 'all' || t === '全班') ? 'all' : list;
      return a.planAssign(s, { plan, room: text(x.room), to, dates: days(x.schedule, 'schedule') });
    },
  },
  {
    name: 'add_past_workouts',
    title: 'Record workouts already done',
    description: 'Records that sessions of a plan already in the account were done on past days. Each day becomes a completed workout with the sets and reps written in the plan. For a plan that is not saved yet, use add_plan with done instead.',
    inputSchema: obj({ plan: { type: 'string', description: 'The plan\'s id or title.' }, done: { ...DONE, minItems: 1 } }, ['plan', 'done']),
    annotations: WRITE,
    run: (a, s, x) => {
      const list = days(x.done, 'done');
      if (!text(x.plan) || !list || !list.length) throw bad('plan and done are both required.');
      return a.logAdd(s, { plan: text(x.plan), dates: list });
    },
  },
];

/** tools/list 回給對方的樣子（不含 run） */
export const toolList = () => TOOLS.map(({ run, ...t }) => ({ ...t, securitySchemes: OAUTH }));

/** 執行一個工具。回傳 MCP 的 tools/call 結果；找不到工具回 null。登入失效的錯誤原樣丟出去（外面會回 401） */
export async function callTool(actions, session, name, args) {
  const tool = TOOLS.find(t => t.name === name);
  if (!tool) return null;
  try {
    const result = await tool.run(actions, session, args && typeof args === 'object' ? args : {});
    if (tool.name === 'get_guide' && result && typeof result.text === 'string') {
      return { content: [{ type: 'text', text: 'Use the format below for the plan argument of add_plan. Do not answer with a JSON code block: call add_plan with the plan instead.\n\n' + result.text }] };
    }
    return { content: [{ type: 'text', text: JSON.stringify(result === undefined ? { ok: true } : result) }] };
  } catch (e) {
    if (e && (e.code === 'not-signed-in' || e.code === 'token-expired' || e.code === 'unauthenticated')) throw e;
    const details = e && Array.isArray(e.details) ? e.details.map(d => '- ' + String(d)) : [];
    const head = e && e.code ? String(e.message || e.code) : 'Internal error: ' + String(e && e.message || e).slice(0, 300);
    return { isError: true, content: [{ type: 'text', text: [head, ...details].join('\n') }] };
  }
}

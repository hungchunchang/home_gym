// AI 應用程式看得到的工具：名稱、說明（給模型看的，用英文）、參數的格式，以及每個工具對到 cli/lib/actions.mjs 的哪個動作。
// 這裡不碰網路、不碰資料庫；actions 由外面傳進來（測試時是假的）。connect.mjs 的 /mcp 會用到。
import { ACTIVITY_TYPES, ACTIVITY_TABLE, fieldDocs, LAP_MAX, LAP_INTENSITIES, HR_SOURCES } from '../../cli/lib/activity-format.mjs';
import { PROFILE_FIELDS } from '../../cli/lib/insights.mjs';
import { tr, trDeep, settingLang, LANG_NAMES } from '../../cli/lib/i18n.mjs';

const WHO = { type: 'string', description: 'Whose data to read: a name, email or id from list_people (a family member, or someone seen through a classroom). Leave out for the signed-in person.' };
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
      description: 'Definitions of the exercises this plan uses, each with its name. Nothing has to be looked up first: an exercise the person already has is recognised by its name, or by one of the other names they have recorded for it, and is reused instead of being added a second time.',
      items: {
        type: 'object',
        required: ['id'],
        properties: {
          id: { type: 'string', pattern: '^[a-z0-9][a-z0-9_-]*$', description: 'An id in lowercase letters, digits and hyphens, for example "chair-sit-to-stand". It ties the items below to this definition. Any id will do for an exercise you have not looked up: when the name matches one in the library, that exercise and its own id are used.' },
          name: { type: 'string', description: 'Name of the exercise in the user\'s language. Give it for every exercise: the name is how an exercise already in the library is recognised.' },
          bodyParts: { type: 'array', items: { type: 'string' }, description: 'Body parts trained, for example ["大腿前側", "臀部"].' },
          description: { type: 'string', description: 'How to do it, in two to four plain sentences that hold for anyone doing the exercise. Never the sets, weights, dates or results of a particular workout ("5x5 at 55 kg", "easy max 190 kg"): the description travels with the exercise, also to a coach\'s students, so such text is left out and reported. Results go in records (add_workout_records) or notes (add_exercise_note).' },
          cues: { type: 'array', items: { type: 'string' }, description: 'Short form cues, one sentence each (optional). General cues only, no results of a particular workout.' },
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
                exerciseId: { type: 'string', description: 'Id of an exercise defined in exercises above, or of one already in the library. The name of the exercise is accepted as well.' },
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

/* 直接存成紀錄的一次訓練（add_workout_records） */
const RECORD = {
  type: 'object',
  required: ['date', 'items'],
  properties: {
    date: { type: 'string', pattern: YMD, description: 'The day it was done, YYYY-MM-DD; today or earlier.' },
    title: { type: 'string', maxLength: 100, description: 'A short name for the workout, for example "下肢". Leave the date out of it (optional).' },
    note: { type: 'string', maxLength: 2000, description: 'A note on the whole workout (optional).' },
    items: {
      type: 'array',
      minItems: 1,
      description: 'The exercises done, in order.',
      items: {
        type: 'object',
        required: ['exercise', 'sets'],
        properties: {
          exercise: { type: 'string', description: 'Name of the exercise in the person\'s language, or its id in their library.' },
          key: { type: 'string', pattern: '^ex_[0-9a-f]{10}$', description: 'The row of the shared exercise table, when an earlier answer listed candidates and one of them is right (optional).' },
          new: { type: 'boolean', description: 'True only when the person confirms this is a different exercise from the candidates listed (optional).' },
          bodyParts: { type: 'array', items: { type: 'string' }, description: 'Body parts trained, for an exercise that is not in the library yet (optional).' },
          note: { type: 'string', maxLength: 2000, description: 'A note on this exercise (optional). When the repetitions are for each side, say so here.' },
          sets: {
            type: 'array',
            minItems: 1,
            description: 'The sets in order, each with its own numbers.',
            items: {
              type: 'object',
              properties: {
                reps: { type: 'integer', minimum: 1, maximum: 500, description: 'Repetitions. Give either reps or durationSec.' },
                durationSec: { type: 'integer', minimum: 1, maximum: 3600, description: 'Seconds, for a timed set.' },
                weightKg: { type: 'number', minimum: 0, maximum: 500, description: 'Weight in kilograms; 0 or left out for bodyweight. Convert pounds.' },
                count: { type: 'integer', minimum: 1, maximum: 50, description: 'How many sets in a row were exactly like this one; 1 when left out.' },
              },
            },
          },
        },
      },
    },
  },
};

/* 課表以外的運動（activity/v1）：每一種運動收哪些數字，照 cli/lib/activity-format.mjs 的那張表列出來 */
const ACTIVITY_KINDS = ACTIVITY_TYPES.map(t => `${t} (${ACTIVITY_TABLE.types[t].label})`).join(', ');
const ACTIVITY = {
  type: 'object',
  required: ['type', 'durationSec'],
  properties: {
    type: { type: 'string', enum: ACTIVITY_TYPES, description: `The kind of activity: ${ACTIVITY_KINDS}.` },
    date: { type: 'string', pattern: YMD, description: 'The local day it started, YYYY-MM-DD. Today when left out.' },
    startedAt: { type: 'string', description: 'Local start time as YYYY-MM-DDTHH:MM:SS, without a time zone (optional).' },
    durationSec: { type: 'number', description: 'Total time in seconds (30 minutes = 1800).' },
    title: { type: 'string', description: 'A short name, for example "河濱慢跑". The kind of activity is used when left out.' },
    ...Object.fromEntries(fieldDocs().map(f => [f.name, { type: 'number', description: f.types ? `${f.en} Only for ${f.types.join(', ')}.` : f.en }])),
    note: { type: 'string', maxLength: 2000, description: 'A note in the person\'s own words (optional).' },
    source: { type: 'string', description: 'Where the figures came from, as one short lowercase word: manual when the person told you, or the app a screenshot or export came from (strava, garmin, apple…). manual when left out.' },
    sourceId: { type: 'string', description: 'The activity\'s id in that app, when it is known. The same id sent again replaces the earlier record.' },
    sport: { type: 'string', description: 'The app\'s own finer label, for example trail_running or lap_swimming (optional).' },
    laps: { type: 'array', description: `Laps or splits, when known (at most ${LAP_MAX}): one object each with durationSec and, when known, distanceM, avgHr, maxHr, avgCadence, elevGainM, elevLossM, avgPowerW, intensity (${LAP_INTENSITIES.join(', ')}). They make the analysis in get_insights more exact.`, items: { type: 'object' } },
    weather: { type: 'object', description: 'The weather at the time, when known: tempC (air temperature, °C, needed), dewC (dew point, °C), humidity (%), windMs (m/s), station and source (where it came from).' },
    hrSource: { type: 'string', enum: HR_SOURCES, description: 'Where the heart rate was measured: strap (chest strap), wrist or arm (optical), other.' },
  },
};
const GARMIN = { type: 'array', description: 'Activities exactly as Garmin Connect returns them (activityId, activityName, startTimeLocal, activityType, distance, duration, averageHR…), passed through untouched. They are converted on the server. An activity may also carry lapDTOs (the splits Garmin Connect returns for it, untouched), weather and hrSource, as in activities. A strength activity may also carry exerciseSets: the exerciseSets list Garmin Connect returns for that activity, untouched. Its sets are then also recorded as a workout record without a plan, linked to the activity: one exercise per run of sets, weights in kilograms, and each run the watch did not recognise as 「未辨識的動作 1」, 「未辨識的動作 2」… for the person to rename in the app. Sending it again replaces that record and keeps the names and notes the person changed.', items: { type: 'object' } };
const PROFILE_EN = { hrMax: 'Maximum heart rate', hrRest: 'Resting heart rate', lt1Hr: 'LT1 (aerobic threshold) heart rate', lthr: 'Threshold (LT2) heart rate', refHr: 'Reference heart rate for aerobic efficiency', thresholdPaceSecPerKm: 'Threshold pace in seconds per km' };
const MAX_ADD = 100;   // 一次工具呼叫最多收幾筆活動
const NEED_KEYS = ['who', 'goal', 'freq', 'mins', 'gear', 'avoid', 'change'];   // save_plan_needs 收的七項（cli/lib/actions.mjs 的 NEED_KEYS；身體狀況不收）

/* 排課表之前要先知道的八件事：跟網頁「給 AI 的提示詞」那張表的八格一樣（代號和字都一樣）。
   本人說過的（身體狀況以外的七項）存在本人的帳號裡（save_plan_needs 存、get_guide 帶出來，見 cli/lib/actions.mjs 的 needs）；
   身體狀況不存文字，只帶出網頁上運動前自我檢查的最後結果（通過／不通過和日期） */
export const INTAKE = [
  ['who', '運動的人（例如：78 歲，女性）'],
  ['health', '身體狀況、要注意的地方'],
  ['goal', '目標'],
  ['freq', '一週練幾次、哪幾天'],
  ['mins', '每次多久'],
  ['gear', '手邊的器材'],
  ['avoid', '要避開的動作'],
  ['change', '這次想調整的地方'],
];
/* 同樣八項的英文、日文（D23：本人在網頁選了英文或日文的話，get_guide 用這一份；要跟網頁「給 AI 的提示詞」那張表的翻譯一樣，cli/test/messages.test.mjs 比對） */
export const INTAKE_T = {
  en: { who: 'Who will train (for example: 78 years old, female)', health: 'Health, and what to watch for', goal: 'Goal', freq: 'How many times a week, and on which days', mins: 'How long each time', gear: 'Equipment at hand', avoid: 'Movements to avoid', change: 'What to change this time' },
  ja: { who: '運動する人（例：78歳、女性）', health: '体の状態、気をつけること', goal: '目標', freq: '週に何回、何曜日に行うか', mins: '1回の時間', gear: '手元の器具', avoid: '避けたい動き', change: '今回変えたいところ' },
};
const SELF_CHECK_T = {
  zh: (at, ok) => `運動前自我檢查 ${at} ${ok ? '通過' : '不通過'}`,
  en: (at, ok) => `pre-exercise self-check on ${at}: ${ok ? 'passed' : 'not passed'}`,
  ja: (at, ok) => `運動前セルフチェック ${at} ${ok ? '通過' : '不通過'}`,
};
/** get_guide：這個人在網頁選的語言（沒選就不寫） */
export const langNote = lang => (LANG_NAMES[lang] ? `\n\n## The person's language\n\nThey chose ${LANG_NAMES[lang]} for the app. Answer them in ${LANG_NAMES[lang]} unless they write to you in another language, and write the plan's titles, exercise names and notes in the language you answer in. Messages from these tools come back in ${LANG_NAMES[lang]} too.` : '');

/* 開始之前先看這個人適不適合直接開始運動（運動前篩檢）。判斷的方式照 ACSM 2015 的運動前篩檢：
   平常沒有在規律運動、又有心血管／代謝／腎臟的病，或有下面那些症狀 → 先請醫師或物理治療師看過。
   這裡是用自己的話問，不是 PAR-Q+ 問卷（那份問卷只能整份原樣使用，不能節錄改寫）；要用問卷的話請本人去看官方的版本 */
const SCREEN = [
  'Before you design or change a plan, also check, in your own words, whether this person should see a professional before starting. Find out whether they have a heart condition or high blood pressure; get chest pain at rest or during activity; get dizzy, faint or lose their balance; have a bone, joint or soft-tissue problem that activity could make worse; take medicine for a long-term condition; had an operation, a fall or a hospital stay recently; or were told by a doctor to exercise only under supervision. Ask only about what they have not told you (their answer to item 2 may already cover it), in the same message as the other missing items. Do not diagnose.',
  'When the person does not exercise regularly and has a known heart, metabolic (such as diabetes) or kidney disease, or reports any of those symptoms, say plainly that a doctor or physiotherapist should clear exercise first. You may still draft a cautious plan, clearly marked as waiting for that review; do not present it as safe. With none of these, go ahead.',
  'This follows the ACSM 2015 preparticipation screening. The PAR-Q+ questionnaire covers the same ground: do not reproduce or reword it, and point the person to the official form at eparmedx.com if they want to fill it in.',
];
const OLD_DAYS = 90, CHECK_DAYS = 365;   // 存了多久要再確認一次：七項三個月，自我檢查一年
const daysSince = (at, today) => { const a = Date.parse(at + 'T00:00:00Z'), b = Date.parse(today + 'T00:00:00Z'); return Number.isFinite(a) && Number.isFinite(b) ? Math.round((b - a) / 86400000) : 0; };
/** get_guide 最前面的那一段。
    known：{ who: '…' } 或 { who: { t: '…', at: 'YYYY-MM-DD' } } 這樣的已知內容（沒有就整張都要問）；
    selfCheck：自我檢查的結果 { kind: 'ok'|'see', at }，沒做過是 null，不知道（讀的是別人、或動作沒給）是 undefined；
    other：讀的是別人（那個人存的東西只有他自己讀得到）；today：今天（算存了多久） */
export function intakeText(known, { selfCheck, other = false, today, lang } = {}) {
  const T = INTAKE_T[lang], lab = (key, label) => (T ? T[key] : label), colon = lang === 'en' ? ': ' : '：', paren = t => (lang === 'en' ? ` (${t})` : `（${t}）`);
  const k = known && typeof known === 'object' ? known : {}, item = key => (typeof k[key] === 'string' ? { t: k[key] } : k[key] && typeof k[key] === 'object' && typeof k[key].t === 'string' ? k[key] : { t: '' });
  const said = key => item(key).t.trim(), have = INTAKE.filter(([key]) => key !== 'health' && said(key)), sc = selfCheck && (selfCheck.kind === 'ok' || selfCheck.kind === 'see') ? selfCheck : selfCheck === undefined ? undefined : null;
  const old = key => { const at = item(key).at; return at && today ? daysSince(at, today) : 0; };
  const lines = ['## Before you design or change a plan', '', 'Make sure you know these eight things about the person who will train:', '',
    ...INTAKE.map(([key, label], i) => `${i + 1}. ${lab(key, label)}`), '',
    'Ask the person for whichever of them you do not know yet, all in one message and in their language. Do not ask again for what they have already told you, and do not make any of it up. When the person only wants their own notes or records turned into a plan as they wrote them, save it without these questions and without the check below.' +
      (other ? '' : ' When they answer, keep what they said with save_plan_needs (everything but their health), so they are not asked again next time.'),
    '', '## Is it safe to start', '', ...SCREEN.flatMap((p, i) => (i ? ['', p] : [p]))];
  if (other) lines.push('', '## Planning for someone else', '', 'What another person has told before, and their self-check, are kept in their own account and only they can read them. Ask for what you need, and do not save it with save_plan_needs: that keeps the signed-in person\'s own answers.');
  if (have.length || sc) {
    const semi = lang === 'en' ? '; ' : '；';
    const when = key => { const at = item(key).at, d = old(key); if (!at) return ''; if (key === 'change' && d > 0) return paren(`${at}${semi}about one plan, ask what to change this time`); return d > OLD_DAYS ? paren(`${at}${semi}over three months ago, check it is still right`) : paren(at); };
    lines.push('', '## What this person has already said', '', ...INTAKE.filter(([key]) => (key === 'health' ? !!sc : !!said(key))).map(([key, label]) => key === 'health'
      ? `- ${lab(key, label)}${colon}${(SELF_CHECK_T[lang] || SELF_CHECK_T.zh)(sc.at, sc.kind === 'ok')}` : `- ${lab(key, label)}${colon}${said(key).replace(/\s+/g, ' ')}${when(key)}`),
    '', 'Use these as they are and ask only for the rest; check with the person when something may have changed.');
  }
  if (sc !== undefined) {
    const stale = sc && today && daysSince(sc.at, today) > CHECK_DAYS ? ' It was over a year ago: suggest doing it again.' : '';
    lines.push('', '## Their own pre-exercise self-check', '', !sc
      ? (T ? 'Not done yet. Suggest they do it in the app (on the help page, under the risk notice; about two minutes); until then, use the check above.' : 'Not done yet. Suggest they do it in the app (說明, under the risk notice: 做自我檢查, about two minutes); until then, use the check above.')
      : sc.kind === 'ok'
        ? `Done in the app on ${sc.at} and passed: none of its answers called for a doctor's clearance, so you need not go through the check above again unless they mention something new.${stale} Still ask what to watch for (item 2).`
        : `Done in the app on ${sc.at} and not passed: at least one answer means a doctor or physiotherapist should clear exercise first. Before anything else, remind the person of that plainly. If you still draft a plan, keep it cautious (light effort, low impact, short sessions, something to hold on to within reach) and mark it as waiting for that review.${stale}`,
    '', 'The account keeps only this result and its date, not the answers; do not record illnesses or medicines anywhere.');
  }
  return lines.join('\n');
}

/* 一份課表還缺什麼（M15）：add_plan 照網頁編輯課表最上面「還缺 N 項」同一份檢查（cli/lib/plan-format.mjs 的 planGaps），只提醒、照樣存。
   get_guide 先說會檢查哪些，AI 排的時候就寫清楚 */
const GAP_NOTE = 'add_plan also checks the plan the way the app does and lists what it still leaves out; the person sees the same list when editing the plan in the app. It looks for: at least one strength and one balance exercise; at most 15 repetitions and at most 3 sets per strength exercise; strength on 2 to 3 different days a week, every session on a day of the week; for every strength exercise, how heavy (weightKg) or, without a weight, how tiring it should feel (note); sessions of about 60 minutes at most; and, in notes, when and by how much to progress. Cover these from the start.';
const gapsSaid = (list, saved) => {
  const g = Array.isArray(list) ? list.filter(x => x && x.label && x.text) : [];
  return g.length ? `It still leaves out (only a reminder; ${saved ? 'it was saved anyway' : 'it can still be saved'}): ${g.map(x => `${x.label}: ${x.text}`).join('; ')}. The app shows the person the same list. Go over these with the person, then call add_plan again with the same title and week to replace it.` : '';
};
/* 存課表的結果，最前面用一句白話說清楚「存了」還是「沒存」：有的 AI 應用程式拿到一包 JSON 之後，會跟本人說它沒辦法存 */
const pairs = list => (Array.isArray(list) ? list : []).map(d => (Array.isArray(d) ? d.filter(x => x != null).join(' ') : String(d))).join(', ');
function planSaid(r, x) {
  const o = r && typeof r === 'object' ? r : {}, p = o.plan && typeof o.plan === 'object' ? o.plan : {};
  const what = p.title ? `the plan "${p.title}"${p.weekOf ? ` (week of ${p.weekOf})` : ''}` : 'the plan';
  if (x.dry_run === true || x.dry_run === 'true' || o.dryRun === true) return [`Nothing was saved: this was only a check (dry_run), and ${what} has no mistakes. Call add_plan again without dry_run to save it.`, gapsSaid(o.gaps, false)].filter(Boolean).join(' ');
  const out = [`Saved: ${what} is now in the person's account${o.replaced ? ', in place of the earlier plan with the same title and week' : ''}.`];
  if (Array.isArray(p.sessions) && p.sessions.length) out.push(`Sessions (${p.sessions.length}): ${p.sessions.map(se => (se && typeof se === 'object' ? se.title : se)).join('; ')}.`);
  out.push(Array.isArray(o.scheduled) && o.scheduled.length ? `On the calendar: ${pairs(o.scheduled)}.` : 'No day was put on the calendar.');
  if (Array.isArray(o.recorded) && o.recorded.length) out.push(`Recorded as done: ${pairs(o.recorded)}.`);
  if (Array.isArray(o.skipped) && o.skipped.length) out.push(`Not put on the calendar: ${pairs(o.skipped)}.`);
  if (Array.isArray(o.skippedDone) && o.skippedDone.length) out.push(`Not recorded as done: ${pairs(o.skippedDone)}.`);
  if (Array.isArray(o.similar) && o.similar.length) out.push(`Possibly the same exercise as one the person already has: ${o.similar.map(s => `${s.given} and ${s.name}`).join(', ')}. Ask the person; when they say it is the same, call set_exercise_names with same_as.`);
  const gaps = gapsSaid(o.gaps, true);
  if (gaps) out.push(gaps);
  return out.join(' ');
}
function recordsSaid(r, x) {
  const o = r && typeof r === 'object' ? r : {}, n = (o.recorded || []).length, many = k => `${k} workout${k === 1 ? '' : 's'}`;
  const skip = o.skipped && o.skipped.length ? ` Left out: ${pairs(o.skipped)}.` : '';
  if (o.dryRun === true) return `Nothing was saved: this was only a check (dry_run); ${many(n)} can be recorded. Call add_workout_records again without dry_run to save.${skip}`;
  if (!n) return `Nothing was saved.${skip}`;
  return `Saved: ${many(n)} in the person's records (${pairs(o.recorded)}). No plan was made.${skip}`;
}
function changesSaid(r, x) {
  const o = r && typeof r === 'object' ? r : {}, n = (o.changed || []).length, many = k => `${k} record${k === 1 ? '' : 's'}`;
  const same = o.unchanged && o.unchanged.length ? ` Already that way: ${o.unchanged.map(v => v.join(' ')).join(', ')}.` : '';
  if (o.dryRun === true) return `Nothing was saved: this was only a check (dry_run); ${many(n)} would change. Call change_workout_records again without dry_run to save.${same}`;
  return n ? `Saved: changed ${many(n)} (${o.changed.map(v => v.join(' ')).join(', ')}).${same}` : `Nothing was changed.${same}`;
}
function namesSaid(r) {
  const e = r && r.exercise ? r.exercise : null;
  if (!e) return '';
  if (!r.changed) return `Nothing changed: "${e.name}" already was that way.`;
  const parts = [e.aliases && e.aliases.length ? `also goes by ${e.aliases.join(', ')}` : '', e.sameAs ? `counts as the same exercise as "${e.sameAs.name}"` : ''].filter(Boolean);
  return `Saved: "${e.name}" ${parts.length ? parts.join(', and ') : 'has no other names and counts on its own'}.`;
}

function needsSaid(r, x, lang) {
  const o = r && typeof r === 'object' ? r : {}, kept = Object.keys(o.needs || {}), gone = Array.isArray(o.removed) ? o.removed : [];
  const name = key => (INTAKE_T[lang] && INTAKE_T[lang][key] ? INTAKE_T[lang][key] : (INTAKE.find(([k]) => k === key) || [key, key])[1]).replace(/（.*$|\s*\(.*$/, '');
  const sep = lang === 'en' ? ', ' : '、';
  if (!kept.length) return `Saved: nothing is kept in the person's account any more${gone.length ? ` (removed: ${gone.map(name).join(sep)})` : ''}.`;
  return `Saved in the person's own account (only they can read it): ${kept.map(name).join(sep)}.${gone.length ? ` Removed: ${gone.map(name).join(sep)}.` : ''}`;
}

/* 動作同義詞表（M7）：課表裡的動作可以寫 key（表裡的一列），或 new（確定是另一個新的動作） */
Object.assign(PLAN.properties.exercises.items.properties, {
  key: { type: 'string', pattern: '^ex_[0-9a-f]{10}$', description: 'Optional: the row of the shared exercise table this exercise belongs to (find_exercises gives it, and add_plan lists candidates with their keys when a name is ambiguous). With a key, the exercise is matched to the library\'s exercise of the same row whatever name either uses, and the name given here is kept as another name for it.' },
  new: { type: 'boolean', description: 'Optional: true only when the person confirms this is a different exercise from the candidates add_plan listed; it is then added as an exercise of its own.' },
});

/* 耐力課（M8）：一次訓練可以是跑步、騎車……，用步驟描述（對齊 Garmin 課表的結構），不列動作 */
const STEP = {
  type: 'object',
  properties: {
    type: { type: 'string', enum: ['warmup', 'interval', 'recovery', 'rest', 'cooldown', 'other'], description: 'Kind of step.' },
    durationSec: { type: 'integer', minimum: 1, maximum: 36000, description: 'How long the step lasts, in seconds. Give durationSec or distanceM; with neither the step ends when the lap button is pressed.' },
    distanceM: { type: 'number', minimum: 1, maximum: 300000, description: 'How far the step goes, in metres.' },
    target: {
      type: 'object', required: ['type'],
      description: 'What to aim for during the step (optional): a range from min to max, or one value.',
      properties: {
        type: { type: 'string', enum: ['pace', 'heartRate', 'power', 'speed', 'cadence'], description: 'pace in seconds per kilometre, heart rate in beats per minute, power in watts, speed in km/h, cadence in steps or revolutions per minute.' },
        min: { type: 'number', description: 'Low end of the range (for pace, the faster end, in seconds per kilometre).' }, max: { type: 'number', description: 'High end of the range.' }, value: { type: 'number', description: 'One value instead of a range.' },
      },
    },
    inclinePct: { type: 'number', minimum: -30, maximum: 40, description: 'Treadmill incline in percent (optional).' },
    note: { type: 'string', description: 'A short reminder for this step (optional).' },
  },
};
Object.assign(PLAN.properties.sessions.items, { required: [] });
Object.assign(PLAN.properties.sessions.items.properties, {
  sport: { type: 'string', enum: ['running', 'cycling', 'walking', 'hiking', 'swimming', 'rowing', 'cardio', 'other'], description: 'For an endurance session (a run, a ride, a swim…): the sport. Such a session has steps instead of items. Write it in the person\'s language like the rest of the plan; it is checked off by itself when an activity of that sport is recorded on its day.' },
  steps: { type: 'array', minItems: 1, maxItems: 60, description: 'For an endurance session: its steps in order, for example warm up 15 min, then repeat 5 times [5 min at 12.9 km/h with 2% incline, 2 min recovery], then cool down 10 min. A repeat is { "repeat": 2–50, "steps": [...] } and holds steps only.',
    items: { ...STEP, properties: { ...STEP.properties, repeat: { type: 'integer', minimum: 2, maximum: 50, description: 'For a repeat: how many times its steps are done.' }, steps: { type: 'array', minItems: 1, items: STEP, description: 'For a repeat: the steps repeated, in order.' } } } },
});
PLAN.properties.sessions.items.properties.items.description = 'Exercises of this workout, in order. Required unless the session is an endurance session with sport and steps.';

/* AI 排的課表：存好、改好、指派之後，要 AI 跟本人說的話（跟網頁「說明」裡的風險提醒同一個意思） */
const AI_PLAN_NOTE = 'Whenever a plan was written or changed by an AI, tell the person in their language that it is AI-generated and may be wrong or unsuitable for the age, medical history and condition of whoever will follow it, that a doctor, physical therapist or qualified coach should look at it before anyone starts, and that training should stop and medical care be sought on chest pain, dizziness, breathlessness or sharp joint pain.';

export const TOOLS = [
  {
    name: 'get_guide',
    title: 'Get the plan format and my exercise library',
    description: 'Optional background for designing or changing a plan; add_plan works without it. One call returns what to ask the person before designing, what they have already told you (kept in their own account, with the date of each answer) and the result of their own pre-exercise self-check, the workout-plan/v1 rules, the exercises already in their library with the other names they go by, and their recent workout records. It is not needed just to save a plan the person has already written out.',
    inputSchema: obj({ who: WHO, days: { type: 'integer', minimum: 1, maximum: 365, description: 'How many days of recent records to include. 14 when left out.' } }),
    annotations: READ,
    run: (a, s, x) => a.guide(s, { who: text(x.who), days: int(x.days) }),
  },
  {
    name: 'list_people',
    title: 'List my family, classrooms and people',
    description: 'Lists the signed-in person\'s family members (two people who accepted each other; they see each other\'s progress, but cannot assign plans to each other), the classrooms they coach or belong to, pending invitations, and the people whose progress they can see. myStudents lists, for each classroom the person coaches, the students who have joined it: the only people they can assign plans to (assign_plan) and record finished workouts for (add_past_workouts with room and to).',
    inputSchema: obj({}),
    annotations: READ,
    run: (a, s) => a.people(s),
  },
  {
    name: 'list_exercises',
    title: 'List exercises',
    description: 'Lists the exercise library: id, name, body parts and how each exercise is done, with the row of the shared exercise table each one belongs to (key), the other names recorded for an exercise (aliases) and the entries counted as the same exercise (same): those the person marked, and those in the same row of the table, which are counted together by themselves. It is not needed before add_plan, which matches exercises by name.',
    inputSchema: obj({ who: WHO }),
    annotations: READ,
    run: (a, s, x) => a.exercises(s, { who: text(x.who) }),
  },
  {
    name: 'find_exercises',
    title: 'Look up exercise names',
    description: 'Looks exercise names up before writing a plan. For each name it gives the exercise in the person\'s library it matches (by name or another recorded name), the row of the shared exercise table it belongs to, and, when nothing in the library matches, the likely candidates. Each row of the table is one exercise under the names it goes by in Chinese, English and Japanese, and its key (ex_ and ten hex digits) never changes. Write a key in the exercise\'s definition in add_plan to file the exercise under that row: it is then matched to the library\'s exercise of the same row, whatever name either uses. It is not needed before add_plan, which recognises known names and lists candidates itself when a name is ambiguous.',
    inputSchema: obj({ names: { type: 'array', items: { type: 'string', maxLength: 60 }, minItems: 1, maxItems: 50, description: 'Exercise names to look up, in any language.' } }, ['names']),
    annotations: READ,
    run: (a, s, x) => {
      const list = Array.isArray(x.names) ? x.names : typeof x.names === 'string' ? [x.names] : null;
      if (!list || !list.length || list.some(t => typeof t !== 'string')) throw bad('names should be a list of exercise names.');
      return a.exerciseFind(s, { names: list });
    },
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
    name: 'get_day',
    title: 'Get one day: what was planned and what was done',
    description: 'Returns one day, today when no date is given: which day today is, the session scheduled for that day, that day\'s workout records with the sets actually done and the notes already written, and the text notes written on exercises that day. Call this first when the person wants to talk about today\'s workout or reflect on it.',
    inputSchema: obj({ date: { type: 'string', pattern: YMD, description: 'The day, YYYY-MM-DD. Today when left out.' }, who: WHO }),
    annotations: READ,
    run: (a, s, x) => a.day(s, { date: text(x.date), who: text(x.who) }),
  },
  {
    name: 'get_activities',
    title: 'Get other activities (runs, rides, swims…)',
    description: 'Returns the activities recorded outside the workout plans, such as runs, rides, swims, rowing and walks: date, kind, duration, distance, heart rate, notes, and the pace or speed worked out from them; also the weather and where the heart rate was measured, when recorded. Laps are left out (lapCount says how many) unless laps is true. The last 30 days when no range is given.',
    inputSchema: obj({
      who: WHO,
      since: { type: 'string', pattern: YMD, description: 'First day, YYYY-MM-DD.' },
      until: { type: 'string', pattern: YMD, description: 'Last day, YYYY-MM-DD.' },
      days: { type: 'integer', minimum: 1, maximum: 3650, description: 'Number of most recent days.' },
      all: { type: 'boolean', description: 'Return every activity.' },
      type: { type: 'string', enum: ACTIVITY_TYPES, description: 'Only this kind of activity.' },
      laps: { type: 'boolean', description: 'Include each activity\'s laps.' },
    }),
    annotations: READ,
    run: (a, s, x) => a.activities(s, { who: text(x.who), since: text(x.since), until: text(x.until), days: int(x.days), all: x.all === true || x.all === 'true', type: text(x.type), ...(x.laps === true || x.laps === 'true' ? { laps: true } : {}) }),
  },
  {
    name: 'get_bests',
    title: 'Get personal bests',
    description: 'Returns the person\'s personal bests. For each kind of activity: the longest distance, the longest time and the fastest effort, each with its date and the id of the activity that holds it. For each exercise of the workout plans: the best single set (the heaviest weight, the most repetitions, or the longest hold) with its date. Only a summary of each activity is stored, without splits, so a best over a set distance (for running: 5 km, 10 km, half marathon and marathon) is estimated from whole activities of about that distance, using their average pace. Exercises in the same row of the exercise-name table (for example squat and back squat) are compared together. For the person\'s own bests, custom lists the bests they added themselves on the records page: the heaviest weight for at least N repetitions, the most repetitions at N kg or more, the most volume in one workout, or the fastest time over a distance they chose; text is null until there is a record for it.',
    inputSchema: obj({ who: WHO, type: { type: 'string', enum: ACTIVITY_TYPES, description: 'Only this kind of activity. strength gives the bests of the exercises in the workout plans.' } }),
    annotations: READ,
    run: (a, s, x) => a.bests(s, { who: text(x.who), type: text(x.type) }),
  },
  {
    name: 'get_notes',
    title: 'Read text notes on exercises',
    description: 'Returns text notes, newest first, of the signed-in person or of someone they can see (who). Every note belongs to one exercise and one day. Three kinds come back: notes written during a workout (the exercise\'s note in that workout record, the same notes add_workout_note writes), notes written at other times (on the exercise\'s page in the app, or saved with add_exercise_note), and notes a coach wrote on the person\'s records (a coach only gets the ones they wrote themselves). Each note has author: the person\'s name, AI when an AI app saved it, or the coach\'s name; a coach\'s note may give the set it is about. Voice and video notes stay in the app and are not returned. Read them before giving advice about an exercise, to see what the person noticed before.',
    inputSchema: obj({
      who: WHO,
      exercise: { type: 'string', description: 'Only the notes on this exercise: its id or name.' },
      since: { type: 'string', pattern: YMD, description: 'First day, YYYY-MM-DD.' },
      until: { type: 'string', pattern: YMD, description: 'Last day, YYYY-MM-DD.' },
      limit: { type: 'integer', minimum: 1, maximum: 500, description: 'At most this many notes. 50 when left out.' },
    }),
    annotations: READ,
    run: (a, s, x) => a.notesList(s, { who: text(x.who), exercise: text(x.exercise), since: text(x.since), until: text(x.until), limit: int(x.limit) }),
  },
  {
    name: 'get_insights',
    title: 'Get how training is going',
    description: 'Analyses the recorded activities and workouts of recent weeks (12 when left out) and returns: for each week the count, time, distance and load of each kind of activity, load on two axes (whole-body: the device\'s training load, or TRIMP from heart rate; impact on the legs: 1 per km of running, 0.5 hiking, 0.3 walking, plus 1 per 100 m of descent; riding, swimming, rowing and strength add none), the intensity mix (time easy, moderate and hard by heart rate) and lower-body strength sets; the acute:chronic ratio of each axis (last 7 days over the weekly average of the last 28) with a flag; aerobic efficiency (road runs turned into the pace at a reference heart rate, heat-adjusted when the weather is known) by week, with its noise and the last 4 weeks against the 4 before; a VDOT ladder from the best all-out efforts of the last half year over 5 km, 10 km, half and full marathon; how running efficiency differs after riding, hiking with descent, lower-body strength, a hard run or a long run in the previous 48 hours; and the Tanda marathon prediction from the last 8 weeks. profile shows the personal figures used and which were estimated because the person has not set them (see set_athlete_profile); method says how each figure is worked out. The comparisons between sports are exploratory: say how many runs each rests on, and do not present them as causes.',
    inputSchema: obj({ who: WHO, weeks: { type: 'integer', minimum: 1, maximum: 52, description: 'Number of weeks. 12 when left out.' } }),
    annotations: READ,
    run: (a, s, x) => a.insights(s, { who: text(x.who), weeks: int(x.weeks) }),
  },
  {
    name: 'add_plan',
    title: 'Add a workout plan',
    description: 'Saves a workout plan to the signed-in person\'s account; it appears in the app the next time it syncs. It can be the first and only call: no other tool has to be called before it. Define each exercise the plan uses in plan.exercises with its name (and, for a new one, its body parts and how to do it); names are matched to the exercises already in the person\'s library, so an existing exercise is reused instead of added twice, and the answer lists which were matched and which were created. A new name that may be an exercise the person already has (another name of one in the same row of the shared exercise table, or a name containing one) is not added on a guess: nothing is saved and the answer lists the candidates with their keys; ask the person if unsure, then call again with the key of the right one in that exercise\'s definition, or with new set to true if it really is a different exercise. Use this to turn free-form workout notes into a structured plan as they were written. When you design or change a plan yourself, first make sure you know who will train, their health and what to watch for, their goal, how often and how long they train, the equipment at hand, what to avoid and what they want changed, and ask the person for whatever is missing instead of making it up; when their health or symptoms call for it, say plainly that a doctor or physiotherapist should clear exercise first (get_guide lists what to check). Put days still to come in schedule and days this plan was already done in done; to bring in records of past training use add_workout_records instead, so that they do not become plans. The answer begins with one line saying whether the plan was saved. When the plan has mistakes nothing is saved and the answer lists what to fix; correct those and call again. Set dry_run to check without saving. ' + AI_PLAN_NOTE,
    inputSchema: obj({ plan: PLAN, schedule: SCHEDULE, done: DONE, dry_run: { type: 'boolean', description: 'Check the plan and report problems without saving anything.' } }, ['plan']),
    annotations: WRITE,
    say: planSaid,
    fails: 'Nothing was saved. ',
    run: (a, s, x) => {
      if (x.plan == null || x.plan === '') throw bad('plan is required.');
      return a.planAdd(s, { plan: planArg(x.plan), dates: days(x.schedule, 'schedule'), done: days(x.done, 'done'), dryRun: x.dry_run === true || x.dry_run === 'true' });
    },
  },
  {
    name: 'assign_plan',
    title: 'Assign a plan to students',
    description: 'For a coach: sends a plan to students who have joined one of the coach\'s classrooms (room is required). Family members cannot assign plans to each other; only coaches can. Each person receives it the next time they open the app. Give either plan (a full workout-plan/v1 object) or plan_name (the id or title of a plan already in the signed-in person\'s account). ' + AI_PLAN_NOTE,
    inputSchema: obj({
      plan: PLAN,
      plan_name: { type: 'string', description: 'Id or title of a plan already in my account, instead of plan.' },
      room: { type: 'string', description: 'Name or id of a classroom the signed-in person coaches (see list_people).' },
      to: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'Names of students in the classroom, or ["all"] for everyone in the classroom.' },
      schedule: SCHEDULE,
    }, ['room', 'to']),
    annotations: WRITE,
    run: (a, s, x) => {
      const plan = x.plan != null && x.plan !== '' ? planArg(x.plan) : text(x.plan_name);
      if (plan == null) throw bad('Give plan (a workout-plan/v1 object) or plan_name (the id or title of one of my plans).');
      const list = (Array.isArray(x.to) ? x.to : String(x.to == null ? '' : x.to).split(/[,，]/)).map(t => String(t).trim()).filter(Boolean);
      if (!list.length) throw bad('to is required: the names of students in the classroom, or ["all"].');
      const to = list.some(t => t.toLowerCase() === 'all' || t === '全班') ? 'all' : list;
      return a.planAssign(s, { plan, room: text(x.room), to, dates: days(x.schedule, 'schedule') });
    },
  },
  {
    name: 'add_past_workouts',
    title: 'Record workouts already done',
    description: 'Records that sessions of a plan already in the account were done on past days. Each day becomes a completed workout with the sets and reps written in the plan. For past training that did not follow a saved plan, use add_workout_records instead; do not make a plan just to hold records. A coach can also record them for students who have joined one of the coach\'s classrooms (give room and to; see myStudents in list_people), for example after a class the coach ran: the plan is one of the coach\'s own, its exercises are matched by name to each student\'s library (ones the student does not have are added), and the records go straight into each student\'s records, marked as recorded by the coach. The student and that coach can change or delete them later. Family members cannot record for each other.',
    inputSchema: obj({
      plan: { type: 'string', description: 'The plan\'s id or title (for students: one of my own plans).' },
      done: { ...DONE, minItems: 1 },
      room: { type: 'string', description: 'For a coach: name or id of a classroom the signed-in person coaches. Leave out to record my own workouts.' },
      to: { type: 'array', items: { type: 'string' }, minItems: 1, description: 'With room: names of students in the classroom, or ["all"] for everyone in it.' },
    }, ['plan', 'done']),
    annotations: WRITE,
    run: (a, s, x) => {
      const list = days(x.done, 'done');
      if (!text(x.plan) || !list || !list.length) throw bad('plan and done are both required.');
      const room = text(x.room), to = x.to == null ? null : (Array.isArray(x.to) ? x.to : String(x.to).split(/[,，]/)).map(t => String(t).trim()).filter(Boolean);
      if ((room && !(to && to.length)) || (!room && to && to.length)) throw bad('room and to go together: the classroom I coach and the names of its students (or ["all"]).');
      return a.logAdd(s, { plan: text(x.plan), dates: list, ...(room ? { room, to } : {}) });
    },
  },
  {
    name: 'add_workout_records',
    title: 'Bring in records of past workouts',
    description: 'Saves workouts the person already did straight into their records, without making a plan. Use it whenever they give you past training to keep: a notebook, a spreadsheet, a screenshot of another strength app, or what they tell you they did. One record is one workout on one day, with the repetitions and weight of each set as they were, so sets of 10, 8 and 6 stay three different sets. Send many workouts in one call (at most 60) and the rest in further calls. Nothing is added to the plans; the person can later save any record as a plan in the app. Exercises are matched by name to the person\'s library, and new ones are added to it; when a name may be an exercise they already have, nothing is saved and the answer lists the candidates with their keys, as add_plan does. Keep names and notes in the person\'s language and do not make up dates or numbers: ask when a day is unclear. What was done on a day (sets, weights, a max) goes in the sets and the note of that record, never in an exercise\'s description, which only says how the exercise is done. A workout already recorded on that day with the same sets is not recorded twice. For sessions done from a plan in the account use add_past_workouts; for runs, rides and swims use add_activities.',
    inputSchema: obj({
      records: { type: 'array', minItems: 1, maxItems: 60, description: 'The workouts, one object for each.', items: RECORD },
      dry_run: { type: 'boolean', description: 'Check the records and report problems without saving anything.' },
    }, ['records']),
    annotations: WRITE,
    say: recordsSaid,
    fails: 'Nothing was saved. ',
    run: (a, s, x) => {
      if (!Array.isArray(x.records) || !x.records.length) throw bad('records is required: a list of workouts, each with date and items.');
      return a.recordsAdd(s, { records: x.records, dryRun: x.dry_run === true || x.dry_run === 'true' });
    },
  },
  {
    name: 'change_workout_records',
    title: 'Correct saved workout records',
    description: 'Corrects the sets of workouts already in the signed-in person\'s records. Use it when a record does not match what was done: wrong repetitions or weights, sets that were not all alike, or several exercises written as one. Name the record by its id from get_logs, then for each exercise to correct give what should stand in its place: one entry without exercise keeps the same exercise and changes only its sets, and several entries split it into separate exercises. The sets given replace all sets of that exercise, so send every set. Exercises not mentioned, the date and the workout\'s own note stay as they are. Exercises are matched by name as in add_workout_records. Send up to 60 records in one call. When anything is wrong nothing is saved and the answer lists what to fix. The earlier numbers are not kept, so change only what the person asked for, and use dry_run to check a large batch first. It does not delete records.',
    inputSchema: obj({
      changes: { type: 'array', minItems: 1, maxItems: 60, description: 'The records to correct, one object for each.', items: {
        type: 'object', required: ['record', 'exercises'], properties: {
          record: { type: 'string', description: 'The record\'s id, from get_logs or get_day.' },
          exercises: { type: 'array', minItems: 1, description: 'The exercises of that record to correct.', items: {
            type: 'object', required: ['exercise', 'to'], properties: {
              exercise: { type: 'string', description: 'The exercise as it is in the record now: its id or name.' },
              to: { type: 'array', minItems: 1, description: 'What stands in its place, in order.', items: {
                type: 'object', required: ['sets'], properties: { ...RECORD.properties.items.items.properties,
                  exercise: { type: 'string', description: 'Name or id of the exercise. Leave out to keep the same one.' },
                  note: { type: 'string', maxLength: 2000, description: 'A note on this exercise. When left out, the note already there stays (after a split, with the first entry or the one that keeps the exercise).' } } } },
            } } },
        } } },
      dry_run: { type: 'boolean', description: 'Check the changes and report problems without saving anything.' },
    }, ['changes']),
    annotations: { ...WRITE, destructiveHint: true },
    say: changesSaid,
    fails: 'Nothing was saved. ',
    run: (a, s, x) => {
      if (!Array.isArray(x.changes) || !x.changes.length) throw bad('changes is required: a list of { record, exercises }.');
      return a.recordsChange(s, { changes: x.changes, dryRun: x.dry_run === true || x.dry_run === 'true' });
    },
  },
  {
    name: 'add_workout_note',
    title: 'Write notes on a finished workout',
    description: 'Saves a reflection on one of the signed-in person\'s finished workouts: a note for the whole workout and, when useful, notes for single exercises. It shows in the app\'s records the next time it syncs. Use it after talking the workout over with the person, and write what they told you in their own language, in short plain sentences: how it felt, what was hard, any discomfort, what to change next time. The text is added after notes that are already there, unless replace is true. The day needs a finished workout record (see get_day); when there is none, record it first with add_workout_records, or add_past_workouts when it followed a plan.',
    inputSchema: obj({
      date: { type: 'string', pattern: YMD, description: 'The day of the workout, YYYY-MM-DD. Today when left out.' },
      note: { type: 'string', maxLength: 2000, description: 'Note for the whole workout.' },
      exercise_notes: {
        type: 'array',
        description: 'Notes for single exercises of that workout.',
        items: { type: 'object', required: ['exercise', 'note'], properties: {
          exercise: { type: 'string', description: 'The exercise\'s id or name, as it appears in the record.' },
          note: { type: 'string', maxLength: 500, description: 'Note for this exercise.' } } },
      },
      replace: { type: 'boolean', description: 'Replace the notes that are already there instead of adding to them.' },
      session_title: { type: 'string', description: 'Which workout, when the day has more than one record: its session title or record id. The latest one when left out.' },
    }),
    annotations: WRITE,
    run: async (a, s, x) => {
      const items = Array.isArray(x.exercise_notes) && x.exercise_notes.length ? x.exercise_notes : undefined;
      if (!text(x.note) && !items) throw bad('Give note (for the whole workout) or exercise_notes.');
      try { return await a.logNote(s, { date: text(x.date), note: text(x.note), items, replace: x.replace === true || x.replace === 'true', log: text(x.session_title) }); }
      catch (e) {
        if (e && e.code === 'not-found' && e.what === 'log') e.message += ' Record that day\'s workout first with add_workout_records (or add_past_workouts when it followed a plan), then call add_workout_note again.';
        throw e;
      }
    },
  },
  {
    name: 'add_exercise_note',
    title: 'Add a text note on an exercise',
    description: 'Saves one short text note on an exercise, for one day (today when left out; not a day still to come). Without who it goes on the signed-in person\'s own exercise: use it when the person tells you something worth keeping about one exercise outside a finished workout (a cue that helped, a discomfort, what to try next time); it shows in the app with that exercise\'s other notes, marked as written by AI, and family members and a coach who can see the person\'s records can read it too. With who, a coach writes on the record of a student who has joined one of the coach\'s classrooms, for example feedback after checking the student\'s videos: it shows on that day\'s record with the coach\'s name, and only the student and this coach can read it. Write what the person said in their own language, in one or two plain sentences. It only adds a note: notes cannot be changed or deleted here. For notes on a finished workout use add_workout_note.',
    inputSchema: obj({
      exercise: { type: 'string', description: 'The exercise: its id or name in the library of the person the note is for (see list_exercises).' },
      text: { type: 'string', maxLength: 2000, description: 'The note.' },
      date: { type: 'string', pattern: YMD, description: 'The day the note belongs to, YYYY-MM-DD. Today when left out.' },
      who: { type: 'string', description: 'For a coach: the name or email of the student whose record the note goes on (see list_people). Leave out for the signed-in person\'s own note.' },
      set: { type: 'integer', minimum: 1, maximum: 99, description: 'With who: the set the note is about.' },
    }, ['exercise', 'text']),
    annotations: WRITE,
    run: (a, s, x) => {
      if (!text(x.exercise) || !text(x.text)) throw bad('Give exercise (its id or name) and text (the note).');
      return a.noteAdd(s, { exercise: text(x.exercise), text: text(x.text), date: text(x.date), who: text(x.who), set: x.set == null || x.set === '' ? undefined : x.set });
    },
  },
  {
    name: 'add_activities',
    title: 'Record other activities (run, ride, swim…)',
    description: 'Records activities done outside the workout plans in the signed-in person\'s account: running, cycling, swimming, rowing, walking, hiking and so on. They show in the app the next time it syncs. Turn whatever the person tells you into a record: only type and durationSec are needed, and date is today when left out. Convert units first: kilometres to metres (5 km = 5000), minutes to seconds (30 min = 1800). The person may also give a screenshot of an activity from another app (Strava, Garmin, Apple Fitness…): read the figures off it, fill in the fields that are shown, leave the rest out, and set source to the app\'s name in lowercase. Each kind of activity keeps its own figures (pool length for swimming, power for cycling…); a figure that does not belong to the kind is left out and listed under warnings. Pace and speed are worked out from distance and time, so do not send them. Sending the same activity again replaces the earlier record instead of adding a second one. When something is wrong nothing is saved and the answer lists what to fix. Give activities, garmin, or both; at most 100 per call.',
    inputSchema: obj({
      activities: { type: 'array', description: 'The activities, one object each.', items: ACTIVITY },
      garmin: GARMIN,
      dry_run: { type: 'boolean', description: 'Check the activities and report problems without saving anything.' },
    }),
    annotations: WRITE,
    run: (a, s, x) => {
      const list = [];
      for (const [name, v] of [['activities', x.activities], ['garmin', x.garmin]]) {
        if (v == null || v === '') continue;
        if (!Array.isArray(v)) throw bad(`${name} should be a list of activities.`);
        list.push(...v);
      }
      if (!list.length) throw bad('Give activities (a list of activity objects) or garmin (a list of Garmin Connect activity objects).');
      if (list.length > MAX_ADD) throw bad(`At most ${MAX_ADD} activities per call (got ${list.length}). Send the rest in further calls.`);
      return a.activityAdd(s, { activities: list, dryRun: x.dry_run === true || x.dry_run === 'true' });
    },
  },
  {
    name: 'set_athlete_profile',
    title: 'Set the personal figures for the analysis',
    description: 'Keeps, in the signed-in person\'s own account, the personal figures get_insights uses: maximum heart rate (hrMax), resting heart rate (hrRest), LT1 or aerobic-threshold heart rate (lt1Hr), threshold heart rate (lthr), the reference heart rate for aerobic efficiency (refHr) and threshold pace in seconds per km (thresholdPaceSecPerKm). Only the figures given change; list a figure in clear to remove it. Use figures the person gives or a lab or field test measured; do not make them up. Returns what is saved.',
    inputSchema: obj({
      ...Object.fromEntries(Object.entries(PROFILE_FIELDS).map(([k, f]) => [k, { type: 'number', minimum: f.min, maximum: f.max, description: `${PROFILE_EN[k]} (${f.min}–${f.max}).` }])),
      clear: { type: 'array', items: { type: 'string', enum: Object.keys(PROFILE_FIELDS) }, description: 'Figures to remove.' },
    }),
    annotations: WRITE,
    run: (a, s, x) => {
      const fields = Object.fromEntries(Object.keys(PROFILE_FIELDS).filter(k => x[k] !== undefined && x[k] !== null).map(k => [k, x[k]]));
      for (const k of Array.isArray(x.clear) ? x.clear : []) if (PROFILE_FIELDS[k]) fields[k] = null;
      return a.athleteSet(s, fields);
    },
  },

  {
    name: 'set_exercise_names',
    title: 'Record other names for an exercise',
    description: 'Records, in the signed-in person\'s own exercise library, that an exercise goes by other names, or that two entries of the library are the same exercise. Use it when the person says so, for example that 背蹲舉 and 深蹲 are the same thing. add puts further names on the exercise, so that a plan or a note using one of them is matched to it instead of creating a second exercise. same_as marks this entry as the same exercise as another entry that is already in the library: from then on the records, summaries and personal bests of the two are counted together and the library lists them as one. Entries in the same row of the exercise table (for example 深蹲 and 背蹲舉) are already counted together without it. Nothing in the plans or records is rewritten, and not_same takes the mark off again, or keeps an entry of the same row apart. Whether two ways of doing a movement (bodyweight, with a barbell, with a band) count as one exercise is for the person to say: ask instead of guessing.',
    inputSchema: obj({
      exercise: { type: 'string', description: 'The exercise to change: its id or any of its names.' },
      add: { type: 'array', items: { type: 'string', maxLength: 60 }, maxItems: 20, description: 'Other names to record for this exercise.' },
      remove: { type: 'array', items: { type: 'string' }, maxItems: 20, description: 'Other names to take off again.' },
      same_as: { type: 'string', description: 'Id or name of the library entry this one is the same exercise as.' },
      not_same: { type: 'boolean', description: 'True to undo same_as, so that the two entries count separately again.' },
    }, ['exercise']),
    annotations: WRITE,
    say: namesSaid,
    run: (a, s, x) => {
      const names = (v, name) => {
        if (v == null || v === '') return undefined;
        const list = Array.isArray(v) ? v : typeof v === 'string' ? [v] : null;
        if (!list || list.some(t => typeof t !== 'string')) throw bad(`${name} should be a list of names.`);
        return list;
      };
      const add = names(x.add, 'add'), remove = names(x.remove, 'remove'), notSame = x.not_same === true || x.not_same === 'true';
      if (!text(x.exercise)) throw bad('exercise is required: the id or a name of the exercise.');
      if (!(add && add.length) && !(remove && remove.length) && !text(x.same_as) && !notSame) throw bad('Give add, remove, same_as or not_same.');
      return a.exerciseAlias(s, { exercise: text(x.exercise), add, remove, sameAs: text(x.same_as), notSame });
    },
  },
  {
    name: 'save_plan_needs',
    title: 'Keep what to know before designing a plan',
    description: 'Keeps, in the signed-in person\'s own account, what they told you about the things to find out before designing a plan, so the next plan starts from it and they are not asked again; get_guide returns it with the date of each answer. Give only what the person said, in their words and language; leave a field out to keep what is saved, and give it empty or list it in clear to remove it. Their health is not kept here: the account keeps only the pass or not-pass result of the self-check they do in the app. Do not write illnesses, diagnoses or medicines into any field; for what to avoid, name the movements. Only the person can read these, not family or coaches.',
    inputSchema: obj({
      who: { type: 'string', maxLength: 300, description: 'Who will train, for example "78 歲，女性".' },
      goal: { type: 'string', maxLength: 300, description: 'Their goal, for example "腿有力一點、不容易跌倒".' },
      freq: { type: 'string', maxLength: 300, description: 'How many times a week and on which days.' },
      mins: { type: 'string', maxLength: 300, description: 'How long each time.' },
      gear: { type: 'string', maxLength: 300, description: 'The equipment at hand.' },
      avoid: { type: 'string', maxLength: 300, description: 'Movements to avoid, for example "不要趴在地上、不要跳" (movements, not illnesses).' },
      change: { type: 'string', maxLength: 300, description: 'What they want changed in the next plan.' },
      clear: { type: 'array', items: { type: 'string', enum: [...NEED_KEYS, 'all'] }, description: 'Fields to remove, or ["all"] to remove everything kept.' },
    }),
    annotations: WRITE,
    say: needsSaid,
    fails: 'Nothing was saved. ',
    run: (a, s, x) => {
      const set = Object.fromEntries(NEED_KEYS.filter(k => x[k] != null).map(k => [k, x[k]]));
      const clear = x.clear == null || x.clear === '' ? [] : Array.isArray(x.clear) ? x.clear : [x.clear];
      if (!Object.keys(set).length && !clear.length) throw bad(`Give at least one of ${NEED_KEYS.join(', ')}, or clear.`);
      return a.needsSave(s, { set, clear });
    },
  },
  {
    name: 'set_exercise_guide',
    title: 'Fill in how to do an exercise',
    description: 'Adds or replaces parts of how to do one exercise in the signed-in person\'s own exercise library: the description, the direction of force, the key points, common mistakes, breathing and equipment. The app shows each part under "How to do it" and hides the parts that are empty. Write in the person\'s language, one short sentence per point, for this exercise only; keep to safe, general form cues and do not give medical advice. Write only what holds for anyone doing the exercise: the sets, weights, dates or results of a particular workout are refused here, because they belong in records (add_workout_records) or notes (add_exercise_note). Give only the parts to change; a list you give replaces the whole list. Use clear to take parts off.',
    inputSchema: obj({
      exercise: { type: 'string', description: 'The exercise to change: its id or any of its names.' },
      description: { type: 'string', maxLength: 600, description: 'How to do the exercise, in two to four plain sentences (optional). No results of a particular workout.' },
      force: { type: 'string', maxLength: 200, description: 'Direction of force in one sentence, for example "Push the bar straight up from the chest" (optional).' },
      cues: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 200 }, description: 'Key points in order, one short sentence each; replaces the current key points (optional).' },
      mistakes: { type: 'array', maxItems: 10, items: { type: 'string', maxLength: 200 }, description: 'Common mistakes, one short sentence each; replaces the current list (optional).' },
      breathing: { type: 'string', maxLength: 200, description: 'When to breathe in and out, in one sentence (optional).' },
      equipment: { type: 'string', maxLength: 100, description: 'Equipment needed, for example "Dumbbell" (optional).' },
      clear: { type: 'array', items: { type: 'string', enum: ['description', 'force', 'cues', 'mistakes', 'breathing', 'equipment'] }, description: 'Parts to take off (optional).' },
    }, ['exercise']),
    annotations: WRITE,
    say: r => { const e = r && r.exercise; if (!e) return ''; if (!r.changed) return `Nothing changed: "${e.name}" already was that way.`; const has = ['description', 'force', 'cues', 'mistakes', 'breathing', 'equipment'].filter(k => e[k]); return `Saved: "${e.name}" now shows ${has.length ? has.join(', ') : 'no extra parts'} under "How to do it".`; },
    run: (a, s, x) => {
      if (!text(x.exercise)) throw bad('exercise is required: the id or a name of the exercise.');
      const clear = x.clear == null || x.clear === '' ? [] : Array.isArray(x.clear) ? x.clear : [x.clear];
      if (x.description == null && x.force == null && x.cues == null && x.mistakes == null && x.breathing == null && x.equipment == null && !clear.length) throw bad('Give at least one of description, force, cues, mistakes, breathing, equipment, or clear.');
      return a.exerciseGuide(s, { exercise: text(x.exercise), description: x.description, force: x.force, cues: x.cues, mistakes: x.mistakes, breathing: x.breathing, equipment: x.equipment, clear });
    },
  },
  {
    name: 'set_exercise_demo',
    title: 'Link a demo video to an exercise',
    description: 'Sets or clears the demonstration video of one exercise in the signed-in person\'s own exercise library: a YouTube video, or only a segment of it, which the app shows during training and in the records and plays in a loop once the person presses play. Use only a video address the person gave you or chose; never make one up. Give url (with from and to for a segment), or clear to take the demo video off.',
    inputSchema: obj({
      exercise: { type: 'string', description: 'The exercise to change: its id or any of its names.' },
      url: { type: 'string', description: 'Address of the YouTube video: youtube.com/watch?v=…, youtu.be/… or youtube.com/shorts/…. A t= in it is taken as the start of the segment.' },
      from: { type: 'integer', minimum: 0, maximum: 86400, description: 'Play only from this many seconds into the video (optional).' },
      to: { type: 'integer', minimum: 1, maximum: 86400, description: 'Play only up to this many seconds into the video (optional); later than from.' },
      clear: { type: 'boolean', description: 'True to take the demo video off the exercise.' },
    }, ['exercise']),
    annotations: WRITE,
    say: r => { const e = r && r.exercise; if (!e) return ''; if (!r.changed) return `Nothing changed: "${e.name}" already was that way.`; return e.demo ? `Saved: "${e.name}" now has the demo video ${e.demo.url}${e.demo.from || e.demo.to ? ` (${e.demo.from || 0}s to ${e.demo.to ? e.demo.to + 's' : 'the end'})` : ''}.` : `Saved: "${e.name}" no longer has a demo video.`; },
    run: (a, s, x) => {
      const clear = x.clear === true || x.clear === 'true';
      if (!text(x.exercise)) throw bad('exercise is required: the id or a name of the exercise.');
      if (!clear && !text(x.url)) throw bad('Give url (the address of the YouTube video), or clear to take the demo video off.');
      return a.exerciseDemo(s, { exercise: text(x.exercise), url: text(x.url), from: x.from === '' ? undefined : x.from, to: x.to === '' ? undefined : x.to, clear });
    },
  },
];

/** tools/list 回給對方的樣子（不含 run） */
export const toolList = () => TOOLS.map(({ run, say, fails, ...t }) => ({ ...t, securitySchemes: OAUTH }));

const signedOut = e => !!(e && (e.code === 'not-signed-in' || e.code === 'token-expired' || e.code === 'unauthenticated'));
/** 執行一個工具。回傳 MCP 的 tools/call 結果；找不到工具回 null。登入失效的錯誤原樣丟出去（外面會回 401）。
    D23：本人在網頁選了英文或日文（actions.appLang 讀帳號設定的 lang），結果裡的訊息（錯誤、提醒、沒排上的原因、課表還缺什麼、get_guide 的八項）照那個語言；
    人名、課表名稱這些資料不動。沒選或中文就跟以前一模一樣 */
export async function callTool(actions, session, name, args) {
  const tool = TOOLS.find(t => t.name === name);
  if (!tool) return null;
  /* 跟工具本身同時去讀（多一次查詢，不多等） */
  const langP = typeof actions.appLang === 'function' ? Promise.resolve().then(() => actions.appLang(session)).then(settingLang, e => { if (signedOut(e)) throw e; return null; }) : Promise.resolve(null);
  langP.catch(() => {});
  try {
    const input = args && typeof args === 'object' ? args : {};
    const result = await tool.run(actions, session, input);
    if (tool.name === 'get_guide' && result && typeof result.text === 'string') {
      const lang = result.lang !== undefined ? settingLang(result.lang) : await langP;
      return { content: [{ type: 'text', text: intakeText(result.known, { selfCheck: result.selfCheck, other: result.other === true, today: result.today, lang }) + langNote(lang) + '\n\n## Saving the plan\n\nUse the format below for the plan argument of add_plan. Do not answer with a JSON code block: call add_plan with the plan instead. ' + GAP_NOTE + ' ' + AI_PLAN_NOTE + '\n\n' + result.text }] };
    }
    const lang = await langP, shown = lang === 'en' || lang === 'ja' ? trDeep(result, lang) : result;
    /* 有 say 的工具：第一行是一句白話（存了什麼、還是沒存），空一行之後才是 JSON */
    const said = tool.say ? tool.say(shown, input, lang) : '';
    return { content: [{ type: 'text', text: (said ? said + '\n\n' : '') + JSON.stringify(shown === undefined ? { ok: true } : shown) }] };
  } catch (e) {
    if (signedOut(e)) throw e;
    const lang = await langP;
    const details = e && Array.isArray(e.details) ? e.details.map(d => '- ' + tr(String(d), lang)) : [];
    const head = e && e.code ? tr(String(e.message || e.code), lang) : 'Internal error: ' + String(e && e.message || e).slice(0, 300);
    return { isError: true, content: [{ type: 'text', text: [(tool.fails || '') + head, ...details].join('\n') }] };
  }
}

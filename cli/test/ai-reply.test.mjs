// AI 的回覆貼回來的時候：提示詞現在請 AI 在程式碼區塊後面加一句提醒（AI 排的課表可能有錯、開始前要先請教專業人員）。
// 這裡檢查：提示詞真的這樣要求；回覆的前後多了話、沒有程式碼區塊，照樣讀得出課表、檢查得過。
// 執行：node --test cli/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { PROMPT_HEAD, extractJson, validatePlan, promptText } from '../lib/plan-format.mjs';
import { planFromText } from '../lib/actions.mjs';

const PLAN = {
  schema: 'workout-plan/v1', title: '第 1 週：下肢', weekOf: '2026-12-07',
  exercises: [{ id: 'chair-squat', name: '椅子深蹲', bodyParts: ['大腿前側', '臀部'], description: '坐到椅子再站起來。' }],
  sessions: [{ title: '第一次', day: 'wed', items: [{ exerciseId: 'chair-squat', sets: 2, reps: 10, restSec: 60 }] }],
};
const BODY = JSON.stringify(PLAN, null, 2);
const LEAD = '好的，這是幫你排的課表：';
const TAIL = '提醒：這份課表是 AI 產生的，可能有錯、也可能不適合你，開始之前請先請教醫師、物理治療師或合格的教練。';
const REPLIES = {
  '程式碼區塊＋後面一句提醒': '```json\n' + BODY + '\n```\n\n' + TAIL,
  '前面一句＋程式碼區塊＋後面一句提醒': LEAD + '\n\n```json\n' + BODY + '\n```\n\n' + TAIL,
  '程式碼區塊沒有寫 json': LEAD + '\n```\n' + BODY + '\n```\n' + TAIL,
  '沒有程式碼區塊，前後都有話': LEAD + '\n' + BODY + '\n\n' + TAIL,
  '只有 JSON': BODY,
};

test('提示詞：JSON 放在程式碼區塊裡，後面只加一句提醒（AI 排的、可能有錯或不適合、先請教醫師／物理治療師／合格的教練），其他不要', () => {
  const first = PROMPT_HEAD.split('\n')[0];
  assert.match(first, /放在 ```json 程式碼區塊裡；程式碼區塊後面只加一句話，/);
  assert.match(first, /這份課表是 AI 產生的，可能有錯、也可能不適合我，開始之前要先請教醫師、物理治療師或合格的教練。除此之外不要有其他文字。/);
  assert.match(first, /會直接匯入「HomeGym家裡健身」網頁/);
  assert.ok(!PROMPT_HEAD.includes('運動筆記'));
  assert.ok(promptText({ exercises: [], logs: [], today: '2026-12-08' }).startsWith(PROMPT_HEAD));
});

for (const [name, reply] of Object.entries(REPLIES)) {
  test(`AI 的回覆（${name}）：讀得出課表，檢查得過`, () => {
    assert.deepEqual(extractJson(reply), PLAN);
    assert.deepEqual(planFromText(reply), PLAN);                    // 指令列工具、連接器收到整段文字的時候走的那一條
    const v = validatePlan(extractJson(reply), new Map());
    assert.deepEqual(v.errors, []);
    assert.equal(v.plan.title, PLAN.title);
    assert.equal(v.plan.sessions[0].items[0].exerciseId, 'chair-squat');
  });
}

test('提醒的那一句裡面就算有大括號以外的標點也不影響；完全沒有 JSON 的回覆還是會說讀不懂', () => {
  assert.deepEqual(extractJson('```json\n' + BODY + '\n```\n（' + TAIL + '）'), PLAN);
  assert.throws(() => extractJson(LEAD + '\n' + TAIL), /找不到 JSON/);
  assert.throws(() => planFromText(TAIL), e => e.code === 'invalid' && /課表讀不懂/.test(e.message));
});

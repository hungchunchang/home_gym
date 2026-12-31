// 課表的格式、匯入規則、排日子、給 AI 的提示詞：跟網頁（運動筆記.html）用的是同一份程式。
//
// 指令列工具新增的課表，要跟「另一台裝置在網頁上匯入」得到的資料一模一樣，才能照平常的同步送到每一台裝置。
// 所以這裡不重寫規則：「page:名稱」標記中間的每一段，都是從網頁原封不動抄過來的
//（網頁裡要等存檔的那幾段：commitPlanImport、assignTraining、inboxDays、addPastLog，這裡只拿掉 async／await 這兩個字，其他一樣）。
// cli/test/plan-format.test.mjs 會拿它們跟網頁逐字比對；網頁改了那幾段，測試就會指出是哪一段，
// 用 UPDATE_PAGE_BLOCKS=1 node --test cli/test/*.test.mjs 可以把新的內容抄過來。
// 這個檔案不連網路、不存檔、不用 Node 專有的東西（連接器放在別的環境也用它）：呼叫的人給資料，拿回要寫到雲端的整筆資料。

/* ---------- 網頁那邊的環境，換成不碰瀏覽器、不存檔的版本 ---------- */
/* S：網頁放資料的地方。抄過來的程式直接讀寫它，所以每次呼叫前把這一次要用的資料放進來，做完清掉 */
const S = { exercises: new Map(), plans: new Map(), schedule: new Map(), logs: new Map(), settings: {} };
let SINK = null;   // 網頁的 persist（存一筆資料）在這裡只把「要存什麼」記下來
let NOW = null;    // 這一次呼叫要當成「現在」的時間
const persist = (st, rec) => { if (SINK) SINK.push([st, rec]); };
const saveSettings = () => {};
const saveSchedule = () => {};
const nowISO = () => (NOW || new Date()).toISOString();
const clear = () => { S.exercises = new Map(); S.plans = new Map(); S.schedule = new Map(); S.logs = new Map(); S.settings = {}; SINK = null; NOW = null; };
/* 呼叫的人給的資料可以是 Map、陣列，或 { id: 資料 } 這樣的物件 */
const toList = x => x instanceof Map ? [...x.values()] : Array.isArray(x) ? x : x && typeof x === 'object' ? Object.values(x) : [];
const toMap = x => x instanceof Map ? x : new Map(toList(x).filter(r => r && r.id != null).map(r => [r.id, r]));

/* ---------- 從網頁原封不動抄過來的 ---------- */
/* <page:APP> */
const APP = { dbName: 'exercise-notes-v1', schema: 'workout-plan/v1', logSchema: 'workout-log/v1', backupSchema: 'exercise-notes-backup/v1' };
/* </page:APP> */
/* <page:basics> */
const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const pad = n => String(n).padStart(2, '0');
const ymd = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parseYmd = t => { const [y, m, d] = t.split('-').map(Number); return new Date(y, m - 1, d); };
/* </page:basics> */
/* <page:WD> */
const WD = ['日', '一', '二', '三', '四', '五', '六'];
/* </page:WD> */
/* <page:fmtNum> */
const fmtNum = n => { const v = Math.round((Number(n) || 0) * 100) / 100; return String(v); };
/* </page:fmtNum> */
/* <page:week> */
const mondayOf = d => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() - (x.getDay() + 6) % 7); return x; };
const addDays = (d, n) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); x.setDate(x.getDate() + n); return x; };
/* </page:week> */
/* <page:text> */
const str = v => v == null ? '' : String(v).trim();
const strList = v => Array.isArray(v) ? v.map(str).filter(Boolean) : str(v) ? str(v).split(/[,，、\n]/).map(str).filter(Boolean) : [];
const intOf = v => { const n = Number(v); return (v === '' || v == null || typeof v === 'boolean' || !Number.isInteger(n)) ? NaN : n; };
/* </page:text> */
/* <page:plainHow> */
function plainHow(text) {
  const REC = /[此這本該]筆紀錄|[這本此]次紀錄|原紀錄|原始紀錄|原本的紀錄|重量標示|未填入|總量\s*\d|個人最佳|個人紀錄|自己ベスト|この記録|personal (?:best|record)|easy\s*max|\bmax\b|\d\s*RM\b|\d+\s*[x×*＊]\s*\d+|\d{4}-\d{1,2}-\d{1,2}|\d+\s*(?:reps?|attempts?)\b/i;
  const bare = t => /\d/.test(t) && !t.replace(/[\d\s.,，、:：\/／x×*＊@%+\-–~～]|kg|公斤|lbs?|磅|下|組|秒|分鐘|reps?|sets?/gi, '');
  const cut = [];
  let t = str(text).replace(/\s*[（(]([^（()）]*)[)）]/g, (m, inner) => REC.test(inner) || bare(inner) ? (cut.push(m.trim()), '') : m);
  t = t.split(/(?<=[。！？!?；;\n]|\.\s)/).filter(x => !REC.test(x) || (cut.push(x.trim()), false)).join('').trim();
  return { text: t, cut };
}
/* </page:plainHow> */
/* <page:ytLink> */
const clockSec = v => { const t = String(v == null ? '' : v).trim().replace(/：/g, ':'); if (!t) return null; if (/^\d+$/.test(t)) return Number(t); const m = /^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/.exec(t); return !m ? NaN : m[3] != null ? Number(m[1]) * 3600 + Number(m[2]) * 60 + Number(m[3]) : Number(m[1]) * 60 + Number(m[2]); };
const ytWatch = (id, from) => `https://www.youtube.com/watch?v=${id}${from ? `&t=${from}s` : ''}`;
/* youtube.com/watch?v=…、youtu.be/…、/shorts/…、/embed/…、/live/…，或只有影片代號 → { id, from }（網址裡的 t= 是從哪裡開始）；不是一支影片的網址回 null */
function ytParse(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return { id: s, from: null };
  let u;
  try { u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : 'https://' + s); } catch (e) { return null; }
  if (!/^https?:$/.test(u.protocol)) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, ''), parts = u.pathname.split('/').filter(Boolean);
  let id = '';
  if (host === 'youtu.be') id = parts[0] || '';
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') id = parts[0] === 'watch' ? u.searchParams.get('v') || '' : ['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0]) ? parts[1] || '' : '';
  if (!/^[A-Za-z0-9_-]{11}$/.test(id)) return null;
  const t = u.searchParams.get('t') || u.searchParams.get('start') || (/(?:^|&)t=([^&]+)/.exec(u.hash.slice(1)) || [])[1] || '';
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
  const from = m ? Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0) : 0;
  return { id, from: from || null };
}
/* </page:ytLink> */
/* <page:rxText> */
function rxText(p, secF) {   // secF：畫面上秒數怎麼寫（secShowF）；沒給就照舊寫「90 秒」（給 AI、指令列的都是這樣）
  const per = p.durationSec != null ? (secF ? secF(p.durationSec) : `${p.durationSec} 秒`) : `${p.reps} 下`;
  let t = `${p.sets} 組 × ${p.perSide ? '每邊 ' : ''}${per}`;
  if (p.weightKg) t += `・${fmtNum(p.weightKg)} 公斤`;
  return t;
}
/* </page:rxText> */
/* <page:setsText> */
function setsText(item, secF) {   // secF 跟 rxText 一樣：有一組超過一分鐘，每一組都照 secF 寫（「1 分 30 秒、45 秒」）
  if (!item.sets.length) return item.actId ? '跟著影片做完了' : item.skipped ? '跳過' : '沒有做';
  const timed = item.planned ? item.planned.durationSec != null : null;   // 沒有課表的（Garmin 匯入的）：每一組自己記著是幾下還是幾秒，先寫幾下的、再寫幾秒的
  const sec = x => x.reps == null && x.durationSec != null, reps = item.sets.filter(x => !sec(x)).map(x => x.reps), secs = item.sets.filter(sec).map(x => x.durationSec);
  const tx = a => secF && a.some(v => v >= 60) ? a.map(secF).join('、') : a.join('、') + ' 秒';
  const vals = timed != null ? (timed ? tx(item.sets.map(x => x.durationSec)) : item.sets.map(x => x.reps).join('、') + ' 下') : [reps.length ? reps.join('、') + ' 下' : '', secs.length ? tx(secs) : ''].filter(Boolean).join('、');
  const ws = item.sets.map(x => x.weightKg || 0);
  const same = ws.every(w => w === ws[0]);
  const w = same ? (ws[0] ? `・${fmtNum(ws[0])} 公斤` : '') : `・${ws.map(fmtNum).join(' / ')} 公斤`;
  return `${item.sets.length} 組：${vals}${w}`;
}
/* </page:setsText> */
/* <page:logHasWork> */
const logHasWork = l => l.items.some(i => i.sets.length);
/* </page:logHasWork> */
/* <page:DAYS> */
const DAYS = { mon: '週一', tue: '週二', wed: '週三', thu: '週四', fri: '週五', sat: '週六', sun: '週日' };
/* </page:DAYS> */
/* <page:PROMPT_HEAD> */
const PROMPT_HEAD = `請幫我產生一份「一週運動課表」。你的回覆必須是「一個 JSON 物件」，放在 \`\`\`json 程式碼區塊裡；程式碼區塊後面只加一句話，提醒我這份課表是 AI 產生的，可能有錯、也可能不適合我，開始之前要先請教醫師、物理治療師或合格的教練。除此之外不要有其他文字。這份 JSON 會直接匯入「HomeGym家裡健身」網頁，所以格式必須完全符合以下規格（schema：workout-plan/v1）。

## 排課表的原則

- 先看運動的人的身體狀況（需求裡寫的，或對話裡提到的）。只要提到下面任何一項，notes 的第一句就寫「開始之前，請先給醫師或物理治療師看過這份課表」，並且排得保守（強度低、動作穩、可以扶椅子或牆）：心臟病或高血壓；胸悶、胸痛；頭暈、昏倒或站不穩；可能因為運動變嚴重的骨頭或關節問題；正在吃慢性病的藥；最近開過刀、跌倒或住院；醫師說過要有人看著才能運動；平常沒有運動習慣又有心臟血管、糖尿病或腎臟方面的病。
- 每個動作都要交代清楚：幾組、每組幾下或幾秒、組間休息多久；多費力用 weightKg 表示，沒有負重就在 note 寫做完該有多累（例如「做完還能再做兩三下」）。一週練幾次、哪幾天，用 sessions 和 day 表示。
- notes 裡要寫：下一週怎麼往上加（一次只加一點），以及什麼時候要停下來（胸悶、胸痛、頭暈、喘不過氣、關節劇痛）。
- 運動的人 65 歲以上、需求裡又沒有另外交代時：肌力和平衡都要排，時間夠再加輕鬆的心肺（走路、原地踏步）。大方向：肌力每週 2 到 3 天、每個動作 1 到 3 組、每組 8 到 12 下，從輕的開始慢慢加；平衡的動作慢慢加難度；心肺的強度是「有點喘但還能講話」。
- 這些都用下面規格裡現有的欄位來寫，不要另外加欄位。

## JSON 範例

\`\`\`json
{
  "schema": "workout-plan/v1",
  "title": "第 3 週：下肢肌力與平衡",
  "weekOf": "2026-12-07",
  "notes": "給運動者的整週提醒（選填）",
  "exercises": [
    {
      "id": "chair-sit-to-stand",
      "name": "椅子坐站",
      "bodyParts": ["大腿前側", "臀部"],
      "equipment": "穩固的椅子",
      "description": "坐在椅子前半部，雙腳踩穩，用腿的力量站起來，再慢慢坐回去。",
      "cues": ["膝蓋對準腳尖", "站起來時吐氣"]
    },
    {
      "id": "single-leg-stand",
      "name": "扶椅單腳站",
      "bodyParts": ["平衡"],
      "description": "一手輕扶椅背，把一隻腳抬離地面，保持身體站直。"
    }
  ],
  "sessions": [
    {
      "title": "第一次：下肢肌力",
      "day": "mon",
      "items": [
        { "exerciseId": "chair-sit-to-stand", "sets": 3, "reps": 10, "weightKg": 0, "restSec": 60, "note": "這個動作本週的提醒（選填）" },
        { "exerciseId": "single-leg-stand", "sets": 2, "durationSec": 20, "perSide": true, "restSec": 30 }
      ]
    }
  ]
}
\`\`\`

## 欄位規則

最外層
- schema：固定寫 "workout-plan/v1"。
- title：課表名稱（必填）。
- weekOf：這一週的週一日期，格式 YYYY-MM-DD。
- notes：整週提醒（選填）。
- exercises：這份課表用到的「動作」定義（陣列）。
- sessions：這一週的每一次訓練（陣列，至少一個）。

exercises 裡的每個動作
- id：動作的固定代號（必填）。只能用英文小寫、數字和連字號，例如 "chair-sit-to-stand"。同一個動作永遠用同一個 id —— 網頁靠 id 找出以前錄的影片筆記和訓練紀錄。
- name：動作的中文名稱（必填）。
- bodyParts：訓練部位（字串陣列），例如 ["大腿前側", "臀部"]。
- description：動作怎麼做。用高齡者看得懂的白話文，2 到 4 句。只寫每個人做都一樣的做法；不要寫某一次訓練的組數、重量、日期或成績（那些寫在 items，或記在紀錄裡）。
- cues：動作要點（字串陣列，選填），每點一句短句。
- equipment：需要的器材（選填）。

sessions 裡的每一次訓練
- title：這次訓練的名稱（必填），例如 "第一次：下肢肌力"。
- day：建議星期幾做（選填），只能是 mon / tue / wed / thu / fri / sat / sun。
- items：這次訓練要做的動作，依照順序排列（陣列，至少一個）。

items 裡的每個項目
- exerciseId：要做的動作 id（必填），必須是 exercises 裡定義過的 id，或下面「動作庫裡已有的動作」的 id。
- sets：組數（必填，1 到 20 的整數）。
- reps：每組做幾下（整數）。計時型的動作（例如單腳站、棒式）不要寫 reps，改寫 durationSec（每組幾秒）。reps 和 durationSec 二選一。
- perSide：左右兩邊各做一次時寫 true（選填）。
- weightKg：預設重量，單位公斤（選填）。徒手寫 0 或不寫。
- restSec：組間休息秒數（選填，不寫就是 60）。
- note：這個動作本週的提醒（選填）。

耐力課（跑步、騎車、游泳這類，選填）
- 這一次訓練是跑步、騎車這類的話，不寫 items，改寫 sport（running / cycling / walking / hiking / swimming / rowing / cardio / other）和 steps（依照順序的每一步）。
- 每一步：type（warmup 熱身 / interval 間歇 / recovery 恢復 / rest 休息 / cooldown 緩和）、durationSec（幾秒）或 distanceM（幾公尺）、note（這一步做什麼，例如「輕鬆跑」）；選填的 target 是目標：{ "type": "pace"（配速，寫 "5:30"，每公里）、"heartRate"、"power"、"speed"（公里／小時）或 "cadence", "min": …, "max": … }，只有一個數字就寫 "value"；跑步機的坡度寫 inclinePct（%）。
- 重複的幾步寫成 { "repeat": 5, "steps": [ … ] }，例如 { "repeat": 5, "steps": [{ "type": "interval", "durationSec": 300, "target": { "type": "speed", "value": 12.9 }, "inclinePct": 2, "note": "快跑" }, { "type": "recovery", "durationSec": 120, "note": "走路" }] }。

其他要求
- 所有數字都寫成數字，不要加單位或引號（寫 10，不要寫 "10 下"）。
- 不要加上規格以外的欄位，不要寫註解。
- 文字內容使用繁體中文。`;
/* </page:PROMPT_HEAD> */
/* <page:extractJson> */
function extractJson(text) {
  let t = String(text || '').trim();
  if (!t) throw new Error('內容是空的。請貼上 AI 產生的課表，或選擇 .json 檔案。');
  const fence = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence) t = fence[1].trim();
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a === -1 || b <= a) throw new Error('找不到 JSON 內容（應該以 { 開頭、以 } 結尾）。');
  t = t.slice(a, b + 1);
  try { return JSON.parse(t); } catch (e1) {
    try { return JSON.parse(t.replace(/[“”]/g, '"').replace(/,\s*([}\]])/g, '$1')); } catch (e2) { throw new Error('JSON 語法有錯：' + e1.message); }
  }
}
/* </page:extractJson> */
/* <page:normId> */
const normId = v => str(v).toLowerCase().replace(/\s+/g, '-');
/* </page:normId> */
/* <page:steps> */
const STEP_TYPES = ['warmup', 'interval', 'recovery', 'rest', 'cooldown', 'other'];
const STEP_TARGETS = { pace: [60, 3600], heartRate: [30, 240], power: [0, 3000], speed: [0.5, 120], cadence: [0, 300] };
const ENDURANCE_SPORTS = ['running', 'cycling', 'walking', 'hiking', 'swimming', 'rowing', 'cardio', 'other'];
function validateSteps(raw, p, err, warn) {
  const out = [];
  let n = 0;
  const paceSec = v => { if (typeof v === 'number') return v; const m = /^(\d{1,2}):(\d{2})$/.exec(str(v)); return m ? +m[1] * 60 + +m[2] : Number(v); };
  const one = (st, q) => {
    if (!st || typeof st !== 'object' || Array.isArray(st)) { err(q, '必須是物件'); return null; }
    const type = STEP_TYPES.includes(str(st.type)) ? str(st.type) : 'other';
    if (st.type != null && str(st.type) && type !== str(st.type)) warn(`${q}.type "${st.type}" 看不懂（要用 ${STEP_TYPES.join('/')}），先當成 other。`);
    const dur = st.durationSec == null || st.durationSec === '' ? null : intOf(st.durationSec);
    const dist = st.distanceM == null || st.distanceM === '' ? null : Number(st.distanceM);
    if (dur != null && !(dur >= 1 && dur <= 36000)) err(`${q}.durationSec`, '必須是 1 到 36000 的整數（秒）');
    if (dist != null && !(dist >= 1 && dist <= 300000)) err(`${q}.distanceM`, '必須是 1 到 300000 的數字（公尺）');
    if (dur != null && dist != null) warn(`${q} 同時寫了 durationSec 和 distanceM，會以 durationSec（計時）為準。`);
    let target = null;
    if (st.target != null && st.target !== '') {
      const t = st.target, tt = t && typeof t === 'object' && !Array.isArray(t) ? str(t.type) : '';
      if (!STEP_TARGETS[tt]) err(`${q}.target.type`, `要用 ${Object.keys(STEP_TARGETS).join('/')}`);
      else {
        const conv = tt === 'pace' ? paceSec : Number, lo = conv(t.min != null ? t.min : t.value), hi = conv(t.max != null ? t.max : t.value), [a, b] = STEP_TARGETS[tt];
        if (!(lo >= a && lo <= b && hi >= a && hi <= b && lo <= hi)) err(`${q}.target`, tt === 'pace' ? `配速的 min、max（或 value）寫 "5:30" 或秒數（每公里），必須在 ${a} 到 ${b} 秒之間，min 不能比 max 大` : `min、max（或 value）必須在 ${a} 到 ${b} 之間，min 不能比 max 大`);
        else target = { type: tt, min: Math.round(lo * 10) / 10, max: Math.round(hi * 10) / 10 };
      }
    }
    const inc = st.inclinePct == null || st.inclinePct === '' ? null : Number(st.inclinePct);
    if (inc != null && !(inc >= -30 && inc <= 40)) err(`${q}.inclinePct`, '必須是 -30 到 40 的數字（坡度 %）');
    n++;
    return { type, durationSec: dur != null ? dur : null, distanceM: dur == null && dist != null ? dist : null, target, inclinePct: inc, note: str(st.note) };
  };
  if (!Array.isArray(raw) || !raw.length) { err(p, '必填，至少要有一步'); return out; }
  raw.forEach((st, i) => {
    const q = `${p}[${i}]`;
    if (st && typeof st === 'object' && !Array.isArray(st) && (st.repeat != null || Array.isArray(st.steps))) {
      const r = intOf(st.repeat);
      if (!(r >= 2 && r <= 50)) err(`${q}.repeat`, '必須是 2 到 50 的整數');
      if (!Array.isArray(st.steps) || !st.steps.length) { err(`${q}.steps`, '必填，至少要有一步'); return; }
      const inner = st.steps.map((x, j) => x && typeof x === 'object' && (x.repeat != null || Array.isArray(x.steps)) ? (err(`${q}.steps[${j}]`, '重複裡面不能再包重複'), null) : one(x, `${q}.steps[${j}]`)).filter(Boolean);
      out.push({ repeat: r, steps: inner });
    } else { const x = one(st, q); if (x) out.push(x); }
  });
  if (n > 60) err(p, '最多 60 步');
  return out;
}
/* </page:steps> */
/* <page:stepsTotal> */
const stepsTotal = steps => (steps || []).reduce((a, s) => { const k = s.repeat ? s.repeat : 1; for (const x of s.repeat ? s.steps : [s]) { a.sec += k * (x.durationSec || 0); a.m += k * (x.distanceM || 0); } return a; }, { sec: 0, m: 0 });
/* </page:stepsTotal> */
/* <page:validatePlan> */
function validatePlan(raw) {
  const errors = [], warnings = [];
  const err = (path, msg) => { errors.push(`${path}：${msg}`); };
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return { errors: ['最外層必須是一個 JSON 物件（用 { } 包起來）'], warnings };
  if (raw.schema !== APP.schema) warnings.push(`schema 應該是 "${APP.schema}"（目前是 ${JSON.stringify(raw.schema)}），仍會照這個格式檢查。`);
  const title = str(raw.title);
  if (!title) err('title', '必填，請寫課表名稱');
  let weekOf = str(raw.weekOf);
  if (weekOf && (!/^\d{4}-\d{2}-\d{2}$/.test(weekOf) || isNaN(parseYmd(weekOf)))) { err('weekOf', `"${weekOf}" 不是 YYYY-MM-DD 格式的日期`); }
  if (!weekOf) { weekOf = ymd(mondayOf(new Date())); warnings.push(`沒有寫 weekOf，先當作本週（${weekOf}）。`); }

  const defs = new Map(), idMap = new Map();
  if (raw.exercises != null && !Array.isArray(raw.exercises)) err('exercises', '必須是陣列');
  (Array.isArray(raw.exercises) ? raw.exercises : []).forEach((e, i) => {
    const p = `exercises[${i}]`;
    if (!e || typeof e !== 'object' || Array.isArray(e)) { err(p, '必須是物件'); return; }
    const id = normId(e.id);
    if (!id) { err(`${p}.id`, '必填，例如 "chair-sit-to-stand"'); return; }
    if (!/^[a-z0-9][a-z0-9_-]*$/.test(id)) { err(`${p}.id`, `"${e.id}" 只能用英文小寫、數字、連字號`); return; }
    if (defs.has(id)) { err(`${p}.id`, `"${id}" 重複定義了`); return; }
    const existing = S.exercises.get(id);
    const name = str(e.name) || (existing ? existing.name : '');
    if (!name) { err(`${p}.name`, '必填，請寫動作名稱'); return; }
    /* youtube：示範影片（網址，或 { url 或 id, title, from, to }）；followAs：這一項是「跟著影片做」的那支影片，做完算成哪一種（hiit、yoga、stretch、other） */
    let yt = null;
    if (e.youtube != null && e.youtube !== '') {
      const y = typeof e.youtube === 'object' && !Array.isArray(e.youtube) ? e.youtube : { url: e.youtube }, q = ytParse(y.id != null ? y.id : y.url);
      const from = intOf(y.from) > 0 ? intOf(y.from) : q && q.from, to = intOf(y.to);
      if (!q) warnings.push(`${p}.youtube 不是一支 YouTube 影片的網址，先忽略。`);
      else yt = { id: q.id, ...(str(y.title) ? { title: str(y.title) } : {}), ...(from ? { from } : {}), ...(to > (from || 0) ? { to } : {}) };
    }
    const followAs = ['hiit', 'yoga', 'stretch', 'other'].includes(str(e.followAs)) && yt ? str(e.followAs) : '';
    if (followAs && yt) { delete yt.from; delete yt.to; }
    /* 說明、要點裡某一次訓練的成績不收（plainHow）：只留怎麼做 */
    const how = plainHow(e.description), cueHow = strList(e.cues).map(plainHow), cut = [...how.cut, ...cueHow.flatMap(c => c.cut)];
    if (cut.length) warnings.push(`${p}（${name}）的說明只寫怎麼做：某一次訓練的組數、重量、成績（${cut.join('、')}）沒有存進去，請記在紀錄或筆記裡。`);
    defs.set(id, { id, name, bodyParts: strList(e.bodyParts != null ? e.bodyParts : e.bodyPart), description: how.text, cues: cueHow.map(c => c.text).filter(Boolean), equipment: str(e.equipment), catalogId: str(e.catalogId), ...(yt ? { yt } : {}), ...(followAs ? { follow: { as: followAs } } : {}) });
  });
  for (const d of defs.values()) {
    if (S.exercises.has(d.id)) { idMap.set(d.id, d.id); continue; }
    const same = [...S.exercises.values()].find(x => x.name === d.name);
    if (same) { idMap.set(d.id, same.id); warnings.push(`「${d.name}」（${d.id}）和動作庫裡的 ${same.id} 同名，會當成同一個動作，沿用原本的影片筆記。`); }
    else idMap.set(d.id, d.id);
  }

  const sessions = [];
  if (!Array.isArray(raw.sessions) || !raw.sessions.length) err('sessions', '必填，至少要有一次訓練');
  else raw.sessions.forEach((se, si) => {
    const p = `sessions[${si}]`;
    if (!se || typeof se !== 'object' || Array.isArray(se)) { err(p, '必須是物件'); return; }
    let day = str(se.day).toLowerCase().slice(0, 3);
    if (day && !DAYS[day]) { warnings.push(`${p}.day "${se.day}" 看不懂（要用 mon/tue/wed/thu/fri/sat/sun），先忽略。`); day = ''; }
    if (se.steps != null || (se.sport != null && !Array.isArray(se.items))) {   // 耐力課：用步驟描述，不列動作
      const sport = ENDURANCE_SPORTS.includes(str(se.sport)) ? str(se.sport) : 'other';
      if (str(se.sport) && sport !== str(se.sport)) warnings.push(`${p}.sport "${se.sport}" 看不懂（要用 ${ENDURANCE_SPORTS.join('/')}），先當成 other。`);
      if (Array.isArray(se.items) && se.items.length) warnings.push(`${p} 有 steps，items 先忽略（一次訓練是重訓或耐力課，只能選一種）。`);
      const steps = validateSteps(se.steps, `${p}.steps`, err, w => warnings.push(w));
      sessions.push({ id: 's' + (si + 1), title: str(se.title) || `第 ${si + 1} 次訓練`, day, sport, steps, items: [] });
      return;
    }
    if (!Array.isArray(se.items) || !se.items.length) { err(`${p}.items`, '必填，至少要有一個動作'); return; }
    const items = [];
    se.items.forEach((it, ii) => {
      const q = `${p}.items[${ii}]`;
      if (!it || typeof it !== 'object' || Array.isArray(it)) { err(q, '必須是物件'); return; }
      const rid = normId(it.exerciseId != null ? it.exerciseId : it.id);
      if (!rid) { err(`${q}.exerciseId`, '必填'); return; }
      const exId = idMap.get(rid) || (S.exercises.has(rid) ? rid : null);
      if (!exId) { err(`${q}.exerciseId`, `找不到動作 "${rid}"。請在 exercises 裡定義它（id、name、bodyParts、description）。`); return; }
      const sets = intOf(it.sets);
      if (!(sets >= 1 && sets <= 20)) err(`${q}.sets`, '必須是 1 到 20 的整數');
      const reps = it.reps == null || it.reps === '' ? null : intOf(it.reps);
      const dur = it.durationSec == null || it.durationSec === '' ? null : intOf(it.durationSec);
      if (reps == null && dur == null) err(q, 'reps（每組幾下）和 durationSec（每組幾秒）至少要寫一個');
      if (reps != null && !(reps >= 1 && reps <= 500)) err(`${q}.reps`, '必須是 1 到 500 的整數（只寫數字，不要加「下」）');
      if (dur != null && !(dur >= 1 && dur <= 3600)) err(`${q}.durationSec`, '必須是 1 到 3600 的整數（秒）');
      if (reps != null && dur != null) warnings.push(`${q} 同時寫了 reps 和 durationSec，會以 durationSec（計時）為準。`);
      const w = it.weightKg == null || it.weightKg === '' ? null : Number(it.weightKg);
      if (w != null && !(w >= 0 && w <= 500)) err(`${q}.weightKg`, '必須是 0 到 500 的數字（公斤，只寫數字）');
      const rest = it.restSec == null || it.restSec === '' ? 60 : intOf(it.restSec);
      if (!(rest >= 0 && rest <= 900)) err(`${q}.restSec`, '必須是 0 到 900 的整數（秒）');
      items.push({ exerciseId: exId, sets, reps: dur != null ? null : reps, durationSec: dur, perSide: it.perSide === true || it.perSide === 'true', weightKg: w, restSec: rest, note: str(it.note) });
    });
    sessions.push({ id: 's' + (si + 1), title: str(se.title) || `第 ${si + 1} 次訓練`, day, items });
  });
  return { errors, warnings, defs, idMap, plan: { title, weekOf, notes: str(raw.notes), sessions } };
}
/* </page:validatePlan> */
/* <page:commitPlanImport> */
function commitPlanImport(v, { overwriteDefs = false, keepHow = false } = {}) {
  /* keepHow：教練指派的課表不換掉學生已經有的說明、要點、器材（空的才填）；「怎麼做」看的是系統講解 */
  const over = k => overwriteDefs && !(keepHow && (k === 'description' || k === 'equipment' || k === 'cues'));
  for (const d of v.defs.values()) {
    const id = v.idMap.get(d.id);
    const ex = S.exercises.get(id);
    if (!ex) {
      const n = { id, name: d.name, bodyParts: d.bodyParts, description: d.description, cues: d.cues, equipment: d.equipment, primaryVideoId: null, createdAt: nowISO() };
      if (d.catalogId) n.catalogId = d.catalogId;
      if (d.yt) n.yt = d.yt;
      if (d.follow) n.follow = d.follow;
      S.exercises.set(id, n); persist('exercises', n);
    } else {
      let changed = false;
      for (const k of ['name', 'description', 'equipment']) if (d[k] && (over(k) || !ex[k]) && ex[k] !== d[k]) { ex[k] = d[k]; changed = true; }
      for (const k of ['bodyParts', 'cues']) if (d[k].length && (over(k) || !(ex[k] && ex[k].length))) { ex[k] = d[k]; changed = true; }
      if (d.catalogId && (overwriteDefs || ex.catalogId == null) && ex.catalogId !== d.catalogId) { ex.catalogId = d.catalogId; changed = true; }
      if (d.yt && (overwriteDefs || !ex.yt) && JSON.stringify(ex.yt) !== JSON.stringify(d.yt)) { ex.yt = d.yt; changed = true; }
      if (d.follow && !ex.follow) { ex.follow = d.follow; changed = true; }
      if (changed) persist('exercises', ex);
    }
  }
  const dup = [...S.plans.values()].find(p => p.title === v.plan.title && p.weekOf === v.plan.weekOf);
  const plan = { id: dup ? dup.id : uid('plan'), ...v.plan, importedAt: nowISO() };
  S.plans.set(plan.id, plan); persist('plans', plan);
  S.settings.activePlanId = plan.id; saveSettings();
  return plan;
}
/* </page:commitPlanImport> */
/* <page:planToJson> */
function planToJson(plan) {
  const ids = [...new Set(plan.sessions.flatMap(se => se.items.map(i => i.exerciseId)))];
  const clean = o => Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '' && v !== false && !(Array.isArray(v) && !v.length)));
  return {
    schema: APP.schema, title: plan.title, weekOf: plan.weekOf, ...(plan.notes ? { notes: plan.notes } : {}),
    exercises: ids.map(id => S.exercises.get(id)).filter(Boolean).map(e => clean({ id: e.id, name: e.name, bodyParts: e.bodyParts, equipment: e.equipment, description: e.description, cues: e.cues, catalogId: e.catalogId,
      youtube: e.yt && e.yt.id ? clean({ url: ytWatch(e.yt.id), title: e.yt.title, from: e.yt.from, to: e.yt.to }) : null, followAs: e.follow && e.follow.as })),
    sessions: plan.sessions.map(se => clean({ title: se.title, day: se.day, sport: se.sport, steps: Array.isArray(se.steps) ? se.steps.map(s => s.repeat ? { repeat: s.repeat, steps: s.steps.map(clean) } : clean(s)) : null, items: se.items.map(i => clean({ exerciseId: i.exerciseId, sets: i.sets, reps: i.reps, durationSec: i.durationSec, perSide: i.perSide, weightKg: i.weightKg, restSec: i.restSec, note: i.note })) })),
  };
}
/* </page:planToJson> */
/* <page:planMark> */
const asgHash = t => { let a = 0, b = 0; for (let i = 0; i < t.length; i++) { a = (a * 31 + t.charCodeAt(i)) | 0; b = (b * 131 + t.charCodeAt(t.length - 1 - i)) | 0; } return (a >>> 0).toString(36) + (b >>> 0).toString(36); };
/* 一份課表內容的記號（名稱、提醒、每一次訓練的動作和數字）。指派的時候跟著送，學生那一份記著（from.sig）；教練之後改了自己這一份，記號就不一樣，看得出學生那邊還是舊的。
   動作照名稱算：兩邊動作庫的代號不一樣。cli/lib/plan-format.mjs 抄過去 */
const planMark = p => asgHash(JSON.stringify([p.title, p.notes || '', p.sessions.map(se => [se.title, se.day || '', Array.isArray(se.steps) ? [se.sport || '', se.steps]
  : se.items.map(i => [(S.exercises.get(i.exerciseId) || { name: i.exerciseId }).name, i.sets, i.reps, i.durationSec, !!i.perSide, i.weightKg || 0, i.restSec, i.note || ''])])]));
/* </page:planMark> */
/* <page:estMinutes> */
function estMinutes(sess) {
  if (Array.isArray(sess.steps)) { const t = stepsTotal(sess.steps).sec; return t ? Math.max(1, Math.round(t / 60)) : 0; }   // 耐力課：照步驟寫的時間加起來（只寫距離的不算）
  let sec = 0;
  for (const it of sess.items) {
    const side = it.perSide ? 2 : 1;
    const work = it.durationSec != null ? it.durationSec * side : (it.reps || 0) * 4 * side;
    sec += it.sets * work + Math.max(0, it.sets - 1) * it.restSec + 90;
  }
  return Math.max(5, Math.round(sec / 60 / 5) * 5);
}
/* </page:estMinutes> */
/* <page:planGaps> */
function planGaps(plan, exOf) {
  const ses = plan && Array.isArray(plan.sessions) ? plan.sessions : [], out = [];
  const add = (key, label, text, fix, at) => out.push({ key, label, text, fix, at });
  const kind = e => {
    if (e && e.follow) return ({ hiit: 'cardio', yoga: 'flex', stretch: 'flex' })[e.follow.as] || 'other';   // 跟著影片做：照做完算成哪一種，不算肌力
    const t = [e ? e.name : '', ...(e && Array.isArray(e.bodyParts) ? e.bodyParts : [])].join(' ');
    if (/平衡|單腳|單腿|一字步|腳跟接腳尖|balance/i.test(t)) return 'bal';
    if (/心肺|有氧|走路|健走|快走|散步|踏步|腳踏車|騎車|飛輪|跑步|慢跑|游泳|跳舞|cardio|walk/i.test(t)) return 'cardio';
    if (/伸展|拉筋|柔軟|呼吸|放鬆|stretch/i.test(t)) return 'flex';
    return 'str';
  };
  const all = ses.flatMap((se, si) => (Array.isArray(se.items) ? se.items : []).map((it, ii) => { const e = exOf(it.exerciseId); return { it, si, ii, k: kind(e), nm: e && e.name ? e.name : it.exerciseId }; }));
  const lift = all.filter(x => x.k === 'str'), once = list => { const seen = new Set(); return list.filter(([x, t]) => !seen.has(x.it.exerciseId + '|' + t) && seen.add(x.it.exerciseId + '|' + t)); };
  const more = n => n > 1 ? `（還有 ${n - 1} 個動作）` : '';
  const endu = ses.some(se => Array.isArray(se.steps) && se.steps.length);   // 有耐力課（跑步、騎車……）
  if (!all.length) { if (!endu) add('what', '做什麼', '還沒有動作', '加入動作', { field: 'add', session: 0 }); }
  else {
    const miss = [lift.length ? '' : '肌力', all.some(x => x.k === 'bal') ? '' : '平衡'].filter(Boolean);
    if (miss.length) add('what', '做什麼', `沒有${miss.join('和')}動作`, miss.length > 1 ? '加動作' : `加${miss[0]}動作`, { field: 'add', session: 0 });
  }
  const dose = once(lift.flatMap(x => [
    x.it.reps > 15 ? [x, `${x.nm}一組${x.it.perSide ? '每邊' : ''} ${x.it.reps} 下，超過 15 下`] : null,
    x.it.sets > 3 ? [x, `${x.nm}排了 ${x.it.sets} 組，超過 3 組`] : null].filter(Boolean)));
  if (dose.length) add('dose', '每次多久', dose[0][1] + more(dose.length), '調整', { field: 'item', session: dose[0][0].si, item: dose[0][0].ii });
  const noDay = ses.findIndex(se => !se.day && ((Array.isArray(se.items) && se.items.length) || (Array.isArray(se.steps) && se.steps.length)));
  const strSes = [...new Set(lift.map(x => x.si))], strDays = new Set(strSes.map(si => ses[si].day));
  if (noDay >= 0) add('freq', '多久練一次', `「${ses[noDay].title}」還沒排星期幾`, '排星期幾', { field: 'day', session: noDay });
  else if (lift.length && strDays.size < 2) add('freq', '多久練一次', `一週只排了 ${strDays.size} 天肌力（建議 2–3 天）`, '再排一天', strSes.length > 1 ? { field: 'day', session: strSes[1] } : { field: 'addSession' });
  const load = once(lift.filter(x => !(Number(x.it.weightKg) > 0) && !String(x.it.note || '').trim()).map(x => [x, '']));
  if (load.length) add('load', '多費力', load.length > 1 ? `${load.length} 個動作都沒寫用多重，或做完該有多累` : `${load[0][0].nm}沒寫用多重，或做完該有多累`, '調整', { field: 'item', session: load[0][0].si, item: load[0][0].ii });
  const long = ses.map((se, si) => [si, Array.isArray(se.items) && se.items.length ? estMinutes(se) : 0]).filter(([, m]) => m > 60);
  if (long.length) add('total', '總共多少', `「${ses[long[0][0]].title}」大約 ${long[0][1]} 分鐘，超過 60 分鐘`, '調整', { field: 'session', session: long[0][0] });
  if (!/往上加|增加|加到|加重|加難度|多加|再加|加\s*\d|多做|進階|下一?週|progress|increase/i.test(String(plan && plan.notes || '')))
    add('prog', '怎麼往上加', '沒寫什麼時候加、一次加多少', '寫在整週的提醒', { field: 'notes' });
  return out;
}
/* </page:planGaps> */
/* <page:days> */
const DAY_KEYS = ['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'];
const isYmd = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !isNaN(parseYmd(v));
const dayKeyOf = date => DAY_KEYS[(parseYmd(date).getDay() + 6) % 7];
const sessOf = (plan, sid) => (plan && plan.sessions.find(x => x.id === sid)) || null;
/* </page:days> */
/* <page:assignTraining> */
function assignTraining(date, plan, sess) { S.schedule.set(date, { planId: plan.id, sessionId: sess.id }); saveSchedule(); }
/* </page:assignTraining> */
/* <page:sessFor> */
const sessFor = (plan, date) => plan.sessions.find(se => se.day === dayKeyOf(date)) || null;
/* </page:sessFor> */
/* <page:addPastLog> */
function addPastLog(plan, sess, date) {
  const at = new Date(parseYmd(date).getTime() + 12 * 3600 * 1000).toISOString();
  const log = {
    id: uid('log'), planId: plan.id, sessionId: sess.id, planTitle: plan.title, sessionTitle: sess.title,
    date, startedAt: at, endedAt: at, status: 'done', note: '', cursor: 0, backfilled: true,
    items: sess.items.map(it => {
      const ex = S.exercises.get(it.exerciseId);
      return {
        exerciseId: it.exerciseId, name: ex ? ex.name : it.exerciseId, bodyParts: ex ? ex.bodyParts.slice() : [],
        planned: { sets: it.sets, reps: it.reps, durationSec: it.durationSec, perSide: !!it.perSide, weightKg: it.weightKg, restSec: it.restSec, note: it.note || '' },
        phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false,
        sets: Array.from({ length: it.sets }, () => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: it.durationSec != null ? null : it.reps, durationSec: it.durationSec != null ? it.durationSec : null, weightKg: it.weightKg || 0 })),
        note: '', videoIds: [],
      };
    }),
  };
  S.logs.set(log.id, log); persist('logs', log);
  return log;
}
/* </page:addPastLog> */

/* ---------- 給指令列工具用的 ---------- */
const SCHEMA = APP.schema;

/* 檢查一份課表（workout-plan/v1）。exercises：這個人動作庫裡已有的動作（id → 動作）。
   回傳 { errors, warnings, defs, idMap, plan }；errors 有東西就不能匯入 */
function validatePlanWith(raw, exercises) {
  S.exercises = toMap(exercises);
  try { return validatePlan(raw); } finally { clear(); }
}

/* 通過檢查的課表要寫哪些資料（跟網頁匯入時一樣）：
   plan 整份課表；exercisesNew 要新增的動作；exercisesChanged 內容有補上或換掉的動作；replaced 被這一份取代的舊課表（沒有就是 null）。
   同名而且同一週的課表會沿用原本的 id（等於更新那一份）。給進來的資料不會被改到 */
function planWrites(v, { exercises, plans = [], now = new Date(), overwriteDefs = false } = {}) {
  if (!v || !v.plan || !(v.defs instanceof Map) || !(v.idMap instanceof Map)) throw new Error('要先用 validatePlan 檢查過');
  if (v.errors && v.errors.length) throw new Error('這份課表沒有通過檢查，不能寫入：' + v.errors[0]);
  const before = toMap(exercises);
  S.exercises = new Map([...before].map(([id, e]) => [id, { ...e }]));
  S.plans = new Map(toMap(plans)); S.settings = {}; SINK = []; NOW = now;
  try {
    const replaced = [...S.plans.values()].find(p => p.title === v.plan.title && p.weekOf === v.plan.weekOf) || null;
    const plan = commitPlanImport(v, { overwriteDefs });
    const ex = new Map(SINK.filter(([st]) => st === 'exercises').map(([, r]) => [r.id, r]));
    return { plan, exercisesNew: [...ex.values()].filter(r => !before.has(r.id)), exercisesChanged: [...ex.values()].filter(r => before.has(r.id)), replaced };
  } finally { clear(); }
}

/* 把課表排到日子上。schedule：現在排好的（{ 'YYYY-MM-DD': { planId, sessionId } }）；days：[[日期, 第幾次訓練（從 0 算）], …]。
   回傳新的 schedule（整份）、排進去的 [[日期, 那一次訓練的名稱]]、沒排的 [[日期, 原因]]。
   哪些日子不排，跟網頁收下教練指派的課表時一樣：不存在的日期、過去的日子、課表沒有的那一次、那一天已經做完訓練 */
function scheduleWrites(schedule, plan, days, { today = ymd(new Date()), logs = [] } = {}) {
  const sets = [], map = new Map(Object.entries(schedule || {})), put = map.set.bind(map);
  map.set = (date, e) => { sets.push([date, e.sessionId]); return put(date, e); };
  S.schedule = map; S.logs = new Map(toList(logs).entries());
  const raw = { days };
  try {
/* <page:inboxDays> */
        for (const e of Array.isArray(raw.days) ? raw.days.slice(0, 60) : []) {
          const date = Array.isArray(e) ? e[0] : null, se = Array.isArray(e) ? plan.sessions[e[1]] : null;
          if (!isYmd(date) || ymd(parseYmd(date)) !== date || date < today || !se) continue;   // 不存在的日期（例如 13 月）、過去的日子、沒有的那一次：不排
          if ([...S.logs.values()].some(l => l.date === date && l.status === 'done' && logHasWork(l))) continue;   // 那一天已經做完了：不動
          assignTraining(date, plan, se);
        }
/* </page:inboxDays> */
    const why = (e, i) => i >= 60 ? '一次最多排 60 天' : !Array.isArray(e) || !isYmd(e[0]) ? '不是 YYYY-MM-DD 的日期' : ymd(parseYmd(e[0])) !== e[0] ? '沒有這一天'
      : e[0] < today ? '已經過去的日子' : !plan.sessions[e[1]] ? '課表裡沒有這一次訓練' : '那一天已經做完訓練了';
    const scheduled = new Map(), skipped = [];
    let j = 0;
    (Array.isArray(days) ? days : []).forEach((e, i) => {
      const se = Array.isArray(e) ? plan.sessions[e[1]] : null;
      if (j < sets.length && se && sets[j][0] === e[0] && sets[j][1] === se.id) { j++; scheduled.delete(e[0]); scheduled.set(e[0], se.title); }
      else skipped.push([Array.isArray(e) ? e[0] : e, why(e, i)]);
    });
    return { schedule: Object.fromEntries(map), scheduled: [...scheduled], skipped };
  } finally { clear(); }
}

/* 一份課表轉回 workout-plan/v1 的 JSON（帶著它用到的動作） */
/* 一份課表還缺什麼（網頁的 planGaps，M15）：只提醒、不擋存檔。exercises 可以是 Map、陣列、{ id: 動作 } 或 id → 動作 的函式。
   回傳 [{ key, label, text }]（網頁畫畫面用的 fix、at 不給） */
function planGapsWith(plan, exercises) {
  const lib = typeof exercises === 'function' ? null : toMap(exercises);
  return planGaps(plan, lib ? id => lib.get(id) : exercises).map(({ key, label, text }) => ({ key, label, text }));
}
function planToJsonWith(plan, exercises) {
  S.exercises = toMap(exercises);
  try { return planToJson(plan); } finally { clear(); }
}
/* 一份課表內容的記號：教練指派的時候跟著送，之後改了課表，網頁看得出學生那邊還是舊的 */
function planMarkWith(plan, exercises) {
  S.exercises = toMap(exercises);
  try { return planMark(plan); } finally { clear(); }
}

/* 紀錄的名稱：沒有課表的（Garmin 匯入的）是「活動名稱（Garmin）」（跟網頁的 logTitle 一樣） */
const logTitle = l => !l.planId && l.planTitle && l.sessionTitle && l.planTitle !== l.sessionTitle ? `${l.planTitle}（${l.sessionTitle}）` : l.sessionTitle;
/* 一筆訓練紀錄寫成文字（跟網頁「給 AI 的提示詞」裡的寫法一樣） */
function logText(l) {
/* <page:promptLog> */
      const head = `- ${l.date}（週${WD[parseYmd(l.date).getDay()]}）${logTitle(l)}`;
      const rows = l.items.map(it => `  - ${it.exerciseId} ${it.name}：${it.planned ? `計畫 ${rxText(it.planned)}；` : ''}實際 ${setsText(it)}${it.note ? `；筆記：${it.note.replace(/\s+/g, ' ')}` : ''}`);
      return [head, ...rows, l.note ? `  - 整體筆記：${l.note.replace(/\s+/g, ' ')}` : null].filter(Boolean).join('\n');
/* </page:promptLog> */
}

/* 給 AI 的提示詞：格式說明＋動作庫裡已有的動作＋最近 days 天的訓練紀錄。
   跟網頁「給 AI 的提示詞（附上最近的紀錄）」一樣，只少了最後「我的需求」那一張表（那是網頁設定裡的內容） */
function promptText({ exercises, logs = [], days = 14, today = ymd(new Date()) } = {}) {
  S.exercises = toMap(exercises);
  try {
/* <page:promptLib> */
  let t = PROMPT_HEAD;
  const lib = [...S.exercises.values()].filter(e => !e.follow).sort((a, b) => a.name.localeCompare(b.name, 'zh-Hant'));
  if (lib.length) {
    t += '\n\n## 動作庫裡已有的動作\n\n同一個動作請沿用下面的 id（這樣才接得上以前的影片筆記）。沿用時，exercises 裡可以不必重複定義它；全新的動作才需要完整定義。\n\n';
    t += lib.map(e => `- ${e.id}｜${e.name}${e.bodyParts.length ? '｜' + e.bodyParts.join('、') : ''}`).join('\n');
  } else {
    t += '\n\n## 動作庫\n\n動作庫目前是空的，所有動作都要在 exercises 裡完整定義。';
  }
/* </page:promptLib> */
    const since = ymd(addDays(parseYmd(today), -days));
    const recent = toList(logs).slice().sort((a, b) => String(b.startedAt || '').localeCompare(String(a.startedAt || ''))).filter(l => l.date >= since && logHasWork(l)).reverse();
    t += days === 14 ? '\n\n## 最近兩週的訓練紀錄（調整難度時請參考）\n\n' : `\n\n## 最近 ${days} 天的訓練紀錄（調整難度時請參考）\n\n`;
    t += recent.length ? recent.map(logText).join('\n') : days === 14 ? '（這兩週還沒有訓練紀錄）' : `（這 ${days} 天還沒有訓練紀錄）`;
    return t;
  } finally { clear(); }
}

/* 補記：以前做過、但沒有用網頁記錄的訓練。days：[[日期, 第幾次訓練（從 0 算）], …]；logs：這個人現有的紀錄。
   回傳要寫的紀錄（整筆，跟網頁「新增為訓練紀錄」做出來的一樣）、補記了的 [[日期, 那一次訓練的名稱]]、沒補的 [[日期, 原因]]。
   不補的：不存在的日期、還沒到的日子、課表沒有的那一次、那一次沒有動作、同一份課表的同一次訓練在那一天已經有紀錄（網頁自動補記時的規則） */
function pastLogWrites(plan, days, { exercises, logs = [], today = ymd(new Date()), now = new Date() } = {}) {
  S.exercises = toMap(exercises); S.logs = new Map(); SINK = []; NOW = now;
  const have = new Set(toList(logs).filter(l => l && l.planId === plan.id).map(l => `${l.sessionId}|${l.date}`));
  const out = [], recorded = [], skipped = [];
  try {
    (Array.isArray(days) ? days : []).forEach((e, i) => {
      const date = Array.isArray(e) ? e[0] : e, se = Array.isArray(e) ? plan.sessions[e[1]] : null;
      const why = i >= 60 ? '一次最多補記 60 天' : !Array.isArray(e) || !isYmd(date) ? '不是 YYYY-MM-DD 的日期' : ymd(parseYmd(date)) !== date ? '沒有這一天'
        : date > today ? '還沒到的日子' : !se ? '課表裡沒有這一次訓練' : Array.isArray(se.steps) ? '這一次是耐力課：做完了記成活動（add_activities），那一天就會打勾' : !(se.items && se.items.length) ? '這一次訓練還沒有動作' : have.has(`${se.id}|${date}`) ? '這一天已經記過這一次訓練了' : '';
      if (why) { skipped.push([date, why]); return; }
      have.add(`${se.id}|${date}`);
      out.push(addPastLog(plan, se, date)); recorded.push([date, se.title]);
    });
    return { logs: out, recorded, skipped };
  } finally { clear(); }
}

/* 以前的訓練直接存成紀錄，不經過課表：planId、每個動作的 planned 都是 null（跟網頁「新增紀錄」選「不照課表」、Garmin 匯入的一樣）。
   list：[{ date, title, note, items: [{ exerciseId, note, sets: [{ reps, durationSec, weightKg }] }] }]，已經檢查過的 */
function recordLogWrites(list, { exercises }) {
  const lib = toMap(exercises);
  return list.map(r => {
    const at = new Date(parseYmd(r.date).getTime() + 12 * 3600 * 1000).toISOString();
    return {
      id: uid('log'), planId: null, sessionId: null, planTitle: '', sessionTitle: r.title, date: r.date, startedAt: at, endedAt: at, status: 'done', note: r.note || '', cursor: 0, backfilled: true,
      items: r.items.map(it => {
        const ex = lib.get(it.exerciseId);
        return { exerciseId: it.exerciseId, name: ex ? ex.name : it.exerciseId, bodyParts: ex ? (ex.bodyParts || []).slice() : [], planned: null,
          phase: 'wrap', setStartedAt: null, restEndsAt: null, restTotal: 0, startedAt: at, endedAt: at, done: true, skipped: false,
          sets: it.sets.map(x => ({ startedAt: at, endedAt: at, elapsedSec: 0, reps: x.reps, durationSec: x.durationSec, weightKg: x.weightKg })), note: it.note || '', videoIds: [] };
      }),
    };
  });
}

export {
  SCHEMA, PROMPT_HEAD, extractJson, plainHow, validatePlanWith as validatePlan, planWrites, scheduleWrites, pastLogWrites, recordLogWrites, planToJsonWith as planToJson, planMarkWith as planMark, planGapsWith as planGaps, logText, promptText,
  // 順便給指令列工具用的小工具（都是網頁那一份）
  DAYS, ymd, parseYmd, isYmd, mondayOf, addDays, sessFor, rxText, setsText, logHasWork,
  // YouTube 的網址（示範影片、跟著影片做）
  ytParse, ytWatch, clockSec,
};

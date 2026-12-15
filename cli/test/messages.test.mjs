// 多國語言（D23）：指令列工具、伺服器、連接器送出去的訊息（cli/lib/i18n.mjs 的對照表），和網頁以外的頁面（隱私權政策、服務條款、說明、404）。
// 程式裡照舊寫中文；印出來、回給網頁、交給 AI 之前整句換成英文或日文。這裡檢查：
//   程式裡每一句錯誤訊息都查得到（新加一句沒加翻譯就會被抓到）、對照表本身沒寫錯、使用者寫的東西不會被改、
//   語言怎麼選、要問的八件事跟網頁的翻譯一樣、法律頁面每個語言都在而且互相連得到。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { tr, trDeep, pickLang, acceptLang, envLang, settingLang, MESSAGES, WORDS, hasMessage } from '../lib/i18n.mjs';
import { HELP_T } from '../lib/help-i18n.mjs';
import { validatePlan } from '../lib/plan-format.mjs';
import { validateActivities } from '../lib/activity-format.mjs';
import { INTAKE, INTAKE_T, langNote, intakeText } from '../../server/lib/tools.mjs';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const read = p => readFileSync(ROOT + p, 'utf8');
const HAN = /[㐀-鿿]/;
const holes = s => [...String(s).matchAll(/\{(\d)\}/g)].map(m => m[1]).sort().join(',');

/* ---------- 從程式裡把錯誤訊息找出來：fail(…)、err(…)、bad(…)、failed(…)、new Error(…)、errors.push(…)、warnings.push(…) 裡的中文字串 ---------- */
function balanced(src, start) {
  let depth = 0;
  for (let i = start; i < src.length; i++) {
    const c = src[i];
    if (c === "'" || c === '"') { i++; while (i < src.length && src[i] !== c) { if (src[i] === '\\') i++; i++; } continue; }
    if (c === '`') { i = skipTpl(src, i); continue; }
    if ('([{'.includes(c)) depth++;
    if (')]}'.includes(c)) { depth--; if (!depth) return i; }
  }
  return -1;
}
function skipTpl(src, i) {
  for (i++; i < src.length && src[i] !== '`'; i++) {
    if (src[i] === '\\') { i++; continue; }
    if (src[i] === '$' && src[i + 1] === '{') i = balanced(src, i + 1);
  }
  return i;
}
/** 一段程式裡的字串；樣板字串的 ${…} 換成 X（裡面的字串另外收） */
function literals(code, out) {
  for (let i = 0; i < code.length; i++) {
    const c = code[i];
    if (c === "'" || c === '"') { let j = i + 1, s = ''; while (j < code.length && code[j] !== c) { if (code[j] === '\\') { s += code[j + 1] === 'n' ? '\n' : code[j + 1]; j += 2; continue; } s += code[j++]; } out.push(s); i = j; continue; }
    if (c === '`') {
      let j = i + 1, s = '';
      while (j < code.length && code[j] !== '`') {
        if (code[j] === '\\') { s += code[j + 1] === 'n' ? '\n' : code[j + 1]; j += 2; continue; }
        if (code[j] === '$' && code[j + 1] === '{') { const k = balanced(code, j + 1); literals(code.slice(j + 2, k), out); s += 'X'; j = k + 1; continue; }
        s += code[j++];
      }
      out.push(s); i = j;
    }
  }
}
function messagesIn(src) {
  const out = [], re = /\b(fail|err|bad|failed|Error|push)\(/g;
  let m;
  while ((m = re.exec(src))) {
    const before = src.slice(Math.max(0, m.index - 12), m.index);
    if (m[1] === 'push' && !/(errors|warnings|warn)\.$/.test(before)) continue;
    if (m[1] === 'Error' && !/new $/.test(before)) continue;
    const open = m.index + m[0].length - 1, close = balanced(src, open);
    if (close < 0) continue;
    const lits = []; literals(src.slice(open + 1, close), lits);
    for (const s of lits) if (HAN.test(s)) out.push(s);
  }
  return [...new Set(out)];
}
const SOURCES = [
  ...readdirSync(ROOT + 'cli/lib').filter(f => f.endsWith('.mjs') && !/i18n/.test(f)).map(f => 'cli/lib/' + f),
  ...readdirSync(ROOT + 'server/lib').filter(f => f.endsWith('.mjs')).map(f => 'server/lib/' + f),
  'cli/home-gym.mjs',
];
/* 找出來但不用（或不能直接）查表的：只寫進伺服器紀錄、程式本身的錯，或句子是拼起來的（拼好的整句另外在下面 COMPOSED 檢查） */
const NOT_SHOWN = new Set([
  // server/lib/signin.mjs：Google 登入沒成功的原因只寫進伺服器紀錄（console.warn），使用者看到的是網頁自己的「登入沒有成功」
  '還沒設定', '沒有開始登入的紀錄', '開始登入的紀錄被改過', '等太久了', 'state 對不上', 'Google 沒有給授權碼', '換身分的時候 Google 回 ', 'iss 不對', 'aud 不對', '身分過期了', 'nonce 對不上', 'email 沒有驗證過', 'sub 不對', '沒有 email', '出錯了（',
  // server/lib/strava.mjs：連結 Strava 沒成功的原因也只寫進伺服器紀錄，網頁看的是網址上的 ?strava=failed
  '沒有開始連結的紀錄', '開始連結的紀錄被改過', '不是開始連結的那個人', 'Strava 沒有給授權碼', 'Strava 給的東西不完整',
  // 程式本身的錯（不會發生；發生了回「伺服器出了問題」）
  '規則一直問不出結果', '伺服器時間沒有撥成功', '要先用 validatePlan 檢查過',
  // 拼起來的句子：一段一段看不出整句，整句在 COMPOSED
  'X太長了（最多 X 個字）。', '動作庫裡沒有「X」這個動作X', ' X（X 秒）', '，也沒有這個 id 或名稱的課表', '開始時間', '花了多久',
  'X：X要寫成當地時間 YYYY-MM-DDTHH:MM:SS，不帶時區（收到的是 X）。', 'X：沒有寫花了多久（X秒數）。', 'X：X要是大於 0 的秒數（收到的是 X）。',
]);
/* 上面那些拼起來的句子，拼好之後每一種都要查得到 */
const COMPOSED = [
  '筆記太長了（最多 500 個字）。', '動作的筆記太長了（最多 200 個字）。', '動作庫裡沒有「深蹲」這個動作。', '動作庫裡沒有「深蹲」這個動作',
  '--to 要比 --from（12 秒）晚。', '讀不到檔案 a.json。', '讀不到檔案 a.json，也沒有這個 id 或名稱的課表。',
  '第 2 筆（2026-12-01 跑步）：開始時間要寫成當地時間 YYYY-MM-DDTHH:MM:SS，不帶時區（收到的是 "x"）。', '第 2 筆：startedAt 要寫成當地時間 YYYY-MM-DDTHH:MM:SS，不帶時區（收到的是 "x"）。',
  '第 2 筆：沒有寫花了多久（秒數）。', '第 2 筆：沒有寫花了多久（durationSec，秒數）。', '第 2 筆：花了多久要是大於 0 的秒數（收到的是 -1）。', '第 2 筆：durationSec 要是大於 0 的秒數（收到的是 -1）。',
];
const userless = t => t.replace(/"[^"]*"|「[^」]*」/g, '');   // 引號裡的是使用者寫的（名字、收到的值），照原樣
const translated = (s, l) => { const t = tr(s, l); return t !== s && (l !== 'en' || !HAN.test(userless(t))); };

test('程式裡每一句會給人看的錯誤、提醒都有英文和日文（新加的句子沒加進 cli/lib/i18n.mjs 就會失敗）', () => {
  const missing = [];
  let n = 0;
  for (const f of SOURCES) for (const s of messagesIn(read(f))) {
    if (NOT_SHOWN.has(s)) continue;
    n++;
    const x = s.replace(/X/g, 'x1');   // 樣板的 ${…} 填一個不是中文的值
    // 課表、活動的檢查會在前面加上是哪一格（title：、sessions[0].items[1].sets：…）
    if (!['en', 'ja'].every(l => translated(x, l) || translated('x1：' + x, l) || translated('sessions[0].title：' + x, l))) missing.push(f + '  ' + s);
  }
  assert.ok(n > 200, `只找到 ${n} 句`);
  assert.deepEqual(missing, []);
  for (const s of NOT_SHOWN) assert.ok(SOURCES.some(f => messagesIn(read(f)).includes(s)), `NOT_SHOWN 裡的「${s}」程式裡已經沒有了，拿掉`);
});
test('拼起來的句子拼好之後也查得到', () => {
  for (const s of COMPOSED) for (const l of ['en', 'ja']) assert.ok(translated(s, l), `${l}: ${s} → ${tr(s, l)}`);
  assert.equal(tr('第 2 筆（2026-12-01 跑步）：開始時間要寫成當地時間 YYYY-MM-DDTHH:MM:SS，不帶時區（收到的是 "x"）。', 'en'), 'Entry 2 (2026-12-01 running): the start time must be local time as YYYY-MM-DDTHH:MM:SS, without a time zone (got "x").');
  // 活動自己的名稱是使用者寫的，照原樣
  assert.equal(tr('第 2 筆（2026-12-01 晨跑）：沒有寫花了多久（秒數）。', 'en'), 'Entry 2 (2026-12-01 晨跑): how long it took is missing (in seconds).');
});

test('真的課表檢查出來的錯：英文整段沒有中文、日文整段換掉；格子的名字、使用者寫的值照原樣', () => {
  const bad = { schema: 'workout-plan/v1', title: '', weekOf: '12/7', exercises: [{ id: 'Bad Id', name: '' }, { id: 'ok-1', name: '深蹲' }, { id: 'ok-1', name: '深蹲' }], sessions: [{ title: '一', items: [{ exerciseId: 'nope', sets: 0, reps: '十' }, { exerciseId: 'ok-1', sets: 3 }] }] };
  const r = validatePlan(bad, []);
  assert.ok(r.errors.length >= 6, JSON.stringify(r.errors));
  for (const e of r.errors) {
    const en = tr(e, 'en'), ja = tr(e, 'ja');
    assert.ok(!HAN.test(userless(en)), `en: ${e} → ${en}`);
    assert.notEqual(ja, e, `ja: ${e}`);
    const field = e.split('：')[0];
    if (/^[\w.[\]]+$/.test(field)) assert.ok(en.startsWith(field + ':') && ja.startsWith(field + '：'), `${e} → ${en} / ${ja}`);
  }
  assert.ok(r.errors.map(e => tr(e, 'en')).includes('weekOf: "12/7" is not a date in YYYY-MM-DD form'), r.errors.map(e => tr(e, 'en')).join('\n'));
});
test('真的活動檢查出來的錯：一樣整句換掉', () => {
  const r = validateActivities([{ type: 'running' }, { type: 'flying', durationSec: 10 }, { type: 'running', durationSec: -1, date: '2026-12-01' }, 'x'], { today: '2026-12-10' });
  assert.ok(r.errors.length >= 4, JSON.stringify(r.errors));
  for (const e of r.errors) {
    assert.ok(!HAN.test(userless(tr(e, 'en'))), `en: ${e} → ${tr(e, 'en')}`);
    assert.notEqual(tr(e, 'ja'), e, `ja: ${e}`);
  }
  for (const e of [validateActivities(null).errors[0], validateActivities([]).errors[0]]) assert.ok(translated(e, 'en') && translated(e, 'ja'), e);
});

test('中文、不認得的語言：原樣不動', () => {
  for (const [zh] of MESSAGES.slice(0, 50)) {
    const s = zh.replace(/\{\d\}/g, '3');
    assert.equal(tr(s, 'zh'), s);
    assert.equal(tr(s, undefined), s);
    assert.equal(tr(s, 'fr'), s);
  }
  const data = { a: ['沒有這個人：小明。'], b: 1 };
  assert.equal(trDeep(data, 'zh'), data);
  assert.equal(trDeep(data, null), data);
});
test('使用者寫的東西（名字、課表名稱、筆記）不會被改：只有整句對得上表的才換', () => {
  const user = { title: '下肢', name: '目標', note: '必填', bodyParts: ['肌力', '平衡'], sessions: ['第一次：下肢', '第二次'], who: '小明', n: 3, ok: true, none: null };
  assert.deepEqual(trDeep(user, 'en'), user);
  assert.deepEqual(trDeep(user, 'ja'), user);
  assert.equal(hasMessage(user), false);
  const mixed = { skipped: [['2026-12-01', '已經過去的日子']], plan: { title: '已經過去的日子的課表' } };
  assert.deepEqual(trDeep(mixed, 'en'), { skipped: [['2026-12-01', 'a day already past']], plan: { title: '已經過去的日子的課表' } });
  assert.equal(hasMessage(mixed), true);
  // 填進去的值是使用者寫的：只在它自己整句對得上的時候才換
  assert.equal(tr('沒有這個人：目標。', 'en').includes('目標'), true);
});

const SAME_IN_JA = ['：home-gym exercises alias {0} --not-same', ' {0}（{1} 秒）'];   // 日文剛好寫得一樣
test('對照表本身：每一句中文只有一條、{0}{1}… 三個語言一樣、英文沒有中文字、日文不是照抄中文', () => {
  const seen = new Set(), dup = [], bad = [];
  for (const row of MESSAGES) {
    assert.equal(row.length, 3, JSON.stringify(row));
    const [zh, en, ja] = row;
    if (seen.has(zh)) dup.push(zh); seen.add(zh);
    if (holes(zh) !== holes(en) || holes(zh) !== holes(ja)) bad.push(['holes', zh]);
    if (HAN.test(en.replace(/\{\d\}/g, ''))) bad.push(['en has Chinese', zh, en]);
    if (ja === zh && !SAME_IN_JA.includes(zh)) bad.push(['ja is the Chinese', zh]);
    if (/\{\d\}\{\d\}/.test(zh)) bad.push(['two holes side by side', zh]);   // 中間沒有字就分不出哪段是哪個
  }
  assert.deepEqual(dup, []);
  assert.deepEqual(bad, []);
  for (const [zh, [en, ja]] of Object.entries(WORDS)) assert.ok(en && ja && !HAN.test(en), zh);   // 日文可以跟中文同字（距離、秒…）
});

test('選語言：pickLang、Accept-Language、環境變數、帳號設定', () => {
  assert.deepEqual(['zh-TW', 'zh_TW.UTF-8', 'zh-Hant', 'zh', 'ZH-tw', 'ja', 'ja_JP.UTF-8', 'ja-JP', 'en-US', 'fr', 'de_DE.UTF-8', 'C', 'POSIX', '', '*', null].map(pickLang),
    ['zh', 'zh', 'zh', 'zh', 'zh', 'ja', 'ja', 'ja', 'en', 'en', 'en', null, null, null, null, null]);
  assert.equal(acceptLang('zh-TW,zh;q=0.9,en;q=0.8'), 'zh');
  assert.equal(acceptLang('ja-JP,ja;q=0.9,en;q=0.5'), 'ja');
  assert.equal(acceptLang('en-US,en;q=0.9,ja;q=0.8'), 'ja');   // 有寫中文或日文就用（第一個認得的）
  assert.equal(acceptLang('en-US;q=0.9,ja;q=0.95'), 'ja');      // 照 q 排
  assert.equal(acceptLang('fr-FR,de;q=0.8'), 'en');
  assert.equal(acceptLang('ja;q=0,fr'), 'en');                  // q=0 是不要
  assert.equal(acceptLang('*'), null);
  assert.equal(acceptLang(''), null);
  assert.equal(acceptLang(undefined), null);
  assert.equal(envLang({ LANG: 'zh_TW.UTF-8' }), 'zh');
  assert.equal(envLang({ LANG: 'ja_JP.UTF-8' }), 'ja');
  assert.equal(envLang({ LANG: 'en_US.UTF-8' }), 'en');
  assert.equal(envLang({ LANG: 'C' }), 'en');
  assert.equal(envLang({}), 'en');
  assert.equal(envLang({ LANG: 'zh_TW.UTF-8', LC_ALL: 'ja_JP.UTF-8' }), 'ja');
  assert.equal(envLang({ LANG: 'ja_JP.UTF-8', LC_MESSAGES: 'zh_TW.UTF-8' }), 'zh');
  assert.equal(envLang({ LANG: 'zh_TW.UTF-8', LC_ALL: '' }), 'zh');
  assert.deepEqual(['zh', 'en', 'ja', null, undefined, 'fr', '', 'EN'].map(settingLang), ['zh', 'en', 'ja', null, null, null, null, null]);
});

test('要問的八件事：英文、日文每一項都有，get_guide 照語言換，還提醒 AI 用那個語言回答', () => {
  for (const l of ['en', 'ja']) assert.deepEqual(Object.keys(INTAKE_T[l]), INTAKE.map(([k]) => k));
  const en = intakeText({}, { today: '2026-12-10', lang: 'en' }), ja = intakeText({}, { today: '2026-12-10', lang: 'ja' }), zh = intakeText({}, { today: '2026-12-10' });
  INTAKE.forEach(([k, label], i) => {
    assert.ok(en.includes(`\n${i + 1}. ${INTAKE_T.en[k]}\n`), k);
    assert.ok(ja.includes(`\n${i + 1}. ${INTAKE_T.ja[k]}\n`), k);
    assert.ok(zh.includes(`\n${i + 1}. ${label}\n`), k);
  });
  assert.match(langNote('ja'), /^\n\n## The person's language\n\nThey chose Japanese for the app\. Answer them in Japanese/);
  assert.equal(langNote(null), '');
  assert.equal(langNote('zh'), langNote('zh'));
});
const PAGE = ROOT + '運動筆記.html';
test('要問的八件事的英文、日文跟網頁「給 AI 的提示詞」那張表的翻譯一樣（網頁那邊翻好了才比得到）', { skip: existsSync(PAGE) ? false : '旁邊沒有 運動筆記.html' }, async () => {
  const { pageTables } = await import('../../i18n/keys.mjs');
  const html = readFileSync(PAGE, 'utf8'), T = pageTables(html), a = html.indexOf('\nconst NEED_FIELDS = ['), b = html.indexOf('\n];', a);
  const page = [...html.slice(a, b).matchAll(/^\s*\['([a-z]+)', '([^']+)', '([^']+)'/gm)].map(m => [m[1], m[2], m[3]]);
  assert.equal(page.length, 8);
  for (const l of ['en', 'ja']) for (const [k, label, example] of page) {
    const t = T[l] || {};
    if (!t[label] || k === 'who' && !t[example]) continue;   // 網頁還沒翻這一格
    const want = k === 'who' ? (l === 'en' ? `${t[label]} (${t[example]})` : `${t[label]}（${t[example]}）`) : t[label];
    assert.equal(INTAKE_T[l][k], want, `${l} ${k}`);
  }
});

test('--help 的英文、日文：每個指令都有，提到的選項跟中文一樣', async () => {
  const src = read('cli/home-gym.mjs');
  const zhCmds = [...src.slice(src.indexOf('const HELP_CMD = {'), src.indexOf('\n};', src.indexOf('const HELP_CMD = {'))).matchAll(/^  (\w+): `/gm)].map(m => m[1]);
  assert.ok(zhCmds.length >= 11, zhCmds.join());
  for (const l of ['en', 'ja']) {
    assert.deepEqual(Object.keys(HELP_T[l].cmd).sort(), [...zhCmds].sort(), l);
    assert.ok(HELP_T[l].main.includes('--lang zh|en|ja'));
    for (const c of zhCmds) assert.ok(HELP_T[l].cmd[c].startsWith('home-gym ' + c), `${l} ${c}`);
  }
  assert.ok(!HAN.test(HELP_T.en.main) && Object.values(HELP_T.en.cmd).every(t => !HAN.test(t.replace(/未辨識的動作/g, ''))));
});

/* ---------- 網頁以外的頁面 ---------- */
const LEGAL = ['privacy', 'terms'];
test('隱私權政策、服務條款：中文以外有英文、日文，各自寫明「不一致時以繁體中文為準」，三個語言互相連得到', () => {
  for (const p of LEGAL) {
    const zh = read(p + '.html'), en = read(p + '.en.html'), ja = read(p + '.ja.html');
    assert.match(zh, /<html lang="zh-Hant">/);
    assert.match(en, /<html lang="en">/);
    assert.match(ja, /<html lang="ja">/);
    assert.match(en, /the Traditional Chinese version prevails/);
    assert.match(ja, /繁体字中国語版が優先されます/);
    for (const [h, self] of [[zh, '?lang=zh'], [en, p + '.en.html'], [ja, p + '.ja.html']]) {
      for (const href of [p + '.en.html', p + '.ja.html']) assert.ok(h.includes(`href="${href}"`), `${p}: ${href}`);
      assert.ok(h.includes(`href="${p}.html?lang=zh"`) || h.includes('href="?lang=zh"'), p);
      assert.ok(/<nav class="langs"[^>]*>[\s\S]*aria-current="page"/.test(h), p);
      assert.ok(self);
    }
    // 中文頁打開時照 ?lang= → 網頁存的語言 → 瀏覽器的語言 跳到英文、日文版；英文、日文頁不跳
    assert.match(zh, /homegym-lang/);
    assert.match(zh, /location\.replace\(/);
    assert.doesNotMatch(en, /location\.replace\(/);
    assert.doesNotMatch(ja, /location\.replace\(/);
    // 另一份法律頁面連到同語言的那一份
    const other = LEGAL.find(x => x !== p);
    assert.ok(en.includes(`href="${other}.en.html"`) && ja.includes(`href="${other}.ja.html"`), p);
    assert.ok(!HAN.test(en.replace(/<nav class="langs"[\s\S]*?<\/nav>/, '').replace(/<!--[\s\S]*?-->/g, '')), p + '.en.html 有中文');
  }
});
test('說明頁（/docs）有日文版；404 三個語言', () => {
  const en = read('docs.html'), ja = read('docs.ja.html');
  assert.match(ja, /<html lang="ja">/);
  assert.ok(en.includes('href="docs.ja.html"') && ja.includes('href="docs.html?lang=en"'));
  assert.match(en, /homegym-lang/);
  const nf = read('404.html');
  for (const s of ['lang="zh-Hant"', 'lang="en"', 'lang="ja"']) assert.ok(nf.includes(s), s);
});
test('部署會帶上每個語言的頁面', () => {
  const sh = read('部署.sh');
  for (const f of ['404.html', 'privacy.html', 'terms.html', 'docs.html', 'privacy.en.html', 'privacy.ja.html', 'terms.en.html', 'terms.ja.html', 'docs.ja.html']) assert.ok(sh.includes(f), f);
});

// 把人物（draw.mjs）和力量的算法（strength.mjs）放進 運動筆記.html 的 const PERSON（網頁從硬碟直接打開也要能用，所以整份放在網頁裡）。
//   node person/embed.mjs           寫進網頁
//   node person/embed.mjs --check   網頁裡的跟 person/ 不一樣就結束碼 1
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const file = f => fileURLToPath(new URL(f, import.meta.url)), PAGE = file('../運動筆記.html');
const OPEN = '\nconst PERSON = (() => {\n', SHUT = '\n})();\n';
const names = [], code = f => readFileSync(file(f), 'utf8').replace(/^export (?:const|function) (\w+)/gm, (m, n) => { names.push(n); return m.slice(7); }).replace(/\n+$/, '');
const body = code('draw.mjs') + '\n\n' + code('strength.mjs') + '\n\n' + code('pets.mjs');
const text = `${OPEN}${body}\nreturn { ${names.join(', ')} };${SHUT}`;
const html = readFileSync(PAGE, 'utf8'), i = html.indexOf(OPEN), j = html.indexOf(SHUT, i);
if (i < 0 || j < 0) { console.error('網頁裡找不到 const PERSON'); process.exit(1); }
const now = html.slice(i, j + SHUT.length);
if (process.argv.includes('--check')) { console.log(now === text ? '網頁裡的人物跟 person/ 一樣' : '網頁裡的人物跟 person/ 不一樣：跑 node person/embed.mjs'); process.exit(now === text ? 0 : 1); }
writeFileSync(PAGE, html.slice(0, i) + text + html.slice(j + SHUT.length));
console.log(`寫好網頁裡的人物（${Math.round(text.length / 1024)} KB）`);

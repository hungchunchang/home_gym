// 寵物：貓、狗（含台灣土狗）、垂耳兔、紅嘴黑鵯、乳牛，正面坐著。只算，回傳 SVG 的字。畫在 48×44 的格子裡（x −24～24，y −42～2，腳底在 y=0）。
// 改了要跑 node person/embed.mjs。
export const PETS = {
  cat: { calico: { a: '#fffaf0', b: '#e58a3c', c: '#3b2f2a' }, orange: { a: '#f2a65a', b: '#d98339', c: '#d98339' }, black: { a: '#3b3540', b: '#2a252e', c: '#2a252e' }, gray: { a: '#a9adb5', b: '#858a94', c: '#858a94' }, white: { a: '#fffaf0', b: '#efe6d6', c: '#efe6d6' } },
  dog: { tan: { a: '#e3a765', b: '#fff3df', c: '#b97a3c' }, white: { a: '#fffaf0', b: '#fffaf0', c: '#e6dccb' }, brown: { a: '#8a5a3a', b: '#c99a73', c: '#6a4229' }, formosan: { a: '#3a3634', b: '#4c4744', c: '#2a2726' } },   // formosan：台灣土狗，黑的、耳朵立著
  bird: { bulbul: { a: '#2f2d33', b: '#e2452f', c: '#45424a' } },   // 紅嘴黑鵯：全身黑、嘴和腳是紅的、頭上有冠羽
  cow: { holstein: { a: '#fffaf0', b: '#2f2b2a', c: '#f7b9c4' } },   // 乳牛：白底黑斑
  // 垂耳兔（使用者 2027-01-01：棕色、粉紅）；white、gray 是以前的兔子，已經有的留著，不再給。樣子是審美員設計、評審選的（visual-tester/0101-lop）
  rabbit: { brown: { a: '#b67e52', ear: '#a06a44', inner: '#e3b899', light: '#f5dfc5', paw: '#e3c09c', tail: '#e3c09c', blush: '#e09a84', nose: '#cf6675' }, pink: { a: '#f4bac5', ear: '#e9a0af', inner: '#fbdcdd', light: '#fff0ec', paw: '#fbdadd', tail: '#e9a0af', blush: '#ec93a5', nose: '#d4647b' },
    white: { a: '#fffaf0', ear: '#efe6d6', inner: '#f7b9c4', light: '#fffdf6', paw: '#efe6d6', tail: '#efe6d6', blush: '#f7b9c4', nose: '#e8788a' }, gray: { a: '#b9b4b0', ear: '#9a948f', inner: '#f7b9c4', light: '#efeae4', paw: '#d8d3cd', tail: '#efeae4', blush: '#e8a9b0', nose: '#d4647b' } },
};
const PINK_ = '#2a1b16', peye = x => `<circle cx="${x}" cy="-24" r="2.1" fill="${PINK_}"></circle>`, pclip = (id, d) => `<clipPath id="${id}"><path d="${d}"></path></clipPath>`;
const pmouth = y => `<path d="M-3.2 ${y}q1.6 2 3.2 0q1.6 2 3.2 0" stroke="${PINK_}" stroke-width="1.3" fill="none" stroke-linecap="round"></path>`;
const pedge = s => s.replace(/ fill="#fffaf0"/g, ' fill="#fffaf0" stroke="#dccdb4" stroke-width=".8"');   // 白色的毛在淺色底上要有邊
export const pet = (kind = 'cat', coat = '') => pedge(pdraw(kind, coat));
function pdraw(kind, coat) {
  const set = PETS[kind] || PETS.cat, k = set[coat] ? coat : Object.keys(set)[0], c = set[k], uid = `pt-${kind}-${k}`;
  if (kind === 'egg') return egg();
  if (kind === 'bird') {
    return `<path d="M-5 -2v-5M5 -2v-5" stroke="${c.b}" stroke-width="1.8" stroke-linecap="round"></path><path d="M-8.4 -.6h6.4M2 -.6h6.4" stroke="${c.b}" stroke-width="1.8" stroke-linecap="round"></path>`
      + `<path d="M9 -10q10 3 12 10q-9 1 -15 -4z" fill="${c.c}"></path><ellipse cx="0" cy="-14" rx="11.5" ry="10.5" fill="${c.a}"></ellipse><path d="M-11 -15q-3 6 3 10q-1 -6 -3 -10z" fill="${c.c}"></path><path d="M11 -15q3 6 -3 10q1 -6 3 -10z" fill="${c.c}"></path>`
      + `<path d="M-4 -38l2.6 5l1.4 -6.4l1.4 6.4l2.6 -5l-.6 7h-6.8z" fill="${c.a}"></path><circle cx="0" cy="-26" r="9.6" fill="${c.a}"></circle>`
      + `<circle cx="-4.6" cy="-27.4" r="2.5" fill="#fffaf0"></circle><circle cx="4.6" cy="-27.4" r="2.5" fill="#fffaf0"></circle><circle cx="-4.6" cy="-27.4" r="1.4" fill="${PINK_}"></circle><circle cx="4.6" cy="-27.4" r="1.4" fill="${PINK_}"></circle><path d="M-3 -23.6h6l-3 5z" fill="${c.b}"></path>`;
  }
  if (kind === 'cow') {
    const head = 'M-12 -23c0 -8 5 -13 12 -13s12 5 12 13s-5 13 -12 13s-12 -5 -12 -13z', body = 'M-11.5 -7a11.5 8.5 0 0 1 23 0a11.5 8.5 0 0 1 -23 0z';
    return `<defs>${pclip(uid + '-h', head)}${pclip(uid + '-b', body)}</defs><path d="M11 -7q8 -1 7 -9" stroke="${c.b}" stroke-width="2.4" fill="none" stroke-linecap="round"></path><path d="${body}" fill="${c.a}"></path><g clip-path="url(#${uid}-b)"><ellipse cx="8" cy="-11" rx="6" ry="5" fill="${c.b}"></ellipse><ellipse cx="-10" cy="-3" rx="5" ry="4" fill="${c.b}"></ellipse></g>`
      + `<rect x="-9" y="-3.4" width="6.4" height="3.6" rx="1.6" fill="${c.b}"></rect><rect x="2.6" y="-3.4" width="6.4" height="3.6" rx="1.6" fill="${c.b}"></rect>`
      + `<path d="M-9 -35q-5 -1 -5 -6q4 0 7 3z" fill="#e9dcc3"></path><path d="M9 -35q5 -1 5 -6q-4 0 -7 3z" fill="#e9dcc3"></path><ellipse cx="-15" cy="-28" rx="4.4" ry="2.6" fill="${c.b}" transform="rotate(-18 -15 -28)"></ellipse><ellipse cx="15" cy="-28" rx="4.4" ry="2.6" fill="${c.a}" transform="rotate(18 15 -28)"></ellipse>`
      + `<path d="${head}" fill="${c.a}"></path><g clip-path="url(#${uid}-h)"><path d="M-14 -38h11q2 8 -3 12q-5 2 -8 -2z" fill="${c.b}"></path></g><ellipse cx="0" cy="-15.6" rx="8.4" ry="5.6" fill="${c.c}"></ellipse>${peye(-5.6)}${peye(5.6)}<ellipse cx="-3" cy="-15.8" rx="1.2" ry="1.7" fill="#c97a8a"></ellipse><ellipse cx="3" cy="-15.8" rx="1.2" ry="1.7" fill="#c97a8a"></ellipse>`;
  }
  if (kind === 'dog') {
    const head = 'M-13 -22c0 -9 6 -14 13 -14s13 5 13 14s-6 13 -13 13s-13 -4 -13 -13z';
    return `<ellipse cx="0" cy="-7" rx="11" ry="8.5" fill="${c.a}"></ellipse><ellipse cx="0" cy="-5.5" rx="6" ry="6" fill="${c.b}"></ellipse><path d="M10 -6q9 -2 7 -11" stroke="${c.a}" stroke-width="4.4" fill="none" stroke-linecap="round"></path>`
      + `<ellipse cx="-6.5" cy="-1.2" rx="4.4" ry="2.6" fill="${c.b}"></ellipse><ellipse cx="6.5" cy="-1.2" rx="4.4" ry="2.6" fill="${c.b}"></ellipse>`
      + (k === 'formosan' ? `<path d="M-12.4 -27l1.4 -11l7 5z" fill="${c.c}"></path><path d="M12.4 -27l-1.4 -11l-7 5z" fill="${c.c}"></path>` : `<path d="M-12 -30q-7 2 -6 13q5 -1 8 -8z" fill="${c.c}"></path><path d="M12 -30q7 2 6 13q-5 -1 -8 -8z" fill="${c.c}"></path>`) + `<path d="${head}" fill="${c.a}"></path>`
      + `<ellipse cx="0" cy="-17.5" rx="7.4" ry="5.6" fill="${c.b}"></ellipse>${k === 'formosan' ? `<circle cx="-6" cy="-24" r="2.5" fill="#c98a3c"></circle><circle cx="6" cy="-24" r="2.5" fill="#c98a3c"></circle><circle cx="-6" cy="-24" r="1.3" fill="#141110"></circle><circle cx="6" cy="-24" r="1.3" fill="#141110"></circle>` : peye(-6) + peye(6)}<ellipse cx="0" cy="-19.6" rx="2.4" ry="1.7" fill="${k === 'formosan' ? '#141110' : PINK_}"></ellipse>${k === 'formosan' ? pmouth(-17).replace(PINK_, '#141110') : pmouth(-17)}<path d="M-1.6 -14.6q1.6 3.4 3.2 0z" fill="#e8788a"></path>`;
  }
  if (kind === 'rabbit') {   // 垂耳兔：耳朵從頭頂往兩旁垂下來（上窄下寬），臉整個露出來；耳朵只比身體深一階
    const ink = PINK_, both = f => f(-1) + f(1);
    const ear = `<path d="M4 -32.4C8 -35 13 -33.6 15.4 -29C18 -24 21 -19.5 21 -14.6C21 -11 19 -9.4 16.9 -9.4C14.2 -9.4 12.9 -11.6 13.2 -15C13.6 -19.6 12.4 -24 8 -27.4z" fill="${c.ear}"></path><path d="M14 -27Q17.6 -21 18.4 -15Q18.6 -12.4 17 -12.4Q15.4 -12.4 15.6 -15.4Q15.8 -21 14 -27z" fill="${c.inner}"></path>`;
    return `<circle cx="12.8" cy="-5" r="3.2" fill="${c.tail}"></circle><ellipse cx="0" cy="-8" rx="11.6" ry="8.4" fill="${c.a}"></ellipse><ellipse cx="0" cy="-6.2" rx="5.6" ry="5.4" fill="${c.light}"></ellipse>`
      + both(d => `<ellipse cx="${d * 5.8}" cy="-1.2" rx="4.3" ry="2.5" fill="${c.paw}"></ellipse>`) + `<g>${ear}</g><g transform="scale(-1 1)">${ear}</g>`
      + `<ellipse cx="0" cy="-34" rx="4" ry="2.2" fill="${c.a}"></ellipse><path d="M0 -35C6.5 -35 11.1 -30 12 -25C13.4 -17.2 9 -9.4 0 -9.4C-9 -9.4 -13.4 -17.2 -12 -25C-11.1 -30 -6.5 -35 0 -35z" fill="${c.a}"></path>`
      + both(d => `<ellipse cx="${d * 2.4}" cy="-16.6" rx="3.2" ry="3" fill="${c.light}"></ellipse><ellipse cx="${d * 9}" cy="-17.8" rx="1.9" ry="1.4" fill="${c.blush}"></ellipse><circle cx="${d * 5.6}" cy="-23" r="2.1" fill="${ink}"></circle>`)
      + `<g transform="translate(0 -.8)"><path d="M0 -17.2v1.6M-2 -14.5Q-.5 -14.3 0 -15.6Q.5 -14.3 2 -14.5" stroke="${ink}" stroke-width="1" fill="none" stroke-linecap="round" stroke-linejoin="round"></path><path d="M-1.6 -18.8Q0 -19.6 1.6 -18.8Q1.4 -17.4 0 -16.9Q-1.4 -17.4 -1.6 -18.8z" fill="${c.nose}"></path></g>`;
  }
  const head = 'M-13 -21c0 -5 1 -8 2 -10l-1 -8l7 4q2.4 -.8 5 -.8t5 .8l7 -4l-1 8c1 2 2 5 2 10c0 8 -6 12 -13 12s-13 -4 -13 -12z', body = 'M-11 -7a11 8.5 0 0 1 22 0a11 8.5 0 0 1 -22 0z';
  const spots = k === 'calico' ? `<g clip-path="url(#${uid}-h)"><path d="M-14 -40h13l-2 13q-6 3 -11 -1z" fill="${c.b}"></path><path d="M3 -40h12v16q-7 2 -11 -4z" fill="${c.c}"></path></g><g clip-path="url(#${uid}-b)"><ellipse cx="8" cy="-10" rx="6" ry="5" fill="${c.b}"></ellipse><ellipse cx="-9" cy="-4" rx="5" ry="4" fill="${c.c}"></ellipse></g>`
    : k === 'gray' || k === 'orange' ? `<g clip-path="url(#${uid}-h)" stroke="${c.b}" stroke-width="1.8" stroke-linecap="round"><path d="M0 -34v5M-4 -33.4v3.6M4 -33.4v3.6"></path></g>` : '';
  return `<defs>${pclip(uid + '-h', head)}${pclip(uid + '-b', body)}</defs><path d="M10 -5q10 0 8 -13" stroke="${k === 'calico' ? c.c : c.a}" stroke-width="4" fill="none" stroke-linecap="round"></path><path d="${body}" fill="${c.a}"></path>`
    + `<ellipse cx="-6" cy="-1.2" rx="4.2" ry="2.6" fill="${k === 'black' ? '#55505a' : '#fffaf0'}"></ellipse><ellipse cx="6" cy="-1.2" rx="4.2" ry="2.6" fill="${k === 'black' ? '#55505a' : '#fffaf0'}"></ellipse>`
    + `<path d="${head}" fill="${c.a}"></path>${spots}<path d="M-10.6 -36.4l3.6 2l-3 2.6z" fill="#f7b9c4"></path><path d="M10.6 -36.4l-3.6 2l3 2.6z" fill="#f7b9c4"></path>`
    + `${k === 'black' ? `<circle cx="-6" cy="-24" r="2.6" fill="#ffd98a"></circle><circle cx="6" cy="-24" r="2.6" fill="#ffd98a"></circle><circle cx="-6" cy="-24" r="1.3" fill="${PINK_}"></circle><circle cx="6" cy="-24" r="1.3" fill="${PINK_}"></circle>` : peye(-6) + peye(6)}<path d="M-1.4 -20.4h2.8l-1.4 1.6z" fill="#e8788a"></path>${pmouth(-18.2)}`
    + `<path d="M-9 -19h-6M-9 -17l-5.4 1.4M9 -19h6M9 -17l5.4 1.4" stroke="${k === 'black' ? '#8a8490' : '#b9a58c'}" stroke-width=".8" stroke-linecap="round"></path>`;
}
/* 還沒孵出來的蛋 */
export const egg = () => '<path d="M0 -36c11 0 16 15 16 23a16 14 0 0 1 -32 0c0 -8 5 -23 16 -23z" fill="#fff6e0" stroke="#e0a63f" stroke-width="2"></path><circle cx="-5" cy="-19" r="3" fill="#ffd98a"></circle><circle cx="6" cy="-11" r="4" fill="#ffd98a"></circle><circle cx="-3" cy="-6" r="2" fill="#ffd98a"></circle>';

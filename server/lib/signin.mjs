// 用 Google 帳號登入（授權碼流程 + PKCE）。
//   GET /auth/google/start?back=<登入完要回去的地方>   → 轉去 Google
//   GET /auth/google/callback?code=…&state=…          → 拿授權碼跟 Google 換身分，開登入狀態，轉回 back
// 過程中要記住的東西（state、PKCE 的 verifier、nonce、back）放在一個十分鐘就過期、JavaScript 讀不到的 cookie 裡，
// 並且用用戶端密碼簽了名：別人塞一個自己做的進來是對不上的。
// 身分（ID token）是我們自己直接跟 Google 的伺服器要來的，照 Google 的說明可以不用驗簽章，但 iss、aud、exp、email_verified 都要核對。

import { openSession } from './auth.mjs';
import { redirect, cookie, cookiesOf, secureFor, isLoopback, randomToken, sha256b64u, hmac, sameText, b64uText, unb64uText } from './util.mjs';

const GOOGLE_AUTH = 'https://accounts.google.com/o/oauth2/v2/auth';
const GOOGLE_TOKEN = 'https://oauth2.googleapis.com/token';
const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];
const FLOW_COOKIE = 'hg_o', FLOW_PATH = '/auth/google', FLOW_SECONDS = 600;
const FAILED = '/#/settings?login=failed';

/** Google 的位址。測試的時候可以換成假的（GOOGLE_AUTH_URL、GOOGLE_TOKEN_URL），但只有在這台電腦上（127.0.0.1、localhost）才認 */
function endpoints(env, url) {
  const local = isLoopback(url.hostname);
  return { auth: (local && env.GOOGLE_AUTH_URL) || GOOGLE_AUTH, token: (local && env.GOOGLE_TOKEN_URL) || GOOGLE_TOKEN };
}
/** 登入完要回去的地方：只接受這個網站裡的路徑（/ 開頭、不是 // 也沒有反斜線），其他一律回首頁 */
export function safeBack(back) {
  const b = String(back || '');
  return b.length <= 512 && /^\/(?!\/)/.test(b) && !/[\u0000-\u001f\u007f\\]/.test(b) ? b : '/';
}
const callbackOf = url => url.origin + '/auth/google/callback';

export async function googleStart(request, env, url) {
  const id = env.GOOGLE_CLIENT_ID, secret = env.GOOGLE_CLIENT_SECRET;
  if (!id || !secret) { console.warn('Google 登入還沒設定（GOOGLE_CLIENT_ID、GOOGLE_CLIENT_SECRET）'); return redirect(FAILED); }
  const state = randomToken(24), verifier = randomToken(32), nonce = randomToken(16);
  const flow = b64uText(JSON.stringify({ s: state, v: verifier, n: nonce, b: safeBack(url.searchParams.get('back')), t: Date.now() }));
  const q = new URLSearchParams({
    client_id: id, redirect_uri: callbackOf(url), response_type: 'code', scope: 'openid email profile',
    state, nonce, code_challenge: await sha256b64u(verifier), code_challenge_method: 'S256', prompt: 'select_account',
  });
  return redirect(`${endpoints(env, url).auth}?${q}`, [['set-cookie', cookie(FLOW_COOKIE, `${flow}.${await hmac(secret, flow)}`, { maxAge: FLOW_SECONDS, path: FLOW_PATH, secure: secureFor(url) })]]);
}

export async function googleCallback(request, env, url) {
  const secure = secureFor(url);
  const clear = ['set-cookie', cookie(FLOW_COOKIE, '', { maxAge: 0, path: FLOW_PATH, secure })];
  const failed = why => { console.warn('Google 登入沒有成功：' + why); return redirect(FAILED, [clear]); };
  try {
    const id = env.GOOGLE_CLIENT_ID, secret = env.GOOGLE_CLIENT_SECRET;
    if (!id || !secret) return failed('還沒設定');
    const raw = cookiesOf(request).get(FLOW_COOKIE) || '', dot = raw.lastIndexOf('.');
    if (dot < 1) return failed('沒有開始登入的紀錄');
    const flowText = raw.slice(0, dot);
    if (!sameText(raw.slice(dot + 1), await hmac(secret, flowText))) return failed('開始登入的紀錄被改過');
    const flow = JSON.parse(unb64uText(flowText)), now = Date.now();
    if (!(now - flow.t >= 0 && now - flow.t < FLOW_SECONDS * 1000)) return failed('等太久了');
    const code = url.searchParams.get('code') || '';
    if (!sameText(url.searchParams.get('state') || '', flow.s)) return failed('state 對不上');
    if (!code) return failed('Google 沒有給授權碼');
    const res = await fetch(endpoints(env, url).token, {
      method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' },
      body: new URLSearchParams({ code, client_id: id, client_secret: secret, redirect_uri: callbackOf(url), grant_type: 'authorization_code', code_verifier: flow.v }).toString(),
    });
    if (!res.ok) return failed('換身分的時候 Google 回 ' + res.status);
    const got = await res.json();
    const c = JSON.parse(unb64uText(String((got && got.id_token) || '').split('.')[1] || ''));
    if (!ISSUERS.includes(c.iss)) return failed('iss 不對');
    if (c.aud !== id) return failed('aud 不對');
    if (!(typeof c.exp === 'number' && c.exp * 1000 > now)) return failed('身分過期了');
    if (!sameText(String(c.nonce || ''), flow.n)) return failed('nonce 對不上');
    if (c.email_verified !== true && c.email_verified !== 'true') return failed('email 沒有驗證過');
    if (typeof c.sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(c.sub)) return failed('sub 不對');
    if (typeof c.email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(c.email) || c.email.length > 320) return failed('沒有 email');
    const photo = typeof c.picture === 'string' && /^https:\/\//.test(c.picture) && c.picture.length <= 1000 ? c.picture : '';
    const session = await openSession(env, { uid: c.sub, email: c.email, name: typeof c.name === 'string' ? c.name.slice(0, 200) : '', photo, verified: true }, secure);
    return redirect(safeBack(flow.b), [clear, ['set-cookie', session]]);
  } catch (e) {
    return failed('出錯了（' + String((e && e.name) || 'Error') + '）');
  }
}

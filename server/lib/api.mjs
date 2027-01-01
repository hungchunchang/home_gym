// 網址怎麼分派：/auth/*（登入、登出）和 /api/*（讀、寫、我是誰、個人通行碼）。
// 其他網址不歸這裡管（回傳 null），worker.mjs 會交給靜態檔案。

import { authenticate, openSession, closeSession, createToken, listTokens, deleteToken, SESSION_COOKIE } from './auth.mjs';
import { googleStart, googleCallback } from './signin.mjs';
import { read, commit, resultsText } from './store.mjs';
import { videoRoute, coachVideoRoute, studentVideoRoute, studentVideoList, cutRoute, ownVideoKey, studentVideoKey, coachVideoKey } from './videos.mjs';
import { stravaRoute } from './strava.mjs';
import { stepsRoute } from './steps.mjs';
import { remindRoute } from './remind.mjs';
import { brokenVideoDelete } from './videogone.mjs';
import { HttpError, err, json, jsonText, errorResponse, internalError, requestLang, readJson, checkSameSite, cookiesOf, secureFor, isLoopback } from './util.mjs';

const publicUser = u => ({ uid: u.uid, email: u.email, name: u.name, photo: u.photo });
/** 一定要登入。用 cookie 登入的、不是 GET 的請求，還要過「是不是從自己的網頁送出來的」那一關 */
async function signedIn(request, env) {
  const user = await authenticate(request, env);
  if (!user) throw err('unauthenticated', '還沒登入，或登入已經失效。');
  if (user.via === 'cookie' && request.method !== 'GET' && request.method !== 'HEAD') checkSameSite(request);
  return user;
}
const onlyCookie = user => { if (user.via !== 'cookie') throw err('permission-denied', '這件事要在網頁上登入之後才能做。'); };
const notFound = () => err('not-found', '沒有這個網址。');

async function dispatch(request, env, url, ctx) {
  const path = url.pathname, method = request.method;
  const is = (m, p) => method === m && path === p;

  // 連結 Strava（strava.mjs）
  if (path.startsWith('/auth/strava/') || path === '/api/strava' || path.startsWith('/api/strava/')) { const r = await stravaRoute(request, env, url, ctx); if (r) return r; throw notFound(); }

  // 每天的步數：iPhone 的捷徑用個人通行碼送過來（steps.mjs）
  if (path === '/api/steps' || path === '/api/steps/stop') { const r = await stepsRoute(request, env, await signedIn(request, env), path); if (r) return r; throw notFound(); }

  // 定時提醒（remind.mjs）
  if (path === '/api/remind' || path.startsWith('/api/remind/')) { const r = await remindRoute(request, env, await signedIn(request, env), url); if (r) return r; throw notFound(); }

  if (is('GET', '/auth/google/start')) return googleStart(request, env, url);
  if (is('GET', '/auth/google/callback')) return googleCallback(request, env, url);
  if (is('POST', '/auth/logout')) {
    if (cookiesOf(request).has(SESSION_COOKIE)) checkSameSite(request);
    return json({ ok: true }, 200, [['set-cookie', await closeSession(request, env, secureFor(url))]]);
  }

  if (is('GET', '/api/me')) { const user = await authenticate(request, env); return json({ user: user ? publicUser(user) : null }); }
  if (is('POST', '/api/read')) {
    const user = await signedIn(request, env), body = await readJson(request);
    return jsonText(`{"results":${resultsText(await read(env, user, body.ops))}}`);
  }
  if (is('POST', '/api/commit')) {
    const user = await signedIn(request, env), body = await readJson(request);
    const done = await commit(env, user, body.writes);
    return json({ ok: true, ids: done.ids, time: done.time }, 200, [['x-hg-attempts', String(done.attempts)]]);
  }

  // 影片的檔案本體（R2）：只給本人在網頁上（cookie）用，見 videos.mjs。通行碼（指令列工具、AI 應用程式）一律當作沒有這段影片
  const cutApi = path.startsWith('/api/vcut/');   // 這段影片「第一個完整動作在哪幾秒」：後面跟著那段影片的網址（videos/{id}、sv/{學生}/{id}、coachv/{學生}/{id}），拿得到影片的人才讀得到、記得進去
  if (cutApi || path.startsWith('/api/videos/') || path.startsWith('/api/coachv/') || path.startsWith('/api/sv/')) {
    const user = await authenticate(request, env);
    if (!user) throw err('unauthenticated', '還沒登入，或登入已經失效。');
    if (user.via !== 'cookie') throw err('not-found', '沒有這段影片。');
    // 別的網站騙瀏覽器送過來的：來源不對的擋掉；放影片的內容一定要是影片或聲音（聲音筆記也放這裡；表單送得出來的那幾種內容不收，別的網站要先問過瀏覽器才送得出來）
    if (method !== 'GET' && method !== 'HEAD') {
      const origin = request.headers.get('origin');
      if (origin && origin !== url.origin) throw err('permission-denied', '這個請求不是從 HomeGym家裡健身 的網頁送出來的。');
      if (method === 'PUT' && !cutApi && !/^(video|audio)\//i.test(request.headers.get('content-type') || '')) throw err('invalid-argument', '內容要是影片或聲音（Content-Type: video/… 或 audio/…）。');
    }
    /* 看得到這個人的影片嗎（本人、那個教室的教練）：問一份不存在的，照規則不行的話會說沒有權限 */
    const may = async who => { try { await read(env, user, [{ get: `users/${who}/videos/none` }]); return true; } catch (e) { if (e instanceof HttpError && e.code === 'permission-denied') return false; throw e; } };
    const ask = async docPath => { try { const [r] = await read(env, user, [{ get: docPath }]); return r ? JSON.parse(r.raw) : null; } catch (e) { if (e instanceof HttpError && e.code === 'permission-denied') return null; throw e; } };
    if (cutApi) {
      if (method !== 'GET' && method !== 'PUT') throw notFound();
      let p; try { p = path.slice('/api/vcut/'.length).split('/').map(decodeURIComponent); } catch (e) { throw err('invalid-argument', '影片的代號不對。'); }
      const key = p[0] === 'videos' && p.length === 2 ? ownVideoKey(user.uid, p[1])
        : p[0] === 'sv' && p.length === 3 ? await studentVideoKey(env, p[1], p[2], ask, may)
        : p[0] === 'coachv' && p.length === 3 ? await coachVideoKey(p[1], p[2], ask) : null;
      if (!key) throw notFound();
      return cutRoute(request, env, key, method === 'PUT' ? await readJson(request, 2000) : null);
    }
    if (path.startsWith('/api/coachv/') || path.startsWith('/api/sv/')) {   // 教練傳給學生的影片：/api/coachv/{學生}/{id}；學生自己錄的（教練看）：/api/sv/{學生}/{id}（見 videos.mjs）
      const sv = path.startsWith('/api/sv/'), p = path.slice(sv ? '/api/sv/'.length : '/api/coachv/'.length).split('/');
      if (p.length !== 2 && !(sv && p.length === 1 && method === 'GET')) throw notFound();
      let student, id; try { student = decodeURIComponent(p[0]); id = decodeURIComponent(p[1] || ''); } catch (e) { throw err('invalid-argument', '影片的代號不對。'); }
      if (p.length === 1) return studentVideoList(env, user, student, may);
      if (sv && method === 'DELETE') return brokenVideoDelete(env, user, student, id, may);   // 放不出來的錄影（只剩後面一小段）：看得到的人可以刪，見 videogone.mjs
      return (sv ? studentVideoRoute : coachVideoRoute)(request, env, user, student, id, ask, may);
    }
    let id; try { id = decodeURIComponent(path.slice('/api/videos/'.length)); } catch (e) { throw err('invalid-argument', '影片的代號不對。'); }
    return videoRoute(request, env, user, id);
  }
  if (path === '/api/tokens' && method === 'POST') {
    const user = await signedIn(request, env); onlyCookie(user);
    const body = await readJson(request);
    if (body.label !== undefined && typeof body.label !== 'string') throw err('invalid-argument', 'label 要是文字。');
    return json(await createToken(env, user, body.label));
  }
  if (path === '/api/tokens' && method === 'GET') { const user = await signedIn(request, env); onlyCookie(user); return json({ tokens: await listTokens(env, user) }); }
  if (path.startsWith('/api/tokens/') && method === 'DELETE') {
    const user = await signedIn(request, env);
    let id = decodeURIComponent(path.slice('/api/tokens/'.length));
    // 用個人通行碼來的只能刪掉自己這一組（指令列工具登出的時候用：DELETE /api/tokens/self）
    if (user.via !== 'cookie') { if (id !== 'self' && id !== user.tokenId) throw err('permission-denied', '個人通行碼只能刪掉自己這一組。'); id = user.tokenId; }
    if (!id) throw notFound();
    await deleteToken(env, user, id);
    return json({ ok: true });
  }

  // 測試用的登入：只有設了 DEV_LOGIN=1、而且是在這台電腦上（127.0.0.1、localhost）才有
  if (is('POST', '/api/dev/login') && env.DEV_LOGIN === '1' && isLoopback(url.hostname)) {
    const b = await readJson(request);
    if (typeof b.sub !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(b.sub) || typeof b.email !== 'string' || !/^[^@\s]+@[^@\s]+$/.test(b.email)) throw err('invalid-argument', '要有 sub 和 email。');
    const who = { uid: b.sub, email: b.email, name: typeof b.name === 'string' ? b.name.slice(0, 200) : '', photo: '', verified: b.verified !== false };
    return json({ ok: true, user: publicUser(who) }, 200, [['set-cookie', await openSession(env, who, secureFor(url))]]);
  }
  throw notFound();
}

/** /auth/* 和 /api/* 的請求在這裡處理；其他的回傳 null */
export async function route(request, env, ctx) {
  const url = new URL(request.url);
  if (!url.pathname.startsWith('/api/') && !url.pathname.startsWith('/auth/')) return null;
  try { return await dispatch(request, env, url, ctx); }
  catch (e) {
    const lang = requestLang(request);   // 錯誤訊息的語言（D23）
    if (e instanceof HttpError) return errorResponse(e, lang);
    if (e instanceof URIError) return errorResponse(err('invalid-argument', '網址不對。'), lang);
    console.error(e);
    return internalError(lang);
  }
}

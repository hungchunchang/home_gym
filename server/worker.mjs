// 運動筆記放在 Cloudflare Workers 上的那一支程式。
//   /auth/*、/api/*   登入和資料（server/lib/api.mjs）；連結 Strava 的 /auth/strava/*、/api/strava*（server/lib/strava.mjs）
//   /mcp、/authorize、/token、/register、/.well-known/*、/api/connect/*、/api/grants
//                     給 AI 應用程式連進來的連接器（server/lib/connect.mjs）
//   其他              網頁本身（_site/ 裡的靜態檔案，env.ASSETS）
// 設定（wrangler.toml 和密碼）：
//   DB                    D1 資料庫
//   VIDEOS                R2（影片的檔案本體，每個帳號一個資料夾；見 server/lib/videos.mjs）
//   ASSETS                靜態檔案
//   GOOGLE_CLIENT_ID      Google 登入的用戶端 ID（用 wrangler secret put 設，不寫在檔案裡）
//   GOOGLE_CLIENT_SECRET  Google 登入的用戶端密碼（同上）
//   STRAVA_CLIENT_ID、STRAVA_CLIENT_SECRET、STRAVA_VERIFY_TOKEN（、STRAVA_SUBSCRIPTION_ID）  連結 Strava（server/lib/strava.mjs；都用 wrangler secret put 設，沒設就沒有這個功能）
//   TIMEZONE              「今天」用哪個時區算（預設 Asia/Taipei）
//   DEV_LOGIN             '1' 的時候開測試用的登入（只在這台電腦上才認；正式的不要設）
//   MUSE_CHALLENGE        Muse 驗證網站用的代碼（公開的，網址上本來就看得到；逗號分開可以放好幾個）

import { route } from './lib/api.mjs';
import { connectRoute } from './lib/connect.mjs';
import { runReminders } from './lib/remind.mjs';

/* 連接器平台（Meta 的 Muse）要確認這個網站是我們的：/.well-known/muse-challenge/<代碼> 要回「muse-challenge=<代碼>」純文字、200、不轉址、不用登入。
   代碼放在 wrangler.toml 的 MUSE_CHALLENGE（逗號分開可以放好幾個）。不在清單上的代碼一律 404，別人不能拿這個網站去驗證他自己的連接器 */
const MUSE = /^\/\.well-known\/muse-challenge\/([A-Za-z0-9_-]{16,200})$/;
function museChallenge(request, env) {
  const m = MUSE.exec(new URL(request.url).pathname);
  if (!m) return null;
  const listed = String((env && env.MUSE_CHALLENGE) || '').split(',').map(s => s.trim()).filter(Boolean).includes(m[1]);
  const ok = listed && (request.method === 'GET' || request.method === 'HEAD');
  return new Response(!ok ? 'Not found\n' : request.method === 'HEAD' ? null : `muse-challenge=${m[1]}\n`,
    { status: ok ? 200 : 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store' } });
}

export default {
  async fetch(request, env, ctx) {
    return museChallenge(request, env) || (await connectRoute(request, env, ctx)) || (await route(request, env, ctx)) || env.ASSETS.fetch(request);
  },
  /* 每分鐘一次（wrangler.toml 的 triggers）：時間到了的提醒推給手機和電腦（server/lib/remind.mjs） */
  async scheduled(event, env, ctx) { ctx.waitUntil(runReminders(env)); },
};

// 運動筆記放在 Cloudflare Workers 上的那一支程式。
//   /auth/*、/api/*   登入和資料（server/lib/api.mjs）
//   /mcp、/authorize、/token、/register、/.well-known/*、/api/connect/*、/api/grants
//                     給 AI 應用程式連進來的連接器（server/lib/connect.mjs）
//   其他              網頁本身（_site/ 裡的靜態檔案，env.ASSETS）
// 設定（wrangler.toml 和密碼）：
//   DB                    D1 資料庫
//   ASSETS                靜態檔案
//   GOOGLE_CLIENT_ID      Google 登入的用戶端 ID（用 wrangler secret put 設，不寫在檔案裡）
//   GOOGLE_CLIENT_SECRET  Google 登入的用戶端密碼（同上）
//   TIMEZONE              「今天」用哪個時區算（預設 Asia/Taipei）
//   DEV_LOGIN             '1' 的時候開測試用的登入（只在這台電腦上才認；正式的不要設）

import { route } from './lib/api.mjs';
import { connectRoute } from './lib/connect.mjs';

export default {
  async fetch(request, env, ctx) {
    return (await connectRoute(request, env, ctx)) || (await route(request, env, ctx)) || env.ASSETS.fetch(request);
  },
};

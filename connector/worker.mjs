// 運動筆記的遠端 connector（Cloudflare Workers 或任何吃標準 fetch 的平台）。
// 這個檔案只負責把零件接起來：連雲端的程式和讀寫的動作用的是指令列工具（cli/lib）的同一份，其餘都在 lib/app.mjs。
// 要設定的只有兩樣（放在平台的 secret，不寫進檔案）：SITE＝運動筆記的網址、SECRET＝至少 32 個字的亂碼。
import * as actions from '../cli/lib/actions.mjs';
import { makeSession, exchangeRefresh, parseConfigJs } from '../cli/lib/firestore.mjs';
import { createApp } from './lib/app.mjs';

const app = createApp({ actions, makeSession, exchangeRefresh, parseConfigJs });

export default { fetch: (request, env) => app.fetch(request, env) };

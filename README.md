# home_gym

運動筆記：給家人用的居家訓練網頁（`運動筆記.html`，單一檔案）。放上 Firebase 之後可以用 Google 帳號登入、同步紀錄、開教室指派課表。

## 指令列工具（cli/）

讓人或 AI 助理不開瀏覽器也能新增課表、讀運動紀錄。它用的是你自己的帳號，權限和你在網頁上一樣；需要 Node 18 以上，不用安裝任何套件。

```sh
node cli/home-gym.mjs login --site https://你的網站      # 會開瀏覽器，在網頁上按「允許」
node cli/home-gym.mjs whoami
node cli/home-gym.mjs --help                             # 所有指令
```

想直接打 `home-gym` 的話，在這個資料夾執行一次 `npm link`。

常用的：

| 指令 | 做什麼 |
| --- | --- |
| `prompt [--who 名字]` | 印出課表的 JSON 格式、動作庫裡已有的動作、最近兩週的紀錄（給 AI 看的） |
| `plans check 檔案` | 只檢查課表格式，不寫入 |
| `plans add 檔案 [--date 2026-12-12=1] [--done 2026-12-02=1]` | 把課表加進自己的帳號。`--date` 順便排到那一天，`--done` 是那一天已經做過了、補成一筆做完的紀錄（`=1` 是課表裡的第一次訓練） |
| `logs add 課表名稱 --date 2026-12-02=1` | 替已經有的課表補記做過的日子 |
| `plans assign 檔案 --room 教室 --to 名字` | 教練把課表指派給教室裡的學生 |
| `plans list`、`plans show 名稱` | 看課表 |
| `logs [--who 名字] [--days 14]` | 運動紀錄 |
| `summary [--who 名字] [--weeks 8]` | 每週練了哪幾天、每個動作做了幾次 |
| `people` | 我的教室和看得到的人 |

檔案的位置寫 `-` 就是從標準輸入讀。資料指令預設輸出 JSON，加 `--text` 是給人看的文字。

新增的課表會在本人下次打開網頁（同步）的時候出現，就像從另一台裝置加的一樣。影片不會上傳，指令列工具也讀不到影片。

登入的憑證存在 `~/.config/home-gym/auth.json`（只有自己讀得到）；`home-gym logout` 會刪掉它。

## 讓 AI 應用程式連進來（connector/）

`connector/` 是一個小服務（MCP server）：在 Claude、ChatGPT 這類 AI 應用程式裡加一個自訂 connector，登入自己的帳號之後，就可以把隨手寫的訓練筆記丟給 AI，請它整理成課表存進來、把做過的日子補成紀錄，或是查自己和學生的紀錄。權限和本人在網頁上一樣。

它不存任何資料（登入憑證加密後放在發給 AI 應用程式的通行證裡），所以免費的 Cloudflare Workers 就夠，Firebase 不用升級。

放上去（在 `connector/` 資料夾裡執行，需要一個 Cloudflare 帳號）：

```sh
cd connector
npx wrangler login
npx wrangler deploy                                  # 會印出網址：https://home-gym-connector.<你的子網域>.workers.dev
npx wrangler secret put SITE                         # 貼上運動筆記的網址（https://…，結尾不要斜線）
openssl rand -base64 48 | npx wrangler secret put SECRET
```

然後把 connector 的網址填進「雲端設定.js」的 `connector`，再把網頁重新放上去（`./部署.sh --project <專案 ID>`；有用 GitHub 自動部署的話也要更新 `FB_CONFIG_JS` 這個 secret）。網頁只會把登入憑證交給這個網址。

在 AI 應用程式的「自訂 connector／自訂 app」填 `https://home-gym-connector.<你的子網域>.workers.dev/mcp`，它會開瀏覽器到運動筆記，按「允許」就連上了。

- 預設只接受 Claude、ChatGPT、Gemini 和這台電腦上的工具連進來；要加別的，設定 `REDIRECTS`（見 `connector/wrangler.toml`）。
- 換掉 `SECRET` 會讓所有已經連上的 AI 應用程式都要重新登入。
- 在自己電腦上試：`SITE=… SECRET=… node connector/dev.mjs --port 8787`。

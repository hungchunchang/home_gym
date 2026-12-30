# home_gym

繁體中文｜[English](README.en.md)｜[日本語](README.ja.md)

HomeGym家裡健身：給家人用的居家訓練網頁（`運動筆記.html`，單一檔案）。直接打開檔案就能用；放上 Cloudflare 之後可以用 Google 帳號登入、同步紀錄、開教室指派課表，也可以讓指令列工具和 AI 應用程式連進來。登入的話影片也會存到雲端（R2），只有本人和本人加入的教室的教練在網頁上拿得到。

## 放上網（Cloudflare）

一支 Worker 管全部：網頁、Google 登入、資料（D1 資料庫）、影片（R2）、給 AI 應用程式的連接器，都在同一個網址。免費方案就夠（R2 每個月前 10 GB 免費，超過的每 GB 每月 0.015 美元）。

| 位置 | 內容 |
| --- | --- |
| `運動筆記.html` | 網頁本身 |
| `privacy.html`、`terms.html` | 隱私權政策和服務條款（網址是 `/privacy`、`/terms`；Google 登入的品牌頁要填這兩個連結）。網站處理資料的方式改了，`privacy.html` 要跟著改 |
| `privacy.en.html`、`privacy.ja.html`、`terms.en.html`、`terms.ja.html` | 上面兩份的英文、日文版（網址 `/privacy.en`、`/privacy.ja`…；不一致時以中文版為準）。中文版打開時，照網址的 `?lang=`、網頁選的語言、瀏覽器的語言跳到對應的那一份。改了中文版，這四份要跟著改 |
| `docs.html`、`docs.ja.html` | 連接器的技術說明（英文為主，網址是 `/docs`；連接器平台要的「API／MCP 文件」填這個）和它的日文版（`/docs.ja`）。工具、授權或限制改了，這裡要跟著改 |
| `404.html` | 找不到網頁時的那一頁（中文、英文、日文） |
| `cli/lib/i18n.mjs` | 指令列工具、伺服器、連接器送出去的訊息的英文、日文對照表。程式裡照舊寫中文，新加一句訊息要在這裡加翻譯（`cli/test/messages.test.mjs` 會檢查） |
| `server/` | 放在 Cloudflare 上的程式：登入（`/auth`）、資料和存取規則（`/api`）、連接器（`/mcp`） |
| `wrangler.toml` | Cloudflare 的設定（裡面沒有帳號代號、資料庫代號或密碼） |
| `部署.sh` | 整理要放上去的檔案（`_site/`）並部署 |
| `icons/` | 網站圖示（`/favicon.ico` 等），部署時放在網站最上層 |
| `pwa/` | 加到主畫面用的：三種語言的 manifest 和 `sw.js`（沒網路時網頁也打得開；只存網頁本身，登入、資料、影片不經過它），部署時放在網站最上層 |
| `示範/` | 說明頁的示範影片（五段，假帳號錄的）和每一段的第一個畫面；功能的畫面改了，要重錄那一段 |

第一次：

```sh
npm install              # 裝部署工具 wrangler
npx wrangler login       # 會開瀏覽器，按允許
./部署.sh                # 會自動建立資料庫，最後印出網址：https://home-gym.<你的子網域>.workers.dev
```

影片放在 R2：第一次部署之前，先在 Cloudflare 後台開通 R2（要填付款方式；每個月前 10 GB 免費），再建放影片的地方：`npx wrangler r2 bucket create home-gym-videos`。沒開通的話部署會失敗。

接著設定 Google 登入：

1. 在 Google Cloud Console 的「Google Auth Platform」建立品牌（目標對象選「外部」），再到「用戶端」建立一個「網頁應用程式」，「已授權的重新導向 URI」填 `https://<你的網址>/auth/google/callback`，建立後下載 JSON。
2. `./部署.sh --google <下載的 JSON>`：把用戶端 ID 和密鑰存進 Cloudflare。這個檔案有密鑰，設定完就可以刪掉，不要放進 git。
3. 在「目標對象」把應用程式發布成正式版，否則只有列在測試使用者裡的帳號能登入。誰能登入只看這裡；網頁裡的「家人」名單不擋人。

連結 Strava（可以不做；Garmin 手錶、Bryton 車表…傳到 Strava 的活動自動接進來）：

1. 在 Strava 的 API 設定頁（strava.com/settings/api）建一個應用程式，「Authorization Callback Domain」填你的網址（不含 `https://`）。剛建好只有自己能連；在同一頁按升級可以到 10 個人，不用審核。
2. `npx wrangler secret put STRAVA_CLIENT_ID`、`STRAVA_CLIENT_SECRET`、`STRAVA_VERIFY_TOKEN`（最後這個自己編一串夠長的亂碼），執行後再貼上，不會留在指令紀錄裡。
3. 部署之後建訂閱（一個應用程式只有一個）：`curl -X POST https://www.strava.com/api/v3/push_subscriptions -F client_id=… -F client_secret=… -F callback_url=https://<你的網址>/api/strava/webhook -F verify_token=…`。回傳的 `id` 可以再存成 `STRAVA_SUBSCRIPTION_ID`，別的訂閱送來的通知就不理。
4. Strava 的條款規定一個人的 Strava 資料只能給本人看：從 Strava 來的活動，家人和教練都讀不到。

之後改東西的流程：

1. 在分支上改，推上 GitHub、開 PR。PR 會自動檢查（`.github/workflows/test.yml`）：跑測試、整理要放上去的檔案、試著打包，不會部署。
2. 檢查過了再合併到 `main`。合併之後 `.github/workflows/deploy.yml` 會自動部署到 Cloudflare。

自動部署需要在 GitHub 設兩個 secret：`CLOUDFLARE_API_TOKEN`（在 Cloudflare 建 API 通行碼，範本選「Edit Cloudflare Workers」，再加上 D1 的編輯權限；R2 要有「Workers R2 Storage」的編輯權限，範本裡沒有的話也加上）和 `CLOUDFLARE_ACCOUNT_ID`（`npx wrangler whoami` 看得到）。用 `gh secret set CLOUDFLARE_API_TOKEN` 設，執行後再貼上，通行碼不會留在指令紀錄裡。沒設的話，合併後不會部署（不算失敗）。`./部署.sh` 還是可以在電腦上直接部署，只在緊急的時候用。

在自己電腦上試（不用 Cloudflare 帳號，Node 22 以上）：

```sh
./部署.sh --no-deploy
DEV_LOGIN=1 npm run dev  # http://127.0.0.1:8787；DEV_LOGIN=1 是開測試用的登入，只在這台電腦上有效
```

## 指令列工具（cli/）

讓人或 AI 助理不開瀏覽器也能新增課表、讀運動紀錄。它用的是你自己的帳號，權限和你在網頁上一樣；需要 Node 18 以上，不用安裝任何套件。

```sh
node cli/home-gym.mjs login --site https://你的網站      # 會開瀏覽器，在網頁上按「允許」
node cli/home-gym.mjs whoami
node cli/home-gym.mjs --help                             # 所有指令
```

想直接打 `home-gym` 的話，在這個資料夾執行一次 `npm link`。

訊息的語言照 `LC_ALL`／`LANG`（`zh_TW` 是中文、`ja` 是日文，其他都是英文），或加 `--lang zh|en|ja`。

常用的：

| 指令 | 做什麼 |
| --- | --- |
| `prompt [--who 名字]` | 印出課表的 JSON 格式、動作庫裡已有的動作、最近兩週的紀錄（給 AI 看的） |
| `plans check 檔案` | 只檢查課表格式，不寫入 |
| `plans add 檔案 [--date 2026-12-12=1] [--done 2026-12-02=1]` | 把課表加進自己的帳號。`--date` 順便排到那一天，`--done` 是那一天已經做過了、補成一筆做完的紀錄（`=1` 是課表裡的第一次訓練）。動作照名稱對到動作庫裡已有的，不會多出重複的 |
| `logs add 課表名稱 --date 2026-12-02=1` | 替已經有的課表補記做過的日子 |
| `logs import 檔案` | 以前的訓練直接存成紀錄，不會多一份課表 |
| `plans assign 檔案 --room 教室 --to 名字` | 教練把課表指派給教室裡的學生 |
| `plans list`、`plans show 名稱` | 看課表 |
| `logs [--who 名字] [--days 14]` | 運動紀錄 |
| `day [--date 2026-12-09]` | 某一天（不寫就是今天）：排了哪一次訓練、做了什麼、寫了什麼筆記 |
| `logs note --note 文字 [--item 動作=文字]` | 替那一天做完的訓練寫筆記（心得、哪裡不舒服、下次想調整的地方）；`--replace` 是取代原本的 |
| `summary [--who 名字] [--weeks 8]` | 每週練了哪幾天、每個動作做了幾次 |
| `activities [--who 名字] [--days 14] [--type running]` | 課表以外的運動（跑步、單車、游泳、划船、走路…）的紀錄 |
| `activities add 檔案` | 把課表以外的運動記進自己的帳號。收 Garmin Connect 的活動原樣（JSON）、從 Garmin 抓下來存成的一列一列，或自己寫的 `{ "type": "running", "durationSec": 1800, "distanceM": 5000 }`；同一筆再上傳一次不會變兩筆。Garmin 的重訓帶著 `exerciseSets`（每一組的資料）的話，每一組也會記成一筆沒有課表的訓練紀錄（手錶沒認出來的動作叫「未辨識的動作 1、2…」，在網頁上改名；中間隔著別的動作的兩段改成同一個動作的話，兩段的組都算，那一天算做了一次，紀錄裡還是分開的兩段）；`--dry-run` 只印會寫多少。`activities check 檔案` 只檢查，`activities remove id` 刪掉一筆 |
| `activities garmin-last` | Garmin 重訓每一組的資料上次匯入到哪裡：`lastId` 是匯入過的（包括後來刪掉的）最新的 Garmin 活動代號，`deleted` 是在 HomeGym 刪掉的。抓 Garmin 資料的小工具 `garmin_sets.py` 平常靠它只抓上次之後的新重訓、不把刪掉的抓回來；寫 `--days N`（或 `--since 日期`）是那段全部重抓，刪掉的也會回來。特地 `activities add` 一筆刪掉過的，它就回來 |
| `bests [--who 名字] [--type running]` | 個人最佳：每一種運動最遠、最久、最快的那一次，和每個訓練動作做得最好的那一組。活動只存每次的總結，所以「5 公里最快」是從距離差不多 5 公里的那幾次估的 |
| `insights [--who 名字] [--weeks 12]` | 成效分析：每週兩軸負荷（全身、衝擊）、強度分布、急慢性負荷比、有氧效率（參考心率下的配速，有天氣就做熱修正）、VDOT 階梯、不同運動之間的影響（探索性）、Tanda。活動有每一圈（laps）、天氣（weather）、心率來源（hrSource）會更準 |
| `profile`、`profile set --hr-max 194 --lthr 173` | 分析用的個人數字（最大心率、安靜心率、LT1、閾值心率、參考心率、閾值配速）；沒設的會從紀錄估 |
| `exercises`、`exercises alias 深蹲 --add 背蹲舉` | 動作庫；`alias` 記下一個動作的其他名稱，之後課表裡寫哪個名稱都是同一個動作。`--same-as 動作` 是說動作庫裡的兩個動作其實是同一個（紀錄和個人最佳算在一起，課表和紀錄不會被改，`--not-same` 可以改回來） |
| `people` | 我的教室和看得到的人 |

檔案的位置寫 `-` 就是從標準輸入讀。資料指令預設輸出 JSON，加 `--text` 是給人看的文字。

新增的課表會在本人下次打開網頁（同步）的時候出現，就像從另一台裝置加的一樣。指令列工具讀不到影片（影片只給本人在網頁上用）。

登入之後，這台電腦拿到的是一組只給指令列工具用的通行碼，存在 `~/.config/home-gym/auth.json`（只有自己讀得到）。`home-gym logout` 會刪掉它；要讓通行碼失效，到網頁的「設定」把它移除。

## 讓 AI 應用程式連進來

網站本身就是一個 MCP 伺服器：在 Claude、ChatGPT 這類 AI 應用程式裡加一個自訂 connector，網址填

```
https://<你的網址>/mcp
```

它會開瀏覽器到網站，登入後按「允許」就連上了。之後可以把隨手寫的訓練筆記丟給 AI，請它整理成課表存進來、把做過的日子補成紀錄，跟它說「今天跑了 5 公里、30 分鐘」或貼一張別的 App 的活動截圖讓它記成一筆運動，或是查自己和學生的紀錄、個人最佳。權限和本人在網頁上一樣。

- 存課表只要一個步驟：AI 不用先查動作庫，課表裡的動作會照名稱對到已經有的動作。名稱不一樣但其實是同一個動作的（背蹲舉和深蹲），跟 AI 說一聲，它會記成那個動作的其他名稱，之後就不會再多出一個。
- 請 AI 從頭設計課表的時候，它會先問網頁「給 AI 的提示詞」那張表上的八件事（運動的人、身體狀況、目標、一週練幾次、每次多久、器材、要避開的動作、這次想調整的地方），你沒說的它不會自己編；也會先確認身體狀況適不適合直接開始（心臟、血壓、胸痛、頭暈、骨頭關節的問題、最近有沒有開刀或跌倒），有需要的話會直接說要先給醫師或物理治療師看過。身體狀況以外的七項會存在你的帳號裡，下次不用再說一次；身體狀況不存，只帶出網頁上運動前自我檢查的結果。
- 在網頁的「設定」選了英文或日文的話，連接器回給 AI 的訊息也是那個語言，AI 也會用那個語言回答。

- 連上的應用程式列在網頁的「設定」裡，隨時可以移除；移除之後它就連不進來了。
- 指令列的 AI 工具也可以連：`codex mcp add home-gym --url https://<你的網址>/mcp` 再 `codex mcp login home-gym`；`claude mcp add --transport http home-gym https://<你的網址>/mcp`；`gemini mcp add --transport http home-gym https://<你的網址>/mcp`。
- AI 排的課表可能有錯，也可能不適合本人的年齡、病史和身體狀況；照著做之前，請先給醫師、物理治療師或合格的教練看過。
- 預設只接受 Claude、ChatGPT、Gemini 和自己電腦上的工具連進來；要加別的，在 Cloudflare 設定 `REDIRECTS`（允許的回傳網址開頭，用逗號分開）。

## 測試

| 指令 | 測什麼 | 在哪裡跑 |
|---|---|---|
| `npm test` | 指令列工具和伺服器程式裡的小函式（`cli/test/`） | 開 PR 時的「檢查」，也可以在自己電腦上跑 |
| `npm run test:web` | 網頁本身：無頭、靜音的 Chrome 打開網頁一頁一頁點（`test/web/`） | 開 PR 時的「網頁測試」，分三台同時跑；**草稿 PR 不跑**，按「Ready for review」才跑，只改說明文件這類檔案也不跑 |
| `npm run test:server` | 後端、權限規則、指令列工具、給 AI 應用程式的連接器（`test/server/`） | 開 PR 時的「伺服器測試」（約 1 分鐘，草稿也跑；沒改到伺服器、指令列就不跑） |

- 帳號和資料都是假的，後端是在本機開的（`server/dev.mjs`），不會連到真的網站；課表用的是 `test/web/fixtures/` 裡的假課表。
- 網頁測試要有 Chrome（找不到時用 `CHROME_PATH` 指定）。只跑其中幾個：`node test/web/run.mjs --only cf_boot,run_web`；同一台電腦同時跑兩份時，用 `WEB_PORT_BASE=12100` 換另一段埠；在自己電腦上跑時，截圖和紀錄在 `test/web/out/`。
- 平常不用在自己電腦上跑：開 PR 之後，GitHub 會自動跑這三種測試，沒過的話在 PR 上看得到，截圖放在那次執行的 Artifacts。

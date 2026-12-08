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
| `plans add 檔案 [--date 2026-12-12=1]` | 把課表加進自己的帳號，可以順便排日子（`=1` 是課表裡的第一次訓練） |
| `plans assign 檔案 --room 教室 --to 名字` | 教練把課表指派給教室裡的學生 |
| `plans list`、`plans show 名稱` | 看課表 |
| `logs [--who 名字] [--days 14]` | 運動紀錄 |
| `summary [--who 名字] [--weeks 8]` | 每週練了哪幾天、每個動作做了幾次 |
| `people` | 我的教室和看得到的人 |

檔案的位置寫 `-` 就是從標準輸入讀。資料指令預設輸出 JSON，加 `--text` 是給人看的文字。

新增的課表會在本人下次打開網頁（同步）的時候出現，就像從另一台裝置加的一樣。影片不會上傳，指令列工具也讀不到影片。

登入的憑證存在 `~/.config/home-gym/auth.json`（只有自己讀得到）；`home-gym logout` 會刪掉它。

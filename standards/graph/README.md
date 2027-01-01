# 動作關係圖

動作、練到的肌肉、研究量到的數字、進退階，全部放在一個 SQL 資料庫。圖是從資料庫查出來的：一段 SQL 回傳 `a`、`b` 兩個動作，就是一條線，換一段 SQL 就是另一張圖。

| 檔案 | 內容 |
|---|---|
| `moves.json` | 動作：主要肌肉、協助肌肉、器材、姿勢；`key` 是同義詞表的那一列，`lib` 是動作庫的編號；`alone` 是沒有接進退階的原因 |
| `muscles.json` | 肌肉和部位 |
| `studies.json` | 文獻 |
| `evidence.json` | 每一筆研究數字：哪個動作、哪塊肌肉、多少、什麼條件，附原文（`quote`，表格的欄名在 `head`） |
| `steps.json` | 進退階：`easy` 到 `hard`、為什麼（`why`）、依據（`basis`）、出處 |
| `gaps.json` | 找過、沒找到數字的動作 |
| `schema.sql` | 資料表和畫圖用的 view |
| `build.mjs` | 檢查，並做出 `graph.sql`（不進 git） |
| `page.html` | 互動的圖，要跟 `graph.txt`（就是 `graph.sql`）、`sql-asm.js`（npm 的 `sql.js`，1.13.0）放在一起 |

## 畫圖用的 view

| view | 線的意思 |
|---|---|
| `edge_muscle` | 兩個動作主要都練到同一塊肌肉 |
| `edge_step` | 進退階，`a` 比較簡單、`b` 比較難 |
| `edge_similar` | 練的肌肉有多像，0 到 1 |
| `edge_study` | 同一篇研究比過 |

`trains` 是每個動作練到哪些肌肉（`strength` 3 是主要，2 是協助或超過最大用力的 40%，1 是超過 20%），`emg` 是多篇研究的中位數，`level` 是前面最多接幾個比較簡單的動作。

`level` 只在同一串進退階裡有意義，不同部位的第 3 階不是一樣難。不同研究的 %MVIC 做法不同，只能看大概。

## 加資料

1. 文獻加到 `studies.json`，DOI 要查過是同一篇、有沒有被撤回或發出關切聲明。
2. 數字加到 `evidence.json`。`quote` 照抄原文，數字一定要在裡面；只有圖、沒有數字的不要自己量。
3. 進退階加到 `steps.json`。有研究直接比過才寫 `study`；從別的數字推的寫 `inferred`；多加重量這種寫 `definition`；其他寫 `coach`。`study`、`inferred` 要有出處。
4. App 裡用的 `../ladder.json` 每一條都要在 `steps.json`，檢查會擋。
5. `node standards/graph/build.mjs`，再 `npm test`。

## 做成 sqlite 檔

`sqlite3 graph.sqlite < graph.sql`

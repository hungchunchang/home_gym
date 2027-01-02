# 動作關係圖

動作、練到的肌肉、研究量到的數字、作者寫的比較、進退階，全部放在一個 SQL 資料庫。圖是從資料庫查出來的：一段 SQL 回傳 `a`、`b` 兩個動作，就是一條線，換一段 SQL 就是另一張圖。

這是第二版：192 個動作、29 條肌肉、560 篇研究、3,186 筆數字、1,256 句比較、171 條進退階。每一筆數字和比較都附原文照抄的那一句，重查過一遍。

| 檔案 | 內容 |
|---|---|
| `moves.json` | 動作：哪一組（`group`）、器材（`gear`）、姿勢（`pose`）、主要肌肉（`main`）、協助肌肉（`assist`）；`roles_basis` 是這些肌肉照肌電研究（`emg`）還是照動作的做法（`anatomy`）標的；`lib` 是 App 動作庫的編號；`key` 是同義詞表的那一列（沒有就是空字串）；`alone` 是沒有接進退階的原因 |
| `muscles.json` | 肌肉和部位（`region`）；`lib` 是 App 動作庫用的部位名 |
| `studies.json` | 研究：作者、年、篇名、連結、DOI、有沒有在 Crossref 核對過（`crossref`）、讀到全文還是摘要（`read`）、人數（`n`）、受試者（`who`）、研究類型（`design`）、更正通知（`notices`） |
| `evidence/<組>.json` | 每一筆研究數字：哪個動作、哪條肌肉、多少、什麼條件，附原文（`quote`，表格的欄名在 `head`）。3 千多列放一個檔太大，照動作的組（`moves.json` 的 `group`）拆成 14 個檔，一列要放在它的動作那一組的檔裡；編號（`e…`）是整個資料夾一起編的 |
| `compare.json` | 作者自己寫的比較，一句一列：`hi` 比 `lo` 多（`rel` 是 `>`）或沒有差別（`=`），附原文 |
| `steps.json` | 進退階：`easy` 到 `hard`、差在哪（`why`）、依據（`basis`）、出處（`refs`）、是不是跳階（`skip`） |
| `gaps.json` | 找過、沒找到或不夠的地方 |
| `schema.sql` | 資料表和畫圖用的 view |
| `build.mjs` | 檢查，並做出 `graph.sql`（不進 git） |
| `page.html` | 互動的圖，讀第二版的資料庫，要跟 `graph.txt`（就是 `graph.sql`）、`sql-asm.js`（npm 的 `sql.js`，1.13.0）放在一起。選一種關係和一個部位畫圖；點一個動作，看它的肌電、進退階、每一筆數字和比較的原文和文獻連結；也可以自己寫 SQL 畫 |

json 都是一列一行，方便看差異。選填的欄位沒有值就不寫。

## 資料表

| 表 | 一列是什麼 |
|---|---|
| `regions` | 部位（胸、肩、背、手臂、核心、髖臀、腿、頸），`id` 就是中文名 |
| `muscles` | 肌肉，屬於哪個部位 |
| `moves` | 動作 |
| `move_lib` | 動作對到 App 動作庫的哪個編號 |
| `roles` | 動作的主要（`main`）或協助（`assist`）肌肉，`seq` 是寫的順序 |
| `studies` | 研究 |
| `notices` | 研究的更正通知（種類、日期、DOI） |
| `evidence` | 一個數字 |
| `compare` | 作者寫的一句比較 |
| `steps` | 一條進退階 |
| `step_refs` | 進退階的出處：哪一篇、說了什麼、原文 |
| `gaps` | 一個動作找過、沒找到的一段說明 |
| `whys` | 進退階差在哪的 12 種說法 |
| `bases` | 四種依據的中文 |

json 的欄位名是 SQL 保留字的，在資料庫裡換了名字：

| json | 資料庫 |
|---|---|
| `moves.json` 的 `group` | `moves.family` |
| `moves.json` 的 `key` | `moves.name_key` |
| `evidence`、`compare` 的 `where` | `place` |
| `moves.json` 的 `main`、`assist` | `roles` 表 |
| `moves.json` 的 `lib` | `move_lib` 表 |
| `studies.json` 的 `notices` | `notices` 表 |
| `steps.json` 的 `refs` | `step_refs` 表 |

## 畫圖用的 view

每一個都回傳 `a`、`b` 兩個動作，後面是說明這條線的欄位。

| view | 線的意思 | 其他欄位 |
|---|---|---|
| `edge_muscle` | 兩個動作主要都練到同一條肌肉 | `muscle`、`region` |
| `edge_region` | 兩個動作主要練到同一個部位 | `region` |
| `edge_step` | 進退階，`a` 比較簡單、`b` 比較難 | `why`、`basis`、`skip` |
| `edge_similar` | 練的肌肉有多像 | `score`（0 到 1） |
| `edge_study` | 同一篇研究量過或比過這兩個動作 | `n`（幾篇） |
| `edge_more` | 作者寫 `a` 比 `b` 多 | `muscle`、`measure`、`n`（幾句）、`studies`（幾篇） |
| `edge_same` | 作者寫兩個動作沒有差別 | 同上 |

`edge_similar` 的算法：主要肌肉算 2 分、協助肌肉算 1 分；兩個動作每條肌肉取比較小的分數加起來，除以取比較大的分數加起來。兩個動作標的肌肉完全一樣是 1，沒有任何一條相同就沒有這條線。只用 `roles`（每個動作都有），不用研究的數字，所以研究多的動作不會因此比較像或比較不像別人。

`edge_more` 的「多」要看 `measure`：肌電是用力比較多，`growth` 是長得比較多，`load` 是比較重，`moment`、`force` 是力矩或受力比較大，`sway` 是晃得比較多。不同研究的結論相反時，兩個方向各有一列。`edge_same` 的 `a`、`b` 照 id 的字母順序排。

其他的 view：

| view | 內容 |
|---|---|
| `move_region` | 每個動作對每個部位是 `main`（那個部位有主要肌肉）還是 `assist`；畫「一邊是動作、一邊是部位」的圖用 |
| `emg` | 每個動作每條肌肉的肌電：各篇研究的中位數（`pct`）、幾篇（`n`）、各篇裡最低和最高（`lo`、`hi`） |
| `emg_study` | `emg` 的上一步：每篇研究對一個動作、一條肌肉的平均 |
| `trains` | 每個動作練到哪些肌肉：`strength` 3 是主要，2 是協助（或沒標、但 `emg` 的中位數超過 40%），1 是沒標但超過 20% |
| `level` | 每個動作在進退階裡，前面最多接幾階（`lv`）；跳階的不算 |
| `move_summary` | 每個動作有幾篇研究、幾筆數字、幾句比較、前面接幾個比較簡單的（`easier`）、後面接幾個比較難的（`harder`）、有沒有進退階 |
| `study_moves` | 每篇研究量過或比過哪些動作 |

`emg` 的取法：只取 `unit` 是 `%MVIC`、`stat` 是 `mean` 的列。同一篇研究對同一個動作、同一條肌肉有好幾列（不同條件、不同階段、同一條肌肉的不同部分）先取平均，再取各篇的中位數。峰值、沒寫清楚是平均還是峰值的、不是以最大自主收縮為基準的（`%other`、`ratio`）都不算進來；有 `doubt` 的列有算。不同研究的 %MVIC 做法不同（最大自主收縮怎麼測、負重多少、取哪一段），不能直接比，只能看大概。

`level` 只在同一串進退階裡有意義，不同部位的第 3 階不是一樣難。

## 欄位的意思

`measure`（量的是什麼）：

| 值 | 意思 | `muscle` |
|---|---|---|
| `emg` | 肌電，肌肉用了多少力 | 一定有 |
| `growth` | 訓練幾週後肌肉變大多少（超音波厚度、MRI 截面積或體積） | 一定有 |
| `load` | 舉得起的重量，或手腳撐了體重的多少 | 沒有 |
| `moment` | 關節力矩 | 沒有 |
| `force` | 關節或脊椎的受力、地面的反作用力；用模型估計某條肌肉出多少力的，才有 `muscle` | 多半沒有 |
| `sway` | 重心或身體晃多少 | 沒有 |

- `unit`：肌電的 `%MVIC` 是以最大自主收縮為基準的百分比；`%other` 是以別的為基準（某個動作的峰值、1RM 時的肌電），基準寫在 `cond`；`ratio` 是比例，乘 `scale`（100）才是百分比。`growth` 是 `%`。其他照原文的單位，數字不換算，但同一個單位只用一種寫法：力矩 `N·m`（每公斤體重 `N·m/kg`、除以體重 `N·m/BW`）、角度 `°`、角速度 `°/s`、體重的倍數 `BW`。允許的值列在 `build.mjs` 的 `UNITS`。
- `scale`：`value` 乘它才是百分比，值都是 100。只有兩種列有：`unit` 是 `ratio` 的，和 `load` 裡 `unit` 是 `BW` 的（手撐了體重的幾倍、1RM 是體重的幾倍；`value` 0.55、`scale` 100 就是 55 %BW，可以和寫成 `%BW` 的列比）。其他列不寫。
- `stat`：`mean` 整段平均、`peak` 峰值、`unknown` 原文沒寫清楚。
- `phase`：`whole` 整個動作或沒分、`con` 向心、`ecc` 離心、`iso` 撐著不動。
- `value`、`sd`：數字和標準差，一定在 `quote` 裡找得到。
- `part`：原文寫的肌肉名（例如股外側肌算在 `quad`，`part` 是 vastus lateralis）。
- `cond`、`load`：做法和條件、負重。
- `where`：在原文哪裡（Table 2、Results、摘要）。
- `quote`：原文照抄的那一句或表格的那一列；`head` 是表格的欄名。
- `read`：這一列是從全文（`full`）還是只從摘要（`abstract`）抄的。
- `audit`：對著原文再核對一次的結果。`ok` 沒問題，`fix` 核對時改過，`adj` 是核對後補進來的列。
- `doubt`：核對後還有疑問的地方（動作對得不完全、原表可能印錯、只有摘要看不到條件）。有寫的列要小心用。
- `secondhand`：這個數字是這篇研究轉述別篇的，寫的是原本那一篇。
- `rel`（比較）：`>` 是作者寫 `hi` 顯著比 `lo` 多，`=` 是作者明說沒有顯著差異。`says` 是這一句在說什麼。
- `crossref`（研究）：`ok` 是 DOI 在 Crossref 查得到、篇名對得上；`not-found` 查不到；`no-doi` 連結不是 DOI。
- `notices`（研究）：更正通知，`kind` 是 `correction`、`corrigendum`、`author-correction`。被撤稿或有關切聲明的研究不收。
- `skip`（進退階）：跳階。A 到 C 另外有一條經過中間動作的路（A 到 B 到 C），A 到 C 這一條就是跳階，要標 `skip: true`。有研究直接比過的跳階才留；其他的不留，特別決定要留的寫 `skip_note` 說明原因，並列在 `build.mjs` 的 `KEPT_SKIPS`。

`basis`（進退階的依據），從嚴：

| 值 | 意思 |
|---|---|
| `study` 研究直接比過 | 同一批人直接比過這兩個動作，而且量的是難度本身：舉得起的重量、手腳承受體重的比例、力矩或力、做得到的次數、自覺費力、晃動。方向和這一條一致 |
| `inferred` 照研究數字推的 | 有研究的數字，但不到上面的標準：兩個動作不是同一篇比的，或直接比過、但比的只有肌電 |
| `definition` 照動作定義 | 同一個動作多拿重量、把輔助拿掉這一類，不用研究也知道比較難 |
| `coach` 教練常規 | 沒有找到研究，照一般的教法排 |

`study`、`inferred` 一定有出處（`refs`）。`why` 是差在哪，12 種：重量變大、更不穩、要跪、多了轉體、下背負擔、前腳負擔、膝蓋負擔、活動範圍更大、舉過頭、力臂變長、要快要跳、技術協調。

## 查詢範例

每一段回傳 `a`、`b`，就是一張圖。

```sql
-- 有研究依據的進退階
SELECT a, b, why, basis FROM edge_step WHERE basis IN ('study', 'inferred') AND skip = 0;

-- 練胸的動作：主要練到同一條肌肉的連起來
SELECT a, b, muscle FROM edge_muscle WHERE region = '胸';

-- 跟伏地挺身最像的 10 個動作（找替代動作）
SELECT a, b, score FROM edge_similar WHERE 'push-up' IN (a, b) ORDER BY score DESC LIMIT 10;

-- 至少 3 篇研究一起量過的動作
SELECT a, b, n FROM edge_study WHERE n >= 3;

-- 臀大肌：至少兩篇研究的作者寫 a 的肌電比 b 高
SELECT a, b, n, studies FROM edge_more WHERE muscle = 'glute-max' AND measure = 'emg' AND studies >= 2;

-- 一邊是動作、一邊是部位
SELECT move AS a, region AS b, muscles FROM move_region WHERE role = 'main';

-- 徒手的核心動作，主要練到同一個部位的連起來
SELECT e.a, e.b, e.region FROM edge_region e JOIN moves x ON x.id = e.a JOIN moves y ON y.id = e.b
WHERE e.region = '核心' AND x.gear = '徒手' AND y.gear = '徒手';

-- 研究的結論打架的：有人寫 a 比 b 多，也有人寫 b 比 a 多
SELECT m.a, m.b, m.muscle, m.measure, m.studies, r.studies AS against FROM edge_more m
JOIN edge_more r ON r.a = m.b AND r.b = m.a AND r.muscle IS m.muscle AND r.measure = m.measure WHERE m.a < m.b;
```

不是線的也可以查：

```sql
-- 槓鈴深蹲每條肌肉的肌電（各篇的中位數）
SELECT muscle, pct, n, lo, hi FROM emg WHERE move = 'squat' ORDER BY pct DESC;

-- 伏地挺身的下一階，和每一階的出處
SELECT s.hard, w.zh AS why, b.zh AS basis, r.says, t.authors, t.year, t.url FROM steps s
JOIN whys w ON w.id = s.why JOIN bases b ON b.id = s.basis
LEFT JOIN step_refs r ON r.step = s.id LEFT JOIN studies t ON t.id = r.study WHERE s.easy = 'push-up';
```

## 加資料

1. 研究加到 `studies.json`。`url` 用 DOI 的連結（`https://doi.org/…`），`doi` 是後面那一段（DOI 裡有 `<`、`>` 這類字元的，`url` 裡寫成 `%3C`、`%3E`，`doi` 照原樣）；沒有 DOI 的 `doi` 寫 `null`、`crossref` 寫 `no-doi`。DOI 要在 Crossref 查過是同一篇才寫 `ok`，並看有沒有被撤回或發出關切聲明（有的不收）；有更正通知的寫進 `notices`。
2. 數字加到 `evidence/<動作的組>.json`，`id` 接在最大的編號後面（拿掉的編號不重用）。`quote` 照抄原文，`value` 一定要在裡面；只有圖、沒有數字的不要自己量。肌電和肌肉長大要寫 `muscle`。
3. 作者寫的比較加到 `compare.json`。作者明寫顯著才算 `>`，明寫沒有顯著差異才算 `=`。
4. 進退階加到 `steps.json`，`basis` 照上面的定義從嚴寫，`study`、`inferred` 要有出處。加了以後如果有別的進退階變成跳階，檢查會指出來。
5. App 用的 `../ladder.json` 每一條在 `steps.json` 都要走得到（直接一條，或經過中間幾階），檢查會擋。
6. `node standards/graph/build.mjs`，再 `node --test cli/test/graph.test.mjs`。

說明文字只用臺灣繁體中文，檢查會擋常見的簡體字。整理資料時的過程欄位（誰抄的、核對的紀錄）不放進這個資料夾，檢查也會擋。

說明文字（`cond`、`doubt`、`note`、`says`、`who`、`gaps.json` 的 `say`、`alone`）寫的是資料本身：原文哪裡沒寫清楚、只讀到摘要、這份資料沒有哪個動作。整理時的用語不要寫進來，例如誰抄的、請誰決定、第幾輪找的、哪個網站當時連不上、內部的檔名；檢查會擋，字眼列在 `build.mjs` 的 `PROCESS_WORDS`（`quote`、`head`、篇名這些照抄原文的欄位不查）。

## 做成 sqlite 檔

`sqlite3 graph.sqlite < graph.sql`

沒有 `sqlite3` 指令的話：`node standards/graph/build.mjs --sqlite graph.sqlite`（用 Node 內建的 sqlite；檔案已經在的話不會覆蓋）。

## 資料的限制

- 560 篇裡有 250 篇只讀到摘要（`read` 是 `abstract`），看不到做法的細節，數字和比較也比較少。
- 3,186 筆數字裡 396 筆、1,256 句比較裡 230 句有 `doubt`。
- 不同研究的 %MVIC 不能直接比。每篇研究的人數不多（有寫人數的 540 篇，中位數 19 人）；受試者是誰寫在 `studies` 的 `who`，結果不一定能套到別的族群。
- 29 個動作沒有任何數字，其中 13 個連比較都沒有，原因寫在 `gaps.json`。有 56 個動作的主要、協助肌肉是照動作的做法標的（`roles_basis` 是 `anatomy`），不是照研究。
- 進退階 171 條裡，研究直接比過的只有 30 條，教練常規的有 54 條。
- 50 篇的連結不是 DOI（是 PubMed、PMC 或出版社的網頁），1 篇的 DOI 在 Crossref 查不到；6 篇有更正通知。
- 單位照原文收，寫法統一了，但數字沒有換算成同一種；要比大小只能在同一篇、同一個單位裡比。

-- 動作關係資料庫（第二版）：192 個動作、29 條肌肉、研究量到的數字、作者寫的比較、進退階，各是一張表。
-- 要畫哪一種圖，就查哪一種關係：下面每一個 edge_ 開頭的 view 都回傳 a、b 兩個動作（一列就是一條線），再加上說明那條線的欄位。
-- SQLite；Cloudflare D1 也能直接匯入。資料由 build.mjs 從同資料夾的 json 產生，不要直接改 graph.sql。
-- JSON 的欄位名在這裡換了名字的（SQL 保留字）：group → family、where → place、key → name_key。

-- 部位（id 就是中文名）和肌肉；lib 是 App 動作庫用的部位名
CREATE TABLE regions (id TEXT PRIMARY KEY, seq INTEGER NOT NULL);
CREATE TABLE muscles (id TEXT PRIMARY KEY, zh TEXT NOT NULL, en TEXT NOT NULL, lib TEXT NOT NULL, region TEXT NOT NULL REFERENCES regions(id), seq INTEGER NOT NULL);
-- 進退階差在哪（whys）、依據是什麼（bases）
CREATE TABLE whys (id TEXT PRIMARY KEY, zh TEXT NOT NULL);
CREATE TABLE bases (id TEXT PRIMARY KEY, zh TEXT NOT NULL, seq INTEGER NOT NULL);
-- 動作。family：哪一組；pose：姿勢；roles_basis：主要、協助肌肉是照肌電研究（emg）還是照動作的做法（anatomy）標的；
-- name_key：同義詞表的那一列（ex_…），接得到使用者自己的動作和紀錄；alone：沒有接進退階的原因
CREATE TABLE moves (id TEXT PRIMARY KEY, zh TEXT NOT NULL, en TEXT NOT NULL, family TEXT NOT NULL, gear TEXT NOT NULL, pose TEXT NOT NULL,
  roles_basis TEXT NOT NULL CHECK (roles_basis IN ('emg','anatomy')), name_key TEXT, alone TEXT, seq INTEGER NOT NULL);
-- 動作對到 App 動作庫的哪幾個編號（一個編號只屬於一個動作）
CREATE TABLE move_lib (move TEXT NOT NULL REFERENCES moves(id), lib TEXT PRIMARY KEY);
-- 每個動作的主要（main）和協助（assist）肌肉；seq 是寫的順序，第一條主要肌肉排最前面
CREATE TABLE roles (move TEXT NOT NULL REFERENCES moves(id), muscle TEXT NOT NULL REFERENCES muscles(id), role TEXT NOT NULL CHECK (role IN ('main','assist')), seq INTEGER NOT NULL, PRIMARY KEY (move, muscle));
-- 研究。read：讀到全文（full）還是只有摘要（abstract）；crossref：DOI 在 Crossref 查到而且篇名對得上（ok）、查不到（not-found）、
-- 連結不是 DOI（no-doi）；n：人數；who：受試者；design：研究類型
CREATE TABLE studies (id TEXT PRIMARY KEY, authors TEXT NOT NULL, year INTEGER NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, doi TEXT,
  crossref TEXT NOT NULL CHECK (crossref IN ('ok','not-found','no-doi')), read TEXT NOT NULL CHECK (read IN ('full','abstract')),
  n INTEGER, who TEXT, design TEXT CHECK (design IN ('emg','hypertrophy','biomech','review','other')));
-- 研究的更正通知（沒有撤稿的；撤稿的研究不收）
CREATE TABLE notices (study TEXT NOT NULL REFERENCES studies(id), kind TEXT NOT NULL CHECK (kind IN ('correction','corrigendum','author-correction')), date TEXT NOT NULL, doi TEXT NOT NULL, PRIMARY KEY (study, doi));
-- 一個數字一列。measure：量的是什麼；muscle 只有肌電（emg）、肌肉長大（growth）一定有，force 是模型估計的肌肉力時才有，其他是 NULL；
-- part：原文寫的肌肉名；quote：原文照抄的那一句（value 一定在裡面），head：表格的欄名；place：在原文哪裡；
-- scale：value 要乘多少才是百分比，都是 100；只有 unit 是 ratio 的列、和 load 裡 unit 是 BW（體重的倍數）的列有，其他是 NULL；
-- audit：對著原文再核對一次的結果（ok 沒問題、fix 核對時改過、adj 核對後補進來的列）；
-- doubt：核對後還有疑問的地方；secondhand：這個數字是這篇轉述別篇的
CREATE TABLE evidence (id TEXT PRIMARY KEY, move TEXT NOT NULL REFERENCES moves(id), muscle TEXT REFERENCES muscles(id), part TEXT, study TEXT NOT NULL REFERENCES studies(id),
  measure TEXT NOT NULL CHECK (measure IN ('emg','growth','load','moment','force','sway')), unit TEXT NOT NULL,
  stat TEXT NOT NULL CHECK (stat IN ('mean','peak','unknown')), phase TEXT NOT NULL CHECK (phase IN ('whole','con','ecc','iso')),
  value REAL NOT NULL, sd REAL, scale REAL, cond TEXT, load TEXT, place TEXT NOT NULL, quote TEXT NOT NULL, head TEXT,
  read TEXT NOT NULL CHECK (read IN ('full','abstract')), audit TEXT NOT NULL CHECK (audit IN ('ok','fix','adj')), doubt TEXT, secondhand TEXT,
  CHECK (muscle IS NOT NULL OR measure NOT IN ('emg','growth')), CHECK (muscle IS NULL OR measure IN ('emg','growth','force')),
  CHECK (scale IS NULL OR scale = 100), CHECK ((scale IS NOT NULL) = (unit = 'ratio' OR (measure = 'load' AND unit = 'BW'))));
-- 作者自己寫的比較，一句一列：hi 比 lo 多（rel 是 >），或沒有差別（rel 是 =）。says：這一句在說什麼；quote：原文
CREATE TABLE compare (id TEXT PRIMARY KEY, study TEXT NOT NULL REFERENCES studies(id), hi TEXT NOT NULL REFERENCES moves(id), rel TEXT NOT NULL CHECK (rel IN ('>','=')), lo TEXT NOT NULL REFERENCES moves(id),
  muscle TEXT REFERENCES muscles(id), part TEXT, measure TEXT NOT NULL CHECK (measure IN ('emg','growth','load','moment','force','sway')),
  cond TEXT, place TEXT NOT NULL, says TEXT NOT NULL, quote TEXT NOT NULL,
  read TEXT NOT NULL CHECK (read IN ('full','abstract')), audit TEXT NOT NULL CHECK (audit IN ('ok','fix','adj')), doubt TEXT, secondhand TEXT,
  CHECK (hi <> lo), CHECK (muscle IS NOT NULL OR measure NOT IN ('emg','growth')), CHECK (muscle IS NULL OR measure IN ('emg','growth','force')));
-- 進退階：easy 比 hard 簡單。skip = 1 是跳階（另外有一條經過中間動作的路）；skip_note：不是 study 的跳階為什麼留著
CREATE TABLE steps (id TEXT PRIMARY KEY, easy TEXT NOT NULL REFERENCES moves(id), hard TEXT NOT NULL REFERENCES moves(id), why TEXT NOT NULL REFERENCES whys(id), basis TEXT NOT NULL REFERENCES bases(id),
  skip INTEGER NOT NULL DEFAULT 0 CHECK (skip IN (0, 1)), skip_note TEXT, note TEXT, UNIQUE (easy, hard), CHECK (easy <> hard));
CREATE TABLE step_refs (step TEXT NOT NULL REFERENCES steps(id), seq INTEGER NOT NULL, study TEXT NOT NULL REFERENCES studies(id), says TEXT NOT NULL, quote TEXT NOT NULL, PRIMARY KEY (step, seq));
-- 找過、沒找到或不夠的地方（一個動作可以有好幾段）
CREATE TABLE gaps (id INTEGER PRIMARY KEY, move TEXT NOT NULL REFERENCES moves(id), say TEXT NOT NULL);
CREATE INDEX evidence_move ON evidence(move, muscle);
CREATE INDEX evidence_study ON evidence(study);
CREATE INDEX compare_hi ON compare(hi);
CREATE INDEX compare_lo ON compare(lo);
CREATE INDEX compare_study ON compare(study);
CREATE INDEX steps_hard ON steps(hard);
CREATE INDEX roles_muscle ON roles(muscle);
CREATE INDEX gaps_move ON gaps(move);

-- 每篇研究對一個動作、一條肌肉量到的平均肌電：只取 unit 是 %MVIC、stat 是 mean 的列；同一篇有好幾列（不同條件、不同階段、同一條肌肉的不同部分）先取平均
CREATE VIEW emg_study AS
SELECT move, muscle, study, ROUND(AVG(value), 1) AS pct, COUNT(*) AS n_rows FROM evidence
WHERE measure = 'emg' AND unit = '%MVIC' AND stat = 'mean' GROUP BY move, muscle, study;
-- 各篇的中位數（pct）、幾篇（n）、各篇裡最低和最高（lo、hi）。不同研究的 %MVIC 做法不同，只能看大概
CREATE VIEW emg AS
SELECT move, muscle, ROUND(AVG(pct), 1) AS pct, MAX(n) AS n, MIN(lo) AS lo, MAX(hi) AS hi FROM (
  SELECT move, muscle, pct, ROW_NUMBER() OVER (PARTITION BY move, muscle ORDER BY pct) AS i, COUNT(*) OVER (PARTITION BY move, muscle) AS n,
    MIN(pct) OVER (PARTITION BY move, muscle) AS lo, MAX(pct) OVER (PARTITION BY move, muscle) AS hi FROM emg_study)
WHERE i IN ((n + 1) / 2, (n + 2) / 2) GROUP BY move, muscle;
-- 動作練到的肌肉：strength 3 是主要、2 是協助（或沒標、但研究量到的中位數超過 40%）、1 是沒標但超過 20%
CREATE VIEW trains AS
SELECT move, muscle, role, strength, pct, n FROM (
  SELECT k.move, k.muscle, r.role, e.pct, COALESCE(e.n, 0) AS n,
    CASE WHEN r.role = 'main' THEN 3 WHEN r.role = 'assist' OR e.pct > 40 THEN 2 WHEN e.pct > 20 THEN 1 ELSE 0 END AS strength
  FROM (SELECT move, muscle FROM roles UNION SELECT move, muscle FROM emg) k
  LEFT JOIN roles r USING (move, muscle) LEFT JOIN emg e USING (move, muscle)) WHERE strength > 0;
-- 每個動作對每個部位：那個部位有主要肌肉就是 main，只有協助肌肉是 assist；muscles 是標了幾條（畫「節點是動作、邊是部位」的圖用）
CREATE VIEW move_region AS
SELECT r.move, u.region, CASE WHEN SUM(r.role = 'main') > 0 THEN 'main' ELSE 'assist' END AS role, COUNT(*) AS muscles
FROM roles r JOIN muscles u ON u.id = r.muscle GROUP BY r.move, u.region;
-- 同一篇研究量過或比過的動作（evidence 的 move、compare 的 hi 和 lo）
CREATE VIEW study_moves AS
SELECT study, move FROM evidence UNION SELECT study, hi FROM compare UNION SELECT study, lo FROM compare;

-- 線一：肌肉。兩個動作主要都練到同一條肌肉，一條肌肉一條線
CREATE VIEW edge_muscle AS
SELECT x.move AS a, y.move AS b, x.muscle, u.region FROM roles x JOIN roles y ON y.muscle = x.muscle AND x.move < y.move JOIN muscles u ON u.id = x.muscle
WHERE x.role = 'main' AND y.role = 'main';
-- 線二：部位。兩個動作主要練到同一個部位，一個部位一條線
CREATE VIEW edge_region AS
SELECT x.move AS a, y.move AS b, x.region FROM move_region x JOIN move_region y ON y.region = x.region AND x.move < y.move
WHERE x.role = 'main' AND y.role = 'main';
-- 線三：進退階。a 比較簡單、b 比較難
CREATE VIEW edge_step AS SELECT easy AS a, hard AS b, why, basis, skip FROM steps;
-- 線四：像不像。主要肌肉算 2 分、協助肌肉算 1 分，兩個動作每條肌肉取比較小的分數加起來，除以取比較大的分數加起來（0 到 1，找替代動作用）
CREATE VIEW edge_similar AS
WITH w AS (SELECT move, muscle, CASE role WHEN 'main' THEN 2 ELSE 1 END AS w FROM roles),
  t AS (SELECT move, SUM(w) AS t FROM w GROUP BY move),
  p AS (SELECT x.move AS a, y.move AS b, SUM(MIN(x.w, y.w)) AS m FROM w x JOIN w y ON y.muscle = x.muscle AND x.move < y.move GROUP BY x.move, y.move)
SELECT p.a, p.b, ROUND(1.0 * p.m / (ta.t + tb.t - p.m), 2) AS score FROM p JOIN t ta ON ta.move = p.a JOIN t tb ON tb.move = p.b;
-- 線五：研究。同一篇研究量過或比過這兩個動作，n 是幾篇
CREATE VIEW edge_study AS
SELECT x.move AS a, y.move AS b, COUNT(*) AS n FROM study_moves x JOIN study_moves y ON y.study = x.study AND x.move < y.move GROUP BY x.move, y.move;
-- 線六：作者寫 a 比 b 多（哪條肌肉、量的是什麼、n 句、studies 篇）。不同研究的結論相反時，兩個方向各有一列
CREATE VIEW edge_more AS
SELECT hi AS a, lo AS b, muscle, measure, COUNT(*) AS n, COUNT(DISTINCT study) AS studies FROM compare WHERE rel = '>' GROUP BY hi, lo, muscle, measure;
-- 線七：作者寫兩個動作沒有差別（a、b 照 id 的字母順序排）
CREATE VIEW edge_same AS
SELECT MIN(hi, lo) AS a, MAX(hi, lo) AS b, muscle, measure, COUNT(*) AS n, COUNT(DISTINCT study) AS studies FROM compare WHERE rel = '=' GROUP BY MIN(hi, lo), MAX(hi, lo), muscle, measure;

-- 階數：從最簡單的往上數，最長的那條路走了幾步；跳階（skip = 1）的不算。只在同一串進退階裡有意義
CREATE VIEW level AS
WITH RECURSIVE w(move, lv) AS (SELECT id, 0 FROM moves WHERE id NOT IN (SELECT hard FROM steps WHERE skip = 0)
  UNION SELECT s.hard, w.lv + 1 FROM w JOIN steps s ON s.easy = w.move WHERE s.skip = 0)
SELECT move, MAX(lv) AS lv FROM w GROUP BY move;
-- 每個動作的資料量：幾篇研究、幾筆數字、幾句比較、前面接幾個比較簡單的（easier）、後面接幾個比較難的（harder）、有沒有進退階
CREATE VIEW move_summary AS
WITH st AS (SELECT move, COUNT(*) AS n FROM study_moves GROUP BY move),
  ev AS (SELECT move, COUNT(*) AS n FROM evidence GROUP BY move),
  cp AS (SELECT move, COUNT(*) AS n FROM (SELECT hi AS move FROM compare UNION ALL SELECT lo FROM compare) GROUP BY move),
  up AS (SELECT hard AS move, COUNT(*) AS n FROM steps GROUP BY hard),
  dn AS (SELECT easy AS move, COUNT(*) AS n FROM steps GROUP BY easy)
SELECT m.id AS move, m.zh, COALESCE(st.n, 0) AS studies, COALESCE(ev.n, 0) AS evidence, COALESCE(cp.n, 0) AS compare,
  COALESCE(up.n, 0) AS easier, COALESCE(dn.n, 0) AS harder, COALESCE(up.n, 0) + COALESCE(dn.n, 0) > 0 AS has_step
FROM moves m LEFT JOIN st ON st.move = m.id LEFT JOIN ev ON ev.move = m.id LEFT JOIN cp ON cp.move = m.id LEFT JOIN up ON up.move = m.id LEFT JOIN dn ON dn.move = m.id;

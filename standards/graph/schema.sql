-- 動作關係資料庫：一個動作存一次，練到的肌肉、進退階、文獻各是一張表；要畫哪一種圖，就挑哪一種關係。
-- SQLite，Cloudflare D1 也能直接匯入。資料由 build.mjs 從同資料夾的 json 產生，不要直接改 graph.sql。

CREATE TABLE muscles (id TEXT PRIMARY KEY, zh TEXT NOT NULL, en TEXT NOT NULL, lib TEXT NOT NULL, region TEXT NOT NULL);
-- key：同義詞表那一列（ex_…），接得到使用者自己的動作和紀錄；alone：沒有接進退階的原因；gap：查過但沒找到的
CREATE TABLE moves (id TEXT PRIMARY KEY, zh TEXT NOT NULL, en TEXT NOT NULL, family TEXT NOT NULL, gear TEXT NOT NULL, stance TEXT NOT NULL, key TEXT, alone TEXT, gap TEXT);
-- 動作庫的全部動作；move 是空的代表還沒有對到上面那 167 個。muscle 是動作庫自己標的部位，沒有出處
CREATE TABLE library (id TEXT PRIMARY KEY, zh TEXT, en TEXT, ja TEXT, gear TEXT, cat TEXT, muscle TEXT, move TEXT REFERENCES moves(id));
-- 依動作的定義（哪些關節在動）標的主要和協助肌肉
CREATE TABLE roles (move TEXT NOT NULL REFERENCES moves(id), muscle TEXT NOT NULL REFERENCES muscles(id), role TEXT NOT NULL CHECK (role IN ('main','assist')), PRIMARY KEY (move, muscle));
CREATE TABLE studies (id TEXT PRIMARY KEY, authors TEXT NOT NULL, year INTEGER NOT NULL, title TEXT NOT NULL, url TEXT NOT NULL, read TEXT NOT NULL CHECK (read IN ('full','abstract')), n INTEGER, who TEXT, design TEXT);
-- 一個數字一列。quote 是原文逐字，head 是表格的欄名；doubt 是核對時還有疑問的地方
CREATE TABLE evidence (id INTEGER PRIMARY KEY, move TEXT NOT NULL REFERENCES moves(id), muscle TEXT NOT NULL REFERENCES muscles(id), study TEXT NOT NULL REFERENCES studies(id),
  measure TEXT NOT NULL CHECK (measure IN ('emg','growth','moment','force')), unit TEXT NOT NULL, stat TEXT NOT NULL, value REAL NOT NULL, sd REAL, cond TEXT, load TEXT, quote TEXT NOT NULL, head TEXT, doubt TEXT);
-- 進退階：easy 比 hard 簡單；why 差在哪；basis：study 直接比過、inferred 照數字推的、definition 照動作定義、coach 教練經驗
CREATE TABLE steps (id INTEGER PRIMARY KEY, easy TEXT NOT NULL REFERENCES moves(id), hard TEXT NOT NULL REFERENCES moves(id), why TEXT NOT NULL, basis TEXT NOT NULL CHECK (basis IN ('study','inferred','definition','coach')), note TEXT, UNIQUE (easy, hard), CHECK (easy <> hard));
CREATE TABLE step_refs (step INTEGER NOT NULL REFERENCES steps(id), study TEXT NOT NULL REFERENCES studies(id), says TEXT NOT NULL, quote TEXT NOT NULL);
CREATE TABLE whys (id TEXT PRIMARY KEY, zh TEXT NOT NULL);
CREATE INDEX evidence_move ON evidence(move, muscle);
CREATE INDEX evidence_study ON evidence(study);
CREATE INDEX steps_hard ON steps(hard);

-- 每篇研究對一個動作、一塊肌肉量到的肌電（%MVIC）。同一篇有平均就用平均，沒有才用沒寫清楚的、最後才用峰值；幾種做法取平均
CREATE VIEW emg_study AS
SELECT move, muscle, study, stat, AVG(value) AS pct FROM (
  SELECT e.*, DENSE_RANK() OVER (PARTITION BY move, muscle, study ORDER BY CASE stat WHEN 'mean' THEN 0 WHEN 'unknown' THEN 1 ELSE 2 END) AS pick
  FROM evidence e WHERE measure = 'emg' AND unit = '%MVIC') WHERE pick = 1 GROUP BY move, muscle, study, stat;
-- 各篇的中位數；peak = 1 代表只有峰值（會比平均高，不拿來升級）
CREATE VIEW emg AS
SELECT move, muscle, ROUND(AVG(pct), 1) AS pct, MAX(n) AS n, MIN(pk) AS peak FROM (
  SELECT *, ROW_NUMBER() OVER (PARTITION BY move, muscle ORDER BY pct) AS i, COUNT(*) OVER (PARTITION BY move, muscle) AS n, MIN(stat = 'peak') OVER (PARTITION BY move, muscle) AS pk FROM emg_study)
WHERE i IN ((n + 1) / 2, (n + 2) / 2) GROUP BY move, muscle;
-- 動作練到的肌肉：strength 3 主要、2 協助、1 只有研究量到中等用力。沒標的，研究量到平均超過 40% 也算 2
CREATE VIEW trains AS
SELECT move, muscle, role, strength, pct, n, peak FROM (
  SELECT k.move, k.muscle, r.role, e.pct, COALESCE(e.n, 0) AS n, COALESCE(e.peak, 0) AS peak,
    CASE WHEN r.role = 'main' THEN 3 WHEN r.role = 'assist' OR (e.pct > 40 AND e.peak = 0) THEN 2 WHEN e.pct > 20 THEN 1 ELSE 0 END AS strength
  FROM (SELECT move, muscle FROM roles UNION SELECT move, muscle FROM emg) k
  LEFT JOIN roles r USING (move, muscle) LEFT JOIN emg e USING (move, muscle)) WHERE strength > 0;
-- 關係一：部位。兩個動作的主要肌肉有同一塊就連起來，一塊肌肉一條邊
CREATE VIEW edge_muscle AS
SELECT a.move AS a, b.move AS b, a.muscle FROM trains a JOIN trains b ON a.muscle = b.muscle AND a.move < b.move WHERE a.strength = 3 AND b.strength = 3;
-- 關係二：進退階
CREATE VIEW edge_step AS SELECT easy AS a, hard AS b, why, basis FROM steps;
-- 關係三：像不像。練到的肌肉重疊多少（0–1），找替代動作用
CREATE VIEW edge_similar AS
WITH s AS (SELECT move, SUM(strength) AS t FROM trains GROUP BY move),
  p AS (SELECT a.move AS a, b.move AS b, SUM(MIN(a.strength, b.strength)) AS m FROM trains a JOIN trains b ON a.muscle = b.muscle AND a.move < b.move GROUP BY a.move, b.move)
SELECT p.a, p.b, ROUND(1.0 * m / (x.t + y.t - m), 2) AS score FROM p JOIN s x ON x.move = p.a JOIN s y ON y.move = p.b;
-- 關係四：文獻。同一篇研究量過的兩個動作
CREATE VIEW edge_study AS
SELECT a.move AS a, b.move AS b, a.study FROM (SELECT DISTINCT move, study FROM evidence) a JOIN (SELECT DISTINCT move, study FROM evidence) b ON a.study = b.study AND a.move < b.move;
-- 階數：從最簡單的往上數，最長的那條路走了幾步
CREATE VIEW level AS
WITH RECURSIVE w(move, lv) AS (SELECT id, 0 FROM moves WHERE id NOT IN (SELECT hard FROM steps) UNION SELECT s.hard, w.lv + 1 FROM w JOIN steps s ON s.easy = w.move)
SELECT move, MAX(lv) AS lv FROM w GROUP BY move;

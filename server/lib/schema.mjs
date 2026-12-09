// 資料表。這裡是唯一的來源：server/migrations/0001_init.sql 是同一份的文字版（測試會核對兩邊一樣）。
// 資料庫還沒有這些表的時候（剛建好、還沒跑過 migrations），Worker 第一次用到會自己建，見 db.mjs。

export const SCHEMA = [
  // 文件：path 是完整路徑（rooms/abc、users/U/plans/p1），parent 是它所在的集合（rooms、users/U/plans），data 是 JSON。
  // v 是最後一次寫它的那次提交的時間，拿來擋「兩邊同時改」；s 是文件裡的 _s（伺服器蓋的時間），同步的時候只拿比上次新的
  `CREATE TABLE IF NOT EXISTS docs (path TEXT PRIMARY KEY, parent TEXT NOT NULL, id TEXT NOT NULL, data TEXT NOT NULL, v INTEGER NOT NULL, s GENERATED ALWAYS AS (json_extract(data, '$._s')) VIRTUAL)`,
  `CREATE INDEX IF NOT EXISTS docs_parent ON docs (parent, s)`,
  // clock：每次提交往前走的時間（毫秒），後面的提交一定比前面的大
  `CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v INTEGER NOT NULL)`,
  `INSERT OR IGNORE INTO meta (k, v) VALUES ('clock', 0)`,
  // 提交的時候用來「發現文件被別人改過就整批作廢」的小表：放進不是 1 的值會失敗，整批就不算。這張表永遠是空的
  `CREATE TABLE IF NOT EXISTS guard (ok INTEGER NOT NULL CONSTRAINT hg_guard CHECK (ok = 1))`,
  // 登入過的帳號（uid 是 Google 給的 sub）
  `CREATE TABLE IF NOT EXISTS accounts (uid TEXT PRIMARY KEY, email TEXT NOT NULL, name TEXT NOT NULL DEFAULT '', photo TEXT NOT NULL DEFAULT '', verified INTEGER NOT NULL DEFAULT 1, created INTEGER NOT NULL, seen INTEGER NOT NULL)`,
  // 瀏覽器的登入狀態（h 是 cookie 值的雜湊）
  `CREATE TABLE IF NOT EXISTS sessions (h TEXT PRIMARY KEY, uid TEXT NOT NULL, created INTEGER NOT NULL, exp INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS sessions_uid ON sessions (uid)`,
  // 個人通行碼（指令列工具用；h 是通行碼的雜湊）
  `CREATE TABLE IF NOT EXISTS tokens (id TEXT PRIMARY KEY, h TEXT NOT NULL UNIQUE, uid TEXT NOT NULL, label TEXT NOT NULL DEFAULT '', created INTEGER NOT NULL, used INTEGER)`,
  `CREATE INDEX IF NOT EXISTS tokens_uid ON tokens (uid)`,
];

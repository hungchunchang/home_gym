-- 連接器（讓 AI 應用程式連進來）的資料表。和 server/lib/connect-schema.mjs 是同一份（那邊改了，這裡要跟著改；測試會核對）。
-- Worker 第一次用到的時候也會自己建這些表，所以這個檔案沒跑過也沒關係。
CREATE TABLE IF NOT EXISTS connect_keys (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS connect_codes (h TEXT PRIMARY KEY, uid TEXT NOT NULL, client TEXT NOT NULL, redirect TEXT NOT NULL, challenge TEXT NOT NULL, app TEXT NOT NULL DEFAULT '', host TEXT NOT NULL DEFAULT '', exp INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, uid TEXT NOT NULL, client TEXT NOT NULL, app TEXT NOT NULL DEFAULT '', host TEXT NOT NULL DEFAULT '', rh TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, used INTEGER);
CREATE INDEX IF NOT EXISTS grants_uid ON grants (uid);
CREATE TABLE IF NOT EXISTS grant_access (h TEXT PRIMARY KEY, grant_id TEXT NOT NULL, exp INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS grant_access_grant ON grant_access (grant_id);

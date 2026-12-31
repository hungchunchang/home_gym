-- 定時提醒的資料表。和 server/lib/remind-schema.mjs 是同一份（那邊改了，這裡要跟著改；測試會核對）。
-- Worker 第一次用到的時候也會自己建這些表，所以這個檔案沒跑過也沒關係。
CREATE TABLE IF NOT EXISTS push_keys (k TEXT PRIMARY KEY, v TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS push_devices (h TEXT PRIMARY KEY, uid TEXT NOT NULL, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'zh', origin TEXT NOT NULL, seen INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS push_devices_uid ON push_devices (uid);
CREATE TABLE IF NOT EXISTS reminders (uid TEXT NOT NULL, kind TEXT NOT NULL, time TEXT NOT NULL, days TEXT NOT NULL, tz TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', next_at INTEGER, PRIMARY KEY (uid, kind));
CREATE INDEX IF NOT EXISTS reminders_next ON reminders (next_at);

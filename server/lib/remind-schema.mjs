// 定時提醒（remind.mjs）自己的資料表。這裡是唯一的來源：server/migrations/0003_remind.sql 是同一份的文字版（測試會核對兩邊一樣）。
// 資料庫還沒有這些表的時候，remind.mjs 第一次用到會自己建。

export const REMIND_SCHEMA = [
  // 推送用的鑰匙（VAPID；k = 'vapid'）：第一次用到的時候產生，瀏覽器和手機用它認出通知是這個網站送的
  `CREATE TABLE IF NOT EXISTS push_keys (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  // 開了通知的裝置（h 是推送網址的雜湊）：推送網址和加密用的公鑰都是那個瀏覽器給的；origin 是它開的這個網站的網址，按通知要回到那裡
  `CREATE TABLE IF NOT EXISTS push_devices (h TEXT PRIMARY KEY, uid TEXT NOT NULL, endpoint TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, lang TEXT NOT NULL DEFAULT 'zh', origin TEXT NOT NULL, seen INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS push_devices_uid ON push_devices (uid)`,
  // 每個人的每一種提醒：幾點、哪幾天（1 到 7，週一是 1）、哪個時區；next_at 是下一次的時間（毫秒），關著的是 NULL，排程只看它
  `CREATE TABLE IF NOT EXISTS reminders (uid TEXT NOT NULL, kind TEXT NOT NULL, time TEXT NOT NULL, days TEXT NOT NULL, tz TEXT NOT NULL, ref TEXT NOT NULL DEFAULT '', next_at INTEGER, PRIMARY KEY (uid, kind))`,
  `CREATE INDEX IF NOT EXISTS reminders_next ON reminders (next_at)`,
];

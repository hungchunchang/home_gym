// 連接器（讓 AI 應用程式連進來）自己的資料表。這裡是唯一的來源：server/migrations/0002_connect.sql 是同一份的文字版（測試會核對兩邊一樣）。
// 這個檔案什麼都不 import：別的檔案（例如 schema.mjs）要把這幾句接進去也不會繞成一圈。
// 資料庫還沒有這些表的時候，connect.mjs 第一次用到會自己建。

export const CONNECT_SCHEMA = [
  // 簽名用的鑰匙（k = 'sign'）：第一次用到的時候產生。登記過的應用程式（hgc_）和登入的請求（hgq_）都不存檔，只蓋上這把鑰匙的簽名
  `CREATE TABLE IF NOT EXISTS connect_keys (k TEXT PRIMARY KEY, v TEXT NOT NULL)`,
  // 授權碼（h 是授權碼的雜湊）：兩分鐘內、只能用一次，綁著哪個應用程式、回傳的位址、PKCE 的題目和按「允許」的那個人
  `CREATE TABLE IF NOT EXISTS connect_codes (h TEXT PRIMARY KEY, uid TEXT NOT NULL, client TEXT NOT NULL, redirect TEXT NOT NULL, challenge TEXT NOT NULL, app TEXT NOT NULL DEFAULT '', host TEXT NOT NULL DEFAULT '', exp INTEGER NOT NULL)`,
  // 已經連上的 AI 應用程式：一列是一次「允許」。rh 是長期通行證（hgr_）的雜湊；刪掉這一列，它的長期和短期通行證馬上都不能用
  `CREATE TABLE IF NOT EXISTS grants (id TEXT PRIMARY KEY, uid TEXT NOT NULL, client TEXT NOT NULL, app TEXT NOT NULL DEFAULT '', host TEXT NOT NULL DEFAULT '', rh TEXT NOT NULL UNIQUE, created INTEGER NOT NULL, used INTEGER)`,
  `CREATE INDEX IF NOT EXISTS grants_uid ON grants (uid)`,
  // 一小時的短期通行證（h 是 hgt_ 的雜湊），屬於哪一次「允許」
  `CREATE TABLE IF NOT EXISTS grant_access (h TEXT PRIMARY KEY, grant_id TEXT NOT NULL, exp INTEGER NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS grant_access_grant ON grant_access (grant_id)`,
];

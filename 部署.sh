#!/bin/sh
# 把要放上網的檔案整理到 _site/，再部署到 Cloudflare（網頁、登入、資料庫、給 AI 應用程式的連接器，都在同一支 Worker）。
#   ./部署.sh                    整理＋部署（第一次要先 npm install 和 npx wrangler login）
#   ./部署.sh --no-deploy        只整理，不部署
#   ./部署.sh --google <檔案>    把 Google 登入的用戶端設定到 Cloudflare
#                                （檔案是在 Google Cloud Console 建立 OAuth 用戶端時下載的那份 JSON；內容不會顯示出來）
# 放上去的只有：網頁本身、找不到網頁時的那一頁、隱私權政策和服務條款、動作庫的名稱（圖示/動作庫.js）、網站圖示（icons/，放在網站最上層，像 /favicon.ico）、說明頁的示範影片（示範/，假帳號錄的），和 server/ 的程式。
# 還有這一版的代號（version.txt）。課表、影片、照片資料夾都不會放上去。
set -e
cd "$(dirname "$0")"

if [ "$1" = "--google" ]; then
  if [ ! -f "$2" ]; then
    echo "找不到這個檔案：$2" >&2
    exit 1
  fi
  tmp=$(mktemp -d)
  trap 'rm -rf "$tmp"' EXIT
  (
    umask 077
    node -e '
      const j = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
      const c = j.web || j.installed || j;
      if (!c.client_id || !c.client_secret) { console.error("這個檔案裡沒有 client_id 和 client_secret。"); process.exit(1); }
      process.stdout.write(JSON.stringify({ GOOGLE_CLIENT_ID: c.client_id, GOOGLE_CLIENT_SECRET: c.client_secret }));
    ' "$2" > "$tmp/secrets.json"
  )
  npx wrangler secret bulk "$tmp/secrets.json"
  exit 0
fi

rm -rf _site
mkdir -p _site/圖示 _site/示範
cp 運動筆記.html _site/index.html
cp 404.html privacy.html terms.html docs.html _site/
cp privacy.en.html privacy.ja.html terms.en.html terms.ja.html docs.ja.html _site/   # 英文、日文版（D23），網址是 /privacy.en、/privacy.ja…
cp 圖示/動作庫.js _site/圖示/
cp -R 字型 _site/字型   # 標題用的圓體（Huninn，SIL OFL 1.1）：照字分成一百多個小檔，畫面用到哪些字才下載哪些
cp icons/* _site/
cp pwa/* _site/   # 加到主畫面：manifest（三種語言）和 sw.js（沒網路也打得開網頁）
cp 示範/*.mp4 示範/*.jpg _site/示範/
# 這一版的代號：照網頁和動作庫的內容算的，寫在網頁裡，也放成 /version.txt。一直開著的網頁對一下就知道有沒有換新的（網頁裡的 verAsk）；內容沒變，代號就不變
node -e '
  const fs = require("fs"), page = "_site/index.html", mark = "<meta name=\"build\" content=\"\">", html = fs.readFileSync(page, "utf8");
  if (html.split(mark).length !== 2) { console.error("運動筆記.html 裡要剛好有一行 " + mark); process.exit(1); }
  const v = require("crypto").createHash("sha256").update(html).update(fs.readFileSync("_site/圖示/動作庫.js")).digest("hex").slice(0, 12);
  fs.writeFileSync(page, html.replace(mark, mark.replace("\"\"", "\"" + v + "\"")));
  fs.writeFileSync("_site/version.txt", v + "\n");
'
if [ "$1" = "--no-deploy" ]; then
  echo "整理好了：_site/"
  exit 0
fi
npx wrangler deploy "$@"

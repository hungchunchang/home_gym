#!/bin/sh
# 把要放上網的檔案整理到 _site/，再部署到 Cloudflare（網頁、登入、資料庫、給 AI 應用程式的連接器，都在同一支 Worker）。
#   ./部署.sh                    整理＋部署（第一次要先 npm install 和 npx wrangler login）
#   ./部署.sh --no-deploy        只整理，不部署
#   ./部署.sh --google <檔案>    把 Google 登入的用戶端設定到 Cloudflare
#                                （檔案是在 Google Cloud Console 建立 OAuth 用戶端時下載的那份 JSON；內容不會顯示出來）
# 放上去的只有：網頁本身、找不到網頁時的那一頁、隱私權政策和服務條款、動作庫的名稱（圖示/動作庫.js）、網站圖示（icons/，放在網站最上層，像 /favicon.ico）、說明頁的示範影片（示範/，假帳號錄的），和 server/ 的程式。
# 課表、影片、照片資料夾都不會放上去。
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
cp icons/* _site/
cp pwa/* _site/   # 加到主畫面：manifest（三種語言）和 sw.js（沒網路也打得開網頁）
cp 示範/*.mp4 示範/*.jpg _site/示範/
if [ "$1" = "--no-deploy" ]; then
  echo "整理好了：_site/"
  exit 0
fi
npx wrangler deploy "$@"

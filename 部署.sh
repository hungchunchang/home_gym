#!/bin/sh
# 把要放上網的檔案整理到 _site/，再部署到 Firebase（網頁＋資料庫的存取規則）。
#   ./部署.sh --project <Firebase 專案 ID>     整理＋部署（第一次要先 firebase login）
#   ./部署.sh --no-deploy                      只整理，不部署
# 放上去的只有：網頁本身、找不到網頁時的那一頁、雲端設定.js、動作庫的名稱（圖示/動作庫.js）。
# 課表、影片、照片資料夾都不會放上去。
set -e
cd "$(dirname "$0")"
if [ ! -f 雲端設定.js ]; then
  echo "還沒有「雲端設定.js」：把「雲端設定.範例.js」複製成「雲端設定.js」，填上 Firebase 專案的設定。" >&2
  exit 1
fi
rm -rf _site
mkdir -p _site/圖示
cp 運動筆記.html _site/index.html
cp 404.html 雲端設定.js _site/
cp 圖示/動作庫.js _site/圖示/
if [ "$1" = "--no-deploy" ]; then
  echo "整理好了：_site/"
  exit 0
fi
if command -v firebase >/dev/null 2>&1; then
  firebase deploy --only hosting,firestore:rules "$@"
else
  npx firebase-tools deploy --only hosting,firestore:rules "$@"
fi

// 指令列工具、伺服器、連接器共用的多國語言（D23）。繁體中文是原文：程式裡照舊寫中文的那一句，
// 要送出去（印到終端機、回給網頁、交給 AI 應用程式）之前，用下面的對照表整句換成英文或日文。
// 對照表的 {0}、{1}… 是填進去的值（名字、數字、另一句訊息…），值本身也會再查一次表（所以「第 3 項：＋另一句」兩段都會翻）。
// 查不到的句子原樣留著（中文），不會猜。只用瀏覽器和 Workers 都有的東西（伺服器也用這一份）。
//   語言：zh（繁體中文）、en（英文）、ja（日文）。中文、日文以外一律英文

export const LANGS = ['zh', 'en', 'ja'];
export const LANG_NAMES = { zh: 'Traditional Chinese', en: 'English', ja: 'Japanese' };

/** 一個語言標記（zh-TW、ja_JP.UTF-8、en-US…）→ 'zh' | 'ja' | 'en'；認不得（空的、*、C）是 null */
export function pickLang(v) {
  const s = String(v == null ? '' : v).trim().toLowerCase();
  if (/^zh(\b|[-_.@]|$)/.test(s)) return 'zh';
  if (/^ja(\b|[-_.@]|$)/.test(s)) return 'ja';
  if (/^[a-z]{2,3}(\b|[-_.@]|$)/.test(s) && !/^(c|posix)$/.test(s)) return 'en';
  return null;
}
/** 存在帳號設定裡的 lang（zh、en、ja，沒選是 null） */
export const settingLang = v => (LANGS.includes(v) ? v : null);
/** Accept-Language：照 q 排好，第一個是中文或日文就用它；有寫語言但都不是中文、日文 → en；沒寫（或只有 *）→ null */
export function acceptLang(header) {
  const list = String(header || '').split(',').map((part, i) => {
    const [tag, ...params] = part.trim().split(';');
    const q = params.map(p => p.trim()).find(p => /^q=/i.test(p));
    return { tag: tag.trim(), q: q ? Number(q.slice(2)) : 1, i };
  }).filter(x => x.tag && x.tag !== '*' && x.q > 0).sort((a, b) => b.q - a.q || a.i - b.i);
  if (!list.length) return null;
  for (const x of list) { const l = pickLang(x.tag); if (l === 'zh' || l === 'ja') return l; }
  return 'en';
}
/** 指令列：LC_ALL → LC_MESSAGES → LANG（zh_TW → zh、ja → ja，其他都是 en；都沒設也是 en） */
export function envLang(env) {
  const e = env || {};
  const v = e.LC_ALL || e.LC_MESSAGES || e.LANG || '';
  const l = pickLang(v);
  return l === 'zh' || l === 'ja' ? l : 'en';
}

/* ---------- 對照表：[繁體中文, English, 日本語] ---------- */
export const MESSAGES = [
  /* 伺服器（server/lib） */
  ['還沒登入，或登入已經失效。', 'You are not signed in, or your sign-in has expired.', 'ログインしていないか、ログインの有効期限が切れています。'],
  ['這件事要在網頁上登入之後才能做。', 'This can only be done after signing in on the website.', 'これはウェブサイトでログインしてから行ってください。'],
  ['沒有這個網址。', 'There is no such address.', 'このアドレスはありません。'],
  ['要送 days：[{ date: "YYYY-MM-DD", steps: 步數 }, …]。', 'Send days: [{ date: "YYYY-MM-DD", steps: step count }, …].', 'days を送ってください：[{ date: "YYYY-MM-DD", steps: 歩数 }, …]。'],
  ['一次最多送 {0} 天。', 'You can send at most {0} days at a time.', '一度に送れるのは {0} 日分までです。'],
  ['第 {0} 筆的 date 要是 YYYY-MM-DD。', 'The date of item {0} must be YYYY-MM-DD.', '{0} 件目の date は YYYY-MM-DD にしてください。'],
  ['第 {0} 筆的 steps 要是 0 到 {1} 的數字。', 'The steps of item {0} must be a number from 0 to {1}.', '{0} 件目の steps は 0 から {1} までの数にしてください。'],
  ['提醒的內容不對。', 'The reminder settings are not valid.', 'リマインダーの内容が正しくありません。'],
  ['這個瀏覽器給的推送網址不能用。', 'The push address from this browser cannot be used.', 'このブラウザーのプッシュ通知用アドレスは使えません。'],
  ['這台裝置還沒有開通知。', 'Notifications are not turned on for this device.', 'この端末ではまだ通知がオンになっていません。'],
  ['沒有這段影片。', 'There is no such video.', 'この動画はありません。'],
  ['這段影片放得出來，只有本人可以刪。', 'This video plays, so only its owner can delete it.', 'この動画は再生できるので、本人だけが削除できます。'],
  ['這個請求不是從 HomeGym家裡健身 的網頁送出來的。', 'This request was not sent from the HomeGym website.', 'このリクエストは HomeGym おうちで運動 のウェブページから送られたものではありません。'],
  ['內容要是影片或聲音（Content-Type: video/… 或 audio/…）。', 'The content must be video or audio (Content-Type: video/… or audio/…).', '内容は動画か音声にしてください（Content-Type: video/… または audio/…）。'],
  ['影片的代號不對。', 'The video id is not valid.', '動画の ID が正しくありません。'],
  ['要給動作種類（kind）、算法第幾版（v）、怎麼找到的（how）和第幾秒開始、多長（start、len）。', 'Give the kind of exercise (kind), the version of the method (v), how it was found (how) and where it starts and how long it is (start, len).', '種目の種類（kind）、方法のバージョン（v）、見つけ方（how）、開始位置と長さ（start、len）を指定してください。'],
  ['這段影片記的動作種類太多了。', 'Too many kinds of exercise are stored for this video.', 'この動画に記録された種目の種類が多すぎます。'],
  ['label 要是文字。', 'label must be text.', 'label は文字列にしてください。'],
  ['個人通行碼只能刪掉自己這一組。', 'A personal access token can only delete itself.', '個人用アクセストークンで削除できるのは、そのトークン自身だけです。'],
  ['要有 sub 和 email。', 'sub and email are required.', 'sub と email が必要です。'],
  ['網址不對。', 'The address is not valid.', 'アドレスが正しくありません。'],
  ['伺服器出了問題，請稍後再試。', 'Something went wrong on the server. Please try again later.', 'サーバーで問題が起きました。しばらくしてからもう一度お試しください。'],
  ['個人通行碼最多 {0} 組，請先刪掉用不到的。', 'You can have at most {0} personal access tokens. Please delete the ones you no longer use first.', '個人用アクセストークンは {0} 個までです。使わないものを先に削除してください。'],
  ['沒有這組個人通行碼。', 'There is no such personal access token.', 'その個人用アクセストークンはありません。'],
  ['這次連接等太久了。請回到 AI 應用程式，重新連接一次（十分鐘內要按完「允許」）。', 'This connection waited too long. Please go back to the AI app and connect again (allow it within ten minutes).', '接続の待ち時間が長すぎました。AI アプリに戻って、もう一度接続してください（10分以内に許可してください）。'],
  ['這個連結不完整。請回到 AI 應用程式，重新連接一次。', 'This link is incomplete. Please go back to the AI app and connect again.', 'このリンクは不完全です。AI アプリに戻って、もう一度接続してください。'],
  ['這個應用程式要連的是 {0}，現在登入的是另一個帳號。請先換帳號。', 'This app wants to connect to {0}, but a different account is signed in. Please switch accounts first.', 'このアプリが接続しようとしているのは {0} ですが、今ログインしているのは別のアカウントです。先にアカウントを切り替えてください。'],
  ['沒有這個連接。', 'There is no such connection.', 'その接続はありません。'],
  ['不認得這個應用程式', 'This app is not recognised', 'このアプリは登録されていません'],
  ['請回到 AI 應用程式，把這個 connector 移除之後重新加入一次。', 'Please go back to the AI app, remove this connector and add it again.', 'AI アプリに戻って、このコネクタを削除してから、もう一度追加してください。'],
  ['回傳的位址對不上', 'The return address does not match', '戻り先のアドレスが一致しません'],
  ['這個連結不是從登記過的應用程式來的，所以沒有繼續。', 'This link did not come from a registered app, so it was not continued.', 'このリンクは登録済みのアプリから来たものではないため、続行しませんでした。'],
  ['沒有權限（看不到這個人，或這件事不是你能做的）。', 'Not allowed (you cannot see this person, or this is not something you can do).', '権限がありません（この人を見ることができないか、あなたにはできない操作です）。'],
  ['登入已經失效，請重新登入。', 'Your sign-in has expired. Please sign in again.', 'ログインの有効期限が切れました。もう一度ログインしてください。'],
  ['找不到這筆資料。', 'This data could not be found.', 'このデータが見つかりません。'],
  ['雲端不接受這個請求（{0}）。', 'The cloud did not accept this request ({0}).', 'クラウドがこのリクエストを受け付けませんでした（{0}）。'],
  ['已經邀請過這個 email 了。', 'You have already invited this email.', 'このメールアドレスはすでに招待しています。'],
  ['你們已經是家人了。', 'You are already family.', 'すでに家族です。'],
  ['同一份資料剛好有別的地方在改，這次沒有寫進去。請再試一次。', 'The same data was being changed somewhere else at that moment, so nothing was written. Please try again.', '同じデータがちょうど別の場所で変更されていたため、今回は書き込まれませんでした。もう一度お試しください。'],
  ['雲端回報錯誤（{0}）。', 'The cloud reported an error ({0}).', 'クラウドがエラーを返しました（{0}）。'],
  ['寫入的每一項要有 set、update 或 delete。', 'Each write needs set, update or delete.', '書き込みの各項目には set、update、delete のどれかが必要です。'],
  ['{0}：路徑不對。', '{0}: the path is not valid.', '{0}：パスが正しくありません。'],
  ['{0}：這不是一份文件的路徑。', '{0}: this is not the path of a document.', '{0}：これはドキュメントのパスではありません。'],
  ['{0}：這不是一個集合的路徑。', '{0}: this is not the path of a collection.', '{0}：これはコレクションのパスではありません。'],
  ['第 {0} 項：沒有權限（看不到這個人，或這件事不是你能做的）。', 'Item {0}: not allowed (you cannot see this person, or this is not something you can do).', '{0} 項目め：権限がありません（この人を見ることができないか、あなたにはできない操作です）。'],
  ['要是 { get: 路徑 } 或 { list: 集合路徑, where? }。', 'must be { get: path } or { list: collection path, where? }.', '{ get: パス } か { list: コレクションのパス, where? } にしてください。'],
  ['where 要是 [[欄位, 比較方式, 值], …]，最多 {0} 個條件。', 'where must be [[field, operator, value], …], with at most {0} conditions.', 'where は [[フィールド, 比較方法, 値], …] にしてください。条件は {0} 個までです。'],
  ['where 的每個條件要是 [欄位, 比較方式, 值]。', 'each condition in where must be [field, operator, value].', 'where の各条件は [フィールド, 比較方法, 値] にしてください。'],
  ['不支援的比較方式：{0}（可以用 ==、>、array-contains）。', 'unsupported operator: {0} (use ==, > or array-contains).', '使えない比較方法です：{0}（==、>、array-contains が使えます）。'],
  ['不支援的比較方式：{0}', 'Unsupported operator: {0}', '使えない比較方法です：{0}'],
  ['「>」只能比數字或文字。', '">" can only compare numbers or text.', '「>」で比べられるのは数値か文字列だけです。'],
  ['ops 要是陣列，一次最多 {0} 項。', 'ops must be an array of at most {0} items.', 'ops は配列にしてください。一度に {0} 項目までです。'],
  ['$serverTime 要寫成 { "$serverTime": true }。', '$serverTime must be written as { "$serverTime": true }.', '$serverTime は { "$serverTime": true } と書いてください。'],
  ['{0} 要是陣列。', '{0} must be an array.', '{0} は配列にしてください。'],
  ['data 要是物件。', 'data must be an object.', 'data はオブジェクトにしてください。'],
  ['merge 只能用在 set，而且要是 true 或 false。', 'merge can only be used with set, and must be true or false.', 'merge は set でだけ使え、true か false にしてください。'],
  ['欄位名字不對：{0}', 'Field name not valid: {0}', 'フィールド名が正しくありません：{0}'],
  ['第 {0} 筆：沒有這份文件，不能只改幾欄。', 'Entry {0}: this document does not exist, so some of its fields cannot be changed.', '{0} 件目：このドキュメントがないため、一部のフィールドだけを変更することはできません。'],
  ['第 {0} 筆：_s 是伺服器蓋的時間，不能自己填（請寫 { "$serverTime": true }）。', 'Entry {0}: _s is the time stamped by the server and cannot be filled in (write { "$serverTime": true }).', '{0} 件目：_s はサーバーが記録する時刻なので、自分で入れることはできません（{ "$serverTime": true } と書いてください）。'],
  ['writes 要是陣列，一次最多 {0} 筆。更多的請分成幾次送。', 'writes must be an array of at most {0} entries. Send more in several parts.', 'writes は配列にしてください。一度に {0} 件までです。それより多い場合は何回かに分けて送ってください。'],
  ['{0}：這份文件太大了（上限 {1} 個位元組）。', '{0}: this document is too large (the limit is {1} bytes).', '{0}：このドキュメントは大きすぎます（上限は {1} バイトです）。'],
  ['一次寫的內容太大了，請分成幾次送。', 'Too much was written at once. Please send it in several parts.', '一度に書き込む内容が大きすぎます。何回かに分けて送ってください。'],
  ['內容要是 JSON（Content-Type: application/json）。', 'The content must be JSON (Content-Type: application/json).', '内容は JSON にしてください（Content-Type: application/json）。'],
  ['一次送的內容太大了（上限 {0} 個位元組）。請分成幾次送。', 'Too much was sent at once (the limit is {0} bytes). Please send it in several parts.', '一度に送る内容が大きすぎます（上限は {0} バイトです）。何回かに分けて送ってください。'],
  ['內容不是 JSON 物件。', 'The content is not a JSON object.', '内容が JSON オブジェクトではありません。'],
  ['雲端還沒有放影片的地方。', 'The cloud has no place for videos yet.', 'クラウドにはまだ動画の保存場所がありません。'],
  ['要告訴伺服器影片有多大（content-length）。', 'Tell the server how large the video is (content-length).', '動画の大きさをサーバーに伝えてください（content-length）。'],
  ['影片是空的。', 'The video is empty.', '動画が空です。'],
  ['一段影片最大 {0} MB，這一段只存在這台裝置。', 'A video can be at most {0} MB; this one is kept only on this device.', '動画は1本 {0} MB までです。この動画はこの端末にだけ保存されます。'],
  ['雲端的影片空間滿了。', 'The cloud storage for videos is full.', 'クラウドの動画の保存容量がいっぱいです。'],

  /* 指令列工具連雲端（cli/lib/api.mjs、store.mjs） */
  ['網站搬家了，這台電腦上存的是舊的登入資料，不能用了。請重新登入：home-gym login --site 新的網址', 'The website has moved, and the sign-in saved on this computer is an old one that no longer works. Please sign in again: home-gym login --site <new address>', 'ウェブサイトが移転したため、このパソコンに保存されている古いログイン情報は使えません。もう一度ログインしてください：home-gym login --site <新しいアドレス>'],
  ['還沒登入。請先執行：home-gym login', 'You are not signed in. Please run first: home-gym login', 'ログインしていません。先に実行してください：home-gym login'],
  ['不知道 HomeGym家裡健身 的網址。請用 --site 指定，例如：home-gym login --site https://你的網站', 'The address of the HomeGym website is not known. Give it with --site, for example: home-gym login --site https://your-site', 'HomeGym おうちで運動 のアドレスがわかりません。--site で指定してください。例：home-gym login --site https://あなたのサイト'],
  ['網址要以 http:// 或 https:// 開頭（收到的是 {0}）。', 'The address must start with http:// or https:// (got {0}).', 'アドレスは http:// か https:// で始めてください（受け取ったのは {0} です）。'],
  ['網址要用 https://（收到的是 {0}）。沒有加密的 http:// 只能用在這台電腦自己（localhost）。', 'The address must use https:// (got {0}). Unencrypted http:// can only be used for this computer itself (localhost).', 'アドレスには https:// を使ってください（受け取ったのは {0} です）。暗号化されていない http:// は、このパソコン自身（localhost）にだけ使えます。'],
  ['登入已經失效（通行碼被撤銷了，或網站不認得了）。請重新執行：home-gym login', 'Your sign-in no longer works (the token was revoked, or the website no longer recognises it). Please run again: home-gym login', 'ログインが無効になりました（トークンが取り消されたか、ウェブサイトが認識しなくなりました）。もう一度実行してください：home-gym login'],
  ['登入已經失效，請重新執行：home-gym login', 'Your sign-in has expired. Please run again: home-gym login', 'ログインの有効期限が切れました。もう一度実行してください：home-gym login'],
  ['連不上雲端，請確認網址和網路。', 'Could not reach the cloud. Please check the address and your network.', 'クラウドに接続できません。アドレスとネットワークを確認してください。'],
  ['連不上雲端，請確認網路。', 'Could not reach the cloud. Please check your network.', 'クラウドに接続できません。ネットワークを確認してください。'],
  ['這個網址不是 HomeGym家裡健身（HTTP {0}）。請確認網址。', 'This address is not HomeGym (HTTP {0}). Please check the address.', 'このアドレスは HomeGym おうちで運動 ではありません（HTTP {0}）。アドレスを確認してください。'],
  ['雲端回的資料看不懂。', 'Could not understand what the cloud sent back.', 'クラウドから返ってきたデータを読み取れません。'],

  /* 找人、找教室（cli/lib/people.mjs） */
  ['找不到「{0}」。你看得到的人：{1}', 'Could not find "{0}". People you can see: {1}', '「{0}」が見つかりません。あなたが見られる人：{1}'],
  ['「{0}」不只一個人：{1}。請寫完整的名字或 email。', 'More than one person matches "{0}": {1}. Please write the full name or email.', '「{0}」に当てはまる人が複数います：{1}。名前かメールアドレスを省略せずに書いてください。'],
  ['請用 --room 指定教室。{0}：{1}', 'Name the classroom with --room. {0}: {1}', '--room で教室を指定してください。{0}：{1}'],
  ['找不到教室「{0}」。{1}：{2}', 'Could not find the classroom "{0}". {1}: {2}', '教室「{0}」が見つかりません。{1}：{2}'],
  ['「{0}」不只一個教室：{1}。請寫完整的名字或 id。', 'More than one classroom matches "{0}": {1}. Please write the full name or id.', '「{0}」に当てはまる教室が複数あります：{1}。名前か ID を省略せずに書いてください。'],
  ['你當教練的教室', 'Classrooms you coach', 'あなたがコーチの教室'],
  ['你的教室', 'Your classrooms', 'あなたの教室'],
  ['（沒有）', '(none)', '（なし）'],

  /* 讀寫的動作（cli/lib/actions.mjs）：指令列和連接器都用 */
  ['{0} 要是 {1} 到 {2} 的整數。', '{0} must be a whole number from {1} to {2}.', '{0} は {1} から {2} までの整数にしてください。'],
  ['{0} 的 date 要寫成 YYYY-MM-DD（收到的是 {1}）。', 'The date of {0} must be written as YYYY-MM-DD (got {1}).', '{0} の date は YYYY-MM-DD の形で書いてください（受け取ったのは {1} です）。'],
  ['{0} 要寫成 YYYY-MM-DD（收到的是 {1}）。', '{0} must be written as YYYY-MM-DD (got {1}).', '{0} は YYYY-MM-DD の形で書いてください（受け取ったのは {1} です）。'],
  ['找不到課表「{0}」。有的課表：{1}', 'Could not find the plan "{0}". Plans there are: {1}', 'メニュー「{0}」が見つかりません。あるメニュー：{1}'],
  ['請寫要看哪一份課表（id 或名稱）。', 'Say which plan to show (its id or name).', 'どのメニューを見るか書いてください（ID か名前）。'],
  ['不認得：{0}。可以存的是 {1}（身體狀況不存，只看自我檢查的結果）。', 'Not recognised: {0}. What can be kept: {1} (health is not kept; only the self-check result is used).', '認識できません：{0}。保存できるのは {1} です（体の状態は保存せず、セルフチェックの結果だけを使います）。'],
  ['至少給一項（{0}），或用 {1} 拿掉。', 'Give at least one item ({0}), or remove some with {1}.', '少なくとも1つ指定するか（{0}）、{1} で取り除いてください。'],
  ['{0} 要是一段文字。', '{0} must be text.', '{0} は文字列にしてください。'],
  ['{0} 最多 {1} 個字。', '{0} can be at most {1} characters.', '{0} は {1} 文字までです。'],
  ['課表讀不懂：{0}', 'Could not read the plan: {0}', 'メニューを読み取れません：{0}'],
  ['請給一份課表（workout-plan/v1 的 JSON）。', 'Please give a plan (workout-plan/v1 JSON).', 'メニューを渡してください（workout-plan/v1 の JSON）。'],
  ['課表有 {0} 個地方要改，沒有存。', 'The plan has {0} things to fix, so it was not saved.', 'メニューに直すところが {0} か所あるため、保存しませんでした。'],
  ['有 {0} 個動作要先確定是哪一個，沒有存。是表裡或動作庫裡的那一個，就在 exercises 的定義寫上它的 key，或在 items 直接用動作庫裡的 id；確定是另一個新的動作，在定義寫 "new": true。', '{0} exercises need to be pinned down first, so nothing was saved. If one is an entry of the table or of the library, write its key in its definition in exercises, or use the library id directly in items; if it really is a different, new exercise, write "new": true in its definition.', '{0} 個の種目がどれのことか先に決める必要があるため、保存しませんでした。表かライブラリにあるものなら exercises の定義にその key を書くか、items でライブラリの ID を直接使ってください。本当に別の新しい種目なら、定義に "new": true と書いてください。'],
  ['「{0}」看起來是好幾個動作寫在一起（{1}）：請拆成好幾個動作，各自寫組數、次數、重量；名稱只寫動作本身，max、2RM 之類寫在 note。真的是一個動作的話，在定義寫 "new": true。', '"{0}" looks like several exercises written as one ({1}): list them as separate exercises, each with its own sets, reps and weight; keep the name to the exercise itself and put max, 2RM and the like in note. If it really is one exercise, write "new": true in its definition.', '「{0}」は複数の種目をひとつにまとめて書いたように見えます（{1}）：種目ごとに分けて、それぞれセット数・回数・重量を書いてください。名前は種目そのものだけにし、max や 2RM などは note に書きます。本当にひとつの種目なら、定義に "new": true と書いてください。'],
  ['「{0}」對不到動作庫裡的動作，可能是：{1}', '"{0}" does not match an exercise in the library; it may be: {1}', '「{0}」はライブラリの種目と一致しません。候補：{1}'],
  ['請寫要查的動作名稱（names）。', 'Write the exercise names to look up (names).', '調べる種目の名前（names）を書いてください。'],
  ['一次最多查 50 個名稱。', 'At most 50 names can be looked up at once.', '一度に調べられる名前は 50 個までです。'],
  ['「{0}」寫的 key 不在同義詞表裡，也不是動作庫裡的動作：{1}', 'The key given for "{0}" is not in the exercise table and is not an exercise in the library: {1}', '「{0}」に書かれた key は同義語表にも、ライブラリの種目にもありません：{1}'],
  ['{0} 要寫成 YYYY-MM-DD 或 YYYY-MM-DD=第幾次（收到的是 {1}）。', '{0} must be written as YYYY-MM-DD or YYYY-MM-DD=<session number> (got {1}).', '{0} は YYYY-MM-DD か YYYY-MM-DD=<何回目> の形で書いてください（受け取ったのは {1} です）。'],
  ['{0}（{1}）：這份課表有 {2} 次訓練（{3}），session 要是 1 到 {4} 的數字，或那一次訓練的名稱。', '{0} ({1}): this plan has {2} sessions ({3}); session must be a number from 1 to {4}, or the title of the session.', '{0}（{1}）：このメニューには {2} 回のトレーニング（{3}）があります。session は 1 から {4} までの数か、その回の名前にしてください。'],
  ['{0} {1}：這份課表有 {2} 次訓練，= 後面要是 1 到 {3}。', '{0} {1}: this plan has {2} sessions; after = write a number from 1 to {3}.', '{0} {1}：このメニューには {2} 回のトレーニングがあります。= のあとは 1 から {3} までにしてください。'],
  ['{0} {1}：這份課表有 {2} 次訓練（{3}），請寫成 {4} {5}=第幾次。', '{0} {1}: this plan has {2} sessions ({3}); write it as {4} {5}=<session number>.', '{0} {1}：このメニューには {2} 回のトレーニング（{3}）があります。{4} {5}=<何回目> の形で書いてください。'],
  ['{0}（{1}）：這份課表有 {2} 次訓練（{3}），請用 session 寫是第幾次。', '{0} ({1}): this plan has {2} sessions ({3}); say which one with session.', '{0}（{1}）：このメニューには {2} 回のトレーニング（{3}）があります。何回目かを session で指定してください。'],
  ['請用 --to 寫要給誰（名字用逗號分開，或 all）。', 'Say who it is for with --to (names separated by commas, or all).', '--to で誰に渡すかを書いてください（名前をカンマで区切るか、all）。'],
  ['請寫要給誰（to：學生的名字，或 all）。', 'Say who it is for (to: the students\' names, or all).', '誰に渡すかを書いてください（to：生徒の名前か all）。'],
  ['家人不能互相記訓練，只有教練可以幫自己教室裡的學生記。請寫是哪個教室（{0}）。你當教練的教室：{1}', 'Family members cannot record workouts for each other; only a coach can, for students in their own classroom. Say which classroom ({0}). Classrooms you coach: {1}', '家族はお互いの記録をつけられません。つけられるのはコーチだけで、自分の教室の生徒の分だけです。どの教室かを書いてください（{0}）。あなたがコーチの教室：{1}'],
  ['請用 --plan 寫是我的哪一份課表（id 或名稱）。', 'Use --plan to say which of my plans (id or title).', '--plan で自分のどのメニューかを書いてください（ID か名前）。'],
  ['請寫是我的哪一份課表（plan：id 或名稱）。', 'Say which of my plans (plan: id or title).', '自分のどのメニューかを書いてください（plan：ID か名前）。'],
  ['請用 --to 寫幫誰記（名字用逗號分開，或 all）。', 'Use --to to say who to record for (names separated by commas, or all).', '--to で誰の分を記録するかを書いてください（名前をカンマで区切るか、all）。'],
  ['請寫幫誰記（to：學生的名字，或 all）。', 'Say who to record for (to: the students\' names, or all).', '誰の分を記録するかを書いてください（to：生徒の名前か all）。'],
  ['請給要匯入的紀錄（records：一串 { date, items }）。', 'Please give the records to bring in (records: a list of { date, items }).', '取り込む記録を渡してください（records：{ date, items } の配列）。'],
  ['一次最多匯入 {0} 次訓練，剩下的分幾次送。', 'At most {0} workouts can be brought in at once; send the rest in further calls.', '一度に取り込めるのは {0} 回分までです。残りは分けて送ってください。'],
  ['紀錄有 {0} 個地方要改，沒有存。', 'The records have {0} things to fix, so nothing was saved.', '記録に直すところが {0} か所あるため、保存しませんでした。'],
  ['要寫成 YYYY-MM-DD，而且要有這一天', 'must be a real day written as YYYY-MM-DD', 'YYYY-MM-DD の形で、実際にある日付にしてください'],
  ['還沒到的日子不能記成做過', 'a day still to come cannot be recorded as done', 'まだ来ていない日は、行ったこととして記録できません'],
  ['必填，至少要有一組', 'required; there must be at least one set', '必須です。少なくとも1セット必要です'],
  ['reps（幾下）和 durationSec（幾秒）要寫一個，而且只能寫一個', 'give either reps or durationSec (seconds), and only one of them', 'reps（回数）か durationSec（秒数）の、どちらか一方だけを書いてください'],
  ['必須是 1 到 50 的整數', 'must be a whole number from 1 to 50', '1 から 50 までの整数にしてください'],
  ['一個動作最多 50 組', 'an exercise can have at most 50 sets', '1つの種目は 50 セットまでです'],
  ['這一天已經有一樣的紀錄了', 'The same workout is already recorded on that day', 'その日には同じ記録がすでにあります'],
  ['有動作對不到{0}的動作庫：{1}', 'Some exercises do not match {0}\'s library: {1}', '{0}の種目一覧と合わない種目があります：{1}'],
  ['沒有記成功。', 'Nothing was recorded.', '記録できませんでした。'],
  ['這一天已經幫他記過這一次訓練了', 'That session is already recorded for them on that day', 'その日のその回はもう記録してあります'],
  ['家人不能指派課表，只有教練可以指派給自己教室裡的學生。請寫是哪個教室（{0}）。你當教練的教室：{1}', 'Family members cannot assign plans; only a coach can, to students in their own classroom. Say which classroom ({0}). Classrooms you coach: {1}', '家族はメニューを割り当てられません。割り当てられるのはコーチだけで、自分の教室の生徒にだけです。どの教室かを書いてください（{0}）。あなたがコーチの教室：{1}'],
  ['「{0}」還沒有已經加入的學生。', 'No student has joined "{0}" yet.', '「{0}」にはまだ参加した生徒がいません。'],
  ['「{0}」裡找不到學生「{1}」。這個教室的學生：{2}', 'Could not find the student "{1}" in "{0}". Students in this classroom: {2}', '「{0}」に生徒「{1}」が見つかりません。この教室の生徒：{2}'],
  ['這份課表太大了，沒辦法指派。', 'This plan is too large to assign.', 'このメニューは大きすぎて割り当てられません。'],
  ['沒有指派成功。', 'The plan was not assigned.', '割り当てられませんでした。'],
  ['請用 --date 寫是哪一天做的（可以寫好幾個）。', 'Say on which day it was done with --date (you can give several).', '--date で行った日を書いてください（いくつでも書けます）。'],
  ['請寫是哪幾天做的（dates）。', 'Say on which days it was done (dates).', '行った日を書いてください（dates）。'],
  ['筆記太長了（最多 {0} 個字）。', 'The note is too long (at most {0} characters).', 'メモが長すぎます（{0} 文字まで）。'],
  ['動作的筆記太長了（最多 {0} 個字）。', 'The note on an exercise is too long (at most {0} characters).', '種目のメモが長すぎます（{0} 文字まで）。'],
  ['--item 要寫成「動作=筆記」。', '--item must be written as "exercise=note".', '--item は「種目=メモ」の形で書いてください。'],
  ['items 要是一串 { exercise, note }。', 'items must be a list of { exercise, note }.', 'items は { exercise, note } の配列にしてください。'],
  ['items 的每一項要有 exercise（動作的 id 或名稱）和 note。', 'Each item needs exercise (the exercise\'s id or name) and note.', 'items の各項目には exercise（種目の ID か名前）と note が必要です。'],
  ['請用 --note 寫整次訓練的筆記，或用 --item 動作=筆記 寫某個動作的筆記。', 'Write a note on the whole workout with --note, or on one exercise with --item exercise=note.', 'トレーニング全体のメモは --note で、種目ごとのメモは --item 種目=メモ で書いてください。'],
  ['請寫 note（整次訓練的筆記）或 items（每個動作的筆記）。', 'Write note (on the whole workout) or items (on single exercises).', 'note（トレーニング全体のメモ）か items（種目ごとのメモ）を書いてください。'],
  ['{0} 沒有「{1}」這一筆紀錄。那一天有：{2}', 'There is no record "{1}" on {0}. That day has: {2}', '{0} には「{1}」という記録がありません。その日にあるもの：{2}'],
  ['先補記那一天做的訓練：home-gym logs add <課表> --date {0}', 'First record the workout done that day: home-gym logs add <plan> --date {0}', '先にその日に行ったトレーニングを記録してください：home-gym logs add <メニュー> --date {0}'],
  ['先把那一天做的訓練補記起來。', 'First record the workout done that day.', '先にその日に行ったトレーニングを記録してください。'],
  ['{0} 沒有訓練紀錄，筆記沒有地方寫。{1}', 'There is no workout record on {0}, so there is nowhere to write the note. {1}', '{0} にはトレーニングの記録がないため、メモを書くところがありません。{1}'],
  ['請給要改的紀錄（changes：一串 { record, exercises }）。', 'Give the records to correct (changes: a list of { record, exercises }).', '直す記録を指定してください（changes：{ record, exercises } のリスト）。'],
  ['一次最多改 {0} 筆紀錄，剩下的分幾次送。', 'At most {0} records can be corrected at a time. Send the rest in further batches.', '1回に直せる記録は {0} 件までです。残りは分けて送ってください。'],
  ['{0}：那一次訓練沒有「{1}」這個動作。有的動作：{2}', '{0}: that session has no exercise "{1}". Its exercises: {2}', '{0}：その回のトレーニングには「{1}」という種目がありません。ある種目：{2}'],
  ['{0}：找不到這一筆紀錄，請寫 get_logs 給的 id', '{0}: record not found; use the id from get_logs', '{0}：この記録が見つかりません。get_logs が返す id を書いてください'],
  ['{0}：這一筆還在進行中，做完再改', '{0}: this workout is still in progress; correct it once it is finished', '{0}：このトレーニングはまだ途中です。終わってから直してください'],
  ['{0}：同一筆紀錄寫了兩次，請合在一起', '{0}: the same record is listed twice; put its exercises together', '{0}：同じ記録が2回書かれています。ひとつにまとめてください'],
  ['{0}：同一個動作寫了兩次，請合在一起', '{0}: the same exercise is listed twice; put it together', '{0}：同じ種目が2回書かれています。ひとつにまとめてください'],
  ['有 {0} 個地方要改，沒有存。', '{0} things need fixing; nothing was saved.', '直すところが {0} か所あります。保存していません。'],
  ['{0} 的「{1}」還在進行中，做完再寫筆記。', '"{1}" on {0} is still in progress. Write the note once it is finished.', '{0} の「{1}」はまだ途中です。終わってからメモを書いてください。'],
  ['加 --replace 改成取代原本的。', 'Add --replace to replace the existing notes instead.', '--replace を付けると、元のメモを置き換えます。'],
  ['把 replace 設成 true，改成取代原本的。', 'Set replace to true to replace the existing notes instead.', 'replace を true にすると、元のメモを置き換えます。'],
  ['筆記加起來太長了（最多 {0} 個字）。{1}', 'The notes are too long all together (at most {0} characters). {1}', 'メモが合計で長すぎます（{0} 文字まで）。{1}'],
  ['那一次訓練沒有「{0}」這個動作。有的動作：{1}', 'That session has no exercise "{0}". Its exercises: {1}', 'その回のトレーニングには「{0}」という種目がありません。ある種目：{1}'],
  ['動作庫裡沒有「{0}」這個動作。', 'There is no exercise "{0}" in the library.', '種目ライブラリに「{0}」という種目はありません。'],
  ['動作庫裡沒有「{0}」這個動作', 'There is no exercise "{0}" in the library', '種目ライブラリに「{0}」という種目はありません'],
  ['只有教練可以寫筆記在學生的紀錄上：「{0}」不在你當教練的教室裡。你的學生：{1}', 'Only a coach can write notes on a student\'s record: "{0}" is not in a classroom you coach. Your students: {1}', '生徒の記録にメモを書けるのはコーチだけです：「{0}」はあなたがコーチの教室にいません。あなたの生徒：{1}'],
  ['{0} 只有寫在學生紀錄上的時候才用。', '{0} is only used for a note on a student\'s record.', '{0} は生徒の記録に書くときだけ使います。'],
  ['{0} 還沒到，筆記要記在今天或以前的日子。', '{0} has not come yet; notes go on today or an earlier day.', '{0} はまだ来ていません。メモは今日かそれより前の日に書いてください。'],
  ['請用 --text 寫筆記的內容。', 'Write the note with --text.', '--text でメモの内容を書いてください。'],
  ['請寫 text（筆記的內容）。', 'Write text (the content of the note).', 'text（メモの内容）を書いてください。'],
  ['請用 --exercise 寫是哪一個動作。', 'Say which exercise with --exercise.', '--exercise でどの種目かを書いてください。'],
  ['請寫 exercise（動作的 id 或名稱）。', 'Write exercise (the exercise\'s id or name).', 'exercise（種目の ID か名前）を書いてください。'],
  ['活動資料讀不懂：{0}', 'Could not read the activity data: {0}', '活動のデータを読み取れません：{0}'],
  ['{0} 要是這幾種其中一個：{1}。', '{0} must be one of: {1}.', '{0} は次のどれかにしてください：{1}。'],
  ['請給活動資料（Garmin 的活動，或 activity/v1）。', 'Please give activity data (Garmin activities, or activity/v1).', '活動のデータを渡してください（Garmin の活動か activity/v1）。'],
  ['活動資料有 {0} 個地方要改，沒有存。', 'The activity data has {0} things to fix, so nothing was saved.', '活動のデータに直すところが {0} か所あるため、保存しませんでした。'],
  ['請寫要刪哪一筆：home-gym activities remove <id>（id 用 home-gym activities 看）', 'Say which one to delete: home-gym activities remove <id> (see the ids with home-gym activities)', 'どれを削除するか書いてください：home-gym activities remove <id>（id は home-gym activities で確認できます）'],
  ['請寫要刪哪一筆（id）。', 'Say which one to delete (id).', 'どれを削除するか書いてください（id）。'],
  ['找不到 id 是「{0}」的活動紀錄。', 'Could not find the activity with id "{0}".', 'id が「{0}」の活動の記録が見つかりません。'],
  ['請寫是哪個動作：home-gym exercises alias <動作的 id 或名稱> --add 名稱', 'Say which exercise: home-gym exercises alias <exercise id or name> --add <name>', 'どの種目か書いてください：home-gym exercises alias <種目の ID か名前> --add <名前>'],
  ['請寫是哪個動作（exercise：動作的 id 或名稱）。', 'Say which exercise (exercise: its id or name).', 'どの種目か書いてください（exercise：種目の ID か名前）。'],
  ['{0} 只能寫 {1}（看不懂：{2}）。', '{0} can only be {1} (not understood: {2}).', '{0} に書けるのは {1} だけです（わからないもの：{2}）。'],
  ['{0} 太長了（最多 {1} 個字）。', '{0} is too long (at most {1} characters).', '{0} が長すぎます（{1} 文字まで）。'],
  ['{0} 最多 {1} 點。', '{0} takes at most {1} points.', '{0} は {1} 点までです。'],
  ['{0} 每一點最多 {1} 個字。', 'Each point in {0} is at most {1} characters.', '{0} の各点は {1} 文字までです。'],
  ['{0} 不能同時給內容又拿掉。', '{0} cannot be both given and cleared.', '{0} は内容を書きながら外すことはできません。'],
  ['請至少給 {0} 其中一項，或用 clear 拿掉。', 'Give at least one of {0}, or use clear to take parts off.', '{0} のどれかを1つ以上書くか、clear で外してください。'],
  ['說明和要點只寫怎麼做：某一次訓練的組數、重量、成績（{0}）不要寫在這裡，請記在紀錄或筆記裡。', 'The description and cues only say how to do the exercise: leave out the sets, weights or results of one workout ({0}) and keep them in records or notes.', '説明とポイントにはやり方だけを書きます。ある日のセット数・重さ・記録（{0}）はここに書かず、記録かメモに残してください。'],
  ['{0}（{1}）的說明只寫怎麼做：某一次訓練的組數、重量、成績（{2}）沒有存進去，請記在紀錄或筆記裡。', '{0} ({1}): a description only says how to do the exercise. The sets, weights or results of one workout ({2}) were left out; keep them in records or notes.', '{0}（{1}）：説明にはやり方だけを書きます。ある日のセット数・重さ・記録（{2}）は保存していません。記録かメモに残してください。'],
  ['{0} 要是一個或幾個名稱。', '{0} must be one or more names.', '{0} は1つ以上の名前にしてください。'],
  ['{0} 一次最多 {1} 個名稱。', '{0} takes at most {1} names at a time.', '{0} は一度に {1} 個の名前までです。'],
  ['名稱太長了（最多 {0} 個字）：{1}…', 'A name is too long (at most {0} characters): {1}…', '名前が長すぎます（{0} 文字まで）：{1}…'],
  ['--same-as 和 --not-same 只能寫一個。', 'Give only one of --same-as and --not-same.', '--same-as と --not-same はどちらか一方だけにしてください。'],
  ['same_as 和 not_same 只能給一個。', 'Give only one of same_as and not_same.', 'same_as と not_same はどちらか一方だけにしてください。'],
  ['請寫要做什麼：--add 名稱、--remove 名稱、--same-as 動作，或 --not-same。', 'Say what to do: --add <name>, --remove <name>, --same-as <exercise>, or --not-same.', '何をするか書いてください：--add <名前>、--remove <名前>、--same-as <種目>、または --not-same。'],
  ['請給 add、remove、same_as 或 not_same 其中至少一個。', 'Give at least one of add, remove, same_as or not_same.', 'add、remove、same_as、not_same の少なくとも1つを指定してください。'],
  ['動作庫裡找不到「{0}」。有的動作：{1}', 'Could not find "{0}" in the exercise library. Exercises there are: {1}', '種目ライブラリに「{0}」が見つかりません。ある種目：{1}'],
  ['用 home-gym exercises alias {0} --same-as {1}', 'use home-gym exercises alias {0} --same-as {1}', 'home-gym exercises alias {0} --same-as {1} を使ってください'],
  ['對「{0}」用 same_as 指到「{1}」', 'use same_as on "{0}" pointing to "{1}"', '「{0}」に same_as で「{1}」を指定してください'],
  ['「{0}」已經是另一個動作「{1}」（{2}）的名稱。這兩個是同一個動作的話，{3}。', '"{0}" is already a name of another exercise, "{1}" ({2}). If the two are the same exercise, {3}.', '「{0}」はすでに別の種目「{1}」（{2}）の名前です。2つが同じ種目なら、{3}。'],
  ['一個動作最多 {0} 個其他名稱（現在有 {1} 個）。', 'An exercise can have at most {0} other names (it has {1} now).', '1つの種目の別名は {0} 個までです（今は {1} 個あります）。'],
  ['不能說一個動作跟它自己是同一個。', 'An exercise cannot be the same as itself.', '種目を自分自身と同じとすることはできません。'],
  ['（對它用 not_same）', ' (use not_same on it)', '（それに not_same を使ってください）'],
  ['「{0}」已經算在「{1}」底下了。要反過來的話，先把那一邊拿掉{2}。', '"{0}" is already counted under "{1}". To turn it around, first undo that{2}.', '「{0}」はすでに「{1}」に含まれています。逆にしたい場合は、先にそちらを外してください{2}。'],
  ['：home-gym exercises alias {0} --not-same', ': home-gym exercises alias {0} --not-same', '：home-gym exercises alias {0} --not-same'],
  ['請寫是哪個動作：home-gym exercises demo <動作的 id 或名稱> <YouTube 網址>', 'Say which exercise: home-gym exercises demo <exercise id or name> <YouTube address>', 'どの種目か書いてください：home-gym exercises demo <種目の ID か名前> <YouTube のアドレス>'],
  ['--clear 不能和網址、--from、--to 一起寫。', '--clear cannot be given together with an address, --from or --to.', '--clear はアドレス、--from、--to と一緒には使えません。'],
  ['clear 不能和 url、from、to 一起給。', 'clear cannot be given together with url, from or to.', 'clear は url、from、to と一緒には使えません。'],
  ['請寫 YouTube 影片的網址，或用 --clear 拿掉示範影片。', 'Give the address of a YouTube video, or remove the demo video with --clear.', 'YouTube 動画のアドレスを書くか、--clear でお手本動画を外してください。'],
  ['請給 url（YouTube 影片的網址），或用 clear 拿掉示範影片。', 'Give url (the address of a YouTube video), or remove the demo video with clear.', 'url（YouTube 動画のアドレス）を指定するか、clear でお手本動画を外してください。'],
  ['{0} 要是秒數（例如 12）或 1:30 這樣的時間。', '{0} must be seconds (for example 12) or a time such as 1:30.', '{0} は秒数（たとえば 12）か 1:30 のような時間にしてください。'],
  ['這不是一支 YouTube 影片的網址：{0}', 'This is not the address of a YouTube video: {0}', 'これは YouTube 動画のアドレスではありません：{0}'],
  ['{0} 要比{1}晚。', '{0} must be later than{1}.', '{0} は{1}より後にしてください。'],
  [' {0}（{1} 秒）', ' {0} ({1} s)', ' {0}（{1} 秒）'],
  ['影片開頭', ' the start of the video', '動画の始め'],
  ['「{0}」是課表裡「跟著影片做」的影片，不是一個動作。', '"{0}" is a follow-along video in a plan, not an exercise.', '「{0}」はメニューの「動画と一緒に運動」の動画で、種目ではありません。'],

  /* 課表的檢查（cli/lib/plan-format.mjs，網頁那一份） */
  ['內容是空的。請貼上 AI 產生的課表，或選擇 .json 檔案。', 'It is empty. Paste a plan made by AI, or choose a .json file.', '内容が空です。AI が作ったメニューを貼り付けるか、.json ファイルを選んでください。'],
  ['找不到 JSON 內容（應該以 { 開頭、以 } 結尾）。', 'No JSON was found (it should start with { and end with }).', 'JSON が見つかりません（{ で始まり } で終わるはずです）。'],
  ['JSON 語法有錯：{0}', 'The JSON has a syntax error: {0}', 'JSON の書き方に誤りがあります：{0}'],
  ['最外層必須是一個 JSON 物件（用 { } 包起來）', 'The outermost level must be a JSON object (wrapped in { })', 'いちばん外側は JSON オブジェクト（{ } で囲んだもの）にしてください'],
  ['schema 應該是 "{0}"（目前是 {1}），仍會照這個格式檢查。', 'schema should be "{0}" (it is {1}); it is checked in this format anyway.', 'schema は "{0}" にしてください（今は {1} です）。この形式で確認を続けます。'],
  ['{0}：必填，請寫課表名稱', '{0}: required; write the title of the plan', '{0}：必須です。メニューの名前を書いてください'],
  ['{0}："{1}" 不是 YYYY-MM-DD 格式的日期', '{0}: "{1}" is not a date in YYYY-MM-DD form', '{0}："{1}" は YYYY-MM-DD 形式の日付ではありません'],
  ['沒有寫 weekOf，先當作本週（{0}）。', 'weekOf is missing; taking this week ({0}).', 'weekOf がないため、今週（{0}）とします。'],
  ['{0}：必須是陣列', '{0}: must be an array', '{0}：配列にしてください'],
  ['{0}：必須是物件', '{0}: must be an object', '{0}：オブジェクトにしてください'],
  ['{0}：必填，例如 "chair-sit-to-stand"', '{0}: required, for example "chair-sit-to-stand"', '{0}：必須です。例："chair-sit-to-stand"'],
  ['{0}："{1}" 只能用英文小寫、數字、連字號', '{0}: "{1}" may only use lowercase letters, digits and hyphens', '{0}："{1}" に使えるのは英小文字、数字、ハイフンだけです'],
  ['{0}："{1}" 重複定義了', '{0}: "{1}" is defined twice', '{0}："{1}" が重複して定義されています'],
  ['{0}：必填，請寫動作名稱', '{0}: required; write the name of the exercise', '{0}：必須です。種目の名前を書いてください'],
  ['{0}.youtube 不是一支 YouTube 影片的網址，先忽略。', '{0}.youtube is not the address of a YouTube video; ignored.', '{0}.youtube は YouTube 動画のアドレスではないため、無視します。'],
  ['「{0}」（{1}）和動作庫裡的 {2} 同名，會當成同一個動作，沿用原本的影片筆記。', '"{0}" ({1}) has the same name as {2} in the library, so it is treated as the same exercise and keeps its video notes.', '「{0}」（{1}）は種目ライブラリの {2} と同じ名前なので、同じ種目として扱い、元の動画メモを引き継ぎます。'],
  ['{0}：必填，至少要有一次訓練', '{0}: required; at least one session is needed', '{0}：必須です。少なくとも1回のトレーニングが必要です'],
  ['{0}.day "{1}" 看不懂（要用 mon/tue/wed/thu/fri/sat/sun），先忽略。', '{0}.day "{1}" is not understood (use mon/tue/wed/thu/fri/sat/sun); ignored.', '{0}.day "{1}" を読み取れません（mon/tue/wed/thu/fri/sat/sun を使ってください）。無視します。'],
  ['{0}：必填，至少要有一個動作', '{0}: required; at least one exercise is needed', '{0}：必須です。少なくとも1つの種目が必要です'],
  ['{0}：必填', '{0}: required', '{0}：必須です'],
  ['{0}：找不到動作 "{1}"。請在 exercises 裡定義它（id、name、bodyParts、description）。', '{0}: exercise "{1}" was not found. Define it in exercises (id, name, bodyParts, description).', '{0}：種目 "{1}" が見つかりません。exercises で定義してください（id、name、bodyParts、description）。'],
  ['{0}：必須是 1 到 20 的整數', '{0}: must be a whole number from 1 to 20', '{0}：1 から 20 までの整数にしてください'],
  ['{0}：reps（每組幾下）和 durationSec（每組幾秒）至少要寫一個', '{0}: write at least one of reps (repetitions per set) and durationSec (seconds per set)', '{0}：reps（1セットの回数）と durationSec（1セットの秒数）の少なくとも一方を書いてください'],
  ['{0}：必須是 1 到 500 的整數（只寫數字，不要加「下」）', '{0}: must be a whole number from 1 to 500 (just the number, no unit)', '{0}：1 から 500 までの整数にしてください（数字だけで、単位は付けません）'],
  ['{0}：必須是 1 到 3600 的整數（秒）', '{0}: must be a whole number from 1 to 3600 (seconds)', '{0}：1 から 3600 までの整数にしてください（秒）'],
  ['{0} 同時寫了 reps 和 durationSec，會以 durationSec（計時）為準。', '{0} has both reps and durationSec; durationSec (timed) is used.', '{0} に reps と durationSec の両方があるため、durationSec（時間）を使います。'],
  ['{0}：必須是 0 到 500 的數字（公斤，只寫數字）', '{0}: must be a number from 0 to 500 (kilograms, just the number)', '{0}：0 から 500 までの数にしてください（キログラム、数字だけ）'],
  ['{0}：必須是 0 到 900 的整數（秒）', '{0}: must be a whole number from 0 to 900 (seconds)', '{0}：0 から 900 までの整数にしてください（秒）'],
  /* 耐力課的步驟 */
  ['{0}：必須是 1 到 36000 的整數（秒）', '{0}: must be a whole number from 1 to 36000 (seconds)', '{0}：1 から 36000 までの整数にしてください（秒）'],
  ['{0}：必須是 1 到 300000 的數字（公尺）', '{0}: must be a number from 1 to 300000 (metres)', '{0}：1 から 300000 までの数にしてください（メートル）'],
  ['{0} 同時寫了 durationSec 和 distanceM，會以 durationSec（計時）為準。', '{0} has both durationSec and distanceM; durationSec (time) is used.', '{0} に durationSec と distanceM の両方があるため、durationSec（時間）を使います。'],
  ['{0}.type "{1}" 看不懂（要用 {2}），先當成 other。', '{0}.type "{1}" is not understood (use {2}); treated as other.', '{0}.type "{1}" を読み取れません（{2} を使ってください）。other として扱います。'],
  ['{0}：要用 {1}', '{0}: use {1}', '{0}：{1} を使ってください'],
  ['{0}：min、max（或 value）必須在 {1} 到 {2} 之間，min 不能比 max 大', '{0}: min and max (or value) must be between {1} and {2}, and min cannot be larger than max', '{0}：min と max（または value）は {1}〜{2} の間で、min は max より大きくできません'],
  ['{0}：配速的 min、max（或 value）寫 "5:30" 或秒數（每公里），必須在 {1} 到 {2} 秒之間，min 不能比 max 大', '{0}: pace min and max (or value) are written as "5:30" or in seconds (per kilometre) and must be between {1} and {2} seconds, and min cannot be larger than max', '{0}：ペースの min と max（または value）は「5:30」か秒数（1 km あたり）で書き、{1}〜{2} 秒の間で、min は max より大きくできません'],
  ['{0}：必須是 -30 到 40 的數字（坡度 %）', '{0}: must be a number from -30 to 40 (incline %)', '{0}：-30 から 40 までの数にしてください（傾斜 %）'],
  ['{0}：必填，至少要有一步', '{0}: required; at least one step is needed', '{0}：必須です。少なくとも1つのステップが必要です'],
  ['{0}：必須是 2 到 50 的整數', '{0}: must be a whole number from 2 to 50', '{0}：2 から 50 までの整数にしてください'],
  ['{0}：重複裡面不能再包重複', '{0}: a repeat cannot contain another repeat', '{0}：くり返しの中にくり返しは入れられません'],
  ['{0}：最多 60 步', '{0}: at most 60 steps', '{0}：ステップは 60 個までです'],
  ['{0}.sport "{1}" 看不懂（要用 {2}），先當成 other。', '{0}.sport "{1}" is not understood (use {2}); treated as other.', '{0}.sport "{1}" を読み取れません（{2} を使ってください）。other として扱います。'],
  ['{0} 有 steps，items 先忽略（一次訓練是重訓或耐力課，只能選一種）。', '{0} has steps, so items are ignored (a session is either strength or endurance, not both).', '{0} に steps があるため items は無視します（1回のトレーニングは筋トレか持久系のどちらかです）。'],
  ['這份課表沒有通過檢查，不能寫入：{0}', 'This plan did not pass the checks and cannot be written: {0}', 'このメニューは確認を通らなかったため、書き込めません：{0}'],
  /* 排到日子上、補記：沒做的原因 */
  ['一次最多排 60 天', 'at most 60 days at a time', '一度に60日まで'],
  ['這一次是耐力課：做完了記成活動（add_activities），那一天就會打勾', 'this session is an endurance session: record it as an activity (add_activities) and that day is checked off', 'これは持久系のトレーニングです：アクティビティとして記録（add_activities）すると、その日にチェックが付きます'],
  ['一次最多補記 60 天', 'at most 60 days at a time', '一度に60日まで'],
  ['不是 YYYY-MM-DD 的日期', 'not a date in YYYY-MM-DD form', 'YYYY-MM-DD 形式の日付ではありません'],
  ['沒有這一天', 'no such day', 'その日はありません'],
  ['已經過去的日子', 'a day already past', 'すでに過ぎた日です'],
  ['還沒到的日子', 'a day still to come', 'まだ来ていない日です'],
  ['課表裡沒有這一次訓練', 'the plan has no such session', 'メニューにその回のトレーニングはありません'],
  ['這一次訓練還沒有動作', 'that session has no exercises yet', 'その回のトレーニングにはまだ種目がありません'],
  ['這一天已經記過這一次訓練了', 'that session is already recorded on that day', 'その日にはすでにその回のトレーニングが記録されています'],
  ['那一天已經做完訓練了', 'a workout is already finished on that day', 'その日はすでにトレーニングを終えています'],
  /* 課表還缺什麼（planGaps）：標題和內容 */
  ['做什麼', 'What', '内容'],
  ['每次多久', 'How much', '量'],
  ['多久練一次', 'How often', '頻度'],
  ['多費力', 'How hard', '強さ'],
  ['總共多少', 'In all', '全体の時間'],
  ['怎麼往上加', 'Progress', '段階的に増やす'],
  ['還沒有動作', 'no exercises yet', 'まだ種目がありません'],
  ['沒有肌力和平衡動作', 'no strength or balance exercise', '筋力とバランスの種目がありません'],
  ['沒有肌力動作', 'no strength exercise', '筋力の種目がありません'],
  ['沒有平衡動作', 'no balance exercise', 'バランスの種目がありません'],
  ['{0}一組每邊 {1} 下，超過 15 下{2}', '{0}: {1} repetitions per side in a set, more than 15{2}', '{0}：1セット片側 {1} 回で、15回を超えています{2}'],
  ['{0}一組 {1} 下，超過 15 下{2}', '{0}: {1} repetitions in a set, more than 15{2}', '{0}：1セット {1} 回で、15回を超えています{2}'],
  ['{0}排了 {1} 組，超過 3 組{2}', '{0}: {1} sets, more than 3{2}', '{0}：{1} セットで、3セットを超えています{2}'],
  ['（還有 {0} 個動作）', ' (and {0} more exercises)', '（ほかに {0} 種目）'],
  ['「{0}」還沒排星期幾', '"{0}" has no day of the week yet', '「{0}」の曜日がまだ決まっていません'],
  ['一週只排了 {0} 天肌力（建議 2–3 天）', 'strength on only {0} day(s) a week (2–3 days are advised)', '筋力の日が週に {0} 日だけです（2〜3日がおすすめです）'],
  ['{0} 個動作都沒寫用多重，或做完該有多累', '{0} exercises say neither how heavy nor how tiring they should feel', '{0} 種目で、重さも終わったときのきつさも書かれていません'],
  ['{0}沒寫用多重，或做完該有多累', '{0}: neither how heavy nor how tiring it should feel is written', '{0}：重さも終わったときのきつさも書かれていません'],
  ['「{0}」大約 {1} 分鐘，超過 60 分鐘', '"{0}" takes about {1} minutes, more than 60', '「{0}」は約 {1} 分で、60分を超えています'],
  ['沒寫什麼時候加、一次加多少', 'nothing says when to progress or by how much', 'いつ、どれだけ増やすかが書かれていません'],

  /* 課表以外的運動（cli/lib/activity-format.mjs） */
  ['內容是空的。', 'It is empty.', '内容が空です。'],
  ['找不到 JSON 內容（應該是一個物件或一個陣列）。', 'No JSON was found (it should be an object or an array).', 'JSON が見つかりません（オブジェクトか配列のはずです）。'],
  ['第 {0} 筆不是一筆活動（要是 { } 包起來的物件）。', 'Entry {0} is not an activity (it must be an object wrapped in { }).', '{0} 件目は活動ではありません（{ } で囲んだオブジェクトにしてください）。'],
  ['{0}：開始時間要寫成當地時間 YYYY-MM-DDTHH:MM:SS，不帶時區（收到的是 {1}）。', '{0}: the start time must be local time as YYYY-MM-DDTHH:MM:SS, without a time zone (got {1}).', '{0}：開始時刻は現地時間の YYYY-MM-DDTHH:MM:SS で、タイムゾーンなしで書いてください（受け取ったのは {1} です）。'],
  ['{0}：startedAt 要寫成當地時間 YYYY-MM-DDTHH:MM:SS，不帶時區（收到的是 {1}）。', '{0}: startedAt must be local time as YYYY-MM-DDTHH:MM:SS, without a time zone (got {1}).', '{0}：startedAt は現地時間の YYYY-MM-DDTHH:MM:SS で、タイムゾーンなしで書いてください（受け取ったのは {1} です）。'],
  ['{0}：不知道是哪一天的（沒有日期，也沒有開始時間）。', '{0}: it is not known which day it was (no date and no start time).', '{0}：どの日のものかわかりません（日付も開始時刻もありません）。'],
  ['{0}：date 要寫成 YYYY-MM-DD（收到的是 {1}）。', '{0}: date must be written as YYYY-MM-DD (got {1}).', '{0}：date は YYYY-MM-DD の形で書いてください（受け取ったのは {1} です）。'],
  ['{0}：date（{1}）和 startedAt（{2}）不是同一天。', '{0}: date ({1}) and startedAt ({2}) are not the same day.', '{0}：date（{1}）と startedAt（{2}）が同じ日ではありません。'],
  ['{0}：{1} 還沒到，還沒做的運動不能記。', '{0}: {1} has not come yet; an activity not done yet cannot be recorded.', '{0}：{1} はまだ来ていません。まだ行っていない運動は記録できません。'],
  ['{0}：沒有寫 type（{1} 其中一個）。', '{0}: type is missing (one of {1}).', '{0}：type がありません（{1} のどれか）。'],
  ['{0}：type 要是 {1} 其中一個（收到的是 {2}）。', '{0}: type must be one of {1} (got {2}).', '{0}：type は {1} のどれかにしてください（受け取ったのは {2} です）。'],
  ['{0}：沒有寫花了多久（durationSec，秒數）。', '{0}: how long it took is missing (durationSec, in seconds).', '{0}：かかった時間がありません（durationSec、秒数）。'],
  ['{0}：沒有寫花了多久（秒數）。', '{0}: how long it took is missing (in seconds).', '{0}：かかった時間がありません（秒数）。'],
  ['{0}：durationSec 要是大於 0 的秒數（收到的是 {1}）。', '{0}: durationSec must be a number of seconds above 0 (got {1}).', '{0}：durationSec は 0 より大きい秒数にしてください（受け取ったのは {1} です）。'],
  ['{0}：花了多久要是大於 0 的秒數（收到的是 {1}）。', '{0}: how long it took must be a number of seconds above 0 (got {1}).', '{0}：かかった時間は 0 より大きい秒数にしてください（受け取ったのは {1} です）。'],
  ['{0}：{1}的紀錄沒有 {2} 這一欄，這個數字沒有存。', '{0}: a {1} record has no field {2}; this figure was not kept.', '{0}：{1}の記録には {2} という項目がないため、この数値は保存しませんでした。'],
  ['{0}：{1}（{2}）要是 {3} 到 {4} 的數字（收到的是 {5}）。', '{0}: {1} ({2}) must be a number from {3} to {4} (got {5}).', '{0}：{1}（{2}）は {3} から {4} までの数にしてください（受け取ったのは {5} です）。'],
  ['{0}：note 太長了（最多 2000 個字）。', '{0}: note is too long (at most 2000 characters).', '{0}：note が長すぎます（2000 文字まで）。'],
  ['{0}：source 要是一個簡短的英文小寫字（例如 garmin、manual）。', '{0}: source must be one short lowercase English word (for example garmin, manual).', '{0}：source は短い英小文字の単語にしてください（たとえば garmin、manual）。'],
  ['{0}：沒有 Garmin 的活動代號（activityId）。', '{0}: the Garmin activity id (activityId) is missing.', '{0}：Garmin の活動 ID（activityId）がありません。'],
  ['{0}：exerciseSets 要是 Garmin 給的每一組的資料（一個陣列，或 { "exerciseSets": [...] }）。', '{0}: exerciseSets must be the per-set data from Garmin (an array, or { "exerciseSets": [...] }).', '{0}：exerciseSets は Garmin のセットごとのデータにしてください（配列か { "exerciseSets": [...] }）。'],
  ['第 {0} 筆（{1}）', 'Entry {0} ({1})', '{0} 件目（{1}）'],
  ['請給活動資料：一筆活動、一個陣列，或 { "activities": [...] }。', 'Please give activity data: one activity, an array, or { "activities": [...] }.', '活動のデータを渡してください：1件の活動、配列、または { "activities": [...] }。'],
  ['裡面一筆活動都沒有。', 'There is not a single activity in it.', '活動が1件も入っていません。'],
  ['一次最多 {0} 筆（收到 {1} 筆），請分幾次上傳。', 'At most {0} at a time (got {1}); please upload them in several parts.', '一度に {0} 件までです（受け取ったのは {1} 件）。何回かに分けてアップロードしてください。'],

  /* 指令列工具本身（cli/home-gym.mjs） */
  ['看不懂的選項：--{0}。用 home-gym --help 看用法。', 'Unknown option: --{0}. See home-gym --help for how to use it.', 'わからないオプションです：--{0}。使い方は home-gym --help で確認してください。'],
  ['--{0} 後面要接一個值。', '--{0} needs a value after it.', '--{0} のあとには値が必要です。'],
  ['--lang 要是 zh、en 或 ja（收到的是 {0}）。', '--lang must be zh, en or ja (got {0}).', '--lang は zh、en、ja のどれかにしてください（受け取ったのは {0} です）。'],
  ['exercises alias 只改自己的動作庫，不能加 --who。', 'exercises alias only changes your own exercise library; --who cannot be used.', 'exercises alias は自分の種目ライブラリだけを変更するため、--who は使えません。'],
  ['exercises demo 只改自己的動作庫，不能加 --who。', 'exercises demo only changes your own exercise library; --who cannot be used.', 'exercises demo は自分の種目ライブラリだけを変更するため、--who は使えません。'],
  ['exercises 後面可以接 alias 或 demo；不接就是看動作庫。用 home-gym help exercises 看用法。', 'exercises can be followed by alias or demo; on its own it shows the exercise library. See home-gym help exercises.', 'exercises のあとには alias か demo を付けられます。何も付けなければ種目ライブラリを表示します。使い方は home-gym help exercises で確認してください。'],
  ['請寫要看哪一份課表：home-gym plans show <id 或名稱>', 'Say which plan to show: home-gym plans show <id or name>', 'どのメニューを見るか書いてください：home-gym plans show <ID か名前>'],
  ['請寫課表的檔案（或用 - 從標準輸入讀）：home-gym plans {0} <檔案>', 'Give the plan file (or - to read standard input): home-gym plans {0} <file>', 'メニューのファイルを書いてください（- なら標準入力から読みます）：home-gym plans {0} <ファイル>'],
  ['請寫紀錄的檔案（或 - 從標準輸入讀）：home-gym logs import <檔案 或 ->', 'Name the file with the records (or - to read standard input): home-gym logs import <file or ->', '記録のファイルを書いてください（- なら標準入力から読みます）：home-gym logs import <ファイル または ->'],
  ['檔案不是 JSON，讀不懂。', 'The file is not JSON, so it could not be read.', 'ファイルが JSON ではないため、読み取れません。'],
  ['標準輸入讀不到東西。', 'Nothing could be read from standard input.', '標準入力から何も読み取れません。'],
  ['讀不到檔案 {0}，也沒有這個 id 或名稱的課表。', 'Could not read the file {0}, and there is no plan with that id or name.', 'ファイル {0} を読み取れません。その ID か名前のメニューもありません。'],
  ['讀不到檔案 {0}。', 'Could not read the file {0}.', 'ファイル {0} を読み取れません。'],
  ['plans 後面要接 list、show、check、add 或 assign。用 home-gym help plans 看用法。', 'plans must be followed by list, show, check, add or assign. See home-gym help plans.', 'plans のあとには list、show、check、add、assign のどれかを付けてください。使い方は home-gym help plans で確認してください。'],
  ['logs note 一次寫一天：--date 只能有一個。', 'logs note writes one day at a time: give only one --date.', 'logs note は一度に1日分です：--date は1つだけにしてください。'],
  ['請寫是哪一份課表：home-gym logs add <我的課表 id 或名稱> --date 日期', 'Say which plan: home-gym logs add <id or name of your plan> --date <date>', 'どのメニューか書いてください：home-gym logs add <自分のメニューの ID か名前> --date <日付>'],
  ['請寫活動資料的檔案（或 - 從標準輸入讀）：home-gym activities {0} <檔案 或 ->', 'Give the activity file (or - to read standard input): home-gym activities {0} <file or ->', '活動のデータのファイルを書いてください（- なら標準入力から読みます）：home-gym activities {0} <ファイル または ->'],
  ['activities 後面可以接 check、add、remove 或 garmin-last；不接就是看紀錄。用 home-gym help activities 看用法。', 'activities can be followed by check, add, remove or garmin-last; on its own it shows the records. See home-gym help activities.', 'activities のあとには check、add、remove、garmin-last を付けられます。何も付けなければ記録を表示します。使い方は home-gym help activities で確認してください。'],
  ['day 一次看一天：--date 只能有一個。', 'day shows one day at a time: give only one --date.', 'day は一度に1日分です：--date は1つだけにしてください。'],
  ['沒有「{0}」這個指令。用 home-gym --help 看有哪些指令。', 'There is no command "{0}". See home-gym --help for the commands.', '「{0}」というコマンドはありません。コマンドの一覧は home-gym --help で確認してください。'],
  ['程式出錯了：{0}', 'Something went wrong: {0}', 'プログラムでエラーが起きました：{0}'],
  /* 登入 */
  ['只接受這台電腦自己的連線', 'Only connections from this computer itself are accepted', 'このパソコン自身からの接続だけを受け付けます'],
  ['沒有這一頁', 'There is no such page', 'このページはありません'],
  ['來源不對', 'Wrong origin', '送信元が正しくありません'],
  ['這不是這一次登入的回應，請回到終端機再執行一次 home-gym login', 'This is not the answer to this sign-in. Go back to the terminal and run home-gym login again', 'これは今回のログインへの応答ではありません。ターミナルに戻って、もう一度 home-gym login を実行してください'],
  ['已取消', 'Cancelled', 'キャンセルしました'],
  ['沒有登入：在網頁上取消了。', 'Not signed in: it was cancelled on the web page.', 'ログインしませんでした：ウェブページでキャンセルされました。'],
  ['回應裡少了登入資料', 'The answer is missing the sign-in details', '応答にログイン情報がありません'],
  ['沒有登入：網頁傳回來的資料不完整。', 'Not signed in: what the web page sent back was incomplete.', 'ログインしませんでした：ウェブページから返ってきたデータが不完全です。'],
  ['通行碼不能用', 'The token does not work', 'トークンが使えません'],
  ['沒有登入：網頁給的通行碼不能用。', 'Not signed in: the token from the web page does not work.', 'ログインしませんでした：ウェブページから受け取ったトークンが使えません。'],
  ['登入資料和帳號對不上', 'The sign-in details do not match the account', 'ログイン情報とアカウントが一致しません'],
  ['沒有登入：登入資料和帳號對不上。', 'Not signed in: the sign-in details do not match the account.', 'ログインしませんでした：ログイン情報とアカウントが一致しません。'],
  ['已登入：{0}（{1}）', 'Signed in: {0} ({1})', 'ログインしました：{0}（{1}）'],
  ['沒有登入：{0}', 'Not signed in: {0}', 'ログインしませんでした：{0}'],
  ['等太久了，沒有登入。請再執行一次 home-gym login。', 'Waited too long; not signed in. Please run home-gym login again.', '待ち時間が長すぎたため、ログインしませんでした。もう一度 home-gym login を実行してください。'],
  ['請在這台電腦的瀏覽器打開下面的網址，登入後按「允許」：\n{0}\n', 'Open the address below in a browser on this computer, sign in, and allow the request:\n{0}\n', 'このパソコンのブラウザで次のアドレスを開き、ログインしてから許可してください：\n{0}\n'],
  ['已登出：這台電腦上的登入資料刪掉了。\n給這台電腦的通行碼還留在帳號裡；要讓它失效，到 HomeGym家裡健身 網頁的「設定」把它撤銷。', 'Signed out: the sign-in saved on this computer was deleted.\nThe token given to this computer is still in the account; to make it stop working, revoke it under Settings on the HomeGym website.', 'ログアウトしました：このパソコンに保存されていたログイン情報を削除しました。\nこのパソコンに渡したトークンはアカウントに残っています。無効にするには、HomeGym おうちで運動 のウェブサイトの設定で取り消してください。'],
  ['本來就沒有登入。', 'You were not signed in.', 'もともとログインしていません。'],

  /* 最後：「第幾項／第幾筆：＋另一句」（前面都對不到才用） */
  ['第 {0} 項：{1}', 'Item {0}: {1}', '{0} 項目め：{1}'],
  ['第 {0} 筆：{1}', 'Entry {0}: {1}', '{0} 件目：{1}'],
  ['第 {0} 項', 'Item {0}', '{0} 項目め'],
  ['第 {0} 筆', 'Entry {0}', '{0} 件目'],
  /* 每一圈、天氣、心率從哪裡量的（activity-format.mjs）；成效分析和個人數字（insights.mjs、actions.mjs、home-gym.mjs） */
  ['laps 要是每一圈一個物件的陣列。', 'laps must be a list with one object per lap.', 'laps はラップごとに1つのオブジェクトを並べた配列にしてください。'],
  ['laps 最多 {0} 圈（收到 {1} 圈）。', 'laps can have at most {0} laps (got {1}).', 'laps は最大 {0} ラップまでです（{1} ラップ受け取りました）。'],
  ['laps 第 {0} 圈不是一個物件。', 'Lap {0} in laps is not an object.', 'laps の {0} 番目のラップがオブジェクトではありません。'],
  ['laps 第 {0} 圈的 {1} 要是 {2} 到 {3} 的數字（收到的是 {4}）。', 'In lap {0} of laps, {1} must be a number from {2} to {3} (got {4}).', 'laps の {0} 番目のラップの {1} は {2} から {3} までの数にしてください（受け取ったのは {4} です）。'],
  ['laps 第 {0} 圈的 intensity 要是 {1} 其中一個。', 'In lap {0} of laps, intensity must be one of {1}.', 'laps の {0} 番目のラップの intensity は {1} のいずれかにしてください。'],
  ['laps 第 {0} 圈沒有 durationSec（這一圈幾秒）。', 'Lap {0} in laps has no durationSec (its length in seconds).', 'laps の {0} 番目のラップに durationSec（そのラップの秒数）がありません。'],
  ['weather 要是一個物件（例如 { "tempC": 24.6, "dewC": 21.2 }）。', 'weather must be an object (for example { "tempC": 24.6, "dewC": 21.2 }).', 'weather はオブジェクトにしてください（例：{ "tempC": 24.6, "dewC": 21.2 }）。'],
  ['weather.{0} 要是 {1} 到 {2} 的數字（收到的是 {3}）。', 'weather.{0} must be a number from {1} to {2} (got {3}).', 'weather.{0} は {1} から {2} までの数にしてください（受け取ったのは {3} です）。'],
  ['weather 至少要有 tempC（氣溫）。', 'weather needs at least tempC (the air temperature).', 'weather には少なくとも tempC（気温）が必要です。'],
  ['hrSource 要是 {0} 其中一個（收到的是 {1}）。', 'hrSource must be one of {0} (got {1}).', 'hrSource は {0} のいずれかにしてください（受け取ったのは {1} です）。'],
  ['請給要設定的數字，例如 { "hrMax": 194, "lthr": 173 }。', 'Give the figures to set, for example { "hrMax": 194, "lthr": 173 }.', '設定する数値を指定してください。例：{ "hrMax": 194, "lthr": 173 }'],
  ['請寫要設定的數字，例如 home-gym profile set --hr-max 194 --lthr 173', 'Give the figures to set, for example home-gym profile set --hr-max 194 --lthr 173', '設定する数値を書いてください。例：home-gym profile set --hr-max 194 --lthr 173'],
  ['不認得 {0}（可以設：{1}）。', 'Unknown figure {0} (these can be set: {1}).', '{0} は設定できません（設定できるもの：{1}）。'],
  ['{0} 要是 {1} 到 {2} 的數字（收到的是 {3}）。', '{0} must be a number from {1} to {2} (got {3}).', '{0} は {1} から {2} までの数にしてください（受け取ったのは {3} です）。'],
  ['LT1 心率（lt1Hr）要比閾值心率（lthr）低。', 'The LT1 heart rate (lt1Hr) must be lower than the threshold heart rate (lthr).', 'LT1 の心拍数（lt1Hr）は閾値心拍数（lthr）より低くしてください。'],
  ['閾值心率（lthr）要比最大心率（hrMax）低。', 'The threshold heart rate (lthr) must be lower than the maximum heart rate (hrMax).', '閾値心拍数（lthr）は最大心拍数（hrMax）より低くしてください。'],
  ['安靜心率（hrRest）要比最大心率（hrMax）低。', 'The resting heart rate (hrRest) must be lower than the maximum heart rate (hrMax).', '安静時心拍数（hrRest）は最大心拍数（hrMax）より低くしてください。'],
  ['profile 後面可以接 set；不接就是看。用 home-gym help profile 看用法。', 'profile can be followed by set; on its own it shows the figures. See home-gym help profile.', 'profile のあとには set を付けられます。何も付けなければ数値を表示します。使い方は home-gym help profile で確認してください。'],
];

/* 只用在填進去的值裡的字（運動的種類、活動表的欄位和單位）：單獨出現的時候是使用者的資料（例如活動名稱就叫「跑步」），不翻 */
export const WORDS = {
  跑步: ['running', 'ランニング'], 單車: ['cycling', 'サイクリング'], 游泳: ['swimming', '水泳'], 划船: ['rowing', 'ローイング'], 走路: ['walking', 'ウォーキング'],
  健行: ['hiking', 'ハイキング'], 重訓: ['strength training', '筋力トレーニング'], 有氧: ['cardio', '有酸素運動'], 瑜伽: ['yoga', 'ヨガ'], 其他: ['other', 'その他'],
  距離: ['distance', '距離'], 爬升: ['ascent', '上昇'], 下降: ['descent', '下降'], 平均步頻: ['average cadence', '平均ピッチ'], 步數: ['steps', '歩数'],
  平均功率: ['average power', '平均パワー'], 平均划頻: ['average stroke rate', '平均ストロークレート'], 實際在動的時間: ['moving time', '実際に動いていた時間'],
  平均心率: ['average heart rate', '平均心拍数'], 最高心率: ['highest heart rate', '最高心拍数'], 熱量: ['calories', '消費カロリー'],
  有氧訓練效果: ['aerobic training effect', '有酸素トレーニング効果'], 無氧訓練效果: ['anaerobic training effect', '無酸素トレーニング効果'], 訓練負荷: ['training load', 'トレーニング負荷'],
  多累: ['how hard it felt', 'きつさ'], 感覺: ['how it felt', '調子'], 平均迴轉數: ['average cadence', '平均ケイデンス'], 泳池長度: ['pool length', 'プールの長さ'],
  趟數: ['lengths', '本数'], 划水次數: ['strokes', 'ストローク数'], 划槳次數: ['strokes', 'ストローク数'], '平均 SWOLF': ['average SWOLF', '平均 SWOLF'],
  公尺: ['metres', 'メートル'], '步／分': ['steps per minute', '歩／分'], 步: ['steps', '歩'], 瓦: ['watts', 'ワット'], '下／分': ['per minute', '回／分'],
  秒: ['seconds', '秒'], 大卡: ['kcal', 'kcal'], '轉／分': ['rpm', '回転／分'], 趟: ['lengths', '本'], 下: ['times', '回'],
};
const word = (t, lang) => (Object.prototype.hasOwnProperty.call(WORDS, t) ? WORDS[t][lang === 'en' ? 0 : 1] : null);
/** 填進去的值：先整句查表；查不到再看是不是種類、欄位這些字（「距離，公尺」、「running（跑步）、cycling（單車）」也行） */
function trValue(v, lang) {
  const t = trWord(v, lang);
  return lang === 'en' ? t.replace(/、/g, ', ') : t;
}
function trWord(v, lang) {
  const t = tr(v, lang);
  if (t !== v || !CJK.test(v)) return t;
  const w = word(v, lang);
  if (w) return w;
  const dated = /^(\d{4}-\d{2}-\d{2}) (.+)$/.exec(v);   // 活動的「日期 種類」（沒有名稱的活動用種類當名稱）
  if (dated && word(dated[2], lang)) return dated[1] + ' ' + word(dated[2], lang);
  const parts = v.split('，');
  if (parts.length > 1 && parts.every(x => word(x, lang))) return parts.map(x => word(x, lang)).join(lang === 'en' ? ', ' : '、');
  if (/（[^（）]+）/.test(v)) {
    return v.replace(/（([^（）]+)）/g, (m, x) => { const y = word(x, lang); return y ? (lang === 'en' ? ` (${y})` : `（${y}）`) : m; });
  }
  return v;
}

/* ---------- 查表 ---------- */
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
let compiled = null;
function compile() {
  compiled = MESSAGES.map(([zh, en, ja]) => {
    const parts = zh.split(/\{(\d)\}/), lits = parts.filter((_, i) => i % 2 === 0);
    const src = parts.map((p, i) => (i % 2 ? '([\\s\\S]*?)' : esc(p))).join('');
    const order = parts.filter((_, i) => i % 2).map(Number);
    const key = lits.reduce((a, b) => (b.length > a.length ? b : a), '');   // 最長的那一段字：先用 includes 篩掉不可能的
    return { re: new RegExp('^' + src + '$'), order, key, t: { en, ja } };
  });
  return compiled;
}
const CJK = /[㐀-鿿（）「」]/;
/** 一句中文 → 那個語言（zh 或查不到就原樣） */
export function tr(text, lang) {
  if (lang !== 'en' && lang !== 'ja' || typeof text !== 'string' || !text || !CJK.test(text)) return text;
  for (const m of compiled || compile()) {
    if (m.key && !text.includes(m.key)) continue;
    const hit = m.re.exec(text);
    if (!hit) continue;
    const vals = {};
    m.order.forEach((n, i) => { vals[n] = trValue(hit[i + 1], lang); });
    return m.t[lang].replace(/\{(\d)\}/g, (_, n) => (vals[n] === undefined ? '' : vals[n]));
  }
  return text;
}
/** 整包資料裡的每一段字都查一次（物件的欄位名字不動）。查不到的原樣留著，所以人名、課表名稱這些不會被改 */
export function trDeep(v, lang) {
  if (lang !== 'en' && lang !== 'ja') return v;
  if (typeof v === 'string') return tr(v, lang);
  if (Array.isArray(v)) return v.map(x => trDeep(x, lang));
  if (v && typeof v === 'object') { const o = {}; for (const [k, x] of Object.entries(v)) o[k] = trDeep(x, lang); return o; }
  return v;
}
/** trDeep 會不會改到東西（連接器用：沒有要翻的就不用去讀帳號的語言） */
export function hasMessage(v) {
  if (typeof v === 'string') return tr(v, 'en') !== v;
  if (Array.isArray(v)) return v.some(hasMessage);
  if (v && typeof v === 'object') return Object.values(v).some(hasMessage);
  return false;
}

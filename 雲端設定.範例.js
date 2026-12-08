/* 複製成「雲端設定.js」，把 Firebase 主控台「專案設定 → 你的應用程式 → SDK 設定和配置」裡的值貼進來。
   沒有「雲端設定.js」的話網頁照常可以用，只是沒有登入、同步和「家人」。 */
window.FB_CONFIG = {
  apiKey: '',
  authDomain: '',
  projectId: '',
  appId: '',
  // 有架 connector（connector/，讓 AI 應用程式連進來）才要填：它的網址，例如 'https://home-gym-connector.你的帳號.workers.dev'。沒有就留空
  connector: '',
};

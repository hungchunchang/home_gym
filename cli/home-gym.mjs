#!/usr/bin/env node
// 運動筆記的指令列工具：登入之後，在終端機（或讓 AI 助理）讀動作、課表、訓練紀錄，新增課表、（教練）指派課表給學生。
// 它等於同一個帳號的另一台裝置：用你自己的登入，雲端的存取規則照常管著（只能改自己的、只看得到家人和教室讓你看的人）。
// 只用 Node 內建的東西，不用安裝套件。Node 18 以上。
import fs from 'node:fs';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fail, resolveSite, fetchMe, readAuth, notSignedIn, writeAuth, clearAuth, openSession } from './lib/api.mjs';
import { planText, summaryText } from './lib/read.mjs';
import { activitySummaryText } from './lib/activity-format.mjs';
import { bestsText } from './lib/bests.mjs';
import { insightsText } from './lib/insights.mjs';
import * as A from './lib/actions.mjs';
import { envLang, pickLang, tr, trDeep } from './lib/i18n.mjs';
import { HELP_T } from './lib/help-i18n.mjs';

/* 訊息的語言（D23）：--lang zh|en|ja → LC_ALL → LC_MESSAGES → LANG（zh_TW 是中文、ja 是日文，其他都是英文）。
   程式裡寫的是中文；印出來之前用 lib/i18n.mjs 的對照表換成英文或日文。說明（--help）英文、日文的在 lib/help-i18n.mjs */
let LANG = envLang(process.env);
const T = (zh, en, ja) => (LANG === 'en' ? en : LANG === 'ja' ? ja : zh);

const HELP = `HomeGym家裡健身 指令列工具（home-gym）

用法：home-gym <指令> [選項]

登入
  login [--site 網址] [--no-open]   用瀏覽器登入（開網頁按「允許」）；--no-open 只印出網址不自動開
  logout                            登出（刪掉這台電腦上的登入資料）
  whoami                            現在是誰登入

讀資料（預設印 JSON；加 --text 印成好讀的文字）
  people                            我的家人、教室，和我看得到的人
  exercises [--who 誰] [--text]     動作庫（每個動作的其他名稱也列出來）
  plans list [--who 誰]             課表清單
  plans show <id 或名稱> [--who 誰] [--v1] [--text]   一份課表的內容；--v1 印成可以再匯入的格式（workout-plan/v1）
  logs [--who 誰] [--since 日期] [--until 日期] [--days N] [--all] [--text]   訓練紀錄（沒指定範圍就是最近 30 天）
  summary [--who 誰] [--weeks N] [--text]    最近幾週（預設 4 週）：每週哪幾天有運動、每個動作做了多少
  day [--date 日期] [--who 誰]      某一天（不寫就是今天）：排了哪一次訓練、做了什麼、寫了什麼筆記
  activities [--who 誰] [--since 日期] [--until 日期] [--days N] [--all] [--type 種類] [--text]
                                    課表以外的運動（跑步、單車、游泳、划船、走路…）的紀錄（沒指定範圍就是最近 30 天）
  bests [--who 誰] [--type 種類] [--text]   個人最佳：每一種運動最遠、最久、最快的那一次，和每個訓練動作做得最好的那一組
  insights [--who 誰] [--weeks N] [--text]  成效分析：兩軸負荷、強度分布、急慢性負荷比、有氧效率、VDOT 階梯、不同運動之間的影響
  profile [--who 誰]                分析用的個人數字（最大心率、閾值心率…）：存著的，和實際用的（沒設的會估）
  prompt [--who 誰] [--days 14]     排課表要用的說明：課表的格式、動作庫、最近的紀錄（純文字，給 AI 看的）

寫資料
  plans check <檔案 或 ->           檢查一份課表（workout-plan/v1 的 JSON）有沒有寫對，不會存
  plans add <檔案 或 -> [--date 日期[=第幾次] ...] [--done 日期[=第幾次] ...]
                                    把課表加進我的帳號（同名同週的會取代舊的）；--date 順便排到那一天；
                                    --done 那一天已經做過了，補成一筆做完的紀錄
  plans assign <檔案 或 - 或 我的課表 id> --room 教室 --to 名字[,名字…|all] [--date 日期[=第幾次] ...]
                                    教練把課表指派給教室裡的學生（對方下次打開網頁就會收到；家人不能指派）
  logs add <我的課表 id 或名稱> --date 日期[=第幾次] ...
                                    補記：這份課表在那幾天已經做過了（照課表上的組數記成做完的紀錄）
  logs import <檔案 或 -> [--dry-run]
                                    以前的訓練直接存成紀錄，不會多一份課表；一次最多 60 次訓練
  logs note [--date 日期] [--note 文字] [--item 動作=文字 ...] [--replace]
                                    替那一天（不寫就是今天）做完的訓練寫筆記；--item 是某個動作的筆記
  exercises alias <動作的 id 或名稱> [--add 名稱 ...] [--remove 名稱 ...] [--same-as 動作 | --not-same]
                                    記下動作的其他名稱（背蹲舉也叫深蹲）；--same-as 是說它跟動作庫裡的另一個動作是同一個
  exercises demo <動作的 id 或名稱> <YouTube 網址> [--from 時間] [--to 時間]   （或 --clear）
                                    動作的示範影片：一支 YouTube 影片，可以只播其中一段
  profile set [--hr-max N] [--hr-rest N] [--lt1 N] [--lthr N] [--ref-hr N] [--threshold-pace 4:21]
                                    設定自己的個人數字（寫 clear 是清掉那一個）
  activities check <檔案 或 ->      檢查活動資料（Garmin 的活動，或 activity/v1 的 JSON）有沒有寫對，不會存
  activities add <檔案 或 -> [--dry-run]
                                    把課表以外的運動記進我的帳號（同一筆再上傳一次是蓋掉舊的，不會變兩筆）；
                                    Garmin 的重訓帶著每一組（exerciseSets）的話，也記成一筆訓練紀錄
  activities remove <id>            刪掉我的一筆活動紀錄

說明
  --who 誰        名字、email 或 uid；不寫或寫 me 就是自己。只能看家人和教室讓你看得到的人
  日期            YYYY-MM-DD
  - （一個減號）  從標準輸入讀課表
  --lang zh|en|ja 訊息的語言（不寫就看 LC_ALL 或 LANG：中文、日文照設定，其他用英文）
  home-gym help <指令>  看那個指令的說明和例子

例子
  home-gym login
  home-gym summary --who 媽媽 --weeks 4 --text
  home-gym prompt --who 媽媽 > 說明.txt
  home-gym plans check 下週課表.json
  home-gym plans add 下週課表.json --date 2026-12-12=1 --date 2026-12-16=2
  home-gym plans add 上週做的.json --done 2026-12-02=1 --done 2026-12-05=2
  home-gym plans assign 下週課表.json --room 週六班 --to 媽媽,爸爸 --date 2026-12-12
  python3 抓我的Garmin活動.py | home-gym activities add -
`;
const HELP_CMD = {
  login: `home-gym login [--site 網址] [--no-open]

用瀏覽器登入。指令會印出一個網址並幫你打開；在網頁上登入（Google 帳號）後按「允許」，這台電腦就登入好了。
按「允許」會給這台電腦一個專用的通行碼，存在 ~/.config/home-gym/auth.json（只有你自己讀得到）。等 5 分鐘沒有按就結束。

  --site 網址   HomeGym家裡健身 的網址。不寫的話看環境變數 HOME_GYM_SITE，再不然用上次登入的那個網址
  --no-open     不自動開瀏覽器，只印出網址（自己複製去開；要在同一台電腦上的瀏覽器）
`,
  logout: `home-gym logout\n\n登出：刪掉這台電腦上的登入資料。\n給這台電腦的通行碼還留在帳號裡；要讓它失效，到 HomeGym家裡健身 網頁的「設定」把它撤銷。\n`,
  whoami: `home-gym whoami\n\n印出現在登入的是誰：{ "signedIn": true, "name", "email", "uid" }。沒登入的話結束碼是 1。\n`,
  people: `home-gym people [--text]

我的家人、教室和我看得到的人。
  rooms          每個教室：名稱、我是教練還是學生、學生能不能互相看、裡面有誰
  invites        邀請了我、我還沒加入的教室（要到網頁上按「加入」）
  family         我的家人（跟我互相看得到進度）
  familyInvites  邀請我當家人、我還沒接受的（要到網頁的「家人」按「接受」）
  people         我看得到的人（自己排第一個）：名字、email、是不是家人、這週有運動的天數、上次運動的日期
`,
  exercises: `home-gym exercises [--who 誰] [--text]
home-gym exercises alias <動作的 id 或名稱> [--add 名稱 ...] [--remove 名稱 ...] [--same-as 動作 | --not-same]
home-gym exercises demo <動作的 id 或名稱> <YouTube 網址> [--from 時間] [--to 時間]
home-gym exercises demo <動作的 id 或名稱> --clear

動作庫：每個動作的 id、名稱、訓練部位、器材、做法、提醒。
  aliases  這個動作的其他名稱
  same     本人說「跟它是同一個」的動作（那些動作不另外列）

課表裡的動作是照名稱對的：名稱（或其他名稱）跟動作庫裡的一樣，就是同一個動作，不會多出一個重複的。
比名稱的時候不管全形半形、大小寫、空白和標點。

alias   記下一個動作還有哪些名稱，或它跟另一個動作是同一個。只改動作庫裡那一筆，課表和紀錄都不動，隨時可以改回來。
        --add 名稱             多一個名稱（可以寫好幾個 --add）；之後課表、筆記裡用這個名稱，都會對到這個動作
        --remove 名稱          拿掉一個其他名稱
        --same-as 動作         它跟動作庫裡的另一個動作是同一個（寫那個動作的 id 或名稱）：
                               之後看紀錄、整理、個人最佳的時候，兩個算在一起，動作庫也只列那一個
        --not-same             拿掉 --same-as，恢復成各算各的
        徒手做的和扛槓鈴的要不要算同一個，自己決定：算在一起的話，個人最佳就會一起比

demo    動作的示範影片：一支 YouTube 影片（網址寫 youtube.com/watch?v=…、youtu.be/… 或 /shorts/…），網頁上訓練和紀錄的「示範」放它，按了播放才載入。
        --from 時間 --to 時間  只播這一段，一直重播（寫秒數或 1:30 這樣；網址裡的 t= 也算從哪裡開始）
        --clear                拿掉示範影片

例子
  home-gym exercises alias 深蹲 --add 背蹲舉 --add "back squat"
  home-gym exercises alias barbell-squat --same-as 深蹲
  home-gym exercises alias barbell-squat --not-same
  home-gym exercises demo 椅子坐站 https://youtu.be/影片代號 --from 0:12 --to 0:47
`,
  plans: `home-gym plans list [--who 誰]
home-gym plans show <id 或名稱> [--who 誰] [--v1] [--text]
home-gym plans check <檔案 或 ->
home-gym plans add <檔案 或 -> [--date 日期[=第幾次] ...] [--done 日期[=第幾次] ...]
home-gym plans assign <檔案 或 - 或 我的課表 id> --room 教室 --to 名字[,名字…|all] [--date 日期[=第幾次] ...]

list    課表清單（新的在前面）：幾次訓練、幾個動作、排在哪幾天、哪幾天做過
show    一份課表的內容。--v1 印成 workout-plan/v1（可以改一改再用 add 或 assign 放回去）
check   檢查課表的 JSON 有沒有寫對（格式見 home-gym prompt），不會存。有錯的話列出每一個錯、結束碼 1
add     加進我的帳號。課表裡新的動作會加進動作庫；同名同週的課表會取代舊的那一份。
        動作是照名稱對的：名稱（或 home-gym exercises alias 記的其他名稱）跟動作庫裡的一樣，就用原本那個動作，不會多出重複的；
        items 的 exerciseId 也可以直接寫動作的名稱。對到的列在 matched，新建的列在 created，
        可能跟哪個已有的動作是同一個（例如背蹲舉和深蹲）列在 similar：是的話用 exercises alias 記下來
        --date 2026-12-12      把課表排到那一天（課表只有一次訓練，或那一天的星期對得上某一次訓練的 day）
        --date 2026-12-12=2    排第 2 次訓練到那一天；可以寫好幾個 --date
        過去的日子、那天已經做完訓練的，會跳過並列在 skipped
        --done 2026-12-02=1    那一天已經做過第 1 次訓練：照課表上的組數補成一筆做完的紀錄（寫法同 --date，可以寫好幾個）
        補記了的列在 recorded；還沒到的日子、那一天已經記過這一次訓練的，會跳過並列在 skippedDone
assign  教練指派給教室裡已經加入的學生（只有教練可以，家人不能互相指派）。對方下次打開網頁時收到，課表上會標「〈你的名字〉指派」。
        --room 教室的名稱或 id（要是你當教練的）；--to 學生的名字（逗號分開），或 all（全班）
        --date 的寫法同上：順便幫學生排到那一天

例子
  home-gym plans show 本週 --v1 > 這週.json
  cat 下週.json | home-gym plans add - --date 2026-12-12
  home-gym plans assign 下週.json --room 週六班 --to all --date 2026-12-12=1
  home-gym plans add 上週做的.json --done 2026-12-02
`,
  logs: `home-gym logs [--who 誰] [--since 日期] [--until 日期] [--days N] [--all] [--text]
home-gym logs add <我的課表 id 或名稱> --date 日期[=第幾次] ...
home-gym logs import <檔案 或 -> [--dry-run]
home-gym logs note [--date 日期] [--note 文字] [--item 動作=文字 ...] [--replace] [--log 哪一筆]

訓練紀錄，舊的在前面。每一筆：日期、哪份課表的哪一次訓練、每個動作計畫做多少和實際每一組做了多少、筆記。
  沒指定範圍：最近 30 天。--days N：最近 N 天；--since／--until：日期範圍；--all：全部
  --text：印成文字（一行一個動作），給人或 AI 直接讀

add     補記：以前做過、但當時沒有用網頁記錄的訓練。照那份課表上的組數記成一筆做完的紀錄（之後可以在網頁的「紀錄」修改）。
        --date 2026-12-02      那一天做的（課表只有一次訓練，或那一天的星期對得上某一次訓練的 day）
        --date 2026-12-02=2    那一天做的是第 2 次訓練；可以寫好幾個 --date
        還沒到的日子、那一天已經記過這一次訓練的，會跳過並列在 skipped
        --room 教室 --to 名字[,名字…|all]  教練幫教室裡的學生記（用我的課表，直接進學生的紀錄；家人不行）
        課表還不在帳號裡的話，用 plans add <檔案> --done 日期，一次加課表又補記

import  以前的訓練（筆記本、Excel、別的 App）直接存成紀錄，不會多一份課表。檔案是 JSON，一次最多 60 次訓練：
        [{ "date": "2026-11-03", "title": "下肢", "items": [{ "exercise": "深蹲", "sets": [{ "reps": 10, "weightKg": 40, "count": 2 }, { "reps": 6, "weightKg": 50 }] }] }]
        每一組寫 reps（幾下）或 durationSec（幾秒）；count 是連續幾組一樣；title、note 可以不寫
        同一天已經有一樣的紀錄會跳過並列在 skipped；--dry-run 只檢查、不存

note    替自己一筆做完的訓練寫筆記（心得、哪裡不舒服、下次想調整的地方）。之後可以在網頁的「紀錄」修改。
        --date 2026-12-09      哪一天的訓練；不寫就是今天
        --note 文字            整次訓練的筆記
        --item 動作=文字       某個動作的筆記（動作寫 id 或名稱）；可以寫好幾個 --item
        --replace              取代原本的筆記；不加的話是接在原本的後面
        --log 哪一筆           那一天有好幾筆紀錄的時候，寫紀錄的 id 或那一次訓練的名稱；不寫就是最後做的那一筆
        那一天沒有做完的紀錄就寫不了：先用 logs add 補記

例子
  home-gym logs --who 媽媽 --days 14 --text
  home-gym logs add 本週課表 --date 2026-12-02=1 --date 2026-12-05=2
  home-gym logs note --note 今天精神不錯，深蹲最後一組膝蓋有點緊 --item 椅子坐站=下次先不加重量
`,
  insights: `home-gym insights [--who 誰] [--weeks N] [--text]

成效分析（從已經存著的活動和訓練紀錄算，最近 N 週，預設 12 週）：
  每一週：各種運動的次數、時間、距離、負荷；兩軸負荷（全身：裝置的訓練負荷，沒有就用心率算 TRIMP；
        衝擊：跑步每公里 1、健行 0.5、走路 0.3，加上每下降 100 公尺 1）；強度分布（輕鬆／中等／高強度的時間）；下肢重訓組數
  急慢性負荷比：兩軸各自的「最近 7 天 ÷ 最近 28 天的週平均」，超過 1.3、1.5 或低於 0.8 會標出來
  有氧效率：路跑換算成「參考心率下的配速」，有天氣的另外給熱修正後的；每週中位數、雜訊、最近 4 週和前 4 週比
  VDOT 階梯：最近半年 5 公里、10 公里、半馬、全馬各自最好的一次全力（名稱像比賽，或平均心率接近閾值心率）
  不同運動之間：跑步效率在「前 48 小時騎車、健行下坡、下肢重訓、硬的跑步、長跑」之後跟沒有的時候差多少（探索性）
  Tanda：最近 8 週的週均跑量、平均配速，和估的全馬配速
活動有每一圈的資料（laps）、天氣（weather）、心率來源（hrSource）的話會更準；個人數字用 home-gym profile set 設定。
  --text：印成文字

例子
  home-gym insights --text
  home-gym insights --weeks 26
  home-gym insights --who 媽媽 --text
`,
  profile: `home-gym profile [--who 誰]
home-gym profile set [--hr-max N] [--hr-rest N] [--lt1 N] [--lthr N] [--ref-hr N] [--threshold-pace 分:秒]

分析（home-gym insights）用的個人數字。不加 set 是看：saved 是帳號裡存的，used 是分析實際用的（沒設的會從紀錄估，estimated 列出哪些是估的）。
set 只改有寫的那幾個；寫 clear 是清掉那一個。
  --hr-max   最大心率（沒設的話取最近一年活動的最高心率）
  --hr-rest  安靜心率（沒設的話用 60）
  --lt1      LT1（有氧閾值）心率：低於它算輕鬆（沒設的話用最大心率 × 0.78）
  --lthr     閾值心率（LT2）：高於它算高強度（沒設的話用最大心率 × 0.89）
  --ref-hr   有氧效率的參考心率（沒設的話用 140）
  --threshold-pace  閾值配速，例如 4:21

例子
  home-gym profile
  home-gym profile set --hr-max 194 --lthr 173 --lt1 150 --hr-rest 50
  home-gym profile set --ref-hr clear
`,
  bests: `home-gym bests [--who 誰] [--type 種類] [--text]

個人最佳（PR／PB）。從已經存著的紀錄算，每一列都帶著是哪一天、哪一筆紀錄。
  其他運動（照種類分）：最長距離、最久；跑步另外有 5 公里、10 公里、半程馬拉松、全程馬拉松最快；
        單車有最快時速（至少 5 公里的那幾次）和最多爬升；健行有最多爬升；
        游泳有每 100 公尺最快（至少 200 公尺）；划船有每 500 公尺最快（至少 500 公尺）；重訓、有氧、瑜伽、其他只有最久
  訓練動作：每個動作單獨一組最好的一次。有負重的看最重（一樣重看做比較多的）、沒有負重的看一組最多幾下、計時的看撐最久幾秒；
        只算做完的訓練，跳過的動作不算，補記的也算
  活動只存每一次的總結，沒有分段的數字，所以「5 公里最快」是估的：從距離在 5 到 5.4 公里（目標的 1 到 1.08 倍）的那幾次裡，
        挑平均配速最快的，換算成剛好 5 公里要多久；沒有這樣的一次就沒有那一列
  一樣好的時候，比較早的那一次是最佳
  --type 種類：只看一種運動（running 跑步、cycling 單車、swimming 游泳、rowing 划船、walking 走路、hiking 健行…）；strength 是重訓：訓練動作的最佳
  --text：印成文字（一種運動一段，一列一行：名稱、數字、哪一天）

例子
  home-gym bests --text
  home-gym bests --type running
  home-gym bests --who 媽媽 --type strength --text
`,
  activities: `home-gym activities [--who 誰] [--since 日期] [--until 日期] [--days N] [--all] [--type 種類] [--laps] [--text]
home-gym activities check <檔案 或 ->
home-gym activities add <檔案 或 -> [--dry-run]
home-gym activities remove <id>
home-gym activities garmin-last

課表以外的運動（跑步、單車、游泳、划船、走路、健行…）的紀錄，舊的在前面。每一筆是那一次運動的總結：日期、種類、多久、多遠、心率…，不存路線。
  沒指定範圍：最近 30 天。--days N：最近 N 天；--since／--until：日期範圍；--all：全部
  --type 種類：只看一種（running 跑步、cycling 單車、swimming 游泳、rowing 划船、walking 走路、hiking 健行、strength 重訓、cardio 有氧、yoga 瑜伽、other 其他）
  --laps：每一筆帶著每一圈的數字（沒加只說有幾圈：lapCount）
  --text：印成文字（一行一筆：日期、種類、名稱、多久、多遠、配速或時速、平均心率）

add     把活動記進我的帳號。檔案是 JSON：一筆活動、一個陣列，或 { "activities": [...] }；寫 - 是從標準輸入讀。三種寫法都收，可以混在一起：
        1. Garmin Connect 的活動原樣（活動清單裡的每一筆，或單一活動的詳細資料）：activityId、activityName、startTimeLocal、activityType.typeKey、distance、duration、averageHR…
        2. 底線寫法的一列：activity_id、date、start_local、type、name、distance_m、duration_s、avg_hr…（從 Garmin 抓下來存在自己資料庫的那種）
        3. 自己寫的（activity/v1）：type、durationSec（秒）一定要有；date 不寫就是今天；其他有什麼寫什麼，例如
           { "type": "running", "date": "2026-12-06", "durationSec": 1800, "distanceM": 5000, "avgHr": 142, "note": "河濱慢跑" }
        每一種運動收的數字不一樣（游泳有泳池長度、趟數；單車有功率…）；不是那一種運動的數字不存，會列在 warnings。
        同一筆再上傳一次（Garmin 的同一個活動；或同一天、同一種、一樣久、一樣遠）是蓋掉舊的，不會變兩筆，所以可以整批重複上傳。
        有任何一筆寫錯就整批不存，並列出要改的地方。還沒到的日子不收。
        Garmin 的重訓可以帶著 exerciseSets（Garmin Connect 每一組的資料）：每一組會一起記成一筆訓練紀錄（沒有課表的那種），
        連在一起的同一個動作算一個動作、重量換成公斤；手錶沒認出來的動作叫「未辨識的動作 1、2…」，可以在網頁上改名。
        對不上動作庫的動作會新建。再上傳一次一樣是蓋掉，在網頁上改過的動作名稱和筆記會留著。
        --dry-run：照樣檢查、算好，只印會寫多少（活動幾筆、訓練紀錄幾筆、幾個動作、幾組、新建哪些動作），不存
check   跟 add 一樣檢查，但是不存（印出完整的結果）
remove  刪掉我的一筆活動紀錄（id 用 home-gym activities 看）
garmin-last  Garmin 重訓每一組的資料上次匯入到哪裡：lastId 是匯入過的（包括後來刪掉的）最新的 Garmin 活動代號，
        deleted 是刪掉的 Garmin 活動代號。garmin_sets.py 平常用它只抓上次之後的新活動、不把刪掉的抓回來

例子
  home-gym activities --days 14 --text
  home-gym activities --who 媽媽 --type walking --all
  python3 抓我的Garmin活動.py | home-gym activities add -
  python3 garmin_sets.py > 重訓.json && home-gym activities add 重訓.json --dry-run          # 上次匯入之後的新重訓
  python3 garmin_sets.py --days 60 > 重訓.json && home-gym activities add 重訓.json      # 最近 60 天全部重抓（刪掉的也會回來）
  home-gym activities check 這個月的活動.json
  home-gym activities remove garmin-12345678901
`,
  summary: `home-gym summary [--who 誰] [--weeks N] [--text]

最近 N 週（預設 4）的整理：每一週哪幾天有運動；每個動作做過幾次、上次是哪天、上次計畫和實際做了多少。
`,
  prompt: `home-gym prompt [--who 誰] [--days 14]

印出排課表要用的說明（純文字）：課表 JSON 的格式（workout-plan/v1）、那個人動作庫裡已有的動作（請沿用 id）、
最近 N 天（預設 14）的訓練紀錄，有記其他名稱的話最後列出哪些名稱是同一個動作。
把它交給 AI，請它照格式產生一份課表，再用 plans check／add／assign。
`,
};

/* ---------- 讀指令的選項 ---------- */
const VALUE_FLAGS = new Set(['lang', 'site', 'who', 'since', 'until', 'days', 'weeks', 'room', 'to', 'from', 'date', 'done', 'note', 'item', 'log', 'type', 'add', 'remove', 'same-as', 'hr-max', 'hr-rest', 'lt1', 'lthr', 'ref-hr', 'threshold-pace']);
const BOOL_FLAGS = new Set(['text', 'json', 'v1', 'no-open', 'all', 'help', 'replace', 'not-same', 'dry-run', 'clear', 'laps']);
const MANY_FLAGS = new Set(['date', 'done', 'item', 'add', 'remove']);   // 可以寫好幾次的
function parseArgs(argv) {
  const pos = [], flags = { date: [], done: [], item: [], add: [], remove: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '-h') { flags.help = true; continue; }
    if (a === '-' || !a.startsWith('--')) { pos.push(a); continue; }
    const eq = a.indexOf('='), k = a.slice(2, eq === -1 ? undefined : eq);
    if (BOOL_FLAGS.has(k)) { flags[k] = true; continue; }
    if (!VALUE_FLAGS.has(k)) throw fail('usage', `看不懂的選項：--${k}。用 home-gym --help 看用法。`);
    const v = eq !== -1 ? a.slice(eq + 1) : argv[++i];
    if (v == null || v === '') throw fail('usage', `--${k} 後面要接一個值。`);
    if (MANY_FLAGS.has(k)) flags[k].push(v); else flags[k] = v;
  }
  return { pos, flags };
}
const out = o => process.stdout.write(JSON.stringify(trDeep(o, LANG), null, 2) + '\n');   // JSON 裡的訊息（提醒、沒排上的原因…）也照語言；名字、課表這些資料不動
const text = t => process.stdout.write(String(t).replace(/\n*$/, '\n'));
const CLI = { cli: true };   // 給 lib/actions.mjs：錯誤訊息用指令列的說法（--date、--to…）

/* ---------- 登入 ---------- */
const CB_PAGE = () => `<!doctype html><html lang="${T('zh-Hant', 'en', 'ja')}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${T('HomeGym家裡健身 指令列登入', 'HomeGym command-line sign-in', 'HomeGym おうちで運動 コマンドラインのログイン')}</title>
<style>body{font-family:${T('"PingFang TC","Noto Sans TC","Microsoft JhengHei",', '', '"Hiragino Sans","Noto Sans JP",')}system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f2f2ee;color:#1a2420}main{background:#fff;border:1px solid #dcdcd4;border-radius:1rem;padding:2rem 2.4rem;font-size:1.3rem;max-width:28rem;text-align:center}</style></head>
<body><main id="m" role="status">${T('登入中…', 'Signing in…', 'ログインしています…')}</main>
<script>
(async () => {
  const m = document.getElementById('m'), body = location.hash.slice(1);
  history.replaceState(null, '', location.pathname);   // 網址上的登入資料馬上拿掉
  try {
    const r = await fetch('/done', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body });
    const j = await r.json();
    m.textContent = j.ok ? ${JSON.stringify(T('登入好了，可以關掉這個分頁', 'Signed in. You can close this tab', 'ログインしました。このタブは閉じてかまいません'))} : ${JSON.stringify(T('沒有登入成功：', 'Not signed in: ', 'ログインできませんでした：'))} + (j.error || '');
  } catch (e) { m.textContent = ${JSON.stringify(T('沒有登入成功：連不上指令列工具（可能已經結束，或等太久了）', 'Not signed in: could not reach the command-line tool (it may have ended, or waited too long)', 'ログインできませんでした：コマンドラインツールに接続できません（終了したか、待ち時間が長すぎた可能性があります）'))}; }
})();
</script></body></html>`;
function openBrowser(url) {
  try {
    const [cmd, args] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url.replace(/&/g, '^&')]] : ['xdg-open', [url]];
    const p = spawn(cmd, args, { stdio: 'ignore', detached: true });
    p.on('error', () => {}); p.unref();
  } catch (e) { /* 開不了就請人自己複製網址 */ }
}
async function cmdLogin(flags) {
  const { site } = await resolveSite(flags.site);
  await fetchMe({ site });   // 先問一聲：這個網址真的是運動筆記嗎（不是的話現在就說，不要等開了瀏覽器才卡住）
  const state = crypto.randomBytes(16).toString('hex');
  const isLoop = a => a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
  let finish; const done = new Promise(res => { finish = res; });
  let port = 0;
  const server = http.createServer((req, res) => {
    const send = (code, type, body) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-content-type-options': 'nosniff' }); res.end(body); };
    const json = (code, o) => send(code, 'application/json; charset=utf-8', JSON.stringify(trDeep(o, LANG)));
    const hosts = [`127.0.0.1:${port}`, `localhost:${port}`];
    if (!isLoop(req.socket.remoteAddress) || !hosts.includes(String(req.headers.host || ''))) { json(403, { ok: false, error: '只接受這台電腦自己的連線' }); return; }   // 只收本機的連線
    const p = new URL(req.url, 'http://127.0.0.1').pathname;
    if (req.method === 'GET' && p === '/cb') { send(200, 'text/html; charset=utf-8', CB_PAGE()); return; }
    if (req.method !== 'POST' || p !== '/done') { json(404, { ok: false, error: '沒有這一頁' }); return; }
    if (req.headers.origin && !hosts.map(h => 'http://' + h).includes(req.headers.origin)) { json(403, { ok: false, error: '來源不對' }); return; }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', c => { body += c; if (body.length > 20000) req.destroy(); });
    req.on('end', async () => {
      const q = new URLSearchParams(body), st = q.get('state') || '';
      const got = Buffer.from(st), want = Buffer.from(state), same = got.length === want.length && crypto.timingSafeEqual(got, want);
      if (!same) { json(400, { ok: false, error: '這不是這一次登入的回應，請回到終端機再執行一次 home-gym login' }); return; }   // 不是這一次的：不理它，繼續等
      if (q.get('error')) { json(200, { ok: false, error: '已取消' }); finish({ code: 1, msg: '沒有登入：在網頁上取消了。' }); return; }
      const token = q.get('token') || '', uid = q.get('uid') || '';
      if (!/^hgp_\S{1,500}$/.test(token) || !uid) { json(400, { ok: false, error: '回應裡少了登入資料' }); finish({ code: 1, msg: '沒有登入：網頁傳回來的資料不完整。' }); return; }
      try {
        const me = await fetchMe({ site, token });   // 真的拿去問一次：確認這個通行碼能用，而且就是那個人的
        if (!me) { json(400, { ok: false, error: '通行碼不能用' }); finish({ code: 1, msg: '沒有登入：網頁給的通行碼不能用。' }); return; }
        if (me.uid !== uid) { json(400, { ok: false, error: '登入資料和帳號對不上' }); finish({ code: 1, msg: '沒有登入：登入資料和帳號對不上。' }); return; }
        const email = me.email || String(q.get('email') || '').toLowerCase(), name = me.name || q.get('name') || email.split('@')[0];
        writeAuth({ site, uid, email, name, token });
        json(200, { ok: true, name });
        finish({ code: 0, msg: `已登入：${name}（${email}）` });
      } catch (e) {
        json(400, { ok: false, error: e.message });
        finish({ code: 1, msg: '沒有登入：' + e.message });
      }
    });
  });
  await new Promise((res, rej) => { server.once('error', rej); server.listen(0, '127.0.0.1', res); });
  port = server.address().port;
  const url = `${site}/#/cli?port=${port}&state=${state}`;
  text(tr(`請在這台電腦的瀏覽器打開下面的網址，登入後按「允許」：\n${url}\n`, LANG));
  if (!flags['no-open']) openBrowser(url);
  const ms = Number(process.env.HOME_GYM_LOGIN_TIMEOUT_MS) || 300000;
  const timer = setTimeout(() => finish({ code: 1, msg: '等太久了，沒有登入。請再執行一次 home-gym login。' }), ms);
  const r = await done;
  clearTimeout(timer);
  await new Promise(res => setTimeout(res, 150));   // 讓瀏覽器收完最後那個回應
  server.close(); if (server.closeAllConnections) server.closeAllConnections();
  if (r.code) throw fail('login', r.msg);
  text(tr(r.msg, LANG));
}

/* ---------- 讀資料、寫資料：實際做的事都在 lib/actions.mjs，這裡只管讀選項和印出來 ---------- */
async function cmdPeople(flags) {
  const res = await A.people(openSession());
  if (!flags.text) { out(res); return; }
  if (LANG !== 'zh') { text(peopleText(res)); return; }
  const L = ['教室'];
  if (!res.rooms.length) L.push('（還沒有教室）');
  for (const r of res.rooms) L.push(`- ${r.name}（我是${r.role}${r.role === '學生' ? `，教練：${r.coach}` : ''}；${r.open ? '大家互相看得到進度' : '只有教練看得到進度'}）${r.students && r.students.length ? '：' + r.students.join('、') : ''}${r.invited && r.invited.length ? `；還沒加入：${r.invited.join('、')}` : ''}`);
  if (res.invites.length) { L.push('', '邀請（到網頁的「教室」按加入）'); for (const r of res.invites) L.push(`- ${r.name}（教練：${r.coach}）`); }
  L.push('', '家人', res.family.length ? '- ' + res.family.join('、') : '（還沒有家人）');
  if (res.familyInvites.length) { L.push('', '家人的邀請（到網頁的「家人」按接受）'); for (const r of res.familyInvites) L.push(`- ${r.name} ${r.email}`); }
  L.push('', '看得到的人');
  for (const p of res.people) L.push(`- ${p.name}${p.me ? '（我）' : p.family ? '（家人）' : ''} ${p.email}：這週 ${p.daysThisWeek} 天${p.lastTrained ? `，上次運動 ${p.lastTrained}` : '，還沒有紀錄'}`);
  text(L.join('\n'));
}
/** people --text 的英文、日文（D23；中文的在上面） */
function peopleText(res) {
  const en = LANG === 'en', sep = en ? ', ' : '、', coachRole = r => r.role !== '學生';
  const L = [T('', 'Classrooms', '教室')];
  if (!res.rooms.length) L.push(T('', '(no classrooms yet)', '（まだ教室がありません）'));
  for (const r of res.rooms) {
    const role = coachRole(r) ? T('', 'I am the coach', '自分はコーチ') : T('', `I am a student, coach: ${r.coach}`, `自分は生徒、コーチ：${r.coach}`);
    const open = r.open ? T('', 'everyone sees each other\'s progress', '全員が進み具合を見られる') : T('', 'only the coach sees progress', 'コーチだけが進み具合を見られる');
    L.push(en ? `- ${r.name} (${role}; ${open})${r.students && r.students.length ? ': ' + r.students.join(sep) : ''}${r.invited && r.invited.length ? `; not joined yet: ${r.invited.join(sep)}` : ''}`
      : `- ${r.name}（${role}；${open}）${r.students && r.students.length ? '：' + r.students.join(sep) : ''}${r.invited && r.invited.length ? `；まだ参加していない：${r.invited.join(sep)}` : ''}`);
  }
  if (res.invites.length) { L.push('', T('', 'Invitations (join on the web page)', '招待（ウェブページで参加します）')); for (const r of res.invites) L.push(en ? `- ${r.name} (coach: ${r.coach})` : `- ${r.name}（コーチ：${r.coach}）`); }
  L.push('', T('', 'Family', '家族'), res.family.length ? '- ' + res.family.join(sep) : T('', '(no family members yet)', '（まだ家族がいません）'));
  if (res.familyInvites.length) { L.push('', T('', 'Family invitations (accept on the web page)', '家族への招待（ウェブページで受け入れます）')); for (const r of res.familyInvites) L.push(`- ${r.name} ${r.email}`); }
  L.push('', T('', 'People I can see', '見られる人'));
  for (const p of res.people) {
    const who = p.me ? T('', ' (me)', '（自分）') : p.family ? T('', ' (family)', '（家族）') : '';
    L.push(en ? `- ${p.name}${who} ${p.email}: ${p.daysThisWeek} day(s) this week${p.lastTrained ? `, last exercise ${p.lastTrained}` : ', no records yet'}`
      : `- ${p.name}${who} ${p.email}：今週 ${p.daysThisWeek} 日${p.lastTrained ? `、最後の運動 ${p.lastTrained}` : '、まだ記録がありません'}`);
  }
  return L.join('\n');
}
async function cmdExercises(pos, flags) {
  if (pos[0] === 'alias') {
    if (!pos[1]) throw fail('usage', '請寫是哪個動作：home-gym exercises alias <動作的 id 或名稱> --add 名稱');
    if (flags.who != null) throw fail('usage', 'exercises alias 只改自己的動作庫，不能加 --who。');
    out(await A.exerciseAlias(openSession(), { exercise: pos[1], add: flags.add, remove: flags.remove, sameAs: flags['same-as'], notSame: flags['not-same'] === true }, CLI));
    return;
  }
  if (pos[0] === 'demo') {
    if (!pos[1]) throw fail('usage', '請寫是哪個動作：home-gym exercises demo <動作的 id 或名稱> <YouTube 網址>');
    if (flags.who != null) throw fail('usage', 'exercises demo 只改自己的動作庫，不能加 --who。');
    out(await A.exerciseDemo(openSession(), { exercise: pos[1], url: pos[2], from: flags.from, to: flags.to, clear: flags.clear === true }, CLI));
    return;
  }
  if (pos[0] != null) throw fail('usage', 'exercises 後面可以接 alias 或 demo；不接就是看動作庫。用 home-gym help exercises 看用法。');
  const res = await A.exercises(openSession(), { who: flags.who });
  if (!flags.text) { out(res); return; }
  const also = e => [...(e.aliases || []), ...(e.same || []).flatMap(x => [x.name, ...(x.aliases || [])])];
  text(res.exercises.length ? res.exercises.map(e => `- ${e.id}｜${e.name}${e.bodyParts ? '｜' + e.bodyParts.join('、') : ''}${also(e).length ? T('｜也叫 ', '｜also called ', '｜別名 ') + also(e).join('、') : ''}`).join('\n') : T('（動作庫是空的）', '(the exercise library is empty)', '（種目ライブラリは空です）'));
}
async function cmdPlans(pos, flags) {
  const sub = pos[0];
  if (sub === 'list') {
    const res = await A.plansList(openSession(), { who: flags.who });
    if (!flags.text) { out(res); return; }
    text(res.plans.length ? res.plans.map(p => LANG === 'zh'
      ? `- ${p.id}｜${p.title}｜${p.weekOf} 那一週｜${p.sessions} 次訓練、${p.exercises} 個動作${p.assignedBy ? `｜${p.assignedBy}指派` : ''}${p.scheduled.length ? `｜排在 ${p.scheduled.join('、')}` : ''}${p.done.length ? `｜做過 ${p.done.join('、')}` : ''}`
      : LANG === 'en'
        ? `- ${p.id}｜${p.title}｜week of ${p.weekOf}｜${p.sessions} session(s), ${p.exercises} exercise(s)${p.assignedBy ? `｜assigned by ${p.assignedBy}` : ''}${p.scheduled.length ? `｜scheduled on ${p.scheduled.join(', ')}` : ''}${p.done.length ? `｜done on ${p.done.join(', ')}` : ''}`
        : `- ${p.id}｜${p.title}｜${p.weekOf} の週｜トレーニング ${p.sessions} 回、種目 ${p.exercises} 個${p.assignedBy ? `｜${p.assignedBy}が割り当て` : ''}${p.scheduled.length ? `｜予定 ${p.scheduled.join('、')}` : ''}${p.done.length ? `｜実施 ${p.done.join('、')}` : ''}`).join('\n') : T('（還沒有課表）', '(no plans yet)', '（まだメニューがありません）'));
    return;
  }
  if (sub === 'show') {
    if (!pos[1]) throw fail('usage', '請寫要看哪一份課表：home-gym plans show <id 或名稱>');
    const res = await A.planShow(openSession(), { plan: pos[1], who: flags.who, v1: !!flags.v1 });
    if (flags.text && !flags.v1) text(planText(res)); else out(res);
    return;
  }
  if (sub === 'check' || sub === 'add' || sub === 'assign') {
    if (!pos[1]) throw fail('usage', `請寫課表的檔案（或用 - 從標準輸入讀）：home-gym plans ${sub} <檔案>`);
    const session = openSession();
    /* 課表從哪裡來：檔案、標準輸入，或（assign 的時候）我自己的一份課表 */
    const mine = sub === 'assign' && pos[1] !== '-' && !fs.existsSync(pos[1]);
    let plan = { ref: pos[1] };
    if (!mine) {
      let src;
      try { src = fs.readFileSync(pos[1] === '-' ? 0 : pos[1], 'utf8'); }
      catch (e) { throw fail('not-found', pos[1] === '-' ? '標準輸入讀不到東西。' : `讀不到檔案 ${pos[1]}${sub === 'assign' ? '，也沒有這個 id 或名稱的課表' : ''}。`); }
      plan = A.planFromText(src);
    }
    if (sub === 'check') { out(await A.planAdd(session, { plan, dryRun: true }, CLI)); return; }
    if (sub === 'add') { out(await A.planAdd(session, { plan, dates: flags.date, done: flags.done }, CLI)); return; }
    try { out(await A.planAssign(session, { plan, room: flags.room, to: flags.to, dates: flags.date }, CLI)); }
    catch (e) { throw mine && e.code === 'not-found' && e.what === 'plan' ? fail('not-found', `讀不到檔案 ${pos[1]}，也沒有這個 id 或名稱的課表。`) : e; }
    return;
  }
  throw fail('usage', `plans 後面要接 list、show、check、add 或 assign。用 home-gym help plans 看用法。`);
}
async function cmdLogs(pos, flags) {
  if (pos[0] === 'note') {
    if (flags.date.length > 1) throw fail('usage', 'logs note 一次寫一天：--date 只能有一個。');
    const items = flags.item.map(t => { const i = t.indexOf('='); return i === -1 ? { exercise: t, note: '' } : { exercise: t.slice(0, i), note: t.slice(i + 1) }; });
    out(await A.logNote(openSession(), { date: flags.date[0], note: flags.note, items: items.length ? items : undefined, replace: flags.replace === true, log: flags.log }, CLI));
    return;
  }
  if (pos[0] === 'import') {
    if (!pos[1]) throw fail('usage', '請寫紀錄的檔案（或 - 從標準輸入讀）：home-gym logs import <檔案 或 ->');
    let src, data;
    try { src = fs.readFileSync(pos[1] === '-' ? 0 : pos[1], 'utf8'); }
    catch (e) { throw fail('not-found', pos[1] === '-' ? '標準輸入讀不到東西。' : `讀不到檔案 ${pos[1]}。`); }
    try { data = JSON.parse(src); } catch (e) { throw fail('invalid', '檔案不是 JSON，讀不懂。'); }
    out(await A.recordsAdd(openSession(), { records: data && !Array.isArray(data) ? data.records : data, dryRun: flags['dry-run'] === true }));
    return;
  }
  if (pos[0] === 'add') {
    if (!pos[1]) throw fail('usage', '請寫是哪一份課表：home-gym logs add <我的課表 id 或名稱> --date 日期');
    out(await A.logAdd(openSession(), { plan: { ref: pos[1] }, dates: flags.date, room: flags.room, to: flags.to }, CLI));
    return;
  }
  const opts = { who: flags.who, since: flags.since, until: flags.until, days: flags.days, all: flags.all };
  if (flags.text) text((await A.logsText(openSession(), opts, CLI)).text); else out(await A.logs(openSession(), opts, CLI));
}
async function cmdActivities(pos, flags) {
  const sub = pos[0];
  if (sub === 'check' || sub === 'add') {
    if (!pos[1]) throw fail('usage', `請寫活動資料的檔案（或 - 從標準輸入讀）：home-gym activities ${sub} <檔案 或 ->`);
    let src;
    try { src = fs.readFileSync(pos[1] === '-' ? 0 : pos[1], 'utf8'); }
    catch (e) { throw fail('not-found', pos[1] === '-' ? '標準輸入讀不到東西。' : `讀不到檔案 ${pos[1]}。`); }
    const res = await A.activityAdd(openSession(), { activities: A.activitiesFromTextOrFail(src), dryRun: sub === 'check' || flags['dry-run'] === true }, CLI);
    if (sub === 'add' && flags['dry-run'] === true) text(dryRunText(res)); else out(res);
    return;
  }
  if (sub === 'remove') { out(await A.activityRemove(openSession(), { id: pos[1] }, CLI)); return; }
  if (sub === 'garmin-last') { out(await A.garminLast(openSession())); return; }
  if (sub != null) throw fail('usage', 'activities 後面可以接 check、add、remove 或 garmin-last；不接就是看紀錄。用 home-gym help activities 看用法。');
  const opts = { who: flags.who, since: flags.since, until: flags.until, days: flags.days, all: flags.all, type: flags.type, laps: flags.laps === true };
  if (flags.text) text((await A.activitiesText(openSession(), opts, CLI)).text); else out(await A.activities(openSession(), opts, CLI));
}
/** activities add --dry-run：只印「會寫多少」 */
function dryRunText(r) {
  if (LANG !== 'zh') return dryRunTextT(trDeep(r, LANG));
  const L = [`試算，沒有存：活動新增 ${r.added} 筆、更新 ${r.updated} 筆、不變 ${r.unchanged} 筆`];
  if (r.sets) {
    const s = r.sets;
    L.push(`帶著每一組資料的重訓 ${s.activities} 筆 → 訓練紀錄會寫 ${r.logs.written} 筆、不變 ${r.logs.unchanged} 筆`);
    L.push(`  ${s.items} 個動作（認得的 ${s.named} 個、未辨識的 ${s.unnamed} 段）；在做的 ${s.sets} 組（數到下數 ${s.reps}、計時 ${s.timed}、有重量 ${s.weighted}、未辨識 ${s.unknownSets}），休息 ${s.rest} 段`);
    L.push(`  動作庫：新建 ${r.exercises.created.length} 個${r.exercises.created.length ? '（' + r.exercises.created.map(e => e.name).join('、') + '）' : ''}；對到已有的 ${r.exercises.matched.length} 個${r.exercises.matched.length ? '（' + r.exercises.matched.map(m => m.name).join('、') + '）' : ''}`);
  }
  for (const w of r.warnings || []) L.push('提醒：' + w);
  return L.join('\n');
}
function dryRunTextT(r) {
  const en = LANG === 'en', sep = en ? ', ' : '、';
  const L = [en ? `Trial run, nothing saved: activities ${r.added} new, ${r.updated} updated, ${r.unchanged} unchanged` : `試算のみで、保存していません：活動 新規 ${r.added} 件、更新 ${r.updated} 件、変更なし ${r.unchanged} 件`];
  if (r.sets) {
    const s = r.sets, cr = r.exercises.created, mt = r.exercises.matched;
    L.push(en ? `Strength activities with per-set data: ${s.activities} → workout records: ${r.logs.written} written, ${r.logs.unchanged} unchanged` : `セットごとのデータがある筋力トレーニング ${s.activities} 件 → トレーニングの記録 書き込み ${r.logs.written} 件、変更なし ${r.logs.unchanged} 件`);
    L.push(en ? `  ${s.items} exercises (${s.named} recognised, ${s.unnamed} unrecognised runs); ${s.sets} working sets (${s.reps} counted, ${s.timed} timed, ${s.weighted} with weight, ${s.unknownSets} unrecognised), ${s.rest} rests`
      : `  種目 ${s.items} 個（認識 ${s.named} 個、未認識 ${s.unnamed} 区間）；運動中のセット ${s.sets}（回数 ${s.reps}、時間 ${s.timed}、重さあり ${s.weighted}、未認識 ${s.unknownSets}）、休憩 ${s.rest} 区間`);
    L.push(en ? `  Exercise library: ${cr.length} new${cr.length ? ' (' + cr.map(e => e.name).join(sep) + ')' : ''}; ${mt.length} matched${mt.length ? ' (' + mt.map(m => m.name).join(sep) + ')' : ''}`
      : `  種目ライブラリ：新規 ${cr.length} 個${cr.length ? '（' + cr.map(e => e.name).join(sep) + '）' : ''}；既存と照合 ${mt.length} 個${mt.length ? '（' + mt.map(m => m.name).join(sep) + '）' : ''}`);
  }
  for (const w of r.warnings || []) L.push((en ? 'Note: ' : '注意：') + w);
  return L.join('\n');
}
async function cmdBests(flags) {
  const res = await A.bests(openSession(), { who: flags.who, type: flags.type }, CLI);
  if (flags.text) text(bestsText(res)); else out(res);
}
async function cmdInsights(flags) {
  const res = await A.insights(openSession(), { who: flags.who, weeks: flags.weeks }, CLI);
  if (flags.text) text((res.who.me ? '' : `（${res.who.name}）\n`) + insightsText(res)); else out(res);
}
/** 閾值配速：4:21 或秒數 */
const paceArg = v => { const m = String(v).match(/^(\d{1,2}):([0-5]\d)$/); return m ? Number(m[1]) * 60 + Number(m[2]) : v; };
async function cmdProfile(pos, flags) {
  if (pos[0] === 'set') {
    const map = { 'hr-max': 'hrMax', 'hr-rest': 'hrRest', lt1: 'lt1Hr', lthr: 'lthr', 'ref-hr': 'refHr', 'threshold-pace': 'thresholdPaceSecPerKm' }, fields = {};
    for (const [f, k] of Object.entries(map)) if (flags[f] != null) fields[k] = flags[f] === 'clear' ? null : f === 'threshold-pace' ? paceArg(flags[f]) : flags[f];
    out(await A.athleteSet(openSession(), fields, CLI));
    return;
  }
  if (pos[0] != null) throw fail('usage', 'profile 後面可以接 set；不接就是看。用 home-gym help profile 看用法。');
  out(await A.athlete(openSession(), { who: flags.who }));
}
async function cmdSummary(flags) {
  const res = await A.summary(openSession(), { who: flags.who, weeks: flags.weeks }, CLI);
  if (flags.text) text(summaryText(res, res.who.me ? '' : res.who.name) + (res.activities && res.activities.count ? '\n\n' + activitySummaryText(res.activities) : '')); else out(res);
}
async function cmdDay(flags) {
  if (flags.date.length > 1) throw fail('usage', 'day 一次看一天：--date 只能有一個。');
  out(await A.day(openSession(), { date: flags.date[0], who: flags.who }, CLI));
}
async function cmdPrompt(flags) {
  text((await A.guide(openSession(), { who: flags.who, days: flags.days }, CLI)).text);
}

/* ---------- 主程式 ---------- */
/** --lang 先看（後面的錯誤訊息就用那個語言）；寫錯的話用環境變數的語言說 */
function langArg(argv) {
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i], v = a === '--lang' ? argv[i + 1] : a.startsWith('--lang=') ? a.slice(7) : undefined;
    if (v === undefined) continue;
    const l = pickLang(v);
    if (!LANGS_OK.includes(l) || !/^(zh|en|ja)([-_].*)?$/i.test(String(v))) throw fail('usage', `--lang 要是 zh、en 或 ja（收到的是 ${v}）。`);
    LANG = l;
  }
}
const LANGS_OK = ['zh', 'en', 'ja'];
async function main(argv) {
  langArg(argv);
  const { pos, flags } = parseArgs(argv);
  const cmd = pos.shift();
  if (!cmd || cmd === 'help' || flags.help) {
    const topic = cmd === 'help' ? pos[0] : cmd;
    const H = HELP_T[LANG] || { main: HELP, cmd: HELP_CMD };
    text(topic && H.cmd[topic] ? H.cmd[topic] : H.main);
    return;
  }
  switch (cmd) {
    case 'login': return cmdLogin(flags);
    case 'logout': text(tr(clearAuth() ? '已登出：這台電腦上的登入資料刪掉了。\n給這台電腦的通行碼還留在帳號裡；要讓它失效，到 HomeGym家裡健身 網頁的「設定」把它撤銷。' : '本來就沒有登入。', LANG)); return;
    case 'whoami': { const a = readAuth(); if (!a) throw notSignedIn(); out({ signedIn: true, name: a.name || '', email: a.email || '', uid: a.uid }); return; }
    case 'people': return cmdPeople(flags);
    case 'exercises': return cmdExercises(pos, flags);
    case 'plans': return cmdPlans(pos, flags);
    case 'logs': return cmdLogs(pos, flags);
    case 'summary': return cmdSummary(flags);
    case 'day': return cmdDay(flags);
    case 'activities': return cmdActivities(pos, flags);
    case 'bests': return cmdBests(flags);
    case 'insights': return cmdInsights(flags);
    case 'profile': return cmdProfile(pos, flags);
    case 'prompt': return cmdPrompt(flags);
    default: throw fail('usage', `沒有「${cmd}」這個指令。用 home-gym --help 看有哪些指令。`);
  }
}
main(process.argv.slice(2)).then(() => { process.exitCode = process.exitCode || 0; }, e => {
  const known = e && typeof e.code === 'string' && !/^ERR_|^E[A-Z]+$/.test(e.code);
  process.stderr.write(JSON.stringify({ error: tr(known ? e.message : `程式出錯了：${e && e.message || e}`, LANG), ...(e && e.code ? { code: e.code } : {}), ...(e && e.details ? { details: trDeep(e.details, LANG) } : {}) }) + '\n');
  process.exitCode = 1;
});

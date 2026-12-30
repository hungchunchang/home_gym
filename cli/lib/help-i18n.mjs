// home-gym --help 的英文、日文（D23）。中文原文在 cli/home-gym.mjs 的 HELP、HELP_CMD；改了那邊，這裡要跟著改（指令和選項的名字不翻）。
// 例子裡的名字、課表名稱照各語言的習慣寫；選項的意思、預設值、限制要跟中文一樣。

const EN = `HomeGym command-line tool (home-gym)

Usage: home-gym <command> [options]

Sign in
  login [--site address] [--no-open]   sign in with a browser (open the page and allow it); --no-open only prints the address
  logout                               sign out (deletes the sign-in saved on this computer)
  whoami                               who is signed in

Read (JSON by default; add --text for readable text)
  people                            my family, my classrooms, and the people I can see
  exercises [--who person] [--text] the exercise library (with each exercise's other names)
  plans list [--who person]         the list of plans
  plans show <id or name> [--who person] [--v1] [--text]   one plan; --v1 prints it in a form that can be imported again (workout-plan/v1)
  logs [--who person] [--since date] [--until date] [--days N] [--all] [--text]   workout records (the last 30 days unless a range is given)
  summary [--who person] [--weeks N] [--text]    the last few weeks (4 by default): which days had exercise, how much of each exercise
  day [--date date] [--who person]  one day (today if not given): the session scheduled, what was done, the notes written
  activities [--who person] [--since date] [--until date] [--days N] [--all] [--type kind] [--text]
                                    records of activities outside the plans (running, cycling, swimming, rowing, walking…) (the last 30 days unless a range is given)
  bests [--who person] [--type kind] [--text]   personal bests: the longest, the longest-lasting and the fastest of each kind of activity, and the best set of each exercise
  insights [--who person] [--weeks N] [--text]  how training is going: load on two axes, intensity mix, acute:chronic ratio, aerobic efficiency, VDOT ladder, effects between sports
  profile [--who person]            the personal figures the analysis uses (max heart rate, threshold heart rate…): the saved ones and the ones actually used (estimated when not set)
  prompt [--who person] [--days 14] what is needed to design a plan: the plan format, the exercise library, recent records (plain text, for an AI)

Write
  plans check <file or ->           check that a plan (workout-plan/v1 JSON) is written correctly; nothing is saved
  plans add <file or -> [--date date[=session] ...] [--done date[=session] ...]
                                    add the plan to my account (a plan with the same title and week is replaced); --date also puts it on that day;
                                    --done records that it was already done that day
  plans assign <file or - or the id of my plan> --room classroom --to name[,name…|all] [--date date[=session] ...]
                                    as a coach, assign the plan to students in a classroom (they get it the next time they open the page; family members cannot assign)
  logs add <id or name of my plan> --date date[=session] ...
                                    record that this plan was already done on those days (as finished workouts with the sets in the plan)
  logs import <file or -> [--dry-run]
                                    save past workouts straight into the records, without adding a plan; at most 60 workouts at once
  logs note [--date date] [--note text] [--item exercise=text ...] [--replace]
                                    write notes on the workout finished that day (today if not given); --item is a note on one exercise
  exercises alias <exercise id or name> [--add name ...] [--remove name ...] [--same-as exercise | --not-same]
                                    record other names of an exercise (a back squat is also a squat); --same-as says it is the same as another exercise in the library
  exercises demo <exercise id or name> <YouTube address> [--from time] [--to time]   (or --clear)
                                    the exercise's demo video: a YouTube video, optionally only a part of it
  profile set [--hr-max N] [--hr-rest N] [--lt1 N] [--lthr N] [--ref-hr N] [--threshold-pace 4:21]
                                    set my own personal figures (clear removes one)
  activities check <file or ->      check that activity data (Garmin activities, or activity/v1 JSON) is written correctly; nothing is saved
  activities add <file or -> [--dry-run]
                                    record activities outside the plans in my account (uploading the same one again replaces it rather than adding a second);
                                    Garmin strength activities that carry each set (exerciseSets) are also recorded as a workout
  activities remove <id>            delete one of my activity records

Notes
  --who person    a name, email or uid; leave it out, or write me, for yourself. Only family members and people your classrooms let you see
  date            YYYY-MM-DD
  - (a hyphen)    read the plan from standard input
  --lang zh|en|ja the language of the messages (otherwise taken from LC_ALL or LANG: Chinese and Japanese as set, anything else English)
  home-gym help <command>  the help and examples for that command

Examples
  home-gym login
  home-gym summary --who Mum --weeks 4 --text
  home-gym prompt --who Mum > guide.txt
  home-gym plans check next-week.json
  home-gym plans add next-week.json --date 2026-12-12=1 --date 2026-12-16=2
  home-gym plans add last-week.json --done 2026-12-02=1 --done 2026-12-05=2
  home-gym plans assign next-week.json --room "Saturday class" --to Mum,Dad --date 2026-12-12
  python3 my_garmin_activities.py | home-gym activities add -
`;

const EN_CMD = {
  login: `home-gym login [--site address] [--no-open]

Sign in with a browser. The command prints an address and opens it for you; sign in on the page (with a Google account) and allow the request, and this computer is signed in.
Allowing gives this computer a token of its own, kept in ~/.config/home-gym/auth.json (only you can read it). It gives up after 5 minutes without an answer.

  --site address   the address of the HomeGym website. Otherwise the environment variable HOME_GYM_SITE, or else the address used last time
  --no-open        do not open a browser, only print the address (copy it into a browser on the same computer)
`,
  logout: `home-gym logout\n\nSign out: deletes the sign-in saved on this computer.\nThe token given to this computer stays in the account; to make it stop working, revoke it under Settings on the HomeGym website.\n`,
  whoami: `home-gym whoami\n\nPrints who is signed in: { "signedIn": true, "name", "email", "uid" }. Exits with code 1 when nobody is signed in.\n`,
  people: `home-gym people [--text]

My family, my classrooms and the people I can see.
  rooms          each classroom: its name, whether I am the coach or a student, whether students can see each other, who is in it
  invites        classrooms that invited me and that I have not joined yet (join them on the web page)
  family         my family members (we see each other's progress)
  familyInvites  invitations to be family that I have not accepted yet (accept them on the web page)
  people         the people I can see (me first): name, email, whether family, days with exercise this week, the last day of exercise
`,
  exercises: `home-gym exercises [--who person] [--text]
home-gym exercises alias <exercise id or name> [--add name ...] [--remove name ...] [--same-as exercise | --not-same]
home-gym exercises demo <exercise id or name> <YouTube address> [--from time] [--to time]
home-gym exercises demo <exercise id or name> --clear

The exercise library: each exercise's id, name, body parts, equipment, how it is done, cues.
  aliases  other names of this exercise
  same     exercises the person said are the same as it (those are not listed separately)

Exercises in a plan are matched by name: when the name (or another name) is the same as one in the library, it is the same exercise and no duplicate is made.
Names are compared ignoring full-width and half-width forms, case, spaces and punctuation.

alias   record other names of an exercise, or that it is the same as another one. Only that entry of the library changes; plans and records are left alone, and it can be undone at any time.
        --add name             one more name (several --add are fine); plans and notes that use it then match this exercise
        --remove name          remove one of the other names
        --same-as exercise     it is the same as another exercise in the library (give that exercise's id or name):
                               records, summaries and personal bests then count the two together, and the library lists only that one
        --not-same             undo --same-as, so each counts on its own again
        Whether the bodyweight and the barbell version count as one is up to you: counted together, their personal bests are compared together

demo    the exercise's demo video: a YouTube video (youtube.com/watch?v=…, youtu.be/… or /shorts/…), played by the demo button in training and records on the web page; it loads only when play is pressed.
        --from time --to time  play only this part, over and over (seconds, or a time such as 1:30; t= in the address also sets the start)
        --clear                remove the demo video

Examples
  home-gym exercises alias Squat --add "Back squat" --add "back squat"
  home-gym exercises alias barbell-squat --same-as Squat
  home-gym exercises alias barbell-squat --not-same
  home-gym exercises demo "Chair sit-to-stand" https://youtu.be/<video id> --from 0:12 --to 0:47
`,
  plans: `home-gym plans list [--who person]
home-gym plans show <id or name> [--who person] [--v1] [--text]
home-gym plans check <file or ->
home-gym plans add <file or -> [--date date[=session] ...] [--done date[=session] ...]
home-gym plans assign <file or - or the id of my plan> --room classroom --to name[,name…|all] [--date date[=session] ...]

list    the list of plans (newest first): how many sessions and exercises, the days they are scheduled on, the days they were done
show    one plan. --v1 prints it as workout-plan/v1 (change it and put it back with add or assign)
check   check that the plan JSON is written correctly (see home-gym prompt for the format); nothing is saved. Every mistake is listed, with exit code 1
add     add it to my account. New exercises in the plan are added to the library; a plan with the same title and week replaces the earlier one.
        Exercises are matched by name: when the name (or another name recorded with home-gym exercises alias) is the same as one in the library, that exercise is used and no duplicate is made;
        exerciseId in items can also be the exercise's name. Matched ones are listed in matched, new ones in created,
        and ones that may be the same as an existing exercise (such as back squat and squat) in similar: if they are, record it with exercises alias
        --date 2026-12-12      put the plan on that day (when the plan has one session, or the weekday matches a session's day)
        --date 2026-12-12=2    put session 2 on that day; several --date are fine
        Past days, and days with a finished workout, are skipped and listed in skipped
        --done 2026-12-02=1    session 1 was already done that day: record it as a finished workout with the sets in the plan (written like --date; several are fine)
        Recorded days are listed in recorded; days still to come, and days that already have that session, are skipped and listed in skippedDone
assign  (coaches only) assign it to students who joined your classroom; family members cannot assign plans. They get it the next time they open the page, marked as assigned by you.
        --room the classroom's name or id (one you coach); --to students' names (separated by commas), or all (the whole class)
        --date works as above: it also puts the plan on that day for the students

Examples
  home-gym plans show "This week" --v1 > this-week.json
  cat next-week.json | home-gym plans add - --date 2026-12-12
  home-gym plans assign next-week.json --room "Saturday class" --to all --date 2026-12-12=1
  home-gym plans add last-week.json --done 2026-12-02
`,
  logs: `home-gym logs [--who person] [--since date] [--until date] [--days N] [--all] [--text]
home-gym logs add <id or name of my plan> --date date[=session] ...
home-gym logs import <file or -> [--dry-run]
home-gym logs note [--date date] [--note text] [--item exercise=text ...] [--replace] [--log which]

Workout records, oldest first. Each has the date, the plan and session, what was planned and what was actually done in each set of each exercise, and the notes.
  No range given: the last 30 days. --days N: the last N days; --since / --until: a range of dates; --all: everything
  --text: print as text (one line per exercise), for a person or an AI to read

add     record workouts done earlier but not recorded on the web page at the time, as finished workouts with the sets in the plan (they can be changed later under Records on the web page).
        --date 2026-12-02      done that day (when the plan has one session, or the weekday matches a session's day)
        --date 2026-12-02=2    session 2 was done that day; several --date are fine
        Days still to come, and days that already have that session, are skipped and listed in skipped
        --room classroom --to name[,name…|all]  a coach records them for students in the classroom (from my plan, straight into their records; not for family)
        When the plan is not in the account yet, use plans add <file> --done date to add the plan and record it at once

import  save past workouts (a notebook, a spreadsheet, another app) straight into the records, without adding a plan. The file is JSON, at most 60 workouts at once:
        [{ "date": "2026-11-03", "title": "Lower body", "items": [{ "exercise": "Squat", "sets": [{ "reps": 10, "weightKg": 40, "count": 2 }, { "reps": 6, "weightKg": 50 }] }] }]
        Each set has reps or durationSec (seconds); count is how many sets in a row were the same; title and note may be left out
        A workout already recorded that day with the same sets is skipped and listed in skipped; --dry-run only checks and saves nothing

note    write notes on one of your own finished workouts (how it went, what hurt, what to change next time). They can be changed later under Records on the web page.
        --date 2026-12-09      the day of the workout; today if not given
        --note text            a note on the whole workout
        --item exercise=text   a note on one exercise (its id or name); several --item are fine
        --replace              replace the existing notes; without it the new text is added after them
        --log which            when that day has several records, the record's id or the session's title; otherwise the last one done
        A day without a finished workout cannot take notes: record it first with logs add

Examples
  home-gym logs --who Mum --days 14 --text
  home-gym logs add "This week" --date 2026-12-02=1 --date 2026-12-05=2
  home-gym logs note --note "Felt good today; knees a bit tight on the last set of squats" --item "Chair sit-to-stand=No extra weight next time"
`,
  insights: `home-gym insights [--who person] [--weeks N] [--text]

How training is going, worked out from the activities and workout records already kept (the last N weeks, 12 by default):
  Each week: count, time, distance and load of each kind of activity; load on two axes (whole-body: the device's training load,
        or TRIMP from heart rate when there is none; impact: 1 per km of running, 0.5 hiking, 0.3 walking, plus 1 per 100 m of descent);
        intensity mix (time easy / moderate / hard); lower-body strength sets
  Acute:chronic ratio: for each axis, the last 7 days over the weekly average of the last 28; above 1.3 or 1.5, or below 0.8, is flagged
  Aerobic efficiency: road runs turned into the pace at a reference heart rate, also heat-adjusted when the weather is known;
        weekly median, noise, and the last 4 weeks against the 4 before
  VDOT ladder: the best all-out effort of the last half year over 5 km, 10 km, half and full marathon (named like a race, or average heart rate near the threshold)
  Effects between sports: how running efficiency differs after riding, a hike with descent, lower-body strength, a hard run or a long run in the previous 48 hours (exploratory)
  Tanda: weekly distance and average pace of the last 8 weeks, and the marathon pace it predicts
Activities with laps, weather and hrSource give better results; set the personal figures with home-gym profile set.
  --text: print as text

Examples
  home-gym insights --text
  home-gym insights --weeks 26
  home-gym insights --who Mum --text
`,
  profile: `home-gym profile [--who person]
home-gym profile set [--hr-max N] [--hr-rest N] [--lt1 N] [--lthr N] [--ref-hr N] [--threshold-pace min:sec]

The personal figures the analysis (home-gym insights) uses. Without set it shows them: saved is what the account keeps, used is what the analysis actually uses (figures not set are estimated from the records; estimated lists which).
set changes only the figures given; clear removes one.
  --hr-max   maximum heart rate (when not set: the highest heart rate of the last year's activities)
  --hr-rest  resting heart rate (when not set: 60)
  --lt1      LT1 (aerobic threshold) heart rate: below it counts as easy (when not set: 0.78 × maximum)
  --lthr     threshold heart rate (LT2): above it counts as hard (when not set: 0.89 × maximum)
  --ref-hr   reference heart rate for aerobic efficiency (when not set: 140)
  --threshold-pace  threshold pace, for example 4:21

Examples
  home-gym profile
  home-gym profile set --hr-max 194 --lthr 173 --lt1 150 --hr-rest 50
  home-gym profile set --ref-hr clear
`,
  bests: `home-gym bests [--who person] [--type kind] [--text]

Personal bests (PR/PB), worked out from the records already kept; each row says which day and which record.
  Other activities (by kind): the longest distance and the longest time; running also has the fastest 5 km, 10 km, half marathon and marathon;
        cycling has the highest speed (rides of at least 5 km) and the most ascent; hiking has the most ascent;
        swimming has the fastest pace per 100 m (at least 200 m); rowing has the fastest pace per 500 m (at least 500 m); strength, cardio, yoga and other have only the longest time
  Exercises: the best single set of each exercise. With a weight the heaviest (at the same weight, more repetitions), without one the most repetitions in a set, timed ones the longest hold in seconds;
        only finished workouts count, skipped exercises do not, records added later do
  Activities keep only a summary of each one, without splits, so "fastest 5 km" is an estimate: among the ones between 5 and 5.4 km (1 to 1.08 times the goal),
        the fastest average pace, converted to exactly 5 km; without such an activity there is no such row
  On a tie, the earlier one is the best
  --type kind: only one kind (running, cycling, swimming, rowing, walking, hiking…); strength means the exercises' bests
  --text: print as text (one section per kind, one line per row: name, figure, day)

Examples
  home-gym bests --text
  home-gym bests --type running
  home-gym bests --who Mum --type strength --text
`,
  activities: `home-gym activities [--who person] [--since date] [--until date] [--days N] [--all] [--type kind] [--laps] [--text]
home-gym activities check <file or ->
home-gym activities add <file or -> [--dry-run]
home-gym activities remove <id>
home-gym activities garmin-last

Records of activities outside the plans (running, cycling, swimming, rowing, walking, hiking…), oldest first. Each is a summary of one activity: date, kind, how long, how far, heart rate…; no routes are kept.
  No range given: the last 30 days. --days N: the last N days; --since / --until: a range of dates; --all: everything
  --type kind: only one kind (running, cycling, swimming, rowing, walking, hiking, strength, cardio, yoga, other)
  --laps: include each activity's laps (without it, only how many: lapCount)
  --text: print as text (one line each: date, kind, name, how long, how far, pace or speed, average heart rate)

add     record activities in my account. The file is JSON: one activity, an array, or { "activities": [...] }; - reads standard input. Three forms are accepted, even mixed:
        1. Garmin Connect activities as they are (each item of the activity list, or the details of one activity): activityId, activityName, startTimeLocal, activityType.typeKey, distance, duration, averageHR…
        2. Rows with underscores: activity_id, date, start_local, type, name, distance_m, duration_s, avg_hr… (as kept in your own database after downloading from Garmin)
        3. Written by hand (activity/v1): type and durationSec (seconds) are required; date defaults to today; anything else as known, for example
           { "type": "running", "date": "2026-12-06", "durationSec": 1800, "distanceM": 5000, "avgHr": 142, "note": "Riverside jog" }
        Each kind of activity takes different figures (swimming has pool length and lengths, cycling has power…); figures that do not belong to that kind are not kept and are listed in warnings.
        Uploading the same one again (the same Garmin activity; or the same day, kind, duration and distance) replaces it rather than adding a second, so whole batches can be uploaded again.
        If any one is wrong, nothing is saved and what to fix is listed. Days still to come are not accepted.
        Garmin strength activities can carry exerciseSets (Garmin Connect's data for each set): the sets are also recorded as a workout (one without a plan);
        runs of the same exercise count as one exercise, weights are converted to kilograms; exercises the watch did not recognise are called 未辨識的動作 1, 2… and can be renamed on the web page.
        Exercises not in the library are created. Uploading again also replaces; exercise names and notes changed on the web page are kept.
        --dry-run: check and work everything out as usual, but only print what would be written (activities, workout records, exercises, sets, new exercises); nothing is saved
check   check like add, without saving (prints the full result)
remove  delete one of my activity records (see the ids with home-gym activities)
garmin-last  how far the per-set data of Garmin strength activities has been imported: lastId is the newest Garmin activity id imported (including ones deleted since),
        deleted are the Garmin activity ids deleted. garmin_sets.py uses it to fetch only newer activities and not bring deleted ones back

Examples
  home-gym activities --days 14 --text
  home-gym activities --who Mum --type walking --all
  python3 my_garmin_activities.py | home-gym activities add -
  python3 garmin_sets.py > strength.json && home-gym activities add strength.json --dry-run          # new strength workouts since the last import
  python3 garmin_sets.py --days 60 > strength.json && home-gym activities add strength.json      # fetch all of the last 60 days again (deleted ones come back too)
  home-gym activities check this-month.json
  home-gym activities remove garmin-12345678901
`,
  summary: `home-gym summary [--who person] [--weeks N] [--text]

A summary of the last N weeks (4 by default): which days of each week had exercise; for each exercise how often it was done, the last day, and what was planned and done that time.
`,
  prompt: `home-gym prompt [--who person] [--days 14]

Prints what is needed to design a plan (plain text): the plan JSON format (workout-plan/v1), the exercises already in that person's library (please keep their ids),
and the workout records of the last N days (14 by default); when other names are recorded, which names mean the same exercise is listed at the end.
Give it to an AI, ask it for a plan in that format, then use plans check / add / assign.
`,
};

const JA = `HomeGym おうちで運動 コマンドラインツール（home-gym）

使い方：home-gym <コマンド> [オプション]

ログイン
  login [--site アドレス] [--no-open]   ブラウザでログインします（ページを開いて許可します）。--no-open はアドレスを表示するだけで、自動では開きません
  logout                               ログアウトします（このパソコンに保存したログイン情報を削除します）
  whoami                               今ログインしているのは誰か

読む（既定は JSON。--text を付けると読みやすい文章になります）
  people                            家族、教室、そして見られる人
  exercises [--who 人] [--text]     種目ライブラリ（各種目の別名も表示します）
  plans list [--who 人]             メニューの一覧
  plans show <ID か名前> [--who 人] [--v1] [--text]   1つのメニューの内容。--v1 はもう一度取り込める形（workout-plan/v1）で表示します
  logs [--who 人] [--since 日付] [--until 日付] [--days N] [--all] [--text]   トレーニングの記録（範囲を指定しなければ直近30日）
  summary [--who 人] [--weeks N] [--text]    最近の数週間（既定は4週間）：毎週どの日に運動したか、各種目をどれだけ行ったか
  day [--date 日付] [--who 人]      ある1日（指定しなければ今日）：予定した回、行ったこと、書いたメモ
  activities [--who 人] [--since 日付] [--until 日付] [--days N] [--all] [--type 種類] [--text]
                                    メニュー以外の運動（ランニング、サイクリング、水泳、ローイング、ウォーキング…）の記録（範囲を指定しなければ直近30日）
  bests [--who 人] [--type 種類] [--text]   自己ベスト：運動の種類ごとの最長距離、最長時間、最速の記録と、各種目のいちばん良い1セット
  insights [--who 人] [--weeks N] [--text]  トレーニングの成果：2つの軸の負荷、強度の配分、急性:慢性負荷比、有酸素効率、VDOT の階段、運動どうしの影響
  profile [--who 人]                分析に使う個人の数値（最大心拍数、閾値心拍数…）：保存されている値と実際に使う値（未設定は推定）
  prompt [--who 人] [--days 14]     メニュー作りに使う説明：メニューの形式、種目ライブラリ、最近の記録（AI に渡すための文章）

書く
  plans check <ファイル または ->       メニュー（workout-plan/v1 の JSON）が正しく書けているか確認します。保存はしません
  plans add <ファイル または -> [--date 日付[=何回目] ...] [--done 日付[=何回目] ...]
                                    メニューを自分のアカウントに追加します（同じ名前で同じ週のものは置き換えます）。--date はその日に予定も入れます。
                                    --done はその日にもう行ったことを、終えたトレーニングとして記録します
  plans assign <ファイル または - または 自分のメニューの ID> --room 教室 --to 名前[,名前…|all] [--date 日付[=何回目] ...]
                                    コーチがメニューを教室の生徒に割り当てます（相手が次にページを開いたときに届きます。家族は割り当てられません）
  logs add <自分のメニューの ID か名前> --date 日付[=何回目] ...
                                    このメニューをその日にもう行ったことを記録します（メニューのセット数で、終えたトレーニングとして記録）
  logs import <ファイル または -> [--dry-run]
                                    以前のトレーニングを、メニューを増やさずに記録として保存します。一度に 60 回分まで
  logs note [--date 日付] [--note 文章] [--item 種目=文章 ...] [--replace]
                                    その日（指定しなければ今日）に終えたトレーニングにメモを書きます。--item は種目ごとのメモです
  exercises alias <種目の ID か名前> [--add 名前 ...] [--remove 名前 ...] [--same-as 種目 | --not-same]
                                    種目の別名を記録します（バックスクワットはスクワットとも呼ぶ）。--same-as はライブラリの別の種目と同じものだと記録します
  exercises demo <種目の ID か名前> <YouTube のアドレス> [--from 時間] [--to 時間]   （または --clear）
                                    種目のお手本動画：YouTube の動画1本。その一部だけを再生することもできます
  profile set [--hr-max N] [--hr-rest N] [--lt1 N] [--lthr N] [--ref-hr N] [--threshold-pace 4:21]
                                    自分の個人の数値を設定します（clear でその項目を消します）
  activities check <ファイル または ->  活動のデータ（Garmin の活動、または activity/v1 の JSON）が正しく書けているか確認します。保存はしません
  activities add <ファイル または -> [--dry-run]
                                    メニュー以外の運動を自分のアカウントに記録します（同じものをもう一度アップロードすると置き換わり、2件にはなりません）。
                                    Garmin の筋力トレーニングにセットごとのデータ（exerciseSets）があれば、トレーニングの記録としても記録します
  activities remove <id>            自分の活動の記録を1件削除します

補足
  --who 人        名前、メールアドレス、uid。書かないか me と書けば自分です。見られるのは家族と、教室で見られる人だけです
  日付            YYYY-MM-DD
  - （ハイフン1つ） メニューを標準入力から読みます
  --lang zh|en|ja メッセージの言語（書かなければ LC_ALL か LANG を見ます：中国語と日本語はそのまま、それ以外は英語）
  home-gym help <コマンド>  そのコマンドの説明と例

例
  home-gym login
  home-gym summary --who 母 --weeks 4 --text
  home-gym prompt --who 母 > 説明.txt
  home-gym plans check 来週のメニュー.json
  home-gym plans add 来週のメニュー.json --date 2026-12-12=1 --date 2026-12-16=2
  home-gym plans add 先週行った分.json --done 2026-12-02=1 --done 2026-12-05=2
  home-gym plans assign 来週のメニュー.json --room 土曜クラス --to 母,父 --date 2026-12-12
  python3 my_garmin_activities.py | home-gym activities add -
`;

const JA_CMD = {
  login: `home-gym login [--site アドレス] [--no-open]

ブラウザでログインします。コマンドがアドレスを表示して開きます。ページで（Google アカウントで）ログインして許可すると、このパソコンのログインが完了します。
許可すると、このパソコン専用のトークンが渡され、~/.config/home-gym/auth.json に保存されます（読めるのはご本人だけです）。5分間許可がなければ終了します。

  --site アドレス   HomeGym おうちで運動 のアドレス。書かなければ環境変数 HOME_GYM_SITE、それもなければ前回ログインしたアドレスを使います
  --no-open         ブラウザを自動で開かず、アドレスだけを表示します（同じパソコンのブラウザにコピーして開いてください）
`,
  logout: `home-gym logout\n\nログアウト：このパソコンに保存したログイン情報を削除します。\nこのパソコンに渡したトークンはアカウントに残っています。無効にするには、HomeGym おうちで運動 のウェブサイトの設定で取り消してください。\n`,
  whoami: `home-gym whoami\n\n今ログインしている人を表示します：{ "signedIn": true, "name", "email", "uid" }。ログインしていなければ終了コードは 1 です。\n`,
  people: `home-gym people [--text]

家族、教室、そして見られる人。
  rooms          各教室：名前、自分がコーチか生徒か、生徒どうしで見られるか、誰がいるか
  invites        招待されていて、まだ参加していない教室（ウェブページで参加します）
  family         家族（お互いの進み具合を見られます）
  familyInvites  家族への招待で、まだ受け入れていないもの（ウェブページで受け入れます）
  people         見られる人（自分が最初）：名前、メールアドレス、家族かどうか、今週運動した日数、最後に運動した日
`,
  exercises: `home-gym exercises [--who 人] [--text]
home-gym exercises alias <種目の ID か名前> [--add 名前 ...] [--remove 名前 ...] [--same-as 種目 | --not-same]
home-gym exercises demo <種目の ID か名前> <YouTube のアドレス> [--from 時間] [--to 時間]
home-gym exercises demo <種目の ID か名前> --clear

種目ライブラリ：各種目の ID、名前、鍛える部位、器具、やり方、ポイント。
  aliases  この種目の別名
  same     ご本人が「これと同じ」とした種目（それらは別には表示しません）

メニューの種目は名前で照合します：名前（または別名）がライブラリのものと同じなら同じ種目で、重複は作りません。
名前を比べるときは、全角・半角、大文字・小文字、空白、句読点を区別しません。

alias   種目の別名や、別の種目と同じであることを記録します。変わるのはライブラリのその種目だけで、メニューや記録は変わらず、いつでも元に戻せます。
        --add 名前             別名を1つ追加します（--add はいくつでも書けます）。以後、メニューやメモでこの名前を使うと、この種目になります
        --remove 名前          別名を1つ外します
        --same-as 種目         ライブラリの別の種目と同じものです（その種目の ID か名前を書きます）：
                               以後、記録、まとめ、自己ベストでは2つを合わせて数え、ライブラリにもそちらだけを表示します
        --not-same             --same-as を外し、別々に数えるように戻します
        自重とバーベルのものを同じとして数えるかはご自身で決めてください。合わせて数えると、自己ベストも一緒に比べます

demo    種目のお手本動画：YouTube の動画1本（youtube.com/watch?v=…、youtu.be/…、/shorts/… のアドレス）。ウェブページのトレーニングと記録のお手本で再生し、再生を押したときだけ読み込みます。
        --from 時間 --to 時間  この部分だけをくり返し再生します（秒数か 1:30 のような時間。アドレスの t= も開始位置になります）
        --clear                お手本動画を外します

例
  home-gym exercises alias スクワット --add バックスクワット --add "back squat"
  home-gym exercises alias barbell-squat --same-as スクワット
  home-gym exercises alias barbell-squat --not-same
  home-gym exercises demo 椅子からの立ち座り https://youtu.be/<動画の ID> --from 0:12 --to 0:47
`,
  plans: `home-gym plans list [--who 人]
home-gym plans show <ID か名前> [--who 人] [--v1] [--text]
home-gym plans check <ファイル または ->
home-gym plans add <ファイル または -> [--date 日付[=何回目] ...] [--done 日付[=何回目] ...]
home-gym plans assign <ファイル または - または 自分のメニューの ID> --room 教室 --to 名前[,名前…|all] [--date 日付[=何回目] ...]

list    メニューの一覧（新しい順）：トレーニングの回数、種目の数、予定した日、行った日
show    1つのメニューの内容。--v1 は workout-plan/v1 で表示します（少し変えて add や assign で戻せます）
check   メニューの JSON が正しく書けているか確認します（形式は home-gym prompt を参照）。保存はしません。誤りがあればすべて表示し、終了コードは 1 です
add     自分のアカウントに追加します。メニューの新しい種目はライブラリに追加し、同じ名前で同じ週のメニューは前のものを置き換えます。
        種目は名前で照合します：名前（または home-gym exercises alias で記録した別名）がライブラリのものと同じなら元の種目を使い、重複は作りません。
        items の exerciseId に種目の名前を書くこともできます。照合できたものは matched、新しく作ったものは created、
        既存の種目と同じかもしれないもの（バックスクワットとスクワットなど）は similar に表示します。同じなら exercises alias で記録してください
        --date 2026-12-12      メニューをその日に入れます（メニューのトレーニングが1回だけか、その日の曜日がある回の day と合うとき）
        --date 2026-12-12=2    2回目のトレーニングをその日に入れます。--date はいくつでも書けます
        過ぎた日や、その日のトレーニングをもう終えている日は飛ばし、skipped に表示します
        --done 2026-12-02=1    その日に1回目のトレーニングをもう行いました：メニューのセット数で、終えたトレーニングとして記録します（書き方は --date と同じで、いくつでも書けます）
        記録した日は recorded に、まだ来ていない日や、その日にその回をもう記録している日は飛ばして skippedDone に表示します
assign  （コーチのみ）自分の教室に参加した生徒に割り当てます。家族は割り当てられません。相手が次にページを開いたときに届き、あなたが割り当てたことが表示されます。
        --room 教室の名前か ID（自分がコーチの教室）。--to 生徒の名前（カンマで区切る）か all（クラス全員）
        --date の書き方は上と同じです：生徒の予定にも入れます

例
  home-gym plans show 今週 --v1 > 今週.json
  cat 来週.json | home-gym plans add - --date 2026-12-12
  home-gym plans assign 来週.json --room 土曜クラス --to all --date 2026-12-12=1
  home-gym plans add 先週行った分.json --done 2026-12-02
`,
  logs: `home-gym logs [--who 人] [--since 日付] [--until 日付] [--days N] [--all] [--text]
home-gym logs add <自分のメニューの ID か名前> --date 日付[=何回目] ...
home-gym logs import <ファイル または -> [--dry-run]
home-gym logs note [--date 日付] [--note 文章] [--item 種目=文章 ...] [--replace] [--log どれ]

トレーニングの記録（古い順）。各記録：日付、どのメニューの何回目か、各種目の予定と、実際に行った各セット、メモ。
  範囲を指定しなければ直近30日。--days N：直近 N 日。--since／--until：日付の範囲。--all：すべて
  --text：文章で表示します（1行に1種目）。人や AI がそのまま読めます

add     以前に行ったのに、そのときウェブページで記録しなかったトレーニングを、メニューのセット数で、終えたトレーニングとして記録します（あとでウェブページの記録で変更できます）。
        --date 2026-12-02      その日に行いました（メニューのトレーニングが1回だけか、その日の曜日がある回の day と合うとき）
        --date 2026-12-02=2    その日に行ったのは2回目のトレーニングです。--date はいくつでも書けます
        まだ来ていない日や、その日にその回をもう記録している日は飛ばし、skipped に表示します
        --room クラス --to 名前[,名前…|all]  コーチがクラスの生徒の分を記録します（自分のメニューで、生徒の記録に直接入ります。家族はできません）
        メニューがまだアカウントにない場合は、plans add <ファイル> --done 日付 で、メニューの追加と記録を一度に行えます

import  以前のトレーニング（ノート、Excel、ほかのアプリ）を、メニューを増やさずに記録として保存します。ファイルは JSON で、一度に 60 回分まで：
        [{ "date": "2026-11-03", "title": "下半身", "items": [{ "exercise": "スクワット", "sets": [{ "reps": 10, "weightKg": 40, "count": 2 }, { "reps": 6, "weightKg": 50 }] }] }]
        各セットに reps（回数）か durationSec（秒数）を書きます。count は同じセットが続いた数。title と note は省けます
        その日に同じ記録がすでにあれば飛ばし、skipped に表示します。--dry-run は確認だけで、保存しません

note    自分の終えたトレーニングにメモを書きます（感想、痛いところ、次に変えたいところ）。あとでウェブページの記録で変更できます。
        --date 2026-12-09      どの日のトレーニングか。書かなければ今日です
        --note 文章            トレーニング全体のメモ
        --item 種目=文章       ある種目のメモ（種目は ID か名前）。--item はいくつでも書けます
        --replace              元のメモを置き換えます。付けなければ元のメモのあとに続けます
        --log どれ             その日に記録が複数あるとき、記録の ID かその回の名前。書かなければ最後に行ったものです
        その日に終えた記録がなければ書けません。先に logs add で記録してください

例
  home-gym logs --who 母 --days 14 --text
  home-gym logs add 今週のメニュー --date 2026-12-02=1 --date 2026-12-05=2
  home-gym logs note --note 今日は調子が良かった。スクワットの最後のセットでひざが少し張った --item 椅子からの立ち座り=次は重さを増やさない
`,
  insights: `home-gym insights [--who 人] [--weeks N] [--text]

トレーニングの成果（保存済みの活動とトレーニングの記録から、直近 N 週、既定は12週）：
  週ごと：運動の種類ごとの回数、時間、距離、負荷。2つの軸の負荷（全身：デバイスのトレーニング負荷、なければ心拍数から TRIMP。
        衝撃：ランニング1kmで1、ハイキング0.5、ウォーキング0.3、さらに下り100mごとに1）。強度の配分（楽／中程度／高強度の時間）。下肢の筋トレのセット数
  急性:慢性負荷比：軸ごとに「直近7日 ÷ 直近28日の週平均」。1.3、1.5を超えるか0.8を下回ると示します
  有酸素効率：ロードのランを「基準心拍数でのペース」に換算。天気があれば暑さ補正後も。週ごとの中央値、ばらつき、直近4週とその前4週の比較
  VDOT の階段：直近半年の5km、10km、ハーフ、フルそれぞれのいちばん良い全力の記録（名前がレースらしいか、平均心拍数が閾値に近いもの）
  運動どうしの影響：直前48時間のサイクリング、下りのあるハイキング、下肢の筋トレ、きついラン、ロング走のあとで、ランの効率がどれだけ違うか（探索的）
  Tanda：直近8週の週平均距離と平均ペース、そこから推定するフルマラソンのペース
活動にラップ（laps）、天気（weather）、心拍の計測元（hrSource）があると精度が上がります。個人の数値は home-gym profile set で設定します。
  --text：文章で表示します

例
  home-gym insights --text
  home-gym insights --weeks 26
  home-gym insights --who 母 --text
`,
  profile: `home-gym profile [--who 人]
home-gym profile set [--hr-max N] [--hr-rest N] [--lt1 N] [--lthr N] [--ref-hr N] [--threshold-pace 分:秒]

分析（home-gym insights）に使う個人の数値です。set なしで表示：saved はアカウントに保存されている値、used は分析で実際に使う値（未設定のものは記録から推定し、estimated にどれが推定かを示します）。
set は書いた項目だけを変更します。clear と書くとその項目を消します。
  --hr-max   最大心拍数（未設定なら直近1年の活動でいちばん高い心拍数）
  --hr-rest  安静時心拍数（未設定なら60）
  --lt1      LT1（有酸素性閾値）の心拍数：これより下は楽な強度（未設定なら最大 × 0.78）
  --lthr     閾値心拍数（LT2）：これより上は高強度（未設定なら最大 × 0.89）
  --ref-hr   有酸素効率の基準心拍数（未設定なら140）
  --threshold-pace  閾値ペース（例：4:21）

例
  home-gym profile
  home-gym profile set --hr-max 194 --lthr 173 --lt1 150 --hr-rest 50
  home-gym profile set --ref-hr clear
`,
  bests: `home-gym bests [--who 人] [--type 種類] [--text]

自己ベスト（PR／PB）。保存されている記録から計算し、各行にどの日のどの記録かを付けます。
  ほかの運動（種類ごと）：最長距離、最長時間。ランニングはさらに 5 km、10 km、ハーフマラソン、フルマラソンの最速。
        サイクリングは最高時速（5 km 以上のもの）と最大の上昇。ハイキングは最大の上昇。
        水泳は 100 m あたりの最速ペース（200 m 以上）。ローイングは 500 m あたりの最速ペース（500 m 以上）。筋力トレーニング、有酸素運動、ヨガ、その他は最長時間だけです
  種目：各種目の、いちばん良い1セット。重さがあれば最も重いもの（同じ重さなら回数の多いもの）、重さがなければ1セットの最多回数、時間のものは最長の秒数。
        終えたトレーニングだけを数え、飛ばした種目は数えません。あとから記録したものも数えます
  活動は1回ごとの要約だけを保存し、区間ごとの数値がないため、「5 km の最速」は推定です：距離が 5〜5.4 km（目標の 1〜1.08 倍）のものの中で、
        平均ペースが最も速いものを、ちょうど 5 km にかかる時間に換算します。そういう記録がなければ、その行はありません
  同じ記録のときは、早いほうをベストとします
  --type 種類：1種類だけ（running ランニング、cycling サイクリング、swimming 水泳、rowing ローイング、walking ウォーキング、hiking ハイキング…）。strength は筋力トレーニングで、種目のベストです
  --text：文章で表示します（種類ごとに1段落、1行に1つ：名前、数値、日付）

例
  home-gym bests --text
  home-gym bests --type running
  home-gym bests --who 母 --type strength --text
`,
  activities: `home-gym activities [--who 人] [--since 日付] [--until 日付] [--days N] [--all] [--type 種類] [--laps] [--text]
home-gym activities check <ファイル または ->
home-gym activities add <ファイル または -> [--dry-run]
home-gym activities remove <id>
home-gym activities garmin-last

メニュー以外の運動（ランニング、サイクリング、水泳、ローイング、ウォーキング、ハイキング…）の記録（古い順）。1件はその運動の要約です：日付、種類、時間、距離、心拍数…。ルートは保存しません。
  範囲を指定しなければ直近30日。--days N：直近 N 日。--since／--until：日付の範囲。--all：すべて
  --type 種類：1種類だけ（running ランニング、cycling サイクリング、swimming 水泳、rowing ローイング、walking ウォーキング、hiking ハイキング、strength 筋力トレーニング、cardio 有酸素運動、yoga ヨガ、other その他）
  --laps：各活動のラップの数値も付けます（付けないとラップ数 lapCount だけ）
  --text：文章で表示します（1行に1件：日付、種類、名前、時間、距離、ペースか時速、平均心拍数）

add     活動を自分のアカウントに記録します。ファイルは JSON：1件の活動、配列、または { "activities": [...] }。- なら標準入力から読みます。次の3つの形を受け付け、混ぜてもかまいません：
        1. Garmin Connect の活動そのまま（活動一覧の各項目、または1件の活動の詳細）：activityId、activityName、startTimeLocal、activityType.typeKey、distance、duration、averageHR…
        2. アンダースコアの形の行：activity_id、date、start_local、type、name、distance_m、duration_s、avg_hr…（Garmin から取ってきて自分のデータベースに保存した形）
        3. 自分で書いたもの（activity/v1）：type と durationSec（秒）は必須。date を書かなければ今日です。ほかはわかるものを、たとえば
           { "type": "running", "date": "2026-12-06", "durationSec": 1800, "distanceM": 5000, "avgHr": 142, "note": "川沿いをジョギング" }
        運動の種類によって受け付ける数値が違います（水泳はプールの長さや本数、サイクリングはパワー…）。その種類にない数値は保存せず、warnings に表示します。
        同じものをもう一度アップロードすると（Garmin の同じ活動、または同じ日、種類、時間、距離のもの）置き換わり、2件にはならないので、まとめて何度アップロードしてもかまいません。
        1件でも誤りがあれば全体を保存せず、直すところを表示します。まだ来ていない日は受け付けません。
        Garmin の筋力トレーニングには exerciseSets（Garmin Connect のセットごとのデータ）を付けられます：各セットもトレーニングの記録（メニューのないもの）として記録します。
        続けて行った同じ種目は1つの種目として数え、重さはキログラムに換算します。腕時計が認識できなかった種目は「未辨識的動作 1、2…」となり、ウェブページで名前を変えられます。
        ライブラリにない種目は新しく作ります。もう一度アップロードしても置き換わり、ウェブページで変えた種目の名前やメモはそのまま残ります。
        --dry-run：いつもどおり確認して計算し、書き込む量（活動の件数、トレーニングの記録の件数、種目の数、セット数、新しく作る種目）だけを表示します。保存はしません
check   add と同じように確認しますが、保存はしません（結果をすべて表示します）
remove  自分の活動の記録を1件削除します（id は home-gym activities で確認できます）
garmin-last  Garmin の筋力トレーニングのセットごとのデータを、前回どこまで取り込んだか：lastId は取り込んだ（あとで削除したものも含む）最新の Garmin の活動 ID、
        deleted は削除した Garmin の活動 ID です。garmin_sets.py はふだんこれを使って、前回より新しい活動だけを取り込み、削除したものを戻さないようにします

例
  home-gym activities --days 14 --text
  home-gym activities --who 母 --type walking --all
  python3 my_garmin_activities.py | home-gym activities add -
  python3 garmin_sets.py > 筋トレ.json && home-gym activities add 筋トレ.json --dry-run          # 前回の取り込み以降の新しい筋力トレーニング
  python3 garmin_sets.py --days 60 > 筋トレ.json && home-gym activities add 筋トレ.json      # 直近60日分をすべて取り直します（削除したものも戻ります）
  home-gym activities check 今月の活動.json
  home-gym activities remove garmin-12345678901
`,
  summary: `home-gym summary [--who 人] [--weeks N] [--text]

直近 N 週間（既定は4）のまとめ：毎週どの日に運動したか。各種目を何回行ったか、最後はいつか、そのときの予定と実際の量。
`,
  prompt: `home-gym prompt [--who 人] [--days 14]

メニュー作りに使う説明（文章）を表示します：メニューの JSON の形式（workout-plan/v1）、その人の種目ライブラリにすでにある種目（ID はそのまま使ってください）、
直近 N 日（既定は14日）のトレーニングの記録。別名が記録されていれば、最後にどの名前が同じ種目かを表示します。
これを AI に渡して、この形式でメニューを作ってもらい、plans check／add／assign で使ってください。
`,
};

/** help の文章：{ main, cmd: { 指令: 說明 } }。中文用 cli/home-gym.mjs 自己的那一份 */
export const HELP_T = { en: { main: EN, cmd: EN_CMD }, ja: { main: JA, cmd: JA_CMD } };

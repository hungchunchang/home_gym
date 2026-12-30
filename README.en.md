# home_gym

[繁體中文](README.md)｜English｜[日本語](README.ja.md)

HomeGym: a home workout web page for the family (`運動筆記.html`, a single file). It works straight from the file; once it is on Cloudflare you can sign in with a Google account, sync records, run classrooms and assign plans, and let the command-line tool and AI apps connect. When signed in, videos are stored in the cloud too (R2), and only their owner can get them on the web page.

The Traditional Chinese README is the original; where this translation differs, the Chinese one prevails.

## Putting it online (Cloudflare)

One Worker does everything: the web page, Google sign-in, data (a D1 database), videos (R2) and the connector for AI apps, all at the same address. The free plan is enough (R2 is free for the first 10 GB a month; beyond that, US$0.015 per GB a month).

| Path | What it is |
| --- | --- |
| `運動筆記.html` | the web page itself |
| `privacy.html`, `terms.html` | the privacy policy and terms of service (at `/privacy` and `/terms`; Google sign-in's branding page asks for these two links). When the way the site handles data changes, change `privacy.html` too |
| `privacy.en.html`, `privacy.ja.html`, `terms.en.html`, `terms.ja.html` | English and Japanese versions of those two (at `/privacy.en`, `/privacy.ja`…; where they differ, the Chinese version prevails). The Chinese page, when opened, moves to the matching one by `?lang=` in the address, the language chosen on the web page, or the browser's language. When the Chinese version changes, change these four too |
| `docs.html`, `docs.ja.html` | the connector's technical documentation (mostly English, at `/docs`; connector platforms that ask for "API / MCP documentation" get this link) and its Japanese version (`/docs.ja`). When tools, authorization or limits change, change them too |
| `404.html` | the page shown for an address that does not exist (Chinese, English, Japanese) |
| `cli/lib/i18n.mjs` | the English and Japanese for the messages the command-line tool, the server and the connector send out. The code still writes them in Chinese; a new message needs its translation added here (`cli/test/messages.test.mjs` checks) |
| `server/` | the code that runs on Cloudflare: sign-in (`/auth`), data and access rules (`/api`), the connector (`/mcp`) |
| `wrangler.toml` | Cloudflare's settings (no account ids, database ids or secrets in it) |
| `部署.sh` | gathers the files to put online (`_site/`) and deploys them |
| `icons/` | the site's icons (`/favicon.ico` and so on), placed at the top of the site when deployed |
| `pwa/` | for adding the site to the home screen: the manifest in three languages and `sw.js` (the page still opens with no network; it keeps only the page itself, never sign-in, data or videos), placed at the top of the site when deployed |
| `示範/` | the demo videos for the help page (five clips, recorded with a made-up account) and the first frame of each; when a feature's screen changes, record that clip again |

The first time:

```sh
npm install              # installs the deploy tool, wrangler
npx wrangler login       # opens a browser; press Allow
./部署.sh                # creates the database on its own and prints the address at the end: https://home-gym.<your subdomain>.workers.dev
```

Videos are kept in R2: before the first deploy, turn on R2 in the Cloudflare dashboard (it asks for a payment method; the first 10 GB a month are free), then create the place for videos: `npx wrangler r2 bucket create home-gym-videos`. Without it the deploy fails.

Then set up Google sign-in:

1. In the Google Cloud Console, under "Google Auth Platform", create the branding (audience: "External"), then under "Clients" create a "Web application" with `https://<your address>/auth/google/callback` as an "Authorized redirect URI", and download its JSON.
2. `./部署.sh --google <the downloaded JSON>`: stores the client ID and secret in Cloudflare. The file holds a secret: delete it once this is done, and never put it in git.
3. Under "Audience", publish the app to production; otherwise only accounts listed as test users can sign in. This alone decides who can sign in; the "Family" list on the web page does not keep anyone out.

Linking Strava (optional; activities that Garmin watches, Bryton bike computers and so on upload to Strava come in on their own):

1. On Strava's API settings page (strava.com/settings/api) create an application with your address (without `https://`) as the "Authorization Callback Domain". A new application can only be linked by its owner; upgrading it on the same page allows 10 people, without review.
2. `npx wrangler secret put STRAVA_CLIENT_ID`, `STRAVA_CLIENT_SECRET` and `STRAVA_VERIFY_TOKEN` (make up a long random string for the last one); paste each value after running it, so it stays out of the shell history.
3. After deploying, create the subscription (one per application): `curl -X POST https://www.strava.com/api/v3/push_subscriptions -F client_id=… -F client_secret=… -F callback_url=https://<your address>/api/strava/webhook -F verify_token=…`. You may store the `id` it returns as `STRAVA_SUBSCRIPTION_ID`; events from any other subscription are then ignored.
4. Strava's terms allow a person's Strava data to be shown only to that person: family and coaches cannot read activities that came from Strava.

How changes go in afterwards:

1. Change things on a branch, push it to GitHub and open a PR. The PR is checked on its own (`.github/workflows/test.yml`): it runs the tests, gathers the files to put online and tries to bundle them, without deploying.
2. Merge into `main` once the checks pass. After the merge, `.github/workflows/deploy.yml` deploys to Cloudflare on its own.

Deploying on its own needs two secrets on GitHub: `CLOUDFLARE_API_TOKEN` (create an API token in Cloudflare from the "Edit Cloudflare Workers" template, then add edit permission for D1; R2 needs edit permission for "Workers R2 Storage", so add it if the template lacks it) and `CLOUDFLARE_ACCOUNT_ID` (shown by `npx wrangler whoami`). Set them with `gh secret set CLOUDFLARE_API_TOKEN` and paste the value when asked, so the token does not stay in your shell history. Without them, merges do not deploy (this is not counted as a failure). `./部署.sh` can still deploy straight from your computer; use it only in an emergency.

To try it on your own computer (no Cloudflare account needed, Node 22 or later):

```sh
./部署.sh --no-deploy
DEV_LOGIN=1 npm run dev  # http://127.0.0.1:8787; DEV_LOGIN=1 turns on a test sign-in that works only on this computer
```

## The command-line tool (cli/)

Lets a person or an AI assistant add plans and read workout records without opening a browser. It uses your own account, with the same permissions you have on the web page; it needs Node 18 or later and no packages.

```sh
node cli/home-gym.mjs login --site https://your-site      # opens a browser; press "Allow" on the page
node cli/home-gym.mjs whoami
node cli/home-gym.mjs --help                             # every command
```

To type just `home-gym`, run `npm link` once in this folder.

Messages follow `LC_ALL` / `LANG` (`zh_TW` gives Chinese, `ja` Japanese, anything else English), or add `--lang zh|en|ja`.

The common ones:

| Command | What it does |
| --- | --- |
| `prompt [--who name]` | prints the plan JSON format, the exercises already in the library and the last two weeks of records (for an AI to read) |
| `plans check file` | only checks the plan's format; writes nothing |
| `plans add file [--date 2026-12-12=1] [--done 2026-12-02=1]` | adds the plan to your account. `--date` also puts it on that day; `--done` says it was already done that day and records it as a finished workout (`=1` is the plan's first session). Exercises are matched to ones already in the library by name, so no duplicates appear |
| `logs add plan-name --date 2026-12-02=1` | records days already done for a plan you already have |
| `logs import file` | saves past workouts straight into the records, without adding a plan |
| `plans assign file --room classroom --to name` | a coach assigns a plan to students in a classroom |
| `plans list`, `plans show name` | look at plans |
| `logs [--who name] [--days 14]` | workout records |
| `day [--date 2026-12-09]` | one day (today if not given): which session was scheduled, what was done, the notes written |
| `logs note --note text [--item exercise=text]` | writes notes on that day's finished workout (how it went, what hurt, what to change next time); `--replace` replaces the existing ones |
| `summary [--who name] [--weeks 8]` | which days of each week had exercise, how often each exercise was done |
| `activities [--who name] [--days 14] [--type running]` | records of activities outside the plans (running, cycling, swimming, rowing, walking…) |
| `activities add file` | records activities outside the plans in your account. It takes Garmin Connect activities as they are (JSON), rows saved after downloading from Garmin, or ones you write yourself like `{ "type": "running", "durationSec": 1800, "distanceM": 5000 }`; uploading the same one again does not make a second. Garmin strength activities that carry `exerciseSets` (each set's data) also become a workout record without a plan (exercises the watch did not recognise are called 「未辨識的動作 1, 2…」 and can be renamed on the web page; when two runs with another exercise in between are renamed to the same exercise, both runs' sets count, the day counts it as done once, and the record keeps the two runs apart); `--dry-run` only prints how much would be written. `activities check file` only checks; `activities remove id` deletes one |
| `activities garmin-last` | how far the per-set data of Garmin strength activities was imported last time: `lastId` is the newest Garmin activity id imported (including ones deleted since), `deleted` the ones deleted in HomeGym. The small Garmin download tool `garmin_sets.py` uses it to fetch only strength activities newer than last time and not bring deleted ones back; with `--days N` (or `--since date`) it fetches that whole period again, deleted ones included. Adding a deleted one on purpose with `activities add` brings it back |
| `bests [--who name] [--type running]` | personal bests: the longest, the longest-lasting and the fastest of each kind of activity, and the best set of each exercise. Activities keep only a summary of each one, so "fastest 5 km" is estimated from the ones close to 5 km |
| `insights [--who name] [--weeks 12]` | how training is going: weekly load on two axes (whole-body, impact), intensity mix, acute:chronic ratio, aerobic efficiency (pace at a reference heart rate, heat-adjusted when the weather is known), VDOT ladder, effects between sports (exploratory), Tanda. Activities with laps, weather and hrSource give better results |
| `profile`, `profile set --hr-max 194 --lthr 173` | the personal figures the analysis uses (maximum, resting, LT1 and threshold heart rate, reference heart rate, threshold pace); figures not set are estimated from the records |
| `exercises`, `exercises alias Squat --add "Back squat"` | the exercise library; `alias` records other names of an exercise, so a plan using any of them means the same exercise. `--same-as exercise` says two exercises in the library are really the same one (records and personal bests count them together; plans and records are not changed, and `--not-same` undoes it) |
| `people` | my classrooms and the people I can see |

A file written as `-` is read from standard input. Data commands print JSON by default; add `--text` for text a person can read.

A plan you add shows up the next time its owner opens the web page (and it syncs), just as if it had been added from another device. The command-line tool cannot read videos (videos are only for their owner on the web page).

After signing in, this computer gets a token only for the command-line tool, kept in `~/.config/home-gym/auth.json` (only you can read it). `home-gym logout` deletes it; to make the token stop working, remove it under Settings on the web page.

## Letting AI apps connect

The site itself is an MCP server: in an AI app such as Claude or ChatGPT, add a custom connector with the address

```
https://<your address>/mcp
```

It opens a browser at the site; sign in and press "Allow", and it is connected. From then on you can hand the AI your rough training notes and ask it to turn them into a plan and save it, to record the days already done, tell it "I ran 5 km in 30 minutes today" or paste a screenshot of an activity from another app for it to record, or look up your own and your students' records and personal bests. It has the same permissions as its owner on the web page.

- Saving a plan takes one step: the AI does not need to look at the library first, because the exercises in a plan are matched to existing ones by name. When a name is different but means the same exercise (back squat and squat), tell the AI and it records it as another name of that exercise, so no extra one appears later.
- When you ask the AI to design a plan from scratch, it first asks about the eight things in the "Prompt for AI" form on the web page (who will train, health, goal, how many times a week, how long each time, equipment, movements to avoid, what to change this time) and does not make up what you have not said; it also checks first whether your health allows starting straight away (heart, blood pressure, chest pain, dizziness, bone or joint problems, a recent operation or fall), and says plainly when a doctor or physiotherapist should look first. The seven items other than health are kept in your account so you do not have to say them again; health is not kept, only the result of the pre-exercise self-check on the web page.
- If English or Japanese is chosen under Settings on the web page, the connector's messages to the AI come back in that language, and the AI answers in it too.

- The connected apps are listed under Settings on the web page and can be removed at any time; once removed, an app can no longer connect.
- Command-line AI tools can connect too: `codex mcp add home-gym --url https://<your address>/mcp` then `codex mcp login home-gym`; `claude mcp add --transport http home-gym https://<your address>/mcp`; `gemini mcp add --transport http home-gym https://<your address>/mcp`.
- A plan made by an AI may be wrong, or may not suit the person's age, medical history and health; have a doctor, physiotherapist or qualified coach look at it before following it.
- By default only Claude, ChatGPT, Gemini and tools on your own computer may connect; to allow others, set `REDIRECTS` in Cloudflare (the allowed beginnings of return addresses, separated by commas).

## Tests

| Command | What it tests | Where it runs |
|---|---|---|
| `npm test` | the small functions in the command-line tool and the server code (`cli/test/`) | the "check" when a PR is opened; you can also run it on your own computer |
| `npm run test:web` | the web page itself: a headless, muted Chrome opens the page and clicks through it (`test/web/`) | the "web tests" when a PR is opened, split over three machines at once; **not run for a draft PR** (only after "Ready for review"), nor when only files like documentation change |
| `npm run test:server` | the back end, the access rules, the command-line tool, the connector for AI apps (`test/server/`) | the "server tests" when a PR is opened (about a minute, drafts too; skipped when neither the server nor the command line changed) |

- The accounts and data are all made up and the back end runs locally (`server/dev.mjs`), never touching the real site; plans come from the made-up ones in `test/web/fixtures/`.
- The web tests need Chrome (point to it with `CHROME_PATH` when it is not found). To run only some: `node test/web/run.mjs --only cf_boot,run_web`; to run two copies at once on the same computer, use `WEB_PORT_BASE=12100` for another range of ports; on your own computer, screenshots and logs go to `test/web/out/`.
- Usually there is no need to run them on your own computer: once a PR is opened, GitHub runs all three, failures show on the PR, and screenshots are in that run's Artifacts.

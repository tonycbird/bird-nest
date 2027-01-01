# Decisions

| Date | Decision | Why |
|---|---|---|
| 2026-10-15 | Hosting: wait for Cloudflare Pages (not Vercel) | Anthony's call. Nothing before the iPhone check needs hosting. |
| 2026-10-15 | Repo lives on Anthony's Mac; he pushes with GitHub Desktop | No GitHub tokens pasted in chat. Night shift will need its own access later. |
| 2026-10-15 | TypeScript 5.9 (not 7) | Stable with the Vite/React tooling; revisit later. |
| 2026-10-15 | Sign-in by 6-digit email code | Magic links open Safari, not the installed app, on iPhone. |
| 2026-10-15 | Fonts bundled with @fontsource (not Google Fonts link) | Must work offline at the gym. |
| 2026-10-15 | Proposals: only the gateway inserts; the app can only change status | "Claude proposes, Anthony approves" enforced in the database, not just the UI. |
| 2026-10-15 | Gateway deployed with verify_jwt = false and its own token check | Scheduled tasks have no user login; the token is the lock. |
| 2026-10-15 | Default time zone America/Los_Angeles | Coeur d'Alene is on Pacific time. Settings can change it. |
| 2026-10-15 | Phone-only until Phase 4 (cloud behind VITE_CLOUD=on) | Anthony asked to skip cloud setup for now. Data lives in IndexedDB; weekly backup nudge. |
| 2026-10-15 | Clearhead logic ported verbatim as JS (`src/head/core/clearhead.js`, allowJs) with a .d.ts | "Port, don't reinvent." Identical behavior, guarded by parity tests from captured outputs. |
| 2026-10-15 | Head rows keep Clearhead's field names (when, tod, due, someday, areaId…) | Clearhead backups import as-is; the ported selectors run unchanged. Sync stamp is `_u` (ms). |
| 2026-10-15 | Area colors stored but not shown; areas show their emoji | Design rule: only brass, teal, violet carry meaning. |
| 2026-10-15 | Head → River: a task becomes one block; checklist = steps (max 7) | Every block has numbered steps. Finishing the block finishes the task; undo undoes both. |
| 2026-10-15 | Plan My Day ends by putting today on the River (default on) | The River is the home screen; Plan My Day is how Head feeds it. |
| 2026-10-15 | Ramble sorts on the phone (Clearhead's splitRamble) | No in-app AI. Claude's sort returns as a Phase 4 proposal. |
| 2026-10-15 | Focus timer counts from an end time | A locked iPhone pauses JS timers; end-time math stays right. |
| 2026-10-15 | No seed areas unless Anthony taps "Start fresh" | Seeding before an import would duplicate his six areas. |
| 2026-10-15 | Drag reorder replaced by ☑ select → ⤒ to the top | Touch drag is fiddly and risky to port in one night; revisit if missed. |
| 2026-10-15 | Body runs the old Bird Fitness code as-is in a same-origin frame (`body.html`) | "Port, don't reinvent." 4,800 lines with exact plate math, PRs, rotation and meal logic; a rewrite risks drift. Parity is checked against the old app. |
| 2026-10-15 | Only edit to the Fitness code: `window.claude` → `window.nest`; links to Nest live in `adapter.legacy.js` | Keeps the no-artifact guard strict and the old code diffable. |
| 2026-10-15 | Fitness data in Nest's `fit` table (old doc shape: `fit/settings`, `logs/2026-10`) | Old backups import as-is; Nest backups include Body; Phase 4 sync gets one more table. localStorage stays as a fast cache. |
| 2026-10-15 | The Body frame stays loaded when you leave the tab | The rest timer keeps running while you tick steps on Today. |
| 2026-10-15 | A gym day is three River blocks: Warm-up, the workout, Cool-down | Matches the old Today flow; each is one thing to do with numbered steps. Lifts past 6 fold into step 7. |
| 2026-10-15 | Logging in Body ticks the River, not the other way (except Warm-up) | A set needs reps and weight; a River tick can't make one up. |
| 2026-10-15 | One grocery list, in Head; Fitness sends to it | Head's list has aisles, stores and the 🌊 shopping block. Spices skipped (pantry). |
| 2026-10-15 | Restoring an older backup leaves tables it doesn't have alone | A Phase 2 backup must not wipe Body data. |
| 2026-10-17 | Updates install on their own (autoUpdate), registered at startup; a blank start repairs stale files once, then shows a rescue screen | iPhone got stuck on a bad cached copy and couldn't tap "Update". Reset app files fixed it; now the app does that itself. |
| 2026-10-17 | Claude's door is a SQL function (`nest_gateway`) called through the REST API, not an Edge Function | One SQL paste instead of deploying a function; the token is checked by hash inside the database. `supabase/functions/claude-gateway` is the old Phase 0 draft, not used. |
| 2026-10-17 | The phone stays the main copy; the cloud gets a copy of every row (`nest_rows`, jsonb) | Simple and safe: Claude reads it, a new phone can restore from it, and nothing on the phone is ever overwritten by the cloud. |
| 2026-10-17 | ✓ is applied on the phone; only Google changes wait for the applier | The phone owns the data. The app marks its own proposals applied; the database guard allows that only for non-Google ones. |
| 2026-10-17 | Sign-in is optional | Nest must work at the gym and can't be locked behind an email code. ☁ Connect is in ⚙. |
| 2026-10-17 | The door key lives in the scheduled tasks; its hash in Supabase (`supabase/local/`, gitignored) | No secrets in git or the client. Rotate: new key, new hash row, update the four tasks. |
| 2026-10-17 | Public Supabase URL + publishable key in `.env.production` (in git) | They're public by design (they ship in the app). Cloudflare builds need them; RLS does the protecting. |
| 2026-10-21 | Sign-in is email + password, not a 6-digit code | Free Supabase won't let the email templates change without custom SMTP, and its default email only has a link (which opens Safari, not the app). "Confirm email" off; sign-ups off after Anthony's account. |
| 2026-10-21 | Design: Structured-style pill timeline + Moleskine-style cards (design G) | Anthony uses Structured and Moleskine Tasks; picked G on the design canvas. |
| 2026-10-21 | Colors follow the sun: Mist (light) by day, Dusk (dark) at night | Anthony likes airy apps; dark keeps 4:45 AM easy on the eyes. Computed on the phone, no network. |
| 2026-10-21 | One color per life area (replaces "only brass, teal, violet") | Colors now mean the area at a glance: pills, circles, week bars all match. |
| 2026-10-21 | Nest draws its own icons; emoji are swapped at render time | Anthony asked for no emoji icons. A JSX runtime swap catches old saved data and Claude's plans too. |
| 2026-10-21 | Less is more: show the minimum, expand on tap | Anthony's standing design rule. Steps hide behind "2/5 ⌄"; details behind Settings → Show details. |
| 2026-10-21 | Font: Plus Jakarta Sans (one family) | Clean, round, reads well at small sizes. Bundled for offline. |
| 2026-10-22 | Bugs are reported from inside the app (Testing mode), not with an admin account | A report captures the screen, taps and errors at the moment it happens; an admin account would only split the data. |
| 2026-10-22 | Reports sync as nest_rows (tbl reports); Claude reads/marks them through `nest_reports()` | Same token, same pattern as the gateway; status comes back down to the phone. |
| 2026-10-22 | Every sheet closes by swipe-down / grab bar (one global handler) | In the installed iPhone app there's no back button; no screen may trap Anthony. |
| 2026-10-22 | Brain dump sorts on the phone into six places, then Anthony confirms | Dump is for emptying your head fast; sorting must be instant and offline, and nothing is saved until he says "Put away". |
| 2026-10-22 | Updates wait for a calm moment (app in background, or a Reload tap) instead of auto-reloading | Auto-update could reload mid-workout or mid-dump. Backgrounding the app, Reload, Check for update and the rescue screen all still pick up a fix, so a stuck screen can still be fixed. |
| 2026-10-22 | A phone's first sync for an account brings the cloud copy down first; Body (`fit`) rows come from the cloud | A new phone starts with Body defaults; pushing them would overwrite the real settings and program. Other tables keep "phone wins". |
| 2026-10-22 | Rows the cloud refuses are set aside (Settings can show them), not retried forever | One bad character used to stop every sync after it. Text is also cleaned (half emoji, NUL) on the way up. |
| 2026-10-22 | Claude's door tries each item on its own (0004) | One bad date from a scheduled task shouldn't throw away the rest of that night's work. |
| 2026-10-22 | Restoring a backup leaves Claude's suggestions alone | They belong to the cloud; old ones could be ✓'d twice. |
| 2026-10-22 | Every sheet also gets a ✕; touch areas grow with invisible rings, not bigger buttons | Swipe-to-close isn't discoverable; bigger hit areas keep the airy look. |
| 2026-10-22 | Muted text darkened in light mode (ink-3 #767D8F, accent text #0F8577, warn text #C05128) | The audit found small labels under 3:1 on Mist. Fills keep the original colors. |
| 2026-10-22 | The brain dump sorts on the phone (no AI call) | Anthony picked phone-only: free, instant, works at the gym with no signal. Rules are tuned on real-style dictation; the review screen is where he fixes the rest. |
| 2026-10-22 | A dump offers new projects (on by default, one switch to skip) | Ranting about a new job is the main use. Steps keep the order they were said in; the first one is the next action. |
| 2026-10-22 | Task titles stay short; the rest of what was said goes in the notes | Less is more on the lists; nothing he said is lost. |
| 2026-10-22 | A Head task with a day and a time shows on that day's River by itself, once | Anthony chose "River + Head" for timed things; Google Calendar is untouched. Removing the block keeps it off. |
| 2026-10-22 | Calendar items on Today are suggestions; hold one to accept it | Most shared-calendar items (sabbaticals, other people's days off) aren't his. Faded and small until held; a timed one becomes a River block, an all-day one a task that day. Deleting it un-accepts. |
| 2026-10-22 | New app icon: a white monoline B on the teal gradient | Anthony passed on four concepts and asked for a B. Same teal as before, so it still reads as Nest. |
| 2026-10-22 | A coffee icon (people green) for anything with coffee, café, Starbucks or Dutch Bros in it | Anthony has a lot of coffee meetings. It wins over the plain calendar icon; "out of coffee" still goes to the shopping list. The block picker swaps the map pin for it to keep three even rows. |
| 2026-10-28 | Buzzing: rest timer done + shutdown only | Anthony picked these two. Next-block and morning-plan buzzes are off the table for now (less is more). |
| 2026-10-28 | Push runs on a small Cloudflare helper (Worker + one Durable Object per phone, alarm-timed) | iPhones can't schedule their own notifications from a web app; the alarm fires on the exact second (a cron would be up to a minute late for a 90 s rest). Free plan. The private key is a Cloudflare secret, never in the repo. |
| 2026-10-28 | The phone keeps its push id/key in localStorage, not the synced database | They belong to this phone; a restore or a second phone must not share them. |
| 2026-10-28 | Words: no paragraph over 16 words or 3 sentences; nothing says late, missed or overdue | Phase 5 voice: lead with what's next, not what slipped. The audit crawler checks both. |
| 2026-10-28 | Money is a brass circle on Today that opens a Money screen, not a 5th tab | Less is more: the tab bar stays four + ＋. The circle shows groceries left, the number he checks most. |
| 2026-10-28 | The money summary is worked out by a fixed script (claude/tools/money.mjs), not by Claude doing sums | Same answer every morning, tested, and it uses Bird Budgeting's own rules. Claude only reads the data and runs it. The script rides inside the prompt with a sha256 check. |
| 2026-10-28 | Only the summary is stored in Nest's cloud (money_summary), never transactions | Bird Budgeting is shared with Abby and holds the household's records; Nest just needs the totals. |
| 2026-10-28 | A bill after the newest imported transaction is "not in yet", not late | Imports run behind (Oct 9 on the 28th). Calling those late would be wrong and naggy. |
| 2026-10-29 | The push helper makes its own VAPID key and keeps it in a Durable Object (Keys) | Pasting the private key into Cloudflare went wrong twice (a plain Variable, then a mismatch). Now nothing is copied by hand and the private half never leaves Cloudflare. Phones re-subscribe to the new key (Buzz → Turn off → Turn on). |
| 2026-10-29 | Approvals retire: Claude writes straight into Nest (Inbox, River, Money), marked and swipe-away; Google writes still need a tap | Anthony saw every idea and passed on all of them, and never used the Claude section. Replaces "Claude proposes, Anthony approves" for Nest-only changes. |
| 2026-10-29 | The 4:45 run fills today's River by itself | He wants each block to tell him what to do, without accepting a plan first. Blocks he already set or finished stay. |
| 2026-10-29 | His own calendar events become River blocks without a hold; shared calendars stay hidden | Replaces the Oct 22 hold-to-accept. The useless 90% came from shared calendars. |
| 2026-10-29 | Money moves into Nest with a bank feed; Bird Budgeting retires | Abby budgets in Google Sheets, not Bird Budgeting, so it no longer needs to be a shared app. The CSV step is why the bank copy was 3 weeks behind. |
| 2026-10-29 | Abby gets a new Google Sheet, refreshed every morning | She lives in Sheets; she never needs to open Nest. |
| 2026-10-29 | The bank feed is Plaid (free Trial), not SimpleFIN | Anthony was happy to do the setup; free, and Plaid is what most apps use. The Trial allows 10 bank links ever, so: test on the practice bank, a "uses 1 of 10" step before a real link, reconnect by update mode, no Remove for real links. |
| 2026-10-29 | Bank data lives in one Cloudflare Durable Object (Bank); the phone pulls changes by sequence number | Only the Plaid keys to paste, no database key. The bank key stays on Cloudflare; the phone and Claude never see it. |
| 2026-10-29 | Bank calls need Anthony's Supabase session; the first account to use the bank owns it | The helper is on a public address. Sign-ups are off, and owner-on-first-use stops anyone else even if that changes. |
| 2026-10-29 | Nest's budget is one synced table (`budget`: envelopes, plans, bills, store rules, his sorts, prefs) | Less to sync and back up; everything money-shaped that he decides goes up with the rest. Purchases stay a copy of the bank (not synced). |
| 2026-10-29 | Bird Budgeting's setup came over once, riding on the money door; after that Nest owns it and Bird Budgeting's summary never replaces Nest's | No SQL paste for a one-time move. The morning run's summary still lands but is ignored once Nest has its own numbers. |
| 2026-10-29 | Sorting: his pick → store rule → Plaid's category (clear ones only) → To sort; Venmo, Zelle and transfers never become rules | Most purchases sort themselves from what he already sorted in Bird Budgeting; a wrong guess on a person-to-person payment would quietly skew a budget. |
| 2026-10-29 | The budget is Joint Checking (tap to change in Settings → Bank); cards and the business account are balances | His Bird Budgeting rule: checking is the budget, cards are running balances. |
| 2026-10-29 | A new month copies last month's plan, with bill envelopes set to their bills' totals | No monthly setup step; Bird Budgeting's odd leftover amounts (e.g. Internet $6.29) don't carry into November. |
| 2026-10-29 | Everything from Bird Budgeting moves in one import (setup v2), gzipped through the money door | Anthony: "I don't want any errors with this system." One import, one check; it fits the door's 20K limit without a SQL paste. |
| 2026-10-29 | Bird Budgeting's sorting history carries over as his own picks (exact cents, within 3 days, closest first) | His Venmo/Zelle and mixed-store choices can't be re-derived by rules. Dry run on his real ledger: 473 of 473 matched, none swapped. |
| 2026-10-29 | A store he files more than one way (two or more rows, no envelope 3 times in 4) is always asked | Rules alone put Walmart in Groceries when he files it Household 12 of 18 times. Guessing would be wrong a third of the time; a tap isn't. |
| 2026-10-29 | Bank fees go to the fee envelope before any store rule; keywords match whole words; spending never auto-sorts into an income envelope | Bird Budgeting's fee lesson (V43); "rent" mustn't catch "Current"; Petty Cash's "venmo" keyword would have hidden spending. |
| 2026-10-29 | The paycheck plan doesn't count an extra payoff (an envelope marked "payoff", e.g. Visa Platinum $500) as a bill | Bird Budgeting's ladder: a minimum payment is a bill, an extra payoff is a choice. It's listed so it isn't forgotten. |
| 2026-10-29 | A phone that already took the first setup (v1) upgrades in place to v2 | Anthony pushed "Money in Nest" before the full move was ready. The upgrade adds what v1 lacked and takes his bill decisions, but keeps any plan or store rule he changed since. |
| 2026-10-30 | Money gets the Claude tab's place (Today · Head · ＋ · Body · Money) | Anthony doesn't use the Claude section and wants Money to grow. Replaces "Money is a circle, not a 5th tab". The brass circle on Today stays as the quick look; Claude's suggestions open from their own circle until approvals retire. |
| 2026-10-30 | "Compared with usual" uses the median of the last 3 full months, scaled to the day of the month | Bird Budgeting's rule: a median can't be set by one big month, and an empty month counts as nothing. Shown as a tick on the bar; "ahead" only past 15% and $10, never red. |
| 2026-10-30 | The page never scrolls; one inner area (.scroller) does | iPhone (iOS 26) lets position:fixed bars drift while the document scrolls, and a fixed frame's taps land off where it's drawn. Anthony saw the tab bar move up and Body ignore taps. With no document scroll, both stay put. |
| 2026-10-30 | Money is a monthly zero-based budget (EveryDollar), paychecks inside | Anthony's pick over budgeting by paycheck. "Left to budget" → $0 is the goal; Bills shows which paycheck pays what. |
| 2026-10-30 | A paycheck belongs to the month most of its two weeks fall in (payday + 7 days) | The Oct 30 paycheck pays November's mortgage on the 2nd. Counting it in October would budget money that November needs. Most months get 2 paychecks; a month gets 3 when one lands right at its start. |
| 2026-10-30 | The suggested budget: bills at cost, everyday at the usual month (max of the 3-month median and the year's average), never below what's spent, fees $0; over → wants and the extra payoff trimmed ≤ 25%, the rest shown; under → Emergency Fund | "Realistic in its core": built from what the bills cost and what the family really spends. Cuts deeper than a quarter aren't realistic; the honest gap is shown instead. Extra goes to the Emergency Fund (Anthony's pick, Ramsey's baby steps). |
| 2026-10-30 | A new month's plan is written down from the suggestion on its first day | So it's his to change and doesn't shift as the bank fills in. October keeps the Bird Budgeting plan unless he taps Suggested budget → Use it. |
| 2026-10-30 | Body's frame is part of the page layout (under the chips, above the tab bar), not position:fixed; sheets and the step player render into <body> (a portal) | On the iPhone the floating frame first lost taps, then drew nothing, and a sheet inside the scrolling area could end up under the tab bar. In-flow and top-level, neither depends on how iPhone layers a scrolling area. |
| 2026-10-30 | A paycheck takes deposits up to what it can be (expected + its "plus up to" + $25), wage deposits first; the rest of what came in is Extra | The $1,500 reimbursement on Oct 2 showed as a $3,462 paycheck. Same total, now honest about where it came from. |
| 2026-10-30 | While a sheet is open the toast sits at the top and lets taps through (except Undo) | At the bottom it covered the sort sheet's last chips; at the top it must not stop a tap on the dim area from closing the sheet. |
| 2026-10-30 | The phone fills the day, not Claude's day plan: the workout on gym days and his own calendar's events land by themselves, once | He passed on every day-plan card. The phone knows the workout and the calendar already; it can place them without a card to approve. A deleted copy remembers, so what he takes off stays off. |
| 2026-10-30 | Claude's suggestions settle themselves: mail tasks and groceries go in, everything else is set aside; the Claude section is retired | "Administrative Assistant, without so many steps." The useful finds were always the mail tasks. |
| 2026-10-30 | Calendars flow in by name (Settings → Your day), default the ones that look like his | Most events are shared (church staff, others' days off). Claude's runs send each event's calendar name (the column already existed). |
| 2026-10-30 | Editing a bill moves this month's and next month's plan only when the plan was exactly what the bills cost | The plan follows bills he hasn't touched; a number he chose himself stays his. |
| 2026-11-19 | Today is a coach: one Now card, Next and Later lines, a money line; the whole day folds behind a tap | Nov 17: "I don't have the heart to use this app… I don't find this information useful." He picked "Daily coach". The River was empty and Today was four apps of copies. |
| 2026-11-19 | His usual week fills the River by itself (Settings key `week`, defaults written from his answers) | Nest didn't know his real day, so it couldn't say what's next. Up at 4:30; work Wed/Thu 8–4:30, Fri 11–5, Sat 2–8, Sun 6:30–5; Tuesday handyman; Monday off; study evenings. |
| 2026-11-19 | "Now" is by the clock, not by ticks; the most specific block wins | A drive or a work block that went by untouched just went by. Staff Chapel inside Work is "now" while it runs. |
| 2026-11-19 | The week changes from the River ("Every Wednesday", "Not on Wednesdays"), not a settings editor | Less is more. Today's and tomorrow's blocks he hasn't touched follow; ones he changed stay his. |
| 2026-11-19 | Tasks show where they fit: calls on the drive, jobs on handyman day, class things at study, anything in free time; never at work or family time | He uses Google Calendar and the bank app, not a task app. Head should come to him, not wait to be opened. |
| 2026-11-19 | Cut from Today: week strip, circles row, faded calendar lines and all-day chips, sample/copy day, the day's sentence | Less is more. Shared calendars stay in Google Calendar; his own events still land as blocks. |
| 2026-11-19 | One morning buzz at the start of his day (4:30) with the day's shape; shutdown follows the week (none on Saturday) | His pick: "Morning buzz". He works till 8 on Saturday. |
| 2026-11-19 | Red-green safe: over budget says "over" and gets stripes; a short paycheck says "short" | Anthony is red-green color blind. Nothing means something by red vs green alone. |
| 2026-11-19 | The morning dump gives today its times: work things their own slots inside Work, in the order said, around meetings; calls, home and class things wait for their place; overflow to tomorrow | He dumps his day each morning and wants each thing at its time. Slots, not a checklist: "tell me exactly what to do each block". |
| 2026-11-19 | Before noon, a dump's undated things are for today (not project steps) | A morning dump is about today; he can still move any with the arrow. |
| 2026-11-19 | Time ranges and spoken lengths are read by a Nest wrapper (`ranges.ts`), not by changing Clearhead's parser | The parser must keep matching Clearhead (parity tests). Masking keeps the colored marks lined up. |
| 2026-11-19 | A slotted task that runs over slides once its time is up, only within the same stretch | Keeps the Now card honest without nagging past work hours. |
| 2026-11-19 | DB writes started from Today's effects run outside any open transaction | A live query can redraw Today mid-write; the effect then borrowed that write's tables (the rare "objectStore not found"). |
| 2026-11-22 | A spoken numbered list is split at its numbers only; its opening sets the day | iPhone dictation puts periods at pauses ("emptying. The baptismal"), so sentences can't be trusted inside a list. His real dump is a test, word for word. |
| 2026-11-22 | Things dumped for a later day get their times the first time Nest opens on that day | He dumps Tuesday's list on Sunday; on Tuesday they'd otherwise sit unseen behind the Handyman block. |
| 2026-11-22 | "Clean …" counts as work; only clearly-home words wait for free time | His job is church facilities: cafeteria, bathrooms, baptismal. |
| 2026-11-24 | Body's crash guard only trips on two dead starts in a row; a normal close clears it | One quick close kept Body from starting for days, so no workouts landed. |
| 2026-11-24 | A whole day can be swapped (Usual / Work / Handyman / Day off) from the date, today or tomorrow | Holiday weeks and odd days don't fit the usual week; one tap beats editing every block. |
| 2026-11-24 | No "dashboard of my life" for now | He asked; a page of numbers to check is what felt useless in November. Today stays a coach; maybe a quiet weekly look-back later. |
| 2026-11-24 | Head's flows live in menus, not a chip row | Seven chips scrolled off the screen and repeated buttons already there (Process, Plan). Less is more. |
| 2026-11-24 | Body uses Nest's one accent (teal) for picks and actions | The old blue made Body look like a different app. Where two states need telling apart, lightness does it (red-green safe). |
| 2026-11-24 | Emoji with no Nest icon are dropped on screen; leading emoji are cut from old task titles once | "Never emoji" held only for emoji Nest knew. |
| 2026-11-24 | Soft icon circles on Today (wash + colored glyph); the River's pills stay solid | His pick from the design check: calmer, airier. Shape still carries meaning (red-green safe). |
| 2026-11-24 | Head: four lists + More | His pick: ten tabs scrolled off the screen. |
| 2026-11-24 | Not now: Now progress line, new Head icon, shorter task details, Money fold, dropping Plan my day card | Shown on his real day; he passed. Don't re-offer unless he asks. |
| 2026-12-02 | Talk never waits for "final" results; whatever it heard is kept | iPhone's speech often ends without finals; dumps vanished. |
| 2026-12-02 | Closing a sorted dump saves it; an unsorted one waits on Today | Losing a dump is worse than an extra task he can delete. |
| 2026-12-02 | Sync pulls even when a push fails, and Today says when it isn't syncing | A stuck push silently held back every meeting and Claude task. |
| 2026-12-02 | Calendar blocks follow the meeting unless he changed them | Moved/renamed meetings kept their old time on the River. |
| 2026-12-02 | Calendar refresh 3× a workday (10:10, 1:10, 4:10 Sun–Fri), calendar only, silent | His pick: meetings booked or moved during the day reached Nest only at night. |
| 2026-12-09 | Nest is his secretary: a 5 AM brief and a buzz when a meeting is new or moves | His words: it "takes a lot of work in order to operate"; he wants it to tell him his day and spot conflicts. |
| 2026-12-09 | Supabase decides what's news (new = Google changed it in the last 36 h; moved = new time), not Claude | Same answer every run; each change buzzes once; old meetings never buzz as "new". |
| 2026-12-09 | Buzzes go Supabase → helper (every 5 min) → phone; the helper's secret is made by the helper and only its hash is stored | Claude's runs can't reach Cloudflare; nothing for him to paste. |
| 2026-12-09 | The brief replaces that day's morning buzz | One buzz each morning, not two. If the brief doesn't come, the morning buzz still does. |
| 2026-12-09 | Nest moves only its own routine (gym, study, drives), never his Google Calendar, never a block he changed | His pick: "Tell me + move my routine". |
| 2026-12-09 | Quiet 9 PM–5 AM | The brief covers the night. |
| 2026-12-09 | The coach on Today stays as it is | His pick. |
| 2026-12-09 | Scheduling first; money and groceries are set aside (hidden, not deleted) until he turns them back on | His words: "streamline all focus onto scheduling, then … budget / financials, then grocery." "I want to be able to control this." |
| 2026-12-09 | Claude never adds groceries; its 14 items went to Trash | He didn't ask for them; his own items stayed. |
| 2026-12-09 | Settings takes Money's place in the tab bar while Money waits | Keeps the ＋ centered with nothing empty. |
| 2026-12-10 | Answers he gives in Nest go to Google at Claude's next calendar check | His pick ("next check is fine"); no extra runs. |
| 2026-12-10 | Drive estimates come from Claude (from work in Post Falls, the meeting before, or home in Coeur d'Alene); Nest adds 5 minutes and buzzes 10 minutes before leaving | No maps service; local towns are close and Claude knows them. |
| 2026-12-10 | Double-booked = his own meetings overlapping 15+ minutes; picking one declines the other | Zero-length reminders ("Expense Reports Due") and short overlaps aren't conflicts. |
| 2026-12-10 | Slack is read only; a Slack ask for today buzzes, the rest go to the Inbox | His pick. Nest never posts as him. |
| 2026-12-10 | Only the brief, Calendar + Slack and Evening runs copy the calendar | Every copy carries place + drive; a copy without them would call off leave buzzes. |
| 2026-12-10 | The ＋ is Talk: one place to add, change or ask | His pick. A task said first thing still behaves like Quick add (in, close, toast), so capture stays one step. |
| 2026-12-10 | Everyday asks are understood on the phone, the rest go to Claude at the next run | His pick ("Instant + Claude for the rest"): free, instant for the common things, no new service. |
| 2026-12-10 | Claude's changes wait for "Do it" | "I want to be able to control this." Only changes the phone already knows; checked in Supabase and again on the phone. |
| 2026-12-10 | Talk says what it will do while he types | Nothing happens by surprise; a misread shows before he sends. |
| 2026-12-10 | Talk answers buzz, but 9 PM–5 AM wait for 5 AM | Same quiet hours as the rest of Nest. |
| 2026-12-10 | Bill reminders stay on while Money waits | Missing a bill costs money; they only read the budget, nothing to manage. |
| 2026-12-10 | Lighter days: only what's real on Today | His pick. Workouts off; Morning, Study, Shutdown, Wind down as quiet lines. Both come back from Settings or Talk. |
| 2026-12-11 | The app is Perch; the web address stays bird-nest… | A new address would be a new app on the iPhone with empty storage. The name and icon change on the home screen only if he adds it again. |
| 2026-12-11 | Crisp by day, Crisp dark at night | His picks (Crisp, and "can Crisp have a dark mode?"). Following the sun stays. |
| 2026-12-11 | Things that want him are solid strips, not colors | Red-green color blind: a strip with words reads the same to everyone. |
| 2026-12-11 | Budget answers use the envelope first, then this paycheck after its bills | "Can we eat out?" is about Dining Out; "can we afford tickets?" may need the paycheck. Both numbers, in words. |
| 2026-12-11 | Budget answers are read only and say when the bank copy is old | A confident "yes" on stale numbers would be worse than none. |
| 2026-12-11 | Brain dump: AI first (Cloudflare Workers AI), the phone's sorter underneath | His pick, for a dump that "separates it into tasks" every time. Workers AI is part of his Cloudflare account (no key, free tier), doesn't keep or train on the text; offline or any failure, the phone sorts it. |
| 2026-12-11 | The AI's answer must be in his words | A thing he didn't say is dropped; an answer that's mostly made up or leaves most of it out isn't used. A dump that invents tasks is worse than a rough one. |
| 2026-12-11 | The AI only splits; the phone still reads days, times, places and projects | One way of reading "Thursday at 3" or "for work", the same review screen either way, and "already on your list" still works. |
| 2026-12-11 | AI sorting is capped (60 a day for him, 140 for everyone) | Stays inside the free 10,000 neurons a day; over the cap, the phone sorts it. |
| 2026-12-11 | Night is midnight blue (#161D2E), not black | His words: "No one likes a black app"; his pick of four looks. Research: pure black with white text blurs (halation) and tires eyes; blue is calm and the hue his red-green color blindness changes least. |
| 2026-12-11 | Night text is off-white; warnings are amber, not red | Softer contrast at night; blue and amber are the pair he tells apart best; red reads as failure. |
| 2026-12-11 | Task titles wrap; nothing ends in "…" | His ask: see the whole task. The dump review's titles grow with their words. |
| 2026-12-11 | Plans go on his Google Calendar; Perch adds them (no guests, his own calendar) | His pick. Google stays the one calendar he and others see. Claude's calendar runs add them; the phone shows them at once. |
| 2026-12-11 | A plan = a day + an appointment word or a person, or "on my calendar" | "Coffee with Marty Friday 3:30" is a plan; "call Dave tomorrow at 3" is a task. |
| 2026-12-11 | A buzz 10 minutes before each meeting (not when "Leave by" covers it) | "I don't look at it." Supabase plans it like the leave buzzes; one switch turns it off. |
| 2026-12-11 | Confirming with people is one tap to a ready text, never sent for him | "Scheduling with people." Perch never messages anyone; Messages opens with the words. |
| 2026-12-11 | Sunday's shutdown is Plan your week; Perch places loose tasks, three a day max | His pick: 10 minutes Sunday, Perch does the placing. |
| 2026-12-12 | The Morning is his own 4:30 routine, not a new habit | His week already says "Water + coffee, Bible + prayer, look over today", and he dumps his day in the morning. Five minutes, one step at a time, with a reason to open Perch every day. |
| 2026-12-12 | Weather from Open-Meteo, turned into work heads-ups | Free, no key, no account. He keeps the church's walks safe, so snow and ice become one-tap tasks, at most two lines. |
| 2026-12-12 | One thing a day, at the top of Today until it's done | The question that turns a list into a day; nothing else changes on Today. |
| 2026-12-12 | Perch follows the visible part of the screen while typing | On the iPhone the keyboard only shrinks what's visible; fixed sheets kept their full height and hid their bottoms (Talk's newest messages). |
| 2026-12-12 | No Scripture of Perch's own; the Morning points to his 365-day devotional book | His words: "remove all biblical verse of the day / bible info. I ordered a 365 devotional book… a good reminder to hit that first instead of being fed something different." The step only reminds him and remembers he read it. (A YouVersion link for any passage was started first, then dropped with this.) |
| 2026-12-12 | The prayer list is ever-going, with notes for the specifics | His words: "an ever going prayer list. Something that I add in prayers, and add notes for specifics." Every open prayer is always shown, in his order (no daily rotation); answered ones are kept as a record. |
| 2026-12-12 | The prayer list opens from Today, Talk and Head, not only the Morning | People ask for prayer at any time; "pray for Sarah's mom: surgery Friday" in Talk adds it with the specifics as its note. |
| 2026-12-12 | The circle is "prayed today"; the words open the prayer | The same pattern as tasks on Today: check on the left, details on the words. |
| 2026-12-12 | The bottom bar is gone; a side panel from the left holds the places and his rhythms | His ask: "instead of using the bottom bar, we do a side panel. Swipe to load into a side panel." His picks: left edge; Today, Head, Body (Money when on), then Morning, Prayer list, Plan your week, Bills, with Settings at the bottom. |
| 2026-12-12 | The swipe starts at the left edge only, and a menu button sits at the top left of every screen | Task rows swipe in the middle of the screen; a gesture alone is hard to find. On Body a thin edge strip catches the swipe over its frame. |
| 2026-12-12 | Talk floats at the bottom right on every screen | His pick: adding a thing stays one tap. Hidden while selecting tasks, in a flow, or with the keyboard up. |
| 2026-12-12 | Where he is in the panel: a filled row, bold words, a dark icon | Never color alone. |
| 2026-12-12 | Today's header is the menu, the date and the weather | Prayer list and Settings moved into the panel; less on the screen. |
| 2026-12-12 | Prayers are ordered by his hand: hold and move, or Move to the top | His words: "hold prayers and move them up in priority." The order is the priority; no separate priority field to manage. |
| 2026-12-12 | The app icon is his picture (birds on a wire at sunset), full-bleed | His ask. iOS rounds icons itself, so the file is a full square with the sky carried into the corners; the old round-bird glyph stays only as a small in-app mark. |
| 2026-12-13 | Plans said in Perch go to Google through the live runs (ADD HIS PLANS on Day brief + Slack, Calendar + Slack, Evening) | His yes ("Let's do this all!") to the review. Only his own plans, on his own calendar, no guests. |
| 2026-12-13 | Live calendar = his calendar's private iCal address, read by the Worker every 15 minutes (0010) | Free, no Google Cloud project, works any day (Saturdays too) and keeps working if a Claude run fails. The address lives only in the Courier Durable Object; the phone never gets it back. Only that calendar's rows change; Claude still copies the others and adds drive times (kept while place and time stay). A meeting already copied under another id (title + times) keeps its id: never two copies. An empty read never wipes the week. |
| 2026-12-13 | One-press dump = an iPhone Shortcut (Dictate Text → POST /api/dump with his capture key → Show Notification) | Captures without opening Perch (Todoist Ramble's idea, free). The key is kept hashed; a new key stops the old Shortcut. Perch takes waiting dumps on open and sorts them by itself. |
| 2026-12-13 | Close the day replaces Shutdown everywhere (buzz, Now card, Head, Talk) | One evening bookend to match the Morning: wins, still open, loose ends, tomorrow's one thing, "Day closed." Under two minutes. The old Shutdown flow stays in the code. |
| 2026-12-13 | Three rings (Open, One thing, Close) and a streak where a day off is rest | Reward for opening and closing the day (Duolingo/Apple rings). Rest days never break or add to the streak (his Monday). Shape, not color, shows done (red-green). |
| 2026-12-13 | Cut pass: extras hidden behind Settings → Coming later → Extras | Body, What now, Ramble, Plan my day, Weekly review, Process, Anytime, Someday and extra task fields; nothing deleted. A field he already set still shows. |
| 2026-12-13 | The icon's number counts only what needs him today | Invites, confirms, bills due, Slack/mail asks, a waiting dump. A number means something's waiting; none means clear. |
| 2026-12-14 | A list said in Talk goes straight to the dump, already sorting; a plan is one short line | His Dec 14 screenshot: a spoken to-do list was taken for a calendar plan ("breakfast" + "tomorrow"). The dump is "the bread and butter of this app" (his words). |
| 2026-12-14 | Dictation is fixed before sorting: Bible references by real chapter counts, write/Wright only before something written | "Wright first Corinthians 1013" must be "Write 1 Corinthians 10:13". Names, phone numbers and addresses are left alone unless it's clearly Scripture. |
| 2026-12-14 | The phone sorter is held to a generated corpus of 1,900 spoken lists | Bulletproof means every way he talks splits into the right things, every time, even when the AI can't answer. |
| 2026-12-15 | Date day: Monday or Tuesday, picked each Sunday in Plan your week; a reminder only, no set time | Their It's a date! gift box: pull a card, go do it. He picked "Pick it each Sunday", "No set time", "Nothing, just remind". If Sunday is skipped, Monday asks. |
| 2026-12-26 | The Morning's sunrise wears today's weather, drawn in the app (no photos, no new weather calls) | His words: "I want the image of the sun rising to imitate the weather for that day." The sun always rises; the weather decides what it rises into. Same code as the weather card, so the two never disagree. |
| 2026-12-26 | A task with a time buzzes at that time; times Perch picked by itself stay quiet | A reminder that doesn't remind breaks trust. Only a time he said is a promise; slots Perch fills are River blocks, not alarms. |
| 2026-12-26 | "Done with…" never makes a new thing to do | It checks off the match, asks when two fit, and counts it as a win when it wasn't on the list. Undo by voice covers a wrong guess. |
| 2026-12-26 | "Shutdown" is shown as Close the day at read time; his saved week isn't rewritten | One name everywhere, with no change to synced data. |
| 2026-12-26 | Safari's engine is part of testing (tests/webkit) | He uses an iPhone. Chrome alone can't show an iPhone-only bug. |
| 2026-12-26 | Facts, checklists, study plans and dates are each their own saved row; a fact in a dump is kept back from the sorting AI | One can't overwrite another, and they sync and back up like everything else. Door codes stay on his devices and his own cloud. |
| 2026-12-26 | A study plan is worked out again every day; the deadline is a task | A missed evening just moves along. When it won't fit, it says so early. |
| 2026-12-26 | The sync watch is the phone's own alarm: each good save sets one buzz two mornings out and takes back the last | No new helper, no change to Claude's runs, and it can only go off when saving has stopped. |
| 2026-12-26 | Two-way sync: the newer edit wins, row by row; rings, prayers and Body's logs are joined | Simple to reason about and it can't lose a day. A safety copy is kept on the device first, and with one device none of it runs. |
| 2026-12-26 | Perch waits (six seconds at most) for the other device's changes before laying out a day by itself | Otherwise a Mac waking up lays out the same day twice. |
| 2026-12-26 | Today shows three lines under the day at most, most pressing first | Less is more: ten kinds of line could stack up. |
| 2026-12-26 | Talk never moves or cancels a Google event; it says so and offers a reminder | His rule: "never my Google events". Plans he made in Perch that aren't on Google yet can be moved or canceled. |
| 2026-12-26 | The reward is a bird and his nest, and twigs are never taken away | His name, his icon, his family of three. A missed day costs nothing: no guilt, only more nest. |
| 2026-12-26 | The bird only says true things about his day, and never scolds | A cute lie gets old in a week. True and short stays useful. |
| 2026-12-26 | Swipe left is now tomorrow; delete is all the way left | Tomorrow is what he does most. Every swipe has an Undo. |
| 2026-12-26 | Sounds are off, and Talk is quiet, until he turns them on | He works in a church. |
| 2026-12-26 | The phone's own voice, not a cloud voice | Free, works with no signal, and his day never leaves the phone to be read. |
| 2026-12-26 | Photos now sync (each shrunk under 240 KB) | He'd snap it on the phone and want it on the Mac. Supabase's free space holds roughly 2,000. |
| 2026-12-26 | Job totals: nearest quarter hour, his $50 rate, both his to change; Perch never texts by itself | He looks at the words and presses send. |
| 2026-12-26 | The bird is a mountain bluebird, drawn from the real one | It's Idaho's state bird, it really does sit on wires, and blue is the color he sees best. The app icon stays his own picture. |
| 2026-12-26 | He's drawn in code, not a picture file | Sharp at any size, right in light and dark, every part can move, and nothing to download. |
| 2026-12-27 | Money comes to him in the Morning, on Today and in Close the day; the Money screen is for a deeper look | "Optimize our finances through our daily setting." A place to go is a chore; a line in the day isn't. |
| 2026-12-27 | The number to live on starts from the bank's real balance, not from the budget | It stays true when nothing is sorted, and it's what stops an overdraft. The budget still says where money goes. |
| 2026-12-27 | Perch offers the fresh start only after he's closed four of seven days | His rule: scheduling first, until it's healthy. The switch in Settings works any time. |
| 2026-12-27 | Older purchases stop asking after a fresh start | A backlog from November would end it on the first night. |
| 2026-12-28 | Crisp became Soft: same colors, type and layout; no outlines, no capitals, more room | "I really enjoy the soft flow apps… streamline… airy." He picked Crisp on Dec 11 for its bold type and one strong blue, and both stay. |
| 2026-12-28 | One place makes everything leave softly, instead of each screen doing it | 25 sheets and flows, and every new one gets it for free. |
| 2026-12-28 | The main button is blue in both looks | A black slab by day and a white one by night were the heaviest things on the page. |
| 2026-12-28 | An empty page in a flow isn't shown | Closing the day should take less time on a good day. |
| 2026-12-29 | A heads up buzzes at 7 and 1 day only; 30 and 14 are just said in the Morning | Four buzzes for one thing is nagging. |
| 2026-12-29 | The low-balance warning keeps quiet about near misses | $20 short ten days out is a guess. A warning he learns to ignore is worse than none. |
| 2026-12-29 | A plan over family time is made first, then questioned | He said it, so it's his call. Perch says what it costs. |
| 2026-12-29 | The Morning is not a ring, and there is no streak | Time with God isn't a score, and a broken streak is a reason to quit. |
| 2026-12-29 | Snowball by default, avalanche one tap away with the difference in dollars | He drops things without early wins. The toggle shows only when the two really differ. |
| 2026-12-29 | The payoff day assumes the usual payment, spread over the month; only an extra moves it | Otherwise the date would drift a day every day and every payment would look like a win. |
| 2026-12-29 | No made-up balances; an unknown rate uses the national average and says so | A guess that looks like a fact is worse than a blank. |
| 2026-12-29 | Job splits are in whole dollars, taxes rounded up, 25% to start | Nobody transfers $123.75. The percent is his to change. |
| 2026-12-29 | "Put $20 on the card" is spending, not a payment | The other reading would shrink a debt he just grew. |
| 2026-12-29 | Bird Budgeting is off: both scheduled tasks stopped, its button and its comparison row are out of Perch | "Turn off all bird budgeting." What it taught Perch (envelopes, store rules, history) stays, and its own data is untouched. |
| 2026-12-29 | Perch never talks in the phone's own voice. One natural voice from Cloudflare, or silence | "I really really hate all the voices that sound super robotic." This undoes Dec 26's choice; only a few words at a time leave the phone, and only when he asks to hear them. |
| 2026-12-29 | The phone sorts the dump; the AI only double-checks a row that reads wrong, and never touches a time | It once let a 6:30 AM meeting land at night. The phone is instant, works with no signal, and can be tested. |
| 2026-12-29 | A time that could be morning or night shows the other one, a tap away | A guess he can see is fine. A quiet wrong one isn't. |
| 2026-12-29 | A thing goes into a project only when he names the project | A chore hidden in a client's project is worse than one with no home. |
| 2026-12-29 | Said again, the one he has changes; one with a time still ahead gets a second | "Call Dave tomorrow at 2" is the same call. "Take my pills at noon" isn't the 8 o'clock one. |
| 2026-12-29 | A list of days goes forward | "Monday and Wednesday", said on a Tuesday, isn't tomorrow. |
| 2026-12-29 | "Office Closed" is asked about, once, never done by itself | He may be the one who works when the office is closed. |
| 2026-12-30 | Only what is real lands on his day by itself. Devotional, study, the gym and winding down wait for a yes | "Design it about what I'm actually doing." A plan he never follows teaches him to ignore the page. |
| 2026-12-30 | Fixed things have a clock; everything else is a piece with no clock | "Stop being so locked into things." A piece whose stretch goes by is loose again, never late. |
| 2026-12-30 | An extra he passes on for two weeks stops asking; the gym starts resting | Asking about the same thing every night is nagging. It waits under the three dots. |
| 2026-12-30 | Hold to carry, flick to finish or put off, tap for everything | One gesture each, and a tap can do all of it, so nothing hides behind a gesture. |
| 2026-12-30 | A handyman job on a church day stays loose when he taps "Lay it out" | It has no place of its own that day. He says where. |
| 2026-12-30 | The day brief takes the morning buzz's time as well as its place | He starts at 6; a 5 AM buzz is an alarm he didn't set. The scheduled task itself didn't change. |
| 2026-12-30 | A bill due today is a loose piece, not a 7:30 AM block | He pays it when today suits. At 7:45 it used to be gone. |
| 2026-12-30 | One line that needs him at a time on Today, the rest behind "2 more" | Three cards in a row read as a wall at 6 AM. |
| 2026-12-30 | The morning buzz opens Today, not the Morning's first page | He wants to look his day over and move things. The Morning is one tap from there. |
| 2026-12-31 | Abby's side of Money is a Google Sheet with graphs that Perch fills every morning | His pick over Perch on her phone. She already budgets in Sheets, and she can leave her questions right there. |
| 2026-12-31 | Abby's sheet asks Perch for its numbers with a small script inside it, instead of Claude filling it each morning | Fresh within the hour, not once a day. No phone open, no scheduled task to change, and her question reaches him in seconds. |
| 2026-12-31 | The phone sends the helper a small kit; the helper does the sums beside the bank's copy | No database step. The sheet's key opens only the sheet's numbers: it can't reach the bank or change the budget. |
| 2026-12-31 | What the sheet looks like comes from Perch, not from the pasted script | He pastes once. A new layout or graph needs a push, never a new paste. |
| 2026-12-31 | Leftovers are worked out each time, never saved | A purchase sorted late changes last month. A saved leftover would be wrong from then on. |
| 2026-12-31 | A bucket that went over starts the next month clean | Starting February in the hole is how people quit. "Cover it from" settles it in the month it happened. |
| 2026-12-31 | A split purchase keeps its biggest bucket as the main one | An older Perch on another device still counts it somewhere sensible instead of losing it. |
| 2026-12-31 | A number he sets comes back next month as his | He decided it once. Perch suggests only the ones he left alone. |
| 2026-12-31 | Starting a month on one device turns Money on everywhere he's signed in | The sheet is set up on the computer. A switch he'd have to find twice is a step he'd miss. |
| 2026-12-31 | Sunday's money page compares with the week before only when it's less | It's for the two of them to look at together. Not a scolding. |
| 2027-01-01 | A bill is paid by a payment matched to its own due day, not by "something left its bucket this month" (Claude, from the audit) | The old rule was wrong whenever a payment crossed a month, two bills shared a bucket, or a bucket held anything but the bill. |
| 2027-01-01 | The matching looks at the 100 days before a payment and the 35 after, and Abby's sheet reads 165 days back | The phone has years of purchases and the helper only what the kit asks for. Looking at the same stretch is what keeps the two equal. |
| 2027-01-01 | When it can't tell, a bill counts as not paid | A false alarm is one tap. A missed bill is a late fee. |
| 2027-01-01 | A late bill counts against "to live on" until it's paid, back to the first of last month | It still has to leave the bank. Further back than that, he knows something Perch doesn't. |
| 2027-01-01 | A balance is as old as Plaid's last visit to the bank, not as Perch's last question | Plaid answers from a saved copy. /item/get says how old it is, and it's free. |
| 2027-01-01 | The helper tries an alert again for as long as it's still worth sending (a rest timer two minutes, a bill all day) | One hiccup at 8:00 used to lose the alert for good. It keeps a list of what it sent, so nothing comes twice. |
| 2027-01-01 | Bills are planned five weeks ahead each time | The alerts shouldn't depend on him opening Perch. |
| 2027-01-01 | A new month isn't written until this device has heard from the others | The newest copy wins, so a second device's guess could replace the month he set. |
| 2027-01-01 | A late bill stays on Today until it's paid or he taps Paid (he was asked; "do all upgrades") | It used to leave after a week, which looked the same as being paid. |
| 2027-01-01 | Moving one purchase to another bucket leaves the older ones where they are (he was asked; "do all upgrades") | One tap used to rewrite last month. New ones from that store still follow. |
| 2027-01-01 | A paid mark keeps its due day when the bill comes twice a month (he was asked; "do all upgrades") | One mark a month couldn't tell two tithes apart. One added field; no database step, and an older Perch still reads it. |
| 2027-01-01 | One buzz when the bank wants a sign-in, from the helper (he was asked; "do all upgrades") | Until he signs in, every money warning is quiet, and nothing else would tell him. |

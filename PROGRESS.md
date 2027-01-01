# Progress

Start every session with ROADMAP.md (the plan and its log); end it by updating that log.

## Money audit · Jan 1, 2027 (cloud), ready to push
His words: "Audit and fix the financial side of my app, Perch… it should warn me about bills and money problems before they happen. A wrong number or a missed alert is the worst kind of failure." The report, with every bug, how to see it and where it was: https://claude.ai/artifact/7JBEapqfE9tmEb4fosrJQF

- [x] **Which payment paid which bill** (money-core.js `billBook`). It went by calendar month and bucket, so rent paid on the 31st was due again on the 1st, and a co-pay paid the dental plan. Now each payment is matched to one due day by amount, day and place: two bills at once, one bill in halves, a card he always overpays, a payment the bank sent back, a store with a yearly fee, a price that changed.
- [x] **One number to live on**, the same in Today, Money, Talk, the alerts and Abby's sheet. A check that lands early or comes in bigger counts once. A late bill keeps counting until it's paid (back to the first of last month).
- [x] **Alerts that aren't lost.** Tried again when the push service hiccups, kept when the phone's address changes, waiting for a phone that's off, one of their own for each bill, planned five weeks ahead, called off the moment he taps Paid. Buzz off and on plans them all again.
- [x] **Old bank numbers say so.** The helper asks Plaid when it last reached the bank (`bank_at`), a pull that failed isn't "just now", and Today, Money, Talk and the low-balance page say "Sign in to your bank again" or "No bank update since Jan 7". The bank is asked first when he opens Perch, not last.
- [x] **Edits that stick.** A save that fails says so (src/lib/saves.ts). Undo puts back everything it touched (a bucket, a card, "moved to cards"). A bill that moves to another bucket takes its payments along. A second device waits to hear from the first before it writes a new month.
- [x] **Four things he was asked** (the report, "Your call"). He wrote "do all upgrades" (Jan 1), taken as a yes to all four of Claude's picks. A late bill stays on Today until it's paid or he says so, and it's the same list in the line, the sheet, the badge, the Morning and Talk (budget.ts `openBills`). Moving one purchase moves only that one; the ones with no bucket yet and new ones go by the new rule (`sortPurchase`). A paid mark on a bill that comes twice a month carries its due day (`due`, one added field; marks from before go to the nearest due day). One buzz when the bank wants him to sign in again (worker/index.ts `tellLogin`), and one more only if it breaks again.
- **The measuring stick**: tests/fixtures/fake-month.py works out a made-up January apart from Perch. tests/fake-month.test.ts lives it through the code, tests/e2e/fake-month.e2e.cjs reads it off the screens, tests/e2e/live-month.e2e.cjs lives it by tapping. tests/which-payment.test.ts: 600 homes where the answers are known. tests/money-audit.test.ts: the bugs by their number; 49 of its 53 tests fail on the version before (git tag `before-money-fixes`), the other four keep what already worked. Every one of the 38 has a check somewhere that fails on that version: the helper's in push-helper and bank-helper, the ones on a screen in the money-audit walk, two devices in twoway, the bank first in bank.
- Before the fixes the fake month was wrong on 32 of 37 mornings and lost 9 of 25 alerts. After: none and none. Of 9,000 bills in tidy made-up homes, 527 were called wrong before, 0 after.
- Checks: 1,743 unit tests (Pacific and UTC), every browser walk (59, three new), Safari's engine (111 checks), a crawl of 440 screens with random taps, the database steps, and the helper run for real (129 checks).
- **Updated in place**, from the version that's live (975e2ce) to this one, mid-January of the fake month: his phone kept what he'd done and was right every morning after, 19 alerts of 19 (live-month.e2e.cjs with OLD and NEW); the helper kept the bank link, his phone's address and the alerts it had planned. Run it before a push that touches money. No database step. No change to the scheduled tasks.
- Left alone on purpose: an alert planned the night before can buzz for a bill that cleared overnight if Perch stays closed until 8 (a false alarm beats a missed one); a paycheck that never lands still counts in the month's "In"; two devices changing one month in the same minute, the later one wins.
- Honest: still made-up money. His real bank, his lock screen and Abby's real sheet can't be reached from here. For the first week, look at the bank next to "to live on".

## Money for two · Dec 31 (cloud), ready to push
His words: "My wife is ready to attempt budgetting. How close are we to finalizing money?" Then: "build an updating spreadsheet with graphs on google drive for my wife to look at and question. Then Perch will update it daily in the morning to indicate our buckets." Then: "lets go ahead and accomplish some roadmap items."

- [x] **Buckets he can change** (src/ui/BucketForm.tsx, budget.ts): add, rename, move to another group, put away, bring back. Not while a bill is paid from it. One that went over has "Cover it from". The word is "bucket" everywhere now.
- [x] **By voice** (src/lib/bucket-words.ts): "Move $40 from dining to groceries", "Cover dining from groceries", "Add $50 to groceries", "Add a bucket for the dog, $45", "Set groceries to 650". In a dump too. Always with Undo, and never more than a bucket has. Strict on purpose: "a bucket for the leak", "a bucket list" and "change gym to 630" stay what they were.
- [x] **One purchase in several buckets** (SortCard "Split it"): $60 groceries, $24.20 household. The parts sit on the sort row (`parts`), and `placeAll` turns them into lines, so every sum just works.
- [x] **Leftovers that wait** (a switch on each bucket). Worked out live since the fresh start, never saved. A month that went over starts clean. Money waiting comes off "to live on".
- [x] **Numbers he sets are his again next month** ("yours"). The rest is still suggested.
- [x] **Abby's sheet** (src/lib/sheet*.ts, worker/sheet.ts, sheet/perch-sheet.js, src/screens/AbbySheet.tsx). Settings → Abby's sheet gives one script to paste into a blank Google Sheet, once. It builds its own tabs (Buckets, Bills, Purchases, Graphs) and asks Perch for the numbers every hour and whenever it's opened. The phone leaves a small kit with the helper after each budget change; the helper does the sums beside the bank's copy, with no phone open. What she types in the blue column buzzes his phone ("Abby asks", held until 7 AM at night), waits on Today and Money, and his answer lands next to her question. The key in the sheet opens only the sheet: no bank, no budget changes. A new layout never needs a new paste.
- [x] **Sunday's money page** in Plan your week (src/screens/MoneyWeek.tsx, src/lib/week-money.ts): what last week took, this week's bills and payday, what's worth a look, and "Text Abby". It only compares when the news is good.
- [x] **Every month** (Money, at the bottom; src/lib/subs.ts): what goes out by itself, found in the bank's list, and what went up.
- [x] **Money comes on by itself on his other devices** once a month has begun on one of them (focus.ts `moneyFollows`), so the sheet's set-up is there on his computer. Turned off on one, it stays off on that one.
- Turn it on: push. On the phone: Settings → Coming later → Money, then Start January. On the computer: Money → Abby's sheet. **No database step.**
- Checks: 1,674 unit tests (Pacific and UTC), every browser walk (57, four new), three more sizes for the new screens, a crawl of every screen with random taps, Safari's engine (111 checks, 15 new), and the helper run for real (112 checks: a question typed on the sheet buzzed a phone). The script is type-checked against Google's own list and run in a strict stand-in for Google Sheets.
- Honest: **the script has never run in a real Google Sheet, and Money has never seen his real numbers.** January is the shakedown. If Google blocks the script on his account, Claude's morning run can fill the sheet instead (that changes a scheduled task: ask first).
- Fixed on the way: anything opened from inside the Morning, Close the day or Plan your week ("2 invites to answer") opened behind the page, so the tap did nothing; "Next" ran off the side on a small phone (tests/e2e/feet.e2e.cjs measures every page now); an empty "Give your tasks a day" page; "1 meetings".

## Today is an open hand · Dec 30 (cloud), pushed Dec 31
His words: "The layout of today is so strange? And doesn't make sense. Also remember I haven't worked out since we started this. So how can we design it about what I'm actually doing? And allowing the fluff to be accepted the night before?" Then: "in the morning I want to be able to review my day, and make changes to where I see fit. I begin my day around 6am now. So stop being so locked into things, and treat my day like an open hand with opportunity, and the pieces all spread around."

- [x] Only what's real lands by itself: his calendar, work, the drives, home, handyman days, and what he made weekly. Devotional, study, the gym and winding down are **extras**: they wait for a yes (src/lib/extras.ts). One he never picks stops asking after two weeks. The gym starts resting.
- [x] A day is a few fixed things with open time between them (src/lib/shape.ts). Everything else is a **piece** with no clock (src/lib/pieces.ts): it sits in a stretch ("Before work", "At work", "Tonight") or under Anytime. One whose stretch goes by isn't late, it's just loose again. A block has `loose` ("in", "any", or a clock) and `auto`; both ride the sync as they are, no migration.
- [x] Today, top to bottom, always the same: the bird, where he is ("Open until 7:40"), at most one thing that needs him ("2 more" holds the rest), the day, his pieces, tomorrow (src/screens/Board.tsx, Today.tsx). Nothing is said twice.
- [x] Moving a piece: hold it and carry it to any stretch, Anytime or Tomorrow; flick right for done, left for tomorrow (src/ui/pickup.ts); or tap it and pick a place (PieceSheet.tsx). "Lay it out" puts each one where it belongs. Tap open time to put something in it. One Undo, always.
- [x] The night before: Close the day's last page is tomorrow, with "Want any of these?" From seven on, tomorrow is on Today too.
- [x] The Morning ends on "Your day", the same board, to look over and change. Then his one thing.
- [x] His day starts at 6:00 (Settings, or "I start my day at 6:30 now"). The buzz, the day brief and the open time follow it. The brief is still written early; Perch holds it until then (worker/brief-time.ts). Both buzzes open Today, to look the day over; "Start your morning" is at the top of it.
- [x] Talk and the dump know it (extra-words.ts, extra-acts.ts): "add study tomorrow night", "gym every Thursday at 6", "no devotional tomorrow", "put the filters before work", "lay out my day", "what extras can I add?" Skipping what isn't on says so, and nothing pings him.
- [x] Once, on the first open: routine blocks he never touched come off today and later. Anything he ticked, moved or timed himself stays.
- A practice copy to try before the push, on a made-up Wednesday with four moments to jump to: https://claude.ai/artifact/5nRKuJTfU33UWStymHPAKh (scripts/practice/build.sh makes it).
- Checks: 1,583 unit tests (Pacific and UTC), every browser walk (one new, 44 checks, with real finger gestures), nine device sizes in both looks, a crawl of 440 screens with random taps, Safari's engine (96 checks), and the helper run for real (63 checks). tests/names.test.ts keeps Today's class names off other screens (they had leaked: Money's "Not spending" couldn't be tapped).
- Fixed on the way: a drive moved earlier for a huddle, and the top still said the old time; two headings while a dump is sorted; a bill due today sat at 7:30 AM and was gone by 7:45 (it's a loose piece now); a meeting's name was chopped at 48 letters, in the middle of a word (whole now, it wraps); "Open until 6:30" at six in the morning, when it meant tonight (it says PM); the sleeping bird covered his own nest.

## Heard right · Dec 29, evening (cloud), pushed Dec 31
His words: "I say that I have something at 6:30 in the morning at automatically pinned it to p.m… dial in the brain dump feature… take as much time to fix this." And: the date box picks a day by itself; "I really really hate all the voices that sound super robotic."

- [x] Times and days the way he says them (src/lib/hear.ts, when.ts). 6:30 in the morning is 6:30 AM. When he doesn't say which half of the day and it could be either, the card shows it with the other one a tap away.
- [x] The day and time boxes wait for him (src/ui/DayPicker.tsx). Opening one changes nothing; a day he taps is saved, closing it isn't.
- [x] The phone's robot voice is gone everywhere. Read aloud uses one natural voice from Cloudflare (free, 2,400 letters a day) or stays quiet.
- [x] The dump is sorted on the phone, at once, with no signal. The AI only takes a second look at a row that reads wrong, and never changes a time.
- [x] What Perch can simply do, it does (src/lib/dump-do.ts): "I'm off Friday", "skip the gym", "paid Chase", "Dad's birthday is March 3rd". They're listed under "Perch will do" before he taps Put away. Prayers go on his prayer list, the why in the notes with the date.
- [x] Dumps sent over from Talk now see his lists. They used to sort themselves before the lists had loaded, as if he had no projects.
- [x] A project gets a thing only when he names it (matchHome). "Wash the truck" used to land in "Truck bed build", and the rest of the sentence went along.
- [x] Never two of the same (src/head/same.ts). Said again with a day, the one he has moves. Already on his calendar, his groceries or his prayer list: left out, and it says so.
- [x] One thing on two days is two: "staff meeting Monday and Wednesday at 9". It was one, named "Staff meeting and Wednesday".
- [x] A task and its block on Today are one thing (river-bridge.ts blockFollows). Moved, retimed, finished or deleted, the other follows, and its buzz too.
- [x] "Skip the gym" is the warm-up, the lift and the cool-down. Days further on work too: "skip study Friday".
- [x] "Office Closed" on his calendar while his week says Work: Perch asks once.
- [x] Things for a later day aren't offered in "Free time" today.
- Checks: 1,425 unit tests (Pacific and UTC), every browser walk (54, with a new one for a dump with his lists around it), Safari's engine (91 checks). Hand-read sets: 240 real-style dumps, 170 messy ones, 30 new ones with a full list around them (tests/*-dumps.txt); 4,000 spoken plans and 4,500 made-up dumps; every Talk command said inside a list.
- Honest: on dumps it had never seen, about four rows in five were right before mending. The review page is still worth a look before Put away.
- Can't be checked from here: how the new voice sounds, and the AI's second look (both need his sign-in).
- Small things left: "every morning that week" repeats with no end; "let me know when it's going to snow" is cut short; a few sentences with "if I'm free" come out odd.

## The top five from the review · Dec 29, pushed (79a623c)
His words: "Let's build the top 5 next." The why and the sketches: https://claude.ai/artifact/PEmr1DfAQLaD1DXdNDHN7L

- [x] 1. Heads up (src/lib/headsup.ts, ahead.ts, src/screens/Ahead.tsx). Anything with a date speaks up 30, 14, 7 and 1 day before, in the Morning and one line on Today; it buzzes only at 7 and 1. "Coming up" holds the next 30 days. A window ("opens May 1, closes June 5") counts from the day it opens. Six dates offered once, none ticked for him (IRS January 15, Idaho draws; Montana and Utah are 2026's dates, marked "Check 2027"). The live calendar now reads five weeks (**0010 changed again: paste the newest**).
- [x] 2. Low balance (src/lib/low.ts, src/screens/Low.tsx). The first day the bank would run short before payday, why, and one thing to do. It speaks only when bills alone cause it, or the gap is big; a near miss stays quiet. Needs Money on and a fresh balance.
- [x] 3. Protected time (src/lib/guard.ts). A plan that lands on family time or the morning is still made, then: "Keep it?" with another time or keep both. Invites and Plan your week say it too. "Block off Friday night for Abby." Two rings (One thing, Close), no streak; a missed morning is met with "Nothing to catch up on."
- [x] 4. One debt plan (src/lib/debt.ts, debt-acts.ts, src/screens/Debt.tsx). "Cards gone by April 2028." Smallest first or highest rate first, what $25 more would do, "I paid $300 on the Visa" (the usual payment is "right on track", an extra moves the date), and once a month one question: "What's the Visa balance?" A linked bank card fills itself in. No rate yet: the usual 22%, and it says so. Loans sit apart, with the forgiveness check first. A want over $100 also says what it would do on the cards. Reached from Money, Bills and Talk. **Starts empty: he hasn't given his balances.**
- [x] 5. Job money (src/lib/job-money.ts, src/screens/JobMoney.tsx). "Quote the Smith job: 6 hours and $80 in materials" writes the text; "Smith said yes" makes it a job and asks which day; the invoice gets a number (1001 up); paid means "Hold $75 for taxes. Then $135 to cards, $45 to savings, $45 to hunting", set once, ticked off when he's moved it (the cards' share comes off the card). Pots with a goal, what he's made, the next tax day. A quiet quote is asked about after three days, an unpaid job after a week. Perch never moves money.
- Checks: 1,231 unit tests (Pacific and UTC), every browser walk, Safari's engine, the database steps, and a crawl of every screen including 15 new ones with long names and big numbers. New walks: headsup, guard, debt, jobmoney.
- Fixed on the way: "by January 8" became a task for that day instead of due; repeating tasks buzzed once; Talk's button said "Claude answered" when it was Perch.

## Soft · Dec 28 (cloud), pushed
His words: "Let's make this flowey! I really enjoy the soft flow apps. Things that feel streamline and are designed to be airy."

- [x] Movement (src/lib/flow.ts): whatever leaves eases out. Sheets slide away, flows and toasts fade, a dragged sheet leaves from where his finger let go. A flow's pages slide on and back while its frame stays still. The next tap works right away. Off when the iPhone asks for less motion.
- [x] Lists settle: a finished task leaves and the rest close the gap (useGlide).
- [x] One scale (tokens.css, soft.css): nine text sizes (was 31), four corners (was 36), three weights, one side margin. tests/scale.test.ts keeps it there.
- [x] Fills instead of outlines, sentence case instead of CAPITALS, more room between things. Day: a breath off white, and the hard black became midnight blue. Night unchanged, minus the outlines.
- [x] One loud button a screen, blue in both looks. Talk is quiet now and what scrolls past it fades out.
- [x] Today: what wants him sits in one soft card, in the same three columns as the rows above. Three rows ahead instead of four.
- [x] Flows: the next thing is always at the foot, one button at a time. Sort and Place moved there.
- [x] Close the day opens on the Morning's hills at dusk, with the bird on the wire. "Still open" and "Loose ends" are there only when something is in them: three pages on a clear night, down from five.
- [x] Important is a row like the others in a task. Heads-up cards at night are midnight with an amber edge. "River" is gone from the words he reads.
- [x] "Start the Smith job, deck repair" starts the clock and names the job.
- Fixed on the way: day names in Ahead were centered; time and date fields ran past the edge on the smallest phone; Undo was hard to read on the toast by day. The old bottom bar's leftover styles are gone.

## Money in the day · Dec 27 (cloud), built, switched off, pushed
His words: "Yes, I want to optimize our finances through our daily setting."

- [x] One number to live on, the same everywhere (money-core payPeriod, src/lib/money-words.ts): what the bank really has, less the bills still to come, less what the next check can't cover, until payday. Right even when nothing is sorted. No bank balance in the last 36 hours: the paycheck's own math. A payment that's surely a bill counts once while it waits to be placed.
- [x] Today: one line, "$233 till Jan 8 · $21 a day". Short is said in words. (src/screens/MoneyDay.tsx)
- [x] Payday: a card in the Morning, one buzz at 8, and it points out a month's third paycheck. A bill the bank can't cover yet says so in its own buzz.
- [x] Close the day: a money page, only when something was bought. The few the rules couldn't place, best guess first, one tap each, eight a night at most (src/ui/SortCard.tsx, budget.ts tonight()).
- [x] Fresh start: January is planned from his bills and usual spending; older purchases stay put and stop asking. Undo. Perch offers it on Today at the turn of a month, once he's closed four of the last seven days. Or Settings → Coming later → Money.
- [x] Talk: "how much do we have till payday?", "how much is left for groceries?", "what's in the bank?", "what did we spend at Costco?", "when is payday?", "open the budget". "Read me my day" says payday and today's bills.
- Fixed on the way: a bill whose payment was in the bank but not placed was called late; an extra payoff he made wasn't counted as spent; a bill that cost more than expected was counted at the old amount.
- Not testable here: his real numbers (all tests use made-up ones), a real payday landing.

## A real bird · Dec 26, evening (cloud), pushed
His words: "Could we design the bird to be legit? Making it not just with Claude shapes but very design friendly?"

- [x] He's a mountain bluebird now, Idaho's state bird, the one that sits on wires. Drawn feather by feather (src/ui/feathers.ts, Bird.tsx): blue on top, white below, rows of wing feathers, a slim tail, feet that hold the wire. She's gray with blue wings; the little one is a spotted fledgling.
- [x] Every outfit redrawn to fit his head (BirdWear.tsx). The hard hat stays home on Date day.
- [x] The nest and what he brings home redrawn to match (Nest.tsx): real twigs, a dark hollow, and he sits in it. Falling feathers are his own.
- [x] He moves like a bird: flies in and lands, snaps his head round, flicks his tail, faces the other way, fluffs up, and his bill moves when he talks. At night he sleeps with his bill tucked in his back.
- [x] Costs nothing you can feel: Today opens just as fast with him as without (measured, slowed-down phone).
- [x] He fidgets while Anthony is around, then sits still, so a page left open on the Mac costs next to nothing.
- Fixed on the way: leaving Perch in a Safari tab the moment it opened could lock its storage, so the next Perch couldn't save (src/lib/leave.ts; the home-screen app was never at risk). Plan your week sometimes skipped the Last week page. His wins and Out loud could slide 4 px sideways. "Start a job" broke mid-word on the smallest phone.

## The fun of it · Dec 26, later (cloud), pushed
His words: "We can build for a solid 4 days before I push. So no activity only building! I want this to be dinamite and so fun to work with."

Built:
- [x] The bird on the wire (src/ui/Wire.tsx, Bird.tsx, src/lib/birdlife.ts): the three birds of his icon, alive on Today. The wire is the day. He dresses for the block and the weather, the family lands when he's home, two and a heart on Date day, asleep at night. Tap him: he says something true. Every closed day is a twig in his nest; things come home at 3, 7, 14… 365. Settings → Look turns him off.
- [x] He flies home with the twig at the end of Close the day.
- [x] Your wins (src/screens/Wins.tsx, src/lib/records.ts): the nest, the month, best run, biggest day. From the nest, the rings, or "my wins". Closed days are now kept two years (were 90 days).
- [x] Feel (src/ui/SwipeRow.tsx, Tap.tsx, src/lib/joy.ts, sparkle.ts, sound.ts): swipe right done, left tomorrow, far left delete, each with Undo. A tick you can feel on iPhone (its own switch, laid over the check). Sparkles; feathers when all three rings close. Chirps, off until he turns them on.
- [x] Out loud (src/lib/speak.ts, brief.ts, src/screens/Brief.tsx): "read me my day", "read me tomorrow", a button in the Morning, ?open=brief for a Siri shortcut. The speaker in Talk makes it answer out loud.
- [x] Photos (src/ui/Photos.tsx): a camera in Talk and in Remembered. The picture comes back with the answer. "Fix this" with a photo is a task with the photo on it. Photos now go to his cloud and his other device.
- [x] Job cards (src/lib/jobs.ts, src/screens/Jobs.tsx): clock, materials, photos, one price or hourly (nearest quarter hour), a text ready to send, who hasn't paid.
- [x] A timer that counts down on Today (src/lib/timer.ts). "Text Abby my week" (src/lib/share-week.ts). Jokes.

Tested: 1,004 unit tests (Pacific, UTC, Safari's JavaScript), 321 everyday phrases said and undone for real, all 42 screen test files on Chrome, 69 checks in Safari's engine, two devices sharing a pretend cloud (photos too). Opens about 6% slower than before (measured, slowed-down phone).
Not testable here: a real iPhone's voice, its tick, its camera, a real text.

## Perch remembers, and the rest of Next · Dec 26 night (cloud), pushed
His words: "Start on perch remembers. Just keep building and building. It will be some time before I can push and test. So let's take this time and bulletproof this thing!"

Built:
- [x] X1 Perch remembers (src/lib/remember.ts, src/screens/Remembered.tsx): "remember the PF furnace filter is 20x25x4", then ask. Codes are shown covered in the list. Passwords and card numbers are refused.
- [x] X2 Checklists (src/lib/lists.ts, src/screens/Lists.tsx): come up when the shift starts or an hour before it ends, start fresh each time, count as a win.
- [x] X4 Study planner (src/lib/study.ts, src/screens/Study.tsx): a due date and hours become evenings, worked out again every day. "Block 2 hours Friday for the paper" too.
- [x] X5 Dates to remember (src/lib/dates.ts): a week ahead and on the day, on Today, in the Morning and as a buzz. Last week (src/lib/lookback.ts, src/screens/LookBack.tsx): the first page of Plan your week; what was moved three times gets decided.
- [x] X6 Sync watch (syncWatch in src/lib/buzz.ts): one buzz two mornings after the last good save.
- [x] X7 Two-way sync (src/lib/twoway.ts, pullOthers in src/lib/sync.ts, marks.ts, device.ts, safety.ts): only when a second device is in use. Settings shows "Also on". A safety copy is kept first (Settings → Your data).
- [x] Today: three lines at most, then "2 more".
- [x] Talk (src/lib/more-words.ts, more-acts.ts): move a task to a day, "my 3 o'clock to 4", got back to me, sent the quote, cancel a plan, didn't finish, I'm done, off work, grocery list, timers, hours this week, dark mode, open bills or settings.

Tested: 895 unit tests (Pacific, UTC, and Safari's JavaScript engine), 282 everyday phrases frozen in tests/everyday.txt and each said and undone for real, two pretend devices over 1,500 random rounds, all 38 screen test files on Chrome, two browsers sharing one pretend cloud, the day in Safari's engine at 9 sizes and with no signal, every database step.
Not testable here: a real iPhone, a real buzz, his real Google calendar, two real devices on the real Supabase, Firefox.

## Tested on every platform, and what that turned up · Dec 26 (cloud), pushed
His words: "What else should we build before this push. Please run test on all platforms to insure it is properly working. Then brainstorm all activity to insure this is a fundamental app for productivity and efficiency."

Found and fixed:
- [x] The rings never filled (a style name left over from a rename: `.ring.on` for `.rg.on`). Everywhere, since Dec 13. The test only checked the label; now it checks the color.
- [x] "Remind me at 5 to…" made a task and never buzzed. A task with a time now buzzes at that time (taskBuzzes, syncTaskBuzz in src/lib/buzz.ts; Settings → Buzz → Reminders, on by default; the soonest 20 of the next 7 days; taken back when it's done or moved). "In 20 minutes", "when I get to work / home / off work" (from his River), "every Monday". A day with no clock time gets 9:00 (morning 8:00, afternoon 1:00, evening 7:00). Buzz off: it says so.
- [x] Said 118 everyday things to Talk. "Done with…", "undo that", "close the day", "start my morning" became new tasks; "what did I get done?" answered with what's ahead. Now: check off (asks which when two fit; not on the list = a win for tonight), undo, open Close the day / Morning / the dump, everything to tomorrow, my one thing is…, this week, what I got done, the weather, "my paper is due January 9".
- [x] "Tomorrow" and "today" in Talk left his tasks out. Now: "4 to do: …".
- [x] "Chris owes me a quote by Friday" / "waiting on tile from Home Depot": kept, and brought back on the day in Close the day's loose ends (Text · Later · Got it) and on the icon's number.
- [x] "Every Monday at 6 pm" started today, not Monday (src/head/ranges.ts repeatStart).
- [x] The helper dropped the next buzzes first when more than 40 were planned; it keeps the soonest 80 (worker/index.ts).
- [x] "Shutdown" still showed on Today, in Talk and Settings: Close the day everywhere (shown by name; his saved week isn't touched).
- [x] Smallest iPhone: the big title split a word; the weather button was too small to tap.

Checked:
- [x] Safari's own engine (WebKitGTK 2.52, tests/webkit/run.sh): the whole day (31), seven Apple sizes × ten screens (9), no signal (5). Every logic test on Safari's JavaScript engine (Bun): 432.
- [x] Chrome: nine devices × light/dark × ten screens (tests/e2e/devices.e2e.cjs), talk-do.e2e on phone, Android and Mac sizes, all 33 screen files (tests/e2e/run-all.sh).
- [x] The helper for real (wrangler): courier 34, push 28, bank 30. Database 0001 to 0010 in order, 0010 twice (tests/sql/run.sh). Claude's runs: Day brief, Calendar + Slack and Weekly prep all succeeded on their last run.
- Not checked here: a real iPhone, a real buzz landing on it, his real calendar feed, Firefox.

## The sunrise wears today's weather · Dec 26 (cloud), pushed
His words: "Let's continue with everything we had. But on the morning screen I want the image of the sun rising to imitate the weather for that day."

- [x] src/ui/Sky.tsx: the sun comes up behind the hills and pines into today's weather. Clear, partly cloudy, cloudy, fog, drizzle, rain (light to downpour), freezing rain (drops and ice), snow (light to heavy, white hills), storms (a bolt, one soft flash every 7 s). Freezing days frost the hills; 88° and up warms the sky. Night and day looks. Shapes carry it, never color alone.
- [x] skyOf / skyKind (src/lib/morning.ts): same day code as the weather card, so picture and word always agree; how much sun shows comes from the daylight hours (one shower on a sunny day keeps its sun). No weather or offline: the plain sunrise. No new weather calls.
- [x] Reduced motion: a still picture. Only whole layers move.
- [x] "Good morning, Anthony." no longer touches the weather card.
- [x] Tests: tests/morning.test.ts (every weather code 0 to 99 agrees with the card), e2e sky (15 kinds of day, dark + light). 409 unit (UTC + Pacific), all 31 e2e files, build.
- The cloud workspace was reset; it was rebuilt from GitHub main + perch-update.tar.gz (nothing lost).

## Date day · Dec 15 (cloud), pushed
His words: "We are going to add 'date day challenge' into either Monday or Tuesday each week. This will be corresponding with a gift we got called 'it's a date!' Where we select one from the box and we must do it." His picks: choose the day each Sunday, no set time, nothing saved (just remind).

- [x] src/lib/dateday.ts: settings "dateday" {week, day} (synced); Monday or Tuesday of the coming week; done is on this phone only.
- [x] Sunday: Plan your week opens with Date day (Monday · Tuesday · Not this week).
- [x] On the day: a 9:00 buzz and a Today line, "Pull a card from It's a date!", with a done check (undo).
- [x] Sunday skipped: Monday's Today asks "Date day this week?" (Today · Tomorrow · Skip). Tuesday with nothing picked asks too (Today · Skip).
- [x] Talk: "date day Tuesday", "no date day this week".
- [x] Tests: tests/dateday.test.ts, e2e dateday (light + dark; the line was squashed at first, fixed). 401 unit (UTC + Pacific), all 30 e2e files, build.

## The dump, bulletproof · Dec 14 (cloud), pushed
His words: "As you can tell dump is still not working." (his Talk screenshot: a spoken to-do list for tomorrow came back as "What time is this is my to-do list…?") Then: "Take an incredible amount of time today really improving this system… Make this effect bullet proof. This is the bread and butter of this app."

- [x] Why: Talk read "tomorrow" + "breakfast" (in "breakfast sausages") as a calendar plan. Now a list is never a plan: talk-words listStrength (2 = a list: "to-do list"/"my list", 3+ things, 22+ words with 2 things, or 40+ words) → the dump opens with it, already sorting (Talk closes; openDumpSorting). planOf only reads one short line (≤ 20 words, one sentence). Two things in a short line still get the "Sort them?" offer. The hint says "A list · Perch sorts it in the dump".
- [x] Dictation fixes (src/lib/dictation.ts) before anything reads a dump: spoken Bible references ("first Corinthians 1013" → "1 Corinthians 10:13", "John 316", "Romans chapter 8 verse 28", "Psalm 119" stays a chapter; split by each book's real chapter count; names, phone numbers and addresses left alone unless it's clearly Scripture) and "Wright/rite/right" → "write" only before a verse or something written. Verse colons are protected from the header reader.
- [x] Phone sorter, from his Dec 14 dump and a generated corpus: "…list for tomorrow" covers every thing; "Today make the sausages. Wrap…" covers the list; "Hey Perch," dropped; leads "first we will / then we will / we will / at some point / wake up and / next / secondly…"; splits at "next + verb", "remind me to / don't forget to / make sure to / oh and", counted lists (first… second…); "after those are smoking" → notes; a piece that's only "I'm gonna" joins the next; "I'm going to replace…" is a task (only build/remodel/… with "going to" offers a project), and a dropped project offer keeps what he said as a task; "first thing" → morning, out of the title; 60 everyday verbs (begin, wrap, smoke, grind, rotate…).
- [x] AI: his Dec 14 dump is the third worked example; rules for order words and dictation slips; the AI gets the fixed text, and checkAi accepts words dictation meant (so a right answer isn't thrown away).
- [x] Tests: tests/dump-corpus.test.ts (600 + 800 + 500 generated spoken lists, every thing found once with its day, nothing extra; Talk routes every 3+ thing list to the dump), tests/dictation.test.ts, ai-sort (Dec 14 answer kept), e2e dump-talk (his words in Talk → 10 clean things for Tuesday → put away). 397 unit, 29 e2e files.

## The Now list from ROADMAP.md · Dec 13 (cloud), pushed
His words after the review: "Let's do this all!"

- [x] N1 Plans reach Google: ADD HIS PLANS switched on in the live Day brief + Slack, Calendar + Slack and Evening runs (prompts = claude/tasks templates; key never shown)
- [x] N2 Live calendar: worker/ical.ts (iCal parser, RRULE/EXDATE/RECURRENCE-ID, Windows zone names, Google instance ids), Courier keeps the private address, cron reads it every 15 min, migration 0010 (nest_courier gets a 3rd arg; `calendar` action upserts only that calendar's rows, keeps drive times, adopts an existing id for the same meeting, never wipes on an empty read), Settings → Your day → Live calendar (src/screens/LiveCalCard.tsx, src/lib/livecal.ts). Needs: paste 0010, then paste the secret address in Settings.
- [x] N3 One-press dump: /api/dump (x-perch-key; form, JSON, multipart or text; AI counts it in ≤8 s; reply for the Shortcut's notification), /api/dump/key|take|status, src/lib/onepress.ts (takes on open + when back in front; the dump opens and sorts itself), Settings → One-press dump (key once + Shortcut steps).
- [x] N4 Close the day (src/screens/CloseDay.tsx): wins, still open (one by one or all to tomorrow), loose ends (invites, confirms with a Text link, Slack/mail asks: tomorrow / done / not mine), tomorrow + its one thing, Day closed (rings, streak, a prayer). All Shutdown doors open it; the buzz says "Close the day"; side panel leads with it after 5 PM; Done goes to Today. Head's quiet screen got a menu button.
- [x] N5 Rings + calm streak (src/lib/days.ts, src/ui/Rings.tsx): settings "days" (synced, 90 days); Open = Morning finished, One thing = done, Close = closed; rest days (his day off, a swapped day off) keep the streak; tap → this week's strip.
- [x] N6 Cut pass: focus.extras (Settings → Coming later → Extras, off by default).
- [x] N7 Icon badge (src/lib/badge.ts): setAppBadge = invites + confirms + bills due/late + asks + a waiting dump; live on task/calendar changes.
- [x] Tests: 385 unit (UTC + Pacific), SQL incl. live-calendar.test.sql, worker tsc, helper 34/34 (calendar + dump routes), all 28 e2e incl. closeday (27 checks), audit (Settings, Close the day) clean.


## The Morning, a prayer list, and the keyboard · Dec 12 (cloud), pushed
His words: "Let's build something beautiful overnight. Build a feature that you know I will use." Then: "Absolutely prayer list and morning devo… after run deep tests and design + code bug fixes. Please fix the way the keyboard interacts… in talk it covers the bottom messages." In the morning: "I want to remove all biblical verse of the day / bible info. I ordered a 365 devotional book and I think it would be a good reminder to hit that first instead of being fed something different. One concept I think is key, is an ever going prayer list. Something that I add in prayers, and add notes for specifics." And: "I don't like how the head notification bubble is sitting inside the talk button."

- [x] The Morning (five minutes, six steps): 1. Good morning, Anthony, a sunrise, the weather in Coeur d'Alene and a heads-up for his work (snow: "Clear and salt the walks" as a task in one tap; snow tomorrow, freezing rain, ice, rain, heat, bitter cold). 2. Your devotional: start with his book, today's date and day of 365, "I read it" (no Scripture of Perch's own). 3. Pray: his whole prayer list. 4. Your day: the River, plus what needs him (invites, confirms, bills due). 5. Empty your head: the dump. 6. Your one thing: it sits at the top of Today until it's done
- [x] Where it starts: Today's Morning card ("Start your morning") while the Morning is Now, a "Morning · Start here" strip until 11, the 4:30 buzz, Talk's morning hello, the weather on Today. "Not today" on the first screen sets it aside until tomorrow. Finishing ticks the Morning's prayer and look-over steps, and its Bible step when he read his devotional
- [x] The prayer list, ever-going: every open prayer stays on it in his order until answered or taken off. The circle is "prayed today"; tapping the words opens it: change the words, notes for the specifics (the first line shows on the list), Prayed, Answered, Take off the list (each with Undo). Answered ones are kept, newest first. Opens from the praying-hands button on Today, Talk ("prayer list"; "pray for Sarah's mom: surgery Friday" adds it with its note), Head → More, and the Morning. Synced like his settings, so it's the same on every phone he signs into
- [x] Hold a prayer to move it (his words: "be able to hold prayers and move them up in priority"): press and hold, it lifts, slide it up or down, let go; the others make room and the list scrolls by itself near its edges. A quick swipe still scrolls, a tap still opens it, and a hold never opens or checks anything. Works in the list and the Morning, and with a mouse. Each prayer's sheet also has "Move to the top"
- [x] His new app icon (three birds on a wire against a blue-to-orange sky, from the picture he sent): cut out of the mockup without its white margin and shadow, the rounded corners filled with the sky so it's a full square (the iPhone rounds it itself), in every size (home screen 180, 192, 512, Android 512, a 64 favicon, and the old SVG favicon path shows it too). It also sits at the top of the side panel. The iPhone keeps the old home-screen icon until Perch is added to the home screen again
- [x] The keyboard: Perch follows what he can see while typing. Talk fits above the keys with the newest message in sight; sheets fit above it and their buttons stay in reach; the task sheet, Money sheets, Quick add, the prayer box and notes, and the dump all stay above it
- [x] No more bottom bar (his ask: "instead of using the bottom bar, we do a side panel. Swipe to load into a side panel"). A side panel slides in from the left: swipe right from the left edge (it follows the finger), or tap the menu button at the top left of every screen. It holds Today, Head (with its count), Body (Money when it's on), then Morning, Prayer list, Plan your week, Bills, and Settings at the bottom. Where he is shows as a filled row with bold words. A swipe left, a tap outside, Escape or a pick closes it; it never opens over a sheet or a flow; on Body a thin strip at the edge catches the swipe over its frame. Talk floats at the bottom right on every screen (hidden while selecting tasks, in a flow, or with the keyboard up); the Body frame, toasts, the rest timer and the select bar moved down to match. (Earlier the same morning: Head's count was moved off the Talk button; with the bar gone that's moot.)
- [x] Today's header: the menu, the date and the weather (Prayer list and Settings are in the panel); the date stays on one line down to the smallest phones
- [x] Fixes from the checks: the Morning strip is one clean line; the weather heads-up is amber by day too; a task's title has a full-size tap area; one weather call for Today and the Morning; prayer changes happen one at a time (a note and a tap right after both stick)
- [x] Tests: unit (358, UTC and Pacific: devotional day, prayer list incl. notes/undo/one-at-a-time, Talk prayers, weather, heads-ups, keyboard), e2e morning (30), prayers (20), keyboard (24), side panel (26: button, real finger swipes, closing, every pick, not over a sheet, Body's edge, Talk clear of the frame), prayers-move (17: a real finger hold and drag up and down, a swipe still scrolls, tap, Move to the top, the Morning, a mouse), every test moved from the bar to the panel, all 27 e2e files (the workout check in phase3 now ignores his quiet blocks: it failed by the real clock, also on the last commit), SQL, worker typecheck, the CI build, the audit with the Morning, Plan your week and Prayer list (390 light and dark, 375 dark, 430 light; only the old known items)
- [ ] He pushes (Calendar person is committed on his Mac but not pushed yet; one push sends both), opens Perch twice. No SQL this time
- [ ] Still waiting from Dec 11: his OK to add ADD HIS PLANS to the live Day brief + Slack, Calendar + Slack and Evening runs

## A calendar person · Dec 11 (cloud), waiting for his SQL paste (0009), push, and his OK for the runs
His words: "lets truly hone in on productivity, and calendar management… I would love to be a calendar person but I am not." His calendar (Nov 27–Dec 25): 2–4 meetings a week, mostly repeats; the Polston Maintenance Calendar empty; one handyman job; two invites unanswered; one double-booking. His picks: what breaks = things never get on it, he doesn't look at it, scheduling with people; plans go onto Google Calendar; Sunday 10 min + morning 2 min, Perch does the placing; church work, home and family, study.

- [x] Plans go on his calendar: say it in Talk ("coffee with Marty Friday 3:30 at Java", "dentist Thursday at 3", "lunch with Abby tomorrow at noon", "put Greek exam on my calendar Monday 7pm"). It shows on Perch at once (Today, the River), with Undo; no time said → "What time…?" and a bare time answers. In a dump, a plan with a day and time lands under "Your calendar". Claude's next calendar check adds it to Google (anthony@theheart.online, no guests) through nest_adds (0009); the phone's copy steps aside when Google's comes back. "Call Dave tomorrow at 3" stays a task
- [x] He doesn't look at it, so it comes to him: a buzz 10 minutes before each of his meetings ("Staff Chapel in 10 min"; meetings with a drive keep "Leave by…"). Settings → Buzz → Before each meeting
- [x] Scheduling with people: "When am I free Thursday?" answers from his usual week and meetings (not just the River), with "Copy for a text" ("I'm free Thursday 6–8 AM or 5–7:30 PM. What works for you?"). A plan with someone (or a calendar event with a phone number) puts "Confirm with Marty" on Today the day before from noon: Text opens Messages with the words ready; ✓ when done
- [x] Plan your week, Sunday: Sunday's shutdown becomes it (buzz "Plan your week · 10 minutes", the Now card button), also on Today Sunday from 4 PM and Monday morning until done, and in Talk ("plan my week"). 1. Your week: each day's shape and meetings, invites to answer. 2. What's coming up (a dump; plans go to the calendar). 3. Give your tasks a day: Perch picks (work on work days, home on days off, study on study nights, by due date, 3 a day max); a tap changes it. 4. Set
- [x] Tests: SQL calendar.test.sql (RLS, the door, meeting buzzes on/off/moved/canceled), unit +9 (plan words, Talk, week placing, Sunday buzz), calendar.e2e (26 checks), all unit (347), all 22 e2e files, audit 390 light (old items only)
- [ ] He pastes supabase/migrations/0009_calendar.sql, pushes, opens Perch twice
- [ ] His OK to add ADD HIS PLANS to the live Day brief + Slack, Calendar + Slack and Evening runs (templates in claude/tasks/ are ready). Until then plans show on Perch but don't reach Google

## Night look and whole titles · Dec 11 (cloud), pushed
He said the dark mode was "just too dark. No one likes a black app", and asked for tasks to wrap instead of ending in "…". He picked Midnight blue from four looks on his real screens, then asked for research on productivity colors first.

- [x] Research (summary in DECISIONS): no pure black at night (white on black blurs and tires eyes; Material uses dark gray, many add a little blue); blue is linked with calm and focus and is the hue red-green color blindness changes least; blue + amber/orange is the pair he tells apart best; red reads as failure and stop (avoid for tasks); green has weak evidence and he can't tell it from red. Color effects on performance are small and disputed: comfort and clarity matter more than "productive colors"
- [x] Night = midnight blue: background #161D2E, cards #1F2840, off-white text #EAEEF6, light blue #7C9BFF, warnings amber #F4B860. Body, the status bar color and the start screen match. Day look unchanged
- [x] Titles wrap everywhere tasks show (Today's Next/Later and fits, the whole day, Head lists, project cards, the dump review and "Your day"); the dump review's titles are text boxes that grow with their words (Enter finishes)
- [x] Bill blocks in the whole day: the whole row is the tap area
- [x] Checks: 338 unit, all 21 e2e, audit 390 dark and 375 light (only the old known items)
- [ ] He pushes, opens Perch twice

## Brain dump that splits right: AI first, the phone underneath · Dec 11 (cloud), pushed
He sent his real dictated work dump and what came out (9 things: "Go through", "Go around", "Clean make sure that all t…", "Believe that is all"…) and asked: "Please create a bulletproof system receive my dialog and separate it into tasks." His pick: AI first, the phone's own sorter as backup.

- [x] AI first: Sort sends the dump to the helper (/api/sort), which asks Cloudflare's own AI (Workers AI, Llama 3.3 70B, JSON answers; no key, part of his Cloudflare account; Cloudflare doesn't keep or train on it). Rules plus two worked examples (his real Dec 11 dump first). Signed in only; capped at 60 a day for him and 140 for everyone (about 65 neurons each; 10,000 a day are free)
- [x] The answer is checked against his own words before it's used: a thing he didn't say is dropped, too many and the phone sorts it; an answer that leaves most of it out isn't used; a day he didn't say is left off. Then each thing goes through the phone's sorter one line at a time for its day, time, place, project and "already on your list", so the review works the same. A job he named with 2+ things is offered as a new project
- [x] The phone underneath, fixed for run-on talk: talk about the list ("we're gonna go through and make sure all this is done", "this is my work to do list", "everything I need to do today for work", "I believe that is all") becomes its day and place; each "make sure" starts a new thing; "go around and…" is how, not a thing; "make sure X is clean" → "Clean X". His dump now gives the same five things, today, Work, even offline
- [x] Sort shows "Sorting…" (up to 12 seconds, then the phone does it); the review says "Sorted by AI" when it was
- [x] Tests: unit +22 (dump-framing, ai-sort incl. the helper's prompt and answer cleanup), dump-ai.e2e (AI answer, AI down, made-up answer, offline), all unit (338), all e2e (21 files), worker typecheck, push helper 28/28, courier 22/22
- [ ] He pushes (Cloudflare turns the AI on with the deploy; nothing to paste), opens Perch twice, and tries a dump

## Perch · Crisp, a deep check, and "can we afford it?" · Dec 11 (cloud), waiting for his SQL paste (0008) and push
He picked the name Perch and the Crisp look from the design canvas (https://claude.ai/artifact/CFENeLq7tSwDDd1YFLZKhi), asked for a dark Crisp, then: "Build this, then run a deep bug test. Then … build out a budget check for questions like 'can we eat out tonight?' 'Can we afford these hockey tickets + adventure?'" He was offline: every choice went with the recommended one.

- [x] Perch: the name everywhere he reads it (app, Talk, buzzes, Settings, sign-in, Plaid's screen), a new icon (a round bird on a line, white on blue), same web address and same data (nothing to reinstall; the home-screen icon and name change only if he adds it again)
- [x] Crisp: Inter + Space Grotesk (bundled), ink and white with one blue, outlined cards, 12–16px corners. Today: the date small, what's now big (a time bar under it), a long title steps down; bills, invites, a waiting dump and sync as solid strips (words, never color alone). Tab bar: words with a dot, a "Talk" button in the middle. Talk, sheets, Body and Head in the same look
- [x] Crisp dark at night (follows the sun, as before; Settings → Look still picks)
- [x] Deep check: all unit (316), SQL, every e2e (20 files incl. new talk fuzz and a simulated day and night), worker typecheck, push helper 28/28, courier 22/22, the whole-app audit in light and dark at three phone sizes with random taps. Fixed: the date's tap area, the Head badge sitting on its word, long Now titles, long task echoes in Talk
- [x] Budget check in Talk: "Can we eat out tonight?" (his usual price from his last few, against Dining Out and this paycheck after its bills), "Can we afford hockey tickets + adventure?" (asks how much; a bare "$140" answers it), "Is $85 in the budget for boots?" Yes / fits the paycheck but not the envelope / not this paycheck (and whether the next one fits). Mentions a late bill and an old bank copy. Read only
- [ ] He pastes supabase/migrations/0008_talk.sql (if not yet; safe to run again: it now also says Perch in meeting buzzes), pushes, opens Perch twice

## Talk to Nest, bills that can't slip, lighter days · Dec 10 (cloud), waiting for his SQL paste (0008) and push
He said: "Lets build talk to nest, Bills tat cant slip, and maybe lighter days. I really want to focus on making it designed in a way that i will enjoy using it. It converstating with me in an apporpreate way." His picks: Instant + Claude for the rest; the ＋ becomes Talk; lighter day = only what's real (workouts off); turn both old runs off (done).

- [x] Talk: the ＋ opens a conversation (typed or spoken). Hello for the time of day with where the day is ("Evening, Anthony. Home · Abby + baby is now, until 7:00…") and a few things to tap. While he types, a line says what will happen ("Moves study · today", "Adds a task · Tomorrow", "Goes to Claude"). Done right away, with Undo: tasks (same reading as Quick add), move a block ("push study to 8:30", "push study back an hour"; AM/PM picked near the block's own time; says what it now overlaps), skip ("skip the gym today"), a day off / handyman / work / usual day, "no study on Fridays", workouts on/off, steps on/off, "paid chase", "T-Mobile is $92". Answers right here: what's next, today, tomorrow, when to leave, bills, free time, meetings. Several things in one line → offers to sort them (the dump). "Empty your head" stays one tap away at the top
- [x] Everything else goes to Claude (nest_talk, migration 0008): "You'll have an answer at the 1:10 check, and I'll buzz you." The Day brief, Calendar + Slack and Evening runs answer; each answer buzzes ("Nest", opens Talk; 9 PM–5 AM it waits for 5 AM). A change Claude offers only happens when he taps "Do it" (only changes the phone already knows; anything else is dropped twice: in Supabase and on the phone). A dot on the ＋ when Claude has answered
- [x] A task said first thing still works like Quick add: it goes in, Talk steps aside, a toast says where (with Undo)
- [x] Bills that can't slip: a line under the coach when a bill is due in the next two days or is late ("2 bills · $205 · 1 late"), a sheet (Late / Coming up / Paid lately, in words), "Mark paid" with Undo, buzzes at noon two days before and 8 AM the day (Settings → Buzz switch). Paid = the bank shows it in the bill's envelope, or his own "paid". Works while Money waits (it only reads)
- [x] Lighter days: Morning, Study, Shutdown and Wind down come as quiet lines without steps (Settings → Your day switch, or "show steps" in Talk). Once on his phone: workouts off, today's and tomorrow's untouched workouts and gym drive come off, untouched quiet blocks lose their steps (a new install keeps the defaults)
- [x] Tests: SQL talk.test.sql (RLS: he can't write an answer; only seen_at can change), unit +20 (talk-words, talk, lighter, week), talk.e2e + bills.e2e (new), phase4 covers the Claude path end to end, all e2e
- [ ] He pastes supabase/migrations/0008_talk.sql, pushes, opens Nest twice

## The assistant answers · Dec 10 (cloud), waiting for his SQL paste (0007) and push
He picked: Slack in, answer invites in one tap, leave-by buzzes, double-bookings (steps 2–5). Home for drive times: Coeur d'Alene. A Slack ask for today buzzes; the rest go to the Inbox quietly. Answers go to Google at the next calendar check. Money comes back right after, built around the assistant.

- [x] Answer invites: a line under the coach ("1 invite to answer · 1 double-booked") opens a sheet: Yes / Maybe / No per invite; for two meetings at once, "Which one are you going to?" (picking one declines the other). The phone shows it at once (a No comes off the River), Undo for a few seconds, then it goes to Supabase (calendar_answers); Claude's next calendar check sends it to Google and marks it done
- [x] Leave-by: Claude's runs send each meeting's place and a drive estimate (from work in Post Falls during his work block, from the meeting before, else from home in Coeur d'Alene). Nest puts "Drive · <meeting>" on the River before it, and Supabase queues "Leave by 11:40 AM" 10 minutes before; a moved meeting moves both, a canceled one (or a No) calls them off
- [x] Double-bookings: two of his meetings overlapping 15+ minutes today or tomorrow buzz once ("Open Nest to pick one"); the buzz opens the sheet
- [x] Slack (read only): asks to him (DMs, group DMs, @mentions) land in the Head Inbox with a link; one for today also buzzes; building news (Post Falls events, set-up, security) goes in the 5 AM brief
- [x] Runs: new "Day brief + Slack" (4:07) and "Calendar + Slack" (10:10/1:10/4:10 Sun–Fri) carry the Slack connector; Evening sends answers + place + drive; Morning is mail only; Weekly just reads the week. The old Day brief and Calendar refresh still need turning off (his OK)
- [x] Tests: SQL assistant.test.sql, unit +5 (assistant.test.ts), courier test 22/22 (cancel + replace), answers.e2e (new), all e2e
- [x] He pasted 0007 and pushed (eff691b); both old runs are off (his OK, Dec 10)

## Scheduling first · Dec 9 (cloud), with the Secretary, pushed
He said: "No, I don't want to implement grocery yet. I want to be able to control this. Let's streamline all focus onto scheduling, then when this is at a healthy level we will introduce budget / financials, then grocery." His picks: set Money aside, hide the grocery list, remove Claude's grocery items.

- [x] Money waits: no Money tab (Settings takes its place in the tab bar), no money line on Today, no bill reminders on the River (open ones come off), no Bank card. Nothing deleted; the bank keeps syncing quietly
- [x] Groceries wait: no Groceries in Head's More, no grocery quick add, the Errands & Groceries area shows only errands, a dump's shopping things become "Buy …" tasks, Body doesn't offer "Send to Head", Claude's grocery suggestions are set aside
- [x] Claude's grocery items (14 live) go to Head's Trash once, matched against Claude's own grocery suggestions so his own items stay; a toast says so, with Undo
- [x] Settings → Coming later: Money and Groceries switches bring either back (kept on the phone)
- [x] Live runs with his OK: Evening is calendar only (no groceries); Morning has no money step and sends rsvp + updated
- [x] Tests: focus.e2e (new), money/money-nest/bank/phase3/testing/audit run with both switched on, phase4 checks the new tab bar; all unit + e2e pass

## Secretary · Dec 9 (cloud), waiting for his SQL paste and push
Dec 9 he said Nest "takes a lot of work in order to operate. My aim is to make this my own personal assistant, and to have it recognize scheduling conflicts / inform me of my day and meetings." His picks: Nest buzz on the lock screen (one SQL paste OK), a 5 AM brief plus a buzz when things change, and "tell me + move my routine". The coach on Today stays as it is.

- [x] The 5 AM brief: a new run, Bird Nest · Day brief (4:07 AM daily, trig_01HHTX1dM1qXM8BS7sBxaegz), copies the calendar a week ahead (with his answer to each invite) and queues one buzz for 5:00: today's meetings, any not answered, a clash with the gym/study/a drive, the day's shape, what's due. It takes the place of that day's morning buzz (one buzz, not two); if it doesn't come, the morning buzz still does
- [x] Change buzzes: whenever a run copies the calendar, Supabase itself notices a meeting today or tomorrow that's new (Google changed it in the last 36 h) or moved, on his own calendars, and queues a buzz ("New meeting today · 2:00–3:00 PM · Budget review. Not answered yet. It lands on study; Nest will move study if there's room."). Each change buzzes once; quiet 9 PM–5 AM
- [x] How buzzes get out: Claude's runs can't reach Cloudflare, so the helper looks in Supabase every 5 minutes (new Courier, cron */5) with its own secret, made there and never shown; Supabase keeps only its hash, linked by the signed-in phone (`/api/push/link`). Nothing to paste
- [x] Move my routine: a meeting on the gym (drive + workout together), study or a drive moves that block to open time the same day: the drive in ends right as the meeting starts, the drive home leaves right after, gym and study go to the closest free stretch (never into work hours or family time; drives may run into family time). If it doesn't fit, it stays. When the meeting goes away, the block goes back. Never one he changed or started; never his Google Calendar. A short note says what moved
- [x] A meeting canceled or declined comes off the River (only one he hadn't changed); if it comes back, so does its block
- [x] Settings → Buzz: "Day brief · 5:00" (on by default; replaces the Morning switch while on)
- [x] Live runs updated with his OK (Dec 9): Calendar refresh, Evening, Weekly now send `rsvp` and `updated`. Morning plan untouched (its calendar copy is harmless)
- [x] Tests: SQL (secretary.test.sql), unit +11 (fit-around), Worker courier integration (20 checks), fit-around.e2e, all e2e, push/bank helper tests
- [ ] He pastes supabase/migrations/0006_secretary.sql in Supabase, then pushes (GitHub Desktop). The phone links itself the next time Nest opens

## Keep up · Dec 2 (cloud), pushed
Dec 2 he said: "This app is struggling to keep up. Brain dump is not working and is missing all my dumps still, and I'm missing a tremendous amount of meetings." Live data: his phone hadn't synced since Sun Nov 29 9:39 AM (no blocks for Dec 2 in the cloud, a Claude task still waiting), 0 reports. Google: his meetings are on anthony@theheart.online (invites land there); the all-staff ones are on the church calendar too, under the same event id, and the cache keeps one name per event (last write wins), so one of his meetings could be filed under the church calendar and never land.

- [x] Talk keeps every word: iPhone often never marks speech "final", and the old code only kept finals, so a whole talked dump could vanish on Stop. Now live words are handed over when listening ends, on Stop (after 1.2 s for a late final), or on an error; finals once, no doubles; what Talk hears goes straight into the saved draft
- [x] Talked run-ons split: "…empty the baptismal order furnace filters buy mulch text Thomas" → five things (strong verbs start a new thing before a bare noun or a name once the thing before is long enough)
- [x] Closing a sorted dump with ✕ saves it (Undo) instead of dropping it; today's things still get their times
- [x] A dump he left unsorted waits on Today ("Dump · Waiting to be put away") until it's put away
- [x] Sync: the pull (calendar, Claude's tasks, mail, money) runs even when a push fails; the last good sync is remembered; Today says "Synced Sun 9:39 · Retry" when it's been 6+ hours or there's a problem, and "Not syncing · Sign in" when signed out
- [x] Meetings follow the calendar: an untouched calendar block moves or renames when the meeting does (blocks remember the calendar's start|end|title); his own changes and ticked ones stay. Autofill also reacts to any calendar change, not just a different count
- [x] Claude's calendar runs: each meeting once, his own calendar's copy first, declined ones left out. With his OK (Dec 2) the live morning, evening and weekly runs were updated (only the calendar step), and a new "Bird Nest · Calendar refresh" runs 10:10, 1:10 and 4:10 Sunday–Friday (calendar only, no notifications; claude/tasks/calendar.md)
- [x] Tests: unit +3 (follow calendar, talk splits), new dump-keep.e2e (fake iPhone speech), all e2e

## Design check · Nov 24, cloud 9db44b3 (copied with Keep up)
He asked for a design check (feature design and look). Seven ideas were built and shown side by side on his real Tuesday; he kept two.

- [x] Soft icon circles: Today's Now and Next/Later icons sit in a light wash of their color with the glyph in the color (deepened toward ink in the day look so it reads). The River's tall pills stay solid
- [x] Head shows four lists (Inbox, Today, Ahead, Projects) and More. Anytime, Waiting, Someday, Groceries, Done, Find, Select tasks and Head settings live in More; a list picked from More takes More's place while it's open. No sideways scrolling
- Not kept (shown, he passed): a progress line on the Now card, a head-with-a-check Head icon, shorter task details, Money's plan folding to one line when balanced, dropping Head's daily Plan my day card
- [x] Tests: unit, all e2e (Head's tests go through More), audit 375 + 390: only the old known items

## Polish 2 — one app, everywhere · Nov 24, pushed (Mac d184c19)
He asked for "a deep polish on everything… a good base before I troubleshoot" and agreed: no dashboard for now, and Body restyled to match. Went screen by screen (every screen, day and night, at iPhone size) and through his real Tuesday loaded into a test copy.

- [x] Today: under Next and Later, the rest of the day (up to 4 rows), so the screen isn't half empty. The date shows it can be tapped (⌄), and a swapped day says so beside the date ("Day off")
- [x] Whole day: the running block was wearing the big Now card's style (a class name clash): now a plain ring in its own color, its time in bold
- [x] Head: the scrolling row of seven flow chips is gone. Process lives in Inbox, Plan in Today's header (hidden while the "Plan my day" card shows), and Brain dump / What now / Ramble / Plan tomorrow / Weekly review / Shutdown in Today's ⋯ menu
- [x] No emoji anywhere: one with a Nest icon is drawn as the icon (also inside task notes now); any other is dropped. His old tasks that start with an emoji lose it once at start-up
- [x] Quick add: the ✓ no longer drops to a row of its own
- [x] Money (and the bank card) no longer sit blank before any money data exists: they show their empty state
- [x] Body: picks and links use Nest's teal, not the old blue; tips are plain cards; corners match; in the player "where you are" is dark and "done" is teal (lightness, not hue). Its Settings page is "Setup", like its tab
- [x] Head settings button just says Head settings; step input is thumb-sized
- [x] Tests: unit (new polish.test.ts), all e2e (audit + flows go through the new menu), audit day + night at 390: only the old known items

## Polish 1 — from his real data · Nov 24, pushed (Mac 6db3150)
Nov 24 he said: "not polished in any way… a ton of bugs / features not hanging on enough to use it." Looked at his live data first:
- No workout had landed on the River since Nov 21 (Body's plan last worked out Nov 21). Cause: Body's crash guard. Closing the app while Body was still starting looked like a crash, so Body never started by itself again until he opened the Body tab
- Thanksgiving week: his calendar says office closed Wed at noon and Thursday, and today (a Tuesday) he's at work (Staff Chapel, Department Lead Meeting), but the River showed his usual week (Handyman jobs today)
- His Tuesday dictation never made it in (no Tuesday tasks); Claude's mail tasks lead with emoji ("⚡ Pay Avista bill")

- [x] Body starts by itself again: going to the background clears the "starting" mark; only two starts in a row that die count as a crash
- [x] Tap the date → "Not a usual day?": today or tomorrow becomes Usual / Work / Handyman / Day off. His calendar's events stay, blocks he's ticked stay and aren't doubled, Undo; the week doesn't refill a day he changed
- [x] Claude's tasks lose a leading emoji (Nest draws its own icons)
- [x] Tests: 258 unit, all e2e (coach +4)

## Phase 8c — The dump reads dictation · built Nov 22, pushed (Mac d4f4523)
His real dictated dump (iPhone, Sun Nov 22): "Hello, these are gonna be the tasks that are needed to be done on Tuesday number one is going to be calling Chris Trongale about the leak. Number two is going to be emptying. The baptismal…" came out as "Hello", "These are gonna be the tas…", "Number two is going to be…". His words: "horrendous… just gives out garbage. Lets fix this."

- [x] A spoken numbered list ("number one… number two…", "#1", "first… second… third…") is cut at the numbers only, never at dictation's pause-periods; the opening ("these are the tasks for Tuesday", "my work tasks for Wednesday") becomes the day for every item; "Hello / okay / so" go; a second list in the same dump starts over with its own day; a run-on after the last item ("Also I need to buy milk") is its own thing
- [x] Said as things to do: "is going to be calling Chris" → "Call Chris…", "emptying. The baptismal" → "Empty the baptismal", "ensuring that…" → "Make sure…"
- [x] Anywhere in a dump: a period right after a verb ("Then empty. The baptismal") no longer cuts the thing in two; "until Saturday" / "through Friday" stay in the title (not the day); "order furnace filters" is a task (ordering food is still shopping); titles aren't cut at "to go" or just a little over 9 words
- [x] Things dumped for another day get their times on that day: the first open of the day slots them like the morning dump (what doesn't fit stays on the list). Cleaning/clearing things count as work; only clearly-home things (laundry, lawn, dishes, the house…) wait for free time
- [x] Tests: 256 unit (dump-spoken 7, his real text word for word), all e2e incl. new dump-spoken.e2e (his dump → six Tuesday things → on Tuesday 7:30 onward)
- [ ] Phone check: say the same list again

## Phase 8b — Morning dump gives today its times · built Nov 19, pushed (Mac 33aaa46)
He dumps his day in the morning ("today I have a ton of tasks for work") and asked for the best way to turn that into tasks with their times. His OK: "Lets do this."

- [x] Morning card: "Empty your head" opens the dump. Before noon, things said with no day are for today (project steps keep no date)
- [x] Put away → "Your day": work things get their own times inside Work (Handyman jobs on Tuesday; else the rest of the day), in the order said, around meetings, as long as said ("30 min", "for an hour", "1.5 hours"; else 30 min). Calls wait for the drive, home things for free time, class things for study. What doesn't fit moves to tomorrow and says so. ↑ ↓ swap, ⋯ Tomorrow / No time; Looks good. One Undo takes back the whole dump
- [x] Now card: a task with a time shows Done; one that ran over without a tick slides to the next open time in the same stretch (never past it)
- [x] Thrown-at-me things said with a time: "Dance rehearsal tonight 6-7", "6–7pm", "6pm-7pm", "9:30 to 11" → that time, that long (quick add and the dump; `src/head/ranges.ts`, Clearhead's parser left as it was). "Text Thomas about Dec 2 details" keeps Dec 2 as the topic
- [x] Fixed the old rare error during the dump's put-away (Dexie "objectStore not found"): Today's background writes (timed tasks, bill blocks, sliding) ran inside another write's transaction when a live query redrew Today mid-write. They now run on their own (`Dexie.ignoreTransaction`). 6 of 6 clean runs (was about 1 in 3)
- [x] Template `claude/tasks/morning.md`: new appointments he adds (with someone, no place or details) → a "Text <name> for <date> details" task, due 2 days before. **Live morning run NOT updated — needs his OK**
- [x] Tests: 248 unit (slots + ranges 12), all e2e incl. new dump-day.e2e (19)
- [ ] Phone check: a real morning dump; tonight's rehearsal via ＋

## Phase 8 — Daily coach · built Nov 19, pushed ("Today is a coach", Mac 7e9ed67)
Nov 17 he said Nest works but he doesn't feel like using it ("I don't find this information useful"). His picks: Daily coach; he opens Google Calendar and the ICCU app / Bird Budgeting; one morning buzz; red-green color blind.

- [x] His usual week (`src/lib/week.ts`): up at 4:30 (Morning: water + coffee, Bible + prayer, look over today); gym drive on gym days (ends when Body's workout starts; none when "Workout on gym days" is off); work Wed/Thu 8–4:30, Fri 11–5, Sat 2–8, Sun 6:30–5 with 20-min drives; Tuesday handyman jobs; Monday day off; Home · Abby + baby after work; Shutdown 7; Study 7:30 (not Saturday); Wind down 8:30 (gym bag the night before a gym day), lights out by 9. Lands on the River today + tomorrow, once each; what he takes off stays off
- [x] Today = coach (`src/lib/coach.ts`, `src/screens/Today.tsx`): big Now card by the clock (most specific block wins), steps tick in place, Start / All done, "Start shutdown"; Free time and Rest/Done-for-today states; Next + Later lines; one money line (groceries left); Whole day on a tap (today / tomorrow), blocks that went by are quiet
- [x] Tasks that fit now, inside the card: calls on the drive, jobs on handyman day, class things at study, anything in free time (2–3 at most). Tick = done (Undo)
- [x] Block menu: Change time or steps · Every Wednesday (keeps it for that weekday; untouched blocks today/tomorrow follow) · Not on Wednesdays · Skip today · Mark done. Settings → Your day: "Your usual week" switch, the week at a glance, "Back to the week you first gave"
- [x] Morning buzz at the day's first block (4:30) with the day in a line ("Shoulders & Abs at 6 · work 8–4:30 · study 7:30") and the first step; opens Today. Shutdown buzz follows the week (none Saturday, none on off days). Settings → Buzz: Morning switch
- [x] Cut: week strip, circles row (QuickRow.tsx deleted), faded calendar lines + all-day chips, Sample day / Copy day, the day's sentence, the recap card
- [x] Red-green safe: "$X over" in words + striped bar; paycheck "$X short"; stale backup gets a ⚠ icon
- [x] Tests: 236 unit (week + coach 10, buzz +3), all e2e incl. new coach.e2e (22), audit 390 light + 375 dark: no new findings
- [ ] Phone check: Now card through a real Wednesday; the 4:30 buzz; a call on the drive; Every Wednesday on a block
- [x] Known older error during the dump's put-away: fixed in 8b

## Phase 7 — Assistant mode · planned Oct 29 (next)
Anthony saw Claude's ideas every morning and passed on all of them. Goal: things land in the right place by themselves, nothing to approve.

1. **No more Approvals.** Claude writes straight into Nest, never into Google without a tap.
   - Mail that needs him → Head Inbox (max 3 a day, link back to the email). Bills from mail → Money.
   - 4:45: Claude fills today's River itself (events, gym, due tasks, with steps). Swipe off what you don't want.
   - Leftover tasks roll to tomorrow on the phone. No recap or makeup cards. Gym booking dropped.
   - Everything Claude adds is marked and can be swiped away. Setup: one SQL paste.
2. **Calendar by itself.** His own events become River blocks, no hold. Shared calendars stay hidden. Refresh 5× a day.
3. **Money in Nest.** Plaid bank feed (free Trial, 10 links for life) → Nest. Envelopes, bills, payday, one-tap sorting. Bird Budgeting history moves once, then it retires. If ICCU isn't on Plaid, keep the emailed CSV.
   - [x] Plaid account + 3 Cloudflare Secrets (PLAID_CLIENT_ID, PLAID_SANDBOX_SECRET, PLAID_SECRET) — Anthony, Oct 29
   - [x] Bank helper (`worker/bank.ts`): one Bank Durable Object keeps the link, cursor, accounts and every transaction; the bank key never leaves it. Owner-only (Supabase session; the first account to use it owns it). `/api/bank/{status,link,exchange,relinked,pull,changes,remove}`. Pulls every 3 h (cron) and again 1 min / 10 min / 1 h after a new link. Spending negative. Reconnect uses Plaid's update mode (no new link). The 11th real link is refused; real links can't be removed from the app
   - [x] Phone: Settings → Bank (Connect ICCU with a "uses 1 of 10" step, Try the practice bank, balances, Pull now, Sign in again). Purchases land in a `txns` table (db v8), pulled on every sync; a pending purchase that posts keeps the category Nest gave it
   - [x] Tests: helper 30/30 against a fake Plaid (`tests/e2e/bank-helper.it.mjs`), Bank e2e light/dark (`tests/e2e/bank.e2e.cjs`)
   - [x] Phone check: practice bank linked (about 10 made-up accounts), Oct 29
   - [x] ICCU is on Plaid and linked once (1 of 10 used): Joint Checking, Small Business Checking, Credit Card; 138 purchases on the first pull, Oct 29
   - [x] Bank card: the budget account shows, the rest fold behind "＋N more"; open, tap a bank account to count it in the budget
   - [x] Money in Nest: one synced `budget` table (envelopes, plans, bills, store rules, his sorts, prefs). The numbers come from the bank: Joint Checking only, cards and the business account are balances. `src/lib/money-core.js` holds the rules (Bird Budgeting's summary, copied unchanged and tested against it, plus Smart Labels' merchant keys)
   - [x] Sorting: his pick → a store rule → Plaid's category (only the clear ones: groceries, coffee, fuel, utilities…) → To sort. Sort with one tap; a store is remembered, Venmo/Zelle/transfers never are; "Not spending" leaves a purchase out
   - [x] Money screen: tap an envelope to change what it gets this month (and see its purchases, tap one to re-sort); To sort opens the one-tap sorter; no more Bird Budgeting link. A new month copies last month's plan, bill envelopes at their bills
   - [x] One-time move from Bird Budgeting (read-only): 36 envelopes, Oct + Sep plans, 18 bills (3 twins merged), 122 store rules — sent through the money door with today's summary (`claude/tools/money-setup.mjs`); the phone takes it once
   - [x] Tests: money rules 17, budget 8, Money in Nest e2e light/dark
   - [x] Transfer checklist with Anthony (Oct 29): every Bird Budgeting store and feature, moved / to build / later / not needed. His calls: one Chase bill $85 on the 7th; Kootenai Electric $90 on the 5th; State Farm $76.19 on the 30th; carry the sorting history over; build the paycheck plan and all envelopes + purchases now
   - [x] Setup v2 (one import, gzipped through the money door): + envelope keywords, Gym target, Visa Platinum "payoff", paycheck "plus up to $100", the Avista paid mark, 473 history rows (date, cents, envelope, short name), 14 stores he files more than one way
   - [x] Sorting guards: bank fees never filed under the store they name (Bird Budgeting's V43 rule); keywords as whole words; spending never auto-sorted into an income envelope; a store he files two ways (Walmart, Maverik, Avista…) is always asked, his past picks first, not remembered unless he says
   - [x] History carried over: each Bird Budgeting row finds its bank twin (exact cents, ±3 days) and keeps his envelope; a purchase he's sorted himself is never touched. Settings → Bank shows "Bird Budgeting · N of M matched" and lists anything only one side has
   - [x] This paycheck (Bird Budgeting's Plan page in one card): left after its bills and everything else, per day; next paycheck short or not, and what to hold back for (extra payoffs listed, not counted)
   - [x] All envelopes (grouped) and Purchases (search by store, envelope or amount)
   - [x] Dry run on Bird Budgeting's real data as a stand-in bank: 473/473 history rows matched, 0 swapped; October envelopes identical (one unsorted Kroc purchase now sorts to Gym); for new purchases the rules agree with his own choice 317 times, differ 3, ask 88
   - [x] Phone check: Bird Budgeting check 466 of 473 — the 7 are September doubles in Bird Budgeting (it over-counted $81.82); 133 bank purchases Bird Budgeting never had (its CSVs missed days). Nest is the more complete copy
   - [x] Money is a tab (Today · Head · ＋ · Body · Money), in the Claude tab's place; Claude's suggestions open from the dashed Claude circle on Today (with a ✕ back)
   - [x] Compared with usual: each everyday envelope this month vs the middle of its last 3 months, a tick where a usual month is by today, "ahead" only when clearly past it
   - [ ] Phone check: the Money tab, Compared with usual
   - [x] Oct 30 — Money is the family budget, EveryDollar style (Anthony: "the money tab's primary asset is to be a budget for our family", Dave Ramsey's EveryDollar; bills on top so we understand more; keep the eyes on the goal). Month at the top (‹ ›, back to the months he has a budget for, forward one month to plan ahead); the big line is "left to budget" until every dollar has a job, then "left to spend". In · Planned · Left to budget in one card; a paycheck counts for the month most of its two weeks fall in (Oct 30 pays November). Envelopes by group in EveryDollar's order with what's left and a brass bar; a bill envelope shows its date, then ✓. "N to sort" chip on top. Budget | Bills: Bills = this paycheck card + the month's bills by date with the paydays in between, ✓ paid, "Paid N of M"
   - [x] Suggested budget (realistic): bills as they are; everyday envelopes at his usual month (the middle of the last 3 full months, or the past year's monthly average if more, so gifts and once-a-year costs get something), rounded up a little; never less than what's already gone this month; bank fees at $0. Over → wants and the extra payoff give up to a quarter each, and what's still over is shown, not hidden. Under (a 3-paycheck month) → the rest goes to the Emergency Fund (his pick). "Use it" with Undo. A new month starts on it, written down so it's his
   - [x] Bug sweep: his pick on a pending purchase now moves to the posted one (it was lost before); an envelope's sheet counts last month's carry; refunds count back the same way everywhere, so Today's circle always matches Money
   - [x] The page itself no longer scrolls (an inner area does): the tab bar can't drift up on iPhone, and taps in the Body frame land where they're drawn
   - [x] Phone check (Oct 30, 08:48): the tab bar stays put; Body came up blank under its chips; sorting couldn't reach the bottom
   - [x] Fix: Body's frame sits in the page's own column under the chips (no longer floating over the page); "Body came up empty" shows with Reload if it ever draws nothing, and a Testing report from Body now says where the frame is and whether it loaded. Every sheet and the step player render at the top of the page (outside the scrolling area), so the tab bar can't cover a sheet's last rows; with a sheet open, the toast moves to the top
   - [x] Deep check before pushing (Oct 30): types, 215 unit tests, every e2e, the whole-app audit at 3 sizes in light and dark, all 86 icons in both looks, every file the build points at (icons, fonts, manifest, offline list), and Money with Anthony-sized data (36 envelopes, 18 bills, 6 months of purchases) through every view and sheet. Fixed: a reimbursement landing on payday was counted as part of the paycheck (now "Extra"); rounding after trims showed up as "extra" for the Emergency Fund; a paid bill hid that it went over its plan (now ✓ with the red amount); a few cents planned showed as "$0 of 0" with a full bar; long store names cut mid-word in "Remember …"; the toast's Undo was a small target and, at the top over a sheet, blocked a tap on the dim area (now taps pass through, Undo still works); Body showed two check-in barcode buttons; "Meals · left ›" in Body was a small target; the audit misread mixed colors as low contrast
   - [ ] Phone check: Body shows and taps work; sorting reaches the bottom; October → Suggested budget → Use it; November starts on its own
   - [ ] Drop the Bird Budgeting step from the morning run (needs Anthony's OK)
   - [x] Oct 30 — the day fills itself (steps 1 and 2 on the phone): a gym day's workout lands on the River by itself (today and tomorrow); events from the calendars he picks (Settings → Your day) become blocks by themselves; each lands once, and anything he takes off stays off. Claude's mail tasks and groceries go straight in; day plans, recaps, makeups, rollovers and gym bookings are set aside. The Claude section and its circle are gone
   - [x] Bills he changes himself: tap a bill (Money → Bills, or in its envelope) to change its name, amount, how often, day and envelope; ＋ Bill; remove with undo. Paydays open the paychecks behind them. A plan that was following its bills follows the change
   - [x] Money gold and Body teal a shade deeper so their white icons read (2.8:1 and 3:1, from 1.9 and 2.5)
   - [x] Claude's runs updated to match (Oct 30, his OK): morning sends calendar names + mail tasks only; evening = tomorrow's calendar + groceries; weekly = calendar only; applier turned off
4. **Abby's Google Sheet.** A new sheet, refreshed every morning: envelopes, bills, spending, with charts. Setup: connect Google Sheets to Claude, share the sheet with her.

## Phase 6 — Money summary · built Oct 28, live Oct 29
A read-only look at Bird Budgeting inside Nest: what's left, the next payday, and the bills before it. Bird Budgeting stays the place to import, label and mark paid.

### Setup (Anthony, once)
- [x] Supabase → SQL editor: paste `supabase/migrations/0005_money.sql` → Run.
- [x] Push "Money summary" with GitHub Desktop.
- [x] OK for the money step in the morning run (added Oct 29, with the tighter mail rules).

### Done
- [x] `claude/tools/money.mjs`: Bird Budgeting's own rules (txnLines, billStatusesFor, billDaysInMonth, nextDueDate, nextPayday, before-payday) ported, so both apps agree. Summary only: left per envelope (groceries first), all envelopes, next payday, bills before it, paid this month, transactions to sort. No transactions or payees leave the run
- [x] Honest about the bank copy: a bill due after the newest imported transaction is "not in yet" (quiet), not late; one due before it with no payment gets a small "!"
- [x] Checked on the real data (read-only, Oct 28): bank copy through Oct 9, groceries $347.64 left of $500, payday Fri Oct 30
- [x] `nest_money(token, put|get)` door + `money_summary` table (one row, read-own RLS) — migration 0005, SQL tests
- [x] Phone: pulls the summary on sync; Today gets one brass circle ("$348 left") → Money screen (brass only): groceries, other envelopes, payday + bills before it, paid, to sort, Open Bird Budgeting
- [x] Bills due today become a 15-minute money block: Open ICCU · Pay $65 · Mark paid in Budget (once; delete it and it stays gone)
- [x] The grocery block's title shows what's left ("Groceries · $348 left")
- [x] `claude/tasks/money.md`: the money run, with the script inside it and a sha256 check (built by `claude/tools/build-money-task.mjs`; a test fails if they drift)
- [x] Tests: money summary (shared-category bills, marks, biweekly paydays, quarterly/yearly bills, splits, transfers), bill blocks, SQL door, Money e2e light/dark

### Phone check (done when)
- [ ] The Money circle shows the morning after the SQL paste and the morning-run OK
- [ ] A bill due today shows as a block with its amount

## Phase 5 — Polish · built Oct 28 (phone check next)
Buzzing on a locked phone, warmer words, small motion, and a speed check.

### Setup (Anthony, once)
1. Push with GitHub Desktop and wait for Cloudflare → bird-nest → Deployments to show it finished. (Since Oct 29 the helper makes its own push key, kept in its Keys Durable Object: there is no secret to paste. The old VAPID_PRIVATE secret in Cloudflare is unused and can be deleted.)
2. On the iPhone, open Nest from the Home Screen → Settings → Buzz → **Turn on buzzing** → Allow → **Test**, then lock the phone.

### Done
- [x] Buzz (Settings): rest timer done and shutdown, even with the phone locked. A small helper on Cloudflare (`worker/`, one Durable Object per phone) holds the phone's push address and wakes with an alarm on the exact second. Free plan
- [x] Rest timer: plans the buzz when rest starts, moves it on ±15, cancels it on skip. Warm-up timers buzz too ("Walk done — go"); holds don't. Tapping it opens Body
- [x] Shutdown: once each evening at the shutdown time, not on off days, not after you've shut down. Tapping it opens Shutdown
- [x] Push is locked end to end (aes128gcm) and signed (VAPID); the helper makes and keeps its own key (no pasting); it only talks to real push services; each phone has its own id and key
- [x] Words: no screen has a paragraph (the audit crawler now checks: over 16 words or 3 sentences); long task titles show two lines in lists
- [x] Voice: "1 earlier", not "1 late"; a clock, not a warning sign; "Skipped", not "Missed"; "Was due", not "Late"; "Make up a workout"; empty Today says "A clear day"; empty groceries say "All stocked"
- [x] Motion: screens ease in, checks pop when you tap them (not when a list just draws), buttons press in. Off when the iPhone asks for less motion
- [x] Speed: warm open draws Today in ~80 ms (Chromium, full speed) and ~350 ms with the CPU slowed 10×; Body loads 1.5 s later so Today paints first
- [x] Tests: 148 unit (web push checked against node:crypto, buzz plans), Buzz e2e (stubbed iPhone push), helper integration test under `wrangler dev` with a fake push service (26 checks, decrypted with http_ece), audit crawler clean

### Phone check (done when)
- [x] Test buzz arrives on the locked iPhone (Oct 29)
- [ ] Rest buzz arrives on time with the phone locked at the gym; skip cancels it
- [ ] Shutdown buzz arrives at the shutdown time; tapping opens Shutdown
- [ ] 7 days on Nest only, without opening the old apps

## Brain dump, rebuilt for project rants · Oct 22
Rant about your jobs and your week, out loud or typed, one long run-on is fine. Nest splits it, writes each thing as a short task, files it, and offers new projects. All on the phone, offline.

- [x] Reads dictation with no punctuation: starts a new thing at "I need…", "we need…", "then…", "they want…", a second verb ("…the kids room print the coloring sheets…"), "every Monday…"
- [x] Short titles: leads ("I'm going to need to"), fillers ("probably", "sometime"), who asked ("Abby wants me to"), reasons ("because…") and conditions ("once they approve") come out; the full words go in the task's notes. "It" becomes the thing ("cut and install them" → "Cut and install the trim boards"). Names, stores, days and books of the Bible get capitals
- [x] Projects: "Backyard:", "For the Jon Wolfe project,", "jon wolfe kitchen backsplash…", "over at the wolfe place" file everything said about it into that project. A message to someone else ("text Abby") doesn't
- [x] New projects: "I want to build a deck for the Smiths…", "New job for the Hendersons…", "Fence for the neighbors: …" → a "New project" card on top (name editable, switch to skip) with its steps in order. "They want it done before Thanksgiving" becomes its deadline. "Get them a quote" → "Get the Hendersons a quote"
- [x] Days: a day said first covers the sentence ("Sunday I need to… and …"), "Tomorrow:" covers the list, "…and then…" keeps the day, "Monday… Wednesday… Friday" stay in order, "this week" / "this month" / "before Thanksgiving" become deadlines, "wednesday night at 7" is 7 PM, "every other week" repeats. A day that's part of a message ("text Aaron and see if he can help Saturday") isn't when to text
- [x] Other: "the deck stain is peeling" / "it's leaking again" go in the notes; feelings go to Thoughts; groceries to Shopping (even "milk bread bananas" with no commas; not "a babysitter" or "Abby's prescription"); building materials said about a job stay a task in the job; "give around an hour" becomes ~1h
- [x] Review screen: new projects first, then your projects, then Today / Coming up / No date yet / Shopping / Someday / Thoughts. Each row shows its day, time, deadline, repeat, estimate and a note mark. → can move a thing into any project or list
- [x] Things with a time land on the River at that time: today's when you put them away, other days by themselves on that day (once; if you take one off, it stays off)
- [x] Tests: 133 unit (32 rant tests from real-style dictation), e2e checks the new project, its steps in order, the deadline, the River block and Undo

## Debug sweep · Oct 22
Walked every screen at 3 phone sizes in light and dark (`tests/e2e/audit.cjs`, about 80 screens each plus random taps), reviewed the code for Today, sync and Head, and ran Anthony's real data through Claude's door (read-only).

### Setup (Anthony, once)
1. Supabase → SQL editor: paste `supabase/migrations/0004_door_per_item.sql` → Run. (Claude's door skips one bad item instead of failing the whole batch.)
2. Supabase → Authentication → Sign In / Providers: check **Allow new users to sign up** is off.
3. Push "Debug sweep" with GitHub Desktop.

### Fixed
- [x] Today stayed on yesterday after midnight; it now follows the clock (and catches up when the phone wakes)
- [x] Blocks that run past midnight showed "1m"; a block with no start time broke the free gaps (start is now required)
- [x] Body's Start button sat under the ＋; Body's "didn't load" card was hidden behind the frame
- [x] Updates no longer reload the app while you're using it: they install when Nest goes to the background, or on Reload / Check for update
- [x] Offline: the start-up rescue no longer wipes the app files (that left nothing to start from)
- [x] Sheets: every picker and the block sheet have a ✕; a scrolled sheet no longer closes from a tap near its top; the task sheet keeps Done in view
- [x] Typing then closing a sheet (swipe, tap outside, Done) now saves what you typed
- [x] Claude tab: a quick double tap on ✓ applied a suggestion twice; a card decided during a refresh came back
- [x] Sync: one row the cloud refuses (a half emoji, NUL) no longer stops everything else; a new phone joining the account gets Body settings from the cloud instead of overwriting them with defaults; ✓/✕ made while signed out wait instead of being dropped; dismissing a flagged email now really reaches the cloud; Claude's "fixed" notes can't be overwritten by an older copy
- [x] Undoing an edit on a finished task-block no longer reopens the task; reopening a done repeating task no longer leaves two copies
- [x] Restoring a backup no longer brings back old Claude suggestions that could be applied twice
- [x] Head: ＋ on a project or area page files there (it went to Inbox); select mode ends when you leave Head (＋ was hidden everywhere); a cancelled bulk picker keeps the selection; a restored task whose project was deleted lands in Inbox (it was invisible); "Anytime" time of day sticks; archiving a project has Undo
- [x] Plan my day: "Later" on a past-due task moves on; Back no longer bounces. Weekly review: changing a project's status no longer skips the next project, and has Undo
- [x] Double taps on Create (templates), Put away (dump), Ramble save, Start my day and 🌊 no longer add things twice
- [x] Checklist steps: the cursor no longer jumps while typing; Repeat "Every N" and Focus minutes can be cleared and retyped
- [x] Brain dump understands how the phone talks: curly ’ (I’m), "I’m going to need to…", "this upcoming Tuesday", "give around one hour" (becomes ~1h), "need a tarp" → "Get tarp", and "…and then take it to the dump" keeps Tuesday. Quick add offers "Looks like a few things · Sort them" for a long dictation, and grows to fit it
- [x] Easier to read: muted text and small teal/orange labels are darker in light mode; the gold "Important" chip uses dark text; Body's picked days read in dark mode
- [x] Easier to tap: checkboxes, ✕ on chips, free-time gaps, back links and step ✕ have bigger touch areas (same look); icon-only buttons all have names
- [x] Emoji that slipped through (🛋 🏡 ☕ 📆 🧾) are Nest icons now; new "weekend" icon
- [x] Tests: 109 unit, SQL tests for 0004, all e2e pass; `testing.e2e.cjs` checks the new dump, the ✕, saving on close and select mode

### Not changed (on purpose)
- The testing flag can sit over a button: drag it anywhere
- Reports aren't in the backup file (they're big and already in the cloud)

## Fixes from Anthony's first reports · Oct 22
- [x] ＋ in the tab bar looked cut in half: the fade above the tab bar was drawn over it. Now the ＋ sits on top.
- [x] "2/7" on the now card looked off-center: the card had five buttons squeezed in. Now three: Start/Resume, "2/7 ⌄", ⋯ (Open in Body / Open task moved to the top of ⋯).
- [x] Idea → done: swipe a task left in any Head list to delete it; Undo in the toast.

## Now: Testing mode + new Brain dump · built Oct 22

### Setup (Anthony, once)
1. Supabase → SQL editor: paste `supabase/migrations/0003_reports.sql` → Run. (Lets Claude read and close your reports.)
2. Push "Testing mode + Brain dump" with GitHub Desktop.
3. iPhone: ⚙ → Testing → turn on **Testing mode**.

- [x] Testing mode: a draggable flag on every screen (above sheets and full-screen flows). Tap → Looks wrong / Stuck / Broken / Idea, a sentence, optional screenshot from Photos
- [x] Each report saves the screen (HTML), the tab and open sheets, the last 20 taps, any errors caught, the look and version. Syncs to the cloud; Claude reads it with `node claude/tools/reports.mjs` and marks it fixed with a note that shows on the phone
- [x] "Stuck" saves and gets you out (reloads to Today; data is safe). "Stuck? Back to Today" on the report sheet too
- [x] Settings → Testing: the switch, the reports list (Open / Fixed / Later), Copy open reports (to paste into a chat)
- [x] No more trapped screens: every bottom sheet closes with a swipe down or a tap on its grab bar; Head projects, areas, settings and trash have a back link
- [x] Brain dump rewritten: one full screen to empty your head (type or talk, run-on is fine), then Nest separates it into Today / Coming up / No date yet / Shopping / Someday / Thoughts; tap a name to fix, → to move, uncheck to leave out, Put away. Draft is kept if the app closes. Also inside Shutdown and Weekly review
- [x] Tests: 101 unit, SQL tests for the reports door, new e2e `testing.e2e.cjs` (dump + testing + sheet close)

## Now: Design overhaul · built Oct 21, waiting on the phone check

Picked on the design canvas: **G** (Bloom timeline + Flow's task circles), colors **Follow the sun**, Nest's own icons.

- [x] Two looks: **Mist** (light, airy) from sunrise to sunset, **Dusk** (soft slate) at night. Sun times worked out on the phone for Coeur d'Alene. ⚙ → Look: Follow the sun / Light / Dark
- [x] One color per life area everywhere: body teal, stretch sky, warm-up peach, head violet, money gold, people green, home pink, rest indigo, calendar gray
- [x] 85 Nest icons drawn for the app (`src/ui/icons.ts`); "coffee" added Oct 22 for coffee meetings (task words, River blocks, calendar lines, block picker in place of the map pin). Any emoji that reaches the screen (old blocks, Claude's plans, toasts, areas) is swapped for a Nest icon by the JSX runtime (`src/jsx`)
- [x] Font: Plus Jakarta Sans (bundled, works offline)
- [x] Today: big date, week tiles with color bars (swipe for other weeks), task circles (Claude, today's workout, Head tasks, late, to sort, Plan), pill timeline, now card with the current step + Start, "2/5 ⌄" opens all steps, free gaps, small faded calendar lines
- [x] Tab bar: Today · Head · ＋ · Body · Claude
- [x] Head, Body (Fitness skin), Claude, Settings, sheets, step player restyled; new home-screen icon
- [x] Tests: 94 unit tests, e2e phase 2/2-bulk/3/3-offline/4 all pass on the new screens

### Design done-check
- [ ] Looks right on the iPhone in daylight and after sunset
- [ ] Home-screen icon updated (delete + re-add the app if iOS keeps the old one)

## Now: Phase 4 — The Claude loop · code done, waiting on Supabase setup + phone check

Built Oct 16–17, 2026.

### Setup (Anthony, once)
1. Supabase → SQL editor: run `supabase/migrations/0002_phase4.sql`, then `supabase/local/0002b_token.sql` (not in git; the door key's hash).
2. Supabase → Authentication → Sign In / Providers → Email: turn off **Confirm email** (free Supabase can't change its emails, so Nest uses email + password).
3. Commit "Phase 4 Claude loop" and push.
4. iPhone: ⚙ → ☁ Connect Claude → First time here → email + password (save it in iPhone Passwords).
5. Supabase → Authentication → Sign In / Providers: turn off "Allow new users to sign up".

### Phase 4 done
- [x] The door: `nest_gateway()` SQL function (snapshot, propose, cache_calendar, add_mail, approved, mark), token checked by hash, tied to Anthony's account on first sign-in
- [x] The phone's copy goes up to `nest_rows` (every table except photos), offline edits wait and go up later; a week of Body plans goes up for Claude
- [x] Nest never waits for sign-in; ☁ Connect lives in ⚙
- [x] ✓ tab: preview, ✓ applies on the phone (day plan replaces the River, task, rollover, recap, groceries, makeup, swap, weekly review, ramble tasks), ✕ declines; calendar bookings wait for the applier; flagged mail with links
- [x] Calendar events on the River as small faded lines; all-day ones as small chips; hold one to make it yours (timed → a block at its time, all-day → a Head task that day); evening recap card
- [x] Four scheduled tasks created (morning 4:45, applier 7:10/10:10/1:10/4:10/7:10, evening 8:40, Sunday 5:50 PM); prompts in `claude/tasks/`
- [x] Tests: SQL tests in Postgres (`tests/sql/`), 88 unit tests, Phase 4 e2e with a fake Supabase

### Phase 4 done-check (from BUILD.md)
- [ ] Three mornings in a row, the plan is waiting by 5:00
- [x] ✓ replaces the River (e2e) — confirm on the phone
- [x] ✕ leaves it alone (e2e)
- [~] An approved gym booking appears in Google Calendar by the next applier run — retired Oct 30 (applier off; Nest builds the day itself)
- [x] A declined proposal never reappears the same day (enforced in the database; SQL test)

### Not done in Phase 4 (and why)
- ✎ edit on a proposal → tap a card to preview; edit after ✓ on the River
- Restoring from the cloud adds missing rows only (never overwrites the phone)

---

## Phase 3 — Body (Bird Fitness port) · code done, waiting on Anthony's phone check

Built Oct 15, 2026.

### Phone check (Anthony)
1. Commit "Phase 3 Body" in GitHub Desktop and push. Cloudflare deploys in ~1 min.
2. Open Nest on the iPhone → tap "New version ↻" if it shows.
3. Old Bird Fitness → Settings → Export backup. Nest → ⚙ → 🏋 Body → ⬆ Import Bird Fitness backup.
4. Body tab: check your program, last weights and PRs look right.
5. Today: 🏋 tray → 🌊 Add. At the gym, log a set with Wi-Fi off. Lock the phone during rest, unlock, check the timer.

### Phase 3 done
- [x] Bird Fitness runs inside Nest's Body tab (`body.html` + `src/body/`), old code unchanged except `window.claude` → `window.nest`
- [x] Its data lives in Nest's database (`fit` table), in Nest backups, and imports from a Bird Fitness backup (Nest ⚙ or Fitness Setup)
- [x] Nest look: paper and ink, teal for Body, Archivo and Fraunces, light and dark
- [x] Everything from the old app: Today flow, rotation and next workout, logger with warm-up sets, plate math, PRs, swaps, missed workout + makeup, rest timer, stretch player + dose + streak, meal plan, macros, water, recipes, add food, staff lunch, batch prep, taste learning, progress charts, bodyweight, volume, calendar, Sunday recap, gym barcode card
- [x] River: 🏋 tray → 🌊 Add puts 🔥 Warm-up, 🏋 the workout (one step per lift, with today's target, max 7) and 🧘 Cool-down on the River. Rest days get the stretch session
- [x] Logging a lift in Body ticks its River step; finishing the session finishes the block; finishing Warm-up on the River checks it off in Body
- [x] 🏋 Log / Open on a River block jumps to the logger or stretch session
- [x] Rest timer keeps going while you're on Today (⏱ pill), and runs on end time, so a locked phone doesn't stop it
- [x] Groceries: 🛒 One list → 🧠 Send adds the week's Fitness groceries to Head's grocery list (no duplicates; pantry spices skipped)
- [x] Tests: 76 unit tests, e2e for Body (`tests/e2e/phase3.e2e.cjs`) incl. parity with the old app, offline e2e (`phase3-offline.e2e.cjs`)

### Phase 3 done-check (from BUILD.md)
- [x] A full workout logs offline at the gym (automated offline test) — "and syncs" is Phase 4 (phone-only until then)
- [x] Plate math and PRs match the old app on the same input (automated: plates, rounding, targets, warm-ups, PRs, time estimates, 3-week rotation)
- [~] The rest timer survives locking the phone — end-time timer, tested with a jumped clock; confirm on the iPhone
- [x] Groceries merge into one list

### Not done in Phase 3 (and why)
- Sound/vibration when rest ends while the phone is locked → done in Phase 5 (Settings → Buzz)
- Two-way grocery ticks (Head ✓ → Fitness ✓) → one list lives in Head now; say if you want the Fitness checkboxes to follow
- River ticks on lifts don't log sets (they need reps and weight) → use 🏋 Log

---

## Phase 2 — Head (Clearhead port) · done (phone-checked)

Built overnight Oct 15, 2026 (night shift, in Claude's cloud workspace; copied into the repo when the Mac woke).

### Morning check (Anthony)
1. Commit "Phase 1 + Phase 2" in GitHub Desktop and push.
2. When Cloudflare is ready: open the app on the iPhone → Head tab → ⬆ Import Clearhead (Clearhead → Settings → Export JSON first).
3. Check the counts it shows match Clearhead. Then tap 🌅 Plan → ▶ Start my day and see today land on the River.

### Phase 2 done
- [x] Clearhead core ported verbatim (`src/head/core/clearhead.js`): dates, repeat rules, task model + selectors, notes, Quick Add parser, ramble splitter
- [x] Parity tests against Clearhead's own outputs: 26 Quick Add lines, 7 repeat rules, typed dates, ramble splitting, estimates, groceries, notes (`tests/clearhead-parity.test.ts`)
- [x] Store on Dexie with Clearhead's rules: history, reschedule counting, repeat rollover, trash groups (30 days), templates, photos (`src/head/store.ts`)
- [x] Import a Clearhead backup (Head ⚙ or first run). Adds/updates by id, never deletes, safe twice; shows file vs Nest counts
- [x] Lists: Inbox, Today (groups + from earlier + done today), Upcoming (days/weeks/months + repeat previews), Anytime (filters), Someday, Waiting (follow-up text/email/copy), Logbook, Recently deleted, Search
- [x] Projects (cards, next step, stalled), Project view (outcome, client card, sections, notes, photos, complete/hold/archive/template), Areas, Groceries (by aisle/store, clear checked, 🌊 shopping block)
- [x] Task detail: notes with checkboxes, checklist, when/deadline/repeat/list/contexts/estimate/energy/priority/important/waiting, job details + materials, photos, activity, "keeps getting pushed" box
- [x] Quick Add with live highlighting + token chips, Brain dump, Groceries; global ＋ on Today and Head
- [x] Flows: Process Inbox (swipe), Plan My Day (4 steps → River), Weekly Review (7 steps), Shutdown (4 steps + tomorrow planner), Day planner, Focus (end-time timer), What now, Templates, Ramble (on-device sort), Quiet screen
- [x] Bulk select: done / when / move / tag / flag / to top / delete
- [x] River bridge: task → block with steps (checklist, else note checkboxes, else 3 steps); finishing the block finishes the task; undo undoes both; groceries → one shopping block; "Fits today" tray under the River
- [x] Tests: 65 unit tests + 2 e2e scripts (`tests/e2e/`), build passes, no artifact APIs

### Not ported yet (and why)
- Google Calendar events on Today/Upcoming → Phase 4 (calendar_cache from Claude's tasks)
- Claude's smarter ramble sort → Phase 4 (scheduled task proposal). On-device sort works now
- Drag-to-reorder → use ☑ select → ⤒ to the top for now
- Command palette (keyboard) and the 3-screen onboarding → low value on a phone; say if you want them
- Evening shutdown reminder notification → done in Phase 5 (Settings → Buzz)

### Phase 2 done-check (from BUILD.md)
- [x] Every Clearhead box ticked (except the Phase 4 items above)
- [x] Import counts match — checked on the iPhone
- [x] Quick Add gives the same result as the old app on 20+ sample lines (26, automated)

---

## Phase 1 — Shell + River · done (phone-checked)
- [x] Today River: blocks + steps, auto-complete, Next line, step player, block menu, edit sheet, sample day, copy day
- [x] Quiet mode + ⓘ, backup/restore, River trash, undo on everything
- [x] Afternoon times marked "p"; tab bar above River icons

## Phase 0 — Spike · part 1 done
- [x] Skeleton, PWA, tokens, icons, 6-digit-code sign-in (off until Phase 4), gateway, migration 0001 (run in Supabase), legacy copies
- [x] Cloudflare deploy → iPhone install check (https://bird-nest.tonyc-bird.workers.dev)
- [ ] Hello test scheduled task (Phase 4)

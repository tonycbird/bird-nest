# Perch roadmap

**Every session starts by reading this file and ends by updating it** (Status marks below, and one line in the Log at the bottom). If a session changes direction, it says so here first. Details of past work live in PROGRESS.md and DECISIONS.md; this file is the plan.

North star: Perch is what Anthony checks when his day starts (6:00 now) and closes the day with. Trust first, then pull, then features. If something doesn't earn a daily look, it hides.

Order (decided): scheduling until it's healthy → money → grocery (he controls grocery; never add it for him).

Direction (Dec 30, his words: "treat my day like an open hand with opportunity, and the pieces all spread around"): only what's real lands on his day by itself (calendar, work, drives, home, jobs). Everything else is a loose piece he places. Extras (devotional, study, gym, winding down) wait for his yes, the night before. Never fill his day for him again.

---

## Top 5 moves

1. **Live calendar.** Google events in Perch within minutes, and plans said in Perch on Google right away. Today it's a copy refreshed by Claude a few times a day, and plans never reach Google.
2. **One-press brain dump.** iPhone Action button (or lock screen) → talk → sorted, timed, on the calendar. No opening the app, no typing.
3. **Two bookends, one rhythm.** The 4:30 Morning and an evening Shutdown are the whole daily ritual. Fold Plan my day, Weekly review, Process inbox and What now into them.
4. **Close the day for real.** Three rings (Open · One thing · Close), a calm streak where days off count as rest, and a "day closed" moment.
5. **Loose ends, like a good assistant.** One list in the Shutdown: people to confirm, Slack asks, waiting-fors, dates to remember. Then cut the rest (Body, extra flows, Clearhead fields, Claude's Inbox suggestions).

## Why he doesn't open it (blunt)

- **Google already has the truth, and Perch is behind it.** The calendar is a copy Claude refreshes at 4:07, 10:10, 1:10, 4:10 and the evening run (none midday Saturday, when he works). Plans said in Perch stay in Perch: the step that adds them to Google is still waiting for his OK. So Perch can't be trusted as the one place.
- **Opening it isn't rewarded.** No streak, no rings, no "done". A toast and a Now card. Nothing to finish.
- **Too many doors.** Today, Head (10 views, Clearhead fields), Body, Morning, Plan my day, Plan your week, Weekly review, Shutdown, Process inbox, What now, Ramble, Focus, Templates, Talk, the dump. He has to think about where to go.
- **Capture needs the app.** Open, tap Talk, then type or tap the mic. The best apps take a dump from the lock screen or Action button.
- **Claude's suggestions are noise.** Mail and Slack tasks land in the Inbox; he skips them; the Head count nags.
- **Past silence.** The phone stopped syncing for 2.5 weeks (Oct 31–Nov 17) without him noticing. Trust broke.

## Perch today (Dec 12)

**Works:** Today (Now card, next/later, whole day, the usual week that fills itself), Talk (instant answers, tasks, plans, budget check; the rest goes to Claude), brain dump (Cloudflare AI first, phone sorter underneath), lock-screen buzzes (5 AM brief, meeting new/moved/double-booked, leave-by, 10 min before, bills, shutdown), answering invites, Confirm-with-people strip, Plan your week (Sunday), the Morning (devotional reminder, prayer list, your day, dump, one thing), prayer list with notes and hold-to-move, side panel + floating Talk, night look, keyboard fixes.

**Half-built:** plans → Google (template ready, live runs not switched on: needs his OK) · Money (built, Plaid linked, off until he starts January) · Abby's Google Sheet (built Dec 31, X19; needs Money on and the script pasted once) · Claude answers in Talk (arrive at the next run, hours later) · Waiting-for list (exists in Head, never nudges) · appointment-prep step in the morning run (template only).

**Broken or risky:** calendar can be hours stale, and has no midday refresh on Saturdays · a sync stall is only shown on Today · "Nest" still appears in a few buzz words and run prompts · the new home-screen icon needs Perch re-added on the iPhone.

**Dead weight:** Body tab (never used; workouts off) · Ramble, What now, Templates, Focus timer (duplicates of Talk/dump/Now) · Plan my day (duplicate of the Morning) · Weekly review (duplicate of Plan your week) · Head's Anytime/Someday views · task fields for contexts, energy, estimate, priority · Claude mail/Slack tasks in the Inbox · the Sunday "Weekly prep" Claude run (replies where he doesn't look).

**Spots where he has to think, tap twice or type:**
- Capture: open → Talk → type (3 steps). Should be 1 press + talk.
- A plan with someone: say it in Talk → it never reaches Google → he re-enters it there.
- "When are you free?": ask Talk, copy, paste into a text (fine), but no link he can send once and forget.
- Morning: buzz → open → six steps; the dump inside it needs Sort → review → Put away.
- Shutdown: buried in Head's ⋯ menu; the buzz is the only door.
- Slack asks: Inbox → open → decide → place. Every one is a decision.
- Where to go: two rituals do the same job in several places (Morning vs Plan my day, Plan your week vs Weekly review).

## Gap table

| Area | Best-in-class does | Perch today | Gap | Impact | Effort | Cost |
|---|---|---|---|---|---|---|
| Capture | Todoist Ramble: talk, tasks appear live; one press from the Action button, lock screen or widget. Structured: Control Center capture. | Talk + AI dump inside the app (B-) | No capture without opening Perch | H | S | Free (iOS Shortcut + a link) |
| Calendar | Fantastical, Amie, Motion: live two-way sync, natural-language events land on the calendar instantly | A copy refreshed by Claude runs; plans don't reach Google (D) | Live read, instant write | H | M→L | Free (Google Calendar API or the private iCal feed) |
| Scheduling with others | Reclaim, Fantastical Openings, Motion: booking links; Google Calendar's own booking page is free on personal accounts | Free-times text + "Confirm with" strip (C-) | A link to send once; reschedule help | M | S–M | Free (Google appointment schedule: 1 page on personal/Business Starter) |
| Daily rhythm | Sunsama: guided morning plan + evening shutdown; Structured: one timeline; Tiimo: AI turns a dump into a calm day | Morning (new) + Shutdown (buried) + 6 overlapping flows (C+) | Two clear bookends, nothing else | H | M | Free |
| Notifications | Structured/Tiimo: Live Activities, widgets, gentle cues; badges | Strong buzzes: brief, meeting changes, leave-by, 10 min before, bills (B) | No app badge; Claude replies wait hours; no widgets (a home-screen web app can't have them) | M | S | Free (Badging API works for home-screen web apps on iOS 16.4+) |
| Money | Monarch: AI assistant feed, couples household; Copilot: best auto-categorizing, recurring bills, catches price hikes; EveryDollar: paycheck planning, Margin Finder; Rocket Money: subscriptions | EveryDollar-style budget, Plaid feed, bills that can't slip, "can we afford it?" — switched off (C, by choice) | A weekly money recap for both of them; Abby's view | M (later) | M | Free (Plaid Trial: 10 bank links ever) |
| Follow-through / memory | A great EA: preps before meetings, chases loose ends, remembers dates, closes the day; Monarch's AI feed flags what changed | Confirm strip; Waiting list without nudges; Slack asks dumped in Inbox (D) | One "Loose ends" list; dates to remember; meeting prep | H | M | Free |
| Feel / reward | Duolingo streak + Streak Freeze (slack keeps people going); Apple's three rings; Structured's satisfying check-off | Toasts only (D) | Rings, a calm streak with rest days, a closing moment | H | S–M | Free |

## His week, activity by activity (brainstorm, Dec 26)

| What he does | Perch today | The gap | Idea |
|---|---|---|---|
| Gets it out of his head | Talk, the dump, one-press Shortcut | Hands busy (driving, on a ladder) | Name the Shortcut "Perch dump" and Siri runs it by voice. No build |
| Remembers at the right moment | Reminders buzz at a time, or when work starts or ends (new) | Places Perch doesn't know | Later, only if he misses it |
| Opens and closes the day | Morning, Close the day, rings | Unproven: he hasn't used them yet | Push, then two weeks of use |
| Meetings and plans | Live calendar (after 0010) | Can't move or cancel from Perch | X3 |
| Church shifts: walks, rounds, set-up | Checklists come up when the shift starts (new) | None for now | X2 built |
| Sizes, codes, where things are | Perch remembers (new) | None for now | X1 built |
| Handyman Tuesday | Job cards: clock, materials, a text ready to send, who hasn't paid (new) | None for now | X12 built |
| Study in the evenings | A due date becomes evenings (new) | None for now | X4 built |
| People who owe him an answer | Loose ends (new) | None for now | Watch it |
| Abby and the baby | Home block, Date day, prayer list, "Text Abby my week" (new) | None for now | Built |
| Safety team, kids ministry | Calendar only | Same prep every time | X2's checklists fit these too |
| Looks back | Wins at night, last week on Sunday (new) | None for now | X5 built |
| Trusts it | Stale line on Today, a buzz if saving stops, phone and Mac match (new) | Proving it in real use | X6, X7 built |

The test for "fundamental": he closes the day 10 of the first 14 days after the push. If not, fix that before building more.

## Pull features

**1. Talk to it from the lock screen (capture)**
- Trigger: anything pops into his head; one press of the Action button (or a lock-screen shortcut).
- Payoff: he talks; seconds later "5 things: 2 today with times, 1 on your calendar, 2 for Tuesday."
- Beats Google Calendar: Google can't take a rambling dump and turn it into a timed day.

**2. The 4:30 Morning (open the day)**
- Trigger: the 4:30 buzz, already on the lock screen with the day's shape.
- Payoff: in under two minutes: devotional checked, prayer list, today's meetings and who he'll see, weather heads-up for the walks, his one thing. Ring 1 closes.
- Beats Google Calendar: Google shows events; this shows his whole day (routine, tasks, people, weather, prayer) and asks one question.

**3. Close the day (Shutdown, ~7 PM)**
- Trigger: the evening buzz; the side panel's top rhythm after 5 PM.
- Payoff: what he got done (wins first), leftovers moved in one tap, tomorrow's first block and one thing, loose ends handled, "Day closed." Ring 3 closes.
- Beats Google Calendar: Google never ends a day. This is the Clearhead shutdown he loved, with his calendar in it.

**4. Three rings and a calm streak (reward)**
- Trigger: seeing yesterday's closed day; a ring one tap from done.
- Payoff: Open · One thing · Close. A week strip of closed days. His day off (Monday) counts as rest, never as a broken streak.
- Beats Google Calendar: there's nothing to finish in Google.

**5. Loose ends (assistant)**
- Trigger: inside the Shutdown, and as the app badge when something needs him today.
- Payoff: "Confirm Thursday's meeting · a Slack ask from this morning · waiting on a supplier · a birthday this week" — each one tap: text, done, later.
- Beats Google Calendar: Google doesn't chase people or remember what you promised.

## Cut list

Hide (still reachable from Settings → Coming later), don't delete:
- Body tab (workouts are off; never used).
- Ramble, What now, Templates, Focus timer (Talk, the dump and the Now card cover them).
- Plan my day (the Morning replaces it). Weekly review (Plan your week replaces it). Process inbox (fold into the Shutdown).
- Head views Anytime and Someday (keep Inbox, Today, Upcoming, Projects, Find).
- Task fields: contexts, energy, estimate, priority (keep when, deadline, repeat, notes, checklist, Important).
- Claude's mail/Slack tasks in the Inbox → they become Loose ends in the Shutdown (needs his OK to change the runs).
- The Sunday "Weekly prep" run (fold into Plan your week; needs his OK).
- Duplicate Morning doors (strip + Now card + Talk chip): keep the buzz and one card.
- Dead code: the old bottom-bar CSS.

## Roadmap

### Now (next 2 weeks · one build session each)

| # | Item | Done looks like | Status |
|---|---|---|---|
| N1 | Plans reach Google (switch on ADD HIS PLANS in the 3 live runs; his OK) | "Coffee with Marty Friday 3:30" said in Talk is on Google Calendar by the next check | Live Dec 13 |
| N2 | Live calendar read (the Worker reads his calendar's private address every 15 min; free). Check first that The Heart's Google admin allows it; if not, the Claude runs stay and two-way Google moves up | A meeting added in Google shows on Today within 15 minutes, any day including Saturday; the brief still works if Claude's run fails | Built Dec 13. Live after: push, paste 0010, paste the secret address in Settings |
| N3 | One-press dump (an iOS Shortcut on the Action button sends what he says to Perch) | He presses the button, talks 20 seconds, and sees "Sorted: 5 things" without typing | Built Dec 13. Live after: push, make the Shortcut |
| N4 | The Shutdown as the evening bookend (side panel + 7 PM buzz): wins, leftovers, tomorrow, loose ends, prayer | Closing the day takes under 2 minutes and ends with "Day closed" | Built Dec 13 |
| N5 | Rings + calm streak (Open · One thing · Close), week strip, rest days | Today shows three rings; closing all three gets a small celebration; Monday off doesn't break the streak | Built Dec 13. Changed Dec 29: two rings (One thing · Close), no streak |
| N6 | Cut pass (hide the cut list) | The side panel and Head show only what he used this month; nothing is deleted | Built Dec 13 (Settings → Coming later → Extras) |
| N7 | App badge = what needs him today (invites, confirms, bills due, people's asks) | The Perch icon shows a number only when something needs him today | Built Dec 13 |

### Next (after the push, in this order; re-ranked Dec 26)

| # | Item | Done looks like | Effort | Status |
|---|---|---|---|---|
| X1 | **Perch remembers.** "Remember the PF furnace filter is 20×25×4" → later, "what size is the furnace filter?" | A fact he said once comes back in one question, at a job or at church, with no signal | S | Built Dec 26 |
| X2 | **Shift checklists.** One list per work block (Sunday open, Saturday close, building rounds) that comes up when the shift starts and resets each time | Nothing forgotten on a building round; he only taps | S–M | Built Dec 26 |
| X3 | **Two-way Google Calendar.** Plans land in seconds; move or cancel from Perch; Claude's runs stop copying the calendar | "Coffee with Marty Friday 3:30" is on Google before he puts the phone down | L (and about 15 min of setup by him) | Needs his setup |
| X4 | **Study planner.** "Paper due January 9, about 6 hours" → sessions in his Study blocks, caught up when one is missed | No paper starts the night before | M | Built Dec 26 |
| X5 | **Dates to remember** + **a Sunday look-back** in Plan your week (closed days, wins, birthdays ahead) | Dad's birthday comes up a week early, with "Text" and "Add a task" | S | Built Dec 26 |
| X6 | **Perch speaks up when it's stale.** The helper buzzes if the phone hasn't synced for two days | Never another 2.5 silent weeks | S | Built Dec 26 (the phone sets its own alarm; no helper change) |
| X7 | **Two-way sync.** The phone and the Mac hold the same day; the newer edit wins | Something added on the Mac is on the phone in half a minute, and a Mac left closed for a week can't put old things over new ones | M | Built Dec 26. Starts by itself when a second device signs in |
| X8 | **The bird on the wire.** His icon's birds, alive on Today; a nest that grows a twig per closed day; Your wins | He opens Perch to see the bird, and closes the day to add a twig | M | Built Dec 26 |
| X9 | **Feel.** Swipe to finish or move, a tick on iPhone, sparkles, feathers | Clearing the list is satisfying | S | Built Dec 26 |
| X10 | **Out loud.** "Read me my day", answers by voice | He hears his day while the coffee brews | S | Built Dec 26 |
| X11 | **Snap it.** Photos on what Perch remembers, tasks and jobs | He asks and the picture comes back | S | Built Dec 26 |
| X12 | **Job card.** Clock, materials, a total ready to text, who hasn't paid | A Tuesday job is billed before he leaves the driveway | M | Built Dec 26 |
| X13 | **Heads up.** Every dated thing speaks up 30, 14, 7 and 1 day before | No license, application or due date ever surprises him | M | Built Dec 29 |
| X14 | **Low balance.** The day the bank would run short, days ahead | No overdraft he didn't see coming | S | Built Dec 29. Live once Money is on |
| X15 | **Protected time.** A plan over family time gets "Keep it?" | He never gives away an evening by accident | S | Built Dec 29 |
| X16 | **One debt plan.** The day the cards are gone, one question a month | He knows the date, and what an extra $100 does to it | M | Built Dec 29. Needs his balances |
| X17 | **Job money.** Quote, numbered invoice, and a split: taxes, cards, savings, hunting | Every job dollar has a place the day it lands | M | Built Dec 29 |
| X18 | **An open hand.** Today shows only what's real; everything else is a piece he carries where he wants it; extras wait for a yes the night before | He looks his day over in the morning and moves things, without a plan he never followed in the way | L | Built Dec 30 |
| X19 | **Abby's sheet.** A Google Sheet of their buckets, with graphs. It keeps itself up to date; she looks, and asks | Abby opens it any morning and sees what's left in each bucket, and a question she leaves there reaches him in Perch that day | M | Built Dec 31. Live after: push, Money on, the script pasted into a blank Sheet (Settings → Abby's sheet). Never yet run in a real Google Sheet |
| X20 | **Buckets for two.** Add, rename, move, put away; one purchase in several; leftovers that wait; "Cover it from"; by voice | They change the budget themselves, and a Walmart run lands in the right buckets | M | Built Dec 31 |
| X21 | **Money on Sunday.** A page in Plan your week and a text to Abby; "Every month" lists what goes out by itself and what went up | Ten minutes on Sunday and they both know where they are | S | Built Dec 31. Live once Money is on |
| X22 | **Money he can trust.** An audit of every money number and alert against a made-up month with known answers | A wrong number or a missed alert is the worst kind of failure (his words). "To live on" matches the bank every morning of January | L | Done Jan 1: 38 bugs found, 38 fixed. Live after the push |

Also waiting: read the notes on a meeting (All Church Prayer says "Staff Arrival at 5PM", so be there by 5, not 6) · meeting prep card 10 minutes before · Book me (his free Google booking page) · Claude answers in minutes instead of at the next check.

X3 note (looked up Dec 26): Google now has a "Personal" app type for one person's own use: no review, and it doesn't sign out every 7 days. It only works for the Google account that makes it, so it has to be made with anthony@theheart.online, and The Heart's admin can still block it. Test that first.

### Later

- **Money (in order, when scheduling is healthy):** money in the day: the number to live on, payday, sorting in Close the day, a fresh January **(built Dec 27; he turns it on Jan 1)** · buckets for two, Abby's Google Sheet, Sunday's money page, what goes out every month **(built Dec 31: X19–X21)** · the money audit **(done Jan 1: X22)** · then: January is the shakedown. Fix what's wrong with real numbers before anything new.
- **Grocery (only when he says):** a shared list with Abby; meals → list.
- **Maybe:** a native wrapper (widgets, Live Activities, Action-button intent). Costs the $99/year Apple developer fee — only if the web app hits a wall.

## Costs to watch

All of the above is free. Notes: Claude's scheduled runs use his Claude plan's usage, and a live calendar read cuts most of them. Workers AI stays inside the free 10,000 a day (capped at 60 sorts a day for him). Plaid's free Trial allows 10 bank links ever. Google's booking page is free for one page on a personal or Business Starter account; more needs a paid plan. The only paid item anywhere here is the "Maybe" native wrapper ($99/year).

## Sources (looked up Dec 12, 2026)

- Todoist Ramble (Action button, lock screen, free 10 a month): https://www.todoist.com/help/articles/dictate-to-add-tasks-with-ramble-P1Raq7vVF
- Sunsama (morning plan + shutdown, no free plan): https://www.morgen.so/blog-posts/sunsama-pricing
- Reclaim plans (free Lite: habits, 1 booking link, 1-week range): https://reclaim.ai/pricing
- Structured (Replan, AI draft, Live Activities): https://apps.apple.com/app/structured-daily-planner/id1499198946
- Tiimo (AI co-planner turns a brain dump into a calm day; iPhone App of the Year 2025): https://tiimoapp.com/
- Fantastical (Openings booking links, pricing): https://morgen.so/blog-posts/fantastical-pricing
- Google appointment schedules (one free booking page): https://support.google.com/calendar/answer/11608416
- EveryDollar 2026 (Premium $79.99/yr, Margin Finder): https://www.thepennyhoarder.com/budgeting/everydollar-app-review/
- Monarch AI features: https://help.monarch.com/hc/en-us/articles/16116906962452-About-the-Monarch-AI-Assistant
- Copilot (recurring, price changes, $95/yr): https://copilot.money/pricing/
- Rocket Money price-increase alerts: https://www.rocketmoney.com/learn/personal-finance/is-there-an-app-that-can-tell-me-when-my-subscription-price-increased
- Duolingo streaks and Streak Freeze: https://blog.duolingo.com/how-duolingo-streak-builds-habit
- Badging for home-screen web apps (iOS 16.4+): https://webkit.org/blog/14112/badging-for-home-screen-web-apps/

---

## Log

- 2026-12-12 · Review written (no code changed). Top 5, gap table, pull features, cut list and roadmap above. Waiting for Anthony to pick what to build first. Open: his OK for N1 (ADD HIS PLANS in the live runs).
- 2026-12-13 · He said "Let's do this all!" N1 live (plans step on in the 3 runs). N2–N7 built and tested in the cloud (Live calendar + 0010, One-press dump, Close the day, rings + streak, Extras cut, icon badge). Open: copy to the Mac and his push; paste 0010; paste his calendar's secret address (Settings → Your day); make the Shortcut (Settings → One-press dump). Next session: check the first live reads, then start Next (two-way Google or Book me).
- 2026-12-14 · His Talk screenshot: a spoken to-do list became "What time…?". He asked for the dump to be bulletproof ("the bread and butter of this app") and said he won't push for a while. Built on top: lists in Talk go straight to the dump, sorted; dictation fixes (Bible references, write/Wright); sorter tuned to his speech and held to 1,900 generated spoken lists; AI given his Dec 14 dump. Everything still unpushed: the bundle (perch-update.tar.gz) covers all of it. Open: same as Dec 13 (push, paste 0010, secret address, Shortcut).
- 2026-12-15 · He asked for a weekly Date day on Monday or Tuesday, for their It's a date! gift box. Built: Sunday's Plan your week asks which day; that day a 9:00 buzz and a Today line say "Pull a card from It's a date!" (tap done); if Sunday is skipped, Monday asks; Talk takes "date day Tuesday". No set time, nothing saved, as he picked. Rides in the same unpushed bundle. Open: same as Dec 13 (push, paste 0010, secret address, Shortcut).
- 2026-12-26 · Back after 10 days, nothing pushed yet. He asked for the Morning's sunrise to imitate the day's weather. Built: clear, partly, cloudy, fog, drizzle, rain, freezing rain, snow, storms, plus frost and heat (src/ui/Sky.tsx). The cloud workspace had been reset; rebuilt from GitHub + the bundle, nothing lost. Rides in the same unpushed bundle. Open: same as Dec 13 (push, paste 0010, secret address, Shortcut).
- 2026-12-26 (later) · He asked what else to build before the push, for tests on all platforms, and a brainstorm. Tests found real faults, all fixed: rings never filled, "remind me at 5" never buzzed, "done with…" and "undo that" made new tasks, and more (PROGRESS). Added on the way: reminders that buzz, check-offs and undo by voice, "Chris owes me…". Brainstorm and a re-ranked Next above. Advice given: build nothing more before the push. Next session: ask how the first days went, then X1.
- 2026-12-26 (night) · He said "Start on perch remembers. Just keep building and building… bulletproof this thing!" Built: X1 Perch remembers, X2 checklists, X4 study planner, X5 dates + Sunday look-back, X6 sync watch, X7 two-way sync between his devices. Today shows three lines at most. Bug hunt: 282 everyday phrases read one by one, 13 kinds fixed ("push the filters to Friday", "Dave got back to me", "cancel the haircut"…), each now said and undone for real in a test. All suites pass (PROGRESS). Everything still unpushed. Open: push, paste 0010 (it changed: paste the newest copy), secret address, Shortcut, Buzz on. Next session: ask how the first days went; build nothing new until he has used it.
- 2026-12-26 (later still) · He said he has 4 days before the push and wants it "so fun to work with". Built: X8 the bird and his nest + Your wins, X9 feel (swipes, tick, sparkles), X10 out loud, X11 photos (they sync now), X12 job cards, a timer on Today, "Text Abby my week", jokes. All suites pass (PROGRESS). Everything still unpushed. Open: same as above (push, paste the newest 0010, secret address, Shortcut, Buzz on). New for him: name the bird; turn on chirps if he wants them (Settings → Look). Next session: ask how the first days went.
- 2026-12-26 (evening) · "Could we design the bird to be legit?" X8 redrawn: a mountain bluebird (Idaho's state bird), her, a fledgling, all outfits, the nest and treasures, and real bird movement. Suites pass (PROGRESS). Still unpushed; open items the same. Next session: ask if he likes the bird, then the meeting prep card if he says go.
- 2026-12-27 · He asked how to bring money in, then: "Yes, I want to optimize our finances through our daily setting." Built, switched off: money in the day (PROGRESS). Plan: push now, use it this week, turn Money on January 1 (three paychecks that month), Sunday money page mid-January, then Abby's Sheet and retiring Bird Budgeting's checks (needs his OK). If he isn't closing his days by Jan 1, wait. Suites pass. Still unpushed; open items the same. Next session: ask how the days went and whether January is on.
- 2026-12-28 · He asked "What design aspects need a bit of work? Is this all very fluid when it comes to design?" Reviewed 35 screens in both looks; no code changed. Verdict: one look, but movement is uneven and Today is heavy at the bottom. Proposed polish pass, in order (waiting for his yes): 1) Today's white strips go quiet, line up with the rows above, and Talk stops covering them; 2) sheets and flows ease out when they close, and flow pages slide (today both cut in one frame); 3) empty pages in Close the day skip themselves; 4) one set of sizes (31 text sizes and 36 corner roundings today), one header, one close button; 5) small ones: the Important row in a task, Sort's place in the Morning, the muddy amber cards at night, "River" in his words. Found on the way: "start the Smith job, deck repair" becomes a task instead of a job card. Next session: if he says yes, build the pass before anything new.
- 2026-12-28 (later) · He said "Let's make this flowey! I really enjoy the soft flow apps. Things that feel streamline and are designed to be airy." Built the polish pass as "Soft" (PROGRESS): everything eases in and out, one scale of sizes and corners, no outlines or capitals, an airier Today, one button at the foot of every flow, empty pages skip, dusk over Close the day, and the Smith job phrase. All suites pass, 82 screens checked in both looks. Still unpushed; open items the same (push, paste the newest 0010, secret address, Shortcut, Buzz on; Jan 1: Money on). Next session: ask how it feels on his phone, and whether he's closing his days.
- 2026-12-29 · He asked "What else is this app missing?" Nothing built. Checked: GitHub still has Dec 12's version. Answer, in order: 1) him using it (push, then a week of real days); 2) a meeting prep card with what he last said and owes each person; 3) moving or cancelling a plan from Perch (X3, needs his setup); 4) Abby has no view; 5) handyman ends: a quote before the job, income and miles after (neither exists). Suggested: push, a week of use, Money on Jan 1, then the prep card.
- 2026-12-29 (later) · He asked for a full product review ("You are the product strategist for Perch"). No code changed; he approves the list first. Report: https://claude.ai/artifact/PEmr1DfAQLaD1DXdNDHN7L. Proposed order: 1) Heads up (30, 14, 7, 1 day for every dated thing, plus Talk fixes for due dates, repeats and wrong answers; build prompt is in the report), 2) low-balance warning days ahead (after Money is on), 3) protected family, faith and rest time, 4) one debt plan, 5) job money with a split. Cut: the streak, faith as a ring, 13 menu doors to 7, Head's own Today, Body, Bird Budgeting after January. Faults found in Talk, not fixed: "due June 5" lands on today, "every morning at 5" becomes 5 PM once, debt questions get a wrong answer, dinner books over family time. Waiting on him: his yes, card balances, rates and minimums, student loan details, handyman hours, gear plans, his split. Bird Budgeting's page is public; he was told, not changed.
- 2026-12-29 (night) · He said "Let's make it private yes. Also I don't use bird budgeting anymore as perch has been integrated. Let's build the top 5 next." All five built and tested (PROGRESS): Heads up, low-balance warning, protected time, one debt plan, job money. Still unpushed, same bundle. Bird Budgeting is private now (checked that night: only he can open it). Waiting on him: push; paste the newest 0010 (it changed again); secret address; Shortcut; Buzz on; Money on Jan 1; each card's balance, rate and minimum; the student loans' details; his yes or no to marking family time as Busy on Google (after the live calendar works). Later that night he said "Turn off all bird budgeting": its two scheduled tasks (Tuesday check-in, Wednesday bill email scan) are off, not deleted; its data is untouched. Next session: build nothing new until he's used it a week; ask what he skipped.
- 2026-12-29 (midday) · **Pushed.** He linked the Mac, the bundle went into his folder, and he pushed "Top five" (79a623c). Checked: GitHub matches the tested version and the live site serves it. His iPhone still showed the old "Nest" name and B icon: iOS keeps the name and icon from the day it was added, so he was given steps to add Perch fresh, check it, then delete the old one. He then said all steps are done. Seen from here: 0010 is in, and a device synced seconds before the check (22 blocks, 13 tasks up there). Not seen from here: the live calendar's own line, Buzz on the new icon, and whether he reset the secret address after pasting it in chat. Next: his answers to those three, then a week of use.
- 2026-12-29 (evening) · He sent a Talk screenshot and a recording: a 6:30 AM meeting went on his calendar at 6:30 PM, the date box picked a day by itself, and "I really really hate all the voices that sound super robotic." He asked for the brain dump to be as smooth as possible and to take all the time it needs. Built as "Heard right" (PROGRESS): times and days the way he says them, day and time boxes that wait for him, no phone voice (one natural Cloudflare voice, or quiet), the dump sorted on the phone with the AI only double-checking. Worst faults found on the way, all fixed: dumps sent over from Talk were sorted as if he had no lists; one shared word threw things into projects ("wash the truck" in "Truck bed build"); a task moved or finished from the list stayed on Today; "staff meeting Monday and Wednesday" was one plan; "skip the gym" skipped only the warm-up; the same thing said twice became two; Thursday's tasks were offered on Tuesday. 1,425 unit tests (Pacific and UTC), every browser walk, Safari's engine. Honest: on 30 dumps it had never seen, about four rows in five were right before mending. Not testable from here: how the voice sounds and the AI's second look. Unpushed: the bundle is ready; the Mac couldn't be reached that evening. Waiting on him: the push; his yes to fix the TJ meeting on Google (Dec 30, 6:30 PM should be 6:30 AM); whether he reset the secret address; card balances; Money on Jan 1. Next session: ask for the next dump that came out wrong, word for word, and add it to tests/fresh-dumps.ts.
- 2026-12-30 · He sent Today at 6:02 AM: "The layout of today is so strange? And doesn't make sense. Also remember I haven't worked out since we started this. So how can we design it about what I'm actually doing? And allowing the fluff to be accepted the night before?" Then: "in the morning I want to be able to review my day, and make changes to where I see fit. I begin my day around 6am now. So stop being so locked into things, and treat my day like an open hand with opportunity, and the pieces all spread around." Built: Today is an open hand (PROGRESS, X18). Only what's real lands by itself; devotional, study, the gym and winding down wait for his yes the night before; everything else is a loose piece he holds and carries, flicks, or taps into place; the Morning and Close the day use the same board; his day starts at 6:00, and the buzz and the brief wait for it (the scheduled brief itself wasn't touched). Worst faults found on the way, all fixed: the new Today's style names changed other screens (a test guards that now); a bill due today was gone from the day by 7:45 AM; meeting names were chopped at 48 letters; "Open until 6:30" at six in the morning meant tonight. 1,583 unit tests (Pacific and UTC), every browser walk, nine device sizes, a crawl of 440 screens with random taps, Safari's engine, and the helper run for real. Not testable from here: how carrying feels under his thumb. Unpushed, in one bundle with "Heard right"; his Mac was asleep all morning. So he can try it on his phone first, on a made-up Wednesday: https://claude.ai/artifact/5nRKuJTfU33UWStymHPAKh (private; built by scripts/practice/build.sh). Waiting on him: the push; tonight's wrong TJ event (6:30 PM, it was this morning); whether he reset the secret address; card balances; Money on Jan 1. Next session: ask how the first open morning felt, and which extras he really picks; drop the ones he doesn't.
- 2026-12-31 · **Pushed.** He pushed "Open Hand" (975e2ce, 7:33 AM). Checked: GitHub matches the tested copy file for file, and the live site serves it. The practice page is at https://claude.ai/artifact/5nRKuJTfU33UWStymHPAKh. Then he asked: "My wife is ready to attempt budgetting. How close are we to finalizing money?" Nothing built yet. Checked in the code: Money works and is only switched off (Settings → Coming later → Money; it offers January now, and three paychecks count toward it: Dec 25, Jan 8, Jan 22). Missing for two people: 1) Abby has no way in (the budget and the sorting already sync between devices on one sign-in, so her phone needs a "just Money" mode, not a new database); 2) no way to add, rename or hide an envelope; 3) no way to split one purchase; 4) leftovers don't roll into the next month. Only ever tested with made-up numbers. Proposed: they plan January together on his phone, those four get built next, card balances from him. She has liked Google Sheets for budgeting before, so ask her which she wants.
- 2026-12-31 (later) · He answered: "remember that I wish to build an updating spreadsheet with graphs on google drive for my wife to look at and question. Then Perch will update it daily in the morning to indicate our buckets." So Abby's side of Money is a Google Sheet, not Perch on her phone (X19). Saved to memory; nothing built. His word is "buckets": use it with him and on the Sheet. Checked, for whoever builds it: the bank's purchases are already in the helper (every 3 hours), and the buckets, the plan and his sorting sync to his database, so the helper can work the numbers out each morning with no phone open (money-core.js is plain rules); it needs one small database step first, because the helper can't read budget rows yet. The Google Sheets connector can fill cells, draw charts and read comments, but can't make a new file, so he makes a blank one. Don't let the Sheet fetch its own numbers (IMPORTDATA): Google checks only once an hour while it's open, so she could open to yesterday's. Filling it from Claude's morning run changes a scheduled task: ask first. Graphs in blue and amber with words on them, never color alone. The file belongs in his personal Google account, not The Heart's, and he shares it with Abby himself. Still missing in the budget itself: add or rename a bucket, split a purchase, leftovers that roll over. Waiting on him: his go; Money on and January started; the blank Sheet's link; card balances.
- 2026-12-31 (afternoon) · He said "lets go ahead and accomplish some roadmap items." Built, all for Money with Abby (PROGRESS, X19–X21): 1) buckets he can add, rename, move and put away, also by voice ("move $40 from dining to groceries"); 2) one purchase split across buckets; 3) leftovers that wait for next month, and numbers he sets stay his; 4) Abby's Google Sheet with graphs and a blue column for her questions, which buzz his phone, with his answers landing next to them; 5) Sunday's money page with a text to Abby, and "Every month". The sheet turned out simpler than this morning's note: **no database step and no change to Claude's morning run.** One script, pasted once into a blank Sheet, asks Perch every hour and whenever it's opened. Once January has begun on his phone, Money comes on by itself on his computer, where the sheet gets set up. Worst fault found on the way, fixed: anything opened from inside the Morning, Close the day or Plan your week ("2 invites to answer") opened behind the page, so the tap did nothing. 1,674 unit tests (Pacific and UTC), every browser walk (57), a crawl of every screen, Safari's engine, and the helper run for real. Not testable from here: a real Google Sheet, and his real numbers. If Google blocks the script on his account, Claude's morning run can fill the sheet instead (ask first; it changes a scheduled task). Unpushed: the files are in his Mac folder, checked, waiting for GitHub Desktop. Waiting on him: the push; Money on and January planned with Abby; the sheet set up on the computer, in his own Google account; card balances; whether he reset the secret address. Next session: ask what looked wrong in Money or on the sheet, and fix that before anything new.
- 2027-01-01 · He asked for an audit of Money: find every bug first, then fix, then prove it ("A wrong number or a missed alert is the worst kind of failure"). Report: https://claude.ai/artifact/7JBEapqfE9tmEb4fosrJQF. Method: a made-up January whose right answers are worked out by separate code, lived through the real app. Before: "to live on" wrong on 32 of 37 mornings, 9 of 25 bill alerts lost. 38 bugs, all fixed, each with a test that failed before; the month is now right every morning and every alert comes once (PROGRESS, DECISIONS, X22). Worst one: a bill counted as paid by calendar month and bucket; now each payment pays one due day. He was asked four things and wrote "do all upgrades": taken as yes to all. All suites pass, and a phone and a helper moved over from the live version in the middle of a month lost nothing. Files are in his Mac folder, ready to push (Dec 31's buckets, splits and Abby's sheet go out with them). Backup of the version before: git tag `before-money-fixes`. Next: he makes a backup in Settings, pushes, and for the first week looks at the bank next to "to live on". A bill he pays from another account needs his tap on Paid. Not testable from here: his real bank, his lock screen, Abby's real Google Sheet. Next session: ask what didn't match his bank, and fix that before anything new.

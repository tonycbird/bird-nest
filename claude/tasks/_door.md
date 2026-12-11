# The door (shared by every Bird Nest task)

Every call is one POST. Use exactly this shape (curl is fine):

```
curl -s -X POST "<SUPABASE_URL>/rest/v1/rpc/nest_gateway" \
  -H "apikey: <ANON_KEY>" -H "Content-Type: application/json" \
  -d '{"token":"<TOKEN>","action":"ACTION","args":{...}}'
```

The reply is JSON with `"ok": true`. If `ok` is false, or the call fails, stop and say why in one line. Never guess app data.
An item the database can't read (a bad date, a bad id) is skipped on its own and counted in `skipped`; the rest still go in. If `skipped` is more than you expected, say so in one line.

Actions:
- `snapshot` (args `{}`): today, tomorrow, tz, blocks (with steps), open tasks, areas, projects, `body` (the next 7 days of workouts and stretch, already worked out by the app, plus `missed`), `prefs` (gym_days 0=Sun, gym_time, plan_time), calendar, pending proposals, `decided_today`.
- `propose` (args `{"items":[...]}`): each item `{"kind","payload","reason","dedupe_key","day"}`. Same kind + dedupe_key on the same day is skipped, so a ✕ never comes back that day.
- `cache_calendar` (args `{"from","to","events":[{"google_id","day","start","end","title","all_day","calendar","rsvp","updated","location","drive_min"}]}`): replaces the cached events for those days. Times are HH:MM local. `calendar` is the name of the calendar the event is on. `rsvp` is his own answer (his attendee entry with `self: true`: accepted, tentative or needsAction; "accepted" when there are no attendees or he organized it). `updated` is the event's `updated` time exactly as Google gives it. `location` is the event's location as Google gives it (leave it out if there is none). `drive_min` is your estimate (see DRIVE TIMES). With these, Nest buzzes him by itself when a meeting today or tomorrow is new, moves, overlaps another one, or when it's time to leave (9 PM to 5 AM it stays quiet).
- `notify` (args `{"items":[{"key","title","body","time"}]}`, migration 0006): a buzz on his lock screen. `key` keeps it to once (the brief: "brief:YYYY-MM-DD"), `time` "05:00" = that time today (already past: now). Title 40 characters or fewer, body 220 or fewer. The reply says `queued` and `phone_linked` (false = his phone hasn't linked the buzz helper yet).
- `answers` (args `{}`): his answers from the phone waiting to go to Google: `items` of `{"id","google_id","day","title","answer"}` (answer is accepted, tentative or declined).
- `answered` (args `{"items":[{"id","ok","note"}]}`): mark each one sent (`ok: true`) or failed (`ok: false`, with a short note).
- `add_mail` (args `{"items":[{"received","from","subject","ask","due","link"}]}`): a summary line and a link only. Never a body.

Talk (migration 0008) has its own narrow door, `nest_talk(token, action, args)`: `list` (what he said in Nest's Talk sheet that's waiting, plus recent answers) and `reply` (`{"items":[{"id","reply","do"}]}`; each answer buzzes his phone). The full TALK step is in brief.md, calendar.md and evening.md.

Proposal payloads the app understands (Nest applies these two by itself; anything else is set aside):
- `task`: `{"title","notes","when","due","est","area","link"}`. It lands in his Head Inbox.
- `grocery`: `{"items":[{"name","amt"}]}`. It goes on his grocery list. Off since Dec 9 (groceries are set aside until he turns them on in Settings → Coming later): never send one.

Style rules for anything Anthony reads: steps are 6 words or fewer, 2 to 7 steps a block. Symbols first. Warm, no guilt, no streak talk. One win first.

## Testing mode reports (Anthony's ⚑ flag)
Reports live in `nest_rows` (tbl `reports`) and come through their own door, `nest_reports(token, action, args)`
(migration 0003): `list` (args `{"status":"open|fixed|later|all","full":true}`) and `mark` (args `{"items":[{"id","status":"fixed|later|open","note"}]}`).
In a coding session: `node claude/tools/reports.mjs list`, `pull <dir>` (saves the screen HTML + photo to redraw), `mark <id> fixed "what changed"`.
The note shows on Anthony's phone under the report.

## Money (Phase 6)
The money summary has its own narrow door, `nest_money(token, action, args)` (migration 0005): `put` (args `{"summary": {...}}` from claude/tools/money.mjs) and `get`.
The full steps are in `claude/tasks/money.md` (built from money.template.md; the morning prompt's `<MONEY>` is that file with the door filled in).


The Plans door (migration 0009, Dec 11) is the same shape, POST to `/rest/v1/rpc/nest_adds`:
- `list` (args `{}`): `items` of `{"id","title","day","start","end","all_day","location"}`: plans he made in Perch, waiting to go on his Google Calendar (anthony@theheart.online).
- `done` (args `{"items":[{"id","ok","google_id","note"}]}`): mark each one added (`ok: true` with the new event's id) or not (`ok: false`, with a short note).
Only the brief, Calendar + Slack and Evening runs add them (ADD HIS PLANS), with no guests and nothing sent to anyone.

-- 0006: change alerts, the brief, the courier. Run after phase4.test.sql (token claimed by user 1111…).
\set ON_ERROR_STOP 1
-- Pick a time zone where it's the middle of the day right now (not the quiet hours), so the test never depends on the clock.
do $$ declare z text; begin
  select 'Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end into z
    from generate_series(-12, 12) o
   where extract(hour from now() at time zone ('Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end)) between 9 and 16
   limit 1;
  insert into public.settings (user_id, tz) values ('11111111-1111-1111-1111-111111111111', z)
  on conflict (user_id) do update set tz = excluded.tz;
  perform set_config('t.tz', z, false); -- the test reads it back as anon (settings rows are private)
end $$;

-- Tomorrow's study block (his usual week) is on the River.
do $$ declare tz text := (select tz from public.settings where user_id = '11111111-1111-1111-1111-111111111111');
              tm text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD'); begin
  insert into public.nest_rows (user_id, tbl, id, data, day) values
   ('11111111-1111-1111-1111-111111111111', 'blocks', 'study-tm',
    jsonb_build_object('id', 'study-tm', 'day', tm, 'start', '19:30', 'end', '20:15', 'title', 'Study', 'status', 'open',
                       'source_type', 'week', 'source_id', tm || '|study', 'deleted_at', null), tm);
end $$;

-- Claude's door (checked here as the owner so the test can look inside the private outbox; anon is checked below).
do $$
declare
  r jsonb; n int;
  tz text := current_setting('t.tz');
  td text := to_char(now() at time zone tz, 'YYYY-MM-DD');
  tm text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  mine text := 'anthony@theheart.online';
  fresh text := to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"');
  cal jsonb;
begin
  -- 1. An old meeting Nest hadn't looked at before: remembered, not news.
  -- 2. A new invite tomorrow evening, unanswered, on top of study: news.
  -- 3. A new event on the church's shared calendar: not his, no buzz.
  cal := jsonb_build_array(
    jsonb_build_object('google_id', 'old1', 'day', tm, 'start', '10:00', 'end', '11:00', 'title', 'Staff Chapel', 'calendar', mine, 'updated', '2017-12-05T20:59:13Z', 'rsvp', 'accepted'),
    jsonb_build_object('google_id', 'new1', 'day', tm, 'start', '19:30', 'end', '20:30', 'title', 'Security team huddle', 'calendar', mine, 'updated', fresh, 'rsvp', 'needsAction'),
    jsonb_build_object('google_id', 'church1', 'day', tm, 'start', '12:00', 'end', '13:00', 'title', 'Church thing', 'calendar', 'heartofthecitychurch@gmail.com', 'updated', fresh));
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', td, 'to', tm, 'events', cal));
  assert (r->>'cached')::int = 3, 'three cached: ' || r::text;
  select count(*) into n from nest_private.outbox where user_id = '11111111-1111-1111-1111-111111111111';
  assert n = 1, 'only the new invite buzzes, got ' || n;
  assert (select title from nest_private.outbox where key like 'cal:new:new1:%') = 'New meeting tomorrow', 'title';
  assert (select body from nest_private.outbox where key like 'cal:new:new1:%') = '7:30–8:30 PM · Security team huddle. Not answered yet. It lands on study; Perch will move study if there''s room.',
         'body: ' || (select body from nest_private.outbox where key like 'cal:new:new1:%');
  assert (select rsvp from public.calendar_cache where google_id = 'new1') = 'needsAction', 'rsvp kept';

  -- The same copy again: nothing new.
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', td, 'to', tm, 'events', cal));
  assert (select count(*) from nest_private.outbox) = 1, 'no repeat';

  -- The huddle moves earlier: one "moved" buzz, clear of study now.
  cal := jsonb_set(cal, '{1,start}', '"18:00"'); cal := jsonb_set(cal, '{1,end}', '"19:00"');
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', td, 'to', tm, 'events', cal));
  assert (select count(*) from nest_private.outbox) = 2, 'moved buzz';
  assert (select body from nest_private.outbox where key like 'cal:moved:new1:%') = '6:00–7:00 PM · Security team huddle. Not answered yet.',
         'moved body: ' || (select body from nest_private.outbox where key like 'cal:moved:new1:%');
  assert (select title from nest_private.outbox where key like 'cal:moved:new1:%') = 'Meeting moved · tomorrow', 'moved title';

  -- The snapshot shows his answer.
  assert (select count(*) from jsonb_array_elements(public.nest_gateway('test-token', 'snapshot')->'calendar') e
           where e->>'rsvp' = 'needsAction') = 1, 'snapshot rsvp';

  -- The 5 AM brief. Once per day.
  r := public.nest_gateway('test-token', 'notify', jsonb_build_object('items', jsonb_build_array(
         jsonb_build_object('key', 'brief:' || td, 'time', '05:00', 'title', 'Wed · 2 meetings', 'body', '8:30 Staff Chapel · 12:00 Staff Lunch.'))));
  assert (r->>'queued')::int = 1 and (r->>'phone_linked')::boolean = false, 'brief queued: ' || r::text;
  r := public.nest_gateway('test-token', 'notify', jsonb_build_object('items', jsonb_build_array(
         jsonb_build_object('key', 'brief:' || td, 'title', 'again'), jsonb_build_object('key', 'x', 'title', ''))));
  assert (r->>'queued')::int = 0 and (r->>'skipped')::int = 2, 'brief once, empty title skipped: ' || r::text;
  assert (select tag from nest_private.outbox where key = 'brief:' || td) = 'morning', 'brief tag';

end $$;
set role anon;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false);
do $$ begin
  -- The helper can't take anything before the phone links it.
  assert (public.nest_courier('helper-secret', 'take')->>'ok')::boolean = false, 'not linked yet';
  assert (public.nest_gateway('test-token', 'notify', '{"items":[]}')->>'ok')::boolean, 'anon can use notify';
end $$;
reset role;

-- Quiet hours: a new meeting late at night is remembered, but doesn't buzz.
do $$ declare z text; r jsonb; tm text; begin
  select 'Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end into z
    from generate_series(-12, 12) o
   where extract(hour from now() at time zone ('Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end)) = 23
   limit 1;
  update public.settings set tz = z where user_id = '11111111-1111-1111-1111-111111111111';
  tm := to_char((now() at time zone z) + interval '1 day', 'YYYY-MM-DD');
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(
         jsonb_build_object('google_id', 'late1', 'day', tm, 'start', '09:00', 'end', '10:00', 'title', 'Late add', 'calendar', 'anthony@theheart.online',
                            'updated', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')))));
  assert (select count(*) from nest_private.outbox where key like 'cal:new:late1:%') = 0, 'quiet at night';
  assert exists (select 1 from nest_private.seen where google_id = 'late1'), 'but remembered';
end $$;

-- The phone links the helper (signed in), then the helper takes what's waiting.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false), set_config('request.jwt.claim.role', 'authenticated', false);
do $$ begin
  assert not public.nest_link_courier('not-a-hash'), 'bad hash refused';
  assert public.nest_link_courier(encode(extensions.digest('helper-secret', 'sha256'), 'hex')), 'linked';
end $$;
reset role;
insert into nest_private.outbox (user_id, key, title, at) values ('11111111-1111-1111-1111-111111111111', 'stale', 'Too late', now() - interval '3 hours');
set role anon;
select set_config('request.jwt.claim.sub', '', false), set_config('request.jwt.claim.role', 'anon', false);
do $$ declare r jsonb; begin
  assert (public.nest_courier('wrong', 'take')->>'ok')::boolean = false, 'wrong secret';
  r := public.nest_courier('helper-secret', 'take');
  assert (r->>'ok')::boolean, 'take ok';
  assert jsonb_array_length(r->'items') = 3, 'two alerts + the brief: ' || r::text;
  assert exists (select 1 from jsonb_array_elements(r->'items') i where i->>'id' like 'brief:%' and i->>'tag' = 'morning'), 'brief id';
  assert exists (select 1 from jsonb_array_elements(r->'items') i where i->>'id' like 'o:%' and i->>'title' = 'New meeting tomorrow'), 'alert id';
  assert not exists (select 1 from jsonb_array_elements(r->'items') i where i->>'title' = 'Too late'), 'stale not sent';
  assert jsonb_array_length(public.nest_courier('helper-secret', 'take')->'items') = 0, 'taken once';
  assert (public.nest_gateway('test-token', 'notify', '{"items":[]}')->>'phone_linked')::boolean, 'door sees the link';
end $$;
reset role;
do $$ begin assert (select dropped from nest_private.outbox where key = 'stale'), 'stale set aside'; end $$;
-- Strangers can't read the outbox.
set role authenticated;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin
  begin perform count(*) from nest_private.outbox; assert false, 'outbox must be private';
  exception when insufficient_privilege then null; end;
end $$;
reset role;
select 'secretary: all passed' as result;

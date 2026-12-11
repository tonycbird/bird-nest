-- 0007: leave-by buzzes, double-bookings, his answers to invites. Run after secretary.test.sql (helper linked).
\set ON_ERROR_STOP 1
-- Midday somewhere, so nothing depends on the clock (secretary.test.sql left a late-night zone behind).
do $$ declare z text; begin
  select 'Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end into z
    from generate_series(-12, 12) o
   where extract(hour from now() at time zone ('Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end)) between 9 and 15
   limit 1;
  update public.settings set tz = z where user_id = '11111111-1111-1111-1111-111111111111';
  perform set_config('t.tz', z, false);
end $$;

do $$
declare
  r jsonb;
  tz text := current_setting('t.tz');
  td text := to_char(now() at time zone tz, 'YYYY-MM-DD');
  tm text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  mine text := 'anthony@theheart.online';
  ev jsonb;
  o record;
begin
  -- A lunch at the other campus tomorrow, 15 minutes away: buzz at 11:30, "Leave by 11:40".
  ev := jsonb_build_object('google_id', 'far1', 'day', tm, 'start', '12:00', 'end', '13:30', 'title', 'Youth Pastor Lunch', 'calendar', mine,
                           'rsvp', 'needsAction', 'updated', '2026-11-25T18:37:36Z', 'location', 'The Heart | Coeur d''Alene Campus, 123 Main St', 'drive_min', 15);
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(ev)));
  assert (r->>'cached')::int = 1, 'cached: ' || r::text;
  select * into o from nest_private.outbox where key like 'leave:far1:%';
  assert o.title = 'Leave by 11:40 AM', 'leave title: ' || coalesce(o.title, 'none');
  assert o.body = 'Youth Pastor Lunch at 12:00 PM · The Heart | Coeur d''Alene Campus · about 15 min drive.', 'leave body: ' || o.body;
  assert o.nid = 'leave:far1:' || tm and o.tag = 'leave', 'stable id';
  assert to_char(o.at at time zone tz, 'HH24:MI') = '11:30', 'buzz 10 min before leaving: ' || to_char(o.at at time zone tz, 'HH24:MI');
  assert (select location from public.calendar_cache where google_id = 'far1') like 'The Heart%', 'place kept';

  -- Same copy again: nothing new. The lunch moves to 1:00: a new buzz with the same id (it replaces the old one).
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(ev)));
  assert (select count(*) from nest_private.outbox where key like 'leave:far1:%') = 1, 'no repeat';
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events',
         jsonb_build_array(ev || jsonb_build_object('start', '13:00', 'end', '14:00'))));
  assert (select count(*) from nest_private.outbox where key like 'leave:far1:%') = 2, 'moved: a second buzz';
  assert (select title from nest_private.outbox where key = 'leave:far1:' || tm || ':1240') = 'Leave by 12:40 PM', 'new time';

  -- Canceled: the buzz is called off.
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', '[]'::jsonb));
  assert (select count(*) from nest_private.outbox where key like 'leave-off:far1:%' and tag = 'cancel' and nid = 'leave:far1:' || tm) = 1, 'called off';
  assert not exists (select 1 from nest_private.leaves where google_id = 'far1'), 'forgotten';

  -- Double-booked tomorrow: 9:00–10:00 and 9:15–10:00 overlap 45 min → one buzz. A 10-minute overlap and a
  -- zero-length reminder ("Expense Reports Due" 9:00–9:00) don't count. A church-calendar event doesn't either.
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(
    jsonb_build_object('google_id', 'd1', 'day', tm, 'start', '09:00', 'end', '10:00', 'title', 'Staff Chapel', 'calendar', mine),
    jsonb_build_object('google_id', 'd2', 'day', tm, 'start', '09:15', 'end', '10:00', 'title', 'Budget review', 'calendar', mine, 'rsvp', 'needsAction'),
    jsonb_build_object('google_id', 'd3', 'day', tm, 'start', '09:50', 'end', '11:00', 'title', 'Walkthrough', 'calendar', mine),
    jsonb_build_object('google_id', 'd4', 'day', tm, 'start', '09:00', 'end', '09:00', 'title', 'Expense Reports Due', 'calendar', mine),
    jsonb_build_object('google_id', 'd5', 'day', tm, 'start', '09:00', 'end', '10:00', 'title', 'Church thing', 'calendar', 'heartofthecitychurch@gmail.com'))));
  assert (select count(*) from nest_private.outbox where key like 'double:%') = 1, 'one double-booking: ' ||
         (select string_agg(key, ', ') from nest_private.outbox where key like 'double:%');
  select * into o from nest_private.outbox where key = 'double:d1:d2:' || tm;
  assert o.title = 'Double-booked tomorrow' and o.body = '9:00 AM Staff Chapel and 9:15 AM Budget review overlap. Open Perch to pick one.' and o.url = '/?open=answers',
         'double text: ' || coalesce(o.body, 'none');
end $$;

-- He answers on the phone (signed in): No to Budget review, then changes his mind to Maybe. Strangers see nothing.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false), set_config('request.jwt.claim.role', 'authenticated', false);
insert into public.calendar_answers (google_id, day, title, answer) values ('d2', to_char(now() + interval '1 day', 'YYYY-MM-DD'), 'Budget review', 'declined');
do $$ begin
  begin insert into public.calendar_answers (google_id, day, answer, status) values ('x', '2099-01-01', 'accepted', 'done'); assert false, 'only pending';
  exception when check_violation or insufficient_privilege then null; end;
  begin insert into public.calendar_answers (google_id, day, answer) values ('x', '2099-01-01', 'maybe'); assert false, 'bad answer';
  exception when check_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin assert (select count(*) from public.calendar_answers) = 0, 'strangers see nothing'; end $$;
reset role;

do $$
declare r jsonb; tz text := current_setting('t.tz'); tm text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
begin
  -- While his No is pending, the meeting stops counting: no double-booking, no leave buzz for it.
  assert nest_private.saying_no('11111111-1111-1111-1111-111111111111', 'd2'), 'saying no';
  update public.calendar_answers set day = tm where google_id = 'd2';
  insert into public.calendar_answers (user_id, google_id, day, title, answer, created_at)
  values ('11111111-1111-1111-1111-111111111111', 'd2', tm, 'Budget review', 'tentative', now() + interval '1 second');
  r := public.nest_gateway('test-token', 'answers', '{}');
  assert jsonb_array_length(r->'items') = 1 and r->'items'->0->>'answer' = 'tentative', 'only the latest answer: ' || r::text;
  assert (select note from public.calendar_answers where answer = 'declined') = 'replaced by a newer answer', 'older one set aside';
  r := public.nest_gateway('test-token', 'answered', jsonb_build_object('items', jsonb_build_array(
         jsonb_build_object('id', r->'items'->0->>'id', 'ok', true, 'note', 'sent'), jsonb_build_object('id', 'not-a-uuid', 'ok', true))));
  assert (r->>'marked')::int = 1 and (r->>'skipped')::int = 1, 'marked: ' || r::text;
  assert jsonb_array_length(public.nest_gateway('test-token', 'answers', '{}')->'items') = 0, 'nothing left to send';
end $$;

-- Today, late: the helper takes a leave buzz with its stable id, and a calling-off with tag cancel.
do $$
declare r jsonb; tz text := current_setting('t.tz'); td text := to_char(now() at time zone tz, 'YYYY-MM-DD');
begin
  perform public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', td, 'to', td, 'events', jsonb_build_array(
    jsonb_build_object('google_id', 'late1', 'day', td, 'start', '23:00', 'end', '23:30', 'title', 'Night shift', 'calendar', 'anthony@theheart.online',
                       'location', 'CdA campus', 'drive_min', 15))));
  perform public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', td, 'to', td, 'events', '[]'::jsonb));
  r := public.nest_courier('helper-secret', 'take');
  assert exists (select 1 from jsonb_array_elements(r->'items') i where i->>'id' = 'leave:late1:' || td and i->>'tag' = 'leave'), 'leave id: ' || r::text;
  assert exists (select 1 from jsonb_array_elements(r->'items') i where i->>'id' = 'leave:late1:' || td and i->>'tag' = 'cancel'), 'cancel id';
end $$;
select 'assistant: all passed' as result;

-- 0010: the helper hands his calendar's next five weeks through the courier door; only that calendar's rows change.
\set ON_ERROR_STOP 1
-- Midday somewhere, so nothing depends on the clock.
do $$ declare z text; begin
  select 'Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end into z
    from generate_series(-12, 12) o
   where extract(hour from now() at time zone ('Etc/GMT' || case when o > 0 then '+' || o when o < 0 then o::text else '' end)) between 9 and 15
   limit 1;
  update public.settings set tz = z where user_id = '11111111-1111-1111-1111-111111111111';
  perform set_config('t.tz', z, false);
end $$;
set role anon;
do $$
declare
  r jsonb;
  tz text := current_setting('t.tz');
  d0 text := to_char(now() at time zone current_setting('t.tz'), 'YYYY-MM-DD');
  d1 text := to_char((now() at time zone current_setting('t.tz')) + interval '1 day', 'YYYY-MM-DD');
  d2 text := to_char((now() at time zone current_setting('t.tz')) + interval '2 days', 'YYYY-MM-DD');
  cal text := 'anthony@theheart.online';
begin
  -- The old two-word call still works (the courier's take).
  assert (public.nest_courier('helper-secret', 'take')->>'ok')::boolean, 'take still works';
  assert (public.nest_courier('wrong', 'calendar', '{}'::jsonb)->>'ok')::boolean = false, 'wrong secret';
  assert (public.nest_courier('helper-secret', 'calendar', jsonb_build_object('calendar', cal, 'from', d0, 'to', 'x'))->>'ok')::boolean = false, 'bad dates';
  assert (public.nest_courier('helper-secret', 'calendar', jsonb_build_object('from', d0, 'to', d1))->>'ok')::boolean = false, 'needs a calendar';
  assert (public.nest_courier('helper-secret', 'calendar', jsonb_build_object('calendar', 'nobody@x.y', 'from', d0, 'to', to_char(d0::date + 34, 'YYYY-MM-DD')))->>'ok')::boolean, 'five weeks is fine';
  assert (public.nest_courier('helper-secret', 'calendar', jsonb_build_object('calendar', 'nobody@x.y', 'from', d0, 'to', to_char(d0::date + 60, 'YYYY-MM-DD')))->>'ok')::boolean = false, 'two months is not';
end $$;

-- Rows from before: Claude's copy of his calendar (with a drive time) and a church calendar row.
reset role;
delete from public.calendar_cache where user_id = '11111111-1111-1111-1111-111111111111';
insert into public.calendar_cache (user_id, google_id, day, start_time, end_time, title, all_day, calendar, rsvp, location, drive_min)
select '11111111-1111-1111-1111-111111111111', v.g, v.d, v.s, v.e, v.t, false, v.c, 'accepted', v.l, v.m
  from (values
    ('lunch1', to_char(now() at time zone current_setting('t.tz'), 'YYYY-MM-DD'), '12:00', '13:00', 'Youth Pastor lunch', 'anthony@theheart.online', 'Fire Station', 15),
    ('gone1',  to_char(now() at time zone current_setting('t.tz'), 'YYYY-MM-DD'), '09:00', '10:00', 'Canceled thing', 'anthony@theheart.online', null, null),
    ('church1', to_char(now() at time zone current_setting('t.tz'), 'YYYY-MM-DD'), '18:00', '20:00', 'Youth night', 'heartofthecitychurch@gmail.com', null, null)
  ) as v(g, d, s, e, t, c, l, m);

set role anon;
do $$
declare
  r jsonb;
  d0 text := to_char(now() at time zone current_setting('t.tz'), 'YYYY-MM-DD');
  d1 text := to_char((now() at time zone current_setting('t.tz')) + interval '1 day', 'YYYY-MM-DD');
  d6 text := to_char((now() at time zone current_setting('t.tz')) + interval '6 days', 'YYYY-MM-DD');
begin
  r := public.nest_courier('helper-secret', 'calendar', jsonb_build_object('calendar', 'anthony@theheart.online', 'from', d0, 'to', d6,
    'events', jsonb_build_array(
      jsonb_build_object('google_id', 'lunch1', 'day', d0, 'start', '12:00', 'end', '13:00', 'title', 'Youth Pastor lunch', 'rsvp', 'accepted', 'location', 'Fire Station', 'updated', '2026-12-01T10:00:00Z'),
      jsonb_build_object('google_id', 'new2', 'day', d1, 'start', '15:00', 'end', '16:00', 'title', 'Staff check-in', 'rsvp', 'needsAction', 'updated', to_char(now() at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"')),
      jsonb_build_object('google_id', 'OUTLOOK-UID-1', 'day', d0, 'start', '18:00', 'end', '20:00', 'title', 'youth night', 'rsvp', 'accepted'),
      jsonb_build_object('google_id', 'far', 'day', '2099-01-01', 'start', '09:00', 'end', '10:00', 'title', 'Out of range'),
      jsonb_build_object('day', d1, 'start', '09:00', 'title', 'No id'))));
  assert (r->>'ok')::boolean, 'calendar ok: ' || r::text;
  assert (r->>'cached')::int = 3, 'three in: ' || r::text;
  assert (r->>'skipped')::int = 2, 'two skipped: ' || r::text;
  assert (r->>'removed')::int = 1, 'the canceled one is off: ' || r::text;
end $$;

reset role;
do $$ begin
  assert (select drive_min from public.calendar_cache where google_id = 'lunch1') = 15, 'drive time kept while the place and time stay';
  assert not exists (select 1 from public.calendar_cache where google_id = 'gone1'), 'gone from his calendar';
  assert not exists (select 1 from public.calendar_cache where google_id = 'OUTLOOK-UID-1'), 'same meeting keeps its id';
  assert (select count(*) from public.calendar_cache where day = to_char(now() at time zone current_setting('t.tz'), 'YYYY-MM-DD') and start_time = '18:00') = 1, 'no second copy';
  assert (select rsvp from public.calendar_cache where google_id = 'new2') = 'needsAction', 'rsvp in';
  assert (select calendar from public.calendar_cache where google_id = 'new2') = 'anthony@theheart.online', 'his calendar';
end $$;

-- The lunch moves to 12:30: the old drive time no longer fits, so it clears until Claude's next look.
set role anon;
do $$
declare
  r jsonb;
  d0 text := to_char(now() at time zone current_setting('t.tz'), 'YYYY-MM-DD');
  d6 text := to_char((now() at time zone current_setting('t.tz')) + interval '6 days', 'YYYY-MM-DD');
begin
  r := public.nest_courier('helper-secret', 'calendar', jsonb_build_object('calendar', 'anthony@theheart.online', 'from', d0, 'to', d6,
    'events', jsonb_build_array(jsonb_build_object('google_id', 'lunch1', 'day', d0, 'start', '12:30', 'end', '13:30', 'title', 'Youth Pastor lunch', 'rsvp', 'accepted', 'location', 'Fire Station'))));
  assert (r->>'cached')::int = 1 and (r->>'removed')::int = 2, 'moved + two gone: ' || r::text;
  -- An empty read never wipes the week.
  r := public.nest_courier('helper-secret', 'calendar', jsonb_build_object('calendar', 'anthony@theheart.online', 'from', d0, 'to', d6, 'events', '[]'::jsonb));
  assert (r->>'ok')::boolean and (r->>'removed')::int = 0, 'empty read keeps rows: ' || r::text;
end $$;
reset role;
do $$ begin
  assert (select start_time from public.calendar_cache where google_id = 'lunch1') = '12:30', 'moved';
  assert (select drive_min from public.calendar_cache where google_id = 'lunch1') is null, 'drive cleared on a move';
  assert exists (select 1 from public.calendar_cache where google_id = 'lunch1'), 'still there after an empty read';
  raise notice 'live-calendar.test passed';
end $$;

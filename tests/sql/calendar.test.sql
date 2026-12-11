-- 0009: plans he makes in Perch go to Google through nest_adds; a buzz 10 minutes before each meeting.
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

-- On the phone (signed in): two plans. He can't mark one done himself, or see someone else's.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false), set_config('request.jwt.claim.role', 'authenticated', false);
insert into public.calendar_adds (id, title, day, start_time, end_time, location, with_whom)
values ('b0000000-0000-0000-0000-000000000001', 'Coffee with Marty', to_char(now() + interval '2 days', 'YYYY-MM-DD'), '15:30', '16:30', 'Java', 'Marty');
insert into public.calendar_adds (id, title, day, start_time, end_time)
values ('b0000000-0000-0000-0000-000000000002', 'Dentist', to_char(now() + interval '3 days', 'YYYY-MM-DD'), '15:00', '16:00');
insert into public.calendar_adds (id, title, day, start_time, end_time)
values ('b0000000-0000-0000-0000-000000000003', 'Haircut', to_char(now() + interval '3 days', 'YYYY-MM-DD'), '09:00', '10:00');
do $$ begin
  begin insert into public.calendar_adds (id, title, day, start_time, status) values (gen_random_uuid(), 'x', '2026-12-20', '09:00', 'done'); assert false, 'only pending';
  exception when insufficient_privilege or check_violation then null; end;
  begin insert into public.calendar_adds (id, title, day) values (gen_random_uuid(), 'no time', '2026-12-20'); assert false, 'a time or all day';
  exception when insufficient_privilege or check_violation then null; end;
  begin update public.calendar_adds set status = 'done'; assert false, 'only take back';
  exception when insufficient_privilege or check_violation then null; end;
  begin update public.calendar_adds set title = 'sneaky'; assert false, 'only status';
  exception when insufficient_privilege then null; end;
end $$;
-- Undo: he takes the haircut back.
update public.calendar_adds set status = 'canceled' where id = 'b0000000-0000-0000-0000-000000000003';
do $$ begin assert (select status from public.calendar_adds where id = 'b0000000-0000-0000-0000-000000000003') = 'canceled', 'taken back'; end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin assert (select count(*) from public.calendar_adds) = 0, 'strangers see nothing'; end $$;
reset role;

do $$
declare
  r jsonb;
  o record;
  tz text := current_setting('t.tz');
  tm text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  mine text := 'anthony@theheart.online';
begin
  -- Claude's door: the two waiting (not the one taken back), then one added, one not.
  r := public.nest_adds('wrong', 'list', '{}');
  assert (r->>'ok')::boolean = false, 'bad token';
  r := public.nest_adds('test-token', 'list', '{}');
  assert jsonb_array_length(r->'items') = 2 and r->'items'->0->>'title' = 'Coffee with Marty' and r->'items'->0->>'location' = 'Java'
     and r->>'calendar' = mine, 'list: ' || r::text;
  r := public.nest_adds('test-token', 'done', jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('id', 'b0000000-0000-0000-0000-000000000001', 'ok', true, 'google_id', 'g-coffee'),
    jsonb_build_object('id', 'b0000000-0000-0000-0000-000000000002', 'ok', false, 'note', 'calendar not found'),
    jsonb_build_object('id', 'b0000000-0000-0000-0000-000000000003', 'ok', true, 'google_id', 'g-hair'),
    jsonb_build_object('id', 'not-a-uuid', 'ok', true))));
  assert (r->>'done')::int = 1 and (r->>'failed')::int = 1 and (r->>'skipped')::int = 2, 'done: ' || r::text;
  assert (select google_id from public.calendar_adds where id = 'b0000000-0000-0000-0000-000000000001') = 'g-coffee', 'Google id kept';
  assert (select status from public.calendar_adds where id = 'b0000000-0000-0000-0000-000000000003') = 'canceled', 'a taken-back plan stays taken back';
  assert jsonb_array_length(public.nest_adds('test-token', 'list', '{}')->'items') = 0, 'nothing waiting';

  -- Before each meeting: Staff Chapel tomorrow 9:00–10:00 → "Staff Chapel in 10 min" at 8:50.
  -- Not: a meeting with a drive (that's "Leave by"), a 9:00–9:00 reminder, the church calendar, one he declined.
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(
    jsonb_build_object('google_id', 's1', 'day', tm, 'start', '09:00', 'end', '10:00', 'title', 'Staff Chapel', 'calendar', mine),
    jsonb_build_object('google_id', 's2', 'day', tm, 'start', '12:00', 'end', '13:00', 'title', 'Lunch across town', 'calendar', mine, 'drive_min', 15, 'location', 'Far Cafe'),
    jsonb_build_object('google_id', 's3', 'day', tm, 'start', '09:00', 'end', '09:00', 'title', 'Expense Reports Due', 'calendar', mine),
    jsonb_build_object('google_id', 's4', 'day', tm, 'start', '11:00', 'end', '12:00', 'title', 'Church thing', 'calendar', 'heartofthecitychurch@gmail.com'),
    jsonb_build_object('google_id', 's5', 'day', tm, 'start', '14:00', 'end', '15:00', 'title', 'Said no', 'calendar', mine, 'rsvp', 'declined'))));
  assert (select count(*) from nest_private.outbox where key like 'start:%') = 1, 'one: ' || (select string_agg(key, ', ') from nest_private.outbox where key like 'start:%');
  select * into o from nest_private.outbox where key like 'start:s1:%';
  assert o.title = 'Staff Chapel in 10 min' and o.body = '9:00–10:00 AM' and o.nid = 'start:s1:' || tm and o.tag = 'start' and o.url = '/?open=today', 'text: ' || o.title || ' / ' || o.body;
  assert to_char(o.at at time zone tz, 'HH24:MI') = '08:50', 'at 8:50: ' || to_char(o.at at time zone tz, 'HH24:MI');
  assert (select count(*) from nest_private.outbox where key like 'leave:s2:%') = 1, 'the drive still gets Leave by';

  -- Same copy: nothing new. Moved to 9:30: a new buzz with the same id. Gone: called off.
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(
    jsonb_build_object('google_id', 's1', 'day', tm, 'start', '09:00', 'end', '10:00', 'title', 'Staff Chapel', 'calendar', mine))));
  assert (select count(*) from nest_private.outbox where key like 'start:s1:%') = 1, 'no repeat';
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(
    jsonb_build_object('google_id', 's1', 'day', tm, 'start', '09:30', 'end', '10:30', 'title', 'Staff Chapel', 'calendar', mine))));
  assert (select count(*) from nest_private.outbox where key like 'start:s1:%') = 2 and exists (select 1 from nest_private.outbox where key = 'start:s1:' || tm || ':0930'), 'moved';
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', '[]'::jsonb));
  assert (select count(*) from nest_private.outbox where key like 'start-off:s1:%' and tag = 'cancel' and nid = 'start:s1:' || tm) = 1, 'called off';

  -- Turned off in Settings → Buzz: none, and a waiting one is called off.
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(
    jsonb_build_object('google_id', 's6', 'day', tm, 'start', '16:00', 'end', '17:00', 'title', 'Walkthrough', 'calendar', mine))));
  assert exists (select 1 from nest_private.starts where google_id = 's6'), 'planned';
  insert into public.nest_rows (user_id, tbl, id, data, updated_at)
  values ('11111111-1111-1111-1111-111111111111', 'settings', 'day', jsonb_build_object('key', 'day', 'value', jsonb_build_object('meetBuzz', false)), now())
  on conflict (user_id, tbl, id) do update set data = excluded.data, deleted_at = null;
  r := public.nest_gateway('test-token', 'cache_calendar', jsonb_build_object('from', tm, 'to', tm, 'events', jsonb_build_array(
    jsonb_build_object('google_id', 's6', 'day', tm, 'start', '16:00', 'end', '17:00', 'title', 'Walkthrough', 'calendar', mine),
    jsonb_build_object('google_id', 's7', 'day', tm, 'start', '17:00', 'end', '18:00', 'title', 'Another', 'calendar', mine))));
  assert not exists (select 1 from nest_private.outbox where key like 'start:s7:%'), 'off: none';
  assert exists (select 1 from nest_private.outbox where key like 'start-off:s6:%'), 'off: called off';
  delete from public.nest_rows where tbl = 'settings' and id = 'day' and user_id = '11111111-1111-1111-1111-111111111111';

  raise notice 'calendar.test.sql: all passed';
end $$;

-- Private parts stay private.
set role authenticated;
do $$ begin
  begin perform count(*) from nest_private.starts; assert false, 'starts must be private';
  exception when insufficient_privilege then null; end;
end $$;
reset role;

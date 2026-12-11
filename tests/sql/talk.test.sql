-- 0008: Talk to Nest. He says something on the phone; Claude answers through nest_talk; the phone marks it seen.
\set ON_ERROR_STOP 1

-- On the phone (signed in): two things for Claude. He can't write an answer himself, or touch someone else's.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false), set_config('request.jwt.claim.role', 'authenticated', false);
insert into public.nest_talk (id, said) values ('a0000000-0000-0000-0000-000000000001', 'Can you find time to call my dad this week?');
insert into public.nest_talk (id, said) values ('a0000000-0000-0000-0000-000000000002', 'Move study after family time tomorrow');
do $$ begin
  begin insert into public.nest_talk (id, said, reply) values (gen_random_uuid(), 'x', 'I answered myself'); assert false, 'no answers from the phone';
  exception when insufficient_privilege or check_violation then null; end;
  begin insert into public.nest_talk (id, said) values (gen_random_uuid(), ''); assert false, 'empty';
  exception when check_violation then null; end;
  begin update public.nest_talk set reply = 'sneaky'; assert false, 'only seen_at';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', '22222222-2222-2222-2222-222222222222', false);
do $$ begin assert (select count(*) from public.nest_talk) = 0, 'strangers see nothing'; end $$;
reset role;

do $$
declare r jsonb; o record;
begin
  r := public.nest_talk('wrong', 'list', '{}');
  assert (r->>'ok')::boolean = false, 'bad token';
  r := public.nest_talk('test-token', 'list', '{}');
  assert jsonb_array_length(r->'waiting') = 2 and r->'waiting'->0->>'said' like 'Can you find time%', 'waiting: ' || r::text;
  assert jsonb_array_length(r->'recent') = 0, 'nothing answered yet';

  -- Claude answers both: one plain, one with a change to offer (plus one the phone doesn't know, dropped).
  r := public.nest_talk('test-token', 'reply', jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000001', 'reply', 'Thursday after work is open, 5:00 to 5:30. Want a task for it?'),
    jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000002', 'reply', 'I can move Study to 7:00 tomorrow.',
                       'do', jsonb_build_array(jsonb_build_object('type', 'move', 'day', '2026-12-11', 'block', 'study', 'start', '19:00'),
                                               jsonb_build_object('type', 'delete_everything'))),
    jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000009', 'reply', 'nobody said this'),
    jsonb_build_object('id', 'not-a-uuid', 'reply', 'x'),
    jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000001', 'reply', ''))));
  assert (r->>'answered')::int = 2 and (r->>'skipped')::int = 3, 'answered: ' || r::text;
  assert (select act from public.nest_talk where id = 'a0000000-0000-0000-0000-000000000001') is null, 'no change offered';
  assert (select jsonb_array_length(act) from public.nest_talk where id = 'a0000000-0000-0000-0000-000000000002') = 1, 'only the change the phone knows';
  select * into o from nest_private.outbox where key = 'talk:a0000000-0000-0000-0000-000000000002';
  assert o.title = 'Perch' and o.body = 'I can move Study to 7:00 tomorrow.' and o.url = '/?open=talk' and o.nid = o.key and o.tag = 'talk', 'buzz: ' || coalesce(o.body, 'none');
  assert o.at >= now() - interval '1 minute', 'buzz now or at 5 AM';

  -- Answered once: a second answer to the same thing is skipped, and it's off the waiting list.
  r := public.nest_talk('test-token', 'reply', jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000001', 'reply', 'again'))));
  assert (r->>'answered')::int = 0, 'once';
  r := public.nest_talk('test-token', 'list', '{}');
  assert jsonb_array_length(r->'waiting') = 0 and jsonb_array_length(r->'recent') = 2, 'list after: ' || r::text;
end $$;

-- The phone reads the answers and marks them seen.
set role authenticated;
select set_config('request.jwt.claim.sub', '11111111-1111-1111-1111-111111111111', false);
do $$ begin
  assert (select count(*) from public.nest_talk where replied_at is not null and seen_at is null) = 2, 'two to read';
  update public.nest_talk set seen_at = now() where id = 'a0000000-0000-0000-0000-000000000001';
  assert (select count(*) from public.nest_talk where seen_at is null) = 1, 'one left';
end $$;
reset role;

-- Quiet hours: an answer at night waits for 5 AM.
do $$
declare r jsonb; z text; o record;
begin
  select 'Etc/GMT' || case when x > 0 then '+' || x when x < 0 then x::text else '' end into z
    from generate_series(-12, 12) x
   where extract(hour from now() at time zone ('Etc/GMT' || case when x > 0 then '+' || x when x < 0 then x::text else '' end)) between 22 and 23
   limit 1;
  if z is null then raise notice 'skip: no late zone right now'; return; end if;
  update public.settings set tz = z where user_id = '11111111-1111-1111-1111-111111111111';
  insert into public.nest_talk (id, user_id, said) values ('a0000000-0000-0000-0000-000000000003', '11111111-1111-1111-1111-111111111111', 'late one');
  r := public.nest_talk('test-token', 'reply', jsonb_build_object('items', jsonb_build_array(
    jsonb_build_object('id', 'a0000000-0000-0000-0000-000000000003', 'reply', 'Sleep well.'))));
  select * into o from nest_private.outbox where key = 'talk:a0000000-0000-0000-0000-000000000003';
  assert to_char(o.at at time zone z, 'HH24:MI') = '05:00' and o.at > now(), 'waits for 5 AM: ' || to_char(o.at at time zone z, 'YYYY-MM-DD HH24:MI');
end $$;

select 'talk tests passed';

-- 0009: a calendar person (Dec 11). His words: "I would love to be a calendar person but I am not."
-- What breaks for him: things never get on the calendar, he doesn't look at it, and scheduling with people.
--   1. calendar_adds: plans he makes in Perch ("coffee with Marty Friday 3:30 at Java", "dentist Thursday at 3").
--      The phone shows them at once. Claude's next calendar check adds each one to his Google Calendar
--      (anthony@theheart.online, no guests, nothing sent to anyone) through its own door, nest_adds, and marks it done.
--   2. A buzz 10 minutes before each of his meetings: "Staff Chapel in 10 min". Meetings with a drive already get
--      "Leave by…" (0007), so they don't get this one too. Off with Settings → Buzz → Before each meeting.
-- Paste this whole file into Supabase → SQL editor → Run. Safe to run more than once. Needs 0007.

-- ---------- his plans, on their way to Google ----------
create table if not exists public.calendar_adds (
  id          uuid primary key,                                   -- made on the phone: a resend is never a double
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  title       text not null check (length(title) between 1 and 160),
  day         text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  start_time  text check (start_time ~ '^\d{2}:\d{2}$'),
  end_time    text check (end_time ~ '^\d{2}:\d{2}$'),
  all_day     boolean not null default false,
  location    text check (length(location) <= 200),
  with_whom   text check (length(with_whom) <= 80),
  status      text not null default 'pending' check (status in ('pending', 'done', 'failed', 'canceled')),
  google_id   text check (length(google_id) <= 200),
  note        text check (length(note) <= 200),
  created_at  timestamptz not null default now(),
  done_at     timestamptz
);
create index if not exists calendar_adds_pending on public.calendar_adds (user_id, status);
alter table public.calendar_adds enable row level security;
drop policy if exists "adds: read own" on public.calendar_adds;
create policy "adds: read own" on public.calendar_adds for select using (user_id = auth.uid());
drop policy if exists "adds: add own" on public.calendar_adds;
create policy "adds: add own" on public.calendar_adds for insert
  with check (user_id = auth.uid() and status = 'pending' and google_id is null and note is null and done_at is null
              and (all_day or start_time is not null));
drop policy if exists "adds: take back" on public.calendar_adds;
create policy "adds: take back" on public.calendar_adds for update
  using (user_id = auth.uid() and status = 'pending') with check (user_id = auth.uid() and status = 'canceled');
revoke all on public.calendar_adds from anon, authenticated;
grant select, insert on public.calendar_adds to authenticated;
grant update (status) on public.calendar_adds to authenticated;  -- the phone can only take one back (Undo)

-- Claude's door for them, with the same token as nest_gateway (checked by its hash).
create or replace function public.nest_adds(token text, action text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public, nest_private, extensions as $$
declare
  uid uuid;
  tz text;
  it jsonb;
  n_done int := 0;
  n_failed int := 0;
  n_skip int := 0;
begin
  select g.user_id into uid from nest_private.gateway g
   where g.token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex');
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'bad token, or Perch not connected yet');
  end if;
  tz := coalesce((select s.tz from public.settings s where s.user_id = uid), 'America/Los_Angeles');
  args := coalesce(args, '{}'::jsonb);

  if action = 'list' then
    -- Plans waiting to go on Google Calendar (not ones for days already gone).
    return jsonb_build_object('ok', true, 'calendar', 'anthony@theheart.online', 'time_zone', tz,
      'now_local', to_char(now() at time zone tz, 'YYYY-MM-DD HH24:MI'),
      'items', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'title', a.title, 'day', a.day,
                                   'start', a.start_time, 'end', a.end_time, 'all_day', a.all_day, 'location', a.location) order by a.created_at)
                           from public.calendar_adds a
                          where a.user_id = uid and a.status = 'pending'
                            and a.day >= to_char((now() at time zone tz) - interval '1 day', 'YYYY-MM-DD')), '[]'::jsonb));

  elsif action = 'done' then
    for it in select * from jsonb_array_elements(coalesce(args->'items', '[]'::jsonb)) limit 40 loop
      begin
        if coalesce((it->>'ok')::boolean, false) then
          update public.calendar_adds a set status = 'done', google_id = left(it->>'google_id', 200), note = null, done_at = now()
           where a.user_id = uid and a.id = (it->>'id')::uuid and a.status = 'pending';
          if found then n_done := n_done + 1; else n_skip := n_skip + 1; end if;
        else
          update public.calendar_adds a set status = 'failed', note = left(coalesce(it->>'note', 'not added'), 200), done_at = now()
           where a.user_id = uid and a.id = (it->>'id')::uuid and a.status = 'pending';
          if found then n_failed := n_failed + 1; else n_skip := n_skip + 1; end if;
        end if;
      exception when others then n_skip := n_skip + 1;
      end;
    end loop;
    return jsonb_build_object('ok', true, 'done', n_done, 'failed', n_failed, 'skipped', n_skip);
  end if;

  return jsonb_build_object('ok', false, 'error', 'unknown action: ' || coalesce(action, ''), 'actions', jsonb_build_array('list', 'done'));
end $$;
revoke all on function public.nest_adds(text, text, jsonb) from public;
grant execute on function public.nest_adds(text, text, jsonb) to anon, authenticated;

-- ---------- a buzz before each meeting ----------
create table if not exists nest_private.starts (
  user_id   uuid not null references auth.users(id) on delete cascade,
  google_id text not null,
  day       text not null,
  buzz_at   timestamptz not null,
  primary key (user_id, google_id, day)
);
alter table nest_private.starts enable row level security;

-- Settings → Buzz → "Before each meeting" (the phone's 'day' settings, meetBuzz). On unless he turned it off.
create or replace function nest_private.meet_buzz_on(uid uuid) returns boolean
language sql stable security definer set search_path = public, nest_private as $$
  select coalesce((select (r.data->'value'->>'meetBuzz') is distinct from 'false' from nest_rows r
                    where r.user_id = uid and r.tbl = 'settings' and r.id = 'day' and r.deleted_at is null), true)
$$;

-- Does this meeting get "in 10 min"? His own, today or tomorrow, a real length (not a 9:00–9:00 reminder),
-- no drive (that one gets "Leave by"), not declined.
create or replace function nest_private.starts_ok(uid uuid, c public.calendar_cache) returns boolean
language sql stable security definer set search_path = public, nest_private as $$
  select not c.all_day and c.start_time ~ '^\d{2}:\d{2}' and left(coalesce(c.end_time, ''), 5) <> left(c.start_time, 5)
     and coalesce(c.drive_min, 0) = 0 and coalesce(c.rsvp, '') <> 'declined'
     and nest_private.is_mine(uid, c.calendar) and not nest_private.saying_no(uid, c.google_id)
$$;

create or replace function nest_private.plan_starts(uid uuid, tz text, d_from text, d_to text) returns void
language plpgsql security definer set search_path = public, nest_private as $$
declare
  today text := to_char(now() at time zone tz, 'YYYY-MM-DD');
  tomorrow text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  on_ boolean := nest_private.meet_buzz_on(uid);
  c public.calendar_cache;
  s record;
  at_ timestamptz;
  place text;
begin
  if on_ then
    for c in select x.* from calendar_cache x
              where x.user_id = uid and x.day in (today, tomorrow) and x.day between d_from and d_to loop
      if not nest_private.starts_ok(uid, c) then continue; end if;
      at_ := ((c.day || ' ' || left(c.start_time, 5))::timestamp at time zone tz) - interval '10 minutes';
      if at_ <= now() then continue; end if;
      select * into s from nest_private.starts v where v.user_id = uid and v.google_id = c.google_id and v.day = c.day;
      if s.buzz_at is not distinct from at_ then continue; end if;
      insert into nest_private.starts (user_id, google_id, day, buzz_at) values (uid, c.google_id, c.day, at_)
        on conflict (user_id, google_id, day) do update set buzz_at = excluded.buzz_at;
      place := nullif(trim(split_part(coalesce(c.location, ''), ',', 1)), '');
      insert into nest_private.outbox (user_id, key, nid, title, body, tag, url, at)
      values (uid, left('start:' || c.google_id || ':' || c.day || ':' || replace(left(c.start_time, 5), ':', ''), 120),
              left('start:' || c.google_id || ':' || c.day, 64),
              left(left(coalesce(nullif(trim(c.title), ''), 'A meeting'), 49) || ' in 10 min', 60),
              left(coalesce(nest_private.span(c.start_time, c.end_time), nest_private.hm(c.start_time)) || coalesce(' · ' || place, ''), 240),
              'start', '/?open=today', at_)
      on conflict (user_id, key) do nothing;
    end loop;
  end if;
  -- Ones that no longer get it (canceled, moved to another day, now a drive, he said No, or he turned it off): called off.
  for s in select * from nest_private.starts v
            where v.user_id = uid and v.day between d_from and d_to and v.buzz_at > now()
              and (not on_ or not exists (select 1 from calendar_cache x
                                           where x.user_id = uid and x.google_id = v.google_id and x.day = v.day
                                             and nest_private.starts_ok(uid, x))) loop
    delete from nest_private.starts v where v.user_id = uid and v.google_id = s.google_id and v.day = s.day;
    insert into nest_private.outbox (user_id, key, nid, title, tag, at)
    values (uid, left('start-off:' || s.google_id || ':' || s.day || ':' || extract(epoch from now())::bigint, 120),
            left('start:' || s.google_id || ':' || s.day, 64), 'off', 'cancel', now())
    on conflict (user_id, key) do nothing;
  end loop;
  delete from nest_private.starts v where v.user_id = uid and v.buzz_at < now() - interval '2 days';
end $$;
revoke all on function nest_private.plan_starts(uuid, text, text, text) from public;
revoke all on function nest_private.starts_ok(uuid, public.calendar_cache) from public;
revoke all on function nest_private.meet_buzz_on(uuid) from public;

-- After each calendar copy, plan_leaves (0007) now also plans these. The same function as 0007, plus that line.
create or replace function nest_private.plan_leaves(uid uuid, tz text, d_from text, d_to text) returns void
language plpgsql security definer set search_path = public, nest_private as $$
declare
  today text := to_char(now() at time zone tz, 'YYYY-MM-DD');
  tomorrow text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  c record;
  l record;
  go timestamptz;
  place text;
begin
  -- Meetings that need a drive: plan (or move) the buzz.
  for c in select * from calendar_cache x
            where x.user_id = uid and x.day in (today, tomorrow) and x.day between d_from and d_to
              and not x.all_day and x.start_time ~ '^\d{2}:\d{2}' and coalesce(x.drive_min, 0) > 0
              and coalesce(x.rsvp, '') <> 'declined' loop
    if not nest_private.is_mine(uid, c.calendar) or nest_private.saying_no(uid, c.google_id) then continue; end if;
    go := ((c.day || ' ' || left(c.start_time, 5))::timestamp at time zone tz) - make_interval(mins => least(c.drive_min, 240) + 5);
    if go - interval '10 minutes' <= now() then continue; end if;
    select * into l from nest_private.leaves v where v.user_id = uid and v.google_id = c.google_id and v.day = c.day;
    if l.leave_at is not distinct from go then continue; end if;
    insert into nest_private.leaves (user_id, google_id, day, leave_at) values (uid, c.google_id, c.day, go)
      on conflict (user_id, google_id, day) do update set leave_at = excluded.leave_at;
    place := nullif(trim(split_part(coalesce(c.location, ''), ',', 1)), '');
    insert into nest_private.outbox (user_id, key, nid, title, body, tag, url, at)
    values (uid, left('leave:' || c.google_id || ':' || c.day || ':' || to_char(go at time zone tz, 'HH24MI'), 120),
            left('leave:' || c.google_id || ':' || c.day, 64),
            left('Leave by ' || nest_private.hm(to_char(go at time zone tz, 'HH24:MI')), 60),
            left(c.title || ' at ' || nest_private.hm(c.start_time) || coalesce(' · ' || place, '') || ' · about ' || c.drive_min || ' min drive.', 240),
            'leave', '/?open=today', go - interval '10 minutes')
    on conflict (user_id, key) do nothing;
  end loop;
  -- Ones that no longer need a drive (canceled, moved to another day, he said No): call the buzz off.
  for l in select * from nest_private.leaves v
            where v.user_id = uid and v.day between d_from and d_to and v.leave_at - interval '10 minutes' > now()
              and not exists (select 1 from calendar_cache x
                               where x.user_id = uid and x.google_id = v.google_id and x.day = v.day
                                 and coalesce(x.drive_min, 0) > 0 and coalesce(x.rsvp, '') <> 'declined'
                                 and not nest_private.saying_no(uid, x.google_id)) loop
    delete from nest_private.leaves v where v.user_id = uid and v.google_id = l.google_id and v.day = l.day;
    insert into nest_private.outbox (user_id, key, nid, title, tag, at)
    values (uid, left('leave-off:' || l.google_id || ':' || l.day || ':' || extract(epoch from now())::bigint, 120),
            left('leave:' || l.google_id || ':' || l.day, 64), 'off', 'cancel', now())
    on conflict (user_id, key) do nothing;
  end loop;
  delete from nest_private.leaves v where v.user_id = uid and v.leave_at < now() - interval '2 days';
  -- 0009: and a buzz 10 minutes before each meeting that doesn't need a drive (never stops the leave buzzes).
  begin perform nest_private.plan_starts(uid, tz, d_from, d_to); exception when others then null; end;
end $$;
revoke all on function nest_private.plan_leaves(uuid, text, text, text) from public;

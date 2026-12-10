-- Bird Nest 0007: the assistant answers invites for him, tells him when to leave, and catches double-bookings (Dec 10).
--   1. calendar_answers: his Yes / Maybe / No from the phone. Claude's next calendar check sends it to Google
--      and marks it done (door actions `answers` and `answered`).
--   2. Leave-by: Claude's runs add each meeting's place and a drive estimate (minutes from where he'll be just
--      before). Nest buzzes 10 minutes before he should leave: "Leave by 11:40". If the meeting moves, the buzz
--      moves; if it's canceled or he says No, the buzz is called off.
--   3. Double-bookings: two of his meetings that overlap by 15 minutes or more, today or tomorrow, buzz once:
--      "Double-booked today · 9:00 Staff Chapel and 9:15 Budget review overlap. Open Nest to pick one."
-- Safe to run more than once. Needs 0006.

alter table public.calendar_cache add column if not exists location text;
alter table public.calendar_cache add column if not exists drive_min int;
alter table nest_private.outbox add column if not exists nid text; -- the id on the phone's helper: same nid = moved, not doubled

-- ---------- his answers to invites ----------
create table if not exists public.calendar_answers (
  id         uuid primary key default gen_random_uuid(),
  user_id    uuid not null default auth.uid() references auth.users(id) on delete cascade,
  google_id  text not null check (length(google_id) <= 200),
  day        text not null check (day ~ '^\d{4}-\d{2}-\d{2}$'),
  title      text check (length(title) <= 160),
  answer     text not null check (answer in ('accepted', 'tentative', 'declined')),
  status     text not null default 'pending' check (status in ('pending', 'done', 'failed')),
  note       text check (length(note) <= 200),
  created_at timestamptz not null default now(),
  done_at    timestamptz
);
create index if not exists calendar_answers_pending on public.calendar_answers (user_id, status);
alter table public.calendar_answers enable row level security;
drop policy if exists "answers: read own" on public.calendar_answers;
create policy "answers: read own" on public.calendar_answers for select using (user_id = auth.uid());
drop policy if exists "answers: add own" on public.calendar_answers;
create policy "answers: add own" on public.calendar_answers for insert with check (user_id = auth.uid() and status = 'pending');
grant select, insert on public.calendar_answers to authenticated;

-- Has he said No to this meeting (not sent to Google yet)? Then Nest stops planning around it.
create or replace function nest_private.saying_no(uid uuid, gid text) returns boolean
language sql stable security definer set search_path = public, nest_private as $$
  select coalesce((select a.answer = 'declined' from public.calendar_answers a
                    where a.user_id = uid and a.google_id = gid and a.status = 'pending'
                    order by a.created_at desc limit 1), false)
$$;

-- "HH:MM" → minutes
create or replace function nest_private.mins(t text) returns int language sql immutable as $$
  select case when t ~ '^\d{1,2}:\d{2}' then split_part(t, ':', 1)::int * 60 + left(split_part(t, ':', 2), 2)::int end
$$;

-- ---------- leave-by ----------
create table if not exists nest_private.leaves (
  user_id   uuid not null references auth.users(id) on delete cascade,
  google_id text not null,
  day       text not null,
  leave_at  timestamptz not null,
  primary key (user_id, google_id, day)
);
alter table nest_private.leaves enable row level security;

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
end $$;
revoke all on function nest_private.plan_leaves(uuid, text, text, text) from public;

-- ---------- double-bookings ----------
create or replace function nest_private.plan_doubles(uid uuid, tz text, d_from text, d_to text) returns void
language plpgsql security definer set search_path = public, nest_private as $$
declare
  today text := to_char(now() at time zone tz, 'YYYY-MM-DD');
  tomorrow text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  now_m int := nest_private.mins(to_char(now() at time zone tz, 'HH24:MI'));
  quiet boolean := extract(hour from (now() at time zone tz)) >= 21 or extract(hour from (now() at time zone tz)) < 5;
  p record;
begin
  if quiet then return; end if; -- the 5 AM brief and the phone show them
  for p in
    with m as (
      select x.google_id, x.day, x.title, x.start_time,
             nest_private.mins(x.start_time) as s,
             coalesce(nest_private.mins(x.end_time), nest_private.mins(x.start_time) + 30) as e
        from calendar_cache x
       where x.user_id = uid and x.day in (today, tomorrow) and x.day between d_from and d_to
         and not x.all_day and x.start_time ~ '^\d{2}:\d{2}' and coalesce(x.rsvp, '') <> 'declined'
         and nest_private.is_mine(uid, x.calendar) and not nest_private.saying_no(uid, x.google_id))
    select a.day, a.google_id as ga, b.google_id as gb, a.title as ta, b.title as tb, a.start_time as sa, b.start_time as sb,
           least(a.e, b.e) as ov_end
      from m a join m b on a.day = b.day and a.google_id < b.google_id
     where least(a.e, b.e) - greatest(a.s, b.s) >= 15
  loop
    if p.day = today and p.ov_end <= now_m then continue; end if; -- already over
    insert into nest_private.outbox (user_id, key, title, body, tag, url, at)
    values (uid, left('double:' || p.ga || ':' || p.gb || ':' || p.day, 120),
            'Double-booked ' || case when p.day = today then 'today' else 'tomorrow' end,
            left(nest_private.hm(p.sa) || ' ' || p.ta || ' and ' || nest_private.hm(p.sb) || ' ' || p.tb || ' overlap. Open Nest to pick one.', 240),
            'double', '/?open=answers', now())
    on conflict (user_id, key) do nothing;
  end loop;
end $$;
revoke all on function nest_private.plan_doubles(uuid, text, text, text) from public;

-- ---------- the courier hands over the stable id ----------
create or replace function public.nest_courier(secret text, action text default 'take')
returns jsonb
language plpgsql security definer set search_path = public, nest_private, extensions as $$
declare
  uid uuid;
  items jsonb;
begin
  select c.user_id into uid from nest_private.courier c
   where c.token_hash = encode(extensions.digest(coalesce(secret, ''), 'sha256'), 'hex');
  if uid is null then return jsonb_build_object('ok', false, 'error', 'not linked'); end if;
  update nest_private.courier set last_take_at = now() where user_id = uid;

  if action = 'take' then
    delete from nest_private.outbox o where o.user_id = uid and o.taken_at < now() - interval '30 days';
    delete from nest_private.seen s where s.user_id = uid and s.day < to_char(now() - interval '14 days', 'YYYY-MM-DD');
    update nest_private.outbox o set taken_at = now(), dropped = true
     where o.user_id = uid and o.taken_at is null and o.at < now() - interval '2 hours';
    with t as (
      update nest_private.outbox o set taken_at = now()
       where o.user_id = uid and o.taken_at is null and o.at <= now() + interval '1 day'
      returning o.id, o.key, o.nid, o.at, o.title, o.body, o.tag, o.url)
    select jsonb_agg(jsonb_build_object('id', coalesce(t.nid, case when t.key like 'brief:%' then t.key else 'o:' || t.id end),
                                        'at', (extract(epoch from t.at) * 1000)::bigint,
                                        'title', t.title, 'body', t.body, 'tag', t.tag, 'url', t.url) order by t.at)
      into items from t;
    return jsonb_build_object('ok', true, 'items', coalesce(items, '[]'::jsonb));
  elsif action = 'ping' then
    return jsonb_build_object('ok', true);
  end if;
  return jsonb_build_object('ok', false, 'error', 'unknown action');
end $$;
revoke all on function public.nest_courier(text, text) from public;
grant execute on function public.nest_courier(text, text) to anon, authenticated;

-- ---------- the door, again: 0006's, plus place + drive on the calendar copy, leave-by, double-bookings, answers ----------
create or replace function public.nest_gateway(token text, action text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public, nest_private, extensions as $$
declare
  uid uuid;
  tz text;
  today text;
  tomorrow text;
  out jsonb;
  it jsonb;
  n_in int := 0;
  n_skip int := 0;
  ids jsonb := '[]'::jsonb;
  new_id uuid;
  kinds text[] := array['hello','day_plan','task','calendar_book','workout_swap','makeup','grocery',
                        'ramble_split','recap','rollover','weekly_review'];
begin
  select g.user_id into uid from nest_private.gateway g
   where g.token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex');
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'bad token, or Nest not connected yet (sign in on the phone)');
  end if;
  update nest_private.gateway set last_used_at = now() where user_id = uid;

  tz := coalesce((select s.tz from public.settings s where s.user_id = uid), 'America/Los_Angeles');
  today := to_char(now() at time zone tz, 'YYYY-MM-DD');
  tomorrow := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  args := coalesce(args, '{}'::jsonb);

  if action = 'snapshot' then
    out := jsonb_build_object(
      'ok', true, 'today', today, 'tomorrow', tomorrow, 'tz', tz,
      'now_local', to_char(now() at time zone tz, 'YYYY-MM-DD HH24:MI'),
      'synced_at', (select max(r.updated_at) from nest_rows r where r.user_id = uid),
      'days', coalesce((select jsonb_agg(r.data) from nest_rows r
                         where r.user_id = uid and r.tbl = 'days' and r.day in (today, tomorrow) and r.deleted_at is null), '[]'),
      'blocks', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', b.id, 'day', b.day, 'start', b.data->>'start', 'end', b.data->>'end',
                 'kind', b.data->>'kind', 'icon', b.data->>'icon', 'title', b.data->>'title',
                 'status', b.data->>'status', 'source_type', b.data->>'source_type', 'source_id', b.data->>'source_id',
                 'steps', coalesce((select jsonb_agg(jsonb_build_object('n', s.data->'n', 'label', s.data->>'label',
                                                                         'value', s.data->>'value', 'done', s.data->>'done_at' is not null)
                                                     order by (s.data->>'n')::int)
                                      from nest_rows s
                                     where s.user_id = uid and s.tbl = 'steps' and s.data->>'block_id' = b.id
                                       and s.deleted_at is null and s.data->>'deleted_at' is null), '[]'))
               order by b.day, b.data->>'start')
          from nest_rows b
         where b.user_id = uid and b.tbl = 'blocks' and b.day in (today, tomorrow)
           and b.deleted_at is null and b.data->>'deleted_at' is null), '[]'),
      'tasks_open', coalesce((
        select jsonb_agg(jsonb_build_object(
                 'id', t.id, 'title', t.data->>'title', 'when', t.data->>'when', 'due', t.data->>'due',
                 'tod', t.data->>'tod', 'time', t.data->>'time', 'est', t.data->'est', 'energy', t.data->>'energy',
                 'important', t.data->'important', 'someday', t.data->'someday', 'areaId', t.data->>'areaId',
                 'projectId', t.data->>'projectId', 'contexts', t.data->'contexts', 'reschedules', t.data->'reschedules',
                 'waiting', t.data->'waiting', 'grocery', t.data->'grocery' is not null and t.data->>'grocery' <> 'null',
                 'checklist', (select jsonb_agg(c->>'text') from jsonb_array_elements(coalesce(t.data->'checklist', '[]')) c)))
          from (select * from nest_rows x
                 where x.user_id = uid and x.tbl = 'tasks' and x.deleted_at is null and x.data->>'status' = 'open'
                 order by x.data->>'when' nulls last limit 250) t), '[]'),
      'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.data->>'name', 'listMode', a.data->>'listMode'))
                           from nest_rows a where a.user_id = uid and a.tbl = 'areas' and a.deleted_at is null
                            and coalesce(a.data->>'archived', 'false') <> 'true'), '[]'),
      'projects', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.data->>'name', 'areaId', p.data->>'areaId',
                                                                 'deadline', p.data->>'deadline'))
                              from nest_rows p where p.user_id = uid and p.tbl = 'projects' and p.deleted_at is null
                               and p.data->>'status' = 'active'), '[]'),
      'body', (select r.data from nest_rows r where r.user_id = uid and r.tbl = 'derived' and r.id = 'body_plan'),
      'prefs', (select r.data from nest_rows r where r.user_id = uid and r.tbl = 'derived' and r.id = 'prefs'),
      'calendar', coalesce((select jsonb_agg(jsonb_build_object('day', c.day, 'start', c.start_time, 'end', c.end_time,
                                                                 'title', c.title, 'all_day', c.all_day, 'calendar', c.calendar, 'rsvp', c.rsvp,
                                                                 'location', c.location, 'drive_min', c.drive_min, 'google_id', c.google_id)
                                                                 order by c.day, c.start_time)
                              from calendar_cache c where c.user_id = uid and c.day >= today
                               and c.day <= to_char((now() at time zone tz) + interval '2 day', 'YYYY-MM-DD')), '[]'),
      'proposals_pending', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'reason', p.reason,
                                                                          'dedupe_key', p.dedupe_key, 'day_key', p.day_key))
                                       from proposals p where p.user_id = uid and p.status in ('pending','approved')
                                        and p.deleted_at is null), '[]'),
      'decided_today', coalesce((select jsonb_agg(jsonb_build_object('kind', p.kind, 'dedupe_key', p.dedupe_key, 'status', p.status))
                                   from proposals p where p.user_id = uid and p.day_key = today
                                    and p.status in ('declined','applied','failed')), '[]'),
      'mail_recent', coalesce((select jsonb_agg(jsonb_build_object('subject', m.subject, 'ask', m.ask, 'link', m.link))
                                 from mail_items m where m.user_id = uid and m.created_at > now() - interval '3 days'), '[]')
    );
    return out;

  elsif action = 'propose' then
    for it in select * from jsonb_array_elements(coalesce(args->'items', '[]'::jsonb)) loop
      if not (it->>'kind' = any(kinds)) then n_skip := n_skip + 1; continue; end if;
      -- One per kind + key per day: a declined one never comes back the same day.
      if exists (select 1 from proposals p where p.user_id = uid and p.kind = it->>'kind'
                   and p.day_key = coalesce(it->>'day', today)
                   and coalesce(p.dedupe_key, '') = coalesce(it->>'dedupe_key', '')
                   and p.deleted_at is null) then
        n_skip := n_skip + 1; continue;
      end if;
      begin -- one bad item (a date that won't parse) is skipped; the rest still go in
        insert into proposals (user_id, kind, payload, reason, needs_google, day_key, dedupe_key, expires_at, created_by)
        values (uid, it->>'kind', coalesce(it->'payload', '{}'::jsonb), left(it->>'reason', 200),
                coalesce((it->>'needs_google')::boolean, it->>'kind' = 'calendar_book'),
                coalesce(it->>'day', today), it->>'dedupe_key', (it->>'expires_at')::timestamptz, 'claude-task')
        returning id into new_id;
        ids := ids || to_jsonb(new_id); n_in := n_in + 1;
      exception when others then n_skip := n_skip + 1;
      end;
    end loop;
    return jsonb_build_object('ok', true, 'inserted', n_in, 'skipped', n_skip, 'ids', ids);

  elsif action = 'cache_calendar' then
    delete from calendar_cache c where c.user_id = uid
      and c.day >= coalesce(args->>'from', today) and c.day <= coalesce(args->>'to', tomorrow);
    for it in select * from jsonb_array_elements(coalesce(args->'events', '[]'::jsonb)) limit 400 loop
      begin
        insert into calendar_cache (user_id, google_id, day, start_time, end_time, title, all_day, calendar, rsvp, g_updated, location, drive_min)
        values (uid, coalesce(it->>'google_id', md5(it::text)), it->>'day', it->>'start', it->>'end',
                left(coalesce(it->>'title', '(busy)'), 160), coalesce((it->>'all_day')::boolean, false), left(it->>'calendar', 80),
                left(it->>'rsvp', 20), (select case when it->>'updated' ~ '^\d{4}-\d{2}-\d{2}T' then (it->>'updated')::timestamptz end),
                left(nullif(trim(it->>'location'), ''), 160),
                (select case when it->>'drive_min' ~ '^\d{1,3}$' and (it->>'drive_min')::int > 0 then (it->>'drive_min')::int end))
        on conflict (user_id, google_id, day) do update
          set start_time = excluded.start_time, end_time = excluded.end_time, title = excluded.title,
              all_day = excluded.all_day, calendar = excluded.calendar, rsvp = excluded.rsvp,
              g_updated = excluded.g_updated, location = excluded.location, drive_min = excluded.drive_min, updated_at = now();
        n_in := n_in + 1;
      exception when others then n_skip := n_skip + 1; continue;
      end;
      -- 0006: a new or moved meeting today/tomorrow queues a buzz. Never stops the copy if it trips.
      begin perform nest_private.watch_event(uid, tz, it); exception when others then null; end;
    end loop;
    -- 0007: leave-by buzzes (planned, moved or called off) and double-bookings. Never stop the copy if they trip.
    begin perform nest_private.plan_leaves(uid, tz, coalesce(args->>'from', today), coalesce(args->>'to', tomorrow));
    exception when others then null; end;
    begin perform nest_private.plan_doubles(uid, tz, coalesce(args->>'from', today), coalesce(args->>'to', tomorrow));
    exception when others then null; end;
    return jsonb_build_object('ok', true, 'cached', n_in, 'skipped', n_skip);

  elsif action = 'add_mail' then
    for it in select * from jsonb_array_elements(coalesce(args->'items', '[]'::jsonb)) limit 50 loop
      if coalesce(it->>'link', '') = '' then n_skip := n_skip + 1; continue; end if;
      begin
        insert into mail_items (user_id, received, sender, subject, ask, due, link)
        values (uid, (it->>'received')::timestamptz, left(it->>'from', 120), left(it->>'subject', 200),
                left(it->>'ask', 80), left(it->>'due', 20), left(it->>'link', 500))
        on conflict (user_id, link) do nothing;
        if found then n_in := n_in + 1; else n_skip := n_skip + 1; end if;
      exception when others then n_skip := n_skip + 1;
      end;
    end loop;
    return jsonb_build_object('ok', true, 'added', n_in, 'skipped', n_skip);

  elsif action = 'notify' then
    -- 0006: a buzz for his lock screen (the 5 AM brief). `key` keeps it to once, e.g. "brief:2026-12-10".
    -- `time` "05:00" = that time today (Pacific); already past → now. Or `at` as a full timestamp.
    for it in select * from jsonb_array_elements(coalesce(args->'items', '[]'::jsonb)) limit 10 loop
      if coalesce(it->>'key', '') = '' or coalesce(trim(it->>'title'), '') = '' then n_skip := n_skip + 1; continue; end if;
      begin
        insert into nest_private.outbox (user_id, key, title, body, tag, url, at)
        values (uid, left(it->>'key', 120), left(trim(it->>'title'), 60), left(trim(it->>'body'), 240),
                left(coalesce(it->>'tag', case when it->>'key' like 'brief:%' then 'morning' else 'nest' end), 40),
                left(coalesce(it->>'url', '/?open=today'), 120),
                greatest(now(), coalesce((it->>'at')::timestamptz,
                                         case when it->>'time' ~ '^\d{2}:\d{2}$'
                                              then ((today || ' ' || (it->>'time'))::timestamp at time zone tz) end,
                                         now())))
        on conflict (user_id, key) do nothing;
        if found then n_in := n_in + 1; else n_skip := n_skip + 1; end if;
      exception when others then n_skip := n_skip + 1;
      end;
    end loop;
    return jsonb_build_object('ok', true, 'queued', n_in, 'skipped', n_skip,
                              'phone_linked', exists (select 1 from nest_private.courier c where c.user_id = uid));

  elsif action = 'answers' then
    -- 0007: his Yes / Maybe / No from the phone, waiting to go to Google. Only his latest answer per meeting.
    update calendar_answers a set status = 'done', note = 'replaced by a newer answer', done_at = now()
     where a.user_id = uid and a.status = 'pending'
       and exists (select 1 from calendar_answers b where b.user_id = uid and b.status = 'pending'
                     and b.google_id = a.google_id and b.created_at > a.created_at);
    return jsonb_build_object('ok', true, 'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'google_id', a.google_id, 'day', a.day, 'title', a.title, 'answer', a.answer)
                       order by a.created_at)
        from calendar_answers a where a.user_id = uid and a.status = 'pending'), '[]'::jsonb));

  elsif action = 'answered' then
    for it in select * from jsonb_array_elements(coalesce(args->'items', '[]'::jsonb)) limit 50 loop
      begin
        update calendar_answers a
           set status = case when coalesce((it->>'ok')::boolean, false) then 'done' else 'failed' end,
               note = left(it->>'note', 200), done_at = now()
         where a.user_id = uid and a.id = (it->>'id')::uuid and a.status = 'pending';
        if found then n_in := n_in + 1; else n_skip := n_skip + 1; end if;
      exception when others then n_skip := n_skip + 1;
      end;
    end loop;
    return jsonb_build_object('ok', true, 'marked', n_in, 'skipped', n_skip);

  elsif action = 'approved' then
    return jsonb_build_object('ok', true, 'items', coalesce((
      select jsonb_agg(jsonb_build_object('id', p.id, 'kind', p.kind, 'payload', p.payload, 'reason', p.reason) order by p.created_at)
        from proposals p where p.user_id = uid and p.status = 'approved' and p.needs_google and p.deleted_at is null), '[]'));

  elsif action = 'mark' then
    for it in select * from jsonb_array_elements(coalesce(args->'items', '[]'::jsonb)) loop
      if it->>'status' not in ('applied','failed') then n_skip := n_skip + 1; continue; end if;
      begin
        update proposals p set status = it->>'status', note = left(it->>'note', 200)
         where p.user_id = uid and p.id = (it->>'id')::uuid and p.status = 'approved';
        if found then n_in := n_in + 1; else n_skip := n_skip + 1; end if;
      exception when others then n_skip := n_skip + 1;
      end;
    end loop;
    return jsonb_build_object('ok', true, 'marked', n_in, 'skipped', n_skip);
  end if;

  return jsonb_build_object('ok', false, 'error', 'unknown action: ' || coalesce(action, ''),
                            'actions', jsonb_build_array('snapshot','propose','cache_calendar','add_mail','notify','answers','answered','approved','mark'));
end $$;
revoke all on function public.nest_gateway(text, text, jsonb) from public;
grant execute on function public.nest_gateway(text, text, jsonb) to anon, authenticated;

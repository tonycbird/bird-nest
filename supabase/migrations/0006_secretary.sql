-- Bird Nest 0006: Nest as a secretary (Dec 9).
-- What it adds:
--   1. The calendar copy remembers his answer to each invite (rsvp) and when Google last changed the event.
--   2. Nest notices a NEW or MOVED meeting today or tomorrow on his own calendars, and queues a buzz:
--      "New meeting today · 2:00–3:00 PM · Budget review. It lands on study; Nest will move study if there's room."
--      Quiet from 9 PM to 5 AM (the 5 AM brief covers the night).
--   3. Claude's morning run queues the 5 AM brief through the door (`notify`).
--   4. The outbox: buzzes waiting to go out. The helper on Cloudflare picks them up every few minutes
--      (`nest_courier`) with its own secret, which the phone links once (`nest_link_courier`). Nothing to paste.
-- Safe to run more than once.

alter table public.calendar_cache add column if not exists rsvp text;            -- his answer: accepted, tentative, needsAction
alter table public.calendar_cache add column if not exists g_updated timestamptz; -- when Google last changed the event

-- Meetings Nest has already looked at (so it only speaks up about what's new or moved).
create table if not exists nest_private.seen (
  user_id     uuid not null references auth.users(id) on delete cascade,
  google_id   text not null,
  day         text not null,
  start_time  text,
  end_time    text,
  title       text,
  seen_at     timestamptz not null default now(),
  primary key (user_id, google_id, day)
);
alter table nest_private.seen enable row level security;
-- Everything already in the copy counts as seen, so the first run after this doesn't buzz about old meetings.
insert into nest_private.seen (user_id, google_id, day, start_time, end_time, title)
  select c.user_id, c.google_id, c.day, c.start_time, c.end_time, c.title from public.calendar_cache c
  on conflict do nothing;

-- Buzzes waiting to go out. `key` keeps each one to once (a brief per day, an alert per change).
create table if not exists nest_private.outbox (
  id         bigint generated always as identity primary key,
  user_id    uuid not null references auth.users(id) on delete cascade,
  key        text not null check (length(key) <= 120),
  title      text not null check (length(title) <= 60),
  body       text check (length(body) <= 240),
  tag        text check (length(tag) <= 40),
  url        text check (length(url) <= 120),
  at         timestamptz not null default now(),
  created_at timestamptz not null default now(),
  taken_at   timestamptz,
  dropped    boolean not null default false,
  unique (user_id, key)
);
alter table nest_private.outbox enable row level security;

-- The helper's secret (only its hash), one per account, linked by the signed-in phone.
create table if not exists nest_private.courier (
  user_id      uuid primary key references auth.users(id) on delete cascade,
  token_hash   text not null,
  linked_at    timestamptz not null default now(),
  last_take_at timestamptz
);
alter table nest_private.courier enable row level security;

-- ---------- small helpers ----------
-- "14:00" → "2:00 PM"
create or replace function nest_private.hm(t text) returns text language sql immutable as $$
  select case when t ~ '^\d{1,2}:\d{2}' then trim(to_char(('2000-01-01 ' || left(t, 5))::timestamp, 'FMHH12:MI AM')) end
$$;
-- "14:00","15:00" → "2:00–3:00 PM";  "11:30","13:00" → "11:30 AM–1:00 PM"
create or replace function nest_private.span(a text, b text) returns text language sql immutable as $$
  select case
    when nest_private.hm(b) is null then nest_private.hm(a)
    when right(nest_private.hm(a), 2) = right(nest_private.hm(b), 2)
      then left(nest_private.hm(a), length(nest_private.hm(a)) - 3) || '–' || nest_private.hm(b)
    else nest_private.hm(a) || '–' || nest_private.hm(b) end
$$;
-- "HH:MM" + minutes
create or replace function nest_private.plus(t text, m int) returns text language sql immutable as $$
  select to_char(('2000-01-01 ' || left(t, 5))::timestamp + make_interval(mins => m), 'HH24:MI')
$$;

-- Is this calendar one he picked on the phone? (Settings → Day). Not picked yet → the ones that look like his own.
create or replace function nest_private.is_mine(uid uuid, cal text) returns boolean
language sql stable security definer set search_path = public, nest_private as $$
  select case
    when cal is null then false
    when jsonb_typeof((select r.data->'value'->'calendars' from nest_rows r
                        where r.user_id = uid and r.tbl = 'settings' and r.id = 'day' and r.deleted_at is null)) = 'array'
      then exists (select 1 from nest_rows r, jsonb_array_elements_text(r.data->'value'->'calendars') c(name)
                    where r.user_id = uid and r.tbl = 'settings' and r.id = 'day' and r.deleted_at is null and c.name = cal)
    else cal ~* '(anthony|tony|bird)' end
$$;

-- Which of his routine blocks (gym, study, the drives) a meeting lands on that day: "gym", "study", "your drive", or null.
create or replace function nest_private.routine_clash(uid uuid, d text, st text, en text) returns text
language sql stable security definer set search_path = public, nest_private as $$
  select case
           when b.data->>'source_type' = 'workout' then 'gym'
           when split_part(split_part(b.data->>'source_id', '|', 2), '~', 1) = 'gym' then 'gym'
           when split_part(split_part(b.data->>'source_id', '|', 2), '~', 1) = 'study' then 'study'
           else 'your drive' end
    from nest_rows b
   where b.user_id = uid and b.tbl = 'blocks' and b.day = d and b.deleted_at is null
     and b.data->>'deleted_at' is null and coalesce(b.data->>'status', 'open') = 'open'
     and (b.data->>'source_type' = 'workout'
          or (b.data->>'source_type' = 'week'
              and split_part(split_part(b.data->>'source_id', '|', 2), '~', 1) in ('gym', 'study', 'drive-in', 'drive-home')))
     and b.data->>'start' ~ '^\d{2}:\d{2}$'
     and left(b.data->>'start', 5) < coalesce(en, nest_private.plus(st, 30))
     and coalesce(nullif(b.data->>'end', ''), nest_private.plus(b.data->>'start', 30)) > st
   order by b.data->>'start'
   limit 1
$$;

-- Look at one event from the calendar copy: remember it, and queue a buzz if it's new or moved today/tomorrow.
create or replace function nest_private.watch_event(uid uuid, tz text, ev jsonb) returns void
language plpgsql security definer set search_path = public, nest_private as $$
declare
  gid text := coalesce(ev->>'google_id', md5(ev::text));
  d text := ev->>'day';
  st text := left(ev->>'start', 5);
  en text := left(nullif(ev->>'end', ''), 5);
  ttl text := left(coalesce(nullif(trim(ev->>'title'), ''), 'A meeting'), 60);
  now_l timestamp := now() at time zone tz;
  today text := to_char(now() at time zone tz, 'YYYY-MM-DD');
  tomorrow text := to_char((now() at time zone tz) + interval '1 day', 'YYYY-MM-DD');
  quiet boolean := extract(hour from (now() at time zone tz)) >= 21 or extract(hour from (now() at time zone tz)) < 5;
  old nest_private.seen%rowtype;
  changed timestamptz;
  what text;
  clash text;
  head text;
  body text;
begin
  if coalesce((ev->>'all_day')::boolean, false) or st is null or st !~ '^\d{2}:\d{2}$' or d is null then return; end if;
  if not nest_private.is_mine(uid, ev->>'calendar') then return; end if;

  select * into old from nest_private.seen s where s.user_id = uid and s.google_id = gid and s.day = d;
  insert into nest_private.seen (user_id, google_id, day, start_time, end_time, title)
  values (uid, gid, d, st, en, ttl)
  on conflict (user_id, google_id, day) do update
    set start_time = excluded.start_time, end_time = excluded.end_time, title = excluded.title, seen_at = now();

  if quiet or d not in (today, tomorrow) then return; end if;
  if d = today and coalesce(en, nest_private.plus(st, 30)) <= to_char(now_l, 'HH24:MI') then return; end if; -- already over

  if old.google_id is null then
    -- New to Nest. Only news if Google changed it lately (an old meeting Nest simply hadn't looked at isn't news).
    begin changed := nullif(ev->>'updated', '')::timestamptz; exception when others then changed := null; end;
    if changed is null or changed < now() - interval '36 hours' then return; end if;
    what := 'new';
  elsif old.start_time is distinct from st or old.end_time is distinct from en then
    what := 'moved';
  else
    return;
  end if;

  clash := nest_private.routine_clash(uid, d, st, en);
  head := case when what = 'new' then 'New meeting ' else 'Meeting moved · ' end
          || case when d = today then 'today' else 'tomorrow' end;
  body := nest_private.span(st, en) || ' · ' || ttl || '.'
          || case when ev->>'rsvp' = 'needsAction' then ' Not answered yet.' else '' end
          || case when clash is not null then ' It lands on ' || clash || '; Nest will move ' ||
                    case when clash = 'your drive' then 'it' else clash end || ' if there''s room.' else '' end;

  insert into nest_private.outbox (user_id, key, title, body, tag, url, at)
  values (uid, left('cal:' || what || ':' || gid || ':' || d || ':' || st || '-' || coalesce(en, ''), 120),
          left(head, 60), left(body, 240), 'calendar', '/?open=today', now())
  on conflict (user_id, key) do nothing;
end $$;
revoke all on function nest_private.watch_event(uuid, text, jsonb) from public;

-- ---------- the door, again: 0004's, plus rsvp/updated on the calendar copy, change alerts, and `notify` ----------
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
                                                                 'title', c.title, 'all_day', c.all_day, 'calendar', c.calendar, 'rsvp', c.rsvp)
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
        insert into calendar_cache (user_id, google_id, day, start_time, end_time, title, all_day, calendar, rsvp, g_updated)
        values (uid, coalesce(it->>'google_id', md5(it::text)), it->>'day', it->>'start', it->>'end',
                left(coalesce(it->>'title', '(busy)'), 160), coalesce((it->>'all_day')::boolean, false), left(it->>'calendar', 80),
                left(it->>'rsvp', 20), (select case when it->>'updated' ~ '^\d{4}-\d{2}-\d{2}T' then (it->>'updated')::timestamptz end))
        on conflict (user_id, google_id, day) do update
          set start_time = excluded.start_time, end_time = excluded.end_time, title = excluded.title,
              all_day = excluded.all_day, calendar = excluded.calendar, rsvp = excluded.rsvp,
              g_updated = excluded.g_updated, updated_at = now();
        n_in := n_in + 1;
      exception when others then n_skip := n_skip + 1; continue;
      end;
      -- 0006: a new or moved meeting today/tomorrow queues a buzz. Never stops the copy if it trips.
      begin perform nest_private.watch_event(uid, tz, it); exception when others then null; end;
    end loop;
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
                            'actions', jsonb_build_array('snapshot','propose','cache_calendar','add_mail','notify','approved','mark'));
end $$;
revoke all on function public.nest_gateway(text, text, jsonb) from public;
grant execute on function public.nest_gateway(text, text, jsonb) to anon, authenticated;

-- ---------- the courier: how buzzes reach the helper on Cloudflare ----------
-- The phone (signed in) asks the helper to link; the helper makes its own secret, keeps it, and sends only
-- its hash here under his sign-in. POST /rest/v1/rpc/nest_link_courier {"hash":"<64 hex>"} with his session.
create or replace function public.nest_link_courier(hash text) returns boolean
language plpgsql security definer set search_path = public, nest_private as $$
begin
  if auth.uid() is null or coalesce(hash, '') !~ '^[0-9a-f]{64}$' then return false; end if;
  insert into nest_private.courier (user_id, token_hash, linked_at) values (auth.uid(), hash, now())
  on conflict (user_id) do update set token_hash = excluded.token_hash, linked_at = now();
  return true;
end $$;
revoke all on function public.nest_link_courier(text) from public;
grant execute on function public.nest_link_courier(text) to authenticated;

-- The helper, every few minutes: POST /rest/v1/rpc/nest_courier {"secret":"…","action":"take"}.
-- Hands over what's waiting (up to a day ahead: the phone's helper sends each at its time) and marks it taken.
-- Anything more than 2 hours late is set aside unsent.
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
      returning o.id, o.key, o.at, o.title, o.body, o.tag, o.url)
    select jsonb_agg(jsonb_build_object('id', case when t.key like 'brief:%' then t.key else 'o:' || t.id end,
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

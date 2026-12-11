-- 0008: Talk (Dec 10), and the new name (Dec 11: the app is Perch now).
-- The ＋ on the phone opens Talk. Everyday things are done on the phone. Anything else he says goes here, and
-- Claude's next run answers through its own narrow door, nest_talk(token, action, args), with the same token as
-- nest_gateway (checked by its hash). Each answer buzzes his phone ("Perch", opens Talk).
-- Claude can offer a change (`act`); the phone only does it when he taps "Do it".
-- Paste this whole file into Supabase → SQL editor → Run. Safe to run more than once. Needs 0006.

create table if not exists public.nest_talk (
  id          uuid primary key,                     -- made on the phone, so a resend is never a double
  user_id     uuid not null default auth.uid() references auth.users(id) on delete cascade,
  said        text not null check (length(said) between 1 and 1000),
  said_at     timestamptz not null default now(),
  reply       text check (length(reply) <= 700),
  act         jsonb,
  replied_at  timestamptz,
  seen_at     timestamptz
);
create index if not exists nest_talk_waiting on public.nest_talk (user_id, replied_at);
alter table public.nest_talk enable row level security;

drop policy if exists "talk: read own" on public.nest_talk;
create policy "talk: read own" on public.nest_talk for select using (user_id = auth.uid());
drop policy if exists "talk: say" on public.nest_talk;
create policy "talk: say" on public.nest_talk for insert
  with check (user_id = auth.uid() and reply is null and act is null and replied_at is null and seen_at is null);
drop policy if exists "talk: seen" on public.nest_talk;
create policy "talk: seen" on public.nest_talk for update using (user_id = auth.uid()) with check (user_id = auth.uid());

revoke all on public.nest_talk from anon, authenticated;
grant select, insert on public.nest_talk to authenticated;
grant update (seen_at) on public.nest_talk to authenticated;   -- the phone only marks an answer seen

create or replace function public.nest_talk(token text, action text, args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public, nest_private, extensions as $$
declare
  uid uuid;
  tz text;
  it jsonb;
  a jsonb;
  acts jsonb;
  n_in int := 0;
  n_skip int := 0;
  r text;
  loc timestamp;
  buzz_at timestamptz;
  allowed text[] := array['task','move','skip','day','workouts','steps','paid','bill_amount','weekly_off'];
begin
  select g.user_id into uid from nest_private.gateway g
   where g.token_hash = encode(extensions.digest(coalesce(token, ''), 'sha256'), 'hex');
  if uid is null then
    return jsonb_build_object('ok', false, 'error', 'bad token, or Perch not connected yet');
  end if;
  tz := coalesce((select s.tz from public.settings s where s.user_id = uid), 'America/Los_Angeles');
  args := coalesce(args, '{}'::jsonb);

  if action = 'list' then
    -- What he said that's waiting for an answer (the last 3 days), and the last few answered, for context.
    return jsonb_build_object('ok', true,
      'now_local', to_char(now() at time zone tz, 'YYYY-MM-DD HH24:MI'),
      'waiting', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'said', t.said,
                                    'said_local', to_char(t.said_at at time zone tz, 'YYYY-MM-DD HH24:MI')) order by t.said_at)
                             from public.nest_talk t
                            where t.user_id = uid and t.replied_at is null and t.said_at > now() - interval '3 days'), '[]'::jsonb),
      'recent', coalesce((select jsonb_agg(x order by x->>'at') from (
                            select jsonb_build_object('said', t.said, 'reply', t.reply, 'at', to_char(t.said_at at time zone tz, 'YYYY-MM-DD HH24:MI')) x
                              from public.nest_talk t
                             where t.user_id = uid and t.replied_at is not null and t.said_at > now() - interval '7 days'
                             order by t.said_at desc limit 8) q), '[]'::jsonb));

  elsif action = 'reply' then
    for it in select * from jsonb_array_elements(coalesce(args->'items', '[]'::jsonb)) limit 20 loop
      r := trim(coalesce(it->>'reply', ''));
      if r = '' then n_skip := n_skip + 1; continue; end if;
      -- Only changes the phone knows how to do, at most 5 (anything else is dropped).
      acts := '[]'::jsonb;
      if jsonb_typeof(it->'do') = 'array' then
        for a in select * from jsonb_array_elements(it->'do') limit 5 loop
          if jsonb_typeof(a) = 'object' and a->>'type' = any(allowed) and length(a::text) <= 400 then acts := acts || jsonb_build_array(a); end if;
        end loop;
      end if;
      begin
        update public.nest_talk t
           set reply = left(r, 700), act = case when jsonb_array_length(acts) > 0 then acts end, replied_at = now()
         where t.user_id = uid and t.id = (it->>'id')::uuid and t.replied_at is null;
        if not found then n_skip := n_skip + 1; continue; end if;
        n_in := n_in + 1;
        -- The buzz. Quiet hours: an answer made between 9 PM and 5 AM waits for 5 AM.
        loc := now() at time zone tz;
        buzz_at := case
          when extract(hour from loc) < 5 then (date_trunc('day', loc) + interval '5 hours') at time zone tz
          when extract(hour from loc) >= 21 then (date_trunc('day', loc) + interval '1 day 5 hours') at time zone tz
          else now() end;
        insert into nest_private.outbox (user_id, key, nid, title, body, tag, url, at)
        values (uid, left('talk:' || (it->>'id'), 120), left('talk:' || (it->>'id'), 120), 'Perch', left(r, 200), 'talk', '/?open=talk', buzz_at)
        on conflict (user_id, key) do nothing;
      exception when others then n_skip := n_skip + 1;
      end;
    end loop;
    return jsonb_build_object('ok', true, 'answered', n_in, 'skipped', n_skip,
                              'phone_linked', exists (select 1 from nest_private.courier c where c.user_id = uid));
  end if;

  return jsonb_build_object('ok', false, 'error', 'unknown action: ' || coalesce(action, ''), 'actions', jsonb_build_array('list', 'reply'));
end $$;
revoke all on function public.nest_talk(text, text, jsonb) from public;
grant execute on function public.nest_talk(text, text, jsonb) to anon, authenticated;

-- ---------- the new name in buzz words (Dec 11): the same two functions as 0006 and 0007, "Perch" for "Nest" ----------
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
          || case when clash is not null then ' It lands on ' || clash || '; Perch will move ' ||
                    case when clash = 'your drive' then 'it' else clash end || ' if there''s room.' else '' end;

  insert into nest_private.outbox (user_id, key, title, body, tag, url, at)
  values (uid, left('cal:' || what || ':' || gid || ':' || d || ':' || st || '-' || coalesce(en, ''), 120),
          left(head, 60), left(body, 240), 'calendar', '/?open=today', now())
  on conflict (user_id, key) do nothing;
end $$;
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
            left(nest_private.hm(p.sa) || ' ' || p.ta || ' and ' || nest_private.hm(p.sb) || ' ' || p.tb || ' overlap. Open Perch to pick one.', 240),
            'double', '/?open=answers', now())
    on conflict (user_id, key) do nothing;
  end loop;
end $$;
revoke all on function nest_private.watch_event(uuid, text, jsonb) from public;
revoke all on function nest_private.plan_doubles(uuid, text, text, text) from public;

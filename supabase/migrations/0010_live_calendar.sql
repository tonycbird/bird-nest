-- 0010 · Live calendar (Dec 13, ROADMAP N2: "Google events in Perch within minutes").
-- Perch's helper (the Cloudflare Worker) reads his calendar's private iCal address every 15 minutes and
-- hands the next five weeks to Supabase through the courier door it already has (its own secret, hash only here).
-- It only touches events from that one calendar: Claude's runs still copy the others, add drive times,
-- and send his answers and plans. Safe to run twice.

drop function if exists public.nest_courier(text, text);

create or replace function public.nest_courier(secret text, action text default 'take', args jsonb default '{}'::jsonb)
returns jsonb
language plpgsql security definer set search_path = public, nest_private, extensions as $$
declare
  uid uuid;
  items jsonb;
  tz text;
  cal text;
  d_from text;
  d_to text;
  it jsonb;
  ids text[] := '{}';
  n_in int := 0;
  n_skip int := 0;
  n_gone int := 0;
  gid text;
  d_near text;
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

  elsif action = 'calendar' then
    -- args: {"calendar": "anthony@theheart.online", "from": "YYYY-MM-DD", "to": "YYYY-MM-DD",
    --        "events": [{"google_id","day","start","end","title","all_day","rsvp","updated","location"}]}
    tz := coalesce((select s.tz from public.settings s where s.user_id = uid), 'America/Los_Angeles');
    cal := left(nullif(trim(args->>'calendar'), ''), 80);
    d_from := args->>'from'; d_to := args->>'to';
    if cal is null or coalesce(d_from, '') !~ '^\d{4}-\d{2}-\d{2}$' or coalesce(d_to, '') !~ '^\d{4}-\d{2}-\d{2}$'
       or d_to < d_from or d_to::date - d_from::date > 40 then
      return jsonb_build_object('ok', false, 'error', 'bad calendar args');
    end if;
    d_near := least(d_to, to_char(d_from::date + 6, 'YYYY-MM-DD')); -- drives and double-bookings are planned a week out
    for it in select * from jsonb_array_elements(coalesce(args->'events', '[]'::jsonb)) limit 800 loop
      begin
        if coalesce(it->>'google_id', '') = '' or coalesce(it->>'day', '') < d_from or coalesce(it->>'day', '') > d_to then
          n_skip := n_skip + 1; continue;
        end if;
        -- The feed's id can differ from Google's own for invites made elsewhere (Outlook): the same meeting
        -- (day, times, title) already copied by Claude keeps its id, so there's never a second copy.
        gid := left(it->>'google_id', 200);
        select c.google_id into gid from calendar_cache c
         where c.user_id = uid and c.day = it->>'day' and c.google_id <> gid
           and c.start_time is not distinct from (it->>'start') and c.end_time is not distinct from (it->>'end')
           and lower(c.title) = lower(left(coalesce(it->>'title', '(busy)'), 160))
           and not exists (select 1 from calendar_cache x where x.user_id = uid and x.day = it->>'day' and x.google_id = left(it->>'google_id', 200))
         limit 1;
        gid := coalesce(gid, left(it->>'google_id', 200));
        it := it || jsonb_build_object('google_id', gid);
        insert into calendar_cache as c (user_id, google_id, day, start_time, end_time, title, all_day, calendar, rsvp, g_updated, location, drive_min)
        values (uid, gid, it->>'day', it->>'start', it->>'end',
                left(coalesce(it->>'title', '(busy)'), 160), coalesce((it->>'all_day')::boolean, false), cal,
                left(it->>'rsvp', 20), (select case when it->>'updated' ~ '^\d{4}-\d{2}-\d{2}T' then (it->>'updated')::timestamptz end),
                left(nullif(trim(it->>'location'), ''), 160), null)
        on conflict (user_id, google_id, day) do update
          set start_time = excluded.start_time, end_time = excluded.end_time, title = excluded.title,
              all_day = excluded.all_day, calendar = excluded.calendar, rsvp = excluded.rsvp,
              g_updated = coalesce(excluded.g_updated, c.g_updated), location = excluded.location,
              -- Claude's drive estimate stays while the place and time do.
              drive_min = case when c.location is not distinct from excluded.location and c.start_time is not distinct from excluded.start_time
                               then c.drive_min end,
              updated_at = now();
        ids := ids || (gid || '|' || (it->>'day'));
        n_in := n_in + 1;
      exception when others then n_skip := n_skip + 1; continue;
      end;
      begin perform nest_private.watch_event(uid, tz, it || jsonb_build_object('calendar', cal)); exception when others then null; end;
    end loop;
    -- Gone from this calendar (moved off the week, deleted, declined): off the copy. Never on an empty read.
    if n_in > 0 then
      delete from calendar_cache c
       where c.user_id = uid and c.calendar = cal and c.day >= d_from and c.day <= d_to
         and not ((c.google_id || '|' || c.day) = any(ids));
      get diagnostics n_gone = row_count;
    end if;
    begin perform nest_private.plan_leaves(uid, tz, d_from, d_near); exception when others then null; end;
    begin perform nest_private.plan_doubles(uid, tz, d_from, d_near); exception when others then null; end;
    return jsonb_build_object('ok', true, 'cached', n_in, 'removed', n_gone, 'skipped', n_skip);
  end if;
  return jsonb_build_object('ok', false, 'error', 'unknown action');
end $$;
revoke all on function public.nest_courier(text, text, jsonb) from public;
grant execute on function public.nest_courier(text, text, jsonb) to anon, authenticated;

-- Two-way sync (Dec 26): each device asks "what changed since I last looked", so that's quick however many rows there are.
create index if not exists nest_rows_updated on public.nest_rows (user_id, updated_at);

-- Bird Nest 0008: Talk to Nest (Dec 10).
-- The ＋ on the phone opens Talk. Everyday things are done on the phone. Anything else he says goes here, and
-- Claude's next run answers through its own narrow door, nest_talk(token, action, args), with the same token as
-- nest_gateway (checked by its hash). Each answer buzzes his phone ("Nest · …", opens Talk).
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
    return jsonb_build_object('ok', false, 'error', 'bad token, or Nest not connected yet');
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
        values (uid, left('talk:' || (it->>'id'), 120), left('talk:' || (it->>'id'), 120), 'Nest', left(r, 200), 'talk', '/?open=talk', buzz_at)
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

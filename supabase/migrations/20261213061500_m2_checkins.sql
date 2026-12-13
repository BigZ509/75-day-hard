-- M2 stage D1: milestone check-ins (kit T09, CHALLENGE_RULES.md "Milestones").
--
-- On a milestone day (1, 7, 15, 25, 38, 50, 60, 75) a participant can answer four questions: accomplishments, obstacle,
-- measurable progress, next adjustment. Check-ins are PRIVATE to their author (admins get no access, DATA_MODEL.md),
-- earn no XP, and the squad's feed says only "Bob reached the day 7 milestone". Missing one is allowed and has no
-- effect. A check-in can be made on its milestone day only (local calendar day, like tasks).
-- D2: an optional photo, stored by the same checked upload route as task proof (D-028), and ALWAYS private
-- (private.can_view_proof shows check-in photos to their author only, D-026).

-- The milestone days, from docs/product/config/sample-challenge.json (a database test checks they match).
create function private.milestone_days() returns integer[]
language sql immutable set search_path = '' as $$
  select array[1, 7, 15, 25, 38, 50, 60, 75];
$$;
revoke all on function private.milestone_days() from public, anon, authenticated;

create table public.milestone_checkins (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day_index integer not null check (day_index between 1 and 75),
  accomplishments text not null check (char_length(accomplishments) between 1 and 1000),
  obstacle text not null check (char_length(obstacle) between 1 and 1000),
  progress text not null check (char_length(progress) between 1 and 1000),
  adjustment text not null check (char_length(adjustment) between 1 and 1000),
  photo_path text references public.proof_photos (object_path),
  created_at timestamptz not null default now(),
  unique (challenge_id, user_id, day_index)
);

-- Author only. No admin or squad access, ever (the feed event carries the day and nothing else).
alter table public.milestone_checkins enable row level security;
revoke all on public.milestone_checkins from anon;
revoke insert, update, delete, truncate, references, trigger, maintain on public.milestone_checkins from authenticated;
create policy "users read their own check-ins" on public.milestone_checkins
  for select to authenticated using (user_id = (select auth.uid()) and private.is_challenge_member(challenge_id));

alter table public.activity_events drop constraint activity_events_type_check;
alter table public.activity_events add constraint activity_events_type_check
  check (type in ('task_completed', 'member_joined', 'goals_approved', 'perfect_day', 'day_missed', 'milestone_reached'));

-- Today's check-in, if the caller may make one now: a participant (active member with approved goals; an admin
-- without goals has nothing to check in on) on a milestone day. Returns that day, or raises forbidden / checkin_closed.
create function private.open_checkin_day(p_challenge_id uuid, p_day integer) returns integer
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_start date;
begin
  select start_date into v_start from public.challenges where id = p_challenge_id;
  if v_user is null or v_start is null or not private.is_challenge_member(p_challenge_id) or not exists (
    select 1 from public.commitments k where k.challenge_id = p_challenge_id and k.user_id = v_user and k.status = 'approved'
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_day is null or not (p_day = any (private.milestone_days()))
     or private.challenge_today(p_challenge_id) - v_start + 1 <> p_day then
    raise exception 'checkin_closed' using errcode = 'P0001';
  end if;
  return p_day;
end;
$$;
revoke all on function private.open_checkin_day(uuid, integer) from public, anon, authenticated;

-- An upload slot for today's check-in photo (D2). Same rules as the check-in itself; expires in 15 minutes.
create function public.create_checkin_upload_intent(p_challenge_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_start date;
  v_day integer;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select start_date into v_start from public.challenges where id = p_challenge_id;
  v_day := private.challenge_today(p_challenge_id) - v_start + 1;
  perform private.open_checkin_day(p_challenge_id, v_day);
  if exists (select 1 from public.milestone_checkins c where c.challenge_id = p_challenge_id and c.user_id = v_user and c.day_index = v_day) then
    raise exception 'already_checked_in' using errcode = 'P0001';
  end if;
  v_path := format('challenge/%s/user/%s/%s.jpg', p_challenge_id, v_user, v_id);
  insert into public.upload_intents (id, kind, challenge_id, user_id, object_path, expires_at)
  values (v_id, 'checkin', p_challenge_id, v_user, v_path, now() + interval '15 minutes');
  return jsonb_build_object('intent_id', v_id, 'path', v_path);
end;
$$;
revoke all on function public.create_checkin_upload_intent(uuid) from public, anon;
grant execute on function public.create_checkin_upload_intent(uuid) to authenticated;

-- Save today's check-in, optionally with a photo the upload route stored (p_intent_id). Errors: not_authenticated,
-- forbidden (not a participant), checkin_closed (today isn't that milestone day), invalid_fields, invalid_proof,
-- already_checked_in.
create function public.submit_checkin(p_challenge_id uuid, p_day integer, p_responses jsonb, p_intent_id uuid default null)
returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_challenge public.challenges%rowtype;
  v_key text;
  v_clean jsonb := '{}'::jsonb;
  v_intent public.upload_intents%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  perform private.open_checkin_day(p_challenge_id, p_day);
  select * into v_challenge from public.challenges where id = p_challenge_id;

  -- Exactly the four answers, each 1-1000 characters of text. Nothing else is stored.
  if p_responses is null or jsonb_typeof(p_responses) <> 'object'
     or (select count(*) from jsonb_object_keys(p_responses)) <> 4 then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  foreach v_key in array array['accomplishments', 'obstacle', 'progress', 'adjustment'] loop
    if jsonb_typeof(p_responses -> v_key) is distinct from 'string'
       or char_length(btrim(p_responses ->> v_key)) not between 1 and 1000 then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;
    v_clean := v_clean || jsonb_build_object(v_key, btrim(p_responses ->> v_key));
  end loop;

  -- The photo, if any: the caller's own check-in intent for this challenge, stored by the route, unexpired, unused, and
  -- the file exists (same checks as task proof). It stays private: shared = false, kind 'checkin'.
  if p_intent_id is not null then
    select * into v_intent from public.upload_intents
    where id = p_intent_id and user_id = v_user and challenge_id = p_challenge_id and kind = 'checkin'
    for update;
    if not found or v_intent.used_at is not null or v_intent.stored_at is null or v_intent.expires_at <= now()
       or not exists (select 1 from storage.objects o where o.bucket_id = 'proof' and o.name = v_intent.object_path) then
      raise exception 'invalid_proof' using errcode = 'P0001';
    end if;
    update public.upload_intents set used_at = now() where id = v_intent.id;
    insert into public.proof_photos (object_path, kind, challenge_id, user_id, shared)
    values (v_intent.object_path, 'checkin', p_challenge_id, v_user, false);
  end if;

  insert into public.milestone_checkins (challenge_id, user_id, day_index, accomplishments, obstacle, progress, adjustment, photo_path)
  values (p_challenge_id, v_user, p_day, v_clean ->> 'accomplishments', v_clean ->> 'obstacle', v_clean ->> 'progress',
          v_clean ->> 'adjustment', v_intent.object_path)
  on conflict (challenge_id, user_id, day_index) do nothing;
  if not found then
    raise exception 'already_checked_in' using errcode = 'P0001'; -- rolls back the photo bookkeeping above too
  end if;

  insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key)
  values (v_challenge.group_id, p_challenge_id, v_user, 'milestone_reached', jsonb_build_object('day', p_day),
          'milestone:' || p_challenge_id || ':' || v_user || ':' || p_day);
end;
$$;

revoke all on function public.submit_checkin(uuid, integer, jsonb, uuid) from public, anon;
grant execute on function public.submit_checkin(uuid, integer, jsonb, uuid) to authenticated;

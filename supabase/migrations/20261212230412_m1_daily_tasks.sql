-- M1 stage D: daily tasks, completion, XP ledger and activity events (kit T04 without photo storage, D-020).
-- Scoring rules live here, not in the app: XP comes from the rules snapshot, time from the server in the challenge's
-- zone, one ledger effect per task, and nothing that touches XP is client-writable (supabase/README.md).

create table public.daily_tasks (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day_index integer not null check (day_index between 1 and 75),
  day_date date not null,
  slot_id text not null,
  track text not null check (track in ('shared', 'personal')),
  xp integer not null check (xp between 0 and 100),
  evidence text[] not null,
  target text not null,
  minutes integer,
  commitment_id uuid not null references public.commitments (id),
  -- Set for slots whose proof isn't built yet (workout, movement need a photo): can't be completed, no XP (D-020).
  locked_reason text check (locked_reason in ('photo_proof_pending')),
  status text not null default 'open' check (status in ('open', 'completed')),
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (challenge_id, user_id, day_index, slot_id),
  check ((status = 'completed') = (completed_at is not null))
);
create index daily_tasks_day_idx on public.daily_tasks (challenge_id, day_index);

-- The evidence a member typed. Private to its author (never in the feed, never readable by the squad).
create table public.submissions (
  id uuid primary key default gen_random_uuid(),
  daily_task_id uuid not null unique references public.daily_tasks (id) on delete cascade, -- one accepted per task (no reversals in M1)
  user_id uuid not null references auth.users (id) on delete cascade,
  idempotency_key uuid not null,
  fields jsonb not null,
  received_at timestamptz not null default now(), -- server time; the client sends no timestamps that count
  unique (user_id, idempotency_key)
);

-- Append-only XP: one effect per task, amount from the rules snapshot.
create table public.point_ledger (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  daily_task_id uuid not null unique references public.daily_tasks (id) on delete cascade,
  submission_id uuid not null references public.submissions (id) on delete cascade,
  effect_id text not null unique,
  day_index integer not null check (day_index between 1 and 75),
  amount integer not null check (amount between 0 and 100),
  reason text not null,
  created_at timestamptz not null default now()
);
create index point_ledger_member_idx on public.point_ledger (challenge_id, user_id, day_index);

-- Squad activity for the feed (stage E). Safe payload only: what and how much, never evidence text.
create table public.activity_events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  challenge_id uuid references public.challenges (id) on delete cascade,
  actor_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('task_completed', 'member_joined', 'goals_approved')),
  payload jsonb not null default '{}'::jsonb,
  event_key text not null unique,
  created_at timestamptz not null default now()
);
create index activity_events_group_idx on public.activity_events (group_id, created_at desc);

-- ---------------------------------------------------------------------------------------------------------------
-- Row-level security and privileges (supabase/README.md)
-- ---------------------------------------------------------------------------------------------------------------
alter table public.daily_tasks enable row level security;
alter table public.submissions enable row level security;
alter table public.point_ledger enable row level security;
alter table public.activity_events enable row level security;

revoke all on public.daily_tasks, public.submissions, public.point_ledger, public.activity_events from anon;
revoke insert, update, delete, truncate, references, trigger
  on public.daily_tasks, public.submissions, public.point_ledger, public.activity_events from authenticated;

-- Squad members see each other's checklists (done or not, like "Friends today"); the goals are already shared.
create policy "members read their challenge's daily tasks" on public.daily_tasks
  for select to authenticated using (private.is_challenge_member(challenge_id));
-- Evidence and XP entries: only your own (rankings get their own projection in T08).
create policy "users read their own submissions" on public.submissions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "users read their own XP" on public.point_ledger
  for select to authenticated using (user_id = (select auth.uid()) and private.is_challenge_member(challenge_id));
create policy "members read their squad's activity" on public.activity_events
  for select to authenticated using (private.is_group_member(group_id));

-- ---------------------------------------------------------------------------------------------------------------
-- Commands
-- ---------------------------------------------------------------------------------------------------------------

-- Today's tasks for the caller, created on first request from the goals in effect this week (idempotent). Returns
-- nothing before day 1, after day 75, or without approved goals. No cron: day closure is T07.
create function public.get_today(p_challenge_id uuid) returns setof public.daily_tasks
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_challenge public.challenges%rowtype;
  v_today date;
  v_day integer;
  v_commitment public.commitments%rowtype;
  v_rules public.challenge_rules%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not private.is_challenge_member(p_challenge_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_challenge from public.challenges where id = p_challenge_id;
  v_today := private.challenge_today(p_challenge_id);
  v_day := v_today - v_challenge.start_date + 1;
  if v_day < 1 or v_day > v_challenge.duration_days then
    return;
  end if;

  select * into v_commitment from public.commitments
  where challenge_id = p_challenge_id and user_id = v_user and status = 'approved'
    and effective_week <= private.week_of_day(v_day)
  order by version desc limit 1;
  if found then
    select * into v_rules from public.challenge_rules
    where challenge_id = p_challenge_id and version = v_challenge.rules_version;
    insert into public.daily_tasks (challenge_id, user_id, day_index, day_date, slot_id, track, xp, evidence, target,
                                    minutes, commitment_id, locked_reason)
    select p_challenge_id, v_user, v_day, v_today, s->>'id', s->>'track', (s->>'xp')::integer,
           array(select jsonb_array_elements_text(s->'evidence')),
           v_commitment.targets -> (s->>'id') ->> 'target',
           (v_commitment.targets -> (s->>'id') ->> 'minutes')::integer,
           v_commitment.id,
           case when s->'evidence' ? 'photo' then 'photo_proof_pending' end
    from jsonb_array_elements(v_rules.slots) s
    on conflict (challenge_id, user_id, day_index, slot_id) do nothing;
  end if;

  return query select * from public.daily_tasks
    where challenge_id = p_challenge_id and user_id = v_user and day_index = v_day
    order by track desc, xp desc, slot_id;
end;
$$;

-- Checks the typed evidence for a task's evidence type. Returns the cleaned fields, or raises invalid_fields.
create function private.clean_evidence(p_evidence text[], p_fields jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare
  v_kind text := p_evidence[1];
  v_allowed text[];
  v_text text;
  v_number numeric;
begin
  if jsonb_typeof(p_fields) is distinct from 'object' then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  v_allowed := case v_kind
    when 'book_title' then array['book_title', 'quantity', 'summary']
    when 'counter_or_confirmation' then array['count', 'confirmed']
    when 'written_response' then array['text']
    when 'journal_or_photo' then array['note']
    when 'configured_artifact_or_log' then array['minutes', 'note']
    else array[]::text[] end;
  if cardinality(v_allowed) = 0 or exists (select 1 from jsonb_object_keys(p_fields) k where k <> all (v_allowed)) then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  if v_kind = 'counter_or_confirmation' then
    if jsonb_typeof(p_fields->'count') = 'number' then
      v_number := (p_fields->>'count')::numeric;
      if v_number <> trunc(v_number) or v_number not between 1 and 50 or p_fields ? 'confirmed' then
        raise exception 'invalid_fields' using errcode = '22023';
      end if;
      return jsonb_build_object('count', v_number::integer);
    elsif p_fields->'confirmed' = 'true'::jsonb and not p_fields ? 'count' then
      return jsonb_build_object('confirmed', true);
    end if;
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  if v_kind = 'configured_artifact_or_log' then
    if jsonb_typeof(p_fields->'minutes') is distinct from 'number' then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;
    v_number := (p_fields->>'minutes')::numeric;
    v_text := btrim(coalesce(p_fields->>'note', ''));
    if v_number <> trunc(v_number) or v_number not between 1 and 600 or char_length(v_text) not between 1 and 500 then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;
    return jsonb_build_object('minutes', v_number::integer, 'note', v_text);
  end if;

  if v_kind = 'book_title' then
    if char_length(btrim(coalesce(p_fields->>'book_title', ''))) not between 1 and 120
       or char_length(btrim(coalesce(p_fields->>'quantity', ''))) not between 1 and 60
       or char_length(btrim(coalesce(p_fields->>'summary', ''))) not between 1 and 500
       or jsonb_typeof(p_fields->'book_title') is distinct from 'string'
       or jsonb_typeof(p_fields->'quantity') is distinct from 'string'
       or jsonb_typeof(p_fields->'summary') is distinct from 'string' then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;
    return jsonb_build_object('book_title', btrim(p_fields->>'book_title'), 'quantity', btrim(p_fields->>'quantity'),
                              'summary', btrim(p_fields->>'summary'));
  end if;

  -- written_response and journal_or_photo: one text field
  v_text := btrim(coalesce(p_fields->>(v_allowed[1]), ''));
  if jsonb_typeof(p_fields->(v_allowed[1])) is distinct from 'string' or char_length(v_text) not between 1 and 500 then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  return jsonb_build_object(v_allowed[1], v_text);
end;
$$;

-- Completes one of the caller's tasks for today. One transaction: lock the task, check everything, save the
-- evidence, append ONE ledger effect with the slot's XP, mark it done, add one feed event. The same idempotency key
-- (or a second attempt for a completed task) returns the existing receipt and changes nothing.
create function public.complete_task(p_task_id uuid, p_idempotency_key uuid, p_fields jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_task public.daily_tasks%rowtype;
  v_existing public.submissions%rowtype;
  v_fields jsonb;
  v_submission uuid;
  v_group uuid;
  v_xp_today integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_idempotency_key is null then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  -- A retry of a request that already succeeded: same answer, nothing new.
  select * into v_existing from public.submissions where user_id = v_user and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.daily_task_id <> p_task_id then
      raise exception 'idempotency_key_reused' using errcode = 'P0001';
    end if;
    return private.task_receipt(p_task_id, true);
  end if;

  -- Lock the task: concurrent completions of the same task queue here, so only the first one can score.
  select * into v_task from public.daily_tasks where id = p_task_id for update;
  if not found or v_task.user_id <> v_user or not private.is_challenge_member(v_task.challenge_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_task.status = 'completed' then
    return private.task_receipt(p_task_id, true);
  end if;
  if v_task.locked_reason is not null then
    raise exception 'photo_required' using errcode = 'P0001';
  end if;
  -- The day closes at local midnight in the challenge's zone (cutoff: next_local_midnight_exclusive).
  if private.challenge_today(v_task.challenge_id) <> v_task.day_date then
    raise exception 'deadline_passed' using errcode = 'P0001';
  end if;

  v_fields := private.clean_evidence(v_task.evidence, p_fields);
  -- Personal tasks count only when they meet the approved daily minutes (review T-102 R1). More earns no extra XP.
  if v_task.minutes is not null and (v_fields->>'minutes')::integer < v_task.minutes then
    raise exception 'below_target' using errcode = 'P0001';
  end if;
  insert into public.submissions (daily_task_id, user_id, idempotency_key, fields)
  values (p_task_id, v_user, p_idempotency_key, v_fields) returning id into v_submission;
  insert into public.point_ledger (challenge_id, user_id, daily_task_id, submission_id, effect_id, day_index, amount, reason)
  values (v_task.challenge_id, v_user, p_task_id, v_submission, 'complete:' || p_task_id, v_task.day_index, v_task.xp, 'task_completed');

  select coalesce(sum(amount), 0) into v_xp_today from public.point_ledger
  where challenge_id = v_task.challenge_id and user_id = v_user and day_index = v_task.day_index;
  if v_xp_today > 100 then
    raise exception 'daily_cap_exceeded' using errcode = 'P0001'; -- can't happen with 100-XP rules; rolls back if it does
  end if;

  update public.daily_tasks set status = 'completed', completed_at = now() where id = p_task_id;
  select group_id into v_group from public.challenges where id = v_task.challenge_id;
  insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key)
  values (v_group, v_task.challenge_id, v_user, 'task_completed',
          jsonb_build_object('slot_id', v_task.slot_id, 'xp', v_task.xp, 'day', v_task.day_index),
          'task_completed:' || p_task_id);
  return private.task_receipt(p_task_id, false);
end;
$$;

-- What the app shows after a completion: the task's XP and the member's XP for that day.
create function private.task_receipt(p_task_id uuid, p_already boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'task_id', t.id, 'xp', coalesce(l.amount, 0), 'already_completed', p_already,
    'xp_today', (select coalesce(sum(x.amount), 0) from public.point_ledger x
                 where x.challenge_id = t.challenge_id and x.user_id = t.user_id and x.day_index = t.day_index))
  from public.daily_tasks t left join public.point_ledger l on l.daily_task_id = t.id
  where t.id = p_task_id;
$$;

revoke all on function private.clean_evidence(text[], jsonb), private.task_receipt(uuid, boolean) from public;
revoke all on function public.get_today(uuid), public.complete_task(uuid, uuid, jsonb) from public, anon;
grant execute on function public.get_today(uuid), public.complete_task(uuid, uuid, jsonb) to authenticated;

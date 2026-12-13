-- M2 stage B: daily closure, daily results, perfect days, streaks and the missed-day summary (kit T07 core, D-027).
--
-- A day ends at local midnight in the challenge's time zone. pg_cron runs private.close_due_days() every 5 minutes;
-- it closes every ended day that isn't closed yet (so it catches up after downtime) and is safe to run twice.
-- Closing a day:
--   1. creates the day's tasks for eligible members who never opened the app,
--   2. marks still-open tasks `missed` (a missed task can never be completed afterwards),
--   3. writes one daily_results row per eligible member,
--   4. posts a perfect-day event per perfect member, and ONE missed-day summary per squad.
-- Eligible: an active member with approved goals in force that day, approved on or before that day (no retroactive
-- credit or blame, D-023). Results are `provisional` for 24 hours after closing, then `final`.

create extension if not exists pg_cron with schema pg_catalog;

-- ---------------------------------------------------------------------------------------------------------------
-- Task status `missed`, final once set
-- ---------------------------------------------------------------------------------------------------------------
alter table public.daily_tasks drop constraint daily_tasks_status_check;
alter table public.daily_tasks add constraint daily_tasks_status_check check (status in ('open', 'completed', 'missed'));

-- The cutoff is authoritative: whatever path tries to change a missed task (a late completion racing the closure, a
-- retry after midnight), the whole transaction fails, so no XP, submission or photo can be recorded for it.
create function private.missed_is_final() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.status = 'missed' and new.status <> 'missed' then
    raise exception 'deadline_passed' using errcode = 'P0001';
  end if;
  return new;
end;
$$;
revoke all on function private.missed_is_final() from public;
create trigger daily_tasks_missed_is_final before update of status on public.daily_tasks
  for each row execute function private.missed_is_final();

-- ---------------------------------------------------------------------------------------------------------------
-- Feed: perfect days, and a squad-wide missed-day summary with no single actor
-- ---------------------------------------------------------------------------------------------------------------
alter table public.activity_events drop constraint activity_events_type_check;
alter table public.activity_events add constraint activity_events_type_check
  check (type in ('task_completed', 'member_joined', 'goals_approved', 'perfect_day', 'day_missed'));
alter table public.activity_events alter column actor_id drop not null;
alter table public.activity_events add constraint activity_events_actor_check check (actor_id is not null or type = 'day_missed');

-- ---------------------------------------------------------------------------------------------------------------
-- Results
-- ---------------------------------------------------------------------------------------------------------------
create table public.daily_results (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  day_index integer not null check (day_index between 1 and 75),
  day_date date not null,
  xp integer not null check (xp between 0 and 100),
  done integer not null check (done >= 0),
  total integer not null check (total >= done),
  perfect boolean not null,
  status text not null default 'provisional' check (status in ('provisional', 'final')),
  closed_at timestamptz not null,
  finalized_at timestamptz,
  primary key (challenge_id, user_id, day_index),
  check (perfect = (total > 0 and done = total)),
  check ((status = 'final') = (finalized_at is not null))
);

-- Own results only. Squad standings (stage C) come from a function that returns totals, never these rows.
alter table public.daily_results enable row level security;
revoke all on public.daily_results from anon;
revoke insert, update, delete, truncate, references, trigger, maintain on public.daily_results from authenticated;
create policy "users read their own daily results" on public.daily_results
  for select to authenticated using (user_id = (select auth.uid()) and private.is_challenge_member(challenge_id));

-- Which days are closed. Private schema: not exposed by the API.
create table private.day_closures (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  day_index integer not null check (day_index between 1 and 75),
  closed_at timestamptz not null,
  primary key (challenge_id, day_index)
);
revoke all on private.day_closures from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------------------------------------------

-- The tasks of one member's day, from the goals in force that week (same rule as get_today). Does nothing if the
-- member has no approved goals for that week.
create function private.ensure_day_tasks(p_challenge_id uuid, p_user_id uuid, p_day integer) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_challenge public.challenges%rowtype;
  v_commitment public.commitments%rowtype;
  v_rules public.challenge_rules%rowtype;
begin
  select * into v_challenge from public.challenges where id = p_challenge_id;
  select * into v_commitment from public.commitments
  where challenge_id = p_challenge_id and user_id = p_user_id and status = 'approved'
    and effective_week <= private.week_of_day(p_day)
  order by version desc limit 1;
  if not found then
    return;
  end if;
  select * into v_rules from public.challenge_rules where challenge_id = p_challenge_id and version = v_challenge.rules_version;
  insert into public.daily_tasks (challenge_id, user_id, day_index, day_date, slot_id, track, xp, evidence, target,
                                  minutes, commitment_id, locked_reason)
  select p_challenge_id, p_user_id, p_day, v_challenge.start_date + p_day - 1, s->>'id', s->>'track', (s->>'xp')::integer,
         array(select jsonb_array_elements_text(s->'evidence')),
         v_commitment.targets -> (s->>'id') ->> 'target',
         (v_commitment.targets -> (s->>'id') ->> 'minutes')::integer,
         v_commitment.id, null
  from jsonb_array_elements(v_rules.slots) s
  on conflict (challenge_id, user_id, day_index, slot_id) do nothing;
end;
$$;

-- Consecutive perfect days ending at p_day (0 if p_day wasn't perfect). Days without a result (before the member's
-- goals were approved) neither count nor break the run.
create function private.streak_at(p_challenge_id uuid, p_user_id uuid, p_day integer) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from public.daily_results r
  where r.challenge_id = p_challenge_id and r.user_id = p_user_id and r.day_index <= p_day and r.perfect
    and r.day_index > coalesce((
      select max(x.day_index) from public.daily_results x
      where x.challenge_id = p_challenge_id and x.user_id = p_user_id and x.day_index <= p_day and not x.perfect
    ), 0);
$$;

-- Close one day of one challenge. Idempotent: a closed day is never closed again.
create function private.close_day(p_challenge_id uuid, p_day integer, p_now timestamptz) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_challenge public.challenges%rowtype;
  v_date date;
  v_member uuid;
  v_result public.daily_results%rowtype;
  v_missed jsonb := '[]'::jsonb;
begin
  -- One closer at a time per challenge (overlapping cron runs, a manual run). NO KEY UPDATE, not UPDATE: a completion
  -- in flight holds its task and then needs a KEY SHARE lock on this row for its foreign keys; FOR UPDATE would block
  -- that and deadlock (review 06 R1). NO KEY UPDATE still excludes other closers but lets the completion finish first.
  select * into v_challenge from public.challenges where id = p_challenge_id for no key update;
  if exists (select 1 from private.day_closures where challenge_id = p_challenge_id and day_index = p_day) then
    return;
  end if;
  v_date := v_challenge.start_date + p_day - 1;

  for v_member in
    select m.user_id from public.group_members m
    where m.group_id = v_challenge.group_id and m.status = 'active'
      and exists (
        select 1 from public.commitments k
        where k.challenge_id = p_challenge_id and k.user_id = m.user_id and k.status = 'approved'
          and k.effective_week <= private.week_of_day(p_day)
          and (k.approved_at at time zone v_challenge.timezone)::date <= v_date
      )
    order by m.user_id
  loop
    v_result := null; -- never reuse the previous member's row
    perform private.ensure_day_tasks(p_challenge_id, v_member, p_day);
    -- Locks each open task; a completion holding the lock finishes first and its task is then no longer open.
    update public.daily_tasks set status = 'missed'
    where challenge_id = p_challenge_id and user_id = v_member and day_index = p_day and status = 'open';

    insert into public.daily_results (challenge_id, user_id, day_index, day_date, xp, done, total, perfect, closed_at)
    select p_challenge_id, v_member, p_day, v_date,
           coalesce((select sum(l.amount) from public.point_ledger l
                     where l.challenge_id = p_challenge_id and l.user_id = v_member and l.day_index = p_day), 0),
           count(*) filter (where t.status = 'completed'),
           count(*),
           count(*) > 0 and count(*) filter (where t.status = 'completed') = count(*),
           p_now
    from public.daily_tasks t
    where t.challenge_id = p_challenge_id and t.user_id = v_member and t.day_index = p_day
    on conflict (challenge_id, user_id, day_index) do nothing
    returning * into v_result;

    if v_result.perfect then
      insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key)
      values (v_challenge.group_id, p_challenge_id, v_member, 'perfect_day',
              jsonb_build_object('day', p_day, 'streak', private.streak_at(p_challenge_id, v_member, p_day)),
              'perfect_day:' || p_challenge_id || ':' || v_member || ':' || p_day)
      on conflict (event_key) do nothing;
    elsif v_result.total > 0 then
      -- Names and categories only: never evidence, targets or XP (CHALLENGE_RULES.md, privacy).
      v_missed := v_missed || jsonb_build_array(jsonb_build_object(
        'user_id', v_member,
        'slots', (select jsonb_agg(t.slot_id order by t.slot_id) from public.daily_tasks t
                  where t.challenge_id = p_challenge_id and t.user_id = v_member and t.day_index = p_day and t.status = 'missed')));
    end if;
  end loop;

  if jsonb_array_length(v_missed) > 0 then
    insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key)
    values (v_challenge.group_id, p_challenge_id, null, 'day_missed', jsonb_build_object('day', p_day, 'members', v_missed),
            'day_missed:' || p_challenge_id || ':' || p_day)
    on conflict (event_key) do nothing;
  end if;
  insert into private.day_closures (challenge_id, day_index, closed_at) values (p_challenge_id, p_day, p_now);
end;
$$;

-- Close every ended, unclosed day (oldest first), then finalize results older than 24 hours. Returns the number of
-- days closed. p_now and p_only exist for tests (a fixed clock, one challenge); only the database owner can call this:
-- there is no user-facing clock.
create function private.close_due_days(p_now timestamptz default now(), p_only uuid default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_challenge public.challenges%rowtype;
  v_day integer;
  v_closed integer := 0;
begin
  for v_challenge in select * from public.challenges where p_only is null or id = p_only order by id loop
    -- Days 1..N have ended when the local date is past them; never beyond the challenge's last day.
    for v_day in
      select d from generate_series(1, least((p_now at time zone v_challenge.timezone)::date - v_challenge.start_date,
                                             v_challenge.duration_days)) d
      where not exists (select 1 from private.day_closures x where x.challenge_id = v_challenge.id and x.day_index = d)
      order by d
    loop
      perform private.close_day(v_challenge.id, v_day, p_now);
      v_closed := v_closed + 1;
    end loop;
  end loop;

  update public.daily_results set status = 'final', finalized_at = p_now
  where status = 'provisional' and closed_at <= p_now - interval '24 hours' and (p_only is null or challenge_id = p_only);
  return v_closed;
end;
$$;

revoke all on function private.ensure_day_tasks(uuid, uuid, integer), private.streak_at(uuid, uuid, integer),
  private.close_day(uuid, integer, timestamptz), private.close_due_days(timestamptz, uuid) from public, anon, authenticated;

-- Every 5 minutes. cron.schedule with an existing name replaces that job, so re-running this is harmless.
select cron.schedule('locked75-close-days', '*/5 * * * *', 'select private.close_due_days()');

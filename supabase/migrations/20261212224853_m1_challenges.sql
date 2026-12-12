-- M1 stage C: challenge configuration, versioned rules, rules acceptance and personal goals (kit T03, D-021).
-- Follows supabase/README.md: RLS on every table, client roles read only, every change through a security-definer
-- command that checks auth.uid() itself. Time is always the server's, in the challenge's own time zone.

-- ---------------------------------------------------------------------------------------------------------------
-- Rules template: the kit's PROPOSED v1 rules (docs/product/config/sample-challenge.json). A database test checks this
-- copy against that file, so the two can't drift. Clients never read it directly.
-- ---------------------------------------------------------------------------------------------------------------
create table public.challenge_rule_templates (
  key text primary key,
  slots jsonb not null,
  daily_max_xp integer not null,
  week_length_days integer not null,
  cutoff text not null
);
insert into public.challenge_rule_templates (key, slots, daily_max_xp, week_length_days, cutoff)
values ('locked75-v1', '[{"id":"workout","track":"shared","xp":20,"evidence":["photo"]},{"id":"movement","track":"shared","xp":15,"evidence":["photo"]},{"id":"nutrition","track":"shared","xp":15,"evidence":["journal_or_photo"]},{"id":"reading","track":"shared","xp":10,"evidence":["book_title","quantity","summary"]},{"id":"hydration","track":"shared","xp":5,"evidence":["counter_or_confirmation"]},{"id":"reflection","track":"shared","xp":5,"evidence":["written_response"]},{"id":"career","track":"personal","xp":20,"evidence":["configured_artifact_or_log"]},{"id":"personal_growth","track":"personal","xp":10,"evidence":["configured_artifact_or_log"]}]'::jsonb, 100, 7, 'next_local_midnight_exclusive');

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------
create table public.challenges (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null unique references public.groups (id) on delete cascade, -- one challenge per squad (M1)
  start_date date not null,
  timezone text not null, -- IANA name, checked against pg_timezone_names by configure_challenge
  duration_days integer not null default 75 check (duration_days = 75),
  rules_version integer not null default 1,
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One immutable snapshot per rules version: no command ever updates a row here.
create table public.challenge_rules (
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  version integer not null check (version >= 1),
  status text not null default 'proposed' check (status in ('proposed', 'approved')),
  slots jsonb not null,
  daily_max_xp integer not null check (daily_max_xp = 100),
  week_length_days integer not null check (week_length_days = 7),
  cutoff text not null,
  created_at timestamptz not null default now(),
  primary key (challenge_id, version)
);

create table public.rule_acceptances (
  challenge_id uuid not null,
  version integer not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  accepted_at timestamptz not null default now(),
  primary key (challenge_id, version, user_id),
  foreign key (challenge_id, version) references public.challenge_rules (challenge_id, version) on delete cascade
);

create type public.commitment_status as enum ('proposed', 'approved', 'superseded');

-- A member's goals, versioned. Only approved versions create daily tasks (stage D), from their effective week on.
create table public.commitments (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  version integer not null check (version >= 1),
  preset text not null check (preset in ('student', 'trucker')),
  targets jsonb not null, -- { "<slot id>": { "target": text, "minutes"?: int } }, validated by propose_commitments
  status public.commitment_status not null default 'proposed',
  effective_week integer check (effective_week between 1 and 11), -- 75 days = weeks 1..11
  proposed_at timestamptz not null default now(),
  approved_by uuid references auth.users (id),
  approved_at timestamptz,
  self_approved boolean not null default false,
  unique (challenge_id, user_id, version),
  check ((status = 'approved') = (approved_at is not null and approved_by is not null and effective_week is not null))
);
create index commitments_member_idx on public.commitments (challenge_id, user_id);

-- ---------------------------------------------------------------------------------------------------------------
-- Helpers (unexposed schema, as in T-002)
-- ---------------------------------------------------------------------------------------------------------------
create function private.is_challenge_member(p_challenge_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.challenges c
    join public.group_members m on m.group_id = c.group_id
    where c.id = p_challenge_id and m.user_id = (select auth.uid()) and m.status = 'active'
  );
$$;

create function private.is_challenge_admin(p_challenge_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.challenges c
    join public.group_members m on m.group_id = c.group_id
    where c.id = p_challenge_id and m.user_id = (select auth.uid()) and m.status = 'active' and m.role = 'admin'
  );
$$;

-- "Today" for a challenge: the server's clock, read in the challenge's time zone. Never the client's.
create function private.challenge_today(p_challenge_id uuid) returns date
language sql stable security definer set search_path = '' as $$
  select (now() at time zone c.timezone)::date from public.challenges c where c.id = p_challenge_id;
$$;

-- Week 1 is days 1-7, week 2 days 8-14, ... week 11 days 71-75.
create function private.week_of_day(p_day integer) returns integer
language sql immutable set search_path = '' as $$
  select (p_day - 1) / 7 + 1;
$$;

revoke all on function private.is_challenge_member(uuid), private.is_challenge_admin(uuid),
  private.challenge_today(uuid), private.week_of_day(integer) from public;
grant execute on function private.is_challenge_member(uuid), private.is_challenge_admin(uuid),
  private.challenge_today(uuid), private.week_of_day(integer) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Row-level security and privileges (supabase/README.md rules)
-- ---------------------------------------------------------------------------------------------------------------
alter table public.challenge_rule_templates enable row level security;
alter table public.challenges enable row level security;
alter table public.challenge_rules enable row level security;
alter table public.rule_acceptances enable row level security;
alter table public.commitments enable row level security;

revoke all on public.challenge_rule_templates, public.challenges, public.challenge_rules, public.rule_acceptances,
  public.commitments from anon;
revoke all on public.challenge_rule_templates from authenticated;
revoke insert, update, delete, truncate, references, trigger on public.challenges, public.challenge_rules,
  public.rule_acceptances, public.commitments from authenticated;

create policy "members read their squad's challenge" on public.challenges
  for select to authenticated using (private.is_group_member(group_id));
create policy "members read their challenge's rules" on public.challenge_rules
  for select to authenticated using (private.is_challenge_member(challenge_id));
create policy "members read their challenge's rule acceptances" on public.rule_acceptances
  for select to authenticated using (private.is_challenge_member(challenge_id));
-- Goals are visible to the whole squad: the group approves comparable commitments (kit P03).
create policy "members read their challenge's commitments" on public.commitments
  for select to authenticated using (private.is_challenge_member(challenge_id));

-- ---------------------------------------------------------------------------------------------------------------
-- Commands
-- ---------------------------------------------------------------------------------------------------------------

-- Admin only. Creates the squad's challenge with rules v1, or changes its dates before day 1.
create function public.configure_challenge(p_group_id uuid, p_start_date date, p_timezone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_today date;
  v_existing public.challenges%rowtype;
  v_id uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not private.is_group_admin(p_group_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_timezone is null or not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'invalid_timezone' using errcode = '22023';
  end if;
  v_today := (now() at time zone p_timezone)::date;
  -- No start date is invented or backdated: today or later, within a year.
  if p_start_date is null or p_start_date < v_today or p_start_date > v_today + 365 then
    raise exception 'invalid_start_date' using errcode = '22023';
  end if;

  select * into v_existing from public.challenges where group_id = p_group_id for update;
  if found then
    -- Once day 1 has begun in the challenge's own time zone, its dates are fixed.
    if (now() at time zone v_existing.timezone)::date >= v_existing.start_date then
      raise exception 'challenge_started' using errcode = 'P0001';
    end if;
    update public.challenges set start_date = p_start_date, timezone = p_timezone, updated_at = now()
    where id = v_existing.id;
    return v_existing.id;
  end if;

  insert into public.challenges (group_id, start_date, timezone, created_by)
  values (p_group_id, p_start_date, p_timezone, v_user) returning id into v_id;
  insert into public.challenge_rules (challenge_id, version, slots, daily_max_xp, week_length_days, cutoff)
  select v_id, 1, t.slots, t.daily_max_xp, t.week_length_days, t.cutoff
  from public.challenge_rule_templates t where t.key = 'locked75-v1';
  return v_id;
end;
$$;

-- A member accepts the challenge's current rules version (required before proposing goals).
create function public.accept_rules(p_challenge_id uuid, p_version integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not private.is_challenge_member(p_challenge_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not exists (select 1 from public.challenges where id = p_challenge_id and rules_version = p_version) then
    raise exception 'rules_version_mismatch' using errcode = 'P0001';
  end if;
  insert into public.rule_acceptances (challenge_id, version, user_id)
  values (p_challenge_id, p_version, (select auth.uid()))
  on conflict do nothing;
end;
$$;

-- A member proposes their goals: one entry per rules slot, text targets, minutes for the personal slots.
-- Returns the new version number. Earlier proposals that were never approved are superseded.
create function public.propose_commitments(p_challenge_id uuid, p_preset text, p_targets jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_rules public.challenge_rules%rowtype;
  v_slot jsonb;
  v_value jsonb;
  v_clean jsonb := '{}'::jsonb;
  v_minutes numeric;
  v_version integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not private.is_challenge_member(p_challenge_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select r.* into v_rules from public.challenge_rules r
  join public.challenges c on c.id = r.challenge_id and c.rules_version = r.version
  where r.challenge_id = p_challenge_id;
  if not exists (
    select 1 from public.rule_acceptances a
    where a.challenge_id = p_challenge_id and a.version = v_rules.version and a.user_id = v_user
  ) then
    raise exception 'rules_not_accepted' using errcode = 'P0001';
  end if;

  if p_preset is null or p_preset not in ('student', 'trucker') or jsonb_typeof(p_targets) is distinct from 'object' then
    raise exception 'invalid_commitments' using errcode = '22023';
  end if;
  -- Exactly the rules' slots, no more, no fewer.
  if (select count(*) from jsonb_object_keys(p_targets)) <> jsonb_array_length(v_rules.slots)
     or exists (
       select 1 from jsonb_object_keys(p_targets) k
       where not exists (select 1 from jsonb_array_elements(v_rules.slots) s where s->>'id' = k)
     ) then
    raise exception 'invalid_commitments' using errcode = '22023';
  end if;

  for v_slot in select * from jsonb_array_elements(v_rules.slots) loop
    v_value := p_targets -> (v_slot->>'id');
    if jsonb_typeof(v_value) is distinct from 'object'
       or jsonb_typeof(v_value->'target') is distinct from 'string'
       or char_length(btrim(v_value->>'target')) not between 1 and 120 then
      raise exception 'invalid_commitments' using errcode = '22023';
    end if;
    if v_slot->>'track' = 'personal' then
      if jsonb_typeof(v_value->'minutes') is distinct from 'number' then
        raise exception 'invalid_commitments' using errcode = '22023';
      end if;
      v_minutes := (v_value->>'minutes')::numeric;
      if v_minutes <> trunc(v_minutes) or v_minutes not between 5 and 240
         or exists (select 1 from jsonb_object_keys(v_value) k where k not in ('target', 'minutes')) then
        raise exception 'invalid_commitments' using errcode = '22023';
      end if;
      v_clean := v_clean || jsonb_build_object(v_slot->>'id',
        jsonb_build_object('target', btrim(v_value->>'target'), 'minutes', v_minutes::integer));
    else
      if exists (select 1 from jsonb_object_keys(v_value) k where k <> 'target') then
        raise exception 'invalid_commitments' using errcode = '22023';
      end if;
      v_clean := v_clean || jsonb_build_object(v_slot->>'id', jsonb_build_object('target', btrim(v_value->>'target')));
    end if;
  end loop;

  -- Serialize proposals per member, so two at once can't take the same version number.
  perform 1 from public.challenges where id = p_challenge_id for update;
  update public.commitments set status = 'superseded'
  where challenge_id = p_challenge_id and user_id = v_user and status = 'proposed';
  select coalesce(max(version), 0) + 1 into v_version from public.commitments
  where challenge_id = p_challenge_id and user_id = v_user;
  insert into public.commitments (challenge_id, user_id, version, preset, targets)
  values (p_challenge_id, v_user, v_version, p_preset, v_clean);
  return v_version;
end;
$$;

-- The squad admin approves a proposal (D-021). A member's FIRST approved goals apply from the current week (week 1
-- before day 1), so nobody sits a week without tasks. A CHANGE to approved goals applies from next week, so targets
-- never change mid-week. The admin's own goals are marked self-approved.
create function public.approve_commitments(p_commitment_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_commitment public.commitments%rowtype;
  v_start date;
  v_today date;
  v_week integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into v_commitment from public.commitments where id = p_commitment_id for update;
  if not found or not private.is_challenge_admin(v_commitment.challenge_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_commitment.status <> 'proposed' then
    raise exception 'not_pending' using errcode = 'P0001';
  end if;

  select c.start_date into v_start from public.challenges c where c.id = v_commitment.challenge_id;
  v_today := private.challenge_today(v_commitment.challenge_id);
  v_week := case when v_today < v_start then 1 else private.week_of_day(v_today - v_start + 1) end;
  if exists (
    select 1 from public.commitments
    where challenge_id = v_commitment.challenge_id and user_id = v_commitment.user_id and status = 'approved'
  ) and v_today >= v_start then
    v_week := v_week + 1; -- a change: from next week
  end if;
  if v_week > 11 then
    raise exception 'challenge_ending' using errcode = 'P0001';
  end if;

  update public.commitments
  set status = 'approved', approved_by = v_user, approved_at = now(), effective_week = v_week,
      self_approved = (user_id = v_user)
  where id = p_commitment_id;
end;
$$;

revoke all on function public.configure_challenge(uuid, date, text), public.accept_rules(uuid, integer),
  public.propose_commitments(uuid, text, jsonb), public.approve_commitments(uuid) from public, anon;
grant execute on function public.configure_challenge(uuid, date, text), public.accept_rules(uuid, integer),
  public.propose_commitments(uuid, text, jsonb), public.approve_commitments(uuid) to authenticated;

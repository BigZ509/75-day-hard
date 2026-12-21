-- T-104 stage A: personal roadmaps (D-040, D-041).
--
-- A roadmap is a private plan of weekly milestones, each with a checklist of tasks. It belongs to one user and nobody
-- else can see it: not squad members, not squad admins, not outsiders.
--
-- Why owner RLS policies instead of security-definer RPCs (D-040): the rest of this schema changes data only through
-- security-definer functions, because that data is protected (roles, scores, results). Roadmaps are private and
-- NON-SCORING, so here the owner writes their own rows directly, limited by:
--   * RLS: every operation requires user_id = auth.uid();
--   * column grants: only the content columns can be updated (never id, user_id, roadmap_id, milestone_id, import_key);
--   * composite foreign keys (parent id, user_id): a milestone or task can only hang under its own owner's parent.
-- tests/integration/privileges.test.ts lists these three tables as its one named exception.
--
-- Nothing here touches XP, point_ledger, submissions, daily_tasks, daily_results, activity_events or notifications:
-- no scoring triggers (only the guards below, which read these three tables and nothing else), no calls into scoring
-- functions. A roadmap task ticked "done" earns nothing.

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------

-- True when every link is present, at most 2000 characters and a plain web link (no javascript:, data: and the like).
-- Used by a table check, which runs as the inserting user, so authenticated may execute it.
create function private.roadmap_links_ok(p_links text[]) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(bool_and(l is not null and char_length(l) <= 2000 and l ~* '^https?://'), true) from unnest(p_links) as l;
$$;
revoke all on function private.roadmap_links_ok(text[]) from public, anon;
grant execute on function private.roadmap_links_ok(text[]) to authenticated;

create table public.roadmaps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  description text check (char_length(description) <= 1000),
  start_date date not null,
  end_date date not null,
  time_zone text not null default 'UTC' check (char_length(time_zone) between 1 and 64),
  show_on_today boolean not null default false,
  archived boolean not null default false,
  import_key text, -- md5 of the imported document, so the same plan isn't imported twice while the first is active
  created_at timestamptz not null default now(),
  check (end_date >= start_date),
  check (not (archived and show_on_today)),
  unique (id, user_id) -- target of the milestones' composite foreign key
);
create index roadmaps_user_id_idx on public.roadmaps (user_id);
-- At most one roadmap per user is shown on Today.
create unique index roadmaps_one_on_today_idx on public.roadmaps (user_id) where show_on_today;
create unique index roadmaps_import_key_idx on public.roadmaps (user_id, import_key) where import_key is not null and not archived;

create table public.roadmap_milestones (
  id uuid primary key default gen_random_uuid(),
  roadmap_id uuid not null,
  user_id uuid not null default auth.uid(),
  week integer check (week between 1 and 105), -- null: unscheduled (preparation)
  title text not null check (char_length(title) between 1 and 120),
  notes text check (char_length(notes) <= 2000),
  position integer not null default 0,
  created_at timestamptz not null default now(),
  unique (id, user_id), -- target of the tasks' composite foreign key
  -- Same owner as the roadmap: a milestone can't be attached to someone else's roadmap.
  foreign key (roadmap_id, user_id) references public.roadmaps (id, user_id) on delete cascade
);
create index roadmap_milestones_roadmap_user_idx on public.roadmap_milestones (roadmap_id, user_id, position);
create index roadmap_milestones_user_id_idx on public.roadmap_milestones (user_id);

create table public.roadmap_tasks (
  id uuid primary key default gen_random_uuid(),
  milestone_id uuid not null,
  user_id uuid not null default auth.uid(),
  title text not null check (char_length(title) between 1 and 200),
  notes text check (char_length(notes) <= 4000), -- private notes
  criteria text check (char_length(criteria) <= 1000), -- definition of done
  links text[] not null default '{}' check (cardinality(links) <= 10 and private.roadmap_links_ok(links)),
  due_date date, -- a suggested date; the owner can reschedule it
  estimated_minutes integer check (estimated_minutes between 1 and 1440),
  optional boolean not null default false,
  done boolean not null default false,
  position integer not null default 0,
  created_at timestamptz not null default now(),
  -- Same owner as the milestone: a task can't be attached to someone else's milestone.
  foreign key (milestone_id, user_id) references public.roadmap_milestones (id, user_id) on delete cascade
);
create index roadmap_tasks_milestone_user_idx on public.roadmap_tasks (milestone_id, user_id, position);
create index roadmap_tasks_user_id_idx on public.roadmap_tasks (user_id);

-- ---------------------------------------------------------------------------------------------------------------
-- Privileges and owner policies (D-040)
-- ---------------------------------------------------------------------------------------------------------------
alter table public.roadmaps enable row level security;
revoke all on public.roadmaps from anon;
revoke truncate, references, trigger, maintain on public.roadmaps from authenticated;
revoke update on public.roadmaps from authenticated;
grant update (name, description, start_date, end_date, time_zone, show_on_today, archived) on public.roadmaps to authenticated;
create policy "owners read their roadmaps" on public.roadmaps
  for select to authenticated using (user_id = (select auth.uid()));
create policy "owners create their roadmaps" on public.roadmaps
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners edit their roadmaps" on public.roadmaps
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owners delete their roadmaps" on public.roadmaps
  for delete to authenticated using (user_id = (select auth.uid()));

alter table public.roadmap_milestones enable row level security;
revoke all on public.roadmap_milestones from anon;
revoke truncate, references, trigger, maintain on public.roadmap_milestones from authenticated;
revoke update on public.roadmap_milestones from authenticated;
grant update (week, title, notes, position) on public.roadmap_milestones to authenticated;
create policy "owners read their roadmap milestones" on public.roadmap_milestones
  for select to authenticated using (user_id = (select auth.uid()));
create policy "owners create their roadmap milestones" on public.roadmap_milestones
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners edit their roadmap milestones" on public.roadmap_milestones
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owners delete their roadmap milestones" on public.roadmap_milestones
  for delete to authenticated using (user_id = (select auth.uid()));

alter table public.roadmap_tasks enable row level security;
revoke all on public.roadmap_tasks from anon;
revoke truncate, references, trigger, maintain on public.roadmap_tasks from authenticated;
revoke update on public.roadmap_tasks from authenticated;
grant update (title, notes, criteria, links, due_date, estimated_minutes, optional, done, position) on public.roadmap_tasks to authenticated;
create policy "owners read their roadmap tasks" on public.roadmap_tasks
  for select to authenticated using (user_id = (select auth.uid()));
create policy "owners create their roadmap tasks" on public.roadmap_tasks
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "owners edit their roadmap tasks" on public.roadmap_tasks
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "owners delete their roadmap tasks" on public.roadmap_tasks
  for delete to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------------------------
-- Guards: archived roadmaps are read-only, and a roadmap's dates always contain its milestones and tasks
-- ---------------------------------------------------------------------------------------------------------------
-- Why in the database (review R1, R2 of T-104; D-040): the owner writes these rows directly, so a hidden button would
-- not stop a direct write, and an app-side check before a date change could race. Each guard either lets the whole
-- statement through or raises, so nothing is half-changed:
--   * archived (P0001): any change to an archived roadmap or its milestones and tasks. Unarchiving is the one allowed
--     update, and only on its own. Deleting the whole roadmap stays allowed (the owner's explicit choice, and account
--     deletion cascades through it).
--   * range_conflict (P0001): a milestone week after the roadmap's last week ((end - start) / 7 + 1), or a task due
--     date outside start..end, whether the child or the roadmap's dates change.
-- These are plain plpgsql trigger functions (they run as the writer, so RLS still applies). Firing a trigger needs no
-- EXECUTE privilege, so nobody gets it: they can't be called directly. Nothing here touches scoring.

create function private.roadmaps_guard() returns trigger
language plpgsql set search_path = '' as $$
begin
  if old.archived then
    if new.archived or to_jsonb(new) - 'archived' is distinct from to_jsonb(old) - 'archived' then
      raise exception 'archived' using errcode = 'P0001';
    end if;
    return new;
  end if;
  if (new.start_date, new.end_date) is distinct from (old.start_date, old.end_date) and (
       exists (select 1 from public.roadmap_milestones m
               where m.roadmap_id = new.id and m.week > (new.end_date - new.start_date) / 7 + 1)
       or exists (select 1 from public.roadmap_tasks t join public.roadmap_milestones m on m.id = t.milestone_id
                  where m.roadmap_id = new.id and t.due_date not between new.start_date and new.end_date)) then
    raise exception 'range_conflict' using errcode = 'P0001';
  end if;
  return new;
end;
$$;

-- The parent roadmap is read "for share", so a concurrent archive or date change waits for this write (or this write
-- waits for it and then sees the new values). No parent row means the roadmap is being deleted and this row goes with
-- it in the cascade, or it isn't the writer's (RLS hides it, and the composite foreign key refuses the write).
create function private.roadmap_milestones_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_roadmap record;
begin
  select r.archived, r.start_date, r.end_date into v_roadmap
  from public.roadmaps r where r.id = coalesce(new.roadmap_id, old.roadmap_id) for share;
  if found then
    if v_roadmap.archived then
      raise exception 'archived' using errcode = 'P0001';
    end if;
    if tg_op <> 'DELETE' and new.week > (v_roadmap.end_date - v_roadmap.start_date) / 7 + 1 then
      raise exception 'range_conflict' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create function private.roadmap_tasks_guard() returns trigger
language plpgsql set search_path = '' as $$
declare
  v_roadmap record;
begin
  select r.archived, r.start_date, r.end_date into v_roadmap
  from public.roadmap_milestones m join public.roadmaps r on r.id = m.roadmap_id
  where m.id = coalesce(new.milestone_id, old.milestone_id) for share of r;
  if found then
    if v_roadmap.archived then
      raise exception 'archived' using errcode = 'P0001';
    end if;
    if tg_op <> 'DELETE' and new.due_date not between v_roadmap.start_date and v_roadmap.end_date then
      raise exception 'range_conflict' using errcode = 'P0001';
    end if;
  end if;
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

revoke all on function private.roadmaps_guard() from public, anon, authenticated;
revoke all on function private.roadmap_milestones_guard() from public, anon, authenticated;
revoke all on function private.roadmap_tasks_guard() from public, anon, authenticated;

create trigger roadmaps_guard before update on public.roadmaps
  for each row execute function private.roadmaps_guard();
create trigger roadmap_milestones_guard before insert or update or delete on public.roadmap_milestones
  for each row execute function private.roadmap_milestones_guard();
create trigger roadmap_tasks_guard before insert or update or delete on public.roadmap_tasks
  for each row execute function private.roadmap_tasks_guard();

-- ---------------------------------------------------------------------------------------------------------------
-- Functions (SECURITY INVOKER: they run as the caller, so the policies and grants above still apply)
-- ---------------------------------------------------------------------------------------------------------------

-- Creates a whole roadmap from the app's normalized JSON plan in one transaction (D-041), starting on p_start in the
-- user's time zone. Positions are array indexes; a milestone's week is start_offset / 7 + 1 (null: unscheduled); a
-- task's due_date is p_start + day_offset (null: none). The app validates the document first; this function still
-- checks shape, counts and offsets, and the table checks enforce every text limit. Shape:
--   {"name", "description", "duration_days": 1..730, "milestones": [{"title", "notes", "start_offset",
--     "tasks": [{"title", "notes", "criteria", "links": [text], "day_offset", "estimated_minutes", "optional"}]}]}
-- Errors: not_authenticated; invalid_fields (malformed, over a limit, offset outside the duration, unknown time zone);
-- duplicate_import (the same document is already an active, non-archived roadmap). Nothing is kept on any error.
create function public.import_roadmap(p_doc jsonb, p_start date, p_time_zone text) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_key text := md5(p_doc::text); -- jsonb text is canonical, so equal documents give equal keys
  v_milestones jsonb := p_doc -> 'milestones';
  v_days integer;
  v_roadmap uuid;
  v_milestone uuid;
  v_m jsonb;
  v_m_no bigint;
  v_t jsonb;
  v_t_no bigint;
  v_offset integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_start is null or jsonb_typeof(p_doc) is distinct from 'object' or jsonb_typeof(v_milestones) is distinct from 'array'
     or jsonb_typeof(p_doc -> 'duration_days') is distinct from 'number'
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = p_time_zone) then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;
  if exists (select 1 from public.roadmaps r where r.user_id = v_user and r.import_key = v_key and not r.archived) then
    raise exception 'duplicate_import' using errcode = 'P0001';
  end if;

  begin
    v_days := (p_doc ->> 'duration_days')::integer;
    if v_days not between 1 and 730 or jsonb_array_length(v_milestones) not between 1 and 104
       or (select count(*) from jsonb_array_elements(v_milestones) m, jsonb_array_elements(
             case jsonb_typeof(m -> 'tasks') when 'array' then m -> 'tasks' else '[]'::jsonb end)) > 1000 then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;

    insert into public.roadmaps (user_id, name, description, start_date, end_date, time_zone, import_key)
    values (v_user, p_doc ->> 'name', p_doc ->> 'description', p_start, p_start + v_days - 1, p_time_zone, v_key)
    returning id into v_roadmap;

    for v_m, v_m_no in select e, n from jsonb_array_elements(v_milestones) with ordinality as m(e, n) loop
      if jsonb_typeof(v_m) is distinct from 'object' or jsonb_typeof(coalesce(v_m -> 'tasks', '[]'::jsonb)) <> 'array' then
        raise exception 'invalid_fields' using errcode = '22023';
      end if;
      v_offset := (v_m ->> 'start_offset')::integer;
      if v_offset not between 0 and v_days - 1 then
        raise exception 'invalid_fields' using errcode = '22023';
      end if;
      insert into public.roadmap_milestones (roadmap_id, user_id, week, title, notes, position)
      values (v_roadmap, v_user, v_offset / 7 + 1, v_m ->> 'title', v_m ->> 'notes', v_m_no - 1)
      returning id into v_milestone;

      for v_t, v_t_no in select e, n from jsonb_array_elements(coalesce(v_m -> 'tasks', '[]'::jsonb)) with ordinality as t(e, n) loop
        if jsonb_typeof(v_t) is distinct from 'object'
           or jsonb_typeof(coalesce(v_t -> 'links', '[]'::jsonb)) <> 'array' then
          raise exception 'invalid_fields' using errcode = '22023';
        end if;
        v_offset := (v_t ->> 'day_offset')::integer;
        if v_offset not between 0 and v_days - 1 then
          raise exception 'invalid_fields' using errcode = '22023';
        end if;
        insert into public.roadmap_tasks (milestone_id, user_id, title, notes, criteria, links, due_date, estimated_minutes, optional, position)
        values (v_milestone, v_user, v_t ->> 'title', v_t ->> 'notes', v_t ->> 'criteria',
                array(select jsonb_array_elements_text(coalesce(v_t -> 'links', '[]'::jsonb))),
                p_start + v_offset, (v_t ->> 'estimated_minutes')::integer, coalesce((v_t ->> 'optional')::boolean, false),
                v_t_no - 1);
      end loop;
    end loop;
  exception
    -- A table check failed (empty or too-long text, bad link) or a value had the wrong type: one error, nothing kept.
    when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid_fields' using errcode = '22023';
    -- Two imports of the same document racing past the check above.
    when unique_violation then
      raise exception 'duplicate_import' using errcode = 'P0001';
  end;
  return v_roadmap;
end;
$$;
revoke all on function public.import_roadmap(jsonb, date, text) from public, anon;
grant execute on function public.import_roadmap(jsonb, date, text) to authenticated;

-- Shows p_id on the caller's Today tab and hides their other roadmaps; null hides them all. Someone else's roadmap is
-- invisible under RLS, so it raises not_found; an archived one raises archived. Either way nothing changes.
create function public.set_today_roadmap(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_archived boolean;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_id is not null then
    select archived into v_archived from public.roadmaps where id = p_id and user_id = v_user;
    if not found then
      raise exception 'not_found' using errcode = 'P0001';
    elsif v_archived then
      raise exception 'archived' using errcode = 'P0001';
    end if;
  end if;
  -- Clear first: the one-per-user unique index would reject two shown roadmaps even for a moment.
  update public.roadmaps set show_on_today = false
  where user_id = v_user and show_on_today and id is distinct from p_id;
  if p_id is not null then
    update public.roadmaps set show_on_today = true where id = p_id and user_id = v_user;
  end if;
end;
$$;
revoke all on function public.set_today_roadmap(uuid) from public, anon;
grant execute on function public.set_today_roadmap(uuid) to authenticated;

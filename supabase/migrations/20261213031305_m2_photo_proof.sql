-- M2 stage A: photo proof (kit T04, D-026, D-028). Workout and movement unlock.
-- Upload path (D-028): clients can NOT write to Storage at all. The server route app/api/proof checks the real image
-- type, size and dimensions, strips all metadata, stores the file with the secret key, and marks the intent "stored".
-- complete_task then accepts only a stored, unused, unexpired intent of the caller's own task.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('proof', 'proof', false, 10485760, array['image/jpeg'])
on conflict (id) do nothing;

create table public.upload_intents (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('task', 'checkin')),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  daily_task_id uuid references public.daily_tasks (id) on delete cascade,
  object_path text not null unique,
  expires_at timestamptz not null,
  stored_at timestamptz, -- set only by the server route (secret key) after it stored the checked file
  used_at timestamptz,
  created_at timestamptz not null default now(),
  check ((kind = 'task') = (daily_task_id is not null))
);

-- Which stored photo belongs to whom, and whether the author shared it with the squad (D-026).
create table public.proof_photos (
  object_path text primary key,
  kind text not null check (kind in ('task', 'checkin')),
  challenge_id uuid not null references public.challenges (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  daily_task_id uuid references public.daily_tasks (id) on delete cascade,
  shared boolean not null default false,
  created_at timestamptz not null default now()
);

alter table public.upload_intents enable row level security;
alter table public.proof_photos enable row level security;
revoke all on public.upload_intents, public.proof_photos from anon;
revoke all on public.upload_intents from authenticated; -- only the commands and the server route touch intents
revoke insert, update, delete, truncate, references, trigger, maintain on public.proof_photos from authenticated;

-- Who may see a stored photo: its author always; active squad members only for shared TASK photos (check-in photos
-- are always private). Admins get no extra access; removed members fail is_challenge_member.
create function private.can_view_proof(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.proof_photos p
    where p.object_path = p_path
      and (p.user_id = (select auth.uid())
           or (p.shared and p.kind = 'task' and private.is_challenge_member(p.challenge_id)))
  );
$$;
revoke all on function private.can_view_proof(text) from public;
grant execute on function private.can_view_proof(text) to authenticated;

create policy "authors and squad (shared task photos) read photo records" on public.proof_photos
  for select to authenticated using (private.can_view_proof(object_path));
-- Storage: NO client policies at all (no read, no write). Photos are served by app/api/photo, which checks
-- can_view_proof as the viewer on every request, so access ends the moment membership or sharing does; clients can't
-- mint their own (long-lived) signed links (review T-103 stage A, R1/R2).

-- An upload slot for the caller's own open photo task today. Expires in 15 minutes; the path is fixed by the server.
create function public.create_upload_intent(p_task_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_task public.daily_tasks%rowtype;
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  select * into v_task from public.daily_tasks where id = p_task_id;
  if not found or v_task.user_id <> v_user or not private.is_challenge_member(v_task.challenge_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_task.evidence[1] <> 'photo' or v_task.status <> 'open' then
    raise exception 'invalid_proof' using errcode = 'P0001';
  end if;
  if private.challenge_today(v_task.challenge_id) <> v_task.day_date then
    raise exception 'deadline_passed' using errcode = 'P0001';
  end if;
  v_path := format('challenge/%s/user/%s/%s.jpg', v_task.challenge_id, v_user, v_id);
  insert into public.upload_intents (id, kind, challenge_id, user_id, daily_task_id, object_path, expires_at)
  values (v_id, 'task', v_task.challenge_id, v_user, p_task_id, v_path, now() + interval '15 minutes');
  return jsonb_build_object('intent_id', v_id, 'path', v_path);
end;
$$;
revoke all on function public.create_upload_intent(uuid) from public, anon;
grant execute on function public.create_upload_intent(uuid) to authenticated;

create or replace function public.get_today(p_challenge_id uuid) returns setof public.daily_tasks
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
           null -- photo slots unlocked in M2 (photo proof, D-028)
    from jsonb_array_elements(v_rules.slots) s
    on conflict (challenge_id, user_id, day_index, slot_id) do nothing;
  end if;

  return query select * from public.daily_tasks
    where challenge_id = p_challenge_id and user_id = v_user and day_index = v_day
    order by track desc, xp desc, slot_id;
end;
$$;


create or replace function private.clean_evidence(p_evidence text[], p_fields jsonb) returns jsonb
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
    when 'photo' then array['intent_id', 'shared']
    else array[]::text[] end;
  if cardinality(v_allowed) = 0 or exists (select 1 from jsonb_object_keys(p_fields) k where k <> all (v_allowed)) then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  if v_kind = 'photo' then
    -- The photo itself was checked by the server route; here only the reference and the sharing choice.
    if jsonb_typeof(p_fields->'intent_id') is distinct from 'string'
       or (p_fields->>'intent_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or jsonb_typeof(p_fields->'shared') is distinct from 'boolean' then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;
    return jsonb_build_object('intent_id', p_fields->>'intent_id', 'shared', (p_fields->>'shared')::boolean);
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


create or replace function public.complete_task(p_task_id uuid, p_idempotency_key uuid, p_fields jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_task public.daily_tasks%rowtype;
  v_existing public.submissions%rowtype;
  v_fields jsonb;
  v_submission uuid;
  v_intent public.upload_intents%rowtype;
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
  -- Photo proof (D-028): the intent must be the caller's, for this task, unexpired, unused, and STORED by the server
  -- route (which checked and re-encoded the image); the file must exist. Anything else scores nothing.
  if v_task.evidence[1] = 'photo' then
    select * into v_intent from public.upload_intents
    where id = (v_fields->>'intent_id')::uuid and user_id = v_user and daily_task_id = p_task_id and kind = 'task'
    for update;
    if not found or v_intent.used_at is not null or v_intent.stored_at is null or v_intent.expires_at <= now()
       or not exists (select 1 from storage.objects o where o.bucket_id = 'proof' and o.name = v_intent.object_path) then
      raise exception 'invalid_proof' using errcode = 'P0001';
    end if;
    update public.upload_intents set used_at = now() where id = v_intent.id;
    insert into public.proof_photos (object_path, kind, challenge_id, user_id, daily_task_id, shared)
    values (v_intent.object_path, 'task', v_task.challenge_id, v_user, p_task_id, (v_fields->>'shared')::boolean);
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
          jsonb_build_object('slot_id', v_task.slot_id, 'xp', v_task.xp, 'day', v_task.day_index)
            || case when v_task.evidence[1] = 'photo'
                    then jsonb_build_object('photo', true, 'shared', (v_fields->>'shared')::boolean) else '{}'::jsonb end,
          'task_completed:' || p_task_id);
  return private.task_receipt(p_task_id, false);
end;
$$;


-- Tasks already created today with the old lock become completable.
update public.daily_tasks set locked_reason = null where locked_reason is not null and status = 'open';

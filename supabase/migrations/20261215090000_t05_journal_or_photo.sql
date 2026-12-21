-- T05: the nutrition slot accepts one private meal note or a checked private photo.

create or replace function public.create_upload_intent(p_task_id uuid) returns jsonb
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
  if not (
       v_task.evidence[1] = 'photo'
       or (v_task.evidence[1] = 'journal_or_photo' and v_task.slot_id = 'nutrition')
     ) or v_task.status <> 'open' then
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
    when 'journal_or_photo' then array['note', 'intent_id', 'shared']
    when 'configured_artifact_or_log' then array['minutes', 'note']
    when 'photo' then array['intent_id', 'shared']
    else array[]::text[] end;
  if cardinality(v_allowed) = 0 or exists (select 1 from jsonb_object_keys(p_fields) k where k <> all (v_allowed)) then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  if v_kind = 'journal_or_photo' then
    if p_fields ? 'note' then
      v_text := btrim(coalesce(p_fields->>'note', ''));
      if p_fields ? 'intent_id' or p_fields ? 'shared'
         or jsonb_typeof(p_fields->'note') is distinct from 'string'
         or char_length(v_text) not between 1 and 500 then
        raise exception 'invalid_fields' using errcode = '22023';
      end if;
      return jsonb_build_object('note', v_text);
    end if;
    if jsonb_typeof(p_fields->'intent_id') is distinct from 'string'
       or (p_fields->>'intent_id') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
       or p_fields->'shared' is distinct from 'false'::jsonb then
      raise exception 'invalid_fields' using errcode = '22023';
    end if;
    return jsonb_build_object('intent_id', p_fields->>'intent_id', 'shared', false);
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

  -- written_response: one text field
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

  select * into v_existing from public.submissions where user_id = v_user and idempotency_key = p_idempotency_key;
  if found then
    if v_existing.daily_task_id <> p_task_id then
      raise exception 'idempotency_key_reused' using errcode = 'P0001';
    end if;
    return private.task_receipt(p_task_id, true);
  end if;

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
  if private.challenge_today(v_task.challenge_id) <> v_task.day_date then
    raise exception 'deadline_passed' using errcode = 'P0001';
  end if;

  v_fields := private.clean_evidence(v_task.evidence, p_fields);
  if v_task.minutes is not null and (v_fields->>'minutes')::integer < v_task.minutes then
    raise exception 'below_target' using errcode = 'P0001';
  end if;
  if v_task.evidence[1] = 'photo'
     or (v_task.evidence[1] = 'journal_or_photo' and v_fields ? 'intent_id') then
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
    raise exception 'daily_cap_exceeded' using errcode = 'P0001';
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

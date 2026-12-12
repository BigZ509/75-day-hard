-- M1 stage E: feed events for joining a squad and getting goals approved (task completions already post events,
-- stage D). Same functions, same checks: only an activity_events insert is added, inside the same transaction, so the
-- feed can't disagree with what happened. Grants carry over (create or replace keeps privileges).

create or replace function public.create_group(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_group uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  insert into public.groups (name, created_by) values (btrim(p_name), v_user) returning id into v_group;
  insert into public.group_members (group_id, user_id, role) values (v_group, v_user, 'admin');
  insert into public.activity_events (group_id, actor_id, type, payload, event_key)
  values (v_group, v_user, 'member_joined', jsonb_build_object('created_squad', true), 'member_joined:' || v_group || ':' || v_user);
  return v_group;
end;
$$;


create or replace function public.join_group(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_invite public.group_invites%rowtype;
  v_status public.membership_status;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Lock the invite so two people can't both take its last use.
  select * into v_invite from public.group_invites
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;

  -- One error for unknown, revoked, expired and used-up invites: an outsider learns nothing about the group.
  if not found or v_invite.revoked_at is not null or v_invite.expires_at <= now() then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;

  select m.status into v_status from public.group_members m
  where m.group_id = v_invite.group_id and m.user_id = v_user;
  if v_status = 'active' then
    return v_invite.group_id; -- already a member: don't use up the invite
  end if;
  if v_status = 'removed' then
    -- Re-admitting a removed member is an admin decision (leave/late-join policy is still TBD), not an invite's.
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  if v_invite.use_count >= v_invite.max_uses then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;

  -- The invite lock above only serializes joins through THIS invite. A join through another invite can insert the same
  -- membership at the same moment (review T-002 R1): then this insert does nothing and this invite isn't used up.
  insert into public.group_members (group_id, user_id) values (v_invite.group_id, v_user)
  on conflict (group_id, user_id) do nothing;
  if found then
    update public.group_invites set use_count = use_count + 1 where id = v_invite.id;
    insert into public.activity_events (group_id, actor_id, type, payload, event_key)
    values (v_invite.group_id, v_user, 'member_joined', '{}'::jsonb, 'member_joined:' || v_invite.group_id || ':' || v_user)
    on conflict (event_key) do nothing;
  end if;
  return v_invite.group_id;
end;
$$;


create or replace function public.approve_commitments(p_commitment_id uuid) returns void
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
  -- The member whose goals were approved is the actor ("Bob's goals were approved").
  insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key)
  select c.group_id, c.id, v_commitment.user_id, 'goals_approved',
         jsonb_build_object('effective_week', v_week, 'self_approved', v_commitment.user_id = v_user),
         'goals_approved:' || p_commitment_id
  from public.challenges c where c.id = v_commitment.challenge_id;
end;
$$;

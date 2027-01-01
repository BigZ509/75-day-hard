-- T-113 (extends D-039): a push about a perfect day or a check-in day says who and what: "Maya had a perfect day.",
-- "Maya reached day 25." Before, only a finished task did. This is the function of 20261220190000_t06_task_push_copy.sql
-- with a new wording block; who gets a push, and when, is unchanged. `create or replace` keeps its grants.
create or replace function public.prepare_push_delivery(p_delivery_id uuid, p_lease_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  d private.push_delivery_outbox%rowtype;
  s public.push_subscriptions%rowtype;
  n public.notifications%rowtype;
  p public.notification_preferences%rowtype;
  e public.activity_events%rowtype;
  v_group uuid;
  v_handle text;
  v_body text;
  v_action text;
begin
  select * into d from private.push_delivery_outbox where id = p_delivery_id for update;
  if not found or d.state <> 'leased' or d.lease_token <> p_lease_token or d.lease_until < now() then
    return jsonb_build_object('state', 'lease_lost');
  end if;

  select * into s from public.push_subscriptions where id = d.subscription_id;
  select * into n from public.notifications where id = d.notification_id;
  select * into p from public.notification_preferences where user_id = s.user_id;
  select * into e from public.activity_events where id = n.event_id;
  v_group := e.group_id;

  if not s.active or n.recipient_id <> s.user_id or n.read_at is not null or not coalesce(p.enabled, false) or coalesce(p.paused, true)
     or not exists (select 1 from public.group_members m where m.group_id = v_group and m.user_id = n.recipient_id and m.status = 'active') then
    update private.push_delivery_outbox set state = 'cancelled', lease_token = null, lease_until = null where id = d.id;
    return jsonb_build_object('state', 'cancel');
  end if;

  if p.quiet_start is not null and p.quiet_start <> p.quiet_end then
    if (case when p.quiet_start < p.quiet_end
      then (now() at time zone p.timezone)::time >= p.quiet_start and (now() at time zone p.timezone)::time < p.quiet_end
      else (now() at time zone p.timezone)::time >= p.quiet_start or (now() at time zone p.timezone)::time < p.quiet_end end) then
      update private.push_delivery_outbox set state = 'pending', attempts = greatest(0, attempts - 1), lease_token = null,
        lease_until = null, next_attempt_at = private.next_push_allowed_at(now(), p.timezone, p.quiet_start, p.quiet_end)
        where id = d.id;
      return jsonb_build_object('state', 'defer', 'next_attempt_at', private.next_push_allowed_at(now(), p.timezone, p.quiet_start, p.quiet_end));
    end if;
  end if;

  -- What happened, in words without XP, streak, task, photo or check-in answers. Every other event stays generic.
  v_action := case e.type
    when 'task_completed' then 'completed a task.'
    when 'perfect_day' then 'had a perfect day.'
    when 'milestone_reached' then
      case when e.payload->>'day' ~ '^([1-9]|[1-6][0-9]|7[0-5])$' then 'reached day ' || (e.payload->>'day') || '.' end
  end;
  if v_action is not null then
    select coalesce(nullif(btrim(pr.handle), ''), 'A squad member') into v_handle
    from public.profiles pr where pr.user_id = e.actor_id;
    v_handle := left(btrim(regexp_replace(regexp_replace(coalesce(v_handle, 'A squad member'), '[[:cntrl:]]', ' ', 'g'), '[[:space:]]+', ' ', 'g')), 40);
    if btrim(v_handle) = '' then v_handle := 'A squad member'; end if;
    if v_handle ~* '\m(open|tap|click|visit|launch|use|go|check|view|download|install)\M' then
      v_body := 'A squad member ' || v_action;
    else
      v_body := v_handle || ' ' || v_action;
    end if;
  else
    v_body := 'New squad activity in LOCKED75.';
  end if;

  return jsonb_build_object('state', 'send', 'notification_id', n.id, 'endpoint', s.endpoint,
    'keys', jsonb_build_object('p256dh', s.p256dh, 'auth', s.auth_secret), 'body', v_body);
end $$;

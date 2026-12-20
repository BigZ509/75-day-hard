create extension if not exists pg_net;
create extension if not exists pgcrypto with schema extensions;

create table public.notification_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  enabled boolean not null default false,
  paused boolean not null default false,
  quiet_start time,
  quiet_end time,
  timezone text,
  updated_at timestamptz not null default now(),
  check ((quiet_start is null) = (quiet_end is null))
);
create table public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null,
  p256dh text not null,
  auth_secret text not null,
  timezone text not null,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create unique index push_subscriptions_active_endpoint on public.push_subscriptions(endpoint) where active;
create index push_subscriptions_owner on public.push_subscriptions(user_id) where active;
alter table public.notification_preferences enable row level security;
alter table public.push_subscriptions enable row level security;
revoke all on public.notification_preferences, public.push_subscriptions from public, anon, authenticated;

create table private.push_delivery_outbox (
  id uuid primary key default gen_random_uuid(),
  notification_id uuid not null references public.notifications(id) on delete cascade,
  subscription_id uuid not null references public.push_subscriptions(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending','leased','sent','cancelled','terminal')),
  attempts integer not null default 0 check (attempts between 0 and 8),
  next_attempt_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  sent_at timestamptz,
  last_error_code text check (last_error_code is null or last_error_code in ('endpoint_gone','provider_timeout','provider_rate_limited','provider_5xx','provider_network','provider_3xx','provider_4xx','vapid_invalid','lease_expired')),
  created_at timestamptz not null default now(),
  unique(notification_id, subscription_id),
  check ((state = 'leased') = (lease_token is not null and lease_until is not null))
);
create index push_delivery_due on private.push_delivery_outbox(next_attempt_at, created_at) where state = 'pending';
revoke all on private.push_delivery_outbox from public, anon, authenticated;

create function private.valid_push_timezone(p_zone text) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_zone is not null and p_zone <> '' and p_zone not in ('localtime','posixrules')
    and p_zone !~* '^(POSIX|SystemV)/' and exists(select 1 from pg_timezone_names where name = p_zone)
$$;
create function private.valid_push_endpoint(p_endpoint text) returns boolean
language plpgsql immutable set search_path = '' as $$
declare v_host text; v_authority text;
begin
  if p_endpoint is null or length(p_endpoint) > 2048 or p_endpoint ~ '[[:cntrl:]]' or p_endpoint ~ '#' then return false; end if;
  -- Same steps as validatePushEndpoint in push-validation.ts (shared cases: tests/support/push-endpoint-cases.ts):
  -- lowercase scheme, a host with no query before the path, a path that does not start with a query, ASCII-only host.
  if p_endpoint !~ '^https://[^/?]+/[^?]' then return false; end if;
  v_authority := split_part(p_endpoint, '/', 3);
  if v_authority !~ '^[A-Za-z0-9.-]+$' then return false; end if;
  v_host := lower(v_authority);
  return v_host = 'fcm.googleapis.com' or v_host = 'web.push.apple.com'
    or v_host ~ '^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+push\.services\.mozilla\.com$';
end $$;

create function public.get_push_settings() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_preferences public.notification_preferences%rowtype;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  select * into v_preferences from public.notification_preferences where user_id = v_user;
  return jsonb_build_object('preferences', jsonb_build_object(
      'enabled', coalesce(v_preferences.enabled,false), 'paused', coalesce(v_preferences.paused,false),
      'quiet_start', v_preferences.quiet_start, 'quiet_end', v_preferences.quiet_end, 'timezone', v_preferences.timezone),
    'subscriptions', coalesce((select jsonb_agg(jsonb_build_object('id',s.id,
      'endpoint_hash', encode(extensions.digest(s.endpoint,'sha256'),'hex'),
      'endpoint_origin', split_part(s.endpoint,'/',1)||'//'||split_part(split_part(s.endpoint,'/',3),'?',1),
      'active',s.active,'created_at',s.created_at) order by s.created_at)
      from public.push_subscriptions s where s.user_id = v_user), '[]'::jsonb));
end $$;

create function public.register_push_subscription(p_endpoint text,p_p256dh text,p_auth text,p_timezone text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_id uuid;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode = '28000'; end if;
  if not private.valid_push_endpoint(p_endpoint) then raise exception 'invalid_endpoint'; end if;
  -- Same rules as validatePushKeys in push-validation.ts: unpadded base64url, a 65-byte uncompressed P-256 point
  -- (first byte 0x04) and a 16-byte auth secret. The regex runs first so decode() never sees null or bad characters.
  if p_p256dh is null or p_p256dh !~ '^[A-Za-z0-9_-]{87}$'
     or get_byte(decode(rpad(translate(p_p256dh,'-_','+/'), 88, '='),'base64'), 0) <> 4 then raise exception 'invalid_p256dh'; end if;
  if p_auth is null or p_auth !~ '^[A-Za-z0-9_-]{22}$' then raise exception 'invalid_auth'; end if;
  if not private.valid_push_timezone(p_timezone) then raise exception 'invalid_timezone'; end if;
  -- Owner decision (endpoint transfer): a browser endpoint moves to the account that registers it last. The lock
  -- serializes concurrent registrations of one endpoint, so cancel, deactivate and insert act on a stable view.
  perform pg_advisory_xact_lock(hashtextextended(p_endpoint,0));
  update private.push_delivery_outbox d set state='cancelled',lease_token=null,lease_until=null
    from public.push_subscriptions s where d.subscription_id=s.id and s.endpoint=p_endpoint and s.user_id<>v_user and s.active and d.state in ('pending','leased');
  update public.push_subscriptions set active=false,updated_at=now() where endpoint=p_endpoint and user_id<>v_user and active;
  -- The user_id guard means a conflicting row is only ever updated for its own owner; a writer that bypassed the
  -- lock leaves another account's active row, and this call fails instead of taking it over.
  insert into public.push_subscriptions(user_id,endpoint,p256dh,auth_secret,timezone)
    values(v_user,p_endpoint,p_p256dh,p_auth,p_timezone)
    on conflict(endpoint) where active do update set p256dh=excluded.p256dh,auth_secret=excluded.auth_secret,timezone=excluded.timezone,updated_at=now()
      where public.push_subscriptions.user_id = v_user
    returning id into v_id;
  if v_id is null then raise exception 'endpoint_owned' using errcode='P0001'; end if;
  insert into public.notification_preferences(user_id,enabled,timezone) values(v_user,true,p_timezone)
    on conflict(user_id) do update set enabled=true,timezone=excluded.timezone,updated_at=now(); -- off-to-on must persist enabled
  return v_id;
end $$;

create function public.remove_push_subscription(p_subscription_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid()); v_count integer;
begin
  if v_user is null then raise exception 'not_authenticated' using errcode='28000'; end if;
  update public.push_subscriptions set active=false,updated_at=now() where id=p_subscription_id and user_id=v_user and active;
  get diagnostics v_count=row_count;
  -- Only the owner's own removal cancels deliveries; any other caller matched nothing above and changes nothing.
  if v_count=1 then
    update private.push_delivery_outbox set state='cancelled',lease_token=null,lease_until=null where subscription_id=p_subscription_id and state in ('pending','leased');
  end if;
  return v_count=1;
end $$;

create function public.save_notification_preferences(p_enabled boolean,p_paused boolean,p_quiet_start time,p_quiet_end time,p_timezone text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_user uuid := (select auth.uid());
begin
  if v_user is null then raise exception 'not_authenticated' using errcode='28000'; end if;
  if (p_quiet_start is null) <> (p_quiet_end is null) or p_quiet_start = time '24:00' or p_quiet_end = time '24:00' then raise exception 'invalid_quiet_hours'; end if;
  if not private.valid_push_timezone(p_timezone) then raise exception 'invalid_timezone'; end if;
  insert into public.notification_preferences(user_id,enabled,paused,quiet_start,quiet_end,timezone)
    values(v_user,p_enabled,p_paused,p_quiet_start,p_quiet_end,p_timezone)
    on conflict(user_id) do update set enabled=excluded.enabled,paused=excluded.paused,quiet_start=excluded.quiet_start,quiet_end=excluded.quiet_end,timezone=excluded.timezone,updated_at=now();
  if not p_enabled or p_paused then update private.push_delivery_outbox d set state='cancelled',lease_token=null,lease_until=null
    from public.push_subscriptions s where d.subscription_id=s.id and s.user_id=v_user and d.state in ('pending','leased'); end if;
end $$;

create function private.enqueue_push_for_notification() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.push_delivery_outbox(notification_id,subscription_id)
  select new.id,s.id from public.push_subscriptions s join public.notification_preferences p on p.user_id=s.user_id
  where s.user_id=new.recipient_id and s.active and p.enabled and not p.paused
  on conflict(notification_id,subscription_id) do nothing;
  return new;
end $$;
create trigger notifications_enqueue_push after insert on public.notifications for each row execute function private.enqueue_push_for_notification();

create function private.cancel_removed_member_push() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op='DELETE' or new.status<>'active' then
    update private.push_delivery_outbox d set state='cancelled',lease_token=null,lease_until=null
    from public.notifications n, public.activity_events e
    where d.notification_id=n.id and n.event_id=e.id and e.group_id=old.group_id
      and n.recipient_id=old.user_id and d.state in ('pending','leased');
  end if;
  return coalesce(new,old);
end $$;
create trigger group_members_cancel_push after update of status or delete on public.group_members
  for each row execute function private.cancel_removed_member_push();

create function public.claim_push_deliveries(p_limit integer,p_lease_seconds integer) returns table(delivery_id uuid,lease_token uuid,notification_id uuid)
language plpgsql security definer set search_path = '' as $$
begin
  if p_limit not between 1 and 50 or p_lease_seconds not between 30 and 600 then raise exception 'invalid_claim'; end if;
  -- Terminalize exhausted rows first and select only rows with attempts left, so exhausted rows can never fill the
  -- limited selection ahead of fresh deliveries (Gemini review: starvation).
  -- An expired lease means the worker never reported back, so say so; an exhausted pending row keeps its last real error.
  update private.push_delivery_outbox set state='terminal',last_error_code=case when state='leased' then 'lease_expired' else coalesce(last_error_code,'lease_expired') end,lease_token=null,lease_until=null where attempts>=8 and (state='pending' or (state='leased' and lease_until<now()));
  return query with due as (select d.id from private.push_delivery_outbox d where d.attempts<8 and ((d.state='pending' and d.next_attempt_at<=now()) or (d.state='leased' and d.lease_until<now())) order by d.next_attempt_at,d.created_at for update skip locked limit p_limit), claimed as (
    update private.push_delivery_outbox d set state='leased',lease_token=gen_random_uuid(),lease_until=now()+make_interval(secs=>p_lease_seconds),attempts=d.attempts+1 from due where d.id=due.id returning d.id,d.lease_token,d.notification_id)
  select * from claimed;
end $$;

create function private.next_push_allowed_at(p_after timestamptz,p_zone text,p_start time,p_end time) returns timestamptz
language plpgsql stable security definer set search_path = '' as $$
declare v_candidate timestamptz; v_local time;
begin
  -- Same order as nextAllowedPushAt: zone, then half-set quiet hours (an error), then unset/zero-length (none).
  if not private.valid_push_timezone(p_zone) then raise exception 'invalid_timezone'; end if;
  if (p_start is null) <> (p_end is null) then raise exception 'invalid_quiet_hours'; end if;
  if p_start is null or p_start=p_end then return null; end if;
  v_candidate:=date_trunc('minute',p_after)+interval '1 minute';
  for i in 1..2160 loop
    v_local:=(v_candidate at time zone p_zone)::time;
    if not (case when p_start<p_end then v_local>=p_start and v_local<p_end else v_local>=p_start or v_local<p_end end) then return v_candidate; end if;
    v_candidate:=v_candidate+interval '1 minute';
  end loop;
  raise exception 'quiet_hours_search_exhausted';
end $$;

create function public.prepare_push_delivery(p_delivery_id uuid,p_lease_token uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d private.push_delivery_outbox%rowtype; s public.push_subscriptions%rowtype; n public.notifications%rowtype; p public.notification_preferences%rowtype; v_group uuid;
begin
  select * into d from private.push_delivery_outbox where id=p_delivery_id for update;
  if not found or d.state<>'leased' or d.lease_token<>p_lease_token or d.lease_until<now() then return jsonb_build_object('state','lease_lost'); end if;
  select * into s from public.push_subscriptions where id=d.subscription_id;
  select * into n from public.notifications where id=d.notification_id;
  select * into p from public.notification_preferences where user_id=s.user_id;
  select group_id into v_group from public.activity_events where id=n.event_id;
  if not s.active or n.recipient_id<>s.user_id or n.read_at is not null or not coalesce(p.enabled,false) or coalesce(p.paused,true)
     or not exists(select 1 from public.group_members m where m.group_id=v_group and m.user_id=n.recipient_id and m.status='active') then
    update private.push_delivery_outbox set state='cancelled',lease_token=null,lease_until=null where id=d.id;
    return jsonb_build_object('state','cancel');
  end if;
  if p.quiet_start is not null and p.quiet_start<>p.quiet_end then
    if (case when p.quiet_start<p.quiet_end then (now() at time zone p.timezone)::time >= p.quiet_start and (now() at time zone p.timezone)::time < p.quiet_end else (now() at time zone p.timezone)::time >= p.quiet_start or (now() at time zone p.timezone)::time < p.quiet_end end) then
      update private.push_delivery_outbox set state='pending',attempts=greatest(0,attempts-1),lease_token=null,lease_until=null,next_attempt_at=private.next_push_allowed_at(now(),p.timezone,p.quiet_start,p.quiet_end) where id=d.id;
      return jsonb_build_object('state','defer','next_attempt_at',private.next_push_allowed_at(now(),p.timezone,p.quiet_start,p.quiet_end));
    end if;
  end if;
  return jsonb_build_object('state','send','notification_id',n.id,'endpoint',s.endpoint,'keys',jsonb_build_object('p256dh',s.p256dh,'auth',s.auth_secret));
end $$;

create function public.complete_push_delivery(p_delivery_id uuid,p_lease_token uuid) returns boolean
language sql security definer set search_path = '' as $$
  with changed as (update private.push_delivery_outbox set state='sent',sent_at=now(),lease_token=null,lease_until=null where id=p_delivery_id and state='leased' and lease_token=p_lease_token and lease_until>=now() returning 1) select exists(select 1 from changed)
$$;
create function public.fail_push_delivery(p_delivery_id uuid,p_lease_token uuid,p_error_code text,p_status integer) returns text
language plpgsql security definer set search_path = '' as $$
declare d private.push_delivery_outbox%rowtype; v_delay integer;
begin
  select * into d from private.push_delivery_outbox where id=p_delivery_id for update;
  if not found or d.state<>'leased' or d.lease_token<>p_lease_token or d.lease_until<now() then return 'lease_lost'; end if;
  if p_error_code not in ('endpoint_gone','provider_timeout','provider_rate_limited','provider_5xx','provider_network','provider_3xx','provider_4xx','vapid_invalid') then raise exception 'invalid_error_code'; end if;
  if p_status in (404,410) or p_error_code='endpoint_gone' then
    update public.push_subscriptions set active=false,updated_at=now() where id=d.subscription_id;
    update private.push_delivery_outbox set state='cancelled',lease_token=null,lease_until=null where subscription_id=d.subscription_id and state in ('pending','leased'); return 'endpoint_deactivated';
  end if;
  if (p_status between 300 and 499) and p_status not in (408,429) then update private.push_delivery_outbox set state='terminal',last_error_code=p_error_code,lease_token=null,lease_until=null where id=d.id; return 'terminal'; end if;
  if d.attempts>=8 then update private.push_delivery_outbox set state='terminal',last_error_code=p_error_code,lease_token=null,lease_until=null where id=d.id; return 'terminal'; end if;
  v_delay:=least(3600,5*(2^greatest(0,d.attempts-1)));
  update private.push_delivery_outbox set state='pending',next_attempt_at=now()+make_interval(secs=>v_delay+floor(random()*least(30,v_delay))::integer),last_error_code=p_error_code,lease_token=null,lease_until=null where id=d.id;
  return 'retry_scheduled';
end $$;

create function private.trigger_push_dispatch() returns bigint
language plpgsql security definer set search_path = '' as $$
declare v_url text; v_secret text;
begin
  select decrypted_secret into v_url from vault.decrypted_secrets where name='T06_DISPATCH_URL' limit 1;
  select decrypted_secret into v_secret from vault.decrypted_secrets where name='T06_WORKER_SECRET' limit 1;
  if coalesce(v_url,'')='' or coalesce(v_secret,'')='' then return null; end if;
  -- 120s covers the worker's 100s claim budget plus one 10s send and stays under the 150s Edge request limit,
  -- so pg_net does not record a timeout for a run that is still working.
  return net.http_post(url:=v_url,headers:=jsonb_build_object('content-type','application/json','x-t06-worker-secret',v_secret),body=>'{}'::jsonb,timeout_milliseconds:=120000);
end $$;
select cron.schedule('t06-push-dispatch','* * * * *','select private.trigger_push_dispatch()');

revoke all on function private.valid_push_timezone(text), private.valid_push_endpoint(text), private.next_push_allowed_at(timestamptz,text,time,time), private.enqueue_push_for_notification(), private.cancel_removed_member_push(), private.trigger_push_dispatch() from public,anon,authenticated;
revoke all on function public.get_push_settings(),public.register_push_subscription(text,text,text,text),public.remove_push_subscription(uuid),public.save_notification_preferences(boolean,boolean,time,time,text) from public,anon;
grant execute on function public.get_push_settings(),public.register_push_subscription(text,text,text,text),public.remove_push_subscription(uuid),public.save_notification_preferences(boolean,boolean,time,time,text) to authenticated;
revoke all on function public.claim_push_deliveries(integer,integer),public.prepare_push_delivery(uuid,uuid),public.complete_push_delivery(uuid,uuid),public.fail_push_delivery(uuid,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.claim_push_deliveries(integer,integer),public.prepare_push_delivery(uuid,uuid),public.complete_push_delivery(uuid,uuid),public.fail_push_delivery(uuid,uuid,text,integer) to service_role;

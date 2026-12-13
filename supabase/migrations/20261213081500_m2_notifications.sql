-- M2 stage E: in-app notifications and live squad updates (the in-app half of kit T06; OS push is Milestone 3).
--
-- Every squad event (activity_events) gives each OTHER active member of that squad one notification, made by a trigger
-- in the same transaction. A notification points at its event and carries nothing else, so it can never hold more
-- than the event already shows (slot, XP, day: never evidence, check-in answers or private photos).
-- Recipients read and mark only their own. Supabase Realtime streams inserts on both tables; Realtime applies RLS per
-- subscriber, so each person receives only their own notifications and their squad's events.

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  recipient_id uuid not null references auth.users (id) on delete cascade,
  event_id uuid not null references public.activity_events (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (event_id, recipient_id)
);
create index notifications_inbox_idx on public.notifications (recipient_id, created_at desc);

alter table public.notifications enable row level security;
revoke all on public.notifications from anon;
revoke insert, update, delete, truncate, references, trigger, maintain on public.notifications from authenticated;
-- Still an active member of the event's squad: a removed member's old notifications stop showing too.
create policy "users read their own notifications" on public.notifications
  for select to authenticated using (
    recipient_id = (select auth.uid())
    and exists (select 1 from public.activity_events e where e.id = event_id and private.is_group_member(e.group_id))
  );

create function private.notify_squad() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.notifications (recipient_id, event_id)
  select m.user_id, new.id
  from public.group_members m
  where m.group_id = new.group_id and m.status = 'active' and m.user_id is distinct from new.actor_id
  on conflict (event_id, recipient_id) do nothing;
  return new;
end;
$$;
revoke all on function private.notify_squad() from public, anon, authenticated;
create trigger activity_events_notify after insert on public.activity_events
  for each row execute function private.notify_squad();

-- Mark the caller's notifications read: all of them, or the given ones. Returns how many changed.
create function public.mark_notifications_read(p_ids uuid[] default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_count integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  update public.notifications set read_at = now()
  where recipient_id = v_user and read_at is null and (p_ids is null or id = any (p_ids));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.mark_notifications_read(uuid[]) from public, anon;
grant execute on function public.mark_notifications_read(uuid[]) to authenticated;

-- Live updates. Realtime checks each subscriber's RLS before sending a change.
alter publication supabase_realtime add table public.activity_events, public.notifications;

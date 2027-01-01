-- T-113 (review of T-107, R7): "Mark read" on Friends covers the squad on screen only. mark_notifications_read marks every
-- squad's and keeps working as it is. A member of two squads would lose the other squad's unread activity with it.

-- Mark the caller's notifications from one squad read. Returns how many changed.
create function public.mark_squad_notifications_read(p_group_id uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_count integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_group_id is null or not private.is_group_member(p_group_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.notifications n set read_at = now()
  from public.activity_events e
  where n.recipient_id = v_user and n.read_at is null and e.id = n.event_id and e.group_id = p_group_id;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.mark_squad_notifications_read(uuid) from public, anon;
grant execute on function public.mark_squad_notifications_read(uuid) to authenticated;

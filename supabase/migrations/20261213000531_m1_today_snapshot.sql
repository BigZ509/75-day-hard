-- Final milestone review R1: Today must use ONE authoritative day. The page used to compute "today" itself, then call
-- get_today a moment later; across local midnight the heading, XP filters and friends' progress could show day 7 while
-- the tasks were day 8. This returns the day, its date and the tasks together. now() is fixed for the whole call (one
-- transaction), so all three always agree. get_today itself is unchanged and still does the membership check.
create function public.today_snapshot(p_challenge_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_tasks jsonb;
  v_today date;
  v_start date;
begin
  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) into v_tasks from public.get_today(p_challenge_id) t;
  v_today := private.challenge_today(p_challenge_id);
  select start_date into v_start from public.challenges where id = p_challenge_id;
  return jsonb_build_object('today', v_today, 'day', v_today - v_start + 1, 'tasks', v_tasks);
end;
$$;

revoke all on function public.today_snapshot(uuid) from public, anon;
grant execute on function public.today_snapshot(uuid) to authenticated;

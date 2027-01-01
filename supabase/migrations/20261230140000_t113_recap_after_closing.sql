-- T-113 (review of T-109, R1): a week's recap waits until the closing job has closed every day of that week. Before, it
-- opened at midnight, up to a few minutes before the last day's results existed: "A quiet week", or totals without that day.
-- Everything else is the function of 20261230110000_t109_weekly_recap.sql, unchanged; `create or replace` keeps its grants,
-- and they are repeated here so this file is complete on its own.
create or replace function public.get_weekly_recap(p_challenge_id uuid, p_week integer) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_week jsonb := public.get_standings(p_challenge_id, p_week); -- refuses strangers and future weeks
  v_standings jsonb := v_week->'standings';
  v_first integer := (v_week->>'first_day')::integer;
  v_last integer := (v_week->>'last_day')::integer;
  v_challenge public.challenges%rowtype;
  v_squad record;
  v_mine record;
  v_photo jsonb;
begin
  select * into v_challenge from public.challenges where id = p_challenge_id;
  -- Only once the week's last day is over. get_standings reads a null week as the current one, which isn't over either.
  if p_week is null or private.challenge_today(p_challenge_id) - v_challenge.start_date + 1 <= v_last then
    raise exception 'invalid_week' using errcode = '22023';
  end if;
  -- And only once every day of it is closed. For a few minutes after midnight the last day is over but has no results yet,
  -- so its totals would be missing.
  if (select count(*) from private.day_closures x
      where x.challenge_id = p_challenge_id and x.day_index between v_first and v_last) < v_last - v_first + 1 then
    raise exception 'invalid_week' using errcode = '22023';
  end if;

  -- "Possible" counts the days each member has a result for, so someone who joined late isn't counted down.
  select count(*) as days, count(*) filter (where r.perfect) as perfect, coalesce(sum(r.done), 0) as done, coalesce(sum(r.total), 0) as total
  into v_squad
  from public.daily_results r
  where r.challenge_id = p_challenge_id and r.day_index between v_first and v_last
    and r.user_id in (select (s->>'user_id')::uuid from jsonb_array_elements(v_standings) s);

  select count(*) filter (where r.perfect) as perfect, coalesce(sum(r.done), 0) as done
  into v_mine
  from public.daily_results r
  where r.challenge_id = p_challenge_id and r.day_index between v_first and v_last and r.user_id = v_user;

  -- Most reactions from other people; ties go to the earliest photo. Only photos the squad may see right now.
  select jsonb_build_object('path', p.object_path, 'user_id', p.user_id, 'name', pr.handle, 'slot_id', t.slot_id,
                            'day', t.day_index, 'reactions', count(*))
  into v_photo
  from public.proof_photos p
  join public.daily_tasks t on t.id = p.daily_task_id and t.status = 'completed' and t.day_index between v_first and v_last
  join public.group_members m on m.group_id = v_challenge.group_id and m.user_id = p.user_id and m.status = 'active'
  join public.profiles pr on pr.user_id = p.user_id
  join public.activity_events e on e.event_key = 'task_completed:' || t.id
  join public.feed_reactions f on f.event_id = e.id and f.user_id <> p.user_id
  where p.challenge_id = p_challenge_id and p.kind = 'task' and p.shared
  group by p.object_path, p.user_id, pr.handle, t.slot_id, t.day_index, p.created_at
  order by count(*) desc, p.created_at, p.object_path
  limit 1;

  return jsonb_build_object(
    'week', p_week,
    'first_day', v_first,
    'last_day', v_last,
    'status', v_week->'status',
    'perfect_days', v_squad.perfect,
    'possible_days', v_squad.days,
    'tasks_done', v_squad.done,
    'tasks_possible', v_squad.total,
    -- First place needs someone to share the week with, and something done.
    'first', coalesce((
      select jsonb_agg(jsonb_build_object('user_id', s->'user_id', 'name', s->'name'))
      from jsonb_array_elements(v_standings) s
      where (s->>'rank')::integer = 1 and (s->>'xp')::integer > 0 and jsonb_array_length(v_standings) > 1), '[]'::jsonb),
    'mine', jsonb_build_object('perfect_days', v_mine.perfect, 'tasks_done', v_mine.done),
    'photo', v_photo);
end;
$$;

revoke all on function public.get_weekly_recap(uuid, integer) from public, anon;
grant execute on function public.get_weekly_recap(uuid, integer) to authenticated;

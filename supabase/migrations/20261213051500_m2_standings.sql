-- M2 stage C: weekly standings (kit T08, without consequences: punishments are Milestone 3).
--
-- Squad members see each member's weekly TOTALS only (XP, perfect days, rank), never ledger rows or evidence.
-- Ranking: weekly XP, then perfect days; ties share a rank (1, 2, 2, 4). A week is `final` once every one of its days
-- is closed and every result in it is final (24 hours after closing, D-027); until then it's `provisional`.
-- Weeks are days 1-7, 8-14, ... week 11 is days 71-75, so its maximum is 500 XP instead of 700.

-- p_week null means the current week.
create function public.get_standings(p_challenge_id uuid, p_week integer default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_challenge public.challenges%rowtype;
  v_day integer;
  v_current_week integer;
  v_first integer;
  v_last integer;
  v_final boolean;
  v_standings jsonb;
begin
  if (select auth.uid()) is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if not private.is_challenge_member(p_challenge_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v_challenge from public.challenges where id = p_challenge_id;
  v_day := private.challenge_today(p_challenge_id) - v_challenge.start_date + 1;
  if v_day < 1 then
    raise exception 'invalid_week' using errcode = '22023'; -- not started: no standings yet
  end if;
  v_current_week := private.week_of_day(least(v_day, v_challenge.duration_days));
  p_week := coalesce(p_week, v_current_week);
  if p_week < 1 or p_week > v_current_week then
    raise exception 'invalid_week' using errcode = '22023';
  end if;
  v_first := (p_week - 1) * 7 + 1;
  v_last := least(p_week * 7, v_challenge.duration_days);

  v_final := (select count(*) from private.day_closures x
              where x.challenge_id = p_challenge_id and x.day_index between v_first and v_last) = v_last - v_first + 1
             and not exists (select 1 from public.daily_results r
                             where r.challenge_id = p_challenge_id and r.day_index between v_first and v_last
                               and r.status = 'provisional');

  -- Who is in the week: active members with approved goals in force by that week.
  with members as (
    select m.user_id, p.handle
    from public.group_members m
    join public.profiles p on p.user_id = m.user_id
    where m.group_id = v_challenge.group_id and m.status = 'active'
      and exists (select 1 from public.commitments k
                  where k.challenge_id = p_challenge_id and k.user_id = m.user_id and k.status = 'approved'
                    and k.effective_week <= p_week)
  ), totals as (
    select mb.user_id, mb.handle,
           coalesce((select sum(l.amount) from public.point_ledger l
                     where l.challenge_id = p_challenge_id and l.user_id = mb.user_id
                       and l.day_index between v_first and v_last), 0)::integer as xp,
           (select count(*) from public.daily_results r
            where r.challenge_id = p_challenge_id and r.user_id = mb.user_id
              and r.day_index between v_first and v_last and r.perfect)::integer as perfect_days
    from members mb
  ), ranked as (
    select t.*, rank() over (order by t.xp desc, t.perfect_days desc)::integer as rank from totals t
  )
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'name', handle, 'xp', xp,
                                               'perfect_days', perfect_days, 'rank', rank)
                            order by rank, handle, user_id), '[]'::jsonb)
  into v_standings from ranked;

  return jsonb_build_object(
    'week', p_week,
    'current_week', v_current_week,
    'first_day', v_first,
    'last_day', v_last,
    'max_xp', (v_last - v_first + 1) * 100,
    'status', case when v_final then 'final' else 'provisional' end,
    'standings', v_standings);
end;
$$;

revoke all on function public.get_standings(uuid, integer) from public, anon;
grant execute on function public.get_standings(uuid, integer) to authenticated;

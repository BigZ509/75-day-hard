-- T-107: members can also react to and comment on perfect days and reached milestones, with the same rules as tasks:
-- active members of that squad only. day_missed, member_joined and goals_approved stay without reactions.
-- Only the event types change. Signatures, grants, search_path and everything else match 20261222100000.
-- The app keeps the same list in features/feed/interactions.ts (REACTABLE_TYPES).

create or replace function private.feed_interaction_event_group(p_event_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select e.group_id
  from public.activity_events e
  where e.id = p_event_id
    and e.type in ('task_completed', 'perfect_day', 'milestone_reached')
    and private.is_group_member(e.group_id);
$$;

create or replace function public.get_feed_interaction_summaries(p_event_ids uuid[])
returns table (
  event_id uuid,
  comment_count integer,
  reaction_counts jsonb,
  viewer_reaction text
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if coalesce(cardinality(p_event_ids), 0) > 50 then
    raise exception 'too_many_events' using errcode = '22023';
  end if;

  return query
  with requested as (
    select distinct u.event_id
    from unnest(coalesce(p_event_ids, '{}'::uuid[])) as u(event_id)
    where u.event_id is not null
  ),
  eligible as (
    select e.id as event_id
    from requested req
    join public.activity_events e on e.id = req.event_id
    where e.type in ('task_completed', 'perfect_day', 'milestone_reached')
      and private.is_group_member(e.group_id)
  ),
  comment_totals as (
    select c.event_id, count(*)::integer as comment_count
    from public.feed_comments c
    join eligible el on el.event_id = c.event_id
    where c.removed_at is null
    group by c.event_id
  ),
  reaction_groups as (
    select r.event_id, r.reaction, count(*)::integer as cnt
    from public.feed_reactions r
    join eligible el on el.event_id = r.event_id
    group by r.event_id, r.reaction
  ),
  reaction_totals as (
    select rg.event_id, jsonb_object_agg(rg.reaction, rg.cnt) as reaction_counts
    from reaction_groups rg
    group by rg.event_id
  ),
  viewer_reactions as (
    select r.event_id, r.reaction as viewer_reaction
    from public.feed_reactions r
    join eligible el on el.event_id = r.event_id
    where r.user_id = v_user
  )
  select
    el.event_id,
    coalesce(ct.comment_count, 0)::integer as comment_count,
    coalesce(rt.reaction_counts, '{}'::jsonb) as reaction_counts,
    vr.viewer_reaction
  from eligible el
  left join comment_totals ct on ct.event_id = el.event_id
  left join reaction_totals rt on rt.event_id = el.event_id
  left join viewer_reactions vr on vr.event_id = el.event_id;
end;
$$;

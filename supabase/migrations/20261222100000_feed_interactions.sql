-- D3: Friends reactions and comments on task completion feed events.
--
-- Storage stays behind security-definer RPCs with RLS enabled and zero direct client table privileges.
-- Reactions and comments are intentionally excluded from notifications, activity_events, point_ledger,
-- daily_results, and realtime publications: they add social feedback with zero alerts or scoring impact.

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------

create table public.feed_reactions (
  event_id uuid not null references public.activity_events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  reaction text not null check (reaction in ('clap', 'strong', 'fire', 'heart')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (event_id, user_id)
);

create table public.feed_comments (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.activity_events (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  request_id uuid not null,
  body text,
  created_at timestamptz not null default now(),
  removed_at timestamptz,
  removed_by uuid references auth.users (id) on delete set null,
  constraint feed_comments_body_check check (
    (removed_at is null and body is not null and char_length(body) between 1 and 500)
    or (removed_at is not null and body is null)
  ),
  unique (event_id, user_id, request_id)
);

create index feed_comments_event_page_idx
  on public.feed_comments (event_id, created_at desc, id desc)
  where removed_at is null;

alter table public.feed_reactions enable row level security;
alter table public.feed_comments enable row level security;

-- Signed-out and signed-in clients may never read or write these tables directly.
revoke all on public.feed_reactions, public.feed_comments from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------------------------------------------

-- Returns the owning group_id only when the event is a task_completed row in a group where caller is active.
create function private.feed_interaction_event_group(p_event_id uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select e.group_id
  from public.activity_events e
  where e.id = p_event_id
    and e.type = 'task_completed'
    and private.is_group_member(e.group_id);
$$;

create function private.feed_interaction_summary_json(p_event_id uuid, p_user_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'event_id', p_event_id,
    'comment_count', (
      select count(*)::integer
      from public.feed_comments c
      where c.event_id = p_event_id and c.removed_at is null
    ),
    'reaction_counts', coalesce((
      select jsonb_object_agg(rc.reaction, rc.cnt)
      from (
        select r.reaction, count(*)::integer as cnt
        from public.feed_reactions r
        where r.event_id = p_event_id
        group by r.reaction
      ) rc
    ), '{}'::jsonb),
    'viewer_reaction', (
      select r.reaction
      from public.feed_reactions r
      where r.event_id = p_event_id and r.user_id = p_user_id
    )
  );
$$;

revoke all on function private.feed_interaction_event_group(uuid) from public, anon, authenticated;
revoke all on function private.feed_interaction_summary_json(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Authenticated RPCs
-- ---------------------------------------------------------------------------------------------------------------

create function public.get_feed_interaction_summaries(p_event_ids uuid[])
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
    where e.type = 'task_completed'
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

create function public.set_feed_reaction(p_event_id uuid, p_reaction text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_group_id uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_group_id := private.feed_interaction_event_group(p_event_id);
  if v_group_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_reaction is not null and p_reaction not in ('clap', 'strong', 'fire', 'heart') then
    raise exception 'invalid_reaction' using errcode = '22023';
  end if;

  if p_reaction is null then
    delete from public.feed_reactions
    where event_id = p_event_id and user_id = v_user;
  else
    insert into public.feed_reactions (event_id, user_id, reaction)
    values (p_event_id, v_user, p_reaction)
    on conflict (event_id, user_id) do update
      set reaction = excluded.reaction,
          updated_at = now()
      where public.feed_reactions.reaction is distinct from excluded.reaction;
  end if;

  return private.feed_interaction_summary_json(p_event_id, v_user);
end;
$$;

create function public.post_feed_comment(p_event_id uuid, p_request_id uuid, p_body text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_group_id uuid;
  v_body text;
  v_comment public.feed_comments%rowtype;
  v_author_name text;
  v_comment_count integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_group_id := private.feed_interaction_event_group(p_event_id);
  if v_group_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_request_id is null or p_body is null then
    raise exception 'invalid_comment' using errcode = '22023';
  end if;

  v_body := regexp_replace(p_body, '^[[:space:]]+|[[:space:]]+$', '', 'g');
  if char_length(v_body) < 1 or char_length(v_body) > 500 then
    raise exception 'invalid_comment' using errcode = '22023';
  end if;

  insert into public.feed_comments (event_id, user_id, request_id, body)
  values (p_event_id, v_user, p_request_id, v_body)
  on conflict (event_id, user_id, request_id) do nothing
  returning * into v_comment;

  if not found then
    select * into v_comment
    from public.feed_comments
    where event_id = p_event_id and user_id = v_user and request_id = p_request_id;
    if not found then
      raise exception 'comment_removed' using errcode = 'P0001';
    end if;
    if v_comment.removed_at is not null then
      raise exception 'comment_removed' using errcode = 'P0001';
    end if;
    if v_comment.body is distinct from v_body then
      raise exception 'idempotency_conflict' using errcode = '22023';
    end if;
  end if;

  select coalesce(
    (
      select p.handle
      from public.group_members m
      join public.profiles p on p.user_id = m.user_id
      where m.group_id = v_group_id
        and m.user_id = v_comment.user_id
        and m.status = 'active'
    ),
    'A former member'
  ) into v_author_name;

  select count(*)::integer into v_comment_count
  from public.feed_comments c
  where c.event_id = p_event_id and c.removed_at is null;

  return jsonb_build_object(
    'comment', jsonb_build_object(
      'id', v_comment.id,
      'body', v_comment.body,
      'created_at', v_comment.created_at,
      'author_name', v_author_name,
      'is_mine', true,
      'can_delete', true
    ),
    'comment_count', v_comment_count
  );
end;
$$;

create function public.list_feed_comments(
  p_event_id uuid,
  p_before_at timestamptz default null,
  p_before_id uuid default null,
  p_page_size integer default 20
)
returns table (
  id uuid,
  body text,
  created_at timestamptz,
  author_name text,
  is_mine boolean,
  can_delete boolean
)
language plpgsql stable security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_group_id uuid;
  v_is_admin boolean;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_group_id := private.feed_interaction_event_group(p_event_id);
  if v_group_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_page_size is null or p_page_size < 1 or p_page_size > 50
     or (p_before_at is null) <> (p_before_id is null) then
    raise exception 'invalid_page' using errcode = '22023';
  end if;

  v_is_admin := private.is_group_admin(v_group_id);

  return query
  select
    c.id,
    c.body,
    c.created_at,
    coalesce(p.handle, 'A former member') as author_name,
    (c.user_id = v_user) as is_mine,
    (c.user_id = v_user or v_is_admin) as can_delete
  from public.feed_comments c
  left join public.group_members m
    on m.group_id = v_group_id
    and m.user_id = c.user_id
    and m.status = 'active'
  left join public.profiles p
    on p.user_id = m.user_id
  where c.event_id = p_event_id
    and c.removed_at is null
    and (p_before_at is null or (c.created_at, c.id) < (p_before_at, p_before_id))
  order by c.created_at desc, c.id desc
  limit p_page_size;
end;
$$;

create function public.remove_feed_comment(p_event_id uuid, p_comment_id uuid)
returns integer
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_group_id uuid;
  v_comment public.feed_comments%rowtype;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  v_group_id := private.feed_interaction_event_group(p_event_id);
  if v_group_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select * into v_comment
  from public.feed_comments
  where id = p_comment_id and event_id = p_event_id
  for update;

  if not found or (v_comment.user_id <> v_user and not private.is_group_admin(v_group_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  if v_comment.removed_at is null then
    update public.feed_comments
    set body = null, removed_at = now(), removed_by = v_user
    where id = p_comment_id;
  end if;

  return (
    select count(*)::integer
    from public.feed_comments c
    where c.event_id = p_event_id and c.removed_at is null
  );
end;
$$;

revoke all on function
  public.get_feed_interaction_summaries(uuid[]),
  public.list_feed_comments(uuid, timestamptz, uuid, integer),
  public.set_feed_reaction(uuid, text),
  public.post_feed_comment(uuid, uuid, text),
  public.remove_feed_comment(uuid, uuid)
from public, anon;

grant execute on function
  public.get_feed_interaction_summaries(uuid[]),
  public.list_feed_comments(uuid, timestamptz, uuid, integer),
  public.set_feed_reaction(uuid, text),
  public.post_feed_comment(uuid, uuid, text),
  public.remove_feed_comment(uuid, uuid)
to authenticated;

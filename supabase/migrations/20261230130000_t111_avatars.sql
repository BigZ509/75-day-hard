-- T-111: profile avatars. A member shows their initial (nothing set), a built-in avatar (profiles.avatar, an id the app
-- knows) or a picture (profiles.avatar_picture_id): their own upload, or one from the private set of a squad they're in.
--
-- Clients write nothing here directly, not even their own profile's avatar: replacing a picture must also delete its
-- file, and only a member of a squad may choose from its set, so every change goes through a function below. Choosing an
-- avatar creates no event, notification or XP.
--
-- Files take the same road as proof photos (D-028): the server route checks and re-encodes the image, stores it with the
-- secret key at the path chosen here, and then finishes the upload. No client can read or write the bucket. Pictures
-- are served by app/api/avatar, which asks can_view_avatar as the viewer on every request.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', false, 1048576, array['image/jpeg'])
on conflict (id) do nothing;

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------

create table public.avatar_pictures (
  id uuid primary key default gen_random_uuid(), -- also the address: a new upload is a new id, so old addresses die
  owner_id uuid references auth.users (id) on delete cascade, -- a member's own upload
  group_id uuid references public.groups (id) on delete cascade, -- or a picture in a squad's set
  added_by uuid references auth.users (id) on delete set null, -- the admin who added it to the set
  name text check (char_length(btrim(name)) between 1 and 40),
  object_path text not null unique,
  created_at timestamptz not null default now(),
  stored_at timestamptz, -- set by finish_avatar_upload; until then nobody can see or choose it
  superseded boolean not null default false, -- the member chose something else while this was still uploading
  check ((owner_id is null) <> (group_id is null)),
  check ((group_id is null) = (name is null))
);
create index avatar_pictures_owner_idx on public.avatar_pictures (owner_id) where owner_id is not null;
create index avatar_pictures_group_idx on public.avatar_pictures (group_id) where group_id is not null;

-- Deleting a picture puts everyone who uses it back on their initial, whatever deleted it.
alter table public.profiles
  add column avatar text check (avatar ~ '^[a-z0-9-]{1,32}$'),
  add column avatar_picture_id uuid references public.avatar_pictures (id) on delete set null,
  add constraint profiles_one_avatar check (num_nonnulls(avatar, avatar_picture_id) <= 1);
create index profiles_avatar_picture_idx on public.profiles (avatar_picture_id) where avatar_picture_id is not null;

-- Why a member is back on their initial, until they choose again or dismiss it. For them only.
create table public.avatar_notices (
  user_id uuid primary key references auth.users (id) on delete cascade,
  reason text not null check (reason in ('picture_removed', 'squad_picture_removed')),
  created_at timestamptz not null default now()
);

-- Files whose picture is gone. The database can't delete a stored file, so the app does and then clears the line; a
-- failed delete is tried again with the next avatar change.
create table private.avatar_files_to_delete (
  object_path text primary key,
  queued_at timestamptz not null default now()
);
-- For the rate limit. Not avatar_pictures itself: its rows disappear when a picture is replaced.
create table private.avatar_upload_attempts (
  user_id uuid not null references auth.users (id) on delete cascade,
  for_squad boolean not null,
  created_at timestamptz not null default now()
);
create index avatar_upload_attempts_idx on private.avatar_upload_attempts (user_id, created_at);

alter table public.avatar_pictures enable row level security;
alter table public.avatar_notices enable row level security;
revoke all on public.avatar_pictures, public.avatar_notices from anon, authenticated;
revoke all on private.avatar_files_to_delete, private.avatar_upload_attempts from public, anon, authenticated;
-- Never the storage path or who added it.
grant select (id, owner_id, group_id, name, created_at) on public.avatar_pictures to authenticated;
grant select on public.avatar_notices to authenticated;

create function private.queue_avatar_file() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into private.avatar_files_to_delete (object_path) values (old.object_path) on conflict do nothing;
  return old;
end;
$$;
create trigger avatar_pictures_queue_file after delete on public.avatar_pictures
  for each row execute function private.queue_avatar_file();

-- ---------------------------------------------------------------------------------------------------------------
-- Who may see a picture
-- ---------------------------------------------------------------------------------------------------------------

-- An upload: its owner and active members of the squads they share. A squad's picture: that squad's active members only,
-- also when someone who is in two squads wears it in the other one.
create function private.can_view_avatar(p_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.avatar_pictures a
    where a.id = p_id and a.stored_at is not null
      and (a.owner_id = (select auth.uid()) or private.shares_group(a.owner_id) or private.is_group_member(a.group_id))
  );
$$;

-- What the caller sees next to this member's name: a built-in id, a picture id, or null for the initial.
create function private.visible_avatar(p_user_id uuid) returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(p.avatar, case when private.can_view_avatar(p.avatar_picture_id) then p.avatar_picture_id::text end)
  from public.profiles p where p.user_id = p_user_id;
$$;

revoke all on function private.queue_avatar_file(), private.can_view_avatar(uuid), private.visible_avatar(uuid) from public, anon, authenticated;
grant execute on function private.can_view_avatar(uuid) to authenticated; -- used by the policy below

create policy "members see their squads' pictures" on public.avatar_pictures
  for select to authenticated using (private.can_view_avatar(id));
create policy "members read their own avatar notice" on public.avatar_notices
  for select to authenticated using (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------------------------
-- Commands for members. Lock order everywhere: the profile first, then the picture.
-- ---------------------------------------------------------------------------------------------------------------

-- p_avatar: null for the initial, a built-in id, or the id of a picture from a squad set (or the caller's current
-- upload). The database knows the format of built-in ids, not the list, so new ones need no migration; the app shows
-- the initial for an id it doesn't know.
create function public.set_avatar(p_avatar text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_picture uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_avatar ~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    v_picture := p_avatar::uuid;
  elsif p_avatar !~ '^[a-z0-9-]{1,32}$' then
    raise exception 'invalid_avatar' using errcode = '22023';
  end if;
  perform 1 from public.profiles where user_id = v_user for update;
  if v_picture is not null then
    perform 1 from public.avatar_pictures a
    where a.id = v_picture and a.stored_at is not null and (a.owner_id = v_user or private.is_group_member(a.group_id))
    for key share; -- it can't be removed between this check and the update
    if not found then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;

  update public.profiles
  set avatar = case when v_picture is null then p_avatar end, avatar_picture_id = v_picture
  where user_id = v_user;
  delete from public.avatar_pictures where owner_id = v_user and stored_at is not null and id is distinct from v_picture;
  update public.avatar_pictures set superseded = true where owner_id = v_user and stored_at is null;
  delete from public.avatar_notices where user_id = v_user;
end;
$$;

-- An upload slot: for the caller's own picture, or with p_group_id for a new named picture in a squad's set (admins).
-- Every slot counts towards the hourly limit, also when the image turns out to be unusable: checking it costs the most.
create function public.create_avatar_upload(p_group_id uuid default null, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_squad boolean := p_group_id is not null;
  v_limit integer := case when v_squad then 40 else 10 end; -- uploads an hour
  v_name text := btrim(p_name);
  v_id uuid := gen_random_uuid();
  v_path text;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if v_squad and not private.is_group_admin(p_group_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_squad and (v_name is null or char_length(v_name) not between 1 and 40) then
    raise exception 'invalid_name' using errcode = '22023';
  end if;

  perform 1 from public.profiles where user_id = v_user for update; -- parallel requests queue here, so none slips past the limit
  if (select count(*) from private.avatar_upload_attempts
      where user_id = v_user and for_squad = v_squad and created_at > now() - interval '1 hour') >= v_limit then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into private.avatar_upload_attempts (user_id, for_squad) values (v_user, v_squad);
  delete from private.avatar_upload_attempts where user_id = v_user and created_at < now() - interval '1 day';

  -- Uploads that never finished. Their file may exist, so deleting the row queues it.
  delete from public.avatar_pictures where id in (
    select id from public.avatar_pictures where stored_at is null and created_at < now() - interval '15 minutes' for update skip locked);

  if v_squad then
    perform pg_advisory_xact_lock(hashtextextended('avatar_set:' || p_group_id, 0));
    if (select count(*) from public.avatar_pictures where group_id = p_group_id) >= 40 then
      raise exception 'set_full' using errcode = 'P0001';
    end if;
    v_path := format('squad/%s/%s.jpg', p_group_id, v_id);
    insert into public.avatar_pictures (id, group_id, added_by, name, object_path) values (v_id, p_group_id, v_user, v_name, v_path);
  else
    update public.avatar_pictures set superseded = true where owner_id = v_user and stored_at is null; -- the newest upload wins
    v_path := format('member/%s/%s.jpg', v_user, v_id);
    insert into public.avatar_pictures (id, owner_id, object_path) values (v_id, v_user, v_path);
  end if;
  return jsonb_build_object('id', v_id, 'path', v_path);
end;
$$;

create function public.rename_squad_avatar(p_id uuid, p_name text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_name is null or char_length(btrim(p_name)) not between 1 and 40 then
    raise exception 'invalid_name' using errcode = '22023';
  end if;
  update public.avatar_pictures set name = btrim(p_name)
  where id = p_id and stored_at is not null and private.is_group_admin(group_id);
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- For squad admins: a picture from their squad's set, or the upload of someone who is in their squad now. By picture, not by
-- member, so it can never remove a newer picture than the one the admin looked at.
create function public.remove_avatar_picture(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_picture public.avatar_pictures%rowtype;
begin
  select * into v_picture from public.avatar_pictures where id = p_id and stored_at is not null;
  if not found or not coalesce(
    private.is_group_admin(v_picture.group_id)
    or (v_picture.owner_id <> v_user and exists (
      select 1 from public.group_members m
      where m.user_id = v_picture.owner_id and m.status = 'active' and private.is_group_admin(m.group_id))), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with back_to_initial as (
    update public.profiles set avatar_picture_id = null where avatar_picture_id = p_id returning user_id
  )
  insert into public.avatar_notices (user_id, reason)
  select user_id, case when v_picture.owner_id is null then 'squad_picture_removed' else 'picture_removed' end
  from back_to_initial where user_id <> v_user
  on conflict (user_id) do update set reason = excluded.reason, created_at = now();
  delete from public.avatar_pictures where id = p_id;
end;
$$;

create function public.dismiss_avatar_notice() returns void
language sql security definer set search_path = '' as $$
  delete from public.avatar_notices where user_id = (select auth.uid());
$$;

revoke all on function public.set_avatar(text), public.create_avatar_upload(uuid, text), public.rename_squad_avatar(uuid, text),
  public.remove_avatar_picture(uuid), public.dismiss_avatar_notice() from public, anon;
grant execute on function public.set_avatar(text), public.create_avatar_upload(uuid, text), public.rename_squad_avatar(uuid, text),
  public.remove_avatar_picture(uuid), public.dismiss_avatar_notice() to authenticated;

-- Someone who leaves a squad stops wearing its pictures, also in front of people they still share another squad with.
create function private.leave_squad_avatar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' or new.status <> 'active' then
    update public.profiles set avatar_picture_id = null
    where user_id = old.user_id and avatar_picture_id in (select id from public.avatar_pictures where group_id = old.group_id);
  end if;
  return null;
end;
$$;
revoke all on function private.leave_squad_avatar() from public, anon, authenticated;
create trigger group_members_leave_avatar after update of status or delete on public.group_members
  for each row execute function private.leave_squad_avatar();

-- ---------------------------------------------------------------------------------------------------------------
-- Commands for the server route only (secret key)
-- ---------------------------------------------------------------------------------------------------------------

-- The checked file is stored: show it. Returns 'stored', or why it isn't used ('superseded', 'forbidden'); then the file
-- is queued for deletion and nothing changes for the member.
create function public.finish_avatar_upload(p_id uuid, p_path text) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_picture public.avatar_pictures%rowtype;
begin
  select * into v_picture from public.avatar_pictures where id = p_id and object_path = p_path;
  if v_picture.owner_id is not null then
    perform 1 from public.profiles where user_id = v_picture.owner_id for update;
  end if;
  select * into v_picture from public.avatar_pictures where id = p_id and object_path = p_path and stored_at is null for update;
  if not found then
    insert into private.avatar_files_to_delete (object_path)
    select p_path where not exists (select 1 from public.avatar_pictures where object_path = p_path)
    on conflict do nothing;
    return 'superseded';
  end if;
  if v_picture.superseded then
    delete from public.avatar_pictures where id = p_id;
    return 'superseded';
  end if;

  if v_picture.group_id is not null then
    -- Still an admin of that squad, now that the upload is done?
    if not exists (select 1 from public.group_members m
                   where m.group_id = v_picture.group_id and m.user_id = v_picture.added_by and m.status = 'active' and m.role = 'admin') then
      delete from public.avatar_pictures where id = p_id;
      return 'forbidden';
    end if;
    update public.avatar_pictures set stored_at = now() where id = p_id;
    return 'stored';
  end if;

  update public.avatar_pictures set stored_at = now() where id = p_id;
  update public.profiles set avatar = null, avatar_picture_id = p_id where user_id = v_picture.owner_id;
  delete from public.avatar_pictures where owner_id = v_picture.owner_id and stored_at is not null and id <> p_id;
  delete from public.avatar_notices where user_id = v_picture.owner_id;
  return 'stored';
end;
$$;

create function public.list_avatar_files_to_delete() returns setof text
language sql stable security definer set search_path = '' as $$
  select object_path from private.avatar_files_to_delete order by queued_at limit 100;
$$;

create function public.forget_deleted_avatar_files(p_paths text[]) returns void
language sql security definer set search_path = '' as $$
  delete from private.avatar_files_to_delete where object_path = any (p_paths);
$$;

revoke all on function public.finish_avatar_upload(uuid, text), public.list_avatar_files_to_delete(),
  public.forget_deleted_avatar_files(text[]) from public, anon, authenticated;
grant execute on function public.finish_avatar_upload(uuid, text), public.list_avatar_files_to_delete(),
  public.forget_deleted_avatar_files(text[]) to service_role;

-- ---------------------------------------------------------------------------------------------------------------
-- Comments also carry their author's avatar. Only author_avatar is new; who may read or write them stays exactly as in
-- 20261222100000. A new result column needs the function dropped first.
-- ---------------------------------------------------------------------------------------------------------------

drop function public.list_feed_comments(uuid, timestamptz, uuid, integer);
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
  author_avatar text,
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
    private.visible_avatar(p.user_id) as author_avatar, -- null for a former member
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

revoke all on function public.list_feed_comments(uuid, timestamptz, uuid, integer) from public, anon;
grant execute on function public.list_feed_comments(uuid, timestamptz, uuid, integer) to authenticated;

create or replace function public.post_feed_comment(p_event_id uuid, p_request_id uuid, p_body text)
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
      'author_avatar', private.visible_avatar(v_comment.user_id),
      'is_mine', true,
      'can_delete', true
    ),
    'comment_count', v_comment_count
  );
end;
$$;

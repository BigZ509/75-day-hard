-- T-002: private groups, memberships, invites and their row-level security (kit DATA_MODEL.md, ARCHITECTURE.md).
--
-- Identity vs authorization: Supabase Auth tells us WHO is calling (auth.uid()); the policies and commands below
-- decide WHAT that person may see or change. Clients never write groups, memberships or invites directly: every
-- change goes through a security-definer command at the end of this file, which checks the caller itself.

create extension if not exists pgcrypto with schema extensions;

-- Helpers live in a schema the API does not expose, so nobody can call them over REST to probe other groups.
create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create type public.group_role as enum ('admin', 'member');
create type public.membership_status as enum ('active', 'removed');

-- ---------------------------------------------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  -- A neutral default, not the email's local part: co-members should not learn anyone's email. T-102 asks for a name.
  handle text not null default 'Member' check (char_length(btrim(handle)) between 1 and 40),
  created_at timestamptz not null default now()
);

create table public.groups (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 1 and 60),
  created_by uuid not null references auth.users (id),
  created_at timestamptz not null default now()
);

create table public.group_members (
  group_id uuid not null references public.groups (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.group_role not null default 'member',
  status public.membership_status not null default 'active',
  joined_at timestamptz not null default now(),
  primary key (group_id, user_id)
);
create index group_members_user_idx on public.group_members (user_id);

create table public.group_invites (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null references public.groups (id) on delete cascade,
  -- SHA-256 (hex) of the invite token. The token itself is returned once by create_invite and never stored.
  token_hash text not null unique,
  created_by uuid not null references auth.users (id),
  expires_at timestamptz not null,
  max_uses integer not null check (max_uses between 1 and 100),
  use_count integer not null default 0 check (use_count between 0 and max_uses),
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);
create index group_invites_group_idx on public.group_invites (group_id);

-- Every new auth user gets a profile row.
create function private.handle_new_user() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.profiles (user_id) values (new.id);
  return new;
end;
$$;
revoke all on function private.handle_new_user() from public;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- ---------------------------------------------------------------------------------------------------------------
-- Policy helpers. Security definer so a policy on group_members can ask about group_members without recursing.
-- ---------------------------------------------------------------------------------------------------------------

create function private.is_group_member(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = (select auth.uid()) and m.status = 'active'
  );
$$;

create function private.is_group_admin(p_group_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.group_members m
    where m.group_id = p_group_id and m.user_id = (select auth.uid()) and m.status = 'active' and m.role = 'admin'
  );
$$;

-- True when the caller and p_user_id are both active members of at least one common group.
create function private.shares_group(p_user_id uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
    from public.group_members mine
    join public.group_members theirs on theirs.group_id = mine.group_id
    where mine.user_id = (select auth.uid()) and mine.status = 'active'
      and theirs.user_id = p_user_id and theirs.status = 'active'
  );
$$;

revoke all on function private.is_group_member(uuid), private.is_group_admin(uuid), private.shares_group(uuid) from public;
grant execute on function private.is_group_member(uuid), private.is_group_admin(uuid), private.shares_group(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------------------------
-- Row-level security and table privileges
-- ---------------------------------------------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.groups enable row level security;
alter table public.group_members enable row level security;
alter table public.group_invites enable row level security;

-- Signed-out visitors get nothing. Signed-in users may only read, plus update their own handle.
-- Supabase grants ALL on new public tables by default, and RLS does not cover TRUNCATE, TRIGGER or REFERENCES (final review F1).
revoke all on public.profiles, public.groups, public.group_members, public.group_invites from anon;
revoke insert, update, delete, truncate, references, trigger on public.profiles, public.groups, public.group_members, public.group_invites from authenticated;
grant update (handle) on public.profiles to authenticated;
-- Admins may list invites, but not even the token hash leaves the database.
revoke select on public.group_invites from authenticated;
grant select (id, group_id, created_by, expires_at, max_uses, use_count, revoked_at, created_at)
  on public.group_invites to authenticated;

create policy "members read their groups" on public.groups
  for select to authenticated using (private.is_group_member(id));

create policy "members read their groups' memberships" on public.group_members
  for select to authenticated using (private.is_group_member(group_id));

create policy "admins read their groups' invites" on public.group_invites
  for select to authenticated using (private.is_group_admin(group_id));

create policy "users read their own and co-members' profiles" on public.profiles
  for select to authenticated using (user_id = (select auth.uid()) or private.shares_group(user_id));

create policy "users update their own profile" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- ---------------------------------------------------------------------------------------------------------------
-- Commands (the only way to change groups, memberships and invites). Errors use stable codes for the app (T-102).
-- ---------------------------------------------------------------------------------------------------------------

create function public.create_group(p_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_group uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  insert into public.groups (name, created_by) values (btrim(p_name), v_user) returning id into v_group;
  insert into public.group_members (group_id, user_id, role) values (v_group, v_user, 'admin');
  return v_group;
end;
$$;

-- Returns the invite token once. 24 random bytes (192 bits) as hex, so it is safe in a URL.
create function public.create_invite(
  p_group_id uuid,
  p_expires_in interval default interval '7 days',
  p_max_uses integer default 10
) returns text
language plpgsql security definer set search_path = '' as $$
declare
  v_token text;
begin
  if not private.is_group_admin(p_group_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_expires_in <= interval '0' or p_expires_in > interval '30 days' then
    raise exception 'invalid_expiry' using errcode = '22023';
  end if;
  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.group_invites (group_id, token_hash, created_by, expires_at, max_uses)
  values (p_group_id, encode(extensions.digest(v_token, 'sha256'), 'hex'), (select auth.uid()), now() + p_expires_in, p_max_uses);
  return v_token;
end;
$$;

create function public.join_group(p_token text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_invite public.group_invites%rowtype;
  v_status public.membership_status;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  -- Lock the invite so two people can't both take its last use.
  select * into v_invite from public.group_invites
  where token_hash = encode(extensions.digest(coalesce(p_token, ''), 'sha256'), 'hex')
  for update;

  -- One error for unknown, revoked, expired and used-up invites: an outsider learns nothing about the group.
  if not found or v_invite.revoked_at is not null or v_invite.expires_at <= now() then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;

  select m.status into v_status from public.group_members m
  where m.group_id = v_invite.group_id and m.user_id = v_user;
  if v_status = 'active' then
    return v_invite.group_id; -- already a member: don't use up the invite
  end if;
  if v_status = 'removed' then
    -- Re-admitting a removed member is an admin decision (leave/late-join policy is still TBD), not an invite's.
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;
  if v_invite.use_count >= v_invite.max_uses then
    raise exception 'invite_invalid' using errcode = 'P0001';
  end if;

  -- The invite lock above only serializes joins through THIS invite. A join through another invite can insert the same
  -- membership at the same moment (review T-002 R1): then this insert does nothing and this invite isn't used up.
  insert into public.group_members (group_id, user_id) values (v_invite.group_id, v_user)
  on conflict (group_id, user_id) do nothing;
  if found then
    update public.group_invites set use_count = use_count + 1 where id = v_invite.id;
  end if;
  return v_invite.group_id;
end;
$$;

create function public.revoke_invite(p_invite_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.group_invites set revoked_at = coalesce(revoked_at, now())
  where id = p_invite_id and private.is_group_admin(group_id);
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- Supabase grants EXECUTE on new public functions to anon by default; commands are for signed-in users only.
revoke all on function public.create_group(text), public.create_invite(uuid, interval, integer),
  public.join_group(text), public.revoke_invite(uuid) from public, anon;
grant execute on function public.create_group(text), public.create_invite(uuid, interval, integer),
  public.join_group(text), public.revoke_invite(uuid) to authenticated;

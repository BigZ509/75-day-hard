-- Serialize picker and detail-page pinning per owner while keeping the existing owner policies.
create or replace function public.set_today_roadmap(p_id uuid) returns void
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_archived boolean;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('locked75:today-roadmap:' || v_user::text, 0));
  if p_id is not null then
    select archived into v_archived
    from public.roadmaps where id = p_id and user_id = v_user
    for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0001';
    elsif v_archived then
      raise exception 'archived' using errcode = 'P0001';
    end if;
  end if;

  update public.roadmaps set show_on_today = false
  where user_id = v_user and show_on_today and id is distinct from p_id;
  if p_id is not null then
    update public.roadmaps set show_on_today = true where id = p_id and user_id = v_user and not show_on_today;
  end if;
end;
$$;

-- Import or reuse the caller's private copy, then pin it in the same transaction.
-- The app supplies a fixed, normalized starter document. The invoker has the same import and pin rights here.
create function public.select_roadmap_starter(p_doc jsonb, p_start date, p_time_zone text) returns uuid
language plpgsql security invoker set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_roadmap uuid;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_start is null or not isfinite(p_start) then
    raise exception 'invalid_fields' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('locked75:today-roadmap:' || v_user::text, 0));
  begin
    v_roadmap := public.import_roadmap(p_doc, p_start, p_time_zone);
  exception when raise_exception then
    if sqlerrm <> 'duplicate_import' then
      raise;
    end if;

    -- The same normalized document may already exist from a manual import or an earlier selection.
    select id into v_roadmap
    from public.roadmaps
    where user_id = v_user and import_key = md5(p_doc::text) and not archived
    for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0001';
    end if;
  end;

  perform public.set_today_roadmap(v_roadmap);
  return v_roadmap;
end;
$$;
revoke all on function public.select_roadmap_starter(jsonb, date, text) from public, anon;
grant execute on function public.select_roadmap_starter(jsonb, date, text) to authenticated;

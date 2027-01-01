-- T-110 step 6: the author of a task photo can show it to the squad or keep it to themselves, on any day.
--
-- Only proof_photos.shared changes. can_view_proof reads it on every request, so the new audience applies from the next
-- one. Nothing else is written: no event, notification, submission, result or XP, and past events stay as recorded.
-- Every refusal is the same 'forbidden', so the answer never says whether a photo exists or whose it is.
create function public.set_photo_sharing(p_task_id uuid, p_shared boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v_user uuid := (select auth.uid());
  v_photo public.proof_photos%rowtype;
begin
  -- Two quick taps queue on the row, so the last one decides.
  select * into v_photo from public.proof_photos
  where daily_task_id = p_task_id and user_id = v_user and kind = 'task'
  for update;
  -- Making a photo private always works, also for someone who left. Sharing needs a squad to share with.
  if not found or p_shared is null or (p_shared and not private.is_challenge_member(v_photo.challenge_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  update public.proof_photos set shared = p_shared where object_path = v_photo.object_path and shared <> p_shared;
  return jsonb_build_object('task_id', p_task_id, 'shared', p_shared);
end;
$$;

revoke all on function public.set_photo_sharing(uuid, boolean) from public, anon;
grant execute on function public.set_photo_sharing(uuid, boolean) to authenticated;

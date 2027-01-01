import type { SupabaseClient } from "@supabase/supabase-js"
import { getMySquadMemberships } from "@/features/squads/queries"
import { resolveAvatar } from "@/lib/avatars"

export interface MemberAvatar {
  /** For <Avatar avatar>: a built-in id, a picture id this viewer may see, or null for the initial */
  avatar: string | null
  /** The member's own upload, which a squad admin can remove */
  uploaded: boolean
}

interface ProfileRow {
  user_id: string
  avatar: string | null
  picture: { id: string; group_id: string | null } | null
}

/**
 * The avatars of these people, as far as this member may see them: row security allows themselves and the active members of
 * their squads, like names. A missing person has no avatar: show their initial. The ids are always named, because without
 * them the database checks every profile there is.
 */
export async function getAvatars(supabase: SupabaseClient, userIds: string[]): Promise<Map<string, MemberAvatar>> {
  // Row security also applies to the joined picture, so one this viewer may not see comes back as null.
  const { data, error } = await supabase
    .from("profiles")
    .select("user_id, avatar, picture:avatar_pictures(id, group_id)")
    .in("user_id", userIds)
    .overrideTypes<ProfileRow[], { merge: false }>()
  // Avatars are decoration. Without them (also before their migration has run) every screen still works with initials.
  if (error) console.error("Avatars:", error.message)
  return new Map((data ?? []).map((row) => [row.user_id, { avatar: row.avatar ?? row.picture?.id ?? null, uploaded: row.picture !== null && row.picture.group_id === null }]))
}

/**
 * The avatars for one squad's screens: Friends, Ranks, the recap, the photo viewer. Only its current members, so someone who
 * left shows as "A former member" with no avatar, also to a viewer who still shares another squad with them.
 */
export async function getSquadAvatars(supabase: SupabaseClient, squad: { members: { userId: string }[] }): Promise<Map<string, MemberAvatar>> {
  return getAvatars(supabase, squad.members.map(({ userId }) => userId))
}

export interface SquadPicture {
  id: string
  name: string
}
export type AvatarNotice = "picture_removed" | "squad_picture_removed"

export interface AvatarChoices {
  current: MemberAvatar
  /** Pictures only members of that squad can see and choose, by squad id */
  squadPictures: Record<string, SquadPicture[]>
  notice: AvatarNotice | null
}

/** Everything the picker needs that isn't built in. */
export async function getAvatarChoices(supabase: SupabaseClient, userId: string): Promise<AvatarChoices> {
  const squads = getMySquadMemberships(supabase, userId)
  const [avatars, pictures, notice] = await Promise.all([
    getAvatars(supabase, [userId]),
    squads.then((mine) => supabase.from("avatar_pictures").select("id, name, group_id").in("group_id", mine.map(({ id }) => id)).order("created_at").order("id")),
    supabase.from("avatar_notices").select("reason").eq("user_id", userId).maybeSingle(),
  ])
  for (const { error } of [pictures, notice]) if (error) console.error("Avatars:", error.message)
  const squadPictures: Record<string, SquadPicture[]> = {}
  for (const { id, name, group_id } of pictures.data ?? []) (squadPictures[group_id as string] ??= []).push({ id: id as string, name: name as string })
  const mine = avatars.get(userId)
  return {
    // A retired built-in id shows as the initial, so that is also what is selected.
    current: mine && resolveAvatar(mine.avatar) ? mine : { avatar: null, uploaded: false },
    squadPictures,
    notice: (notice.data?.reason as AvatarNotice | undefined) ?? null,
  }
}

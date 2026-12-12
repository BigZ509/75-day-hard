import type { SupabaseClient } from "@supabase/supabase-js"

export interface SquadMember {
  userId: string
  handle: string
  role: "admin" | "member"
}

export interface Squad {
  id: string
  name: string
  myRole: "admin" | "member"
  members: SquadMember[]
}

/**
 * The signed-in user's squads with their active members, read as that user: RLS returns only squads they belong to
 * and profiles of co-members (T-002). Oldest membership first, so the first squad is the "current" one.
 */
export async function getMySquads(supabase: SupabaseClient, userId: string): Promise<Squad[]> {
  // A failed read is an error, never "not in a squad" (final review R1).
  const fail = (what: string, error: { message: string } | null) => {
    if (error) throw new Error(`Squads (${what}): ${error.message}`)
  }
  const { data: mine, error: mineError } = await supabase
    .from("group_members")
    .select("group_id, role, joined_at")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("joined_at")
  fail("membership", mineError)
  if (!mine?.length) return []

  const groupIds = mine.map((m) => m.group_id as string)
  const [{ data: groups, error: groupsError }, { data: members, error: membersError }] = await Promise.all([
    supabase.from("groups").select("id, name").in("id", groupIds),
    supabase.from("group_members").select("group_id, user_id, role, joined_at").in("group_id", groupIds).eq("status", "active").order("joined_at"),
  ])
  fail("squads", groupsError)
  fail("members", membersError)
  const userIds = [...new Set((members ?? []).map((m) => m.user_id as string))]
  const { data: profiles, error: profilesError } = userIds.length
    ? await supabase.from("profiles").select("user_id, handle").in("user_id", userIds)
    : { data: [] as { user_id: string; handle: string }[], error: null }
  fail("profiles", profilesError)
  const handleOf = new Map((profiles ?? []).map((p) => [p.user_id as string, p.handle as string]))

  return mine.flatMap((m) => {
    const group = groups?.find((g) => g.id === m.group_id)
    if (!group) return []
    return [
      {
        id: group.id as string,
        name: group.name as string,
        myRole: m.role as Squad["myRole"],
        members: (members ?? [])
          .filter((x) => x.group_id === group.id)
          .map((x) => ({ userId: x.user_id as string, handle: handleOf.get(x.user_id as string) ?? "Member", role: x.role as SquadMember["role"] })),
      },
    ]
  })
}

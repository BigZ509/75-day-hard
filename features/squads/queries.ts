import type { SupabaseClient } from "@supabase/supabase-js"
import { cache } from "react"

export interface SquadMember {
  userId: string
  handle: string
  role: "admin" | "member"
}

export interface SquadMembership {
  id: string
  name: string
  myRole: "admin" | "member"
}

export interface Squad extends SquadMembership {
  members: SquadMember[]
}

function fail(what: string, error: { message: string } | null) {
  if (error) throw new Error(`Squads (${what}): ${error.message}`)
}

/** RLS limits the embedded groups and keeps the oldest active, visible membership first. */
export const getMySquadMemberships = cache(async (supabase: SupabaseClient, userId: string): Promise<SquadMembership[]> => {
  const { data, error } = await supabase
    .from("group_members")
    .select("role, groups!inner(id, name)")
    .eq("user_id", userId)
    .eq("status", "active")
    .order("joined_at")
    .overrideTypes<{ role: SquadMembership["myRole"]; groups: { id: string; name: string } }[], { merge: false }>()
  fail("membership", error)
  return (data ?? []).map(({ role, groups }) => ({ id: groups.id, name: groups.name, myRole: role }))
})

export async function getCurrentSquadMembership(supabase: SupabaseClient, userId: string): Promise<SquadMembership | null> {
  const [membership] = await getMySquadMemberships(supabase, userId)
  return membership ?? null
}

/** The signed-in user's current squad, with the roster shared by the layout and any page that needs it. */
export const getCurrentSquad = cache(async (supabase: SupabaseClient, userId: string): Promise<Squad | null> => {
  const membership = await getCurrentSquadMembership(supabase, userId)
  if (!membership) return null

  const members = await getSquadMembers(supabase, [membership.id])
  return { ...membership, members: members.get(membership.id) ?? [] }
})

/** Get all squads for You. Reuse the current roster and batch the remaining roster reads. */
export async function getMySquads(supabase: SupabaseClient, userId: string): Promise<Squad[]> {
  const [first, ...others] = await getMySquadMemberships(supabase, userId)
  if (!first) return []

  const [current, members] = await Promise.all([
    getCurrentSquad(supabase, userId),
    getSquadMembers(supabase, others.map(({ id }) => id)),
  ])
  return [...(current ? [current] : []), ...others.map((squad) => ({ ...squad, members: members.get(squad.id) ?? [] }))]
}

/** Read active members and their handles under the existing co-member RLS policies. */
async function getSquadMembers(supabase: SupabaseClient, groupIds: string[]) {
  const result = new Map<string, SquadMember[]>()
  if (groupIds.length === 0) return result

  const { data: members, error: membersError } = await supabase
    .from("group_members")
    .select("group_id, user_id, role")
    .in("group_id", groupIds)
    .eq("status", "active")
    .order("joined_at")
  fail("members", membersError)
  const userIds = [...new Set((members ?? []).map((member) => member.user_id as string))]
  if (userIds.length === 0) return result

  const { data: profiles, error: profilesError } = await supabase.from("profiles").select("user_id, handle").in("user_id", userIds)
  fail("profiles", profilesError)
  const handleOf = new Map((profiles ?? []).map((profile) => [profile.user_id as string, profile.handle as string]))

  for (const member of members ?? []) {
    const groupId = member.group_id as string
    const userId = member.user_id as string
    const roster = result.get(groupId) ?? []
    roster.push({ userId, handle: handleOf.get(userId) ?? "Member", role: member.role as SquadMember["role"] })
    result.set(groupId, roster)
  }
  return result
}

import type { SupabaseClient } from "@supabase/supabase-js"

import type { Squad } from "@/features/squads/queries"
import type { FeedEvent } from "@/lib/feed/format"

/** The squad's latest 50 events, read as the signed-in member (RLS: members of that squad only). */
export async function getSquadFeed(supabase: SupabaseClient, squad: Squad, myUserId: string): Promise<FeedEvent[]> {
  const { data, error } = await supabase
    .from("activity_events")
    .select("id, type, actor_id, payload, created_at")
    .eq("group_id", squad.id)
    .order("created_at", { ascending: false })
    .limit(50)
  if (error) throw new Error(`Feed: ${error.message}`) // never show a failed read as "no activity"
  const nameOf = new Map(squad.members.map((m) => [m.userId, m.handle]))
  return (data ?? []).map((row) => ({
    id: row.id as string,
    type: row.type as FeedEvent["type"],
    actorName: nameOf.get(row.actor_id as string) ?? "A former member",
    isMe: row.actor_id === myUserId,
    payload: (row.payload ?? {}) as Record<string, unknown>,
    createdAt: row.created_at as string,
  }))
}

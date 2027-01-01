import type { SupabaseClient } from "@supabase/supabase-js"
import { cache } from "react"

import { batches } from "@/lib/util/batches"

/**
 * How many unread notifications the member has from this squad: the one on the Friends screen, so the tab's number, the
 * New markers and "Mark read" are about the same activity (T-113). RLS: their own, from squads they're still in. Exact, no cap.
 */
export const getUnreadCount = cache(async (supabase: SupabaseClient, squadId: string): Promise<number> => {
  const { count, error } = await supabase
    .from("notifications")
    .select("id, activity_events!inner(group_id)", { count: "exact", head: true })
    .eq("activity_events.group_id", squadId)
    .is("read_at", null)
  if (error) throw new Error(`Notifications: ${error.message}`)
  return count ?? 0
})

/**
 * Which of these events (the ones on screen) the member hasn't read yet. Asked for exactly those events, so the
 * answer is right however many unread notifications exist elsewhere (review 18 R3).
 */
export async function getUnreadEventIds(supabase: SupabaseClient, eventIds: string[]): Promise<Set<string>> {
  const results = await Promise.all(batches(eventIds).map((ids) => supabase.from("notifications").select("event_id").is("read_at", null).in("event_id", ids)))
  for (const { error } of results) if (error) throw new Error(`Notifications: ${error.message}`)
  return new Set(results.flatMap(({ data }) => (data ?? []).map((n) => n.event_id as string)))
}

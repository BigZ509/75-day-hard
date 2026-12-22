import type { SupabaseClient } from "@supabase/supabase-js"
import { cache } from "react"

/** How many unread notifications the member has (RLS: their own, from squads they're still in). Exact, no cap. */
export const getUnreadCount = cache(async (supabase: SupabaseClient): Promise<number> => {
  const { count, error } = await supabase.from("notifications").select("id", { count: "exact", head: true }).is("read_at", null)
  if (error) throw new Error(`Notifications: ${error.message}`)
  return count ?? 0
})

/**
 * Which of these events (the ones on screen) the member hasn't read yet. Asked for exactly those events, so the
 * answer is right however many unread notifications exist elsewhere (review 18 R3).
 */
export async function getUnreadEventIds(supabase: SupabaseClient, eventIds: string[]): Promise<Set<string>> {
  if (eventIds.length === 0) return new Set()
  const { data, error } = await supabase.from("notifications").select("event_id").is("read_at", null).in("event_id", eventIds)
  if (error) throw new Error(`Notifications: ${error.message}`)
  return new Set((data ?? []).map((n) => n.event_id as string))
}

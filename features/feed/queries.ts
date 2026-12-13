import type { SupabaseClient } from "@supabase/supabase-js"

import type { Squad } from "@/features/squads/queries"
import type { FeedEvent } from "@/lib/feed/format"

/** The squad's latest 50 events, read as the signed-in member (RLS: members of that squad only). */
export async function getSquadFeed(supabase: SupabaseClient, squad: Squad, myUserId: string): Promise<FeedEvent[]> {
  const { data, error } = await supabase
    .from("activity_events")
    .select("id, type, actor_id, payload, event_key, created_at")
    .eq("group_id", squad.id)
    .order("created_at", { ascending: false })
    .limit(50)
  if (error) throw new Error(`Feed: ${error.message}`) // never show a failed read as "no activity"
  const nameOf = new Map(squad.members.map((m) => [m.userId, m.handle]))
  const photoUrls = await sharedPhotoLinks(supabase, data ?? [])
  return (data ?? []).map((row) => ({
    id: row.id as string,
    type: row.type as FeedEvent["type"],
    actorName: nameOf.get(row.actor_id as string) ?? "A former member",
    isMe: row.actor_id !== null && row.actor_id === myUserId,
    payload: (row.payload ?? {}) as Record<string, unknown>,
    createdAt: row.created_at as string,
    photoUrl: photoUrls.get(row.id as string),
    missed:
      row.type === "day_missed"
        ? ((row.payload as { members?: { user_id: string; slots: string[] }[] }).members ?? []).map((m) => ({
            name: nameOf.get(m.user_id) ?? "A former member",
            isMe: m.user_id === myUserId,
            slots: m.slots ?? [],
          }))
        : undefined,
  }))
}

/**
 * Photo links for shared photo proof in these events: /api/photo, which re-checks access on every request (review R1/R2).
 * Listed only when proof_photos RLS shows the row to this viewer, so private photos never get a link.
 */
async function sharedPhotoLinks(supabase: SupabaseClient, rows: Record<string, unknown>[]): Promise<Map<string, string>> {
  const taskOf = new Map<string, string>()
  for (const row of rows) {
    const payload = (row.payload ?? {}) as Record<string, unknown>
    if (row.type === "task_completed" && payload.photo && payload.shared) {
      taskOf.set(String(row.id), String(row.event_key ?? "").replace("task_completed:", ""))
    }
  }
  const links = new Map<string, string>()
  if (taskOf.size === 0) return links
  const { data: photos } = await supabase.from("proof_photos").select("daily_task_id, object_path").in("daily_task_id", [...taskOf.values()])
  const pathOf = new Map((photos ?? []).map((p) => [p.daily_task_id as string, p.object_path as string]))
  for (const [eventId, taskId] of taskOf) {
    const path = pathOf.get(taskId)
    if (path) links.set(eventId, `/api/photo?path=${encodeURIComponent(path)}`)
  }
  return links
}

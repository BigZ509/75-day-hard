import type { SupabaseClient } from "@supabase/supabase-js"

import { getEventPhotos } from "@/features/feed/photos"
import type { Squad } from "@/features/squads/queries"
import { todayInZone } from "@/lib/challenge/day"
import type { FeedEvent } from "@/lib/feed/format"
import { rowsWanted, wholeDaysEnd, type HowFar } from "@/lib/feed/group"

export interface FeedPage {
  events: FeedEvent[]
  hasMore: boolean
}

/** Events shown at first, and added by each "Show older activity" (then rounded up to whole days). */
export const FEED_STEP = 60
const READ_SIZE = 200
/** A finished task's event_key is this and the task's id. */
const TASK_KEY = "task_completed:"

/** The squad's newest events, in whole days, read as the signed-in member (RLS: their squads only). */
export async function getSquadFeed(supabase: SupabaseClient, squad: Squad, myUserId: string, { limit = FEED_STEP, past = null, timeZone }: Partial<HowFar> & { timeZone: string }): Promise<FeedPage> {
  const { rows, hasMore } = await readWholeDays(supabase, squad.id, { limit, past }, timeZone)
  return { events: await toFeedEvents(supabase, squad, myUserId, rows), hasMore }
}

/**
 * One continuous read from the newest event down, in steps by (created_at, id). Re-reading from the top each time,
 * instead of appending pages in the browser, is what keeps live updates from ever skipping or repeating an event.
 */
async function readWholeDays(supabase: SupabaseClient, groupId: string, far: HowFar, timeZone: string) {
  const rows: Record<string, unknown>[] = []
  for (;;) {
    let query = supabase
      .from("activity_events")
      .select("id, type, actor_id, challenge_id, payload, event_key, created_at")
      .eq("group_id", groupId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(READ_SIZE)
    const last = rows.at(-1)
    if (last) query = query.or(`created_at.lt."${last.created_at}",and(created_at.eq."${last.created_at}",id.lt.${last.id})`)
    const { data, error } = await query
    if (error) throw new Error(`Feed: ${error.message}`) // never show a failed read as "no activity"
    rows.push(...(data ?? []))
    const wanted = rowsWanted(rows.map((row) => row.created_at as string), far)
    const end = wholeDaysEnd(rows, wanted, (row) => todayInZone(timeZone, new Date(row.created_at as string)))
    if (end !== null) return { rows: rows.slice(0, end), hasMore: true }
    if ((data ?? []).length < READ_SIZE) return { rows, hasMore: false }
  }
}

async function toFeedEvents(supabase: SupabaseClient, squad: Squad, myUserId: string, rows: Record<string, unknown>[]): Promise<FeedEvent[]> {
  const nameOf = new Map(squad.members.map((m) => [m.userId, m.handle]))
  const taskOf = new Map(rows.filter((row) => String(row.event_key).startsWith(TASK_KEY)).map((row) => [row.id as string, String(row.event_key).slice(TASK_KEY.length)]))
  const photos = await getEventPhotos(supabase, squad, myUserId, taskOf)
  return rows.map((row) => ({
    id: row.id as string,
    type: row.type as FeedEvent["type"],
    actorId: row.actor_id as string | null,
    actorName: nameOf.get(row.actor_id as string) ?? "A former member",
    isMe: row.actor_id !== null && row.actor_id === myUserId,
    payload: publicPayload(row.payload),
    createdAt: row.created_at as string,
    photo: photos.get(row.id as string),
    ...(row.type === "day_missed" ? { closed: closedDay(row, rows, myUserId) } : {}),
  }))
}

/**
 * What a closed day may say (T-113): how many had a perfect day, and the viewer's own misses. The stored event lists every
 * member's misses, so this keeps the others' from ever leaving the server. The perfect days of a closing are posted at
 * the same instant as it, so whole days always contain them.
 */
function closedDay(row: Record<string, unknown>, rows: Record<string, unknown>[], myUserId: string): FeedEvent["closed"] {
  const { day, members = [] } = row.payload as { day: number; members?: { user_id: string; slots: string[] | null }[] }
  const perfect = rows.filter((r) => r.type === "perfect_day" && r.challenge_id === row.challenge_id && (r.payload as { day: number }).day === day).length
  return { perfect, members: perfect + members.length, mySlots: members.find((m) => m.user_id === myUserId)?.slots ?? [] }
}

/**
 * The event also records that a photo was added and whether it was shared then, which would give a private photo away, and
 * who missed what on a closed day.
 */
function publicPayload(payload: unknown): Record<string, unknown> {
  const shown = { ...(payload as Record<string, unknown> | null) }
  delete shown.photo
  delete shown.shared
  delete shown.members
  return shown
}

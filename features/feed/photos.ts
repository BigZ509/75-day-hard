import type { SupabaseClient } from "@supabase/supabase-js"

import type { Squad } from "@/features/squads/queries"
import { rowsWanted } from "@/lib/feed/group"
import type { TaskPhoto } from "@/lib/feed/photos"
import { batches } from "@/lib/util/batches"

/** Photos shown at first, and added by each "Show older photos": six rows of three. */
export const PHOTO_STEP = 18
const READ_SIZE = 500

interface PhotoRow {
  object_path: string
  user_id: string
  shared: boolean
  created_at: string
  daily_tasks: { id: string; slot_id: string; day_index: number }
}

/** Photos of finished tasks. Check-in photos are never among them, not even the viewer's own. */
const taskPhotos = (supabase: SupabaseClient) =>
  supabase
    .from("proof_photos")
    .select("object_path, user_id, shared, created_at, daily_tasks!inner(id, slot_id, day_index)")
    .eq("kind", "task")
    .eq("daily_tasks.status", "completed")

/**
 * What the squad sees: the choice as it is now, not as the feed event recorded it (T-110). Every squad screen reads its
 * photos through this. Row security already hides what a member may not see, but it does let authors read their own
 * private photos, so the rule is stated in full here.
 */
const sharedPhotos = (supabase: SupabaseClient) => taskPhotos(supabase).eq("shared", true)

function toTaskPhoto(row: PhotoRow, squad: Squad, myUserId: string, eventId: string | null): TaskPhoto {
  const isMe = row.user_id === myUserId
  return {
    id: row.object_path,
    userId: row.user_id,
    name: squad.members.find((m) => m.userId === row.user_id)?.handle ?? "A former member",
    isMe,
    slotId: row.daily_tasks.slot_id,
    day: row.daily_tasks.day_index,
    createdAt: row.created_at,
    eventId,
    ...(isMe ? { mine: { taskId: row.daily_tasks.id, shared: row.shared } } : {}),
  }
}

// Never show a failed read as "no photos": to the author it would look as if their photo weren't shared.
function rowsOf({ data, error }: { data: PhotoRow[] | null; error: { message: string } | null }): PhotoRow[] {
  if (error) throw new Error(`Photos: ${error.message}`)
  return data ?? []
}

/**
 * The squad's newest shared task photos, by people who are in the squad now, read as the signed-in member. Each database
 * read continues after the last photo of the one before, not at a row number: a photo that arrives or is unshared in
 * between would move the numbers, and one photo would show twice or not at all.
 */
export async function getSquadPhotos(supabase: SupabaseClient, squad: Squad, challengeId: string, myUserId: string, limit = PHOTO_STEP, past: string | null = null): Promise<{ photos: TaskPhoto[]; hasMore: boolean }> {
  const rows: PhotoRow[] = []
  let wanted = limit
  while (rows.length <= wanted) {
    let query = sharedPhotos(supabase)
      .eq("challenge_id", challengeId)
      .in("user_id", squad.members.map((m) => m.userId))
      .order("created_at", { ascending: false })
      .order("object_path")
      .limit(READ_SIZE)
    const last = rows.at(-1)
    if (last) query = query.or(`created_at.lt."${last.created_at}",and(created_at.eq."${last.created_at}",object_path.gt."${last.object_path}")`)
    const read = rowsOf(await query.overrideTypes<PhotoRow[], { merge: false }>())
    rows.push(...read)
    wanted = rowsWanted(rows.map((row) => row.created_at), { limit, past })
    if (read.length < READ_SIZE) break
  }
  const shown = rows.slice(0, wanted)
  const eventOf = await completionEvents(supabase, squad.id, shown.map((row) => row.daily_tasks.id))
  return { photos: shown.map((row) => toTaskPhoto(row, squad, myUserId, eventOf.get(row.daily_tasks.id) ?? null)), hasMore: rows.length > wanted }
}

/** Shared photos of these feed events, by event id. `taskOf` maps each event to its task. */
export async function getEventPhotos(supabase: SupabaseClient, squad: Squad, myUserId: string, taskOf: ReadonlyMap<string, string>): Promise<Map<string, TaskPhoto>> {
  const eventOf = new Map([...taskOf].map(([eventId, taskId]) => [taskId, eventId]))
  const reads = await Promise.all(batches([...eventOf.keys()]).map((ids) => sharedPhotos(supabase).in("daily_task_id", ids).overrideTypes<PhotoRow[], { merge: false }>()))
  return new Map(
    reads.flatMap(rowsOf).map((row) => {
      const eventId = eventOf.get(row.daily_tasks.id)!
      return [eventId, toTaskPhoto(row, squad, myUserId, eventId)]
    })
  )
}

/** One challenge day's shared photos by current members, by task id. */
export async function getDayPhotos(supabase: SupabaseClient, squad: Squad, challengeId: string, myUserId: string, day: number): Promise<Map<string, TaskPhoto>> {
  const rows = rowsOf(
    await sharedPhotos(supabase)
      .eq("challenge_id", challengeId)
      .eq("daily_tasks.day_index", day)
      .in("user_id", squad.members.map((m) => m.userId))
      .overrideTypes<PhotoRow[], { merge: false }>()
  )
  const eventOf = await completionEvents(supabase, squad.id, rows.map((row) => row.daily_tasks.id))
  return new Map(rows.map((row) => [row.daily_tasks.id, toTaskPhoto(row, squad, myUserId, eventOf.get(row.daily_tasks.id) ?? null)]))
}

/**
 * The viewer's own photos of these tasks, private ones too, by task id: for Today and Journey, where an author can open a
 * photo they stopped sharing and share it again. Never for a screen that shows other people's tasks.
 */
export async function getOwnPhotos(supabase: SupabaseClient, squad: Squad, myUserId: string, taskIds: string[]): Promise<Map<string, TaskPhoto>> {
  const [reads, eventOf] = await Promise.all([
    Promise.all(batches(taskIds).map((ids) => taskPhotos(supabase).eq("user_id", myUserId).in("daily_task_id", ids).overrideTypes<PhotoRow[], { merge: false }>())),
    completionEvents(supabase, squad.id, taskIds),
  ])
  return new Map(reads.flatMap(rowsOf).map((row) => [row.daily_tasks.id, toTaskPhoto(row, squad, myUserId, eventOf.get(row.daily_tasks.id) ?? null)]))
}

/** Task id to its feed event, where the reactions and comments live. */
async function completionEvents(supabase: SupabaseClient, groupId: string, taskIds: string[]): Promise<Map<string, string>> {
  const results = await Promise.all(
    batches(taskIds).map((ids) => supabase.from("activity_events").select("id, event_key").eq("group_id", groupId).in("event_key", ids.map((id) => `task_completed:${id}`)))
  )
  for (const { error } of results) if (error) throw new Error(`Photos: ${error.message}`)
  return new Map(results.flatMap(({ data }) => (data ?? []).map((e) => [(e.event_key as string).replace("task_completed:", ""), e.id as string])))
}

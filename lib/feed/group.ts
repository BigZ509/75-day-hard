import { todayInZone } from "@/lib/challenge/day"
import type { FeedEvent } from "@/lib/feed/format"

/** One card of the feed: a single event, or everything one person finished on one day. `id` is stable across refreshes. */
export type FeedEntry = { kind: "event"; id: string; event: FeedEvent } | { kind: "tasks"; id: string; tasks: FeedEvent[]; xp: number }

/** Newest first. When a closing posts several events at the same instant, "day closed" goes below the good news. */
function byNewest(a: FeedEvent, b: FeedEvent): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
  const quiet = Number(a.type === "day_missed") - Number(b.type === "day_missed")
  return quiet || Number(b.payload.day ?? 0) - Number(a.payload.day ?? 0)
}

/**
 * Groups finished tasks per person and per day in the squad's zone (T-107). A group sits where its latest task was;
 * every other event keeps its own card. Grouped by member id, because two people can share a name.
 */
export function groupFeed(events: FeedEvent[], timeZone: string): FeedEntry[] {
  const entries: FeedEntry[] = []
  const groups = new Map<string, Extract<FeedEntry, { kind: "tasks" }>>()
  for (const event of [...events].sort(byNewest)) {
    if (event.type !== "task_completed" || !event.actorId) {
      entries.push({ kind: "event", id: event.id, event })
      continue
    }
    const id = `${event.actorId}:${todayInZone(timeZone, new Date(event.createdAt))}`
    let group = groups.get(id)
    if (!group) {
      group = { kind: "tasks", id, tasks: [], xp: 0 }
      groups.set(id, group)
      entries.push(group)
    }
    group.tasks.push(event)
    group.xp += Number(event.payload.xp ?? 0)
  }
  return entries
}

/** A card is unread if anything in it is. */
export function unreadEntries(entries: FeedEntry[], unreadEvents: ReadonlySet<string>): Set<string> {
  const eventsOf = (entry: FeedEntry) => (entry.kind === "tasks" ? entry.tasks : [entry.event])
  return new Set(entries.filter((entry) => eventsOf(entry).some((event) => unreadEvents.has(event.id))).map((entry) => entry.id))
}

/**
 * Where to cut rows (newest first) so that at least `limit` are kept and no day is split: a split day would show a
 * person's tasks in two halves, each with the wrong count. Null when the day may go on past the rows read so far.
 */
export function wholeDaysEnd<T>(rows: T[], limit: number, dayOf: (row: T) => string): number | null {
  for (let i = Math.max(limit, 1); i < rows.length; i++) if (dayOf(rows[i]) !== dayOf(rows[i - 1])) return i
  return null
}

/** How far back a list reads: everything since `past`, which was already on screen, and at least `limit` older items. */
export interface HowFar {
  limit: number
  /** ISO time of the oldest item that was on screen, or null to start at the newest */
  past: string | null
}

type Params = Record<"past" | "older", string | string[] | undefined>

/**
 * Reads how far back an address goes. "Show older" continues from the oldest item on screen (`?past=<time>`), so every tap
 * shows something new, however long the list is and whatever arrives meanwhile. `?older=N`, N steps, is how links looked
 * before T-113; they still open the same place. Anything else starts at the newest.
 */
export function howFar(params: Partial<Params>, step: number): HowFar {
  const [past, older] = [params.past, params.older].map((value) => (Array.isArray(value) ? value[0] : value))
  if (past && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(past) && !Number.isNaN(Date.parse(past))) return { limit: step, past }
  return { limit: step * (older && /^\d{1,4}$/.test(older) ? Number(older) + 1 : 1), past: null }
}

/** How many of these rows (newest first) to show. More than there are means: read on. */
export function rowsWanted(times: string[], { limit, past }: HowFar): number {
  if (!past) return limit
  const from = Date.parse(past) // whole milliseconds, so rows at the very same time always count as shown
  const older = times.findIndex((time) => Date.parse(time) < from)
  return (older === -1 ? times.length : older) + limit
}

/** The address that goes one step past the oldest item on screen. */
export const olderHref = (path: string, oldest: string): string => `${path}?past=${new Date(oldest).toISOString()}`

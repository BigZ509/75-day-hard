import { addDays } from "@/lib/challenge/day"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import type { TaskPhoto } from "@/lib/feed/photos"

export interface FeedEvent {
  id: string
  type: "task_completed" | "member_joined" | "goals_approved" | "perfect_day" | "day_missed" | "milestone_reached"
  /** Who did it; absent for squad-wide events. For grouping only, never shown */
  actorId?: string | null
  actorName: string
  isMe: boolean
  payload: Record<string, unknown>
  createdAt: string
  /** The task's photo, only while it is shared with the squad (D-026) */
  photo?: TaskPhoto
  /** day_missed only: how the squad did, and what the viewer missed. Never who else missed something (T-113) */
  closed?: { perfect: number; members: number; mySlots: string[] }
}

/**
 * One feed line: who did what. Safe by construction: events only ever carry the slot and XP (stage D design).
 * `now` decides whether a perfect day's streak is still provisional (review 07 R2).
 */
export function describeEvent(event: FeedEvent, now: Date = new Date()): { text: string; detail?: string; note?: string } {
  const who = event.isMe ? "You" : event.actorName
  switch (event.type) {
    case "task_completed": {
      const slot = String(event.payload.slot_id ?? "")
      return { text: `${who} completed ${SLOT_LABELS[slot]?.title ?? "a task"}`, detail: `+${Number(event.payload.xp ?? 0)} XP` }
    }
    case "member_joined":
      return { text: event.payload.created_squad ? `${who} started the squad` : `${who} joined the squad` }
    case "goals_approved":
      return {
        text: event.isMe ? "Your goals were approved" : `${event.actorName}'s goals were approved`,
        detail: `from week ${Number(event.payload.effective_week ?? 1)}`,
      }
    case "perfect_day": {
      const streak = Number(event.payload.streak ?? 1)
      // Posted when the day closed; that day becomes final 24 hours later (D-027). Until then it can still change.
      const provisional = now.getTime() - new Date(event.createdAt).getTime() < 24 * 60 * 60 * 1000
      return {
        text: `${who} had a perfect day`,
        detail: `Day ${Number(event.payload.day ?? 0)}${streak > 1 ? ` · ${streak}-day streak` : ""}${provisional ? " · provisional" : ""}`,
      }
    }
    case "milestone_reached":
      // The day only: check-in answers are private to their author (D-026 spirit, CHALLENGE_RULES.md).
      return { text: `${who} reached the day ${Number(event.payload.day ?? 0)} milestone` }
    case "day_missed": {
      const { perfect = 0, members = 0, mySlots = [] } = event.closed ?? {}
      return {
        text: `Day ${Number(event.payload.day ?? 0)} closed`,
        detail: perfect > 0 ? `${perfect} of ${members} had a perfect day` : undefined,
        note: mySlots.length > 0 ? `You didn't get to ${taskNames(mySlots)}. Each day is a fresh start.` : undefined,
      }
    }
  }
}

/** "Reading", "Reading and Workout", "Career, Reading and Workout"; a whole day is just "your tasks". */
function taskNames(slots: string[]): string {
  if (slots.length >= Object.keys(SLOT_LABELS).length) return "your tasks"
  const titles = slots.map((slot) => SLOT_LABELS[slot]?.title ?? "a task")
  return titles.length > 1 ? `${titles.slice(0, -1).join(", ")} and ${titles.at(-1)}` : titles[0]
}

/** "9:41 AM" for today, "Yesterday" or "Dec 10" otherwise, in the squad's time zone (fixed locale: same on server and phone). */
export function formatEventTime(iso: string, timeZone: string, now: Date = new Date()): string {
  const day = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(d)
  const at = new Date(iso)
  if (day(at) === day(now)) return new Intl.DateTimeFormat("en-US", { timeZone, hour: "numeric", minute: "2-digit" }).format(at)
  // The previous CALENDAR day in the squad's zone; "now minus 24 hours" is wrong across DST changes (final review R4).
  if (day(at) === addDays(day(now), -1)) return "Yesterday"
  return new Intl.DateTimeFormat("en-US", { timeZone, month: "short", day: "numeric" }).format(at)
}

/**
 * Splits the feed (newest first) into "New" and "Earlier" for one divider: everything down to the oldest unread event
 * is New, so the order never changes and no event is dropped. Your own events in between have no notification; they
 * stay in place, without an unread dot.
 */
export function splitAtLastUnread<T extends { id: string }>(events: T[], unread: ReadonlySet<string>): { recent: T[]; earlier: T[] } {
  const end = events.findLastIndex((event) => unread.has(event.id)) + 1
  return { recent: events.slice(0, end), earlier: events.slice(end) }
}

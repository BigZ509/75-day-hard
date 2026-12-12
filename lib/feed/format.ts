import { addDays } from "@/lib/challenge/day"
import { SLOT_LABELS } from "@/lib/challenge/slots"

export interface FeedEvent {
  id: string
  type: "task_completed" | "member_joined" | "goals_approved"
  actorName: string
  isMe: boolean
  payload: Record<string, unknown>
  createdAt: string
}

/** One feed line: who did what. Safe by construction: events only ever carry the slot and XP (stage D design). */
export function describeEvent(event: FeedEvent): { text: string; detail?: string } {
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
  }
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

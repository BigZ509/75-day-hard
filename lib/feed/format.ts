import { addDays } from "@/lib/challenge/day"
import { SLOT_LABELS } from "@/lib/challenge/slots"

export interface FeedEvent {
  id: string
  type: "task_completed" | "member_joined" | "goals_approved" | "perfect_day" | "day_missed" | "milestone_reached"
  actorName: string
  isMe: boolean
  payload: Record<string, unknown>
  createdAt: string
  /** /api/photo link to the shared photo, when the viewer may see it (D-026); checked again on every request */
  photoUrl?: string
  /** day_missed only: who missed which categories, with names resolved for the viewer (no evidence, no XP) */
  missed?: { name: string; isMe: boolean; slots: string[] }[]
}

/**
 * One feed line: who did what. Safe by construction: events only ever carry the slot and XP (stage D design).
 * `now` decides whether a perfect day's streak is still provisional (review 07 R2).
 */
export function describeEvent(event: FeedEvent, now: Date = new Date()): { text: string; detail?: string } {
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
      const lines = (event.missed ?? []).map((m) => {
        const titles = m.slots.map((s) => SLOT_LABELS[s]?.title ?? "a task")
        const what = titles.length >= 8 ? "every task" : titles.join(", ")
        return `${m.isMe ? "You" : m.name} missed ${what}`
      })
      return { text: `Day ${Number(event.payload.day ?? 0)} closed`, detail: lines.join(" · ") || undefined }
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

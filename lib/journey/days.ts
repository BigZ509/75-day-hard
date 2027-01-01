import type { DateKey } from "@/lib/challenge/day"
import { SLOTS } from "@/lib/challenge/slots"
import type { CalendarDay } from "@/lib/journey/calendar"

/** One of the member's own tasks on a closed day: what a frame needs, and nothing they typed. */
export interface DayFrame {
  taskId: string
  slotId: string
  xp: number
  done: boolean
  /** Challenge-local minute of acceptance, the same as Today */
  minute: number | null
  /** Their own photo, shared or not. A storage path, so each view picks a size with photoUrl(path, size) */
  photo: { path: string; shared: boolean } | null
}

export interface JourneyDay {
  day: number
  date: DateKey
  status: CalendarDay["status"]
  /** One of the eight check-in days */
  milestone: boolean
  checkedIn: boolean
  /** Fixed slot order. Empty unless the day is closed: only a closed day opens */
  frames: DayFrame[]
}

const SLOT_ORDER = new Map(SLOTS.map((slot, i) => [slot.id, i]))
const place = (frame: DayFrame) => SLOT_ORDER.get(frame.slotId) ?? SLOTS.length

/**
 * The 75 days with their frames. A day counts as closed only through the member's own result (`calendar`), which the
 * database gives to nobody else, so tasks without such a result never become frames.
 */
export function journeyDays(calendar: CalendarDay[], tasks: (DayFrame & { day: number })[], checkedInDays: number[]): JourneyDay[] {
  const checkedIn = new Set(checkedInDays)
  const byDay = new Map<number, DayFrame[]>()
  for (const { day, ...frame } of tasks) byDay.set(day, [...(byDay.get(day) ?? []), frame])
  return calendar.map(({ day, date, status, milestone }) => ({
    day,
    date,
    status,
    milestone,
    checkedIn: checkedIn.has(day),
    frames: status === "perfect" || status === "missed" ? (byDay.get(day) ?? []).sort((a, b) => place(a) - place(b) || a.slotId.localeCompare(b.slotId)) : [],
  }))
}

/**
 * The one frame that stands for a day in the grid: its first photo in slot order (a workout before a step screenshot),
 * otherwise one of the finished tasks, a different one each day. Always taking the last would paint every day without
 * photos in the same evening blue. Null when nothing was finished.
 */
export function coverOf({ day, frames }: Pick<JourneyDay, "day" | "frames">): DayFrame | null {
  const done = frames.filter((f) => f.done)
  return done.find((f) => f.photo) ?? done[day % done.length] ?? null
}

/** The day sheet's line: "All 8 done, 100 XP", "5 of 8 done, 55 XP". A day with nothing finished gets no zeros. */
export function daySummary(frames: DayFrame[]): string {
  const done = frames.filter((f) => f.done)
  if (done.length === 0) return "No tasks finished"
  const xp = done.reduce((sum, f) => sum + f.xp, 0)
  return `${done.length === frames.length ? `All ${done.length}` : `${done.length} of ${frames.length}`} done, ${xp} XP`
}

const STATUS_TEXT: Record<JourneyDay["status"], string> = { perfect: "perfect day", missed: "missed", today: "today", upcoming: "upcoming", none: "no result" }

/** A grid cell's name: "Day 5, perfect day, check-in day". A day that was partly done says how far it got. */
export function dayLabel({ day, status, milestone, frames }: JourneyDay): string {
  const done = frames.filter((f) => f.done).length
  const result = status === "missed" && done > 0 ? `${done} of ${frames.length} done` : STATUS_TEXT[status]
  return `Day ${day}, ${result}${milestone ? ", check-in day" : ""}`
}

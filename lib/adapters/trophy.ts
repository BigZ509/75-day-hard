import { addDays, isDateKey, type DateKey } from "@/lib/challenge/day"
import type { Slot } from "@/lib/challenge/slots"

/**
 * Adapters from LOCKED75 data to Trophy component props. Trophy components are presentational: they display
 * whatever numbers they're given, so these functions must only ever be fed server-approved data (T04+) or
 * clearly labeled mock data (T01). They never decide scores.
 */

/** Trophy's StreakPeriod shape (components/ui/streak-calendar.tsx). Keys must be "YYYY-MM-DD". */
export interface StreakPeriodProp {
  periodStart: string
  periodEnd: string
}

/** One period per perfect day; sorted, de-duplicated, and validated so the calendar never gets a bad key. */
export function toStreakPeriods(days: DateKey[]): StreakPeriodProp[] {
  const unique = Array.from(new Set(days))
  for (const day of unique) {
    if (!isDateKey(day)) throw new Error(`Invalid date key: ${day}`)
  }
  return unique.sort().map((day) => ({ periodStart: day, periodEnd: day }))
}

/**
 * Consecutive perfect days ending yesterday, plus today if today is already perfect. A day still in progress
 * doesn't break the streak until it closes (the server decides closure in T07).
 */
export function currentStreak(perfectDays: DateKey[], today: DateKey): number {
  const set = new Set(perfectDays)
  let cursor = set.has(today) ? today : addDays(today, -1)
  let count = 0
  while (set.has(cursor)) {
    count += 1
    cursor = addDays(cursor, -1)
  }
  return count
}

/**
 * True while any day of the current streak isn't final yet: today (still running) or a day closed less than 24 hours
 * ago (D-027). The streak can still change until then, so the app labels it provisional (review 06 R2).
 */
export function streakIsProvisional(perfectDays: DateKey[], today: DateKey, finalDays: DateKey[]): boolean {
  const perfect = new Set(perfectDays)
  const final = new Set(finalDays)
  let cursor = perfect.has(today) ? today : addDays(today, -1)
  while (perfect.has(cursor)) {
    if (!final.has(cursor)) return true
    cursor = addDays(cursor, -1)
  }
  return false
}

export interface DailyProgress {
  completed: number
  total: number
  xp: number
  maxXp: number
}

/** Display totals for today. Unknown slot ids are ignored rather than counted. */
export function dailyProgress(slots: Slot[], completedIds: string[]): DailyProgress {
  const done = new Set(completedIds)
  const completedSlots = slots.filter((slot) => done.has(slot.id))
  return {
    completed: completedSlots.length,
    total: slots.length,
    xp: completedSlots.reduce((sum, slot) => sum + slot.xp, 0),
    maxXp: slots.reduce((sum, slot) => sum + slot.xp, 0),
  }
}

/** Fixed locale so the server render and the phone render always print the same digits (no hydration mismatch). */
const xpFormat = new Intl.NumberFormat("en-US")
export function formatXp(value: number): string {
  return xpFormat.format(value)
}

/** Trophy's UserMilestone shape (components/ui/milestone-card.tsx), with the fields LOCKED75 fills. */
export interface CheckInMilestone {
  id: string
  /** Challenge day of the check-in (1-75) */
  day: number
  name: string
  description: string
  trigger: "metric"
  achievedAt: string | null
}

/**
 * One Trophy milestone per check-in day. A milestone counts only when its check-in was submitted (not when the
 * day merely passes): CHALLENGE_RULES.md allows a check-in to be missed. achievedAt is the check-in's calendar day.
 */
export function toCheckInMilestones(
  milestoneDays: number[],
  labels: Record<number, string>,
  checkedInDays: number[],
  startDate: DateKey
): CheckInMilestone[] {
  const done = new Set(checkedInDays)
  return [...milestoneDays]
    .sort((a, b) => a - b)
    .map((day) => ({
      id: `check-in-day-${day}`,
      day,
      name: `Day ${day}: ${labels[day] ?? "Check-in"}`,
      description: `Check-in on day ${day}`,
      trigger: "metric" as const,
      achievedAt: done.has(day) ? addDays(startDate, day - 1) : null,
    }))
}

/**
 * The next check-in still open: today's or a later one. A missed check-in whose day has passed is not "next";
 * missing one is allowed and doesn't block later ones (CHALLENGE_RULES.md). Null when none are left.
 */
export function nextCheckIn(milestones: CheckInMilestone[], currentDay: number): CheckInMilestone | null {
  return milestones.find((m) => m.achievedAt === null && m.day >= currentDay) ?? null
}

export interface CheckInRow {
  day: number
  /** "Today", "Tomorrow" or "In 3 days" */
  when: string
  isToday: boolean
}

/**
 * Today's next check-in row (D-042), or null once the first check-in is done (the milestone card takes over) or when
 * none are left.
 */
export function checkInRow(milestones: CheckInMilestone[], currentDay: number): CheckInRow | null {
  if (milestones.some((m) => m.achievedAt !== null)) return null
  const next = nextCheckIn(milestones, currentDay)
  if (!next) return null
  const days = next.day - currentDay
  return { day: next.day, when: days === 0 ? "Today" : days === 1 ? "Tomorrow" : `In ${days} days`, isToday: days === 0 }
}

/**
 * What Today's milestone card lists: every submitted check-in plus the next open one. Missed check-ins are left out
 * here (the full list is Journey's, T09), but they never hide later earned ones (review T-101 R2).
 */
export function todayMilestones(milestones: CheckInMilestone[], currentDay: number): CheckInMilestone[] {
  const next = nextCheckIn(milestones, currentDay)
  return milestones.filter((m) => m.achievedAt !== null || m === next)
}

/** Fixed locale and UTC so the server and the phone print the same date (Trophy's default uses the device's). */
const shortDate = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" })
export function formatShortDate(isoDate: string): string {
  return shortDate.format(new Date(isoDate))
}

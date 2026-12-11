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

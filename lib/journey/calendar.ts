import { addDays, type DateKey } from "@/lib/challenge/day"

/**
 * One cell of the 75-day Journey calendar (kit T09).
 * - perfect / missed: the day closed, with that result (D-027)
 * - today: the day in progress
 * - upcoming: not reached yet
 * - none: passed without a result (before your goals counted, or closing in the few minutes after midnight)
 */
export type DayStatus = "perfect" | "missed" | "today" | "upcoming" | "none"

export interface CalendarDay {
  day: number
  date: DateKey
  status: DayStatus
  milestone: boolean
}

export function buildCalendar(
  startDate: DateKey,
  currentDay: number,
  results: { day: number; perfect: boolean }[],
  milestoneDays: number[],
  durationDays = 75
): CalendarDay[] {
  const resultOf = new Map(results.map((r) => [r.day, r.perfect]))
  const milestones = new Set(milestoneDays)
  return Array.from({ length: durationDays }, (_, i) => {
    const day = i + 1
    const result = resultOf.get(day)
    const status: DayStatus =
      result !== undefined ? (result ? "perfect" : "missed") : day === currentDay ? "today" : day > currentDay ? "upcoming" : "none"
    return { day, date: addDays(startDate, i), status, milestone: milestones.has(day) }
  })
}

/** The longest run of consecutive perfect days (by challenge day number). */
export function longestStreak(perfectDays: number[]): number {
  const days = [...new Set(perfectDays)].sort((a, b) => a - b)
  let best = 0
  let run = 0
  for (let i = 0; i < days.length; i++) {
    run = i > 0 && days[i] === days[i - 1] + 1 ? run + 1 : 1
    best = Math.max(best, run)
  }
  return best
}

/**
 * Week math for personal roadmaps. Week 1 starts on the roadmap's start date (not on a Monday), so a roadmap
 * started mid-week still has whole 7-day weeks. Built on the date-key helpers so time zones can't shift a day.
 */

import { addDays, daysBetween, type DateKey } from "@/lib/challenge/day"

/** Number of weeks covering start..end inclusive; a partial last week still counts as a week. */
export function weekCount(start: DateKey, end: DateKey): number {
  return Math.ceil((daysBetween(start, end) + 1) / 7)
}

/** The days of a 1-based week: week 1 is start..start+6. */
export function weekRange(start: DateKey, week: number): { from: DateKey; to: DateKey } {
  const from = addDays(start, 7 * (week - 1))
  return { from, to: addDays(from, 6) }
}

/** The 1-based week containing `today`, or null when today is outside start..end. */
export function currentWeek(start: DateKey, end: DateKey, today: DateKey): number | null {
  const offset = daysBetween(start, today)
  if (offset < 0 || daysBetween(today, end) < 0) return null
  return Math.floor(offset / 7) + 1
}

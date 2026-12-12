/**
 * Challenge calendar math on date keys ("YYYY-MM-DD" in the group's time zone).
 *
 * Why strings instead of Date objects: a date key names a calendar day, not an instant. Doing the arithmetic in
 * UTC on those keys means the phone's own time zone and daylight-saving changes can't shift a day. The server
 * stays the authority for real cutoffs (docs/product/docs/ARCHITECTURE.md, "Scheduled jobs"); this module only
 * powers display.
 */

export type DateKey = string

const DATE_KEY = /^\d{4}-\d{2}-\d{2}$/
const DAY_MS = 86_400_000

export function isDateKey(value: string): value is DateKey {
  if (!DATE_KEY.test(value)) return false
  const [y, m, d] = value.split("-").map(Number)
  const date = new Date(Date.UTC(y, m - 1, d))
  // Rejects impossible days such as 2026-02-30, which Date.UTC would silently roll over.
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d
}

function toUtcMs(key: DateKey): number {
  if (!isDateKey(key)) throw new Error(`Invalid date key: ${key}`)
  const [y, m, d] = key.split("-").map(Number)
  return Date.UTC(y, m - 1, d)
}

export function addDays(key: DateKey, days: number): DateKey {
  return new Date(toUtcMs(key) + days * DAY_MS).toISOString().slice(0, 10)
}

export function daysBetween(from: DateKey, to: DateKey): number {
  return Math.round((toUtcMs(to) - toUtcMs(from)) / DAY_MS)
}

export interface ChallengeDayInfo {
  status: "not-started" | "active" | "finished"
  /** 1..durationDays while active; null before the start; durationDays once finished */
  day: number | null
  /** Share of the calendar that has started, 0-100 (elapsed days, not completion) */
  elapsedPercent: number
}

/** Day 1 is the start date itself; there are no new days after `durationDays` (CHALLENGE_RULES.md, Lifecycle). */
export function challengeDay(startDate: DateKey, today: DateKey, durationDays: number): ChallengeDayInfo {
  const offset = daysBetween(startDate, today)
  if (offset < 0) return { status: "not-started", day: null, elapsedPercent: 0 }
  if (offset >= durationDays) return { status: "finished", day: durationDays, elapsedPercent: 100 }
  const day = offset + 1
  return { status: "active", day, elapsedPercent: Math.round((day / durationDays) * 100) }
}

/** Builds a local Date for a key, at midday so no time zone can move it to a neighbouring day. */
export function dateKeyToLocalDate(key: DateKey): Date {
  if (!isDateKey(key)) throw new Error(`Invalid date key: ${key}`)
  const [y, m, d] = key.split("-").map(Number)
  return new Date(y, m - 1, d, 12)
}

/**
 * Today's date key in an IANA time zone, from the given instant (the server's clock). Used for display and redirects;
 * the database decides the authoritative day for scoring with the same rule.
 */
export function todayInZone(timeZone: string, now: Date = new Date()): DateKey {
  // en-CA formats as YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone, year: "numeric", month: "2-digit", day: "2-digit" }).format(now)
}

/** Week 1 is days 1-7, week 2 days 8-14, ... (same rule as the database's private.week_of_day). */
export function weekOfDay(day: number): number {
  return Math.floor((day - 1) / 7) + 1
}

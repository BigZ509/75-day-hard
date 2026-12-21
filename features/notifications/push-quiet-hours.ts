import { validatePushTimezone } from "./push-validation"

function parseTime(value: string): number {
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) throw new Error("invalid_quiet_hours")
  const [hours, minutes] = value.split(":").map(Number)
  return hours * 60 + minutes
}
function localMinute(date: Date, zone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: zone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(date)
  const get = (type: string) => Number(parts.find(part => part.type === type)?.value)
  return get("hour") * 60 + get("minute")
}
export function isQuietHours(now: Date, zone: string, start: string | null, end: string | null): boolean {
  validatePushTimezone(zone)
  if ((start === null) !== (end === null)) throw new Error("invalid_quiet_hours")
  if (start === null || end === null) return false
  const from = parseTime(start), to = parseTime(end)
  if (from === to) return false
  const minute = localMinute(now, zone)
  return from < to ? minute >= from && minute < to : minute >= from || minute < to
}
export function nextAllowedPushAt(now: Date, zone: string, start: string | null, end: string | null): Date | null {
  validatePushTimezone(zone)
  if ((start === null) !== (end === null)) throw new Error("invalid_quiet_hours")
  if (start === null || end === null || start === end) return null
  parseTime(start); parseTime(end)
  const candidate = new Date(Math.floor(now.getTime() / 60_000) * 60_000 + 60_000)
  for (let i = 0; i <= 36 * 60; i++, candidate.setTime(candidate.getTime() + 60_000)) {
    if (!isQuietHours(candidate, zone, start, end)) return new Date(candidate)
  }
  throw new Error("quiet_hours_search_exhausted")
}

/**
 * Turns the two time fields into what the database stores: both null (no quiet hours) or both "HH:MM". A cleared
 * field arrives as "" from <input type="time">; one cleared field without the other is an error, never half-saved.
 */
export function normalizeQuietHours(start: string | null | undefined, end: string | null | undefined): { start: string | null; end: string | null } {
  const clean = (value: string | null | undefined) => {
    const trimmed = value?.trim() ?? ""
    return trimmed === "" ? null : trimmed.replace(/^(\d\d:\d\d):00$/, "$1")
  }
  const [from, to] = [clean(start), clean(end)]
  if ((from === null) !== (to === null)) throw new Error("invalid_quiet_hours")
  if (from !== null && to !== null) { parseTime(from); parseTime(to) }
  return { start: from, end: to }
}

/** "HH:MM–HH:MM" for quiet hours that apply, or null: unset, cleared, or equal start and end (a zero-length window). */
export function quietHoursLabel(start: string | null | undefined, end: string | null | undefined): string | null {
  const [from, to] = [start?.slice(0, 5) || "", end?.slice(0, 5) || ""]
  return from && to && from !== to ? `${from}–${to}` : null
}

/** True only when saving the draft would change which quiet hours apply; the time zone matters only while they are on. */
export function quietHoursUnsaved(
  saved: { start: string | null; end: string | null; timezone: string | null },
  draft: { start: string; end: string; timezone: string },
): boolean {
  // One cleared field can't be saved (it is rejected, never half-stored), so it always differs from what is stored.
  if (!draft.start !== !draft.end) return true
  const draftLabel = quietHoursLabel(draft.start, draft.end)
  return quietHoursLabel(saved.start, saved.end) !== draftLabel || (draftLabel !== null && saved.timezone !== draft.timezone)
}

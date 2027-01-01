import { isDateKey, type DateKey } from "@/lib/challenge/day"
import { TIME_ZONES } from "@/lib/challenge/timezones"

/** Fixed locale and UTC: a date key names a calendar day, so the device's own time zone must never move it. */
const startDay = new Intl.DateTimeFormat("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })

/** "Eastern time" for a zone the app offers; any other IANA name is shown whole, with every underscore as a space. */
function zoneName(timeZone: string): string {
  const known = TIME_ZONES.find((zone) => zone.id === timeZone)
  if (!known) return timeZone.replaceAll("_", " ")
  const name = known.label.split(" (")[0]
  return name === "UTC" ? name : `${name} time`
}

/** The challenge's first day, readable: "Started Sun, Dec 13 · Eastern time" ("Starts …" while it's still ahead). */
export function formatChallengeStart(startDate: DateKey, timeZone: string, today: DateKey | null): string {
  if (!isDateKey(startDate)) throw new Error(`Invalid date key: ${startDate}`)
  const verb = today !== null && today < startDate ? "Starts" : "Started"
  return `${verb} ${startDay.format(new Date(`${startDate}T00:00:00Z`))} · ${zoneName(timeZone)}`
}

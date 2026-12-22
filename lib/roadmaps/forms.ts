/**
 * Validation for the roadmap forms (create/edit details, add milestone, add/edit task). Pure functions over the raw
 * form strings, so the server action stays a thin "validate, then write" step. The database checks the same limits
 * again; this only gives the user a readable message first.
 */

import { daysBetween, isDateKey, type DateKey } from "@/lib/challenge/day"
import { TIME_ZONES } from "@/lib/challenge/timezones"
import { isHttpLink, parseRoadmapImport, ROADMAP_LIMITS as L, type RoadmapImport } from "@/lib/roadmaps/import"
import { ROADMAP_STARTERS } from "@/lib/roadmaps/starters"

export type FormResult<T> = { ok: true; value: T } | { ok: false; error: string }
type Fields = Record<string, string | undefined>

export interface RoadmapDetails {
  name: string
  description: string | null
  start_date: DateKey
  end_date: DateKey
  time_zone: string
}

export interface MilestoneFields {
  title: string
  week: number | null
  notes: string | null
}

export interface TaskFields {
  title: string
  notes: string | null
  criteria: string | null
  links: string[]
  due_date: DateKey | null
  estimated_minutes: number | null
  optional: boolean
}

const fail = (error: string) => ({ ok: false, error }) as const
const text = (value: string | undefined) => (value ?? "").trim()
const orNull = (value: string) => (value === "" ? null : value)

/** A whole number in min..max, null for an empty field, or undefined when it isn't one. */
function wholeNumber(value: string, min: number, max: number): number | null | undefined {
  if (value === "") return null
  if (!/^\d+$/.test(value)) return undefined
  const n = Number(value)
  return n >= min && n <= max ? n : undefined
}

export function isValidIanaTimeZone(zone: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(zone)) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone })
    return true
  } catch {
    return false
  }
}

export function parseRoadmapDetails(f: Fields): FormResult<RoadmapDetails> {
  const name = text(f.name)
  const description = text(f.description)
  const start = text(f.start_date)
  const end = text(f.end_date)
  const zone = text(f.time_zone)
  if (name === "" || name.length > L.nameMax) return fail(`Give the roadmap a name (up to ${L.nameMax} characters).`)
  if (description.length > L.descriptionMax) return fail(`Keep the description under ${L.descriptionMax} characters.`)
  if (!isDateKey(start) || !isDateKey(end)) return fail("Choose a start date and an end date.")
  if (end < start) return fail("The end date can't be before the start date.")
  // Same longest span as an import, so a hand-made roadmap can't outgrow what the app can show.
  if (daysBetween(start, end) + 1 > L.durationDaysMax) return fail(`A roadmap can run at most ${L.durationDaysMax} days.`)
  if (!TIME_ZONES.some((z) => z.id === zone) && !isValidIanaTimeZone(zone)) return fail("Choose a valid time zone.")
  return { ok: true, value: { name, description: orNull(description), start_date: start, end_date: end, time_zone: zone } }
}

export function parseRoadmapStarter(f: Fields): FormResult<{ doc: RoadmapImport; start_date: DateKey; time_zone: string }> {
  const starter = ROADMAP_STARTERS.find(({ id }) => id === f.starter)
  if (!starter) return fail("Choose a starter roadmap.")

  const start = text(f.start_date)
  if (!isDateKey(start)) return fail("Choose a valid start date.")

  const zone = text(f.time_zone)
  // A phone can report an IANA zone outside the challenge setup list. The import RPC checks PostgreSQL's zone list.
  if (!isValidIanaTimeZone(zone)) return fail("Choose a valid time zone.")

  const parsed = parseRoadmapImport(JSON.stringify(starter.doc))
  if (!parsed.ok) return fail("This starter roadmap is unavailable.")
  return { ok: true, value: { doc: parsed.doc, start_date: start, time_zone: zone } }
}

/** `maxWeek` is the roadmap's last week (weekCount), so a milestone can't sit outside its date range. */
export function parseMilestoneFields(f: Fields, maxWeek: number): FormResult<MilestoneFields> {
  const title = text(f.title)
  const notes = text(f.notes)
  const week = wholeNumber(text(f.week), 1, maxWeek)
  if (title === "" || title.length > L.milestoneTitleMax) return fail(`Give the milestone a title (up to ${L.milestoneTitleMax} characters).`)
  if (week === undefined) return fail(`Week must be a number from 1 to ${maxWeek}, or empty.`)
  if (notes.length > L.milestoneNotesMax) return fail(`Keep the notes under ${L.milestoneNotesMax} characters.`)
  return { ok: true, value: { title, week, notes: orNull(notes) } }
}

/** Links come one per line; `optional` is a checkbox ("on" when ticked). */
export function parseTaskFields(f: Fields): FormResult<TaskFields> {
  const title = text(f.title)
  const notes = text(f.notes)
  const criteria = text(f.criteria)
  const links = text(f.links).split("\n").map((l) => l.trim()).filter((l) => l !== "")
  const due = text(f.due_date)
  const minutes = wholeNumber(text(f.estimated_minutes), L.estimatedMinutesMin, L.estimatedMinutesMax)
  if (title === "" || title.length > L.taskTitleMax) return fail(`Give the task a title (up to ${L.taskTitleMax} characters).`)
  if (notes.length > L.taskNotesMax) return fail(`Keep the notes under ${L.taskNotesMax} characters.`)
  if (criteria.length > L.criteriaMax) return fail(`Keep "done when" under ${L.criteriaMax} characters.`)
  if (links.length > L.linksPerTaskMax) return fail(`Add at most ${L.linksPerTaskMax} links.`)
  if (links.some((l) => !isHttpLink(l) || l.length > L.linkMax)) return fail("Links must start with http:// or https://.")
  if (due !== "" && !isDateKey(due)) return fail("Choose a valid due date, or leave it empty.")
  if (minutes === undefined) return fail(`Minutes must be a whole number from 1 to ${L.estimatedMinutesMax}, or empty.`)
  return {
    ok: true,
    value: { title, notes: orNull(notes), criteria: orNull(criteria), links, due_date: orNull(due), estimated_minutes: minutes, optional: f.optional === "on" },
  }
}

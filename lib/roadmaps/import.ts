/**
 * Parses and validates a roadmap import (schema version 1 JSON, pasted or uploaded by a user) and normalizes it
 * into the snake_case shape the SQL function import_roadmap(p_doc, p_start, p_time_zone) expects.
 *
 * Why validate here when the database enforces the same limits: the database rejects a bad import as one opaque
 * error, while this module can tell the user exactly which field to fix (e.g. `milestones[3].tasks[1].dayOffset`).
 * Error paths use the input's own key names, because that is the file the user has open.
 */

import { addDays, type DateKey } from "@/lib/challenge/day"

export interface RoadmapImportTask {
  title: string
  notes: string | null
  criteria: string | null
  links: string[]
  day_offset: number | null
  estimated_minutes: number | null
  optional: boolean
}

export interface RoadmapImportMilestone {
  title: string
  notes: string | null
  /** null only for the appended "Preparation" milestone, which has no place on the calendar. */
  start_offset: number | null
  tasks: RoadmapImportTask[]
}

export interface RoadmapImport {
  name: string
  description: string | null
  duration_days: number
  milestones: RoadmapImportMilestone[]
}

export type RoadmapImportResult = { ok: true; doc: RoadmapImport } | { ok: false; errors: string[] }

/** Single source for the roadmap limits; the database checks the same numbers. */
export const ROADMAP_LIMITS = {
  schemaVersion: 1,
  durationDaysMin: 1,
  durationDaysMax: 730,
  nameMax: 80,
  descriptionMax: 1000,
  milestonesMin: 1,
  milestonesMax: 104, // includes the appended Preparation milestone
  milestoneTitleMax: 120,
  milestoneNotesMax: 2000,
  taskTitleMax: 200,
  taskNotesMax: 4000,
  criteriaMax: 1000,
  tasksPerMilestoneMax: 100,
  totalTasksMax: 1000,
  estimatedMinutesMin: 1,
  estimatedMinutesMax: 1440,
  linksPerTaskMax: 10,
  linkMax: 2000,
} as const

/** Title of the milestone that collects the document's `preparation` items. */
export const PREPARATION_TITLE = "Preparation"

// Enough to show the user a useful batch of problems without flooding the screen on a badly broken file.
const MAX_ERRORS = 10

/**
 * True when the link uses http:// or https://. Anything else (javascript:, data:, ftp:, a bare path) is refused
 * because a stored link is later rendered as a clickable href.
 */
export function isHttpLink(value: string): boolean {
  return /^https?:\/\//i.test(value)
}

/** The last day of a roadmap that runs `durationDays` days starting on (and including) `start`. */
export function importEndDate(start: DateKey, durationDays: number): DateKey {
  return addDays(start, durationDays - 1)
}

/** The calendar day of a 0-based day offset: offset 0 is the start date itself. */
export function dueDate(start: DateKey, offset: number): DateKey {
  return addDays(start, offset)
}

/** Thrown internally once MAX_ERRORS is reached, to stop walking a document that is clearly wrong. */
class TooManyErrors extends Error {}

class ErrorList {
  readonly messages: string[] = []

  add(message: string): void {
    this.messages.push(message)
    if (this.messages.length >= MAX_ERRORS) throw new TooManyErrors()
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

/** A required string, trimmed, 1..max characters. Returns "" (after recording an error) when invalid. */
function requiredText(value: unknown, path: string, max: number, errors: ErrorList): string {
  if (typeof value !== "string") {
    errors.add(`${path} is required and must be text`)
    return ""
  }
  const text = value.trim()
  if (text.length === 0) errors.add(`${path} must not be empty`)
  else if (text.length > max) errors.add(`${path} must be at most ${max} characters`)
  return text
}

/** An optional string, trimmed; missing, null or empty all become null. */
function optionalText(value: unknown, path: string, max: number, errors: ErrorList): string | null {
  if (value === undefined || value === null) return null
  if (typeof value !== "string") {
    errors.add(`${path} must be text`)
    return null
  }
  const text = value.trim()
  if (text.length === 0) return null
  if (text.length > max) {
    errors.add(`${path} must be at most ${max} characters`)
    return null
  }
  return text
}

/**
 * A whole number in min..max. `max` is null when the upper bound is unknown (durationDays itself was invalid);
 * then only the lower bound is checked, so the user still sees their other mistakes.
 */
function integerIn(value: unknown, path: string, min: number, max: number | null, errors: ErrorList): number | null {
  if (typeof value !== "number" || !Number.isInteger(value)) {
    errors.add(`${path} must be a whole number`)
    return null
  }
  if (value < min || (max !== null && value > max)) {
    errors.add(max === null ? `${path} must be at least ${min}` : `${path} must be between ${min} and ${max}`)
    return null
  }
  return value
}

/** Optional list of http(s) links. Blank entries are dropped, like other empty optional values. */
function parseLinks(value: unknown, path: string, errors: ErrorList): string[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) {
    errors.add(`${path} must be a list`)
    return []
  }
  if (value.length > ROADMAP_LIMITS.linksPerTaskMax) {
    errors.add(`${path} must have at most ${ROADMAP_LIMITS.linksPerTaskMax} links`)
    return []
  }
  const links: string[] = []
  value.forEach((item, i) => {
    const link = optionalText(item, `${path}[${i}]`, ROADMAP_LIMITS.linkMax, errors)
    if (link === null) return
    if (!isHttpLink(link)) errors.add(`${path}[${i}] must start with http:// or https://`)
    else links.push(link)
  })
  return links
}

/** Context shared by every milestone: the last valid day offset, or null when durationDays is invalid. */
interface Bounds {
  maxOffset: number | null
}

const EMPTY_TASK: RoadmapImportTask = {
  title: "",
  notes: null,
  criteria: null,
  links: [],
  day_offset: null,
  estimated_minutes: null,
  optional: false,
}

function parseTask(value: unknown, path: string, bounds: Bounds, errors: ErrorList): RoadmapImportTask {
  if (!isPlainObject(value)) {
    errors.add(`${path} must be an object`)
    return { ...EMPTY_TASK, links: [] }
  }
  const { taskTitleMax, taskNotesMax, criteriaMax, estimatedMinutesMin, estimatedMinutesMax } = ROADMAP_LIMITS

  let optional = false
  if (value.optional !== undefined && value.optional !== null) {
    if (typeof value.optional === "boolean") optional = value.optional
    else errors.add(`${path}.optional must be true or false`)
  }

  return {
    title: requiredText(value.title, `${path}.title`, taskTitleMax, errors),
    notes: optionalText(value.notes, `${path}.notes`, taskNotesMax, errors),
    criteria: optionalText(value.definitionOfDone, `${path}.definitionOfDone`, criteriaMax, errors),
    links: parseLinks(value.resourceUrls, `${path}.resourceUrls`, errors),
    day_offset:
      value.dayOffset === undefined || value.dayOffset === null
        ? null
        : integerIn(value.dayOffset, `${path}.dayOffset`, 0, bounds.maxOffset, errors),
    estimated_minutes:
      value.estimatedMinutes === undefined || value.estimatedMinutes === null
        ? null
        : integerIn(value.estimatedMinutes, `${path}.estimatedMinutes`, estimatedMinutesMin, estimatedMinutesMax, errors),
    optional,
  }
}

/** Checks a milestone's task list; a missing list means the milestone has no tasks yet. */
function taskList(value: unknown, path: string, errors: ErrorList): unknown[] {
  if (value === undefined || value === null) return []
  if (!Array.isArray(value)) {
    errors.add(`${path} must be a list`)
    return []
  }
  if (value.length > ROADMAP_LIMITS.tasksPerMilestoneMax) {
    errors.add(`${path} must have at most ${ROADMAP_LIMITS.tasksPerMilestoneMax} tasks`)
    return []
  }
  return value
}

function parseMilestone(value: unknown, path: string, bounds: Bounds, errors: ErrorList): RoadmapImportMilestone {
  if (!isPlainObject(value)) {
    errors.add(`${path} must be an object`)
    return { title: "", notes: null, start_offset: null, tasks: [] }
  }
  const title = requiredText(value.title, `${path}.title`, ROADMAP_LIMITS.milestoneTitleMax, errors)
  const start_offset = integerIn(value.startDayOffset, `${path}.startDayOffset`, 0, bounds.maxOffset, errors)
  const notes = optionalText(value.notes, `${path}.notes`, ROADMAP_LIMITS.milestoneNotesMax, errors)
  const tasks = taskList(value.tasks, `${path}.tasks`, errors).map((task, i) =>
    parseTask(task, `${path}.tasks[${i}]`, bounds, errors),
  )
  return { title, notes, start_offset, tasks }
}

/** Preparation items become optional, undated tasks of one extra milestone appended after the real ones. */
function parsePreparation(value: unknown, errors: ErrorList): RoadmapImportMilestone | null {
  const items = taskList(value, "preparation", errors)
  if (items.length === 0) return null
  const tasks = items.map((item, i): RoadmapImportTask => {
    const path = `preparation[${i}]`
    if (!isPlainObject(item)) {
      errors.add(`${path} must be an object`)
      return { ...EMPTY_TASK, links: [] }
    }
    return {
      ...EMPTY_TASK,
      title: requiredText(item.title, `${path}.title`, ROADMAP_LIMITS.taskTitleMax, errors),
      notes: optionalText(item.description, `${path}.description`, ROADMAP_LIMITS.taskNotesMax, errors),
      links: parseLinks(item.resourceUrls, `${path}.resourceUrls`, errors),
      optional: true,
    }
  })
  return { title: PREPARATION_TITLE, notes: null, start_offset: null, tasks }
}

function parseDocument(value: unknown, errors: ErrorList): RoadmapImport | null {
  if (!isPlainObject(value)) {
    errors.add("The roadmap must be a JSON object")
    return null
  }
  const limits = ROADMAP_LIMITS

  if (value.schemaVersion === undefined) errors.add(`schemaVersion is required and must be ${limits.schemaVersion}`)
  else if (value.schemaVersion !== limits.schemaVersion) errors.add(`schemaVersion must be ${limits.schemaVersion}`)

  const name = requiredText(value.title, "title", limits.nameMax, errors)
  const description = optionalText(value.description, "description", limits.descriptionMax, errors)
  const duration_days = integerIn(value.durationDays, "durationDays", limits.durationDaysMin, limits.durationDaysMax, errors)
  const bounds: Bounds = { maxOffset: duration_days === null ? null : duration_days - 1 }

  if (!Array.isArray(value.milestones)) {
    errors.add("milestones is required and must be a list")
    return null
  }
  const milestones = value.milestones.map((m, i) => parseMilestone(m, `milestones[${i}]`, bounds, errors))
  const preparation = parsePreparation(value.preparation, errors)
  if (preparation !== null) milestones.push(preparation)

  if (milestones.length < limits.milestonesMin || milestones.length > limits.milestonesMax) {
    errors.add(
      `milestones must have between ${limits.milestonesMin} and ${limits.milestonesMax} entries, including preparation`,
    )
  }
  const totalTasks = milestones.reduce((sum, m) => sum + m.tasks.length, 0)
  if (totalTasks > limits.totalTasksMax) {
    errors.add(`The roadmap must have at most ${limits.totalTasksMax} tasks in total, including preparation`)
  }

  if (duration_days === null) return null
  return { name, description, duration_days, milestones }
}

/**
 * Parses roadmap JSON (schema version 1). Strings are trimmed, empty optional fields become null and unknown keys
 * are ignored. On failure, returns up to MAX_ERRORS messages that each name the offending path.
 */
export function parseRoadmapImport(text: string): RoadmapImportResult {
  let raw: unknown
  try {
    raw = JSON.parse(text)
  } catch {
    return { ok: false, errors: ["Not valid JSON"] }
  }

  const errors = new ErrorList()
  let doc: RoadmapImport | null = null
  try {
    doc = parseDocument(raw, errors)
  } catch (error) {
    if (!(error instanceof TooManyErrors)) throw error
  }

  if (errors.messages.length > 0 || doc === null) return { ok: false, errors: errors.messages }
  return { ok: true, doc }
}

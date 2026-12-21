/**
 * Which roadmap tasks belong to a given day. Pure functions over date keys; the caller decides "today" with
 * todayInZone from lib/challenge/day.ts (reused rather than duplicated here), and the database stays the authority
 * for what is actually stored as done.
 *
 * Date keys are "YYYY-MM-DD", so comparing them as strings orders them by calendar day.
 */

import type { DateKey } from "@/lib/challenge/day"

export interface ScheduledTask {
  id: string
  /** null for undated tasks (e.g. preparation), which never appear on a particular day. */
  due_date: DateKey | null
  done: boolean
  optional: boolean
}

export type RoadmapPhase = "before" | "active" | "finished"

function byDueDate<T extends ScheduledTask>(a: T, b: T): number {
  // Callers filter out undated tasks first; Array.prototype.sort is stable, so equal dates keep their given order.
  const x = a.due_date ?? ""
  const y = b.due_date ?? ""
  return x < y ? -1 : x > y ? 1 : 0
}

/** Tasks due on `day`, done or not, in their given order. */
export function tasksDueOn<T extends ScheduledTask>(tasks: T[], day: DateKey): T[] {
  return tasks.filter((task) => task.due_date === day)
}

/** Required tasks still open from an earlier day, oldest first. Optional tasks never become overdue. */
export function overdueTasks<T extends ScheduledTask>(tasks: T[], today: DateKey): T[] {
  return tasks
    .filter((task) => !task.done && !task.optional && task.due_date !== null && task.due_date < today)
    .sort(byDueDate)
}

/** Open tasks due after today, soonest first, at most `limit` of them. */
export function upcomingTasks<T extends ScheduledTask>(tasks: T[], today: DateKey, limit: number): T[] {
  return tasks
    .filter((task) => !task.done && task.due_date !== null && task.due_date > today)
    .sort(byDueDate)
    .slice(0, limit)
}

/** A day with nothing due is a planned rest day, not a missed one. */
export function isRestDay(tasks: ScheduledTask[], day: DateKey): boolean {
  return tasksDueOn(tasks, day).length === 0
}

/** Where `today` falls relative to the roadmap's inclusive start..end range. */
export function phase(start: DateKey, end: DateKey, today: DateKey): RoadmapPhase {
  if (today < start) return "before"
  if (today > end) return "finished"
  return "active"
}

import { currentStreak, streakIsProvisional } from "@/lib/adapters/trophy"
import type { DateKey } from "@/lib/challenge/day"

export interface RunningStreak {
  length: number
  /** Some day of it isn't final yet: today, or one closed less than 24 hours ago (D-027) */
  provisional: boolean
}

/**
 * The streak that is running now, for Today and Journey alike (D-055). It comes from the member's own tasks, not from
 * closed results: today counts as soon as all of its tasks are done, and yesterday doesn't drop out between midnight and
 * the closing job. A day still in progress never breaks it.
 */
export function runningStreak({ tasks, finalDays, today }: { tasks: { date: DateKey; done: boolean }[]; finalDays: DateKey[]; today: DateKey }): RunningStreak {
  const complete = new Map<DateKey, boolean>()
  for (const task of tasks) complete.set(task.date, (complete.get(task.date) ?? true) && task.done)
  const perfectDays = [...complete].filter(([, all]) => all).map(([date]) => date)
  return { length: currentStreak(perfectDays, today), provisional: streakIsProvisional(perfectDays, today, finalDays) }
}

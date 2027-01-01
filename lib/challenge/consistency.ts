/** One closed day of the member's own (a daily_results row). Days before they joined have no row, so they never count. */
export interface ClosedDay {
  perfect: boolean
  done: number
}

/**
 * How it's going overall, so one missed day doesn't look like losing everything (T-106). Closed days only; provisional
 * ones count as they stand. Below half perfect, "2 of 17" would discourage, so it counts finished tasks instead.
 * Null when there is nothing good to say yet.
 */
export function consistencyText(closed: ClosedDay[]): string | null {
  const perfect = closed.filter((d) => d.perfect).length
  if (perfect > 0 && perfect * 2 >= closed.length) return `${perfect} of ${closed.length} perfect ${closed.length === 1 ? "day" : "days"}`
  const done = closed.reduce((sum, d) => sum + d.done, 0)
  return done > 0 ? `${done} ${done === 1 ? "task" : "tasks"} done so far` : null
}

/** The lines under Today's progress. With no streak after a closed day, it's one line that looks forward. */
export function todayNotes({ closed, streak, streakProvisional, taskCount }: { closed: ClosedDay[]; streak: number; streakProvisional: boolean; taskCount: number }): string[] {
  const consistency = consistencyText(closed)
  if (streak === 0) {
    if (taskCount === 0) return consistency ? [consistency] : []
    if (closed.length === 0) return [`Finish all ${taskCount} to start your streak.`]
    return [`${consistency ? `${consistency}. ` : ""}Finish today to start a new streak.`]
  }
  return [consistency, streakProvisional ? "Streak is provisional: each day becomes final 24 hours after it closes." : null].filter((line) => line !== null)
}

/** One task as Ranks needs it: whose, which day, its XP and whether it's done. Never what it was or its evidence. */
export interface RankTask {
  userId: string
  day: number
  xp: number
  done: boolean
}

/**
 * One small cell in a person's week.
 * - past: the day is over (`xp` may be 0)
 * - today: still running, so never perfect yet
 * - upcoming: not reached
 * - none: over, but the person had no tasks that day (before their goals counted)
 */
export interface RankDay {
  day: number
  xp: number
  status: "past" | "today" | "upcoming" | "none"
  /** Every task of a day that is over was done: the pencil tick */
  perfect: boolean
}

/** Each person's days for one week, in day order: seven, or five in week 11. `today` is the challenge day (76 after the end). */
export function weekDays(tasks: RankTask[], userIds: string[], firstDay: number, lastDay: number, today: number): Map<string, RankDay[]> {
  const key = (userId: string, day: number) => `${userId}:${day}`
  const byDay = new Map<string, { xp: number; open: boolean }>()
  for (const t of tasks) {
    const entry = byDay.get(key(t.userId, t.day)) ?? { xp: 0, open: false }
    if (t.done) entry.xp += t.xp
    else entry.open = true
    byDay.set(key(t.userId, t.day), entry)
  }
  const days = Array.from({ length: lastDay - firstDay + 1 }, (_, i) => firstDay + i)
  return new Map(
    userIds.map((userId) => [
      userId,
      days.map((day): RankDay => {
        const entry = byDay.get(key(userId, day))
        const status = day > today ? "upcoming" : day === today ? "today" : entry ? "past" : "none"
        return { day, xp: status === "upcoming" ? 0 : (entry?.xp ?? 0), status, perfect: status === "past" && entry !== undefined && !entry.open }
      }),
    ])
  )
}

/** What a screen reader hears for a cell: "Day 15, 100 XP, perfect day", "Day 18, today, 55 XP so far". */
export function rankDayLabel({ day, xp, status, perfect }: RankDay): string {
  if (status === "upcoming") return `Day ${day}, upcoming`
  if (status === "none") return `Day ${day}, no result`
  if (status === "today") return `Day ${day}, today, ${xp} XP so far`
  return `Day ${day}, ${xp} XP${perfect ? ", perfect day" : ""}`
}

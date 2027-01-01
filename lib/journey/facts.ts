import { zeroStreakLabel } from "@/lib/challenge/status"

export interface JourneyFacts {
  /** The headline: a running streak only. Null after a miss, so "0 days" never stands there large (criterion 47) */
  streak: string | null
  /** Small lines, in order. Zeros are left out, never announced */
  lines: string[]
}

/** Streak, longest streak and consistency as plain facts. */
export function journeyFacts(j: { day: number; currentStreak: number; streakProvisional: boolean; longestStreak: number; consistency: string | null }): JourneyFacts {
  const running = j.currentStreak > 0
  const lines = [
    running ? null : zeroStreakLabel(j.day),
    j.consistency,
    j.longestStreak > 0 ? `Longest streak ${j.longestStreak} ${j.longestStreak === 1 ? "day" : "days"}` : null,
    running && j.streakProvisional ? "Current streak is provisional: each day becomes final 24 hours after it closes." : null,
  ]
  return { streak: running ? `${j.currentStreak}-day streak` : null, lines: lines.filter((line) => line !== null) }
}

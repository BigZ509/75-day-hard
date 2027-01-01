import type { Standing } from "@/features/rankings/queries"

/** 1 -> "1st", 2 -> "2nd", 11 -> "11th", 23 -> "23rd". */
export function ordinal(n: number): string {
  const lastTwo = n % 100
  const suffix = lastTwo >= 11 && lastTwo <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th")
  return `${n}${suffix}`
}

/**
 * The member's own week for the Ranks summary card: their place and their XP, nothing about anyone else. It never
 * carries a gap to the leader, so nothing on the card rewards doing more than the targets (AGENTS.md guardrails).
 */
export function ownWeek(standings: Standing[], userId: string): { place: string; xp: number } | null {
  const mine = standings.find((s) => s.userId === userId)
  return mine ? { place: ordinal(mine.rank), xp: mine.xp } : null
}

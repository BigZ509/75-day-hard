import type { SupabaseClient } from "@supabase/supabase-js"

export interface Standing {
  userId: string
  name: string
  xp: number
  perfectDays: number
  rank: number
}

export interface WeekStandings {
  week: number
  currentWeek: number
  firstDay: number
  lastDay: number
  maxXp: number
  status: "provisional" | "final"
  standings: Standing[]
}

/**
 * One week's standings (totals only), computed by the database for squad members (get_standings, M2 stage C).
 * `week` null means the current week. Returns null before day 1 or for a week that hasn't started; any other failure
 * throws, so a failed read never looks like "nobody has points".
 */
export async function getWeekStandings(supabase: SupabaseClient, challengeId: string, week: number | null): Promise<WeekStandings | null> {
  const { data, error } = await supabase.rpc("get_standings", { p_challenge_id: challengeId, p_week: week })
  if (error) {
    if (error.message === "invalid_week") return null
    throw new Error(`Rankings: ${error.message}`)
  }
  const row = data as Record<string, unknown> & { standings: Record<string, unknown>[] }
  return {
    week: row.week as number,
    currentWeek: row.current_week as number,
    firstDay: row.first_day as number,
    lastDay: row.last_day as number,
    maxXp: row.max_xp as number,
    status: row.status as WeekStandings["status"],
    standings: row.standings.map((s) => ({
      userId: s.user_id as string,
      name: s.name as string,
      xp: s.xp as number,
      perfectDays: s.perfect_days as number,
      rank: s.rank as number,
    })),
  }
}

/** "?week=3" to a week number, or null (current week) for anything that isn't a whole number from 1 to 11. */
export function parseWeek(value: string | string[] | undefined): number | null {
  const text = Array.isArray(value) ? value[0] : value
  if (!text || !/^\d{1,2}$/.test(text)) return null
  const week = Number(text)
  return week >= 1 && week <= 11 ? week : null
}

/**
 * The podium's rows, or null when it can't be fair. Trophy's podium shows ONE person per place, so a tie in the top
 * three would silently drop someone (review 10 R1). Then there's no podium; the list below shows the shared ranks.
 */
export function podiumRows(standings: Standing[]): Standing[] | null {
  const top = standings.slice(0, 3)
  if (top.length === 0) return null
  const placesAreDistinct = top.every((s, i) => s.rank === i + 1)
  const nobodyElseShares = standings.slice(3).every((s) => s.rank > top.length)
  return placesAreDistinct && nobodyElseShares ? top : null
}

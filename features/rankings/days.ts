import type { SupabaseClient } from "@supabase/supabase-js"

import type { ChallengeSummary } from "@/features/challenge/queries"
import type { WeekStandings } from "@/features/rankings/queries"
import { daysBetween, todayInZone } from "@/lib/challenge/day"
import { allRows } from "@/lib/ranks/all-rows"
import { weekDays, type RankDay } from "@/lib/ranks/week"

/**
 * XP per day for everyone in one week's standings, read as the signed-in member. Squad members can already read each
 * other's checklists (daily_tasks), so this adds no access. The XP ledger and daily_results stay private to their
 * owner, and the weekly total always comes from get_standings, never from adding up these cells.
 */
export async function getWeekDays(supabase: SupabaseClient, challenge: ChallengeSummary, week: WeekStandings, now = new Date()): Promise<Map<string, RankDay[]>> {
  const userIds = week.standings.map((s) => s.userId)
  if (userIds.length === 0) return new Map()
  const rows = await allRows("Rankings", (from, to) =>
    supabase
      .from("daily_tasks")
      .select("user_id, day_index, xp, status")
      .eq("challenge_id", challenge.id)
      .gte("day_index", week.firstDay)
      .lte("day_index", week.lastDay)
      .in("user_id", userIds)
      .order("day_index")
      .order("user_id")
      .order("slot_id")
      .range(from, to)
  )
  const tasks = rows.map((r) => ({ userId: r.user_id as string, day: r.day_index as number, xp: r.xp as number, done: r.status === "completed" }))
  const today = daysBetween(challenge.startDate, todayInZone(challenge.timezone, now)) + 1
  return weekDays(tasks, userIds, week.firstDay, week.lastDay, today)
}

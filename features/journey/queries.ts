import type { SupabaseClient } from "@supabase/supabase-js"

import type { ChallengeSummary } from "@/features/challenge/queries"
import { challengeDay, type DateKey } from "@/lib/challenge/day"
import { MILESTONE_DAYS } from "@/lib/challenge/slots"
import { buildCalendar, currentStreakOf, longestStreak, type CalendarDay } from "@/lib/journey/calendar"

export interface JourneyContext {
  userId: string
  challenge: ChallengeSummary | null
  today: DateKey | null
  myApproved?: unknown
}

export interface SavedCheckIn {
  day: number
  accomplishments: string
  obstacle: string
  progress: string
  adjustment: string
  /** /api/photo link (author-only, checked on every request) or null */
  photoUrl: string | null
}

/** After day 75: the member's totals. Provisional until every one of their results is final (D-027). */
export interface Recap {
  totalXp: number
  perfectDays: number
  longestStreak: number
  checkIns: number
  final: boolean
}

export interface JourneyData {
  /** Current challenge day (1-75), 0 before the start, 76 after the end */
  day: number
  calendar: CalendarDay[]
  currentStreak: number
  /** Some day of the current streak isn't final yet */
  streakProvisional: boolean
  longestStreak: number
  perfectDays: number
  checkedInDays: number[]
  checkIns: SavedCheckIn[]
  recap: Recap | null
  /** Today is a milestone day and this member can check in (approved goals, not done yet) */
  canCheckInToday: boolean
}

/** The member's own Journey, read as them (RLS: own results and check-ins only). A failed read throws. */
export async function getJourneyData(supabase: SupabaseClient, ctx: JourneyContext): Promise<JourneyData | null> {
  if (!ctx.challenge || !ctx.today) return null
  const info = challengeDay(ctx.challenge.startDate, ctx.today, 75)
  const day = info.status === "not-started" ? 0 : info.status === "finished" ? 76 : info.day!
  const [results, checkins, ledger] = await Promise.all([
    supabase.from("daily_results").select("day_index, perfect, status").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    supabase
      .from("milestone_checkins")
      .select("day_index, accomplishments, obstacle, progress, adjustment, photo_path")
      .eq("challenge_id", ctx.challenge.id)
      .eq("user_id", ctx.userId)
      .order("day_index"),
    day > 75
      ? supabase.from("point_ledger").select("amount").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId)
      : Promise.resolve({ data: null, error: null }),
  ])
  for (const r of [results, checkins, ledger]) if (r.error) throw new Error(`Journey: ${r.error.message}`)
  const closed = (results.data ?? []).map((r) => ({ day: r.day_index as number, perfect: Boolean(r.perfect) }))
  const perfect = closed.filter((r) => r.perfect).map((r) => r.day)
  const checkIns: SavedCheckIn[] = (checkins.data ?? []).map((c) => ({
    day: c.day_index as number,
    accomplishments: c.accomplishments as string,
    obstacle: c.obstacle as string,
    progress: c.progress as string,
    adjustment: c.adjustment as string,
    photoUrl: c.photo_path ? `/api/photo?path=${encodeURIComponent(c.photo_path as string)}` : null,
  }))
  const checkedInDays = checkIns.map((c) => c.day)

  let canCheckInToday = false
  if (MILESTONE_DAYS.includes(day) && !checkedInDays.includes(day)) {
    if (ctx.myApproved !== undefined) {
      canCheckInToday = Boolean(ctx.myApproved)
    } else {
      const { data: approved, error: approvedError } = await supabase
        .from("commitments")
        .select("id")
        .eq("challenge_id", ctx.challenge.id)
        .eq("user_id", ctx.userId)
        .eq("status", "approved")
        .limit(1)
        .maybeSingle()
      if (approvedError) throw new Error(`Journey: ${approvedError.message}`)
      canCheckInToday = Boolean(approved)
    }
  }

  // Current streak: consecutive perfect closed days ending at the latest closed day (today isn't closed yet).
  const streak = currentStreakOf((results.data ?? []).map((r) => ({ day: r.day_index as number, perfect: Boolean(r.perfect), final: r.status === "final" })))

  return {
    day,
    calendar: buildCalendar(ctx.challenge.startDate, day, closed, MILESTONE_DAYS),
    currentStreak: streak.length,
    streakProvisional: streak.provisional,
    longestStreak: longestStreak(perfect),
    perfectDays: perfect.length,
    checkedInDays,
    checkIns,
    recap:
      day > 75
        ? {
            totalXp: (ledger.data ?? []).reduce((sum, row) => sum + (row.amount as number), 0),
            perfectDays: perfect.length,
            longestStreak: longestStreak(perfect),
            checkIns: checkIns.length,
            final: closed.some((r) => r.day === 75) && (results.data ?? []).every((r) => r.status === "final"),
          }
        : null,
    canCheckInToday,
  }
}

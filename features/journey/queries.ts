import type { SupabaseClient } from "@supabase/supabase-js"

import type { ChallengeSummary } from "@/features/challenge/queries"
import { consistencyText } from "@/lib/challenge/consistency"
import { addDays, challengeDay, type DateKey } from "@/lib/challenge/day"
import { MILESTONE_DAYS } from "@/lib/challenge/slots"
import { runningStreak } from "@/lib/challenge/streak"
import { buildCalendar, longestStreak, type CalendarDay } from "@/lib/journey/calendar"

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
  /** Their own closed days: 75 less the days before they joined, so a late joiner isn't counted down (T-113) */
  closedDays: number
  longestStreak: number
  checkIns: number
  /** Check-in days that fell within their own days: 2 of the 8 for someone who joined on day 60 (T-113) */
  checkInDays: number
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
  /** "15 of 17 perfect days" over their own closed days (T-106), or null before there is anything to count */
  consistency: string | null
  checkedInDays: number[]
  checkIns: SavedCheckIn[]
  recap: Recap | null
  /** Today is a milestone day and this member can check in (approved goals, not done yet) */
  canCheckInToday: boolean
}

/** One of the member's tasks, as far as the streak needs it */
export interface TaskDone {
  date: DateKey
  done: boolean
}

async function getTasksDone(supabase: SupabaseClient, challengeId: string, userId: string): Promise<TaskDone[]> {
  const { data, error } = await supabase.from("daily_tasks").select("day_date, status").eq("challenge_id", challengeId).eq("user_id", userId)
  if (error) throw new Error(`Journey: ${error.message}`)
  return (data ?? []).map((t) => ({ date: t.day_date as DateKey, done: t.status === "completed" }))
}

/**
 * The member's own Journey, read as them (RLS: own results and check-ins only). A failed read throws. A page that has
 * the member's tasks anyway passes them on, so they aren't read twice.
 */
export async function getJourneyData(supabase: SupabaseClient, ctx: JourneyContext, ownTasks?: Promise<TaskDone[]>): Promise<JourneyData | null> {
  if (!ctx.challenge || !ctx.today) return null
  const info = challengeDay(ctx.challenge.startDate, ctx.today, 75)
  const day = info.status === "not-started" ? 0 : info.status === "finished" ? 76 : info.day!
  const [results, checkins, tasks, ledger] = await Promise.all([
    supabase.from("daily_results").select("day_index, day_date, done, perfect, status").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    supabase
      .from("milestone_checkins")
      .select("day_index, accomplishments, obstacle, progress, adjustment, photo_path")
      .eq("challenge_id", ctx.challenge.id)
      .eq("user_id", ctx.userId)
      .order("day_index"),
    ownTasks ?? getTasksDone(supabase, ctx.challenge.id, ctx.userId),
    day > 75
      ? supabase.from("point_ledger").select("amount").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId)
      : Promise.resolve({ data: null, error: null }),
  ])
  for (const r of [results, checkins, ledger]) if (r.error) throw new Error(`Journey: ${r.error.message}`)
  const closed = (results.data ?? []).map((r) => ({ day: r.day_index as number, perfect: Boolean(r.perfect), done: r.done as number }))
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

  // The same streak as on Today. After day 75 it stays as it was on the last day.
  const streak = runningStreak({
    tasks,
    finalDays: (results.data ?? []).filter((r) => r.status === "final").map((r) => r.day_date as DateKey),
    today: day > 75 ? addDays(ctx.challenge.startDate, 75) : ctx.today,
  })
  // The longest one counts closed days, but a streak that includes today is never longer than the longest.
  const longest = Math.max(longestStreak(perfect), streak.length)

  return {
    day,
    calendar: buildCalendar(ctx.challenge.startDate, day, closed, MILESTONE_DAYS),
    currentStreak: streak.length,
    streakProvisional: streak.provisional,
    longestStreak: longest,
    perfectDays: perfect.length,
    consistency: consistencyText(closed),
    checkedInDays,
    checkIns,
    recap:
      day > 75
        ? {
            totalXp: (ledger.data ?? []).reduce((sum, row) => sum + (row.amount as number), 0),
            perfectDays: perfect.length,
            closedDays: closed.length,
            longestStreak: longest,
            checkIns: checkIns.length,
            // A check-in they did always counts, also one from before their first counted day.
            checkInDays: MILESTONE_DAYS.filter((d) => closed.some((r) => r.day <= d) || checkedInDays.includes(d)).length,
            final: closed.some((r) => r.day === 75) && (results.data ?? []).every((r) => r.status === "final"),
          }
        : null,
    canCheckInToday,
  }
}

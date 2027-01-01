import type { SupabaseClient } from "@supabase/supabase-js"

import type { ChallengeContext } from "@/features/challenge/queries"
import type { ClosedDay } from "@/lib/challenge/consistency"
import { weekOfDay, type DateKey } from "@/lib/challenge/day"
import { minuteOfDay } from "@/lib/challenge/light"
import { rollMembers } from "@/lib/challenge/roll"
import { runningStreak } from "@/lib/challenge/streak"

export interface TodayTask {
  id: string
  slotId: string
  track: "shared" | "personal"
  xp: number
  evidence: string[]
  target: string
  minutes: number | null
  locked: boolean
  done: boolean
  /** Minute of the day it was finished, on the challenge's clock; null while it's open */
  minute: number | null
  /** The member's own photo proof, private or shared */
  photo: { path: string; shared: boolean } | null
}

export interface TodayData {
  phase: "before" | "active" | "finished"
  day: number
  daysUntilStart: number
  tasks: TodayTask[]
  xpToday: number
  xpWeek: number
  xpTotal: number
  streak: number
  /** Some day of the streak isn't final yet (today, or closed less than 24 hours ago) */
  streakProvisional: boolean
  /** The member's own closed days, for their private consistency line (T-106) */
  closed: ClosedDay[]
  /** Milestone days this member has checked in on (own rows only) */
  checkedInDays: number[]
  /**
   * The squad's day together: how many tasks out of how many, and when each was finished (minute of the day, in order).
   * Null for a squad of one. No names: who did what is on Friends.
   */
  roll: { minutes: number[]; total: number } | null
}

/**
 * Today for the signed-in member: their tasks (created by the database on first request) with their own photos, XP from
 * their own ledger, and the squad's progress from its checklists. Everything comes from the server; nothing is computed
 * from what the browser says.
 */
export async function getTodayData(supabase: SupabaseClient, ctx: ChallengeContext): Promise<TodayData | null> {
  if (!ctx.challenge || !ctx.squad) return null
  // One authoritative day from the database, returned together with the tasks (final milestone review R1): the page
  // never mixes its own idea of "today" with the database's, even when a request crosses local midnight.
  const { data: snapshot, error } = await supabase.rpc("today_snapshot", { p_challenge_id: ctx.challenge.id })
  if (error || !snapshot) throw new Error(`today_snapshot: ${error?.message ?? "no data"}`)
  const { day, today, tasks: rows } = snapshot as { day: number; today: DateKey; tasks: Record<string, unknown>[] }
  const base = { day, daysUntilStart: Math.max(0, 1 - day), tasks: [], xpToday: 0, xpWeek: 0, xpTotal: 0, streak: 0, streakProvisional: false, closed: [], checkedInDays: [], roll: null }
  if (day < 1) return { ...base, phase: "before" }
  if (day > 75) return { ...base, phase: "finished" }

  const timeZone = ctx.challenge.timezone
  const myTasks = (rows ?? []).map((t) => ({
    id: t.id as string,
    slotId: t.slot_id as string,
    track: t.track as TodayTask["track"],
    xp: t.xp as number,
    evidence: t.evidence as string[],
    target: t.target as string,
    minutes: (t.minutes as number | null) ?? null,
    locked: Boolean(t.locked_reason),
    done: t.status === "completed",
    minute: t.completed_at ? minuteOfDay(t.completed_at as string, timeZone) : null,
  }))

  const [ledgerResult, daysResult, squadResult, closedResult, checkinResult, photoResult, goalsResult] = await Promise.all([
    supabase.from("point_ledger").select("day_index, amount").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    supabase.from("daily_tasks").select("day_date, status").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    supabase.from("daily_tasks").select("user_id, status, completed_at").eq("challenge_id", ctx.challenge.id).eq("day_index", day),
    supabase.from("daily_results").select("day_date, done, perfect, status").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    supabase.from("milestone_checkins").select("day_index").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    // Row security would also show a friend's shared photos; Today is about the member's own.
    supabase.from("proof_photos").select("daily_task_id, object_path, shared").eq("user_id", ctx.userId).eq("kind", "task").in("daily_task_id", myTasks.map((t) => t.id)),
    supabase.from("commitments").select("user_id, effective_week").eq("challenge_id", ctx.challenge.id).eq("status", "approved"),
  ])
  // A failed read must never look like zero progress (review T-102 R4): the page shows an error and a retry instead.
  for (const result of [ledgerResult, daysResult, squadResult, closedResult, checkinResult, photoResult, goalsResult]) if (result.error) throw new Error(`Today: ${result.error.message}`)
  const ledger = ledgerResult.data ?? []
  const myDays = daysResult.data ?? []
  const squadToday = squadResult.data ?? []
  const closedDays = closedResult.data ?? []
  const sum = (filter: (d: number) => boolean) => ledger.filter((r) => filter(r.day_index as number)).reduce((s, r) => s + (r.amount as number), 0)

  const streak = runningStreak({
    tasks: myDays.map((t) => ({ date: t.day_date as DateKey, done: t.status === "completed" })),
    finalDays: closedDays.filter((r) => r.status === "final").map((r) => r.day_date as DateKey),
    today,
  })

  const photoOf = new Map((photoResult.data ?? []).map((p) => [p.daily_task_id as string, { path: p.object_path as string, shared: Boolean(p.shared) }]))
  const tasks: TodayTask[] = myTasks.map((t) => ({ ...t, photo: photoOf.get(t.id) ?? null }))

  const week = weekOfDay(day)
  const goals = (goalsResult.data ?? []).map((c) => ({ userId: c.user_id as string, effectiveWeek: c.effective_week as number | null }))
  const counted = new Set(rollMembers(ctx.squad.members.map((m) => m.userId), goals, week))
  const minutes = squadToday
    .filter((t) => t.status === "completed" && t.completed_at && counted.has(t.user_id as string))
    .map((t) => minuteOfDay(t.completed_at as string, timeZone))
    .sort((a, b) => a - b)

  return {
    ...base,
    phase: "active",
    tasks,
    xpToday: sum((d) => d === day),
    xpWeek: sum((d) => weekOfDay(d) === week),
    xpTotal: sum(() => true),
    streak: streak.length,
    streakProvisional: streak.provisional,
    closed: closedDays.map((r) => ({ perfect: Boolean(r.perfect), done: r.done as number })),
    checkedInDays: (checkinResult.data ?? []).map((c) => c.day_index as number),
    roll: counted.size > 1 ? { minutes, total: counted.size * 8 } : null,
  }
}

import type { SupabaseClient } from "@supabase/supabase-js"

import type { ChallengeContext } from "@/features/challenge/queries"
import { currentStreak, streakIsProvisional } from "@/lib/adapters/trophy"
import { weekOfDay, type DateKey } from "@/lib/challenge/day"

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
  /** Milestone days this member has checked in on (own rows only) */
  checkedInDays: number[]
  friends: { name: string; completed: number; total: number }[]
}

/**
 * Today for the signed-in member: their tasks (created by the database on first request), XP from their own
 * ledger, and friends' progress from the squad's checklists. Everything comes from the server; nothing is computed
 * from what the browser says.
 */
export async function getTodayData(supabase: SupabaseClient, ctx: ChallengeContext): Promise<TodayData | null> {
  if (!ctx.challenge || !ctx.squad) return null
  // One authoritative day from the database, returned together with the tasks (final milestone review R1): the page
  // never mixes its own idea of "today" with the database's, even when a request crosses local midnight.
  const { data: snapshot, error } = await supabase.rpc("today_snapshot", { p_challenge_id: ctx.challenge.id })
  if (error || !snapshot) throw new Error(`today_snapshot: ${error?.message ?? "no data"}`)
  const { day, today, tasks: rows } = snapshot as { day: number; today: DateKey; tasks: Record<string, unknown>[] }
  const base = { day, daysUntilStart: Math.max(0, 1 - day), tasks: [], xpToday: 0, xpWeek: 0, xpTotal: 0, streak: 0, streakProvisional: false, checkedInDays: [], friends: [] }
  if (day < 1) return { ...base, phase: "before" }
  if (day > 75) return { ...base, phase: "finished" }

  const tasks: TodayTask[] = (rows ?? []).map((t) => ({
    id: t.id as string,
    slotId: t.slot_id as string,
    track: t.track as TodayTask["track"],
    xp: t.xp as number,
    evidence: t.evidence as string[],
    target: t.target as string,
    minutes: (t.minutes as number | null) ?? null,
    locked: Boolean(t.locked_reason),
    done: t.status === "completed",
  }))

  const [ledgerResult, daysResult, squadResult, finalResult, checkinResult] = await Promise.all([
    supabase.from("point_ledger").select("day_index, amount").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    supabase.from("daily_tasks").select("day_date, status").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
    supabase.from("daily_tasks").select("user_id, status").eq("challenge_id", ctx.challenge.id).eq("day_index", day),
    supabase.from("daily_results").select("day_date").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId).eq("status", "final"),
    supabase.from("milestone_checkins").select("day_index").eq("challenge_id", ctx.challenge.id).eq("user_id", ctx.userId),
  ])
  // A failed read must never look like zero progress (review T-102 R4): the page shows an error and a retry instead.
  for (const result of [ledgerResult, daysResult, squadResult, finalResult, checkinResult]) if (result.error) throw new Error(`Today: ${result.error.message}`)
  const ledger = ledgerResult.data ?? []
  const myDays = daysResult.data ?? []
  const squadToday = squadResult.data ?? []
  const sum = (filter: (d: number) => boolean) => ledger.filter((r) => filter(r.day_index as number)).reduce((s, r) => s + (r.amount as number), 0)

  // A perfect day: all of that day's tasks done (none can be while the photo slots are locked, D-020).
  const byDay = new Map<string, { total: number; done: number }>()
  for (const t of myDays) {
    const entry = byDay.get(t.day_date as string) ?? { total: 0, done: 0 }
    entry.total += 1
    if (t.status === "completed") entry.done += 1
    byDay.set(t.day_date as string, entry)
  }
  const perfectDays = [...byDay.entries()].filter(([, d]) => d.total > 0 && d.done === d.total).map(([date]) => date as DateKey).sort()

  const counts = new Map<string, number>()
  for (const t of squadToday) if (t.status === "completed") counts.set(t.user_id as string, (counts.get(t.user_id as string) ?? 0) + 1)
  const friends = ctx.squad.members
    .filter((m) => m.userId !== ctx.userId)
    .map((m) => ({ name: m.handle, completed: counts.get(m.userId) ?? 0, total: ctx.rules?.slots.length ?? 8 }))

  const week = weekOfDay(day)
  return {
    ...base,
    phase: "active",
    tasks,
    xpToday: sum((d) => d === day),
    xpWeek: sum((d) => weekOfDay(d) === week),
    xpTotal: sum(() => true),
    streak: currentStreak(perfectDays, today),
    streakProvisional: streakIsProvisional(perfectDays, today, (finalResult.data ?? []).map((r) => r.day_date as DateKey)),
    checkedInDays: (checkinResult.data ?? []).map((c) => c.day_index as number),
    friends,
  }
}

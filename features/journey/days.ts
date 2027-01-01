import type { SupabaseClient } from "@supabase/supabase-js"

import { getJourneyData, type JourneyContext, type JourneyData } from "@/features/journey/queries"
import { addDays } from "@/lib/challenge/day"
import { minuteOfDay } from "@/lib/challenge/light"
import { journeyDays, type DayFrame, type JourneyDay } from "@/lib/journey/days"
import { allRows } from "@/lib/ranks/all-rows"

/**
 * The Journey page's data: getJourneyData plus every closed day's own frames, so a tapped day opens without another
 * request. It carries photo paths only; no photo is loaded until the page shows it.
 */
export async function getJourney(supabase: SupabaseClient, ctx: JourneyContext): Promise<(JourneyData & { days: JourneyDay[] }) | null> {
  if (!ctx.challenge) return null
  const { startDate } = ctx.challenge
  const ownTasks = getOwnTasks(supabase, ctx.challenge.id, ctx.userId, ctx.challenge.timezone)
  const tasksDone = ownTasks.then((tasks) => tasks.map((task) => ({ date: addDays(startDate, task.day - 1), done: task.done })))
  const [data, tasks] = await Promise.all([getJourneyData(supabase, ctx, tasksDone), ownTasks])
  return data && { ...data, days: journeyDays(data.calendar, tasks, data.checkedInDays) }
}

/**
 * The member's own tasks and task photos. Row security also shows a member their friends' checklists and shared
 * photos, so both reads name the owner themselves. Check-in photos are left out: they belong to the check-in list.
 */
async function getOwnTasks(supabase: SupabaseClient, challengeId: string, userId: string, timeZone: string): Promise<(DayFrame & { day: number })[]> {
  const [tasks, photos] = await Promise.all([
    allRows("Journey", (from, to) =>
      supabase
        .from("daily_tasks")
        .select("id, day_index, slot_id, xp, status, completed_at")
        .eq("challenge_id", challengeId)
        .eq("user_id", userId)
        .order("day_index")
        .order("slot_id")
        .range(from, to)
    ),
    allRows("Journey", (from, to) =>
      supabase
        .from("proof_photos")
        .select("object_path, daily_task_id, shared")
        .eq("challenge_id", challengeId)
        .eq("user_id", userId)
        .eq("kind", "task")
        .order("object_path")
        .range(from, to)
    ),
  ])
  const photoOf = new Map(photos.map((p) => [p.daily_task_id as string, { path: p.object_path as string, shared: p.shared as boolean }]))
  return tasks.map((t) => {
    const done = t.status === "completed"
    return {
      day: t.day_index as number,
      taskId: t.id as string,
      slotId: t.slot_id as string,
      xp: t.xp as number,
      done,
      minute: t.completed_at ? minuteOfDay(t.completed_at as string, timeZone) : null,
      photo: done ? (photoOf.get(t.id as string) ?? null) : null,
    }
  })
}

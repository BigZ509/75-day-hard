import type { SupabaseClient } from "@supabase/supabase-js"

import { roadmapToday } from "@/features/roadmaps/queries"
import type { DateKey } from "@/lib/challenge/day"
import { summarizeTodayCard, type TodayCardSummary } from "@/lib/roadmaps/card"

export interface TodayRoadmap extends TodayCardSummary {
  id: string
  name: string
  start: DateKey
}

/**
 * The signed-in user's roadmap pinned to Today (at most one, enforced by the database), summarized for the card.
 * RLS already limits rows to the owner; the user_id filter is a second guard so another user's roadmap can never
 * reach this card.
 */
export async function getTodayRoadmap(supabase: SupabaseClient, userId?: string): Promise<TodayRoadmap | null> {
  const ownerId = userId ?? (await supabase.auth.getUser()).data.user?.id
  if (!ownerId) return null

  const { data: roadmap, error } = await supabase
    .from("roadmaps")
    .select("id, name, start_date, end_date, time_zone")
    .eq("user_id", ownerId)
    .eq("show_on_today", true)
    .eq("archived", false)
    .maybeSingle()
  if (error) throw new Error(`Roadmap: ${error.message}`)
  if (!roadmap) return null

  const { data: milestones, error: milestonesError } = await supabase
    .from("roadmap_milestones")
    .select("id, week, title")
    .eq("roadmap_id", roadmap.id)
    .eq("user_id", ownerId)
    .order("position")
  if (milestonesError) throw new Error(`Roadmap: ${milestonesError.message}`)

  const milestoneIds = (milestones ?? []).map((m) => m.id)
  let tasks: Parameters<typeof summarizeTodayCard>[0]["tasks"] = []
  if (milestoneIds.length > 0) {
    const { data, error: tasksError } = await supabase
      .from("roadmap_tasks")
      .select("id, milestone_id, title, due_date, done, optional, estimated_minutes")
      .in("milestone_id", milestoneIds)
      .eq("user_id", ownerId)
      .order("position")
    if (tasksError) throw new Error(`Roadmap: ${tasksError.message}`)
    // Milestone order first, then position within a milestone (sort is stable), matching the roadmap page.
    const order = new Map(milestoneIds.map((id, i) => [id, i]))
    tasks = (data ?? []).sort((a, b) => (order.get(a.milestone_id) ?? 0) - (order.get(b.milestone_id) ?? 0))
  }

  return {
    id: roadmap.id,
    name: roadmap.name,
    start: roadmap.start_date,
    ...summarizeTodayCard({
      start: roadmap.start_date,
      end: roadmap.end_date,
      today: roadmapToday(roadmap.time_zone),
      milestones: milestones ?? [],
      tasks,
    }),
  }
}

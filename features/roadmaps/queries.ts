import type { SupabaseClient } from "@supabase/supabase-js"

import { todayInZone, type DateKey } from "@/lib/challenge/day"
import { roadmapProgress } from "@/lib/roadmaps/progress"

/** Reads for the Roadmaps pages. RLS returns the signed-in user's own rows only (D-040). */

export interface RoadmapTask {
  id: string
  milestone_id: string
  title: string
  notes: string | null
  criteria: string | null
  links: string[]
  due_date: DateKey | null
  estimated_minutes: number | null
  optional: boolean
  done: boolean
  position: number
  created_at: string
}

export interface RoadmapMilestone {
  id: string
  week: number | null
  title: string
  notes: string | null
  position: number
  created_at: string
  roadmap_tasks: RoadmapTask[]
}

export interface Roadmap {
  id: string
  name: string
  description: string | null
  start_date: DateKey
  end_date: DateKey
  time_zone: string
  show_on_today: boolean
  archived: boolean
  roadmap_milestones: RoadmapMilestone[]
}

/** Today in the roadmap's zone; a zone the runtime doesn't know falls back to UTC instead of crashing the page. */
export function roadmapToday(timeZone: string, now: Date = new Date()): DateKey {
  try {
    return todayInZone(timeZone, now)
  } catch {
    return todayInZone("UTC", now)
  }
}

/** Postgres: a value that isn't a UUID. A made-up address is simply "not found". */
const INVALID_UUID = "22P02"

const COLUMNS = "id, name, description, start_date, end_date, time_zone, show_on_today, archived"

export interface RoadmapChoice {
  id: string
  name: string
  show_on_today: boolean
}

/** Picker rows omit the roadmap contents. The verified session ID and owner RLS both scope the read. */
export async function getRoadmapChoices(supabase: SupabaseClient, userId: string): Promise<RoadmapChoice[]> {
  const { data, error } = await supabase
    .from("roadmaps")
    .select("id, name, show_on_today")
    .eq("user_id", userId)
    .eq("archived", false)
    .order("name")
    .order("id")
  if (error) throw new Error(`Roadmap choices: ${error.message}`)
  return data
}

/** Every roadmap of the user with its progress over required tasks, newest first. */
export async function listRoadmaps(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("roadmaps")
    .select(`${COLUMNS}, roadmap_milestones(roadmap_tasks(done, optional))`)
    .order("created_at", { ascending: false })
  if (error) throw new Error(`Roadmaps: ${error.message}`) // never "No roadmaps yet" for a failed read (T-110)
  const rows = (data ?? []) as unknown as (Omit<Roadmap, "roadmap_milestones"> & { roadmap_milestones: { roadmap_tasks: { done: boolean; optional: boolean }[] }[] })[]
  return rows.map(({ roadmap_milestones, ...roadmap }) => ({
    ...roadmap,
    progress: roadmapProgress(roadmap_milestones.flatMap((m) => m.roadmap_tasks)),
  }))
}

/** One roadmap with its milestones (week ascending, unscheduled last, then position) and tasks in order; null if not visible. */
export async function getRoadmap(supabase: SupabaseClient, id: string): Promise<Roadmap | null> {
  const { data, error } = await supabase
    .from("roadmaps")
    .select(`${COLUMNS}, roadmap_milestones(id, week, title, notes, position, created_at, roadmap_tasks(id, milestone_id, title, notes, criteria, links, due_date, estimated_minutes, optional, done, position, created_at))`)
    .eq("id", id)
    .maybeSingle()
  if (error && error.code !== INVALID_UUID) throw new Error(`Roadmap: ${error.message}`) // a failed read isn't "not found"
  if (!data) return null
  const roadmap = data as unknown as Roadmap
  // Rows added in the app all have position 0, so the creation time breaks ties (oldest first).
  const order = (a: { position: number; created_at: string }, b: { position: number; created_at: string }) =>
    a.position - b.position || a.created_at.localeCompare(b.created_at)
  const week = (m: RoadmapMilestone) => m.week ?? Number.MAX_SAFE_INTEGER
  roadmap.roadmap_milestones.sort((a, b) => week(a) - week(b) || order(a, b))
  for (const m of roadmap.roadmap_milestones) m.roadmap_tasks.sort(order)
  return roadmap
}

"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { roadmapToday } from "@/features/roadmaps/queries"
import { isDateKey } from "@/lib/challenge/day"
import { TIME_ZONES } from "@/lib/challenge/timezones"
import { parseMilestoneFields, parseRoadmapDetails, parseRoadmapStarter, parseTaskFields } from "@/lib/roadmaps/forms"
import { parseRoadmapImport } from "@/lib/roadmaps/import"
import { weekCount } from "@/lib/roadmaps/weeks"
import { createClient } from "@/lib/supabase/server"

/**
 * Roadmap commands (T-104). The owner writes their own rows directly under RLS and column grants (D-040): user_id is
 * never sent from here, the database fills it with auth.uid(). Nothing here touches XP or anything that scores.
 */

export interface FormState {
  error?: string
  /** Field-by-field problems of an import, at most 10 */
  errors?: string[]
}

const MESSAGES: Record<string, string> = {
  not_authenticated: "Sign in again to continue.",
  invalid_fields: "Some details aren't valid. Check the fields and try again.",
  duplicate_import: "You already imported this roadmap. Archive the existing one to import it again.",
  not_found: "That roadmap isn't available any more.",
  // Raised by the database guards (review R1, R2): an archived roadmap is read-only, and its dates must contain its
  // milestones and tasks, so a refused change leaves everything as it was.
  archived: "This roadmap is archived. Unarchive it to make changes.",
  range_conflict: "Some milestones or tasks fall outside these dates. Move or edit them first.",
}
/** A task's own due date outside the roadmap's dates (the same database error, said for the field the user edited). */
const DUE_DATE_OUTSIDE = { range_conflict: "Pick a due date between the roadmap's start and end dates." }
// 23505: unarchiving an imported roadmap while another active copy of the same import exists.
// `messages` replaces some of the general messages for one action.
const fail = (error: { message: string; code?: string } | null, messages: Record<string, string> = {}) => ({
  error:
    error?.code === "23505"
      ? MESSAGES.duplicate_import
      : (error && (messages[error.message] ?? MESSAGES[error.message])) || "Couldn't save that. Try again.",
})

/** Form values as strings (file inputs are never sent). */
function fields(form: FormData): Record<string, string> {
  return Object.fromEntries([...form.entries()].map(([key, value]) => [key, typeof value === "string" ? value : ""]))
}

function refresh() {
  revalidatePath("/", "layout") // the roadmap pages and the Today card
}

export async function createRoadmap(form: FormData): Promise<FormState> {
  const parsed = parseRoadmapDetails(fields(form))
  if (!parsed.ok) return { error: parsed.error }
  const supabase = await createClient()
  const { data, error } = await supabase.from("roadmaps").insert(parsed.value).select("id").single()
  if (error) return fail(error)
  refresh()
  redirect(`/roadmaps/${data.id}`)
}

export async function importRoadmap(form: FormData): Promise<FormState> {
  const f = fields(form)
  const parsed = parseRoadmapImport(f.json ?? "")
  if (!parsed.ok) return { errors: parsed.errors }
  if (!isDateKey(f.start_date ?? "")) return { error: "Choose a start date." }
  if (!TIME_ZONES.some((z) => z.id === f.time_zone)) return { error: "Choose a time zone from the list." }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("import_roadmap", { p_doc: parsed.doc, p_start: f.start_date, p_time_zone: f.time_zone })
  if (error) return fail(error)
  refresh()
  redirect(`/roadmaps/${data}`)
}

/** Creates or reuses a starter and pins it in the same database transaction. */
export async function selectRoadmapStarter(form: FormData): Promise<FormState> {
  const parsed = parseRoadmapStarter(fields(form))
  if (!parsed.ok) return { error: parsed.error }
  const supabase = await createClient()
  const { error } = await supabase.rpc("select_roadmap_starter", {
    p_doc: parsed.value.doc,
    p_start: parsed.value.start_date,
    p_time_zone: parsed.value.time_zone,
  })
  if (error) return fail(error)
  refresh()
  return {}
}

export async function updateRoadmap(form: FormData): Promise<FormState> {
  const parsed = parseRoadmapDetails(fields(form))
  if (!parsed.ok) return { error: parsed.error }
  return update("roadmaps", String(form.get("id")), parsed.value)
}

/** Archiving also takes the roadmap off Today in the same update (the table refuses an archived roadmap on Today). */
export async function setRoadmapArchived(form: FormData): Promise<FormState> {
  const archived = form.get("archived") === "true"
  return update("roadmaps", String(form.get("id")), archived ? { archived, show_on_today: false } : { archived })
}

/** Shows this roadmap on Today (hiding any other), or hides it when `show` is "false". */
export async function setTodayRoadmap(form: FormData): Promise<FormState> {
  const supabase = await createClient()
  const { error } = await supabase.rpc("set_today_roadmap", { p_id: form.get("show") === "true" ? String(form.get("id")) : null })
  if (error) return fail(error)
  refresh()
  return {}
}

export async function deleteRoadmap(form: FormData): Promise<FormState> {
  const supabase = await createClient()
  const { data, error } = await supabase.from("roadmaps").delete().eq("id", String(form.get("id"))).select("id")
  if (error || data.length === 0) return fail(error ?? { message: "not_found" })
  refresh()
  redirect("/roadmaps")
}

export async function addMilestone(form: FormData): Promise<FormState> {
  const supabase = await createClient()
  const roadmapId = String(form.get("roadmap_id"))
  const { data: roadmap } = await supabase.from("roadmaps").select("start_date, end_date").eq("id", roadmapId).maybeSingle()
  if (!roadmap) return fail({ message: "not_found" })
  const parsed = parseMilestoneFields(fields(form), weekCount(roadmap.start_date, roadmap.end_date))
  if (!parsed.ok) return { error: parsed.error }
  const { count } = await supabase.from("roadmap_milestones").select("id", { count: "exact", head: true }).eq("roadmap_id", roadmapId)
  const { error } = await supabase.from("roadmap_milestones").insert({ ...parsed.value, roadmap_id: roadmapId, position: count ?? 0 })
  if (error) return fail(error)
  refresh()
  return {}
}

export async function addRoadmapTask(form: FormData): Promise<FormState> {
  const parsed = parseTaskFields(fields(form))
  if (!parsed.ok) return { error: parsed.error }
  const supabase = await createClient()
  const milestoneId = String(form.get("milestone_id"))
  const { count } = await supabase.from("roadmap_tasks").select("id", { count: "exact", head: true }).eq("milestone_id", milestoneId)
  const { error } = await supabase.from("roadmap_tasks").insert({ ...parsed.value, milestone_id: milestoneId, position: count ?? 0 })
  if (error) return fail(error, DUE_DATE_OUTSIDE)
  refresh()
  return {}
}

export async function updateRoadmapTask(form: FormData): Promise<FormState> {
  const parsed = parseTaskFields(fields(form))
  if (!parsed.ok) return { error: parsed.error }
  return update("roadmap_tasks", String(form.get("id")), parsed.value, DUE_DATE_OUTSIDE)
}

export async function deleteRoadmapTask(form: FormData): Promise<FormState> {
  return remove("roadmap_tasks", String(form.get("id")))
}

/** Edits a milestone's title, week and notes; the week must stay inside its roadmap's dates. */
export async function updateMilestone(form: FormData): Promise<FormState> {
  const supabase = await createClient()
  const id = String(form.get("id"))
  const { data } = await supabase.from("roadmap_milestones").select("roadmaps(start_date, end_date)").eq("id", id).maybeSingle()
  const roadmap = (data as { roadmaps?: { start_date: string; end_date: string } } | null)?.roadmaps
  if (!roadmap) return fail({ message: "not_found" })
  const parsed = parseMilestoneFields(fields(form), weekCount(roadmap.start_date, roadmap.end_date))
  if (!parsed.ok) return { error: parsed.error }
  return update("roadmap_milestones", id, parsed.value)
}

/** Deletes a milestone; its tasks go with it (on delete cascade). */
export async function deleteMilestone(form: FormData): Promise<FormState> {
  return remove("roadmap_milestones", String(form.get("id")))
}

/** Deletes one owned row; zero rows deleted means RLS hid it (someone else's, or already gone). */
async function remove(table: "roadmap_milestones" | "roadmap_tasks", id: string): Promise<FormState> {
  const supabase = await createClient()
  const { data, error } = await supabase.from(table).delete().eq("id", id).select("id")
  if (error || data.length === 0) return fail(error ?? { message: "not_found" })
  refresh()
  return {}
}

export async function setRoadmapTaskDone(taskId: string, done: boolean): Promise<{ error?: string }> {
  return update("roadmap_tasks", taskId, { done: done === true })
}

/**
 * Reschedules a task to today in its roadmap's own time zone (read here, never taken from the client). The database
 * refuses a date outside the roadmap, so a roadmap that has already ended must be extended first.
 */
export async function moveRoadmapTaskToToday(taskId: string): Promise<{ error?: string }> {
  const supabase = await createClient()
  const { data } = await supabase
    .from("roadmap_tasks")
    .select("roadmap_milestones(roadmaps(time_zone))")
    .eq("id", taskId)
    .maybeSingle()
  const zone = (data as { roadmap_milestones?: { roadmaps?: { time_zone?: string } } } | null)?.roadmap_milestones?.roadmaps?.time_zone
  if (!zone) return fail({ message: "not_found" })
  return update("roadmap_tasks", taskId, { due_date: roadmapToday(zone) }, {
    range_conflict: "Today is outside this roadmap's dates. Extend the end date to catch up.",
  })
}

/** Updates one owned row; zero rows changed means RLS hid it (someone else's, or deleted). */
async function update(
  table: "roadmaps" | "roadmap_milestones" | "roadmap_tasks",
  id: string,
  values: object,
  messages?: Record<string, string>
): Promise<FormState> {
  const supabase = await createClient()
  const { data, error } = await supabase.from(table).update(values).eq("id", id).select("id")
  if (error || data.length === 0) return fail(error ?? { message: "not_found" }, messages)
  refresh()
  return {}
}

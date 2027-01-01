import type { SupabaseClient } from "@supabase/supabase-js"

import { weekJustEnded, type RecapPhoto, type WeeklyRecap } from "@/lib/challenge/recap"

/** One finished week's recap (get_weekly_recap), or null until every day of that week is closed. Any other failure throws. */
export async function getWeeklyRecap(supabase: SupabaseClient, challengeId: string, userId: string, week: number): Promise<WeeklyRecap | null> {
  const { data, error } = await supabase.rpc("get_weekly_recap", { p_challenge_id: challengeId, p_week: week })
  if (error) {
    if (error.message === "invalid_week") return null
    throw new Error(`Recap: ${error.message}`)
  }
  const { photo, mine, first } = data
  return {
    week: data.week,
    firstDay: data.first_day,
    lastDay: data.last_day,
    status: data.status,
    perfectDays: data.perfect_days,
    possibleDays: data.possible_days,
    tasksDone: data.tasks_done,
    tasksPossible: data.tasks_possible,
    first: first.map((p: { user_id: string; name: string }) => ({ userId: p.user_id, name: p.name })),
    mine: { perfectDays: mine.perfect_days, tasksDone: mine.tasks_done },
    photo: photo && {
      path: photo.path,
      url: `/api/photo?path=${encodeURIComponent(photo.path)}`,
      userId: photo.user_id,
      name: photo.name,
      isMe: photo.user_id === userId,
      slotId: photo.slot_id,
      day: photo.day,
      reactions: photo.reactions,
    },
  }
}

/** What Today's recap row needs (criterion 51) */
export interface RecapRow {
  week: number
  href: string
  /** The week's most loved photo, if there is one the squad may see right now */
  photo: RecapPhoto | null
}

/**
 * Today's recap row: the week that ended yesterday, on the first day of the next one, once the closing job has closed it
 * (T-113); null on every other day, without a read. `day` is the database's day (getTodayData). The photo is an extra: if
 * the recap can't be read, the row still links to it, as it did before.
 */
export async function getRecapRow(supabase: SupabaseClient, challengeId: string, userId: string, day: number): Promise<RecapRow | null> {
  const week = weekJustEnded(day)
  if (!week) return null
  const row: RecapRow = { week, href: `/rankings?week=${week}`, photo: null }
  try {
    const recap = await getWeeklyRecap(supabase, challengeId, userId, week)
    return recap && { ...row, photo: recap.photo }
  } catch (error) {
    console.error(error)
    return row
  }
}

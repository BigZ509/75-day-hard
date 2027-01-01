import type { SupabaseClient } from "@supabase/supabase-js"

import type { ChallengeSummary } from "@/features/challenge/queries"
import { getDayPhotos } from "@/features/feed/photos"
import type { Squad } from "@/features/squads/queries"
import { challengeDay, todayInZone, weekOfDay } from "@/lib/challenge/day"
import { rollMembers } from "@/lib/challenge/roll"
import { DURATION_DAYS } from "@/lib/challenge/slots"
import { squadToday, type MemberToday } from "@/lib/feed/squad-today"

/**
 * The squad's day so far (T-110), read as the signed-in member: a row for each active member, or null when no challenge
 * day is running. For display only; the database decides days and scores.
 */
export async function getSquadToday(supabase: SupabaseClient, squad: Squad, challenge: ChallengeSummary, myUserId: string): Promise<MemberToday[] | null> {
  const { status, day } = challengeDay(challenge.startDate, todayInZone(challenge.timezone), DURATION_DAYS)
  if (status !== "active" || day === null) return null
  const memberIds = squad.members.map((m) => m.userId)
  const [tasks, goals, photos] = await Promise.all([
    supabase.from("daily_tasks").select("id, user_id, slot_id, completed_at").eq("challenge_id", challenge.id).eq("day_index", day).eq("status", "completed").in("user_id", memberIds),
    supabase.from("commitments").select("user_id, effective_week").eq("challenge_id", challenge.id).eq("status", "approved"),
    getDayPhotos(supabase, squad, challenge.id, myUserId, day),
  ])
  for (const { error } of [tasks, goals]) if (error) throw new Error(`Squad today: ${error.message}`) // never show a failed read as zero progress
  return squadToday({
    members: squad.members,
    myUserId,
    finished: (tasks.data ?? []).map((t) => ({ id: t.id as string, userId: t.user_id as string, slotId: t.slot_id as string, completedAt: t.completed_at as string })),
    photos,
    // The same members as Today's roll, so both screens say the same "25 of 40".
    withGoals: new Set(rollMembers(memberIds, (goals.data ?? []).map((g) => ({ userId: g.user_id as string, effectiveWeek: g.effective_week as number | null })), weekOfDay(day))),
  })
}

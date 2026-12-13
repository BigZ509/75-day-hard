"use server"

import { createClient } from "@/lib/supabase/server"

export interface CheckInState {
  error?: string
  /** Set once the database saved the check-in: the milestone day */
  savedDay?: number
}

const MESSAGES: Record<string, string> = {
  checkin_closed: "This check-in is only open on its milestone day.",
  already_checked_in: "You've already checked in for this milestone.",
  invalid_fields: "Answer all four questions (up to 1000 characters each).",
  forbidden: "Check-ins open once your goals are approved.",
  invalid_proof: "That photo couldn't be used. Choose it again.",
}

/** Saves a milestone check-in (submit_checkin). Private to the author; earns no XP. */
export async function submitCheckIn(_previous: CheckInState, form: FormData): Promise<CheckInState> {
  const day = Number(form.get("day"))
  const responses = Object.fromEntries(
    ["accomplishments", "obstacle", "progress", "adjustment"].map((key) => [key, String(form.get(key) ?? "")])
  )
  const supabase = await createClient()
  // The database decides everything (membership, goals, the day, the answers); this only passes the form on.
  const intentId = String(form.get("intentId") ?? "") || null // set when a photo was stored first (M2 D2)
  const { error } = await supabase.rpc("submit_checkin", {
    p_challenge_id: String(form.get("challengeId") ?? ""),
    p_day: day,
    p_responses: responses,
    p_intent_id: intentId,
  })
  if (error) return { error: MESSAGES[error.message] ?? "Couldn't save your check-in. Try again." }
  // No revalidatePath here: refreshing now would remove the form, and the celebration with it. The form refreshes the
  // page once the member closes the celebration.
  return { savedDay: day }
}

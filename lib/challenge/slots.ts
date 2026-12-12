import sampleChallenge from "@/docs/product/config/sample-challenge.json"

/**
 * The eight scoring slots, read from the kit's contract (docs/product/config/sample-challenge.json) so weights
 * are never copied by hand. That file is a fixture of PROPOSED rules; the group hasn't approved them yet.
 */

export type Track = "shared" | "personal"

export interface Slot {
  id: string
  track: Track
  xp: number
  evidence: string[]
}

export const RULES_STATUS: string = sampleChallenge.status
export const DURATION_DAYS: number = sampleChallenge.duration_days
export const DAILY_MAX_XP: number = sampleChallenge.daily_max_xp

export const SLOTS: Slot[] = sampleChallenge.slots.map((slot) => ({
  id: slot.id,
  track: slot.track as Track,
  xp: slot.xp,
  evidence: slot.evidence,
}))

/** Display copy for each slot. Copy only; requirements and weights come from the contract above. */
export const SLOT_LABELS: Record<string, { title: string; requirement: string }> = {
  workout: { title: "Workout", requirement: "Photo required" },
  movement: { title: "Movement", requirement: "Step or activity photo" },
  nutrition: { title: "Nutrition", requirement: "Meal log or photo" },
  reading: { title: "Reading", requirement: "Book, amount + summary" },
  hydration: { title: "Hydration", requirement: "Counter" },
  reflection: { title: "Reflection", requirement: "Short written note" },
  career: { title: "Career / skill", requirement: "60 min log" },
  personal_growth: { title: "Personal growth", requirement: "30 min log" },
}

/** Check-in days (kit contract). Milestones are independent of the perfect-day streak (CHALLENGE_RULES.md). */
export const MILESTONE_DAYS: number[] = sampleChallenge.milestone_days

/** Display copy for each check-in day, from CHALLENGE_RULES.md "Milestones" (proposed rules). */
export const MILESTONE_LABELS: Record<number, string> = {
  1: "Baseline",
  7: "First week",
  15: "Habit review",
  25: "One-third",
  38: "Midpoint checkpoint",
  50: "Two-thirds",
  60: "Final stretch",
  75: "Recap",
}

/** Slots that need photo proof, which isn't built yet (D-020): shown, but can't be completed and award no XP. */
export const PHOTO_LOCKED_SLOTS: ReadonlySet<string> = new Set(
  sampleChallenge.slots.filter((slot) => slot.evidence.includes("photo")).map((slot) => slot.id)
)

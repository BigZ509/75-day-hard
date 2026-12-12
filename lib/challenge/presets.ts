import sampleChallenge from "@/docs/product/config/sample-challenge.json"

/**
 * Starting points for a member's goals, from the kit's student and trucker examples (sample-challenge.json). Members
 * edit them before proposing; the squad admin approves (D-021). Personal slots also carry daily minutes.
 */
export type Preset = "student" | "trucker"
export const PRESETS: { id: Preset; label: string; description: string }[] = [
  { id: "student", label: "Student", description: "Campus schedule: gym, classes, study blocks." },
  { id: "trucker", label: "Trucker", description: "On the road: parked workouts, road-friendly meals, audiobooks." },
]

export interface SlotTarget {
  target: string
  minutes?: number
}
export type Targets = Record<string, SlotTarget>

/** Default daily minutes for the personal track (CHALLENGE_RULES.md example: career 60, personal growth 30). */
export const DEFAULT_MINUTES: Record<string, number> = { career: 60, personal_growth: 30 }
export const TARGET_MAX = 120
export const MINUTES_MIN = 5
export const MINUTES_MAX = 240

export function presetTargets(preset: Preset): Targets {
  const targets: Targets = {}
  for (const slot of sampleChallenge.slots) {
    const target = preset === "student" ? slot.student_example : slot.trucker_example
    targets[slot.id] = slot.track === "personal" ? { target, minutes: DEFAULT_MINUTES[slot.id] ?? 30 } : { target }
  }
  return targets
}

import { describe, expect, it } from "vitest"

import { nextCheckIn, todayMilestones, toCheckInMilestones } from "@/lib/adapters/trophy"
import { MILESTONE_DAYS, MILESTONE_LABELS } from "@/lib/challenge/slots"

describe("toCheckInMilestones", () => {
  it("makes one Trophy milestone per kit check-in day, each with display copy", () => {
    const milestones = toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, [], "2026-11-24")
    expect(milestones.map((m) => m.name)).toEqual([
      "Day 1: Baseline", "Day 7: First week", "Day 15: Habit review", "Day 25: One-third",
      "Day 38: Midpoint checkpoint", "Day 50: Two-thirds", "Day 60: Final stretch", "Day 75: Recap",
    ])
  })

  it("dates a submitted check-in to its challenge day (day 1 is the start date)", () => {
    const [day1, day7] = toCheckInMilestones([1, 7], MILESTONE_LABELS, [1, 7], "2026-11-24")
    expect([day1.achievedAt, day7.achievedAt]).toEqual(["2026-11-24", "2026-11-30"])
  })

  it("leaves a missed check-in locked even after its day has passed", () => {
    const milestones = toCheckInMilestones([1, 7, 15], MILESTONE_LABELS, [1, 15], "2026-11-24")
    expect(milestones.map((m) => m.achievedAt !== null)).toEqual([true, false, true])
  })
})

describe("nextCheckIn", () => {
  const start = "2026-11-24"
  it("is the first open check-in on or after today, skipping a missed one that has passed", () => {
    const milestones = toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, [1, 15], start)
    expect(nextCheckIn(milestones, 18)?.name).toBe("Day 25: One-third")
  })

  it("is today's check-in on its own day until it is submitted", () => {
    const milestones = toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, [1, 7, 15], start)
    expect(nextCheckIn(milestones, 25)?.name).toBe("Day 25: One-third")
  })

  it("is null once no check-ins are left", () => {
    expect(nextCheckIn(toCheckInMilestones([1, 7], MILESTONE_LABELS, [1, 7], start), 7)).toBeNull()
    expect(nextCheckIn(toCheckInMilestones([1, 7], MILESTONE_LABELS, [1], start), 9)).toBeNull()
  })
})

describe("todayMilestones (review T-101 R2)", () => {
  it("keeps later earned check-ins when an earlier one was missed", () => {
    const milestones = toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, [1, 15], "2026-11-24")
    const shown = todayMilestones(milestones, 18)
    expect(shown.map((m) => m.name)).toEqual(["Day 1: Baseline", "Day 15: Habit review", "Day 25: One-third"])
    expect(shown.filter((m) => m.achievedAt !== null)).toHaveLength(2) // the card's "Badges Unlocked" count
  })
})

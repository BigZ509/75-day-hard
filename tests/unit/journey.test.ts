import { describe, expect, it } from "vitest"

import { buildCalendar, currentStreakOf, longestStreak } from "@/lib/journey/calendar"

describe("buildCalendar", () => {
  it("marks closed days by their result, then today, upcoming days, and passed days without a result", () => {
    const days = buildCalendar("2026-12-12", 4, [{ day: 2, perfect: true }, { day: 3, perfect: false }], [1, 7])
    expect(days).toHaveLength(75)
    expect(days.slice(0, 5).map((d) => d.status)).toEqual(["none", "perfect", "missed", "today", "upcoming"])
    expect([days[0].date, days[74].date]).toEqual(["2026-12-12", "2027-02-24"])
    expect(days.filter((d) => d.milestone).map((d) => d.day)).toEqual([1, 7])
  })

  it("shows a result even for today once it exists (test clock), and nothing as today after the challenge", () => {
    expect(buildCalendar("2026-12-12", 1, [{ day: 1, perfect: true }], [])[0].status).toBe("perfect")
    expect(buildCalendar("2026-12-12", 76, [], []).some((d) => d.status === "today")).toBe(false)
  })
})

describe("longestStreak", () => {
  it("finds the longest run of consecutive perfect days", () => {
    expect(longestStreak([])).toBe(0)
    expect(longestStreak([5])).toBe(1)
    expect(longestStreak([1, 2, 3, 5, 6])).toBe(3)
    expect(longestStreak([9, 8, 7, 1, 1])).toBe(3) // order and duplicates don't matter
  })
})

describe("currentStreakOf (review 19 R1)", () => {
  const r = (day: number, perfect: boolean, final = true) => ({ day, perfect, final })
  it("counts perfect days back from the latest closed day, provisional while any of them isn't final", () => {
    expect(currentStreakOf([])).toEqual({ length: 0, provisional: false })
    expect(currentStreakOf([r(1, true), r(2, true, false)])).toEqual({ length: 2, provisional: true })
    expect(currentStreakOf([r(1, true), r(2, true)])).toEqual({ length: 2, provisional: false })
  })

  it("stops at a missed day, and ignores provisional days outside the streak", () => {
    expect(currentStreakOf([r(1, true, false), r(2, false), r(3, true)])).toEqual({ length: 1, provisional: false })
    expect(currentStreakOf([r(1, true), r(2, false, false)])).toEqual({ length: 0, provisional: false })
  })
})

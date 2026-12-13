import { describe, expect, it } from "vitest"

import { currentStreak, dailyProgress, formatXp, streakIsProvisional, toStreakPeriods } from "@/lib/adapters/trophy"
import { DAILY_MAX_XP, SLOTS } from "@/lib/challenge/slots"
import { mockToday } from "@/lib/mock/today"

describe("toStreakPeriods", () => {
  it("returns one sorted, de-duplicated period per day in Trophy's YYYY-MM-DD shape", () => {
    expect(toStreakPeriods(["2026-12-03", "2026-12-01", "2026-12-03"])).toEqual([
      { periodStart: "2026-12-01", periodEnd: "2026-12-01" },
      { periodStart: "2026-12-03", periodEnd: "2026-12-03" },
    ])
  })

  it("rejects timestamps and bad keys, which the calendar would silently mis-compare", () => {
    expect(() => toStreakPeriods(["2026-12-01T10:00:00Z"])).toThrow("Invalid date key")
  })
})

describe("currentStreak", () => {
  it("counts consecutive perfect days ending yesterday while today is still open", () => {
    expect(currentStreak(mockToday.perfectDays, mockToday.today)).toBe(12)
  })

  it("includes today once today is perfect", () => {
    expect(currentStreak(["2026-12-10", "2026-12-11"], "2026-12-11")).toBe(2)
  })

  it("is 0 when yesterday wasn't perfect", () => {
    expect(currentStreak(["2026-12-08", "2026-12-09"], "2026-12-11")).toBe(0)
  })
})

describe("dailyProgress", () => {
  it("uses the kit's weights: 8 slots, 70 shared + 30 personal = the daily max", () => {
    const shared = SLOTS.filter((s) => s.track === "shared").reduce((sum, s) => sum + s.xp, 0)
    const personal = SLOTS.filter((s) => s.track === "personal").reduce((sum, s) => sum + s.xp, 0)
    expect([SLOTS.length, shared, personal]).toEqual([8, 70, 30])
    expect(dailyProgress(SLOTS, []).maxXp).toBe(DAILY_MAX_XP)
  })

  it("matches the Today wireframe for the mock: 3/8 completed, 35/100 XP", () => {
    expect(dailyProgress(SLOTS, mockToday.completedSlotIds)).toEqual({ completed: 3, total: 8, xp: 35, maxXp: 100 })
  })

  it("ignores unknown slot ids instead of counting them", () => {
    expect(dailyProgress(SLOTS, ["workout", "not-a-slot"])).toMatchObject({ completed: 1, xp: 20 })
  })
})

describe("formatXp", () => {
  it("formats with a fixed locale so server and phone render the same digits", () => {
    expect(formatXp(1250)).toBe("1,250")
    expect(formatXp(35)).toBe("35")
  })
})

describe("streakIsProvisional (review 06 R2)", () => {
  const today = "2026-12-12"
  it("is provisional while any day of the streak isn't final, and not once they all are", () => {
    const perfect = ["2026-12-09", "2026-12-10", "2026-12-11"]
    expect(streakIsProvisional(perfect, today, ["2026-12-09", "2026-12-10"])).toBe(true) // yesterday closed < 24h ago
    expect(streakIsProvisional(perfect, today, perfect)).toBe(false)
    expect(streakIsProvisional([...perfect, today], today, perfect)).toBe(true) // today is still running
  })

  it("ignores days outside the current streak, and is false with no streak", () => {
    expect(streakIsProvisional(["2026-12-01", "2026-12-11"], today, ["2026-12-11"])).toBe(false) // Dec 1 isn't in the run
    expect(streakIsProvisional([], today, [])).toBe(false)
  })
})

import { describe, expect, it } from "vitest"

import { addDays, challengeDay, dateKeyToLocalDate, daysBetween, isDateKey } from "@/lib/challenge/day"

describe("date keys", () => {
  it("accepts real calendar days and rejects malformed or impossible ones", () => {
    expect(isDateKey("2026-12-11")).toBe(true)
    expect(isDateKey("2028-02-29")).toBe(true)
    expect(isDateKey("2026-02-29")).toBe(false)
    expect(isDateKey("2026-02-30")).toBe(false)
    expect(isDateKey("2026-2-3")).toBe(false)
  })

  it("adds days across month, year and US daylight-saving boundaries without drifting", () => {
    expect(addDays("2026-11-30", 1)).toBe("2026-12-01")
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01")
    expect(addDays("2026-03-07", 1)).toBe("2026-03-08") // DST starts 2026-03-08 (America/New_York)
    expect(addDays("2026-11-01", 1)).toBe("2026-11-02") // DST ends 2026-11-01
    expect(addDays("2026-12-11", -17)).toBe("2026-11-24")
    expect(daysBetween("2026-03-01", "2026-04-01")).toBe(31)
  })

  it("throws on an invalid key instead of guessing", () => {
    expect(() => addDays("not-a-date", 1)).toThrow("Invalid date key")
    expect(() => daysBetween("2026-12-11", "2026-13-01")).toThrow("Invalid date key")
  })

  it("turns a key into a local Date on the same calendar day", () => {
    const date = dateKeyToLocalDate("2026-12-11")
    expect([date.getFullYear(), date.getMonth() + 1, date.getDate()]).toEqual([2026, 12, 11])
  })
})

describe("challengeDay", () => {
  it("reports not started before day 1", () => {
    expect(challengeDay("2026-11-24", "2026-11-23", 75)).toEqual({ status: "not-started", day: null, elapsedPercent: 0 })
  })

  it("counts the start date itself as day 1", () => {
    expect(challengeDay("2026-11-24", "2026-11-24", 75)).toEqual({ status: "active", day: 1, elapsedPercent: 1 })
  })

  it("matches the Today wireframe: day 18 of 75 is 24% elapsed", () => {
    expect(challengeDay("2026-11-24", "2026-12-11", 75)).toEqual({ status: "active", day: 18, elapsedPercent: 24 })
  })

  it("reports finished well after the last day", () => {
    expect(challengeDay("2026-11-24", "2027-03-01", 75)).toEqual({ status: "finished", day: 75, elapsedPercent: 100 })
  })
})

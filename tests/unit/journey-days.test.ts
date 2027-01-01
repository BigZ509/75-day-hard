import { describe, expect, it } from "vitest"

import { clockLabel } from "@/lib/challenge/light"
import { buildCalendar } from "@/lib/journey/calendar"
import { checkInStatus } from "@/lib/journey/check-ins"
import { coverOf, dayLabel, daySummary, journeyDays, type DayFrame } from "@/lib/journey/days"
import { journeyFacts } from "@/lib/journey/facts"

const frame = (slotId: string, over: Partial<DayFrame> = {}): DayFrame => ({ taskId: slotId, slotId, xp: 10, done: true, minute: 420, photo: null, ...over })
const open = (slotId: string) => frame(slotId, { done: false, minute: null })
const photo = (path: string, shared = true) => ({ photo: { path, shared } })

describe("journeyDays (T-110, criteria 45 and 46)", () => {
  // Day 1 has no result, 2 was perfect, 3 missed, 4 is today.
  const calendar = buildCalendar("2026-12-12", 4, [{ day: 2, perfect: true }, { day: 3, perfect: false }], [1, 7])
  const tasks = [1, 2, 3, 4].flatMap((day) => ["reading", "workout", "brand_new", "movement"].map((slot) => ({ ...frame(slot), day })))
  const days = journeyDays(calendar, tasks, [1])

  it("has all 75 days, with frames on closed days only and in the fixed order, unknown slots last", () => {
    expect(days).toHaveLength(75)
    expect(days.filter((d) => d.frames.length > 0).map((d) => d.day)).toEqual([2, 3])
    expect(days[1].frames.map((f) => f.slotId)).toEqual(["workout", "movement", "reading", "brand_new"])
    expect(days[1].frames[0]).not.toHaveProperty("day")
  })

  it("keeps each day's status, check-in day and whether it was used", () => {
    expect(days.slice(0, 5).map((d) => d.status)).toEqual(["none", "perfect", "missed", "today", "upcoming"])
    expect(days.filter((d) => d.milestone).map((d) => [d.day, d.checkedIn])).toEqual([[1, true], [7, false]])
  })
})

describe("coverOf", () => {
  it("takes the first photo in slot order, private ones too", () => {
    expect(coverOf({ day: 1, frames: [frame("workout"), frame("movement", photo("steps", false)), frame("nutrition", photo("meal"))] })?.photo?.path).toBe("steps")
  })

  it("falls back to a finished task that changes from day to day, and to nothing when nothing was finished", () => {
    const frames = [frame("workout"), open("hydration"), frame("reading"), frame("career")]
    expect([1, 2, 3, 4].map((day) => coverOf({ day, frames })?.slotId)).toEqual(["reading", "career", "workout", "reading"])
    expect(coverOf({ day: 1, frames: [open("workout")] })).toBeNull()
    expect(coverOf({ day: 1, frames: [] })).toBeNull()
  })
})

describe("daySummary", () => {
  it("counts what was finished and never announces a zero", () => {
    expect(daySummary([frame("workout", { xp: 20 }), frame("reading")])).toBe("All 2 done, 30 XP")
    expect(daySummary([frame("workout", { xp: 20 }), open("reading")])).toBe("1 of 2 done, 20 XP")
    expect(daySummary([open("workout")])).toBe("No tasks finished")
  })
})

describe("dayLabel", () => {
  const cell = { day: 5, date: "2026-12-16", milestone: false, checkedIn: false, frames: [] as DayFrame[] }
  it("names every kind of day, and says how much of an unfinished one was done", () => {
    expect(dayLabel({ ...cell, status: "perfect", milestone: true })).toBe("Day 5, perfect day, check-in day")
    expect(dayLabel({ ...cell, status: "missed", frames: [frame("workout"), open("reading")] })).toBe("Day 5, 1 of 2 done")
    expect(dayLabel({ ...cell, status: "missed", milestone: true, frames: [open("reading")] })).toBe("Day 5, missed, check-in day")
    expect((["today", "upcoming", "none"] as const).map((status) => dayLabel({ ...cell, status }))).toEqual(["Day 5, today", "Day 5, upcoming", "Day 5, no result"])
  })
})

describe("clockLabel", () => {
  it("writes minutes of the day as a clock", () => {
    expect([0, 452, 719, 720, 1104, 1439].map(clockLabel)).toEqual(["12:00 AM", "7:32 AM", "11:59 AM", "12:00 PM", "6:24 PM", "11:59 PM"])
  })
})

describe("journeyFacts (criterion 47)", () => {
  const base = { day: 18, currentStreak: 0, streakProvisional: false, longestStreak: 9, consistency: "15 of 17 perfect days" }

  it("has no large number after a miss, and looks forward instead", () => {
    const facts = journeyFacts(base)
    expect(facts).toEqual({ streak: null, lines: ["Streak starts tonight", "15 of 17 perfect days", "Longest streak 9 days"] })
    expect(JSON.stringify(facts)).not.toMatch(/\b0 days/)
  })

  it("shows a running streak, provisional when it is", () => {
    expect(journeyFacts({ ...base, currentStreak: 1, streakProvisional: true, longestStreak: 1 })).toEqual({
      streak: "1-day streak",
      lines: ["15 of 17 perfect days", "Longest streak 1 day", "Current streak is provisional: each day becomes final 24 hours after it closes."],
    })
  })

  it("says little before day 1", () => {
    expect(journeyFacts({ day: 0, currentStreak: 0, streakProvisional: false, longestStreak: 0, consistency: null })).toEqual({ streak: null, lines: ["Streak starts on day 1"] })
  })
})

describe("checkInStatus", () => {
  it("says what happened, or how far away it is", () => {
    expect([1, 7, 15, 16, 25].map((day) => checkInStatus(day, 15, [1]))).toEqual(["Done", "Not done", "Today", "Tomorrow", "In 10 days"])
  })
})

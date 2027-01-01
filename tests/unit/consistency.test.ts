import { describe, expect, it } from "vitest"

import { consistencyText, todayNotes, type ClosedDay } from "@/lib/challenge/consistency"

/** `perfect` perfect days (8 of 8), then `missed` days with `done` tasks each. */
const closed = (perfect: number, missed: number, done = 6): ClosedDay[] => [
  ...Array.from({ length: perfect }, () => ({ perfect: true, done: 8 })),
  ...Array.from({ length: missed }, () => ({ perfect: false, done })),
]

describe("consistencyText (T-106)", () => {
  it("counts perfect days out of closed days from half perfect up", () => {
    expect(consistencyText(closed(15, 2))).toBe("15 of 17 perfect days")
    expect(consistencyText(closed(17, 0))).toBe("17 of 17 perfect days")
    expect(consistencyText(closed(1, 0))).toBe("1 of 1 perfect day")
  })

  it("still counts perfect days at exactly half", () => {
    expect(consistencyText(closed(1, 1))).toBe("1 of 2 perfect days")
    expect(consistencyText(closed(8, 8))).toBe("8 of 16 perfect days")
  })

  it("counts tasks instead just below half, where a ratio would discourage", () => {
    expect(consistencyText(closed(8, 9, 0))).toBe("64 tasks done so far")
    expect(consistencyText(closed(2, 15, 5))).toBe("91 tasks done so far")
    expect(consistencyText(closed(0, 1, 1))).toBe("1 task done so far")
  })

  it("says nothing without closed days, and never says zero", () => {
    expect(consistencyText([])).toBeNull()
    expect(consistencyText(closed(0, 3, 0))).toBeNull()
  })

  it("counts a late joiner against their own closed days, not the challenge's", () => {
    // Joined on day 10 of the challenge; days 10, 11 and 12 are closed. Days 1-9 have no result for them.
    expect(consistencyText(closed(2, 1))).toBe("2 of 3 perfect days")
  })
})

describe("todayNotes (T-106)", () => {
  const notes = (over: Partial<Parameters<typeof todayNotes>[0]>) => todayNotes({ closed: [], streak: 0, streakProvisional: false, taskCount: 8, ...over })

  it("keeps the first day's wording, also for a late joiner's first day", () => {
    expect(notes({})).toEqual(["Finish all 8 to start your streak."])
    expect(notes({ taskCount: 0 })).toEqual([])
  })

  it("after a miss, gives one line with what stands and what's next", () => {
    expect(notes({ closed: closed(15, 2) })).toEqual(["15 of 17 perfect days. Finish today to start a new streak."])
    expect(notes({ closed: closed(2, 15, 5) })).toEqual(["91 tasks done so far. Finish today to start a new streak."])
    expect(notes({ closed: closed(0, 1, 0) })).toEqual(["Finish today to start a new streak."])
  })

  it("never blames", () => {
    for (const days of [closed(15, 2), closed(2, 15), closed(0, 1, 0)]) expect(notes({ closed: days }).join(" ")).not.toMatch(/lost|fail|broke|miss/i)
  })

  it("during a streak, shows consistency and keeps the provisional note as it was", () => {
    expect(notes({ closed: closed(3, 1), streak: 2 })).toEqual(["3 of 4 perfect days"])
    expect(notes({ closed: closed(3, 1), streak: 2, streakProvisional: true })).toEqual([
      "3 of 4 perfect days",
      "Streak is provisional: each day becomes final 24 hours after it closes.",
    ])
  })
})

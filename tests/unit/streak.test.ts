import { describe, expect, it } from "vitest"

import { addDays, type DateKey } from "@/lib/challenge/day"
import { runningStreak } from "@/lib/challenge/streak"

const date = (day: number): DateKey => addDays("2026-12-01", day - 1)
/** Two tasks a day: "x" both done, "." one of them, " " none. The last character is today. */
const streak = (days: string, finalDays: number[] = []) =>
  runningStreak({
    tasks: [...days].flatMap((mark, i) => [{ date: date(i + 1), done: mark !== " " }, { date: date(i + 1), done: mark === "x" }]),
    finalDays: finalDays.map(date),
    today: date(days.length),
  })

describe("runningStreak, for Today and Journey (D-055; was currentStreakOf, review 19 R1)", () => {
  it("counts perfect days back from yesterday, provisional while any of them isn't final", () => {
    expect(runningStreak({ tasks: [], finalDays: [], today: date(1) })).toEqual({ length: 0, provisional: false })
    expect(streak("xx ", [1])).toEqual({ length: 2, provisional: true })
    expect(streak("xx ", [1, 2])).toEqual({ length: 2, provisional: false })
  })

  it("stops at a missed day, and ignores provisional days outside the streak", () => {
    expect(streak("x.x ", [2, 3])).toEqual({ length: 1, provisional: false })
    expect(streak("x. ", [1])).toEqual({ length: 0, provisional: false })
  })

  it("counts today once all of its tasks are done, always as provisional, and never breaks on a day in progress", () => {
    expect(streak("xxx", [1, 2])).toEqual({ length: 3, provisional: true })
    expect(streak("xx.", [1, 2])).toEqual({ length: 2, provisional: false })
    expect(streak(".x", [1])).toEqual({ length: 1, provisional: true })
    expect(streak("x", [])).toEqual({ length: 1, provisional: true })
  })
})

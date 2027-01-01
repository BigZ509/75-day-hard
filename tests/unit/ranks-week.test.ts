import { describe, expect, it } from "vitest"

import { allRows, PAGE_ROWS } from "@/lib/ranks/all-rows"
import { rankDayLabel, weekDays, type RankTask } from "@/lib/ranks/week"

/** Tasks for one day: the first `done` of the XP values are finished. */
const day = (userId: string, n: number, xps: number[], done: number): RankTask[] => xps.map((xp, i) => ({ userId, day: n, xp, done: i < done }))
const XPS = [20, 15, 15, 10, 10, 10, 10, 10]

describe("weekDays (T-110, criterion 42)", () => {
  it("adds up each person's finished XP per day, and ticks only days that are over with everything done", () => {
    const tasks = [...day("ana", 15, XPS, 8), ...day("ana", 16, XPS, 2), ...day("ana", 17, XPS, 0), ...day("ana", 18, XPS, 8), ...day("ben", 16, XPS, 8)]
    const week = weekDays(tasks, ["ben", "ana"], 15, 21, 18)
    expect([...week.keys()]).toEqual(["ben", "ana"])
    expect(week.get("ana")).toEqual([
      { day: 15, xp: 100, status: "past", perfect: true },
      { day: 16, xp: 35, status: "past", perfect: false },
      { day: 17, xp: 0, status: "past", perfect: false },
      { day: 18, xp: 100, status: "today", perfect: false }, // the database decides a perfect day when it closes
      { day: 19, xp: 0, status: "upcoming", perfect: false },
      { day: 20, xp: 0, status: "upcoming", perfect: false },
      { day: 21, xp: 0, status: "upcoming", perfect: false },
    ])
    // Ben's goals counted from day 16: day 15 is no result, not a zero. Day 18 without tasks is still just today.
    expect(week.get("ben")!.slice(0, 4).map((d) => [d.status, d.xp, d.perfect])).toEqual([["none", 0, false], ["past", 100, true], ["none", 0, false], ["today", 0, false]])
  })

  it("has five days in week 11, all over once the challenge is", () => {
    const week = weekDays(day("ana", 75, XPS, 8), ["ana"], 71, 75, 76)
    expect(week.get("ana")!.map((d) => d.day)).toEqual([71, 72, 73, 74, 75])
    expect(week.get("ana")![4]).toEqual({ day: 75, xp: 100, status: "past", perfect: true })
  })

  it("leaves out people who aren't in the standings", () => {
    expect([...weekDays(day("gone", 1, XPS, 8), ["ana"], 1, 7, 3).keys()]).toEqual(["ana"])
  })

  it("names every cell for a screen reader", () => {
    const base = { day: 15, xp: 55, perfect: false }
    expect(rankDayLabel({ ...base, status: "past" })).toBe("Day 15, 55 XP")
    expect(rankDayLabel({ ...base, xp: 100, status: "past", perfect: true })).toBe("Day 15, 100 XP, perfect day")
    expect(rankDayLabel({ ...base, status: "today" })).toBe("Day 15, today, 55 XP so far")
    expect(rankDayLabel({ ...base, xp: 0, status: "upcoming" })).toBe("Day 15, upcoming")
    expect(rankDayLabel({ ...base, xp: 0, status: "none" })).toBe("Day 15, no result")
  })
})

describe("allRows", () => {
  it("reads on past the API's row limit, so a large squad's XP is never cut off", async () => {
    const all = Array.from({ length: PAGE_ROWS * 2 + 3 }, (_, i) => i)
    expect(await allRows("Test", async (from, to) => ({ data: all.slice(from, to + 1), error: null }))).toEqual(all)
  })

  it("throws on a failed page, instead of returning what it has", async () => {
    const page = async (from: number) => (from === 0 ? { data: Array(PAGE_ROWS).fill(0), error: null } : { data: null, error: { message: "network down" } })
    await expect(allRows("Rankings", page)).rejects.toThrow("Rankings: network down")
  })
})

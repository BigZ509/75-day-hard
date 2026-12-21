import { describe, expect, it } from "vitest"

import { currentWeek, weekCount, weekRange } from "@/lib/roadmaps/weeks"

// A 15-day roadmap: weeks 1 and 2 are full, week 3 is the single day 2030-03-18.
const START = "2030-03-04"
const END = "2030-03-18"

describe("weekCount", () => {
  it("counts a partial week as a whole week", () => {
    expect(weekCount(START, START)).toBe(1)
    expect(weekCount(START, "2030-03-10")).toBe(1)
    expect(weekCount(START, END)).toBe(3)
  })
})

describe("weekRange", () => {
  it("starts week 1 on the start date and spans seven days", () => {
    expect(weekRange(START, 1)).toEqual({ from: "2030-03-04", to: "2030-03-10" })
    expect(weekRange(START, 2)).toEqual({ from: "2030-03-11", to: "2030-03-17" })
  })
})

describe("currentWeek", () => {
  it("is week 1 from the start date through day 7, and week 2 on day 8", () => {
    expect(currentWeek(START, END, "2030-03-04")).toBe(1)
    expect(currentWeek(START, END, "2030-03-10")).toBe(1)
    expect(currentWeek(START, END, "2030-03-11")).toBe(2)
  })

  it("is the partial last week on the end date", () => {
    expect(currentWeek(START, END, END)).toBe(3)
  })

  it("is null before the start and after the end", () => {
    expect(currentWeek(START, END, "2030-03-03")).toBeNull()
    expect(currentWeek(START, END, "2030-03-19")).toBeNull()
  })
})

import { describe, expect, it } from "vitest"

import { roadmapProgress } from "@/lib/roadmaps/progress"

describe("roadmapProgress", () => {
  it("is 0% when there are no required tasks", () => {
    expect(roadmapProgress([])).toEqual({ done: 0, total: 0, percent: 0 })
    expect(roadmapProgress([{ done: true, optional: true }])).toEqual({ done: 0, total: 0, percent: 0 })
  })

  it("counts required tasks only: 4 of 8 is 50% whatever the optional tasks say", () => {
    const required = [true, true, true, true, false, false, false, false].map((done) => ({ done }))
    const optional = [{ done: true, optional: true }, { done: false, optional: true }]
    expect(roadmapProgress([...required, ...optional])).toEqual({ done: 4, total: 8, percent: 50 })
  })

  it("rounds down, so two of three tasks is 66% rather than 67%", () => {
    expect(roadmapProgress([{ done: true }, { done: true }, { done: false }]).percent).toBe(66)
  })

  it("is 100% when every required task is done, even with optional tasks open", () => {
    expect(roadmapProgress([{ done: true }, { done: true, optional: false }, { done: false, optional: true }])).toEqual({
      done: 2,
      total: 2,
      percent: 100,
    })
  })
})

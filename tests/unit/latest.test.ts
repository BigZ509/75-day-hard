import { describe, expect, it } from "vitest"

import { latestOnly } from "@/lib/util/latest"

describe("latestOnly (review T-103 stage A, R4)", () => {
  it("lets only the newest of overlapping requests count, whatever order they finish in", () => {
    const latest = latestOnly()
    const first = latest.begin()
    const second = latest.begin()
    expect(latest.isCurrent(second)).toBe(true) // the newer choice finishes first: it counts
    expect(latest.isCurrent(first)).toBe(false) // the older one finishing later is ignored
  })
})

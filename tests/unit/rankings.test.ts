import { describe, expect, it } from "vitest"

import { parseWeek, podiumRows, type Standing } from "@/features/rankings/queries"

describe("parseWeek", () => {
  it("accepts whole weeks 1 to 11 and treats anything else as the current week", () => {
    expect([parseWeek("1"), parseWeek("11"), parseWeek(["3", "4"])]).toEqual([1, 11, 3])
    for (const bad of [undefined, "", "0", "12", "-1", "2.5", "1e1", "abc", "007"]) expect(parseWeek(bad), String(bad)).toBeNull()
  })
})

describe("podiumRows (review 10 R1)", () => {
  const rows = (...ranks: number[]): Standing[] => ranks.map((rank, i) => ({ userId: `u${i}`, name: `M${i}`, xp: 100 - rank, perfectDays: 0, rank }))

  it("shows a podium when the top places are distinct", () => {
    expect(podiumRows(rows(1, 2, 3, 4))?.map((r) => r.userId)).toEqual(["u0", "u1", "u2"])
    expect(podiumRows(rows(1, 2))?.length).toBe(2)
    expect(podiumRows(rows(1, 2, 3, 3))).toBeNull() // a 4th member shares 3rd place: nobody may be dropped
  })

  it("shows no podium when a tie would drop someone from it", () => {
    for (const ranks of [[1, 1, 3], [1, 2, 2], [1, 1, 1, 1], [1, 1]]) expect(podiumRows(rows(...ranks)), ranks.join()).toBeNull()
    expect(podiumRows([])).toBeNull()
  })
})

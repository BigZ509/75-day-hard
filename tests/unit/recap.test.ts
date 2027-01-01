import { describe, expect, it } from "vitest"

import { recapText, weekJustEnded, type WeeklyRecap } from "@/lib/challenge/recap"

const recap = (over: Partial<WeeklyRecap> = {}): WeeklyRecap => ({
  week: 3, firstDay: 15, lastDay: 21, status: "final", perfectDays: 20, possibleDays: 35, tasksDone: 240, tasksPossible: 280,
  first: [{ userId: "ben", name: "Ben" }], mine: { perfectDays: 5, tasksDone: 50 }, photo: null, ...over,
})
const ben = { userId: "ben", name: "Ben" }
const ana = { userId: "ana", name: "Ana" }
const me = { userId: "me", name: "Me" }
const firstLine = (first: WeeklyRecap["first"]) => recapText(recap({ first }), "me").first

describe("weekJustEnded (T-109)", () => {
  it("names the finished week on the first day of the next one only", () => {
    expect([1, 2, 7, 8, 9, 14, 15, 71].map(weekJustEnded)).toEqual([null, null, null, 1, null, null, 2, 10])
  })
})

describe("recapText (T-109)", () => {
  it("gives the squad's totals, first place, your own days and a look ahead", () => {
    expect(recapText(recap(), "me")).toEqual({
      squad: ["20 of 35 perfect days", "240 of 280 tasks done"],
      first: "Ben finished first",
      mine: "You had 5 perfect days",
      ending: "Week 4 starts fresh for everyone.",
    })
  })

  it("shares first place, with the viewer last", () => {
    expect(firstLine([me])).toBe("You finished first")
    expect(firstLine([me, ben])).toBe("Ben and you finished first together")
    expect(firstLine([ana, me, ben])).toBe("Ana, Ben and you finished first together")
    expect(firstLine([ana, ben])).toBe("Ana and Ben finished first together")
    expect(firstLine([])).toBeNull()
  })

  it("never shows a zero: tasks stand in for perfect days, and nothing stands in for nothing", () => {
    const text = recapText(recap({ perfectDays: 0, mine: { perfectDays: 0, tasksDone: 1 } }), "me")
    expect([text.squad, text.mine]).toEqual([["240 of 280 tasks done"], "You finished 1 task"])
    expect(recapText(recap({ mine: { perfectDays: 0, tasksDone: 0 } }), "me").mine).toBeNull()
    expect(recapText(recap({ mine: { perfectDays: 1, tasksDone: 9 } }), "me").mine).toBe("You had 1 perfect day")
  })

  it("keeps a week without activity short and kind, and ends the last week as the last", () => {
    expect(recapText(recap({ week: 5, tasksDone: 0, perfectDays: 0, first: [], mine: { perfectDays: 0, tasksDone: 0 } }), "me")).toEqual({
      squad: ["A quiet week."], first: null, mine: null, ending: "Week 6 starts fresh for everyone.",
    })
    expect(recapText(recap({ week: 11 }), "me").ending).toBe("That was the last week. Well done, everyone.")
  })
})

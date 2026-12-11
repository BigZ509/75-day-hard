import { describe, expect, it } from "vitest"

import { isDateKey } from "@/lib/challenge/day"
import { RULES_STATUS, SLOT_LABELS, SLOTS } from "@/lib/challenge/slots"
import { MOCK_NOTICE, mockToday } from "@/lib/mock/today"

describe("kit contract and mock fixture", () => {
  it("still marks the rules as proposed (no silent approval)", () => {
    expect(RULES_STATUS).toMatch(/proposed/i)
  })

  it("has unique slot ids, each with display copy", () => {
    const ids = SLOTS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of ids) expect(SLOT_LABELS[id], id).toBeDefined()
  })

  it("only references real slots and valid date keys", () => {
    const ids = new Set(SLOTS.map((s) => s.id))
    for (const id of mockToday.completedSlotIds) expect(ids.has(id), id).toBe(true)
    for (const day of [mockToday.startDate, mockToday.today, ...mockToday.perfectDays]) expect(isDateKey(day), day).toBe(true)
  })

  it("labels itself as mock data", () => {
    expect(MOCK_NOTICE).toMatch(/mock data/i)
  })
})

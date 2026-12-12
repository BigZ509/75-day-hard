import { describe, expect, it } from "vitest"

import { challengeErrorMessage } from "@/lib/challenge/errors"
import { MINUTES_MAX, MINUTES_MIN, presetTargets, TARGET_MAX } from "@/lib/challenge/presets"
import { SLOTS } from "@/lib/challenge/slots"

describe("presetTargets", () => {
  it("gives every rules slot a starting goal from the kit, with minutes only on the personal track", () => {
    for (const preset of ["student", "trucker"] as const) {
      const targets = presetTargets(preset)
      expect(Object.keys(targets).sort()).toEqual(SLOTS.map((s) => s.id).sort())
      for (const slot of SLOTS) {
        const t = targets[slot.id]
        expect(t.target.length, slot.id).toBeGreaterThan(0)
        expect(t.target.length, slot.id).toBeLessThanOrEqual(TARGET_MAX)
        if (slot.track === "personal") expect(t.minutes).toBeGreaterThanOrEqual(MINUTES_MIN)
        if (slot.track === "personal") expect(t.minutes).toBeLessThanOrEqual(MINUTES_MAX)
        else expect(t.minutes, slot.id).toBeUndefined()
      }
    }
    expect(presetTargets("trucker").reading.target).toMatch(/audiobook/i)
  })
})

describe("challengeErrorMessage", () => {
  it("maps known codes and hides anything else", () => {
    expect(challengeErrorMessage({ message: "challenge_started" })).toMatch(/has started/)
    expect(challengeErrorMessage({ message: "duplicate key value violates unique constraint" })).toBe("Something went wrong. Try again.")
  })
})

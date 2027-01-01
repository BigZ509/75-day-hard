import { describe, expect, it } from "vitest"

import { clockLabel, lightAt, minuteOfDay } from "@/lib/challenge/light"
import { rollLine, rollMembers } from "@/lib/challenge/roll"
import { photoUrl } from "@/lib/proof/url"

describe("the color of a finished frame (T-110)", () => {
  it("keeps its text readable at every minute of the day", () => {
    const low = Array.from({ length: 1440 }, (_, minute) => ({ minute, contrast: lightAt(minute).contrast })).filter((l) => l.contrast < 4.5)
    expect(low).toEqual([])
  })

  it("depends on the time only, and changes over the day", () => {
    expect(lightAt(600)).toEqual(lightAt(600))
    expect(new Set([360, 600, 780, 1050, 1110, 1320].map((m) => lightAt(m).color)).size).toBe(6)
    expect(lightAt(1440)).toEqual(lightAt(0))
  })

  it("reads the clock of the challenge's zone, daylight saving included", () => {
    expect(minuteOfDay("2026-12-22T23:24:00Z", "America/New_York")).toBe(18 * 60 + 24)
    expect(minuteOfDay("2026-07-22T23:24:00Z", "America/New_York")).toBe(19 * 60 + 24)
    expect(minuteOfDay("2026-12-22T05:00:00Z", "America/New_York")).toBe(0)
  })
})

describe("clockLabel", () => {
  it("writes the time the way the app does", () => {
    expect([0, 65, 720, 1085, 1439].map(clockLabel)).toEqual(["12:00 AM", "1:05 AM", "12:00 PM", "6:05 PM", "11:59 PM"])
  })
})

describe("the squad's roll", () => {
  it("says how far the squad is together, before, at and after halfway", () => {
    expect(rollLine(0, 40)).toBe("20 more to reach halfway.")
    expect(rollLine(13, 40)).toBe("7 more to reach halfway.")
    expect(rollLine(20, 40)).toBe("Halfway. 20 to go for a full roll.")
    expect(rollLine(25, 40)).toBe("Past halfway. 15 to go for a full roll.")
    expect(rollLine(40, 40)).toBe("Full roll. All 40.")
  })

  it("counts active members whose approved goals are in force, so someone in setup doesn't lower it", () => {
    const approved = [
      { userId: "a", effectiveWeek: 1 },
      { userId: "a", effectiveWeek: 4 }, // a later change of goals is still one person
      { userId: "b", effectiveWeek: 4 }, // starts next week
      { userId: "gone", effectiveWeek: 1 },
    ]
    expect(rollMembers(["a", "b", "waiting"], approved, 3)).toEqual(["a"])
    expect(rollMembers(["a", "b", "waiting"], approved, 4)).toEqual(["a", "b"])
  })
})

describe("photoUrl", () => {
  it("always goes through the access-checked route, with an optional size", () => {
    expect(photoUrl("challenge/a/user/b/c.jpg")).toBe("/api/photo?path=challenge%2Fa%2Fuser%2Fb%2Fc.jpg")
    expect(photoUrl("challenge/a/user/b/c.jpg", "small")).toBe("/api/photo?path=challenge%2Fa%2Fuser%2Fb%2Fc.jpg&size=small")
  })
})

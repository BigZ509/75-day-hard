import { describe, expect, it } from "vitest"

import { checkInRow, toCheckInMilestones } from "@/lib/adapters/trophy"
import { MILESTONE_DAYS, MILESTONE_LABELS } from "@/lib/challenge/slots"
import { challengeStatus, zeroStreakLabel } from "@/lib/challenge/status"
import { splitAtLastUnread } from "@/lib/feed/format"
import { activeTab } from "@/lib/nav"
import { ordinal, ownWeek } from "@/lib/rankings"
import { initialOf } from "@/lib/util/initial"

describe("checkInRow (D-042)", () => {
  const row = (checkedIn: number[], day: number) => checkInRow(toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, checkedIn, "2026-11-24"), day)

  it("counts down to the next check-in and flags its own day", () => {
    expect(row([], 1)).toEqual({ day: 1, when: "Today", isToday: true })
    expect(row([], 4)).toEqual({ day: 7, when: "In 3 days", isToday: false })
    expect(row([], 6)).toEqual({ day: 7, when: "Tomorrow", isToday: false })
    expect(row([], 7)?.isToday).toBe(true)
  })

  it("gives way to the milestone card after the first check-in, even on a later check-in day", () => {
    expect(row([1], 1)).toBeNull()
    expect(row([1], 7)).toBeNull()
  })

  it("is null when no check-in is left", () => {
    expect(checkInRow(toCheckInMilestones([1, 7], MILESTONE_LABELS, [], "2026-11-24"), 8)).toBeNull()
  })
})

describe("challengeStatus and zeroStreakLabel", () => {
  it("names the day, the countdown or the end", () => {
    expect(challengeStatus("2026-12-13", "2026-12-13")).toBe("Day 1 of 75")
    expect(challengeStatus("2026-12-13", "2027-02-25")).toBe("Day 75 of 75")
    expect(challengeStatus("2026-12-13", "2027-02-26")).toBe("75 days complete")
    expect(challengeStatus("2026-12-13", "2026-12-12")).toBe("Starts tomorrow")
    expect(challengeStatus("2026-12-13", "2026-12-10")).toBe("Starts in 3 days")
  })

  it("never shows a zero streak as a number, and promises tonight only while the challenge runs", () => {
    expect([0, 1, 75, 76].map((day) => zeroStreakLabel(day))).toEqual(["Streak starts on day 1", "Streak starts tonight", "Streak starts tonight", "No active streak"])
  })
})

describe("splitAtLastUnread (D3)", () => {
  const feed = ["d", "c", "b", "a"].map((id) => ({ id }))
  const ids = (events: { id: string }[]) => events.map((e) => e.id).join("")

  it("keeps the order and every event, with read events between unread ones staying in New", () => {
    const { recent, earlier } = splitAtLastUnread(feed, new Set(["d", "b"]))
    expect([ids(recent), ids(earlier)]).toEqual(["dcb", "a"])
  })

  it("has no New part when everything is read, and no Earlier part when the oldest is unread", () => {
    expect(splitAtLastUnread(feed, new Set())).toEqual({ recent: [], earlier: feed })
    expect(splitAtLastUnread(feed, new Set(["a"]))).toEqual({ recent: feed, earlier: [] })
  })
})

describe("activeTab (D9)", () => {
  it("marks You on roadmaps and challenge pages, and the tab itself elsewhere", () => {
    for (const path of ["/profile", "/roadmaps", "/roadmaps/abc", "/challenge/rules", "/challenge/goals"]) expect(activeTab(path), path).toBe("/profile")
    expect([activeTab("/today"), activeTab("/journey"), activeTab("/friends/photos")]).toEqual(["/today", "/journey", "/friends"])
  })

  it("matches whole path segments only", () => {
    expect([activeTab("/roadmaps-old"), activeTab("/todayish"), activeTab("/")]).toEqual([null, null, null])
  })
})

describe("ownWeek (D-044)", () => {
  const standings = [
    { userId: "bob", name: "Bob", xp: 100, perfectDays: 1, rank: 1 },
    { userId: "me", name: "Alice", xp: 55, perfectDays: 0, rank: 2 },
  ]

  it("carries the member's own place and XP and nothing about anyone else", () => {
    expect(ownWeek(standings, "me")).toEqual({ place: "2nd", xp: 55 })
    expect(ownWeek(standings, "someone-else")).toBeNull()
  })

  it("writes ordinals, including the teens", () => {
    expect([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 101, 111].map(ordinal)).toEqual(["1st", "2nd", "3rd", "4th", "10th", "11th", "12th", "13th", "21st", "22nd", "23rd", "101st", "111th"])
  })
})

describe("initialOf", () => {
  it("uses the first whole character, uppercase", () => {
    expect([initialOf("alice"), initialOf("  bob"), initialOf("😀 Sam"), initialOf("")]).toEqual(["A", "B", "😀", "?"])
  })
})

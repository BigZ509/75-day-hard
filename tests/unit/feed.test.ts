import { describe, expect, it } from "vitest"

import { describeEvent, formatEventTime, type FeedEvent } from "@/lib/feed/format"

const event = (type: FeedEvent["type"], payload: Record<string, unknown>, isMe = false): FeedEvent => ({
  id: "e", type, actorName: "Bob", isMe, payload, createdAt: "2026-12-12T14:41:00Z",
})

describe("describeEvent", () => {
  it("says who did what, with XP only", () => {
    expect(describeEvent(event("task_completed", { slot_id: "reading", xp: 10 }))).toEqual({ text: "Bob completed Reading", detail: "+10 XP" })
    expect(describeEvent(event("member_joined", {}))).toEqual({ text: "Bob joined the squad" })
    expect(describeEvent(event("member_joined", { created_squad: true }, true))).toEqual({ text: "You started the squad" })
    expect(describeEvent(event("goals_approved", { effective_week: 1 }))).toEqual({ text: "Bob's goals were approved", detail: "from week 1" })
    expect(describeEvent(event("goals_approved", { effective_week: 3 }, true)).text).toBe("Your goals were approved")
  })

  it("announces perfect days with the streak, and a closed day's misses by name and category only (M2 stage B)", () => {
    const later = new Date("2026-12-14T00:00:00Z") // over 24 hours after the event: the day is final
    expect(describeEvent(event("perfect_day", { day: 1, streak: 1 }), later)).toEqual({ text: "Bob had a perfect day", detail: "Day 1" })
    expect(describeEvent(event("perfect_day", { day: 5, streak: 3 }, true), later)).toEqual({ text: "You had a perfect day", detail: "Day 5 · 3-day streak" })
    const closed = {
      ...event("day_missed", { day: 2 }),
      missed: [
        { name: "Dave", isMe: false, slots: ["reading", "workout"] },
        { name: "Eve", isMe: true, slots: ["career", "hydration", "movement", "nutrition", "personal_growth", "reading", "reflection", "workout"] },
      ],
    }
    expect(describeEvent(closed)).toEqual({ text: "Day 2 closed", detail: "Dave missed Reading, Workout · You missed every task" })
  })

  it("announces a reached milestone by its day only (check-in answers are private)", () => {
    expect(describeEvent(event("milestone_reached", { day: 7 }))).toEqual({ text: "Bob reached the day 7 milestone" })
    expect(describeEvent(event("milestone_reached", { day: 1 }, true)).text).toBe("You reached the day 1 milestone")
  })

  it("labels a perfect day's streak provisional for the 24 hours its day can still change (review 07 R2)", () => {
    const perfect = event("perfect_day", { day: 5, streak: 3 }) // created 2026-12-12T14:41:00Z
    expect(describeEvent(perfect, new Date("2026-12-13T14:40:59Z")).detail).toBe("Day 5 · 3-day streak · provisional")
    expect(describeEvent(perfect, new Date("2026-12-13T14:41:00Z")).detail).toBe("Day 5 · 3-day streak")
  })
})

describe("formatEventTime", () => {
  const now = new Date("2026-12-12T20:00:00Z") // 3 PM in New York
  it("shows the time for today, 'Yesterday', then a date, in the squad's zone", () => {
    expect(formatEventTime("2026-12-12T14:41:00Z", "America/New_York", now)).toBe("9:41 AM")
    expect(formatEventTime("2026-12-11T15:00:00Z", "America/New_York", now)).toBe("Yesterday")
    expect(formatEventTime("2026-12-09T15:00:00Z", "America/New_York", now)).toBe("Dec 9")
    // 02:00 UTC on Dec 12 is still Dec 11 in New York.
    expect(formatEventTime("2026-12-12T02:00:00Z", "America/New_York", now)).toBe("Yesterday")
  })

  it("means the previous calendar day across DST changes, not 24 hours ago (final review R4)", () => {
    // Spring forward (Mar 8, 2026 has 23 hours): 23:30 on Mar 8 is "Yesterday" at 00:30 on Mar 9.
    expect(formatEventTime("2026-03-09T03:30:00Z", "America/New_York", new Date("2026-03-09T04:30:00Z"))).toBe("Yesterday")
    // Fall back (Nov 1, 2026 has 25 hours): 00:30 on Nov 1 is "Yesterday" at 23:30 on Nov 2.
    expect(formatEventTime("2026-11-01T04:30:00Z", "America/New_York", new Date("2026-11-03T04:30:00Z"))).toBe("Yesterday")
  })
})

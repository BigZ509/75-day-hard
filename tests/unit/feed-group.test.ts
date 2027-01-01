import { describe, expect, it } from "vitest"

import type { FeedEvent } from "@/lib/feed/format"
import { splitAtLastUnread } from "@/lib/feed/format"
import { groupFeed, howFar, olderHref, rowsWanted, unreadEntries, wholeDaysEnd, type FeedEntry } from "@/lib/feed/group"
import { batches } from "@/lib/util/batches"

const NY = "America/New_York"
const event = (id: string, actorId: string | null, createdAt: string, type: FeedEvent["type"] = "task_completed", payload: Record<string, unknown> = { slot_id: "reading", xp: 10 }): FeedEvent => ({
  id, type, actorId, actorName: actorId ?? "A former member", isMe: false, payload, createdAt,
})
/** "ann:ab" for a group with tasks a and b, or the event's own id. */
const shape = (entries: FeedEntry[]) => entries.map((e) => (e.kind === "tasks" ? `${e.id.split(":")[0]}:${e.tasks.map((t) => t.id).join("")}` : e.id))

describe("groupFeed (T-107)", () => {
  it("makes one card per person and day, even when two people's tasks alternate", () => {
    const feed = [event("a", "ann", "2026-12-12T18:00:00Z"), event("b", "bob", "2026-12-12T17:00:00Z"), event("c", "ann", "2026-12-12T16:00:00Z"), event("d", "bob", "2026-12-12T15:00:00Z")]
    const entries = groupFeed(feed, NY)
    expect(shape(entries)).toEqual(["ann:ac", "bob:bd"]) // placed by each group's latest task
    expect(entries.map((e) => e.kind === "tasks" && e.xp)).toEqual([20, 20])
  })

  it("splits at midnight in the squad's zone, not at UTC midnight", () => {
    const feed = [event("a", "ann", "2026-12-13T05:01:00Z"), event("b", "ann", "2026-12-13T04:59:00Z"), event("c", "ann", "2026-12-12T23:00:00Z")]
    expect(shape(groupFeed(feed, NY))).toEqual(["ann:a", "ann:bc"]) // 05:00 UTC is midnight in New York
    expect(shape(groupFeed(feed, "UTC"))).toEqual(["ann:ab", "ann:c"])
  })

  it("keeps people with the same name apart, and never groups anything but tasks", () => {
    const same = [event("a", "1", "2026-12-12T18:00:00Z"), event("b", "2", "2026-12-12T17:00:00Z")].map((e) => ({ ...e, actorName: "Sam" }))
    expect(groupFeed(same, NY)).toHaveLength(2)
    const special = (["member_joined", "goals_approved", "perfect_day", "milestone_reached"] as const).map((type, i) => event(type, "ann", `2026-12-12T1${8 - i}:30:00Z`, type, {}))
    const feed = [event("a", "ann", "2026-12-12T19:00:00Z"), ...special, event("b", "ann", "2026-12-12T12:00:00Z")]
    expect(shape(groupFeed(feed, NY))).toEqual(["ann:ab", "member_joined", "goals_approved", "perfect_day", "milestone_reached"])
  })

  it("puts 'day closed' below the perfect days of the same closing, whatever order they arrive in", () => {
    const at = "2026-12-13T05:00:01Z"
    const feed = [
      event("closed5", null, at, "day_missed", { day: 5 }),
      event("perfect4", "bob", at, "perfect_day", { day: 4 }),
      event("perfect5", "ann", at, "perfect_day", { day: 5 }),
      event("older", "bob", "2026-12-12T20:00:00Z", "member_joined"),
    ]
    for (const order of [feed, [...feed].reverse()]) expect(shape(groupFeed(order, NY))).toEqual(["perfect5", "perfect4", "closed5", "older"])
  })

  it("loses and repeats nothing", () => {
    const feed = Array.from({ length: 60 }, (_, i) => event(`e${i}`, ["ann", "bob", "cat"][i % 3], new Date(Date.UTC(2026, 11, 12) - i * 3_600_000).toISOString(), i % 7 === 0 ? "perfect_day" : "task_completed"))
    const ids = groupFeed(feed, NY).flatMap((e) => (e.kind === "tasks" ? e.tasks.map((t) => t.id) : [e.id]))
    expect(ids.sort()).toEqual(feed.map((e) => e.id).sort())
  })
})

describe("unread groups (T-107)", () => {
  it("marks a card unread if any task in it is, and New ends at the last unread card", () => {
    const entries = groupFeed([event("a", "ann", "2026-12-12T18:00:00Z"), event("b", "bob", "2026-12-12T17:00:00Z"), event("c", "ann", "2026-12-12T16:00:00Z"), event("d", "cat", "2026-12-12T15:00:00Z")], NY)
    const unread = unreadEntries(entries, new Set(["c"]))
    expect([...unread]).toEqual(["ann:2026-12-12"])
    const { recent, earlier } = splitAtLastUnread(entries, unread)
    expect([shape(recent), shape(earlier)]).toEqual([["ann:ac"], ["bob:b", "cat:d"]])
  })
})

describe("wholeDaysEnd", () => {
  const day = (s: string) => s[0]
  it("keeps at least the limit and finishes the day it falls in", () => {
    expect(wholeDaysEnd(["3a", "3b", "2a", "2b", "2c", "1a"], 3, day)).toBe(5)
    expect(wholeDaysEnd(["3a", "3b", "2a"], 2, day)).toBe(2) // the limit already ends a day
  })
  it("is null while the day may go on, or when there are no more rows", () => {
    expect(wholeDaysEnd(["3a", "2a", "2b", "2c"], 2, day)).toBeNull()
    expect(wholeDaysEnd(["3a"], 5, day)).toBeNull()
  })
})

describe("how far back an address reads (T-113)", () => {
  const steps = (older: string | string[] | undefined) => howFar({ older }, 1).limit - 1
  it("still understands links with a number of steps, small whole numbers only", () => {
    expect([steps("2"), steps(["3", "4"]), steps(undefined), steps("-1"), steps("99"), steps("100"), steps("999"), steps("12345"), steps("x")]).toEqual([2, 3, 0, 0, 99, 100, 999, 0, 0])
    expect(howFar({ older: "2" }, 60)).toEqual({ limit: 180, past: null })
  })

  it("continues from a time, and starts at the newest for anything that isn't one", () => {
    const past = "2026-10-30T18:00:00.123Z"
    expect(howFar({ past, older: "4" }, 60)).toEqual({ limit: 60, past })
    for (const bad of ["", "yesterday", "2026-10-30", "2026-13-45T18:00:00.123Z", `${past}")`, "2026-10-30T18:00:00.123+02:00"]) expect(howFar({ past: bad }, 60), bad).toEqual({ limit: 60, past: null })
  })

  it("links to a time that its own reading counts as shown, with the database's microseconds", () => {
    const oldest = "2026-10-30T18:00:00.123456+00:00"
    const href = olderHref("/friends", oldest)
    expect(href).toBe("/friends?past=2026-10-30T18:00:00.123Z")
    const { past } = howFar(Object.fromEntries(new URL(href, "http://app").searchParams), 60)
    const times = ["2026-10-30T18:00:01+00:00", oldest, oldest, "2026-10-30T18:00:00.122+00:00"]
    expect(rowsWanted(times, { limit: 60, past })).toBe(3 + 60)
    expect(rowsWanted(times.slice(0, 3), { limit: 60, past })).toBe(3 + 60) // more than there are: read on
    expect(rowsWanted(times, { limit: 60, past: null })).toBe(60)
  })
})

describe("batches", () => {
  it("covers every item once", () => {
    expect(batches([1, 2, 3, 4, 5], 2)).toEqual([[1, 2], [3, 4], [5]])
    expect(batches([])).toEqual([])
  })
})

import { describe, expect, it } from "vitest"

import { SLOTS } from "@/lib/challenge/slots"
import type { TaskPhoto } from "@/lib/feed/photos"
import { squadCount, squadToday } from "@/lib/feed/squad-today"

const members = [
  { userId: "ann", handle: "Ann" },
  { userId: "bob", handle: "Bob" },
]
const both = new Set(["ann", "bob"])
const task = (userId: string, slotId: string, completedAt: string) => ({ id: `${userId}-${slotId}`, userId, slotId, completedAt })
const photo: TaskPhoto = { id: "p", userId: "bob", name: "Bob", isMe: false, slotId: "workout", day: 3, createdAt: "2026-12-12T12:00:00Z", eventId: "e" }
const build = (over: Partial<Parameters<typeof squadToday>[0]>) => squadToday({ members, myUserId: "ann", finished: [], photos: new Map(), withGoals: both, ...over })

describe("squadToday (T-110)", () => {
  it("lists each person's finished tasks in the order they finished them, whatever order they arrive in", () => {
    const [, bob] = build({
      finished: [
        task("bob", "reading", "2026-12-12T15:00:00.5+00:00"), // Postgres writes fractions only when there are any
        task("ann", "movement", "2026-12-12T13:00:00+00:00"),
        task("bob", "workout", "2026-12-12T15:00:00+00:00"),
        task("bob", "hydration", "2026-12-12T09:00:00+00:00"),
      ],
    })
    expect(bob.tasks.map((t) => t.slotId)).toEqual(["hydration", "workout", "reading"])
    expect([bob.done, bob.total, bob.perfect]).toEqual([3, 8, false])
  })

  it("keeps the order fixed when tasks finished at the same instant", () => {
    const at = "2026-12-12T15:00:00+00:00"
    const slots = SLOTS.map((s) => s.id)
    const order = (ids: string[]) => build({ finished: ids.map((id) => task("bob", id, at)) })[1].tasks.map((t) => t.slotId)
    expect(order([...slots].reverse())).toEqual(order(slots))
  })

  it("keeps everyone in roster order, also with nothing done, and marks the viewer", () => {
    const rows = build({ finished: [task("bob", "reading", "2026-12-12T15:00:00Z")] })
    expect(rows.map((r) => [r.name, r.isMe, r.done, r.total])).toEqual([["Ann", true, 0, 8], ["Bob", false, 1, 8]])
  })

  it("is perfect only with all eight, and never for someone without approved goals", () => {
    const all = SLOTS.map((s) => task("bob", s.id, "2026-12-12T15:00:00Z"))
    expect(build({ finished: all })[1].perfect).toBe(true)
    expect(build({ finished: all.slice(1) })[1].perfect).toBe(false)
    expect(build({ withGoals: new Set(["ann"]) })[1]).toMatchObject({ done: 0, total: 0, perfect: false })
  })

  it("adds a photo only where one was given; any other task looks exactly like one without a photo", () => {
    const at = "2026-12-12T15:00:00Z"
    const [, bob] = build({ finished: [task("bob", "workout", at), task("bob", "movement", at)], photos: new Map([["bob-workout", photo]]) })
    expect(bob.tasks.find((t) => t.slotId === "workout")).toStrictEqual({ slotId: "workout", completedAt: at, photo })
    expect(bob.tasks.find((t) => t.slotId === "movement")).toStrictEqual({ slotId: "movement", completedAt: at }) // no extra key
  })

  it("counts the squad like the roll on Today: 8 for each member with goals in force, and nobody else's tasks", () => {
    const finished = [task("ann", "reading", "2026-12-12T15:00:00Z"), task("bob", "reading", "2026-12-12T15:00:00Z"), task("bob", "workout", "2026-12-12T15:00:00Z")]
    expect(squadCount(build({ finished }))).toEqual({ done: 3, total: 16 })
    expect(squadCount(build({ finished, withGoals: new Set(["ann"]) }))).toEqual({ done: 1, total: 8 })
    expect(squadCount([])).toEqual({ done: 0, total: 0 })
  })

  it("ignores tasks of people who are no longer in the squad", () => {
    expect(build({ finished: [task("gone", "reading", "2026-12-12T15:00:00Z")] }).map((r) => r.done)).toEqual([0, 0])
  })
})

import { describe, expect, it } from "vitest"

import { photosByDay, type TaskPhoto } from "@/lib/feed/photos"

const photo = (id: string, day: number): TaskPhoto => ({ id, day, userId: "bob", name: "Bob", isMe: false, slotId: "workout", createdAt: "2026-12-12T12:00:00Z", eventId: null })

describe("photosByDay (T-108)", () => {
  it("groups by challenge day, latest first, keeping each day's order", () => {
    const days = photosByDay([photo("d", 4), photo("c", 4), photo("b", 3), photo("a", 1)])
    expect(days.map((d) => [d.day, d.photos.map((p) => p.id).join("")])).toEqual([[4, "dc"], [3, "b"], [1, "a"]])
  })

  it("puts a photo stored late under its own challenge day, and every photo exactly once", () => {
    const days = photosByDay([photo("late", 2), photo("x", 3), photo("y", 2)])
    expect(days.map((d) => [d.day, d.photos.map((p) => p.id)])).toEqual([[3, ["x"]], [2, ["late", "y"]]])
    expect(photosByDay([])).toEqual([])
  })
})

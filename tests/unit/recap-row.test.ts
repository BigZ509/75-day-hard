import { afterEach, describe, expect, it, vi } from "vitest"

import { getRecapRow } from "@/features/recap/queries"
import { recapPhotoText } from "@/lib/challenge/recap"

const photo = { path: "challenge/c/user/u/p.jpg", user_id: "ben", name: "Ben", slot_id: "workout", day: 4, reactions: 2 }
const recap = (p: unknown) => ({ week: 1, first_day: 1, last_day: 7, status: "provisional", perfect_days: 1, possible_days: 7, tasks_done: 9, tasks_possible: 56, first: [], mine: { perfect_days: 0, tasks_done: 0 }, photo: p })

function client(answer: { data?: unknown; error?: { message: string } }) {
  const rpc = vi.fn(async () => ({ data: null, error: null, ...answer }))
  return { rpc, supabase: { rpc } as never }
}

afterEach(() => vi.restoreAllMocks())

describe("getRecapRow (T-110, criterion 51)", () => {
  it("gives the finished week and its most loved photo on the first day of the next week", async () => {
    const { supabase, rpc } = client({ data: recap(photo) })
    expect(await getRecapRow(supabase, "c", "me", 8)).toEqual({
      week: 1,
      href: "/rankings?week=1",
      photo: { path: photo.path, url: `/api/photo?path=${encodeURIComponent(photo.path)}`, userId: "ben", name: "Ben", isMe: false, slotId: "workout", day: 4, reactions: 2 },
    })
    expect(rpc).toHaveBeenCalledExactlyOnceWith("get_weekly_recap", { p_challenge_id: "c", p_week: 1 })
  })

  it("is null on every other day, without asking the database", async () => {
    const { supabase, rpc } = client({ data: recap(photo) })
    for (const day of [0, 1, 2, 7, 9, 14, 75, 76]) expect(await getRecapRow(supabase, "c", "me", day), `day ${day}`).toBeNull()
    expect(rpc).not.toHaveBeenCalled()
  })

  it("is null until the closing job has closed the week, which isn't an error (T-113)", async () => {
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await getRecapRow(client({ error: { message: "invalid_week" } }).supabase, "c", "me", 8)).toBeNull()
    expect(logged).not.toHaveBeenCalled()
  })

  it("keeps the row without a photo when there is none, or when the recap can't be read", async () => {
    const plain = { week: 1, href: "/rankings?week=1", photo: null }
    expect(await getRecapRow(client({ data: recap(null) }).supabase, "c", "me", 8)).toEqual(plain)
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect(await getRecapRow(client({ error: { message: "network down" } }).supabase, "c", "me", 8)).toEqual(plain)
    expect(logged).toHaveBeenCalledOnce()
  })
})

describe("recapPhotoText", () => {
  const row = { path: "p", url: "u", userId: "ben", name: "Ben", isMe: false, slotId: "workout", day: 4, reactions: 2 }
  it("says whose photo it is, and counts one reaction as one", () => {
    expect(recapPhotoText(row)).toEqual({ alt: "Ben's Workout photo, day 4", caption: "Ben's Workout, day 4 · 2 reactions" })
    expect(recapPhotoText({ ...row, isMe: true, reactions: 1 }).caption).toBe("Your Workout, day 4 · 1 reaction")
  })
})

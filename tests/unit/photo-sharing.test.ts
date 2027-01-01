import { beforeEach, describe, expect, it, vi } from "vitest"

import { photoSharingMessage } from "@/features/photos/sharing"

let user: { id: string } | null = { id: "u1" }
let answer: { data: unknown; error: { message?: string; code?: string } | null }
const rpc = vi.fn(async () => answer)
const revalidatePath = vi.fn()
vi.mock("next/cache", () => ({ revalidatePath: (path: string) => revalidatePath(path) }))
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user } }) }, rpc }) }))
const { setPhotoSharing } = await import("@/features/photos/actions")

beforeEach(() => {
  user = { id: "u1" }
  answer = { data: { task_id: "t1", shared: false }, error: null }
  rpc.mockClear()
  revalidatePath.mockClear()
})

describe("setPhotoSharing", () => {
  it("returns the audience the database saved and refreshes the screens that show the photo", async () => {
    expect(await setPhotoSharing("t1", false)).toEqual({ ok: true, shared: false })
    expect(rpc).toHaveBeenCalledWith("set_photo_sharing", { p_task_id: "t1", p_shared: false })
    expect(revalidatePath.mock.calls.flat()).toEqual(["/today", "/friends", "/friends/photos", "/rankings"])
  })

  it("gives a stable code for every refusal and refreshes nothing", async () => {
    const cases = [
      [{ message: "forbidden", code: "42501" }, "forbidden"],
      [{ message: "invalid input syntax for type uuid", code: "22P02" }, "forbidden"],
      [{ message: "Could not find the function", code: "PGRST202" }, "failed"], // migration missing
    ] as const
    for (const [error, code] of cases) {
      answer = { data: null, error }
      expect(await setPhotoSharing("t1", true)).toEqual({ ok: false, error: code })
    }
    expect(await setPhotoSharing("t1", "yes" as unknown as boolean)).toEqual({ ok: false, error: "forbidden" })
    user = null
    expect(await setPhotoSharing("t1", true)).toEqual({ ok: false, error: "not_authenticated" })
    expect(revalidatePath).not.toHaveBeenCalled()
  })
})

describe("photoSharingMessage", () => {
  it("always says who still sees the photo", () => {
    for (const code of ["forbidden", "not_authenticated", "failed"] as const) {
      expect(photoSharingMessage(code, true)).toMatch(/Your squad can still see this photo\.$/)
      expect(photoSharingMessage(code, false)).toMatch(/Only you can still see this photo\.$/)
    }
  })
})

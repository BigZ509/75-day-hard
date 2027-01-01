import { beforeEach, describe, expect, it, vi } from "vitest"

/** The order of the checks in /api/avatar. What the database allows is tested in tests/integration/avatars.test.ts. */
const ID = "0b8f1c1e-52a5-4c0e-9d5e-0a4f9a2f7c11"
let user: { id: string } | null
let slot: { data: unknown; error: { message: string } | null }
let visible: { id: string } | null
const rpc = vi.fn(async () => slot)
const processAvatarImage = vi.fn(async () => Buffer.from("jpeg"))
const storeAvatarFile = vi.fn(async (): Promise<string> => "stored")
const readAvatarFile = vi.fn(async (): Promise<Blob | null> => new Blob(["jpeg"]))

vi.mock("@/lib/proof/process", () => ({ InvalidImageError: class extends Error {} }))
vi.mock("@/lib/avatars-image", () => ({ processAvatarImage }))
vi.mock("@/features/avatars/files", () => ({ storeAvatarFile, readAvatarFile }))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user } }) },
    rpc,
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: visible }) }) }) }),
  }),
}))
const { GET, POST } = await import("@/app/api/avatar/route")

async function upload(fields: Record<string, string> = {}, size = 1000, headers: Record<string, string> = {}) {
  const form = new FormData()
  for (const [key, value] of Object.entries(fields)) form.set(key, value)
  form.set("file", new File([new Uint8Array(size)], "a.jpg", { type: "image/jpeg" }))
  const response = await POST(new Request("http://localhost/api/avatar", { method: "POST", body: form, headers }))
  return [response.status, await response.json()]
}
const get = async (id = ID) => (await GET(new Request(`http://localhost/api/avatar?id=${id}`))).status

beforeEach(() => {
  user = { id: "u1" }
  slot = { data: { id: ID, path: "member/u1/x.jpg" }, error: null }
  visible = { id: ID }
  for (const mock of [rpc, processAvatarImage, storeAvatarFile, readAvatarFile]) mock.mockClear()
})

describe("GET /api/avatar", () => {
  it("never touches storage before the viewer's own access check has passed", async () => {
    visible = null
    expect(await get()).toBe(404)
    user = null
    expect(await get()).toBe(401)
    expect(await get("../../proof")).toBe(404)
    expect(readAvatarFile).not.toHaveBeenCalled()
    user = { id: "u1" }
    visible = { id: ID }
    expect(await get()).toBe(200)
    readAvatarFile.mockResolvedValueOnce(null)
    expect(await get()).toBe(404)
  })
})

describe("POST /api/avatar", () => {
  it("asks the database before decoding the image", async () => {
    for (const [message, status] of [["rate_limited", 429], ["forbidden", 403], ["set_full", 409], ["something else", 502]] as const) {
      slot = { data: null, error: { message } }
      expect(await upload()).toEqual([status, { error: status === 502 ? "failed" : message }])
    }
    expect(processAvatarImage).not.toHaveBeenCalled()
  })

  it("refuses signed-out and oversized uploads before asking the database", async () => {
    expect(await upload({}, 3 * 1024 * 1024 + 1)).toEqual([413, { error: "too_large" }])
    expect(await upload({}, 10, { "content-length": "99999999" })).toEqual([413, { error: "too_large" }])
    expect(await upload({ squadId: "not-an-id" })).toEqual([403, { error: "forbidden" }])
    user = null
    expect(await upload()).toEqual([401, { error: "not_authenticated" }])
    expect(rpc).not.toHaveBeenCalled()
  })

  it("passes a squad picture's tidied name on, and its own upload without one", async () => {
    await upload({ squadId: ID, name: "  Gold  disc" })
    await upload({ name: "ignored" })
    expect(rpc.mock.calls).toEqual([
      ["create_avatar_upload", { p_group_id: ID, p_name: "Gold disc" }],
      ["create_avatar_upload", { p_group_id: null, p_name: null }],
    ])
  })

  it("reports a failure to store, and success only once it's stored", async () => {
    storeAvatarFile.mockResolvedValueOnce("failed")
    expect(await upload()).toEqual([502, { error: "failed" }])
    storeAvatarFile.mockResolvedValueOnce("superseded")
    expect(await upload()).toEqual([409, { error: "superseded" }])
    expect(await upload()).toEqual([200, { avatar: ID }])
  })
})

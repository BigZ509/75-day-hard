import { beforeEach, describe, expect, it, vi } from "vitest"

/** The upload route checks eligibility before doing any image work (review T-103 stage A, R5). */
const processProofImage = vi.fn(async () => Buffer.from("jpeg"))
let intentAnswer: { data: unknown; error: unknown } = { data: null, error: { message: "forbidden" } }
const rpcCalls: string[] = []

vi.mock("@/lib/proof/process", () => ({
  MAX_UPLOAD_BYTES: 10 * 1024 * 1024,
  InvalidImageError: class extends Error {},
  processProofImage,
}))
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: { getUser: async () => ({ data: { user: { id: "u1" } } }) },
    rpc: async (fn: string) => {
      rpcCalls.push(fn)
      return intentAnswer
    },
  }),
}))
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    storage: { from: () => ({ upload: async () => ({ error: null }) }) },
    from: () => ({ update: () => ({ eq: () => ({ is: async () => ({ error: null }) }) }) }),
  }),
}))

const { POST } = await import("@/app/api/proof/route")

function upload(target: Record<string, string> = { taskId: "00000000-0000-0000-0000-000000000000" }) {
  const form = new FormData()
  for (const [key, value] of Object.entries(target)) form.set(key, value)
  form.set("file", new File([new Uint8Array(1000)], "a.jpg", { type: "image/jpeg" }))
  return POST(new Request("http://localhost/api/proof", { method: "POST", body: form }))
}

beforeEach(() => {
  processProofImage.mockClear()
  rpcCalls.length = 0
})

describe("POST /api/proof", () => {
  it("refuses a task that isn't the caller's without decoding the image", async () => {
    intentAnswer = { data: null, error: { message: "forbidden" } }
    const response = await upload()
    expect([response.status, (await response.json()).error]).toEqual([403, "forbidden"])
    expect(processProofImage).not.toHaveBeenCalled()
  })

  it("processes and stores the image once the task is eligible", async () => {
    intentAnswer = { data: { intent_id: "i1", path: "challenge/x/user/y/i1.jpg" }, error: null }
    const response = await upload()
    expect([response.status, (await response.json()).intentId]).toEqual([200, "i1"])
    expect(processProofImage).toHaveBeenCalledTimes(1)
  })

  it("asks for a check-in slot for a check-in photo, and refuses anything but exactly one target (M2 D2)", async () => {
    intentAnswer = { data: { intent_id: "i2", path: "challenge/x/user/y/i2.jpg" }, error: null }
    expect((await upload({ checkinChallengeId: "c1" })).status).toBe(200)
    expect(rpcCalls).toEqual(["create_checkin_upload_intent"])
    for (const target of [{}, { taskId: "t", checkinChallengeId: "c" }] as Record<string, string>[]) {
      const response = await upload(target)
      expect([response.status, (await response.json()).error]).toEqual([400, "invalid_proof"])
    }
    expect(rpcCalls).toEqual(["create_checkin_upload_intent"]) // the refused ones never reached the database
  })
})

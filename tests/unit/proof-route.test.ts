import { beforeEach, describe, expect, it, vi } from "vitest"

/** The upload route checks eligibility before doing any image work (review T-103 stage A, R5). */
const processProofImage = vi.fn(async () => Buffer.from("jpeg"))
let intentAnswer: { data: unknown; error: unknown } = { data: null, error: { message: "forbidden" } }
const rpcCalls: string[] = []
/** What the route leaves for after its answer, and the copies made then (T-110). */
const later: (() => unknown)[] = []
const makePhotoCopy = vi.fn(async () => Buffer.from("small jpeg"))
const uploads: string[] = []
let copyStorageDown = false

vi.mock("@/lib/proof/process", () => ({
  MAX_UPLOAD_BYTES: 10 * 1024 * 1024,
  InvalidImageError: class extends Error {},
  processProofImage,
  makePhotoCopy,
}))
vi.mock("next/server", async (load) => ({ ...(await load<typeof import("next/server")>()), after: (task: () => unknown) => void later.push(task) }))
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
    storage: { from: () => ({ upload }) },
    from: () => ({ update: () => ({ eq: () => ({ is: async () => ({ error: null }) }) }) }),
  }),
}))

async function upload(path: string) {
  uploads.push(path)
  return { error: copyStorageDown && path.includes("-v") ? { message: "storage down" } : null }
}

const { POST } = await import("@/app/api/proof/route")

function send(target: Record<string, string> = { taskId: "00000000-0000-0000-0000-000000000000" }) {
  const form = new FormData()
  for (const [key, value] of Object.entries(target)) form.set(key, value)
  form.set("file", new File([new Uint8Array(1000)], "a.jpg", { type: "image/jpeg" }))
  return POST(new Request("http://localhost/api/proof", { method: "POST", body: form }))
}

beforeEach(() => {
  processProofImage.mockClear()
  makePhotoCopy.mockClear()
  rpcCalls.length = 0
  uploads.length = 0
  later.length = 0
  copyStorageDown = false
})

describe("POST /api/proof", () => {
  it("refuses a task that isn't the caller's without decoding the image", async () => {
    intentAnswer = { data: null, error: { message: "forbidden" } }
    const response = await send()
    expect([response.status, (await response.json()).error]).toEqual([403, "forbidden"])
    expect(processProofImage).not.toHaveBeenCalled()
  })

  it("processes and stores the image once the task is eligible", async () => {
    intentAnswer = { data: { intent_id: "i1", path: "challenge/x/user/y/i1.jpg" }, error: null }
    const response = await send()
    expect([response.status, (await response.json()).intentId]).toEqual([200, "i1"])
    expect(processProofImage).toHaveBeenCalledTimes(1)
  })

  it("asks for a check-in slot for a check-in photo, and refuses anything but exactly one target (M2 D2)", async () => {
    intentAnswer = { data: { intent_id: "i2", path: "challenge/x/user/y/i2.jpg" }, error: null }
    expect((await send({ checkinChallengeId: "c1" })).status).toBe(200)
    expect(rpcCalls).toEqual(["create_checkin_upload_intent"])
    for (const target of [{}, { taskId: "t", checkinChallengeId: "c" }] as Record<string, string>[]) {
      const response = await send(target)
      expect([response.status, (await response.json()).error]).toEqual([400, "invalid_proof"])
    }
    expect(rpcCalls).toEqual(["create_checkin_upload_intent"]) // the refused ones never reached the database
  })

  describe("the smaller copies (T-110)", () => {
    const folder = "challenge/00000000-0000-4000-8000-000000000001/user/00000000-0000-4000-8000-000000000002"
    const photo = "00000000-0000-4000-8000-000000000003"
    const answer = { data: { intent_id: photo, path: `${folder}/${photo}.jpg` }, error: null }

    it("are made only after the answer, for a task photo", async () => {
      intentAnswer = answer
      expect((await send()).status).toBe(200)
      expect(uploads).toEqual([`${folder}/${photo}.jpg`])
      expect(makePhotoCopy).not.toHaveBeenCalled()
      for (const task of later) await task()
      expect(uploads.slice(1).sort()).toEqual([`${folder}/${photo}.medium-v1.jpg`, `${folder}/${photo}.small-v1.jpg`])
    })

    it("are never made for a check-in photo", async () => {
      intentAnswer = answer
      expect((await send({ checkinChallengeId: "c1" })).status).toBe(200)
      expect(later).toEqual([])
    })

    it("can fail without failing the proof", async () => {
      const log = vi.spyOn(console, "error").mockImplementation(() => undefined)
      intentAnswer = answer
      makePhotoCopy.mockRejectedValueOnce(new Error("no memory"))
      copyStorageDown = true
      expect((await send()).status).toBe(200)
      for (const task of later) await expect(Promise.resolve(task())).resolves.toBeUndefined()
      expect(log).toHaveBeenCalledTimes(2)
      log.mockRestore()
    })
  })
})

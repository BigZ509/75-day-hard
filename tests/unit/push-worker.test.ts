import { describe, expect, it, vi } from "vitest"
import { buildPushPayload, classifyPushResult, createDispatchWorker, toPushClaims, toPushPreparation, verifyWorkerSecret, type PushWorkerRpc } from "../../supabase/functions/dispatch-push/worker-core"

describe("push worker", () => {
  it("uses constant-time secret verification and rejects empty or wrong secrets", async () => {
    expect(await verifyWorkerSecret("secret", "secret")).toBe(true)
    expect(await verifyWorkerSecret("wrong", "secret")).toBe(false)
    expect(await verifyWorkerSecret("", "secret")).toBe(false)
  })
  it("classifies provider statuses", () => {
    expect(classifyPushResult({ status: 410 })).toEqual({ code: "endpoint_gone", status: 410 })
    expect(classifyPushResult({ status: 429 })).toEqual({ code: "provider_rate_limited", status: 429 })
    expect(classifyPushResult({ status: 503 })).toEqual({ code: "provider_5xx", status: 503 })
    expect(classifyPushResult({ networkError: true })).toEqual({ code: "provider_network", status: null })
  })
  it("processes bounded batches, sends only prepared rows, and isolates failure", async () => {
    const now = vi.fn(() => 1)
    const rpc: PushWorkerRpc = { claim: vi.fn().mockResolvedValueOnce([{ deliveryId:"1",leaseToken:"a",notificationId:"n" },{ deliveryId:"2",leaseToken:"b",notificationId:"m" }]).mockResolvedValueOnce([]), prepare: vi.fn().mockResolvedValue({ state:"send",endpoint:"https://example.invalid",keys:{p256dh:"x",auth:"y"},notificationId:"n",body:"Alex completed a task." }), complete: vi.fn().mockResolvedValue(true), fail: vi.fn().mockResolvedValue("retry_scheduled") }
    const sender = { send: vi.fn().mockRejectedValueOnce(Error("provider")).mockResolvedValueOnce({status:201}) }
    const run = createDispatchWorker({ rpc, sender, now })
    const summary = await run(100)
    expect(rpc.claim).toHaveBeenCalledWith(50,180)
    expect(summary).toMatchObject({ claimed:2, retried:1, sent:1 })
    expect(rpc.fail).toHaveBeenCalledWith("1","a","provider_network",null)
  })
  it("stops at the deadline and leaves later claimed rows to lease recovery", async () => {
    let clock = 1
    const rpc: PushWorkerRpc = {
      claim: vi.fn().mockResolvedValue([{ deliveryId:"1",leaseToken:"a",notificationId:"n" },{ deliveryId:"2",leaseToken:"b",notificationId:"m" }]),
      prepare: vi.fn().mockResolvedValue({ state:"send",endpoint:"https://example.invalid",keys:{p256dh:"x",auth:"y"},notificationId:"n",body:"Alex completed a task." }),
      complete: vi.fn().mockImplementation(async () => { clock = 100; return true }), fail: vi.fn().mockResolvedValue("retry_scheduled"),
    }
    const sender = { send: vi.fn().mockResolvedValue({ status: 201 }) }
    const summary = await createDispatchWorker({ rpc, sender, now: () => clock })(100)
    expect(summary).toMatchObject({ claimed: 2, sent: 1 })
    expect(sender.send).toHaveBeenCalledTimes(1)
    expect(rpc.complete).toHaveBeenCalledTimes(1)
  })

})

describe("push worker RPC mapping", () => {
  it("maps safe informational copy and notification id into the push payload", () => {
    const raw = { state: "send", notification_id: "11111111-1111-4111-8111-111111111111", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" }, body: "Alex completed a task." }
    const prepared = toPushPreparation(raw)
    expect(prepared).toEqual({ state: "send", notificationId: raw.notification_id, endpoint: raw.endpoint, keys: raw.keys, body: raw.body })
    if (prepared.state !== "send") throw new Error(`expected send, got ${prepared.state}`)
    const payload = JSON.parse(buildPushPayload(prepared.notificationId, prepared.body))
    expect(payload).toMatchObject({ tag: raw.notification_id, notificationId: raw.notification_id, body: raw.body })
    expect(payload.body).not.toMatch(/open locked75/i)
  })
  it("uses fixed neutral copy if the database response has no body", () => {
    const prepared = toPushPreparation({ state: "send", notification_id: "n", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } })
    expect(prepared).toMatchObject({ state: "send", body: "New squad activity in LOCKED75." })
  })
  it("strips controls and bounds pushed copy before it reaches the encrypted payload", () => {
    const rawBody = `Alex\ncompleted a task.${"x".repeat(200)}`
    const prepared = toPushPreparation({ state: "send", notification_id: "n", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" }, body: rawBody })
    expect(prepared.state).toBe("send")
    if (prepared.state !== "send") return
    expect(prepared.body).not.toMatch(/[\r\n]/)
    expect(Array.from(prepared.body)).toHaveLength(120)
  })
  it.each([
    ["missing notification id", { state: "send", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } }],
    ["empty notification id", { state: "send", notification_id: "", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "p", auth: "a" } }],
    ["missing keys", { state: "send", notification_id: "n", endpoint: "https://fcm.googleapis.com/x" }],
    ["unknown state", { state: "maybe" }],
    ["null", null],
  ])("refuses a malformed prepare result (%s) instead of sending", (_case, raw) => expect(() => toPushPreparation(raw)).toThrow("invalid_prepare_result"))
  it.each(["defer", "cancel", "lease_lost"])("passes through the %s state", state => expect(toPushPreparation({ state, next_attempt_at: "x" })).toEqual({ state }))
  it("maps claim rows to camelCase", () =>
    expect(toPushClaims([{ delivery_id: "d", lease_token: "t", notification_id: "n" }])).toEqual([{ deliveryId: "d", leaseToken: "t", notificationId: "n" }]))
})

describe("push worker provider results", () => {
  const claim = { deliveryId: "1", leaseToken: "a", notificationId: "n" }
  async function runWith(result: { status: number } | { networkError: true }, failState = "terminal") {
    const rpc: PushWorkerRpc = {
      claim: vi.fn().mockResolvedValueOnce([claim]).mockResolvedValueOnce([]),
      prepare: vi.fn().mockResolvedValue({ state: "send", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "x", auth: "y" }, notificationId: "n", body: "Alex completed a task." }),
      complete: vi.fn().mockResolvedValue(true),
      fail: vi.fn().mockResolvedValue(failState),
    }
    const sender = { send: vi.fn().mockResolvedValue(result) }
    const summary = await createDispatchWorker({ rpc, sender, now: () => 1 })(100)
    return { rpc, sender, summary }
  }
  it("completes a 201 and sends the prepared notification id", async () => {
    const { rpc, sender, summary } = await runWith({ status: 201 })
    expect(sender.send).toHaveBeenCalledWith({ endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "x", auth: "y" }, notificationId: "n", body: "Alex completed a task." })
    expect(rpc.complete).toHaveBeenCalledWith("1", "a")
    expect(rpc.fail).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ claimed: 1, sent: 1, terminal: 0, retried: 0 })
  })
  it("counts a completed row whose lease was lost as leaseLost, not sent", async () => {
    const rpc: PushWorkerRpc = {
      claim: vi.fn().mockResolvedValueOnce([claim]).mockResolvedValueOnce([]),
      prepare: vi.fn().mockResolvedValue({ state: "send", endpoint: "https://fcm.googleapis.com/x", keys: { p256dh: "x", auth: "y" }, notificationId: "n", body: "Alex completed a task." }),
      complete: vi.fn().mockResolvedValue(false), fail: vi.fn(),
    }
    const summary = await createDispatchWorker({ rpc, sender: { send: vi.fn().mockResolvedValue({ status: 201 }) }, now: () => 1 })(100)
    expect(summary).toMatchObject({ sent: 0, leaseLost: 1 })
  })
  it.each([
    [302, "provider_3xx", "terminal", "terminal"],
    [400, "provider_4xx", "terminal", "terminal"],
    [408, "provider_timeout", "retry_scheduled", "retried"],
  ] as const)("reports a %i as %s and counts the database answer %s", async (status, code, failState, counter) => {
    const { rpc, summary } = await runWith({ status }, failState)
    expect(rpc.complete).not.toHaveBeenCalled()
    expect(rpc.fail).toHaveBeenCalledWith("1", "a", code, status)
    expect(summary[counter]).toBe(1)
  })
  it("counts defer, cancel and lease_lost preparations without sending", async () => {
    const rpc: PushWorkerRpc = {
      claim: vi.fn().mockResolvedValueOnce([claim, { ...claim, deliveryId: "2" }, { ...claim, deliveryId: "3" }]).mockResolvedValueOnce([]),
      prepare: vi.fn().mockResolvedValueOnce({ state: "defer" }).mockResolvedValueOnce({ state: "cancel" }).mockResolvedValueOnce({ state: "lease_lost" }),
      complete: vi.fn(), fail: vi.fn(),
    }
    const sender = { send: vi.fn() }
    const summary = await createDispatchWorker({ rpc, sender, now: () => 1 })(100)
    expect(sender.send).not.toHaveBeenCalled()
    expect(summary).toMatchObject({ claimed: 3, deferred: 1, cancelled: 1, leaseLost: 1 })
  })
})

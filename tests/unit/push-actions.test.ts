import { beforeEach, describe, expect, it, vi } from "vitest"

const rpcCalls: { name: string; args?: Record<string, unknown> }[] = []
let responses: Record<string, { data?: unknown; error?: { message: string } | null }> = {}

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    rpc: async (name: string, args?: Record<string, unknown>) => {
      rpcCalls.push({ name, args })
      return { data: null, error: null, ...responses[name] }
    },
  }),
}))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const { registerPushSubscription, removeCurrentBrowserPushSubscription, saveNotificationPreferences } = await import("@/features/notifications/push-actions")
const { createHash } = await import("node:crypto")

const SUBSCRIPTION = {
  endpoint: "https://fcm.googleapis.com/fcm/send/device",
  keys: { p256dh: Buffer.from([4, ...Array.from({ length: 64 }, (_, i) => i + 1)]).toString("base64url"), auth: Buffer.from(Array.from({ length: 16 }, (_, i) => i + 1)).toString("base64url") },
}
const SERVER_SETTINGS = {
  preferences: { enabled: true, paused: false, quiet_start: null, quiet_end: null, timezone: "America/New_York" },
  subscriptions: [{ id: "sub-1", endpoint_hash: "h", endpoint_origin: "https://fcm.googleapis.com", active: true, created_at: "2026-12-20T00:00:00Z" }],
}

beforeEach(() => {
  rpcCalls.length = 0
  responses = { get_push_settings: { data: SERVER_SETTINGS } }
})

describe("push server actions", () => {
  it("returns the settings the server stored after registering, not a local guess", async () => {
    const result = await registerPushSubscription(SUBSCRIPTION, "America/New_York")
    expect(result).toEqual({ ok: true, settings: SERVER_SETTINGS })
    expect(rpcCalls.map((c) => c.name)).toEqual(["register_push_subscription", "get_push_settings"])
  })

  it("maps the endpoint_owned guard to a visible non-success state", async () => {
    responses.register_push_subscription = { error: { message: "endpoint_owned" } }
    const result = await registerPushSubscription(SUBSCRIPTION, "America/New_York")
    expect(result.ok).toBe(false)
    expect(result).toMatchObject({ message: expect.stringContaining("linked to another account") })
    expect(rpcCalls.map((c) => c.name)).toEqual(["register_push_subscription"])
  })

  it("never shows raw database text for unknown errors", async () => {
    responses.register_push_subscription = { error: { message: 'relation "secret_table" does not exist' } }
    const result = await registerPushSubscription(SUBSCRIPTION, "America/New_York")
    expect(result).toEqual({ ok: false, message: "Push settings could not be saved. Try again." })
  })

  it("rejects malformed browser keys and endpoints before calling the database", async () => {
    expect((await registerPushSubscription({ ...SUBSCRIPTION, keys: { p256dh: "short", auth: "x" } }, "UTC")).ok).toBe(false)
    expect((await registerPushSubscription({ ...SUBSCRIPTION, endpoint: "https://evil.example/push" }, "UTC")).ok).toBe(false)
    expect(rpcCalls).toEqual([])
  })

  it("reports a failed reload as non-success even though the write succeeded", async () => {
    responses.get_push_settings = { error: { message: "boom" } }
    const result = await saveNotificationPreferences({ enabled: true, paused: true, quietStart: null, quietEnd: null, timezone: "UTC" })
    expect(result).toMatchObject({ ok: false, message: expect.stringContaining("Refresh") })
  })

  it("rejects a p256dh key whose first byte is not 0x04 before calling the database", async () => {
    const p256dh = Buffer.from([5, ...Array.from({ length: 64 }, (_, i) => i + 1)]).toString("base64url")
    expect(await registerPushSubscription({ ...SUBSCRIPTION, keys: { ...SUBSCRIPTION.keys, p256dh } }, "UTC")).toMatchObject({ ok: false })
    expect(rpcCalls).toEqual([])
  })

  it("stores cleared quiet-hour fields as no quiet hours (null), not empty strings", async () => {
    const result = await saveNotificationPreferences({ enabled: true, paused: false, quietStart: "", quietEnd: "", timezone: "UTC" })
    expect(result.ok).toBe(true)
    expect(rpcCalls[0]).toEqual({
      name: "save_notification_preferences",
      args: { p_enabled: true, p_paused: false, p_quiet_start: null, p_quiet_end: null, p_timezone: "UTC" },
    })
  })

  it("rejects half-set quiet hours with a visible message before calling the database", async () => {
    const result = await saveNotificationPreferences({ enabled: true, paused: false, quietStart: "22:00", quietEnd: "", timezone: "UTC" })
    expect(result).toEqual({ ok: false, message: "Quiet hours need both a start and an end time." })
    expect(rpcCalls).toEqual([])
  })
})

describe("current-browser cleanup at sign-out", () => {
  const ENDPOINT = SUBSCRIPTION.endpoint
  const hash = createHash("sha256").update(ENDPOINT).digest("hex")
  const settingsWith = (subscriptions: { id: string; endpoint_hash: string; active: boolean }[]) => ({
    data: { ...SERVER_SETTINGS, subscriptions: subscriptions.map((s) => ({ ...s, endpoint_origin: "https://fcm.googleapis.com", created_at: "" })) },
  })

  it("removes only the active server row whose hash matches this browser's endpoint", async () => {
    responses.get_push_settings = settingsWith([
      { id: "other", endpoint_hash: "f".repeat(64), active: true },
      { id: "old", endpoint_hash: hash, active: false },
      { id: "mine", endpoint_hash: hash, active: true },
    ])
    await removeCurrentBrowserPushSubscription(ENDPOINT)
    expect(rpcCalls).toEqual([
      { name: "get_push_settings", args: undefined },
      { name: "remove_push_subscription", args: { p_subscription_id: "mine" } },
    ])
  })

  it("does nothing on the server when this browser has no matching row", async () => {
    responses.get_push_settings = settingsWith([{ id: "other", endpoint_hash: "f".repeat(64), active: true }])
    await removeCurrentBrowserPushSubscription(ENDPOINT)
    expect(rpcCalls.map((c) => c.name)).toEqual(["get_push_settings"])
  })

  it("throws (so sign-out can treat it as best effort) when the server removal fails", async () => {
    responses.get_push_settings = settingsWith([{ id: "mine", endpoint_hash: hash, active: true }])
    responses.remove_push_subscription = { error: { message: "network" } }
    await expect(removeCurrentBrowserPushSubscription(ENDPOINT)).rejects.toThrow("could not be removed")
  })

  it("rejects an endpoint outside the push-service allowlist without calling the database", async () => {
    await expect(removeCurrentBrowserPushSubscription("https://evil.example/push")).rejects.toThrow("invalid_endpoint")
    expect(rpcCalls).toEqual([])
  })
})

import { describe, expect, it, vi } from "vitest"

import { removeDevice, subscribeWhenActive } from "@/features/notifications/push-device"

const SETTINGS = { preferences: { enabled: true, paused: false, quiet_start: null, quiet_end: null, timezone: "UTC" }, subscriptions: [] }
const ENDPOINT = "https://fcm.googleapis.com/fcm/send/this-browser"
const hashOf = async (text: string) => `hash:${text}`

describe("removing a push device from Profile", () => {
  it("unsubscribes this browser only after the server removed its matching row", async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true)
    const outcome = await removeDevice({
      removeOnServer: async () => ({ ok: true, settings: SETTINGS }),
      browserSubscription: async () => ({ endpoint: ENDPOINT, unsubscribe }),
      endpointHash: hashOf,
      removedHash: `hash:${ENDPOINT}`,
    })
    expect(outcome).toEqual({ result: { ok: true, settings: SETTINGS }, message: "Device removed." })
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it("leaves the browser subscribed when the server removal failed", async () => {
    const unsubscribe = vi.fn()
    const outcome = await removeDevice({
      removeOnServer: async () => ({ ok: false, message: "Device could not be removed." }),
      browserSubscription: async () => ({ endpoint: ENDPOINT, unsubscribe }),
      endpointHash: hashOf,
      removedHash: `hash:${ENDPOINT}`,
    })
    expect(outcome.result.ok).toBe(false)
    expect(outcome.message).toBe("Device could not be removed.")
    expect(unsubscribe).not.toHaveBeenCalled()
  })

  it("does not touch this browser when another device was removed", async () => {
    const unsubscribe = vi.fn()
    const outcome = await removeDevice({
      removeOnServer: async () => ({ ok: true, settings: SETTINGS }),
      browserSubscription: async () => ({ endpoint: ENDPOINT, unsubscribe }),
      endpointHash: hashOf,
      removedHash: "hash:another-device",
    })
    expect(outcome.message).toBe("Device removed.")
    expect(unsubscribe).not.toHaveBeenCalled()
  })

  it.each([
    ["throws", () => Promise.reject(new Error("InvalidStateError"))],
    ["returns false", () => Promise.resolve(false)],
  ])("keeps the server success but says so honestly when the local unsubscribe %s", async (_case, unsubscribe) => {
    const outcome = await removeDevice({
      removeOnServer: async () => ({ ok: true, settings: SETTINGS }),
      browserSubscription: async () => ({ endpoint: ENDPOINT, unsubscribe }),
      endpointHash: hashOf,
      removedHash: `hash:${ENDPOINT}`,
    })
    expect(outcome.result).toEqual({ ok: true, settings: SETTINGS })
    expect(outcome.message).toBe("Device removed from your account. This browser could not be unsubscribed, but no push will be sent to it.")
  })

  it("keeps the server success when the browser subscription cannot be read", async () => {
    const outcome = await removeDevice({
      removeOnServer: async () => ({ ok: true, settings: SETTINGS }),
      browserSubscription: () => Promise.reject(new Error("no service worker")),
      endpointHash: hashOf,
      removedHash: `hash:${ENDPOINT}`,
    })
    expect(outcome).toEqual({ result: { ok: true, settings: SETTINGS }, message: "Device removed." })
  })
})

describe("subscribing this browser to push", () => {
  const KEY = new Uint8Array([4, 1, 2])

  it("waits for a freshly installed service worker to activate before subscribing", async () => {
    const subscription = { endpoint: ENDPOINT }
    const pushManager = { getSubscription: vi.fn().mockResolvedValue(null), subscribe: vi.fn().mockResolvedValue(subscription) }
    // A first install: register() resolves while the worker is still installing, so there is no active worker yet.
    const registration = { active: null as null | { state: string }, installing: { state: "installing" } as null | { state: string }, pushManager }
    let activate!: () => void
    const ready = new Promise<typeof registration>((resolve) => {
      activate = () => {
        registration.active = { state: "activated" }
        registration.installing = null
        resolve(registration)
      }
    })
    const register = vi.fn().mockResolvedValue(registration)

    const pending = subscribeWhenActive({ register, ready }, KEY)
    await new Promise((resolve) => setTimeout(resolve, 0))
    expect(register).toHaveBeenCalledWith("/sw.js")
    expect(pushManager.getSubscription).not.toHaveBeenCalled()
    expect(pushManager.subscribe).not.toHaveBeenCalled()

    activate()
    await expect(pending).resolves.toBe(subscription)
    expect(pushManager.subscribe).toHaveBeenCalledOnce()
    expect(pushManager.subscribe).toHaveBeenCalledWith({ userVisibleOnly: true, applicationServerKey: KEY })
  })

  it("reuses this browser's existing subscription instead of creating another", async () => {
    const existing = { endpoint: ENDPOINT }
    const pushManager = { getSubscription: vi.fn().mockResolvedValue(existing), subscribe: vi.fn() }
    const registration = { active: { state: "activated" }, installing: null, pushManager }
    await expect(subscribeWhenActive({ register: async () => registration, ready: Promise.resolve(registration) }, KEY)).resolves.toBe(existing)
    expect(pushManager.subscribe).not.toHaveBeenCalled()
  })
})

import { describe, expect, it, vi } from "vitest"

import { clearPushBeforeSignOut } from "@/features/notifications/push-sign-out"

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/device"

describe("push cleanup before sign-out", () => {
  it("unsubscribes the browser before asking the server to remove the endpoint", async () => {
    const calls: string[] = []
    await clearPushBeforeSignOut({
      getSubscription: async () => ({ endpoint: ENDPOINT, unsubscribe: async () => (calls.push("browser"), true) }),
      removeOnServer: async (endpoint) => void calls.push(`server:${endpoint}`),
    })
    expect(calls).toEqual(["browser", `server:${ENDPOINT}`])
  })

  it("never throws when the server removal fails (offline or server error)", async () => {
    const unsubscribe = vi.fn().mockResolvedValue(true)
    await expect(
      clearPushBeforeSignOut({
        getSubscription: async () => ({ endpoint: ENDPOINT, unsubscribe }),
        removeOnServer: vi.fn().mockRejectedValue(new TypeError("Failed to fetch")),
      }),
    ).resolves.toBeUndefined()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it("still tries the server when the browser unsubscribe fails", async () => {
    const removeOnServer = vi.fn().mockResolvedValue(undefined)
    await expect(
      clearPushBeforeSignOut({
        getSubscription: async () => ({ endpoint: ENDPOINT, unsubscribe: vi.fn().mockRejectedValue(new Error("x")) }),
        removeOnServer,
      }),
    ).resolves.toBeUndefined()
    expect(removeOnServer).toHaveBeenCalledWith(ENDPOINT)
  })

  it("does nothing when there is no subscription or no service worker access", async () => {
    const removeOnServer = vi.fn()
    await clearPushBeforeSignOut({ getSubscription: async () => undefined, removeOnServer })
    await clearPushBeforeSignOut({ getSubscription: vi.fn().mockRejectedValue(new Error("blocked")), removeOnServer })
    expect(removeOnServer).not.toHaveBeenCalled()
  })
})

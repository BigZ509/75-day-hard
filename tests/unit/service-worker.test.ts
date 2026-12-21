import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { describe, expect, it, vi } from "vitest"

type WorkerEvent = { data?: { json: () => unknown }; notification?: { close: () => void; data?: unknown }; waitUntil: (promise: Promise<unknown>) => void }

describe("public service worker", () => {
  it("shows supplied informational copy, uses a neutral fallback, and always opens the fixed friends path", async () => {
    const handlers = new Map<string, (event: WorkerEvent) => void>()
    const showNotification = vi.fn().mockResolvedValue(undefined)
    const openWindow = vi.fn().mockResolvedValue(undefined)
    const self = { addEventListener: (name: string, callback: (event: WorkerEvent) => void) => handlers.set(name, callback), registration: { showNotification }, clients: { openWindow } }
    runInNewContext(readFileSync("public/sw.js", "utf8"), { self })
    let pushWork: Promise<unknown> | undefined
    handlers.get("push")!({ data: { json: () => ({ title: "hostile title", body: "Alex completed a task." }) }, waitUntil: (promise: Promise<unknown>) => { pushWork = promise } })
    await pushWork
    expect(showNotification).toHaveBeenCalledWith("LOCKED75", expect.objectContaining({ body: "Alex completed a task." }))
    expect(showNotification.mock.calls[0][1].body).not.toMatch(/open locked75/i)
    let fallbackWork: Promise<unknown> | undefined
    handlers.get("push")!({ data: { json: () => ({ title: "hostile title", body: "\n" }) }, waitUntil: (promise: Promise<unknown>) => { fallbackWork = promise } })
    await fallbackWork
    expect(showNotification).toHaveBeenLastCalledWith("LOCKED75", expect.objectContaining({ body: "New squad activity in LOCKED75." }))
    let clickWork: Promise<unknown> | undefined
    handlers.get("notificationclick")!({ notification: { close: vi.fn(), data: { target: "https://evil.example" } }, waitUntil: (promise: Promise<unknown>) => { clickWork = promise } })
    await clickWork
    expect(openWindow).toHaveBeenCalledWith("/friends")
  })
})

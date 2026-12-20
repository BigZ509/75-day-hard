import { randomUUID } from "node:crypto"

import type { Page } from "@playwright/test"

/**
 * Replaces the browser push APIs with a fake that behaves like one browser profile: subscribe() creates the
 * subscription, getSubscription() returns it, unsubscribe() drops it. Each call gets its own endpoint, so tests that
 * run in parallel never register the same endpoint (which would transfer it between their accounts). The fake state
 * lives in the page, so a reload starts with no browser subscription while the server keeps what it stored.
 * The service worker activates only after register() resolves (see below).
 * `window.__pushPermissionRequests` counts permission prompts, to prove the page never prompts on load.
 */
export async function installFakePushSubscription(page: Page, endpoint = `https://fcm.googleapis.com/fcm/send/e2e-${randomUUID()}`) {
  await page.addInitScript((endpoint) => {
    const b64url = (bytes: number[]) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "")
    const keys = { p256dh: b64url([4, ...Array.from({ length: 64 }, (_, i) => i + 1)]), auth: b64url(Array.from({ length: 16 }, (_, i) => i + 1)) }
    const state = window as unknown as { __pushPermissionRequests: number }
    state.__pushPermissionRequests = 0
    let current: { endpoint: string; toJSON(): unknown; unsubscribe(): Promise<boolean> } | null = null
    // Like a first install: register() resolves while the worker is still installing, and it activates a moment
    // later. subscribe() rejects until then, as Chrome does, so a page that skips `ready` fails here too.
    const registration: { active: { state: string } | null; installing: { state: string } | null; pushManager: unknown } = {
      active: null,
      installing: { state: "installing" },
      pushManager: {
        getSubscription: async () => current,
        subscribe: async () => {
          if (!registration.active) throw new DOMException("Subscription failed - no active Service Worker", "AbortError")
          return (current = { endpoint, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => ((current = null), true) })
        },
      },
    }
    let activate!: () => void
    const ready = new Promise((resolve) => (activate = () => resolve(registration)))
    const register = async () => {
      setTimeout(() => {
        registration.active = { state: "activated" }
        registration.installing = null
        activate()
      }, 50)
      return registration
    }
    Object.defineProperty(window, "Notification", {
      configurable: true,
      value: { permission: "default", requestPermission: async () => (state.__pushPermissionRequests++, "granted") },
    })
    Object.defineProperty(navigator, "serviceWorker", {
      configurable: true,
      value: { register, ready, getRegistration: async () => registration },
    })
  }, endpoint)
  return endpoint
}

export const permissionRequests = (page: Page) => page.evaluate(() => (window as unknown as { __pushPermissionRequests: number }).__pushPermissionRequests)

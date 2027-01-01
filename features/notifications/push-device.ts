import { isThisDeviceRegistered, type PushAttemptReason, type PushSubscriptionSummary } from "@/lib/onboarding/push-state"
import type { PushActionResult } from "./push-actions"
import type { PushSettings } from "./push-queries"
import { decodeVapidPublicKey } from "./push-validation"

/** SHA-256 hex digest of a push endpoint, matching the server's stored `endpoint_hash`. */
export async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

/** Checks whether THIS browser's active push subscription matches a registered server row AND permission is granted. */
export async function checkThisDevicePush(
  subscriptions: readonly PushSubscriptionSummary[],
  enabledOnServer: boolean,
): Promise<"on" | "off"> {
  if (!enabledOnServer) return "off"
  if (typeof window === "undefined" || !("Notification" in window) || !("serviceWorker" in navigator)) return "off"
  const permission = Notification.permission
  if (permission !== "granted") return "off"
  try {
    const registration = await navigator.serviceWorker.getRegistration("/")
    const subscription = await registration?.pushManager?.getSubscription()
    if (!subscription?.endpoint) return "off"
    const currentEndpointHash = await sha256Hex(subscription.endpoint)
    return isThisDeviceRegistered({ enabledOnServer, permission, currentEndpointHash, subscriptions }) ? "on" : "off"
  } catch {
    return "off"
  }
}

type BrowserSubscription = { endpoint: string; unsubscribe(): Promise<boolean> }

const REMOVED = "Device removed."
const REMOVED_LOCAL_FAILED = "Device removed from your account. This browser could not be unsubscribed, but no push will be sent to it."

/**
 * Removes a device row on the server first; only if that worked and the row is this browser's endpoint is the browser
 * unsubscribed too. A local failure never turns the server's success into an error: the row is gone, so the worker
 * has nothing to send to, and the message says exactly that.
 */
export async function removeDevice(deps: {
  removeOnServer: () => Promise<PushActionResult>
  browserSubscription: () => Promise<BrowserSubscription | null | undefined>
  endpointHash: (endpoint: string) => Promise<string>
  removedHash: string | undefined
}): Promise<{ result: PushActionResult; message: string }> {
  const result = await deps.removeOnServer()
  if (!result.ok) return { result, message: result.message }
  let subscription: BrowserSubscription | null | undefined
  try {
    subscription = await deps.browserSubscription()
    if (!subscription || !deps.removedHash || (await deps.endpointHash(subscription.endpoint)) !== deps.removedHash) return { result, message: REMOVED }
  } catch {
    return { result, message: REMOVED }
  }
  try {
    if (await subscription.unsubscribe()) return { result, message: REMOVED }
  } catch {
    // Reported below.
  }
  return { result, message: REMOVED_LOCAL_FAILED }
}

type PushRegistration<S> = { pushManager: { getSubscription(): Promise<S | null>; subscribe(options: PushSubscriptionOptionsInit): Promise<S> } }

/**
 * Registers the worker, then subscribes through `ready`. On a first install register() resolves while the worker is
 * still installing, and subscribing then fails because there is no active worker; `ready` waits until one is active.
 */
export async function subscribeWhenActive<S>(
  container: { register(url: string): Promise<unknown>; ready: Promise<PushRegistration<S>> },
  applicationServerKey: BufferSource,
): Promise<S> {
  await container.register("/sw.js")
  const registration = await container.ready
  const existing = await registration.pushManager.getSubscription()
  return existing || registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey })
}

export type EnablePushResult =
  | { ok: true; settings: PushSettings; message: string }
  | { ok: false; reason: PushAttemptReason; message: string }

/**
 * Shared push enable flow used by both Profile controls and the onboarding notification step.
 * Reports success ONLY when the server confirms `preferences.enabled === true`.
 */
export async function enablePushOnDevice(deps: {
  publicKey: string
  registerOnServer: (
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    timezone: string,
  ) => Promise<PushActionResult>
}): Promise<EnablePushResult> {
  const vapidKey = decodeVapidPublicKey(deps.publicKey)
  if (!vapidKey) {
    return { ok: false, reason: "not_configured", message: "Push isn't available on this server yet." }
  }
  if (typeof window === "undefined" || !("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    return { ok: false, reason: "unsupported", message: "Push notifications aren't supported in this browser." }
  }
  let subscription: PushSubscription
  try {
    const permission = await Notification.requestPermission()
    if (permission !== "granted") {
      return { ok: false, reason: "denied", message: "Notification permission was not granted." }
    }
    subscription = await subscribeWhenActive(navigator.serviceWorker, vapidKey as BufferSource)
  } catch (error) {
    return { ok: false, reason: "error", message: error instanceof Error ? error.message : "Push setup failed." }
  }
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
  const json = subscription.toJSON()
  try {
    const result = await deps.registerOnServer(
      { endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh || "", auth: json.keys?.auth || "" } },
      zone,
    )
    if (!result.ok) return { ok: false, reason: "error", message: result.message }
    if (!result.settings.preferences.enabled) {
      return { ok: false, reason: "error", message: "Push could not be turned on. Try again." }
    }
    return { ok: true, settings: result.settings, message: "Push notifications are on." }
  } catch {
    return { ok: false, reason: "error", message: "Push settings could not be saved. Try again." }
  }
}

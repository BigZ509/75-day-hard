import type { PushActionResult } from "./push-actions"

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

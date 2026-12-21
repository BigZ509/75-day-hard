type BrowserSubscription = { endpoint: string; unsubscribe(): Promise<boolean> }

/**
 * Push cleanup before sign-out. The browser subscription is dropped first because that needs no network; the server
 * row is removed afterwards on a best-effort basis. Neither failure may block sign-out (owner decision for T-006):
 * a server row left behind is deactivated by the worker when the provider answers 404/410 for the dead endpoint.
 */
export async function clearPushBeforeSignOut(deps: {
  getSubscription: () => Promise<BrowserSubscription | null | undefined>
  removeOnServer: (endpoint: string) => Promise<void>
}): Promise<void> {
  let subscription: BrowserSubscription | null | undefined
  try {
    subscription = await deps.getSubscription()
  } catch {
    return
  }
  if (!subscription) return
  const endpoint = subscription.endpoint
  try {
    await subscription.unsubscribe()
  } catch {
    // Keep going: the server row can still be removed.
  }
  try {
    await deps.removeOnServer(endpoint)
  } catch {
    // Best effort only; see the worker's endpoint_gone handling.
  }
}

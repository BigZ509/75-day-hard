/** Pure notification onboarding state helpers (T-112 criteria 8 & 8b). */

export const PUSH_STEP_SEEN_COOKIE = "locked75_push_step_seen"
export const PUSH_REMINDER_DISMISSED_PREFIX = "locked75:push-reminder-dismissed:"

export type PushScreenState =
  | "already_on"
  | "ios_browser"
  | "not_configured"
  | "unsupported"
  | "denied"
  | "prompt"
  | "error"

export type PushAttemptReason = "not_configured" | "unsupported" | "denied" | "error"
export type DevicePushStatus = "checking" | "on" | "off"

export interface PushSubscriptionSummary {
  endpoint_hash: string
  active: boolean
}

export interface PushScreenInput {
  /** True only when THIS browser's subscription matches an active server row AND permission is granted. */
  thisDeviceOn: boolean
  isIos: boolean
  isStandalone: boolean
  serverConfigured: boolean
  supported: boolean
  permission: NotificationPermission | "unsupported"
  lastAttemptReason?: PushAttemptReason | null
}

/**
 * Single rule for Today: redirect a member in a squad to the notification step once per device
 * until that device has completed the step (confirmed on, or continued after failure/unsupported/iOS steps).
 */
export function shouldRedirectToPushStep(params: {
  inSquad: boolean
  pushStepSeen: boolean
}): boolean {
  return params.inSquad && !params.pushStepSeen
}

/** True only when server push is enabled, browser permission is granted, and THIS device's endpoint hash is active. */
export function isThisDeviceRegistered(params: {
  enabledOnServer: boolean
  permission: NotificationPermission | "unsupported"
  currentEndpointHash: string | null
  subscriptions: readonly PushSubscriptionSummary[]
}): boolean {
  if (!params.enabledOnServer || params.permission !== "granted" || !params.currentEndpointHash) return false
  return params.subscriptions.some((sub) => sub.active && sub.endpoint_hash === params.currentEndpointHash)
}

/**
 * Decides which notification onboarding screen to show.
 * Required, never a trap: "prompt" offers only "Turn on notifications"; after a real failure or on a browser/phone
 * that cannot do push, the member gets a plain explanation, "Try again" (or "Continue" if unsupported), and a way on.
 */
export function resolvePushScreenState(input: PushScreenInput): PushScreenState {
  if (input.thisDeviceOn) return "already_on"
  if (input.isIos && !input.isStandalone) return "ios_browser"
  if (input.lastAttemptReason === "not_configured" || !input.serverConfigured) return "not_configured"
  if (input.lastAttemptReason === "unsupported" || !input.supported) return "unsupported"
  if (input.lastAttemptReason === "denied" || input.permission === "denied") return "denied"
  if (input.lastAttemptReason === "error") return "error"
  return "prompt"
}

export function isIosDevice(userAgent: string): boolean {
  return /iphone|ipad|ipod/i.test(userAgent)
}

export function isStandaloneDisplay(win: Pick<Window, "matchMedia" | "navigator"> | undefined): boolean {
  if (!win) return false
  const standaloneMedia = typeof win.matchMedia === "function" && win.matchMedia("(display-mode: standalone)").matches
  const iosStandalone = Boolean((win.navigator as { standalone?: boolean } | undefined)?.standalone)
  return standaloneMedia || iosStandalone
}

export function hasSeenPushStep(cookieValue: string | undefined | null): boolean {
  return cookieValue === "1"
}

export function pushReminderStorageKey(userId: string): string {
  return `${PUSH_REMINDER_DISMISSED_PREFIX}${userId}`
}

/** Whether Today should show the quiet, dismissible notification reminder. Never overlaps the first-day hint. */
export function shouldShowPushReminder(params: {
  deviceStatus: DevicePushStatus
  dismissed: boolean
  firstDayHintVisible?: boolean
}): boolean {
  if (params.deviceStatus !== "off") return false
  if (params.firstDayHintVisible) return false
  return !params.dismissed
}

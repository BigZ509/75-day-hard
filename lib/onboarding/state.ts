/** Pure onboarding routing, step resolution, and cookie helpers. Safe in proxy, server, client, and unit tests. */

export const INTRO_SEEN_COOKIE = "locked75_intro_seen"
export const ONBOARDING_STEP_COOKIE = "locked75_onboarding_step"
export const FIRST_DAY_HINT_PREFIX = "locked75:first-day-hint:"

export const ONBOARDING_SETUP_PATH = "/welcome?setup=1"
export const ONBOARDING_NOTIFICATIONS_PATH = "/welcome?setup=1&step=notifications"
export const INTRO_START_NEXT = `/sign-in?next=${encodeURIComponent(ONBOARDING_SETUP_PATH)}`
export const INTRO_SIGN_IN_PATH = "/sign-in"

export type OnboardingStep = "name" | "avatar" | "squad" | "notifications"

export function hasSeenIntro(cookieValue: string | undefined | null): boolean {
  return cookieValue === "1"
}

export function isOnboardingStepCookie(cookieValue: string | undefined | null): "squad" | null {
  return cookieValue === "squad" ? "squad" : null
}

/**
 * Decides if proxy.ts should redirect for the first-run intro.
 * Only a signed-out visitor opening `/` without the seen cookie is sent to `/start`.
 * Deep links, `/join/<token>`, `/sign-in?next=...`, and signed-in users are never diverted to the intro.
 */
export function resolveIntroRedirect(params: {
  pathname: string
  hasUser: boolean
  introSeen: boolean
}): string | null {
  const { pathname, hasUser, introSeen } = params
  if (hasUser && pathname === "/start") return "/today"
  if (!hasUser && pathname === "/" && !introSeen) return "/start"
  if (!hasUser && pathname === "/start" && introSeen) return "/sign-in"
  return null
}

/** Returns true when `next` points to a squad invite link (`/join/<token>`). */
export function isInviteDestination(next: string | null | undefined): boolean {
  return typeof next === "string" && /^\/join\/[0-9a-f]{48}(?:[?#]|$)/.test(next)
}

/**
 * Decides which step of `/welcome?setup=1` to show from real database state plus the device's optional step cookie.
 * Leaving halfway and returning always continues where the person stopped.
 */
export function resolveOnboardingStep(params: {
  hasName: boolean
  hasAvatar: boolean
  hasSquad: boolean
  avatarStepDone: boolean
  requestedStep?: string | null
}): OnboardingStep {
  const { hasName, hasAvatar, hasSquad, avatarStepDone, requestedStep } = params
  if (!hasName) return "name"
  if (requestedStep === "avatar") return "avatar"
  if (hasSquad) return "notifications"
  if (requestedStep === "squad" || avatarStepDone || hasAvatar) return "squad"
  return "avatar"
}

/** Visible step indicator copy for the guided flow. */
export function onboardingStepProgress(
  step: OnboardingStep,
  options: { fromInvite?: boolean; again?: boolean } = {}
): { current: number; total: number; label: string } | null {
  if (options.fromInvite) {
    // Invite path: Step 1 Name -> Step 2 Join squad -> Step 3 Avatar (optional) -> Step 4 Notifications.
    if (step === "avatar") return { current: 3, total: 4, label: "Step 3 of 4" }
    if (step === "notifications") return { current: 4, total: 4, label: "Step 4 of 4" }
  }
  if (options.again) {
    // Already in a squad: Step 1 Name -> Step 2 Avatar (optional) -> Step 3 Notifications.
    if (step === "name") return { current: 1, total: 3, label: "Step 1 of 3" }
    if (step === "avatar") return { current: 2, total: 3, label: "Step 2 of 3" }
    if (step === "notifications") return { current: 3, total: 3, label: "Step 3 of 3" }
  }
  switch (step) {
    case "name":
      return { current: 1, total: 4, label: "Step 1 of 4" }
    case "avatar":
      return { current: 2, total: 4, label: "Step 2 of 4" }
    case "squad":
      return { current: 3, total: 4, label: "Step 3 of 4" }
    case "notifications":
      return { current: 4, total: 4, label: "Step 4 of 4" }
  }
}

/** Returns whether the one-time first-day hint should appear on Today. */
export function shouldShowFirstDayHint(params: {
  day: number
  completedCount: number
  dismissed: boolean
}): boolean {
  return params.day === 1 && params.completedCount === 0 && !params.dismissed
}

export function firstDayHintStorageKey(userId: string): string {
  return `${FIRST_DAY_HINT_PREFIX}${userId}`
}

/** Best-effort platform default for Home Screen instructions. Both tabs remain selectable. */
export function detectMobilePlatform(userAgent: string): "ios" | "android" {
  return /iphone|ipad|ipod/i.test(userAgent) ? "ios" : "android"
}

/** Builds a cookie string for non-sensitive UI preference cookies (intro seen, onboarding step). */
export function preferenceCookie(name: string, value: string, maxAgeSeconds = 60 * 60 * 24 * 365, secure = false): string {
  return `${name}=${encodeURIComponent(value)}; Path=/; Max-Age=${maxAgeSeconds}; SameSite=Lax${secure ? "; Secure" : ""}`
}

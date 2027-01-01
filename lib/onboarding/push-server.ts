import { cookies } from "next/headers"
import { redirect } from "next/navigation"

import { hasSeenPushStep, PUSH_STEP_SEEN_COOKIE, shouldRedirectToPushStep } from "./push-state"
import { ONBOARDING_NOTIFICATIONS_PATH } from "./state"

/**
 * Redirects Today to the required per-device notification step once when the member is in a squad
 * and this device has not completed it yet. Call from Today ONLY (never from other tabs or deep links).
 */
export async function redirectTodayIfPushStepNeeded(inSquad: boolean): Promise<void> {
  if (!inSquad) return
  const cookieStore = await cookies()
  const pushStepSeen = hasSeenPushStep(cookieStore.get(PUSH_STEP_SEEN_COOKIE)?.value)
  if (shouldRedirectToPushStep({ inSquad, pushStepSeen })) {
    redirect(ONBOARDING_NOTIFICATIONS_PATH)
  }
}

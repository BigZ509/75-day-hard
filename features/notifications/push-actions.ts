"use server"

import { createHash } from "node:crypto"
import { revalidatePath } from "next/cache"
import { validatePushEndpoint, validatePushKeys, validatePushTimezone } from "./push-validation"
import { normalizeQuietHours } from "./push-quiet-hours"
import { pushErrorMessage } from "./push-errors"
import type { PushSettings } from "./push-queries"
import { createClient } from "@/lib/supabase/server"

/**
 * Actions return a result instead of throwing: Next.js hides thrown messages in production builds, and the Profile
 * controls must show what the server actually stored (the UI state comes from this result, not from local guesses).
 */
export type PushActionResult = { ok: true; settings: PushSettings } | { ok: false; message: string }

type Client = Awaited<ReturnType<typeof createClient>>

async function readSettings(supabase: Client): Promise<PushActionResult> {
  const { data, error } = await supabase.rpc("get_push_settings")
  if (error) return { ok: false, message: "Saved, but your push settings could not be reloaded. Refresh the page." }
  revalidatePath("/profile")
  return { ok: true, settings: data as PushSettings }
}

export async function registerPushSubscription(
  subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
  timezone: string,
): Promise<PushActionResult> {
  try {
    validatePushEndpoint(subscription.endpoint)
    validatePushTimezone(timezone)
    validatePushKeys(subscription.keys?.p256dh, subscription.keys?.auth)
  } catch (error) {
    return { ok: false, message: pushErrorMessage(error) }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc("register_push_subscription", {
    p_endpoint: subscription.endpoint,
    p_p256dh: subscription.keys.p256dh,
    p_auth: subscription.keys.auth,
    p_timezone: timezone,
  })
  if (error) return { ok: false, message: pushErrorMessage(error) }
  return readSettings(supabase)
}

export async function removePushSubscription(id: string): Promise<PushActionResult> {
  const supabase = await createClient()
  const { error } = await supabase.rpc("remove_push_subscription", { p_subscription_id: id })
  if (error) return { ok: false, message: "Device could not be removed." }
  return readSettings(supabase)
}

export async function saveNotificationPreferences(input: {
  enabled: boolean
  paused: boolean
  quietStart: string | null
  quietEnd: string | null
  timezone: string
}): Promise<PushActionResult> {
  let quiet: { start: string | null; end: string | null }
  try {
    validatePushTimezone(input.timezone)
    quiet = normalizeQuietHours(input.quietStart, input.quietEnd)
  } catch (error) {
    return { ok: false, message: pushErrorMessage(error) }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc("save_notification_preferences", {
    p_enabled: input.enabled,
    p_paused: input.paused,
    p_quiet_start: quiet.start,
    p_quiet_end: quiet.end,
    p_timezone: input.timezone,
  })
  if (error) return { ok: false, message: pushErrorMessage(error) }
  return readSettings(supabase)
}

/** Used by sign-out; throws on failure so the caller can treat it as best effort. */
export async function removeCurrentBrowserPushSubscription(endpoint: string): Promise<void> {
  validatePushEndpoint(endpoint)
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("get_push_settings")
  if (error) throw new Error("Push device could not be checked")
  const hash = createHash("sha256").update(endpoint).digest("hex")
  const settings = data as PushSettings
  const match = settings.subscriptions.find((subscription) => subscription.active && subscription.endpoint_hash === hash)
  if (!match) return
  const { error: removeError } = await supabase.rpc("remove_push_subscription", { p_subscription_id: match.id })
  if (removeError) throw new Error("Push device could not be removed")
  revalidatePath("/profile")
}

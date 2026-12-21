const MESSAGES: Record<string, string> = {
  endpoint_owned: "This browser's push subscription is linked to another account. Sign out there or remove the device, then try again.",
  invalid_endpoint: "This browser's push service isn't supported.",
  invalid_keys: "This browser returned an invalid push subscription. Try again.",
  invalid_p256dh: "This browser returned an invalid push subscription. Try again.",
  invalid_auth: "This browser returned an invalid push subscription. Try again.",
  invalid_timezone: "That time zone isn't recognised.",
  invalid_quiet_hours: "Quiet hours need both a start and an end time.",
  vapid_unconfigured: "Push isn't available on this server yet.",
}
const FALLBACK = "Push settings could not be saved. Try again."

/** Maps a stable error code from validation or the database to a message; unknown errors never leak their text. */
export function pushErrorMessage(error: unknown): string {
  const text = error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? String(error.message) : ""
  const code = Object.keys(MESSAGES).find((key) => text.includes(key))
  return code ? MESSAGES[code] : FALLBACK
}

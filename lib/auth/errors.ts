/** Supabase Auth error -> a short message a friend can act on. Raw errors never reach the screen. */
export function authErrorMessage(error: { code?: string; status?: number } | null | undefined): string {
  if (!error) return "Something went wrong. Try again."
  if (error.status === 429 || error.code === "over_email_send_rate_limit" || error.code === "over_request_rate_limit") {
    return "Too many attempts. Wait a minute and try again."
  }
  if (error.code === "otp_expired" || error.code === "otp_disabled" || error.status === 403) {
    return "That code is wrong or has expired. Check it, or send a new one."
  }
  if (error.code === "email_address_invalid" || error.code === "validation_failed") {
    return "Enter a valid email address."
  }
  return "Something went wrong. Try again."
}

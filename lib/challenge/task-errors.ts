/** complete_task / get_today errors (stable codes from the M1 migration) -> short messages. */
const MESSAGES: Record<string, string> = {
  below_target: "Log at least the minutes in your approved goal. More is great, but earns the same XP.",
  photo_required: "This one needs a photo.",
  invalid_proof: "That photo couldn't be used. Take or choose it again.",
  not_an_image: "That file isn't a photo we can read (JPEG, PNG or WebP). Try another one.",
  too_large: "That photo is too large. Try another one.",
  storage_failed: "Couldn't save the photo. Check your connection and try again.",
  upload_failed: "Couldn't send the photo. Check your connection and try again.",
  deadline_passed: "Today's window has closed (local midnight). This task can't be completed any more.",
  invalid_fields: "Check the fields: each needs an answer (up to 500 characters).",
  forbidden: "That isn't your task.",
  idempotency_key_reused: "Something went wrong. Close this and try again.",
  not_authenticated: "Sign in again to continue.",
}

export function taskErrorMessage(error: { message?: string } | null | undefined): string {
  return (error?.message && MESSAGES[error.message]) || "Couldn't save that. Check your connection and try again."
}

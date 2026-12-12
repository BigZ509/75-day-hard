/** Challenge command errors (stable codes from the M1 migration) -> short messages. */
const MESSAGES: Record<string, string> = {
  forbidden: "Only the squad admin can do that.",
  not_authenticated: "Sign in again to continue.",
  invalid_timezone: "Choose a time zone from the list.",
  invalid_start_date: "Pick a start date from today up to a year ahead.",
  challenge_started: "The challenge has started, so its dates can't change.",
  rules_version_mismatch: "The rules changed. Reload and review them again.",
  rules_not_accepted: "Accept the challenge rules first.",
  invalid_commitments: "Fill in every goal (up to 120 characters) and 5 to 240 minutes for the personal ones.",
  not_pending: "Those goals were already handled.",
  challenge_ending: "The challenge ends this week, so goals can't change any more.",
}

export function challengeErrorMessage(error: { message?: string } | null | undefined): string {
  return (error?.message && MESSAGES[error.message]) || "Something went wrong. Try again."
}

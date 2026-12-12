/** Database command errors (stable codes raised by the T-002 functions) -> short messages. Raw errors never reach the screen. */
export const INVITE_INVALID_MESSAGE = "This invite link isn't valid. Ask your squad for a new one."

export function squadErrorMessage(error: { message?: string; code?: string } | null | undefined): string {
  switch (error?.message) {
    case "invite_invalid":
      return INVITE_INVALID_MESSAGE
    case "forbidden":
      return "Only the squad admin can do that."
    case "not_authenticated":
      return "Sign in again to continue."
  }
  if (error?.code === "23514") return "Squad names are 1 to 60 characters."
  return "Something went wrong. Try again."
}

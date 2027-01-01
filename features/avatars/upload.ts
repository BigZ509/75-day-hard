import { AVATAR_ERRORS, avatarError } from "@/lib/avatars"

/** Sends a cropped picture from the browser: as the member's own avatar, or into a squad's set. Errors are ready to show. */
export async function uploadAvatar(file: File, squad?: { id: string; name: string }): Promise<{ ok: true } | { ok: false; message: string }> {
  const form = new FormData()
  form.set("file", file)
  if (squad) {
    form.set("squadId", squad.id)
    form.set("name", squad.name)
  }
  try {
    const response = await fetch("/api/avatar", { method: "POST", body: form })
    if (response.ok && !response.redirected) return { ok: true } // redirected: signed out, so this is the sign-in page
    const body = (await response.json().catch(() => null)) as { error?: unknown } | null
    return { ok: false, message: AVATAR_ERRORS[response.redirected ? "not_authenticated" : avatarError(body?.error)] }
  } catch {
    return { ok: false, message: AVATAR_ERRORS.failed }
  }
}

"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { authErrorMessage } from "@/lib/auth/errors"
import { safeNext } from "@/lib/auth/redirect"
import { DEFAULT_HANDLE, isCode, isEmail, isHandle, normalizeCode, normalizeEmail, normalizeHandle } from "@/lib/auth/validation"
import { createClient } from "@/lib/supabase/server"

export interface SignInState {
  step: "email" | "code"
  email: string
  next: string
  error?: string
  notice?: string
}

/**
 * One action for the whole sign-in card. `intent` is the button pressed: send a code, verify it, or start over.
 * Codes only, no passwords or links (D-014). New emails become accounts; RLS keeps them out of every squad until invited.
 */
export async function signInStep(previous: SignInState, form: FormData): Promise<SignInState> {
  const intent = String(form.get("intent") ?? "send")
  const next = safeNext(String(form.get("next") ?? ""))
  const email = normalizeEmail(String(form.get("email") ?? previous.email))

  if (intent === "change-email") return { step: "email", email, next }

  const supabase = await createClient()
  if (intent === "send" || intent === "resend") {
    if (!isEmail(email)) return { step: "email", email, next, error: "Enter a valid email address." }
    const { error } = await supabase.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })
    if (error) return { step: intent === "resend" ? "code" : "email", email, next, error: authErrorMessage(error) }
    return { step: "code", email, next, notice: intent === "resend" ? "We sent a new code." : undefined }
  }

  const code = normalizeCode(String(form.get("code") ?? ""))
  if (!isCode(code)) return { step: "code", email, next, error: "Enter the 6-digit code from the email." }
  const { data, error } = await supabase.auth.verifyOtp({ email, token: code, type: "email" })
  if (error || !data.user) return { step: "code", email, next, error: authErrorMessage(error) }

  const { data: profile } = await supabase.from("profiles").select("handle").eq("user_id", data.user.id).single()
  redirect(profile?.handle === DEFAULT_HANDLE ? `/welcome?next=${encodeURIComponent(next)}` : next)
}

export interface NameState {
  error?: string
  saved?: boolean
  /** The name as entered (kept in the field after saving or after an error, review T-102 R4) */
  handle?: string
}

/** Sets the signed-in user's own display name (the only profile column clients may write, T-002). */
export async function saveName(_previous: NameState, form: FormData): Promise<NameState> {
  const handle = normalizeHandle(String(form.get("handle") ?? ""))
  if (!isHandle(handle) || handle === DEFAULT_HANDLE) {
    return { error: "Enter the name your squad should see (up to 40 characters).", handle: String(form.get("handle") ?? "") }
  }

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) redirect("/sign-in")
  const { error } = await supabase.from("profiles").update({ handle }).eq("user_id", auth.user.id)
  if (error) return { error: "Couldn't save your name. Try again.", handle }

  const next = form.get("next")
  if (typeof next === "string") redirect(safeNext(next))
  revalidatePath("/profile")
  return { saved: true, handle }
}

export async function signOut() {
  const supabase = await createClient()
  const { error } = await supabase.auth.signOut()
  // If Supabase couldn't end the session everywhere (network or server error), at least clear it on this device,
  // so the proxy can't send the user straight back into the app (review T-102 R2).
  if (error) await supabase.auth.signOut({ scope: "local" })
  redirect("/sign-in")
}

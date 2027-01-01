"use server"

import { cookies } from "next/headers"
import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { isOnboardingStepCookie, ONBOARDING_STEP_COOKIE } from "@/lib/onboarding/state"
import { createClient } from "@/lib/supabase/server"
import { squadErrorMessage, INVITE_INVALID_MESSAGE } from "@/lib/squads/errors"
import { invitePath, isInviteToken, isSquadName, normalizeSquadName } from "@/lib/squads/validation"

/**
 * Squad commands. Each calls a T-002 database function as the signed-in user; the database checks who they are and
 * what they may do. Nothing here writes a table directly.
 */

export interface FormState {
  error?: string
}

export async function createSquad(_previous: FormState, form: FormData): Promise<FormState> {
  const name = normalizeSquadName(String(form.get("name") ?? ""))
  if (!isSquadName(name)) return { error: "Squad names are 1 to 60 characters." }
  const supabase = await createClient()
  const { error } = await supabase.rpc("create_group", { p_name: name })
  if (error) return { error: squadErrorMessage(error) }
  revalidatePath("/profile")
  return {}
}

export interface InviteState {
  error?: string
  /** Shown once to the admin; never stored by the app (only its hash exists, in the database). */
  path?: string
}

export async function createInviteLink(_previous: InviteState, form: FormData): Promise<InviteState> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("create_invite", { p_group_id: String(form.get("squadId") ?? "") })
  if (error || typeof data !== "string") return { error: squadErrorMessage(error) }
  return { path: invitePath(data) }
}

export async function joinSquad(_previous: FormState, form: FormData): Promise<FormState> {
  const token = String(form.get("token") ?? "")
  if (!isInviteToken(token)) return { error: INVITE_INVALID_MESSAGE }
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  let priorSquadCount = 0
  if (auth.user) {
    const { count } = await supabase
      .from("group_members")
      .select("group_id", { count: "exact", head: true })
      .eq("user_id", auth.user.id)
      .eq("status", "active")
    priorSquadCount = count ?? 0
  }
  const { error } = await supabase.rpc("join_group", { p_token: token })
  if (error) return { error: squadErrorMessage(error) }
  revalidatePath("/profile")
  revalidatePath("/today")

  // Joining a second squad from You keeps today's exact behavior.
  if (priorSquadCount > 0 || !auth.user) redirect("/profile?joined=1")

  const [{ data: profile }, cookieStore] = await Promise.all([
    supabase.from("profiles").select("avatar, avatar_picture_id").eq("user_id", auth.user.id).maybeSingle(),
    cookies(),
  ])
  const hasAvatar = Boolean(profile?.avatar || profile?.avatar_picture_id)
  const avatarSkipped = isOnboardingStepCookie(cookieStore.get(ONBOARDING_STEP_COOKIE)?.value) === "squad"
  redirect(hasAvatar || avatarSkipped ? "/welcome?setup=1&from=invite&step=notifications" : "/welcome?setup=1&from=invite&step=avatar")
}

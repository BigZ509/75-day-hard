"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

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
  const { error } = await supabase.rpc("join_group", { p_token: token })
  if (error) return { error: squadErrorMessage(error) }
  revalidatePath("/profile")
  redirect("/profile?joined=1")
}

"use server"

import { revalidatePath } from "next/cache"
import { redirect } from "next/navigation"

import { challengeErrorMessage } from "@/lib/challenge/errors"
import type { Preset, Targets } from "@/lib/challenge/presets"
import { createClient } from "@/lib/supabase/server"

/** Challenge setup commands. Each calls an M1 database function as the signed-in user, which checks everything again. */

export interface FormState {
  error?: string
}

export async function configureChallenge(_previous: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient()
  const { error } = await supabase.rpc("configure_challenge", {
    p_group_id: String(form.get("squadId") ?? ""),
    p_start_date: String(form.get("startDate") ?? ""),
    p_timezone: String(form.get("timezone") ?? ""),
  })
  if (error) return { error: challengeErrorMessage(error) }
  revalidatePath("/", "layout")
  redirect("/challenge/rules")
}

export async function acceptRules(_previous: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient()
  const { error } = await supabase.rpc("accept_rules", {
    p_challenge_id: String(form.get("challengeId") ?? ""),
    p_version: Number(form.get("version")),
  })
  if (error) return { error: challengeErrorMessage(error) }
  revalidatePath("/", "layout")
  redirect("/challenge/goals")
}

/** Goals arrive as JSON from the goals form; the database validates every slot (propose_commitments). */
export async function proposeGoals(_previous: FormState, form: FormData): Promise<FormState> {
  let targets: Targets
  try {
    targets = JSON.parse(String(form.get("targets") ?? "{}"))
  } catch {
    return { error: challengeErrorMessage({ message: "invalid_commitments" }) }
  }
  const supabase = await createClient()
  const { error } = await supabase.rpc("propose_commitments", {
    p_challenge_id: String(form.get("challengeId") ?? ""),
    p_preset: String(form.get("preset") ?? "") as Preset,
    p_targets: targets,
  })
  if (error) return { error: challengeErrorMessage(error) }
  revalidatePath("/", "layout")
  redirect("/today")
}

export async function approveGoals(_previous: FormState, form: FormData): Promise<FormState> {
  const supabase = await createClient()
  const { error } = await supabase.rpc("approve_commitments", { p_commitment_id: String(form.get("commitmentId") ?? "") })
  if (error) return { error: challengeErrorMessage(error) }
  revalidatePath("/", "layout")
  return {}
}

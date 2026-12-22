import { createClient } from "@supabase/supabase-js"

import { presetTargets } from "@/lib/challenge/presets"

import { localStack } from "../../support/local-stack"
import { admin } from "./admin"

const stack = localStack()

/**
 * Puts an existing (UI-signed-in) user through setup via the real database functions, signed in as themselves:
 * create a squad, set up a challenge starting today, accept the rules, propose goals and self-approve as admin.
 * Used for the shared test member, so the route tests see a ready challenge without clicking through setup.
 */
export async function seedReadyChallenge(email: string, squadName = "Test squad") {
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email })
  if (link.error) throw link.error
  const user = createClient(stack.url, stack.publicKey, { auth: { persistSession: false, autoRefreshToken: false } })
  const verified = await user.auth.verifyOtp({ email, token: link.data.properties.email_otp, type: "email" })
  if (verified.error) throw verified.error

  const call = async (fn: string, args: Record<string, unknown>) => {
    const { data, error } = await user.rpc(fn, args)
    if (error) throw new Error(`${fn}: ${error.message}`)
    return data
  }
  const groupId = await call("create_group", { p_name: squadName })
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "America/New_York", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date())
  const challengeId = await call("configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
  await call("accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await call("propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
  const { data: pending } = await user.from("commitments").select("id").eq("challenge_id", challengeId).eq("status", "proposed").single()
  await call("approve_commitments", { p_commitment_id: pending!.id })
  return { groupId, challengeId, userId: verified.data.user!.id }
}

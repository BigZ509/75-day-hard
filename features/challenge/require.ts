import { redirect } from "next/navigation"

import { getChallengeContext } from "@/features/challenge/queries"
import { getAuthenticatedSession } from "@/lib/supabase/server"

export async function requireChallengeSession(path: string) {
  const { supabase, user } = await getAuthenticatedSession()
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(path)}`)
  return { supabase, user }
}

/** The signed-in user's setup context; the proxy also verifies the session. */
export async function requireChallengeContext(path: string) {
  const { supabase, user } = await requireChallengeSession(path)
  return getChallengeContext(supabase, user.id)
}

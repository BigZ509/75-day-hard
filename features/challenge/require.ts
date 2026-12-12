import { redirect } from "next/navigation"

import { getChallengeContext } from "@/features/challenge/queries"
import { createClient } from "@/lib/supabase/server"

/** The signed-in user's challenge context for a page; signed-out visitors go to sign-in (the proxy also checks). */
export async function requireChallengeContext(path: string) {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  if (!data.user) redirect(`/sign-in?next=${encodeURIComponent(path)}`)
  return getChallengeContext(supabase, data.user.id)
}

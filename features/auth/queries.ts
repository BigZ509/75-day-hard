import type { SupabaseClient } from "@supabase/supabase-js"

import { DEFAULT_HANDLE } from "@/lib/auth/validation"

/** The signed-in member's own profile. `name` is empty until they choose one. A failed read is an error, not "no name". */
export async function getMyProfile(supabase: SupabaseClient, userId: string): Promise<{ name: string }> {
  const { data, error } = await supabase.from("profiles").select("handle").eq("user_id", userId).single()
  if (error) throw new Error(`Profile: ${error.message}`)
  return { name: data.handle === DEFAULT_HANDLE ? "" : (data.handle as string) }
}

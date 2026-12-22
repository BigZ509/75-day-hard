import { createServerClient } from "@supabase/ssr"
import { cookies } from "next/headers"
import { cache } from "react"

import { supabaseEnv } from "@/lib/supabase/env"

/** Supabase acting as the signed-in user (from their cookies), for Server Components and Server Actions. */
export async function createClient() {
  const cookieStore = await cookies()
  const { url, key } = supabaseEnv()
  return createServerClient(url, key, {
    cookies: {
      getAll: () => cookieStore.getAll(),
      setAll: (cookiesToSet) => {
        try {
          for (const { name, value, options } of cookiesToSet) cookieStore.set(name, value, options)
        } catch {
          // Server Components can't set cookies. proxy.ts refreshes the session on every request instead.
        }
      },
    },
  })
}

/** Share the verified user and cookie-bound client within a server render. */
export const getAuthenticatedSession = cache(async () => {
  const supabase = await createClient()
  const { data } = await supabase.auth.getUser()
  return { supabase, user: data.user }
})

export async function getUser() {
  const { user } = await getAuthenticatedSession()
  return user
}

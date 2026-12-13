"use client"

import { createBrowserClient } from "@supabase/ssr"

/**
 * The browser's Supabase client, signed in through the same session cookies as the server (@supabase/ssr).
 * Publishable key only: it can do exactly what RLS allows the user. Used for Realtime (M2 stage E).
 */
export function createClient() {
  return createBrowserClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!)
}

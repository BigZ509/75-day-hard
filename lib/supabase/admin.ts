import { createClient } from "@supabase/supabase-js"

import { supabaseEnv } from "@/lib/supabase/env"

/**
 * The ONLY place the app reads the secret key (D-028). It bypasses RLS, so it is used for photos only: storing one the
 * proof route has already checked and stripped, marking its upload intent as stored, reading one the photo route has just
 * found visible to this viewer, and storing the smaller copies of it (lib/proof/copies.ts). Never import this from a
 * client component; tests/unit/secret-key.test.ts fails if any other app file references the key.
 */
export function createAdminClient() {
  if (typeof window !== "undefined") throw new Error("The admin client is server-only.")
  const key = process.env.SUPABASE_SECRET_KEY
  if (!key) throw new Error("SUPABASE_SECRET_KEY is missing. Run `npm run db:env` and restart the server.")
  return createClient(supabaseEnv().url, key, { auth: { persistSession: false, autoRefreshToken: false } })
}

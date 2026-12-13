/**
 * The two public Supabase settings. Both are safe in the browser: the publishable key only lets a client do what
 * RLS allows. The secret key is never read by the app (tests only).
 */
export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY)
}

export function supabaseEnv(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  if (!url || !key) {
    throw new Error("Supabase isn't configured. Run `npm run db:start && npm run db:env`, then restart the app.")
  }
  return { url, key }
}

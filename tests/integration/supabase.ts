import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"

import { createClient, type SupabaseClient } from "@supabase/supabase-js"

/**
 * Keys for the LOCAL stack, read from `supabase status` at test time so no key is ever written to a file.
 * The secret (service-role) key bypasses RLS: it is used here only to create synthetic users and to set up states
 * a client can't reach (an expired invite, a removed member). It must never appear in app code (T-002 criterion 4).
 */
function localStack() {
  let out: string
  try {
    out = execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
  } catch {
    throw new Error("Local Supabase isn't running. Start Docker Desktop, then run `npm run db:start`.")
  }
  const env: Record<string, string> = {}
  for (const line of out.split("\n")) {
    const match = line.match(/^([A-Z_]+)="?(.*?)"?$/)
    if (match) env[match[1]] = match[2]
  }
  // CLI 3.x prints the new key names; older versions print ANON_KEY / SERVICE_ROLE_KEY.
  const url = env.API_URL
  const publicKey = env.PUBLISHABLE_KEY || env.ANON_KEY
  const secretKey = env.SECRET_KEY || env.SERVICE_ROLE_KEY
  if (!url || !publicKey || !secretKey) throw new Error("`supabase status -o env` didn't print the API URL and keys.")
  return { url, publicKey, secretKey }
}

const stack = localStack()
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

/** Bypasses RLS. Setup and inspection only. */
export const admin = createClient(stack.url, stack.secretKey, noSession)

/**
 * Runs read-only SQL as the database owner inside the local container (`supabase_db_<project_id>`, project_id "locked75"
 * in supabase/config.jsonc), one result row per line. For facts the API can't show, such as table privileges.
 */
export function psql(query: string): string[] {
  const out = execFileSync("docker", ["exec", "supabase_db_locked75", "psql", "-U", "postgres", "-d", "postgres", "-At", "-c", query], {
    encoding: "utf8",
  })
  return out.split("\n").filter(Boolean)
}

/** A signed-out visitor. */
export function anonClient(): SupabaseClient {
  return createClient(stack.url, stack.publicKey, noSession)
}

export interface TestUser {
  id: string
  client: SupabaseClient
}

/** A fresh synthetic user, signed in through the email one-time-code check the app uses (D-014). No email is sent. */
export async function signedInUser(name: string): Promise<TestUser> {
  const email = `${name}-${randomUUID()}@example.test`
  const created = await admin.auth.admin.createUser({ email, email_confirm: true })
  if (created.error) throw created.error
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email })
  if (link.error) throw link.error
  const client = anonClient()
  const verified = await client.auth.verifyOtp({ email, token: link.data.properties.email_otp, type: "email" })
  if (verified.error) throw verified.error
  return { id: created.data.user.id, client }
}

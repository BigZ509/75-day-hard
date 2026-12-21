import { execFileSync } from "node:child_process"
import { randomUUID } from "node:crypto"

import { createClient, type SupabaseClient } from "@supabase/supabase-js"

import { localStack, resolveLocalDatabaseContainer } from "../support/local-stack"

// The secret key bypasses RLS: used here only to create synthetic users and set up states a client can't reach.
const stack = localStack()
const noSession = { auth: { persistSession: false, autoRefreshToken: false } }

/** Bypasses RLS. Setup and inspection only. */
export const admin = createClient(stack.url, stack.secretKey, noSession)

/**
 * Runs SQL as the database owner inside the current local stack's database container, one result row per line. For
 * facts the API can't show, such as table privileges, and for integration fixtures that need direct database access.
 */
export function localDatabaseContainer(): string {
  const names = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" }).split("\n").filter(Boolean)
  return resolveLocalDatabaseContainer(process.env.SUPABASE_STACK, names)
}

export function psql(query: string): string[] {
  const container = localDatabaseContainer()
  const out = execFileSync("docker", ["exec", container, "psql", "-U", "postgres", "-d", "postgres", "-At", "-c", query], {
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

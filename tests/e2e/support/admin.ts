import { createHash } from "node:crypto"

import { createClient } from "@supabase/supabase-js"

import { localStack } from "../../support/local-stack"

const stack = localStack()

/** Bypasses RLS. Only for setting up states the UI can't reach (e.g. a used-up invite). Never given to the app. */
export const admin = createClient(stack.url, stack.secretKey, { auth: { persistSession: false, autoRefreshToken: false } })

export const sha256 = (token: string) => createHash("sha256").update(token).digest("hex")

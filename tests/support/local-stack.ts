import { execFileSync } from "node:child_process"

export interface LocalStack {
  url: string
  publicKey: string
  /** Bypasses RLS. Tests only; never given to the app. */
  secretKey: string
  mailpitUrl: string
}

/**
 * Settings of the LOCAL Supabase stack, read from `supabase status` when tests start, so no key is written to a file.
 * Shared by the database tests (tests/integration) and the browser tests (playwright.config.ts).
 */
export function localStack(): LocalStack {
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
  const stack = {
    url: env.API_URL,
    publicKey: env.PUBLISHABLE_KEY || env.ANON_KEY,
    secretKey: env.SECRET_KEY || env.SERVICE_ROLE_KEY,
    mailpitUrl: env.MAILPIT_URL || env.INBUCKET_URL,
  }
  if (!stack.url || !stack.publicKey || !stack.secretKey || !stack.mailpitUrl) {
    throw new Error("`supabase status -o env` didn't print the API URL, keys and mail viewer URL.")
  }
  return stack
}

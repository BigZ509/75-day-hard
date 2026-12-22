import { execFileSync } from "node:child_process"

export interface LocalStack {
  url: string
  publicKey: string
  /** Bypasses RLS. Tests only; never given to the app. */
  secretKey: string
  mailpitUrl: string
}

export function parseLocalStackStatus(output: string): LocalStack {
  const status = JSON.parse(output) as Record<string, unknown>
  const values = (status.env && typeof status.env === "object" ? status.env : status) as Record<string, string | undefined>
  return {
    url: values.API_URL ?? "",
    publicKey: values.PUBLISHABLE_KEY || values.ANON_KEY || "",
    secretKey: values.SECRET_KEY || values.SERVICE_ROLE_KEY || "",
    mailpitUrl: values.MAILPIT_URL || values.INBUCKET_URL || "",
  }
}

export function resolveLocalDatabaseContainer(stackName: string | undefined, containerNames: string[]): string {
  const project = stackName || "locked75"
  const matches = containerNames.filter(
    (name) => name === `supabase_db_${project}` || (project !== "locked75" && name.includes(`-${project}-database-`)),
  )
  if (matches.length === 1) return matches[0]
  throw new Error(`Could not identify the local database container for stack ${project}.`)
}

export function localDatabaseContainer(): string {
  const names = execFileSync("docker", ["ps", "--format", "{{.Names}}"], { encoding: "utf8" }).split("\n").filter(Boolean)
  return resolveLocalDatabaseContainer(process.env.SUPABASE_STACK, names)
}

/**
 * Settings of the LOCAL Supabase stack, read from `supabase status` when tests start, so no key is written to a file.
 * Shared by the database tests (tests/integration) and the browser tests (playwright.config.ts).
 */
export function localStack(): LocalStack {
  let out: string
  try {
    const args = ["supabase", "status", "--output-format", "json"]
    const workdir = process.env.LOCKED75_TEST_SUPABASE_WORKDIR
    if (workdir) args.push("--workdir", workdir)
    out = execFileSync("npx", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
  } catch {
    throw new Error("Local Supabase isn't running. Start Docker Desktop, then run `npm run db:start`.")
  }
  const stack = parseLocalStackStatus(out)
  if (!stack.url || !stack.publicKey || !stack.secretKey || !stack.mailpitUrl) {
    throw new Error("`supabase status --output-format json` didn't print the API URL, keys and mail viewer URL.")
  }
  for (const url of [stack.url, stack.mailpitUrl]) {
    if (!["127.0.0.1", "localhost", "[::1]"].includes(new URL(url).hostname)) {
      throw new Error("Tests require a loopback Supabase API and mail viewer.")
    }
  }
  return stack
}

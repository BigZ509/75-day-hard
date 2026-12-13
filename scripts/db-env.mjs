// Writes .env.local for `npm run dev` from the running local Supabase stack (D-015). Only the URL and the
// publishable key: both are safe in the browser. The secret key is never written for the app.
import { execFileSync } from "node:child_process"
import { writeFileSync } from "node:fs"

const out = execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
const env = Object.fromEntries(
  out.split("\n").map((line) => line.match(/^([A-Z_]+)="?(.*?)"?$/)).filter(Boolean).map((m) => [m[1], m[2]])
)
const url = env.API_URL
const key = env.PUBLISHABLE_KEY || env.ANON_KEY
const secret = env.SECRET_KEY || env.SERVICE_ROLE_KEY // server-only: used by the photo proof route alone (D-028)
if (!url || !key) {
  console.error("Local Supabase isn't running. Start Docker Desktop, then `npm run db:start`.")
  process.exit(1)
}
writeFileSync(".env.local", `NEXT_PUBLIC_SUPABASE_URL=${url}\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key}\n# Server only (never NEXT_PUBLIC_): stores checked photo proof (D-028)\nSUPABASE_SECRET_KEY=${secret}\n`)
console.log(`Wrote .env.local (${url}; publishable key, plus the secret key for the server-only photo route).`)

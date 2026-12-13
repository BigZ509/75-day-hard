// `npm run dev:phone`: serves the app to a phone on the same network as this Mac (development only).
// - Next.js 16 blocks dev assets for origins other than localhost, so the Mac's LAN address is passed in as an allowed
//   dev origin (next.config.ts reads LOCKED75_DEV_ORIGINS).
// - The phone talks to Supabase directly for live updates, so the public Supabase URL uses the LAN address too
//   (127.0.0.1 on a phone would mean the phone itself). Only the URL and publishable key are used, as in `.env.local`.
// Use it on a private network only: the local Supabase stack listens on all interfaces.
import { execFileSync, spawn } from "node:child_process"
import { networkInterfaces } from "node:os"

const lan = Object.values(networkInterfaces()).flat().find((a) => a && a.family === "IPv4" && !a.internal)?.address
if (!lan) {
  console.error("No network address found. Connect this Mac to the same Wi-Fi or hotspot as your phone.")
  process.exit(1)
}
let env
try {
  env = execFileSync("npx", ["supabase", "status", "-o", "env"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] })
} catch {
  console.error("Local Supabase isn't running. Start Docker Desktop, then `npm run db:start`.")
  process.exit(1)
}
const read = (name) => env.match(new RegExp(`^${name}="?(.*?)"?$`, "m"))?.[1]
const key = read("PUBLISHABLE_KEY") || read("ANON_KEY")
const apiPort = new URL(read("API_URL")).port
const mailPort = new URL(read("MAILPIT_URL") || "http://127.0.0.1:55324").port

console.log(`\n  On your phone:   http://${lan}:3000`)
console.log(`  Sign-in codes:   http://${lan}:${mailPort}  (or http://127.0.0.1:${mailPort} on this Mac)\n`)
spawn("npx", ["next", "dev", "-H", "0.0.0.0", "-p", "3000"], {
  stdio: "inherit",
  env: {
    ...process.env,
    NEXT_PUBLIC_SUPABASE_URL: `http://${lan}:${apiPort}`,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY: key,
    LOCKED75_DEV_ORIGINS: lan,
  },
}).on("exit", (code) => process.exit(code ?? 0))

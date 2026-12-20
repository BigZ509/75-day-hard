import { spawn } from "node:child_process"
import { mkdtemp, writeFile, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { setTimeout as delay } from "node:timers/promises"
const secret = "locked75-local-runtime-smoke-only"
const dir = await mkdtemp(join(tmpdir(), "locked75-edge-smoke-"))
const envFile = join(dir, "edge.env")
await writeFile(envFile, `T06_RUNTIME_SMOKE=1\nT06_WORKER_SECRET=${secret}\n`)
const child = spawn("npx", ["supabase", "functions", "serve", "dispatch-push", "--env-file", envFile], { stdio: "ignore" })
try {
  let response
  for (let i = 0; i < 60; i++) {
    try { response = await fetch("http://127.0.0.1:55321/functions/v1/dispatch-push", { method: "POST", headers: { "x-t06-worker-secret": secret } }); if (response.status !== 404 && response.status !== 500 && response.status !== 502 && response.status !== 503) break; } catch {}
    await delay(1000)
  }
  if (!response?.ok) throw new Error(`Edge runtime returned ${response?.status || "no response"}`)
  const result = await response.json()
  if (result.smoke !== true || !result.publicKey || !result.privateKey) throw new Error("web-push import/key generation smoke failed")
  const { request, summary, failures } = result
  if (!request?.vapidAuthorization || request.contentEncoding !== "aes128gcm" || !(request.encryptedBytes > 0)) throw new Error(`web-push request build failed: ${JSON.stringify(request)}`)
  // The closed local port must surface as provider_network and a scheduled retry, never as sent.
  if (summary?.claimed !== 1 || summary.sent !== 0 || summary.retried !== 1 || failures?.length !== 1 || failures[0].code !== "provider_network" || failures[0].status !== null) {
    throw new Error(`real worker/sender path failed: ${JSON.stringify({ summary, failures })}`)
  }
  process.stdout.write(`PASS: Supabase Edge Runtime imported web-push, built an encrypted VAPID request (${request.encryptedBytes} bytes, not sent), and the real worker+sender reported a closed local port as provider_network for retry.\n`)
} finally { child.kill("SIGTERM"); await rm(dir, { recursive: true, force: true }) }

import { createClient } from "npm:@supabase/supabase-js@2.120.0"
import { createPushSender } from "./push-sender.ts"
import { createDispatchWorker, toPushClaims, toPushPreparation, verifyWorkerSecret, type PushWorkerRpc, type WorkerErrorCode } from "./worker-core.ts"

Deno.serve(async (request) => {
  const expected = Deno.env.get("T06_WORKER_SECRET") || ""
  const received = request.headers.get("x-t06-worker-secret") || ""
  if (!await verifyWorkerSecret(received, expected)) return new Response("Unauthorized", { status: 401 })
  if (Deno.env.get("T06_RUNTIME_SMOKE") === "1") {
    // Loaded only in the local smoke run, so the production path never imports it.
    const { runRuntimeSmoke } = await import("./runtime-smoke.ts")
    return Response.json(await runRuntimeSmoke())
  }
  const url = Deno.env.get("SUPABASE_URL") || "", key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || ""
  const publicKey = Deno.env.get("VAPID_PUBLIC_KEY") || "", privateKey = Deno.env.get("VAPID_PRIVATE_KEY") || "", subject = Deno.env.get("VAPID_SUBJECT") || ""
  if (!url || !key || !publicKey || !privateKey || !subject) return new Response("Push worker unavailable", { status: 503 })
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
  const call = async (name: string, args: Record<string, unknown> = {}) => { const { data, error } = await client.rpc(name, args); if (error) throw new Error("worker_rpc_failed"); return data }
  const rpc: PushWorkerRpc = {
    async claim(limit, seconds) { return toPushClaims(await call("claim_push_deliveries", { p_limit: limit, p_lease_seconds: seconds })) },
    async prepare(id, token) { return toPushPreparation(await call("prepare_push_delivery", { p_delivery_id: id, p_lease_token: token })) },
    async complete(id, token) { return call("complete_push_delivery", { p_delivery_id: id, p_lease_token: token }) },
    async fail(id, token, code: WorkerErrorCode, status) { return call("fail_push_delivery", { p_delivery_id: id, p_lease_token: token, p_error_code: code, p_status: status }) },
  }
  try {
    const worker = createDispatchWorker({ rpc, sender: createPushSender({ publicKey, privateKey, subject }), now: () => Date.now() })
    const summary = await worker(Date.now() + 100_000)
    return Response.json(summary)
  } catch { return new Response("Push dispatch failed", { status: 500 }) }
})

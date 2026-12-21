type PushMessage = { endpoint: string; keys: { p256dh: string; auth: string }; notificationId: string; body: string }
type PushResult = { status: number } | { networkError: true }
type PushSender = { send(input: PushMessage): Promise<PushResult> }
export type PushClaim = { deliveryId: string; leaseToken: string; notificationId: string }
export type PushPreparation = { state: "send"; notificationId: string; endpoint: string; keys: { p256dh: string; auth: string }; body: string } | { state: "defer" } | { state: "cancel" } | { state: "lease_lost" }
export type WorkerErrorCode = "endpoint_gone" | "provider_timeout" | "provider_rate_limited" | "provider_5xx" | "provider_network" | "provider_3xx" | "provider_4xx" | "vapid_invalid"
export interface PushWorkerRpc { claim(limit: number, leaseSeconds: number): Promise<PushClaim[]>; prepare(id: string, token: string): Promise<PushPreparation>; complete(id: string, token: string): Promise<boolean>; fail(id: string, token: string, code: WorkerErrorCode, status: number | null): Promise<string> }
export type WorkerSummary = { claimed: number; sent: number; deferred: number; cancelled: number; retried: number; terminal: number; leaseLost: number }
const genericBody = "New squad activity in LOCKED75."
function safeBody(value: unknown): string {
  if (typeof value !== "string") return genericBody
  const body = value.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim()
  return body ? Array.from(body).slice(0, 120).join("") : genericBody
}
/** Task copy is informational and contains only the actor handle; it never asks a recipient to use the app. */
export function buildPushPayload(notificationId: string, body: string): string {
  return JSON.stringify({ title: "LOCKED75", body: safeBody(body), tag: notificationId, notificationId })
}
const nonEmpty = (value: unknown): value is string => typeof value === "string" && value.length > 0
/** claim_push_deliveries rows arrive in snake_case from SQL; the worker reads camelCase. */
export function toPushClaims(rows: unknown): PushClaim[] {
  if (!Array.isArray(rows)) throw new Error("invalid_claim_result")
  return rows.map((r: { delivery_id?: unknown; lease_token?: unknown; notification_id?: unknown }) => {
    if (!nonEmpty(r?.delivery_id) || !nonEmpty(r?.lease_token) || !nonEmpty(r?.notification_id)) throw new Error("invalid_claim_result")
    return { deliveryId: r.delivery_id, leaseToken: r.lease_token, notificationId: r.notification_id }
  })
}
/**
 * prepare_push_delivery returns jsonb with snake_case keys. A "send" without a notification id or keys is refused
 * (the caller records it as a failure) rather than delivered with an empty tag the service worker cannot open.
 */
export function toPushPreparation(raw: unknown): PushPreparation {
  const r = (raw ?? {}) as { state?: unknown; notification_id?: unknown; endpoint?: unknown; body?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }
  if (r.state === "defer" || r.state === "cancel" || r.state === "lease_lost") return { state: r.state }
  if (r.state === "send" && nonEmpty(r.notification_id) && nonEmpty(r.endpoint) && nonEmpty(r.keys?.p256dh) && nonEmpty(r.keys?.auth)) {
    return { state: "send", notificationId: r.notification_id, endpoint: r.endpoint, keys: { p256dh: r.keys.p256dh, auth: r.keys.auth }, body: safeBody(r.body) }
  }
  throw new Error("invalid_prepare_result")
}
export function classifyPushResult(result: PushResult): { code: WorkerErrorCode; status: number | null } | null {
  if ("networkError" in result) return { code: "provider_network", status: null }
  if (result.status >= 200 && result.status < 300) return null
  if (result.status === 404 || result.status === 410) return { code: "endpoint_gone", status: result.status }
  if (result.status === 408) return { code: "provider_timeout", status: result.status }
  if (result.status === 429) return { code: "provider_rate_limited", status: result.status }
  if (result.status >= 500) return { code: "provider_5xx", status: result.status }
  if (result.status >= 300) return { code: result.status < 400 ? "provider_3xx" : "provider_4xx", status: result.status }
  return { code: "provider_4xx", status: result.status }
}
export function createDispatchWorker(deps: { rpc: PushWorkerRpc; sender: PushSender; now: () => number }) {
  return async (deadlineMs: number): Promise<WorkerSummary> => {
    const summary: WorkerSummary = { claimed: 0, sent: 0, deferred: 0, cancelled: 0, retried: 0, terminal: 0, leaseLost: 0 }
    while (deps.now() < deadlineMs) {
      const claims = await deps.rpc.claim(50, 180)
      if (!claims.length) break
      summary.claimed += claims.length
      for (const claim of claims) {
        if (deps.now() >= deadlineMs) return summary
        try {
          const prepared = await deps.rpc.prepare(claim.deliveryId, claim.leaseToken)
          if (prepared.state === "defer") { summary.deferred++; continue }
          if (prepared.state === "cancel") { summary.cancelled++; continue }
          if (prepared.state === "lease_lost") { summary.leaseLost++; continue }
          const result = classifyPushResult(await deps.sender.send({ endpoint: prepared.endpoint, keys: prepared.keys, notificationId: prepared.notificationId, body: prepared.body }))
          if (!result) { if (await deps.rpc.complete(claim.deliveryId, claim.leaseToken)) summary.sent++; else summary.leaseLost++; continue }
          const state = await deps.rpc.fail(claim.deliveryId, claim.leaseToken, result.code, result.status)
          if (state === "retry_scheduled") summary.retried++; else if (state === "lease_lost") summary.leaseLost++; else summary.terminal++
        } catch { try { const state = await deps.rpc.fail(claim.deliveryId, claim.leaseToken, "provider_network", null); if (state === "retry_scheduled") summary.retried++; else if (state === "lease_lost") summary.leaseLost++; else summary.terminal++ } catch { summary.terminal++ } }
      }
    }
    return summary
  }
}
export async function verifyWorkerSecret(received: string, expected: string): Promise<boolean> {
  if (!received || !expected) return false
  const encoder = new TextEncoder()
  const [left, right] = await Promise.all([crypto.subtle.digest("SHA-256", encoder.encode(received)), crypto.subtle.digest("SHA-256", encoder.encode(expected))])
  const a = new Uint8Array(left), b = new Uint8Array(right)
  let difference = 0
  for (let i = 0; i < a.length; i++) difference |= a[i] ^ b[i]
  return difference === 0
}

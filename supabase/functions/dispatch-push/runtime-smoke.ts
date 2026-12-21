import * as webpush from "web-push"
import { createPushSender, generateVapidKeys } from "./push-sender.ts"
import { buildPushPayload, createDispatchWorker, toPushClaims, toPushPreparation, type PushWorkerRpc } from "./worker-core.ts"

/**
 * Local Edge Runtime check (scripts/test-edge-runtime.mjs), reached only with T06_RUNTIME_SMOKE=1 and the worker secret.
 * It never contacts a push provider: (1) web-push encrypts and VAPID-signs a request for a synthetic browser key
 * without sending it; (2) the real worker and real sender post to a closed port on 127.0.0.1 inside the runtime,
 * which must come back as a network failure that the worker reports for retry.
 */
export async function runRuntimeSmoke() {
  const vapid = generateVapidKeys()
  const browser = await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])
  const raw = new Uint8Array(await crypto.subtle.exportKey("raw", browser.publicKey))
  const b64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "")
  const keys = { p256dh: b64url(raw), auth: b64url(crypto.getRandomValues(new Uint8Array(16))) }
  const notificationId = crypto.randomUUID()

  const sender = createPushSender({ publicKey: vapid.publicKey, privateKey: vapid.privateKey, subject: "mailto:smoke@example.invalid" })
  const details = webpush.generateRequestDetails({ endpoint: "https://fcm.googleapis.com/fcm/send/t06-smoke", keys }, buildPushPayload(notificationId, "A squad member completed a task."), { TTL: 60 })
  const request = {
    vapidAuthorization: String(details.headers.Authorization || "").startsWith("vapid t="),
    contentEncoding: details.headers["Content-Encoding"],
    encryptedBytes: details.body?.length || 0,
  }

  const failures: { code: string; status: number | null }[] = []
  const rows = [{ delivery_id: crypto.randomUUID(), lease_token: crypto.randomUUID(), notification_id: notificationId }]
  const rpc: PushWorkerRpc = {
    claim: async () => toPushClaims(rows.splice(0)),
    prepare: async () => toPushPreparation({ state: "send", notification_id: notificationId, endpoint: "https://127.0.0.1:9/t06-smoke", keys }),
    complete: async () => true,
    fail: async (_id, _token, code, status) => (failures.push({ code, status }), "retry_scheduled"),
  }
  const summary = await createDispatchWorker({ rpc, sender, now: () => Date.now() })(Date.now() + 30_000)
  return { smoke: true, publicKey: Boolean(vapid.publicKey), privateKey: Boolean(vapid.privateKey), request, summary, failures }
}

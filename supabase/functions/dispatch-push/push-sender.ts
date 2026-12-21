import * as webpush from "web-push"
import { buildPushPayload } from "./worker-core.ts"
export type PushMessage = { endpoint: string; keys: { p256dh: string; auth: string }; notificationId: string }
export type PushResult = { status: number } | { networkError: true }
export interface PushSender { send(input: PushMessage): Promise<PushResult> }
export function createPushSender(config: { publicKey: string; privateKey: string; subject: string }): PushSender {
  webpush.setVapidDetails(config.subject, config.publicKey, config.privateKey)
  return { async send(input) {
    const payload = buildPushPayload(input.notificationId, input.body)
    try { const response = await webpush.sendNotification({ endpoint: input.endpoint, keys: input.keys }, payload, { TTL: 3600, timeout: 10_000 }); return { status: response.statusCode } }
    catch (error) { const status = (error as { statusCode?: number }).statusCode; return typeof status === "number" ? { status } : { networkError: true } }
  } }
}
export function generateVapidKeys() { return webpush.generateVAPIDKeys() }

import { describe, expect, it } from "vitest"
import { decodeVapidPublicKey, validatePushEndpoint, validatePushKeys, validatePushTimezone } from "../../features/notifications/push-validation"
import { ACCEPTED_ENDPOINTS, REJECTED_ENDPOINTS } from "../support/push-endpoint-cases"

const b64url = (bytes: number[]) => Buffer.from(bytes).toString("base64url")
const point = (prefix: number) => b64url([prefix, ...Array.from({ length: 64 }, (_, i) => i + 1)])
const AUTH = b64url(Array.from({ length: 16 }, (_, i) => i + 1))

describe("push validation", () => {
  it.each(ACCEPTED_ENDPOINTS)("accepts %s", value => expect(validatePushEndpoint(value).protocol).toBe("https:"))
  it.each(REJECTED_ENDPOINTS)("rejects an endpoint with %s", (_case, value) => expect(() => validatePushEndpoint(value)).toThrow("invalid_endpoint"))
  it.each([null, undefined, 42, {}, ["https://fcm.googleapis.com/x"]])("rejects non-string endpoint %j with invalid_endpoint", value =>
    expect(() => validatePushEndpoint(value)).toThrow("invalid_endpoint"))
  it.each(["America/New_York", "Etc/UTC"])("accepts timezone %s", zone => expect(validatePushTimezone(zone)).toBe(zone))
  it.each(["localtime", "posixrules", "POSIX/UTC", "SystemV/EST5", "Mars/Olympus", ""])("rejects timezone %s", zone => expect(() => validatePushTimezone(zone)).toThrow())

  it("accepts a 65-byte uncompressed P-256 key and a 16-byte auth secret", () => expect(() => validatePushKeys(point(4), AUTH)).not.toThrow())
  // SQL checks the decoded first byte too; a "B" first character alone also matches prefixes 0x05-0x07.
  it.each([
    ["null", null],
    ["short", "short"],
    ["0x05 prefix", point(5)],
    ["padded", `${point(4)}=`],
    ["standard base64", point(4).replace(/-/g, "+").replace(/_/g, "/") + "+"],
  ])("rejects a %s p256dh key with invalid_p256dh", (_case, p256dh) => expect(() => validatePushKeys(p256dh, AUTH)).toThrow("invalid_p256dh"))
  it.each([null, "", "x", `${AUTH}A`])("rejects auth secret %s with invalid_auth", (auth) => expect(() => validatePushKeys(point(4), auth)).toThrow("invalid_auth"))

  it("decodes a valid VAPID public key", () => expect(decodeVapidPublicKey(point(4))?.length).toBe(65))
  it.each([undefined, null, "", "   ", "not base64!", b64url([4, 1, 2]), point(5)])("treats VAPID public key %s as not configured", (key) =>
    expect(decodeVapidPublicKey(key)).toBeNull())
})

const specialZone = /^(?:POSIX|SystemV)\//i

export function validatePushTimezone(zone: string): string {
  if (!zone || zone === "localtime" || zone === "posixrules" || specialZone.test(zone)) throw new Error("invalid_timezone")
  try {
    new Intl.DateTimeFormat("en", { timeZone: zone }).format(new Date(0))
  } catch {
    throw new Error("invalid_timezone")
  }
  return zone
}

// One ASCII label per dot: letters, digits, inner hyphens, at most 63 characters. Same pattern as valid_push_endpoint in SQL.
const mozillaHost = /^(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+push\.services\.mozilla\.com$/

/**
 * Mirrors private.valid_push_endpoint step by step (tests/support/push-endpoint-cases.ts holds the shared cases), so
 * the server action and the database accept exactly the same endpoints. It reads the raw text, not URL parsing
 * results, because URL would normalize hosts (percent-decoding, IDN) that SQL compares as written.
 */
export function validatePushEndpoint(value: unknown): URL {
  // Postgres counts characters (code points) and treats C0, DEL and C1 as [[:cntrl:]].
  if (typeof value !== "string" || [...value].length > 2048 || /[\u0000-\u001f\u007f-\u009f]/u.test(value) || value.includes("#")) throw new Error("invalid_endpoint")
  // Lowercase scheme only, then a host, then a path that does not start with a query.
  const authority = /^https:\/\/([^/?]+)\/[^?]/.exec(value)?.[1]
  if (!authority || !/^[A-Za-z0-9.-]+$/.test(authority)) throw new Error("invalid_endpoint")
  const host = authority.toLowerCase()
  if (host !== "fcm.googleapis.com" && host !== "web.push.apple.com" && !mozillaHost.test(host)) throw new Error("invalid_endpoint")
  try { return new URL(value) } catch { throw new Error("invalid_endpoint") }
}

function decodeBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return null
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "="))
    return Uint8Array.from(binary, (c) => c.charCodeAt(0))
  } catch {
    return null
  }
}

/**
 * Same rules as register_push_subscription in SQL: unpadded base64url, p256dh is a 65-byte uncompressed P-256 point
 * (first byte 0x04) and auth is 16 bytes. A leading "B" alone is not enough: it also encodes first bytes 0x05-0x07.
 */
export function validatePushKeys(p256dh: string | null | undefined, auth: string | null | undefined): void {
  if (typeof p256dh !== "string" || !/^[A-Za-z0-9_-]{87}$/.test(p256dh) || decodeBase64Url(p256dh)?.[0] !== 4) throw new Error("invalid_p256dh")
  if (typeof auth !== "string" || !/^[A-Za-z0-9_-]{22}$/.test(auth)) throw new Error("invalid_auth")
}

/** The server's VAPID public key as bytes for pushManager.subscribe, or null when it is missing or malformed. */
export function decodeVapidPublicKey(key: string | null | undefined): Uint8Array | null {
  const bytes = key ? decodeBase64Url(key.trim()) : null
  return bytes && bytes.length === 65 && bytes[0] === 4 ? bytes : null
}

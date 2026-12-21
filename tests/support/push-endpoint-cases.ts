/**
 * Endpoints both validators must agree on: validatePushEndpoint (TypeScript) and private.valid_push_endpoint (SQL).
 * The unit test checks TypeScript; the integration test checks SQL against the same list.
 */
const longPath = (total: number) => `https://fcm.googleapis.com/${"a".repeat(total - "https://fcm.googleapis.com/".length)}`

export const ACCEPTED_ENDPOINTS: string[] = [
  "https://fcm.googleapis.com/fcm/send/x",
  "https://FCM.googleapis.com/fcm/send/x",
  "https://web.push.apple.com/x",
  "https://abc.push.services.mozilla.com/send/x",
  "https://updates.push.services.mozilla.com/wpush/v2/x?y=1",
  "https://a-b.c1.push.services.mozilla.com/x",
  "https://fcm.googleapis.com/x?return=/a/b",
  longPath(2048),
]

export const REJECTED_ENDPOINTS: [string, string][] = [
  ["longer than 2048 characters", longPath(2049)],
  ["query before any path, containing a slash", "https://fcm.googleapis.com?x=/y"],
  ["empty path followed by a query", "https://fcm.googleapis.com/?x=1"],
  ["root path only", "https://fcm.googleapis.com/"],
  ["empty Mozilla label", "https://.push.services.mozilla.com/x"],
  ["double dot in Mozilla host", "https://a..push.services.mozilla.com/x"],
  ["Mozilla label starting with a hyphen", "https://-a.push.services.mozilla.com/x"],
  ["Mozilla label ending with a hyphen", "https://a-.push.services.mozilla.com/x"],
  ["underscore in Mozilla label", "https://a_b.push.services.mozilla.com/x"],
  ["percent-encoded Mozilla label", "https://%61.push.services.mozilla.com/x"],
  ["non-ASCII Mozilla label", "https://é.push.services.mozilla.com/x"],
  ["Kelvin sign that lowercases to k", "https://K.push.services.mozilla.com/x"],
  ["64-character Mozilla label", `https://${"a".repeat(64)}.push.services.mozilla.com/x`],
  ["bare Mozilla service host", "https://push.services.mozilla.com/x"],
  ["look-alike Mozilla host", "https://evilpush.services.mozilla.com/x"],
  ["http", "http://fcm.googleapis.com/x"],
  ["uppercase scheme", "HTTPS://fcm.googleapis.com/x"],
  ["suffix host", "https://fcm.googleapis.com.evil/x"],
  ["trailing dot", "https://fcm.googleapis.com./x"],
  ["explicit port", "https://fcm.googleapis.com:443/x"],
  ["credentials", "https://u@fcm.googleapis.com/x"],
  ["IP address", "https://127.0.0.1/x"],
  ["fragment", "https://fcm.googleapis.com/x#y"],
  ["C0 control", "https://fcm.googleapis.com/x\n"],
  ["C1 control", "https://fcm.googleapis.com/x\u0085"],
]

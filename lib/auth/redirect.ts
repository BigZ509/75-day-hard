const ORIGIN = "http://locked75.invalid"

/**
 * Where to send someone after sign-in: only a path on this site. A `next` value like "https://evil.example",
 * "//evil.example" or "/\evil.example" would make the app an open redirect, so anything that resolves to another
 * origin falls back to Today. The URL parser does the resolving, so tricks like tabs or backslashes are normalized first.
 */
export function safeNext(next: string | null | undefined, fallback = "/today"): string {
  if (!next || !next.startsWith("/")) return fallback
  try {
    const url = new URL(next, ORIGIN)
    if (url.origin !== ORIGIN) return fallback
    // Normalizing can itself produce "//host" (e.g. "/a/..//evil.example"), which a browser reads as another site.
    const path = url.pathname + url.search + url.hash
    return path.startsWith("//") || path.startsWith("/\\") ? fallback : path
  } catch {
    return fallback
  }
}

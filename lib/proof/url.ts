export type PhotoSize = "small" | "medium"

/**
 * The only way to link a photo: /api/photo checks access on every request (D-029).
 * "small" is a 320 px square for grids and strips, "medium" fits 1080 px for the feed and the viewer, and no size is the
 * original. Check-in photos have no copies: leave the size out.
 */
export function photoUrl(path: string, size?: PhotoSize): string {
  return `/api/photo?path=${encodeURIComponent(path)}${size ? `&size=${size}` : ""}`
}

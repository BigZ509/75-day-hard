/** Input checks shared by the sign-in and profile forms. The server repeats them; the database has its own limits. */

export const DEFAULT_HANDLE = "Member" // set by the database for new profiles (T-002 migration)
export const HANDLE_MAX = 40

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase()
}

export function isEmail(value: string): boolean {
  return value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
}

/** Codes are typed or autofilled; spaces some mail apps add ("123 456") are dropped. */
export function normalizeCode(raw: string): string {
  return raw.replace(/\s+/g, "")
}

export function isCode(value: string): boolean {
  return /^\d{6}$/.test(value)
}

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

export function isHandle(value: string): boolean {
  return value.length >= 1 && value.length <= HANDLE_MAX
}

/** Squad name and invite token checks. The database enforces the same limits (T-002 migration). */
export const SQUAD_NAME_MAX = 60

export function normalizeSquadName(raw: string): string {
  return raw.trim().replace(/\s+/g, " ")
}

export function isSquadName(value: string): boolean {
  return value.length >= 1 && value.length <= SQUAD_NAME_MAX
}

/** Invite tokens are 24 random bytes as hex (T-002 create_invite). Anything else can't be valid, so skip the database. */
export function isInviteToken(value: string): boolean {
  return /^[0-9a-f]{48}$/.test(value)
}

export function invitePath(token: string): string {
  return `/join/${token}`
}

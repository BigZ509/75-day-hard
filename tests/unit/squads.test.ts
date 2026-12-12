import { describe, expect, it } from "vitest"

import { INVITE_INVALID_MESSAGE, squadErrorMessage } from "@/lib/squads/errors"
import { invitePath, isInviteToken, isSquadName, normalizeSquadName } from "@/lib/squads/validation"

describe("squad input checks", () => {
  it("keeps squad names between 1 and 60 characters, collapsing spaces", () => {
    expect(normalizeSquadName("  Dawn   Patrol ")).toBe("Dawn Patrol")
    expect(isSquadName("D")).toBe(true)
    expect(isSquadName("")).toBe(false)
    expect(isSquadName("x".repeat(61))).toBe(false)
  })

  it("accepts only the token shape the database creates (48 hex characters)", () => {
    expect(isInviteToken("a".repeat(48))).toBe(true)
    for (const bad of ["", "a".repeat(47), "A".repeat(48), `${"a".repeat(47)}g`, "../etc/passwd"]) expect(isInviteToken(bad), bad).toBe(false)
    expect(invitePath("abc")).toBe("/join/abc")
  })
})

describe("squadErrorMessage", () => {
  it("maps the database's stable codes to friendly text and hides everything else", () => {
    expect(squadErrorMessage({ message: "invite_invalid" })).toBe(INVITE_INVALID_MESSAGE)
    expect(squadErrorMessage({ message: "forbidden" })).toMatch(/Only the squad admin/)
    expect(squadErrorMessage({ code: "23514", message: "new row violates check constraint" })).toMatch(/1 to 60/)
    expect(squadErrorMessage({ message: 'relation "public.secret" does not exist' })).toBe("Something went wrong. Try again.")
  })
})

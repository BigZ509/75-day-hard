import { describe, expect, it } from "vitest"

import { authErrorMessage } from "@/lib/auth/errors"
import { isPublicPath } from "@/lib/auth/routes"
import { isCode, isEmail, isHandle, normalizeCode, normalizeEmail, normalizeHandle } from "@/lib/auth/validation"

describe("sign-in input checks", () => {
  it("normalizes and accepts ordinary emails, rejects malformed ones", () => {
    expect(normalizeEmail("  Alice@Example.TEST ")).toBe("alice@example.test")
    expect(isEmail("alice@example.test")).toBe(true)
    for (const bad of ["", "alice", "alice@", "@example.test", "a b@example.test", `${"a".repeat(250)}@x.io`]) {
      expect(isEmail(bad), bad).toBe(false)
    }
  })

  it("accepts exactly six digits, after dropping spaces some mail apps insert", () => {
    expect(normalizeCode(" 123 456 ")).toBe("123456")
    expect(isCode("123456")).toBe(true)
    for (const bad of ["12345", "1234567", "12345a", ""]) expect(isCode(bad), bad).toBe(false)
  })

  it("keeps names between 1 and 40 characters, collapsing extra spaces", () => {
    expect(normalizeHandle("  Sam   Tester ")).toBe("Sam Tester")
    expect(isHandle("S")).toBe(true)
    expect(isHandle("")).toBe(false)
    expect(isHandle("x".repeat(41))).toBe(false)
  })
})

describe("authErrorMessage", () => {
  it("turns Supabase Auth errors into short, actionable text and never echoes raw errors", () => {
    expect(authErrorMessage({ status: 429 })).toMatch(/Too many attempts/)
    expect(authErrorMessage({ code: "otp_expired", status: 403 })).toMatch(/wrong or has expired/)
    expect(authErrorMessage({ code: "email_address_invalid" })).toMatch(/valid email/)
    expect(authErrorMessage({ code: "unexpected_failure", status: 500 })).toBe("Something went wrong. Try again.")
    expect(authErrorMessage(null)).toBe("Something went wrong. Try again.")
  })
})

describe("isPublicPath (D-018)", () => {
  it("lets signed-out visitors reach only sign-in, invite links and the playground", () => {
    for (const open of ["/sign-in", "/join/abc", "/playground"]) expect(isPublicPath(open), open).toBe(true)
    for (const closed of ["/", "/today", "/friends", "/profile", "/welcome", "/sign-in-x", "/joinx", "/playground-x"]) {
      expect(isPublicPath(closed), closed).toBe(false)
    }
  })
})

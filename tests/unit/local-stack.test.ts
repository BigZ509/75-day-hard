import { describe, expect, it } from "vitest"

import { parseLocalStackStatus, resolveLocalDatabaseContainer } from "@/tests/support/local-stack"

describe("local Supabase status parsing", () => {
  it("reads connection values from the current CLI JSON status output", () => {
    expect(parseLocalStackStatus(JSON.stringify({ env: { API_URL: "http://127.0.0.1:56321", PUBLISHABLE_KEY: "public", SECRET_KEY: "secret", MAILPIT_URL: "http://127.0.0.1:56324" } }))).toEqual({
      url: "http://127.0.0.1:56321",
      publicKey: "public",
      secretKey: "secret",
      mailpitUrl: "http://127.0.0.1:56324",
    })
  })

  it("reads connection values from the standard stack's flat JSON output", () => {
    expect(
      parseLocalStackStatus(
        JSON.stringify({ API_URL: "http://127.0.0.1:55321", ANON_KEY: "anon", SERVICE_ROLE_KEY: "service", MAILPIT_URL: "http://127.0.0.1:55324" }),
      ),
    ).toEqual({
      url: "http://127.0.0.1:55321",
      publicKey: "anon",
      secretKey: "service",
      mailpitUrl: "http://127.0.0.1:55324",
    })
  })

  it("uses the database container for the selected experimental stack", () => {
    expect(resolveLocalDatabaseContainer("locked75-tests", [
      "supabase_db_locked75",
      "supabase-locked75-t06-worktree-locked75-tests-database-647b2a811365",
    ])).toBe("supabase-locked75-t06-worktree-locked75-tests-database-647b2a811365")
  })

  it("uses the named CLI stack without falling back to the shared database", () => {
    expect(resolveLocalDatabaseContainer("locked75oneshot", [
      "supabase_db_locked75",
      "supabase_db_locked75oneshot",
    ])).toBe("supabase_db_locked75oneshot")
  })

  it("fails closed when no database container matches the selected stack", () => {
    expect(() => resolveLocalDatabaseContainer("locked75-tests", ["supabase_db_locked75"])).toThrow(
      "Could not identify the local database container for stack locked75-tests.",
    )
  })

  it("fails closed when multiple database containers match the selected stack", () => {
    expect(() =>
      resolveLocalDatabaseContainer("locked75-tests", [
        "supabase-locked75-worktree-locked75-tests-database-a",
        "supabase-other-worktree-locked75-tests-database-b",
      ]),
    ).toThrow("Could not identify the local database container for stack locked75-tests.")
  })
})

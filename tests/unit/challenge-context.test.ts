import { describe, expect, it } from "vitest"

import { getChallengeContext } from "@/features/challenge/queries"

/**
 * Setup state must never come from a failed read (final review R1): every query that decides what Today shows
 * raises an error instead. Uses a stand-in Supabase client whose answers are set per table.
 */
type Result = { data: unknown; error: unknown }

function query(result: Result) {
  const q: Record<string, unknown> = {}
  for (const method of ["select", "eq", "neq", "in", "order", "overrideTypes"]) q[method] = () => q
  q.single = q.maybeSingle = () => Promise.resolve(result)
  q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject)
  return q
}

const ROWS: Record<string, unknown> = {
  group_members: [{ group_id: "g1", user_id: "u1", role: "member", joined_at: "2026-12-01", groups: { id: "g1", name: "Squad" } }],
  profiles: [{ user_id: "u1", handle: "Me" }],
  challenges: { id: "c1", start_date: "2026-12-12", timezone: "America/New_York", rules_version: 1 },
  challenge_rules: { version: 1, status: "proposed", slots: [] },
  rule_acceptances: { user_id: "u1" },
  commitments: [],
}

function client(failing: string | null, rows: Record<string, unknown> = ROWS) {
  return {
    from: (table: string) => query(table === failing ? { data: null, error: { message: `${table} unavailable` } } : { data: rows[table] ?? null, error: null }),
  }
}

describe("getChallengeContext", () => {
  it.each(Object.keys(ROWS))("raises when the %s read fails, instead of showing an earlier setup step", async (table) => {
    await expect(getChallengeContext(client(table) as never, "u1")).rejects.toThrow(`${table} unavailable`)
  })

  it("still reports 'no squad' and 'not set up' when the reads succeed with no rows", async () => {
    expect(await getChallengeContext(client(null, { group_members: [] }) as never, "u1")).toMatchObject({ squad: null, challenge: null })
    const noChallenge = await getChallengeContext(client(null, { ...ROWS, challenges: null }) as never, "u1")
    expect(noChallenge).toMatchObject({ challenge: null, acceptedRules: false })
    expect(noChallenge.squad?.name).toBe("Squad")
  })
})

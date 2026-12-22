import { describe, expect, it } from "vitest"

import { getChallengeSummary } from "@/features/challenge/queries"
import { getJourneyData } from "@/features/journey/queries"
import { getCurrentSquadMembership } from "@/features/squads/queries"

const challenge = { id: "c1", startDate: "2026-10-01", timezone: "America/New_York", rulesVersion: 1 } as const

function reads(rows: Record<string, unknown>) {
  const requests: { table: string; filters: Array<[string, unknown]>; limited?: number }[] = []
  const supabase = {
    from(table: string) {
      const request: { table: string; filters: Array<[string, unknown]>; limited?: number } = { table, filters: [] }
      requests.push(request)
      if (!(table in rows)) throw new Error(`Unexpected read of ${table}`)
      const result = Promise.resolve({ data: rows[table], error: null })
      const builder = {
        select: () => builder,
        order: () => builder,
        limit: (n: number) => {
          request.limited = n
          return builder
        },
        overrideTypes: () => builder,
        eq: (column: string, value: unknown) => {
          request.filters.push([column, value])
          return builder
        },
        maybeSingle: () => result,
        then: result.then.bind(result),
      }
      return builder
    },
  }
  return { supabase: supabase as never, requests }
}

describe("tab reads", () => {
  it("returns the oldest active squad and challenge without reading roster or setup data", async () => {
    const { supabase, requests } = reads({
      group_members: [
        { role: "member", groups: { id: "g1", name: "First" } },
        { role: "admin", groups: { id: "g2", name: "Second" } },
      ],
      challenges: { id: "c1", start_date: "2026-10-01", timezone: "America/New_York", rules_version: 1 },
    })
    await expect(getCurrentSquadMembership(supabase, "u1")).resolves.toEqual({ id: "g1", name: "First", myRole: "member" })
    await expect(getChallengeSummary(supabase, "g1")).resolves.toEqual(challenge)
    expect(requests).toEqual([
      { table: "group_members", filters: [["user_id", "u1"], ["status", "active"]] },
      { table: "challenges", filters: [["group_id", "g1"]] },
    ])
  })

  it("loads a regular Journey day without fetching goals or the end-of-challenge points ledger", async () => {
    const { supabase, requests } = reads({ daily_results: [{ day_index: 1, perfect: true, status: "final" }], milestone_checkins: [] })
    const data = await getJourneyData(supabase, { challenge, today: "2026-10-02", userId: "u1" })
    expect(data).toMatchObject({ day: 2, currentStreak: 1, canCheckInToday: false, recap: null })
    expect(requests.map(({ table }) => table)).toEqual(["daily_results", "milestone_checkins"])
  })

  it("only looks for approved goals belonging to the signed-in member on an open milestone", async () => {
    const { supabase, requests } = reads({ daily_results: [], milestone_checkins: [], commitments: { id: "approved" } })
    const data = await getJourneyData(supabase, { challenge, today: "2026-10-15", userId: "u1" })
    expect(data).toMatchObject({ day: 15, canCheckInToday: true })
    expect(requests.find(({ table }) => table === "commitments")).toEqual({
      table: "commitments",
      filters: [["challenge_id", "c1"], ["user_id", "u1"], ["status", "approved"]],
      limited: 1,
    })
  })

  it("still loads the ledger for the final Journey recap", async () => {
    const { supabase } = reads({
      daily_results: [{ day_index: 75, perfect: true, status: "final" }],
      milestone_checkins: [],
      point_ledger: [{ amount: 50 }, { amount: 30 }],
    })
    const data = await getJourneyData(supabase, { challenge, today: "2026-12-16", userId: "u1" })
    expect(data).toMatchObject({ day: 76, recap: { totalXp: 80, perfectDays: 1, final: true } })
  })
})

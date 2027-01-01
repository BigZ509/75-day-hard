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
    const { supabase, requests } = reads({
      daily_results: [{ day_index: 1, day_date: "2026-10-01", perfect: true, status: "final" }],
      milestone_checkins: [],
      daily_tasks: [{ day_date: "2026-10-01", status: "completed" }, { day_date: "2026-10-02", status: "open" }],
    })
    const data = await getJourneyData(supabase, { challenge, today: "2026-10-02", userId: "u1" })
    expect(data).toMatchObject({ day: 2, currentStreak: 1, canCheckInToday: false, recap: null })
    expect(requests.map(({ table }) => table)).toEqual(["daily_results", "milestone_checkins", "daily_tasks"])
  })

  it("shows today's finished day in the streak as Today does, and never a longest streak below it", async () => {
    const days = ["2026-10-01", "2026-10-02", "2026-10-03"]
    const { supabase } = reads({
      daily_results: days.slice(0, 2).map((day_date, i) => ({ day_index: i + 1, day_date, done: 8, perfect: true, status: "final" })),
      milestone_checkins: [],
      daily_tasks: days.map((day_date) => ({ day_date, status: "completed" })),
    })
    const data = await getJourneyData(supabase, { challenge, today: "2026-10-03", userId: "u1" })
    // Perfect days still count closed days only.
    expect(data).toMatchObject({ day: 3, currentStreak: 3, streakProvisional: true, longestStreak: 3, perfectDays: 2, consistency: "2 of 2 perfect days" })
  })

  it("keeps the last streak after the challenge, however long ago it ended", async () => {
    const { supabase } = reads({
      daily_results: [{ day_index: 75, day_date: "2026-12-14", done: 8, perfect: true, status: "final" }],
      milestone_checkins: [],
      daily_tasks: [{ day_date: "2026-12-14", status: "completed" }],
      point_ledger: [],
    })
    const data = await getJourneyData(supabase, { challenge, today: "2027-02-01", userId: "u1" })
    expect(data).toMatchObject({ day: 76, currentStreak: 1, streakProvisional: false })
  })

  it("only looks for approved goals belonging to the signed-in member on an open milestone", async () => {
    const { supabase, requests } = reads({ daily_results: [], milestone_checkins: [], daily_tasks: [], commitments: { id: "approved" } })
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
      daily_tasks: [],
      point_ledger: [{ amount: 50 }, { amount: 30 }],
    })
    const data = await getJourneyData(supabase, { challenge, today: "2026-12-16", userId: "u1" })
    expect(data).toMatchObject({ day: 76, recap: { totalXp: 80, perfectDays: 1, final: true } })
  })

  it.each([
    ["on day 1", 1, [1, 7], [2, 8]],
    ["on day 2, after the first check-in day", 2, [], [0, 7]],
    ["on day 60, a check-in day itself", 60, [60], [1, 2]],
    ["on day 61, the day after one", 61, [], [0, 1]],
    ["on day 75, the last one", 75, [75], [1, 1]],
    ["on day 61, but had checked in on day 60", 61, [60], [1, 2]],
  ])("counts check-ins out of the ones open to someone who joined %s (T-113)", async (_, first, done, expected) => {
    const { supabase } = reads({
      daily_results: Array.from({ length: 76 - first }, (_, i) => ({ day_index: first + i, done: 0, perfect: false, status: "final" })),
      milestone_checkins: done.map((day_index) => ({ day_index, accomplishments: "", obstacle: "", progress: "", adjustment: "", photo_path: null })),
      daily_tasks: [],
      point_ledger: [],
    })
    const { recap } = (await getJourneyData(supabase, { challenge, today: "2026-12-16", userId: "u1" }))!
    expect([recap!.checkIns, recap!.checkInDays]).toEqual(expected)
  })

  it("counts the final recap over the member's own closed days, 16 for someone who joined on day 60 (T-113)", async () => {
    const { supabase } = reads({
      daily_results: Array.from({ length: 16 }, (_, i) => ({ day_index: 60 + i, done: 8, perfect: i !== 3, status: "final" })),
      milestone_checkins: [],
      daily_tasks: [],
      point_ledger: [],
    })
    const data = await getJourneyData(supabase, { challenge, today: "2026-12-16", userId: "u1" })
    expect(data).toMatchObject({ consistency: "15 of 16 perfect days", recap: { perfectDays: 15, closedDays: 16 } })
  })
})

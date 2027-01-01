import { createClient } from "@supabase/supabase-js"
import { expect, it } from "vitest"

import { getJourney } from "@/features/journey/days"
import { getWeekDays } from "@/features/rankings/days"

const challenge = { id: "squad-challenge", startDate: "2026-12-01", timezone: "America/New_York", rulesVersion: 1 }

// Check the actual PostgREST requests. Filtering after the read can produce the right screen while
// fetching another member's photos or the checklists of people outside the selected standings.
function recordReads() {
  const reads: URL[] = []
  const client = createClient("http://127.0.0.1", "test", {
    auth: { persistSession: false },
    global: {
      fetch: async (input) => {
        reads.push(new URL(input instanceof Request ? input.url : input))
        return Response.json([])
      },
    },
  })
  const filters = (table: string) => reads.filter((url) => url.pathname === `/rest/v1/${table}`).map((url) => url.searchParams)
  return { client, filters }
}

it("Journey requests only the member's own tasks and task photos in this challenge", async () => {
  const { client, filters } = recordReads()
  await getJourney(client, { challenge, today: "2026-12-02", userId: "me" })
  expect(filters("daily_tasks").map((q) => [q.get("challenge_id"), q.get("user_id")])).toEqual([["eq.squad-challenge", "eq.me"]])
  expect(filters("proof_photos").map((q) => [q.get("challenge_id"), q.get("user_id"), q.get("kind")])).toEqual([["eq.squad-challenge", "eq.me", "eq.task"]])
})

it("Ranks requests only the people and dates in the selected standings", async () => {
  const { client, filters } = recordReads()
  const standings = ["ana", "ben"].map((userId) => ({ userId, name: userId, rank: 1, xp: 0, perfectDays: 0 }))
  await getWeekDays(client, challenge, { week: 11, currentWeek: 11, firstDay: 71, lastDay: 75, maxXp: 500, status: "final", standings })
  expect(filters("daily_tasks").map((q) => [q.get("challenge_id"), q.get("user_id"), q.getAll("day_index")])).toEqual([["eq.squad-challenge", "in.(ana,ben)", ["gte.71", "lte.75"]]])
})

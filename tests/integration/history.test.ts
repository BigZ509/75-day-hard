import { afterAll, beforeAll, describe, expect, it } from "vitest"

import { presetTargets } from "@/lib/challenge/presets"

import { seedHistory } from "../support/history"
import { psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-113 (R12): the seeded past sits on the squad's own calendar days, whenever the tests run. Checked with fixed clocks:
 * right after midnight, and with a New York clock change inside the past.
 */
let lead: TestUser, joiner: TestUser
const NY = "America/New_York"
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

beforeAll(async () => {
  ;[lead, joiner] = await Promise.all(["history-lead", "history-joiner"].map(signedInUser))
})

/** Four past days and today; the second person's goals were approved on day 3. */
async function seededAt(now: string) {
  const groupId = await rpc(lead, "create_group", { p_name: "History squad" })
  const start = psql(`select (now() at time zone '${NY}')::date`)[0]
  const challengeId: string = await rpc(lead, "configure_challenge", { p_group_id: groupId, p_start_date: start, p_timezone: NY })
  await rpc(lead, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await rpc(lead, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
  const { data } = await lead.client.from("commitments").select("id").eq("challenge_id", challengeId).single()
  await rpc(lead, "approve_commitments", { p_commitment_id: data!.id })
  seedHistory({ challengeId, adminId: lead.id, people: [{ id: lead.id, done: [8, 8, 8, 8, 8] }, { id: joiner.id, done: [8, 8, 8] }], now })
  return { groupId, challengeId }
}

describe.each([
  ["one minute after midnight", "2026-06-10T04:01:00Z", "2026-06-10"],
  ["one second after midnight", "2026-06-10T04:00:01Z", "2026-06-10"],
  ["the evening before the clocks go forward", "2026-03-08T03:30:00Z", "2026-03-07"],
  ["just after midnight, the day after they went forward", "2026-03-09T04:01:00Z", "2026-03-09"],
  ["late in the evening, two days after they went forward", "2026-03-11T03:30:00Z", "2026-03-10"],
  ["just after midnight, the day they go back", "2026-11-01T04:01:00Z", "2026-11-01"],
  ["just after midnight, the day after they went back", "2026-11-02T05:01:00Z", "2026-11-02"],
  ["late in the evening, the day after they went back", "2026-11-03T04:30:00Z", "2026-11-02"],
])("a seeded past, %s", (_, now, today) => {
  let groupId: string, challengeId: string
  beforeAll(async () => void ({ groupId, challengeId } = await seededAt(now)))
  // Its clock is in the past, so the real closing job would go on to close the rest of its 75 days.
  afterAll(() => void psql(`delete from public.groups where id = '${groupId}'`))
  const local = (column: string) => `(${column} at time zone '${NY}')::date`

  it("puts every task, event and photo on its own day, today's between midnight and now", () => {
    // Each finished task has an event and, for two of the eight, a photo at the same time.
    const wrong = psql(`select t.day_index, t.slot_id, t.completed_at from public.daily_tasks t
      join public.activity_events e on e.event_key = 'task_completed:' || t.id left join public.proof_photos p on p.daily_task_id = t.id
      where t.challenge_id = '${challengeId}' and t.status = 'completed'
        and (${local("t.completed_at")} <> t.day_date or e.created_at <> t.completed_at or p.created_at <> t.completed_at or t.completed_at > '${now}')`)
    expect(wrong).toEqual([])
    expect(psql(`select day_index, day_date, count(*), count(distinct completed_at) from public.daily_tasks where challenge_id = '${challengeId}' and status = 'completed' and day_index = 5 group by 1, 2`)).toEqual([`5|${today}|16|16`])
  })

  it("approves goals on the day each person starts, and the squad starts the day before day 1", () => {
    expect(psql(`select ${local("k.approved_at")} - c.start_date + 1 from public.commitments k join public.challenges c on c.id = k.challenge_id where c.id = '${challengeId}' order by 1`)).toEqual(["1", "3"])
    expect(psql(`select distinct ${local("e.created_at")} - c.start_date from public.activity_events e join public.challenges c on c.group_id = e.group_id where e.group_id = '${groupId}' and e.type in ('member_joined', 'goals_approved')`)).toEqual(["-1"])
  })

  it("closes each past day for exactly the people who had started", () => {
    expect(psql(`select day_index || ':' || count(*) || ':' || count(*) filter (where perfect) from public.daily_results where challenge_id = '${challengeId}' and day_index <= 4 group by day_index order by day_index`)).toEqual(["1:1:1", "2:1:1", "3:2:2", "4:2:2"])
  })
})

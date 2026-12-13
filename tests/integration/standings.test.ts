import { randomUUID } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"

import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/**
 * M2 stage C: weekly standings (kit T08). alice is admin with goals; bob, dave, eve members; carol an outsider.
 * Day 1 runs on the real clock; later days are closed with the owner-only test clock, for this challenge only.
 */
let alice: TestUser, bob: TestUser, carol: TestUser, dave: TestUser, eve: TestUser
let groupId: string, challengeId: string

const NY = "America/New_York"
type Task = { id: string; slot_id: string }
type Standings = {
  week: number; status: string; max_xp: number; first_day: number; last_day: number
  standings: { user_id: string; name: string; xp: number; perfect_days: number; rank: number }[]
}
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const standings = async (u: TestUser, week = 1) => (await rpc(u, "get_standings", { p_challenge_id: challengeId, p_week: week })) as Standings
const ranksOf = (s: Standings) => Object.fromEntries(s.standings.map((r) => [r.user_id, [r.rank, r.xp, r.perfect_days]]))
async function done(u: TestUser, slotId: string, fields: unknown) {
  const tasks = (await rpc(u, "get_today", { p_challenge_id: challengeId })) as Task[]
  const task = tasks.find((t) => t.slot_id === slotId)!
  const { error } = await u.client.rpc("complete_task", { p_task_id: task.id, p_idempotency_key: randomUUID(), p_fields: fields })
  if (error) throw new Error(`${slotId}: ${error.message}`)
}
const closeAt = (days: number, time: string) =>
  psql(`select private.close_due_days(((select start_date from public.challenges where id = '${challengeId}') + ${days} + time '${time}') at time zone '${NY}', '${challengeId}')`)

async function setUpGoals(u: TestUser) {
  await rpc(u, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  const targets: Record<string, object> = {}
  for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
  await rpc(u, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })
  const { data } = await alice.client.from("commitments").select("id").eq("user_id", u.id).eq("status", "proposed").single()
  await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
}

beforeAll(async () => {
  ;[alice, bob, carol, dave, eve] = await Promise.all(["alice", "bob", "carol", "dave", "eve"].map(signedInUser))
  await alice.client.from("profiles").update({ handle: "Alice" }).eq("user_id", alice.id)
  groupId = await rpc(alice, "create_group", { p_name: "Ranks squad" })
  const today = psql(`select (now() at time zone '${NY}')::date`)[0]
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })
  await setUpGoals(alice)
  for (const u of [bob, dave, eve]) {
    await rpc(u, "join_group", { p_token: await rpc(alice, "create_invite", { p_group_id: groupId }) })
    await setUpGoals(u)
  }
  // Day 1: eve 15 XP; bob and dave 10 XP each (a tie); alice nothing.
  await done(eve, "nutrition", { note: "Meal prep" })
  for (const u of [bob, dave]) {
    await done(u, "hydration", { confirmed: true })
    await done(u, "reflection", { text: "Good" })
  }
})

describe("weekly standings", () => {
  it("ranks by weekly XP with shared ranks for ties, and returns totals only", async () => {
    const week1 = await standings(bob)
    expect([week1.week, week1.first_day, week1.last_day, week1.max_xp, week1.status]).toEqual([1, 1, 7, 700, "provisional"])
    expect((await rpc(bob, "get_standings", { p_challenge_id: challengeId })) as Standings).toEqual(week1) // no week: the current one
    expect(ranksOf(week1)).toEqual({
      [eve.id]: [1, 15, 0],
      [bob.id]: [2, 10, 0],
      [dave.id]: [2, 10, 0], // tie: same rank
      [alice.id]: [4, 0, 0], // then 4, not 3
    })
    expect(Object.keys(week1.standings[0]).sort()).toEqual(["name", "perfect_days", "rank", "user_id", "xp"])
    expect(week1.standings.find((r) => r.user_id === alice.id)!.name).toBe("Alice")
  })

  it("breaks an XP tie by perfect days", async () => {
    closeAt(1, "00:00:01")
    // As if dave's day 1 had been perfect (the real clock can't produce a full day here); his XP stays 10.
    psql(`update public.daily_results set done = total, perfect = true where challenge_id = '${challengeId}' and user_id = '${dave.id}' and day_index = 1`)
    const ranks = ranksOf(await standings(alice))
    expect([ranks[dave.id], ranks[bob.id]]).toEqual([[2, 10, 1], [3, 10, 0]])
  })

  it("stays provisional until every day of the week is closed and final", async () => {
    closeAt(7, "00:30:00") // closes days 2-7; day 7's results are fresh
    expect((await standings(bob)).status).toBe("provisional")
    closeAt(8, "01:00:00") // more than 24 hours after day 7 closed: all of week 1 is final
    expect((await standings(bob)).status).toBe("final")
  })

  it("refuses outsiders, removed members, signed-out callers and weeks that haven't started", async () => {
    expect((await carol.client.rpc("get_standings", { p_challenge_id: challengeId, p_week: 1 })).error?.message).toBe("forbidden")
    expect((await anonClient().rpc("get_standings", { p_challenge_id: challengeId, p_week: 1 })).error).not.toBeNull()
    expect((await bob.client.rpc("get_standings", { p_challenge_id: challengeId, p_week: 2 })).error?.message).toBe("invalid_week")
    expect((await bob.client.rpc("get_standings", { p_challenge_id: challengeId, p_week: 0 })).error?.message).toBe("invalid_week")
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", eve.id)
    expect((await eve.client.rpc("get_standings", { p_challenge_id: challengeId, p_week: 1 })).error?.message).toBe("forbidden")
    expect(ranksOf(await standings(bob))[eve.id]).toBeUndefined() // and drops out of the standings
  })

  it("caps week 11 at 500 XP (days 71-75)", async () => {
    const zoe = await signedInUser("zoe")
    const group = await rpc(zoe, "create_group", { p_name: "Late squad" })
    const id = (await rpc(zoe, "configure_challenge", { p_group_id: group, p_start_date: psql(`select (now() at time zone '${NY}')::date`)[0], p_timezone: NY })) as string
    psql(`update public.challenges set start_date = start_date - 72 where id = '${id}'`) // today is day 73
    const week11 = (await rpc(zoe, "get_standings", { p_challenge_id: id, p_week: 11 })) as Standings
    expect([week11.first_day, week11.last_day, week11.max_xp]).toEqual([71, 75, 500])
    expect((await zoe.client.rpc("get_standings", { p_challenge_id: id, p_week: 12 })).error?.message).toBe("invalid_week")
  })
})

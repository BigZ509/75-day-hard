import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * M1 stage C: challenge setup, rules acceptance, goals and approval. alice is the squad admin, bob a member, carol
 * an outsider. Dates are moved with the admin client (never the server clock) to test "after the start".
 */
let alice: TestUser, bob: TestUser, carol: TestUser
let groupId: string
let challengeId: string

const NY = "America/New_York"
const todayIn = (tz: string) => psql(`select (now() at time zone '${tz}')::date`)[0]
const addDays = (date: string, days: number) => psql(`select ('${date}'::date + ${days})::text`)[0]

function validTargets() {
  const targets: Record<string, { target: string; minutes?: number }> = {}
  for (const slot of sampleChallenge.slots) {
    targets[slot.id] = slot.track === "personal" ? { target: slot.student_example, minutes: 30 } : { target: slot.student_example }
  }
  return targets
}

async function join(user: TestUser) {
  const token = (await alice.client.rpc("create_invite", { p_group_id: groupId })).data as string
  expect((await user.client.rpc("join_group", { p_token: token })).error).toBeNull()
}

beforeAll(async () => {
  ;[alice, bob, carol] = await Promise.all(["alice", "bob", "carol"].map(signedInUser))
  groupId = (await alice.client.rpc("create_group", { p_name: "Challenge squad" })).data as string
  await join(bob)
})

describe("configure_challenge", () => {
  it("lets only the admin set it up, with a real time zone and a start date from today on", async () => {
    const asBob = await bob.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: todayIn(NY), p_timezone: NY })
    expect(asBob.error?.message).toBe("forbidden")
    const badZone = await alice.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: todayIn(NY), p_timezone: "Mars/Olympus" })
    expect(badZone.error?.message).toBe("invalid_timezone")
    const past = await alice.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: addDays(todayIn(NY), -1), p_timezone: NY })
    expect(past.error?.message).toBe("invalid_start_date")

    const created = await alice.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: addDays(todayIn(NY), 3), p_timezone: NY })
    expect(created.error).toBeNull()
    challengeId = created.data as string
    // Before day 1 the admin can still move it.
    const moved = await alice.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: addDays(todayIn(NY), 2), p_timezone: NY })
    expect(moved.data).toBe(challengeId)
  })

  it("snapshots exactly the kit's proposed v1 rules: 8 slots, 70 shared + 30 personal = 100", async () => {
    const { data } = await bob.client.from("challenge_rules").select("version, status, slots, daily_max_xp").eq("challenge_id", challengeId)
    expect(data).toHaveLength(1)
    expect(data![0]).toMatchObject({ version: 1, status: "proposed", daily_max_xp: 100 })
    expect(data![0].slots).toEqual(sampleChallenge.slots.map(({ id, track, xp, evidence }) => ({ id, track, xp, evidence })))
  })

  it("is invisible to outsiders", async () => {
    expect((await carol.client.from("challenges").select("id")).data).toEqual([])
    expect((await carol.client.from("challenge_rules").select("version")).data).toEqual([])
    expect((await carol.client.from("challenge_rule_templates").select("key")).error).not.toBeNull() // no client access at all
  })
})

describe("rules acceptance and goals", () => {
  it("requires accepting the current rules version before proposing goals", async () => {
    const early = await bob.client.rpc("propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: validTargets() })
    expect(early.error?.message).toBe("rules_not_accepted")
    expect((await bob.client.rpc("accept_rules", { p_challenge_id: challengeId, p_version: 2 })).error?.message).toBe("rules_version_mismatch")
    expect((await carol.client.rpc("accept_rules", { p_challenge_id: challengeId, p_version: 1 })).error?.message).toBe("forbidden")
    expect((await bob.client.rpc("accept_rules", { p_challenge_id: challengeId, p_version: 1 })).error).toBeNull()
    expect((await alice.client.rpc("accept_rules", { p_challenge_id: challengeId, p_version: 1 })).error).toBeNull()
  })

  it("rejects goals that don't match the rules' slots exactly or break the limits", async () => {
    const t = validTargets()
    const { reading, ...missingOne } = t
    void reading
    const bad = [
      { p_preset: "student", p_targets: missingOne },
      { p_preset: "student", p_targets: { ...t, extra: { target: "x" } } },
      { p_preset: "student", p_targets: { ...t, reading: { target: "x".repeat(121) } } },
      { p_preset: "student", p_targets: { ...t, reading: { target: "   " } } },
      { p_preset: "student", p_targets: { ...t, career: { target: "Coding" } } }, // personal slot without minutes
      { p_preset: "student", p_targets: { ...t, career: { target: "Coding", minutes: 4 } } },
      { p_preset: "student", p_targets: { ...t, career: { target: "Coding", minutes: 30.5 } } },
      { p_preset: "student", p_targets: { ...t, reading: { target: "Book", xp: 100 } } }, // no client-set XP or extras
      { p_preset: "astronaut", p_targets: t },
    ]
    for (const args of bad) {
      const { error } = await bob.client.rpc("propose_commitments", { p_challenge_id: challengeId, ...args })
      expect(error?.message, JSON.stringify(args.p_targets).slice(0, 80)).toBe("invalid_commitments")
    }
  })

  it("lets only the admin approve; before day 1 goals apply from week 1, and the admin's own are self-approved", async () => {
    expect((await bob.client.rpc("propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: validTargets() })).data).toBe(1)
    expect((await alice.client.rpc("propose_commitments", { p_challenge_id: challengeId, p_preset: "trucker", p_targets: validTargets() })).data).toBe(1)
    const { data: pending } = await alice.client.from("commitments").select("id, user_id, status").eq("challenge_id", challengeId).eq("status", "proposed")
    expect(pending).toHaveLength(2)
    const bobs = pending!.find((c) => c.user_id === bob.id)!
    const alices = pending!.find((c) => c.user_id === alice.id)!

    expect((await bob.client.rpc("approve_commitments", { p_commitment_id: bobs.id })).error?.message).toBe("forbidden")
    expect((await carol.client.rpc("approve_commitments", { p_commitment_id: bobs.id })).error?.message).toBe("forbidden")
    expect((await alice.client.rpc("approve_commitments", { p_commitment_id: bobs.id })).error).toBeNull()
    expect((await alice.client.rpc("approve_commitments", { p_commitment_id: alices.id })).error).toBeNull()
    expect((await alice.client.rpc("approve_commitments", { p_commitment_id: bobs.id })).error?.message).toBe("not_pending")

    const { data } = await bob.client.from("commitments").select("user_id, status, effective_week, self_approved").eq("challenge_id", challengeId).order("user_id")
    expect(data).toEqual(
      [
        { user_id: alice.id, status: "approved", effective_week: 1, self_approved: true },
        { user_id: bob.id, status: "approved", effective_week: 1, self_approved: false },
      ].sort((a, b) => a.user_id.localeCompare(b.user_id))
    )
    expect((await carol.client.from("commitments").select("id")).data).toEqual([])
    // Rule acceptances exist by now (alice and bob), so an empty answer means "hidden" (final review R3).
    expect((await bob.client.from("rule_acceptances").select("user_id").eq("challenge_id", challengeId)).data).toHaveLength(2)
    expect((await carol.client.from("rule_acceptances").select("user_id")).data).toEqual([])
    expect((await carol.client.from("challenges").select("id")).data).toEqual([])
    expect((await carol.client.from("challenge_rules").select("version")).data).toEqual([])
  })

  it("after the start: a member's first goals apply from this week (nobody waits a week for tasks)", async () => {
    const dave = await signedInUser("dave")
    await join(dave)
    await admin.from("challenges").update({ start_date: addDays(todayIn(NY), -10) }).eq("id", challengeId) // day 11, week 2
    expect((await dave.client.rpc("accept_rules", { p_challenge_id: challengeId, p_version: 1 })).error).toBeNull()
    expect((await dave.client.rpc("propose_commitments", { p_challenge_id: challengeId, p_preset: "trucker", p_targets: validTargets() })).data).toBe(1)
    const { data: proposal } = await alice.client.from("commitments").select("id").eq("user_id", dave.id).single()
    expect((await alice.client.rpc("approve_commitments", { p_commitment_id: proposal!.id })).error).toBeNull()
    const { data } = await dave.client.from("commitments").select("effective_week").eq("user_id", dave.id).single()
    expect(data!.effective_week).toBe(2)

    // D-023: no retroactive credit. Dave gets day 11's tasks only; days 8-10 of week 2 have no tasks and no XP.
    const tasks = (await dave.client.rpc("get_today", { p_challenge_id: challengeId })).data as { day_index: number }[]
    expect(new Set(tasks.map((t) => t.day_index))).toEqual(new Set([11]))
    expect((await admin.from("daily_tasks").select("id").eq("challenge_id", challengeId).eq("user_id", dave.id).lt("day_index", 11)).data).toEqual([])
    expect((await admin.from("point_ledger").select("id").eq("challenge_id", challengeId).eq("user_id", dave.id)).data).toEqual([])
  })

  it("after the start: dates are fixed, and an approved change applies only from next week", async () => {
    // Day 11 of the challenge (week 2): move the start date back with the admin client.
    await admin.from("challenges").update({ start_date: addDays(todayIn(NY), -10) }).eq("id", challengeId)
    const reconfigure = await alice.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: addDays(todayIn(NY), 1), p_timezone: NY })
    expect(reconfigure.error?.message).toBe("challenge_started")

    const changed = { ...validTargets(), reading: { target: "20 pages" } }
    expect((await bob.client.rpc("propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: changed })).data).toBe(2)
    const { data: v2 } = await alice.client.from("commitments").select("id").eq("user_id", bob.id).eq("version", 2).single()
    expect((await alice.client.rpc("approve_commitments", { p_commitment_id: v2!.id })).error).toBeNull()
    const { data } = await bob.client.from("commitments").select("version, effective_week").eq("user_id", bob.id).eq("status", "approved").order("version")
    expect(data).toEqual([
      { version: 1, effective_week: 1 },
      { version: 2, effective_week: 3 }, // day 11 is in week 2, so the change starts in week 3
    ])
  })
})

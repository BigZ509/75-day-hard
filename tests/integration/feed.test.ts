import { randomUUID } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/** M1 stage E: feed events come only from the server commands, once each, with safe payloads, for members only. */
let alice: TestUser, bob: TestUser, carol: TestUser
let groupId: string, challengeId: string

const NY = "America/New_York"
const events = async (user: TestUser) =>
  (await user.client.from("activity_events").select("type, actor_id, payload").eq("group_id", groupId).order("created_at")).data ?? []

beforeAll(async () => {
  ;[alice, bob, carol] = await Promise.all(["alice", "bob", "carol"].map(signedInUser))
  groupId = (await alice.client.rpc("create_group", { p_name: "Feed squad" })).data as string
})

describe("feed events", () => {
  it("records starting the squad and joining it, once each", async () => {
    const token = (await alice.client.rpc("create_invite", { p_group_id: groupId })).data as string
    expect((await bob.client.rpc("join_group", { p_token: token })).error).toBeNull()
    expect((await bob.client.rpc("join_group", { p_token: token })).error).toBeNull() // rejoining adds nothing
    expect(await events(alice)).toEqual([
      { type: "member_joined", actor_id: alice.id, payload: { created_squad: true } },
      { type: "member_joined", actor_id: bob.id, payload: {} },
    ])
  })

  it("records approved goals with the member as the actor", async () => {
    const today = psql(`select (now() at time zone '${NY}')::date`)[0]
    challengeId = (await alice.client.rpc("configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })).data as string
    const targets: Record<string, object> = {}
    for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
    await bob.client.rpc("accept_rules", { p_challenge_id: challengeId, p_version: 1 })
    await bob.client.rpc("propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })
    const { data } = await alice.client.from("commitments").select("id").eq("user_id", bob.id).single()
    await alice.client.rpc("approve_commitments", { p_commitment_id: data!.id })
    expect((await events(bob)).at(-1)).toEqual({ type: "goals_approved", actor_id: bob.id, payload: { effective_week: 1, self_approved: false } })
  })

  it("never carries evidence text, and only members can read it", async () => {
    const tasks = (await bob.client.rpc("get_today", { p_challenge_id: challengeId })).data as { id: string; slot_id: string }[]
    const reflection = tasks.find((t) => t.slot_id === "reflection")!
    await bob.client.rpc("complete_task", { p_task_id: reflection.id, p_idempotency_key: randomUUID(), p_fields: { text: "Private thoughts" } })
    const all = await events(alice)
    expect(all.at(-1)).toEqual({ type: "task_completed", actor_id: bob.id, payload: { slot_id: "reflection", xp: 5, day: 1 } })
    expect(JSON.stringify(all)).not.toContain("Private thoughts")
    expect(await events(carol)).toEqual([])
    // Clients can't post events themselves (privileges test covers the grant; this is the API view).
    expect((await bob.client.from("activity_events").insert({ group_id: groupId, actor_id: bob.id, type: "member_joined", event_key: "fake" })).error).not.toBeNull()
    expect((await admin.from("activity_events").select("id").eq("event_key", "fake")).data).toEqual([])
  })
})

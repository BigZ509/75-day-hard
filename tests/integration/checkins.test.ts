import { readFileSync } from "node:fs"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"
import { processProofImage } from "@/lib/proof/process"

import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/**
 * M2 stage D1: milestone check-ins (kit T09). Today is day 1, a milestone day. alice is admin with goals; bob a member
 * with goals; dave a member whose goals aren't approved; carol an outsider.
 */
let alice: TestUser, bob: TestUser, carol: TestUser, dave: TestUser
let groupId: string, challengeId: string

const NY = "America/New_York"
const ANSWERS = { accomplishments: "Set up", obstacle: "Late nights", progress: "Day 1 done", adjustment: "Sleep by 11" }
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const checkIn = (u: TestUser, day: number, responses: unknown = ANSWERS) =>
  u.client.rpc("submit_checkin", { p_challenge_id: challengeId, p_day: day, p_responses: responses })

async function proposeGoals(u: TestUser, approve: boolean) {
  await rpc(u, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  const targets: Record<string, object> = {}
  for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
  await rpc(u, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })
  if (!approve) return
  const { data } = await alice.client.from("commitments").select("id").eq("user_id", u.id).eq("status", "proposed").single()
  await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
}

beforeAll(async () => {
  ;[alice, bob, carol, dave] = await Promise.all(["alice", "bob", "carol", "dave"].map(signedInUser))
  groupId = await rpc(alice, "create_group", { p_name: "Check-in squad" })
  const today = psql(`select (now() at time zone '${NY}')::date`)[0]
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })
  await proposeGoals(alice, true)
  for (const [u, approve] of [[bob, true], [dave, false]] as const) {
    await rpc(u, "join_group", { p_token: await rpc(alice, "create_invite", { p_group_id: groupId }) })
    await proposeGoals(u, approve)
  }
})

describe("milestone check-ins", () => {
  it("uses the kit's milestone days", () => {
    expect(psql("select array_to_json(private.milestone_days())")[0]).toBe(JSON.stringify(sampleChallenge.milestone_days))
  })

  it("saves today's check-in privately: the author sees it; admins, members and outsiders don't", async () => {
    expect((await checkIn(bob, 1)).error).toBeNull()
    const { data: mine } = await bob.client.from("milestone_checkins").select("day_index, accomplishments, obstacle, progress, adjustment")
    expect(mine).toEqual([{ day_index: 1, ...ANSWERS }])
    for (const u of [alice, dave, carol]) expect((await u.client.from("milestone_checkins").select("id").eq("user_id", bob.id)).data).toEqual([])
  })

  it("tells the squad only that the milestone was reached, and awards no XP", async () => {
    const { data: events } = await alice.client.from("activity_events").select("actor_id, payload").eq("type", "milestone_reached").eq("challenge_id", challengeId)
    expect(events).toEqual([{ actor_id: bob.id, payload: { day: 1 } }])
    expect((await admin.from("point_ledger").select("id").eq("challenge_id", challengeId).eq("user_id", bob.id)).data).toEqual([])
  })

  it("allows one check-in per milestone, only on its day", async () => {
    expect((await checkIn(bob, 1)).error?.message).toBe("already_checked_in")
    expect((await checkIn(alice, 7)).error?.message).toBe("checkin_closed") // a milestone, but not today
    expect((await checkIn(alice, 2)).error?.message).toBe("checkin_closed") // not a milestone
    expect((await alice.client.rpc("submit_checkin", { p_challenge_id: challengeId, p_day: null, p_responses: ANSWERS })).error?.message).toBe("checkin_closed")
  })

  it("accepts exactly the four answers as text of 1 to 1000 characters", async () => {
    const three = Object.fromEntries(Object.entries(ANSWERS).filter(([key]) => key !== "accomplishments"))
    for (const bad of [three, { ...ANSWERS, extra: "x" }, { ...ANSWERS, obstacle: "  " }, { ...ANSWERS, progress: 5 }, { ...ANSWERS, adjustment: "x".repeat(1001) }, [], "text"]) {
      expect((await checkIn(alice, 1, bad)).error?.message, JSON.stringify(bad).slice(0, 40)).toBe("invalid_fields")
    }
    expect((await checkIn(alice, 1, { ...ANSWERS, adjustment: "x".repeat(1000) })).error).toBeNull()
  })

  it("refuses members without approved goals, outsiders, removed members and signed-out callers", async () => {
    expect((await checkIn(dave, 1)).error?.message).toBe("forbidden")
    expect((await checkIn(carol, 1)).error?.message).toBe("forbidden")
    expect((await anonClient().rpc("submit_checkin", { p_challenge_id: challengeId, p_day: 1, p_responses: ANSWERS })).error).not.toBeNull()
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", bob.id)
    expect((await bob.client.from("milestone_checkins").select("id")).data).toEqual([]) // even their own, once removed
  })

  it("can't be written directly", async () => {
    const insert = await alice.client.from("milestone_checkins").insert({ challenge_id: challengeId, user_id: alice.id, day_index: 7, ...ANSWERS })
    expect(insert.error).not.toBeNull()
    expect((await alice.client.from("milestone_checkins").update({ obstacle: "edited" }).eq("user_id", alice.id)).error).not.toBeNull()
  })
})

describe("check-in photo (D2)", () => {
  let fay: TestUser
  type Intent = { intent_id: string; path: string }
  const storeLikeTheRoute = async (intent: Intent) => {
    const jpeg = await processProofImage(readFileSync("tests/fixtures/workout-with-exif.jpg"))
    expect((await admin.storage.from("proof").upload(intent.path, jpeg, { contentType: "image/jpeg" })).error).toBeNull()
    await admin.from("upload_intents").update({ stored_at: new Date().toISOString() }).eq("id", intent.intent_id)
  }
  const checkInWith = (intentId: string) =>
    fay.client.rpc("submit_checkin", { p_challenge_id: challengeId, p_day: 1, p_responses: ANSWERS, p_intent_id: intentId })

  beforeAll(async () => {
    fay = await signedInUser("fay")
    await rpc(fay, "join_group", { p_token: await rpc(alice, "create_invite", { p_group_id: groupId }) })
    await proposeGoals(fay, true)
  })

  it("gives an upload slot only to a participant who can check in today", async () => {
    const intentFor = (u: TestUser) => u.client.rpc("create_checkin_upload_intent", { p_challenge_id: challengeId })
    expect((await intentFor(fay)).error).toBeNull()
    expect((await intentFor(alice)).error?.message).toBe("already_checked_in")
    expect((await intentFor(dave)).error?.message).toBe("forbidden") // no approved goals
    expect((await intentFor(carol)).error?.message).toBe("forbidden")
  })

  it("refuses a photo the route never stored, or a task photo slot", async () => {
    const unstored = (await rpc(fay, "create_checkin_upload_intent", { p_challenge_id: challengeId })) as Intent
    expect((await checkInWith(unstored.intent_id)).error?.message).toBe("invalid_proof")
    const workout = ((await rpc(fay, "get_today", { p_challenge_id: challengeId })) as { id: string; slot_id: string }[]).find((t) => t.slot_id === "workout")!
    const taskIntent = (await rpc(fay, "create_upload_intent", { p_task_id: workout.id })) as Intent
    await storeLikeTheRoute(taskIntent)
    expect((await checkInWith(taskIntent.intent_id)).error?.message).toBe("invalid_proof")
    expect((await fay.client.from("milestone_checkins").select("id")).data).toEqual([]) // nothing saved
  })

  it("saves a stored photo with the check-in, visible to its author only, never to the squad or the admin", async () => {
    const intent = (await rpc(fay, "create_checkin_upload_intent", { p_challenge_id: challengeId })) as Intent
    await storeLikeTheRoute(intent)
    expect((await checkInWith(intent.intent_id)).error).toBeNull()
    expect((await fay.client.from("milestone_checkins").select("photo_path")).data).toEqual([{ photo_path: intent.path }])
    expect((await fay.client.from("proof_photos").select("kind, shared").eq("object_path", intent.path)).data).toEqual([{ kind: "checkin", shared: false }])
    for (const u of [alice, dave, carol]) expect((await u.client.from("proof_photos").select("object_path").eq("object_path", intent.path)).data).toEqual([])
  })
})

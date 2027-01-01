import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"
import { copyPath, makeCopies, PHOTO_SIZES } from "@/lib/proof/copies"
import { processProofImage } from "@/lib/proof/process"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * M2 stage A: photo proof (D-026, D-028). alice is admin, bob and dave members, carol an outsider. storeLikeTheRoute()
 * does what app/api/proof does after checking the image: store with the secret key and mark the intent stored.
 */
let alice: TestUser, bob: TestUser, carol: TestUser, dave: TestUser
let groupId: string, challengeId: string
let photo: Buffer

const NY = "America/New_York"
type Task = { id: string; slot_id: string; xp: number }
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const tasksOf = async (u: TestUser) => (await rpc(u, "get_today", { p_challenge_id: challengeId })) as Task[]
const slot = (tasks: Task[], id: string) => tasks.find((t) => t.slot_id === id)!
const complete = (u: TestUser, taskId: string, fields: unknown) =>
  u.client.rpc("complete_task", { p_task_id: taskId, p_idempotency_key: randomUUID(), p_fields: fields })

async function intentFor(u: TestUser, taskId: string) {
  return (await rpc(u, "create_upload_intent", { p_task_id: taskId })) as { intent_id: string; path: string }
}
async function storeLikeTheRoute(intent: { intent_id: string; path: string }) {
  const stored = await admin.storage.from("proof").upload(intent.path, photo, { contentType: "image/jpeg", upsert: false })
  if (stored.error) throw stored.error
  await admin.from("upload_intents").update({ stored_at: new Date().toISOString() }).eq("id", intent.intent_id)
}

async function joinAndSetUp(u: TestUser) {
  await rpc(u, "join_group", { p_token: await rpc(alice, "create_invite", { p_group_id: groupId }) })
  await rpc(u, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  const targets: Record<string, object> = {}
  for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
  await rpc(u, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })
  const { data } = await alice.client.from("commitments").select("id").eq("user_id", u.id).eq("status", "proposed").single()
  await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
}

beforeAll(async () => {
  photo = await processProofImage(readFileSync("tests/fixtures/workout-with-exif.jpg"))
  ;[alice, bob, carol, dave] = await Promise.all(["alice", "bob", "carol", "dave"].map(signedInUser))
  groupId = await rpc(alice, "create_group", { p_name: "Photo squad" })
  const today = psql(`select (now() at time zone '${NY}')::date`)[0]
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })
  await rpc(alice, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await joinAndSetUp(bob)
  await joinAndSetUp(dave)
})

describe("upload intents", () => {
  it("are only for your own open photo task today", async () => {
    const tasks = await tasksOf(bob)
    expect((await bob.client.rpc("create_upload_intent", { p_task_id: slot(tasks, "workout").id })).error).toBeNull()
    expect((await bob.client.rpc("create_upload_intent", { p_task_id: slot(tasks, "reading").id })).error?.message).toBe("invalid_proof")
    expect((await alice.client.rpc("create_upload_intent", { p_task_id: slot(tasks, "workout").id })).error?.message).toBe("forbidden")
    expect((await carol.client.rpc("create_upload_intent", { p_task_id: slot(tasks, "workout").id })).error?.message).toBe("forbidden")
    expect((await bob.client.from("upload_intents").select("id")).error).not.toBeNull() // no client access to the table
  })

  it("never let a client write to the proof bucket, not even at its own intent's path (D-028)", async () => {
    const intent = await intentFor(bob, slot(await tasksOf(bob), "workout").id)
    const direct = await bob.client.storage.from("proof").upload(intent.path, photo, { contentType: "image/jpeg" })
    expect(direct.error).not.toBeNull()
    const { data } = await admin.storage.from("proof").list(`challenge/${challengeId}/user/${bob.id}`)
    expect((data ?? []).map((o) => o.name)).not.toContain(`${intent.intent_id}.jpg`)
  })
})

describe("completing a photo task", () => {
  it("refuses proof the server never stored, proof without a file, expired proof and someone else's proof", async () => {
    const workout = slot(await tasksOf(bob), "workout")
    const notStored = await intentFor(bob, workout.id)
    expect((await complete(bob, workout.id, { intent_id: notStored.intent_id, shared: true })).error?.message).toBe("invalid_proof")

    // A file at the path that the server route never marked as stored (e.g. a half-finished upload) doesn't count.
    const unmarked = await intentFor(bob, workout.id)
    expect((await admin.storage.from("proof").upload(unmarked.path, photo, { contentType: "image/jpeg" })).error).toBeNull()
    expect((await complete(bob, workout.id, { intent_id: unmarked.intent_id, shared: true })).error?.message).toBe("invalid_proof")

    const noFile = await intentFor(bob, workout.id)
    await admin.from("upload_intents").update({ stored_at: new Date().toISOString() }).eq("id", noFile.intent_id)
    expect((await complete(bob, workout.id, { intent_id: noFile.intent_id, shared: true })).error?.message).toBe("invalid_proof")

    const expired = await intentFor(bob, workout.id)
    await storeLikeTheRoute(expired)
    await admin.from("upload_intents").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", expired.intent_id)
    expect((await complete(bob, workout.id, { intent_id: expired.intent_id, shared: true })).error?.message).toBe("invalid_proof")

    const davesWorkout = slot(await tasksOf(dave), "workout")
    const daves = await intentFor(dave, davesWorkout.id)
    await storeLikeTheRoute(daves)
    expect((await complete(bob, workout.id, { intent_id: daves.intent_id, shared: true })).error?.message).toBe("invalid_proof")
    expect((await bob.client.from("point_ledger").select("id").eq("daily_task_id", workout.id)).data).toEqual([])
  })

  it("scores a stored, shared workout photo once, and the same proof can't be reused for movement", async () => {
    const tasks = await tasksOf(bob)
    const intent = await intentFor(bob, slot(tasks, "workout").id)
    await storeLikeTheRoute(intent)
    const done = await complete(bob, slot(tasks, "workout").id, { intent_id: intent.intent_id, shared: true })
    expect(done.data).toMatchObject({ xp: 20, already_completed: false })
    expect((await complete(bob, slot(tasks, "movement").id, { intent_id: intent.intent_id, shared: true })).error?.message).toBe("invalid_proof")
    const { data: events } = await alice.client.from("activity_events").select("payload").eq("event_key", `task_completed:${slot(tasks, "workout").id}`)
    expect(events).toEqual([{ payload: { slot_id: "workout", xp: 20, day: 1, photo: true, shared: true } }]) // no path, no image data
  })
})

describe("nutrition note-or-photo evidence (T05)", () => {
  it("accepts a checked nutrition photo with its per-photo sharing choice", async () => {
    const nutrition = slot(await tasksOf(dave), "nutrition")
    const intent = await intentFor(dave, nutrition.id)
    await storeLikeTheRoute(intent)

    const done = await complete(dave, nutrition.id, { intent_id: intent.intent_id, shared: true })
    expect(done.error).toBeNull()
    expect(done.data).toMatchObject({ already_completed: false })

    const { data: proof } = await dave.client
      .from("proof_photos")
      .select("object_path, shared, kind")
      .eq("daily_task_id", nutrition.id)
      .single()
    expect(proof).toMatchObject({ object_path: intent.path, shared: true, kind: "task" })
    expect((await bob.client.from("proof_photos").select("object_path").eq("object_path", intent.path)).data).toEqual([{ object_path: intent.path }])
    expect((await alice.client.from("proof_photos").select("object_path").eq("object_path", intent.path)).data).toEqual([{ object_path: intent.path }])

    const { data: events } = await bob.client
      .from("activity_events")
      .select("payload")
      .eq("event_key", `task_completed:${nutrition.id}`)
    expect(events).toEqual([{ payload: { slot_id: "nutrition", xp: 15, day: 1, photo: true, shared: true } }])

    const workout = slot(await tasksOf(dave), "workout")
    expect((await complete(dave, workout.id, { intent_id: intent.intent_id, shared: false })).error?.message).toBe("invalid_proof")
  })

  it("requires exactly one valid nutrition note or checked photo intent", async () => {
    const nutrition = slot(await tasksOf(bob), "nutrition")
    expect((await complete(bob, nutrition.id, {})).error?.message).toBe("invalid_fields")
    expect((await complete(bob, nutrition.id, { note: "Meal log", intent_id: randomUUID(), shared: false })).error?.message).toBe("invalid_fields")
    expect((await complete(bob, nutrition.id, { intent_id: randomUUID(), shared: false })).error?.message).toBe("invalid_proof")
    expect((await complete(bob, nutrition.id, { intent_id: randomUUID(), shared: true })).error?.message).toBe("invalid_proof")

    const done = await complete(bob, nutrition.id, { note: "Prepared lunch" })
    expect(done.error).toBeNull()
    expect(done.data).toMatchObject({ already_completed: false })
  })

  it("rejects an expired nutrition photo intent", async () => {
    const eve = await signedInUser("eve")
    await joinAndSetUp(eve)
    const nutrition = slot(await tasksOf(eve), "nutrition")
    const intent = await intentFor(eve, nutrition.id)
    await storeLikeTheRoute(intent)
    await admin.from("upload_intents").update({ expires_at: new Date(Date.now() - 60_000).toISOString() }).eq("id", intent.intent_id)
    expect((await complete(eve, nutrition.id, { intent_id: intent.intent_id, shared: false })).error?.message).toBe("invalid_proof")
    expect((await eve.client.from("point_ledger").select("id").eq("daily_task_id", nutrition.id)).data).toEqual([])
  })
})

describe("who can see photos (D-026)", () => {
  let sharedPath: string, privatePath: string

  beforeAll(async () => {
    const { data } = await admin.from("proof_photos").select("object_path").eq("user_id", bob.id).eq("shared", true).single()
    sharedPath = data!.object_path
    const movement = slot(await tasksOf(bob), "movement")
    const intent = await intentFor(bob, movement.id)
    await storeLikeTheRoute(intent)
    expect((await complete(bob, movement.id, { intent_id: intent.intent_id, shared: false })).error).toBeNull()
    privatePath = intent.path
  })

  // The rule /api/photo applies on every request: can this viewer see the photo record (RLS, can_view_proof)?
  const canSee = async (u: TestUser, path: string) =>
    ((await u.client.from("proof_photos").select("object_path").eq("object_path", path)).data ?? []).length === 1

  it("lets the author see both, and squad members only the shared one (admins get nothing extra)", async () => {
    expect([await canSee(bob, sharedPath), await canSee(bob, privatePath)]).toEqual([true, true])
    expect([await canSee(alice, sharedPath), await canSee(alice, privatePath)]).toEqual([true, false]) // alice is the admin
    expect([await canSee(dave, sharedPath), await canSee(dave, privatePath)]).toEqual([true, false])
  })

  it("gives no client direct Storage access: nobody, not even the author, can sign or download a proof file (review R1/R2)", async () => {
    for (const u of [bob, alice, carol]) {
      expect((await u.client.storage.from("proof").createSignedUrl(sharedPath, 86400)).error, "sign").not.toBeNull()
      expect((await u.client.storage.from("proof").download(sharedPath)).error, "download").not.toBeNull()
    }
  })

  it("gives no client any access to a photo's smaller copies, not even to its author (T-110)", async () => {
    await makeCopies(admin, sharedPath, photo)
    for (const size of PHOTO_SIZES) {
      const copy = copyPath(sharedPath, size)
      expect((await admin.storage.from("proof").download(copy)).error, "the copy exists").toBeNull()
      for (const u of [bob, alice, carol]) {
        const files = u.client.storage.from("proof")
        expect((await files.createSignedUrl(copy, 60)).error, "sign").not.toBeNull()
        expect((await files.download(copy)).error, "download").not.toBeNull()
        expect((await files.list(copy.slice(0, copy.lastIndexOf("/")))).data ?? [], "list").toEqual([])
        expect((await files.upload(copy, photo, { contentType: "image/jpeg", upsert: true })).error, "write").not.toBeNull()
        await files.remove([copy])
        // A copy has no record of its own, so the photo route's check can never find one either.
        expect(await canSee(u, copy)).toBe(false)
      }
      expect((await admin.storage.from("proof").download(copy)).error, "still there after remove").toBeNull()
    }
  })

  it("shows outsiders nothing, and cuts off a removed member at once", async () => {
    expect([await canSee(carol, sharedPath), await canSee(carol, privatePath)]).toEqual([false, false])
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", dave.id)
    expect(await canSee(dave, sharedPath)).toBe(false)
  })
})

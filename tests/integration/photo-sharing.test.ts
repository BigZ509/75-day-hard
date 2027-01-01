import { randomUUID } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import { getSquadPhotos } from "@/features/feed/photos"
import { getCurrentSquad } from "@/features/squads/queries"
import { presetTargets } from "@/lib/challenge/presets"

import { seedHistory } from "../support/history"
import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/** T-110 step 6: the author changes who sees a task photo, on any day, and nothing else changes. alice is the admin. */
let alice: TestUser, bob: TestUser, leaver: TestUser, outsider: TestUser
let groupId: string, challengeId: string

const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const share = (u: { client: TestUser["client"] }, taskId: string | null, shared: boolean | null) => u.client.rpc("set_photo_sharing", { p_task_id: taskId, p_shared: shared })
const photoOf = async (u: TestUser, slotId: string, day: number) => {
  const { data, error } = await admin.from("proof_photos").select("object_path, shared, daily_task_id, daily_tasks!inner(slot_id, day_index)")
    .eq("user_id", u.id).eq("daily_tasks.slot_id", slotId).eq("daily_tasks.day_index", day).single()
  if (error) throw error
  return { path: data.object_path as string, shared: data.shared as boolean, taskId: data.daily_task_id as string }
}
/** The rule /api/photo applies on every request. */
const canSee = async (u: TestUser, path: string) => (await u.client.from("proof_photos").select("object_path").eq("object_path", path)).data?.length === 1
/** Everything a change of audience must leave alone, as one fingerprint per table. */
const TABLES = ["point_ledger", "daily_results", "submissions", "daily_tasks", "activity_events", "notifications", "feed_reactions", "feed_comments"]
const fingerprints = () =>
  TABLES.map((table) => {
    const scope = table === "submissions" ? `daily_task_id in (select id from public.daily_tasks where challenge_id = '${challengeId}')`
      : ["notifications", "feed_reactions", "feed_comments"].includes(table) ? `event_id in (select id from public.activity_events where group_id = '${groupId}')`
      : table === "activity_events" ? `group_id = '${groupId}'` : `challenge_id = '${challengeId}'`
    return `${table} ${psql(`select count(*) || ' ' || coalesce(md5(string_agg(t::text, '|' order by t::text)), '') from public.${table} t where ${scope}`)[0]}`
  })

beforeAll(async () => {
  ;[alice, bob, leaver, outsider] = await Promise.all(["share-alice", "share-bob", "share-leaver", "share-outsider"].map(signedInUser))
  groupId = await rpc(alice, "create_group", { p_name: "Sharing squad" })
  const today = psql("select (now() at time zone 'America/New_York')::date")[0]
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
  await rpc(alice, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await rpc(alice, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
  const { data } = await alice.client.from("commitments").select("id").eq("user_id", alice.id).eq("status", "proposed").single()
  await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
  seedHistory({ challengeId, adminId: alice.id, people: [
    { id: alice.id, done: [8, 8, 2] }, { id: bob.id, done: [8, 7, 2] }, { id: leaver.id, done: [8, 8, 2] },
  ] })
})

describe("set_photo_sharing", () => {
  it("lets the author hide and show a photo again, on a past day and today, and the squad's view follows at once", async () => {
    for (const day of [1, 3]) {
      const { path, taskId } = await photoOf(bob, "workout", day)
      const wall = async () => (await getSquadPhotos(alice.client, (await getCurrentSquad(alice.client, alice.id))!, challengeId, alice.id)).photos.map((p) => p.id)
      expect([await canSee(alice, path), (await wall()).includes(path)]).toEqual([true, true])
      expect((await share(bob, taskId, false)).data).toEqual({ task_id: taskId, shared: false })
      expect([await canSee(bob, path), await canSee(alice, path), await canSee(leaver, path), (await wall()).includes(path)]).toEqual([true, false, false, false])
      expect((await share(bob, taskId, true)).data).toEqual({ task_id: taskId, shared: true })
      expect([await canSee(alice, path), await canSee(leaver, path), await canSee(outsider, path)]).toEqual([true, true, false])
    }
  })

  it("answers the same way twice", async () => {
    const { taskId } = await photoOf(bob, "movement", 2)
    for (const shared of [false, false, true, true]) {
      expect((await share(bob, taskId, shared)).data).toEqual({ task_id: taskId, shared })
      expect((await photoOf(bob, "movement", 2)).shared).toBe(shared)
    }
  })

  it("refuses everyone else, unknown photos, tasks without one and a missing choice with the same answer", async () => {
    const { taskId } = await photoOf(bob, "workout", 1)
    const { data: noPhoto } = await admin.from("daily_tasks").select("id").eq("user_id", bob.id).eq("slot_id", "reading").eq("day_index", 1).single()
    const answers = [
      await share(alice, taskId, false), // the admin
      await share(leaver, taskId, false), // a friend
      await share(outsider, taskId, false),
      await share(bob, randomUUID(), false),
      await share(bob, noPhoto!.id, true),
      await share(bob, null, true),
      await share(bob, taskId, null),
    ]
    for (const { data, error } of answers) expect([data, error?.message, error?.code]).toEqual([null, "forbidden", "42501"])
    expect((await share({ client: anonClient() }, taskId, false)).error?.code).toBe("42501") // signed out: no permission to call it
    expect((await photoOf(bob, "workout", 1)).shared).toBe(true)
  })

  it("never touches a check-in photo, not even one linked to a task", async () => {
    const { data: task } = await admin.from("daily_tasks").select("id").eq("user_id", bob.id).eq("slot_id", "nutrition").eq("day_index", 1).single()
    const paths = [task!.id, null].map((daily_task_id) => ({
      object_path: `challenge/${challengeId}/user/${bob.id}/${randomUUID()}.jpg`, kind: "checkin", challenge_id: challengeId, user_id: bob.id, daily_task_id, shared: false,
    }))
    expect((await admin.from("proof_photos").insert(paths)).error).toBeNull()
    expect((await share(bob, task!.id, true)).error?.message).toBe("forbidden")
    const { data } = await admin.from("proof_photos").select("shared").eq("user_id", bob.id).eq("kind", "checkin")
    expect(data).toEqual([{ shared: false }, { shared: false }])
    for (const { object_path } of paths) expect(await canSee(alice, object_path)).toBe(false)
  })

  it("lets someone who left hide a photo, but not share one", async () => {
    const { path, taskId } = await photoOf(leaver, "workout", 1)
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", leaver.id)
    expect((await share(leaver, taskId, false)).data).toEqual({ task_id: taskId, shared: false })
    expect(await canSee(alice, path)).toBe(false)
    expect((await share(leaver, taskId, true)).error?.message).toBe("forbidden")
    expect((await photoOf(leaver, "workout", 1)).shared).toBe(false)
  })

  it("writes nothing else: no event, notification, submission, reaction, result or XP", async () => {
    const { path, taskId } = await photoOf(bob, "workout", 2)
    const { data: event } = await admin.from("activity_events").select("id").eq("event_key", `task_completed:${taskId}`).single()
    await rpc(alice, "set_feed_reaction", { p_event_id: event!.id, p_reaction: "fire" })
    const standings = async () => (await rpc(alice, "get_standings", { p_challenge_id: challengeId, p_week: 1 })) as unknown
    const [before, ranks] = [fingerprints(), await standings()]
    expect(before.every((line) => !line.startsWith("point_ledger 0"))).toBe(true)
    await rpc(bob, "set_photo_sharing", { p_task_id: taskId, p_shared: false })
    expect(fingerprints()).toEqual(before)
    await rpc(bob, "set_photo_sharing", { p_task_id: taskId, p_shared: true })
    expect(fingerprints()).toEqual(before)
    expect(await standings()).toEqual(ranks)
    expect(await canSee(alice, path)).toBe(true)
  })

  it("still gives no client a direct write", async () => {
    const { taskId } = await photoOf(bob, "workout", 1)
    expect((await bob.client.from("proof_photos").update({ shared: false }).eq("daily_task_id", taskId)).error?.code).toBe("42501")
  })
})

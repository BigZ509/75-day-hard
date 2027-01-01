import { randomUUID } from "node:crypto"

import { beforeAll, beforeEach, describe, expect, it } from "vitest"

import { getChallengeContext, getChallengeSummary, type ChallengeSummary } from "@/features/challenge/queries"
import { getOwnPhotos, getSquadPhotos } from "@/features/feed/photos"
import { getSquadFeed } from "@/features/feed/queries"
import { getSquadToday } from "@/features/feed/squad-today"
import { getCurrentSquad, type Squad } from "@/features/squads/queries"
import { getTodayData } from "@/features/today/queries"
import { presetTargets } from "@/lib/challenge/presets"
import { squadCount } from "@/lib/feed/squad-today"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-110: the squad's day, the feed and the wall all follow the author's current choice, and a private photo leaves no
 * trace in anything they return to anyone else.
 */
let alice: TestUser, bob: TestUser, carol: TestUser, leaver: TestUser, waiting: TestUser, outsider: TestUser
let squad: Squad, challenge: ChallengeSummary

const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

/** A finished task as complete_task leaves it, with its feed event. `shared` is the choice at that moment; leave it out for no photo. */
async function finish(user: TestUser, slotId: string, shared?: boolean) {
  const { data: task } = await admin.from("daily_tasks").select("id, xp").eq("challenge_id", challenge.id).eq("user_id", user.id).eq("slot_id", slotId).single()
  await admin.from("daily_tasks").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", task!.id)
  const withPhoto = shared !== undefined
  const event = {
    id: randomUUID(), group_id: squad.id, challenge_id: challenge.id, actor_id: user.id, type: "task_completed", event_key: `task_completed:${task!.id}`,
    payload: { slot_id: slotId, xp: task!.xp, day: 1, ...(withPhoto ? { photo: true, shared } : {}) },
  }
  const posted = await admin.from("activity_events").insert(event)
  if (posted.error) throw posted.error
  const path = `challenge/${challenge.id}/user/${user.id}/${randomUUID()}.jpg`
  if (withPhoto) await addPhoto(user, task!.id, path, "task", shared)
  return { path, taskId: task!.id as string, eventId: event.id }
}
async function addPhoto(user: TestUser, taskId: string | null, path: string, kind: "task" | "checkin", shared: boolean) {
  const { error } = await admin.from("proof_photos").insert({ object_path: path, kind, challenge_id: challenge.id, user_id: user.id, daily_task_id: taskId, shared })
  if (error) throw error
}
const share = async (path: string, shared: boolean) => {
  const { error } = await admin.from("proof_photos").update({ shared }).eq("object_path", path)
  if (error) throw error
}

/** Everything the Friends screens read for one viewer. */
async function screens(user: TestUser, of: Squad = squad) {
  const [today, feed, wall] = await Promise.all([
    getSquadToday(user.client, of, challenge, user.id),
    getSquadFeed(user.client, of, user.id, { limit: 500, timeZone: challenge.timezone }),
    getSquadPhotos(user.client, of, challenge.id, user.id, 100),
  ])
  return { today: today!, feed: feed.events, wall: wall.photos }
}
/** The photo paths each screen shows: today, feed, wall. */
async function shown(user: TestUser, of?: Squad) {
  const { today, feed, wall } = await screens(user, of)
  return [today.flatMap((m) => m.tasks.flatMap((t) => t.photo?.id ?? [])), feed.flatMap((e) => e.photo?.id ?? []), wall.map((p) => p.id)].map((ids) => ids.sort())
}

beforeAll(async () => {
  ;[alice, bob, carol, leaver, waiting, outsider] = await Promise.all(["access-alice", "access-bob", "access-carol", "access-leaver", "access-waiting", "access-outsider"].map(signedInUser))
  await admin.from("profiles").update({ handle: "Bob" }).eq("user_id", bob.id)
  const groupId = await rpc(alice, "create_group", { p_name: "Access squad" })
  const today = psql("select (now() at time zone 'America/New_York')::date")[0]
  const challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
  const token = await rpc(alice, "create_invite", { p_group_id: groupId })
  for (const user of [alice, bob, carol, leaver, waiting]) {
    if (user !== alice) await rpc(user, "join_group", { p_token: token })
    await rpc(user, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
    await rpc(user, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
    if (user === waiting) continue // goals not approved yet
    const { data } = await alice.client.from("commitments").select("id").eq("user_id", user.id).eq("status", "proposed").single()
    await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
    await rpc(user, "get_today", { p_challenge_id: challengeId })
  }
  squad = (await getCurrentSquad(alice.client, alice.id))!
  challenge = (await getChallengeSummary(alice.client, groupId))!
})

beforeEach(async () => {
  await admin.from("proof_photos").delete().eq("challenge_id", challenge.id)
  await admin.from("activity_events").delete().eq("challenge_id", challenge.id).eq("type", "task_completed")
  await admin.from("daily_tasks").update({ status: "open", completed_at: null }).eq("challenge_id", challenge.id)
})

describe("the squad today", () => {
  it("counts every active member's finished tasks in order, with shared photos and what the viewer needs", async () => {
    await finish(bob, "reading")
    const { path, eventId } = await finish(bob, "workout", true)
    await finish(leaver, "reading")
    const { today } = await screens(alice)
    expect(today.map((m) => m.userId)).toEqual(squad.members.map((m) => m.userId))
    const row = today.find((m) => m.userId === bob.id)!
    expect(row).toMatchObject({ name: "Bob", isMe: false, done: 2, total: 8, perfect: false })
    expect(row.tasks.map((t) => t.slotId)).toEqual(["reading", "workout"])
    expect(row.tasks[1].photo).toStrictEqual({
      id: path, userId: bob.id, name: "Bob", isMe: false, slotId: "workout", day: 1, createdAt: expect.any(String), eventId,
    }) // and nothing about who else sees it
    // Carol has opened the app but done nothing; the waiting member has no approved goals, so no frames to fill.
    expect(today.filter((m) => [carol.id, waiting.id].includes(m.userId)).map((m) => [m.done, m.total])).toEqual([[0, 8], [0, 0]])
  })

  it("counts the squad's day exactly like the roll on Today", async () => {
    await finish(alice, "reading")
    await finish(bob, "workout", true)
    await finish(bob, "movement", false)
    const ctx = await getChallengeContext(alice.client, alice.id)
    const roll = (await getTodayData(alice.client, ctx))!.roll!
    // Four people with approved goals; the one still waiting for approval doesn't lower the squad.
    expect({ done: roll.minutes.length, total: roll.total }).toEqual({ done: 3, total: 32 })
    expect(squadCount((await screens(alice)).today)).toEqual({ done: 3, total: 32 })
  })

  it("still counts to 8 for a member who hasn't opened the app today", async () => {
    await admin.from("daily_tasks").delete().eq("challenge_id", challenge.id).eq("user_id", carol.id)
    expect((await screens(alice)).today.find((m) => m.userId === carol.id)).toMatchObject({ done: 0, total: 8, tasks: [] })
    await rpc(carol, "get_today", { p_challenge_id: challenge.id })
  })

  it("is null outside the 75 days", async () => {
    expect(await getSquadToday(alice.client, squad, { ...challenge, startDate: "2100-01-01" }, alice.id)).toBeNull()
    expect(await getSquadToday(alice.client, squad, { ...challenge, startDate: "2020-01-01" }, alice.id)).toBeNull()
  })
})

describe("who sees a photo", () => {
  it("follows the current choice on every screen, in both directions, whatever the event recorded", async () => {
    const wasShared = await finish(bob, "workout", true)
    const wasPrivate = await finish(bob, "movement", false)
    for (const viewer of [alice, bob]) expect(await shown(viewer)).toEqual([[wasShared.path], [wasShared.path], [wasShared.path]])

    await share(wasShared.path, false)
    await share(wasPrivate.path, true)
    for (const viewer of [alice, bob]) expect(await shown(viewer)).toEqual([[wasPrivate.path], [wasPrivate.path], [wasPrivate.path]])

    await share(wasShared.path, true)
    const both = [wasShared.path, wasPrivate.path].sort()
    for (const viewer of [alice, bob]) expect(await shown(viewer)).toEqual([both, both, both])
  })

  it("leaves no trace of a private photo: the task is the same as one without a photo", async () => {
    const hidden = await finish(bob, "nutrition", false) // private from the start
    const unshared = await finish(bob, "workout", true) // private since a moment ago
    await share(unshared.path, false)
    await finish(carol, "nutrition") // a written meal log
    await finish(carol, "workout")
    const { today, feed, wall } = await screens(alice)
    expect(wall).toEqual([])

    const tasksOf = (user: TestUser) => today.find((m) => m.userId === user.id)!.tasks.map((t) => ({ ...t, completedAt: "" }))
    expect(tasksOf(bob)).toStrictEqual(tasksOf(carol))
    const eventsOf = (user: TestUser) =>
      feed.filter((e) => e.type === "task_completed" && e.actorId === user.id).map((e) => ({ ...e, id: "", actorId: "", actorName: "", createdAt: "" })).sort((a, b) => String(a.payload.slot_id).localeCompare(String(b.payload.slot_id)))
    expect(eventsOf(bob)).toHaveLength(2)
    expect(eventsOf(bob)).toStrictEqual(eventsOf(carol))

    const everything = JSON.stringify({ today, feed, wall })
    for (const { path } of [hidden, unshared]) expect(everything).not.toContain(path.split("/").at(-1)!.replace(".jpg", ""))
    expect(everything).not.toMatch(/"shared"|"photo"/)
  })

  it("tells only the author who sees it now", async () => {
    const { path, taskId } = await finish(bob, "workout", true)
    const photosOf = async (user: TestUser) => {
      const { today, feed, wall } = await screens(user)
      return [today.flatMap((m) => m.tasks.flatMap((t) => t.photo ?? [])), feed.flatMap((e) => e.photo ?? []), wall].flat()
    }
    const [mine, theirs] = [await photosOf(bob), await photosOf(alice)]
    expect([mine.length, theirs.length]).toEqual([3, 3])
    for (const photo of mine) expect(photo).toMatchObject({ id: path, isMe: true, mine: { taskId, shared: true } })
    for (const photo of theirs) expect(Object.keys(photo)).not.toContain("mine")
  })

  it("never shows a check-in photo, not even the viewer's own", async () => {
    const { taskId } = await finish(bob, "workout")
    // The app never links a check-in to a task or shares it. The screens must refuse it even then.
    for (const shared of [false, true]) await addPhoto(bob, taskId, `challenge/${challenge.id}/user/${bob.id}/${randomUUID()}.jpg`, "checkin", shared)
    await addPhoto(bob, null, `challenge/${challenge.id}/user/${bob.id}/${randomUUID()}.jpg`, "checkin", false)
    for (const viewer of [alice, bob]) expect(await shown(viewer)).toEqual([[], [], []])
    expect((await getOwnPhotos(bob.client, squad, bob.id, [taskId])).size).toBe(0)
  })

  it("gives the author their own private photo for the viewer, and nobody else's", async () => {
    const mine = await finish(bob, "workout", false)
    const shared = await finish(alice, "workout", true)
    const own = await getOwnPhotos(bob.client, squad, bob.id, [mine.taskId, shared.taskId])
    expect([...own.keys()]).toEqual([mine.taskId])
    expect(own.get(mine.taskId)).toMatchObject({ id: mine.path, eventId: mine.eventId, mine: { taskId: mine.taskId, shared: false } })
    // Even when Alice asks as if she were Bob, the database gives her nothing.
    expect((await getOwnPhotos(alice.client, squad, bob.id, [mine.taskId])).size).toBe(0)
  })
})

describe("outsiders and removed members", () => {
  it("get nothing, even knowing every id", async () => {
    await finish(bob, "workout", true)
    const { today, feed, wall } = await screens(outsider)
    expect(today.map((m) => [m.done, m.total, m.tasks])).toEqual(squad.members.map(() => [0, 0, []]))
    expect([feed, wall]).toEqual([[], []])
  })

  it("a removed member sees nobody's photos, and theirs leave the squad's day and the wall", async () => {
    const theirs = await finish(leaver, "workout", true)
    const other = await finish(bob, "workout", true)
    expect((await shown(alice))[0]).toEqual([theirs.path, other.path].sort())
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", squad.id).eq("user_id", leaver.id)
    try {
      for (const ids of await shown(leaver)) expect(ids).not.toContain(other.path) // asking with the squad as they still know it
      const now = (await getCurrentSquad(alice.client, alice.id))!
      const { today, wall } = await screens(alice, now)
      expect(today.map((m) => m.userId)).not.toContain(leaver.id)
      expect(wall.map((p) => p.id)).toEqual([other.path])
    } finally {
      await admin.from("group_members").update({ status: "active" }).eq("group_id", squad.id).eq("user_id", leaver.id)
    }
  })
})


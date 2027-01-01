import { randomUUID } from "node:crypto"

import { createClient } from "@supabase/supabase-js"
import { beforeAll, describe, expect, it } from "vitest"

import { getSquadPhotos, PHOTO_STEP } from "@/features/feed/photos"
import { getCurrentSquad } from "@/features/squads/queries"
import { presetTargets } from "@/lib/challenge/presets"
import { howFar, olderHref } from "@/lib/feed/group"

import { localStack } from "../support/local-stack"
import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-108: the wall shows shared photos of accepted tasks by current squad members, and nothing else. Row security alone
 * isn't enough: it lets authors read their own private and check-in photos.
 */
let alice: TestUser, bob: TestUser, leaver: TestUser, outsider: TestUser
let groupId: string, challengeId: string

const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

/** A photo record as the upload route and complete_task would leave it. No file is needed: only access is tested. */
async function photo(user: TestUser, slotId: string, opts: { shared?: boolean; kind?: "task" | "checkin"; accepted?: boolean } = {}) {
  const { shared = true, kind = "task", accepted = true } = opts
  const { data: task } = await admin.from("daily_tasks").select("id").eq("challenge_id", challengeId).eq("user_id", user.id).eq("slot_id", slotId).single()
  if (accepted) await admin.from("daily_tasks").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", task!.id)
  const path = `challenge/${challengeId}/user/${user.id}/${randomUUID()}.jpg`
  const { error } = await admin.from("proof_photos").insert({ object_path: path, kind, challenge_id: challengeId, user_id: user.id, daily_task_id: task!.id, shared })
  if (error) throw error
  return { path, taskId: task!.id as string }
}

/** The wall exactly as the page loads it: the viewer's own current squad, read with their session. */
async function wall(user: TestUser, limit?: number) {
  const squad = await getCurrentSquad(user.client, user.id)
  return squad ? getSquadPhotos(user.client, squad, challengeId, user.id, limit) : { photos: [], hasMore: false }
}
const paths = async (user: TestUser) => (await wall(user)).photos.map((p) => p.id).sort()

beforeAll(async () => {
  ;[alice, bob, leaver, outsider] = await Promise.all(["wall-alice", "wall-bob", "wall-leaver", "wall-outsider"].map(signedInUser))
  await admin.from("profiles").update({ handle: "Bob" }).eq("user_id", bob.id)
  groupId = await rpc(alice, "create_group", { p_name: "Wall squad" })
  const today = psql("select (now() at time zone 'America/New_York')::date")[0]
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
  const token = await rpc(alice, "create_invite", { p_group_id: groupId })
  for (const user of [alice, bob, leaver]) {
    if (user !== alice) await rpc(user, "join_group", { p_token: token })
    await rpc(user, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
    await rpc(user, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
    const { data } = await alice.client.from("commitments").select("id").eq("user_id", user.id).eq("status", "proposed").single()
    await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
    await rpc(user, "get_today", { p_challenge_id: challengeId })
  }
})

describe("photo wall access", () => {
  it("shows shared task photos only: no private ones, no check-ins, no unaccepted tasks, not even the viewer's own", async () => {
    const shared = await photo(bob, "workout")
    const mine = await photo(alice, "workout")
    const hidden = [
      await photo(bob, "movement", { shared: false }),
      await photo(alice, "movement", { shared: false }),
      // The app never links a check-in to a task or shares it. The wall must refuse it even then.
      await photo(alice, "workout", { kind: "checkin", shared: false }),
      await photo(alice, "workout", { kind: "checkin", shared: true }),
      await photo(bob, "nutrition", { accepted: false }),
    ]
    expect(await paths(alice)).toEqual([shared.path, mine.path].sort())
    expect(await paths(bob)).toEqual([shared.path, mine.path].sort())
    // The rule matters because row security does show authors their own private photos.
    const own = await alice.client.from("proof_photos").select("object_path").eq("challenge_id", challengeId)
    expect(own.data!.map((p) => p.object_path)).toEqual(expect.arrayContaining([hidden[1].path, hidden[2].path]))

    const { photos } = await wall(alice)
    expect(photos.find((p) => p.id === shared.path)).toMatchObject({ name: "Bob", isMe: false, slotId: "workout", day: 1 })
    expect(photos.find((p) => p.id === mine.path)).toMatchObject({ isMe: true })
  })

  it("links each photo to the feed event that holds its reactions", async () => {
    const { path, taskId } = await photo(bob, "reading")
    const id = randomUUID()
    await admin.from("activity_events").insert({ id, group_id: groupId, challenge_id: challengeId, actor_id: bob.id, type: "task_completed", event_key: `task_completed:${taskId}`, payload: { slot_id: "reading", xp: 10, day: 1, photo: true, shared: true } })
    expect((await wall(alice)).photos.find((p) => p.id === path)?.eventId).toBe(id)
  })

  it("drops a photo on the next load once it's unshared", async () => {
    const { path } = await photo(bob, "career")
    expect(await paths(alice)).toContain(path)
    await admin.from("proof_photos").update({ shared: false }).eq("object_path", path)
    expect(await paths(alice)).not.toContain(path)
    expect(await paths(bob)).not.toContain(path) // the author too
  })

  it("gives outsiders and removed members nothing, and stops showing a removed member's photos", async () => {
    const { path } = await photo(leaver, "workout")
    expect(await paths(alice)).toContain(path)
    expect((await paths(leaver)).length).toBeGreaterThan(0)
    const squad = (await getCurrentSquad(alice.client, alice.id))! // as if a stranger knew every id
    expect((await getSquadPhotos(outsider.client, squad, challengeId, outsider.id)).photos).toEqual([])

    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", leaver.id)
    const theirs = (await getSquadPhotos(leaver.client, squad, challengeId, leaver.id)).photos
    expect(theirs.filter((p) => !p.isMe)).toEqual([]) // nobody else's photos
    expect((await wall(leaver)).photos).toEqual([]) // and the page itself has no squad to show
    expect(await paths(alice)).not.toContain(path)
  })

  it("loads newest first, in steps, and says when there are older ones", async () => {
    const all = (await wall(alice, 100)).photos
    expect(all.length).toBeGreaterThan(2)
    expect(all.map((p) => p.createdAt)).toEqual(all.map((p) => p.createdAt).sort().reverse())
    const first = await wall(alice, 2)
    expect([first.photos.map((p) => p.id), first.hasMore]).toEqual([all.slice(0, 2).map((p) => p.id), true])
    expect((await wall(alice, all.length)).hasMore).toBe(false)
  })
})

/** T-113 (R2, R4): a big squad's wall. Alice has 1,850 shared photos, three at each instant, newest first by number. */
describe("a wall with more photos than one database read", () => {
  const COUNT = 1850
  const path = (n: number) => `challenge/${challengeId}/user/${alice.id}/big-${String(n).padStart(4, "0")}.jpg`
  const numbers = (photos: { id: string }[]) => photos.flatMap((p) => p.id.match(/big-(\d+)\.jpg$/)?.[1] ?? []).map(Number)
  const upTo = (n: number) => Array.from({ length: n }, (_, i) => i)

  beforeAll(async () => {
    await admin.from("proof_photos").delete().eq("challenge_id", challengeId)
    const { path: any, taskId } = await photo(alice, "workout")
    await admin.from("proof_photos").delete().eq("object_path", any)
    psql(`insert into public.proof_photos (object_path, kind, challenge_id, user_id, daily_task_id, shared, created_at)
          select 'challenge/${challengeId}/user/${alice.id}/big-' || lpad(n::text, 4, '0') || '.jpg', 'task', '${challengeId}', '${alice.id}', '${taskId}', true,
                 timestamptz '2026-10-30 18:00:00.123456+00' - make_interval(mins => n / 3)
          from generate_series(0, ${COUNT - 1}) n`)
  })

  /** What the wall does with an address: read that far, and link to the next step. */
  async function openWall(href: string) {
    const { limit, past } = howFar(Object.fromEntries(new URL(href, "http://app").searchParams), PHOTO_STEP)
    const squad = (await getCurrentSquad(alice.client, alice.id))!
    const { photos, hasMore } = await getSquadPhotos(alice.client, squad, challengeId, alice.id, limit, past)
    return { shown: numbers(photos), next: hasMore ? olderHref("/friends/photos", photos.at(-1)!.createdAt) : null }
  }

  it("shows older photos on every tap, past the hundredth step to the first photo, from a link that was shared earlier", async () => {
    expect((await openWall("/friends/photos")).shown).toEqual(upTo(18))
    let page = await openWall("/friends/photos?older=99") // the last address the old links could reach
    expect(page.shown).toEqual(upTo(1800))
    let taps = 0
    while (page.next) {
      const older = await openWall(page.next)
      expect(older.shown.length).toBeGreaterThan(page.shown.length)
      page = older
      taps += 1
    }
    expect(page.shown).toEqual(upTo(COUNT))
    expect(taps).toBeGreaterThan(1)
  }, 120_000)

  it("shows each photo once, without a gap, when one arrives and another is unshared between two reads", async () => {
    const stack = localStack()
    const { data } = await alice.client.auth.getSession()
    let reads = 0
    const between = createClient(stack.url, stack.publicKey, {
      auth: { persistSession: false },
      accessToken: async () => data.session!.access_token,
      global: {
        fetch: async (input, init) => {
          const response = await fetch(input, init)
          if (String(input instanceof Request ? input.url : input).includes("/proof_photos?") && ++reads === change.after) change.run()
          return response
        },
      },
    })
    const change = { after: 1, run: () => {} }
    const squad = (await getCurrentSquad(alice.client, alice.id))!
    const wallNow = async (limit: number) => numbers((await getSquadPhotos(between, squad, challengeId, alice.id, limit)).photos)

    // A new photo arrives after the first 500 are read: every number shifts by one.
    change.run = () => void psql(`insert into public.proof_photos (object_path, kind, challenge_id, user_id, daily_task_id, shared) select '${path(9999)}', kind, challenge_id, user_id, daily_task_id, true from public.proof_photos where object_path = '${path(0)}'`)
    expect(await wallNow(504)).toEqual(upTo(504))
    await admin.from("proof_photos").delete().eq("object_path", path(9999))

    // One of those 500 is unshared: every number shifts the other way.
    reads = 0
    change.run = () => void psql(`update public.proof_photos set shared = false where object_path = '${path(3)}'`)
    expect(await wallNow(504)).toEqual(upTo(504)) // read before it was unshared; the next load leaves it out
    expect(await wallNow(504)).toEqual(upTo(505).filter((n) => n !== 3))
  }, 60_000)
})

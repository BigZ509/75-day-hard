import { randomUUID } from "node:crypto"

import type { RealtimeChannel } from "@supabase/supabase-js"
import { afterAll, beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"

import { getUnreadCount, getUnreadEventIds } from "@/features/notifications/queries"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * M2 stage E: in-app notifications and live updates. alice is admin, bob and dave members, carol runs her own squad
 * (an outsider here). Realtime is exercised for real: subscriptions over the local stack's websocket.
 */
let alice: TestUser, bob: TestUser, carol: TestUser, dave: TestUser
let groupId: string, challengeId: string
const channels: RealtimeChannel[] = []

const NY = "America/New_York"
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const inbox = async (u: TestUser) =>
  ((await u.client.from("notifications").select("id, read_at, event:activity_events(type, actor_id)").order("created_at")).data ?? []) as unknown as {
    id: string
    read_at: string | null
    event: { type: string; actor_id: string | null }
  }[]

/**
 * Subscribes `u` to inserts on `table` and collects what arrives. Resolves once database changes are really flowing:
 * SUBSCRIBED only means the channel joined; Realtime then sends a system message when its postgres_changes listener
 * is ready. Changes made before that are not delivered.
 */
async function listen(u: TestUser, table: string) {
  const received: Record<string, unknown>[] = []
  await u.client.realtime.setAuth((await u.client.auth.getSession()).data.session!.access_token)
  let ready!: () => void
  const listening = new Promise<void>((resolve) => (ready = resolve))
  const channel = u.client
    .channel(`test-${randomUUID()}`)
    .on("postgres_changes", { event: "INSERT", schema: "public", table }, (change) => received.push(change.new))
    .on("system", {}, (message: { extension?: string; status?: string }) => {
      if (message.extension === "postgres_changes" && message.status === "ok") ready()
    })
  channels.push(channel)
  await new Promise<void>((resolve, reject) =>
    channel.subscribe((status) => (status === "SUBSCRIBED" ? resolve() : status === "CHANNEL_ERROR" || status === "TIMED_OUT" ? reject(new Error(status)) : undefined))
  )
  await listening
  return received
}

async function setUpGoals(u: TestUser) {
  await rpc(u, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  const targets: Record<string, object> = {}
  for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
  await rpc(u, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })
  const { data } = await alice.client.from("commitments").select("id").eq("user_id", u.id).eq("status", "proposed").single()
  await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
}

beforeAll(async () => {
  ;[alice, bob, carol, dave] = await Promise.all(["alice", "bob", "carol", "dave"].map(signedInUser))
  groupId = await rpc(alice, "create_group", { p_name: "Live squad" })
  await rpc(carol, "create_group", { p_name: "Carol's own squad" })
  const today = psql(`select (now() at time zone '${NY}')::date`)[0]
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })
  await setUpGoals(alice)
  for (const u of [bob, dave]) {
    await rpc(u, "join_group", { p_token: await rpc(alice, "create_invite", { p_group_id: groupId }) })
    await setUpGoals(u)
  }
})

afterAll(async () => {
  for (const channel of channels) await channel.unsubscribe()
})

describe("notifications", () => {
  it("go to every other active member of the squad, never to the actor or outsiders", async () => {
    const forAlice = (await inbox(alice)).map((n) => [n.event.type, n.event.actor_id])
    expect(forAlice).toEqual(expect.arrayContaining([["member_joined", bob.id], ["goals_approved", bob.id], ["member_joined", dave.id]]))
    expect(forAlice.some(([, actor]) => actor === alice.id)).toBe(false) // nothing about her own actions
    expect((await inbox(bob)).some((n) => n.event.actor_id === bob.id)).toBe(false)
    const carols = await inbox(carol)
    expect(carols.some((n) => [alice.id, bob.id, dave.id].includes(n.event.actor_id ?? ""))).toBe(false)
  })

  it("are read and marked only by their recipient", async () => {
    const alicesIds = (await inbox(alice)).map((n) => n.id)
    expect((await bob.client.from("notifications").select("id").in("id", alicesIds)).data).toEqual([])
    expect(await rpc(bob, "mark_notifications_read", { p_ids: alicesIds })).toBe(0) // can't mark someone else's
    expect((await bob.client.from("notifications").update({ read_at: new Date().toISOString() }).in("id", alicesIds)).error).not.toBeNull()
    const marked = (await rpc(alice, "mark_notifications_read", {})) as number
    expect(marked).toBe(alicesIds.length)
    expect((await inbox(alice)).every((n) => n.read_at !== null)).toBe(true)
  })
})

describe("live updates (Realtime)", () => {
  it("deliver a new notification to its recipient within seconds, and nothing to an outsider", async () => {
    const [toAlice, toCarol, eventsForDave, eventsForCarol] = await Promise.all([
      listen(alice, "notifications"),
      listen(carol, "notifications"),
      listen(dave, "activity_events"),
      listen(carol, "activity_events"),
    ])
    const tasks = (await rpc(bob, "get_today", { p_challenge_id: challengeId })) as { id: string; slot_id: string }[]
    const hydration = tasks.find((t) => t.slot_id === "hydration")!
    await rpc(bob, "complete_task", { p_task_id: hydration.id, p_idempotency_key: randomUUID(), p_fields: { confirmed: true } })
    const { data: event } = await admin.from("activity_events").select("id").eq("event_key", `task_completed:${hydration.id}`).single()

    // Realtime streams from replication, so changes from just before subscribing may arrive too: wait for THIS one.
    await expect.poll(() => toAlice.some((n) => n.event_id === event!.id), { timeout: 5000 }).toBe(true)
    await expect.poll(() => eventsForDave.some((e) => e.id === event!.id), { timeout: 5000 }).toBe(true)
    await new Promise((r) => setTimeout(r, 1500)) // give a leak time to show up
    // Everyone receives only what RLS lets them read: Alice her own notifications, Dave his squad's events, Carol
    // (another squad) nothing of this squad at all.
    expect(toAlice.every((n) => n.recipient_id === alice.id)).toBe(true)
    expect(eventsForDave.every((e) => e.group_id === groupId)).toBe(true)
    expect(toCarol.filter((n) => n.recipient_id !== carol.id)).toEqual([])
    expect(eventsForCarol.filter((e) => e.group_id === groupId)).toEqual([])
    expect(toCarol.filter((n) => n.event_id === event!.id)).toEqual([])
  })

  it("stop for a removed member, and their old notifications disappear", async () => {
    expect((await inbox(dave)).length).toBeGreaterThan(0)
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", dave.id)
    expect(await inbox(dave)).toEqual([])
    const toDave = await listen(dave, "notifications")
    const tasks = (await rpc(bob, "get_today", { p_challenge_id: challengeId })) as { id: string; slot_id: string }[]
    const reflection = tasks.find((t) => t.slot_id === "reflection")!
    await rpc(bob, "complete_task", { p_task_id: reflection.id, p_idempotency_key: randomUUID(), p_fields: { text: "ok" } })
    const { data: event } = await admin.from("activity_events").select("id").eq("event_key", `task_completed:${reflection.id}`).single()
    await new Promise((r) => setTimeout(r, 2500))
    expect(toDave.filter((n) => n.event_id === event!.id)).toEqual([]) // no notification row is even created for him
    expect((await admin.from("notifications").select("id").eq("event_id", event!.id).eq("recipient_id", dave.id)).data).toEqual([])
  })
})

describe("unread counts and markers at scale (review 18 R3)", () => {
  it("count every unread notification and mark the newest events, even past 100 unread", async () => {
    await rpc(alice, "mark_notifications_read", {})
    // 150 squad events by bob, oldest first: each gives alice one unread notification (the trigger).
    psql(`insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key, created_at)
          select '${groupId}', '${challengeId}', '${bob.id}', 'member_joined', '{}', 'bulk:${groupId}:' || i, now() - (150 - i) * interval '1 second'
          from generate_series(1, 150) i`)
    expect(await getUnreadCount(alice.client)).toBe(150)
    const { data: newest } = await alice.client.from("activity_events").select("id").eq("group_id", groupId).like("event_key", "bulk:%")
      .order("created_at", { ascending: false }).limit(50)
    const ids = newest!.map((e) => e.id as string)
    expect((await getUnreadEventIds(alice.client, ids)).size).toBe(50) // every one of the newest 50 is still marked
  })
})

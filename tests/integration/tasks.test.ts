import { randomUUID } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * M1 stage D: daily tasks, completion, XP ledger and feed events. alice is admin, bob a member, carol an outsider.
 * The challenge starts today (New York); dates are moved with the admin client, never the server clock.
 */
let alice: TestUser, bob: TestUser, carol: TestUser
let groupId: string, challengeId: string

const NY = "America/New_York"
const todayNY = () => psql(`select (now() at time zone '${NY}')::date`)[0]
const shift = (date: string, days: number) => psql(`select ('${date}'::date + ${days})::text`)[0]
const XP = Object.fromEntries(sampleChallenge.slots.map((s) => [s.id, s.xp]))

function targets(readingTarget = "10 pages") {
  const t: Record<string, { target: string; minutes?: number }> = {}
  for (const slot of sampleChallenge.slots) t[slot.id] = slot.track === "personal" ? { target: slot.student_example, minutes: 30 } : { target: slot.student_example }
  t.reading = { target: readingTarget }
  return t
}

async function rpc(user: TestUser, fn: string, args: Record<string, unknown>) {
  const { data, error } = await user.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

async function joinAndSetUp(user: TestUser, approve = true) {
  await rpc(user, "join_group", { p_token: await rpc(alice, "create_invite", { p_group_id: groupId }) })
  await rpc(user, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await rpc(user, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets() })
  if (approve) {
    const { data } = await alice.client.from("commitments").select("id").eq("user_id", user.id).eq("status", "proposed").single()
    await rpc(alice, "approve_commitments", { p_commitment_id: data!.id })
  }
}

type Task = { id: string; slot_id: string; xp: number; locked_reason: string | null; status: string; target: string; day_index: number }
const today = async (user: TestUser) => (await rpc(user, "get_today", { p_challenge_id: challengeId })) as Task[]
const task = (tasks: Task[], slot: string) => tasks.find((t) => t.slot_id === slot)!
const complete = (user: TestUser, id: string, fields: unknown, key = randomUUID()) =>
  user.client.rpc("complete_task", { p_task_id: id, p_idempotency_key: key, p_fields: fields })

beforeAll(async () => {
  ;[alice, bob, carol] = await Promise.all(["alice", "bob", "carol"].map(signedInUser))
  groupId = await rpc(alice, "create_group", { p_name: "Tasks squad" })
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: shift(todayNY(), 2), p_timezone: NY })
  await rpc(alice, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await joinAndSetUp(bob)
})

describe("get_today", () => {
  it("returns nothing before day 1", async () => {
    expect(await today(bob)).toEqual([])
  })

  it("creates the member's 8 tasks once from their approved goals; photo slots are open (M2, D-028)", async () => {
    await admin.from("challenges").update({ start_date: todayNY() }).eq("id", challengeId)
    const first = await today(bob)
    const again = await today(bob)
    expect(first).toHaveLength(8)
    expect(again.map((t) => t.id).sort()).toEqual(first.map((t) => t.id).sort()) // idempotent
    expect(first.every((t) => t.day_index === 1 && t.status === "open")).toBe(true)
    for (const t of first) expect(t.xp, t.slot_id).toBe(XP[t.slot_id])
    expect(first.filter((t) => t.locked_reason)).toEqual([])
    expect(task(first, "reading").target).toBe("10 pages")
  })

  it("gives no tasks without approved goals, and refuses outsiders", async () => {
    const dave = await signedInUser("dave")
    await joinAndSetUp(dave, false)
    expect(await today(dave)).toEqual([])
    expect((await carol.client.rpc("get_today", { p_challenge_id: challengeId })).error?.message).toBe("forbidden")
  })

  it("keeps using this week's goals when a change is approved mid-week (it starts next week)", async () => {
    const eve = await signedInUser("eve")
    await joinAndSetUp(eve) // v1 approved: week 1
    await rpc(eve, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets("50 pages") })
    const { data: v2 } = await alice.client.from("commitments").select("id").eq("user_id", eve.id).eq("version", 2).single()
    await rpc(alice, "approve_commitments", { p_commitment_id: v2!.id }) // effective week 2
    expect(task(await today(eve), "reading").target).toBe("10 pages")
  })
})

describe("today_snapshot (final review R1)", () => {
  it("returns the day, its date and that day's tasks from one clock, and refuses outsiders", async () => {
    const { data, error } = await bob.client.rpc("today_snapshot", { p_challenge_id: challengeId })
    expect(error).toBeNull()
    const snapshot = data as { day: number; today: string; tasks: { day_index: number; day_date: string }[] }
    expect(snapshot.day).toBe(1)
    expect(snapshot.today).toBe(todayNY())
    expect(snapshot.tasks).toHaveLength(8)
    expect(snapshot.tasks.every((t) => t.day_index === snapshot.day && t.day_date === snapshot.today)).toBe(true)
    expect((await carol.client.rpc("today_snapshot", { p_challenge_id: challengeId })).error?.message).toBe("forbidden")
  })
})

describe("complete_task", () => {
  it("scores the slot's XP once, saves the evidence privately and posts a safe feed event", async () => {
    const reading = task(await today(bob), "reading")
    const { data, error } = await complete(bob, reading.id, { book_title: "Atomic Habits", quantity: "12 pages", summary: "Tiny habits compound." })
    expect(error).toBeNull()
    expect(data).toMatchObject({ xp: 10, xp_today: 10, already_completed: false })

    expect((await bob.client.from("point_ledger").select("amount").eq("daily_task_id", reading.id)).data).toEqual([{ amount: 10 }])
    expect((await bob.client.from("submissions").select("fields").eq("daily_task_id", reading.id)).data![0].fields).toMatchObject({ book_title: "Atomic Habits" })
    // The squad sees that Bob finished Reading, never what he wrote.
    const { data: events } = await alice.client.from("activity_events").select("type, actor_id, payload").eq("event_key", `task_completed:${reading.id}`)
    expect(events).toEqual([{ type: "task_completed", actor_id: bob.id, payload: { slot_id: "reading", xp: 10, day: 1 } }])
    expect((await alice.client.from("submissions").select("id").eq("daily_task_id", reading.id)).data).toEqual([])
    expect((await alice.client.from("point_ledger").select("id").eq("daily_task_id", reading.id)).data).toEqual([])
    expect((await carol.client.from("activity_events").select("id")).data).toEqual([])
    expect((await carol.client.from("daily_tasks").select("id")).data).toEqual([])
  })

  it("returns the same receipt for a repeated request, and never reuses a key for another task", async () => {
    const tasks = await today(bob)
    const key = randomUUID()
    const fields = { text: "Stayed on plan." }
    const first = await complete(bob, task(tasks, "reflection").id, fields, key)
    const second = await complete(bob, task(tasks, "reflection").id, fields, key)
    expect(first.data).toMatchObject({ xp: 5, already_completed: false })
    expect(second.data).toMatchObject({ xp: 5, already_completed: true })
    expect((await bob.client.from("point_ledger").select("id").eq("daily_task_id", task(tasks, "reflection").id)).data).toHaveLength(1)
    expect((await complete(bob, task(tasks, "nutrition").id, { note: "x" }, key)).error?.message).toBe("idempotency_key_reused")
  })

  it("credits exactly once when five completions of one task arrive at the same moment", async () => {
    const hydration = task(await today(bob), "hydration")
    const results = await Promise.all(Array.from({ length: 5 }, () => complete(bob, hydration.id, { count: 8 })))
    expect(results.map((r) => r.error)).toEqual([null, null, null, null, null])
    expect(results.filter((r) => (r.data as { already_completed: boolean }).already_completed === false)).toHaveLength(1)
    expect((await bob.client.from("point_ledger").select("amount").eq("daily_task_id", hydration.id)).data).toEqual([{ amount: 5 }])
    expect((await admin.from("submissions").select("id").eq("daily_task_id", hydration.id)).data).toHaveLength(1)
  })

  it("rejects evidence that doesn't fit the slot, including a client-sent XP value", async () => {
    const tasks = await today(bob)
    const bad: [string, unknown][] = [
      ["nutrition", { note: "Salad", xp: 100 }], // XP is never accepted from the client
      ["nutrition", { note: "   " }],
      ["career", { minutes: 0, note: "Studied" }],
      ["career", { minutes: 30 }],
      ["personal_growth", { minutes: 12.5, note: "Coded" }],
      ["nutrition", "not an object"],
    ]
    for (const [slot, fields] of bad) {
      expect((await complete(bob, task(tasks, slot).id, fields)).error?.message, `${slot} ${JSON.stringify(fields)}`).toBe("invalid_fields")
    }
    expect((await bob.client.from("point_ledger").select("id").eq("daily_task_id", task(tasks, "nutrition").id)).data).toEqual([])
  })

  it("needs real photo proof for the photo slots: plain fields or a made-up intent are refused", async () => {
    const tasks = await today(bob)
    for (const slot of ["workout", "movement"]) {
      expect((await complete(bob, task(tasks, slot).id, {})).error?.message).toBe("invalid_fields")
      expect((await complete(bob, task(tasks, slot).id, { intent_id: randomUUID(), shared: true })).error?.message).toBe("invalid_proof")
    }
  })

  it("refuses someone else's task, even for the squad admin", async () => {
    const career = task(await today(bob), "career")
    expect((await complete(alice, career.id, { minutes: 30, note: "x" })).error?.message).toBe("forbidden")
    expect((await complete(carol, career.id, { minutes: 30, note: "x" })).error?.message).toBe("forbidden")
  })

  it("closes the day at local midnight: yesterday's task can't be completed", async () => {
    const career = task(await today(bob), "career")
    await admin.from("daily_tasks").update({ day_date: shift(todayNY(), -1) }).eq("id", career.id)
    expect((await complete(bob, career.id, { minutes: 30, note: "Late" })).error?.message).toBe("deadline_passed")
    await admin.from("daily_tasks").update({ day_date: todayNY() }).eq("id", career.id)
  })

  it("counts a personal task only at the approved minutes or more, with the same XP either way (review R1)", async () => {
    const tasks = await today(bob) // approved: 30 minutes for career and personal growth
    const career = task(tasks, "career")
    expect((await complete(bob, career.id, { minutes: 29, note: "Almost" })).error?.message).toBe("below_target")
    expect((await admin.from("submissions").select("id").eq("daily_task_id", career.id)).data).toEqual([])
    expect((await admin.from("point_ledger").select("id").eq("daily_task_id", career.id)).data).toEqual([])
    expect((await admin.from("activity_events").select("id").eq("event_key", `task_completed:${career.id}`)).data).toEqual([])
    expect((await complete(bob, career.id, { minutes: 30, note: "Done" })).data).toMatchObject({ xp: 20 })
    expect((await complete(bob, task(tasks, "personal_growth").id, { minutes: 45, note: "Extra" })).data).toMatchObject({ xp: 10 })
  })

  it("never lets a day go past 100 XP: the six non-photo slots give 65", async () => {
    const tasks = await today(bob)
    const fields: Record<string, unknown> = {
      nutrition: { note: "Meal prep" },
      career: { minutes: 60, note: "Algorithms" },
      personal_growth: { minutes: 30, note: "Side project" },
    }
    for (const [slot, f] of Object.entries(fields)) expect((await complete(bob, task(tasks, slot).id, f)).error).toBeNull()
    const { data } = await bob.client.from("point_ledger").select("amount").eq("challenge_id", challengeId).eq("day_index", 1)
    expect(data!.reduce((sum, row) => sum + row.amount, 0)).toBe(65)
  })
})

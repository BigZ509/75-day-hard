import { execFile } from "node:child_process"
import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"
import { processProofImage } from "@/lib/proof/process"

import { admin, localDatabaseContainer, psql, signedInUser, type TestUser } from "./supabase"

/**
 * M2 stage B: closing days (D-027). The real clock is never moved: private.close_due_days(p_now, p_only) is called
 * as the database owner with a later time, and only for this file's challenge, so parallel test files are untouched.
 * alice is admin (no goals of her own); bob does everything; dave does one task; eve never opens the app; fay's goals
 * count from day 2 (approved then); carol is an outsider.
 */
let alice: TestUser, bob: TestUser, carol: TestUser, dave: TestUser, eve: TestUser, fay: TestUser
let groupId: string, challengeId: string
let photo: Buffer

const NY = "America/New_York"
type Task = { id: string; slot_id: string; status: string }
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const tasksOf = async (u: TestUser) => (await rpc(u, "get_today", { p_challenge_id: challengeId })) as Task[]
const slot = (tasks: Task[], id: string) => tasks.find((t) => t.slot_id === id)!
const complete = (u: TestUser, taskId: string, fields: unknown) =>
  u.client.rpc("complete_task", { p_task_id: taskId, p_idempotency_key: randomUUID(), p_fields: fields })
/** SQL for `time` (local, New York) on the day `days` after this challenge's start. */
const closeAtSql = (days: number, time: string) =>
  `(((select start_date from public.challenges where id = '${challengeId}') + ${days} + time '${time}') at time zone '${NY}')`
/** Close this challenge's ended days as if it were that time. */
const closeAt = (days: number, time: string) => Number(psql(`select private.close_due_days(${closeAtSql(days, time)}, '${challengeId}')`)[0])

const FIELDS: Record<string, unknown> = {
  nutrition: { note: "Meal prep" },
  reading: { book_title: "Dune", quantity: "10 pages", summary: "Arrakis" },
  hydration: { confirmed: true },
  reflection: { text: "Good day" },
  career: { minutes: 60, note: "Algorithms" },
  personal_growth: { minutes: 30, note: "Side project" },
}
async function photoFields(u: TestUser, taskId: string) {
  const intent = (await rpc(u, "create_upload_intent", { p_task_id: taskId })) as { intent_id: string; path: string }
  expect((await admin.storage.from("proof").upload(intent.path, photo, { contentType: "image/jpeg" })).error).toBeNull()
  await admin.from("upload_intents").update({ stored_at: new Date().toISOString() }).eq("id", intent.intent_id)
  return { intent_id: intent.intent_id, shared: true }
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
  ;[alice, bob, carol, dave, eve, fay] = await Promise.all(["alice", "bob", "carol", "dave", "eve", "fay"].map(signedInUser))
  groupId = await rpc(alice, "create_group", { p_name: "Closure squad" })
  const today = psql(`select (now() at time zone '${NY}')::date`)[0]
  challengeId = await rpc(alice, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })
  await rpc(alice, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  for (const u of [bob, dave, eve, fay]) await joinAndSetUp(u)
  // As if fay's goals were approved on day 2 (the real clock can't get there): no retroactive blame for day 1 (D-023).
  psql(`update public.commitments set approved_at = approved_at + interval '1 day' where challenge_id = '${challengeId}' and user_id = '${fay.id}'`)

  const bobs = await tasksOf(bob)
  for (const t of bobs) {
    const fields = t.slot_id === "workout" || t.slot_id === "movement" ? await photoFields(bob, t.id) : FIELDS[t.slot_id]
    expect((await complete(bob, t.id, fields)).error, t.slot_id).toBeNull()
  }
  expect((await complete(dave, slot(await tasksOf(dave), "hydration").id, FIELDS.hydration)).error).toBeNull()
})

const resultsOf = async (dayIndex: number) => {
  const { data } = await admin.from("daily_results").select("user_id, xp, done, total, perfect, status")
    .eq("challenge_id", challengeId).eq("day_index", dayIndex).order("user_id")
  return new Map((data ?? []).map((r) => [r.user_id as string, r]))
}
const eventsOf = async (type: string) =>
  (await admin.from("activity_events").select("actor_id, payload").eq("challenge_id", challengeId).eq("type", type)).data ?? []

describe("closing a day", () => {
  it("does nothing while the day is still running", () => {
    expect(closeAt(0, "23:59:59")).toBe(0) // day 1, one second before midnight
    expect(psql(`select count(*) from public.daily_results where challenge_id = '${challengeId}'`)).toEqual(["0"])
  })

  it("writes one result per eligible member, including one who never opened the app, and marks open tasks missed", async () => {
    expect(closeAt(1, "00:00:01")).toBe(1) // just after midnight
    const day1 = await resultsOf(1)
    expect([...day1.keys()].sort()).toEqual([bob.id, dave.id, eve.id].sort()) // alice has no goals, fay's start on day 2
    expect(day1.get(bob.id)).toMatchObject({ xp: 100, done: 8, total: 8, perfect: true, status: "provisional" })
    expect(day1.get(dave.id)).toMatchObject({ xp: 5, done: 1, total: 8, perfect: false })
    expect(day1.get(eve.id)).toMatchObject({ xp: 0, done: 0, total: 8, perfect: false })
    const { data: eves } = await admin.from("daily_tasks").select("status").eq("challenge_id", challengeId).eq("user_id", eve.id)
    expect(eves!.map((t) => t.status)).toEqual(Array(8).fill("missed"))
  })

  it("posts a perfect-day event with the streak, and exactly one missed summary with names and categories only", async () => {
    expect(await eventsOf("perfect_day")).toEqual([{ actor_id: bob.id, payload: { day: 1, streak: 1 } }])
    const missed = await eventsOf("day_missed")
    expect(missed).toHaveLength(1)
    expect(missed[0].actor_id).toBeNull()
    const members = (missed[0].payload as { day: number; members: { user_id: string; slots: string[] }[] }).members
    const allButHydration = sampleChallenge.slots.map((s) => s.id).filter((s) => s !== "hydration").sort()
    expect(members.find((m) => m.user_id === dave.id)!.slots).toEqual(allButHydration)
    expect(members.find((m) => m.user_id === eve.id)!.slots).toHaveLength(8)
    expect(Object.keys(missed[0].payload).sort()).toEqual(["day", "members"])
    expect(members.every((m) => Object.keys(m).sort().join() === "slots,user_id")).toBe(true)
  })

  it("changes nothing when run again", async () => {
    const before = psql(`select count(*) from public.daily_results where challenge_id = '${challengeId}'`)
    expect(closeAt(1, "00:10:00")).toBe(0)
    expect(psql(`select count(*) from public.daily_results where challenge_id = '${challengeId}'`)).toEqual(before)
    expect(await eventsOf("day_missed")).toHaveLength(1)
    expect(await eventsOf("perfect_day")).toHaveLength(1)
  })

  it("never lets a missed task be completed afterwards, and scores nothing for trying", async () => {
    const missedTask = slot(await tasksOf(dave), "reading") // still the same day on the real clock
    expect(missedTask.status).toBe("missed")
    expect((await complete(dave, missedTask.id, FIELDS.reading)).error?.message).toBe("deadline_passed")
    expect((await admin.from("point_ledger").select("id").eq("daily_task_id", missedTask.id)).data).toEqual([])
    expect((await admin.from("submissions").select("id").eq("daily_task_id", missedTask.id)).data).toEqual([])
  })
})

describe("a completion in flight at midnight (review 06 R1)", () => {
  /** A second, independent database session: resolves with its output, or rejects with its error (e.g. a deadlock). */
  const session = (sql: string) =>
    new Promise<string>((resolve, reject) =>
      execFile("docker", ["exec", localDatabaseContainer(), "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-Atc", sql],
        (error, stdout, stderr) => (error ? reject(new Error(stderr || error.message)) : resolve(stdout))))

  it("finishes first and is counted, instead of deadlocking with the closure", async () => {
    // Its own squad and challenge (day 1 still open), so the closure really runs.
    const [hal, gus] = await Promise.all([signedInUser("hal"), signedInUser("gus")])
    const group = await rpc(hal, "create_group", { p_name: "Midnight squad" })
    const id = (await rpc(hal, "configure_challenge", { p_group_id: group, p_start_date: psql(`select (now() at time zone '${NY}')::date`)[0], p_timezone: NY })) as string
    await rpc(hal, "accept_rules", { p_challenge_id: id, p_version: 1 })
    await rpc(gus, "join_group", { p_token: await rpc(hal, "create_invite", { p_group_id: group }) })
    await rpc(gus, "accept_rules", { p_challenge_id: id, p_version: 1 })
    const targets: Record<string, object> = {}
    for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
    await rpc(gus, "propose_commitments", { p_challenge_id: id, p_preset: "student", p_targets: targets })
    const { data: proposal } = await hal.client.from("commitments").select("id").eq("user_id", gus.id).eq("status", "proposed").single()
    await rpc(hal, "approve_commitments", { p_commitment_id: proposal!.id })
    const tasks = (await rpc(gus, "get_today", { p_challenge_id: id })) as Task[]
    const task = slot(tasks, "hydration")
    const late = `((select start_date from public.challenges where id = '${id}') + 1 + time '00:00:02') at time zone '${NY}'`

    // Session 1 does what complete_task does, in its order: lock the task, (pause), write a row whose foreign key
    // points at the challenge, mark the task completed. Session 2 closes day 1 while session 1 holds the task.
    const completion = session(`begin;
      select id from public.daily_tasks where id = '${task.id}' for update;
      select pg_sleep(1.5);
      insert into public.activity_events (group_id, challenge_id, actor_id, type, payload, event_key)
        values ('${group}', '${id}', '${gus.id}', 'task_completed', '{}', 'inflight:${task.id}');
      update public.daily_tasks set status = 'completed', completed_at = now() where id = '${task.id}';
      commit;`)
    await new Promise((r) => setTimeout(r, 500))
    const closure = session(`select private.close_day('${id}', 1, ${late})`)
    const outcomes = await Promise.allSettled([completion, closure])
    expect(outcomes.map((o) => (o.status === "rejected" ? String(o.reason) : "ok"))).toEqual(["ok", "ok"]) // no 40P01
    expect(psql(`select status from public.daily_tasks where id = '${task.id}'`)).toEqual(["completed"])
    expect(psql(`select done from public.daily_results where challenge_id = '${id}' and user_id = '${gus.id}'`)).toEqual(["1"])
  })
})

describe("results access", () => {
  it("shows members only their own results, outsiders none, and lets no client write or close", async () => {
    expect((await bob.client.from("daily_results").select("user_id")).data).toEqual([{ user_id: bob.id }])
    expect((await carol.client.from("daily_results").select("user_id")).data).toEqual([])
    expect((await bob.client.from("daily_results").update({ xp: 0 }).eq("user_id", bob.id)).error).not.toBeNull()
    expect((await dave.client.from("daily_results").insert({ challenge_id: challengeId, user_id: dave.id, day_index: 2,
      day_date: "2026-01-01", xp: 100, done: 8, total: 8, perfect: true, closed_at: new Date().toISOString() })).error).not.toBeNull()
    expect((await bob.client.rpc("close_due_days", {})).error).not.toBeNull()
    expect((await bob.client.schema("private" as "public").rpc("close_due_days", {})).error).not.toBeNull()
  })
})

describe("streaks and finalizing", () => {
  it("finalizes results 24 hours after closing, while the newest day stays provisional", async () => {
    expect(closeAt(2, "00:30:00")).toBe(1) // closes day 2; day 1 closed (00:00:01 the day before) more than 24h ago
    expect((await resultsOf(1)).get(bob.id)!.status).toBe("final")
    expect((await resultsOf(2)).get(bob.id)).toMatchObject({ status: "provisional", perfect: false, xp: 0 })
    expect((await resultsOf(2)).get(fay.id)).toMatchObject({ total: 8, done: 0 }) // fay counts from day 2
  })

  it("counts consecutive perfect days, and a missed day resets the streak", () => {
    const streak = (day: number) => Number(psql(`select private.streak_at('${challengeId}', '${bob.id}', ${day})`)[0])
    expect([streak(1), streak(2)]).toEqual([1, 0])
    // Make day 2 perfect directly in the database (the real clock can't reach day 2) to check the run continues.
    psql(`update public.daily_results set done = total, perfect = true where challenge_id = '${challengeId}' and user_id = '${bob.id}' and day_index = 2`)
    expect(streak(2)).toBe(2)
    expect(closeAt(3, "00:30:00")).toBe(1) // day 3: nothing done
    expect([streak(3), streak(2)]).toEqual([0, 2])
  })
})

describe("time zones and the last day", () => {
  it("closes a day at local midnight on a 23-hour DST day, and never past day 75", async () => {
    const owner = await signedInUser("zoe")
    const group = await rpc(owner, "create_group", { p_name: "DST squad" })
    const id = (await rpc(owner, "configure_challenge", { p_group_id: group, p_start_date: psql(`select (now() at time zone '${NY}')::date + 1`)[0], p_timezone: NY })) as string
    // US clocks spring forward on 2027-03-14 in New York: that day is 23 hours long, ending 04:00 UTC on the 15th.
    psql(`update public.challenges set start_date = '2027-03-14' where id = '${id}'`)
    const close = (at: string) => Number(psql(`select private.close_due_days('${at}', '${id}')`)[0])
    expect(close("2027-03-15 03:59:59+00")).toBe(0)
    expect(close("2027-03-15 04:00:01+00")).toBe(1)
    // Much later: days 2..75 close, day 76 doesn't exist.
    expect(close("2027-07-01 12:00:00+00")).toBe(74)
    expect(psql(`select max(day_index), count(*) from private.day_closures where challenge_id = '${id}'`)).toEqual(["75|75"])
  })
})

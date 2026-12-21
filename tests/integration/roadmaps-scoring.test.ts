import { randomUUID } from "node:crypto"
import { readFileSync } from "node:fs"

import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"
import { getChallengeContext } from "@/features/challenge/queries"
import { getJourneyData } from "@/features/journey/queries"
import { getTodayData } from "@/features/today/queries"
import { processProofImage } from "@/lib/proof/process"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-104 review R3 (AC8): roadmap actions never change scoring VALUES, not just row counts. lead is admin with goals,
 * owner does every task on day 1 (a perfect day, streak 1) and owns the roadmaps, mate does two tasks. Day 1 is closed
 * with the owner-only test clock, for this challenge only (as in closure.test.ts). Synthetic data only.
 */
let lead: TestUser, owner: TestUser, mate: TestUser
let groupId: string, challengeId: string

const NY = "America/New_York"
type Task = { id: string; slot_id: string }
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const tasksOf = async (u: TestUser) => (await rpc(u, "get_today", { p_challenge_id: challengeId })) as Task[]
const FIELDS: Record<string, unknown> = {
  nutrition: { note: "Meal prep" },
  reading: { book_title: "Sample book", quantity: "10 pages", summary: "Sample summary" },
  hydration: { confirmed: true },
  reflection: { text: "Good day" },
  career: { minutes: 60, note: "Sample study" },
  personal_growth: { minutes: 30, note: "Sample project" },
}

async function joinAndSetUp(u: TestUser) {
  if (u !== lead) await rpc(u, "join_group", { p_token: await rpc(lead, "create_invite", { p_group_id: groupId }) })
  await rpc(u, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  const targets: Record<string, object> = {}
  for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
  await rpc(u, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })
  const { data } = await lead.client.from("commitments").select("id").eq("user_id", u.id).eq("status", "proposed").single()
  await rpc(lead, "approve_commitments", { p_commitment_id: data!.id })
}

async function complete(u: TestUser, slots: string[], photo: Buffer) {
  for (const t of (await tasksOf(u)).filter((t) => slots.includes(t.slot_id))) {
    let fields = FIELDS[t.slot_id]
    if (t.slot_id === "workout" || t.slot_id === "movement") {
      const intent = (await rpc(u, "create_upload_intent", { p_task_id: t.id })) as { intent_id: string; path: string }
      expect((await admin.storage.from("proof").upload(intent.path, photo, { contentType: "image/jpeg" })).error).toBeNull()
      await admin.from("upload_intents").update({ stored_at: new Date().toISOString() }).eq("id", intent.intent_id)
      fields = { intent_id: intent.intent_id, shared: true }
    }
    await rpc(u, "complete_task", { p_task_id: t.id, p_idempotency_key: randomUUID(), p_fields: fields })
  }
}

/**
 * Every stored scoring row of this squad (full values, deterministic order; no column is excluded: none of them is
 * volatile while nothing writes), plus what the app derives from them, read as each member like the pages do.
 */
async function snapshot() {
  const c = `'${challengeId}'`
  const users = [lead, owner, mate].map((u) => `'${u.id}'`).join(", ")
  const rows = (from: string, order: string) => `(select coalesce(jsonb_agg(to_jsonb(t) order by ${order}), '[]') from ${from} t)`
  const stored = JSON.parse(psql(`select jsonb_build_object(
    'point_ledger', ${rows(`(select * from public.point_ledger where challenge_id = ${c})`, "t.id")},
    'submissions', ${rows(`(select * from public.submissions where daily_task_id in (select id from public.daily_tasks where challenge_id = ${c}))`, "t.id")},
    'daily_tasks', ${rows(`(select * from public.daily_tasks where challenge_id = ${c})`, "t.id")},
    'daily_results', ${rows(`(select * from public.daily_results where challenge_id = ${c})`, "t.user_id, t.day_index")},
    'day_closures', ${rows(`(select * from private.day_closures where challenge_id = ${c})`, "t.day_index")},
    'streak_at', ${rows(`(select user_id, day_index, private.streak_at(challenge_id, user_id, day_index) streak from public.daily_results where challenge_id = ${c})`, "t.user_id, t.day_index")},
    'activity_events', ${rows(`(select * from public.activity_events where challenge_id = ${c} or group_id = '${groupId}' or actor_id in (${users}))`, "t.id")},
    'notifications', ${rows(`(select * from public.notifications where recipient_id in (${users}))`, "t.id")},
    'proof_photos', ${rows(`(select * from public.proof_photos where challenge_id = ${c})`, "t.object_path")},
    'upload_intents', ${rows(`(select * from public.upload_intents where challenge_id = ${c})`, "t.id")},
    'milestone_checkins', ${rows(`(select * from public.milestone_checkins where challenge_id = ${c})`, "t.id")}
  )`)[0]) as Record<string, Record<string, unknown>[]>
  const derived: Record<string, unknown> = {
    standings_current: await rpc(owner, "get_standings", { p_challenge_id: challengeId }),
    standings_week1: await rpc(owner, "get_standings", { p_challenge_id: challengeId, p_week: 1 }),
  }
  for (const [who, u] of Object.entries({ lead, owner, mate })) {
    const ctx = await getChallengeContext(u.client, u.id)
    derived[`today_${who}`] = await getTodayData(u.client, ctx) // streak, streakProvisional, xpToday/Week/Total
    derived[`journey_${who}`] = await getJourneyData(u.client, ctx) // currentStreak, longestStreak, perfectDays
  }
  return { ...stored, ...derived } as Record<string, unknown>
}

beforeAll(async () => {
  const photo = await processProofImage(readFileSync("tests/fixtures/workout-with-exif.jpg"))
  ;[lead, owner, mate] = await Promise.all(["lead", "owner", "mate"].map(signedInUser))
  groupId = await rpc(lead, "create_group", { p_name: "Scoring squad" })
  const today = psql(`select (now() at time zone '${NY}')::date`)[0]
  challengeId = await rpc(lead, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })
  for (const u of [lead, owner, mate]) await joinAndSetUp(u)

  await complete(owner, sampleChallenge.slots.map((s) => s.id), photo) // all 8: a perfect day
  await complete(mate, ["hydration", "reflection"], photo)
  await complete(lead, ["nutrition"], photo)
  // Close day 1 as if it were just after midnight: results, the perfect-day event and the missed summary.
  psql(`select private.close_due_days(((select start_date from public.challenges where id = '${challengeId}') + 1 + time '00:00:01') at time zone '${NY}', '${challengeId}')`)
  const mine = (await lead.client.from("notifications").select("id").order("id")).data!.map((n) => n.id as string)
  await rpc(lead, "mark_notifications_read", { p_ids: mine.slice(0, 2) }) // some read, some unread
  await rpc(mate, "mark_notifications_read", {})
}, 120_000)

describe("roadmap actions with nonzero scoring state (review R3)", () => {
  it("start from real, nonzero XP, results, streaks, standings, feed and notifications", async () => {
    const s = await snapshot()
    const rows = (part: string) => s[part] as Record<string, unknown>[]
    const xp = rows("point_ledger").reduce((sum, r) => sum + (r.amount as number), 0)
    expect(xp).toBeGreaterThan(0)
    expect(rows("daily_results").find((r) => r.user_id === owner.id)).toMatchObject({ day_index: 1, perfect: true })
    expect(rows("streak_at").find((r) => r.user_id === owner.id)).toMatchObject({ streak: 1 })
    expect(s.journey_owner).toMatchObject({ currentStreak: 1, longestStreak: 1, perfectDays: 1 })
    expect(s.today_owner).toMatchObject({ streak: 1 })
    expect((s.today_owner as { xpTotal: number }).xpTotal).toBeGreaterThan(0)
    const week1 = s.standings_week1 as { standings: { user_id: string; xp: number; perfect_days: number }[] }
    expect(week1.standings.find((r) => r.user_id === owner.id)).toMatchObject({ perfect_days: 1 })
    expect(week1.standings.every((r) => r.xp > 0)).toBe(true)
    expect(rows("activity_events").map((e) => e.type)).toEqual(expect.arrayContaining(["perfect_day", "day_missed", "task_completed"]))
    expect(rows("notifications").filter((n) => n.read_at !== null).length).toBeGreaterThan(0)
    expect(rows("notifications").filter((n) => n.read_at === null).length).toBeGreaterThan(0)
  })

  it("leave every stored value and derived standing and streak unchanged, after each action", async () => {
    const before = await snapshot()
    const unchanged = async (action: string) => {
      const after = await snapshot()
      for (const part of Object.keys(before)) expect(after[part], `after "${action}": ${part} changed`).toEqual(before[part])
    }
    const ok = async (action: string, p: PromiseLike<{ error: unknown }>) => {
      expect((await p).error, action).toBeNull()
      await unchanged(action)
    }
    const db = owner.client

    const roadmap = await db.from("roadmaps").insert({ name: "Scoring sample", start_date: "2030-03-04", end_date: "2030-03-17" }).select("id").single()
    expect(roadmap.error).toBeNull()
    await unchanged("create roadmap")
    const milestone = await db.from("roadmap_milestones").insert({ roadmap_id: roadmap.data!.id, week: 1, title: "Sample week" }).select("id").single()
    expect(milestone.error).toBeNull()
    await unchanged("add milestone")
    const tasks = await db.from("roadmap_tasks").insert([
      { milestone_id: milestone.data!.id, title: "Sample task", due_date: "2030-03-05", optional: false },
      { milestone_id: milestone.data!.id, title: "Second task", due_date: "2030-03-06", optional: true },
    ]).select("id")
    expect(tasks.error).toBeNull()
    await unchanged("add tasks")
    const taskId = tasks.data![0].id as string

    const doc = { name: "Scoring import", description: null, duration_days: 14, milestones: [{ title: "Week one", notes: null, start_offset: 0, tasks: [
      { title: "Imported task", notes: null, criteria: null, links: [], day_offset: 1, estimated_minutes: 20, optional: false },
    ] }] }
    const imported = (await rpc(owner, "import_roadmap", { p_doc: doc, p_start: "2030-03-04", p_time_zone: NY })) as string
    await unchanged("import roadmap")

    await ok("tick", db.from("roadmap_tasks").update({ done: true }).eq("id", taskId))
    await ok("untick", db.from("roadmap_tasks").update({ done: false }).eq("id", taskId))
    await ok("reschedule", db.from("roadmap_tasks").update({ due_date: "2030-03-09" }).eq("id", taskId))
    await ok("tick imported", db.from("roadmap_tasks").update({ done: true }).eq("user_id", owner.id).eq("title", "Imported task"))
    await ok("show on Today", db.rpc("set_today_roadmap", { p_id: roadmap.data!.id }))
    await ok("hide from Today", db.rpc("set_today_roadmap", { p_id: null }))
    await ok("show imported on Today", db.rpc("set_today_roadmap", { p_id: imported }))
    await ok("archive", db.from("roadmaps").update({ archived: true, show_on_today: false }).eq("id", imported))
    await ok("unarchive", db.from("roadmaps").update({ archived: false }).eq("id", imported))
    await ok("delete", db.from("roadmaps").delete().in("id", [roadmap.data!.id, imported]))
  }, 120_000)
})

import type { SupabaseClient } from "@supabase/supabase-js"
import { beforeAll, describe, expect, it } from "vitest"

import sampleChallenge from "@/docs/product/config/sample-challenge.json"

import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-104 stage A: personal roadmaps (D-040, D-041). Private to their owner, written directly under owner RLS policies,
 * and never scoring. squadAdmin creates the squad and its challenge (admin with goals); owner and coMember join it with
 * approved goals, so owner is an active participant whose actions WOULD reach scoring tables if anything were wired.
 * outsider is in no squad. All content is generic sample text.
 */
let owner: TestUser, coMember: TestUser, squadAdmin: TestUser, outsider: TestUser
let groupId: string, challengeId: string

const NY = "America/New_York"
const task = (title: string, extra: object = {}) => ({
  title, notes: null, criteria: null, links: [], day_offset: null, estimated_minutes: null, optional: false, ...extra,
})
/** The app's normalized import document: a 14-day sample with an unscheduled preparation milestone. */
const SAMPLE = {
  name: "Sample plan",
  description: "A generic two-week sample",
  duration_days: 14,
  milestones: [
    { title: "Preparation", notes: null, start_offset: null, tasks: [task("Gather materials", { optional: true })] },
    { title: "Week one basics", notes: "Start small", start_offset: 0, tasks: [
      task("Read the intro", { links: ["https://example.com/intro"], day_offset: 0, estimated_minutes: 30, criteria: "Summary written" }),
      task("Try one exercise", { day_offset: 2 }),
    ] },
    { title: "Week two practice", notes: null, start_offset: 7, tasks: [task("Repeat daily", { notes: "Ten minutes", day_offset: 9 })] },
  ],
}
type Doc = typeof SAMPLE

const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const importAs = (u: TestUser, doc: unknown, start: string | null = "2030-03-04", zone: string | null = NY) =>
  u.client.rpc("import_roadmap", { p_doc: doc, p_start: start, p_time_zone: zone })

async function proposeGoals(u: TestUser) {
  await rpc(u, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  const targets: Record<string, object> = {}
  for (const s of sampleChallenge.slots) targets[s.id] = s.track === "personal" ? { target: "x", minutes: 30 } : { target: "x" }
  await rpc(u, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: targets })
  const { data } = await squadAdmin.client.from("commitments").select("id").eq("user_id", u.id).eq("status", "proposed").single()
  await rpc(squadAdmin, "approve_commitments", { p_commitment_id: data!.id })
}

/** A second, independent session for the same user (a page reload or another device). */
async function freshSession(u: TestUser): Promise<SupabaseClient> {
  const { data } = await admin.auth.admin.getUserById(u.id)
  const link = await admin.auth.admin.generateLink({ type: "magiclink", email: data.user!.email! })
  if (link.error) throw link.error
  const client = anonClient()
  const verified = await client.auth.verifyOtp({ email: data.user!.email!, token: link.data.properties.email_otp, type: "email" })
  if (verified.error) throw verified.error
  return client
}

/** A roadmap, one milestone and one task, created through the client like the app does. */
async function createOwned(u: TestUser, name = "Sample roadmap") {
  const roadmap = await u.client.from("roadmaps").insert({ name, start_date: "2030-03-04", end_date: "2030-03-10" }).select("id").single()
  if (roadmap.error) throw roadmap.error
  const milestone = await u.client.from("roadmap_milestones").insert({ roadmap_id: roadmap.data.id, week: 1, title: "Sample week" }).select("id").single()
  if (milestone.error) throw milestone.error
  const created = await u.client
    .from("roadmap_tasks")
    .insert({ milestone_id: milestone.data.id, title: "Sample task", links: ["https://example.com/a", "http://example.com/b"], due_date: "2030-03-05" })
    .select("id")
    .single()
  if (created.error) throw created.error
  return { roadmapId: roadmap.data.id as string, milestoneId: milestone.data.id as string, taskId: created.data.id as string }
}

beforeAll(async () => {
  ;[owner, coMember, squadAdmin, outsider] = await Promise.all(["owner", "comember", "squadadmin", "outsider"].map(signedInUser))
  groupId = await rpc(squadAdmin, "create_group", { p_name: "Roadmap squad" })
  const today = psql(`select (now() at time zone '${NY}')::date`)[0]
  challengeId = await rpc(squadAdmin, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: NY })
  await proposeGoals(squadAdmin)
  for (const u of [owner, coMember]) {
    await rpc(u, "join_group", { p_token: await rpc(squadAdmin, "create_invite", { p_group_id: groupId }) })
    await proposeGoals(u)
  }
  await rpc(owner, "get_today", { p_challenge_id: challengeId }) // today's scored tasks exist, as in real use
})

describe("owner", () => {
  it("creates, ticks, edits and deletes their own roadmap; deleting it removes its milestones and tasks", async () => {
    const { roadmapId, milestoneId, taskId } = await createOwned(owner)
    const tick = await owner.client.from("roadmap_tasks").update({ done: true, position: 3, optional: true }).eq("id", taskId).select("done, position, optional, links")
    expect(tick).toMatchObject({ error: null, data: [{ done: true, position: 3, optional: true, links: ["https://example.com/a", "http://example.com/b"] }] })
    const edit = await owner.client.from("roadmaps").update({ name: "Renamed sample", description: "Edited", time_zone: NY }).eq("id", roadmapId).select("name, description, time_zone")
    expect(edit.data).toEqual([{ name: "Renamed sample", description: "Edited", time_zone: NY }])
    expect((await owner.client.from("roadmap_milestones").update({ week: null, position: 2 }).eq("id", milestoneId).select("week, position")).data).toEqual([{ week: null, position: 2 }])

    expect((await owner.client.from("roadmaps").delete().eq("id", roadmapId)).error).toBeNull()
    expect((await admin.from("roadmap_milestones").select("id").eq("roadmap_id", roadmapId)).data).toEqual([])
    expect((await admin.from("roadmap_tasks").select("id").eq("milestone_id", milestoneId)).data).toEqual([])
  })

  it("keeps a tick and untick across sessions (reload or second device)", async () => {
    const { taskId } = await createOwned(owner)
    expect((await owner.client.from("roadmap_tasks").update({ done: true }).eq("id", taskId)).error).toBeNull()
    const second = await freshSession(owner)
    expect((await second.from("roadmap_tasks").select("done").eq("id", taskId)).data).toEqual([{ done: true }])
    expect((await second.from("roadmap_tasks").update({ done: false }).eq("id", taskId)).error).toBeNull()
    expect((await owner.client.from("roadmap_tasks").select("done").eq("id", taskId)).data).toEqual([{ done: false }])
  })

  it("reschedules a task's suggested date", async () => {
    const { taskId } = await createOwned(owner)
    const moved = await owner.client.from("roadmap_tasks").update({ due_date: "2030-03-08", estimated_minutes: 45 }).eq("id", taskId).select("due_date, estimated_minutes")
    expect(moved.data).toEqual([{ due_date: "2030-03-08", estimated_minutes: 45 }])
    expect((await owner.client.from("roadmap_tasks").update({ due_date: null }).eq("id", taskId).select("due_date")).data).toEqual([{ due_date: null }])
  })

  it("archives a roadmap, which can't also be shown on Today", async () => {
    const shownOne = (await createOwned(owner, "Archive sample")).roadmapId
    await rpc(owner, "set_today_roadmap", { p_id: shownOne })
    const archived = await owner.client.from("roadmaps").update({ archived: true, show_on_today: false }).eq("id", shownOne).select("archived, show_on_today")
    expect(archived.data).toEqual([{ archived: true, show_on_today: false }])
    expect((await owner.client.from("roadmaps").update({ show_on_today: true }).eq("id", shownOne)).error).not.toBeNull()
    const other = (await createOwned(owner, "Archive sample 2")).roadmapId
    expect((await owner.client.from("roadmaps").update({ archived: true, show_on_today: true }).eq("id", other)).error).not.toBeNull()
    expect((await owner.client.rpc("set_today_roadmap", { p_id: shownOne })).error?.message).toBe("archived")
  })

  it("can't change who owns a row or move it to another parent", async () => {
    const { roadmapId, milestoneId, taskId } = await createOwned(owner)
    const other = await createOwned(owner, "Second sample")
    const attempts = [
      owner.client.from("roadmaps").update({ user_id: coMember.id }).eq("id", roadmapId),
      owner.client.from("roadmaps").update({ import_key: "x" }).eq("id", roadmapId),
      owner.client.from("roadmap_milestones").update({ roadmap_id: other.roadmapId }).eq("id", milestoneId),
      owner.client.from("roadmap_milestones").update({ user_id: coMember.id }).eq("id", milestoneId),
      owner.client.from("roadmap_tasks").update({ milestone_id: other.milestoneId }).eq("id", taskId),
      owner.client.from("roadmap_tasks").update({ user_id: coMember.id }).eq("id", taskId),
    ]
    for (const result of await Promise.all(attempts)) expect(result.error?.message).toMatch(/permission denied/)
  })

  it("rejects values over the limits and links that aren't http(s), in the database itself", async () => {
    const { roadmapId, milestoneId } = await createOwned(owner)
    const insertTask = (row: Record<string, unknown>) => owner.client.from("roadmap_tasks").insert({ milestone_id: milestoneId, title: "Sample", ...row })
    const bad = [
      { title: "" }, { title: "x".repeat(201) }, { notes: "x".repeat(4001) }, { criteria: "x".repeat(1001) },
      { links: ["javascript:x"] }, { links: ["ftp://example.com"] }, { links: [`https://example.com/${"x".repeat(2000)}`] },
      { links: Array.from({ length: 11 }, (_, i) => `https://example.com/${i}`) }, { links: ["https://example.com", null] },
      { estimated_minutes: 0 }, { estimated_minutes: 1441 },
    ]
    for (const row of bad) expect((await insertTask(row)).error, JSON.stringify(row).slice(0, 60)).not.toBeNull()
    expect((await insertTask({ links: Array.from({ length: 10 }, (_, i) => `HTTPS://example.com/${i}`) })).error).toBeNull()
    expect((await owner.client.from("roadmap_milestones").insert({ roadmap_id: roadmapId, week: 106, title: "Too late" })).error).not.toBeNull()
    expect((await owner.client.from("roadmaps").insert({ name: "Backwards", start_date: "2030-03-10", end_date: "2030-03-04" })).error).not.toBeNull()
  })
})

describe("everyone else", () => {
  let mine: Awaited<ReturnType<typeof createOwned>>
  const snapshot = async () => ({
    roadmap: (await admin.from("roadmaps").select("*").eq("id", mine.roadmapId).single()).data,
    milestone: (await admin.from("roadmap_milestones").select("*").eq("id", mine.milestoneId).single()).data,
    task: (await admin.from("roadmap_tasks").select("*").eq("id", mine.taskId).single()).data,
  })
  const others = () => [
    { who: "coMember", u: coMember },
    { who: "squadAdmin", u: squadAdmin },
    { who: "outsider", u: outsider },
    { who: "anon", u: { id: "anon", client: anonClient() } as TestUser },
  ]

  beforeAll(async () => {
    mine = await createOwned(owner, "Private sample")
  })

  it("can't see the owner's roadmaps, milestones or tasks", async () => {
    for (const { who, u } of others()) {
      for (const table of ["roadmaps", "roadmap_milestones", "roadmap_tasks"]) {
        const { data, error } = await u.client.from(table).select("id").eq("user_id", owner.id)
        expect(data ?? [], `${who} ${table}`).toEqual([])
        if (who === "anon") expect(error?.message, `${who} ${table}`).toMatch(/permission denied/)
      }
    }
  })

  it("can't edit, tick, reschedule, archive or delete them (nothing changes)", async () => {
    const before = await snapshot()
    for (const { who, u } of others()) {
      const results = [
        await u.client.from("roadmaps").update({ name: "Taken over", show_on_today: true }).eq("id", mine.roadmapId).select("id"),
        await u.client.from("roadmaps").update({ archived: true }).eq("id", mine.roadmapId).select("id"),
        await u.client.from("roadmap_milestones").update({ title: "Taken over" }).eq("id", mine.milestoneId).select("id"),
        await u.client.from("roadmap_tasks").update({ done: true }).eq("id", mine.taskId).select("id"),
        await u.client.from("roadmap_tasks").update({ due_date: "2030-04-01" }).eq("id", mine.taskId).select("id"),
        await u.client.from("roadmap_tasks").delete().eq("id", mine.taskId).select("id"),
        await u.client.from("roadmap_milestones").delete().eq("id", mine.milestoneId).select("id"),
        await u.client.from("roadmaps").delete().eq("id", mine.roadmapId).select("id"),
      ]
      for (const r of results) expect(r.data ?? [], who).toEqual([])
    }
    expect(await snapshot()).toEqual(before)
  })

  it("can't create rows as the owner or attach anything to the owner's roadmap, even with their own user_id", async () => {
    for (const { who, u } of others()) {
      const ownId = who === "anon" ? owner.id : u.id
      const attempts = {
        roadmapAsOwner: await u.client.from("roadmaps").insert({ user_id: owner.id, name: "Planted", start_date: "2030-03-04", end_date: "2030-03-10" }),
        milestoneAsSelf: await u.client.from("roadmap_milestones").insert({ roadmap_id: mine.roadmapId, user_id: ownId, week: 9, title: "Planted" }),
        milestoneAsOwner: await u.client.from("roadmap_milestones").insert({ roadmap_id: mine.roadmapId, user_id: owner.id, week: 9, title: "Planted" }),
        taskAsSelf: await u.client.from("roadmap_tasks").insert({ milestone_id: mine.milestoneId, user_id: ownId, title: "Planted" }),
        taskAsOwner: await u.client.from("roadmap_tasks").insert({ milestone_id: mine.milestoneId, user_id: owner.id, title: "Planted" }),
      }
      for (const [name, r] of Object.entries(attempts)) expect(r.error, `${who} ${name}`).not.toBeNull()
    }
    expect((await admin.from("roadmaps").select("id").eq("name", "Planted")).data).toEqual([])
    expect((await admin.from("roadmap_milestones").select("id").eq("roadmap_id", mine.roadmapId)).data).toHaveLength(1)
    expect((await admin.from("roadmap_tasks").select("id").eq("milestone_id", mine.milestoneId)).data).toHaveLength(1)
  })

  it("gets not_found when showing the owner's roadmap on their own Today", async () => {
    expect((await outsider.client.rpc("set_today_roadmap", { p_id: mine.roadmapId })).error?.message).toBe("not_found")
    expect((await admin.from("roadmaps").select("show_on_today").eq("id", mine.roadmapId).single()).data).toEqual({ show_on_today: false })
  })
})

describe("import_roadmap", () => {
  it("creates the roadmap, its milestones and tasks in order, with weeks and dates from the offsets", async () => {
    const { data: id, error } = await importAs(owner, SAMPLE)
    expect(error).toBeNull()
    const { data: roadmap } = await owner.client.from("roadmaps").select("name, description, start_date, end_date, time_zone, show_on_today, archived").eq("id", id).single()
    expect(roadmap).toEqual({ name: "Sample plan", description: "A generic two-week sample", start_date: "2030-03-04", end_date: "2030-03-17", time_zone: NY, show_on_today: false, archived: false })
    const { data: milestones } = await owner.client
      .from("roadmap_milestones")
      .select("week, title, notes, position, roadmap_tasks(title, notes, criteria, links, due_date, estimated_minutes, optional, done, position)")
      .eq("roadmap_id", id)
      .order("position")
      .order("position", { referencedTable: "roadmap_tasks" })
    const t = { notes: null, criteria: null, links: [], due_date: null, estimated_minutes: null, optional: false, done: false }
    expect(milestones).toEqual([
      { week: null, title: "Preparation", notes: null, position: 0, roadmap_tasks: [{ ...t, title: "Gather materials", optional: true, position: 0 }] },
      { week: 1, title: "Week one basics", notes: "Start small", position: 1, roadmap_tasks: [
        { ...t, title: "Read the intro", criteria: "Summary written", links: ["https://example.com/intro"], due_date: "2030-03-04", estimated_minutes: 30, position: 0 },
        { ...t, title: "Try one exercise", due_date: "2030-03-06", position: 1 },
      ] },
      { week: 2, title: "Week two practice", notes: null, position: 2, roadmap_tasks: [{ ...t, title: "Repeat daily", notes: "Ten minutes", due_date: "2030-03-13", position: 0 }] },
    ])
  })

  it("keeps nothing when any part is invalid", async () => {
    const withTask = (name: string, extra: object): Doc => ({ ...SAMPLE, name, milestones: [...SAMPLE.milestones, { title: "Extra", notes: null, start_offset: 7, tasks: [task("Fine"), task("Extra", extra)] }] })
    const bad: [Doc, string | null, string | null][] = [
      [withTask("Rollback empty title", { title: "" }), "2030-03-04", NY],
      [withTask("Rollback bad link", { links: ["javascript:x"] }), "2030-03-04", NY],
      [withTask("Rollback offset past end", { day_offset: 14 }), "2030-03-04", NY],
      [withTask("Rollback negative offset", { day_offset: -1 }), "2030-03-04", NY],
      [{ ...SAMPLE, name: "Rollback milestone past end", milestones: [{ ...SAMPLE.milestones[1], start_offset: 14 }] }, "2030-03-04", NY],
      [{ ...SAMPLE, name: "Rollback no milestones", milestones: [] }, "2030-03-04", NY],
      [{ ...SAMPLE, name: "Rollback too many milestones", milestones: Array.from({ length: 105 }, (_, i) => ({ title: `M${i}`, notes: null, start_offset: null, tasks: [] })) }, "2030-03-04", NY],
      [{ ...SAMPLE, name: "Rollback too many tasks", milestones: [{ title: "Big", notes: null, start_offset: null, tasks: Array.from({ length: 1001 }, (_, i) => task(`T${i}`)) }] }, "2030-03-04", NY],
      [{ ...SAMPLE, name: "Rollback zero days", duration_days: 0 }, "2030-03-04", NY],
      [{ ...SAMPLE, name: "Rollback too long", duration_days: 731 }, "2030-03-04", NY],
      [{ ...SAMPLE, name: "Rollback bad zone" }, "2030-03-04", "Not/AZone"],
      [{ ...SAMPLE, name: "Rollback no start" }, null, NY],
    ]
    for (const [doc, start, zone] of bad) {
      expect((await importAs(owner, doc, start, zone)).error?.message, doc.name).toBe("invalid_fields")
      expect((await admin.from("roadmaps").select("id").eq("user_id", owner.id).eq("name", doc.name)).data, doc.name).toEqual([])
    }
  })

  it("refuses the same document twice while the first import is active, and allows it again once that is archived", async () => {
    const doc = { ...SAMPLE, name: "Duplicate sample" }
    const first = (await importAs(owner, doc)).data as string
    expect((await importAs(owner, doc, "2031-01-06")).error?.message).toBe("duplicate_import")
    expect((await admin.from("roadmaps").select("id").eq("user_id", owner.id).eq("name", "Duplicate sample")).data).toHaveLength(1)
    await owner.client.from("roadmaps").update({ archived: true }).eq("id", first)
    expect((await importAs(owner, doc)).error).toBeNull()
  })

  it("is not available to signed-out visitors", async () => {
    const { error } = await anonClient().rpc("import_roadmap", { p_doc: SAMPLE, p_start: "2030-03-04", p_time_zone: NY })
    expect(error?.message).toMatch(/permission denied/)
  })

  it("creates rows owned by the caller only (another user may import the same document)", async () => {
    const { data: id, error } = await importAs(outsider, SAMPLE)
    expect(error).toBeNull()
    const roadmap = (await admin.from("roadmaps").select("user_id").eq("id", id)).data!
    const milestones = (await admin.from("roadmap_milestones").select("id, user_id").eq("roadmap_id", id)).data!
    const tasks = (await admin.from("roadmap_tasks").select("user_id").in("milestone_id", milestones.map((m) => m.id))).data!
    expect([roadmap.length, milestones.length, tasks.length]).toEqual([1, 3, 4])
    expect(new Set([...roadmap, ...milestones, ...tasks].map((r) => r.user_id))).toEqual(new Set([outsider.id]))
    expect((await owner.client.from("roadmaps").select("id").eq("id", id)).data).toEqual([])
  })
})

describe("set_today_roadmap", () => {
  const shown = async (u: TestUser) => (await admin.from("roadmaps").select("id").eq("user_id", u.id).eq("show_on_today", true)).data!.map((r) => r.id)

  it("shows exactly one roadmap, moves the flag, refuses someone else's, and clears on null", async () => {
    const first = (await createOwned(coMember, "Sample A")).roadmapId
    const second = (await createOwned(coMember, "Sample B")).roadmapId
    const theirs = (await createOwned(outsider, "Sample C")).roadmapId

    await rpc(coMember, "set_today_roadmap", { p_id: first })
    expect(await shown(coMember)).toEqual([first])
    await rpc(coMember, "set_today_roadmap", { p_id: second })
    expect(await shown(coMember)).toEqual([second])
    // A direct second flag is refused by the one-per-user index.
    expect((await coMember.client.from("roadmaps").update({ show_on_today: true }).eq("id", first)).error).not.toBeNull()

    await rpc(outsider, "set_today_roadmap", { p_id: theirs })
    expect((await outsider.client.rpc("set_today_roadmap", { p_id: second })).error?.message).toBe("not_found")
    expect(await shown(coMember)).toEqual([second])
    expect(await shown(outsider)).toEqual([theirs]) // the failed call changed nothing for its caller either

    await rpc(coMember, "set_today_roadmap", { p_id: null })
    expect(await shown(coMember)).toEqual([])
    expect((await anonClient().rpc("set_today_roadmap", { p_id: null })).error?.message).toMatch(/permission denied/)
  })
})

type Result = { data: unknown[] | null; error: { message: string } | null }
/** Every row of a roadmap, its milestones and its tasks, read with the admin client (to compare before and after). */
async function fullRows(roadmapId: string) {
  const roadmap = (await admin.from("roadmaps").select("*").eq("id", roadmapId).single()).data
  const milestones = (await admin.from("roadmap_milestones").select("*").eq("roadmap_id", roadmapId).order("id")).data!
  const tasks = (await admin.from("roadmap_tasks").select("*").in("milestone_id", milestones.map((m) => m.id)).order("id")).data
  return { roadmap, milestones, tasks }
}

describe("archived roadmaps are read-only (review R1)", () => {
  it("refuses every change to an archived roadmap and its contents; after unarchiving the same writes succeed", async () => {
    const { roadmapId, milestoneId, taskId } = await createOwned(owner, "Archived sample")
    const c = owner.client
    // Each write, as the owner, straight to the tables (what a hidden button can't stop). Deletes come last.
    const writes: [string, () => PromiseLike<Result>][] = [
      ["rename", () => c.from("roadmaps").update({ name: "Renamed" }).eq("id", roadmapId).select("id")],
      ["dates", () => c.from("roadmaps").update({ end_date: "2030-03-17" }).eq("id", roadmapId).select("id")],
      ["show on Today", () => c.from("roadmaps").update({ show_on_today: true }).eq("id", roadmapId).select("id")],
      ["add milestone", () => c.from("roadmap_milestones").insert({ roadmap_id: roadmapId, week: 1, title: "Added" }).select("id")],
      ["edit milestone", () => c.from("roadmap_milestones").update({ title: "Edited" }).eq("id", milestoneId).select("id")],
      ["add task", () => c.from("roadmap_tasks").insert({ milestone_id: milestoneId, title: "Added" }).select("id")],
      ["tick task", () => c.from("roadmap_tasks").update({ done: true }).eq("id", taskId).select("id")],
      ["reschedule task", () => c.from("roadmap_tasks").update({ due_date: "2030-03-06" }).eq("id", taskId).select("id")],
      ["delete task", () => c.from("roadmap_tasks").delete().eq("id", taskId).select("id")],
      ["delete milestone", () => c.from("roadmap_milestones").delete().eq("id", milestoneId).select("id")],
    ]
    expect((await c.from("roadmaps").update({ archived: true }).eq("id", roadmapId)).error).toBeNull()
    const before = await fullRows(roadmapId)
    for (const [name, write] of writes) expect((await write()).error?.message, name).toBe("archived")
    expect(await fullRows(roadmapId)).toEqual(before)

    // Unarchiving is allowed only on its own.
    expect((await c.from("roadmaps").update({ archived: false, name: "Sneaky rename" }).eq("id", roadmapId)).error?.message).toBe("archived")
    expect(await fullRows(roadmapId)).toEqual(before)
    expect((await c.from("roadmaps").update({ archived: false }).eq("id", roadmapId).select("id")).data).toHaveLength(1)

    await rpc(owner, "set_today_roadmap", { p_id: null }) // so "show on Today" can't collide with another shown roadmap
    for (const [name, write] of writes) {
      const { data, error } = await write()
      expect(error, name).toBeNull()
      expect(data, name).toHaveLength(1)
    }
    await rpc(owner, "set_today_roadmap", { p_id: null })
  })

  it("lets the owner delete an archived roadmap, with its milestones and tasks", async () => {
    const { roadmapId, milestoneId } = await createOwned(owner, "Archived delete sample")
    expect((await owner.client.from("roadmaps").update({ archived: true }).eq("id", roadmapId)).error).toBeNull()
    expect((await owner.client.from("roadmaps").delete().eq("id", roadmapId).select("id")).data).toHaveLength(1)
    expect((await admin.from("roadmap_milestones").select("id").eq("roadmap_id", roadmapId)).data).toEqual([])
    expect((await admin.from("roadmap_tasks").select("id").eq("milestone_id", milestoneId)).data).toEqual([])
  })
})

describe("a roadmap's dates always contain its milestones and tasks (review R2)", () => {
  /** 2030-03-04..2030-03-31 is four weeks: week 1 has a task due 03-05; week 4 has only an undated task. */
  async function fourWeeks(name: string) {
    const c = owner.client
    const roadmap = (await c.from("roadmaps").insert({ name, start_date: "2030-03-04", end_date: "2030-03-31" }).select("id").single()).data!
    const first = (await c.from("roadmap_milestones").insert({ roadmap_id: roadmap.id, week: 1, title: "Week one" }).select("id").single()).data!
    const fourth = (await c.from("roadmap_milestones").insert({ roadmap_id: roadmap.id, week: 4, title: "Week four" }).select("id").single()).data!
    const tasks = (await c.from("roadmap_tasks").insert([
      { milestone_id: first.id, title: "Early task", due_date: "2030-03-05" },
      { milestone_id: fourth.id, title: "Undated task" },
    ]).select("id")).data!
    expect(tasks).toHaveLength(2)
    return { roadmapId: roadmap.id as string, firstId: first.id as string, fourthId: fourth.id as string }
  }
  const setRoadmap = (id: string, values: object) => owner.client.from("roadmaps").update(values).eq("id", id).select("id")

  it("refuses a date change that strands a milestone or a task, and changes nothing at all", async () => {
    const { roadmapId } = await fourWeeks("Range sample")
    const before = await fullRows(roadmapId)
    // Seven days leave the week-4 milestone outside (its only task is undated, so the week check alone refuses it).
    expect((await setRoadmap(roadmapId, { end_date: "2030-03-10" })).error?.message).toBe("range_conflict")
    // The other fields of the same update are not kept either.
    expect((await setRoadmap(roadmapId, { name: "Half saved?", end_date: "2030-03-10" })).error?.message).toBe("range_conflict")
    // A start after the early task's due date leaves the task outside (still four weeks, so only the task check refuses it).
    expect((await setRoadmap(roadmapId, { start_date: "2030-03-06" })).error?.message).toBe("range_conflict")
    expect(await fullRows(roadmapId)).toEqual(before)
  })

  it("allows a date change that keeps everything inside", async () => {
    const { roadmapId } = await fourWeeks("Range extend sample")
    expect((await setRoadmap(roadmapId, { end_date: "2030-04-14" })).data).toHaveLength(1)
    expect((await setRoadmap(roadmapId, { start_date: "2030-03-05", end_date: "2030-03-26" })).data).toHaveLength(1) // still four weeks; 03-05 is the first day
  })

  it("refuses a milestone week after the last week and a task due outside the dates", async () => {
    const { roadmapId, firstId, fourthId } = await fourWeeks("Range child sample")
    const c = owner.client
    const refused = [
      c.from("roadmap_milestones").insert({ roadmap_id: roadmapId, week: 5, title: "Too late" }),
      c.from("roadmap_milestones").update({ week: 5 }).eq("id", fourthId),
      c.from("roadmap_tasks").insert({ milestone_id: firstId, title: "Too early", due_date: "2030-03-03" }),
      c.from("roadmap_tasks").insert({ milestone_id: firstId, title: "Too late", due_date: "2030-04-01" }),
      c.from("roadmap_tasks").update({ due_date: "2030-04-01" }).eq("milestone_id", firstId),
    ]
    for (const r of await Promise.all(refused)) expect(r.error?.message).toBe("range_conflict")
    const edges = [
      c.from("roadmap_milestones").insert({ roadmap_id: roadmapId, week: 4, title: "Last week" }),
      c.from("roadmap_tasks").insert({ milestone_id: firstId, title: "First day", due_date: "2030-03-04" }),
      c.from("roadmap_tasks").insert({ milestone_id: firstId, title: "Last day", due_date: "2030-03-31" }),
    ]
    for (const r of await Promise.all(edges)) expect(r.error).toBeNull()
  })

  it("accepts every row an import creates, up to the last day", async () => {
    const doc = { ...SAMPLE, name: "Range import sample", milestones: [...SAMPLE.milestones, { title: "Last day", notes: null, start_offset: 13, tasks: [task("Wrap up", { day_offset: 13 })] }] }
    const { data: id, error } = await importAs(owner, doc)
    expect(error).toBeNull()
    const outside = psql(`select count(*) from public.roadmaps r join public.roadmap_milestones m on m.roadmap_id = r.id
      left join public.roadmap_tasks t on t.milestone_id = m.id
      where r.id = '${id}' and (m.week > (r.end_date - r.start_date) / 7 + 1 or t.due_date not between r.start_date and r.end_date)`)
    expect(outside).toEqual(["0"])
    expect((await admin.from("roadmap_milestones").select("week").eq("roadmap_id", id).order("position")).data!.map((m) => m.week)).toEqual([null, 1, 2, 2])
  })
})

describe("no scoring (AC8)", () => {
  // Every scoring or squad-visible table, counted for this squad's members and challenge.
  const scoringCounts = () => {
    const users = [owner, coMember, squadAdmin].map((u) => `'${u.id}'`).join(", ")
    return psql(`select json_build_object(
      'point_ledger', (select count(*) from public.point_ledger where user_id in (${users})),
      'submissions', (select count(*) from public.submissions where user_id in (${users})),
      'daily_tasks', (select count(*) from public.daily_tasks where user_id in (${users})),
      'daily_results', (select count(*) from public.daily_results where user_id in (${users})),
      'day_closures', (select count(*) from private.day_closures where challenge_id = '${challengeId}'),
      'activity_events', (select count(*) from public.activity_events where group_id = '${groupId}' or actor_id in (${users})),
      'notifications', (select count(*) from public.notifications where recipient_id in (${users})),
      'milestone_checkins', (select count(*) from public.milestone_checkins where user_id in (${users})),
      'proof_photos', (select count(*) from public.proof_photos where user_id in (${users})),
      'upload_intents', (select count(*) from public.upload_intents where user_id in (${users})),
      'commitments', (select count(*) from public.commitments where user_id in (${users})),
      'group_members', (select count(*) from public.group_members where group_id = '${groupId}')
    )`)[0]
  }

  it("has only the archive and date-range guard triggers on the roadmap tables, and nobody can call them directly", () => {
    const triggers = psql(
      `select tgname || ' ' || tgfoid::regprocedure from pg_trigger where not tgisinternal
       and tgrelid in ('public.roadmaps'::regclass, 'public.roadmap_milestones'::regclass, 'public.roadmap_tasks'::regclass)`
    ).sort()
    expect(triggers).toEqual([
      "roadmap_milestones_guard private.roadmap_milestones_guard()",
      "roadmap_tasks_guard private.roadmap_tasks_guard()",
      "roadmaps_guard private.roadmaps_guard()",
    ])
    const callable = psql(
      `select r || ' ' || f from unnest(array['anon', 'authenticated']) r,
       unnest(array['private.roadmaps_guard()', 'private.roadmap_milestones_guard()', 'private.roadmap_tasks_guard()']) f
       where has_function_privilege(r, f, 'execute')`
    )
    expect(callable).toEqual([])
  })

  it("leaves XP, results, the feed and notifications untouched through create, import, tick, reschedule, archive, show on Today and delete", async () => {
    const before = scoringCounts()
    expect(JSON.parse(before).daily_tasks).toBeGreaterThan(0) // the owner really is an active participant

    const created = await createOwned(owner, "No scoring sample")
    const imported = (await rpc(owner, "import_roadmap", { p_doc: { ...SAMPLE, name: "No scoring import" }, p_start: "2030-03-04", p_time_zone: NY })) as string
    const ok = async (p: PromiseLike<{ error: unknown }>) => expect((await p).error).toBeNull()
    await ok(owner.client.from("roadmap_tasks").update({ done: true }).eq("id", created.taskId))
    await ok(owner.client.from("roadmap_tasks").update({ done: false }).eq("id", created.taskId))
    await ok(owner.client.from("roadmap_tasks").update({ due_date: "2030-03-09" }).eq("id", created.taskId))
    await rpc(owner, "set_today_roadmap", { p_id: imported })
    await rpc(owner, "set_today_roadmap", { p_id: null })
    await ok(owner.client.from("roadmaps").update({ archived: true }).eq("id", imported))
    await ok(owner.client.from("roadmaps").delete().in("id", [created.roadmapId, imported]))

    expect(scoringCounts()).toEqual(before)
  })
})

describe("select_roadmap_starter", () => {
  const starter = { ...SAMPLE, name: "Starter for concurrent selection" }
  const select = (client: SupabaseClient, doc = starter, start = "2030-03-04", zone = NY) =>
    client.rpc("select_roadmap_starter", { p_doc: doc, p_start: start, p_time_zone: zone })

  it("reuses one owner-only copy across concurrent sessions and preserves an edited copy on retry", async () => {
    const second = await freshSession(owner)
    const previous = (await createOwned(owner, "Previous Today roadmap")).roadmapId
    await rpc(owner, "set_today_roadmap", { p_id: previous })

    const results = await Promise.all([select(owner.client), select(second)])
    results.forEach((result) => expect(result.error).toBeNull())
    const id = results[0].data as string
    expect(id).toEqual(expect.any(String))
    expect(results[1].data).toBe(id)

    const { data: active } = await owner.client.from("roadmaps").select("id, start_date, show_on_today").eq("name", starter.name)
    expect(active).toEqual([{ id, start_date: "2030-03-04", show_on_today: true }])
    expect((await owner.client.from("roadmaps").select("id").eq("show_on_today", true)).data).toEqual([{ id }])
    expect((await outsider.client.from("roadmaps").select("id").eq("id", id)).data).toEqual([])

    const before = await fullRows(id)
    const task = before.tasks![0]
    expect((await owner.client.from("roadmap_tasks").update({ done: true, notes: "My progress" }).eq("id", task.id)).error).toBeNull()
    const edited = await fullRows(id)
    expect((await select(second, starter, "2030-03-11")).data).toBe(id)
    expect(await fullRows(id)).toEqual(edited)

    const outsiderCopy = await select(outsider.client)
    expect(outsiderCopy.error).toBeNull()
    expect(outsiderCopy.data).not.toBe(id)
    expect((await owner.client.from("roadmaps").select("id").eq("id", outsiderCopy.data)).data).toEqual([])
  })

  it("preserves the current pin and discards partial rows when a starter is invalid", async () => {
    const current = (await createOwned(coMember, "Current Today roadmap")).roadmapId
    await rpc(coMember, "set_today_roadmap", { p_id: current })
    const invalid = {
      ...starter,
      name: "Invalid starter",
      milestones: [...starter.milestones, { title: "", notes: null, start_offset: 7, tasks: [] }],
    }

    expect((await select(coMember.client, invalid)).error?.message).toBe("invalid_fields")
    expect((await coMember.client.from("roadmaps").select("id").eq("name", invalid.name)).data).toEqual([])
    expect((await coMember.client.from("roadmaps").select("id").eq("show_on_today", true)).data).toEqual([{ id: current }])
    expect((await select(anonClient())).error).not.toBeNull()
  })
})

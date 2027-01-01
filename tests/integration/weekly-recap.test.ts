import { beforeAll, describe, expect, it } from "vitest"

import { getRecapRow, getWeeklyRecap } from "@/features/recap/queries"
import { presetTargets } from "@/lib/challenge/presets"

import { awayFromClosingJob, seedHistory, type HistoryPerson } from "../support/history"
import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/** T-109: one week's recap, for active members only, after the week has ended. Totals only. */
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

/** A squad with a past. The first person is the admin. */
async function squad(people: (Omit<HistoryPerson, "id"> & { user: TestUser; name: string })[], yesterdayOpen = false) {
  const [{ user: lead }] = people
  for (const { user, name } of people) await admin.from("profiles").update({ handle: name }).eq("user_id", user.id)
  const groupId = await rpc(lead, "create_group", { p_name: "Recap squad" })
  const today = psql("select (now() at time zone 'America/New_York')::date")[0]
  const challengeId: string = await rpc(lead, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
  await rpc(lead, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await rpc(lead, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
  const { data } = await lead.client.from("commitments").select("id").eq("challenge_id", challengeId).single()
  await rpc(lead, "approve_commitments", { p_commitment_id: data!.id })
  seedHistory({ challengeId, adminId: lead.id, people: people.map(({ user, done, shares }) => ({ id: user.id, done, shares })), yesterdayOpen })
  return { groupId, challengeId }
}
const recapFor = (u: TestUser, challengeId: string, week: number) => getWeeklyRecap(u.client, challengeId, u.id, week)
const refusal = async (u: TestUser | null, challengeId: string, week: number | null) =>
  (await (u?.client ?? anonClient()).rpc("get_weekly_recap", { p_challenge_id: challengeId, p_week: week })).error?.message
/** The feed event and the photo of one person's task on one day. */
async function photoOf(challengeId: string, user: TestUser, day: number, slot = "workout") {
  const { data: task } = await admin.from("daily_tasks").select("id").eq("challenge_id", challengeId).eq("user_id", user.id).eq("day_index", day).eq("slot_id", slot).single()
  const { data: event } = await admin.from("activity_events").select("id").eq("event_key", `task_completed:${task!.id}`).single()
  return { eventId: event!.id as string, path: `challenge/${challengeId}/user/${user.id}/${task!.id}.jpg` }
}
const react = (user: TestUser, eventId: string) => rpc(user, "set_feed_reaction", { p_event_id: eventId, p_reaction: "fire" })

let ana: TestUser, ben: TestUser, cleo: TestUser, dev: TestUser, outsider: TestUser
let main: { groupId: string; challengeId: string }

beforeAll(async () => {
  ;[ana, ben, cleo, dev, outsider] = await Promise.all(["recap-ana", "recap-ben", "recap-cleo", "recap-dev", "recap-outsider"].map(signedInUser))
  // Nine past days, so week 1 is over and today is day 10. Cleo joined on day 6.
  main = await squad([
    { user: ana, name: "Ana", done: [8, 8, 8, 8, 8, 8, 0, 8, 8, 0] },
    { user: ben, name: "Ben", done: [8, 8, 8, 8, 8, 8, 0, 0, 0, 0] },
    { user: cleo, name: "Cleo", done: [8, 3, 0, 0, 0] },
    { user: dev, name: "Dev", done: [1, 1, 1, 1, 1, 1, 1, 0, 0, 0], shares: false },
  ])
})

describe("weekly recap totals", () => {
  it("adds up the squad, counts a late joiner's own days only, and shares first place on a tie", async () => {
    const recap = (await recapFor(ana, main.challengeId, 1))!
    expect(recap).toMatchObject({ week: 1, firstDay: 1, lastDay: 7, status: "final" })
    // Ana, Ben and Dev have seven days each, Cleo two (days 6 and 7): 23 days of 8 tasks.
    expect([recap.perfectDays, recap.possibleDays]).toEqual([6 + 6 + 1, 23])
    expect([recap.tasksDone, recap.tasksPossible]).toEqual([48 + 48 + 11 + 7, 23 * 8])
    expect(recap.first).toEqual([{ userId: ana.id, name: "Ana" }, { userId: ben.id, name: "Ben" }])
    expect(recap.mine).toEqual({ perfectDays: 6, tasksDone: 48 })
    expect((await recapFor(cleo, main.challengeId, 1))!.mine).toEqual({ perfectDays: 1, tasksDone: 11 })
  })

  it("names nobody but first place, and says nothing about misses, gaps or anyone's XP", async () => {
    const raw = await rpc(cleo, "get_weekly_recap", { p_challenge_id: main.challengeId, p_week: 1 })
    expect(Object.keys(raw).sort()).toEqual(["first", "first_day", "last_day", "mine", "perfect_days", "photo", "possible_days", "status", "tasks_done", "tasks_possible", "week"])
    expect(JSON.stringify(raw)).not.toContain(dev.id) // last place, and he keeps his photos private
    expect(JSON.stringify(raw)).not.toMatch(/xp|missed|rank/i)
  })

  it("covers five days in week 11, is provisional until the last day is final, then final", async () => {
    const user = await signedInUser("recap-final-week")
    const { challengeId } = await squad([{ user, name: "Zoe", done: [...Array.from({ length: 73 }, () => 1), 8, 8, 0] }])
    const recap = (await recapFor(user, challengeId, 11))!
    expect(recap).toMatchObject({ firstDay: 71, lastDay: 75, possibleDays: 5, tasksPossible: 40, perfectDays: 2, tasksDone: 1 + 1 + 1 + 8 + 8, status: "provisional" })
    expect(recap.first).toEqual([]) // alone in the squad: nobody to finish ahead of
    psql(`select private.close_due_days(now() + interval '24 hours', '${challengeId}')`)
    expect((await recapFor(user, challengeId, 11))!.status).toBe("final")
  })

  it("has no first place in a week when nobody did anything", async () => {
    const [one, two] = await Promise.all([signedInUser("recap-quiet-1"), signedInUser("recap-quiet-2")])
    const { challengeId } = await squad([{ user: one, name: "One", done: [0, 0, 0, 0, 0, 0, 0, 0] }, { user: two, name: "Two", done: [0, 0, 0, 0, 0, 0, 0, 0] }])
    expect(await recapFor(one, challengeId, 1)).toMatchObject({ tasksDone: 0, perfectDays: 0, first: [], photo: null, mine: { perfectDays: 0, tasksDone: 0 }, status: "provisional" })
  })
})

/** T-113 (R1): between midnight and the closing job, the week is over but its last day has no results yet. */
describe("a week whose last day isn't closed yet", () => {
  const closeNow = (challengeId: string) => psql(`select private.close_due_days(now(), '${challengeId}')`)
  const xpOf = async (u: TestUser, challengeId: string, week: number) =>
    ((await rpc(u, "get_standings", { p_challenge_id: challengeId, p_week: week })).standings as { user_id: string; xp: number }[]).find((s) => s.user_id === u.id)!.xp

  it("has no recap and no row on Today, instead of 'A quiet week', until the closing job has run", async () => {
    const [one, two] = await Promise.all([signedInUser("recap-open-1"), signedInUser("recap-open-2")])
    await awayFromClosingJob()
    // Both did everything on day 7 and nothing before; a photo of that day already has a reaction.
    const { challengeId } = await squad([{ user: one, name: "One", done: [0, 0, 0, 0, 0, 0, 8, 0] }, { user: two, name: "Two", done: [0, 0, 0, 0, 0, 0, 3, 0] }], true)
    await react(two, (await photoOf(challengeId, one, 7)).eventId)
    expect(await xpOf(one, challengeId, 1)).toBe(100) // the standings already show the day
    expect([await recapFor(one, challengeId, 1), await getRecapRow(one.client, challengeId, one.id, 8)]).toEqual([null, null])

    closeNow(challengeId)
    expect(await recapFor(one, challengeId, 1)).toMatchObject({ perfectDays: 1, possibleDays: 14, tasksDone: 11, first: [{ name: "One" }], mine: { perfectDays: 1, tasksDone: 8 }, photo: { day: 7 } })
    expect(await getRecapRow(one.client, challengeId, one.id, 8)).toMatchObject({ week: 1, photo: { day: 7, reactions: 1 } })
  })

  it("holds for the last week too, after day 75", async () => {
    const user = await signedInUser("recap-open-75")
    await awayFromClosingJob()
    const { challengeId } = await squad([{ user, name: "Zoe", done: [...Array.from({ length: 74 }, () => 1), 8, 0] }], true)
    expect(await xpOf(user, challengeId, 11)).toBe(4 * 20 + 100)
    expect(await recapFor(user, challengeId, 11)).toBeNull()
    expect(await recapFor(user, challengeId, 10)).toMatchObject({ tasksDone: 7 }) // weeks that are closed keep theirs
    closeNow(challengeId)
    expect(await recapFor(user, challengeId, 11)).toMatchObject({ possibleDays: 5, perfectDays: 1, tasksDone: 12 })
  })
})

describe("weekly recap access", () => {
  it("refuses outsiders, signed-out callers, and weeks that aren't over", async () => {
    expect(await refusal(outsider, main.challengeId, 1)).toBe("forbidden")
    expect(await refusal(null, main.challengeId, 1)).toBeTruthy()
    for (const week of [2, 3, 11, 12, 0, -1, null]) expect(await refusal(ana, main.challengeId, week), `week ${week}`).toBe("invalid_week")
    expect(await recapFor(ana, main.challengeId, 2)).toBeNull()
  })

  it("is executable by signed-in users only", () => {
    expect(psql(`select has_function_privilege('anon', 'public.get_weekly_recap(uuid,integer)', 'EXECUTE'),
                       has_function_privilege('authenticated', 'public.get_weekly_recap(uuid,integer)', 'EXECUTE')`)).toEqual(["f|t"])
  })
})

describe("the week's most reacted photo", () => {
  const photo = async () => (await recapFor(ana, main.challengeId, 1))!.photo

  it("ignores its author's own reaction, gives ties to the earliest, and leaves out other weeks and unshared photos", async () => {
    expect(await photo()).toBeNull() // no reactions at all
    const early = await photoOf(main.challengeId, ben, 2)
    const late = await photoOf(main.challengeId, ana, 4)
    const nextWeek = await photoOf(main.challengeId, ana, 8)
    const hidden = await photoOf(main.challengeId, dev, 3)

    await react(ben, early.eventId)
    expect(await photo()).toBeNull() // only its author's own

    for (const user of [ben, cleo, dev]) await react(user, nextWeek.eventId)
    for (const user of [ana, ben, cleo]) await react(user, hidden.eventId)
    expect(await photo()).toBeNull() // another week's photo, and a private one

    await react(cleo, late.eventId)
    expect(await photo()).toMatchObject({ url: `/api/photo?path=${encodeURIComponent(late.path)}`, name: "Ana", isMe: true, slotId: "workout", day: 4, reactions: 1 })
    await react(cleo, early.eventId)
    expect(await photo()).toMatchObject({ day: 2, reactions: 1 }) // a tie: the earlier photo, Ben's own reaction still not counted
    await react(dev, late.eventId)
    expect(await photo()).toMatchObject({ day: 4, reactions: 2 }) // more beats earlier

    await admin.from("proof_photos").update({ shared: false }).eq("object_path", late.path)
    expect(await photo()).toMatchObject({ day: 2 }) // unshared after the reactions: gone on the next load
  })

  it("changes no XP, results or notifications", async () => {
    const counts = () => psql(`select (select count(*) from public.point_ledger where challenge_id = '${main.challengeId}'),
      (select count(*) from public.daily_results where challenge_id = '${main.challengeId}'),
      (select count(*) from public.notifications n join public.activity_events e on e.id = n.event_id where e.group_id = '${main.groupId}')`)
    const before = counts()
    await recapFor(ana, main.challengeId, 1)
    expect(counts()).toEqual(before)
  })

  it("stops for a removed member, and drops their photo and place", async () => {
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", main.groupId).eq("user_id", ben.id)
    expect(await refusal(ben, main.challengeId, 1)).toBe("forbidden")
    const recap = (await recapFor(ana, main.challengeId, 1))!
    expect(recap.first).toEqual([{ userId: ana.id, name: "Ana" }])
    expect([recap.possibleDays, recap.photo]).toEqual([16, null])
  })
})

import { randomUUID } from "node:crypto"

import { beforeAll, describe, expect, it, vi } from "vitest"

import { getChallengeSummary, type ChallengeSummary } from "@/features/challenge/queries"
import { getJourney } from "@/features/journey/days"
import { getWeekDays } from "@/features/rankings/days"
import { getWeekStandings } from "@/features/rankings/queries"
import { getRecapRow } from "@/features/recap/queries"
import { todayInZone } from "@/lib/challenge/day"
import { presetTargets } from "@/lib/challenge/presets"

import { seedHistory, type HistoryPerson } from "../support/history"
import { admin, anonClient, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-110, lane C: what Ranks and Journey read, and for whom. Each access test also makes the same call with `admin`,
 * which skips row security. That call does return the rows, so the refusals come from the rule and not from an empty
 * test squad.
 */
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}

/** A squad with a past. The first person is the admin. */
async function squad(people: (Omit<HistoryPerson, "id"> & { user: TestUser; name: string })[]) {
  const [{ user: lead }] = people
  for (const { user, name } of people) await admin.from("profiles").update({ handle: name }).eq("user_id", user.id)
  const groupId: string = await rpc(lead, "create_group", { p_name: "Ranks squad" })
  const today = psql("select (now() at time zone 'America/New_York')::date")[0]
  const challengeId: string = await rpc(lead, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
  await rpc(lead, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await rpc(lead, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
  const { data } = await lead.client.from("commitments").select("id").eq("challenge_id", challengeId).single()
  await rpc(lead, "approve_commitments", { p_commitment_id: data!.id })
  seedHistory({ challengeId, adminId: lead.id, people: people.map(({ user, done, shares }) => ({ id: user.id, done, shares })) })
  return { groupId, challenge: (await getChallengeSummary(lead.client, groupId))! }
}

const journeyOf = (client: TestUser["client"], challenge: ChallengeSummary, userId: string) => getJourney(client, { userId, challenge, today: todayInZone(challenge.timezone) })
const pathOf = async (challenge: ChallengeSummary, user: TestUser, day: number, slot: string) => {
  const { data } = await admin.from("daily_tasks").select("id").eq("challenge_id", challenge.id).eq("user_id", user.id).eq("day_index", day).eq("slot_id", slot).single()
  return { taskId: data!.id as string, path: `challenge/${challenge.id}/user/${user.id}/${data!.id}.jpg` }
}

let ana: TestUser, ben: TestUser, cleo: TestUser, outsider: TestUser
let groupId: string, challenge: ChallengeSummary

beforeAll(async () => {
  ;[ana, ben, cleo, outsider] = await Promise.all(["ranks-ana", "ranks-ben", "ranks-cleo", "ranks-outsider"].map(signedInUser))
  // Seven past days, so today is day 8, the first day of week 2. Ben keeps his photos private; Cleo joined on day 6.
  ;({ groupId, challenge } = await squad([
    { user: ana, name: "Ana", done: [8, 8, 3, 0, 8, 8, 8, 8] },
    { user: ben, name: "Ben", done: [8, 1, 8, 8, 0, 2, 8, 1], shares: false },
    { user: cleo, name: "Cleo", done: [8, 5, 0] },
  ]))
})

describe("XP per day in Ranks", () => {
  it("adds up to the total from get_standings for everyone, with a tick per perfect day it counted", async () => {
    for (const week of [1, 2]) {
      const standings = (await getWeekStandings(ben.client, challenge.id, week))!
      const days = await getWeekDays(ben.client, challenge, standings)
      expect(standings.standings).toHaveLength(3)
      for (const s of standings.standings) {
        const cells = days.get(s.userId)!
        expect(cells).toHaveLength(7)
        expect([s.name, week, cells.reduce((sum, d) => sum + d.xp, 0)]).toEqual([s.name, week, s.xp])
        expect([s.name, week, cells.filter((d) => d.perfect).length]).toEqual([s.name, week, s.perfectDays])
      }
    }
  })

  it("shows a late joiner's earlier days as no result, and today as running even with everything done", async () => {
    const [one, two] = await Promise.all([1, 2].map(async (week) => getWeekDays(ana.client, challenge, (await getWeekStandings(ana.client, challenge.id, week))!)))
    expect(one.get(cleo.id)!.map((d) => d.status)).toEqual(["none", "none", "none", "none", "none", "past", "past"])
    expect(two.get(ana.id)![0]).toEqual({ day: 8, xp: 100, status: "today", perfect: false })
    expect(two.get(ana.id)!.slice(1).every((d) => d.status === "upcoming")).toBe(true)
  })

  it("has five days in week 11", async () => {
    const user = await signedInUser("ranks-final-week")
    const last = await squad([{ user, name: "Zoe", done: [...Array.from({ length: 73 }, () => 1), 8, 8, 0] }])
    const standings = (await getWeekStandings(user.client, last.challenge.id, 11))!
    const cells = (await getWeekDays(user.client, last.challenge, standings)).get(user.id)!
    expect(cells.map((d) => [d.day, d.status, d.perfect])).toEqual([[71, "past", false], [72, "past", false], [73, "past", false], [74, "past", true], [75, "past", true]])
    expect(cells.reduce((sum, d) => sum + d.xp, 0)).toBe(standings.standings[0].xp)
  })

  it("gives strangers and signed-out visitors nothing, even when they know every id", async () => {
    const standings = (await getWeekStandings(ana.client, challenge.id, 1))!
    const xpFor = async (client: TestUser["client"]) => [...(await getWeekDays(client, challenge, standings)).values()].flat().reduce((sum, d) => sum + d.xp, 0)
    expect(await xpFor(outsider.client)).toBe(0)
    await expect(xpFor(anonClient())).rejects.toThrow("permission denied")
    expect(await xpFor(admin)).toBeGreaterThan(0) // without row security, the same call returns everyone's XP
  })
})

describe("the member's own Journey", () => {
  it("has their closed days with their own frames and photos, private ones too", async () => {
    const journey = (await journeyOf(ben.client, challenge, ben.id))!
    expect(journey.days).toHaveLength(75)
    expect(journey.days.slice(0, 9).map((d) => d.status)).toEqual(["perfect", "missed", "perfect", "perfect", "missed", "missed", "perfect", "today", "upcoming"])
    // Eight frames per closed day: a squadmate's tasks for the same day would make it more.
    expect(journey.days.map((d) => d.frames.length)).toEqual([...Array(7).fill(8), ...Array(68).fill(0)])
    const { taskId, path } = await pathOf(challenge, ben, 1, "workout")
    expect(journey.days[0].frames[0]).toMatchObject({ taskId, slotId: "workout", done: true, photo: { path, shared: false } })
    expect(journey.days[1].frames.map((f) => f.done)).toEqual([true, ...Array(7).fill(false)])
    expect(JSON.stringify(journey)).not.toContain(ana.id)
  })

  it("leaves check-in photos out of the frames", async () => {
    const { taskId } = await pathOf(challenge, ana, 1, "reading")
    const path = `challenge/${challenge.id}/user/${ana.id}/${randomUUID()}.jpg`
    // The app never links a check-in photo to a task. The grid must refuse it even then.
    const { error } = await admin.from("proof_photos").insert({ object_path: path, kind: "checkin", challenge_id: challenge.id, user_id: ana.id, daily_task_id: taskId, shared: false })
    expect(error).toBeNull()
    expect(JSON.stringify((await journeyOf(ana.client, challenge, ana.id))!.days)).not.toContain(path)
  })

  it("gives a squadmate nothing when they ask with somebody else's id: no results, frames, photos or check-ins", async () => {
    const secret = await pathOf(challenge, ben, 1, "workout")
    const peek = (await journeyOf(ana.client, challenge, ben.id))!
    expect(peek.days.flatMap((d) => d.frames)).toEqual([])
    expect(peek.days.filter((d) => d.status === "perfect" || d.status === "missed")).toEqual([])
    expect([peek.perfectDays, peek.consistency, peek.checkIns]).toEqual([0, null, []])
    expect(JSON.stringify(peek)).not.toContain(secret.path)
    // Without row security, the same call returns Ben's private photo.
    expect(JSON.stringify(await journeyOf(admin, challenge, ben.id))).toContain(secret.path)
  })

  it("gives a stranger nothing", async () => {
    const peek = (await journeyOf(outsider.client, challenge, ana.id))!
    expect(peek.days.flatMap((d) => d.frames)).toEqual([])
    expect(peek.perfectDays).toBe(0)
  })
})

describe("Today's recap row", () => {
  const row = (user: TestUser) => getRecapRow(user.client, challenge.id, user.id, 8)

  it("carries the week's most loved photo while the squad may see it", async () => {
    expect(await row(ben)).toEqual({ week: 1, href: "/rankings?week=1", photo: null })
    const { taskId, path } = await pathOf(challenge, ana, 2, "workout")
    const { data: event } = await admin.from("activity_events").select("id").eq("event_key", `task_completed:${taskId}`).single()
    await rpc(cleo, "set_feed_reaction", { p_event_id: event!.id, p_reaction: "fire" })
    expect((await row(ben))!.photo).toMatchObject({ path, userId: ana.id, name: "Ana", isMe: false, day: 2, reactions: 1 })
    expect((await row(ana))!.photo).toMatchObject({ isMe: true })

    // A stranger who knows the ids gets the bare link, never the photo.
    const logged = vi.spyOn(console, "error").mockImplementation(() => {})
    expect((await row(outsider))!.photo).toBeNull()
    expect(logged).toHaveBeenCalledOnce()
    logged.mockRestore()

    await admin.from("proof_photos").update({ shared: false }).eq("object_path", path)
    expect((await row(ben))!.photo).toBeNull()
  })
})

describe("after leaving the squad", () => {
  it("a removed member reads no friend's XP any more, and disappears from the others' Ranks", async () => {
    const standings = (await getWeekStandings(cleo.client, challenge.id, 1))!
    const xpOf = async (userId: string) => (await getWeekDays(cleo.client, challenge, standings)).get(userId)!.reduce((sum, d) => sum + d.xp, 0)
    expect(await xpOf(ana.id)).toBeGreaterThan(0)
    await admin.from("group_members").update({ status: "removed" }).eq("group_id", groupId).eq("user_id", cleo.id)
    expect(await xpOf(ana.id)).toBe(0)
    const now = (await getWeekStandings(ana.client, challenge.id, 1))!
    expect([...(await getWeekDays(ana.client, challenge, now)).keys()]).not.toContain(cleo.id)
  })
})

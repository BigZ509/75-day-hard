import { beforeAll, describe, expect, it } from "vitest"

import { getSquadFeed } from "@/features/feed/queries"
import { getCurrentSquad } from "@/features/squads/queries"
import { presetTargets } from "@/lib/challenge/presets"
import { describeEvent } from "@/lib/feed/format"

import { seedHistory } from "../support/history"
import { admin, psql, signedInUser, type TestUser } from "./supabase"

/**
 * T-113: "Day closed" says how many had a perfect day and what the viewer missed. What anyone else missed is in the stored
 * event, and must not be in anything the feed returns.
 */
let ana: TestUser, ben: TestUser, cleo: TestUser
let groupId: string
const rpc = async (u: TestUser, fn: string, args: Record<string, unknown>) => {
  const { data, error } = await u.client.rpc(fn, args)
  if (error) throw new Error(`${fn}: ${error.message}`)
  return data
}
const EVERYTHING = ["career", "hydration", "movement", "nutrition", "personal_growth", "reading", "reflection", "workout"]

async function feedOf(user: TestUser) {
  const squad = (await getCurrentSquad(user.client, user.id))!
  return (await getSquadFeed(user.client, squad, user.id, { limit: 1000, timeZone: "America/New_York" })).events
}
/** The closed days a viewer sees, by day. */
const closedDays = async (user: TestUser) => new Map((await feedOf(user)).filter((e) => e.type === "day_missed").map((e) => [e.payload.day, e]))

beforeAll(async () => {
  ;[ana, ben, cleo] = await Promise.all(["closed-ana", "closed-ben", "closed-cleo"].map(signedInUser))
  await Promise.all([[ana, "Ana"], [ben, "Ben"], [cleo, "Cleo"]].map(([user, handle]) => admin.from("profiles").update({ handle: handle as string }).eq("user_id", (user as TestUser).id)))
  groupId = await rpc(ana, "create_group", { p_name: "Closing squad" })
  const today = psql("select (now() at time zone 'America/New_York')::date")[0]
  const challengeId: string = await rpc(ana, "configure_challenge", { p_group_id: groupId, p_start_date: today, p_timezone: "America/New_York" })
  await rpc(ana, "accept_rules", { p_challenge_id: challengeId, p_version: 1 })
  await rpc(ana, "propose_commitments", { p_challenge_id: challengeId, p_preset: "student", p_targets: presetTargets("student") })
  const { data } = await ana.client.from("commitments").select("id").eq("challenge_id", challengeId).single()
  await rpc(ana, "approve_commitments", { p_commitment_id: data!.id })
  // Day 1: two of three perfect, Cleo missed two. Day 2: nobody. Day 3: everybody.
  seedHistory({ challengeId, adminId: ana.id, people: [{ id: ana.id, done: [8, 7, 8, 0] }, { id: ben.id, done: [8, 0, 8, 0] }, { id: cleo.id, done: [6, 5, 8, 0] }] })
})

describe("a closed day in the feed", () => {
  it("counts the perfect days, and lists the viewer's own misses to them only", async () => {
    const [forAna, forBen, forCleo] = [await closedDays(ana), await closedDays(ben), await closedDays(cleo)]
    expect([forAna, forBen, forCleo].map((days) => days.get(1)!.closed)).toEqual([
      { perfect: 2, members: 3, mySlots: [] },
      { perfect: 2, members: 3, mySlots: [] },
      { perfect: 2, members: 3, mySlots: ["career", "personal_growth"] },
    ])
    expect([forAna, forBen, forCleo].map((days) => days.get(2)!.closed)).toEqual([
      { perfect: 0, members: 3, mySlots: ["personal_growth"] },
      { perfect: 0, members: 3, mySlots: EVERYTHING },
      { perfect: 0, members: 3, mySlots: ["career", "personal_growth", "reflection"] },
    ])
    expect(forAna.has(3)).toBe(false) // nobody missed anything, so there is no such event
    expect(describeEvent(forAna.get(1)!)).toEqual({ text: "Day 1 closed", detail: "2 of 3 had a perfect day" })
  })

  it("returns nothing about what anyone else missed, though the stored event has it", async () => {
    const stored = (await admin.from("activity_events").select("payload").eq("group_id", groupId).eq("type", "day_missed").eq("payload->>day", "1").single()).data!.payload
    expect(stored).toEqual({ day: 1, members: [{ user_id: cleo.id, slots: ["career", "personal_growth"] }] }) // unchanged
    for (const viewer of [ana, ben]) {
      const day1 = JSON.stringify((await closedDays(viewer)).get(1))
      expect(day1).not.toContain(cleo.id)
      expect(day1).not.toMatch(/Cleo|career|personal_growth|"members":\[/)
    }
    const day2 = JSON.stringify((await closedDays(cleo)).get(2))
    for (const other of [ana.id, ben.id, "Ana", "Ben", "workout"]) expect(day2).not.toContain(other)
  })
})

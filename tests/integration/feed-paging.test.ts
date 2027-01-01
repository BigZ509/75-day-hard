import { randomUUID } from "node:crypto"

import { beforeAll, describe, expect, it } from "vitest"

import { FEED_STEP, getSquadFeed } from "@/features/feed/queries"
import type { Squad } from "@/features/squads/queries"
import { howFar, olderHref } from "@/lib/feed/group"

import { admin, psql, signedInUser, type TestUser } from "./supabase"

/** T-107: the feed reads back in whole days, without gaps or repeats, also when many events share one instant. */
let member: TestUser, outsider: TestUser
let squad: Squad
const PER_DAY = 45
const DAYS = 12

beforeAll(async () => {
  ;[member, outsider] = await Promise.all(["paging-member", "paging-outsider"].map(signedInUser))
  const { data: id, error } = await member.client.rpc("create_group", { p_name: "Paging squad" })
  if (error) throw error
  squad = { id, name: "Paging squad", myRole: "admin", members: [{ userId: member.id, handle: "Ana", role: "admin" }] }
  // Groups of five events share a timestamp, as a closing's do; 540 events cross the 200-row read twice.
  const rows = Array.from({ length: PER_DAY * DAYS }, (_, i) => ({
    group_id: id,
    actor_id: member.id,
    type: "task_completed",
    event_key: `paging:${randomUUID()}`,
    payload: { slot_id: "reading", xp: 10, n: i },
    created_at: new Date(Date.UTC(2026, 9, 30 - Math.floor(i / PER_DAY), 18, 0, 0) - Math.floor((i % PER_DAY) / 5) * 60_000).toISOString(),
  }))
  const inserted = await admin.from("activity_events").insert(rows)
  if (inserted.error) throw inserted.error
})

const read = (limit: number, user = member) => getSquadFeed(user.client, squad, user.id, { limit, timeZone: "UTC" })
const numbers = (events: { payload: Record<string, unknown> }[]) => events.flatMap((e) => ("n" in e.payload ? [Number(e.payload.n)] : [])).sort((a, b) => a - b)

describe("feed paging", () => {
  it("rounds up to whole days, and every longer read contains the shorter one unchanged", async () => {
    const [first, second] = [await read(60), await read(120)]
    expect([first.events.length, first.hasMore]).toEqual([1 + PER_DAY * 2, true]) // 1: "started the squad", today
    expect([second.events.length, second.hasMore]).toEqual([1 + PER_DAY * 3, true])
    expect(second.events.slice(0, first.events.length).map((e) => e.id)).toEqual(first.events.map((e) => e.id))
  })

  it("reaches the end with each event exactly once, across several database reads", async () => {
    const all = await read(10_000)
    expect(all.hasMore).toBe(false)
    expect(numbers(all.events)).toEqual(Array.from({ length: PER_DAY * DAYS }, (_, i) => i))
  })

  it("shows an outsider nothing", async () => {
    expect(await read(60, outsider)).toEqual({ events: [], hasMore: false })
  })
})

/** What the Friends page does with an address: read that far, and link to the next step. */
async function openFeed(of: Squad, href: string) {
  const params = Object.fromEntries(new URL(href, "http://app").searchParams)
  const { events, hasMore } = await getSquadFeed(member.client, of, member.id, { ...howFar(params, FEED_STEP), timeZone: "UTC" })
  return { ids: events.map((e) => e.id), next: hasMore ? olderHref("/friends", events.at(-1)!.createdAt) : null }
}
/** A squad with activity on `days` days; `perDay` is SQL for how many events day d (0 is the newest) has. */
async function squadWith(name: string, days: number, perDay: string): Promise<Squad> {
  const { data: id, error } = await member.client.rpc("create_group", { p_name: name })
  if (error) throw error
  psql(`insert into public.activity_events (group_id, actor_id, type, payload, event_key, created_at)
        select '${id}', '${member.id}', 'task_completed', '{"slot_id": "reading", "xp": 10}', 'paging:' || gen_random_uuid(),
               timestamptz '2026-10-30 18:00:00.123456+00' - make_interval(days => d, secs => n / 3)
        from generate_series(0, ${days - 1}) d, generate_series(1, ${perDay}) n`)
  return { id, name, myRole: "admin", members: [{ userId: member.id, handle: "Ana", role: "admin" }] }
}

/** T-113 (R2, R3): "Show older" continues from what was shown, so a tap never shows the same again or starts over. */
describe("following 'Show older activity'", () => {
  it("shows something older on every tap, also after a day with more events than one step", async () => {
    const busy = await squadWith("Busy day squad", 4, "case when d = 0 then 125 else 30 end")
    let page = await openFeed(busy, "/friends")
    expect(page.ids).toHaveLength(1 + 125) // "started the squad" is today, then the whole busy day
    const lengths = [page.ids.length]
    while (page.next) {
      const older = await openFeed(busy, page.next)
      expect(older.ids.slice(0, page.ids.length)).toEqual(page.ids) // everything that was there, plus
      expect(older.ids.length).toBeGreaterThan(page.ids.length)
      lengths.push(older.ids.length)
      page = older
    }
    expect(lengths).toEqual([126, 186, 216])
  })

  it("keeps going where new activity arrived in between", async () => {
    const live = await squadWith("Live squad", 4, "45")
    const first = await openFeed(live, "/friends")
    psql(`insert into public.activity_events (group_id, actor_id, type, payload, event_key) select '${live.id}', '${member.id}', 'task_completed', '{}', 'paging:' || gen_random_uuid() from generate_series(1, 70)`)
    const older = await openFeed(live, first.next!)
    expect(older.ids).toEqual(expect.arrayContaining(first.ids))
    expect(older.ids.length).toBeGreaterThan(70 + first.ids.length)
  })

  it("reaches the first event of a big squad, past the hundredth step, from a link that was shared earlier", async () => {
    const big = await squadWith("Big squad", 70, "90") // 6,300 events and "started the squad"
    let page = await openFeed(big, "/friends?older=99") // the last address the old links could reach: 6,000 events
    expect(page.ids.length).toBeGreaterThanOrEqual(6000)
    let taps = 0
    while (page.next) {
      const older = await openFeed(big, page.next)
      expect(older.ids.length).toBeGreaterThan(page.ids.length)
      page = older
      taps += 1
    }
    expect([page.ids.length, new Set(page.ids).size, taps > 1]).toEqual([6301, 6301, true])
  }, 120_000)
})

import { describe, expect, it } from "vitest"

import type { ChallengeContext } from "@/features/challenge/queries"
import { getTodayData } from "@/features/today/queries"

/**
 * Today's numbers come from one database answer (today_snapshot) and failed reads are errors, never zero progress
 * (reviews T-102 R4 and final R1). Uses a stand-in Supabase client that records the filters it receives.
 */
type Result = { data: unknown; error: unknown }

function query(result: Result, calls: string[], table: string) {
  const q: Record<string, unknown> = {}
  for (const method of ["select", "in", "order"]) q[method] = () => q
  q.eq = (column: string, value: unknown) => {
    calls.push(`${table}.${column}=${value}`)
    return q
  }
  q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject)
  return q
}

const task = (day: number) => ({ id: `t${day}`, slot_id: "reading", track: "shared", xp: 10, evidence: ["book_title"], target: "x", minutes: null, locked_reason: null, status: "completed", day_index: day })

function client(opts: { failing?: string; day?: number; ledger?: unknown[]; results?: unknown[]; goals?: unknown[] } = {}) {
  const calls: string[] = []
  const day = opts.day ?? 1
  const tables: Record<string, unknown[]> = { commitments: opts.goals ?? [], point_ledger: opts.ledger ?? [], daily_tasks: [], daily_results: opts.results ?? [] }
  return {
    calls,
    rpc: async () => ({ data: { day, today: "2026-12-19", tasks: day >= 1 && day <= 75 ? [task(day)] : [] }, error: null }),
    from: (table: string) =>
      query(table === opts.failing ? { data: null, error: { message: "network down" } } : { data: tables[table] ?? [], error: null }, calls, table),
  }
}

// The page's own idea of today: day 7 (Dec 18 for a Dec 12 start).
const ctx = {
  userId: "u1",
  squad: { id: "g1", name: "S", myRole: "member", members: [{ userId: "u1", handle: "Me", role: "member" }, { userId: "u2", handle: "Bo", role: "member" }] },
  challenge: { id: "c1", startDate: "2026-12-12", timezone: "America/New_York", rulesVersion: 1 },
  rules: { version: 1, status: "proposed", slots: [] },
  today: "2026-12-18",
  acceptedRules: true,
  myApproved: null,
  myPending: null,
  pending: [],
} as unknown as ChallengeContext

describe("getTodayData", () => {
  it("throws when the XP ledger can't be read, instead of reporting 0 XP", async () => {
    await expect(getTodayData(client({ failing: "point_ledger" }) as never, ctx)).rejects.toThrow("network down")
  })

  it("throws when the checklist reads fail too", async () => {
    await expect(getTodayData(client({ failing: "daily_tasks" }) as never, ctx)).rejects.toThrow("network down")
  })

  it("uses the database's day for everything when a request crosses midnight (final review R1)", async () => {
    const fake = client({ day: 8, ledger: [{ day_index: 7, amount: 40 }, { day_index: 8, amount: 10 }] })
    const data = await getTodayData(fake as never, ctx)
    expect(data).toMatchObject({ phase: "active", day: 8, xpToday: 10, xpWeek: 10, xpTotal: 50 }) // day 8 starts week 2
    expect(data!.tasks.map((t) => t.id)).toEqual(["t8"])
    expect(fake.calls).toContain("daily_tasks.day_index=8") // friends' progress for the same day
  })

  it("shows the challenge as finished as soon as the database says day 76", async () => {
    expect(await getTodayData(client({ day: 76 }) as never, { ...ctx, today: "2027-02-24" } as ChallengeContext)).toMatchObject({ phase: "finished", tasks: [] })
  })

  it("throws when the member's photos or the squad's goals can't be read (T-110)", async () => {
    await expect(getTodayData(client({ failing: "proof_photos" }) as never, ctx)).rejects.toThrow("network down")
    await expect(getTodayData(client({ failing: "commitments" }) as never, ctx)).rejects.toThrow("network down")
  })

  it("asks for the member's own task photos only, and leaves the roll out for a squad of one (T-110)", async () => {
    const fake = client()
    const data = await getTodayData(fake as never, ctx)
    expect(fake.calls).toEqual(expect.arrayContaining(["proof_photos.user_id=u1", "proof_photos.kind=task"]))
    expect(data!.tasks[0]).toMatchObject({ photo: null, minute: null })
    expect(data!.roll).toBeNull()
  })

  it("counts eight frames per approved member even when the page has a fallback rule set", async () => {
    const fake = client({ goals: [{ user_id: "u1", effective_week: 1 }, { user_id: "u2", effective_week: 1 }] })
    expect((await getTodayData(fake as never, ctx))!.roll).toEqual({ minutes: [], total: 16 })
    expect(fake.calls).toContain("commitments.status=approved")
  })

  it("carries the member's own closed days only, so a late joiner isn't counted down for days before they joined (T-106)", async () => {
    const results = [10, 11, 12].map((day) => ({ day_date: `2026-12-${day + 11}`, done: day === 11 ? 5 : 8, perfect: day !== 11, status: "final" }))
    const fake = client({ day: 13, results })
    const data = await getTodayData(fake as never, ctx)
    expect(data!.closed).toEqual([{ perfect: true, done: 8 }, { perfect: false, done: 5 }, { perfect: true, done: 8 }])
    expect(fake.calls.filter((c) => c.startsWith("daily_results."))).toEqual(["daily_results.challenge_id=c1", "daily_results.user_id=u1"])
  })
})

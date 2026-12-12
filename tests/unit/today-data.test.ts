import { describe, expect, it } from "vitest"

import type { ChallengeContext } from "@/features/challenge/queries"
import { getTodayData } from "@/features/today/queries"

/** A failed read must never be shown as zero progress (review T-102 R4). Uses a stand-in Supabase client. */
function query(result: { data: unknown; error: unknown }) {
  const q: Record<string, unknown> = {}
  for (const method of ["select", "eq", "in", "order"]) q[method] = () => q
  q.then = (resolve: (v: unknown) => unknown, reject: (e: unknown) => unknown) => Promise.resolve(result).then(resolve, reject)
  return q
}

function client(failing: string | null) {
  return {
    rpc: async () => ({ data: [{ id: "t1", slot_id: "reading", track: "shared", xp: 10, evidence: ["book_title"], target: "x", minutes: null, locked_reason: null, status: "completed" }], error: null }),
    from: (table: string) => query(table === failing ? { data: null, error: { message: "network down" } } : { data: [], error: null }),
  }
}

const ctx = {
  userId: "u1",
  squad: { id: "g1", name: "S", myRole: "member", members: [{ userId: "u1", handle: "Me", role: "member" }] },
  challenge: { id: "c1", startDate: "2026-12-12", timezone: "America/New_York", rulesVersion: 1 },
  rules: { version: 1, status: "proposed", slots: [] },
  today: "2026-12-12",
  acceptedRules: true,
  myApproved: null,
  myPending: null,
  pending: [],
} as unknown as ChallengeContext

describe("getTodayData", () => {
  it("throws when the XP ledger can't be read, instead of reporting 0 XP", async () => {
    await expect(getTodayData(client("point_ledger") as never, ctx)).rejects.toThrow("network down")
  })

  it("throws when the checklist reads fail too", async () => {
    await expect(getTodayData(client("daily_tasks") as never, ctx)).rejects.toThrow("network down")
  })

  it("returns real numbers when every read works", async () => {
    const data = await getTodayData(client(null) as never, ctx)
    expect(data).toMatchObject({ phase: "active", day: 1, xpToday: 0 })
  })
})

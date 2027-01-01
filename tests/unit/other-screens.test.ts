import { describe, expect, it } from "vitest"

import { getMyProfile } from "@/features/auth/queries"
import { getRoadmap, listRoadmaps } from "@/features/roadmaps/queries"
import { DEFAULT_HANDLE } from "@/lib/auth/validation"

/** A database that answers every read with the same result. */
function answering(result: { data: unknown; error: { message: string; code?: string } | null }) {
  const answer = Promise.resolve(result)
  const builder = { select: () => builder, eq: () => builder, order: () => answer, single: () => answer, maybeSingle: () => answer }
  return { from: () => builder } as never
}
const down = answering({ data: null, error: { message: "connection lost", code: "08006" } })

describe("a failed read is an error, never an empty screen (T-110 criterion 49)", () => {
  it("the roadmap list doesn't claim there are no roadmaps", async () => {
    await expect(listRoadmaps(down)).rejects.toThrow("connection lost")
    await expect(listRoadmaps(answering({ data: [], error: null }))).resolves.toEqual([])
  })

  it("one roadmap: a failed read throws, while an unknown or made-up address is not found", async () => {
    await expect(getRoadmap(down, "r1")).rejects.toThrow("connection lost")
    await expect(getRoadmap(answering({ data: null, error: null }), "r1")).resolves.toBeNull()
    await expect(getRoadmap(answering({ data: null, error: { message: "invalid input syntax for type uuid", code: "22P02" } }), "nope")).resolves.toBeNull()
  })

  it("your profile: a failed read doesn't look like a missing name", async () => {
    await expect(getMyProfile(down, "u1")).rejects.toThrow("connection lost")
    await expect(getMyProfile(answering({ data: { handle: DEFAULT_HANDLE }, error: null }), "u1")).resolves.toEqual({ name: "" })
    await expect(getMyProfile(answering({ data: { handle: "Sam" }, error: null }), "u1")).resolves.toEqual({ name: "Sam" })
  })
})

import { beforeEach, describe, expect, it, vi } from "vitest"

/** signOut must never leave a live session behind, even when Supabase's logout endpoint fails (review T-102 R2). */
const calls: string[] = []
let globalSignOutFails = false

vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({
    auth: {
      signOut: async (options?: { scope?: string }) => {
        calls.push(options?.scope ?? "global")
        return { error: options?.scope === "local" || !globalSignOutFails ? null : { status: 503 } }
      },
    },
  }),
}))
vi.mock("next/navigation", () => ({ redirect: (to: string) => calls.push(`redirect:${to}`) }))
vi.mock("next/cache", () => ({ revalidatePath: () => {} }))

const { signOut } = await import("@/features/auth/actions")

beforeEach(() => {
  calls.length = 0
})

describe("signOut", () => {
  it("signs out everywhere, then goes to sign-in", async () => {
    globalSignOutFails = false
    await signOut()
    expect(calls).toEqual(["global", "redirect:/sign-in"])
  })

  it("clears the session on this device when the global sign-out fails", async () => {
    globalSignOutFails = true
    await signOut()
    expect(calls).toEqual(["global", "local", "redirect:/sign-in"])
  })
})

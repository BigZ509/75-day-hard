import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

/**
 * proxy.ts with a stand-in Supabase client that "refreshes" the session: it hands the proxy new cookies plus the
 * cache headers @supabase/ssr sends with them. Checks reviews T-102 R3 (headers kept) and R5 (destinations kept whole).
 */
const session = { user: null as null | { id: string } }
const CACHE_HEADERS = { "Cache-Control": "private, no-store", Expires: "0", Pragma: "no-cache" }

vi.mock("@supabase/ssr", () => ({
  createServerClient: (_url: string, _key: string, options: { cookies: { setAll: (c: unknown[], h: Record<string, string>) => void } }) => ({
    auth: {
      getUser: async () => {
        options.cookies.setAll([{ name: "sb-test-auth-token", value: "refreshed", options: { path: "/" } }], CACHE_HEADERS)
        return { data: { user: session.user } }
      },
    },
  }),
}))

const { proxy } = await import("@/proxy")

beforeEach(() => {
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://127.0.0.1:55321"
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY = "test-publishable-key"
  session.user = null
})

function expectCacheHeadersAndCookie(response: Response) {
  for (const [header, value] of Object.entries(CACHE_HEADERS)) expect(response.headers.get(header), header).toBe(value)
  expect(response.headers.get("set-cookie")).toContain("sb-test-auth-token=refreshed")
}

describe("proxy", () => {
  it("keeps Supabase's no-store headers and the refreshed cookie on a normal response", async () => {
    expectCacheHeadersAndCookie(await proxy(new NextRequest("http://localhost/playground")))
  })

  it("keeps them on the sign-in redirect too", async () => {
    const response = await proxy(new NextRequest("http://localhost/today?x=1"))
    expect(response.headers.get("location")).toBe("http://localhost/sign-in?next=%2Ftoday%3Fx%3D1")
    expectCacheHeadersAndCookie(response)
  })

  it("forwards a signed-in visitor to the whole destination: query, extra '?', and #fragment", async () => {
    session.user = { id: "u1" }
    for (const next of ["/friends#top", "/friends?tab=x#top", "/friends?return=/foo?x=1"]) {
      const response = await proxy(new NextRequest(`http://localhost/sign-in?next=${encodeURIComponent(next)}`))
      expect(response.headers.get("location"), next).toBe(`http://localhost${next}`)
    }
  })
})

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

const { config, proxy } = await import("@/proxy")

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

  it("serves /sw.js to a signed-out visitor without a redirect or a session check", async () => {
    const response = await proxy(new NextRequest("http://localhost/sw.js"))
    expect(response.headers.get("location")).toBeNull()
    expect(response.status).toBe(200)
    // No session refresh ran, so no cookie is set on the public script.
    expect(response.headers.get("set-cookie")).toBeNull()
  })

  it("does not treat look-alike paths as the public service worker", async () => {
    for (const path of ["/sw.js/", "/sw.jsx", "/x/sw.js"]) {
      expect((await proxy(new NextRequest(`http://localhost${path}`))).headers.get("location"), path).toContain("/sign-in?next=")
    }
  })

  it("forwards a signed-in visitor to the whole destination: query, extra '?', and #fragment", async () => {
    session.user = { id: "u1" }
    for (const next of ["/friends#top", "/friends?tab=x#top", "/friends?return=/foo?x=1"]) {
      const response = await proxy(new NextRequest(`http://localhost/sign-in?next=${encodeURIComponent(next)}`))
      expect(response.headers.get("location"), next).toBe(`http://localhost${next}`)
    }
  })
})

describe("proxy without Supabase settings (production incident 2026-12-12)", () => {
  beforeEach(() => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
  })

  it("fails closed with a clear 503 on every app page, never crashing and never letting anyone in", async () => {
    for (const path of ["/", "/today", "/profile", "/sign-in", "/join/abc", "/challenge/rules"]) {
      const response = await proxy(new NextRequest(`http://localhost${path}`))
      expect(response.status, path).toBe(503)
      expect(response.headers.get("cache-control"), path).toBe("no-store")
      expect(response.headers.get("location"), path).toBeNull()
      expect(await response.text(), path).toContain("LOCKED75 isn&#39;t available yet")
    }
  })

  it("still renders the static component playground", async () => {
    const response = await proxy(new NextRequest("http://localhost/playground"))
    expect(response.status).toBe(200)
    expect(response.headers.get("location")).toBeNull()
  })
})

describe("proxy matcher (hotfix review R1)", () => {
  // The matcher is a plain regular expression group, so it can be checked directly against paths.
  const runsOn = (path: string) => new RegExp(`^${config.matcher[0]}$`).test(path)

  it("runs for every page, including dynamic pages that end like a file name", () => {
    for (const path of ["/", "/today", "/playground", "/join/abc", "/join/abc.png", "/join/abc.svg", "/join/abc.jpg"]) {
      expect(runsOn(path), path).toBe(true)
    }
  })

  it("skips only Next's own build assets", () => {
    for (const path of ["/_next/static/chunks/app.js", "/_next/image", "/favicon.ico"]) expect(runsOn(path), path).toBe(false)
  })
})

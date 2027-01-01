import { NextRequest } from "next/server"
import { beforeEach, describe, expect, it, vi } from "vitest"

import { INTRO_SEEN_COOKIE } from "@/lib/onboarding/state"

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

function req(path: string, cookie?: string) {
  return new NextRequest(`http://localhost${path}`, cookie ? { headers: { cookie } } : undefined)
}

describe("proxy onboarding and install asset rules (T-112)", () => {
  it("redirects a first-time signed-out visit to '/' to /start and preserves Supabase headers", async () => {
    const response = await proxy(req("/"))
    expect(response.headers.get("location")).toBe("http://localhost/start")
    for (const [header, value] of Object.entries(CACHE_HEADERS)) {
      expect(response.headers.get(header), header).toBe(value)
    }
    expect(response.headers.get("set-cookie")).toContain("sb-test-auth-token=refreshed")
  })

  it("sends a repeat signed-out visitor on '/' straight to /sign-in", async () => {
    const response = await proxy(req("/", `${INTRO_SEEN_COOKIE}=1`))
    expect(response.headers.get("location")).toBe("http://localhost/sign-in?next=%2F")
  })

  it("lets signed-out requests reach the web manifest and app icons without redirects or cookies", async () => {
    for (const asset of ["/manifest.webmanifest", "/icon-32.png", "/icon-192.png", "/icon-512.png", "/icon-maskable-512.png", "/apple-icon.png", "/sw.js"]) {
      const response = await proxy(req(asset))
      expect(response.status, asset).toBe(200)
      expect(response.headers.get("location"), asset).toBeNull()
      expect(response.headers.get("set-cookie"), asset).toBeNull()
    }
  })

  it("still guards look-alike .png dynamic paths", async () => {
    expect((await proxy(req("/other.png"))).headers.get("location")).toContain("/sign-in?next=")
    expect((await proxy(req("/join/abc.png"))).headers.get("location")).toBeNull()
  })

  it("never redirects deep links or invite links to /start", async () => {
    const invite = `/join/${"a".repeat(48)}`
    expect((await proxy(req("/today?x=1"))).headers.get("location")).toBe("http://localhost/sign-in?next=%2Ftoday%3Fx%3D1")
    expect((await proxy(req("/friends"))).headers.get("location")).toBe("http://localhost/sign-in?next=%2Ffriends")
    expect((await proxy(req(invite))).headers.get("location")).toBeNull()
    expect((await proxy(req("/sign-in?next=%2Ffriends"))).headers.get("location")).toBeNull()
  })

  it("sends signed-in users away from /start and lets them hit '/'", async () => {
    session.user = { id: "u1" }
    expect((await proxy(req("/start"))).headers.get("location")).toBe("http://localhost/today")
    expect((await proxy(req("/"))).headers.get("location")).toBeNull()
  })

  it("sends signed-out visitors who already saw the intro away from /start", async () => {
    const response = await proxy(req("/start", `${INTRO_SEEN_COOKIE}=1`))
    expect(response.headers.get("location")).toBe("http://localhost/sign-in")
  })

  it("fails closed with 503 on /start when Supabase is unconfigured", async () => {
    delete process.env.NEXT_PUBLIC_SUPABASE_URL
    delete process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY
    const response = await proxy(req("/start"))
    expect(response.status).toBe(503)
    expect(response.headers.get("location")).toBeNull()
  })
})

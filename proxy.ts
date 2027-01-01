import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { safeNext } from "@/lib/auth/redirect"
import { isPublicPath } from "@/lib/auth/routes"
import { hasSeenIntro, INTRO_SEEN_COOKIE, resolveIntroRedirect } from "@/lib/onboarding/state"
import { isSupabaseConfigured, supabaseEnv } from "@/lib/supabase/env"

const PUBLIC_ASSET_PATHS = new Set([
  "/sw.js",
  "/manifest.webmanifest",
  "/icon-32.png",
  "/icon-192.png",
  "/icon-512.png",
  "/icon-maskable-512.png",
  "/apple-icon.png",
])

/**
 * Runs before every page (Next.js 16 "proxy", formerly middleware). It refreshes the Supabase session cookie and keeps
 * signed-out visitors out of the app (D-018). Pages still check the user themselves; this is the first gate, not the only one.
 */
export async function proxy(request: NextRequest) {
  if (PUBLIC_ASSET_PATHS.has(request.nextUrl.pathname)) return NextResponse.next()
  // Without a backend nothing can sign in or load data, so fail closed with a clear 503 instead of crashing every page
  // with a 500 (production incident 2026-12-12: the deployment had no Supabase settings). Only the static component
  // playground still renders. Nothing is bypassed: there is no session to check and no data to show.
  if (!isSupabaseConfigured()) {
    const { pathname } = request.nextUrl
    if (pathname === "/playground" || pathname.startsWith("/playground/")) return NextResponse.next({ request })
    return unavailable()
  }

  let response = NextResponse.next({ request })
  // Headers Supabase asks for when it refreshes the session (e.g. Cache-Control: private, no-store), so no shared cache
  // ever stores a response carrying someone's session cookie (review T-102 R3).
  let sessionHeaders: Record<string, string> = {}
  const { url, key } = supabaseEnv()
  const supabase = createServerClient(url, key, {
    cookies: {
      getAll: () => request.cookies.getAll(),
      setAll: (cookiesToSet, headers) => {
        for (const { name, value } of cookiesToSet) request.cookies.set(name, value)
        response = NextResponse.next({ request })
        for (const { name, value, options } of cookiesToSet) response.cookies.set(name, value, options)
        sessionHeaders = headers ?? {}
        for (const [header, value] of Object.entries(sessionHeaders)) response.headers.set(header, value)
      },
    },
  })

  // getUser() asks Supabase Auth to verify the token (refreshing it if needed); a cookie alone is never trusted.
  const {
    data: { user },
  } = await supabase.auth.getUser()
  const { pathname, search } = request.nextUrl

  const introTarget = resolveIntroRedirect({
    pathname,
    hasUser: Boolean(user),
    introSeen: hasSeenIntro(request.cookies.get(INTRO_SEEN_COOKIE)?.value),
  })
  if (introTarget) {
    return redirectKeeping(request, response, sessionHeaders, introTarget)
  }

  if (!user && !isPublicPath(pathname)) {
    return redirectKeeping(request, response, sessionHeaders, `/sign-in?next=${encodeURIComponent(pathname + search)}`)
  }
  if (user && pathname === "/sign-in") {
    return redirectKeeping(request, response, sessionHeaders, safeNext(request.nextUrl.searchParams.get("next")))
  }
  return response
}

/**
 * A redirect that still carries any refreshed session cookies (so nobody is signed out by accident) and Supabase's
 * cache headers. `destination` is a same-site path; the URL parser keeps its query and #fragment intact (review T-102 R5).
 */
function redirectKeeping(request: NextRequest, from: NextResponse, headers: Record<string, string>, destination: string) {
  const redirect = NextResponse.redirect(new URL(destination, request.url))
  for (const cookie of from.cookies.getAll()) redirect.cookies.set(cookie)
  for (const [header, value] of Object.entries(headers)) redirect.headers.set(header, value)
  return redirect
}

/** A small, self-contained page (no app code runs) telling visitors the app isn't available yet. */
function unavailable() {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>LOCKED75 isn't available yet</title></head><body style="font-family:system-ui,-apple-system,sans-serif;margin:0;padding:24px;max-width:28rem;color:#111;background:#fff;line-height:1.5"><h1 style="font-size:1.25rem">LOCKED75 isn&#39;t available yet</h1><p>The app is being set up. Please try again later.</p></body></html>`
  return new NextResponse(html, {
    status: 503,
    headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "retry-after": "3600" },
  })
}

export const config = {
  // Every request except Next's own build assets. No exclusion by file extension: the app serves no image files, and
  // an extension rule also skipped real pages such as /join/<token>.png (hotfix review R1).
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
}

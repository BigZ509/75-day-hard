import { createServerClient } from "@supabase/ssr"
import { NextResponse, type NextRequest } from "next/server"

import { safeNext } from "@/lib/auth/redirect"
import { isPublicPath } from "@/lib/auth/routes"
import { supabaseEnv } from "@/lib/supabase/env"

/**
 * Runs before every page (Next.js 16 "proxy", formerly middleware). It refreshes the Supabase session cookie and keeps
 * signed-out visitors out of the app (D-018). Pages still check the user themselves; this is the first gate, not the only one.
 */
export async function proxy(request: NextRequest) {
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

export const config = {
  // Every page, but not Next's static files or images.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
}

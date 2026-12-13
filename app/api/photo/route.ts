import { NextResponse } from "next/server"

import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

const PATH = /^challenge\/[0-9a-f-]{36}\/user\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.jpg$/

/**
 * Serves one proof photo (D-026). Every request re-checks, as the viewer, that they may see it: proof_photos RLS
 * (private.can_view_proof) returns the row only to its author, or to an active squad member for a shared task photo.
 * So removing a member or unsharing takes effect immediately, and there are no long-lived links (review R1/R2).
 */
export async function GET(request: Request) {
  const path = new URL(request.url).searchParams.get("path") ?? ""
  if (!PATH.test(path)) return new NextResponse(null, { status: 404 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return new NextResponse(null, { status: 401 })
  const { data: visible } = await supabase.from("proof_photos").select("object_path").eq("object_path", path).maybeSingle()
  if (!visible) return new NextResponse(null, { status: 404 }) // same answer whether it doesn't exist or isn't yours

  const { data: file, error } = await createAdminClient().storage.from("proof").download(path)
  if (error || !file) return new NextResponse(null, { status: 404 })
  return new NextResponse(file.stream(), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  })
}

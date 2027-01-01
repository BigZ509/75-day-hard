import { after, NextResponse } from "next/server"

import { copyPath, copyTag, isOriginalPath, PHOTO_SIZES, saveCopy } from "@/lib/proof/copies"
import { makePhotoCopy } from "@/lib/proof/process"
import type { PhotoSize } from "@/lib/proof/url"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

/** Never kept anywhere: originals, check-in photos, and every refusal or lookup failure. */
const NOT_KEPT = { "cache-control": "private, no-store", "x-content-type-options": "nosniff" }

const refuse = (status: 401 | 404 | 503) => new NextResponse(null, { status, headers: NOT_KEPT })
const jpeg = (body: BodyInit, headers: Record<string, string>) => new NextResponse(body, { headers: { ...headers, "content-type": "image/jpeg" } })

/**
 * Serves one proof photo (D-026). Every request re-checks, as the viewer, that they may see it: proof_photos RLS
 * (private.can_view_proof) returns the row only to its author, or to an active squad member for a shared task photo.
 * So removing a member or unsharing takes effect immediately, and there are no long-lived links (review R1/R2).
 *
 * `size=small|medium` sends a smaller copy of a task photo (lib/proof/copies.ts). A browser may keep a copy, but must ask
 * here before every use, and the same check runs before the answer "still the same" (304).
 */
export async function GET(request: Request) {
  const query = new URL(request.url).searchParams
  const path = query.get("path") ?? ""
  const sizes = query.getAll("size")
  const wanted = sizes.length > 0 ? sizes[0] : null
  // Only an original can be named: a copy's own path, duplicate size params, or an unknown size find nothing.
  if (!isOriginalPath(path) || sizes.length > 1 || (wanted !== null && !PHOTO_SIZES.includes(wanted as PhotoSize))) return refuse(404)

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return refuse(401)
  const { data: visible, error: lookupError } = await supabase.from("proof_photos").select("kind").eq("object_path", path).maybeSingle()
  if (lookupError) return refuse(503) // a failed lookup stays closed without pretending the photo is gone
  if (!visible) return refuse(404) // same answer whether it doesn't exist or isn't yours

  // From here on the viewer may see this photo. Nothing above may be skipped or moved below.
  const size = visible.kind === "task" ? (wanted as PhotoSize | null) : null // check-in photos have no copies
  const kept = size && { "cache-control": "private, no-cache", etag: copyTag(path, size), vary: "Cookie", "x-content-type-options": "nosniff" }
  const admin = createAdminClient()
  const photos = admin.storage.from("proof")
  if (size && kept) {
    if (sameTag(request.headers.get("if-none-match"), kept.etag)) return new NextResponse(null, { status: 304, headers: kept })
    const copy = await photos.download(copyPath(path, size))
    if (copy.data) return jpeg(copy.data.stream(), kept)
  }

  const original = await photos.download(path)
  if (original.error || !original.data) return refuse(404)
  if (size && kept) {
    // A photo from before the copies existed, or whose copies failed: make this one now and keep it for the next view.
    const raw = Buffer.from(await original.data.arrayBuffer())
    try {
      const copy = await makePhotoCopy(raw, size)
      after(() => saveCopy(admin, path, size, copy).catch((error: unknown) => console.error("Photo copy not kept:", error)))
      return jpeg(new Uint8Array(copy), kept)
    } catch (error) {
      console.error("Photo copy not made:", error) // the original below is heavier, but it's the photo
      return jpeg(new Uint8Array(raw), NOT_KEPT)
    }
  }
  return jpeg(original.data.stream(), NOT_KEPT)
}

/** Does If-None-Match name this copy? "*" doesn't count: it would claim to have a photo without saying which. */
function sameTag(header: string | null, tag: string): boolean {
  return (header ?? "").split(",").some((entry) => entry.trim().replace(/^W\//, "") === tag)
}

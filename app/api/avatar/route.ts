import { NextResponse } from "next/server"

import { readAvatarFile, storeAvatarFile } from "@/features/avatars/files"
import { avatarError, isPictureId, MAX_AVATAR_UPLOAD_BYTES, normalizePictureName, type AvatarError } from "@/lib/avatars"
import { processAvatarImage } from "@/lib/avatars-image"
import { InvalidImageError } from "@/lib/proof/process"
import { createClient } from "@/lib/supabase/server"

/**
 * Serves one uploaded avatar. Every request re-checks, as the viewer, that they may see it: avatar_pictures RLS
 * (private.can_view_avatar) returns the row only to its owner and their current squad mates, or for a squad's set to
 * that squad's active members. The address is a random id; knowing it, or having had access before, gives nothing.
 */
export async function GET(request: Request) {
  const id = new URL(request.url).searchParams.get("id") ?? ""
  if (!isPictureId(id)) return new NextResponse(null, { status: 404 })

  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return new NextResponse(null, { status: 401 })
  const { data: visible } = await supabase.from("avatar_pictures").select("id").eq("id", id).maybeSingle()
  if (!visible) return new NextResponse(null, { status: 404 }) // same answer whether it's gone or isn't yours to see

  const file = await readAvatarFile(id)
  if (!file) return new NextResponse(null, { status: 404 })
  return new NextResponse(file.stream(), {
    headers: {
      "content-type": "image/jpeg",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  })
}

const STATUS: Partial<Record<AvatarError, number>> = {
  not_authenticated: 401, forbidden: 403, invalid_name: 400, not_an_image: 400, too_large: 413, rate_limited: 429, set_full: 409, superseded: 409,
}
const refuse = (error: AvatarError) => NextResponse.json({ error }, { status: STATUS[error] ?? 502 })

/**
 * Uploads a cropped picture (`file`): as the caller's own avatar, or with `squadId` and `name` into a squad's set (admins).
 * The database says whether they may, and counts the attempt, before any image work. Until the last step succeeds the
 * member keeps the avatar they have.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return refuse("not_authenticated")

  // Refused before reading it all into memory. The real size is checked below, whatever this header says.
  if (Number(request.headers.get("content-length") ?? 0) > MAX_AVATAR_UPLOAD_BYTES + 10_000) return refuse("too_large")
  const form = await request.formData().catch(() => null)
  const file = form?.get("file")
  const squadId = form?.get("squadId") ?? null
  const name = form?.get("name") ?? null
  if (!(file instanceof File)) return refuse("not_an_image")
  if (file.size > MAX_AVATAR_UPLOAD_BYTES) return refuse("too_large")
  if (squadId !== null && (typeof squadId !== "string" || !isPictureId(squadId))) return refuse("forbidden") // any uuid

  const { data: upload, error } = await supabase.rpc("create_avatar_upload", {
    p_group_id: squadId,
    p_name: squadId !== null && typeof name === "string" ? normalizePictureName(name) : null,
  })
  if (error || !upload) return refuse(avatarError(error?.message))
  const { id, path } = upload as { id: string; path: string }

  let image: Buffer
  try {
    image = await processAvatarImage(Buffer.from(await file.arrayBuffer()))
  } catch (problem) {
    return refuse(problem instanceof InvalidImageError && problem.message === "size" ? "too_large" : "not_an_image")
  }
  const result = await storeAvatarFile(id, path, image)
  return result === "stored" ? NextResponse.json({ avatar: id }) : refuse(result)
}

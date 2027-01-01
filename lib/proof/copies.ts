import type { SupabaseClient } from "@supabase/supabase-js"

import { makePhotoCopy } from "@/lib/proof/process"
import type { PhotoSize } from "@/lib/proof/url"

/**
 * Smaller versions of a task photo, so a page of pictures stays cheap on mobile data (T-110). A copy lies beside its
 * original in the same private bucket under a fixed name. Nobody can ask for that name: app/api/photo only accepts the
 * original's path, checks that the viewer may see the original, and only then picks the copy. Check-in photos have none.
 */
export const PHOTO_SIZES: readonly PhotoSize[] = ["small", "medium"]

/** Raise this when the sizes or the quality change: old copies are then ignored and made again. */
const VERSION = "v1"

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
const ORIGINAL = new RegExp(`^(challenge/${UUID}/user/${UUID}/)(${UUID})\\.jpg$`)

export const isOriginalPath = (path: string): boolean => ORIGINAL.test(path)

function nameOf(path: string, size: PhotoSize): { folder: string; name: string } {
  const match = ORIGINAL.exec(path)
  if (!match) throw new Error("Not the path of an original photo")
  return { folder: match[1], name: `${match[2]}.${size}-${VERSION}` }
}

export function copyPath(path: string, size: PhotoSize): string {
  const { folder, name } = nameOf(path, size)
  return `${folder}${name}.jpg`
}

/** Identifies one copy for the browser. A photo never changes under its path, so the name says it all. */
export const copyTag = (path: string, size: PhotoSize): string => `"${nameOf(path, size).name}"`

export async function saveCopy(admin: SupabaseClient, path: string, size: PhotoSize, copy: Buffer): Promise<void> {
  // Always the same bytes under the same name, so two views at once can both write it.
  const { error } = await admin.storage.from("proof").upload(copyPath(path, size), copy, { contentType: "image/jpeg", upsert: true })
  if (error) throw error
}

/** Makes every copy of a photo that was just stored. One that fails is made when somebody first looks at it. */
export async function makeCopies(admin: SupabaseClient, path: string, original: Buffer): Promise<void> {
  const done = await Promise.allSettled(PHOTO_SIZES.map(async (size) => saveCopy(admin, path, size, await makePhotoCopy(original, size))))
  for (const result of done) if (result.status === "rejected") console.error("Photo copy not made:", result.reason)
}

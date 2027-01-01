import { createAdminClient } from "@/lib/supabase/admin"

/**
 * The avatar bucket, reached only with the secret key and only from here (D-028; tests/unit/secret-key.test.ts). Callers
 * have already asked the database, as the signed-in member, whether this is allowed.
 */
const BUCKET = "avatars"

/** Stores a checked picture and shows it. Returns "stored", or why it isn't used. The previous one's file is deleted. */
export async function storeAvatarFile(id: string, path: string, image: Buffer): Promise<"stored" | "superseded" | "forbidden" | "failed"> {
  const admin = createAdminClient()
  const stored = await admin.storage.from(BUCKET).upload(path, image, { contentType: "image/jpeg", upsert: false })
  if (stored.error) return "failed"
  const { data, error } = await admin.rpc("finish_avatar_upload", { p_id: id, p_path: path })
  await deleteUnusedAvatarFiles()
  if (error) return "failed" // the unfinished upload expires, and its file goes with it
  return data === "stored" || data === "superseded" || data === "forbidden" ? data : "failed"
}

/** The file of a picture the viewer may see. The caller checks that first, on every request. */
export async function readAvatarFile(id: string): Promise<Blob | null> {
  const admin = createAdminClient()
  const { data: picture } = await admin.from("avatar_pictures").select("object_path").eq("id", id).maybeSingle()
  if (!picture) return null
  const { data: file } = await admin.storage.from(BUCKET).download(picture.object_path as string)
  return file
}

/**
 * Deletes the files of pictures that were replaced or removed. They're already out of reach (no record, no access), so a
 * failure here never fails the member's change: the file stays on the list and the next change tries again.
 */
export async function deleteUnusedAvatarFiles(): Promise<void> {
  try {
    const admin = createAdminClient()
    const { data, error } = await admin.rpc("list_avatar_files_to_delete")
    if (error) throw error
    const paths = (data ?? []) as string[]
    if (paths.length === 0) return
    const removed = await admin.storage.from(BUCKET).remove(paths)
    if (removed.error) throw removed.error
    const forgotten = await admin.rpc("forget_deleted_avatar_files", { p_paths: paths })
    if (forgotten.error) throw forgotten.error
  } catch (error) {
    console.error("Avatar files:", error instanceof Error ? error.message : "couldn't delete unused files")
  }
}

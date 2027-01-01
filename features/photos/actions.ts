"use server"

import { revalidatePath } from "next/cache"

import type { PhotoSharingError } from "@/features/photos/sharing"
import { createClient } from "@/lib/supabase/server"

/**
 * Shows the caller's own task photo to the squad, or keeps it to themselves (T-110 criteria 37 to 39). The database
 * decides whether they may. The answer carries the saved audience: change the control only with that.
 */
export async function setPhotoSharing(taskId: string, shared: boolean): Promise<{ ok: true; shared: boolean } | { ok: false; error: PhotoSharingError }> {
  // Anyone can call a server action with anything, so the types above are only a promise.
  if (typeof taskId !== "string" || typeof shared !== "boolean") return { ok: false, error: "forbidden" }
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false, error: "not_authenticated" }

  const { data, error } = await supabase.rpc("set_photo_sharing", { p_task_id: taskId, p_shared: shared })
  const saved = (data as { shared?: unknown } | null)?.shared
  // 22P02: a task id that isn't an id gets the same answer as one that isn't the caller's.
  if (error?.message === "forbidden" || error?.code === "22P02") return { ok: false, error: "forbidden" }
  if (error || typeof saved !== "boolean") return { ok: false, error: "failed" } // also when the migration isn't there yet
  for (const path of ["/today", "/friends", "/friends/photos", "/rankings"]) revalidatePath(path)
  return { ok: true, shared: saved }
}

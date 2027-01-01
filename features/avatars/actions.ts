"use server"

import { revalidatePath } from "next/cache"

import { deleteUnusedAvatarFiles } from "@/features/avatars/files"
import { avatarError, isPictureId, isPictureName, normalizePictureName, resolveAvatar, type AvatarError } from "@/lib/avatars"
import { createClient } from "@/lib/supabase/server"

export type AvatarResult = { ok: true } | { ok: false; error: AvatarError }

/** Runs one avatar command as the signed-in member; the database decides. Avatars show on every screen, so all refresh. */
async function command(fn: string, args: Record<string, unknown>): Promise<AvatarResult> {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return { ok: false, error: "not_authenticated" }
  const { error } = await supabase.rpc(fn, args)
  if (error) return { ok: false, error: avatarError(error.message) }
  await deleteUnusedAvatarFiles()
  revalidatePath("/", "layout")
  return { ok: true }
}

/** Chooses a built-in avatar, a picture from a squad set, or with null the initial. An uploaded picture is deleted. */
export async function chooseAvatar(avatar: string | null): Promise<AvatarResult> {
  if (avatar !== null && (typeof avatar !== "string" || !resolveAvatar(avatar))) return { ok: false, error: "invalid_avatar" }
  return command("set_avatar", { p_avatar: avatar })
}

/** Squad admins: renames a picture in their squad's set. */
export async function renameSquadPicture(id: string, name: string): Promise<AvatarResult> {
  if (typeof id !== "string" || !isPictureId(id)) return { ok: false, error: "forbidden" }
  const tidy = typeof name === "string" ? normalizePictureName(name) : ""
  if (!isPictureName(tidy)) return { ok: false, error: "invalid_name" }
  return command("rename_squad_avatar", { p_id: id, p_name: tidy })
}

/** Squad admins: removes a picture from their squad's set, or a squad member's uploaded picture. */
export async function removePicture(id: string): Promise<AvatarResult> {
  if (typeof id !== "string" || !isPictureId(id)) return { ok: false, error: "forbidden" }
  return command("remove_avatar_picture", { p_id: id })
}

/** Hides the note that says why the member is back on their initial. */
export async function dismissAvatarNotice(): Promise<AvatarResult> {
  return command("dismiss_avatar_notice", {})
}

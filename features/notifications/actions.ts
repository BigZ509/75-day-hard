"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"

/**
 * Marks the member's notifications of one squad read: the squad whose activity and count they were looking at. Another
 * squad's stay unread (T-113).
 */
export async function markSquadRead(squadId: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.rpc("mark_squad_notifications_read", { p_group_id: squadId })
  // No longer in that squad: nothing of it is left to mark, and the refreshed page shows where they are now.
  if (error && error.message !== "forbidden") throw new Error(`Notifications: ${error.message}`)
  revalidatePath("/", "layout")
}

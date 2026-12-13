"use server"

import { revalidatePath } from "next/cache"

import { createClient } from "@/lib/supabase/server"

/** Marks all of the member's notifications read (mark_notifications_read: own rows only). */
export async function markAllRead(): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.rpc("mark_notifications_read", {})
  if (error) throw new Error(`Notifications: ${error.message}`)
  revalidatePath("/", "layout")
}

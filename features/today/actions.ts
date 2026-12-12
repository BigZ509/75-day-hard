"use server"

import { revalidatePath } from "next/cache"

import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { createClient } from "@/lib/supabase/server"

export interface CompleteState {
  error?: string
  /** Set after a successful completion: what the server credited */
  xp?: number
  xpToday?: number
}

/**
 * Sends one task's evidence to the database (complete_task). The idempotency key is made in the browser when the
 * drawer opens, so a double tap or a retry after a dropped connection can't score twice. XP is never sent.
 */
export async function completeTask(_previous: CompleteState, form: FormData): Promise<CompleteState> {
  let fields: unknown
  try {
    fields = JSON.parse(String(form.get("fields") ?? "{}"))
  } catch {
    return { error: taskErrorMessage({ message: "invalid_fields" }) }
  }
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("complete_task", {
    p_task_id: String(form.get("taskId") ?? ""),
    p_idempotency_key: String(form.get("idempotencyKey") ?? ""),
    p_fields: fields,
  })
  if (error) return { error: taskErrorMessage(error) }
  revalidatePath("/today")
  const receipt = data as { xp: number; xp_today: number }
  return { xp: receipt.xp, xpToday: receipt.xp_today }
}

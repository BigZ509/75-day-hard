"use server"

import { revalidatePath } from "next/cache"

import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { createClient } from "@/lib/supabase/server"

export interface CompleteState {
  error?: string
  errorCode?: "deadline_passed" | "invalid_proof" | "submission_failed"
  /** Set after a successful completion: what the server credited */
  xp?: number
  xpToday?: number
}

export interface TaskEvidenceSubmission {
  taskId: string
  idempotencyKey: string
  fields: unknown
}

/** Server-validated submission used by both the online form and the offline retry queue. */
export async function submitTaskEvidence(input: TaskEvidenceSubmission): Promise<CompleteState> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc("complete_task", {
    p_task_id: input.taskId,
    p_idempotency_key: input.idempotencyKey,
    p_fields: input.fields,
  })
  if (error) return {
    error: taskErrorMessage(error),
    errorCode: error.message === "deadline_passed" || error.message === "invalid_proof"
      ? error.message
      : "submission_failed",
  }
  revalidatePath("/today")
  const receipt = data as { xp: number; xp_today: number }
  return { xp: receipt.xp, xpToday: receipt.xp_today }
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
  return submitTaskEvidence({
    taskId: String(form.get("taskId") ?? ""),
    idempotencyKey: String(form.get("idempotencyKey") ?? ""),
    fields,
  })
}

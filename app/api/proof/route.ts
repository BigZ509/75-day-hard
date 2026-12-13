import { NextResponse } from "next/server"

import { InvalidImageError, MAX_UPLOAD_BYTES, processProofImage } from "@/lib/proof/process"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

/**
 * Photo proof upload (D-028). The caller's session asks the database for an upload intent (which checks it's their own
 * open photo task today); this route checks and re-encodes the image, then stores it with the secret key at the path
 * the database chose, and marks the intent stored. The task is completed separately (complete_task), which accepts
 * only stored intents.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 })

  const form = await request.formData().catch(() => null)
  const taskId = form?.get("taskId")
  const file = form?.get("file")
  if (typeof taskId !== "string" || !(file instanceof File)) return NextResponse.json({ error: "invalid_proof" }, { status: 400 })
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 })

  let image: Buffer
  try {
    image = await processProofImage(Buffer.from(await file.arrayBuffer()))
  } catch (error) {
    const code = error instanceof InvalidImageError && error.message === "size" ? "too_large" : "not_an_image"
    return NextResponse.json({ error: code }, { status: 400 })
  }

  const { data: intent, error: intentError } = await supabase.rpc("create_upload_intent", { p_task_id: taskId })
  if (intentError || !intent) return NextResponse.json({ error: intentError?.message ?? "invalid_proof" }, { status: 403 })
  const { intent_id: intentId, path } = intent as { intent_id: string; path: string }

  const admin = createAdminClient()
  const stored = await admin.storage.from("proof").upload(path, image, { contentType: "image/jpeg", upsert: false })
  if (stored.error) return NextResponse.json({ error: "storage_failed" }, { status: 502 })
  const marked = await admin.from("upload_intents").update({ stored_at: new Date().toISOString() }).eq("id", intentId).is("stored_at", null)
  if (marked.error) return NextResponse.json({ error: "storage_failed" }, { status: 502 })

  return NextResponse.json({ intentId })
}

import { after, NextResponse } from "next/server"

import { makeCopies } from "@/lib/proof/copies"

import { InvalidImageError, MAX_UPLOAD_BYTES, processProofImage } from "@/lib/proof/process"
import { createAdminClient } from "@/lib/supabase/admin"
import { createClient } from "@/lib/supabase/server"

/**
 * Photo proof upload (D-028). The caller's session asks the database for an upload intent: for `taskId` (their own
 * open photo task today) or for `checkinChallengeId` (today's milestone check-in, M2 D2; always private). This route
 * checks and re-encodes the image, then stores it with the secret key at the path the database chose, and marks the
 * intent stored. complete_task / submit_checkin then accept only stored intents.
 */
export async function POST(request: Request) {
  const supabase = await createClient()
  const { data: auth } = await supabase.auth.getUser()
  if (!auth.user) return NextResponse.json({ error: "not_authenticated" }, { status: 401 })

  const form = await request.formData().catch(() => null)
  const taskId = form?.get("taskId")
  const checkinChallengeId = form?.get("checkinChallengeId")
  const file = form?.get("file")
  // Exactly one target: a task, or today's check-in.
  if ((typeof taskId === "string") === (typeof checkinChallengeId === "string") || !(file instanceof File)) {
    return NextResponse.json({ error: "invalid_proof" }, { status: 400 })
  }
  if (file.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: "too_large" }, { status: 413 })

  // Eligibility first (own open photo task today), so nobody can make the server decode images for tasks that
  // aren't theirs (review R5). An intent left unused because the image is then refused simply expires.
  const { data: intent, error: intentError } =
    typeof taskId === "string"
      ? await supabase.rpc("create_upload_intent", { p_task_id: taskId })
      : await supabase.rpc("create_checkin_upload_intent", { p_challenge_id: checkinChallengeId })
  if (intentError || !intent) return NextResponse.json({ error: intentError?.message ?? "invalid_proof" }, { status: 403 })
  const { intent_id: intentId, path } = intent as { intent_id: string; path: string }

  let image: Buffer
  try {
    image = await processProofImage(Buffer.from(await file.arrayBuffer()))
  } catch (error) {
    const code = error instanceof InvalidImageError && error.message === "size" ? "too_large" : "not_an_image"
    return NextResponse.json({ error: code }, { status: 400 })
  }

  const admin = createAdminClient()
  const stored = await admin.storage.from("proof").upload(path, image, { contentType: "image/jpeg", upsert: false })
  if (stored.error) return NextResponse.json({ error: "storage_failed" }, { status: 502 })
  const marked = await admin.from("upload_intents").update({ stored_at: new Date().toISOString() }).eq("id", intentId).is("stored_at", null)
  if (marked.error) return NextResponse.json({ error: "storage_failed" }, { status: 502 })

  // Once the answer is on its way, make the smaller copies of a task photo (T-110). Check-in photos never get any.
  if (typeof taskId === "string") after(() => makeCopies(admin, path, image))

  return NextResponse.json({ intentId })
}

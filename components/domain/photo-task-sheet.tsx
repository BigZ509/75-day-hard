"use client"

import { LoaderCircle, RotateCcw } from "lucide-react"
import * as React from "react"

import { AudienceChoice } from "@/components/domain/audience-choice"
import { isQueued, OfflineTaskStatus, type LocalDraftState } from "@/components/domain/offline-task-status"
import { PhotoProofField } from "@/components/domain/photo-proof-field"
import { KeepPhotoChoice, TaskSheetBody, TaskSheetFooter, TaskSheetHeader, type TaskSheetProps } from "@/components/domain/task-sheet"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import type { TaskDraft } from "@/features/offline/drafts"
import { completeTask, type CompleteState } from "@/features/today/actions"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { newId } from "@/lib/util/id"

export type PhotoPhase = "idle" | "sending" | "saving"

type PhotoTaskSheetProps = TaskSheetProps & { phase: PhotoPhase; setPhase: (phase: PhotoPhase) => void }

/** Workout and Movement: the photo first, then who sees it, then send. */
export function PhotoTaskSheet({ task, squadName, firstPhoto, onDone, phase, setPhase, userId, draft, store, storageUnavailable, onDraftChange, onDiscard }: PhotoTaskSheetProps) {
  const label = SLOT_LABELS[task.slotId]?.title ?? task.slotId
  const [idempotencyKey] = React.useState(() => draft?.idempotencyKey ?? newId())
  const [photo, setPhoto] = React.useState<File | null>(() =>
    draft?.photo ? new File([draft.photo], "proof.jpg", { type: "image/jpeg" }) : null,
  )
  const [shared, setShared] = React.useState(draft?.photoShared ?? true)
  // Opt-in only (T-005): a photo stays on this device only when the member asks for offline retry.
  const [keepPhotoLocally, setKeepPhotoLocally] = React.useState(Boolean(draft?.photo))
  const [error, setError] = React.useState("")
  const [draftState, setDraftState] = React.useState<TaskDraft | null>(draft)
  const [draftStatus, setDraftStatus] = React.useState<LocalDraftState | undefined>(draft?.status ?? (storageUnavailable ? "save_failed" : undefined))
  const [queueing, setQueueing] = React.useState(false) // on its way into the offline queue
  const draftWriteChain = React.useRef<Promise<unknown>>(Promise.resolve())
  const busy = phase !== "idle"
  const queued = isQueued(draftStatus)
  // A queued photo sends itself with the audience it was queued with, so that can't look changeable: discard it instead.
  const locked = busy || queueing || queued

  // Writes run one after another so an older choice can never land after a newer one.
  function writeDraft(choice: { photo: File | null; shared: boolean; keep: boolean }, status?: TaskDraft["status"]) {
    const next: TaskDraft = {
      userId,
      taskId: task.id,
      evidenceKind: "photo",
      idempotencyKey,
      fields: {},
      ...(choice.keep && choice.photo ? { photo: choice.photo } : {}),
      photoShared: choice.shared,
      localCreatedAt: draftState?.localCreatedAt ?? Date.now(),
      status: status ?? (draftState?.status === "failed" ? "draft" : (draftState?.status ?? "draft")),
      retryCount: draftState?.retryCount ?? 0,
    }
    return putDraft(next)
  }

  function putDraft(next: TaskDraft): Promise<void> {
    if (!store) {
      setDraftStatus("save_failed")
      return Promise.resolve()
    }
    const write = draftWriteChain.current.then(() => store.put(next))
    draftWriteChain.current = write.catch(() => undefined)
    setDraftStatus("saving")
    return write.then((saved) => {
      setDraftState(saved)
      setDraftStatus(saved.status)
      onDraftChange(saved)
    }, () => setDraftStatus("save_failed"))
  }

  // The photo field reports a prepared photo from a handler made before it started preparing, so merge each change
  // into the latest choice (a ref), never into that render's values: a Share toggle made meanwhile must stay.
  const choiceRef = React.useRef({ photo, shared, keep: keepPhotoLocally })

  function edit(change: Partial<{ photo: File | null; shared: boolean; keep: boolean }>) {
    if (locked) return // a photo that finished preparing after the sheet was sent or queued
    const choice = { ...choiceRef.current, ...change }
    choiceRef.current = choice
    setPhoto(choice.photo)
    setShared(choice.shared)
    setKeepPhotoLocally(choice.keep)
    setError("")
    void writeDraft(choice)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (locked || !photo) return
    if (!navigator.onLine) {
      // Offline: queue the kept photo as pending. No XP until the server accepts it after reconnecting.
      if (!keepPhotoLocally) {
        setError("You're offline. Turn on “Keep it on this device” to send this photo later.")
        return
      }
      setError("")
      setQueueing(true)
      await writeDraft({ photo, shared, keep: true }, "pending")
      setQueueing(false)
      return
    }
    const form = new FormData(event.currentTarget)
    setError("")
    setPhase("sending")
    const body = new FormData()
    body.set("taskId", task.id)
    body.set("file", photo)
    const response = await fetch("/api/proof", { method: "POST", body }).catch(() => null)
    const result = response ? ((await response.json().catch(() => ({}))) as { intentId?: string; error?: string }) : {}
    if (!response?.ok || !result.intentId) {
      setError(taskErrorMessage({ message: result.error ?? "upload_failed" }))
      setPhase("idle")
      return
    }

    // An upload only provides an intent. Wait for the server's XP receipt before closing.
    setPhase("saving")
    form.set("fields", JSON.stringify({ intent_id: result.intentId, shared }))
    const receipt: CompleteState = await completeTask({}, form).catch(() => ({
      error: "Couldn't confirm completion. Check Today before retrying.",
    }))
    if (receipt.xp !== undefined) {
      await draftWriteChain.current
      onDone(`${label} proof accepted, +${receipt.xp} XP`)
    } else {
      setError(receipt.error ?? taskErrorMessage(null))
      setPhase("idle")
    }
  }

  // Same as the other drawer: the stored draft goes back to pending and the retry loop picks it up.
  const retryDraft = () => {
    if (!draftState) return
    const pendingDraft: TaskDraft = { ...draftState, status: "pending" }
    delete pendingDraft.lastError
    void putDraft(pendingDraft)
  }

  const status = phase === "sending" ? "Sending photo…" : phase === "saving" ? "Saving…" : null
  return (
    <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
      <input type="hidden" name="taskId" value={task.id} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <TaskSheetHeader title={label} xp={task.xp} goal={`Your goal: ${task.target}`} busy={busy} />
      <TaskSheetBody>
        <PhotoProofField photo={photo} first={firstPhoto} disabled={locked} onChange={(file) => edit({ photo: file })} />
        <div className="space-y-4 px-4">
          {!photo && draftState ? <p>This photo wasn&apos;t saved on this device. Choose it again before retrying.</p> : null}
          <AudienceChoice squadName={squadName} shared={shared} disabled={locked} onChange={(value) => edit({ shared: value })} />
          {photo ? <KeepPhotoChoice checked={keepPhotoLocally} disabled={locked} onChange={(checked) => edit({ keep: checked })} /> : null}
          <OfflineTaskStatus
            status={storageUnavailable && !draftState ? "save_failed" : draftStatus}
            errorCode={draftState?.lastError}
            onRetry={!busy && draftStatus === "failed" && draftState?.lastError !== "deadline_passed" ? retryDraft : undefined}
            onDiscard={draftState && !busy ? () => { void draftWriteChain.current.then(onDiscard) } : undefined}
          />
        </div>
      </TaskSheetBody>
      <TaskSheetFooter>
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" size="lg" className="w-full" disabled={locked || !photo}>
          {busy ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : error ? <RotateCcw aria-hidden="true" /> : null}
          <span aria-live="polite">{status ?? (queued ? "Waiting for a connection" : error ? "Retry upload" : `Submit for ${task.xp} XP`)}</span>
        </Button>
        <p className="text-muted-foreground text-center text-sm">Same XP either way. Location is removed.</p>
      </TaskSheetFooter>
    </form>
  )
}

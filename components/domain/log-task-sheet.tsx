"use client"

import { Lock } from "lucide-react"
import * as React from "react"

import { AudienceChoice } from "@/components/domain/audience-choice"
import { isQueued, OfflineTaskStatus, type LocalDraftState } from "@/components/domain/offline-task-status"
import { PhotoProofField } from "@/components/domain/photo-proof-field"
import { KeepPhotoChoice, TaskSheetBody, TaskSheetFooter, TaskSheetHeader, type TaskSheetProps } from "@/components/domain/task-sheet"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { TaskDraft, TaskEvidenceKind } from "@/features/offline/drafts"
import { completeTask, type CompleteState } from "@/features/today/actions"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { newId } from "@/lib/util/id"

/** `startWithPhoto`: opened from Nutrition's camera, so the photo side is already chosen */
type LogTaskSheetProps = TaskSheetProps & { startWithPhoto?: boolean }

/** Every task that is written down, and Nutrition, which takes a note or a photo. */
export function LogTaskSheet({ task, squadName, firstPhoto, startWithPhoto, userId, draft, store, storageUnavailable, onDraftChange, onDiscard, onDone }: LogTaskSheetProps) {
  const [state, action, pending] = React.useActionState(completeTask, {} as CompleteState)
  // One key per drawer opening: a double tap or a retry sends the same key, so it can only score once.
  const [idempotencyKey] = React.useState(() => draft?.idempotencyKey ?? newId()) // works on plain-http phone pages too (review R3)
  const [values, setValues] = React.useState<Record<string, string>>(() => {
    const initial: Record<string, string> = task.minutes ? { minutes: String(task.minutes) } : {}
    return { ...initial, ...Object.fromEntries(Object.entries(draft?.fields ?? {}).map(([key, value]) => [key, String(value)])) }
  })
  const label = SLOT_LABELS[task.slotId]?.title ?? task.slotId
  const kind = task.evidence[0]
  const [nutritionEvidence, setNutritionEvidence] = React.useState<"note" | "photo">(() =>
    kind === "journal_or_photo" && (draft ? draft.photo || !("note" in draft.fields) : startWithPhoto) ? "photo" : "note",
  )
  const isNutritionPhoto = kind === "journal_or_photo" && nutritionEvidence === "photo"
  const needsPhoto = kind === "photo" || isNutritionPhoto
  const [draftState, setDraftState] = React.useState<TaskDraft | null>(draft)
  const [draftStatus, setDraftStatus] = React.useState<LocalDraftState | undefined>(draft?.status ?? (storageUnavailable ? "save_failed" : undefined))
  const [hasEdits, setHasEdits] = React.useState(false)
  const [queueing, setQueueing] = React.useState(false) // on its way into the offline queue
  const [keepPhotoLocally, setKeepPhotoLocally] = React.useState(Boolean(draft?.photo))
  const [editRevision, setEditRevision] = React.useState(0)
  const draftWriteChain = React.useRef<Promise<void>>(Promise.resolve())

  React.useEffect(() => {
    if (state.xp !== undefined) onDone(`${label} done, +${state.xp} XP`)
  }, [state, label, onDone])

  const set = (name: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    setValues((v) => ({ ...v, [name]: event.target.value }))
    markEdited()
  }
  const fields = (confirmed = false): Record<string, unknown> => {
    switch (kind) {
      case "book_title":
        return { book_title: values.book_title ?? "", quantity: values.quantity ?? "", summary: values.summary ?? "" }
      case "counter_or_confirmation":
        return confirmed ? { confirmed: true } : { count: Number(values.count) }
      case "written_response":
        return { text: values.text ?? "" }
      case "journal_or_photo":
        return { note: values.note ?? "" }
      default:
        return { minutes: Number(values.minutes), note: values.note ?? "" }
    }
  }
  // Photo tasks (D-026, D-028): the checked upload happens first, then the completion refers to it.
  const [photo, setPhoto] = React.useState<File | null>(() =>
    draft?.photo ? new File([draft.photo], "proof.jpg", { type: "image/jpeg" }) : null,
  )
  const [shared, setShared] = React.useState(kind === "photo" || kind === "journal_or_photo" ? (draft?.photoShared ?? true) : false)
  const [uploadError, setUploadError] = React.useState("")
  const [uploading, startUpload] = React.useTransition()
  const [photoSent, setPhotoSent] = React.useState(false) // upload done, completion being saved

  function markEdited() {
    setEditRevision((revision) => revision + 1)
    setHasEdits(true)
  }

  const writeDraft = React.useCallback((value: TaskDraft): Promise<TaskDraft> => {
    if (!store) return Promise.reject(new Error("offline_storage_unavailable"))
    const write = draftWriteChain.current.then(() => store.put(value))
    draftWriteChain.current = write.then(() => undefined, () => undefined)
    return write
  }, [store])

  const draftFields = React.useCallback((): TaskDraft["fields"] => {
    if (kind === "photo" || isNutritionPhoto) return {}
    if (kind === "counter_or_confirmation" && draftState?.fields.confirmed === true && !values.count) return { confirmed: true }
    return { ...values }
  }, [draftState?.fields.confirmed, isNutritionPhoto, kind, values])

  const persistDraft = React.useCallback(async (revision: number) => {
    if (editRevision !== revision) return
    if (!store) {
      setDraftStatus("save_failed")
      return
    }
    const status = draftState?.status === "failed" ? "draft" : (draftState?.status ?? "draft")
    const next: TaskDraft = {
      userId,
      taskId: task.id,
      evidenceKind: kind as TaskEvidenceKind,
      idempotencyKey,
      fields: draftFields(),
      ...(keepPhotoLocally && photo ? { photo } : {}),
      photoShared: kind === "photo" || kind === "journal_or_photo" ? shared : false,
      localCreatedAt: draftState?.localCreatedAt ?? Date.now(),
      status,
      retryCount: draftState?.retryCount ?? 0,
    }
    try {
      const saved = await writeDraft(next)
      setDraftState(saved)
      onDraftChange(saved)
      setDraftStatus(saved.status)
      if (editRevision === revision) setHasEdits(false)
    } catch {
      setDraftStatus("save_failed")
    }
  }, [draftFields, draftState, editRevision, idempotencyKey, keepPhotoLocally, onDraftChange, photo, shared, store, task.id, userId, kind, writeDraft])

  React.useEffect(() => {
    if (!hasEdits) return
    const revision = editRevision
    const timer = window.setTimeout(() => { void persistDraft(revision) }, 350)
    return () => window.clearTimeout(timer)
  }, [editRevision, hasEdits, persistDraft, values, photo, shared, nutritionEvidence, keepPhotoLocally])

  // The fields are built at submit time from the button pressed (React passes the submitter's name/value).
  const submit = (form: FormData) => {
    if (!navigator.onLine) {
      const evidence = needsPhoto
        ? (photo && keepPhotoLocally ? {} : null)
        : fields(form.get("mode") === "confirm")
      if (!evidence) {
        setUploadError("You're offline. Turn on “Keep it on this device” to send this photo later.")
        return
      }
      const offlineDraft: TaskDraft = {
        userId,
        taskId: task.id,
        evidenceKind: kind as TaskEvidenceKind,
        idempotencyKey,
        fields: evidence as TaskDraft["fields"],
        ...(needsPhoto && photo ? { photo } : {}),
        photoShared: kind === "photo" || kind === "journal_or_photo" ? shared : false,
        localCreatedAt: draftState?.localCreatedAt ?? Date.now(),
        status: "pending",
        retryCount: draftState?.retryCount ?? 0,
      }
      if (!isCompleteLocalEvidence(offlineDraft)) {
        setUploadError("Finish the evidence fields before saving this task for retry.")
        return
      }
      setEditRevision((revision) => revision + 1)
      setHasEdits(false)
      setQueueing(true)
      void writeDraft(offlineDraft).then((saved) => {
        setDraftState(saved)
        setDraftStatus(saved.status)
        setUploadError("")
        onDraftChange(saved)
      }).catch(() => setDraftStatus("save_failed")).finally(() => setQueueing(false))
      return
    }
    if (!needsPhoto) {
      form.set("fields", JSON.stringify(fields(form.get("mode") === "confirm")))
      action(form)
      return
    }
    if (!photo) {
      setUploadError("Take or choose a photo first.")
      return
    }
    setUploadError("")
    setPhotoSent(false)
    startUpload(async () => {
      const body = new FormData()
      body.set("taskId", task.id)
      body.set("file", photo)
      const response = await fetch("/api/proof", { method: "POST", body }).catch(() => null)
      const result = response ? ((await response.json().catch(() => ({}))) as { intentId?: string; error?: string }) : {}
      if (!response?.ok || !result.intentId) {
        setUploadError(taskErrorMessage({ message: result.error ?? "upload_failed" }))
        return
      }
      form.set("fields", JSON.stringify({ intent_id: result.intentId, shared }))
      setPhotoSent(true)
      // After an await we're outside the transition; dispatch in a new one so `pending` ("Saving…") tracks the
      // completion too (review 07 R1).
      React.startTransition(() => action(form))
    })
  }

  const retryDraft = async () => {
    if (!draftState || !store) return
    try {
      const pendingDraft: TaskDraft = { ...draftState, status: "pending" }
      delete pendingDraft.lastError
      const saved = await store.put(pendingDraft)
      setDraftState(saved)
      setDraftStatus(saved.status)
      onDraftChange(saved)
    } catch {
      setDraftStatus("save_failed")
    }
  }

  const busy = uploading || pending
  const queued = !hasEdits && isQueued(draftStatus)
  // A queued photo sends itself with the audience it was queued with, so that can't look changeable: discard it instead.
  const locked = busy || queueing || isQueued(draftStatus)
  return (
    <form action={submit} className="flex min-h-0 flex-1 flex-col">
      <TaskSheetHeader title={label} xp={task.xp} goal={`Your goal: ${task.target}${task.minutes ? ` (${task.minutes} min)` : ""}`} busy={busy} />
      <input type="hidden" name="taskId" value={task.id} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <TaskSheetBody>
        {kind === "journal_or_photo" ? (
          <div aria-label="Meal evidence" className="grid grid-cols-2 gap-2 px-4" role="group">
            {(["note", "photo"] as const).map((evidence) => (
              <Button
                key={evidence}
                type="button"
                size="sm"
                variant={nutritionEvidence === evidence ? "default" : "outline"}
                aria-pressed={nutritionEvidence === evidence}
                disabled={locked}
                onClick={() => {
                  setNutritionEvidence(evidence)
                  setPhoto(null)
                  setUploadError("")
                  markEdited()
                }}
              >
                {evidence === "note" ? "Use a note" : "Use a photo"}
              </Button>
            ))}
          </div>
        ) : null}
        {isNutritionPhoto ? (
          <PhotoProofField photo={photo} first={firstPhoto} onChange={(selected) => { if (locked) return; setPhoto(selected); markEdited() }} disabled={locked} />
        ) : null}
        <div className="space-y-4 px-4">
          {kind === "book_title" ? (
            <>
              <Field id="book_title" label="Book" value={values.book_title} onChange={set("book_title")} />
              <Field id="quantity" label="How much" hint="e.g. 12 pages or 20 audiobook minutes" value={values.quantity} onChange={set("quantity")} maxLength={60} />
              <Field id="summary" label="One takeaway" multiline value={values.summary} onChange={set("summary")} />
            </>
          ) : kind === "counter_or_confirmation" ? (
            <Field id="count" label="Glasses or bottles" type="number" value={values.count} onChange={set("count")} />
          ) : kind === "written_response" ? (
            <Field id="text" label="Your reflection" multiline value={values.text} onChange={set("text")} />
          ) : isNutritionPhoto ? (
            <>
              {!photo && draftState?.evidenceKind === "journal_or_photo" && !("note" in draftState.fields) ? (
                <p>This photo wasn&apos;t saved on this device. Choose it again before retrying.</p>
              ) : null}
              <AudienceChoice squadName={squadName} shared={shared} disabled={locked} onChange={(value) => { setShared(value); markEdited() }} />
              {photo ? <KeepPhotoChoice checked={keepPhotoLocally} disabled={locked} onChange={(checked) => { setKeepPhotoLocally(checked); markEdited() }} /> : null}
            </>
          ) : kind === "journal_or_photo" ? (
            <Field id="note" label="What you ate" hint="A short meal log is enough." multiline value={values.note} onChange={set("note")} />
          ) : (
            <>
              <Field id="minutes" label="Minutes" type="number" value={values.minutes} onChange={set("minutes")} />
              <Field id="note" label="What you worked on" multiline value={values.note} onChange={set("note")} />
            </>
          )}
          {/* A photo has its own question about who sees it; everything written is always private (D-026). */}
          {!isNutritionPhoto ? (
            <p className="text-muted-foreground flex items-center gap-2 text-sm">
              <Lock className="size-4 shrink-0" aria-hidden="true" />
              Private to you. Friends just see the task is done.
            </p>
          ) : null}
          <OfflineTaskStatus
            status={storageUnavailable && !draftState ? "save_failed" : hasEdits ? "saving" : draftStatus}
            errorCode={draftState?.lastError}
            onRetry={draftStatus === "failed" && draftState?.lastError !== "deadline_passed" ? retryDraft : undefined}
            onDiscard={draftState ? onDiscard : undefined}
          />
        </div>
      </TaskSheetBody>
      <TaskSheetFooter>
        {state.error || uploadError ? (
          <Alert variant="destructive">
            <AlertDescription>{uploadError || state.error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" name="mode" value="fields" size="lg" className="w-full" disabled={busy || queueing || queued || (needsPhoto && !photo)}>
          {uploading && !photoSent ? "Sending photo…" : busy ? "Saving…" : queued ? "Waiting for a connection" : "Mark done"}
        </Button>
        {kind === "counter_or_confirmation" ? (
          <Button type="submit" name="mode" value="confirm" variant="outline" className="w-full" disabled={busy || queueing || queued}>
            I hit my target (no count)
          </Button>
        ) : null}
      </TaskSheetFooter>
    </form>
  )
}

function isCompleteLocalEvidence(draft: TaskDraft): boolean {
  if (draft.evidenceKind === "photo" || (draft.evidenceKind === "journal_or_photo" && draft.photo)) return Boolean(draft.photo)
  const fields = draft.fields
  const withinTextRange = (value: unknown, min: number, max: number) =>
    typeof value === "string" && value.trim().length >= min && value.trim().length <= max
  if (draft.evidenceKind === "journal_or_photo") return withinTextRange(fields.note, 1, 500)
  if (draft.evidenceKind === "book_title") return withinTextRange(fields.book_title, 1, 120)
    && withinTextRange(fields.quantity, 1, 60) && withinTextRange(fields.summary, 1, 500)
  if (draft.evidenceKind === "counter_or_confirmation") return fields.confirmed === true
    || (typeof fields.count === "number" && Number.isInteger(fields.count) && fields.count >= 1 && fields.count <= 50)
  if (draft.evidenceKind === "written_response") return withinTextRange(fields.text, 1, 500)
  return typeof fields.minutes === "number" && Number.isInteger(fields.minutes) && fields.minutes >= 1 && fields.minutes <= 600
    && withinTextRange(fields.note, 1, 500)
}

function Field({
  id,
  label,
  hint,
  multiline,
  type = "text",
  maxLength = 500,
  value,
  onChange,
}: {
  id: string
  label: string
  hint?: string
  multiline?: boolean
  type?: string
  maxLength?: number
  value?: string
  onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => void
}) {
  const inputId = `task-${id}`
  return (
    <div className="space-y-2">
      <Label htmlFor={inputId}>{label}</Label>
      {multiline ? (
        <Textarea id={inputId} rows={3} maxLength={maxLength} value={value ?? ""} onChange={onChange} aria-describedby={hint ? `${inputId}-hint` : undefined} />
      ) : (
        <Input
          id={inputId}
          type={type}
          inputMode={type === "number" ? "numeric" : undefined}
          maxLength={type === "number" ? undefined : maxLength}
          value={value ?? ""}
          onChange={onChange}
          aria-describedby={hint ? `${inputId}-hint` : undefined}
        />
      )}
      {hint ? (
        <p id={`${inputId}-hint`} className="text-muted-foreground text-sm">
          {hint}
        </p>
      ) : null}
    </div>
  )
}

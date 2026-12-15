"use client"

import * as React from "react"

import { PhotoProofField } from "@/components/domain/photo-proof-field"
import { OfflineTaskStatus, type LocalDraftState } from "@/components/domain/offline-task-status"
import { TaskList, type TaskRow } from "@/components/domain/task-list"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { completeTask, submitTaskEvidence, type CompleteState } from "@/features/today/actions"
import { getBrowserTaskDraftStore, type TaskDraft, type TaskDraftStore, type TaskEvidenceKind } from "@/features/offline/drafts"
import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { newId } from "@/lib/util/id"
import type { TodayTask } from "@/features/today/queries"
import { SLOT_LABELS } from "@/lib/challenge/slots"

/** Today's checklist with a one-tap drawer per task (kit: "one-tap task drawer"). */
export function TodayTasks({ tasks, userId }: { tasks: TodayTask[]; userId: string }) {
  const [openId, setOpenId] = React.useState<string | null>(null)
  const [announcement, setAnnouncement] = React.useState("")
  const [drafts, setDrafts] = React.useState<TaskDraft[]>([])
  const [activeDraft, setActiveDraft] = React.useState<TaskDraft | null>(null)
  const [storageUnavailable, setStorageUnavailable] = React.useState(false)
  const [store] = React.useState<TaskDraftStore | null>(() => {
    if (typeof window === "undefined") return null
    try { return getBrowserTaskDraftStore() } catch { return null }
  })
  const [retryOwnerId] = React.useState(createRetryOwnerId)
  const retryingRef = React.useRef(false)
  const recoveryTimerRef = React.useRef<number | null>(null)
  const open = tasks.find((t) => t.id === openId) ?? null

  React.useEffect(() => () => {
    if (recoveryTimerRef.current !== null) window.clearTimeout(recoveryTimerRef.current)
  }, [])

  React.useEffect(() => {
    let alive = true
    try {
      if (!store) throw new Error("offline_storage_unavailable")
      void store.listForUser(userId).then((items) => {
        if (alive) setDrafts(items)
      }).catch(() => {
        if (alive) queueMicrotask(() => setStorageUnavailable(true))
      })
    } catch {
      queueMicrotask(() => setStorageUnavailable(true))
    }
    return () => { alive = false }
  }, [store, userId])

  React.useEffect(() => {
    const retryPending = async () => {
      if (!navigator.onLine || retryingRef.current || !store) return
      retryingRef.current = true
      try {
        const allowedTaskIds = new Set(tasks.map((task) => task.id))
        const retryableDrafts = (await store.listForUser(userId)).filter(
          (draft) => (draft.status === "pending" || draft.status === "retrying") && allowedTaskIds.has(draft.taskId),
        )
        for (const candidate of retryableDrafts) {
          if (!navigator.onLine) break
          const claimed = await store.claimPending(userId, candidate.taskId, retryOwnerId)
          if (!claimed) continue
          setDrafts((items) => [...items.filter((item) => item.taskId !== claimed.taskId), claimed])
          setActiveDraft((current) => current?.taskId === claimed.taskId ? claimed : current)
          let processingDraft = claimed
          const leaseHeartbeat = window.setInterval(() => {
            void store.renewRetryLease(userId, claimed.taskId, retryOwnerId).catch(() => setStorageUnavailable(true))
          }, 20_000)
          try {
            let fields: Record<string, unknown> = { ...claimed.fields }
            if (claimed.photo) {
              let intentId = claimed.uploadIntentId
              if (!intentId) {
                const body = new FormData()
                body.set("taskId", claimed.taskId)
                body.set("file", new File([claimed.photo], "proof.jpg", { type: "image/jpeg" }))
                const response = await fetch("/api/proof", { method: "POST", body })
                const result = (await response.json().catch(() => ({}))) as { intentId?: string }
                if (!response.ok || !result.intentId) throw new Error("upload_failed")
                intentId = result.intentId
                processingDraft = await store.put({ ...claimed, uploadIntentId: intentId })
                setDrafts((items) => [...items.filter((item) => item.taskId !== claimed.taskId), processingDraft])
                setActiveDraft((current) => current?.taskId === claimed.taskId ? processingDraft : current)
              }
              fields = claimed.evidenceKind === "journal_or_photo"
                ? { intent_id: intentId, shared: false }
                : { intent_id: intentId, shared: claimed.photoShared }
            }
            const receipt = await submitTaskEvidence({
              taskId: claimed.taskId,
              idempotencyKey: claimed.idempotencyKey,
              fields,
            })
            if (receipt.error || receipt.xp === undefined) throw new Error(receipt.errorCode ?? "submission_failed")
            await store.remove(userId, claimed.taskId)
            setDrafts((items) => items.filter((item) => item.taskId !== claimed.taskId))
            setOpenId((current) => current === claimed.taskId ? null : current)
            setAnnouncement(`Task done: +${receipt.xp} XP, ${receipt.xpToday} XP today.`)
          } catch (error) {
            const failed: TaskDraft = {
              ...processingDraft,
              status: "failed",
              lastError: error instanceof Error && ["upload_failed", "deadline_passed", "invalid_proof"].includes(error.message)
                ? error.message
                : "submission_failed",
            }
            if (failed.lastError === "invalid_proof") delete failed.uploadIntentId
            await store.put(failed)
            setDrafts((items) => [...items.filter((item) => item.taskId !== failed.taskId), failed])
            setActiveDraft((current) => current?.taskId === failed.taskId ? failed : current)
          } finally {
            window.clearInterval(leaseHeartbeat)
          }
        }
      } catch {
        setStorageUnavailable(true)
      } finally {
        retryingRef.current = false
        if (store) {
          void store.listForUser(userId).then((items) => {
            if (items.some((draft) => draft.status === "retrying")) {
              if (recoveryTimerRef.current !== null) window.clearTimeout(recoveryTimerRef.current)
              recoveryTimerRef.current = window.setTimeout(() => {
                recoveryTimerRef.current = null
                if (navigator.onLine) void retryPending()
              }, 60_100)
            }
          }).catch(() => setStorageUnavailable(true))
        }
      }
    }
    const onOnline = () => { void retryPending() }
    window.addEventListener("online", onOnline)
    void retryPending()
    return () => {
      window.removeEventListener("online", onOnline)
    }
  }, [drafts, retryOwnerId, store, tasks, userId])

  const saveDraftInList = React.useCallback((draft: TaskDraft) => {
    setDrafts((items) => [...items.filter((item) => item.taskId !== draft.taskId), draft])
    setActiveDraft(draft)
  }, [])

  const removeDraftFromList = React.useCallback((taskId: string) => {
    setDrafts((items) => items.filter((item) => item.taskId !== taskId))
    setActiveDraft(null)
  }, [])

  const openTask = async (row: TaskRow) => {
    try {
      const draft = await store?.get(userId, row.id)
      setActiveDraft(draft ?? drafts.find((item) => item.taskId === row.id) ?? null)
    } catch {
      setStorageUnavailable(true)
      setActiveDraft(drafts.find((item) => item.taskId === row.id) ?? null)
    }
    setOpenId(row.id)
  }

  const discardDraft = async (taskId: string) => {
    try {
      await store?.remove(userId, taskId)
    } catch {
      setStorageUnavailable(true)
      return
    }
    removeDraftFromList(taskId)
    setOpenId(null)
  }

  const rows: TaskRow[] = tasks.map((task) => ({
    ...task,
    offlineStatus: drafts.find((draft) => draft.taskId === task.id)?.status,
  }))

  return (
    <>
      <TaskList rows={rows} onOpen={openTask} />
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <Drawer open={Boolean(open)} onOpenChange={(isOpen) => !isOpen && setOpenId(null)}>
        <DrawerContent>
          {open ? (
            <TaskForm
              key={`${open.id}:${activeDraft?.status === "retrying" || activeDraft?.status === "failed" ? activeDraft.status : "stable"}`}
              task={open}
              userId={userId}
              draft={activeDraft}
              store={store}
              storageUnavailable={storageUnavailable}
              onDraftChange={saveDraftInList}
              onDiscard={() => discardDraft(open.id)}
              onDone={(message) => {
                void discardDraft(open.id)
                setAnnouncement(message)
                setOpenId(null)
              }}
            />
          ) : null}
        </DrawerContent>
      </Drawer>
    </>
  )
}

function TaskForm({
  task,
  userId,
  draft,
  store,
  storageUnavailable,
  onDraftChange,
  onDiscard,
  onDone,
}: {
  task: TodayTask
  userId: string
  draft: TaskDraft | null
  store: TaskDraftStore | null
  storageUnavailable: boolean
  onDraftChange: (draft: TaskDraft) => void
  onDiscard: () => void
  onDone: (message: string) => void
}) {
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
    kind === "journal_or_photo" && draft && (draft.photo || !("note" in draft.fields)) ? "photo" : "note",
  )
  const isNutritionPhoto = kind === "journal_or_photo" && nutritionEvidence === "photo"
  const needsPhoto = kind === "photo" || isNutritionPhoto
  const [draftState, setDraftState] = React.useState<TaskDraft | null>(draft)
  const [draftStatus, setDraftStatus] = React.useState<LocalDraftState | undefined>(draft?.status ?? (storageUnavailable ? "save_failed" : undefined))
  const [hasEdits, setHasEdits] = React.useState(false)
  const [keepPhotoLocally, setKeepPhotoLocally] = React.useState(Boolean(draft?.photo))
  const [editRevision, setEditRevision] = React.useState(0)
  const draftWriteChain = React.useRef<Promise<void>>(Promise.resolve())

  React.useEffect(() => {
    if (state.xp !== undefined) onDone(`${label} done: +${state.xp} XP, ${state.xpToday} XP today.`)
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
  const [shared, setShared] = React.useState(kind === "photo" ? (draft?.photoShared ?? true) : false)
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
      photoShared: kind === "photo" ? shared : false,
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
        setUploadError("To retry this photo offline, select “Keep this photo on this device for offline retry” first.")
        return
      }
      const offlineDraft: TaskDraft = {
        userId,
        taskId: task.id,
        evidenceKind: kind as TaskEvidenceKind,
        idempotencyKey,
        fields: evidence as TaskDraft["fields"],
        ...(needsPhoto && photo ? { photo } : {}),
        photoShared: kind === "photo" ? shared : false,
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
      void writeDraft(offlineDraft).then((saved) => {
        setDraftState(saved)
        setDraftStatus(saved.status)
        setUploadError("")
        onDraftChange(saved)
      }).catch(() => setDraftStatus("save_failed"))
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
      form.set("fields", JSON.stringify(kind === "photo" ? { intent_id: result.intentId, shared } : { intent_id: result.intentId, shared: false }))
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

  return (
    // DrawerContent caps its height (80vh); the form scrolls inside it so "Mark done" stays reachable (review T-102 R3).
    <form action={submit} className="mx-auto min-h-0 w-full max-w-md flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 pb-6">
      <DrawerHeader className="px-0 text-left">
        <DrawerTitle>{label}</DrawerTitle>
        <DrawerDescription>
          Your goal: {task.target}
          {task.minutes ? ` (${task.minutes} min)` : ""} · {task.xp} XP
        </DrawerDescription>
      </DrawerHeader>
      <input type="hidden" name="taskId" value={task.id} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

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
      ) : kind === "photo" ? (
        <>
          {/* Locked while sending: the photo and the sharing choice that go out must be the ones on screen (review 03 R1). */}
          <PhotoProofField photo={photo} onChange={(selected) => { setPhoto(selected); markEdited() }} disabled={uploading || pending} />
          {photo ? (
            <>
              <PhotoRetentionChoice checked={keepPhotoLocally} disabled={uploading || pending} onChange={(checked) => { setKeepPhotoLocally(checked); markEdited() }} />
              {!keepPhotoLocally ? <p className="text-muted-foreground text-sm">The photo stays in memory only. Select it again if you leave before it uploads.</p> : null}
            </>
          ) : draftState?.evidenceKind === "photo" ? (
            <p className="text-muted-foreground text-sm">This photo wasn&apos;t saved on this device. Choose it again before retrying.</p>
          ) : null}
          <label className="group has-[:focus-visible]:ring-ring/50 has-[:disabled]:opacity-60 relative flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 has-[:focus-visible]:ring-[3px]">
            {/* The real checkbox covers the whole row (44px target); the box on the right shows its state. */}
            <input
              type="checkbox"
              checked={shared}
              onChange={(event) => { setShared(event.target.checked); markEdited() }}
              disabled={uploading || pending}
              className="absolute inset-0 size-full cursor-pointer appearance-none rounded-lg opacity-0"
            />
            <span>
              <span className="block font-medium">Share with squad</span>
              <span className="text-muted-foreground block text-sm">Off keeps this photo private to you.</span>
            </span>
            <span aria-hidden="true" className="border-primary group-has-[:checked]:bg-primary flex size-5 shrink-0 items-center justify-center rounded border">
              <svg viewBox="0 0 16 16" className="text-primary-foreground size-3.5 opacity-0 group-has-[:checked]:opacity-100" fill="none" stroke="currentColor" strokeWidth="2.5">
                <path d="M3 8.5 6.5 12 13 4.5" />
              </svg>
            </span>
          </label>
        </>
      ) : kind === "journal_or_photo" ? (
        <>
          <div aria-label="Meal evidence" className="grid grid-cols-2 gap-2" role="group">
            <Button
              type="button"
              variant={nutritionEvidence === "note" ? "default" : "outline"}
              aria-pressed={nutritionEvidence === "note"}
              className="min-h-11"
              onClick={() => {
                setNutritionEvidence("note")
                setPhoto(null)
                setUploadError("")
                markEdited()
              }}
            >
              Use a note
            </Button>
            <Button
              type="button"
              variant={nutritionEvidence === "photo" ? "default" : "outline"}
              aria-pressed={nutritionEvidence === "photo"}
              className="min-h-11"
              onClick={() => {
                setNutritionEvidence("photo")
                setPhoto(null)
                setUploadError("")
                markEdited()
              }}
            >
              Use a photo instead
            </Button>
          </div>
          {nutritionEvidence === "note" ? (
            <Field id="note" label="What you ate" hint="A short meal log is enough." multiline value={values.note} onChange={set("note")} />
          ) : (
            <div className="space-y-2">
              <p className="text-muted-foreground text-sm">This photo stays private to you.</p>
              <PhotoProofField photo={photo} onChange={(selected) => { setPhoto(selected); markEdited() }} disabled={uploading || pending} />
              {photo ? (
                <>
                  <PhotoRetentionChoice checked={keepPhotoLocally} disabled={uploading || pending} onChange={(checked) => { setKeepPhotoLocally(checked); markEdited() }} />
                  {!keepPhotoLocally ? <p className="text-muted-foreground text-sm">The photo stays in memory only. Select it again if you leave before it uploads.</p> : null}
                </>
              ) : draftState?.evidenceKind === "journal_or_photo" && !("note" in draftState.fields) ? (
                <p className="text-muted-foreground text-sm">This photo wasn&apos;t saved on this device. Choose it again before retrying.</p>
              ) : null}
            </div>
          )}
        </>
      ) : (
        <>
          <Field id="minutes" label="Minutes" type="number" value={values.minutes} onChange={set("minutes")} />
          <Field id="note" label="What you worked on" multiline value={values.note} onChange={set("note")} />
        </>
      )}

      {state.error || uploadError ? (
        <Alert variant="destructive">
          <AlertDescription>{uploadError || state.error}</AlertDescription>
        </Alert>
      ) : null}
      <OfflineTaskStatus
        status={storageUnavailable && !draftState ? "save_failed" : hasEdits ? "saving" : draftStatus}
        errorCode={draftState?.lastError}
        onRetry={draftStatus === "failed" && draftState?.lastError !== "deadline_passed" ? retryDraft : undefined}
        onDiscard={draftState ? onDiscard : undefined}
      />
      <Button type="submit" name="mode" value="fields" className="h-11 w-full" disabled={pending || uploading || (needsPhoto && !photo)}>
        {uploading && !photoSent ? "Sending photo…" : uploading || pending ? "Saving…" : "Mark done"}
      </Button>
      {kind === "counter_or_confirmation" ? (
      <Button type="submit" name="mode" value="confirm" variant="outline" className="h-11 w-full" disabled={pending || uploading}>
          I hit my target (no count)
        </Button>
      ) : null}
    </form>
  )
}

function createRetryOwnerId(): string {
  if (typeof window === "undefined") return "server"
  try {
    const storageKey = "locked75-offline-retry-owner"
    const existing = window.sessionStorage.getItem(storageKey)
    if (existing) return existing
    const created = newId()
    window.sessionStorage.setItem(storageKey, created)
    return created
  } catch {
    return newId()
  }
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

function PhotoRetentionChoice({ checked, disabled, onChange }: { checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <label className="group has-[:focus-visible]:ring-ring/50 has-[:disabled]:opacity-60 relative flex min-h-12 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 has-[:focus-visible]:ring-[3px]">
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-lg opacity-0"
        aria-label="Keep photo on this device for offline retry"
      />
      <span className="text-sm">Keep this photo on this device for offline retry.</span>
      <span aria-hidden="true" className="border-primary group-has-[:checked]:bg-primary flex size-5 shrink-0 items-center justify-center rounded border">
        <svg viewBox="0 0 16 16" className="text-primary-foreground size-3.5 opacity-0 group-has-[:checked]:opacity-100" fill="none" stroke="currentColor" strokeWidth="2.5">
          <path d="M3 8.5 6.5 12 13 4.5" />
        </svg>
      </span>
    </label>
  )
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
        <Textarea id={inputId} rows={3} maxLength={maxLength} value={value ?? ""} onChange={onChange} aria-describedby={hint ? `${inputId}-hint` : undefined} className="min-h-11 text-base" />
      ) : (
        <Input
          id={inputId}
          type={type}
          inputMode={type === "number" ? "numeric" : undefined}
          maxLength={type === "number" ? undefined : maxLength}
          value={value ?? ""}
          onChange={onChange}
          aria-describedby={hint ? `${inputId}-hint` : undefined}
          className="h-11 text-base"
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

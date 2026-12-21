"use client"

import { Camera, Check, CircleCheck, LoaderCircle, Lock, RotateCcw, Users, X } from "lucide-react"
import * as React from "react"

import { PhotoProofField } from "@/components/domain/photo-proof-field"
import { OfflineTaskStatus, type LocalDraftState } from "@/components/domain/offline-task-status"
import { TaskList, type TaskRow } from "@/components/domain/task-list"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { completeTask, submitTaskEvidence, type CompleteState } from "@/features/today/actions"
import { getBrowserTaskDraftStore, type TaskDraft, type TaskDraftStore, type TaskEvidenceKind } from "@/features/offline/drafts"
import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { newId } from "@/lib/util/id"
import type { TodayTask } from "@/features/today/queries"
import { SLOT_LABELS } from "@/lib/challenge/slots"

type PhotoPhase = "idle" | "sending" | "saving"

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
  const [phase, setPhase] = React.useState<PhotoPhase>("idle")
  const trigger = React.useRef<HTMLButtonElement | null>(null)
  const receipt = React.useRef<HTMLDivElement | null>(null)
  const open = tasks.find((t) => t.id === openId) ?? null
  const isPhoto = open?.evidence[0] === "photo"

  function finish(message: string) {
    setPhase("idle")
    setAnnouncement(message)
    setOpenId(null)
  }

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
            const synced = SLOT_LABELS[tasks.find((task) => task.id === claimed.taskId)?.slotId ?? ""]?.title ?? "Task"
            setAnnouncement(`${synced} done · +${receipt.xp} XP`)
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

  // Reading the draft is async: a slower read from an earlier tap must not open its task over a later one.
  const openRequest = React.useRef(0)
  const openTask = async (row: TaskRow) => {
    const request = ++openRequest.current
    let draft: TaskDraft | null
    try {
      draft = (await store?.get(userId, row.id)) ?? drafts.find((item) => item.taskId === row.id) ?? null
    } catch {
      setStorageUnavailable(true)
      draft = drafts.find((item) => item.taskId === row.id) ?? null
    }
    if (request !== openRequest.current) return
    setActiveDraft(draft)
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
      <div ref={receipt} role="status" tabIndex={-1} className="empty:sr-only focus:outline-none">
        {announcement && (
          <p className="bg-success/10 flex items-center gap-2 rounded-xl px-3 py-3 text-sm font-medium">
            <CircleCheck className="text-success size-5 shrink-0" aria-hidden="true" />
            {announcement}
          </p>
        )}
      </div>
      <TaskList rows={rows} onOpen={(row, button) => {
        trigger.current = button
        setAnnouncement("")
        void openTask(row)
      }} />
      {/* Keep the submission attached to its drawer until the server responds. */}
      <Drawer open={Boolean(open)} autoFocus={isPhoto} dismissible={phase === "idle"} onOpenChange={(isOpen) => !isOpen && setOpenId(null)}>
        <DrawerContent
          className="motion-reduce:animate-none! motion-reduce:transition-none! data-[vaul-drawer-direction=bottom]:rounded-t-3xl [&>div:first-child]:mt-3 [&>div:first-child]:h-1 [&>div:first-child]:w-10 [&>div:first-child]:bg-border"
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // A completed task is no longer a button after the server refresh.
            const opener = trigger.current
            if (opener?.isConnected) opener.focus()
            else receipt.current?.focus()
          }}
        >
          {open && (() => {
            const draftProps: DraftProps = {
              userId,
              draft: activeDraft,
              store,
              storageUnavailable,
              onDraftChange: saveDraftInList,
              onDiscard: () => discardDraft(open.id),
            }
            // Remount when a retry starts or fails so the form shows the stored draft, not stale local state.
            const key = `${open.id}:${phase === "idle" && (activeDraft?.status === "retrying" || activeDraft?.status === "failed") ? activeDraft.status : "stable"}`
            const onDone = (message: string) => {
              void discardDraft(open.id)
              finish(message)
            }
            return isPhoto ? (
              <PhotoTaskForm key={key} task={open} onDone={onDone} phase={phase} setPhase={setPhase} {...draftProps} />
            ) : (
              <TaskForm key={key} task={open} onDone={onDone} {...draftProps} />
            )
          })()}
        </DrawerContent>
      </Drawer>
    </>
  )
}

/** Local-draft wiring shared by both drawers (T-005): the stored draft, its store and where changes go. */
type DraftProps = {
  userId: string
  draft: TaskDraft | null
  store: TaskDraftStore | null
  storageUnavailable: boolean
  onDraftChange: (draft: TaskDraft) => void
  onDiscard: () => void
}

type TaskFormProps = DraftProps & { task: TodayTask; onDone: (message: string) => void }

type PhotoTaskFormProps = TaskFormProps & { phase: PhotoPhase; setPhase: (phase: PhotoPhase) => void }

function PhotoTaskForm({ task, onDone, phase, setPhase, userId, draft, store, storageUnavailable, onDraftChange, onDiscard }: PhotoTaskFormProps) {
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
  const draftWriteChain = React.useRef<Promise<unknown>>(Promise.resolve())
  const busy = phase !== "idle"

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
    putDraft(next)
  }

  function putDraft(next: TaskDraft) {
    if (!store) {
      setDraftStatus("save_failed")
      return
    }
    const write = draftWriteChain.current.then(() => store.put(next))
    draftWriteChain.current = write.catch(() => undefined)
    setDraftStatus("saving")
    void write.then((saved) => {
      setDraftState(saved)
      setDraftStatus(saved.status)
      onDraftChange(saved)
    }, () => setDraftStatus("save_failed"))
  }

  // The photo field reports a prepared photo from a handler made before it started preparing, so merge each change
  // into the latest choice (a ref), never into that render's values: a Share toggle made meanwhile must stay.
  const choiceRef = React.useRef({ photo, shared, keep: keepPhotoLocally })

  function edit(change: Partial<{ photo: File | null; shared: boolean; keep: boolean }>) {
    const choice = { ...choiceRef.current, ...change }
    choiceRef.current = choice
    setPhoto(choice.photo)
    setShared(choice.shared)
    setKeepPhotoLocally(choice.keep)
    setError("")
    writeDraft(choice)
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !photo) return
    if (!navigator.onLine) {
      // Offline: queue the kept photo as pending. No XP until the server accepts it after reconnecting.
      if (!keepPhotoLocally) {
        setError("To retry this photo offline, select “Keep this photo on this device for offline retry” first.")
        return
      }
      setError("")
      writeDraft({ photo, shared, keep: true }, "pending")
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
      onDone(`${label} proof accepted · +${receipt.xp} XP`)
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
    putDraft(pendingDraft)
  }

  const status = phase === "sending" ? "Sending photo…" : phase === "saving" ? "Saving…" : null
  return (
    <form onSubmit={submit} className="relative mx-auto min-h-0 w-full max-w-md space-y-4 overflow-y-auto overscroll-contain px-4 pt-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
      <input type="hidden" name="taskId" value={task.id} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
      <DrawerHeader className="relative p-0 pr-12 text-left!">
        <DrawerTitle className="text-xl tracking-tight">{label}</DrawerTitle>
        <DrawerDescription className="wrap-anywhere">{task.target} · {task.xp} XP</DrawerDescription>
      </DrawerHeader>
      <div className="space-y-3 [&_button]:min-h-12 [&_button]:rounded-xl [&_button]:px-2 [&_img]:max-h-[min(26dvh,14rem)] [&_img]:bg-muted [&_p:empty]:hidden">
        <div role="status" className="flex items-center gap-2 text-sm font-medium">
          {photo && !busy && !error ? <Check className="size-4" aria-hidden="true" /> : <Camera className="size-4" aria-hidden="true" />}
          {busy || error ? "Photo preview" : photo ? "Photo ready" : "Photo required"}
        </div>
        <PhotoProofField photo={photo} disabled={busy} onChange={(file) => edit({ photo: file })} />
        {photo ? (
          <>
            <PhotoRetentionChoice checked={keepPhotoLocally} disabled={busy} onChange={(checked) => edit({ keep: checked })} />
            {!keepPhotoLocally ? <p className="text-muted-foreground text-sm">The photo stays in memory only. Select it again if you leave before it uploads.</p> : null}
          </>
        ) : draftState ? (
          <p className="text-muted-foreground text-sm">This photo wasn&apos;t saved on this device. Choose it again before retrying.</p>
        ) : null}
      </div>
      <label className="bg-muted/50 has-focus-visible:ring-ring relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl p-3 has-focus-visible:ring-2">
        <input
          type="checkbox"
          checked={shared}
          onChange={(event) => edit({ shared: event.target.checked })}
          disabled={busy}
          className="absolute inset-0 size-full cursor-pointer appearance-none rounded-xl opacity-0"
        />
        {shared ? <Users className="size-5 shrink-0" aria-hidden="true" /> : <Lock className="size-5 shrink-0" aria-hidden="true" />}
        <span className="flex-1">
          <span className="block font-medium">Share with squad</span>
          <span className="text-foreground/75 block text-sm">{shared ? "Your squad can see this photo." : "Only you can see this photo."}</span>
        </span>
        <span aria-hidden="true" className={`flex h-6 w-10 shrink-0 rounded-full p-1 ${shared ? "bg-primary justify-end" : "bg-muted-foreground justify-start"}`}>
          <span className="bg-background size-4 rounded-full" />
        </span>
      </label>
      {error && (
        <Alert className="border-destructive/50">
          <AlertDescription className="text-foreground">{error}</AlertDescription>
        </Alert>
      )}
      <OfflineTaskStatus
        status={storageUnavailable && !draftState ? "save_failed" : draftStatus}
        errorCode={draftState?.lastError}
        onRetry={!busy && draftStatus === "failed" && draftState?.lastError !== "deadline_passed" ? retryDraft : undefined}
        onDiscard={draftState && !busy ? () => { void draftWriteChain.current.then(onDiscard) } : undefined}
      />
      <div className="space-y-2">
        <Button type="submit" className="h-12 w-full rounded-xl text-base" disabled={busy || !photo}>
          {busy ? <LoaderCircle className="motion-safe:animate-spin" aria-hidden="true" /> : error ? <RotateCcw aria-hidden="true" /> : null}
          <span aria-live="polite">{status ?? (error ? "Retry upload" : "Submit photo")}</span>
        </Button>
        <p className="text-muted-foreground text-center text-sm">XP counts once your proof is accepted.</p>
      </div>
      <DrawerClose asChild>
        <Button type="button" variant="ghost" disabled={busy} className="absolute top-3 right-3 size-11 rounded-full" aria-label="Close photo proof">
          <X className="size-5" aria-hidden="true" />
        </Button>
      </DrawerClose>
    </form>
  )
}

function TaskForm({ task, userId, draft, store, storageUnavailable, onDraftChange, onDiscard, onDone }: TaskFormProps) {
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
    if (state.xp !== undefined) onDone(`${label} done · +${state.xp} XP`)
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
              <label className="bg-muted/50 has-focus-visible:ring-ring relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl p-3 has-focus-visible:ring-2">
                <input
                  type="checkbox"
                  aria-label="Share with squad"
                  checked={shared}
                  onChange={(event) => { setShared(event.target.checked); markEdited() }}
                  disabled={uploading || pending}
                  className="absolute inset-0 size-full cursor-pointer appearance-none rounded-xl opacity-0"
                />
                {shared ? <Users className="size-5 shrink-0" aria-hidden="true" /> : <Lock className="size-5 shrink-0" aria-hidden="true" />}
                <span className="flex-1">
                  <span className="block font-medium">Share with squad</span>
                  <span className="text-foreground/75 block text-sm">{shared ? "Your squad can see this photo." : "Only you can see this photo."}</span>
                </span>
              </label>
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

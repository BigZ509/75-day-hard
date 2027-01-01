"use client"

import { Check } from "lucide-react"
import * as React from "react"

import { LogTaskSheet } from "@/components/domain/log-task-sheet"
import { PerfectDay, usePerfectDay } from "@/components/domain/perfect-day"
import { PhotoTaskSheet, type PhotoPhase } from "@/components/domain/photo-task-sheet"
import { TaskFrames } from "@/components/domain/task-frames"
import type { DraftProps } from "@/components/domain/task-sheet"
import { usePickerInputs } from "@/components/domain/use-photo-picker"
import { Drawer, DrawerContent } from "@/components/ui/drawer"
import { submitTaskEvidence } from "@/features/today/actions"
import { getBrowserTaskDraftStore, type TaskDraft, type TaskDraftStore } from "@/features/offline/drafts"
import { newId } from "@/lib/util/id"
import type { TodayTask } from "@/features/today/queries"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import type { TaskPhoto } from "@/lib/feed/photos"

/** How long an accepted task stays announced on screen */
const RECEIPT_MS = 6_000

interface TodayTasksProps {
  tasks: TodayTask[]
  /** The member's own photos by task id; a finished frame opens its photo in the page's viewer */
  photos: ReadonlyMap<string, TaskPhoto>
  userId: string
  squadName: string
  /** For the perfect-day page */
  day: number
  streak: number
  streakProvisional: boolean
}

/**
 * Today's eight frames, the sheet each one opens, and the drafts behind them. An open photo task goes straight to the
 * phone's camera or library; the sheet follows with the photo in it.
 */
export function TodayTasks({ tasks, photos, userId, squadName, day, streak, streakProvisional }: TodayTasksProps) {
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
  /** The task the server accepted last on this page: its picture develops, and focus goes there */
  const [acceptedId, setAcceptedId] = React.useState<string | null>(null)
  const frames = React.useRef<HTMLOListElement>(null)
  /** What the sheet starts with when a photo was picked from the frame itself */
  const [picked, setPicked] = React.useState<{ taskId: string; file: File | null } | null>(null)
  const open = tasks.find((t) => t.id === openId) ?? null
  const isPhoto = open?.evidence[0] === "photo"

  const { moment, accepted: finishedOne, close: closeMoment } = usePerfectDay(tasks)
  const focusAccepted = () => {
    const frame = acceptedId ? frames.current?.querySelector<HTMLElement>(`[data-task="${acceptedId}"]`) : null
    frame?.focus()
    return frame !== null && frame !== undefined
  }

  /** One accepted task, from the sheet or from an offline retry. The server has confirmed it. */
  const accepted = React.useCallback((taskId: string, message: string) => {
    setAcceptedId(taskId)
    setAnnouncement(message)
    finishedOne(taskId)
  }, [finishedOne])

  React.useEffect(() => {
    if (!announcement) return
    const timer = window.setTimeout(() => setAnnouncement(""), RECEIPT_MS)
    return () => window.clearTimeout(timer)
  }, [announcement])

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
              // The audience the member chose, for every kind of photo (T-110, criterion 22).
              fields = { intent_id: intentId, shared: claimed.photoShared }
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
            accepted(claimed.taskId, `${synced} done, +${receipt.xp} XP`)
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
  }, [accepted, drafts, retryOwnerId, store, tasks, userId])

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
  const openTask = async (taskId: string) => {
    const request = ++openRequest.current
    let draft: TaskDraft | null
    try {
      draft = (await store?.get(userId, taskId)) ?? drafts.find((item) => item.taskId === taskId) ?? null
    } catch {
      setStorageUnavailable(true)
      draft = drafts.find((item) => item.taskId === taskId) ?? null
    }
    if (request !== openRequest.current) return
    setActiveDraft(draft)
    setOpenId(taskId)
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

  // The phone only opens its camera or library directly in the tap, so nothing is awaited before `openCamera`: which task
  // it was for is remembered, and the sheet opens when a photo comes back. Cancelling changes nothing.
  const pickFor = React.useRef<string | null>(null)
  const { openCamera, openLibrary, inputs } = usePickerInputs(
    (file) => {
      const taskId = pickFor.current
      if (!taskId) return
      setPicked({ taskId, file })
      void openTask(taskId)
    },
    { camera: "Take photo for a task", library: "Choose photo for a task" }
  )

  const from = (taskId: string, button: HTMLButtonElement) => {
    trigger.current = button
    pickFor.current = taskId
    setAnnouncement("")
    setPicked(null)
  }

  return (
    <>
      {inputs}
      {/* Fixed, so nothing on the page moves; it never takes a tap. */}
      <div role="status" className="pointer-events-none fixed inset-x-0 top-[calc(0.5rem+env(safe-area-inset-top))] z-60 mx-auto max-w-md px-2 empty:hidden">
        {announcement ? (
          <p className="bg-foreground text-background flex min-h-14 items-center gap-2.5 rounded-full px-5 py-3 font-semibold shadow-lg">
            <Check className="size-5 shrink-0" aria-hidden="true" />
            {announcement}
          </p>
        ) : null}
      </div>
      <TaskFrames
        ref={frames}
        tasks={tasks}
        photos={photos}
        draftOf={(taskId) => drafts.find((draft) => draft.taskId === taskId)}
        freshId={acceptedId}
        onOpen={(taskId, button) => {
          from(taskId, button)
          void openTask(taskId)
        }}
        onCamera={(taskId, button) => {
          from(taskId, button)
          openCamera()
        }}
        onLibrary={(taskId, button) => {
          from(taskId, button)
          openLibrary()
        }}
      />
      {/* Keep the submission attached to its drawer until the server responds. */}
      <Drawer open={Boolean(open)} dismissible={phase === "idle"} onOpenChange={(isOpen) => !isOpen && setOpenId(null)}>
        <DrawerContent
          onOpenAutoFocus={(event) => {
            // The first useful control, not "Close"; a text field never opens the keyboard by itself.
            event.preventDefault()
            const sheet = event.currentTarget as HTMLElement
            ;(sheet.querySelector<HTMLElement>("[data-first-focus]") ?? sheet).focus()
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault()
            // A finished task is no longer a button after the server refresh: its frame takes the focus instead. Only when
            // this sheet was about that task: closing another one goes back to the frame it was opened from.
            if (!(acceptedId === pickFor.current && focusAccepted()) && trigger.current?.isConnected) trigger.current.focus()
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
            const firstPhoto = picked?.taskId === open.id ? picked.file : null
            // Remount when a retry starts or fails so the form shows the stored draft, not stale local state.
            const key = `${open.id}:${phase === "idle" && (activeDraft?.status === "retrying" || activeDraft?.status === "failed") ? activeDraft.status : "stable"}`
            const onDone = (message: string) => {
              void discardDraft(open.id)
              setPhase("idle")
              setOpenId(null)
              accepted(open.id, message)
            }
            return isPhoto ? (
              <PhotoTaskSheet key={key} task={open} squadName={squadName} firstPhoto={firstPhoto} onDone={onDone} phase={phase} setPhase={setPhase} {...draftProps} />
            ) : (
              <LogTaskSheet key={key} task={open} squadName={squadName} firstPhoto={firstPhoto} startWithPhoto={Boolean(firstPhoto)} onDone={onDone} {...draftProps} />
            )
          })()}
        </DrawerContent>
      </Drawer>
      <PerfectDay
        frames={moment}
        day={day}
        xp={(moment ?? []).reduce((sum, task) => sum + task.xp, 0)}
        streak={streak}
        streakProvisional={streakProvisional}
        onClose={closeMoment}
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          focusAccepted()
        }}
      />
    </>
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

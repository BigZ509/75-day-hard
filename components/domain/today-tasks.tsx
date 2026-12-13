"use client"

import * as React from "react"

import { PhotoProofField } from "@/components/domain/photo-proof-field"
import { TaskList, type TaskRow } from "@/components/domain/task-list"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { completeTask, type CompleteState } from "@/features/today/actions"
import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { newId } from "@/lib/util/id"
import type { TodayTask } from "@/features/today/queries"
import { SLOT_LABELS } from "@/lib/challenge/slots"

/** Today's checklist with a one-tap drawer per task (kit: "one-tap task drawer"). */
export function TodayTasks({ tasks }: { tasks: TodayTask[] }) {
  const [openId, setOpenId] = React.useState<string | null>(null)
  const [announcement, setAnnouncement] = React.useState("")
  const open = tasks.find((t) => t.id === openId) ?? null

  return (
    <>
      <TaskList rows={tasks as TaskRow[]} onOpen={(row) => setOpenId(row.id)} />
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
      <Drawer open={Boolean(open)} onOpenChange={(isOpen) => !isOpen && setOpenId(null)}>
        <DrawerContent>
          {open ? (
            <TaskForm
              key={open.id}
              task={open}
              onDone={(message) => {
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

function TaskForm({ task, onDone }: { task: TodayTask; onDone: (message: string) => void }) {
  const [state, action, pending] = React.useActionState(completeTask, {} as CompleteState)
  // One key per drawer opening: a double tap or a retry sends the same key, so it can only score once.
  const [idempotencyKey] = React.useState(() => newId()) // works on plain-http phone pages too (review R3)
  const [values, setValues] = React.useState<Record<string, string>>(() => (task.minutes ? { minutes: String(task.minutes) } : ({} as Record<string, string>)))
  const label = SLOT_LABELS[task.slotId]?.title ?? task.slotId
  const kind = task.evidence[0]

  React.useEffect(() => {
    if (state.xp !== undefined) onDone(`${label} done: +${state.xp} XP, ${state.xpToday} XP today.`)
  }, [state, label, onDone])

  const set = (name: string) => (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setValues((v) => ({ ...v, [name]: event.target.value }))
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
  const [photo, setPhoto] = React.useState<File | null>(null)
  const [shared, setShared] = React.useState(true)
  const [uploadError, setUploadError] = React.useState("")
  const [uploading, startUpload] = React.useTransition()
  const [photoSent, setPhotoSent] = React.useState(false) // upload done, completion being saved

  // The fields are built at submit time from the button pressed (React passes the submitter's name/value).
  const submit = (form: FormData) => {
    if (kind !== "photo") {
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
          <PhotoProofField onChange={setPhoto} disabled={uploading || pending} />
          <label className="group has-[:focus-visible]:ring-ring/50 has-[:disabled]:opacity-60 relative flex min-h-11 cursor-pointer items-center justify-between gap-3 rounded-lg border px-3 py-2 has-[:focus-visible]:ring-[3px]">
            {/* The real checkbox covers the whole row (44px target); the box on the right shows its state. */}
            <input
              type="checkbox"
              checked={shared}
              onChange={(event) => setShared(event.target.checked)}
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
        <Field id="note" label="What you ate" hint="A short meal log is enough." multiline value={values.note} onChange={set("note")} />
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
      <Button type="submit" name="mode" value="fields" className="h-11 w-full" disabled={pending || uploading || (kind === "photo" && !photo)}>
        {uploading && !photoSent ? "Sending photo…" : uploading || pending ? "Saving…" : "Mark done"}
      </Button>
      {kind === "counter_or_confirmation" ? (
        <Button type="submit" name="mode" value="confirm" variant="outline" className="h-11 w-full" disabled={pending}>
          I hit my target (no count)
        </Button>
      ) : null}
    </form>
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

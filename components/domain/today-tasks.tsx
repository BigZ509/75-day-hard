"use client"

import { Camera, Check, CircleCheck, LoaderCircle, Lock, RotateCcw, Users, X } from "lucide-react"
import * as React from "react"

import { PhotoProofField } from "@/components/domain/photo-proof-field"
import { TaskList } from "@/components/domain/task-list"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Drawer, DrawerClose, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { completeTask, type CompleteState } from "@/features/today/actions"
import { taskErrorMessage } from "@/lib/challenge/task-errors"
import { newId } from "@/lib/util/id"
import type { TodayTask } from "@/features/today/queries"
import { SLOT_LABELS } from "@/lib/challenge/slots"

type PhotoPhase = "idle" | "sending" | "saving"

/** Today's checklist with a one-tap drawer per task (kit: "one-tap task drawer"). */
export function TodayTasks({ tasks }: { tasks: TodayTask[] }) {
  const [openId, setOpenId] = React.useState<string | null>(null)
  const [announcement, setAnnouncement] = React.useState("")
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
      <TaskList rows={tasks} onOpen={(row, button) => {
        trigger.current = button
        setAnnouncement("")
        setOpenId(row.id)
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
          {open && (isPhoto ? (
            <PhotoTaskForm key={open.id} task={open} onDone={finish} phase={phase} setPhase={setPhase} />
          ) : (
            <TaskForm key={open.id} task={open} onDone={finish} />
          ))}
        </DrawerContent>
      </Drawer>
    </>
  )
}

type TaskFormProps = { task: TodayTask; onDone: (message: string) => void }

type PhotoTaskFormProps = TaskFormProps & { phase: PhotoPhase; setPhase: (phase: PhotoPhase) => void }

function PhotoTaskForm({ task, onDone, phase, setPhase }: PhotoTaskFormProps) {
  const label = SLOT_LABELS[task.slotId]?.title ?? task.slotId
  const [idempotencyKey] = React.useState(() => newId())
  const [photo, setPhoto] = React.useState<File | null>(null)
  const [shared, setShared] = React.useState(true)
  const [error, setError] = React.useState("")
  const busy = phase !== "idle"

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !photo) return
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
      onDone(`${label} proof accepted · +${receipt.xp} XP`)
    } else {
      setError(receipt.error ?? taskErrorMessage(null))
      setPhase("idle")
    }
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
        <PhotoProofField
          disabled={busy}
          onChange={(file) => {
            setPhoto(file)
            setError("")
          }}
        />
      </div>
      <label className="bg-muted/50 has-focus-visible:ring-ring relative flex min-h-11 cursor-pointer items-center gap-3 rounded-xl p-3 has-focus-visible:ring-2">
        <input
          type="checkbox"
          checked={shared}
          onChange={(event) => setShared(event.target.checked)}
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

function TaskForm({ task, onDone }: TaskFormProps) {
  const [state, action, pending] = React.useActionState(completeTask, {} as CompleteState)
  // One key per drawer opening: a double tap or a retry sends the same key, so it can only score once.
  const [idempotencyKey] = React.useState(() => newId()) // works on plain-http phone pages too (review R3)
  const [values, setValues] = React.useState<Record<string, string>>(() => (task.minutes ? { minutes: String(task.minutes) } : ({} as Record<string, string>)))
  const label = SLOT_LABELS[task.slotId]?.title ?? task.slotId
  const kind = task.evidence[0]

  React.useEffect(() => {
    if (state.xp !== undefined) onDone(`${label} done · +${state.xp} XP`)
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
  const submit = (form: FormData) => {
    form.set("fields", JSON.stringify(fields(form.get("mode") === "confirm")))
    action(form)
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
        <Field id="note" label="What you ate" hint="A short meal log is enough." multiline value={values.note} onChange={set("note")} />
      ) : (
        <>
          <Field id="minutes" label="Minutes" type="number" value={values.minutes} onChange={set("minutes")} />
          <Field id="note" label="What you worked on" multiline value={values.note} onChange={set("note")} />
        </>
      )}

      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" name="mode" value="fields" className="h-11 w-full" disabled={pending}>
        {pending ? "Saving…" : "Mark done"}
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

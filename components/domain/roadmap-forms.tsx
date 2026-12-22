"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import type { FormState } from "@/features/roadmaps/actions"
import { DEFAULT_TIME_ZONE, TIME_ZONES } from "@/lib/challenge/timezones"
import { isValidIanaTimeZone } from "@/lib/roadmaps/forms"
import { ROADMAP_LIMITS } from "@/lib/roadmaps/import"

type Action = (form: FormData) => Promise<FormState>

/**
 * A form that sends its fields to a roadmap server action and shows the error. It calls the action itself instead of
 * using <form action>, because a form action clears every field when it finishes, even when nothing was saved.
 */
export function RoadmapForm({
  action,
  label,
  pendingLabel = "Saving…",
  variant = "default",
  resetOnSave = false,
  className = "space-y-4",
  children,
}: {
  action: Action
  label: string
  pendingLabel?: string
  variant?: "default" | "outline" | "destructive"
  resetOnSave?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const [state, setState] = React.useState<FormState>({})
  const [pending, startTransition] = React.useTransition()
  const onSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const form = event.currentTarget
    const data = new FormData(form)
    startTransition(async () => {
      const result = await action(data)
      setState(result ?? {})
      if (resetOnSave && !result?.error && !result?.errors) form.reset()
    })
  }
  return (
    <form onSubmit={onSubmit} className={className}>
      {children}
      {state.error || state.errors ? (
        <Alert variant="destructive">
          <AlertDescription>
            {state.error}
            {state.errors ? (
              <ul className="list-disc space-y-1 pl-4 wrap-anywhere">
                {state.errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            ) : null}
          </AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" variant={variant} className="h-11 w-full" disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
    </form>
  )
}

/** A labelled field; `as="textarea"` for long text. Inputs are 44px tall with 16px text (no zoom on phones). */
export function Field({ label, name, as, ...props }: { label: string; name: string; as?: "textarea" } & React.ComponentProps<"input">) {
  const id = React.useId()
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      {as === "textarea" ? (
        <Textarea id={id} name={name} rows={3} maxLength={props.maxLength} defaultValue={props.defaultValue} placeholder={props.placeholder} className="min-h-11 text-base" />
      ) : (
        <Input id={id} name={name} {...props} className="h-11 text-base" />
      )}
    </div>
  )
}

const subscribe = () => () => {}
const browserZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone

/** Time zone picker: the given zone, else the browser's zone when it's in the list, else the app default. */
export function TimeZoneSelect({ defaultValue }: { defaultValue?: string }) {
  const id = React.useId()
  const browser = React.useSyncExternalStore(subscribe, browserZone, () => null)
  const [picked, setPicked] = React.useState<string | null>(null)
  const fallback = TIME_ZONES.some((z) => z.id === browser) ? browser! : DEFAULT_TIME_ZONE
  const options =
    defaultValue && isValidIanaTimeZone(defaultValue) && !TIME_ZONES.some((z) => z.id === defaultValue)
      ? [...TIME_ZONES, { id: defaultValue, label: defaultValue }]
      : TIME_ZONES
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>Time zone</Label>
      <select
        id={id}
        name="time_zone"
        value={picked ?? defaultValue ?? fallback}
        onChange={(event) => setPicked(event.target.value)}
        className="border-input bg-background focus-visible:ring-ring/50 h-11 w-full rounded-md border px-3 text-base focus-visible:ring-[3px] focus-visible:outline-none"
      >
        {options.map((zone) => (
          <option key={zone.id} value={zone.id}>
            {zone.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export interface DetailsValues {
  id?: string
  name?: string
  description?: string | null
  start_date?: string
  end_date?: string
  time_zone?: string
}

/** Create (no id) or edit (with id) a roadmap's name, description, dates and time zone. */
export function RoadmapDetailsForm({ action, values = {}, label }: { action: Action; values?: DetailsValues; label: string }) {
  return (
    <RoadmapForm action={action} label={label}>
      {values.id ? <input type="hidden" name="id" value={values.id} /> : null}
      <Field label="Name" name="name" required maxLength={ROADMAP_LIMITS.nameMax} defaultValue={values.name} />
      <Field label="Description (optional)" name="description" as="textarea" maxLength={ROADMAP_LIMITS.descriptionMax} defaultValue={values.description ?? ""} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Start date" name="start_date" type="date" required defaultValue={values.start_date} />
        <Field label="End date" name="end_date" type="date" required defaultValue={values.end_date} />
      </div>
      <TimeZoneSelect defaultValue={values.time_zone} />
    </RoadmapForm>
  )
}

/** A destructive button that asks once more before it runs. */
export function ConfirmAction({ action, id, label, confirmLabel }: { action: Action; id: string; label: string; confirmLabel: string }) {
  const [asking, setAsking] = React.useState(false)
  if (!asking) {
    return (
      <Button type="button" variant="outline" className="h-11 w-full" onClick={() => setAsking(true)}>
        {label}
      </Button>
    )
  }
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <p className="text-sm">{confirmLabel}</p>
      <RoadmapForm action={action} label="Yes, delete" pendingLabel="Deleting…" variant="destructive" className="space-y-2">
        <input type="hidden" name="id" value={id} />
      </RoadmapForm>
      <Button type="button" variant="ghost" className="h-11 w-full" onClick={() => setAsking(false)}>
        Cancel
      </Button>
    </div>
  )
}

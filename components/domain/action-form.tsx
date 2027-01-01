"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"

type Action = (previous: { error?: string }, form: FormData) => Promise<{ error?: string }>

/** A one-button form for a server action, with hidden fields and a readable error. The label may hold a long name, so it wraps. */
export function ActionForm({
  action,
  fields,
  label,
  pendingLabel = "One moment…",
  variant = "default",
}: {
  action: Action
  fields: Record<string, string | number>
  label: string
  pendingLabel?: string
  variant?: "default" | "outline"
}) {
  const [state, run, pending] = React.useActionState(action, {})
  return (
    <form action={run} className="space-y-3">
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" variant={variant} className="h-auto min-h-12 w-full py-2.5 whitespace-normal wrap-anywhere" disabled={pending}>
        {pending ? pendingLabel : label}
      </Button>
    </form>
  )
}

"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { saveName, type NameState } from "@/features/auth/actions"
import { HANDLE_MAX } from "@/lib/auth/validation"

/** The display name the squad sees. With `next` (first run) it continues there; without it (Profile) it stays. */
export function NameForm({ next, initial = "", submitLabel = "Save name" }: { next?: string; initial?: string; submitLabel?: string }) {
  const [state, action, pending] = React.useActionState(saveName, {} as NameState)
  // Controlled: React resets uncontrolled fields to their first value after a form action (review T-102 R4).
  const [handle, setHandle] = React.useState(initial)
  return (
    <form action={action} className="space-y-4" noValidate>
      {next ? <input type="hidden" name="next" value={next} /> : null}
      <div className="space-y-2">
        <Label htmlFor="handle">Your name</Label>
        <Input
          id="handle"
          name="handle"
          autoComplete="nickname"
          maxLength={HANDLE_MAX}
          value={handle}
          onChange={(event) => setHandle(event.target.value)}
          required
          aria-invalid={Boolean(state.error)}
          aria-describedby="handle-help"
          className="h-11 text-base"
        />
        <p id="handle-help" className="text-muted-foreground text-sm">
          Only your squad sees this.
        </p>
      </div>
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {state.saved ? (
        <p role="status" className="text-muted-foreground text-sm">
          Saved.
        </p>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending ? "Saving…" : submitLabel}
      </Button>
    </form>
  )
}

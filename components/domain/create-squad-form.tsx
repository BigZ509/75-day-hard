"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createSquad, type FormState } from "@/features/squads/actions"
import { SQUAD_NAME_MAX } from "@/lib/squads/validation"

export function CreateSquadForm() {
  const [state, action, pending] = React.useActionState(createSquad, {} as FormState)
  const [name, setName] = React.useState("")
  return (
    <form action={action} className="space-y-4" noValidate>
      <div className="space-y-2">
        <Label htmlFor="squad-name">Squad name</Label>
        <Input
          id="squad-name"
          name="name"
          maxLength={SQUAD_NAME_MAX}
          value={name}
          onChange={(event) => setName(event.target.value)}
          aria-invalid={Boolean(state.error)}
          className="h-11 text-base"
        />
      </div>
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending ? "Creating…" : "Create squad"}
      </Button>
    </form>
  )
}

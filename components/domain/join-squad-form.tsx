"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { joinSquad, type FormState } from "@/features/squads/actions"

export function JoinSquadForm({ token }: { token: string }) {
  const [state, action, pending] = React.useActionState(joinSquad, {} as FormState)
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="token" value={token} />
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending ? "Joining…" : "Join squad"}
      </Button>
    </form>
  )
}

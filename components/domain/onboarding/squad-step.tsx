"use client"

import Link from "next/link"
import { useRouter } from "next/navigation"
import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createSquad, type FormState } from "@/features/squads/actions"
import { SQUAD_NAME_MAX } from "@/lib/squads/validation"

/**
 * Step 3 of 3 in guided onboarding: start a squad now, or wait for a friend's invite link.
 * Reuses the existing createSquad server action without modifying it.
 */
export function SquadStep() {
  const router = useRouter()
  const [name, setName] = React.useState("")
  const [state, setState] = React.useState<FormState>({})
  const [pending, startTransition] = React.useTransition()

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const formData = new FormData(event.currentTarget)
    startTransition(async () => {
      const result = await createSquad(state, formData)
      setState(result)
      if (!result.error) {
        router.replace("/welcome?setup=1&step=notifications")
        router.refresh()
      }
    })
  }

  return (
    <div className="space-y-6">
      <div className="bg-card space-y-2 rounded-2xl p-4">
        <p className="font-semibold">Waiting for an invite?</p>
        <p className="text-muted-foreground text-sm">
          Ask a friend to send you their invite link. When you open it, you&apos;ll go straight to joining their squad.
        </p>
      </div>

      <form onSubmit={onSubmit} className="space-y-4" noValidate>
        <div className="space-y-2">
          <Label htmlFor="onboarding-squad-name">Or start a new squad</Label>
          <Input
            id="onboarding-squad-name"
            name="name"
            placeholder="Squad name"
            maxLength={SQUAD_NAME_MAX}
            value={name}
            onChange={(event) => setName(event.target.value)}
            aria-invalid={Boolean(state.error)}
          />
        </div>
        {state.error ? (
          <Alert variant="destructive">
            <AlertDescription>{state.error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" className="w-full" disabled={pending}>
          {pending ? "Creating…" : "Create squad"}
        </Button>
      </form>

      <Button asChild variant="ghost" className="w-full">
        <Link href="/today">I&apos;ll wait for a link</Link>
      </Button>
    </div>
  )
}

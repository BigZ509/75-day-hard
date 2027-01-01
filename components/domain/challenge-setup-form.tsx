"use client"

import * as React from "react"

import { NativeSelect } from "@/components/domain/native-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { configureChallenge, type FormState } from "@/features/challenge/actions"
import { TIME_ZONES } from "@/lib/challenge/timezones"

export function ChallengeSetupForm({ squadId, minDate, startDate, timezone }: { squadId: string; minDate: string; startDate: string; timezone: string }) {
  const [state, action, pending] = React.useActionState(configureChallenge, {} as FormState)
  return (
    <form action={action} className="space-y-6" noValidate>
      <input type="hidden" name="squadId" value={squadId} />
      <div className="space-y-2">
        <Label htmlFor="start-date">Day 1</Label>
        <Input id="start-date" name="startDate" type="date" min={minDate} defaultValue={startDate} required />
        <p className="text-muted-foreground text-sm">The challenge runs 75 days from here. Dates can change until day 1 begins.</p>
      </div>
      <div className="space-y-2">
        <Label htmlFor="timezone">Squad time zone</Label>
        <NativeSelect id="timezone" name="timezone" defaultValue={timezone}>
          {TIME_ZONES.map((zone) => (
            <option key={zone.id} value={zone.id}>
              {zone.label}
            </option>
          ))}
        </NativeSelect>
        <p className="text-muted-foreground text-sm">Each day ends at local midnight in this zone, for everyone.</p>
      </div>
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Saving…" : "Save challenge"}
      </Button>
    </form>
  )
}

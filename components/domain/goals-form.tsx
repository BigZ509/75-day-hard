"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Textarea } from "@/components/ui/textarea"
import { proposeGoals, type FormState } from "@/features/challenge/actions"
import type { RuleSlot } from "@/features/challenge/queries"
import { MINUTES_MAX, MINUTES_MIN, PRESETS, presetTargets, TARGET_MAX, type Preset, type Targets } from "@/lib/challenge/presets"
import { PHOTO_LOCKED_SLOTS } from "@/lib/challenge/slots"
import { SLOT_LABELS } from "@/lib/challenge/slots"

/**
 * Pick a preset (the kit's student or trucker examples), adjust each goal, and send them to the squad admin
 * (D-021). The database checks every slot again (propose_commitments).
 */
export function GoalsForm({ challengeId, slots, initialPreset, initialTargets }: { challengeId: string; slots: RuleSlot[]; initialPreset: Preset; initialTargets: Targets }) {
  const [state, action, pending] = React.useActionState(proposeGoals, {} as FormState)
  const [preset, setPreset] = React.useState<Preset>(initialPreset)
  const [targets, setTargets] = React.useState<Targets>(initialTargets)

  function choosePreset(next: Preset) {
    setPreset(next)
    setTargets(presetTargets(next))
  }
  function update(slotId: string, change: Partial<Targets[string]>) {
    setTargets((current) => ({ ...current, [slotId]: { ...current[slotId], ...change } }))
  }

  return (
    <form action={action} className="space-y-6" noValidate>
      <input type="hidden" name="challengeId" value={challengeId} />
      <input type="hidden" name="preset" value={preset} />
      <input type="hidden" name="targets" value={JSON.stringify(targets)} />

      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Start from</legend>
        <div className="grid grid-cols-2 gap-3">
          {PRESETS.map((option) => (
            <label
              key={option.id}
              className="group has-[:checked]:border-primary has-[:focus-visible]:ring-ring/50 relative flex min-h-11 cursor-pointer flex-col gap-1 rounded-lg border p-3 has-[:focus-visible]:ring-[3px]"
            >
              {/* The real radio covers the whole card, so the touch target is the card (44px rule); the dot is drawn. */}
              <input
                type="radio"
                name="preset-choice"
                value={option.id}
                checked={preset === option.id}
                onChange={() => choosePreset(option.id)}
                className="absolute inset-0 size-full cursor-pointer appearance-none rounded-lg opacity-0"
              />
              <span className="flex items-center gap-2 font-medium">
                <span aria-hidden="true" className="border-primary flex size-4 items-center justify-center rounded-full border">
                  <span className="bg-primary size-2 rounded-full opacity-0 group-has-[:checked]:opacity-100" />
                </span>
                {option.label}
              </span>
              <span className="text-muted-foreground text-sm">{option.description}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {(["shared", "personal"] as const).map((track) => (
        <fieldset key={track} className="space-y-4">
          <legend className="text-muted-foreground mb-1 text-sm font-semibold tracking-wide uppercase">
            {track === "shared" ? "Shared commitments" : "Personal growth"}
          </legend>
          {slots
            .filter((slot) => slot.track === track)
            .map((slot) => (
              <div key={slot.id} className="space-y-2">
                <Label htmlFor={`goal-${slot.id}`} className="flex justify-between gap-2">
                  <span>{SLOT_LABELS[slot.id]?.title ?? slot.id}</span>
                  <span className="text-muted-foreground font-normal tabular-nums">{slot.xp} XP</span>
                </Label>
                <Textarea
                  id={`goal-${slot.id}`}
                  rows={2}
                  maxLength={TARGET_MAX}
                  value={targets[slot.id]?.target ?? ""}
                  onChange={(event) => update(slot.id, { target: event.target.value })}
                  className="min-h-11 text-base"
                />
                {PHOTO_LOCKED_SLOTS.has(slot.id) ? (
                  <p className="text-muted-foreground text-sm">Needs a photo: you can complete it once photo proof arrives.</p>
                ) : null}
                {track === "personal" ? (
                  <div className="flex items-center gap-3">
                    <Label htmlFor={`minutes-${slot.id}`} className="shrink-0 font-normal">
                      Minutes a day
                    </Label>
                    <Input
                      id={`minutes-${slot.id}`}
                      type="number"
                      inputMode="numeric"
                      min={MINUTES_MIN}
                      max={MINUTES_MAX}
                      value={targets[slot.id]?.minutes ?? ""}
                      onChange={(event) => update(slot.id, { minutes: event.target.value === "" ? undefined : Number(event.target.value) })}
                      className="h-11 w-28 text-base"
                    />
                  </div>
                ) : null}
              </div>
            ))}
        </fieldset>
      ))}

      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="h-11 w-full" disabled={pending}>
        {pending ? "Sending…" : "Send for approval"}
      </Button>
    </form>
  )
}

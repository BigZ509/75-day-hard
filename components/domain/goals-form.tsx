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
import { PHOTO_SLOTS, SLOT_LABELS } from "@/lib/challenge/slots"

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
    <form action={action} className="space-y-8" noValidate>
      <input type="hidden" name="challengeId" value={challengeId} />
      <input type="hidden" name="preset" value={preset} />
      <input type="hidden" name="targets" value={JSON.stringify(targets)} />

      <fieldset>
        <legend className="mb-3 text-xl font-bold tracking-tight">Start from</legend>
        <div className="grid grid-cols-2 gap-3">
          {PRESETS.map((option) => (
            <label
              key={option.id}
              className="group bg-card has-checked:border-primary has-focus-visible:ring-ring has-focus-visible:ring-offset-background relative flex cursor-pointer flex-col gap-1 rounded-2xl border-2 border-transparent p-3 has-focus-visible:ring-[3px] has-focus-visible:ring-offset-2"
            >
              {/* The real radio covers the whole card, so the touch target is the card (44px rule); the dot is drawn. */}
              <input
                type="radio"
                name="preset-choice"
                value={option.id}
                checked={preset === option.id}
                onChange={() => choosePreset(option.id)}
                className="absolute inset-0 size-full cursor-pointer appearance-none opacity-0"
              />
              <span className="flex items-center gap-2 font-semibold">
                <span aria-hidden="true" className="border-input group-has-checked:border-primary flex size-5 shrink-0 items-center justify-center rounded-full border-2">
                  <span className="bg-primary size-2.5 rounded-full opacity-0 group-has-checked:opacity-100" />
                </span>
                {option.label}
              </span>
              <span className="text-muted-foreground text-sm wrap-break-word">{option.description}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {(["shared", "personal"] as const).map((track) => (
        <fieldset key={track} className="space-y-5">
          <legend>
            <h2 className="text-xl font-bold tracking-tight">{track === "shared" ? "Shared commitments" : "Personal growth"}</h2>
          </legend>
          {slots
            .filter((slot) => slot.track === track)
            .map((slot) => (
              <div key={slot.id} className="space-y-2">
                <Label htmlFor={`goal-${slot.id}`} className="flex justify-between gap-2 text-base font-semibold">
                  <span>{SLOT_LABELS[slot.id]?.title ?? slot.id}</span>
                  <span className="text-muted-foreground text-sm font-normal tabular-nums">{slot.xp} XP</span>
                </Label>
                <Textarea
                  id={`goal-${slot.id}`}
                  rows={2}
                  maxLength={TARGET_MAX}
                  value={targets[slot.id]?.target ?? ""}
                  onChange={(event) => update(slot.id, { target: event.target.value })}
                />
                {PHOTO_SLOTS.has(slot.id) ? (
                  <p className="text-muted-foreground text-sm">Needs a photo.</p>
                ) : null}
                {track === "personal" ? (
                  <div className="flex items-center justify-between gap-3">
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
                      className="w-24"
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
      <Button type="submit" className="w-full" disabled={pending}>
        {pending ? "Sending…" : "Send for approval"}
      </Button>
    </form>
  )
}

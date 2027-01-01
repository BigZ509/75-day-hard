"use client"

import Link from "next/link"
import * as React from "react"

import { ChoiceRow } from "@/components/domain/choice-row"
import { NativeSelect } from "@/components/domain/native-select"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerTitle,
  DrawerTrigger,
} from "@/components/ui/drawer"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { selectRoadmapStarter, setTodayRoadmap } from "@/features/roadmaps/actions"
import type { RoadmapChoice } from "@/features/roadmaps/queries"
import { todayInZone, type DateKey } from "@/lib/challenge/day"
import { TIME_ZONES } from "@/lib/challenge/timezones"
import { ROADMAP_STARTERS } from "@/lib/roadmaps/starters"
import { cn } from "@/lib/utils"

function isValidTimeZone(zone: string): boolean {
  if (!/^[A-Za-z][A-Za-z0-9_+/-]{0,63}$/.test(zone)) return false
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: zone })
    return true
  } catch {
    return false
  }
}

function getBrowserTimeZone(): string | null {
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
    return isValidTimeZone(zone) ? zone : null
  } catch {
    return null
  }
}

function todayForZone(zone: string, fallback: DateKey): DateKey {
  try {
    return todayInZone(zone)
  } catch {
    return fallback
  }
}

export interface RoadmapPickerProps {
  triggerLabel: string
  choices: RoadmapChoice[]
  defaultStartDate: DateKey
  defaultTimeZone: string
  triggerVariant?: "default" | "outline" | "secondary" | "ghost"
  triggerClassName?: string
}

/**
 * Drawer for choosing a saved roadmap or a starter template to pin to Today.
 * Keeps selection and errors in place if saving fails.
 */
export function RoadmapPicker({
  triggerLabel,
  choices,
  defaultStartDate,
  defaultTimeZone,
  triggerVariant = "outline",
  triggerClassName,
}: RoadmapPickerProps) {
  const [open, setOpen] = React.useState(false)
  const [selected, setSelected] = React.useState("")
  const [startDate, setStartDate] = React.useState(defaultStartDate)
  const [timeZone, setTimeZone] = React.useState(defaultTimeZone)
  const [error, setError] = React.useState("")
  const [pending, startTransition] = React.useTransition()

  const radioName = React.useId()
  const startDateId = React.useId()
  const timeZoneId = React.useId()

  const isStarter = selected.startsWith("starter:")

  const zoneOptions = React.useMemo(() => {
    const options = [...TIME_ZONES]
    for (const candidate of [defaultTimeZone, timeZone]) {
      if (candidate && isValidTimeZone(candidate) && !options.some((z) => z.id === candidate)) {
        options.push({ id: candidate, label: candidate })
      }
    }
    return options
  }, [defaultTimeZone, timeZone])

  const handleOpenChange = (nextOpen: boolean) => {
    if (!nextOpen) {
      if (pending) return
      setOpen(false)
      return
    }
    const pinned = choices.find((c) => c.show_on_today)
    const initialZone = getBrowserTimeZone() ?? defaultTimeZone
    setSelected(pinned ? `saved:${pinned.id}` : "")
    setTimeZone(initialZone)
    setStartDate(todayForZone(initialZone, defaultStartDate))
    setError("")
    setOpen(true)
  }

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!selected) {
      setError("Choose a roadmap or a starter roadmap.")
      return
    }
    setError("")
    const data = new FormData()
    if (selected.startsWith("saved:")) {
      data.set("id", selected.slice("saved:".length))
      data.set("show", "true")
    } else if (selected.startsWith("starter:")) {
      data.set("starter", selected.slice("starter:".length))
      data.set("start_date", startDate)
      data.set("time_zone", timeZone)
    } else {
      setError("Choose a roadmap or a starter roadmap.")
      return
    }

    startTransition(async () => {
      try {
        const result = selected.startsWith("saved:") ? await setTodayRoadmap(data) : await selectRoadmapStarter(data)
        if (result?.error) {
          setError(result.error)
          return
        }
        setError("")
        setOpen(false)
      } catch {
        setError("Couldn't save that. Try again.")
      }
    })
  }

  const radio = (value: string) => ({
    name: radioName,
    value,
    checked: selected === value,
    disabled: pending,
    onChange: () => {
      setSelected(value)
      setError("")
    },
  })

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger asChild>
        <Button type="button" variant={triggerVariant} className={cn("w-full", triggerClassName)}>
          {triggerLabel}
        </Button>
      </DrawerTrigger>
      <DrawerContent>
        <div className="flex items-start justify-between gap-3 px-4 pt-3 pb-4">
          <div className="space-y-1 pt-2">
            <DrawerTitle>Choose a roadmap</DrawerTitle>
            <DrawerDescription>Personal and non-scoring. Only one roadmap shows on Today at a time.</DrawerDescription>
          </div>
          <DrawerClose asChild>
            <Button type="button" variant="secondary" size="sm" disabled={pending}>
              Cancel
            </Button>
          </DrawerClose>
        </div>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-6 overflow-y-auto px-4 pb-4">
            <fieldset>
              <legend className="font-bold">Saved roadmaps</legend>
              {choices.length === 0 ? (
                <p className="text-muted-foreground mt-1">No saved roadmaps yet.</p>
              ) : (
                <div className="mt-1 divide-y">
                  {choices.map((choice) => (
                    <ChoiceRow key={choice.id} {...radio(`saved:${choice.id}`)}>
                      {choice.name}
                      {choice.show_on_today ? <span className="text-muted-foreground"> (On Today)</span> : null}
                    </ChoiceRow>
                  ))}
                </div>
              )}
            </fieldset>

            <fieldset>
              <legend className="font-bold">Starter roadmaps</legend>
              <div className="mt-1 divide-y">
                {ROADMAP_STARTERS.map((starter) => (
                  <ChoiceRow key={starter.id} {...radio(`starter:${starter.id}`)}>
                    {starter.doc.title}
                    <span className="text-muted-foreground block text-sm">{starter.doc.description}</span>
                  </ChoiceRow>
                ))}
              </div>
            </fieldset>

            {isStarter ? (
              <div className="space-y-4">
                <div className="space-y-2">
                  <Label htmlFor={startDateId}>Start date</Label>
                  <Input id={startDateId} name="start_date" type="date" required disabled={pending} value={startDate} onChange={(event) => setStartDate(event.target.value)} />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={timeZoneId}>Time zone</Label>
                  <NativeSelect id={timeZoneId} name="time_zone" disabled={pending} value={timeZone} onChange={(event) => setTimeZone(event.target.value)}>
                    {zoneOptions.map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.label}
                      </option>
                    ))}
                  </NativeSelect>
                </div>
              </div>
            ) : null}

            <Link href="/roadmaps" onClick={() => setOpen(false)} className="focus-visible:ring-ring inline-flex min-h-11 items-center rounded-lg font-semibold underline underline-offset-4 focus-visible:ring-[3px] focus-visible:outline-none">
              Manage roadmaps
            </Link>
          </div>

          <div className="space-y-3 border-t px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button type="submit" className="w-full" disabled={pending}>
              {pending ? "Saving…" : "Show on Today"}
            </Button>
          </div>
        </form>
      </DrawerContent>
    </Drawer>
  )
}

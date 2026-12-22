"use client"

import Link from "next/link"
import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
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

  return (
    <Drawer open={open} onOpenChange={handleOpenChange}>
      <DrawerTrigger asChild>
        <Button type="button" variant={triggerVariant} className={cn("h-11 w-full", triggerClassName)}>
          {triggerLabel}
        </Button>
      </DrawerTrigger>
      <DrawerContent className="max-h-[90dvh]">
        <DrawerHeader className="py-3 text-left">
          <DrawerTitle>Choose a roadmap</DrawerTitle>
          <DrawerDescription>Personal and non-scoring. Only one roadmap shows on Today at a time.</DrawerDescription>
        </DrawerHeader>

        <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-3">
            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">Saved roadmaps</legend>
              {choices.length === 0 ? (
                <p className="text-muted-foreground text-sm">No saved roadmaps yet.</p>
              ) : (
                choices.map((choice) => {
                  const value = `saved:${choice.id}`
                  const checked = selected === value
                  return (
                    <label
                      key={choice.id}
                      className={cn(
                        "has-focus-visible:ring-ring relative flex min-h-[46px] w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 has-focus-visible:ring-2",
                        checked ? "border-primary" : "border-border hover:bg-muted/50"
                      )}
                    >
                      <input
                        type="radio"
                        name={radioName}
                        value={value}
                        checked={checked}
                        disabled={pending}
                        onChange={() => {
                          setSelected(value)
                          setError("")
                        }}
                        className="absolute inset-0 size-full cursor-pointer appearance-none rounded-lg opacity-0 disabled:cursor-default"
                      />
                      <span
                        aria-hidden="true"
                        className={cn(
                          "flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                          checked ? "border-primary" : "border-muted-foreground"
                        )}
                      >
                        {checked ? <span className="bg-primary size-2.5 rounded-full" /> : null}
                      </span>
                      <span className="min-w-0 flex-1 text-sm font-medium wrap-anywhere">
                        {choice.name}
                        {choice.show_on_today ? (
                          <span className="text-muted-foreground font-normal"> (On Today)</span>
                        ) : null}
                      </span>
                    </label>
                  )
                })
              )}
            </fieldset>

            <fieldset className="space-y-2">
              <legend className="mb-1 text-sm font-medium">Starter roadmaps</legend>
              {ROADMAP_STARTERS.map((starter) => {
                const value = `starter:${starter.id}`
                const checked = selected === value
                return (
                  <label
                    key={starter.id}
                    className={cn(
                      "has-focus-visible:ring-ring relative flex min-h-[46px] w-full cursor-pointer items-center gap-3 rounded-lg border px-3 py-2.5 has-focus-visible:ring-2",
                      checked ? "border-primary" : "border-border hover:bg-muted/50"
                    )}
                  >
                    <input
                      type="radio"
                      name={radioName}
                      value={value}
                      checked={checked}
                      disabled={pending}
                      onChange={() => {
                        setSelected(value)
                        setError("")
                      }}
                      className="absolute inset-0 size-full cursor-pointer appearance-none rounded-lg opacity-0 disabled:cursor-default"
                    />
                    <span
                      aria-hidden="true"
                      className={cn(
                        "flex size-5 shrink-0 items-center justify-center rounded-full border-2",
                        checked ? "border-primary" : "border-muted-foreground"
                      )}
                    >
                      {checked ? <span className="bg-primary size-2.5 rounded-full" /> : null}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-sm font-medium wrap-anywhere">{starter.doc.title}</span>
                      <span className="text-muted-foreground block text-sm wrap-anywhere">{starter.doc.description}</span>
                    </span>
                  </label>
                )
              })}
            </fieldset>

            {isStarter ? (
              <div className="space-y-3 rounded-lg border p-3">
                <div className="space-y-2">
                  <Label htmlFor={startDateId}>Start date</Label>
                  <Input
                    id={startDateId}
                    name="start_date"
                    type="date"
                    required
                    disabled={pending}
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                    className="h-11 text-base"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor={timeZoneId}>Time zone</Label>
                  <select
                    id={timeZoneId}
                    name="time_zone"
                    disabled={pending}
                    value={timeZone}
                    onChange={(event) => setTimeZone(event.target.value)}
                    className="border-input bg-background focus-visible:ring-ring/50 h-11 w-full rounded-md border px-3 text-base focus-visible:ring-[3px] focus-visible:outline-none"
                  >
                    {zoneOptions.map((zone) => (
                      <option key={zone.id} value={zone.id}>
                        {zone.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : null}

            <Link
              href="/roadmaps"
              onClick={() => setOpen(false)}
              className="text-primary inline-flex min-h-11 items-center text-sm font-medium"
            >
              Manage roadmaps
            </Link>
          </div>

          <DrawerFooter className="border-t pt-3">
            {error ? (
              <Alert variant="destructive">
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button type="submit" className="h-11 w-full" disabled={pending}>
              {pending ? "Saving…" : "Show on Today"}
            </Button>
            <DrawerClose asChild>
              <Button type="button" variant="ghost" className="h-11 w-full" disabled={pending}>
                Cancel
              </Button>
            </DrawerClose>
          </DrawerFooter>
        </form>
      </DrawerContent>
    </Drawer>
  )
}

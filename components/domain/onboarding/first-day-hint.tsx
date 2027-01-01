"use client"

import { ArrowDown, X } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { firstDayHintStorageKey, shouldShowFirstDayHint } from "@/lib/onboarding/state"

interface FirstDayHintProps {
  day: number
  completedCount: number
  userId: string
}

const listeners = new Set<() => void>()

function emitChange() {
  for (const listener of listeners) listener()
}

function readDismissed(key: string): boolean {
  if (typeof window === "undefined") return true
  try {
    return window.localStorage.getItem(key) === "1"
  } catch {
    return false
  }
}

function writeDismissed(key: string) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(key, "1")
  } catch {
    // Storage can be blocked in private browsing; ignore and still hide in memory.
  }
  window.dispatchEvent(new Event("locked75:hint-change"))
  emitChange()
}

/**
 * One-time, dismissible hint for Day 1 on Today pointing toward the task frames.
 * Blocks nothing, disappears permanently after dismissal or once the first task is accepted.
 */
export function FirstDayHint({ day, completedCount, userId }: FirstDayHintProps) {
  const key = firstDayHintStorageKey(userId)
  const [hiddenInMemory, setHiddenInMemory] = React.useState(false)

  const storedDismissed = React.useSyncExternalStore(
    (callback) => {
      listeners.add(callback)
      const onStorage = (event: StorageEvent) => {
        if (event.key === key) callback()
      }
      window.addEventListener("storage", onStorage)
      return () => {
        listeners.delete(callback)
        window.removeEventListener("storage", onStorage)
      }
    },
    () => readDismissed(key),
    () => true
  )

  // Once the user finishes their first task, persist dismissal so the hint never returns.
  React.useEffect(() => {
    if (completedCount > 0 && !storedDismissed) {
      writeDismissed(key)
    }
  }, [completedCount, key, storedDismissed])

  const visible = shouldShowFirstDayHint({
    day,
    completedCount,
    dismissed: hiddenInMemory || storedDismissed,
  })
  if (!visible) return null

  return (
    <aside
      aria-label="First day tip"
      className="bg-card flex items-center justify-between gap-2 rounded-2xl py-2 pr-2 pl-4"
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <ArrowDown className="size-4 shrink-0" aria-hidden="true" />
        <div className="min-w-0">
          <p className="text-sm leading-snug font-semibold">Tap a frame to finish your first task</p>
          <p className="text-muted-foreground text-xs leading-snug">Log tasks only when parked.</p>
        </div>
      </div>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Dismiss hint"
        onClick={() => {
          setHiddenInMemory(true)
          writeDismissed(key)
        }}
        className="shrink-0"
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
    </aside>
  )
}

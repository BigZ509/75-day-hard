"use client"

import { Bell, X } from "lucide-react"
import Link from "next/link"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { checkThisDevicePush } from "@/features/notifications/push-device"
import {
  pushReminderStorageKey,
  shouldShowPushReminder,
  type DevicePushStatus,
  type PushSubscriptionSummary,
} from "@/lib/onboarding/push-state"
import { firstDayHintStorageKey, ONBOARDING_NOTIFICATIONS_PATH, shouldShowFirstDayHint } from "@/lib/onboarding/state"

interface PushReminderProps {
  userId: string
  enabledOnServer: boolean
  subscriptions: readonly PushSubscriptionSummary[]
  /** Optional Today day/completion so the reminder waits until the first-day hint is dismissed or the first task is done. */
  day?: number
  completedCount?: number
  /** Optional override for tests/previews. */
  forceVisible?: boolean
}

const listeners = new Set<() => void>()

function emitChange() {
  for (const listener of listeners) listener()
}

function readFlag(key: string): boolean {
  if (typeof window === "undefined") return true
  try {
    return window.localStorage.getItem(key) === "1"
  } catch {
    return false
  }
}

function writeFlag(key: string) {
  if (typeof window === "undefined") return
  try {
    window.localStorage.setItem(key, "1")
  } catch {
    // Private browsing may block storage; still hide in memory for this session.
  }
  emitChange()
}

/**
 * Quiet, dismissible reminder for Today when notifications aren't on yet on THIS device (T-112 criteria 8b, 8e).
 * Neutral while checking this browser's endpoint hash; waits until the first-day hint is dismissed or first task done.
 */
export function PushReminder({
  userId,
  enabledOnServer,
  subscriptions,
  day,
  completedCount = 0,
  forceVisible = false,
}: PushReminderProps) {
  const reminderKey = pushReminderStorageKey(userId)
  const hintKey = firstDayHintStorageKey(userId)
  const [hiddenInMemory, setHiddenInMemory] = React.useState(false)
  const [deviceStatus, setDeviceStatus] = React.useState<DevicePushStatus>(forceVisible ? "off" : "checking")

  React.useEffect(() => {
    if (forceVisible) return
    let alive = true
    void checkThisDevicePush(subscriptions, enabledOnServer).then((status) => {
      if (alive) setDeviceStatus(status)
    })
    return () => {
      alive = false
    }
  }, [forceVisible, subscriptions, enabledOnServer])

  const flags = React.useSyncExternalStore(
    (callback) => {
      listeners.add(callback)
      const onStorage = (event: StorageEvent) => {
        if (event.key === reminderKey || event.key === hintKey) callback()
      }
      window.addEventListener("storage", onStorage)
      window.addEventListener("locked75:hint-change", callback)
      return () => {
        listeners.delete(callback)
        window.removeEventListener("storage", onStorage)
        window.removeEventListener("locked75:hint-change", callback)
      }
    },
    () => `${readFlag(reminderKey) ? 1 : 0}|${readFlag(hintKey) ? 1 : 0}`,
    () => `${forceVisible ? 0 : 1}|0`
  )
  const [reminderBit, hintBit] = flags.split("|")
  const storedDismissed = reminderBit === "1"
  const hintDismissed = hintBit === "1"

  const firstDayHintVisible =
    typeof day === "number" &&
    shouldShowFirstDayHint({ day, completedCount, dismissed: hintDismissed })

  const visible =
    forceVisible ||
    shouldShowPushReminder({
      deviceStatus,
      dismissed: hiddenInMemory || storedDismissed,
      firstDayHintVisible,
    })

  if (!visible) return null

  return (
    <aside
      aria-label="Notification reminder"
      className="border-border flex items-center justify-between gap-2 border-y py-2"
    >
      <Link
        href={ONBOARDING_NOTIFICATIONS_PATH}
        className="focus-visible:ring-ring flex min-h-11 min-w-0 flex-1 items-center gap-2.5 rounded-lg py-1 focus-visible:ring-2 focus-visible:outline-none"
      >
        <Bell className="size-4 shrink-0" aria-hidden="true" />
        <span className="min-w-0">
          <span className="block text-sm leading-snug font-semibold">Turn on notifications</span>
          <span className="text-muted-foreground block text-xs leading-snug">Hear when your squad finishes a task.</span>
        </span>
      </Link>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Dismiss notification reminder"
        onClick={() => {
          setHiddenInMemory(true)
          writeFlag(reminderKey)
        }}
        className="shrink-0"
      >
        <X className="size-4" aria-hidden="true" />
      </Button>
    </aside>
  )
}

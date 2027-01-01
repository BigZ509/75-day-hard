"use client"

import { Bell, Check, MoreVertical, Share } from "lucide-react"
import { useRouter } from "next/navigation"
import * as React from "react"

import { HomeScreenHelp } from "@/components/domain/onboarding/home-screen-help"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  isIosDevice,
  isStandaloneDisplay,
  PUSH_STEP_SEEN_COOKIE,
  resolvePushScreenState,
  type DevicePushStatus,
  type PushAttemptReason,
} from "@/lib/onboarding/push-state"
import { preferenceCookie } from "@/lib/onboarding/state"
import { registerPushSubscription } from "./push-actions"
import { checkThisDevicePush, enablePushOnDevice } from "./push-device"
import type { PushSettings } from "./push-queries"
import { decodeVapidPublicKey } from "./push-validation"

interface PushStepProps {
  initial: PushSettings
  publicKey: string
  squadName?: string | null
  /** Optional overrides for tests and screenshot previews. */
  previewState?: "ios_browser" | "ios_standalone" | "android" | "allowed" | "denied" | "unsupported"
}

const SERVER_ENV_KEY = "0|0|1|default"
const EMPTY_SUBSCRIBE = () => () => {}

function readClientEnvKey(): string {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window
  const permission: NotificationPermission | "unsupported" = "Notification" in window ? Notification.permission : "unsupported"
  return `${isIosDevice(navigator.userAgent) ? 1 : 0}|${isStandaloneDisplay(window) ? 1 : 0}|${supported ? 1 : 0}|${permission}`
}

function markPushStepSeen() {
  if (typeof document === "undefined") return
  const secure = typeof window !== "undefined" && window.location.protocol === "https:"
  document.cookie = preferenceCookie(PUSH_STEP_SEEN_COOKIE, "1", 60 * 60 * 24 * 365, secure)
}

/**
 * Sample notifications using the owner-approved push wording (title: "LOCKED75"). Invented name: Maya.
 */
function SampleNotifications() {
  const items = [
    { id: "task", time: "now", body: "Maya completed a task." },
    { id: "perfect", time: "2m ago", body: "Maya had a perfect day." },
  ]
  return (
    <div aria-hidden="true" className="space-y-2.5 pt-1">
      {items.map((item) => (
        <div
          key={item.id}
          className="bg-card border-border flex items-center gap-3 rounded-2xl border px-3.5 py-3"
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- local static app icon in /public */}
          <img
            src="/icon-192.png"
            alt=""
            width={40}
            height={40}
            className="size-10 shrink-0 rounded-[10px]"
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-sm leading-tight font-bold tracking-tight">LOCKED75</span>
              <span className="text-muted-foreground text-xs tabular-nums">{item.time}</span>
            </div>
            <p className="text-foreground mt-0.5 text-sm leading-snug">{item.body}</p>
          </div>
        </div>
      ))}
    </div>
  )
}

/**
 * Required notification step of onboarding (T-112 criteria 8 & 8b).
 * Required, never a trap: no Skip before an attempt; a clear way forward after a refusal, unsupported browser,
 * missing server key, or iPhone Safari tab. Reuses enablePushOnDevice() so server confirmation is authoritative.
 */
export function PushStep({ initial, publicKey, squadName, previewState }: PushStepProps) {
  const router = useRouter()
  const [settings, setSettings] = React.useState(initial)
  const [busy, setBusy] = React.useState(false)
  const [attempted, setAttempted] = React.useState(false)
  const [lastReason, setLastReason] = React.useState<PushAttemptReason | null>(
    previewState === "denied" ? "denied" : previewState === "unsupported" ? "unsupported" : null
  )
  const [errorMessage, setErrorMessage] = React.useState("")
  const [confirmedOn, setConfirmedOn] = React.useState(previewState === "allowed")
  const [deviceStatus, setDeviceStatus] = React.useState<DevicePushStatus>(
    previewState === "allowed" ? "on" : previewState ? "off" : "checking"
  )

  React.useEffect(() => {
    if (previewState) return
    let alive = true
    void checkThisDevicePush(settings.subscriptions, settings.preferences.enabled).then((status) => {
      if (alive) setDeviceStatus(status)
    })
    return () => {
      alive = false
    }
  }, [previewState, settings.subscriptions, settings.preferences.enabled])

  // Return a primitive string so React's useSyncExternalStore snapshot comparison is always stable.
  const envKey = React.useSyncExternalStore(EMPTY_SUBSCRIBE, readClientEnvKey, () => SERVER_ENV_KEY)
  const [iosBit, standaloneBit, supportedBit, rawPermission] = envKey.split("|")
  const env = {
    isIos: iosBit === "1",
    isStandalone: standaloneBit === "1",
    supported: supportedBit === "1",
    permission: rawPermission as NotificationPermission | "unsupported",
  }

  const serverConfigured = Boolean(decodeVapidPublicKey(publicKey))
  const effectiveIos = previewState === "ios_browser" || previewState === "ios_standalone" ? true : previewState === "android" ? false : env.isIos
  const effectiveStandalone = previewState === "ios_browser" ? false : previewState === "ios_standalone" ? true : env.isStandalone
  const effectiveSupported = previewState === "unsupported" ? false : previewState === "android" || previewState === "ios_standalone" ? true : env.supported
  const effectivePermission: NotificationPermission | "unsupported" =
    previewState === "denied" ? "denied" : previewState === "android" || previewState === "ios_standalone" ? "default" : env.permission

  const screenState = resolvePushScreenState({
    thisDeviceOn: confirmedOn || deviceStatus === "on",
    isIos: effectiveIos,
    isStandalone: effectiveStandalone,
    serverConfigured: previewState === "android" || previewState === "ios_standalone" || previewState === "allowed" ? true : serverConfigured,
    supported: effectiveSupported,
    permission: effectivePermission,
    lastAttemptReason: lastReason,
  })

  function continueToToday() {
    markPushStepSeen()
    router.push("/today")
  }

  async function handleEnable() {
    setBusy(true)
    setErrorMessage("")
    setAttempted(true)
    try {
      const outcome = await enablePushOnDevice({ publicKey, registerOnServer: registerPushSubscription })
      if (!outcome.ok) {
        setLastReason(outcome.reason)
        setErrorMessage(outcome.message)
        return
      }
      setSettings(outcome.settings)
      setConfirmedOn(true)
      setDeviceStatus("on")
      setLastReason(null)
      markPushStepSeen()
    } finally {
      setBusy(false)
    }
  }

  if (deviceStatus === "checking" && !confirmedOn) {
    return (
      <div className="space-y-4 py-6" role="status" aria-live="polite">
        <div className="bg-muted text-foreground inline-flex size-12 items-center justify-center rounded-full" aria-hidden="true">
          <Bell className="size-6" />
        </div>
        <h1 id="welcome-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
          Checking notifications
        </h1>
        <p className="text-muted-foreground">Checking whether notifications are turned on for this device.</p>
      </div>
    )
  }

  const showContinueAfterFailure =
    screenState === "denied" ||
    (attempted && (screenState === "not_configured" || screenState === "error"))

  if (screenState === "already_on") {
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="bg-foreground text-background inline-flex size-12 items-center justify-center rounded-full" aria-hidden="true">
            <Check className="size-6" strokeWidth={2.5} />
          </div>
          <h1 id="welcome-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
            Notifications are on
          </h1>
          <p>
            You&apos;ll hear when {squadName ? squadName : "your squad"} finishes a task or has a perfect day. You can set quiet hours any time in You.
          </p>
        </div>
        <Button type="button" className="w-full" onClick={continueToToday}>
          Go to Today
        </Button>
      </div>
    )
  }

  if (screenState === "ios_browser") {
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex items-center gap-3.5">
            {/* eslint-disable-next-line @next/next/no-img-element -- local static app icon in /public */}
            <img
              src="/icon-192.png"
              alt="LOCKED75 app icon"
              width={52}
              height={52}
              className="size-13 shrink-0 rounded-[12px]"
            />
            <h1 id="welcome-title" className="text-[2.125rem] leading-none font-bold tracking-[-0.035em]">
              Add to Home Screen
            </h1>
          </div>
          <p>On iPhone, notifications only work in the Home Screen app. Open it from there and sign in once more to turn them on.</p>
        </div>

        <ol className="divide-border divide-y border-y">
          <li className="flex min-h-14 items-center gap-3 py-3 text-base">
            <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums">1</span>
            <span>
              In Safari, tap the Share{" "}
              <span className="whitespace-nowrap">
                button (<Share className="inline size-4 align-[-2px]" aria-hidden="true" />).
              </span>
            </span>
          </li>
          <li className="flex min-h-14 items-center gap-3 py-3 text-base">
            <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums">2</span>
            <span>
              Scroll down and tap <span className="font-semibold">Add to Home Screen</span>.
            </span>
          </li>
          <li className="flex min-h-14 items-center gap-3 py-3 text-base">
            <span className="bg-muted flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums">3</span>
            <span>
              Tap <span className="font-semibold">Add</span>, then open LOCKED75 from your Home Screen and sign in once more.
            </span>
          </li>
        </ol>

        <div className="space-y-2">
          <Button type="button" variant="outline" className="w-full" onClick={continueToToday}>
            Continue in the browser
          </Button>
          <p className="text-muted-foreground text-center text-sm">Your name, avatar, and squad are already saved.</p>
        </div>
      </div>
    )
  }

  const deniedHelp = effectiveIos
    ? "Notifications are blocked. Open Settings, tap Notifications, tap LOCKED75, and turn on Allow Notifications. Then try again."
    : "Notifications are blocked. Open Settings, tap Apps, pick your browser or LOCKED75, tap Notifications, and turn them on. Then try again."

  return (
    <div className="flex min-h-[calc(100dvh-7rem)] flex-col justify-between gap-6">
      <div className="space-y-5">
        <div className="space-y-3">
          <div className="bg-muted text-foreground inline-flex size-12 items-center justify-center rounded-full" aria-hidden="true">
            <Bell className="size-6" />
          </div>
          <h1 id="welcome-title" className="text-[2.375rem] leading-none font-bold tracking-[-0.035em]">
            Turn on notifications
          </h1>
          <p>Hear when your squad finishes a task or has a perfect day. You can set quiet hours in You.</p>
        </div>

        {screenState === "prompt" ? <SampleNotifications /> : null}

        {screenState === "denied" ? (
          <Alert variant="destructive">
            <AlertDescription>{deniedHelp}</AlertDescription>
          </Alert>
        ) : screenState === "unsupported" ? (
          <Alert variant="destructive">
            <AlertDescription>
              This browser can&apos;t receive push notifications. You can still use the Friends tab to see every update, or try another browser.
            </AlertDescription>
          </Alert>
        ) : screenState === "not_configured" ? (
          <Alert variant="destructive">
            <AlertDescription>
              Notifications aren&apos;t set up on this server yet. You can keep going and turn them on later in You.
            </AlertDescription>
          </Alert>
        ) : errorMessage ? (
          <Alert variant="destructive">
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      <div className="space-y-3 pb-[env(safe-area-inset-bottom)]">
        {screenState === "unsupported" ? (
          <Button type="button" className="w-full" onClick={continueToToday}>
            Continue
          </Button>
        ) : (
          <div className="space-y-2">
            <Button type="button" className="w-full" onClick={handleEnable} disabled={busy}>
              {busy
                ? "One moment…"
                : showContinueAfterFailure || screenState === "error" || screenState === "not_configured"
                  ? "Try again"
                  : "Turn on notifications"}
            </Button>

            {showContinueAfterFailure || screenState === "not_configured" ? (
              <Button type="button" variant="ghost" className="w-full" onClick={continueToToday} disabled={busy}>
                Continue without notifications
              </Button>
            ) : null}
          </div>
        )}

        {!effectiveIos && !effectiveStandalone && screenState !== "unsupported" ? (
          <details className="border-t pt-2">
            <summary className="text-muted-foreground flex min-h-11 cursor-pointer list-none items-center justify-between text-sm font-medium">
              <span>Add to Home Screen (optional)</span>
              <MoreVertical className="size-4 shrink-0" aria-hidden="true" />
            </summary>
            <div className="pt-2">
              <HomeScreenHelp defaultPlatform="android" />
            </div>
          </details>
        ) : null}
      </div>
    </div>
  )
}

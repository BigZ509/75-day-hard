"use client"
import * as React from "react"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { registerPushSubscription, removePushSubscription, saveNotificationPreferences, type PushActionResult } from "./push-actions"
import { removeDevice, subscribeWhenActive } from "./push-device"
import type { PushSettings } from "./push-queries"
import { quietHoursLabel, quietHoursUnsaved } from "./push-quiet-hours"
import { decodeVapidPublicKey } from "./push-validation"

const DEFAULT_QUIET_START = "22:00"
const DEFAULT_QUIET_END = "07:00"

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text))
  return Array.from(new Uint8Array(digest), (x) => x.toString(16).padStart(2, "0")).join("")
}

export function PushControls({ initial, publicKey }: { initial: PushSettings; publicKey: string }) {
  const [settings, setSettings] = React.useState(initial)
  const saved = settings.preferences
  const [timezone, setTimezone] = React.useState(saved.timezone || "UTC")
  const [start, setStart] = React.useState(saved.quiet_start?.slice(0, 5) || DEFAULT_QUIET_START)
  const [end, setEnd] = React.useState(saved.quiet_end?.slice(0, 5) || DEFAULT_QUIET_END)
  const [status, setStatus] = React.useState("")
  const [busy, setBusy] = React.useState(false)
  const enabled = saved.enabled
  const devices = settings.subscriptions.filter((s) => s.active)
  // Equal start and end store a zero-length window, which the worker treats as no quiet hours: show it as off.
  const savedQuiet = quietHoursLabel(saved.quiet_start, saved.quiet_end)
  // A missing or malformed server key means push can't work here; say so instead of failing inside the browser API.
  const vapidKey = React.useMemo(() => decodeVapidPublicKey(publicKey), [publicKey])
  // Suggested defaults are not stored until the member saves them, so the worker does not apply them yet.
  // A cleared field ("") matches "no quiet hours" stored as null.
  const quietUnsaved = quietHoursUnsaved({ start: saved.quiet_start, end: saved.quiet_end, timezone: saved.timezone }, { start, end, timezone })

  /** Shows only what the server returned; the local state never claims a change the database did not store. */
  async function apply(action: () => Promise<PushActionResult | { result: PushActionResult; message: string }>, success: string) {
    setBusy(true)
    setStatus("")
    try {
      const outcome = await action()
      const result = "result" in outcome ? outcome.result : outcome
      if (!result.ok) return setStatus(result.message)
      setSettings(result.settings)
      setStatus("result" in outcome ? outcome.message : success)
    } catch {
      setStatus("Push settings could not be saved. Try again.")
    } finally {
      setBusy(false)
    }
  }

  async function subscribeBrowser() {
    if (!vapidKey) throw new Error("Push isn't available on this server yet.")
    if (!("serviceWorker" in navigator) || !("PushManager" in window)) throw new Error("Push notifications aren't supported in this browser.")
    const permission = await Notification.requestPermission()
    if (permission !== "granted") throw new Error("Notification permission was not granted.")
    return subscribeWhenActive(navigator.serviceWorker, vapidKey as BufferSource)
  }

  async function enable() {
    setBusy(true)
    setStatus("")
    let subscription: PushSubscription
    try {
      subscription = await subscribeBrowser()
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Push setup failed.")
      setBusy(false)
      return
    }
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
    const json = subscription.toJSON()
    await apply(async () => {
      const result = await registerPushSubscription({ endpoint: subscription.endpoint, keys: { p256dh: json.keys?.p256dh || "", auth: json.keys?.auth || "" } }, zone)
      if (!result.ok) return result
      // Claim success only if the server really stored enabled=true.
      if (!result.settings.preferences.enabled) return { ok: false, message: "Push could not be turned on. Try again." }
      setTimezone(result.settings.preferences.timezone || zone)
      return result
    }, "Push notifications are on.")
  }

  // Pause and turn-off keep the stored quiet hours, so unsaved suggestions are never persisted as a side effect.
  const savePreferences = (change: { enabled: boolean; paused: boolean }) =>
    saveNotificationPreferences({ ...change, quietStart: saved.quiet_start?.slice(0, 5) ?? null, quietEnd: saved.quiet_end?.slice(0, 5) ?? null, timezone: saved.timezone || timezone })

  const remove = (id: string) =>
    apply(
      () =>
        removeDevice({
          removeOnServer: () => removePushSubscription(id),
          browserSubscription: async () => (await navigator.serviceWorker?.getRegistration("/"))?.pushManager.getSubscription(),
          endpointHash: sha256Hex,
          removedHash: settings.subscriptions.find((s) => s.id === id)?.endpoint_hash,
        }),
      "Device removed.",
    )

  return (
    <Card>
      <CardHeader>
        <CardTitle><h2>Push notifications</h2></CardTitle>
        <CardDescription>Optional reminders for squad activity. Push messages contain no task details.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {!vapidKey ? <p className="text-muted-foreground text-sm">Push isn&apos;t available on this server yet. The Friends inbox still shows every update.</p> : null}
        {!enabled ? (
          <Button type="button" disabled={busy || !vapidKey} className="h-11" onClick={enable}>Turn on push notifications</Button>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" className="h-11" disabled={busy}
              onClick={() => apply(() => savePreferences({ enabled: true, paused: !saved.paused }), saved.paused ? "Push resumed." : "Push paused.")}>
              {saved.paused ? "Resume push" : "Pause push"}
            </Button>
            <Button type="button" variant="outline" className="h-11" disabled={busy}
              onClick={() => apply(() => savePreferences({ enabled: false, paused: false }), "Push turned off.")}>
              Turn off
            </Button>
          </div>
        )}
        {enabled && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label htmlFor="push-zone">Time zone</Label><Input className="h-11" id="push-zone" value={timezone} onChange={(e) => setTimezone(e.target.value)} /></div>
              <div><Label htmlFor="quiet-start">Quiet hours start</Label><Input className="h-11" id="quiet-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} /></div>
              <div><Label htmlFor="quiet-end">Quiet hours end</Label><Input className="h-11" id="quiet-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} /></div>
            </div>
            <p className="text-sm">{savedQuiet ? `Quiet hours: ${savedQuiet} (${saved.timezone})` : "Quiet hours are off."}</p>
            {quietUnsaved ? <p className="text-muted-foreground text-sm">Not saved yet: quiet hours apply only after you save them.</p> : null}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="secondary" className="h-11" disabled={busy}
                onClick={() => apply(() => saveNotificationPreferences({ enabled, paused: saved.paused, quietStart: start, quietEnd: end, timezone }), "Notification settings saved.")}>
                Save quiet hours
              </Button>
              {savedQuiet ? (
                <Button type="button" variant="outline" className="h-11" disabled={busy}
                  onClick={() => apply(async () => {
                    const result = await saveNotificationPreferences({ enabled, paused: saved.paused, quietStart: null, quietEnd: null, timezone })
                    // Clear the fields once the server stored "off", so no "Not saved yet" notice contradicts it.
                    if (result.ok) { setStart(""); setEnd("") }
                    return result
                  }, "Quiet hours turned off.")}>
                  Turn off quiet hours
                </Button>
              ) : null}
            </div>
            {devices.length === 0 ? (
              <div className="space-y-2 text-sm">
                <p>No device receives push right now.</p>
                <Button type="button" className="h-11" disabled={busy || !vapidKey} onClick={enable}>Add this device</Button>
              </div>
            ) : (
              <ul className="space-y-1" aria-label="Devices receiving push">
                {devices.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-x-2 text-sm">
                    <span className="min-w-0 break-all">{s.endpoint_origin}</span>
                    <Button type="button" variant="ghost" className="h-11" disabled={busy} onClick={() => remove(s.id)}>Remove device</Button>
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
        {status && <p role="status" className="text-sm">{status}</p>}
      </CardContent>
    </Card>
  )
}

"use client"
import * as React from "react"
import { ScreenSection } from "@/components/domain/screen-section"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { registerPushSubscription, removePushSubscription, saveNotificationPreferences, type PushActionResult } from "./push-actions"
import { enablePushOnDevice, removeDevice, sha256Hex } from "./push-device"
import type { PushSettings } from "./push-queries"
import { quietHoursLabel, quietHoursUnsaved } from "./push-quiet-hours"
import { decodeVapidPublicKey } from "./push-validation"

const DEFAULT_QUIET_START = "22:00"
const DEFAULT_QUIET_END = "07:00"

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

  async function enable() {
    setBusy(true)
    setStatus("")
    try {
      const outcome = await enablePushOnDevice({ publicKey, registerOnServer: registerPushSubscription })
      if (!outcome.ok) {
        setStatus(outcome.message)
        return
      }
      setSettings(outcome.settings)
      const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"
      setTimezone(outcome.settings.preferences.timezone || zone)
      setStatus(outcome.message)
    } finally {
      setBusy(false)
    }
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
    <ScreenSection title="Push notifications" description="Optional reminders for squad activity. Push messages contain no task details." className="space-y-4">
      {!vapidKey ? <p className="text-sm">Push isn&apos;t available on this server yet. The Friends inbox still shows every update.</p> : null}
      {!enabled ? (
        <Button type="button" variant="outline" disabled={busy || !vapidKey} className="w-full" onClick={enable}>
          Turn on push notifications
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button type="button" variant="outline" className="px-3" disabled={busy}
            onClick={() => apply(() => savePreferences({ enabled: true, paused: !saved.paused }), saved.paused ? "Push resumed." : "Push paused.")}>
            {saved.paused ? "Resume push" : "Pause push"}
          </Button>
          <Button type="button" variant="outline" className="px-3" disabled={busy}
            onClick={() => apply(() => savePreferences({ enabled: false, paused: false }), "Push turned off.")}>
            Turn off
          </Button>
        </div>
      )}
      {enabled && (
        <>
          <div className="bg-card space-y-4 rounded-2xl p-4">
            <p className="font-semibold wrap-anywhere">{savedQuiet ? `Quiet hours: ${savedQuiet} (${saved.timezone})` : "Quiet hours are off."}</p>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-2">
                <Label htmlFor="quiet-start">Quiet hours start</Label>
                <Input id="quiet-start" type="time" value={start} onChange={(e) => setStart(e.target.value)} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="quiet-end">Quiet hours end</Label>
                <Input id="quiet-end" type="time" value={end} onChange={(e) => setEnd(e.target.value)} />
              </div>
              <div className="col-span-2 space-y-2">
                <Label htmlFor="push-zone">Time zone</Label>
                <Input id="push-zone" value={timezone} onChange={(e) => setTimezone(e.target.value)} />
              </div>
            </div>
            {quietUnsaved ? <p className="text-muted-foreground text-sm">Not saved yet: quiet hours apply only after you save them.</p> : null}
            <div className="flex flex-col gap-2">
              <Button type="button" variant="secondary" disabled={busy}
                onClick={() => apply(() => saveNotificationPreferences({ enabled, paused: saved.paused, quietStart: start, quietEnd: end, timezone }), "Notification settings saved.")}>
                Save quiet hours
              </Button>
              {savedQuiet ? (
                <Button type="button" variant="ghost" disabled={busy}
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
          </div>
          {devices.length === 0 ? (
            <div className="space-y-3">
              <p>No device receives push right now.</p>
              <Button type="button" variant="outline" className="w-full" disabled={busy || !vapidKey} onClick={enable}>
                Add this device
              </Button>
            </div>
          ) : (
            <ul className="divide-y border-y" aria-label="Devices receiving push">
              {devices.map((s) => (
                <li key={s.id} className="flex min-h-14 flex-wrap items-center justify-between gap-x-2 py-1">
                  <span className="min-w-0 text-sm break-all">{s.endpoint_origin}</span>
                  <Button type="button" variant="ghost" size="sm" className="-mr-4" disabled={busy} onClick={() => remove(s.id)}>
                    Remove device
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {status && <p role="status" className="font-medium">{status}</p>}
    </ScreenSection>
  )
}

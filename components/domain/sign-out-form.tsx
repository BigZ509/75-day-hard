"use client"

import * as React from "react"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { signOut } from "@/features/auth/actions"
import { getBrowserTaskDraftStore } from "@/features/offline/drafts"
import { removeCurrentBrowserPushSubscription } from "@/features/notifications/push-actions"
import { clearPushBeforeSignOut } from "@/features/notifications/push-sign-out"

export function SignOutForm({ userId }: { userId: string }) {
  const clearCurrentPush = () =>
    clearPushBeforeSignOut({
      getSubscription: async () => (await navigator.serviceWorker?.getRegistration("/"))?.pushManager.getSubscription(),
      removeOnServer: removeCurrentBrowserPushSubscription,
    })
  const [confirmClear, setConfirmClear] = React.useState(false)
  const [busy, setBusy] = React.useState(false)
  const [error, setError] = React.useState("")

  const inspectDrafts = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    setBusy(true)
    setError("")
    try {
      const drafts = await getBrowserTaskDraftStore().listForUser(userId)
      if (drafts.length) {
        setConfirmClear(true)
        return
      }
      await clearCurrentPush()
      await signOut()
    } catch {
      setError("Saved drafts couldn't be checked. Try again before signing out.")
    } finally {
      setBusy(false)
    }
  }

  const clearAndSignOut = async () => {
    setBusy(true)
    setError("")
    try {
      await getBrowserTaskDraftStore().clearForUser(userId)
      await clearCurrentPush()
      await signOut()
    } catch {
      setError("Saved drafts couldn't be cleared. You are still signed in.")
      setBusy(false)
    }
  }

  return (
    <form onSubmit={inspectDrafts} className="space-y-3">
      {confirmClear ? (
        <Alert>
          <AlertDescription>
            You have unsent task drafts saved on this device. Signing out will delete them. Do you want to continue?
          </AlertDescription>
          <div className="mt-3 flex flex-col gap-2">
            <Button type="button" variant="destructive" className="h-11" disabled={busy} onClick={clearAndSignOut}>
              Delete drafts and sign out
            </Button>
            <Button type="button" variant="outline" className="h-11" disabled={busy} onClick={() => setConfirmClear(false)}>
              Cancel and keep drafts
            </Button>
          </div>
        </Alert>
      ) : (
        <Button type="submit" variant="outline" className="h-11 w-full" disabled={busy}>
          {busy ? "Checking drafts…" : "Sign out"}
        </Button>
      )}
      {error ? <p role="alert" className="text-destructive text-sm">{error}</p> : null}
    </form>
  )
}

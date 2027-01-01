"use client"

import * as React from "react"

import { InlineError } from "@/components/domain/inline-error"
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
        <div role="alert" className="bg-card space-y-4 rounded-2xl p-4">
          <p>You have unsent task drafts saved on this device. Signing out will delete them. Do you want to continue?</p>
          <div className="flex flex-col gap-2">
            <Button type="button" variant="outline" disabled={busy} onClick={clearAndSignOut}>
              Delete drafts and sign out
            </Button>
            <Button type="button" disabled={busy} onClick={() => setConfirmClear(false)}>
              Cancel and keep drafts
            </Button>
          </div>
        </div>
      ) : (
        <Button type="submit" variant="outline" className="w-full" disabled={busy}>
          {busy ? "Checking drafts…" : "Sign out"}
        </Button>
      )}
      {error ? <InlineError>{error}</InlineError> : null}
    </form>
  )
}

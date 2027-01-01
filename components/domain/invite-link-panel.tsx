"use client"

import * as React from "react"

import { JoinIcon } from "@/components/domain/icons"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { createInviteLink, type InviteState } from "@/features/squads/actions"

/**
 * Admin only. Creates an invite link (7 days, up to 10 people, T-002 defaults) and shows it once with Copy and Share.
 * The token exists only in this screen and in the link; the database keeps just its hash.
 */
export function InviteLinkPanel({ squadId, squadName }: { squadId: string; squadName: string }) {
  const [state, action, pending] = React.useActionState(createInviteLink, {} as InviteState)
  const [status, setStatus] = React.useState("")
  // Web Share exists on phones; false on the server and in browsers without it.
  const canShare = React.useSyncExternalStore(
    () => () => {},
    () => typeof navigator.share === "function",
    () => false
  )
  const link = state.path ? `${window.location.origin}${state.path}` : ""

  async function copy() {
    try {
      await navigator.clipboard.writeText(link)
      setStatus("Link copied.")
    } catch {
      setStatus("Couldn't copy. Select the link and copy it.")
    }
  }

  async function share() {
    try {
      await navigator.share({ title: `Join ${squadName} on LOCKED75`, url: link })
    } catch {
      // Cancelled by the user: nothing to do.
    }
  }

  return (
    <div className="space-y-3">
      <form action={action}>
        <input type="hidden" name="squadId" value={squadId} />
        <Button type="submit" variant="outline" className="w-full" disabled={pending}>
          <JoinIcon aria-hidden="true" />
          {pending ? "Creating…" : link ? "Create another link" : "Create invite link"}
        </Button>
      </form>
      {state.error ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      {link ? (
        <div className="space-y-2">
          <Label htmlFor="invite-link">Invite link</Label>
          <Input id="invite-link" readOnly value={link} onFocus={(event) => event.currentTarget.select()} />
          <p className="text-muted-foreground text-sm">Works for 7 days and up to 10 people. Anyone with it can join, so share it only with your squad.</p>
          <div className="flex gap-2">
            <Button type="button" className="flex-1" onClick={copy}>
              Copy
            </Button>
            {canShare ? (
              <Button type="button" variant="outline" className="flex-1" onClick={share}>
                Share
              </Button>
            ) : null}
          </div>
          <p role="status" aria-live="polite" className="min-h-5 text-sm font-medium">
            {status}
          </p>
        </div>
      ) : null}
    </div>
  )
}

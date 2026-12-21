"use client"

import { Button } from "@/components/ui/button"
import type { DraftStatus } from "@/features/offline/drafts"

export type LocalDraftState = DraftStatus | "saving" | "save_failed"

const messages: Record<LocalDraftState, string> = {
  draft: "Saved on this device",
  pending: "Pending · no XP until it syncs",
  retrying: "Retrying submission…",
  failed: "Couldn't submit. Your draft is saved on this device.",
  saving: "Saving draft on this device…",
  save_failed: "This draft couldn't be saved on this device.",
}

export function OfflineTaskStatus({
  status,
  errorCode,
  onRetry,
  onDiscard,
}: {
  status?: LocalDraftState
  errorCode?: string
  onRetry?: () => void
  onDiscard?: () => void
}) {
  if (!status) return null
  const isDeadlineFailure = status === "failed" && errorCode === "deadline_passed"
  return (
    <div className="space-y-2 rounded-lg border bg-muted/40 px-3 py-2">
      <p role="status" className="text-muted-foreground text-sm">
        {isDeadlineFailure
          ? "Today's window has closed (local midnight). This task can no longer be completed. Your draft is still saved on this device."
          : status === "failed" && errorCode === "invalid_proof"
            ? "The saved upload expired. Your photo is still saved here; retry to upload it again."
            : messages[status]}
      </p>
      {status === "failed" && !isDeadlineFailure && onRetry ? <Button type="button" variant="outline" className="h-11 w-full" onClick={onRetry}>Retry now</Button> : null}
      {onDiscard ? <Button type="button" variant="ghost" className="h-11 w-full" onClick={onDiscard}>Discard saved draft</Button> : null}
    </div>
  )
}

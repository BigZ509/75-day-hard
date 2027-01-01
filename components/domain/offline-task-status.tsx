"use client"

import { useEffect, useRef } from "react"

import { Button } from "@/components/ui/button"
import type { DraftStatus } from "@/features/offline/drafts"

export type LocalDraftState = DraftStatus | "saving" | "save_failed"

/** Handed over to the retry loop: it sends itself, so there is nothing to press. */
export const isQueued = (status?: LocalDraftState) => status === "pending" || status === "retrying"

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
  // News about sending must not sit below the edge of the sheet; "Saved on this device" may.
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (status === "pending" || status === "failed") box.current?.scrollIntoView({ block: "nearest" })
  }, [status, errorCode])
  if (!status) return null
  const isDeadlineFailure = status === "failed" && errorCode === "deadline_passed"
  return (
    <div ref={box} className="bg-card scroll-my-4 space-y-2 rounded-2xl p-3">
      <p role="status" className="px-1 leading-snug">
        {isDeadlineFailure
          ? "Today's window has closed (local midnight). This task can no longer be completed. Your draft is still saved on this device."
          : status === "failed" && errorCode === "invalid_proof"
            ? "The saved upload expired. Your photo is still saved here; retry to upload it again."
            : messages[status]}
      </p>
      {status === "failed" && !isDeadlineFailure && onRetry ? <Button type="button" variant="outline" className="w-full" onClick={onRetry}>Retry now</Button> : null}
      {onDiscard ? <Button type="button" variant="ghost" className="w-full" onClick={onDiscard}>Discard saved draft</Button> : null}
    </div>
  )
}

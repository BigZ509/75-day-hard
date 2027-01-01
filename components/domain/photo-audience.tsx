"use client"

import { useState } from "react"

import { AudienceChoice } from "@/components/domain/audience-choice"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { setPhotoSharing } from "@/features/photos/actions"
import { photoSharingMessage } from "@/features/photos/sharing"
import { cn } from "@/lib/utils"

interface PhotoAudienceProps {
  taskId: string
  shared: boolean
  squadName: string
  onSaved: (shared: boolean) => void
}

/** The author's choice of who sees their photo, on any day (T-110). It moves only once the server has saved it. */
export function PhotoAudience({ taskId, shared, squadName, onSaved }: PhotoAudienceProps) {
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function choose(next: boolean) {
    if (saving || next === shared) return
    setSaving(true)
    setSaved(false)
    setError(null)
    // Offline the call itself throws; the server may not have heard it.
    const result = await setPhotoSharing(taskId, next).catch(() => ({ ok: false, error: "failed" }) as const)
    setSaving(false)
    if (!result.ok) return setError(photoSharingMessage(result.error, shared))
    onSaved(result.shared)
    setSaved(true)
  }

  return (
    <div className="space-y-2">
      {/* Not disabled while saving: that would drop the keyboard focus. `choose` ignores a second tap. */}
      <AudienceChoice squadName={squadName} shared={shared} onChange={(next) => void choose(next)} />
      <p role="status" className={cn("text-sm", !saving && !saved && "sr-only")}>
        {saving ? "Saving" : saved ? (shared ? "Saved. Your squad can see this photo now." : "Saved. Only you can see this photo now.") : ""}
      </p>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <p className="text-muted-foreground text-sm">Reactions and comments stay on the finished task.</p>
    </div>
  )
}

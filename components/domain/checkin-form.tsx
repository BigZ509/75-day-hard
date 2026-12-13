"use client"

import { useRouter } from "next/navigation"
import * as React from "react"

import { PhotoProofField } from "@/components/domain/photo-proof-field"
import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Label } from "@/components/ui/label"
import { MilestoneUnlocked } from "@/components/ui/milestone-unlocked"
import { Textarea } from "@/components/ui/textarea"
import { submitCheckIn, type CheckInState } from "@/features/journey/actions"
import { taskErrorMessage } from "@/lib/challenge/task-errors"

const QUESTIONS = [
  { name: "accomplishments", label: "What did you accomplish?" },
  { name: "obstacle", label: "What got in the way?" },
  { name: "progress", label: "What progress can you measure?" },
  { name: "adjustment", label: "What will you adjust next?" },
] as const

/**
 * Today's milestone check-in. Private to you; the squad only sees that you reached the milestone. The celebration
 * opens only after the database confirmed the save (plan stage D).
 */
export function CheckInForm({ challengeId, day, label }: { challengeId: string; day: number; label: string }) {
  const router = useRouter()
  const [state, action, pending] = React.useActionState<CheckInState, FormData>(submitCheckIn, {})
  // Open while there's a confirmed save the member hasn't dismissed yet.
  const [dismissedDay, setDismissedDay] = React.useState<number | undefined>()
  const celebrating = state.savedDay !== undefined && state.savedDay !== dismissedDay

  // Optional private photo (M2 D2): stored and checked by the upload route first, then saved with the check-in.
  // Same pattern as task photos: locked while sending (review 03 R1), saving dispatched in a new transition (07 R1).
  const [photo, setPhoto] = React.useState<File | null>(null)
  const [preparing, setPreparing] = React.useState(false) // a chosen photo isn't ready yet: wait (review 18 R2)
  const [uploadError, setUploadError] = React.useState("")
  const [uploading, startUpload] = React.useTransition()
  const busy = pending || uploading
  // Controlled answers: a form action resets uncontrolled fields when it finishes, even when nothing was saved
  // (a failed upload or a refused save). The answers stay until the database confirms the check-in (review 18 R1).
  const [answers, setAnswers] = React.useState<Record<string, string>>({})
  const submit = (form: FormData) => {
    if (preparing) return // the chosen photo isn't ready; never save without it by accident
    if (!photo) {
      action(form)
      return
    }
    setUploadError("")
    startUpload(async () => {
      const body = new FormData()
      body.set("checkinChallengeId", challengeId)
      body.set("file", photo)
      const response = await fetch("/api/proof", { method: "POST", body }).catch(() => null)
      const result = response ? ((await response.json().catch(() => ({}))) as { intentId?: string; error?: string }) : {}
      if (!response?.ok || !result.intentId) {
        setUploadError(taskErrorMessage({ message: result.error ?? "upload_failed" }))
        return
      }
      form.set("intentId", result.intentId)
      React.startTransition(() => action(form))
    })
  }

  return (
    <>
      <form action={submit} className="space-y-4">
        <input type="hidden" name="challengeId" value={challengeId} />
        <input type="hidden" name="day" value={day} />
        {QUESTIONS.map((q) => (
          <div key={q.name} className="space-y-2">
            <Label htmlFor={`checkin-${q.name}`}>{q.label}</Label>
            <Textarea
              id={`checkin-${q.name}`}
              name={q.name}
              rows={2}
              maxLength={1000}
              required
              value={answers[q.name] ?? ""}
              onChange={(event) => setAnswers((current) => ({ ...current, [q.name]: event.target.value }))}
              className="min-h-11 text-base"
            />
          </div>
        ))}
        <fieldset className="space-y-2">
          <legend className="text-sm font-medium">Photo (optional, private)</legend>
          <PhotoProofField onChange={setPhoto} onPreparingChange={setPreparing} disabled={busy} />
        </fieldset>
        <p className="text-muted-foreground text-sm">Private to you, photo included. Your squad only sees that you reached this milestone. No XP.</p>
        {uploadError || state.error ? (
          <Alert variant="destructive">
            <AlertDescription>{uploadError || state.error}</AlertDescription>
          </Alert>
        ) : null}
        <Button type="submit" className="h-11 w-full" disabled={busy || preparing}>
          {busy ? "Saving…" : preparing ? "Preparing photo…" : "Save check-in"}
        </Button>
      </form>
      <MilestoneUnlocked
        open={celebrating}
        onOpenChange={(open) => {
          if (open) return
          setDismissedDay(state.savedDay)
          router.refresh() // now show the saved state: the form goes, the milestone shows as reached
        }}
        milestone={{ id: `check-in-day-${day}`, name: `Day ${day}: ${label}`, description: "Check-in saved", trigger: "metric" }}
      />
    </>
  )
}

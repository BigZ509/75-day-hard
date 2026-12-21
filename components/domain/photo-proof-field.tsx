"use client"

import imageCompression from "browser-image-compression"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { latestOnly } from "@/lib/util/latest"

/**
 * Camera or library, then a preview. The photo is shrunk and re-encoded as JPEG in the browser (this also converts
 * iPhone HEIC photos and drops location data); the server checks and strips it again before storing (D-028).
 */
export function PhotoProofField({
  photo,
  onChange,
  onPreparingChange,
  disabled = false,
}: {
  photo?: File | null
  onChange: (photo: File | null) => void
  /** True while a chosen photo is being prepared: callers must not submit until it's ready (review 18 R2) */
  onPreparingChange?: (preparing: boolean) => void
  disabled?: boolean
}) {
  const cameraInput = React.useRef<HTMLInputElement>(null)
  const libraryInput = React.useRef<HTMLInputElement>(null)
  const [localPhoto, setLocalPhoto] = React.useState<File | null>(null)
  const effectivePhoto = photo === undefined ? localPhoto : photo
  const [preview, setPreview] = React.useState<string | null>(null)
  const [previewPhoto, setPreviewPhoto] = React.useState<File | null>(null)
  const visiblePreview = effectivePhoto && previewPhoto === effectivePhoto ? preview : null
  const [status, setStatus] = React.useState("")
  const latest = React.useRef(latestOnly())

  React.useEffect(() => {
    if (!effectivePhoto) {
      return
    }
    const url = URL.createObjectURL(effectivePhoto)
    let active = true
    queueMicrotask(() => {
      if (!active) return
      setPreview(url)
      setPreviewPhoto(effectivePhoto)
    })
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [effectivePhoto])

  async function pick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ""
    if (!file) return
    // A new choice replaces the old one at once: nothing can be sent until it's ready, and a slower earlier
    // preparation can't overwrite it when it finishes (review R4).
    const ticket = latest.current.begin()
    if (photo === undefined) setLocalPhoto(null)
    onChange(null)
    onPreparingChange?.(true)
    setStatus("Preparing photo…")
    try {
      const jpeg = await imageCompression(file, { maxSizeMB: 2, maxWidthOrHeight: 2048, fileType: "image/jpeg", initialQuality: 0.85, useWebWorker: true })
      if (!latest.current.isCurrent(ticket)) return
      const ready = new File([jpeg], "proof.jpg", { type: "image/jpeg" })
      setStatus("")
      if (photo === undefined) setLocalPhoto(ready)
      onChange(ready)
      onPreparingChange?.(false)
    } catch {
      if (!latest.current.isCurrent(ticket)) return
      setPreview(null)
      setStatus("That file couldn't be read as a photo. Try another one.")
      onChange(null)
      onPreparingChange?.(false)
    }
  }

  return (
    <div className="space-y-3">
      {/* Hidden pickers: the two visible 44px buttons below are the controls; these only open the camera or library. */}
      <input ref={cameraInput} type="file" accept="image/*" capture="environment" onChange={pick} hidden aria-label="Take photo" />
      <input ref={libraryInput} type="file" accept="image/*" onChange={pick} hidden aria-label="Choose photo" />
      {visiblePreview ? (
        // eslint-disable-next-line @next/next/no-img-element -- a local preview (object URL), not a remote image
        <img src={visiblePreview} alt="Your photo, ready to send" className="max-h-64 w-full rounded-lg border object-contain" />
      ) : null}
      <div className="flex gap-2">
        <Button type="button" variant={visiblePreview ? "outline" : "default"} className="h-11 flex-1" disabled={disabled} onClick={() => cameraInput.current?.click()}>
          {visiblePreview ? "Retake" : "Take photo"}
        </Button>
        <Button type="button" variant="outline" className="h-11 flex-1" disabled={disabled} onClick={() => libraryInput.current?.click()}>
          Choose photo
        </Button>
      </div>
      <p role="status" aria-live="polite" className="text-muted-foreground min-h-5 text-sm">
        {status}
      </p>
    </div>
  )
}

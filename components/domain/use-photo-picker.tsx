"use client"

import imageCompression from "browser-image-compression"
import * as React from "react"

import { latestOnly } from "@/lib/util/latest"

/**
 * The phone's own camera or photo library, as two hidden file inputs. `openCamera` and `openLibrary` must run directly in
 * the tap: a phone refuses to open them after any waiting. Nothing asks for a permission, and cancelling does nothing.
 */
export function usePickerInputs(onPick: (file: File) => void, labels: { camera: string; library: string } = { camera: "Take photo", library: "Choose photo" }) {
  const camera = React.useRef<HTMLInputElement>(null)
  const library = React.useRef<HTMLInputElement>(null)
  const pick = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = "" // so the same photo can be chosen again
    if (file) onPick(file)
  }
  return {
    openCamera: () => camera.current?.click(),
    openLibrary: () => library.current?.click(),
    inputs: (
      <>
        <input ref={camera} type="file" accept="image/*" capture="environment" onChange={pick} hidden aria-label={labels.camera} />
        <input ref={library} type="file" accept="image/*" onChange={pick} hidden aria-label={labels.library} />
      </>
    ),
  }
}

export type PhotoStatus = "" | "preparing" | "unreadable"

/**
 * Prepares a chosen photo: shrunk and re-encoded as JPEG in the browser (this also converts iPhone HEIC photos and drops
 * location data); the server checks and strips it again before storing (D-028).
 */
export function usePreparedPhoto({ onChange, onPreparingChange }: { onChange: (photo: File | null) => void; onPreparingChange?: (preparing: boolean) => void }) {
  const [status, setStatus] = React.useState<PhotoStatus>("")
  const latest = React.useRef(latestOnly())
  const prepare = React.useCallback(
    async (file: File) => {
      // A new choice replaces the old one at once: nothing can be sent until it's ready, and a slower earlier
      // preparation can't overwrite it when it finishes (review R4).
      const ticket = latest.current.begin()
      onChange(null)
      onPreparingChange?.(true)
      setStatus("preparing")
      try {
        const jpeg = await imageCompression(file, { maxSizeMB: 2, maxWidthOrHeight: 2048, fileType: "image/jpeg", initialQuality: 0.85, useWebWorker: true })
        if (!latest.current.isCurrent(ticket)) return
        setStatus("")
        onChange(new File([jpeg], "proof.jpg", { type: "image/jpeg" }))
      } catch {
        if (!latest.current.isCurrent(ticket)) return
        setStatus("unreadable")
        onChange(null)
      }
      onPreparingChange?.(false)
    },
    [onChange, onPreparingChange]
  )
  return { prepare, status }
}

/** An address for showing a photo that is still only on this device; released when it changes. */
export function useLocalPreview(photo: Blob | null): string | null {
  const [shown, setShown] = React.useState<{ photo: Blob; url: string } | null>(null)
  React.useEffect(() => {
    if (!photo) return
    const url = URL.createObjectURL(photo)
    let active = true
    queueMicrotask(() => {
      if (active) setShown({ photo, url })
    })
    return () => {
      active = false
      URL.revokeObjectURL(url)
    }
  }, [photo])
  return photo && shown?.photo === photo ? shown.url : null
}

"use client"

import { Camera, Images, LoaderCircle } from "lucide-react"
import * as React from "react"

import { Button } from "@/components/ui/button"
import { useLocalPreview, usePickerInputs, usePreparedPhoto } from "@/components/domain/use-photo-picker"

interface PhotoProofFieldProps {
  photo?: File | null
  onChange: (photo: File | null) => void
  /** True while a chosen photo is being prepared: callers must not submit until it's ready (review 18 R2) */
  onPreparingChange?: (preparing: boolean) => void
  disabled?: boolean
  /** A photo already picked on the way here (from a frame on Today); prepared once, as if it was chosen here */
  first?: File | null
}

/** Camera or library, then the preview with both still in reach. */
export function PhotoProofField({ photo, onChange, onPreparingChange, disabled = false, first }: PhotoProofFieldProps) {
  const [localPhoto, setLocalPhoto] = React.useState<File | null>(null)
  const controlled = photo !== undefined
  const shown = controlled ? photo : localPhoto
  const preview = useLocalPreview(shown)

  // The form's own handler changes on every render; preparing a photo must report to the newest one.
  const report = React.useRef({ onChange, onPreparingChange })
  React.useEffect(() => {
    report.current = { onChange, onPreparingChange }
  })
  const change = React.useCallback(
    (next: File | null) => {
      if (!controlled) setLocalPhoto(next)
      report.current.onChange(next)
    },
    [controlled]
  )
  const preparing = React.useCallback((value: boolean) => report.current.onPreparingChange?.(value), [])
  const { prepare, status } = usePreparedPhoto({ onChange: change, onPreparingChange: preparing })
  const { openCamera, openLibrary, inputs } = usePickerInputs((file) => void prepare(file))

  const started = React.useRef(false)
  React.useEffect(() => {
    if (!first || started.current) return
    started.current = true
    void prepare(first)
  }, [first, prepare])

  const waiting = status === "preparing"
  return (
    <div className="space-y-2">
      {inputs}
      {preview ? (
        <div className="bg-muted relative">
          {/* eslint-disable-next-line @next/next/no-img-element -- a local preview (object URL), not a remote image */}
          <img src={preview} alt="Your photo, ready to send" className="animate-develop mx-auto block max-h-[min(40dvh,22rem)] min-h-40 w-full object-contain" />
          <div className="absolute inset-x-3 bottom-3 flex justify-between gap-2">
            <Button type="button" variant="secondary" size="sm" className="bg-card text-card-foreground" disabled={disabled} onClick={openCamera}>
              <Camera aria-hidden="true" />
              Retake
            </Button>
            <Button type="button" variant="secondary" size="sm" className="bg-card text-card-foreground" disabled={disabled} onClick={openLibrary}>
              <Images aria-hidden="true" />
              Choose photo
            </Button>
          </div>
        </div>
      ) : (
        <div className="bg-muted relative flex min-h-52 flex-col items-center justify-center gap-4 px-6 py-8">
          <span aria-hidden="true" className="viewfinder pointer-events-none absolute inset-3" />
          {waiting ? (
            <LoaderCircle className="size-8 motion-safe:animate-spin" aria-hidden="true" />
          ) : (
            <div className="grid w-full max-w-64 gap-2">
              <Button type="button" data-first-focus disabled={disabled} onClick={openCamera}>
                <Camera aria-hidden="true" />
                Take photo
              </Button>
              <Button type="button" variant="outline" disabled={disabled} onClick={openLibrary}>
                <Images aria-hidden="true" />
                Choose photo
              </Button>
            </div>
          )}
        </div>
      )}
      <p role="status" aria-live="polite" className="px-4 empty:hidden">
        {waiting ? "Preparing photo…" : status === "unreadable" ? "That file couldn't be read as a photo. Try another one." : ""}
      </p>
    </div>
  )
}

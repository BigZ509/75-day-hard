"use client"

import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, Minus, Plus, type LucideIcon } from "lucide-react"
import * as React from "react"

import { AvatarProblem } from "@/components/domain/avatar-problem"
import { Button } from "@/components/ui/button"
import { centered, cropSide, dragBy, MAX_ZOOM, MIN_ZOOM, placement, zoomTo, type Crop, type Picture } from "@/lib/avatars-crop"
import { cn } from "@/lib/utils"

const FRAME = 256
const STEP = 0.05 // of the frame, per arrow key or button
const ZOOM_STEP = 0.2
/** Twice what the server keeps, so its re-encoding costs no visible quality. */
const OUTPUT = 1024

const MOVES: { label: string; key: string; icon: LucideIcon; right: number; down: number }[] = [
  { label: "Move left", key: "ArrowLeft", icon: ArrowLeft, right: -STEP, down: 0 },
  { label: "Move up", key: "ArrowUp", icon: ArrowUp, right: 0, down: -STEP },
  { label: "Move down", key: "ArrowDown", icon: ArrowDown, right: 0, down: STEP },
  { label: "Move right", key: "ArrowRight", icon: ArrowRight, right: STEP, down: 0 },
]

interface AvatarCropProps {
  /** The chosen file as an object URL */
  url: string
  confirmLabel: string
  pendingLabel: string
  pending: boolean
  error: string
  onCrop: (file: File) => void
  onUnreadable: () => void
  onBack: () => void
  /** Extra fields above the buttons */
  children?: React.ReactNode
}

/**
 * Fits a picture into the round frame: drag, pinch, the slider, buttons or keys. Everything happens in the browser; only
 * the finished square is handed on, without the rest of the picture or any of its metadata.
 */
export function AvatarCrop({ url, confirmLabel, pendingLabel, pending, error, onCrop, onUnreadable, onBack, children }: AvatarCropProps) {
  const image = React.useRef<HTMLImageElement>(null)
  const pointers = React.useRef(new Map<number, { x: number; y: number }>())
  const [picture, setPicture] = React.useState<Picture | null>(null)
  const [crop, setCrop] = React.useState<Crop>({ zoom: 1, x: 0, y: 0 })
  const zoomId = React.useId()
  const helpId = React.useId()

  const change = (next: (picture: Picture, crop: Crop) => Crop) => {
    if (picture && !pending) setCrop((current) => next(picture, current))
  }
  const move = (right: number, down: number) => change((p, c) => dragBy(p, c, right, down))
  const zoom = (by: number) => change((p, c) => zoomTo(p, c, c.zoom + by))

  function onPointerMove(event: React.PointerEvent) {
    const before = pointers.current.get(event.pointerId)
    if (!before) return
    const now = { x: event.clientX, y: event.clientY }
    const other = [...pointers.current].find(([id]) => id !== event.pointerId)?.[1]
    pointers.current.set(event.pointerId, now)
    // Two fingers: each moves half of the picture's shift, and their distance sets the zoom.
    const share = other ? 0.5 : 1
    move(((now.x - before.x) / FRAME) * share, ((now.y - before.y) / FRAME) * share)
    if (other) {
      const distance = (p: { x: number; y: number }) => Math.max(1, Math.hypot(p.x - other.x, p.y - other.y))
      change((p, c) => zoomTo(p, c, (c.zoom * distance(now)) / distance(before)))
    }
  }
  const releasePointer = (event: React.PointerEvent) => pointers.current.delete(event.pointerId)

  function onKeyDown(event: React.KeyboardEvent) {
    const direction = MOVES.find((m) => m.key === event.key)
    if (direction) move(direction.right, direction.down)
    else if (event.key === "+" || event.key === "=") zoom(ZOOM_STEP)
    else if (event.key === "-") zoom(-ZOOM_STEP)
    else return
    event.preventDefault()
  }

  function confirm() {
    if (!image.current || !picture) return
    const side = cropSide(picture, crop.zoom)
    const canvas = document.createElement("canvas")
    canvas.width = canvas.height = OUTPUT
    const context = canvas.getContext("2d")
    if (!context) return onUnreadable()
    context.fillStyle = "#fff" // JPEG has no transparency
    context.fillRect(0, 0, OUTPUT, OUTPUT)
    context.imageSmoothingQuality = "high"
    context.drawImage(image.current, crop.x - side / 2, crop.y - side / 2, side, side, 0, 0, OUTPUT, OUTPUT)
    canvas.toBlob((blob) => (blob ? onCrop(new File([blob], "avatar.jpg", { type: "image/jpeg" })) : onUnreadable()), "image/jpeg", 0.92)
  }

  return (
    <>
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 pb-4">
        <div
          role="group"
          tabIndex={0}
          aria-label="Your picture in the round frame"
          aria-describedby={helpId}
          data-vaul-no-drag // dragging here moves the picture, not the sheet
          onPointerDown={(event) => {
            event.currentTarget.setPointerCapture(event.pointerId)
            pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY })
          }}
          onPointerMove={onPointerMove}
          onPointerUp={releasePointer}
          onPointerCancel={releasePointer}
          onKeyDown={onKeyDown}
          className="focus-visible:ring-ring focus-visible:ring-offset-background bg-muted relative mx-auto cursor-grab touch-none overflow-hidden rounded-lg outline-none select-none focus-visible:ring-[3px] focus-visible:ring-offset-2 active:cursor-grabbing"
          style={{ width: FRAME, height: FRAME }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- a local file (object URL), not a remote image */}
          <img
            ref={image}
            src={url}
            alt=""
            draggable={false}
            onLoad={(event) => {
              const { naturalWidth: width, naturalHeight: height } = event.currentTarget
              if (!width || !height) return onUnreadable()
              setPicture({ width, height })
              setCrop(centered({ width, height }))
            }}
            onError={onUnreadable}
            className={cn("pointer-events-none absolute max-w-none", !picture && "invisible")}
            style={picture ? placement(picture, crop, FRAME) : undefined}
          />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 rounded-full border-2 border-white shadow-[0_0_0_999px_rgb(0_0_0/0.55)]" />
        </div>
        <p id={helpId} className="text-muted-foreground text-center text-sm">
          Drag to move. Pinch or use the slider to zoom.
        </p>

        <div className="mx-auto max-w-xs space-y-2" data-vaul-no-drag>
          <div className="flex items-center gap-2">
            <Button type="button" variant="outline" className="size-11" aria-label="Zoom out" disabled={pending} onClick={() => zoom(-ZOOM_STEP)}>
              <Minus aria-hidden="true" />
            </Button>
            <label htmlFor={zoomId} className="sr-only">
              Zoom
            </label>
            <input
              id={zoomId}
              type="range"
              min={MIN_ZOOM * 100}
              max={MAX_ZOOM * 100}
              step={5}
              value={Math.round(crop.zoom * 100)}
              aria-valuetext={`${Math.round(crop.zoom * 100)}%`}
              disabled={pending}
              onChange={(event) => {
                const value = Number(event.target.value) / 100
                change((p, c) => zoomTo(p, c, value))
              }}
              className="accent-primary h-11 min-w-0 flex-1"
            />
            <Button type="button" variant="outline" className="size-11" aria-label="Zoom in" disabled={pending} onClick={() => zoom(ZOOM_STEP)}>
              <Plus aria-hidden="true" />
            </Button>
          </div>
          <div className="flex justify-center gap-2">
            {MOVES.map(({ label, icon: Icon, right, down }) => (
              <Button key={label} type="button" variant="outline" className="size-11" aria-label={label} disabled={pending} onClick={() => move(right, down)}>
                <Icon aria-hidden="true" />
              </Button>
            ))}
          </div>
        </div>

        <div aria-hidden="true" className="flex items-end justify-center gap-6">
          {[96, 40, 24].map((size) => (
            <span key={size} className="flex flex-col items-center gap-1">
              <span className="bg-muted relative block overflow-hidden rounded-full" style={{ width: size, height: size }}>
                {picture ? (
                  // eslint-disable-next-line @next/next/no-img-element -- the same local file, small
                  <img src={url} alt="" draggable={false} className="absolute max-w-none" style={placement(picture, crop, size)} />
                ) : null}
              </span>
              <span className="text-muted-foreground text-xs">{size === 96 ? "You" : size === 40 ? "Lists" : "Small"}</span>
            </span>
          ))}
        </div>
        {children}
      </div>

      <div className="space-y-2 border-t px-4 pt-3 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        {error ? (
          <AvatarProblem>{error}</AvatarProblem>
        ) : null}
        <div className="flex gap-2">
          <Button type="button" variant="outline" className="h-11 flex-1" disabled={pending} onClick={onBack}>
            Back
          </Button>
          <Button type="button" className="h-11 flex-1" disabled={pending || !picture} onClick={confirm}>
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </div>
      </div>
    </>
  )
}

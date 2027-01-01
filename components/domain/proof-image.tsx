"use client"

import { ImageOff } from "lucide-react"
import { useCallback, useState } from "react"

import { cn } from "@/lib/utils"

interface ProofImageProps {
  /** From photoUrl(path, size): "small" in grids and strips, "medium" in the feed and the viewer */
  src: string
  /** Whose photo of what. Pass "" only when the control around it already says so. */
  alt: string
  /** Its size and shape, for example "aspect-[4/5] w-full" or "size-full" */
  className?: string
  /** False for the one photo at the top of a screen */
  lazy?: boolean
}

/** A phone screenshot (a step counter) is at least this much taller than wide; its number is at the top. */
const TALL = 1.9

/**
 * A photo from /api/photo that fills its box. A tall screenshot shows its top. One that can't load (unshared a moment ago,
 * no connection) becomes a neutral placeholder of the same size, so nothing jumps.
 */
export function ProofImage({ src, alt, className, lazy = true }: ProofImageProps) {
  // Remembered with its address: a new address gets a new chance.
  const [broken, setBroken] = useState<string | null>(null)
  const [tall, setTall] = useState(false)
  const measure = useCallback((img: HTMLImageElement) => setTall(img.naturalHeight >= img.naturalWidth * TALL), [])
  // The image can load or fail before React attaches its handlers, so also look when it mounts.
  const ref = useCallback(
    (img: HTMLImageElement | null) => {
      if (!img?.complete || !img.currentSrc) return
      if (img.naturalWidth === 0) setBroken(src)
      else measure(img)
    },
    [src, measure]
  )
  if (broken === src) {
    return (
      <span
        role={alt ? "img" : undefined}
        aria-label={alt ? `${alt}, not available` : undefined}
        className={cn("bg-muted text-muted-foreground flex items-center justify-center", className)}
      >
        <ImageOff className="size-6 max-h-1/2 max-w-1/2" aria-hidden="true" />
      </span>
    )
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- /api/photo checks access on every request (D-029)
    <img
      ref={ref}
      src={src}
      alt={alt}
      draggable={false}
      data-tall={tall || undefined}
      loading={lazy ? "lazy" : undefined}
      decoding="async"
      onLoad={(event) => measure(event.currentTarget)}
      onError={() => setBroken(src)}
      className={cn("bg-muted block object-cover", tall && "object-top", className)}
    />
  )
}

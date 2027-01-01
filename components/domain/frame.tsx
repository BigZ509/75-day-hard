import type * as React from "react"
import { CloudOff, Lock, RefreshCw, RotateCcw, Save, type LucideIcon } from "lucide-react"

import { ProofImage } from "@/components/domain/proof-image"
import type { DraftStatus } from "@/features/offline/drafts"
import { lightAt } from "@/lib/challenge/light"
import { cn } from "@/lib/utils"

/**
 * One task of one day, as a square-cornered tile. It fills its parent, so the parent sets the size. It never handles taps:
 * wrap it in a button or link, or give an open frame its controls as children.
 */
type FrameProps = {
  slotId: string
  /** The task's name on the frame. Leave out in small strips; then the wrapper must name it for screen readers. */
  title?: string
  /** The second line: a time when it's done, "Photo needed, 20 XP" when it's open */
  detail?: string
  className?: string
  children?: React.ReactNode
} & (
  | {
      state: "done"
      /** Minute of the day it was finished, from minuteOfDay(completedAt, timeZone). Sets the color without a photo. */
      minute: number
      /** src from photoUrl(). Without a visible photo leave it out: a friend's private photo looks like any other task. */
      photo?: { src: string; alt: string; lazy?: boolean }
      /** The viewer's own photo that only they can see. Never set it for someone else. */
      onlyYou?: boolean
      /** Just accepted by the server: the picture develops once */
      fresh?: boolean
      /** Keeps the name and time on one short line (e.g. Movement, so a step count stays clear on a 320x320 top crop) */
      compactLabel?: boolean
    }
  | {
      state: "open"
      /** Draws the corner marks of a camera viewfinder */
      camera?: boolean
      /** A draft on this device. It says so, and still looks open: nothing is done until the server accepts it. */
      draft?: DraftStatus
      /** The draft's own photo, still only on this device (an object URL). Dimmed, so it never looks finished. */
      draftPhoto?: string | null
    }
)

const DRAFTS: Record<DraftStatus, { label: string; icon: LucideIcon }> = {
  draft: { label: "Saved", icon: Save },
  pending: { label: "Pending", icon: CloudOff },
  retrying: { label: "Retrying", icon: RefreshCw },
  failed: { label: "Retry needed", icon: RotateCcw },
}

export function Frame(props: FrameProps) {
  const { slotId, title, detail, className, children } = props
  const box = cn("group/frame @container relative block size-full min-w-0 overflow-hidden text-left", className)

  if (props.state === "open") {
    const draft = props.draft ? DRAFTS[props.draft] : null
    const waiting = draft && props.draftPhoto
    return (
      <span className={cn(box, "bg-muted text-foreground")} data-frame={waiting ? "draft-photo" : "open"}>
        {waiting ? (
          // eslint-disable-next-line @next/next/no-img-element -- a local preview (object URL), not a remote image
          <img src={props.draftPhoto!} alt="" draggable={false} className="absolute inset-0 size-full object-cover brightness-75 grayscale-60" />
        ) : null}
        {props.camera ? <span aria-hidden="true" className={cn("viewfinder absolute inset-2.5", waiting && "[--c:#fff]")} /> : null}
        {draft ? <Badge icon={draft.icon}>{draft.label}</Badge> : null}
        {title ? (
          <Label
            title={title}
            detail={waiting ? "Not sent yet" : detail}
            className={cn("absolute inset-x-0 bottom-0", waiting ? "scrim px-5 pt-1 pb-4.5" : props.camera ? "px-5 pb-4.5" : "px-2.5 pb-2.5")}
            detailClassName={waiting ? undefined : "text-muted-foreground"}
          />
        ) : null}
        {children}
      </span>
    )
  }

  const { minute, photo, onlyYou, fresh, compactLabel } = props
  if (photo) {
    return (
      <span className={cn(box, "bg-muted")} data-frame="photo">
        <ProofImage {...photo} className={cn("absolute inset-0 size-full", fresh && "animate-develop")} />
        {/* A hairline, so a white screenshot has an edge on a white page. */}
        <span aria-hidden="true" className="absolute inset-0 inset-ring inset-ring-black/10 dark:inset-ring-white/10" />
        {title ? (
          <Label
            title={title}
            detail={detail}
            className={cn(
              "scrim absolute inset-x-0 bottom-0 px-2.5 pt-1 pb-2.5",
              // A step counter's number sits low in the picture: name and time share one line there, under a short fade.
              compactLabel
                ? "flex flex-wrap items-baseline justify-between gap-x-2 gap-y-0 pb-1.5 before:h-1.5"
                : "group-has-data-tall/frame:flex group-has-data-tall/frame:flex-wrap group-has-data-tall/frame:items-baseline group-has-data-tall/frame:justify-between group-has-data-tall/frame:gap-x-2 group-has-data-tall/frame:gap-y-0 group-has-data-tall/frame:pb-1.5 group-has-data-tall/frame:before:h-1.5"
            )}
          />
        ) : null}
        {onlyYou ? <Badge icon={Lock}>Only you</Badge> : null}
        {children}
      </span>
    )
  }
  const light = lightAt(minute)
  return (
    <span className={cn(box, fresh && "animate-develop")} style={{ backgroundColor: light.color, color: light.ink }} data-frame="color">
      <svg
        aria-hidden="true"
        viewBox={title ? "0 0 100 118" : "0 0 100 76"}
        preserveAspectRatio={title ? "xMidYMin meet" : "xMidYMid meet"}
        className="absolute inset-0 size-full"
        style={{ "--shape": light.shape, "--shade": light.shade, "--ground": light.color } as React.CSSProperties}
      >
        {SHAPES[slotId] ?? SHAPES.fallback}
      </svg>
      {title ? <Label title={title} detail={detail} className="absolute inset-x-0 bottom-0 px-2.5 pb-2.5" /> : null}
      {children}
    </span>
  )
}

/** A place that is still empty: tasks not done yet in a strip, days still to come. */
export function EmptyFrame({ className }: { className?: string }) {
  return <span aria-hidden="true" className={cn("bg-muted block size-full min-w-0", className)} data-frame="empty" />
}

function Label({ title, detail, className, detailClassName }: { title: string; detail?: string; className?: string; detailClassName?: string }) {
  return (
    <span className={cn("text-[15px] leading-tight font-semibold wrap-break-word", className)}>
      <span className="relative block">{title}</span>
      {detail ? <span data-testid="task-status" className={cn("relative mt-0.5 block text-[13px] font-medium", detailClassName)}>{detail}</span> : null}
    </span>
  )
}

function Badge({ icon: Icon, children }: { icon: LucideIcon; children: string }) {
  return (
    <span className="bg-foreground text-background absolute top-2 left-2 z-1 inset-ring inset-ring-white/25 inline-flex h-6 items-center gap-1 rounded-full px-2.5 text-xs font-semibold whitespace-nowrap">
      <Icon className="size-3.5 @max-[7.5rem]:hidden" aria-hidden="true" />
      {children}
    </span>
  )
}

/** One flat drawing per slot in two tones of the frame's own color. They tell tasks apart without relying on color. */
const SHAPES: Record<string, React.ReactNode> = {
  workout: (
    <>
      <path fill="var(--shape)" d="M34 34h32v10H34z" />
      <path fill="var(--shade)" d="M22 16h13v46H22zM65 16h13v46H65z" />
      <path fill="var(--shape)" d="M10 25h12v28H10zM78 25h12v28H78z" />
    </>
  ),
  movement: (
    <>
      <path fill="var(--shade)" d="M40 6h20l30 64H10z" />
      <path fill="var(--shape)" d="M47 12h6l1.500 12h-9zM45 31h10l2 14H43zM41.500 52h17l2.500 18H39z" />
    </>
  ),
  nutrition: (
    <>
      <circle cx="36" cy="30" r="13" fill="var(--shape)" />
      <circle cx="60" cy="27" r="16" fill="var(--shade)" />
      <path fill="var(--shape)" d="M10 36h80q-2 26-26 30H36Q12 62 10 36z" />
    </>
  ),
  reading: (
    <>
      <path fill="var(--shape)" d="M50 22Q32 10 10 14v44q22-4 40 8z" />
      <path fill="var(--shade)" d="M50 22q18-12 40-8v44q-22-4-40 8z" />
    </>
  ),
  hydration: (
    <>
      <path fill="var(--shape)" d="M28 8h44l-6 58H34z" />
      <path fill="var(--shade)" d="M30.400 31q9.600-5 19.600 0t19.600 0L66 66H34z" />
    </>
  ),
  reflection: (
    <>
      <ellipse cx="50" cy="38" rx="48" ry="26" fill="var(--shade)" />
      <ellipse cx="50" cy="38" rx="35" ry="18.500" fill="var(--ground)" />
      <ellipse cx="50" cy="38" rx="23" ry="11.500" fill="var(--shape)" />
      <ellipse cx="50" cy="38" rx="10" ry="4.500" fill="var(--ground)" />
    </>
  ),
  career: (
    <>
      <path fill="var(--shade)" d="M10 46h20v20H10zM50 24h20v42H50z" />
      <path fill="var(--shape)" d="M30 35h20v31H30zM70 12h20v54H70z" />
    </>
  ),
  personal_growth: (
    <>
      <path fill="var(--shape)" d="M50 34q0-22 26-26 3 24-26 28zM47.500 30h5v38h-5z" />
      <path fill="var(--shade)" d="M50 50Q21 47 19 22q27 1 31 28z" />
    </>
  ),
  fallback: <circle cx="50" cy="38" r="26" fill="var(--shape)" />,
}

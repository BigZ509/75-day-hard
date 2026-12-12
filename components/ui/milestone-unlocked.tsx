// Copied from Trophy UI (https://github.com/trophyso/ui) at commit bf4d489d84833a1408fecba58b971337ef949f23,
// apps/www/registry/trophy/ui/milestone-unlocked.tsx. MIT License, Copyright (c) 2026 Trophy (see THIRD_PARTY_NOTICES.md).
// LOCKED75 local patches (T01b), each marked "LOCKED75 patch" below:
//   - Close and "Awesome!" are 44px targets
//   - modal focus: focus moves in, Tab stays inside, and closing restores focus to the opener
"use client"

import * as React from "react"
import { CalendarDays, Share2, X } from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  MilestoneBadge,
  type UserMilestone,
} from "@/components/ui/milestone-badge"

// Types (inlined - only fields used by this component)
interface Milestone {
  id: string
  name: string
  trigger?: "metric" | "api" | "streak"
  description?: string | null
  unlockedAt?: string
}

// Props
interface MilestoneUnlockedProps {
  /** Milestone that was unlocked */
  milestone: Milestone
  /** Control open state */
  open: boolean
  /** Callback when open state changes */
  onOpenChange: (open: boolean) => void
  /** Label for the secondary action button */
  secondaryActionLabel?: string
  /** Callback for the secondary action button (e.g. social share) */
  onSecondaryActionClick?: () => void
  /** @deprecated Use onSecondaryActionClick instead */
  onShare?: () => void
  /** Custom class for the dialog */
  className?: string
}

const MilestoneUnlocked = React.forwardRef<
  HTMLDivElement,
  MilestoneUnlockedProps
>(
  (
    {
      milestone,
      open,
      onOpenChange,
      secondaryActionLabel = "Share",
      onSecondaryActionClick,
      onShare,
      className,
    },
    ref
  ) => {
    const handleSecondaryActionClick = onSecondaryActionClick ?? onShare
    const unlockedDateLabel = React.useMemo(() => {
      const input = milestone.unlockedAt ?? new Date().toISOString()
      const date = new Date(input)
      if (Number.isNaN(date.getTime())) return "Earned today"
      return `Earned ${date.toLocaleDateString(undefined, {
        day: "numeric",
        month: "short",
        year: "numeric",
      })}`
    }, [milestone.unlockedAt])

    const badgeMilestone = React.useMemo<UserMilestone>(() => {
      return {
        id: milestone.id,
        name: milestone.name,
        trigger: milestone.trigger ?? "streak",
        achievedAt: milestone.unlockedAt ?? new Date().toISOString(),
      }
    }, [milestone])

    // Handle escape key
    React.useEffect(() => {
      if (!open) return

      const handleEscape = (e: KeyboardEvent) => {
        if (e.key === "Escape") {
          onOpenChange(false)
        }
      }

      document.addEventListener("keydown", handleEscape)
      return () => document.removeEventListener("keydown", handleEscape)
    }, [open, onOpenChange])

    // Prevent body scroll when open
    React.useEffect(() => {
      if (open) {
        document.body.style.overflow = "hidden"
      } else {
        document.body.style.overflow = ""
      }
      return () => {
        document.body.style.overflow = ""
      }
    }, [open])

    // LOCKED75 patch: modal focus (review T-101 R3). Focus moves into the dialog, Tab and Shift+Tab stay inside it,
    // and closing returns focus to whatever opened it.
    const dialogRef = React.useRef<HTMLDivElement>(null)
    React.useImperativeHandle(ref, () => dialogRef.current as HTMLDivElement)
    React.useEffect(() => {
      if (!open) return
      const opener = document.activeElement as HTMLElement | null
      dialogRef.current?.focus()
      const keepTabInside = (e: KeyboardEvent) => {
        const dialog = dialogRef.current
        if (e.key !== "Tab" || !dialog) return
        const items = Array.from(
          dialog.querySelectorAll<HTMLElement>("button:not([disabled]), [href], input, select, textarea")
        )
        if (items.length === 0) return
        const first = items[0]
        const last = items[items.length - 1]
        const active = document.activeElement
        if (e.shiftKey && (active === first || active === dialog || !dialog.contains(active))) {
          e.preventDefault()
          last.focus()
        } else if (!e.shiftKey && (active === last || !dialog.contains(active))) {
          e.preventDefault()
          first.focus()
        }
      }
      document.addEventListener("keydown", keepTabInside)
      return () => {
        document.removeEventListener("keydown", keepTabInside)
        opener?.focus()
      }
    }, [open])

    if (!open) return null

    return (
      <>
        {/* Backdrop */}
        <div
          className="bg-foreground/80 fixed inset-0 z-50"
          onClick={() => onOpenChange(false)}
          aria-hidden="true"
        />

        {/* Dialog */}
        <div
          ref={dialogRef}
          tabIndex={-1}
          role="dialog"
          aria-modal="true"
          aria-labelledby="milestone-title"
          className={cn(
            "fixed top-1/2 left-1/2 z-50 -translate-x-1/2 -translate-y-1/2",
            "bg-card w-full max-w-md rounded-xl p-6 shadow-2xl outline-none",
            className
          )}
        >
          {/* Close button */}
          <Button
            variant="ghost"
            size="icon"
            onClick={() => onOpenChange(false)}
            aria-label="Close"
            // LOCKED75 patch: 44px target (size-11)
            className="absolute top-4 right-4 size-11"
          >
            <X className="h-4 w-4" />
          </Button>

          {/* Content */}
          <div className="flex flex-col items-center text-center">
            <MilestoneBadge
              milestone={badgeMilestone}
              badgeSize="xl"
              className="mt-8 mb-12 border-0 bg-transparent p-0 shadow-none hover:shadow-none [&>span:last-child]:hidden"
            />

            <span className="text-muted-foreground mb-4 inline-flex items-center gap-1 rounded-full border px-3 py-1 text-sm">
              <CalendarDays className="h-4 w-4" />
              {unlockedDateLabel}
            </span>

            <h2
              id="milestone-title"
              className="mb-2 text-4xl font-bold tracking-tight"
            >
              {milestone.name}
            </h2>

            {milestone.description && (
              <p className="text-muted-foreground mb-3 text-lg">
                {milestone.description}
              </p>
            )}

            <div className="mt-8 flex gap-3">
              {handleSecondaryActionClick && (
                <Button
                  variant="outline"
                  size="lg"
                  onClick={handleSecondaryActionClick}
                >
                  <Share2 className="h-4 w-4" />
                  {secondaryActionLabel}
                </Button>
              )}

              {/* LOCKED75 patch: 44px target */}
              <Button className="min-h-11" onClick={() => onOpenChange(false)}>Awesome!</Button>
            </div>
          </div>
        </div>
      </>
    )
  }
)
MilestoneUnlocked.displayName = "MilestoneUnlocked"

export { MilestoneUnlocked }
export type { MilestoneUnlockedProps, Milestone }

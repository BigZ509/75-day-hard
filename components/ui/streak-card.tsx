// Copied from Trophy UI (https://github.com/trophyso/ui) at commit bf4d489d84833a1408fecba58b971337ef949f23,
// apps/www/registry/trophy/ui/streak-card.tsx. MIT License, Copyright (c) 2026 Trophy (see THIRD_PARTY_NOTICES.md).
// LOCKED75 local patches (T01, T-105), each marked "LOCKED75 patch" below:
//   - removed unused ChevronRight import (lint)
//   - forwards referenceDate and onDayClick to StreakCalendar (deterministic dates, real interactions only)
//   - the action button renders only when onActionClick exists, at a 44px minimum height
//   - T-105 (D4): the header flame is brand amber (streak, D-045), and "1 day" is singular
"use client"

import * as React from "react"
import {
  CheckCircle2,
  ChevronDown,
  Flame,
  RefreshCcw,
} from "lucide-react"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import {
  StreakCalendar,
  type StreakPeriod,
} from "@/components/ui/streak-calendar"

interface StreakCardProps extends React.HTMLAttributes<HTMLDivElement> {
  /** Streak periods passed through to StreakCalendar */
  streak: StreakPeriod[]
  /** Current streak value in days */
  currentStreak: number
  /** Longest streak value in days */
  longestStreak: number
  /** Secondary total metric value */
  total: number
  /** Optional heading text */
  title?: string
  /** Label for the action button */
  actionLabel?: string
  /** Callback for action click */
  onActionClick?: () => void
  /** Show "How streaks work" dropdown section */
  showHowItWorks?: boolean
  /** Title for the dropdown trigger */
  howItWorksTitle?: string
  /** Content rows shown when the dropdown is expanded */
  howItWorksItems?: string[]
  /** Initial expanded state for dropdown */
  defaultHowItWorksOpen?: boolean
  /** LOCKED75 patch: forwarded to StreakCalendar so the shown week is deterministic */
  referenceDate?: Date
  /** LOCKED75 patch: forwarded to StreakCalendar; without it, day cells are not interactive */
  onDayClick?: (date: Date, wasActive: boolean) => void
}

const StreakCard = React.forwardRef<HTMLDivElement, StreakCardProps>(
  (
    {
      className,
      streak,
      currentStreak,
      longestStreak,
      total,
      title = "Streak",
      actionLabel = "View Details",
      onActionClick,
      showHowItWorks = true,
      howItWorksTitle = "How do streaks work?",
      howItWorksItems = [
        "Complete at least one activity each day to build your streak.",
        "Each day you do an activity, your streak increases.",
        "Missing a day will reset your streak to 0.",
      ],
      defaultHowItWorksOpen = false,
      referenceDate,
      onDayClick,
      ...props
    },
    ref
  ) => {
    const [isHowItWorksOpen, setIsHowItWorksOpen] = React.useState(
      defaultHowItWorksOpen
    )
    const howItWorksContentId = React.useId()

    return (
      <section
        ref={ref}
        aria-label="Streak summary card"
        className={cn("bg-card rounded-2xl border p-6 shadow-sm", className)}
        {...props}
      >
        <header className="mb-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {/* LOCKED75 patch (T-110): text-foreground (was text-primary, then amber) */}
            <Flame className="text-foreground h-6 w-6" aria-hidden="true" />
            <h3 className="text-2xl leading-none font-semibold">{title}</h3>
          </div>
          {/* LOCKED75 patch: no dead button; 44px minimum target (was size="sm", 32px) */}
          {onActionClick && (
            <Button
              variant="link"
              onClick={onActionClick}
              aria-label={actionLabel}
              className="text-muted-foreground hover:text-foreground min-h-11 text-sm font-medium transition-colors"
            >
              {actionLabel}
            </Button>
          )}
        </header>

        <p className="mb-4 text-5xl leading-none font-semibold tracking-tight">
          {currentStreak}
          <span className="text-muted-foreground ml-2 text-2xl font-medium">
            {/* LOCKED75 patch: singular for one */}
            {currentStreak === 1 ? "day" : "days"}
          </span>
        </p>

        <StreakCalendar
          streak={streak}
          view="week"
          startOfWeek={1}
          referenceDate={referenceDate}
          onDayClick={onDayClick}
          className="max-w-none"
        />

        <div
          className="mt-4 grid grid-cols-2 gap-4 border-t border-dashed pt-4"
          aria-label="Streak stats"
        >
          <div>
            <p className="text-muted-foreground text-sm">Longest Streak</p>
            <p className="text-3xl leading-tight font-semibold">
              {longestStreak}
              {/* LOCKED75 patch: singular for one */}
              <span className="ml-1 text-2xl font-medium">{longestStreak === 1 ? "day" : "days"}</span>
            </p>
          </div>
          <div className="text-right">
            <p className="text-muted-foreground text-sm">Total</p>
            <p className="text-3xl leading-tight font-semibold">{total}</p>
          </div>
        </div>

        {showHowItWorks && (
          <div className="mt-4 border-t pt-4">
            <button
              type="button"
              className="bg-muted flex w-full items-center justify-between rounded-xl px-4 py-3 text-left"
              onClick={() => setIsHowItWorksOpen((prev) => !prev)}
              aria-expanded={isHowItWorksOpen}
              aria-controls={howItWorksContentId}
            >
              <span className="text-lg font-semibold">{howItWorksTitle}</span>
              <ChevronDown
                className={cn(
                  "text-muted-foreground h-5 w-5 transition-transform",
                  isHowItWorksOpen && "rotate-180"
                )}
                aria-hidden="true"
              />
            </button>

            {isHowItWorksOpen && (
              <div id={howItWorksContentId} className="space-y-4 px-2 pt-4">
                {howItWorksItems.map((item, index) => {
                  const Icon =
                    index === 0
                      ? CheckCircle2
                      : index === 1
                        ? Flame
                        : RefreshCcw
                  return (
                    <div
                      key={`${item}-${index}`}
                      className="flex items-start gap-3"
                    >
                      <Icon
                        className="text-primary mt-0.5 h-5 w-5 shrink-0"
                        aria-hidden="true"
                      />
                      <p className="text-muted-foreground text-lg leading-snug">
                        {item}
                      </p>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        )}
      </section>
    )
  }
)
StreakCard.displayName = "StreakCard"

export { StreakCard }
export type { StreakCardProps }

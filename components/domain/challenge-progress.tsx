import type * as React from "react"

import type { DailyProgress } from "@/lib/adapters/trophy"
import { formatXp } from "@/lib/adapters/trophy"
import { ProgressBar } from "@/components/domain/progress-bar"

interface ChallengeProgressProps {
  day: number
  durationDays: number
  elapsedPercent: number
  progress: DailyProgress
  /** Compact streak shown beside the day count, as in the Today wireframe (DESIGN_SYSTEM.md) */
  streak?: React.ReactNode
}

/** Elapsed days and today's completion are different things, so they get separate labels and bars. */
export function ChallengeProgress({ day, durationDays, elapsedPercent, progress, streak }: ChallengeProgressProps) {
  const completedPercent = progress.total ? (progress.completed / progress.total) * 100 : 0
  return (
    <section aria-label="Challenge progress" className="space-y-4">
      <div className="space-y-2">
        <div className="flex items-center justify-between gap-3">
          <p className="text-base font-semibold tracking-wide uppercase">
            Day {day} of {durationDays}
          </p>
          {streak}
        </div>
        <div className="flex items-center gap-3">
          <ProgressBar value={elapsedPercent} label="Challenge days elapsed" className="h-1.5 flex-1" />
          <p className="text-muted-foreground shrink-0 text-sm tabular-nums">{elapsedPercent}% elapsed</p>
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-base">
            Today: {progress.completed}/{progress.total} completed
          </p>
          <p className="text-base font-semibold tabular-nums">
            {formatXp(progress.xp)}/{formatXp(progress.maxXp)} XP
          </p>
        </div>
        <ProgressBar value={completedPercent} label="Today's tasks completed" />
      </div>
    </section>
  )
}

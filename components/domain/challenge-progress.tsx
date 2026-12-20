import type * as React from "react"

import type { DailyProgress } from "@/lib/adapters/trophy"
import { formatXp } from "@/lib/adapters/trophy"
import { cn } from "@/lib/utils"

interface ChallengeProgressProps {
  day: number
  durationDays: number
  elapsedPercent: number
  progress: DailyProgress
  streak?: React.ReactNode
}

/** One tick per calendar day, one segment per task. Neither scale represents XP. */
export function ChallengeProgress({ day, durationDays, elapsedPercent, progress, streak }: ChallengeProgressProps) {
  return (
    <section aria-label="Challenge progress" className="bg-primary text-primary-foreground dark:bg-card dark:text-card-foreground space-y-4 rounded-2xl p-4 tabular-nums dark:ring-1 dark:ring-inset dark:ring-white/10">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-2xl font-semibold tracking-tight">
          Day {day} <span className="text-base font-medium text-white/70">of {durationDays}</span>
        </h2>
        {/* Compact the existing Trophy badge into a single line beside the day. */}
        <div className={cn(
          "[&>div]:w-auto [&>div]:flex-row [&>div]:gap-1 [&>div]:border-0 [&>div]:bg-white/10 [&>div]:px-2.5 [&>div]:py-1.5",
          "[&_svg]:text-warning [&_svg]:size-4 [&_span]:text-sm [&_span]:text-white [&_span_span]:ml-1",
          "[&>div>span:first-of-type]:order-last [&>div>span:last-child]:capitalize"
        )}>
          {streak}
        </div>
      </div>
      <div
        role="progressbar"
        aria-label="Challenge days elapsed"
        aria-valuenow={elapsedPercent}
        aria-valuetext={`Day ${day} of ${durationDays}`}
        className="flex h-6 items-center justify-between"
      >
        {Array.from({ length: durationDays }, (_, i) => (
          <span
            key={i}
            className={cn(
              "w-0.5 rounded-full",
              (i + 1) % 5 === 0 ? "h-4" : "h-2.5",
              i < day ? "bg-warning" : "bg-white/30",
              i + 1 === day && "h-full w-1"
            )}
          />
        ))}
      </div>
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-x-2 text-sm">
          <p>Today: {progress.completed}/{progress.total} completed</p>
          <p className="font-semibold">{formatXp(progress.xp)}/{formatXp(progress.maxXp)} XP</p>
        </div>
        <div
          role="progressbar"
          aria-label="Today's tasks completed"
          aria-valuenow={progress.total ? Math.round((progress.completed / progress.total) * 100) : 0}
          aria-valuetext={`${progress.completed} of ${progress.total} completed`}
          className="flex gap-1"
        >
          {Array.from({ length: progress.total }, (_, i) => (
            <span key={i} className={cn("h-2 flex-1 rounded-sm", i < progress.completed ? "bg-success" : "bg-white/20")} />
          ))}
        </div>
      </div>
    </section>
  )
}

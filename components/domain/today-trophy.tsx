"use client"

import * as React from "react"

import { PointsBadge } from "@/components/ui/points-badge"
import { StreakBadge } from "@/components/ui/streak-badge"
import { StreakCard } from "@/components/ui/streak-card"
import { formatXp, toStreakPeriods } from "@/lib/adapters/trophy"
import { dateKeyToLocalDate, type DateKey } from "@/lib/challenge/day"

/**
 * Client wrappers around the real Trophy components. They live in a client file because Trophy props include
 * functions (formatValue) and Dates, which a server component can't pass across the server/client boundary.
 * Everything arrives as plain data; nothing here computes a score.
 */

export function TodayBadges({ streak, xpToday }: { streak: number; xpToday: number }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <StreakBadge size="sm" length={streak} frequency="daily" className="w-full" />
      <PointsBadge size="sm" name="XP today" total={xpToday} formatValue={formatXp} className="w-full" />
    </div>
  )
}

/** LOCKED75's proposed streak rules (CHALLENGE_RULES.md), replacing Trophy's generic default copy. */
export const HOW_IT_WORKS = [
  "A perfect day means every slot was accepted before the day closed.",
  "Each perfect day extends your streak.",
  "A missed slot ends the streak, but the 75-day calendar keeps going.",
]

interface TodayStreakCardProps {
  perfectDays: DateKey[]
  today: DateKey
  current: number
  longest: number
}

export function TodayStreakCard({ perfectDays, today, current, longest }: TodayStreakCardProps) {
  const streak = React.useMemo(() => toStreakPeriods(perfectDays), [perfectDays])
  const referenceDate = React.useMemo(() => dateKeyToLocalDate(today), [today])
  return (
    <StreakCard
      title="Perfect days"
      streak={streak}
      currentStreak={current}
      longestStreak={longest}
      total={perfectDays.length}
      referenceDate={referenceDate}
      howItWorksTitle="How streaks work (proposed)"
      howItWorksItems={HOW_IT_WORKS}
    />
  )
}

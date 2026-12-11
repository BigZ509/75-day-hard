"use client"

import * as React from "react"

import { PointsBadge } from "@/components/ui/points-badge"
import { StreakBadge } from "@/components/ui/streak-badge"
import { StreakCard } from "@/components/ui/streak-card"
import { formatXp, toStreakPeriods } from "@/lib/adapters/trophy"
import { dateKeyToLocalDate } from "@/lib/challenge/day"
import { mockToday } from "@/lib/mock/today"
import { HOW_IT_WORKS } from "@/components/domain/today-trophy"

/** Mon-Fri of the mock week (Dec 7-11, 2026): today (Fri) complete, Wed covered by a freeze. Trophy's raw shape. */
const TODAY_COMPLETE_WEEK = [
  { periodStart: "2026-12-07", periodEnd: "2026-12-08" },
  { periodStart: "2026-12-09", periodEnd: "2026-12-09", usedFreeze: true },
  { periodStart: "2026-12-10", periodEnd: "2026-12-11" },
]

/** Real upstream Trophy components rendered from mock fixtures, including edge cases (T01 spike). */
export function TrophyPlayground() {
  const [actionMessage, setActionMessage] = React.useState("")
  const streak = React.useMemo(() => toStreakPeriods(mockToday.perfectDays), [])
  const referenceDate = React.useMemo(() => dateKeyToLocalDate(mockToday.today), [])

  return (
    <div className="space-y-8">
      <section aria-labelledby="pg-streak-badge" className="space-y-3">
        <h2 id="pg-streak-badge" className="text-lg font-semibold">StreakBadge</h2>
        <p className="text-muted-foreground text-sm">Sizes sm, default and lg; lengths 0, 12 and 75.</p>
        <div className="flex flex-wrap gap-3">
          <StreakBadge size="sm" length={0} />
          <StreakBadge size="sm" length={12} />
          <StreakBadge size="default" length={75} />
          <StreakBadge size="lg" length={12} subtitle="perfect days" />
        </div>
      </section>

      <section aria-labelledby="pg-points-badge" className="space-y-3">
        <h2 id="pg-points-badge" className="text-lg font-semibold">PointsBadge</h2>
        <p className="text-muted-foreground text-sm">Fixed number formatting; a long label truncates instead of overflowing.</p>
        <div className="space-y-3">
          <PointsBadge size="sm" name="XP today" total={35} formatValue={formatXp} />
          <PointsBadge size="default" name="XP this week" total={1250} formatValue={formatXp} />
          <PointsBadge
            size="lg"
            name="Career and skill practice XP earned this week across every tracked session"
            total={420}
            formatValue={formatXp}
          />
        </div>
      </section>

      <section aria-labelledby="pg-streak-card" className="space-y-3">
        <h2 id="pg-streak-card" className="text-lg font-semibold">StreakCard</h2>
        <p className="text-muted-foreground text-sm">Week view fits the phone width; the action button is 44px tall.</p>
        <StreakCard
          title="Perfect days"
          streak={streak}
          currentStreak={12}
          longestStreak={12}
          total={mockToday.perfectDays.length}
          referenceDate={referenceDate}
          actionLabel="Show details"
          onActionClick={() => setActionMessage("Details pressed (playground only).")}
          howItWorksTitle="How streaks work (proposed)"
          howItWorksItems={HOW_IT_WORKS}
          defaultHowItWorksOpen
        />
        <p aria-live="polite" className="text-muted-foreground min-h-5 text-sm">
          {actionMessage}
        </p>
      </section>

      <section aria-labelledby="pg-today-complete" className="space-y-3">
        <h2 id="pg-today-complete" className="text-lg font-semibold">StreakCard: today complete, one freeze</h2>
        <p className="text-muted-foreground text-sm">
          Exercises the patched today icon (readable) and the freeze day. Freezes aren&apos;t part of the proposed
          rules; this fixture only checks the component.
        </p>
        <StreakCard
          aria-label="Today complete fixture"
          title="Fixture week"
          streak={TODAY_COMPLETE_WEEK}
          currentStreak={5}
          longestStreak={12}
          total={20}
          referenceDate={referenceDate}
          showHowItWorks={false}
        />
      </section>
    </div>
  )
}

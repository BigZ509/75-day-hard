"use client"

import * as React from "react"

import { PointsBadge } from "@/components/ui/points-badge"
import { StreakBadge } from "@/components/ui/streak-badge"
import { StreakCard } from "@/components/ui/streak-card"
import { formatXp, toStreakPeriods } from "@/lib/adapters/trophy"
import { dateKeyToLocalDate } from "@/lib/challenge/day"
import { mockToday } from "@/lib/mock/today"
import { HOW_IT_WORKS } from "@/components/domain/today-trophy"
import { LeaderboardCard } from "@/components/ui/leaderboard-card"
import { LeaderboardPodium } from "@/components/ui/leaderboard-podium"
import { LeaderboardRankings } from "@/components/ui/leaderboard-rankings"
import { MilestoneBadge } from "@/components/ui/milestone-badge"
import { MilestoneCard } from "@/components/ui/milestone-card"
import { MilestoneGrid } from "@/components/ui/milestone-grid"
import { MilestoneList } from "@/components/ui/milestone-list"
import { MilestoneUnlocked } from "@/components/ui/milestone-unlocked"
import { PointsAwards } from "@/components/ui/points-awards"
import { PointsBoost } from "@/components/ui/points-boost"
import { PointsChart } from "@/components/ui/points-chart"
import { PointsLevelsList } from "@/components/ui/points-levels-list"
import { PointsLevelsTimeline } from "@/components/ui/points-levels-timeline"
import { formatShortDate, toCheckInMilestones } from "@/lib/adapters/trophy"
import { MILESTONE_DAYS, MILESTONE_LABELS } from "@/lib/challenge/slots"
import {
  exampleBoost,
  exampleBoostCta,
  exampleLevels,
  MOCK_USER_ID,
  recentAwards,
  weeklyRankings,
  xpHistory,
} from "@/lib/mock/trophy-fixtures"

/** Mon-Fri of the mock week (Dec 7-11, 2026): today (Fri) complete, Wed covered by a freeze. Trophy's raw shape. */
const TODAY_COMPLETE_WEEK = [
  { periodStart: "2026-12-07", periodEnd: "2026-12-08" },
  { periodStart: "2026-12-09", periodEnd: "2026-12-09", usedFreeze: true },
  { periodStart: "2026-12-10", periodEnd: "2026-12-11" },
]

/** One labeled playground section (T01b components). */
function Section({ id, title, note, children }: { id: string; title: string; note: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="space-y-3">
      <h2 id={id} className="text-lg font-semibold">{title}</h2>
      <p className="text-muted-foreground text-sm">{note}</p>
      {children}
    </section>
  )
}

/** Real upstream Trophy components rendered from mock fixtures, including edge cases (T01 spike). */
export function TrophyPlayground() {
  const [actionMessage, setActionMessage] = React.useState("")
  const streak = React.useMemo(() => toStreakPeriods(mockToday.perfectDays), [])
  const referenceDate = React.useMemo(() => dateKeyToLocalDate(mockToday.today), [])
  const milestones = React.useMemo(
    () => toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, mockToday.checkedInDays, mockToday.startDate),
    []
  )
  const [unlockedOpen, setUnlockedOpen] = React.useState(false)
  const weekStart = React.useMemo(() => dateKeyToLocalDate("2026-12-07"), [])
  const weekEnd = React.useMemo(() => dateKeyToLocalDate("2026-12-13"), [])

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

      <Section id="pg-milestone-card" title="MilestoneCard" note="Check-in milestones (days 1, 7 and 15 done). Today shows the same card.">
        <MilestoneCard
          milestones={milestones}
          highlightedMilestones={milestones.slice(1, 4)}
          onSeeAllClick={() => setActionMessage("See all pressed (playground only).")}
        />
      </Section>

      <Section id="pg-milestone-list" title="MilestoneList" note="All eight proposed check-ins; locked ones in grayscale.">
        <MilestoneList milestones={milestones} />
      </Section>

      <Section id="pg-milestone-grid" title="MilestoneGrid" note="Automatic columns: two on a phone.">
        <MilestoneGrid milestones={milestones.slice(0, 4)} />
      </Section>

      <Section id="pg-milestone-badge" title="MilestoneBadge" note="One unlocked, one locked.">
        <div role="list" aria-label="Badge examples" className="grid grid-cols-2 gap-3">
          <MilestoneBadge milestone={milestones[2]} />
          <MilestoneBadge milestone={milestones[3]} />
        </div>
      </Section>

      <Section
        id="pg-milestone-unlocked"
        title="MilestoneUnlocked"
        note="The celebration dialog. In the app it opens only after the server confirms a check-in."
      >
        <button
          type="button"
          onClick={() => setUnlockedOpen(true)}
          className="bg-primary text-primary-foreground min-h-11 rounded-md px-4 text-sm font-medium"
        >
          Preview unlock celebration
        </button>
        <MilestoneUnlocked
          open={unlockedOpen}
          onOpenChange={setUnlockedOpen}
          milestone={{
            id: milestones[2].id,
            name: milestones[2].name,
            description: "You reviewed your habits on day 15.",
            unlockedAt: `${milestones[2].achievedAt}T12:00:00Z`,
          }}
        />
      </Section>

      <Section id="pg-leaderboard-rankings" title="LeaderboardRankings" note="Provisional weekly XP; your row is highlighted.">
        <LeaderboardRankings rankings={weeklyRankings} currentUserId={MOCK_USER_ID} />
      </Section>

      <Section id="pg-leaderboard-podium" title="LeaderboardPodium" note="Top three, small size. No avatar photos: never fetched from third parties.">
        <LeaderboardPodium rankings={weeklyRankings.slice(0, 3)} size="sm" />
      </Section>

      <Section id="pg-leaderboard-card" title="LeaderboardCard" note="Podium plus the full list for Dec 7-13.">
        <LeaderboardCard
          title="This week"
          fromDate={weekStart}
          toDate={weekEnd}
          podiumRankings={weeklyRankings.slice(0, 3)}
          rankings={weeklyRankings}
          currentUserId={MOCK_USER_ID}
        />
      </Section>

      <Section id="pg-points-awards" title="PointsAwards" note="Today's accepted slots as XP ledger rows.">
        <PointsAwards awards={recentAwards} formatDate={formatShortDate} formatTotalPoints={formatXp} />
      </Section>

      <Section id="pg-points-chart" title="PointsChart" note="Total XP over the last seven days.">
        <PointsChart data={xpHistory} title="Your XP" height={220} />
      </Section>

      <Section id="pg-points-boost" title="PointsBoost (playground only)" note="XP boosts are off in LOCKED75: competitive XP is never multiplied.">
        <PointsBoost boost={exampleBoost} cta={exampleBoostCta} />
      </Section>

      <Section id="pg-points-levels-list" title="PointsLevelsList (playground only)" note="Levels are post-MVP. Example levels.">
        <PointsLevelsList levels={exampleLevels} currentPoints={1240} showProgressBar formatPoints={formatXp} />
      </Section>

      <Section id="pg-points-levels-timeline" title="PointsLevelsTimeline (playground only)" note="Levels are post-MVP. Example levels.">
        <PointsLevelsTimeline levels={exampleLevels} currentPoints={1240} formatPoints={formatXp} />
      </Section>
    </div>
  )
}

import { ChallengeProgress } from "@/components/domain/challenge-progress"
import { FriendStatus } from "@/components/domain/friend-status"
import { MockNotice } from "@/components/domain/mock-notice"
import { TaskList } from "@/components/domain/task-list"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { MilestoneCard } from "@/components/ui/milestone-card"
import { StreakBadge } from "@/components/ui/streak-badge"
import { currentStreak, dailyProgress, toCheckInMilestones, todayMilestones } from "@/lib/adapters/trophy"
import { challengeDay } from "@/lib/challenge/day"
import { DURATION_DAYS, MILESTONE_DAYS, MILESTONE_LABELS, SLOTS } from "@/lib/challenge/slots"
import { MOCK_NOTICE, mockToday } from "@/lib/mock/today"

export default function TodayPage() {
  const info = challengeDay(mockToday.startDate, mockToday.today, DURATION_DAYS)
  const progress = dailyProgress(SLOTS, mockToday.completedSlotIds)
  const streak = currentStreak(mockToday.perfectDays, mockToday.today)
  const milestones = toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, mockToday.checkedInDays, mockToday.startDate)
  const shown = todayMilestones(milestones, info.day ?? 0)

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">locked75</h1>
        <ThemeToggle />
      </header>

      <MockNotice>{MOCK_NOTICE}. Task proof (camera and forms) arrives in T04.</MockNotice>

      <ChallengeProgress
        day={info.day ?? 0}
        durationDays={DURATION_DAYS}
        elapsedPercent={info.elapsedPercent}
        progress={progress}
        streak={<StreakBadge size="sm" length={streak} frequency="daily" />}
      />

      {/* Unfinished tasks come before charts and status (DESIGN_SYSTEM.md, Today layout). */}
      <TaskList slots={SLOTS} completedIds={mockToday.completedSlotIds} />

      <FriendStatus friends={mockToday.friends} total={progress.total} />

      {/* Trophy MilestoneCard as the "upcoming milestone" (DESIGN_SYSTEM.md, Today secondary content). */}
      <MilestoneCard aria-label="Check-in milestones" milestones={shown} highlightedMilestones={shown.slice(-3)} />
    </div>
  )
}

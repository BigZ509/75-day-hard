import { ChallengeProgress } from "@/components/domain/challenge-progress"
import { FriendStatus } from "@/components/domain/friend-status"
import { MockNotice } from "@/components/domain/mock-notice"
import { TaskList } from "@/components/domain/task-list"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { TodayBadges, TodayStreakCard } from "@/components/domain/today-trophy"
import { currentStreak, dailyProgress } from "@/lib/adapters/trophy"
import { challengeDay } from "@/lib/challenge/day"
import { DURATION_DAYS, SLOTS } from "@/lib/challenge/slots"
import { MOCK_NOTICE, mockToday } from "@/lib/mock/today"

export default function TodayPage() {
  const info = challengeDay(mockToday.startDate, mockToday.today, DURATION_DAYS)
  const progress = dailyProgress(SLOTS, mockToday.completedSlotIds)
  const streak = currentStreak(mockToday.perfectDays, mockToday.today)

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
      />

      <TodayBadges streak={streak} xpToday={progress.xp} />

      {/* Unfinished tasks come before charts and status (DESIGN_SYSTEM.md, Today layout). */}
      <TaskList slots={SLOTS} completedIds={mockToday.completedSlotIds} />

      <FriendStatus friends={mockToday.friends} total={progress.total} />

      <TodayStreakCard
        perfectDays={mockToday.perfectDays}
        today={mockToday.today}
        current={streak}
        longest={mockToday.longestStreak}
      />
    </div>
  )
}

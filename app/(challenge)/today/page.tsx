import { ChevronRight } from "lucide-react"
import Link from "next/link"

import { ChallengeProgress } from "@/components/domain/challenge-progress"
import { FriendStatus } from "@/components/domain/friend-status"
import { RoadmapCard } from "@/components/domain/roadmap-card"
import { RoadmapPicker } from "@/components/domain/roadmap-picker"
import { SetupChecklist, setupSteps } from "@/components/domain/setup-checklist"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { TodayTasks } from "@/components/domain/today-tasks"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { MilestoneCard } from "@/components/ui/milestone-card"
import { StreakBadge } from "@/components/ui/streak-badge"
import { getChallengeContext } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getRoadmapChoices, roadmapToday } from "@/features/roadmaps/queries"
import { getTodayRoadmap } from "@/features/roadmaps/today"
import { getTodayData } from "@/features/today/queries"
import { toCheckInMilestones, todayMilestones } from "@/lib/adapters/trophy"
import { dateKeyToLocalDate } from "@/lib/challenge/day"
import { MILESTONE_DAYS, MILESTONE_LABELS } from "@/lib/challenge/slots"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"

const DAILY_MAX_XP = 100

export default async function TodayPage() {
  const { supabase, user } = await requireChallengeSession("/today")
  // The personal roadmap doesn't depend on challenge setup, so it loads alongside challenge context. It's optional:
  // if it fails to load, Today still shows the challenge (the primary workflow) and omits the card or saved list.
  const roadmapLoad = getTodayRoadmap(supabase, user.id).catch((error: unknown) => {
    console.error(error)
    return null
  })
  const choicesLoad = getRoadmapChoices(supabase, user.id).catch((error: unknown) => {
    console.error(error)
    return []
  })
  const [ctx, roadmap, choices] = await Promise.all([getChallengeContext(supabase, user.id), roadmapLoad, choicesLoad])
  const setupDone = setupSteps(ctx).every((step) => step.done)
  const today = setupDone ? await getTodayData(supabase, ctx) : null
  const defaultTimeZone = ctx.challenge?.timezone ?? DEFAULT_TIME_ZONE
  const defaultStartDate = roadmapToday(defaultTimeZone)

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">locked75</h1>
        <ThemeToggle />
      </header>

      {ctx.pending.length > 0 ? (
        <Link
          href="/challenge/approvals"
          className="bg-muted focus-visible:ring-ring flex min-h-11 items-center justify-between gap-3 rounded-lg px-4 py-3 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none"
        >
          {ctx.pending.length === 1 ? "1 member's goals need your approval" : `${ctx.pending.length} members' goals need your approval`}
          <ChevronRight className="h-4 w-4" aria-hidden="true" />
        </Link>
      ) : null}

      {!setupDone || !today || !ctx.challenge ? (
        <SetupChecklist ctx={ctx} />
      ) : today.phase === "before" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>
                Day 1 is{" "}
                {dateKeyToLocalDate(ctx.challenge.startDate).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
              </h2>
            </CardTitle>
            <CardDescription>
              {today.daysUntilStart === 1 ? "Starts tomorrow." : `Starts in ${today.daysUntilStart} days.`} Your goals are approved and ready.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline" className="h-11 w-full">
              <Link href="/challenge/goals">Review your goals</Link>
            </Button>
          </CardContent>
        </Card>
      ) : today.phase === "finished" ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Challenge complete</h2>
            </CardTitle>
            <CardDescription>All 75 days are done. Your recap is on the Journey tab.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="h-11 w-full">
              <Link href="/journey">See your recap</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <ActiveDay today={today} startDate={ctx.challenge.startDate} userId={ctx.userId} />
      )}

      {roadmap ? (
        <RoadmapCard
          roadmap={roadmap}
          picker={
            <RoadmapPicker
              triggerLabel="Change roadmap"
              choices={choices}
              defaultStartDate={defaultStartDate}
              defaultTimeZone={defaultTimeZone}
            />
          }
        />
      ) : (
        <Card>
          <CardHeader>
            <CardDescription>Personal roadmap</CardDescription>
            <CardTitle>
              <h2>Add a roadmap to Today</h2>
            </CardTitle>
            <CardDescription>Optional, private, and non-scoring. Keep one personal plan alongside your challenge.</CardDescription>
          </CardHeader>
          <CardContent>
            <RoadmapPicker
              triggerLabel="Choose a roadmap"
              choices={choices}
              defaultStartDate={defaultStartDate}
              defaultTimeZone={defaultTimeZone}
            />
          </CardContent>
        </Card>
      )}
    </div>
  )
}

function ActiveDay({ today, startDate, userId }: { today: NonNullable<Awaited<ReturnType<typeof getTodayData>>>; startDate: string; userId: string }) {
  const completed = today.tasks.filter((t) => t.done).length
  const milestones = todayMilestones(toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, today.checkedInDays, startDate), today.day)
  return (
    <>
      <ChallengeProgress
        day={today.day}
        durationDays={75}
        elapsedPercent={Math.round((today.day / 75) * 100)}
        progress={{ completed, total: today.tasks.length, xp: today.xpToday, maxXp: DAILY_MAX_XP }}
        streak={<StreakBadge size="sm" length={today.streak} frequency="daily" />}
      />
      {today.streak === 0 ? (
        <p className="text-muted-foreground -mt-3 text-sm">
          Perfect days (every slot done) start the streak. Each day closes at midnight.
        </p>
      ) : today.streakProvisional ? (
        <p className="text-muted-foreground -mt-3 text-sm">Streak is provisional: each day becomes final 24 hours after it closes.</p>
      ) : null}

      {/* Unfinished tasks come before charts and status (DESIGN_SYSTEM.md, Today layout). */}
      <TodayTasks tasks={today.tasks} userId={userId} />

      {today.friends.length > 0 ? <FriendStatus friends={today.friends.map((f) => ({ name: f.name, completed: f.completed }))} total={today.friends[0].total} /> : null}

      <p className="text-muted-foreground text-sm tabular-nums">
        This week {today.xpWeek} XP · Total {today.xpTotal} XP
      </p>

      {/* Check-in milestones (Trophy MilestoneCard); members check in on the Journey tab (M2 stage D1). */}
      <MilestoneCard aria-label="Check-in milestones" milestones={milestones} highlightedMilestones={milestones.slice(-3)} />
    </>
  )
}

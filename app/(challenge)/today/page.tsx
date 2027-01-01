import { ChevronRight } from "lucide-react"
import Link from "next/link"

import { ChallengeProgress } from "@/components/domain/challenge-progress"
import { IconLabel } from "@/components/domain/icon-label"
import { ApprovalsIcon } from "@/components/domain/icons"
import { NextCheckIn } from "@/components/domain/next-check-in"
import { FirstDayHint } from "@/components/domain/onboarding/first-day-hint"
import { NextStepCard } from "@/components/domain/onboarding/next-step-card"
import { PushReminder } from "@/components/domain/onboarding/push-reminder"
import { PageHeader } from "@/components/domain/page-header"
import { PhotoViewer } from "@/components/domain/photo-viewer"
import { RecapRow } from "@/components/domain/recap-row"
import { RoadmapCard } from "@/components/domain/roadmap-card"
import { RoadmapPicker } from "@/components/domain/roadmap-picker"
import { SquadRoll } from "@/components/domain/squad-roll"
import { TodayTasks } from "@/components/domain/today-tasks"
import { Button } from "@/components/ui/button"
import { getSquadAvatars } from "@/features/avatars/queries"
import { getChallengeContext } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getFeedInteractionSummaries } from "@/features/feed/interaction-queries"
import { getOwnPhotos } from "@/features/feed/photos"
import { getPushSettings, type PushSettings } from "@/features/notifications/push-queries"
import { getRecapRow } from "@/features/recap/queries"
import { getRoadmapChoices, roadmapToday } from "@/features/roadmaps/queries"
import { getTodayRoadmap } from "@/features/roadmaps/today"
import { getTodayData } from "@/features/today/queries"
import { checkInRow, formatXp, toCheckInMilestones } from "@/lib/adapters/trophy"
import { consistencyText, todayNotes } from "@/lib/challenge/consistency"
import { dateKeyToLocalDate } from "@/lib/challenge/day"
import { recapPhotoText } from "@/lib/challenge/recap"
import { MILESTONE_DAYS, MILESTONE_LABELS } from "@/lib/challenge/slots"
import { zeroStreakLabel } from "@/lib/challenge/status"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"
import { setupDone as isSetupDone } from "@/lib/onboarding/next-step"
import { redirectTodayIfPushStepNeeded } from "@/lib/onboarding/push-server"

const DAILY_MAX_XP = 100

/** What opening the member's own photos needs: the photos (private ones too), their reactions, and the squad's avatars. */
async function getPhotoViewerData(supabase: Parameters<typeof getOwnPhotos>[0], squad: Parameters<typeof getOwnPhotos>[1], userId: string, taskIds: string[]) {
  const [photos, avatars] = await Promise.all([getOwnPhotos(supabase, squad, userId, taskIds), getSquadAvatars(supabase, squad)])
  const summaries = await getFeedInteractionSummaries(supabase, [...photos.values()].flatMap((photo) => photo.eventId ?? []))
  return { photos, avatars, summaries }
}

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
  // Only for the reminder about notifications, so it's optional too.
  const pushLoad = getPushSettings(supabase).catch((error: unknown) => {
    console.error(error)
    return null
  })
  const [ctx, roadmap, choices, pushSettings] = await Promise.all([getChallengeContext(supabase, user.id), roadmapLoad, choicesLoad, pushLoad])
  await redirectTodayIfPushStepNeeded(Boolean(ctx.squad)) // once per device, and only from Today (T-112)
  const setupDone = isSetupDone(ctx)
  const today = setupDone ? await getTodayData(supabase, ctx) : null
  const defaultTimeZone = ctx.challenge?.timezone ?? DEFAULT_TIME_ZONE
  const defaultStartDate = roadmapToday(defaultTimeZone)

  // The day is the title while the challenge runs; before and after it, the app's name is.
  const active = today?.phase === "active" && ctx.challenge && ctx.squad ? { today, challenge: ctx.challenge, squad: ctx.squad } : null
  const [recapRow, viewer] = active
    ? await Promise.all([
        getRecapRow(supabase, active.challenge.id, ctx.userId, active.today.day),
        // An extra like the roadmap: if it can't be read, the frames still show their photos and every task still works.
        getPhotoViewerData(supabase, active.squad, ctx.userId, active.today.tasks.flatMap((task) => (task.photo ? task.id : []))).catch((error: unknown) => {
          console.error(error)
          return { photos: new Map(), avatars: new Map(), summaries: new Map() }
        }),
      ])
    : [null, null]

  return (
    <div className="space-y-5">
      {active ? null : <PageHeader title="locked75" />}

      {ctx.pending.length > 0 ? (
        <Link
          href="/challenge/approvals"
          className="bg-card focus-visible:ring-ring flex min-h-14 items-center justify-between gap-3 rounded-2xl px-4 py-3 font-semibold focus-visible:ring-3 focus-visible:outline-none"
        >
          <IconLabel icon={ApprovalsIcon}>
            {ctx.pending.length === 1 ? "1 member's goals need your approval" : `${ctx.pending.length} members' goals need your approval`}
          </IconLabel>
          <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
        </Link>
      ) : null}

      {!setupDone || !today || !ctx.challenge || !ctx.squad ? (
        <NextStepCard ctx={ctx} />
      ) : today.phase === "before" ? (
        <section className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-2xl leading-tight font-bold tracking-tight">
              Day 1 is {dateKeyToLocalDate(ctx.challenge.startDate).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric" })}
            </h2>
            <p>{today.daysUntilStart === 1 ? "Starts tomorrow." : `Starts in ${today.daysUntilStart} days.`} Your goals are approved and ready.</p>
          </div>
          <Button asChild variant="outline" className="w-full">
            <Link href="/challenge/goals">Review your goals</Link>
          </Button>
        </section>
      ) : today.phase === "finished" ? (
        <section className="space-y-4">
          <div className="space-y-1.5">
            <h2 className="text-2xl leading-tight font-bold tracking-tight">Challenge complete</h2>
            <p>All 75 days are done. Your recap is on the Journey tab.</p>
          </div>
          <Button asChild className="w-full">
            <Link href="/journey">See your recap</Link>
          </Button>
        </section>
      ) : viewer ? (
        <PhotoViewer summaries={viewer.summaries} avatars={viewer.avatars} squadName={ctx.squad.name} timeZone={ctx.challenge.timezone} fallbackFocusId="today-tasks">
          <ActiveDay today={today} startDate={ctx.challenge.startDate} userId={ctx.userId} squadName={ctx.squad.name} photos={viewer.photos} recapRow={recapRow} pushSettings={pushSettings} />
        </PhotoViewer>
      ) : null}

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
        <section aria-labelledby="add-roadmap" className="space-y-3 border-t pt-5">
          <div className="space-y-1">
            <h2 id="add-roadmap" className="text-xl font-bold tracking-tight">
              Add a roadmap to Today
            </h2>
            <p className="text-muted-foreground">Optional, private, and non-scoring. Keep one personal plan alongside your challenge.</p>
          </div>
          <RoadmapPicker triggerLabel="Choose a roadmap" choices={choices} defaultStartDate={defaultStartDate} defaultTimeZone={defaultTimeZone} />
        </section>
      )}
    </div>
  )
}

interface ActiveDayProps {
  today: NonNullable<Awaited<ReturnType<typeof getTodayData>>>
  startDate: string
  userId: string
  squadName: string
  /** The member's own photos of today, by task id, for the viewer */
  photos: Awaited<ReturnType<typeof getOwnPhotos>>
  recapRow: Awaited<ReturnType<typeof getRecapRow>>
  pushSettings: PushSettings | null
}

function ActiveDay({ today, startDate, userId, squadName, photos, recapRow, pushSettings }: ActiveDayProps) {
  const completed = today.tasks.filter((t) => t.done).length
  // Always the next check-in still to come, also after earlier ones; the full list is on Journey.
  const upcoming = toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, today.checkedInDays, startDate).filter((m) => m.achievedAt === null)
  const nextRow = checkInRow(upcoming, today.day)
  // After a miss one sentence gets its own line. While a streak runs, the count sits beside today's numbers and the small
  // print goes below the frames, so neither pushes the tasks down.
  const running = today.streak > 0
  const notes = todayNotes({ closed: today.closed, streak: today.streak, streakProvisional: today.streakProvisional, taskCount: today.tasks.length })
  const consistency = running ? consistencyText(today.closed) : null
  const smallPrint = running ? notes.filter((note) => note !== consistency) : []
  return (
    <>
      <ChallengeProgress
        day={today.day}
        durationDays={75}
        progress={{ completed, total: today.tasks.length, xp: today.xpToday, maxXp: DAILY_MAX_XP }}
        streak={{ length: today.streak, provisional: today.streakProvisional, zeroLabel: zeroStreakLabel(today.day) }}
        consistency={consistency}
        sentence={running ? undefined : notes[0]}
      />

      <FirstDayHint day={today.day} completedCount={completed} userId={userId} />

      {/* Unfinished tasks come before charts and status (DESIGN_SYSTEM.md, Today layout). */}
      <TodayTasks tasks={today.tasks} photos={photos} userId={userId} squadName={squadName} day={today.day} streak={today.streak} streakProvisional={today.streakProvisional} />

      {today.roll ? <SquadRoll {...today.roll} /> : null}

      {/* Below the frames: it appears after a check on this device, and must not move them under someone's thumb. */}
      {pushSettings ? (
        <PushReminder userId={userId} enabledOnServer={pushSettings.preferences.enabled} subscriptions={pushSettings.subscriptions} day={today.day} completedCount={completed} />
      ) : null}

      {recapRow ? (
        <RecapRow week={recapRow.week} href={recapRow.href} photo={recapRow.photo ? { path: recapRow.photo.path, caption: recapPhotoText(recapRow.photo).caption } : null} />
      ) : null}

      {nextRow ? <NextCheckIn row={nextRow} /> : null}

      <div className="text-muted-foreground space-y-1 tabular-nums">
        <p>
          This week {formatXp(today.xpWeek)} XP · Total {formatXp(today.xpTotal)} XP
        </p>
        {smallPrint.map((line) => (
          <p key={line} className="text-sm">
            {line}
          </p>
        ))}
      </div>
    </>
  )
}

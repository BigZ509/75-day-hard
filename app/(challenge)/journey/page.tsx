import Link from "next/link"

import { CheckInForm } from "@/components/domain/checkin-form"
import { DayGrid, DayGridLegend } from "@/components/domain/day-grid"
import { PageHeader } from "@/components/domain/page-header"
import { PhotoViewer } from "@/components/domain/photo-viewer"
import { ProofImage } from "@/components/domain/proof-image"
import { Button } from "@/components/ui/button"
import { getSquadAvatars } from "@/features/avatars/queries"
import { getChallengeSummary } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getFeedInteractionSummaries } from "@/features/feed/interaction-queries"
import { getOwnPhotos } from "@/features/feed/photos"
import { getJourney } from "@/features/journey/days"
import { getCurrentSquad } from "@/features/squads/queries"
import { formatXp } from "@/lib/adapters/trophy"
import { todayInZone } from "@/lib/challenge/day"
import { DURATION_DAYS, MILESTONE_DAYS, MILESTONE_LABELS } from "@/lib/challenge/slots"
import { challengeStatus } from "@/lib/challenge/status"
import { checkInStatus } from "@/lib/journey/check-ins"
import { journeyFacts } from "@/lib/journey/facts"

/** Your 75 days (kit T09, M2 stage D1): closed days by result, streaks, and the milestone check-ins. Your data only. */
export default async function JourneyPage() {
  const { supabase, user } = await requireChallengeSession("/journey")
  const squad = await getCurrentSquad(supabase, user.id)
  const challenge = squad ? await getChallengeSummary(supabase, squad.id) : null
  const today = challenge ? todayInZone(challenge.timezone) : null
  const journey = challenge ? await getJourney(supabase, { challenge, today, userId: user.id }) : null

  if (!journey || !challenge || !squad) {
    return (
      <div className="space-y-7">
        <PageHeader title="Journey" />
        <section className="space-y-2">
          <h2 className="text-xl font-bold tracking-tight">No journey yet</h2>
          <p className="text-muted-foreground">Your 75 days appear here once your squad&apos;s challenge is set up.</p>
          <Button asChild className="mt-3 w-full">
            <Link href="/today">Back to Today</Link>
          </Button>
        </section>
      </div>
    )
  }

  // Only closed frames with the member's own task photos can open the viewer. Check-ins stay separate.
  const taskIds = journey.days.flatMap((day) => day.frames.filter((frame) => frame.photo).map((frame) => frame.taskId))
  const [photos, avatars] = await Promise.all([getOwnPhotos(supabase, squad, user.id, taskIds), getSquadAvatars(supabase, squad)])
  const summaries = await getFeedInteractionSummaries(supabase, [...photos.values()].flatMap((photo) => photo.eventId ?? []))
  const status = challengeStatus(challenge.startDate, today ?? challenge.startDate)
  const facts = journeyFacts(journey)
  const elapsed = Math.min(journey.day, DURATION_DAYS)

  return (
    <div className="space-y-7">
      <PageHeader title="Journey" />

      <section aria-label="Journey summary" className="space-y-3">
        <h2 className="text-lg font-semibold">{status}</h2>
        <div role="progressbar" aria-label="Challenge days elapsed" aria-valuemin={0} aria-valuemax={DURATION_DAYS} aria-valuenow={elapsed} aria-valuetext={status} className="bg-muted h-1.5">
          <div className="bg-foreground h-full" style={{ width: `${(elapsed / DURATION_DAYS) * 100}%` }} />
        </div>
        {facts.streak ? <p role="status" aria-label={`${journey.currentStreak} ${journey.currentStreak === 1 ? "day" : "days"} streak`} className="text-[1.75rem] leading-tight font-bold tracking-tight tabular-nums">{facts.streak}</p> : null}
        <div className="text-muted-foreground space-y-1">
          {facts.lines.map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      </section>

      {journey.recap ? (
        <section aria-labelledby="recap-heading" className="space-y-4">
          <div>
            <h2 id="recap-heading" className="text-xl font-bold tracking-tight">
              Your 75 days
            </h2>
            <p className="text-muted-foreground">{journey.recap.final ? "Final." : "Provisional until every day is final (24 hours after it closes)."}</p>
          </div>
          <dl className="grid grid-cols-2 gap-4">
            {[
              { label: "Total XP", value: formatXp(journey.recap.totalXp) },
              { label: "Perfect days", value: journey.recap.closedDays > 0 ? `${journey.recap.perfectDays} of ${journey.recap.closedDays}` : "0" },
              { label: "Longest streak", value: journey.recap.longestStreak },
              { label: "Check-ins", value: journey.recap.checkInDays > 0 ? `${journey.recap.checkIns} of ${journey.recap.checkInDays}` : "0" },
            ].map(({ label, value }) => (
              <div key={label}>
                <dt className="text-muted-foreground text-sm">{label}</dt>
                <dd className="text-2xl font-bold tracking-tight tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ) : null}

      {journey.canCheckInToday ? (
        <section className="space-y-4">
          <div>
            <h2 className="text-xl font-bold tracking-tight">
              Day {journey.day} check-in: {MILESTONE_LABELS[journey.day]}
            </h2>
            <p className="text-muted-foreground">Open today only. Missing one is allowed.</p>
          </div>
          <CheckInForm challengeId={challenge.id} day={journey.day} label={MILESTONE_LABELS[journey.day] ?? "Check-in"} />
        </section>
      ) : null}

      <section aria-labelledby="calendar-heading" className="space-y-3">
        <h2 id="calendar-heading" tabIndex={-1} className="text-xl font-bold tracking-tight">
          75 days
        </h2>
        <DayGridLegend />
        <PhotoViewer summaries={summaries} avatars={avatars} squadName={squad.name} timeZone={challenge.timezone} fallbackFocusId="calendar-heading">
          <DayGrid days={journey.days} photos={photos} />
        </PhotoViewer>
        <p className="text-muted-foreground text-sm">Tap a finished day to see it. Days close at midnight and become final 24 hours later. Only you see this page.</p>
      </section>

      <section aria-labelledby="milestones-heading" className="space-y-2">
        <h2 id="milestones-heading" className="text-xl font-bold tracking-tight">
          Check-ins
        </h2>
        <ul className="divide-y border-y">
          {MILESTONE_DAYS.map((day) => (
            <li key={day} className="flex min-h-14 items-center justify-between gap-3 py-2">
              <span className="font-semibold">
                Day {day}: {MILESTONE_LABELS[day]}
              </span>
              <span className="text-muted-foreground shrink-0 text-sm">{checkInStatus(day, journey.day, journey.checkedInDays)}</span>
            </li>
          ))}
        </ul>
      </section>

      {journey.checkIns.length > 0 ? (
        <section aria-labelledby="my-checkins-heading" className="space-y-5">
          <h2 id="my-checkins-heading" className="text-xl font-bold tracking-tight">
            Your check-ins <span className="text-muted-foreground text-sm font-normal tracking-normal">(only you can see these)</span>
          </h2>
          {journey.checkIns.map((c) => (
            <article key={c.day} className="space-y-3">
              <h3 className="font-semibold">
                Day {c.day}: {MILESTONE_LABELS[c.day]}
              </h3>
              {c.photoUrl ? (
                <div className="bleed">
                  <ProofImage src={c.photoUrl} alt={`Your day ${c.day} check-in photo`} className="aspect-[4/5] w-full" />
                </div>
              ) : null}
              <dl className="space-y-2">
                {[
                  ["Accomplished", c.accomplishments],
                  ["In the way", c.obstacle],
                  ["Progress", c.progress],
                  ["Next adjustment", c.adjustment],
                ].map(([label, text]) => (
                  <div key={label}>
                    <dt className="text-muted-foreground text-sm">{label}</dt>
                    <dd className="wrap-anywhere whitespace-pre-line">{text}</dd>
                  </div>
                ))}
              </dl>
            </article>
          ))}
        </section>
      ) : null}
    </div>
  )
}

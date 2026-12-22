import { Check, Flag, X } from "lucide-react"
import Link from "next/link"

import { CheckInForm } from "@/components/domain/checkin-form"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { MilestoneList } from "@/components/ui/milestone-list"
import { getChallengeSummary } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getJourneyData } from "@/features/journey/queries"
import { getCurrentSquadMembership } from "@/features/squads/queries"
import { toCheckInMilestones } from "@/lib/adapters/trophy"
import { todayInZone } from "@/lib/challenge/day"
import { MILESTONE_DAYS, MILESTONE_LABELS } from "@/lib/challenge/slots"
import type { CalendarDay } from "@/lib/journey/calendar"
import { cn } from "@/lib/utils"

const STATUS_TEXT: Record<CalendarDay["status"], string> = {
  perfect: "perfect day",
  missed: "missed",
  today: "today",
  upcoming: "upcoming",
  none: "no result",
}

/** Your 75 days (kit T09, M2 stage D1): closed days by result, streaks, and the milestone check-ins. Your data only. */
export default async function JourneyPage() {
  const { supabase, user } = await requireChallengeSession("/journey")
  const squad = await getCurrentSquadMembership(supabase, user.id)
  const challenge = squad ? await getChallengeSummary(supabase, squad.id) : null
  const today = challenge ? todayInZone(challenge.timezone) : null
  const journey = challenge ? await getJourneyData(supabase, { challenge, today, userId: user.id }) : null

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Journey</h1>
        <ThemeToggle />
      </header>

      {!journey || !challenge ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>No journey yet</h2>
            </CardTitle>
            <CardDescription>Your 75 days appear here once your squad&apos;s challenge is set up.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="h-11 w-full">
              <Link href="/today">Back to Today</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          {journey.recap ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>Your 75 days</h2>
                </CardTitle>
                <CardDescription>{journey.recap.final ? "Final." : "Provisional until every day is final (24 hours after it closes)."}</CardDescription>
              </CardHeader>
              <CardContent>
                <dl className="grid grid-cols-2 gap-3">
                  {[
                    ["Total XP", journey.recap.totalXp],
                    ["Perfect days", `${journey.recap.perfectDays} of 75`],
                    ["Longest streak", journey.recap.longestStreak],
                    ["Check-ins", `${journey.recap.checkIns} of ${MILESTONE_DAYS.length}`],
                  ].map(([label, value]) => (
                    <div key={label}>
                      <dt className="text-muted-foreground text-sm">{label}</dt>
                      <dd className="text-xl font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </CardContent>
            </Card>
          ) : null}

          <dl className="grid grid-cols-3 gap-2 text-center">
            {[
              ["Current streak", journey.currentStreak],
              ["Longest streak", journey.longestStreak],
              ["Perfect days", journey.perfectDays],
            ].map(([label, value]) => (
              <div key={label} className="rounded-lg border p-3">
                <dt className="text-muted-foreground text-xs">{label}</dt>
                <dd className="text-2xl font-semibold tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
          {journey.currentStreak > 0 && journey.streakProvisional ? (
            <p className="text-muted-foreground -mt-3 text-sm">Current streak is provisional: each day becomes final 24 hours after it closes.</p>
          ) : null}

          {journey.canCheckInToday ? (
            <Card>
              <CardHeader>
                <CardTitle>
                  <h2>
                    Day {journey.day} check-in: {MILESTONE_LABELS[journey.day]}
                  </h2>
                </CardTitle>
                <CardDescription>Open today only. Missing one is allowed.</CardDescription>
              </CardHeader>
              <CardContent>
                <CheckInForm challengeId={challenge.id} day={journey.day} label={MILESTONE_LABELS[journey.day] ?? "Check-in"} />
              </CardContent>
            </Card>
          ) : null}

          <section aria-labelledby="calendar-heading" className="space-y-3">
            <h2 id="calendar-heading" className="text-lg font-semibold">
              75 days
            </h2>
            <ol aria-label="Challenge calendar" className="grid grid-cols-7 gap-1.5">
              {journey.calendar.map((d) => (
                <li
                  key={d.day}
                  aria-label={`Day ${d.day}, ${STATUS_TEXT[d.status]}${d.milestone ? ", check-in day" : ""}`}
                  aria-current={d.status === "today" ? "date" : undefined}
                  className={cn(
                    "relative flex aspect-square flex-col items-center justify-center rounded-md border text-xs font-medium tabular-nums",
                    d.status === "perfect" && "bg-primary text-primary-foreground border-primary",
                    d.status === "missed" && "border-destructive text-foreground",
                    d.status === "today" && "ring-ring ring-2 ring-offset-1",
                    (d.status === "upcoming" || d.status === "none") && "text-muted-foreground border-dashed"
                  )}
                >
                  <span aria-hidden="true">{d.day}</span>
                  {d.status === "perfect" ? <Check aria-hidden="true" className="size-3" /> : null}
                  {d.status === "missed" ? <X aria-hidden="true" className="text-destructive size-3" /> : null}
                  {d.milestone ? <Flag aria-hidden="true" className="absolute top-0.5 right-0.5 size-2.5" /> : null}
                </li>
              ))}
            </ol>
            <p className="text-muted-foreground text-sm">
              Filled: perfect day. Cross: missed. Flag: check-in day. Days close at midnight and become final 24 hours later.
            </p>
          </section>

          <section aria-labelledby="milestones-heading" className="space-y-3">
            <h2 id="milestones-heading" className="text-lg font-semibold">
              Check-ins
            </h2>
            <MilestoneList milestones={toCheckInMilestones(MILESTONE_DAYS, MILESTONE_LABELS, journey.checkedInDays, challenge.startDate)} />
          </section>

          {journey.checkIns.length > 0 ? (
            <section aria-labelledby="my-checkins-heading" className="space-y-3">
              <h2 id="my-checkins-heading" className="text-lg font-semibold">
                Your check-ins <span className="text-muted-foreground text-sm font-normal">(only you can see these)</span>
              </h2>
              {journey.checkIns.map((c) => (
                <Card key={c.day}>
                  <CardHeader>
                    <CardTitle>
                      <h3>
                        Day {c.day}: {MILESTONE_LABELS[c.day]}
                      </h3>
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {c.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element -- /api/photo checks access on every request (D-029)
                      <img src={c.photoUrl} alt={`Your day ${c.day} check-in photo`} className="max-h-64 w-full rounded-lg border object-contain" />
                    ) : null}
                    <dl className="space-y-2 text-sm">
                      {[
                        ["Accomplished", c.accomplishments],
                        ["In the way", c.obstacle],
                        ["Progress", c.progress],
                        ["Next adjustment", c.adjustment],
                      ].map(([label, text]) => (
                        <div key={label}>
                          <dt className="text-muted-foreground">{label}</dt>
                          <dd className="wrap-anywhere whitespace-pre-line">{text}</dd>
                        </div>
                      ))}
                    </dl>
                  </CardContent>
                </Card>
              ))}
            </section>
          ) : null}
        </>
      )}
    </div>
  )
}

import { ChevronLeft, ChevronRight } from "lucide-react"
import Link from "next/link"

import { PageHeader } from "@/components/domain/page-header"
import { RecapCard } from "@/components/domain/recap-card"
import { WeekRow } from "@/components/domain/week-row"
import { Button } from "@/components/ui/button"
import { getSquadAvatars } from "@/features/avatars/queries"
import { getChallengeSummary } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getWeekDays } from "@/features/rankings/days"
import { getWeekStandings, parseWeek, type WeekStandings } from "@/features/rankings/queries"
import { getWeeklyRecap } from "@/features/recap/queries"
import { getCurrentSquadMembership } from "@/features/squads/queries"
import { formatXp } from "@/lib/adapters/trophy"
import { ownWeek } from "@/lib/rankings"

/**
 * Weekly standings (kit T08, M2 stage C): weekly XP, then perfect days; ties share a rank. Provisional until every day
 * of the week is final. XP per day comes from the checklists members can already read (T-110).
 */
export default async function RankingsPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const [{ supabase, user }, params] = await Promise.all([requireChallengeSession("/rankings"), searchParams])
  const requested = parseWeek(params.week)
  const squad = await getCurrentSquadMembership(supabase, user.id)
  const challenge = squad ? await getChallengeSummary(supabase, squad.id) : null
  const data = challenge
    ? ((await getWeekStandings(supabase, challenge.id, requested)) ?? (requested ? await getWeekStandings(supabase, challenge.id, null) : null))
    : null

  if (!challenge || !data) {
    return (
      <div className="space-y-7">
        <PageHeader title="Ranks" />
        <section className="space-y-2">
          <h2 className="text-xl font-bold tracking-tight">No rankings yet</h2>
          <p className="text-muted-foreground">Weekly rankings start on day 1 of your squad&apos;s challenge.</p>
          <Button asChild className="mt-3 w-full">
            <Link href="/today">Back to Today</Link>
          </Button>
        </section>
      </div>
    )
  }

  const [days, avatars, recap] = await Promise.all([
    getWeekDays(supabase, challenge, data),
    getSquadAvatars(supabase, { members: data.standings }), // the standings list current members only
    // The recap is an extra: if it can't be read, the standings still show. Null while the week isn't over.
    getWeeklyRecap(supabase, challenge.id, user.id, data.week).catch((error: unknown) => {
      console.error(error)
      return null
    }),
  ])
  const mine = ownWeek(data.standings, user.id)

  return (
    <div className="space-y-7">
      <div className="space-y-2">
        <PageHeader title="Ranks" end={<WeekNav data={data} />} className="flex-nowrap items-center" />
        <p className="text-muted-foreground flex flex-wrap justify-between gap-x-3">
          <span>
            Days {data.firstDay} to {data.lastDay}, up to {data.maxXp} XP
          </span>
          {/* The recap says it itself. */}
          {recap ? null : <span className="text-foreground font-semibold">{data.status === "final" ? "Final" : "Provisional"}</span>}
        </p>
      </div>

      {recap ? <RecapCard recap={recap} userId={user.id} avatar={recap.photo ? avatars.get(recap.photo.userId)?.avatar : null} /> : null}

      {/* Your own place and XP only: never a gap to anyone else (AGENTS.md, no reward for exceeding targets). */}
      <section aria-label="Your ranking">
        <h2 className="text-muted-foreground text-sm font-medium">{data.week === data.currentWeek ? "Your week" : `Your week ${data.week}`}</h2>
        {mine ? (
          <p className="flex flex-wrap items-baseline gap-x-4 text-[1.75rem] leading-tight font-bold tracking-tight tabular-nums">
            <span>{mine.place}</span>
            <span>{formatXp(mine.xp)} XP</span>
          </p>
        ) : (
          <p className="font-semibold">Not ranked in week {data.week}.</p>
        )}
      </section>

      {data.standings.length === 0 ? (
        <p className="text-muted-foreground">Nobody&apos;s goals are approved for this week yet.</p>
      ) : (
        <ol aria-label="Leaderboard rankings" className="bleed divide-y border-y">
          {data.standings.map((s) => (
            <WeekRow key={s.userId} standing={s} days={days.get(s.userId) ?? []} avatar={avatars.get(s.userId)?.avatar} isMe={s.userId === user.id} />
          ))}
        </ol>
      )}

      <p className="text-muted-foreground text-sm">
        {data.status === "final" ? "This week is final." : "Provisional: each day becomes final 24 hours after it closes at midnight."} Ties share a
        place; perfect days break XP ties. No punishments yet.
      </p>
    </div>
  )
}

/** The week with a button on each side. A missing neighbour is drawn faintly, so the buttons never move under a thumb. */
const NoWeek = ({ icon: Icon }: { icon: typeof ChevronLeft }) => (
  <span className="text-foreground/25 grid size-11 place-items-center" aria-hidden="true">
    <Icon className="size-5" />
  </span>
)

function WeekNav({ data }: { data: WeekStandings }) {
  return (
    <nav aria-label="Week" className="-mr-2 flex items-center">
      {data.week > 1 ? (
        <Button asChild variant="ghost" size="icon">
          <Link href={`/rankings?week=${data.week - 1}`} aria-label={`Week ${data.week - 1}`}>
            <ChevronLeft aria-hidden="true" />
          </Link>
        </Button>
      ) : (
        <NoWeek icon={ChevronLeft} />
      )}
      <h2 className="min-w-17 text-center text-lg font-semibold">
        Week {data.week}
        {data.week === data.currentWeek ? <span className="sr-only"> (this week)</span> : null}
      </h2>
      {data.week < data.currentWeek ? (
        <Button asChild variant="ghost" size="icon">
          <Link href={`/rankings?week=${data.week + 1}`} aria-label={`Week ${data.week + 1}`}>
            <ChevronRight aria-hidden="true" />
          </Link>
        </Button>
      ) : (
        <NoWeek icon={ChevronRight} />
      )}
    </nav>
  )
}

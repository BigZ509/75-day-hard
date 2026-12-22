import { ChevronLeft, ChevronRight } from "lucide-react"
import Link from "next/link"

import { ThemeToggle } from "@/components/domain/theme-toggle"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { LeaderboardPodium } from "@/components/ui/leaderboard-podium"
import { LeaderboardRankings } from "@/components/ui/leaderboard-rankings"
import { getChallengeSummary } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getWeekStandings, parseWeek, podiumRows } from "@/features/rankings/queries"
import { getCurrentSquadMembership } from "@/features/squads/queries"

/**
 * Weekly standings (kit T08, M2 stage C): weekly XP, then perfect days; ties share a rank. Provisional until every day
 * of the week is final. Totals only: what anyone did stays in the feed's terms. No consequences yet (Milestone 3).
 */
export default async function RankingsPage({ searchParams }: { searchParams: Promise<{ week?: string | string[] }> }) {
  const [{ supabase, user }, params] = await Promise.all([requireChallengeSession("/rankings"), searchParams])
  const requested = parseWeek(params.week)
  const squad = await getCurrentSquadMembership(supabase, user.id)
  const challenge = squad ? await getChallengeSummary(supabase, squad.id) : null
  const data = challenge
    ? ((await getWeekStandings(supabase, challenge.id, requested)) ?? (requested ? await getWeekStandings(supabase, challenge.id, null) : null))
    : null

  const podium = data?.status === "final" ? podiumRows(data.standings) : null

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Ranks</h1>
        <ThemeToggle />
      </header>

      {!data ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>No rankings yet</h2>
            </CardTitle>
            <CardDescription>Weekly rankings start on day 1 of your squad&apos;s challenge.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="h-11 w-full">
              <Link href="/today">Back to Today</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <>
          <nav aria-label="Week" className="flex items-center justify-between gap-2">
            {data.week > 1 ? (
              <Button asChild variant="outline" size="icon" className="size-11">
                <Link href={`/rankings?week=${data.week - 1}`} aria-label={`Week ${data.week - 1}`}>
                  <ChevronLeft aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <span className="size-11" aria-hidden="true" />
            )}
            <div className="text-center">
              <h2 className="text-lg font-semibold">
                Week {data.week}
                {data.week === data.currentWeek ? " (this week)" : ""}
              </h2>
              <p className="text-muted-foreground text-sm">
                Days {data.firstDay}–{data.lastDay} · up to {data.maxXp} XP ·{" "}
                <span className="text-foreground font-medium">{data.status === "final" ? "Final" : "Provisional"}</span>
              </p>
            </div>
            {data.week < data.currentWeek ? (
              <Button asChild variant="outline" size="icon" className="size-11">
                <Link href={`/rankings?week=${data.week + 1}`} aria-label={`Week ${data.week + 1}`}>
                  <ChevronRight aria-hidden="true" />
                </Link>
              </Button>
            ) : (
              <span className="size-11" aria-hidden="true" />
            )}
          </nav>

          {podium ? (
            <LeaderboardPodium size="sm" rankings={podium.map((s) => ({ userId: s.userId, userName: s.name, rank: s.rank, value: s.xp }))} />
          ) : null}

          {data.standings.length === 0 ? (
            <p className="text-muted-foreground">Nobody&apos;s goals are approved for this week yet.</p>
          ) : (
            <section aria-labelledby="standings-heading" className="space-y-2">
              <h3 id="standings-heading" className="text-muted-foreground text-sm font-semibold tracking-wide uppercase">
                Weekly XP
              </h3>
              <LeaderboardRankings
                currentUserId={user.id}
                rankings={data.standings.map((s) => ({
                  userId: s.userId,
                  userName: s.userId === user.id ? `${s.name} (you)` : s.name,
                  rank: s.rank,
                  value: s.xp,
                  byline: `${s.perfectDays} perfect ${s.perfectDays === 1 ? "day" : "days"}`,
                }))}
              />
            </section>
          )}

          <p className="text-muted-foreground text-sm">
            {data.status === "final"
              ? "This week is final."
              : "Provisional: each day becomes final 24 hours after it closes at midnight."}{" "}
            Ties share a place; perfect days break XP ties. No punishments yet.
          </p>
        </>
      )}
    </div>
  )
}

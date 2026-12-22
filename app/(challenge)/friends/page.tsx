import { BookOpen, BriefcaseBusiness, CalendarX, CircleCheck, Dumbbell, Flag, Flame, Footprints, GlassWater, NotebookPen, Salad, Sprout, UserPlus, type LucideIcon } from "lucide-react"
import Link from "next/link"

import { FeedInteractions } from "@/components/domain/feed-interactions"
import { ThemeToggle } from "@/components/domain/theme-toggle"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { getChallengeSummary } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getFeedInteractionSummaries } from "@/features/feed/interaction-queries"
import { emptyInteractionSummary } from "@/features/feed/interactions"
import { getSquadFeed } from "@/features/feed/queries"
import { markAllRead } from "@/features/notifications/actions"
import { getUnreadCount, getUnreadEventIds } from "@/features/notifications/queries"
import { getCurrentSquad } from "@/features/squads/queries"
import { describeEvent, formatEventTime, type FeedEvent } from "@/lib/feed/format"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"

const SLOT_ICONS: Record<string, LucideIcon> = {
  workout: Dumbbell,
  movement: Footprints,
  nutrition: Salad,
  reading: BookOpen,
  hydration: GlassWater,
  reflection: NotebookPen,
  career: BriefcaseBusiness,
  personal_growth: Sprout,
}

function iconFor(event: FeedEvent): LucideIcon {
  if (event.type === "member_joined") return UserPlus
  if (event.type === "goals_approved") return CircleCheck
  if (event.type === "perfect_day") return Flame
  if (event.type === "day_missed") return CalendarX
  if (event.type === "milestone_reached") return Flag
  return SLOT_ICONS[String(event.payload.slot_id)] ?? CircleCheck
}

/**
 * The squad's activity, newest first. What happened and the XP only: summaries, notes and journals stay private to
 * their author. Reloading the page (or the phone's pull-to-refresh) fetches the latest; live updates and push come later.
 */
export default async function FriendsPage() {
  const { supabase, user } = await requireChallengeSession("/friends")
  const squad = await getCurrentSquad(supabase, user.id)
  const [unreadCount, feed, challenge] = squad
    ? await Promise.all([
        getUnreadCount(supabase),
        getSquadFeed(supabase, squad, user.id),
        getChallengeSummary(supabase, squad.id),
      ])
    : [0, [], null]
  const completionIds = feed.filter((e) => e.type === "task_completed").map((e) => e.id)
  const [isNew, summaries] = squad
    ? await Promise.all([
        getUnreadEventIds(supabase, feed.map((e) => e.id)),
        getFeedInteractionSummaries(supabase, completionIds),
      ])
    : [new Set<string>(), new Map()]
  const timeZone = challenge?.timezone ?? DEFAULT_TIME_ZONE

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Friends</h1>
        <ThemeToggle />
      </header>

      {!squad ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>No squad yet</h2>
            </CardTitle>
            <CardDescription>Join or start a squad to see what your friends are doing.</CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild className="h-11 w-full">
              <Link href="/profile">Go to your squad</Link>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <section aria-labelledby="feed-heading" className="space-y-2">
          <div className="flex items-center justify-between gap-3">
            <h2 id="feed-heading" className="text-muted-foreground text-sm font-semibold tracking-wide wrap-anywhere uppercase">
              {squad.name}
            </h2>
            {unreadCount > 0 ? (
              <form action={markAllRead}>
                <Button type="submit" variant="outline" className="h-11">
                  Mark {unreadCount} read
                </Button>
              </form>
            ) : null}
          </div>
          {feed.length === 0 ? (
            <p className="text-muted-foreground">No activity yet.</p>
          ) : (
            <ol aria-label="Squad activity" className="divide-border divide-y">
              {feed.map((event) => {
                const Icon = iconFor(event)
                const { text, detail } = describeEvent(event)
                return (
                  <li key={event.id} className="space-y-2 py-2">
                    <div className="flex min-h-14 items-center gap-3">
                      <span className="bg-muted flex h-10 w-10 shrink-0 items-center justify-center rounded-full" aria-hidden="true">
                        <Icon className="h-5 w-5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium break-words">
                          {isNew.has(event.id) ? <span className="bg-primary text-primary-foreground mr-1.5 rounded px-1 py-0.5 text-xs font-semibold uppercase">New</span> : null}
                          <span>{text}</span>
                        </span>
                        {detail ? <span className="text-muted-foreground block text-sm tabular-nums">{detail}</span> : null}
                      </span>
                      {event.photoUrl ? (
                        <a href={event.photoUrl} target="_blank" rel="noopener noreferrer" className="focus-visible:ring-ring shrink-0 rounded-md focus-visible:ring-2 focus-visible:outline-none">
                          {/* eslint-disable-next-line @next/next/no-img-element -- /api/photo checks access on every request (D-029) */}
                          <img src={event.photoUrl} alt={`${event.isMe ? "Your" : `${event.actorName}'s`} ${text.split(" completed ")[1] ?? "task"} photo`} className="h-12 w-12 rounded-md border object-cover" />
                        </a>
                      ) : null}
                      <time dateTime={event.createdAt} className="text-muted-foreground shrink-0 text-sm tabular-nums">
                        {formatEventTime(event.createdAt, timeZone)}
                      </time>
                    </div>
                    {event.type === "task_completed" ? (
                      <FeedInteractions
                        eventId={event.id}
                        initialSummary={summaries.get(event.id) ?? emptyInteractionSummary(event.id)}
                        timeZone={timeZone}
                      />
                    ) : null}
                  </li>
                )
              })}
            </ol>
          )}
        </section>
      )}
    </div>
  )
}

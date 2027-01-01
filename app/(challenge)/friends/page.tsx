import Link from "next/link"

import { FeedEntry } from "@/components/domain/feed-entry"
import { FriendsViews } from "@/components/domain/friends-views"
import { PageHeader } from "@/components/domain/page-header"
import { PhotoViewer } from "@/components/domain/photo-viewer"
import { SquadToday } from "@/components/domain/squad-today"
import { Button } from "@/components/ui/button"
import { getSquadAvatars } from "@/features/avatars/queries"
import { getChallengeSummary, type ChallengeSummary } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getFeedInteractionSummaries } from "@/features/feed/interaction-queries"
import { isReactable } from "@/features/feed/interactions"
import { FEED_STEP, getSquadFeed } from "@/features/feed/queries"
import { getSquadToday } from "@/features/feed/squad-today"
import { markSquadRead } from "@/features/notifications/actions"
import { getUnreadCount, getUnreadEventIds } from "@/features/notifications/queries"
import { getCurrentSquad } from "@/features/squads/queries"
import { formatShortDate } from "@/lib/adapters/trophy"
import { todayInZone } from "@/lib/challenge/day"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"
import { splitAtLastUnread } from "@/lib/feed/format"
import { groupFeed, howFar, olderHref, unreadEntries, type FeedEntry as Entry } from "@/lib/feed/group"
import { squadCount } from "@/lib/feed/squad-today"

/**
 * The squad's day so far (T-110), then its activity, newest first, one card per person and day (T-107). What happened and
 * the XP only: summaries, notes, journals and unshared photos stay with their author.
 */
export default async function FriendsPage({ searchParams }: { searchParams: Promise<{ past?: string | string[]; older?: string | string[] }> }) {
  const [{ supabase, user }, params] = await Promise.all([requireChallengeSession("/friends"), searchParams])
  const squad = await getCurrentSquad(supabase, user.id)
  if (!squad) return <NoSquad />

  const unreadLoad = getUnreadCount(supabase, squad.id)
  const challenge = await getChallengeSummary(supabase, squad.id)
  const timeZone = challenge?.timezone ?? DEFAULT_TIME_ZONE // the feed's days need it, so the challenge comes first
  const [unreadCount, { events, hasMore }, today, avatars] = await Promise.all([
    unreadLoad,
    getSquadFeed(supabase, squad, user.id, { ...howFar(params, FEED_STEP), timeZone }),
    challenge ? getSquadToday(supabase, squad, challenge, user.id) : null,
    getSquadAvatars(supabase, squad),
  ])
  const todaysPhotos = (today ?? []).flatMap((member) => member.tasks.flatMap((task) => task.photo?.eventId ?? []))
  const [unreadEvents, summaries] = await Promise.all([
    getUnreadEventIds(supabase, events.map((e) => e.id)),
    getFeedInteractionSummaries(supabase, [...events.filter(isReactable).map((e) => e.id), ...todaysPhotos]),
  ])
  const entries = groupFeed(events, timeZone)
  const unread = unreadEntries(entries, unreadEvents)
  const { recent, earlier } = splitAtLastUnread(entries, unread)
  const renderEntry = (entry: Entry) => <FeedEntry key={entry.id} entry={entry} unread={unread.has(entry.id)} timeZone={timeZone} summaries={summaries} avatars={avatars} />
  const count = squadCount(today ?? [])

  return (
    <PhotoViewer summaries={summaries} avatars={avatars} squadName={squad.name} timeZone={timeZone} fallbackFocusId="feed-heading">
      <div className="space-y-7">
        <div className="space-y-2">
          <PageHeader title="Friends" />
          <FriendsViews current="/friends" />
        </div>

        <section aria-labelledby="squad-heading" className="space-y-2">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="squad-heading" className="min-w-0 text-xl font-bold tracking-tight wrap-anywhere">
              {squad.name}
            </h2>
            {today ? (
              <p className="shrink-0 tabular-nums">
                <b className="font-semibold">
                  {count.done} of {count.total}
                </b>{" "}
                <span className="text-muted-foreground">today</span>
              </p>
            ) : null}
          </div>
          {today ? <SquadToday rows={today} avatars={avatars} timeZone={timeZone} /> : <p className="text-muted-foreground">{outsideTheDays(challenge)}</p>}
          {squad.members.length === 1 ? (
            <div className="space-y-3 pt-2">
              <p>It&apos;s just you so far. Friends you invite show up here.</p>
              <Button asChild variant="outline" className="w-full">
                <Link href="/profile">Invite friends</Link>
              </Button>
            </div>
          ) : null}
        </section>

        <section aria-labelledby="feed-heading">
          <div className="flex min-h-12 items-center justify-between gap-3">
            <h2 id="feed-heading" tabIndex={-1} className="text-xl font-bold tracking-tight outline-none">
              Latest
            </h2>
            {unreadCount > 0 ? (
              <form action={markSquadRead.bind(null, squad.id)}>
                <Button type="submit" variant="secondary" size="sm">
                  Mark {unreadCount} read
                </Button>
              </form>
            ) : null}
          </div>
          {entries.length === 0 ? (
            <p className="text-muted-foreground">No activity yet. Finished tasks show up here.</p>
          ) : (
            <ol aria-label="Squad activity">
              {/* One keyed list, dividers included: a card that moves between New and Earlier keeps its comment draft (T-113). */}
              {[
                ...(recent.length > 0 ? [<FeedDivider key="new">New</FeedDivider>] : []),
                ...recent.map(renderEntry),
                ...(recent.length > 0 && earlier.length > 0 ? [<FeedDivider key="earlier">Earlier</FeedDivider>] : []),
                ...earlier.map(renderEntry),
              ]}
            </ol>
          )}
          {hasMore ? (
            <Button asChild variant="outline" className="mt-3 w-full">
              {/* The address says how far back to read, so reload and Back show the same feed. */}
              <Link href={olderHref("/friends", events.at(-1)!.createdAt)} replace scroll={false} prefetch={false}>
                Show older activity
              </Link>
            </Button>
          ) : null}
        </section>
      </div>
    </PhotoViewer>
  )
}

function outsideTheDays(challenge: ChallengeSummary | null): string {
  if (!challenge) return "Everyone's day shows up here once the challenge is set up."
  if (todayInZone(challenge.timezone) < challenge.startDate) return `Everyone's day shows up here from day 1, ${formatShortDate(challenge.startDate)}.`
  return "All 75 days are done. Thanks for doing them together."
}

function NoSquad() {
  return (
    <div className="space-y-7">
      <PageHeader title="Friends" />
      <section className="space-y-4">
        <div className="space-y-1">
          <h2 className="text-xl font-bold tracking-tight">No squad yet</h2>
          <p>Join or start a squad to see what your friends are doing.</p>
        </div>
        <Button asChild className="w-full">
          <Link href="/profile">Go to your squad</Link>
        </Button>
      </section>
    </div>
  )
}

function FeedDivider({ children }: { children: string }) {
  return (
    <li className="pt-2">
      <h3 className="text-muted-foreground font-semibold">{children}</h3>
    </li>
  )
}

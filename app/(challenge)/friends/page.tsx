import { BookOpen, BriefcaseBusiness, CircleCheck, GlassWater, NotebookPen, Salad, Sprout, UserPlus, type LucideIcon } from "lucide-react"
import Link from "next/link"

import { ThemeToggle } from "@/components/domain/theme-toggle"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { requireChallengeContext } from "@/features/challenge/require"
import { getSquadFeed } from "@/features/feed/queries"
import { describeEvent, formatEventTime, type FeedEvent } from "@/lib/feed/format"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"
import { createClient } from "@/lib/supabase/server"

const SLOT_ICONS: Record<string, LucideIcon> = {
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
  return SLOT_ICONS[String(event.payload.slot_id)] ?? CircleCheck
}

/**
 * The squad's activity, newest first. What happened and the XP only: summaries, notes and journals stay private to
 * their author. Reloading the page (or the phone's pull-to-refresh) fetches the latest; live updates and push come later.
 */
export default async function FriendsPage() {
  const ctx = await requireChallengeContext("/friends")
  const feed = ctx.squad ? await getSquadFeed(await createClient(), ctx.squad, ctx.userId) : []
  const timeZone = ctx.challenge?.timezone ?? DEFAULT_TIME_ZONE

  return (
    <div className="space-y-6">
      <header className="flex items-center justify-between">
        <h1 className="text-xl font-semibold tracking-tight">Friends</h1>
        <ThemeToggle />
      </header>

      {!ctx.squad ? (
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
          <h2 id="feed-heading" className="text-muted-foreground text-sm font-semibold tracking-wide wrap-anywhere uppercase">
            {ctx.squad.name}
          </h2>
          {feed.length === 0 ? (
            <p className="text-muted-foreground">No activity yet.</p>
          ) : (
            <ol aria-label="Squad activity" className="divide-border divide-y">
              {feed.map((event) => {
                const Icon = iconFor(event)
                const { text, detail } = describeEvent(event)
                return (
                  <li key={event.id} className="flex min-h-14 items-center gap-3 py-2">
                    <span className="bg-muted flex h-10 w-10 shrink-0 items-center justify-center rounded-full" aria-hidden="true">
                      <Icon className="h-5 w-5" />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block font-medium break-words">{text}</span>
                      {detail ? <span className="text-muted-foreground block text-sm tabular-nums">{detail}</span> : null}
                    </span>
                    <time dateTime={event.createdAt} className="text-muted-foreground shrink-0 text-sm tabular-nums">
                      {formatEventTime(event.createdAt, timeZone)}
                    </time>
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

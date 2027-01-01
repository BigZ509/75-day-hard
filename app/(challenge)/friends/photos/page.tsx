import Link from "next/link"
import { redirect } from "next/navigation"

import { FriendsViews } from "@/components/domain/friends-views"
import { PageHeader } from "@/components/domain/page-header"
import { PhotoTile } from "@/components/domain/photo-tile"
import { PhotoViewer } from "@/components/domain/photo-viewer"
import { Button } from "@/components/ui/button"
import { getSquadAvatars } from "@/features/avatars/queries"
import { getChallengeSummary } from "@/features/challenge/queries"
import { requireChallengeSession } from "@/features/challenge/require"
import { getFeedInteractionSummaries } from "@/features/feed/interaction-queries"
import { getSquadPhotos, PHOTO_STEP } from "@/features/feed/photos"
import { getCurrentSquad } from "@/features/squads/queries"
import { formatShortDate } from "@/lib/adapters/trophy"
import { addDays, todayInZone } from "@/lib/challenge/day"
import { DEFAULT_TIME_ZONE } from "@/lib/challenge/timezones"
import { howFar, olderHref } from "@/lib/feed/group"
import { photosByDay } from "@/lib/feed/photos"

/** The squad's photo wall (T-108): every shared proof photo, newest first, by challenge day, with whose it is (T-110). */
export default async function PhotosPage({ searchParams }: { searchParams: Promise<{ past?: string | string[]; older?: string | string[] }> }) {
  const [{ supabase, user }, params] = await Promise.all([requireChallengeSession("/friends/photos"), searchParams])
  const squad = await getCurrentSquad(supabase, user.id)
  if (!squad) redirect("/friends") // it explains how to join one
  const challenge = await getChallengeSummary(supabase, squad.id)
  const { limit, past } = howFar(params, PHOTO_STEP)
  const { photos, hasMore } = challenge ? await getSquadPhotos(supabase, squad, challenge.id, user.id, limit, past) : { photos: [], hasMore: false }
  const [summaries, avatars] = await Promise.all([getFeedInteractionSummaries(supabase, photos.flatMap((p) => p.eventId ?? [])), getSquadAvatars(supabase, squad)])
  const timeZone = challenge?.timezone ?? DEFAULT_TIME_ZONE
  const today = todayInZone(timeZone)

  return (
    <PhotoViewer summaries={summaries} avatars={avatars} squadName={squad.name} timeZone={timeZone} fallbackFocusId="wall">
      <div className="space-y-7">
        <div className="space-y-2">
          <PageHeader title="Friends" />
          <FriendsViews current="/friends/photos" />
        </div>

        <div id="wall" tabIndex={-1} className="space-y-7 outline-none">
          {!challenge || photos.length === 0 ? (
            <section className="space-y-5">
              <div aria-hidden="true" className="bleed grid grid-cols-3 gap-[3px]">
                {Array.from({ length: 6 }, (_, i) => (
                  <span key={i} className="bg-muted relative aspect-square">
                    <span className="viewfinder absolute inset-3" />
                  </span>
                ))}
              </div>
              <div className="space-y-1">
                <h2 className="text-xl font-bold tracking-tight">No photos yet</h2>
                <p>Photos your squad shares with their tasks show up here. Add the first one whenever you like.</p>
              </div>
            </section>
          ) : (
            photosByDay(photos).map(({ day, photos: ofDay }) => {
              const date = addDays(challenge.startDate, day - 1)
              return (
                <section key={day} aria-labelledby={`day-${day}`} className="space-y-2.5">
                  <h2 id={`day-${day}`} className="text-xl font-bold tracking-tight">
                    Day {day} <span className="text-muted-foreground text-base font-medium tracking-normal">{date === today ? "Today" : formatShortDate(date)}</span>
                  </h2>
                  <ul className="bleed grid grid-cols-3 gap-[3px]">
                    {ofDay.map((photo) => (
                      <li key={photo.id}>
                        <PhotoTile photo={photo} />
                      </li>
                    ))}
                  </ul>
                </section>
              )
            })
          )}
        </div>
        {hasMore ? (
          <Button asChild variant="outline" className="w-full">
            <Link href={olderHref("/friends/photos", photos.at(-1)!.createdAt)} replace scroll={false} prefetch={false}>
              Show older photos
            </Link>
          </Button>
        ) : null}
      </div>
    </PhotoViewer>
  )
}

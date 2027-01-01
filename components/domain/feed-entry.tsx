import type { LucideIcon } from "lucide-react"

import { Avatar } from "@/components/domain/avatar"
import { FeedInteractions } from "@/components/domain/feed-interactions"
import { FeedPhoto } from "@/components/domain/feed-photo"
import { Frame } from "@/components/domain/frame"
import { CheckInIcon, GoalsIcon, JoinIcon, MissedDayIcon } from "@/components/domain/icons"
import { PencilLoop } from "@/components/domain/pencil"
import { TaskDisclosure } from "@/components/domain/task-disclosure"
import type { MemberAvatar } from "@/features/avatars/queries"
import { emptyInteractionSummary, isReactable, type FeedInteractionSummary } from "@/features/feed/interactions"
import { formatXp } from "@/lib/adapters/trophy"
import { minuteOfDay } from "@/lib/challenge/light"
import { SLOT_LABELS } from "@/lib/challenge/slots"
import { describeEvent, formatEventTime, type FeedEvent } from "@/lib/feed/format"
import type { FeedEntry as Entry } from "@/lib/feed/group"
import { cn } from "@/lib/utils"

/** News about someone's challenge rather than their day gets a small sign on their avatar. */
const EVENT_ICONS: Partial<Record<FeedEvent["type"], LucideIcon>> = {
  member_joined: JoinIcon,
  goals_approved: GoalsIcon,
  milestone_reached: CheckInIcon,
}
const slotTitle = (task: FeedEvent) => SLOT_LABELS[String(task.payload.slot_id)]?.title ?? "Task"
const possessive = (event: FeedEvent) => (event.isMe ? "Your" : `${event.actorName}'s`)

interface FeedEntryProps {
  entry: Entry
  unread: boolean
  timeZone: string
  summaries: ReadonlyMap<string, FeedInteractionSummary>
  /** From getSquadAvatars, by user id */
  avatars: ReadonlyMap<string, MemberAvatar>
}

/** One card of the squad's feed (T-107): a person's finished tasks for a day, or one special event. */
export function FeedEntry({ entry, unread, timeZone, summaries, avatars }: FeedEntryProps) {
  const interactions = (event: FeedEvent, about: string) => (
    <FeedInteractions eventId={event.id} about={about} initialSummary={summaries.get(event.id) ?? emptyInteractionSummary(event.id)} timeZone={timeZone} />
  )

  if (entry.kind === "event") {
    const { event } = entry
    const { text, detail, note } = describeEvent(event)
    return (
      <li className="space-y-3 border-b py-4 last:border-b-0">
        <EntryHeader event={event} avatar={avatars.get(event.actorId ?? "")?.avatar} unread={unread} timeZone={timeZone} text={text} detail={detail} note={note} />
        {isReactable(event) ? interactions(event, text) : null}
      </li>
    )
  }

  const { tasks } = entry
  const [latest] = tasks
  const single = tasks.length === 1
  const photos = tasks.filter((task) => task.photo)
  const others = tasks.filter((task) => !task.photo)
  return (
    <li className={cn("space-y-3 border-b py-4 last:border-b-0", !single && others.length > 0 && "pb-2")}>
      <EntryHeader
        event={latest}
        avatar={avatars.get(latest.actorId ?? "")?.avatar}
        unread={unread}
        timeZone={timeZone}
        text={single ? describeEvent(latest).text : `${latest.isMe ? "You" : latest.actorName} completed ${tasks.length} tasks`}
        detail={`+${formatXp(entry.xp)} XP`}
      />
      {single ? null : (
        <ul aria-label="Finished tasks" className="flex flex-wrap gap-x-1">
          {tasks.map((task) => (
            <li key={task.id} className="not-last:after:content-[',']">
              {slotTitle(task)}
            </li>
          ))}
        </ul>
      )}
      {photos.length > 0 ? (
        <ul aria-label="Photos" className="bleed grid grid-cols-2 gap-[3px]">
          {photos.map((task, i) => {
            // An odd one out goes first, across the full width, so the grid never has a hole.
            const wide = i === 0 && photos.length % 2 === 1
            return (
              <li key={task.id} className={cn("min-w-0", wide && "col-span-2")}>
                <FeedPhoto photo={task.photo!} summary={summaries.get(task.id)} timeZone={timeZone} label={single ? undefined : slotTitle(task)} shape={single ? "aspect-[6/5]" : wide ? "aspect-[3/2]" : "aspect-square"} />
              </li>
            )
          })}
        </ul>
      ) : null}
      {others.length > 0 ? (
        <TaskDisclosure single={single} label={photos.length > 0 ? `${others.length} more ${others.length === 1 ? "task" : "tasks"}` : `See all ${others.length} tasks`}>
          <ul aria-label="Tasks">
            {others.map((task) => (
              <li key={task.id} className={cn("space-y-2", !single && "py-2.5")}>
                {single ? null : (
                  <div className="flex items-center gap-3">
                    <span className="block size-11 shrink-0" aria-hidden="true">
                      <Frame state="done" slotId={String(task.payload.slot_id)} minute={minuteOfDay(task.createdAt, timeZone)} />
                    </span>
                    <p>
                      <span className="block font-semibold">{slotTitle(task)}</span>
                      <span className="text-muted-foreground text-sm tabular-nums">
                        +{Number(task.payload.xp ?? 0)} XP · <time dateTime={task.createdAt}>{formatEventTime(task.createdAt, timeZone)}</time>
                      </span>
                    </p>
                  </div>
                )}
                {interactions(task, `${possessive(task)} ${slotTitle(task)}`)}
              </li>
            ))}
          </ul>
        </TaskDisclosure>
      ) : null}
    </li>
  )
}

interface EntryHeaderProps {
  event: FeedEvent
  avatar?: string | null
  unread: boolean
  timeZone: string
  text: string
  detail?: string
  /** One more line, for the viewer only */
  note?: string
}

/** Who, what, and when. A perfect day is circled; a closed day is news about the squad, so it is quieter. */
function EntryHeader({ event, avatar, unread, timeZone, text, detail, note }: EntryHeaderProps) {
  const quiet = event.type === "day_missed"
  const perfect = event.type === "perfect_day"
  const Badge = EVENT_ICONS[event.type]
  return (
    <div className="flex items-center gap-3">
      <span className="relative flex size-10 shrink-0 items-center justify-center" aria-hidden="true">
        {quiet ? <MissedDayIcon className="text-muted-foreground size-5" /> : <Avatar name={event.actorName} avatar={avatar} />}
        {unread ? <span className="bg-foreground ring-background absolute top-0 left-0 size-2.5 rounded-full ring-3" /> : null}
        {Badge ? (
          <span className="bg-background absolute -right-1 -bottom-1 flex size-5.5 items-center justify-center rounded-full">
            <Badge className="size-3.5" />
          </span>
        ) : null}
      </span>
      <div className="min-w-0 flex-1">
        <p className={cn("wrap-anywhere", quiet ? "text-muted-foreground" : "font-semibold", perfect && "relative mt-1 mb-2.5 ml-1 w-fit px-2 text-lg font-bold")}>
          {unread ? <span className="sr-only">Unread: </span> : null}
          <span>{text}</span>
          {perfect ? <PencilLoop width={3} /> : null}
        </p>
        <p className="text-muted-foreground text-sm tabular-nums">
          {detail ? (
            <>
              <span>{detail}</span> ·{" "}
            </>
          ) : null}
          <time dateTime={event.createdAt}>{formatEventTime(event.createdAt, timeZone)}</time>
        </p>
        {note ? <p className="text-muted-foreground mt-1 text-sm wrap-anywhere">{note}</p> : null}
      </div>
    </div>
  )
}

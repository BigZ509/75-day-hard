import { Avatar } from "@/components/domain/avatar"
import { PencilTick } from "@/components/domain/pencil"
import type { Standing } from "@/features/rankings/queries"
import { formatXp } from "@/lib/adapters/trophy"
import { rankDayLabel, type RankDay } from "@/lib/ranks/week"
import { cn } from "@/lib/utils"

/**
 * One person's week in Ranks: place, name and total, then a small cell per day. The total comes from get_standings.
 * Nothing here compares two people: no gap, no color for first or last.
 */
export function WeekRow({ standing, days, avatar, isMe }: { standing: Standing; days: RankDay[]; avatar?: string | null; isMe: boolean }) {
  return (
    <li className={cn("grid grid-cols-[2rem_1fr] gap-y-3 px-4 py-4", isMe && "bg-card")}>
      <span className="self-center text-[1.625rem] leading-7 font-bold tabular-nums">
        <span className="sr-only">Place </span>
        {standing.rank}
      </span>
      <div className="flex min-w-0 items-center gap-2.5">
        <Avatar name={standing.name} avatar={avatar} />
        <div className="min-w-0 flex-1">
          <p className="leading-snug font-semibold wrap-anywhere">{isMe ? `${standing.name} (you)` : standing.name}</p>
          {standing.perfectDays > 0 ? (
            <p className="text-muted-foreground text-sm">
              {standing.perfectDays} perfect {standing.perfectDays === 1 ? "day" : "days"}
            </p>
          ) : null}
        </div>
        <p className="shrink-0 leading-7 tabular-nums">
          <span className="text-[1.375rem] font-bold">{formatXp(standing.xp)}</span> <span className="text-muted-foreground text-sm font-medium">XP</span>
        </p>
      </div>
      <p className="sr-only">{days.map(rankDayLabel).join(". ")}</p>
      {/* Always seven columns, so the five days of week 11 are as wide as any other day. */}
      <div aria-hidden="true" className="col-start-2 grid grid-cols-7 gap-[3px]">
        {days.map((day) => (
          <DayCell key={day.day} day={day} />
        ))}
      </div>
    </li>
  )
}

/** The day number and the tick have a corner each, so they can't touch in a 34 px wide cell at 320 px. */
function DayCell({ day }: { day: RankDay }) {
  const counts = day.status === "past" || day.status === "today"
  return (
    <span
      className={cn(
        "relative flex h-13 flex-col justify-between px-1 pt-0.5 pb-1 tabular-nums",
        counts ? "bg-muted" : "inset-ring-border inset-ring",
        day.status === "today" && "inset-ring-foreground inset-ring-2"
      )}
    >
      <span className="text-muted-foreground text-xs leading-4 font-medium">{day.day}</span>
      {counts ? <span className="text-[15px] leading-5 font-semibold max-[350px]:text-sm">{day.xp}</span> : null}
      {day.perfect ? <PencilTick className="absolute top-0.5 right-0.5 h-3 w-3.5 max-[350px]:right-0 max-[350px]:h-2.5 max-[350px]:w-2.5" /> : null}
    </span>
  )
}

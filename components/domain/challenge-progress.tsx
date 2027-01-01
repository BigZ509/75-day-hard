import { StreakIcon } from "@/components/domain/icons"
import { PageHeader } from "@/components/domain/page-header"
import type { DailyProgress } from "@/lib/adapters/trophy"
import { formatXp } from "@/lib/adapters/trophy"

interface ChallengeProgressProps {
  day: number
  durationDays: number
  progress: DailyProgress
  streak: { length: number; provisional: boolean; zeroLabel: string }
  /** "15 of 17 perfect days", beside today's numbers while a streak runs */
  consistency?: string | null
  /** After a miss: one kind sentence on its own line */
  sentence?: string
}

/** The top of Today: which day, how far, the streak, and at most one kind sentence about it. */
export function ChallengeProgress({ day, durationDays, progress, streak, consistency, sentence }: ChallengeProgressProps) {
  return (
    <section aria-label="Challenge progress" className="space-y-2">
      <PageHeader
        title={`Day ${day}`}
        after={`of ${durationDays}`}
        end={
          <>
            <p className="flex items-center justify-end gap-1.5 font-semibold">
              <StreakIcon className="size-4.5 shrink-0" aria-hidden="true" />
              {streak.length > 0 ? `${streak.length}-day streak` : streak.zeroLabel}
            </p>
            {streak.length > 0 && streak.provisional ? <p className="text-muted-foreground text-sm">Provisional</p> : null}
          </>
        }
      />
      <div className="flex items-baseline justify-between gap-2 tabular-nums max-[350px]:text-[15px]">
        <p className="whitespace-nowrap">
          <span>
            <b className="font-semibold">
              {progress.completed} of {progress.total}
            </b>{" "}
            done
          </span>
          {" · "}
          <span className="font-semibold">
            {formatXp(progress.xp)}/{formatXp(progress.maxXp)} XP
          </span>
        </p>
        {consistency ? <p className="text-muted-foreground text-sm whitespace-nowrap max-[350px]:text-[13px]">{consistency}</p> : null}
      </div>
      {sentence ? <p>{sentence}</p> : null}
    </section>
  )
}

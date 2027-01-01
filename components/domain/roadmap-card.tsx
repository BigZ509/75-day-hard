import { ChevronRight } from "lucide-react"
import Link from "next/link"

import { OverdueIcon, RoadmapIcon } from "@/components/domain/icons"
import { ProgressBar } from "@/components/domain/progress-bar"
import { RoadmapTaskCheck } from "@/components/domain/roadmap-task-check"
import type { TodayRoadmap } from "@/features/roadmaps/today"
import { dateKeyToLocalDate, type DateKey } from "@/lib/challenge/day"
import { cn } from "@/lib/utils"

/** Up to this many weekly tasks get one segment each; more would be too thin to read on a phone. */
const MAX_SEGMENTS = 14

function shortDate(key: DateKey): string {
  return dateKeyToLocalDate(key).toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

/**
 * The personal roadmap pinned to Today. It sits below the challenge checklist and is private and non-scoring, so it
 * says nothing about XP or streaks, and its progress is neutral, never the green of challenge points. The header is the
 * link to the roadmap.
 */
export function RoadmapCard({ roadmap, picker }: { roadmap: TodayRoadmap; picker?: React.ReactNode }) {
  const where =
    roadmap.phase === "before" ? `Starts ${shortDate(roadmap.start)}` : roadmap.phase === "finished" ? "Finished" : `Week ${roadmap.week}`
  const href = `/roadmaps/${roadmap.id}`

  return (
    <section aria-labelledby="roadmap-card" className="space-y-3 border-t pt-3">
      <Link href={href} className="focus-visible:ring-ring flex min-h-14 items-center gap-3 focus-visible:ring-3 focus-visible:outline-none">
        <span className="min-w-0 flex-1">
          <span className="text-muted-foreground flex items-center gap-1.5 text-sm">
            <RoadmapIcon className="size-4 shrink-0" aria-hidden="true" />
            Personal roadmap
          </span>
          <h2 id="roadmap-card" className="text-xl leading-tight font-bold tracking-tight wrap-anywhere">
            {roadmap.name} · {where}
          </h2>
          {roadmap.milestoneTitle ? <span className="text-muted-foreground block text-sm wrap-anywhere">{roadmap.milestoneTitle}</span> : null}
        </span>
        <ChevronRight className="size-5 shrink-0" aria-hidden="true" />
      </Link>
      <div className="space-y-4">
        {roadmap.dueToday.length > 0 ? (
          <section aria-labelledby="roadmap-today-title" className="space-y-1">
            <h3 id="roadmap-today-title" className="text-sm font-medium">
              Today
            </h3>
            <ul>
              {roadmap.dueToday.map((task) => (
                <li key={task.id}>
                  <RoadmapTaskCheck
                    id={task.id}
                    title={task.title}
                    done={task.done}
                    meta={task.estimated_minutes ? `${task.estimated_minutes} min` : undefined}
                  />
                </li>
              ))}
            </ul>
          </section>
        ) : roadmap.restDay || roadmap.phase === "before" ? (
          <div className="space-y-1 text-sm">
            {roadmap.restDay ? <p>Rest day. Nothing scheduled today.</p> : null}
            {roadmap.nextUp?.due_date ? (
              <p className="text-muted-foreground wrap-anywhere">
                Next: {roadmap.nextUp.title} · {shortDate(roadmap.nextUp.due_date)}
              </p>
            ) : null}
          </div>
        ) : null}

        {roadmap.week !== null && roadmap.weekly.total > 0 ? (
          <div className="space-y-1.5">
            <p className="text-muted-foreground text-sm tabular-nums">
              Weekly progress: {roadmap.weekly.done}/{roadmap.weekly.total}
            </p>
            {roadmap.weekly.total <= MAX_SEGMENTS ? (
              // Decorative: the line above says the same thing.
              <div aria-hidden="true" className="flex gap-1">
                {Array.from({ length: roadmap.weekly.total }, (_, i) => (
                  <span key={i} className={cn("h-1.5 flex-1 rounded-sm", i < roadmap.weekly.done ? "bg-primary" : "bg-primary/20")} />
                ))}
              </div>
            ) : (
              <ProgressBar value={(roadmap.weekly.done / roadmap.weekly.total) * 100} label="Weekly roadmap progress" className="h-1.5" />
            )}
          </div>
        ) : null}

        {roadmap.overdueCount > 0 ? (
          <Link href={`${href}#overdue`} className="focus-visible:ring-ring -mx-2 flex min-h-11 items-center gap-2 rounded-md px-2 text-sm font-medium focus-visible:ring-2 focus-visible:outline-none">
            <OverdueIcon className="size-4 shrink-0" aria-hidden="true" />
            <span className="flex-1">
              {roadmap.overdueCount} overdue {roadmap.overdueCount === 1 ? "task" : "tasks"} · Review
            </span>
            <ChevronRight className="text-muted-foreground size-4 shrink-0" aria-hidden="true" />
          </Link>
        ) : null}
        {picker}
      </div>
    </section>
  )
}

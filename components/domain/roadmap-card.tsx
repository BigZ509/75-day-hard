import Link from "next/link"

import { RoadmapTaskCheck } from "@/components/domain/roadmap-task-check"
import { Button } from "@/components/ui/button"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import type { TodayRoadmap } from "@/features/roadmaps/today"
import { dateKeyToLocalDate, type DateKey } from "@/lib/challenge/day"

function shortDate(key: DateKey): string {
  return dateKeyToLocalDate(key).toLocaleDateString("en-US", { month: "short", day: "numeric" })
}

/**
 * The personal roadmap pinned to Today. It sits below the challenge checklist and is private and non-scoring, so it
 * says nothing about XP or streaks.
 */
export function RoadmapCard({ roadmap, picker }: { roadmap: TodayRoadmap; picker?: React.ReactNode }) {
  const where =
    roadmap.phase === "before" ? `Starts ${shortDate(roadmap.start)}` : roadmap.phase === "finished" ? "Finished" : `Week ${roadmap.week}`
  const href = `/roadmaps/${roadmap.id}`

  return (
    <Card>
      <CardHeader>
        <CardDescription>Personal roadmap</CardDescription>
        <CardTitle>
          <h2 className="wrap-anywhere">
            {roadmap.name} · {where}
          </h2>
        </CardTitle>
        {roadmap.milestoneTitle ? <CardDescription className="wrap-anywhere">{roadmap.milestoneTitle}</CardDescription> : null}
      </CardHeader>
      <CardContent className="space-y-4">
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
            {roadmap.restDay ? <p>Rest day — nothing scheduled today.</p> : null}
            {roadmap.nextUp?.due_date ? (
              <p className="text-muted-foreground wrap-anywhere">
                Next: {roadmap.nextUp.title} · {shortDate(roadmap.nextUp.due_date)}
              </p>
            ) : null}
          </div>
        ) : null}

        {roadmap.week !== null && roadmap.weekly.total > 0 ? (
          <p className="text-muted-foreground text-sm tabular-nums">
            Weekly progress: {roadmap.weekly.done}/{roadmap.weekly.total}
          </p>
        ) : null}

        <div className="flex flex-col gap-2 sm:flex-row">
          <Button asChild variant="outline" className="h-11 w-full sm:flex-1">
            <Link href={href}>Open roadmap</Link>
          </Button>
          {roadmap.overdueCount > 0 ? (
            <Button asChild variant="outline" className="h-11 w-full sm:flex-1">
              <Link href={`${href}#overdue`}>Review overdue tasks ({roadmap.overdueCount})</Link>
            </Button>
          ) : null}
        </div>
        {picker}
      </CardContent>
    </Card>
  )
}

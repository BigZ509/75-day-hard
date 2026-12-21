/**
 * What the personal roadmap card on Today shows. Pure: the caller loads the rows and decides "today" in the
 * roadmap's time zone. Built on the schedule, week and progress helpers so the card and the roadmap pages agree.
 */

import type { DateKey } from "@/lib/challenge/day"
import { roadmapProgress } from "@/lib/roadmaps/progress"
import { isRestDay, overdueTasks, phase as roadmapPhase, tasksDueOn, upcomingTasks, type RoadmapPhase } from "@/lib/roadmaps/schedule"
import { currentWeek, weekRange } from "@/lib/roadmaps/weeks"

export interface CardMilestone {
  id: string
  week: number | null
  title: string
}

export interface CardTask {
  id: string
  milestone_id: string
  title: string
  due_date: DateKey | null
  done: boolean
  optional: boolean
  estimated_minutes: number | null
}

export interface TodayCardSummary {
  phase: RoadmapPhase
  /** 1-based week containing today; null before the start and after the end. */
  week: number | null
  /** Title of the milestone planned for the current week, if there is one. */
  milestoneTitle: string | null
  /** Every task due today, done ones included, so ticking one doesn't make it vanish from the card. */
  dueToday: CardTask[]
  /** Active roadmap with nothing due today: a planned rest day, not a missed one. */
  restDay: boolean
  /** Required tasks due this week (optional ones are extra and don't count). */
  weekly: { done: number; total: number }
  overdueCount: number
  /** The soonest open task after today, for rest days and roadmaps that haven't started. */
  nextUp: CardTask | null
}

export function summarizeTodayCard(input: {
  start: DateKey
  end: DateKey
  today: DateKey
  milestones: CardMilestone[]
  tasks: CardTask[]
}): TodayCardSummary {
  const { start, end, today, milestones, tasks } = input
  const phase = roadmapPhase(start, end, today)
  const week = currentWeek(start, end, today)

  let weekly = { done: 0, total: 0 }
  if (week !== null) {
    const { from, to } = weekRange(start, week)
    const thisWeek = tasks.filter((task) => task.due_date !== null && task.due_date >= from && task.due_date <= to)
    const { done, total } = roadmapProgress(thisWeek)
    weekly = { done, total }
  }

  return {
    phase,
    week,
    milestoneTitle: week === null ? null : (milestones.find((m) => m.week === week)?.title ?? null),
    dueToday: tasksDueOn(tasks, today),
    restDay: phase === "active" && isRestDay(tasks, today),
    weekly,
    overdueCount: overdueTasks(tasks, today).length,
    nextUp: upcomingTasks(tasks, today, 1)[0] ?? null,
  }
}

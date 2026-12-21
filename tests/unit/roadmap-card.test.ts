import { describe, expect, it } from "vitest"

import { summarizeTodayCard, type CardMilestone, type CardTask } from "@/lib/roadmaps/card"

// Synthetic roadmap: four weeks starting on a Wednesday, 2030-01-02..2030-01-29.
const START = "2030-01-02"
const END = "2030-01-29"
const MILESTONES: CardMilestone[] = [
  { id: "m0", week: null, title: "Preparation" },
  { id: "m1", week: 1, title: "Basics" },
  { id: "m3", week: 3, title: "Practice project" },
]

function t(id: string, due_date: string | null, opts: Partial<CardTask> = {}): CardTask {
  return { id, milestone_id: "m1", title: `Task ${id}`, due_date, done: false, optional: false, estimated_minutes: null, ...opts }
}

const ids = (tasks: CardTask[]) => tasks.map((task) => task.id)
const summarize = (today: string, tasks: CardTask[]) => summarizeTodayCard({ start: START, end: END, today, milestones: MILESTONES, tasks })

describe("summarizeTodayCard", () => {
  it("lists every task due today, done ones too, in the given order", () => {
    const tasks = [t("a", "2030-01-05"), t("b", "2030-01-05", { done: true }), t("c", "2030-01-06"), t("d", null)]
    const card = summarize("2030-01-05", tasks)
    expect(card.phase).toBe("active")
    expect(card.week).toBe(1)
    expect(ids(card.dueToday)).toEqual(["a", "b"])
    expect(card.restDay).toBe(false)
  })

  it("marks a rest day when nothing is due and points to the next open task", () => {
    const tasks = [t("past", "2030-01-03", { done: true }), t("later-done", "2030-01-07", { done: true }), t("later", "2030-01-08")]
    const card = summarize("2030-01-05", tasks)
    expect(card.dueToday).toEqual([])
    expect(card.restDay).toBe(true)
    expect(card.nextUp?.id).toBe("later")
  })

  it("counts overdue tasks without done or optional ones", () => {
    const tasks = [
      t("late-1", "2030-01-02"),
      t("late-2", "2030-01-04"),
      t("late-done", "2030-01-03", { done: true }),
      t("late-optional", "2030-01-03", { optional: true }),
      t("today", "2030-01-05"),
    ]
    expect(summarize("2030-01-05", tasks).overdueCount).toBe(2)
  })

  it("shows weekly progress over this week's required tasks only", () => {
    // Week 2 is 2030-01-09..2030-01-15: eight required tasks, four done, plus an optional one and tasks outside the week.
    const tasks = [
      ...["09", "10", "11", "12"].map((d) => t(`done-${d}`, `2030-01-${d}`, { done: true })),
      ...["12", "13", "14", "15"].map((d) => t(`open-${d}`, `2030-01-${d}`)),
      t("optional", "2030-01-13", { optional: true, done: true }),
      t("week-1", "2030-01-08", { done: true }),
      t("week-3", "2030-01-16"),
      t("undated", null, { done: true }),
    ]
    expect(summarize("2030-01-12", tasks).weekly).toEqual({ done: 4, total: 8 })
  })

  it("before the start: no week, no rest day, next task set", () => {
    const tasks = [t("first", "2030-01-03"), t("prep", "2029-12-30", { done: true })]
    const card = summarize("2030-01-01", tasks)
    expect(card.phase).toBe("before")
    expect(card.week).toBeNull()
    expect(card.milestoneTitle).toBeNull()
    expect(card.restDay).toBe(false)
    expect(card.weekly).toEqual({ done: 0, total: 0 })
    expect(card.nextUp?.id).toBe("first")
  })

  it("after the end: finished, no week, leftovers still count as overdue", () => {
    const tasks = [t("left", "2030-01-28"), t("done", "2030-01-29", { done: true })]
    const card = summarize("2030-02-01", tasks)
    expect(card.phase).toBe("finished")
    expect(card.week).toBeNull()
    expect(card.restDay).toBe(false)
    expect(card.overdueCount).toBe(1)
    expect(card.nextUp).toBeNull()
  })

  it("names the milestone planned for the current week, or none", () => {
    expect(summarize("2030-01-17", []).milestoneTitle).toBe("Practice project")
    expect(summarize("2030-01-10", []).milestoneTitle).toBeNull()
  })
})

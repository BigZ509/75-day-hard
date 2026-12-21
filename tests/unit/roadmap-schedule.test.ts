import { describe, expect, it } from "vitest"

import { todayInZone } from "@/lib/challenge/day"
import { isRestDay, overdueTasks, phase, tasksDueOn, upcomingTasks, type ScheduledTask } from "@/lib/roadmaps/schedule"

function t(id: string, due_date: string | null, done = false, optional = false): ScheduledTask {
  return { id, due_date, done, optional }
}

const TODAY = "2030-03-10"
const TASKS = [
  t("late-b", "2030-03-08"),
  t("late-a", "2030-03-05"),
  t("late-done", "2030-03-04", true),
  t("late-optional", "2030-03-06", false, true),
  t("today-1", TODAY),
  t("today-done", TODAY, true),
  t("soon-2", "2030-03-14"),
  t("soon-1", "2030-03-11", false, true),
  t("soon-done", "2030-03-12", true),
  t("soon-3", "2030-03-20"),
  t("undated", null),
]
const ids = (tasks: ScheduledTask[]) => tasks.map((task) => task.id)

describe("tasksDueOn and isRestDay", () => {
  it("lists every task due that day, done or not, in the given order", () => {
    expect(ids(tasksDueOn(TASKS, TODAY))).toEqual(["today-1", "today-done"])
    expect(isRestDay(TASKS, TODAY)).toBe(false)
  })

  it("treats a day with nothing due as a rest day", () => {
    expect(tasksDueOn(TASKS, "2030-03-09")).toEqual([])
    expect(isRestDay(TASKS, "2030-03-09")).toBe(true)
  })
})

describe("overdueTasks", () => {
  it("lists open required tasks from earlier days, oldest first, skipping done and optional ones", () => {
    expect(ids(overdueTasks(TASKS, TODAY))).toEqual(["late-a", "late-b"])
  })
})

describe("upcomingTasks", () => {
  it("lists open tasks after today, soonest first, up to the limit", () => {
    expect(ids(upcomingTasks(TASKS, TODAY, 10))).toEqual(["soon-1", "soon-2", "soon-3"])
    expect(ids(upcomingTasks(TASKS, TODAY, 2))).toEqual(["soon-1", "soon-2"])
  })
})

describe("phase", () => {
  const start = "2030-03-04"
  const end = "2030-07-08"

  it("is active from the start date through the end date inclusive", () => {
    expect(phase(start, end, "2030-03-03")).toBe("before")
    expect(phase(start, end, start)).toBe("active")
    expect(phase(start, end, end)).toBe("active")
    expect(phase(start, end, "2030-07-09")).toBe("finished")
  })
})

describe("today in the roadmap's time zone (reuses todayInZone)", () => {
  it("is still the previous day in New York at 03:30 UTC", () => {
    const instant = new Date("2030-03-05T03:30:00Z")
    expect(todayInZone("America/New_York", instant)).toBe("2030-03-04")
    expect(todayInZone("UTC", instant)).toBe("2030-03-05")
  })
})

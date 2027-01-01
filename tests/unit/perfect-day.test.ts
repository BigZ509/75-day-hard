import { describe, expect, it } from "vitest"

import { perfectDay, startPerfectDay, type PerfectDayEvent } from "@/lib/challenge/perfect-day"

type Task = { id: string; done: boolean }
/** "ab|c": a and b done, c open */
const list = (text: string): Task[] => {
  const [done, open = ""] = text.split("|")
  return [...[...done].map((id) => ({ id, done: true })), ...[...open].map((id) => ({ id, done: false }))]
}
const refreshed = (text: string): PerfectDayEvent<Task> => ({ type: "tasks", tasks: list(text) })
const accepted = (taskId: string): PerfectDayEvent<Task> => ({ type: "accepted", taskId })
const closed: PerfectDayEvent<Task> = { type: "closed" }

/** Plays the events and returns, after each one, the tasks of the open moment ("" while closed). */
function play(first: string, ...events: PerfectDayEvent<Task>[]): string[] {
  let state = startPerfectDay(list(first))
  return events.map((event) => {
    state = perfectDay(state, event)
    return state.moment?.map((t) => t.id).join("") ?? ""
  })
}

describe("when the perfect-day moment opens (T-110, criterion 40)", () => {
  it("opens on the last task, whichever of the two answers comes first", () => {
    expect(play("ab|c", accepted("c"), refreshed("abc|"))).toEqual(["", "abc"])
    expect(play("ab|c", refreshed("abc|"), accepted("c"))).toEqual(["", "abc"])
  })

  it("stays closed while anything is open, and while the server's list hasn't confirmed the task", () => {
    expect(play("a|bc", accepted("b"), refreshed("ab|c"), refreshed("ab|c"))).toEqual(["", "", ""])
    expect(play("ab|c", accepted("c"), refreshed("ab|c"))).toEqual(["", ""])
  })

  it("never opens on a reload of a finished day, not even when a late receipt repeats", () => {
    expect(play("abc|", refreshed("abc|"), accepted("c"), refreshed("abc|"))).toEqual(["", "", ""])
  })

  it("opens once per acceptance: closing it is final, through refreshes and repeated receipts", () => {
    expect(play("ab|c", accepted("c"), refreshed("abc|"), closed, refreshed("abc|"), accepted("c"), refreshed("abc|"))).toEqual(["", "abc", "", "", "", ""])
  })

  it("opens once when an offline retry sends several tasks", () => {
    expect(play("a|bc", accepted("b"), accepted("c"), refreshed("abc|"), closed, refreshed("abc|"))).toEqual(["", "", "abc", "", ""])
    expect(play("a|bc", accepted("b"), refreshed("ab|c"), accepted("c"), refreshed("abc|"))).toEqual(["", "", "", "abc"])
  })

  it("doesn't open for a day another phone finished, even after an earlier task from this one", () => {
    expect(play("ab|c", refreshed("abc|"))).toEqual([""])
    expect(play("a|bc", accepted("b"), refreshed("ab|c"), refreshed("abc|"))).toEqual(["", "", ""])
  })

  it("keeps the finished day on screen over midnight, and starts fresh for the next one", () => {
    expect(play("ab|c", accepted("c"), refreshed("abc|"), refreshed("|xy"), closed, accepted("x"), refreshed("x|y"), accepted("y"), refreshed("xy|"))).toEqual(["", "abc", "abc", "", "", "", "", "xy"])
  })

  it("forgets an acceptance the next day's list no longer contains", () => {
    expect(play("ab|c", accepted("c"), refreshed("|xy"), refreshed("abc|"))).toEqual(["", "", ""])
  })

  it("never opens for an empty list or an unknown task", () => {
    expect(play("", refreshed(""), accepted("z"))).toEqual(["", ""])
  })
})

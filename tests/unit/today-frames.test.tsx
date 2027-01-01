import { renderToStaticMarkup } from "react-dom/server"
import { expect, it } from "vitest"

import { TaskFrames } from "@/components/domain/task-frames"
import type { TodayTask } from "@/features/today/queries"
import { SLOTS } from "@/lib/challenge/slots"
import type { TaskPhoto } from "@/lib/feed/photos"

const tasks = SLOTS.map((slot) => ({
  ...slot, slotId: slot.id, done: true, minute: 600, locked: false, minutes: null, target: "Goal",
  photo: ["workout", "movement", "nutrition"].includes(slot.id) ? { path: slot.id + ".jpg", shared: true } : null,
}))
const noop = () => undefined
const render = (items: TodayTask[], photos: ReadonlyMap<string, TaskPhoto> = new Map()) => renderToStaticMarkup(
  <TaskFrames tasks={items} photos={photos} draftOf={noop} freshId={null} onOpen={noop} onCamera={noop} onLibrary={noop} />
)
const order = (html: string) => Array.from(html.matchAll(/data-task="([^"]+)"/g), (match) => match[1])

it("keeps all eight tasks in place and asks only for sized photos", () => {
  const html = render([...tasks].reverse())
  expect(order(html)).toEqual(["workout", "career", "personal_growth", "movement", "nutrition", "reading", "hydration", "reflection"])
  expect(Array.from(html.matchAll(/<img [^>]*src="([^"]+)"/g), (match) => match[1])).toEqual([
    "/api/photo?path=workout.jpg&amp;size=medium",
    "/api/photo?path=movement.jpg&amp;size=small",
    "/api/photo?path=nutrition.jpg&amp;size=small",
  ])
  // Movement keeps its compact single-line caption even when its 320x320 top-cropped copy isn't tall anymore.
  const movement = html.slice(html.indexOf('data-task="movement"'), html.indexOf('data-task="nutrition"'))
  expect(movement).toContain("flex-wrap items-baseline justify-between")
})

it("falls back to an even grid in the supplied order for fewer or unfamiliar slots", () => {
  for (const items of [tasks.slice(1), [{ ...tasks[0], slotId: "another" }, ...tasks.slice(1)]]) {
    const html = render(items)
    expect(html).toContain("grid-cols-2")
    expect(html).not.toContain("col-start-")
    expect(order(html)).toEqual(items.map((task) => task.id))
  }
})

it("makes a finished frame a button only for a photo the viewer can open, and says when it's private", () => {
  const photo = (slotId: string, shared: boolean, id = `${slotId}.jpg`): TaskPhoto => ({ id, userId: "me", name: "Sam", isMe: true, slotId, day: 3, createdAt: "2026-12-12T15:00:00Z", eventId: null, mine: { taskId: slotId, shared } })
  const items = tasks.map((task) => (task.id === "movement" ? { ...task, photo: { path: "movement.jpg", shared: false } } : task))
  const buttons = (photos: Map<string, TaskPhoto>) => Array.from(render(items, photos).matchAll(/<button[^>]*aria-label="([^"]+)"/g), (match) => match[1])
  expect(buttons(new Map())).toEqual([]) // the reactions couldn't be read: the pictures are still there
  expect(buttons(new Map([["workout", photo("workout", true)], ["movement", photo("movement", false)]]))).toEqual(["Your Workout photo, 10:00 AM", "Your Movement photo, 10:00 AM, Only you"])
  expect(buttons(new Map([["workout", photo("workout", true, "older.jpg")]]))).toEqual([]) // never another picture than the one shown
})

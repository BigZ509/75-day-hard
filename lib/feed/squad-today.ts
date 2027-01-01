import { SLOTS } from "@/lib/challenge/slots"
import type { TaskPhoto } from "@/lib/feed/photos"

export interface FinishedTask {
  slotId: string
  completedAt: string
  /** Only a photo the squad may see now. Without one, nothing here says whether a private photo exists. */
  photo?: TaskPhoto
}

export interface MemberToday {
  userId: string
  name: string
  isMe: boolean
  done: number
  /** 8, or 0 while the member has no approved goals in force */
  total: number
  perfect: boolean
  /** In the order they were finished */
  tasks: FinishedTask[]
}

interface SquadTodayInput {
  members: { userId: string; handle: string }[]
  myUserId: string
  finished: { id: string; userId: string; slotId: string; completedAt: string }[]
  /** Shared photos by task id */
  photos: ReadonlyMap<string, TaskPhoto>
  /** Members with approved goals in force today */
  withGoals: ReadonlySet<string>
}

const slotOrder = new Map(SLOTS.map((slot, at) => [slot.id, at]))
const byFinished = (a: FinishedTask, b: FinishedTask) =>
  Date.parse(a.completedAt) - Date.parse(b.completedAt) || (slotOrder.get(a.slotId) ?? SLOTS.length) - (slotOrder.get(b.slotId) ?? SLOTS.length)

/** One row per active member, in roster order: sorting by count would point at whoever is last, and move rows on every live update. */
export function squadToday({ members, myUserId, finished, photos, withGoals }: SquadTodayInput): MemberToday[] {
  return members.map(({ userId, handle }) => {
    const tasks = finished
      .filter((task) => task.userId === userId)
      .map((task): FinishedTask => {
        const photo = photos.get(task.id)
        return { slotId: task.slotId, completedAt: task.completedAt, ...(photo ? { photo } : {}) }
      })
      .sort(byFinished)
    // From the goals, not from today's rows: those only exist once the member has opened the app today.
    const total = withGoals.has(userId) ? SLOTS.length : 0
    return { userId, name: handle, isMe: userId === myUserId, done: tasks.length, total, perfect: total > 0 && tasks.length === total, tasks }
  })
}

/** "25 of 40": the squad's day together, counted like the roll on Today (lib/challenge/roll.ts). */
export function squadCount(rows: MemberToday[]): { done: number; total: number } {
  const counted = rows.filter((row) => row.total > 0)
  return { done: counted.reduce((sum, row) => sum + row.done, 0), total: counted.reduce((sum, row) => sum + row.total, 0) }
}

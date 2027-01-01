interface Task {
  id: string
  done: boolean
}

/**
 * When the perfect-day moment opens (T-110, criterion 40). It needs both halves: the server accepted a task that this
 * page itself had seen open, and the refreshed list says everything is done. They can arrive in either order. A page
 * that loads with the day already done never saw an open task, so a reload can't open it.
 *
 * It only decides what to show. The database decides whether the day is perfect, when the day closes.
 */
export interface PerfectDay<T extends Task> {
  tasks: T[]
  /** Tasks this page has seen open and that no acceptance has settled yet */
  seenOpen: string[]
  /** Accepted here, waiting for the refreshed list to agree */
  accepted: string[]
  /** The finished day to celebrate, kept as it was, so midnight can't swap in tomorrow's tasks. Null while closed */
  moment: T[] | null
}

export type PerfectDayEvent<T extends Task> =
  /** The server sent the list again */
  | { type: "tasks"; tasks: T[] }
  /** The server accepted this task, online or by an offline retry */
  | { type: "accepted"; taskId: string }
  | { type: "closed" }

export function startPerfectDay<T extends Task>(tasks: T[]): PerfectDay<T> {
  return { tasks, seenOpen: tasks.filter((t) => !t.done).map((t) => t.id), accepted: [], moment: null }
}

export function perfectDay<T extends Task>(state: PerfectDay<T>, event: PerfectDayEvent<T>): PerfectDay<T> {
  switch (event.type) {
    case "closed":
      return { ...state, moment: null }
    case "accepted":
      // Seen open, and not reported before: a repeated receipt for the same task changes nothing.
      return state.seenOpen.includes(event.taskId) && !state.accepted.includes(event.taskId) ? settle({ ...state, accepted: [...state.accepted, event.taskId] }) : state
    case "tasks": {
      const ids = new Set(event.tasks.map((t) => t.id))
      const open = event.tasks.filter((t) => !t.done).map((t) => t.id)
      return settle({
        ...state,
        tasks: event.tasks,
        // Yesterday's tasks leave the list at midnight, and with them any acceptance that was still waiting.
        seenOpen: [...new Set([...state.seenOpen.filter((id) => ids.has(id)), ...open])],
        accepted: state.accepted.filter((id) => ids.has(id)),
      })
    }
  }
}

/** Uses up each acceptance the list confirms; if that list is also complete, the moment opens, once for all of them. */
function settle<T extends Task>(state: PerfectDay<T>): PerfectDay<T> {
  const confirmed = state.accepted.filter((id) => state.tasks.some((t) => t.id === id && t.done))
  if (confirmed.length === 0) return state
  return {
    ...state,
    seenOpen: state.seenOpen.filter((id) => !confirmed.includes(id)),
    accepted: state.accepted.filter((id) => !confirmed.includes(id)),
    moment: state.tasks.every((t) => t.done) ? state.tasks : state.moment,
  }
}

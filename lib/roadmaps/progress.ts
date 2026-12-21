/**
 * Roadmap completion over REQUIRED tasks only: optional tasks are extra credit, so skipping them must not hold the
 * roadmap below 100%, and doing them must not push it there early. Rounds down so 100% means every required task
 * is done.
 */
export function roadmapProgress(tasks: { done: boolean; optional?: boolean }[]): {
  done: number
  total: number
  percent: number
} {
  const required = tasks.filter((task) => !task.optional)
  const total = required.length
  const done = required.filter((task) => task.done).length
  const percent = total === 0 ? 0 : Math.floor((done * 100) / total)
  return { done, total, percent }
}

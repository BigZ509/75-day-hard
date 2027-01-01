/**
 * The squad's roll: one frame per task, for everyone in the challenge (T-110). A shared goal that starts again every
 * midnight. It counts what the squad did together and names nobody.
 */
export function rollLine(done: number, total: number): string {
  if (done >= total) return `Full roll. All ${total}.`
  const half = Math.ceil(total / 2)
  if (done < half) return `${half - done} more to reach halfway.`
  return `${done * 2 === total ? "Halfway" : "Past halfway"}. ${total - done} to go for a full roll.`
}

/** Active members the roll counts: goals approved and in force this week. Someone still in setup doesn't lower the squad. */
export function rollMembers(memberIds: string[], approved: { userId: string; effectiveWeek: number | null }[], week: number): string[] {
  const ready = new Set(approved.filter((c) => c.effectiveWeek !== null && c.effectiveWeek <= week).map((c) => c.userId))
  return memberIds.filter((id) => ready.has(id))
}

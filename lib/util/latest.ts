/**
 * "Only the most recent request counts": begin() returns a ticket; isCurrent(ticket) is false once a newer one began.
 * Used so a slow earlier photo preparation can't replace a newer choice (review T-103 stage A, R4).
 */
export function latestOnly() {
  let current = 0
  return {
    begin: () => ++current,
    isCurrent: (ticket: number) => ticket === current,
  }
}

/** How a check-in day stands: "Done", "Today", "Tomorrow", "In 5 days", or "Not done" once its one day is over (missing one is allowed). */
export function checkInStatus(day: number, today: number, checkedInDays: number[]): string {
  if (checkedInDays.includes(day)) return "Done"
  const ahead = day - today
  if (ahead < 0) return "Not done"
  return ahead === 0 ? "Today" : ahead === 1 ? "Tomorrow" : `In ${ahead} days`
}

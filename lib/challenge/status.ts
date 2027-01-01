import { challengeDay, daysBetween, type DateKey } from "@/lib/challenge/day"

/** Where the challenge stands, for summary cards: "Day 18 of 75", "Starts in 3 days", "75 days complete". */
export function challengeStatus(startDate: DateKey, today: DateKey, durationDays = 75): string {
  const info = challengeDay(startDate, today, durationDays)
  if (info.status === "active") return `Day ${info.day} of ${durationDays}`
  if (info.status === "finished") return `${durationDays} days complete`
  const days = daysBetween(today, startDate)
  return days === 1 ? "Starts tomorrow" : `Starts in ${days} days`
}

/**
 * What a summary card says instead of "0 days" (D2): a streak that hasn't begun is something ahead, not a failure.
 * Days close at midnight, so while the challenge runs the next streak can always start tonight.
 */
export function zeroStreakLabel(day: number, durationDays = 75): string {
  if (day < 1) return "Streak starts on day 1"
  return day > durationDays ? "No active streak" : "Streak starts tonight"
}

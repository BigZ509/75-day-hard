import type { LeaderboardRankingItem } from "@/components/ui/leaderboard-rankings"
import type { PointsAward } from "@/components/ui/points-awards"
import type { PointsBoostCta, PointsBoostData } from "@/components/ui/points-boost"
import type { PointsChartDataPoint } from "@/components/ui/points-chart"
import type { PointsLevelList } from "@/components/ui/points-levels-list"

/**
 * MOCK DATA for the component playground (T01b): realistic LOCKED75 values in Trophy's own prop shapes, so every
 * component can be checked on a phone. Nothing here is real or server-approved. Values respect the proposed rules
 * (100 XP daily max, so at most 700 XP a week). Rankings arrive with T08, the XP ledger with T04 and T09.
 */

export const MOCK_USER_ID = "you"

/** Week of Dec 7-13, 2026: provisional weekly XP. No tied ranks: Trophy's podium drops ties (T08 must handle them). */
export const weeklyRankings: LeaderboardRankingItem[] = [
  { userId: "jordan", userName: "Jordan", rank: 1, value: 510, rankChange: 1, byline: "5 perfect days" },
  { userId: MOCK_USER_ID, userName: "You", rank: 2, value: 455, rankChange: -1, byline: "4 perfect days" },
  { userId: "avery", userName: "Avery", rank: 3, value: 430, rankChange: 0, byline: "4 perfect days" },
  { userId: "sam", userName: "Sam", rank: 4, value: 260, rankChange: 2, byline: "2 perfect days" },
  { userId: "riley", userName: "Riley", rank: 5, value: 245, rankChange: -2, byline: "1 perfect day" },
]

/** Today's accepted slots as XP ledger rows (append-only in the real app, CHALLENGE_RULES.md). */
export const recentAwards: PointsAward[] = [
  { id: "a3", awarded: 10, date: "2026-12-11T09:40:00Z", total: 1240, trigger: { id: "hydration", type: "metric", points: 10, metricName: "Hydration" } },
  { id: "a2", awarded: 10, date: "2026-12-11T08:15:00Z", total: 1230, trigger: { id: "nutrition", type: "metric", points: 10, metricName: "Nutrition" } },
  { id: "a1", awarded: 15, date: "2026-12-11T07:05:00Z", total: 1220, trigger: { id: "movement", type: "metric", points: 15, metricName: "Movement" } },
]

/** Total XP at the end of each of the last 7 days (the x-axis label is used as given). */
export const xpHistory: PointsChartDataPoint[] = [
  { date: "Dec 5", total: 655, change: 100 },
  { date: "Dec 6", total: 755, change: 100 },
  { date: "Dec 7", total: 855, change: 100 },
  { date: "Dec 8", total: 945, change: 90 },
  { date: "Dec 9", total: 1045, change: 100 },
  { date: "Dec 10", total: 1145, change: 100 },
  { date: "Dec 11", total: 1240, change: 95 },
]

/** Example levels. Levels are post-MVP (trophy-components.json) and are shown in the playground only. */
export const exampleLevels: PointsLevelList[] = [
  { id: "l1", name: "Starter", points: 0, iconType: "beginner" },
  { id: "l2", name: "Consistent", points: 500, iconType: "novice" },
  { id: "l3", name: "Locked in", points: 1500, iconType: "intermediate" },
  { id: "l4", name: "Finisher", points: 5000, iconType: "master" },
]

/** points-boost multiplies XP, which the competitive rules forbid. Playground only, never on a product screen. */
export const exampleBoost: PointsBoostData = {
  name: "Example boost (not in LOCKED75)",
  status: "active",
  multiplier: 2,
  description: "Shown only to check the component. Competitive XP is never boosted.",
}
export const exampleBoostCta: PointsBoostCta = { link: "#pg-points-boost", text: "Why it's off" }

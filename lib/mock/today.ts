import type { DateKey } from "@/lib/challenge/day"

/**
 * MOCK DATA for the T01 preview. Nothing here comes from a server, and no XP shown from it is real.
 * Real progress starts in T04 (server-validated submissions). The start date is invented for the preview:
 * no real start date has been approved (docs/product/docs/DECISIONS.md).
 */

export const MOCK_NOTICE = "Mock data: preview only, not real progress"

export interface MockFriend {
  name: string
  completed: number
}

export interface MockToday {
  startDate: DateKey
  today: DateKey
  completedSlotIds: string[]
  /** Days on which every slot was completed (perfect days), oldest first */
  perfectDays: DateKey[]
  longestStreak: number
  /** Challenge days whose milestone check-in was submitted (days 1, 7 and 15 have passed by day 18) */
  checkedInDays: number[]
  friends: MockFriend[]
}

// 12 perfect days in a row ending yesterday, plus 3 earlier ones (15 total).
const streakDays: DateKey[] = [
  "2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04",
  "2026-12-05", "2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10",
]

export const mockToday: MockToday = {
  startDate: "2026-11-24",
  today: "2026-12-11",
  completedSlotIds: ["movement", "nutrition", "hydration"],
  perfectDays: ["2026-11-24", "2026-11-25", "2026-11-27", ...streakDays],
  longestStreak: 12,
  checkedInDays: [1, 7, 15],
  friends: [
    { name: "Avery", completed: 6 },
    { name: "Jordan", completed: 8 },
    { name: "Sam", completed: 2 },
  ],
}

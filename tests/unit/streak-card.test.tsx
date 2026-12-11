import { renderToStaticMarkup } from "react-dom/server"
import { describe, expect, it } from "vitest"

import { StreakCard } from "@/components/ui/streak-card"

/**
 * Checks the LOCKED75 patches in the copied Trophy StreakCard/StreakCalendar (review T-001 R2):
 * the card forwards onDayClick, and week cells are real buttons only when a click does something.
 * Rendered with React's own server renderer, so no browser or extra test library is needed.
 */
const week = [{ periodStart: "2026-12-07", periodEnd: "2026-12-10" }]
const referenceDate = new Date(2026, 11, 11, 12)

function weekCellButtons(markup: string) {
  return (markup.match(/<button[^>]*role="gridcell"/g) ?? []).length
}

describe("StreakCard week cells", () => {
  it("renders no buttons when nothing handles a click (no dead buttons)", () => {
    const markup = renderToStaticMarkup(
      <StreakCard streak={week} currentStreak={4} longestStreak={4} total={4} referenceDate={referenceDate} />
    )
    expect(markup.match(/role="gridcell"/g)?.length).toBe(7)
    expect(weekCellButtons(markup)).toBe(0)
  })

  it("forwards onDayClick, so all seven cells become real buttons", () => {
    const markup = renderToStaticMarkup(
      <StreakCard
        streak={week}
        currentStreak={4}
        longestStreak={4}
        total={4}
        referenceDate={referenceDate}
        onDayClick={() => {}}
      />
    )
    expect(weekCellButtons(markup)).toBe(7)
  })

  it("shows the week of referenceDate and marks it as today, not the device's date", () => {
    const markup = renderToStaticMarkup(
      <StreakCard streak={week} currentStreak={4} longestStreak={4} total={4} referenceDate={referenceDate} />
    )
    expect(markup).toMatch(/aria-current="date"[^>]*aria-label="Friday, December 11/)
  })
})
